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
import { isServer } from './data/mode';
import { initServer } from './data/server/auth';
import { C, useTheme } from './theme';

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

  const forcedW = Platform.OS === "web" && typeof window !== "undefined" ? Number(new URLSearchParams(window.location.search).get("w")) || 0 : 0;
  const webW = forcedW || Math.min(width, 520);
  const preview = Platform.OS === 'web' && width >= 1000 && !(typeof window !== 'undefined' && window.location.search.includes('single'));
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <SafeAreaProvider>
      <StatusBar style={C.dark ? 'light' : 'dark'} />
      {preview ? (
        <WebPreview />
      ) : Platform.OS === 'web' ? (
        <View style={{ flex: 1, alignItems: forcedW ? 'flex-start' : 'center', backgroundColor: C.dark ? '#0B0C09' : '#E9EBE4' }}>
          <View style={{ flex: 1, width: webW }}>
            <PhoneApp instanceId="phone" width={webW} />
          </View>
        </View>
      ) : (
        <PhoneApp instanceId="phone" width={width} />
      )}
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
