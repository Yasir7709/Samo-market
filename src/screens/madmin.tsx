import { UsageCard } from './madmin2';
/**
 * Admin while stores are locked: Dashboard, Posts, Users, Reports, Store interest, Settings.
 * Admin can hide a post, warn or suspend a user, close a report with a note, and read a chat only when it was reported.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { clock, clockNow } from '../core/clock';
import { useApp, useL } from '../core/ctx';
import { storesOn } from '../config/features';
import { catList, catOf, marketRepo, totalSold } from '../data/market';
import { repo, useDB } from '../data/repo';
import { isServer } from '../data/mode';
import { signOut } from '../data/server/auth';
import { adminStats, loadAll, reportError } from '../data/server/sync';
import { ago, areaName, clockOf, dateLabel, timeLabel } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Avatar, Btn, Card, Chip, Empty, Field, Header, KV, MoneyCard, Pic, Screen, Segments, SwitchRow, T } from '../ui/kit';
import { DemoAccounts } from './auth';
import { LangChips } from './me';
import { TotalSoldCard } from './mme';
import type { ScreenProps } from './registry';
import { ItemRow, statusLabel } from './shared';
import { blockCounts } from '../data/privacy';
import { displayPhone, phoneSearchKey } from '../data/phone';
import type { HideReason, Item } from '../data/types';
import { Sheet } from '../ui/kit';
import { UserAvatar } from '../ui/UserAvatar';
import { ActionSheet, Act, iso } from './madminreports';
import { adminApi } from '../data/adminActions';
import { ActionReason, actionReasonKey, reportReasonKey, reportStatusKey } from '../data/moderation';
import { joinIso } from '../data/alerts';

const HIDE_REASONS: HideReason[] = ['not_allowed', 'misleading', 'spam', 'wrong_category', 'contact_info', 'other'];
const reasonKey = (r: HideReason) => `hR_${r}` as 'hR_other';
/** How many different people blocked each user (Admin only). */
export function useBlockCounts(): Record<string, number> {
  const db = useDB();
  return db.blockCounts ?? (isServer() ? {} : blockCounts(db));
}
/** Hide a post: a reason, a message the seller sees, and a separate private note only Admin sees. */
function HideSheet({ item, onClose }: { item: Item | null; onClose: () => void }) {
  const app = useApp();
  const L = useL();
  const [reason, setReason] = useState<HideReason>('other');
  const [msg, setMsg] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => { setReason('other'); setMsg(''); setNote(''); }, [item?.id]);
  return (
    <Sheet visible={!!item} onClose={onClose}>
      <T size={22} w="b">{L.t('hHidePost')}</T>
      {item ? <T size={14} color={C.sub}>{item.title[L.lang] ?? item.title.en ?? item.title.ar}</T> : null}
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 6 }}>{L.t('hReason')}</T>
      <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
        {HIDE_REASONS.map((r) => <Chip key={r} title={L.t(reasonKey(r))} selected={reason === r} onPress={() => setReason(r)} />)}
      </View>
      <View style={{ marginTop: 14, borderWidth: 1.5, borderColor: C.primary, borderRadius: 12, padding: 12 }}>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6 }}><Icon name="send" size={16} color={C.primary} /><T size={15} w="b" color={C.primary}>{L.t('hMsgToUser')}</T></View>
        <T size={12} color={C.sub}>{L.t('hMsgToUserSub')}</T>
        <Field style={{ marginTop: 6 }} value={msg} onChangeText={setMsg} multiline maxLength={500} />
      </View>
      <View style={{ marginTop: 12, backgroundColor: C.notice, borderWidth: 1, borderColor: C.noticeLine, borderRadius: 12, padding: 12 }}>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6 }}><Icon name="shield" size={16} color={C.brown} /><T size={15} w="b" color={C.brown}>{L.t('aPrivateNote')}</T></View>
        <T size={12} color={C.sub}>{L.t('hNoteSub')}</T>
        <Field style={{ marginTop: 6 }} value={note} onChangeText={setNote} multiline maxLength={1000} />
      </View>
      <Btn v="danger" style={{ marginTop: 14 }} title={L.t('hHidePost')} disabled={!msg.trim()} onPress={() => { if (item) marketRepo.adminHidePost(app.session.userId!, item.id, true, reason, msg.trim(), note.trim()); onClose(); }} />
      <Btn v="ghost" title={L.t('cancel')} onPress={onClose} />
    </Sheet>
  );
}
(HideSheet as any).isSheet = true;


const DAY = 86400000;
type Period = 'today' | 'week' | 'month' | 'all';
const since = (p: Period) => {
  const n = new Date(clockNow());
  return p === 'today' ? new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() : p === 'week' ? clockNow() - 7 * DAY : p === 'month' ? clockNow() - 30 * DAY : 0;
};

type Stats = Awaited<ReturnType<typeof adminStats>>;
/** Server: the dashboard numbers come from the server (Admin only; the server checks the role). */
function useServerStats(p: Period) {
  const [st, setSt] = useState<{ data: Stats | null; loading: boolean; error: boolean }>({ data: null, loading: isServer(), error: false });
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!isServer()) return;
    let on = true;
    setSt((x) => ({ ...x, loading: true, error: false }));
    adminStats(p === 'today' ? 1 : p === 'week' ? 7 : p === 'month' ? 30 : null)
      .then((data) => on && setSt({ data, loading: false, error: false }), (e) => { reportError(e); if (on) setSt({ data: null, loading: false, error: true }); });
    return () => { on = false; };
  }, [p, n]);
  return { ...st, reload: () => { setN((x) => x + 1); loadAll(); } };
}

export function AdminDash2(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [p, setP] = useState<Period>('week');
  const server = useServerStats(p);
  if (isServer()) {
    const d = server.data;
    return (
      <Screen header={<Header title={L.t('mDashboard')} sub={L.t('admin')} />} onRefresh={server.reload} refreshing={server.loading && !!d}>
        <Segments items={(['today', 'week', 'month', 'all'] as Period[]).map((x) => ({ id: x, title: L.t(x === 'today' ? 'mToday' : x === 'week' ? 'mWeek' : x === 'month' ? 'mMonth' : 'mAllTime') }))} value={p} onChange={(v) => setP(v as Period)} />
        <UsageCard />
        <View style={{ flexDirection: L.row, gap: 8, marginTop: 10 }}>
          <Btn flex small v="outline" title={L.t('adDenyTitle')} onPress={() => app.push('adminDeny')} />
          <Btn flex small v="outline" title={L.t('wAdminTitle')} onPress={() => app.push('adminWords')} />
        </View>
        <View style={{ height: 12 }} />
        {!d && server.loading ? <View style={{ alignItems: 'center', paddingVertical: 40, gap: 10 }}><ActivityIndicator color={C.primary} /><T size={14} color={C.sub}>{L.t('sLoading')}</T></View> : null}
        {!d && server.error ? <View style={{ alignItems: 'center', paddingVertical: 30, gap: 12 }}><T size={15} color={C.sub} center>{L.t('sError')}</T><Btn v="outline" title={L.t('sTryAgain')} onPress={server.reload} /></View> : null}
        {d ? (
          <>
            <MoneyCard label={`${L.t('mTotalSoldSar')} · ${L.t('mItemsN', { n: d.sold })}`} amount={L.m(Number(d.sold_total))} rows={[
              { k: L.t('mNewUsers'), v: String(d.new_users) },
              { k: L.t('mActivePosts'), v: String(d.active_posts) },
              { k: L.t('mItemsSold'), v: String(d.sold) },
              { k: L.t('mAvgPrice'), v: L.m(d.sold ? Math.round(Number(d.sold_total) / d.sold) : 0) },
              { k: L.t('mChatsStarted'), v: String(d.chats) },
              { k: L.t('mOpenReports'), v: String(d.open_reports) },
              { k: L.t('aOpenTickets'), v: String((d as any).open_tickets ?? 0) },
              { k: L.t('hReview'), v: String((d as any).review_posts ?? 0) },
            ]} />
            <T size={17} w="b" style={{ marginTop: 18, marginBottom: 8 }}>{L.t('mTopCats')}</T>
            {d.top_categories.length ? d.top_categories.map((c) => <KV key={c.category} k={`${catOf(db, c.category).emoji} ${L.tr(catOf(db, c.category).name)}`} v={String(c.n)} />) : <T color={C.sub}>—</T>}
          </>
        ) : null}
        <Btn v="outline" style={{ marginTop: 16 }} title={L.t('mUsers')} onPress={() => app.push('adminUsers')} />
      <Btn v="ghost" title={L.t('aStoreInterest')} onPress={() => app.push('adminInterest')} />
      </Screen>
    );
  }
  const from = since(p);
  const sales = db.sales.filter((s) => s.at >= from);
  const total = Math.round(sales.reduce((a, s) => a + s.price, 0) * 100) / 100;
  const active = db.items.filter((x) => (x.status === 'active' || x.status === 'hold') && !x.hidden);
  const posted = db.items.filter((x) => x.createdAt >= from);
  const cats: Record<string, number> = {};
  posted.forEach((x) => (cats[x.category] = (cats[x.category] ?? 0) + 1));
  const top = Object.entries(cats).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const avg = posted.length ? Math.round(posted.reduce((a, x) => a + x.price, 0) / posted.length) : 0;
  const chats = db.chats.filter((c) => c.messages.length && c.messages[0].at >= from).length;
  return (
    <Screen header={<Header title={L.t('mDashboard')} sub={L.t('admin')} />}>
      <Segments items={(['today', 'week', 'month', 'all'] as Period[]).map((x) => ({ id: x, title: L.t(x === 'today' ? 'mToday' : x === 'week' ? 'mWeek' : x === 'month' ? 'mMonth' : 'mAllTime') }))} value={p} onChange={(v) => setP(v as Period)} />
      <View style={{ height: 12 }} />
      <MoneyCard label={`${L.t('mTotalSoldSar')} · ${L.t('mItemsN', { n: sales.length })}`} amount={L.m(total)} rows={[
        { k: L.t('mNewUsers'), v: String(db.users.filter((u) => u.createdAt >= from && !u.deleted).length) },
        { k: L.t('mActivePosts'), v: String(active.length) },
        { k: L.t('mItemsSold'), v: String(sales.length) },
        { k: L.t('mAvgPrice'), v: L.m(avg) },
        { k: L.t('mChatsStarted'), v: String(chats) },
        { k: L.t('mOpenReports'), v: String(db.reports.filter((r) => r.status === 'open').length) },
        { k: L.t('aOpenTickets'), v: String((db.tickets ?? []).filter((t) => t.status === 'open').length) },
        { k: L.t('hReview'), v: String(db.items.filter((x) => x.hidden && x.moderation?.reviewRequestedAt).length) },
      ]} />
      <T size={17} w="b" style={{ marginTop: 18, marginBottom: 8 }}>{L.t('mTopCats')}</T>
      {top.length ? top.map(([c, n]) => <KV key={c} k={`${catOf(db, c).emoji} ${L.tr(catOf(db, c).name)}`} v={String(n)} />) : <T color={C.sub}>—</T>}
      <Btn v="outline" style={{ marginTop: 16 }} title={L.t('mUsers')} onPress={() => app.push('adminUsers')} />
      <Btn v="ghost" title={L.t('aStoreInterest')} onPress={() => app.push('adminInterest')} />
    </Screen>
  );
}

export function AdminPosts(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [seg, setSeg] = useState<'active' | 'review' | 'hidden' | 'sold'>('active');
  const [hiding, setHiding] = useState<Item | null>(null);
  const [keepMsg, setKeepMsg] = useState<Record<string, string>>({});
  const list = db.items.filter((x) => (seg === 'review' ? x.hidden && x.hiddenBy === 'admin' && !!x.moderation?.reviewRequestedAt : seg === 'hidden' ? x.hidden : seg === 'sold' ? x.status === 'sold' : (x.status === 'active' || x.status === 'hold') && !x.hidden)).sort((a, b) => b.createdAt - a.createdAt);
  const reviewN = db.items.filter((x) => x.hidden && x.hiddenBy === 'admin' && x.moderation?.reviewRequestedAt).length;
  return (
    <Screen header={<Header title={L.t('mPosts')} sub={L.t('admin')} />}>
      <Segments items={[{ id: 'active', title: L.t('active') }, { id: 'review', title: `${L.t('hReview')}${reviewN ? ` (${reviewN})` : ''}` }, { id: 'hidden', title: L.t('mHidePost') }, { id: 'sold', title: L.t('sold') }]} value={seg} onChange={(v) => setSeg(v as any)} />
      {list.length ? list.map((it) => {
        const notes = (db.postNotes ?? []).filter((n) => n.postId === it.id);
        return (
          <View key={it.id} style={{ borderBottomWidth: 1, borderBottomColor: C.border, paddingBottom: 8 }}>
            <ItemRow pic={it.thumbs?.[0] ?? it.photos[0]} title={it.title[L.lang] ?? it.title.en ?? it.title.ar ?? ''} onPress={() => app.push('item', { itemId: it.id })}
              line={joinIso(L.m(it.price), repo.user(it.sellerId)?.name, ago(it.createdAt, L.lang))} tag={it.moderation?.reviewRequestedAt ? L.t('hWaitsReview') : statusLabel(it, L)}
              right={it.status !== 'sold' && !it.hidden ? <Btn small v="danger" title={L.t('mHidePost')} onPress={() => setHiding(it)} /> : undefined} />
            {it.hidden && it.moderation ? (
              <View style={{ marginHorizontal: 4, gap: 4 }}>
                <T size={13} w="s">{`${L.t('hReason')}: ${L.t(reasonKey(it.moderation.reason))}`}</T>
                <T size={13} color={C.sub}>{`${L.t('hMsgToUser')}: ${it.moderation.message}`}</T>
                {notes.map((n) => <T key={n.id} size={13} color={C.brown}>{`🔒 ${n.note}`}</T>)}
                {seg === 'review' ? <Field value={keepMsg[it.id] ?? ''} onChangeText={(t) => setKeepMsg({ ...keepMsg, [it.id]: t })} placeholder={L.t('hMsgToUser')} /> : null}
                <View style={{ flexDirection: L.row, gap: 8, marginTop: 4 }}>
                  <Btn flex small v="outline" title={L.t('hShowAgain')} onPress={async () => { if (await app.confirm({ title: L.t('hShowAgain'), text: it.title.en ?? it.title.ar, yes: L.t('yesConfirm') })) marketRepo.adminHidePost(me, it.id, false); }} />
                  {seg === 'review' ? <Btn flex small v="danger" title={L.t('hKeepHidden')} onPress={() => marketRepo.adminKeepHidden(me, it.id, keepMsg[it.id] ?? '')} /> : null}
                </View>
              </View>
            ) : it.hidden ? <Btn small v="outline" title={L.t('hShowAgain')} onPress={() => marketRepo.adminHidePost(me, it.id, false)} /> : null}
          </View>
        );
      }) : <Empty text={L.t('noneHere')} />}
      <HideSheet item={hiding} onClose={() => setHiding(null)} />
    </Screen>
  );
}

export function AdminUsers2(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const counts = useBlockCounts();
  const [q, setQ] = useState('');
  const qs = q.trim().toLowerCase();
  const key = phoneSearchKey(q);
  const match = (u: { name: string; email?: string; phone?: string }) => !qs || u.name.toLowerCase().includes(qs) || (u.email ?? '').toLowerCase().includes(qs) || (key.length >= 3 && phoneSearchKey(u.phone ?? '').includes(key));
  return (
    <Screen header={<Header title={L.t('mUsers')} sub={L.t('admin')} />}>
      <Field value={q} onChangeText={setQ} placeholder={L.t('aSearchUsers')} />
      {db.users.filter((u) => !u.deleted && !u.admin && match(u)).map((u) => {
        const t = totalSold(db, u.id);
        return (
          <Pressable key={u.id} onPress={() => app.push('adminUser', { userId: u.id })} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <UserAvatar userId={u.id} name={u.name} />
            <View style={{ flex: 1 }}>
              <T size={16} w="s">{joinIso(u.name, u.suspended && L.t('mSuspended'))}</T>
              <T size={13} color={C.sub}>{joinIso(areaName(u.area, L.lang), L.t('mItemsSoldN', { n: t.count }), L.m(t.total))}</T>
              {counts[u.id] ? <T size={12} w={counts[u.id] >= 3 ? 'b' : 'r'} color={counts[u.id] >= 3 ? C.brown : C.sub}>{`${counts[u.id] >= 3 ? '⚠ ' : ''}${L.t('bBlockedBy', { n: counts[u.id] })}`}</T> : null}
            </View>
            <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
          </Pressable>
        );
      })}
    </Screen>
  );
}

export function AdminUser({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [act, setAct] = useState<Act | null>(null);
  const counts = useBlockCounts();
  const u = repo.user(params.userId);
  if (!u) return null;
  const isMe = u.id === me;
  // Warn, Suspend and Remove photo with a ready reason (the same window as on the report page); never on yourself.
  const run = async (reason: ActionReason, note: string) => {
    const a = act!;
    setAct(null);
    if (a === 'suspend' && !(await app.confirm({ title: L.t('rpConfirmSuspend', { n: iso(u.name) }), text: L.t(actionReasonKey(reason)), yes: L.t('mSuspend'), danger: true }))) return;
    const res = a === 'warn' ? await adminApi.warn(me, u.id, reason, note) : a === 'suspend' ? await adminApi.suspend(me, u.id, reason, note) : await adminApi.removePhoto(me, u.id, reason, note);
    if (res === 'file_kept') return app.toast(L.t('avFileKept'), { ms: 9000 });
    app.toast(L.t(res === 'ok' ? 'savedChanges' : res === 'no_photo' ? 'rpNoPhoto' : res === 'not_allowed' ? 'rpNotAllowed' : 'rpFailed'));
  };
  const unsuspend = async () => {
    if (!(await app.confirm({ title: L.t('mUnsuspend'), text: u.name, yes: L.t('yesConfirm') }))) return;
    const res = await adminApi.unsuspend(me, u.id);
    app.toast(L.t(res === 'ok' ? 'savedChanges' : 'rpFailed'));
  };
  const posts = db.items.filter((x) => x.sellerId === u.id);
  const reports = db.reports.filter((r) => r.targetId === u.id || posts.some((p) => p.id === r.targetId));
  return (
    <Screen header={<Header title={u.name} sub={`${L.t('mMemberSince', { d: dateLabel(u.createdAt, L.lang) })}`} />}>
      {u.email ? <T ltr size={14} color={C.sub}>{u.email}</T> : null}
      {u.phone ? <T ltr size={14} color={C.sub}>{`${displayPhone(u.phone)}${u.phoneVerified ? '' : ` · ${L.t('phNotVerified')}`}`}</T> : null}
      {counts[u.id] ? <View style={{ backgroundColor: counts[u.id] >= 3 ? C.errBg : C.selBg, borderRadius: 10, padding: 10, marginTop: 8 }}><T size={14} w="s" color={counts[u.id] >= 3 ? C.brown : C.ink}>{counts[u.id] >= 3 ? L.t('bBlockedWarn', { n: counts[u.id] }) : L.t('bBlockedBy', { n: counts[u.id] })}</T></View> : null}
      <TotalSoldCard userId={u.id} />
      <T size={14} color={C.sub} style={{ marginTop: 8 }}>{`${L.t('mReportsN', { n: reports.length })} · ${L.t('mWarnings', { n: u.warnings?.length ?? 0 })}`}</T>
      <View style={{ alignItems: 'center', marginVertical: 8 }}><UserAvatar userId={u.id} name={u.name} size={72} enlarge /></View>
      {!isMe ? (
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          <Btn flex small v="outline" title={L.t('mWarn')} onPress={() => setAct('warn')} />
          {u.suspended ? <Btn flex small v="outline" title={L.t('mUnsuspend')} onPress={unsuspend} /> : <Btn flex small v="danger" title={L.t('mSuspend')} onPress={() => setAct('suspend')} />}
          {u.avatar ? <Btn flex small v="danger" title={L.t('avRemove')} onPress={() => setAct('photo')} /> : null}
        </View>
      ) : null}
      {(u.warnings ?? []).map((w, i) => <T key={i} size={13} color={C.brown}>{`${iso(dateLabel(w.at, L.lang))} · ${iso(w.note)}`}</T>)}
      <T size={17} w="b" style={{ marginTop: 18, marginBottom: 6 }}>{L.t('mPosts')}</T>
      {posts.map((it) => <ItemRow key={it.id} pic={it.thumbs?.[0] ?? it.photos[0]} title={it.title[L.lang] ?? it.title.en ?? it.title.ar ?? ''} onPress={() => app.push('item', { itemId: it.id })} line={L.m(it.price)} tag={it.hidden ? L.t('mHidePost') : statusLabel(it, L)} />)}
      {reports.length ? <T size={17} w="b" style={{ marginTop: 18, marginBottom: 6 }}>{L.t('mReports')}</T> : null}
      {reports.map((r) => <Pressable key={r.id} onPress={() => app.push('adminReport', { reportId: r.id })}><T size={14}>{[L.t(reportReasonKey(r.reason) as any), L.t(reportStatusKey(r.status) as any), ago(r.at, L.lang)].map(iso).join(' · ')}</T></Pressable>)}
      <ActionSheet act={act} lang={(u.lang as any) ?? 'ar'} name={u.name} onClose={() => setAct(null)} onDone={run} />
    </Screen>
  );
}

export function AdminReports2(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [note, setNote] = useState<Record<string, string>>({});
  const [hiding, setHiding] = useState<Item | null>(null);
  // Open reports older than 12 hours first (we aim to review reports within 24 hours), then the newest.
  const old = (r: { status: string; at: number }) => r.status === 'open' && Date.now() - r.at > 12 * 3600000;
  const list = db.reports.filter((r) => r.kind === 'item' || r.kind === 'user').slice().sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || (old(b) ? 1 : 0) - (old(a) ? 1 : 0) || (old(a) && old(b) ? a.at - b.at : b.at - a.at));
  return (
    <Screen header={<Header title={L.t('mReports')} sub={L.t('admin')} />}>
      {list.length ? list.map((r) => {
        const it = r.kind === 'item' ? db.items.find((x) => x.id === r.targetId) : undefined;
        const who = r.kind === 'user' ? repo.user(r.targetId) : it ? repo.user(it.sellerId) : undefined;
        return (
          <Card key={r.id} style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: L.row, gap: 10, alignItems: 'center' }}>
              {it ? <Pic pic={it.thumbs?.[0] ?? it.photos[0]} w={52} h={52} radius={8} /> : <UserAvatar userId={who?.id} name={who?.name ?? '?'} />}
              <View style={{ flex: 1 }}>
                <T size={15} w="s">{it ? it.title[L.lang] ?? it.title.en ?? it.title.ar : who?.name}</T>
                <T size={13} color={C.sub}>{`${L.t((['rScam', 'rWrong', 'rBanned', 'rBlocked', 'rOther'] as const).find((x) => x === r.reason) ?? 'rOther')} · ${repo.user(r.by)?.name ?? ''} · ${ago(r.at, L.lang)}`}</T>
                <T size={12} w="s" color={r.status === 'open' ? C.brown : C.primary}>{r.status}{r.closedNote ? ` · ${r.closedNote}` : ''}</T>
              </View>
            </View>
            {r.status === 'open' ? (
              <>
                <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {it && !it.hidden ? <Btn small v="danger" title={L.t('mHidePost')} onPress={() => setHiding(it)} /> : null}
                  {who ? <Btn small v="outline" title={who.name} onPress={() => app.push('adminUser', { userId: who.id })} /> : null}
                  {r.chatId ? <Btn small v="ghost" icon="chat" title={L.t('mReadChat')} onPress={() => app.push('chat', { chatId: r.chatId, readOnly: '1' })} /> : null}
                </View>
                <Field style={{ marginTop: 8 }} value={note[r.id] ?? ''} onChangeText={(t) => setNote({ ...note, [r.id]: t })} placeholder={L.t('reasonPh')} />
                <Btn small style={{ marginTop: 8 }} title={L.t('mCloseReport')} disabled={!(note[r.id] ?? '').trim()} onPress={() => marketRepo.adminCloseReport(me, r.id, note[r.id].trim())} />
              </>
            ) : null}
          </Card>
        );
      }) : <Empty text={L.t('noneHere')} icon="flag" />}
      <HideSheet item={hiding} onClose={() => setHiding(null)} />
    </Screen>
  );
}

export function AdminInterest(_: ScreenProps) {
  const L = useL();
  const db = useDB();
  const list = db.storeInterest ?? [];
  return (
    <Screen header={<Header title={L.t('mInterest')} sub={L.t('admin')} />}>
      <Card><T size={15} w="s">{L.t('mWaitlistN', { n: (db.storeWaitlist ?? []).length })}</T></Card>
      {list.length ? list.map((x) => (
        <View key={x.id} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <T size={16} w="b">{x.name}</T>
          <T size={14} color={C.sub}>{joinIso(x.type, areaName(x.area as any, L.lang), repo.user(x.userId)?.name)}</T>
          <T size={12} color={C.sub}>{dateLabel(x.at, L.lang)}</T>
        </View>
      )) : <Empty text={L.t('noneHere')} icon="store" />}
    </Screen>
  );
}

export function AdminSettings(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [newCat, setNewCat] = useState('');
  const cats = catList(db);
  const server = isServer();
  const logout = () => {
    if (server) {
      signOut();
      return;
    }
    app.setSession({ userId: null, role: 'user' });
    app.resetTo();
    app.replace('welcome');
  };
  return (
    <Screen header={<Header title={L.t('mSettings')} sub={L.t('admin')} />}>
      <Btn v="outline" icon="user" style={{ marginBottom: 14 }} title={L.t('avUseNormal')} onPress={() => app.switchView('user')} />
      <LangChips />
      {!server ? (
      <>
      <Card style={{ marginTop: 16 }}>
        <SwitchRow title={L.t('mDemoStores')} sub={L.t('mDemoStoresSub')} on={storesOn(db.settings)} onChange={(v) => repo.adminSetSettings(me, { demoStoresOpen: v })} />
      </Card>
      <Card style={{ marginTop: 12 }}>
        <T size={16} w="b">{L.t('mDemoTime')}</T>
        <T size={13} color={C.sub}>{L.t('mDemoTimeSub')}</T>
        <T size={14} style={{ marginTop: 6 }}>{`${dateLabel(clockNow(), L.lang)} ${timeLabel(clockOf(clockNow()), L.lang)}`}</T>
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {([['plus2h', 7200000], ['plus1d', 86400000], ['mPlus7d', 7 * 86400000], ['mPlus14d', 14 * 86400000]] as const).map(([k, ms]) => (
            <Btn key={k} small v="outline" title={L.t(k)} onPress={() => { repo.moveTime(ms); app.toast(L.t('mDemoTime')); }} />
          ))}
          {clock.offset() ? <Btn small v="ghost" title={L.t('realTime')} onPress={() => repo.moveTime(0)} /> : null}
        </View>
      </Card>
      </>
      ) : null}
      <T size={17} w="b" style={{ marginTop: 18, marginBottom: 8 }}>{L.t('mCategory')}</T>
      <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
        {cats.map((c) => <Chip key={c.id} title={`${c.emoji} ${L.tr(c.name)}`} selected={!c.hidden} onPress={() => marketRepo.adminSetCats(me, cats.map((x) => (x.id === c.id ? { ...x, hidden: !x.hidden } : x)))} />)}
      </View>
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 8, alignItems: 'flex-end' }}>
        <Field style={{ flex: 1 }} value={newCat} onChangeText={setNewCat} placeholder="Music / موسيقى" />
        <Btn small title={L.t('mAddCat')} disabled={!newCat.includes('/')} onPress={() => { const [en, ar] = newCat.split('/').map((x) => x.trim()); marketRepo.adminSetCats(me, [...cats.filter((x) => x.id !== 'other'), { id: 'c_' + en.toLowerCase().replace(/\W+/g, '_'), name: { en, ar: ar || en }, emoji: '🏷️' }, ...cats.filter((x) => x.id === 'other')]); setNewCat(''); }} />
      </View>
      {!server ? <View style={{ marginTop: 18 }}><DemoAccounts /></View> : null}
      {!server ? <Btn v="outline" title={L.t('resetDemo')} style={{ marginTop: 16 }} onPress={() => { repo.reset(); app.toast(L.t('resetDone')); }} /> : null}
      {storesOn(db.settings) ? <Btn v="outline" title={L.t('adminDash')} style={{ marginTop: 10 }} onPress={() => app.push('adminHome')} /> : null}
      <Btn v="ghost" title={L.t('logOut')} onPress={logout} />
    </Screen>
  );
}
