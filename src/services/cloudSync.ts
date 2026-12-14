import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/db/client';
import {
  wallets,
  categories,
  transactions,
  budgets,
  savingGoals,
  savingGoalContributions,
  debtsAndBills,
} from '@/db/schema';
import { computeWalletBalanceDeltas } from '@/lib/finance';
import type {
  CloudAuthUser,
  CloudSyncAdapter,
  SyncReport,
} from '@/services/syncAdapter';

export type { CloudAuthUser, CloudSyncAdapter, SyncReport };

let cachedClient: SupabaseClient | null = null;

export function isCloudConfigured(): boolean {
  return Boolean(
    process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim()
  );
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isCloudConfigured()) return null;
  if (cachedClient) return cachedClient;

  cachedClient = createClient(
    process.env.EXPO_PUBLIC_SUPABASE_URL!.trim(),
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!.trim(),
    {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    }
  );
  return cachedClient;
}

export function generateSixDigitPairingCode(): string {
  const num = Math.floor(100000 + Math.random() * 900000);
  return String(num);
}

function requireClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase belum dikonfigurasi. Isi EXPO_PUBLIC_SUPABASE_URL dan EXPO_PUBLIC_SUPABASE_ANON_KEY di file .env lalu restart Expo.'
    );
  }
  return client;
}

function formatSupabaseError(
  step: string,
  error: { message?: string; code?: string; details?: string } | null
): Error {
  const parts = [
    error?.message || 'Unknown database error',
    error?.code ? `(${error.code})` : '',
    error?.details ? `— ${error.details}` : '',
  ].filter(Boolean);
  return new Error(`[${step}] ${parts.join(' ')}`);
}

function toValidDateOnly(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

/**
 * Offline-First Two-Way Cloud Sync (Supabase Adapter):
 * 1. Ensures portable `public.users` row exists for the authenticated user.
 * 2. Pushes all local rows with `is_synced = 0` in FK-safe order.
 * 3. Pulls remote rows missing locally (new device restore + Telegram Bot queue)
 *    and updates local wallet balances for newly arrived Telegram transactions.
 */
export async function syncWithCloud(userId: string): Promise<SyncReport> {
  const client = requireClient();

  // --- STEP 0: ENSURE PORTABLE public.users PROFILE EXISTS ---
  const { data: authData } = await client.auth.getUser();
  const userEmail = authData.user?.email ?? null;
  const { error: userUpsertError } = await client.from('users').upsert(
    {
      id: userId,
      email: userEmail,
      display_name: userEmail ? userEmail.split('@')[0] : 'User',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );
  if (userUpsertError) {
    throw formatSupabaseError('users', userUpsertError);
  }

  // --- STEP 1: PUSH UNSYNCED LOCAL ROWS (FK-safe order) ---
  const unsyncedWallets = await db
    .select()
    .from(wallets)
    .where(eq(wallets.is_synced, 0));
  if (unsyncedWallets.length > 0) {
    const { error } = await client.from('wallets').upsert(
      unsyncedWallets.map((w) => ({
        id: w.id,
        user_id: userId,
        name: w.name,
        type: w.type,
        balance: w.balance,
        created_at: w.created_at,
        updated_at: w.updated_at,
      }))
    );
    if (error) throw formatSupabaseError('wallets', error);
    for (const w of unsyncedWallets) {
      await db.update(wallets).set({ is_synced: 1 }).where(eq(wallets.id, w.id));
    }
  }

  const unsyncedCats = await db
    .select()
    .from(categories)
    .where(eq(categories.is_synced, 0));
  if (unsyncedCats.length > 0) {
    const { error } = await client.from('categories').upsert(
      unsyncedCats.map((c) => ({
        id: c.id,
        user_id: userId,
        name: c.name,
        type: c.type,
        icon: c.icon,
        is_default: c.is_default === 1,
        updated_at: c.updated_at,
      }))
    );
    if (error) throw formatSupabaseError('categories', error);
    for (const c of unsyncedCats) {
      await db
        .update(categories)
        .set({ is_synced: 1 })
        .where(eq(categories.id, c.id));
    }
  }

  const unsyncedTx = await db
    .select()
    .from(transactions)
    .where(eq(transactions.is_synced, 0));
  if (unsyncedTx.length > 0) {
    const { error } = await client.from('transactions').upsert(
      unsyncedTx.map((t) => ({
        id: t.id,
        user_id: userId,
        type: t.type,
        amount: t.amount,
        wallet_id: t.wallet_id,
        to_wallet_id: t.to_wallet_id,
        category_id: t.category_id,
        note: t.note,
        date: t.date,
        source: t.source,
        created_at: t.created_at,
        updated_at: t.updated_at,
      }))
    );
    if (error) throw formatSupabaseError('transactions', error);
    for (const t of unsyncedTx) {
      await db
        .update(transactions)
        .set({ is_synced: 1 })
        .where(eq(transactions.id, t.id));
    }
  }

  const unsyncedBudgets = await db
    .select()
    .from(budgets)
    .where(eq(budgets.is_synced, 0));
  if (unsyncedBudgets.length > 0) {
    const { error } = await client.from('budgets').upsert(
      unsyncedBudgets.map((b) => ({
        id: b.id,
        user_id: userId,
        category_id: b.category_id,
        limit_amount: b.limit_amount,
        month: b.month,
        updated_at: b.updated_at,
      })),
      { onConflict: 'user_id,category_id,month' }
    );
    if (error) throw formatSupabaseError('budgets', error);
    for (const b of unsyncedBudgets) {
      await db.update(budgets).set({ is_synced: 1 }).where(eq(budgets.id, b.id));
    }
  }

  const unsyncedGoals = await db
    .select()
    .from(savingGoals)
    .where(eq(savingGoals.is_synced, 0));
  if (unsyncedGoals.length > 0) {
    const { error } = await client.from('saving_goals').upsert(
      unsyncedGoals.map((g) => ({
        id: g.id,
        user_id: userId,
        name: g.name,
        target_amount: g.target_amount,
        current_amount: g.current_amount,
        deadline: toValidDateOnly(g.deadline),
        updated_at: g.updated_at,
      }))
    );
    if (error) throw formatSupabaseError('saving_goals', error);
    for (const g of unsyncedGoals) {
      await db
        .update(savingGoals)
        .set({ is_synced: 1 })
        .where(eq(savingGoals.id, g.id));
    }
  }

  const unsyncedContribs = await db
    .select()
    .from(savingGoalContributions)
    .where(eq(savingGoalContributions.is_synced, 0));
  if (unsyncedContribs.length > 0) {
    const { error } = await client.from('saving_goal_contributions').upsert(
      unsyncedContribs.map((c) => ({
        id: c.id,
        user_id: userId,
        goal_id: c.goal_id,
        amount: c.amount,
        note: c.note,
        date: c.date,
        updated_at: c.updated_at,
      }))
    );
    if (error) throw formatSupabaseError('saving_goal_contributions', error);
    for (const c of unsyncedContribs) {
      await db
        .update(savingGoalContributions)
        .set({ is_synced: 1 })
        .where(eq(savingGoalContributions.id, c.id));
    }
  }

  const unsyncedDebts = await db
    .select()
    .from(debtsAndBills)
    .where(eq(debtsAndBills.is_synced, 0));
  if (unsyncedDebts.length > 0) {
    const { error } = await client.from('debts_and_bills').upsert(
      unsyncedDebts.map((d) => ({
        id: d.id,
        user_id: userId,
        type: d.type,
        title: d.title,
        amount: d.amount,
        due_date: toValidDateOnly(d.due_date),
        status: d.status,
        updated_at: d.updated_at,
      }))
    );
    if (error) throw formatSupabaseError('debts_and_bills', error);
    for (const d of unsyncedDebts) {
      await db
        .update(debtsAndBills)
        .set({ is_synced: 1 })
        .where(eq(debtsAndBills.id, d.id));
    }
  }

  // --- STEP 2: PULL REMOTE ROWS MISSING LOCALLY (Multi-device + Telegram Bot) ---
  let pulledWallets = 0;
  let pulledCategories = 0;
  let pulledTransactions = 0;
  let pulledTelegramTx = 0;

  const [
    { data: remoteWallets, error: wErr },
    { data: remoteCats, error: cErr },
    { data: remoteTx, error: tErr },
    { data: remoteBudgets },
    { data: remoteGoals },
    { data: remoteContribs },
    { data: remoteDebts },
  ] = await Promise.all([
    client.from('wallets').select('*').eq('user_id', userId),
    client.from('categories').select('*').eq('user_id', userId),
    client.from('transactions').select('*').eq('user_id', userId),
    client.from('budgets').select('*').eq('user_id', userId),
    client.from('saving_goals').select('*').eq('user_id', userId),
    client.from('saving_goal_contributions').select('*').eq('user_id', userId),
    client.from('debts_and_bills').select('*').eq('user_id', userId),
  ]);

  if (wErr) throw formatSupabaseError('pull:wallets', wErr);
  if (cErr) throw formatSupabaseError('pull:categories', cErr);
  if (tErr) throw formatSupabaseError('pull:transactions', tErr);

  if (remoteWallets && remoteWallets.length > 0) {
    const localWalletIds = new Set(
      (await db.select({ id: wallets.id }).from(wallets)).map((r) => r.id)
    );
    for (const row of remoteWallets) {
      if (localWalletIds.has(row.id)) continue;
      await db.insert(wallets).values({
        id: row.id,
        name: row.name,
        type: row.type,
        balance: Number(row.balance) || 0,
        created_at: row.created_at ?? new Date().toISOString(),
        updated_at: row.updated_at ?? new Date().toISOString(),
        is_synced: 1,
      });
      pulledWallets += 1;
    }
  }

  if (remoteCats && remoteCats.length > 0) {
    const localCatIds = new Set(
      (await db.select({ id: categories.id }).from(categories)).map((r) => r.id)
    );
    for (const row of remoteCats) {
      if (localCatIds.has(row.id)) continue;
      await db.insert(categories).values({
        id: row.id,
        name: row.name,
        type: row.type,
        icon: row.icon ?? 'circle-dot',
        is_default: row.is_default ? 1 : 0,
        updated_at: row.updated_at ?? new Date().toISOString(),
        is_synced: 1,
      });
      pulledCategories += 1;
    }
  }

  if (remoteTx && remoteTx.length > 0) {
    const localTxIds = new Set(
      (await db.select({ id: transactions.id }).from(transactions)).map((r) => r.id)
    );
    const knownWalletIds = new Set(
      (await db.select({ id: wallets.id }).from(wallets)).map((r) => r.id)
    );
    for (const row of remoteTx) {
      if (localTxIds.has(row.id)) continue;
      if (!knownWalletIds.has(row.wallet_id)) continue;

      const amount = Number(row.amount) || 0;
      const now = new Date().toISOString();
      await db.insert(transactions).values({
        id: row.id,
        type: row.type,
        amount,
        wallet_id: row.wallet_id,
        to_wallet_id: row.to_wallet_id ?? null,
        category_id: row.category_id ?? null,
        note: row.note ?? null,
        date: row.date,
        source: row.source ?? 'APP',
        created_at: row.created_at ?? now,
        updated_at: row.updated_at ?? now,
        is_synced: 1,
      });

      // Telegram Bot inserts directly into transactions queue without modifying wallet balance
      if (row.source === 'TELEGRAM') {
        const deltas = computeWalletBalanceDeltas({
          type: row.type,
          amount,
          wallet_id: row.wallet_id,
          to_wallet_id: row.to_wallet_id ?? null,
        });
        for (const [wId, delta] of Object.entries(deltas)) {
          if (delta === 0) continue;
          await db
            .update(wallets)
            .set({
              balance: sql`${wallets.balance} + ${delta}`,
              updated_at: now,
              is_synced: 0,
            })
            .where(eq(wallets.id, wId));
        }
        pulledTelegramTx += 1;
      }
      pulledTransactions += 1;
    }
  }

  if (remoteBudgets && remoteBudgets.length > 0) {
    const localBudgetKeys = new Set(
      (await db.select().from(budgets)).map(
        (b) => `${b.category_id}:${b.month}`
      )
    );
    for (const row of remoteBudgets) {
      if (localBudgetKeys.has(`${row.category_id}:${row.month}`)) continue;
      await db.insert(budgets).values({
        id: row.id,
        category_id: row.category_id,
        limit_amount: Number(row.limit_amount) || 0,
        month: row.month,
        updated_at: row.updated_at ?? new Date().toISOString(),
        is_synced: 1,
      });
    }
  }

  if (remoteGoals && remoteGoals.length > 0) {
    const localGoalIds = new Set(
      (await db.select({ id: savingGoals.id }).from(savingGoals)).map((r) => r.id)
    );
    for (const row of remoteGoals) {
      if (localGoalIds.has(row.id)) continue;
      await db.insert(savingGoals).values({
        id: row.id,
        name: row.name,
        target_amount: Number(row.target_amount) || 0,
        current_amount: Number(row.current_amount) || 0,
        deadline: row.deadline ?? null,
        updated_at: row.updated_at ?? new Date().toISOString(),
        is_synced: 1,
      });
    }
  }

  if (remoteContribs && remoteContribs.length > 0) {
    const localContribIds = new Set(
      (
        await db
          .select({ id: savingGoalContributions.id })
          .from(savingGoalContributions)
      ).map((r) => r.id)
    );
    for (const row of remoteContribs) {
      if (localContribIds.has(row.id)) continue;
      await db.insert(savingGoalContributions).values({
        id: row.id,
        goal_id: row.goal_id,
        amount: Number(row.amount) || 0,
        note: row.note ?? null,
        date: row.date,
        updated_at: row.updated_at ?? new Date().toISOString(),
        is_synced: 1,
      });
    }
  }

  if (remoteDebts && remoteDebts.length > 0) {
    const localDebtIds = new Set(
      (await db.select({ id: debtsAndBills.id }).from(debtsAndBills)).map(
        (r) => r.id
      )
    );
    for (const row of remoteDebts) {
      if (localDebtIds.has(row.id)) continue;
      await db.insert(debtsAndBills).values({
        id: row.id,
        type: row.type,
        title: row.title,
        amount: Number(row.amount) || 0,
        due_date: row.due_date ?? null,
        status: row.status ?? 'UNPAID',
        notification_id: null,
        updated_at: row.updated_at ?? new Date().toISOString(),
        is_synced: 1,
      });
    }
  }

  return {
    pushedWallets: unsyncedWallets.length,
    pushedCategories: unsyncedCats.length,
    pushedTransactions: unsyncedTx.length,
    pushedBudgets: unsyncedBudgets.length,
    pushedGoals: unsyncedGoals.length,
    pushedDebts: unsyncedDebts.length,
    pulledWallets,
    pulledCategories,
    pulledTransactions,
    pulledTelegramTx,
    syncedAt: new Date().toISOString(),
  };
}

export async function createTelegramPairingToken(
  userId?: string | null
): Promise<{ code: string; persistedToCloud: boolean }> {
  const code = generateSixDigitPairingCode();
  const client = getSupabaseClient();
  if (client && userId) {
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const { error } = await client.from('telegram_pairing_codes').insert({
      code,
      user_id: userId,
      expires_at: expiresAt,
      used: false,
    });
    if (!error) {
      return { code, persistedToCloud: true };
    }
  }
  return { code, persistedToCloud: false };
}

export const supabaseSyncAdapter: CloudSyncAdapter = {
  providerName: 'Supabase (PostgreSQL)',

  isConfigured: isCloudConfigured,

  async getCurrentUser(): Promise<CloudAuthUser | null> {
    const client = getSupabaseClient();
    if (!client) return null;
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return null;
    return {
      id: data.user.id,
      email: data.user.email ?? '',
    };
  },

  async signUp(email: string, password: string) {
    const client = requireClient();
    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    const user = data.user
      ? { id: data.user.id, email: data.user.email ?? email.trim() }
      : null;
    return {
      user,
      needsEmailConfirmation: Boolean(user && !data.session),
    };
  },

  async signIn(email: string, password: string): Promise<CloudAuthUser> {
    const client = requireClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    if (!data.user) throw new Error('Akun tidak ditemukan.');
    return {
      id: data.user.id,
      email: data.user.email ?? email.trim(),
    };
  },

  async signOut(): Promise<void> {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
  },

  sync: syncWithCloud,
  createTelegramPairingToken,
};
