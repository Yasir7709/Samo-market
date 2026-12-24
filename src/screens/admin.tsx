import React from 'react';
import { View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { feeTotals, repo, useDB } from '../data/repo';
import { ago, areaName } from '../i18n';
import { C } from '../theme';
import { Btn, Card, ChipRow, Chip, Empty, Header, KV, MoneyCard, Pic, Screen, SectionTitle, Stepper, T } from '../ui/kit';
import type { ScreenProps } from './registry';
import { ItemRow, statusLabel } from './shared';

const HOLD_OPTIONS = [15, 30, 60, 120, 240, 1440];

function SettingRow({ title, sub, value, min, max, step = 1, onChange }: { title: string; sub: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <T size={15} w="s">
          {title}
        </T>
        <T size={13} color={C.sub}>
          {sub}
        </T>
      </View>
      <Stepper value={Math.round(value / step)} min={Math.round(min / step)} max={Math.round(max / step)} onChange={(n) => onChange(n * step)} />
    </View>
  );
}

export function AdminOverview(_: ScreenProps) {
  const L = useL();
  const db = useDB();
  const f = feeTotals(db);
  const st = db.settings;
  const holdLabel = (m: number) => (m < 60 ? L.t('mins', { n: m }) : L.t('hours', { n: m / 60 }));
  const recent = [
    ...db.sales.map((x) => ({ at: x.at, title: L.tr(db.items.find((i) => i.id === x.itemId)?.title), amount: x.price, fee: x.fee, rate: x.feeRate })),
    ...db.orders.filter((o) => o.status === 'completed').map((o) => ({ at: o.updatedAt, title: L.tr(db.stores.find((x) => x.id === o.storeId)?.name), amount: o.total, fee: o.fee, rate: o.feeRate })),
  ].sort((x, y) => y.at - x.at).slice(0, 12);
  return (
    <Screen header={<Header title={L.t('tOverview')} sub={L.t('admin')} />}>
      <MoneyCard label={L.t('feesEarned')} amount={L.m(f.total)} rows={[
        { k: L.t('itemFeesLbl', { r: L.pct(st.sellFee) }), v: L.m(f.itemFees) },
        { k: L.t('feeAppLbl', { r: L.pct(st.storeFee) }), v: L.m(f.storeFees) },
      ]} />
      <SectionTitle title={L.t('allSales')} />
      <Card>
        <KV k={`${L.t('usedItems')} (${f.itemCount})`} v={L.m(f.itemSales)} />
        <KV k={`${L.t('storeOrdersLbl')} (${f.storeCount})`} v={L.m(f.storeSales)} />
        <KV k={L.t('paidBySellers')} v={L.m(f.paid)} sub />
        <KV k={L.t('stillOwed')} v={L.m(f.owed)} sub />
        {f.credit ? <KV k={L.t('creditsLbl')} v={L.m(f.credit)} sub /> : null}
        <KV k={`${L.t('blockedSellers')} (${f.blocked.length})`} v={f.blocked.map((u) => L.tr(repo.user(u)?.name)).join(L.rtl ? '، ' : ', ') || '—'} sub />
      </Card>
      <SectionTitle title={L.t('feeSettings')} />
      <Card>
        <SettingRow title={L.t('feeSetting')} sub={L.pct(st.sellFee)} value={st.sellFee} min={0} max={20} onChange={(n) => repo.setSettings({ sellFee: n })} />
        <SettingRow title={L.t('payAtSetting')} sub={L.m(st.payAt)} value={st.payAt} min={1} max={500} onChange={(n) => repo.setSettings({ payAt: n })} />
        <SettingRow title={L.t('blockSetting')} sub={L.t('daysN', { n: st.blockDays })} value={st.blockDays} min={1} max={60} onChange={(n) => repo.setSettings({ blockDays: n })} />
        <SettingRow title={L.t('storeFee')} sub={L.t('feeAppLbl', { r: L.pct(st.storeFee) })} value={st.storeFee} min={0} max={30} onChange={(n) => repo.setSettings({ storeFee: n })} />
        <T size={15} w="s" style={{ marginTop: 10, marginBottom: 8 }}>
          {L.t('holdTime')}
        </T>
        <ChipRow pad={16}>
          {HOLD_OPTIONS.map((m) => (
            <Chip key={m} title={holdLabel(m)} selected={st.holdMinutes === m} onPress={() => repo.setSettings({ holdMinutes: m })} />
          ))}
        </ChipRow>
      </Card>
      <SectionTitle title={L.t('recentSales')} />
      {recent.map((r, i) => (
        <View key={i} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <T size={15} w="s">
            {r.title}
          </T>
          <T size={13} color={C.sub}>
            {L.m(r.amount)} · {L.t('feeAppLbl', { r: L.pct(r.rate) })}: {L.m(r.fee)} · {ago(r.at, L.lang)}
          </T>
        </View>
      ))}
    </Screen>
  );
}

export function AdminStores(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  return (
    <Screen header={<Header title={L.t('tStores')} sub={L.t('admin')} />}>
      {db.stores.map((s) => (
        <Card key={s.id} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
            <Pic pic={s.cover} w={64} h={64} radius={10} />
            <View style={{ flex: 1 }}>
              <T size={16} w="s">
                {L.tr(s.name)}
              </T>
              <T size={13} color={C.sub}>
                {areaName(s.area, L.lang)} · {s.approval === 'approved' ? L.t('approved') : s.approval === 'pending' ? L.t('pending') : L.t('storeRejected')}
              </T>
            </View>
          </View>
          {s.approval !== 'approved' ? (
            <View style={{ flexDirection: L.row, gap: 10, marginTop: 12 }}>
              {s.approval === 'pending' ? <Btn flex small v="outline" title={L.t('reject')} onPress={() => repo.setStoreApproval(s.id, 'rejected')} /> : null}
              <Btn flex small title={L.t('approve')} onPress={() => { repo.setStoreApproval(s.id, 'approved'); app.toast(`${L.tr(s.name)}: ${L.t('approved')}`); }} />
            </View>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}

export function AdminPosts(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const open = db.reports.filter((r) => r.status === 'open');
  const posts = db.items.filter((x) => x.status !== 'removed');
  return (
    <Screen header={<Header title={L.t('tPostsAdmin')} sub={L.t('admin')} />}>
      <SalesToCheck />
      <SectionTitle title={`${L.t('reports')} (${open.length})`} style={{ marginTop: 4 }} />
      {open.length ? open.map((r) => {
        const it = db.items.find((x) => x.id === r.itemId);
        if (!it) return null;
        return (
          <Card key={r.id} style={{ marginBottom: 12 }}>
            <ItemRow pic={it.photos[0]} title={L.tr(it.title)} line={L.t(r.reason as any)} line2={`${L.t('reportedBy', { b: L.tr(repo.user(r.by)?.name) })} · ${ago(r.at, L.lang)}`} onPress={() => app.push('item', { itemId: it.id })} />
            <View style={{ flexDirection: L.row, gap: 10, marginTop: 10 }}>
              <Btn flex small v="outline" title={L.t('dismiss')} onPress={() => repo.dismissReport(r.id)} />
              <Btn flex small v="red" title={L.t('removePost')} onPress={() => { repo.adminRemoveItem(it.id); app.toast(L.t('postRemovedAdmin')); }} />
            </View>
          </Card>
        );
      }) : <T color={C.sub}>{L.t('noReports')}</T>}
      <SectionTitle title={`${L.t('allPosts')} (${posts.length})`} />
      {posts.length ? posts.map((it) => (
        <ItemRow key={it.id} pic={it.photos[0]} title={L.tr(it.title)} onPress={() => app.push('item', { itemId: it.id })}
          line={<T size={15} w="b" color={C.red}>{L.m(it.price)}</T>} line2={`${L.tr(repo.user(it.sellerId)?.name)} · ${areaName(it.area, L.lang)}`} tag={statusLabel(it, L)}
          right={<Btn small v="outline" title={L.t('remove')} onPress={() => { repo.adminRemoveItem(it.id); app.toast(L.t('postRemovedAdmin')); }} />} />
      )) : <Empty text={L.t('noneHere')} />}
    </Screen>
  );
}

function SalesToCheck() {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const flagged = db.sales.filter((x) => x.flagged);
  const changed = db.sales.filter((x) => x.history.length && !x.flagged);
  const status = (b: string) => (b === 'denied' ? L.t('bsDenied') : b === 'kept' ? L.t('bsKept') : b === 'claimed' ? L.t('bsClaimed', { p: '' }) : b);
  const card = (x: (typeof db.sales)[number]) => {
    const it = db.items.find((i) => i.id === x.itemId);
    return (
      <Card key={x.id} style={{ marginBottom: 12 }}>
        <ItemRow pic={it?.photos[0] ?? ''} title={L.tr(it?.title)} onPress={() => app.push('sold', { saleId: x.id })}
          line={<T size={15} w="b" color={C.red}>{L.m(x.price)}</T>}
          line2={`${L.tr(repo.user(x.sellerId)?.name)} → ${x.buyerId ? L.tr(repo.user(x.buyerId)?.name) : L.t('someoneElse')}${x.flagged ? ' · ' + status(x.buyerStatus) : ''}${x.buyerClaim ? ' · ' + L.t('bsClaimed', { p: L.m(x.buyerClaim) }) : ''}`} />
        {x.history.length ? (
          <View style={{ marginTop: 8 }}>
            <T size={14} w="s">
              {L.t('priceHistory')}
            </T>
            {x.history.map((h, i) => (
              <T key={i} size={13} color={C.sub}>
                {ago(h.at, L.lang)} · {h.by === 'buyer' ? L.t('byBuyer') : L.t('bySeller')}: {L.m(h.from)} → {L.m(h.to)} ({L.m(h.feeFrom)} → {L.m(h.feeTo)})
              </T>
            ))}
          </View>
        ) : null}
      </Card>
    );
  };
  return (
    <View>
      <SectionTitle title={`${L.t('salesToCheck')} (${flagged.length})`} style={{ marginTop: 4 }} />
      {flagged.length ? flagged.map(card) : <T color={C.sub}>{L.t('noSalesToCheck')}</T>}
      {changed.length ? (
        <>
          <SectionTitle title={L.t('priceHistory')} />
          {changed.map(card)}
        </>
      ) : null}
    </View>
  );
}
