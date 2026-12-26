/**
 * Contact us: email (with Copy) and "Open a ticket". My tickets and each ticket's conversation.
 * Admin > Tickets: filter by status and subject, search by number or person, answer, private note, close.
 * Only that person and Admin can see a ticket and its photos.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { deviceInfo } from '../core/deviceInfo';
import { uid } from '../data/core';
import { useDB } from '../data/repo';
import { HELP_EMAIL, MAX_TICKET_PHOTOS, ticketApi, TICKET_SUBJECTS, ticketsOf, ticketRepo } from '../data/tickets';
import type { Ticket, TicketStatus, TicketSubject } from '../data/types';
import { displayPhone } from '../data/phone';
import { dateLabel, timeLabel, clockOf } from '../i18n';
import { C, F } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Chip, ChipRow, Empty, Field, Header, Notice, Pic, Screen, Segments, T } from '../ui/kit';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';
import { useAlertsRead } from '../core/useAlertsRead';

async function copyText(s: string) {
  try {
    const Clip = require('expo-clipboard');
    await Clip.setStringAsync(s);
    return true;
  } catch {
    return false;
  }
}

/** The email box (also before login). The address can be tapped (opens the mail app) or copied. */
export function HelpEmail() {
  const app = useApp();
  const L = useL();
  return (
    <Card>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
        <Icon name="send" color={C.primary} />
        <View style={{ flex: 1 }}><T size={15} w="s">{L.t('cEmailUs')}</T></View>
        <Btn small v="outline" title={L.t('cCopy')} onPress={async () => { if (await copyText(HELP_EMAIL)) app.toast(L.t('cCopied')); }} />
      </View>
      {/* The whole address on its own line (never broken), tappable: opens the mail app. */}
      <Pressable onPress={() => Linking.openURL(`mailto:${HELP_EMAIL}`).catch(() => {})} hitSlop={6} style={{ marginTop: 6 }}>
        <T ltr size={15} w="b" color={C.primary} align={L.rtl ? 'right' : 'left'} style={{ textDecorationLine: 'underline' }}>{HELP_EMAIL}</T>
      </Pressable>
    </Card>
  );
}

export function ContactUs(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId;
  const mine = me ? ticketsOf(me) : [];
  void db;
  return (
    <Screen header={<Header title={L.t('cContactUs')} />}>
      <HelpEmail />
      {me ? (
        <>
          <Pressable onPress={() => app.push('newTicket')} style={{ marginTop: 12 }}>
            <Card>
              <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
                <Icon name="chat" color={C.primary} />
                <View style={{ flex: 1 }}>
                  <T size={16} w="b">{L.t('cOpenTicket')}</T>
                  <T size={13} color={C.sub}>{L.t('cOpenTicketSub')}</T>
                </View>
                <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
              </View>
            </Card>
          </Pressable>
          <Btn v="ghost" style={{ marginTop: 8 }} title={`${L.t('cMyTickets')}${mine.length ? ` (${mine.length})` : ''}`} onPress={() => app.push('myTickets')} />
        </>
      ) : (
        <T size={14} color={C.sub} style={{ marginTop: 12 }}>{L.t('cEmailOnly')}</T>
      )}
    </Screen>
  );
}

function PhotoPicks({ pics, onChange, onAdd }: { pics: string[]; onChange: (p: string[]) => void; onAdd: () => void }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, gap: 12, marginTop: 8, flexWrap: 'wrap' }}>
      {pics.map((p, i) => (
        <View key={p + i}>
          <Pic pic={p} w={84} h={84} radius={10} />
          <Pressable accessibilityLabel={L.t('removePhoto')} hitSlop={8} onPress={() => onChange(pics.filter((_, j) => j !== i))} style={{ position: 'absolute', top: -8, right: -8, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(28,30,22,0.88)', borderWidth: 2, borderColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="x" size={14} color={C.white} stroke={2.6} />
          </Pressable>
        </View>
      ))}
      {pics.length < MAX_TICKET_PHOTOS ? (
        <Pressable onPress={onAdd} style={{ width: 84, height: 84, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="camera" color={C.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** New ticket. What was written stays if sending fails, and the same ticket is never sent twice (its id is made once). */
export function NewTicket(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const draft = db.ticketDrafts?.[me];
  const [id] = useState(draft?.id ?? ticketRepo.newId());
  const [subject, setSubject] = useState<TicketSubject | ''>(draft?.subject ?? '');
  const [body, setBody] = useState(draft?.body ?? '');
  const [photos, setPhotos] = useState<string[]>(draft?.photos ?? []);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState<number | null>(null);
  const send = async () => {
    setBusy(true);
    setErr('');
    ticketRepo.saveDraft(me, { id, subject, body, photos });
    const r = await ticketApi.open(me, id, subject as TicketSubject, body, photos, { ...deviceInfo(), lang: L.lang });
    setBusy(false);
    if (r.ok) setDone(r.number);
    else setErr(L.t(r.kind === 'too_many' ? 'cTooMany' : r.kind === 'too_many_photos' ? 'cTooManyPhotos' : 'cNotSent'));
  };
  if (done !== null) {
    return (
      <Screen header={<Header title={L.t('cContactUs')} />} footer={<Btn title={L.t('mDone')} onPress={() => app.replace('myTickets')} />}>
        <View style={{ alignItems: 'center', paddingVertical: 30, gap: 10 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.selBg, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={34} color={C.primary} /></View>
          <T size={22} w="b" center>{L.t('cReceived')}</T>
          <T size={30} w="b" color={C.primary} center ltr>{`#${done}`}</T>
          <T size={15} color={C.sub} center>{L.t('cReceivedN', { n: done })}</T>
        </View>
      </Screen>
    );
  }
  return (
    <Screen header={<Header title={L.t('cOpenTicket')} />} footer={<Btn title={L.t('cSend')} busy={busy} disabled={!subject || !body.trim()} onPress={send} />}>
      <T size={15} w="s" style={{ marginBottom: 8 }}>{L.t('cSubject')}</T>
      <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
        {TICKET_SUBJECTS.map((s) => <Chip key={s.id} title={L.tr(s.name)} selected={subject === s.id} onPress={() => setSubject(s.id)} />)}
      </View>
      {subject === 'user' ? <Notice style={{ marginTop: 12 }} text={L.t('cUserHint')} /> : null}
      <Field style={{ marginTop: 16 }} label={L.t('cMessage')} value={body} onChangeText={setBody} placeholder={L.t('cMessagePh')} multiline maxLength={4000} />
      <T size={15} w="s" style={{ marginTop: 16 }}>{L.t('cPhotosOpt')}</T>
      <PhotoPicks pics={photos} onChange={setPhotos} onAdd={() => setPhotoOpen(true)} />
      <View style={{ backgroundColor: C.selBg, borderRadius: 10, padding: 12, marginTop: 16 }}>
        <T size={13} color={C.ink}>{L.t('cWeAdd')}</T>
      </View>
      {err ? <View style={{ backgroundColor: C.errBg, borderRadius: 10, padding: 12, marginTop: 12 }}><T size={14} w="s" color={C.brown}>{err}</T></View> : null}
      <PhotoSheet visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => setPhotos((old) => [...old, ...ps].slice(0, MAX_TICKET_PHOTOS))} max={Math.max(1, MAX_TICKET_PHOTOS - photos.length)} />
    </Screen>
  );
}

const statusKey = (s: TicketStatus) => (s === 'open' ? 'cStatusOpen' : s === 'answered' ? 'cStatusAnswered' : 'cStatusClosed');
function StatusTag({ s }: { s: TicketStatus }) {
  const L = useL();
  const color = s === 'answered' ? C.primary : s === 'open' ? C.brown : C.sub;
  return <View style={{ borderRadius: 8, borderWidth: 1, borderColor: color, paddingHorizontal: 8, paddingVertical: 2 }}><T size={12} w="b" color={color}>{L.t(statusKey(s))}</T></View>;
}
function TicketRow({ t, admin }: { t: Ticket; admin?: boolean }) {
  const app = useApp();
  const L = useL();
  const last = t.messages[t.messages.length - 1];
  return (
    <Pressable onPress={() => app.push(admin ? 'adminTicket' : 'ticket', { ticketId: t.id })} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.border, gap: 4 }}>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}>
        <T ltr size={15} w="b">{`#${t.number}`}</T>
        <View style={{ flex: 1 }}><T size={15} w="s">{L.tr(TICKET_SUBJECTS.find((x) => x.id === t.subject)?.name)}</T></View>
        <StatusTag s={t.status} />
      </View>
      {admin ? <T size={13} color={C.sub}>{`${t.userName} · ${t.userEmail}`}</T> : null}
      {last ? <T size={14} color={C.sub}>{last.body.length > 80 ? last.body.slice(0, 78) + '…' : last.body}</T> : null}
      <T size={12} color={C.sub}>{dateLabel(t.updatedAt, L.lang)}</T>
    </Pressable>
  );
}

export function MyTickets(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  useDB();
  useEffect(() => { ticketApi.refresh().catch(() => {}); }, []);
  const list = ticketsOf(app.session.userId!);
  return (
    <Screen header={<Header title={L.t('cMyTickets')} />} footer={<Btn v="outline" title={L.t('cOpenTicket')} onPress={() => app.push('newTicket')} />}>
      {list.length ? list.map((t) => <TicketRow key={t.id} t={t} />) : <Empty text={L.t('cNoTickets')} icon="chat" />}
    </Screen>
  );
}

/** One ticket: the messages (photos open full screen), reply with up to 3 photos. Admin also sees details, private notes and Close. */
function TicketView({ ticketId, admin }: { ticketId: string; admin?: boolean }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const t = (db.tickets ?? []).find((x) => x.id === ticketId);
  const me = app.session.userId!;
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => { if (!t) ticketApi.refresh().catch(() => {}); }, [ticketId]);
  if (!t) return <Screen header={<Header title="" />}><Empty text={L.t('bNotAvailable')} icon="chat" /></Screen>;
  const notes = admin ? (db.ticketNotes ?? []).filter((n) => n.ticketId === ticketId) : [];
  const send = async () => {
    setBusy(true);
    const ok = admin ? await ticketApi.adminReply(me, t.id, uid('tm'), text, photos) : await ticketApi.reply(t.id, me, uid('tm'), text, photos);
    setBusy(false);
    if (ok) { setText(''); setPhotos([]); }
  };
  return (
    <Screen header={<Header title={L.t('cTicketN', { n: t.number })} right={<StatusTag s={t.status} />} />}>
      <T size={15} w="s" color={C.sub}>{L.tr(TICKET_SUBJECTS.find((x) => x.id === t.subject)?.name)}</T>
      {admin ? (
        <Card style={{ marginTop: 10 }}>
          <T size={14} w="b">{L.t('aDetails')}</T>
          <T size={13} color={C.sub}>{`${t.userName} · `}<T ltr size={13} color={C.sub}>{t.userEmail}</T></T>
          {t.userPhone ? <T ltr size={13} color={C.sub} align={L.rtl ? 'right' : 'left'}>{displayPhone(t.userPhone)}</T> : null}
          <T size={13} color={C.sub}>{`${t.appVersion} · ${t.device} · ${t.os} · ${t.lang.toUpperCase()}`}</T>
        </Card>
      ) : null}
      <View style={{ gap: 10, marginTop: 12 }}>
        {t.messages.map((m) => {
          const mine = admin ? m.fromAdmin : !m.fromAdmin;
          return (
            <View key={m.id} style={{ alignSelf: mine ? (L.rtl ? 'flex-start' : 'flex-end') : L.rtl ? 'flex-end' : 'flex-start', maxWidth: '88%', backgroundColor: m.fromAdmin ? C.selBg : C.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: C.border }}>
              <T size={12} w="b" color={m.fromAdmin ? C.primary : C.sub}>{m.fromAdmin ? L.t('cTeam') : admin ? t.userName : L.t('cYou')}</T>
              {m.body ? <T size={15} style={{ marginTop: 4 }}>{m.body}</T> : null}
              {m.photos.length ? (
                <View style={{ flexDirection: L.row, gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  {m.photos.map((p, i) => <Pressable key={p + i} onPress={() => app.viewPhotos(m.photos, i)}><Pic pic={p} w={admin ? 120 : 90} h={admin ? 120 : 90} radius={8} /></Pressable>)}
                </View>
              ) : null}
              <T size={11} color={C.sub} style={{ marginTop: 4 }}>{m.state === 'failed' ? L.t('sNotSent') : m.state === 'sending' ? L.t('sSending') : `${dateLabel(m.at, L.lang)} ${timeLabel(clockOf(m.at), L.lang)}`}</T>
            </View>
          );
        })}
      </View>
      <View style={{ marginTop: 18 }}>
        <Field label={admin ? L.t('aAnswer') : L.t('cReply')} value={text} onChangeText={setText} placeholder={L.t('cReplyPh')} multiline maxLength={4000} />
        <PhotoPicks pics={photos} onChange={setPhotos} onAdd={() => setPhotoOpen(true)} />
        {!admin && t.status === 'closed' ? <T size={13} color={C.sub} style={{ marginTop: 8 }}>{L.t('cReopenNote')}</T> : null}
        <Btn style={{ marginTop: 12 }} title={L.t('cSend')} busy={busy} disabled={!text.trim() && !photos.length} onPress={send} />
      </View>
      {admin ? (
        <View style={{ marginTop: 22, backgroundColor: C.notice, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: C.noticeLine }}>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6 }}><Icon name="shield" size={18} color={C.brown} /><T size={15} w="b" color={C.brown}>{L.t('aPrivateNote')}</T></View>
          {notes.map((n) => <T key={n.id} size={14} style={{ marginTop: 6 }}>{`• ${n.body}`}</T>)}
          <Field style={{ marginTop: 8 }} value={note} onChangeText={setNote} multiline maxLength={2000} />
          <Btn small v="outline" style={{ marginTop: 8 }} title={L.t('aAddNote')} disabled={!note.trim()} onPress={async () => { await ticketApi.adminNote(me, t.id, note); setNote(''); }} />
        </View>
      ) : null}
      {admin && t.status !== 'closed' ? <Btn v="ghost" style={{ marginTop: 12 }} title={L.t('aClose')} onPress={async () => { if (await app.confirm({ title: L.t('aClose'), yes: L.t('aClose') })) await ticketApi.adminClose(me, t.id); }} /> : null}
      <PhotoSheet visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => setPhotos((old) => [...old, ...ps].slice(0, MAX_TICKET_PHOTOS))} max={Math.max(1, MAX_TICKET_PHOTOS - photos.length)} />
    </Screen>
  );
}
export const TicketThread = ({ params }: ScreenProps) => { useAlertsRead({ ticketId: params.ticketId }); return <TicketView ticketId={params.ticketId} />; };
export const AdminTicket = ({ params }: ScreenProps) => <TicketView ticketId={params.ticketId} admin />;

export function AdminTickets(_: ScreenProps) {
  const L = useL();
  const db = useDB();
  const [st, setSt] = useState<'all' | TicketStatus>('open');
  const [sub, setSub] = useState<'' | TicketSubject>('');
  const [q, setQ] = useState('');
  useEffect(() => { ticketApi.refresh().catch(() => {}); }, []);
  const list = useMemo(() => (db.tickets ?? [])
    .filter((t) => (st === 'all' || t.status === st) && (!sub || t.subject === sub))
    .filter((t) => { const s = q.trim().toLowerCase().replace(/^#/, ''); return !s || String(t.number).includes(s) || t.userName.toLowerCase().includes(s) || t.userEmail.toLowerCase().includes(s); })
    .sort((a, b) => b.updatedAt - a.updatedAt), [db.tickets, st, sub, q]);
  return (
    <Screen header={<Header title={L.t('aTickets')} sub={L.t('admin')} />}>
      <Segments items={(['open', 'answered', 'closed', 'all'] as const).map((x) => ({ id: x, title: x === 'all' ? L.t('aAll') : L.t(statusKey(x)) }))} value={st} onChange={(v) => setSt(v as any)} />
      <ChipRow>
        <Chip title={L.t('aAll')} selected={!sub} onPress={() => setSub('')} />
        {TICKET_SUBJECTS.map((s) => <Chip key={s.id} title={L.tr(s.name)} selected={sub === s.id} onPress={() => setSub(s.id)} />)}
      </ChipRow>
      <Field style={{ marginTop: 8 }} value={q} onChangeText={setQ} placeholder={L.t('aSearchTickets')} />
      {list.length ? list.map((t) => <TicketRow key={t.id} t={t} admin />) : <Empty text={L.t('cNoTickets')} icon="chat" />}
    </Screen>
  );
}
void F;
