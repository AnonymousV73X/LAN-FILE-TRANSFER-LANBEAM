import { RcloneService } from './rclone-service';
/**
 * LANBeam — Electron main process entry.
 *
 * Wires together: window, tray, mDNS advertise/browse, HTTP server, QR
 * pairing, transfer orchestrator, Rust core (via core-loader), WiFi info
 * polling, and IPC handlers used by the renderer.
 *
 * Boot sequence:
 *   1. Load persisted state (paired devices, settings, local deviceId).
 *   2. Start mDNS advertise + browse.
 *   3. Start HTTP server on a random port (or settings.httpPort).
 *   4. Issue a one-time pairing token + generate QR for the renderer.
 *   5. Open the main window; register IPC handlers.
 *   6. If --benchmark flag: run benchmark and exit.
 */
import { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell, dialog, screen, powerSaveBlocker, powerMonitor, Notification, clipboard } from 'electron';
import * as path from 'path';
import { promises as fs } from 'fs';
import * as http from 'http';
import { randomBytes } from 'crypto';
import QRCode from 'qrcode';
import os from 'os';
import { StateStore } from './store';
import { EcoBoard } from './eco';
import { explorerService } from './explorer-service';
import { MdnsService } from './mdns';
import { PairingManager } from './pairing';
import { startHttpServer } from './http-server';
import { launchVlc, launchNovaTune, isAudioFile, stopVlc, ftpSize } from './ftp-stream';
import { TransferOrchestrator, OrchestratorEvent } from './transfer-orchestrator';
import { queryWifiInfo } from './wifi-info';
import { LanSpeedtestService, SpeedtestProgressEvent } from './speedtest-lan';
import { runBenchmark } from './benchmark';
import { isNativeCoreAvailable } from './core-loader';
import { initLogger, log } from './logger';

// LANBeam never needs the internet. Skip proxy auto-detect (WPAD/PAC lookups
// hang on LANs without internet) and Chromium's background network chatter.
app.commandLine.appendSwitch('no-proxy-server');
app.commandLine.appendSwitch('disable-background-networking');

const APP_VERSION = require('../../package.json').version || '1.0.0';

// electron-updater is optional — loaded lazily after app.whenReady() so it
// never blocks startup. Identical pattern to NovaTune.
let autoUpdater: any = null;
const DOWNLOAD_DIR = path.join(app.getPath('downloads'), 'LANBeam');

function currentDownloadDir(): string {
  const d = store?.settings?.downloadDir;
  if (!d || d === app.getPath('downloads')) return DOWNLOAD_DIR;
  return path.isAbsolute(d) ? d : DOWNLOAD_DIR;
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
const startHidden = process.argv.includes('--hidden');

// ── NovaTune hand-off: files shared via `--share=<path>` wait here until a
// paired device is online; the renderer drains them (share:get-pending / clear).
const pendingShares: string[] = [];
function sharesFromArgv(argv: string[]): string[] {
  return argv.filter(a => a.startsWith('--share=')).map(a => a.slice(8)).filter(Boolean);
}
async function shareInfo() {
  const out: { path: string; name: string; size: number }[] = [];
  for (const p of pendingShares) {
    try { const st = await fs.stat(p); out.push({ path: p, name: path.basename(p), size: st.size }); }
    catch { pendingShares.splice(pendingShares.indexOf(p), 1); }
  }
  return out;
}
async function queueShares(paths: string[]) {
  for (const p of paths) if (!pendingShares.includes(p)) pendingShares.push(p);
  if (!mainWindow || mainWindow.isDestroyed()) { await createWindow(); return; }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('share:pending', await shareInfo());
}
const activeNotifs = new Set<Notification>();
async function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) { await createWindow(); }
  const w = mainWindow as BrowserWindow | null;
  if (!w || w.isDestroyed()) return;
  if (w.isMinimized()) w.restore();
  if (!w.isVisible()) w.show();
  w.setAlwaysOnTop(true);
  w.show();
  w.focus();
  w.setAlwaysOnTop(false);
  app.focus({ steal: true });
}
let mdns: MdnsService | null = null;
let orchestrator: TransferOrchestrator | null = null;
let pairManager: PairingManager | null = null;
let store: StateStore | null = null;
let eco: EcoBoard | null = null;
let httpPort = 0;
let serverReady: Promise<void> = Promise.resolve(); // resolves once HTTP/HTTPS URLs are final
let baseUrl = '';
let httpClose: (() => Promise<void>) | null = null; // HTTP server shutdown handle
// Shared secret for the built-in speed test endpoint — lets the desktop
// self-test its own transfer engine without being a paired device.
let speedtestKey = randomBytes(24).toString('base64url');
let lanSpeedtestService: LanSpeedtestService | null = null;
let lanBeamIpUrl = '';   // direct-IP fallback link shown under the QR
let lanBeamHttpsUrl = ''; // HTTPS URL for secure-context features (folder picker / Drive)

// ---------------------------------------------------------------------------
// UI scaling — supports 4K / 2K high-DPI panels.
//   - When uiScale is 'auto' we look at the primary display's logical DPI
//     and physical pixel resolution. If the OS reports scaleFactor <= 1.25
//     (i.e. user hasn't already applied OS-level scaling), we apply 200%
//     on 4K panels (>= 3840px wide) and 175% on 2K panels (>= 2560px wide)
//     so the app doesn't look tiny. Otherwise we leave it at 100%.
//   - When the user explicitly picks a value, we just apply it.
//   - Re-applies on display-metrics-changed so dragging the window between
//     monitors with different DPI keeps the UI readable.
// ---------------------------------------------------------------------------
type UiScaleChoice = 'auto' | '1.0' | '1.25' | '1.5' | '1.75' | '2.0';

function resolveUiScale(choice: UiScaleChoice | undefined, display?: Electron.Display): number {
  if (choice && choice !== 'auto') return parseFloat(choice);
  const disp = display ?? screen.getPrimaryDisplay();
  const osScale = disp?.scaleFactor ?? 1;
  const widthPx = (disp?.bounds?.width ?? 0) * osScale; // physical px
  if (osScale <= 1.25 && widthPx >= 3840) return 2.0;       // 4K panel, OS at 100%
  if (osScale <= 1.25 && widthPx >= 2560) return 1.75;      // 2K panel, OS at 100%
  if (osScale > 1.25 && widthPx >= 3840) return 1.5;        // 4K panel, OS already scaled
  return 1.0;
}

function applyUiScale(win: BrowserWindow | null, choice: UiScaleChoice | undefined): number {
  if (!win || win.isDestroyed()) return 1.0;
  const factor = resolveUiScale(choice);
  try {
    win.webContents.setZoomFactor(factor);
  } catch (err) {
    log.warn('[uiScale] Failed to apply zoom factor', factor, err);
  }
  return factor;
}

async function createWindow() {
  // App icon — window + taskbar (the packaged exe icon comes from build/).
  const windowIcon = path.join(__dirname, '..', '..', 'assets', 'icon.png');
  mainWindow = new BrowserWindow({
    title: 'LANBeam',
    width: 1040,
    height: 720,
    minWidth: 420,
    minHeight: 480,
    backgroundColor: '#000000',
    show: false,
    icon: windowIcon,
    titleBarStyle: 'hidden',
    titleBarOverlay:
      process.platform === 'win32'
        ? {
            color: 'rgba(0, 0, 0, 0)',
            symbolColor: 'rgba(0, 0, 0, 0)',
            height: 46,
          }
        : undefined,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
    },
  });

  mainWindow.removeMenu();
  mainWindow.once('ready-to-show', () => {
    applyUiScale(mainWindow, store?.settings?.uiScale as UiScaleChoice | undefined);
    if (!startHidden) mainWindow?.show();
  });

  // X hides to tray; the renderer stays loaded so reopen is instant.
  mainWindow.on('close', (e) => {
    if (isQuitting) return;
    e.preventDefault();
    mainWindow?.hide();
  });

  await mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  if (process.env.NODE_ENV === 'development') mainWindow.webContents.openDevTools({ mode: 'detach' });

  // Re-apply when the user moves the window between monitors with different DPI,
  // or when the OS display metrics change (resolution / scale slider).
  screen.on('display-metrics-changed', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      applyUiScale(mainWindow, store?.settings?.uiScale as UiScaleChoice | undefined);
    }
  });

  mainWindow.on('closed', () => { mainWindow = null; });
}

function buildTrayMenu(): Menu {
  const peers = store!.pairedDevices.length;
  const transfers = orchestrator ? 0 : 0; // for v1 simplicity
  return Menu.buildFromTemplate([
    { label: `LANBeam v${APP_VERSION}`, enabled: false },
    { type: 'separator' },
    { label: `Paired devices: ${peers}` },
    { label: `Active transfers: ${transfers}` },
    { type: 'separator' },
    { label: 'Open window', click: () => { void showMainWindow(); } },
    { label: 'Quit', click: () => app.quit() },
  ]);
}

async function buildTray() {
  // 16x16 png — a simple teal lightning bolt placeholder.
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'tray.png');
  let image = nativeImage.createEmpty();
  try { image = nativeImage.createFromPath(iconPath); } catch {}
  if (image.isEmpty()) {
    // Fallback: 1x1 transparent.
    image = nativeImage.createFromBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Zj7wHgAAAAASUVORK5CYII=', 'base64'));
  }
  tray = new Tray(image);
  tray.setToolTip('LANBeam');
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', () => { void showMainWindow(); });
}

let currentQr: { url: string; png: string; token: string; httpsUrl?: string; httpsPng?: string } | null = null;

async function refreshQr() {
  if (!pairManager || !store || !baseUrl) return null;
  const { url, token } = pairManager.buildQrUrl(baseUrl);
  const png = await QRCode.toDataURL(url, {
    margin: 1,
    width: 320,
    color: { dark: '#000000', light: '#FFFFFF' },
    errorCorrectionLevel: 'M',
  });
  let httpsPng: string | undefined;
  let httpsPairUrl: string | undefined;
  if (lanBeamHttpsUrl) {
    httpsPairUrl = `${lanBeamHttpsUrl}/pair?token=${token}`;
    try {
      httpsPng = await QRCode.toDataURL(httpsPairUrl, {
        margin: 1,
        width: 320,
        color: { dark: '#000000', light: '#FFFFFF' },
        errorCorrectionLevel: 'M',
      });
    } catch {}
  }
  currentQr = { url, png, token, httpsUrl: httpsPairUrl || lanBeamHttpsUrl || undefined, httpsPng };
  mainWindow?.webContents.send('pairing:qr', currentQr);
  return currentQr;
}

function registerIpc() {
  ipcMain.handle('state:get', async () => { await serverReady; return {
    settings: store!.settings,
    pairedDevices: store!.pairedDevices,
    history: store!.history.slice(0, 100),
    localDeviceId: store!.localDeviceId,
    httpUrl: baseUrl,
    httpPort,
    ipUrl: lanBeamIpUrl,            // direct-IP fallback for the QR panel
    httpsUrl: lanBeamHttpsUrl,       // secure-context URL (folder picker / Drive on Android)
    permanentHost: PERMANENT_HOST,
    nativeCoreAvailable: isNativeCoreAvailable(),
    appVersion: APP_VERSION,
    qr: currentQr,
  }; });

  ipcMain.handle('settings:update', (_e, patch) => {
    const next = store!.updateSettings(patch);
    // Live-apply UI scale changes without requiring an app restart.
    if (Object.prototype.hasOwnProperty.call(patch, 'uiScale')) {
      applyUiScale(mainWindow, next.uiScale as UiScaleChoice | undefined);
    }
    mainWindow?.webContents.send('settings:updated', next);
    return next;
  });

  ipcMain.handle('pairing:refresh-qr', async () => {
    return await refreshQr();
  });

  ipcMain.handle('devices:remove', (_e, deviceId: string) => {
    store!.removePairedDevice(deviceId);
    mainWindow?.webContents.send('devices:updated', store!.pairedDevices);
      mainWindow?.webContents.send('explorer:devices-updated');
    return true;
  });

  // One-tap roster cleanup (Devices page button): drop every device that is
  // offline, keep the live ones. Returns how many ghosts were removed.
  ipcMain.handle('devices:clear-offline', () => {
    const { removed, kept } = store!.clearOfflineDevices();
    mainWindow?.webContents.send('devices:updated', kept);
    return { removed, devices: kept };
  });

  ipcMain.handle('transfer:send', async (_e, opts: { filePath: string; fileName: string; peerHost: string; peerPort: number; transport: 'quic' | 'http'; peerName?: string; targetDeviceId?: string }) => {
    // peerName carries the human device name ("Galaxy S24") so the progress
    // card says "to Galaxy S24" instead of "from Remote device" / an IP.
    // targetDeviceId addresses the outbound entry to one specific paired
    // device (mesh) — the phone's pending list is filtered per device.
    return orchestrator!.sendOutbound(opts.filePath, opts.fileName, { host: opts.peerHost, port: opts.peerPort, transport: opts.transport }, opts.peerName || opts.peerHost, opts.targetDeviceId);
  });

  // Receive-mode 'ask': the renderer's Accept / Decline card answers a
  // held /api/transfer/start request through this IPC.
  ipcMain.handle('transfer:respond', (_e, requestId: string, accepted: boolean) => {
    return orchestrator!.respondAcceptance(requestId, accepted);
  });

  ipcMain.handle('share:get-pending', () => shareInfo());
  ipcMain.handle('share:clear', (_e, paths?: string[]) => {
    for (const p of paths ?? [...pendingShares]) { const i = pendingShares.indexOf(p); if (i >= 0) pendingShares.splice(i, 1); }
  });

  ipcMain.handle('transfer:cancel', (_e, transferId: string) => orchestrator!.cancelTransfer(transferId));

  ipcMain.handle('transfer:pick-files', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile', 'openDirectory', 'multiSelections'],
    });
    return result.filePaths;
  });

  ipcMain.handle('transfer:pick-download-dir', async () => {
    // Select an existing folder or create a new one (macOS: "New Folder" button).
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Choose or create a folder for incoming files',
      defaultPath: currentDownloadDir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return currentDownloadDir();
    const dir = result.filePaths[0];
    try { await fs.mkdir(dir, { recursive: true }); } catch (err) { log.error('mkdir download dir failed:', err); }
    const next = store!.updateSettings({ downloadDir: dir });
    mainWindow?.webContents.send('settings:updated', next);
    return dir;
  });

  ipcMain.handle('transfer:reset-download-dir', () => {
    const next = store!.updateSettings({ downloadDir: '' });
    mainWindow?.webContents.send('settings:updated', next);
    return DOWNLOAD_DIR;
  });

  ipcMain.handle('transfer:default-download-dir', () => DOWNLOAD_DIR);

  ipcMain.handle('wifi:query', async () => queryWifiInfo());

  ipcMain.handle('benchmark:run', async () => {
    try {
      const outDir = path.join(app.getPath('userData'), 'benchmark-results');
      const results = await runBenchmark(outDir, orchestrator!, store!, undefined);
      mainWindow?.webContents.send('benchmark:results', results);
      return results;
    } catch (err) {
      log.error('[benchmark] Run failed:', err);
      throw err;
    }
  });

  // Transfer-engine speed test: measures the app's own HTTP stack by pulling
  // 32MB of incompressible RAM bytes through the real server — once as a
  // single stream (how PC→phone sends work today), then as 6 parallel range
  // lanes (what multi-lane would buy). Loopback-only: this is the engine
  // ceiling; the over-the-air number comes from the phone's speed test card.
  // Eco — shared text board
  ipcMain.handle('eco:get', () => eco!.snapshot());
  ipcMain.handle('eco:add', (_e, text: string) => eco!.add(String(text ?? ''), os.hostname(), store!.localDeviceId));
  ipcMain.handle('eco:update', (_e, id: string, patch: { text?: string; pinned?: boolean }) => eco!.update(String(id), patch || {}));
  ipcMain.handle('eco:remove', (_e, id: string) => eco!.remove(String(id)));
  ipcMain.handle('eco:copy', (_e, text: string) => { clipboard.writeText(String(text ?? '')); return true; });
  ipcMain.handle('eco:read-clipboard', () => clipboard.readText());
  ipcMain.handle('eco:read-clipboard-rich', () => ({ text: clipboard.readText(), html: clipboard.readHTML() }));
  ipcMain.handle('eco:trash', () => eco!.trash());
  ipcMain.handle('eco:restore', (_e, id: string) => eco!.restore(String(id)));
  ipcMain.handle('eco:purge', (_e, id: string) => eco!.purge(String(id)));
  ipcMain.handle('eco:take-recovered', () => (eco!.degraded ? -1 : eco!.takeRecovered()));
  ipcMain.handle('eco:backup-now', () => { eco!.backupNow(); return true; });
  ipcMain.handle('eco:export', async (_e, pass: string) => {
    try {
      if (!pass || String(pass).length < 8) return { error: 'Passphrase must be at least 8 characters' };
      const d = new Date();
      const name = `lanbeam-eco-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.ecobak`;
      const r = await dialog.showSaveDialog(mainWindow!, { defaultPath: name, filters: [{ name: 'Eco backup', extensions: ['ecobak'] }] });
      if (r.canceled || !r.filePath) return { canceled: true };
      await fs.writeFile(r.filePath, eco!.exportEncrypted(String(pass)));
      return { ok: true, path: r.filePath };
    } catch (err: any) { return { error: String(err?.message || err) }; }
  });
  ipcMain.handle('eco:import', async (_e, pass: string) => {
    try {
      const r = await dialog.showOpenDialog(mainWindow!, { properties: ['openFile'], filters: [{ name: 'Eco backup', extensions: ['ecobak'] }] });
      if (r.canceled || !r.filePaths[0]) return { canceled: true };
      const res = eco!.importEncrypted(await fs.readFile(r.filePaths[0]), String(pass ?? ''));
      return { ok: true, ...res };
    } catch (err: any) { return { error: String(err?.message || err) }; }
  });
  const ecoLockOp = (fn: () => void) => { try { fn(); return { ok: true }; } catch (e: any) { return { error: String(e?.message || e) }; } };
  ipcMain.handle('eco:lock-status', () => eco!.lockStatus());
  ipcMain.handle('eco:lock-unlock', (_e, pass: string) => ecoLockOp(() => eco!.unlock(String(pass ?? ''))));
  ipcMain.handle('eco:lock-now', () => { eco!.lock(); return true; });
  const ecoType = (t: unknown): 'pin' | 'password' => { if (t !== 'pin' && t !== 'password') throw new Error('Bad method'); return t; };
  ipcMain.handle('eco:lock-enable', (_e, type: string, secret: string) => ecoLockOp(() => eco!.enableLock(ecoType(type), String(secret ?? ''))));
  ipcMain.handle('eco:lock-add', (_e, type: string, secret: string, proof: string) => ecoLockOp(() => eco!.addMethod(ecoType(type), String(secret ?? ''), String(proof ?? ''))));
  ipcMain.handle('eco:lock-remove', (_e, type: string, proof: string) => ecoLockOp(() => {
    if (type !== 'pin' && type !== 'password' && type !== 'phone') throw new Error('Bad method');
    eco!.removeMethod(type, String(proof ?? ''));
  }));
  ipcMain.handle('eco:lock-change', (_e, type: string, oldSecret: string, next: string) => ecoLockOp(() => eco!.changeSecret(ecoType(type), String(oldSecret ?? ''), String(next ?? ''))));
  ipcMain.handle('eco:phone-devices', () => store!.pairedDevices.filter(d => d.kind !== 'desktop').sort((a, b) => b.lastSeen - a.lastSeen).map(d => ({ deviceId: d.deviceId, name: d.name, online: !!d.online })));
  ipcMain.handle('eco:phone-enroll', (_e, deviceId: string, proof: string) => ecoLockOp(() => {
    const d = store!.pairedDevices.find(x => x.deviceId === String(deviceId));
    if (!d) throw new Error('Phone not found');
    eco!.startEnroll(d.deviceId, d.name, String(proof ?? ''));
  }));
  ipcMain.handle('eco:phone-cancel', () => { eco!.cancelEnroll(); return true; });
  ipcMain.handle('eco:phone-request', () => ecoLockOp(() => eco!.requestPhoneUnlock()));
  ipcMain.handle('eco:lock-auto', (_e, min: number) => ecoLockOp(() => eco!.setAutoLock(Number(min))));
  ipcMain.handle('eco:mirror-status', () => eco!.mirrorStatus());
  ipcMain.handle('eco:mirror-pick', async () => {
    const r = await dialog.showOpenDialog(mainWindow!, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths[0] ? '' : r.filePaths[0];
  });
  ipcMain.handle('eco:mirror-set', (_e, dir: string, pass?: string) => {
    if (dir && !pass && !eco!.mirrorStatus().hasPassphrase) return { error: 'Set a passphrase (8+ chars)' };
    if (pass && String(pass).length < 8) return { error: 'Passphrase must be at least 8 characters' };
    return eco!.setMirror(String(dir || ''), pass ? String(pass) : undefined);
  });

  ipcMain.handle('speedtest:run', async () => {
    if (!httpPort) throw new Error('local server not started');
    const TOTAL = 32 * 1024 * 1024;
    const LANES = 6;
    const base = `http://127.0.0.1:${httpPort}`;
    const pull = (range?: string) => new Promise<number>((resolve, reject) => {
      const req = http.get(`${base}/api/speedtest?bytes=${TOTAL}&key=${encodeURIComponent(speedtestKey)}`, {
        headers: range ? { Range: range } : {},
      }, (res) => {
        if (res.statusCode !== 200 && res.statusCode !== 206) { res.resume(); reject(new Error(`HTTP ${res.statusCode}`)); return; }
        let n = 0;
        res.on('data', (c: Buffer) => { n += c.length; });
        res.on('end', () => resolve(n));
        res.on('error', reject);
      });
      req.on('error', reject);
    });
    const mbps = (bytes: number, ms: number) => Math.round((bytes * 8) / (ms / 1000) / 1e6);
    // Phase 1 — one stream, exactly like a PC→phone send today.
    const t1 = performance.now();
    const n1 = await pull();
    const d1 = performance.now() - t1;
    if (n1 !== TOTAL) throw new Error(`engine test: got ${n1} of ${TOTAL} bytes`);
    await new Promise(r => setTimeout(r, 150));
    // Phase 2 — six lanes, each a byte-range slice of the same 32MB.
    const lane = Math.ceil(TOTAL / LANES);
    const t2 = performance.now();
    const counts = await Promise.all(Array.from({ length: LANES }, (_, i) => {
      const s = i * lane;
      const e = Math.min(TOTAL, s + lane) - 1;
      return pull(`bytes=${s}-${e}`);
    }));
    const d2 = performance.now() - t2;
    const n2 = counts.reduce((a, b) => a + b, 0);
    if (n2 !== TOTAL) throw new Error(`engine lanes test: got ${n2} of ${TOTAL} bytes`);
    return {
      single: { mbps: mbps(n1, d1), ms: Math.round(d1), bytes: n1 },
      lanes: { mbps: mbps(n2, d2), ms: Math.round(d2), bytes: n2, count: LANES },
    };
  });

  // Real LAN Speedtest IPC (Ookla-style LAN benchmark)
  ipcMain.handle('speedtest:get-targets', async () => {
    if (!lanSpeedtestService && store) {
      lanSpeedtestService = new LanSpeedtestService(store, httpPort || 0, speedtestKey);
    }
    if (!lanSpeedtestService) return { targets: [], wifi: { connected: false } };
    return await lanSpeedtestService.getTargets();
  });

  ipcMain.handle('speedtest:start-lan', async (_e, targetId: string) => {
    if (!lanSpeedtestService && store) {
      lanSpeedtestService = new LanSpeedtestService(store, httpPort || 0, speedtestKey);
    }
    if (!lanSpeedtestService) throw new Error('Speedtest service unavailable');
    await lanSpeedtestService.runTest(targetId, (progress: SpeedtestProgressEvent) => {
      mainWindow?.webContents.send('speedtest:progress', progress);
    });
    return { ok: true };
  });

  ipcMain.handle('speedtest:stop', () => {
    lanSpeedtestService?.abort();
    return { ok: true };
  });

  // Drag-out of phone (FTP) files: download to a temp dir first so the OS gets a real local file.
  const DRAG_PREFIX = 'lanbeam-drag-';
  const cleanupDragTemp = async (maxAgeMs: number) => {
    try {
      const base = os.tmpdir();
      for (const name of await fs.readdir(base)) {
        if (!name.startsWith(DRAG_PREFIX)) continue;
        const full = path.join(base, name);
        try {
          const st = await fs.stat(full);
          if (maxAgeMs === 0 || Date.now() - st.mtimeMs > maxAgeMs) await fs.rm(full, { recursive: true, force: true });
        } catch {}
      }
    } catch {}
  };
  cleanupDragTemp(0).catch(() => {});
  app.on('will-quit', () => {
    try {
      const base = os.tmpdir();
      for (const name of require('fs').readdirSync(base)) {
        if (name.startsWith(DRAG_PREFIX)) require('fs').rmSync(path.join(base, name), { recursive: true, force: true });
      }
    } catch {}
  });
  const dragPrefetch = new Map<string, Promise<string>>();
  ipcMain.handle('app:prefetch-drag', async (_e, remotePath: string) => {
    try {
      if (typeof remotePath !== 'string' || !/^ftp:\/\/[^/]+\//.test(remotePath)) return null;
      const existing = dragPrefetch.get(remotePath);
      if (existing) return await existing;
      const job = (async () => {
        await cleanupDragTemp(60 * 60 * 1000);
        const deviceId = remotePath.match(/^ftp:\/\/([^/]+)/)![1];
        const tmp = await fs.mkdtemp(path.join(os.tmpdir(), DRAG_PREFIX));
        try {
          const fileName = path.posix.basename(remotePath.replace(/^ftp:\/\/[^/]+/, '')) || 'file';
          await explorerService.downloadFtpItem(deviceId, remotePath, tmp, undefined, { targetFileName: fileName });
          const files = await fs.readdir(tmp);
          if (files.length !== 1) throw new Error('Unexpected download result');
          return path.join(tmp, files[0]);
        } catch (err) {
          await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
          throw err;
        }
      })();
      dragPrefetch.set(remotePath, job);
      job.catch(() => dragPrefetch.delete(remotePath));
      setTimeout(() => dragPrefetch.delete(remotePath), 10 * 60 * 1000);
      return await job;
    } catch (err: any) {
      log.error('Drag prefetch failed:', err);
      return null;
    }
  });

  // startDrag MUST be synchronous — use ipcMain.on + event.sender.startDrag
  ipcMain.on('app:start-drag', (event, filePaths: string | string[]) => {
    const paths = (Array.isArray(filePaths) ? filePaths : [filePaths]).filter(Boolean);
    if (!paths.length) return;
    const iconPath = path.join(__dirname, '../../assets/icon.png');
    const icon = nativeImage.createFromPath(iconPath).isEmpty()
      ? nativeImage.createEmpty()
      : nativeImage.createFromPath(iconPath).resize({ width: 32, height: 32 });
    event.sender.startDrag({ file: paths[0], icon });
  });

  ipcMain.handle('app:minimize', () => mainWindow?.minimize());
  ipcMain.handle('app:close', () => mainWindow?.close());
  ipcMain.handle('app:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize();
  });

  // Stream Vault IPC
  // Saved FTP devices (with credentials) live in the store; make sure they are
  // registered with the explorer service so Stream Vault works on cold start
  // without visiting the Explorer first.
  const ensureStoredFtpRegistered = () => {
    if (!store) return;
    for (const ftp of store.ftpDevices) {
      explorerService.registerFtpDevice(ftp.id, ftp.name, {
        host: ftp.host,
        port: ftp.port,
        user: ftp.user,
        password: ftp.password,
      });
    }
  };
  ensureStoredFtpRegistered();
  ipcMain.handle('app:open-external', (_e, targetUrl: string) => shell.openExternal(targetUrl));
  ipcMain.handle('ftp-stream:get-url', (_e, opts: { deviceId: string; remotePath: string }) => {
    ensureStoredFtpRegistered();
    let rp = (opts.remotePath || '/').replace(/^ftp:\/\/[^/]+/, '').replace(/^ftp:[/\\]*/i, '').trim();
    if (!rp.startsWith('/')) rp = '/' + rp;
    const encoded = encodeURIComponent(rp);
    return `http://127.0.0.1:${httpPort}/ftp-stream?device=${opts.deviceId}&path=${encoded}`;
  });
  ipcMain.handle('ftp-stream:play', async (_e, opts: { deviceId: string; remotePath: string; name?: string }) => {
    ensureStoredFtpRegistered();
    let rp = (opts.remotePath || '/').replace(/^ftp:\/\/[^/]+/, '').replace(/^ftp:[/\\]*/i, '').trim();
    if (!rp.startsWith('/')) rp = '/' + rp;
    const fcfg = (explorerService as any).ftpConfigs?.get(opts.deviceId);
    if (fcfg) await ftpSize(fcfg, rp).catch(() => -1); // warm: size + REST probe + pooled session before VLC asks
    const url = `http://127.0.0.1:${httpPort}/ftp-stream?device=${opts.deviceId}&path=${encodeURIComponent(rp)}`;
    const title = opts.name || rp.split('/').pop() || 'Stream';
    const onState = (s: any) => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('ftp-stream:state', s);
    };
    if (isAudioFile(title)) {
      const nt = await launchNovaTune(url, title, onState);
      if (nt) return nt;
    }
    return launchVlc(url, title, onState);
  });
  ipcMain.handle('ftp-stream:stop', () => { stopVlc(); });
  ipcMain.handle('ftp-stream:get-devices', () => {
    ensureStoredFtpRegistered();
    return explorerService.getFtpDevices();
  });
  ipcMain.handle('ftp-stream:list', async (_e, opts: { deviceId: string; path?: string }) => {
    try {
      ensureStoredFtpRegistered();
      const items = await explorerService.listFtpForStream(opts.deviceId, opts.path || '/');
      return { ok: true, items };
    } catch (err: any) {
      return { ok: false, error: err.message || String(err), items: [] };
    }
  });

  // Keep the display awake while the enlarged QR lightbox is open so the
  // screen never dims or sleeps mid-scan ("max brightness on focus").
  let qrPowerSaveId: number | null = null;
  ipcMain.handle('app:power-save', (_e, on: boolean) => {
    if (on) {
      if (qrPowerSaveId === null) {
        qrPowerSaveId = powerSaveBlocker.start('prevent-display-sleep');
      }
    } else if (qrPowerSaveId !== null) {
      powerSaveBlocker.stop(qrPowerSaveId);
      qrPowerSaveId = null;
    }
    return qrPowerSaveId !== null;
  });

  ipcMain.handle('history:show-in-folder', async (_e, filePathOrName: string) => {
    try {
      let targetPath = filePathOrName;
      if (!targetPath) return false;
      // If it's not absolute, resolve inside DOWNLOAD_DIR
      if (!path.isAbsolute(targetPath)) {
        targetPath = path.join(currentDownloadDir(), targetPath);
      }
      try {
        await fs.access(targetPath);
        shell.showItemInFolder(targetPath);
        return true;
      } catch {
        // Fallback: check DOWNLOAD_DIR directly with base filename
        const baseTarget = path.join(currentDownloadDir(), path.basename(filePathOrName));
        try {
          await fs.access(baseTarget);
          shell.showItemInFolder(baseTarget);
          return true;
        } catch {
          // File not found — do NOT open the download folder.
          // The renderer will surface a friendly "file doesn't exist" toast
          // so the user knows the file was moved or deleted, instead of
          // getting a random folder window popping up in their face.
          return false;
        }
      }
    } catch (err) {
      log.error('Failed to show item in folder:', err);
      return false;
    }
  });

  ipcMain.handle('history:open-file', async (_e, filePathOrName: string) => {
    try {
      let targetPath = filePathOrName;
      if (!targetPath) return false;
      if (!path.isAbsolute(targetPath)) {
        targetPath = path.join(currentDownloadDir(), targetPath);
      }
      try {
        await fs.access(targetPath);
        await shell.openPath(targetPath);
        return true;
      } catch {
        const baseTarget = path.join(currentDownloadDir(), path.basename(filePathOrName));
        try {
          await fs.access(baseTarget);
          await shell.openPath(baseTarget);
          return true;
        } catch {
          return false;
        }
      }
    } catch (err) {
      log.error('Failed to open file:', err);
      return false;
    }
  });

  // ─── Explorer IPC ────────────────────────────────────────────────────────
  ipcMain.handle('explorer:get-devices', async () => {
    const localDevices = await explorerService.getDevices();
    if (store) {
      const net = await import('net');
      const isUp = (host: string, port: number) => new Promise<boolean>((resolve) => {
        const s = new net.Socket();
        const done = (ok: boolean) => { s.destroy(); resolve(ok); };
        s.setTimeout(600);
        s.once('connect', () => done(true));
        s.once('timeout', () => done(false));
        s.once('error', () => done(false));
        try { s.connect(port, host); } catch { done(false); }
      });
      const saved = store.ftpDevices;
      const up = await Promise.all(saved.map((f) => isUp(f.host, f.port)));
      // one entry per host; a user-given name beats the auto-generated one
      const byHost = new Map<string, (typeof saved)[number]>();
      saved.forEach((f, i) => {
        if (!up[i]) return;
        const cur = byHost.get(f.host);
        if (!cur || cur.name === `Phone Storage (${cur.host})`) byHost.set(f.host, f);
      });
      for (const ftp of byHost.values()) {
        explorerService.registerFtpDevice(ftp.id, ftp.name, {
          host: ftp.host,
          port: ftp.port,
          user: ftp.user,
          password: ftp.password,
        });
        localDevices.push({
          id: ftp.id,
          name: ftp.name || `FTP (${ftp.host})`,
          kind: 'phone',
          rootPath: `ftp://${ftp.id}/`,
          host: ftp.host,
          port: ftp.port,
          user: ftp.user ?? '',
          hasPassword: !!ftp.password,
        } as any);
      }
    }
    return localDevices;
  });

  ipcMain.handle('explorer:list-dir', async (_e, opts?: { deviceId?: string; path?: string }) => {
    console.log('[IPC] explorer:list-dir opts:', JSON.stringify(opts));
    if (opts?.deviceId && opts.deviceId.startsWith('ftp-')) {
      return await explorerService.listFtpDirectory(opts.deviceId, opts.path || '/');
    }
    if (opts?.deviceId && opts.deviceId.startsWith('phone-')) {
      const pId = opts.deviceId.replace('phone-', '');
      return explorerService.listPhoneDirectory(pId, opts.path || '');
    }
    const result = await explorerService.listPcDirectory(opts?.path);
    console.log('[IPC] explorer:list-dir result path:', result.currentPath, 'items:', result.items.length);
    return result;
  });

  ipcMain.handle('explorer:add-ftp', async (_e, config: { host: string; port?: number; user?: string; password?: string; name?: string; editingId?: string }) => {
    try {
      const host = (config.host || '').trim();
      const port = Number(config.port) || 21;
      if (!host) throw new Error('Host IP/hostname is required');
      const id = 'ftp-' + host.replace(/[^a-zA-Z0-9]/g, '_') + '-' + port;
      const name = (config.name || '').trim() || `Phone FTP (${host})`;

      // If editing and user left password blank (sentinel), preserve the saved one
      let password = config.password;
      if (password === '__KEEP__' && config.editingId && store) {
        const existing = store.ftpDevices.find((d: any) => d.id === config.editingId);
        password = existing?.password;
      }

      const device = {
        id,
        name,
        host,
        port,
        user: config.user,
        password,
        addedAt: Date.now(),
      };

      // If editing a different id (port changed), remove old entry first
      if (config.editingId && config.editingId !== id) {
        store?.removeFtpDevice(config.editingId);
        explorerService.unregisterFtpDevice(config.editingId);
      }

      // Register and test directory listing to verify credentials and connectivity immediately
      explorerService.registerFtpDevice(id, name, device);
      try {
        await explorerService.listFtpDirectory(id, '/');
      } catch (testErr: any) {
        explorerService.unregisterFtpDevice(id);
        throw testErr;
      }

      store?.addFtpDevice(device);
      mainWindow?.webContents.send('explorer:devices-updated');
      return { ok: true, device };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('explorer:scan-ftp', async () => {
    // Quick port probe against known phone candidates and ARP table
    const net = await import('net');
    const { exec } = await import('child_process');
    const candidates = new Set<string>();

    // 1. Check paired devices and existing FTP store
    if (store) {
      for (const d of store.pairedDevices) {
        if (d.ip && d.ip !== '127.0.0.1' && !d.ip.startsWith('169.254.')) {
          candidates.add(d.ip);
        }
      }
      for (const ftp of store.ftpDevices) {
        if (ftp.host) candidates.add(ftp.host);
      }
    }

    // 2. Fast query of ARP table for local network neighbors
    await new Promise<void>((resolve) => {
      exec('arp -a', { timeout: 1200 }, (_err, stdout) => {
        if (stdout) {
          const matches = stdout.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [];
          for (const ip of matches) {
            if (!ip.startsWith('224.') && !ip.startsWith('255.') && !ip.startsWith('127.') && !ip.endsWith('.255') && !ip.endsWith('.1')) {
              candidates.add(ip);
            }
          }
        }
        resolve();
      });
    });

    const commonPorts = [2121, 21, 2222];
    const probes: Promise<{ found: boolean; device?: any }>[] = [];

    for (const host of candidates) {
      for (const port of commonPorts) {
        probes.push(new Promise((resolve) => {
          const s = new net.Socket();
          let settled = false;
          s.setTimeout(300);
          const finish = (open: boolean) => {
            if (settled) return;
            settled = true;
            try { s.destroy(); } catch {}
            if (open) {
              const id = 'ftp-' + host.replace(/[^a-zA-Z0-9]/g, '_') + '-' + port;
              // Never overwrite a saved device: it holds the user's credentials/name.
              const saved = store?.ftpDevices.find(d => d.id === id);
              if (saved) {
                explorerService.registerFtpDevice(id, saved.name, {
                  host: saved.host, port: saved.port, user: saved.user, password: saved.password,
                });
                resolve({ found: true, device: { ...saved, password: undefined } });
                return;
              }
              const name = `Phone Storage (${host})`;
              const device = { id, name, host, port, addedAt: Date.now() };
              explorerService.registerFtpDevice(id, name, device);
              store?.addFtpDevice(device);
              mainWindow?.webContents.send('explorer:devices-updated');
              resolve({ found: true, device });
            } else {
              resolve({ found: false });
            }
          };
          s.once('connect', () => finish(true));
          s.once('timeout', () => finish(false));
          s.once('error', () => finish(false));
          try {
            s.connect(port, host);
          } catch {
            finish(false);
          }
        }));
      }
    }

    if (probes.length > 0) {
      const results = await Promise.all(probes);
      const hit = results.find(r => r.found);
      if (hit) return hit;
    }
    return { found: false };
  });

  ipcMain.handle('explorer:remove-ftp', async (_e, id: string) => {
    try {
      store?.removeFtpDevice(id);
      explorerService.unregisterFtpDevice(id);
      mainWindow?.webContents.send('explorer:devices-updated');
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('explorer:check-conflicts', async (_e, opts: {
    sourceDeviceId: string;
    targetDeviceId: string;
    targetDir: string;
    items: Array<{ name: string; path: string; size?: number; isDirectory: boolean }>;
  }) => {
    try {
      let safeTargetDir = opts.targetDir;
      if (process.platform === 'win32' && /^[A-Z]:\\?$/i.test(safeTargetDir.trim())) {
        safeTargetDir = currentDownloadDir();
      }
      const conflicts = await explorerService.checkConflicts(
        opts.sourceDeviceId,
        opts.targetDeviceId,
        safeTargetDir,
        opts.items
      );
      return { ok: true, conflicts };
    } catch (err: any) {
      return { ok: false, error: err.message, conflicts: [] };
    }
  });

  ipcMain.handle('explorer:transfer', async (_e, opts: {
    transferId?: string;
    sourcePath: string;
    targetDir: string;
    sourceDeviceId: string;
    targetDeviceId: string;
    totalBytes?: number;
    conflictAction?: 'overwrite' | 'skip' | 'rename' | 'merge';
    targetFileName?: string;
    absentFilesOnly?: string[];
    deleteSource?: boolean;
  }) => {
    console.log('[IPC explorer:transfer] requested:', opts);
    if (opts.conflictAction === 'skip') {
      return { ok: true, skipped: true };
    }

    const tid = opts.transferId || ('ftp-xfer-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    const rawFileName = opts.sourcePath.split(/[\\/]/).filter(Boolean).pop() || 'item';
    const fileName = opts.targetFileName || rawFileName;
    let safeTargetDir = opts.targetDir;
    // On Windows, writing directly to drive root like C:\ fails with EPERM for non-elevated apps.
    // Fall back to LANBeam downloads folder if target is a root directory without write permissions.
    if (process.platform === 'win32' && /^[A-Z]:\\?$/i.test(safeTargetDir.trim())) {
      safeTargetDir = currentDownloadDir();
    }
    const filePath = path.join(safeTargetDir, fileName);

    // Resolve human-readable peer device name
    let peerName = 'Phone Storage';
    if (opts.sourceDeviceId.startsWith('ftp-')) {
      const dev = store?.ftpDevices.find(d => d.id === opts.sourceDeviceId);
      if (dev && dev.name) peerName = dev.name;
    } else if (opts.targetDeviceId.startsWith('ftp-')) {
      const dev = store?.ftpDevices.find(d => d.id === opts.targetDeviceId);
      if (dev && dev.name) peerName = dev.name;
    }

    const direction: 'in' | 'out' = opts.sourceDeviceId.startsWith('ftp-') ? 'in' : 'out';
    let bytesSent = 0;
    const startTime = Date.now();
    let lastProgress = 0;
    let windowStartTime = Date.now();
    let windowBytesSent = 0;

    const sparklineHistory: number[] = [];
    let knownTotal = opts.totalBytes && opts.totalBytes > 0 ? opts.totalBytes : 0;

    const emitProgress = (b: number) => {
      bytesSent += b;
      windowBytesSent += b;
      sendProgressEvent();
    };
    (emitProgress as any).notifyWarning = (warnMsg: string) => {
      mainWindow?.webContents.send('transfer:warning', {
        transferId: tid,
        message: warnMsg,
      });
    };
    (emitProgress as any).setTotalBytes = (newTotal: number) => {
      knownTotal = newTotal;
      sendProgressEvent(true);
    };

    const sendProgressEvent = (force = false) => {
      const now = Date.now();
      if (force || now - lastProgress > 100) {
        lastProgress = now;
        const totalElapsedSec = (now - startTime) / 1000 || 0.001;
        const windowElapsedSec = (now - windowStartTime) / 1000 || 0.001;
        const mbps = (windowBytesSent * 8) / (windowElapsedSec * 1024 * 1024);
        if (windowElapsedSec >= 1.0) {
          windowStartTime = now;
          windowBytesSent = 0;
        }
        sparklineHistory.push(mbps);
        if (sparklineHistory.length > 30) sparklineHistory.shift();

        const curTotal = knownTotal > 0 ? knownTotal : Math.max(bytesSent, 1);
        const remainingBytes = Math.max(0, curTotal - bytesSent);
        const bytesPerSec = totalElapsedSec > 0 ? bytesSent / totalElapsedSec : 1;
        const etaMs = knownTotal > 0 && bytesPerSec > 0 ? Math.round((remainingBytes / bytesPerSec) * 1000) : 0;

        mainWindow?.webContents.send('transfer:event', {
          type: direction === 'in' ? 'inbound:progress' : 'outbound:progress',
          transferId: tid,
          progress: {
            fileId: tid,
            fileName,
            filePath,
            peerName,
            direction,
            bytesTransferred: bytesSent,
            totalBytes: curTotal,
            throughputMbps: mbps,
            chunkRetries: 0,
            etaMs,
            sparkline: [...sparklineHistory],
          },
        });
      }
    };

    let skippedInfo: Array<{ name: string; reason: string }> | undefined;
    try {
      // 1. FTP -> PC
      if (opts.sourceDeviceId.startsWith('ftp-') && !opts.targetDeviceId.startsWith('ftp-')) {
        const dlRes = await explorerService.downloadFtpItem(
          opts.sourceDeviceId,
          opts.sourcePath,
          safeTargetDir,
          emitProgress,
          {
            targetFileName: opts.targetFileName,
            absentFilesOnly: opts.absentFilesOnly,
            conflictAction: opts.conflictAction,
          }
        );
        if (dlRes?.skippedFiles?.length) skippedInfo = dlRes.skippedFiles;
      }
      // 2. PC -> FTP
      else if (!opts.sourceDeviceId.startsWith('ftp-') && opts.targetDeviceId.startsWith('ftp-')) {
        await explorerService.uploadToFtp(
          opts.targetDeviceId,
          opts.sourcePath,
          opts.targetDir,
          emitProgress,
          {
            targetFileName: opts.targetFileName,
            absentFilesOnly: opts.absentFilesOnly,
            conflictAction: opts.conflictAction,
          }
        );
      }
      // 3. PC -> PC local copy
      else if (!opts.sourceDeviceId.startsWith('ftp-') && !opts.targetDeviceId.startsWith('ftp-')) {
        const dest = path.join(safeTargetDir, fileName);
        const srcStat = await fs.stat(opts.sourcePath);
        if (srcStat.isDirectory() && opts.conflictAction === 'merge' && opts.absentFilesOnly && opts.absentFilesOnly.length > 0) {
          await fs.mkdir(dest, { recursive: true });
          const absentSet = new Set(opts.absentFilesOnly.map(f => f.toLowerCase()));
          const entries = await fs.readdir(opts.sourcePath, { withFileTypes: true });
          for (const ent of entries) {
            if (absentSet.has(ent.name.toLowerCase())) {
              await fs.cp(path.join(opts.sourcePath, ent.name), path.join(dest, ent.name), { recursive: true });
            }
          }
        } else {
          await fs.cp(opts.sourcePath, dest, { recursive: true });
        }
        explorerService.invalidateDirCache(safeTargetDir);
      }
      // 4. FTP -> FTP (same or different server): relay via temp, or server-side rename for same-device move
      else {
        const srcRemote = opts.sourcePath.replace(/^ftp:\/\/[^/]+/, '') || '/';
        const dstDir = (opts.targetDir.replace(/^ftp:\/\/[^/]+/, '') || '/').replace(/\/+$/, '') || '/';
        const destRemote = `${dstDir === '/' ? '' : dstDir}/${fileName}`;
        if (opts.deleteSource && opts.sourceDeviceId === opts.targetDeviceId) {
          if (destRemote === srcRemote) return { ok: true, skipped: true };
          if (destRemote.startsWith(srcRemote + '/')) throw new Error('Cannot move a folder into itself');
          await ftpOp(opts.sourcePath, (c, remote) => c.renameRemote(remote, destRemote));
          opts.deleteSource = false;
        } else {
          const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'lanbeam-ftpx-'));
          try {
            if (knownTotal > 0) knownTotal *= 2;
            const dl = await explorerService.downloadFtpItem(opts.sourceDeviceId, opts.sourcePath, tmp, emitProgress, { targetFileName: fileName });
            if (dl?.skippedFiles?.length) {
              skippedInfo = dl.skippedFiles;
              opts.deleteSource = false;
            }
            await explorerService.uploadToFtp(opts.targetDeviceId, path.join(tmp, fileName), opts.targetDir, emitProgress, {
              targetFileName: fileName,
              absentFilesOnly: opts.absentFilesOnly,
              conflictAction: opts.conflictAction,
            });
          } finally {
            await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
          }
        }
      }

      if (!opts.targetDeviceId.startsWith('ftp-')) explorerService.invalidateDirCache(safeTargetDir);
      if (opts.deleteSource && !skippedInfo?.length) {
        if (opts.sourceDeviceId.startsWith('ftp-')) await ftpOp(opts.sourcePath, (c, remote) => c.removePath(remote));
        else {
          await shell.trashItem(opts.sourcePath);
          explorerService.invalidateDirCache(path.dirname(opts.sourcePath));
        }
      }

      const durationMs = Math.max(50, Date.now() - startTime);
      const avgMbps = (bytesSent * 8) / ((durationMs / 1000) * 1024 * 1024);

      const finalTotal = knownTotal > 0 ? knownTotal : bytesSent;
      const resultPayload = {
        fileId: tid,
        id: tid,
        fileName,
        filePath,
        fileSize: finalTotal,
        bytesTransferred: finalTotal,
        totalBytes: finalTotal,
        direction,
        peerName,
        integrityOk: true,
        durationMs,
        startedAt: startTime,
        completedAt: Date.now(),
        averageThroughputMbps: avgMbps,
        status: 'complete' as const,
        skippedFiles: skippedInfo,
      };

      // Save to store history
      if (store) {
        store.addHistory({
          id: tid,
          fileName,
          fileSize: finalTotal,
          direction,
          peerName,
          filePath,
          startedAt: startTime,
          completedAt: Date.now(),
          durationMs,
          averageThroughputMbps: avgMbps,
          integrityOk: true,
          chunkRetries: 0,
          status: 'complete',
        });
      }

      mainWindow?.webContents.send('transfer:event', {
        type: direction === 'in' ? 'inbound:complete' : 'outbound:complete',
        transferId: tid,
        outputPath: opts.targetDir,
        result: resultPayload,
      });

      return { ok: true, transferId: tid };
    } catch (err: any) {
      mainWindow?.webContents.send('transfer:event', {
        type: direction === 'in' ? 'inbound:failed' : 'outbound:failed',
        transferId: tid,
        error: err.message,
      });
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('explorer:open-item', async (_e, targetPath: string) => {
    if (!targetPath) return false;
    try {
      await shell.openPath(targetPath);
      return true;
    } catch (err) {
      log.error('Failed to open item:', err);
      return false;
    }
  });

  const ftpOp = async <T>(fullPath: string, fn: (c: any, remote: string, deviceId: string) => Promise<T>): Promise<T> => {
    const rest = fullPath.slice(6);
    const slash = rest.indexOf('/');
    if (slash < 0) throw new Error('Invalid FTP path');
    const deviceId = rest.slice(0, slash);
    const client = explorerService.createFtpClient(deviceId);
    if (!client) throw new Error('FTP device not connected');
    try {
      return await fn(client, rest.slice(slash), deviceId);
    } finally {
      client.closeAll();
    }
  };

  ipcMain.handle('explorer:move', async (_e, opts: { sourcePaths: string[]; destDir: string }) => {
    try {
      if (opts?.sourcePaths?.length && opts.destDir && !String(opts.destDir).startsWith('ftp://')) {
        let moved = 0;
        const errors: string[] = [];
        await fs.mkdir(opts.destDir, { recursive: true }).catch(() => {});
        for (const src of opts.sourcePaths) {
          try {
            const dest = path.join(opts.destDir, path.basename(src));
            if (path.resolve(dest) === path.resolve(src)) continue;
            const rel = path.relative(path.resolve(src), path.resolve(dest));
            if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) throw new Error('Cannot move a folder into itself');
            try {
              await fs.rename(src, dest);
            } catch (e: any) {
              if (e?.code !== 'EXDEV') throw e;
              await fs.cp(src, dest, { recursive: true });
              await fs.rm(src, { recursive: true, force: true });
            }
            explorerService.invalidateDirCache(path.dirname(src));
            moved++;
          } catch (err: any) {
            errors.push(err?.message || 'Move failed');
          }
        }
        explorerService.invalidateDirCache(opts.destDir);
        return { ok: errors.length === 0, moved, error: errors[0] };
      }
      if (!opts?.sourcePaths?.length || !String(opts.destDir || '').startsWith('ftp://')) return { ok: false, error: 'Invalid move' };
      let moved = 0;
      const errors: string[] = [];
      for (const src of opts.sourcePaths) {
        try {
          await ftpOp(src, async (c, remote, dev) => {
            let dest = opts.destDir.replace(/^ftp:\/\/[^/]+/, '').replace(/\/+$/, '');
            if (!opts.destDir.startsWith(`ftp://${dev}/`)) throw new Error('Cannot move across devices');
            dest = `${dest}/${path.posix.basename(remote)}`;
            if (dest === remote) return;
            if (dest.startsWith(remote + '/')) throw new Error('Cannot move a folder into itself');
            await c.renameRemote(remote, dest);
          });
          moved++;
        } catch (err: any) {
          errors.push(err?.message || 'Move failed');
        }
      }
      return { ok: errors.length === 0, moved, error: errors[0] };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Move failed' };
    }
  });

  ipcMain.handle('explorer:rename', async (_e, opts: { targetPath: string; newName: string }) => {
    if (!opts?.targetPath || !opts?.newName) return { ok: false, error: 'Missing path or name' };
    try {
      if (opts.targetPath.startsWith('ftp://')) {
        return await ftpOp(opts.targetPath, async (c, remote, dev) => {
          const to = path.posix.join(path.posix.dirname(remote), path.posix.basename(opts.newName));
          await c.renameRemote(remote, to);
          return { ok: true, newPath: `ftp://${dev}${to}` };
        });
      }
      const dest = path.join(path.dirname(opts.targetPath), path.basename(opts.newName));
      await fs.rename(opts.targetPath, dest);
      explorerService.invalidateDirCache(path.dirname(opts.targetPath));
      return { ok: true, newPath: dest };
    } catch (err: any) {
      log.error('Failed to rename item:', err);
      return { ok: false, error: err?.message || 'Rename failed' };
    }
  });

  ipcMain.handle('explorer:delete', async (_e, targetPath: string) => {
    if (!targetPath) return { ok: false, error: 'Missing path' };
    try {
      if (targetPath.startsWith('ftp://')) {
        await ftpOp(targetPath, (c, remote) => c.removePath(remote));
        return { ok: true };
      }
      await shell.trashItem(targetPath);
      explorerService.invalidateDirCache(path.dirname(targetPath));
      return { ok: true };
    } catch (err: any) {
      log.error('Failed to delete item:', err);
      return { ok: false, error: err?.message || 'Delete failed' };
    }
  });

  ipcMain.handle('explorer:mkdir', async (_e, opts: { parentPath: string; folderName: string }) => {
    if (!opts?.parentPath || !opts?.folderName) return { ok: false, error: 'Missing path or folder name' };
    try {
      if (opts.parentPath.startsWith('ftp://')) {
        const base = opts.parentPath.endsWith('/') ? opts.parentPath : opts.parentPath + '/';
        return await ftpOp(base, async (c, remote, dev) => {
          const to = path.posix.join(remote, path.posix.basename(opts.folderName));
          await c.makeDir(to);
          return { ok: true, path: `ftp://${dev}${to}` };
        });
      }
      const dest = path.join(opts.parentPath, path.basename(opts.folderName));
      await fs.mkdir(dest, { recursive: true });
      explorerService.invalidateDirCache(opts.parentPath);
      return { ok: true, path: dest };
    } catch (err: any) {
      log.error('Failed to create folder:', err);
      return { ok: false, error: err?.message || 'Create folder failed' };
    }
  });

  ipcMain.handle('explorer:search', async (_e, opts: { scope: 'folder' | 'drive'; targetPath: string; query: string; deviceId?: string }) => {
    return await explorerService.searchFiles(opts);
  });

  // ─── OTA Update IPC ──────────────────────────────────────────────────────
  ipcMain.handle('update:check', async () => {
    try {
      const { autoUpdater: au } = require('electron-updater');
      if (au && app.isPackaged) return await au.checkForUpdates();
    } catch (err) { console.warn('[update] check failed:', (err as any).message); }
    return null;
  });

  ipcMain.handle('update:download', async () => {
    try {
      const { autoUpdater: au } = require('electron-updater');
      if (au && app.isPackaged) await au.downloadUpdate();
    } catch (err) { console.warn('[update] download failed:', (err as any).message); }
  });

  ipcMain.handle('update:install', () => {
    try {
      const { autoUpdater: au } = require('electron-updater');
      if (!au) return;
      au.quitAndInstall(false, true);
    } catch (err) { console.warn('[update] install failed:', (err as any).message); }
  });
  // ── Cloud Transfer (Rclone) Handlers ─────────────────────────────────────
  const rcloneService = RcloneService.getInstance();

  ipcMain.handle('cloud:list-profiles', async () => {
    return rcloneService.listProfiles();
  });

  ipcMain.handle('cloud:save-profile', async (_e, profile) => {
    rcloneService.saveProfile(profile);
    return true;
  });

  ipcMain.handle('cloud:delete-profile', async (_e, profileId) => {
    rcloneService.deleteProfile(profileId);
    return true;
  });

  ipcMain.handle('cloud:list-remote-files', async (_e, { profileId, remote, subPath }) => {
    return rcloneService.listRemoteFiles(profileId, remote, subPath || '');
  });

  ipcMain.handle('cloud:start-transfer', async (_e, opts) => {
    return rcloneService.startTransfer(
      opts.profileId,
      opts.sourceRemote,
      opts.sourceSubPath,
      opts.destRemote,
      opts.destSubPath,
      opts.selectedItems || [],
      (status) => {
        mainWindow?.webContents.send('cloud:transfer-progress', status);
      }
    );
  });

  ipcMain.handle('cloud:cancel-transfer', async (_e, jobId) => {
    rcloneService.cancelTransfer(jobId);
    return true;
  });

  ipcMain.handle('cloud:get-app-path', (_e, name: string) => app.getPath(name as any));

  ipcMain.handle('cloud:pick-local-dir', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      title: 'Select Local Folder',
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths[0]) return null;
    return result.filePaths[0];
  });


  // Forward orchestrator events to the renderer
  // Progress events are coalesced to ~10/s per transfer (leading + trailing):
  // fast LANs fire one per chunk, each a full IPC + renderer DOM update.
  const progLast = new Map<string, number>();
  const progPending = new Map<string, { ev: OrchestratorEvent; t: NodeJS.Timeout }>();
  orchestrator!.on('event', (ev: OrchestratorEvent) => {
    const id = (ev as any).transferId as string;
    if (ev.type === 'inbound:progress' || ev.type === 'outbound:progress') {
      const now = Date.now();
      const wait = 100 - (now - (progLast.get(id) ?? 0));
      if (wait > 0) {
        const p = progPending.get(id);
        if (p) p.ev = ev;
        else progPending.set(id, { ev, t: setTimeout(() => {
          const q = progPending.get(id); progPending.delete(id);
          if (q) { progLast.set(id, Date.now()); mainWindow?.webContents.send('transfer:event', q.ev); }
        }, wait) });
        return;
      }
      progLast.set(id, now);
    } else if (id) {
      const p = progPending.get(id);
      if (p) { clearTimeout(p.t); progPending.delete(id); }
      if (ev.type === 'inbound:complete' || ev.type === 'outbound:complete') progLast.delete(id);
    }
    mainWindow?.webContents.send('transfer:event', ev);

    // OS notification + sound when transfer completes and app is not focused.
    // Only fires when the window is hidden, minimised, or out of focus so we
    // don't interrupt the user who is already watching the card.
    if (ev.type === 'inbound:complete' || ev.type === 'outbound:complete') {
      const win = mainWindow;
      const appFocused = win && !win.isDestroyed() && win.isFocused();
      if (!appFocused && Notification.isSupported()) {
        const r = (ev as any).result;
        const fileName = r?.fileName || 'File';
        const direction = r?.direction === 'out' ? 'Sent' : 'Received';
        const peerName = r?.peerName || 'device';
        const notif = new Notification({
          title: 'LANBeam — Transfer Complete',
          body: direction + ': ' + fileName + ' ' + (r && r.direction === 'out' ? 'to' : 'from') + ' ' + peerName,
          icon: path.join(__dirname, '..', '..', 'assets', 'icon.png'),
          silent: true, // chime is played by the renderer (identical on every OS)
        });
        activeNotifs.add(notif);
        notif.on('click', () => { activeNotifs.delete(notif); void showMainWindow(); });
        notif.on('close', () => activeNotifs.delete(notif));
        notif.show();
      }
    }
  });
}

/**
 * Best LAN interface picker — ALWAYS prioritise the best available link.
 *
 * The old code returned the FIRST non-internal IPv4, which on real machines
 * is frequently a virtual adapter (WSL / Hyper-V / VMware / Docker / VPN) the
 * phone can't reach or that tunnels traffic through a slow path. Now every
 * candidate is scored and the highest wins:
 *   - virtual adapters are heavily penalised (only used as a last resort)
 *   - Ethernet and Wi-Fi names get a bonus (EN/de localized hints)
 *   - home-router subnets (192.168.x, 10.x) outrank 172.16-31.x (Docker-ish)
 */
interface LanCandidate { address: string; name: string; score: number }

function pickBestLanIp(): string {
  const ifaces = os.networkInterfaces();
  const candidates: LanCandidate[] = [];
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name] ?? []) {
      if (net.family !== 'IPv4' || net.internal) continue;
      if (net.address.startsWith('169.254.')) continue; // link-local autoconf
      let score = 0;
      const lname = name.toLowerCase();
      if (/vethernet|wsl|vmware|virtualbox|hyper-v|docker|loopback|tap|tun|vpn|tailscale|zerotier|hamachi/i.test(lname)) {
        score -= 100; // virtual / overlay adapter — almost never the phone's path
      }
      if (/wi-?fi|wlan|wireless|无线|wi_fi/.test(lname)) score += 40;
      if (/ethernet|以太网|local area|eth\d/.test(lname)) score += 60; // wired beats wireless
      if (net.address.startsWith('192.168.')) score += 20;
      else if (net.address.startsWith('10.')) score += 12;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(net.address)) score -= 25; // docker-style range
      candidates.push({ address: net.address, name, score });
    }
  }
  if (!candidates.length) return '127.0.0.1';
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].address;
}

// ---------------------------------------------------------------------------
// Network change watcher — Wi-Fi switched / DHCP renewed / cable plugged:
// re-derive the LAN URL, re-announce over mDNS and issue a fresh QR with no
// restart. (The HTTP server listens on all interfaces, so it needs no rebind.)
// ---------------------------------------------------------------------------
function netSignature(): string {
  const out: string[] = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const n of ifaces[name] ?? []) {
      if (n.family === 'IPv4' && !n.internal) out.push(`${name}:${n.address}`);
    }
  }
  return out.sort().join('|');
}

function restartMdns() {
  try { mdns?.destroy(); } catch {}
  if (!store) return;
  mdns = new MdnsService();
  mdns.advertise(httpPort, store.localDeviceId, APP_VERSION, PERMANENT_HOST);
  mdns.browse();
  mdns.onPeersChanged((peers) => { mainWindow?.webContents.send('peers:updated', peers); });
}

function startNetworkWatcher() {
  let sig = netSignature();
  let settling: NodeJS.Timeout | null = null;
  const apply = async () => {
    settling = null;
    sig = netSignature();
    const ip = pickBestLanIp();
    if (ip === '127.0.0.1') {
      // No usable LAN yet (mid-switch). Don't mint a useless loopback QR —
      // the next signature change (when DHCP finishes) re-runs this.
      log.info('[net] no LAN address yet, waiting…');
      mainWindow?.webContents.send('network:changed', { ipUrl: '', httpUrl: '', noNetwork: true });
      return;
    }
    const url = `http://${ip}:${httpPort}`;
    log.info(`[net] network changed → ${url}`);
    baseUrl = url;
    lanBeamIpUrl = url;
    restartMdns();
    // Order matters: URLs first, then the fresh QR (the renderer repaints on 'pairing:qr').
    const httpsIpUrl = lanBeamHttpsUrl ? lanBeamHttpsUrl.replace(/\/\/[^:]+/, `//${ip}`) : '';
    if (httpsIpUrl) lanBeamHttpsUrl = httpsIpUrl;
    mainWindow?.webContents.send('network:changed', { ipUrl: url, httpUrl: url, httpsUrl: httpsIpUrl });
    await refreshQr();
  };
  const check = () => {
    if (netSignature() === sig || settling) return;
    // Let DHCP / adapter bring-up settle before re-deriving the address.
    settling = setTimeout(apply, 800);
  };
  setInterval(check, 3000);
  powerMonitor.on('resume', () => setTimeout(check, 1500));
  powerMonitor.on('unlock-screen', () => setTimeout(check, 500));
}

/**
 * PERMANENT connect URL.
 *
 * The desktop publishes the mDNS A record `lanbeam.local` (see MdnsService),
 * so http://lanbeam.local:<port> keeps working across DHCP IP changes — the
 * QR encodes it, and the phone's stored shortcut resolves it for months.
 * We wait briefly for the mDNS announce to confirm the responder is actually
 * up; if it isn't (firewall, port busy, broken multicast) we fall back to the
 * best LAN IP so pairing NEVER breaks — it just loses the permanence bonus.
 */
const PERMANENT_HOST = 'lanbeam.local';

function permanentUrlReady(mdns: MdnsService, timeoutMs = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    // bonjour emits 'up' on the published service once the first announce
    // round went out on the wire — empirical proof the responder works.
    mdns.onPublished(() => done(true));
    const timer = setTimeout(() => done(false), timeoutMs);
  });
}

async function boot() {
  await initLogger();
  log.info('LANBeam starting up, version:', APP_VERSION);
  await fs.mkdir(currentDownloadDir(), { recursive: true }).catch(() => fs.mkdir(DOWNLOAD_DIR, { recursive: true }));
  store = new StateStore();
  // Dedup persisted paired devices — keeps newest lastSeen per deviceId
  store.deduplicatePairedDevices();
  // Age out records unseen for 180 DAYS. Remember-Me must survive months
  // (user requirement), so the prune horizon is deliberately generous —
  // half a year of silence is a dead phone, 3 months is just a vacation.
  const pruned = store.prunePairedDevices(180 * 24 * 60 * 60 * 1000);
  if (pruned > 0) log.info(`[store] pruned ${pruned} stale paired device record(s)`);
  pairManager = new PairingManager();
  orchestrator = new TransferOrchestrator(store);
  mdns = new MdnsService();

  // Pick ports (default 54321 for permanent bookmarkable URL). Allow override via settings.
  const httpPortConfigured = store.settings.httpPort || 54321;
  const lanIp = pickBestLanIp();

  // Window + IPC go up NOW; state:get awaits serverReady so the renderer
  // never sees an empty port/URL while cert gen / bind is still running.
  eco = new EcoBoard(store!);
  eco.on('changed', (snap) => mainWindow?.webContents.send('eco:changed', snap));
  powerMonitor.on('lock-screen', () => eco?.lock());
  powerMonitor.on('suspend', () => eco?.lock());

  let markReady!: () => void;
  serverReady = new Promise<void>(r => { markReady = r; });
  registerIpc();
  const windowP = createWindow();

  const httpHandle = await startHttpServer({
    port: httpPortConfigured,
    hostname: lanIp,
    pairManager,
    store,
    eco: eco!,
    orchestrator,
    downloadDir: DOWNLOAD_DIR,
    getDownloadDir: currentDownloadDir,
    onDevicePaired: (_device) => {
      mainWindow?.webContents.send('devices:updated', store!.pairedDevices);
      mainWindow?.webContents.send('explorer:devices-updated');
    },
    onExplorerDeviceRegistered: (_deviceId: string, _deviceName: string) => {
      mainWindow?.webContents.send('explorer:devices-updated');
    },
    // Permanent + direct links for /api/state — closures over the module
    // vars because the definitive port/URL only settle after bind + mDNS.
    links: () => ({ permanent: baseUrl || undefined, ip: lanBeamIpUrl || undefined, https: lanBeamHttpsUrl || undefined }),
    speedtestKey,
  });
  httpPort = httpHandle.port;
  httpClose = httpHandle.close;
  if (httpHandle.httpsUrl) {
    lanBeamHttpsUrl = httpHandle.httpsUrl;
    log.info(`[https] secure context server: ${lanBeamHttpsUrl}`);
  }

  // The QR / pairing URL: use the direct LAN IP by default so phones never
  // hit mDNS / .local DNS resolution issues (DNS_PROBE_POSSIBLE).
  const ipUrl = `http://${lanIp}:${httpPort}`;
  baseUrl = ipUrl;
  lanBeamIpUrl = ipUrl;
  if (httpHandle.httpsUrl) lanBeamHttpsUrl = httpHandle.httpsUrl.replace(/\/\/[^:]+/, `//${lanIp}`);
  log.info(`[boot] pairing URL: ${baseUrl}`);
  markReady();

  // Instant Shell: the window goes up FIRST. QR generation (CPU-bound), the
  // mDNS announce/browse and the tray now OVERLAP the page load instead of
  // serializing ahead of it — on a cold HDD the window appears that much
  // earlier. The renderer receives the QR through the pairing:qr event
  // (subscribed before its first await), so nothing functional changes.
  await windowP;

  // Advertise via mDNS with the PERMANENT hostname (lanbeam.local A record).
  // The QUIC port (Rust core) is advertised separately when the core is built.
  mdns.advertise(httpPort, store.localDeviceId, APP_VERSION, PERMANENT_HOST);
  mdns.browse();

  // Not awaited (same as the 15-min QR interval): the renderer repaints the
  // QR the moment the pairing:qr event lands.
  refreshQr().catch(() => {});
  await buildTray();
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] });

  startNetworkWatcher();

  // ─── Auto-Updater (NovaTune pattern) ──────────────────────────────────────
  // Lazy-load electron-updater after the window is ready so it never blocks boot.
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (_) {
    log.warn('[autoUpdater] electron-updater not installed — OTA updates disabled.');
  }

  if (autoUpdater && app.isPackaged) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-available', (info: any) => {
      mainWindow?.webContents.send('update:available', {
        version: info.version,
        releaseNotes: info.releaseNotes,
        releaseName: info.releaseName,
      });
    });

    autoUpdater.on('update-not-available', () => {
      mainWindow?.webContents.send('update:not-available');
    });

    autoUpdater.on('download-progress', (progress: any) => {
      mainWindow?.webContents.send('update:download-progress', {
        percent: progress.percent,
        transferred: progress.transferred,
        total: progress.total,
        bytesPerSecond: progress.bytesPerSecond,
      });
    });

    autoUpdater.on('update-downloaded', () => {
      mainWindow?.webContents.send('update:downloaded');
    });

    autoUpdater.on('error', (err: Error) => {
      log.error('[autoUpdater] Error:', err.message);
      mainWindow?.webContents.send('update:error', { message: err.message });
    });

    // First check: 60s after launch so the UI is fully settled.
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch((err: Error) => {
        log.warn('[autoUpdater] Startup check failed:', err.message);
      });
    }, 60_000);

    // Periodic check: every 4 hours (identical to NovaTune).
    setInterval(() => {
      autoUpdater.checkForUpdates().catch(() => {});
    }, 4 * 60 * 60 * 1000);

  } else if (!app.isPackaged) {
    // Dev mode: lightweight GitHub API check — shows the update banner without
    // a full electron-updater instance (no squirrel, no signing needed).
    setTimeout(async () => {
      try {
        const { net } = await import('electron');
        const res = await net.fetch(
          'https://api.github.com/repos/AnonymousV73X/LAN-FILE-TRANSFER-LANBEAM/releases/latest',
          { headers: { 'User-Agent': 'LANBeam-Update-Check' } },
        );
        if (res.ok) {
          const data: any = await res.json();
          const latest = (data.tag_name || '').replace(/^v/, '');
          if (latest && latest !== APP_VERSION) {
            mainWindow?.webContents.send('update:available', {
              version: latest,
              releaseNotes: data.body || '',
              releaseName: data.name || '',
            });
          }
        }
      } catch (_) {}
    }, 30_000);
  }

  // Periodically refresh QR (one-time-use tokens) and update tray.
  setInterval(() => refreshQr(), 15 * 60 * 1000);

  mdns.onPeersChanged((peers) => {
    mainWindow?.webContents.send('peers:updated', peers);
  });
}

// ------------------------------------------------------------------
// Benchmark mode — `electron . --benchmark`
// ------------------------------------------------------------------
async function bootBenchmark() {
  await app.whenReady();
  if (process.platform === 'win32') app.setAppUserModelId('com.lanbeam.app');
  const storeB = new StateStore();
  const orch = new TransferOrchestrator(storeB);
  const outDir = path.join(app.getPath('userData'), 'benchmark-results');
  const results = await runBenchmark(outDir, orch, storeB);
  console.log('=== LANBeam Benchmark ===');
  for (const r of results) {
    console.log(`[${r.spec.label}] baseline=${r.baselineThroughputMbps.toFixed(1)} Mbps  optimized=${r.optimizedThroughputMbps.toFixed(1)} Mbps  uplift=${r.upliftPct.toFixed(1)}%  integrity=${r.integrityOk}`);
  }
  console.log(`WiFi: ${r_formatWifi(results[0]?.wifi)}`);
  console.log(`Report: ${path.join(outDir, 'report.json')}`);
  app.quit();
}

function r_formatWifi(w?: any): string {
  if (!w) return 'unknown';
  return `${w.generation ?? 'Unknown'} ${w.band ?? ''} ${w.channelWidthMHz ?? 0}MHz ${w.phyRateMbps ?? 0}Mbps`.trim();
}

if (process.argv.includes('--benchmark')) {
  bootBenchmark().catch(err => { console.error(err); process.exit(1); });
} else {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    if (process.platform === 'win32') app.setAppUserModelId('com.lanbeam.app');
    pendingShares.push(...sharesFromArgv(process.argv));
    app.on('second-instance', (_e, argv) => {
      void showMainWindow();
      queueShares(sharesFromArgv(argv));
    });
    app.whenReady().then(boot).catch(err => console.error('Boot failed:', err));
  }

  app.on('window-all-closed', () => {
    // Keep running in tray on all platforms.
    if (process.platform === 'darwin') return; // mac standard: stay in menu bar
    // On Windows/Linux, hide to tray — explicit quit from tray menu.
  });

  app.on('before-quit', () => { isQuitting = true; });
  app.on('activate', () => { void showMainWindow(); });

  // ── Clean shutdown: kill every background resource so no zombie processes
  // linger in Task Manager after the app closes. This is the authoritative
  // teardown path — both "Quit" from tray and window X-button end up here.
  app.on('will-quit', (e) => {
    e.preventDefault(); // hold the quit until async cleanup finishes

    (async () => {
      try {
        // 1. Flush settings/state to disk first (fast, synchronous internally).
        store?.flush();

        // 2. Cancel any in-progress transfers so their worker loops exit.
        try { orchestrator?.cancelAll?.(); } catch {}

        // 3. Stop mDNS advertising/browsing (sends mDNS goodbye packets).
        try { mdns?.stop(); } catch {}

        // 4. Close the HTTP server — stops accepting new connections and
        //    waits for existing keep-alive connections to drain (max 2s).
        if (httpClose) {
          try {
            await Promise.race([
              httpClose(),
              new Promise<void>(r => setTimeout(r, 2000)),
            ]);
          } catch {}
          httpClose = null;
        }

        // 4b. Final Eco snapshot + clean DB close (checkpoints the WAL).
        try { eco?.close(); } catch {}

        // 5. Remove tray icon so it disappears immediately.
        try { tray?.destroy(); tray = null; } catch {}

      } finally {
        // Force-exit: removes ALL remaining Node libuv handles (timers,
        // keep-alive sockets, bonjour UDP, etc.) so nothing lingers in
        // Task Manager.
        app.exit(0);
      }
    })();
  });
}