/** A very light vibration for sending, holding and "Sold!" (nothing on the web or when it is not available). */
import { Platform } from 'react-native';

export function tapFeel(kind: 'light' | 'success' = 'light') {
  if (Platform.OS === 'web') return;
  import('expo-haptics').then((H) => {
    if (kind === 'success') H.notificationAsync(H.NotificationFeedbackType.Success).catch(() => {});
    else H.impactAsync(H.ImpactFeedbackStyle.Light).catch(() => {});
  }, () => {});
}
