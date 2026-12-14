import * as React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeInUp,
  FadeOutUp,
} from 'react-native-reanimated';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react-native';
import { create } from 'zustand';
import { Text } from '@/components/ui/text';
import { THEME } from '@/lib/theme';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: ToastTone;
  duration: number;
}

interface ToastStore {
  current: ToastItem | null;
  show: (params: {
    title: string;
    description?: string;
    tone?: ToastTone;
    duration?: number;
  }) => void;
  dismiss: () => void;
}

let toastSeq = 0;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;

export const useToastStore = create<ToastStore>((set) => ({
  current: null,
  show: ({ title, description, tone = 'info', duration = 3200 }) => {
    if (dismissTimer) {
      clearTimeout(dismissTimer);
      dismissTimer = null;
    }
    const id = ++toastSeq;
    set({
      current: { id, title, description, tone, duration },
    });
    dismissTimer = setTimeout(() => {
      set((state) => (state.current?.id === id ? { current: null } : state));
      dismissTimer = null;
    }, duration);
  },
  dismiss: () => {
    if (dismissTimer) {
      clearTimeout(dismissTimer);
      dismissTimer = null;
    }
    set({ current: null });
  },
}));

export const toast = {
  success: (title: string, description?: string) =>
    useToastStore.getState().show({ title, description, tone: 'success' }),
  error: (title: string, description?: string) =>
    useToastStore
      .getState()
      .show({ title, description, tone: 'error', duration: 4200 }),
  info: (title: string, description?: string) =>
    useToastStore.getState().show({ title, description, tone: 'info' }),
  dismiss: () => useToastStore.getState().dismiss(),
};

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const current = useToastStore((s) => s.current);
  const dismiss = useToastStore((s) => s.dismiss);

  if (!current) return null;

  const isSuccess = current.tone === 'success';
  const isError = current.tone === 'error';

  const borderColor = isSuccess
    ? 'rgba(74, 222, 128, 0.28)'
    : isError
      ? 'rgba(248, 113, 113, 0.34)'
      : THEME.border;

  const iconBg = isSuccess
    ? 'rgba(74, 222, 128, 0.14)'
    : isError
      ? 'rgba(248, 113, 113, 0.14)'
      : 'rgba(255, 255, 255, 0.08)';

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { top: Math.max(insets.top + 8, 16) },
      ]}
    >
      <Animated.View
        key={current.id}
        entering={FadeInUp.duration(180)}
        exiting={FadeOutUp.duration(150)}
        style={[styles.card, { borderColor }]}
      >
        <Pressable
          onPress={dismiss}
          style={styles.inner}
          accessibilityRole="alert"
        >
          <View style={[styles.iconWrap, { backgroundColor: iconBg }]}>
            {isSuccess ? (
              <CheckCircle2 size={16} color={THEME.income} strokeWidth={2} />
            ) : isError ? (
              <AlertCircle size={16} color={THEME.expense} strokeWidth={2} />
            ) : (
              <Info size={16} color={THEME.foreground} strokeWidth={2} />
            )}
          </View>

          <View style={styles.textWrap}>
            <Text className="text-sm font-semibold text-foreground">
              {current.title}
            </Text>
            {current.description ? (
              <Text
                numberOfLines={3}
                className="mt-0.5 text-xs leading-4 text-muted-foreground"
              >
                {current.description}
              </Text>
            ) : null}
          </View>

          <View style={styles.closeIcon}>
            <X size={14} color={THEME.mutedForeground} />
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 9999,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: '#18181B',
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  textWrap: {
    flex: 1,
  },
  closeIcon: {
    paddingTop: 2,
    opacity: 0.7,
  },
});
