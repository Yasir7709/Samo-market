/**
 * Opening hours without typing: one row per day (name, on/off switch, "9:00 AM - 11:00 PM"), a scroll time picker in
 * 15-minute steps, one-tap choices, closing after midnight, and "Special hours" (Ramadan and holidays) folded away.
 * The same design is used for each barber's hours, breaks and days off.
 */
import { clockNow } from '../core/clock';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { hhmm, repo } from '../data/repo';
import type { DayHours, Range, Staff, Store } from '../data/types';
import { dayKey, dayKeyLabel, timeLabel, WEEKDAYS_SHORT } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Chip, Header, Screen, Segments, Sheet, SwitchRow, T, Toggle } from '../ui/kit';
import { useMyStore } from './owner';
import type { ScreenProps } from './registry';

export type Week = Record<number, DayHours>;
const ORDER = [6, 0, 1, 2, 3, 4, 5]; // Saturday first (Saudi week)
const ITEM_H = 44;

/** "9:00 AM", "12:00 AM (midnight)" for the end of the day, "2:00 AM (next day)" after midnight. */
export function timeText(min: number, L: ReturnType<typeof useL>) {
  if (min === 1440) return `${timeLabel('00:00', L.lang)} ${L.t('midnight')}`;
  const next = min > 1440;
  return `${timeLabel(hhmm(min % 1440), L.lang)}${next ? ` ${L.t('nextDay')}` : ''}`;
}
/** A day row shows "Open 24 hours" in words for 12:00 AM – 12:00 AM. */
export const is24 = (rs: Range[]) => rs.length === 1 && rs[0].from === 0 && rs[0].to >= 1440;
const copyWeek = (w: Week): Week => JSON.parse(JSON.stringify(w ?? {}));

// ---------- time picker: three wheels (hour · minutes · AM/PM) that stop exactly on a value ----------
export function WheelCol({ items, value, onChange, width }: { items: { v: number; label: string }[]; value: number; onChange: (v: number) => void; width: number }) {
  const ref = useRef<ScrollView>(null);
  const idx = Math.max(0, items.findIndex((x) => x.v === value));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setTimeout(() => ref.current?.scrollTo({ y: idx * ITEM_H, animated: false }), 30);
  }, []);
  const settle = (y: number) => {
    const i = Math.max(0, Math.min(items.length - 1, Math.round(y / ITEM_H)));
    ref.current?.scrollTo({ y: i * ITEM_H, animated: true }); // always stops exactly on a value
    if (items[i].v !== value) onChange(items[i].v);
  };
  return (
    <View style={{ width, height: ITEM_H * 5, overflow: 'hidden' }}>
      <ScrollView
        ref={ref}
        snapToInterval={ITEM_H}
        snapToAlignment="start"
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingVertical: ITEM_H * 2 }}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.y)}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => settle(y), 180);
        }}
        scrollEventThrottle={32}
      >
        {items.map((it, i) => (
          <Pressable key={it.v} onPress={() => { onChange(it.v); ref.current?.scrollTo({ y: i * ITEM_H, animated: true }); }} style={{ height: ITEM_H, justifyContent: 'center' }}>
            <T size={it.v === value ? 22 : 18} w={it.v === value ? 'b' : 'r'} color={it.v === value ? C.ink : C.sub} center>{it.label}</T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const HOURS = Array.from({ length: 12 }).map((_, i) => ({ v: i + 1, label: String(i + 1) }));
const MINS = [0, 15, 30, 45].map((m) => ({ v: m, label: String(m).padStart(2, '0') }));
function Wheels({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  const L = useL();
  const m24 = value % 1440;
  const h24 = Math.floor(m24 / 60);
  const pm = h24 >= 12 ? 1 : 0;
  const h12 = ((h24 + 11) % 12) + 1;
  const mm = Math.round((m24 % 60) / 15) * 15 % 60;
  const make = (h: number, mi: number, p: number) => ((h % 12) + (p ? 12 : 0)) * 60 + mi;
  const cols = [
    <WheelCol key="h" width={80} items={HOURS} value={h12} onChange={(h) => onChange(make(h, mm, pm))} />,
    <T key="c" size={22} w="b">:</T>,
    <WheelCol key="m" width={80} items={MINS} value={mm} onChange={(mi) => onChange(make(h12, mi, pm))} />,
    <WheelCol key="p" width={80} items={[{ v: 0, label: L.t('amWord') }, { v: 1, label: L.t('pmWord') }]} value={pm} onChange={(p) => onChange(make(h12, mm, p))} />,
  ];
  return (
    <View style={{ height: ITEM_H * 5, justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: ITEM_H * 2, height: ITEM_H, backgroundColor: C.selBg, borderRadius: 10, borderWidth: 1.5, borderColor: C.primary }} />
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 }}>{cols}</View>
    </View>
  );
}

/** "Done" saves what is shown; "Cancel" changes nothing. */
export function TimeSheet({ open, title, value, onPick, onClose }: { open: boolean; title: string; value: number; onPick: (m: number) => void; onClose: () => void }) {
  const L = useL();
  const [v, setV] = useState(value);
  useEffect(() => setV(value % 1440), [open, value]);
  return (
    <Sheet visible={open} onClose={onClose}>
      <T size={20} w="b" style={{ marginBottom: 6 }}>{title}</T>
      <T size={15} color={C.sub} style={{ marginBottom: 6 }}>{timeLabel(hhmm(v), L.lang)}</T>
      {open ? <Wheels value={v} onChange={setV} /> : null}
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 14 }}>
        <Btn flex v="outline" title={L.t('cancelWord')} onPress={onClose} />
        <Btn flex title={L.t('done')} onPress={() => { onPick(v); onClose(); }} />
      </View>
    </Sheet>
  );
}
(TimeSheet as any).isSheet = true;

// ---------- ranges ----------
type Target = { day: number; i: number; end: 'from' | 'to' } | null;
function addBreak(rs: Range[], from?: number, to?: number): Range[] {
  if (!rs.length) return rs;
  const r = rs.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
  const a = from ?? Math.round((r.from + (r.to - r.from) / 2) / 60) * 60;
  const b = to ?? a + 60;
  if (a <= r.from || b >= r.to) return rs;
  return rs.flatMap((x) => (x === r ? [{ from: r.from, to: a }, { from: b, to: r.to }] : [x])).sort((x, y) => x.from - y.from);
}

/** A new shift after the last one (up to 3 a day, never overlapping). */
function addShift(rs: Range[]): Range[] | null {
  if (rs.length >= 3) return null;
  const last = rs[rs.length - 1];
  const from = last ? last.to + 60 : 9 * 60;
  if (from >= 1440 - 30) return null;
  return [...rs, { from, to: Math.min(1440, from + 180) }];
}

/** One row per day: name, on/off switch, hours ("9:00 AM - 11:00 PM"), add break, copy to other days. */
export function WeekEditor({ value, onChange, base }: { value: Week; onChange: (w: Week) => void; base?: Range[] }) {
  const L = useL();
  const [target, setTarget] = useState<Target>(null);
  const [copyFrom, setCopyFrom] = useState<number | null>(null);
  const [copyTo, setCopyTo] = useState<number[]>([]);
  const w = copyWeek(value);
  const def = base ?? [{ from: 9 * 60, to: 22 * 60 }];
  const day = (d: number): DayHours => w[d] ?? { closed: true, ranges: [] };
  const setDay = (d: number, h: DayHours) => onChange({ ...w, [d]: h });
  const firstOpen = ORDER.map(day).find((h) => !h.closed && h.ranges.length);
  const cur = target ? day(target.day).ranges[target.i] : null;
  const app = useApp();
  const pick = (m: number) => {
    if (!target) return;
    const h = day(target.day);
    const rs = h.ranges.map((r) => ({ ...r }));
    const r = rs[target.i];
    if (target.end === 'from') {
      const len = r.to - r.from;
      r.from = m;
      if (r.to <= m) r.to = m + Math.max(60, len);
    } else r.to = m <= r.from % 1440 && r.from < 1440 ? m + 1440 : m; // 12:00 AM or earlier than the start = midnight / after midnight
    const sorted = rs.sort((a, b) => a.from - b.from);
    if (sorted.some((x, i) => i > 0 && sorted[i - 1].to > x.from)) return app.toast(L.t('shiftsOverlap'));
    setDay(target.day, { ranges: sorted });
  };
  return (
    <View>
      <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
        <Chip title={L.t('sameEveryDay')} onPress={() => firstOpen && onChange(Object.fromEntries(ORDER.map((d) => [d, { ranges: firstOpen.ranges.map((r) => ({ ...r })) }])))} />
        <Chip title={L.t('open24')} onPress={() => onChange(Object.fromEntries(ORDER.map((d) => [d, { ranges: [{ from: 0, to: 1440 }] }])))} />
        <Chip title={L.t('fridayPrayer')} onPress={() => { const f = day(5); if (!f.closed && f.ranges.length < 3) setDay(5, { ranges: addBreak(f.ranges, 11 * 60 + 30, 13 * 60) }); }} />
      </View>
      {ORDER.map((d) => {
        const h = day(d);
        const on = !h.closed && h.ranges.length > 0;
        return (
          <View key={d} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
              <View style={{ width: 78 }}><T size={16} w="b">{L.tr(WEEKDAYS_SHORT[d])}</T></View>
              <Toggle on={on} onChange={(v) => setDay(d, v ? { ranges: (firstOpen?.ranges ?? def).map((r) => ({ ...r })) } : { closed: true, ranges: [] })} />
              <View style={{ flex: 1 }} />
              {on ? (
                <Pressable accessibilityLabel={L.t('copyToOthers')} onPress={() => { setCopyFrom(d); setCopyTo(ORDER.filter((x) => x !== d)); }} hitSlop={8}>
                  <T size={13} w="s" color={C.primary}>{L.t('copyToOthers')}</T>
                </Pressable>
              ) : <T size={14} color={C.sub}>{L.t('closedAllDay')}</T>}
            </View>
            {on ? (
              <View style={{ gap: 8, marginTop: 8 }}>
                {is24(h.ranges) ? (
                  <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}>
                    <TimeBtn text={L.t('open24Words')} onPress={() => setDay(d, { ranges: [{ from: 9 * 60, to: 22 * 60 }] })} />
                  </View>
                ) : h.ranges.map((r, i) => (
                  <View key={i} style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}>
                    <TimeBtn text={timeText(r.from, L)} onPress={() => setTarget({ day: d, i, end: 'from' })} />
                    <T size={15} color={C.sub}>–</T>
                    <TimeBtn text={timeText(r.to, L)} onPress={() => setTarget({ day: d, i, end: 'to' })} />
                    {h.ranges.length > 1 ? (
                      <Pressable accessibilityLabel={L.t('delete')} hitSlop={8} onPress={() => setDay(d, { ranges: h.ranges.filter((_, j) => j !== i) })}>
                        <Icon name="x" size={18} color={C.sub} />
                      </Pressable>
                    ) : null}
                  </View>
                ))}
                {!is24(h.ranges) && h.ranges.length < 3 ? (
                  <Pressable onPress={() => { const n = addShift(h.ranges); if (n) setDay(d, { ranges: n }); else app.toast(L.t('maxShifts')); }} hitSlop={6} style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start' }}>
                    <T size={13} w="s" color={C.primary}>{L.t('addShift')}</T>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      <TimeSheet open={!!target} title={target?.end === 'from' ? L.t('fromLbl') : L.t('toLbl')} value={cur ? (target!.end === 'from' ? cur.from : cur.to) : 540} onPick={pick} onClose={() => setTarget(null)} />
      <Sheet visible={copyFrom !== null} onClose={() => setCopyFrom(null)}>
        <T size={18} w="b">{L.t('copyFrom', { d: copyFrom !== null ? L.tr(WEEKDAYS_SHORT[copyFrom]) : '' })}</T>
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {ORDER.filter((x) => x !== copyFrom).map((x) => <Chip key={x} minW={70} title={L.tr(WEEKDAYS_SHORT[x])} selected={copyTo.includes(x)} onPress={() => setCopyTo(copyTo.includes(x) ? copyTo.filter((y) => y !== x) : [...copyTo, x])} />)}
        </View>
        <Btn style={{ marginTop: 14 }} title={L.t('done')} onPress={() => {
          if (copyFrom === null) return;
          const src = day(copyFrom);
          onChange({ ...w, ...Object.fromEntries(copyTo.map((x) => [x, { ranges: src.ranges.map((r) => ({ ...r })) }])) });
          setCopyFrom(null);
        }} />
      </Sheet>
    </View>
  );
}
(WeekEditor as any).isSheet = false;

function TimeBtn({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, justifyContent: 'center', flexShrink: 1 }}>
      <T size={15} w="s">{text}</T>
    </Pressable>
  );
}

/** Closed days (holidays): pick from the next 90 days; no typing. */
export function DaysPicker({ value, onChange }: { value: string[]; onChange: (d: string[]) => void }) {
  const L = useL();
  const [open, setOpen] = useState(false);
  const days = Array.from({ length: 90 }).map((_, i) => dayKey(clockNow() + i * 86400000));
  const label = (d: string) => `${dayKeyLabel(d, L.lang)} ${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
  return (
    <View>
      <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8 }}>
        {value.filter((d) => d >= dayKey(clockNow())).sort().map((d) => (
          <Pressable key={d} onPress={() => onChange(value.filter((x) => x !== d))} style={{ flexDirection: L.row, alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 40, borderRadius: 20, backgroundColor: C.selBg }}>
            <T size={14} w="s">{label(d)}</T>
            <Icon name="x" size={14} color={C.ink} />
          </Pressable>
        ))}
      </View>
      <Btn small v="outline" style={{ marginTop: 10, alignSelf: L.rtl ? 'flex-end' : 'flex-start' }} title={`+ ${L.t('addClosedDay')}`} onPress={() => setOpen(true)} />
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <T size={18} w="b">{L.t('pickDay')}</T>
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          {days.map((d) => <Chip key={d} minW={88} title={label(d)} selected={value.includes(d)} onPress={() => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d])} />)}
        </View>
        <Btn style={{ marginTop: 14 }} title={L.t('done')} onPress={() => setOpen(false)} />
      </Sheet>
    </View>
  );
}

/** Store opening hours page. */
export function HoursEdit(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const [week, setWeek] = useState<Week>(() => copyWeek(s?.week ?? {}));
  const [ramadan, setRamadan] = useState<Week>(() => copyWeek(s?.ramadan ?? Object.fromEntries(ORDER.map((d) => [d, { ranges: [{ from: 20 * 60, to: 26 * 60 }] }]))));
  const [ramadanOn, setRamadanOn] = useState(!!s?.ramadanOn);
  const [holidays, setHolidays] = useState<string[]>(s?.holidays ?? []);
  const [special, setSpecial] = useState(!!s?.ramadanOn || !!s?.holidays.length);
  if (!s) return null;
  const save = () => {
    repo.updateStore(s.id, { week, ramadan, ramadanOn, holidays });
    app.toast(L.t('savedChanges'));
    app.pop();
  };
  return (
    <Screen header={<Header title={L.t('openingHours')} />} footer={<Btn title={L.t('save')} onPress={save} />}>
      <WeekEditor value={week} onChange={setWeek} />
      <Pressable onPress={() => setSpecial(!special)} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, marginTop: 18, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: C.card, borderRadius: 12 }}>
        <Icon name="clock" color={C.primary} />
        <View style={{ flex: 1 }}>
          <T size={16} w="b">{L.t('specialHours')}</T>
          <T size={13} color={C.sub}>{L.t('specialHoursSub')}</T>
        </View>
        <View style={{ transform: [{ rotate: special ? '180deg' : '0deg' }] }}><Icon name="down" /></View>
      </Pressable>
      {special ? (
        <Card style={{ marginTop: 10 }}>
          <SwitchRow title={L.t('ramadanHours')} on={ramadanOn} onChange={setRamadanOn} />
          {ramadanOn ? <WeekEditor value={ramadan} onChange={setRamadan} base={[{ from: 20 * 60, to: 26 * 60 }]} /> : null}
          <T size={16} w="b" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('holidayList')}</T>
          <DaysPicker value={holidays} onChange={setHolidays} />
        </Card>
      ) : null}
    </Screen>
  );
}

/** A barber's hours, breaks and days off in the same simple design. */
export function StaffHours({ st, store, onChange }: { st: Staff; store: Store; onChange: (p: Partial<Staff>) => void }) {
  const L = useL();
  const [brk, setBrk] = useState<{ i: number; end: 'from' | 'to' } | null>(null);
  const own = !!st.hours;
  const storeWeek = store.week;
  const days: Week = own ? st.hours! : Object.fromEntries(ORDER.map((d) => [d, st.daysOff.includes(d) ? { closed: true, ranges: [] } : storeWeek[d] ?? { closed: true, ranges: [] }]));
  const setDays = (w: Week) => onChange({ hours: w, daysOff: ORDER.filter((d) => w[d]?.closed || !w[d]?.ranges.length) });
  const cur = brk ? st.breaks[brk.i] : null;
  return (
    <View>
      <T size={16} w="b" style={{ marginBottom: 8 }}>{L.t('workHours')}</T>
      <Segments items={[{ id: 'store', title: L.t('sameAsStore') }, { id: 'own', title: L.t('ownHours') }]} value={own ? 'own' : 'store'} onChange={(v) => onChange(v === 'own' ? { hours: copyWeek(days) } : { hours: undefined, daysOff: ORDER.filter((d) => days[d]?.closed) })} />
      {own ? (
        <View style={{ marginTop: 10 }}><WeekEditor value={days} onChange={setDays} /></View>
      ) : (
        <View style={{ marginTop: 6 }}>
          {ORDER.map((d) => {
            const sh = storeWeek[d];
            const storeOpen = sh && !sh.closed && sh.ranges.length > 0;
            const works = storeOpen && !st.daysOff.includes(d);
            return (
              <View key={d} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>
                <View style={{ width: 78 }}><T size={15} w="b">{L.tr(WEEKDAYS_SHORT[d])}</T></View>
                <Toggle on={!!works} onChange={(v) => storeOpen && onChange({ daysOff: v ? st.daysOff.filter((x) => x !== d) : [...st.daysOff, d] })} />
                <View style={{ flex: 1 }}>
                  <T size={13} color={C.sub} align={L.rtl ? 'left' : 'right'}>{storeOpen ? sh!.ranges.map((r) => `${timeText(r.from, L)} – ${timeText(r.to, L)}`).join(', ') : L.t('closedAllDay')}</T>
                </View>
              </View>
            );
          })}
        </View>
      )}
      <T size={16} w="b" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('breaksLbl')}</T>
      {st.breaks.map((b, i) => (
        <View key={i} style={{ flexDirection: L.row, alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <TimeBtn text={timeText(b.from, L)} onPress={() => setBrk({ i, end: 'from' })} />
          <T size={15} color={C.sub}>–</T>
          <TimeBtn text={timeText(b.to, L)} onPress={() => setBrk({ i, end: 'to' })} />
          <Pressable accessibilityLabel={L.t('delete')} hitSlop={8} onPress={() => onChange({ breaks: st.breaks.filter((_, j) => j !== i) })}><Icon name="x" size={18} color={C.sub} /></Pressable>
        </View>
      ))}
      <Btn small v="outline" style={{ alignSelf: L.rtl ? 'flex-end' : 'flex-start' }} title={`+ ${L.t('addBreakBtn')}`} onPress={() => onChange({ breaks: [...st.breaks, { from: 14 * 60, to: 14 * 60 + 30 }] })} />
      <T size={16} w="b" style={{ marginTop: 16, marginBottom: 8 }}>{L.t('holidayList')}</T>
      <DaysPicker value={st.holidays} onChange={(h) => onChange({ holidays: h })} />
      <TimeSheet open={!!brk} title={brk?.end === 'from' ? L.t('fromLbl') : L.t('toLbl')} value={cur ? (brk!.end === 'from' ? cur.from : cur.to) : 840} onClose={() => setBrk(null)} onPick={(m) => {
        if (!brk) return;
        const bs = st.breaks.map((x) => ({ ...x }));
        if (brk.end === 'from') {
          const len = bs[brk.i].to - bs[brk.i].from;
          bs[brk.i] = { from: m, to: Math.max(m + 15, m + len) };
        } else bs[brk.i].to = Math.max(bs[brk.i].from + 15, m);
        onChange({ breaks: bs });
      }} />
    </View>
  );
}
