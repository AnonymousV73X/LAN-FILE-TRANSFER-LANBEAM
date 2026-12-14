/**
 * LANBeam — Eco database.
 * SQLite (WAL, synchronous=FULL): a committed write survives crash/power cut.
 * Bodies are encrypted per-row with safeStorage (account-bound). Snapshots are
 * VACUUM INTO copies (same protection). Mirror + exports are passphrase
 * encrypted (scrypt + AES-256-GCM) so they restore after a Windows reinstall.
 */
import { app, safeStorage } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { randomBytes, scryptSync, createCipheriv, createDecipheriv, randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import { log } from './logger';
import type { EcoCard } from './store';


const TRASH_DAYS = 30;
const KEEP_HOURLY = 10;
const KEEP_DAILY = 7;
const KEEP_MIRROR = 20;
const VERSIONS_PER_CARD = 5;
const SNAP_DEBOUNCE_MS = 60_000;
const MAGIC = Buffer.from('LBECO1');
const KMAGIC = Buffer.from('LBECOK');
const KDF_N = 1 << 16;

export interface EcoTrashCard extends EcoCard { deletedAt: number; }
export interface EcoMirrorStatus { dir: string; hasPassphrase: boolean; lastOk: number; lastError: string; }
export type EcoMethod = 'password' | 'pin' | 'phone';
interface Slot { type: EcoMethod; salt?: string; n?: number; wrapped: string; pepper?: string; deviceId?: string; deviceName?: string; }
interface LockCfg { autoLockMin: number; slots: Slot[]; salt?: string; n?: number; wrapped?: string; }
interface EcoConfig { mirrorDir?: string; passphraseEnc?: string; lastOk?: number; lastError?: string; lock?: LockCfg; }
export interface EcoLockStatus { enabled: boolean; locked: boolean; autoLockMin: number; methods: EcoMethod[]; phoneName: string; phoneDeviceId: string; }
/** '' when acceptable. Password: 8+ chars with a special character. PIN: 6-12 digits. */
export function checkSecret(type: 'pin' | 'password', s: string): string {
  if (type === 'pin') return /^\d{6,12}$/.test(s) ? '' : 'PIN must be 6 to 12 digits';
  return s.length >= 8 && /[^A-Za-z0-9\s]/.test(s) ? '' : 'Password needs 8+ characters including a special character (! @ # $ ...)';
}
export class EcoLockedError extends Error { constructor() { super('Eco is locked'); } }

// ── password lock: random 256-bit DEK wrapped by scrypt(password) ──
function kdf(pass: string, salt: Buffer, n: number): Buffer {
  return scryptSync(pass.normalize('NFKC'), salt, 32, { N: n, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
}
function sealK(plain: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(KMAGIC);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}
function openK(buf: Buffer, key: Buffer): Buffer {
  const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  d.setAAD(KMAGIC);
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]);
}

// ── crypto helpers ─────────────────────────────────────────────
function encBody(s: string): string {
  try {
    if (safeStorage.isEncryptionAvailable()) return 'e:' + safeStorage.encryptString(s).toString('base64');
  } catch { /* fall through */ }
  return 'r:' + Buffer.from(s, 'utf8').toString('base64');
}
function decBody(s: string): string {
  if (s.startsWith('e:')) return safeStorage.decryptString(Buffer.from(s.slice(2), 'base64'));
  if (s.startsWith('r:')) return Buffer.from(s.slice(2), 'base64').toString('utf8');
  throw new Error('bad body');
}
export function encryptWithPassphrase(plain: Buffer, pass: string): Buffer {
  const salt = randomBytes(16), iv = randomBytes(12);
  const key = scryptSync(pass, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(MAGIC);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), ct]);
}
export function decryptWithPassphrase(buf: Buffer, pass: string): Buffer {
  if (buf.length < MAGIC.length + 44 || !buf.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Not an Eco backup');
  let o = MAGIC.length;
  const salt = buf.subarray(o, o += 16), iv = buf.subarray(o, o += 12), tag = buf.subarray(o, o += 16);
  const key = scryptSync(pass, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(MAGIC);
  d.setAuthTag(tag);
  try { return Buffer.concat([d.update(buf.subarray(o)), d.final()]); }
  catch { throw new Error('Wrong passphrase or damaged file'); }
}

// ── fs helpers ─────────────────────────────────────────────────
function writeAtomic(file: string, data: Buffer): void {
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
const pad = (n: number) => String(n).padStart(2, '0');
function stamp(d = new Date()) {
  const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  return { day, hour: day + pad(d.getHours()), full: day + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) };
}
function rotate(dir: string, prefix: string, ext: string, keep: number): void {
  try {
    const files = fs.readdirSync(dir).filter(f => f.startsWith(prefix) && f.endsWith(ext)).sort().reverse();
    for (const f of files.slice(keep)) { try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ } }
  } catch { /* ignore */ }
}

export class EcoDb extends EventEmitter {
  readonly dir: string;
  readonly dbPath: string;
  readonly backupDir: string;
  private db: any;
  private cfgPath: string;
  private snapTimer: NodeJS.Timeout | null = null;
  private hourTimer: NodeJS.Timeout | null = null;
  private dirty = false;
  private dek: Buffer | null = null;
  private lockOn = false;
  private autoMin = 0;
  private lockTimer: NodeJS.Timeout | null = null;
  private fails = 0;
  private lockedUntil = 0;
  /** Decrypted live cards, kept in RAM so reads never re-decrypt the whole table. */
  private cache: Map<string, EcoCard> | null = null;
  /** Set when boot had to restore: number of items recovered (0 = none). */
  recoveredCount = 0;

  constructor() {
    super();
    this.dir = path.join(app.getPath('userData'), 'eco');
    this.backupDir = path.join(this.dir, 'backups');
    this.dbPath = path.join(this.dir, 'eco.db');
    this.cfgPath = path.join(this.dir, 'eco-config.json');
    fs.mkdirSync(this.backupDir, { recursive: true });
    const lk = this.readCfg().lock;
    this.lockOn = !!lk;
    this.autoMin = lk?.autoLockMin ?? 0;
    this.db = this.openWithHeal();
    this.purgeTrash();
    this.hourTimer = setInterval(() => { if (this.dirty) this.snapshot(); }, 60 * 60 * 1000);
    this.hourTimer.unref?.();
  }

  // ── open / validate / self-heal ──────────────────────────────
  private openRaw(file: string): any {
    // Lazy: a missing/unbuildable native module must never crash app startup.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Database = require('better-sqlite3');
    const db = new Database(file);
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = FULL');
    db.pragma('foreign_keys = ON');
    db.exec(`
      CREATE TABLE IF NOT EXISTS cards(
        id TEXT PRIMARY KEY, body TEXT NOT NULL, author TEXT NOT NULL, author_id TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        deleted_at INTEGER);
      CREATE INDEX IF NOT EXISTS idx_cards_del ON cards(deleted_at);
      CREATE TABLE IF NOT EXISTS versions(
        vid INTEGER PRIMARY KEY AUTOINCREMENT, card_id TEXT NOT NULL, body TEXT NOT NULL, saved_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_ver_card ON versions(card_id);
      CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);`);
    return db;
  }

  /** Throws unless the file is a healthy DB whose bodies all decrypt. */
  private validate(db: any): number {
    const qc = db.pragma('quick_check', { simple: true });
    if (qc !== 'ok') throw new Error('quick_check: ' + qc);
    const rows = db.prepare('SELECT body FROM cards').all() as { body: string }[];
    for (const r of rows) if (!r.body.startsWith('k:')) decBody(r.body);
    return rows.length;
  }

  private openWithHeal(): any {
    if (fs.existsSync(this.dbPath)) {
      try {
        const db = this.openRaw(this.dbPath);
        this.validate(db);
        return db;
      } catch (e) {
        log.error('[eco] DB failed validation, healing:', e);
        this.quarantine();
      }
    }
    // Restore newest good snapshot.
    const snaps = fs.readdirSync(this.backupDir).filter(f => f.endsWith('.db')).sort().reverse();
    for (const f of snaps) {
      const src = path.join(this.backupDir, f);
      try {
        const probe = this.openRaw(src);
        let n = 0;
        try { n = this.validate(probe); } finally { probe.close(); }
        fs.copyFileSync(src, this.dbPath);
        const db = this.openRaw(this.dbPath);
        this.recoveredCount = n;
        log.warn(`[eco] restored ${n} item(s) from ${f}`);
        return db;
      } catch (e) { log.warn('[eco] snapshot unusable:', f, e); }
    }
    return this.openRaw(this.dbPath);
  }

  private quarantine(): void {
    const t = stamp().full;
    for (const sfx of ['', '-wal', '-shm']) {
      const p = this.dbPath + sfx;
      try { if (fs.existsSync(p)) fs.renameSync(p, `${this.dbPath}.corrupt-${t}${sfx}`); } catch { /* ignore */ }
    }
  }

  // ── row mapping ──────────────────────────────────────────────
  private toCard(r: any): EcoCard {
    return { id: r.id, text: this.dec(r.body), author: r.author, authorId: r.author_id, pinned: !!r.pinned, createdAt: r.created_at, updatedAt: r.updated_at };
  }

  // ── password lock ────────────────────────────────────────────
  private enc(s: string): string {
    if (this.lockOn) {
      if (!this.dek) throw new EcoLockedError();
      return 'k:' + sealK(Buffer.from(s, 'utf8'), this.dek).toString('base64');
    }
    return encBody(s);
  }
  private dec(s: string): string {
    if (s.startsWith('k:')) {
      if (!this.dek) throw new EcoLockedError();
      return openK(Buffer.from(s.slice(2), 'base64'), this.dek).toString('utf8');
    }
    return decBody(s);
  }
  isLocked(): boolean { return this.lockOn && !this.dek; }
  private assertOpen(): void {
    if (this.isLocked()) throw new EcoLockedError();
    this.activity();
  }
  private activity(): void {
    if (this.lockTimer) { clearTimeout(this.lockTimer); this.lockTimer = null; }
    if (!this.dek || this.autoMin <= 0) return;
    this.lockTimer = setTimeout(() => this.lock(), this.autoMin * 60_000);
    this.lockTimer.unref?.();
  }

  // ── key slots: one DEK, wrapped once per unlock method ───────
  private lockCfg(): LockCfg | null {
    const l = this.readCfg().lock;
    if (!l) return null;
    if (!l.slots) l.slots = l.wrapped ? [{ type: 'password', salt: l.salt, n: l.n, wrapped: l.wrapped }] : [];
    return l;
  }
  private saveLock(l: LockCfg | null): void {
    const cfg = this.readCfg();
    if (l) cfg.lock = { autoLockMin: l.autoLockMin, slots: l.slots }; else delete cfg.lock;
    writeAtomic(this.cfgPath, Buffer.from(JSON.stringify(cfg)));   // strict: throws on failure
  }
  private slotKey(slot: Slot, secret: string): Buffer {
    const salt = Buffer.from(slot.salt!, 'base64');
    // PIN keys also mix in a random pepper sealed by the Windows account, so a stolen
    // eco-config.json alone can't be brute-forced offline (6 digits would fall in hours).
    if (slot.type === 'pin') return kdf(secret, Buffer.concat([salt, Buffer.from(decBody(slot.pepper!), 'base64')]), slot.n!);
    return kdf(secret, salt, slot.n!);
  }
  private newSlot(type: 'pin' | 'password', secret: string, dek: Buffer): Slot {
    const bad = checkSecret(type, secret);
    if (bad) throw new Error(bad);
    const slot: Slot = { type, salt: randomBytes(16).toString('base64'), n: KDF_N, wrapped: '' };
    if (type === 'pin') {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('A PIN needs Windows account encryption, which is unavailable here. Use a password.');
      slot.pepper = encBody(randomBytes(32).toString('base64'));
    }
    slot.wrapped = sealK(dek, this.slotKey(slot, secret)).toString('base64');
    return slot;
  }
  private hit(): void {
    this.fails++;
    if (this.fails >= 5) this.lockedUntil = Date.now() + Math.min(15 * 60_000, 30_000 * 2 ** (this.fails - 5));
  }
  private throttle(): void {
    const wait = this.lockedUntil - Date.now();
    if (wait > 0) throw new Error(`Too many attempts. Try again in ${Math.ceil(wait / 1000)}s`);
  }
  private ok(): void { this.fails = 0; this.lockedUntil = 0; }

  /** Throttled PIN/password check → DEK. 5 misses, then 30 s doubling up to 15 min. */
  private derive(secret: string, only?: EcoMethod): { dek: Buffer; slot: Slot } {
    const l = this.lockCfg();
    if (!l) throw new Error('No lock is set');
    this.throttle();
    secret = String(secret ?? '');
    const cands = l.slots.filter(s => s.type !== 'phone' && (!only || s.type === only));
    for (const s of cands) {
      if (s.type === 'pin' && !/^\d{6,12}$/.test(secret)) continue;
      try { const dek = openK(Buffer.from(s.wrapped, 'base64'), this.slotKey(s, secret)); this.ok(); return { dek, slot: s }; } catch { /* next */ }
    }
    this.hit();
    throw new Error(cands.length === 1 ? `Wrong ${cands[0].type === 'pin' ? 'PIN' : 'password'}` : 'Wrong PIN or password');
  }

  /** Re-auth for sensitive changes: PIN/password when one exists, else an unlocked session. */
  private proof(secret: string): void {
    const l = this.lockCfg();
    if (l && l.slots.some(s => s.type !== 'phone')) { const { dek } = this.derive(secret); if (dek !== this.dek) dek.fill(0); return; }
    if (this.isLocked()) throw new EcoLockedError();
  }
  verifyProof(secret: string): void { this.proof(secret); }

  lockStatus(): EcoLockStatus {
    const l = this.lockCfg();
    const ph = l?.slots.find(s => s.type === 'phone');
    return {
      enabled: this.lockOn, locked: this.isLocked(), autoLockMin: this.autoMin,
      methods: [...new Set((l?.slots ?? []).map(s => s.type))],
      phoneName: ph?.deviceName || '', phoneDeviceId: ph?.deviceId || '',
    };
  }

  lock(): void {
    if (!this.lockOn) return;
    if (this.dek) { this.dek.fill(0); this.dek = null; }
    if (this.lockTimer) { clearTimeout(this.lockTimer); this.lockTimer = null; }
    this.cache = null;
    this.emit('locked');
  }

  private afterUnlock(dek: Buffer): void {
    this.dek = dek;
    this.cache = null;
    this.activity();
    // Finish any half-done enable (crash between key write and row re-encrypt).
    try { this.reencrypt(b => !b.startsWith('k:'), s => this.enc(s)); } catch (e) { log.error('[eco] straggler migrate failed', e); }
  }

  unlock(secret: string): void {
    if (!this.lockOn || this.dek) return;
    this.afterUnlock(this.derive(secret).dek);
  }

  /** Phone key: the phone presents its 256-bit secret; it is the only thing that opens the phone slot. */
  unlockWithPhoneKey(deviceId: string, keyB64: string): void {
    if (!this.lockOn || this.dek) return;
    const l = this.lockCfg();
    const slot = l?.slots.find(s => s.type === 'phone' && s.deviceId === deviceId);
    if (!slot) throw new Error('This phone is not an Eco key');
    this.throttle();
    try {
      const key = Buffer.from(String(keyB64 ?? ''), 'base64');
      if (key.length !== 32) throw new Error('bad key');
      this.afterUnlock(openK(Buffer.from(slot.wrapped, 'base64'), key));
      this.ok();
    } catch (e) {
      if (this.dek) throw e;
      this.hit();
      throw new Error('Phone key rejected');
    }
  }

  private reencrypt(want: (body: string) => boolean, fn: (plain: string) => string): void {
    const tx = this.db.transaction(() => {
      for (const [tbl, key] of [['cards', 'id'], ['versions', 'vid']] as const) {
        const rows = this.db.prepare(`SELECT ${key} AS k, body FROM ${tbl}`).all() as { k: any; body: string }[];
        const up = this.db.prepare(`UPDATE ${tbl} SET body=? WHERE ${key}=?`);
        for (const r of rows) {
          if (!want(r.body)) continue;
          try { up.run(fn(this.dec(r.body)), r.k); }
          catch (e) {
            if (tbl === 'cards') throw e;
            this.db.prepare('DELETE FROM versions WHERE vid=?').run(r.k);
          }
        }
      }
    });
    tx();
  }

  /** Old snapshots/quarantine files hold pre-lock bodies: delete, compact, re-snapshot. */
  private scrub(): void {
    try {
      for (const f of fs.readdirSync(this.backupDir)) if (/\.db(\.tmp)?$/.test(f)) { try { fs.unlinkSync(path.join(this.backupDir, f)); } catch { /* ignore */ } }
      for (const f of fs.readdirSync(this.dir)) if (f.startsWith('eco.db.corrupt-')) { try { fs.unlinkSync(path.join(this.dir, f)); } catch { /* ignore */ } }
      this.db.pragma('wal_checkpoint(TRUNCATE)');
      this.db.exec('VACUUM');
    } catch (e) { log.error('[eco] scrub failed:', e); }
    this.snapshot();
  }

  /** First method: PIN or password. */
  enableLock(type: 'pin' | 'password', secret: string): void {
    if (this.lockOn) throw new Error('A lock is already set');
    const dek = randomBytes(32);
    const slot = this.newSlot(type, String(secret ?? ''), dek);
    // Key first, rows second: a crash in between leaves every row readable (prefix dispatch).
    this.saveLock({ autoLockMin: 5, slots: [slot] });
    this.lockOn = true; this.dek = dek; this.autoMin = 5; this.cache = null;
    this.reencrypt(b => !b.startsWith('k:'), s => this.enc(s));
    this.scrub();
    this.activity();
  }

  private requireOpenLock(): LockCfg {
    const l = this.lockCfg();
    if (!l) throw new Error('No lock is set');
    if (!this.dek) throw new EcoLockedError();
    return l;
  }

  addMethod(type: 'pin' | 'password', secret: string, proof: string): void {
    const l = this.requireOpenLock();
    this.proof(proof);
    const slot = this.newSlot(type, String(secret ?? ''), this.dek!);
    l.slots = l.slots.filter(s => s.type !== type).concat(slot);
    this.saveLock(l);
  }

  /** Returns the phone's secret (base64). The PC never stores it. */
  addPhoneSlot(deviceId: string, name: string): string {
    const l = this.requireOpenLock();
    if (!l.slots.some(s => s.type !== 'phone')) throw new Error('Set a PIN or password first');
    const key = randomBytes(32);
    l.slots = l.slots.filter(s => s.type !== 'phone').concat({ type: 'phone', deviceId, deviceName: name, wrapped: sealK(this.dek!, key).toString('base64') });
    this.saveLock(l);
    const out = key.toString('base64');
    key.fill(0);
    return out;
  }

  removeMethod(type: EcoMethod, proof: string): void {
    const l = this.requireOpenLock();
    this.proof(proof);
    const rest = l.slots.filter(s => s.type !== type);
    if (rest.length === l.slots.length) throw new Error('That method is not set');
    if (!rest.some(s => s.type !== 'phone')) {
      if (rest.length) throw new Error('Keep a PIN or password as a backup for the phone key. Remove the phone key first.');
      this.teardown();
      return;
    }
    l.slots = rest;
    this.saveLock(l);
  }

  private teardown(): void {
    this.reencrypt(b => b.startsWith('k:'), s => encBody(s));
    this.saveLock(null);
    this.lockOn = false; this.autoMin = 0; this.cache = null;
    if (this.dek) { this.dek.fill(0); this.dek = null; }
    if (this.lockTimer) { clearTimeout(this.lockTimer); this.lockTimer = null; }
    this.scrub();
  }

  changeSecret(type: 'pin' | 'password', oldSecret: string, next: string): void {
    const l = this.lockCfg();
    if (!l || !l.slots.some(s => s.type === type)) throw new Error('That method is not set');
    const { dek } = this.derive(oldSecret, type);
    try {
      const slot = this.newSlot(type, String(next ?? ''), dek);
      l.slots = l.slots.map(s => (s.type === type ? slot : s));
      this.saveLock(l);
    } finally { if (dek !== this.dek) dek.fill(0); }
  }

  setAutoLock(min: number): void {
    this.assertOpen();
    const m = Math.max(0, Math.min(1440, Math.floor(Number(min) || 0)));
    const l = this.lockCfg();
    if (!l) throw new Error('No lock is set');
    l.autoLockMin = m;
    this.saveLock(l);
    this.autoMin = m;
    this.activity();
  }

  list(): EcoCard[] {
    if (this.isLocked()) return [];
    this.activity();
    if (!this.cache) {
      const rows = this.db.prepare('SELECT * FROM cards WHERE deleted_at IS NULL').all();
      const m = new Map<string, EcoCard>();
      for (const r of rows) { try { m.set(r.id, this.toCard(r)); } catch (e) { log.error('[eco] undecryptable row', r.id); } }
      this.cache = m;
    }
    return [...this.cache.values()];
  }

  trash(): EcoTrashCard[] {
    if (this.isLocked()) return [];
    const rows = this.db.prepare('SELECT * FROM cards WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC').all();
    const out: EcoTrashCard[] = [];
    for (const r of rows) { try { out.push({ ...this.toCard(r), deletedAt: r.deleted_at }); } catch { /* skip */ } }
    return out;
  }

  count(): number { return (this.db.prepare('SELECT COUNT(*) c FROM cards').get() as any).c; }
  hasMeta(k: string): boolean { return !!this.db.prepare('SELECT 1 FROM meta WHERE k=?').get(k); }
  setMeta(k: string, v: string): void { this.db.prepare('INSERT OR REPLACE INTO meta(k,v) VALUES(?,?)').run(k, v); }

  // ── mutations (each is one committed transaction) ────────────
  insert(c: EcoCard): void {
    this.assertOpen();
    const r = this.db.prepare('INSERT OR IGNORE INTO cards(id,body,author,author_id,pinned,created_at,updated_at) VALUES(?,?,?,?,?,?,?)')
      .run(c.id, this.enc(c.text), c.author, c.authorId, c.pinned ? 1 : 0, c.createdAt, c.updatedAt);
    if (r.changes) this.cache?.set(c.id, { ...c });
    this.touch();
  }

  update(id: string, text: string | undefined, pinned: boolean | undefined): EcoCard | null {
    this.assertOpen();
    const tx = this.db.transaction(() => {
      const r = this.db.prepare('SELECT * FROM cards WHERE id=? AND deleted_at IS NULL').get(id);
      if (!r) return null;
      const now = Date.now();
      if (typeof text === 'string') {
        this.db.prepare('INSERT INTO versions(card_id,body,saved_at) VALUES(?,?,?)').run(id, r.body, r.updated_at);
        this.db.prepare('DELETE FROM versions WHERE card_id=? AND vid NOT IN (SELECT vid FROM versions WHERE card_id=? ORDER BY vid DESC LIMIT ?)').run(id, id, VERSIONS_PER_CARD);
      }
      this.db.prepare('UPDATE cards SET body=?, pinned=?, updated_at=? WHERE id=?')
        .run(typeof text === 'string' ? this.enc(text) : r.body, typeof pinned === 'boolean' ? (pinned ? 1 : 0) : r.pinned, now, id);
      return this.toCard(this.db.prepare('SELECT * FROM cards WHERE id=?').get(id));
    });
    const out = tx();
    if (out) { this.cache?.set(out.id, out); this.touch(); }
    return out;
  }

  /** Soft delete → Trash. */
  trashCard(id: string): boolean {
    this.assertOpen();
    const r = this.db.prepare('UPDATE cards SET deleted_at=? WHERE id=? AND deleted_at IS NULL').run(Date.now(), id);
    if (r.changes) { this.cache?.delete(id); this.touch(); }
    return r.changes > 0;
  }

  restore(id: string): boolean {
    this.assertOpen();
    const r = this.db.prepare('UPDATE cards SET deleted_at=NULL WHERE id=? AND deleted_at IS NOT NULL').run(id);
    if (r.changes) {
      const row = this.db.prepare('SELECT * FROM cards WHERE id=?').get(id);
      try { if (row) this.cache?.set(id, this.toCard(row)); } catch { this.cache = null; }
      this.touch();
    }
    return r.changes > 0;
  }

  /** Permanent delete of one trashed card (explicit user action only). */
  purgeOne(id: string): boolean {
    this.assertOpen();
    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM versions WHERE card_id=?').run(id);
      return this.db.prepare('DELETE FROM cards WHERE id=? AND deleted_at IS NOT NULL').run(id).changes > 0;
    });
    const ok = tx();
    if (ok) this.touch();
    return ok;
  }

  private purgeTrash(): void {
    const cutoff = Date.now() - TRASH_DAYS * 86400_000;
    this.db.prepare('DELETE FROM versions WHERE card_id IN (SELECT id FROM cards WHERE deleted_at IS NOT NULL AND deleted_at < ?)').run(cutoff);
    this.db.prepare('DELETE FROM cards WHERE deleted_at IS NOT NULL AND deleted_at < ?').run(cutoff);
  }

  /** Oldest non-pinned live cards beyond the cap go to Trash (never hard-deleted). */
  enforceCap(max: number): void {
    const rows = this.db.prepare('SELECT id FROM cards WHERE deleted_at IS NULL AND pinned=0 ORDER BY created_at DESC').all() as { id: string }[];
    const live = (this.db.prepare('SELECT COUNT(*) c FROM cards WHERE deleted_at IS NULL').get() as any).c;
    let over = live - max;
    for (let i = rows.length - 1; i >= 0 && over > 0; i--, over--) this.trashCard(rows[i].id);
  }

  // ── export / import (passphrase) ─────────────────────────────
  private payload(): Buffer {
    return Buffer.from(JSON.stringify({ v: 1, app: 'lanbeam-eco', exportedAt: Date.now(), cards: this.list(), trash: this.trash() }), 'utf8');
  }
  exportEncrypted(pass: string): Buffer { this.assertOpen(); return encryptWithPassphrase(this.payload(), pass); }

  /** Merge by id: never overwrites, never duplicates. */
  importEncrypted(buf: Buffer, pass: string): { added: number; skipped: number } {
    this.assertOpen();
    const data = JSON.parse(decryptWithPassphrase(buf, pass).toString('utf8'));
    if (data?.app !== 'lanbeam-eco' || !Array.isArray(data.cards)) throw new Error('Not an Eco backup');
    const have = new Set((this.db.prepare('SELECT id FROM cards').all() as { id: string }[]).map(r => r.id));
    let added = 0, skipped = 0;
    const tx = this.db.transaction(() => {
      const put = (c: any, deletedAt: number | null) => {
        if (!c || typeof c.id !== 'string' || typeof c.text !== 'string' || have.has(c.id)) { skipped++; return; }
        this.db.prepare('INSERT INTO cards(id,body,author,author_id,pinned,created_at,updated_at,deleted_at) VALUES(?,?,?,?,?,?,?,?)')
          .run(c.id, this.enc(c.text), String(c.author || 'Device'), String(c.authorId || ''), c.pinned ? 1 : 0,
            Number(c.createdAt) || Date.now(), Number(c.updatedAt) || Date.now(), deletedAt);
        have.add(c.id); added++;
      };
      for (const c of data.cards) put(c, null);
      for (const c of Array.isArray(data.trash) ? data.trash : []) put(c, Number(c.deletedAt) || Date.now());
    });
    tx();
    if (added) { this.cache = null; this.touch(); }
    return { added, skipped };
  }

  // ── snapshots ────────────────────────────────────────────────
  private touch(): void {
    this.dirty = true;
    if (this.snapTimer) return;
    this.snapTimer = setTimeout(() => { this.snapTimer = null; this.snapshot(); }, SNAP_DEBOUNCE_MS);
    this.snapTimer.unref?.();
  }

  /** Hourly + daily rotating snapshots, then mirror. Safe while the DB is live. */
  snapshot(): void {
    if (!this.db?.open) return;
    const s = stamp();
    try {
      for (const [prefix, bucket, keep] of [['h-', s.hour, KEEP_HOURLY], ['d-', s.day, KEEP_DAILY]] as const) {
        const final = path.join(this.backupDir, `${prefix}${bucket}.db`);
        const tmp = final + '.tmp';
        try { fs.unlinkSync(tmp); } catch { /* none */ }
        this.db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
        fs.renameSync(tmp, final);
        rotate(this.backupDir, prefix, '.db', keep);
      }
      this.dirty = false;
    } catch (e) { log.error('[eco] snapshot failed:', e); }
    this.mirrorNow();
  }

  // ── mirror folder ────────────────────────────────────────────
  private readCfg(): EcoConfig { try { return JSON.parse(fs.readFileSync(this.cfgPath, 'utf8')); } catch { return {}; } }
  private writeCfg(c: EcoConfig): void { try { writeAtomic(this.cfgPath, Buffer.from(JSON.stringify(c))); } catch (e) { log.error('[eco] cfg write failed', e); } }

  mirrorStatus(): EcoMirrorStatus {
    const c = this.readCfg();
    return { dir: c.mirrorDir || '', hasPassphrase: !!c.passphraseEnc, lastOk: c.lastOk || 0, lastError: c.lastError || '' };
  }

  setMirror(dir: string, pass?: string): EcoMirrorStatus {
    const c = this.readCfg();
    c.mirrorDir = dir || undefined;
    if (!dir) { c.passphraseEnc = undefined; }
    else if (pass) c.passphraseEnc = encBody(pass);
    this.writeCfg(c);
    if (dir && c.passphraseEnc) this.mirrorNow();
    return this.mirrorStatus();
  }

  mirrorNow(): void {
    if (this.isLocked()) return;
    const c = this.readCfg();
    if (!c.mirrorDir || !c.passphraseEnc) return;
    try {
      const pass = decBody(c.passphraseEnc);
      fs.mkdirSync(c.mirrorDir, { recursive: true });
      const s = stamp();
      const data = this.exportEncrypted(pass);
      writeAtomic(path.join(c.mirrorDir, `lanbeam-eco-h-${s.hour}.ecobak`), data);
      writeAtomic(path.join(c.mirrorDir, `lanbeam-eco-d-${s.day}.ecobak`), data);
      rotate(c.mirrorDir, 'lanbeam-eco-h-', '.ecobak', KEEP_MIRROR);
      rotate(c.mirrorDir, 'lanbeam-eco-d-', '.ecobak', KEEP_DAILY);
      c.lastOk = Date.now(); c.lastError = '';
    } catch (e: any) {
      c.lastError = String(e?.message || e);
      log.error('[eco] mirror failed:', e);
    }
    this.writeCfg(c);
  }

  /** Final snapshot + clean close (called on quit). */
  close(): void {
    if (this.snapTimer) { clearTimeout(this.snapTimer); this.snapTimer = null; }
    if (this.hourTimer) { clearInterval(this.hourTimer); this.hourTimer = null; }
    try { if (this.dirty) this.snapshot(); } catch { /* ignore */ }
    try { this.db.pragma('wal_checkpoint(TRUNCATE)'); this.db.close(); } catch { /* ignore */ }
    if (this.dek) { this.dek.fill(0); this.dek = null; }
    if (this.lockTimer) { clearTimeout(this.lockTimer); this.lockTimer = null; }
  }

  newId(): string { return randomUUID(); }
}