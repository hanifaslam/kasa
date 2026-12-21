/**
 * Backend-agnostic Cloud Sync contract.
 *
 * Currently implemented by `SupabaseSyncAdapter` in `cloudSync.ts`.
 * When migrating to a standalone PostgreSQL server (via Express/Hono/Fastify/Go/etc.),
 * implement this same interface and swap the exported adapter without touching UI or SQLite code.
 */

export interface CloudAuthUser {
  id: string;
  email: string;
}

export interface SyncReport {
  pushedWallets: number;
  pushedCategories: number;
  pushedTransactions: number;
  pushedBudgets: number;
  pushedGoals: number;
  pushedDebts: number;
  pushedDeletes: number;
  pulledWallets: number;
  pulledCategories: number;
  pulledTransactions: number;
  pulledTelegramTx: number;
  pulledEmailTx: number;
  syncedAt: string;
}

export interface CloudSyncAdapter {
  readonly providerName: string;
  isConfigured(): boolean;
  getCurrentUser(): Promise<CloudAuthUser | null>;
  signUp(email: string, password: string): Promise<{
    user: CloudAuthUser | null;
    needsEmailConfirmation: boolean;
  }>;
  signIn(email: string, password: string): Promise<CloudAuthUser>;
  signOut(): Promise<void>;
  sync(userId: string): Promise<SyncReport>;
  createTelegramPairingToken(userId?: string | null): Promise<{
    code: string;
    persistedToCloud: boolean;
  }>;
}
