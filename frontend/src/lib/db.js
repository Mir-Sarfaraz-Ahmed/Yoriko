import Dexie from 'dexie';

export const db = new Dexie('yoriko_db');

db.version(1).stores({
  profiles: 'id, updated_at',
  wallets: 'id, user_id, type, is_archived, updated_at, deleted_at',
  categories: 'id, user_id, type, updated_at, deleted_at',
  transactions: 'id, user_id, wallet_id, to_wallet_id, category_id, type, occurred_at, updated_at, deleted_at',
  debts: 'id, user_id, direction, is_settled, due_date, updated_at, deleted_at',
  sync_queue: '++local_seq, id, table_name, op, created_at, attempts',
  sync_meta: 'key'
});

db.version(2).stores({
  profiles: 'id, updated_at',
  wallets: 'id, user_id, type, is_archived, sort_order, updated_at, deleted_at',
  categories: 'id, user_id, type, updated_at, deleted_at',
  transactions: 'id, user_id, wallet_id, to_wallet_id, category_id, type, occurred_at, updated_at, deleted_at',
  debts: 'id, user_id, direction, is_settled, due_date, updated_at, deleted_at',
  sync_queue: '++local_seq, id, table_name, op, created_at, attempts',
  sync_meta: 'key'
});

export const SYNC_TABLES = ['profiles', 'wallets', 'categories', 'transactions', 'debts'];

export async function clearLocalDatabase() {
  await db.transaction(
    'rw',
    [db.profiles, db.wallets, db.categories, db.transactions, db.debts, db.sync_queue, db.sync_meta],
    async () => {
      await Promise.all([
        db.profiles.clear(),
        db.wallets.clear(),
        db.categories.clear(),
        db.transactions.clear(),
        db.debts.clear(),
        db.sync_queue.clear(),
        db.sync_meta.clear()
      ]);
    }
  );
}
