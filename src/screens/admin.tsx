import { clock, clockNow } from '../core/clock';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { adminLists, balanceOf, feeTotals, repo, useDB } from '../data/repo';
import type { AreaId, Store } from '../data/types';
import { ago, AREAS, areaName, clockOf, dateLabel, dayKey, timeLabel } from '../i18n';
import { C } from '../theme';
import { Btn, Card, Chip, ChipRow, Empty, Field, Header, KV, MoneyCard, Pic, Screen, SectionTitle, Stepper, SwitchRow, T } from '../ui/kit';
import { Pill } from './bits';
import { cardCosts, feeSettings, smallOrderFee } from '../data/fees';
import { PAPER_NAMES, paperRules } from '../data/papers';
import { cardName } from './payments';
import { orderTitle, refundReasonText } from './orders';
import type { ScreenProps } from './registry';
import { statusText } from './seller';
import { ItemRow } from './shared';

const HOLD_OPTIONS = [15, 30, 60, 120, 240, 1440];

function SettingRow({ title, sub, value, min, max, onChange }: { title: string; sub: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <T size={15} w="s">{title}</T>
        <T size={13} color={C.sub}>{sub}</T>
      </View>
      <Stepper value={value} min={min} max={max} onChange={onChange} />
    </View>
  );
}

export function AdminHome(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const f = feeTotals(db);
  const st = db.settings;
  const fs0 = feeSettings(st);
  const costs = cardCosts(st);
  const rules = paperRules(st);
  const me = app.session.userId!;
  const lists = adminLists(db);
  const [cat, setCat] = useState('');
  const [msg, setMsg] = useState('');
  const [area, setArea] = useState<AreaId | 'all'>('all');
  const holdLabel = (m: number) => (m < 60 ? L.t('mins', { n: m }) : L.t('hours', { n: m / 60 }));
  const name = (id: string) => repo.user(id)?.name ?? L.tr(db.stores.find((s) => s.id === id)?.name);
  return (
    <Screen header={<Header title={L.t('adminDash')} sub={L.t('admin')} />}>
      <MoneyCard label={L.t('feesEarned')} amount={L.m(f.total)} rows={[
        { k: L.t('itemFeesLbl', { r: L.pct(st.sellFee) }), v: L.m(f.itemFees) },
        { k: L.t('feeAppLbl', { r: L.pct(st.storeFee) }), v: L.m(f.storeFees) },
        { k: L.t('unpaidBalances'), v: L.m(f.owed) },
        { k: L.t('totalUserCredit'), v: L.m(f.credit) },
      ]} />
      <Card style={{ marginTop: 12 }}>
        <KV k={L.t('usersN')} v={String(db.users.filter((u) => !u.deleted).length)} />
        <KV k={L.t('storesN')} v={`${db.stores.filter((s) => s.status === 'approved').length} / ${db.stores.length}`} />
        <KV k={L.t('postsN')} v={String(db.items.filter((i) => i.status === 'active' || i.status === 'hold').length)} />
        <KV k={`${L.t('usedItems')} (${f.itemCount})`} v={L.m(f.itemSales)} />
        <KV k={`${L.t('storeOrdersLbl')} (${f.storeCount})`} v={L.m(f.storeSales)} />
        <KV k={L.t('paidBySellers')} v={L.m(f.paid)} sub />
        <KV k={L.t('blockedSellers')} v={f.blocked.map(name).join(', ') || '—'} sub />
      </Card>
      <SectionTitle title={L.t('watchLists')} />
      <Card>
        <T size={14} w="s">{L.t('quickRemovers')}</T>
        <T size={13} color={C.sub}>{Object.entries(lists.quickRemovers).map(([u, n]) => `${name(u)} (${n})`).join(', ') || '—'}</T>
        <T size={14} w="s" style={{ marginTop: 8 }}>{L.t('manyPhone')}</T>
        <T size={13} color={C.sub}>{Object.entries(lists.phone).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${name(s)} (${n})`).join(', ') || '—'}</T>
        <T size={14} w="s" style={{ marginTop: 8 }}>{L.t('manyRefunds')}</T>
        <T size={13} color={C.sub}>{Object.entries(lists.refundsBy).filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${name(s)} (${n})`).join(', ') || '—'}</T>
      </Card>
      <SectionTitle title={L.t('feeSettings')} />
      <Card>
        <SettingRow title={L.t('feeSetting')} sub={L.pct(st.sellFee)} value={st.sellFee} min={0} max={20} onChange={(n) => repo.adminSetSettings(me, { sellFee: n })} />
        <SettingRow title={L.t('storeFee')} sub={L.pct(st.storeFee)} value={st.storeFee} min={0} max={30} onChange={(n) => repo.adminSetSettings(me, { storeFee: n })} />
        <SettingRow title={L.t('payAtSetting')} sub={L.m(st.payAt)} value={st.payAt} min={1} max={500} onChange={(n) => repo.adminSetSettings(me, { payAt: n })} />
        <SettingRow title={L.t('blockSetting')} sub={L.t('daysN', { n: st.blockDays })} value={st.blockDays} min={1} max={60} onChange={(n) => repo.adminSetSettings(me, { blockDays: n })} />
        <T size={15} w="s" style={{ marginTop: 10, marginBottom: 8 }}>{L.t('holdTime')}</T>
        <ChipRow pad={16}>{HOLD_OPTIONS.map((m) => <Chip key={m} title={holdLabel(m)} selected={st.holdMinutes === m} onPress={() => repo.adminSetSettings(me, { holdMinutes: m })} />)}</ChipRow>
        <SettingRow title={L.t('answerMinutesLbl')} sub={L.t('minShort', { n: st.answerMinutes })} value={st.answerMinutes} min={2} max={60} onChange={(n) => repo.adminSetSettings(me, { answerMinutes: n })} />
      </Card>
      <SectionTitle title={L.t('smallFeeSettings')} />
      <Card>
        <SwitchRow title={L.t('smallFeeOnLbl')} sub={L.t('smallFeeInfo', { p: L.m(fs0.freeFrom) })} on={fs0.on} onChange={(v) => repo.adminSetSettings(me, { smallFeeOn: v })} />
        <SettingRow title={L.t('smallFeePctLbl')} sub={L.pct(fs0.pct)} value={fs0.pct} min={0} max={20} onChange={(n) => repo.adminSetSettings(me, { smallFeePct: n })} />
        <SettingRow title={L.t('smallFeeFreeLbl')} sub={L.m(fs0.freeFrom)} value={fs0.freeFrom} min={1} max={200} onChange={(n) => repo.adminSetSettings(me, { smallFeeFreeFrom: n })} />
        <SettingRow title={L.t('minOrderAllLbl')} sub={L.m(fs0.min)} value={fs0.min} min={0} max={100} onChange={(n) => repo.adminSetSettings(me, { minOrderAll: n })} />
        <T size={13} color={C.sub}>{[5, 8, 10, 15, 20].map((v) => `${L.m(v)} → ${L.m(smallOrderFee(st, v))}`).join(' · ')}</T>
      </Card>
      <SectionTitle title={L.t('cardCostsLbl')} />
      <Card>
        {(['mada', 'saudi', 'foreign'] as const).map((k) => {
          const c = costs[k];
          const setC = (p: Partial<{ pct: number; fixed: number }>) => repo.adminSetSettings(me, { cardCosts: { ...costs, [k]: { ...c, ...p } } });
          return (
            <View key={k}>
              <SettingRow title={L.t('cardPctLbl', { c: cardName(k, L) })} sub={`${(c.pct).toFixed(2)}%`} value={Math.round(c.pct * 4)} min={0} max={40} onChange={(n) => setC({ pct: n / 4 })} />
              <SettingRow title={L.t('cardFixedLbl', { c: cardName(k, L) })} sub={L.m(c.fixed)} value={Math.round(c.fixed * 100)} min={0} max={500} onChange={(n) => setC({ fixed: n / 100 })} />
            </View>
          );
        })}
        <SettingRow title={L.t('vatLbl')} sub={L.pct(st.cardVatPct ?? 15)} value={st.cardVatPct ?? 15} min={0} max={30} onChange={(n) => repo.adminSetSettings(me, { cardVatPct: n })} />
        <SettingRow title={L.t('releaseCostLbl')} sub={L.m(st.releaseCost ?? 0)} value={Math.round((st.releaseCost ?? 0) * 100)} min={0} max={500} onChange={(n) => repo.adminSetSettings(me, { releaseCost: n / 100 })} />
      </Card>
      <SectionTitle title={L.t('paperRulesLbl')} />
      <Card>
        {(['shop', 'home', 'self'] as const).map((k) => (
          <View key={k} style={{ marginBottom: 10 }}>
            <T size={15} w="s" style={{ marginBottom: 6 }}>{L.t(k === 'shop' ? 'bizShop' : k === 'home' ? 'bizHome' : 'bizSelf')}</T>
            <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 6 }}>
              {(['cr', 'freelance', 'family', 'balady', 'signPhoto'] as const).map((pk) => {
                const on = rules[k].includes(pk);
                return <Chip key={pk} title={L.tr(PAPER_NAMES[pk])} selected={on} onPress={() => repo.adminSetSettings(me, { paperRules: { ...rules, [k]: on ? rules[k].filter((x) => x !== pk) : [...rules[k], pk] } })} />;
              })}
            </View>
          </View>
        ))}
        <T size={15} w="s" style={{ marginBottom: 6 }}>{L.tr(PAPER_NAMES.health)}</T>
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 6 }}>
          {['bakery', 'cafe', 'restaurant', 'barber', 'salon', 'laundry', 'bodycare', 'home', 'shop', 'other'].map((t) => {
            const on = rules.healthTypes.includes(t);
            return <Chip key={t} title={L.t(('s' + t) as any)} selected={on} onPress={() => repo.adminSetSettings(me, { paperRules: { ...rules, healthTypes: on ? rules.healthTypes.filter((x) => x !== t) : [...rules.healthTypes, t] } })} />;
          })}
        </View>
      </Card>
      <SectionTitle title={L.t('demoTools')} />
      <Card>
        <T size={13} color={C.sub}>{L.t('demoToolsSub')}</T>
        <T size={16} w="b" style={{ marginTop: 8 }}>{L.t('appTime', { t: `${dateLabel(clockNow(), L.lang)} ${timeLabel(clockOf(clockNow()), L.lang)}` })}</T>
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {([['plus10m', 10 * 60000], ['plus1h', 3600000], ['plus2h', 7200000], ['plus1d', 86400000]] as const).map(([k, ms]) => (
            <Btn key={k} small v="outline" title={L.t(k)} onPress={() => { repo.moveTime(ms); app.toast(L.t('timeMoved')); }} />
          ))}
          {clock.offset() ? <Btn small v="ghost" title={L.t('realTime')} onPress={() => repo.moveTime(0)} /> : null}
        </View>
        <SwitchRow title={L.t('failCapture')} on={!!st.demoFailCapture} onChange={(v) => repo.adminSetSettings(me, { demoFailCapture: v })} />
        <SwitchRow title={L.t('failRelease')} on={!!st.demoFailRelease} onChange={(v) => repo.adminSetSettings(me, { demoFailRelease: v })} />
      </Card>
      <SectionTitle title={L.t('categories')} />
      <Card>
        <T size={14} color={C.sub}>{st.categories.map((c) => L.tr(c)).join(' · ')}</T>
        <Field style={{ marginTop: 8 }} label={L.t('addCategory')} value={cat} onChangeText={setCat} placeholder="Books / كتب" />
        <Btn small style={{ marginTop: 8 }} title={L.t('save')} disabled={!cat.includes('/')} onPress={() => { const [en, ar] = cat.split('/').map((x) => x.trim()); repo.adminSetSettings(me, { categories: [...st.categories, { en, ar }] }); setCat(''); }} />
      </Card>
      <SectionTitle title={L.t('announce')} />
      <Card>
        <ChipRow pad={16}>
          <Chip title={L.t('allAreas')} selected={area === 'all'} onPress={() => setArea('all')} />
          {AREAS.map((a) => <Chip key={a.id} title={L.tr(a.short)} selected={area === a.id} onPress={() => setArea(a.id)} />)}
        </ChipRow>
        <Field style={{ marginTop: 8 }} label={L.t('announceText')} value={msg} onChangeText={setMsg} placeholder="Market day on Friday / سوق يوم الجمعة" />
        <Btn small style={{ marginTop: 8 }} title={L.t('send')} disabled={!msg.trim()} onPress={() => { const [en, ar] = msg.split('/').map((x) => x.trim()); repo.adminAnnounce(me, area, { en, ar: ar || en }); setMsg(''); app.toast(L.t('sent')); }} />
      </Card>
      <SectionTitle title={L.t('adminLog')} />
      {db.adminLog.slice(0, 20).map((a) => (
        <View key={a.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <T size={14} w="s">{a.action}</T>
          <T size={12} color={C.sub}>{`${a.detail} · ${repo.user(a.adminId)?.name} · ${ago(a.at, L.lang)}`}</T>
        </View>
      ))}
      <Btn v="outline" style={{ marginTop: 16 }} title={L.t('usersPage')} onPress={() => app.push('adminUsers')} />
    </Screen>
  );
}

const CHECKS = ['ckLicence', 'ckPhotos', 'ckPhone', 'ckBank'] as const;
export function AdminStores(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [reason, setReason] = useState<Record<string, string>>({});
  const soon = dayKey(clockNow() + 30 * 86400000);
  const order = (s: Store) => (s.status === 'pending' ? 0 : s.status === 'changes' ? 1 : s.status === 'draft' ? 3 : 2);
  return (
    <Screen header={<Header title={L.t('tStores')} sub={L.t('admin')} />}>
      {db.stores.slice().sort((a, b) => order(a) - order(b)).map((s) => {
        const ck = s.checklist ?? {};
        const allChecked = CHECKS.every((k) => ck[k]);
        const expiring = s.licence.expiry && s.licence.expiry <= soon;
        return (
          <Card key={s.id} style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
              <Pic pic={s.cover} w={64} h={64} radius={10} />
              <View style={{ flex: 1 }}>
                <T size={16} w="s">{L.tr(s.name) || '—'}</T>
                <T size={13} color={C.sub}>{`${areaName(s.area, L.lang)} · ${repo.user(s.ownerId)?.name}`}</T>
                <Pill text={L.t(s.status === 'pending' ? 'stPending' : s.status === 'approved' ? 'stApproved' : s.status === 'changes' ? 'stChanges' : s.status === 'suspended' ? 'stSuspended' : 'stDraft')} tone={s.status === 'approved' ? 'olive' : s.status === 'suspended' ? 'brown' : 'notice'} />
              </View>
            </View>
            <T size={13} color={C.sub} style={{ marginTop: 6 }}>{`${s.licence.type.toUpperCase()} ${s.licence.number || '—'} · ${s.licence.expiry || '—'}${s.licence.vat ? ' · VAT ' + s.licence.vat : ''}`}</T>
            {expiring ? <T size={13} w="b" color={C.brown}>{L.t('licenceSoon', { d: s.licence.expiry })}</T> : null}
            {s.status === 'pending' || s.status === 'changes' ? (
              <View style={{ marginTop: 8 }}>
                <T size={14} w="s">{L.t('checklist')}</T>
                {CHECKS.map((k) => <SwitchRow key={k} title={L.t(k)} on={!!ck[k]} onChange={(v) => repo.updateStore(s.id, { checklist: { ...ck, [k]: v } })} />)}
              </View>
            ) : null}
            <Field style={{ marginTop: 8 }} value={reason[s.id] ?? ''} onChangeText={(t) => setReason({ ...reason, [s.id]: t })} placeholder={L.t('reasonLbl')} />
            <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {s.status !== 'approved' ? <Btn small title={L.t('approve')} disabled={s.status !== 'suspended' && !allChecked} onPress={() => repo.adminSetStoreStatus(me, s.id, 'approved')} /> : null}
              {s.status === 'pending' ? <Btn small v="outline" title={L.t('askChanges')} disabled={!reason[s.id]} onPress={() => repo.adminSetStoreStatus(me, s.id, 'changes', reason[s.id])} /> : null}
              {s.status === 'approved' ? <Btn small v="danger" title={L.t('suspend')} disabled={!reason[s.id]} onPress={() => repo.adminSetStoreStatus(me, s.id, 'suspended', reason[s.id])} /> : null}
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}

/** Refunds: reason, amount, balance or card, the customer's choice and date, status; warning for card refunds older than 10 days. */
export function AdminRefunds(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [reason, setReason] = useState<Record<string, string>>({});
  const order = (s: string) => ['requested', 'card_pending', 'choose', 'balance', 'card_done', 'denied'].indexOf(s);
  const list = db.refunds.slice().sort((a, b) => order(a.status) - order(b.status) || b.createdAt - a.createdAt);
  return (
    <Screen header={<Header title={L.t('refundsPage')} sub={L.t('admin')} />}>
      {list.length ? list.map((r) => {
        const o = db.orders.find((x) => x.id === r.orderId);
        const old = r.status === 'card_pending' && clockNow() - (r.choiceAt ?? r.createdAt) > 10 * 86400000;
        return (
          <Card key={r.id} style={{ marginBottom: 12, borderWidth: old ? 1.5 : 0, borderColor: C.brown }}>
            <View style={{ flexDirection: L.row, gap: 10 }}>
              <View style={{ flex: 1 }}>
                <T size={16} w="b">{L.m(r.amount)} · {repo.user(r.userId)?.name}</T>
                <T size={13} color={C.sub}>{`${L.tr(db.stores.find((s) => s.id === r.storeId)?.name)} · ${o ? orderTitle(o, L) : ''}`}</T>
                <T size={13} color={C.sub}>{`${L.t('reasonLbl')}: ${refundReasonText(r, L)}${r.note ? ' · ' + r.note : ''}`}</T>
                <T size={13} color={C.sub}>{r.choice ? `${r.choice === 'balance' ? L.t('balanceTitle') : L.t('refundToCard')} · ${dateLabel(r.choiceAt ?? r.createdAt, L.lang)}${r.auto ? ' (auto)' : ''}` : '—'}</T>
              </View>
              <Pill text={({ requested: L.t('pending'), choose: L.t('refundTitle'), balance: L.t('balanceTitle'), card_pending: L.t('refundToCard'), card_done: L.t('done'), denied: L.t('denyRefund') } as Record<string, string>)[r.status]} tone={r.status === 'denied' ? 'brown' : r.status === 'balance' || r.status === 'card_done' ? 'olive' : 'notice'} />
            </View>
            {old ? <T size={13} w="b" color={C.brown} style={{ marginTop: 4 }}>{L.t('cardOld')}</T> : null}
            {r.status === 'requested' ? (
              <>
                <Field style={{ marginTop: 8 }} value={reason[r.id] ?? ''} onChangeText={(t) => setReason({ ...reason, [r.id]: t })} placeholder={L.t('reasonLbl')} />
                <View style={{ flexDirection: L.row, gap: 8, marginTop: 8 }}>
                  <Btn small flex title={L.t('approveRefund')} disabled={!reason[r.id]} onPress={async () => { if (await app.confirm({ title: L.t('adminRefundQ', { p: L.m(r.amount) }), text: reason[r.id], yes: L.t('yesApprove') })) repo.adminApproveRefund(me, r.id, reason[r.id]); }} />
                  <Btn small flex v="outline" title={L.t('denyRefund')} disabled={!reason[r.id]} onPress={async () => { if (await app.confirm({ title: L.t('adminDenyQ', { p: L.m(r.amount) }), text: reason[r.id], yes: L.t('yesConfirm'), danger: true })) repo.adminDenyRefund(me, r.id, reason[r.id]); }} />
                </View>
              </>
            ) : null}
            {r.status === 'card_pending' ? <Btn small v="outline" style={{ marginTop: 8 }} title={L.t('markCardDone')} onPress={async () => { if (await app.confirm({ title: L.t('adminCardDoneQ', { p: L.m(r.amount) }), yes: L.t('yesConfirm') })) repo.adminCardRefundDone(me, r.id); }} /> : null}
          </Card>
        );
      }) : <Empty text={L.t('noneHere')} />}
    </Screen>
  );
}

export function AdminReports(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const open = db.reports.filter((r) => r.status === 'open');
  const flagged = db.sales.filter((s) => s.flagged);
  return (
    <Screen header={<Header title={L.t('disputes')} sub={L.t('admin')} />}>
      <SectionTitle title={`${L.t('reports')} (${open.length})`} style={{ marginTop: 4 }} />
      {open.length ? open.map((r) => {
        const it = r.kind === 'item' ? db.items.find((x) => x.id === r.targetId) : undefined;
        return (
          <Card key={r.id} style={{ marginBottom: 10 }}>
            <T size={15} w="s">{`${r.kind} · ${it ? it.title.en ?? it.title.ar : repo.user(r.targetId)?.name ?? r.targetId}`}</T>
            <T size={13} color={C.sub}>{`${r.reason}${r.note ? ' · ' + r.note : ''} · ${L.t('reportedBy', { b: repo.user(r.by)?.name ?? '' })} · ${ago(r.at, L.lang)}`}</T>
            <View style={{ flexDirection: L.row, gap: 8, marginTop: 8 }}>
              <Btn small flex v="outline" title={L.t('dismiss')} onPress={() => repo.adminDismissReport(me, r.id)} />
              {it ? <Btn small flex v="danger" title={L.t('removePost')} onPress={() => repo.adminRemoveItem(me, it.id)} /> : null}
              {r.kind === 'order' ? <Btn small flex title={L.t('refundsPage')} onPress={() => app.setTab('adminRefunds')} /> : null}
            </View>
          </Card>
        );
      }) : <T color={C.sub}>{L.t('noReports')}</T>}
      <SectionTitle title={`${L.t('salesToCheck')} (${flagged.length})`} />
      {flagged.map((x) => {
        const it = db.items.find((i) => i.id === x.itemId);
        return (
          <Card key={x.id} style={{ marginBottom: 10 }}>
            <T size={15} w="s">{`${it?.title.en ?? it?.title.ar} · ${L.m(x.price)}`}</T>
            <T size={13} color={C.sub}>{`${repo.user(x.sellerId)?.name} → ${x.buyerId ? repo.user(x.buyerId)?.name : L.t('someoneElse')} · ${statusText(x, L)}`}</T>
            {x.history.map((h, i) => <T key={i} size={12} color={C.sub}>{`${ago(h.at, L.lang)} · ${h.by}: ${L.m(h.from)} → ${L.m(h.to)}`}</T>)}
          </Card>
        );
      })}
      <SectionTitle title={L.t('allPosts')} />
      {db.items.filter((x) => x.status !== 'removed').slice(0, 30).map((it) => (
        <ItemRow key={it.id} pic={it.photos[0]} title={it.title[L.lang] ?? it.title.en ?? it.title.ar ?? ''} onPress={() => app.push('item', { itemId: it.id })}
          line={<T size={15} w="b" color={C.primary}>{L.m(it.price)}</T>} line2={`${repo.user(it.sellerId)?.name} · ${areaName(it.area, L.lang)}`}
          right={<Btn small v="outline" title={L.t('remove')} onPress={() => repo.adminRemoveItem(me, it.id)} />} />
      ))}
    </Screen>
  );
}

export function AdminUsers(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [reason, setReason] = useState<Record<string, string>>({});
  return (
    <Screen header={<Header title={L.t('usersPage')} />}>
      {db.users.filter((u) => !u.admin && !u.deleted).map((u) => {
        const bal = balanceOf(db, u.id);
        return (
          <Card key={u.id} style={{ marginBottom: 10 }}>
            <Pressable>
              <T size={15} w="s">{u.name}{u.suspended ? ` · ${L.t('stSuspended')}` : ''}</T>
              <T size={13} color={C.sub}>{`${u.phone} · ${bal > 0 ? L.t('youOweX', { p: L.m(bal) }) : bal < 0 ? L.t('credit', { p: L.m(-bal) }) : L.t('balanceZero')}`}</T>
            </Pressable>
            <View style={{ flexDirection: L.row, gap: 8, marginTop: 8, alignItems: 'flex-end' }}>
              <Field style={{ flex: 1 }} value={reason[u.id] ?? ''} onChangeText={(t) => setReason({ ...reason, [u.id]: t })} placeholder={L.t('reasonLbl')} />
              {u.suspended ? <Btn small title={L.t('unsuspend')} onPress={() => repo.adminSuspendUser(me, u.id, null)} /> : <Btn small v="danger" title={L.t('suspend')} disabled={!reason[u.id]} onPress={() => repo.adminSuspendUser(me, u.id, reason[u.id])} />}
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
