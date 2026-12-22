import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCurrentMonthKey } from '@/lib/format';

interface PreferencesState {
  hasHydrated: boolean;
  hasCompletedOnboarding: boolean;
  hideBalance: boolean;
  lastWalletId: string | null;
  selectedMonth: string;
  // Phase 2 Cloud & Telegram preferences
  cloudUserEmail: string | null;
  lastSyncedAt: string | null;
  telegramPairingCode: string | null;
  telegramPairedUsername: string | null;
  geminiApiKey: string;
  paddockSentTxIds: string[];

  setHasHydrated: (hydrated: boolean) => void;
  setHasCompletedOnboarding: (done: boolean) => void;
  toggleHideBalance: () => void;
  setLastWalletId: (walletId: string | null) => void;
  setSelectedMonth: (monthKey: string) => void;
  setCloudSession: (email: string | null) => void;
  setLastSyncedAt: (iso: string | null) => void;
  setTelegramPairingCode: (code: string | null) => void;
  setTelegramPairedUsername: (username: string | null) => void;
  setGeminiApiKey: (key: string) => void;
  markSentToPaddock: (txId: string) => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      hasHydrated: false,
      hasCompletedOnboarding: false,
      hideBalance: false,
      lastWalletId: null,
      selectedMonth: getCurrentMonthKey(),
      cloudUserEmail: null,
      lastSyncedAt: null,
      telegramPairingCode: null,
      telegramPairedUsername: null,
      geminiApiKey: '',
      paddockSentTxIds: [],

      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
      setHasCompletedOnboarding: (hasCompletedOnboarding) =>
        set({ hasCompletedOnboarding }),
      toggleHideBalance: () =>
        set((state) => ({ hideBalance: !state.hideBalance })),
      setLastWalletId: (lastWalletId) => set({ lastWalletId }),
      setSelectedMonth: (selectedMonth) => set({ selectedMonth }),
      setCloudSession: (cloudUserEmail) => set({ cloudUserEmail }),
      setLastSyncedAt: (lastSyncedAt) => set({ lastSyncedAt }),
      setTelegramPairingCode: (telegramPairingCode) =>
        set({ telegramPairingCode }),
      setTelegramPairedUsername: (telegramPairedUsername) =>
        set({ telegramPairedUsername }),
      setGeminiApiKey: (geminiApiKey) => set({ geminiApiKey }),
      markSentToPaddock: (txId) =>
        set((state) => {
          if (state.paddockSentTxIds.includes(txId)) return state;
          return {
            paddockSentTxIds: [...state.paddockSentTxIds, txId].slice(-500),
          };
        }),
    }),
    {
      name: 'kasa-preferences-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        hideBalance: state.hideBalance,
        lastWalletId: state.lastWalletId,
        selectedMonth: state.selectedMonth,
        cloudUserEmail: state.cloudUserEmail,
        lastSyncedAt: state.lastSyncedAt,
        telegramPairingCode: state.telegramPairingCode,
        telegramPairedUsername: state.telegramPairedUsername,
        geminiApiKey: state.geminiApiKey,
        paddockSentTxIds: state.paddockSentTxIds,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
