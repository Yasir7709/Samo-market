import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { repo } from '../data/repo';
import { C, F } from '../theme';
import { Mark } from '../ui/kit';
import { PhoneApp } from './PhoneApp';

const W = 390;
const H = 844;

/** Web preview: Buyer, Seller and Store phones side by side, all sharing the same data. */
export function WebPreview() {
  const [gen, setGen] = useState(0);
  const phones: { role: string; title: string }[] = [
    { role: 'u_user1', title: 'User 1 · المستخدم 1' },
    { role: 'u_user2', title: 'User 2 · المستخدم 2' },
    { role: 'u_barber', title: 'Barber owner · صاحب الحلاقة' },
  ];
  return (
    <View style={{ flex: 1, backgroundColor: '#E6E4D6' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 14 }}>
        <Mark size={30} />
        <Text style={{ fontFamily: F.bold, fontSize: 20, color: C.ink }}>Village Marketplace · سوق القرية</Text>
        <Text style={{ fontFamily: F.regular, fontSize: 14, color: C.sub, flex: 1 }}>
          Web preview (demo). Three phones share the same data. Admin: profile, then Admin.
        </Text>
        <Pressable
          onPress={() => {
            repo.reset();
            setGen((g) => g + 1);
          }}
          style={{ backgroundColor: C.ink, borderRadius: 10, paddingHorizontal: 16, height: 40, justifyContent: 'center' }}
        >
          <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.white }}>Reset demo data</Text>
        </Pressable>
      </View>
      <ScrollView horizontal contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 24, gap: 24, flexGrow: 1, justifyContent: 'center' }}>
        {phones.map((p) => (
          <View key={`${p.role}-${gen}`} style={{ alignItems: 'center', gap: 8 }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 14, color: C.sub }}>{p.title}</Text>
            <View style={{ width: W + 16, height: H + 16, borderRadius: 34, overflow: 'hidden', backgroundColor: C.bg, borderWidth: 8, borderColor: '#2E3524' }}>
              <SafeAreaProvider initialMetrics={{ insets: { top: 0, left: 0, right: 0, bottom: 0 }, frame: { x: 0, y: 0, width: W, height: H } }}>
                <PhoneApp instanceId={`web-${p.role}-${gen}`} preset={p.role} width={W} />
              </SafeAreaProvider>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
