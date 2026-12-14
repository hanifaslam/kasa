import '../global.css';

import * as React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { Text } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { THEME } from '@/lib/theme';

export default function RootLayout() {
  const segments = useSegments();
  const isReady = useFinanceStore((s) => s.isReady);
  const error = useFinanceStore((s) => s.error);
  const hydrate = useFinanceStore((s) => s.hydrate);
  const wallets = useFinanceStore((s) => s.wallets);
  const transactionsCount = useFinanceStore((s) => s.transactions.length);

  const hasHydratedPrefs = usePreferencesStore((s) => s.hasHydrated);
  const hasCompletedOnboarding = usePreferencesStore(
    (s) => s.hasCompletedOnboarding
  );
  const setHasCompletedOnboarding = usePreferencesStore(
    (s) => s.setHasCompletedOnboarding
  );
  const cloudUserEmail = usePreferencesStore((s) => s.cloudUserEmail);
  const lastWalletId = usePreferencesStore((s) => s.lastWalletId);
  const setLastWalletId = usePreferencesStore((s) => s.setLastWalletId);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  React.useEffect(() => {
    if (isReady && !lastWalletId && wallets.length > 0) {
      setLastWalletId(wallets[0].id);
    }
  }, [isReady, lastWalletId, wallets, setLastWalletId]);

  // Existing users who already recorded transactions or logged in skip first-launch welcome
  React.useEffect(() => {
    if (!isReady || !hasHydratedPrefs) return;
    if (!hasCompletedOnboarding && (transactionsCount > 0 || cloudUserEmail)) {
      setHasCompletedOnboarding(true);
      return;
    }
    const inAuthRoute = segments[0] === 'auth';
    if (!hasCompletedOnboarding && !inAuthRoute) {
      router.replace('/auth/index');
    }
  }, [
    isReady,
    hasHydratedPrefs,
    hasCompletedOnboarding,
    transactionsCount,
    cloudUserEmail,
    segments,
    setHasCompletedOnboarding,
  ]);

  if (error) {
    return (
      <SafeAreaProvider>
        <View className="flex-1 items-center justify-center bg-background px-6">
          <StatusBar style="light" />
          <Text className="text-lg font-semibold text-foreground">
            Gagal membuka database lokal
          </Text>
          <Text className="mt-2 text-center text-xs text-muted-foreground">
            {error}
          </Text>
          <Button className="mt-5" onPress={() => hydrate()}>
            <Text>Coba Lagi</Text>
          </Button>
        </View>
      </SafeAreaProvider>
    );
  }

  if (!isReady || !hasHydratedPrefs) {
    return (
      <SafeAreaProvider>
        <View className="flex-1 items-center justify-center bg-background">
          <StatusBar style="light" />
          <ActivityIndicator size="small" color={THEME.primary} />
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: THEME.background }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: THEME.background },
            animation: 'fade',
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="auth/index"
            options={{
              headerShown: false,
              animation: 'fade',
            }}
          />
          <Stack.Screen
            name="modal/quick-entry"
            options={{
              presentation: 'modal',
              animation: 'slide_from_bottom',
              animationDuration: 180,
              headerShown: false,
            }}
          />
          <Stack.Screen
            name="settings/index"
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
        </Stack>
        <PortalHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
