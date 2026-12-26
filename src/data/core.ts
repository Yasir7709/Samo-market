import { TERMS_VERSION } from '../terms';
/**
 * Shared state and rules for the data layer: saving, time, store hours, staff availability, balance and prices.
 * Screens use repo.ts (which re-exports this and db.ts).
 */
import { clockNow } from '../core/clock';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { dayKey, round2 } from '../i18n';
import { addSar, feeSettings, fromH, smallOrderFee, toH } from './fees';
import { fixOptions } from './menu';
import { clearSaleFees } from './nofees';
import { isServer } from './mode';
import { expiredRequired } from './papers';
import { DEMO_PRODUCTS, demoBookedTimes, demoPapers, makeSeed, PATCH, seedPayments } from './seed';
import type { DayHours, DB, Item, L10n, Lang, Notice, OrderLine, Range, Refund, RefundReason, Staff, Store, StoreOrder, Text } from './types';

export const KEY = 'village-market-db';
export const OLD_KEY = 'samorai-market-db';
export const MIN = 60000;
export const DAY = 24 * 3600 * 1000;

/** The one in-memory copy of the data. */
export const state: { db: DB; loaded: boolean } = { db: makeSeed(), loaded: false };
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export type RepoHooks = { holdPlaced?: (item: Item) => void; holdCleared?: (itemId: string) => void };
export const hooks: RepoHooks = {};

export function emit() {
  listeners.forEach((l) => l());
}
export function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
/** Where the data is saved on the phone: demo data, or (server mode) the copy of what was loaded, per account, for offline use. */
export const storage: { key: string | null } = { key: KEY };
export function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (storage.key) AsyncStorage.setItem(storage.key, JSON.stringify(state.db)).catch(() => {});
  }, 250);
}
export function update(fn: (d: DB) => void) {
  const next: DB = JSON.parse(JSON.stringify(state.db));
  fn(next);
  state.db = next;
  scheduleSave();
  emit();
}

let idn = 0;
/** Server mode: ids are made on the phone as UUIDs, so the same id is used on the server (and a message is never saved twice). */
export const uuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); });
export const uid = (p: string) => (isServer() ? uuid() : `${p}_${Date.now().toString(36)}${(++idn).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`);
export const fee = (amount: number, rate: number) => round2((amount * rate) / 100);
export const isArabic = (s: string) => /[؀-ۿ]/.test(s);
export const textOf = (s: string): Text => (isArabic(s) ? { orig: 'ar', ar: s } : { orig: 'en', en: s });
export const itemName = (x: Item, lang: Lang) => x.title[lang] ?? x.title.en ?? x.title.ar ?? '';
export const findStore = (d: DB, id: string) => d.stores.find((x) => x.id === id);

export function notify(d: DB, userId: string, text: L10n, link?: Notice['link'], kind?: string) {
  if (isServer()) return; // the server writes the real alerts
  d.notices.push({ id: uid('n'), userId, text, at: clockNow(), link, ...(kind ? { kind } : {}) });
  if (d.notices.length > 300) d.notices = d.notices.slice(-300);
}
export function notifyAdmins(d: DB, text: L10n, link: Notice['link'] = { screen: 'adminHome' }) {
  d.users.filter((u) => u.admin).forEach((a) => notify(d, a.id, text, link));
}
export function logAdmin(d: DB, adminId: string, action: string, detail: string) {
  d.adminLog.unshift({ id: uid('al'), at: clockNow(), adminId, action, detail });
}

// ---------- time ----------
export const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
export const hhmm = (min: number) => `${Math.floor(min / 60).toString().padStart(2, '0')}:${(min % 60).toString().padStart(2, '0')}`;
export const dateOf = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const startMs = (day: string, time: string) => dateOf(day).getTime() + toMin(time) * MIN;

/** Hours can pass midnight (e.g. 4:00 PM - 2:00 AM is saved as 16:00-26:00). The part after midnight belongs to the next day. */
export function hoursOn(week: Record<number, DayHours> | undefined, day: string, skipPrev = false): Range[] {
  if (!week) return [];
  const wd = dateOf(day).getDay();
  const today = week[wd];
  const prev = skipPrev ? undefined : week[(wd + 6) % 7];
  const spill = prev && !prev.closed ? prev.ranges.filter((r) => r.to > 1440).map((r) => ({ from: 0, to: r.to - 1440 })) : [];
  const own = today && !today.closed ? today.ranges.map((r) => ({ from: r.from, to: Math.min(r.to, 1440) })) : [];
  return [...spill, ...own].filter((r) => r.to > r.from).sort((a, b) => a.from - b.from);
}
export function storeDay(s: Store, day: string): DayHours {
  if (s.holidays.includes(day)) return { closed: true, ranges: [] };
  const src = s.ramadanOn && s.ramadan ? s.ramadan : s.week;
  const prevKey = dayKey(dateOf(day).getTime() - 12 * 3600 * 1000);
  const ranges = hoursOn(src, day, s.holidays.includes(prevKey));
  return ranges.length ? { ranges } : { closed: true, ranges: [] };
}
/** Customers can order or book unless the store is temporarily closed, suspended or not approved. Closed for the night is fine. */
export function storeAccepting(s: Store) {
  if (s.status !== 'approved') return false;
  if (expiredRequired(s, state.db.settings)) return false; // a required paper expired: new orders pause
  if (s.tempClosed && (!s.tempClosed.until || dayKey(clockNow()) < s.tempClosed.until)) return false;
  return true;
}
export function isOpenNow(s: Store, now = clockNow()) {
  const h = storeDay(s, dayKey(now));
  const m = new Date(now).getHours() * 60 + new Date(now).getMinutes();
  return storeAccepting(s) && !h.closed && h.ranges.some((r) => m >= r.from && m < r.to);
}
export function nextOpening(s: Store, from = clockNow()): number | null {
  for (let i = 0; i < 14; i++) {
    const day = dayKey(from + i * DAY);
    const h = storeDay(s, day);
    if (h.closed) continue;
    for (const r of h.ranges) {
      if (dateOf(day).getTime() + r.to * MIN > from) return Math.max(dateOf(day).getTime() + r.from * MIN, from);
    }
  }
  return null;
}

// ---------- staff availability ----------
export function staffDay(s: Store, st: Staff, day: string): Range[] {
  if (st.removed || st.paused) return [];
  const wd = dateOf(day).getDay();
  if (st.daysOff.includes(wd) || st.holidays.includes(day)) return [];
  const storeH = storeDay(s, day);
  if (storeH.closed) return [];
  const own = st.hours?.[wd];
  let out: Range[] = (own ? hoursOn(st.hours, day) : storeH.ranges).map((r) => ({ ...r }));
  for (const b of st.breaks) out = out.flatMap((r) => (b.to <= r.from || b.from >= r.to ? [r] : [{ from: r.from, to: b.from }, { from: b.to, to: r.to }].filter((x) => x.to > x.from)));
  return out;
}
export const staffCanDo = (st: Staff, serviceId: string) => !st.serviceIds.length || st.serviceIds.includes(serviceId);
/** Taken time for one barber: bookings (full service length), phone bookings, and times reserved by someone on the payment page. */
function busyFor(d: DB, storeId: string, staffId: string, day: string, ignoreId?: string): Range[] {
  const now = clockNow();
  const booked = d.orders
    .filter((o) => o.storeId === storeId && o.booking && o.booking.staffId === staffId && o.booking.day === day && o.id !== ignoreId && o.status !== 'cancelled')
    .map((o) => ({ from: toMin(o.booking!.time), to: toMin(o.booking!.time) + o.booking!.minutes }));
  const locked = (d.locks ?? [])
    .filter((l) => l.storeId === storeId && l.staffId === staffId && l.day === day && l.id !== ignoreId && l.until > now)
    .map((l) => ({ from: toMin(l.time), to: toMin(l.time) + l.minutes }));
  return [...booked, ...locked];
}
/** Is this barber free for the whole service? (own hours, breaks, days off, store hours, bookings and blocks). Two bookings never overlap. */
export function staffFree(d: DB, s: Store, st: Staff, day: string, startMin: number, minutes: number, ignoreId?: string) {
  const end = startMin + minutes;
  if (!staffDay(s, st, day).some((r) => startMin >= r.from && end <= r.to)) return false;
  return !busyFor(d, s.id, st.id, day, ignoreId).some((b) => startMin < b.to && b.from < end);
}
export function freeTimes(storeId: string, serviceId: string, day: string, staffId: string | 'any', step = 15): { time: string; staff: string[] }[] {
  const d = state.db;
  const s = findStore(d, storeId);
  const p = s?.products.find((x) => x.id === serviceId);
  if (!s || !p) return [];
  const minutes = p.minutes ?? 30;
  const team = s.staff.filter((st) => !st.removed && !st.paused && staffCanDo(st, serviceId) && (staffId === 'any' || st.id === staffId));
  const now = new Date(clockNow());
  const nowMin = day === dayKey(clockNow()) ? now.getHours() * 60 + now.getMinutes() + 10 : -1;
  const out: { time: string; staff: string[] }[] = [];
  for (let m = 0; m + minutes <= 24 * 60; m += step) {
    if (m <= nowMin) continue;
    const free = team.filter((st) => staffFree(d, s, st, day, m, minutes)).map((st) => st.id);
    if (free.length) out.push({ time: hhmm(m), staff: free });
  }
  return out;
}
/** Every start time in working hours for the booking page: free ones can be picked; booked or blocked ones stay visible but greyed. Past times are left out. */
export type Slot = { time: string; min: number; free: boolean; staff: string[] };
export function allTimes(storeId: string, serviceId: string, day: string, staffId: string | 'any'): Slot[] {
  const d = state.db;
  const s = findStore(d, storeId);
  const p = s?.products.find((x) => x.id === serviceId);
  if (!s || !p) return [];
  const minutes = p.minutes ?? 30;
  const step = minutes >= 30 ? 30 : 15;
  const team = s.staff.filter((st) => !st.removed && !st.paused && staffCanDo(st, serviceId) && (staffId === 'any' || st.id === staffId));
  const now = new Date(clockNow());
  const nowMin = day === dayKey(clockNow()) ? now.getHours() * 60 + now.getMinutes() + 10 : day < dayKey(clockNow()) ? 99999 : -1;
  const map = new Map<number, Slot>();
  for (const st of team) {
    for (const r of staffDay(s, st, day)) {
      for (let m = r.from; m + minutes <= r.to; m += step) {
        if (m <= nowMin) continue;
        const cur = map.get(m) ?? { time: hhmm(m), min: m, free: false, staff: [] };
        if (staffFree(d, s, st, day, m, minutes)) {
          cur.free = true;
          cur.staff.push(st.id);
        }
        map.set(m, cur);
      }
    }
  }
  return [...map.values()].sort((a, b) => a.min - b.min);
}
/** Day status for the day picker: off (nobody works), full (every time taken) or open. */
export function dayStatus(storeId: string, serviceId: string, day: string, staffId: string | 'any'): 'open' | 'full' | 'off' {
  const all = allTimes(storeId, serviceId, day, staffId);
  if (!all.length) {
    const s = findStore(state.db, storeId);
    const team = (s?.staff ?? []).filter((st) => !st.removed && !st.paused && (staffId === 'any' || st.id === staffId));
    return s && team.some((st) => staffDay(s, st, day).length) && day === dayKey(clockNow()) ? 'full' : 'off';
  }
  return all.some((x) => x.free) ? 'open' : 'full';
}
/** The first free time from today on (up to 14 days). */
export function nextFree(storeId: string, serviceId: string, staffId: string | 'any', days = 14): { day: string; time: string; staff: string[] } | null {
  for (let i = 0; i < days; i++) {
    const day = dayKey(clockNow() + i * DAY);
    const hit = allTimes(storeId, serviceId, day, staffId).find((x) => x.free);
    if (hit) return { day, time: hit.time, staff: hit.staff };
  }
  return null;
}
/** Staff name in the app language (English and Arabic fields). */
export const staffName = (st: Pick<Staff, 'name' | 'nameAr'> | undefined, lang: Lang) => (!st ? '' : lang === 'ar' ? st.nameAr?.trim() || st.name : st.name?.trim() || st.nameAr || '');
export const staffWorksOn = (s: Store, st: Staff, day: string) => staffDay(s, st, day).length > 0;

// ---------- one balance per user ----------
export function balanceOf(d: DB, userId: string) {
  return round2(d.ledger.filter((l) => l.userId === userId).reduce((a, l) => a + l.amount, 0));
}
export function updateDue(d: DB, userId: string) {
  if (balanceOf(d, userId) >= d.settings.payAt) {
    if (!d.dueSince[userId]) {
      d.dueSince[userId] = clockNow();
      d.reminded[userId] = [];
    }
  } else {
    delete d.dueSince[userId];
    delete d.reminded[userId];
  }
}
export function dueInfo(d: DB, userId: string) {
  const balance = balanceOf(d, userId);
  const since = d.dueSince[userId];
  const mustPay = balance >= d.settings.payAt;
  void mustPay;
  return { balance, mustPay: false, days: since ? Math.floor((clockNow() - since) / DAY) : 0, blocked: false }; // used items have no fees: nothing is owed and posting is never blocked
}
export function unpaidFeeNote(d: DB, userId: string): L10n {
  const last = d.ledger.filter((l) => l.userId === userId && l.kind === 'fee' && l.saleId).sort((a, b) => b.at - a.at)[0];
  const s = last && d.sales.find((x) => x.id === last.saleId);
  const it = s && d.items.find((x) => x.id === s.itemId);
  if (!it) return { en: 'Unpaid app fee', ar: 'رسوم تطبيق غير مدفوعة' };
  return { en: `Unpaid fee: ${itemName(it, 'en').toLowerCase()} sale`, ar: `رسوم غير مدفوعة: بيع ${itemName(it, 'ar')}` };
}

/** The newest used-item sale whose fee this user still had on their balance (for the Admin payment breakdown). */
export function lastFeeSaleId(d: DB, userId: string): string | undefined {
  return d.ledger.filter((l) => l.userId === userId && l.kind === 'fee' && l.saleId).sort((a, b) => b.at - a.at)[0]?.saleId;
}

// ---------- prices ----------
export type Quote = {
  subtotal: number; discount: number; deliveryFee: number; total: number; extraFee: number; extraFeeNote?: L10n;
  creditAvailable: number; creditUsed: number; charged: number; offerTitle?: L10n;
  smallFee: number; // small order fee (orders under SAR 20), to the app
  minOrder: number; // minimum for this order (SAR 5; a store's own minimum applies to delivery)
  belowMin: number; // how much more to add before continuing (0 = fine)
};
/** What the customer pays: the store's total + any unpaid fee − app balance used (if wanted). The store sees only `total`. */
export function quote(userId: string, storeId: string, lines: OrderLine[], delivery: 'pickup' | 'delivery', useCredit: boolean): Quote {
  const d = state.db;
  const s = findStore(d, storeId)!;
  const subtotal = fromH(lines.reduce((a, l) => a + l.qty * toH(l.price), 0));
  const offer = undefined as undefined | { percent: number; title: L10n }; // discounts are in the item prices now (licensed, approved)
  const discount = offer ? round2((subtotal * offer.percent) / 100) : 0;
  const deliveryFee = delivery === 'delivery' ? s.deliveryFee : 0;
  const total = round2(subtotal - discount + deliveryFee);
  const bal = balanceOf(d, userId);
  const extraFee = bal > 0 ? bal : 0;
  const creditAvailable = bal < 0 ? -bal : 0;
  // Small order fee on the store's total after discounts (never on an old unpaid sale fee). Same for every payment method.
  const smallFee = smallOrderFee(d.settings, total);
  const fs0 = feeSettings(d.settings);
  const minOrder = delivery === 'delivery' ? Math.max(fs0.min, s.minOrder || 0) : fs0.min;
  const belowMin = total > 0 && total < minOrder ? fromH(toH(minOrder) - toH(total)) : 0;
  const creditUsed = useCredit ? fromH(Math.min(toH(creditAvailable), toH(total) + toH(smallFee) + toH(extraFee))) : 0;
  const charged = fromH(toH(total) + toH(smallFee) + toH(extraFee) - toH(creditUsed));
  return { subtotal, discount, deliveryFee, total, extraFee, extraFeeNote: extraFee ? unpaidFeeNote(d, userId) : undefined, creditAvailable, creditUsed, charged, offerTitle: offer?.title, smallFee, minOrder, belowMin };
}
export function freeCancelUntil(o: StoreOrder, s: Store): number | null {
  return o.booking ? startMs(o.booking.day, o.booking.time) - s.cancelHours * 3600 * 1000 : null;
}
export function settlePayment(d: DB, o: StoreOrder) {
  if (o.extraFee > 0) d.ledger.push({ id: uid('l'), userId: o.buyerId, at: clockNow(), kind: 'payment', amount: -o.extraFee, orderId: o.id, payMethod: o.payMethod, note: o.extraFeeNote });
  if (o.creditUsed > 0) d.ledger.push({ id: uid('l'), userId: o.buyerId, at: clockNow(), kind: 'credit_used', amount: o.creditUsed, orderId: o.id });
  updateDue(d, o.buyerId);
}
/** Full refund of the store part only (never an earlier unpaid fee). The customer chooses where it goes; the store's 10% becomes 0. */
export function createRefund(d: DB, o: StoreOrder, reason: RefundReason) {
  if (o.refundId || o.total <= 0) return;
  // A full refund returns the small order fee too (never an earlier unpaid sale fee).
  const r: Refund = { id: uid('rf'), orderId: o.id, userId: o.buyerId, storeId: o.storeId, amount: addSar(o.total, o.smallFee ?? 0), reason, status: 'choose', createdAt: clockNow() };
  d.refunds.unshift(r);
  o.refundId = r.id;
  o.fee = 0;
  if (o.pay) o.pay.state = 'refunded';
  notify(d, o.buyerId, { en: `Refund of SAR ${r.amount}: choose app balance (instant) or your card.`, ar: `استرداد ${r.amount} ريال: اختر رصيد التطبيق (فوري) أو بطاقتك.` }, { screen: 'refund', params: { refundId: r.id } });
}
export function releaseExpiredHolds() {
  const now = clockNow();
  const expired = state.db.items.filter((x) => x.status === 'hold' && x.hold && x.hold.until <= now);
  if (!expired.length) return;
  update((d) => {
    d.items.forEach((x) => {
      if (x.status === 'hold' && x.hold && x.hold.until <= now) {
        notify(d, x.hold.buyerId, { en: `Your hold on ${itemName(x, 'en')} ended.`, ar: `انتهى حجزك على ${itemName(x, 'ar')}.` }, { screen: 'item', params: { itemId: x.id } });
        notify(d, x.sellerId, { en: `The hold on ${itemName(x, 'en')} ended. It is back on sale.`, ar: `انتهى الحجز على ${itemName(x, 'ar')}. عاد للبيع.` }, { screen: 'myPost', params: { itemId: x.id } });
        x.status = 'active';
        x.hold = undefined;
        x.lastHoldEndedAt = now;
      }
    });
  });
  expired.forEach((x) => hooks.holdCleared?.(x.id));
}

// ---------- saved data from older versions ----------
const AR_NAMES: Record<string, string> = { Ahmed: 'أحمد', Khalid: 'خالد', Saeed: 'سعيد', Yousef: 'يوسف' };
/** Brings saved data up to date without losing stores, products, bookings or balances. Runs once per patch; never throws. */
export function normalize(d: DB): DB {
  try {
    d.stores.forEach((s) => {
      s.products = s.products.map(fixOptions);
      s.staff.forEach((st) => {
        if (!st.nameAr && AR_NAMES[st.name]) st.nameAr = AR_NAMES[st.name];
      });
    });
    if ((d.patch ?? 0) < PATCH) {
      const firstTime = (d.patch ?? 0) < 6;
      const b1 = firstTime ? d.stores.find((s) => s.id === 'st_bakery1') : undefined;
      if (b1) DEMO_PRODUCTS().forEach((p) => {
        if (!b1.products.some((x) => x.id === p.id)) b1.products.push({ ...p, order: b1.products.length });
      });
      const br = d.stores.find((s) => s.id === 'st_barber1');
      const cut = br?.products.find((p) => p.id === 'p_br_cut');
      if (br && cut && firstTime) {
        demoBookedTimes(clockNow()).forEach((b, i) => {
          const st = br.staff.find((x) => x.id === b.staffId);
          if (!st || !staffFree(d, br, st, b.day, toMin(b.time), 30)) return;
          const now = clockNow();
          d.orders.push({
            id: uid('o'), storeId: br.id, buyerId: ['u_noura', 'u_faisal', 'u_omar', 'u_user3'][i], kind: 'booking', lines: [{ productId: cut.id, name: cut.name, qty: 1, price: cut.price }],
            delivery: 'pickup', deliveryFee: 0, subtotal: cut.price, discount: 0, total: cut.price, feeRate: d.settings.storeFee, fee: fee(cut.price, d.settings.storeFee), extraFee: 0,
            creditUsed: 0, charged: cut.price, status: 'accepted', payMethod: 'apple', booking: { day: b.day, time: b.time, minutes: 30, staffId: b.staffId }, at: now - (i + 1) * 3600000, updatedAt: now,
          });
        });
      }
      // Payment details for older saved orders (money already taken in the old version; new bookings are confirmed).
      seedPayments(d.orders, d.ledger, clockNow(), d.settings.answerMinutes, true);
      d.settings.bookDaysAhead = d.settings.bookDaysAhead ?? 10;
      demoDiscount(d);
      demoPapers(d.stores, clockNow());
      clearSaleFees(d);
      // Phone numbers are private (only the owner and Admin see them) and kept in one international format.
      const DEMO_PHONES: Record<string, string> = { u_user1: '+966500000001', u_user2: '+966500000002', u_user3: '+966500000003', u_new: '+966500000006', u_admin: '+966500000007', u_noura: '+966551112201', u_faisal: '+966551112202', u_huda: '+966551112203', u_omar: '+966551112204' };
      d.users.forEach((u) => {
        if (!u.storeId && !u.phone && DEMO_PHONES[u.id]) u.phone = DEMO_PHONES[u.id];
        if (u.demo && !u.termsVersion) u.termsVersion = TERMS_VERSION;
        if (!u.email && u.demo) u.email = `${u.id.replace(/^u_/, '')}@example.com`;
      });
      d.items.forEach((it) => { delete (it as any).whatsapp; });
      (d.storeInterest ?? []).forEach((x) => { delete (x as any).phone; });
      d.patch = PATCH;
    }
  } catch {
    // keep what we have
  }
  return d;
}

/** Demo: Bakery 1's old "10% off cakes" becomes a licensed, approved discount: Cherry cake SAR 85 → 20% → SAR 68. */
export function demoDiscount(d: DB) {
  const st = d.stores.find((x) => x.id === 'st_bakery1');
  const p = st?.products.find((x) => x.id === 'p_b1_cherry');
  if (!st || !p || st.discounts?.some((x) => x.id === 'dc_demo')) return;
  st.offers.forEach((o) => (o.active = false));
  const start = dayKey(clockNow() - DAY);
  const end = dayKey(clockNow() + 9 * DAY);
  st.discounts = [{ id: 'dc_demo', kind: 'pct', value: 20, productIds: [p.id], start, end, licence: { number: 'DL-2026-104582', photo: 'art:cake', from: start, to: end }, status: 'approved', createdAt: clockNow() - DAY, decidedBy: 'u_admin', decidedAt: clockNow() - DAY + 3600000 }, ...(st.discounts ?? [])];
  p.sale = { id: 'dc_demo', kind: 'pct', value: 20, start, end, base: p.price };
}

