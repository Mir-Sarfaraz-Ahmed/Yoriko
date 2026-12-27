export const TOUR_SEEN_KEY = 'yoriko_tour_seen_v1';
export const HINTS_DISMISSED_KEY = 'yoriko_hints_dismissed_v1';

const TOUR_STEPS = [
  {
    id: 'quick-log',
    mobileSelectors: ['#mob-nav-add-btn'],
    desktopSelectors: ['#openTransaction'],
    title: 'Instant logging',
    body: 'Log expenses, income, or transfers with the custom numpad—even completely offline.',
  },
  {
    id: 'wallets',
    mobileSelectors: ['#manage-wallets-btn', '#wallets .wallet-strip-header'],
    desktopSelectors: ['#manage-wallets-btn', '#wallets .wallet-strip-header'],
    title: 'Your accounts in one strip',
    body: 'Switch between All Accounts and individual Cash, Bank, UPI, or Card wallets. Drag to reorder them inside Manage wallets.',
  },
  {
    id: 'ious',
    mobileSelectors: ['#dashboard-iou-pill', '#mob-nav-ious'],
    desktopSelectors: ['#dashboard-iou-pill', '#nav-debts-btn'],
    title: 'Separate IOUs',
    body: 'Track money lent or borrowed separately so your real balance stays honest.',
  },
  {
    id: 'sync',
    mobileSelectors: ['#sync-status-btn'],
    desktopSelectors: ['#sync-status-btn'],
    title: 'Works offline, syncs quietly',
    body: 'Every entry saves on your device first and syncs to the cloud when you\'re online. Tap ↻ anytime to refresh.',
  },
  {
    id: 'preferences',
    mobileSelectors: ['#top-user-initials'],
    desktopSelectors: ['#top-user-initials'],
    title: 'Make Yoriko yours',
    body: 'Switch between 4 themes in Dark or Light mode, set Android daily reminders, check for updates, and export backups.',
  },
];

let activeSteps = [];
let currentStepIndex = 0;
let tourActive = false;
let autoCheckTimer = null;
let scrollSettleTimer = null;
let rafId = 0;
let keyHandlerBound = false;
let resizeHandlersBound = false;
let isBlockedFn = () => false;

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function hasSeenTour() {
  return readStorage(TOUR_SEEN_KEY) === '1';
}

export function markTourSeen() {
  writeStorage(TOUR_SEEN_KEY, '1');
}

function loadDismissedHints() {
  try {
    const raw = readStorage(HINTS_DISMISSED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function saveDismissedHints(map) {
  writeStorage(HINTS_DISMISSED_KEY, JSON.stringify(map));
}

export function isHintDismissed(hintId) {
  return Boolean(loadDismissedHints()[hintId]);
}

export function dismissHint(hintId) {
  const map = loadDismissedHints();
  map[hintId] = true;
  saveDismissedHints(map);
}

export function isTourOpen() {
  return tourActive;
}

function isElementVisible(el) {
  if (!el || !el.isConnected) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isFixedOrSticky(el) {
  let node = el;
  while (node && node !== document.body && node !== document.documentElement) {
    const pos = window.getComputedStyle(node).position;
    if (pos === 'fixed' || pos === 'sticky') return true;
    node = node.parentElement;
  }
  return false;
}

function resolveTargetForStep(step) {
  const isMobile = window.innerWidth <= 767;
  const list = isMobile ? step.mobileSelectors : step.desktopSelectors;
  for (const sel of list || []) {
    const el = document.querySelector(sel);
    if (isElementVisible(el)) return el;
  }
  return null;
}

function getSafeTopInsetPx() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;left:0;height:var(--native-top-inset, 0px);visibility:hidden;pointer-events:none;';
  document.body.appendChild(probe);
  const px = probe.getBoundingClientRect().height || 0;
  probe.remove();
  return px;
}

function ensureTourElements() {
  let overlay = document.getElementById('tour-overlay');
  if (overlay) {
    return {
      overlay,
      backdrop: overlay.querySelector('#tour-backdrop'),
      spotlight: overlay.querySelector('#tour-spotlight'),
      card: overlay.querySelector('#tour-card'),
    };
  }

  overlay = document.createElement('div');
  overlay.id = 'tour-overlay';
  overlay.className = 'tour-overlay hidden';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'tour-card-title');
  overlay.setAttribute('aria-hidden', 'true');

  overlay.innerHTML = `
    <div id="tour-backdrop" class="tour-backdrop" aria-hidden="true"></div>
    <div id="tour-spotlight" class="tour-spotlight" aria-hidden="true"></div>
    <div id="tour-card" class="tour-card" role="document" tabindex="-1">
      <div class="tour-card-head">
        <span id="tour-step-label" class="tour-step-label">1 / 5</span>
        <button type="button" id="tour-skip-btn" class="tour-skip-btn">Skip</button>
      </div>
      <h3 id="tour-card-title" class="tour-card-title"></h3>
      <p id="tour-card-body" class="tour-card-body"></p>
      <div class="tour-card-footer">
        <div id="tour-dots" class="tour-dots" aria-hidden="true"></div>
        <div class="tour-card-actions">
          <button type="button" id="tour-back-btn" class="tour-btn-secondary">Back</button>
          <button type="button" id="tour-next-btn" class="tour-btn-primary">Next</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  // Swallow background clicks so buttons behind the overlay cannot be tapped mid-tour
  overlay.querySelector('#tour-backdrop')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  overlay.querySelector('#tour-skip-btn')?.addEventListener('click', () => finishTour());
  overlay.querySelector('#tour-back-btn')?.addEventListener('click', () => prevTourStep());
  overlay.querySelector('#tour-next-btn')?.addEventListener('click', () => nextTourStep());

  return {
    overlay,
    backdrop: overlay.querySelector('#tour-backdrop'),
    spotlight: overlay.querySelector('#tour-spotlight'),
    card: overlay.querySelector('#tour-card'),
  };
}

function getBorderRadiusPx(el, pad) {
  const raw = window.getComputedStyle(el).borderRadius || '12px';
  const num = parseFloat(raw);
  if (!Number.isFinite(num)) return 14;
  if (raw.includes('%') && num >= 50) return 999;
  const maxHalf = Math.min(el.offsetWidth, el.offsetHeight) / 2;
  if (num >= maxHalf) return 999;
  return Math.max(10, Math.round(num + pad * 0.5));
}

function positionTourElements() {
  if (!tourActive) return;
  const entry = activeSteps[currentStepIndex];
  if (!entry) return;

  const target = resolveTargetForStep(entry.step) || entry.target;
  if (!isElementVisible(target)) return;
  entry.target = target;

  const { spotlight, card } = ensureTourElements();
  if (!spotlight || !card) return;

  const rect = target.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = Math.min(rect.width, rect.height) <= 44 ? 6 : 8;

  const spotTop = Math.max(4, rect.top - pad);
  const spotLeft = Math.max(4, rect.left - pad);
  const spotRight = Math.min(vw - 4, rect.right + pad);
  const spotBottom = Math.min(vh - 4, rect.bottom + pad);
  const spotW = Math.max(24, spotRight - spotLeft);
  const spotH = Math.max(24, spotBottom - spotTop);
  const radius = getBorderRadiusPx(target, pad);

  spotlight.style.top = `${spotTop}px`;
  spotlight.style.left = `${spotLeft}px`;
  spotlight.style.width = `${spotW}px`;
  spotlight.style.height = `${spotH}px`;
  spotlight.style.borderRadius = radius >= 999 ? '999px' : `${radius}px`;

  // Measure card after content update
  const safeTop = getSafeTopInsetPx() + 12;
  const sideMargin = 12;
  const gap = 12;
  const cardW = card.offsetWidth || Math.min(320, vw - sideMargin * 2);
  const cardH = card.offsetHeight || 168;

  const spaceBelow = vh - spotBottom - gap - sideMargin;
  const spaceAbove = spotTop - safeTop - gap;

  let cardTop;
  if (spaceBelow >= cardH || spaceBelow >= spaceAbove) {
    cardTop = spotBottom + gap;
  } else {
    cardTop = spotTop - gap - cardH;
  }

  // Clamp strictly inside safe viewport band
  const maxTop = Math.max(safeTop, vh - cardH - sideMargin);
  cardTop = Math.min(Math.max(safeTop, cardTop), maxTop);

  // Align card center to target center, clamped horizontally
  const targetCenterX = spotLeft + spotW / 2;
  const maxLeft = Math.max(sideMargin, vw - cardW - sideMargin);
  const cardLeft = Math.min(Math.max(sideMargin, targetCenterX - cardW / 2), maxLeft);

  card.style.top = `${Math.round(cardTop)}px`;
  card.style.left = `${Math.round(cardLeft)}px`;
}

function scheduleReposition() {
  if (!tourActive || rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    positionTourElements();
  });
}

function renderCurrentStep() {
  const entry = activeSteps[currentStepIndex];
  if (!entry) {
    finishTour();
    return;
  }

  const { overlay, card } = ensureTourElements();
  const total = activeSteps.length;
  const stepLabel = overlay.querySelector('#tour-step-label');
  const titleEl = overlay.querySelector('#tour-card-title');
  const bodyEl = overlay.querySelector('#tour-card-body');
  const dotsEl = overlay.querySelector('#tour-dots');
  const backBtn = overlay.querySelector('#tour-back-btn');
  const nextBtn = overlay.querySelector('#tour-next-btn');

  if (stepLabel) stepLabel.textContent = `${currentStepIndex + 1} / ${total}`;
  if (titleEl) titleEl.textContent = entry.step.title;
  if (bodyEl) bodyEl.textContent = entry.step.body;
  if (backBtn) backBtn.classList.toggle('hidden', currentStepIndex === 0);
  if (nextBtn) nextBtn.textContent = currentStepIndex === total - 1 ? 'Done' : 'Next';

  if (dotsEl) {
    dotsEl.innerHTML = activeSteps
      .map((_, idx) => `<span class="tour-dot${idx === currentStepIndex ? ' active' : ''}"></span>`)
      .join('');
  }

  const target = resolveTargetForStep(entry.step) || entry.target;
  if (!isElementVisible(target)) {
    if (currentStepIndex < total - 1) {
      currentStepIndex += 1;
      renderCurrentStep();
    } else {
      finishTour();
    }
    return;
  }
  entry.target = target;

  // Scroll only non-fixed targets that sit outside the safe viewport band
  clearTimeout(scrollSettleTimer);
  if (!isFixedOrSticky(target)) {
    const safeTop = getSafeTopInsetPx() + 72;
    const safeBottom = window.innerHeight - 100;
    const rect = target.getBoundingClientRect();
    if (rect.top < safeTop || rect.bottom > safeBottom) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      positionTourElements();
      scrollSettleTimer = setTimeout(() => positionTourElements(), 260);
      return;
    }
  }

  positionTourElements();
  card?.focus?.({ preventScroll: true });
}

function handleTourKeydown(e) {
  if (!tourActive) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    finishTour();
  } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
    // Allow focused buttons to fire normally only if it's Skip/Back
    const active = document.activeElement;
    if (e.key === 'Enter' && (active?.id === 'tour-skip-btn' || active?.id === 'tour-back-btn')) {
      return;
    }
    e.preventDefault();
    nextTourStep();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    prevTourStep();
  }
}

function bindGlobalListeners() {
  if (!keyHandlerBound) {
    keyHandlerBound = true;
    window.addEventListener('keydown', handleTourKeydown, true);
  }
  if (!resizeHandlersBound) {
    resizeHandlersBound = true;
    window.addEventListener('resize', scheduleReposition, { passive: true });
    window.addEventListener('orientationchange', scheduleReposition, { passive: true });
    window.addEventListener('scroll', scheduleReposition, { passive: true, capture: true });
  }
}

export function startTour({ manual = false } = {}) {
  clearTimeout(autoCheckTimer);
  autoCheckTimer = null;

  if (!manual && (hasSeenTour() || isBlockedFn())) {
    return false;
  }

  const resolved = [];
  for (const step of TOUR_STEPS) {
    const target = resolveTargetForStep(step);
    if (target) {
      resolved.push({ step, target });
    }
  }

  if (resolved.length === 0) return false;

  activeSteps = resolved;
  currentStepIndex = 0;
  tourActive = true;

  const { overlay } = ensureTourElements();
  overlay.classList.remove('hidden');
  overlay.setAttribute('aria-hidden', 'false');
  bindGlobalListeners();
  renderCurrentStep();
  return true;
}

export function nextTourStep() {
  if (!tourActive) return;
  if (currentStepIndex < activeSteps.length - 1) {
    currentStepIndex += 1;
    renderCurrentStep();
  } else {
    finishTour();
  }
}

export function prevTourStep() {
  if (!tourActive) return;
  if (currentStepIndex > 0) {
    currentStepIndex -= 1;
    renderCurrentStep();
  }
}

export function finishTour() {
  if (!tourActive) return;
  tourActive = false;
  clearTimeout(scrollSettleTimer);
  scrollSettleTimer = null;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  markTourSeen();

  const overlay = document.getElementById('tour-overlay');
  if (overlay) {
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }
  activeSteps = [];
  currentStepIndex = 0;
}

/**
 * Handles Android hardware Back / Escape integration.
 * Returns true if the tour consumed the back action.
 */
export function handleTourBack() {
  if (!tourActive) return false;
  if (currentStepIndex > 0) {
    prevTourStep();
  } else {
    finishTour();
  }
  return true;
}

/**
 * Schedules a one-time automatic launch after login/mount and after the boot
 * intro settles (~1100ms delay so startup checks like updater.js can surface).
 * Silently aborts WITHOUT setting yoriko_tour_seen_v1 if any overlay is open.
 */
export function scheduleAutoTour({ isBlocked, delayMs = 1100 } = {}) {
  if (typeof isBlocked === 'function') {
    isBlockedFn = isBlocked;
  }
  clearTimeout(autoCheckTimer);
  autoCheckTimer = null;

  if (hasSeenTour() || tourActive) return;

  autoCheckTimer = setTimeout(() => {
    autoCheckTimer = null;
    if (hasSeenTour() || tourActive) return;
    if (isBlockedFn()) return;
    startTour({ manual: false });
  }, delayMs);
}

/**
 * Renders or toggles a sleek, dismissible inline micro-hint banner.
 * Always inserted strictly outside drag containers so Pointer Events stay intact.
 */
export function syncMicroHint(anchorEl, hintId, text, condition = true, { position = 'beforebegin' } = {}) {
  const existing = document.querySelector(`.yoriko-micro-hint[data-hint-id="${hintId}"]`);
  const shouldShow = Boolean(anchorEl && condition && !isHintDismissed(hintId));

  if (!shouldShow) {
    if (existing) existing.remove();
    return;
  }

  if (existing) {
    const textEl = existing.querySelector('.yoriko-micro-hint-text');
    if (textEl && textEl.textContent !== text) textEl.textContent = text;
    return;
  }

  const banner = document.createElement('div');
  banner.className = 'yoriko-micro-hint';
  banner.dataset.hintId = hintId;
  banner.setAttribute('role', 'note');

  const dot = document.createElement('span');
  dot.className = 'yoriko-micro-hint-dot';
  dot.setAttribute('aria-hidden', 'true');

  const copy = document.createElement('span');
  copy.className = 'yoriko-micro-hint-text';
  copy.textContent = text;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'yoriko-micro-hint-dismiss';
  closeBtn.setAttribute('aria-label', 'Dismiss tip');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dismissHint(hintId);
    banner.remove();
  });

  banner.append(dot, copy, closeBtn);

  if (position === 'prepend' || position === 'append') {
    if (position === 'prepend') anchorEl.prepend(banner);
    else anchorEl.append(banner);
  } else {
    anchorEl.insertAdjacentElement(position, banner);
  }
}
