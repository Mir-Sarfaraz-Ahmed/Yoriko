import { saveLocalAndQueue, softDeleteAndQueue, syncAll, loadActiveLocalState } from './sync.js';

export const BACKUP_APP_ID = 'yoriko';
export const BACKUP_SCHEMA_VERSION = 1;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_WALLET_TYPES = new Set(['cash', 'bank', 'upi', 'card']);
const DEFAULT_COLORS = ['#30d158', '#0a84ff', '#ff9f0a', '#bf5af2', '#32ade6', '#f472b6', '#fb7185', '#14b8a6'];

function isValidUuid(val) {
  return typeof val === 'string' && UUID_RE.test(val.trim());
}

/**
 * Deterministic RFC-4122 v4-formatted UUID derived from SHA-256 so re-importing
 * a legacy Moneta export (numeric IDs) never creates duplicate rows.
 */
export async function deterministicUuid(seed) {
  const input = String(seed);
  let bytes;

  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const encoded = new TextEncoder().encode(input);
    const hashBuf = await crypto.subtle.digest('SHA-256', encoded);
    bytes = new Uint8Array(hashBuf).slice(0, 16);
  } else {
    // Simple deterministic fallback for non-secure contexts
    bytes = new Uint8Array(16);
    let h1 = 0xdeadbeef ^ input.length;
    let h2 = 0x41c6ce57 ^ input.length;
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    for (let i = 0; i < 4; i++) {
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
      h2 = Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      bytes[i] = (h1 >>> (i * 8)) & 0xff;
      bytes[i + 4] = (h2 >>> (i * 8)) & 0xff;
      bytes[i + 8] = ((h1 ^ h2) >>> (i * 8)) & 0xff;
      bytes[i + 12] = ((h1 + h2) >>> (i * 8)) & 0xff;
    }
  }

  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function normalizeWalletType(raw) {
  const lower = String(raw || 'cash').trim().toLowerCase();
  if (VALID_WALLET_TYPES.has(lower)) return lower;
  if (lower === 'bank') return 'bank';
  if (lower === 'card') return 'card';
  if (lower === 'upi') return 'upi';
  return 'cash';
}

function toDateOnly(value) {
  if (!value) return null;
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toIsoTimestamp(value, fallback = null) {
  if (!value) return fallback || new Date().toISOString();
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return `${str}T12:00:00.000Z`;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return fallback || new Date().toISOString();
  return parsed.toISOString();
}

function sanitizeColor(color, fallback = '#30d158') {
  if (typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  return fallback;
}

function splitLeadingEmoji(label) {
  const raw = String(label || '').trim();
  if (!raw) return { icon: '📦', name: 'Other' };
  const match = raw.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s+(.+)$/u);
  if (match) {
    return { icon: match[1].slice(0, 8), name: match[2].trim() };
  }
  return { icon: null, name: raw };
}

function detectFormat(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup file: expected a JSON object.');
  }

  // Standard Yoriko Backup v1
  if (parsed.app === BACKUP_APP_ID && parsed.data && typeof parsed.data === 'object') {
    const version = Number(parsed.schema_version || 1);
    if (version > BACKUP_SCHEMA_VERSION) {
      throw new Error(`Backup schema v${version} is newer than this app supports (v${BACKUP_SCHEMA_VERSION}). Please update Yoriko.`);
    }
    return 'yoriko_v1';
  }

  // Raw Yoriko object (without wrapper envelope)
  if (
    Array.isArray(parsed.wallets) &&
    parsed.wallets.some((w) => isValidUuid(w?.id)) &&
    !Array.isArray(parsed.wallet_accounts) &&
    !Array.isArray(parsed.friend_debts)
  ) {
    return 'yoriko_raw';
  }

  // Legacy Moneta / Neon export (supports camelCase API JSON or snake_case SQL dump JSON)
  if (
    Array.isArray(parsed.accounts) ||
    Array.isArray(parsed.wallet_accounts) ||
    Array.isArray(parsed.friend_debts) ||
    (Array.isArray(parsed.transactions) &&
      parsed.transactions.some((t) => t && (t.accountId != null || t.account_id != null || typeof t.category === 'string')))
  ) {
    return 'moneta_legacy';
  }

  // Empty or minimal Yoriko-style object
  if (
    Array.isArray(parsed.wallets) ||
    Array.isArray(parsed.categories) ||
    Array.isArray(parsed.transactions) ||
    Array.isArray(parsed.debts)
  ) {
    return 'yoriko_raw';
  }

  throw new Error('Unrecognized JSON format. Select a Yoriko backup (.json) or a Moneta (Neon) JSON export.');
}

/**
 * Build a versioned, lossless JSON backup for the currently signed-in user.
 */
export async function buildYorikoBackup(userId) {
  if (!userId) throw new Error('Sign in before exporting a backup.');
  const local = await loadActiveLocalState(userId);

  let reminderSettings = null;
  try {
    const raw = localStorage.getItem('yoriko_reminder_settings');
    if (raw) reminderSettings = JSON.parse(raw);
  } catch {
    reminderSettings = null;
  }

  return {
    app: BACKUP_APP_ID,
    schema_version: BACKUP_SCHEMA_VERSION,
    exported_at: new Date().toISOString(),
    preferences: reminderSettings ? { reminder_settings: reminderSettings } : undefined,
    data: {
      profile: local.profile
        ? {
            display_name: local.profile.display_name ?? local.profile.full_name ?? null,
            currency: local.profile.currency || 'INR',
            theme_accent: local.profile.theme_accent || null
          }
        : null,
      wallets: local.wallets.map((w) => ({
        id: w.id,
        name: w.name,
        type: normalizeWalletType(w.type),
        initial_balance: Number(w.initial_balance ?? 0),
        currency: w.currency || 'INR',
        color: w.color || '#34d399',
        icon: w.icon || normalizeWalletType(w.type),
        is_archived: Boolean(w.is_archived),
        sort_order: Number(w.sort_order ?? 0),
        created_at: w.created_at || new Date().toISOString(),
        updated_at: w.updated_at || new Date().toISOString()
      })),
      categories: local.categories.map((c) => ({
        id: c.id,
        name: c.name,
        type: String(c.type || 'expense').toLowerCase() === 'income' ? 'income' : 'expense',
        icon: c.icon || null,
        color: c.color || '#30d158',
        created_at: c.created_at || new Date().toISOString(),
        updated_at: c.updated_at || new Date().toISOString()
      })),
      transactions: local.transactions.map((t) => ({
        id: t.id,
        wallet_id: t.wallet_id,
        to_wallet_id: t.to_wallet_id || null,
        category_id: t.category_id || null,
        type: String(t.type || 'expense').toLowerCase(),
        amount: Number(t.amount || 0),
        description: t.description ?? t.note ?? null,
        occurred_at: t.occurred_at || t.created_at || new Date().toISOString(),
        created_at: t.created_at || new Date().toISOString(),
        updated_at: t.updated_at || new Date().toISOString()
      })),
      debts: local.debts.map((d) => {
        const dir = String(d.direction || 'lent').toLowerCase();
        return {
          id: d.id,
          person_name: d.person_name,
          direction: dir === 'borrowed' || dir === 'i_owe' ? 'borrowed' : 'lent',
          amount: Number(d.amount || 0),
          due_date: toDateOnly(d.due_date),
          note: d.note || null,
          is_settled: Boolean(d.is_settled),
          created_at: d.created_at || new Date().toISOString(),
          updated_at: d.updated_at || new Date().toISOString()
        };
      })
    }
  };
}

/**
 * Trigger a cross-platform download (web) or native share sheet (Capacitor Android).
 */
export async function downloadBackupFile(backupObject) {
  const datePart = new Date().toISOString().slice(0, 10);
  const fileName = `yoriko-backup-${datePart}.json`;
  const jsonString = JSON.stringify(backupObject, null, 2);

  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const Filesystem = window.Capacitor?.Plugins?.Filesystem;
  const Share = window.Capacitor?.Plugins?.Share;

  if (isNative && Filesystem && Share) {
    const base64 = btoa(unescape(encodeURIComponent(jsonString)));
    const writeRes = await Filesystem.writeFile({
      path: fileName,
      data: base64,
      directory: 'CACHE'
    });
    await Share.share({
      title: fileName,
      text: 'Yoriko Backup File',
      url: writeRes.uri,
      dialogTitle: 'Save or Share Yoriko Backup'
    });
    return fileName;
  }

  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return fileName;
}

/**
 * Parse and normalize either a Yoriko v1 JSON backup or a legacy Moneta (Neon) JSON export.
 * Re-stamps user_id to the currently signed-in Supabase user and validates all records
 * before anything touches IndexedDB.
 */
export async function parseAndNormalizeBackup(rawInput, userId, existingState = {}) {
  if (!userId) throw new Error('Sign in before importing a backup.');

  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    const cleaned = rawInput.replace(/^\uFEFF/, '').trim();
    if (!cleaned) throw new Error('The selected file is empty.');
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error('Could not parse JSON. Make sure you selected a valid .json backup file.');
    }
  }

  // Unwrap Neon / pgAdmin SQL Editor JSON download wrappers:
  // e.g. [{ "moneta_export": "{...}" }] or { "moneta_export": {...} }
  for (let depth = 0; depth < 3; depth++) {
    if (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed.replace(/^\uFEFF/, '').trim());
        continue;
      } catch {
        break;
      }
    }
    if (Array.isArray(parsed) && parsed.length === 1 && parsed[0] && typeof parsed[0] === 'object') {
      parsed = parsed[0];
      continue;
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'moneta_export' in parsed) {
      parsed = parsed.moneta_export;
      continue;
    }
    break;
  }

  const format = detectFormat(parsed);
  const existingWallets = Array.isArray(existingState.wallets) ? existingState.wallets : [];
  const existingCategories = Array.isArray(existingState.categories) ? existingState.categories : [];
  const now = new Date().toISOString();

  if (format === 'yoriko_v1' || format === 'yoriko_raw') {
    const payload = format === 'yoriko_v1' ? parsed.data : parsed;
    const rawWallets = Array.isArray(payload.wallets) ? payload.wallets : [];
    const rawCategories = Array.isArray(payload.categories) ? payload.categories : [];
    const rawTransactions = Array.isArray(payload.transactions) ? payload.transactions : [];
    const rawDebts = Array.isArray(payload.debts) ? payload.debts : [];

    const walletIdMap = new Map();
    const wallets = [];
    for (let i = 0; i < rawWallets.length; i++) {
      const w = rawWallets[i];
      if (!w || typeof w !== 'object') continue;
      const oldId = w.id != null ? String(w.id) : `idx:${i}`;
      const id = isValidUuid(w.id)
        ? w.id.toLowerCase()
        : await deterministicUuid(`yoriko:${userId}:wallet:${oldId}`);
      walletIdMap.set(oldId, id);
      walletIdMap.set(id, id);

      const type = normalizeWalletType(w.type);
      wallets.push({
        id,
        user_id: userId,
        name: String(w.name || 'Wallet').trim().slice(0, 80),
        type,
        initial_balance: Number.isFinite(Number(w.initial_balance)) ? Number(w.initial_balance) : 0,
        currency: String(w.currency || 'INR').trim().toUpperCase().slice(0, 8) || 'INR',
        color: sanitizeColor(w.color, DEFAULT_COLORS[i % DEFAULT_COLORS.length]),
        icon: w.icon ? String(w.icon).slice(0, 16) : type,
        is_archived: Boolean(w.is_archived),
        sort_order: Number.isFinite(Number(w.sort_order)) ? Math.trunc(Number(w.sort_order)) : i,
        created_at: toIsoTimestamp(w.created_at, now),
        updated_at: now,
        deleted_at: null
      });
    }

    const categoryIdMap = new Map();
    const categories = [];
    for (let i = 0; i < rawCategories.length; i++) {
      const c = rawCategories[i];
      if (!c || typeof c !== 'object') continue;
      const type = String(c.type || 'expense').toLowerCase() === 'income' ? 'income' : 'expense';
      const oldId = c.id != null ? String(c.id) : `idx:${i}:${c.name}`;
      const id = isValidUuid(c.id)
        ? c.id.toLowerCase()
        : await deterministicUuid(`yoriko:${userId}:category:${type}:${oldId}`);
      categoryIdMap.set(oldId, id);
      categoryIdMap.set(id, id);

      categories.push({
        id,
        user_id: userId,
        name: String(c.name || 'Other').trim().slice(0, 60),
        type,
        icon: c.icon ? String(c.icon).slice(0, 16) : null,
        color: sanitizeColor(c.color, DEFAULT_COLORS[i % DEFAULT_COLORS.length]),
        created_at: toIsoTimestamp(c.created_at, now),
        updated_at: now,
        deleted_at: null
      });
    }

    const knownWalletIds = new Set(wallets.map((w) => w.id));
    const existingWalletIds = new Set(existingWallets.map((w) => String(w.id).toLowerCase()));
    const knownCategoryIds = new Set(categories.map((c) => c.id));
    const existingCategoryIds = new Set(existingCategories.map((c) => String(c.id).toLowerCase()));

    const transactions = [];
    let skippedTransactions = 0;

    for (let i = 0; i < rawTransactions.length; i++) {
      const t = rawTransactions[i];
      if (!t || typeof t !== 'object') {
        skippedTransactions += 1;
        continue;
      }
      const amount = Number(t.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        skippedTransactions += 1;
        continue;
      }

      const rawType = String(t.type || 'expense').toLowerCase();
      const type = rawType === 'income' || rawType === 'transfer' ? rawType : 'expense';
      const rawWalletId = t.wallet_id != null ? String(t.wallet_id) : '';
      const walletId = walletIdMap.get(rawWalletId) || (existingWalletIds.has(rawWalletId.toLowerCase()) ? rawWalletId.toLowerCase() : null);

      if (!walletId || (!knownWalletIds.has(walletId) && !existingWalletIds.has(walletId))) {
        skippedTransactions += 1;
        continue;
      }

      let toWalletId = null;
      if (type === 'transfer') {
        const rawTo = t.to_wallet_id != null ? String(t.to_wallet_id) : '';
        toWalletId = walletIdMap.get(rawTo) || (existingWalletIds.has(rawTo.toLowerCase()) ? rawTo.toLowerCase() : null);
        if (!toWalletId || toWalletId === walletId) {
          skippedTransactions += 1;
          continue;
        }
      }

      let categoryId = null;
      if (type !== 'transfer' && t.category_id != null) {
        const rawCat = String(t.category_id);
        const mapped = categoryIdMap.get(rawCat) || (existingCategoryIds.has(rawCat.toLowerCase()) ? rawCat.toLowerCase() : null);
        if (mapped && (knownCategoryIds.has(mapped) || existingCategoryIds.has(mapped))) {
          categoryId = mapped;
        }
      }

      const id = isValidUuid(t.id)
        ? t.id.toLowerCase()
        : await deterministicUuid(`yoriko:${userId}:tx:${t.id ?? i}:${walletId}:${amount}:${t.occurred_at || ''}`);

      const desc = t.description ?? t.note ?? null;
      transactions.push({
        id,
        user_id: userId,
        wallet_id: walletId,
        to_wallet_id: toWalletId,
        category_id: categoryId,
        type,
        amount,
        description: desc != null ? String(desc).trim() || null : null,
        occurred_at: toIsoTimestamp(t.occurred_at || t.date || t.created_at, now),
        created_at: toIsoTimestamp(t.created_at, now),
        updated_at: now,
        deleted_at: null
      });
    }

    const debts = [];
    for (let i = 0; i < rawDebts.length; i++) {
      const d = rawDebts[i];
      if (!d || typeof d !== 'object') continue;
      const amount = Number(d.amount);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const personName = String(d.person_name || '').trim();
      if (!personName) continue;

      const id = isValidUuid(d.id)
        ? d.id.toLowerCase()
        : await deterministicUuid(`yoriko:${userId}:debt:${d.id ?? i}:${personName}:${amount}`);

      const rawDir = String(d.direction || d.type || 'lent').toLowerCase();
      debts.push({
        id,
        user_id: userId,
        person_name: personName.slice(0, 100),
        direction: rawDir === 'borrowed' || rawDir === 'i_owe' ? 'borrowed' : 'lent',
        amount,
        due_date: toDateOnly(d.due_date),
        note: d.note != null ? String(d.note).trim() || null : null,
        is_settled: Boolean(d.is_settled),
        created_at: toIsoTimestamp(d.created_at, now),
        updated_at: now,
        deleted_at: null
      });
    }

    const profile = payload.profile && typeof payload.profile === 'object'
      ? {
          display_name: payload.profile.display_name ?? payload.profile.full_name ?? null,
          currency: payload.profile.currency || 'INR',
          theme_accent: payload.profile.theme_accent || null
        }
      : null;

    return {
      format: 'yoriko_v1',
      formatLabel: 'Yoriko Backup',
      exportedAt: parsed.exported_at || null,
      profile,
      wallets,
      categories,
      transactions,
      debts,
      skippedTransactions
    };
  }

  // Legacy Moneta / Neon JSON Converter
  const rawAccounts = parsed.wallet_accounts || parsed.accounts || parsed.wallets || [];
  const rawTransactions = Array.isArray(parsed.transactions) ? parsed.transactions : [];
  const rawDebts = parsed.friend_debts || parsed.debts || [];
  const rawUser = parsed.user || parsed.profile || null;

  const walletIdMap = new Map();
  const wallets = [];
  for (let i = 0; i < rawAccounts.length; i++) {
    const a = rawAccounts[i];
    if (!a || typeof a !== 'object') continue;
    const legacyId = a.id != null ? String(a.id) : `name:${String(a.name || i).toLowerCase()}`;
    const uuid = isValidUuid(a.id)
      ? a.id.toLowerCase()
      : await deterministicUuid(`moneta:${userId}:wallet:${legacyId}`);

    walletIdMap.set(legacyId, uuid);
    if (a.name) walletIdMap.set(`name:${String(a.name).trim().toLowerCase()}`, uuid);

    const type = normalizeWalletType(a.type);
    wallets.push({
      id: uuid,
      user_id: userId,
      name: String(a.name || 'Wallet').trim().slice(0, 80),
      type,
      initial_balance: Number.isFinite(Number(a.initialBalance ?? a.initial_balance))
        ? Number(a.initialBalance ?? a.initial_balance)
        : 0,
      currency: String(a.currency || 'INR').trim().toUpperCase().slice(0, 8) || 'INR',
      color: sanitizeColor(a.color, DEFAULT_COLORS[i % DEFAULT_COLORS.length]),
      icon: a.icon && String(a.icon).length <= 16 ? String(a.icon) : type,
      is_archived: false,
      sort_order: Number.isFinite(Number(a.sort_order ?? a.sortOrder))
        ? Math.trunc(Number(a.sort_order ?? a.sortOrder))
        : i,
      created_at: toIsoTimestamp(a.createdAt || a.created_at, now),
      updated_at: now,
      deleted_at: null
    });
  }

  // Build deduplicated categories from free-text Moneta transaction categories
  const categoryByKey = new Map();
  const categories = [];
  let colorIdx = 0;

  async function ensureLegacyCategory(rawLabel, txType) {
    if (txType === 'transfer') return null;
    const catType = txType === 'income' ? 'income' : 'expense';
    const { icon, name } = splitLeadingEmoji(rawLabel || 'Other');
    const cleanName = name.slice(0, 60) || 'Other';
    const key = `${catType}:${cleanName.toLowerCase()}`;
    if (categoryByKey.has(key)) return categoryByKey.get(key);

    const id = await deterministicUuid(`moneta:${userId}:category:${key}`);
    const cat = {
      id,
      user_id: userId,
      name: cleanName,
      type: catType,
      icon,
      color: DEFAULT_COLORS[colorIdx++ % DEFAULT_COLORS.length],
      created_at: now,
      updated_at: now,
      deleted_at: null
    };
    categoryByKey.set(key, id);
    categories.push(cat);
    return id;
  }

  const transactions = [];
  let skippedTransactions = 0;

  for (let i = 0; i < rawTransactions.length; i++) {
    const t = rawTransactions[i];
    if (!t || typeof t !== 'object') {
      skippedTransactions += 1;
      continue;
    }
    const amount = Number(t.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      skippedTransactions += 1;
      continue;
    }
    const rawType = String(t.type || 'EXPENSE').toLowerCase();
    const type = rawType === 'income' || rawType === 'transfer' ? rawType : 'expense';

    const srcKey = t.accountId ?? t.account_id ?? t.wallet_id;
    const walletId =
      (srcKey != null && walletIdMap.get(String(srcKey))) ||
      (t.accountName && walletIdMap.get(`name:${String(t.accountName).trim().toLowerCase()}`)) ||
      null;

    if (!walletId) {
      skippedTransactions += 1;
      continue;
    }

    let toWalletId = null;
    if (type === 'transfer') {
      const dstKey = t.toAccountId ?? t.to_account_id ?? t.to_wallet_id;
      toWalletId =
        (dstKey != null && walletIdMap.get(String(dstKey))) ||
        (t.toAccountName && walletIdMap.get(`name:${String(t.toAccountName).trim().toLowerCase()}`)) ||
        null;
      if (!toWalletId || toWalletId === walletId) {
        skippedTransactions += 1;
        continue;
      }
    }

    const categoryId = await ensureLegacyCategory(t.category || 'Other', type);
    const clientTxnId = t.clientTxnId || t.client_txn_id;
    const id = isValidUuid(clientTxnId)
      ? clientTxnId.toLowerCase()
      : await deterministicUuid(`moneta:${userId}:tx:${t.id ?? i}:${srcKey}:${amount}:${t.date || t.occurred_at || ''}`);

    transactions.push({
      id,
      user_id: userId,
      wallet_id: walletId,
      to_wallet_id: toWalletId,
      category_id: categoryId,
      type,
      amount,
      description: t.description != null ? String(t.description).trim() || null : null,
      occurred_at: toIsoTimestamp(t.date || t.occurred_at || t.createdAt || t.created_at, now),
      created_at: toIsoTimestamp(t.createdAt || t.created_at, now),
      updated_at: now,
      deleted_at: null
    });
  }

  const debts = [];
  for (let i = 0; i < rawDebts.length; i++) {
    const d = rawDebts[i];
    if (!d || typeof d !== 'object') continue;
    const amount = Number(d.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const personName = String(d.personName || d.person_name || '').trim();
    if (!personName) continue;

    const rawDir = String(d.type || d.direction || 'LENT').toUpperCase();
    const direction = rawDir === 'BORROWED' || rawDir === 'I_OWE' ? 'borrowed' : 'lent';
    const id = await deterministicUuid(`moneta:${userId}:debt:${d.id ?? i}:${personName}:${amount}:${d.createdAt || d.created_at || ''}`);

    debts.push({
      id,
      user_id: userId,
      person_name: personName.slice(0, 100),
      direction,
      amount,
      due_date: toDateOnly(d.dueDate || d.due_date),
      note: d.note != null ? String(d.note).trim() || null : null,
      is_settled: Boolean(d.settled ?? d.is_settled),
      created_at: toIsoTimestamp(d.createdAt || d.created_at, now),
      updated_at: now,
      deleted_at: null
    });
  }

  const profile = rawUser && typeof rawUser === 'object'
    ? {
        display_name: rawUser.display_name || rawUser.fullName || rawUser.full_name || null,
        currency: rawUser.currency || 'INR',
        theme_accent: rawUser.theme_accent || rawUser.accentColor || rawUser.accent_color || null
      }
    : null;

  return {
    format: 'moneta_legacy',
    formatLabel: 'Legacy Moneta (Neon) Export',
    exportedAt: null,
    profile,
    wallets,
    categories,
    transactions,
    debts,
    skippedTransactions
  };
}

/**
 * Commit a normalized backup into Dexie + sync_queue in FK-safe order,
 * then trigger a single syncAll() pass when online.
 */
export async function applyBackupImport(normalized, userId, mode = 'merge') {
  if (!userId) throw new Error('Sign in before importing.');
  const isReplace = mode === 'replace';
  const current = await loadActiveLocalState(userId);

  if (isReplace) {
    // Soft-delete existing rows in reverse FK order so deletions sync to Supabase too
    for (const d of current.debts) {
      await softDeleteAndQueue('debts', d.id, userId, { skipAutoSync: true });
    }
    for (const t of current.transactions) {
      await softDeleteAndQueue('transactions', t.id, userId, { skipAutoSync: true });
    }
    for (const c of current.categories) {
      await softDeleteAndQueue('categories', c.id, userId, { skipAutoSync: true });
    }
    for (const w of current.wallets) {
      await softDeleteAndQueue('wallets', w.id, userId, { skipAutoSync: true });
    }
  }

  // In merge mode, reuse existing active category IDs when (name, type) match
  const catRemap = new Map();
  const existingCatMap = new Map();
  if (!isReplace) {
    for (const c of current.categories) {
      existingCatMap.set(`${String(c.type || 'expense').toLowerCase()}:${String(c.name || '').trim().toLowerCase()}`, c.id);
    }
  }

  // 1. Wallets
  for (const w of normalized.wallets) {
    await saveLocalAndQueue('wallets', { ...w, user_id: userId }, { skipAutoSync: true });
  }

  // 2. Categories
  let importedCategories = 0;
  for (const c of normalized.categories) {
    const key = `${c.type}:${c.name.trim().toLowerCase()}`;
    const existingId = !isReplace ? existingCatMap.get(key) : null;
    if (existingId && existingId !== c.id) {
      catRemap.set(c.id, existingId);
      continue;
    }
    await saveLocalAndQueue('categories', { ...c, user_id: userId }, { skipAutoSync: true });
    importedCategories += 1;
  }

  // 3. Transactions
  for (const t of normalized.transactions) {
    const mappedCatId = t.category_id && catRemap.has(t.category_id)
      ? catRemap.get(t.category_id)
      : t.category_id;
    await saveLocalAndQueue(
      'transactions',
      { ...t, user_id: userId, category_id: mappedCatId || null },
      { skipAutoSync: true }
    );
  }

  // 4. Debts
  for (const d of normalized.debts) {
    await saveLocalAndQueue('debts', { ...d, user_id: userId }, { skipAutoSync: true });
  }

  // 5. Profile (only update display_name/theme_accent if provided in backup)
  if (normalized.profile?.display_name) {
    await saveLocalAndQueue(
      'profiles',
      {
        ...(current.profile || {}),
        id: userId,
        display_name: normalized.profile.display_name,
        currency: normalized.profile.currency || current.profile?.currency || 'INR',
        theme_accent: normalized.profile.theme_accent || current.profile?.theme_accent || null
      },
      { skipAutoSync: true }
    );
  }

  let syncResult = null;
  if (navigator.onLine) {
    syncResult = await syncAll(userId);
  }

  return {
    wallets: normalized.wallets.length,
    categories: importedCategories,
    transactions: normalized.transactions.length,
    debts: normalized.debts.length,
    skippedTransactions: normalized.skippedTransactions || 0,
    mode,
    syncResult
  };
}

/**
 * Ready-to-run Neon SQL query that exports a single user's Moneta data
 * as one JSON object ready to drop straight into Yoriko's importer.
 */
export const NEON_EXPORT_SQL = `SELECT json_build_object(
  'user', (
    SELECT json_build_object(
      'fullName', u.full_name,
      'email', u.email,
      'accentColor', u.accent_color
    ) FROM users u WHERE u.email = 'USER_EMAIL_HERE'
  ),
  'accounts', COALESCE((
    SELECT json_agg(row_to_json(a))
    FROM wallet_accounts a
    JOIN users u ON u.id = a.user_id
    WHERE u.email = 'USER_EMAIL_HERE'
  ), '[]'::json),
  'transactions', COALESCE((
    SELECT json_agg(row_to_json(t))
    FROM transactions t
    JOIN users u ON u.id = t.user_id
    WHERE u.email = 'USER_EMAIL_HERE'
  ), '[]'::json),
  'friend_debts', COALESCE((
    SELECT json_agg(row_to_json(d))
    FROM friend_debts d
    JOIN users u ON u.id = d.user_id
    WHERE u.email = 'USER_EMAIL_HERE'
  ), '[]'::json)
) AS moneta_export;`;
