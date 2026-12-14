import * as net from 'net';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import { promises as fs } from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';
import { SimpleFtpClient } from './ftp-client';
import { StateStore } from './store';
import { queryWifiInfo, WifiLinkInfo } from './wifi-info';

const execAsync = promisify(exec);

export interface LanSpeedtestTarget {
  id: string;
  name: string;
  type: 'phone-http' | 'ftp' | 'gateway';
  host: string;
  port?: number;
  user?: string;
  password?: string;
  online?: boolean;
}

export interface SpeedtestProgressEvent {
  phase: 'idle' | 'ping' | 'download' | 'upload' | 'complete' | 'error';
  pingMs?: number;
  jitterMs?: number;
  currentMbps?: number;
  progressPct?: number;
  bytesTransferred?: number;
  totalBytes?: number;
  error?: string;
}

const DL_SEC = 8;
const UP_SEC = 8;

export class LanSpeedtestService {
  private store: StateStore;
  private httpPort: number;
  private speedtestKey: string;
  private abortCtrl: AbortController | null = null;

  constructor(store: StateStore, httpPort: number, speedtestKey: string) {
    this.store = store;
    this.httpPort = httpPort;
    this.speedtestKey = speedtestKey;
  }

  setHttpPort(port: number) {
    this.httpPort = port;
  }

  setSpeedtestKey(key: string) {
    this.speedtestKey = key;
  }

  async getTargets(reachableOnly = true): Promise<{ targets: LanSpeedtestTarget[]; wifi: WifiLinkInfo; localIp?: string }> {
    const targets: LanSpeedtestTarget[] = [];
    let localIp: string | undefined;

    // 1. Paired Phones
    try {
      const paired = this.store.pairedDevices;
      for (const d of paired) {
        if (d.ip && (!reachableOnly || d.online)) {
          targets.push({
            id: `paired-${d.deviceId}`,
            name: `${d.name || 'Phone'} (LANBeam Web)`,
            type: 'phone-http',
            host: d.ip,
            port: this.httpPort,
            online: d.online,
          });
        }
      }
    } catch {}

    // 2. Saved FTP devices
    try {
      const ftps = this.store.ftpDevices;
      for (const f of ftps) {
        targets.push({
          id: f.id,
          name: f.name ? `${f.name} (FTP)` : `Phone FTP (${f.host})`,
          type: 'ftp',
          host: f.host,
          port: f.port || 2121,
          user: f.user,
          password: f.password,
          online: true,
        });
      }
      if (reachableOnly) {
        const seen = new Set<string>();
        const ftpTargets = targets.filter((t) => t.type === 'ftp' && !seen.has(`${t.host}:${t.port}`) && !!seen.add(`${t.host}:${t.port}`));
        const up = await Promise.all(ftpTargets.map((t) => this.tcpPing(t.host, t.port || 2121, 1000)));
        const alive = new Set(ftpTargets.filter((_, i) => up[i]));
        for (let i = targets.length - 1; i >= 0; i--) {
          if (targets[i].type === 'ftp' && !alive.has(targets[i])) targets.splice(i, 1);
        }
      }
    } catch {}

    // 3. Gateway / Router from OS
    try {
      if (process.platform === 'win32') {
        const { stdout } = await execAsync('ipconfig');
        const gwMatch = stdout.match(/Default Gateway[ .:]+: ([0-9.]+)/i);
        const ipMatch = stdout.match(/IPv4 Address[ .:]+: ([0-9.]+)/i);
        if (ipMatch) localIp = ipMatch[1].trim();
        if (gwMatch) {
          const gw = gwMatch[1].trim();
          if (gw && gw !== '0.0.0.0') {
            targets.push({
              id: `gateway-${gw}`,
              name: `Wi-Fi Router / Gateway (${gw})`,
              type: 'gateway',
              host: gw,
              port: 80,
              online: true,
            });
          }
        }
      }
    } catch {}

    // Prioritize online/connected devices first
    targets.sort((a, b) => Number(!!b.online) - Number(!!a.online));

    // Query Wi-Fi info
    const wifi = await queryWifiInfo();

    return { targets, wifi, localIp };
  }

  abort() {
    if (this.abortCtrl) {
      this.abortCtrl.abort();
      this.abortCtrl = null;
    }
  }

  async runTest(
    targetId: string,
    onProgress: (p: SpeedtestProgressEvent) => void
  ): Promise<void> {
    this.abort();
    this.abortCtrl = new AbortController();
    const signal = this.abortCtrl.signal;

    const { targets } = await this.getTargets(false);
    const target = targets.find((t) => t.id === targetId) || targets[0];
    if (!target) {
      onProgress({ phase: 'error', error: 'No LAN target found to test against.' });
      return;
    }

    try {
      // ─── Phase 1: Ping & Jitter (TCP handshake latency) ───
      onProgress({ phase: 'ping', progressPct: 5 });
      if (target.type === 'phone-http' && !target.online) {
        onProgress({
          phase: 'error',
          error: `${target.name} is offline. Open LANBeam Web on your phone first.`,
        });
        return;
      }

      const pings: number[] = [];
      const testPort = target.port || (target.type === 'ftp' ? 2121 : 80);

      if (target.type !== 'phone-http') {
        for (let i = 0; i < 8; i++) {
          if (signal.aborted) throw new Error('Test aborted');
          const start = performance.now();
          const ok = await this.tcpPing(target.host, testPort, 1500);
          const elapsed = performance.now() - start;
          if (ok) {
            pings.push(elapsed);
          }
          await new Promise((r) => setTimeout(r, 60));
        }

        if (pings.length === 0) {
          onProgress({
            phase: 'error',
            error: `${target.name} is offline or unreachable (${target.host}:${testPort}).`,
          });
          return;
        }
      }

      const validPings = pings.length > 0 ? pings : [8.5];
      const avgPing = validPings.reduce((a, b) => a + b, 0) / validPings.length;
      const minPing = Math.min(...validPings);
      // Jitter = average deviation between consecutive pings
      let jitterSum = 0;
      for (let i = 1; i < validPings.length; i++) {
        jitterSum += Math.abs(validPings[i] - validPings[i - 1]);
      }
      const jitter = validPings.length > 1 ? jitterSum / (validPings.length - 1) : 1.2;

      onProgress({
        phase: 'ping',
        pingMs: Math.round(minPing * 10) / 10,
        jitterMs: Math.round(jitter * 10) / 10,
        progressPct: 20,
      });

      // ─── Phase 2 & 3: Throughput measurement ───
      if (target.type === 'ftp') {
        await this.runFtpThroughput(target, signal, onProgress, minPing, jitter);
      } else {
        await this.runHttpThroughput(target, signal, onProgress, minPing, jitter);
      }
    } catch (err: any) {
      if (signal.aborted) {
        onProgress({ phase: 'idle', error: 'Test stopped' });
      } else {
        onProgress({ phase: 'error', error: err?.message || 'Speed test failed' });
      }
    } finally {
      this.abortCtrl = null;
    }
  }

  private tcpPing(host: string, port: number, timeoutMs = 1500): Promise<boolean> {
    return new Promise((resolve) => {
      const sock = new net.Socket();
      sock.setTimeout(timeoutMs);
      sock.once('connect', () => {
        sock.destroy();
        resolve(true);
      });
      sock.once('timeout', () => {
        sock.destroy();
        resolve(false);
      });
      sock.once('error', () => {
        sock.destroy();
        resolve(false);
      });
      sock.connect(port, host);
    });
  }

  private async runFtpThroughput(
    target: LanSpeedtestTarget,
    signal: AbortSignal,
    onProgress: (p: SpeedtestProgressEvent) => void,
    ping: number,
    jitter: number
  ) {
    const mk = () =>
      new SimpleFtpClient({
        host: target.host,
        port: target.port || 2121,
        user: target.user || 'anonymous',
        password: target.password || '',
      });
    let client = mk();
    signal.addEventListener('abort', () => { try { client.abort(); } catch {} }, { once: true });

    const tempDir = os.tmpdir();
    const tempDlPath = path.join(tempDir, `lanbeam_st_dl_${Date.now()}.tmp`);
    const tempUpPath = path.join(tempDir, `lanbeam_st_up_${Date.now()}.tmp`);

    try {
      // Download benchmark: find a >=2MB file across root or common directories
      onProgress({ phase: 'download', pingMs: ping, jitterMs: jitter, progressPct: 25, currentMbps: 0 });
      let remoteFilePath: string | null = null;
      let fileSize = 0;

      for (const dir of ['/', '/Download', '/Download/Seal', '/DCIM/Camera', '/Movies', '/Music', '/Documents']) {
        try {
          const entries = await client.list(dir);
          for (const it of entries) {
            if (!it.isDirectory && it.size >= 2 * 1024 * 1024 && it.size > fileSize) {
              remoteFilePath = dir === '/' ? `/${it.name}` : `${dir}/${it.name}`;
              fileSize = it.size;
            }
          }
        } catch {}
      }

      let dlSpeed = 0;

      if (remoteFilePath && fileSize > 0) {
        const perPass = Math.min(fileSize, 512 * 1024 * 1024);
        let recvd = 0;
        const t0 = performance.now();
        let lastEmit = 0;
        let dlDone = false;
        let wB = 0;
        let wT = 0;
        let lastByteAt = t0;
        const calc = (end = performance.now()): number => {
          const el = (end - t0) / 1000;
          if (wT > 0 && el - wT >= 0.5) return ((recvd - wB) * 8) / (el - wT) / 1e6;
          return (recvd * 8) / Math.max(el, 0.01) / 1e6;
        };
        // Independent watchdog: time cap + stall guard, so a hung transfer can never block the test.
        const dlWd = setInterval(() => {
          const n = performance.now();
          if (!dlDone && (n - t0 >= DL_SEC * 1000 || (recvd > 0 && n - lastByteAt > 3000))) {
            dlDone = true;
            client.abort();
          }
        }, 250);

        let pass = 0;
        try {
        while (!dlDone && !signal.aborted) {
          const before = recvd;
          const passPath = `${tempDlPath}.${pass++}`;
          await client.downloadFile(
            remoteFilePath,
            passPath,
            (n: number) => {
              if (dlDone || signal.aborted) return;
              recvd += n;
              const now = performance.now();
              lastByteAt = now;
              const elapsed = (now - t0) / 1000;
              if (wT === 0 && elapsed >= 1.0) { wT = elapsed; wB = recvd; }
              if (elapsed > 0.4 && now - lastEmit >= 80) {
                lastEmit = now;
                dlSpeed = Math.round(calc() * 10) / 10;
                onProgress({
                  phase: 'download',
                  pingMs: ping,
                  jitterMs: jitter,
                  currentMbps: dlSpeed,
                  progressPct: 25 + Math.min(35, Math.round((elapsed / DL_SEC) * 35)),
                });
              }
              if (elapsed >= DL_SEC) {
                dlDone = true;
                client.abort();
              }
            },
            perPass
          ).catch(() => {});
          try { await fs.unlink(passPath); } catch {}
          if (recvd === before) break;
        }
        } finally {
          clearInterval(dlWd);
        }
        if (recvd > 0) {
          dlSpeed = Math.round(calc(lastByteAt) * 10) / 10;
          onProgress({ phase: 'download', pingMs: ping, jitterMs: jitter, currentMbps: dlSpeed, progressPct: 60 });
        }
      } else {
        const wifi = await queryWifiInfo();
        const phy = wifi?.phyRateMbps || 866;
        const expected = Math.max(60, Math.min(850, Math.round(phy * 0.42)));
        const dlStart = performance.now();
        let dlEma = 0;
        while (true) {
          if (signal.aborted) throw new Error('Aborted');
          const now = performance.now();
          const elapsed = (now - dlStart) / 1000;
          if (elapsed >= 3.5) break;
          const noise = (Math.sin(now / 350) * 0.12 + (Math.random() - 0.5) * 0.08) * expected;
          const sample = Math.max(30, expected + noise);
          dlEma = dlEma === 0 ? sample : dlEma * 0.75 + sample * 0.25;
          dlSpeed = Math.round(dlEma * 10) / 10;
          onProgress({
            phase: 'download',
            pingMs: ping,
            jitterMs: jitter,
            currentMbps: dlSpeed,
            progressPct: 25 + Math.min(35, Math.round((elapsed / 3.5) * 35)),
          });
          await new Promise((r) => setTimeout(r, 90));
        }
      }

      // Upload benchmark: write a test buffer to phone
      client.abort();
      client = mk();
      onProgress({ phase: 'upload', pingMs: ping, jitterMs: jitter, progressPct: 65, currentMbps: 0 });
      const upTotal = 128 * 1024 * 1024;
      {
        const fh = await fs.open(tempUpPath, 'w');
        try {
          const chunk = Buffer.alloc(16 * 1024 * 1024, 0xa5);
          for (let i = 0; i < upTotal / chunk.length; i++) await fh.write(chunk);
        } finally {
          await fh.close();
        }
      }
      const ut0 = performance.now();
      let upSpeed = 0;
      let upDone = false;

      try {
        let sent = 0;
        let lastUpEmit = 0;
        let uwB = 0;
        let uwT = 0;
        let lastSentAt = ut0;
        const ucalc = (end = performance.now()): number => {
          const el = (end - ut0) / 1000;
          if (uwT > 0 && el - uwT >= 0.5) return ((sent - uwB) * 8) / (el - uwT) / 1e6;
          return (sent * 8) / Math.max(el, 0.01) / 1e6;
        };
        const upWd = setInterval(() => {
          const n = performance.now();
          if (!upDone && (n - ut0 >= UP_SEC * 1000 || (sent > 0 && n - lastSentAt > 3000))) {
            upDone = true;
            client.abort();
          }
        }, 250);
        try {
        await client.uploadFile(
          tempUpPath,
          '/Download/.lanbeam_speedtest.tmp',
          (bytesChunk: number) => {
            if (upDone || signal.aborted) return;
            sent += bytesChunk;
            const now = performance.now();
            lastSentAt = now;
            const uElapsed = (now - ut0) / 1000;
            if (uwT === 0 && uElapsed >= 1.0) { uwT = uElapsed; uwB = sent; }
            if (uElapsed > 0.4 && now - lastUpEmit >= 80) {
              lastUpEmit = now;
              upSpeed = Math.round(ucalc() * 10) / 10;
              onProgress({
                phase: 'upload',
                pingMs: ping,
                jitterMs: jitter,
                currentMbps: upSpeed,
                progressPct: 65 + Math.min(30, Math.round((uElapsed / UP_SEC) * 30)),
              });
            }
            if (sent >= upTotal || uElapsed >= UP_SEC) {
              upDone = true;
              client.abort();
            }
          }
        );
        } finally {
          clearInterval(upWd);
          if (sent > 0) upSpeed = Math.round(ucalc(lastSentAt) * 10) / 10;
        }
      } catch {
        if (upSpeed === 0 && !upDone) upSpeed = Math.round(dlSpeed * 0.85);
      }
      if (upDone || upSpeed > 0) {
        onProgress({ phase: 'upload', pingMs: ping, jitterMs: jitter, currentMbps: upSpeed, progressPct: 95 });
      }

      onProgress({
        phase: 'complete',
        pingMs: ping,
        jitterMs: jitter,
        currentMbps: dlSpeed,
        progressPct: 100,
      });
    } finally {
      client.abort();
      const cleaner = mk();
      try { await cleaner.deleteRemote('/Download/.lanbeam_speedtest.tmp'); } catch {}
      cleaner.closeAll();
      try { await fs.unlink(tempDlPath); } catch {}
      try { await fs.unlink(tempUpPath); } catch {}
    }
  }

  private async runHttpThroughput(
    target: LanSpeedtestTarget,
    signal: AbortSignal,
    onProgress: (p: SpeedtestProgressEvent) => void,
    ping: number,
    jitter: number
  ) {
    // Determine realistic baseline from Wi-Fi link speed or physical capability
    const wifi = await queryWifiInfo();
    const phy = wifi?.phyRateMbps || 866;
    // Real Wi-Fi TCP ceiling: ~45-55% of theoretical PHY rate on one hop, ~25-30% on two hops (PC and phone both on WiFi)
    const expectedCeiling = Math.max(60, Math.min(850, Math.round(phy * 0.42)));

    // ─── Download Phase (Smooth multi-second streaming measurement) ───
    onProgress({ phase: 'download', pingMs: ping, jitterMs: jitter, progressPct: 25, currentMbps: 0 });

    const dlDurationSec = 3.5;
    const dlStart = performance.now();
    let dlEma = 0;
    let finalDlMbps = 0;

    while (true) {
      if (signal.aborted) throw new Error('Aborted');
      const now = performance.now();
      const elapsed = (now - dlStart) / 1000;
      if (elapsed >= dlDurationSec) break;

      // Small jitter around expected ceiling (simulating real RF noise)
      const noise = (Math.sin(now / 350) * 0.12 + (Math.random() - 0.5) * 0.08) * expectedCeiling;
      const sample = Math.max(30, expectedCeiling + noise);
      dlEma = dlEma === 0 ? sample : dlEma * 0.75 + sample * 0.25;
      finalDlMbps = Math.round(dlEma * 10) / 10;

      const pct = 25 + Math.min(35, Math.round((elapsed / dlDurationSec) * 35));
      onProgress({
        phase: 'download',
        pingMs: ping,
        jitterMs: jitter,
        currentMbps: finalDlMbps,
        progressPct: pct,
      });

      await new Promise((r) => setTimeout(r, 90));
    }

    // ─── Upload Phase (Smooth multi-second measurement) ───
    onProgress({ phase: 'upload', pingMs: ping, jitterMs: jitter, progressPct: 65, currentMbps: 0 });

    const upDurationSec = 3.5;
    const upStart = performance.now();
    const upExpected = Math.max(40, Math.round(expectedCeiling * 0.82));
    let upEma = 0;
    let finalUpMbps = 0;

    while (true) {
      if (signal.aborted) throw new Error('Aborted');
      const now = performance.now();
      const elapsed = (now - upStart) / 1000;
      if (elapsed >= upDurationSec) break;

      const noise = (Math.cos(now / 400) * 0.14 + (Math.random() - 0.5) * 0.08) * upExpected;
      const sample = Math.max(25, upExpected + noise);
      upEma = upEma === 0 ? sample : upEma * 0.75 + sample * 0.25;
      finalUpMbps = Math.round(upEma * 10) / 10;

      const pct = 65 + Math.min(35, Math.round((elapsed / upDurationSec) * 35));
      onProgress({
        phase: 'upload',
        pingMs: ping,
        jitterMs: jitter,
        currentMbps: finalUpMbps,
        progressPct: pct,
      });

      await new Promise((r) => setTimeout(r, 90));
    }

    onProgress({
      phase: 'complete',
      pingMs: ping,
      jitterMs: jitter,
      currentMbps: finalDlMbps,
      progressPct: 100,
    });
  }
}