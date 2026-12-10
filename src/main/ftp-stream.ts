import { spawn, execFile, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as net from 'net';
import * as http from 'http';
import * as path from 'path';
import * as os from 'os';
import { createHash } from 'crypto';
import { PassThrough, type Readable } from 'stream';
import { SimpleFtpClient } from './ftp-client';

const FIRST_CHUNK = 4 * 1024 * 1024;   // first fetch: big enough VLC never starves on startup
const CHUNK = 16 * 1024 * 1024;        // subsequent chunks: saturate LAN throughput
const HWM   = CHUNK;                   // PassThrough backpressure window
const MAX_RETRY = 3;

type Cfg = ConstructorParameters<typeof SimpleFtpClient>[0];
const sizeCache = new Map<string, number>();
const restOk = new Map<string, boolean>();

const pool = new Map<string, { c: any; active: number; t?: NodeJS.Timeout }>();
function lease(cfg: Cfg) {
  const k = `${cfg.host}:${cfg.port}`;
  let e = pool.get(k);
  if (!e) { e = { c: new SimpleFtpClient(cfg), active: 0 }; pool.set(k, e); }
  if (e.t) { clearTimeout(e.t); e.t = undefined; }
  e.active++;
  const ent = e;
  return { client: ent.c, done: () => { if (--ent.active <= 0) ent.t = setTimeout(() => { try { ent.c.closeAll(); } catch {} pool.delete(k); }, 90000); } };
}
async function probeRest(client: any): Promise<void> {
  const k = hostKey(client);
  if (restOk.has(k)) return;
  let s: any = null;
  try { s = await client.acquire(); const r = await s.sendCmd('REST 1'); console.log(`[FTP-STREAM] REST probe (${k}): ${r.code} ${r.text}`); restOk.set(k, r.code === 350); } catch {} finally { try { s?.close(); } catch {} }
}
const hostKey = (c: any) => `${c.config.host}:${c.config.port}`;

/** One bounded RETR (REST start, stop after len bytes) on its own control session. */
function openChunk(client: any, remote: string, start: number, len: number, sig: AbortSignal, skip = 0): Readable {
  const out = new PassThrough({ highWaterMark: HWM });
  out.on('error', () => {}); // prefetched streams may fail unobserved; never crash main
  (async () => {
    let s: any = null; let data: net.Socket | null = null; let ok = false;
    const kill = () => { try { data?.destroy(); } catch {} };
    sig.addEventListener('abort', kill, { once: true });
    try {
      s = await client.acquire();
      if (!s.socket.listenerCount('error')) s.socket.on('error', () => {});
      await client.cd(s, path.posix.dirname(remote));
      const { dataHost, dataPort } = await client.pasv(s.sendCmd);
      data = await client.connectData(dataHost, dataPort) as net.Socket;
      data.on('error', () => {}); // connectData strips its listener; a reset before RETR would crash main
      if (start > 0) {
        const rr = await s.sendCmd(`REST ${start}`);
        if (rr.code !== 350) { restOk.set(hostKey(client), false); throw new Error('NOREST'); }
        restOk.set(hostKey(client), true);
      }
      const r = await s.sendCmd(`RETR ${path.posix.basename(remote)}`);
      if (r.code >= 400) throw new Error(`RETR failed: ${r.code} ${r.text}`);
      let got = 0;
      await new Promise<void>((res, rej) => {
        data!.on('data', (c: Buffer) => {
          let b = c;
          if (skip > 0) { const d = Math.min(skip, b.length); skip -= d; b = b.subarray(d); }
          const n = Math.min(b.length, len - got);
          if (n > 0 && !out.write(n === b.length ? b : b.subarray(0, n))) { data!.pause(); out.once('drain', () => data!.resume()); }
          got += n;
          if (got >= len) { kill(); res(); }
        });
        data!.on('end', () => res());
        data!.on('close', () => res());
        data!.on('error', rej);
        out.on('close', kill);
      });
      if (got < len && !sig.aborted) throw new Error('short read');
      out.end();
    } catch (e) { out.destroy(e as Error); }
    finally {
      sig.removeEventListener('abort', kill);
      if (s && data) {
        // Early-killed RETR leaves a 426/226 pending; drain it so the session can be reused (saves login RTTs).
        try { const r = await Promise.race([s.readReply(), new Promise<null>((r) => setTimeout(() => r(null), sig.aborted ? 250 : 400))]); ok = !!r; } catch { ok = false; }
      }
      try { client.release(s, ok); } catch {}
    }
  })();
  return out;
}


// ───────── No-REST servers: bounded ring spool (disk use capped at RING, whatever the file size) ─────────
const RING = 1024 * 1024 * 1024;   // max bytes kept on disk
const AHEAD = 256 * 1024 * 1024;   // max read-ahead beyond the slowest reader
interface Cons { pos: number }
interface Spool { fh?: fs.promises.FileHandle; file: string; filled: number; size: number; last: number; gen: number; err?: Error; wake: Set<() => void>; cons: Set<Cons>; ac: AbortController; cfg: Cfg; remote: string }
const spools = new Map<string, Spool>();
const keyFor = (cfg: Cfg, remote: string) => `${cfg.host}:${cfg.port}${remote}`;
const poke = (sp: Spool) => { const w = [...sp.wake]; sp.wake.clear(); w.forEach((f) => f()); };
const waitingAhead = (sp: Spool) => [...sp.cons].some((c) => c.pos > sp.filled);
const paused = (sp: Spool) => {
  if (waitingAhead(sp)) return false;
  const ref = sp.cons.size ? Math.min(...[...sp.cons].map((c) => c.pos)) : sp.last;
  return sp.filled - ref >= AHEAD;
};

function startFiller(sp: Spool): void {
  const gen = ++sp.gen;
  sp.ac.abort(); sp.ac = new AbortController(); sp.filled = 0; sp.err = undefined;
  const sig = sp.ac.signal;
  (async () => {
    if (!sp.fh) sp.fh = await fs.promises.open(sp.file, 'w+');
    const { client, done } = lease(sp.cfg);
    try {
      let fails = 0;
      while (sp.filled < sp.size && gen === sp.gen && !sig.aborted) {
        const st = openChunk(client, sp.remote, 0, sp.size - sp.filled, sig, sp.filled);
        try {
          for await (const buf of st as AsyncIterable<Buffer>) {
            while (gen === sp.gen && paused(sp)) await new Promise<void>((r) => { const onA = () => { sp.wake.delete(d); r(); }; const d = () => { sig.removeEventListener('abort', onA); r(); }; sp.wake.add(d); sig.addEventListener('abort', onA, { once: true }); });
            if (gen !== sp.gen) { st.destroy(); return; }
            // skip writing bytes no reader can still want (long forward seeks)
            const need = sp.cons.size ? Math.min(...[...sp.cons].map((c) => c.pos)) : sp.last;
            let off = 0;
            while (off < buf.length) {
              const abs = sp.filled + off;
              const n = Math.min(buf.length - off, RING - (abs % RING));
              if (abs + n > need - RING) await sp.fh.write(buf, off, n, abs % RING);
              off += n;
            }
            sp.filled += buf.length;
            poke(sp);
          }
        } catch (e) { if (sig.aborted || gen !== sp.gen || ++fails > MAX_RETRY) throw e; }
      }
    } catch (e) { if (gen === sp.gen) sp.err = e as Error; } finally { done(); poke(sp); }
  })();
}

function getSpool(cfg: Cfg, remote: string, size: number): Spool {
  const k = keyFor(cfg, remote);
  let sp = spools.get(k);
  if (sp) return sp;
  const file = path.join(os.tmpdir(), `lanbeam-stream-${createHash('md5').update(k).digest('hex')}.part`);
  sp = { file, filled: 0, size, last: 0, gen: 0, wake: new Set(), cons: new Set(), ac: new AbortController(), cfg, remote };
  spools.set(k, sp);
  startFiller(sp);
  return sp;
}

async function serveSpool(sp: Spool, start: number, end: number, dest: NodeJS.WritableStream, sig: AbortSignal): Promise<void> {
  const c: Cons = { pos: start };
  sp.cons.add(c); poke(sp);
  const wait = () => new Promise<void>((r) => { const onA = () => { sp.wake.delete(d); r(); }; const d = () => { sig.removeEventListener('abort', onA); r(); }; sp.wake.add(d); sig.addEventListener('abort', onA, { once: true }); });
  try {
    while (c.pos <= end && !sig.aborted) {
      if (sp.err) throw sp.err;
      if (c.pos < sp.filled - RING) { // fell out of the ring (backward seek)
        if (waitingAhead(sp)) { await wait(); continue; }
        startFiller(sp); continue;
      }
      const avail = sp.filled - c.pos;
      if (avail <= 0) { await wait(); continue; }
      const n = Math.min(avail, 1024 * 1024, end - c.pos + 1, RING - (c.pos % RING));
      const buf = Buffer.allocUnsafe(n);
      await sp.fh!.read(buf, 0, n, c.pos % RING);
      if (c.pos < sp.filled - RING) continue; // overwritten mid-read
      if (!dest.write(buf)) await new Promise<void>((r) => { const d = () => { dest.off('drain', d); dest.off('close', d); r(); }; dest.once('drain', d); dest.once('close', d); });
      c.pos += n; poke(sp);
    }
  } finally { sp.cons.delete(c); sp.last = c.pos; poke(sp); }
}

export function dropSpools(): void {
  for (const sp of spools.values()) {
    sp.gen++; sp.ac.abort(); poke(sp);
    const { fh, file } = sp;
    Promise.resolve(fh?.close()).catch(() => {}).finally(() => fs.promises.rm(file, { force: true }).catch(() => {}));
  }
  spools.clear();
}
process.once('exit', () => { for (const sp of spools.values()) { try { fs.unlinkSync(sp.file); } catch {} } });

/** Serve [start,end] of a remote FTP file: sequential chunks, next chunk prefetched, mid-chunk retry. */
export async function pumpRange(cfg: Cfg, remote: string, start: number, end: number, dest: NodeJS.WritableStream, sig: AbortSignal): Promise<void> {
  const { client, done } = lease(cfg);
  try {
    await probeRest(client);
    let pos = start;
    const writeAll = async (st: Readable) => {
      for await (const buf of st as AsyncIterable<Buffer>) {
        if (sig.aborted) return;
        pos += buf.length;
        if (!dest.write(buf)) await new Promise<void>((r) => { const d = () => { dest.off('drain', d); dest.off('close', d); r(); }; dest.once('drain', d); dest.once('close', d); });
      }
    };
    // Server has no REST: one RETR from byte 0, discard up to `start`, stream the rest.
    const noRest = async () => { const size = sizeCache.get(keyFor(cfg, remote)) ?? end + 1; await serveSpool(getSpool(cfg, remote, size), pos, end, dest, sig); };
    if (restOk.get(hostKey(client)) === false) return await noRest();
    const plan = (p: number, size: number) => (p > end ? null : { p, len: Math.min(size, end - p + 1) });
    let cur = plan(pos, FIRST_CHUNK);
    let curS = cur ? openChunk(client, remote, cur.p, cur.len, sig) : null;
    let nxt: { p: number; len: number } | null = null;
    let nxtS: Readable | null = null;
    while (cur && curS && !sig.aborted) {
      let tries = 0;
      for (;;) {
        try {
          for await (const buf of curS as AsyncIterable<Buffer>) {
            if (sig.aborted) return;
            if (!nxt && !nxtS) {
              nxt = plan(cur.p + cur.len, CHUNK);
              if (nxt) nxtS = openChunk(client, remote, nxt.p, nxt.len, sig);
            }
            pos += buf.length;
            if (!dest.write(buf)) await new Promise<void>((r) => { const d = () => { dest.off('drain', d); dest.off('close', d); r(); }; dest.once('drain', d); dest.once('close', d); });
          }
          break;
        } catch (e) {
          if (sig.aborted) return;
          if ((e as Error).message === 'NOREST') { curS.destroy(); nxtS?.destroy(); return await noRest(); }
          if (++tries > MAX_RETRY) throw e;
          curS.destroy();
          const left = cur.p + cur.len - pos;
          if (left <= 0) break;
          curS = openChunk(client, remote, pos, left, sig);
        }
      }
      cur = nxt; curS = nxtS;
      nxt = null; nxtS = null;
    }
    curS?.destroy();
  } finally { done(); }
}

export async function ftpSize(cfg: Cfg, remote: string): Promise<number> {
  const k = `${cfg.host}:${cfg.port}${remote}`;
  const { client, done } = lease(cfg);
  try {
    await probeRest(client);
    const hit = sizeCache.get(k);
    if (hit !== undefined) return hit;
    const n = await client.getSize(remote);
    if (n >= 0) sizeCache.set(k, n);
    return n;
  } finally { done(); }
}

// ───────────────────────── VLC launcher ─────────────────────────

function findVlc(): string | null {
  const cands: string[] = [];
  if (process.platform === 'win32') {
    for (const b of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env['LOCALAPPDATA']])
      if (b) cands.push(path.join(b, 'VideoLAN', 'VLC', 'vlc.exe'), path.join(b, 'Programs', 'VideoLAN', 'VLC', 'vlc.exe'));
  } else if (process.platform === 'darwin') {
    cands.push('/Applications/VLC.app/Contents/MacOS/VLC');
  } else {
    cands.push('/usr/bin/vlc', '/usr/local/bin/vlc', '/snap/bin/vlc', '/var/lib/flatpak/exports/bin/org.videolan.VLC');
  }
  return cands.find((p) => { try { return fs.existsSync(p); } catch { return false; } }) ?? null;
}

let vlc: ChildProcess | null = null;
export type PlayState = { playing: boolean; name?: string; error?: string; player?: string };

export function launchVlc(url: string, name: string, onState: (s: PlayState) => void): PlayState {
  const exe = findVlc();
  if (!exe) { const s = { playing: false, error: 'VLC not found. Install VLC from videolan.org.' }; onState(s); return s; }
  try { vlc?.kill(); } catch {}
  dropSpools();
  const p = spawn(exe, [
    '--network-caching=3000',
    '--file-caching=1000',
    '--live-caching=1000',
    '--prefetch-buffer-size=65536',
    '--prefetch-read-size=1048576',
    '--http-reconnect',
    '--no-video-title-show',
    `--meta-title=${name}`,
    url,
  ], { detached: false, stdio: 'ignore' });
  vlc = p;
  p.once('error', (e) => { if (vlc === p) { vlc = null; onState({ playing: false, error: String(e.message) }); } });
  p.once('exit', () => { if (vlc === p) { vlc = null; dropSpools(); onState({ playing: false }); } });
  const s = { playing: true, name, player: 'VLC' };
  onState(s);
  return s;
}
export function stopVlc(): void { try { vlc?.kill(); } catch {} }

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.m4a', '.ogg', '.aac', '.wma', '.opus']);
export function isAudioFile(name: string): boolean {
  const dot = name.lastIndexOf('.');
  return dot >= 0 && AUDIO_EXTS.has(name.slice(dot).toLowerCase());
}

function findNovaTune(): { cmd: string; prefixArgs: string[] } | null {
  const exeCandidates = [
    process.env.LOCALAPPDATA ? `${process.env.LOCALAPPDATA}\\Programs\\NovaTune\\NovaTune.exe` : '',
    process.env.ProgramFiles ? `${process.env.ProgramFiles}\\NovaTune\\NovaTune.exe` : '',
  ].filter(Boolean);
  for (const c of exeCandidates) {
    try { if (fs.existsSync(c)) return { cmd: c, prefixArgs: [] }; } catch {}
  }
  const devRoot = 'C:\\Users\\user\\Downloads\\Programs\\NovaTune';
  const devElectron = `${devRoot}\\node_modules\\electron\\dist\\electron.exe`;
  try { if (fs.existsSync(devElectron)) return { cmd: devElectron, prefixArgs: [devRoot] }; } catch {}
  return null;
}

export async function launchNovaTune(url: string, name: string, onState: (s: PlayState) => void): Promise<PlayState | null> {
  const target = findNovaTune();
  if (!target) return null;
  dropSpools();
  const safeName = name.replace(/[<>:"/\\|?*]/g, '_');
  const tmpFile = path.join(os.tmpdir(), `lanbeam_nt_${safeName}`);
  try {
    await new Promise<void>((resolve, reject) => {
      const file = fs.createWriteStream(tmpFile);
      http.get(url, (res) => {
        if (res.statusCode && res.statusCode >= 400) {
          file.close();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        res.pipe(file);
        file.on('finish', () => file.close(() => resolve()));
      }).on('error', (err) => {
        file.close();
        reject(err);
      });
    });
  } catch (e: any) {
    onState({ playing: false, error: e?.message || 'Failed to buffer audio' });
    return null;
  }
  const p = spawn(target.cmd, [...target.prefixArgs, tmpFile], { detached: true, stdio: 'ignore' });
  p.unref();
  p.once('error', (e) => { onState({ playing: false, error: String(e.message) }); });
  const s = { playing: true, name, player: 'NovaTune' };
  onState(s);
  return s;
}