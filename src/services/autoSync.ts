import { supabaseSyncAdapter, type SyncReport } from '@/services/cloudSync';
import { registerAndSyncPushToken } from '@/services/notifications';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { toast } from '@/components/ui/toast';

type SyncListener = (syncing: boolean) => void;

let inFlightPromise: Promise<SyncReport | null> | null = null;
let queuedFollowUp = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let hydrateCallback: (() => Promise<void>) | null = null;

const listeners = new Set<SyncListener>();

function notifyListeners(syncing: boolean) {
  for (const listener of listeners) {
    listener(syncing);
  }
}

export function isCloudSyncRunning(): boolean {
  return inFlightPromise !== null;
}

export function subscribeCloudSyncState(listener: SyncListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Registers the finance store's hydrate function so auto-sync can refresh
 * in-memory state after pulling/pushing without circular module imports.
 */
export function registerSyncHydrator(fn: () => Promise<void>): void {
  hydrateCallback = fn;
}

export interface RunCloudSyncOptions {
  /** When true, offline/auth errors are suppressed quietly. */
  silent?: boolean;
}

/**
 * Single-flight cloud sync runner:
 * - Prevents overlapping syncs when startup, foreground resume, and mutations collide.
 * - Automatically runs one follow-up sync if new mutations happened while syncing.
 */
export async function runCloudSync(
  options: RunCloudSyncOptions = {}
): Promise<SyncReport | null> {
  const { silent = true } = options;

  if (!supabaseSyncAdapter.isConfigured()) {
    return null;
  }

  // If a sync is already running, queue one follow-up pass and return the current promise
  if (inFlightPromise) {
    queuedFollowUp = true;
    return inFlightPromise;
  }

  const execute = async (): Promise<SyncReport | null> => {
    notifyListeners(true);
    try {
      const user = await supabaseSyncAdapter.getCurrentUser();
      if (!user) {
        return null;
      }

      void registerAndSyncPushToken(user.id);

      const report = await supabaseSyncAdapter.sync(user.id);
      usePreferencesStore.getState().setLastSyncedAt(report.syncedAt);

      if (hydrateCallback) {
        await hydrateCallback();
      }

      if (silent && report.pulledTransactions > 0) {
        const sources: string[] = [];
        if (report.pulledEmailTx > 0) {
          sources.push(`${report.pulledEmailTx} dari Email BCA`);
        }
        if (report.pulledTelegramTx > 0) {
          sources.push(`${report.pulledTelegramTx} dari Telegram`);
        }
        const detail =
          sources.length > 0
            ? sources.join(' • ')
            : `${report.pulledTransactions} transaksi baru disinkronkan.`;
        toast.success('Catatan baru masuk', detail);
      }

      return report;
    } catch (err) {
      if (!silent) {
        throw err;
      }
      return null;
    } finally {
      inFlightPromise = null;
      notifyListeners(false);

      if (queuedFollowUp) {
        queuedFollowUp = false;
        // Run follow-up quietly so any mutation made mid-sync is immediately flushed
        void runCloudSync({ silent: true });
      }
    }
  };

  inFlightPromise = execute();
  return inFlightPromise;
}

/**
 * Debounced background sync triggered automatically after local SQLite mutations.
 * Keeps UI writes 100% instant (0ms) while syncing quietly to Supabase when online.
 */
export function scheduleBackgroundSync(delayMs = 800): void {
  if (!supabaseSyncAdapter.isConfigured()) return;
  if (!usePreferencesStore.getState().cloudUserEmail) return;

  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }

  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void runCloudSync({ silent: true });
  }, delayMs);
}
