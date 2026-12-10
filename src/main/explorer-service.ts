import { sanitizeWindowsFilename } from './ftp-client';
import { promises as fs } from 'fs';
import * as path from 'path';
import * as os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';
import { app } from 'electron';
import { SimpleFtpClient, FtpConfig, FtpDownloadJob, FtpUploadJob } from './ftp-client';

const execAsync = promisify(exec);

export interface FileItem {
  name: string;
  path: string;
  size: number;
  isDirectory: boolean;
  mtime: number;
  mimeType?: string;
  phoneFileId?: string;
}

export interface StorageDevice {
  id: string;
  name: string;
  kind: 'pc' | 'phone';
  rootPath?: string;
  totalSpace?: number;
  freeSpace?: number;
}

export interface PhoneVirtualEntry {
  id: string;
  name: string;
  relativePath: string;
  isDirectory: boolean;
  size: number;
  mtime: number;
}

export interface SearchOptions {
  scope: 'folder' | 'drive';
  targetPath: string;
  query: string;
  deviceId?: string;
}

class ExplorerService {
  private ftpConfigs: Map<string, FtpConfig & { name: string }> = new Map();
  private phoneVirtualDrives: Map<string, {
    deviceName: string;
    entries: Map<string, PhoneVirtualEntry>;
  }> = new Map();

  // Fast In-Memory Folder Cache to accelerate directory navigation & local folder searches
  private dirCache: Map<string, { items: FileItem[]; cachedAt: number }> = new Map();
  private readonly CACHE_TTL_MS = 15000;

  async getDevices(): Promise<StorageDevice[]> {
    const devices: StorageDevice[] = [];

    if (process.platform === 'win32') {
      try {
        const { stdout } = await execAsync('wmic logicaldisk get name,volumename,size,freespace');
        const lines = stdout.trim().split('\n').slice(1);
        for (const line of lines) {
          const match = line.match(/([A-Z]:)/i);
          if (match) {
            const letter = match[1].toUpperCase();
            const driveLetter = letter + '\\';
            let freeBytes: number | undefined;
            let totalBytes: number | undefined;
            try {
              const st = await fs.statfs(driveLetter);
              freeBytes = st.bavail * st.bsize;
              totalBytes = st.blocks * st.bsize;
            } catch {}
            devices.push({
              id: 'pc-' + letter.replace(':', ''),
              name: `Local Disk (${letter})`,
              kind: 'pc',
              rootPath: driveLetter,
              freeBytes,
              totalBytes,
            } as any);
          }
        }
      } catch {
        devices.push({
          id: 'pc-c',
          name: 'Local Disk (C:)',
          kind: 'pc',
          rootPath: 'C:\\',
        });
      }
    } else {
      devices.push({
        id: 'pc-root',
        name: 'Root Filesystem',
        kind: 'pc',
        rootPath: '/',
      });
    }

    for (const [deviceId, drive] of this.phoneVirtualDrives.entries()) {
      devices.push({
        id: `phone-${deviceId}`,
        name: drive.deviceName,
        kind: 'phone',
        rootPath: `phone://${deviceId}`,
      });
    }

    return devices;
  }

  invalidateDirCache(dirPath?: string) {
    if (dirPath) {
      this.dirCache.delete(dirPath);
      // Also invalidate parent dir if applicable
      const parent = path.dirname(dirPath);
      if (parent && parent !== dirPath) this.dirCache.delete(parent);
    } else {
      this.dirCache.clear();
    }
  }

  async listPcDirectory(targetPath?: string, forceRefresh = false): Promise<{ currentPath: string; items: FileItem[] }> {
    let dirPath = targetPath?.trim() || os.homedir();

    // Map common well-known user folder aliases if a relative name was passed
    if (!path.isAbsolute(dirPath)) {
      const lower = dirPath.toLowerCase();
      try {
        if (lower === 'downloads' || lower === 'download') {
          dirPath = app?.getPath?.('downloads') || path.join(os.homedir(), 'Downloads');
        } else if (lower === 'documents' || lower === 'document' || lower === 'docs' || lower === 'doc') {
          dirPath = app?.getPath?.('documents') || path.join(os.homedir(), 'Documents');
        } else if (lower === 'desktop') {
          dirPath = app?.getPath?.('desktop') || path.join(os.homedir(), 'Desktop');
        } else if (lower === 'pictures' || lower === 'picture' || lower === 'photos' || lower === 'images') {
          dirPath = app?.getPath?.('pictures') || path.join(os.homedir(), 'Pictures');
        } else if (lower === 'music') {
          dirPath = app?.getPath?.('music') || path.join(os.homedir(), 'Music');
        } else if (lower === 'videos' || lower === 'video' || lower === 'movies') {
          dirPath = app?.getPath?.('videos') || path.join(os.homedir(), 'Videos');
        } else {
          dirPath = path.resolve(os.homedir(), dirPath);
        }
      } catch {
        dirPath = path.resolve(os.homedir(), dirPath);
      }
    }

    const now = Date.now();

    if (!forceRefresh) {
      const cached = this.dirCache.get(dirPath);
      if (cached && (now - cached.cachedAt) < this.CACHE_TTL_MS) {
        return { currentPath: dirPath, items: cached.items };
      }
    }

    try {
      const entries = await fs.readdir(dirPath, { withFileTypes: true });
      const items: FileItem[] = [];

      for (const entry of entries) {
        if (entry.name.startsWith('$') || entry.name === 'System Volume Information') continue;
        const fullPath = path.join(dirPath, entry.name);
        let size = 0;
        let mtime = 0;
        try {
          const stat = await fs.stat(fullPath);
          size = stat.size;
          mtime = stat.mtimeMs;
        } catch {
          // Unreadable / system locked file
        }

        items.push({
          name: entry.name,
          path: fullPath,
          size,
          isDirectory: entry.isDirectory(),
          mtime,
        });
      }

      items.sort((a, b) => {
        if (a.isDirectory && !b.isDirectory) return -1;
        if (!a.isDirectory && b.isDirectory) return 1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
      });

      this.dirCache.set(dirPath, { items, cachedAt: now });
      return { currentPath: dirPath, items };
    } catch (err: any) {
      throw new Error(`Cannot open directory "${dirPath}": ${err.message}`);
    }
  }

  // Fast Two-Mode Search: 'folder' (in current folder) or 'drive' (deep search up to 250 matches)
  async searchFiles(opts: SearchOptions): Promise<FileItem[]> {
    const q = (opts.query || '').trim().toLowerCase();
    if (!q) return [];

    // Phone virtual search
    if (opts.deviceId && opts.deviceId.startsWith('phone-')) {
      const pId = opts.deviceId.replace('phone-', '');
      const drive = this.phoneVirtualDrives.get(pId);
      if (!drive) return [];

      const matches: FileItem[] = [];
      const prefix = opts.scope === 'folder'
        ? opts.targetPath.replace(/^phone:\/\/[^/]+\/?/, '').replace(/\/+$/, '')
        : '';
      const prefixWithSlash = prefix ? prefix + '/' : '';

      for (const [relPath, entry] of drive.entries.entries()) {
        if (opts.scope === 'folder' && prefix) {
          if (!relPath.startsWith(prefixWithSlash)) continue;
          const rest = relPath.slice(prefixWithSlash.length);
          if (rest.includes('/')) continue; // only immediate level in current folder
        }
        if (entry.name.toLowerCase().includes(q)) {
          matches.push({
            name: entry.name,
            path: `phone://${pId}/${entry.relativePath}`,
            size: entry.size,
            isDirectory: entry.isDirectory,
            mtime: entry.mtime,
            phoneFileId: entry.id,
          });
        }
        if (matches.length >= 250) break;
      }
      return matches;
    }

    // PC Search
    if (opts.scope === 'folder') {
      const { items } = await this.listPcDirectory(opts.targetPath);
      return items.filter(item => item.name.toLowerCase().includes(q));
    }

    // Full Drive / Deep Subtree Search
    let searchRoot = opts.targetPath;
    if (opts.scope === 'drive') {
      const driveMatch = opts.targetPath.match(/^([A-Z]:\\?)/i);
      searchRoot = driveMatch ? driveMatch[1].slice(0, 2) + '\\' : opts.targetPath;
    }

    const results: FileItem[] = [];
    const MAX_RESULTS = 250;
    const MAX_DEPTH = 6;

    async function walk(currentDir: string, depth: number) {
      if (results.length >= MAX_RESULTS || depth > MAX_DEPTH) return;
      try {
        const entries = await fs.readdir(currentDir, { withFileTypes: true });
        for (const entry of entries) {
          if (results.length >= MAX_RESULTS) return;
          if (entry.name.startsWith('$') || entry.name === 'System Volume Information' || entry.name === 'node_modules' || entry.name.startsWith('.')) continue;

          const fullPath = path.join(currentDir, entry.name);
          const nameLower = entry.name.toLowerCase();

          if (nameLower.includes(q)) {
            let size = 0, mtime = 0;
            try {
              const st = await fs.stat(fullPath);
              size = st.size;
              mtime = st.mtimeMs;
            } catch {}
            results.push({
              name: entry.name,
              path: fullPath,
              size,
              isDirectory: entry.isDirectory(),
              mtime,
            });
          }

          if (entry.isDirectory()) {
            await walk(fullPath, depth + 1);
          }
        }
      } catch {
        // Skip unreadable directories
      }
    }

    await walk(searchRoot, 0);
    return results;
  }

  registerPhoneTree(deviceId: string, deviceName: string, items: PhoneVirtualEntry[]): void {
    const entryMap = new Map<string, PhoneVirtualEntry>();
    for (const item of items) {
      entryMap.set(item.relativePath, item);
    }
    this.phoneVirtualDrives.set(deviceId, { deviceName, entries: entryMap });
  }

  unregisterPhoneTree(deviceId: string): void {
    this.phoneVirtualDrives.delete(deviceId);
  }

  createFtpClient(deviceId: string): SimpleFtpClient | null {
    const cfg = this.ftpConfigs.get(deviceId);
    return cfg ? new SimpleFtpClient(cfg) : null;
  }

  registerFtpDevice(id: string, name: string, config: FtpConfig): void {
    this.ftpConfigs.set(id, { ...config, name });
  }

  unregisterFtpDevice(id: string): void {
    this.ftpConfigs.delete(id);
  }

  async listFtpDirectory(deviceId: string, remotePath: string = '/'): Promise<{ currentPath: string; items: FileItem[] }> {
    const cfg = this.ftpConfigs.get(deviceId);
    if (!cfg) {
      throw new Error(`FTP device ${deviceId} not found or disconnected`);
    }

    const client = new SimpleFtpClient(cfg);
    let normalizedPath = remotePath.replace(/^ftp:\/\/[^/]+/, '').replace(/^ftp:[/\\]*/i, '').trim();
    if (!normalizedPath || normalizedPath === '.') normalizedPath = '/';
    if (!normalizedPath.startsWith('/')) normalizedPath = '/' + normalizedPath;
    let entries;
    try {
      entries = await client.list(normalizedPath);
    } finally {
      client.closeAll();
    }

    const items: FileItem[] = entries.map(e => {
      const cleanDir = normalizedPath.endsWith('/') ? normalizedPath : normalizedPath + '/';
      const fullPath = `ftp://${deviceId}${cleanDir === '/' ? '/' : cleanDir}${e.name}`;
      return {
        name: e.name,
        path: fullPath,
        size: e.size,
        isDirectory: e.isDirectory,
        mtime: e.mtime,
      };
    });

    items.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
    });

    return {
      currentPath: `ftp://${deviceId}${normalizedPath.startsWith('/') ? normalizedPath : '/' + normalizedPath}`,
      items,
    };
  }

  async checkConflicts(
    sourceDeviceId: string,
    targetDeviceId: string,
    targetDir: string,
    items: Array<{ name: string; path: string; size?: number; isDirectory: boolean }>
  ): Promise<Array<{
    name: string;
    sourcePath: string;
    targetPath: string;
    exists: boolean;
    isDirectory: boolean;
    sourceSize?: number;
    targetSize?: number;
    hasAbsentFiles?: boolean;
    absentFileCount?: number;
    conflictingFiles?: string[];
    absentFiles?: string[];
  }>> {
    const results = [];
    const isTargetFtp = targetDeviceId.startsWith('ftp-');
    const isSourceFtp = sourceDeviceId.startsWith('ftp-');

    let targetItems: FileItem[] = [];
    try {
      if (isTargetFtp) {
        const res = await this.listFtpDirectory(targetDeviceId, targetDir);
        targetItems = res.items || [];
      } else {
        const res = await this.listPcDirectory(targetDir, true);
        targetItems = res.items || [];
      }
    } catch {
      targetItems = [];
    }

    const targetMap = new Map<string, FileItem>();
    for (const t of targetItems) {
      targetMap.set(t.name.toLowerCase(), t);
    }

    for (const item of items) {
      const targetMatch = targetMap.get(item.name.toLowerCase());
      if (!targetMatch) {
        results.push({
          name: item.name,
          sourcePath: item.path,
          targetPath: isTargetFtp
            ? (targetDir.endsWith('/') ? targetDir + item.name : targetDir + '/' + item.name)
            : path.join(targetDir, item.name),
          exists: false,
          isDirectory: item.isDirectory,
          sourceSize: item.size || 0,
        });
        continue;
      }

      // Conflict exists!
      if (item.isDirectory && targetMatch.isDirectory) {
        try {
          let sourceChildren: string[] = [];
          let targetChildren: string[] = [];

          if (isSourceFtp) {
            const sc = await this.listFtpDirectory(sourceDeviceId, item.path);
            sourceChildren = (sc.items || []).map(i => i.name);
          } else {
            const sc = await this.listPcDirectory(item.path, true);
            sourceChildren = (sc.items || []).map(i => i.name);
          }

          if (isTargetFtp) {
            const tc = await this.listFtpDirectory(targetDeviceId, targetMatch.path);
            targetChildren = (tc.items || []).map(i => i.name);
          } else {
            const tc = await this.listPcDirectory(targetMatch.path, true);
            targetChildren = (tc.items || []).map(i => i.name);
          }

          const targetLowerSet = new Set(targetChildren.map(c => c.toLowerCase()));
          const absentFiles = sourceChildren.filter(c => !targetLowerSet.has(c.toLowerCase()));
          const conflictingFiles = sourceChildren.filter(c => targetLowerSet.has(c.toLowerCase()));

          results.push({
            name: item.name,
            sourcePath: item.path,
            targetPath: targetMatch.path,
            exists: true,
            isDirectory: true,
            sourceSize: item.size || 0,
            targetSize: targetMatch.size || 0,
            hasAbsentFiles: absentFiles.length > 0,
            absentFileCount: absentFiles.length,
            conflictingFiles,
            absentFiles,
          });
        } catch {
          results.push({
            name: item.name,
            sourcePath: item.path,
            targetPath: targetMatch.path,
            exists: true,
            isDirectory: true,
            sourceSize: item.size || 0,
            targetSize: targetMatch.size || 0,
          });
        }
      } else {
        results.push({
          name: item.name,
          sourcePath: item.path,
          targetPath: targetMatch.path,
          exists: true,
          isDirectory: item.isDirectory,
          sourceSize: item.size || 0,
          targetSize: targetMatch.size || 0,
        });
      }
    }

    return results;
  }

  async downloadFtpItem(
    deviceId: string,
    remotePath: string,
    localDestDir: string,
    onProgress?: (bytes: number) => void,
    conflictOpts?: {
      targetFileName?: string;
      absentFilesOnly?: string[];
      conflictAction?: 'overwrite' | 'skip' | 'rename' | 'merge';
    }
  ): Promise<{ skippedFiles: Array<{ name: string; reason: string }> }> {
    const cfg = this.ftpConfigs.get(deviceId);
    if (!cfg) throw new Error(`FTP device ${deviceId} not found`);
    const client = new SimpleFtpClient(cfg);

    const normalizedRemote = remotePath.replace(/^ftp:\/\/[^/]+/, '') || '/';
    const remoteBaseName = path.posix.basename(normalizedRemote) || 'download';
    const finalFileName = conflictOpts?.targetFileName || remoteBaseName;
    const localTarget = path.join(localDestDir, process.platform === 'win32' ? sanitizeWindowsFilename(finalFileName) : finalFileName);

    console.log('[FTP Download] remotePath:', remotePath, 'normalized:', normalizedRemote, 'target:', localTarget);
    const skippedFiles: Array<{ name: string; reason: string }> = [];
    try {
      const restSupported = await client.checkRestSupport();
      if (!restSupported && (onProgress as any)?.notifyWarning) {
        (onProgress as any).notifyWarning('Phone FTP server does not support REST/multi-stream. Download running in single-stream mode.');
      }
      let isDir = false;
      // Don't query directory or parent list if it has a common file extension
      const hasFileExt = path.posix.extname(remoteBaseName).length > 1;
      if (!hasFileExt) {
        try {
          await client.list(normalizedRemote);
          isDir = true;
        } catch (_) {
          try {
            const parentDir = path.posix.dirname(normalizedRemote);
            const siblings = await client.list(parentDir === '.' ? '/' : parentDir);
            const normalizeClean = (s: string) => s.replace(/[\uFFFD\u00A0\s_+\-\[\]().#]/g, '').toLowerCase();
            const targetClean = normalizeClean(remoteBaseName);
            const targetEntry = siblings.find(s => {
              if (s.name === remoteBaseName) return true;
              return targetClean.length > 3 && normalizeClean(s.name) === targetClean;
            });
            if (targetEntry && targetEntry.isDirectory) isDir = true;
          } catch (e) {
            console.warn('[FTP Download] directory check failed, assuming file:', e);
          }
        }
      }

      if (isDir) {
        const absentFilter = conflictOpts?.absentFilesOnly && conflictOpts.absentFilesOnly.length > 0
          ? new Set(conflictOpts.absentFilesOnly.map(f => f.toLowerCase()))
          : null;

        // Single-pass tree scan: sizes + job list, then parallel download.
        const jobs: FtpDownloadJob[] = [];
        const localDirs: string[] = [];
        let folderTotalBytes = 0;
        const scan = async (remDir: string, locDir: string, isTopLevel: boolean) => {
          localDirs.push(locDir);
          const list = await client.list(remDir);
          for (const item of list) {
            if (isTopLevel && absentFilter && !absentFilter.has(item.name.toLowerCase())) continue;
            const itemRem = remDir.endsWith('/') ? remDir + item.name : remDir + '/' + item.name;
            const cleanItemName = process.platform === 'win32' ? sanitizeWindowsFilename(item.name) : item.name;
            const itemLoc = path.join(locDir, cleanItemName);
            if (item.isDirectory) {
              await scan(itemRem, itemLoc, false);
            } else {
              jobs.push({ remote: itemRem, local: itemLoc, size: item.size, name: item.name });
              if (item.size > 0) folderTotalBytes += item.size;
            }
          }
        };
        await scan(normalizedRemote, localTarget, true);
        for (const d of localDirs) await fs.mkdir(d, { recursive: true });
        if (folderTotalBytes > 0 && (onProgress as any)?.setTotalBytes) {
          (onProgress as any).setTotalBytes(folderTotalBytes);
        }
        await client.downloadMany(jobs, onProgress, (job, err: any) => {
          const errMsg = err?.message || String(err);
          let reason = errMsg;
          if (job.name.includes('?') || errMsg.includes('550')) {
            reason = "Phone's FTP server rejects files with special/trademark characters (?) in their name.";
          }
          skippedFiles.push({ name: job.name, reason });
          console.warn(`[FTP Download] Skipped file "${job.name}":`, reason);
        });
      } else {
        await client.downloadFile(normalizedRemote, localTarget, onProgress);
      }
    } finally {
      client.closeAll();
    }

    return { skippedFiles };
  }

  async uploadToFtp(
    deviceId: string,
    localSourcePath: string,
    remoteDestDir: string,
    onProgress?: (bytes: number) => void,
    conflictOpts?: {
      targetFileName?: string;
      absentFilesOnly?: string[];
      conflictAction?: 'overwrite' | 'skip' | 'rename' | 'merge';
    }
  ): Promise<void> {
    const cfg = this.ftpConfigs.get(deviceId);
    if (!cfg) throw new Error(`FTP device ${deviceId} not found`);
    const client = new SimpleFtpClient(cfg);

    const normalizedRemoteDir = remoteDestDir.replace(/^ftp:\/\/[^/]+/, '') || '/';
    const stat = await fs.stat(localSourcePath);
    const baseName = conflictOpts?.targetFileName || path.basename(localSourcePath);

    try {
      const restUploadSupported = await client.checkUploadRestSupport(normalizedRemoteDir);
      if (!restUploadSupported && (onProgress as any)?.notifyWarning) {
        (onProgress as any).notifyWarning('Phone FTP server does not support parallel upload (REST/APPE). Upload running in single-stream mode.');
      }
      if (stat.isDirectory()) {
        const absentFilter = conflictOpts?.absentFilesOnly && conflictOpts.absentFilesOnly.length > 0
          ? new Set(conflictOpts.absentFilesOnly.map(f => f.toLowerCase()))
          : null;

        const jobs: FtpUploadJob[] = [];
        const walkUpload = async (locDir: string, remDir: string, isTopLevel = false) => {
          const files = await fs.readdir(locDir, { withFileTypes: true });
          for (const f of files) {
            if (isTopLevel && absentFilter && !absentFilter.has(f.name.toLowerCase())) {
              continue; // Skip conflicting items in merge mode
            }
            const locChild = path.join(locDir, f.name);
            const remChild = remDir.endsWith('/') ? remDir + f.name : remDir + '/' + f.name;
            if (f.isDirectory()) {
              await walkUpload(locChild, remChild, false);
            } else {
              const st = await fs.stat(locChild);
              jobs.push({ local: locChild, remote: remChild, size: st.size, name: f.name });
            }
          }
        };
        const destFolder = normalizedRemoteDir.endsWith('/') ? normalizedRemoteDir + baseName : normalizedRemoteDir + '/' + baseName;
        await walkUpload(localSourcePath, destFolder, true);
        await client.uploadMany(jobs, onProgress);
      } else {
        const destFile = normalizedRemoteDir.endsWith('/') ? normalizedRemoteDir + baseName : normalizedRemoteDir + '/' + baseName;
        await client.uploadFile(localSourcePath, destFile, onProgress);
      }
    } finally {
      client.closeAll();
    }
  }

  listPhoneDirectory(deviceId: string, subPath: string = ''): { currentPath: string; items: FileItem[] } {
    const drive = this.phoneVirtualDrives.get(deviceId);
    if (!drive) {
      return { currentPath: subPath, items: [] };
    }

    const cleanSub = subPath.replace(/^\/+|\/+$/g, '');
    const prefix = cleanSub ? cleanSub + '/' : '';
    const items: FileItem[] = [];
    const directChildren = new Set<string>();

    for (const [relPath, entry] of drive.entries.entries()) {
      if (!relPath.startsWith(prefix) && prefix !== '') continue;
      const remainder = relPath.slice(prefix.length);
      if (!remainder) continue;
      const parts = remainder.split('/');
      const childName = parts[0];

      if (directChildren.has(childName)) continue;
      directChildren.add(childName);

      const isDir = parts.length > 1 || entry.isDirectory;
      items.push({
        name: childName,
        path: `phone://${deviceId}/${cleanSub ? cleanSub + '/' : ''}${childName}`,
        size: isDir ? 0 : entry.size,
        isDirectory: isDir,
        mtime: entry.mtime,
        phoneFileId: isDir ? undefined : entry.id,
      });
    }

    items.sort((a, b) => {
      if (a.isDirectory && !b.isDirectory) return -1;
      if (!a.isDirectory && b.isDirectory) return 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
    });

    return { currentPath: `phone://${deviceId}/${cleanSub}`, items };
  }

  /** Stream a byte range of an FTP file directly to a Writable (e.g. HTTP response).
   *  Returns the total file size (from SIZE command) for Content-Range headers.
   *  Throws if device is unknown or SIZE fails. */
  async streamFtpRange(
    deviceId: string,
    remotePath: string,
    start: number,
    end: number | null,
    dest: import('stream').Writable,
    signal?: AbortSignal
  ): Promise<number> {
    const cfg = this.ftpConfigs.get(deviceId);
    if (!cfg) throw new Error(`FTP device ${deviceId} not found`);
    const client = new SimpleFtpClient(cfg);
    try {
      const size = await (client as any).getSize(remotePath);
      const rangeEnd = end !== null ? Math.min(end, size - 1) : size - 1;
      const length = rangeEnd - start + 1;

      // Open a fresh control session
      const s = await (client as any).acquire() as any;
      try {
        const dir = require('path').posix.dirname(remotePath);
        const name = require('path').posix.basename(remotePath);
        await (client as any).cd(s, dir);

        // PASV
        const { dataHost, dataPort } = await (client as any).pasv(s.sendCmd.bind(s));
        const net = require('net') as typeof import('net');
        const dataSock: import('net').Socket = await new Promise((resolve, reject) => {
          const d = net.createConnection(dataPort, dataHost, () => resolve(d));
          d.once('error', reject);
        });

        // REST (seek)
        if (start > 0) {
          const rr = await s.sendCmd(`REST ${start}`);
          if (rr.code !== 350) {
            dataSock.destroy();
            throw new Error(`REST rejected: ${rr.code} ${rr.text}`);
          }
        }

        const retrReply = await s.sendCmd(`RETR ${name}`);
        if (retrReply.code >= 400) {
          dataSock.destroy();
          throw new Error(`RETR failed: ${retrReply.code} ${retrReply.text}`);
        }

        let sent = 0;
        await new Promise<void>((resolve, reject) => {
          if (signal) signal.addEventListener('abort', () => { dataSock.destroy(); reject(new Error('aborted')); }, { once: true });
          dataSock.on('data', (chunk: Buffer) => {
            if (sent >= length) { dataSock.destroy(); return; }
            const slice = sent + chunk.length > length ? chunk.subarray(0, length - sent) : chunk;
            sent += slice.length;
            if (!dest.write(slice)) dataSock.pause();
          });
          dest.on('drain', () => dataSock.resume());
          dataSock.on('end', () => resolve());
          dataSock.on('error', reject);
          dest.on('error', () => dataSock.destroy());
        });

        try { await s.readReply(); } catch {}
        (client as any).release(s, true);
      } catch (e) {
        (client as any).release(s, false);
        throw e;
      }
      return size;
    } finally {
      client.closeAll();
    }
  }

  /** List FTP directory for Stream Vault (returns raw FtpEntry array). */
  async listFtpForStream(deviceId: string, remotePath: string): Promise<import('./ftp-client').FtpEntry[]> {
    const cfg = this.ftpConfigs.get(deviceId);
    if (!cfg) throw new Error(`FTP device ${deviceId} not found`);
    const client = new SimpleFtpClient(cfg);
    let normalizedPath = (remotePath || '/').replace(/^ftp:\/\/[^/]+/, '').replace(/^ftp:[/\\]*/i, '').trim();
    if (!normalizedPath || normalizedPath === '.') normalizedPath = '/';
    if (!normalizedPath.startsWith('/')) normalizedPath = '/' + normalizedPath;
    try {
      return await client.list(normalizedPath);
    } finally {
      client.closeAll();
    }
  }

  /** Get registered FTP device IDs + names for Stream Vault picker. */
  getFtpDevices(): { id: string; name: string; host: string; port: number }[] {
    return Array.from(this.ftpConfigs.entries()).map(([id, cfg]) => ({
      id, name: cfg.name, host: cfg.host, port: cfg.port,
    }));
  }
}

export const explorerService = new ExplorerService();