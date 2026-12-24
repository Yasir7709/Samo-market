import React, { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { repo } from '../data/repo';
import { DEMO_IDS } from '../data/seed';
import type { AreaId, Lang, Role } from '../data/types';
import { AREAS, normalizeDigits } from '../i18n';
import { C, PAD } from '../theme';
import { Btn, Choice, Field, Gap, Header, Logo, Notice, Pic, Radio, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';

function PhotoStrip({ pics }: { pics: string[] }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, gap: 6, paddingHorizontal: 6, paddingTop: 6 }}>
      {pics.map((p, i) => (
        <View key={i} style={{ flex: 1 }}>
          <Pic pic={p} w="100%" h={122} radius={12} />
        </View>
      ))}
    </View>
  );
}

export function LangRow() {
  const app = useApp();
  const L = useL();
  const opts: { id: Lang; name: string }[] = [
    { id: 'ar', name: 'العربية' },
    { id: 'en', name: 'English' },
  ];
  return (
    <View style={{ flexDirection: L.row, justifyContent: 'center', gap: 24, paddingVertical: 14 }}>
      {opts.map((o) => (
        <Pressable key={o.id} onPress={() => app.setSession({ lang: o.id })} hitSlop={10}>
          <T size={16} w={app.session.lang === o.id ? 'b' : 'r'} color={app.session.lang === o.id ? C.red : C.ink}>
            {o.name}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

const STRIP = ['art:sofa', 'art:cake', 'art:bike'];

export function Welcome(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [phone, setPhone] = useState('');
  const digits = normalizeDigits(phone).replace(/\D/g, '');
  const ok = digits.length >= 9;
  const demoLogin = (role: Role) => {
    const id = DEMO_IDS[role];
    const u = repo.user(id)!;
    app.setSession({ userId: id, role, area: u.area, seen: repo.get().notices.map((n) => n.id) });
    app.resetTo(firstTabOf(role));
  };
  return (
    <Screen
      pad={false}
      footer={
        <View>
          <Btn title={L.t('continue')} disabled={!ok} onPress={() => app.push('otp', { phone: `+966 ${digits.slice(-9)}` })} />
          <LangRow />
        </View>
      }
    >
      <PhotoStrip pics={STRIP} />
      <View style={{ paddingHorizontal: PAD, paddingTop: 24 }}>
        <Logo />
        <T size={28} w="b" style={{ marginTop: 18 }}>
          {L.t('welcomeTitle')}
        </T>
        <T size={16} color={C.sub} style={{ marginTop: 6 }}>
          {L.t('welcomeSub')}
        </T>
        <Gap h={22} />
        <Field label={L.t('phoneLabel')} value={phone} onChangeText={(s) => setPhone(normalizeDigits(s).replace(/[^\d ]/g, ''))} keyboardType="phone-pad" placeholder="5X XXX XXXX" prefix="+966" dir="ltr" maxLength={12} />
        <T size={13} color={C.sub} style={{ marginTop: 6 }}>
          {L.t('phoneHint')}
        </T>
        {app.session.demo ? (
          <View style={{ marginTop: 26 }}>
            <T size={16} w="b">
              {L.t('demoAccounts')}
            </T>
            <T size={13} color={C.sub}>
              {L.t('demoAccountsHint')}
            </T>
            <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              {(['buyer', 'seller', 'store', 'admin'] as Role[]).map((r) => (
                <Btn key={r} small v="outline" title={L.t(r)} onPress={() => demoLogin(r)} style={{ minWidth: 90 }} />
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

export function firstTabOf(role: Role) {
  return role === 'buyer' ? 'home' : role === 'seller' ? 'posts' : role === 'store' ? 'dashboard' : 'overview';
}

export function Otp({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [code, setCode] = useState('');
  const ref = useRef<TextInput>(null);
  const verify = () => {
    if (code !== '123456') {
      app.toast(L.t('codeWrong'));
      return;
    }
    const existing = repo.findUserByPhone(params.phone);
    if (existing) {
      app.setSession({ userId: existing.id, role: existing.role, area: existing.area, seen: repo.get().notices.map((n) => n.id) });
      app.resetTo(firstTabOf(existing.role));
      return;
    }
    app.setSession({ pendingPhone: params.phone });
    app.push('role');
  };
  return (
    <Screen header={<Header title="" />} footer={<Btn title={L.t('verify')} disabled={code.length !== 6} onPress={verify} />}>
      <T size={28} w="b">
        {L.t('codeTitle')}
      </T>
      <T size={16} color={C.sub} style={{ marginTop: 6 }}>
        {L.t('codeSub')} <T ltr size={16} w="s">{'\u200E' + params.phone + '\u200E'}</T>
      </T>
      <Gap h={24} />
      <Pressable onPress={() => ref.current?.focus()} style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <View key={i} style={{ width: 46, height: 56, borderRadius: 10, backgroundColor: C.card, borderWidth: i === code.length ? 1.5 : 1, borderColor: i === code.length ? C.red : C.border, alignItems: 'center', justifyContent: 'center' }}>
            <T size={24} w="b" center>
              {code[i] ?? ''}
            </T>
          </View>
        ))}
      </Pressable>
      <TextInput
        ref={ref}
        value={code}
        onChangeText={(s) => setCode(normalizeDigits(s).replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoFocus
        maxLength={6}
        textContentType="oneTimeCode"
        style={{ position: 'absolute', opacity: 0, height: 1, width: 1 }}
      />
      <Gap h={20} />
      {app.session.demo ? <Notice text={L.t('codeDemo')} /> : null}
    </Screen>
  );
}

export function RolePick(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [role, setRole] = useState<Role>('buyer');
  const opts: { id: Role; sub: 'buyerSub' | 'sellerSub' | 'storeSub' }[] = [
    { id: 'buyer', sub: 'buyerSub' },
    { id: 'seller', sub: 'sellerSub' },
    { id: 'store', sub: 'storeSub' },
  ];
  return (
    <Screen
      pad={false}
      footer={
        <View>
          <Btn title={L.t('continue')} onPress={() => { app.setSession({ role }); app.push('area'); }} />
          <LangRow />
        </View>
      }
    >
      <PhotoStrip pics={STRIP} />
      <View style={{ paddingHorizontal: PAD, paddingTop: 24 }}>
        <Logo />
        <T size={26} w="b" style={{ marginTop: 18 }}>
          {L.t('roleTitle')}
        </T>
        <T size={16} color={C.sub} style={{ marginTop: 4 }}>
          {L.t('roleSub')}
        </T>
        <View style={{ gap: 12, marginTop: 22 }}>
          {opts.map((o) => (
            <Choice key={o.id} title={L.t(o.id)} sub={L.t(o.sub)} selected={role === o.id} check={false} onPress={() => setRole(o.id)} right={<Radio on={role === o.id} />} style={{ minHeight: 84 }} />
          ))}
        </View>
      </View>
    </Screen>
  );
}

export function Area(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [area, setArea] = useState<AreaId>(app.session.area);
  const finish = () => {
    const phone = app.session.pendingPhone ?? '+966 500000000';
    const role = app.session.role;
    const id = repo.createUser(phone, area, role);
    app.setSession({ userId: id, area, pendingPhone: undefined, seen: repo.get().notices.map((n) => n.id) });
    app.resetTo(firstTabOf(role));
  };
  return (
    <Screen header={<Header title="" />} footer={<Btn title={L.t('continue')} onPress={finish} />}>
      <T size={28} w="b">
        {L.t('areaTitle')}
      </T>
      <T size={16} color={C.sub} style={{ marginTop: 4 }}>
        {L.t('areaSub')}
      </T>
      <View style={{ gap: 10, marginTop: 22 }}>
        {AREAS.map((a) => (
          <Choice key={a.id} title={L.tr(a.name)} selected={a.id === area} onPress={() => setArea(a.id)} />
        ))}
      </View>
    </Screen>
  );
}
