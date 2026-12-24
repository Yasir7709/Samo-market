/** The one data layer the screens use: actions (repo) plus numbers that must match everywhere. */
import { clockNow } from '../core/clock';
import { useSyncExternalStore } from 'react';
import { round2 } from '../i18n';
import { balanceOf, DAY, dueInfo, state, subscribe, toMin } from './core';
import { peopleRepo } from './people';
import { shopRepo } from './shops';
import type { DB, L10n, StoreOrder } from './types';

export const repo = { ...peopleRepo, ...shopRepo, subscribe };

export function useDB(): DB {
  return useSyncExternalStore(subscribe, () => state.db, () => state.db);
}

/** Sales that count: completed or no-show, not refunded, not phone bookings. */
export function counted(o: StoreOrder, d: DB = state.db) {
  if (o.kind === 'block' || !(o.status === 'completed' || o.status === 'noshow')) return false;
  if (o.pay && o.pay.state !== 'paid' && o.pay.state !== 'refunded') return false; // only money that was taken counts
  if (!o.refundId) return true;
  const r = d.refunds.find((x) => x.id === o.refundId);
  return !r || r.status === 'requested' || r.status === 'denied';
}
export function storeStats(d: DB, storeId: string, days: number) {
  const since = clockNow() - days * DAY;
  const done = d.orders.filter((o) => o.storeId === storeId && counted(o, d) && o.updatedAt >= since);
  const sales = round2(done.reduce((a, o) => a + o.total, 0));
  const fees = round2(done.reduce((a, o) => a + o.fee, 0));
  const refunds = d.refunds.filter((r) => r.storeId === storeId && r.createdAt >= since && ['balance', 'card_pending', 'card_done', 'choose'].includes(r.status));
  const best: Record<string, { name: L10n; qty: number }> = {};
  const hours: Record<number, number> = {};
  done.forEach((o) => {
    o.lines.forEach((l) => {
      best[l.productId] = best[l.productId] ?? { name: l.name, qty: 0 };
      best[l.productId].qty += l.qty;
    });
    const h = o.booking ? Math.floor(toMin(o.booking.time) / 60) : new Date(o.at).getHours();
    hours[h] = (hours[h] ?? 0) + 1;
  });
  return {
    sales, fees, receive: round2(sales - fees), count: done.length, orders: done,
    refunds: refunds.length, refundAmount: round2(refunds.reduce((a, r) => a + r.amount, 0)),
    best: Object.values(best).sort((a, b) => b.qty - a.qty).slice(0, 5),
    busiest: Object.entries(hours).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([h, n]) => ({ hour: Number(h), n })),
    phoneBookings: d.orders.filter((o) => o.storeId === storeId && o.kind === 'block' && o.at >= since).length,
  };
}
export const storeWeek = (d: DB, storeId: string) => storeStats(d, storeId, 7);
export function feeTotals(d: DB) {
  const done = d.orders.filter((o) => counted(o, d));
  const itemFees = round2(d.sales.reduce((a, s) => a + s.fee, 0));
  const paid = round2(-d.ledger.filter((l) => l.kind === 'payment' && !l.held).reduce((a, l) => a + l.amount, 0));
  const people = [...new Set(d.ledger.map((l) => l.userId))];
  const balances = people.map((u) => balanceOf(d, u));
  const storeFees = round2(done.reduce((a, o) => a + o.fee, 0));
  return {
    itemSales: round2(d.sales.reduce((a, s) => a + s.price, 0)), itemCount: d.sales.length, itemFees, paid,
    owed: round2(balances.filter((b) => b > 0).reduce((a, b) => a + b, 0)), credit: round2(-balances.filter((b) => b < 0).reduce((a, b) => a + b, 0)),
    blocked: people.filter((u) => dueInfo(d, u).blocked),
    storeSales: round2(done.reduce((a, o) => a + o.total, 0)), storeCount: done.length, storeFees, total: round2(itemFees + storeFees),
  };
}
export function sellerTotals(d: DB, sellerId: string) {
  const mine = d.sales.filter((s) => s.sellerId === sellerId);
  return { sold: round2(mine.reduce((a, s) => a + s.price, 0)), fees: round2(mine.reduce((a, s) => a + s.fee, 0)), balance: balanceOf(d, sellerId), count: mine.length };
}
export function rating(d: DB, target: 'store' | 'user', id: string) {
  const u = target === 'user' ? d.users.find((x) => x.id === id) : undefined;
  if (u && u.ratingN !== undefined) return { n: u.ratingN, avg: u.ratingAvg ?? 0 }; // server mode
  const rs = d.reviews.filter((r) => r.target === target && r.targetId === id);
  return { n: rs.length, avg: rs.length ? Math.round((rs.reduce((a, r) => a + r.stars, 0) / rs.length) * 10) / 10 : 0 };
}
export const itemsSold = (d: DB, userId: string) => d.users.find((u) => u.id === userId)?.soldCount ?? d.sales.filter((s) => s.sellerId === userId).length;
/** Admin watch lists: quick removals right after a hold, phone bookings, refunds. */
export function adminLists(d: DB) {
  const quickRemovers: Record<string, number> = {};
  d.items.forEach((x) => {
    if (x.status === 'removed' && x.removedAt && x.lastHoldEndedAt && x.removedAt - x.lastHoldEndedAt < 3600 * 1000) quickRemovers[x.sellerId] = (quickRemovers[x.sellerId] ?? 0) + 1;
  });
  const phone: Record<string, number> = {};
  d.orders.forEach((o) => {
    if (o.kind === 'block') phone[o.storeId] = (phone[o.storeId] ?? 0) + 1;
  });
  const refundsBy: Record<string, number> = {};
  d.refunds.forEach((r) => {
    refundsBy[r.userId] = (refundsBy[r.userId] ?? 0) + 1;
    refundsBy[r.storeId] = (refundsBy[r.storeId] ?? 0) + 1;
  });
  return { quickRemovers, phone, refundsBy };
}
