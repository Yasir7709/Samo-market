/**
 * Customer booking page. Booked or blocked times stay visible, greyed out with a line through, and can't be picked
 * (never shows why or who). Past times are hidden. Times are grouped Morning / Afternoon / Evening, with a one-tap
 * "Next available" at the top. Off or full days stay visible, greyed out. Each barber shows a photo or initials, the
 * name in the app language and the next free time. The button shows the full choice: "Book Ahmed, Today 4:00 PM, SAR 50".
 */
import { clockNow } from '../core/clock';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { allTimes, dayStatus, isOpenNow, nextFree, staffCanDo, staffName, storeAccepting, useDB } from '../data/repo';
import type { Staff, Store } from '../data/types';
import { dayKey, dayKeyLabel, timeLabel } from '../i18n';
import { C } from '../theme';
import { Avatar, Btn, Chip, ChipRow, Header, Pic, Screen, T } from '../ui/kit';
import { storeStatusLine } from './home';
import type { ScreenProps } from './registry';

const DAYS = 10; // a card hold lasts 14 days at most: bookings up to 10 days ahead

function whenText(day: string, time: string, L: ReturnType<typeof useL>) {
  const today = dayKey(clockNow());
  const tomorrow = dayKey(clockNow() + 86400000);
  const d = day === today ? L.t('todayWord') : day === tomorrow ? L.t('tomorrowWord') : `${dayKeyLabel(day, L.lang)} ${Number(day.slice(8))}`;
  return `${d} ${timeLabel(time, L.lang)}`;
}

function BarberCard({ st, name, next, selected, onPress }: { st?: Staff; name: string; next: string; selected: boolean; onPress: () => void }) {
  const L = useL();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: selected }} style={{ width: 124, minHeight: 138, padding: 10, borderRadius: 14, borderWidth: selected ? 2 : 1, borderColor: selected ? C.primary : C.border, backgroundColor: selected ? C.selBg : C.card, alignItems: 'center', gap: 6 }}>
      {st?.photo ? <Pic pic={st.photo} w={52} h={52} radius={26} /> : <Avatar name={st ? name : '★'} size={52} bg={st ? undefined : C.primary} color={st ? undefined : C.onPrimary} />}
      <T size={15} w="b" center>{name}</T>
      <T size={12} color={next ? C.primary : C.sub} center lh={16}>{next || L.t('noFreeSoon')}</T>
    </Pressable>
  );
}

export function Booking({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const s = db.stores.find((x) => x.id === params.storeId) as Store | undefined;
  const days = useMemo(() => Array.from({ length: DAYS }).map((_, i) => dayKey(clockNow() + i * 86400000)), []);
  const [serviceId, setServiceId] = useState<string>(params.serviceId ?? s?.products.find((p) => p.kind === 'service' && p.available)?.id ?? '');
  const [staffId, setStaffId] = useState<string | 'any'>('any');
  const [day, setDay] = useState(days[0]);
  const [time, setTime] = useState<string | null>(null);
  if (!s) return null;
  const service = s.products.find((p) => p.id === serviceId);
  const team = s.staff.filter((st) => !st.removed && !st.paused && service && staffCanDo(st, service.id));
  const first = service ? nextFree(s.id, service.id, staffId, DAYS) : null;
  const slots = service ? allTimes(s.id, service.id, day, staffId) : [];
  const chosen = slots.find((x) => x.time === time && x.free);
  const who = staffId !== 'any' ? staffId : chosen?.staff[0];
  const whoName = staffName(s.staff.find((x) => x.id === who), L.lang);
  const price = service ? service.salePrice ?? service.price : 0;
  const groups: { k: 'morning' | 'afternoon' | 'evening'; list: typeof slots }[] = [
    { k: 'morning', list: slots.filter((x) => x.min < 12 * 60) },
    { k: 'afternoon', list: slots.filter((x) => x.min >= 12 * 60 && x.min < 17 * 60) },
    { k: 'evening', list: slots.filter((x) => x.min >= 17 * 60) },
  ];
  const pickNext = () => {
    if (!first) return;
    setDay(first.day);
    setTime(first.time);
  };
  const book = () => {
    if (!service || !chosen || !who) return;
    app.push('checkout', { storeId: s.id, booking: { serviceId, staffId: who, day, time: chosen.time } });
  };
  return (
    <Screen
      header={<Header title={L.tr(s.name)} sub={storeAccepting(s) && !isOpenNow(s) ? storeStatusLine(s, L) : undefined} />}
      footer={<Btn title={chosen && who ? L.t('continueBooking', { n: whoName, d: whenText(day, chosen.time, L) }) : L.t('pickATime')} disabled={!chosen || !storeAccepting(s)} onPress={book} />}
    >
      <ChipRow>
        {s.products.filter((p) => p.kind === 'service' && p.available).map((p) => (
          <Chip key={p.id} title={`${L.tr(p.name)} · ${L.m(p.salePrice ?? p.price)} · ${L.t('minShort', { n: p.minutes ?? 30 })}`} selected={serviceId === p.id} onPress={() => { setServiceId(p.id); setTime(null); setStaffId('any'); }} />
        ))}
      </ChipRow>
      {first ? (
        <Pressable onPress={pickNext} accessibilityRole="button" style={{ marginTop: 14, minHeight: 54, borderRadius: 14, backgroundColor: C.btn, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 }}>
          <T size={16} w="b" color={C.white} center>{L.t('nextAvailable', { t: whenText(first.day, first.time, L) })}</T>
        </Pressable>
      ) : <T color={C.sub} style={{ marginTop: 14 }}>{L.t('noFreeSoon')}</T>}

      <T size={16} w="b" style={{ marginTop: 18, marginBottom: 10 }}>{L.t('chooseBarber')}</T>
      <ChipRow>
        <BarberCard name={L.t('anyAvailable')} next={service && nextFree(s.id, service.id, 'any', DAYS) ? (() => { const n = nextFree(s.id, service.id, 'any', DAYS)!; return L.t('nextFreeShort', { t: whenText(n.day, n.time, L) }); })() : ''} selected={staffId === 'any'} onPress={() => { setStaffId('any'); setTime(null); }} />
        {team.map((st) => {
          const n = service ? nextFree(s.id, service.id, st.id, DAYS) : null;
          return <BarberCard key={st.id} st={st} name={staffName(st, L.lang)} next={n ? L.t('nextFreeShort', { t: whenText(n.day, n.time, L) }) : ''} selected={staffId === st.id} onPress={() => { setStaffId(st.id); setTime(null); }} />;
        })}
      </ChipRow>

      <T size={16} w="b" style={{ marginTop: 18, marginBottom: 10 }}>{L.t('day')}</T>
      <ChipRow>
        {days.map((d) => {
          const st = service ? dayStatus(s.id, service.id, d, staffId) : 'off';
          const off = st !== 'open';
          return (
            <Pressable key={d} onPress={() => { setDay(d); setTime(null); }} accessibilityState={{ selected: day === d, disabled: off }} style={{ width: 74, minHeight: 64, borderRadius: 12, borderWidth: day === d ? 2 : 1, borderColor: day === d ? C.primary : C.border, backgroundColor: off ? C.tab : day === d ? C.selBg : C.card, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 }}>
              <T size={13} w="s" color={off ? C.dim : C.ink} center>{dayKeyLabel(d, L.lang)}</T>
              <T size={17} w="b" color={off ? C.dim : C.ink} center>{Number(d.slice(8))}</T>
              {off ? <T size={11} color={C.dim} center lh={14}>{st === 'full' ? L.t('dayFull') : L.t('dayOff')}</T> : null}
            </Pressable>
          );
        })}
      </ChipRow>

      {slots.length ? groups.filter((g) => g.list.length).map((g) => (
        <View key={g.k} style={{ marginTop: 16 }}>
          <T size={15} w="b" color={C.sub} style={{ marginBottom: 8 }}>{L.t(g.k)}</T>
          <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
            {g.list.map((x) => (
              <Pressable
                key={x.time}
                disabled={!x.free}
                accessibilityLabel={x.free ? timeLabel(x.time, L.lang) : `${timeLabel(x.time, L.lang)}, ${L.t('bookedA11y')}`}
                accessibilityState={{ disabled: !x.free, selected: time === x.time }}
                onPress={() => setTime(x.time)}
                style={{ width: '31.5%', minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: time === x.time ? 2 : 1, borderColor: time === x.time ? C.primary : x.free ? C.border : C.border, backgroundColor: !x.free ? C.tab : time === x.time ? C.selBg : C.card }}
              >
                <T size={15} w={time === x.time ? 'b' : 's'} color={x.free ? C.ink : C.dim} center style={!x.free ? { textDecorationLine: 'line-through' } : undefined}>
                  {timeLabel(x.time, L.lang)}
                </T>
              </Pressable>
            ))}
          </View>
        </View>
      )) : <T color={C.sub} style={{ marginTop: 16 }}>{L.t('noTimes')}</T>}
    </Screen>
  );
}
