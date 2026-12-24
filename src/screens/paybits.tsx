/** Payment pieces for customers and stores: hold status, "Money not back yet?", the store's "Offer another time". */
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { clockNow } from '../core/clock';
import { useApp, useL } from '../core/ctx';
import { HOLD_MAX_DAYS } from '../data/payments';
import { allTimes, balanceOf, repo, staffName, startMs, useDB } from '../data/repo';
import type { StoreOrder } from '../data/types';
import { clockOf, dateLabel, dayKey, dayKeyLabel, timeLabel } from '../i18n';
import { C } from '../theme';
import { Btn, Chip, ChipRow, Header, LinkBtn, Notice, Screen, Sheet, T } from '../ui/kit';
import { Pill } from './bits';
import type { ScreenProps } from './registry';

const when = (ms: number, L: ReturnType<typeof useL>) => `${dayKeyLabel(dayKey(ms), L.lang)} ${dateLabel(ms, L.lang)}, ${timeLabel(clockOf(ms), L.lang)}`;

/** Customer: payment status (held / paid / released / refunded), when the money is taken, and help after a release. */
export function PayBox({ o }: { o: StoreOrder }) {
  const app = useApp();
  const L = useL();
  const p = o.pay!;
  const db = useDB();
  const owed = Math.max(0, balanceOf(db, o.buyerId));
  const label = { held: L.t('psHeld'), paid: L.t('psPaid'), released: L.t('psReleased'), refunded: L.t('psRefunded'), failed: L.t('psFailed') }[p.state];
  const tone = p.state === 'paid' ? 'olive' : p.state === 'held' ? 'notice' : p.state === 'failed' ? 'brown' : 'gray';
  return (
    <View style={{ marginTop: 14, backgroundColor: C.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: C.border, gap: 4 }}>
      <T size={15} w="s">{L.t('payStatusLbl', { s: '' }).replace(/[:：]\s*$/, '')}</T>
      <Pill text={label} tone={tone as any} />
      {p.state === 'held' && o.kind === 'booking' && p.captureAt ? <T size={13} color={C.sub}>{L.t('takenAtLbl', { t: when(p.captureAt, L) })}</T> : null}
      {p.state === 'held' && o.kind === 'order' ? <T size={13} color={C.sub}>{L.t('takenWhenAccepted')}</T> : null}
      {p.state === 'failed' ? <T size={13} color={C.brown}>{L.t('payFailedNote')}</T> : null}
      {p.state === 'released' ? (
        <>
          <T size={14}>{p.reversed ? L.t('reversedMsg', { p: L.m(o.charged) }) : L.t('releasedMsg')}</T>
          {o.extraFee && owed > 0 ? <T size={14} w="s" style={{ marginTop: 4 }}>{L.t('releasedOwe', { p: L.m(o.charged), o: L.m(owed) })}</T> : null}
          <LinkBtn title={L.t('moneyNotBack')} color={C.primary} onPress={() => app.push('holdHelp', { orderId: o.id })} />
        </>
      ) : null}
      <T size={12} color={C.sub} ltr>{L.t('payRef', { r: p.ref })}</T>
    </View>
  );
}

/** "Money not back yet?" — the hold was released; banks can take time. Shows the payment reference. */
export function HoldHelp({ params }: ScreenProps) {
  const L = useL();
  const db = useDB();
  const o = db.orders.find((x) => x.id === params.orderId);
  return (
    <Screen header={<Header title={L.t('holdHelpTitle')} />}>
      <T size={16} lh={25}>{L.t('holdHelp1')}</T>
      <T size={16} lh={25} style={{ marginTop: 10 }}>{L.t('holdHelp2')}</T>
      <T size={16} lh={25} style={{ marginTop: 10 }}>{L.t('holdHelp3')}</T>
      {o?.pay ? (
        <Notice style={{ marginTop: 16 }} title={L.t('payRef', { r: o.pay.ref })} text={`${L.m(o.charged)}${o.pay.releasedAt ? ' · ' + L.t('releasedOn', { t: when(o.pay.releasedAt, L) }) : ''}`} />
      ) : null}
    </Screen>
  );
}

/** Store: offer the customer another time (within 10 days of the payment). The customer must agree. */
export function OfferSheet({ open, o, onClose }: { open: boolean; o: StoreOrder; onClose: () => void }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = db.stores.find((x) => x.id === o.storeId)!;
  const limit = (o.pay?.heldAt ?? o.at) + HOLD_MAX_DAYS * 86400000;
  const days = useMemo(() => Array.from({ length: 11 }).map((_, i) => dayKey(clockNow() + i * 86400000)).filter((d) => startMs(d, '00:00') <= limit), [open]);
  const [staffId, setStaffId] = useState(o.booking!.staffId);
  const [day, setDay] = useState(o.booking!.day);
  const [time, setTime] = useState<string | null>(null);
  const service = o.lines[0]?.productId;
  const times = open && service ? allTimes(s.id, service, day, staffId).filter((x) => x.free && startMs(day, x.time) <= limit) : [];
  return (
    <Sheet visible={open} onClose={onClose}>
      <T size={20} w="b">{L.t('pickNewTime')}</T>
      <View style={{ marginTop: 12 }}>
        <ChipRow pad={20}>{s.staff.filter((x) => !x.removed && !x.paused).map((x) => <Chip key={x.id} title={staffName(x, L.lang)} selected={staffId === x.id} onPress={() => { setStaffId(x.id); setTime(null); }} />)}</ChipRow>
      </View>
      <View style={{ marginTop: 8 }}>
        <ChipRow pad={20}>{days.map((d) => <Chip key={d} minW={70} title={`${dayKeyLabel(d, L.lang)} ${Number(d.slice(8))}`} selected={day === d} onPress={() => { setDay(d); setTime(null); }} />)}</ChipRow>
      </View>
      <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {times.length ? times.slice(0, 30).map((x) => <Chip key={x.time} title={timeLabel(x.time, L.lang)} selected={time === x.time} onPress={() => setTime(x.time)} style={{ width: '23%' }} />) : <T color={C.sub}>{L.t('noTimes')}</T>}
      </View>
      <Btn style={{ marginTop: 14 }} title={L.t('sendOffer')} disabled={!time} onPress={() => {
        if (time && repo.proposeTime(o.id, staffId, day, time)) {
          app.toast(L.t('offerSent'));
          onClose();
        } else app.toast(L.t('slotTaken'));
      }} />
    </Sheet>
  );
}
