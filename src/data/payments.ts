/** Admin payment breakdowns: what the customer paid, what the store gets, what the app earns and keeps. Admin only. */
import { round2 } from '../i18n';
import { DAY } from './core';
import type { DB, StoreOrder } from './types';

export type PayStatus = 'paid' | 'refunded_balance' | 'refunded_card' | 'refund_pending' | 'refund_requested';

export type PaymentRow = {
  orderId: string;
  at: number;
  storeId: string;
  buyerId: string;
  kind: StoreOrder['kind'];
  customerPaid: number; // charged to card / Apple Pay
  creditUsed: number; // app balance used
  storeOrder: number; // the store's total
  saleFee: number; // the customer's earlier unpaid 3% sale fee paid in this payment
  saleId?: string;
  storeFee: number; // 10% (0 if refunded)
  storeFeeRate: number;
  storeReceives: number;
  appEarns: number; // 10% fee + sale fee
  cardCost: number; // estimate
  appKeeps: number;
  status: PayStatus;
  refundAmount: number;
};

export function paymentRows(d: DB): PaymentRow[] {
  const pct = d.settings.cardCostPct ?? 1.5;
  return d.orders
    .filter((o) => o.kind !== 'block' && (o.charged > 0 || o.creditUsed > 0))
    .map((o) => {
      const r = o.refundId ? d.refunds.find((x) => x.id === o.refundId) : undefined;
      const refunded = !!r && ['balance', 'card_pending', 'card_done', 'choose'].includes(r.status);
      const status: PayStatus = !r || r.status === 'denied' ? 'paid'
        : r.status === 'balance' ? 'refunded_balance'
          : r.status === 'card_pending' || r.status === 'card_done' ? 'refunded_card'
            : r.status === 'requested' ? 'refund_requested' : 'refund_pending';
      const storeFee = refunded ? 0 : round2((o.total * o.feeRate) / 100);
      const storeReceives = refunded ? 0 : round2(o.total - storeFee);
      const appEarns = round2(storeFee + o.extraFee);
      const cardCost = round2((o.charged * pct) / 100);
      return {
        orderId: o.id, at: o.at, storeId: o.storeId, buyerId: o.buyerId, kind: o.kind, customerPaid: o.charged, creditUsed: o.creditUsed,
        storeOrder: o.total, saleFee: o.extraFee, saleId: o.extraSaleId, storeFee, storeFeeRate: o.feeRate, storeReceives, appEarns, cardCost,
        appKeeps: round2(appEarns - cardCost), status, refundAmount: refunded ? r!.amount : 0,
      };
    })
    .sort((a, b) => b.at - a.at);
}

/** Totals for a period: 10% store fees and 3% sale fees kept separate. */
export function paymentTotals(d: DB, rows: PaymentRow[], since: number) {
  const inRange = rows.filter((r) => r.at >= since);
  const sum = (f: (r: PaymentRow) => number) => round2(inRange.reduce((a, r) => a + f(r), 0));
  const salesInRange = d.sales.filter((s) => s.at >= since);
  return {
    count: inRange.length,
    customerPaid: sum((r) => r.customerPaid),
    storeOrders: sum((r) => r.storeOrder),
    storeFees: sum((r) => r.storeFee),
    storeReceives: sum((r) => r.storeReceives),
    saleFeesEarned: round2(salesInRange.reduce((a, s) => a + s.fee, 0)), // 3% fees from cash sales in the period
    saleFeesCollected: sum((r) => r.saleFee), // earlier 3% fees paid inside store payments
    refunds: sum((r) => r.refundAmount),
    cardCost: sum((r) => r.cardCost),
    appKeeps: sum((r) => r.appKeeps),
  };
}

export const periodStart = (p: 'today' | 'week' | 'month' | 'all') => {
  const now = new Date();
  if (p === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (p === 'week') return Date.now() - 7 * DAY;
  if (p === 'month') return Date.now() - 30 * DAY;
  return 0;
};

/** CSV for export (one line per payment). */
export function paymentsCsv(d: DB, rows: PaymentRow[]) {
  const name = (id: string) => d.users.find((u) => u.id === id)?.name ?? id;
  const store = (id: string) => d.stores.find((s) => s.id === id)?.name.en ?? id;
  const head = ['date', 'order', 'store', 'customer', 'customer_paid', 'balance_used', 'store_order', 'unpaid_sale_fee', 'sale_id', 'store_fee_10', 'store_receives', 'app_earns', 'card_cost_est', 'app_keeps', 'status'];
  const lines = rows.map((r) => [new Date(r.at).toISOString(), r.orderId, store(r.storeId), name(r.buyerId), r.customerPaid, r.creditUsed, r.storeOrder, r.saleFee, r.saleId ?? '', r.storeFee, r.storeReceives, r.appEarns, r.cardCost, r.appKeeps, r.status]
    .map((v) => (typeof v === 'string' && /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : String(v))).join(','));
  return [head.join(','), ...lines].join('\n');
}
