export function sanitizeWindowsFilename(name: string): string {
  // Replace invalid Windows characters: <>:"/\|?* and control characters
  let clean = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
  // Windows doesn't allow trailing dots or spaces
  clean = clean.replace(/[. ]+$/, '');
  return clean || 'unnamed';
}

import * as net from 'net';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { execFile } from 'child_process';
import type { FileHandle } from 'fs/promises';
import { Readable, PassThrough } from 'stream';

export interface FtpEntry {
  name: string;
  rawName?: Buffer;
  isDirectory: boolean;
  size: number;
  mtime: number;
}

export interface FtpConfig {
  host: string;
  port: number;
  user?: string;
  password?: string;
}

export interface FtpDownloadJob {
  remote: string;
  local: string;
  size: number;
  name: string;
}

export interface FtpUploadJob {
  local: string;
  remote: string;
  size: number;
  name: string;
}

type Reply = { code: number; text: string };

interface FtpSession {
  socket: net.Socket;
  sendCmd: (cmd: string | Buffer) => Promise<Reply>;
  readReply: () => Promise<Reply>;
  close: () => void;
  dead: boolean;
  cwd: string | null; // null = login dir (unknown)
}

/** Server refused another connection (too many sessions). Caller should drop concurrency. */
export class FtpLimitError extends Error {}
/** Server doesn't support REST (no resume / ranges). */
class FtpRestError extends Error {}
/** Data socket went silent; caller reconnects and resumes the range. */
class FtpStallError extends Error {}
const STALL_MS = 6000;

const SEG_MIN = 8 * 1024 * 1024; // files >= this are split into parallel ranges
const SEG_PART = 32 * 1024 * 1024; // target bytes per range (large = sequential disk/phone reads)
const MAX_SEGS = 96;
const SEG_WORKERS_MAX = 6;
const SEG_WORKERS_START = 2;
const segCount = (size: number) => Math.min(MAX_SEGS, Math.max(2, Math.ceil(size / SEG_PART)));
type Seg = { start: number; len: number; last: boolean; st: { done: number } };
const WRITE_BATCH = 4 * 1024 * 1024;
const POOL_IDLE_MAX = 8;
const MIB = 1024 * 1024;
const MERGE_MAX = 16 * MIB;

/** Global RAM write-behind budget shared by all active downloads. Sized from free memory, never huge. */
const RAM = {
  used: 0,
  max: 512 * MIB,
  waiters: [] as Array<() => void>,
  refresh() {
    if (this.used === 0) this.max = Math.max(256 * MIB, Math.min(2048 * MIB, Math.floor(os.freemem() * 0.4)));
  },
  full() {
    return this.used >= this.max;
  },
  add(n: number) {
    this.used += n;
  },
  sub(n: number) {
    this.used -= n;
    if (this.used <= this.max * 0.75 && this.waiters.length) {
      const w = this.waiters;
      this.waiters = [];
      for (const f of w) f();
    }
  },
  onLow(f: () => void) {
    this.waiters.push(f);
  },
};

/** One file's disk writer: blocks arrive from many sockets into RAM, one loop drains them in ascending offset order, merged. */
class DiskWriter {
  private q: Array<{ at: number; buf: Buffer; done: (e?: Error) => void }> = [];
  private busy = false;
  private err: Error | null = null;
  private idle: Array<() => void> = [];
  constructor(private fh: FileHandle) {
    RAM.refresh();
  }
  enqueue(buf: Buffer, at: number, done: (e?: Error) => void) {
    if (this.err) return void done(this.err);
    this.q.push({ at, buf, done });
    void this.pump();
  }
  private async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.q.length) {
        this.q.sort((a, b) => a.at - b.at);
        const grp = [this.q.shift()!];
        let end = grp[0].at + grp[0].buf.length;
        let total = grp[0].buf.length;
        while (this.q.length && this.q[0].at === end && total + this.q[0].buf.length <= MERGE_MAX) {
          const n = this.q.shift()!;
          grp.push(n);
          end += n.buf.length;
          total += n.buf.length;
        }
        let e: Error | undefined;
        try {
          const buf = grp.length === 1 ? grp[0].buf : Buffer.concat(grp.map((g) => g.buf), total);
          let off = 0;
          while (off < total) {
            const { bytesWritten } = await this.fh.write(buf, off, total - off, grp[0].at + off);
            off += bytesWritten;
          }
        } catch (err: any) {
          e = err;
          this.err = err;
        }
        for (const g of grp) g.done(e);
        if (e) {
          const rest = this.q;
          this.q = [];
          for (const g of rest) g.done(e);
        }
      }
    } finally {
      this.busy = false;
      const w = this.idle;
      this.idle = [];
      for (const f of w) f();
    }
  }
  drain(): Promise<void> {
    const fin = () => (this.err ? Promise.reject(this.err) : Promise.resolve());
    if (!this.busy && !this.q.length) return fin();
    return new Promise<void>((res) => this.idle.push(res)).then(fin);
  }
  async truncate(n: number) {
    await this.drain();
    await this.fh.truncate(n);
  }
  async close() {
    await this.drain().catch(() => {});
    await this.fh.close().catch(() => {});
  }
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class SimpleFtpClient {
  private config: FtpConfig;
  private idle: FtpSession[] = [];
  private open = new Set<FtpSession>();
  private restOk: boolean | null = null;
  private static storRestCache = new Map<string, boolean>();
  private madeDirs = new Set<string>();
  private pauses = 0;
  private aborted = false;
  private dataSocks = new Set<net.Socket>();

  constructor(config: FtpConfig) {
    this.config = {
      user: 'anonymous',
      password: 'anonymous@lanbeam.local',
      ...config,
      port: config.port || 21,
    };
  }

  // ───────────────────────── connection / pool ─────────────────────────

  private connectControl(): Promise<FtpSession> {
    return new Promise((resolve, reject) => {
      const socket = new net.Socket();
      socket.setTimeout(60000);
      socket.setNoDelay(true);

      let buffer = '';
      let sess: FtpSession | null = null;
      const responseQueue: Reply[] = [];
      const waiters: { resolve: (res: Reply) => void; reject: (err: Error) => void }[] = [];
      const failAll = (err: Error) => {
        while (waiters.length > 0) waiters.shift()!.reject(err);
      };

      socket.on('data', (chunk: Buffer) => {
        socket.setTimeout(60000);
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\r\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const match = line.match(/^(\d{3})\s+(.*)$/);
          if (match) {
            const res = { code: parseInt(match[1], 10), text: match[2] };
            if (waiters.length > 0) waiters.shift()!.resolve(res);
            else responseQueue.push(res);
          }
        }
      });
      socket.on('timeout', () => {
        socket.destroy();
        const err = new Error('FTP control socket timeout');
        failAll(err);
        reject(err);
      });
      socket.on('error', (err: any) => {
        let msg = err.message;
        if (err.code === 'ECONNREFUSED') {
          msg = `Connection refused at ${this.config.host}:${this.config.port}. Check if FTP server is running on the phone and the port matches.`;
        } else if (err.code === 'ETIMEDOUT' || err.code === 'EHOSTUNREACH') {
          msg = `Host unreachable at ${this.config.host}. Make sure PC and phone are on the same Wi-Fi.`;
        }
        const customErr = new Error(msg);
        failAll(customErr);
        reject(customErr);
      });
      socket.on('close', () => {
        if (sess) {
          sess.dead = true;
          this.open.delete(sess);
          const i = this.idle.indexOf(sess);
          if (i >= 0) this.idle.splice(i, 1);
        }
        const err = new Error('FTP control connection closed');
        failAll(err);
        reject(err);
      });

      const readReply = (): Promise<Reply> => {
        if (responseQueue.length > 0) return Promise.resolve(responseQueue.shift()!);
        if (sess?.dead) return Promise.reject(new Error('FTP control connection closed'));
        return new Promise((res, rej) => waiters.push({ resolve: res, reject: rej }));
      };

      const sendCmd = (cmd: string | Buffer): Promise<Reply> => {
        if (sess?.dead || socket.destroyed) return Promise.reject(new Error('FTP control connection closed'));
        socket.setTimeout(60000);
        const toWrite = typeof cmd === 'string' ? cmd + '\r\n' : Buffer.concat([cmd, Buffer.from('\r\n')]);
        socket.write(toWrite);
        return readReply();
      };

      const close = () => {
        if (sess) sess.dead = true;
        try {
          socket.write('QUIT\r\n');
        } catch (_) {}
        socket.destroy();
      };

      sess = { socket, sendCmd, readReply, close, dead: false, cwd: null };

      waiters.push({
        resolve: (greet) => {
          if (greet.code === 421) {
            socket.destroy();
            reject(new FtpLimitError(`FTP server busy: ${greet.text}`));
            return;
          }
          this.open.add(sess!);
          resolve(sess!);
        },
        reject,
      });

      socket.connect(this.config.port, this.config.host);
    });
  }

  private async acquire(): Promise<FtpSession> {
    if (this.aborted) throw new Error('FTP aborted');
    while (this.idle.length > 0) {
      const s = this.idle.pop()!;
      if (!s.dead && !s.socket.destroyed) {
        s.socket.setTimeout(60000);
        return s;
      }
    }
    let s: FtpSession | null = null;
    try {
      s = await this.connectControl();
      await this.authenticate(s.sendCmd);
      return s;
    } catch (e: any) {
      if (s) s.close();
      if (e instanceof FtpLimitError) throw e;
      if (this.open.size > 0 && /refused|ECONNRESET|reset|closed/i.test(String(e?.message))) {
        throw new FtpLimitError(e.message);
      }
      throw e;
    }
  }

  private release(s: FtpSession, reusable = true): void {
    if (!reusable || s.dead || s.socket.destroyed) {
      s.close();
      return;
    }
    s.socket.setTimeout(60000);
    if (this.idle.length >= POOL_IDLE_MAX) {
      s.close();
      return;
    }
    this.idle.push(s);
  }

  /** Close every pooled/open control connection. Call when done with this client. */
  closeAll(): void {
    for (const s of [...this.open]) s.close();
    this.idle = [];
    this.open.clear();
  }

  /** Hard stop: kills data sockets, closes control sessions, and blocks every retry/reconnect. Client is unusable after. */
  abort(): void {
    this.aborted = true;
    for (const d of [...this.dataSocks]) { try { d.destroy(); } catch {} }
    this.dataSocks.clear();
    this.closeAll();
  }

  private async cd(s: FtpSession, dir: string): Promise<void> {
    const target = !dir || dir === '.' ? '/' : dir;
    if (s.cwd === target) return;
    if (target === '/' && s.cwd === null) {
      s.cwd = '/';
      return;
    }
    const r = await s.sendCmd(`CWD ${target}`);
    if (r.code >= 400) throw new Error(`FTP CWD failed (${r.code}): ${r.text}`);
    s.cwd = target;
  }

  private async pasv(sendCmd: (cmd: string) => Promise<Reply>): Promise<{ dataHost: string; dataPort: number }> {
    const pasvRes = await sendCmd('PASV');
    if (pasvRes.code !== 227) {
      throw new Error(`PASV failed with code ${pasvRes.code}: ${pasvRes.text}`);
    }
    const match = pasvRes.text.match(/\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/);
    if (!match) {
      throw new Error(`Could not parse PASV response: ${pasvRes.text}`);
    }
    // Mobile FTP servers often report an internal/0.0.0.0 address: always use the control host.
    const reportedHost = `${match[1]}.${match[2]}.${match[3]}.${match[4]}`;
    const dataHost = reportedHost === '0.0.0.0' || reportedHost === '127.0.0.1' ? this.config.host : this.config.host || reportedHost;
    const dataPort = (parseInt(match[5], 10) << 8) + parseInt(match[6], 10);
    return { dataHost, dataPort };
  }

  private connectData(host: string, port: number): Promise<net.Socket> {
    return new Promise((resolve, reject) => {
      const d = new net.Socket();
      this.dataSocks.add(d);
      d.once('close', () => this.dataSocks.delete(d));
      d.setNoDelay(true);
      d.setKeepAlive(true, 5000);
      d.setTimeout(15000);
      // Let the OS dynamic TCP window scaling manage socket buffers automatically to avoid stall collapse
      const onErr = (e: Error) => reject(e);
      d.once('error', onErr);
      d.once('timeout', () => {
        d.destroy();
        reject(new Error('FTP data connect timeout'));
      });
      d.connect(port, host, () => {
        d.removeListener('error', onErr);
        d.removeAllListeners('timeout');
        d.setTimeout(0);
        resolve(d);
      });
    });
  }

  private async authenticate(sendCmd: (cmd: string) => Promise<Reply>) {
    const userRes = await sendCmd(`USER ${this.config.user || 'anonymous'}`);
    if (userRes.code === 331) {
      const passRes = await sendCmd(`PASS ${this.config.password || ''}`);
      if (passRes.code === 530) {
        throw new Error('Authentication failed (Incorrect username or password)');
      } else if (passRes.code === 421) {
        throw new FtpLimitError(`FTP server busy: ${passRes.text}`);
      } else if (passRes.code >= 400) {
        throw new Error(`Password rejected (${passRes.code}: ${passRes.text})`);
      }
    } else if (userRes.code === 421) {
      throw new FtpLimitError(`FTP server busy: ${userRes.text}`);
    } else if (userRes.code === 530) {
      throw new Error('Login incorrect / User denied by FTP server');
    } else if (userRes.code >= 400 && userRes.code !== 230) {
      throw new Error(`User rejected (${userRes.code}: ${userRes.text})`);
    }

    await sendCmd('TYPE I');
    try {
      await sendCmd('OPTS UTF8 ON');
    } catch (_) {}
  }

  // ───────────────────────── listing ─────────────────────────

  async list(remotePath: string = '/'): Promise<FtpEntry[]> {
    const s = await this.acquire();
    try {
      await this.cd(s, remotePath || '/');
    } catch (e) {
      this.release(s, true); // CWD failure leaves the session healthy
      throw e;
    }

    let ok = false;
    try {
      const { dataHost, dataPort } = await this.pasv(s.sendCmd);
      const data = await this.connectData(dataHost, dataPort);
      data.setTimeout(12000);
      const dataPromise = new Promise<Buffer>((resolveData, rejectData) => {
        const chunks: Buffer[] = [];
        data.on('data', (d) => chunks.push(d as Buffer));
        data.on('end', () => resolveData(Buffer.concat(chunks)));
        data.on('timeout', () => {
          data.destroy();
          rejectData(new Error('FTP data socket timeout'));
        });
        data.on('error', rejectData);
      });
      const start = await s.sendCmd('LIST -a');
      if (start.code >= 400) {
        data.destroy();
        throw new Error(`FTP LIST failed (${start.code}): ${start.text}`);
      }
      const buf = await dataPromise;
      if (!(start.code === 226 || start.code === 250)) {
        try {
          await s.readReply();
        } catch (_) {}
      }
      ok = true;
      return this.parseListing(buf);
    } finally {
      this.release(s, ok);
    }
  }

  // ───────────────────────── download core ─────────────────────────

  async checkRestSupport(): Promise<boolean> {
    return this.probeRest();
  }

  async checkUploadRestSupport(remoteDir: string = '/'): Promise<boolean> {
    return this.probeStorRest(remoteDir);
  }

  private async getSize(remoteFilePath: string): Promise<number> {
    const s = await this.acquire();
    let ok = false;
    try {
      await this.cd(s, path.posix.dirname(remoteFilePath));
      const r = await s.sendCmd(`SIZE ${path.posix.basename(remoteFilePath)}`);
      ok = true;
      if (r.code === 213) {
        const n = parseInt(r.text.trim(), 10);
        if (Number.isFinite(n) && n >= 0) return n;
      }
      return -1;
    } catch (_) {
      return -1;
    } finally {
      this.release(s, ok);
    }
  }

  private async probeRest(): Promise<boolean> {
    if (this.restOk !== null) return this.restOk;
    let ok = false;
    try {
      const s = await this.acquire();
      try {
        const r = await s.sendCmd('REST 1');
        ok = r.code === 350;
        console.log(`[FTP] REST probe: ${r.code} ${r.text}`);
      } finally {
        s.close(); // pending REST marker would poison the session
      }
    } catch (e: any) {
      console.warn(`[FTP] REST probe error: ${e?.message || e}`);
    }
    this.restOk = ok;
    return ok;
  }

  /** Pull [start, start+length) (or to EOF when length is null) into the writer at matching offsets. */
  private async pullRange(
    s: FtpSession,
    remoteName: string,
    w: DiskWriter,
    start: number,
    length: number | null,
    st: { done: number },
    onProgress?: (n: number) => void
  ): Promise<{ eof: boolean }> {
    const { dataHost, dataPort } = await this.pasv(s.sendCmd);
    const data = await this.connectData(dataHost, dataPort);

    if (start > 0) {
      let rr: Reply;
      try {
        rr = await s.sendCmd(`REST ${start}`);
      } catch (e) {
        data.destroy();
        throw e;
      }
      if (rr.code !== 350) {
        data.destroy();
        throw new FtpRestError(`REST rejected: ${rr.code} ${rr.text}`);
      }
    }

    let remaining = length === null ? Infinity : length;
    let pos = start;
    let pend: Buffer[] = [];
    let pendLen = 0;
    let inflight = 0;
    let paused = false;
    let writeErr: Error | null = null;
    let idleW: Array<() => void> = [];
    const idle = () => (inflight === 0 ? Promise.resolve() : new Promise<void>((r) => idleW.push(r)));

    const flush = () => {
      if (!pendLen) return;
      const buf = pend.length === 1 ? pend[0] : Buffer.concat(pend, pendLen);
      const len = pendLen;
      const at = pos;
      pend = [];
      pendLen = 0;
      pos += len;
      inflight += len;
      RAM.add(len);
      w.enqueue(buf, at, (err) => {
        inflight -= len;
        RAM.sub(len);
        if (err) {
          writeErr = writeErr || err;
          data.destroy(err);
        } else {
          st.done += len; // only bytes on disk count: retries resume from here
        }
        if (inflight === 0) {
          const ws = idleW;
          idleW = [];
          for (const f of ws) f();
        }
      });
    };

    let last = Date.now();
    let wd: NodeJS.Timeout | null = null;
    const finished = new Promise<boolean>((resolve, reject) => {
      let ended = false;
      data.on('data', (chunk: Buffer) => {
        last = Date.now();
        if (remaining <= 0) return;
        let c = chunk;
        if (c.length > remaining) c = c.subarray(0, remaining);
        remaining -= c.length;
        pend.push(c);
        pendLen += c.length;
        onProgress?.(c.length);
        if (pendLen >= WRITE_BATCH || remaining <= 0) flush();
        if (remaining <= 0) {
          data.removeAllListeners('data');
          data.destroy();
          resolve(false);
          return;
        }
        if (RAM.full() && !paused) {
          paused = true;
          this.pauses++;
          data.pause();
          RAM.onLow(() => {
            if (paused) {
              paused = false;
              last = Date.now();
              data.resume();
            }
          });
        }
      });
      data.on('end', () => {
        ended = true;
        resolve(true);
      });
      data.on('close', () => {
        if (wd) clearInterval(wd);
        if (!ended) reject(new Error('FTP data connection closed early'));
      });
      data.on('error', reject);
    });
    finished.catch(() => {});

    let r: Reply;
    try {
      r = await s.sendCmd(`RETR ${remoteName}`);
    } catch (e) {
      data.destroy();
      throw e;
    }
    if (r.code >= 400) {
      data.destroy();
      throw new Error(`FTP RETR rejected: ${r.code} ${r.text}`);
    }
    s.socket.setTimeout(0);
    last = Date.now();
    wd = setInterval(() => {
      if (!paused && Date.now() - last > STALL_MS) {
        console.warn(`[FTP] stall ${Date.now() - last}ms at ${start}+${st.done}: reconnecting range`);
        data.destroy(new FtpStallError('FTP data stall'));
      }
    }, 500);

    let eof: boolean;
    try {
      eof = await finished;
      flush();
      await idle();
      if (writeErr) throw writeErr;
    } catch (e) {
      data.destroy();
      try {
        flush();
        await idle();
      } catch (_) {}
      throw e;
    }

    if (eof && !(r.code === 226 || r.code === 250)) {
      const fin = await s.readReply();
      if (fin.code >= 400) throw new Error(`FTP RETR error: ${fin.code} ${fin.text}`);
    }
    return { eof };
  }

  /** Fetch one range with session reuse + resume-on-retry. st.done survives across calls. */
  private async fetchRange(
    remoteFilePath: string,
    fh: DiskWriter,
    start: number,
    length: number | null,
    st: { done: number },
    onProgress: ((n: number) => void) | undefined,
    canYield: boolean
  ): Promise<void> {
    const dir = path.posix.dirname(remoteFilePath);
    const name = path.posix.basename(remoteFilePath);
    let attempt = 0;
    while (true) {
      attempt++;
      let s: FtpSession | null = null;
      try {
        const rem = length === null ? null : length - st.done;
        if (rem !== null && rem <= 0) return;
        s = await this.acquire();
        await this.cd(s, dir);
        const res = await this.pullRange(s, name, fh, start + st.done, rem, st, onProgress);
        const sess = s;
        s = null;
        this.release(sess, res.eof);
        return;
      } catch (err: any) {
        if (s) this.release(s, false);
        if (this.aborted) throw err;
        if (err instanceof FtpRestError) throw err;
        if (err instanceof FtpLimitError && canYield) throw err;
        const stall = err instanceof FtpStallError;
        if (attempt >= (stall ? 20 : 5)) throw err;
        if (!stall) console.warn(`[FTP Download] Attempt ${attempt} interrupted (${err?.message || err}). Retrying...`);
        await sleep(stall ? 50 : attempt === 1 ? 300 : 1500);
      }
    }
  }

  private async downloadSingle(
    remoteFilePath: string,
    localDestPath: string,
    onProgress: ((n: number) => void) | undefined,
    size: number,
    canYield: boolean
  ): Promise<void> {
    await fs.promises.mkdir(path.dirname(localDestPath), { recursive: true });
    // Always start from byte 0: a same-name file already on disk is an OLD
    // version, not our partial. Resuming onto it splices old prefix + new tail
    // (indent/syntax corruption). Mid-transfer retries resume via fetchRange.
    let start = 0;

    for (let pass = 0; pass < 2; pass++) {
      const fh = new DiskWriter(await fs.promises.open(localDestPath, start > 0 ? 'r+' : 'w'));
      try {
        await this.fetchRange(remoteFilePath, fh, start, null, { done: 0 }, onProgress, canYield);
        return;
      } catch (err) {
        if (err instanceof FtpRestError && start > 0) {
          await fh.truncate(0);
          start = 0; // server can't resume: restart cleanly
          continue;
        }
        throw err;
      } finally {
        await fh.close();
      }
    }
  }

  private makeSegs(size: number, maxSegs = MAX_SEGS): Seg[] {
    const n = Math.min(maxSegs, segCount(size));
    const per = Math.ceil(size / n);
    const segs: Seg[] = [];
    for (let i = 0; i < n; i++) {
      const start = i * per;
      const len = Math.min(per, size - start);
      if (len <= 0) break;
      segs.push({ start, len, last: start + len >= size, st: { done: 0 } });
    }
    return segs;
  }

  private async openSparse(p: string, size: number): Promise<FileHandle> {
    await fs.promises.mkdir(path.dirname(p), { recursive: true });
    const fh = await fs.promises.open(p, 'w');
    try {
      await this.markSparse(p); // avoids NTFS zero-filling the gap before each range
      await fh.truncate(size);
    } catch (e) {
      await fh.close().catch(() => {});
      throw e;
    }
    return fh;
  }

  private async downloadSegmented(
    remoteFilePath: string,
    localDestPath: string,
    size: number,
    onProgress: ((n: number) => void) | undefined
  ): Promise<void> {
    const fh = new DiskWriter(await this.openSparse(localDestPath, size));
    let segBytes = 0;
    const counted = (n: number) => {
      segBytes += n;
      onProgress?.(n);
    };
    try {
      const segs = this.makeSegs(size);
      await this.runAdaptive(
        segs,
        (seg, solo) => this.fetchRange(remoteFilePath, fh, seg.start, seg.last ? null : seg.len, seg.st, counted, !solo),
        { initial: SEG_WORKERS_START, max: SEG_WORKERS_MAX, climb: true, bytes: () => segBytes }
      );
    } finally {
      await fh.close();
    }
  }

  private markSparse(p: string): Promise<void> {
    if (process.platform !== 'win32') return Promise.resolve();
    return new Promise((res) => {
      execFile('fsutil', ['sparse', 'setflag', p], { windowsHide: true }, () => res());
    });
  }

  async downloadFile(
    remoteFilePath: string,
    localDestPath: string,
    onProgress?: (bytesTransferred: number) => void,
    knownSize?: number
  ): Promise<void> {
    let size = knownSize !== undefined && knownSize > 0 ? knownSize : -1;
    if (size < 0) size = await this.getSize(remoteFilePath);
    if (size >= SEG_MIN && (await this.probeRest())) {
      await this.downloadSegmented(remoteFilePath, localDestPath, size, onProgress);
      return;
    }
    await this.downloadSingle(remoteFilePath, localDestPath, onProgress, size, false);
  }

  /** Download many files: one shared pool; big files split into ranges, scheduled biggest-first. */
  async downloadMany(
    files: FtpDownloadJob[],
    onProgress: ((n: number) => void) | undefined,
    onSkip: (f: FtpDownloadJob, err: any) => void,
    maxParallel = 8
  ): Promise<void> {
    let bytes = 0;
    const wrap = (n: number) => {
      bytes += n;
      onProgress?.(n);
    };
    type Ctx = { fh: Promise<DiskWriter> | null; left: number; failed: boolean };
    type Task = { f: FtpDownloadJob; seg?: Seg; ctx?: Ctx };

    const canSeg = files.some((f) => f.size >= SEG_MIN) && (await this.probeRest());
    const tasks: Task[] = [];
    for (const f of [...files].sort((a, b) => b.size - a.size)) {
      if (canSeg && f.size >= SEG_MIN) {
        const segs = this.makeSegs(f.size);
        const ctx: Ctx = { fh: null, left: segs.length, failed: false };
        for (const seg of segs) tasks.push({ f, seg, ctx });
      } else {
        tasks.push({ f });
      }
    }

    await this.runAdaptive(
      tasks,
      async (t, solo) => {
        const f = t.f;
        if (!t.seg || !t.ctx) {
          try {
            await this.downloadSingle(f.remote, f.local, wrap, f.size > 0 ? f.size : -1, !solo);
          } catch (err: any) {
            if (err instanceof FtpLimitError && !solo) throw err;
            onSkip(f, err);
          }
          return;
        }
        const { seg, ctx } = t;
        try {
          if (!ctx.failed) {
            const fh = await (ctx.fh ??= this.openSparse(f.local, f.size).then((h) => new DiskWriter(h)));
            await this.fetchRange(f.remote, fh, seg.start, seg.last ? null : seg.len, seg.st, wrap, !solo);
          }
        } catch (err: any) {
          if (err instanceof FtpLimitError && !solo) throw err; // requeued, seg.st keeps progress
          if (!ctx.failed) {
            ctx.failed = true;
            onSkip(f, err);
          }
        }
        if (--ctx.left === 0 && ctx.fh) await ctx.fh.then((h) => h.close()).catch(() => {});
      },
      { initial: 4, max: maxParallel, climb: true, bytes: () => bytes }
    );
  }

  // ───────────────────────── adaptive worker pool ─────────────────────────

  private runAdaptive<T>(
    tasks: T[],
    run: (t: T, solo: boolean) => Promise<void>,
    opts: { initial: number; max: number; climb: boolean; bytes: () => number }
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (tasks.length === 0) return resolve();
      const queue = [...tasks];
      let active = 0;
      let limit = Math.max(1, Math.min(opts.initial, queue.length));
      let cap = Math.max(limit, opts.max);
      let fatal: Error | null = null;
      let timer: NodeJS.Timeout | null = null;
      let prevRate = 0;
      let pending = false;
      let lastBytes = opts.bytes();
      let lastT = Date.now();
      let lastPauses = this.pauses;

      const finish = () => {
        if (active === 0) {
          if (timer) clearInterval(timer);
          fatal ? reject(fatal) : resolve();
        }
      };

      const spawn = () => {
        active++;
        (async () => {
          try {
            while (queue.length > 0 && !fatal && active <= limit) {
              const t = queue.shift()!;
              try {
                await run(t, active <= 1);
              } catch (e: any) {
                if (e instanceof FtpLimitError) {
                  queue.unshift(t);
                  if (active > 1) {
                    limit = cap = Math.max(1, active - 1);
                    break;
                  }
                  await sleep(1000);
                  continue;
                }
                fatal = fatal || e;
                queue.length = 0;
              }
            }
          } finally {
            active--;
            finish();
          }
        })();
      };

      let emaRate = 0;
      timer = setInterval(() => {
        const now = Date.now();
        const b = opts.bytes();
        const rawRate = (b - lastBytes) / ((now - lastT) / 1000 || 0.001);
        emaRate = emaRate ? emaRate * 0.6 + rawRate * 0.4 : rawRate;
        const rate = emaRate;
        lastBytes = b;
        lastT = now;
        console.log(`[FTP] ${(rate / 1048576).toFixed(1)} MB/s workers=${active} limit=${limit} pauses=${this.pauses}`);
        const dp = this.pauses - lastPauses;
        lastPauses = this.pauses;
        if (!opts.climb) return;
        let stop = false;
        if (dp >= 3 && limit > 2 && !pending) {
          limit--;
          cap = limit;
          prevRate = rate;
          return;
        }
        if (pending) {
          pending = false;
          if (rate < prevRate * 1.1) {
            limit = Math.max(1, limit - 1);
            cap = limit;
            stop = true;
          } else {
            prevRate = rate;
          }
        } else {
          prevRate = rate;
        }
        if (!stop && limit < cap && queue.length > active) {
          limit++;
          pending = true;
          spawn();
        }
      }, 2000);

      for (let i = 0; i < limit; i++) spawn();
    });
  }

  // ───────────────────────── upload ─────────────────────────

  async uploadFile(
    localFilePath: string,
    remoteDestPath: string,
    onProgress?: (bytesTransferred: number) => void,
    canYield = false
  ): Promise<void> {
    const maxRetries = 5;
    const remoteDir = path.posix.dirname(remoteDestPath);
    const remoteName = path.posix.basename(remoteDestPath);
    const localSize = (await fs.promises.stat(localFilePath)).size;
    if (localSize >= SEG_MIN && !canYield && (await this.probeStorRest(remoteDir))) {
      let counted = 0;
      const cnt = (n: number) => {
        counted += n;
        onProgress?.(n);
      };
      try {
        await this.uploadSegmented(localFilePath, remoteDestPath, localSize, cnt);
        return;
      } catch (e: any) {
        console.warn(`[FTP Upload] Segmented upload failed (${e?.message || e}); falling back to single stream.`);
        if (counted) onProgress?.(-counted);
        await this.deleteRemote(remoteDestPath);
      }
    }
    let attempt = 0;
    let partialWritten = false; // only a partial WE wrote this call may be resumed

    while (attempt < maxRetries) {
      attempt++;
      let s: FtpSession | null = null;
      let inStream: fs.ReadStream | null = null;
      let data: net.Socket | null = null;
      try {
        s = await this.acquire();
        if (remoteDir && remoteDir !== '.' && remoteDir !== '/') {
          await this.ensureRemoteDir(s, remoteDir);
        }
        await this.cd(s, remoteDir);

        let resumeOffset = 0;
        try {
          if (!partialWritten) throw new Error('fresh upload: overwrite, never append to an old file');
          const sizeRes = await s.sendCmd(`SIZE ${remoteName}`);
          if (sizeRes.code === 213) {
            const remoteSize = parseInt(sizeRes.text.trim(), 10);
            if (remoteSize > 0 && remoteSize < localSize) {
              const restRes = await s.sendCmd(`REST ${remoteSize}`);
              if (restRes.code === 350) resumeOffset = remoteSize;
            }
          }
        } catch (_) {}

        const { dataHost, dataPort } = await this.pasv(s.sendCmd);
        data = await this.connectData(dataHost, dataPort);
        const d = data;
        const dClosed = new Promise<void>((res, rej) => {
          d.on('close', () => res());
          d.on('error', rej);
        });
        dClosed.catch(() => {});

        const storStart = await s.sendCmd(resumeOffset > 0 ? `APPE ${remoteName}` : `STOR ${remoteName}`);
        if (storStart.code >= 400) {
          throw new Error(`FTP ${resumeOffset > 0 ? 'APPE' : 'STOR'} rejected: ${storStart.code} ${storStart.text}`);
        }
        s.socket.setTimeout(0);
        partialWritten = true;

        inStream = fs.createReadStream(localFilePath, { start: resumeOffset, highWaterMark: 1024 * 1024 });
        const rs = inStream;
        rs.on('data', (c: Buffer | string) => onProgress?.(c.length));
        rs.on('error', (e) => d.destroy(e));
        rs.pipe(d);
        await dClosed;

        if (!(storStart.code === 226 || storStart.code === 250)) {
          const fin = await s.readReply();
          if (fin.code >= 400) throw new Error(`FTP STOR error: ${fin.code} ${fin.text}`);
        }
        const sess = s;
        s = null;
        this.release(sess, true);
        return;
      } catch (err: any) {
        if (s) this.release(s, false);
        if (data) data.destroy();
        if (inStream) inStream.destroy();
        if (this.aborted) throw err;
        if (err instanceof FtpLimitError && canYield) throw err;
        if (attempt >= maxRetries) throw err;
        console.warn(`[FTP Upload] Attempt ${attempt} interrupted (${err?.message || err}). Retrying...`);
        await sleep(attempt === 1 ? 300 : 1500);
      }
    }
  }

  // ───────────────────────── segmented upload ─────────────────────────

  public async deleteRemote(remoteFilePath: string): Promise<void> {
    try {
      const s = await this.acquire();
      let ok = false;
      try {
        await this.cd(s, path.posix.dirname(remoteFilePath));
        await s.sendCmd(`DELE ${path.posix.basename(remoteFilePath)}`);
        ok = true;
      } finally {
        this.release(s, ok);
      }
    } catch (_) {}
  }

  /** Write one range to remoteName at offset. Offset 0 uses plain STOR, others REST+STOR. */
  private async pushRange(
    s: FtpSession,
    remoteName: string,
    makeStream: () => Readable,
    offset: number,
    st: { done: number },
    onProgress?: (n: number) => void
  ): Promise<void> {
    const { dataHost, dataPort } = await this.pasv(s.sendCmd);
    const data = await this.connectData(dataHost, dataPort);
    const closed = new Promise<void>((res, rej) => {
      data.on('close', () => res());
      data.on('error', rej);
    });
    closed.catch(() => {});
    let inStream: Readable | null = null;
    try {
      if (offset > 0) {
        const rr = await s.sendCmd(`REST ${offset}`);
        if (rr.code !== 350) throw new FtpRestError(`REST rejected: ${rr.code} ${rr.text}`);
      }
      const start = await s.sendCmd(`STOR ${remoteName}`);
      if (start.code >= 400) throw new Error(`FTP STOR rejected: ${start.code} ${start.text}`);
      s.socket.setTimeout(0);
      inStream = makeStream();
      inStream.on('data', (c: Buffer | string) => {
        st.done += c.length;
        onProgress?.(c.length);
      });
      inStream.on('error', (e) => data.destroy(e));
      inStream.pipe(data);
      await closed;
      if (!(start.code === 226 || start.code === 250)) {
        const fin = await s.readReply();
        if (fin.code >= 400) throw new Error(`FTP STOR error: ${fin.code} ${fin.text}`);
      }
    } catch (e) {
      data.destroy();
      inStream?.destroy();
      throw e;
    }
  }

  private async putRange(
    local: string,
    remoteFilePath: string,
    seg: Seg,
    onProgress: ((n: number) => void) | undefined,
    canYield: boolean
  ): Promise<void> {
    const dir = path.posix.dirname(remoteFilePath);
    const name = path.posix.basename(remoteFilePath);
    let attempt = 0;
    while (true) {
      attempt++;
      let s: FtpSession | null = null;
      try {
        s = await this.acquire();
        await this.cd(s, dir);
        await this.pushRange(
          s,
          name,
          () => fs.createReadStream(local, { start: seg.start, end: seg.start + seg.len - 1, highWaterMark: 1024 * 1024 }),
          seg.start,
          seg.st,
          onProgress
        );
        const sess = s;
        s = null;
        this.release(sess, true);
        return;
      } catch (err: any) {
        if (s) this.release(s, false);
        if (seg.st.done > 0) {
          onProgress?.(-seg.st.done);
          seg.st.done = 0;
        }
        if (err instanceof FtpRestError) throw err;
        if (err instanceof FtpLimitError && canYield) throw err;
        if (attempt >= 5) throw err;
        console.warn(`[FTP Upload] Segment attempt ${attempt} interrupted (${err?.message || err}). Retrying...`);
        await sleep(attempt === 1 ? 300 : 1500);
      }
    }
  }

  private async uploadSegmented(local: string, remoteFilePath: string, size: number, onProgress: (n: number) => void): Promise<void> {
    const dir = path.posix.dirname(remoteFilePath);
    const name = path.posix.basename(remoteFilePath);
    let sent = 0;
    const counted = (n: number) => {
      sent += n;
      onProgress(n);
    };

    // fresh empty file so parallel ranges never race on creation or inherit a stale tail
    let s = await this.acquire();
    let ok = false;
    try {
      if (dir && dir !== '.' && dir !== '/') await this.ensureRemoteDir(s, dir);
      await this.cd(s, dir);
      await s.sendCmd(`DELE ${name}`);
      const { dataHost, dataPort } = await this.pasv(s.sendCmd);
      const d = await this.connectData(dataHost, dataPort);
      const closed = new Promise<void>((res) => {
        d.on('close', () => res());
        d.on('error', () => res());
      });
      const r = await s.sendCmd(`STOR ${name}`);
      if (r.code >= 400) {
        d.destroy();
        throw new Error(`FTP STOR rejected: ${r.code} ${r.text}`);
      }
      s.socket.setTimeout(0);
      d.end();
      await closed;
      if (!(r.code === 226 || r.code === 250)) await s.readReply();
      ok = true;
    } finally {
      this.release(s, ok);
    }

    const segs = this.makeSegs(size, 4);
    await this.runAdaptive(segs, (seg, solo) => this.putRange(local, remoteFilePath, seg, counted, !solo), {
      initial: segs.length,
      max: segs.length,
      climb: false,
      bytes: () => sent,
    });

    // integrity gate: remote size must match exactly
    s = await this.acquire();
    ok = false;
    try {
      await this.cd(s, dir);
      const r = await s.sendCmd(`SIZE ${name}`);
      ok = true;
      if (!(r.code === 213 && parseInt(r.text.trim(), 10) === size)) {
        throw new Error(`size mismatch after segmented upload (${r.code} ${r.text})`);
      }
    } finally {
      this.release(s, ok);
    }
  }

  /** One-time per server: write two ranges out of order, read back, compare. */
  private async probeStorRest(dir: string): Promise<boolean> {
    const key = `${this.config.host}:${this.config.port}`;
    const hit = SimpleFtpClient.storRestCache.get(key);
    if (hit !== undefined) return hit;
    const name = `.lanbeam_probe_${Date.now().toString(36)}.tmp`;
    let ok = false;
    try {
      const put = async (off: number, txt: string) => {
        const s = await this.acquire();
        let good = false;
        try {
          if (dir && dir !== '.' && dir !== '/') await this.ensureRemoteDir(s, dir);
          await this.cd(s, dir);
          await this.pushRange(s, name, () => Readable.from([Buffer.from(txt)]), off, { done: 0 });
          good = true;
        } finally {
          this.release(s, good);
        }
      };
      await put(4, 'BBBB');
      await put(0, 'AAAA');

      const s = await this.acquire();
      let good = false;
      let got = '';
      try {
        await this.cd(s, dir);
        const { dataHost, dataPort } = await this.pasv(s.sendCmd);
        const d = await this.connectData(dataHost, dataPort);
        const chunks: Buffer[] = [];
        const ended = new Promise<void>((res, rej) => {
          d.on('data', (c) => chunks.push(c as Buffer));
          d.on('end', () => res());
          d.on('error', rej);
        });
        ended.catch(() => {});
        const r = await s.sendCmd(`RETR ${name}`);
        if (r.code >= 400) {
          d.destroy();
          throw new Error(`probe RETR failed: ${r.code}`);
        }
        s.socket.setTimeout(0);
        await ended;
        if (!(r.code === 226 || r.code === 250)) await s.readReply();
        got = Buffer.concat(chunks).toString();
        good = true;
      } finally {
        this.release(s, good);
      }
      ok = got === 'AAAABBBB';
    } catch (e: any) {
      console.warn(`[FTP] STOR+REST probe failed: ${e?.message || e}`);
    }
    await this.deleteRemote(`${dir === '/' || !dir ? '' : dir}/${name}`);
    console.log(`[FTP] segmented upload ${ok ? 'ENABLED' : 'disabled'} for ${key}`);
    SimpleFtpClient.storRestCache.set(key, ok);
    return ok;
  }

  /** Upload many files: small ones in parallel (adaptive), big ones segmented one at a time. Any failure aborts the batch. */
  async uploadMany(files: FtpUploadJob[], onProgress?: (n: number) => void, maxParallel = 4): Promise<void> {
    let bytes = 0;
    const wrap = (n: number) => {
      bytes += n;
      onProgress?.(n);
    };
    const small = files.filter((f) => f.size < SEG_MIN);
    const big = files.filter((f) => f.size >= SEG_MIN);
    await this.runAdaptive(small, (f, solo) => this.uploadFile(f.local, f.remote, wrap, !solo), {
      initial: 3,
      max: maxParallel,
      climb: true,
      bytes: () => bytes,
    });
    for (const f of big) await this.uploadFile(f.local, f.remote, wrap, false);
  }

  // ───────────────────────── file ops (delete / rename / move / mkdir) ─────────────────────────

  private async withSession<T>(fn: (s: FtpSession) => Promise<T>): Promise<T> {
    const s = await this.acquire();
    let ok = false;
    try {
      const r = await fn(s);
      ok = true;
      return r;
    } catch (e: any) {
      ok = !!e?.ftpReply; // FTP-level refusal keeps the session healthy
      throw e;
    } finally {
      this.release(s, ok);
    }
  }

  private async cmdOk(s: FtpSession, cmd: string, okMax = 399): Promise<Reply> {
    const r = await s.sendCmd(cmd);
    if (r.code >= 400 || r.code > okMax) {
      const e: any = new Error(`${cmd.split(' ')[0]} failed (${r.code}): ${r.text}`);
      e.ftpReply = true;
      throw e;
    }
    return r;
  }

  /** Delete a file or a whole folder tree. Throws on failure. */
  async removePath(remotePath: string): Promise<void> {
    const p = remotePath.replace(/\/+$/, '') || '/';
    if (p === '/') throw new Error('Refusing to delete root');
    const r = await this.withSession((s) => s.sendCmd(`DELE ${p}`));
    if (r.code < 400) return;
    await this.removeDir(p);
  }

  private async removeDir(dir: string): Promise<void> {
    const entries = await this.list(dir);
    for (const e of entries) {
      const child = `${dir === '/' ? '' : dir}/${e.name}`;
      if (e.isDirectory) await this.removeDir(child);
      else await this.withSession((s) => this.cmdOk(s, `DELE ${child}`));
    }
    await this.withSession((s) => this.cmdOk(s, `RMD ${dir}`));
  }

  /** Rename or move (same server). Creates destination parent folders if missing. */
  async renameRemote(from: string, to: string): Promise<void> {
    const destDir = path.posix.dirname(to);
    await this.withSession(async (s) => {
      if (destDir && destDir !== '/' && destDir !== '.') await this.ensureRemoteDir(s, destDir);
      await this.cmdOk(s, `RNFR ${from}`, 399);
      await this.cmdOk(s, `RNTO ${to}`);
    });
    this.madeDirs.clear();
  }

  async makeDir(remotePath: string): Promise<void> {
    await this.withSession((s) => this.cmdOk(s, `MKD ${remotePath}`));
  }

  private async ensureRemoteDir(s: FtpSession, remotePath: string) {
    const parts = remotePath.split('/').filter(Boolean);
    let cur = '';
    for (const part of parts) {
      cur += '/' + part;
      if (this.madeDirs.has(cur)) continue;
      try {
        await s.sendCmd(`MKD ${cur}`);
        this.madeDirs.add(cur);
      } catch (_) {}
    }
  }

  // ───────────────────────── listing parse ─────────────────────────

  private decodeFilename(rawName: Buffer): string {
    // Try UTF-8 first (strict without replacement characters)
    try {
      const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
      return utf8Decoder.decode(rawName);
    } catch (_) {}

    // Next try GB18030 / GBK (standard encoding for Chinese Android FTP servers like SwiFTP)
    try {
      const gbkDecoder = new TextDecoder('gb18030', { fatal: true });
      return gbkDecoder.decode(rawName);
    } catch (_) {}

    // Fallback to UTF-8 with replacement or binary
    return rawName.toString('utf8');
  }

  private parseListing(rawInput: Buffer | string): FtpEntry[] {
    const rawBuf = typeof rawInput === 'string' ? Buffer.from(rawInput, 'utf8') : rawInput;
    const binaryStr = rawBuf.toString('binary');
    const lines = binaryStr.split(/\r?\n/);
    const results: FtpEntry[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('total ')) continue;

      const unixMatch = trimmed.match(/^([drwxls\-]{10})\s+\d+\s+\S+\s+\S+\s+(\d+)\s+([A-Za-z]{3}\s+\d+\s+[\d:]+)\s+(.+)$/);
      if (unixMatch) {
        const isDir = unixMatch[1].startsWith('d') || unixMatch[1].startsWith('l');
        const size = parseInt(unixMatch[2], 10) || 0;
        const rawNameBinary = unixMatch[4].trim();
        if (rawNameBinary === '.' || rawNameBinary === '..') continue;
        const rawName = Buffer.from(rawNameBinary, 'binary');
        const name = this.decodeFilename(rawName);
        results.push({ name, rawName, isDirectory: isDir, size, mtime: Date.now() });
        continue;
      }

      const dosMatch = trimmed.match(/^(\d{2}[-/]\d{2}[-/]\d{2,4}\s+\d{2}:\d{2}(?:[AP]M)?)\s+(<DIR>|\d+)\s+(.+)$/i);
      if (dosMatch) {
        const isDir = dosMatch[2].toUpperCase() === '<DIR>';
        const size = isDir ? 0 : parseInt(dosMatch[2], 10) || 0;
        const rawNameBinary = dosMatch[3].trim();
        if (rawNameBinary === '.' || rawNameBinary === '..') continue;
        const rawName = Buffer.from(rawNameBinary, 'binary');
        const name = this.decodeFilename(rawName);
        results.push({ name, rawName, isDirectory: isDir, size, mtime: Date.now() });
        continue;
      }

      const parts = trimmed.split(/\s+/);
      if (parts.length >= 4) {
        const rawNameBinary = parts.slice(3).join(' ');
        if (rawNameBinary === '.' || rawNameBinary === '..') continue;
        const rawName = Buffer.from(rawNameBinary, 'binary');
        const name = this.decodeFilename(rawName);
        results.push({ name, rawName, isDirectory: trimmed.toLowerCase().includes('dir'), size: 0, mtime: Date.now() });
      }
    }

    return results;
  }
}