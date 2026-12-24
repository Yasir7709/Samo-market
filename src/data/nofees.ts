import type { DB } from './types';

/** Marketplace first: used-item sales have no fee. Clears every old sale fee, "you owe" and reminder (once). */
export function clearSaleFees(d: DB) {
  d.ledger = d.ledger.filter((l) => !(l.kind === 'fee' || l.kind === 'change' || (l.kind === 'payment' && !l.orderId)));
  d.ledger.forEach((l) => {
    if (l.kind === 'payment' && l.orderId) l.amount = 0; // old sale fees paid inside store payments: nothing owed now
  });
  d.ledger = d.ledger.filter((l) => l.amount !== 0);
  d.sales.forEach((s) => Object.assign(s, { fee: 0, feeRate: 0, buyerStatus: s.buyerStatus === 'pending' || s.buyerStatus === 'claimed' ? 'none' : s.buyerStatus }));
  d.dueSince = {};
  d.reminded = {};
  d.settings.sellFee = 0;
  d.orders.forEach((o) => {
    if (o.extraFee && o.pay?.state !== 'paid') o.extraFee = 0;
  });
}
