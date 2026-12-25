/** What a ticket adds automatically (and the person is told): app version, phone model, system version. Nothing else. */
import { Platform } from 'react-native';

const appJson = require('../../app.json');

export function deviceInfo(): { appVersion: string; device: string; os: string } {
  const appVersion = String(appJson?.expo?.version ?? '1.0.0');
  let device = '';
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const D = require('expo-device');
    device = [D.manufacturer, D.modelName].filter(Boolean).join(' ') || '';
  } catch {
    device = '';
  }
  const osName = Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : 'Web';
  return { appVersion, device: device || osName, os: `${osName} ${String(Platform.Version ?? '')}`.trim() };
}
