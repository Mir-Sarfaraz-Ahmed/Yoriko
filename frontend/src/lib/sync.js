import { db, SYNC_TABLES, clearLocalDatabase } from './db.js';
import { supabase, isSupabaseConfigured } from './supabase.js';

export const DEFAULT_EXPENSE_CATEGORIES = [
  { name: 'Food & Dining', icon: '🍔', color: '#30d158' },
  { name: 'Groceries', icon: '🛒', color: '#34d399' },
  { name: 'Transport', icon: '🚇', color: '#0a84ff' },
  { name: 'Shopping', icon: '🛍️', color: '#bf5af2' },
  { name: 'Bills & Utilities', icon: '💡', color: '#ff9f0a' },
  { name: 'Entertainment', icon: '🎬', color: '#f472b6' },
  { name: 'Health', icon: '💊', color: '#fb7185' },
  { name: 'Education', icon: '📚', color: '#32ade6' },
  { name: 'Travel', icon: '✈️', color: '#ffd60a' },
  { name: 'Other', icon: '📦', color: '#64748b' }
];

export const DEFAULT_INCOME_CATEGORIES = [
  { name: 'Salary', icon: '💰', color: '#30d158' },
  { name: 'Freelance', icon: '💼', color: '#0a84ff' },
  { name: 'Investment', icon: '📈', color: '#14b8a6' },
  { name: 'Gift', icon: '🎁', color: '#f472b6' },
  { name: 'Refund', icon: '↩️', color: '#fbbf24' },
  { name: 'Other', icon: '🪙', color: '#64748b' }
];

const VALID_WALLET_TYPES = new Set(['cash', 'bank', 'upi', 'card']);

let isSyncing = false;
let pendingResync = false;
let remoteSupportsWalletSortOrder = true;
let syncState = {
  status: navigator.onLine ? 'synced' : 'offline',
  pendingCount: 0,
  lastError: null,
  lastSyncedAt: null
};

const listeners = new Set();

function emitSyncState(patch = {}) {
  syncState = { ...syncState, ...patch };
  for (const fn of listeners) {
    try {
      fn({ ...syncState });
    } catch {
      // Listener errors should never break sync
    }
  }
}

export function onSyncStatusChange(listener) {
  listeners.add(listener);
  listener({ ...syncState });
  return () => listeners.delete(listener);
}

export function getSyncState() {
  return { ...syncState };
}

export async function refreshPendingCount() {
  try {
    const count = await db.sync_queue.count();
    emitSyncState({ pendingCount: count });
    return count;
  } catch {
    return 0;
  }
}

export function newId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function nowIso() {
  return new Date().toISOString();
}

function normalizeWalletType(type) {
  const lower = String(type || 'cash').trim().toLowerCase();
  if (VALID_WALLET_TYPES.has(lower)) return lower;
  if (lower === 'wallet') return 'cash';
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

function normalizePayload(tableName, record) {
  const now = nowIso();
  const baseId = record.id || newId();
  const createdAt = record.created_at || now;
  const updatedAt = record.updated_at || now;

  switch (tableName) {
    case 'profiles':
      return {
        id: baseId,
        display_name: record.display_name ?? record.full_name ?? null,
        currency: record.currency || 'INR',
        theme_accent: record.theme_accent || null,
        created_at: createdAt,
        updated_at: updatedAt
      };
    case 'wallets': {
      const normalizedType = normalizeWalletType(record.type);
      const sortOrderNum = Number(record.sort_order);
      return {
        id: baseId,
        user_id: record.user_id,
        name: String(record.name || 'Wallet').trim(),
        type: normalizedType || 'cash',
        initial_balance: Number(record.initial_balance ?? 0),
        currency: record.currency || 'INR',
        color: record.color || '#34d399',
        icon: record.icon || normalizedType || 'cash',
        is_archived: Boolean(record.is_archived),
        sort_order: Number.isFinite(sortOrderNum) ? Math.trunc(sortOrderNum) : 0,
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: record.deleted_at || null
      };
    }
    case 'categories':
      return {
        id: baseId,
        user_id: record.user_id,
        name: String(record.name || 'Other').trim(),
        type: String(record.type || 'expense').toLowerCase() === 'income' ? 'income' : 'expense',
        icon: record.icon || null,
        color: record.color || '#30d158',
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: record.deleted_at || null
      };
    case 'transactions': {
      const txType = String(record.type || 'expense').toLowerCase();
      const safeType = txType === 'income' || txType === 'transfer' ? txType : 'expense';
      const rawDesc = record.description ?? record.note ?? null;
      return {
        id: baseId,
        user_id: record.user_id,
        wallet_id: record.wallet_id,
        to_wallet_id: safeType === 'transfer' ? (record.to_wallet_id || null) : null,
        category_id: safeType === 'transfer' ? null : (record.category_id || null),
        type: safeType,
        amount: Number(record.amount || 0),
        description: rawDesc != null ? String(rawDesc).trim() || null : null,
        occurred_at: record.occurred_at || now,
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: record.deleted_at || null
      };
    }
    case 'debts': {
      const dir = String(record.direction || 'lent').toLowerCase();
      const normalizedDir = dir === 'borrowed' || dir === 'i_owe' ? 'borrowed' : 'lent';
      return {
        id: baseId,
        user_id: record.user_id,
        person_name: String(record.person_name || 'Friend').trim(),
        direction: normalizedDir,
        amount: Number(record.amount || 0),
        note: record.note != null ? String(record.note).trim() || null : null,
        due_date: toDateOnly(record.due_date),
        is_settled: Boolean(record.is_settled),
        created_at: createdAt,
        updated_at: updatedAt,
        deleted_at: record.deleted_at || null
      };
    }
    default:
      throw new Error(`Unknown sync table: ${tableName}`);
  }
}

export async function saveLocalAndQueue(tableName, record, options = {}) {
  const { skipAutoSync = false } = options;
  const now = nowIso();
  const payload = normalizePayload(tableName, {
    ...record,
    id: record.id || newId(),
    created_at: record.created_at || now,
    updated_at: now
  });

  await db.transaction('rw', db.table(tableName), db.sync_queue, async () => {
    await db.table(tableName).put(payload);

    // Coalesce with any existing queued write for the same table + row id
    const existing = await db.sync_queue
      .where('id')
      .equals(payload.id)
      .filter((job) => job.table_name === tableName)
      .first();

    if (existing) {
      await db.sync_queue.update(existing.local_seq, {
        payload,
        op: 'upsert',
        attempts: 0,
        last_error: null
      });
    } else {
      await db.sync_queue.add({
        id: payload.id,
        table_name: tableName,
        op: 'upsert',
        payload,
        created_at: now,
        attempts: 0,
        last_error: null
      });
    }
  });

  const pendingCount = await refreshPendingCount();
  if (!navigator.onLine) {
    emitSyncState({ status: 'offline', pendingCount });
  } else if (!skipAutoSync) {
    void syncAll(record.user_id || (tableName === 'profiles' ? payload.id : null));
  }

  return payload;
}

export async function persistWalletOrderDexie(orderedWallets, userId = null) {
  const now = nowIso();
  const updatedRecords = [];

  await db.transaction('rw', db.wallets, db.sync_queue, async () => {
    for (let idx = 0; idx < orderedWallets.length; idx += 1) {
      const w = orderedWallets[idx];
      if (!w?.id) continue;
      const existing = await db.wallets.get(w.id);
      const base = existing || w;
      const payload = normalizePayload('wallets', {
        ...base,
        user_id: base.user_id || userId,
        sort_order: idx,
        updated_at: now
      });

      await db.wallets.put(payload);
      updatedRecords.push(payload);

      const queued = await db.sync_queue
        .where('id')
        .equals(payload.id)
        .filter((job) => job.table_name === 'wallets')
        .first();

      if (queued) {
        await db.sync_queue.update(queued.local_seq, {
          payload,
          op: 'upsert',
          attempts: 0,
          last_error: null
        });
      } else {
        await db.sync_queue.add({
          id: payload.id,
          table_name: 'wallets',
          op: 'upsert',
          payload,
          created_at: now,
          attempts: 0,
          last_error: null
        });
      }
    }
  });

  const pendingCount = await refreshPendingCount();
  if (!navigator.onLine) {
    emitSyncState({ status: 'offline', pendingCount });
  } else {
    void syncAll(userId);
  }

  return updatedRecords;
}

export async function softDeleteAndQueue(tableName, id, userId = null, options = {}) {
  const existing = await db.table(tableName).get(id);
  if (!existing) return null;
  const now = nowIso();
  const tombstone = {
    ...existing,
    user_id: existing.user_id || userId,
    deleted_at: now,
    updated_at: now
  };
  return saveLocalAndQueue(tableName, tombstone, options);
}

function isNetworkFailure(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    !navigator.onLine ||
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('load failed') ||
    msg.includes('fetch error')
  );
}

export async function pushQueue() {
  if (!isSupabaseConfigured || !supabase) {
    return { pushed: 0, failed: 0, networkError: false };
  }

  const jobs = await db.sync_queue.orderBy('local_seq').toArray();
  if (jobs.length === 0) {
    return { pushed: 0, failed: 0, networkError: false };
  }

  let pushed = 0;
  let failed = 0;
  let networkError = false;
  let lastError = null;
  const failedWalletIds = new Set();

  for (const job of jobs) {
    const payload = normalizePayload(job.table_name, job.payload || {});
    if (job.table_name === 'wallets') {
      payload.type = normalizeWalletType(payload.type);
      if (job.payload?.type !== payload.type && payload.id) {
        await db.wallets.update(payload.id, { type: payload.type });
      }
    }

    // Preserve FK dependency: skip transaction push if its wallet failed in this pass
    if (
      job.table_name === 'transactions' &&
      (failedWalletIds.has(payload.wallet_id) ||
        (payload.to_wallet_id && failedWalletIds.has(payload.to_wallet_id)))
    ) {
      continue;
    }

    try {
      let upsertPayload = payload;
      if (job.table_name === 'wallets' && !remoteSupportsWalletSortOrder) {
        const { sort_order, ...rest } = payload;
        upsertPayload = rest;
      }

      let { error } = await supabase
        .from(job.table_name)
        .upsert(upsertPayload, { onConflict: 'id' });

      if (error && job.table_name === 'wallets' && 'sort_order' in upsertPayload) {
        const code = String(error.code || '');
        const msg = String(error.message || '').toLowerCase();
        if (code === '42703' || code === 'PGRST204' || msg.includes('sort_order')) {
          remoteSupportsWalletSortOrder = false;
          const { sort_order, ...rest } = upsertPayload;
          ({ error } = await supabase
            .from(job.table_name)
            .upsert(rest, { onConflict: 'id' }));
        }
      }

      if (error) throw error;

      await db.sync_queue.delete(job.local_seq);
      pushed += 1;
    } catch (err) {
      failed += 1;
      lastError = err?.message || 'Sync write failed';
      if (job.table_name === 'wallets' && payload.id) {
        failedWalletIds.add(payload.id);
      }

      await db.sync_queue.update(job.local_seq, {
        attempts: (job.attempts || 0) + 1,
        last_error: lastError
      });

      if (isNetworkFailure(err)) {
        networkError = true;
        break;
      }
    }
  }

  await refreshPendingCount();
  return { pushed, failed, networkError, lastError };
}

function getSyncMetaKey(userId, tableName) {
  return `${userId}:${tableName}:last_synced_at`;
}

export async function pullDeltas(userId) {
  if (!isSupabaseConfigured || !supabase || !userId) {
    return { pulled: 0, networkError: false, lastError: null };
  }

  // Protect rows that still have pending local writes from being overwritten by older server data
  const pendingJobs = await db.sync_queue.toArray();
  const pendingByTable = new Map();
  for (const job of pendingJobs) {
    if (!pendingByTable.has(job.table_name)) {
      pendingByTable.set(job.table_name, new Set());
    }
    pendingByTable.get(job.table_name).add(job.id);
  }

  let totalPulled = 0;
  let lastError = null;
  let networkError = false;

  for (const tableName of SYNC_TABLES) {
    const metaKey = getSyncMetaKey(userId, tableName);
    const meta = await db.sync_meta.get(metaKey);
    const lastSyncedAt = meta?.value || null;

    try {
      let query = supabase.from(tableName).select('*');
      if (tableName === 'profiles') {
        query = query.eq('id', userId);
      } else {
        query = query.eq('user_id', userId);
      }

      if (lastSyncedAt) {
        query = query.gt('updated_at', lastSyncedAt);
      }

      query = query.order('updated_at', { ascending: true });

      const { data, error } = await query;
      if (error) throw error;

      if (Array.isArray(data) && data.length > 0) {
        const pendingIds = pendingByTable.get(tableName) || new Set();
        const rowsToApply = data.filter((row) => !pendingIds.has(row.id));

        if (rowsToApply.length > 0) {
          if (tableName === 'wallets') {
            const existingRows = await db.wallets.bulkGet(rowsToApply.map((r) => r.id));
            for (let i = 0; i < rowsToApply.length; i += 1) {
              const incoming = rowsToApply[i];
              if (incoming.sort_order === undefined || incoming.sort_order === null) {
                const prev = existingRows[i];
                const fallbackOrder = prev && Number.isFinite(Number(prev.sort_order))
                  ? Number(prev.sort_order)
                  : 0;
                rowsToApply[i] = { ...incoming, sort_order: fallbackOrder };
              }
            }
          }
          await db.table(tableName).bulkPut(rowsToApply);
          totalPulled += rowsToApply.length;
        }

        // Advance cursor to the maximum server updated_at seen
        const maxUpdated = data.reduce(
          (max, row) => (row.updated_at && (!max || row.updated_at > max) ? row.updated_at : max),
          lastSyncedAt
        );
        if (maxUpdated) {
          await db.sync_meta.put({ key: metaKey, value: maxUpdated });
        }
      }
    } catch (err) {
      lastError = err?.message || `Failed to sync ${tableName}`;
      if (isNetworkFailure(err)) {
        networkError = true;
        break;
      }
    }
  }

  return { pulled: totalPulled, networkError, lastError };
}

export async function syncAll(userId, options = {}) {
  const { onComplete } = options;

  if (!isSupabaseConfigured || !supabase) {
    const count = await refreshPendingCount();
    emitSyncState({
      status: 'error',
      pendingCount: count,
      lastError: 'Supabase not configured'
    });
    return { ok: false, error: 'Supabase not configured' };
  }

  if (!navigator.onLine) {
    const count = await refreshPendingCount();
    emitSyncState({ status: 'offline', pendingCount: count });
    return { ok: false, offline: true };
  }

  let activeUserId = userId;
  if (!activeUserId) {
    const { data } = await supabase.auth.getSession();
    activeUserId = data?.session?.user?.id || null;
  }
  if (!activeUserId) {
    return { ok: false, error: 'Not signed in' };
  }

  if (isSyncing) {
    pendingResync = true;
    return { ok: true, queued: true };
  }

  isSyncing = true;
  emitSyncState({ status: 'syncing', lastError: null });

  try {
    const pushRes = await pushQueue();
    const pullRes = pushRes.networkError
      ? { pulled: 0, networkError: true, lastError: pushRes.lastError }
      : await pullDeltas(activeUserId);

    const pendingCount = await refreshPendingCount();
    const anyNetworkError = pushRes.networkError || pullRes.networkError;
    const anyError = pushRes.lastError || pullRes.lastError;

    if (anyNetworkError || !navigator.onLine) {
      emitSyncState({ status: 'offline', pendingCount, lastError: anyError });
      return { ok: false, offline: true, error: anyError };
    }

    if (anyError || pushRes.failed > 0) {
      emitSyncState({ status: 'error', pendingCount, lastError: anyError });
      return { ok: false, error: anyError };
    }

    const syncedAt = nowIso();
    emitSyncState({
      status: 'synced',
      pendingCount,
      lastError: null,
      lastSyncedAt: syncedAt
    });
    return { ok: true, pushed: pushRes.pushed, pulled: pullRes.pulled };
  } catch (err) {
    const pendingCount = await refreshPendingCount();
    const offline = isNetworkFailure(err);
    emitSyncState({
      status: offline ? 'offline' : 'error',
      pendingCount,
      lastError: err?.message || 'Sync failed'
    });
    return { ok: false, offline, error: err?.message || 'Sync failed' };
  } finally {
    isSyncing = false;
    if (typeof onComplete === 'function') {
      try {
        await onComplete();
      } catch {
        // Ignore UI refresh errors
      }
    }
    if (pendingResync) {
      pendingResync = false;
      void syncAll(activeUserId, options);
    }
  }
}

export function calculateWalletBalance(wallet, transactions) {
  if (!wallet) return 0;
  let balance = Number(wallet.initial_balance || 0);
  const walletId = String(wallet.id);

  for (const tx of transactions || []) {
    if (!tx || tx.deleted_at != null) continue;
    const amount = Number(tx.amount || 0);
    const type = String(tx.type || '').toLowerCase();
    const srcId = tx.wallet_id != null ? String(tx.wallet_id) : null;
    const dstId = tx.to_wallet_id != null ? String(tx.to_wallet_id) : null;

    if (type === 'income' && srcId === walletId) {
      balance += amount;
    } else if (type === 'expense' && srcId === walletId) {
      balance -= amount;
    } else if (type === 'transfer') {
      if (srcId === walletId) balance -= amount;
      if (dstId === walletId) balance += amount;
    }
  }

  return balance;
}

export async function loadActiveLocalState(userId) {
  const [profile, wallets, categories, transactions, debts, queueRows] = await Promise.all([
    userId ? db.profiles.get(userId) : null,
    db.wallets.toArray(),
    db.categories.toArray(),
    db.transactions.toArray(),
    db.debts.toArray(),
    db.sync_queue.toArray()
  ]);

  const active = (rows) =>
    rows.filter((r) => r && r.deleted_at == null && (!userId || r.user_id === userId));

  const pendingTxIds = new Set(
    queueRows.filter((j) => j.table_name === 'transactions').map((j) => j.id)
  );

  return {
    profile: profile || null,
    wallets: active(wallets).sort((a, b) => {
      const aOrder = Number(a.sort_order ?? 0);
      const bOrder = Number(b.sort_order ?? 0);
      if (aOrder !== bOrder) return aOrder - bOrder;
      const aCreated = a.created_at || '';
      const bCreated = b.created_at || '';
      if (aCreated !== bCreated) return aCreated.localeCompare(bCreated);
      return String(a.name || '').localeCompare(String(b.name || ''));
    }),
    categories: active(categories).sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    transactions: active(transactions).sort((a, b) => {
      const da = a.occurred_at || a.created_at || '';
      const db_ = b.occurred_at || b.created_at || '';
      return db_.localeCompare(da);
    }),
    debts: active(debts).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')),
    pendingTxIds,
    pendingCount: queueRows.length
  };
}

export async function ensureDefaultCategories(userId) {
  if (!userId) return;
  const existing = await db.categories
    .where('user_id')
    .equals(userId)
    .toArray();
  const hasAny = existing.some((c) => c && c.deleted_at == null);
  if (hasAny) return;

  for (const cat of DEFAULT_EXPENSE_CATEGORIES) {
    await saveLocalAndQueue(
      'categories',
      {
        id: newId(),
        user_id: userId,
        name: cat.name,
        type: 'expense',
        icon: cat.icon,
        color: cat.color
      },
      { skipAutoSync: true }
    );
  }
  for (const cat of DEFAULT_INCOME_CATEGORIES) {
    await saveLocalAndQueue(
      'categories',
      {
        id: newId(),
        user_id: userId,
        name: cat.name,
        type: 'income',
        icon: cat.icon,
        color: cat.color
      },
      { skipAutoSync: true }
    );
  }
}

export async function resetLocalCache() {
  await clearLocalDatabase();
  emitSyncState({
    status: navigator.onLine ? 'synced' : 'offline',
    pendingCount: 0,
    lastError: null,
    lastSyncedAt: null
  });
}
