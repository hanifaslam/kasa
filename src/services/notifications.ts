import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { formatIDR } from '@/lib/format';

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
