export type Lang = 'en' | 'ar';
export type L10n = { en: string; ar: string };
export type Role = 'buyer' | 'seller' | 'store' | 'admin';
export type AreaId = 'umluj' | 'rsi' | 'wajh' | 'amaala';
export type Condition = 'new' | 'good' | 'fair';
export type PayMethod = 'apple' | 'google' | 'card' | 'mada' | 'visa' | 'cash';

/** A picture: either one of the bundled illustrations ("art:sofa") or a photo file uri. */
export type Pic = string;

export interface User {
  id: string;
  name: L10n;
  phone: string;
  role: Role;
  area: AreaId;
  demo?: boolean;
}

export interface Hold {
  buyerId: string;
  until: number; // ms
  startedAt: number;
}

export interface Item {
  id: string;
  sellerId: string;
  title: L10n;
  price: number;
  condition: Condition;
  description: L10n;
  area: AreaId;
  leavingSoon: boolean;
  leaveBy?: number;
  photos: Pic[];
  status: 'active' | 'hold' | 'sold' | 'removed';
  hold?: Hold;
  createdAt: number;
  savedBy: string[];
  saleId?: string;
}

export interface Message {
  id: string;
  from: string;
  text: string;
  at: number;
}

export interface Chat {
  id: string;
  itemId: string;
  buyerId: string;
  sellerId: string;
  messages: Message[];
  readBy: Record<string, number>;
}

/** One change of a sold price (kept for Admin). */
export interface PriceChange {
  at: number;
  by: 'seller' | 'buyer';
  from: number;
  to: number;
  feeFrom: number;
  feeTo: number;
}

/** Used items are paid in cash between buyer and seller; the seller owes a small fee afterwards. */
export interface Sale {
  id: string;
  itemId: string;
  sellerId: string;
  buyerId: string | null; // null = someone else
  price: number;
  feeRate: number; // percent
  fee: number;
  at: number;
  history: PriceChange[];
  /** none: "Someone else" (no buyer question); pending: waiting for the buyer; confirmed: buyer said yes;
   *  claimed: buyer said a different price, waiting for the seller; kept: seller kept own price;
   *  denied: buyer says they didn't buy it; auto: buyer didn't answer in time. */
  buyerStatus: 'none' | 'pending' | 'confirmed' | 'claimed' | 'kept' | 'denied' | 'auto';
  buyerClaim?: number;
  flagged?: boolean; // shown to Admin
}

/** Seller balance: + means the seller owes us, − means credit or a payment. */
export interface LedgerEntry {
  id: string;
  userId: string;
  at: number;
  kind: 'fee' | 'change' | 'payment';
  amount: number;
  saleId?: string;
  payMethod?: PayMethod;
}

export interface Product {
  id: string;
  name: L10n;
  price: number;
  pic: Pic;
  kind: 'product' | 'service';
  minutes?: number;
  hidden?: boolean;
}

export interface Store {
  id: string;
  ownerId: string;
  kind: 'bakery' | 'barber' | 'cafe';
  name: L10n;
  about: L10n;
  hours: { open: number; close: number }; // hours 0-24
  area: AreaId;
  cover: Pic;
  approval: 'approved' | 'pending' | 'rejected';
  isOpen: boolean;
  delivery: boolean;
  deliveryFee: number;
  products: Product[];
}

export type OrderStatus = 'new' | 'accepted' | 'ready' | 'completed' | 'cancelled';

export interface OrderLine {
  productId: string;
  name: L10n;
  qty: number;
  price: number;
}

export interface StoreOrder {
  id: string;
  storeId: string;
  buyerId: string;
  kind: 'order' | 'booking';
  lines: OrderLine[];
  delivery: 'pickup' | 'delivery';
  deliveryFee: number;
  subtotal: number;
  total: number;
  feeRate: number;
  fee: number;
  status: OrderStatus;
  payMethod: PayMethod;
  booking?: { day: string; time: string }; // day "2026-12-23", time "16:30"
  readyAt?: string; // pickup time label "18:00"
  at: number;
  updatedAt: number;
}

export interface Report {
  id: string;
  itemId: string;
  by: string;
  reason: string;
  at: number;
  status: 'open' | 'removed' | 'dismissed';
}

export interface Notice {
  id: string;
  userId: string;
  text: L10n;
  at: number;
  link?: { screen: string; params?: Record<string, string> };
}

export interface Settings {
  sellFee: number; // % the seller pays after a used item sells
  payAt: number; // ask for payment only when the balance reaches this (SAR)
  blockDays: number; // after this many days unpaid (balance >= payAt) the seller can't post
  editDays: number; // the seller can edit a sold price for this many days
  confirmDays: number; // the buyer has this many days to answer
  storeFee: number; // % per store order or booking
  holdMinutes: number;
  minOrder: number;
}

export interface DB {
  version: number;
  users: User[];
  items: Item[];
  chats: Chat[];
  sales: Sale[];
  stores: Store[];
  orders: StoreOrder[];
  reports: Report[];
  notices: Notice[];
  ledger: LedgerEntry[];
  /** When each seller's balance first reached the payment limit (ms); cleared when paid below it. */
  dueSince: Record<string, number>;
  /** Reminder days already sent per seller for the current due period (3, 7). */
  reminded: Record<string, number[]>;
  settings: Settings;
}
