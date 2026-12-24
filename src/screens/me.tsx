import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { repo, useDB } from '../data/repo';
import { DEMO_IDS } from '../data/seed';
import type { Role } from '../data/types';
import { ago, areaName } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Avatar, Btn, Card, Chip, Choice, Empty, Gap, Header, Radio, Screen, SectionTitle, SelectField, SwitchRow, T } from '../ui/kit';
import { firstTabOf } from './auth';
import type { ScreenProps } from './registry';
import { AreaSheet } from './shared';
import { BalanceBlock, PayBalanceSheet } from './seller';

export function Me(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [areaOpen, setAreaOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const s = app.session;
  const u = repo.user(s.userId!);
  const roles: Role[] = s.demo ? ['buyer', 'seller', 'store', 'admin'] : ['buyer', 'seller', 'store'];
  const subs: Record<Role, string> = { buyer: L.t('buyerSub'), seller: L.t('sellerSub'), store: L.t('storeSub'), admin: L.t('demoOnly') };
  const myNotices = db.notices.filter((n) => n.userId === s.userId).length;
  const switchRole = (r: Role) => {
    if (r === s.role) return;
    if (s.demo) {
      const id = DEMO_IDS[r];
      const du = repo.user(id)!;
      app.setSession({ userId: id, role: r, area: du.area });
    } else {
      app.setSession({ role: r });
    }
    app.resetTo(firstTabOf(r));
    app.toast(L.t('switchedTo', { r: L.t(r) }));
  };
  return (
    <Screen header={<Header title={L.t('profile')} />}>
      <Card>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 14 }}>
          <Avatar name={L.tr(u?.name)} size={52} />
          <View style={{ flex: 1 }}>
            <T size={18} w="b">
              {L.tr(u?.name)}
            </T>
            <T size={14} color={C.sub}>
              <T ltr size={14} color={C.sub}>{'\u200E' + (u?.phone ?? '') + '\u200E'}</T> · {L.t(s.role)}
            </T>
          </View>
        </View>
      </Card>

      {s.role === 'seller' || db.ledger.some((l) => l.userId === s.userId) ? (
        <>
          <SectionTitle title={L.t('seeBalance')} />
          <BalanceBlock onPay={() => setPayOpen(true)} />
        </>
      ) : null}

      <SectionTitle title={L.t('useAs')} />
      {s.demo ? (
        <T size={13} color={C.sub} style={{ marginBottom: 10 }}>
          {L.t('demoSwitchHint')}
        </T>
      ) : null}
      <View style={{ gap: 10 }}>
        {roles.map((r) => (
          <Choice key={r} title={L.t(r)} sub={subs[r]} selected={s.role === r} check={false} right={<Radio on={s.role === r} />} onPress={() => switchRole(r)} />
        ))}
      </View>

      <SectionTitle title={L.t('language')} />
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Chip title="العربية" selected={s.lang === 'ar'} onPress={() => app.setSession({ lang: 'ar' })} style={{ flex: 1 }} />
        <Chip title="English" selected={s.lang === 'en'} onPress={() => app.setSession({ lang: 'en' })} style={{ flex: 1 }} />
      </View>

      <View style={{ marginTop: 20 }}>
        <SelectField label={L.t('myArea')} value={areaName(s.area, L.lang)} onPress={() => setAreaOpen(true)} />
      </View>

      <Pressable onPress={() => app.push('notices')} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, marginTop: 20, backgroundColor: C.card, borderRadius: 12, padding: 16 }}>
        <Icon name="bell" />
        <View style={{ flex: 1 }}>
          <T size={16} w="s">
            {L.t('notifications')} ({myNotices})
          </T>
        </View>
        <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
      </Pressable>

      <Card style={{ marginTop: 20 }}>
        <SwitchRow title={L.t('sound')} on={s.sound} onChange={(v) => app.setSession({ sound: v })} />
        <SwitchRow title={L.t('demoMode')} sub={L.t('demoModeSub')} on={s.demo} onChange={(v) => {
          if (!v && s.role === 'admin') {
            app.setSession({ demo: v, role: 'buyer', userId: DEMO_IDS.buyer });
            app.resetTo('home');
          } else app.setSession({ demo: v });
        }} />
      </Card>

      {s.demo ? (
        <View style={{ marginTop: 16, gap: 10 }}>
          <T size={13} w="s" color={C.red}>
            {L.t('demoOnly')}
          </T>
          <Btn v="outline" title={L.t('resetDemo')} onPress={() => { repo.reset(); app.setSession({ seen: repo.get().notices.map((n) => n.id) }); app.resetTo(firstTabOf(s.role)); app.toast(L.t('resetDone')); }} />
        </View>
      ) : null}

      <Btn v="ghost" title={L.t('signOut')} style={{ marginTop: 12 }} onPress={() => { app.setSession({ userId: null }); app.resetTo(); app.replace('welcome'); }} />
      <T size={12} color={C.sub} center>
        {L.t('version')}
      </T>
      <Gap h={10} />
      <AreaSheet visible={areaOpen} value={s.area} onPick={(a) => app.setSession({ area: a })} onClose={() => setAreaOpen(false)} />
      <PayBalanceSheet visible={payOpen} onClose={() => setPayOpen(false)} />
    </Screen>
  );
}

export function Notices(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const list = db.notices.filter((n) => n.userId === app.session.userId).slice().reverse();
  return (
    <Screen header={<Header title={L.t('notifications')} />}>
      {list.length ? list.map((n) => (
        <Pressable key={n.id} onPress={() => app.openLink(n.link)} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <T size={15}>{L.tr(n.text)}</T>
          <T size={12} color={C.sub}>
            {ago(n.at, L.lang)}
          </T>
        </Pressable>
      )) : <Empty text={L.t('noNotices')} icon="bell" />}
    </Screen>
  );
}
