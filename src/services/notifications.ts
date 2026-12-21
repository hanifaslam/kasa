import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { formatIDR } from '@/lib/format';
import { getSupabaseClient } from '@/services/cloudSync';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function scheduleBillReminder(params: {
  title: string;
  amount: number;
  dueDateISO: string;
}): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  try {
    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return null;

    const targetDate = new Date(params.dueDateISO);
    if (Number.isNaN(targetDate.getTime())) return null;

    // Schedule at 09:00 local time on due date (or 1 minute from now if already today/past)
    targetDate.setHours(9, 0, 0, 0);
    const now = Date.now();
    const triggerDate =
      targetDate.getTime() > now + 60_000
        ? targetDate
        : new Date(now + 60_000);

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: `Pengingat Tagihan: ${params.title}`,
        body: `Jatuh tempo hari ini sebesar ${formatIDR(params.amount)}. Jangan lupa catat di Kasa.`,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: triggerDate,
      },
    });

    return id;
  } catch {
    return null;
  }
}

export async function cancelBillReminder(notificationId?: string | null): Promise<void> {
  if (!notificationId || Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Ignore cancellation failures silently
  }
}

let lastRegisteredToken: string | null = null;

/**
 * Registers this device's Expo Push Token and stores it in Supabase `user_push_tokens`.
 * Skips silently in Expo Go (unsupported since SDK 53+) or when permissions/FCM are absent.
 */
export async function registerAndSyncPushToken(userId: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  if (Constants.appOwnership === 'expo') return null;

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('transactions', {
        name: 'Catatan Transaksi Otomatis',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 200, 150, 200],
        lightColor: '#4ADE80',
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return null;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (!projectId) return null;

    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenData.data;
    if (!token || token === lastRegisteredToken) return token;

    const client = getSupabaseClient();
    if (!client) return token;

    const { error } = await client.from('user_push_tokens').upsert(
      {
        token,
        user_id: userId,
        platform: Platform.OS,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'token' }
    );
    if (!error) {
      lastRegisteredToken = token;
    }
    return token;
  } catch {
    return null;
  }
}
