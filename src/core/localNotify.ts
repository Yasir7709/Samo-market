import { Platform } from 'react-native';
import { hooks } from '../data/repo';
import type { Item } from '../data/types';

/**
 * Local notifications only (no push, no server, no paid Apple entitlement).
 * When an item goes on hold we schedule a reminder for the moment the hold ends,
 * so the person hears about it even with the app closed.
 */
const scheduled = new Map<string, string>();

export async function setupLocalNotifications() {
  if (Platform.OS === 'web') return;
  try {
    const N = await import('expo-notifications');
    N.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('holds', { name: 'Holds', importance: N.AndroidImportance.DEFAULT });
    }
    hooks.holdPlaced = async (item: Item) => {
      try {
        const perm = await N.getPermissionsAsync();
        if (!perm.granted) {
          const r = await N.requestPermissionsAsync();
          if (!r.granted) return;
        }
        const old = scheduled.get(item.id);
        if (old) await N.cancelScheduledNotificationAsync(old);
        if (!item.hold) return;
        const seconds = Math.max(5, Math.round((item.hold.until - Date.now()) / 1000));
        const id = await N.scheduleNotificationAsync({
          content: { title: 'Samorai · ساموراي', body: `${item.title.en} · ${item.title.ar}: hold ended / انتهى الحجز`, sound: true },
          trigger: { type: N.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: 'holds' },
        });
        scheduled.set(item.id, id);
      } catch {
        // notifications are optional
      }
    };
    hooks.holdCleared = async (itemId: string) => {
      const id = scheduled.get(itemId);
      if (!id) return;
      scheduled.delete(itemId);
      try {
        await N.cancelScheduledNotificationAsync(id);
      } catch {
        // ignore
      }
    };
  } catch {
    // module not available
  }
}
