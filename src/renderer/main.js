const explorerState = {
  devices: [],
  currentDeviceId:
    localStorage.getItem("lanbeam:explorer:currentDeviceId") || null,
  currentPath: "",
  items: [],
  historyStack: [],
  searchScope: "folder",
  searchDebounceTimer: null,
  selectedPaths: new Set(),
  devicePaths: (() => {
    try {
      return JSON.parse(
        localStorage.getItem("lanbeam:explorer:devicePaths") || "{}",
      );
    } catch {
      return {};
    }
  })(),
  learnedRoots: (() => {
    try {
      return JSON.parse(
        localStorage.getItem("lanbeam:explorer:learnedRoots") || "{}",
      );
    } catch {
      return {};
    }
  })(),
  isSplitView: localStorage.getItem("lanbeam:explorer:isSplitView") === "true",
  splitLeft: {
    deviceId:
      localStorage.getItem("lanbeam:explorer:splitLeft:deviceId") || null,
    currentPath: localStorage.getItem("lanbeam:explorer:splitLeft:path") || "",
    items: [],
    historyStack: [],
    selectedPaths: new Set(),
    searchQuery: "",
  },
  splitRight: {
    deviceId:
      localStorage.getItem("lanbeam:explorer:splitRight:deviceId") || null,
    currentPath: localStorage.getItem("lanbeam:explorer:splitRight:path") || "",
    items: [],
    historyStack: [],
    selectedPaths: new Set(),
    searchQuery: "",
  },
};

function saveExplorerPersistence() {
  try {
    if (explorerState.currentDeviceId) {
      localStorage.setItem(
        "lanbeam:explorer:currentDeviceId",
        explorerState.currentDeviceId,
      );
    }
    localStorage.setItem(
      "lanbeam:explorer:devicePaths",
      JSON.stringify(explorerState.devicePaths),
    );
    localStorage.setItem(
      "lanbeam:explorer:learnedRoots",
      JSON.stringify(explorerState.learnedRoots),
    );
    localStorage.setItem(
      "lanbeam:explorer:isSplitView",
      explorerState.isSplitView ? "true" : "false",
    );
    if (explorerState.splitLeft.deviceId) {
      localStorage.setItem(
        "lanbeam:explorer:splitLeft:deviceId",
        explorerState.splitLeft.deviceId,
      );
      localStorage.setItem(
        "lanbeam:explorer:splitLeft:path",
        explorerState.splitLeft.currentPath || "",
      );
    }
    if (explorerState.splitRight.deviceId) {
      localStorage.setItem(
        "lanbeam:explorer:splitRight:deviceId",
        explorerState.splitRight.deviceId,
      );
      localStorage.setItem(
        "lanbeam:explorer:splitRight:path",
        explorerState.splitRight.currentPath || "",
      );
    }
  } catch {}
}

function recordLearnedRoute(deviceId, path) {
  if (!deviceId || !path || path === "/" || path === "\\" || path.length < 3)
    return;
  try {
    if (!explorerState.learnedRoots) explorerState.learnedRoots = {};
    if (!explorerState.learnedRoots[deviceId])
      explorerState.learnedRoots[deviceId] = {};
    const count = (explorerState.learnedRoots[deviceId][path] || 0) + 1;
    explorerState.learnedRoots[deviceId][path] = count;
    saveExplorerPersistence();
    renderExplorerQuickAccessBar();
  } catch {}
}

const QS = (d) =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px">${d}</svg>`;
const QUICK_ICONS = {
  folder: QS(
    '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  ),
  download: QS(
    '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  ),
  doc: QS(
    '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/>',
  ),
  camera: QS(
    '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  ),
  image: QS(
    '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  ),
  music: QS(
    '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  ),
  star: QS(
    '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  ),
};

function getExplorerQuickShortcuts(devId) {
  const isFtp = devId && devId.startsWith("ftp-");
  const defaultDir = state.settings?.downloadDir || "";
  const shortcuts = [];

  if (!isFtp) {
    if (defaultDir) {
      shortcuts.push({
        name: "LANBeam",
        path: defaultDir,
        icon: QUICK_ICONS.folder,
      });
    }
    shortcuts.push({
      name: "Downloads",
      path: "Downloads",
      icon: QUICK_ICONS.download,
    });
    shortcuts.push({
      name: "Documents",
      path: "Documents",
      icon: QUICK_ICONS.doc,
    });
  } else {
    shortcuts.push({
      name: "DCIM",
      path: "/DCIM/Camera",
      icon: QUICK_ICONS.camera,
    });
    shortcuts.push({
      name: "Download",
      path: "/Download",
      icon: QUICK_ICONS.download,
    });
    shortcuts.push({
      name: "Pictures",
      path: "/Pictures",
      icon: QUICK_ICONS.image,
    });
    shortcuts.push({ name: "Music", path: "/Music", icon: QUICK_ICONS.music });
  }

  // Add top learned routes from history for this device
  const learnedMap = explorerState.learnedRoots?.[devId] || {};
  const learnedSorted = Object.entries(learnedMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([p]) => {
      const parts = p.split(/[\\/]/).filter(Boolean);
      const name = parts[parts.length - 1] || p;
      return { name, path: p, icon: QUICK_ICONS.star };
    });

  for (const lr of learnedSorted) {
    if (!shortcuts.some((s) => s.path === lr.path)) {
      shortcuts.push(lr);
    }
  }
  return shortcuts;
}

function renderExplorerQuickAccessBar() {
  const bar = document.getElementById("explorer-quick-bar");
  if (!bar) return;
  const devId = explorerState.currentDeviceId;
  const shortcuts = getExplorerQuickShortcuts(devId);

  bar.innerHTML = "";
  const label = document.createElement("span");
  label.className = "explorer-quick-label";
  label.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> Quick:`;
  bar.appendChild(label);

  shortcuts.forEach((sc) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "explorer-quick-chip";
    chip.innerHTML = `<span>${sc.icon}</span> <span>${escapeHtml(sc.name)}</span>`;
    chip.addEventListener("click", () => {
      loadExplorerDirectory(devId, sc.path);
    });
    bar.appendChild(chip);
  });
}

function renderSplitPaneQuickAccessBar(side) {
  const bar = document.getElementById(`explorer-${side}-quick-bar`);
  if (!bar) return;
  const paneState =
    side === "left" ? explorerState.splitLeft : explorerState.splitRight;
  const devId = paneState.deviceId;
  if (!devId) {
    bar.innerHTML = "";
    return;
  }
  const shortcuts = getExplorerQuickShortcuts(devId);

  bar.innerHTML = "";
  shortcuts.forEach((sc) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "explorer-split-quick-chip";
    chip.innerHTML = `<span>${sc.icon}</span> <span>${escapeHtml(sc.name)}</span>`;
    chip.addEventListener("click", () => {
      paneState.historyStack.push(paneState.currentPath);
      loadSplitPaneDirectory(side, devId, sc.path);
    });
    bar.appendChild(chip);
  });
}
function initCustomDropdown(id, onChange) {
  const root = document.getElementById(id);
  if (!root) return;
  const trigger = root.querySelector(".dropdown-trigger");
  const selectedLabel = root.querySelector(".dropdown-selected");
  const items = root.querySelectorAll(".dropdown-item");

  trigger?.addEventListener("click", (e) => {
    e.stopPropagation();
    // Close other dropdowns
    document.querySelectorAll(".custom-dropdown.open").forEach((d) => {
      if (d !== root) d.classList.remove("open");
    });
    root.classList.toggle("open");
  });

  items.forEach((item) => {
    item.addEventListener("click", (e) => {
      e.stopPropagation();
      const val = item.dataset.value;
      root.dataset.value = val;
      if (selectedLabel) selectedLabel.textContent = item.textContent;
      items.forEach((it) => it.classList.toggle("selected", it === item));
      root.classList.remove("open");
      onChange?.(val);
    });
  });
}

function setCustomDropdown(id, val) {
  const root = document.getElementById(id);
  if (!root) return;
  const selectedLabel = root.querySelector(".dropdown-selected");
  const items = root.querySelectorAll(".dropdown-item");
  items.forEach((item) => {
    if (item.dataset.value === val) {
      root.dataset.value = val;
      if (selectedLabel) selectedLabel.textContent = item.textContent.trim();
      items.forEach((it) => it.classList.toggle("selected", it === item));
    }
  });
}

document.addEventListener("click", () => {
  document
    .querySelectorAll(".custom-dropdown.open")
    .forEach((d) => d.classList.remove("open"));
});
function updateHistoryNav(show) {
  let isEnabled;
  if (typeof show === "boolean") {
    isEnabled = show;
    try {
      localStorage.setItem("lanbeam:showHistory", show ? "true" : "false");
    } catch (_) {}
  } else if (
    state.settings &&
    typeof state.settings.showHistory === "boolean"
  ) {
    isEnabled = state.settings.showHistory;
  } else {
    try {
      isEnabled = localStorage.getItem("lanbeam:showHistory") === "true";
    } catch (_) {
      isEnabled = false;
    }
  }

  const btn = document.getElementById("nav-history-btn");
  if (btn) btn.style.display = isEnabled ? "flex" : "none";
  // Pill resizes when History toggles; force the glass layer to repaint so a
  // stale backdrop rect doesn't linger.
  const sb = document.querySelector(".sidebar");
  if (sb) {
    requestAnimationFrame(() => {
      sb.style.display = "none";
      void sb.offsetHeight;
      sb.style.display = "";
    });
  }
  if (!isEnabled && state.view === "history") {
    renderView("home");
  }
}

/* ==========================================================================
   LANBeam desktop renderer logic.
   - Single-page view swap (Home / Devices / History / Settings) into #content.
   - Theme swatch picker updates --accent-color live across the whole app.
   - Wire-up, device list, transfer events, sparkline, benchmark.
   ========================================================================== */

const $ = (sel) => document.querySelector(sel);

// ---------------------------------------------------------------------------
// In-app modal alert — replaces native window.alert() so notices blend with
// the LANBeam AMOLED+cyan theme. Single-action (OK). Auto-focused, ESC to
// dismiss, Enter to confirm. Lazily created on first use.
// ---------------------------------------------------------------------------
const MODAL_ICONS = {
  info: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  error:
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
  warn: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
};

let _modalOverlay = null;
let _modalResolve = null;

function _ensureModal() {
  if (_modalOverlay && document.body.contains(_modalOverlay))
    return _modalOverlay;
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.innerHTML = `
    <div class="modal-card">
      <div class="modal-top">
        <div class="modal-icon"></div>
        <div class="modal-text">
          <div class="modal-title"></div>
          <div class="modal-message"></div>
        </div>
      </div>
      <div class="modal-actions">
        <button class="modal-btn modal-btn-primary" data-modal-action="ok">OK</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  _modalOverlay = overlay;

  const okBtn = overlay.querySelector('[data-modal-action="ok"]');
  const dismiss = (result) => {
    if (!_modalOverlay) return;
    _modalOverlay.classList.remove("open");
    const r = _modalResolve;
    _modalResolve = null;
    // Restore focus to previously-focused element handled by caller.
    if (r) r(result);
  };
  okBtn?.addEventListener("click", () => dismiss(true));
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) dismiss(false); // click on backdrop = cancel
  });
  // Keyboard: Enter = OK, Esc = cancel.
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      dismiss(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      dismiss(false);
    }
  });
  return overlay;
}

/**
 * Show a themed modal alert.
 * @param {object} opts
 * @param {string} opts.title - Headline (short).
 * @param {string} opts.message - Body text.
 * @param {'info'|'error'|'warn'} [opts.kind='info'] - Icon + accent.
 * @param {string} [opts.confirmText='OK'] - Label for the action button.
 * @returns {Promise<boolean>} Resolves true on confirm, false on dismiss.
 */
function showModalAlert({
  title,
  message,
  kind = "info",
  confirmText = "OK",
} = {}) {
  const overlay = _ensureModal();
  const iconEl = overlay.querySelector(".modal-icon");
  if (iconEl) {
    iconEl.className = "modal-icon" + (kind === "error" ? " error" : "");
    iconEl.innerHTML = MODAL_ICONS[kind] || MODAL_ICONS.info;
  }
  overlay.querySelector(".modal-title").textContent = title || "";
  overlay.querySelector(".modal-message").textContent = message || "";
  const okBtn = overlay.querySelector('[data-modal-action="ok"]');
  if (okBtn) okBtn.textContent = confirmText;
  // Remember currently focused element so we can restore focus on dismiss.
  const previouslyFocused = document.activeElement;
  overlay.classList.add("open");
  // Focus the OK button after the open transition for keyboard users.
  requestAnimationFrame(() => okBtn?.focus());
  return new Promise((resolve) => {
    _modalResolve = (result) => {
      previouslyFocused?.focus?.();
      resolve(!!result);
    };
  });
}

const state = {
  view: "home",
  qr: null,
  pairedDevices: [],
  peers: [],
  history: [],
  settings: null,
  wifi: null,
  spark: [],
  currentTransfer: null,
  ipUrl: "", // direct-IP fallback link (shown under the QR)
  permanentHost: "", // 'lanbeam.local' — the permanent mDNS name
};

// ---------------------------------------------------------------------------
// View switching
// ---------------------------------------------------------------------------
// Every view is built ONCE, kept mounted in its own pane and only shown/hidden
// afterwards: no DOM rebuild, no re-binding, live elements (transfer card,
// device lists) keep updating while hidden, so switching is instant. Panes for
// the other views are pre-built in idle time right after first paint.
const _panes = {};
const _viewBinders = {
  home: () => bindHome(),
  history: () => renderHistory(),
  cloudsync: () => refreshCloudSync(),
  settings: () => bindSettings(),
  explorer: () => bindExplorer(),
  speedtest: () => bindSpeedTest(),
  cloudsync: () => bindCloudSync(),
  streamvault: () => bindStreamVault(),
  eco: () => bindEco(),
};
const _viewRefresh = {
  home: () => {
    if (state.qr) renderQr();
    renderDevices();
  },
  history: () => renderHistory(),
  // Instant Shell: re-populate control VALUES on every open (listeners are
  // bound once in bindSettings). This closes the old hole where a pane
  // prewarmed before state:get landed kept showing template defaults.
  settings: () => syncSettingsControls(),
  explorer: () => refreshExplorer(),
  speedtest: () => {},
  cloudsync: () => refreshCloudSync(),
  streamvault: () => refreshStreamVault(),
  eco: () => refreshEco(),
};
let _prewarmScheduled = false;
// Instant Shell prewarm — mount every remaining view one frame apart,
// starting the frame after the first view paints. Deterministic (idle
// callbacks can be starved for seconds on a cold-boot machine, which is
// exactly when the user starts clicking) yet budgeted: one binder per
// frame keeps input responsive on the weakest CPUs. Settings and History
// go first — the heaviest panes and the ones users open first. The 1.2s
// timer backstop covers backgrounded windows where rAF is paused.
function _scheduleInstantShellPrewarm() {
  const order = ["settings", "history", "eco", "speedtest"];
  let i = 0;
  const step = () => {
    if (i >= order.length) return;
    const v = order[i++];
    try {
      _mountView(v);
    } catch (err) {
      console.error("[lanbeam] prewarm failed:", v, err);
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  setTimeout(() => {
    for (const v of order) {
      try {
        _mountView(v);
      } catch {}
    }
  }, 1200);
}
function _mountView(view) {
  let pane = _panes[view];
  if (pane && pane.isConnected) return { pane, fresh: false };
  const content = $("#content");
  const tpl = document.getElementById(`view-${view}`);
  if (!content || !tpl) return { pane: null, fresh: false };
  pane = document.createElement("div");
  pane.className = "view-pane";
  pane.dataset.pane = view;
  pane.style.display = "none";
  pane.appendChild(tpl.content.cloneNode(true));
  content.appendChild(pane);
  _panes[view] = pane;
  _viewBinders[view]?.();
  return { pane, fresh: true };
}
// Built-in profiler: every view switch logs "script" (JS time) and "paint"
// (time until the frame is on screen); anything >50ms on the main thread is
// reported as a long task. Open DevTools (Ctrl+Shift+I) -> Console to read it.
try {
  new PerformanceObserver((l) =>
    l
      .getEntries()
      .forEach((e) =>
        console.warn(`[perf] long task ${e.duration.toFixed(0)}ms`),
      ),
  ).observe({ entryTypes: ["longtask"] });
} catch {}
function renderView(view) {
  const _t0 = performance.now();
  state.view = view;
  document.querySelectorAll(".nav-item").forEach((el) => {
    el.classList.toggle("active", el.getAttribute("data-view") === view);
  });
  _floatShow(!!state.floatActive);
  const { pane, fresh } = _mountView(view);
  if (!pane) return;
  for (const v in _panes)
    _panes[v].style.display = v === view ? "contents" : "none";
  if (!fresh) _viewRefresh[view]?.();
  if (view === "settings") {
    requestAnimationFrame(() =>
      document.querySelectorAll('input[type="range"]').forEach((el) => {
        const min = parseFloat(el.min) || 0;
        const max = parseFloat(el.max) || 100;
        const val = parseFloat(el.value) || 0;
        el.style.setProperty(
          "--range-pct",
          `${max > min ? ((val - min) / (max - min)) * 100 : 0}%`,
        );
      }),
    );
  }
  const _tJs = performance.now() - _t0;
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      console.info(
        `[perf] view=${view} ${fresh ? "BUILT" : "cached"} script=${_tJs.toFixed(1)}ms paint=${(performance.now() - _t0).toFixed(1)}ms history=${state.history.length}`,
      ),
    ),
  );
  if (!_prewarmScheduled) {
    _prewarmScheduled = true;
    _scheduleInstantShellPrewarm();
  }
}

// ---------------------------------------------------------------------------
// Home view
// ---------------------------------------------------------------------------
function bindHome() {
  // Drop zone handlers
  const dz = $("#dropzone");
  const input = $("#dropzone-input");
  if (dz && input) {
    dz.addEventListener("click", () => input.click());
    input.addEventListener("change", () => {
      // Snapshot the File objects FIRST, then clear the value. Without the
      // clear, re-picking the SAME file in a later round leaves the input's
      // value unchanged — Chromium never fires `change`, and the send dies
      // before it starts, with no error anywhere. (The "re-send the same
      // file fails silently" bug.) File objects — and Electron's File.path —
      // stay fully valid after the reset.
      const picked = Array.from(input.files || []);
      input.value = "";
      if (picked.length) onFilesPicked(picked);
    });
    ["dragenter", "dragover"].forEach((ev) =>
      dz.addEventListener(ev, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dz.classList.add("dragover");
      }),
    );
    ["dragleave", "drop"].forEach((ev) =>
      dz.addEventListener(ev, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dz.classList.remove("dragover");
      }),
    );
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      const dt = e.dataTransfer;
      if (dt?.files?.length) onFilesPicked(Array.from(dt.files));
    });
  }

  // Render QR if available
  if (state.qr) renderQr();
  renderDevices();
}

let qrProto = "http";
function qrView() {
  const q = state.qr;
  if (qrProto === "https" && q?.httpsPng) {
    return { png: q.httpsPng, url: q.httpsUrl || q.url };
  }
  return { png: q?.png, url: q?.url };
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".qr-proto-btn");
  if (!b) return;
  qrProto = b.dataset.proto === "https" ? "https" : "http";
  if (state.qr) renderQr();
});

function renderQr() {
  if (qrProto === "https" && !state.qr?.httpsPng) qrProto = "http";
  document
    .querySelectorAll(".qr-proto-btn")
    .forEach((b) => b.classList.toggle("active", b.dataset.proto === qrProto));
  const img = document.getElementById("qr-image");
  if (img && state.qr) {
    img.src = qrView().png;
    img.style.display = "";
    const skel = document.getElementById("qr-skeleton");
    if (skel) skel.remove();
    const frame = document.getElementById("qr-frame");
    if (frame) frame.classList.add("qr-loaded");
  }
  const urlInput = document.getElementById("qr-url-text");
  if (urlInput && state.qr) urlInput.value = qrView().url;
  // The magnifier cursor is regenerated per-render so a freshly mounted home
  // pane always carries the current theme tint (see applyQrCursor).
  applyQrCursor();
  const copyBtn = document.getElementById("qr-copy-btn");
  if (copyBtn && state.qr) {
    copyBtn.onclick = () => {
      navigator.clipboard.writeText(qrView().url);
      const prev = copyBtn.textContent;
      copyBtn.textContent = "Copied!";
      setTimeout(() => {
        copyBtn.textContent = prev;
      }, 1500);
    };
  }
  // Bookmark hint removed.
  const alt = document.getElementById("qr-alt-url");
  if (alt) {
    alt.hidden = true;
    alt.innerHTML = "";
  }
  // Click / Enter / Space on the QR frame opens the enlarged lightbox.
  const frame = document.getElementById("qr-frame");
  if (frame && !frame.dataset.qrBound) {
    frame.dataset.qrBound = "1";
    frame.addEventListener("click", openQrLightbox);
    frame.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openQrLightbox();
      }
    });
  }
}

// ---------------------------------------------------------------------------
// QR lightbox — clicking the QR card pops the code up ENLARGED on a pure
// white, max-brightness card so the camera locks on instantly. While the
// lightbox is open we ask Electron to keep the display awake (no dimming or
// sleep mid-scan). Esc / click-outside / ✕ close it.
// ---------------------------------------------------------------------------
let _qrLightbox = null;
let _qrLightboxPrevFocus = null;

function _qrPowerSave(on) {
  try {
    window.lanbeam?.app?.setPowerSave?.(!!on);
  } catch {}
}

function openQrLightbox() {
  if (!state.qr) return;
  closeQrLightbox(true); // rebuild each open so the code is always current
  const lb = document.createElement("div");
  lb.className = "qr-lightbox";
  lb.setAttribute("role", "dialog");
  lb.setAttribute("aria-modal", "true");
  lb.setAttribute("aria-label", "Enlarged pairing QR code");
  lb.innerHTML = `
    <div class="qr-lightbox-card">
      <button class="qr-lightbox-close" aria-label="Close enlarged QR code">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
      <div class="qr-lightbox-frame"><img src="${qrView().png}" alt="Pair QR code enlarged" draggable="false" /></div>
      <div class="qr-lightbox-url" data-tip="${escapeHtml(qrView().url)}">${escapeHtml(qrView().url)}</div>
      <div class="qr-lightbox-hint">Point your phone camera at the code to pair</div>
    </div>
  `;
  document.body.appendChild(lb);
  _qrLightbox = lb;
  _qrLightboxPrevFocus =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  requestAnimationFrame(() => {
    lb.classList.add("open");
    lb.querySelector(".qr-lightbox-close")?.focus();
  });
  lb.addEventListener("click", (e) => {
    if (e.target === lb) closeQrLightbox();
  });
  lb.querySelector(".qr-lightbox-close")?.addEventListener("click", () =>
    closeQrLightbox(),
  );
  document.addEventListener("keydown", _qrLightboxKeydown);
  _qrPowerSave(true); // display stays awake at full brightness while scanning
}

function _qrLightboxKeydown(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    closeQrLightbox();
  }
}

function closeQrLightbox(immediate = false) {
  const lb = _qrLightbox;
  if (!lb) return;
  _qrLightbox = null;
  document.removeEventListener("keydown", _qrLightboxKeydown);
  _qrPowerSave(false);
  const finish = () => {
    try {
      lb.remove();
    } catch {}
  };
  if (immediate) {
    finish();
  } else {
    lb.classList.remove("open");
    setTimeout(finish, 220);
  }
  if (_qrLightboxPrevFocus?.isConnected) _qrLightboxPrevFocus.focus();
  _qrLightboxPrevFocus = null;
}

const FONT_VARS = {
  figtree: "var(--font-figtree)",
  outfit: "var(--font-outfit)",
  system: "var(--font-system)",
};
// Instant Shell theme cache — read by the anti-FOUC <head> script BEFORE
// first paint and reconciled against the real settings once state:get
// lands. Persisted on every applyAccent/applyFont so the app never boots
// in the wrong theme, no matter how slow the disk is.
function readCachedTheme() {
  try {
    return JSON.parse(localStorage.getItem("lanbeam:theme") || "null");
  } catch {
    return null;
  }
}
function writeCachedTheme(patch) {
  try {
    const t = { ...readCachedTheme(), ...patch };
    localStorage.setItem("lanbeam:theme", JSON.stringify(t));
  } catch {}
}
// Pure variable setter — no IPC, no swatches, no cursor rebuild. Shared by
// the boot-time cache paint (must be side-effect free) and applyAccent.
function applyThemeVars(color, fontChoice) {
  const rs = document.documentElement.style;
  rs.setProperty("--accent-color", color);
  const rgb = hexToRgb(color);
  if (rgb) {
    rs.setProperty("--accent-rgb", `${rgb.r}, ${rgb.g}, ${rgb.b}`);
    rs.setProperty("--accent-soft", `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.15)`);
    rs.setProperty(
      "--accent-very-soft",
      `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.06)`,
    );
  }
  if (fontChoice) {
    rs.setProperty("--font-sans", FONT_VARS[fontChoice] || FONT_VARS.figtree);
  }
}
function applyFont(choice) {
  const fontVal = FONT_VARS[choice] || FONT_VARS.figtree;
  document.documentElement.style.setProperty("--font-sans", fontVal);
  writeCachedTheme({ fc: choice });
  if (state.settings) {
    state.settings.fontChoice = choice;
    window.lanbeam?.settings?.update?.({ fontChoice: choice });
  }
}

// Single source of truth for presence: the main process owns `online`
// (open presence stream / in-flight transfer request), so cards flip in
// milliseconds. Falls back to lastSeen only for payloads without the flag.
function isOnline(d) {
  if (!d) return false;
  if (typeof d.online === "boolean") return d.online;
  return Date.now() - (d.lastSeen || 0) < 30 * 1000;
}

// One physical device = one card. Prefer the online record, then newest.
function dedupeDevices(list) {
  const best = new Map();
  for (const d of list) {
    const key = d.deviceId
      ? d.ip
        ? `${d.kind}::${d.name}::${d.ip}`
        : `id::${d.deviceId}`
      : `n::${d.name}`;
    const cur = best.get(key);
    if (
      !cur ||
      (isOnline(d) && !isOnline(cur)) ||
      (isOnline(d) === isOnline(cur) && (d.lastSeen || 0) > (cur.lastSeen || 0))
    )
      best.set(key, d);
  }
  return [...best.values()];
}

let _lastFtpScanTime = 0;
let _detectedFtpDevice = null;
const EMPTY_DEVICES_HINT = `<div class="empty-hint">No active devices online. Just quickly scan QR CODE and connect your device (Make sure it's on the same network).</div>`;

// Write only when the markup actually changed — no repaint/flicker on idle refreshes.
function setHostHtml(host, html) {
  if (host._lastHtml === html) return false;
  host._lastHtml = html;
  host.innerHTML = html;
  return true;
}

async function checkAndAutoScanFtpOnHome(host) {
  if (state.view !== "home") return;
  // If we don't have explorerState devices populated yet, fetch them first
  if (!explorerState.devices || explorerState.devices.length === 0) {
    try {
      const devs = await window.lanbeam.explorer?.getDevices?.();
      if (devs) explorerState.devices = devs;
    } catch {}
  }

  // Rate limit autoscan to once every 3s when switching views
  const now = Date.now();
  if (now - _lastFtpScanTime < 3000) {
    if (_detectedFtpDevice) renderDetectedFtpBanner(host);
    return;
  }
  _lastFtpScanTime = now;

  try {
    const res = await window.lanbeam.explorer?.scanFtp?.();
    if (res && res.found && res.device) {
      _detectedFtpDevice = res.device;
      if (!explorerState.devices.some((d) => d.id === res.device.id)) {
        explorerState.devices.push(res.device);
      }
      renderDetectedFtpBanner(host);
    } else {
      _detectedFtpDevice = null;
      setHostHtml(host, EMPTY_DEVICES_HINT);
    }
  } catch (e) {
    _detectedFtpDevice = null;
    setHostHtml(host, EMPTY_DEVICES_HINT);
    console.debug("[Home FTP AutoScan] scan error:", e);
  }
}

function renderDetectedFtpBanner(host) {
  if (!host || !_detectedFtpDevice) return;
  const devName = _detectedFtpDevice.name || "Phone Storage";
  const devHost = _detectedFtpDevice.host
    ? `FTP · ${_detectedFtpDevice.host}`
    : "FTP Storage";

  const changed = setHostHtml(
    host,
    `
    <div class="device-card clickable home-ftp-device-card" id="home-ftp-open-btn" role="button" tabindex="0" aria-label="Open FTP Explorer for ${escapeHtml(devName)}">
      <div class="device-icon">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <line x1="2" y1="12" x2="22" y2="12"/>
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
        </svg>
      </div>
      <div class="device-info">
        <div class="device-top">
          <span class="device-name">${escapeHtml(devName)}</span>
          <span class="device-badge online">FTP Live</span>
        </div>
        <div class="device-sub">${escapeHtml(devHost)} · Click to open Explorer</div>
      </div>
      <div class="device-chevron">${chevronIcon}</div>
    </div>
  `,
  );
  if (!changed) return;

  host.querySelector("#home-ftp-open-btn")?.addEventListener("click", () => {
    explorerState.currentDeviceId = _detectedFtpDevice.id;
    renderView("explorer");
    selectExplorerDevice(
      _detectedFtpDevice.id,
      `ftp://${_detectedFtpDevice.id}/`,
    );
  });
}

function renderDevices() {
  const host = document.getElementById("device-cards");
  if (!host) return;
  const activeTransferPeer = state.currentTransferId
    ? (state.currentTransfer?.peerName ?? null)
    : null;

  const activeDevices = dedupeDevices(
    state.pairedDevices.filter(
      (d) =>
        isOnline(d) || (activeTransferPeer && d.name === activeTransferPeer),
    ),
  ).sort((x, y) => (y.lastSeen || 0) - (x.lastSeen || 0));
  if (!activeDevices.length) {
    if (_detectedFtpDevice) {
      renderDetectedFtpBanner(host);
    } else {
      setHostHtml(host, EMPTY_DEVICES_HINT);
      checkAndAutoScanFtpOnHome(host);
    }
  } else {
    setHostHtml(
      host,
      activeDevices.map((d) => deviceCardHtml(d, true)).join(""),
    );
  }
  const count = activeDevices.length;
  const counter = document.getElementById("device-count");
  if (counter)
    counter.textContent = `${count} device${count === 1 ? "" : "s"} online`;
}

function linkSummary() {
  // Real radio info from the OS (netsh / iw / airport) — never a fake "WiFi 6E".
  const w = state.wifi;
  if (w && w.connected && w.generation && w.generation !== "Unknown") {
    const parts = [w.generation];
    if (w.band) parts.push(w.band);
    if (w.phyRateMbps) parts.push(w.phyRateMbps + " Mbps");
    return parts.join(" · ");
  }
  if (w && w.connected) return "WiFi";
  return "LAN";
}

function deviceCardHtml(d, online) {
  const kindIcon =
    d.kind === "phone"
      ? phoneIcon
      : d.kind === "desktop"
        ? desktopIcon
        : phoneIcon;
  // Two clean lines — the status lives in a compact pill beside the name and
  // the link summary is a quiet text line below. No icon soup, no kind label
  // (the device icon already says phone/desktop; details live in the popup).
  const badge = online
    ? '<span class="device-badge online">Connected</span>'
    : `<span class="device-badge">Offline · ${escapeHtml(timeAgo(d.lastSeen))}</span>`;
  return `
    <div class="device-card clickable" data-device-id="${escapeHtml(d.deviceId)}" role="button" tabindex="0" aria-label="Show details for ${escapeHtml(d.name)}">
      <div class="device-icon">${kindIcon}</div>
      <div class="device-info">
        <div class="device-top">
          <span class="device-name">${escapeHtml(d.name)}</span>
          ${badge}
        </div>
        <div class="device-sub">${escapeHtml(linkSummary())}</div>
      </div>
      <div class="device-chevron">${chevronIcon}</div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Pending shares (from NovaTune) — send automatically once a device is online
// ---------------------------------------------------------------------------
function setPendingShares(list) {
  state.pendingShares = list || [];
  renderShareBanner();
  flushPendingShares();
}

function renderShareBanner() {
  let b = document.getElementById("share-pending");
  const n = (state.pendingShares || []).length;
  if (!n) return b?.remove();
  if (!b) {
    b = document.createElement("div");
    b.id = "share-pending";
    b.className = "share-pending";
    b.addEventListener("click", (e) => {
      if (e.target.closest("[data-cancel]")) {
        window.lanbeam.share.clear();
        setPendingShares([]);
      } else if (e.target.closest("[data-send]")) {
        state._shareHold = false;
        flushPendingShares();
      }
    });
    document.body.appendChild(b);
  }
  const first = escapeHtml(state.pendingShares[0].name);
  b.innerHTML = `<span class="share-pending-text">${n === 1 ? first : first + " +" + (n - 1) + " more"} — waiting for a device</span>
    <button type="button" data-send>Send</button><button type="button" data-cancel>Cancel</button>`;
}

async function flushPendingShares() {
  const files = state.pendingShares || [];
  if (!files.length || state._shareBusy || state._shareHold) return;
  const online = dedupeDevices(state.pairedDevices.filter(isOnline));
  if (!online.length) return;
  state._shareBusy = true;
  try {
    const peer =
      online.length === 1 ? online[0] : await chooseDevicePopover(online);
    if (!peer) {
      state._shareHold = true; // cancelled — wait for a new connection or "Send"
      return;
    }
    const batch = files.slice();
    window.lanbeam.share.clear(batch.map((f) => f.path));
    state.pendingShares = state.pendingShares.filter((f) => !batch.includes(f));
    renderShareBanner();
    onFilesPicked(batch, peer);
  } finally {
    state._shareBusy = false;
  }
}

async function onFilesPicked(files, targetDevice) {
  const ONLINE_MS = 30 * 1000;
  const now = Date.now();
  let peer = targetDevice;
  try {
    if (!peer) {
      const onlinePeers = dedupeDevices(state.pairedDevices.filter(isOnline));
      if (!onlinePeers.length) {
        showModalAlert({
          title: "No device connected",
          message:
            "No connected devices are online right now. Please scan the QR code with your phone first.",
          kind: "warn",
          confirmText: "Got it",
        });
        return;
      }
      // Mesh choice: ONE device online → send immediately (zero extra clicks).
      // 2+ online → a small picker asks which one. Esc / backdrop cancels.
      if (onlinePeers.length === 1) {
        peer = onlinePeers[0];
      } else {
        peer = await chooseDevicePopover(onlinePeers);
        if (!peer) return; // cancelled — files stay untouched
      }
    }

    // Multi-file queue mode:
    //   Sequential   = one card at a time; the next file only starts AFTER
    //                  the current transfer fully completes or fails.
    //   Simultaneous = all files start immediately, each with its own card.
    const isSimultaneous =
      state.settings && state.settings.sendQueueMode === "simultaneous";

    // Initialise resolver map -- the transfer:event handler resolves
    // these when a transfer's complete/failed event fires.
    if (!state._seqResolvers) state._seqResolvers = new Map();

    const stageAndCard = async function (file) {
      const fp = file.path || file.name;
      const name =
        file.name || (typeof fp === "string" ? fp.split(/[\/]/).pop() : "file");
      if (!fp) {
        failTransferCard(
          'Cannot read "' + name + '" — the file has no local path',
        );
        return null;
      }
      try {
        const tid = await window.lanbeam.transfer.send({
          filePath: fp,
          fileName: name,
          peerHost: peer.ip || peer.host || "127.0.0.1",
          peerPort: peer.port || 0,
          transport: "http",
          peerName: peer.name,
          targetDeviceId: peer.deviceId,
        });
        if (tid) {
          updateTransferCard(
            {
              fileId: tid,
              fileName: name,
              totalBytes: file.size || 0,
              bytesTransferred: 0,
              peerName: peer.name,
              throughputMbps: 0,
              etaMs: 0,
              sparkline: [],
            },
            "out",
          );
        }
        return tid;
      } catch (err) {
        console.error("Failed to send file:", name, err);
        failTransferCard(err && err.message ? err.message : "send failed");
        return null;
      }
    };

    // Returns a Promise that resolves when the given transfer finishes.
    // The transfer:event handler resolves these via state._seqResolvers.
    const waitForTransfer = function (tid) {
      return new Promise(function (resolve) {
        if (!tid) return resolve(false);
        // Already completed before we got here (fast LAN race condition) — resolve now
        if (state._completedTids && state._completedTids.has(tid)) {
          state._completedTids.delete(tid);
          return resolve(true);
        }
        state._seqResolvers.set(tid, resolve);
        // Safety valve: unblock after 5 min in case an event is ever lost
        setTimeout(
          function () {
            if (state._seqResolvers.has(tid)) {
              state._seqResolvers.delete(tid);
              resolve(false);
            }
          },
          5 * 60 * 1000,
        );
      });
    };

    if (isSimultaneous) {
      // All files launch at once -- each gets its own independent card
      await Promise.all(files.map(stageAndCard));
    } else {
      // Sequential: one card visible at a time; wait for full completion
      for (const file of files) {
        const tid = await stageAndCard(file);
        if (tid) await waitForTransfer(tid);
      }
    }
  } catch (err) {
    // The send TRIGGER itself broke (device picker, card DOM, IPC wiring).
    // This is exactly the "fails silently, no clue why" class of bug — the
    // flow must never die without telling the user what happened.
    console.error("Send flow failed:", err);
    try {
      showModalAlert({
        title: "Could not start the send",
        message:
          (err && err.message) ||
          "Something went wrong while preparing the transfer. Try again — if it keeps happening, restart the app.",
        kind: "error",
        confirmText: "OK",
      });
    } catch {}
  }
}

// ---------------------------------------------------------------------------
// Device picker — the PC-side twin of the phone's bottom sheet. Only appears
// when 2+ devices are online; one click targets that device.
// ---------------------------------------------------------------------------
let _pickOverlay = null;

function chooseDevicePopover(devices) {
  return new Promise((resolve) => {
    if (_pickOverlay) {
      _pickOverlay.remove();
      _pickOverlay = null;
    }
    const overlay = document.createElement("div");
    overlay.className = "pick-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Choose a device");
    const rows = devices
      .slice()
      .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0))
      .map((d) => {
        const kindIcon =
          d.kind === "phone"
            ? phoneIcon
            : d.kind === "desktop"
              ? desktopIcon
              : phoneIcon;
        return `
          <button type="button" class="pick-row" data-pick-id="${escapeHtml(d.deviceId)}">
            <span class="pick-row-icon">${kindIcon}</span>
            <span class="pick-row-name">${escapeHtml(d.name || "Device")}</span>
            <span class="device-badge online">Connected</span>
            <span class="pick-row-chev">${chevronIcon}</span>
          </button>
        `;
      })
      .join("");
    overlay.innerHTML = `
      <div class="pick-modal">
        <div class="pick-title">Send to</div>
        <div class="pick-list">${rows}</div>
        <button type="button" class="pick-cancel">Cancel</button>
      </div>
    `;
    document.body.appendChild(overlay);
    _pickOverlay = overlay;
    const finish = (device) => {
      overlay.classList.remove("open");
      setTimeout(() => {
        try {
          overlay.remove();
        } catch {}
      }, 180);
      if (_pickOverlay === overlay) _pickOverlay = null;
      document.removeEventListener("keydown", onKey);
      resolve(device || null);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(null);
      }
    };
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) {
        finish(null);
        return;
      }
      const row = e.target.closest(".pick-row");
      if (!row) return;
      const d = devices.find(
        (x) => x.deviceId === row.getAttribute("data-pick-id"),
      );
      finish(d || null);
    });
    overlay
      .querySelector(".pick-cancel")
      ?.addEventListener("click", () => finish(null));
    document.addEventListener("keydown", onKey);
    requestAnimationFrame(() => {
      overlay.classList.add("open");
      overlay.querySelector(".pick-row")?.focus();
    });
  });
}

// ---------------------------------------------------------------------------
// Device info popup — click any device card to see full, accurate details.
// Every row is backed by real captured data (pairing record, HTTP-layer IP,
// User-Agent, OS WiFi query, transfer history) so nothing shows blank.
// ---------------------------------------------------------------------------
const DEVICE_MODAL_ICONS = {
  copy: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  send: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>',
  unpair:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  close:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
};

function parseDesktopUserAgent(ua) {
  if (!ua) return null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : null;
  const os = /Windows NT 10/.test(ua)
    ? "Windows 10/11"
    : /Windows/.test(ua)
      ? "Windows"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Linux/.test(ua)
          ? "Linux"
          : /Android/.test(ua)
            ? "Android"
            : null;
  return [browser, os].filter(Boolean).join(" on ") || null;
}

/** Friendly description of the phone's browser+OS from its pairing-time UA. */
function describeDevice(d) {
  if (d.kind === "phone") {
    const fromUa = parseDesktopUserAgent(d.userAgent || "");
    return fromUa || "Mobile browser";
  }
  if (d.kind === "desktop") return "LANBeam desktop";
  return "Unknown device type";
}

function deviceFilesShared(d) {
  return state.history.filter((h) => h && h.peerName === d.name).length;
}

let _deviceModalOverlay = null;

function _ensureDeviceModal() {
  if (_deviceModalOverlay && document.body.contains(_deviceModalOverlay))
    return _deviceModalOverlay;
  const overlay = document.createElement("div");
  overlay.className = "device-modal-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.innerHTML = `
    <div class="device-modal">
      <div class="device-modal-head">
        <div class="device-modal-icon"></div>
        <div class="device-modal-title-wrap">
          <div class="device-modal-title"></div>
          <div class="device-modal-sub"></div>
        </div>
        <button class="device-modal-close" aria-label="Close">${DEVICE_MODAL_ICONS.close}</button>
      </div>
      <div class="device-modal-body"></div>
      <div class="device-modal-actions">
        <button class="device-modal-btn primary" data-dm-action="send">${DEVICE_MODAL_ICONS.send}<span>Send files</span></button>
        <button class="device-modal-btn danger" data-dm-action="unpair">${DEVICE_MODAL_ICONS.trash}<span>Unpair</span></button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  _deviceModalOverlay = overlay;
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closeDeviceModal();
  });
  overlay
    .querySelector(".device-modal-close")
    ?.addEventListener("click", closeDeviceModal);
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeDeviceModal();
    }
  });
  return overlay;
}

function closeDeviceModal() {
  if (!_deviceModalOverlay) return;
  _deviceModalOverlay.classList.remove("open");
  setTimeout(() => {
    try {
      _deviceModalOverlay?.remove();
    } catch {}
    _deviceModalOverlay = null;
  }, 200);
}

function modalRow(label, valueHtml, opts = {}) {
  return `
    <div class="dm-row ${opts.mono ? "mono" : ""}">
      <span class="dm-label">${escapeHtml(label)}</span>
      <span class="dm-value">${valueHtml}</span>
    </div>
  `;
}

function copyBtnHtml(text, title) {
  return `<button class="dm-copy" data-dm-copy="${escapeHtml(text)}" data-tip="${escapeHtml(title || "Copy")}">${DEVICE_MODAL_ICONS.copy}</button>`;
}

function showDeviceModal(deviceId) {
  const d = state.pairedDevices.find((x) => x.deviceId === deviceId);
  if (!d) return;
  const online = isOnline(d);
  const overlay = _ensureDeviceModal();

  const kindIcon =
    d.kind === "phone"
      ? phoneIcon
      : d.kind === "desktop"
        ? desktopIcon
        : phoneIcon;
  overlay.querySelector(".device-modal-icon").innerHTML = kindIcon;
  overlay.querySelector(".device-modal-title").textContent =
    d.name || "Unknown device";
  overlay.querySelector(".device-modal-sub").innerHTML =
    `<span class="status-dot ${online ? "status-dot-online" : ""}"></span> ${online ? "Connected" : "Last seen " + timeAgo(d.lastSeen)}`;

  const wifi = state.wifi;
  const linkText =
    wifi && wifi.connected
      ? [
          wifi.generation && wifi.generation !== "Unknown"
            ? wifi.generation
            : "WiFi",
          wifi.band,
          wifi.phyRateMbps ? wifi.phyRateMbps + " Mbps" : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "LAN";

  const sharedCount = deviceFilesShared(d);
  const rows = [
    modalRow(
      "Status",
      `${online ? '<span class="dm-pill ok">Online</span>' : `<span class="dm-pill">Offline · ${escapeHtml(timeAgo(d.lastSeen))}</span>`}`,
    ),
    modalRow(
      "Type",
      escapeHtml(
        d.kind === "phone"
          ? "Phone (browser)"
          : d.kind === "desktop"
            ? "Desktop"
            : d.kind || "device",
      ),
    ),
    modalRow("Running", escapeHtml(describeDevice(d))),
    modalRow("Link", escapeHtml(linkText)),
    modalRow(
      "IP address",
      d.ip
        ? `${escapeHtml(d.ip)}${copyBtnHtml(d.ip, "Copy IP")}`
        : '<span class="dm-unknown">Pending — appears after the next activity</span>',
    ),
    modalRow(
      "Paired",
      escapeHtml(d.pairedAt ? new Date(d.pairedAt).toLocaleString() : "—"),
    ),
    modalRow("Files shared", escapeHtml(String(sharedCount))),
    modalRow(
      "Device ID",
      `<span class="dm-trunc">${escapeHtml(d.deviceId)}</span>${copyBtnHtml(d.deviceId, "Copy device ID")}`,
    ),
    modalRow(
      "Fingerprint",
      `<span class="dm-trunc">${escapeHtml(String(d.fingerprint || "").slice(0, 24))}…</span>${d.fingerprint ? copyBtnHtml(d.fingerprint, "Copy fingerprint") : ""}`,
    ),
  ];
  overlay.querySelector(".device-modal-body").innerHTML = rows.join("");

  // Copy buttons (delegated on the overlay — survives body re-renders).
  overlay.querySelectorAll("[data-dm-copy]").forEach((btn) => {
    btn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(btn.getAttribute("data-dm-copy"));
        const prev = btn.innerHTML;
        btn.innerHTML = "✓";
        setTimeout(() => {
          btn.innerHTML = prev;
        }, 1200);
      } catch {}
    };
  });

  const sendBtn = overlay.querySelector('[data-dm-action="send"]');
  const unpairBtn = overlay.querySelector('[data-dm-action="unpair"]');
  sendBtn.onclick = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", () => {
      if (input.files?.length) onFilesPicked(Array.from(input.files), d);
      input.remove();
    });
    input.click();
  };

  // Unpair = two-tap confirm inside the modal (no native confirm()).
  let armed = false;
  unpairBtn.onclick = async () => {
    if (!armed) {
      armed = true;
      unpairBtn.classList.add("armed");
      unpairBtn.innerHTML = `${DEVICE_MODAL_ICONS.unpair}<span>Tap again to confirm</span>`;
      setTimeout(() => {
        if (!unpairBtn.isConnected) return;
        armed = false;
        unpairBtn.classList.remove("armed");
        unpairBtn.innerHTML = `${DEVICE_MODAL_ICONS.trash}<span>Unpair</span>`;
      }, 2600);
      return;
    }
    // Optimistic: update the UI first, roll back if the IPC call fails.
    const _prevDevices = state.pairedDevices;
    state.pairedDevices = state.pairedDevices.filter(
      (x) => x.deviceId !== d.deviceId,
    );
    closeDeviceModal();
    if (state.view === "home") renderDevices();
    toast("Device removed");
    try {
      await window.lanbeam.devices.remove(d.deviceId);
    } catch (err) {
      console.error("Unpair failed:", err);
      state.pairedDevices = _prevDevices;
      if (state.view === "home") renderDevices();
      toast("Could not remove device");
    }
  };

  overlay.classList.add("open");
}

/** Discovered (mDNS) peers get a lighter popup — only discovery data exists. */
function showPeerModal(peerId) {
  const p = state.peers.find((x) => x.deviceId === peerId);
  if (!p) return;
  const overlay = _ensureDeviceModal();
  overlay.querySelector(".device-modal-icon").innerHTML = desktopIcon;
  overlay.querySelector(".device-modal-title").textContent =
    p.name || "Discovered peer";
  overlay.querySelector(".device-modal-sub").innerHTML =
    '<span class="status-dot status-dot-online"></span> Discovered via mDNS';
  const rows = [
    modalRow("Status", '<span class="dm-pill">Not paired</span>'),
    modalRow("Host", escapeHtml(p.host || "unknown host")),
    modalRow("Port", escapeHtml(String(p.port ?? "—"))),
    modalRow(
      "Device ID",
      `<span class="dm-trunc">${escapeHtml(p.deviceId || "")}</span>${p.deviceId ? copyBtnHtml(p.deviceId, "Copy device ID") : ""}`,
    ),
  ];
  overlay.querySelector(".device-modal-body").innerHTML = rows.join("");
  // Peers can't be sent to / unpaired — hide the action row.
  overlay.querySelector(".device-modal-actions").style.display = "none";
  overlay.querySelectorAll("[data-dm-copy]").forEach((btn) => {
    btn.onclick = async () => {
      try {
        await navigator.clipboard.writeText(btn.getAttribute("data-dm-copy"));
        const prev = btn.innerHTML;
        btn.innerHTML = "✓";
        setTimeout(() => {
          btn.innerHTML = prev;
        }, 1200);
      } catch {}
    };
  });
  overlay.classList.add("open");
}

// Global delegation: one set of listeners covers Home + Devices views and
// survives every re-render of the device grids.
document.addEventListener("click", (e) => {
  const peerCard = e.target.closest(".device-card[data-peer-id]");
  if (peerCard) {
    showPeerModal(peerCard.getAttribute("data-peer-id"));
    return;
  }
  const card = e.target.closest(".device-card[data-device-id]");
  if (card) showDeviceModal(card.getAttribute("data-device-id"));
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const card =
    e.target instanceof Element
      ? e.target.closest(".device-card.clickable[data-device-id]")
      : null;
  if (card) {
    e.preventDefault();
    showDeviceModal(card.getAttribute("data-device-id"));
  }
});

function toast(msg) {
  // Small themed toast at the bottom-center of the window.
  let t = document.querySelector(".lanbeam-toast");
  if (!t) {
    t = document.createElement("div");
    t.className = "lanbeam-toast";
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._hideTimer);
  t._hideTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

// ---------------------------------------------------------------------------
// Speed Test view — Ookla-grade LAN benchmark (PC <-> Phone / Gateway)
// ---------------------------------------------------------------------------
let _stRunning = false;
let _stGraphHistory = [];
let _stAnimFrame = null;

function bindSpeedTest() {
  const actionBtn = document.getElementById("st-action-btn");
  const btnLabel = document.getElementById("st-btn-label");
  const dropdownRoot = document.getElementById("dropdown-st-target");
  const targetMenu = document.getElementById("st-target-menu");
  const targetLabel = document.getElementById("st-target-selected-name");
  const localIpEl = document.getElementById("st-local-ip");
  const wifiLabel = document.getElementById("st-wifi-label");
  const canvas = document.getElementById("st-speed-canvas");

  const valPing = document.getElementById("st-val-ping");
  const valJitter = document.getElementById("st-val-jitter");
  const valDownload = document.getElementById("st-val-download");
  const valUpload = document.getElementById("st-val-upload");

  const cardPing = document.getElementById("card-ping");
  const cardJitter = document.getElementById("card-jitter");
  const cardDownload = document.getElementById("card-download");
  const cardUpload = document.getElementById("card-upload");

  const hudPhase = document.getElementById("st-hud-phase");
  const hudSpeed = document.getElementById("st-hud-speed");
  const gaugeFill = document.getElementById("st-gauge-fill");
  const verdictEl = document.getElementById("st-verdict");

  if (!actionBtn || actionBtn.dataset.stBound) return;
  actionBtn.dataset.stBound = "1";

  if (dropdownRoot) {
    const trigger = dropdownRoot.querySelector(".dropdown-trigger");
    trigger?.addEventListener("click", (e) => {
      e.stopPropagation();
      document.querySelectorAll(".custom-dropdown.open").forEach((d) => {
        if (d !== dropdownRoot) d.classList.remove("open");
      });
      dropdownRoot.classList.toggle("open");
    });
  }

  // Arc math: 450 total dash length. 0 Mbps = offset 450, 1000 Mbps = offset 0.
  // Logarithmic scale for better needle visual at lower/medium ranges (0-50-250-1000).
  const updateGauge = (mbps) => {
    if (!gaugeFill) return;
    const capped = Math.max(0, Math.min(1200, mbps));
    let ratio = 0;
    if (capped <= 50) {
      ratio = (capped / 50) * 0.25;
    } else if (capped <= 250) {
      ratio = 0.25 + ((capped - 50) / 200) * 0.25;
    } else if (capped <= 500) {
      ratio = 0.5 + ((capped - 250) / 250) * 0.25;
    } else {
      ratio = 0.75 + Math.min(0.25, ((capped - 500) / 500) * 0.25);
    }
    const offset = 450 * (1 - ratio);
    gaugeFill.style.strokeDashoffset = String(offset);
  };

  const drawGraph = () => {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (_stGraphHistory.length < 2) return;

    const maxVal = Math.max(100, ..._stGraphHistory) * 1.15;
    const step = w / (_stGraphHistory.length - 1);
    const rootStyle = getComputedStyle(document.documentElement);
    const accentColor =
      rootStyle.getPropertyValue("--accent-color").trim() || "#00e5ff";
    const accentRgb =
      rootStyle.getPropertyValue("--accent-rgb").trim() || "0, 229, 255";
    const ink = ["dark", "light"].includes(
      document.documentElement.dataset.neu,
    );
    const pts = _stGraphHistory.map((v, i) => [
      i * step,
      h - (v / maxVal) * (h - 10),
    ]);

    const tracePath = (move = true) => {
      if (move) ctx.moveTo(pts[0][0], pts[0][1]);
      else ctx.lineTo(pts[0][0], pts[0][1]);
      if (!ink) {
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        return;
      }
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0], last[1]);
    };
    const areaPath = () => {
      ctx.beginPath();
      ctx.moveTo(0, h);
      tracePath(false);
      ctx.lineTo(pts[pts.length - 1][0], h);
      ctx.closePath();
    };

    if (ink) {
      // raised ridge (bulge) along the line with a narrow trench cut down its middle
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      const bg = rootStyle.getPropertyValue("--neu-bg").trim() || "#1b1d22";
      const stroke = (dx, dy, width, color, shadow) => {
        ctx.save();
        if (shadow) {
          ctx.shadowColor = shadow[0];
          ctx.shadowBlur = shadow[1];
          ctx.shadowOffsetX = shadow[2];
          ctx.shadowOffsetY = shadow[3];
        }
        ctx.translate(dx, dy);
        ctx.beginPath();
        tracePath(true);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
        ctx.restore();
      };
      const lo = rootStyle.getPropertyValue("--neu-lo").trim() || "#0d0f12";
      const hi = rootStyle.getPropertyValue("--neu-hi").trim() || "#2e323b";
      stroke(0.6, 0.6, 6, hi, [hi, 2, 1, 1]);
      stroke(-0.6, -0.6, 6, lo, [lo, 2, -1, -1]);
      stroke(0, 0, 5, bg);
      stroke(0, 0, 1.5, bg, [lo, 2, 1, 1]);
      stroke(0, 0, 1.5, bg, [hi, 2, -1, -1]);
      return;
    } else {
      areaPath();
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, `rgba(${accentRgb}, 0.25)`);
      gradient.addColorStop(1, `rgba(${accentRgb}, 0)`);
      ctx.fillStyle = gradient;
      ctx.fill();
    }

    // Top line
    ctx.beginPath();
    tracePath(true);
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = ink ? 2.5 : 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (ink) {
      ctx.shadowColor = `rgba(${accentRgb}, 0.45)`;
      ctx.shadowBlur = 6;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  };

  const loadTargets = async () => {
    try {
      const res = await window.lanbeam.speedtest.getTargets();
      if (localIpEl && res.localIp) localIpEl.textContent = res.localIp;
      const nerdCh = document.getElementById("st-nerd-channel");
      const nerdBand = document.getElementById("st-nerd-band");
      const nerdPhy = document.getElementById("st-nerd-phy");
      const nerdSig = document.getElementById("st-nerd-signal");
      const nerdTgt = document.getElementById("st-nerd-target");
      if (res.wifi && res.wifi.connected) {
        if (nerdCh)
          nerdCh.textContent = res.wifi.channel
            ? `Ch ${res.wifi.channel}`
            : "--";
        if (nerdBand)
          nerdBand.textContent =
            [
              res.wifi.band,
              res.wifi.channelWidthMHz ? `${res.wifi.channelWidthMHz} MHz` : "",
            ]
              .filter(Boolean)
              .join(" / ") || "--";
        if (nerdPhy)
          nerdPhy.textContent = res.wifi.phyRateMbps
            ? `${res.wifi.phyRateMbps} Mbps`
            : "--";
        if (nerdSig)
          nerdSig.textContent =
            res.wifi.signalDbm != null ? `${res.wifi.signalDbm} dBm` : "--";
      }
      if (wifiLabel) {
        if (res.wifi && res.wifi.connected) {
          const parts = [
            res.wifi.generation || "Wi-Fi",
            res.wifi.ssid,
            res.wifi.band,
            res.wifi.phyRateMbps ? `${res.wifi.phyRateMbps} Mbps` : "",
          ].filter(Boolean);
          wifiLabel.textContent = parts.join(" · ");
        } else {
          wifiLabel.textContent = "Ethernet / Wi-Fi Active";
        }
      }

      const targets = res.targets || [];
      const gwTarget = targets.find((x) => x.type === "gateway");
      const updateRoute = (t) => {
        const pcEl = document.getElementById("st-route-pc");
        const gwEl = document.getElementById("st-route-gw");
        const dstEl = document.getElementById("st-route-dst");
        const dstLbl = document.getElementById("st-route-dst-label");
        const hop1 = document.getElementById("st-route-hop1");
        const hop2 = document.getElementById("st-route-hop2");
        const hop2Wrap = document.getElementById("st-route-hop2-wrap");
        const dstNode = document.getElementById("st-route-dst-node");
        if (pcEl) pcEl.textContent = res.localIp || "127.0.0.1";
        if (hop1)
          hop1.textContent = res.wifi?.band
            ? `Wi-Fi (${res.wifi.band})`
            : "LAN";
        const isGw = t.type === "gateway";
        if (gwEl)
          gwEl.textContent = gwTarget
            ? gwTarget.host
            : isGw
              ? t.host
              : "Router";
        if (hop2Wrap) hop2Wrap.style.display = isGw ? "none" : "flex";
        if (dstNode) dstNode.style.display = isGw ? "none" : "flex";
        if (!isGw) {
          if (hop2) hop2.textContent = t.type === "ftp" ? "FTP" : "HTTP";
          if (dstLbl)
            dstLbl.textContent =
              t.type === "ftp" ? "PHONE (FTP)" : "PHONE (WEB)";
          if (dstEl)
            dstEl.textContent = `${t.host}${t.port ? `:${t.port}` : ""}`;
        }
      };
      if (targetMenu) {
        targetMenu.innerHTML = "";
        if (!targets.length) {
          targetMenu.innerHTML =
            '<div class="dropdown-item selected" data-value="engine">Local Transfer Engine</div>';
          if (targetLabel) targetLabel.textContent = "Local Transfer Engine";
          if (dropdownRoot) dropdownRoot.dataset.value = "engine";
          return;
        }

        targets.forEach((t, idx) => {
          const item = document.createElement("div");
          item.className = "dropdown-item" + (idx === 0 ? " selected" : "");
          item.dataset.value = t.id;
          item.textContent = t.name;
          item.addEventListener("click", (e) => {
            e.stopPropagation();
            dropdownRoot.dataset.value = t.id;
            if (targetLabel) targetLabel.textContent = t.name;
            if (nerdTgt)
              nerdTgt.textContent = `${t.host}${t.port ? `:${t.port}` : ""}`;
            updateRoute(t);
            targetMenu
              .querySelectorAll(".dropdown-item")
              .forEach((it) => it.classList.toggle("selected", it === item));
            dropdownRoot.classList.remove("open");
          });
          targetMenu.appendChild(item);
        });

        if (dropdownRoot) dropdownRoot.dataset.value = targets[0].id;
        if (targetLabel) targetLabel.textContent = targets[0].name;
        if (nerdTgt)
          nerdTgt.textContent = `${targets[0].host}${targets[0].port ? `:${targets[0].port}` : ""}`;
        updateRoute(targets[0]);
      }
    } catch (err) {
      console.error("[speedtest] load targets failed:", err);
    }
  };

  loadTargets();

  // Wire IPC progress listener
  if (window.lanbeam.speedtest.onProgress) {
    window.lanbeam.speedtest.onProgress((p) => {
      if (!_stRunning) return;

      if (p.phase === "ping") {
        document.querySelector(".st-route-section")?.classList.add("running");
        if (hudPhase) hudPhase.textContent = "LATENCY";
        if (cardPing) cardPing.classList.add("active");
        if (p.pingMs !== undefined && valPing)
          valPing.textContent = p.pingMs.toFixed(1);
        if (p.jitterMs !== undefined && valJitter)
          valJitter.textContent = p.jitterMs.toFixed(1);
      } else if (p.phase === "download") {
        if (hudPhase) hudPhase.textContent = "DOWNLOAD";
        if (cardPing) cardPing.classList.remove("active");
        if (cardDownload) cardDownload.classList.add("active");
        const speed = p.currentMbps || 0;
        if (hudSpeed) hudSpeed.textContent = Math.round(speed);
        if (valDownload) valDownload.textContent = speed.toFixed(1);
        const nerdEff = document.getElementById("st-nerd-eff");
        const phyVal = parseFloat(
          document.getElementById("st-nerd-phy")?.textContent || "0",
        );
        if (nerdEff && phyVal > 0 && speed > 0)
          nerdEff.textContent = `${Math.min(100, Math.round((speed / phyVal) * 100))}%`;
        updateGauge(speed);
        _stGraphHistory.push(speed);
        if (_stGraphHistory.length > 50) _stGraphHistory.shift();
        drawGraph();
      } else if (p.phase === "upload") {
        if (hudPhase) hudPhase.textContent = "UPLOAD";
        if (cardDownload) cardDownload.classList.remove("active");
        if (cardUpload) cardUpload.classList.add("active");
        const speed = p.currentMbps || 0;
        if (hudSpeed) hudSpeed.textContent = Math.round(speed);
        if (valUpload) valUpload.textContent = speed.toFixed(1);
        updateGauge(speed);
        _stGraphHistory.push(speed);
        if (_stGraphHistory.length > 50) _stGraphHistory.shift();
        drawGraph();
      } else if (p.phase === "complete") {
        _stRunning = false;
        document
          .querySelector(".st-route-section")
          ?.classList.remove("running");
        actionBtn.classList.remove("running");
        btnLabel.textContent = "START TEST";
        if (hudPhase) hudPhase.textContent = "COMPLETE";
        if (cardUpload) cardUpload.classList.remove("active");
        updateGauge(0);
        if (verdictEl) {
          const dl = parseFloat(valDownload?.textContent || "0");
          if (dl >= 400) {
            verdictEl.textContent =
              "High performance gigabit link — saturating Wi-Fi ceiling.";
          } else if (dl >= 100) {
            verdictEl.textContent =
              "Healthy 5GHz Wi-Fi link — fast transfers expected.";
          } else {
            verdictEl.textContent =
              "Link limited by channel width, distance or 2.4GHz interference.";
          }
        }
      } else if (p.phase === "error") {
        _stRunning = false;
        document
          .querySelector(".st-route-section")
          ?.classList.remove("running");
        actionBtn.classList.remove("running");
        btnLabel.textContent = "START TEST";
        if (hudPhase) hudPhase.textContent = "ERROR";
        if (verdictEl) verdictEl.textContent = p.error || "Speed test failed.";
        updateGauge(0);
      }
    });
  }

  actionBtn.addEventListener("click", async () => {
    if (_stRunning) {
      window.lanbeam.speedtest.stop();
      _stRunning = false;
      actionBtn.classList.remove("running");
      btnLabel.textContent = "START TEST";
      if (hudPhase) hudPhase.textContent = "STOPPED";
      updateGauge(0);
      return;
    }

    _stRunning = true;
    _stGraphHistory = [];
    actionBtn.classList.add("running");
    btnLabel.textContent = "STOP";
    if (valPing) valPing.textContent = "--";
    if (valJitter) valJitter.textContent = "--";
    if (valDownload) valDownload.textContent = "--";
    if (valUpload) valUpload.textContent = "--";
    if (hudSpeed) hudSpeed.textContent = "0";
    if (hudPhase) hudPhase.textContent = "PING";
    if (verdictEl) verdictEl.textContent = "Testing ping & throughput...";

    const targetId = dropdownRoot?.dataset.value || "";
    try {
      await window.lanbeam.speedtest.startLan(targetId);
    } catch (err) {
      _stRunning = false;
      actionBtn.classList.remove("running");
      btnLabel.textContent = "START TEST";
      if (hudPhase) hudPhase.textContent = "ERROR";
      if (verdictEl)
        verdictEl.textContent = err.message || "Failed to start test.";
    }
  });
}

// ---------------------------------------------------------------------------
// History view
// ---------------------------------------------------------------------------
const _histDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});
const _histRowCache = new Map(); // entry id/key -> row html (entries are immutable)
const _OPEN_ICON = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
const _FOLDER_ICON = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`;

(function () {
  const st = document.createElement("style");
  st.textContent =
    '.history-row{content-visibility:auto;contain-intrinsic-size:auto 56px}.view-pane[style*="contents"]{display:contents}';
  document.head.appendChild(st);
})();

function historyRowHtml(h) {
  const key = `${h.id || ""}|${h.completedAt || ""}|${h.fileName}|${state.settings?.speedUnit || ""}`;
  const hit = _histRowCache.get(key);
  if (hit) return hit;
  const target = h.filePath && h.filePath.length ? h.filePath : h.fileName;
  const avg = formatSpeed(h.averageThroughputMbps);
  const completedAt = h.completedAt
    ? _histDate.format(new Date(h.completedAt))
    : "—";
  const status = h.status || (h.integrityOk ? "complete" : "failed");
  const isCancelled = status === "cancelled";
  const isFailed = status === "failed" || (!h.integrityOk && !isCancelled);
  const statusLabel = isCancelled
    ? "✕ Cancelled"
    : isFailed
      ? "✗ Failed"
      : "✓ Verified";
  const statusClass = isCancelled
    ? "h-integrity-warn"
    : isFailed
      ? "h-integrity-bad"
      : "h-integrity-ok";
  const direction = h.direction === "out" ? "out" : "in";
  const peerName = h.peerName || "Unknown device";
  const html = `
      <div class="history-row" data-history-target="${escapeHtml(target)}" data-history-direction="${direction}" tabindex="0" role="button" aria-label="Open ${escapeHtml(h.fileName)}">
        <div class="h-name">
          <span class="h-name-text">${escapeHtml(h.fileName)}</span>
          <span class="h-name-sub">· ${directionLabel(direction)} · ${escapeHtml(peerName)}</span>
        </div>
        <div class="h-speed">${isCancelled || isFailed ? "—" : `${avg.value} ${avg.unit}`}</div>
        <div class="${statusClass}">${statusLabel}</div>
        <div class="h-time">${completedAt}</div>
        <div class="h-actions">
          <button class="h-action-btn" data-history-action="open" data-tip="Open file" aria-label="Open file">${_OPEN_ICON}</button>
          <button class="h-action-btn" data-history-action="folder" data-tip="Show in folder" aria-label="Show in folder">${_FOLDER_ICON}</button>
        </div>
      </div>`;
  if (_histRowCache.size > 800) _histRowCache.clear();
  _histRowCache.set(key, html);
  return html;
}

async function _histOpen(target, folder) {
  if (!target) return;
  const ok = folder
    ? await window.lanbeam.history.showInFolder(target)
    : await window.lanbeam.history.openFile(target);
  if (!ok) {
    showModalAlert({
      title: "File not found",
      message:
        "The file doesn't exist on disk anymore — it may have been moved, renamed, or deleted since the transfer.",
      kind: "warn",
      confirmText: "Got it",
    });
  }
}

function renderHistory() {
  const host = document.getElementById("history-list");
  if (!host) return;
  const sig = `${state.historyRev || 0}|${state.history.length}|${state.settings?.speedUnit || ""}`;
  if (host._histSig === sig && host.childElementCount) return; // already painted — instant
  host._histSig = sig;
  const valid = state.history.filter(
    (h) =>
      h &&
      typeof h === "object" &&
      typeof h.fileName === "string" &&
      h.fileName.length > 0,
  );
  const totalBadge = document.getElementById("history-total-stat");
  const totalValEl = document.getElementById("history-total-val");
  if (totalBadge && totalValEl) {
    if (valid.length) {
      const sumBytes = valid.reduce(
        (acc, cur) => acc + (Number(cur.fileSize || cur.bytesTransferred) || 0),
        0,
      );
      const inGB = (sumBytes / (1024 * 1024 * 1024)).toFixed(2);
      totalValEl.textContent = `${inGB} GB`;
      totalBadge.style.display = "inline-flex";
    } else {
      totalBadge.style.display = "none";
    }
  }
  if (!valid.length) {
    host.innerHTML = `<div class="empty-hint">No transfers yet.</div>`;
    return;
  }
  // One delegated listener per host (bound once) instead of 3 per row.
  if (!host._histBound) {
    host._histBound = true;
    host.addEventListener("click", (e) => {
      const row = e.target.closest(".history-row");
      if (!row) return;
      const target = row.getAttribute("data-history-target") || "";
      const btn = e.target.closest("[data-history-action]");
      _histOpen(
        target,
        !!btn && btn.getAttribute("data-history-action") === "folder",
      );
    });
    host.addEventListener("keydown", (e) => {
      const row = e.target.closest && e.target.closest(".history-row");
      if (!row) return;
      const target = row.getAttribute("data-history-target") || "";
      if (e.key === "Enter") {
        e.preventDefault();
        _histOpen(target, false);
      } else if (e.key && e.key.toLowerCase() === "f") {
        e.preventDefault();
        _histOpen(target, true);
      }
    });
  }
  // First paint: first 30 rows immediately; the rest in idle slices so the
  // view opens instantly no matter how long the history is.
  const FIRST = 30,
    SLICE = 40;
  const token = (host._histToken = (host._histToken || 0) + 1);
  try {
    host.innerHTML = valid.slice(0, FIRST).map(historyRowHtml).join("");
  } catch (err) {
    console.error("[lanbeam] renderHistory failed:", err);
    host.innerHTML = `<div class="empty-hint">History temporarily unavailable.</div>`;
    return;
  }
  let idx = FIRST;
  const pump = () => {
    if (host._histToken !== token || !host.isConnected || idx >= valid.length)
      return;
    try {
      host.insertAdjacentHTML(
        "beforeend",
        valid
          .slice(idx, idx + SLICE)
          .map(historyRowHtml)
          .join(""),
      );
    } catch {}
    idx += SLICE;
    requestAnimationFrame(pump);
  };
  if (idx < valid.length) requestAnimationFrame(pump);
}

// ---------------------------------------------------------------------------
// Settings view
// ---------------------------------------------------------------------------
// Instant Shell: populate Settings control VALUES from state.settings.
// Split from the one-time listener binding (bindSettings) so a prewarmed
// pane syncs its values on every open via _viewRefresh.settings — even
// when it was mounted before the first state:get landed.
function applyNavMode(on) {
  document.documentElement.dataset.nav = on === false ? "classic" : "pill";
}
function applyGlassMode(on) {
  document.documentElement.dataset.glass = on === true ? "on" : "off";
}
function applyNeuMode(mode) {
  document.documentElement.dataset.neu =
    mode === "dark" ||
    mode === "light" ||
    mode === "trench-dark" ||
    mode === "trench-light"
      ? mode
      : "off";
}
function syncSettingsControls() {
  refreshEcoSecurity();
  if (!state.settings) return;
  const chunk = document.getElementById("setting-chunk");
  const chunkVal = document.getElementById("setting-chunk-val");
  const streams = document.getElementById("setting-streams");
  const streamsVal = document.getElementById("setting-streams-val");
  const warn = document.getElementById("setting-warn");
  const historyToggle = document.getElementById("setting-history");
  const floatNav = document.getElementById("setting-floatnav");
  if (floatNav) floatNav.checked = state.settings.floatingNav !== false;
  const fullGlass = document.getElementById("setting-fullglass");
  if (fullGlass) fullGlass.checked = state.settings.fullGlass === true;
  const fullNeu = document.getElementById("setting-fullneu");
  if (fullNeu) fullNeu.checked = state.settings.fullNeu === "dark";
  const fullNeuLight = document.getElementById("setting-fullneu-light");
  if (fullNeuLight) fullNeuLight.checked = state.settings.fullNeu === "light";
  const fullNeuTrenchDark = document.getElementById(
    "setting-fullneu-trench-dark",
  );
  if (fullNeuTrenchDark)
    fullNeuTrenchDark.checked = state.settings.fullNeu === "trench-dark";
  const fullNeuTrenchLight = document.getElementById(
    "setting-fullneu-trench-light",
  );
  if (fullNeuTrenchLight)
    fullNeuTrenchLight.checked = state.settings.fullNeu === "trench-light";
  {
    if (chunk) chunk.value = String(state.settings.chunkSizeMB);
    if (chunkVal) chunkVal.textContent = String(state.settings.chunkSizeMB);
    if (streams) streams.value = String(state.settings.maxParallelStreams);
    if (streamsVal)
      streamsVal.textContent = String(state.settings.maxParallelStreams);
    if (warn) warn.checked = !state.settings.warnOnSlowWifi;
    const isHistEnabled =
      typeof state.settings.showHistory === "boolean"
        ? state.settings.showHistory
        : localStorage.getItem("lanbeam:showHistory") === "true";
    if (historyToggle) historyToggle.checked = isHistEnabled;

    // Set initial custom dropdown selections
    const compRoot = document.getElementById("dropdown-compression");
    if (compRoot) {
      const mode = state.settings.compressionMode || "auto";
      compRoot.dataset.value = mode;
      const it = compRoot.querySelector(`.dropdown-item[data-value="${mode}"]`);
      if (it) {
        compRoot.querySelector(".dropdown-selected").textContent =
          it.textContent;
        compRoot
          .querySelectorAll(".dropdown-item")
          .forEach((el) => el.classList.toggle("selected", el === it));
      }
    }
    const fontRoot = document.getElementById("dropdown-font");
    if (fontRoot) {
      const font = state.settings.fontChoice || "figtree";
      fontRoot.dataset.value = font;
      const it = fontRoot.querySelector(`.dropdown-item[data-value="${font}"]`);
      if (it) {
        fontRoot.querySelector(".dropdown-selected").textContent =
          it.textContent;
        fontRoot
          .querySelectorAll(".dropdown-item")
          .forEach((el) => el.classList.toggle("selected", el === it));
      }
    }
    const uiScaleRoot = document.getElementById("dropdown-uiscale");
    if (uiScaleRoot) {
      const scale = state.settings.uiScale || "auto";
      uiScaleRoot.dataset.value = scale;
      const it = uiScaleRoot.querySelector(
        `.dropdown-item[data-value="${scale}"]`,
      );
      if (it) {
        uiScaleRoot.querySelector(".dropdown-selected").textContent =
          it.textContent;
        uiScaleRoot
          .querySelectorAll(".dropdown-item")
          .forEach((el) => el.classList.toggle("selected", el === it));
      }
    }
    const recvRoot = document.getElementById("dropdown-receive");
    if (recvRoot) {
      const mode = state.settings.receiveMode === "ask" ? "ask" : "auto";
      recvRoot.dataset.value = mode;
      const it = recvRoot.querySelector(`.dropdown-item[data-value="${mode}"]`);
      if (it) {
        recvRoot.querySelector(".dropdown-selected").textContent =
          it.textContent;
        recvRoot
          .querySelectorAll(".dropdown-item")
          .forEach((el) => el.classList.toggle("selected", el === it));
      }
    }
    const sendModeRoot = document.getElementById("dropdown-sendmode");
    if (sendModeRoot) {
      const smode =
        state.settings.sendQueueMode === "simultaneous"
          ? "simultaneous"
          : "sequential";
      sendModeRoot.dataset.value = smode;
      const it = sendModeRoot.querySelector(
        `.dropdown-item[data-value="${smode}"]`,
      );
      if (it) {
        sendModeRoot.querySelector(".dropdown-selected").textContent =
          it.textContent;
        sendModeRoot
          .querySelectorAll(".dropdown-item")
          .forEach((el) => el.classList.toggle("selected", el === it));
      }
    }
    const speedRoot = document.getElementById("dropdown-speed");
    if (speedRoot) {
      const su = ["mbps", "mBps", "gBps", "gbps"].includes(
        state.settings.speedUnit,
      )
        ? state.settings.speedUnit
        : "mBps";
      speedRoot.dataset.value = su;
      const it = speedRoot.querySelector(`.dropdown-item[data-value="${su}"]`);
      if (it) {
        speedRoot.querySelector(".dropdown-selected").textContent =
          it.textContent;
        speedRoot
          .querySelectorAll(".dropdown-item")
          .forEach((el) => el.classList.toggle("selected", el === it));
      }
    }
  }
  // Swatch highlight follows the live accent — lives here (not in the
  // one-time binder) so opening the pane after a theme change marks the
  // right swatch without a remount.
  let isPresetColor = false;
  document.querySelectorAll("#settings-swatches .swatch").forEach((sw) => {
    if (
      state.settings?.accentColor &&
      sw.dataset.color.toLowerCase() ===
        state.settings.accentColor.toLowerCase()
    ) {
      sw.classList.add("active");
      isPresetColor = true;
    } else {
      sw.classList.remove("active");
    }
  });

  const customColorInput = document.getElementById("settings-custom-color");
  const customColorLabel = customColorInput?.closest(
    ".custom-color-picker-label",
  );
  if (customColorInput) {
    if (state.settings?.accentColor) {
      customColorInput.value = state.settings.accentColor;
    }
    if (customColorLabel) {
      customColorLabel.classList.toggle(
        "active",
        !isPresetColor && !!state.settings?.accentColor,
      );
    }
  }
}

function bindSettings() {
  const chunk = document.getElementById("setting-chunk");
  const chunkVal = document.getElementById("setting-chunk-val");
  const streams = document.getElementById("setting-streams");
  const streamsVal = document.getElementById("setting-streams-val");
  const warn = document.getElementById("setting-warn");
  const historyToggle = document.getElementById("setting-history");
  syncSettingsControls();
  bindEcoSecurity();
  chunk?.addEventListener("input", () => {
    if (chunkVal) chunkVal.textContent = chunk.value;
    window.lanbeam.settings.update({ chunkSizeMB: parseInt(chunk.value, 10) });
  });
  streams?.addEventListener("input", () => {
    if (streamsVal) streamsVal.textContent = streams.value;
    window.lanbeam.settings.update({
      maxParallelStreams: parseInt(streams.value, 10),
    });
  });

  const ddInput = document.getElementById("setting-downloaddir");
  const showDir = async (d) => {
    if (!ddInput) return;
    const def = await window.lanbeam.transfer.defaultDownloadDir();
    ddInput.value = d || def;
    ddInput.title = ddInput.value;
  };
  showDir(state.settings?.downloadDir);
  document
    .getElementById("setting-downloaddir-pick")
    ?.addEventListener("click", async () => {
      const before = state.settings?.downloadDir;
      const dir = await window.lanbeam.transfer.pickDownloadDir();
      if (dir && dir !== before) {
        state.settings.downloadDir = dir;
        toast("Incoming files will be saved to the new folder");
      }
      showDir(dir);
    });
  document
    .getElementById("setting-downloaddir-reset")
    ?.addEventListener("click", async () => {
      const def = await window.lanbeam.transfer.resetDownloadDir();
      state.settings.downloadDir = "";
      showDir(def);
      toast("Using default folder");
    });
  initCustomDropdown("dropdown-compression", (val) => {
    window.lanbeam.settings.update({ compressionMode: val });
  });
  initCustomDropdown("dropdown-font", (val) => {
    applyFont(val);
  });
  initCustomDropdown("dropdown-uiscale", (val) => {
    window.lanbeam.settings.update({ uiScale: val });
  });
  initCustomDropdown("dropdown-receive", (val) => {
    window.lanbeam.settings.update({
      receiveMode: val === "ask" ? "ask" : "auto",
    });
    toast(val === "ask" ? "Receiving: ask every time" : "Receiving: automatic");
  });
  initCustomDropdown("dropdown-sendmode", (val) => {
    window.lanbeam.settings.update({
      sendQueueMode: val === "simultaneous" ? "simultaneous" : "sequential",
    });
    toast(
      val === "simultaneous"
        ? "Multi-file: simultaneous (parallel)"
        : "Multi-file: sequential (one by one)",
    );
  });
  initCustomDropdown("dropdown-speed", (val) => {
    const labels = { mbps: "Mbps", mBps: "MB/s", gBps: "GB/s", gbps: "Gbps" };
    window.lanbeam.settings.update({ speedUnit: val });
    toast(`Speed shown in ${labels[val] || "MB/s"} — on the PC and your phone`);
  });
  document
    .getElementById("setting-floatnav")
    ?.addEventListener("change", (e) => {
      window.lanbeam.settings.update({ floatingNav: e.target.checked });
      applyNavMode(e.target.checked);
    });
  document
    .getElementById("setting-fullglass")
    ?.addEventListener("change", (e) => {
      const patch = { fullGlass: e.target.checked };
      if (e.target.checked) {
        patch.fullNeu = "off";
        const n = document.getElementById("setting-fullneu");
        if (n) n.checked = false;
        const nl = document.getElementById("setting-fullneu-light");
        if (nl) nl.checked = false;
        const nt = document.getElementById("setting-fullneu-trench-dark");
        if (nt) nt.checked = false;
        const ntl = document.getElementById("setting-fullneu-trench-light");
        if (ntl) ntl.checked = false;
        applyNeuMode("off");
      }
      window.lanbeam.settings.update(patch);
      applyGlassMode(e.target.checked);
    });
  document
    .getElementById("setting-fullneu")
    ?.addEventListener("change", (e) => {
      const mode = e.target.checked ? "dark" : "off";
      const patch = { fullNeu: mode };
      if (e.target.checked) {
        const l = document.getElementById("setting-fullneu-light");
        if (l) l.checked = false;
        const t = document.getElementById("setting-fullneu-trench-dark");
        if (t) t.checked = false;
        const tl = document.getElementById("setting-fullneu-trench-light");
        if (tl) tl.checked = false;
        patch.fullGlass = false;
        const g = document.getElementById("setting-fullglass");
        if (g) g.checked = false;
        applyGlassMode(false);
      }
      window.lanbeam.settings.update(patch);
      applyNeuMode(mode);
    });
  document
    .getElementById("setting-fullneu-light")
    ?.addEventListener("change", (e) => {
      const mode = e.target.checked ? "light" : "off";
      const patch = { fullNeu: mode };
      if (e.target.checked) {
        const d = document.getElementById("setting-fullneu");
        if (d) d.checked = false;
        const t = document.getElementById("setting-fullneu-trench-dark");
        if (t) t.checked = false;
        const tl = document.getElementById("setting-fullneu-trench-light");
        if (tl) tl.checked = false;
        patch.fullGlass = false;
        const g = document.getElementById("setting-fullglass");
        if (g) g.checked = false;
        applyGlassMode(false);
      }
      window.lanbeam.settings.update(patch);
      applyNeuMode(mode);
    });
  document
    .getElementById("setting-fullneu-trench-dark")
    ?.addEventListener("change", (e) => {
      const mode = e.target.checked ? "trench-dark" : "off";
      const patch = { fullNeu: mode };
      if (e.target.checked) {
        for (const id of [
          "setting-fullneu",
          "setting-fullneu-light",
          "setting-fullneu-trench-light",
          "setting-fullglass",
        ]) {
          const el = document.getElementById(id);
          if (el) el.checked = false;
        }
        patch.fullGlass = false;
        applyGlassMode(false);
      }
      window.lanbeam.settings.update(patch);
      applyNeuMode(mode);
    });
  document
    .getElementById("setting-fullneu-trench-light")
    ?.addEventListener("change", (e) => {
      const mode = e.target.checked ? "trench-light" : "off";
      const patch = { fullNeu: mode };
      if (e.target.checked) {
        for (const id of [
          "setting-fullneu",
          "setting-fullneu-light",
          "setting-fullneu-trench-dark",
          "setting-fullglass",
        ]) {
          const el = document.getElementById(id);
          if (el) el.checked = false;
        }
        patch.fullGlass = false;
        applyGlassMode(false);
      }
      window.lanbeam.settings.update(patch);
      applyNeuMode(mode);
    });
  warn?.addEventListener("change", () => {
    window.lanbeam.settings.update({ warnOnSlowWifi: warn.checked });
  });
  historyToggle?.addEventListener("change", () => {
    const show = historyToggle.checked;
    window.lanbeam.settings.update({ showHistory: show });
    updateHistoryNav(show);
  });

  // Settings swatches: click listeners only (the active highlight is
  // synced by syncSettingsControls on every open).
  const settingsSwatches = document.querySelectorAll(
    "#settings-swatches .swatch",
  );
  settingsSwatches.forEach((sw) => {
    sw.addEventListener("click", () =>
      applyAccent(sw.dataset.color || "#00E5FF", settingsSwatches),
    );
  });

  // Settings custom color picker from gradient
  const customColorInput = document.getElementById("settings-custom-color");
  if (customColorInput) {
    customColorInput.addEventListener("input", (e) => {
      const col = e.target.value;
      if (col) {
        applyAccent(col, settingsSwatches);
      }
    });
    customColorInput.addEventListener("change", (e) => {
      const col = e.target.value;
      if (col) {
        applyAccent(col, settingsSwatches);
      }
    });
  }

  // Benchmark
  const benchRun = document.getElementById("bench-run");
  const benchResults = document.getElementById("bench-results");
  if (benchRun && benchResults) {
    benchRun.addEventListener("click", async () => {
      benchRun.disabled = true;
      benchRun.textContent = "Running…";
      try {
        const results = await window.lanbeam.benchmark.run();
        renderBenchResults(results);
      } catch (err) {
        benchResults.innerHTML = `<div class="bench-row">Error: ${escapeHtml(err.message)}</div>`;
      } finally {
        benchRun.disabled = false;
        benchRun.textContent = "Run benchmark";
      }
    });
  }
}

function renderBenchResults(results) {
  const host = document.getElementById("bench-results");
  if (!host) return;
  host.innerHTML = results
    .map(
      (r) => `
    <div class="bench-row">
      <strong>${r.spec.label}</strong> — baseline ${r.baselineThroughputMbps.toFixed(1)} Mbps · optimized ${r.optimizedThroughputMbps.toFixed(1)} Mbps · uplift ${r.upliftPct.toFixed(1)}% · integrity ${r.integrityOk ? "OK" : "FAIL"} · CPU ${r.cpuUsagePct.toFixed(0)}%
    </div>
  `,
    )
    .join("");
}

function applyAccent(color, swatchEls) {
  // Recompute soft variants from the hex. Every glow/badge/status in the app
  // derives from --accent-rgb, so switching theme re-tints the WHOLE palette
  // (no leftover cyan/green glows from the old hardcoded shadows).
  applyThemeVars(color, state.settings?.fontChoice);
  // Cache the precomputed rgb string too — the <head> anti-FOUC script is
  // kept dependency-free and just sets the vars it finds.
  const rgb = hexToRgb(color);
  writeCachedTheme({
    a: color,
    r: rgb ? `${rgb.r}, ${rgb.g}, ${rgb.b}` : null,
  });
  let matchedPreset = false;
  (swatchEls || []).forEach((sw) => {
    const isMatch = sw.dataset.color.toLowerCase() === color.toLowerCase();
    sw.classList.toggle("active", isMatch);
    if (isMatch) matchedPreset = true;
  });
  const customColorInput = document.getElementById("settings-custom-color");
  const customColorLabel = customColorInput?.closest(
    ".custom-color-picker-label",
  );
  if (customColorInput) customColorInput.value = color;
  if (customColorLabel)
    customColorLabel.classList.toggle("active", !matchedPreset);
  window.lanbeam?.settings?.update?.({ accentColor: color });
  // The QR magnifier cursor is a data-URI SVG — CSS data URIs cannot read
  // var(--accent-color), so it is rebuilt here on every accent change.
  applyQrCursor();
}

// Brand-tinted magnifier cursor for the QR card. The stylesheet ships a
// hardcoded-cyan fallback; this rewrites it as an INLINE style using the
// live --accent-color, so the glass follows the user's theme instead of
// staying boot-time blue forever. Purely cosmetic — zero behaviour change.
function applyQrCursor() {
  const frames = document.querySelectorAll(".qr-frame");
  if (!frames.length) return;
  let accent = "";
  try {
    accent = (
      getComputedStyle(document.documentElement).getPropertyValue(
        "--accent-color",
      ) || ""
    ).trim();
  } catch {}
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accent)) accent = "#00E5FF";
  const rgb = hexToRgb(accent) || { r: 0, g: 229, b: 255 };
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='26' height='26' viewBox='0 0 26 26'>` +
    `<circle cx='11' cy='11' r='6.5' fill='rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.08)' stroke='${accent}' stroke-width='1.8'/>` +
    `<line x1='15.8' y1='15.8' x2='21.5' y2='21.5' stroke='${accent}' stroke-width='1.8' stroke-linecap='round'/>` +
    `</svg>`;
  const cursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 11 11, zoom-in`;
  frames.forEach((f) => {
    f.style.cursor = cursor;
  });
}

function hexToRgb(hex) {
  const m = hex
    .replace("#", "")
    .match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return null;
  return {
    r: parseInt(m[1], 16),
    g: parseInt(m[2], 16),
    b: parseInt(m[3], 16),
  };
}

// ---------------------------------------------------------------------------
// Sparkline rendering (SVG polyline + soft area fill)
// ---------------------------------------------------------------------------
function renderSparkline(values) {
  const svg = document.getElementById("sparkline");
  if (!svg) return;
  if (!values || !values.length) {
    svg.innerHTML = "";
    return;
  }
  const w = 100,
    h = 30,
    pad = 2;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const step = (w - pad * 2) / Math.max(1, values.length - 1);
  const points = values.map((v, i) => {
    const x = pad + i * step;
    const y = pad + (h - pad * 2) * (1 - (v - min) / range);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const rgb = hexToRgb(
    getComputedStyle(document.documentElement)
      .getPropertyValue("--accent-color")
      .trim() || "#00E5FF",
  );
  const stroke = rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : "#00E5FF";
  const fillId = "spark-grad";
  svg.innerHTML = `
    <defs>
      <linearGradient id="${fillId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${stroke}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="${stroke}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <polygon points="${pad},${h - pad} ${points.join(" ")} ${w - pad},${h - pad}" fill="url(#${fillId})"/>
    <polyline points="${points.join(" ")}" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
  `;
}

// ---------------------------------------------------------------------------
// Transfer-complete toast popup
// ---------------------------------------------------------------------------
// When a transfer finishes, we show a small card in the bottom-right corner
// that auto-dismisses after 5 seconds. The card offers Open / Open-folder
// actions and a Close button. Multiple transfers are catered for: each gets
// its own toast that stacks vertically (column-reverse so the newest lands
// at the bottom, closest to the user's eye). Hover pauses the auto-dismiss
// countdown; clicking any action or Close dismisses the toast immediately.
// ---------------------------------------------------------------------------
const TOAST_AUTO_DISMISS_MS = 5000;
let _toastsStack = null;

function _ensureToastsStack() {
  if (_toastsStack && document.body.contains(_toastsStack)) return _toastsStack;
  const stack = document.createElement("div");
  stack.className = "toasts-stack";
  stack.setAttribute("aria-live", "polite");
  stack.setAttribute("aria-atomic", "true");
  document.body.appendChild(stack);
  _toastsStack = stack;
  return stack;
}

const TOAST_ICON_DONE =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
const TOAST_ICON_FAIL =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
const TOAST_ICON_OPEN =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
const TOAST_ICON_FOLDER =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
const TOAST_ICON_HISTORY =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
const TOAST_ICON_CLOSE =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

/**
 * Show a transfer-complete toast.
 * @param {object} r - The TransferComplete payload (must include the full
 *                     history-entry fields: fileName, fileSize, direction,
 *                     peerName, filePath, averageThroughputMbps, integrityOk).
 */

// ---------------------------------------------------------------------------
// Transfer completion sound -- synthesised via Web Audio API, no external
// file needed. Plays a brief two-tone chime only when the window is out of
// focus (document.hidden). Silently skips if AudioContext is unavailable.
// ---------------------------------------------------------------------------
function playTransferCompleteSound() {
  try {
    if (!window.AudioContext && !window.webkitAudioContext) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    const now = ctx.currentTime;
    [
      [880, 0, 0.12],
      [1320, 0.13, 0.22],
    ].forEach(function (spec) {
      const freq = spec[0],
        start = spec[1],
        end = spec[2];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0, now + start);
      gain.gain.linearRampToValueAtTime(0.18, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + end);
    });
    setTimeout(function () {
      try {
        ctx.close();
      } catch (e) {}
    }, 600);
  } catch (e) {}
}

function showCompletionToast(r) {
  if (!r || typeof r !== "object") return;
  const fileName = r.fileName || "File";
  const filePath = r.filePath && r.filePath.length ? r.filePath : fileName;
  const direction = r.direction === "out" ? "out" : "in";
  const peerName = r.peerName || "Unknown device";
  const integrityOk = r.integrityOk === true;
  const throughput =
    typeof r.averageThroughputMbps === "number" &&
    isFinite(r.averageThroughputMbps)
      ? r.averageThroughputMbps
      : 0;
  const sizeStr = formatBytes(r.fileSize || r.bytesTransferred || 0);
  const speedStr = formatSpeed(throughput);
  const dirStr = direction === "in" ? "Received from" : "Sent to";
  // Outgoing (PC→phone): the file already lives on this PC — "Open" / "Folder"
  // are pointless for the user who just picked it. The only useful action is
  // reviewing the record, so the card gets a single "Go to History" button.
  // Incoming keeps Open / Folder — the file is genuinely new to this machine.
  const isOut = direction === "out";
  const actionsHtml = isOut
    ? `<button class="toast-action-btn toast-action-btn-primary" data-toast-action="history" data-tip="Go to History">${TOAST_ICON_HISTORY}<span>Go to History</span></button>`
    : `<button class="toast-action-btn toast-action-btn-primary" data-toast-action="open" data-tip="Open file">${TOAST_ICON_OPEN}<span>Open</span></button>
      <button class="toast-action-btn" data-toast-action="folder" data-tip="Show in folder">${TOAST_ICON_FOLDER}<span>Folder</span></button>`;

  const stack = _ensureToastsStack();
  const card = document.createElement("div");
  card.className = "toast-card" + (integrityOk ? "" : " fail");
  card.setAttribute("role", "status");
  card.innerHTML = `
    <div class="toast-card-head">
      <div class="toast-card-icon">${integrityOk ? TOAST_ICON_DONE : TOAST_ICON_FAIL}</div>
      <div class="toast-card-body">
        <div class="toast-card-title">${integrityOk ? "Transfer complete" : "Transfer failed"}</div>
        <div class="toast-card-name">${escapeHtml(fileName)}</div>
        <div class="toast-card-meta">
          <span>${escapeHtml(dirStr)} ${escapeHtml(peerName)}</span>
          <span class="sep">·</span>
          <span>${sizeStr}</span>
          <span class="sep">·</span>
          <span class="speed">${speedStr.value} ${speedStr.unit}</span>
          <span class="sep">·</span>
          <span class="${integrityOk ? "ok" : "bad"}">${integrityOk ? "✓ Verified" : "✗ Failed"}</span>
        </div>
      </div>
      <button class="toast-close-btn" data-toast-action="close" data-tip="Dismiss" aria-label="Dismiss">${TOAST_ICON_CLOSE}</button>
    </div>
    <div class="toast-card-actions">
      ${actionsHtml}
    </div>
    <div class="toast-progress-track"><div class="toast-progress-fill"></div></div>
  `;

  // Auto-dismiss countdown state — implemented with rAF for smoothness and
  // pause-on-hover. We track remaining ms and a startedAt timestamp so the
  // bar always reflects the true remaining time.
  let remainingMs = TOAST_AUTO_DISMISS_MS;
  let rafHandle = null;
  let lastTickAt = 0;
  let paused = false;
  let dismissed = false;
  const fillEl = card.querySelector(".toast-progress-fill");
  // Sync the bar's transition duration to the remaining time.
  const syncBar = (ms) => {
    if (!fillEl) return;
    const pct = Math.max(0, Math.min(1, ms / TOAST_AUTO_DISMISS_MS));
    fillEl.style.transition = "none";
    fillEl.style.transform = `scaleX(${pct})`;
    // Force reflow so the next transition kicks in cleanly.
    void fillEl.offsetWidth;
  };
  const animateDown = (ms) => {
    syncBar(ms);
    if (ms <= 0) {
      dismiss();
      return;
    }
    fillEl.style.transition = `transform ${ms}ms linear`;
    fillEl.style.transform = "scaleX(0)";
  };
  const tick = (now) => {
    if (dismissed) return;
    if (paused) {
      lastTickAt = now;
      rafHandle = requestAnimationFrame(tick);
      return;
    }
    const dt = lastTickAt ? now - lastTickAt : 0;
    lastTickAt = now;
    remainingMs -= dt;
    if (remainingMs <= 0) {
      remainingMs = 0;
      syncBar(0);
      dismiss();
      return;
    }
    syncBar(remainingMs);
    rafHandle = requestAnimationFrame(tick);
  };
  const startCountdown = () => {
    if (rafHandle) cancelAnimationFrame(rafHandle);
    lastTickAt = 0;
    rafHandle = requestAnimationFrame(tick);
  };
  const pauseCountdown = () => {
    paused = true;
    if (rafHandle) {
      cancelAnimationFrame(rafHandle);
      rafHandle = null;
    }
    // Freeze the bar where it is.
    if (fillEl) {
      const computed = getComputedStyle(fillEl).transform;
      fillEl.style.transition = "none";
      fillEl.style.transform = computed;
    }
  };
  const resumeCountdown = () => {
    paused = false;
    lastTickAt = 0;
    // Re-start the smooth countdown from the remaining time.
    animateDown(remainingMs);
    rafHandle = requestAnimationFrame(tick);
  };

  function dismiss() {
    if (dismissed) return;
    dismissed = true;
    if (rafHandle) {
      cancelAnimationFrame(rafHandle);
      rafHandle = null;
    }
    card.classList.add("hiding");
    card.classList.remove("show");
    setTimeout(() => {
      try {
        card.remove();
      } catch {}
      // If the stack is empty, remove it so it doesn't capture pointer events
      // or interfere with subsequent renders.
      if (_toastsStack && _toastsStack.children.length === 0) {
        try {
          _toastsStack.remove();
        } catch {}
        _toastsStack = null;
      }
    }, 260);
  }

  // Wire action buttons.
  const openBtn = card.querySelector('[data-toast-action="open"]');
  const folderBtn = card.querySelector('[data-toast-action="folder"]');
  const closeBtn = card.querySelector('[data-toast-action="close"]');

  const onOpen = async () => {
    const ok = await window.lanbeam.history.openFile(filePath);
    if (!ok) {
      showModalAlert({
        title: "File not found",
        message:
          "The file may have been moved, renamed, or deleted since the transfer.",
        kind: "warn",
        confirmText: "Got it",
      });
    } else {
      dismiss();
    }
  };
  const onFolder = async () => {
    const ok = await window.lanbeam.history.showInFolder(filePath);
    if (!ok) {
      showModalAlert({
        title: "File not found",
        message:
          "The file doesn't exist on disk anymore — it may have been moved, renamed, or deleted since the transfer.",
        kind: "warn",
        confirmText: "Got it",
      });
    } else {
      dismiss();
    }
  };

  openBtn?.addEventListener("click", onOpen);
  folderBtn?.addEventListener("click", onFolder);
  closeBtn?.addEventListener("click", () => dismiss());
  // Sent-to-phone cards: jump straight to the History view.
  card
    .querySelector('[data-toast-action="history"]')
    ?.addEventListener("click", () => {
      dismiss();
      renderView("history");
    });

  // Hover pauses the countdown; mouse-leave resumes.
  card.addEventListener("mouseenter", pauseCountdown);
  card.addEventListener("mouseleave", resumeCountdown);
  // Focus (keyboard users) also pauses.
  card.addEventListener("focusin", pauseCountdown);
  card.addEventListener("focusout", resumeCountdown);

  // Stack the card and trigger the show transition.
  stack.appendChild(card);
  // Force a layout so the initial transform applies, then start the show.
  requestAnimationFrame(() => {
    card.classList.add("show");
    // Start the countdown once the show animation has begun.
    requestAnimationFrame(() => {
      // Initialize the bar at full and animate it down across the full
      // duration. The rAF tick loop also syncs to remaining time on each
      // frame, so hover-pause / resume naturally work.
      animateDown(remainingMs);
      lastTickAt = 0;
      rafHandle = requestAnimationFrame(tick);
    });
  });
}

// ---------------------------------------------------------------------------
// Transfer event handling
// ---------------------------------------------------------------------------
function bindTransferEvents() {
  document.addEventListener("click", async (e) => {
    const b =
      e.target.closest && e.target.closest("#transfer-cancel, #float-cancel");
    if (!b || !state.currentTransferId) return;
    if (b.disabled) return;
    b.disabled = true;
    document
      .querySelectorAll("#transfer-cancel, #float-cancel")
      .forEach((x) => {
        x.disabled = true;
        x.textContent = "Cancelling…";
      });
    const fs_ = document.getElementById("ft-stats");
    if (fs_) fs_.textContent = "Cancelling…";
    state.cancellingId = state.currentTransferId;
    const st = document.getElementById("progress-stats");
    if (st) st.textContent = "Cancelling…";
    try {
      await window.lanbeam.transfer.cancel(state.currentTransferId);
    } catch {
      _resetCancelBtn();
    }
  });
  window.lanbeam.transfer.onEvent((ev) => {
    if (ev.type === "inbound:progress" || ev.type === "outbound:progress") {
      state.currentTransferId = ev.transferId;
      if (ev.transferId === state.cancellingId) return; // keep the "Cancelling…" UI steady
      updateTransferCard(
        ev.progress,
        ev.type === "outbound:progress" ? "out" : "in",
      );
    } else if (
      ev.type === "inbound:complete" ||
      ev.type === "outbound:complete"
    ) {
      finalizeTransferCard(ev.result);
      // The orchestrator now emits the full history-entry payload (fileName,
      // filePath, direction, peerName, startedAt, completedAt, ...). So
      // prepending `ev.result` keeps state.history consistent with the store.
      state.history = [ev.result, ...state.history];
      state.historyRev = (state.historyRev || 0) + 1;
      if (state.view === "history") renderHistory();
      // Surface the new file as a self-dismissing toast with Open / Folder
      // actions so the user can act on it without having to navigate to
      // the History view. Multiple transfers stack vertically.
      showCompletionToast(ev.result);
      // Play completion chime when window is hidden/backgrounded
      playTransferCompleteSound();
      // Unblock sequential queue. Also track in _completedTids so waitForTransfer
      // resolves instantly if the event raced ahead of resolver registration.
      {
        const _tid = (ev.result && ev.result.fileId) || ev.transferId;
        if (_tid) {
          if (!state._completedTids) state._completedTids = new Set();
          state._completedTids.add(_tid);
        }
        if (state._seqResolvers && _tid) {
          const _res = state._seqResolvers.get(_tid);
          if (_res) {
            _res(true);
            state._seqResolvers.delete(_tid);
          }
        }
      }
    } else if (ev.type === "inbound:failed" || ev.type === "outbound:failed") {
      failTransferCard(ev.error, ev.transferId);
      // Unblock sequential queue on failure so remaining files can proceed
      {
        const _ftid = ev.transferId;
        if (_ftid) {
          if (!state._completedTids) state._completedTids = new Set();
          state._completedTids.add(_ftid);
        }
        if (state._seqResolvers && _ftid) {
          const _fres = state._seqResolvers.get(_ftid);
          if (_fres) {
            _fres(false);
            state._seqResolvers.delete(_ftid);
          }
        }
      }
    } else if (ev.type === "inbound:accept-request") {
      // receiveMode 'ask' → the desktop user decides: pop the Accept /
      // Decline card and answer the held /api/transfer/start through IPC.
      // 'auto' (default) → the server already accepted; just acknowledge.
      if (state.settings?.receiveMode === "ask") {
        showApprovalCard(ev);
      } else {
        toast(
          `Receiving ${ev.fileName || "file"} from ${ev.peerName || "device"}`,
        );
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Approval card — receiveMode 'ask'. A paired device wants to send a file;
// nothing moves until this card is answered. Accept/Decline resolves the
// phone's held /api/transfer/start request through transfer.respond IPC.
// ---------------------------------------------------------------------------
let _approveOverlay = null;

function showApprovalCard(ev) {
  if (_approveOverlay) {
    try {
      _approveOverlay.remove();
    } catch {}
    _approveOverlay = null;
  }
  const overlay = document.createElement("div");
  overlay.className = "approve-overlay";
  overlay.setAttribute("role", "alertdialog");
  overlay.setAttribute("aria-modal", "true");
  const kindIcon =
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';
  const sizeStr = ev.fileSize ? formatBytes(ev.fileSize) : "";
  overlay.innerHTML = `
    <div class="approve-card">
      <div class="approve-head">
        <div class="approve-icon">${kindIcon}</div>
        <div class="approve-text">
          <div class="approve-title">Incoming transfer</div>
          <div class="approve-sub">${escapeHtml(ev.peerName || "A paired device")} wants to send ${sizeStr ? escapeHtml(sizeStr) + " " : ""}to this PC</div>
        </div>
      </div>
      <div class="approve-file">${escapeHtml(ev.fileName || "file")}</div>
      <div class="approve-actions">
        <button type="button" class="approve-btn decline" data-approve="0">Decline</button>
        <button type="button" class="approve-btn accept" data-approve="1">Accept</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  _approveOverlay = overlay;
  const answer = (accepted) => {
    overlay.classList.remove("open");
    setTimeout(() => {
      try {
        overlay.remove();
      } catch {}
    }, 180);
    if (_approveOverlay === overlay) _approveOverlay = null;
    document.removeEventListener("keydown", onKey);
    try {
      window.lanbeam?.transfer?.respond?.(ev.requestId, accepted);
    } catch {}
    if (!accepted) toast("Transfer declined");
  };
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      answer(false);
    } else if (e.key === "Enter") {
      e.preventDefault();
      answer(true);
    }
  };
  overlay.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-approve]");
    if (btn) answer(btn.getAttribute("data-approve") === "1");
  });
  document.addEventListener("keydown", onKey);
  requestAnimationFrame(() => {
    overlay.classList.add("open");
    overlay.querySelector('[data-approve="1"]')?.focus();
  });
}

function renderSparklineToSvg(svg, values, tid) {
  if (!svg) return;
  if (!values || !values.length) {
    svg.innerHTML = "";
    return;
  }
  const w = 100,
    h = 30,
    pad = 2;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const step = (w - pad * 2) / Math.max(1, values.length - 1);
  const points = values.map((v, i) => {
    const x = pad + i * step;
    const y = pad + (h - pad * 2) * (1 - (v - min) / range);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const rgb = hexToRgb(
    getComputedStyle(document.documentElement)
      .getPropertyValue("--accent-color")
      .trim() || "#00E5FF",
  );
  const stroke = rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : "#00E5FF";
  const fillId = "spark-grad-" + tid;
  svg.innerHTML = `
    <defs>
      <linearGradient id="${fillId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${stroke}" stop-opacity="0.45"/>
        <stop offset="100%" stop-color="${stroke}" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <polygon points="${pad},${h - pad} ${points.join(" ")} ${w - pad},${h - pad}" fill="url(#${fillId})"/>
    <polyline points="${points.join(" ")}" fill="none" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>
  `;
}

function isVideoFileName(fileName) {
  return /\.(mp4|mkv|mov|avi|webm|flv|wmv|m4v|3gp|ts)$/i.test(fileName || "");
}

function getTransferCardIconSvg(fileName, tid) {
  if (isVideoFileName(fileName)) {
    return `<svg class="transfer-file-icon" id="ticon-${tid}" viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M19.5617 7C19.7904 5.69523 18.7863 4.5 17.4617 4.5H6.53788C5.21323 4.5 4.20922 5.69523 4.43784 7"></path>
        <path d="M17.4999 4.5C17.5283 4.24092 17.5425 4.11135 17.5427 4.00435C17.545 2.98072 16.7739 2.12064 15.7561 2.01142C15.6497 2 15.5194 2 15.2588 2H8.74099C8.48035 2 8.35002 2 8.24362 2.01142C7.22584 2.12064 6.45481 2.98072 6.45704 4.00434C6.45727 4.11135 6.47146 4.2409 6.49983 4.5"></path>
        <path d="M21.1935 16.793C20.8437 19.2739 20.6689 20.5143 19.7717 21.2572C18.8745 22 17.5512 22 14.9046 22H9.09536C6.44881 22 5.12553 22 4.22834 21.2572C3.33115 20.5143 3.15626 19.2739 2.80648 16.793L2.38351 13.793C1.93748 10.6294 1.71447 9.04765 2.66232 8.02383C3.61017 7 5.29758 7 8.67239 7H15.3276C18.7024 7 20.3898 7 21.3377 8.02383C22.0865 8.83268 22.1045 9.98979 21.8592 12" stroke-linecap="round"></path>
        <path d="M14.5812 13.6159C15.1396 13.9621 15.1396 14.8582 14.5812 15.2044L11.2096 17.2945C10.6669 17.6309 10 17.1931 10 16.5003L10 12.32C10 11.6273 10.6669 11.1894 11.2096 11.5258L14.5812 13.6159Z"></path>
      </svg>`;
  }
  return `<svg class="transfer-file-icon" id="ticon-${tid}" viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="2"/>
        <polygon points="10,9 16,12 10,15" fill="currentColor" stroke="none"/>
      </svg>`;
}

function _createCardElement(tid, direction = "in", fileName = "") {
  const card = document.createElement("div");
  card.className = "transfer-card";
  card.id = `tcard-${tid}`;
  card.dataset.tid = tid;
  card.dataset.direction = direction;
  card.innerHTML = `
    <div class="transfer-info">
      ${getTransferCardIconSvg(fileName, tid)}
      <div class="transfer-text">
        <div class="transfer-name" id="tname-${tid}">—</div>
        <div class="transfer-meta" id="tmeta-${tid}">— · —</div>
      </div>
    </div>
    <div class="transfer-progress">
      <div class="progress-bar">
        <div class="progress-fill" id="tfill-${tid}" style="width:0%"></div>
      </div>
      <div class="progress-stats" id="tstats-${tid}">0% · 0 / 0 · ETA —</div>
    </div>
    <div class="transfer-speed">
      <div class="speed-readout">
        <span class="speed-value" id="tspeed-${tid}">0.0</span>
        <span class="speed-unit" id="tunit-${tid}">Mbps</span>
      </div>
      <div class="speed-label">Current speed</div>
      <svg class="speed-sparkline" id="tspark-${tid}" viewBox="0 0 100 30" preserveAspectRatio="none"></svg>
    </div>
    <div class="transfer-actions">
      <button type="button" class="ghost-btn transfer-cancel-btn" data-tid="${escapeHtml(tid)}">Cancel transfer</button>
    </div>`;

  const cancelBtn = card.querySelector(".transfer-cancel-btn");
  if (cancelBtn) {
    cancelBtn.addEventListener("click", async () => {
      cancelBtn.disabled = true;
      cancelBtn.textContent = "Cancelling…";
      const stats = card.querySelector(`#tstats-${tid}`);
      if (stats) stats.textContent = "Cancelling…";
      try {
        await window.lanbeam.transfer.cancel(tid);
      } catch {
        cancelBtn.disabled = false;
        cancelBtn.textContent = "Cancel transfer";
      }
    });
  }
  return card;
}

function updateTransferCard(p, direction = "in") {
  const tid = p.fileId || state.currentTransferId || "active";
  updateFloatCard(p, direction);
  const section = document.getElementById("transfer-section");
  if (!section) return;

  section.style.display = "flex";
  let card = document.getElementById(`tcard-${tid}`);
  if (!card) {
    card = _createCardElement(tid, direction, p.fileName);
    section.appendChild(card);
    requestAnimationFrame(() =>
      card.scrollIntoView({ behavior: "smooth", block: "nearest" }),
    );
  }

  if (p.fileName) {
    const nameEl = card.querySelector(`#tname-${tid}`);
    if (nameEl) nameEl.textContent = p.fileName;
    const oldIcon = card.querySelector(`#ticon-${tid}`);
    if (oldIcon && isVideoFileName(p.fileName)) {
      const parent = oldIcon.parentElement;
      if (parent) {
        const temp = document.createElement("div");
        temp.innerHTML = getTransferCardIconSvg(p.fileName, tid);
        const newIcon = temp.firstElementChild;
        if (newIcon) parent.replaceChild(newIcon, oldIcon);
      }
    }
  }
  const metaEl = card.querySelector(`#tmeta-${tid}`);
  if (metaEl) {
    const peer = p.peerName || "Remote device";
    const totalSize = p.totalBytes > 0 ? formatBytes(p.totalBytes) : "—";
    metaEl.textContent = `${totalSize} · ${direction === "out" ? "\u2192 to" : "\u2190 from"} ${peer}`;
  }
  const pct = p.totalBytes > 0 ? (p.bytesTransferred / p.totalBytes) * 100 : 0;
  const fill = card.querySelector(`#tfill-${tid}`);
  if (fill) fill.style.width = `${Math.min(100, pct).toFixed(1)}%`;
  const stats = card.querySelector(`#tstats-${tid}`);
  if (stats) {
    stats.textContent = p.stalled
      ? `${Math.min(100, pct).toFixed(0)}% · ${formatBytes(p.bytesTransferred)} / ${formatBytes(p.totalBytes)} · Paused — waiting to reconnect`
      : `${Math.min(100, pct).toFixed(0)}% · ${formatBytes(p.bytesTransferred)} / ${formatBytes(p.totalBytes)} · ETA ${formatEta(p.etaMs)}`;
    if (!(p.bytesTransferred > 0)) {
      stats.textContent =
        direction === "out"
          ? "Staged · waiting for receiver…"
          : "Preparing · waiting for first data…";
    }
  }
  const speedVal = card.querySelector(`#tspeed-${tid}`);
  const speedUnit = card.querySelector(`#tunit-${tid}`);
  const { value, unit } = formatSpeed(p.throughputMbps);
  if (speedVal) speedVal.textContent = value;
  if (speedUnit) speedUnit.textContent = unit;

  const sparkEl = card.querySelector(`#tspark-${tid}`);
  if (sparkEl) {
    renderSparklineToSvg(sparkEl, p.sparkline?.slice(-30) || [], tid);
  }
  state.currentTransfer = p;
}

// ---------------------------------------------------------------------------
// Floating transfer card — mirrors the active transfer on every section
// except Home (where the full card already lives).
// ---------------------------------------------------------------------------
let _floatHideT = null;
function _ensureFloat() {
  let el = document.getElementById("float-transfer");
  if (el) return el;
  el = document.createElement("div");
  el.id = "float-transfer";
  el.className = "float-transfer";
  el.hidden = true;
  el.innerHTML = `
    <div class="transfer-info">
      <span class="float-icon-wrap">${getTransferCardIconSvg("file", "float")}</span>
      <div class="transfer-text">
        <div class="transfer-name" id="ft-name">—</div>
        <div class="transfer-meta" id="ft-meta">— · —</div>
      </div>
    </div>
    <div class="transfer-progress">
      <div class="progress-bar">
        <div class="progress-fill" id="ft-fill" style="width:0%"></div>
      </div>
      <div class="progress-stats" id="ft-stats">0% · 0 / 0 · ETA —</div>
    </div>
    <div class="transfer-speed">
      <div class="speed-readout">
        <span class="speed-value" id="ft-speed">0.0</span>
        <span class="speed-unit" id="ft-unit">Mbps</span>
      </div>
      <div class="speed-label">Speed</div>
      <svg class="speed-sparkline" id="ft-spark" viewBox="0 0 100 30" preserveAspectRatio="none"></svg>
    </div>`;
  document.body.appendChild(el);
  return el;
}
function _floatShow(show) {
  const el = _ensureFloat();
  el.hidden = !(show && state.view !== "home");
}
function updateFloatCard(p, direction) {
  if (_floatHideT) {
    clearTimeout(_floatHideT);
    _floatHideT = null;
  }
  const el = _ensureFloat();
  state.floatActive = true;
  const pct =
    p.totalBytes > 0
      ? Math.min(100, (p.bytesTransferred / p.totalBytes) * 100)
      : 0;

  if (p.fileName) {
    const nameEl = el.querySelector("#ft-name");
    if (nameEl) nameEl.textContent = p.fileName;
    const iconWrap = el.querySelector(".float-icon-wrap");
    if (iconWrap) {
      iconWrap.innerHTML = getTransferCardIconSvg(p.fileName, "float");
    }
  }

  const metaEl = el.querySelector("#ft-meta");
  if (metaEl) {
    const peer = p.peerName || "Remote device";
    const totalSize = p.totalBytes > 0 ? formatBytes(p.totalBytes) : "—";
    metaEl.textContent = `${totalSize} · ${direction === "out" ? "\u2192 to" : "\u2190 from"} ${peer}`;
  }

  const fill = el.querySelector("#ft-fill");
  if (fill) fill.style.width = `${pct.toFixed(1)}%`;

  const stats = el.querySelector("#ft-stats");
  if (stats) {
    if (p.stalled) {
      stats.textContent = `${pct.toFixed(0)}% · ${formatBytes(p.bytesTransferred)} / ${formatBytes(p.totalBytes)} · Paused — reconnecting`;
    } else if (p.bytesTransferred > 0) {
      stats.textContent = `${pct.toFixed(0)}% · ${formatBytes(p.bytesTransferred)} / ${formatBytes(p.totalBytes)} · ETA ${formatEta(p.etaMs)}`;
    } else {
      stats.textContent =
        direction === "out"
          ? "Staged · waiting for receiver…"
          : "Preparing · waiting for data…";
    }
  }

  const sp = formatSpeed(p.throughputMbps);
  const speedVal = el.querySelector("#ft-speed");
  const speedUnit = el.querySelector("#ft-unit");
  if (speedVal) speedVal.textContent = sp.value;
  if (speedUnit) speedUnit.textContent = sp.unit;

  const sparkEl = el.querySelector("#ft-spark");
  if (sparkEl && p.sparkline) {
    renderSparklineToSvg(sparkEl, p.sparkline.slice(-30), "float");
  }

  _floatShow(true);
}
function endFloatCard(text, hideMs, full) {
  const el = document.getElementById("float-transfer");
  if (!el) return;
  if (text) {
    const stats = el.querySelector("#ft-stats");
    if (stats) stats.textContent = text;
  }
  if (full) {
    const fill = el.querySelector("#ft-fill");
    if (fill) fill.style.width = "100%";
  }
  if (_floatHideT) clearTimeout(_floatHideT);
  _floatHideT = setTimeout(() => {
    state.floatActive = false;
    el.hidden = true;
  }, hideMs);
}

let hideTransferTimeout = null;

function _resetCancelBtn() {
  const b = document.getElementById("transfer-cancel");
  if (b) {
    b.disabled = false;
    b.textContent = "Cancel transfer";
    b.style.display = "";
  }
  const fb = document.getElementById("float-cancel");
  if (fb) {
    fb.disabled = false;
    fb.textContent = "Cancel";
    fb.style.display = "";
  }
  state.cancellingId = null;
}
function _hideCancelBtn() {
  const b = document.getElementById("transfer-cancel");
  if (b) b.style.display = "none";
  state.cancellingId = null;
}

function finalizeTransferCard(result) {
  const tid = result?.fileId || state.currentTransferId;
  const card =
    (tid ? document.getElementById(`tcard-${tid}`) : null) ||
    document.querySelector(".transfer-card");
  endFloatCard(
    "Complete \u00b7 " +
      formatSpeed(result.averageThroughputMbps).value +
      " " +
      formatSpeed(result.averageThroughputMbps).unit +
      " avg",
    3500,
    true,
  );
  if (card) {
    const cancelBtn = card.querySelector(".transfer-cancel-btn");
    if (cancelBtn) cancelBtn.style.display = "none";
    const avg = formatSpeed(result.averageThroughputMbps);
    const stats = card.querySelector(`.progress-stats`);
    if (stats)
      stats.textContent = `Complete · ${avg.value} ${avg.unit} avg · integrity ${result.integrityOk ? "OK" : "FAILED"}`;
    const fill = card.querySelector(`.progress-fill`);
    if (fill) fill.style.width = `100%`;
    const metaEl = card.querySelector(`.transfer-meta`);
    if (metaEl) {
      const dirText = result.direction === "out" ? "Sent to" : "Received from";
      metaEl.textContent = `${formatBytes(result.fileSize)} · ${dirText} ${result.peerName || "device"}`;
    }
    setTimeout(() => {
      card.remove();
      const section = document.getElementById("transfer-section");
      if (section && !section.querySelector(".transfer-card")) {
        section.style.display = "none";
      }
    }, 3500);
  }
}

function failTransferCard(error, tid = null) {
  const targetId = tid || state.currentTransferId;
  const card = targetId
    ? document.getElementById(`tcard-${targetId}`)
    : document.querySelector(".transfer-card");
  endFloatCard(
    error === "Cancelled"
      ? "Transfer cancelled"
      : `Transfer failed \u2014 ${error || "unknown error"}`,
    5000,
    false,
  );
  window.lanbeam.state
    .get()
    .then((st) => {
      if (st && st.history) {
        state.history = st.history;
        state.historyRev = (state.historyRev || 0) + 1;
        if (state.view === "history") renderHistory();
      }
    })
    .catch(() => {});
  if (card) {
    const cancelBtn = card.querySelector(".transfer-cancel-btn");
    if (cancelBtn) cancelBtn.style.display = "none";
    const stats = card.querySelector(`.progress-stats`);
    if (stats)
      stats.textContent =
        error === "Cancelled"
          ? "Transfer cancelled"
          : `Transfer failed — ${error || "unknown error"}`;
    setTimeout(() => {
      card.remove();
      const section = document.getElementById("transfer-section");
      if (section && !section.querySelector(".transfer-card")) {
        section.style.display = "none";
      }
    }, 5000);
  }
}

// ---------------------------------------------------------------------------
// Utility: formatting
// ---------------------------------------------------------------------------
function formatBytes(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
function formatSpeed(mbps) {
  // Honours Settings → Speed unit (mirrored to the phone via /api/state):
  //   'mbps' — megabits/s with the classic Kbps/Gbps laddering (the old look)
  //   'mBps' — megabytes/s (default: file sizes are in MB/GB, so this is the
  //            unit that actually means something to a human)
  //   'gBps' — gigabytes/s (10GbE / loopback territory)
  //   'gbps' — gigabits/s
  const unit = state.settings?.speedUnit || "mBps";
  const v = typeof mbps === "number" && isFinite(mbps) ? Math.max(0, mbps) : 0;
  if (unit === "mbps") {
    if (v >= 1000) return { value: (v / 1000).toFixed(2), unit: "Gbps" };
    if (v >= 1) return { value: v.toFixed(1), unit: "Mbps" };
    return { value: (v * 1000).toFixed(0), unit: "Kbps" };
  }
  if (unit === "gbps") return { value: (v / 1000).toFixed(2), unit: "Gbps" };
  if (unit === "gBps") return { value: (v / 8000).toFixed(2), unit: "GB/s" };
  return { value: (v / 8).toFixed(1), unit: "MB/s" };
}
function formatEta(ms) {
  if (!isFinite(ms) || ms <= 0) return "—";
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    sec = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}
function timeAgo(ts) {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
function directionLabel(d) {
  return d === "in" ? "↓ Received" : "↑ Sent";
}
function escapeHtml(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}

// ---------------------------------------------------------------------------
// Inline SVG icons
// ---------------------------------------------------------------------------
const phoneIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><line x1="12" y1="18" x2="12" y2="18"/></svg>`;
const desktopIcon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`;
const chevronIcon = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>`;

// ---------------------------------------------------------------------------
// Window controls
// ---------------------------------------------------------------------------
function bindWindowControls() {
  const closeBtn = document.getElementById("win-close");
  const minBtn = document.getElementById("win-min");
  const maxBtn = document.getElementById("win-max");

  closeBtn?.addEventListener("click", () => window.lanbeam.app.close());
  minBtn?.addEventListener("click", () => window.lanbeam.app.minimize());
  maxBtn?.addEventListener("click", () => window.lanbeam.app.toggleMaximize());
}

// ---------------------------------------------------------------------------
// Nav
// ---------------------------------------------------------------------------
function bindNav() {
  document.querySelectorAll(".nav-item").forEach((el) => {
    const v = el.getAttribute("data-view");
    // Instant Shell: the moment the pointer heads for a nav button, mount
    // that view. Human hover-to-click latency (100-300ms) becomes free
    // build time, so the click itself is a pure display toggle. Idempotent
    // — _mountView returns the cached pane when it is already built.
    if (v) {
      el.addEventListener("pointerenter", () => {
        try {
          _mountView(v);
        } catch {}
      });
    }
    el.addEventListener("click", () => renderView(v));
  });
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  bindWindowControls();
  bindNav();

  // Instant Shell: the <head> anti-FOUC script already painted the cached
  // theme before this file even parsed. Re-assert it here (belt and
  // suspenders for first run / cleared storage), THEN render home — the
  // first view paints in the user's theme, never the default cyan.
  const cachedTheme = readCachedTheme();
  if (cachedTheme?.a) applyThemeVars(cachedTheme.a, cachedTheme.fc);

  // Render home immediately so UI is never blank on launch
  renderView("home");

  // Pre-load explorer devices right at boot so FTP/drives are known immediately
  window.lanbeam.explorer
    ?.getDevices?.()
    .then((devs) => {
      if (devs) {
        explorerState.devices = devs;
        if (state.view === "home") renderDevices();
      }
    })
    .catch(() => {});

  // Network switched (new Wi-Fi / IP): update the URL and radio info live.
  window.lanbeam.network?.onChanged?.((d) => {
    state.ipUrl = d.ipUrl || "";
    if (state.view === "home") renderQr();
    window.lanbeam.wifi
      .query()
      .then((w) => {
        state.wifi = w;
        if (state.view === "home") renderDevices();
      })
      .catch(() => {});
    toast("Network changed — pairing code updated");
  });

  // QR pairing subscriptions
  window.lanbeam.pairing.onQr((data) => {
    state.qr = data;
    if (state.view === "home") renderQr();
  });

  // Paired devices updates. Watches for a connection while the enlarged QR lightbox is open
  // — pairing succeeded, so send a toast showing connection successful and close the enlarged QR.
  let _prevOnlineIds = null;
  window.lanbeam.devices.onUpdated((devices) => {
    const onlineNow = new Set(
      (devices || []).filter((d) => d && isOnline(d)).map((d) => d.deviceId),
    );
    const lightboxWasOpen = !!_qrLightbox;
    let freshlyConnectedName = null;

    if (_prevOnlineIds !== null) {
      for (const d of devices || []) {
        if (d && onlineNow.has(d.deviceId) && !_prevOnlineIds.has(d.deviceId)) {
          freshlyConnectedName = d.name || "Device";
          break;
        }
      }
    } else if (onlineNow.size > 0) {
      // First update while lightbox might be open
      for (const d of devices || []) {
        if (d && onlineNow.has(d.deviceId)) {
          freshlyConnectedName = d.name || "Device";
          break;
        }
      }
    }

    _prevOnlineIds = onlineNow;
    state.pairedDevices = devices;
    if (freshlyConnectedName) state._shareHold = false;
    flushPendingShares();
    if (state.view === "home") renderDevices();

    // If the enlarged QR lightbox is open and any device connected:
    if (lightboxWasOpen && (freshlyConnectedName || onlineNow.size > 0)) {
      const devName =
        freshlyConnectedName ||
        devices?.find((d) => onlineNow.has(d.deviceId))?.name ||
        "Device";
      toast(`${devName} connected successfully!`);
      closeQrLightbox();
    }
  });

  // Peers (mDNS)
  window.lanbeam.peers.onUpdated((peers) => {
    state.peers = peers;
  });

  // Transfer events
  bindTransferEvents();

  // NovaTune hand-off: queued files wait here until a device is online.
  window.lanbeam.share.onPending(setPendingShares);
  window.lanbeam.share
    .getPending()
    .then(setPendingShares)
    .catch(() => {});
  setInterval(flushPendingShares, 2000);

  // Settings updates
  window.lanbeam.settings.onUpdated((s) => {
    state.settings = { ...state.settings, ...s };
    applyNavMode(state.settings.floatingNav);
    applyGlassMode(state.settings.fullGlass);
    applyNeuMode(state.settings.fullNeu);
    if (typeof s.showHistory === "boolean") {
      updateHistoryNav(s.showHistory);
    } else {
      updateHistoryNav();
    }
  });

  // Load initial state
  try {
    const s = await window.lanbeam.state.get();
    if (s) {
      state.settings = s.settings;
      applyNavMode(s.settings?.floatingNav);
      applyGlassMode(s.settings?.fullGlass);
      applyNeuMode(s.settings?.fullNeu);
      state.pairedDevices = s.pairedDevices || [];
      state.history = s.history || [];
      state.historyRev = (state.historyRev || 0) + 1;
      state.ipUrl = s.ipUrl || "";
      state.permanentHost = s.permanentHost || "";
      if (s.qr) {
        state.qr = s.qr;
      }
      // Reconcile the REAL theme against the cached one painted at t=0.
      // Only re-apply when it actually differs — no flash, no redundant
      // style recalc, no duplicate settings writes on a healthy boot.
      const realAccent = s.settings?.accentColor || "#00E5FF";
      if (realAccent !== (cachedTheme?.a || "#00E5FF"))
        applyAccent(realAccent, []);
      const realFont = s.settings?.fontChoice || "figtree";
      if (realFont !== (cachedTheme?.fc || "figtree")) applyFont(realFont);
      const initialShowHistory =
        typeof s.settings?.showHistory === "boolean"
          ? s.settings.showHistory
          : localStorage.getItem("lanbeam:showHistory") === "true";
      updateHistoryNav(initialShowHistory);

      if (state.view === "home") {
        renderQr();
        renderDevices();
      }
    }
  } catch (err) {
    console.error("Failed to get initial state:", err);
  }

  // Re-render device cards every 20s so online/offline status updates
  // automatically. Skipped while the window is hidden in the tray — zero
  // background CPU when nobody is looking at the app.
  setInterval(() => {
    if (document.hidden) return;
    if (state.view === "home") renderDevices();
  }, 20000);
  // Reconcile with the main process on focus/visibility so the UI can never
  // stay stale after the window was hidden or throttled.
  const resync = async () => {
    try {
      const st = await window.lanbeam.state.get();
      if (st?.pairedDevices) {
        state.pairedDevices = st.pairedDevices;
        if (state.view === "home") renderDevices();
      }
    } catch {}
  };
  window.addEventListener("focus", resync);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) resync();
  });

  // Real radio info for device cards + the device popup (generation/band/rate).
  const refreshWifi = async () => {
    try {
      const prev = state.wifi;
      state.wifi = await window.lanbeam.wifi.query();
      // First successful query: repaint the cards so the link line shows the
      // real radio (WiFi 5 · 5 GHz · 400 Mbps) immediately, not just "LAN"
      // until the 20s interval happens to fire.
      if (!prev && state.wifi) {
        if (state.view === "home") renderDevices();
      }
    } catch {}
  };
  refreshWifi();
  setInterval(() => {
    if (!document.hidden) refreshWifi();
  }, 30000);

  initGlobalKeyboardShortcuts();

  // Keep range slider fill synced with current value
  const syncRangeFill = (el) => {
    const min = parseFloat(el.min) || 0;
    const max = parseFloat(el.max) || 100;
    const val = parseFloat(el.value) || 0;
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    el.style.setProperty("--range-pct", `${pct}%`);
  };
  document.addEventListener("input", (e) => {
    if (e.target?.matches?.('input[type="range"]')) syncRangeFill(e.target);
  });
  setTimeout(
    () =>
      document.querySelectorAll('input[type="range"]').forEach(syncRangeFill),
    100,
  );
}

boot().catch((err) => console.error("renderer boot failed:", err));

// ─── Global Keyboard Shortcuts ────────────────────────────────────────────────
function initGlobalKeyboardShortcuts() {
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName?.toLowerCase();
    const inText =
      tag === "input" ||
      tag === "textarea" ||
      document.activeElement?.isContentEditable;

    // ── Type-to-filter: printable char while in explorer (single view) ─────────
    if (
      state.view === "explorer" &&
      !explorerState.isSplitView &&
      !inText &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      e.key.length === 1 // printable character
    ) {
      const searchInput = document.getElementById("explorer-search-input");
      if (searchInput) {
        searchInput.focus();
        // Let the keydown bubble naturally so the char lands in the input
        // We only need to ensure it's focused; the browser will insert it.
        return;
      }
    }

    // Ctrl+A / Cmd+A — select all in the active list
    if ((e.ctrlKey || e.metaKey) && e.key === "a") {
      if (inText) return; // let native select-all work in text fields

      e.preventDefault();

      if (state.view === "explorer") {
        if (explorerState.isSplitView) {
          // Select all only in the pane the mouse last entered
          const activeSide = document._lassoActiveSplitSide || "left";
          const paneState =
            activeSide === "left"
              ? explorerState.splitLeft
              : explorerState.splitRight;
          paneState.items.forEach((it) => paneState.selectedPaths.add(it.path));
          const listEl = document.getElementById(`explorer-${activeSide}-list`);
          if (listEl) {
            listEl.querySelectorAll(".explorer-row").forEach((r) => {
              r.classList.add("selected");
              r.querySelector(".explorer-row-checkbox")?.setAttribute(
                "data-tip",
                "Selected",
              );
            });
          }
        } else {
          // Single pane
          explorerState.items.forEach((it) =>
            explorerState.selectedPaths.add(it.path),
          );
          updateExplorerSelectionUI();
        }
      } else if (state.view === "cloudsync") {
        // Select all source files
        (_cloudState.sourceFiles || []).forEach((f) =>
          _cloudState.sourceSelected.add(f.Name),
        );
        const root = _panes["cloudsync"];
        if (root) {
          root
            .querySelectorAll("#cloud-source-files .cloud-file-row")
            .forEach((r) => r.classList.add("selected"));
        }
      }
    }

    // Escape — deselect all in the active list / blur search input
    if (e.key === "Escape") {
      // If search input is focused, clear it and return to list
      const searchInput = document.getElementById("explorer-search-input");
      if (searchInput && document.activeElement === searchInput) {
        searchInput.value = "";
        searchInput.dispatchEvent(new Event("input", { bubbles: true }));
        searchInput.blur();
        return;
      }
      if (state.view === "explorer") {
        if (explorerState.isSplitView) {
          ["left", "right"].forEach((side) => {
            const paneState =
              side === "left"
                ? explorerState.splitLeft
                : explorerState.splitRight;
            paneState.selectedPaths.clear();
            const listEl = document.getElementById(`explorer-${side}-list`);
            if (!listEl) return;
            listEl.querySelectorAll(".explorer-row").forEach((r) => {
              r.classList.remove("selected");
              r.querySelector(".explorer-row-checkbox")?.setAttribute(
                "data-tip",
                "Select",
              );
            });
          });
        } else {
          explorerState.selectedPaths.clear();
          updateExplorerSelectionUI();
        }
      } else if (state.view === "cloudsync") {
        _cloudState.sourceSelected.clear();
        const root = _panes["cloudsync"];
        if (root) {
          root
            .querySelectorAll("#cloud-source-files .cloud-file-row")
            .forEach((r) => r.classList.remove("selected"));
        }
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────────────
// OTA Update Banner — fires when main process detects a newer release.
// Shows a slim top bar: "Update X.Y.Z ready — Restart to install" with
// a progress bar while downloading. Identical UX to NovaTune.
// ─────────────────────────────────────────────────────────────────────
(function initUpdateBanner() {
  if (!window.lanbeam?.update) return;

  // Inject banner element once
  const banner = document.createElement("div");
  banner.id = "update-banner";
  banner.style.cssText = [
    "display:none",
    "position:fixed",
    "bottom:0",
    "left:0",
    "right:0",
    "z-index:9999",
    "background:var(--accent,#00c2a8)",
    "color:#000",
    "font-size:13px",
    "font-weight:600",
    "padding:10px 18px",
    "display:none",
    "align-items:center",
    "gap:12px",
    "box-shadow:0 -2px 16px rgba(0,0,0,.4)",
  ].join(";");

  banner.innerHTML = `
    <span id="update-msg" style="flex:1">🚀 Update available — downloading…</span>
    <div id="update-progress-wrap" style="width:120px;height:6px;background:rgba(0,0,0,.2);border-radius:3px;overflow:hidden;display:none">
      <div id="update-progress-bar" style="height:100%;width:0%;background:#000;border-radius:3px;transition:width .3s"></div>
    </div>
    <button id="update-install-btn" style="display:none;background:#000;color:var(--accent,#00c2a8);border:none;border-radius:6px;padding:5px 14px;font-size:12px;font-weight:700;cursor:pointer">
      Restart &amp; Install
    </button>
    <button id="update-dismiss-btn" style="background:transparent;border:none;color:#000;opacity:.6;font-size:16px;cursor:pointer;padding:0 4px;line-height:1">&times;</button>
  `;
  document.body.appendChild(banner);

  const msg = document.getElementById("update-msg");
  const pWrap = document.getElementById("update-progress-wrap");
  const pBar = document.getElementById("update-progress-bar");
  const iBtn = document.getElementById("update-install-btn");
  const dBtn = document.getElementById("update-dismiss-btn");

  function showBanner() {
    banner.style.display = "flex";
  }
  function hideBanner() {
    banner.style.display = "none";
  }

  dBtn?.addEventListener("click", hideBanner);
  iBtn?.addEventListener("click", () => window.lanbeam.update.install());

  // Main emits 'update:available' when a newer release is found
  window.lanbeam.update.onAvailable((info) => {
    if (msg)
      msg.textContent = `🚀 LANBeam ${info.version} is available — downloading update…`;
    showBanner();
  });

  // Download progress
  window.lanbeam.update.onProgress((p) => {
    if (pWrap) pWrap.style.display = "block";
    if (pBar) pBar.style.width = p.percent.toFixed(1) + "%";
    const mb = (p.transferred / 1048576).toFixed(1);
    const tot = (p.total / 1048576).toFixed(1);
    if (msg) msg.textContent = `⬇ Downloading update… ${mb} / ${tot} MB`;
  });

  // Update fully downloaded — show install button
  window.lanbeam.update.onDownloaded(() => {
    if (pWrap) pWrap.style.display = "none";
    if (msg) msg.textContent = "✅ Update downloaded — restart to install";
    if (iBtn) iBtn.style.display = "inline-block";
    showBanner();
  });

  // Error — silently hide (don't panic the user over a failed update check)
  window.lanbeam.update.onError(() => hideBanner());
})();

/* ==========================================================================
   Explorer View Implementation
   ========================================================================== */

function bindExplorer() {
  console.log("[Explorer] Binding explorer view elements...");
  const upBtn = document.getElementById("explorer-up-btn");
  const refreshBtn = document.getElementById("explorer-refresh-btn");
  const searchInput = document.getElementById("explorer-search-input");
  const scopeBtn = document.getElementById("explorer-search-scope-btn");
  const clearBtn = document.getElementById("explorer-search-clear-btn");

  console.log("[Explorer] Elements status:", {
    upBtn: !!upBtn,
    refreshBtn: !!refreshBtn,
    searchInput: !!searchInput,
    scopeBtn: !!scopeBtn,
    clearBtn: !!clearBtn,
  });

  upBtn?.addEventListener("click", () => {
    console.log("[Explorer] Up button clicked");
    navigateExplorerUp();
  });

  refreshBtn?.addEventListener("click", async () => {
    console.log("[Explorer] Refresh button clicked");
    if (refreshBtn.classList.contains("spinning")) return;
    refreshBtn.classList.add("spinning");
    const startTime = Date.now();
    try {
      await loadExplorerDirectory(
        explorerState.currentDeviceId,
        explorerState.currentPath,
      );
    } finally {
      const elapsed = Date.now() - startTime;
      const minSpin = Math.max(0, 500 - elapsed);
      setTimeout(() => {
        refreshBtn.classList.remove("spinning");
      }, minSpin);
    }
  });

  // Scope toggle button
  scopeBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    explorerState.searchScope =
      explorerState.searchScope === "drive" ? "folder" : "drive";
    console.log("[Explorer] Scope toggled to:", explorerState.searchScope);
    if (explorerState.searchScope === "drive") {
      scopeBtn.textContent = "Whole Drive";
      scopeBtn.classList.add("scope-drive");
      if (searchInput) searchInput.placeholder = "Search whole drive...";
    } else {
      scopeBtn.textContent = "In Folder";
      scopeBtn.classList.remove("scope-drive");
      if (searchInput) searchInput.placeholder = "Search folder...";
    }
    if (searchInput && searchInput.value.trim()) {
      triggerExplorerSearch(searchInput.value.trim());
    }
  });

  // Live search input
  searchInput?.addEventListener("input", (e) => {
    const val = e.target.value;
    console.log("[Explorer] Search input changed:", val);
    if (clearBtn) clearBtn.style.display = val ? "inline-flex" : "none";

    clearTimeout(explorerState.searchDebounceTimer);
    if (!val.trim()) {
      console.log("[Explorer] Empty query, restoring full directory items");
      renderExplorerList(explorerState.items);
      return;
    }

    const delay = explorerState.searchScope === "folder" ? 50 : 250;
    explorerState.searchDebounceTimer = setTimeout(() => {
      triggerExplorerSearch(val.trim());
    }, delay);
  });

  // Clear button
  clearBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    console.log("[Explorer] Search cleared");
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    clearBtn.style.display = "none";
    renderExplorerList(explorerState.items);
  });

  window.lanbeam.explorer?.onDevicesUpdated?.(() => {
    loadExplorerDevices();
  });

  const splitBtn = document.getElementById("explorer-split-btn");
  splitBtn?.addEventListener("click", () => {
    toggleExplorerSplitView();
  });

  if (explorerState.isSplitView) {
    applyExplorerSplitView(true);
  }

  initExplorerSplitControls();

  loadExplorerDevices();
}

function applyExplorerSplitView(isSplit) {
  const splitBtn = document.getElementById("explorer-split-btn");
  const singleBody = document.getElementById("explorer-single-body");
  const splitContainer = document.getElementById("explorer-split-container");
  const explorerHeader =
    document
      .getElementById("explorer-quick-bar")
      ?.closest(".explorer-header") || null; // scoped: Stream Vault reuses .explorer-header
  const splitToolbar = document.getElementById("explorer-split-toolbar");

  if (isSplit) {
    splitBtn?.classList.add("active");
    if (singleBody) singleBody.style.display = "none";
    if (splitContainer) splitContainer.style.display = "grid";
    if (explorerHeader) explorerHeader.style.display = "none";
    if (splitToolbar) splitToolbar.style.display = "flex";
    // Wire secondary split button if not already done
    if (splitToolbar && !splitToolbar._wired) {
      splitToolbar._wired = true;
      const btn2 = document.getElementById("explorer-split-btn-2");
      btn2?.addEventListener("click", () => applyExplorerSplitView(false));
    }
    setupExplorerSplitDefaults();
  } else {
    splitBtn?.classList.remove("active");
    if (singleBody) singleBody.style.display = "flex";
    if (splitContainer) splitContainer.style.display = "none";
    if (explorerHeader) explorerHeader.style.display = "flex";
    if (splitToolbar) splitToolbar.style.display = "none";
  }
}

function refreshExplorer() {
  console.log("[Explorer] refreshExplorer called", {
    currentDeviceId: explorerState.currentDeviceId,
    currentPath: explorerState.currentPath,
  });
  if (explorerState.currentDeviceId && explorerState.currentPath) {
    loadExplorerDirectory(
      explorerState.currentDeviceId,
      explorerState.currentPath,
    );
  } else {
    loadExplorerDevices();
  }
}

async function loadExplorerDevices() {
  console.log("[Explorer] loadExplorerDevices called");
  // show skeleton tabs
  const bar0 = document.getElementById("explorer-devices-bar");
  if (bar0 && !bar0.querySelector(".explorer-device-tab")) {
    bar0.innerHTML = [1, 2, 3]
      .map(
        () =>
          '<div class="skeleton-shimmer" style="display:inline-block;width:100px;height:32px;border-radius:20px;margin-right:8px;vertical-align:middle"></div>',
      )
      .join("");
  }
  try {
    const devices = await window.lanbeam.explorer.getDevices();
    console.log("[Explorer] getDevices returned:", devices);
    explorerState.devices = devices || [];
    renderExplorerDevicesBar();
    updatePcStoragePill();
    updateExplorerSplitSelects();
    if (devices && devices.length > 0) {
      const activeDevExists =
        explorerState.currentDeviceId &&
        devices.some((d) => d.id === explorerState.currentDeviceId);
      if (!activeDevExists) {
        selectExplorerDevice(devices[0].id, devices[0].rootPath);
      } else {
        const activeDev = devices.find(
          (d) => d.id === explorerState.currentDeviceId,
        );
        const targetPath =
          explorerState.devicePaths[activeDev.id] || activeDev.rootPath || "";
        loadExplorerDirectory(activeDev.id, targetPath);
      }
    }
  } catch (err) {
    console.error("[Explorer] Failed to load devices:", err);
  }
}

function updatePcStoragePill() {
  let pill = document.getElementById("pc-storage-pill");
  const devs = (explorerState.devices || []).filter(
    (d) => d.kind === "pc" && typeof d.freeBytes === "number",
  );
  if (!devs.length) {
    if (pill) pill.style.display = "none";
    return;
  }
  const active =
    devs.find((d) => d.id === explorerState.currentDeviceId) || devs[0];
  if (!pill) {
    pill = document.createElement("div");
    pill.id = "pc-storage-pill";
    pill.style.cssText =
      "position:fixed;top:44px;right:16px;z-index:50;pointer-events:none;font-size:11px;color:var(--text-muted);background:var(--bg-elev-1);border:1px solid rgba(255,255,255,0.08);border-radius:999px;padding:4px 10px;opacity:0.78;backdrop-filter:blur(8px);";
    document.body.appendChild(pill);
  }
  const label = active.rootPath
    ? active.rootPath.replace(/\\$/, "")
    : active.name;
  pill.textContent = `${label} ${formatBytes(active.freeBytes)} free`;
  pill.style.display = "block";
}

function renderExplorerDevicesBar() {
  const bar = document.getElementById("explorer-devices-bar");
  if (!bar) return;
  bar.innerHTML = "";

  explorerState.devices.forEach((dev) => {
    const tabWrap = document.createElement("div");
    tabWrap.style.cssText =
      "display: inline-flex; align-items: center; position: relative;";

    const btn = document.createElement("button");
    btn.className =
      "explorer-device-tab" +
      (dev.id === explorerState.currentDeviceId ? " active" : "");

    const isFtp = dev.id.startsWith("ftp-");
    const iconSvg = isFtp
      ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>'
      : dev.kind === "phone"
        ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>'
        : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="8" rx="2" ry="2"/><rect x="2" y="14" width="20" height="8" rx="2" ry="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg>';

    const freeBadge =
      dev.kind === "pc" && typeof dev.freeBytes === "number"
        ? ` <span style="opacity:0.6;font-size:11px;font-weight:400;">· ${formatBytes(dev.freeBytes)} free</span>`
        : "";
    if (
      dev.kind === "pc" &&
      typeof dev.freeBytes === "number" &&
      typeof dev.totalBytes === "number"
    ) {
      btn.setAttribute(
        "data-tip",
        `${formatBytes(dev.freeBytes)} free of ${formatBytes(dev.totalBytes)}`,
      );
    }
    btn.innerHTML = `${iconSvg} <span>${escapeHtml(dev.name)}</span>${freeBadge}`;
    btn.addEventListener("click", () => {
      selectExplorerDevice(dev.id, dev.rootPath);
    });
    tabWrap.appendChild(btn);

    if (isFtp) {
      const delBtn = document.createElement("button");
      delBtn.className = "explorer-ftp-del-btn";
      delBtn.setAttribute("data-tip", "Disconnect FTP");
      delBtn.setAttribute("aria-label", "Disconnect FTP");
      btn.classList.add("has-del");
      delBtn.innerHTML = "×";
      delBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        await window.lanbeam.explorer.removeFtpDevice(dev.id);
        if (explorerState.currentDeviceId === dev.id) {
          const fallback = explorerState.devices.find((d) => d.id !== dev.id);
          if (fallback) selectExplorerDevice(fallback.id, fallback.rootPath);
        }
      });
      tabWrap.appendChild(delBtn);
    }

    bar.appendChild(tabWrap);
  });

  // "+ Add FTP" button
  const addBtn = document.createElement("button");
  addBtn.className = "explorer-device-tab explorer-add-ftp-btn";
  addBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> <span>Add FTP</span>`;
  addBtn.addEventListener("click", () => {
    openFtpModal();
  });
  bar.appendChild(addBtn);
}

function openFtpModal(existingDev) {
  const existing = document.getElementById("explorer-ftp-modal");
  if (existing) existing.remove();

  // If editing an existing device, use its saved values; otherwise smart-predict
  let predictedHost = existingDev?.host || "";
  let predictedPort = existingDev?.port ?? "";
  let predictedUser = existingDev?.user || "";
  let predictedLabel = existingDev?.name || "";
  const isEdit = !!existingDev;

  if (!isEdit) {
    if (Array.isArray(state.pairedDevices)) {
      const phone = state.pairedDevices.find(
        (d) => d.ip && d.ip !== "127.0.0.1",
      );
      if (phone) {
        predictedHost = predictedHost || phone.ip;
        predictedLabel =
          predictedLabel || (phone.name ? phone.name + " Storage" : "");
      }
    }
    if (!predictedHost && state.ipUrl) {
      try {
        const u = new URL(state.ipUrl);
        const parts = u.hostname.split(".");
        if (parts.length === 4)
          predictedHost = parts.slice(0, 3).join(".") + ".";
      } catch (_) {}
    }
    if (!predictedHost) predictedHost = "192.168.1.";
  }

  const modal = document.createElement("div");
  modal.id = "explorer-ftp-modal";
  modal.className = "modal-overlay open";
  modal.innerHTML = `
    <div class="modal-card" style="max-width: 440px; text-align: left; padding: 22px;">
      <div style="font-family: var(--font-sans); font-size: 17px; font-weight: 600; color: var(--text-primary); margin-bottom: 8px; display: flex; align-items: center; gap: 8px;">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="var(--accent-color)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        ${isEdit ? "Edit FTP Connection" : "Connect Phone FTP Storage"}
      </div>
      <p style="font-size: 13px; color: var(--text-muted); line-height: 1.4; margin-bottom: 16px;">
        ${isEdit ? "Update credentials and reconnect." : "Check your phone File Manager or WiFi FTP app. The local subnet is prefilled below so you only need to confirm the IP and port."}
      </p>

      <div style="display: flex; flex-direction: column; gap: 12px; margin-bottom: 18px;">
        <div style="display: grid; grid-template-columns: 2.5fr 1fr; gap: 10px;">
          <div>
            <label style="display: block; font-size: 12px; color: var(--text-muted); margin-bottom: 4px;">Phone IP / Host *</label>
            <input type="text" id="ftp-input-host" value="${escapeHtml(predictedHost)}" placeholder="192.168.1.xxx" style="width: 100%; box-sizing: border-box; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 12px; color: #fff; font-family: var(--font-sans); font-size: 13px; outline: none;" autofocus />
          </div>
          <div>
            <label style="display: block; font-size: 12px; color: var(--text-muted); margin-bottom: 4px;">Port *</label>
            <input type="number" id="ftp-input-port" value="${escapeHtml(String(predictedPort !== "" ? predictedPort : 2121))}" placeholder="2121" style="width: 100%; box-sizing: border-box; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 12px; color: #fff; font-family: var(--font-sans); font-size: 13px; outline: none;" />
          </div>
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
          <div>
            <label style="display: block; font-size: 12px; color: var(--text-muted); margin-bottom: 4px;">Username (optional)</label>
            <input type="text" id="ftp-input-user" value="${escapeHtml(predictedUser)}" placeholder="anonymous" style="width: 100%; box-sizing: border-box; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 12px; color: #fff; font-family: var(--font-sans); font-size: 13px; outline: none;" />
          </div>
          <div>
            <label style="display: block; font-size: 12px; color: var(--text-muted); margin-bottom: 4px;">Password ${existingDev?.hasPassword ? '<span style="color:var(--accent-color);">(saved)</span>' : "(optional)"}</label>
            <input type="password" id="ftp-input-pass" placeholder="${existingDev?.hasPassword ? "leave blank to keep" : "leave blank if none"}" style="width: 100%; box-sizing: border-box; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 12px; color: #fff; font-family: var(--font-sans); font-size: 13px; outline: none;" />
          </div>
        </div>
        <div>
          <label style="display: block; font-size: 12px; color: var(--text-muted); margin-bottom: 4px;">Drive Label (optional)</label>
          <input type="text" id="ftp-input-name" value="${escapeHtml(predictedLabel)}" placeholder="e.g. Galaxy S24 Storage" style="width: 100%; box-sizing: border-box; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; padding: 8px 12px; color: #fff; font-family: var(--font-sans); font-size: 13px; outline: none;" />
        </div>
      </div>

      <div id="ftp-modal-status" style="display: none; font-size: 12px; line-height: 1.4; color: #ff6b6b; margin-bottom: 14px; padding: 8px 12px; border-radius: 6px; background: rgba(255, 107, 107, 0.1); border: 1px solid rgba(255, 107, 107, 0.2);"></div>

      <div style="display: flex; justify-content: flex-end; gap: 10px;">
        <button type="button" class="modal-btn" id="ftp-modal-cancel">Cancel</button>
        <button type="button" class="modal-btn modal-btn-primary" id="ftp-modal-connect">${isEdit ? "Save & Reconnect" : "Connect Drive"}</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const hostInput = modal.querySelector("#ftp-input-host");
  const portInput = modal.querySelector("#ftp-input-port");
  const userInput = modal.querySelector("#ftp-input-user");
  const passInput = modal.querySelector("#ftp-input-pass");
  const nameInput = modal.querySelector("#ftp-input-name");
  const statusEl = modal.querySelector("#ftp-modal-status");
  const cancelBtn = modal.querySelector("#ftp-modal-cancel");
  const connectBtn = modal.querySelector("#ftp-modal-connect");

  cancelBtn.addEventListener("click", () => modal.remove());
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.remove();
  });

  const doConnect = async () => {
    let rawHost = (hostInput.value || "").trim().replace(/^ftp:\/\//i, "");
    let port = parseInt(portInput.value, 10) || 21;

    // Handle full URL pasted into host input
    if (rawHost.includes(":")) {
      const parts = rawHost.split(":");
      rawHost = parts[0];
      port = parseInt(parts[1], 10) || port;
    }
    if (rawHost.includes("/")) {
      rawHost = rawHost.split("/")[0];
    }

    if (!rawHost || rawHost.endsWith(".")) {
      statusEl.style.color = "#ff6b6b";
      statusEl.textContent =
        "Please finish entering a complete IP address (e.g. 192.168.1.110)";
      statusEl.style.display = "block";
      return;
    }

    statusEl.style.color = "var(--text-muted)";
    statusEl.style.background = "rgba(255,255,255,0.05)";
    statusEl.style.borderColor = "rgba(255,255,255,0.1)";
    statusEl.textContent =
      "Testing connection to " + rawHost + ":" + port + "...";
    statusEl.style.display = "block";
    connectBtn.disabled = true;

    try {
      const res = await window.lanbeam.explorer.addFtpDevice({
        host: rawHost,
        port,
        user: userInput.value.trim() || undefined,
        // When editing with hasPassword and user left pass blank, send sentinel so backend keeps existing password
        password:
          passInput.value ||
          (isEdit && existingDev?.hasPassword ? "__KEEP__" : undefined),
        name: nameInput.value.trim() || undefined,
        editingId: isEdit ? existingDev.id : undefined,
      });

      if (!res.ok) {
        statusEl.style.color = "#ff6b6b";
        statusEl.style.background = "rgba(255, 107, 107, 0.1)";
        statusEl.style.borderColor = "rgba(255, 107, 107, 0.2)";
        statusEl.textContent = res.error || "Connection failed";
        connectBtn.disabled = false;
        return;
      }

      modal.remove();
      await loadExplorerDevices();
      selectExplorerDevice(res.device.id, `ftp://${res.device.id}/`);
    } catch (err) {
      statusEl.style.color = "#ff6b6b";
      statusEl.style.background = "rgba(255, 107, 107, 0.1)";
      statusEl.style.borderColor = "rgba(255, 107, 107, 0.2)";
      statusEl.textContent = "Error: " + err.message;
      connectBtn.disabled = false;
    }
  };

  connectBtn.addEventListener("click", doConnect);
  hostInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") doConnect();
  });
  portInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") doConnect();
  });
  passInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") doConnect();
  });
}

function selectExplorerDevice(deviceId, rootPath) {
  console.log("[Explorer] Selecting device:", deviceId, rootPath);
  explorerState.currentDeviceId = deviceId;
  explorerState.historyStack = [];
  renderExplorerDevicesBar();
  // Restore last visited path for this device, or fall back to root
  const restoredPath = explorerState.devicePaths[deviceId] || rootPath || "";
  loadExplorerDirectory(deviceId, restoredPath);
}

async function loadExplorerDirectory(deviceId, path) {
  console.log("[Explorer] loadExplorerDirectory:", { deviceId, path });
  const listEl = document.getElementById("explorer-list");
  if (listEl) {
    listEl.innerHTML = Array.from({ length: 6 })
      .map(
        () => `
      <div class="skeleton-row">
        <div class="skeleton-shimmer" style="width: 22px; height: 22px; border-radius: 4px; flex-shrink: 0;"></div>
        <div class="skeleton-shimmer" style="width: ${Math.floor(Math.random() * 40 + 35)}%; height: 16px;"></div>
        <div style="flex: 1;"></div>
        <div class="skeleton-shimmer" style="width: 60px; height: 14px;"></div>
        <div class="skeleton-shimmer" style="width: 90px; height: 14px; margin-left: 24px;"></div>
      </div>
    `,
      )
      .join("");
  }
  try {
    const res = await window.lanbeam.explorer.listDirectory({ deviceId, path });
    console.log(
      "[Explorer] listDirectory returned:",
      res.currentPath,
      res.items?.length,
      "items",
    );
    explorerState.currentPath = res.currentPath;
    explorerState.items = res.items;
    explorerState.devicePaths[deviceId] = res.currentPath; // remember for next switch
    saveExplorerPersistence();
    recordLearnedRoute(deviceId, res.currentPath);

    const sInput = document.getElementById("explorer-search-input");
    const cBtn = document.getElementById("explorer-search-clear-btn");
    if (sInput && sInput.value) {
      sInput.value = "";
      if (cBtn) cBtn.style.display = "none";
    }

    renderExplorerBreadcrumbs(res.currentPath);
    renderExplorerQuickAccessBar();
    renderExplorerList(res.items);
  } catch (err) {
    console.error("[Explorer] listDirectory failed:", err);
    if (listEl) {
      let rawMsg = err.message || "";
      let cleanMsg = rawMsg;
      let hint = "";

      if (rawMsg.includes("ECONNREFUSED")) {
        cleanMsg = "Connection refused by phone FTP server.";
        hint =
          "Make sure the FTP Server or File Manager on your phone is turned ON and listening on the expected port.";
      } else if (
        rawMsg.includes("Authentication failed") ||
        rawMsg.includes("530")
      ) {
        cleanMsg = "Authentication failed (Incorrect Username or Password).";
        hint =
          "Disconnect this tab (click ×) and reconnect with the correct credentials, or enable anonymous login on your phone.";
      } else if (
        rawMsg.includes("ETIMEDOUT") ||
        rawMsg.includes("EHOSTUNREACH")
      ) {
        cleanMsg = "Phone unreachable on the local network.";
        hint =
          "Verify that both your PC and phone are connected to the exact same Wi-Fi network.";
      }

      listEl.innerHTML = `
        <div style="padding: 40px 20px; text-align: center; max-width: 480px; margin: 0 auto;">
          <div style="font-size: 32px; margin-bottom: 12px; opacity: 0.85;">⚠️</div>
          <div style="font-size: 15px; font-weight: 600; color: #ff6b6b; margin-bottom: 6px;">${escapeHtml(cleanMsg)}</div>
          ${hint ? `<div style="font-size: 13px; color: var(--text-muted); line-height: 1.5; margin-bottom: 16px;">${escapeHtml(hint)}</div>` : ""}
          <div style="display: flex; justify-content: center; gap: 16px; margin-top: 20px;">
            <button class="modal-btn explorer-reconnect-btn" onclick="refreshExplorer()" style="margin-top: 0; color: var(--text-secondary); padding: 14px 32px; font-size: 16px; border-radius: 20px;">Retry Connection</button>
            <button class="modal-btn explorer-reconnect-btn" onclick="openFtpModal(explorerState.devices?.find(d=>d.id===explorerState.currentDeviceId))" style="margin-top: 0; padding: 14px 32px; font-size: 16px; border-radius: 20px;">Edit / Reconnect</button>
          </div>
        </div>
      `;
    }
  }
}

async function triggerExplorerSearch(query) {
  console.log("[Explorer] triggerExplorerSearch:", {
    query,
    scope: explorerState.searchScope,
    currentPath: explorerState.currentPath,
    currentDeviceId: explorerState.currentDeviceId,
    inMemoryCount: explorerState.items?.length,
  });

  const listEl = document.getElementById("explorer-list");
  if (!query) {
    renderExplorerList(explorerState.items);
    return;
  }

  // Instant in-memory filter if folder scope and items are loaded
  if (
    explorerState.searchScope === "folder" &&
    explorerState.items &&
    explorerState.items.length > 0
  ) {
    const q = query.toLowerCase();
    const localMatches = explorerState.items.filter((it) =>
      it.name.toLowerCase().includes(q),
    );
    console.log(
      "[Explorer] In-folder filter matched:",
      localMatches.length,
      "items",
    );
    renderExplorerList(localMatches);
    return;
  }

  if (listEl) {
    listEl.innerHTML = `<div style="padding: 24px; text-align: center; color: var(--text-muted);"><span style="display:inline-block; animation: spinRefresh 0.75s linear infinite; margin-right: 8px;">⏳</span>Searching ${explorerState.searchScope === "drive" ? "drive" : "folder"} for "${escapeHtml(query)}"...</div>`;
  }

  try {
    const results = await window.lanbeam.explorer.search({
      scope: explorerState.searchScope,
      targetPath: explorerState.currentPath,
      query: query,
      deviceId: explorerState.currentDeviceId,
    });
    console.log(
      "[Explorer] Search backend returned:",
      results?.length,
      "results",
    );
    renderExplorerList(results || []);
    if (!results || results.length === 0) {
      if (listEl) {
        listEl.innerHTML = `<div style="padding: 24px; text-align: center; color: var(--text-muted);">No matches found for "${escapeHtml(query)}"</div>`;
      }
    }
  } catch (err) {
    console.error("[Explorer] Search error:", err);
    if (listEl) {
      listEl.innerHTML = `<div style="padding: 24px; text-align: center; color: #ff6b6b;">Search error: ${escapeHtml(err.message)}</div>`;
    }
  }
}

function renderExplorerBreadcrumbs(currentPath, opts) {
  const bc = document.getElementById(
    opts?.containerId || "explorer-breadcrumbs",
  );
  if (!bc) return;
  bc.innerHTML = "";

  const isPhone = opts ? false : currentPath.startsWith("phone://");
  const isFtp = opts ? true : currentPath.startsWith("ftp://");
  let segments = [];
  const navTo = (idx) => {
    if (opts?.navigate) return opts.navigate(idx);
    explorerState.historyStack.push(explorerState.currentPath);
    loadExplorerDirectory(explorerState.currentDeviceId, getTargetPath(idx));
  };
  if (opts?.segments) {
    segments = opts.segments;
  } else if (isFtp) {
    // e.g. ftp://ftp-192_168_1_50-2121/foo/bar
    const afterScheme = currentPath.replace(/^ftp:\/\//, "");
    const parts = afterScheme.split("/").filter(Boolean);
    const devId = parts[0] || "ftp";
    const subParts = parts.slice(1);
    segments = ["FTP", ...subParts];
  } else {
    segments = currentPath.split(/[\\/]/).filter(Boolean);
  }

  const A = 12;
  const COLLAPSE_THRESHOLD = 4; // collapse if more than this many segments

  const SW = 1.5;
  const roundedPoly = (pts, radii) => {
    const n = pts.length;
    let d = "";
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i + n - 1) % n],
        p1 = pts[i],
        p2 = pts[(i + 1) % n];
      const v1 = [p0[0] - p1[0], p0[1] - p1[1]],
        v2 = [p2[0] - p1[0], p2[1] - p1[1]];
      const l1 = Math.hypot(...v1),
        l2 = Math.hypot(...v2);
      const r = Math.min(radii[i], l1 / 2, l2 / 2);
      const a = [p1[0] + (v1[0] / l1) * r, p1[1] + (v1[1] / l1) * r];
      const b = [p1[0] + (v2[0] / l2) * r, p1[1] + (v2[1] / l2) * r];
      const k = 0.5523;
      const c1 = [a[0] + (p1[0] - a[0]) * k, a[1] + (p1[1] - a[1]) * k];
      const c2 = [b[0] + (p1[0] - b[0]) * k, b[1] + (p1[1] - b[1]) * k];
      d +=
        (i ? "L" : "M") +
        a[0] +
        " " +
        a[1] +
        "C" +
        c1[0] +
        " " +
        c1[1] +
        " " +
        c2[0] +
        " " +
        c2[1] +
        " " +
        b[0] +
        " " +
        b[1];
    }
    return d + "Z";
  };

  const attachShape = (el, first, last) => {
    const NS = "http://www.w3.org/2000/svg";
    const sv = document.createElementNS(NS, "svg");
    sv.setAttribute("class", "pl-shape");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("stroke-width", SW);
    path.setAttribute("stroke-linejoin", "round");
    sv.appendChild(path);
    el.insertBefore(sv, el.firstChild);
    const draw = () => {
      const w = el.offsetWidth,
        h = el.offsetHeight;
      if (!w || !h) return;
      const o = SW / 2,
        x0 = o,
        y0 = o,
        x1 = w - o,
        y1 = h - o,
        ym = h / 2;
      const T = 3.5,
        P = (h - SW) / 2;
      let pts, rad;
      if (first && last) {
        pts = [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ];
        rad = [P, P, P, P];
      } else if (first) {
        pts = [
          [x0, y0],
          [x1 - A, y0],
          [x1, ym],
          [x1 - A, y1],
          [x0, y1],
        ];
        rad = [P, T, T, T, P];
      } else if (last) {
        pts = [
          [x0 + A, y0],
          [x1, y0],
          [x1, y1],
          [x0 + A, y1],
          [x0, ym],
        ];
        rad = [T, P, P, T, T];
      } else {
        pts = [
          [x0 + A, y0],
          [x1 - A, y0],
          [x1, ym],
          [x1 - A, y1],
          [x0 + A, y1],
          [x0, ym],
        ];
        rad = [T, T, T, T, T, T];
      }
      path.setAttribute("d", roundedPoly(pts, rad));
    };
    draw();
    new ResizeObserver(draw).observe(el);
  };

  const svg = (d) =>
    `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  const ICON_TERM = "M4 17 10 11 4 5M12 19h8";
  const ICON_PHONE =
    "M8 2h8M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 16v.01";
  const ICON_FOLDER =
    "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z";

  // Build path for a given segment index
  const getTargetPath = (idx) => {
    if (isFtp) {
      if (idx === 0) return `ftp://${explorerState.currentDeviceId}/`;
      const sub = segments.slice(1, idx + 1).join("/");
      return `ftp://${explorerState.currentDeviceId}/${sub}`;
    }
    if (isPhone) return "phone://" + segments.slice(0, idx + 1).join("/");
    if (idx === 0)
      return segments[0].endsWith(":") ? segments[0] + "\\" : segments[0];
    const root = segments[0].endsWith(":") ? segments[0] + "\\" : segments[0];
    return root + segments.slice(1, idx + 1).join("\\");
  };

  const makeSeg = (seg, idx, isFirst, isLast) => {
    const segColor = isLast
      ? "var(--accent-color)"
      : "rgba(235, 240, 245, 0.45)";
    const textColor = isLast
      ? "var(--accent-color)"
      : "var(--text-primary, #ffffff)";
    const el = document.createElement("div");
    el.className =
      "pl-seg" +
      (isFirst ? " pl-seg-first" : "") +
      (isLast ? " pl-seg-last" : "");
    el.style.setProperty("--pl-c", segColor);
    el.style.setProperty("--pl-text", textColor);
    let icon = "";
    if (isFirst) icon = svg(isPhone || isFtp ? ICON_PHONE : ICON_TERM);
    else if (isLast) icon = svg(ICON_FOLDER);
    el.innerHTML = `<span class="pl-in">${icon ? `<span class="pl-seg-icon">${icon}</span>` : ""}<span class="pl-seg-label">${escapeHtml(seg)}</span></span>`;
    attachShape(el, isFirst, isLast);
    el.addEventListener("click", () => {
      if (!isLast) navTo(idx);
    });
    return el;
  };

  if (segments.length <= COLLAPSE_THRESHOLD) {
    // Short path — render all segments normally
    segments.forEach((seg, idx) => {
      bc.appendChild(makeSeg(seg, idx, idx === 0, idx === segments.length - 1));
    });
  } else {
    // Long path — show: [root] [...] [parent] [current]
    // root
    bc.appendChild(makeSeg(segments[0], 0, true, false));

    // collapsed "..." pill with dropdown of hidden segments
    const hiddenStart = 1;
    const hiddenEnd = segments.length - 2; // exclusive: hide segments 1..n-3

    const ellipsisSeg = document.createElement("div");
    ellipsisSeg.className = "pl-seg pl-seg-ellipsis";
    ellipsisSeg.style.setProperty("--pl-c", "rgba(235, 240, 245, 0.35)");
    ellipsisSeg.style.setProperty("--pl-text", "var(--text-muted)");
    ellipsisSeg.innerHTML = `<span class="pl-in"><span class="pl-seg-label">…</span></span>`;
    attachShape(ellipsisSeg, false, false);
    ellipsisSeg.style.cursor = "pointer";
    ellipsisSeg.style.position = "relative";

    // Build dropdown
    const dropdown = document.createElement("div");
    dropdown.className = "pl-ellipsis-dropdown";
    dropdown.style.cssText = `
      display: none;
      position: absolute;
      top: calc(100% + 6px);
      left: 0;
      background: var(--bg-elev-2, #1a1a1a);
      border: 1px solid rgba(235,240,245,0.15);
      border-radius: 8px;
      padding: 4px;
      z-index: 999;
      min-width: 160px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    `;

    for (let i = hiddenStart; i <= hiddenEnd; i++) {
      const item = document.createElement("div");
      item.style.cssText = `
        display: flex; align-items: center; gap: 8px;
        padding: 6px 10px; border-radius: 6px; cursor: pointer;
        font-family: var(--font-sans); font-size: 12px;
        color: var(--text-primary); white-space: nowrap;
      `;
      item.innerHTML = `<span style="opacity:0.5">${svg(ICON_FOLDER)}</span>${escapeHtml(segments[i])}`;
      item.addEventListener(
        "mouseover",
        () => (item.style.background = "rgba(255,255,255,0.07)"),
      );
      item.addEventListener("mouseout", () => (item.style.background = ""));
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        dropdown.style.display = "none";
        navTo(i);
      });
      dropdown.appendChild(item);
    }

    ellipsisSeg.appendChild(dropdown);
    ellipsisSeg.addEventListener("click", (e) => {
      e.stopPropagation();
      dropdown.style.display =
        dropdown.style.display === "none" ? "block" : "none";
    });
    document.addEventListener(
      "click",
      () => {
        dropdown.style.display = "none";
      },
      { capture: false },
    );
    bc.appendChild(ellipsisSeg);

    // parent (second-to-last)
    if (segments.length >= 3) {
      bc.appendChild(
        makeSeg(
          segments[segments.length - 2],
          segments.length - 2,
          false,
          false,
        ),
      );
    }
    // current (last)
    bc.appendChild(
      makeSeg(segments[segments.length - 1], segments.length - 1, false, true),
    );
  }
}

function showTransferTargetModal(item, sourceDeviceId) {
  const existing = document.getElementById("explorer-transfer-modal");
  if (existing) existing.remove();

  const isFromFtp = sourceDeviceId && sourceDeviceId.startsWith("ftp-");
  const modal = document.createElement("div");
  modal.id = "explorer-transfer-modal";
  modal.className = "modal-overlay open";

  const sizeText = item.size ? formatBytes(item.size) : "";

  // Identify connected target devices
  const ftpDevices = explorerState.devices.filter((d) =>
    d.id.startsWith("ftp-"),
  );
  const pcDevices = explorerState.devices.filter(
    (d) => !d.id.startsWith("ftp-"),
  );
  const firstFtp = ftpDevices[0];
  const firstPc = pcDevices[0] || { id: "pc-c" };

  let targetOptionsHtml = "";

  if (isFromFtp) {
    // === FROM FTP STORAGE ===
    // Priority 1: Save to LANBeam Default Folder
    // Priority 2: Custom PC Folder picker (Browse...)
    targetOptionsHtml = `
      <!-- Option 1: Default LANBeam Folder -->
      <div id="transfer-opt-primary" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: rgba(var(--accent-rgb), 0.08); border: 1px solid var(--accent-color); border-radius: 12px; cursor: pointer; transition: transform 0.15s, background 0.15s;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">📥</span>
          <div>
            <div style="font-weight: 600; font-size: 14px; color: #fff;">Save to Default LANBeam Folder</div>
            <div id="transfer-opt-path-sub" style="font-size: 11px; color: var(--text-muted); margin-top: 2px; max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Loading...</div>
          </div>
        </div>
        <span style="font-size: 13px; color: var(--accent-color); font-weight: 600;">Default →</span>
      </div>

      <!-- Option 2: Choose folder on PC -->
      <div id="transfer-opt-browse" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; cursor: pointer; transition: border-color 0.15s, background 0.15s;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">📂</span>
          <div>
            <div style="font-weight: 600; font-size: 14px; color: #fff;">Choose Custom PC Folder...</div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">Browse any drive or directory on this PC</div>
          </div>
        </div>
        <span style="font-size: 13px; color: var(--text-muted); font-weight: 500;">Browse →</span>
      </div>
    `;
  } else {
    // === FROM PC DRIVE ===
    // Priority 1: Send directly to Connected Phone FTP Storage
    // Priority 2: Custom PC Folder picker (Browse...)
    const ftpTitle = firstFtp
      ? `Send to ${escapeHtml(firstFtp.name)}`
      : "Send to Phone FTP";
    const ftpSub = firstFtp
      ? "Uploads directly to connected phone storage"
      : "No phone FTP connected yet (connect from + Add FTP)";

    targetOptionsHtml = `
      <!-- Option 1: Send to Phone FTP (Priority) -->
      <div id="transfer-opt-primary" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: ${firstFtp ? "rgba(var(--accent-rgb), 0.08)" : "rgba(255,255,255,0.03)"}; border: 1px solid ${firstFtp ? "var(--accent-color)" : "rgba(255,255,255,0.1)"}; border-radius: 12px; cursor: ${firstFtp ? "pointer" : "default"}; transition: transform 0.15s, background 0.15s;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">📱</span>
          <div>
            <div style="font-weight: 600; font-size: 14px; color: #fff;">${ftpTitle}</div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${ftpSub}</div>
          </div>
        </div>
        <span style="font-size: 13px; color: ${firstFtp ? "var(--accent-color)" : "var(--text-muted)"}; font-weight: 600;">${firstFtp ? "Send →" : "Offline"}</span>
      </div>

      <!-- Option 2: Copy to another PC folder -->
      <div id="transfer-opt-browse" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; cursor: pointer; transition: border-color 0.15s, background 0.15s;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">📁</span>
          <div>
            <div style="font-weight: 600; font-size: 14px; color: #fff;">Copy to Another Folder...</div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">Select destination folder on PC</div>
          </div>
        </div>
        <span style="font-size: 13px; color: var(--text-muted); font-weight: 500;">Browse →</span>
      </div>
    `;
  }

  modal.innerHTML = `
    <div class="modal-card" style="max-width: 520px; width: 92vw; text-align: left; padding: 24px; border: 1px solid rgba(var(--accent-rgb), 0.25); border-radius: 16px; background: #0d0e12; box-shadow: 0 20px 48px rgba(0,0,0,0.85);">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px;">
        <div style="display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 600; color: #fff;">
          <span style="display: inline-flex; width: 32px; height: 32px; border-radius: 8px; background: rgba(var(--accent-rgb), 0.12); align-items: center; justify-content: center; color: var(--accent-color);">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
          </span>
          Transfer ${item.isDirectory ? "Folder" : "File"}
        </div>
        <button type="button" id="transfer-modal-close" style="background: transparent; border: none; color: var(--text-muted); cursor: pointer; font-size: 18px; padding: 4px;">✕</button>
      </div>

      <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 10px; padding: 12px 14px; margin-bottom: 20px; display: flex; align-items: center; gap: 10px;">
        <span style="font-size: 22px;">${item.isDirectory ? "📁" : "📄"}</span>
        <div style="flex: 1; min-width: 0;">
          <div style="font-weight: 600; font-size: 13px; color: #fff; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${escapeHtml(item.name)}</div>
          ${sizeText ? `<div style="font-size: 11px; color: var(--accent-color); margin-top: 2px;">${sizeText}</div>` : ""}
        </div>
      </div>

      <div style="display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px;">
        ${targetOptionsHtml}
      </div>

      <div id="transfer-modal-error" style="display: none; font-size: 12px; color: #ff6b6b; margin-top: 10px; line-height: 1.4;"></div>
    </div>
  `;

  document.body.appendChild(modal);

  const primaryBtn = modal.querySelector("#transfer-opt-primary");
  const browseBtn = modal.querySelector("#transfer-opt-browse");
  const closeBtn = modal.querySelector("#transfer-modal-close");
  const pathSubEl = modal.querySelector("#transfer-opt-path-sub");
  const errorEl = modal.querySelector("#transfer-modal-error");

  let defaultDir = state.settings?.downloadDir || "";
  window.lanbeam.transfer?.defaultDownloadDir?.().then((dir) => {
    if (!defaultDir) defaultDir = dir;
    if (pathSubEl) pathSubEl.textContent = defaultDir || "Downloads\\LANBeam";
  });

  const closeModal = () => modal.remove();
  closeBtn?.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  const executeTransfer = async (targetDir, targetDeviceId) => {
    modal.remove();
    const isOut = !sourceDeviceId.startsWith("ftp-");
    const tid = "ftp-transfer-active";
    updateTransferCard(
      {
        fileId: tid,
        fileName: item.name,
        totalBytes: item.size || 0,
        bytesTransferred: 0,
        peerName: isOut ? firstFtp?.name || "Phone Storage" : "Phone Storage",
        throughputMbps: 0,
        etaMs: 0,
        sparkline: [],
      },
      isOut ? "out" : "in",
    );

    try {
      const res = await window.lanbeam.explorer.transfer({
        transferId: tid,
        sourcePath: item.path,
        targetDir: targetDir,
        sourceDeviceId: sourceDeviceId,
        targetDeviceId: targetDeviceId,
        totalBytes: item.size || 0,
      });
      if (!res.ok) {
        failTransferCard(res.error || "Transfer failed", tid);
      }
    } catch (err) {
      failTransferCard(err.message || "Transfer error", tid);
    }
  };

  if (isFromFtp) {
    // 1. FTP -> Default PC folder
    primaryBtn?.addEventListener("click", () => {
      executeTransfer(defaultDir || "C:\\", firstPc.id);
    });
    // 2. FTP -> Pick PC folder
    browseBtn?.addEventListener("click", async () => {
      try {
        const picked = await window.lanbeam.transfer.pickDownloadDir();
        if (picked) executeTransfer(picked, firstPc.id);
      } catch (err) {
        if (errorEl) {
          errorEl.textContent = "Browse failed: " + err.message;
          errorEl.style.display = "block";
        }
      }
    });
  } else {
    // 1. PC -> Phone FTP (Priority)
    primaryBtn?.addEventListener("click", () => {
      if (!firstFtp) {
        openFtpModal();
        return;
      }
      const remoteDir =
        explorerState.devicePaths[firstFtp.id] || firstFtp.rootPath || "/";
      executeTransfer(remoteDir, firstFtp.id);
    });
    // 2. PC -> Another PC folder
    browseBtn?.addEventListener("click", async () => {
      try {
        const picked = await window.lanbeam.transfer.pickDownloadDir();
        if (picked) executeTransfer(picked, firstPc.id);
      } catch (err) {
        if (errorEl) {
          errorEl.textContent = "Browse failed: " + err.message;
          errorEl.style.display = "block";
        }
      }
    });
  }
}

function updateExplorerSelectionUI() {
  const listEl = document.getElementById("explorer-list");
  if (!listEl) return;
  const rows = listEl.querySelectorAll(".explorer-row");
  rows.forEach((r) => {
    const itemPath = r.getAttribute("data-item-path");
    if (explorerState.selectedPaths.has(itemPath)) {
      r.classList.add("selected");
    } else {
      r.classList.remove("selected");
    }
  });

  let bar = document.getElementById("explorer-batch-bar");
  const count = explorerState.selectedPaths.size;
  const hdrChkS = document.querySelector(
    '.explorer-header-check[data-side="single"]',
  );
  if (hdrChkS) {
    const total = listEl.querySelectorAll(
      ".explorer-row[data-item-path]",
    ).length;
    hdrChkS.classList.toggle("checked", total > 0 && count >= total);
    hdrChkS.classList.toggle("partial", count > 0 && count < total);
  }
  if (!bar && count > 0) {
    bar = document.createElement("div");
    bar.id = "explorer-batch-bar";
    bar.className = "explorer-batch-bar";
    bar.innerHTML = `
      <div class="explorer-batch-count">
        <span class="explorer-batch-count-badge" id="explorer-batch-count-num">0</span>
        <span>Selected</span>
      </div>
      <button type="button" class="explorer-batch-btn-transfer" id="explorer-batch-transfer-btn">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
        Transfer Selected
      </button>
      <button type="button" class="explorer-batch-btn-clear" id="explorer-batch-clear-btn">Deselect</button>
    `;
    const expBody =
      document.getElementById("explorer-list")?.closest(".explorer-body") ||
      document.body; // scoped: never leak into Stream Vault
    expBody.appendChild(bar);

    bar
      .querySelector("#explorer-batch-clear-btn")
      ?.addEventListener("click", (e) => {
        e.stopPropagation();
        explorerState.selectedPaths.clear();
        updateExplorerSelectionUI();
      });

    bar
      .querySelector("#explorer-batch-transfer-btn")
      ?.addEventListener("click", (e) => {
        e.stopPropagation();
        const selectedItems = explorerState.items.filter((it) =>
          explorerState.selectedPaths.has(it.path),
        );
        if (selectedItems.length > 0) {
          showBatchTransferTargetModal(
            selectedItems,
            explorerState.currentDeviceId,
          );
        }
      });
  }

  if (bar) {
    const badge = bar.querySelector("#explorer-batch-count-num");
    if (badge) badge.textContent = count;
    if (count > 0) {
      bar.classList.add("active");
    } else {
      bar.classList.remove("active");
    }
  }
}

function updateSplitSelectionUI(side) {
  const pane = explorerState[side === "left" ? "splitLeft" : "splitRight"];
  const listEl = document.getElementById(`explorer-${side}-list`);
  if (!pane || !listEl) return;
  const livePaths = new Set((pane.items || []).map((it) => it.path));
  for (const p of [...pane.selectedPaths])
    if (!livePaths.has(p)) pane.selectedPaths.delete(p);
  // Reconcile with rendered rows: the .selected class is the visual truth
  listEl.querySelectorAll(".explorer-row[data-item-path]").forEach((r) => {
    const rp = r.getAttribute("data-item-path");
    if (!rp) return;
    if (r.classList.contains("selected")) pane.selectedPaths.add(rp);
    else pane.selectedPaths.delete(rp);
  });
  const count = pane.selectedPaths.size;
  const hdrChk = listEl.parentElement?.querySelector(".explorer-header-check");
  if (hdrChk) {
    const total = listEl.querySelectorAll(
      ".explorer-row[data-item-path]",
    ).length;
    hdrChk.classList.toggle("checked", total > 0 && count >= total);
    hdrChk.classList.toggle("partial", count > 0 && count < total);
  }
  let bar = document.getElementById(`split-batch-bar-${side}`);
  if (count === 0) {
    if (bar) bar.remove();
    return;
  }
  const isLocal = !pane.deviceId || !String(pane.deviceId).startsWith("ftp");
  const otherSide = side === "left" ? "right" : "left";
  if (!bar) {
    bar = document.createElement("div");
    bar.id = `split-batch-bar-${side}`;
    bar.style.cssText =
      "position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:center;gap:4px;padding:4px 10px;margin:0 auto 4px;width:fit-content;border-radius:20px;";
    bar.className = "split-batch-bar";
    listEl.prepend(bar);
  }
  bar.style.display = "flex";
  const btnStyle =
    "background:none;border:none;cursor:pointer;padding:5px;border-radius:5px;color:var(--text-muted);display:flex;align-items:center;justify-content:center;transition:color .15s,background .15s;";
  const delBtnStyle = btnStyle + "color:#ff6b6b88;";
  const selOne =
    count === 1
      ? pane.items.find((it) => pane.selectedPaths.has(it.path))
      : null;
  const canStream =
    !!selOne &&
    !isLocal &&
    !selOne.isDirectory &&
    /\.(mp4|mkv|avi|mov|webm|ts|flv|mp3|flac|m4a|aac|ogg|opus|wav)$/i.test(
      selOne.name || "",
    );
  bar.innerHTML = `
    <span style="font-size:11px;font-weight:500;color:var(--accent-color);opacity:0.7;padding:0 4px;margin-right:2px;">${count}</span>
    <button type="button" data-act="transfer" data-tip="Transfer to other pane" style="${btnStyle}"><svg style="${side === "right" ? "transform:scaleX(-1);" : ""}" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/></svg></button>
    ${`<button type="button" data-act="fmove" data-tip="Move to folder" style="${btnStyle}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-1"/><path d="M2 13h10"/><path d="m9 16 3-3-3-3"/></svg></button><button type="button" data-act="fcopy" data-tip="Copy to folder" style="${btnStyle}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 17.5V8a2 2 0 0 0-2-2h-6.1a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.7 3H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h4"/><rect x="11" y="13" width="11" height="8" rx="2"/></svg></button>`}
    ${canStream ? `<button type="button" data-act="stream" data-tip="Stream in VLC" style="${btnStyle}color:var(--accent-color);"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg></button>` : ""}
    ${count === 1 ? `<button type="button" data-act="rename" data-tip="Rename" style="${btnStyle}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>` : ""}
    <button type="button" data-act="copy" data-tip="Copy path" style="${btnStyle}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></button>
    ${true ? `<button type="button" data-act="delete" data-tip="Delete" style="${delBtnStyle}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg></button>` : ""}
    <button type="button" data-act="clear" data-tip="Clear selection" style="${btnStyle}"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
  `;
  bar.querySelectorAll("button").forEach((b) => {
    const isDelBtn = b.dataset.act === "delete";
    b.addEventListener("mouseover", () => {
      b.style.background = isDelBtn
        ? "rgba(255,107,107,0.12)"
        : "rgba(255,255,255,0.07)";
      b.style.color = isDelBtn ? "#ff6b6b" : "var(--text-primary)";
    });
    b.addEventListener("mouseout", () => {
      b.style.background = "none";
      b.style.color = isDelBtn ? "#ff6b6b88" : "var(--text-muted)";
    });
  });
  bar.querySelector('[data-act="transfer"]')?.addEventListener("click", (e) => {
    e.stopPropagation();
    executeSplitTransfer(side, otherSide);
  });
  const runFolderOp = async (fn) => {
    const sel = pane.items.filter((it) => pane.selectedPaths.has(it.path));
    if (!sel.length) return;
    if (
      await fn({
        deviceId: pane.deviceId,
        currentPath: pane.currentPath,
        items: sel,
      })
    ) {
      pane.selectedPaths.clear();
      updateSplitSelectionUI(side);
      await loadSplitPaneDirectory(side, pane.deviceId, pane.currentPath);
    }
  };
  bar
    .querySelector('[data-act="stream"]')
    ?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const it = pane.items.find((x) => pane.selectedPaths.has(x.path));
      if (!it) return;
      try {
        const rawPath = it.path.replace(/^ftp:\/\/[^/]+/, "") || "/" + it.name;
        await svPlay(pane.deviceId, rawPath, it.name);
      } catch (err) {
        toast("Failed to stream in VLC: " + (err?.message || err));
      }
    });
  bar
    .querySelector('[data-act="rename"]')
    ?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const it = pane.items.find((x) => pane.selectedPaths.has(x.path));
      if (!it) return;
      const nextName = await showExplorerInputModal({
        title: "Rename",
        defaultValue: it.name,
        confirmText: "Rename",
      });
      if (!nextName || nextName === it.name) return;
      const res = await window.lanbeam.explorer.renameItem({
        targetPath: it.path,
        newName: nextName,
      });
      if (!res?.ok) return toast(res?.error || "Rename failed");
      pane.selectedPaths.clear();
      updateSplitSelectionUI(side);
      await loadSplitPaneDirectory(side, pane.deviceId, pane.currentPath);
    });
  bar.querySelector('[data-act="fmove"]')?.addEventListener("click", (e) => {
    e.stopPropagation();
    runFolderOp(explorerSameDeviceMove);
  });
  bar.querySelector('[data-act="fcopy"]')?.addEventListener("click", (e) => {
    e.stopPropagation();
    runFolderOp(explorerSameDeviceCopy);
  });
  bar
    .querySelector('[data-act="copy"]')
    ?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const sel = pane.items.filter((it) => pane.selectedPaths.has(it.path));
      try {
        await navigator.clipboard.writeText(sel.map((i) => i.path).join("\n"));
        if (typeof showToast === "function")
          showToast(sel.length > 1 ? "Paths copied" : "Path copied");
      } catch {}
    });
  bar
    .querySelector('[data-act="delete"]')
    ?.addEventListener("click", async (e) => {
      e.stopPropagation();
      const sel = pane.items.filter((it) => pane.selectedPaths.has(it.path));
      if (!sel.length) return;
      const paneFtp = String(pane.deviceId || "").startsWith("ftp");
      const ok = await showExplorerConfirmModal({
        title: paneFtp ? "Delete from Phone" : "Move to Recycle Bin",
        message: paneFtp
          ? sel.length > 1
            ? `Permanently delete ${sel.length} items from phone?`
            : `Permanently delete "${sel[0].name}" from phone?`
          : sel.length > 1
            ? `Move ${sel.length} items to Recycle Bin?`
            : `Move "${sel[0].name}" to Recycle Bin?`,
        confirmText: "Delete",
      });
      if (!ok) return;
      toast(
        `Deleting ${sel.length > 1 ? sel.length + " items" : `"${sel[0].name}"`}...`,
      );
      let failed = 0;
      for (const it of sel) {
        const res = await window.lanbeam.explorer.deleteItem(it.path);
        if (!res?.ok) failed++;
      }
      pane.selectedPaths.clear();
      updateSplitSelectionUI(side);
      await loadSplitPaneDirectory(side, pane.deviceId, pane.currentPath);
      if (typeof updatePcStoragePill === "function") updatePcStoragePill();
      if (failed) {
        toast(`Failed to delete ${failed} item(s)`);
      } else {
        toast(paneFtp ? `Deleted from phone` : `Moved to Recycle Bin`);
      }
    });
  bar.querySelector('[data-act="clear"]')?.addEventListener("click", (e) => {
    e.stopPropagation();
    pane.selectedPaths.clear();
    listEl.querySelectorAll(".explorer-row.selected").forEach((r) => {
      r.classList.remove("selected");
      const cb = r.querySelector(".explorer-checkbox");
      if (cb) cb.checked = false;
    });
    updateSplitSelectionUI(side);
  });
  // Float: take no layout space so rows never shift when the bar appears/disappears
  bar.style.marginBottom = "0";
  const h = bar.getBoundingClientRect().height || bar.offsetHeight;
  bar.style.marginBottom = `-${Math.round(h)}px`;
  bar.style.setProperty("--sbb-mb", `-${Math.round(h)}px`);
  bar.style.pointerEvents = "auto";
}

function attachGenericLasso({
  container,
  targetContainer,
  rowSelector,
  getItemKey,
  selectedSet,
  onSelectionChanged,
  accept,
}) {
  if (!container) return;
  const targetEl = targetContainer || container;
  // One lasso per (container, target) pair; a container may host several.
  if (!container._lassoTargets) container._lassoTargets = new Set();
  if (container._lassoTargets.has(targetEl)) return;
  container._lassoTargets.add(targetEl);

  let isSelecting = false;
  let lassoBox = null;
  let scrollInterval = null;
  let lastClientY = 0;
  let lastClientX = 0;
  let lastCtrl = false;
  let startClientX = 0;
  let startClientY = 0;
  let startScrollTop = 0;
  let initialSelectedAtDragStart = new Set();
  let hasMoved = false;

  // Suppress native drag-and-drop while lasso is in progress
  const blockDrag = (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
  };

  const autoScroll = () => {
    if (!isSelecting) return;
    const rect = targetEl.getBoundingClientRect();
    const zone = 28,
      speed = 12;
    if (lastClientY < rect.top + zone)
      targetEl.scrollTop -=
        Math.min(1, (rect.top + zone - lastClientY) / zone) * speed;
    else if (lastClientY > rect.bottom - zone)
      targetEl.scrollTop +=
        Math.min(1, (lastClientY - (rect.bottom - zone)) / zone) * speed;
    // Re-evaluate every tick: rows move under a stationary cursor while
    // auto-scrolling, so selection must not wait for the next mousemove.
    updateLasso();
  };

  // Anchor is stored in content space (start point + scroll delta) so rows
  // scrolled out of view stay inside the lasso instead of being deselected.
  const updateLasso = () => {
    if (!isSelecting || !lassoBox) return;
    const anchorY = startClientY - (targetEl.scrollTop - startScrollTop);
    const top = Math.min(anchorY, lastClientY);
    const bottom = Math.max(anchorY, lastClientY);
    const left = Math.min(startClientX, lastClientX);
    const right = Math.max(startClientX, lastClientX);

    const cr = targetEl.getBoundingClientRect();
    const vTop = Math.max(top, cr.top);
    const vBottom = Math.min(bottom, cr.bottom);
    lassoBox.style.left = left + "px";
    lassoBox.style.top = vTop + "px";
    lassoBox.style.width = right - left + "px";
    lassoBox.style.height = Math.max(0, vBottom - vTop) + "px";

    const lasso = { left, top, right, bottom };
    const additive = lastCtrl;

    targetEl.querySelectorAll(rowSelector).forEach((r) => {
      const rr = r.getBoundingClientRect();
      // Pointer-accurate: a row is hit only if the lasso overlaps it AND either
      // the start/end pointer is inside it, or the lasso covers its centre line.
      // A row the lasso merely grazes (e.g. the one just above the start) is ignored.
      const overlapY =
        Math.min(rr.bottom, lasso.bottom) - Math.max(rr.top, lasso.top);
      const mid = (rr.top + rr.bottom) / 2;
      const inRow = (y) => y >= rr.top && y <= rr.bottom;
      const hit =
        rr.left <= lasso.right &&
        rr.right >= lasso.left &&
        overlapY > 0 &&
        (inRow(anchorY) ||
          inRow(lastClientY) ||
          (lasso.top <= mid && lasso.bottom >= mid));
      const key = getItemKey(r);
      if (!key) return;

      if (additive) {
        if (hit)
          initialSelectedAtDragStart.has(key)
            ? selectedSet.delete(key)
            : selectedSet.add(key);
        else
          initialSelectedAtDragStart.has(key)
            ? selectedSet.add(key)
            : selectedSet.delete(key);
      } else {
        if (hit) selectedSet.add(key);
        else if (!initialSelectedAtDragStart.has(key)) selectedSet.delete(key);
      }
    });

    onSelectionChanged();
  };

  const onMouseMove = (mv) => {
    lastClientY = mv.clientY;
    lastClientX = mv.clientX;
    lastCtrl = mv.ctrlKey || mv.metaKey;
    const dx = mv.clientX - startClientX;
    const dy = mv.clientY - startClientY;

    if (!hasMoved && Math.hypot(dx, dy) > 3) {
      hasMoved = true;
      isSelecting = true;
      document._lassoDragging = true;

      // Disarm all rows from native HTML5 drag immediately so lasso wins
      targetEl.querySelectorAll(rowSelector).forEach((r) => {
        r.draggable = false;
        r.removeAttribute("draggable");
      });

      // Block native DnD so our lasso wins
      window.addEventListener("dragstart", blockDrag, true);

      lassoBox = document.createElement("div");
      lassoBox.className = "explorer-lasso-box";
      lassoBox.style.cssText =
        "position:fixed;pointer-events:none;z-index:2147483647;border:1px solid var(--accent-color);background:rgba(var(--accent-rgb, 0, 194, 168), 0.18);box-shadow:0 0 10px rgba(var(--accent-rgb, 0, 194, 168), 0.25);";
      document.body.appendChild(lassoBox);

      scrollInterval = setInterval(autoScroll, 16);
    }

    if (!isSelecting || !lassoBox) return;

    mv.preventDefault(); // prevent browser text selection while lassoing
    updateLasso();
  };

  const onMouseUp = () => {
    window.removeEventListener("mousemove", onMouseMove);
    window.removeEventListener("mouseup", onMouseUp);
    window.removeEventListener("dragstart", blockDrag, true);

    if (scrollInterval) {
      clearInterval(scrollInterval);
      scrollInterval = null;
    }
    if (lassoBox) {
      lassoBox.remove();
      lassoBox = null;
    }

    if (isSelecting) {
      // Prevent subsequent row click event from firing after lasso release
      const captureClickPrevent = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        window.removeEventListener("click", captureClickPrevent, true);
      };
      window.addEventListener("click", captureClickPrevent, true);
    }

    isSelecting = false;
    hasMoved = false;
    document._lassoDragging = false;
  };

  container.addEventListener("mousedown", (e) => {
    // Only one lasso may run per mousedown (outer pane + inner list both attach)
    if (e._lassoClaimed) return;
    if (accept && !accept(e)) return;
    if (e.button !== 0) return;
    if (e.button !== 0) return;
    // Don't start lasso if clicking directly on buttons, inputs, links, or the checkbox itself
    if (
      e.target.closest(
        ".explorer-row-action-btn, button, input, a, .dropdown-trigger, .dropdown-menu, .path-crumb, .explorer-header-check",
      )
    )
      return;
    if (e.target.closest(".explorer-row-checkbox, .cloud-item-check")) return;

    // If mousedown starts on a row's filename/icon (the draggable area) without Ctrl/Shift,
    // this is a file click / drag-and-drop intent, NOT a lasso start!
    const clickedRow = e.target.closest(rowSelector);
    const clickedColCheck = e.target.closest(".col-check");
    if (
      clickedRow &&
      !clickedColCheck &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.shiftKey
    ) {
      // Allow native HTML5 drag-and-drop or row click to proceed normally
      return;
    }

    const isCtrl = e.ctrlKey || e.metaKey;
    const isShift = e.shiftKey;

    // If clicking outside rows on empty space without Ctrl/Shift, clear selection
    if (!isCtrl && !isShift && !clickedRow) {
      selectedSet.clear();
      onSelectionChanged();
    }

    e._lassoClaimed = true;
    initialSelectedAtDragStart = new Set(selectedSet);
    startClientX = e.clientX;
    startClientY = e.clientY;
    lastClientY = e.clientY;
    lastClientX = e.clientX;
    startScrollTop = targetEl.scrollTop;
    hasMoved = false;
    document._lassoDragging = false;

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  });
}

function initExplorerLasso() {
  const listEl = document.getElementById("explorer-list");
  const singleBody = document.getElementById("explorer-single-body") || listEl;
  if (!listEl) return;
  attachGenericLasso({
    container: singleBody,
    targetContainer: listEl,
    rowSelector: ".explorer-row",
    getItemKey: (r) => r.getAttribute("data-item-path"),
    selectedSet: explorerState.selectedPaths,
    onSelectionChanged: () => updateExplorerSelectionUI(),
  });
}

function sortFileItems(items, by = "name", dir = "asc") {
  const m = dir === "desc" ? -1 : 1;
  return [...items].sort((a, b) => {
    if (!!a.isDirectory !== !!b.isDirectory) return a.isDirectory ? -1 : 1;
    if (by === "size") return ((a.size || 0) - (b.size || 0)) * m;
    if (by === "date")
      return (
        (((a.mtime ?? a.mtimeMs) || 0) - ((b.mtime ?? b.mtimeMs) || 0)) * m
      );
    return (
      String(a.name || "").localeCompare(String(b.name || ""), undefined, {
        sensitivity: "base",
      }) * m
    );
  });
}

const SORT_ARROW = (dir) =>
  `<svg class="sort-arrow" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${dir === "desc" ? "M12 5v14M19 12l-7 7-7-7" : "M12 19V5M5 12l7-7 7 7"}"/></svg>`;

function bindSortHeaders(headerEl, stateObj, onSort) {
  if (!headerEl || headerEl._sortBound) return;
  headerEl._sortBound = true;
  const cols = [
    [headerEl.querySelector(".col-name"), "name", "NAME"],
    [headerEl.querySelector(".col-size"), "size", "SIZE"],
    [headerEl.querySelector(".col-date"), "date", "MODIFIED"],
    [headerEl.querySelector(".sort-pill"), "date", "Date"],
  ];
  const sync = () => {
    cols.forEach(([el, key, label]) => {
      if (!el) return;
      el.style.cursor = "pointer";
      el.style.userSelect = "none";
      const active = stateObj.sortBy === key;
      if (el.classList.contains("sort-pill")) {
        el.classList.toggle("active", active);
        el.innerHTML = active
          ? stateObj.sortDir === "desc"
            ? `Newest ${SORT_ARROW("desc")}`
            : `Oldest ${SORT_ARROW("asc")}`
          : "Date";
        return;
      }
      el.innerHTML = active
        ? `${label} ${SORT_ARROW(stateObj.sortDir)}`
        : label;
      el.style.color = active ? "var(--accent-color)" : "";
    });
  };
  cols.forEach(([el, key]) => {
    if (!el) return;
    el.addEventListener("click", () => {
      if (stateObj.sortBy === key)
        stateObj.sortDir = stateObj.sortDir === "asc" ? "desc" : "asc";
      else {
        stateObj.sortBy = key;
        stateObj.sortDir = key === "name" ? "asc" : "desc";
      }
      sync();
      onSort();
    });
  });
  sync();
}

function renderExplorerList(items) {
  const listEl = document.getElementById("explorer-list");
  if (!listEl) return;
  if (!explorerState.sortBy) {
    explorerState.sortBy = "name";
    explorerState.sortDir = "asc";
  }
  bindSortHeaders(listEl.previousElementSibling, explorerState, () =>
    renderExplorerList(explorerState.items),
  );
  items = sortFileItems(
    items || [],
    explorerState.sortBy,
    explorerState.sortDir,
  );
  if (!listEl._ctxBound) {
    listEl._ctxBound = true;
    const onEmptyCtx = (e) => {
      if (e.target.closest(".explorer-row, button, input")) return;
      e.preventDefault();
      e.stopPropagation();
      showExplorerContextMenu(e.clientX, e.clientY, null);
    };
    listEl.addEventListener("contextmenu", onEmptyCtx);
    listEl.parentElement?.addEventListener("contextmenu", onEmptyCtx);
  }
  listEl.innerHTML = "";

  if (!explorerState.selectedPaths) explorerState.selectedPaths = new Set();

  if (!items || items.length === 0) {
    listEl.innerHTML =
      '<div style="padding: 24px; text-align: center; color: var(--text-muted);">Empty folder</div>';
    return;
  }

  let lastClickedIndex = -1;

  items.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "explorer-row";
    row.setAttribute("data-item-path", item.path);
    row.setAttribute("data-item-index", index);

    const isSelected = explorerState.selectedPaths.has(item.path);
    if (isSelected) row.classList.add("selected");

    const iconSvg = item.isDirectory
      ? '<span class="item-icon folder"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>'
      : '<span class="item-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg></span>';

    const checkSvg = `<span class="explorer-row-checkbox" data-tip="Select"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="2,8 6,12 14,4"/></svg></span>`;

    const sizeText = item.isDirectory ? "--" : formatBytes(item.size);
    const dateText = item.mtime
      ? new Date(item.mtime).toLocaleDateString()
      : "";

    row.innerHTML = `
      <span class="col-check">${checkSvg}</span>
      <span class="col-name" data-tip="${escapeHtml(item.name)}">${iconSvg} <span>${escapeHtml(item.name)}</span></span>
      <span class="col-size">${sizeText}</span>
      <span class="col-date">${dateText}</span>
      <span class="col-actions">
        <button type="button" class="explorer-row-action-btn" data-tip="Transfer">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
        </button>
      </span>
    `;

    // Checkbox click — toggle selection without navigation
    const cb = row.querySelector(".explorer-row-checkbox");
    cb.addEventListener("click", (e) => {
      e.stopPropagation();
      if (explorerState.selectedPaths.has(item.path)) {
        explorerState.selectedPaths.delete(item.path);
        row.classList.remove("selected");
        cb.setAttribute("data-tip", "Select");
      } else {
        explorerState.selectedPaths.add(item.path);
        row.classList.add("selected");
        cb.setAttribute("data-tip", "Selected");
      }
      lastClickedIndex = index;
      updateExplorerSelectionUI();
    });

    const actionBtn = row.querySelector(".explorer-row-action-btn");
    actionBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      showTransferTargetModal(item, explorerState.currentDeviceId);
    });

    // Native OS drag-out for local files
    row.draggable = false;
    row.addEventListener("mousedown", (e) => {
      if (
        !e.target.closest(
          ".col-check, .explorer-row-checkbox, .explorer-row-action-btn, button",
        )
      ) {
        if (String(explorerState.currentDeviceId || "").startsWith("ftp")) {
          row.draggable = false;
          if (
            e.button === 0 &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.shiftKey &&
            !item.isDirectory
          )
            beginFtpOutDrag(e, item, row);
          return;
        }
        row.draggable = true;
      } else {
        row.draggable = false;
      }
    });
    row.addEventListener("dragend", () => {
      row.draggable = false;
    });
    row.addEventListener("dragstart", (e) => {
      if (!row.draggable || document._lassoDragging) {
        e.preventDefault();
        return;
      }
      const isLocal = !String(explorerState.currentDeviceId || "").startsWith(
        "ftp",
      );
      if (!isLocal || item.isDirectory) {
        e.preventDefault();
        return;
      }
      const draggedItems = explorerState.selectedPaths.has(item.path)
        ? (listEl._explorerItems || [item]).filter(
            (it) => explorerState.selectedPaths.has(it.path) && !it.isDirectory,
          )
        : [item];
      const paths = draggedItems.map((it) => it.path);
      if (!paths.length) {
        e.preventDefault();
        return;
      }
      e.preventDefault(); // let Electron handle the native drag
      // Ghost badge
      const badge = document.createElement("div");
      badge.style.cssText =
        "position:absolute;top:-1000px;left:-1000px;padding:6px 12px;background:#181920;border:1px solid rgba(var(--accent-rgb),0.5);border-radius:8px;color:#fff;font-size:12px;display:flex;align-items:center;gap:6px;pointer-events:none;";
      badge.innerHTML = `<span>${paths.length > 1 ? "📁" : "📄"}</span><span>${paths.length > 1 ? `${paths.length} items` : escapeHtml(item.name)}</span>`;
      document.body.appendChild(badge);
      setTimeout(() => badge.remove(), 0);
      window.lanbeam?.app?.startDrag(paths.length === 1 ? paths[0] : paths);
    });

    // Right-click context menu
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      let tempSelect = null;
      if (!explorerState.selectedPaths.has(item.path)) {
        explorerState.selectedPaths.clear();
        listEl
          .querySelectorAll(".explorer-row.selected")
          .forEach((r) => r.classList.remove("selected"));
        explorerState.selectedPaths.add(item.path);
        row.classList.add("selected");
        updateExplorerSelectionUI();
        tempSelect = () => {
          explorerState.selectedPaths.delete(item.path);
          row.classList.remove("selected");
          updateExplorerSelectionUI();
        };
      }
      showExplorerContextMenu(e.clientX, e.clientY, item, {
        onDismiss: tempSelect,
      });
    });

    // Double-click always navigates folder even if selection is active
    row.addEventListener("dblclick", (e) => {
      if (item.isDirectory) {
        e.stopPropagation();
        explorerState.historyStack.push(explorerState.currentPath);
        loadExplorerDirectory(explorerState.currentDeviceId, item.path);
      }
    });

    row.addEventListener("click", (e) => {
      e.stopPropagation();

      // Ctrl+click: toggle selection
      if (e.ctrlKey || e.metaKey) {
        if (explorerState.selectedPaths.has(item.path)) {
          explorerState.selectedPaths.delete(item.path);
          row.classList.remove("selected");
        } else {
          explorerState.selectedPaths.add(item.path);
          row.classList.add("selected");
        }
        lastClickedIndex = index;
        updateExplorerSelectionUI();
        return;
      }

      // Shift+click: range select
      if (e.shiftKey && lastClickedIndex >= 0) {
        const start = Math.min(lastClickedIndex, index);
        const end = Math.max(lastClickedIndex, index);
        const rows = listEl.querySelectorAll(".explorer-row");
        for (let i = start; i <= end; i++) {
          const r = rows[i];
          const p = r.getAttribute("data-item-path");
          if (p) {
            explorerState.selectedPaths.add(p);
            r.classList.add("selected");
          }
        }
        updateExplorerSelectionUI();
        return;
      }

      // If any items are selected, plain click toggles this item in selection
      if (explorerState.selectedPaths.size > 0) {
        if (explorerState.selectedPaths.has(item.path)) {
          explorerState.selectedPaths.delete(item.path);
          row.classList.remove("selected");
        } else {
          explorerState.selectedPaths.add(item.path);
          row.classList.add("selected");
        }
        lastClickedIndex = index;
        updateExplorerSelectionUI();
        return;
      }

      // Normal click with no selection active:
      // Clicking filename of a directory navigates directory.
      // Clicking filename of a file goes directly to the destination choice modal without unnecessary selection step.
      lastClickedIndex = index;
      if (item.isDirectory) {
        if (e.altKey) {
          showTransferTargetModal(item, explorerState.currentDeviceId);
        } else {
          explorerState.historyStack.push(explorerState.currentPath);
          loadExplorerDirectory(explorerState.currentDeviceId, item.path);
        }
      } else {
        showTransferTargetModal(item, explorerState.currentDeviceId);
      }
    });

    listEl.appendChild(row);
  });

  // Store items on the list for lasso use
  listEl._explorerItems = items;
  initExplorerLasso(listEl, items);
  updateExplorerSelectionUI();
}

function navigateExplorerUp() {
  if (explorerState.historyStack.length > 0) {
    const prev = explorerState.historyStack.pop();
    loadExplorerDirectory(explorerState.currentDeviceId, prev);
    return;
  }
  const curr = explorerState.currentPath;
  const parent = curr.replace(/[/\\][^/\\]+[/\\]?$/, "");
  if (parent && parent !== curr) {
    loadExplorerDirectory(explorerState.currentDeviceId, parent);
  }
}

function showBatchTransferTargetModal(items, sourceDeviceId) {
  if (!items || items.length === 0) return;
  if (items.length === 1) {
    showTransferTargetModal(items[0], sourceDeviceId);
    return;
  }

  const existing = document.getElementById("explorer-transfer-modal");
  if (existing) existing.remove();

  const isFromFtp = sourceDeviceId && sourceDeviceId.startsWith("ftp-");
  const modal = document.createElement("div");
  modal.id = "explorer-transfer-modal";
  modal.className = "modal-overlay open";

  const totalBytes = items.reduce((acc, it) => acc + (it.size || 0), 0);
  const sizeText = totalBytes ? formatBytes(totalBytes) : "";

  const ftpDevices = explorerState.devices.filter((d) =>
    d.id.startsWith("ftp-"),
  );
  const pcDevices = explorerState.devices.filter(
    (d) => !d.id.startsWith("ftp-"),
  );
  const firstFtp = ftpDevices[0];
  const firstPc = pcDevices[0] || { id: "pc-c" };

  let targetOptionsHtml = "";
  if (isFromFtp) {
    targetOptionsHtml = `
      <div id="transfer-opt-primary" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: rgba(var(--accent-rgb), 0.08); border: 1px solid var(--accent-color); border-radius: 12px; cursor: pointer; transition: transform 0.15s, background 0.15s;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">📥</span>
          <div>
            <div style="font-weight: 600; font-size: 14px; color: #fff;">Save All to Default Folder</div>
            <div id="transfer-opt-path-sub" style="font-size: 11px; color: var(--text-muted); margin-top: 2px; max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">Loading...</div>
          </div>
        </div>
        <span style="font-size: 13px; color: var(--accent-color); font-weight: 600;">Queue All →</span>
      </div>
      <div id="transfer-opt-browse" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; cursor: pointer; transition: border-color 0.15s, background 0.15s;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">📂</span>
          <div>
            <div style="font-weight: 600; font-size: 14px; color: #fff;">Choose Custom PC Folder...</div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">Browse any folder on this PC for all ${items.length} items</div>
          </div>
        </div>
        <span style="font-size: 13px; color: var(--text-muted); font-weight: 500;">Browse →</span>
      </div>
    `;
  } else {
    const ftpTitle = firstFtp
      ? `Send All to ${escapeHtml(firstFtp.name)}`
      : "Send to Phone FTP";
    const ftpSub = firstFtp
      ? `Uploads all ${items.length} items to phone storage`
      : "No phone FTP connected";
    targetOptionsHtml = `
      <div id="transfer-opt-primary" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: ${firstFtp ? "rgba(var(--accent-rgb), 0.08)" : "rgba(255,255,255,0.03)"}; border: 1px solid ${firstFtp ? "var(--accent-color)" : "rgba(255,255,255,0.1)"}; border-radius: 12px; cursor: ${firstFtp ? "pointer" : "default"}; transition: transform 0.15s, background 0.15s;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">📱</span>
          <div>
            <div style="font-weight: 600; font-size: 14px; color: #fff;">${ftpTitle}</div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">${ftpSub}</div>
          </div>
        </div>
        <span style="font-size: 13px; color: ${firstFtp ? "var(--accent-color)" : "var(--text-muted)"}; font-weight: 600;">${firstFtp ? "Queue All →" : "Offline"}</span>
      </div>
      <div id="transfer-opt-browse" style="display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; background: var(--bg-elev-1); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; cursor: pointer; transition: border-color 0.15s, background 0.15s;">
        <div style="display: flex; align-items: center; gap: 12px;">
          <span style="font-size: 24px;">📁</span>
          <div>
            <div style="font-weight: 600; font-size: 14px; color: #fff;">Copy to Another Folder...</div>
            <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">Select destination folder on PC</div>
          </div>
        </div>
        <span style="font-size: 13px; color: var(--text-muted); font-weight: 500;">Browse →</span>
      </div>
    `;
  }

  modal.innerHTML = `
    <div class="modal-card" style="max-width: 520px; width: 92vw; text-align: left; padding: 24px; border: 1px solid rgba(var(--accent-rgb), 0.25); border-radius: 16px; background: #0d0e12; box-shadow: 0 20px 48px rgba(0,0,0,0.85);">
      <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px;">
        <div style="display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 600; color: #fff;">
          <span style="display: inline-flex; width: 32px; height: 32px; border-radius: 8px; background: rgba(var(--accent-rgb), 0.12); align-items: center; justify-content: center; color: var(--accent-color);">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
          </span>
          Batch Transfer (${items.length} items)
        </div>
        <button type="button" id="transfer-modal-close" style="background: transparent; border: none; color: var(--text-muted); cursor: pointer; font-size: 18px; padding: 4px;">✕</button>
      </div>

      <div style="background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.06); border-radius: 10px; padding: 12px 14px; margin-bottom: 20px; display: flex; align-items: center; gap: 10px;">
        <span style="font-size: 22px;">📦</span>
        <div style="flex: 1; min-width: 0;">
          <div style="font-weight: 600; font-size: 13px; color: #fff;">${items.length} files & folders queued</div>
          ${sizeText ? `<div style="font-size: 11px; color: var(--accent-color); margin-top: 2px;">Total size: ${sizeText}</div>` : ""}
        </div>
      </div>

      <div style="display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px;">
        ${targetOptionsHtml}
      </div>

      <div id="transfer-modal-error" style="display: none; font-size: 12px; color: #ff6b6b; margin-top: 10px; line-height: 1.4;"></div>
    </div>
  `;

  document.body.appendChild(modal);

  const primaryBtn = modal.querySelector("#transfer-opt-primary");
  const browseBtn = modal.querySelector("#transfer-opt-browse");
  const closeBtn = modal.querySelector("#transfer-modal-close");
  const pathSubEl = modal.querySelector("#transfer-opt-path-sub");

  let defaultDir = state.settings?.downloadDir || "";
  window.lanbeam.transfer?.defaultDownloadDir?.().then((dir) => {
    if (!defaultDir) defaultDir = dir;
    if (pathSubEl) pathSubEl.textContent = defaultDir || "Downloads\\LANBeam";
  });

  const closeModal = () => modal.remove();
  closeBtn?.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  const executeBatch = async (targetDir, targetDeviceId) => {
    modal.remove();
    explorerState.selectedPaths.clear();
    updateExplorerSelectionUI();

    const isOut = !sourceDeviceId.startsWith("ftp-");
    const peerName = isOut
      ? firstFtp?.name || "Phone Storage"
      : "Phone Storage";

    toast(`Starting queue of ${items.length} transfers...`);

    // Sequential queue loop
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const tid =
        "batch-xfer-" +
        Date.now().toString(36) +
        Math.random().toString(36).slice(2, 6);

      updateTransferCard(
        {
          fileId: tid,
          fileName: `[${i + 1}/${items.length}] ${it.name}`,
          totalBytes: it.size || 0,
          bytesTransferred: 0,
          peerName: peerName,
          throughputMbps: 0,
          etaMs: 0,
          sparkline: [],
        },
        isOut ? "out" : "in",
      );

      try {
        await window.lanbeam.explorer.transfer({
          transferId: tid,
          sourcePath: it.path,
          targetDir: targetDir,
          sourceDeviceId: sourceDeviceId,
          targetDeviceId: targetDeviceId,
          totalBytes: it.size || 0,
        });
        // explorer.transfer() already awaits completion — proceed to next item
      } catch (err) {
        console.error("Batch item failed:", it.name, err);
        failTransferCard(err.message || "Transfer error", tid);
      }
    }
    toast(`Completed all ${items.length} transfers!`);
  };

  if (isFromFtp) {
    primaryBtn?.addEventListener("click", () =>
      executeBatch(defaultDir || "C:\\", firstPc.id),
    );
    browseBtn?.addEventListener("click", async () => {
      const picked = await window.lanbeam.transfer.pickDownloadDir();
      if (picked) executeBatch(picked, firstPc.id);
    });
  } else {
    primaryBtn?.addEventListener("click", () => {
      if (!firstFtp) {
        openFtpModal();
        return;
      }
      const remoteDir =
        explorerState.devicePaths[firstFtp.id] || firstFtp.rootPath || "/";
      executeBatch(remoteDir, firstFtp.id);
    });
    browseBtn?.addEventListener("click", async () => {
      const picked = await window.lanbeam.transfer.pickDownloadDir();
      if (picked) executeBatch(picked, firstPc.id);
    });
  }
}

/* ==========================================================================
   Explorer Split View (Dual-Pane Side-by-Side FTP / PC)
   ========================================================================== */

function toggleExplorerSplitView() {
  explorerState.isSplitView = !explorerState.isSplitView;
  saveExplorerPersistence();
  applyExplorerSplitView(explorerState.isSplitView);
}

function updateExplorerSplitSelects() {
  const leftRoot = document.getElementById("dropdown-explorer-left-device");
  const rightRoot = document.getElementById("dropdown-explorer-right-device");
  if (!leftRoot || !rightRoot) return;

  const devices = explorerState.devices || [];

  const setupDropdown = (root, currentDevId, onSelect) => {
    const trigger = root.querySelector(".dropdown-trigger");
    const label = root.querySelector(".dropdown-selected");
    const menu = root.querySelector(".dropdown-menu");
    if (!trigger || !label || !menu) return;

    const currentDev = devices.find((d) => d.id === currentDevId);
    if (currentDev) {
      const icon = currentDev.id.startsWith("ftp-") ? "📱" : "💻";
      label.textContent = `${icon} ${currentDev.name}`;
      root.dataset.value = currentDev.id;
    } else {
      label.textContent = "Select storage...";
    }

    menu.innerHTML = "";
    devices.forEach((dev) => {
      const isFtp = dev.id.startsWith("ftp-");
      const icon = isFtp ? "📱" : "💻";
      const item = document.createElement("div");
      item.className =
        "dropdown-item" + (dev.id === currentDevId ? " selected" : "");
      item.dataset.value = dev.id;
      item.textContent = `${icon} ${dev.name}`;
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        label.textContent = `${icon} ${dev.name}`;
        root.dataset.value = dev.id;
        menu
          .querySelectorAll(".dropdown-item")
          .forEach((it) => it.classList.toggle("selected", it === item));
        root.classList.remove("open");
        onSelect(dev.id);
      });
      menu.appendChild(item);
    });

    // Add connect FTP item option
    const addFtpItem = document.createElement("div");
    addFtpItem.className = "dropdown-item";
    addFtpItem.style.cssText =
      "color: var(--accent-color); font-weight: 600; border-top: 1px solid var(--border); margin-top: 4px; padding-top: 8px;";
    addFtpItem.innerHTML = `<span>+ Connect Phone FTP...</span>`;
    addFtpItem.addEventListener("click", (e) => {
      e.stopPropagation();
      root.classList.remove("open");
      openFtpModal();
    });
    menu.appendChild(addFtpItem);
  };

  setupDropdown(leftRoot, explorerState.splitLeft.deviceId, (devId) => {
    const dev = explorerState.devices.find((d) => d.id === devId);
    explorerState.splitLeft.deviceId = devId;
    explorerState.splitLeft.historyStack = [];
    explorerState.splitLeft.selectedPaths.clear();
    const p = explorerState.devicePaths[devId] || dev?.rootPath || "";
    loadSplitPaneDirectory("left", devId, p);
  });

  setupDropdown(rightRoot, explorerState.splitRight.deviceId, (devId) => {
    const dev = explorerState.devices.find((d) => d.id === devId);
    explorerState.splitRight.deviceId = devId;
    explorerState.splitRight.historyStack = [];
    explorerState.splitRight.selectedPaths.clear();
    const p = explorerState.devicePaths[devId] || dev?.rootPath || "";
    loadSplitPaneDirectory("right", devId, p);
  });
}

function setupExplorerSplitDefaults() {
  const devices = explorerState.devices || [];
  const pcDev = devices.find((d) => !d.id.startsWith("ftp-")) || devices[0];
  const ftpDev =
    devices.find((d) => d.id.startsWith("ftp-")) || devices[1] || devices[0];

  if (!explorerState.splitLeft.deviceId && pcDev) {
    explorerState.splitLeft.deviceId = pcDev.id;
    explorerState.splitLeft.currentPath =
      explorerState.devicePaths[pcDev.id] || pcDev.rootPath || "";
  }
  if (!explorerState.splitRight.deviceId && ftpDev) {
    explorerState.splitRight.deviceId = ftpDev.id;
    explorerState.splitRight.currentPath =
      explorerState.devicePaths[ftpDev.id] || ftpDev.rootPath || "";
  }

  updateExplorerSplitSelects();
  if (explorerState.splitLeft.deviceId) {
    loadSplitPaneDirectory(
      "left",
      explorerState.splitLeft.deviceId,
      explorerState.splitLeft.currentPath,
    );
  }
  if (explorerState.splitRight.deviceId) {
    loadSplitPaneDirectory(
      "right",
      explorerState.splitRight.deviceId,
      explorerState.splitRight.currentPath,
    );
  }
}

function initExplorerSplitControls() {
  const leftDropdown = document.getElementById("dropdown-explorer-left-device");
  const rightDropdown = document.getElementById(
    "dropdown-explorer-right-device",
  );

  const bindTrigger = (root) => {
    if (!root) return;
    const trigger = root.querySelector(".dropdown-trigger");
    trigger?.addEventListener("click", (e) => {
      e.stopPropagation();
      document.querySelectorAll(".custom-dropdown.open").forEach((d) => {
        if (d !== root) d.classList.remove("open");
      });
      root.classList.toggle("open");
    });
  };

  bindTrigger(leftDropdown);
  bindTrigger(rightDropdown);

  const leftUp = document.getElementById("explorer-left-up-btn");
  const rightUp = document.getElementById("explorer-right-up-btn");
  const leftRefresh = document.getElementById("explorer-left-refresh-btn");
  const rightRefresh = document.getElementById("explorer-right-refresh-btn");
  const btnTransferRight = document.getElementById(
    "explorer-split-transfer-right",
  );
  const btnTransferLeft = document.getElementById(
    "explorer-split-transfer-left",
  );

  leftUp?.addEventListener("click", () => navigateSplitPaneUp("left"));
  rightUp?.addEventListener("click", () => navigateSplitPaneUp("right"));

  leftRefresh?.addEventListener("click", () => {
    if (explorerState.splitLeft.deviceId) {
      loadSplitPaneDirectory(
        "left",
        explorerState.splitLeft.deviceId,
        explorerState.splitLeft.currentPath,
      );
    }
  });

  rightRefresh?.addEventListener("click", () => {
    if (explorerState.splitRight.deviceId) {
      loadSplitPaneDirectory(
        "right",
        explorerState.splitRight.deviceId,
        explorerState.splitRight.currentPath,
      );
    }
  });

  btnTransferRight?.addEventListener("click", () => {
    executeSplitTransfer("left", "right");
  });

  btnTransferLeft?.addEventListener("click", () => {
    executeSplitTransfer("right", "left");
  });

  setupSplitPaneDragDrop("left");
  setupSplitPaneDragDrop("right");

  // Attach outer card lasso so user can drag from outside the card / padding / header into rows!
  ["left", "right"].forEach((side) => {
    const paneEl = document.getElementById(`explorer-pane-${side}`);
    const listEl = document.getElementById(`explorer-${side}-list`);
    const paneState =
      side === "left" ? explorerState.splitLeft : explorerState.splitRight;
    if (paneEl && listEl) {
      attachGenericLasso({
        container: paneEl,
        targetContainer: listEl,
        rowSelector: ".explorer-row",
        getItemKey: (r) => r.getAttribute("data-item-path"),
        selectedSet: paneState.selectedPaths,
        onSelectionChanged: () => {
          const rows = listEl.querySelectorAll(".explorer-row");
          rows.forEach((r) => {
            const p = r.getAttribute("data-item-path");
            const cb = r.querySelector(".explorer-row-checkbox");
            if (paneState.selectedPaths.has(p)) {
              r.classList.add("selected");
              cb?.setAttribute("data-tip", "Selected");
            } else {
              r.classList.remove("selected");
              cb?.setAttribute("data-tip", "Select");
            }
          });
        },
      });
    }
  });

  // Start a lasso from the gap/padding OUTSIDE the cards: pick the pane by side
  const splitWrap = document.getElementById("explorer-split-container");
  if (splitWrap) {
    ["left", "right"].forEach((side) => {
      const listEl = document.getElementById(`explorer-${side}-list`);
      const paneState =
        side === "left" ? explorerState.splitLeft : explorerState.splitRight;
      if (!listEl) return;
      attachGenericLasso({
        container: splitWrap,
        targetContainer: listEl,
        rowSelector: ".explorer-row",
        getItemKey: (r) => r.getAttribute("data-item-path"),
        selectedSet: paneState.selectedPaths,
        accept: (e) => {
          if (e.target.closest(".explorer-pane, .explorer-split-center-col"))
            return false;
          const r = splitWrap.getBoundingClientRect();
          const leftSide = e.clientX < r.left + r.width / 2;
          return side === "left" ? leftSide : !leftSide;
        },
        onSelectionChanged: () => {
          listEl.querySelectorAll(".explorer-row").forEach((row) => {
            const p = row.getAttribute("data-item-path");
            row.classList.toggle("selected", paneState.selectedPaths.has(p));
          });
        },
      });
    });
  }

  // Search / filter
  ["left", "right"].forEach((side) => {
    const input = document.getElementById(`explorer-${side}-search`);
    const paneState =
      side === "left" ? explorerState.splitLeft : explorerState.splitRight;
    input?.addEventListener("input", () => {
      paneState.searchQuery = input.value.toLowerCase().trim();
      renderSplitPaneList(side);
    });
  });
}

function navigateSplitPaneUp(side) {
  const paneState =
    side === "left" ? explorerState.splitLeft : explorerState.splitRight;
  if (paneState.historyStack.length > 0) {
    const prev = paneState.historyStack.pop();
    loadSplitPaneDirectory(side, paneState.deviceId, prev);
    return;
  }
  const curr = paneState.currentPath;
  const parent = curr.replace(/[/\\][^/\\]+[/\\]?$/, "");
  if (parent && parent !== curr) {
    loadSplitPaneDirectory(side, paneState.deviceId, parent);
  }
}

async function loadSplitPaneDirectory(side, deviceId, dirPath) {
  const paneState =
    side === "left" ? explorerState.splitLeft : explorerState.splitRight;
  const listEl = document.getElementById(`explorer-${side}-list`);
  const pathBar = document.getElementById(`explorer-${side}-path-bar`);

  if (listEl) {
    listEl.innerHTML = Array.from({ length: 4 })
      .map(
        () => `
        <div class="skeleton-row" style="padding: 8px 12px;">
          <div class="skeleton-shimmer" style="width: 18px; height: 18px; border-radius: 4px; flex-shrink: 0;"></div>
          <div class="skeleton-shimmer" style="width: 50%; height: 14px;"></div>
          <div style="flex:1;"></div>
          <div class="skeleton-shimmer" style="width: 50px; height: 12px;"></div>
        </div>
      `,
      )
      .join("");
  }

  try {
    const res = await window.lanbeam.explorer.listDirectory({
      deviceId,
      path: dirPath,
    });
    paneState.deviceId = deviceId;
    paneState.currentPath = res.currentPath;
    paneState.items = res.items || [];
    explorerState.devicePaths[deviceId] = res.currentPath;
    saveExplorerPersistence();
    recordLearnedRoute(deviceId, res.currentPath);

    if (pathBar) {
      const fullPath = res.currentPath || "/";
      const isFtp = deviceId && deviceId.startsWith("ftp-");
      const sep = isFtp ? "/" : fullPath.includes("\\") ? "\\" : "/";
      // Clean up FTP path: strip any leading ftp://<devId> prefix
      const cleanPath = isFtp
        ? fullPath.replace(/^ftp:\/\/[^/]+/, "") || "/"
        : fullPath;
      const allParts = cleanPath
        .replace(/[/\\]+$/, "")
        .split(/[/\\]/)
        .filter(Boolean);
      const drivePart = !isFtp && allParts.length ? allParts[0] : null; // e.g. "C:"
      const parts = isFtp ? allParts : allParts.slice(1); // skip drive from segment list

      pathBar.innerHTML = "";

      const bindCrumbDrop = (el, targetPath) => {
        el.dataset.dropPath = isFtp
          ? `ftp://${deviceId}${targetPath}`
          : targetPath;
        el.addEventListener("dragover", (e) => {
          const sd = document._splitDrag;
          if (!sd || sd.side !== side) return;
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          el.classList.add("drop-target");
          LBDrag.hint("move", "Move to " + el.textContent, el);
        });
        el.addEventListener("dragleave", () =>
          el.classList.remove("drop-target"),
        );
        el.addEventListener("drop", async (e) => {
          el.classList.remove("drop-target");
          const sd = document._splitDrag;
          if (!sd || sd.side !== side) return;
          e.preventDefault();
          e.stopPropagation();
          LBDrag.drop(el);
          document._splitDrag = null;
          paneEl_clear();
          const dest = isFtp ? `ftp://${deviceId}${targetPath}` : targetPath;
          const res = await window.lanbeam.explorer.moveItems({
            sourcePaths: sd.paths,
            destDir: dest,
          });
          toast(res?.ok ? "Moved" : res?.error || "Move failed");
          paneState.selectedPaths.clear();
          updateSplitSelectionUI(side);
          await loadSplitPaneDirectory(side, deviceId, paneState.currentPath);
          if (typeof updatePcStoragePill === "function") updatePcStoragePill();
        });
      };
      const paneEl_clear = () => {
        const pe = document.getElementById(`explorer-pane-${side}`);
        pe?.classList.remove("drag-over");
        pe?.querySelectorAll(".drop-target").forEach((r) =>
          r.classList.remove("drop-target"),
        );
      };

      // Root crumb
      const rootCrumb = document.createElement("span");
      rootCrumb.className =
        "path-crumb" + (parts.length === 0 ? " active" : "");
      rootCrumb.textContent = isFtp ? "Phone Storage" : drivePart || sep;
      const rootTarget = isFtp ? "/" : drivePart ? drivePart + sep : sep;
      rootCrumb.addEventListener("click", () => {
        paneState.historyStack.push(paneState.currentPath);
        loadSplitPaneDirectory(side, deviceId, rootTarget);
      });
      if (parts.length) bindCrumbDrop(rootCrumb, rootTarget);
      pathBar.appendChild(rootCrumb);

      // Segment crumbs
      parts.forEach((part, idx) => {
        const isLast = idx === parts.length - 1;
        const sepEl = document.createElement("span");
        sepEl.className = "path-crumb-sep";
        sepEl.textContent = isFtp ? "/" : "\\";
        pathBar.appendChild(sepEl);

        const crumb = document.createElement("span");
        crumb.className = "path-crumb" + (isLast ? " active" : "");
        crumb.textContent = part;
        if (!isLast) {
          const targetPath = isFtp
            ? "/" + parts.slice(0, idx + 1).join("/")
            : drivePart + sep + parts.slice(0, idx + 1).join(sep);
          crumb.addEventListener("click", () => {
            paneState.historyStack.push(paneState.currentPath);
            loadSplitPaneDirectory(side, deviceId, targetPath);
          });
          bindCrumbDrop(crumb, targetPath);
        }
        pathBar.appendChild(crumb);
      });
    }

    // Clear search on navigation
    paneState.searchQuery = "";
    const searchInput = document.getElementById(`explorer-${side}-search`);
    if (searchInput) searchInput.value = "";

    renderSplitPaneQuickAccessBar(side);
    renderSplitPaneList(side);
  } catch (err) {
    if (listEl) {
      const isFtp = deviceId && deviceId.startsWith("ftp-");
      const reconnectHtml = isFtp
        ? `<button type="button" class="explorer-reconnect-btn" id="explorer-${side}-reconnect-btn">
             <svg class="refresh-icon" viewBox="0 0 24 24" fill="currentColor" width="14" height="14"><path fill="none" d="M0 0h24v24H0z"></path><path d="M5.463 4.433A9.961 9.961 0 0 1 12 2c5.523 0 10 4.477 10 10 0 2.136-.67 4.116-1.81 5.74L17 12h3A8 8 0 0 0 6.46 6.228l-.997-1.795zm13.074 15.134A9.961 9.961 0 0 1 12 22C6.477 22 2 17.523 2 12c0-2.136.67-4.116 1.81-5.74L7 12H4a8 8 0 0 0 13.54 5.772l.997 1.795z"></path></svg>
             <span>Reconnect FTP</span>
           </button>`
        : "";
      listEl.innerHTML = `
        <div style="padding: 24px; text-align: center; color: var(--danger-color, #ef4444); font-size: 12.5px; display: flex; flex-direction: column; align-items: center; justify-content: center;">
          <div style="font-weight: 600; margin-bottom: 4px;">Connection Error</div>
          <div style="color: var(--text-muted); font-size: 12px; max-width: 280px; word-break: break-word;">${escapeHtml(err.message || "Failed to load directory")}</div>
          ${reconnectHtml}
        </div>
      `;
      if (isFtp) {
        listEl
          .querySelector(`#explorer-${side}-reconnect-btn`)
          ?.addEventListener("click", () => {
            loadSplitPaneDirectory(side, deviceId, dirPath);
          });
      }
    }
  }
}

function renderSplitPaneList(side) {
  const paneState =
    side === "left" ? explorerState.splitLeft : explorerState.splitRight;
  const listEl = document.getElementById(`explorer-${side}-list`);
  if (!listEl) return;
  if (!paneState.sortBy) {
    paneState.sortBy = "name";
    paneState.sortDir = "asc";
  }
  bindSortHeaders(listEl.previousElementSibling, paneState, () =>
    renderSplitPaneList(side),
  );
  listEl.innerHTML = "";

  // Track which pane is active for Ctrl+A and empty-space context menu — attach only once per element
  if (!listEl._splitSideTracked) {
    listEl._splitSideTracked = true;
    listEl.addEventListener("mouseenter", () => {
      document._lassoActiveSplitSide = side;
    });
    const onSplitEmptyCtx = (e) => {
      if (e.target.closest(".explorer-row, button, input")) return;
      e.preventDefault();
      e.stopPropagation();
      showExplorerContextMenu(e.clientX, e.clientY, null, {
        side,
        deviceId: paneState.deviceId,
        currentPath: paneState.currentPath,
      });
    };
    listEl.addEventListener("contextmenu", onSplitEmptyCtx);
    listEl.parentElement?.addEventListener("contextmenu", onSplitEmptyCtx);
  }

  updateSplitSelectionUI(side);
  if (!listEl.dataset.selBarBound) {
    listEl.dataset.selBarBound = "1";
    const sync = () => setTimeout(() => updateSplitSelectionUI(side), 0);
    listEl.addEventListener("click", sync, true);
    listEl.addEventListener("change", sync, true);
    listEl.addEventListener("mouseup", sync, true);
    let selRaf = 0;
    new MutationObserver((muts) => {
      if (!muts.some((m) => m.target.classList?.contains("explorer-row")))
        return;
      cancelAnimationFrame(selRaf);
      selRaf = requestAnimationFrame(() => updateSplitSelectionUI(side));
    }).observe(listEl, {
      attributes: true,
      attributeFilter: ["class"],
      subtree: true,
    });
  }

  const items = sortFileItems(
    paneState.items || [],
    paneState.sortBy,
    paneState.sortDir,
  );
  if (!items || items.length === 0) {
    listEl.innerHTML =
      '<div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 12px;">Empty folder</div>';
    return;
  }

  const q = paneState.searchQuery || "";
  const filtered = q
    ? items.filter((it) => it.name.toLowerCase().includes(q))
    : items;

  if (filtered.length === 0) {
    listEl.innerHTML =
      '<div style="padding: 24px; text-align: center; color: var(--text-muted); font-size: 12px;">No matches</div>';
    return;
  }

  let lastClickedIndex = -1;

  filtered.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "explorer-row";
    row.draggable = false; // NOT draggable by default — set dynamically on drag intent only
    row.setAttribute("data-item-path", item.path);
    row.setAttribute("data-item-index", index);

    const isSelected = paneState.selectedPaths.has(item.path);
    if (isSelected) row.classList.add("selected");

    const iconSvg = item.isDirectory
      ? '<span class="item-icon folder"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>'
      : '<span class="item-icon"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg></span>';

    const checkSvg = `<span class="explorer-row-checkbox" data-tip="Select"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="2,8 6,12 14,4"/></svg></span>`;
    const sizeText = item.isDirectory ? "--" : formatBytes(item.size);

    row.innerHTML = `
      <span class="col-check">${checkSvg}</span>
      <span class="col-name" data-tip="${escapeHtml(item.name)}" style="font-size: 12.5px;">${iconSvg} <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.name)}</span></span>
      <span class="col-size" style="width: 70px; font-size: 11px;">${sizeText}</span>
    `;

    // Right-click context menu
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      let tempSelect = null;
      if (!paneState.selectedPaths.has(item.path)) {
        paneState.selectedPaths.clear();
        listEl
          .querySelectorAll(".explorer-row.selected")
          .forEach((r) => r.classList.remove("selected"));
        paneState.selectedPaths.add(item.path);
        row.classList.add("selected");
        tempSelect = () => {
          paneState.selectedPaths.delete(item.path);
          row.classList.remove("selected");
          updateSplitSelectionUI(side);
        };
      }
      showExplorerContextMenu(e.clientX, e.clientY, item, {
        side,
        deviceId: paneState.deviceId,
        currentPath: paneState.currentPath,
        onDismiss: tempSelect,
      });
    });

    // Double-click always navigates folder regardless of selection state
    row.addEventListener("dblclick", (e) => {
      if (item.isDirectory) {
        e.stopPropagation();
        paneState.historyStack.push(paneState.currentPath);
        loadSplitPaneDirectory(side, paneState.deviceId, item.path);
      }
    });

    // Checkbox: toggle selection dynamically
    const cb = row.querySelector(".explorer-row-checkbox");
    cb.addEventListener("click", (e) => {
      e.stopPropagation();
      if (paneState.selectedPaths.has(item.path)) {
        paneState.selectedPaths.delete(item.path);
        row.classList.remove("selected");
        cb.setAttribute("data-tip", "Select");
      } else {
        paneState.selectedPaths.add(item.path);
        row.classList.add("selected");
        cb.setAttribute("data-tip", "Selected");
      }
      lastClickedIndex = index;
      updateSplitSelectionUI(side);
    });

    // Row click: supports Ctrl+click, Shift+click, dynamic toggle when selected, and normal click
    row.addEventListener("click", (e) => {
      if (e.target.closest(".explorer-row-checkbox")) return;
      document._lassoActiveSplitSide = side; // mark this pane as active for Ctrl+A

      // Ctrl+click / Cmd+click: toggle individual selection
      if (e.ctrlKey || e.metaKey) {
        if (paneState.selectedPaths.has(item.path)) {
          paneState.selectedPaths.delete(item.path);
          row.classList.remove("selected");
        } else {
          paneState.selectedPaths.add(item.path);
          row.classList.add("selected");
        }
        lastClickedIndex = index;
        return;
      }

      // Shift+click: range selection
      if (e.shiftKey && lastClickedIndex >= 0) {
        const start = Math.min(lastClickedIndex, index);
        const end = Math.max(lastClickedIndex, index);
        const rows = listEl.querySelectorAll(".explorer-row");
        for (let i = start; i <= end; i++) {
          const r = rows[i];
          const p = r?.getAttribute("data-item-path");
          if (p) {
            paneState.selectedPaths.add(p);
            r.classList.add("selected");
          }
        }
        return;
      }

      // Dynamic selection mode: if items are already selected, clicking toggles selection
      if (paneState.selectedPaths.size > 0) {
        if (paneState.selectedPaths.has(item.path)) {
          paneState.selectedPaths.delete(item.path);
          row.classList.remove("selected");
        } else {
          paneState.selectedPaths.add(item.path);
          row.classList.add("selected");
        }
        lastClickedIndex = index;
        return;
      }

      // Normal single click (no selection active):
      lastClickedIndex = index;
      if (item.isDirectory) {
        paneState.historyStack.push(paneState.currentPath);
        loadSplitPaneDirectory(side, paneState.deviceId, item.path);
      } else {
        // Dynamic select file
        paneState.selectedPaths.add(item.path);
        row.classList.add("selected");
      }
    });

    // Enable native drag only when user grabs the row name/icon area (never on checkbox column or margins)
    row.draggable = false;
    row.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.target.closest(".col-check, .explorer-row-checkbox, button"))
        return;
      beginSplitPointerDrag(e, side, item, row);
    });
    // Also suppress dragstart if the container's lasso blockDrag is active (window capture handles it)

    // Drag start
    row.addEventListener("dragstart", (e) => {
      // If user is doing lasso selection or started from non-draggable zone, cancel drag
      if (!row.draggable) {
        e.preventDefault();
        return;
      }
      // If native drag is suppressed by lasso threshold, block it
      if (document._lassoDragging) {
        e.preventDefault();
        return;
      }
      const draggedItems = paneState.selectedPaths.has(item.path)
        ? items.filter((it) => paneState.selectedPaths.has(it.path))
        : [item];

      LBDrag.start(e, draggedItems, row);

      e.dataTransfer.setData(
        "application/json",
        JSON.stringify({
          sourceSide: side,
          sourceDeviceId: paneState.deviceId,
          items: draggedItems,
        }),
      );
      e.dataTransfer.effectAllowed = "copyMove";
      document._splitDrag = {
        side,
        deviceId: paneState.deviceId,
        paths: draggedItems.map((it) => it.path),
      };
    });

    listEl.appendChild(row);
  });

  attachGenericLasso({
    container: listEl,
    rowSelector: ".explorer-row",
    getItemKey: (r) => r.getAttribute("data-item-path"),
    selectedSet: paneState.selectedPaths,
    onSelectionChanged: () => {
      const rows = listEl.querySelectorAll(".explorer-row");
      rows.forEach((r) => {
        const p = r.getAttribute("data-item-path");
        const cb = r.querySelector(".explorer-row-checkbox");
        if (paneState.selectedPaths.has(p)) {
          r.classList.add("selected");
          cb?.setAttribute("data-tip", "Selected");
        } else {
          r.classList.remove("selected");
          cb?.setAttribute("data-tip", "Select");
        }
      });
    },
  });
}

function setupSplitPaneDragDrop(side) {
  const paneEl = document.getElementById(`explorer-pane-${side}`);
  if (!paneEl) return;

  paneEl.addEventListener("dragover", (e) => {
    e.preventDefault();
    const sd = document._splitDrag;
    const samePane = !!sd && sd.side === side;
    e.dataTransfer.dropEffect = samePane ? "move" : "copy";
    paneEl.classList.add("drag-over");

    // Dynamic File-Explorer style drop indicator on folder rows
    const row = e.target.closest(".explorer-row");
    paneEl.querySelectorAll(".explorer-row.drop-target").forEach((r) => {
      if (r !== row) r.classList.remove("drop-target");
    });
    if (row) {
      const path = row.getAttribute("data-item-path");
      const targetPane =
        side === "left" ? explorerState.splitLeft : explorerState.splitRight;
      const it = targetPane.items.find((i) => i.path === path);
      if (it && it.isDirectory && !(samePane && sd.paths.includes(it.path))) {
        row.classList.add("drop-target");
        LBDrag.hint(
          samePane ? "move" : "copy",
          (samePane ? "Move to " : "Copy to ") + it.name,
          row,
        );
      } else if (samePane) {
        e.dataTransfer.dropEffect = "none";
        LBDrag.hint("none", "Can't drop here");
      }
    } else if (samePane) {
      e.dataTransfer.dropEffect = "none";
      LBDrag.hint("none", "Drop on a folder");
    } else {
      LBDrag.hint("copy", "Copy to this folder", paneEl);
    }
  });

  paneEl.addEventListener("dragleave", (e) => {
    if (!paneEl.contains(e.relatedTarget)) {
      paneEl.classList.remove("drag-over");
      LBDrag.hint("none", "");
      paneEl
        .querySelectorAll(".explorer-row.drop-target")
        .forEach((r) => r.classList.remove("drop-target"));
    }
  });

  paneEl.addEventListener("drop", async (e) => {
    e.preventDefault();
    paneEl.classList.remove("drag-over");
    LBDrag.drop(e.target.closest(".explorer-row.drop-target") || paneEl);

    // Check if dropped directly onto a specific subdirectory in this pane
    const droppedOnRow = e.target.closest(".explorer-row");
    let targetFolderSubpath = null;
    if (droppedOnRow) {
      const rowPath = droppedOnRow.getAttribute("data-item-path");
      const targetPane =
        side === "left" ? explorerState.splitLeft : explorerState.splitRight;
      const targetItem = targetPane.items.find((i) => i.path === rowPath);
      if (targetItem && targetItem.isDirectory) {
        targetFolderSubpath = targetItem.path;
      }
    }
    paneEl
      .querySelectorAll(".explorer-row.drop-target")
      .forEach((r) => r.classList.remove("drop-target"));

    try {
      const dataStr = e.dataTransfer.getData("application/json");
      if (!dataStr) return;
      const data = JSON.parse(dataStr);
      if (!data.items || data.items.length === 0) return;
      if (
        data.sourceSide === side &&
        data.sourceDeviceId ===
          (side === "left"
            ? explorerState.splitLeft.deviceId
            : explorerState.splitRight.deviceId)
      ) {
        document._splitDrag = null;
        if (!targetFolderSubpath) return;
        const srcPaths = data.items
          .map((i) => i.path)
          .filter((sp) => sp !== targetFolderSubpath);
        if (!srcPaths.length) return;
        const res = await window.lanbeam.explorer.moveItems({
          sourcePaths: srcPaths,
          destDir: targetFolderSubpath,
        });
        toast(res?.ok ? "Moved" : res?.error || "Move failed");
        const tp =
          side === "left" ? explorerState.splitLeft : explorerState.splitRight;
        tp.selectedPaths.clear();
        updateSplitSelectionUI(side);
        await loadSplitPaneDirectory(side, tp.deviceId, tp.currentPath);
        if (typeof updatePcStoragePill === "function") updatePcStoragePill();
        return;
      }

      const targetPane =
        side === "left" ? explorerState.splitLeft : explorerState.splitRight;
      const targetDir =
        targetFolderSubpath ||
        targetPane.currentPath ||
        (targetPane.deviceId?.startsWith("ftp-") ? "/" : "C:\\");

      await runSplitTransferBatch(
        data.items,
        data.sourceDeviceId,
        targetPane.deviceId,
        targetDir,
        side,
      );
    } catch (err) {
      console.error("[Split Explorer] Drag drop failed:", err);
      toast(err.message || "Drop failed");
    }
  });
}

async function executeSplitTransfer(fromSide, toSide, deleteSource = false) {
  const fromPane =
    fromSide === "left" ? explorerState.splitLeft : explorerState.splitRight;
  const toPane =
    toSide === "left" ? explorerState.splitLeft : explorerState.splitRight;

  const selectedItems = fromPane.items.filter((it) =>
    fromPane.selectedPaths.has(it.path),
  );
  if (selectedItems.length === 0) {
    toast(`Please select files in the ${fromSide} pane first.`);
    return;
  }

  const targetDir =
    toPane.currentPath || (toPane.deviceId?.startsWith("ftp-") ? "/" : "C:\\");
  await runSplitTransferBatch(
    selectedItems,
    fromPane.deviceId,
    toPane.deviceId,
    targetDir,
    toSide,
    deleteSource,
  );
}

// ── Conflict resolution modal ──────────────────────────────────────────
function promptTransferConflict(conflicts, totalItemsCount) {
  return new Promise((resolve) => {
    const existing = document.getElementById("conflict-resolution-modal");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "conflict-resolution-modal";
    overlay.className = "conflict-modal-overlay";

    const hasFolderConflict = conflicts.some((c) => c.isDirectory);
    const hasAbsentFiles = conflicts.some((c) => c.hasAbsentFiles);

    const itemsSummaryHtml = conflicts
      .slice(0, 5)
      .map((c) => {
        let badge = '<span class="conflict-badge warning">Exists</span>';
        if (c.isDirectory && c.hasAbsentFiles) {
          badge = `<span class="conflict-badge info">${c.absentFileCount} absent item(s)</span>`;
        }
        return `
        <div class="conflict-item-row">
          <span class="conflict-item-name" title="${escapeHtml(c.name)}">${c.isDirectory ? "📁 " : "📄 "}${escapeHtml(c.name)}</span>
          ${badge}
        </div>
      `;
      })
      .join("");

    const extraCount =
      conflicts.length > 5
        ? `<div style="text-align:center;font-size:11.5px;color:var(--text-muted);margin-top:4px;">...and ${conflicts.length - 5} other item(s)</div>`
        : "";

    overlay.innerHTML = `
      <div class="conflict-modal-card">
        <div class="conflict-modal-header">
          <div class="conflict-modal-icon">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/>
              <line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          </div>
          <div>
            <div class="conflict-modal-title">File Conflict Warning</div>
            <div class="conflict-modal-subtitle">${conflicts.length} destination item(s) already exist</div>
          </div>
        </div>
        <div class="conflict-modal-body">
          <div style="margin-bottom: 12px;">
            LANBeam protects your destination from being accidentally deleted or overwritten. How would you like to handle existing items?
          </div>
          ${itemsSummaryHtml}
          ${extraCount}
        </div>
        <div class="conflict-actions-stack">
          ${
            hasFolderConflict && hasAbsentFiles
              ? `
            <button class="conflict-btn btn-primary" id="conflict-action-merge">
              <span><strong>Merge Folders</strong> (Send absent files only)</span>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
          `
              : ""
          }
          <button class="conflict-btn" id="conflict-action-rename">
            <span><strong>Keep Both</strong> (Auto-rename incoming items)</span>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
          <button class="conflict-btn" id="conflict-action-skip">
            <span><strong>Skip Existing</strong> (Transfer non-conflicting only)</span>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
          <button class="conflict-btn" id="conflict-action-overwrite" style="color: var(--danger-color, #ef4444); border-color: rgba(239, 68, 68, 0.3);">
            <span><strong>Overwrite</strong> (Replace destination files)</span>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
          <button class="conflict-btn btn-cancel" id="conflict-action-cancel">Cancel Transfer</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const cleanup = (choice) => {
      overlay.remove();
      resolve(choice);
    };

    overlay
      .querySelector("#conflict-action-merge")
      ?.addEventListener("click", () => cleanup("merge"));
    overlay
      .querySelector("#conflict-action-rename")
      ?.addEventListener("click", () => cleanup("rename"));
    overlay
      .querySelector("#conflict-action-skip")
      ?.addEventListener("click", () => cleanup("skip"));
    overlay
      .querySelector("#conflict-action-overwrite")
      ?.addEventListener("click", () => cleanup("overwrite"));
    overlay
      .querySelector("#conflict-action-cancel")
      ?.addEventListener("click", () => cleanup(null));
  });
}

// ── Live row refill helper in split destination pane ───────────────────
function injectLiveTransferRow(destSide, item, effectiveName, targetDir) {
  const destPane =
    destSide === "left" ? explorerState.splitLeft : explorerState.splitRight;
  const listEl = document.getElementById(`explorer-${destSide}-list`);
  if (!listEl) return null;

  // Only inject live row if user is currently looking at the target directory
  const currentNorm = (destPane.currentPath || "").replace(/[\\/]+$/, "");
  const targetNorm = targetDir.replace(/[\\/]+$/, "");
  if (
    currentNorm &&
    targetNorm &&
    currentNorm.toLowerCase() !== targetNorm.toLowerCase()
  ) {
    return null;
  }

  // Remove placeholder if folder was empty
  if (
    listEl.children.length === 1 &&
    listEl.children[0].textContent.includes("Empty folder")
  ) {
    listEl.innerHTML = "";
  }

  const row = document.createElement("div");
  row.className = "explorer-row is-transferring";
  row.setAttribute("data-live-name", effectiveName.toLowerCase());

  const iconSvg = item.isDirectory
    ? '<span class="item-icon folder"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>'
    : '<span class="item-icon"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg></span>';

  row.innerHTML = `
    <span class="col-check"><span style="display:inline-block;width:13px;height:13px;border-radius:50%;background:rgba(var(--accent-rgb),0.3);border:2px solid var(--accent-color, #00d2ff);animation:spin 1s linear infinite;"></span></span>
    <span class="col-name" style="font-size: 12.5px; min-width: 0;">${iconSvg} <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(effectiveName)}</span></span>
    <span class="col-size" style="width: auto; margin-left: 8px; font-size: 11px; white-space: nowrap;"><span class="live-size-tag">0 B</span></span>
  `;

  listEl.prepend(row);
  return row;
}

function updateLiveTransferRowProgress(row, bytesTransferred, totalBytes) {
  if (!row) return;
  const tag = row.querySelector(".live-size-tag");
  if (!tag) return;
  if (totalBytes && totalBytes > 0) {
    tag.textContent = `${formatBytes(bytesTransferred)} / ${formatBytes(totalBytes)}`;
  } else {
    tag.textContent = formatBytes(bytesTransferred);
  }
}

async function runSplitTransferBatch(
  items,
  sourceDeviceId,
  targetDeviceId,
  targetDir,
  destSide,
  deleteSource = false,
) {
  const isOut = !sourceDeviceId.startsWith("ftp-");
  const sourceDev = explorerState.devices.find((d) => d.id === sourceDeviceId);
  const targetDev = explorerState.devices.find((d) => d.id === targetDeviceId);
  const fromName = sourceDev?.name || (isOut ? "PC Storage" : "Phone Storage");
  const toName = targetDev?.name || (isOut ? "Phone Storage" : "PC Storage");

  // Step 1: Pre-flight conflict check (skip for FTP targets — avoids extra FTP connection/listing overhead)
  let conflicts = [];
  const targetIsFtp = targetDeviceId?.startsWith("ftp-");
  if (!targetIsFtp) {
    try {
      const res = await window.lanbeam.explorer.checkConflicts({
        sourceDeviceId,
        targetDeviceId,
        targetDir,
        items: items.map((it) => ({
          name: it.name,
          path: it.path,
          size: it.size || 0,
          isDirectory: it.isDirectory,
        })),
      });
      if (res?.ok && res.conflicts) {
        conflicts = res.conflicts.filter((c) => c.exists);
      }
    } catch (err) {
      console.warn("Pre-flight conflict check failed:", err);
    }
  }

  let conflictResolution = "overwrite";
  if (conflicts.length > 0) {
    conflictResolution = await promptTransferConflict(conflicts, items.length);
    if (!conflictResolution) {
      toast("Transfer cancelled by user.");
      return;
    }
  }

  const conflictMap = new Map(conflicts.map((c) => [c.name.toLowerCase(), c]));
  let completedCount = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const conflict = conflictMap.get(it.name.toLowerCase());

    // Skip handling
    if (conflict && conflictResolution === "skip") {
      continue;
    }

    let effectiveName = it.name;
    let absentOnly = undefined;

    // Auto-rename
    if (conflict && conflictResolution === "rename") {
      const ext = it.isDirectory
        ? ""
        : it.name.includes(".")
          ? "." + it.name.split(".").pop()
          : "";
      const base = it.isDirectory
        ? it.name
        : it.name.slice(0, it.name.length - ext.length);
      effectiveName = `${base} (1)${ext}`;
    }

    // Merge folder
    if (conflict && conflictResolution === "merge" && it.isDirectory) {
      absentOnly = conflict.absentFiles || [];
      if (absentOnly.length === 0) {
        // No absent files to copy; already fully synced
        continue;
      }
    }

    const tid =
      "split-xfer-" +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 6);

    // Live refill row injection in destination split pane
    const liveRow = injectLiveTransferRow(
      destSide,
      it,
      effectiveName,
      targetDir,
    );

    // Progress listener for live refill
    const unbindProgress = window.lanbeam.transfer.onEvent((ev) => {
      if (
        (ev.type === "inbound:progress" || ev.type === "outbound:progress") &&
        ev.transferId === tid
      ) {
        if (ev.progress) {
          updateLiveTransferRowProgress(
            liveRow,
            ev.progress.bytesTransferred,
            ev.progress.totalBytes,
          );
        }
      }
    });

    const unbindWarning = window.lanbeam.transfer.onWarning?.((w) => {
      if (w.transferId === tid) {
        toast(w.message);
      }
    });

    updateTransferCard(
      {
        fileId: tid,
        fileName:
          items.length > 1
            ? `[${i + 1}/${items.length}] ${effectiveName}`
            : effectiveName,
        totalBytes: it.isDirectory ? 0 : it.size || 0,
        bytesTransferred: 0,
        peerName: `${fromName} \u2192 ${toName} (${targetDir})`,
        throughputMbps: 0,
        etaMs: 0,
        sparkline: [],
      },
      isOut ? "out" : "in",
    );

    try {
      await window.lanbeam.explorer.transfer({
        transferId: tid,
        sourcePath: it.path,
        targetDir: targetDir,
        sourceDeviceId: sourceDeviceId,
        targetDeviceId: targetDeviceId,
        totalBytes: it.isDirectory ? 0 : it.size || 0,
        conflictAction: conflictResolution,
        targetFileName: effectiveName,
        absentFilesOnly: absentOnly,
        deleteSource,
      });
      completedCount++;
    } catch (err) {
      console.error("Split transfer failed:", it.name, err);
      failTransferCard(err.message || "Transfer error", tid);
    } finally {
      try {
        unbindProgress();
      } catch {}
      try {
        unbindWarning?.();
      } catch {}
      if (liveRow) {
        liveRow.classList.remove("is-transferring");
      }
    }
  }

  toast(
    `${deleteSource ? "Moved" : "Copied"} ${completedCount} item(s) successfully!`,
  );

  // Clear selections on both panes after transfer
  explorerState.splitLeft.selectedPaths.clear();
  explorerState.splitRight.selectedPaths.clear();
  renderSplitPaneList("left");
  renderSplitPaneList("right");

  loadSplitPaneDirectory(destSide, targetDeviceId, targetDir);
  if (deleteSource) {
    const srcSide = destSide === "left" ? "right" : "left";
    const sp = explorerState[srcSide === "left" ? "splitLeft" : "splitRight"];
    loadSplitPaneDirectory(srcSide, sp.deviceId, sp.currentPath);
  }
}

// ── Global data-tip tooltip (body-level, never clipped) ──────────────────
(function () {
  const tip = document.createElement("div");
  tip.id = "ui-tooltip";
  document.body.appendChild(tip);

  let autoHide = null;

  function showTip(el) {
    clearTimeout(autoHide);
    const text = el.getAttribute("data-tip");
    if (!text) return;
    // Name tips (file/folder): only show when the name is actually truncated
    if (text === el.textContent.trim()) {
      const truncated = [el, ...el.querySelectorAll("*")].some(
        (n) => n.scrollWidth > n.clientWidth + 1,
      );
      if (!truncated) {
        hideTip();
        return;
      }
    }
    tip.textContent = text;
    const rect = el.getBoundingClientRect();
    tip.classList.remove("visible");

    // Position tooltip: if element is in the left sidebar, show to the right side of the element
    if (rect.left < 80) {
      tip.style.left = rect.right + 10 + "px";
      tip.style.top = rect.top + rect.height / 2 + "px";
      tip.style.transform = "translateY(-50%) translateX(2px)";
      requestAnimationFrame(() => {
        tip.style.transform = "translateY(-50%) translateX(0)";
        tip.classList.add("visible");
      });
    } else {
      // Top tooltip centered over target with viewport clamping
      const tipWidth = tip.offsetWidth || 120;
      let targetLeft = rect.left + rect.width / 2;
      const minLeft = tipWidth / 2 + 12;
      const maxLeft = window.innerWidth - tipWidth / 2 - 12;
      const clampedLeft = Math.max(minLeft, Math.min(maxLeft, targetLeft));

      tip.style.left = clampedLeft + "px";
      tip.style.top = Math.max(8, rect.top - 32) + "px";
      tip.style.transform = "translateX(-50%) translateY(2px)";
      requestAnimationFrame(() => {
        tip.style.transform = "translateX(-50%) translateY(0)";
        tip.classList.add("visible");
      });
    }
    autoHide = setTimeout(hideTip, 3000);
  }

  function hideTip() {
    clearTimeout(autoHide);
    tip.classList.remove("visible");
  }

  document.addEventListener(
    "mouseover",
    (e) => {
      // Truncated transfer names: reveal the full name in the custom tooltip
      const nm = e.target.closest(".transfer-name");
      if (nm) {
        const full = (nm.textContent || "").trim();
        if (full && full !== "—" && nm.scrollWidth > nm.clientWidth + 1)
          nm.setAttribute("data-tip", full);
        else nm.removeAttribute("data-tip");
      }
      const el = e.target.closest("[data-tip]");
      if (el) showTip(el);
      else hideTip();
    },
    true,
  );

  document.addEventListener(
    "mouseout",
    (e) => {
      const el = e.target.closest("[data-tip]");
      if (el) hideTip();
    },
    true,
  );

  document.addEventListener("scroll", hideTip, true);
  document.addEventListener("mousedown", hideTip, true);
})();

// ============================================================================
// Cloud Sync Controller (PikPak <-> GDrive <-> Local via Rclone)
// ============================================================================
let _cloudState = {
  profile: null,
  sourceRemote: localStorage.getItem("lanbeam:cloud:sourceRemote") || "PIKKY",
  sourcePath: localStorage.getItem("lanbeam:cloud:sourcePath") || "",
  sourceFiles: [],
  sourceSelected: new Set(),
  destRemote: localStorage.getItem("lanbeam:cloud:destRemote") || "GDRIVE",
  destPath: localStorage.getItem("lanbeam:cloud:destPath") || "",
  destFiles: [],
  currentJobId: null,
};

function _saveCloudPersistence() {
  try {
    localStorage.setItem(
      "lanbeam:cloud:sourceRemote",
      _cloudState.sourceRemote || "PIKKY",
    );
    localStorage.setItem(
      "lanbeam:cloud:sourcePath",
      _cloudState.sourcePath || "",
    );
    localStorage.setItem(
      "lanbeam:cloud:destRemote",
      _cloudState.destRemote || "GDRIVE",
    );
    localStorage.setItem("lanbeam:cloud:destPath", _cloudState.destPath || "");
  } catch {}
}

async function bindCloudSync() {
  const root = _panes["cloudsync"];
  if (!root) return;

  // Listen to live transfer updates from main process
  window.lanbeam.cloud?.onTransferProgress((status) => {
    _renderCloudProgress(status);
  });

  // Modal open/close
  root.querySelector("#cloud-btn-profiles")?.addEventListener("click", () => {
    const modal = root.querySelector("#cloud-profile-modal");
    if (modal) {
      modal.style.display = "flex";
      const confArea = modal.querySelector("#cloud-conf-text");
      if (confArea && _cloudState.profile) {
        confArea.value = _cloudState.profile.rcloneConfig || "";
      }
    }
  });

  root.querySelector("#cloud-modal-close")?.addEventListener("click", () => {
    const modal = root.querySelector("#cloud-profile-modal");
    if (modal) modal.style.display = "none";
  });

  // Upload rclone.conf file
  root
    .querySelector("#cloud-conf-file-input")
    ?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (evt) => {
        const content = evt.target?.result;
        const confArea = root.querySelector("#cloud-conf-text");
        if (confArea && typeof content === "string") {
          confArea.value = content;
        }
      };
      reader.readAsText(file);
      e.target.value = "";
    });

  root
    .querySelector("#cloud-conf-save-btn")
    ?.addEventListener("click", async () => {
      const val = root.querySelector("#cloud-conf-text")?.value || "";
      const p = _cloudState.profile || { id: "default", name: "Default" };
      p.rcloneConfig = val;
      await window.lanbeam.cloud.saveProfile(p);
      _cloudState.profile = p;
      const modal = root.querySelector("#cloud-profile-modal");
      if (modal) modal.style.display = "none";
      refreshCloudSync();
    });

  const updateRemoteUi = () => {
    const srcPickBtn = root.querySelector("#cloud-source-pick-dir");
    if (srcPickBtn)
      srcPickBtn.style.display =
        _cloudState.sourceRemote === "LOCAL" ? "flex" : "none";
    const destPickBtn = root.querySelector("#cloud-dest-pick-dir");
    if (destPickBtn)
      destPickBtn.style.display =
        _cloudState.destRemote === "LOCAL" ? "flex" : "none";
  };

  // Source controls
  initCustomDropdown("dropdown-cloud-source-remote", (val) => {
    _cloudState.sourceRemote = val;
    _cloudState.sourcePath = "";
    _saveCloudPersistence();
    updateRemoteUi();
    const pathInput = root.querySelector("#cloud-source-path");
    if (pathInput) pathInput.value = "";
    _loadCloudSourceFiles();
  });
  setCustomDropdown("dropdown-cloud-source-remote", _cloudState.sourceRemote);

  root
    .querySelector("#cloud-source-pick-dir")
    ?.addEventListener("click", async () => {
      const dir = await window.lanbeam.cloud.pickLocalDir();
      if (dir) {
        _cloudState.sourcePath = dir;
        _saveCloudPersistence();
        const pathInput = root.querySelector("#cloud-source-path");
        if (pathInput) pathInput.value = dir;
        _loadCloudSourceFiles();
      }
    });

  root
    .querySelector("#cloud-source-refresh")
    ?.addEventListener("click", () => _loadCloudSourceFiles());
  root.querySelector("#cloud-source-up")?.addEventListener("click", () => {
    if (
      !_cloudState.sourcePath ||
      _cloudState.sourcePath === "/" ||
      _cloudState.sourcePath === "\\"
    ) {
      _cloudState.sourcePath = "";
      const input = root.querySelector("#cloud-source-path");
      if (input) input.value = "/";
      _saveCloudPersistence();
      _loadCloudSourceFiles();
      return;
    }
    const isWindows =
      _cloudState.sourceRemote === "LOCAL" &&
      (_cloudState.sourcePath.includes("\\") ||
        /^[a-zA-Z]:/.test(_cloudState.sourcePath));
    const sep = isWindows ? "\\" : "/";
    const parts = _cloudState.sourcePath
      .replace(/\\/g, "/")
      .split("/")
      .filter(Boolean);
    parts.pop();
    if (isWindows && parts.length === 1 && /^[a-zA-Z]:$/.test(parts[0])) {
      _cloudState.sourcePath = parts[0] + "\\";
    } else {
      _cloudState.sourcePath = parts.join(sep);
    }
    _saveCloudPersistence();
    const input = root.querySelector("#cloud-source-path");
    if (input) input.value = _cloudState.sourcePath || "/";
    _loadCloudSourceFiles();
  });

  root.querySelector("#cloud-source-path")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      let p = e.target.value.trim();
      if (p === "/" || p === "\\") p = "";
      _cloudState.sourcePath = p;
      _saveCloudPersistence();
      _loadCloudSourceFiles();
    }
  });

  // Destination controls
  initCustomDropdown("dropdown-cloud-dest-remote", (val) => {
    _cloudState.destRemote = val;
    _cloudState.destPath = "";
    _saveCloudPersistence();
    updateRemoteUi();
    const pathInput = root.querySelector("#cloud-dest-path");
    if (pathInput) pathInput.value = "";
    _loadCloudDestFiles();
  });
  setCustomDropdown("dropdown-cloud-dest-remote", _cloudState.destRemote);

  root
    .querySelector("#cloud-dest-pick-dir")
    ?.addEventListener("click", async () => {
      const dir = await window.lanbeam.cloud.pickLocalDir();
      if (dir) {
        _cloudState.destPath = dir;
        _saveCloudPersistence();
        const pathInput = root.querySelector("#cloud-dest-path");
        if (pathInput) pathInput.value = dir;
        _loadCloudDestFiles();
      }
    });

  root
    .querySelector("#cloud-dest-refresh")
    ?.addEventListener("click", () => _loadCloudDestFiles());
  root.querySelector("#cloud-dest-up")?.addEventListener("click", () => {
    if (
      !_cloudState.destPath ||
      _cloudState.destPath === "/" ||
      _cloudState.destPath === "\\"
    ) {
      _cloudState.destPath = "";
      const input = root.querySelector("#cloud-dest-path");
      if (input) input.value = "/";
      _saveCloudPersistence();
      _loadCloudDestFiles();
      return;
    }
    const isWindows =
      _cloudState.destRemote === "LOCAL" &&
      (_cloudState.destPath.includes("\\") ||
        /^[a-zA-Z]:/.test(_cloudState.destPath));
    const sep = isWindows ? "\\" : "/";
    const parts = _cloudState.destPath
      .replace(/\\/g, "/")
      .split("/")
      .filter(Boolean);
    parts.pop();
    if (isWindows && parts.length === 1 && /^[a-zA-Z]:$/.test(parts[0])) {
      _cloudState.destPath = parts[0] + "\\";
    } else {
      _cloudState.destPath = parts.join(sep);
    }
    _saveCloudPersistence();
    const input = root.querySelector("#cloud-dest-path");
    if (input) input.value = _cloudState.destPath || "/";
    _loadCloudDestFiles();
  });

  root.querySelector("#cloud-dest-path")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      let p = e.target.value.trim();
      if (p === "/" || p === "\\") p = "";
      _cloudState.destPath = p;
      _saveCloudPersistence();
      _loadCloudDestFiles();
    }
  });

  updateRemoteUi();

  // Start Transfer
  root
    .querySelector("#cloud-start-btn")
    ?.addEventListener("click", async () => {
      if (!_cloudState.profile) {
        alert("Please configure remotes first!");
        return;
      }
      const selected = Array.from(_cloudState.sourceSelected);
      try {
        const jobId = await window.lanbeam.cloud.startTransfer({
          profileId: _cloudState.profile.id,
          sourceRemote: _cloudState.sourceRemote,
          sourceSubPath: _cloudState.sourcePath,
          destRemote: _cloudState.destRemote,
          destSubPath: _cloudState.destPath,
          selectedItems: selected,
        });
        _cloudState.currentJobId = jobId;
        const jobCard = root.querySelector("#cloud-job-card");
        if (jobCard) jobCard.style.display = "block";
        const desc = root.querySelector("#cloud-job-desc");
        if (desc) {
          if (selected.length === 1) {
            desc.textContent = `${selected[0]} -> ${_cloudState.destRemote}:${_cloudState.destPath || "/"}`;
          } else if (selected.length > 1) {
            desc.textContent = `${selected.length} items -> ${_cloudState.destRemote}:${_cloudState.destPath || "/"}`;
          } else {
            desc.textContent = `All items -> ${_cloudState.destRemote}:${_cloudState.destPath || "/"}`;
          }
        }
      } catch (err) {
        alert("Transfer launch error: " + err.message);
      }
    });

  // Cancel Transfer
  root
    .querySelector("#cloud-cancel-btn")
    ?.addEventListener("click", async () => {
      if (_cloudState.currentJobId) {
        await window.lanbeam.cloud.cancelTransfer(_cloudState.currentJobId);
      }
    });

  refreshCloudSync();
}

async function refreshCloudSync() {
  const root = _panes["cloudsync"];
  if (!root || !window.lanbeam.cloud) return;
  const profiles = await window.lanbeam.cloud.listProfiles();
  if (profiles && profiles.length > 0) {
    _cloudState.profile = profiles[0];
  } else {
    _cloudState.profile = { id: "default", name: "Default", rcloneConfig: "" };
  }
  _loadCloudSourceFiles();
  _loadCloudDestFiles();
}

function _renderCloudBreadcrumbs(
  containerId,
  currentPath,
  isLocal,
  onNavigate,
) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = "";

  const rootCrumb = document.createElement("span");
  rootCrumb.className = "cloud-crumb-item";
  rootCrumb.textContent = isLocal ? "Root" : "Drive";
  rootCrumb.addEventListener("click", () => onNavigate(""));
  container.appendChild(rootCrumb);

  if (!currentPath || currentPath === "/" || currentPath === "\\") return;

  const parts = currentPath.replace(/\\/g, "/").split("/").filter(Boolean);
  let accumulated =
    isLocal && currentPath.includes(":") && /^[a-zA-Z]:/.test(parts[0])
      ? parts[0] + "\\"
      : "";

  for (
    let i = isLocal && currentPath.includes(":") ? 1 : 0;
    i < parts.length;
    i++
  ) {
    const part = parts[i];
    const sep = document.createElement("span");
    sep.className = "cloud-crumb-sep";
    sep.textContent = " / ";
    container.appendChild(sep);

    if (isLocal) {
      accumulated = accumulated
        ? accumulated.endsWith("\\")
          ? `${accumulated}${part}`
          : `${accumulated}\\${part}`
        : part;
    } else {
      accumulated = accumulated ? `${accumulated}/${part}` : part;
    }

    const targetPath = accumulated;
    const crumb = document.createElement("span");
    crumb.className = "cloud-crumb-item";
    crumb.textContent = part;
    crumb.addEventListener("click", () => onNavigate(targetPath));
    container.appendChild(crumb);
  }
}

async function _loadCloudSourceFiles() {
  const root = _panes["cloudsync"];
  if (!root || !_cloudState.profile) return;
  const listEl = root.querySelector("#cloud-source-files");
  if (!listEl) return;
  listEl.innerHTML = '<div class="cloud-empty">Fetching directory...</div>';

  // If LOCAL and path isn't absolute, reset to empty so backend defaults to Downloads
  if (
    _cloudState.sourceRemote === "LOCAL" &&
    _cloudState.sourcePath &&
    !/^([a-zA-Z]:[\\\/]|\/)/.test(_cloudState.sourcePath)
  ) {
    _cloudState.sourcePath = "";
    const inp = root.querySelector("#cloud-source-path");
    if (inp) inp.value = "";
  }

  // For LOCAL with no path, resolve Downloads so folder navigation has a full absolute base
  if (_cloudState.sourceRemote === "LOCAL" && !_cloudState.sourcePath) {
    _cloudState.sourcePath = await window.lanbeam.cloud.getAppPath("downloads");
    const inp = root.querySelector("#cloud-source-path");
    if (inp) inp.value = _cloudState.sourcePath;
  }

  try {
    const items = await window.lanbeam.cloud.listRemoteFiles({
      profileId: _cloudState.profile.id,
      remote: _cloudState.sourceRemote,
      subPath: _cloudState.sourcePath,
    });
    _cloudState.sourceFiles = items;
    _cloudState.sourceSelected.clear();
    _renderCloudBreadcrumbs(
      "cloud-source-breadcrumbs",
      _cloudState.sourcePath,
      _cloudState.sourceRemote === "LOCAL",
      (p) => {
        _cloudState.sourcePath = p;
        _saveCloudPersistence();
        _loadCloudSourceFiles();
      },
    );
    _renderCloudFiles(listEl, items, true);
  } catch (err) {
    const isAuth =
      err.message &&
      (err.message.includes("unauthenticated") ||
        err.message.includes("please re-login") ||
        err.message.includes("invalid_grant"));
    listEl.innerHTML = `
      <div class="cloud-empty" style="color:var(--text-muted); padding: 18px 12px;">
        <div style="font-size:24px; margin-bottom:8px;">${isAuth ? "🔑" : "⚠️"}</div>
        <div style="color:#fff; font-weight:600; margin-bottom:4px;">${isAuth ? "Remote Authentication Needed" : "Unable to list files"}</div>
        <div style="font-size:11px; margin-bottom:12px; color:var(--text-muted);">${escapeHtml(err.message)}</div>
        ${isAuth ? '<button class="cloud-btn-subtle" id="cloud-err-reauth-btn">Configure Remotes</button>' : ""}
      </div>`;
    listEl
      .querySelector("#cloud-err-reauth-btn")
      ?.addEventListener("click", () => {
        const modal = root.querySelector("#cloud-profile-modal");
        if (modal) modal.style.display = "flex";
      });
  }
}

async function _loadCloudDestFiles() {
  const root = _panes["cloudsync"];
  if (!root || !_cloudState.profile) return;
  const listEl = root.querySelector("#cloud-dest-files");
  if (!listEl) return;
  listEl.innerHTML = '<div class="cloud-empty">Fetching directory...</div>';

  // If LOCAL and path isn't absolute, reset to empty so backend defaults to Downloads
  if (
    _cloudState.destRemote === "LOCAL" &&
    _cloudState.destPath &&
    !/^([a-zA-Z]:[\\\/]|\/)/.test(_cloudState.destPath)
  ) {
    _cloudState.destPath = "";
    const inp = root.querySelector("#cloud-dest-path");
    if (inp) inp.value = "";
  }

  // For LOCAL with no path, resolve Downloads so folder navigation has a full absolute base
  if (_cloudState.destRemote === "LOCAL" && !_cloudState.destPath) {
    _cloudState.destPath = await window.lanbeam.cloud.getAppPath("downloads");
    const inp = root.querySelector("#cloud-dest-path");
    if (inp) inp.value = _cloudState.destPath;
  }

  try {
    const items = await window.lanbeam.cloud.listRemoteFiles({
      profileId: _cloudState.profile.id,
      remote: _cloudState.destRemote,
      subPath: _cloudState.destPath,
    });
    _cloudState.destFiles = items;
    _renderCloudBreadcrumbs(
      "cloud-dest-breadcrumbs",
      _cloudState.destPath,
      _cloudState.destRemote === "LOCAL",
      (p) => {
        _cloudState.destPath = p;
        _saveCloudPersistence();
        _loadCloudDestFiles();
      },
    );
    _renderCloudFiles(listEl, items, false);
  } catch (err) {
    const isAuth =
      err.message &&
      (err.message.includes("unauthenticated") ||
        err.message.includes("please re-login") ||
        err.message.includes("invalid_grant"));
    listEl.innerHTML = `
      <div class="cloud-empty" style="color:var(--text-muted); padding: 18px 12px;">
        <div style="font-size:24px; margin-bottom:8px;">${isAuth ? "🔑" : "⚠️"}</div>
        <div style="color:#fff; font-weight:600; margin-bottom:4px;">${isAuth ? "Remote Authentication Needed" : "Unable to list destination"}</div>
        <div style="font-size:11px; margin-bottom:12px; color:var(--text-muted);">${escapeHtml(err.message)}</div>
        ${isAuth ? '<button class="cloud-btn-subtle" id="cloud-err-dest-reauth-btn">Configure Remotes</button>' : ""}
      </div>`;
    listEl
      .querySelector("#cloud-err-dest-reauth-btn")
      ?.addEventListener("click", () => {
        const modal = root.querySelector("#cloud-profile-modal");
        if (modal) modal.style.display = "flex";
      });
  }
}

function _renderCloudFiles(container, items, isSource) {
  if (!items || items.length === 0) {
    container.innerHTML = '<div class="cloud-empty">Folder is empty</div>';
    return;
  }
  container.innerHTML = "";
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "cloud-file-row";

    const icon = item.IsDir
      ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>'
      : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>';

    const sizeStr = item.IsDir ? "DIR" : _formatCloudBytes(item.Size || 0);

    const checkboxHtml = isSource
      ? `
      <div class="cloud-item-check" data-tip="Select to beam">
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2"><polyline points="2 6 5 9 10 3"/></svg>
      </div>`
      : "";

    row.innerHTML = `
      ${checkboxHtml}
      ${icon}
      <span class="cloud-file-name" data-tip="${escapeHtml(item.Name)}">${escapeHtml(item.Name)}</span>
      <span class="cloud-file-size">${sizeStr}</span>
    `;

    // Checkbox click selects/deselects item
    const checkEl = row.querySelector(".cloud-item-check");
    if (checkEl) {
      checkEl.addEventListener("click", (e) => {
        e.stopPropagation();
        if (_cloudState.sourceSelected.has(item.Name)) {
          _cloudState.sourceSelected.delete(item.Name);
          row.classList.remove("selected");
        } else {
          _cloudState.sourceSelected.add(item.Name);
          row.classList.add("selected");
        }
      });
    }

    row.addEventListener("click", () => {
      if (item.IsDir) {
        if (isSource) {
          const isWindows =
            _cloudState.sourceRemote === "LOCAL" &&
            (_cloudState.sourcePath.includes("\\") ||
              /^[a-zA-Z]:/.test(_cloudState.sourcePath));
          const sep = isWindows ? "\\" : "/";
          _cloudState.sourcePath = _cloudState.sourcePath
            ? _cloudState.sourcePath.endsWith(sep)
              ? `${_cloudState.sourcePath}${item.Name}`
              : `${_cloudState.sourcePath}${sep}${item.Name}`
            : item.Name;
          _saveCloudPersistence();
          const input =
            _panes["cloudsync"]?.querySelector("#cloud-source-path");
          if (input) input.value = _cloudState.sourcePath;
          _loadCloudSourceFiles();
        } else {
          const isWindows =
            _cloudState.destRemote === "LOCAL" &&
            (_cloudState.destPath.includes("\\") ||
              /^[a-zA-Z]:/.test(_cloudState.destPath));
          const sep = isWindows ? "\\" : "/";
          _cloudState.destPath = _cloudState.destPath
            ? _cloudState.destPath.endsWith(sep)
              ? `${_cloudState.destPath}${item.Name}`
              : `${_cloudState.destPath}${sep}${item.Name}`
            : item.Name;
          _saveCloudPersistence();
          const input = _panes["cloudsync"]?.querySelector("#cloud-dest-path");
          if (input) input.value = _cloudState.destPath;
          _loadCloudDestFiles();
        }
      } else if (isSource) {
        if (_cloudState.sourceSelected.has(item.Name)) {
          _cloudState.sourceSelected.delete(item.Name);
          row.classList.remove("selected");
        } else {
          _cloudState.sourceSelected.add(item.Name);
          row.classList.add("selected");
        }
      }
    });

    container.appendChild(row);
  }

  if (isSource) {
    attachGenericLasso({
      container: container,
      rowSelector: ".cloud-file-row",
      getItemKey: (r) => {
        const nameEl = r.querySelector(".cloud-file-name");
        return nameEl?.getAttribute("data-tip") || nameEl?.textContent || null;
      },
      selectedSet: _cloudState.sourceSelected,
      onSelectionChanged: () => {
        const rows = container.querySelectorAll(".cloud-file-row");
        rows.forEach((r) => {
          const nameEl = r.querySelector(".cloud-file-name");
          const name = nameEl?.getAttribute("data-tip") || nameEl?.textContent;
          if (name && _cloudState.sourceSelected.has(name)) {
            r.classList.add("selected");
          } else {
            r.classList.remove("selected");
          }
        });
      },
    });
  }
}

function _renderCloudProgress(status) {
  const root = _panes["cloudsync"];
  if (!root) return;
  const card = root.querySelector("#cloud-job-card");
  if (!card) return;

  if (status.status === "completed") {
    // Brief flash of 100% then auto-dismiss
    const bar = root.querySelector("#cloud-progress-bar");
    if (bar) bar.style.width = "100%";
    const stText = root.querySelector("#cloud-job-status-text");
    if (stText) stText.textContent = "COMPLETED";
    const logEl = root.querySelector("#cloud-live-log");
    if (logEl) {
      logEl.textContent = status.logs?.[status.logs.length - 1] || "✓ Done";
      logEl.style.color = "var(--accent-color, #a855f7)";
    }
    card.style.display = "block";

    // Auto-refresh destination directory so newly transferred items show up immediately
    _loadCloudDestFiles();

    setTimeout(() => {
      card.style.display = "none";
      // Uncheck all selected source files
      _cloudState.sourceSelected.clear();
      _cloudState.currentJobId = null;
      root.querySelectorAll(".cloud-item-check").forEach((cb) => {
        cb.checked = false;
      });
      root.querySelectorAll(".cloud-file-row.selected").forEach((row) => {
        row.classList.remove("selected");
      });
    }, 2000);
    return;
  }

  card.style.display = "block";
  const stText = root.querySelector("#cloud-job-status-text");
  if (stText) stText.textContent = status.status.toUpperCase();

  const bar = root.querySelector("#cloud-progress-bar");
  if (bar) bar.style.width = `${status.stats.progressPct || 0}%`;

  const trans = root.querySelector("#cloud-stat-transferred");
  if (trans) trans.textContent = status.stats.transferred || "0 B";

  const tot = root.querySelector("#cloud-stat-total");
  if (tot) tot.textContent = status.stats.total || "0 B";

  const spd = root.querySelector("#cloud-stat-speed");
  if (spd) spd.textContent = status.stats.speed || "0 B/s";

  const eta = root.querySelector("#cloud-stat-eta");
  if (eta) eta.textContent = status.stats.eta || "—";

  const logEl = root.querySelector("#cloud-live-log");
  if (logEl) {
    if (status.error) {
      logEl.textContent = `Error: ${status.error}`;
      logEl.style.color = "var(--danger-color, #ef4444)";
    } else if (status.logs && status.logs.length > 0) {
      logEl.textContent = status.logs[status.logs.length - 1];
      logEl.style.color = "var(--text-muted)";
    }
  }
}

function _formatCloudBytes(bytes) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KiB", "MiB", "GiB", "TiB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

// ─── Explorer Context Menu ──────────────────────────────────────────────────
let _ctxOnDismiss = null;
function closeExplorerContextMenu() {
  const existing = document.getElementById("explorer-ctx-menu");
  if (existing) existing.remove();
  if (_ctxOnDismiss) {
    const fn = _ctxOnDismiss;
    _ctxOnDismiss = null;
    fn();
  }
}

document.addEventListener("click", closeExplorerContextMenu);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeExplorerContextMenu();
});

document.addEventListener("keydown", async (e) => {
  if (e.key !== "Delete" || e.ctrlKey || e.altKey || e.metaKey) return;
  const t = e.target;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))
    return;
  if (document.querySelector(".explorer-modal-backdrop")) return;
  const splitEl = document.getElementById("explorer-split-container");
  if (splitEl && splitEl.offsetParent !== null) {
    const bar = ["left", "right"]
      .map((sd) => document.getElementById(`split-batch-bar-${sd}`))
      .find((b) => b && b.offsetParent !== null);
    const btn = bar?.querySelector('[data-act="delete"]');
    if (btn) {
      e.preventDefault();
      btn.click();
    }
    return;
  }
  const listEl = document.getElementById("explorer-list");
  if (!listEl || listEl.offsetParent === null) return;
  const sel = explorerState.items.filter((it) =>
    explorerState.selectedPaths.has(it.path),
  );
  if (!sel.length) return;
  e.preventDefault();
  const deviceId = explorerState.currentDeviceId;
  const isFtp = String(deviceId || "").startsWith("ftp");
  const ok = await showExplorerConfirmModal({
    title: isFtp ? "Delete from Phone" : "Move to Recycle Bin",
    message: isFtp
      ? sel.length > 1
        ? `Permanently delete ${sel.length} items from phone?`
        : `Permanently delete "${sel[0].name}" from phone?`
      : sel.length > 1
        ? `Move ${sel.length} items to Recycle Bin?`
        : `Move "${sel[0].name}" to Recycle Bin?`,
    confirmText: "Delete",
  });
  if (!ok) return;
  toast(
    `Deleting ${sel.length > 1 ? sel.length + " items" : `"${sel[0].name}"`}...`,
  );
  let failed = 0;
  let lastDelErr = "";
  for (const it of sel) {
    const res = await window.lanbeam.explorer.deleteItem(it.path);
    if (!res?.ok) {
      failed++;
      lastDelErr = res?.error || "";
    }
  }
  explorerState.selectedPaths.clear();
  updateExplorerSelectionUI();
  await loadExplorerDirectory(deviceId, explorerState.currentPath);
  if (typeof updatePcStoragePill === "function") updatePcStoragePill();
  if (failed) {
    toast(
      `Failed to delete ${failed} item(s)${lastDelErr ? ": " + lastDelErr : ""}`,
    );
  } else {
    toast(isFtp ? `Deleted from phone` : `Moved to Recycle Bin`);
  }
});

function showExplorerContextMenu(x, y, item, ctx = {}) {
  closeExplorerContextMenu();
  _ctxOnDismiss = ctx.onDismiss || null;
  const deviceId =
    ctx.deviceId !== undefined ? ctx.deviceId : explorerState.currentDeviceId;
  const currentPath =
    ctx.currentPath !== undefined ? ctx.currentPath : explorerState.currentPath;
  const isLocal = !deviceId || !String(deviceId).startsWith("ftp");
  const reload = () => {
    if (ctx.side) loadSplitPaneDirectory(ctx.side, deviceId, currentPath);
    else loadExplorerDirectory(deviceId, currentPath);
  };
  const menu = document.createElement("div");
  menu.id = "explorer-ctx-menu";
  menu.className = "explorer-ctx-menu";

  const addBtn = (label, onClick, danger = false) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "explorer-ctx-item" + (danger ? " danger" : "");
    btn.textContent = label;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      _ctxOnDismiss = null;
      closeExplorerContextMenu();
      onClick();
    });
    menu.appendChild(btn);
  };

  const addSep = () => {
    const sep = document.createElement("div");
    sep.className = "explorer-ctx-sep";
    menu.appendChild(sep);
  };

  if (item) {
    const pane = ctx.side
      ? explorerState[ctx.side === "left" ? "splitLeft" : "splitRight"]
      : explorerState;
    const selSet = pane?.selectedPaths;
    const allItems = pane?.items || [];
    const selectedItems =
      selSet && selSet.size > 1 && selSet.has(item.path)
        ? allItems.filter((i) => selSet.has(i.path))
        : [item];
    const isMulti = selectedItems.length > 1;

    const hdr = document.createElement("div");
    hdr.className = "explorer-ctx-header";
    hdr.textContent = isMulti
      ? `${selectedItems.length} items selected`
      : item.name;
    menu.appendChild(hdr);
    requestAnimationFrame(() => {
      if (!isMulti && hdr.scrollWidth > hdr.clientWidth + 1)
        hdr.title = item.name;
    });
    addSep();
    if (!isMulti && isLocal) {
      addBtn("Open", () => window.lanbeam.explorer.openItem(item.path));
    } else if (!isMulti && !item.isDirectory) {
      // FTP file: Add Stream in VLC option
      const mediaExts = [
        ".mp4",
        ".mkv",
        ".avi",
        ".mov",
        ".webm",
        ".ts",
        ".flv",
        ".mp3",
        ".flac",
        ".m4a",
        ".aac",
        ".ogg",
        ".opus",
        ".wav",
      ];
      const ext = (item.name || "")
        .slice((item.name || "").lastIndexOf("."))
        .toLowerCase();
      if (mediaExts.includes(ext)) {
        addBtn("▶ Stream in VLC", async () => {
          try {
            const rawPath =
              item.path.replace(/^ftp:\/\/[^/]+/, "") || "/" + item.name;
            await svPlay(deviceId, rawPath, item.name);
          } catch (e) {
            console.error("[Stream Vault] Open VLC error:", e);
            if (typeof showToast === "function")
              showToast("Failed to stream in VLC: " + e.message);
          }
        });
        addBtn("Copy Stream Link", async () => {
          try {
            const rawPath =
              item.path.replace(/^ftp:\/\/[^/]+/, "") || "/" + item.name;
            const url = await window.lanbeam.ftpStream.getUrl({
              deviceId,
              remotePath: rawPath,
            });
            await navigator.clipboard.writeText(url);
            if (typeof showToast === "function")
              showToast("Stream link copied to clipboard");
          } catch {}
        });
        addSep();
      }
    }
    if (ctx.side) {
      const other =
        explorerState[ctx.side === "left" ? "splitRight" : "splitLeft"];
      const dstDir =
        other.currentPath ||
        (String(other.deviceId || "").startsWith("ftp-") ? "/" : "C:\\");
      const label = isMulti ? ` (${selectedItems.length})` : "";
      addBtn(`Copy${label} to other pane`, () =>
        runSplitTransferBatch(
          selectedItems,
          deviceId,
          other.deviceId,
          dstDir,
          ctx.side === "left" ? "right" : "left",
          false,
        ),
      );
      addBtn(`Move${label} to other pane`, () =>
        runSplitTransferBatch(
          selectedItems,
          deviceId,
          other.deviceId,
          dstDir,
          ctx.side === "left" ? "right" : "left",
          true,
        ),
      );
    }
    addBtn(isLocal ? "Send to phone / Transfer" : "Transfer", () => {
      if (isMulti) showBatchTransferTargetModal(selectedItems, deviceId);
      else showTransferTargetModal(item, deviceId);
    });
    addBtn(isMulti ? "Copy paths" : "Copy path", async () => {
      try {
        await navigator.clipboard.writeText(
          selectedItems.map((i) => i.path).join("\n"),
        );
        if (typeof showToast === "function")
          showToast(isMulti ? "Paths copied" : "Path copied");
      } catch {}
      ctx.onDismiss?.();
    });

    {
      addSep();
      if (!isMulti) {
        addBtn("Rename", async () => {
          const nextName = await showExplorerInputModal({
            title: "Rename",
            defaultValue: item.name,
            confirmText: "Rename",
          });
          if (!nextName || nextName === item.name) return;
          const res = await window.lanbeam.explorer.renameItem({
            targetPath: item.path,
            newName: nextName,
          });
          if (res?.ok) reload();
          else toast(res?.error || "Rename failed");
        });
      }
      addBtn(
        isMulti ? `Move (${selectedItems.length}) to...` : "Move to...",
        async () => {
          if (
            await explorerSameDeviceMove({
              deviceId,
              currentPath,
              items: selectedItems,
            })
          ) {
            if (selSet) selSet.clear();
            await reload();
          }
        },
      );
      addBtn(
        isMulti ? `Copy (${selectedItems.length}) to...` : "Copy to...",
        async () => {
          if (
            await explorerSameDeviceCopy({
              deviceId,
              currentPath,
              items: selectedItems,
            })
          ) {
            if (selSet) selSet.clear();
            await reload();
          }
        },
      );
    }
    if (isLocal || String(item.path).startsWith("ftp://")) {
      addSep();
      const isFtpItem = String(item.path).startsWith("ftp://");
      addBtn(
        isMulti ? `Delete (${selectedItems.length})` : "Delete",
        async () => {
          const ok = await showExplorerConfirmModal({
            title: isFtpItem ? "Delete from Phone" : "Move to Recycle Bin",
            message: isMulti
              ? isFtpItem
                ? `Permanently delete ${selectedItems.length} items from phone?`
                : `Move ${selectedItems.length} items to Recycle Bin?`
              : isFtpItem
                ? `Permanently delete "${item.name}" from phone?`
                : `Move "${item.name}" to Recycle Bin?`,
            confirmText: "Delete",
          });
          if (!ok) return;
          toast(
            `Deleting ${selectedItems.length > 1 ? selectedItems.length + " items" : `"${item.name}"`}...`,
          );
          let failed = 0;
          let lastDelErr = "";
          for (const it of selectedItems) {
            const res = await window.lanbeam.explorer.deleteItem(it.path);
            if (!res?.ok) {
              failed++;
              lastDelErr = res?.error || "";
            }
          }
          if (selSet) selSet.clear();
          if (!ctx.side) updateExplorerSelectionUI();
          await reload();
          if (typeof updatePcStoragePill === "function") updatePcStoragePill();
          if (failed) {
            toast(
              `Failed to delete ${failed} item(s)${lastDelErr ? ": " + lastDelErr : ""}`,
            );
          } else {
            toast(isFtpItem ? `Deleted from phone` : `Moved to Recycle Bin`);
          }
        },
        true,
      );
    }
  } else if (currentPath) {
    {
      addBtn("New folder", async () => {
        const folderName = await showExplorerInputModal({
          title: "New folder",
          defaultValue: "New Folder",
          confirmText: "Create",
        });
        if (!folderName) return;
        const res = await window.lanbeam.explorer.createFolder({
          parentPath: currentPath,
          folderName,
        });
        if (res?.ok) {
          reload();
        } else if (typeof showToast === "function") {
          showToast(res?.error || "Create folder failed");
        }
      });
    }
    addBtn("Copy folder path", async () => {
      try {
        await navigator.clipboard.writeText(currentPath);
        if (typeof showToast === "function") showToast("Path copied");
      } catch {}
    });
  }

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(x, window.innerWidth - rect.width - 8);
  const top = Math.min(y, window.innerHeight - rect.height - 8);
  menu.style.left = Math.max(8, left) + "px";
  menu.style.top = Math.max(8, top) + "px";
}

function showExplorerInputModal({
  title,
  defaultValue = "",
  confirmText = "OK",
}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "explorer-modal-backdrop";
    backdrop.innerHTML = `
      <div class="explorer-modal-card">
        <div class="explorer-modal-title">${escapeHtml(title)}</div>
        <input type="text" class="explorer-modal-input" value="${escapeHtml(defaultValue)}" />
        <div class="explorer-modal-actions">
          <button type="button" class="explorer-modal-btn cancel">Cancel</button>
          <button type="button" class="explorer-modal-btn primary">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    `;
    const input = backdrop.querySelector(".explorer-modal-input");
    const close = (val) => {
      backdrop.remove();
      resolve(val);
    };
    backdrop
      .querySelector(".cancel")
      .addEventListener("click", () => close(null));
    backdrop
      .querySelector(".primary")
      .addEventListener("click", () => close(input.value.trim() || null));
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close(null);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") close(input.value.trim() || null);
      if (e.key === "Escape") close(null);
    });
    document.body.appendChild(backdrop);
    input.focus();
    input.select();
  });
}

const _isFtpDev = (d) => String(d || "").startsWith("ftp");

async function explorerSameDeviceMove({ deviceId, currentPath, items }) {
  const ftp = _isFtpDev(deviceId);
  const cur = ftp
    ? String(currentPath || "").replace(/^ftp:\/\/[^/]+/, "") || "/"
    : String(currentPath || "");
  const dest = await showExplorerFolderPicker({
    title: "Move to folder",
    startPath: cur,
    confirmText: "Move here",
    deviceId,
  });
  if (!dest) return false;
  const abs =
    !ftp || dest.startsWith("/") ? dest : cur.replace(/\/+$/, "") + "/" + dest;
  const res = await window.lanbeam.explorer.moveItems({
    sourcePaths: items.map((i) => i.path),
    destDir: ftp ? `ftp://${deviceId}${abs}` : abs,
  });
  toast(res?.ok ? "Moved" : res?.error || "Move failed");
  return true;
}

async function explorerSameDeviceCopy({ deviceId, currentPath, items }) {
  const ftp = _isFtpDev(deviceId);
  const devId = deviceId || "local";
  const cur = ftp
    ? String(currentPath || "").replace(/^ftp:\/\/[^/]+/, "") || "/"
    : String(currentPath || "");
  const dest = await showExplorerFolderPicker({
    title: "Copy to folder",
    startPath: cur,
    confirmText: "Copy here",
    deviceId,
  });
  if (!dest) return false;
  const abs =
    !ftp || dest.startsWith("/") ? dest : cur.replace(/\/+$/, "") + "/" + dest;
  const norm = (x) => x.replace(/[\\/]+$/, "").toLowerCase();
  const same = ftp
    ? abs.replace(/\/+$/, "") === cur.replace(/\/+$/, "")
    : norm(abs) === norm(cur);
  toast(`Copying ${items.length} item(s)...`);
  let failed = 0;
  for (const it of items) {
    let name = it.name;
    if (same) {
      const dot = it.isDirectory ? -1 : name.lastIndexOf(".");
      name =
        dot > 0
          ? name.slice(0, dot) + " (copy)" + name.slice(dot)
          : name + " (copy)";
    }
    try {
      const res = await window.lanbeam.explorer.transfer({
        sourcePath: it.path,
        targetDir: ftp ? `ftp://${deviceId}${abs}` : abs,
        sourceDeviceId: devId,
        targetDeviceId: devId,
        totalBytes: it.isDirectory ? 0 : it.size || 0,
        conflictAction: "overwrite",
        targetFileName: name,
      });
      if (res && res.ok === false) failed++;
    } catch {
      failed++;
    }
  }
  toast(failed ? `Failed to copy ${failed} item(s)` : "Copied");
  return true;
}

function showExplorerFolderPicker({
  title,
  startPath = "/",
  confirmText = "Select",
  deviceId,
}) {
  return new Promise((resolve) => {
    let cur = startPath || "/";
    const ftp = String(deviceId || "").startsWith("ftp");
    const SEP = !ftp && /^[A-Za-z]:|\\/.test(cur) ? "\\" : "/";
    const join = (a, n) => a.replace(/[\\/]+$/, "") + SEP + n;
    const backdrop = document.createElement("div");
    backdrop.className = "explorer-modal-backdrop";
    backdrop.innerHTML = `
      <div class="explorer-modal-card explorer-picker-card">
        <div class="explorer-modal-title">${escapeHtml(title)}</div>
        <div class="explorer-picker-bar">
          <button type="button" class="explorer-modal-btn picker-icon picker-up" data-tip="Up one level"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/></svg></button>
          <div class="explorer-picker-path"></div>
          <button type="button" class="explorer-modal-btn picker-icon picker-new" data-tip="New folder"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 10v6"/><path d="M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg></button>
        </div>
        <div class="explorer-picker-list"></div>
        <div class="explorer-modal-actions">
          <button type="button" class="explorer-modal-btn cancel">Cancel</button>
          <button type="button" class="explorer-modal-btn primary">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    `;
    const listEl = backdrop.querySelector(".explorer-picker-list");
    const pathEl = backdrop.querySelector(".explorer-picker-path");
    const close = (val) => {
      backdrop.remove();
      resolve(val);
    };
    // Clickable breadcrumb: every ancestor segment jumps straight to that folder.
    const renderCrumbs = (p) => {
      pathEl.innerHTML = "";
      const win = !ftp && (/^[A-Za-z]:/.test(p) || p.includes("\\"));
      const parts = String(p)
        .split(/[\\/]+/)
        .filter(Boolean);
      const add = (label, target, isLast) => {
        const c = document.createElement("span");
        c.className = "picker-crumb" + (isLast ? " current" : "");
        c.textContent = label;
        if (!isLast) c.addEventListener("click", () => load(target));
        pathEl.appendChild(c);
        if (!isLast) {
          const s = document.createElement("span");
          s.className = "picker-crumb-sep";
          s.textContent = "\u203A";
          pathEl.appendChild(s);
        }
      };
      if (!win) add("/", "/", parts.length === 0);
      parts.forEach((seg, i) => {
        const target = win
          ? i === 0
            ? parts[0] + "\\"
            : parts.slice(0, i + 1).join("\\")
          : "/" + parts.slice(0, i + 1).join("/");
        add(seg, target, i === parts.length - 1);
      });
      pathEl.scrollLeft = pathEl.scrollWidth;
    };
    const load = async (path) => {
      listEl.innerHTML = '<div class="explorer-picker-msg">Loading...</div>';
      try {
        const res = await window.lanbeam.explorer.listDirectory({
          deviceId,
          path,
        });
        cur = (res.currentPath || path).replace(/^ftp:\/\/[^/]+/, "") || "/";
        renderCrumbs(cur);
        const dirs = (res.items || []).filter((i) => i.isDirectory);
        listEl.innerHTML = "";
        if (!dirs.length) {
          listEl.innerHTML =
            '<div class="explorer-picker-msg">No subfolders</div>';
          return;
        }
        for (const d of dirs) {
          const row = document.createElement("div");
          row.className = "explorer-picker-row";
          row.textContent = "\uD83D\uDCC1 " + d.name;
          row.addEventListener("click", () => load(join(cur, d.name)));
          listEl.appendChild(row);
        }
      } catch (err) {
        listEl.innerHTML = `<div class="explorer-picker-msg">${escapeHtml(err?.message || "Failed to list")}</div>`;
      }
    };
    backdrop.querySelector(".picker-up").addEventListener("click", () => {
      let up;
      if (ftp) up = cur.replace(/\/+$/, "").replace(/\/[^/]*$/, "") || "/";
      else {
        const t = cur.replace(/[\\/]+$/, "");
        const k = Math.max(t.lastIndexOf("\\"), t.lastIndexOf("/"));
        const par = k < 0 ? cur : t.slice(0, k);
        up = /^[A-Za-z]:$/.test(par) ? par + "\\" : par || "/";
      }
      load(up);
    });
    backdrop
      .querySelector(".picker-new")
      .addEventListener("click", async () => {
        const name = await showExplorerInputModal({
          title: "New folder name",
          confirmText: "Create",
        });
        if (!name) return;
        cur = join(cur, name.replace(/^[\\/]+/, ""));
        renderCrumbs(cur);
        listEl.innerHTML =
          '<div class="explorer-picker-msg">New folder (created on confirm)</div>';
      });
    backdrop
      .querySelector(".cancel")
      .addEventListener("click", () => close(null));
    backdrop
      .querySelector(".primary")
      .addEventListener("click", () => close(cur));
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close(null);
    });
    document.addEventListener("keydown", function esc(e) {
      if (!backdrop.isConnected)
        return document.removeEventListener("keydown", esc);
      if (e.key === "Escape") {
        document.removeEventListener("keydown", esc);
        close(null);
      }
    });
    document.body.appendChild(backdrop);
    load(cur);
  });
}

function showExplorerConfirmModal({ title, message, confirmText = "Delete" }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "explorer-modal-backdrop";
    backdrop.innerHTML = `
      <div class="explorer-modal-card">
        <div class="explorer-modal-title">${escapeHtml(title)}</div>
        <div class="explorer-modal-msg">${escapeHtml(message)}</div>
        <div class="explorer-modal-actions">
          <button type="button" class="explorer-modal-btn cancel">Cancel</button>
          <button type="button" class="explorer-modal-btn danger">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    `;
    const close = (val) => {
      backdrop.remove();
      resolve(val);
    };
    backdrop
      .querySelector(".cancel")
      .addEventListener("click", () => close(false));
    backdrop
      .querySelector(".danger")
      .addEventListener("click", () => close(true));
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close(false);
    });
    document.body.appendChild(backdrop);
  });
}

// ---------------------------------------------------------------------------
// Stream Vault: FTP Media Streamer
// ---------------------------------------------------------------------------
let svBarOff = null;
async function svPlay(deviceId, remotePath, name) {
  const r = await window.lanbeam.ftpStream.play({ deviceId, remotePath, name });
  if (r && r.error && typeof showToast === "function") showToast(r.error);
}
function svEnsureBar() {
  if (svBarOff) return;
  const bar = document.createElement("div");
  bar.id = "sv-nowplaying";
  bar.innerHTML =
    '<span class="sv-np-eq"><i></i><i></i><i></i></span><span class="sv-np-text"><b>Playing in VLC</b><span class="sv-np-name"></span></span><button type="button" class="sv-np-stop" data-tip="Stop">Stop</button>';
  bar
    .querySelector(".sv-np-stop")
    .addEventListener("click", () => window.lanbeam.ftpStream.stop());
  document.body.appendChild(bar);
  svBarOff = window.lanbeam.ftpStream.onState((s) => {
    bar.classList.toggle("show", !!s.playing);
    if (s.playing) {
      bar.querySelector(".sv-np-text b").textContent = s.player
        ? `Playing in ${s.player}`
        : "Playing in VLC";
      bar.querySelector(".sv-np-name").textContent = s.name || "";
    }
    if (s.error && typeof showToast === "function") showToast(s.error);
  });
}
svEnsureBar();
let streamVaultState = {
  currentDeviceId: localStorage.getItem("lanbeam:sv:deviceId") || "",
  currentPath: localStorage.getItem("lanbeam:sv:path") || "/",
  _tok: 0,
  items: [],
  filter: "",
  selected: new Set(),
};

function bindStreamVault() {
  const root = document.getElementById("dropdown-sv-device");
  const trigger = root?.querySelector(".dropdown-trigger");
  const refreshBtn = document.getElementById("sv-refresh-btn");
  const upBtn = document.getElementById("sv-up-btn");

  trigger?.addEventListener("click", (e) => {
    e.stopPropagation();
    document.querySelectorAll(".custom-dropdown.open").forEach((d) => {
      if (d !== root) d.classList.remove("open");
    });
    root.classList.toggle("open");
  });

  refreshBtn?.addEventListener("click", async () => {
    if (refreshBtn.classList.contains("spinning")) return;
    refreshBtn.classList.add("spinning");
    const t0 = Date.now();
    try {
      await loadStreamVaultDevices();
      await loadStreamVaultFiles();
    } finally {
      setTimeout(
        () => refreshBtn.classList.remove("spinning"),
        Math.max(0, 500 - (Date.now() - t0)),
      );
    }
  });

  const svSearch = document.getElementById("sv-search-input");
  const svClear = document.getElementById("sv-search-clear-btn");
  svSearch?.addEventListener("input", () => {
    streamVaultState.filter = svSearch.value.trim().toLowerCase();
    if (svClear) svClear.style.display = svSearch.value ? "flex" : "none";
    renderStreamVaultList();
  });
  svClear?.addEventListener("click", () => {
    svSearch.value = "";
    streamVaultState.filter = "";
    svClear.style.display = "none";
    renderStreamVaultList();
  });

  upBtn?.addEventListener("click", () => {
    let p = streamVaultState.currentPath;
    if (p === "/" || !p) return;
    const parts = p.split("/").filter(Boolean);
    parts.pop();
    streamVaultState.currentPath = parts.length ? "/" + parts.join("/") : "/";
    loadStreamVaultFiles();
  });

  window.lanbeam.explorer?.onDevicesUpdated?.(() => refreshStreamVault());
  refreshStreamVault();
}

async function refreshStreamVault() {
  await loadStreamVaultDevices();
  const devId = streamVaultState.currentDeviceId;
  if (devId) {
    const ep = explorerState.devicePaths?.[devId];
    if (ep && String(ep).startsWith("ftp://"))
      streamVaultState.currentPath = svNorm(ep);
    loadStreamVaultFiles();
  }
}

async function loadStreamVaultDevices() {
  const root = document.getElementById("dropdown-sv-device");
  if (!root) return;
  const label = root.querySelector(".dropdown-selected");
  const menu = root.querySelector(".dropdown-menu");
  if (!label || !menu) return;
  try {
    const devices = await window.lanbeam.ftpStream.getDevices();
    const exDev = String(explorerState.currentDeviceId || "").startsWith("ftp-")
      ? explorerState.currentDeviceId
      : "";
    const curVal = streamVaultState.currentDeviceId || exDev;
    const currentDev = devices.find((d) => d.id === curVal) || devices[0];
    if (currentDev) {
      if (curVal && currentDev.id !== curVal)
        streamVaultState.currentPath = "/";
      streamVaultState.currentDeviceId = currentDev.id;
      root.dataset.value = currentDev.id;
      label.textContent = `📱 ${currentDev.name} (${currentDev.host}:${currentDev.port})`;
    } else {
      streamVaultState.currentDeviceId = "";
      root.dataset.value = "";
      label.textContent = "Select FTP Device...";
    }

    menu.innerHTML = "";
    devices.forEach((d) => {
      const item = document.createElement("div");
      item.className =
        "dropdown-item" +
        (d.id === streamVaultState.currentDeviceId ? " selected" : "");
      item.dataset.value = d.id;
      item.textContent = `📱 ${d.name} (${d.host}:${d.port})`;
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        streamVaultState.currentDeviceId = d.id;
        streamVaultState.currentPath = "/";
        root.dataset.value = d.id;
        label.textContent = item.textContent;
        menu
          .querySelectorAll(".dropdown-item")
          .forEach((it) => it.classList.toggle("selected", it === item));
        root.classList.remove("open");
        loadStreamVaultFiles();
      });
      menu.appendChild(item);
    });
  } catch (e) {
    console.error("[Stream Vault] load devices error:", e);
  }
}

function svNorm(p) {
  let s = String(p || "/")
    .replace(/^ftp:\/\/[^/]+/, "")
    .replace(/^ftp:[/\\]*/i, "")
    .replace(/\\/g, "/")
    .trim();
  if (!s.startsWith("/")) s = "/" + s;
  return s.length > 1 ? s.replace(/\/+$/, "") || "/" : s;
}

function svJoin(name) {
  const base = streamVaultState.currentPath.endsWith("/")
    ? streamVaultState.currentPath
    : streamVaultState.currentPath + "/";
  return base + name;
}

function svErrorHtml(msg) {
  return `<div style="margin:auto; color:var(--accent-danger, #ff4444); font-size:13px; text-align:center; padding:32px;">${escapeHtml(msg)}<div style="display:flex; justify-content:center; gap:10px; margin-top:16px;"><button class="modal-btn" onclick="loadStreamVaultFiles()" style="padding:6px 16px;">Retry Connection</button><button class="modal-btn" onclick="openFtpModal(explorerState.devices?.find(d=>d.id===explorerState.currentDeviceId))" style="padding:6px 16px; border-color:var(--accent-color); color:var(--accent-color);">Edit / Reconnect</button></div></div>`;
}

function svMsgHtml(msg) {
  return `<div style="padding:32px; text-align:center; color:var(--text-muted); font-size:13px;">${msg}</div>`;
}

function renderStreamVaultChrome() {
  const parts = streamVaultState.currentPath.split("/").filter(Boolean);
  renderExplorerBreadcrumbs(streamVaultState.currentPath, {
    containerId: "sv-breadcrumbs",
    segments: ["FTP", ...parts],
    navigate: (idx) => {
      streamVaultState.currentPath =
        idx === 0 ? "/" : "/" + parts.slice(0, idx).join("/");
      loadStreamVaultFiles();
    },
  });

  const bar = document.getElementById("sv-quick-bar");
  if (!bar) return;
  const devId = streamVaultState.currentDeviceId;
  bar.innerHTML = "";
  if (!devId) return;
  const label = document.createElement("span");
  label.className = "explorer-quick-label";
  label.innerHTML =
    '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> Quick:';
  bar.appendChild(label);
  getExplorerQuickShortcuts(
    devId.startsWith("ftp-") ? devId : "ftp-sv",
  ).forEach((sc) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "explorer-quick-chip";
    chip.innerHTML = `<span>${sc.icon}</span> <span>${escapeHtml(sc.name)}</span>`;
    chip.addEventListener("click", () => {
      streamVaultState.currentPath = svNorm(sc.path);
      loadStreamVaultFiles();
    });
    bar.appendChild(chip);
  });
}

function renderStreamVaultList() {
  const container = document.getElementById("sv-file-list");
  if (!container) return;
  if (!streamVaultState.sortBy) {
    streamVaultState.sortBy = "name";
    streamVaultState.sortDir = "asc";
  }
  bindSortHeaders(container.previousElementSibling, streamVaultState, () =>
    renderStreamVaultList(),
  );
  const items = sortFileItems(
    streamVaultState.items || [],
    streamVaultState.sortBy,
    streamVaultState.sortDir,
  );
  if (!items.length) {
    container.innerHTML = svMsgHtml("This folder is empty.");
    return;
  }

  const mediaExts = [
    ".mp4",
    ".mkv",
    ".avi",
    ".mov",
    ".webm",
    ".ts",
    ".flv",
    ".mp3",
    ".flac",
    ".m4a",
    ".aac",
    ".ogg",
    ".opus",
    ".wav",
    ".m2ts",
  ];
  const q = streamVaultState.filter || "";
  const filtered = items.filter((item) => {
    if (q && !(item.name || "").toLowerCase().includes(q)) return false;
    if (item.isDirectory) return true;
    const ext = (item.name || "")
      .slice((item.name || "").lastIndexOf("."))
      .toLowerCase();
    return mediaExts.includes(ext);
  });
  if (!filtered.length) {
    container.innerHTML = svMsgHtml(
      q
        ? "No matches in this folder."
        : "No video or audio media files found in this directory.",
    );
    return;
  }

  const folderIcon =
    '<span class="item-icon folder"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg></span>';
  const fileIcon =
    '<span class="item-icon"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg></span>';
  const playSvg =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6Q5 3 7.5 4.6L16.5 10.4Q19 12 16.5 13.6L7.5 19.4Q5 21 5 18Z"/></svg>';
  const linkSvg =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';

  container.innerHTML = "";
  filtered.forEach((item) => {
    const row = document.createElement("div");
    row.className = "explorer-row";
    const key = svJoin(item.name);
    const dateText = item.mtime
      ? new Date(item.mtime).toLocaleDateString()
      : "";
    row.innerHTML = `
      <span class="col-name" data-tip="${escapeHtml(item.name)}">${item.isDirectory ? folderIcon : fileIcon} <span>${escapeHtml(item.name)}</span></span>
      <span class="col-size">${item.isDirectory ? "--" : formatBytes(item.size || 0)}</span>
      <span class="col-date">${dateText}</span>
      <span class="col-actions" style="width:66px; gap:4px;">${item.isDirectory ? "" : `<button type="button" class="explorer-row-action-btn sv-vlc" data-tip="Stream in VLC" style="opacity:1; color:var(--accent-color); background:rgba(var(--accent-rgb),0.12); border-color:rgba(var(--accent-rgb),0.35);">${playSvg}</button><button type="button" class="explorer-row-action-btn sv-copy" data-tip="Copy stream link" style="opacity:1;">${linkSvg}</button>`}</span>
    `;

    const getUrl = () =>
      window.lanbeam.ftpStream.getUrl({
        deviceId: streamVaultState.currentDeviceId,
        remotePath: key,
      });

    if (item.isDirectory) {
      row.addEventListener("click", (e) => {
        streamVaultState.currentPath = key;
        loadStreamVaultFiles();
      });
    } else {
      const play = async (e) => {
        e.stopPropagation();
        try {
          await svPlay(streamVaultState.currentDeviceId, key, item.name);
        } catch (err) {
          console.error("[Stream Vault] Open VLC error:", err);
          if (typeof showToast === "function")
            showToast("Failed to open VLC: " + err.message);
        }
      };
      row.querySelector(".sv-vlc").addEventListener("click", play);
      row.addEventListener("click", (e) => {
        if (!e.target.closest("button")) play(e);
      });
      row.querySelector(".sv-copy").addEventListener("click", async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(await getUrl());
          if (typeof showToast === "function")
            showToast("Stream link copied to clipboard");
        } catch {}
      });
    }
    container.appendChild(row);
  });
}

async function loadStreamVaultFiles() {
  const container = document.getElementById("sv-file-list");
  if (!container) return;
  streamVaultState.selected = new Set();
  streamVaultState.currentPath = svNorm(streamVaultState.currentPath);
  try {
    // Keep Explorer in sync: same device -> same remembered path
    if (
      streamVaultState.currentDeviceId &&
      typeof explorerState !== "undefined"
    ) {
      explorerState.devicePaths = explorerState.devicePaths || {};
      explorerState.devicePaths[streamVaultState.currentDeviceId] =
        "ftp://" +
        streamVaultState.currentDeviceId +
        streamVaultState.currentPath;
      saveExplorerPersistence();
    }
  } catch {}
  try {
    localStorage.setItem(
      "lanbeam:sv:deviceId",
      streamVaultState.currentDeviceId || "",
    );
    localStorage.setItem(
      "lanbeam:sv:path",
      streamVaultState.currentPath || "/",
    );
  } catch {}
  const tok = ++streamVaultState._tok;
  renderStreamVaultChrome();

  if (!streamVaultState.currentDeviceId) {
    container.innerHTML = svMsgHtml(
      "Select a connected FTP device above to stream files.",
    );
    return;
  }
  container.innerHTML = svMsgHtml("Loading media list...");

  try {
    const res = await window.lanbeam.ftpStream.list({
      deviceId: streamVaultState.currentDeviceId,
      path: streamVaultState.currentPath,
    });
    if (tok !== streamVaultState._tok) return;
    if (!res.ok) {
      container.innerHTML = svErrorHtml(
        "Error listing directory: " + (res.error || "Unknown error"),
      );
      return;
    }
    if (tok !== streamVaultState._tok) return;
    streamVaultState.items = res.items || [];
    renderStreamVaultList();
  } catch (err) {
    console.error("[Stream Vault] error:", err);
    container.innerHTML = svErrorHtml("Error: " + (err.message || String(err)));
  }
}

// ---------------------------------------------------------------------------
// Eco — shared text board (PC <-> phones, LAN only)
// ---------------------------------------------------------------------------
const ecoState = {
  rev: -1,
  cards: [],
  nodes: new Map(),
  open: new Set(),
  editing: null,
  bound: false,
};
const ECO_SVG = {
  copy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  pin: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3z"/></svg>',
  pinSm:
    '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3z"/><path d="M12 15v6" fill="none"/></svg>',
  unpin:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 3h6l-1 7 3 3v2H7v-2l3-3z"/><line x1="3" y1="3" x2="21" y2="21"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  del: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
};

function ecoTime(ts) {
  const d = new Date(ts);
  const t = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? t
    : d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + t;
}

function ecoSetSnippet(el, text, open) {
  // Huge cards: only the first slice is laid out until the card is opened.
  const sn = el.querySelector(".eco-snippet");
  if (!sn) return;
  // Display only: stored text is untouched. Indented text (code) is shown monospace
  // so indentation looks as exact as it is.
  const shown = (
    open || text.length <= 1200 ? text : text.slice(0, 1200) + "…"
  ).replace(/\r\n/g, "\n");
  sn.textContent = shown;
  sn.classList.toggle("eco-code", /^[ \t]+\S/m.test(text.slice(0, 20000)));
}

function buildEcoCard(c) {
  const el = document.createElement("div");
  el.className =
    "eco-card" +
    (c.pinned ? " pinned" : "") +
    (ecoState.open.has(c.id) ? " open" : "");
  el.dataset.id = c.id;
  el.dataset.v = `${c.updatedAt}|${c.pinned ? 1 : 0}`;
  el.innerHTML =
    `<div class="eco-card-row"><div class="eco-card-body"><div class="eco-snippet"></div><div class="eco-meta"></div></div>` +
    `<div class="eco-actions">` +
    `<button type="button" class="eco-icon-btn" data-act="copy" data-tip="Copy">${ECO_SVG.copy}</button>` +
    `<button type="button" class="eco-icon-btn" data-act="pin" data-tip="${c.pinned ? "Unpin" : "Pin"}">${c.pinned ? ECO_SVG.unpin : ECO_SVG.pin}</button>` +
    `<button type="button" class="eco-icon-btn" data-act="edit" data-tip="Edit">${ECO_SVG.edit}</button>` +
    `<button type="button" class="eco-icon-btn danger" data-act="del" data-tip="Delete">${ECO_SVG.del}</button>` +
    `</div></div>`;
  ecoSetSnippet(el, c.text, el.classList.contains("open"));
  const meta = el.querySelector(".eco-meta");
  if (c.pinned) {
    const p = document.createElement("span");
    p.className = "eco-pin-mark";
    p.innerHTML = ECO_SVG.pinSm;
    meta.appendChild(p);
  }
  const b = document.createElement("b");
  b.textContent = c.author || "Device";
  const t = document.createElement("span");
  t.textContent = "· " + ecoTime(c.createdAt);
  meta.append(b, t);
  return el;
}

function renderEco() {
  const pane = _panes.eco;
  if (!pane) return;
  const list = pane.querySelector("#eco-list");
  const n = ecoState.cards.length;
  pane.querySelector("#eco-count").textContent =
    `${n} item${n === 1 ? "" : "s"}`;
  pane.querySelector("#eco-empty").style.display = n ? "none" : "block";
  const keep = new Set();
  let prev = null;
  for (const c of ecoState.cards) {
    keep.add(c.id);
    let node = ecoState.nodes.get(c.id);
    const ver = `${c.updatedAt}|${c.pinned ? 1 : 0}`;
    if (!node) {
      node = buildEcoCard(c);
      ecoState.nodes.set(c.id, node);
    } else if (node.dataset.v !== ver && ecoState.editing !== c.id) {
      const fresh = buildEcoCard(c);
      node.replaceWith(fresh);
      node = fresh;
      ecoState.nodes.set(c.id, node);
    }
    const want = prev ? prev.nextSibling : list.firstChild;
    if (node !== want) list.insertBefore(node, want);
    prev = node;
  }
  for (const [id, node] of ecoState.nodes) {
    if (keep.has(id)) continue;
    node.remove();
    ecoState.nodes.delete(id);
    ecoState.open.delete(id);
    if (ecoState.editing === id) ecoState.editing = null;
  }
}

function applyEco(snap) {
  if (!snap || snap.rev === ecoState.rev) return;
  ecoState.rev = snap.rev;
  ecoState.cards = snap.cards || [];
  ecoSetLocked(!!snap.locked);
  renderEco();
}

function ecoEndEdit(id) {
  if (ecoState.editing === id) ecoState.editing = null;
  const c = ecoState.cards.find((x) => x.id === id);
  const old = ecoState.nodes.get(id);
  if (!c || !old) return;
  const fresh = buildEcoCard(c);
  old.replaceWith(fresh);
  ecoState.nodes.set(id, fresh);
}

function ecoStartEdit(el, c) {
  if (ecoState.editing) ecoEndEdit(ecoState.editing);
  el = ecoState.nodes.get(c.id) || el;
  ecoState.editing = c.id;
  ecoState.open.add(c.id);
  el.classList.add("open");
  const sn = el.querySelector(".eco-snippet");
  sn.style.display = "none";
  const wrap = document.createElement("div");
  wrap.className = "eco-edit";
  const ta = document.createElement("textarea");
  ta.className = "eco-textarea";
  ta.maxLength = 1000000;
  ta.spellcheck = false;
  ta.value = c.text;
  const bar = document.createElement("div");
  bar.className = "eco-edit-bar";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "ghost-btn";
  cancel.textContent = "Cancel";
  const save = document.createElement("button");
  save.type = "button";
  save.className = "eco-post-btn";
  save.textContent = "Save";
  bar.append(cancel, save);
  wrap.append(ta, bar);
  sn.after(wrap);
  const doSave = async () => {
    if (!ta.value.trim()) return;
    save.disabled = true;
    try {
      await window.lanbeam.eco.update(c.id, { text: ta.value });
    } catch {
      toast("Couldn't save");
    }
    ecoEndEdit(c.id);
  };
  cancel.addEventListener("click", () => ecoEndEdit(c.id));
  save.addEventListener("click", doSave);
  ta.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      doSave();
    } else if (e.key === "Escape") {
      e.preventDefault();
      ecoEndEdit(c.id);
    }
  });
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
}

function showEcoInputMenu(e, ta) {
  e.preventDefault();
  closeExplorerContextMenu();
  ta.focus();
  const hasSel = ta.selectionStart !== ta.selectionEnd;
  const menu = document.createElement("div");
  menu.id = "explorer-ctx-menu";
  menu.className = "explorer-ctx-menu";
  menu.addEventListener("mousedown", (ev) => ev.preventDefault());
  const add = (label, enabled, fn) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "explorer-ctx-item";
    b.textContent = label;
    b.disabled = !enabled;
    b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      closeExplorerContextMenu();
      ta.focus();
      fn();
    });
    menu.appendChild(b);
  };
  const sep = () => {
    const s = document.createElement("div");
    s.className = "explorer-ctx-sep";
    menu.appendChild(s);
  };
  add("Undo", true, () => document.execCommand("undo"));
  add("Redo", true, () => document.execCommand("redo"));
  sep();
  add("Cut", hasSel, () => document.execCommand("cut"));
  add("Copy", hasSel, () => document.execCommand("copy"));
  add("Paste", true, async () => {
    try {
      const rc = await window.lanbeam.eco.readClipboardRich();
      const t = ecoBestPaste(rc.text, rc.html);
      if (!t) return;
      if (
        t.length > 20000 &&
        ta.id === "eco-text" &&
        ecoState.takeBig &&
        ecoState.takeBig(t)
      )
        return;
      if (!document.execCommand("insertText", false, t)) {
        ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, "end");
        ta.dispatchEvent(new Event("input", { bubbles: true }));
      }
    } catch {}
  });
  sep();
  add("Select all", !!ta.value, () => ta.select());
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  menu.style.left =
    Math.max(8, Math.min(e.clientX, window.innerWidth - r.width - 8)) + "px";
  menu.style.top =
    Math.max(8, Math.min(e.clientY, window.innerHeight - r.height - 8)) + "px";
}

// ── Eco: Trash / Backup / Mirror ────────────────────────────────
// Paste fidelity: when the source app also put HTML on the clipboard (browsers, chat
// apps, editors), its plain-text flavour can lose indentation. For code-like HTML,
// rebuild the text from the HTML with whitespace kept, and use it only if it carries
// more of the original indentation than the plain text does.
function ecoHtmlToText(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out = [];
  const BLOCK =
    /^(DIV|P|LI|TR|H[1-6]|PRE|UL|OL|TABLE|BLOCKQUOTE|SECTION|ARTICLE)$/;
  const endsNl = () => !out.length || out[out.length - 1].endsWith("\n");
  const nl = () => {
    if (!endsNl()) out.push("\n");
  };
  const walk = (n, pre) => {
    if (n.nodeType === 3) {
      if (pre) out.push(n.data);
      else if (!n.data.trim()) {
        if (!endsNl()) out.push(" ");
      } else out.push(n.data.replace(/\s+/g, " "));
      return;
    }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "HEAD") return;
    if (tag === "BR") {
      out.push("\n");
      return;
    }
    const p =
      pre ||
      tag === "PRE" ||
      /pre|break-spaces/.test((n.style && n.style.whiteSpace) || "");
    const blk = BLOCK.test(tag);
    if (blk) nl();
    for (const c of n.childNodes) walk(c, p);
    if (blk) nl();
  };
  walk(doc.body, false);
  return out
    .join("")
    .replace(/\u00a0/g, " ")
    .replace(/\n$/, "");
}

function ecoIndentScore(t) {
  let n = 0;
  for (const l of t.split("\n")) {
    const m = /^[ \t]+/.exec(l);
    if (m) n += m[0].length;
  }
  return n;
}

function ecoBestPaste(plain, html) {
  plain = plain || "";
  if (
    !html ||
    html.length > 5000000 ||
    !/<pre|white-space:\s*(pre|break-spaces)|<code/i.test(html)
  )
    return plain;
  let h = "";
  try {
    h = ecoHtmlToText(html);
  } catch {
    return plain;
  }
  if (!h.trim()) return plain;
  const lost =
    ecoIndentScore(h) > ecoIndentScore(plain) ||
    (!plain.includes("\n") && h.includes("\n"));
  return lost ? h : plain;
}

function ecoInsert(ta, t) {
  if (!document.execCommand("insertText", false, t)) {
    ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, "end");
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

const ECO_INPUT_CSS =
  "width:100%;box-sizing:border-box;background:var(--bg-elev-1);border:2px solid rgba(255,255,255,0.15);border-radius:8px;padding:8px 12px;color:#fff;font-family:var(--font-sans);font-size:13px;outline:none;";

function ecoModal(html) {
  const m = document.createElement("div");
  m.className = "modal-overlay open";
  m.innerHTML = `<div class="modal-card" style="max-width:460px;text-align:left;padding:22px;">${html}</div>`;
  document.body.appendChild(m);
  m.addEventListener("click", (e) => {
    if (e.target === m) m.remove();
  });
  return m;
}

function ecoAskPass(title, confirm) {
  return new Promise((resolve) => {
    const m = ecoModal(
      `<div style="font-size:17px;font-weight:600;margin-bottom:10px;">${escapeHtml(title)}</div>` +
        `<input type="password" id="ep1" placeholder="Passphrase (8+ characters)" style="${ECO_INPUT_CSS}" />` +
        (confirm
          ? `<input type="password" id="ep2" placeholder="Repeat passphrase" style="${ECO_INPUT_CSS};margin-top:8px;" />`
          : "") +
        `<div id="ep-err" style="display:none;color:#ff6b6b;font-size:12px;margin-top:8px;"></div>` +
        `<div style="font-size:11px;opacity:.6;margin-top:8px;">Lose this passphrase and the backup cannot be opened.</div>` +
        `<div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;"><button type="button" class="modal-btn" id="ep-cancel">Cancel</button><button type="button" class="modal-btn modal-btn-primary" id="ep-ok">OK</button></div>`,
    );
    const p1 = m.querySelector("#ep1"),
      p2 = m.querySelector("#ep2"),
      err = m.querySelector("#ep-err");
    const done = (v) => {
      m.remove();
      resolve(v);
    };
    m.querySelector("#ep-cancel").addEventListener("click", () => done(null));
    m.addEventListener("click", (e) => {
      if (e.target === m) resolve(null);
    });
    const ok = () => {
      const v = p1.value;
      const bad =
        v.length < 8
          ? "At least 8 characters"
          : confirm && v !== p2.value
            ? "Passphrases don't match"
            : "";
      if (bad) {
        err.textContent = bad;
        err.style.display = "block";
        return;
      }
      done(v);
    };
    m.querySelector("#ep-ok").addEventListener("click", ok);
    m.addEventListener("keydown", (e) => {
      if (e.key === "Enter") ok();
    });
    p1.focus();
  });
}

async function openEcoTrash() {
  const m = ecoModal(
    `<div style="font-size:17px;font-weight:600;margin-bottom:4px;">Eco Trash</div>` +
      `<div style="font-size:12px;opacity:.6;margin-bottom:12px;">Deleted cards are kept 30 days.</div>` +
      `<div id="et-list" style="max-height:340px;overflow:auto;display:flex;flex-direction:column;gap:8px;"></div>` +
      `<div style="display:flex;justify-content:flex-end;margin-top:14px;"><button type="button" class="modal-btn" id="et-close">Close</button></div>`,
  );
  m.querySelector("#et-close").addEventListener("click", () => m.remove());
  const list = m.querySelector("#et-list");
  const render = async () => {
    const items = (await window.lanbeam.eco.trash().catch(() => [])) || [];
    list.textContent = "";
    if (!items.length) {
      list.innerHTML = `<div style="opacity:.6;font-size:13px;padding:12px 0;">Trash is empty.</div>`;
      return;
    }
    for (const c of items) {
      const row = document.createElement("div");
      row.style.cssText =
        "border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:10px;display:flex;gap:10px;align-items:center;";
      const left = document.createElement("div");
      left.style.cssText = "flex:1;min-width:0;";
      const t = document.createElement("div");
      t.style.cssText =
        "font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
      t.textContent = c.text.replace(/\s+/g, " ").slice(0, 120);
      const d = document.createElement("div");
      d.style.cssText = "font-size:11px;opacity:.55;margin-top:2px;";
      d.textContent = "Deleted " + ecoTime(c.deletedAt);
      left.append(t, d);
      const rs = document.createElement("button");
      rs.className = "modal-btn modal-btn-primary";
      rs.textContent = "Restore";
      const del = document.createElement("button");
      del.className = "modal-btn";
      del.textContent = "Delete forever";
      rs.addEventListener("click", async () => {
        await window.lanbeam.eco.restore(c.id);
        toast("Restored");
        render();
      });
      del.addEventListener("click", async () => {
        if (!del.dataset.armed) {
          del.dataset.armed = "1";
          del.textContent = "Sure?";
          setTimeout(() => {
            del.dataset.armed = "";
            del.textContent = "Delete forever";
          }, 2500);
          return;
        }
        await window.lanbeam.eco.purge(c.id);
        render();
      });
      row.append(left, rs, del);
      list.appendChild(row);
    }
  };
  render();
}

async function openEcoBackup() {
  const st = (await window.lanbeam.eco.mirrorStatus().catch(() => null)) || {
    dir: "",
    hasPassphrase: false,
    lastOk: 0,
    lastError: "",
  };
  const m = ecoModal(
    `<div style="font-size:17px;font-weight:600;margin-bottom:10px;">Eco Backup</div>` +
      `<div style="font-size:12px;opacity:.7;margin-bottom:12px;">Live data is auto-snapshotted (hourly + daily) and encrypted. Exports and the mirror use your passphrase, so they restore even after a Windows reinstall.</div>` +
      `<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="modal-btn" id="eb-now">Snapshot now</button><button type="button" class="modal-btn" id="eb-exp">Export…</button><button type="button" class="modal-btn" id="eb-imp">Import…</button></div>` +
      `<div style="margin-top:16px;font-size:13px;font-weight:600;">Mirror folder</div>` +
      `<div id="eb-dir" style="font-size:12px;opacity:.75;margin:4px 0 8px;word-break:break-all;"></div>` +
      `<div style="display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="modal-btn" id="eb-pick">Choose folder…</button><button type="button" class="modal-btn" id="eb-pass">Set passphrase…</button><button type="button" class="modal-btn" id="eb-off">Turn off</button></div>` +
      `<div id="eb-stat" style="font-size:11px;opacity:.65;margin-top:8px;"></div>` +
      `<div style="display:flex;justify-content:flex-end;margin-top:14px;"><button type="button" class="modal-btn" id="eb-close">Close</button></div>`,
  );
  const q = (s) => m.querySelector(s);
  const paint = (s) => {
    q("#eb-dir").textContent =
      s.dir || "Not set (optional — pick OneDrive, USB or a NAS folder)";
    q("#eb-stat").textContent = s.dir
      ? s.lastError
        ? "Last error: " + s.lastError
        : s.lastOk
          ? "Last mirror: " + ecoTime(s.lastOk)
          : s.hasPassphrase
            ? "Waiting for first mirror"
            : "Passphrase needed"
      : "";
    q("#eb-off").style.display = s.dir ? "" : "none";
  };
  paint(st);
  q("#eb-close").addEventListener("click", () => m.remove());
  q("#eb-now").addEventListener("click", async () => {
    await window.lanbeam.eco.backupNow();
    toast("Snapshot taken");
    paint(await window.lanbeam.eco.mirrorStatus());
  });
  q("#eb-exp").addEventListener("click", async () => {
    const pass = await ecoAskPass("Export passphrase", true);
    if (!pass) return;
    const r = await window.lanbeam.eco.export(pass);
    toast(r.error ? r.error : r.canceled ? "Cancelled" : "Exported");
  });
  q("#eb-imp").addEventListener("click", async () => {
    const pass = await ecoAskPass("Backup passphrase", false);
    if (!pass) return;
    const r = await window.lanbeam.eco.import(pass);
    toast(
      r.error
        ? r.error
        : r.canceled
          ? "Cancelled"
          : `Imported ${r.added}, skipped ${r.skipped}`,
    );
  });
  q("#eb-pick").addEventListener("click", async () => {
    const dir = await window.lanbeam.eco.mirrorPick();
    if (!dir) return;
    let pass;
    if (!(await window.lanbeam.eco.mirrorStatus()).hasPassphrase) {
      pass = await ecoAskPass("Mirror passphrase", true);
      if (!pass) return;
    }
    const r = await window.lanbeam.eco.mirrorSet(dir, pass);
    if (r.error) toast(r.error);
    else paint(r);
  });
  q("#eb-pass").addEventListener("click", async () => {
    const s = await window.lanbeam.eco.mirrorStatus();
    if (!s.dir) {
      toast("Choose a folder first");
      return;
    }
    const pass = await ecoAskPass("New mirror passphrase", true);
    if (!pass) return;
    const r = await window.lanbeam.eco.mirrorSet(s.dir, pass);
    if (r.error) toast(r.error);
    else paint(r);
  });
  q("#eb-off").addEventListener("click", async () => {
    paint(await window.lanbeam.eco.mirrorSet(""));
    toast("Mirror off");
  });
}

// Boot self-heal notice.
window.lanbeam?.eco
  ?.takeRecovered?.()
  .then((n) => {
    if (n < 0)
      toast("Eco is in basic mode: SQLite failed to load, no backups or trash");
    else if (n > 0) toast(`Eco recovered ${n} item${n === 1 ? "" : "s"}`);
  })
  .catch(() => {});

// ── Eco: lock (PIN / password / phone key) ──────────────────────
function ecoPaintLock() {
  const pane = _panes.eco;
  if (!pane) return;
  pane
    .querySelector(".eco-page")
    ?.classList.toggle("locked", !!ecoState.locked);
  const box = pane.querySelector("#eco-lock");
  if (box) box.hidden = !ecoState.locked;
  const b = pane.querySelector("#eco-lock-btn");
  if (b) b.style.display = ecoState.lockOn && !ecoState.locked ? "" : "none";
  const m = ecoState.methods || ["password"];
  const knows = m.includes("pin") || m.includes("password");
  const inp = pane.querySelector("#eco-lock-pass");
  if (inp) {
    inp.style.display = knows ? "" : "none";
    inp.placeholder =
      m.includes("pin") && m.includes("password")
        ? "PIN or password"
        : m.includes("pin")
          ? "PIN"
          : "Password";
  }
  const go = pane.querySelector("#eco-lock-go");
  if (go) go.style.display = knows ? "" : "none";
  const ph = pane.querySelector("#eco-lock-phone");
  if (ph) ph.style.display = m.includes("phone") ? "" : "none";
}

function ecoSetLocked(v) {
  const was = ecoState.locked;
  ecoState.locked = v;
  if (v) {
    ecoState.lockOn = true;
    const t = _panes.eco && _panes.eco.querySelector("#eco-text");
    if (t) t.value = "";
  }
  ecoPaintLock();
  if (v && !was) {
    const le = _panes.eco && _panes.eco.querySelector("#eco-lock-err");
    if (le) le.textContent = "";
    refreshEcoSecurity();
    const p = _panes.eco && _panes.eco.querySelector("#eco-lock-pass");
    if (p) requestAnimationFrame(() => p.focus());
  }
}

function ecoSecretModal({
  title,
  note,
  extra,
  fields,
  ack,
  okText,
  check,
  submit,
}) {
  return new Promise((resolve) => {
    const m = ecoModal(
      `<div style="font-size:17px;font-weight:600;margin-bottom:10px;">${escapeHtml(title)}</div>` +
        (note
          ? `<div style="font-size:12px;opacity:.75;margin-bottom:12px;line-height:1.5;">${note}</div>`
          : "") +
        (extra || "") +
        fields
          .map(
            (f, i) =>
              `<input type="password" class="es-f" autocomplete="off" placeholder="${escapeHtml(f)}" style="${ECO_INPUT_CSS}${i ? ";margin-top:8px" : ""}" />`,
          )
          .join("") +
        (ack
          ? `<label class="es-ack-row"><input type="checkbox" id="es-ack" /><span>${escapeHtml(ack)}</span></label>`
          : "") +
        `<div id="es-err" style="display:none;color:#ff6b6b;font-size:12px;margin-top:8px;"></div>` +
        `<div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;"><button type="button" class="modal-btn" id="es-cancel">Cancel</button><button type="button" class="modal-btn modal-btn-primary" id="es-ok">${escapeHtml(okText || "OK")}</button></div>`,
    );
    const inputs = [...m.querySelectorAll(".es-f")];
    const err = m.querySelector("#es-err"),
      okBtn = m.querySelector("#es-ok");
    const done = (v) => {
      m.remove();
      resolve(v);
    };
    const fail = (t) => {
      err.textContent = t;
      err.style.display = "block";
    };
    m.querySelector("#es-cancel").addEventListener("click", () => done(false));
    m.addEventListener("click", (e) => {
      if (e.target === m) resolve(false);
    });
    let busy = false;
    const ackEl = m.querySelector("#es-ack");
    const refresh = (touched) => {
      const v = inputs.map((i) => i.value);
      const hint = check ? check(v) : "";
      const ready =
        !busy && v.every(Boolean) && !hint && (!ackEl || ackEl.checked);
      okBtn.disabled = !ready;
      okBtn.classList.toggle("is-ready", ready);
      if (touched) {
        if (hint) fail(hint);
        else err.style.display = "none";
      }
      return ready;
    };
    const go = async () => {
      if (busy || !refresh(false)) return;
      busy = true;
      okBtn.disabled = true;
      let e = "";
      try {
        e = await submit(
          inputs.map((i) => i.value),
          m,
        );
      } catch (x) {
        e = String(x?.message || x);
      }
      busy = false;
      refresh(false);
      if (e) {
        fail(e);
        return;
      }
      done(true);
    };
    okBtn.addEventListener("click", go);
    inputs.forEach((i) => i.addEventListener("input", () => refresh(true)));
    if (ackEl) ackEl.addEventListener("change", () => refresh(true));
    m.addEventListener("keydown", (e) => {
      if (e.key === "Enter") go();
    });
    refresh(false);
    inputs[0].focus();
  });
}

const ECO_METHODS = [
  {
    m: "pin",
    name: "PIN",
    desc: "6 to 12 digits. Medium security: also tied to this Windows account.",
  },
  {
    m: "password",
    name: "Password",
    desc: "8+ characters with a special character. Strongest.",
  },
  {
    m: "phone",
    name: "Phone key",
    desc: "Approve unlocks from a paired phone on its HTTPS link. Needs a PIN or password as backup.",
  },
];

async function refreshEcoSecurity() {
  if (!window.lanbeam?.eco?.lockStatus) return;
  const s = await window.lanbeam.eco.lockStatus().catch(() => null);
  if (!s) return;
  ecoState.lockOn = !!s.enabled;
  ecoState.methods = s.methods && s.methods.length ? s.methods : ["password"];
  ecoPaintLock();
  const st = document.getElementById("eco-sec-status");
  if (!st) return;
  st.textContent = !s.available
    ? "Unavailable: Eco is in basic mode (SQLite failed to load)."
    : s.enabled
      ? s.locked
        ? "On. Eco is locked right now."
        : "On. Eco is encrypted."
      : "Off. Anyone using this PC account can read Eco.";
  const rows = document.getElementById("eco-sec-rows");
  if (rows) {
    rows.style.display = s.available ? "" : "none";
    const btn = (act, m, label, dis) =>
      `<button type="button" class="ghost-btn" data-act="${act}" data-m="${m}"${dis ? " disabled" : ""}>${label}</button>`;
    rows.innerHTML = ECO_METHODS.map((x) => {
      const on = (s.methods || []).includes(x.m);
      const desc =
        x.m === "phone" && on && s.phoneName
          ? `${escapeHtml(s.phoneName)}. ${x.desc}`
          : x.desc;
      let b;
      if (x.m === "phone")
        b = on
          ? btn("phone", x.m, "Replace…") + btn("remove", x.m, "Remove…")
          : btn("phone", x.m, "Add phone…", !s.enabled);
      else
        b = on
          ? btn("change", x.m, "Change…") + btn("remove", x.m, "Remove…")
          : btn("set", x.m, "Set…");
      return `<div class="eco-sec-row"><div><div class="eco-sec-name">${x.name}${on ? '<span class="eco-sec-on">On</span>' : ""}</div><div class="eco-sec-desc">${desc}</div></div><div class="eco-sec-btns">${b}</div></div>`;
    }).join("");
    rows.dataset.enabled = s.enabled ? "1" : "";
    rows.dataset.methods = (s.methods || []).join(",");
  }
  const ar = document.getElementById("eco-sec-auto-row");
  if (ar) ar.style.display = s.enabled ? "flex" : "none";
  const sel = document.getElementById("eco-sec-auto");
  if (sel) sel.value = String(s.autoLockMin);
}

function bindEcoSecurity() {
  const q = (id) => document.getElementById(id);
  if (!q("eco-sec") || q("eco-sec").dataset.bound) return;
  q("eco-sec").dataset.bound = "1";
  const lib = window.lanbeam.eco;
  const sync = async () => {
    await refreshEcoSecurity();
    lib
      .get()
      .then(applyEco)
      .catch(() => {});
  };
  const label = (m) => (m === "pin" ? "PIN" : "password");
  const mismatch = (a, b) => (a !== b ? "Entries don't match" : "");
  const secretCheck = (m, a, b) =>
    a && m === "pin" && !/^\d{6,12}$/.test(a)
      ? "PIN must be 6 to 12 digits"
      : a && m === "password" && (a.length < 8 || !/[^A-Za-z0-9]/.test(a))
        ? "Use 8+ characters with a special character"
        : b && a !== b
          ? "Entries don't match"
          : "";
  const res = async (p) => {
    const r = await p;
    return r && r.error ? r.error : "";
  };

  async function setMethod(m, enabled) {
    const L = label(m);
    const ok = await ecoSecretModal({
      title: enabled ? `Add ${L}` : `Set Eco ${L}`,
      note:
        m === "pin"
          ? "6 to 12 digits. A PIN is weaker than a password, so it is also tied to this Windows account."
          : "8+ characters including a special character (! @ # $ ...).",
      fields: [
        ...(enabled ? ["Current PIN or password"] : []),
        `New ${L}`,
        `Repeat ${L}`,
      ],
      ack: enabled ? "" : `I understand a lost ${L} can't be recovered`,
      okText: enabled ? "Add" : "Enable lock",
      check: (v) =>
        enabled ? secretCheck(m, v[1], v[2]) : secretCheck(m, v[0], v[1]),
      submit: async (v) => {
        const [proof, a, b] = enabled ? v : ["", v[0], v[1]];
        const mm = mismatch(a, b);
        if (mm) return mm;
        return res(enabled ? lib.lockAdd(m, a, proof) : lib.lockEnable(m, a));
      },
    });
    if (ok) {
      toast(
        enabled
          ? `${L[0].toUpperCase() + L.slice(1)} added`
          : "Eco lock enabled",
      );
      sync();
    }
  }

  async function changeMethod(m) {
    const L = label(m);
    const ok = await ecoSecretModal({
      title: `Change ${L}`,
      fields: [`Current ${L}`, `New ${L}`, `Repeat new ${L}`],
      okText: "Change",
      check: (v) => secretCheck(m, v[1], v[2]),
      submit: async ([o, a, b]) =>
        mismatch(a, b) || res(lib.lockChange(m, o, a)),
    });
    if (ok) toast(`${L[0].toUpperCase() + L.slice(1)} changed`);
  }

  async function removeMethod(m) {
    const have = (q("eco-sec-rows").dataset.methods || "").split(",");
    const lastKnow =
      m !== "phone" &&
      have.filter((x) => x === "pin" || x === "password").length === 1;
    const ok = await ecoSecretModal({
      title: m === "phone" ? "Remove phone key" : `Remove ${label(m)}`,
      note:
        lastKnow && !have.includes("phone")
          ? "This is your only method, so the Eco lock turns off. Anyone using this PC account can read Eco."
          : "",
      fields: ["Current PIN or password"],
      okText: "Remove",
      submit: async ([p]) => res(lib.lockRemove(m, p)),
    });
    if (ok) {
      toast("Removed");
      sync();
    }
  }

  async function addPhone() {
    const devs = (await lib.phoneDevices().catch(() => [])) || [];
    if (!devs.length) {
      toast("No paired phones. Pair one from Home first.");
      return;
    }
    const sel = `<select id="es-dev" style="${ECO_INPUT_CSS};margin-bottom:8px;">${devs.map((d) => `<option value="${escapeHtml(d.deviceId)}">${escapeHtml(d.name || "Phone")}${d.online ? "" : " (offline)"}</option>`).join("")}</select>`;
    let chosen = "";
    const ok = await ecoSecretModal({
      title: "Add phone key",
      note: "On the phone, open the <b>https</b> link, go to Eco and tap Accept within 2 minutes. The phone then holds the key; this PC never stores it.",
      extra: sel,
      fields: ["Current PIN or password"],
      okText: "Send offer",
      submit: async ([p], m) => {
        chosen = m.querySelector("#es-dev").value;
        return res(lib.phoneEnroll(chosen, p));
      },
    });
    if (!ok) return;
    toast("Offer sent. Accept it on the phone.");
    const t0 = Date.now();
    const iv = setInterval(async () => {
      const s = await lib.lockStatus().catch(() => null);
      if (!s) return;
      if (!s.enrolling && s.phoneDeviceId === chosen) {
        clearInterval(iv);
        toast("Phone key added");
        refreshEcoSecurity();
      } else if (!s.enrolling || Date.now() - t0 > 125000) {
        clearInterval(iv);
        toast("The phone didn't accept in time");
        refreshEcoSecurity();
      }
    }, 1500);
  }

  q("eco-sec-rows").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b || b.disabled) return;
    const { act, m } = b.dataset;
    const enabled = !!q("eco-sec-rows").dataset.enabled;
    if (act === "set") setMethod(m, enabled);
    else if (act === "change") changeMethod(m);
    else if (act === "remove") removeMethod(m);
    else if (act === "phone") addPhone();
  });
  q("eco-sec-auto").addEventListener("change", async (e) => {
    const r = await lib.lockAuto(Number(e.target.value));
    if (r && r.error) toast(r.error);
    refreshEcoSecurity();
  });
}

function bindEco() {
  const pane = _panes.eco;
  if (!pane || ecoState.bound) return;
  ecoState.bound = true;
  const text = pane.querySelector("#eco-text");
  const post = pane.querySelector("#eco-post");
  const paste = pane.querySelector("#eco-paste");
  const chars = pane.querySelector("#eco-chars");
  const list = pane.querySelector("#eco-list");
  // Huge pastes never enter the <textarea> (Chromium's textarea is the slow part:
  // layout of 100k+ chars takes seconds to minutes). They are held as a string and
  // posted straight from memory, shown as a chip.
  const BIG = 20000;
  const ph0 = text.placeholder;
  const preview = (t) => {
    const lines = t
      .slice(0, 4000)
      .split(/\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((l) => (l.length > 160 ? l.slice(0, 160) + "…" : l));
    return lines.join("\n") + "\n…";
  };
  const chip = document.createElement("div");
  chip.style.cssText =
    "display:none;align-items:center;gap:10px;margin:8px 0 0;padding:8px 12px;border:2px solid rgba(var(--accent-rgb),0.45);border-radius:10px;font-size:12.5px;color:var(--text-secondary);";
  const chipTxt = document.createElement("span");
  chipTxt.style.cssText = "flex:1;";
  const chipX = document.createElement("button");
  chipX.type = "button";
  chipX.className = "ghost-btn";
  chipX.textContent = "Clear";
  chipX.style.marginTop = "0";
  chip.append(chipTxt, chipX);
  pane.querySelector(".eco-composer-bar").before(chip);
  const updateChars = () => {
    const n = text.value.length + (ecoState.big ? ecoState.big.length : 0);
    chars.textContent = n ? `${n.toLocaleString()} / 1,000,000` : "";
  };
  const setBig = (t) => {
    ecoState.big = t.length > 1000000 ? t.slice(0, 1000000) : t;
    chipTxt.textContent = `Large paste ready: ${ecoState.big.length.toLocaleString()} chars${t.length > 1000000 ? " (trimmed to limit)" : ""}. Press Post to send.`;
    chip.style.display = "flex";
    text.placeholder = preview(ecoState.big);
    text.classList.add("has-big");
    updateChars();
  };
  const clearBig = () => {
    ecoState.big = null;
    chip.style.display = "none";
    text.placeholder = ph0;
    text.classList.remove("has-big");
    updateChars();
  };
  ecoState.takeBig = (t) => {
    if (t.length <= BIG) return false;
    setBig(t);
    return true;
  };
  chipX.addEventListener("click", clearBig);
  text.addEventListener("paste", (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const plain = cd.getData("text/plain");
    const best = ecoBestPaste(plain, cd.getData("text/html"));
    if (best.length > BIG) {
      e.preventDefault();
      setBig(best);
      return;
    }
    if (best !== plain) {
      e.preventDefault();
      ecoInsert(text, best);
      updateChars();
    }
  });
  const send = async () => {
    const extra = text.value.trim() ? text.value : "";
    const v = ecoState.big
      ? ecoState.big + (extra ? "\n" + extra : "")
      : text.value;
    if (!v.trim()) return;
    post.disabled = true;
    try {
      await window.lanbeam.eco.add(v);
      text.value = "";
      clearBig();
      text.focus();
    } catch {
      toast("Couldn't post");
    } finally {
      post.disabled = false;
    }
  };
  post.addEventListener("click", send);
  text.addEventListener("input", updateChars);
  text.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      send();
    }
  });
  paste.addEventListener("click", async () => {
    try {
      const rc = await window.lanbeam.eco.readClipboardRich();
      const t = ecoBestPaste(rc.text, rc.html);
      if (!t) {
        toast("Clipboard is empty");
        return;
      }
      if (ecoState.takeBig(t)) return;
      text.setRangeText(t, text.selectionStart, text.selectionEnd, "end");
      updateChars();
      text.focus();
    } catch {
      toast("Couldn't read clipboard");
    }
  });
  list.addEventListener("click", async (e) => {
    const card = e.target.closest(".eco-card");
    if (!card) return;
    const id = card.dataset.id;
    const c = ecoState.cards.find((x) => x.id === id);
    if (!c) return;
    const btn = e.target.closest("[data-act]");
    if (!btn) {
      if (ecoState.editing === id || e.target.closest(".eco-edit")) return;
      if (String(window.getSelection() || "")) return;
      const open = !card.classList.contains("open");
      card.classList.toggle("open", open);
      if (ecoState.editing !== id) ecoSetSnippet(card, c.text, open);
      open ? ecoState.open.add(id) : ecoState.open.delete(id);
      return;
    }
    const act = btn.dataset.act;
    try {
      if (act === "copy") {
        await window.lanbeam.eco.copy(c.text);
        toast("Copied");
      } else if (act === "pin") {
        await window.lanbeam.eco.update(id, { pinned: !c.pinned });
      } else if (act === "edit") {
        if (c.text.length > 100000)
          toast("Too large to edit here. Copy it, delete, and repost.");
        else ecoStartEdit(card, c);
      } else if (act === "del") {
        if (!btn.classList.contains("armed")) {
          btn.classList.add("armed");
          btn.setAttribute("data-tip", "Click again to move to Trash");
          setTimeout(() => {
            btn.classList.remove("armed");
            btn.setAttribute("data-tip", "Delete");
          }, 2500);
        } else {
          await window.lanbeam.eco.remove(id);
          toast("Moved to Trash");
        }
      }
    } catch {
      toast("Action failed");
    }
  });
  pane.addEventListener("contextmenu", (e) => {
    const ta = e.target.closest(".eco-textarea");
    if (ta) showEcoInputMenu(e, ta);
  });
  pane.querySelector("#eco-trash-btn").addEventListener("click", openEcoTrash);
  pane
    .querySelector("#eco-backup-btn")
    .addEventListener("click", openEcoBackup);
  const lockPass = pane.querySelector("#eco-lock-pass"),
    lockErr = pane.querySelector("#eco-lock-err");
  const unlock = async () => {
    const r = await window.lanbeam.eco.unlock(lockPass.value);
    if (r && r.error) {
      lockErr.textContent = r.error;
      lockPass.select();
      return;
    }
    lockPass.value = "";
    lockErr.textContent = "";
    window.lanbeam.eco
      .get()
      .then(applyEco)
      .catch(() => {});
    refreshEcoSecurity();
  };
  pane.querySelector("#eco-lock-go").addEventListener("click", unlock);
  lockPass.addEventListener("keydown", (e) => {
    if (e.key === "Enter") unlock();
  });
  pane
    .querySelector("#eco-lock-btn")
    .addEventListener("click", () => window.lanbeam.eco.lock());
  pane.querySelector("#eco-lock-phone").addEventListener("click", async () => {
    const r = await window.lanbeam.eco.phoneRequest();
    lockErr.textContent =
      r && r.error
        ? r.error
        : "Request sent. Tap Approve on your phone (https link).";
  });
  window.lanbeam.eco.onChanged(applyEco);
  window.lanbeam.eco
    .get()
    .then(applyEco)
    .catch(() => {});
  refreshEcoSecurity();
}

function refreshEco() {
  window.lanbeam.eco
    .get()
    .then(applyEco)
    .catch(() => {});
  refreshEcoSecurity();
  const t =
    _panes.eco &&
    _panes.eco.querySelector(ecoState.locked ? "#eco-lock-pass" : "#eco-text");
  if (t) requestAnimationFrame(() => t.focus());
}

// ── Horizontal scroll (wheel + mouse drag) for hidden-scrollbar bars ──────
(function () {
  const SEL =
    ".explorer-quick-bar, .explorer-split-quick-bar, .explorer-breadcrumbs, .explorer-pane-path-bar, .cloud-breadcrumbs";
  document.addEventListener(
    "wheel",
    (e) => {
      const el = e.target.closest?.(SEL);
      if (!el || el.scrollWidth <= el.clientWidth) return;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      el.scrollLeft += d;
      e.preventDefault();
    },
    { passive: false },
  );

  let drag = null;
  let moved = false;
  document.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    const el = e.target.closest?.(SEL);
    if (!el || el.scrollWidth <= el.clientWidth) return;
    drag = { el, x: e.clientX, left: el.scrollLeft };
    moved = false;
  });
  document.addEventListener("mousemove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 4) moved = true;
    if (moved) drag.el.scrollLeft = drag.left - dx;
  });
  document.addEventListener("mouseup", () => {
    drag = null;
  });
  document.addEventListener(
    "click",
    (e) => {
      if (moved) {
        e.stopPropagation();
        e.preventDefault();
        moved = false;
      }
    },
    true,
  );
})();

// ── LBDrag: app-style drag ghost (replaces native browser drag image) ──
const NIL_IMG = new Image();
NIL_IMG.src =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const LBDrag = (() => {
  let g = null,
    raf = 0,
    tx = 0,
    ty = 0,
    x = 0,
    y = 0,
    rot = 0,
    lastX = 0;
  let origin = null,
    dropRect = null,
    dropped = false,
    rows = [];
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ICON_F =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/></svg>';
  const ICON_D =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>';
  const onOver = (e) => {
    tx = e.clientX;
    ty = e.clientY;
  };
  const tick = () => {
    if (!g) return;
    x += (tx - x) * 0.38;
    y += (ty - y) * 0.38;
    const vx = tx - lastX;
    lastX = tx;
    rot += (Math.max(-9, Math.min(9, vx * 0.45)) - rot) * 0.2;
    g.style.transform = `translate3d(${x + 16}px,${y + 16}px,0) rotate(${rot}deg)`;
    raf = requestAnimationFrame(tick);
  };
  function start(e, items, row) {
    end(true);
    e.dataTransfer?.setDragImage(NIL_IMG, 0, 0);
    const first = items[0];
    const n = items.length;
    g = document.createElement("div");
    g.className = "lbg";
    g.innerHTML = `<div class="lbg-card">${n > 2 ? '<i class="lbg-layer l2"></i>' : ""}${n > 1 ? '<i class="lbg-layer l1"></i>' : ""}<div class="lbg-main"><span class="lbg-ic">${first.isDirectory ? ICON_F : ICON_D}</span><span class="lbg-name">${n > 1 ? n + " items" : escapeHtml(first.name)}</span></div>${n > 1 ? `<b class="lbg-count">${n}</b>` : ""}</div><div class="lbg-hint" data-s="none"></div>`;
    document.body.appendChild(g);
    tx = x = e.clientX;
    ty = y = e.clientY;
    lastX = tx;
    rot = 0;
    const r = row?.getBoundingClientRect();
    origin = r ? { x: r.left + 20, y: r.top + r.height / 2 } : null;
    dropped = false;
    dropRect = null;
    rows = row
      ? [...row.parentElement.querySelectorAll(".explorer-row")].filter((r2) =>
          items.some((it) => it.path === r2.getAttribute("data-item-path")),
        )
      : [];
    rows.forEach((r2) => r2.classList.add("drag-source"));
    document.documentElement.classList.add("lb-dragging");
    document.addEventListener("dragover", onOver, true);
    document.addEventListener("mousemove", onOver, true);
    document.addEventListener("dragend", onEnd, true);
    raf = requestAnimationFrame(tick);
  }
  function hint(state, text, el) {
    if (!g) return;
    const h = g.querySelector(".lbg-hint");
    if (h.dataset.s !== state || h.textContent !== text) {
      h.dataset.s = state;
      h.textContent = text;
    }
    g.dataset.s = text ? state : "";
  }
  function drop(el) {
    if (!g) return;
    dropped = true;
    const r = el?.getBoundingClientRect?.();
    dropRect = r
      ? {
          x: r.left + Math.min(r.width / 2, 120),
          y: r.top + Math.min(r.height / 2, 24),
        }
      : null;
  }
  function onEnd() {
    end(false);
  }
  function end(immediate) {
    document.removeEventListener("dragover", onOver, true);
    document.removeEventListener("mousemove", onOver, true);
    document.removeEventListener("dragend", onEnd, true);
    document.documentElement.classList.remove("lb-dragging");
    rows.forEach((r2) => r2.classList.remove("drag-source"));
    rows = [];
    cancelAnimationFrame(raf);
    const el = g;
    g = null;
    if (!el) return;
    if (immediate || reduce()) return el.remove();
    const to = dropped ? dropRect : origin;
    el.classList.add(dropped ? "lbg-drop" : "lbg-cancel");
    if (to)
      el.style.transform = `translate3d(${to.x}px,${to.y}px,0) scale(${dropped ? 0.4 : 0.9})`;
    setTimeout(() => el.remove(), 320);
  }
  return { start, hint, drop, end };
})();

// ── Pointer-based split drag (no native HTML5 DnD => no OS drag cursor/square) ──
function beginSplitPointerDrag(e0, side, item, row) {
  const sx = e0.clientX,
    sy = e0.clientY;
  const paneState =
    side === "left" ? explorerState.splitLeft : explorerState.splitRight;
  let active = false,
    dragItems = [],
    tgt = null;
  let prefetch = null,
    prefetchPath = null,
    waiting = false,
    handedOff = false,
    warnedBig = false,
    mouseDown = true;
  const clearMarks = () =>
    document
      .querySelectorAll(
        ".explorer-row.drop-target, .path-crumb.drop-target, .explorer-pane.drag-over",
      )
      .forEach((n) => n.classList.remove("drop-target", "drag-over"));
  const resolve = (x, y) => {
    const el = document.elementFromPoint(x, y);
    const paneEl = el?.closest('[id^="explorer-pane-"]');
    if (!paneEl) return null;
    const pSide = paneEl.id.endsWith("left") ? "left" : "right";
    const same = pSide === side;
    const pState =
      pSide === "left" ? explorerState.splitLeft : explorerState.splitRight;
    const crumb = el.closest(".path-crumb[data-drop-path]");
    if (crumb && same)
      return {
        kind: "crumb",
        el: crumb,
        pSide,
        same,
        dest: crumb.dataset.dropPath,
        name: crumb.textContent,
      };
    const r = el.closest(".explorer-row");
    if (r) {
      const it = pState.items.find(
        (i) => i.path === r.getAttribute("data-item-path"),
      );
      if (
        it &&
        it.isDirectory &&
        !(same && dragItems.some((d) => d.path === it.path))
      )
        return {
          kind: "folder",
          el: r,
          pSide,
          same,
          dest: it.path,
          name: it.name,
        };
    }
    if (!same)
      return {
        kind: "pane",
        el: paneEl,
        pSide,
        same,
        dest: null,
        name: "this folder",
      };
    return { kind: "none", el: paneEl, pSide, same };
  };
  const onMove = (m) => {
    if (!active) {
      if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
      active = true;
      dragItems = paneState.selectedPaths.has(item.path)
        ? paneState.items.filter((it) => paneState.selectedPaths.has(it.path))
        : [item];
      document._splitDrag = {
        side,
        deviceId: paneState.deviceId,
        paths: dragItems.map((d) => d.path),
      };
      window.getSelection()?.removeAllRanges();
      LBDrag.start(m, dragItems, row);
    }
    m.preventDefault();
    const out =
      m.clientX <= 1 ||
      m.clientY <= 1 ||
      m.clientX >= innerWidth - 1 ||
      m.clientY >= innerHeight - 1;
    const near =
      m.clientX <= 60 ||
      m.clientY <= 60 ||
      m.clientX >= innerWidth - 60 ||
      m.clientY >= innerHeight - 60;
    const isFtpSrc = String(paneState.deviceId || "").startsWith("ftp");
    const fileItems = dragItems.filter((d) => !d.isDirectory);
    const handoff = (paths) => {
      if (handedOff) return;
      handedOff = true;
      window.removeEventListener("mousemove", onMove, true);
      window.removeEventListener("mouseup", onUp, true);
      clearMarks();
      document._splitDrag = null;
      LBDrag.end(true);
      const swallow = (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, true);
      setTimeout(() => window.removeEventListener("click", swallow, true), 300);
      window.lanbeam?.app?.startDrag(paths.length === 1 ? paths[0] : paths);
    };
    if (!isFtpSrc) {
      if (out && fileItems.length) return handoff(fileItems.map((d) => d.path));
    } else if (dragItems.length === 1 && fileItems.length === 1) {
      const f = fileItems[0];
      if (
        near &&
        !prefetch &&
        (f.size || 0) <= 1024 * 1024 * 1024 &&
        window.lanbeam?.app?.prefetchDrag
      ) {
        prefetch = window.lanbeam.app.prefetchDrag(f.path).then((p) => {
          prefetchPath = p;
          return p;
        });
      }
      if (near && (f.size || 0) > 1024 * 1024 * 1024 && !warnedBig) {
        warnedBig = true;
        toast("Too large to drag out — use Transfer");
      }
      if (out && prefetch) {
        if (prefetchPath) return handoff([prefetchPath]);
        if (!waiting) {
          waiting = true;
          prefetch.then((p) => {
            if (waiting && mouseDown && !handedOff) {
              if (p) handoff([p]);
              else {
                toast("Couldn't prepare file for drag");
                LBDrag.end(false);
              }
            }
          });
        }
        LBDrag.hint("copy", "Preparing file…");
        return;
      }
      if (!out) waiting = false;
    }
    clearMarks();
    tgt = resolve(m.clientX, m.clientY);
    if (!tgt || tgt.kind === "none") {
      LBDrag.hint("none", tgt ? "Drop on a folder" : "");
      return;
    }
    if (tgt.kind === "pane") tgt.el.classList.add("drag-over");
    else tgt.el.classList.add("drop-target");
    LBDrag.hint(
      tgt.same ? "move" : "copy",
      (tgt.same ? "Move to " : "Copy to ") + tgt.name,
    );
  };
  const onUp = async () => {
    mouseDown = false;
    window.removeEventListener("mousemove", onMove, true);
    window.removeEventListener("mouseup", onUp, true);
    if (!active) return;
    if (waiting) {
      waiting = false;
      clearMarks();
      document._splitDrag = null;
      return LBDrag.end(false);
    }
    const swallow = (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener("click", swallow, true);
    setTimeout(() => window.removeEventListener("click", swallow, true), 0);
    const t = tgt;
    clearMarks();
    document._splitDrag = null;
    if (!t || t.kind === "none") return LBDrag.end(false);
    LBDrag.drop(t.el);
    LBDrag.end(false);
    const tState =
      t.pSide === "left" ? explorerState.splitLeft : explorerState.splitRight;
    try {
      if (t.same) {
        const res = await window.lanbeam.explorer.moveItems({
          sourcePaths: dragItems.map((d) => d.path),
          destDir: t.dest,
        });
        toast(res?.ok ? "Moved" : res?.error || "Move failed");
        paneState.selectedPaths.clear();
        updateSplitSelectionUI(side);
        await loadSplitPaneDirectory(
          side,
          paneState.deviceId,
          paneState.currentPath,
        );
        if (typeof updatePcStoragePill === "function") updatePcStoragePill();
      } else {
        const targetDir =
          t.dest ||
          tState.currentPath ||
          (tState.deviceId?.startsWith("ftp-") ? "/" : "C:\\");
        await runSplitTransferBatch(
          dragItems,
          paneState.deviceId,
          tState.deviceId,
          targetDir,
          t.pSide,
        );
      }
    } catch (err) {
      toast(err.message || "Drop failed");
    }
  };
  window.addEventListener("mousemove", onMove, true);
  window.addEventListener("mouseup", onUp, true);
}

// ── Single-pane phone (FTP) file -> drag out to other apps ──
function beginFtpOutDrag(e0, item, row) {
  const sx = e0.clientX,
    sy = e0.clientY;
  let active = false,
    prefetch = null,
    prefetchPath = null,
    waiting = false,
    done = false,
    mouseDown = true,
    warned = false;
  const cleanup = () => {
    done = true;
    window.removeEventListener("mousemove", onMove, true);
    window.removeEventListener("mouseup", onUp, true);
  };
  const swallowClick = () => {
    const sw = (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener("click", sw, true);
    setTimeout(() => window.removeEventListener("click", sw, true), 300);
  };
  const handoff = (p) => {
    if (done) return;
    cleanup();
    LBDrag.end(true);
    swallowClick();
    window.lanbeam?.app?.startDrag(p);
  };
  const onMove = (m) => {
    if (!active) {
      if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return;
      active = true;
      window.getSelection()?.removeAllRanges();
      LBDrag.start(m, [item], row);
    }
    m.preventDefault();
    const near =
      m.clientX <= 60 ||
      m.clientY <= 60 ||
      m.clientX >= innerWidth - 60 ||
      m.clientY >= innerHeight - 60;
    const out =
      m.clientX <= 1 ||
      m.clientY <= 1 ||
      m.clientX >= innerWidth - 1 ||
      m.clientY >= innerHeight - 1;
    const size = item.size || 0;
    if (near && size > 1024 * 1024 * 1024) {
      if (!warned) {
        warned = true;
        toast("Too large to drag out — use Transfer");
      }
      return;
    }
    if (near && !prefetch && window.lanbeam?.app?.prefetchDrag) {
      prefetch = window.lanbeam.app.prefetchDrag(item.path).then((p) => {
        prefetchPath = p;
        return p;
      });
    }
    if (out && prefetch) {
      if (prefetchPath) return handoff(prefetchPath);
      if (!waiting) {
        waiting = true;
        prefetch.then((p) => {
          if (waiting && mouseDown && !done) {
            if (p) handoff(p);
            else {
              toast("Couldn't prepare file for drag");
              cleanup();
              LBDrag.end(false);
            }
          }
        });
      }
      LBDrag.hint("copy", "Preparing file…");
    } else if (!out) {
      waiting = false;
      LBDrag.hint("none", "");
    }
  };
  const onUp = () => {
    mouseDown = false;
    waiting = false;
    cleanup();
    if (!active) return;
    swallowClick();
    LBDrag.end(false);
  };
  window.addEventListener("mousemove", onMove, true);
  window.addEventListener("mouseup", onUp, true);
}

// Select-all header checkbox (split Explorer panes)
document.addEventListener(
  "click",
  (e) => {
    const h = e.target.closest?.(".explorer-header-check");
    if (!h) return;
    e.stopPropagation();
    const side = h.dataset.side;
    if (side === "single") {
      const sl = document.getElementById("explorer-list");
      if (!sl) return;
      const paths = [
        ...sl.querySelectorAll(".explorer-row[data-item-path]"),
      ].map((r) => r.getAttribute("data-item-path"));
      const allSel =
        paths.length > 0 &&
        paths.every((p) => explorerState.selectedPaths.has(p));
      paths.forEach((p) =>
        allSel
          ? explorerState.selectedPaths.delete(p)
          : explorerState.selectedPaths.add(p),
      );
      updateExplorerSelectionUI();
      return;
    }
    const pane = explorerState[side === "left" ? "splitLeft" : "splitRight"];
    const listEl = document.getElementById(`explorer-${side}-list`);
    if (!pane || !listEl) return;
    const rows = [...listEl.querySelectorAll(".explorer-row[data-item-path]")];
    const all =
      rows.length > 0 && rows.every((r) => r.classList.contains("selected"));
    rows.forEach((r) => {
      const p = r.getAttribute("data-item-path");
      if (all) {
        pane.selectedPaths.delete(p);
        r.classList.remove("selected");
      } else {
        pane.selectedPaths.add(p);
        r.classList.add("selected");
      }
    });
    updateSplitSelectionUI(side);
  },
  true,
);
// ── Click the path bar to type or paste a folder path ──
document.addEventListener("click", (e) => {
  const bar = e.target.closest?.(
    "#explorer-left-path-bar, #explorer-right-path-bar, #explorer-breadcrumbs",
  );
  if (!bar || bar.querySelector("input")) return;
  if (e.target.closest("button, .pl-seg:not(.pl-seg-last)")) return;

  const side = bar.id.match(/explorer-(left|right)-/)?.[1];
  const pane =
    side === "left" ? explorerState.splitLeft : explorerState.splitRight;
  const deviceId = side ? pane.deviceId : explorerState.currentDeviceId;
  if (!deviceId) return;
  const isFtp = deviceId.startsWith("ftp-");
  const current = (side ? pane.currentPath : explorerState.currentPath) || "";

  const input = document.createElement("input");
  input.value = isFtp ? current.replace(/^ftp:\/\/[^/]+/, "") || "/" : current;
  input.spellcheck = false;
  input.style.cssText =
    "width:100%;min-width:0;background:transparent;border:0;outline:0;color:var(--text-primary);font:inherit;font-size:12.5px;";
  const old = [...bar.childNodes];
  bar.replaceChildren(input);
  input.focus();
  input.select();

  // removing a focused input fires blur, which must not re-enter
  let closed = false;
  const restore = () => {
    if (closed) return;
    closed = true;
    bar.replaceChildren(...old);
  };
  input.addEventListener("blur", restore);
  input.addEventListener("keydown", (ev) => {
    ev.stopPropagation();
    if (ev.key === "Escape") return restore();
    if (ev.key !== "Enter") return;
    let p = input.value.trim().replace(/^"|"$/g, "");
    restore();
    if (!p) return;
    if (isFtp) {
      p = p
        .replace(/^ftp:\/\/[^/]+/, "")
        .replace(/\\/g, "/")
        .replace(/^\/*/, "/");
      p = `ftp://${deviceId}${p}`;
    } else if (/^[a-z]:$/i.test(p)) {
      p += "\\";
    }
    if (side) loadSplitPaneDirectory(side, deviceId, p);
    else loadExplorerDirectory(deviceId, p);
  });
});
