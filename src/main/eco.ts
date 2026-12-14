/**
 * LANBeam — Eco: shared text board (PC <-> phones, LAN only).
 * Persisted in its own SQLite DB (eco-db.ts). If the native SQLite module is
 * unavailable (e.g. a fresh machine without a matching binary) the board falls
 * back to the legacy state-file storage so the app never fails to start.
 * Every mutation bumps `rev` and emits 'changed'; phones poll
 * GET /api/eco?rev=N and only receive the full list when the rev moved.
 */
import { EventEmitter } from 'events';
import { randomUUID } from 'crypto';
import type { StateStore, EcoCard } from './store';
import type { EcoDb, EcoTrashCard, EcoMirrorStatus, EcoMethod } from './eco-db';
import { log } from './logger';

export const ECO_MAX_TEXT = 1_000_000;
export const ECO_MAX_CARDS = 200;

export interface EcoSnapshot { rev: number; cards: EcoCard[]; locked?: boolean; }
export interface EcoLockInfo { available: boolean; enabled: boolean; locked: boolean; autoLockMin: number; methods: EcoMethod[]; phoneName: string; phoneDeviceId: string; enrolling: boolean; }

const NO_DB = 'Eco database unavailable on this machine (running in basic mode)';

export class EcoBoard extends EventEmitter {
  private rev = 1;
  readonly db: EcoDb | null;

  constructor(private store: StateStore) {
    super();
    let db: EcoDb | null = null;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { EcoDb: Ctor } = require('./eco-db') as typeof import('./eco-db');
      db = new Ctor();
      // One-time import of legacy cards (left in the state file as an extra copy).
      if (!db.hasMeta('migrated') && !db.lockStatus().enabled) {
        for (const c of store.ecoCards) db.insert(c);
        db.setMeta('migrated', String(Date.now()));
        log.info(`[eco] migrated ${store.ecoCards.length} legacy card(s)`);
      }
      db.snapshot();
    } catch (e) {
      log.error('[eco] SQLite unavailable, using basic mode:', e);
      db = null;
    }
    this.db = db;
    this.db?.on('locked', () => this.commit());
  }

  get locked(): boolean { return !!this.db?.isLocked(); }

  lockStatus(): EcoLockInfo {
    return this.db
      ? { available: true, ...this.db.lockStatus(), enrolling: !!this.enroll }
      : { available: false, enabled: false, locked: false, autoLockMin: 0, methods: [], phoneName: '', phoneDeviceId: '', enrolling: false };
  }
  private needDb() { if (!this.db) throw new Error(NO_DB); return this.db; }
  unlock(secret: string): void { this.needDb().unlock(String(secret ?? '')); this.clearReq(); this.commit(); }
  lock(): void { this.db?.lock(); }
  enableLock(type: 'pin' | 'password', secret: string): void {
    this.needDb().enableLock(type, secret);
    // Legacy plaintext copy of the cards lives in the state file: wipe it.
    try { if (this.store.ecoCards.length) { this.store.setEcoCards([]); this.store.flush(); } } catch { /* ignore */ }
    this.commit();
  }
  addMethod(type: 'pin' | 'password', secret: string, proof: string): void { this.needDb().addMethod(type, secret, proof); }
  removeMethod(type: EcoMethod, proof: string): void {
    const d = this.needDb();
    d.removeMethod(type, proof);
    if (!d.lockStatus().enabled) this.commit();
  }
  changeSecret(type: 'pin' | 'password', oldSecret: string, next: string): void { this.needDb().changeSecret(type, oldSecret, next); }
  setAutoLock(min: number): void { this.needDb().setAutoLock(min); }

  // ── phone key (PC <-> paired phone coordination) ─────────────
  private enroll: { deviceId: string; name: string; timer: NodeJS.Timeout } | null = null;
  private unlockReq: { id: string; timer: NodeJS.Timeout } | null = null;

  /** PC side: offer to make this paired phone a key. Phone accepts over HTTPS. */
  startEnroll(deviceId: string, name: string, proof: string): void {
    const d = this.needDb();
    d.verifyProof(proof);
    if (!d.lockStatus().enabled) throw new Error('Set a PIN or password first');
    if (d.isLocked()) throw new Error('Eco is locked');
    this.cancelEnroll(false);
    const timer = setTimeout(() => { this.enroll = null; this.commit(); }, 120_000);
    timer.unref?.();
    this.enroll = { deviceId, name, timer };
    this.commit();
  }
  cancelEnroll(commit = true): void {
    if (!this.enroll) return;
    clearTimeout(this.enroll.timer); this.enroll = null;
    if (commit) this.commit();
  }
  /** Phone side (TLS only): hands the phone its one-time secret and registers the slot. */
  completeEnroll(deviceId: string): string | null {
    const e = this.enroll;
    if (!e || e.deviceId !== deviceId || !this.db) return null;
    const key = this.db.addPhoneSlot(deviceId, e.name);
    this.cancelEnroll(false);
    this.commit();
    return key;
  }

  private clearReq(): void { if (this.unlockReq) { clearTimeout(this.unlockReq.timer); this.unlockReq = null; } }
  /** PC lock screen: ask the enrolled phone to approve. */
  requestPhoneUnlock(): void {
    if (!this.db || !this.locked || !this.db.lockStatus().methods.includes('phone')) throw new Error('No phone key is set up');
    this.clearReq();
    const timer = setTimeout(() => { this.unlockReq = null; this.commit(); }, 90_000);
    timer.unref?.();
    this.unlockReq = { id: randomUUID(), timer };
    this.commit();
  }
  phoneUnlock(deviceId: string, reqId: string, keyB64: string): void {
    if (!this.unlockReq || this.unlockReq.id !== reqId) throw new Error('No unlock request is pending');
    this.needDb().unlockWithPhoneKey(deviceId, keyB64);
    this.clearReq();
    this.commit();
  }
  /** Snapshot plus the per-device prompts a phone should show. */
  snapshotFor(deviceId: string): EcoSnapshot & { enroll?: boolean; unlockReq?: string } {
    const snap: EcoSnapshot & { enroll?: boolean; unlockReq?: string } = this.snapshot();
    if (this.enroll && this.enroll.deviceId === deviceId) snap.enroll = true;
    if (this.locked && this.unlockReq && this.db?.lockStatus().phoneDeviceId === deviceId) snap.unlockReq = this.unlockReq.id;
    return snap;
  }

  get degraded(): boolean { return !this.db; }

  /** >0 when boot restored from a snapshot; read once. */
  takeRecovered(): number {
    if (!this.db) return 0;
    const n = this.db.recoveredCount; this.db.recoveredCount = 0; return n;
  }

  private live(): EcoCard[] { return this.db ? this.db.list() : [...this.store.ecoCards]; }

  snapshot(): EcoSnapshot {
    if (this.locked) return { rev: this.rev, cards: [], locked: true };
    const cards = this.live().sort(
      (a, b) => (Number(b.pinned) - Number(a.pinned)) || (b.createdAt - a.createdAt),
    );
    return { rev: this.rev, cards };
  }

  private commit(): void {
    this.rev++;
    this.emit('changed', this.snapshot());
  }

  add(text: string, author: string, authorId: string): EcoCard | null {
    if (this.locked) return null;
    const clean = String(text ?? '').replace(/\r\n/g, '\n').slice(0, ECO_MAX_TEXT);
    if (!clean.trim()) return null;
    const now = Date.now();
    const card: EcoCard = {
      id: randomUUID(), text: clean, author: author || 'Device', authorId,
      pinned: false, createdAt: now, updatedAt: now,
    };
    if (this.db) {
      this.db.insert(card);
      this.db.enforceCap(ECO_MAX_CARDS);
    } else {
      const list = [card, ...this.store.ecoCards];
      while (list.length > ECO_MAX_CARDS) {
        let idx = -1;
        for (let i = list.length - 1; i >= 0; i--) { if (!list[i].pinned) { idx = i; break; } }
        if (idx < 0) break;
        list.splice(idx, 1);
      }
      this.store.setEcoCards(list);
      this.store.flush();
    }
    this.commit();
    return card;
  }

  update(id: string, patch: { text?: string; pinned?: boolean }): EcoCard | null {
    if (this.locked) return null;
    let text: string | undefined;
    if (typeof patch.text === 'string') {
      text = patch.text.replace(/\r\n/g, '\n').slice(0, ECO_MAX_TEXT);
      if (!text.trim()) return null;
    }
    const pinned = typeof patch.pinned === 'boolean' ? patch.pinned : undefined;
    let card: EcoCard | null = null;
    if (this.db) {
      card = this.db.update(id, text, pinned);
    } else {
      const list = this.store.ecoCards.map(c => ({ ...c }));
      const c = list.find(x => x.id === id);
      if (c) {
        if (text !== undefined) c.text = text;
        if (pinned !== undefined) c.pinned = pinned;
        c.updatedAt = Date.now();
        this.store.setEcoCards(list);
        this.store.flush();
        card = c;
      }
    }
    if (card) this.commit();
    return card;
  }

  /** SQLite mode: moves to Trash (30-day restore). Basic mode: deletes. */
  remove(id: string): boolean {
    if (this.locked) return false;
    let ok = false;
    if (this.db) ok = this.db.trashCard(id);
    else {
      const list = this.store.ecoCards;
      const next = list.filter(c => c.id !== id);
      ok = next.length !== list.length;
      if (ok) { this.store.setEcoCards(next); this.store.flush(); }
    }
    if (ok) this.commit();
    return ok;
  }

  trash(): EcoTrashCard[] { return this.db ? this.db.trash() : []; }
  restore(id: string): boolean { if (!this.db || this.locked || !this.db.restore(id)) return false; this.commit(); return true; }
  purge(id: string): boolean { return this.db ? this.db.purgeOne(id) : false; }

  exportEncrypted(pass: string): Buffer {
    if (!this.db) throw new Error(NO_DB);
    return this.db.exportEncrypted(pass);
  }
  importEncrypted(buf: Buffer, pass: string): { added: number; skipped: number } {
    if (!this.db) throw new Error(NO_DB);
    const r = this.db.importEncrypted(buf, pass);
    if (r.added) this.commit();
    return r;
  }

  mirrorStatus(): EcoMirrorStatus {
    return this.db ? this.db.mirrorStatus() : { dir: '', hasPassphrase: false, lastOk: 0, lastError: NO_DB };
  }
  setMirror(dir: string, pass?: string): EcoMirrorStatus | { error: string } {
    return this.db ? this.db.setMirror(dir, pass) : { error: NO_DB };
  }
  backupNow(): void { this.db?.snapshot(); }
  close(): void { this.db?.close(); }
}