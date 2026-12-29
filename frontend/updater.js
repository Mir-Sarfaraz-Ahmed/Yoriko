const VERSION_MANIFEST_URL =
  'https://github.com/Mir-Sarfaraz-Ahmed/Yoriko/releases/latest/download/version.json';

const AUTO_CHECK_THROTTLE_MS = 6 * 60 * 60 * 1000; // 6 hours
const KEY_LAST_CHECK = 'yoriko_update_last_check';
const KEY_SKIPPED_BUILD = 'yoriko_update_skipped_build';

let currentVersion = '1.0.0';
let currentBuild = 0;
let toastFn = () => {};
let openModalFn = null;
let closeModalFn = null;

let latestManifest = null;
let downloadState = 'idle'; // 'idle' | 'downloading' | 'ready' | 'needs-permission' | 'error'
let pendingInstallAfterPermission = false;
let initialized = false;

const manifestResolvers = new Map();

export function isNativeUpdaterAvailable() {
  return (
    typeof window !== 'undefined' &&
    typeof window.YorikoUpdater !== 'undefined' &&
    typeof window.YorikoUpdater.fetchManifest === 'function'
  );
}

function fetchManifestNative(url) {
  return new Promise((resolve, reject) => {
    if (!isNativeUpdaterAvailable()) {
      reject(new Error('Native updater bridge unavailable'));
      return;
    }
    const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const timer = setTimeout(() => {
      manifestResolvers.delete(requestId);
      reject(new Error('Update check timed out'));
    }, 15_000);

    manifestResolvers.set(requestId, { resolve, reject, timer });
    window.YorikoUpdater.fetchManifest(url, requestId);
  });
}

function cleanNoteLine(line) {
  return String(line ?? '')
    .trim()
    .replace(/^[-*•]\s+/, '')
    .replace(/\s+by\s+@[\w-]+\s+in\s+https?:\/\/\S+$/i, '')
    .trim();
}

function parseReleaseNotes(notesRaw) {
  let lines = [];
  if (Array.isArray(notesRaw)) {
    lines = notesRaw
      .map(cleanNoteLine)
      .filter((l) => l && !/^#{1,6}\s/.test(l) && !/^\*\*Full Changelog\*\*/i.test(l));
  } else if (typeof notesRaw === 'string' && notesRaw.trim()) {
    lines = notesRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^#{1,6}\s/.test(l) && !/^\*\*Full Changelog\*\*/i.test(l))
      .map(cleanNoteLine)
      .filter(Boolean);
  }

  return lines.length ? lines.slice(0, 8) : ['Stability improvements and bug fixes.'];
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => Number(n) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function setStatusReadout(text) {
  const el = document.getElementById('pref-update-status');
  if (el) el.textContent = text;
}

function setCheckButtonBusy(busy) {
  const btn = document.getElementById('pref-check-updates-btn');
  if (!btn) return;
  btn.disabled = busy;
  btn.textContent = busy ? 'Checking…' : 'Check for Updates';
}

function syncSheetUI() {
  const modal = document.getElementById('update-modal');
  if (!modal || !latestManifest) return;

  const progressWrap = document.getElementById('update-progress-wrap');
  const permNote = document.getElementById('update-permission-note');
  const primaryBtn = document.getElementById('update-primary-btn');
  const secondaryBtn = document.getElementById('update-secondary-btn');
  const skipBtn = document.getElementById('update-skip-btn');

  if (progressWrap) {
    progressWrap.classList.toggle('hidden', downloadState !== 'downloading');
  }
  if (permNote) {
    permNote.classList.toggle('hidden', downloadState !== 'needs-permission');
  }

  if (primaryBtn) {
    primaryBtn.disabled = downloadState === 'downloading';
    if (downloadState === 'downloading') {
      primaryBtn.textContent = 'Downloading…';
    } else if (downloadState === 'ready') {
      primaryBtn.textContent = 'Install Update';
    } else if (downloadState === 'needs-permission') {
      primaryBtn.textContent = 'Allow & Install';
    } else {
      primaryBtn.textContent = 'Download & Install';
    }
  }

  if (secondaryBtn) {
    secondaryBtn.textContent = downloadState === 'downloading' ? 'Cancel' : 'Later';
  }

  if (skipBtn) {
    skipBtn.classList.toggle('hidden', downloadState === 'downloading');
  }
}

export function openUpdateSheet(manifest) {
  const modal = document.getElementById('update-modal');
  if (!modal || !manifest) return;

  latestManifest = manifest;

  const badge = document.getElementById('update-version-badge');
  const meta = document.getElementById('update-meta-text');
  const list = document.getElementById('update-notes-list');
  const bar = document.getElementById('update-progress-fill');
  const pct = document.getElementById('update-progress-pct');
  const bytesEl = document.getElementById('update-progress-bytes');

  if (badge) {
    badge.textContent = `Yoriko v${manifest.version}`;
  }
  if (meta) {
    const published = formatShortDate(manifest.publishedAt);
    meta.textContent = published
      ? `Current: v${currentVersion} · Released ${published}`
      : `Current: v${currentVersion}`;
  }
  if (list) {
    list.innerHTML = '';
    for (const item of parseReleaseNotes(manifest.notes)) {
      const li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    }
  }
  if (bar) bar.style.width = '0%';
  if (pct) pct.textContent = '0%';
  if (bytesEl) bytesEl.textContent = 'Preparing download…';

  // Detect if APK for this build is already cached
  if (isNativeUpdaterAvailable() && window.YorikoUpdater.isApkReady(Number(manifest.build))) {
    downloadState = window.YorikoUpdater.canInstallPackages() ? 'ready' : 'needs-permission';
  } else {
    downloadState = 'idle';
  }

  syncSheetUI();
  modal.setAttribute('aria-hidden', 'false');
  if (typeof openModalFn === 'function') {
    openModalFn();
  } else {
    modal.classList.remove('hidden');
  }
}

export function cancelUpdateDownloadIfActive() {
  if (downloadState === 'downloading' && isNativeUpdaterAvailable()) {
    window.YorikoUpdater.cancelDownload();
    downloadState = 'idle';
    syncSheetUI();
  }
}

export function closeUpdateSheet() {
  const modal = document.getElementById('update-modal');
  if (!modal) return;
  cancelUpdateDownloadIfActive();
  modal.setAttribute('aria-hidden', 'true');
  if (typeof closeModalFn === 'function') {
    closeModalFn();
  } else {
    modal.classList.add('hidden');
  }
}

function triggerInstallOrDownload() {
  if (!latestManifest || !isNativeUpdaterAvailable()) return;
  const targetBuild = Number(latestManifest.build);

  if (
    downloadState === 'ready' ||
    downloadState === 'needs-permission' ||
    window.YorikoUpdater.isApkReady(targetBuild)
  ) {
    if (!window.YorikoUpdater.canInstallPackages()) {
      downloadState = 'needs-permission';
      pendingInstallAfterPermission = true;
      syncSheetUI();
      window.YorikoUpdater.openInstallPermissionSettings();
      return;
    }
    const launched = window.YorikoUpdater.installDownloadedApk(targetBuild);
    if (!launched) {
      downloadState = 'needs-permission';
      syncSheetUI();
    }
    return;
  }

  if (!latestManifest.apkUrl) {
    toastFn('Release APK URL is missing.', 'error');
    return;
  }

  downloadState = 'downloading';
  syncSheetUI();
  window.YorikoUpdater.downloadApk(latestManifest.apkUrl, targetBuild);
}

export async function checkForUpdates({ manual = false } = {}) {
  if (!isNativeUpdaterAvailable()) {
    return { status: 'unsupported' };
  }

  if (!manual) {
    const lastCheck = Number(localStorage.getItem(KEY_LAST_CHECK) || 0);
    if (Date.now() - lastCheck < AUTO_CHECK_THROTTLE_MS) {
      return { status: 'throttled' };
    }
  } else {
    setCheckButtonBusy(true);
    setStatusReadout('Checking for updates…');
  }

  try {
    const raw = await fetchManifestNative(VERSION_MANIFEST_URL);
    const remote = JSON.parse(raw);
    localStorage.setItem(KEY_LAST_CHECK, String(Date.now()));

    const remoteBuild = Number(remote.build || 0);
    const localBuild = Number(currentBuild || 0);
    const isNewer =
      remoteBuild > localBuild ||
      (remoteBuild === localBuild && compareSemver(remote.version, currentVersion) > 0);

    if (isNewer) {
      latestManifest = remote;
      setStatusReadout(`Update available: v${remote.version}`);

      const skippedBuild = Number(localStorage.getItem(KEY_SKIPPED_BUILD) || 0);
      if (manual || skippedBuild !== remoteBuild) {
        openUpdateSheet(remote);
      }
      return { status: 'update-available', manifest: remote };
    }

    setStatusReadout('Up to date · Checked just now');
    if (manual) {
      toastFn(`Yoriko v${currentVersion} is up to date.`, 'success');
    }
    return { status: 'up-to-date' };
  } catch (err) {
    console.warn('[YorikoUpdater] Check failed:', err);
    if (manual) {
      setStatusReadout('Could not check for updates');
      toastFn('Could not reach GitHub Releases. Check your connection.', 'error');
    }
    return { status: 'error', error: err };
  } finally {
    if (manual) setCheckButtonBusy(false);
  }
}

export function initAppUpdater({ appVersion, appBuild, showToast, openModal, closeModal } = {}) {
  if (initialized) return;
  initialized = true;

  currentVersion = appVersion || currentVersion;
  currentBuild = Number(appBuild || 0);
  if (typeof showToast === 'function') toastFn = showToast;
  if (typeof openModal === 'function') openModalFn = openModal;
  if (typeof closeModal === 'function') closeModalFn = closeModal;

  // Populate Preferences card version info
  const prefCard = document.getElementById('pref-updates-card');
  const prefVer = document.getElementById('pref-current-version');
  if (prefVer) {
    prefVer.textContent = `v${currentVersion}`;
  }
  if (prefCard) {
    prefCard.classList.toggle('hidden', !isNativeUpdaterAvailable());
  }

  if (!isNativeUpdaterAvailable()) return;

  setStatusReadout('Installed version');

  // Native manifest callback
  window.__yorikoManifestCallback = (jsonStr) => {
    try {
      const msg = JSON.parse(jsonStr);
      const entry = manifestResolvers.get(msg.requestId);
      if (!entry) return;
      clearTimeout(entry.timer);
      manifestResolvers.delete(msg.requestId);
      if (msg.error) entry.reject(new Error(msg.error));
      else entry.resolve(msg.payload);
    } catch (e) {
      console.error('[YorikoUpdater] Callback parse error:', e);
    }
  };

  // Native download events
  window.addEventListener('yoriko:update-progress', (e) => {
    const { downloaded = 0, total = -1, percent = -1 } = e.detail || {};
    const bar = document.getElementById('update-progress-fill');
    const pct = document.getElementById('update-progress-pct');
    const bytesEl = document.getElementById('update-progress-bytes');

    if (bar && percent >= 0) bar.style.width = `${percent}%`;
    if (pct) pct.textContent = percent >= 0 ? `${percent}%` : '…';
    if (bytesEl) {
      bytesEl.textContent =
        total > 0 ? `${formatBytes(downloaded)} / ${formatBytes(total)}` : formatBytes(downloaded);
    }
  });

  window.addEventListener('yoriko:update-downloaded', (e) => {
    const targetBuild = Number((e.detail && e.detail.build) || (latestManifest && latestManifest.build) || 0);
    if (window.YorikoUpdater.canInstallPackages()) {
      downloadState = 'ready';
      syncSheetUI();
      window.YorikoUpdater.installDownloadedApk(targetBuild);
    } else {
      downloadState = 'needs-permission';
      pendingInstallAfterPermission = true;
      syncSheetUI();
    }
  });

  window.addEventListener('yoriko:update-cancelled', () => {
    downloadState = 'idle';
    syncSheetUI();
  });

  window.addEventListener('yoriko:update-error', (e) => {
    downloadState = 'idle';
    syncSheetUI();
    const message = (e.detail && e.detail.message) || 'Update download failed.';
    toastFn(message, 'error');
  });

  // Auto-resume install when returning from Android "Install unknown apps" settings
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !pendingInstallAfterPermission || !latestManifest) return;
    if (window.YorikoUpdater.canInstallPackages()) {
      pendingInstallAfterPermission = false;
      downloadState = 'ready';
      syncSheetUI();
      window.YorikoUpdater.installDownloadedApk(Number(latestManifest.build));
    }
  });

  // Wire UI buttons
  document.getElementById('pref-check-updates-btn')?.addEventListener('click', () => {
    checkForUpdates({ manual: true });
  });
  document.getElementById('update-primary-btn')?.addEventListener('click', triggerInstallOrDownload);
  document.getElementById('update-secondary-btn')?.addEventListener('click', () => {
    if (downloadState === 'downloading') {
      window.YorikoUpdater.cancelDownload();
    } else {
      closeUpdateSheet();
    }
  });
  document.getElementById('update-skip-btn')?.addEventListener('click', () => {
    if (latestManifest) {
      localStorage.setItem(KEY_SKIPPED_BUILD, String(latestManifest.build));
    }
    closeUpdateSheet();
  });
  document.getElementById('update-modal-close')?.addEventListener('click', closeUpdateSheet);

  // Silent throttled startup check (deferred so startup sync/UI stay snappy)
  setTimeout(() => {
    checkForUpdates({ manual: false });
  }, 2500);
}
