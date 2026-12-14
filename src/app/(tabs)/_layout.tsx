import * as React from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { Tabs, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import {
  Home,
  BarChart3,
  Target,
  Wallet,
  Plus,
} from 'lucide-react-native';
import { THEME } from '@/lib/theme';

const TAB_RIPPLE =
  Platform.OS === 'android'
    ? { color: 'rgba(255, 255, 255, 0.12)', borderless: true }
    : undefined;

const FAB_RIPPLE =
  Platform.OS === 'android'
    ? { color: 'rgba(0, 0, 0, 0.15)', borderless: false, foreground: true }
    : undefined;

export default function TabsLayout() {
  const insets = useSafeAreaInsets();

  const openQuickEntry = React.useCallback(() => {
    router.push('/modal/quick-entry');
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
  }, []);

  const renderInstantTabButton = React.useCallback(
    (props: {
      children: React.ReactNode;
      style?: any;
      onPress?: (e: any) => void;
      accessibilityState?: any;
      accessibilityLabel?: string;
      testID?: string;
    }) => {
      const handlePressIn = (e: GestureResponderEvent) => {
        // Switch tab immediately on finger-down (eliminates ~100ms finger-lift dwell)
        props.onPress?.(e);
      };

      return (
        <Pressable
          onPressIn={handlePressIn}
          android_ripple={TAB_RIPPLE}
          accessibilityRole="tab"
          accessibilityState={props.accessibilityState}
          accessibilityLabel={props.accessibilityLabel}
          testID={props.testID}
          style={props.style}
        >
          {props.children}
        </Pressable>
      );
    },
    []
  );

  const fabBottom = 78 + Math.max(insets.bottom, 6);

  return (
    <View style={styles.container}>
      <Tabs
        detachInactiveScreens={false}
        screenOptions={{
          headerShown: false,
          lazy: false,
          animation: 'none',
          tabBarButton: renderInstantTabButton,
          sceneStyle: { backgroundColor: THEME.background },
          tabBarStyle: {
            backgroundColor: '#111113',
            borderTopColor: THEME.border,
            borderTopWidth: 1,
            height: 62 + Math.max(insets.bottom, 6),
            paddingBottom: Math.max(insets.bottom, 8),
            paddingTop: 6,
          },
          tabBarActiveTintColor: THEME.primary,
          tabBarInactiveTintColor: THEME.mutedForeground,
          tabBarLabelStyle: {
            fontSize: 10,
            fontWeight: '500',
            marginTop: 2,
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Beranda',
            tabBarIcon: ({ color, size }) => (
              <Home size={size - 2} color={color} strokeWidth={1.8} />
            ),
          }}
        />
        <Tabs.Screen
          name="analytics"
          options={{
            title: 'Laporan',
            tabBarIcon: ({ color, size }) => (
              <BarChart3 size={size - 2} color={color} strokeWidth={1.8} />
            ),
          }}
        />
        <Tabs.Screen
          name="budget"
          options={{
            title: 'Budget',
            tabBarIcon: ({ color, size }) => (
              <Target size={size - 2} color={color} strokeWidth={1.8} />
            ),
          }}
        />
        <Tabs.Screen
          name="wallets"
          options={{
            title: 'Dompet',
            tabBarIcon: ({ color, size }) => (
              <Wallet size={size - 2} color={color} strokeWidth={1.8} />
            ),
          }}
        />
      </Tabs>

      {/* Thumb-Zone Floating Action Button (+) for < 5s Quick Entry */}
      {Platform.OS === 'android' ? (
        <View style={[styles.fabWrapper, { bottom: fabBottom }]}>
          <Pressable
            onPress={openQuickEntry}
            android_ripple={FAB_RIPPLE}
            accessibilityRole="button"
            accessibilityLabel="Catat Transaksi Cepat"
            style={styles.fab}
          >
            <Plus size={26} color={THEME.primaryForeground} strokeWidth={2.4} />
          </Pressable>
        </View>
      ) : (
        <TouchableOpacity
          onPress={openQuickEntry}
          activeOpacity={0.78}
          delayPressIn={0}
          accessibilityRole="button"
          accessibilityLabel="Catat Transaksi Cepat"
          style={[styles.fabWrapper, styles.fab, { bottom: fabBottom }]}
        >
          <Plus size={26} color={THEME.primaryForeground} strokeWidth={2.4} />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.background,
  },
  fabWrapper: {
    position: 'absolute',
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  fab: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: THEME.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
