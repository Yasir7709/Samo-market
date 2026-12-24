/**
 * Admin → Stores: tabs Waiting, Approved, Needs changes, Paused. Tapping a store opens the full review page:
 * photos, owner, contact, map pin, hours, products, bank name, and every paper (number, expiry, large zoomable photo).
 * Each paper: "OK" (only after opening it) or "Needs change" with a reason. "Approve" works only when every
 * required paper is OK; "Ask for changes" sends the store the list; "Reject" needs a reason. Every decision is recorded.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { clockNow } from '../core/clock';
import { useApp, useL } from '../core/ctx';
import { expiredRequired, paperFor, papersAllOk, requiredPapers } from '../data/papers';
import { repo, useDB } from '../data/repo';
import type { Store } from '../data/types';
import { ago, areaName, dateLabel, WEEKDAYS_SHORT } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Chip, ChipRow, Divider, Empty, Field, Header, KV, Notice, Pic, Screen, T } from '../ui/kit';
import { StoreMap } from '../ui/map';
import { Pill } from './bits';
import { DiscountReview } from './discounts';
import { is24, timeText } from './hours';
import { needName, PaperReview } from './papersui';
import type { ScreenProps } from './registry';

type Tab = 'waiting' | 'approved' | 'changes' | 'paused';
const tabOf = (s: Store, paused: boolean): Tab | null => (s.status === 'pending' ? 'waiting' : s.status === 'changes' || s.status === 'rejected' ? 'changes' : s.status === 'suspended' || paused ? 'paused' : s.status === 'approved' ? 'approved' : null);

export function statusText(s: Store, L: ReturnType<typeof useL>) {
  return L.t(s.status === 'pending' ? 'stPending' : s.status === 'approved' ? 'stApproved' : s.status === 'changes' ? 'stChanges' : s.status === 'suspended' ? 'stSuspended' : s.status === 'rejected' ? 'stRejected' : 'stDraft');
}

export function AdminStoresV2(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [tab, setTab] = useState<Tab>('waiting');
  const list = db.stores.filter((s) => tabOf(s, !!expiredRequired(s, db.settings)) === tab);
  const count = (t: Tab) => db.stores.filter((s) => tabOf(s, !!expiredRequired(s, db.settings)) === t).length;
  return (
    <Screen header={<Header title={L.t('tStores')} sub={L.t('admin')} />}>
      <DiscountReview stores={db.stores} />
      <ChipRow>
        {(['waiting', 'approved', 'changes', 'paused'] as Tab[]).map((t) => (
          <Chip key={t} title={`${L.t(t === 'waiting' ? 'tabWaiting' : t === 'approved' ? 'tabApproved' : t === 'changes' ? 'tabChanges' : 'tabPaused')} (${count(t)})`} selected={tab === t} onPress={() => setTab(t)} />
        ))}
      </ChipRow>
      <View style={{ gap: 10, marginTop: 12 }}>
        {list.length ? list.map((s) => {
          const needs = requiredPapers(s, db.settings);
          const ok = needs.filter((n) => paperFor(s, n)?.review === 'ok').length;
          return (
            <Pressable key={s.id} onPress={() => app.push('adminStoreReview', { storeId: s.id })} style={{ flexDirection: L.row, gap: 12, alignItems: 'center', backgroundColor: C.card, borderRadius: 12, padding: 12 }}>
              <Pic pic={s.cover} w={60} h={60} radius={10} />
              <View style={{ flex: 1 }}>
                <T size={16} w="s">{L.tr(s.name) || '—'}</T>
                <T size={13} color={C.sub}>{`${areaName(s.area, L.lang)} · ${repo.user(s.ownerId)?.name ?? ''}`}</T>
                <T size={13} color={ok === needs.length && needs.length ? C.primary : C.brown}>{`${L.t('papersTitle')}: ${ok}/${needs.length} ${L.t('paperOk')}`}</T>
                <Pill text={expiredRequired(s, db.settings) ? L.t('pausedPapers') : statusText(s, L)} tone={s.status === 'approved' && !expiredRequired(s, db.settings) ? 'olive' : s.status === 'pending' ? 'notice' : 'brown'} />
              </View>
              <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
            </Pressable>
          );
        }) : <Empty text={L.t('noneHere')} icon="store" />}
      </View>
    </Screen>
  );
}

export function AdminStoreReview({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [note, setNote] = useState('');
  const s = db.stores.find((x) => x.id === params.storeId);
  if (!s) return null;
  const owner = repo.user(s.ownerId);
  const needs = requiredPapers(s, db.settings);
  const allOk = papersAllOk(s, db.settings);
  const toFix = needs.filter((n) => paperFor(s, n)?.review === 'change' || !paperFor(s, n)).map((n) => `${needName(n, s, L)}${paperFor(s, n)?.reason ? ' (' + paperFor(s, n)!.reason + ')' : ''}`);
  const approve = async () => {
    if (!allOk) return app.toast(L.t('approveNeedsAll'));
    if (await app.confirm({ title: L.t('approveStoreQ', { n: L.tr(s.name) }), text: L.t('approveStoreText'), yes: L.t('yesApprove') })) repo.adminDecideStore(me, s.id, 'approved');
  };
  const askChanges = async () => {
    const list = L.t('changesList', { l: [...toFix, note.trim()].filter(Boolean).join(' · ') });
    if (await app.confirm({ title: L.t('askChanges'), text: list, yes: L.t('send') })) repo.adminDecideStore(me, s.id, 'changes', list);
  };
  const reject = async () => {
    if (!note.trim()) return app.toast(L.t('reasonPh'));
    if (await app.confirm({ title: L.t('rejectStoreQ', { n: L.tr(s.name) }), text: note, yes: L.t('yesReject'), danger: true })) repo.adminDecideStore(me, s.id, 'rejected', note.trim());
  };
  return (
    <Screen header={<Header title={L.t('reviewStore')} sub={`${L.tr(s.name)} · ${statusText(s, L)}`} />} footer={
      <View style={{ gap: 8 }}>
        <Field value={note} onChangeText={setNote} placeholder={L.t('reasonPh')} />
        <View style={{ flexDirection: L.row, gap: 8 }}>
          {s.status === 'approved' ? <Btn flex small v="danger" title={L.t('suspend')} disabled={!note.trim()} onPress={async () => { if (await app.confirm({ title: L.t('suspend'), text: note, yes: L.t('yesConfirm'), danger: true })) repo.adminDecideStore(me, s.id, 'suspended', note.trim()); }} /> : (
            <>
              <Btn flex small v="ghost" title={L.t('rejectStore')} onPress={reject} />
              <Btn flex small v="outline" title={L.t('askChanges')} onPress={askChanges} />
              <Btn flex small title={L.t('approve')} disabled={!allOk && s.status !== 'suspended'} onPress={approve} />
            </>
          )}
        </View>
        {!allOk && s.status !== 'approved' ? <T size={12} w="s" color={C.brown} center>{L.t('approveNeedsAll')}</T> : null}
      </View>
    }>
      <View style={{ flexDirection: L.row, gap: 10 }}>
        <Pressable onPress={() => app.viewPhotos([s.cover, ...(s.logo ? [s.logo] : [])])} style={{ flex: 1 }}><Pic pic={s.cover} w="100%" h={120} radius={10} /></Pressable>
        {s.logo ? <Pic pic={s.logo} w={80} h={80} radius={40} /> : null}
      </View>
      <Card style={{ marginTop: 12 }}>
        <T size={18} w="b">{L.tr(s.name)}</T>
        <T size={13} color={C.sub}>{L.tr(s.about)}</T>
        <KV k={L.t('owner')} v={`${owner?.name ?? ''} · ${owner?.phone ?? ''}`} sub />
        <KV k={L.t('phone')} v={s.phone} sub />
        {s.whatsapp ? <KV k={L.t('whatsapp')} v={s.whatsapp} sub /> : null}
        <KV k={L.t('bizKindQ')} v={s.bizKind ? L.t(s.bizKind === 'shop' ? 'bizShop' : s.bizKind === 'home' ? 'bizHome' : 'bizSelf') : '—'} sub />
        <KV k={L.t('accountName')} v={`${s.bank.name || '—'} · ${s.bank.iban ? '…' + s.bank.iban.slice(-4) : '—'}`} sub />
        <T size={13} color={C.sub}>{`${areaName(s.area, L.lang)} · ${s.locationText}`}</T>
      </Card>
      {s.mapPin ? <View style={{ marginTop: 12 }}><StoreMap pin={s.mapPin} /></View> : <Notice style={{ marginTop: 12 }} text={L.t('needPin')} />}
      <T size={17} w="b" style={{ marginTop: 16, marginBottom: 6 }}>{L.t('openingHours')}</T>
      {[6, 0, 1, 2, 3, 4, 5].map((d) => {
        const h = s.week[d];
        const txt = !h || h.closed || !h.ranges.length ? L.t('closedAllDay') : is24(h.ranges) ? L.t('open24Words') : h.ranges.map((r) => `${timeText(r.from, L)} – ${timeText(r.to, L)}`).join(', ');
        return <KV key={d} k={L.tr(WEEKDAYS_SHORT[d])} v={txt} sub />;
      })}
      <T size={17} w="b" style={{ marginTop: 16, marginBottom: 6 }}>{L.t('tProducts')}</T>
      {s.products.slice(0, 12).map((p) => <KV key={p.id} k={L.tr(p.name)} v={L.m(p.price)} sub />)}
      <Divider style={{ marginVertical: 14 }} />
      <T size={18} w="b" style={{ marginBottom: 8 }}>{L.t('papersTitle')}</T>
      <PaperReview st={s} />
      {s.reviewLog?.length ? (
        <>
          <T size={17} w="b" style={{ marginTop: 16, marginBottom: 6 }}>{L.t('reviewLog')}</T>
          {s.reviewLog.slice(0, 15).map((r, i) => <T key={i} size={13} color={C.sub}>{`${r.action}${r.note ? ' · ' + r.note : ''} · ${repo.user(r.by)?.name ?? r.by} · ${dateLabel(r.at, L.lang)} (${ago(r.at, L.lang)})`}</T>)}
        </>
      ) : null}
      <T size={12} color={C.sub} style={{ marginTop: 10 }}>{`${L.t('papersPrivate')} · ${dateLabel(clockNow(), L.lang)}`}</T>
    </Screen>
  );
}
