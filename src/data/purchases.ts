/**
 * The buyer's window after "Sold" and My purchases (demo data here; the server versions are set in server/actions.ts).
 * The price shown is the one the seller entered. "Wrong price?" keeps the buyer's price apart: it never changes the
 * seller's price or total by itself (the seller answers Update or Keep mine). "I didn't buy this" takes the buyer off the
 * sale (it stays for the seller as "Someone else") and removes the ratings of that sale.
 */
import { useSyncExternalStore } from 'react';
import { clockNow } from '../core/clock';
import { itemName, notify, notifyAdmins, state, update } from './core';
import { blockedWith } from './privacy';
import type { DB, Purchase } from './types';

/** My purchases (server: from my_purchases(); demo: from the sales). */
export function purchasesOf(d: DB, me: string | null | undefined): Purchase[] {
  if (!me) return [];
  if (d.purchases) return d.purchases;
  return d.sales.filter((s) => s.buyerId === me).map((s) => {
    const it = d.items.find((x) => x.id === s.itemId);
    const seller = d.users.find((u) => u.id === s.sellerId);
    return {
      saleId: s.id, itemId: s.itemId, title: it ? itemName(it, 'en') : '', photo: it?.thumbs?.[0] ?? it?.photos[0], price: s.price, sellerId: s.sellerId,
      sellerName: seller?.name ?? '', at: s.at, prompt: !!s.buyerPrompt && !s.buyerSeenAt && !blockedWith(d, me, s.sellerId),
      claimedPrice: s.claim?.price, claimAnswer: s.claim?.answer, iRated: d.reviews.some((r) => r.ref === s.id && r.byUserId === me),
    };
  });
}

type Res = 'ok' | 'already' | 'not_allowed' | 'offline' | 'other' | 'pending';
export const purchaseApi = {
  /** The window was shown (it opens only once per sale). */
  seen(saleId: string) {
    update((d) => { const s = d.sales.find((x) => x.id === saleId); if (s && !s.buyerSeenAt) s.buyerSeenAt = clockNow(); });
  },
  /** "Wrong price?" (once per sale). The seller is asked; nothing changes for the seller until they answer. */
  async claim(saleId: string, me: string, price: number): Promise<Res> {
    const s = state.db.sales.find((x) => x.id === saleId);
    if (!s || s.buyerId !== me || !(price >= 0) || price > 1000000) return 'not_allowed';
    if (s.claim) return 'already';
    update((d) => {
      const x = d.sales.find((y) => y.id === saleId)!;
      x.claim = { price };
      const it = d.items.find((y) => y.id === x.itemId);
      const nm = d.users.find((u) => u.id === me)?.name ?? '';
      notify(d, x.sellerId, { en: `${nm} says the price was SAR ${price}. Update it?`, ar: `يقول ${nm} إن السعر كان ${price} ريال. هل تريد تحديثه؟` }, { screen: 'saleClaim', params: { saleId } });
      void it;
    });
    return 'ok';
  },
  /** The seller answers the buyer's price: Update (the price and total change) or Keep mine. */
  async answer(saleId: string, me: string, updatePrice: boolean): Promise<Res> {
    const s = state.db.sales.find((x) => x.id === saleId);
    if (!s || s.sellerId !== me || !s.claim) return 'not_allowed';
    if (s.claim.answer) return 'already';
    update((d) => {
      const x = d.sales.find((y) => y.id === saleId)!;
      if (updatePrice) { x.history.push({ at: clockNow(), by: 'buyer', from: x.price, to: x.claim!.price, feeFrom: 0, feeTo: 0 }); x.price = x.claim!.price; }
      x.claim = { ...x.claim!, answer: updatePrice ? 'updated' : 'kept' };
    });
    return 'ok';
  },
  /** "I didn't buy this": off the sale, ratings of this sale removed (both totals follow), seller and Admin told. */
  async deny(saleId: string, me: string): Promise<Res> {
    const s = state.db.sales.find((x) => x.id === saleId);
    if (!s || s.buyerId !== me) return 'not_allowed';
    // The seller already rated the buyer: the ratings stay until Admin decides (a bad rating can't be erased alone).
    if (state.db.reviews.some((r) => r.ref === saleId && r.byUserId === s.sellerId)) {
      update((d) => {
        notifyAdmins(d, { en: 'A buyer says they did not buy an item. The seller already rated: please decide.', ar: 'مشترٍ يقول إنه لم يشترِ غرضًا وقد قيّمه البائع. يرجى اتخاذ قرار.' }, { screen: 'adminDeny', params: { saleId } });
      });
      return 'pending';
    }
    update((d) => {
      const x = d.sales.find((y) => y.id === saleId)!;
      d.reviews = d.reviews.filter((r) => r.ref !== saleId);
      Object.assign(x, { buyerId: null, deniedBuyerId: me, buyerPrompt: false, claim: undefined });
      const it = d.items.find((y) => y.id === x.itemId);
      const nm = d.users.find((u) => u.id === me)?.name ?? '';
      notify(d, x.sellerId, { en: `${nm} says they did not buy ${it ? itemName(it, 'en') : ''}. Your sale stays, as "Someone else".`, ar: `يقول ${nm} إنه لم يشترِ ${it ? itemName(it, 'ar') : ''}. يبقى بيعك باسم "شخص آخر".` }, { screen: 'myPosts' });
      notifyAdmins(d, { en: 'A buyer says they did not buy an item.', ar: 'مشترٍ يقول إنه لم يشترِ غرضًا.' }, { screen: 'adminUser', params: { userId: x.sellerId } });
    });
    return 'ok';
  },
  /** Load my purchases again (server). */
  refresh: async () => {},
};

// ---------------------------------------------------------------- which sale's window is open (one at a time)
let openSale: string | null = null;
const subs = new Set<() => void>();
export const saleWindow = {
  open(saleId: string) { openSale = saleId; subs.forEach((f) => f()); },
  close() { openSale = null; subs.forEach((f) => f()); },
  get: () => openSale,
};
export function useSaleWindow(): string | null {
  return useSyncExternalStore((l) => { subs.add(l); return () => { subs.delete(l); }; }, () => openSale, () => openSale);
}
