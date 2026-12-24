/**
 * Money for store orders and bookings — everything about payments lives in this one file, so a real payment
 * company and a server can replace the simulated gateway later without changing the screens.
 *
 * Hold first, take later:
 * - checkout HOLDS the amount on the card (nothing is taken yet);
 * - bookings: the money is TAKEN when free cancellation ends (store's cancellation time, 2 hours by default);
 *   booked later than that → taken at once (the customer is told before Pay);
 * - orders: the money is TAKEN when the store accepts;
 * - cancelled, rejected or unanswered before that → the hold is RELEASED by itself (no refund choice);
 * - after the money is taken the normal refund rules apply (app balance or card);
 * - an earlier unpaid sale fee and any app balance used are reserved in the hold and count only when taken.
 * Store earnings and app fees count only after the money is taken.
 */
import { clockNow } from '../core/clock';
import { round2 } from '../i18n';
import { createRefund, DAY, findStore, notify, notifyAdmins, startMs, uid, updateDue } from './core';
import { addSar, cardCost, costKeyOf, fromH, toH } from './fees';
import type { CardType, DB, OrderPay, RefundReason, StoreOrder } from './types';

// ---------- simulated payment company (demo) ----------
/** Replace these three calls with the real payment company's API (through a server) later. */
export const gateway = {
  authorize: (_amount: number) => ({ ok: true, ref: `PAY-${clockNow().toString(36).toUpperCase()}-${Math.floor(Math.random() * 9000 + 1000)}` }),
  capture: (d: DB, _ref: string) => {
    if (d.settings.demoFailCapture) {
      d.settings.demoFailCapture = false;
      return false;
    }
    return true;
  },
  release: (d: DB, _ref: string) => {
    if (d.settings.demoFailRelease) {
      d.settings.demoFailRelease = false;
      return false;
    }
    return true;
  },
};

export const HOLD_MAX_DAYS = 10; // a mada hold lasts 14 days at most; bookings stay within 10 days of payment
export const LOCK_MINUTES = 5;

/** When the money for a booking is taken: when free cancellation ends. */
export function captureTime(d: DB, o: Pick<StoreOrder, 'storeId' | 'booking'>) {
  const s = findStore(d, o.storeId);
  return o.booking ? startMs(o.booking.day, o.booking.time) - (s?.cancelHours ?? 2) * 3600 * 1000 : undefined;
}

/** Hold the money at checkout. Bookings whose free cancellation already ended are taken at once. */
export function holdPayment(d: DB, o: StoreOrder) {
  const auth = gateway.authorize(o.charged);
  const captureAt = captureTime(d, o);
  o.pay = { state: 'held', ref: auth.ref, heldAt: clockNow(), captureAt };
  // Reserve an earlier unpaid sale fee and any app balance used (they count only when the money is taken).
  if (o.extraFee > 0) d.ledger.push({ id: uid('l'), userId: o.buyerId, at: clockNow(), kind: 'payment', amount: -o.extraFee, orderId: o.id, payMethod: o.payMethod, note: o.extraFeeNote, held: true });
  if (o.creditUsed > 0) d.ledger.push({ id: uid('l'), userId: o.buyerId, at: clockNow(), kind: 'credit_used', amount: o.creditUsed, orderId: o.id, held: true });
  updateDue(d, o.buyerId);
  if (captureAt !== undefined && captureAt <= clockNow()) {
    o.pay.takenNow = true;
    capturePayment(d, o);
  }
}

/** Take the held money. If it fails, the customer and the store are told and a new payment is asked for. */
export function capturePayment(d: DB, o: StoreOrder): boolean {
  if (!o.pay || (o.pay.state !== 'held' && o.pay.state !== 'failed')) return false;
  const s = findStore(d, o.storeId);
  if (!gateway.capture(d, o.pay.ref)) {
    Object.assign(o.pay, { state: 'failed', failedAt: clockNow() } as Partial<OrderPay>);
    notify(d, o.buyerId, { en: `We could not take the payment for ${s?.name.en}. Please pay again to keep it.`, ar: `لم نتمكن من أخذ المبلغ لـ ${s?.name.ar}. يرجى الدفع مرة أخرى للاحتفاظ به.` }, { screen: 'orderDetail', params: { orderId: o.id } });
    if (s) notify(d, s.ownerId, { en: 'A customer payment could not be taken. We asked them to pay again.', ar: 'لم نتمكن من أخذ دفعة عميل. طلبنا منه الدفع مرة أخرى.' }, { screen: 'storeOrder', params: { orderId: o.id } });
    return false;
  }
  Object.assign(o.pay, { state: 'paid', capturedAt: clockNow() } as Partial<OrderPay>);
  d.ledger.forEach((l) => {
    if (l.orderId === o.id && l.held) l.held = false;
  });
  updateDue(d, o.buyerId);
  return true;
}

/** Release the hold: nothing was taken. The reserved sale fee goes back to "you owe" and reserved balance comes back. */
export function releasePayment(d: DB, o: StoreOrder): boolean {
  if (!o.pay || (o.pay.state !== 'held' && o.pay.state !== 'failed')) return false;
  o.fee = 0;
  if (!gateway.release(d, o.pay.ref)) {
    o.pay.releasePending = (o.pay.releasePending ?? 0) + 1;
    notifyAdmins(d, { en: `A hold could not be released (${o.pay.ref}). The app will try again.`, ar: `تعذر إلغاء حجز مبلغ (${o.pay.ref}). سيحاول التطبيق مرة أخرى.` }, { screen: 'adminPayments' });
    return false;
  }
  d.ledger = d.ledger.filter((l) => !(l.orderId === o.id && l.held));
  Object.assign(o.pay, { state: 'released', releasedAt: clockNow(), releasePending: undefined } as Partial<OrderPay>);
  updateDue(d, o.buyerId);
  notify(d, o.buyerId, { en: 'Cancelled. We did not take your money. The hold was released, and your bank may take time to show it.', ar: 'تم الإلغاء. لم نأخذ أي مبلغ. أُلغي حجز المبلغ، وقد يستغرق ظهوره في بنكك بعض الوقت.' }, { screen: 'orderDetail', params: { orderId: o.id } });
  return true;
}

/** Customer pays again after a failed capture (simulated: always works). */
export function payAgain(d: DB, o: StoreOrder) {
  if (!o.pay || o.pay.state !== 'failed') return;
  o.pay.ref = gateway.authorize(o.charged).ref;
  Object.assign(o.pay, { state: 'paid', capturedAt: clockNow(), failedAt: undefined } as Partial<OrderPay>);
  d.ledger.forEach((l) => {
    if (l.orderId === o.id && l.held) l.held = false;
  });
  updateDue(d, o.buyerId);
}

/** After the money is taken, the payment company can still reverse it for about 2 hours. */
export const REVERSE_MS = 2 * 3600 * 1000;
export const reversible = (o: StoreOrder) => o.pay?.state === 'paid' && !!o.pay.capturedAt && clockNow() < o.pay.capturedAt + REVERSE_MS;

/** B) Reverse a taken payment in full (an earlier sale fee in it goes back to "you owe"). False if it can't (then a refund is made). */
export function reversePayment(d: DB, o: StoreOrder): boolean {
  if (!reversible(o) || !gateway.release(d, o.pay!.ref)) return false;
  d.ledger = d.ledger.filter((l) => !(l.orderId === o.id && (l.kind === 'payment' || l.kind === 'credit_used')));
  Object.assign(o.pay!, { state: 'released', releasedAt: clockNow(), reversed: true } as Partial<OrderPay>);
  o.fee = 0;
  updateDue(d, o.buyerId);
  notify(d, o.buyerId, { en: `Cancelled. Your SAR ${o.charged} payment was reversed in full.`, ar: `تم الإلغاء. أُعيدت دفعتك ${o.charged} ريال كاملة.` }, { screen: 'orderDetail', params: { orderId: o.id } });
  return true;
}

export type MoneyBack = 'release' | 'reverse' | 'refund' | 'none';
/**
 * The same rule everywhere (cancelled, rejected, unanswered, approved problem report):
 * A) only held → release all of it; B) taken but still reversible → reverse all of it; C) too late → refund the order
 * and its small order fee, and the customer chooses app balance or card (card after 3 days). If B fails, C.
 */
export function returnMoney(d: DB, o: StoreOrder, reason: RefundReason): MoneyBack {
  if (isHeld(o)) {
    releasePayment(d, o);
    return 'release';
  }
  if (reversePayment(d, o)) return 'reverse';
  createRefund(d, o, reason);
  return o.refundId ? 'refund' : 'none';
}

/** What the customer gets back if this is cancelled now (shown before Cancel). */
export function cancelPreview(d: DB, o: StoreOrder, byBuyer: boolean): { kind: MoneyBack; amount: number } {
  if (isHeld(o)) return { kind: 'release', amount: o.charged };
  if (byBuyer && o.booking) {
    const s = findStore(d, o.storeId);
    const until = startMs(o.booking.day, o.booking.time) - (s?.cancelHours ?? 2) * 3600 * 1000;
    if (clockNow() >= until) return { kind: 'none', amount: 0 };
  }
  if (byBuyer && o.kind === 'order' && o.status !== 'new') return { kind: 'none', amount: 0 };
  if (reversible(o)) return { kind: 'reverse', amount: o.charged };
  return { kind: 'refund', amount: addSar(o.total, o.smallFee ?? 0) };
}

/** Each unpaid used-item sale fee on its own: item, sale price, the 3% still owed and the date (oldest first). */
export function unpaidSales(d: DB, userId: string): { saleId: string; itemTitle: { en?: string; ar?: string }; price: number; fee: number; at: number }[] {
  let owed = toH(Math.max(0, d.ledger.filter((l) => l.userId === userId).reduce((a, l) => a + l.amount, 0)));
  const fees = d.ledger.filter((l) => l.userId === userId && (l.kind === 'fee' || l.kind === 'change') && l.saleId).sort((a, b) => b.at - a.at);
  const bySale = new Map<string, number>();
  for (const l of fees) bySale.set(l.saleId!, (bySale.get(l.saleId!) ?? 0) + toH(l.amount));
  const out: { saleId: string; itemTitle: { en?: string; ar?: string }; price: number; fee: number; at: number }[] = [];
  for (const [saleId, feeH] of bySale) {
    if (owed <= 0) break;
    const sale = d.sales.find((x) => x.id === saleId);
    const it = sale && d.items.find((x) => x.id === sale.itemId);
    const part = Math.min(feeH, owed);
    owed -= part;
    out.push({ saleId, itemTitle: it?.title ?? {}, price: sale?.price ?? 0, fee: fromH(part), at: sale?.at ?? 0 });
  }
  return out.reverse();
}

/** Money is taken for these (older orders without payment details count as paid). */
export const isTaken = (o: StoreOrder) => !o.pay || o.pay.state === 'paid' || o.pay.state === 'refunded';
export const isHeld = (o: StoreOrder) => !!o.pay && (o.pay.state === 'held' || o.pay.state === 'failed');

// ---------- Admin payment breakdowns ----------
export type PayStatus = 'held' | 'released' | 'failed' | 'paid' | 'refunded_balance' | 'refunded_card' | 'refund_pending' | 'refund_requested';

export type PaymentRow = {
  orderId: string;
  at: number;
  storeId: string;
  buyerId: string;
  kind: StoreOrder['kind'];
  customerPaid: number; // held or charged to card / Apple Pay
  creditUsed: number; // app balance used
  storeOrder: number; // the store's total
  saleFee: number; // the customer's earlier unpaid 3% sale fee (counts only when taken)
  saleId?: string;
  storeFee: number; // 10% (0 unless the money was taken and not refunded)
  storeFeeRate: number;
  storeReceives: number;
  appEarns: number; // 10% fee + sale fee
  cardCost: number; // estimate
  appKeeps: number;
  status: PayStatus;
  refundAmount: number;
  ref?: string;
  smallFee: number; // small order fee (to the app; 0 if refunded or not taken)
  cardType: CardType;
  loss?: 'card_cost' | 'refunded' | 'released'; // the app lost more than SAR 0.05 on this payment
};

export function paymentRows(d: DB): PaymentRow[] {
  return d.orders
    .filter((o) => o.kind !== 'block' && (o.charged > 0 || o.creditUsed > 0))
    .map((o) => {
      const r = o.refundId ? d.refunds.find((x) => x.id === o.refundId) : undefined;
      const refunded = !!r && ['balance', 'card_pending', 'card_done', 'choose'].includes(r.status);
      const ps = o.pay?.state;
      const status: PayStatus = ps === 'held' ? 'held' : ps === 'released' ? 'released' : ps === 'failed' ? 'failed'
        : !r || r.status === 'denied' ? 'paid'
          : r.status === 'balance' ? 'refunded_balance'
            : r.status === 'card_pending' || r.status === 'card_done' ? 'refunded_card'
              : r.status === 'requested' ? 'refund_requested' : 'refund_pending';
      const taken = isTaken(o);
      const cardType: CardType = o.cardType ?? (o.payMethod === 'mada' ? 'mada' : 'visa');
      const storeFee = refunded || !taken ? 0 : fromH(Math.round((toH(o.total) * o.feeRate) / 100));
      const storeReceives = refunded || !taken ? 0 : fromH(toH(o.total) - toH(storeFee));
      const saleFee = taken ? o.extraFee : 0;
      const smallFee = taken && !refunded ? o.smallFee ?? 0 : 0;
      const appEarns = addSar(storeFee, saleFee, smallFee);
      // Card cost on the full amount paid by card. Taken then refunded → the cost is a loss. Released hold → the release cost.
      const cost = ps === 'released' ? d.settings.releaseCost ?? 0 : taken ? cardCost(d.settings, o.charged, cardType) : 0;
      const appKeeps = fromH(toH(appEarns) - toH(cost));
      const loss = appKeeps < -0.05 ? (ps === 'released' ? 'released' : refunded ? 'refunded' : 'card_cost') : undefined;
      return {
        orderId: o.id, at: o.at, storeId: o.storeId, buyerId: o.buyerId, kind: o.kind, customerPaid: o.charged, creditUsed: o.creditUsed,
        storeOrder: o.total, saleFee, saleId: o.extraSaleId, storeFee, storeFeeRate: o.feeRate, storeReceives, appEarns, cardCost: cost,
        appKeeps, status, refundAmount: refunded ? r!.amount : 0, ref: o.pay?.ref, smallFee, cardType, loss,
      } as PaymentRow;
    })
    .sort((a, b) => b.at - a.at);
}

/** Totals per card type: count, card cost and what the app keeps. */
export function cardTotals(rows: PaymentRow[]) {
  const out: Record<string, { n: number; cost: number; keeps: number }> = {};
  for (const r of rows) {
    const k = costKeyOf(r.cardType);
    const t = (out[k] = out[k] ?? { n: 0, cost: 0, keeps: 0 });
    t.n++;
    t.cost = addSar(t.cost, r.cardCost);
    t.keeps = addSar(t.keeps, r.appKeeps);
  }
  return out;
}

/** Totals for a period: 10% store fees and 3% sale fees kept separate. Held or released money is not earned. */
export function paymentTotals(d: DB, rows: PaymentRow[], since: number) {
  const inRange = rows.filter((r) => r.at >= since);
  const sum = (f: (r: PaymentRow) => number) => round2(inRange.reduce((a, r) => a + f(r), 0));
  const salesInRange = d.sales.filter((s) => s.at >= since);
  const taken = (r: PaymentRow) => !['held', 'released', 'failed'].includes(r.status);
  return {
    count: inRange.length,
    customerPaid: sum((r) => (taken(r) ? r.customerPaid : 0)),
    held: sum((r) => (r.status === 'held' ? r.customerPaid : 0)),
    storeOrders: sum((r) => (taken(r) ? r.storeOrder : 0)),
    storeFees: sum((r) => r.storeFee),
    storeReceives: sum((r) => r.storeReceives),
    saleFeesEarned: round2(salesInRange.reduce((a, s) => a + s.fee, 0)), // 3% fees from cash sales in the period
    saleFeesCollected: sum((r) => r.saleFee), // earlier 3% fees taken inside store payments
    smallFees: sum((r) => r.smallFee), // small order fees (to the app)
    refunds: sum((r) => r.refundAmount),
    cardCost: sum((r) => r.cardCost),
    appKeeps: sum((r) => r.appKeeps),
  };
}

export const periodStart = (p: 'today' | 'week' | 'month' | 'all') => {
  const now = new Date(clockNow());
  if (p === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (p === 'week') return clockNow() - 7 * DAY;
  if (p === 'month') return clockNow() - 30 * DAY;
  return 0;
};

/** CSV for export (one line per payment). */
export function paymentsCsv(d: DB, rows: PaymentRow[]) {
  const name = (id: string) => d.users.find((u) => u.id === id)?.name ?? id;
  const store = (id: string) => d.stores.find((s) => s.id === id)?.name.en ?? id;
  const head = ['date', 'order', 'reference', 'store', 'customer', 'card', 'customer_paid', 'balance_used', 'store_order', 'small_order_fee', 'unpaid_sale_fee', 'sale_id', 'store_fee_10', 'store_receives', 'app_earns', 'card_cost_est', 'app_keeps', 'status'];
  const lines = rows.map((r) => [new Date(r.at).toISOString(), r.orderId, r.ref ?? '', store(r.storeId), name(r.buyerId), r.cardType, r.customerPaid, r.creditUsed, r.storeOrder, r.smallFee, r.saleFee, r.saleId ?? '', r.storeFee, r.storeReceives, r.appEarns, r.cardCost, r.appKeeps, r.status]
    .map((v) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v))).join(','));
  return [head.join(','), ...lines].join('\n');
}
