/**
 * Product options (sizes, choices, extras, things to remove), ready templates, prices and the cart.
 * The price of a line is saved when the order is placed, so old orders never change.
 */
import { clockNow } from '../core/clock';
import { useSyncExternalStore } from 'react';
import { round2 } from '../i18n';
import { activeSale, applySale } from './discounts';
import type { L10n, NoReturn, OptChoice, OptGroup, OptKind, OrderLine, Product, StoreType } from './types';

let n = 0;
export const oid = (p = 'o') => `${p}${Date.now().toString(36)}${(++n).toString(36)}`;
const c = (en: string, ar: string, price = 0): OptChoice => ({ id: oid('c'), name: { en, ar }, price, available: true });
const g = (kind: OptKind, en: string, ar: string, choices: OptChoice[], extra: Partial<OptGroup> = {}): OptGroup => ({ id: oid('g'), kind, name: { en, ar }, choices, ...extra });

export const KIND_NAMES: Record<OptKind, L10n> = {
  size: { en: 'Sizes', ar: 'الأحجام' },
  choice: { en: 'Choices', ar: 'اختيارات' },
  extra: { en: 'Extras', ar: 'إضافات' },
  remove: { en: 'Remove', ar: 'بدون' },
};
export const KIND_HINT: Record<OptKind, L10n> = {
  size: { en: 'Each size has its own price. The customer picks one.', ar: 'لكل حجم سعره. يختار العميل واحدًا.' },
  choice: { en: 'For example sauce or bread type. The customer picks one.', ar: 'مثل الصوص أو نوع الخبز. يختار العميل واحدًا.' },
  extra: { en: 'For example cheese + SAR 2. The customer can pick many.', ar: 'مثل جبن + 2 ريال. يمكن للعميل اختيار أكثر من واحد.' },
  remove: { en: 'For example no onion, no salt. No price.', ar: 'مثل بدون بصل، بدون ملح. بلا سعر.' },
};
export const QUICK_SIZES: L10n[] = [
  { en: 'Small', ar: 'صغير' }, { en: 'Medium', ar: 'وسط' }, { en: 'Large', ar: 'كبير' },
];
export const NO_RETURN: { id: NoReturn; name: L10n }[] = [
  { id: 'food', name: { en: 'Food or perishable', ar: 'طعام أو قابل للتلف' } },
  { id: 'custom', name: { en: 'Custom-made', ar: 'مصنوع حسب الطلب' } },
  { id: 'hygiene', name: { en: 'Hygiene item opened', ar: 'منتج صحي مفتوح' } },
  { id: 'digital', name: { en: 'Digital item', ar: 'منتج رقمي' } },
];

/** Ready option templates (all editable after adding). */
export type Template = { id: string; name: L10n; types: StoreType[]; groups: () => OptGroup[] };
export const TEMPLATES: Template[] = [
  { id: 'fries', name: { en: 'Fries', ar: 'بطاطس' }, types: ['restaurant', 'cafe', 'home', 'other'], groups: () => [
    g('size', 'Size', 'الحجم', [c('Small', 'صغير', 8), c('Medium', 'وسط', 11), c('Large', 'كبير', 14)]),
    g('extra', 'Extras', 'إضافات', [c('Cheese', 'جبن', 2), c('Jalapeño', 'هالابينو', 1.5), c('Garlic sauce', 'صوص ثوم', 1)], { max: 3 }),
    g('remove', 'Remove', 'بدون', [c('No salt', 'بدون ملح'), c('No ketchup', 'بدون كاتشب')]),
  ] },
  { id: 'burger', name: { en: 'Burger', ar: 'برجر' }, types: ['restaurant', 'home', 'other'], groups: () => [
    g('choice', 'Bread', 'الخبز', [c('Brioche', 'بريوش'), c('Whole wheat', 'بر')], { required: true }),
    g('extra', 'Extras', 'إضافات', [c('Cheese', 'جبن', 2), c('Extra patty', 'قطعة لحم إضافية', 9), c('Egg', 'بيض', 2)]),
    g('remove', 'Remove', 'بدون', [c('No onion', 'بدون بصل'), c('No pickles', 'بدون مخلل'), c('No sauce', 'بدون صوص')]),
  ] },
  { id: 'coffee', name: { en: 'Coffee', ar: 'قهوة' }, types: ['cafe', 'bakery', 'restaurant', 'other'], groups: () => [
    g('size', 'Size', 'الحجم', [c('Small', 'صغير', 14), c('Medium', 'وسط', 16), c('Large', 'كبير', 18)]),
    g('choice', 'Milk', 'الحليب', [c('Full milk', 'حليب كامل الدسم'), c('Low fat', 'قليل الدسم'), c('Oat milk', 'حليب الشوفان', 3)], { required: true }),
    g('extra', 'Extras', 'إضافات', [c('Extra shot', 'جرعة إضافية', 3), c('Vanilla syrup', 'شراب فانيلا', 2)], { max: 2 }),
  ] },
  { id: 'cake', name: { en: 'Cake', ar: 'كيك' }, types: ['bakery', 'cafe', 'home', 'other'], groups: () => [
    g('size', 'Size', 'الحجم', [c('6 people', '6 أشخاص', 85), c('10 people', '10 أشخاص', 130)]),
    g('choice', 'Filling', 'الحشوة', [c('Vanilla', 'فانيلا'), c('Chocolate', 'شوكولاتة'), c('Strawberry', 'فراولة', 5)], { required: true }),
  ] },
  { id: 'juice', name: { en: 'Juice', ar: 'عصير' }, types: ['cafe', 'restaurant', 'other'], groups: () => [
    g('size', 'Size', 'الحجم', [c('Small', 'صغير', 10), c('Large', 'كبير', 15)]),
    g('choice', 'Sugar', 'السكر', [c('Normal', 'عادي'), c('Less sugar', 'سكر خفيف'), c('No sugar', 'بدون سكر')], { required: true }),
    g('remove', 'Remove', 'بدون', [c('No ice', 'بدون ثلج')]),
  ] },
  { id: 'clothes', name: { en: 'Clothes', ar: 'ملابس' }, types: ['shop', 'other'], groups: () => [
    g('size', 'Size', 'المقاس', [c('S', 'S', 79), c('M', 'M', 79), c('L', 'L', 79), c('XL', 'XL', 85)]),
    g('choice', 'Color', 'اللون', [c('Black', 'أسود'), c('White', 'أبيض'), c('Olive', 'زيتي')], { required: true }),
  ] },
];
export const newGroup = (kind: OptKind): OptGroup =>
  kind === 'size' ? g('size', 'Size', 'الحجم', [])
    : kind === 'choice' ? g('choice', 'Choice', 'اختيار', [], { required: true })
      : kind === 'extra' ? g('extra', 'Extras', 'إضافات', [])
        : g('remove', 'Remove', 'بدون', []);
/** A copy with new ids (to reuse a saved group on another product). */
export const cloneGroup = (x: OptGroup): OptGroup => ({ ...JSON.parse(JSON.stringify(x)), id: oid('g'), choices: x.choices.map((y) => ({ ...y, id: oid('c') })) });

/** Old saved options ({ choices: [{ extra }] , multi }) become the new groups. Never throws. */
export function fixOptions(p: any): Product {
  if (Array.isArray(p.options)) {
    p.options = p.options.map((o: any) => (o && o.kind ? o : {
      id: o?.id ?? oid('g'), kind: o?.multi ? 'extra' : 'choice', name: o?.name ?? { en: 'Options', ar: 'خيارات' }, required: !o?.multi,
      choices: (o?.choices ?? []).map((ch: any) => ({ id: ch.id ?? oid('c'), name: ch.name ?? { en: '', ar: '' }, price: Number(ch.price ?? ch.extra) || 0, available: ch.available !== false })),
    }));
  }
  if (p.noReturnReason && !p.noReturn) p.noReturn = 'food';
  delete p.noReturnReason;
  return p as Product;
}

// ---------- prices ----------
export const sizeGroup = (p: Product) => p.options?.find((x) => x.kind === 'size' && x.choices.some((y) => y.available));
/** "SAR 8" or "From SAR 8" when sizes have different prices. */
export function priceFrom(p: Product): { from: boolean; price: number; was?: number } {
  const sz = sizeGroup(p);
  if (sz) {
    const prices = sz.choices.filter((x) => x.available).map((x) => x.price);
    const min = Math.min(...prices);
    return { from: prices.some((x) => x !== min), price: applySale(min, activeSale(p)), was: activeSale(p) ? min : undefined };
  }
  const base = p.salePrice ?? p.price;
  return { from: false, price: applySale(base, activeSale(p)), was: activeSale(p) ? base : undefined };
}
export type Picks = Record<string, string[]>; // group id -> choice ids
/** Price before any store discount (the real price, shown crossed out when a discount runs). */
export function listPriceOf(p: Product, picks: Picks): number {
  // During a discount the old price is the real price when the discount was made (the store cannot raise it to fake a discount).
  let total = sizeGroup(p) ? 0 : activeSale(p)?.base ?? p.salePrice ?? p.price;
  for (const grp of p.options ?? []) {
    for (const id of picks[grp.id] ?? []) {
      const ch = grp.choices.find((x) => x.id === id);
      if (ch && grp.kind !== 'remove') total += ch.price;
    }
  }
  return round2(total);
}
/** The price the customer pays now (after a running, approved discount). */
export function unitPriceOf(p: Product, picks: Picks): number {
  return applySale(listPriceOf(p, picks), activeSale(p));
}
/** Default picks: the first available size. */
export function defaultPicks(p: Product): Picks {
  const sz = sizeGroup(p);
  const first = sz?.choices.find((x) => x.available);
  return sz && first ? { [sz.id]: [first.id] } : {};
}
/** The first required group with nothing picked (to scroll to it), or null. */
export function missingGroup(p: Product, picks: Picks): OptGroup | null {
  for (const grp of p.options ?? []) {
    if (!grp.choices.some((x) => x.available)) continue;
    if ((grp.kind === 'size' || (grp.kind === 'choice' && grp.required)) && !(picks[grp.id] ?? []).length) return grp;
  }
  return null;
}
/** "Large, extra cheese, no salt" in both languages. */
export function picksText(p: Product, picks: Picks): L10n | undefined {
  const en: string[] = [];
  const ar: string[] = [];
  for (const grp of p.options ?? []) {
    for (const id of picks[grp.id] ?? []) {
      const ch = grp.choices.find((x) => x.id === id);
      if (!ch) continue;
      const nEn = ch.name.en || ch.name.ar;
      const nAr = ch.name.ar || ch.name.en;
      if (grp.kind === 'extra') {
        en.push(`extra ${nEn.toLowerCase()}`);
        ar.push(`إضافة ${nAr}`);
      } else if (grp.kind === 'remove') {
        en.push(/^no /i.test(nEn) ? nEn.toLowerCase() : `no ${nEn.toLowerCase()}`);
        ar.push(/^بدون/.test(nAr) ? nAr : `بدون ${nAr}`);
      } else {
        en.push(nEn);
        ar.push(nAr);
      }
    }
  }
  return en.length ? { en: en.join(', '), ar: ar.join('، ') } : undefined;
}
export const lineKey = (productId: string, picks: Picks, note?: string) => `${productId}|${JSON.stringify(Object.keys(picks).sort().map((k) => [k, [...(picks[k] ?? [])].sort()]))}|${(note ?? '').trim()}`;

/** Is this product sold right now (daily hours)? */
export function soldNow(p: Product, now = new Date(clockNow())) {
  if (!p.sellHours) return true;
  const m = now.getHours() * 60 + now.getMinutes();
  return p.sellHours.to > p.sellHours.from ? m >= p.sellHours.from && m < p.sellHours.to : m >= p.sellHours.from || m < p.sellHours.to;
}

// ---------- cart (one per store, kept while the app is open) ----------
export type CartLine = { key: string; productId: string; qty: number; picks: Picks; note?: string };
const carts: Record<string, CartLine[]> = {};
const subs = new Set<() => void>();
let ver = 0;
const ping = () => {
  ver++;
  subs.forEach((f) => f());
};
export const cart = {
  get: (storeId: string) => carts[storeId] ?? [],
  /** Same item with the same choices adds up; different choices are a separate line. */
  add(storeId: string, l: Omit<CartLine, 'key'>, replaceKey?: string) {
    const list = (carts[storeId] ?? []).filter((x) => x.key !== replaceKey);
    const key = lineKey(l.productId, l.picks, l.note);
    const same = list.find((x) => x.key === key);
    if (same) same.qty += l.qty;
    else list.push({ ...l, key });
    carts[storeId] = list;
    ping();
  },
  setQty(storeId: string, key: string, qty: number) {
    carts[storeId] = (carts[storeId] ?? []).map((x) => (x.key === key ? { ...x, qty } : x)).filter((x) => x.qty > 0);
    ping();
  },
  clear(storeId: string) {
    delete carts[storeId];
    ping();
  },
};
export function useCart(storeId: string) {
  useSyncExternalStore((f) => {
    subs.add(f);
    return () => subs.delete(f);
  }, () => ver, () => ver);
  return cart.get(storeId);
}
/** Cart lines → order lines with the price saved now. */
export function toOrderLines(products: Product[], lines: CartLine[]): OrderLine[] {
  return lines.flatMap((l) => {
    const p = products.find((x) => x.id === l.productId);
    if (!p) return [];
    const picks = picksText(p, l.picks);
    const sz = sizeGroup(p);
    const list = listPriceOf(p, l.picks);
    const now = unitPriceOf(p, l.picks);
    return [{ productId: p.id, name: p.name, qty: l.qty, price: now, listPrice: now !== list ? list : undefined, picks, options: picks?.en, note: l.note?.trim() || undefined, sizeId: sz ? l.picks[sz.id]?.[0] : undefined }];
  });
}
/** "Fries, Large, extra cheese, no salt" (+ note) for receipts and the store. */
export function lineLabel(l: OrderLine, lang: 'en' | 'ar') {
  const name = l.name[lang] || l.name.en || l.name.ar;
  const extra = l.picks ? l.picks[lang] || l.picks.en : l.options;
  return `${name}${extra ? (lang === 'ar' ? '، ' : ', ') + extra : ''}`;
}

// ---------- stock ----------
/** How many can still be ordered (empty stock = no limit → Infinity). Stock already goes down for held and paid orders. */
export function stockLeft(p: Product, sizeId?: string): number {
  const sz = sizeId ? sizeGroup(p)?.choices.find((c) => c.id === sizeId) : undefined;
  const a = p.stock === undefined || p.stock === null ? Infinity : Math.max(0, p.stock);
  const b = sz && sz.stock !== undefined && sz.stock !== null ? Math.max(0, sz.stock) : Infinity;
  return Math.min(a, b);
}
/** The first line that asks for more than is left (checked in the cart and again at payment). */
export function stockProblem(products: Product[], lines: OrderLine[]): { productId: string; name: OrderLine['name']; left: number } | null {
  const want = new Map<string, number>();
  for (const l of lines) {
    want.set(l.productId, (want.get(l.productId) ?? 0) + l.qty);
    if (l.sizeId) want.set(l.productId + '|' + l.sizeId, (want.get(l.productId + '|' + l.sizeId) ?? 0) + l.qty);
  }
  for (const l of lines) {
    const p = products.find((x) => x.id === l.productId);
    if (!p) continue;
    const all = stockLeft(p);
    if ((want.get(p.id) ?? 0) > all) return { productId: p.id, name: p.name, left: all };
    if (l.sizeId) {
      const sz = stockLeft(p, l.sizeId);
      if ((want.get(p.id + '|' + l.sizeId) ?? 0) > sz) return { productId: p.id, name: p.name, left: sz };
    }
  }
  return null;
}
/** Change stock for the lines of an order (−1 when ordered, +1 when it comes back). */
export function moveStock(products: Product[], lines: OrderLine[], sign: 1 | -1) {
  for (const l of lines) {
    const p = products.find((x) => x.id === l.productId);
    if (!p) continue;
    if (p.stock !== undefined && p.stock !== null) p.stock = Math.max(0, p.stock + sign * l.qty);
    const sz = l.sizeId ? sizeGroup(p)?.choices.find((c) => c.id === l.sizeId) : undefined;
    if (sz && sz.stock !== undefined && sz.stock !== null) sz.stock = Math.max(0, sz.stock + sign * l.qty);
  }
}
