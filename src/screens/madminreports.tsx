/**
 * Admin reports: the list (Open / Closed tabs, one card per person or post, "Waiting 12+ hours"), the report page with
 * everything needed to decide (what was reported, the reason, who reported, the history) and clear actions with ready
 * reasons, and reading a reported chat with the buyer and the seller on different sides. The reported person never sees
 * who reported them; the server checks every Admin action again.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { adminApi, AdminResult } from '../data/adminActions';
import { isServer } from '../data/mode';
import { ACTION_REASONS, ActionReason, actionReasonKey, closeNote, groupReports, ReportGroup, reportReasonKey, reportStatusKey, reportTarget, warningMessage } from '../data/moderation';
import { blockCounts } from '../data/privacy';
import { repo, useDB } from '../data/repo';
import { totalSold } from '../data/market';
import type { Chat, Lang, Message, Report } from '../data/types';
import { ago, areaName, dateLabel } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Chip, Empty, Field, Header, Pic, Screen, Segments, Sheet, T } from '../ui/kit';
import { UserAvatar } from '../ui/UserAvatar';
import type { ScreenProps } from './registry';

/** Unicode direction isolate: keeps a name or text in its own direction inside a line of the other language. */
export const iso = (s: string | number | undefined | null) => `⁨${s ?? ''}⁩`;
const lineOf = (...parts: (string | number | undefined | null | false)[]) => parts.filter((x) => x !== undefined && x !== null && x !== false && x !== '').map((x) => iso(x as string)).join(' · ');

function useCounts(): Record<string, number> {
  const db = useDB();
  return db.blockCounts ?? (isServer() ? {} : blockCounts(db));
}
const titleOfItem = (it: { title: { en?: string; ar?: string } }, lang: Lang) => it.title[lang] ?? it.title.en ?? it.title.ar ?? '';

/** The reports list: Open first, one card per person or post. */
export function AdminReports3(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [tab, setTab] = useState<'open' | 'closed'>('open');
  const all = db.reports.filter((r) => r.kind === 'item' || r.kind === 'user');
  const open = all.filter((r) => r.status === 'open');
  const closed = all.filter((r) => r.status !== 'open').sort((a, b) => (b.closedAt ?? b.at) - (a.closedAt ?? a.at));
  const groups = groupReports(open, Date.now());
  const card = (g: ReportGroup | null, r: Report) => {
    const it = r.kind === 'item' ? db.items.find((x) => x.id === r.targetId) : undefined;
    const who = repo.user(reportTarget(db, r).userId ?? '');
    const by = repo.user(r.by);
    const n = g?.reports.length ?? 1;
    return (
      <Pressable key={g?.key ?? r.id} onPress={() => app.push('adminReport', { reportId: r.id })} accessibilityRole="button">
        <Card style={{ marginBottom: 10 }}>
          <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
            {it ? <Pic pic={it.thumbs?.[0] ?? it.photos[0]} w={52} h={52} radius={8} /> : <UserAvatar userId={who?.id} name={who?.name ?? '?'} size={52} />}
            <View style={{ flex: 1, gap: 2 }}>
              <T size={15} w="b">{it ? titleOfItem(it, L.lang) : who?.name || L.t('bUser')}</T>
              <T size={13} color={C.ink}>{L.t(reportReasonKey(r.reason) as any)}</T>
              <T size={12} color={C.sub}>{lineOf(by?.name ? L.t('rpBy', { n: iso(by.name) }) : undefined, ago(r.at, L.lang))}</T>
              {r.status !== 'open' ? <T size={12} w="s" color={C.primary}>{lineOf(L.t(reportStatusKey(r.status) as any), r.closedNote, r.closedAt ? dateLabel(r.closedAt, L.lang) : undefined)}</T> : null}
              {g?.waitingLong ? <T size={12} w="b" color={C.brown}>{`⏱ ${L.t('rpWaiting')}`}</T> : null}
              {who?.id === app.session.userId ? <T size={12} w="b" color={C.brown}>{L.t('avOwnReport')}</T> : null}
            </View>
            {n > 1 ? <View style={{ minWidth: 28, height: 28, borderRadius: 14, backgroundColor: C.brown, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T size={13} w="b" color={C.onDanger}>{String(n)}</T></View> : null}
            <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
          </View>
        </Card>
      </Pressable>
    );
  };
  return (
    <Screen header={<Header title={L.t('mReports')} sub={L.t('admin')} />}>
      <Segments items={[{ id: 'open', title: L.t('rpOpenN', { n: groups.length }) }, { id: 'closed', title: L.t('rpClosedN', { n: closed.length }) }]} value={tab} onChange={(v) => setTab(v as any)} />
      <View style={{ height: 12 }} />
      {tab === 'open'
        ? (groups.length ? groups.map((g) => card(g, g.reports[0])) : <Empty text={L.t('noneHere')} icon="flag" />)
        : (closed.length ? closed.map((r) => card(null, r)) : <Empty text={L.t('noneHere')} icon="flag" />)}
    </Screen>
  );
}

export type Act = 'warn' | 'suspend' | 'hide' | 'photo';
/** Ready reasons + optional text; Warn shows the exact text the person will receive. */
export function ActionSheet({ act, lang, name, onClose, onDone }: { act: Act | null; lang: Lang; name: string; onClose: () => void; onDone: (reason: ActionReason, note: string) => void }) {
  const L = useL();
  const [reason, setReason] = useState<ActionReason | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => { setReason(null); setNote(''); }, [act]);
  const needs = reason === 'other' && note.trim().length < 2;
  const title = act === 'warn' ? L.t('mWarn') : act === 'suspend' ? L.t('mSuspend') : act === 'hide' ? L.t('mHidePost') : L.t('avRemove');
  return (
    <Sheet visible={!!act} onClose={onClose}>
      <T size={22} w="b">{title}</T>
      {name ? <T size={14} color={C.sub}>{name}</T> : null}
      <T size={15} w="s" style={{ marginTop: 12, marginBottom: 6 }}>{L.t('rpPickReason')}</T>
      <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
        {ACTION_REASONS.map((r) => <Chip key={r} title={L.t(actionReasonKey(r))} selected={reason === r} onPress={() => setReason(r)} />)}
      </View>
      <Field style={{ marginTop: 12 }} value={note} onChangeText={setNote} placeholder={L.t('rpOptional')} multiline maxLength={300} />
      {needs ? <T size={13} w="s" color={C.brown} style={{ marginTop: 4 }}>{L.t('rpOtherNeeds')}</T> : null}
      {act === 'warn' && reason ? (
        <View style={{ marginTop: 12, backgroundColor: C.notice, borderWidth: 1, borderColor: C.noticeLine, borderRadius: 12, padding: 12, gap: 6 }}>
          <T size={13} w="b">{L.t('rpWillReceive')}</T>
          <T size={14} lh={21} auto>{warningMessage(reason, note, lang)}</T>
        </View>
      ) : null}
      <Btn v={act === 'suspend' || act === 'hide' || act === 'photo' ? 'danger' : 'ink'} style={{ marginTop: 14 }} title={act === 'warn' ? L.t('rpSend') : title} disabled={!reason || needs} onPress={() => reason && onDone(reason, note)} />
      <Btn v="ghost" title={L.t('cancel')} onPress={onClose} />
    </Sheet>
  );
}
(ActionSheet as any).isSheet = true;

/** Everything needed to decide, on one page, with clear actions. */
export function AdminReport({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const counts = useCounts();
  const [act, setAct] = useState<Act | null>(null);
  const [busy, setBusy] = useState(false);
  const r = db.reports.find((x) => x.id === params.reportId);
  if (!r) return <Screen header={<Header title={L.t('rpTitle')} />}><Empty text={L.t('noneHere')} icon="flag" /></Screen>;
  const t = reportTarget(db, r);
  const it = t.itemId ? db.items.find((x) => x.id === t.itemId) : undefined;
  const who = t.userId ? repo.user(t.userId) : undefined;
  const sameOpen = db.reports.filter((x) => x.status === 'open' && x.kind === r.kind && x.targetId === r.targetId);
  const group = r.status === 'open' ? sameOpen : [r];
  const isSelf = who?.id === me;
  const history = who ? db.reports.filter((x) => !group.some((g) => g.id === x.id) && (reportTarget(db, x).userId === who.id)) : [];
  const words = { warn: L.t('rpNoteWarn'), suspend: L.t('rpNoteSuspend'), hide: L.t('rpNoteHide'), photo: L.t('rpNotePhoto'), none: L.t('rpNoteNone') };
  // After an action works: close this report (or all open reports about the same person or post) with a note.
  const finish = async (res: AdminResult, note: string) => {
    if (res === 'file_kept') { app.toast(L.t('avFileKept'), { ms: 9000 }); res = 'ok'; }
    if (res !== 'ok') { setBusy(false); app.toast(L.t(res === 'no_photo' ? 'rpNoPhoto' : res === 'not_allowed' ? 'rpNotAllowed' : 'rpFailed')); return; }
    let ids = [r.id];
    if (sameOpen.length > 1) ids = (await app.confirm({ title: L.t('rpCloseAll', { n: sameOpen.length }), yes: L.t('rpCloseAllYes'), no: L.t('rpCloseOne') })) ? sameOpen.map((x) => x.id) : [r.id];
    const c = await adminApi.close(me, ids, note);
    setBusy(false);
    app.toast(L.t(c === 'ok' ? 'rpDone' : 'rpFailed'));
    if (c === 'ok') app.pop();
  };
  const run = async (reason: ActionReason, note: string) => {
    const a = act!;
    setAct(null);
    if (!who && a !== 'hide') return;
    if (a === 'suspend' && !(await app.confirm({ title: L.t('rpConfirmSuspend', { n: iso(who!.name) }), text: L.t(actionReasonKey(reason)), yes: L.t('mSuspend'), danger: true }))) return;
    setBusy(true);
    const label = L.t(actionReasonKey(reason));
    const res = a === 'warn' ? await adminApi.warn(me, who!.id, reason, note)
      : a === 'suspend' ? await adminApi.suspend(me, who!.id, reason, note)
      : a === 'photo' ? await adminApi.removePhoto(me, who!.id, reason, note)
      : await adminApi.hide(me, it!.id, reason, note, `${L.t(actionReasonKey(reason))}${note.trim() ? ' · ' + note.trim() : ''}`);
    await finish(res, closeNote(a, label, note, words));
  };
  const noProblem = async () => {
    setBusy(true);
    await finish('ok', closeNote('none', '', '', words));
  };
  const unsuspend = async () => {
    if (!who || !(await app.confirm({ title: L.t('mUnsuspend'), text: who.name, yes: L.t('yesConfirm') }))) return;
    setBusy(true);
    const res = await adminApi.unsuspend(me, who.id);
    setBusy(false);
    app.toast(L.t(res === 'ok' ? 'savedChanges' : 'rpFailed'));
  };
  const t0 = totalSold(db, who?.id ?? '');
  return (
    <Screen header={<Header title={L.t('rpTitle')} sub={L.t(reportStatusKey(r.status) as any)} />}>
      {isSelf ? <View style={{ backgroundColor: C.notice, borderWidth: 1, borderColor: C.noticeLine, borderRadius: 12, padding: 12, marginBottom: 12 }}><T size={15} w="b">{L.t('avOwnReport')}</T></View> : null}
      {/* What was reported */}
      <T size={14} w="b" color={C.sub} style={{ marginBottom: 6 }}>{L.t('rpWhat')}</T>
      {it ? (
        <Card style={{ gap: 8 }}>
          <View style={{ flexDirection: L.row, gap: 8 }}>{(it.thumbs ?? it.photos).slice(0, 3).map((p, i) => <Pressable key={i} onPress={() => app.viewPhotos(it.photos, i)}><Pic pic={p} w={84} h={84} radius={8} /></Pressable>)}</View>
          <T size={17} w="b">{titleOfItem(it, L.lang)}</T>
          <T size={14} color={C.sub}>{lineOf(L.m(it.price), it.hidden ? L.t('mHidePost') : L.t(it.status === 'active' ? 'active' : it.status === 'hold' ? 'onHold' : it.status === 'sold' ? 'sold' : 'stRemovedR'))}</T>
          <Btn small v="outline" title={L.t('rpViewPost')} onPress={() => app.push('item', { itemId: it.id })} />
        </Card>
      ) : null}
      {who ? (
        <Card style={{ gap: 6, marginTop: it ? 10 : 0 }}>
          <View style={{ flexDirection: L.row, gap: 12, alignItems: 'center' }}>
            <UserAvatar userId={who.id} name={who.name} size={56} enlarge />
            <View style={{ flex: 1 }}>
              <T size={17} w="b">{who.name}</T>
              <T size={13} color={C.sub}>{lineOf(areaName(who.area, L.lang), L.t('mMemberSince', { d: dateLabel(who.createdAt, L.lang) }))}</T>
              <T size={13} color={C.sub}>{lineOf(L.t('mItemsSoldN', { n: who.soldCount ?? t0.count }), who.ratingN ? L.t('ratingN', { a: who.ratingAvg ?? 0, n: who.ratingN }) : L.t('noRatings'))}</T>
            </View>
          </View>
          <Btn small v="outline" title={L.t('rpViewProfile')} onPress={() => app.push('adminUser', { userId: who.id })} />
        </Card>
      ) : null}
      {/* The reason(s), notes and who reported */}
      <T size={14} w="b" color={C.sub} style={{ marginTop: 16, marginBottom: 6 }}>{group.length > 1 ? L.t('rpReasonsN', { n: group.length }) : L.t('rpReason')}</T>
      {group.map((g) => {
        const by = repo.user(g.by);
        return (
          <Card key={g.id} style={{ marginBottom: 8, gap: 4 }}>
            <T size={16} w="s">{L.t(reportReasonKey(g.reason) as any)}</T>
            {g.note ? <T size={14} lh={20} auto>{`“${iso(g.note)}”`}</T> : null}
            <Pressable onPress={() => by && app.push('adminUser', { userId: by.id })} disabled={!by}><T size={13} color={by ? C.primary : C.sub}>{lineOf(L.t('rpBy', { n: iso(by?.name || L.t('sDeletedUser')) }), ago(g.at, L.lang))}</T></Pressable>
            {g.chatId ? <Btn small v="ghost" icon="chat" title={L.t('mReadChat')} onPress={() => app.push('adminChat', { chatId: g.chatId!, reported: who?.id ?? '' })} /> : null}
            {g.status !== 'open' ? <T size={13} w="s" color={C.primary}>{lineOf(L.t(reportStatusKey(g.status) as any), g.closedNote, g.closedAt ? dateLabel(g.closedAt, L.lang) : undefined)}</T> : null}
          </Card>
        );
      })}
      {/* History of the reported person */}
      {who ? (
        <>
          <T size={14} w="b" color={C.sub} style={{ marginTop: 12, marginBottom: 6 }}>{L.t('rpHistory')}</T>
          <Card style={{ gap: 4 }}>
            <T size={14}>{L.t('rpEarlier', { n: history.length })}</T>
            {history.slice(0, 5).map((h) => <T key={h.id} size={13} color={C.sub}>{lineOf(L.t(reportReasonKey(h.reason) as any), L.t(reportStatusKey(h.status) as any), ago(h.at, L.lang))}</T>)}
            <T size={14}>{L.t('mWarnings', { n: who.warnings?.length ?? 0 })}</T>
            {(who.warnings ?? []).slice(0, 3).map((w, i) => <T key={i} size={13} color={C.sub}>{lineOf(dateLabel(w.at, L.lang), w.note)}</T>)}
            <T size={14}>{L.t('bBlockedBy', { n: counts[who.id] ?? 0 })}</T>
            {who.suspended ? <T size={14} w="b" color={C.brown}>{lineOf(L.t('mSuspended'), who.suspended.reason)}</T> : null}
          </Card>
        </>
      ) : null}
      {/* Actions */}
      {r.status === 'open' && !isSelf ? (
        <>
          <T size={14} w="b" color={C.sub} style={{ marginTop: 16, marginBottom: 6 }}>{L.t('rpActions')}</T>
          {busy ? <ActivityIndicator color={C.primary} /> : (
            <View style={{ gap: 8 }}>
              {it && !it.hidden && (it.status === 'active' || it.status === 'hold') ? <Btn v="danger" icon="x" title={L.t('mHidePost')} onPress={() => setAct('hide')} /> : null}
              {who?.avatar ? <Btn v="danger" title={L.t('avRemove')} onPress={() => setAct('photo')} /> : null}
              {who ? <Btn v="outline" icon="info" title={L.t('mWarn')} onPress={() => setAct('warn')} /> : null}
              {who ? (who.suspended ? <Btn v="outline" title={L.t('mUnsuspend')} onPress={unsuspend} /> : <Btn v="danger" title={L.t('mSuspend')} onPress={() => setAct('suspend')} />) : null}
              <Btn v="soft" icon="check" title={L.t('rpNoProblem')} onPress={noProblem} />
            </View>
          )}
        </>
      ) : null}
      <ActionSheet act={act} lang={(who?.lang as Lang) ?? 'ar'} name={who?.name ?? ''} onClose={() => setAct(null)} onDone={run} />
    </Screen>
  );
}

/** A reported chat, read only: the buyer on one side and the seller on the other, names above each group of messages. */
export function AdminChat({ params }: ScreenProps) {
  const L = useL();
  const db = useDB();
  const [chat, setChat] = useState<Chat | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!isServer()) { const c = db.chats.find((x) => x.id === params.chatId); if (c) setChat(c); else setMissing(true); return; }
    (require('../data/server/sync') as typeof import('../data/server/sync')).adminReadChatV2(params.chatId).then((c) => { if (c) setChat(c); else setMissing(true); }, () => setMissing(true));
  }, [params.chatId]);
  if (!chat) return <Screen header={<Header title={L.t('mReadChat')} />}>{missing ? <Empty text={L.t('noneHere')} icon="chat" /> : <ActivityIndicator color={C.primary} />}</Screen>;
  const buyer = repo.user(chat.buyerId), seller = repo.user(chat.sellerId);
  const nameOf = (id: string) => (id === chat.buyerId ? buyer?.name : id === chat.sellerId ? seller?.name : undefined) || L.t('sDeletedUser');
  const mark = (id: string) => (params.reported && id === params.reported ? ` · ${L.t('acReported')}` : '');
  const title = L.t('acTitle', { a: iso(nameOf(chat.buyerId)), b: iso(nameOf(chat.sellerId)) });
  return (
    <Screen header={<Header title={title} sub={L.t('mReadOnly')} />}>
      <View style={{ flexDirection: L.row, justifyContent: 'space-between', marginBottom: 10 }}>
        <T size={13} w="s" color={C.sub}>{`${L.t('acBuyer')}: ${iso(nameOf(chat.buyerId))}${mark(chat.buyerId)}`}</T>
        <T size={13} w="s" color={C.primary}>{`${L.t('acSeller')}: ${iso(nameOf(chat.sellerId))}${mark(chat.sellerId)}`}</T>
      </View>
      {chat.messages.map((m: Message, i: number) => {
        const isSeller = m.from === chat.sellerId;
        const first = i === 0 || chat.messages[i - 1].from !== m.from;
        const side = isSeller ? (L.rtl ? 'flex-start' : 'flex-end') : L.rtl ? 'flex-end' : 'flex-start';
        const pics = m.photos ?? (m.photo ? [m.photo] : []);
        return (
          <View key={m.id} style={{ alignSelf: side, maxWidth: '82%', marginTop: first ? 10 : 3 }}>
            {first ? <T size={12} w="b" color={isSeller ? C.primary : C.sub} align={isSeller !== L.rtl ? 'right' : 'left'}>{`${iso(nameOf(m.from))}${mark(m.from)}`}</T> : null}
            <View style={{ backgroundColor: isSeller ? C.selBg : C.card, borderWidth: 1, borderColor: isSeller ? C.primary : C.border, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 8, gap: 4 }}>
              {pics.length ? <View style={{ flexDirection: 'row', gap: 4 }}>{pics.map((p, j) => <Pic key={j} pic={p} w={110} h={110} radius={8} />)}</View> : null}
              {m.offer ? <T size={15} w="b">{`${L.t('acOffer')}: ${L.m(m.offer.amount)}`}</T> : null}
              {m.text ? <T size={15} auto>{m.text}</T> : null}
              {m.flagged ? <View style={{ alignSelf: 'flex-start', backgroundColor: C.errBg, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}><T size={11} w="b" color={C.brown}>{L.t('acOffensive')}</T></View> : null}
              <T size={11} color={C.sub}>{dateLabel(m.at, L.lang)}</T>
            </View>
          </View>
        );
      })}
      <View style={{ height: 20 }} />
    </Screen>
  );
}
