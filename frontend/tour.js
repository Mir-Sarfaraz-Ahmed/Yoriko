export const TOUR_SEEN_KEY = 'yoriko_tour_seen_v1';
export const HINTS_DISMISSED_KEY = 'yoriko_hints_dismissed_v1';

let actions = {
  closeAllOverlays: () => {},
  showDashboard: () => {},
  scrollDashboardTop: () => {},
  openTransaction: () => {},
  closeTransaction: () => {},
  scrollToAccounts: () => {},
  scrollNewCardIntoView: () => {},
  showIOUs: () => {},
  openIOUModal: () => {},
  closeIOUModal: () => {},
  openSidebar: () => {},
  closeSidebar: () => {},
  openProfile: () => {},
  setProfileTab: () => {},
  closeProfile: () => {},
  scrollPreferencesToUpdates: () => {},
};

export function configureTourActions(overrides = {}) {
  actions = { ...actions, ...overrides };
}

const TOUR_STEPS = [
  {
    id: 'instant-log',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.scrollDashboardTop();
    },
    mobileSelectors: [['#mob-nav-add-btn']],
    desktopSelectors: [['#openTransaction']],
    title: 'Instant Logging',
    body: 'Log expenses, income, or transfers in seconds with the custom numpad—even completely offline.',
  },
  {
    id: 'logging-interface',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.openTransaction();
    },
    mobileSelectors: [['#modalBackdrop .modal']],
    desktopSelectors: [['#modalBackdrop .modal']],
    title: 'Logging Interface',
    body: 'Enter an amount, toggle Yesterday / Today, choose your wallet and category, and add an optional Description.',
    preferTop: true,
    waitMs: 240,
  },
  {
    id: 'accounts-overview',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.scrollToAccounts();
    },
    mobileSelectors: [['#wallets']],
    desktopSelectors: [['#wallets']],
    title: 'Accounts Overview',
    body: 'All your wallets and accounts live here. Switch between All Accounts and individual Cash, Bank, UPI, or Card balances.',
    waitMs: 260,
  },
  {
    id: 'add-account-dual',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.scrollToAccounts();
      actions.scrollNewCardIntoView();
    },
    mobileSelectors: [['#manage-wallets-btn'], ['#carousel-new-wallet-btn']],
    desktopSelectors: [['#manage-wallets-btn'], ['#carousel-new-wallet-btn']],
    title: 'Add a New Account',
    body: 'Add or reorder accounts from either spot—the top + Wallets button or the + New Card tile inside the strip.',
    waitMs: 260,
  },
  {
    id: 'ious-routes-dual',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.scrollDashboardTop();
    },
    mobileSelectors: [['#dashboard-iou-pill'], ['#mob-nav-ious']],
    desktopSelectors: [['#dashboard-iou-pill'], ['#nav-debts-btn']],
    title: 'Two Routes to IOUs',
    body: 'Jump to your IOUs anytime from the summary pill below your greeting or the IOUs tab in the navigation bar.',
    waitMs: 220,
  },
  {
    id: 'ious-page',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showIOUs();
      actions.scrollDashboardTop();
    },
    mobileSelectors: [['#debts-view']],
    desktopSelectors: [['#debts-view']],
    title: 'IOUs Page',
    body: 'Track money lent to or borrowed from friends separately so your real account totals stay completely honest.',
    waitMs: 220,
  },
  {
    id: 'add-iou-modal',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showIOUs();
      actions.openIOUModal();
    },
    mobileSelectors: [['#debt-modal .modal']],
    desktopSelectors: [['#debt-modal .modal']],
    title: 'Add IOU Interface',
    body: 'Record who owes whom, the amount, due date, and notes in seconds—settled IOUs keep your history clear.',
    preferTop: true,
    waitMs: 240,
  },
  {
    id: 'sync-dot',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.scrollDashboardTop();
    },
    mobileSelectors: [['#sync-status-btn']],
    desktopSelectors: [['#sync-status-btn']],
    title: 'Live Sync Status',
    body: 'This status dot shows live offline and cloud sync health with Yoriko Cloud—green means everything is backed up.',
    waitMs: 220,
  },
  {
    id: 'manual-sync',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.scrollDashboardTop();
    },
    mobileSelectors: [['#resync-btn']],
    desktopSelectors: [['#resync-btn']],
    title: 'Manual Sync',
    body: 'Tap this reload button anytime to trigger an immediate manual sync for extra peace of mind.',
    waitMs: 120,
  },
  {
    id: 'sidebar-toggle',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.scrollDashboardTop();
    },
    mobileSelectors: [['#sidebar-toggle']],
    desktopSelectors: [['#sidebar-toggle']],
    title: 'Sidebar Menu',
    body: 'Open the sidebar menu here for quick access to every Yoriko tool and setting.',
    waitMs: 120,
  },
  {
    id: 'sidebar-drawer',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.openSidebar();
    },
    mobileSelectors: [['#sidebar']],
    desktopSelectors: [['#sidebar']],
    placement: 'sidebar-middle',
    title: 'Inside the Sidebar',
    body: 'Switch views, manage wallets and categories, back up data, toggle Light/Dark mode, or replay this tour anytime.',
    waitMs: 280,
  },
  {
    id: 'profile-avatar',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.scrollDashboardTop();
    },
    mobileSelectors: [['#top-user-initials']],
    desktopSelectors: [['#top-user-initials']],
    title: 'Your Profile',
    body: 'Tap your avatar in the top-right corner to edit your profile, customize themes, and check for app updates.',
    waitMs: 220,
  },
  {
    id: 'profile-tab',
    prepare: () => {
      actions.closeAllOverlays();
      actions.showDashboard();
      actions.openProfile('profile');
      actions.setProfileTab('profile');
    },
    mobileSelectors: [['#profile-modal .modal']],
    desktopSelectors: [['#profile-modal .modal']],
    title: 'Profile Tab',
    body: 'Update your display name, upload a custom photo, or pick one of the curated preset avatars.',
    preferTop: true,
    waitMs: 240,
  },
  {
    id: 'preferences-updates',
    prepare: () => {
      actions.openProfile('preferences');
      actions.setProfileTab('preferences');
      actions.scrollPreferencesToUpdates();
    },
    mobileSelectors: [['#pref-updates-card'], ['#profile-panel-preferences']],
    desktopSelectors: [['#pref-updates-card'], ['#profile-panel-preferences']],
    fallbackFirstVisible: true,
    title: 'Preferences & Updates',
    body: 'Switch between Light/Dark mode, pick from 4 accent themes, configure reminders, and check for app updates right here.',
    preferTop: true,
    waitMs: 280,
  },
];

let currentStepIndex = 0;
let tourActive = false;
let autoCheckTimer = null;
let stepSettleTimer = null;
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

function resolveTargetsForStep(step) {
  const isMobile = window.innerWidth <= 767;
  const groups = (isMobile ? step.mobileSelectors : step.desktopSelectors) || [];
  const targets = [];

  for (const selGroup of groups) {
    const list = Array.isArray(selGroup) ? selGroup : [selGroup];
    for (const sel of list) {
      const el = document.querySelector(sel);
      if (isElementVisible(el)) {
        targets.push(el);
        break;
      }
    }
    if (step.fallbackFirstVisible && targets.length > 0) {
      break;
    }
  }
  return targets;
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
      maskSvg: overlay.querySelector('#tour-mask-svg'),
      spot1: overlay.querySelector('#tour-spotlight'),
      spot2: overlay.querySelector('#tour-spotlight-2'),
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
    <svg id="tour-mask-svg" class="tour-mask-svg" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <mask id="tour-cutout-mask">
          <rect x="0" y="0" width="100%" height="100%" fill="white"/>
          <rect id="tour-cutout-1" x="0" y="0" width="0" height="0" rx="14" ry="14" fill="black"/>
          <rect id="tour-cutout-2" x="0" y="0" width="0" height="0" rx="14" ry="14" fill="black"/>
        </mask>
      </defs>
      <rect x="0" y="0" width="100%" height="100%" fill="rgba(0, 0, 0, 0.62)" mask="url(#tour-cutout-mask)"/>
    </svg>
    <div id="tour-spotlight" class="tour-spotlight" aria-hidden="true"></div>
    <div id="tour-spotlight-2" class="tour-spotlight hidden" aria-hidden="true"></div>
    <div id="tour-card" class="tour-card" role="document" tabindex="-1">
      <div class="tour-card-head">
        <span id="tour-step-label" class="tour-step-label">1 / 14</span>
        <button type="button" id="tour-skip-btn" class="tour-skip-btn">Skip</button>
      </div>
      <h3 id="tour-card-title" class="tour-card-title"></h3>
      <p id="tour-card-body" class="tour-card-body"></p>
      <ul id="tour-card-list" class="tour-card-list hidden"></ul>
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
    maskSvg: overlay.querySelector('#tour-mask-svg'),
    spot1: overlay.querySelector('#tour-spotlight'),
    spot2: overlay.querySelector('#tour-spotlight-2'),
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

function computeSpotRect(el, vw, vh) {
  const rect = el.getBoundingClientRect();
  const pad = Math.min(rect.width, rect.height) <= 44 ? 5 : 7;
  const top = Math.max(4, rect.top - pad);
  const left = Math.max(4, rect.left - pad);
  const right = Math.min(vw - 4, rect.right + pad);
  const bottom = Math.min(vh - 4, rect.bottom + pad);
  const width = Math.max(24, right - left);
  const height = Math.max(24, bottom - top);
  const rawRadius = getBorderRadiusPx(el, pad);
  const svgRadius = rawRadius >= 999 ? Math.min(width, height) / 2 : rawRadius;
  return { top, left, right, bottom, width, height, rawRadius, svgRadius };
}

function applySpot(spotEl, cutoutEl, box) {
  if (!box) {
    spotEl?.classList.add('hidden');
    if (cutoutEl) {
      cutoutEl.setAttribute('width', '0');
      cutoutEl.setAttribute('height', '0');
    }
    return;
  }
  spotEl?.classList.remove('hidden');
  spotEl.style.top = `${box.top}px`;
  spotEl.style.left = `${box.left}px`;
  spotEl.style.width = `${box.width}px`;
  spotEl.style.height = `${box.height}px`;
  spotEl.style.borderRadius = box.rawRadius >= 999 ? '999px' : `${box.rawRadius}px`;
  if (cutoutEl) {
    cutoutEl.setAttribute('x', String(box.left));
    cutoutEl.setAttribute('y', String(box.top));
    cutoutEl.setAttribute('width', String(box.width));
    cutoutEl.setAttribute('height', String(box.height));
    cutoutEl.setAttribute('rx', String(box.svgRadius));
    cutoutEl.setAttribute('ry', String(box.svgRadius));
  }
}

function clearCardPlacementState(card) {
  if (!card) return;
  card.classList.remove('tour-card--sidebar-middle', 'tour-card--compact');
  card.style.width = '';
  card.style.maxWidth = '';
}

function positionTourElements() {
  if (!tourActive) return;
  const step = TOUR_STEPS[currentStepIndex];
  if (!step) return;

  const els = ensureTourElements();
  const targets = resolveTargetsForStep(step);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cutout1 = els.maskSvg?.querySelector('#tour-cutout-1');
  const cutout2 = els.maskSvg?.querySelector('#tour-cutout-2');

  const box1 = targets[0] ? computeSpotRect(targets[0], vw, vh) : null;
  const box2 = targets[1] ? computeSpotRect(targets[1], vw, vh) : null;

  applySpot(els.spot1, cutout1, box1);
  applySpot(els.spot2, cutout2, box2);

  const card = els.card;
  if (!card) return;
  clearCardPlacementState(card);

  const safeTop = getSafeTopInsetPx() + 12;
  const sideMargin = 12;
  const gap = 12;
  let cardW = card.offsetWidth || Math.min(332, vw - sideMargin * 2);
  let cardH = card.offsetHeight || 168;

  let cardTop = safeTop;
  let cardLeft = Math.round((vw - cardW) / 2);

  if (step.placement === 'sidebar-middle' && box1 && targets[0]) {
    const sidebarEl = targets[0];
    const sidebarRect = sidebarEl.getBoundingClientRect();
    const isNarrow = vw <= 768;

    if (!isNarrow) {
      // Desktop (> 768px): place cleanly to the right of the open sidebar
      const desktopGap = 16;
      const maxLeft = Math.max(sideMargin, vw - cardW - sideMargin);
      cardLeft = Math.min(Math.max(sideMargin, sidebarRect.right + desktopGap), maxLeft);
      cardTop = sidebarRect.top + (sidebarRect.height - cardH) / 2;
    } else {
      // Mobile (<= 768px): center inside the open gap between main nav and bottom footer
      card.classList.add('tour-card--sidebar-middle');
      const navEl = sidebarEl.querySelector('.main-nav') || sidebarEl.querySelector('#backup-restore-btn');
      const versionEl = sidebarEl.querySelector('#sidebar-version-btn');
      const bottomEl = sidebarEl.querySelector('.sidebar-bottom');

      const navBottom = navEl ? navEl.getBoundingClientRect().bottom : sidebarRect.top + sidebarRect.height * 0.4;
      let footerTop = sidebarRect.top + sidebarRect.height * 0.65;
      if (versionEl && isElementVisible(versionEl)) {
        footerTop = versionEl.getBoundingClientRect().top;
      } else if (bottomEl) {
        const bPadTop = parseFloat(window.getComputedStyle(bottomEl).paddingTop) || 0;
        footerTop = bottomEl.getBoundingClientRect().top + bPadTop;
      }

      cardW = card.offsetWidth || Math.min(332, vw - sideMargin * 2);
      const maxLeft = Math.max(sideMargin, vw - cardW - sideMargin);
      cardLeft = Math.min(Math.max(sideMargin, (vw - cardW) / 2), maxLeft);

      const rawGap = footerTop - navBottom;
      const buffer = 8;
      cardH = card.offsetHeight || 168;
      if (rawGap < cardH + buffer * 2) {
        card.classList.add('tour-card--compact');
        cardH = card.offsetHeight || 140;
      }

      const midY = (navBottom + footerTop) / 2;
      let idealTop = midY - cardH / 2;
      if (rawGap >= cardH) {
        const minPad = Math.min(buffer, (rawGap - cardH) / 2);
        idealTop = Math.min(Math.max(navBottom + minPad, idealTop), footerTop - minPad - cardH);
      } else {
        // Short-screen fallback: shift clear of footer without clipping off-screen
        idealTop = footerTop - buffer - cardH;
        if (idealTop < safeTop) {
          idealTop = Math.max(safeTop, (vh - cardH) / 2);
        }
      }
      cardTop = idealTop;
    }
  } else if (box1 && box2) {
    // Dual-target step: place card in the vertical gap between them if it fits, else safe band
    const upper = box1.top <= box2.top ? box1 : box2;
    const lower = box1.top <= box2.top ? box2 : box1;
    const midSpace = lower.top - upper.bottom - gap * 2;
    if (midSpace >= cardH) {
      cardTop = upper.bottom + (lower.top - upper.bottom - cardH) / 2;
    } else if (vh - lower.bottom - gap - sideMargin >= cardH) {
      cardTop = lower.bottom + gap;
    } else if (upper.top - safeTop - gap >= cardH) {
      cardTop = upper.top - gap - cardH;
    } else {
      cardTop = vh - cardH - sideMargin;
    }
  } else if (box1) {
    const spaceBelow = vh - box1.bottom - gap - sideMargin;
    const spaceAbove = box1.top - safeTop - gap;
    if (step.preferTop) {
      cardTop = spaceAbove >= cardH ? box1.top - gap - cardH : safeTop;
    } else if (spaceBelow >= cardH || spaceBelow >= spaceAbove) {
      cardTop = box1.bottom + gap;
    } else {
      cardTop = box1.top - gap - cardH;
    }
    const targetCenterX = box1.left + box1.width / 2;
    const maxLeft = Math.max(sideMargin, vw - cardW - sideMargin);
    cardLeft = Math.min(Math.max(sideMargin, targetCenterX - cardW / 2), maxLeft);
  }

  const maxTop = Math.max(safeTop, vh - cardH - sideMargin);
  cardTop = Math.min(Math.max(safeTop, cardTop), maxTop);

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
  const step = TOUR_STEPS[currentStepIndex];
  if (!step) {
    finishTour();
    return;
  }

  const { overlay, card } = ensureTourElements();
  const total = TOUR_STEPS.length;
  const stepLabel = overlay.querySelector('#tour-step-label');
  const titleEl = overlay.querySelector('#tour-card-title');
  const bodyEl = overlay.querySelector('#tour-card-body');
  const listEl = overlay.querySelector('#tour-card-list');
  const dotsEl = overlay.querySelector('#tour-dots');
  const backBtn = overlay.querySelector('#tour-back-btn');
  const nextBtn = overlay.querySelector('#tour-next-btn');

  if (stepLabel) stepLabel.textContent = `${currentStepIndex + 1} / ${total}`;
  if (titleEl) titleEl.textContent = step.title;
  if (bodyEl) bodyEl.textContent = step.body;
  if (listEl) {
    if (Array.isArray(step.list) && step.list.length > 0) {
      listEl.innerHTML = step.list
        .map(([label, desc]) => `<li><strong>${label}</strong> — ${desc}</li>`)
        .join('');
      listEl.classList.remove('hidden');
    } else {
      listEl.innerHTML = '';
      listEl.classList.add('hidden');
    }
  }
  if (backBtn) backBtn.classList.toggle('hidden', currentStepIndex === 0);
  if (nextBtn) nextBtn.textContent = currentStepIndex === total - 1 ? 'Finish' : 'Next';

  if (dotsEl) {
    dotsEl.innerHTML = '';
  }

  clearCardPlacementState(card);
  clearTimeout(stepSettleTimer);
  if (typeof step.prepare === 'function') {
    step.prepare();
  }

  const wait = step.waitMs || 180;
  requestAnimationFrame(() => positionTourElements());
  stepSettleTimer = setTimeout(() => {
    positionTourElements();
    card?.focus?.({ preventScroll: true });
  }, wait);
}

function handleTourKeydown(e) {
  if (!tourActive) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    finishTour();
  } else if (e.key === 'ArrowRight') {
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
  if (currentStepIndex < TOUR_STEPS.length - 1) {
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
  clearTimeout(stepSettleTimer);
  stepSettleTimer = null;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  markTourSeen();

  actions.closeAllOverlays();
  actions.showDashboard();
  actions.scrollDashboardTop();

  const overlay = document.getElementById('tour-overlay');
  if (overlay) {
    clearCardPlacementState(overlay.querySelector('#tour-card'));
    overlay.classList.add('hidden');
    overlay.setAttribute('aria-hidden', 'true');
  }
  currentStepIndex = 0;
}

export function handleTourBack() {
  if (!tourActive) return false;
  if (currentStepIndex > 0) {
    prevTourStep();
  } else {
    finishTour();
  }
  return true;
}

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
