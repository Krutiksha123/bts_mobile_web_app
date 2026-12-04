import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Platform } from 'react-native';
import { http } from './api';

let registered: string | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

/**
 * Registers this phone's Firebase (FCM) token with the API so the server can push
 * notifications. Needs google-services.json in the Android build (see docs/PUSH.md);
 * without it, or on the web, this quietly does nothing and in-app notifications still work.
 */
export async function registerForPush(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync('default', { name: 'Updates', importance: Notifications.AndroidImportance.DEFAULT });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const { data } = await Notifications.getDevicePushTokenAsync();
    const token = String(data);
    if (token === registered) return;
    await http.post('/notifications/devices', { token, platform: 'android' });
    registered = token;
  } catch {
    // Push is optional (e.g. no Firebase config in this build).
  }
}

export async function unregisterPush(): Promise<void> {
  if (!registered) return;
  const token = registered;
  registered = null;
  await http.del(`/notifications/devices/${encodeURIComponent(token)}`).catch(() => undefined);
}

/** Opens the screen a tapped notification points to, when the app has one. */
export function listenForTaps(): () => void {
  if (Platform.OS === 'web') return () => undefined;
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const link = r.notification.request.content.data?.link;
    if (typeof link !== 'string') return;
    const m = link.match(/^\/(tasks|kpi|performance)\/([\w-]+)$/);
    if (m) router.push((m[1] === 'tasks' ? `/task/${m[2]}` : m[1] === 'kpi' ? `/kpi/${m[2]}` : `/review/${m[2]}`) as never);
  });
  return () => sub.remove();
}
