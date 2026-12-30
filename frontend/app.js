import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { App as CapApp } from '@capacitor/app';
import { isSupabaseConfigured, supabase } from './src/lib/supabase.js';
import {
  signIn,
  signUp,
  signOut,
  getSession,
  onAuthStateChange,
  signInWithGoogle,
  requestPasswordReset,
  updatePassword,
  hasEmailPasswordIdentity,
  verifyPasswordEphemeral,
  signOutNativeGoogle,
  getPendingAccountDeletion,
  requestAccountDeletion,
  cancelAccountDeletion
} from './src/lib/auth.js';
import {
  newId,
  saveLocalAndQueue,
  softDeleteAndQueue,
  persistWalletOrderDexie,
  syncAll,
  onSyncStatusChange,
  calculateWalletBalance,
  loadActiveLocalState,
  ensureDefaultCategories,
  resetLocalCache
} from './src/lib/sync.js';
import {
  buildYorikoBackup,
  downloadBackupFile,
  parseAndNormalizeBackup,
  applyBackupImport
} from './src/lib/backup.js';
import {
  PRESET_AVATARS,
  renderUserAvatar,
  cropImageFileToDataUrl
} from './src/lib/avatars.js';
import {
  isNativeAndroidRemindersSupported,
  loadReminderSettings,
  saveReminderSettings,
  getLocalDateStr,
  getReminderStatusText,
  initReminderPlatform,
  requestReminderPermission,
  syncDailyReminderSchedule,
  sendTestReminderNotification
} from './reminders.js';
import {
  initAppUpdater,
  closeUpdateSheet,
  cancelUpdateDownloadIfActive
} from './updater.js';
import {
  startTour,
  scheduleAutoTour,
  handleTourBack,
  syncMicroHint,
  configureTourActions
} from './tour.js';

export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
export const APP_BUILD = typeof __APP_BUILD__ !== 'undefined' ? Number(__APP_BUILD__) : 1;

const STORAGE_KEYS = {
  theme: 'yoriko_theme',
  accent: 'yoriko_accent',
  sidebarCollapsed: 'yoriko_sidebar_collapsed',
  avatar: 'yoriko_avatar'
};

const EXPENSE_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Shopping',
  'Bills & Utilities',
  'Entertainment',
  'Health',
  'Education',
  'Travel',
  'Other'
];

const INCOME_CATEGORIES = [
  'Salary',
  'Freelance',
  'Investment',
  'Gift',
  'Refund',
  'Other'
];

const DONUT_COLORS = ['#30d158', '#ff9f0a', '#0a84ff', '#bf5af2', '#32ade6', '#ffd60a'];

const EXTENDED_COLOR_PALETTE = [
  '#ff453a', '#ff6961', '#ff9f0a', '#fbbf24', '#30d158', '#34d399',
  '#14b8a6', '#2dd4bf', '#32ade6', '#38bdf8', '#0a84ff', '#6366f1',
  '#8b5cf6', '#bf5af2', '#ec4899', '#f472b6', '#fb7185', '#64748b'
];

const CATEGORY_EMOJI_GROUPS = [
  { label: 'Food & Coffee', items: ['☕', '🍔', '🍕', '🛒', '🍜', '🍺', '🥗', '🥐'] },
  { label: 'Transport', items: ['🚇', '⛽', '🚕', '✈️', '🚗', '🚲', '🚌', '🚆'] },
  { label: 'Bills & Subscriptions', items: ['📱', '💡', '🌐', '🎬', '🎵', '☁️', '🏠', '⚡'] },
  { label: 'Shopping & Health', items: ['🛍️', '👕', '💊', '🏋️', '📚', '🎁', '🐾', '💇'] },
  { label: 'Income & Savings', items: ['💰', '💵', '🏦', '📈', '💼', '🏆', '💎', '🪙'] }
];

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function readArrayJson(key) {
  const parsed = readJson(key, []);
  return Array.isArray(parsed) ? parsed : [];
}

function readObjectJson(key) {
  const parsed = readJson(key, null);
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode errors without crashing UI
  }
}

const state = {
  session: null,
  user: null,
  profile: null,
  accounts: [],
  transactions: [],
  categories: [],
  debts: [],
  pendingTxIds: new Set(),
  pendingCount: 0,
  syncStatus: navigator.onLine ? 'synced' : 'offline',
  syncError: null,
  debtFilter: 'all',
  activeView: 'overview',
  selectedAccountId: 'all',
  historyWalletIds: [],
  visibleTxLimit: 15,
  pendingExportFormat: null,
  pendingBackupImport: null,
  isImportingBackup: false,
  isExportingBackup: false,
  authMode: 'login',
  isSyncing: false,
  pendingResync: false,
  isSavingWallet: false,
  isDeletingWallet: false,
  pendingDeleteWalletId: null,
  isSavingCategory: false,
  pendingDeleteCategoryId: null,
  isSavingTransaction: false,
  isDeletingTransaction: false,
  pendingDeleteTx: null,
  isSavingDebt: false,
  isSettlingDebt: false,
  isDeletingDebt: false,
  pendingSettleDebtId: null,
  pendingDeleteDebtId: null,
  colorPickerTarget: null,
  isSavingProfile: false,
  isAuthenticating: false,
  isOffline: !navigator.onLine,
  theme: localStorage.getItem(STORAGE_KEYS.theme) || 'dark',
  accent: normalizeThemeAccent(localStorage.getItem(STORAGE_KEYS.accent)),
  avatar: localStorage.getItem(STORAGE_KEYS.avatar) || '',
  pendingAvatar: '',
  sidebarCollapsed: localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === '1',
  keypadValue: '',
  debtKeypadValue: '',
  walletKeypadField: null,
  walletInitialRaw: '0',
  walletThresholdRaw: '',
  colorHsv: { h: 142, s: 0.77, v: 0.82 },
  calendarYear: new Date().getFullYear(),
  calendarMonth: new Date().getMonth(),
  debtCalYear: new Date().getFullYear(),
  debtCalMonth: new Date().getMonth(),
  lastFocusedEl: null,
  lastUsedWalletId: null
};

function $(id) {
  return document.getElementById(id);
}

function setButtonBusy(btn, busy, busyHtml, idleHtml) {
  if (!btn) return;
  btn.disabled = busy;
  if (busy) {
    btn.setAttribute('aria-busy', 'true');
    if (busyHtml !== undefined) btn.innerHTML = busyHtml;
  } else {
    btn.removeAttribute('aria-busy');
    if (idleHtml !== undefined) btn.innerHTML = idleHtml;
  }
}

function triggerHaptic(ms = 8) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore on unsupported browsers
    }
  }
}

function sanitizeColor(color, fallback = '#30d158') {
  if (typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/.test(trimmed)) return trimmed;
  return fallback;
}

function animateValue(el, start, end, duration = 320, formatter = formatCurrency) {
  if (!el) return;
  if (el._rafId) {
    cancelAnimationFrame(el._rafId);
  }
  const from = Number.isFinite(start) ? start : 0;
  const to = Number.isFinite(end) ? end : 0;
  el._lastNumericValue = to;

  if (Math.abs(to - from) < 0.005 || duration <= 0) {
    el.textContent = formatter(to);
    return;
  }

  const startTime = performance.now();
  function step(now) {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = from + (to - from) * eased;
    el.textContent = formatter(current);
    if (progress < 1) {
      el._rafId = requestAnimationFrame(step);
    } else {
      el.textContent = formatter(to);
      el._rafId = null;
    }
  }
  el._rafId = requestAnimationFrame(step);
}

function getOpenModalBackdrop() {
  const ids = ['update-modal', 'backup-modal', 'settle-debt-modal', 'debt-modal', 'delete-tx-modal', 'export-confirm-modal', 'delete-wallet-modal', 'modalBackdrop', 'wallet-modal', 'category-modal', 'profile-modal'];
  for (const id of ids) {
    const el = $(id);
    if (el && !el.classList.contains('hidden')) return el;
  }
  return null;
}

function updateBodyScrollLock() {
  const modalOpen = Boolean(getOpenModalBackdrop());
  const mobileDrawerOpen = window.innerWidth <= 767 && Boolean($('sidebar')?.classList.contains('open'));
  document.body.classList.toggle('scroll-locked', modalOpen || mobileDrawerOpen);
}

function updateSheetBackdropState() {
  const shell = $('app-shell');
  if (!shell) return;
  shell.classList.toggle('sheet-open', Boolean(getOpenModalBackdrop()));
  updateBodyScrollLock();
}

function openModalElement(backdropId, focusTargetId) {
  const backdrop = $(backdropId);
  if (!backdrop) return;
  if (!getOpenModalBackdrop()) {
    state.savedScrollY = window.scrollY || window.pageYOffset || 0;
    const mainEl = document.querySelector('.main-content');
    state.savedMainScrollTop = mainEl ? mainEl.scrollTop : 0;
  }
  state.lastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  backdrop.classList.remove('hidden');
  updateSheetBackdropState();
  if (!isNativePlatform()) {
    try {
      window.history.pushState({ yorikoOverlay: backdropId }, '');
    } catch {
      // ignore history errors
    }
  }
  const isTouchDevice = window.matchMedia?.('(pointer: coarse)').matches;
  if (!isTouchDevice && backdropId !== 'wallet-modal') {
    requestAnimationFrame(() => {
      const target = focusTargetId ? $(focusTargetId) : backdrop.querySelector('button, input, select');
      target?.focus({ preventScroll: true });
    });
  }
}

function closeModalElement(backdropId) {
  const backdrop = $(backdropId);
  if (!backdrop || backdrop.classList.contains('hidden')) return;
  if (backdropId === 'wallet-modal') {
    clearWalletModalKeyboardLift();
  }
  const active = document.activeElement;
  if (active instanceof HTMLElement && backdrop.contains(active)) {
    active.blur();
  }
  backdrop.classList.add('hidden');
  updateSheetBackdropState();
  if (backdropId === 'wallet-modal') {
    syncMobileDockFromScroll();
  }
  const savedY = typeof state.savedScrollY === 'number' ? state.savedScrollY : null;
  const savedMainTop = typeof state.savedMainScrollTop === 'number' ? state.savedMainScrollTop : null;
  if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
    try {
      state.lastFocusedEl.focus({ preventScroll: true });
    } catch {
      // ignore if element detached
    }
  }
  state.lastFocusedEl = null;
  if (!getOpenModalBackdrop() && savedY !== null) {
    requestAnimationFrame(() => {
      window.scrollTo({ top: savedY, behavior: 'auto' });
      const mainEl = document.querySelector('.main-content');
      if (mainEl && savedMainTop !== null) mainEl.scrollTop = savedMainTop;
    });
  }
}

function triggerViewFade(el) {
  if (!el) return;
  el.classList.remove('view-fade-in');
  void el.offsetWidth;
  el.classList.add('view-fade-in');
}

function generateClientTxnId() {
  return newId();
}

function formatCurrency(amount) {
  const num = Number(amount) || 0;
  return '₹' + new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(num);
}

function formatCompactCurrency(amount) {
  const num = Number(amount) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) {
    return `${sign}₹${(abs / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  }
  if (abs >= 100000) {
    return `${sign}₹${(abs / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  }
  if (abs >= 1000) {
    return `${sign}₹${(abs / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${sign}₹${Math.round(abs)}`;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getInitials(name) {
  if (!name) return 'U';
  const trimmed = name.trim();
  return trimmed ? trimmed[0].toUpperCase() : 'U';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(message, type = 'success') {
  const toast = $('toast');
  if (!toast) return;
  const isError = type === 'error';
  const icon = toast.querySelector('span');
  if (icon) icon.textContent = isError ? '!' : '✓';
  toast.classList.toggle('is-error', isError);
  toast.setAttribute('role', isError ? 'alert' : 'status');
  toast.querySelector('p').textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add('hidden'), isError ? 4000 : 3000);
}

// Theme & Accent Engine (4 Curated Themes: crimson default, emerald, sky, mono)
function normalizeThemeAccent(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'crimson' || val === 'pink' || val === 'rose' || val === 'red') return 'crimson';
  if (val === 'emerald' || val === 'green' || val === 'matcha') return 'emerald';
  if (val === 'sky' || val === 'cyan' || val === 'blue' || val === 'kyoto') return 'sky';
  if (val === 'mono' || val === 'obsidian' || val === 'slate' || val === 'neutral') return 'mono';
  return 'crimson';
}

function getActiveChartPalette() {
  const cs = getComputedStyle(document.documentElement);
  const read = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
  return {
    inflow: read('--chart-inflow', '#22C55E'),
    outflow: read('--chart-outflow', '#D92B2B'),
    slices: [
      read('--chart-slice-1', '#D92B2B'),
      read('--chart-slice-2', '#F97316'),
      read('--chart-slice-3', '#EAB308'),
      read('--chart-slice-4', '#10B981'),
      read('--chart-slice-5', '#FB7185'),
      read('--chart-slice-6', '#64748B')
    ]
  };
}

function syncThemeCardSelection(accent) {
  document.querySelectorAll('#profile-theme-grid .theme-card').forEach((btn) => {
    const isActive = btn.dataset.themeChoice === accent;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  });
}

function syncNativeSystemUI(isDark) {
  try {
    const h = window.YorikoSystemUI?.getStatusBarHeightDp?.();
    if (h > 0) {
      document.documentElement.style.setProperty('--native-top-inset', `${h}px`);
    }
    window.YorikoSystemUI?.setDarkMode?.(Boolean(isDark));
  } catch {
    // ignore outside native bridge
  }
}

function applyThemeAndAccent(themeMode, accentColor) {
  const theme = (themeMode || 'dark').toLowerCase() === 'light' ? 'light' : 'dark';
  const accent = normalizeThemeAccent(accentColor);

  state.theme = theme;
  state.accent = accent;

  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.accent = accent;
  localStorage.setItem(STORAGE_KEYS.theme, theme);
  localStorage.setItem(STORAGE_KEYS.accent, accent);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', theme === 'light' ? '#F5F5F7' : '#0A0A0C');
  }

  const isLight = theme === 'light';
  const modeSwitch = $('sidebar-mode-switch');
  if (modeSwitch) modeSwitch.dataset.mode = theme;
  $('mode-btn-light')?.classList.toggle('active', isLight);
  $('mode-btn-dark')?.classList.toggle('active', !isLight);
  $('mode-btn-light')?.setAttribute('aria-pressed', String(isLight));
  $('mode-btn-dark')?.setAttribute('aria-pressed', String(!isLight));

  const prefModeSwitch = $('pref-mode-switch');
  if (prefModeSwitch) prefModeSwitch.dataset.mode = theme;
  $('pref-mode-light')?.classList.toggle('active', isLight);
  $('pref-mode-dark')?.classList.toggle('active', !isLight);
  $('pref-mode-light')?.setAttribute('aria-pressed', String(isLight));
  $('pref-mode-dark')?.setAttribute('aria-pressed', String(!isLight));

  const toggleLabel = isLight ? 'Switch to dark mode' : 'Switch to light mode';
  ['landing-theme-toggle', 'auth-theme-toggle'].forEach((id) => {
    const btn = $(id);
    if (!btn) return;
    btn.setAttribute('aria-label', toggleLabel);
    btn.setAttribute('title', toggleLabel);
    btn.setAttribute('aria-pressed', String(isLight));
  });

  syncThemeCardSelection(accent);
  syncNativeSystemUI(theme !== 'light');
  void resyncReminders();

  // Immediately re-render Cash Flow & Donut charts so theme/mode changes update live
  const appShell = $('app-shell');
  if (appShell && !appShell.classList.contains('hidden')) {
    const scoped = getScopedTransactions(getEffectiveTransactions());
    renderBarChart(scoped);
    renderDonutChart(scoped);
  }
}

async function persistThemePreference(themeMode, accentColor) {
  triggerHaptic(8);
  const root = document.documentElement;
  root.classList.add('theme-transitioning');
  clearTimeout(persistThemePreference._timer);
  applyThemeAndAccent(themeMode, accentColor);
  persistThemePreference._timer = setTimeout(() => {
    root.classList.remove('theme-transitioning');
  }, 240);
}

// Local Dexie State Helpers & Auth Lifecycle
function getCurrentUserId() {
  return state.session?.user?.id || state.user?.id || null;
}

function getIsoDatePart(isoValue) {
  if (!isoValue) return getLocalIsoDate(0);
  const str = String(isoValue);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return str.slice(0, 10);
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toOccurredAtIso(dateStr) {
  if (!dateStr) return new Date().toISOString();
  if (String(dateStr).includes('T')) return dateStr;
  const now = new Date();
  const [y, m, d] = dateStr.split('-').map(Number);
  const local = new Date(y, (m || 1) - 1, d || 1, now.getHours(), now.getMinutes(), now.getSeconds());
  return Number.isNaN(local.getTime()) ? new Date().toISOString() : local.toISOString();
}

function getGoogleIdentityData(user) {
  if (!user || !Array.isArray(user.identities)) return null;
  const googleId = user.identities.find((i) => i && i.provider === 'google');
  return googleId?.identity_data || null;
}

function cleanProfileString(val) {
  if (typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return '';
  return trimmed;
}

function getGoogleProfileName(user, nativeProfile = null) {
  const meta = user?.user_metadata || {};
  const idData = getGoogleIdentityData(user) || {};
  return (
    cleanProfileString(meta.full_name) ||
    cleanProfileString(meta.name) ||
    cleanProfileString(idData.full_name) ||
    cleanProfileString(idData.name) ||
    cleanProfileString(nativeProfile?.name) ||
    ''
  );
}

function getGoogleProfileAvatar(user, nativeProfile = null) {
  const meta = user?.user_metadata || {};
  const idData = getGoogleIdentityData(user) || {};
  return (
    cleanProfileString(meta.avatar_url) ||
    cleanProfileString(meta.picture) ||
    cleanProfileString(idData.avatar_url) ||
    cleanProfileString(idData.picture) ||
    cleanProfileString(nativeProfile?.imageUrl) ||
    ''
  );
}

function getDisplayName() {
  const user = state.session?.user || null;
  const emailPrefix = user?.email ? user.email.split('@')[0] : '';
  const googleName = getGoogleProfileName(user, state.googleProfile);
  const savedDisplayName = cleanProfileString(state.profile?.display_name);

  // If saved display_name is non-empty and not just the default email prefix when a real Google name exists, keep it
  if (
    savedDisplayName &&
    (!googleName || savedDisplayName.toLowerCase() !== emailPrefix.toLowerCase())
  ) {
    return savedDisplayName;
  }

  return (
    cleanProfileString(state.profile?.full_name) ||
    googleName ||
    savedDisplayName ||
    emailPrefix ||
    'Yoriko User'
  );
}

async function refreshFromDexie() {
  const userId = getCurrentUserId();
  if (!userId) {
    state.profile = null;
    state.accounts = [];
    state.categories = [];
    state.transactions = [];
    state.debts = [];
    state.pendingTxIds = new Set();
    state.pendingCount = 0;
    return;
  }

  const local = await loadActiveLocalState(userId);
  state.profile = local.profile;
  state.accounts = local.wallets;
  state.categories = local.categories;
  state.transactions = local.transactions;
  state.debts = local.debts;
  state.pendingTxIds = local.pendingTxIds;
  state.pendingCount = local.pendingCount;

  // Hydrate avatar from local cache first, then reconcile with profile / auth metadata
  state.avatar = cleanProfileString(state.avatar);
  const remoteAvatar =
    cleanProfileString(state.profile?.avatar_url) ||
    getGoogleProfileAvatar(state.session?.user, state.googleProfile) ||
    '';
  if (!state.avatar && remoteAvatar) {
    state.avatar = remoteAvatar;
    try {
      localStorage.setItem(STORAGE_KEYS.avatar, remoteAvatar);
    } catch {
      // Ignore storage quota errors
    }
  }
}

async function clearSession(wipeDb = true) {
  state.session = null;
  state.user = null;
  state.profile = null;
  state.accounts = [];
  state.categories = [];
  state.transactions = [];
  state.debts = [];
  state.pendingTxIds = new Set();
  state.pendingCount = 0;
  state.selectedAccountId = 'all';
  state.historyWalletIds = [];
  state.visibleTxLimit = 15;
  state.pendingExportFormat = null;
  state.lastUsedWalletId = null;
  if (wipeDb) {
    state.avatar = '';
    state.pendingAvatar = '';
    localStorage.removeItem(STORAGE_KEYS.avatar);
    await resetLocalCache().catch(() => {});
  }
  document.documentElement.classList.remove('has-session');
}

// Environment Detection & Auth / Landing Views
function isNativePlatform() {
  return Boolean(window.Capacitor?.isNativePlatform?.());
}

function shouldBypassLanding() {
  if (isNativePlatform()) return true;
  try {
    const params = new URLSearchParams(window.location.search);
    return window.location.hash === '#app' || params.get('app') === '1';
  } catch {
    return false;
  }
}

function triggerAuthCardEnter() {
  const card = $('auth-card');
  if (!card) return;
  card.classList.remove('is-entering');
  void card.offsetWidth;
  card.classList.add('is-entering');
}

function triggerAuthShake() {
  const card = $('auth-card');
  if (!card) return;
  card.classList.remove('auth-shake');
  void card.offsetWidth;
  card.classList.add('auth-shake');
}

const LATEST_APK_URL = 'https://github.com/Mir-Sarfaraz-Ahmed/Yoriko/releases/latest/download/yoriko.apk';
let fuzzyFooterInstance = null;
let fuzzyFooterLoading = false;

async function ensureFuzzyCritterFooter() {
  if (isNativePlatform() || fuzzyFooterInstance || fuzzyFooterLoading) return;
  const mount = $('fuzzy-critter-footer');
  if (!mount) return;
  fuzzyFooterLoading = true;
  try {
    const { mountFuzzyCritterFooter } = await import('./fuzzy-critter-footer.js');
    if ($('landing-view')?.classList.contains('hidden')) return;
    fuzzyFooterInstance = mountFuzzyCritterFooter(mount, {
      apkUrl: LATEST_APK_URL,
      wordmark: 'yoriko.',
      onGetStarted: () => {
        triggerHaptic(8);
        showAuthView('', 'register', true);
      },
      onSignIn: () => {
        triggerHaptic(8);
        showAuthView('', 'login', true);
      },
    });
  } catch (err) {
    console.warn('Could not load Fuzzy Critter Footer:', err);
  } finally {
    fuzzyFooterLoading = false;
  }
}

function destroyFuzzyCritterFooter() {
  if (fuzzyFooterInstance) {
    try {
      fuzzyFooterInstance.destroy();
    } catch {
      // ignore cleanup error
    }
    fuzzyFooterInstance = null;
  }
}

function showLandingView(options = {}) {
  const { fromIntro = false } = options;
  document.documentElement.classList.remove('has-session');
  $('app-shell')?.classList.add('hidden');
  $('app-shell')?.classList.remove('sheet-open');
  $('auth-view')?.classList.add('hidden');

  const landing = $('landing-view');
  if (!landing) return;
  landing.classList.remove('hidden');

  const emblem = $('landing-hero-mark');
  if (emblem) {
    // Never replay duplicate Sun-Cut when handed off from #intro-stage
    emblem.classList.remove('yoriko-suncut', 'is-playing');
    if (!fromIntro) {
      emblem.classList.add('yoriko-suncut');
      void emblem.getBoundingClientRect();
      emblem.classList.add('is-playing');
    }
  }
  if (!fromIntro) {
    triggerViewFade(landing);
  }
  void ensureFuzzyCritterFooter();
}

let bootIntroStarted = false;
let bootIntroFinished = false;

function unlockIntroScroll() {
  document.documentElement.classList.remove('intro-locking');
  document.body.classList.remove('intro-locking');
}

function isTourAutoLaunchBlocked() {
  if (!bootIntroFinished) return true;
  if ($('app-shell')?.classList.contains('hidden')) return true;
  if (state.activeView !== 'overview') return true;
  if (getOpenModalBackdrop()) return true;
  if ($('update-modal') && !$('update-modal').classList.contains('hidden')) return true;
  if (window.innerWidth <= 767 && $('sidebar')?.classList.contains('open')) return true;
  return false;
}

function maybeScheduleAutoTour() {
  if (!bootIntroFinished) return;
  if ($('app-shell')?.classList.contains('hidden')) return;
  scheduleAutoTour({ isBlocked: isTourAutoLaunchBlocked, delayMs: 1100 });
}

function dismissIntroImmediately() {
  bootIntroFinished = true;
  const stage = $('intro-stage');
  if (stage) stage.classList.add('hidden');
  unlockIntroScroll();
  maybeScheduleAutoTour();
}

function isElementVisibleInViewport(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.opacity === '0') return false;
  return (
    rect.right > 0 &&
    rect.left < window.innerWidth &&
    rect.bottom > 0 &&
    rect.top < window.innerHeight
  );
}

function resolveIntroTargetSvg(destination) {
  if (destination === 'landing') {
    const heroMark = $('landing-hero-mark');
    if (isElementVisibleInViewport(heroMark)) return heroMark;
    const navMark = $('landing-nav-mark');
    if (isElementVisibleInViewport(navMark)) return navMark;
    return null;
  }
  if (destination === 'auth') {
    const authMark = $('auth-logo-mark');
    return isElementVisibleInViewport(authMark) ? authMark : null;
  }
  if (destination === 'app') {
    const sidebarMark = $('sidebar-logo-mark');
    return isElementVisibleInViewport(sidebarMark) ? sidebarMark : null;
  }
  return null;
}

function prepareDestinationBloom(destination) {
  if (destination === 'landing') {
    const landing = $('landing-view');
    if (landing) {
      landing.classList.remove('is-intro-revealed');
      landing.classList.add('is-intro-prepared');
    }
  } else if (destination === 'auth') {
    const card = $('auth-card');
    if (card) {
      card.classList.remove('is-entering', 'is-intro-revealed');
      card.classList.add('is-intro-prepared');
    }
  }
}

function revealDestinationBloom(destination) {
  if (destination === 'landing') {
    const landing = $('landing-view');
    if (landing) {
      landing.classList.add('is-intro-revealed');
      setTimeout(() => landing.classList.remove('is-intro-prepared', 'is-intro-revealed'), 820);
    }
  } else if (destination === 'auth') {
    const card = $('auth-card');
    if (card) {
      card.classList.add('is-intro-revealed');
      setTimeout(() => card.classList.remove('is-intro-prepared', 'is-intro-revealed'), 820);
    }
  }
}

/**
 * Three-Phase FLIP Shared-Element Boot Intro:
 * Phase 1 (0 -> 850ms): Centered Sun-Cut Y mark on solid backdrop.
 * Phase 2 (850 -> 1470ms): Backdrop fades + mover glides pixel-exact into target SVG.
 * Phase 3: Same-frame handoff restoring targetSvg visibility & removing #intro-stage.
 */
function runBootIntro(destination) {
  if (bootIntroStarted || bootIntroFinished) return;
  bootIntroStarted = true;

  const stage = $('intro-stage');
  const mover = $('intro-logo-mover');
  const moverSvg = $('intro-mover-svg');
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (!stage || !mover || !moverSvg || reducedMotion) {
    dismissIntroImmediately();
    return;
  }

  document.documentElement.classList.add('intro-locking');
  document.body.classList.add('intro-locking');
  stage.classList.remove('hidden', 'is-gliding', 'is-fading-fallback');

  // Prepare staggered child elements behind the opaque backdrop (never hiding view wrapper/bg)
  prepareDestinationBloom(destination);

  // Resolve target SVG while destination view is already laid out behind backdrop
  const targetSvg = resolveIntroTargetSvg(destination);
  if (targetSvg) {
    targetSvg.style.visibility = 'hidden';
  }

  // Phase 1: Start centered Sun-Cut animation (animation-fill-mode: both keeps end state steady)
  moverSvg.classList.remove('is-playing');
  void moverSvg.getBoundingClientRect();
  moverSvg.classList.add('is-playing');

  let handedOff = false;
  const finishHandoff = () => {
    if (handedOff) return;
    handedOff = true;
    bootIntroFinished = true;
    // Restore target SVG & hide stage in the exact same frame for zero flicker
    if (targetSvg) {
      targetSvg.style.visibility = '';
    }
    stage.classList.add('hidden');
    stage.classList.remove('is-gliding', 'is-fading-fallback');
    mover.style.transform = '';
    unlockIntroScroll();
    maybeScheduleAutoTour();
  };

  // Phase 2: Backdrop Fade + FLIP Logo Glide (at 850ms)
  setTimeout(() => {
    const liveTarget = targetSvg && isElementVisibleInViewport(targetSvg) ? targetSvg : null;
    if (!liveTarget) {
      if (targetSvg) targetSvg.style.visibility = '';
      revealDestinationBloom(destination);
      stage.classList.add('is-fading-fallback');
      setTimeout(finishHandoff, 480);
      return;
    }

    const startRect = moverSvg.getBoundingClientRect();
    const targetRect = liveTarget.getBoundingClientRect();

    const dx = (targetRect.left + targetRect.width / 2) - (startRect.left + startRect.width / 2);
    const dy = (targetRect.top + targetRect.height / 2) - (startRect.top + startRect.height / 2);
    const scale = targetRect.width / startRect.width;

    // Force layout read so initial states are committed before starting transitions
    void mover.offsetWidth;

    const onTransitionEnd = (e) => {
      if (e.target === mover && e.propertyName === 'transform') {
        mover.removeEventListener('transitionend', onTransitionEnd);
        finishHandoff();
      }
    };
    mover.addEventListener('transitionend', onTransitionEnd);

    // Phase 3 safety fallback in case transitionend doesn't fire
    setTimeout(() => {
      mover.removeEventListener('transitionend', onTransitionEnd);
      finishHandoff();
    }, 750);

    // Double rAF guarantees initial hidden child + opaque backdrop states are committed
    // before backdrop fade, logo glide, and child transitions start together
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        stage.classList.add('is-gliding');
        mover.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        revealDestinationBloom(destination);
      });
    });
  }, 850);
}

function showAuthView(errorMessage = '', mode = null, animateEnter = true) {
  destroyFuzzyCritterFooter();
  document.documentElement.classList.remove('has-session');
  $('landing-view')?.classList.add('hidden');
  const authView = $('auth-view');
  const appShell = $('app-shell');
  appShell.classList.add('hidden');
  appShell.classList.remove('sheet-open');
  authView.classList.remove('hidden');

  const backBtn = $('auth-back-landing');
  if (backBtn) backBtn.classList.toggle('hidden', isNativePlatform());

  if (mode === 'login' || mode === 'register' || mode === 'reset' || mode === 'recovery') {
    setAuthMode(mode);
  }
  if (animateEnter) {
    triggerAuthCardEnter();
  }

  const errEl = $('auth-error');
  if (errorMessage) {
    errEl.textContent = errorMessage;
    errEl.classList.remove('hidden');
  } else {
    errEl.classList.add('hidden');
  }
}

function showAppShell(options = {}) {
  const { fromIntro = false } = options;
  document.documentElement.classList.add('has-session');
  $('landing-view')?.classList.add('hidden');
  $('auth-view').classList.add('hidden');
  const appShell = $('app-shell');
  appShell.classList.remove('hidden');
  if (!fromIntro) {
    triggerViewFade(appShell);
  }
  renderAll();
}

function setAuthMode(mode) {
  triggerHaptic(8);
  state.authMode = mode;
  const isRegister = mode === 'register';
  const isReset = mode === 'reset';
  const isRecovery = mode === 'recovery';
  const isAuthTab = !isReset && !isRecovery;

  const tabsEl = $('auth-tabs');
  if (tabsEl) {
    tabsEl.classList.toggle('hidden', !isAuthTab);
    tabsEl.dataset.mode = isRegister ? 'register' : 'login';
  }

  const subtitleEl = $('auth-subtitle');
  if (subtitleEl) {
    if (isReset) subtitleEl.textContent = 'Reset your password via email.';
    else if (isRecovery) subtitleEl.textContent = 'Choose a new password for your account.';
    else subtitleEl.textContent = isRegister ? 'Start your private ledger in seconds.' : 'Welcome back to your personal ledger.';
  }

  $('auth-tab-login').classList.toggle('active', mode === 'login');
  $('auth-tab-register').classList.toggle('active', isRegister);
  $('auth-tab-login').setAttribute('aria-selected', String(mode === 'login'));
  $('auth-tab-register').setAttribute('aria-selected', String(isRegister));

  $('auth-name-group').classList.toggle('hidden', !isRegister);
  $('auth-name').required = isRegister;

  $('auth-email-group')?.classList.toggle('hidden', isRecovery);
  $('auth-email').required = !isRecovery;

  $('auth-password-group')?.classList.toggle('hidden', isReset);
  $('auth-password').required = !isReset;
  $('auth-password').setAttribute('autocomplete', isRegister || isRecovery ? 'new-password' : 'current-password');
  const pwLabel = $('auth-password-group')?.querySelector('label[for="auth-password"]');
  if (pwLabel) pwLabel.textContent = isRecovery ? 'New password' : 'Password';

  $('auth-forgot-btn')?.classList.toggle('hidden', mode !== 'login');
  $('auth-confirm-password-group')?.classList.toggle('hidden', !isRecovery);
  if ($('auth-confirm-password')) $('auth-confirm-password').required = isRecovery;

  $('auth-reset-note')?.classList.toggle('hidden', !isReset);
  $('auth-google-section')?.classList.toggle('hidden', !isAuthTab);

  const secondaryBtn = $('auth-secondary-btn');
  if (secondaryBtn) {
    secondaryBtn.classList.toggle('hidden', isAuthTab);
    secondaryBtn.textContent = isRecovery ? 'Cancel' : 'Back to sign in';
  }

  const submitLabel = isReset
    ? 'Send reset link'
    : isRecovery
      ? 'Update password'
      : isRegister
        ? 'Create account'
        : 'Sign in';
  $('auth-submit').querySelector('span').textContent = submitLabel;
  $('auth-error').classList.add('hidden');
  $('auth-success')?.classList.add('hidden');
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (state.isAuthenticating) return;
  const errEl = $('auth-error');
  const okEl = $('auth-success');
  errEl.classList.add('hidden');
  okEl?.classList.add('hidden');

  if (!isSupabaseConfigured) {
    errEl.textContent = 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.local and rebuild.';
    errEl.classList.remove('hidden');
    triggerAuthShake();
    return;
  }

  const mode = state.authMode || 'login';
  const email = $('auth-email').value.trim();
  const password = $('auth-password').value;
  const confirmPassword = $('auth-confirm-password')?.value || '';
  const fullName = $('auth-name').value.trim();

  if (mode === 'register' && !fullName) {
    errEl.textContent = 'Full name is required.';
    errEl.classList.remove('hidden');
    triggerAuthShake();
    return;
  }
  if (mode === 'reset') {
    if (!email) {
      errEl.textContent = 'Enter your email address.';
      errEl.classList.remove('hidden');
      triggerAuthShake();
      return;
    }
  } else if (mode === 'recovery') {
    if (password.length < 6) {
      errEl.textContent = 'Password must be at least 6 characters.';
      errEl.classList.remove('hidden');
      triggerAuthShake();
      return;
    }
    if (password !== confirmPassword) {
      errEl.textContent = 'Passwords do not match.';
      errEl.classList.remove('hidden');
      triggerAuthShake();
      return;
    }
  } else if (!email || password.length < 6) {
    errEl.textContent = 'Enter a valid email and a password of at least 6 characters.';
    errEl.classList.remove('hidden');
    triggerAuthShake();
    return;
  }

  const submitBtn = $('auth-submit');
  const googleBtn = $('auth-google-btn');
  const idleLabel = mode === 'reset'
    ? '<span>Send reset link</span>'
    : mode === 'recovery'
      ? '<span>Update password</span>'
      : mode === 'register'
        ? '<span>Create account</span>'
        : '<span>Sign in</span>';
  const busyText = mode === 'reset'
    ? 'Sending...'
    : mode === 'recovery'
      ? 'Updating...'
      : mode === 'register'
        ? 'Creating...'
        : 'Signing in...';
  const busyLabel = `<span class="btn-spinner" aria-hidden="true"></span> <span>${busyText}</span>`;
  state.isAuthenticating = true;
  setButtonBusy(submitBtn, true, busyLabel);
  if (googleBtn) googleBtn.disabled = true;

  try {
    if (mode === 'reset') {
      await requestPasswordReset(email);
      if (okEl) {
        okEl.textContent = 'Reset link sent! Check your inbox (and Spam folder).';
        okEl.classList.remove('hidden');
      }
      return;
    }

    if (mode === 'recovery') {
      await updatePassword(password);
      window.history.replaceState({}, document.title, window.location.pathname);
      state.isRecoveryPending = false;
      if (okEl) {
        okEl.textContent = 'Password updated! Signing you in...';
        okEl.classList.remove('hidden');
      }
      const session = await getSession();
      if (session?.user) {
        state.session = session;
        state.user = session.user;
        $('auth-form').reset();
        await bootstrapSignedInSession();
      } else {
        $('auth-form').reset();
        setAuthMode('login');
      }
      return;
    }

    if (mode === 'register') {
      const data = await signUp(email, password, fullName);
      if (!data?.session) {
        $('auth-form').reset();
        setAuthMode('login');
        errEl.textContent = 'Account created! Please check your email to confirm, then sign in.';
        errEl.classList.remove('hidden');
        return;
      }
      state.session = data.session;
      state.user = data.session.user;
    } else {
      const data = await signIn(email, password);
      state.session = data.session;
      state.user = data.session?.user || null;
    }

    $('auth-form').reset();
    await bootstrapSignedInSession();
  } catch (err) {
    errEl.textContent = err?.message || 'Authentication failed.';
    errEl.classList.remove('hidden');
    triggerAuthShake();
  } finally {
    state.isAuthenticating = false;
    setButtonBusy(submitBtn, false, '', idleLabel);
    if (googleBtn) googleBtn.disabled = false;
  }
}

async function handleGoogleSignIn() {
  if (state.isAuthenticating) return;
  const errEl = $('auth-error');
  const okEl = $('auth-success');
  errEl.classList.add('hidden');
  okEl?.classList.add('hidden');

  if (!isSupabaseConfigured) {
    errEl.textContent = 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.local and rebuild.';
    errEl.classList.remove('hidden');
    triggerAuthShake();
    return;
  }

  const googleBtn = $('auth-google-btn');
  const submitBtn = $('auth-submit');
  const idleHtml = googleBtn ? googleBtn.innerHTML : '';
  state.isAuthenticating = true;
  if (googleBtn) {
    googleBtn.disabled = true;
    googleBtn.innerHTML = '<span class="btn-spinner" aria-hidden="true"></span> <span>Connecting to Google...</span>';
  }
  if (submitBtn) submitBtn.disabled = true;

  try {
    const data = await signInWithGoogle();
    if (data?.cancelled) return;
    if (data?.session?.user) {
      state.session = data.session;
      state.user = data.session.user;
      state.googleProfile = data.nativeProfile || null;
      $('auth-form').reset();
      await bootstrapSignedInSession();
    }
  } catch (err) {
    errEl.textContent = err?.message || 'Google Sign-In failed.';
    errEl.classList.remove('hidden');
    triggerAuthShake();
  } finally {
    state.isAuthenticating = false;
    if (googleBtn) {
      googleBtn.disabled = false;
      googleBtn.innerHTML = idleHtml;
    }
    if (submitBtn) submitBtn.disabled = false;
  }
}

function formatDeletionDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '30 days';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

let pendingRecoveryOptions = null;

function showRecoveryModal(deletionRow, options = {}) {
  pendingRecoveryOptions = options;
  const msLeft = new Date(deletionRow.scheduled_for).getTime() - Date.now();
  const daysLeft = Math.min(30, Math.max(1, Math.ceil(msLeft / 86400000)));
  const formattedDate = formatDeletionDate(deletionRow.scheduled_for);
  const copyEl = $('recovery-modal-copy');
  if (copyEl) {
    copyEl.textContent = `Your data will be permanently deleted in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} (on ${formattedDate}). Logging in will cancel the deletion process and restore your account.`;
  }
  $('recovery-modal-error')?.classList.add('hidden');
  openModalElement('recovery-modal');
}

async function bootstrapSignedInSession(options = {}) {
  const { fromIntro = false, skipDeletionCheck = false } = options;
  const userId = getCurrentUserId();

  if (!skipDeletionCheck && userId && navigator.onLine) {
    const pendingDeletion = await getPendingAccountDeletion(userId);
    if (pendingDeletion?.scheduled_for) {
      showRecoveryModal(pendingDeletion, { fromIntro });
      return;
    }
  }

  await refreshFromDexie();
  showAppShell({ fromIntro });
  if (fromIntro) {
    // Wait for real layout behind backdrop, then launch FLIP intro into dashboard
    requestAnimationFrame(() => runBootIntro('app'));
  } else {
    maybeScheduleAutoTour();
  }
  const syncRes = await syncAndRefresh(false);
  const activeUserId = getCurrentUserId();
  if (activeUserId && syncRes?.ok) {
    await ensureDefaultCategories(activeUserId);
    await refreshFromDexie();
    renderAll();
    if (navigator.onLine) {
      await syncAll(activeUserId, {
        onComplete: async () => {
          await refreshFromDexie();
          renderAll();
        }
      });
    }
  }
}

// Sync Status Popover & Engine Bridge
function deduplicatePendingQueue() {
  // Handled atomically by db.sync_queue coalescing in src/lib/sync.js
}

let syncPopoverTimer = null;

function positionSyncStatusPopover() {
  const popover = $('sync-status-popover');
  const btn = $('sync-status-btn');
  if (!popover || !btn || popover.classList.contains('hidden')) return;

  const rect = btn.getBoundingClientRect();
  const popWidth = popover.offsetWidth || 180;
  const maxWidth = Math.max(120, window.innerWidth - 24);
  const clampedWidth = Math.min(popWidth, maxWidth);

  // Desired viewport coordinates, clamped inside the visible viewport
  const viewportLeft = Math.min(
    Math.max(12, rect.right - clampedWidth),
    Math.max(12, window.innerWidth - clampedWidth - 12)
  );
  const viewportTop = rect.bottom + 8;

  // Account for .topbar's backdrop-filter creating a fixed containing block
  // (which shifts origin right when the desktop sidebar is open)
  const containingBlock = popover.closest('.topbar');
  const cbRect = containingBlock ? containingBlock.getBoundingClientRect() : { left: 0, top: 0 };

  popover.style.left = `${Math.round(viewportLeft - cbRect.left)}px`;
  popover.style.top = `${Math.round(viewportTop - cbRect.top)}px`;
}

function toggleSyncStatusPopover(forceOpen) {
  const popover = $('sync-status-popover');
  const btn = $('sync-status-btn');
  if (!popover || !btn) return;
  if (syncPopoverTimer) {
    clearTimeout(syncPopoverTimer);
    syncPopoverTimer = null;
  }
  const shouldOpen = forceOpen !== undefined ? forceOpen : popover.classList.contains('hidden');
  popover.classList.toggle('hidden', !shouldOpen);
  btn.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
  if (shouldOpen) {
    requestAnimationFrame(positionSyncStatusPopover);
    syncPopoverTimer = setTimeout(() => {
      toggleSyncStatusPopover(false);
    }, 3500);
  }
}

let syncCollapseTimer = null;
let prevSyncState = null;

function updateSyncBadge() {
  const btn = $('sync-status-btn');
  const labelEl = $('sync-status-label');
  const popover = $('sync-status-popover');
  const popoverTextEl = $('sync-status-popover-text');
  const storageLabel = $('storage-label');
  const resyncBtn = $('resync-btn');
  if (!btn) return;

  const pendingCount = state.pendingCount || 0;

  if (resyncBtn) {
    resyncBtn.classList.toggle('is-syncing', state.isSyncing);
    resyncBtn.disabled = state.isSyncing;
    resyncBtn.setAttribute('aria-busy', state.isSyncing ? 'true' : 'false');
  }

  let syncState = 'synced';
  let pillLabel = 'Synced';
  let popoverText = 'Synced · Up to date';
  let titleText = 'Synced';

  if (state.isSyncing || state.syncStatus === 'syncing') {
    syncState = 'syncing';
    pillLabel = 'Syncing…';
    popoverText = 'Syncing with Yoriko Cloud...';
    titleText = 'Syncing…';
    if (storageLabel) storageLabel.innerHTML = '<i></i> Syncing with Yoriko Cloud...';
  } else if (state.syncStatus === 'error') {
    syncState = 'error';
    pillLabel = 'Sync error';
    popoverText = state.syncError
      ? `Sync error · ${state.syncError}`
      : `Sync error · ${pendingCount} pending`;
    titleText = popoverText;
    if (storageLabel) storageLabel.innerHTML = `<i></i> Sync error${pendingCount > 0 ? ` · ${pendingCount} pending` : ''}`;
  } else if (state.isOffline || !navigator.onLine || state.syncStatus === 'offline' || pendingCount > 0) {
    syncState = 'offline';
    if (pendingCount > 0) {
      pillLabel = `Offline · ${pendingCount}`;
      popoverText = `Offline · ${pendingCount} pending update${pendingCount === 1 ? '' : 's'}`;
      if (storageLabel) storageLabel.innerHTML = `<i></i> Offline queue · ${pendingCount} pending`;
    } else {
      pillLabel = 'Offline';
      popoverText = 'Offline · All changes saved locally';
      if (storageLabel) storageLabel.innerHTML = '<i></i> Cached locally · Offline';
    }
    titleText = popoverText;
  } else {
    if (storageLabel) storageLabel.innerHTML = '<i></i> Synced with Yoriko Cloud';
  }

  btn.dataset.sync = syncState;
  btn.title = titleText;
  btn.setAttribute('aria-label', `Sync status: ${popoverText}`);
  if (labelEl) labelEl.textContent = pillLabel;

  // Dynamic folding behavior:
  // - syncing / offline / error: cancel any pending collapse and stay expanded
  // - transitioning into synced from an active state: hold open ~1.8s, then fold closed
  // - initial idle boot synced: remain collapsed as compact green dot
  if (syncState !== 'synced') {
    if (syncCollapseTimer) {
      clearTimeout(syncCollapseTimer);
      syncCollapseTimer = null;
    }
    btn.dataset.expanded = 'true';
  } else if (prevSyncState !== null && prevSyncState !== 'synced') {
    if (syncCollapseTimer) {
      clearTimeout(syncCollapseTimer);
      syncCollapseTimer = null;
    }
    btn.dataset.expanded = 'true';
    syncCollapseTimer = setTimeout(() => {
      syncCollapseTimer = null;
      if (btn.dataset.sync === 'synced') {
        btn.dataset.expanded = 'false';
      }
    }, 1800);
  } else if (prevSyncState === null) {
    btn.dataset.expanded = 'false';
  }
  prevSyncState = syncState;

  if (popover) popover.dataset.sync = syncState;
  if (popoverTextEl) popoverTextEl.textContent = popoverText;
  if (popover && !popover.classList.contains('hidden')) {
    requestAnimationFrame(positionSyncStatusPopover);
  }
}

async function syncAndRefresh(manual = false) {
  const userId = getCurrentUserId();
  if (!userId) return;

  if (!navigator.onLine) {
    state.isOffline = true;
    await refreshFromDexie();
    updateSyncBadge();
    renderAll();
    if (manual) showToast('You are offline. Changes are saved locally.');
    return { ok: false, offline: true };
  }

  const res = await syncAll(userId, {
    onComplete: async () => {
      await refreshFromDexie();
      renderAll();
    }
  });

  if (manual) {
    if (res.ok) showToast('Synced with Yoriko Cloud');
    else if (res.offline) showToast('Offline — changes queued locally.');
    else if (res.error) {
      console.error('Yoriko sync failed:', res.error);
      showToast('Sync failed — tap refresh to retry', 'error');
    }
  }
  return res;
}

// Effective State (Derived from Dexie.js Local Store)
const WALLET_ORDER_KEY = 'yoriko_wallet_order';
let walletOrderSyncWarned = false;

function loadWalletOrderMap() {
  try {
    const raw = localStorage.getItem(WALLET_ORDER_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveWalletOrderMap(orderMap) {
  try {
    localStorage.setItem(WALLET_ORDER_KEY, JSON.stringify(orderMap));
  } catch {
    // ignore storage errors
  }
}

function sortWallets(wallets) {
  return [...(wallets || [])].sort((a, b) => {
    const aOrder = Number(a.sort_order ?? 0);
    const bOrder = Number(b.sort_order ?? 0);
    if (aOrder !== bOrder) return aOrder - bOrder;
    const aCreated = String(a.created_at || '');
    const bCreated = String(b.created_at || '');
    if (aCreated !== bCreated) return aCreated.localeCompare(bCreated);
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

async function persistWalletOrder(orderedAccounts) {
  const now = new Date().toISOString();
  const orderMap = {};
  orderedAccounts.forEach((acc, idx) => {
    orderMap[String(acc.id)] = idx;
  });
  saveWalletOrderMap(orderMap);

  state.accounts = state.accounts.map((acc) => {
    const nextOrder = orderMap[String(acc.id)];
    if (nextOrder === undefined) return acc;
    return {
      ...acc,
      sort_order: nextOrder,
      updated_at: now
    };
  });

  renderAll();
  renderWalletModalList();

  const userId = getCurrentUserId();
  try {
    await persistWalletOrderDexie(orderedAccounts, userId);
  } catch (err) {
    console.error('[Wallets] Failed to persist wallet order:', err);
  }
}

function getEffectiveAccounts() {
  return sortWallets(state.accounts).map((acc) => ({
    ...acc,
    initialBalance: Number(acc.initial_balance ?? 0),
    currentBalance: calculateWalletBalance(acc, state.transactions)
  }));
}

function getEffectiveTransactions() {
  const accountMap = new Map(state.accounts.map((a) => [String(a.id), a.name]));
  const categoryMap = new Map(
    state.categories.map((c) => [String(c.id), c.icon ? `${c.icon} ${c.name}` : c.name])
  );

  return state.transactions.map((tx) => {
    const typeUpper = String(tx.type || 'expense').toUpperCase();
    const walletId = tx.wallet_id != null ? String(tx.wallet_id) : '';
    const toWalletId = tx.to_wallet_id != null ? String(tx.to_wallet_id) : null;
    const catLabel = typeUpper === 'TRANSFER'
      ? 'Transfer'
      : (categoryMap.get(String(tx.category_id)) || 'General');
    const noteText = tx.description ?? tx.note ?? '';

    return {
      ...tx,
      id: String(tx.id),
      accountId: walletId,
      accountName: accountMap.get(walletId) || 'Wallet',
      toAccountId: toWalletId,
      toAccountName: toWalletId ? (accountMap.get(toWalletId) || 'Wallet') : null,
      amount: Number(tx.amount) || 0,
      description: noteText || catLabel,
      type: typeUpper,
      category: catLabel,
      categoryId: tx.category_id || null,
      date: getIsoDatePart(tx.occurred_at || tx.created_at),
      isPending: state.pendingTxIds.has(String(tx.id))
    };
  });
}

function getScopedTransactions(allTxns) {
  if (state.selectedAccountId === 'all') return allTxns;
  const targetId = String(state.selectedAccountId);
  return allTxns.filter(
    (tx) => String(tx.accountId) === targetId || (tx.toAccountId && String(tx.toAccountId) === targetId)
  );
}

// Rendering
function renderAll() {
  renderProfileAndGreeting();
  updateSyncBadge();

  const accounts = getEffectiveAccounts();
  if (
    state.selectedAccountId !== 'all' &&
    !accounts.some((a) => String(a.id) === String(state.selectedAccountId))
  ) {
    state.selectedAccountId = 'all';
  }
  const validAccountIds = new Set(accounts.map((a) => String(a.id)));
  state.historyWalletIds = state.historyWalletIds.filter((id) => validAccountIds.has(String(id)));

  const allTxns = getEffectiveTransactions();
  const scopedTxns = getScopedTransactions(allTxns);

  renderWalletStrip(accounts);
  renderHistoryWalletPopover(accounts);
  renderSummary(accounts, scopedTxns);
  renderBarChart(scopedTxns);
  renderDonutChart(scopedTxns);
  renderTransactionsTable(scopedTxns);
  renderDebtsSummaryAndView();
}

function renderProfileAndGreeting() {
  const fullName = getDisplayName();
  const firstName = fullName.split(/\s+/)[0] || 'there';

  $('user-name').textContent = fullName;
  renderUserAvatar($('user-initials'), { avatar: state.avatar, name: fullName });
  renderUserAvatar($('top-user-initials'), { avatar: state.avatar, name: fullName });
  $('greeting-name').textContent = firstName;

  const emailEl = $('user-email-label');
  const email = state.profile?.email || state.session?.user?.email;
  if (emailEl && email) {
    emailEl.textContent = email;
  }

  const dateEl = $('greetingDate');
  if (dateEl) {
    dateEl.textContent = new Date()
      .toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
      .toUpperCase();
  }
}

function renderWalletStrip(accounts) {
  const strip = $('wallet-strip');
  if (!strip) return;

  const totalBalance = accounts.reduce((sum, a) => sum + Number(a.currentBalance || 0), 0);

  let html = `
    <button type="button" class="wallet-card all-card ${state.selectedAccountId === 'all' ? 'active' : ''}" data-account-id="all">
      <div class="wallet-card-top">
        <span class="wallet-badge" data-wallet-type="all">ALL</span>
        <span class="wallet-type-tag">OVERVIEW</span>
      </div>
      <strong class="wallet-name">All Accounts</strong>
      <span class="wallet-balance">${formatCurrency(totalBalance)}</span>
    </button>
  `;

  for (const acc of accounts) {
    const isActive = String(state.selectedAccountId) === String(acc.id);
    const color = sanitizeColor(acc.color, '#30d158');
    const walletTypeSlug = String(acc.type || 'cash').trim().toLowerCase();
    const cardGradient = `linear-gradient(135deg, ${color}24 0%, rgba(255,255,255,0.03) 50%, rgba(0,0,0,0.08) 100%)`;

    html += `
      <div class="wallet-card ${isActive ? 'active' : ''}" role="button" tabindex="0" aria-pressed="${isActive}" data-account-id="${escapeHtml(acc.id)}" style="--wallet-accent:${color}; background-image:${cardGradient}">
        <div class="wallet-card-top">
          <span class="wallet-badge" data-wallet-type="${escapeHtml(walletTypeSlug)}">${escapeHtml(walletTypeSlug.toUpperCase())}</span>
          <button type="button" class="wallet-quick-edit" data-quick-edit-wallet="${escapeHtml(acc.id)}" title="Edit wallet" aria-label="Edit ${escapeHtml(acc.name)}">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9"/>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/>
            </svg>
          </button>
        </div>
        <strong class="wallet-name">${escapeHtml(acc.name)}</strong>
        <span class="wallet-balance">${formatCurrency(acc.currentBalance)}</span>
      </div>
    `;
  }

  html += `
    <button type="button" class="wallet-card new-wallet-card" id="carousel-new-wallet-btn">
      <span class="new-wallet-plus">＋</span>
      <span class="wallet-name">New Card</span>
    </button>
  `;

  strip.innerHTML = html;
  requestAnimationFrame(updateWalletScrollButtons);
}

function updateWalletScrollButtons() {
  const strip = $('wallet-strip');
  const leftBtn = $('wallet-scroll-left');
  const rightBtn = $('wallet-scroll-right');
  if (!strip) return;

  const canScroll = strip.scrollWidth > strip.clientWidth + 2;
  const hasOverflowRight = canScroll && (strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 2);
  strip.classList.toggle('has-overflow-right', hasOverflowRight);

  if (!leftBtn || !rightBtn) return;
  leftBtn.classList.toggle('hidden', !canScroll);
  rightBtn.classList.toggle('hidden', !canScroll);
  if (!canScroll) return;

  leftBtn.disabled = strip.scrollLeft <= 2;
  rightBtn.disabled = !hasOverflowRight;
}

function scrollWalletCardIntoView(accountId) {
  const strip = $('wallet-strip');
  if (!strip) return;
  const target = strip.querySelector(`.wallet-card[data-account-id="${CSS.escape(String(accountId))}"]`);
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  }
}

function renderSummary(accounts, scopedTxns) {
  let balance = 0;
  let scopeLabel = 'Across all accounts';

  if (state.selectedAccountId === 'all') {
    balance = accounts.reduce((sum, a) => sum + Number(a.currentBalance || 0), 0);
  } else {
    const selected = accounts.find((a) => String(a.id) === String(state.selectedAccountId));
    balance = selected ? Number(selected.currentBalance || 0) : 0;
    scopeLabel = selected ? `${selected.name} balance` : 'Selected wallet';
  }

  let income = 0;
  let expenses = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  const targetId = state.selectedAccountId === 'all' ? null : String(state.selectedAccountId);

  for (const tx of scopedTxns) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'INCOME') {
      income += amt;
      incomeCount += 1;
    } else if (tx.type === 'EXPENSE') {
      expenses += amt;
      expenseCount += 1;
    } else if (tx.type === 'TRANSFER' && targetId !== null) {
      if (tx.toAccountId && String(tx.toAccountId) === targetId) {
        income += amt;
        incomeCount += 1;
      } else if (String(tx.accountId) === targetId) {
        expenses += amt;
        expenseCount += 1;
      }
    }
  }

  const balEl = $('totalBalance');
  const incEl = $('totalIncome');
  const expEl = $('totalExpenses');
  const savEl = $('savingsRate');
  const incCountEl = $('incomeCountLabel');
  const expCountEl = $('expenseCountLabel');
  const savLabelEl = $('savingsRateLabel');
  const savMetaEl = $('savingsRateMeta');

  $('balance-scope-label').textContent = scopeLabel;
  animateValue(balEl, balEl?._lastNumericValue ?? 0, balance, 320, formatCurrency);
  animateValue(incEl, incEl?._lastNumericValue ?? 0, income, 320, formatCurrency);
  animateValue(expEl, expEl?._lastNumericValue ?? 0, expenses, 320, formatCurrency);

  if (incCountEl) {
    incCountEl.textContent = incomeCount > 0 ? `${incomeCount} ${incomeCount === 1 ? 'entry' : 'entries'}` : '';
  }
  if (expCountEl) {
    expCountEl.textContent = expenseCount > 0 ? `${expenseCount} ${expenseCount === 1 ? 'entry' : 'entries'}` : '';
  }

  if (income > 0 && income > expenses) {
    const savingsRate = ((income - expenses) / income) * 100;
    savEl?.classList.remove('savings-negative');
    animateValue(savEl, savEl?._lastNumericValue ?? 0, savingsRate, 320, (v) => `${v.toFixed(1)}%`);
    if (savLabelEl) {
      savLabelEl.textContent = 'Net retained';
      savLabelEl.className = 'positive-text';
    }
    if (savMetaEl) savMetaEl.textContent = 'Of income';
  } else if (expenses > income) {
    savEl?.classList.add('savings-negative');
    if (income > 0) {
      const savingsRate = ((income - expenses) / income) * 100;
      animateValue(savEl, savEl?._lastNumericValue ?? 0, savingsRate, 320, (v) => `${v.toFixed(1)}%`);
      if (savMetaEl) savMetaEl.textContent = 'Deficit';
    } else {
      if (savEl?._rafId) {
        cancelAnimationFrame(savEl._rafId);
        savEl._rafId = null;
      }
      if (savEl) {
        savEl._lastNumericValue = 0;
        savEl.textContent = 'Deficit';
      }
      if (savMetaEl) savMetaEl.textContent = 'No income';
    }
    if (savLabelEl) {
      savLabelEl.textContent = 'Overspent';
      savLabelEl.className = 'negative-muted-text';
    }
  } else {
    savEl?.classList.remove('savings-negative');
    animateValue(savEl, savEl?._lastNumericValue ?? 0, 0, 320, (v) => `${v.toFixed(1)}%`);
    if (savLabelEl) {
      savLabelEl.textContent = 'Break-even';
      savLabelEl.className = 'neutral-text';
    }
    if (savMetaEl) savMetaEl.textContent = income > 0 ? 'Of income' : 'No activity';
  }
}

// ─── Scrollable Lazy-Loaded Cash Flow Timeline ─────────────────────────────────
const CASHFLOW_CHUNK_SIZE = 6;
const CASHFLOW_PREPEND_THRESHOLD_PX = 80;
const CASHFLOW_LATEST_SNAP_THRESHOLD_PX = 24;
const CASHFLOW_MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CASHFLOW_MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const cashflowState = {
  buckets: new Map(),
  earliestMonth: null,
  latestMonth: null,
  loadedStartMonth: null,
  currentCeiling: null,
  pinnedMonthKey: null,
  hoveredMonthKey: null,
  isPrepending: false,
  hasInitialized: false,
  lastAccountScope: null,
  rafId: null,
  controlsBound: false,
  resizeObserver: null,
  visibleKeys: []
};

function cfMonthKeyFromParts(year, monthIndex) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function cfParseMonthKey(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}$/.test(key)) return null;
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7)) - 1;
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 0 || m > 11) return null;
  return { y, m };
}

function cfAddMonths(key, delta) {
  const parsed = cfParseMonthKey(key);
  if (!parsed) return cfGetCurrentMonthKey();
  const total = parsed.y * 12 + parsed.m + delta;
  const y = Math.floor(total / 12);
  const m = ((total % 12) + 12) % 12;
  return cfMonthKeyFromParts(y, m);
}

function cfCompareMonthKeys(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function cfGetCurrentMonthKey() {
  const now = new Date();
  return cfMonthKeyFromParts(now.getFullYear(), now.getMonth());
}

function cfRangeMonthKeys(startKey, endKey) {
  const out = [];
  if (cfCompareMonthKeys(startKey, endKey) > 0) return out;
  let cur = startKey;
  let guard = 0;
  while (cfCompareMonthKeys(cur, endKey) <= 0 && guard < 240) {
    out.push(cur);
    cur = cfAddMonths(cur, 1);
    guard += 1;
  }
  return out;
}

function cfFormatMonthShort(key) {
  const p = cfParseMonthKey(key);
  return p ? CASHFLOW_MONTH_SHORT[p.m] : key;
}

function cfFormatMonthFull(key) {
  const p = cfParseMonthKey(key);
  return p ? `${CASHFLOW_MONTH_FULL[p.m]} ${p.y}` : key;
}

function cfFormatRangeLabel(keys) {
  if (!keys || keys.length === 0) return '—';
  const first = cfParseMonthKey(keys[0]);
  const last = cfParseMonthKey(keys[keys.length - 1]);
  if (!first || !last) return '—';
  if (keys.length === 1 || (first.y === last.y && first.m === last.m)) {
    return `${CASHFLOW_MONTH_SHORT[first.m]} ${first.y}`;
  }
  if (first.y === last.y) {
    return `${CASHFLOW_MONTH_SHORT[first.m]} – ${CASHFLOW_MONTH_SHORT[last.m]} ${first.y}`;
  }
  return `${CASHFLOW_MONTH_SHORT[first.m]} ${first.y} – ${CASHFLOW_MONTH_SHORT[last.m]} ${last.y}`;
}

function cfComputeNiceCeiling(maxVal) {
  const val = Number(maxVal) || 0;
  if (val <= 0) return 1000;
  const minVal = Math.max(val, 100);
  const exp = Math.floor(Math.log10(minVal));
  const base = Math.pow(10, exp);
  const norm = minVal / base;
  const steps = [1, 2, 2.5, 5, 10];
  let chosen = 10;
  for (const s of steps) {
    if (norm <= s) {
      chosen = s;
      break;
    }
  }
  return Math.round(chosen * base);
}

function cfGetColWidth(viewportEl) {
  const vw = viewportEl?.clientWidth || 300;
  const usable = Math.max(180, vw - 18); // track left 6px + right 12px padding
  const isMobile = window.innerWidth <= 768;
  const visibleCount = isMobile ? (window.innerWidth <= 430 ? 4 : 5) : 6;
  return Math.max(52, Math.floor(usable / visibleCount));
}

function cfApplyColWidth() {
  const viewport = $('cfViewport');
  const track = $('barGroups');
  if (!viewport || !track) return 68;
  const colW = cfGetColWidth(viewport);
  track.style.setProperty('--cf-col-w', `${colW}px`);
  return colW;
}

function cfIsFinePointer() {
  return typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

function cfHideTooltip() {
  const tip = $('chartTooltip');
  if (!tip) return;
  tip.classList.add('hidden');
  tip.setAttribute('aria-hidden', 'true');
}

function cfShowTooltipForGroup(group) {
  const tip = $('chartTooltip');
  if (!tip || !group || !group.dataset.monthKey) return;
  const key = group.dataset.monthKey;
  const entry = cashflowState.buckets.get(key) || { income: 0, expense: 0 };
  const inc = entry.income || 0;
  const exp = entry.expense || 0;
  const net = inc - exp;
  const palette = getActiveChartPalette();
  const netSign = net > 0 ? '+' : net < 0 ? '-' : '';
  const netClass = net > 0 ? 'is-income' : net < 0 ? 'is-expense' : '';

  tip.innerHTML = `
    <strong>${escapeHtml(cfFormatMonthFull(key))}</strong>
    <div class="chart-tooltip-row"><span><i style="background:${escapeHtml(palette.inflow)}"></i>Income</span><b class="is-income">+${escapeHtml(formatCurrency(inc))}</b></div>
    <div class="chart-tooltip-row"><span><i style="background:${escapeHtml(palette.outflow)}"></i>Expenses</span><b class="is-expense">-${escapeHtml(formatCurrency(exp))}</b></div>
    <div class="chart-tooltip-row is-net"><span>Net</span><b class="${netClass}">${escapeHtml(netSign + formatCurrency(Math.abs(net)))}</b></div>
  `;
  tip.classList.remove('hidden');
  tip.setAttribute('aria-hidden', 'false');

  // Measure & clamp inside viewport bounds so it never clips outside card or screen
  const grpRect = group.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  const tipW = tipRect.width || 160;
  const tipH = tipRect.height || 92;
  const margin = 10;

  let left = grpRect.left + grpRect.width / 2 - tipW / 2;
  left = Math.max(margin, Math.min(window.innerWidth - tipW - margin, left));

  let top = grpRect.top - tipH - 8;
  if (top < margin) {
    top = Math.min(window.innerHeight - tipH - margin, grpRect.bottom + 8);
  }
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

function cfUpdateActiveClasses() {
  const track = $('barGroups');
  if (!track) return;
  const activeKey = cashflowState.pinnedMonthKey || cashflowState.hoveredMonthKey;
  track.querySelectorAll('.bar-group[data-month-key]').forEach((el) => {
    el.classList.toggle('is-active', Boolean(activeKey && el.dataset.monthKey === activeKey));
  });
}

function cfClearPinnedMonth() {
  if (!cashflowState.pinnedMonthKey) {
    cfHideTooltip();
    return;
  }
  cashflowState.pinnedMonthKey = null;
  cfUpdateActiveClasses();
  cfHideTooltip();
  cfUpdateFooterTotals(cashflowState.visibleKeys);
}

function cfUpdateYAxisLabels(ceiling) {
  const yLabels = $('cfYLabels');
  if (!yLabels) return;
  yLabels.innerHTML = [1, 0.75, 0.5, 0.25, 0]
    .map((f) => `<span>${formatCompactCurrency(ceiling * f)}</span>`)
    .join('');
}

function cfApplyCeilingToBars(ceiling) {
  const track = $('barGroups');
  if (!track) return;
  const groups = track.querySelectorAll('.bar-group[data-month-key]');
  groups.forEach((grp) => {
    const key = grp.dataset.monthKey;
    const entry = cashflowState.buckets.get(key) || { income: 0, expense: 0 };
    const incBar = grp.querySelector('.bar.income');
    const expBar = grp.querySelector('.bar.expense');

    if (incBar) {
      if (entry.income > 0) {
        const pct = Math.max(3, Math.min(100, (entry.income / ceiling) * 100));
        incBar.style.height = `${pct.toFixed(2)}%`;
        incBar.classList.remove('is-zero');
      } else {
        incBar.style.height = '0%';
        incBar.classList.add('is-zero');
      }
    }
    if (expBar) {
      if (entry.expense > 0) {
        const pct = Math.max(3, Math.min(100, (entry.expense / ceiling) * 100));
        expBar.style.height = `${pct.toFixed(2)}%`;
        expBar.classList.remove('is-zero');
      } else {
        expBar.style.height = '0%';
        expBar.classList.add('is-zero');
      }
    }
  });
}

function cfUpdateFooterTotals(visibleKeys) {
  const incEl = $('incomeCaption');
  const expEl = $('expenseCaption');
  const netWrap = $('cfNetWrap');
  const netEl = $('cfNetCaption');

  const keysToSum = cashflowState.pinnedMonthKey ? [cashflowState.pinnedMonthKey] : visibleKeys;
  let incSum = 0;
  let expSum = 0;
  for (const key of keysToSum) {
    const entry = cashflowState.buckets.get(key);
    if (!entry) continue;
    incSum += entry.income || 0;
    expSum += entry.expense || 0;
  }

  if (incEl) incEl.textContent = formatCompactCurrency(incSum);
  if (expEl) expEl.textContent = formatCompactCurrency(expSum);

  if (netWrap && netEl) {
    if (cashflowState.pinnedMonthKey) {
      const net = incSum - expSum;
      const sign = net > 0 ? '+' : net < 0 ? '-' : '';
      netEl.textContent = `${sign}${formatCompactCurrency(Math.abs(net))}`;
      netEl.classList.toggle('is-pos', net > 0);
      netEl.classList.toggle('is-neg', net < 0);
      netWrap.classList.remove('hidden');
    } else {
      netWrap.classList.add('hidden');
    }
  }
}

function cfGetVisibleMonthKeys() {
  const viewport = $('cfViewport');
  const track = $('barGroups');
  if (!viewport || !track) return [];
  const vpRect = viewport.getBoundingClientRect();
  if (vpRect.width <= 0) {
    return Array.from(track.querySelectorAll('.bar-group[data-month-key]')).map((el) => el.dataset.monthKey);
  }
  const visible = [];
  const groups = track.querySelectorAll('.bar-group[data-month-key]');
  groups.forEach((el) => {
    const rect = el.getBoundingClientRect();
    const overlap = Math.min(rect.right, vpRect.right) - Math.max(rect.left, vpRect.left);
    if (overlap >= Math.max(12, rect.width * 0.35)) {
      visible.push(el.dataset.monthKey);
    }
  });
  if (visible.length === 0 && groups.length > 0) {
    visible.push(groups[groups.length - 1].dataset.monthKey);
  }
  return visible;
}

function cfHasMoreBefore() {
  return Boolean(
    cashflowState.loadedStartMonth &&
    cashflowState.earliestMonth &&
    cfCompareMonthKeys(cashflowState.loadedStartMonth, cashflowState.earliestMonth) > 0
  );
}

function cfUpdateViewportUI({ forceCeiling = false } = {}) {
  const viewport = $('cfViewport');
  const rangePill = $('cfRangePill');
  const prevBtn = $('cfPrevBtn');
  const nextBtn = $('cfNextBtn');
  const latestBtn = $('cfLatestBtn');
  if (!viewport) return;

  const visibleKeys = cfGetVisibleMonthKeys();
  cashflowState.visibleKeys = visibleKeys;

  // Dynamic nice Y-axis scaling using ONLY visible months
  let visibleMax = 0;
  for (const key of visibleKeys) {
    const entry = cashflowState.buckets.get(key);
    if (!entry) continue;
    if (entry.income > visibleMax) visibleMax = entry.income;
    if (entry.expense > visibleMax) visibleMax = entry.expense;
  }
  const niceCeiling = cfComputeNiceCeiling(visibleMax);
  if (forceCeiling || niceCeiling !== cashflowState.currentCeiling) {
    cashflowState.currentCeiling = niceCeiling;
    cfUpdateYAxisLabels(niceCeiling);
    cfApplyCeilingToBars(niceCeiling);
  }

  // Range pill
  if (rangePill) {
    rangePill.textContent = cfFormatRangeLabel(visibleKeys);
  }

  // Navigation buttons & Latest snap-back
  const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const atLeftEdge = viewport.scrollLeft <= 2;
  const atRightEdge = maxScroll - viewport.scrollLeft <= 2;
  const canLoadOlder = cfHasMoreBefore();

  if (prevBtn) prevBtn.disabled = atLeftEdge && !canLoadOlder;
  if (nextBtn) nextBtn.disabled = atRightEdge;

  if (latestBtn) {
    const showLatest = maxScroll - viewport.scrollLeft > CASHFLOW_LATEST_SNAP_THRESHOLD_PX;
    latestBtn.classList.toggle('is-hidden', !showLatest);
    latestBtn.tabIndex = showLatest ? 0 : -1;
  }

  // Footer totals
  cfUpdateFooterTotals(visibleKeys);
}

function cfScheduleViewportUI() {
  if (cashflowState.rafId !== null) return;
  cashflowState.rafId = window.requestAnimationFrame(() => {
    cashflowState.rafId = null;
    cfUpdateViewportUI();
  });
}

function cfBuildTrackMarkup(monthKeys, ceiling) {
  let prevYear = null;
  const parts = [];
  for (const key of monthKeys) {
    const parsed = cfParseMonthKey(key);
    if (parsed && prevYear !== null && parsed.y !== prevYear) {
      parts.push(
        `<div class="cf-year-divider" aria-hidden="true"><span class="cf-year-badge">${parsed.y}</span></div>`
      );
    }
    if (parsed) prevYear = parsed.y;

    const entry = cashflowState.buckets.get(key) || { income: 0, expense: 0 };
    const incPct = entry.income > 0 ? Math.max(3, Math.min(100, (entry.income / ceiling) * 100)) : 0;
    const expPct = entry.expense > 0 ? Math.max(3, Math.min(100, (entry.expense / ceiling) * 100)) : 0;
    const fullLabel = cfFormatMonthFull(key);
    const shortLabel = cfFormatMonthShort(key);
    const isActive = (cashflowState.pinnedMonthKey || cashflowState.hoveredMonthKey) === key;

    parts.push(`
      <div class="bar-group${isActive ? ' is-active' : ''}" tabindex="0" data-month-key="${escapeHtml(key)}" data-label="${escapeHtml(fullLabel)}" data-income="${entry.income}" data-expense="${entry.expense}" aria-label="${escapeHtml(fullLabel)}: Income ${escapeHtml(formatCurrency(entry.income))}, Expenses ${escapeHtml(formatCurrency(entry.expense))}">
        <div class="bar income${entry.income > 0 ? '' : ' is-zero'}" style="height:${incPct.toFixed(2)}%"></div>
        <div class="bar expense${entry.expense > 0 ? '' : ' is-zero'}" style="height:${expPct.toFixed(2)}%"></div>
        <span class="bar-label">${escapeHtml(shortLabel)}</span>
      </div>
    `);
  }
  return parts.join('');
}

function cfPrependOlderChunk() {
  const viewport = $('cfViewport');
  const track = $('barGroups');
  if (!viewport || !track || !cfHasMoreBefore() || cashflowState.isPrepending) return false;

  cashflowState.isPrepending = true;
  let nextStart = cfAddMonths(cashflowState.loadedStartMonth, -CASHFLOW_CHUNK_SIZE);
  if (cfCompareMonthKeys(nextStart, cashflowState.earliestMonth) < 0) {
    nextStart = cashflowState.earliestMonth;
  }
  if (nextStart === cashflowState.loadedStartMonth) {
    cashflowState.isPrepending = false;
    return false;
  }

  const prevScrollWidth = viewport.scrollWidth;
  const prevScrollLeft = viewport.scrollLeft;

  cashflowState.loadedStartMonth = nextStart;
  const keys = cfRangeMonthKeys(cashflowState.loadedStartMonth, cashflowState.latestMonth);
  const ceiling = cashflowState.currentCeiling || 1000;
  track.innerHTML = cfBuildTrackMarkup(keys, ceiling);
  cfApplyColWidth();

  // Restore exact visual scroll position synchronously so bars never jump
  const deltaWidth = viewport.scrollWidth - prevScrollWidth;
  viewport.scrollLeft = Math.max(0, prevScrollLeft + deltaWidth);
  cashflowState.isPrepending = false;
  return true;
}

function cfScrollToLatest({ smooth = false } = {}) {
  const viewport = $('cfViewport');
  if (!viewport) return;
  const targetLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  if (smooth && typeof viewport.scrollTo === 'function') {
    viewport.scrollTo({ left: targetLeft, behavior: 'smooth' });
  } else {
    viewport.scrollLeft = targetLeft;
  }
  cfUpdateViewportUI();
}

function cfBindControls() {
  if (cashflowState.controlsBound) return;
  const viewport = $('cfViewport');
  const track = $('barGroups');
  const prevBtn = $('cfPrevBtn');
  const nextBtn = $('cfNextBtn');
  const latestBtn = $('cfLatestBtn');
  if (!viewport || !track) return;
  cashflowState.controlsBound = true;

  // Scroll listener: rAF-throttled dynamic Y-axis, range pill, footer totals, and lazy backfill
  viewport.addEventListener('scroll', () => {
    if (!cashflowState.isPrepending && viewport.scrollLeft <= CASHFLOW_PREPEND_THRESHOLD_PX && cfHasMoreBefore()) {
      cfPrependOlderChunk();
    }
    if (cashflowState.pinnedMonthKey || cashflowState.hoveredMonthKey) {
      cashflowState.hoveredMonthKey = null;
      cfClearPinnedMonth();
    }
    cfScheduleViewportUI();
  }, { passive: true });

  // Android Mobile touch isolation: do NOT hijack native horizontal momentum scrolling
  viewport.addEventListener('touchstart', (e) => {
    if (viewport.scrollWidth > viewport.clientWidth + 1) {
      e.stopPropagation();
    }
  }, { passive: true });
  viewport.addEventListener('touchmove', (e) => {
    if (viewport.scrollWidth > viewport.clientWidth + 1) {
      e.stopPropagation();
    }
  }, { passive: true });

  // Desktop Web: Mouse wheel (wheel DOWN = newer/right, wheel UP = older/left + lazy load)
  viewport.addEventListener('wheel', (e) => {
    const canScroll = viewport.scrollWidth > viewport.clientWidth + 1;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      if (e.deltaX < 0 && viewport.scrollLeft <= CASHFLOW_PREPEND_THRESHOLD_PX && cfHasMoreBefore()) {
        cfPrependOlderChunk();
      }
      return; // honor native horizontal trackpad swipe
    }
    if (!canScroll && !cfHasMoreBefore()) return;
    e.preventDefault();
    if (e.deltaY < 0 && viewport.scrollLeft <= CASHFLOW_PREPEND_THRESHOLD_PX && cfHasMoreBefore()) {
      cfPrependOlderChunk();
    }
    viewport.scrollLeft += e.deltaY;
    cfScheduleViewportUI();
  }, { passive: false });

  // Desktop Web: Mouse click-and-drag anywhere inside the chart viewport
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startScrollLeft = 0;
  let activePointerId = null;

  viewport.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (viewport.scrollWidth <= viewport.clientWidth + 1 && !cfHasMoreBefore()) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startScrollLeft = viewport.scrollLeft;
    activePointerId = e.pointerId;
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 6) {
      moved = true;
      viewport.classList.add('is-strip-dragging');
      cfHideTooltip();
    }
    if (moved) {
      e.preventDefault();
      if (dx > 0 && viewport.scrollLeft <= CASHFLOW_PREPEND_THRESHOLD_PX && cfHasMoreBefore()) {
        const beforeW = viewport.scrollWidth;
        const prepended = cfPrependOlderChunk();
        if (prepended) {
          startScrollLeft += (viewport.scrollWidth - beforeW);
        }
      }
      viewport.scrollLeft = startScrollLeft - dx;
      cfScheduleViewportUI();
    }
  });

  const endDrag = (e) => {
    if (!dragging || (e.pointerId !== undefined && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    viewport.classList.remove('is-strip-dragging');
    if (moved) {
      const swallowClick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      viewport.addEventListener('click', swallowClick, { capture: true, once: true });
      window.setTimeout(() => {
        viewport.removeEventListener('click', swallowClick, { capture: true });
      }, 60);
    }
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // Header navigation buttons
  prevBtn?.addEventListener('click', () => {
    const colW = cfGetColWidth(viewport);
    const step = Math.round(colW * 3);
    const noOverflow = viewport.scrollWidth <= viewport.clientWidth + 1;
    if ((viewport.scrollLeft <= CASHFLOW_PREPEND_THRESHOLD_PX || noOverflow) && cfHasMoreBefore()) {
      cfPrependOlderChunk();
    }
    const target = Math.max(0, viewport.scrollLeft - step);
    if (typeof viewport.scrollTo === 'function') {
      viewport.scrollTo({ left: target, behavior: 'smooth' });
    } else {
      viewport.scrollLeft = target;
    }
    window.setTimeout(() => cfUpdateViewportUI(), 260);
  });

  nextBtn?.addEventListener('click', () => {
    const colW = cfGetColWidth(viewport);
    const step = Math.round(colW * 3);
    const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const target = Math.min(maxScroll, viewport.scrollLeft + step);
    if (typeof viewport.scrollTo === 'function') {
      viewport.scrollTo({ left: target, behavior: 'smooth' });
    } else {
      viewport.scrollLeft = target;
    }
    window.setTimeout(() => cfUpdateViewportUI(), 260);
  });

  latestBtn?.addEventListener('click', () => {
    cfClearPinnedMonth();
    cfScrollToLatest({ smooth: true });
    window.setTimeout(() => cfUpdateViewportUI(), 300);
  });

  // Hover (Desktop fine pointer) & Tap/Click (pin toggle)
  track.addEventListener('pointerover', (e) => {
    if (!cfIsFinePointer() || dragging) return;
    const group = e.target.closest('.bar-group[data-month-key]');
    if (!group) return;
    cashflowState.hoveredMonthKey = group.dataset.monthKey;
    cfUpdateActiveClasses();
    cfShowTooltipForGroup(group);
  });

  track.addEventListener('pointerout', (e) => {
    if (!cfIsFinePointer()) return;
    if (!e.relatedTarget || !track.contains(e.relatedTarget) || !e.relatedTarget.closest?.('.bar-group[data-month-key]')) {
      cashflowState.hoveredMonthKey = null;
      cfUpdateActiveClasses();
      if (cashflowState.pinnedMonthKey) {
        const pinnedEl = track.querySelector(`.bar-group[data-month-key="${cashflowState.pinnedMonthKey}"]`);
        if (pinnedEl) cfShowTooltipForGroup(pinnedEl);
        else cfHideTooltip();
      } else {
        cfHideTooltip();
      }
    }
  });

  track.addEventListener('click', (e) => {
    const group = e.target.closest('.bar-group[data-month-key]');
    if (!group) return;
    const key = group.dataset.monthKey;
    if (cashflowState.pinnedMonthKey === key) {
      cfClearPinnedMonth();
    } else {
      cashflowState.pinnedMonthKey = key;
      cfUpdateActiveClasses();
      cfShowTooltipForGroup(group);
      cfUpdateFooterTotals(cashflowState.visibleKeys);
    }
  });

  track.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const group = e.target.closest('.bar-group[data-month-key]');
      if (!group) return;
      e.preventDefault();
      group.click();
    }
  });

  // Dismiss pinned tooltip on outside click or Escape
  document.addEventListener('click', (e) => {
    if (!cashflowState.pinnedMonthKey) return;
    if (e.target.closest('.bar-group[data-month-key]') || e.target.closest('#chartTooltip')) return;
    cfClearPinnedMonth();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && cashflowState.pinnedMonthKey) {
      cfClearPinnedMonth();
    }
  });

  // Responsive column sizing on resize/orientation change
  if (typeof ResizeObserver === 'function') {
    cashflowState.resizeObserver = new ResizeObserver(() => {
      const prevMax = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      const wasAtRight = prevMax - viewport.scrollLeft <= 12;
      cfApplyColWidth();
      if (wasAtRight) {
        viewport.scrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
      }
      cfScheduleViewportUI();
    });
    cashflowState.resizeObserver.observe(viewport);
  }
}

function renderBarChart(scopedTxns, options = {}) {
  cfBindControls();

  const targetId = state.selectedAccountId === 'all' ? null : String(state.selectedAccountId);
  const buckets = new Map();
  let earliest = null;

  for (const tx of scopedTxns) {
    const key = (tx.date || '').slice(0, 7);
    if (!cfParseMonthKey(key)) continue;
    if (!buckets.has(key)) buckets.set(key, { income: 0, expense: 0 });
    const entry = buckets.get(key);
    const amt = Number(tx.amount) || 0;

    if (tx.type === 'INCOME') {
      entry.income += amt;
      if (!earliest || cfCompareMonthKeys(key, earliest) < 0) earliest = key;
    } else if (tx.type === 'EXPENSE') {
      entry.expense += amt;
      if (!earliest || cfCompareMonthKeys(key, earliest) < 0) earliest = key;
    } else if (tx.type === 'TRANSFER' && targetId !== null) {
      if (tx.toAccountId && String(tx.toAccountId) === targetId) {
        entry.income += amt;
        if (!earliest || cfCompareMonthKeys(key, earliest) < 0) earliest = key;
      } else if (String(tx.accountId) === targetId) {
        entry.expense += amt;
        if (!earliest || cfCompareMonthKeys(key, earliest) < 0) earliest = key;
      }
    }
  }

  const latestMonth = cfGetCurrentMonthKey();
  const earliestMonth = earliest && cfCompareMonthKeys(earliest, latestMonth) <= 0 ? earliest : latestMonth;

  cashflowState.buckets = buckets;
  cashflowState.latestMonth = latestMonth;
  cashflowState.earliestMonth = earliestMonth;

  const scopeKey = String(state.selectedAccountId);
  const shouldReset = Boolean(
    options.reset ||
    !cashflowState.hasInitialized ||
    !cashflowState.loadedStartMonth ||
    cashflowState.lastAccountScope !== scopeKey
  );

  cashflowState.lastAccountScope = scopeKey;
  if (shouldReset) {
    cashflowState.loadedStartMonth = cfAddMonths(latestMonth, -(CASHFLOW_CHUNK_SIZE - 1));
    cashflowState.pinnedMonthKey = null;
    cashflowState.hoveredMonthKey = null;
    cfHideTooltip();
  }

  const track = $('barGroups');
  const viewport = $('cfViewport');
  if (!track || !viewport) return;

  cfApplyColWidth();
  const keys = cfRangeMonthKeys(cashflowState.loadedStartMonth, cashflowState.latestMonth);

  // Use initial ceiling for first paint from these keys so heights look accurate immediately
  let initialMax = 0;
  for (const k of keys) {
    const e = buckets.get(k);
    if (!e) continue;
    if (e.income > initialMax) initialMax = e.income;
    if (e.expense > initialMax) initialMax = e.expense;
  }
  const initialCeiling = cfComputeNiceCeiling(initialMax);
  cashflowState.currentCeiling = initialCeiling;
  cfUpdateYAxisLabels(initialCeiling);
  track.innerHTML = cfBuildTrackMarkup(keys, initialCeiling);

  const prevScrollLeft = viewport.scrollLeft;
  cashflowState.hasInitialized = true;

  if (shouldReset) {
    viewport.scrollLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  } else {
    viewport.scrollLeft = Math.min(prevScrollLeft, Math.max(0, viewport.scrollWidth - viewport.clientWidth));
  }

  cfUpdateViewportUI({ forceCeiling: true });
}

function getCategoryPeriodLabel(period) {
  if (period === 'last_month') return 'Last month';
  if (period === 'this_year') return 'This year';
  return 'This month';
}

function matchesCategoryPeriod(dateStr, period) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || ''));
  if (!m) return false;
  const txYear = Number(m[1]);
  const txMonth = Number(m[2]); // 1..12
  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth() + 1; // 1..12

  if (period === 'last_month') {
    const prevYear = curMonth === 1 ? curYear - 1 : curYear;
    const prevMonth = curMonth === 1 ? 12 : curMonth - 1;
    return txYear === prevYear && txMonth === prevMonth;
  }
  if (period === 'this_year') {
    return txYear === curYear;
  }
  return txYear === curYear && txMonth === curMonth;
}

function renderDonutChart(scopedTxns) {
  const period = $('category-period-filter')?.value || state.categoryPeriod || 'this_month';
  state.categoryPeriod = period;
  const targetId = state.selectedAccountId === 'all' ? null : String(state.selectedAccountId);
  const byCategory = new Map();
  let totalSpent = 0;

  for (const tx of scopedTxns) {
    if (!matchesCategoryPeriod(tx.date, period)) continue;
    const isOutflow = tx.type === 'EXPENSE' ||
      (tx.type === 'TRANSFER' && targetId !== null && String(tx.accountId) === targetId);
    if (!isOutflow) continue;

    const cat = tx.category || 'Other';
    const amt = Number(tx.amount) || 0;
    const prev = byCategory.get(cat);
    if (prev) {
      prev.val += amt;
    } else {
      byCategory.set(cat, { cat, catId: tx.categoryId ? String(tx.categoryId) : null, val: amt });
    }
    totalSpent += amt;
  }

  const rankMap = new Map();
  sortCategories(state.categories).forEach((c, idx) => {
    rankMap.set(String(c.id), idx);
  });

  const sortedEntries = Array.from(byCategory.values()).sort((a, b) => {
    if (b.val !== a.val) return b.val - a.val;
    const ra = a.catId && rankMap.has(a.catId) ? rankMap.get(a.catId) : Number.MAX_SAFE_INTEGER;
    const rb = b.catId && rankMap.has(b.catId) ? rankMap.get(b.catId) : Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
  const donut = $('donutChart');
  const legend = $('categoryLegend');
  $('donutTotal').textContent = formatCompactCurrency(totalSpent);

  if (sortedEntries.length === 0 || totalSpent <= 0) {
    if (donut) donut.style.background = 'var(--panel2)';
    const label = getCategoryPeriodLabel(period);
    if (legend) legend.innerHTML = `<div class="category-item category-empty"><span>No expenses in ${escapeHtml(label)}</span></div>`;
    return;
  }

  // Prefer exact categoryId match; fall back to expense-type category name match
  // so income categories with shared names (e.g. "Other") never override expense colors.
  const colorById = new Map();
  const colorByExpenseName = new Map();
  for (const c of state.categories) {
    if (!c?.color) continue;
    colorById.set(String(c.id), c.color);
    const label = `${c.icon ? c.icon + ' ' : ''}${c.name}`.trim();
    const isExpense = String(c.type || 'expense').toLowerCase() !== 'income';
    if (isExpense || !colorByExpenseName.has(label)) {
      colorByExpenseName.set(label, c.color);
    }
  }

  let displayEntries = sortedEntries;
  if (sortedEntries.length > 6) {
    const head = sortedEntries.slice(0, 5);
    const tailVal = sortedEntries.slice(5).reduce((sum, item) => sum + item.val, 0);
    displayEntries = [...head, { cat: 'Other', catId: null, val: tailVal, isTail: true }];
  }

  const themeSlices = getActiveChartPalette().slices;

  let accPct = 0;
  const segments = displayEntries.map((item, idx) => {
    const isLast = idx === displayEntries.length - 1;
    const pct = (item.val / totalSpent) * 100;
    const start = accPct;
    const end = isLast ? 100 : accPct + pct;
    accPct = end;
    const color = sanitizeColor(themeSlices[idx % themeSlices.length], DONUT_COLORS[idx % DONUT_COLORS.length]);
    return { cat: item.cat, val: item.val, pct, color, stop: `${color} ${start.toFixed(2)}% ${end.toFixed(2)}%` };
  });

  if (donut) {
    donut.style.background = `conic-gradient(${segments.map((s) => s.stop).join(', ')})`;
  }

  if (legend) {
    legend.innerHTML = segments.map((s) => `
      <div class="category-item">
        <span class="category-color" style="background-color:${escapeHtml(s.color)}"></span>
        <span title="${escapeHtml(s.cat)}">${escapeHtml(s.cat)}</span>
        <strong>${Math.round(s.pct)}%</strong>
      </div>
    `).join('');
  }
}

function updateHistoryWalletFilterLabel(accounts = getEffectiveAccounts()) {
  const labelEl = $('history-wallet-filter-label');
  if (!labelEl) return;
  const selected = state.historyWalletIds;
  if (!selected.length || (accounts.length > 0 && selected.length >= accounts.length)) {
    labelEl.textContent = 'All Wallets';
    return;
  }
  if (selected.length === 1) {
    const match = accounts.find((a) => String(a.id) === String(selected[0]));
    labelEl.textContent = match ? match.name : '1 Wallet';
    return;
  }
  labelEl.textContent = `${selected.length} Wallets`;
}

function renderHistoryWalletPopover(accounts = getEffectiveAccounts()) {
  const popover = $('history-wallet-popover');
  if (!popover) return;
  const selectedSet = new Set(state.historyWalletIds.map(String));
  const allSelected = selectedSet.size === 0 || (accounts.length > 0 && selectedSet.size >= accounts.length);

  const allOptionHtml = `
    <label class="history-wallet-option">
      <input type="checkbox" data-wallet-filter="all" ${allSelected ? 'checked' : ''} />
      <span>All Wallets</span>
    </label>
  `;

  const walletOptionsHtml = accounts.map((acc) => {
    const idStr = String(acc.id);
    const checked = !allSelected && selectedSet.has(idStr);
    return `
      <label class="history-wallet-option">
        <input type="checkbox" data-wallet-filter="${escapeHtml(idStr)}" ${checked ? 'checked' : ''} />
        <span class="history-wallet-dot" style="background:${sanitizeColor(acc.color)}"></span>
        <span>${escapeHtml(acc.name)}</span>
      </label>
    `;
  }).join('');

  popover.innerHTML = accounts.length
    ? `${allOptionHtml}<div class="history-wallet-divider"></div>${walletOptionsHtml}`
    : allOptionHtml;

  updateHistoryWalletFilterLabel(accounts);
}

function positionHistoryWalletPopover() {
  const popover = $('history-wallet-popover');
  const btn = $('history-wallet-filter-btn');
  if (!popover || !btn || popover.classList.contains('hidden')) return;
  const rect = btn.getBoundingClientRect();
  const popWidth = Math.max(224, popover.offsetWidth || 224);
  const left = Math.min(
    Math.max(12, rect.right - popWidth),
    Math.max(12, window.innerWidth - popWidth - 12)
  );
  const top = Math.min(rect.bottom + 8, Math.max(12, window.innerHeight - 270));
  popover.style.left = `${left}px`;
  popover.style.top = `${top}px`;
}

function toggleHistoryWalletPopover(forceOpen) {
  const popover = $('history-wallet-popover');
  const btn = $('history-wallet-filter-btn');
  if (!popover || !btn) return;
  const shouldOpen = forceOpen !== undefined ? forceOpen : popover.classList.contains('hidden');
  popover.classList.toggle('hidden', !shouldOpen);
  btn.setAttribute('aria-expanded', shouldOpen ? 'true' : 'false');
  if (shouldOpen) {
    requestAnimationFrame(positionHistoryWalletPopover);
  }
}

function getFilteredHistoryTransactions(scopedTxnsInput) {
  const scopedTxns = scopedTxnsInput || getScopedTransactions(getEffectiveTransactions());
  const query = ($('searchInput')?.value || '').trim().toLowerCase();
  const typeFilter = $('typeFilter')?.value || 'all';
  const selectedWalletIds = state.historyWalletIds.map(String);

  const filtered = scopedTxns.filter((tx) => {
    if (selectedWalletIds.length > 0) {
      const fromMatch = selectedWalletIds.includes(String(tx.accountId));
      const toMatch = tx.toAccountId != null && selectedWalletIds.includes(String(tx.toAccountId));
      if (!fromMatch && !toMatch) return false;
    }
    if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
    if (!query) return true;
    return (
      (tx.description || '').toLowerCase().includes(query) ||
      (tx.category || '').toLowerCase().includes(query) ||
      (tx.accountName || '').toLowerCase().includes(query) ||
      (tx.toAccountName || '').toLowerCase().includes(query)
    );
  });

  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransfer = 0;
  for (const tx of filtered) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'INCOME') totalIncome += amt;
    else if (tx.type === 'EXPENSE') totalExpense += amt;
    else if (tx.type === 'TRANSFER') totalTransfer += amt;
  }

  return {
    filtered,
    query,
    typeFilter,
    selectedWalletIds,
    totalIncome,
    totalExpense,
    totalTransfer,
    netFlow: totalIncome - totalExpense
  };
}

function renderTransactionsTable(scopedTxns) {
  const stats = getFilteredHistoryTransactions(scopedTxns);
  const { filtered } = stats;

  const tbody = $('transactionRows');
  const mobileFeed = $('tx-mobile-feed');
  const emptyState = $('emptyState');
  const paginationEl = $('tx-pagination');
  const showMoreBtn = $('tx-show-more-btn');
  const visibleRows = filtered.slice(0, state.visibleTxLimit);

  $('transactionCount').textContent = filtered.length > visibleRows.length
    ? `Showing ${visibleRows.length} of ${filtered.length} transactions`
    : `Showing ${filtered.length} transaction${filtered.length === 1 ? '' : 's'}`;

  if (filtered.length === 0) {
    tbody.innerHTML = '';
    if (mobileFeed) mobileFeed.innerHTML = '';
    emptyState.classList.remove('hidden');
    paginationEl?.classList.add('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  tbody.innerHTML = visibleRows.map((tx) => {
    const typeLower = (tx.type || 'EXPENSE').toLowerCase();
    const icon = tx.type === 'INCOME' ? '↙' : tx.type === 'TRANSFER' ? '⇄' : '↗';
    const sign = tx.type === 'INCOME' ? '+' : tx.type === 'TRANSFER' ? '' : '-';
    const accountLabel = tx.type === 'TRANSFER' && tx.toAccountName
      ? `${tx.accountName} → ${tx.toAccountName}`
      : (tx.accountName || 'Wallet');

    return `
      <tr data-open-tx="${escapeHtml(String(tx.id))}">
        <td>
          <div class="transaction-name">
            <span class="transaction-icon ${escapeHtml(typeLower)}">${icon}</span>
            <span title="${escapeHtml(tx.description)}">${escapeHtml(tx.description)}${tx.isPending ? ' <em class="muted">(pending)</em>' : ''}</span>
          </div>
        </td>
        <td class="amount-cell ${escapeHtml(typeLower)}">${sign}${formatCurrency(tx.amount)}</td>
        <td>${escapeHtml(accountLabel)}</td>
        <td><span class="category-pill">${escapeHtml(tx.category || 'General')}</span></td>
        <td>${escapeHtml(formatDate(tx.date))}</td>
        <td><span class="type-label ${escapeHtml(typeLower)}">${escapeHtml(tx.type)}</span></td>
        <td>
          <button type="button" class="row-menu" data-delete-tx="${escapeHtml(String(tx.id))}" data-pending="${tx.isPending ? '1' : '0'}" title="Delete transaction" aria-label="Delete transaction">×</button>
        </td>
      </tr>
    `;
  }).join('');

  if (mobileFeed) {
    const todayIso = getLocalIsoDate(0);
    const yesterdayIso = getLocalIsoDate(-1);
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];

    const calcTotals = (list) => {
      let inc = 0;
      let exp = 0;
      for (const tx of list) {
        const t = String(tx.type || '').toUpperCase();
        if (t === 'INCOME') inc += Number(tx.amount || 0);
        else if (t === 'EXPENSE') exp += Number(tx.amount || 0);
      }
      return { inc, exp, net: inc - exp };
    };

    const renderBreakdown = ({ inc, exp, net }) => {
      const netCls = net > 0 ? 'income' : net < 0 ? 'expense' : '';
      const netSign = net > 0 ? '+' : net < 0 ? '-' : '';
      return `
        <span class="tx-breakdown-pills">
          <span class="tx-bd-inc">+${formatCurrency(inc)}</span>
          <span class="tx-bd-sep">·</span>
          <span class="tx-bd-exp">-${formatCurrency(exp)}</span>
          <span class="tx-bd-sep">·</span>
          <span class="tx-bd-net ${netCls}">Net ${netSign}${formatCurrency(Math.abs(net))}</span>
        </span>
      `;
    };

    const formatGroupHeading = (iso) => {
      if (iso === todayIso) return 'Today';
      if (iso === yesterdayIso) return 'Yesterday';
      return formatDate(iso);
    };

    // Precompute Year & Month totals from the full filtered set (excluding transfers)
    const yearTotals = new Map();
    const monthTotals = new Map();
    for (const tx of filtered) {
      const dateStr = String(tx.date || tx.occurred_at || '').slice(0, 10);
      const yKey = /^\d{4}/.test(dateStr) ? dateStr.slice(0, 4) : 'Unknown';
      const mKey = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : `${yKey}-00`;
      if (!yearTotals.has(yKey)) yearTotals.set(yKey, []);
      yearTotals.get(yKey).push(tx);
      if (!monthTotals.has(mKey)) monthTotals.set(mKey, []);
      monthTotals.get(mKey).push(tx);
    }

    // Group visibleRows hierarchically: Year -> Month -> Day
    const tree = new Map();
    for (const tx of visibleRows) {
      const dateStr = String(tx.date || tx.occurred_at || '').slice(0, 10) || 'unknown';
      const yKey = /^\d{4}/.test(dateStr) ? dateStr.slice(0, 4) : 'Unknown';
      const mKey = /^\d{4}-\d{2}/.test(dateStr) ? dateStr.slice(0, 7) : `${yKey}-00`;
      if (!tree.has(yKey)) tree.set(yKey, new Map());
      const mMap = tree.get(yKey);
      if (!mMap.has(mKey)) mMap.set(mKey, new Map());
      const dMap = mMap.get(mKey);
      if (!dMap.has(dateStr)) dMap.set(dateStr, []);
      dMap.get(dateStr).push(tx);
    }

    const formatMonthLabel = (mKey) => {
      const parts = mKey.split('-');
      const y = parts[0];
      const mIdx = Number(parts[1]) - 1;
      if (mIdx >= 0 && mIdx < 12) return `${monthNames[mIdx]} ${y}`;
      return y;
    };

    mobileFeed.innerHTML = Array.from(tree.entries()).map(([yKey, mMap]) => {
      const yTot = calcTotals(yearTotals.get(yKey) || []);
      const monthsHtml = Array.from(mMap.entries()).map(([mKey, dMap]) => {
        const mTot = calcTotals(monthTotals.get(mKey) || []);
        const daysHtml = Array.from(dMap.entries()).map(([dateKey, items]) => {
          const dayTot = calcTotals(items);
          const showDayNet = items.length >= 2 && dayTot.net !== 0;
          const netClass = dayTot.net > 0 ? 'income' : dayTot.net < 0 ? 'expense' : '';
          const netText = showDayNet
            ? `${dayTot.net > 0 ? '+' : '-'}${formatCurrency(Math.abs(dayTot.net))}`
            : '';

          const rowsHtml = items.map((tx) => {
            const typeLower = (tx.type || 'EXPENSE').toLowerCase();
            const icon = tx.type === 'INCOME' ? '↙' : tx.type === 'TRANSFER' ? '⇄' : '↗';
            const sign = tx.type === 'INCOME' ? '+' : tx.type === 'TRANSFER' ? '' : '-';
            const meta = tx.type === 'TRANSFER' && tx.toAccountName
              ? `${tx.accountName} → ${tx.toAccountName}`
              : `${tx.accountName || 'Wallet'} · ${tx.category || 'General'}`;
            return `
              <button type="button" class="tx-mobile-row" data-open-tx="${escapeHtml(String(tx.id))}">
                <span class="transaction-icon ${escapeHtml(typeLower)}">${icon}</span>
                <span class="tx-mobile-row-copy">
                  <span class="tx-mobile-row-title">${escapeHtml(tx.description)}</span>
                  <span class="tx-mobile-row-meta">${escapeHtml(meta)}</span>
                </span>
                <span class="tx-mobile-row-amount ${escapeHtml(typeLower)}">${sign}${formatCurrency(tx.amount)}</span>
              </button>
            `;
          }).join('');

          return `
            <div class="tx-day-group" data-day="${escapeHtml(dateKey)}" data-tx-count="${items.length}">
              <div class="tx-day-head">
                <span>${escapeHtml(formatGroupHeading(dateKey))}</span>
                ${netText ? `<span class="tx-day-net ${netClass}">${netText}</span>` : ''}
              </div>
              ${rowsHtml}
            </div>
          `;
        }).join('');

        return `
          <div class="tx-month-group" data-month="${escapeHtml(mKey)}">
            <div class="tx-month-head">
              <span class="tx-month-label">${escapeHtml(formatMonthLabel(mKey))}</span>
              ${renderBreakdown(mTot)}
            </div>
            ${daysHtml}
          </div>
        `;
      }).join('');

      return `
        <div class="tx-year-group" data-year="${escapeHtml(yKey)}">
          <div class="tx-year-head">
            <span class="tx-year-label">${escapeHtml(yKey)}</span>
            ${renderBreakdown(yTot)}
          </div>
          ${monthsHtml}
        </div>
      `;
    }).join('');
  }

  if (paginationEl && showMoreBtn) {
    const hasMore = filtered.length > visibleRows.length;
    paginationEl.classList.toggle('hidden', !hasMore);
    if (hasMore) {
      showMoreBtn.textContent = `Show more (${visibleRows.length} of ${filtered.length} shown)`;
    }
  }
}

// Safe Left-to-Right Pocket Calculator Evaluator (NO BODMAS, NO eval / Function)
function safeEvalArithmetic(expr) {
  const cleaned = String(expr || '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').trim();
  if (!cleaned) return null;
  const tokens = cleaned.match(/(\d+(?:\.\d+)?|\.\d+|[+\-*/])/g);
  if (!tokens || tokens.length === 0) return null;
  // Strip trailing operators cleanly
  while (tokens.length && /^[+\-*/]$/.test(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  if (!tokens.length) return null;

  let acc = Number(tokens[0]);
  if (!Number.isFinite(acc)) return null;

  for (let i = 1; i + 1 < tokens.length; i += 2) {
    const op = tokens[i];
    const rhs = Number(tokens[i + 1]);
    if (!Number.isFinite(rhs)) return null;
    if (op === '+') acc += rhs;
    else if (op === '-') acc -= rhs;
    else if (op === '*') acc *= rhs;
    else if (op === '/') {
      if (rhs === 0) return null;
      acc /= rhs;
    } else {
      return null;
    }
    if (!Number.isFinite(acc)) return null;
  }

  return Math.max(0, Math.round(acc * 100) / 100);
}

function formatExprDisplay(expr) {
  return String(expr || '')
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/\+/g, ' + ')
    .replace(/-/g, ' − ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatKeypadDisplay(raw) {
  if (!raw || raw === '.') return '₹0';
  const hasDot = raw.includes('.');
  const [intPart, decPart = ''] = raw.split('.');
  const formattedInt = new Intl.NumberFormat('en-IN').format(Number(intPart || 0));
  return hasDot ? `₹${formattedInt}.${decPart}` : `₹${formattedInt}`;
}

function updateTxSubmitButtonLabel() {
  const submitBtn = $('tx-submit-btn');
  if (!submitBtn || state.isSavingTransaction) return;
  const type = String($('transactionType')?.value || 'EXPENSE').toUpperCase();
  const verb = state.editingTxId ? 'Update' : 'Save';
  const typeLabel = type === 'INCOME' ? 'Income' : type === 'TRANSFER' ? 'Transfer' : 'Expense';
  const amt = Number($('transactionAmount')?.value || 0);
  const amtPart = Number.isFinite(amt) && amt > 0 ? ` ${formatKeypadDisplay(String(amt))}` : '';
  submitBtn.innerHTML = `${verb} ${typeLabel}${amtPart} <span>→</span>`;
}

function setKeypadAmount(raw) {
  const str = String(raw || '');
  state.keypadValue = str;
  const hasOp = /[+\-*/]/.test(str);
  const exprEl = $('tx-amount-expr');
  const display = $('tx-amount-display');
  const input = $('transactionAmount');

  if (hasOp) {
    const preview = safeEvalArithmetic(str);
    if (exprEl) {
      exprEl.textContent = formatExprDisplay(str);
      exprEl.classList.remove('hidden');
    }
    if (display) {
      display.textContent = preview !== null ? formatKeypadDisplay(String(preview)) : '₹0';
    }
    if (input) {
      input.value = preview !== null && preview > 0 ? String(preview) : '';
    }
  } else {
    if (exprEl) {
      exprEl.textContent = '';
      exprEl.classList.add('hidden');
    }
    if (display) display.textContent = formatKeypadDisplay(str);
    if (input) input.value = str;
  }
  updateTxSubmitButtonLabel();
}

function toggleKeypad(forceOpen) {
  const keypad = $('tx-keypad');
  const hint = $('tx-amount-hint');
  if (!keypad) return;
  const shouldOpen = forceOpen !== undefined ? forceOpen : keypad.classList.contains('hidden');
  keypad.classList.toggle('hidden', !shouldOpen);
  if (hint) hint.classList.toggle('hidden', shouldOpen);
}

function handleKeypadInput(key) {
  triggerHaptic(8);
  let next = String(state.keypadValue || '');

  if (key === '=' || key === 'done') {
    if (/[+\-*/]/.test(next)) {
      const evaluated = safeEvalArithmetic(next);
      if (evaluated !== null) {
        setKeypadAmount(evaluated > 0 ? String(evaluated) : '');
      }
    }
    if (key === 'done') toggleKeypad(false);
    return;
  }

  if (key === 'backspace') {
    next = next.slice(0, -1);
  } else if (key === 'clear') {
    next = '';
  } else if (/^[+\-*/]$/.test(key)) {
    if (!next) return;
    if (/[+\-*/]$/.test(next)) {
      next = next.slice(0, -1) + key;
    } else {
      next = next + key;
    }
  } else if (key === '.') {
    const parts = next.split(/[+\-*/]/);
    const lastPart = parts[parts.length - 1] || '';
    if (lastPart.includes('.')) return;
    next = lastPart === '' ? `${next}0.` : `${next}.`;
  } else if (/^\d$/.test(key)) {
    const parts = next.split(/[+\-*/]/);
    const lastPart = parts[parts.length - 1] || '';
    const [, dec = ''] = lastPart.split('.');
    if (lastPart.includes('.') && dec.length >= 2) return;
    if (lastPart === '0') {
      next = next.slice(0, -1) + key;
    } else if (next.length < 28) {
      next = next + key;
    }
  } else {
    return;
  }

  setKeypadAmount(next);
}

// Transaction Modal
const CATEGORY_ORDER_KEY = 'yoriko_category_order';

const CURATED_CATEGORY_COLORS = [
  '#D92B2B',
  '#10B981',
  '#3B82F6',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#14B8A6',
  '#64748B'
];

function isOtherCategory(cat) {
  return String(cat?.name || '').trim().toLowerCase() === 'other';
}

function readCategoryOrderMap() {
  const parsed = readObjectJson(CATEGORY_ORDER_KEY);
  return parsed || {};
}

function writeCategoryOrderMap(orderMap) {
  writeJson(CATEGORY_ORDER_KEY, orderMap);
}

function getCategorySortOrder(cat, orderMap) {
  const idStr = String(cat?.id || '');
  if (typeof cat?.sort_order === 'number' && Number.isFinite(cat.sort_order)) {
    return cat.sort_order;
  }
  const saved = orderMap[idStr];
  if (typeof saved === 'number' && Number.isFinite(saved)) {
    return saved;
  }
  return null;
}

/**
 * Shared category sorter used everywhere categories render:
 * - Any category named "Other" (case-insensitive trimmed) ALWAYS sorts last.
 * - Remaining categories sort by saved numeric sort_order, falling back to alphabetical.
 */
function sortCategories(list) {
  if (!Array.isArray(list)) return [];
  const orderMap = readCategoryOrderMap();
  return [...list].sort((a, b) => {
    const aOther = isOtherCategory(a) ? 1 : 0;
    const bOther = isOtherCategory(b) ? 1 : 0;
    if (aOther !== bOther) return aOther - bOther;

    const aOrder = getCategorySortOrder(a, orderMap);
    const bOrder = getCategorySortOrder(b, orderMap);
    if (aOrder !== null && bOrder !== null && aOrder !== bOrder) {
      return aOrder - bOrder;
    }
    if (aOrder !== null && bOrder === null) return -1;
    if (aOrder === null && bOrder !== null) return 1;

    const cmp = String(a?.name || '').localeCompare(String(b?.name || ''), undefined, { sensitivity: 'base' });
    if (cmp !== 0) return cmp;
    const aType = String(a?.type || 'expense').toLowerCase() === 'income' ? 1 : 0;
    const bType = String(b?.type || 'expense').toLowerCase() === 'income' ? 1 : 0;
    return aType - bType;
  });
}

let catOrderSyncWarned = false;

async function persistCategoryOrder(orderedList) {
  const sorted = sortCategories(
    orderedList.map((cat, idx) => ({
      ...cat,
      sort_order: isOtherCategory(cat) ? 999999 : idx
    }))
  );

  // Normalize sequential indices for non-"Other" items
  const orderMap = readCategoryOrderMap();
  let seq = 0;
  const updates = [];
  for (const cat of sorted) {
    const nextOrder = isOtherCategory(cat) ? 999999 : seq++;
    orderMap[String(cat.id)] = nextOrder;
    updates.push({ id: cat.id, sort_order: nextOrder });
  }
  writeCategoryOrderMap(orderMap);

  // Apply immediately in memory for instant UI feedback
  state.categories = state.categories.map((cat) => {
    const idStr = String(cat.id);
    if (Object.prototype.hasOwnProperty.call(orderMap, idStr)) {
      return { ...cat, sort_order: orderMap[idStr] };
    }
    return cat;
  });

  renderCategoryModalList();
  const currentTxType = $('transactionType')?.value;
  if (currentTxType === 'EXPENSE' || currentTxType === 'INCOME') {
    populateCategorySelect(currentTxType, $('transactionCategory')?.value || null);
  }
  renderDonutChart(getScopedTransactions(getEffectiveTransactions()));

  // Best-effort remote sync to Supabase public.categories (safely ignores missing sort_order column)
  if (!isSupabaseConfigured || !navigator.onLine || catOrderSyncWarned) return;
  const userId = getCurrentUserId();
  if (!userId) return;

  try {
    for (const u of updates) {
      const { error } = await supabase
        .from('categories')
        .update({ sort_order: u.sort_order })
        .eq('id', u.id)
        .eq('user_id', userId);
      if (error) {
        const code = String(error.code || '');
        const msg = String(error.message || '').toLowerCase();
        if (code === '42703' || code === 'PGRST204' || msg.includes('sort_order')) {
          catOrderSyncWarned = true;
          return;
        }
        return;
      }
    }
  } catch {
    // Offline or schema mismatch — local order remains safely persisted
  }
}

function animateCategoryFlip(prevPositions, movedId) {
  const listEl = $('category-list');
  if (!listEl || !prevPositions || !prevPositions.size) return;
  const rows = Array.from(listEl.querySelectorAll('.category-row[data-cat-id]'));
  const toAnimate = [];
  for (const row of rows) {
    const id = row.dataset.catId;
    const prevTop = prevPositions.get(id);
    if (prevTop === undefined) continue;
    const nextTop = row.getBoundingClientRect().top;
    const deltaY = prevTop - nextTop;
    if (Math.abs(deltaY) < 0.5) continue;
    row.style.transition = 'none';
    row.style.transform = `translateY(${deltaY}px)`;
    toAnimate.push(row);
  }
  if (!toAnimate.length) return;
  // Force reflow so the browser registers the inverted positions
  void listEl.offsetHeight;
  requestAnimationFrame(() => {
    for (const row of toAnimate) {
      row.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      row.style.transform = 'translateY(0)';
      if (movedId && row.dataset.catId === String(movedId)) {
        row.classList.remove('is-flip-flash');
        void row.offsetWidth;
        row.classList.add('is-flip-flash');
      }
      const cleanup = () => {
        row.style.transition = '';
        row.style.transform = '';
      };
      setTimeout(cleanup, 260);
    }
  });
}

function captureCategoryPositions() {
  const listEl = $('category-list');
  const map = new Map();
  if (!listEl) return map;
  listEl.querySelectorAll('.category-row[data-cat-id]').forEach((row) => {
    map.set(row.dataset.catId, row.getBoundingClientRect().top);
  });
  return map;
}

function moveCategoryInOrder(categoryId, direction) {
  const sorted = sortCategories(state.categories);
  const movable = sorted.filter((c) => !isOtherCategory(c));
  const pinned = sorted.filter((c) => isOtherCategory(c));
  const idx = movable.findIndex((c) => String(c.id) === String(categoryId));
  if (idx < 0) return;
  const nextIdx = idx + direction;
  if (nextIdx < 0 || nextIdx >= movable.length) return;
  const prevPositions = captureCategoryPositions();
  const [moved] = movable.splice(idx, 1);
  movable.splice(nextIdx, 0, moved);
  triggerHaptic(8);
  void persistCategoryOrder([...movable, ...pinned]);
  animateCategoryFlip(prevPositions, categoryId);
}

function reorderCategoryRelative(draggedId, targetId, placeAfter) {
  if (!draggedId || !targetId || String(draggedId) === String(targetId)) return;
  const sorted = sortCategories(state.categories);
  const movable = sorted.filter((c) => !isOtherCategory(c));
  const pinned = sorted.filter((c) => isOtherCategory(c));
  const fromIdx = movable.findIndex((c) => String(c.id) === String(draggedId));
  if (fromIdx < 0) return;
  const prevPositions = captureCategoryPositions();
  const [moved] = movable.splice(fromIdx, 1);
  let toIdx = movable.findIndex((c) => String(c.id) === String(targetId));
  if (toIdx < 0) return;
  if (placeAfter) toIdx += 1;
  movable.splice(toIdx, 0, moved);
  triggerHaptic(10);
  void persistCategoryOrder([...movable, ...pinned]);
  animateCategoryFlip(prevPositions, draggedId);
}

function getCategoriesForType(type) {
  const lower = String(type || 'expense').toLowerCase() === 'income' ? 'income' : 'expense';
  return sortCategories(state.categories.filter((c) => String(c.type || 'expense').toLowerCase() === lower));
}

function getMergedCategories(type) {
  return getCategoriesForType(type).map((c) => (c.icon ? `${c.icon} ${c.name}` : c.name));
}

function populateCategorySelect(type, selectValue = null) {
  const select = $('transactionCategory');
  if (!select) return;
  const list = getCategoriesForType(type);
  select.innerHTML = list
    .map((c) => {
      const label = c.icon ? `${c.icon} ${c.name}` : c.name;
      return `<option value="${escapeHtml(c.id)}">${escapeHtml(label)}</option>`;
    })
    .join('');
  if (selectValue) {
    const matchById = list.find((c) => String(c.id) === String(selectValue));
    const matchByLabel = list.find((c) => `${c.icon ? c.icon + ' ' : ''}${c.name}`.trim() === String(selectValue).trim());
    if (matchById) select.value = String(matchById.id);
    else if (matchByLabel) select.value = String(matchByLabel.id);
  }
  syncCustomSelect(select);
}

function renderDescriptionChips() {
  const wrap = $('tx-desc-chips');
  if (!wrap) return;
  const txns = getEffectiveTransactions()
    .slice()
    .sort((a, b) => new Date(b.occurred_at || b.date || 0) - new Date(a.occurred_at || a.date || 0));

  const map = new Map();
  txns.forEach((tx, idx) => {
    const raw = String(tx.description || '').trim();
    if (!raw || raw.toLowerCase() === 'transfer') return;
    const key = raw.toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { label: raw, count: 1, firstIdx: idx, categoryId: tx.category_id || null });
    } else {
      existing.count += 1;
    }
  });

  if (map.size === 0) {
    wrap.innerHTML = '';
    wrap.classList.add('hidden');
    return;
  }

  const all = Array.from(map.values());
  // Top 3 most recent unique descriptions first
  const recent = all.slice().sort((a, b) => a.firstIdx - b.firstIdx).slice(0, 3);
  const pickedKeys = new Set(recent.map((r) => r.label.toLowerCase()));
  // Fill remaining up to 6 with most frequently used (tie-broken by recency)
  const frequent = all
    .filter((r) => !pickedKeys.has(r.label.toLowerCase()))
    .sort((a, b) => (b.count - a.count) || (a.firstIdx - b.firstIdx))
    .slice(0, Math.max(0, 6 - recent.length));

  const suggestions = [...recent, ...frequent];
  wrap.innerHTML = suggestions
    .map((s) => `<button type="button" class="tx-desc-chip" data-desc-chip="${escapeHtml(s.label)}" data-desc-cat="${escapeHtml(s.categoryId || '')}">${escapeHtml(s.label)}</button>`)
    .join('');
  wrap.classList.remove('hidden');
  requestAnimationFrame(() => updateStripOverflowMask(wrap));
}

function renderTxWalletStrip(stripEl, accounts, selectedId) {
  if (!stripEl) return;
  if (accounts.length === 0) {
    stripEl.innerHTML = '<span class="muted" style="font-size:11px;padding:6px 2px;">No other wallet available</span>';
    return;
  }

  stripEl.innerHTML = accounts.map((a) => {
    const isActive = String(selectedId) === String(a.id);
    const color = sanitizeColor(a.color, '#30d158');
    return `
      <button type="button" class="tx-wallet-chip ${isActive ? 'active' : ''}" data-tx-wallet-id="${escapeHtml(a.id)}" role="radio" aria-checked="${isActive}" style="--chip-color:${color}">
        <span class="tx-wallet-chip-dot"></span>
        <span class="tx-wallet-chip-copy">
          <strong>${escapeHtml(a.name)}</strong>
          <span>${formatCurrency(a.currentBalance)}</span>
        </span>
      </button>
    `;
  }).join('');

  requestAnimationFrame(() => {
    updateStripOverflowMask(stripEl);
    const activeChip = stripEl.querySelector('.tx-wallet-chip.active');
    if (activeChip) {
      activeChip.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
    }
  });
}

function populateTransactionAccounts(preselectAccountId, preselectToAccountId = null) {
  const accounts = getEffectiveAccounts();
  const srcInput = $('tx-account');
  const srcStrip = $('tx-account-strip');
  if (!srcInput || !srcStrip) return;

  const selectedId = (preselectAccountId && accounts.some((a) => String(a.id) === String(preselectAccountId)))
    ? String(preselectAccountId)
    : (accounts[0]?.id ? String(accounts[0].id) : '');

  srcInput.value = selectedId;
  renderTxWalletStrip(srcStrip, accounts, selectedId);
  populateDestinationAccounts(preselectToAccountId);
}

function populateDestinationAccounts(preselectToAccountId = null) {
  const accounts = getEffectiveAccounts();
  const srcId = String($('tx-account')?.value || '');
  const dstInput = $('tx-to-account');
  const dstStrip = $('tx-to-account-strip');
  if (!dstInput || !dstStrip) return;

  const others = accounts.filter((a) => String(a.id) !== srcId);
  const currentDst = String(preselectToAccountId || dstInput.value || '');
  const selectedDst = (currentDst && others.some((a) => String(a.id) === currentDst))
    ? currentDst
    : (others[0]?.id ? String(others[0].id) : '');

  dstInput.value = selectedDst;
  renderTxWalletStrip(dstStrip, others, selectedDst);
}

function setTransactionType(type, categorySelectValue = null) {
  triggerHaptic(8);
  $('transactionType').value = type;
  const form = $('transactionForm');
  if (form) form.dataset.txMode = type;
  document.querySelectorAll('.type-option').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.type === type);
  });

  const isTransfer = type === 'TRANSFER';
  const accountLabel = $('tx-account-label');
  if (accountLabel) accountLabel.textContent = isTransfer ? 'From Account' : 'Account';
  $('tx-to-account-group').classList.toggle('hidden', !isTransfer);
  $('tx-to-account').required = isTransfer;
  $('tx-category-group').classList.toggle('hidden', isTransfer);
  $('transactionCategory').required = !isTransfer;

  if (!isTransfer) {
    populateCategorySelect(type, categorySelectValue);
  } else {
    populateDestinationAccounts();
  }
  updateTxSubmitButtonLabel();
}

// Custom Date Chips & Dark-Mode Calendar Popover
function getLocalIsoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatChipDate(isoDate) {
  if (!isoDate) return 'Custom';
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function setTransactionDate(isoDate) {
  const clean = isoDate || getLocalIsoDate(0);
  const input = $('transactionDate');
  if (input) input.value = clean;

  const parsed = new Date(`${clean}T00:00:00`);
  if (!Number.isNaN(parsed.getTime())) {
    state.calendarYear = parsed.getFullYear();
    state.calendarMonth = parsed.getMonth();
  }

  const today = getLocalIsoDate(0);
  const yesterday = getLocalIsoDate(-1);
  const customBtn = $('tx-date-custom-btn');
  if (customBtn) {
    customBtn.textContent = (clean === today || clean === yesterday) ? 'Custom' : formatChipDate(clean);
  }

  document.querySelectorAll('.date-chip').forEach((chip) => {
    const mode = chip.dataset.dateChip;
    const isActive =
      (mode === 'today' && clean === today) ||
      (mode === 'yesterday' && clean === yesterday) ||
      (mode === 'custom' && clean !== today && clean !== yesterday);
    chip.classList.toggle('active', isActive);
  });

  if (!$('tx-calendar-popover')?.classList.contains('hidden')) {
    renderCalendarPopover();
  }
}

function renderCalendarPopover() {
  const daysEl = $('cal-days');
  const labelEl = $('cal-month-label');
  if (!daysEl || !labelEl) return;

  const year = state.calendarYear;
  const month = state.calendarMonth;
  const monthDate = new Date(year, month, 1);
  labelEl.textContent = monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const firstWeekday = monthDate.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  const selectedIso = $('transactionDate')?.value || getLocalIsoDate(0);
  const todayIso = getLocalIsoDate(0);

  const cells = [];
  for (let i = firstWeekday - 1; i >= 0; i--) {
    const dayNum = prevMonthDays - i;
    const d = new Date(year, month - 1, dayNum);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push({ day: dayNum, iso, outside: true });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push({ day, iso, outside: false });
  }
  const trailing = (7 - (cells.length % 7)) % 7;
  for (let day = 1; day <= trailing; day++) {
    const d = new Date(year, month + 1, day);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push({ day, iso, outside: true });
  }

  daysEl.innerHTML = cells.map((cell) => {
    const classes = ['calendar-day'];
    if (cell.outside) classes.push('is-outside');
    if (cell.iso === todayIso) classes.push('is-today');
    if (cell.iso === selectedIso) classes.push('is-selected');
    return `<button type="button" class="${classes.join(' ')}" data-cal-date="${cell.iso}" aria-label="${formatChipDate(cell.iso)}">${cell.day}</button>`;
  }).join('');
}

function updateStripOverflowMask(el) {
  if (!el) return;
  const hasRight = el.scrollWidth > el.clientWidth + 2 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
  el.classList.toggle('has-overflow-right', hasRight);
}

function attachHorizontalStripScroll(containerEl) {
  if (!containerEl || containerEl.dataset.hStripBound === '1') return;
  containerEl.dataset.hStripBound = '1';

  // Desktop mouse wheel: wheel DOWN (+deltaY) scrolls RIGHT (+scrollLeft)
  containerEl.addEventListener('wheel', (e) => {
    if (containerEl.scrollWidth <= containerEl.clientWidth + 1) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      return; // honor native horizontal trackpad swipe
    }
    e.preventDefault();
    containerEl.scrollLeft += e.deltaY;
    updateStripOverflowMask(containerEl);
  }, { passive: false });

  // Prevent horizontal touch swipes inside strip from triggering bottom-sheet vertical swipe-down
  containerEl.addEventListener('touchstart', (e) => {
    if (containerEl.scrollWidth > containerEl.clientWidth + 1) {
      e.stopPropagation();
    }
  }, { passive: true });
  containerEl.addEventListener('touchmove', (e) => {
    if (containerEl.scrollWidth > containerEl.clientWidth + 1) {
      e.stopPropagation();
    }
  }, { passive: true });

  // Desktop mouse click-and-drag anywhere inside strip (cards, chips, or empty gap)
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startScrollLeft = 0;
  let activePointerId = null;

  containerEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (containerEl.scrollWidth <= containerEl.clientWidth + 1) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startScrollLeft = containerEl.scrollLeft;
    activePointerId = e.pointerId;
  });

  window.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== activePointerId) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 6) {
      moved = true;
      containerEl.classList.add('is-strip-dragging');
    }
    if (moved) {
      e.preventDefault();
      containerEl.scrollLeft = startScrollLeft - dx;
      updateStripOverflowMask(containerEl);
    }
  });

  const endMouseDrag = (e) => {
    if (!dragging || (e.pointerId !== undefined && e.pointerId !== activePointerId)) return;
    dragging = false;
    activePointerId = null;
    containerEl.classList.remove('is-strip-dragging');
    if (moved) {
      const swallowClick = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      containerEl.addEventListener('click', swallowClick, { capture: true, once: true });
      window.setTimeout(() => {
        containerEl.removeEventListener('click', swallowClick, { capture: true });
      }, 60);
    }
  };

  window.addEventListener('pointerup', endMouseDrag);
  window.addEventListener('pointercancel', endMouseDrag);
  containerEl.addEventListener('scroll', () => updateStripOverflowMask(containerEl), { passive: true });
  requestAnimationFrame(() => updateStripOverflowMask(containerEl));
}

function positionCalendarPortal() {
  const popover = $('tx-calendar-popover');
  const btn = $('tx-date-custom-btn');
  if (!popover || !btn || popover.classList.contains('hidden')) return;

  const rect = btn.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const edge = 12;
  const gap = 8;

  const popW = Math.min(296, vw - edge * 2);
  popover.style.width = `${popW}px`;
  const popH = popover.offsetHeight || 290;

  let left = rect.right - popW;
  if (left + popW > vw - edge) left = vw - edge - popW;
  if (left < edge) left = edge;

  const spaceBelow = vh - rect.bottom - edge - gap;
  const spaceAbove = rect.top - edge - gap;
  let top;
  if (spaceBelow >= popH || spaceBelow >= spaceAbove) {
    top = Math.min(rect.bottom + gap, vh - edge - popH);
  } else {
    top = Math.max(edge, rect.top - gap - popH);
  }
  top = Math.max(edge, Math.min(top, vh - edge - popH));

  popover.style.left = `${Math.round(left)}px`;
  popover.style.top = `${Math.round(top)}px`;
  popover.style.bottom = 'auto';
}

function toggleCalendarPopover(forceOpen) {
  const popover = $('tx-calendar-popover');
  const customBtn = $('tx-date-custom-btn');
  if (!popover || !customBtn) return;
  const shouldOpen = forceOpen !== undefined ? forceOpen : popover.classList.contains('hidden');
  popover.classList.toggle('hidden', !shouldOpen);
  customBtn.setAttribute('aria-expanded', String(shouldOpen));
  if (shouldOpen) {
    renderCalendarPopover();
    requestAnimationFrame(() => positionCalendarPortal());
  }
}

function shiftCalendarMonth(delta) {
  triggerHaptic(8);
  const next = new Date(state.calendarYear, state.calendarMonth + delta, 1);
  state.calendarYear = next.getFullYear();
  state.calendarMonth = next.getMonth();
  renderCalendarPopover();
}

function openTransactionModal(prefillTx = null, { isDuplicate = false } = {}) {
  const accounts = getEffectiveAccounts();
  if (accounts.length === 0) {
    showToast('Create a wallet first to add transactions.');
    openWalletModal();
    return;
  }

  $('transactionForm').reset();
  $('formError').classList.add('hidden');
  state.editingTxId = prefillTx && !isDuplicate ? String(prefillTx.id) : null;
  state.txCategoryManuallyPicked = Boolean(prefillTx);

  const modalTitle = $('modalTitle');
  if (modalTitle) {
    modalTitle.textContent = state.editingTxId ? 'Edit transaction' : 'Add transaction';
  }
  const submitBtn = $('tx-submit-btn');
  if (submitBtn) {
    submitBtn.innerHTML = state.editingTxId ? 'Update transaction <span>→</span>' : 'Save transaction <span>→</span>';
  }

  const editingPill = $('tx-editing-pill');
  if (editingPill) editingPill.classList.toggle('hidden', !state.editingTxId);

  if (prefillTx) {
    const typeUpper = String(prefillTx.type || 'EXPENSE').toUpperCase();
    const dateIso = isDuplicate ? getLocalIsoDate(0) : (String(prefillTx.occurred_at || prefillTx.date || '').slice(0, 10) || getLocalIsoDate(0));
    setTransactionDate(dateIso);
    toggleCalendarPopover(false);
    setKeypadAmount(String(Number(prefillTx.amount || 0) || ''));
    toggleKeypad(true);
    populateTransactionAccounts(prefillTx.wallet_id || accounts[0]?.id, prefillTx.to_wallet_id || null);
    setTransactionType(typeUpper, prefillTx.category_id || null);
    if ($('transactionTitle')) {
      $('transactionTitle').value = prefillTx.description || '';
    }
  } else {
    setTransactionDate(getLocalIsoDate(0));
    toggleCalendarPopover(false);
    setKeypadAmount('');
    toggleKeypad(true);

    const defaultAccountId =
      (state.selectedAccountId !== 'all' ? state.selectedAccountId : null) ||
      state.lastUsedWalletId ||
      accounts[0]?.id;

    populateTransactionAccounts(defaultAccountId);
    setTransactionType('EXPENSE');
  }

  updateTxSubmitButtonLabel();
  renderDescriptionChips();
  openModalElement('modalBackdrop', 'tx-amount-display');
}

function closeTransactionModal() {
  state.editingTxId = null;
  toggleCalendarPopover(false);
  closeModalElement('modalBackdrop');
}

let activeDetailTxId = null;

function openTxDetailModal(txId) {
  const tx = getEffectiveTransactions().find((t) => String(t.id) === String(txId));
  if (!tx) return;
  activeDetailTxId = String(tx.id);

  const typeUpper = String(tx.type || 'EXPENSE').toUpperCase();
  const typeLower = typeUpper.toLowerCase();
  const badgeText = typeUpper === 'INCOME' ? '↙ Income' : typeUpper === 'TRANSFER' ? '⇄ Transfer' : '↗ Expense';
  const sign = typeUpper === 'INCOME' ? '+' : typeUpper === 'TRANSFER' ? '' : '-';

  const badge = $('tx-detail-badge');
  if (badge) {
    badge.className = `tx-detail-badge ${typeLower}`;
    badge.textContent = badgeText;
  }
  const amtEl = $('tx-detail-amount');
  if (amtEl) {
    amtEl.className = `tx-detail-amount ${typeLower}`;
    amtEl.textContent = `${sign}${formatCurrency(tx.amount)}`;
  }
  const titleEl = $('tx-detail-title');
  if (titleEl) titleEl.textContent = tx.description || tx.category || typeUpper;

  const accountLabel = typeUpper === 'TRANSFER' && tx.toAccountName
    ? `${tx.accountName || 'Wallet'} → ${tx.toAccountName}`
    : (tx.accountName || 'Wallet');
  const accEl = $('tx-detail-account');
  if (accEl) accEl.textContent = accountLabel;

  const catRow = $('tx-detail-cat-row');
  if (catRow) catRow.classList.toggle('hidden', typeUpper === 'TRANSFER');
  const catEl = $('tx-detail-category');
  if (catEl) catEl.textContent = tx.category || 'General';

  const dateEl = $('tx-detail-date');
  if (dateEl) dateEl.textContent = formatDate(tx.date || tx.occurred_at);

  openModalElement('tx-detail-modal');
}

async function handleTransactionSubmit(event) {
  event.preventDefault();
  if (state.isSavingTransaction) return;
  triggerHaptic(10);
  const errEl = $('formError');
  errEl.classList.add('hidden');

  const userId = getCurrentUserId();
  if (!userId) {
    errEl.textContent = 'Please sign in again.';
    errEl.classList.remove('hidden');
    return;
  }

  // Evaluate any pending calculator expression before submitting
  if (/[+\-*/]/.test(String(state.keypadValue || ''))) {
    const evaluated = safeEvalArithmetic(state.keypadValue);
    if (evaluated !== null) setKeypadAmount(evaluated > 0 ? String(evaluated) : '');
  }

  const type = $('transactionType').value;
  const txTypeLower = String(type || 'EXPENSE').toLowerCase();
  const walletId = $('tx-account').value || null;
  const toWalletId = type === 'TRANSFER' ? ($('tx-to-account').value || null) : null;
  const amount = Number($('transactionAmount').value || state.keypadValue);
  const date = $('transactionDate').value;
  const categoryId = type === 'TRANSFER' ? null : ($('transactionCategory').value || null);
  const rawDescription = $('transactionTitle').value.trim();

  if (!walletId || !Number.isFinite(amount) || amount <= 0 || !date) {
    errEl.textContent = 'Please tap the amount to enter a value greater than 0.';
    errEl.classList.remove('hidden');
    toggleKeypad(true);
    return;
  }

  if (type === 'TRANSFER') {
    if (!toWalletId) {
      errEl.textContent = 'Create another wallet first to make a transfer.';
      errEl.classList.remove('hidden');
      return;
    }
    if (String(toWalletId) === String(walletId)) {
      errEl.textContent = 'Source and destination wallets must be different.';
      errEl.classList.remove('hidden');
      return;
    }
  }

  const submitBtn = $('tx-submit-btn');
  state.isSavingTransaction = true;
  setButtonBusy(submitBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Saving...');

  try {
    const isEdit = Boolean(state.editingTxId);
    const txId = isEdit ? state.editingTxId : newId();
    await saveLocalAndQueue('transactions', {
      id: txId,
      user_id: userId,
      wallet_id: walletId,
      to_wallet_id: toWalletId,
      category_id: categoryId,
      type: txTypeLower,
      amount,
      description: rawDescription || null,
      occurred_at: toOccurredAtIso(date)
    });

    state.editingTxId = null;
    state.lastUsedWalletId = walletId;
    state.visibleTxLimit = 15;
    closeTransactionModal();
    await refreshFromDexie();
    renderAll();
    requestAnimationFrame(() => {
      $('transactions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    if (navigator.onLine) {
      showToast(isEdit ? 'Transaction updated · syncing...' : 'Transaction saved · syncing...');
    } else {
      showToast(isEdit ? 'Updated offline · will sync when online' : 'Saved offline · will sync when online');
    }
  } catch (err) {
    errEl.textContent = err?.message || 'Could not save transaction.';
    errEl.classList.remove('hidden');
  } finally {
    state.isSavingTransaction = false;
    setButtonBusy(submitBtn, false, '', 'Save transaction <span>→</span>');
  }
}

function openDeleteTxModal(id) {
  const tx = getEffectiveTransactions().find((t) => String(t.id) === String(id));
  if (!tx) return;
  triggerHaptic(8);
  state.pendingDeleteTx = tx;

  const sign = tx.type === 'INCOME' ? '+' : tx.type === 'TRANSFER' ? '' : '-';
  $('delete-tx-summary').innerHTML = `
    <div class="delete-tx-summary-left">
      <strong>${escapeHtml(tx.description)}</strong>
      <span>${escapeHtml(tx.category || tx.type)} · ${escapeHtml(tx.accountName || 'Wallet')}</span>
    </div>
    <div class="delete-tx-summary-right">
      <strong>${sign}${formatCurrency(tx.amount)}</strong>
      <span>${escapeHtml(formatDate(tx.date))}</span>
    </div>
  `;
  $('delete-tx-error').classList.add('hidden');
  setDeleteTxStep(1);
  openModalElement('delete-tx-modal', 'cancel-delete-tx');
}

function setDeleteTxStep(step) {
  const isStep2 = step === 2;
  $('delete-tx-eyebrow').textContent = isStep2
    ? 'STEP 2 OF 2 · FINAL CONFIRMATION'
    : 'STEP 1 OF 2 · DELETE TRANSACTION';
  $('deleteTxTitle').textContent = isStep2 ? 'Confirm permanent deletion' : 'Are you sure?';
  $('delete-tx-message').textContent = isStep2
    ? 'This will permanently remove the transaction and adjust your wallet balance. Confirm deletion?'
    : 'Are you sure you want to delete this transaction?';

  $('cancel-delete-tx').classList.toggle('hidden', isStep2);
  $('continue-delete-tx').classList.toggle('hidden', isStep2);
  $('back-delete-tx').classList.toggle('hidden', !isStep2);
  $('confirm-delete-tx').classList.toggle('hidden', !isStep2);

  if (isStep2) {
    requestAnimationFrame(() => $('back-delete-tx')?.focus());
  }
}

function closeDeleteTxModal() {
  state.pendingDeleteTx = null;
  state.pendingDeleteDebtId = null;
  setDeleteTxStep(1);
  closeModalElement('delete-tx-modal');
}

function openDeleteDebtModal(id) {
  const debt = state.debts.find((d) => String(d.id) === String(id));
  if (!debt) return;
  triggerHaptic(8);
  state.pendingDeleteDebtId = debt.id;
  state.pendingDeleteTx = null;

  const isLent = String(debt.direction || 'lent').toLowerCase() !== 'borrowed' && String(debt.direction || '').toLowerCase() !== 'i_owe';
  const label = isLent ? 'Lent to' : 'Borrowed from';
  $('delete-tx-summary').innerHTML = `
    <div class="delete-tx-summary-left">
      <strong>${escapeHtml(label)} ${escapeHtml(debt.person_name)}</strong>
      <span>${escapeHtml(debt.note || (debt.is_settled ? 'Settled' : 'Active IOU'))}</span>
    </div>
    <div class="delete-tx-summary-right">
      <strong>${formatCurrency(debt.amount)}</strong>
      <span>${escapeHtml(debt.due_date ? `Due ${formatDate(getIsoDatePart(debt.due_date))}` : 'IOU')}</span>
    </div>
  `;
  $('delete-tx-error').classList.add('hidden');
  setDeleteTxStep(1);
  openModalElement('delete-tx-modal', 'cancel-delete-tx');
}

async function confirmDeleteTx() {
  const userId = getCurrentUserId();
  if (state.pendingDeleteDebtId) {
    if (state.isDeletingDebt) return;
    triggerHaptic(10);
    const errEl = $('delete-tx-error');
    errEl.classList.add('hidden');
    const id = state.pendingDeleteDebtId;
    const confirmBtn = $('confirm-delete-tx');
    state.isDeletingDebt = true;
    setButtonBusy(confirmBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Deleting...');
    try {
      await softDeleteAndQueue('debts', id, userId);
      closeDeleteTxModal();
      await refreshFromDexie();
      renderDebtsSummaryAndView();
      showToast(navigator.onLine ? 'IOU deleted' : 'IOU deleted offline · will sync');
    } catch (err) {
      errEl.textContent = err?.message || 'Failed to delete IOU.';
      errEl.classList.remove('hidden');
    } finally {
      state.isDeletingDebt = false;
      setButtonBusy(confirmBtn, false, '', 'Delete permanently');
    }
    return;
  }

  if (state.isDeletingTransaction || !state.pendingDeleteTx) return;
  triggerHaptic(10);
  const tx = state.pendingDeleteTx;
  const errEl = $('delete-tx-error');
  errEl.classList.add('hidden');

  const confirmBtn = $('confirm-delete-tx');
  state.isDeletingTransaction = true;
  setButtonBusy(confirmBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Deleting...');
  try {
    await softDeleteAndQueue('transactions', tx.id, userId);
    closeDeleteTxModal();
    await refreshFromDexie();
    renderAll();
    showToast(navigator.onLine ? 'Transaction deleted' : 'Deleted offline · will sync');
  } catch (err) {
    errEl.textContent = err?.message || 'Failed to delete transaction.';
    errEl.classList.remove('hidden');
  } finally {
    state.isDeletingTransaction = false;
    setButtonBusy(confirmBtn, false, '', 'Delete permanently');
  }
}

// Manage Wallets Modal
let walletKbBlurTimer = null;
let walletKbViewportWasShrunk = false;

function clearWalletModalKeyboardLift() {
  clearTimeout(walletKbBlurTimer);
  walletKbBlurTimer = null;
  walletKbViewportWasShrunk = false;
  const sheet = document.querySelector('#wallet-modal .modal');
  if (!sheet) return;
  sheet.classList.remove('is-keyboard-lifted');
  sheet.style.removeProperty('--wallet-kb-offset');
}

function applyWalletModalKeyboardLift() {
  const modal = $('wallet-modal');
  const sheet = modal?.querySelector('.modal');
  if (!modal || !sheet || modal.classList.contains('hidden')) return;

  const isLifted = sheet.classList.contains('is-keyboard-lifted');
  const rect = sheet.getBoundingClientRect();
  const currentOffset = isLifted ? (parseFloat(sheet.style.getPropertyValue('--wallet-kb-offset')) || -28) : 0;
  const restTop = rect.top - currentOffset;
  const safeTopMargin = 12;
  const maxLift = Math.max(0, restTop - safeTopMargin);

  let desiredLift = 28;
  const vv = window.visualViewport;
  if (vv) {
    const kbHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    if (kbHeight > 80) {
      walletKbViewportWasShrunk = true;
      desiredLift = Math.min(Math.max(28, Math.round(kbHeight * 0.14)), 56);
    }
  }

  const finalLift = Math.min(desiredLift, Math.round(maxLift));
  sheet.style.setProperty('--wallet-kb-offset', `-${finalLift}px`);
  sheet.classList.add('is-keyboard-lifted');
}

function initWalletModalKeyboardLift() {
  const modal = $('wallet-modal');
  if (!modal || modal.dataset.kbLiftBound === '1') return;
  modal.dataset.kbLiftBound = '1';

  const FIELD_SELECTOR = 'input:not([type="hidden"]), select, textarea';

  modal.addEventListener('focusin', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLElement) || !target.matches(FIELD_SELECTOR)) return;
    clearTimeout(walletKbBlurTimer);
    walletKbBlurTimer = null;
    requestAnimationFrame(() => applyWalletModalKeyboardLift());
  });

  modal.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.matches('input:not([type="hidden"]):not([type="submit"]):not([type="button"])')) {
      e.preventDefault();
      target.blur();
    }
  });

  modal.addEventListener('focusout', () => {
    clearTimeout(walletKbBlurTimer);
    walletKbBlurTimer = setTimeout(() => {
      const active = document.activeElement;
      const stillInsideField =
        active instanceof HTMLElement &&
        modal.contains(active) &&
        active.matches(FIELD_SELECTOR);
      if (!stillInsideField) {
        clearWalletModalKeyboardLift();
      }
    }, 80);
  });

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (modal.classList.contains('hidden')) {
        clearWalletModalKeyboardLift();
        return;
      }
      const vv = window.visualViewport;
      const kbHeight = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      const sheet = modal.querySelector('.modal');
      if (!sheet) return;
      if (kbHeight > 80) {
        walletKbViewportWasShrunk = true;
        if (sheet.classList.contains('is-keyboard-lifted')) {
          applyWalletModalKeyboardLift();
        }
      } else if (walletKbViewportWasShrunk) {
        clearWalletModalKeyboardLift();
      }
    });
  }
}

function setWalletModalTab(tab) {
  const isForm = tab === 'form';
  const listTab = $('wallet-tab-list');
  const formTab = $('wallet-tab-form');
  const listPanel = $('wallet-panel-list');
  const formPanel = $('wallet-panel-form');

  if (listTab && formTab) {
    listTab.classList.toggle('active', !isForm);
    formTab.classList.toggle('active', isForm);
    listTab.setAttribute('aria-selected', String(!isForm));
    formTab.setAttribute('aria-selected', String(isForm));
  }
  if (listPanel && formPanel) {
    listPanel.classList.toggle('hidden', isForm);
    formPanel.classList.toggle('hidden', !isForm);
    triggerViewFade(isForm ? formPanel : listPanel);
  }
  if (!isForm) {
    clearWalletModalKeyboardLift();
  }
}

function openWalletModal(editWalletId = null, defaultType = 'cash') {
  clearWalletModalKeyboardLift();
  resetWalletForm(defaultType);
  renderWalletModalList();
  if (editWalletId) {
    startEditWallet(editWalletId);
  } else {
    setWalletModalTab('form');
  }
  openModalElement('wallet-modal');
}

function closeWalletModal() {
  clearWalletModalKeyboardLift();
  walletColorPicker?.closePopover();
  resetWalletForm();
  setWalletModalTab('form');
  closeModalElement('wallet-modal');
}

function setWalletFieldAmount(field, raw) {
  const isInitial = field === 'initial';
  const hiddenInput = $(isInitial ? 'wallet-initial-balance' : 'wallet-threshold');
  const btn = $(isInitial ? 'wallet-initial-balance-btn' : 'wallet-threshold-btn');

  if (isInitial) {
    state.walletInitialRaw = raw;
    const numeric = raw === '' || raw === '.' ? '0' : raw;
    if (hiddenInput) hiddenInput.value = numeric;
    if (btn) {
      btn.textContent = formatKeypadDisplay(raw || '0');
      btn.classList.remove('is-muted');
    }
    updateWalletPreview();
  } else {
    state.walletThresholdRaw = raw;
    const numeric = raw === '' || raw === '.' ? '' : raw;
    if (hiddenInput) hiddenInput.value = numeric;
    if (btn) {
      btn.textContent = numeric ? formatKeypadDisplay(raw) : 'Optional';
      btn.classList.toggle('is-muted', !numeric);
    }
  }
}

function openWalletKeypad(field) {
  state.walletKeypadField = field;
  const keypad = $('wallet-keypad');
  if (keypad) keypad.classList.remove('hidden');
  $('wallet-initial-balance-btn')?.classList.toggle('is-active', field === 'initial');
  $('wallet-threshold-btn')?.classList.toggle('is-active', field === 'threshold');
}

function closeWalletKeypad() {
  state.walletKeypadField = null;
  $('wallet-keypad')?.classList.add('hidden');
  $('wallet-initial-balance-btn')?.classList.remove('is-active');
  $('wallet-threshold-btn')?.classList.remove('is-active');
}

function handleWalletKeypadInput(key) {
  triggerHaptic(8);
  if (key === 'done') {
    closeWalletKeypad();
    return;
  }
  const field = state.walletKeypadField || 'initial';
  let next = field === 'initial' ? (state.walletInitialRaw || '') : (state.walletThresholdRaw || '');

  if (key === 'backspace') {
    next = next.slice(0, -1);
  } else if (key === 'clear') {
    next = '';
  } else if (key === '.') {
    if (next.includes('.')) return;
    next = next === '' ? '0.' : `${next}.`;
  } else if (/^\d$/.test(key)) {
    const [, dec = ''] = next.split('.');
    if (next.includes('.') && dec.length >= 2) return;
    if (next === '0') next = key;
    else if (next.length < 10) next = next + key;
  } else {
    return;
  }

  setWalletFieldAmount(field, next);
}

function updateWalletPreview() {
  const chip = $('wallet-live-preview');
  if (!chip) return;
  const name = $('wallet-name')?.value.trim() || 'Wallet preview';
  const type = String($('wallet-type')?.value || 'cash').toUpperCase();
  const rawBal = $('wallet-initial-balance')?.value || '0';
  const color = sanitizeColor($('wallet-color')?.value, '#10B981');

  chip.style.setProperty('--w-color', color);
  const nameEl = $('wallet-preview-name');
  const typeEl = $('wallet-preview-type');
  const balEl = $('wallet-preview-bal');
  if (nameEl) nameEl.textContent = name;
  if (typeEl) typeEl.textContent = type;
  if (balEl) balEl.textContent = formatKeypadDisplay(rawBal);
}

function resetWalletForm(defaultType = 'cash') {
  const idEl = $('wallet-id');
  const titleEl = $('wallet-form-title');
  const formTab = $('wallet-tab-form');
  const resetBtn = $('wallet-reset-btn');
  const nameEl = $('wallet-name');
  const typeEl = $('wallet-type');
  const errEl = $('wallet-form-error');

  if (idEl) idEl.value = '';
  if (titleEl) titleEl.textContent = 'Add New Wallet';
  if (formTab) formTab.textContent = 'Add New Wallet';
  if (resetBtn) resetBtn.classList.add('hidden');
  if (nameEl) nameEl.value = '';
  if (typeEl) typeEl.value = (defaultType || 'cash').toLowerCase();
  if (errEl) errEl.classList.add('hidden');
  setWalletFieldAmount('initial', '0');
  setWalletFieldAmount('threshold', '');
  closeWalletKeypad();
  walletColorPicker?.closePopover();
  selectWalletColor('#10B981');
}

function getContrastText(hexColor) {
  const hex = (hexColor || '').replace('#', '');
  if (hex.length !== 6) return '#0b140d';
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#111111' : '#ffffff';
}

function selectWalletColor(color) {
  const safe = sanitizeColor(color, '#10B981').toUpperCase();
  const colorEl = $('wallet-color');
  if (colorEl) colorEl.value = safe;

  walletColorPicker?.setColor(safe, true);

  const walletModal = $('wallet-modal');
  if (walletModal) {
    walletModal.style.setProperty('--wallet-preview-color', safe);
    walletModal.style.setProperty('--wallet-preview-contrast', getContrastText(safe));
  }
  updateWalletPreview();
}

function getWalletTypeIconSvg(type) {
  const t = String(type || 'cash').toLowerCase();
  if (t === 'bank') {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 12v5"/><path d="M12 12v5"/><path d="M15 12v5"/><path d="M3 9h18"/>
    </svg>`;
  }
  if (t === 'card') {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M2 10h20"/><path d="M6 15h4"/>
    </svg>`;
  }
  if (t === 'upi') {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M12 7l-2.5 5H13l-1 5"/>
    </svg>`;
  }
  if (t === 'cash') {
    return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="2" y="6" width="20" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01"/><path d="M18 12h.01"/>
    </svg>`;
  }
  return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M20 7H5a2 2 0 0 1 0-4h13v4"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/><path d="M16 12h5v4h-5a2 2 0 0 1 0-4z"/>
  </svg>`;
}

function renderWalletModalList() {
  const container = $('wallet-list');
  const countLabel = $('wallet-count-label');
  const accounts = getEffectiveAccounts();
  if (countLabel) {
    countLabel.textContent = `${accounts.length} saved`;
  }
  if (!container) return;

  if (accounts.length === 0) {
    syncMicroHint(container, 'wallet-reorder', '', false);
    container.innerHTML = '<div class="empty-state" style="padding:18px 10px;"><strong>No wallets yet</strong><p>Create your first wallet in the form below.</p></div>';
    return;
  }

  const showGrip = accounts.length >= 2;
  syncMicroHint(
    container,
    'wallet-reorder',
    'Drag ⋮⋮ or use the arrows to reorder your wallets.',
    showGrip
  );
  container.innerHTML = accounts.map((acc, idx) => {
    const safeColor = sanitizeColor(acc.color, '#30d158');
    const typeUpper = String(acc.type || 'cash').toUpperCase();
    const isFirst = idx === 0;
    const isLast = idx === accounts.length - 1;
    return `
      <div class="wallet-list-item" role="listitem" data-wallet-id="${escapeHtml(acc.id)}" style="--wallet-accent:${safeColor}">
        ${showGrip ? `
          <button type="button" class="wallet-drag-handle" data-drag-wallet="${escapeHtml(acc.id)}" aria-label="Drag to reorder wallet" title="Drag to reorder">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <circle cx="5.5" cy="3" r="1.25"/><circle cx="10.5" cy="3" r="1.25"/>
              <circle cx="5.5" cy="8" r="1.25"/><circle cx="10.5" cy="8" r="1.25"/>
              <circle cx="5.5" cy="13" r="1.25"/><circle cx="10.5" cy="13" r="1.25"/>
            </svg>
          </button>
        ` : ''}
        <span class="wallet-icon-badge" aria-hidden="true">${getWalletTypeIconSvg(acc.type)}</span>
        <div class="wallet-list-info">
          <strong class="wallet-row-name">${escapeHtml(acc.name)}</strong>
          <div class="wallet-row-meta">
            <span class="wallet-type-pill">${escapeHtml(typeUpper)}</span>
            <span class="wallet-row-balance">${formatCurrency(acc.currentBalance)}</span>
          </div>
        </div>
        <div class="wallet-list-actions">
          ${showGrip ? `
            <button type="button" class="wallet-action-btn" data-move-wallet-up="${escapeHtml(acc.id)}" ${isFirst ? 'disabled' : ''} aria-label="Move ${escapeHtml(acc.name)} up" title="Move up">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>
            </button>
            <button type="button" class="wallet-action-btn" data-move-wallet-down="${escapeHtml(acc.id)}" ${isLast ? 'disabled' : ''} aria-label="Move ${escapeHtml(acc.name)} down" title="Move down">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
            </button>
          ` : ''}
          <button type="button" class="wallet-action-btn" data-edit-wallet="${escapeHtml(acc.id)}" aria-label="Edit wallet" title="Edit wallet">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9"/>
              <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>
            </svg>
          </button>
          <button type="button" class="wallet-action-btn is-danger" data-delete-wallet="${escapeHtml(acc.id)}" aria-label="Delete wallet" title="Delete wallet">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 6h18"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
              <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </div>
      </div>
    `;
  }).join('');

  bindWalletDragReorder(container);
}

function bindSmoothPointerReorder(container, {
  rowSelector,
  handleSelector,
  onCommit
}) {
  if (!container || container.dataset.smoothDragBound === '1') return;
  container.dataset.smoothDragBound = '1';

  let drag = null;

  // Belt-and-suspenders: stop mobile bottom-sheet swipe-down from hijacking handle drags
  const stopHandleTouch = (e) => {
    if (e.target.closest(handleSelector)) e.stopPropagation();
  };
  container.addEventListener('touchstart', stopHandleTouch, { passive: true });
  container.addEventListener('touchmove', stopHandleTouch, { passive: true });

  container.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest(handleSelector);
    if (!handle || e.button > 0) return;
    const row = handle.closest(rowSelector);
    if (!row || !container.contains(row)) return;

    const rows = Array.from(container.querySelectorAll(rowSelector));
    const startIdx = rows.indexOf(row);
    if (startIdx < 0 || rows.length < 2) return;

    e.stopPropagation();
    e.preventDefault();

    const rects = rows.map((el) => el.getBoundingClientRect());
    const startTop = rects[startIdx].top;
    const rowHeight = rects[startIdx].height;
    const gap = rows.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
    const stride = rowHeight + gap;

    const minDy = rects[0].top - startTop;
    const maxDy = rects[rows.length - 1].bottom - rects[startIdx].bottom;

    rows.forEach((el) => {
      el.style.transition = el === row ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
    });

    row.classList.add('is-dragging');
    handle.setPointerCapture?.(e.pointerId);
    triggerHaptic(8);

    drag = {
      pointerId: e.pointerId,
      row,
      handle,
      rows,
      rects,
      startIdx,
      targetIdx: startIdx,
      startY: e.clientY,
      minDy,
      maxDy,
      stride,
      settling: false
    };
  });

  container.addEventListener('pointermove', (e) => {
    if (!drag || drag.settling || e.pointerId !== drag.pointerId) return;
    e.stopPropagation();
    e.preventDefault();

    const rawDy = e.clientY - drag.startY;
    const dy = Math.max(drag.minDy, Math.min(drag.maxDy, rawDy));
    drag.row.style.transform = `translate3d(0, ${dy}px, 0)`;

    const movedCenter = drag.rects[drag.startIdx].top + drag.rects[drag.startIdx].height / 2 + dy;
    let targetIdx = 0;
    for (let i = 0; i < drag.rects.length; i++) {
      const center = drag.rects[i].top + drag.rects[i].height / 2;
      if (movedCenter > center) targetIdx = i;
    }

    if (targetIdx !== drag.targetIdx) {
      drag.targetIdx = targetIdx;
      triggerHaptic(6);
      drag.rows.forEach((el, i) => {
        if (el === drag.row) return;
        let shift = 0;
        if (drag.startIdx < targetIdx && i > drag.startIdx && i <= targetIdx) {
          shift = -drag.stride;
        } else if (drag.startIdx > targetIdx && i >= targetIdx && i < drag.startIdx) {
          shift = drag.stride;
        }
        el.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : '';
      });
    }
  });

  const finishDrag = (e) => {
    if (!drag || drag.settling || (e?.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
    const active = drag;
    active.settling = true;

    try {
      active.handle.releasePointerCapture?.(active.pointerId);
    } catch {
      // ignore
    }

    const cancelled = e?.type === 'pointercancel';
    const targetIdx = cancelled ? active.startIdx : active.targetIdx;
    const targetDy = (targetIdx - active.startIdx) * active.stride;

    active.row.style.transition = 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)';
    active.row.style.transform = targetDy ? `translate3d(0, ${targetDy}px, 0)` : '';

    window.setTimeout(() => {
      active.rows.forEach((el) => {
        el.style.transition = '';
        el.style.transform = '';
      });
      active.row.classList.remove('is-dragging');
      drag = null;
      if (!cancelled && targetIdx !== active.startIdx) {
        onCommit(active.startIdx, targetIdx, active.rows);
      }
    }, 165);
  };

  container.addEventListener('pointerup', finishDrag);
  container.addEventListener('pointercancel', finishDrag);
}

function bindWalletDragReorder(container) {
  if (!container || container.dataset.dragBound === '1') return;
  container.dataset.dragBound = '1';

  const getOrderIds = () =>
    Array.from(container.querySelectorAll('.wallet-list-item[data-wallet-id]')).map((el) => el.dataset.walletId);

  bindSmoothPointerReorder(container, {
    rowSelector: '.wallet-list-item[data-wallet-id]',
    handleSelector: '.wallet-drag-handle',
    onCommit: (fromIdx, toIdx, rows) => {
      const ids = rows.map((el) => el.dataset.walletId);
      const [movedId] = ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, movedId);
      const byId = new Map(state.accounts.map((a) => [String(a.id), a]));
      const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
      if (ordered.length > 0) {
        void persistWalletOrder(ordered);
      }
    }
  });

  // Keyboard ArrowUp / ArrowDown support on grip handle
  container.addEventListener('keydown', (e) => {
    const handle = e.target.closest('.wallet-drag-handle');
    if (!handle) return;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const item = handle.closest('.wallet-list-item');
    if (!item) return;
    const ids = getOrderIds();
    const idx = ids.indexOf(item.dataset.walletId);
    if (idx < 0) return;
    const nextIdx = e.key === 'ArrowUp' ? idx - 1 : idx + 1;
    if (nextIdx < 0 || nextIdx >= ids.length) return;
    const ordered = getEffectiveAccounts();
    const [moved] = ordered.splice(idx, 1);
    ordered.splice(nextIdx, 0, moved);
    triggerHaptic(8);
    void persistWalletOrder(ordered).then(() => {
      const nextHandle = container.querySelector(`.wallet-drag-handle[data-drag-wallet="${CSS.escape(String(moved.id))}"]`);
      nextHandle?.focus();
    });
  });
}

function startEditWallet(id) {
  const acc = state.accounts.find((a) => String(a.id) === String(id));
  if (!acc) return;

  $('wallet-id').value = String(acc.id);
  $('wallet-form-title').textContent = `Edit Wallet · ${acc.name}`;
  const formTab = $('wallet-tab-form');
  if (formTab) formTab.textContent = 'Edit Wallet';
  $('wallet-reset-btn').classList.remove('hidden');
  $('wallet-name').value = acc.name;
  $('wallet-type').value = String(acc.type || 'cash').toLowerCase();
  setWalletFieldAmount('initial', acc.initial_balance != null ? String(acc.initial_balance) : '0');
  setWalletFieldAmount('threshold', '');
  closeWalletKeypad();
  selectWalletColor(acc.color || '#34d399');
  setWalletModalTab('form');
}

async function handleWalletSubmit(event) {
  event.preventDefault();
  if (state.isSavingWallet) return;
  triggerHaptic(10);
  const errEl = $('wallet-form-error');
  errEl.classList.add('hidden');

  const userId = getCurrentUserId();
  if (!userId) {
    errEl.textContent = 'Please sign in again.';
    errEl.classList.remove('hidden');
    return;
  }

  const editId = $('wallet-id').value || null;
  const name = $('wallet-name').value.trim();
  const type = String($('wallet-type').value || 'cash').toLowerCase();
  const color = sanitizeColor($('wallet-color').value, '#34d399');
  const initialBalance = Number($('wallet-initial-balance').value || 0);

  if (!name) {
    errEl.textContent = 'Wallet name is required.';
    errEl.classList.remove('hidden');
    return;
  }

  const submitBtn = $('wallet-submit-btn');
  state.isSavingWallet = true;
  setButtonBusy(submitBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Saving...');

  try {
    const existing = editId ? state.accounts.find((a) => String(a.id) === String(editId)) : null;
    const maxSort = state.accounts.reduce(
      (max, a) => Math.max(max, Number(a.sort_order ?? 0)),
      -1
    );
    const nextSortOrder = existing
      ? Number(existing.sort_order ?? 0)
      : maxSort + 1;

    const saved = await saveLocalAndQueue('wallets', {
      ...(existing || {}),
      id: existing ? existing.id : newId(),
      user_id: userId,
      name,
      type: type || 'cash',
      color,
      icon: type || 'cash',
      initial_balance: initialBalance,
      is_archived: existing ? Boolean(existing.is_archived) : false,
      sort_order: nextSortOrder,
      deleted_at: null
    });
    if (!existing && saved?.id) {
      const orderMap = loadWalletOrderMap();
      orderMap[String(saved.id)] = nextSortOrder;
      saveWalletOrderMap(orderMap);
    }

    showToast(editId ? 'Wallet updated' : 'Wallet created');
    resetWalletForm();
    await refreshFromDexie();
    renderAll();
    renderWalletModalList();
    setWalletModalTab('list');
    if (!editId && saved?.id) {
      requestAnimationFrame(() => scrollWalletCardIntoView(saved.id));
    }
  } catch (err) {
    errEl.textContent = err?.message || 'Could not save wallet.';
    errEl.classList.remove('hidden');
  } finally {
    state.isSavingWallet = false;
    setButtonBusy(submitBtn, false, '', 'Save wallet <span>→</span>');
  }
}

function openDeleteWalletModal(id) {
  const acc = state.accounts.find((a) => String(a.id) === String(id));
  if (!acc) return;
  triggerHaptic(8);
  state.pendingDeleteWalletId = acc.id;
  state.pendingDeleteCategoryId = null;
  const modal = $('delete-wallet-modal');
  modal.querySelector('.eyebrow').textContent = 'DELETE WALLET';
  $('delete-wallet-message').textContent = `Delete '${acc.name}'? This action cannot be undone.`;
  $('confirm-delete-wallet').textContent = 'Delete Wallet';
  $('delete-wallet-error').classList.add('hidden');
  openModalElement('delete-wallet-modal', 'cancel-delete-wallet');
}

function openDeleteCategoryModal(id) {
  const cat = state.categories.find((c) => String(c.id) === String(id));
  if (!cat) return;
  if (isOtherCategory(cat)) {
    showToast('"Other" is a fallback category and stays pinned at the end.');
    return;
  }
  triggerHaptic(8);
  state.pendingDeleteCategoryId = cat.id;
  state.pendingDeleteWalletId = null;
  const modal = $('delete-wallet-modal');
  modal.querySelector('.eyebrow').textContent = 'DELETE CATEGORY';
  const label = cat.icon ? `${cat.icon} ${cat.name}` : cat.name;
  $('delete-wallet-message').textContent = `Delete '${label}'? This action cannot be undone.`;
  $('confirm-delete-wallet').textContent = 'Delete Category';
  $('delete-wallet-error').classList.add('hidden');
  openModalElement('delete-wallet-modal', 'cancel-delete-wallet');
}

function closeDeleteWalletModal() {
  state.pendingDeleteWalletId = null;
  state.pendingDeleteCategoryId = null;
  closeModalElement('delete-wallet-modal');
}

async function confirmDeleteWallet() {
  const userId = getCurrentUserId();
  if (state.pendingDeleteCategoryId) {
    triggerHaptic(10);
    const id = state.pendingDeleteCategoryId;
    await softDeleteAndQueue('categories', id, userId);
    closeDeleteWalletModal();
    await refreshFromDexie();
    renderAll();
    renderCategoryModalList();
    const currentType = $('transactionType')?.value;
    if (currentType === 'EXPENSE' || currentType === 'INCOME') {
      populateCategorySelect(currentType);
    }
    showToast('Category deleted');
    return;
  }

  if (state.isDeletingWallet || !state.pendingDeleteWalletId) return;
  triggerHaptic(10);
  const errEl = $('delete-wallet-error');
  errEl.classList.add('hidden');

  const id = state.pendingDeleteWalletId;
  const confirmBtn = $('confirm-delete-wallet');
  state.isDeletingWallet = true;
  setButtonBusy(confirmBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Deleting...');
  try {
    await softDeleteAndQueue('wallets', id, userId);
    if (String(state.selectedAccountId) === String(id)) {
      state.selectedAccountId = 'all';
    }
    if ($('wallet-id').value === String(id)) {
      resetWalletForm();
    }
    closeDeleteWalletModal();
    await refreshFromDexie();
    renderAll();
    renderWalletModalList();
    showToast('Wallet deleted');
  } catch (err) {
    errEl.textContent = err?.message || 'Could not delete wallet.';
    errEl.classList.remove('hidden');
  } finally {
    state.isDeletingWallet = false;
    setButtonBusy(confirmBtn, false, '', 'Delete Wallet');
  }
}

// Manage Categories Modal & Emoji/Color Pickers
function renderEmojiGrid(filter = '') {
  const container = $('emoji-grid-groups');
  if (!container) return;
  const current = $('category-emoji')?.value || '☕';
  const q = filter.trim().toLowerCase();

  const groups = q
    ? CATEGORY_EMOJI_GROUPS.filter((g) => g.label.toLowerCase().includes(q) || g.items.some((e) => e.includes(q)))
    : CATEGORY_EMOJI_GROUPS;

  if (groups.length === 0) {
    container.innerHTML = '<p class="muted" style="font-size:11px;padding:6px 2px;">Press Enter to use your pasted emoji.</p>';
    return;
  }

  container.innerHTML = groups.map((group) => `
    <div>
      <p class="emoji-group-title">${escapeHtml(group.label)}</p>
      <div class="emoji-grid">
        ${group.items.map((emoji) => `
          <button type="button" class="emoji-option ${emoji === current ? 'active' : ''}" data-emoji="${escapeHtml(emoji)}" aria-label="${escapeHtml(emoji)}">${escapeHtml(emoji)}</button>
        `).join('')}
      </div>
    </div>
  `).join('');
}

function toggleEmojiPopover(forceOpen) {
  const popover = $('category-emoji-popover');
  const trigger = $('category-emoji-trigger');
  if (!popover || !trigger) return;
  const shouldOpen = forceOpen !== undefined ? forceOpen : popover.classList.contains('hidden');
  popover.classList.toggle('hidden', !shouldOpen);
  trigger.setAttribute('aria-expanded', String(shouldOpen));
  if (shouldOpen) {
    const customInput = $('category-emoji-custom');
    if (customInput) customInput.value = '';
    renderEmojiGrid('');
    requestAnimationFrame(() => customInput?.focus());
  }
}

function selectCategoryEmoji(emoji) {
  const clean = (emoji || '☕').trim().slice(0, 8) || '☕';
  $('category-emoji').value = clean;
  const currentEl = $('category-emoji-current');
  if (currentEl) currentEl.textContent = clean;
  updateCategoryPreview();
  toggleEmojiPopover(false);
}

// Reusable 8-swatch + inline HSL/HEX Custom Color Picker controller
let walletColorPicker = null;
let categoryColorPicker = null;
const activeColorPickers = [];
let colorPickerUid = 0;

function getActiveCustomColorPicker() {
  return activeColorPickers.find((p) => p && typeof p.isOpen === 'function' && p.isOpen()) || null;
}

function isAnyCustomColorPopoverOpen() {
  return Boolean(getActiveCustomColorPicker());
}

function closeActiveCustomColorPopover({ focusTrigger = false } = {}) {
  let closed = false;
  for (const picker of activeColorPickers) {
    if (picker && typeof picker.isOpen === 'function' && picker.isOpen()) {
      picker.closePopover();
      if (focusTrigger) picker.triggerBtn?.focus();
      closed = true;
    }
  }
  return closed;
}

function normalizeHexColor(raw) {
  let val = (raw || '').trim();
  if (!val) return null;
  if (!val.startsWith('#')) val = `#${val}`;
  if (/^#[0-9a-fA-F]{3}$/.test(val)) {
    val = `#${val[1]}${val[1]}${val[2]}${val[2]}${val[3]}${val[3]}`;
  }
  return /^#[0-9a-fA-F]{6}$/.test(val) ? val.toLowerCase() : null;
}

function hexToHsl(hex) {
  const norm = normalizeHexColor(hex) || '#d92b2b';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  let s = 0;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h *= 60;
  }
  return {
    h: Math.round(h) % 360,
    s: Math.round(Math.max(20, Math.min(100, s * 100))),
    l: Math.round(Math.max(25, Math.min(75, l * 100)))
  };
}

function hslToHex(h, s, l) {
  const sn = Math.max(20, Math.min(100, Number(s) || 0)) / 100;
  const ln = Math.max(25, Math.min(75, Number(l) || 0)) / 100;
  const hn = ((Number(h) || 0) % 360 + 360) % 360;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n) => {
    const k = (n + hn / 30) % 12;
    const color = ln - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

function isLightHexColor(hex) {
  const norm = normalizeHexColor(hex);
  if (!norm) return false;
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 168;
}

const SWATCH_NAMES = {
  '#D92B2B': 'Crimson',
  '#10B981': 'Emerald',
  '#3B82F6': 'Sky',
  '#F59E0B': 'Amber',
  '#8B5CF6': 'Violet',
  '#EC4899': 'Rose',
  '#14B8A6': 'Teal',
  '#64748B': 'Slate'
};

function initColorPicker(containerEl, options = {}) {
  if (!containerEl) return null;
  const uid = ++colorPickerUid;
  const {
    value = '#D92B2B',
    label = 'Color',
    onChange = null,
    onOpen = null
  } = options;

  let currentColor = sanitizeColor(value, '#D92B2B').toUpperCase();
  const hsl = hexToHsl(currentColor);
  const popId = `yoriko-cp-pop-${uid}`;

  containerEl.classList.add('category-color-picker-wrap');
  containerEl.innerHTML = `
    <div class="cat-swatch-grid" role="radiogroup" aria-label="${escapeHtml(label)}">
      ${CURATED_CATEGORY_COLORS.map((hex) => `
        <button type="button" class="category-color-swatch ${isLightHexColor(hex) ? 'is-light-swatch' : ''}" data-cp-swatch="${hex}" style="--swatch:${hex}" role="radio" aria-checked="false" aria-label="${SWATCH_NAMES[hex] || hex}" title="${SWATCH_NAMES[hex] || hex}">
          <svg class="swatch-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
        </button>
      `).join('')}
      <button type="button" class="cat-custom-color-trigger" data-cp-trigger aria-expanded="false" aria-controls="${popId}" aria-label="Custom color" title="Custom color">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/>
          <line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/>
          <line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>
          <line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>
        </svg>
      </button>
    </div>
    <div class="cat-color-popover hidden" id="${popId}" role="dialog" aria-label="Custom ${escapeHtml(label.toLowerCase())}">
      <div class="cat-color-popover-head">
        <span class="cat-color-popover-title">Custom color</span>
        <button type="button" class="cat-color-close-btn" data-cp-close aria-label="Close color picker">×</button>
      </div>
      <div class="cat-slider-group">
        <label class="cat-slider-label" for="cp-hue-${uid}"><span>Hue</span><b data-cp-hue-val>0°</b></label>
        <input type="range" class="cat-hsl-slider cat-hue-slider" id="cp-hue-${uid}" data-cp-hue min="0" max="360" step="1" value="${hsl.h}">
      </div>
      <div class="cat-slider-group">
        <label class="cat-slider-label" for="cp-sat-${uid}"><span>Saturation</span><b data-cp-sat-val>68%</b></label>
        <input type="range" class="cat-hsl-slider" id="cp-sat-${uid}" data-cp-sat min="20" max="100" step="1" value="${hsl.s}">
      </div>
      <div class="cat-slider-group">
        <label class="cat-slider-label" for="cp-light-${uid}"><span>Lightness</span><b data-cp-light-val>51%</b></label>
        <input type="range" class="cat-hsl-slider" id="cp-light-${uid}" data-cp-light min="25" max="75" step="1" value="${hsl.l}">
      </div>
      <div class="cat-hex-row">
        <span class="cat-hex-chip" data-cp-chip aria-hidden="true"></span>
        <input type="text" class="form-input cat-hex-input" data-cp-hex value="${currentColor}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Hex color code" placeholder="#D92B2B">
        <button type="button" class="secondary-button compact-btn cat-apply-btn" data-cp-apply>Apply</button>
      </div>
    </div>
  `;

  const triggerBtn = containerEl.querySelector('[data-cp-trigger]');
  const popover = containerEl.querySelector(`#${popId}`);
  const hueEl = containerEl.querySelector('[data-cp-hue]');
  const satEl = containerEl.querySelector('[data-cp-sat]');
  const lightEl = containerEl.querySelector('[data-cp-light]');
  const hueVal = containerEl.querySelector('[data-cp-hue-val]');
  const satVal = containerEl.querySelector('[data-cp-sat-val]');
  const lightVal = containerEl.querySelector('[data-cp-light-val]');
  const chipEl = containerEl.querySelector('[data-cp-chip]');
  const hexInput = containerEl.querySelector('[data-cp-hex]');
  const closeBtn = containerEl.querySelector('[data-cp-close]');
  const applyBtn = containerEl.querySelector('[data-cp-apply]');
  const swatchBtns = Array.from(containerEl.querySelectorAll('[data-cp-swatch]'));

  const syncUi = (colorHex) => {
    const safe = sanitizeColor(colorHex, '#D92B2B').toUpperCase();
    currentColor = safe;
    let matchedPreset = false;
    for (const btn of swatchBtns) {
      const isMatch = (btn.dataset.cpSwatch || '').toUpperCase() === safe;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-checked', String(isMatch));
      if (isMatch) matchedPreset = true;
    }
    if (triggerBtn) {
      triggerBtn.classList.toggle('active', !matchedPreset);
      triggerBtn.style.setProperty('--custom-fill', safe);
      triggerBtn.style.setProperty('--custom-contrast', isLightHexColor(safe) ? '#111827' : '#ffffff');
    }
  };

  const syncSliders = (updateHexInput = true, emitChange = true) => {
    const hex = hslToHex(hsl.h, hsl.s, hsl.l);
    if (hueEl) hueEl.value = String(hsl.h);
    if (satEl) {
      satEl.value = String(hsl.s);
      satEl.style.setProperty('--slider-track', `linear-gradient(to right, ${hslToHex(hsl.h, 20, hsl.l)}, ${hslToHex(hsl.h, 100, hsl.l)})`);
    }
    if (lightEl) {
      lightEl.value = String(hsl.l);
      lightEl.style.setProperty('--slider-track', `linear-gradient(to right, ${hslToHex(hsl.h, hsl.s, 25)}, ${hslToHex(hsl.h, hsl.s, 50)}, ${hslToHex(hsl.h, hsl.s, 75)})`);
    }
    if (hueVal) hueVal.textContent = `${hsl.h}°`;
    if (satVal) satVal.textContent = `${hsl.s}%`;
    if (lightVal) lightVal.textContent = `${hsl.l}%`;
    if (chipEl) chipEl.style.background = hex;
    if (updateHexInput && hexInput) {
      hexInput.value = hex;
      hexInput.classList.remove('is-invalid');
    }
    syncUi(hex);
    if (emitChange && typeof onChange === 'function') onChange(hex);
  };

  const positionPopover = () => {
    if (!popover || popover.classList.contains('hidden')) return;
    popover.classList.remove('open-below', 'align-left');
    const wrapRect = containerEl.getBoundingClientRect();
    const popH = popover.offsetHeight || 228;
    const popW = popover.offsetWidth || 264;
    if (wrapRect.top < popH + 16 && window.innerHeight - wrapRect.bottom > popH) {
      popover.classList.add('open-below');
    }
    if (wrapRect.right - popW < 12) {
      popover.classList.add('align-left');
    }
  };

  const closePopover = () => {
    if (!popover) return;
    popover.classList.add('hidden');
    triggerBtn?.setAttribute('aria-expanded', 'false');
  };

  const openPopover = () => {
    activeColorPickers.forEach((p) => { if (p !== instance) p.closePopover(); });
    if (typeof onOpen === 'function') onOpen();
    const parsed = hexToHsl(currentColor);
    hsl.h = parsed.h;
    hsl.s = parsed.s;
    hsl.l = parsed.l;
    popover.classList.remove('hidden');
    triggerBtn?.setAttribute('aria-expanded', 'true');
    syncSliders(true, false);
    requestAnimationFrame(positionPopover);
  };

  containerEl.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-cp-swatch]');
    if (sw) {
      triggerHaptic(8);
      const picked = sw.dataset.cpSwatch.toUpperCase();
      syncUi(picked);
      closePopover();
      if (typeof onChange === 'function') onChange(picked);
      return;
    }
    if (e.target.closest('[data-cp-trigger]')) {
      e.stopPropagation();
      triggerHaptic(8);
      if (popover.classList.contains('hidden')) openPopover();
      else closePopover();
    }
  });

  closeBtn?.addEventListener('click', closePopover);
  applyBtn?.addEventListener('click', () => {
    const norm = normalizeHexColor(hexInput?.value);
    if (norm) {
      const parsed = hexToHsl(norm);
      hsl.h = parsed.h;
      hsl.s = parsed.s;
      hsl.l = parsed.l;
      syncSliders(true, true);
      triggerHaptic(8);
      closePopover();
    } else if (hexInput) {
      hexInput.classList.add('is-invalid');
      hexInput.focus();
    }
  });

  hueEl?.addEventListener('input', (e) => { hsl.h = Number(e.target.value) || 0; syncSliders(true, true); });
  satEl?.addEventListener('input', (e) => { hsl.s = Number(e.target.value) || 68; syncSliders(true, true); });
  lightEl?.addEventListener('input', (e) => { hsl.l = Number(e.target.value) || 51; syncSliders(true, true); });
  hexInput?.addEventListener('input', (e) => {
    const raw = e.target.value.trim();
    const norm = normalizeHexColor(raw);
    if (norm && /^#?[0-9a-fA-F]{6}$/.test(raw)) {
      e.target.classList.remove('is-invalid');
      const parsed = hexToHsl(norm);
      hsl.h = parsed.h;
      hsl.s = parsed.s;
      hsl.l = parsed.l;
      syncSliders(false, true);
    } else {
      e.target.classList.toggle('is-invalid', raw.length >= 6);
    }
  });
  hexInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyBtn?.click();
    }
  });

  // Isolate touch & pointer gestures inside Custom Color popover so sliders never drag/dismiss parent sheets
  if (popover) {
    const stopGesture = (ev) => ev.stopPropagation();
    ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach((evt) => {
      popover.addEventListener(evt, stopGesture, { passive: true });
    });
    [hueEl, satEl, lightEl].forEach((slider) => {
      if (!slider) return;
      ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointermove', 'pointerup'].forEach((evt) => {
        slider.addEventListener(evt, stopGesture, { passive: true });
      });
    });
  }

  const instance = {
    containerEl,
    popoverEl: popover,
    triggerBtn,
    setColor(hex, silent = false) {
      const safe = sanitizeColor(hex, '#D92B2B').toUpperCase();
      syncUi(safe);
      if (!silent && typeof onChange === 'function') onChange(safe);
    },
    getColor() { return currentColor; },
    isOpen() { return Boolean(popover && !popover.classList.contains('hidden')); },
    closePopover
  };

  activeColorPickers.push(instance);
  syncUi(currentColor);
  return instance;
}

function selectCategoryColor(color) {
  const safe = sanitizeColor(color, '#D92B2B').toUpperCase();
  const colorInput = $('category-color');
  if (colorInput) colorInput.value = safe;
  categoryColorPicker?.setColor(safe, true);
  updateCategoryPreview();
}

function updateCategoryPreview() {
  const pill = $('category-preview-pill');
  const emojiEl = $('category-preview-emoji');
  const textEl = $('category-preview-text');
  if (!pill || !textEl) return;
  const emoji = $('category-emoji')?.value || '☕';
  const name = $('category-name')?.value.trim() || 'Preview';
  const color = sanitizeColor($('category-color')?.value, '#D92B2B');
  pill.style.setProperty('--cat-color', color);
  if (emojiEl) emojiEl.textContent = emoji;
  textEl.textContent = name;
}

function updateCategoryListFades() {
  const frame = $('category-list-frame');
  const list = $('category-list');
  if (!frame || !list) return;
  const canScroll = list.scrollHeight > list.clientHeight + 2;
  frame.classList.toggle('has-scroll-top', canScroll && list.scrollTop > 4);
  frame.classList.toggle('has-scroll-bottom', canScroll && list.scrollTop + list.clientHeight < list.scrollHeight - 4);
}

function openCategoryModal(defaultType = 'EXPENSE') {
  $('category-form')?.reset();
  const typeEl = $('category-type');
  if (typeEl) typeEl.value = defaultType === 'INCOME' ? 'INCOME' : 'EXPENSE';
  selectCategoryEmoji('☕');
  selectCategoryColor('#D92B2B');
  categoryColorPicker?.closePopover();
  toggleEmojiPopover(false);
  $('category-form-error')?.classList.add('hidden');
  updateCategoryPreview();
  renderCategoryModalList();
  openModalElement('category-modal', 'category-name');
  requestAnimationFrame(updateCategoryListFades);
}

function closeCategoryModal() {
  categoryColorPicker?.closePopover();
  toggleEmojiPopover(false);
  closeModalElement('category-modal');
}

function renderCategoryModalList() {
  const container = $('category-list');
  if (!container) return;

  const sorted = sortCategories(state.categories);
  if (sorted.length === 0) {
    syncMicroHint($('category-list-frame'), 'category-reorder', '', false);
    container.innerHTML = '<p class="muted" style="font-size:12.5px;padding:8px 2px;">No categories yet. Add one below.</p>';
    requestAnimationFrame(updateCategoryListFades);
    return;
  }

  const movableCount = sorted.filter((c) => !isOtherCategory(c)).length;
  syncMicroHint(
    $('category-list-frame'),
    'category-reorder',
    'Drag ⋮⋮ or use the arrows to reorder your categories.',
    movableCount >= 2
  );
  let movableIdx = 0;

  container.innerHTML = sorted.map((cat) => {
    const color = sanitizeColor(cat.color, '#64748B');
    const typeLower = String(cat.type || 'expense').toLowerCase() === 'income' ? 'income' : 'expense';
    const typeLabel = typeLower === 'income' ? 'Income' : 'Expense';
    const pinned = isOtherCategory(cat);
    const isFirst = !pinned && movableIdx === 0;
    const isLast = !pinned && movableIdx === movableCount - 1;
    if (!pinned) movableIdx += 1;

    return `
      <div class="category-row ${pinned ? 'is-pinned-last' : ''}" role="listitem" data-cat-id="${escapeHtml(cat.id)}" ${pinned ? '' : 'draggable="true"'} style="--cat-color:${color}">
        ${pinned
          ? `<span class="category-lock-spacer" title="Always pinned last" aria-hidden="true">
               <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
             </span>`
          : `<button type="button" class="category-drag-handle" data-drag-cat="${escapeHtml(cat.id)}" aria-label="Drag to reorder ${escapeHtml(cat.name)}" title="Drag to reorder">
               <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                 <circle cx="5.5" cy="3" r="1.25"/><circle cx="10.5" cy="3" r="1.25"/>
                 <circle cx="5.5" cy="8" r="1.25"/><circle cx="10.5" cy="8" r="1.25"/>
                 <circle cx="5.5" cy="13" r="1.25"/><circle cx="10.5" cy="13" r="1.25"/>
               </svg>
             </button>`
        }
        <span class="category-icon-badge" aria-hidden="true">${escapeHtml(cat.icon || '📦')}</span>
        <div class="category-row-info">
          <strong class="category-row-name">${escapeHtml(cat.name)}</strong>
          <div class="category-row-meta">
            <span class="category-type-pill" data-type="${typeLower}">${typeLabel}</span>
          </div>
        </div>
        ${pinned
          ? `<span class="category-pinned-hint">Always last</span>`
          : `<div class="category-row-actions">
               <button type="button" class="category-move-btn" data-move-cat-up="${escapeHtml(cat.id)}" ${isFirst ? 'disabled' : ''} aria-label="Move ${escapeHtml(cat.name)} up" title="Move up">
                 <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>
               </button>
               <button type="button" class="category-move-btn" data-move-cat-down="${escapeHtml(cat.id)}" ${isLast ? 'disabled' : ''} aria-label="Move ${escapeHtml(cat.name)} down" title="Move down">
                 <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
               </button>
               <button type="button" class="category-delete-btn" data-delete-category="${escapeHtml(cat.id)}" aria-label="Delete category ${escapeHtml(cat.name)}" title="Delete category">
                 <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                   <path d="M3 6h18"/>
                   <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
                   <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                 </svg>
               </button>
             </div>`
        }
      </div>
    `;
  }).join('');

  requestAnimationFrame(updateCategoryListFades);
}

async function handleCategorySubmit(event) {
  event.preventDefault();
  if (state.isSavingCategory) return;
  triggerHaptic(8);
  const errEl = $('category-form-error');
  errEl.classList.add('hidden');

  const userId = getCurrentUserId();
  if (!userId) {
    errEl.textContent = 'Please sign in again.';
    errEl.classList.remove('hidden');
    return;
  }

  const name = $('category-name').value.trim();
  const typeUpper = $('category-type').value;
  const typeLower = String(typeUpper || 'EXPENSE').toLowerCase() === 'income' ? 'income' : 'expense';
  const icon = ($('category-emoji').value || '☕').trim();
  const color = sanitizeColor($('category-color').value, '#D92B2B');

  if (!name) {
    errEl.textContent = 'Category name is required.';
    errEl.classList.remove('hidden');
    return;
  }

  const exists = getCategoriesForType(typeLower).some((c) => c.name.toLowerCase() === name.toLowerCase());
  if (exists) {
    errEl.textContent = 'That category already exists.';
    errEl.classList.remove('hidden');
    return;
  }

  const submitBtn = $('category-submit-btn');
  state.isSavingCategory = true;
  setButtonBusy(submitBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Adding...');

  try {
    const saved = await saveLocalAndQueue('categories', {
      id: newId(),
      user_id: userId,
      name,
      type: typeLower,
      icon,
      color
    });

    // Place new category cleanly right before "Other" in saved sort order
    const orderMap = readCategoryOrderMap();
    const existingMovable = sortCategories(state.categories).filter((c) => !isOtherCategory(c));
    orderMap[String(saved.id)] = isOtherCategory(saved) ? 999999 : existingMovable.length;
    writeCategoryOrderMap(orderMap);

    await refreshFromDexie();
    $('category-name').value = '';
    categoryColorPicker?.closePopover();
    updateCategoryPreview();
    renderCategoryModalList();

    if ($('transactionType').value === typeUpper) {
      populateCategorySelect(typeUpper, saved.id);
    }
    showToast('Category added');
  } catch (err) {
    errEl.textContent = err?.message || 'Could not add category.';
    errEl.classList.remove('hidden');
  } finally {
    state.isSavingCategory = false;
    setButtonBusy(submitBtn, false, '', 'Add category <span>→</span>');
  }
}

function handleDeleteCategory(id) {
  openDeleteCategoryModal(id);
}

function getExportFilterSummary(stats) {
  const accounts = getEffectiveAccounts();
  let walletSummary = 'All Wallets';
  if (stats.selectedWalletIds.length > 0 && stats.selectedWalletIds.length < accounts.length) {
    const names = stats.selectedWalletIds
      .map((id) => accounts.find((a) => String(a.id) === String(id))?.name)
      .filter(Boolean);
    if (names.length) walletSummary = names.join(', ');
  } else if (state.selectedAccountId !== 'all') {
    const activeAcc = accounts.find((a) => String(a.id) === String(state.selectedAccountId));
    if (activeAcc) walletSummary = activeAcc.name;
  }
  const typeLabel = stats.typeFilter === 'all' ? 'All types' : stats.typeFilter;
  return { walletSummary, typeLabel };
}

function requestExport(format) {
  triggerHaptic(8);
  const stats = getFilteredHistoryTransactions();
  if (stats.filtered.length === 0) {
    showToast('No transactions to export.');
    return;
  }

  state.pendingExportFormat = format === 'pdf' ? 'pdf' : 'csv';
  const formatUpper = state.pendingExportFormat.toUpperCase();
  const { walletSummary, typeLabel } = getExportFilterSummary(stats);
  const count = stats.filtered.length;
  const countLabel = `${count} transaction${count === 1 ? '' : 's'}`;

  const eyebrowEl = $('export-confirm-eyebrow');
  const titleEl = $('exportConfirmTitle');
  const msgEl = $('export-confirm-message');
  const summaryEl = $('export-confirm-summary');
  const confirmBtn = $('confirm-export-btn');

  if (eyebrowEl) eyebrowEl.textContent = `EXPORT ${formatUpper} REPORT`;
  if (titleEl) titleEl.textContent = `Export ${formatUpper}?`;
  if (msgEl) {
    msgEl.textContent = `Export ${formatUpper} report for ${walletSummary} (${countLabel})?`;
  }
  if (summaryEl) {
    summaryEl.innerHTML = `
      <div class="delete-tx-summary-left">
        <strong>${escapeHtml(walletSummary)}</strong>
        <span>Type: ${escapeHtml(typeLabel)}${stats.query ? ` · Search: "${escapeHtml(stats.query)}"` : ''}</span>
      </div>
      <div class="delete-tx-summary-right">
        <strong>${escapeHtml(countLabel)}</strong>
        <span>${escapeHtml(formatUpper)}</span>
      </div>
    `;
  }
  if (confirmBtn) confirmBtn.innerHTML = `Export ${formatUpper} <span>→</span>`;

  openModalElement('export-confirm-modal', 'confirm-export-btn');
}

function closeExportConfirmModal() {
  state.pendingExportFormat = null;
  closeModalElement('export-confirm-modal');
}

function confirmExportAction() {
  const format = state.pendingExportFormat;
  closeExportConfirmModal();
  if (format === 'pdf') {
    exportTransactionsPdf();
  } else if (format === 'csv') {
    exportTransactionsCsv();
  }
}

// Export CSV
function exportTransactionsCsv() {
  triggerHaptic(8);
  const { filtered: txns } = getFilteredHistoryTransactions();
  if (txns.length === 0) {
    showToast('No transactions to export.');
    return;
  }

  const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['Date', 'Description', 'Type', 'Category', 'Account', 'To Account', 'Amount'].join(','),
    ...txns.map((tx) => [
      csvCell(tx.date),
      csvCell(tx.description),
      csvCell(tx.type),
      csvCell(tx.category),
      csvCell(tx.accountName),
      csvCell(tx.toAccountName || ''),
      csvCell(tx.amount)
    ].join(','))
  ];

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `yoriko-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast(`Exported ${txns.length} transactions`);
}

// Export PDF
async function exportTransactionsPdf() {
  triggerHaptic(8);
  const stats = getFilteredHistoryTransactions();
  const { filtered: txns, query, typeFilter, selectedWalletIds, totalIncome, totalExpense, netFlow } = stats;
  if (txns.length === 0) {
    showToast('No transactions to export.');
    return;
  }

  const formatPdfAmount = (amt, prefix = '') => {
    const num = Number(amt) || 0;
    const formatted = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(num);
    return `${prefix}INR ${formatted}`;
  };

  const accounts = getEffectiveAccounts();
  let walletSummary = 'All Wallets';
  if (selectedWalletIds.length > 0 && selectedWalletIds.length < accounts.length) {
    const names = selectedWalletIds
      .map((id) => accounts.find((a) => String(a.id) === String(id))?.name)
      .filter(Boolean);
    if (names.length) walletSummary = names.join(', ');
  } else if (state.selectedAccountId !== 'all') {
    const activeAcc = accounts.find((a) => String(a.id) === String(state.selectedAccountId));
    if (activeAcc) walletSummary = activeAcc.name;
  }

  const filterParts = [
    `Wallets: ${walletSummary}`,
    `Type: ${typeFilter === 'all' ? 'All Types' : typeFilter}`
  ];
  if (query) filterParts.push(`Search: "${query}"`);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 40;

  // Report Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('Yoriko - Transaction History Report', margin, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const holder = getDisplayName();
  const generatedAt = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  doc.text(`Account Holder: ${holder}   |   Generated: ${generatedAt}`, margin, 62);
  doc.text(`Active Filters: ${filterParts.join('  |  ')}`, margin, 77, { maxWidth: pageWidth - margin * 2 });

  // Summary Strip
  const stripY = 96;
  const stripW = pageWidth - margin * 2;
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(margin, stripY, stripW, 44, 6, 6, 'F');

  const colW = stripW / 4;
  const netPrefix = netFlow >= 0 ? '+' : '-';
  const summaryItems = [
    { label: 'TOTAL TRANSACTIONS', value: String(txns.length) },
    { label: 'TOTAL INCOME', value: formatPdfAmount(totalIncome, '+') },
    { label: 'TOTAL EXPENSES', value: formatPdfAmount(totalExpense, '-') },
    { label: 'NET FLOW', value: formatPdfAmount(Math.abs(netFlow), netPrefix) }
  ];

  summaryItems.forEach((item, idx) => {
    const x = margin + colW * idx + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label, x, stripY + 16);
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(item.value, x, stripY + 32);
  });

  // Transaction Table
  const tableRows = txns.map((tx) => {
    const walletLabel = tx.type === 'TRANSFER' && tx.toAccountName
      ? `${tx.accountName || 'Wallet'} -> ${tx.toAccountName}`
      : (tx.accountName || 'Wallet');
    const amountPrefix = tx.type === 'INCOME' ? '+' : tx.type === 'TRANSFER' ? '' : '-';
    const desc = `${tx.description || ''}${tx.isPending ? ' (pending)' : ''}`;
    return [
      formatDate(tx.date) || tx.date || '',
      tx.type || '',
      tx.category || 'General',
      walletLabel,
      desc,
      formatPdfAmount(tx.amount, amountPrefix)
    ];
  });

  autoTable(doc, {
    startY: stripY + 58,
    margin: { left: margin, right: margin },
    head: [['Date', 'Type', 'Category', 'Wallet', 'Description', 'Amount']],
    body: tableRows,
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [30, 41, 59],
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [248, 250, 252],
      fontStyle: 'bold'
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    columnStyles: {
      0: { cellWidth: 68 },
      1: { cellWidth: 56 },
      2: { cellWidth: 74 },
      3: { cellWidth: 96 },
      4: { cellWidth: 'auto' },
      5: { cellWidth: 88, halign: 'right', fontStyle: 'bold' }
    }
  });

  const fileName = `Yoriko_History_${new Date().toISOString().slice(0, 10)}.pdf`;
  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const Filesystem = window.Capacitor?.Plugins?.Filesystem;
  const Share = window.Capacitor?.Plugins?.Share;

  if (isNative && Filesystem && Share) {
    try {
      const dataUri = doc.output('datauristring');
      const base64 = dataUri.split(',')[1];
      const writeRes = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: 'CACHE'
      });
      await Share.share({
        title: fileName,
        text: 'Yoriko Transaction History Report',
        url: writeRes.uri,
        dialogTitle: 'Save or Share PDF'
      });
      showToast(`Prepared ${fileName}`);
      return;
    } catch (err) {
      if (err?.message && /cancel/i.test(err.message)) {
        return;
      }
      showToast(`Could not share PDF: ${err?.message || 'Unknown error'}`, 'error');
      return;
    }
  }

  doc.save(fileName);
  showToast(`Exported ${fileName}`);
}

// Friends & IOUs View & Modals
function setActiveView(view) {
  state.activeView = view === 'debts' ? 'debts' : 'overview';
  const isDebts = state.activeView === 'debts';

  const overviewEl = $('overview-view');
  const debtsEl = $('debts-view');
  if (overviewEl) overviewEl.classList.toggle('hidden', isDebts);
  if (debtsEl) {
    debtsEl.classList.toggle('hidden', !isDebts);
    if (isDebts) triggerViewFade(debtsEl);
  }

  $('nav-overview-link')?.classList.toggle('active', !isDebts);
  $('nav-debts-btn')?.classList.toggle('active', isDebts);
  if (isDebts) {
    updateMobileDockActive('ious');
  } else {
    syncMobileDockFromScroll();
  }
  const pageTitle = $('pageTitle');
  if (pageTitle) pageTitle.textContent = isDebts ? 'IOUs' : '';

  if (isDebts) {
    renderDebtsSummaryAndView();
  }
}

let lastMobileDockTab = '';
let mobileDockSpyPausedUntil = 0;
let mobileDockSpyTimer = null;
let mobileDockSpyBound = false;
let mobileDockSpyRaf = null;

function updateMobileDockActive(tabKey) {
  if (!tabKey || tabKey === lastMobileDockTab) return;
  const dock = $('mobile-nav-dock');
  if (!dock) return;
  lastMobileDockTab = tabKey;
  dock.querySelectorAll('.mob-nav-tab').forEach((btn) => {
    const isActive = btn.dataset.mobileNav === tabKey;
    btn.classList.toggle('active', isActive);
    if (isActive) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
}

function pauseMobileDockSpy(durationMs = 550) {
  mobileDockSpyPausedUntil = Date.now() + durationMs;
  if (mobileDockSpyTimer) {
    window.clearTimeout(mobileDockSpyTimer);
  }
  mobileDockSpyTimer = window.setTimeout(() => {
    mobileDockSpyPausedUntil = 0;
    mobileDockSpyTimer = null;
    syncMobileDockFromScroll();
  }, durationMs);
}

function clearMobileDockSpyPause() {
  if (mobileDockSpyTimer) {
    window.clearTimeout(mobileDockSpyTimer);
    mobileDockSpyTimer = null;
  }
  mobileDockSpyPausedUntil = 0;
}

function isAtAccountsHeading() {
  const el = $('accounts-section-heading');
  if (!el) return false;
  const topbar = document.querySelector('.topbar');
  const topbarBottom = topbar ? topbar.getBoundingClientRect().bottom : 64;
  const top = el.getBoundingClientRect().top;
  return top >= topbarBottom - 40 && top <= topbarBottom + 160;
}

function syncMobileDockFromScroll() {
  const dock = $('mobile-nav-dock');
  if (!dock) return;
  if (window.innerWidth > 768) return;

  const walletModal = $('wallet-modal');
  if (walletModal && !walletModal.classList.contains('hidden')) {
    updateMobileDockActive('wallets');
    return;
  }

  if (state.activeView === 'debts') {
    updateMobileDockActive('ious');
    return;
  }

  if (Date.now() < mobileDockSpyPausedUntil) return;

  const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
  if (scrollY <= 24) {
    updateMobileDockActive('overview');
    return;
  }

  const docEl = document.documentElement;
  if (scrollY + window.innerHeight >= docEl.scrollHeight - 60) {
    updateMobileDockActive('history');
    return;
  }

  const focalY = window.innerHeight * 0.38;
  const txEl = $('transactions');
  const accountsEl = $('accounts-section-heading');
  const topbar = document.querySelector('.topbar');
  const topbarBottom = topbar ? topbar.getBoundingClientRect().bottom : 64;

  if (txEl && txEl.getBoundingClientRect().top <= focalY) {
    updateMobileDockActive('history');
  } else if (accountsEl && accountsEl.getBoundingClientRect().top <= topbarBottom + 160) {
    updateMobileDockActive('wallets');
  } else {
    updateMobileDockActive('overview');
  }
}

function initMobileDockScrollSpy() {
  if (mobileDockSpyBound) return;
  mobileDockSpyBound = true;

  const scheduleSync = () => {
    if (mobileDockSpyRaf !== null) return;
    mobileDockSpyRaf = window.requestAnimationFrame(() => {
      mobileDockSpyRaf = null;
      syncMobileDockFromScroll();
    });
  };

  window.addEventListener('scroll', scheduleSync, { passive: true });
  window.addEventListener('resize', scheduleSync, { passive: true });
  if ('onscrollend' in window) {
    window.addEventListener('scrollend', () => {
      if (mobileDockSpyPausedUntil > 0) {
        clearMobileDockSpyPause();
        syncMobileDockFromScroll();
      }
    }, { passive: true });
  }
  syncMobileDockFromScroll();
}

function renderDebtsSummaryAndView() {
  let totalReceive = 0;
  let totalPay = 0;

  const isDebtLent = (d) => {
    const dir = String(d.direction || 'lent').toLowerCase();
    return dir !== 'borrowed' && dir !== 'i_owe';
  };
  const isDebtSettled = (d) => Boolean(d.is_settled);

  const friendNames = new Set();
  for (const d of state.debts) {
    if (d.person_name) friendNames.add(d.person_name.trim());
    if (isDebtSettled(d)) continue;
    const amt = Number(d.amount) || 0;
    if (isDebtLent(d)) totalReceive += amt;
    else totalPay += amt;
  }

  const net = totalReceive - totalPay;

  const dashRec = $('dash-iou-receive');
  const dashPay = $('dash-iou-pay');
  if (dashRec) dashRec.textContent = `Receive ${formatCompactCurrency(totalReceive)}`;
  if (dashPay) dashPay.textContent = `Pay ${formatCompactCurrency(totalPay)}`;

  const datalist = $('debt-friends-datalist');
  if (datalist) {
    datalist.innerHTML = Array.from(friendNames)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => `<option value="${escapeHtml(name)}">`)
      .join('');
  }

  const recEl = $('debts-to-receive');
  const payEl = $('debts-to-pay');
  const netEl = $('debts-net-balance');
  const netLabel = $('debts-net-label');

  syncMicroHint(
    $('debts-grouped-list'),
    'ious-overview',
    'Track money lent or borrowed here without skewing your spending totals.',
    state.activeView === 'debts'
  );

  if (recEl) {
    recEl.textContent = formatCurrency(totalReceive);
    recEl.classList.toggle('is-zero', Math.abs(totalReceive) < 0.01);
  }
  if (payEl) {
    payEl.textContent = formatCurrency(totalPay);
    payEl.classList.toggle('is-zero', Math.abs(totalPay) < 0.01);
  }
  if (netEl) netEl.textContent = `${net >= 0 ? '+' : '-'}${formatCurrency(Math.abs(net))}`;
  if (netLabel) {
    netLabel.textContent = net > 0
      ? 'Overall in your favor'
      : net < 0
        ? 'Overall you owe friends'
        : 'All settled up';
  }

  // Update Overview Dashboard IOU Block
  const ovRec = $('ov-iou-receive');
  const ovPay = $('ov-iou-pay');
  const ovFriends = $('overview-iou-friends');
  if (ovRec) {
    ovRec.textContent = formatCurrency(totalReceive);
    ovRec.closest('.overview-iou-stat')?.classList.toggle('is-zero', Math.abs(totalReceive) < 0.01);
  }
  if (ovPay) {
    ovPay.textContent = formatCurrency(totalPay);
    ovPay.closest('.overview-iou-stat')?.classList.toggle('is-zero', Math.abs(totalPay) < 0.01);
  }
  if (ovFriends) {
    const activeByFriend = new Map();
    for (const d of state.debts) {
      if (isDebtSettled(d)) continue;
      const rawName = (d.person_name || 'Friend').trim();
      const key = rawName.toLowerCase();
      if (!activeByFriend.has(key)) {
        activeByFriend.set(key, { name: rawName, net: 0 });
      }
      const entry = activeByFriend.get(key);
      const amt = Number(d.amount) || 0;
      entry.net += isDebtLent(d) ? amt : -amt;
    }
    const topFriends = Array.from(activeByFriend.values())
      .filter((f) => Math.abs(f.net) >= 0.01)
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
      .slice(0, 3);

    if (topFriends.length === 0) {
      ovFriends.innerHTML = '<span class="muted" style="font-size:12px;grid-column:1/-1;">No active IOUs. Tap "+ Add IOU" to track shared expenses.</span>';
    } else {
      ovFriends.innerHTML = topFriends.map((f) => {
        const cls = f.net > 0 ? 'receive' : 'pay';
        const label = f.net > 0 ? `+${formatCurrency(f.net)}` : `-${formatCurrency(Math.abs(f.net))}`;
        return `
          <div class="overview-iou-friend-card">
            <div class="overview-iou-friend-left">
              <span class="friend-avatar">${escapeHtml(getInitials(f.name))}</span>
              <strong>${escapeHtml(f.name)}</strong>
            </div>
            <span class="friend-net-badge ${cls}">${label}</span>
          </div>
        `;
      }).join('');
    }
  }

  const container = $('debts-grouped-list');
  if (!container) return;

  const filtered = state.debts.filter((d) => {
    if (state.debtFilter === 'settled') return isDebtSettled(d);
    if (isDebtSettled(d)) return false;
    if (state.debtFilter === 'LENT') return isDebtLent(d);
    if (state.debtFilter === 'BORROWED') return !isDebtLent(d);
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="panel empty-state">
        <strong>No ${state.debtFilter === 'settled' ? 'settled IOUs' : 'active IOUs'} found</strong>
        <p>Tap "+ Add IOU" to track money lent to or borrowed from friends.</p>
      </div>
    `;
    return;
  }

  const groups = new Map();
  for (const debt of filtered) {
    const rawName = (debt.person_name || 'Friend').trim();
    const key = rawName.toLowerCase();
    if (!groups.has(key)) {
      groups.set(key, { name: rawName, entries: [], netActive: 0 });
    }
    const g = groups.get(key);
    g.entries.push(debt);
    if (!isDebtSettled(debt)) {
      const amt = Number(debt.amount) || 0;
      g.netActive += isDebtLent(debt) ? amt : -amt;
    }
  }

  container.innerHTML = Array.from(groups.values()).map((group) => {
    const netCls = group.netActive > 0 ? 'receive' : group.netActive < 0 ? 'pay' : 'settled';
    const netText = group.netActive > 0
      ? `Owes you ${formatCurrency(group.netActive)}`
      : group.netActive < 0
        ? `You owe ${formatCurrency(Math.abs(group.netActive))}`
        : 'Settled';

    return `
      <article class="friend-group-card">
        <div class="friend-group-head">
          <div class="friend-identity">
            <span class="friend-avatar">${escapeHtml(getInitials(group.name))}</span>
            <strong>${escapeHtml(group.name)}</strong>
          </div>
          <span class="friend-net-badge ${netCls}">${escapeHtml(netText)}</span>
        </div>
        <div class="friend-entries">
          ${group.entries.map((d) => {
            const lent = isDebtLent(d);
            const typeLower = lent ? 'lent' : 'borrowed';
            const typeLabel = lent ? 'LENT' : 'BORROWED';
            const metaParts = [];
            if (d.note) metaParts.push(d.note);
            if (isDebtSettled(d) && d.settled_at) metaParts.push(`Settled ${formatDate(getIsoDatePart(d.settled_at))}`);
            else if (d.due_date) metaParts.push(`Due ${formatDate(getIsoDatePart(d.due_date))}`);

            return `
              <div class="debt-entry-row">
                <div class="debt-entry-main">
                  <div class="debt-entry-top">
                    <span class="debt-type-badge ${typeLower}">${typeLabel}</span>
                    <span class="debt-entry-amount">${formatCurrency(d.amount)}</span>
                  </div>
                  <span class="debt-entry-meta">${escapeHtml(metaParts.join(' · ') || 'No note')}</span>
                </div>
                <div class="debt-entry-actions">
                  ${!isDebtSettled(d) ? `<button type="button" class="settle-btn" data-settle-debt="${escapeHtml(d.id)}">Settle</button>` : ''}
                  <button type="button" class="row-menu" data-delete-debt="${escapeHtml(d.id)}" title="Delete IOU" aria-label="Delete IOU">×</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </article>
    `;
  }).join('');
}

function renderOptionalWalletStrip(stripEl, inputEl, selectedId) {
  if (!stripEl || !inputEl) return;
  const accounts = getEffectiveAccounts();
  const selStr = selectedId ? String(selectedId) : '';
  inputEl.value = selStr;

  const noneActive = selStr === '';
  let html = `
    <button type="button" class="tx-wallet-chip ${noneActive ? 'active' : ''}" data-opt-wallet-id="" role="radio" aria-checked="${noneActive}" style="--chip-color:var(--muted)">
      <span class="tx-wallet-chip-dot"></span>
      <span class="tx-wallet-chip-copy">
        <strong>Don't affect wallet</strong>
        <span>Track only</span>
      </span>
    </button>
  `;

  html += accounts.map((a) => {
    const isActive = selStr === String(a.id);
    const color = sanitizeColor(a.color, '#30d158');
    return `
      <button type="button" class="tx-wallet-chip ${isActive ? 'active' : ''}" data-opt-wallet-id="${a.id}" role="radio" aria-checked="${isActive}" style="--chip-color:${color}">
        <span class="tx-wallet-chip-dot"></span>
        <span class="tx-wallet-chip-copy">
          <strong>${escapeHtml(a.name)}</strong>
          <span>${formatCurrency(a.currentBalance)}</span>
        </span>
      </button>
    `;
  }).join('');

  stripEl.innerHTML = html;
}

function setDebtKeypadAmount(raw) {
  state.debtKeypadValue = raw;
  const display = $('debt-amount-display');
  const input = $('debt-amount');
  if (display) display.textContent = formatKeypadDisplay(raw);
  if (input) input.value = raw;
}

function toggleDebtKeypad(forceOpen) {
  const keypad = $('debt-keypad');
  const hint = $('debt-amount-hint');
  if (!keypad) return;
  const shouldOpen = forceOpen !== undefined ? forceOpen : keypad.classList.contains('hidden');
  keypad.classList.toggle('hidden', !shouldOpen);
  if (hint) hint.classList.toggle('hidden', shouldOpen);
}

function handleDebtKeypadInput(key) {
  triggerHaptic(8);
  if (key === 'done') {
    toggleDebtKeypad(false);
    return;
  }
  let next = state.debtKeypadValue || '';
  if (key === 'backspace') {
    next = next.slice(0, -1);
  } else if (key === 'clear') {
    next = '';
  } else if (key === '.') {
    if (next.includes('.')) return;
    next = next === '' ? '0.' : `${next}.`;
  } else if (/^\d$/.test(key)) {
    const [, dec = ''] = next.split('.');
    if (next.includes('.') && dec.length >= 2) return;
    if (next === '0') next = key;
    else if (next.length < 10) next = next + key;
  } else {
    return;
  }
  setDebtKeypadAmount(next);
}

function setDebtDueDate(isoDate) {
  const clean = isoDate || '';
  const input = $('debt-due-date');
  const btn = $('debt-due-date-btn');
  const clearBtn = $('debt-due-date-clear');
  if (input) input.value = clean;
  if (btn) {
    btn.textContent = clean ? formatChipDate(clean) : 'No due date';
    btn.classList.toggle('active', Boolean(clean));
  }
  if (clearBtn) clearBtn.classList.toggle('hidden', !clean);

  if (clean) {
    const parsed = new Date(`${clean}T00:00:00`);
    if (!Number.isNaN(parsed.getTime())) {
      state.debtCalYear = parsed.getFullYear();
      state.debtCalMonth = parsed.getMonth();
    }
  }
  if (!$('debt-calendar-popover')?.classList.contains('hidden')) {
    renderDebtCalendarPopover();
  }
}

function renderDebtCalendarPopover() {
  const daysEl = $('debt-cal-days');
  const labelEl = $('debt-cal-month-label');
  if (!daysEl || !labelEl) return;

  const year = state.debtCalYear;
  const month = state.debtCalMonth;
  const monthDate = new Date(year, month, 1);
  labelEl.textContent = monthDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const firstWeekday = monthDate.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDays = new Date(year, month, 0).getDate();
  const selectedIso = $('debt-due-date')?.value || '';
  const todayIso = getLocalIsoDate(0);

  const cells = [];
  for (let i = firstWeekday - 1; i >= 0; i--) {
    const dayNum = prevMonthDays - i;
    const d = new Date(year, month - 1, dayNum);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push({ day: dayNum, iso, outside: true });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push({ day, iso, outside: false });
  }
  const trailing = (7 - (cells.length % 7)) % 7;
  for (let day = 1; day <= trailing; day++) {
    const d = new Date(year, month + 1, day);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push({ day, iso, outside: true });
  }

  daysEl.innerHTML = cells.map((cell) => {
    const classes = ['calendar-day'];
    if (cell.outside) classes.push('is-outside');
    if (cell.iso === todayIso) classes.push('is-today');
    if (cell.iso === selectedIso) classes.push('is-selected');
    return `<button type="button" class="${classes.join(' ')}" data-debt-cal-date="${cell.iso}" aria-label="${formatChipDate(cell.iso)}">${cell.day}</button>`;
  }).join('');
}

function toggleDebtCalendarPopover(forceOpen) {
  const popover = $('debt-calendar-popover');
  const btn = $('debt-due-date-btn');
  if (!popover || !btn) return;
  const shouldOpen = forceOpen !== undefined ? forceOpen : popover.classList.contains('hidden');
  popover.classList.toggle('hidden', !shouldOpen);
  btn.setAttribute('aria-expanded', String(shouldOpen));
  if (shouldOpen) renderDebtCalendarPopover();
}

function shiftDebtCalendarMonth(delta) {
  triggerHaptic(8);
  const next = new Date(state.debtCalYear, state.debtCalMonth + delta, 1);
  state.debtCalYear = next.getFullYear();
  state.debtCalMonth = next.getMonth();
  renderDebtCalendarPopover();
}

function setDebtType(type) {
  triggerHaptic(8);
  $('debt-type').value = type;
  const form = $('debt-form');
  if (form) form.dataset.debtMode = type;
  document.querySelectorAll('.debt-type-option').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.debtType === type);
  });
}

function openDebtModal() {
  $('debt-form')?.reset();
  $('debt-form-error').classList.add('hidden');
  setDebtKeypadAmount('');
  toggleDebtKeypad(false);
  setDebtDueDate('');
  toggleDebtCalendarPopover(false);
  setDebtType('LENT');
  renderOptionalWalletStrip($('debt-account-strip'), $('debt-account'), '');
  openModalElement('debt-modal', 'debt-amount-display');
}

function closeDebtModal() {
  toggleDebtCalendarPopover(false);
  closeModalElement('debt-modal');
}

async function handleDebtSubmit(event) {
  event.preventDefault();
  if (state.isSavingDebt) return;
  triggerHaptic(10);
  const errEl = $('debt-form-error');
  errEl.classList.add('hidden');

  const userId = getCurrentUserId();
  if (!userId) {
    errEl.textContent = 'Please sign in again.';
    errEl.classList.remove('hidden');
    return;
  }

  const personName = $('debt-person').value.trim();
  const type = $('debt-type').value;
  const direction = type === 'BORROWED' ? 'borrowed' : 'lent';
  const amount = Number($('debt-amount').value || state.debtKeypadValue);
  const walletId = $('debt-account').value || null;
  const note = $('debt-note').value.trim() || null;
  const dueDate = $('debt-due-date').value || null;

  if (!Number.isFinite(amount) || amount <= 0) {
    errEl.textContent = 'Please tap the amount to enter a value greater than 0.';
    errEl.classList.remove('hidden');
    toggleDebtKeypad(true);
    return;
  }
  if (!personName) {
    errEl.textContent = 'Friend name is required.';
    errEl.classList.remove('hidden');
    return;
  }

  const submitBtn = $('debt-submit-btn');
  state.isSavingDebt = true;
  setButtonBusy(submitBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Saving...');
  try {
    await saveLocalAndQueue('debts', {
      id: newId(),
      user_id: userId,
      person_name: personName,
      direction,
      amount,
      note,
      due_date: dueDate,
      is_settled: false
    });

    // If a wallet is selected, also create a matching transaction so wallet balance reflects it
    if (walletId) {
      await saveLocalAndQueue('transactions', {
        id: newId(),
        user_id: userId,
        wallet_id: walletId,
        to_wallet_id: null,
        category_id: null,
        type: direction === 'lent' ? 'expense' : 'income',
        amount,
        description: note || (direction === 'lent' ? `Lent to ${personName}` : `Borrowed from ${personName}`),
        occurred_at: new Date().toISOString()
      });
    }

    closeDebtModal();
    await refreshFromDexie();
    renderAll();
    showToast(navigator.onLine ? 'IOU saved' : 'IOU saved offline · will sync');
  } catch (err) {
    errEl.textContent = err?.message || 'Could not save IOU.';
    errEl.classList.remove('hidden');
  } finally {
    state.isSavingDebt = false;
    setButtonBusy(submitBtn, false, '', 'Save IOU <span>→</span>');
  }
}

function openSettleDebtModal(id) {
  const debt = state.debts.find((d) => String(d.id) === String(id));
  if (!debt) return;
  triggerHaptic(8);
  state.pendingSettleDebtId = debt.id;

  const isLent = String(debt.direction || 'lent').toLowerCase() !== 'borrowed' && String(debt.direction || '').toLowerCase() !== 'i_owe';
  const actionText = isLent
    ? `Receiving repayment from ${debt.person_name} (remaining ${formatCurrency(debt.amount)}).`
    : `Paying back ${debt.person_name} (remaining ${formatCurrency(debt.amount)}).`;
  $('settle-debt-summary').textContent = actionText;
  $('settle-amount').value = Number(debt.amount).toFixed(2);
  $('settle-amount').max = Number(debt.amount).toFixed(2);
  $('settle-form-error').classList.add('hidden');

  const defaultWallet = state.lastUsedWalletId || '';
  renderOptionalWalletStrip($('settle-account-strip'), $('settle-account'), defaultWallet);
  openModalElement('settle-debt-modal', 'settle-amount');
}

function closeSettleDebtModal() {
  state.pendingSettleDebtId = null;
  closeModalElement('settle-debt-modal');
}

async function handleSettleDebtSubmit(event) {
  event.preventDefault();
  if (state.isSettlingDebt || !state.pendingSettleDebtId) return;
  triggerHaptic(10);
  const errEl = $('settle-form-error');
  errEl.classList.add('hidden');

  const userId = getCurrentUserId();
  const debt = state.debts.find((d) => String(d.id) === String(state.pendingSettleDebtId));
  if (!debt || !userId) {
    errEl.textContent = 'IOU not found.';
    errEl.classList.remove('hidden');
    return;
  }

  const settleVal = Number($('settle-amount').value);
  const walletId = $('settle-account').value || null;
  const remaining = Number(debt.amount);

  if (!Number.isFinite(settleVal) || settleVal <= 0 || settleVal > remaining) {
    errEl.textContent = 'Enter a valid amount up to the remaining balance.';
    errEl.classList.remove('hidden');
    return;
  }

  const isPartial = settleVal < remaining - 0.004;
  const submitBtn = $('settle-submit-btn');
  state.isSettlingDebt = true;
  setButtonBusy(submitBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Settling...');

  try {
    const now = new Date().toISOString();
    if (isPartial) {
      await saveLocalAndQueue('debts', {
        ...debt,
        amount: Number((remaining - settleVal).toFixed(2))
      });
    } else {
      await saveLocalAndQueue('debts', {
        ...debt,
        is_settled: true
      });
    }

    if (walletId) {
      const isLent = String(debt.direction || 'lent').toLowerCase() !== 'borrowed' && String(debt.direction || '').toLowerCase() !== 'i_owe';
      await saveLocalAndQueue('transactions', {
        id: newId(),
        user_id: userId,
        wallet_id: walletId,
        to_wallet_id: null,
        category_id: null,
        type: isLent ? 'income' : 'expense',
        amount: settleVal,
        description: isLent
          ? `Repayment from ${debt.person_name}`
          : `Repayment to ${debt.person_name}`,
        occurred_at: now
      });
    }

    closeSettleDebtModal();
    await refreshFromDexie();
    renderAll();
    showToast(isPartial ? 'Partial repayment recorded' : 'IOU settled');
  } catch (err) {
    errEl.textContent = err?.message || 'Could not settle IOU.';
    errEl.classList.remove('hidden');
  } finally {
    state.isSettlingDebt = false;
    setButtonBusy(submitBtn, false, '', 'Confirm Settle <span>✓</span>');
  }
}

// Profile Modal & Unified Avatar Picker
function renderPresetAvatarGrid() {
  const grid = $('preset-avatar-grid');
  if (!grid) return;
  const active = state.pendingAvatar || '';
  grid.innerHTML = PRESET_AVATARS.map((preset) => {
    const isActive = active === preset.id;
    return `<button type="button" class="preset-avatar-btn ${isActive ? 'active' : ''}" data-preset-avatar="${escapeHtml(preset.id)}" role="radio" aria-checked="${isActive}" aria-label="${escapeHtml(preset.label)}" title="${escapeHtml(preset.label)}">${preset.svg}</button>`;
  }).join('');
}

function updateProfileAvatarPreview() {
  const preview = $('profile-avatar-preview');
  const nameVal = $('profile-name')?.value?.trim() || getDisplayName();
  const active = state.pendingAvatar || '';
  renderUserAvatar(preview, { avatar: active, name: nameVal });

  const hasCustom = Boolean(active);
  $('profile-avatar-remove')?.classList.toggle('hidden', !hasCustom);
  $('profile-avatar-initials-btn')?.classList.toggle('active', !hasCustom);

  document.querySelectorAll('#preset-avatar-grid .preset-avatar-btn').forEach((btn) => {
    const isActive = btn.dataset.presetAvatar === active;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  });
}

function openProfileModal(defaultTab = 'profile') {
  $('profile-name').value = getDisplayName();
  state.pendingAvatar = state.avatar || '';
  const fileInput = $('profile-avatar-file');
  if (fileInput) fileInput.value = '';
  $('profile-form-error').classList.add('hidden');
  renderPresetAvatarGrid();
  updateProfileAvatarPreview();
  syncThemeCardSelection(state.accent);
  setProfileTab(defaultTab);
  renderReminderUI();
  openModalElement('profile-modal', defaultTab === 'profile' ? 'profile-name' : 'profile-tab-preferences');
}

function setProfileTab(tab) {
  const mode = tab === 'preferences' ? 'preferences' : 'profile';
  const tabs = $('profile-tabs');
  if (tabs) tabs.dataset.mode = mode;
  $('profile-tab-profile')?.classList.toggle('active', mode === 'profile');
  $('profile-tab-preferences')?.classList.toggle('active', mode === 'preferences');
  $('profile-tab-profile')?.setAttribute('aria-selected', String(mode === 'profile'));
  $('profile-tab-preferences')?.setAttribute('aria-selected', String(mode === 'preferences'));
  $('profile-panel-profile')?.classList.toggle('hidden', mode !== 'profile');
  $('profile-panel-preferences')?.classList.toggle('hidden', mode !== 'preferences');
  if (mode === 'preferences') renderReminderUI();
}

function closeProfileModal() {
  closeModalElement('profile-modal');
}

async function handleProfileSubmit(event) {
  event.preventDefault();
  if (state.isSavingProfile) return;
  triggerHaptic(8);
  const errEl = $('profile-form-error');
  errEl.classList.add('hidden');

  const userId = getCurrentUserId();
  const fullName = $('profile-name').value.trim();
  if (!fullName) {
    errEl.textContent = 'Display name is required.';
    errEl.classList.remove('hidden');
    return;
  }
  if (!userId) {
    errEl.textContent = 'Please sign in again.';
    errEl.classList.remove('hidden');
    return;
  }

  const nextAvatar = state.pendingAvatar || '';
  // Instant local UI update & offline-first persistence (zero latency)
  state.avatar = nextAvatar;
  try {
    if (nextAvatar) localStorage.setItem(STORAGE_KEYS.avatar, nextAvatar);
    else localStorage.removeItem(STORAGE_KEYS.avatar);
  } catch {
    // Ignore storage quota errors
  }
  renderProfileAndGreeting();

  const submitBtn = $('profile-form')?.querySelector('button[type="submit"]');
  state.isSavingProfile = true;
  setButtonBusy(submitBtn, true, '<span class="btn-spinner" aria-hidden="true"></span> Saving...');
  try {
    const updated = await saveLocalAndQueue('profiles', {
      ...(state.profile || {}),
      id: userId,
      display_name: fullName,
      currency: state.profile?.currency || 'INR',
      theme_accent: normalizeThemeAccent(state.accent || state.profile?.theme_accent)
    });
    state.profile = updated;

    // Persist avatar_url + full_name + theme_accent to Supabase Auth metadata (and profiles if column exists)
    if (navigator.onLine && supabase) {
      await supabase.auth.updateUser({
        data: { full_name: fullName, avatar_url: nextAvatar || null, theme_accent: state.accent }
      }).catch(() => {});

      try {
        await supabase
          .from('profiles')
          .update({ avatar_url: nextAvatar || null })
          .eq('id', userId);
      } catch {
        // Safely ignore if avatar_url column hasn't been added to public.profiles
      }
    }

    closeProfileModal();
    renderProfileAndGreeting();
    showToast('Profile updated');
  } catch (err) {
    errEl.textContent = err?.message || 'Could not update profile.';
    errEl.classList.remove('hidden');
  } finally {
    state.isSavingProfile = false;
    setButtonBusy(submitBtn, false, '', 'Save changes <span>→</span>');
  }
}

// Sidebar & Mobile Navigation
function syncSidebarToggleAria(isOpen) {
  const btn = $('sidebar-toggle');
  if (!btn) return;
  btn.setAttribute('aria-expanded', String(isOpen));
  btn.classList.toggle('sidebar-open', isOpen);
}

function applySidebarState() {
  const shell = $('app-shell');
  const sidebar = $('sidebar');
  if (!shell) return;
  if (window.innerWidth > 767) {
    shell.classList.toggle('sidebar-collapsed', state.sidebarCollapsed);
    syncSidebarToggleAria(!state.sidebarCollapsed);
  } else {
    shell.classList.remove('sidebar-collapsed');
    syncSidebarToggleAria(Boolean(sidebar?.classList.contains('open')));
  }
}

function toggleSidebar(open) {
  const sidebar = $('sidebar');
  const overlay = $('sidebar-overlay');
  if (window.innerWidth > 767 && open === undefined) {
    state.sidebarCollapsed = !state.sidebarCollapsed;
    localStorage.setItem(STORAGE_KEYS.sidebarCollapsed, state.sidebarCollapsed ? '1' : '0');
    applySidebarState();
    return;
  }
  const shouldOpen = open !== undefined ? open : !sidebar.classList.contains('open');
  sidebar.classList.toggle('open', shouldOpen);
  overlay.classList.toggle('hidden', !shouldOpen);
  $('app-shell')?.classList.toggle('drawer-open', shouldOpen);
  syncSidebarToggleAria(shouldOpen);
  $('mobile-themes-btn')?.classList.toggle('active', shouldOpen);
  updateBodyScrollLock();
}

// Event Listeners & Boot
function bindEvents() {
  // Landing page CTAs -> smooth transition into Auth screen
  const apkLink = $('landing-nav-download-apk');
  if (apkLink) apkLink.setAttribute('href', LATEST_APK_URL);

  $('landing-nav-signin')?.addEventListener('click', () => {
    triggerHaptic(8);
    showAuthView('', 'login', true);
  });
  $('landing-open-web')?.addEventListener('click', () => {
    triggerHaptic(8);
    showAuthView('', 'login', true);
  });
  $('landing-get-started')?.addEventListener('click', () => {
    triggerHaptic(8);
    showAuthView('', 'register', true);
  });
  $('auth-back-landing')?.addEventListener('click', () => {
    triggerHaptic(8);
    if (!isNativePlatform()) showLandingView();
  });

  $('auth-tab-login').addEventListener('click', () => setAuthMode('login'));
  $('auth-tab-register').addEventListener('click', () => setAuthMode('register'));
  $('auth-form').addEventListener('submit', handleAuthSubmit);
  $('auth-google-btn')?.addEventListener('click', handleGoogleSignIn);
  $('auth-forgot-btn')?.addEventListener('click', () => setAuthMode('reset'));
  $('auth-secondary-btn')?.addEventListener('click', async () => {
    if (state.authMode === 'recovery') {
      state.isRecoveryPending = false;
      window.history.replaceState({}, document.title, window.location.pathname);
      try { await signOut(); } catch (_) {}
    }
    setAuthMode('login');
  });

  const wirePasswordToggle = (inputId, btnId) => {
    $(btnId)?.addEventListener('click', () => {
      const input = $(inputId);
      const btn = $(btnId);
      if (!input || !btn) return;
      triggerHaptic(6);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.setAttribute('aria-pressed', String(show));
      btn.querySelector('.eye-show')?.classList.toggle('hidden', show);
      btn.querySelector('.eye-hide')?.classList.toggle('hidden', !show);
    });
  };
  wirePasswordToggle('auth-password', 'auth-password-toggle');
  wirePasswordToggle('auth-confirm-password', 'auth-confirm-password-toggle');

  const bindModeSwitch = (id) => {
    $(id)?.addEventListener('click', (e) => {
      const btn = e.target.closest('.sidebar-mode-btn[data-mode-choice]');
      if (!btn) return;
      const nextTheme = btn.dataset.modeChoice === 'light' ? 'light' : 'dark';
      if (nextTheme !== state.theme) {
        persistThemePreference(nextTheme, state.accent);
      }
    });
  };
  bindModeSwitch('sidebar-mode-switch');
  bindModeSwitch('pref-mode-switch');
  $('landing-theme-toggle')?.addEventListener('click', () => {
    const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
    persistThemePreference(nextTheme, state.accent);
  });
  $('auth-theme-toggle')?.addEventListener('click', () => {
    const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
    persistThemePreference(nextTheme, state.accent);
  });

  $('profile-theme-grid')?.addEventListener('click', (e) => {
    const card = e.target.closest('.theme-card[data-theme-choice]');
    if (!card) return;
    const nextAccent = normalizeThemeAccent(card.dataset.themeChoice);
    persistThemePreference(state.theme, nextAccent);
  });

  $('edit-profile-btn').addEventListener('click', () => {
    toggleSidebar(false);
    openProfileModal();
  });
  $('user-initials')?.addEventListener('click', () => {
    triggerHaptic(8);
    if (window.innerWidth <= 767) toggleSidebar(false);
    openProfileModal();
  });
  $('user-initials')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (window.innerWidth <= 767) toggleSidebar(false);
      openProfileModal();
    }
  });
  $('close-profile-modal').addEventListener('click', closeProfileModal);
  $('cancel-profile-modal').addEventListener('click', closeProfileModal);
  $('profile-form').addEventListener('submit', handleProfileSubmit);
  $('profile-name')?.addEventListener('input', () => {
    if (!state.pendingAvatar) updateProfileAvatarPreview();
  });
  $('preset-avatar-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset-avatar]');
    if (!btn) return;
    triggerHaptic(8);
    state.pendingAvatar = btn.dataset.presetAvatar;
    $('profile-form-error')?.classList.add('hidden');
    updateProfileAvatarPreview();
  });
  $('profile-avatar-initials-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    state.pendingAvatar = '';
    $('profile-form-error')?.classList.add('hidden');
    updateProfileAvatarPreview();
  });
  $('profile-avatar-remove')?.addEventListener('click', () => {
    triggerHaptic(8);
    state.pendingAvatar = '';
    const fileInput = $('profile-avatar-file');
    if (fileInput) fileInput.value = '';
    $('profile-form-error')?.classList.add('hidden');
    updateProfileAvatarPreview();
  });
  $('profile-avatar-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const errEl = $('profile-form-error');
    errEl?.classList.add('hidden');
    try {
      const dataUrl = await cropImageFileToDataUrl(file, 256);
      state.pendingAvatar = dataUrl;
      updateProfileAvatarPreview();
      triggerHaptic(8);
    } catch (err) {
      if (errEl) {
        errEl.textContent = err?.message || 'Could not process image.';
        errEl.classList.remove('hidden');
      }
      e.target.value = '';
    }
  });

  $('logout-btn').addEventListener('click', async () => {
    triggerHaptic(10);
    toggleSidebar(false);
    try {
      await signOut();
    } catch {
      // Proceed with local sign-out even if network is offline
    }
    await clearSession(true);
    showAuthView();
  });

  $('top-user-initials').addEventListener('click', () => {
    triggerHaptic(8);
    openProfileModal();
  });

  $('sidebar-toggle').addEventListener('click', () => {
    triggerHaptic(8);
    toggleSidebar();
  });
  $('sidebar-overlay').addEventListener('click', () => toggleSidebar(false));
  $('resync-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    syncAndRefresh(true);
  });

  $('sidebar-manage-wallets-btn').addEventListener('click', () => {
    triggerHaptic(8);
    if (window.innerWidth <= 767) toggleSidebar(false);
    openWalletModal();
  });
  $('manage-categories-btn').addEventListener('click', () => {
    triggerHaptic(8);
    if (window.innerWidth <= 767) toggleSidebar(false);
    openCategoryModal();
  });
  $('viewCategories')?.addEventListener('click', (e) => {
    e.preventDefault();
    triggerHaptic(8);
    openCategoryModal();
  });
  $('export-pdf-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    closeBackupModal();
    requestExport('pdf');
  });
  $('export-csv-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    closeBackupModal();
    requestExport('csv');
  });

  // Backup & Restore Modal
  const setBackupTab = (tab) => {
    const isExport = tab === 'export';
    const tabsEl = $('backup-tabs');
    if (tabsEl) tabsEl.dataset.mode = isExport ? 'export' : 'import';
    $('backup-tab-export')?.classList.toggle('active', isExport);
    $('backup-tab-import')?.classList.toggle('active', !isExport);
    $('backup-tab-export')?.setAttribute('aria-selected', String(isExport));
    $('backup-tab-import')?.setAttribute('aria-selected', String(!isExport));
    $('backup-panel-export')?.classList.toggle('hidden', !isExport);
    $('backup-panel-import')?.classList.toggle('hidden', isExport);
    triggerViewFade(isExport ? $('backup-panel-export') : $('backup-panel-import'));
  };

  const resetBackupImportUI = () => {
    state.pendingBackupImport = null;
    const input = $('backup-file-input');
    if (input) input.value = '';
    $('backup-dropzone')?.classList.remove('has-file', 'is-dragover');
    if ($('backup-file-label')) $('backup-file-label').textContent = 'Choose a .json backup file';
    if ($('backup-file-hint')) {
      $('backup-file-hint').textContent = 'or drag & drop here';
      $('backup-file-hint').classList.remove('hidden');
    }
    $('backup-preview')?.classList.add('hidden');
    $('backup-import-error')?.classList.add('hidden');
    $('backup-skipped-warn')?.classList.add('hidden');
    const importBtn = $('backup-import-btn');
    if (importBtn) {
      importBtn.disabled = true;
      importBtn.innerHTML = 'Import Data <span>→</span>';
    }
    const mergeRadio = document.querySelector('input[name="backup-import-mode"][value="merge"]');
    if (mergeRadio) mergeRadio.checked = true;
  };

  const openBackupModal = (tab = 'export') => {
    $('exp-count-wallets').textContent = String(state.accounts.length);
    $('exp-count-categories').textContent = String(state.categories.length);
    $('exp-count-transactions').textContent = String(state.transactions.length);
    $('exp-count-debts').textContent = String(state.debts.length);
    $('backup-export-error')?.classList.add('hidden');
    resetBackupImportUI();
    setBackupTab(tab);
    openModalElement('backup-modal', tab === 'export' ? 'backup-download-btn' : 'backup-file-input');
  };

  const closeBackupModal = () => {
    resetBackupImportUI();
    closeModalElement('backup-modal');
  };

  const handleBackupFileSelected = async (file) => {
    if (!file) return;
    const errEl = $('backup-import-error');
    const warnEl = $('backup-skipped-warn');
    errEl?.classList.add('hidden');
    warnEl?.classList.add('hidden');

    const userId = getCurrentUserId();
    if (!userId) {
      if (errEl) {
        errEl.textContent = 'Please sign in before importing a backup.';
        errEl.classList.remove('hidden');
      }
      return;
    }

    try {
      const text = await file.text();
      const normalized = await parseAndNormalizeBackup(text, userId, {
        wallets: state.accounts,
        categories: state.categories
      });
      state.pendingBackupImport = normalized;

      $('backup-dropzone')?.classList.add('has-file');
      if ($('backup-file-label')) $('backup-file-label').textContent = file.name;
      if ($('backup-file-hint')) {
        $('backup-file-hint').textContent = `${(file.size / 1024).toFixed(1)} KB · Ready to import`;
        $('backup-file-hint').classList.remove('hidden');
      }
      if ($('backup-format-badge')) $('backup-format-badge').textContent = normalized.formatLabel;
      if ($('backup-preview-meta')) {
        $('backup-preview-meta').textContent = normalized.exportedAt
          ? `Exported ${new Date(normalized.exportedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`
          : 'Auto-converted';
      }
      $('imp-count-wallets').textContent = String(normalized.wallets.length);
      $('imp-count-categories').textContent = String(normalized.categories.length);
      $('imp-count-transactions').textContent = String(normalized.transactions.length);
      $('imp-count-debts').textContent = String(normalized.debts.length);

      if (normalized.skippedTransactions > 0 && warnEl) {
        warnEl.textContent = `Note: ${normalized.skippedTransactions} transaction${normalized.skippedTransactions === 1 ? '' : 's'} with missing wallet or invalid amount will be skipped.`;
        warnEl.classList.remove('hidden');
      }

      $('backup-preview')?.classList.remove('hidden');
      const importBtn = $('backup-import-btn');
      if (importBtn) importBtn.disabled = false;
    } catch (err) {
      state.pendingBackupImport = null;
      $('backup-preview')?.classList.add('hidden');
      const importBtn = $('backup-import-btn');
      if (importBtn) importBtn.disabled = true;
      if (errEl) {
        errEl.textContent = err?.message || 'Could not read backup file.';
        errEl.classList.remove('hidden');
      }
    }
  };

  $('backup-restore-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    if (window.innerWidth <= 767) toggleSidebar(false);
    openBackupModal('export');
  });
  $('close-backup-modal')?.addEventListener('click', closeBackupModal);
  $('cancel-backup-export')?.addEventListener('click', closeBackupModal);
  $('cancel-backup-import')?.addEventListener('click', closeBackupModal);
  $('backup-tab-export')?.addEventListener('click', () => {
    triggerHaptic(8);
    setBackupTab('export');
  });
  $('backup-tab-import')?.addEventListener('click', () => {
    triggerHaptic(8);
    setBackupTab('import');
  });

  $('backup-download-btn')?.addEventListener('click', async () => {
    if (state.isExportingBackup) return;
    triggerHaptic(8);
    const errEl = $('backup-export-error');
    errEl?.classList.add('hidden');
    const btn = $('backup-download-btn');
    state.isExportingBackup = true;
    setButtonBusy(btn, true, '<span class="btn-spinner" aria-hidden="true"></span> Exporting...');
    try {
      const userId = getCurrentUserId();
      const backup = await buildYorikoBackup(userId);
      const fileName = await downloadBackupFile(backup);
      showToast(`Exported ${fileName}`);
    } catch (err) {
      if (!(err?.message && /cancel/i.test(err.message)) && errEl) {
        errEl.textContent = err?.message || 'Could not export backup.';
        errEl.classList.remove('hidden');
      }
    } finally {
      state.isExportingBackup = false;
      setButtonBusy(btn, false, '', 'Download JSON <span>↓</span>');
    }
  });

  $('backup-file-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) void handleBackupFileSelected(file);
  });

  const dropzone = $('backup-dropzone');
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone?.addEventListener('dragleave', () => {
    dropzone.classList.remove('is-dragover');
  });
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) void handleBackupFileSelected(file);
  });

  $('backup-import-btn')?.addEventListener('click', async () => {
    if (state.isImportingBackup || !state.pendingBackupImport) return;
    triggerHaptic(10);
    const errEl = $('backup-import-error');
    errEl?.classList.add('hidden');

    const mode = document.querySelector('input[name="backup-import-mode"]:checked')?.value === 'replace'
      ? 'replace'
      : 'merge';

    if (mode === 'replace' && !window.confirm('Replace ALL existing wallets, categories, transactions, and IOUs with this backup?')) {
      return;
    }

    const userId = getCurrentUserId();
    const btn = $('backup-import-btn');
    state.isImportingBackup = true;
    setButtonBusy(btn, true, '<span class="btn-spinner" aria-hidden="true"></span> Importing...');
    try {
      const summary = await applyBackupImport(state.pendingBackupImport, userId, mode);
      const importedReminder = state.pendingBackupImport?.raw?.preferences?.reminder_settings;
      if (importedReminder && typeof importedReminder === 'object') {
        saveReminderSettings(importedReminder);
        renderReminderUI();
      }
      void resyncReminders();
      await refreshFromDexie();
      renderAll();
      closeBackupModal();
      const syncMsg = navigator.onLine
        ? (summary.syncResult?.ok ? ' & synced' : ' (sync queued)')
        : ' (saved offline)';
      showToast(`Imported ${summary.wallets} wallets, ${summary.transactions} txns, ${summary.debts} IOUs${syncMsg}`);
    } catch (err) {
      if (errEl) {
        errEl.textContent = err?.message || 'Import failed.';
        errEl.classList.remove('hidden');
      }
    } finally {
      state.isImportingBackup = false;
      setButtonBusy(btn, false, '', 'Import Data <span>→</span>');
    }
  });

  $('open-new-category-btn').addEventListener('click', () => {
    triggerHaptic(8);
    openCategoryModal($('transactionType').value);
  });
  $('close-category-modal').addEventListener('click', closeCategoryModal);
  $('cancel-category-modal').addEventListener('click', closeCategoryModal);
  $('category-form').addEventListener('submit', handleCategorySubmit);
  $('category-name')?.addEventListener('input', updateCategoryPreview);
  $('category-emoji-trigger')?.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerHaptic(8);
    toggleEmojiPopover();
  });
  $('emoji-grid-groups')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.emoji-option');
    if (btn) {
      triggerHaptic(8);
      selectCategoryEmoji(btn.dataset.emoji);
    }
  });
  $('category-emoji-custom')?.addEventListener('input', (e) => {
    renderEmojiGrid(e.target.value);
  });
  $('category-emoji-custom')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const val = e.target.value.trim();
      if (val) selectCategoryEmoji(val);
    }
  });
  // Global capture-phase tap/click outside closes ONLY an open Custom Color popover
  document.addEventListener('click', (e) => {
    const openPicker = getActiveCustomColorPicker();
    if (!openPicker) return;
    if (openPicker.popoverEl?.contains(e.target) || openPicker.triggerBtn?.contains(e.target)) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    closeActiveCustomColorPopover();
  }, true);

  document.addEventListener('click', (e) => {
    const popover = $('category-emoji-popover');
    if (popover && !popover.classList.contains('hidden') && !e.target.closest('#emoji-picker-wrap')) {
      toggleEmojiPopover(false);
    }
    const calPopover = $('tx-calendar-popover');
    if (calPopover && !calPopover.classList.contains('hidden') && !calPopover.contains(e.target) && !e.target.closest('#tx-date-picker-wrap')) {
      toggleCalendarPopover(false);
    }
    const debtCalPopover = $('debt-calendar-popover');
    if (debtCalPopover && !debtCalPopover.classList.contains('hidden') && !e.target.closest('#debt-date-picker-wrap')) {
      toggleDebtCalendarPopover(false);
    }
  });

  const catListEl = $('category-list');
  if (catListEl) {
    catListEl.addEventListener('scroll', updateCategoryListFades, { passive: true });
    catListEl.addEventListener('click', (e) => {
      const upBtn = e.target.closest('[data-move-cat-up]');
      if (upBtn && !upBtn.disabled) {
        moveCategoryInOrder(upBtn.dataset.moveCatUp, -1);
        return;
      }
      const downBtn = e.target.closest('[data-move-cat-down]');
      if (downBtn && !downBtn.disabled) {
        moveCategoryInOrder(downBtn.dataset.moveCatDown, 1);
        return;
      }
      const delBtn = e.target.closest('[data-delete-category]');
      if (delBtn) handleDeleteCategory(delBtn.dataset.deleteCategory);
    });

    // Smooth GPU-composited Pointer Events drag-and-drop (mouse + touch) on grip handle
    bindSmoothPointerReorder(catListEl, {
      rowSelector: '.category-row:not(.is-pinned-last)',
      handleSelector: '.category-drag-handle[data-drag-cat]',
      onCommit: (fromIdx, toIdx, rows) => {
        const draggedId = rows[fromIdx]?.dataset?.catId;
        const targetId = rows[toIdx]?.dataset?.catId;
        if (draggedId && targetId && draggedId !== targetId) {
          reorderCategoryRelative(draggedId, targetId, toIdx > fromIdx);
        }
      }
    });
  }

  $('nav-overview-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    triggerHaptic(8);
    setActiveView('overview');
    if (window.innerWidth <= 767) toggleSidebar(false);
  });
  $('debts-back-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    setActiveView('overview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  $('nav-debts-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    setActiveView('debts');
    if (window.innerWidth <= 767) toggleSidebar(false);
  });

  $('dashboard-iou-pill')?.addEventListener('click', () => {
    triggerHaptic(8);
    setActiveView('debts');
  });

  $('open-debt-modal')?.addEventListener('click', () => {
    triggerHaptic(8);
    openDebtModal();
  });
  $('overview-add-iou-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    openDebtModal();
  });
  $('overview-view-all-ious')?.addEventListener('click', () => {
    triggerHaptic(8);
    setActiveView('debts');
  });
  $('debt-amount-display')?.addEventListener('click', () => {
    triggerHaptic(8);
    toggleDebtKeypad();
  });
  $('debt-keypad')?.addEventListener('click', (e) => {
    const keyBtn = e.target.closest('.keypad-key[data-debt-key]');
    if (keyBtn) handleDebtKeypadInput(keyBtn.dataset.debtKey);
  });
  $('debt-due-date-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    toggleDebtCalendarPopover();
  });
  $('debt-due-date-clear')?.addEventListener('click', () => {
    triggerHaptic(8);
    setDebtDueDate('');
    toggleDebtCalendarPopover(false);
  });
  $('debt-cal-clear')?.addEventListener('click', () => {
    triggerHaptic(8);
    setDebtDueDate('');
    toggleDebtCalendarPopover(false);
  });
  $('debt-cal-prev')?.addEventListener('click', () => shiftDebtCalendarMonth(-1));
  $('debt-cal-next')?.addEventListener('click', () => shiftDebtCalendarMonth(1));
  $('debt-cal-days')?.addEventListener('click', (e) => {
    const dayBtn = e.target.closest('.calendar-day[data-debt-cal-date]');
    if (!dayBtn) return;
    triggerHaptic(8);
    setDebtDueDate(dayBtn.dataset.debtCalDate);
    toggleDebtCalendarPopover(false);
  });
  $('close-debt-modal')?.addEventListener('click', closeDebtModal);
  $('cancel-debt-modal')?.addEventListener('click', closeDebtModal);
  $('debt-form')?.addEventListener('submit', handleDebtSubmit);

  document.querySelectorAll('.debt-type-option').forEach((btn) => {
    btn.addEventListener('click', () => setDebtType(btn.dataset.debtType));
  });

  $('debt-account-strip')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.tx-wallet-chip[data-opt-wallet-id]');
    if (!chip) return;
    triggerHaptic(8);
    renderOptionalWalletStrip($('debt-account-strip'), $('debt-account'), chip.dataset.optWalletId);
  });

  $('settle-account-strip')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.tx-wallet-chip[data-opt-wallet-id]');
    if (!chip) return;
    triggerHaptic(8);
    renderOptionalWalletStrip($('settle-account-strip'), $('settle-account'), chip.dataset.optWalletId);
  });

  document.querySelectorAll('.debt-filter-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      triggerHaptic(8);
      state.debtFilter = pill.dataset.debtFilter;
      document.querySelectorAll('.debt-filter-pill').forEach((p) => {
        const active = p === pill;
        p.classList.toggle('active', active);
        p.setAttribute('aria-selected', String(active));
      });
      renderDebtsSummaryAndView();
    });
  });

  $('debts-grouped-list')?.addEventListener('click', (e) => {
    const settleBtn = e.target.closest('[data-settle-debt]');
    if (settleBtn) {
      openSettleDebtModal(settleBtn.dataset.settleDebt);
      return;
    }
    const delBtn = e.target.closest('[data-delete-debt]');
    if (delBtn) {
      openDeleteDebtModal(delBtn.dataset.deleteDebt);
    }
  });

  $('close-settle-modal')?.addEventListener('click', closeSettleDebtModal);
  $('cancel-settle-modal')?.addEventListener('click', closeSettleDebtModal);
  $('settle-debt-form')?.addEventListener('submit', handleSettleDebtSubmit);

  document.querySelectorAll('.nav-link[data-section]').forEach((link) => {
    link.addEventListener('click', () => {
      triggerHaptic(8);
      document.querySelectorAll('.nav-link[data-section]').forEach((l) => l.classList.remove('active'));
      link.classList.add('active');
      $('pageTitle').textContent = link.textContent.trim();
      if (window.innerWidth <= 767) toggleSidebar(false);
    });
  });

  const handleWalletSelect = (card) => {
    if (!card || !card.dataset.accountId) return;
    triggerHaptic(8);
    const rawId = card.dataset.accountId;
    state.selectedAccountId = rawId === 'all' ? 'all' : String(rawId);
    state.visibleTxLimit = 15;
    renderAll();
    requestAnimationFrame(() => scrollWalletCardIntoView(rawId));
  };

  const walletStrip = $('wallet-strip');
  let isDraggingStrip = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartScrollLeft = 0;

  walletStrip.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    isDraggingStrip = true;
    dragMoved = false;
    dragStartX = e.pageX;
    dragStartScrollLeft = walletStrip.scrollLeft;
    walletStrip.classList.add('is-dragging');
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDraggingStrip) return;
    const dx = e.pageX - dragStartX;
    if (Math.abs(dx) > 4) dragMoved = true;
    walletStrip.scrollLeft = dragStartScrollLeft - dx;
  });

  window.addEventListener('mouseup', () => {
    if (!isDraggingStrip) return;
    isDraggingStrip = false;
    walletStrip.classList.remove('is-dragging');
    setTimeout(() => { dragMoved = false; }, 0);
  });

  walletStrip.addEventListener('wheel', (e) => {
    if (walletStrip.scrollWidth <= walletStrip.clientWidth + 2) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      walletStrip.scrollLeft += e.deltaY;
    }
  }, { passive: false });

  walletStrip.addEventListener('scroll', updateWalletScrollButtons, { passive: true });
  window.addEventListener('resize', updateWalletScrollButtons, { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    const walletStripRO = new ResizeObserver(() => updateWalletScrollButtons());
    walletStripRO.observe(walletStrip);
  }

  $('wallet-scroll-left')?.addEventListener('click', () => {
    triggerHaptic(8);
    walletStrip.scrollBy({ left: -480, behavior: 'smooth' });
  });

  $('wallet-scroll-right')?.addEventListener('click', () => {
    triggerHaptic(8);
    walletStrip.scrollBy({ left: 480, behavior: 'smooth' });
  });

  walletStrip.addEventListener('click', (e) => {
    if (dragMoved) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const quickEditBtn = e.target.closest('[data-quick-edit-wallet]');
    if (quickEditBtn) {
      e.stopPropagation();
      triggerHaptic(8);
      openWalletModal(quickEditBtn.dataset.quickEditWallet);
      return;
    }

    const newCardBtn = e.target.closest('#carousel-new-wallet-btn');
    if (newCardBtn) {
      e.stopPropagation();
      triggerHaptic(8);
      openWalletModal(null, 'card');
      return;
    }

    handleWalletSelect(e.target.closest('.wallet-card'));
  });

  $('wallet-strip').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const card = e.target.closest('.wallet-card[role="button"]');
      if (card) {
        e.preventDefault();
        handleWalletSelect(card);
      }
    }
  });

  $('manage-wallets-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerHaptic(8);
    openWalletModal();
  });
  $('close-wallet-modal').addEventListener('click', closeWalletModal);
  $('cancel-wallet-modal').addEventListener('click', closeWalletModal);
  $('close-wallet-list-btn')?.addEventListener('click', closeWalletModal);
  $('wallet-goto-add-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    resetWalletForm();
    setWalletModalTab('form', true);
  });
  $('wallet-tab-list')?.addEventListener('click', () => {
    triggerHaptic(8);
    setWalletModalTab('list');
  });
  $('wallet-tab-form')?.addEventListener('click', () => {
    triggerHaptic(8);
    setWalletModalTab('form', true);
  });
  $('wallet-reset-btn').addEventListener('click', () => {
    triggerHaptic(8);
    resetWalletForm();
    setWalletModalTab('list');
  });
  $('wallet-form').addEventListener('submit', handleWalletSubmit);
  $('wallet-name')?.addEventListener('input', updateWalletPreview);
  $('wallet-type')?.addEventListener('change', updateWalletPreview);

  walletColorPicker = initColorPicker($('wallet-color-picker-mount'), {
    value: $('wallet-color')?.value || '#10B981',
    label: 'Wallet color',
    onChange: (hex) => selectWalletColor(hex)
  });

  categoryColorPicker = initColorPicker($('category-color-picker-mount'), {
    value: $('category-color')?.value || '#D92B2B',
    label: 'Category color',
    onChange: (hex) => selectCategoryColor(hex),
    onOpen: () => toggleEmojiPopover(false)
  });

  $('wallet-initial-balance-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    openWalletKeypad('initial');
  });

  $('wallet-threshold-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    openWalletKeypad('threshold');
  });

  $('wallet-keypad')?.addEventListener('click', (e) => {
    const keyBtn = e.target.closest('.keypad-key[data-wallet-key]');
    if (keyBtn) handleWalletKeypadInput(keyBtn.dataset.walletKey);
  });

  $('wallet-list').addEventListener('click', (e) => {
    const moveUpBtn = e.target.closest('[data-move-wallet-up]');
    if (moveUpBtn) {
      const id = moveUpBtn.dataset.moveWalletUp;
      const ordered = getEffectiveAccounts();
      const idx = ordered.findIndex((a) => String(a.id) === String(id));
      if (idx > 0) {
        const [moved] = ordered.splice(idx, 1);
        ordered.splice(idx - 1, 0, moved);
        triggerHaptic(8);
        void persistWalletOrder(ordered);
      }
      return;
    }
    const moveDownBtn = e.target.closest('[data-move-wallet-down]');
    if (moveDownBtn) {
      const id = moveDownBtn.dataset.moveWalletDown;
      const ordered = getEffectiveAccounts();
      const idx = ordered.findIndex((a) => String(a.id) === String(id));
      if (idx >= 0 && idx < ordered.length - 1) {
        const [moved] = ordered.splice(idx, 1);
        ordered.splice(idx + 1, 0, moved);
        triggerHaptic(8);
        void persistWalletOrder(ordered);
      }
      return;
    }
    const editBtn = e.target.closest('[data-edit-wallet]');
    if (editBtn) {
      triggerHaptic(8);
      startEditWallet(editBtn.dataset.editWallet);
      return;
    }
    const delBtn = e.target.closest('[data-delete-wallet]');
    if (delBtn) {
      openDeleteWalletModal(delBtn.dataset.deleteWallet);
    }
  });

  $('cancel-delete-wallet')?.addEventListener('click', closeDeleteWalletModal);
  $('close-delete-wallet-modal')?.addEventListener('click', closeDeleteWalletModal);
  $('confirm-delete-wallet')?.addEventListener('click', confirmDeleteWallet);

  $('openTransaction').addEventListener('click', () => {
    triggerHaptic(8);
    openTransactionModal();
  });
  $('closeModal').addEventListener('click', closeTransactionModal);
  $('cancelModal').addEventListener('click', closeTransactionModal);
  $('transactionForm').addEventListener('submit', handleTransactionSubmit);

  // Horizontal wallet chip strips for Account / From Account / To Account
  $('tx-account-strip')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.tx-wallet-chip[data-tx-wallet-id]');
    if (!chip) return;
    triggerHaptic(8);
    populateTransactionAccounts(chip.dataset.txWalletId);
  });

  $('tx-to-account-strip')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.tx-wallet-chip[data-tx-wallet-id]');
    if (!chip) return;
    triggerHaptic(8);
    const dstId = String(chip.dataset.txWalletId || '');
    $('tx-to-account').value = dstId;
    const accounts = getEffectiveAccounts().filter((a) => String(a.id) !== String($('tx-account').value));
    renderTxWalletStrip($('tx-to-account-strip'), accounts, dstId);
  });

  ['tx-account-strip', 'tx-to-account-strip', 'tx-desc-chips'].forEach((id) => {
    attachHorizontalStripScroll($(id));
  });

  // Quick date chips & top-level portal calendar popover
  $('tx-date-picker-wrap')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.date-chip');
    if (!chip) return;
    triggerHaptic(8);
    const mode = chip.dataset.dateChip;
    if (mode === 'today') {
      setTransactionDate(getLocalIsoDate(0));
      toggleCalendarPopover(false);
    } else if (mode === 'yesterday') {
      setTransactionDate(getLocalIsoDate(-1));
      toggleCalendarPopover(false);
    } else if (mode === 'custom') {
      toggleCalendarPopover();
    }
  });
  $('tx-calendar-popover')?.addEventListener('click', (e) => {
    const dayBtn = e.target.closest('.calendar-day[data-cal-date]');
    if (dayBtn) {
      triggerHaptic(8);
      setTransactionDate(dayBtn.dataset.calDate);
      toggleCalendarPopover(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('tx-calendar-popover')?.classList.contains('hidden')) {
      e.stopPropagation();
      toggleCalendarPopover(false);
    }
  });
  window.addEventListener('resize', positionCalendarPortal);
  $('cal-prev-month')?.addEventListener('click', () => shiftCalendarMonth(-1));
  $('cal-next-month')?.addEventListener('click', () => shiftCalendarMonth(1));

  // Backdrop click closes any open modal
  ['update-modal', 'backup-modal', 'settle-debt-modal', 'debt-modal', 'delete-tx-modal', 'export-confirm-modal', 'delete-wallet-modal', 'modalBackdrop', 'wallet-modal', 'category-modal', 'profile-modal'].forEach((id) => {
    $(id)?.addEventListener('click', (e) => {
      if (e.target === $(id)) {
        if (id === 'delete-tx-modal') closeDeleteTxModal();
        else if (id === 'export-confirm-modal') closeExportConfirmModal();
        else if (id === 'update-modal') closeUpdateSheet();
        else closeModalElement(id);
      }
    });
  });

  $('cancel-export-confirm')?.addEventListener('click', closeExportConfirmModal);
  $('close-export-confirm')?.addEventListener('click', closeExportConfirmModal);
  $('confirm-export-btn')?.addEventListener('click', confirmExportAction);

  $('cancel-delete-tx')?.addEventListener('click', closeDeleteTxModal);
  $('close-delete-tx-modal')?.addEventListener('click', closeDeleteTxModal);
  $('continue-delete-tx')?.addEventListener('click', () => {
    triggerHaptic(8);
    setDeleteTxStep(2);
  });
  $('back-delete-tx')?.addEventListener('click', () => {
    triggerHaptic(8);
    setDeleteTxStep(1);
  });
  $('confirm-delete-tx')?.addEventListener('click', confirmDeleteTx);

  // Keypad tap-to-toggle, key clicks & direct input sync
  $('tx-amount-display')?.addEventListener('click', () => {
    triggerHaptic(8);
    toggleKeypad();
  });
  $('tx-keypad')?.addEventListener('click', (e) => {
    const keyBtn = e.target.closest('.keypad-key');
    if (!keyBtn) return;
    handleKeypadInput(keyBtn.dataset.key);
  });

  $('transactionAmount')?.addEventListener('input', (e) => {
    const val = e.target.value;
    if (/^\d*(\.\d{0,2})?$/.test(val)) {
      state.keypadValue = val;
      const display = $('tx-amount-display');
      if (display) display.textContent = formatKeypadDisplay(val);
    }
  });

  // Global keyboard shortcuts: Escape closes modals/sidebar; digits drive keypad
  document.addEventListener('keydown', (e) => {
    const openBackdrop = getOpenModalBackdrop();
    if (e.key === 'Escape') {
      if (closeActiveCustomColorPopover({ focusTrigger: true })) {
        e.preventDefault();
        return;
      }
      const debtCalPopover = $('debt-calendar-popover');
      if (debtCalPopover && !debtCalPopover.classList.contains('hidden')) {
        e.preventDefault();
        toggleDebtCalendarPopover(false);
        $('debt-due-date-btn')?.focus();
        return;
      }
      const calPopover = $('tx-calendar-popover');
      if (calPopover && !calPopover.classList.contains('hidden')) {
        e.preventDefault();
        toggleCalendarPopover(false);
        $('tx-date-custom-btn')?.focus();
        return;
      }
      const emojiPopover = $('category-emoji-popover');
      if (emojiPopover && !emojiPopover.classList.contains('hidden')) {
        e.preventDefault();
        toggleEmojiPopover(false);
        $('category-emoji-trigger')?.focus();
        return;
      }
      const historyWalletPopover = $('history-wallet-popover');
      if (historyWalletPopover && !historyWalletPopover.classList.contains('hidden')) {
        e.preventDefault();
        toggleHistoryWalletPopover(false);
        $('history-wallet-filter-btn')?.focus();
        return;
      }
      const syncStatusPopover = $('sync-status-popover');
      if (syncStatusPopover && !syncStatusPopover.classList.contains('hidden')) {
        e.preventDefault();
        toggleSyncStatusPopover(false);
        $('sync-status-btn')?.focus();
        return;
      }
      if (openBackdrop) {
        e.preventDefault();
        if (openBackdrop.id === 'delete-tx-modal') closeDeleteTxModal();
        else if (openBackdrop.id === 'export-confirm-modal') closeExportConfirmModal();
        else closeModalElement(openBackdrop.id);
      } else if ($('sidebar')?.classList.contains('open')) {
        toggleSidebar(false);
      }
      return;
    }

    const isTxOpen = !$('modalBackdrop')?.classList.contains('hidden');
    const isDebtOpen = !$('debt-modal')?.classList.contains('hidden');
    const isWalletKeypadOpen = !$('wallet-modal')?.classList.contains('hidden') && !$('wallet-keypad')?.classList.contains('hidden');
    if (!isTxOpen && !isDebtOpen && !isWalletKeypadOpen) return;
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'SELECT' || activeTag === 'TEXTAREA') {
      if (document.activeElement?.id !== 'transactionAmount' && document.activeElement?.id !== 'debt-amount') return;
    }
    const handler = isDebtOpen
      ? handleDebtKeypadInput
      : (isWalletKeypadOpen ? handleWalletKeypadInput : handleKeypadInput);
    if (/^\d$/.test(e.key) || e.key === '.') {
      e.preventDefault();
      handler(e.key);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      handler('backspace');
    } else if (e.key === 'Delete') {
      e.preventDefault();
      handler('clear');
    }
  });

  document.querySelectorAll('.type-option').forEach((btn) => {
    btn.addEventListener('click', () => setTransactionType(btn.dataset.type));
  });

  initAllCustomSelects();
  wireAccountDeletionAndRecovery();
  $('searchInput').addEventListener('input', () => {
    state.visibleTxLimit = 15;
    renderTransactionsTable(getScopedTransactions(getEffectiveTransactions()));
  });
  $('typeFilter').addEventListener('change', () => {
    state.visibleTxLimit = 15;
    renderTransactionsTable(getScopedTransactions(getEffectiveTransactions()));
  });

  $('history-wallet-filter-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerHaptic(8);
    toggleHistoryWalletPopover();
  });

  $('history-wallet-popover')?.addEventListener('change', (e) => {
    const input = e.target.closest('input[data-wallet-filter]');
    if (!input) return;
    triggerHaptic(8);
    const val = input.dataset.walletFilter;
    const accounts = getEffectiveAccounts();
    if (val === 'all') {
      state.historyWalletIds = [];
    } else {
      const idStr = String(val);
      const next = new Set(state.historyWalletIds.map(String));
      if (input.checked) {
        next.add(idStr);
      } else {
        next.delete(idStr);
      }
      if (accounts.length > 0 && next.size >= accounts.length) {
        state.historyWalletIds = [];
      } else {
        state.historyWalletIds = Array.from(next);
      }
    }
    state.visibleTxLimit = 15;
    renderHistoryWalletPopover(accounts);
    renderTransactionsTable(getScopedTransactions(getEffectiveTransactions()));
  });

  window.addEventListener('resize', () => {
    positionHistoryWalletPopover();
    positionSyncStatusPopover();
  });

  $('sync-status-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerHaptic(8);
    toggleSyncStatusPopover();
  });

  document.addEventListener('click', (e) => {
    const syncWrap = $('sync-status-wrap');
    const syncPopover = $('sync-status-popover');
    if (syncWrap && syncPopover && !syncPopover.classList.contains('hidden') && !syncWrap.contains(e.target)) {
      toggleSyncStatusPopover(false);
    }

    const wrap = $('history-wallet-filter-wrap');
    const popover = $('history-wallet-popover');
    if (!wrap || !popover || popover.classList.contains('hidden')) return;
    if (!wrap.contains(e.target)) {
      toggleHistoryWalletPopover(false);
    }
  });

  $('tx-show-more-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    state.visibleTxLimit += 15;
    renderTransactionsTable(getScopedTransactions(getEffectiveTransactions()));
  });

  $('history-export-csv-btn')?.addEventListener('click', () => requestExport('csv'));
  $('history-export-pdf-btn')?.addEventListener('click', () => requestExport('pdf'));

  $('transactionRows').addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-delete-tx]');
    if (delBtn) {
      e.stopPropagation();
      openDeleteTxModal(delBtn.dataset.deleteTx);
      return;
    }
    const row = e.target.closest('tr[data-open-tx]');
    if (row) openTxDetailModal(row.dataset.openTx);
  });

  $('tx-mobile-feed')?.addEventListener('click', (e) => {
    const row = e.target.closest('.tx-mobile-row[data-open-tx]');
    if (row) openTxDetailModal(row.dataset.openTx);
  });

  $('close-tx-detail-modal')?.addEventListener('click', () => closeModalElement('tx-detail-modal'));
  $('tx-detail-edit-btn')?.addEventListener('click', () => {
    const tx = getEffectiveTransactions().find((t) => String(t.id) === String(activeDetailTxId));
    closeModalElement('tx-detail-modal');
    if (tx) openTransactionModal(tx, { isDuplicate: false });
  });
  $('tx-detail-duplicate-btn')?.addEventListener('click', () => {
    const tx = getEffectiveTransactions().find((t) => String(t.id) === String(activeDetailTxId));
    closeModalElement('tx-detail-modal');
    if (tx) openTransactionModal(tx, { isDuplicate: true });
  });
  $('tx-detail-delete-btn')?.addEventListener('click', () => {
    const id = activeDetailTxId;
    closeModalElement('tx-detail-modal');
    if (id) openDeleteTxModal(id);
  });

  $('tx-category-strip')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.tx-cat-chip[data-cat-chip-id]');
    if (!chip) return;
    triggerHaptic(6);
    const id = chip.dataset.catChipId;
    state.txCategoryManuallyPicked = true;
    const select = $('transactionCategory');
    if (select) select.value = id;
    $('tx-category-strip')?.querySelectorAll('.tx-cat-chip').forEach((el) => {
      const active = el.dataset.catChipId === id;
      el.classList.toggle('active', active);
      el.setAttribute('aria-checked', String(active));
    });
  });

  $('tx-desc-chips')?.addEventListener('click', (e) => {
    const chip = e.target.closest('.tx-desc-chip[data-desc-chip]');
    if (!chip) return;
    triggerHaptic(6);
    const desc = chip.dataset.descChip || '';
    const catId = chip.dataset.descCat || '';
    if ($('transactionTitle')) $('transactionTitle').value = desc;
    if (catId && !state.txCategoryManuallyPicked && $('transactionType')?.value !== 'TRANSFER') {
      populateCategorySelect($('transactionType')?.value || 'EXPENSE', catId);
    }
  });

  // Mobile soft-keyboard ergonomics: collapse numpad while typing Description on <= 768px
  $('transactionTitle')?.addEventListener('focus', () => {
    if (window.innerWidth <= 768) toggleKeypad(false);
  });
  $('transactionTitle')?.addEventListener('blur', () => {
    if (window.innerWidth <= 768 && !$('modalBackdrop')?.classList.contains('hidden')) {
      toggleKeypad(true);
    }
  });

  // Desktop keyboard support for Draft B inline calculator numpad
  document.addEventListener('keydown', (e) => {
    const backdrop = $('modalBackdrop');
    if (!backdrop || backdrop.classList.contains('hidden')) return;
    // Let other modals layered above (e.g. category-modal) own keyboard events
    const openTop = getOpenModalBackdrop();
    if (openTop && openTop.id !== 'modalBackdrop') return;

    const target = e.target;
    const isTypingField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
    if (isTypingField) return;

    if (/^[0-9.]$/.test(e.key) || ['+', '-', '*', '/'].includes(e.key)) {
      e.preventDefault();
      handleKeypadInput(e.key);
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      handleKeypadInput('backspace');
    } else if (e.key === '=') {
      e.preventDefault();
      handleKeypadInput('=');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      $('transactionForm')?.requestSubmit?.();
    }
  });

  $('mob-nav-add-btn')?.addEventListener('click', () => {
    triggerHaptic(10);
    openTransactionModal();
  });

  $('mobile-nav-dock')?.addEventListener('click', (e) => {
    const tab = e.target.closest('.mob-nav-tab');
    if (!tab) return;
    triggerHaptic(8);
    const action = tab.dataset.mobileNav;

    if (action === 'ious') {
      setActiveView('debts');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (action === 'wallets') {
      if (state.activeView !== 'overview') {
        setActiveView('overview');
        updateMobileDockActive('wallets');
        pauseMobileDockSpy(550);
        requestAnimationFrame(() => $('accounts-section-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        return;
      }
      if (isAtAccountsHeading()) {
        updateMobileDockActive('wallets');
        openWalletModal();
        return;
      }
      updateMobileDockActive('wallets');
      pauseMobileDockSpy(550);
      $('accounts-section-heading')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (action === 'history') {
      setActiveView('overview');
      updateMobileDockActive('history');
      pauseMobileDockSpy(550);
      const target = $('transactions');
      if (target) {
        requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
      return;
    }

    // overview / Dashboard
    const alreadyOverview = state.activeView === 'overview';
    if (!alreadyOverview) {
      setActiveView('overview');
      updateMobileDockActive('overview');
      pauseMobileDockSpy(550);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
    if (scrollY <= 24 && lastMobileDockTab === 'overview') {
      toggleSidebar(true);
      return;
    }
    updateMobileDockActive('overview');
    pauseMobileDockSpy(550);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  initMobileDockScrollSpy();

  window.addEventListener('online', () => {
    state.isOffline = false;
    void syncAndRefresh(false);
  });

  window.addEventListener('offline', () => {
    state.isOffline = true;
    updateSyncBadge();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine && state.pendingCount > 0) {
      void syncAndRefresh(false);
    }
  });
}

// === Unified Portal Custom Dropdown System ===
let activeYdDropdown = null;
const ydSelectSyncMap = new WeakMap();

function closeActiveYdDropdown() {
  if (!activeYdDropdown) return;
  const { trigger, menu, cleanup } = activeYdDropdown;
  activeYdDropdown = null;
  trigger.setAttribute('aria-expanded', 'false');
  cleanup();
  menu.remove();
}

function positionYdMenu(trigger, menu) {
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const edge = 12;
  const gap = 6;
  const minW = Math.max(rect.width, 152);
  const maxW = vw - edge * 2;
  const menuW = Math.min(minW, maxW);

  menu.style.width = `${menuW}px`;
  const menuH = Math.min(menu.scrollHeight || 200, 240);

  const spaceBelow = vh - rect.bottom - edge - gap;
  const spaceAbove = rect.top - edge - gap;
  const flipUp = spaceBelow < menuH && spaceAbove > spaceBelow;

  let left = rect.left;
  if (left + menuW > vw - edge) left = vw - edge - menuW;
  if (left < edge) left = edge;

  menu.style.left = `${left}px`;
  menu.classList.toggle('is-flipped', flipUp);

  if (flipUp) {
    menu.style.top = 'auto';
    menu.style.bottom = `${vh - rect.top + gap}px`;
  } else {
    menu.style.bottom = 'auto';
    menu.style.top = `${rect.bottom + gap}px`;
  }
}

function syncCustomSelect(selectEl) {
  if (!selectEl) return;
  const fn = ydSelectSyncMap.get(selectEl);
  if (fn) fn();
}

function enhanceCustomSelect(selectEl) {
  if (!selectEl || selectEl.dataset.ydEnhanced === '1') return;
  selectEl.dataset.ydEnhanced = '1';

  const isFullWidth = selectEl.classList.contains('form-input') || selectEl.classList.contains('wallet-input');
  const wrap = document.createElement('div');
  wrap.className = `yd-select-wrap${isFullWidth ? ' is-full' : ''}`;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = `${selectEl.className} yd-trigger`;
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  const labelAttr = selectEl.getAttribute('aria-label');
  if (labelAttr) trigger.setAttribute('aria-label', labelAttr);

  const labelSpan = document.createElement('span');
  labelSpan.className = 'yd-trigger-label';
  const chevron = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  chevron.setAttribute('viewBox', '0 0 24 24');
  chevron.setAttribute('fill', 'none');
  chevron.setAttribute('stroke', 'currentColor');
  chevron.setAttribute('stroke-width', '2');
  chevron.setAttribute('stroke-linecap', 'round');
  chevron.setAttribute('stroke-linejoin', 'round');
  chevron.setAttribute('aria-hidden', 'true');
  chevron.classList.add('yd-chevron');
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  poly.setAttribute('points', '6 9 12 15 18 9');
  chevron.appendChild(poly);

  trigger.append(labelSpan, chevron);

  const parent = selectEl.parentNode;
  if (!parent) return;
  parent.insertBefore(wrap, selectEl);
  wrap.appendChild(selectEl);
  wrap.appendChild(trigger);
  selectEl.classList.add('yd-select-hidden');
  selectEl.tabIndex = -1;

  const syncLabel = () => {
    const opt = selectEl.options[selectEl.selectedIndex];
    labelSpan.textContent = opt ? opt.textContent : '';
    trigger.disabled = selectEl.disabled;
  };
  ydSelectSyncMap.set(selectEl, syncLabel);
  syncLabel();

  selectEl.addEventListener('change', syncLabel);

  const mo = new MutationObserver(syncLabel);
  mo.observe(selectEl, { childList: true, characterData: true, subtree: true, attributes: true });

  const openMenu = () => {
    if (selectEl.disabled) return;
    if (activeYdDropdown && activeYdDropdown.trigger === trigger) {
      closeActiveYdDropdown();
      return;
    }
    closeActiveYdDropdown();

    const menu = document.createElement('ul');
    menu.className = 'yd-portal-menu';
    menu.setAttribute('role', 'listbox');
    if (labelAttr) menu.setAttribute('aria-label', `${labelAttr} options`);

    const opts = Array.from(selectEl.options);
    let focusedIdx = Math.max(0, selectEl.selectedIndex);

    opts.forEach((opt, idx) => {
      const li = document.createElement('li');
      li.className = `yd-option${opt.value === selectEl.value ? ' active' : ''}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(opt.value === selectEl.value));
      li.dataset.value = opt.value;

      const textSpan = document.createElement('span');
      textSpan.className = 'yd-option-label';
      textSpan.textContent = opt.textContent;

      const check = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      check.setAttribute('viewBox', '0 0 24 24');
      check.setAttribute('fill', 'none');
      check.setAttribute('stroke', 'currentColor');
      check.setAttribute('stroke-width', '2.4');
      check.setAttribute('stroke-linecap', 'round');
      check.setAttribute('stroke-linejoin', 'round');
      check.setAttribute('aria-hidden', 'true');
      check.classList.add('yd-option-check');
      const cp = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      cp.setAttribute('points', '20 6 9 17 4 12');
      check.appendChild(cp);

      li.append(textSpan, check);
      li.addEventListener('click', (e) => {
        e.stopPropagation();
        if (selectEl.value !== opt.value) {
          selectEl.value = opt.value;
          selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          syncLabel();
        }
        closeActiveYdDropdown();
      });
      if (idx === focusedIdx) li.classList.add('is-focused');
      menu.appendChild(li);
    });

    document.body.appendChild(menu);
    positionYdMenu(trigger, menu);
    trigger.setAttribute('aria-expanded', 'true');

    const activeItem = menu.querySelector('.yd-option.active');
    if (activeItem) {
      const targetTop = activeItem.offsetTop - menu.clientHeight / 2 + activeItem.offsetHeight / 2;
      if (targetTop > 0) menu.scrollTop = targetTop;
    }

    const onOutside = (e) => {
      if (!menu.contains(e.target) && !trigger.contains(e.target)) closeActiveYdDropdown();
    };
    const onScroll = (e) => {
      if (e.target === menu || menu.contains(e.target)) return;
      const tr = trigger.getBoundingClientRect();
      if (tr.bottom < 0 || tr.top > window.innerHeight) {
        closeActiveYdDropdown();
      } else {
        positionYdMenu(trigger, menu);
      }
    };
    const onResize = () => closeActiveYdDropdown();
    const onKey = (e) => {
      const items = Array.from(menu.querySelectorAll('.yd-option'));
      if (!items.length) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeActiveYdDropdown();
        trigger.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        focusedIdx = (focusedIdx + 1) % items.length;
        items.forEach((el, i) => el.classList.toggle('is-focused', i === focusedIdx));
        items[focusedIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        focusedIdx = (focusedIdx - 1 + items.length) % items.length;
        items.forEach((el, i) => el.classList.toggle('is-focused', i === focusedIdx));
        items[focusedIdx].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        items[focusedIdx]?.click();
      }
    };

    const bindTimer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onOutside);
      window.addEventListener('scroll', onScroll, true);
    }, 0);
    window.addEventListener('resize', onResize);
    document.addEventListener('keydown', onKey);

    activeYdDropdown = {
      trigger,
      menu,
      cleanup: () => {
        window.clearTimeout(bindTimer);
        document.removeEventListener('pointerdown', onOutside);
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', onResize);
        document.removeEventListener('keydown', onKey);
      }
    };
  };

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    openMenu();
  });
}

function initAllCustomSelects() {
  ['typeFilter', 'transactionCategory', 'wallet-type', 'category-type', 'category-period-filter'].forEach((id) => {
    const el = $(id);
    if (el && el.tagName === 'SELECT') enhanceCustomSelect(el);
  });

  const catPeriodEl = $('category-period-filter');
  if (catPeriodEl && catPeriodEl.dataset.catPeriodBound !== '1') {
    catPeriodEl.dataset.catPeriodBound = '1';
    catPeriodEl.addEventListener('change', () => {
      state.categoryPeriod = catPeriodEl.value || 'this_month';
      renderDonutChart(getScopedTransactions(getEffectiveTransactions()));
    });
  }
}

// === 30-Day Scheduled Account Deletion & Recovery ===
function wireAccountDeletionAndRecovery() {
  const openBtn = $('open-delete-account-btn');
  const step1 = $('delete-account-step-1');
  const step2 = $('delete-account-step-2');
  const step1Err = $('delete-step1-error');
  const step2Err = $('delete-step2-error');
  const pwWrap = $('delete-verify-password-wrap');
  const kwWrap = $('delete-verify-keyword-wrap');
  const pwInput = $('delete-account-password');
  const kwInput = $('delete-account-keyword');
  const confirmBtn = $('delete-step2-confirm');
  const pwToggle = $('delete-password-toggle');

  let requiresPassword = true;
  let busy = false;

  const setStep = (stepNum) => {
    step1?.classList.toggle('hidden', stepNum !== 1);
    step2?.classList.toggle('hidden', stepNum !== 2);
    step1Err?.classList.add('hidden');
    step2Err?.classList.add('hidden');
    if (stepNum === 2) {
      requiresPassword = hasEmailPasswordIdentity(state.session?.user || state.user);
      pwWrap?.classList.toggle('hidden', !requiresPassword);
      kwWrap?.classList.toggle('hidden', requiresPassword);
      if (pwInput) pwInput.value = '';
      if (kwInput) kwInput.value = '';
      if (confirmBtn) confirmBtn.disabled = !requiresPassword;
    }
  };

  openBtn?.addEventListener('click', () => {
    if (!navigator.onLine) {
      showToast('Internet connection required to schedule account deletion.', 'error');
      return;
    }
    setStep(1);
    openModalElement('delete-account-modal');
  });

  $('close-delete-account-modal')?.addEventListener('click', () => closeModalElement('delete-account-modal'));
  $('delete-step1-cancel')?.addEventListener('click', () => closeModalElement('delete-account-modal'));
  $('delete-step1-continue')?.addEventListener('click', () => setStep(2));
  $('delete-step2-back')?.addEventListener('click', () => setStep(1));

  pwToggle?.addEventListener('click', () => {
    if (!pwInput) return;
    const show = pwInput.type === 'password';
    pwInput.type = show ? 'text' : 'password';
    pwToggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    pwToggle.setAttribute('aria-pressed', String(show));
    pwToggle.querySelector('.eye-show')?.classList.toggle('hidden', show);
    pwToggle.querySelector('.eye-hide')?.classList.toggle('hidden', !show);
  });

  kwInput?.addEventListener('input', () => {
    if (!requiresPassword && confirmBtn) {
      confirmBtn.disabled = kwInput.value.trim() !== 'DELETE';
    }
  });

  confirmBtn?.addEventListener('click', async () => {
    if (busy) return;
    step2Err?.classList.add('hidden');

    if (!navigator.onLine) {
      if (step2Err) {
        step2Err.textContent = 'Internet connection required to schedule account deletion.';
        step2Err.classList.remove('hidden');
      }
      return;
    }

    const user = state.session?.user || state.user;
    if (!user?.email) return;

    busy = true;
    const idleText = confirmBtn.textContent;
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Verifying...';

    try {
      if (requiresPassword) {
        const pw = pwInput?.value || '';
        if (!pw) {
          if (step2Err) {
            step2Err.textContent = 'Please enter your account password.';
            step2Err.classList.remove('hidden');
          }
          return;
        }
        const check = await verifyPasswordEphemeral(user.email, pw);
        if (!check.ok) {
          if (step2Err) {
            step2Err.textContent = 'Incorrect password. Please try again.';
            step2Err.classList.remove('hidden');
          }
          return;
        }
      } else if ((kwInput?.value || '').trim() !== 'DELETE') {
        if (step2Err) {
          step2Err.textContent = 'Please type DELETE to confirm.';
          step2Err.classList.remove('hidden');
        }
        return;
      }

      confirmBtn.textContent = 'Scheduling...';
      await requestAccountDeletion();

      const targetDate = formatDeletionDate(Date.now() + 30 * 86400000);
      closeModalElement('delete-account-modal');
      closeModalElement('profile-modal');
      await clearSession(true);
      await signOutNativeGoogle();
      try { await signOut(); } catch (_) {}
      showAuthView(
        `Account scheduled for permanent deletion on ${targetDate} (30 days). Sign back in anytime before then to cancel deletion and restore your account.`,
        'login',
        true
      );
      showToast('Account deletion scheduled (30-day grace period).');
    } catch (err) {
      if (step2Err) {
        step2Err.textContent = err?.message || 'Unable to schedule account deletion right now.';
        step2Err.classList.remove('hidden');
      }
    } finally {
      busy = false;
      confirmBtn.textContent = idleText;
      if (requiresPassword || (kwInput?.value || '').trim() === 'DELETE') {
        confirmBtn.disabled = false;
      }
    }
  });

  // Pre-dashboard Recovery modal actions
  $('recovery-cancel-deletion-btn')?.addEventListener('click', async () => {
    const btn = $('recovery-cancel-deletion-btn');
    const errEl = $('recovery-modal-error');
    if (!btn) return;
    errEl?.classList.add('hidden');
    btn.disabled = true;
    const idleText = btn.textContent;
    btn.textContent = 'Restoring...';
    try {
      await cancelAccountDeletion();
      closeModalElement('recovery-modal');
      showToast('Account restored — deletion cancelled');
      const opts = pendingRecoveryOptions || {};
      pendingRecoveryOptions = null;
      await bootstrapSignedInSession({ ...opts, skipDeletionCheck: true });
    } catch (err) {
      if (errEl) {
        errEl.textContent = err?.message || 'Could not cancel deletion. Please try again.';
        errEl.classList.remove('hidden');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = idleText;
    }
  });

  $('recovery-signout-btn')?.addEventListener('click', async () => {
    pendingRecoveryOptions = null;
    closeModalElement('recovery-modal');
    await clearSession(false);
    await signOutNativeGoogle();
    try { await signOut(); } catch (_) {}
    showAuthView('', 'login', true);
  });
}

async function init() {
  applyThemeAndAccent(state.theme, state.accent);
  if (isNativePlatform()) {
    document.documentElement.classList.add('native-android');
    syncNativeSystemUI(state.theme !== 'light');
    setTimeout(() => syncNativeSystemUI(state.theme !== 'light'), 200);
  }
  applySidebarState();
  bindEvents();

  onSyncStatusChange((info) => {
    const prevPending = state.pendingCount || 0;
    const prevStatus = state.syncStatus;
    state.syncStatus = info.status;
    state.isSyncing = info.status === 'syncing';
    state.pendingCount = info.pendingCount || 0;
    state.syncError = info.lastError || null;
    updateSyncBadge();
    if (
      (info.status === 'synced' && (prevStatus === 'syncing' || prevPending > 0 || state.pendingTxIds?.size > 0)) ||
      (info.pendingCount === 0 && prevPending > 0)
    ) {
      void refreshFromDexie().then(() => {
        updateSyncBadge();
        renderAll();
      });
    }
  });

  configureTourActions({
    closeAllOverlays: () => {
      ['modalBackdrop', 'debt-modal', 'profile-modal', 'wallet-modal', 'category-modal', 'backup-modal', 'settle-debt-modal'].forEach((id) => {
        closeModalElement(id);
      });
      if ($('sidebar')?.classList.contains('open')) toggleSidebar(false);
    },
    showDashboard: () => setActiveView('overview'),
    scrollDashboardTop: () => window.scrollTo({ top: 0, behavior: 'auto' }),
    openTransaction: () => openTransactionModal(),
    closeTransaction: () => closeModalElement('modalBackdrop'),
    scrollToAccounts: () => $('accounts-section-heading')?.scrollIntoView({ behavior: 'auto', block: 'start' }),
    scrollNewCardIntoView: () => {
      const strip = $('wallet-strip');
      if (strip) strip.scrollLeft = strip.scrollWidth;
    },
    showIOUs: () => setActiveView('debts'),
    openIOUModal: () => openDebtModal(),
    closeIOUModal: () => closeModalElement('debt-modal'),
    openSidebar: () => toggleSidebar(true),
    closeSidebar: () => toggleSidebar(false),
    openProfile: (tab = 'profile') => openProfileModal(tab),
    setProfileTab: (tab) => setProfileTab(tab),
    closeProfile: () => closeModalElement('profile-modal'),
    scrollPreferencesToUpdates: () => {
      const modal = $('profile-modal')?.querySelector('.modal');
      const card = $('pref-updates-card');
      if (card && !card.classList.contains('hidden')) {
        card.scrollIntoView({ behavior: 'auto', block: 'end' });
      } else if (modal) {
        modal.scrollTop = modal.scrollHeight;
      }
    },
  });

  const sidebarVerBtn = $('sidebar-version-btn');
  const sidebarVerLabel = $('sidebar-version-label');
  const formattedAppVer = `v${APP_VERSION}`;
  if (sidebarVerLabel) sidebarVerLabel.textContent = `Yoriko · ${formattedAppVer}`;
  if (sidebarVerBtn) {
    sidebarVerBtn.setAttribute('title', `Yoriko ${formattedAppVer}`);
    sidebarVerBtn.setAttribute('aria-label', `Yoriko ${formattedAppVer} — open Preferences and Updates`);
    sidebarVerBtn.addEventListener('click', () => {
      triggerHaptic(8);
      if (window.innerWidth <= 767 && $('sidebar')?.classList.contains('open')) {
        toggleSidebar(false);
      }
      openProfileModal('preferences');
      window.setTimeout(() => {
        const updatesCard = $('pref-updates-card');
        if (updatesCard && !updatesCard.classList.contains('hidden')) {
          updatesCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          updatesCard.focus?.({ preventScroll: true });
        }
      }, 240);
    });
  }

  $('sidebar-tour-btn')?.addEventListener('click', () => {
    triggerHaptic(8);
    if (window.innerWidth <= 767 && $('sidebar')?.classList.contains('open')) {
      toggleSidebar(false);
    }
    const openModal = getOpenModalBackdrop();
    if (openModal) {
      if (openModal.id === 'update-modal') closeUpdateSheet();
      else closeModalElement(openModal.id);
    }
    if (state.activeView !== 'overview') {
      setActiveView('overview');
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    setTimeout(() => {
      startTour({ manual: true });
    }, 220);
  });

  initMobileSheetSwipeToClose();
  initWalletModalKeyboardLift();
  initBackButtonHandling();
  initDailyReminderIntegration();
  initAppUpdater({
    appVersion: APP_VERSION,
    appBuild: APP_BUILD,
    showToast,
    openModal: () => openModalElement('update-modal'),
    closeModal: () => closeModalElement('update-modal'),
  });

  window.addEventListener('resize', applySidebarState);

  if (!isSupabaseConfigured) {
    showAuthView('Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.local and rebuild.', 'login', false);
    runBootIntro('auth');
    return;
  }

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const searchParams = new URLSearchParams(window.location.search);
  const oauthError =
    hashParams.get('error_description') ||
    searchParams.get('error_description') ||
    hashParams.get('error') ||
    searchParams.get('error');
  if (oauthError) {
    window.history.replaceState({}, document.title, window.location.pathname);
    showAuthView(oauthError, 'login', false);
    requestAnimationFrame(() => runBootIntro('auth'));
    return;
  }

  const isRecoveryUrl =
    hashParams.get('type') === 'recovery' ||
    searchParams.get('type') === 'recovery';
  if (isRecoveryUrl) {
    state.isRecoveryPending = true;
  }

  onAuthStateChange(async (event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      state.isRecoveryPending = true;
      if (session?.user) {
        state.session = session;
        state.user = session.user;
      }
      showAuthView('', 'recovery', false);
      return;
    }
    if (event === 'SIGNED_OUT') {
      state.isRecoveryPending = false;
      await clearSession(false);
      if (isNativePlatform()) showAuthView('', 'login', true);
      else showLandingView();
      return;
    }
    if (session?.user) {
      state.session = session;
      state.user = session.user;
    }
  });

  try {
    const session = await getSession();
    if (state.isRecoveryPending) {
      if (session?.user) {
        state.session = session;
        state.user = session.user;
      }
      showAuthView('', 'recovery', false);
      requestAnimationFrame(() => runBootIntro('auth'));
      return;
    }
    if (session?.user) {
      state.session = session;
      state.user = session.user;
      await bootstrapSignedInSession({ fromIntro: true });
    } else {
      await clearSession(false);
      if (shouldBypassLanding()) {
        showAuthView('', 'login', false);
        requestAnimationFrame(() => runBootIntro('auth'));
      } else {
        showLandingView({ fromIntro: true });
        requestAnimationFrame(() => runBootIntro('landing'));
      }
    }
  } catch (err) {
    showAuthView(err?.message || 'Unable to verify session. Please sign in.', 'login', false);
    requestAnimationFrame(() => runBootIntro('auth'));
  }
}

init();

// === Swipe-to-Close Bottom Sheets & Back Button Handling ===

function initMobileSheetSwipeToClose() {
  const modalIds = [
    'tx-detail-modal',
    'update-modal',
    'backup-modal',
    'settle-debt-modal',
    'debt-modal',
    'delete-tx-modal',
    'export-confirm-modal',
    'delete-wallet-modal',
    'modalBackdrop',
    'wallet-modal',
    'category-modal',
    'profile-modal',
  ];

  modalIds.forEach((backdropId) => {
    const backdrop = $(backdropId);
    if (!backdrop) return;
    const sheet = backdrop.querySelector('.modal, .wallet-modal');
    if (!sheet) return;

    let dragging = false;
    let startY = 0;
    let startTime = 0;
    let deltaY = 0;

    const resetSheet = () => {
      sheet.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      sheet.style.transform = '';
      backdrop.style.transition = 'opacity 200ms ease';
      backdrop.style.opacity = '';
      setTimeout(() => {
        sheet.style.transition = '';
        backdrop.style.transition = '';
      }, 240);
    };

    const onStart = (e) => {
      if (window.innerWidth > 767) return;
      if (isAnyCustomColorPopoverOpen()) return;
      if (e.target.closest('.wallet-drag-handle, .category-drag-handle, .cat-color-popover')) return;
      const touch = e.touches?.[0] || e;
      const onHandle = Boolean(e.target.closest('.sheet-handle, .modal-head, .modal-header'));
      if (!onHandle && sheet.scrollTop > 0) return;
      dragging = true;
      startY = touch.clientY;
      startTime = performance.now();
      deltaY = 0;
    };

    const onMove = (e) => {
      if (isAnyCustomColorPopoverOpen()) {
        if (dragging) {
          dragging = false;
          deltaY = 0;
          resetSheet();
        }
        return;
      }
      if (!dragging) return;
      const touch = e.touches?.[0] || e;
      const dy = touch.clientY - startY;
      if (dy <= 0) {
        if (deltaY > 0) {
          sheet.style.transform = '';
          backdrop.style.opacity = '';
          deltaY = 0;
        }
        return;
      }
      deltaY = dy;
      if (backdropId === 'wallet-modal') {
        clearWalletModalKeyboardLift();
      }
      sheet.style.transition = 'none';
      sheet.style.transform = `translateY(${dy}px)`;
      const fade = Math.max(0.25, 1 - dy / 420);
      backdrop.style.opacity = String(fade);
      if (e.cancelable) e.preventDefault();
    };

    const onEnd = () => {
      if (!dragging) return;
      dragging = false;
      const elapsed = Math.max(1, performance.now() - startTime);
      const velocity = deltaY / elapsed;
      if (deltaY > 90 || velocity > 0.5) {
        sheet.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
        sheet.style.transform = 'translateY(105%)';
        backdrop.style.transition = 'opacity 180ms ease';
        backdrop.style.opacity = '0';
        setTimeout(() => {
          if (backdropId === 'update-modal') cancelUpdateDownloadIfActive();
          closeModalElement(backdropId);
          sheet.style.transition = '';
          sheet.style.transform = '';
          backdrop.style.transition = '';
          backdrop.style.opacity = '';
        }, 190);
      } else {
        resetSheet();
      }
    };

    sheet.addEventListener('touchstart', onStart, { passive: true });
    sheet.addEventListener('touchmove', onMove, { passive: false });
    sheet.addEventListener('touchend', onEnd, { passive: true });
    sheet.addEventListener('touchcancel', onEnd, { passive: true });
  });
}

function closeTopmostOverlayForBack() {
  // 0. Active Spotlight walkthrough tour (back steps down; step 0 closes & marks seen)
  if (handleTourBack()) {
    return true;
  }
  // 1. Open popover / dropdown
  if (closeActiveCustomColorPopover({ focusTrigger: true })) {
    return true;
  }
  if (activeYdDropdown) {
    closeActiveYdDropdown();
    return true;
  }
  const txCal = $('tx-calendar-popover');
  if (txCal && !txCal.classList.contains('hidden')) {
    toggleCalendarPopover(false);
    return true;
  }
  const popoverIds = ['sync-status-popover', 'history-wallet-popover', 'debt-calendar-popover', 'emoji-popover'];
  for (const id of popoverIds) {
    const el = $(id);
    if (el && !el.classList.contains('hidden')) {
      el.classList.add('hidden');
      return true;
    }
  }
  // 2. Open modal / bottom sheet
  const openModal = getOpenModalBackdrop();
  if (openModal) {
    if (openModal.id === 'recovery-modal') return true;
    if (openModal.id === 'update-modal') closeUpdateSheet();
    else closeModalElement(openModal.id);
    return true;
  }
  // 3. Open mobile sidebar drawer
  if (window.innerWidth <= 767 && $('sidebar')?.classList.contains('open')) {
    toggleSidebar(false);
    return true;
  }
  // 4. Secondary view -> return to Overview
  if (state.activeView === 'debts') {
    setActiveView('overview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  }
  return false;
}

function initBackButtonHandling() {
  let lastBackPress = 0;

  if (isNativePlatform()) {
    try {
      CapApp.addListener('backButton', () => {
        if (closeTopmostOverlayForBack()) return;
        const now = Date.now();
        if (now - lastBackPress < 2000) {
          void CapApp.exitApp();
        } else {
          lastBackPress = now;
          showToast('Press back again to exit');
        }
      });
    } catch {
      // ignore if plugin unavailable
    }
  }

  window.addEventListener('popstate', () => {
    closeTopmostOverlayForBack();
  });
}

// === Daily Check-in Reminder UI & Scheduler Integration ===

let pendingOpenAddTx = false;

function hasTodayTransaction() {
  const todayStr = getLocalDateStr();
  return (state.transactions || []).some((tx) => {
    if (!tx || tx.deleted_at) return false;
    const raw = tx.occurred_at || tx.transactionDate || tx.date || '';
    if (!raw) return false;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return String(raw).slice(0, 10) === todayStr;
    return getLocalDateStr(d) === todayStr;
  });
}

async function resyncReminders() {
  const hasToday = hasTodayTransaction();
  await syncDailyReminderSchedule({ accent: state.accent, hasTodayTx: hasToday });
  renderReminderUI();
}

function renderReminderUI() {
  const isNative = isNativeAndroidRemindersSupported();
  const nativeCard = $('reminder-native-card');
  const webCard = $('reminder-web-card');
  if (nativeCard) nativeCard.classList.toggle('hidden', !isNative);
  if (webCard) webCard.classList.toggle('hidden', isNative);
  if (!isNative) return;

  const settings = loadReminderSettings();
  const master = $('reminder-master-toggle');
  const drawer = $('reminder-drawer');
  const timeInput = $('reminder-time-input');
  const smartSkip = $('reminder-smart-skip-toggle');
  const statusText = $('reminder-status-text');

  if (master) master.setAttribute('aria-checked', String(settings.reminderEnabled));
  if (drawer) {
    drawer.classList.toggle('open', settings.reminderEnabled);
    drawer.setAttribute('aria-hidden', String(!settings.reminderEnabled));
  }
  if (timeInput && timeInput.value !== settings.reminderTime) {
    timeInput.value = settings.reminderTime;
  }
  document.querySelectorAll('.reminder-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.dataset.reminderTime === settings.reminderTime);
  });
  if (smartSkip) smartSkip.setAttribute('aria-checked', String(settings.reminderSmartSkip));
  if (statusText) {
    statusText.textContent = getReminderStatusText({
      settings,
      hasTodayTx: hasTodayTransaction(),
    });
  }
}

function flushPendingAddTxFromNotification() {
  if (!pendingOpenAddTx) return;
  const appShell = $('app-shell');
  if (!appShell || appShell.classList.contains('hidden')) return;
  pendingOpenAddTx = false;
  requestAnimationFrame(() => openTransactionModal());
}

function initDailyReminderIntegration() {
  // Profile | Preferences segmented tab switching
  $('profile-tab-profile')?.addEventListener('click', () => setProfileTab('profile'));
  $('profile-tab-preferences')?.addEventListener('click', () => setProfileTab('preferences'));
  $('close-preferences-done')?.addEventListener('click', () => closeProfileModal());

  // Master toggle
  $('reminder-master-toggle')?.addEventListener('click', async () => {
    const errEl = $('reminder-perm-error');
    const settings = loadReminderSettings();
    const nextEnabled = !settings.reminderEnabled;

    if (nextEnabled) {
      const granted = await requestReminderPermission();
      if (!granted) {
        saveReminderSettings({ reminderEnabled: false });
        errEl?.classList.remove('hidden');
        renderReminderUI();
        return;
      }
      errEl?.classList.add('hidden');
    } else {
      errEl?.classList.add('hidden');
    }

    saveReminderSettings({ reminderEnabled: nextEnabled });
    renderReminderUI();
    await resyncReminders();
  });

  // Quick-pick time chips
  document.querySelectorAll('.reminder-chip').forEach((chip) => {
    chip.addEventListener('click', async () => {
      const time = chip.dataset.reminderTime;
      if (!time) return;
      saveReminderSettings({ reminderTime: time });
      renderReminderUI();
      await resyncReminders();
    });
  });

  // Custom time input
  $('reminder-time-input')?.addEventListener('change', async (e) => {
    const val = e.target.value;
    if (!/^\d{2}:\d{2}$/.test(val)) return;
    saveReminderSettings({ reminderTime: val });
    renderReminderUI();
    await resyncReminders();
  });

  // Smart skip toggle
  $('reminder-smart-skip-toggle')?.addEventListener('click', async () => {
    const settings = loadReminderSettings();
    saveReminderSettings({ reminderSmartSkip: !settings.reminderSmartSkip });
    renderReminderUI();
    await resyncReminders();
  });

  // Send test notification
  $('reminder-test-btn')?.addEventListener('click', async () => {
    const res = await sendTestReminderNotification({ accent: state.accent });
    if (res.ok) {
      showToast('Test reminder scheduled in 3 seconds');
    } else if (res.reason === 'denied') {
      $('reminder-perm-error')?.classList.remove('hidden');
    }
  });

  renderReminderUI();

  if (isNativeAndroidRemindersSupported()) {
    void initReminderPlatform({
      onOpenAddTransaction: () => {
        const appShell = $('app-shell');
        if (appShell && !appShell.classList.contains('hidden')) {
          openTransactionModal();
        } else {
          pendingOpenAddTx = true;
        }
      },
      onSkippedToday: async () => {
        await resyncReminders();
      },
    });

    try {
      CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          syncNativeSystemUI(state.theme !== 'light');
          void resyncReminders();
          flushPendingAddTxFromNotification();
        }
      });
    } catch {
      // ignore
    }

    void resyncReminders();
  }
}
