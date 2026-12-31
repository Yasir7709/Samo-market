import React, { type ReactNode } from 'react';
import { View } from 'react-native';
import { C } from '../theme';
import { desktopWeb } from './desktop';

const authHeights: Record<string, number> = {
  welcome: 560, loginGate: 440, emailAuth: 560, otp: 580, signup: 740,
  completeProfile: 700, verifyCode: 560, checkEmail: 560,
  forgotPassword: 480, newPassword: 480, changeEmail: 520, changePassword: 540,
};
const contentWidths: Record<string, number> = {
  me: 760, sellerProfile: 900, editProfile: 680, addPhone: 680,
  saved: 1120, savedSearches: 820, notices: 860, notifSettings: 720,
  postEdit: 860, myPost: 980, myPosts: 1200, purchases: 1000,
  help: 760, contactUs: 760, settings: 760, privacy: 850, terms: 850,
};

export function DesktopPage({ width, name, children }: { width: number; name: string; children: ReactNode }) {
  const authHeight = authHeights[name];
  const contentWidth = contentWidths[name];
  if (!desktopWeb(width) || (!authHeight && !contentWidth)) return <>{children}</>;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: authHeight ? 'center' : 'flex-start', padding: 24, backgroundColor: C.tab }}>
      <View nativeID={authHeight ? 'desktop-auth-panel' : 'desktop-content-panel'} style={{
        flex: 1, width: '100%', maxWidth: authHeight ? 460 : contentWidth,
        maxHeight: authHeight || undefined, backgroundColor: C.bg, borderRadius: 16,
        borderWidth: 1, borderColor: C.border, overflow: 'hidden',
      }}>
        {children}
      </View>
    </View>
  );
}
