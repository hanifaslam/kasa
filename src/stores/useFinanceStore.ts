import { create } from 'zustand';
import { desc, eq, sql } from 'drizzle-orm';
import { db, initializeSchema } from '@/db/client';
import { seedDefaultDataIfNeeded } from '@/db/seed';
import {
  wallets,
  categories,
  transactions,
  budgets,
  savingGoals,
  savingGoalContributions,
  debtsAndBills,
  pendingDeletes,
  type SyncableTableName,
  type Wallet,
  type WalletType,
  type Category,
  type CategoryType,
  type Transaction,
  type TransactionType,
  type TransactionSource,
  type Budget,
  type SavingGoal,
  type SavingGoalContribution,
  type DebtOrBill,
  type DebtBillType,
  type DebtBillStatus,
} from '@/db/schema';
import { createUUID } from '@/lib/uuid';
import {
  computeWalletBalanceDeltas,
  invertWalletBalanceDeltas,
} from '@/lib/finance';
import {
  registerSyncHydrator,
  scheduleBackgroundSync,
} from '@/services/autoSync';

export interface CreateTransactionInput {
  type: TransactionType;
  amount: number;
  wallet_id: string;
  to_wallet_id?: string | null;
  category_id?: string | null;
  note?: string | null;
  date?: string;
  source?: TransactionSource;
}

interface FinanceState {
  isReady: boolean;
  isLoading: boolean;
  error: string | null;

  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingGoals: SavingGoal[];
  contributions: SavingGoalContribution[];
  debtsAndBills: DebtOrBill[];
  pendingDeletesCount: number;

  hydrate: () => Promise<void>;

  // Transactions
  addTransaction: (input: CreateTransactionInput) => Promise<Transaction>;
  updateTransactionCategory: (id: string, categoryId: string | null) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;

  // Wallets
  addWallet: (input: {
    name: string;
    type: WalletType;
    balance: number;
  }) => Promise<Wallet>;
  updateWallet: (
    id: string,
    input: { name: string; type: WalletType; balance: number }
  ) => Promise<void>;
  deleteWallet: (id: string) => Promise<boolean>;

  // Categories
  addCategory: (input: {
    name: string;
    type: CategoryType;
    icon: string;
  }) => Promise<Category>;
  deleteCategory: (id: string) => Promise<void>;

  // Budgets
  upsertBudget: (input: {
    category_id: string;
    limit_amount: number;
    month: string;
  }) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;

  // Phase 2: Saving Goals
  addSavingGoal: (input: {
    name: string;
    target_amount: number;
    current_amount?: number;
    deadline?: string | null;
  }) => Promise<SavingGoal>;
  contributeSavingGoal: (input: {
    goal_id: string;
    amount: number;
    note?: string | null;
  }) => Promise<void>;
  deleteSavingGoal: (id: string) => Promise<void>;

  // Phase 2: Debts, Receivables & Recurring Bills
  addDebtOrBill: (input: {
    type: DebtBillType;
    title: string;
    amount: number;
    due_date?: string | null;
    notification_id?: string | null;
  }) => Promise<DebtOrBill>;
  toggleDebtOrBillStatus: (id: string) => Promise<DebtBillStatus | null>;
  deleteDebtOrBill: (id: string) => Promise<void>;

  // Unsynced count helper
  getUnsyncedCount: () => number;
}

async function applyDeltasToDb(
  deltas: Record<string, number>,
  now: string
): Promise<void> {
  for (const [walletId, delta] of Object.entries(deltas)) {
    if (delta === 0) continue;
    await db
      .update(wallets)
      .set({
        balance: sql`${wallets.balance} + ${delta}`,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(wallets.id, walletId));
  }
}

async function queuePendingDelete(
  tableName: SyncableTableName,
  recordId: string,
  now: string
): Promise<void> {
  await db
    .insert(pendingDeletes)
    .values({
      id: `${tableName}:${recordId}`,
      table_name: tableName,
      record_id: recordId,
      deleted_at: now,
    })
    .onConflictDoNothing();
}

export const useFinanceStore = create<FinanceState>((set, get) => ({
  isReady: false,
  isLoading: false,
  error: null,

  wallets: [],
  categories: [],
  transactions: [],
  budgets: [],
  savingGoals: [],
  contributions: [],
  debtsAndBills: [],
  pendingDeletesCount: 0,

  hydrate: async () => {
    set({ isLoading: true, error: null });
    try {
      initializeSchema();
      await seedDefaultDataIfNeeded();

      const [
        walletRows,
        categoryRows,
        txRows,
        budgetRows,
        goalRows,
        contribRows,
        debtBillRows,
        pendingDeleteRows,
      ] = await Promise.all([
        db.select().from(wallets),
        db.select().from(categories),
        db.select().from(transactions).orderBy(desc(transactions.date)),
        db.select().from(budgets),
        db.select().from(savingGoals),
        db
          .select()
          .from(savingGoalContributions)
          .orderBy(desc(savingGoalContributions.date)),
        db.select().from(debtsAndBills),
        db.select({ id: pendingDeletes.id }).from(pendingDeletes),
      ]);

      set({
        wallets: walletRows,
        categories: categoryRows,
        transactions: txRows,
        budgets: budgetRows,
        savingGoals: goalRows,
        contributions: contribRows,
        debtsAndBills: debtBillRows,
        pendingDeletesCount: pendingDeleteRows.length,
        isReady: true,
        isLoading: false,
      });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Gagal memuat database lokal',
        isLoading: false,
      });
    }
  },

  addTransaction: async (input) => {
    const now = new Date().toISOString();
    const record: Transaction = {
      id: createUUID(),
      type: input.type,
      amount: Math.abs(input.amount),
      wallet_id: input.wallet_id,
      to_wallet_id: input.type === 'TRANSFER' ? (input.to_wallet_id ?? null) : null,
      category_id: input.type === 'TRANSFER' ? null : (input.category_id ?? null),
      note: input.note?.trim() ? input.note.trim() : null,
      date: input.date ?? now,
      source: input.source ?? 'APP',
      created_at: now,
      updated_at: now,
      is_synced: 0,
    };

    const deltas = computeWalletBalanceDeltas(record);

    await db.insert(transactions).values(record);
    await applyDeltasToDb(deltas, now);

    set((state) => {
      const nextWallets = state.wallets.map((w) => {
        const delta = deltas[w.id];
        if (!delta) return w;
        return {
          ...w,
          balance: w.balance + delta,
          updated_at: now,
          is_synced: 0,
        };
      });
      const nextTransactions = [record, ...state.transactions].sort((a, b) =>
        b.date.localeCompare(a.date)
      );
      return {
        wallets: nextWallets,
        transactions: nextTransactions,
      };
    });

    scheduleBackgroundSync();
    return record;
  },

  updateTransactionCategory: async (id, categoryId) => {
    const existing = get().transactions.find((t) => t.id === id);
    if (!existing || existing.category_id === categoryId) return;

    const now = new Date().toISOString();
    await db
      .update(transactions)
      .set({
        category_id: categoryId,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(transactions.id, id));

    set((state) => ({
      transactions: state.transactions.map((t) =>
        t.id === id
          ? { ...t, category_id: categoryId, updated_at: now, is_synced: 0 }
          : t
      ),
    }));

    scheduleBackgroundSync();
  },

  deleteTransaction: async (id) => {
    const existing = get().transactions.find((t) => t.id === id);
    if (!existing) return;

    const now = new Date().toISOString();
    const reverseDeltas = invertWalletBalanceDeltas(
      computeWalletBalanceDeltas(existing)
    );

    await db.delete(transactions).where(eq(transactions.id, id));
    await queuePendingDelete('transactions', id, now);
    await applyDeltasToDb(reverseDeltas, now);

    set((state) => ({
      wallets: state.wallets.map((w) => {
        const delta = reverseDeltas[w.id];
        if (!delta) return w;
        return {
          ...w,
          balance: w.balance + delta,
          updated_at: now,
          is_synced: 0,
        };
      }),
      transactions: state.transactions.filter((t) => t.id !== id),
      pendingDeletesCount: state.pendingDeletesCount + 1,
    }));
    scheduleBackgroundSync();
  },

  addWallet: async (input) => {
    const now = new Date().toISOString();
    const wallet: Wallet = {
      id: createUUID(),
      name: input.name.trim(),
      type: input.type,
      balance: input.balance,
      created_at: now,
      updated_at: now,
      is_synced: 0,
    };
    await db.insert(wallets).values(wallet);
    set((state) => ({ wallets: [...state.wallets, wallet] }));
    scheduleBackgroundSync();
    return wallet;
  },

  updateWallet: async (id, input) => {
    const now = new Date().toISOString();
    await db
      .update(wallets)
      .set({
        name: input.name.trim(),
        type: input.type,
        balance: input.balance,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(wallets.id, id));

    set((state) => ({
      wallets: state.wallets.map((w) =>
        w.id === id
          ? {
              ...w,
              name: input.name.trim(),
              type: input.type,
              balance: input.balance,
              updated_at: now,
              is_synced: 0,
            }
          : w
      ),
    }));
    scheduleBackgroundSync();
  },

  deleteWallet: async (id) => {
    const hasTx = get().transactions.some(
      (t) => t.wallet_id === id || t.to_wallet_id === id
    );
    if (hasTx || get().wallets.length <= 1) {
      return false;
    }
    const now = new Date().toISOString();
    await db.delete(wallets).where(eq(wallets.id, id));
    await queuePendingDelete('wallets', id, now);
    set((state) => ({
      wallets: state.wallets.filter((w) => w.id !== id),
      pendingDeletesCount: state.pendingDeletesCount + 1,
    }));
    scheduleBackgroundSync();
    return true;
  },

  addCategory: async (input) => {
    const now = new Date().toISOString();
    const category: Category = {
      id: createUUID(),
      name: input.name.trim(),
      type: input.type,
      icon: input.icon || 'circle-dot',
      is_default: 0,
      updated_at: now,
      is_synced: 0,
    };
    await db.insert(categories).values(category);
    set((state) => ({ categories: [...state.categories, category] }));
    scheduleBackgroundSync();
    return category;
  },

  deleteCategory: async (id) => {
    const cat = get().categories.find((c) => c.id === id);
    if (!cat || cat.is_default === 1) return;

    const now = new Date().toISOString();
    const removedBudgets = get().budgets.filter((b) => b.category_id === id);

    await db
      .update(transactions)
      .set({ category_id: null, is_synced: 0 })
      .where(eq(transactions.category_id, id));
    await db.delete(budgets).where(eq(budgets.category_id, id));
    for (const b of removedBudgets) {
      await queuePendingDelete('budgets', b.id, now);
    }
    await db.delete(categories).where(eq(categories.id, id));
    await queuePendingDelete('categories', id, now);

    set((state) => ({
      categories: state.categories.filter((c) => c.id !== id),
      budgets: state.budgets.filter((b) => b.category_id !== id),
      transactions: state.transactions.map((t) =>
        t.category_id === id ? { ...t, category_id: null, is_synced: 0 } : t
      ),
      pendingDeletesCount: state.pendingDeletesCount + 1 + removedBudgets.length,
    }));
    scheduleBackgroundSync();
  },

  upsertBudget: async (input) => {
    const now = new Date().toISOString();
    const existing = get().budgets.find(
      (b) => b.category_id === input.category_id && b.month === input.month
    );

    if (existing) {
      await db
        .update(budgets)
        .set({
          limit_amount: input.limit_amount,
          updated_at: now,
          is_synced: 0,
        })
        .where(eq(budgets.id, existing.id));

      set((state) => ({
        budgets: state.budgets.map((b) =>
          b.id === existing.id
            ? { ...b, limit_amount: input.limit_amount, updated_at: now, is_synced: 0 }
            : b
        ),
      }));
    } else {
      const budget: Budget = {
        id: createUUID(),
        category_id: input.category_id,
        limit_amount: input.limit_amount,
        month: input.month,
        updated_at: now,
        is_synced: 0,
      };
      await db.insert(budgets).values(budget);
      set((state) => ({ budgets: [...state.budgets, budget] }));
    }
    scheduleBackgroundSync();
  },

  deleteBudget: async (id) => {
    const now = new Date().toISOString();
    await db.delete(budgets).where(eq(budgets.id, id));
    await queuePendingDelete('budgets', id, now);
    set((state) => ({
      budgets: state.budgets.filter((b) => b.id !== id),
      pendingDeletesCount: state.pendingDeletesCount + 1,
    }));
    scheduleBackgroundSync();
  },

  addSavingGoal: async (input) => {
    const now = new Date().toISOString();
    const goal: SavingGoal = {
      id: createUUID(),
      name: input.name.trim(),
      target_amount: input.target_amount,
      current_amount: input.current_amount ?? 0,
      deadline: input.deadline ?? null,
      updated_at: now,
      is_synced: 0,
    };
    await db.insert(savingGoals).values(goal);
    set((state) => ({ savingGoals: [...state.savingGoals, goal] }));
    scheduleBackgroundSync();
    return goal;
  },

  contributeSavingGoal: async (input) => {
    const now = new Date().toISOString();
    const contrib: SavingGoalContribution = {
      id: createUUID(),
      goal_id: input.goal_id,
      amount: Math.abs(input.amount),
      note: input.note?.trim() || null,
      date: now,
      updated_at: now,
      is_synced: 0,
    };

    await db.insert(savingGoalContributions).values(contrib);
    await db
      .update(savingGoals)
      .set({
        current_amount: sql`${savingGoals.current_amount} + ${contrib.amount}`,
        updated_at: now,
        is_synced: 0,
      })
      .where(eq(savingGoals.id, input.goal_id));

    set((state) => ({
      contributions: [contrib, ...state.contributions],
      savingGoals: state.savingGoals.map((g) =>
        g.id === input.goal_id
          ? {
              ...g,
              current_amount: g.current_amount + contrib.amount,
              updated_at: now,
              is_synced: 0,
            }
          : g
      ),
    }));
    scheduleBackgroundSync();
  },

  deleteSavingGoal: async (id) => {
    const now = new Date().toISOString();
    await db.delete(savingGoals).where(eq(savingGoals.id, id));
    await queuePendingDelete('saving_goals', id, now);
    set((state) => ({
      savingGoals: state.savingGoals.filter((g) => g.id !== id),
      contributions: state.contributions.filter((c) => c.goal_id !== id),
      pendingDeletesCount: state.pendingDeletesCount + 1,
    }));
    scheduleBackgroundSync();
  },

  addDebtOrBill: async (input) => {
    const now = new Date().toISOString();
    const item: DebtOrBill = {
      id: createUUID(),
      type: input.type,
      title: input.title.trim(),
      amount: Math.abs(input.amount),
      due_date: input.due_date ?? null,
      status: 'UNPAID',
      notification_id: input.notification_id ?? null,
      updated_at: now,
      is_synced: 0,
    };
    await db.insert(debtsAndBills).values(item);
    set((state) => ({ debtsAndBills: [item, ...state.debtsAndBills] }));
    scheduleBackgroundSync();
    return item;
  },

  toggleDebtOrBillStatus: async (id) => {
    const item = get().debtsAndBills.find((d) => d.id === id);
    if (!item) return null;

    const nextStatus: DebtBillStatus =
      item.status === 'UNPAID' ? 'PAID' : 'UNPAID';
    const now = new Date().toISOString();

    await db
      .update(debtsAndBills)
      .set({ status: nextStatus, updated_at: now, is_synced: 0 })
      .where(eq(debtsAndBills.id, id));

    set((state) => ({
      debtsAndBills: state.debtsAndBills.map((d) =>
        d.id === id
          ? { ...d, status: nextStatus, updated_at: now, is_synced: 0 }
          : d
      ),
    }));

    scheduleBackgroundSync();
    return nextStatus;
  },

  deleteDebtOrBill: async (id) => {
    const now = new Date().toISOString();
    await db.delete(debtsAndBills).where(eq(debtsAndBills.id, id));
    await queuePendingDelete('debts_and_bills', id, now);
    set((state) => ({
      debtsAndBills: state.debtsAndBills.filter((d) => d.id !== id),
      pendingDeletesCount: state.pendingDeletesCount + 1,
    }));
    scheduleBackgroundSync();
  },

  getUnsyncedCount: () => {
    const s = get();
    return (
      s.wallets.filter((x) => x.is_synced === 0).length +
      s.categories.filter((x) => x.is_synced === 0).length +
      s.transactions.filter((x) => x.is_synced === 0).length +
      s.budgets.filter((x) => x.is_synced === 0).length +
      s.savingGoals.filter((x) => x.is_synced === 0).length +
      s.debtsAndBills.filter((x) => x.is_synced === 0).length +
      s.pendingDeletesCount
    );
  },
}));

registerSyncHydrator(() => useFinanceStore.getState().hydrate());
