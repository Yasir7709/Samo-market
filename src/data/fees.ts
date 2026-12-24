/**
 * Small order fee and card costs. All money maths here is done in whole halalas (1 SAR = 100 halalas),
 * so there are no rounding mistakes; results are returned in SAR with at most 2 decimals.
 */
import type { CardType, Settings } from './types';

/** SAR → whole halalas. */
export const toH = (sar: number) => Math.round(sar * 100);
/** Whole halalas → SAR. */
export const fromH = (h: number) => Math.round(h) / 100;
/** Adds SAR amounts exactly (through halalas). */
export const addSar = (...xs: number[]) => fromH(xs.reduce((a, x) => a + toH(x), 0));

export const FEE_DEFAULTS = { smallFeeOn: true, smallFeePct: 6, smallFeeFreeFrom: 20, minOrderAll: 5 };
export const feeSettings = (s: Settings) => ({
  on: s.smallFeeOn ?? FEE_DEFAULTS.smallFeeOn,
  pct: s.smallFeePct ?? FEE_DEFAULTS.smallFeePct,
  freeFrom: s.smallFeeFreeFrom ?? FEE_DEFAULTS.smallFeeFreeFrom,
  min: s.minOrderAll ?? FEE_DEFAULTS.minOrderAll,
});

/**
 * Small order fee = 6% × (SAR 20 − order total), rounded UP to the next SAR 0.05. Free from SAR 20.
 * SAR 5 → 0.90 · SAR 8 → 0.75 · SAR 10 → 0.60 · SAR 15 → 0.30 · SAR 20 → 0.
 * `total` is the store's total after discounts (never an old unpaid sale fee). The fee goes fully to the app.
 */
export function smallOrderFee(s: Settings, total: number): number {
  const f = feeSettings(s);
  const gap = toH(f.freeFrom) - toH(total);
  if (!f.on || gap <= 0 || total <= 0) return 0;
  const raw = Math.round((f.pct * gap) / 100 * 1000) / 1000; // halalas, 3 decimals to avoid 71.99999
  return fromH(Math.ceil(raw / 5) * 5);
}

// ---------- card costs (Admin only; customers and stores never see them) ----------
export type CostKey = 'mada' | 'saudi' | 'foreign';
export const costKeyOf = (c?: CardType): CostKey => (c === 'mada' ? 'mada' : c === 'foreign' ? 'foreign' : 'saudi');
export const CARD_DEFAULTS: Record<CostKey, { pct: number; fixed: number }> = {
  mada: { pct: 1, fixed: 1 },
  saudi: { pct: 2.5, fixed: 1 },
  foreign: { pct: 3.75, fixed: 1 },
};
export const cardCosts = (s: Settings) => ({ ...CARD_DEFAULTS, ...(s.cardCosts ?? {}) });
/** Estimated card cost on the full amount paid by card (including all fees), plus VAT (15%). Apple Pay uses the card inside it. */
export function cardCost(s: Settings, amount: number, card?: CardType): number {
  if (amount <= 0) return 0;
  const c = cardCosts(s)[costKeyOf(card)];
  const vat = s.cardVatPct ?? 15;
  const h = (toH(amount) * c.pct) / 100 + toH(c.fixed);
  return fromH(Math.round(h * (1 + vat / 100)));
}
