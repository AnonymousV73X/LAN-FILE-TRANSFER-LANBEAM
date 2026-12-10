/**
 * LANBeam — preload bridge.
 *
 * Exposes a minimal, typed `window.lanbeam` API to the renderer via
 * contextBridge. The renderer never touches Node directly — every IPC
 * call goes through here so the security boundary stays clean.
 */
import { contextBridge, ipcRenderer } from 'electron';

const api = {
  state: {
    get: () => ipcRenderer.invoke('state:get'),
  },
  settings: {
    update: (patch: any) => ipcRenderer.invoke('settings:update', patch),
    onUpdated: (cb: (s: any) => void) => {
      const sub = (_e: any, s: any) => cb(s);
      ipcRenderer.on('settings:updated', sub);
      return () => ipcRenderer.removeListener('settings:updated', sub);
    },
  },
  pairing: {
    refreshQr: () => ipcRenderer.invoke('pairing:refresh-qr'),
    onQr: (cb: (data: { url: string; png: string; token: string }) => void) => {
      const sub = (_e: any, data: any) => cb(data);
      ipcRenderer.on('pairing:qr', sub);
      return () => ipcRenderer.removeListener('pairing:qr', sub);
    },
  },
  devices: {
    remove: (deviceId: string) => ipcRenderer.invoke('devices:remove', deviceId),
    clearOffline: () => ipcRenderer.invoke('devices:clear-offline'),
    onUpdated: (cb: (devices: any[]) => void) => {
      const sub = (_e: any, d: any[]) => cb(d);
      ipcRenderer.on('devices:updated', sub);
      return () => ipcRenderer.removeListener('devices:updated', sub);
    },
  },
  peers: {
    onUpdated: (cb: (peers: any[]) => void) => {
      const sub = (_e: any, p: any[]) => cb(p);
      ipcRenderer.on('peers:updated', sub);
      return () => ipcRenderer.removeListener('peers:updated', sub);
    },
  },
  transfer: {
    send: (opts: { filePath: string; fileName: string; peerHost: string; peerPort: number; transport: 'quic' | 'http'; peerName?: string; targetDeviceId?: string }) =>
      ipcRenderer.invoke('transfer:send', opts),
    // Answer the desktop's Accept / Decline card for held inbound transfers.
    respond: (requestId: string, accepted: boolean) => ipcRenderer.invoke('transfer:respond', requestId, accepted),
    cancel: (transferId: string) => ipcRenderer.invoke('transfer:cancel', transferId),
    pickFiles: () => ipcRenderer.invoke('transfer:pick-files'),
    pickDownloadDir: () => ipcRenderer.invoke('transfer:pick-download-dir'),
    resetDownloadDir: () => ipcRenderer.invoke('transfer:reset-download-dir'),
    defaultDownloadDir: () => ipcRenderer.invoke('transfer:default-download-dir'),
    onEvent: (cb: (ev: any) => void) => {
      const sub = (_e: any, ev: any) => cb(ev);
      ipcRenderer.on('transfer:event', sub);
      return () => ipcRenderer.removeListener('transfer:event', sub);
    },
    onWarning: (cb: (warn: { transferId: string; message: string }) => void) => {
      const sub = (_e: any, w: any) => cb(w);
      ipcRenderer.on('transfer:warning', sub);
      return () => ipcRenderer.removeListener('transfer:warning', sub);
    },
  },
  share: {
    getPending: () => ipcRenderer.invoke('share:get-pending'),
    clear: (paths?: string[]) => ipcRenderer.invoke('share:clear', paths),
    onPending: (cb: (files: { path: string; name: string; size: number }[]) => void) => {
      const sub = (_e: any, f: any) => cb(f);
      ipcRenderer.on('share:pending', sub);
      return () => ipcRenderer.removeListener('share:pending', sub);
    },
  },
  network: {
    onChanged: (cb: (d: { ipUrl: string; httpUrl: string; noNetwork?: boolean }) => void) => {
      const sub = (_e: any, d: any) => cb(d);
      ipcRenderer.on('network:changed', sub);
      return () => ipcRenderer.removeListener('network:changed', sub);
    },
  },
  wifi: {
    query: () => ipcRenderer.invoke('wifi:query'),
  },
  benchmark: {
    run: () => ipcRenderer.invoke('benchmark:run'),
    onResults: (cb: (results: any[]) => void) => {
      const sub = (_e: any, r: any[]) => cb(r);
      ipcRenderer.on('benchmark:results', sub);
      return () => ipcRenderer.removeListener('benchmark:results', sub);
    },
  },
  history: {
    showInFolder: (filePathOrName: string) => ipcRenderer.invoke('history:show-in-folder', filePathOrName),
    openFile: (filePathOrName: string) => ipcRenderer.invoke('history:open-file', filePathOrName),
  },
  explorer: {
    getDevices: () => ipcRenderer.invoke('explorer:get-devices'),
    listDirectory: (opts?: { deviceId?: string; path?: string }) => ipcRenderer.invoke('explorer:list-dir', opts),
    openItem: (targetPath: string) => ipcRenderer.invoke('explorer:open-item', targetPath),
    renameItem: (opts: { targetPath: string; newName: string }) => ipcRenderer.invoke('explorer:rename', opts),
    deleteItem: (targetPath: string) => ipcRenderer.invoke('explorer:delete', targetPath),
    moveItems: (opts: { sourcePaths: string[]; destDir: string }) => ipcRenderer.invoke('explorer:move', opts),
    createFolder: (opts: { parentPath: string; folderName: string }) => ipcRenderer.invoke('explorer:mkdir', opts),
    search: (opts: { scope: 'folder' | 'drive'; targetPath: string; query: string; deviceId?: string }) => ipcRenderer.invoke('explorer:search', opts),
    addFtpDevice: (config: { host: string; port?: number; user?: string; password?: string; name?: string }) => ipcRenderer.invoke('explorer:add-ftp', config),
    removeFtpDevice: (id: string) => ipcRenderer.invoke('explorer:remove-ftp', id),
    scanFtp: () => ipcRenderer.invoke('explorer:scan-ftp'),
    checkConflicts: (opts: {
      sourceDeviceId: string;
      targetDeviceId: string;
      targetDir: string;
      items: Array<{ name: string; path: string; size?: number; isDirectory: boolean }>;
    }) => ipcRenderer.invoke('explorer:check-conflicts', opts),
    transfer: (opts: {
      sourcePath: string;
      targetDir: string;
      sourceDeviceId: string;
      targetDeviceId: string;
      totalBytes?: number;
      conflictAction?: 'overwrite' | 'skip' | 'rename' | 'merge';
      targetFileName?: string;
      absentFilesOnly?: string[];
      deleteSource?: boolean;
    }) => ipcRenderer.invoke('explorer:transfer', opts),
    onDevicesUpdated: (cb: (devices: any[]) => void) => {
      const sub = (_e: any, d: any[]) => cb(d);
      ipcRenderer.on('explorer:devices-updated', sub);
      return () => ipcRenderer.removeListener('explorer:devices-updated', sub);
    },
  },
  app: {
    minimize: () => ipcRenderer.invoke('app:minimize'),
    close: () => ipcRenderer.invoke('app:close'),
    toggleMaximize: () => ipcRenderer.invoke('app:toggle-maximize'),
    // Prevent display sleep/dim while the enlarged QR lightbox is open.
    setPowerSave: (on: boolean) => ipcRenderer.invoke('app:power-save', on),
    startDrag: (filePaths: string | string[]) => ipcRenderer.send('app:start-drag', filePaths),
    prefetchDrag: (remotePath: string): Promise<string | null> => ipcRenderer.invoke('app:prefetch-drag', remotePath),
    openExternal: (url: string) => ipcRenderer.invoke('app:open-external', url),
  },
  ftpStream: {
    getUrl: (opts: { deviceId: string; remotePath: string }) => ipcRenderer.invoke('ftp-stream:get-url', opts),
    play: (opts: { deviceId: string; remotePath: string; name?: string }) => ipcRenderer.invoke('ftp-stream:play', opts),
    stop: () => ipcRenderer.invoke('ftp-stream:stop'),
    onState: (cb: (s: { playing: boolean; name?: string; error?: string }) => void) => {
      const sub = (_e: any, s: any) => cb(s);
      ipcRenderer.on('ftp-stream:state', sub);
      return () => ipcRenderer.removeListener('ftp-stream:state', sub);
    },
    getDevices: () => ipcRenderer.invoke('ftp-stream:get-devices'),
    list: (opts: { deviceId: string; path?: string }) => ipcRenderer.invoke('ftp-stream:list', opts),
  },
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    onAvailable: (cb: (info: { version: string; releaseNotes: string; releaseName: string }) => void) => {
      const sub = (_e: any, info: any) => cb(info);
      ipcRenderer.on('update:available', sub);
      return () => ipcRenderer.removeListener('update:available', sub);
    },
    onProgress: (cb: (p: { percent: number; transferred: number; total: number; bytesPerSecond: number }) => void) => {
      const sub = (_e: any, p: any) => cb(p);
      ipcRenderer.on('update:download-progress', sub);
      return () => ipcRenderer.removeListener('update:download-progress', sub);
    },
    onDownloaded: (cb: () => void) => {
      const sub = () => cb();
      ipcRenderer.on('update:downloaded', sub);
      return () => ipcRenderer.removeListener('update:downloaded', sub);
    },
    onError: (cb: (e: { message: string }) => void) => {
      const sub = (_e: any, e: any) => cb(e);
      ipcRenderer.on('update:error', sub);
      return () => ipcRenderer.removeListener('update:error', sub);
    },
  },
  cloud: {
    listProfiles: () => ipcRenderer.invoke('cloud:list-profiles'),
    saveProfile: (p: any) => ipcRenderer.invoke('cloud:save-profile', p),
    deleteProfile: (id: string) => ipcRenderer.invoke('cloud:delete-profile', id),
    listRemoteFiles: (opts: { profileId: string; remote: string; subPath?: string }) =>
      ipcRenderer.invoke('cloud:list-remote-files', opts),
    startTransfer: (opts: {
      profileId: string;
      sourceRemote: string;
      sourceSubPath: string;
      destRemote: string;
      destSubPath: string;
      selectedItems?: string[];
    }) => ipcRenderer.invoke('cloud:start-transfer', opts),
    cancelTransfer: (jobId: string) => ipcRenderer.invoke('cloud:cancel-transfer', jobId),
    pickLocalDir: () => ipcRenderer.invoke('cloud:pick-local-dir'),
    getAppPath: (name: string) => ipcRenderer.invoke('cloud:get-app-path', name),
    onTransferProgress: (cb: (status: any) => void) => {
      const sub = (_e: any, status: any) => cb(status);
      ipcRenderer.on('cloud:transfer-progress', sub);
      return () => ipcRenderer.removeListener('cloud:transfer-progress', sub);
    },
  },
  eco: {
    get: () => ipcRenderer.invoke('eco:get'),
    add: (text: string) => ipcRenderer.invoke('eco:add', text),
    update: (id: string, patch: { text?: string; pinned?: boolean }) => ipcRenderer.invoke('eco:update', id, patch),
    remove: (id: string) => ipcRenderer.invoke('eco:remove', id),
    copy: (text: string) => ipcRenderer.invoke('eco:copy', text),
    readClipboard: () => ipcRenderer.invoke('eco:read-clipboard'),
    readClipboardRich: () => ipcRenderer.invoke('eco:read-clipboard-rich'),
    trash: () => ipcRenderer.invoke('eco:trash'),
    restore: (id: string) => ipcRenderer.invoke('eco:restore', id),
    purge: (id: string) => ipcRenderer.invoke('eco:purge', id),
    takeRecovered: () => ipcRenderer.invoke('eco:take-recovered'),
    backupNow: () => ipcRenderer.invoke('eco:backup-now'),
    export: (pass: string) => ipcRenderer.invoke('eco:export', pass),
    import: (pass: string) => ipcRenderer.invoke('eco:import', pass),
    mirrorStatus: () => ipcRenderer.invoke('eco:mirror-status'),
    mirrorPick: () => ipcRenderer.invoke('eco:mirror-pick'),
    mirrorSet: (dir: string, pass?: string) => ipcRenderer.invoke('eco:mirror-set', dir, pass),
    lockStatus: () => ipcRenderer.invoke('eco:lock-status'),
    unlock: (pass: string) => ipcRenderer.invoke('eco:lock-unlock', pass),
    lock: () => ipcRenderer.invoke('eco:lock-now'),
    lockEnable: (type: string, secret: string) => ipcRenderer.invoke('eco:lock-enable', type, secret),
    lockAdd: (type: string, secret: string, proof: string) => ipcRenderer.invoke('eco:lock-add', type, secret, proof),
    lockRemove: (type: string, proof: string) => ipcRenderer.invoke('eco:lock-remove', type, proof),
    lockChange: (type: string, oldSecret: string, next: string) => ipcRenderer.invoke('eco:lock-change', type, oldSecret, next),
    phoneDevices: () => ipcRenderer.invoke('eco:phone-devices'),
    phoneEnroll: (deviceId: string, proof: string) => ipcRenderer.invoke('eco:phone-enroll', deviceId, proof),
    phoneCancel: () => ipcRenderer.invoke('eco:phone-cancel'),
    phoneRequest: () => ipcRenderer.invoke('eco:phone-request'),
    lockAuto: (min: number) => ipcRenderer.invoke('eco:lock-auto', min),
    onChanged: (cb: (snap: any) => void) => {
      const sub = (_e: any, s: any) => cb(s);
      ipcRenderer.on('eco:changed', sub);
      return () => ipcRenderer.removeListener('eco:changed', sub);
    },
  },
  speedtest: {
    run: () => ipcRenderer.invoke('speedtest:run'),
    getTargets: () => ipcRenderer.invoke('speedtest:get-targets'),
    startLan: (targetId: string) => ipcRenderer.invoke('speedtest:start-lan', targetId),
    stop: () => ipcRenderer.invoke('speedtest:stop'),
    onProgress: (cb: (data: any) => void) => {
      const sub = (_e: any, data: any) => cb(data);
      ipcRenderer.on('speedtest:progress', sub);
      return () => ipcRenderer.removeListener('speedtest:progress', sub);
    },
  },
};

try {
  contextBridge.exposeInMainWorld('lanbeam', api);
} catch (err) {
  console.error('preload bridge failed:', err);
}