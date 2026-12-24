/**
 * Store discounts (% or SAR) on one product or many, with start and end dates.
 * A discount shows only after the store adds its Ministry of Commerce discount licence and Admin approves it.
 * It ends by itself. The app's 10% is on the final price the customer pays; the store pays for its own discount.
 * The crossed-out old price is the product's real price when the discount was made. Old orders never change.
 */
import { clockNow } from '../core/clock';
import { dayKey } from '../i18n';
import { fromH, toH } from './fees';
import type { Product } from './types';

export type Sale = { id: string; kind: 'pct' | 'sar'; value: number; start: string; end: string; base: number };

/** The approved discount running today on this product, if any. */
export function activeSale(p: Product, now = clockNow()): Sale | undefined {
  const s = p.sale;
  if (!s) return undefined;
  const today = dayKey(now);
  return s.start <= today && today <= s.end ? s : undefined;
}
/** Price after a discount (whole halalas, never below 0). */
export function applySale(price: number, s?: Pick<Sale, 'kind' | 'value'>): number {
  if (!s || price <= 0) return price;
  const h = toH(price);
  const off = s.kind === 'pct' ? Math.round((h * s.value) / 100) : toH(s.value);
  return fromH(Math.max(0, h - off));
}
/** What the store sees before saving: 50 − 20% = 40, app 10% = 4, store receives 36. */
export function discountExample(price: number, s: Pick<Sale, 'kind' | 'value'>, feePct: number) {
  const final = applySale(price, s);
  const fee = fromH(Math.round((toH(final) * feePct) / 100));
  return { price, final, fee, receive: fromH(toH(final) - toH(fee)), off: fromH(toH(price) - toH(final)) };
}
