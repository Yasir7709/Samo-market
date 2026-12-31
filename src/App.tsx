import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { I18nManager, Platform, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { setupLocalNotifications } from './core/localNotify';
import { PhoneApp } from './core/PhoneApp';
import { WebPreview } from './core/WebPreview';
import { repo } from './data/repo';
import { dataMode, isServer } from './data/mode';
import { initServer } from './data/server/auth';
import { C, useTheme } from './theme';
import { PUBLIC_SITE, previewQuery, previewSearch, WEB_BUILD_ID } from './core/site';
import { startWebPage, useWebViewportHeight } from './core/web';

// Website: clean the address bar after loading a new version, and check for newer versions (nothing in the apps).
if (Platform.OS === 'web') {
  startWebPage();
  // Read-only facts for the website tests (no data, no switches).
  try { (window as any).__vmInfo = { publicSite: PUBLIC_SITE, mode: dataMode(), build: WEB_BUILD_ID }; } catch { /* no window */ }
}

// The app flips its own layout for Arabic, so keep the system from flipping it a second time.
try {
  I18nManager.allowRTL(false);
  I18nManager.forceRTL(false);
  I18nManager.swapLeftAndRightInRTL(false);
} catch {
  // web
}

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function App() {
  const [fontsLoaded] = useFonts({
    Plex400: require('../assets/fonts/IBMPlexSansArabic_400Regular.ttf'),
    Plex500: require('../assets/fonts/IBMPlexSansArabic_500Medium.ttf'),
    Plex600: require('../assets/fonts/IBMPlexSansArabic_600SemiBold.ttf'),
    Plex700: require('../assets/fonts/IBMPlexSansArabic_700Bold.ttf'),
  });
  const [dataReady, setDataReady] = useState(false);
  const { width } = useWindowDimensions();
  // Website: the app is as high as the visible part of the page (smaller while the keyboard is open).
  const webH = useWebViewportHeight();
  // Light / Dark / System: the whole app draws again with the new colours (pages, typed text and places stay).
  useTheme();

  useEffect(() => {
    if (isServer()) {
      // Real accounts and data on Supabase. The app shows its own loading screen while it checks the login.
      initServer().catch(() => {});
      setDataReady(true);
    } else repo.load().finally(() => setDataReady(true));
    setupLocalNotifications();
  }, []);

  const ready = fontsLoaded && dataReady;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  // ?w= and ?single are preview switches for this computer only (empty on the public website).
  const forcedW = Platform.OS === 'web' ? Number(previewQuery().get('w')) || 0 : 0;
  const webW = forcedW || (PUBLIC_SITE && width >= 768 ? width : Math.min(width, 520));
  // The three-phone demo preview: only on this computer, never on the public website (PCs get the real app, centred).
  const preview = Platform.OS === 'web' && !PUBLIC_SITE && width >= 1000 && !previewSearch().includes('single');
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <StatusBar style={C.dark ? 'light' : 'dark'} />
      {preview ? (
        <WebPreview />
      ) : Platform.OS === 'web' ? (
        <View style={[{ alignItems: forcedW ? 'flex-start' : 'center', backgroundColor: C.dark ? '#0B0C09' : '#E9EBE4' }, webH ? { height: webH, flexGrow: 0, flexShrink: 0 } : { flex: 1 }]}>
          <View style={{ flex: 1, width: webW, overflow: 'hidden', ...(width > webW ? { borderLeftWidth: 1, borderRightWidth: 1, borderColor: C.dark ? '#22251E' : '#D9DCD2' } : null) }}>
            <PhoneApp instanceId="phone" width={webW} height={webH ?? undefined} />
          </View>
        </View>
      ) : (
        <PhoneApp instanceId="phone" width={width} />
      )}
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
