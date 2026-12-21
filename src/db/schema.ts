import { sqliteTable, text, real, integer } from 'drizzle-orm/sqlite-core';

export type WalletType = 'CASH' | 'BANK' | 'EWALLET';
export type CategoryType = 'EXPENSE' | 'INCOME';
export type TransactionType = 'EXPENSE' | 'INCOME' | 'TRANSFER';
export type TransactionSource = 'APP' | 'TELEGRAM' | 'OCR' | 'EMAIL';
export type DebtBillType = 'DEBT' | 'RECEIVABLE' | 'BILL';
export type DebtBillStatus = 'UNPAID' | 'PAID';
export type SyncableTableName =
  | 'wallets'
  | 'categories'
  | 'transactions'
  | 'budgets'
  | 'saving_goals'
  | 'saving_goal_contributions'
  | 'debts_and_bills';

export const wallets = sqliteTable('wallets', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').$type<WalletType>().notNull(),
  balance: real('balance').notNull().default(0),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  is_synced: integer('is_synced').notNull().default(0),
});

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').$type<CategoryType>().notNull(),
  icon: text('icon').notNull().default('circle-dot'),
  is_default: integer('is_default').notNull().default(0),
  updated_at: text('updated_at').notNull(),
  is_synced: integer('is_synced').notNull().default(0),
});

export const transactions = sqliteTable('transactions', {
  id: text('id').primaryKey(),
  type: text('type').$type<TransactionType>().notNull(),
  amount: real('amount').notNull(),
  wallet_id: text('wallet_id')
    .notNull()
    .references(() => wallets.id),
  to_wallet_id: text('to_wallet_id').references(() => wallets.id),
  category_id: text('category_id').references(() => categories.id),
  note: text('note'),
  date: text('date').notNull(),
  source: text('source').$type<TransactionSource>().notNull().default('APP'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
  is_synced: integer('is_synced').notNull().default(0),
});

export const budgets = sqliteTable('budgets', {
  id: text('id').primaryKey(),
  category_id: text('category_id')
    .notNull()
    .references(() => categories.id),
  limit_amount: real('limit_amount').notNull(),
  month: text('month').notNull(), // YYYY-MM
  updated_at: text('updated_at').notNull(),
  is_synced: integer('is_synced').notNull().default(0),
});

export const savingGoals = sqliteTable('saving_goals', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  target_amount: real('target_amount').notNull(),
  current_amount: real('current_amount').notNull().default(0),
  deadline: text('deadline'),
  updated_at: text('updated_at').notNull(),
  is_synced: integer('is_synced').notNull().default(0),
});

export const savingGoalContributions = sqliteTable('saving_goal_contributions', {
  id: text('id').primaryKey(),
  goal_id: text('goal_id')
    .notNull()
    .references(() => savingGoals.id, { onDelete: 'cascade' }),
  amount: real('amount').notNull(),
  note: text('note'),
  date: text('date').notNull(),
  updated_at: text('updated_at').notNull(),
  is_synced: integer('is_synced').notNull().default(0),
});

export const debtsAndBills = sqliteTable('debts_and_bills', {
  id: text('id').primaryKey(),
  type: text('type').$type<DebtBillType>().notNull(),
  title: text('title').notNull(),
  amount: real('amount').notNull(),
  due_date: text('due_date'),
  status: text('status').$type<DebtBillStatus>().notNull().default('UNPAID'),
  notification_id: text('notification_id'),
  updated_at: text('updated_at').notNull(),
  is_synced: integer('is_synced').notNull().default(0),
});

export const pendingDeletes = sqliteTable('pending_deletes', {
  id: text('id').primaryKey(),
  table_name: text('table_name').$type<SyncableTableName>().notNull(),
  record_id: text('record_id').notNull(),
  deleted_at: text('deleted_at').notNull(),
});

export type Wallet = typeof wallets.$inferSelect;
export type NewWallet = typeof wallets.$inferInsert;

export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;

export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;

export type Budget = typeof budgets.$inferSelect;
export type NewBudget = typeof budgets.$inferInsert;

export type SavingGoal = typeof savingGoals.$inferSelect;
export type NewSavingGoal = typeof savingGoals.$inferInsert;

export type SavingGoalContribution = typeof savingGoalContributions.$inferSelect;

export type DebtOrBill = typeof debtsAndBills.$inferSelect;
export type NewDebtOrBill = typeof debtsAndBills.$inferInsert;

export type PendingDelete = typeof pendingDeletes.$inferSelect;
