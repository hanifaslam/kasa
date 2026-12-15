import '../global.css';

import * as React from 'react';
import { AppState, View } from 'react-native';
import { Stack, router, useRootNavigationState, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from '@rn-primitives/portal';
import { ToastHost } from '@/components/ui/toast';
import { AnimatedSplash } from '@/components/ui/animated-splash';
import { useFinanceStore } from '@/stores/useFinanceStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { runCloudSync } from '@/services/autoSync';
import { Text } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { THEME } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const segments = useSegments();
  const rootNavState = useRootNavigationState();
  const isReady = useFinanceStore((s) => s.isReady);
  const error = useFinanceStore((s) => s.error);
  const hydrate = useFinanceStore((s) => s.hydrate);
  const wallets = useFinanceStore((s) => s.wallets);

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

  const [splashDone, setSplashDone] = React.useState(false);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Hand off immediately from static native OS splash to Reanimated AnimatedSplash
  React.useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  React.useEffect(() => {
    if (isReady && !lastWalletId && wallets.length > 0) {
      setLastWalletId(wallets[0].id);
    }
  }, [isReady, lastWalletId, wallets, setLastWalletId]);

  // Redirect to Welcome / Auth on first launch once navigation tree is mounted
  React.useEffect(() => {
    if (!isReady || !hasHydratedPrefs || !rootNavState?.key) return;
    if (!hasCompletedOnboarding && cloudUserEmail) {
      setHasCompletedOnboarding(true);
      return;
    }
    const inAuthRoute = segments[0] === 'auth';
    if (!hasCompletedOnboarding && !inAuthRoute) {
      router.replace('/auth');
    }
  }, [
    isReady,
    hasHydratedPrefs,
    rootNavState?.key,
    hasCompletedOnboarding,
    cloudUserEmail,
    segments,
    setHasCompletedOnboarding,
  ]);

  const appReady = isReady && hasHydratedPrefs;

  // Silent background auto-sync on startup and whenever returning from background (e.g. from Telegram)
  React.useEffect(() => {
    if (!appReady || !cloudUserEmail) return;

    void runCloudSync({ silent: true });

    let prevState = AppState.currentState;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (
        (prevState === 'background' || prevState === 'inactive') &&
        nextState === 'active'
      ) {
        void runCloudSync({ silent: true });
      }
      prevState = nextState;
    });

    return () => {
      sub.remove();
    };
  }, [appReady, cloudUserEmail]);

  const handleSplashFinish = React.useCallback(() => {
    setSplashDone(true);
  }, []);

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

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: THEME.background }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        {appReady ? (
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
        ) : (
          <View style={{ flex: 1, backgroundColor: THEME.background }} />
        )}
        <PortalHost />
        <ToastHost />
        {!splashDone ? (
          <AnimatedSplash
            isAppReady={appReady}
            onAnimationComplete={handleSplashFinish}
          />
        ) : null}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
