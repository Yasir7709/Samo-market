export type Lang = 'en' | 'ar';
export type L10n = { en: string; ar: string };
/** Partial text: the original language plus any saved translations. */
export type Text = { en?: string; ar?: string; orig: Lang };
/** App modes: one person account can buy and sell (user), run a store (store), or be an admin. */
export type Role = 'user' | 'store' | 'admin';
export type AreaId = 'umluj' | 'rsi' | 'wajh' | 'amaala';
export type Condition = 'new' | 'like_new' | 'good' | 'fair' | 'repair' | 'parts';
export type PayMethod = 'apple' | 'google' | 'card' | 'mada' | 'visa' | 'cash';
/** The card behind a payment (Apple Pay / Google Pay use the card inside them). Admin uses it for card costs. */
export type CardType = 'mada' | 'visa' | 'mastercard' | 'foreign';
/** Category id (Admin can add more, so any string; see data/market.ts for the list). */
export type ItemCategory = string;

/** A picture: a bundled illustration ("art:sofa") or a photo file uri. */
export type Pic = string;

export interface User {
  id: string;
  name: string;
  phone: string;
  email?: string;
  area: AreaId;
  admin?: boolean;
  demo?: boolean;
  storeId?: string; // ONE store per account
  suspended?: { reason: string; at: number };
  blocked: string[]; // users this user blocked
  createdAt: number;
  acceptedTermsAt?: number;
  deleted?: boolean;
  warnings?: { at: number; note: string; by: string }[];
  /** Optional profile photo (server: the public address of "<id>/avatar-<uuid>.jpg"; demo: a photo on the phone). */
  avatar?: string;
  lang?: Lang;
  termsVersion?: string; // the terms version this person accepted
  phoneVerified?: boolean; // SMS verification is prepared for later; numbers are "not verified" now
  /** Server mode: public numbers kept by the server (other people's sales are never downloaded). */
  soldCount?: number;
  ratingAvg?: number;
  ratingN?: number;
}

export interface Hold {
  buyerId: string;
  until: number;
  startedAt: number;
}

export interface Item {
  id: string;
  sellerId: string;
  title: Text;
  description: Text;
  price: number;
  condition: Condition;
  category: ItemCategory;
  area: AreaId;
  leavingSoon: boolean;
  leaveBy?: number;
  photos: Pic[];
  thumbs?: Pic[]; // small copies for lists (server mode)
  status: 'active' | 'hold' | 'sold' | 'removed';
  removedAt?: number;
  hold?: Hold;
  lastHoldEndedAt?: number;
  createdAt: number;
  savedBy: string[];
  saleId?: string;
  issue?: string; // "What is wrong with it?" (needs repair / not working)
  whatsapp?: boolean; // seller allows WhatsApp contact (off by default; the number is never shown)
  prevPrice?: number; // price before the last price drop (shown crossed out)
  askedAt?: number; // "Is it still available?" asked (after 14 days)
  confirmedAt?: number; // seller answered "Yes, still available"
  hidden?: boolean; // hidden after 21 days with no answer, or by Admin (kept in My posts)
  hiddenBy?: 'stale' | 'admin';
  /** Hidden by Admin: the reason and Admin's message for the seller (Admin's private note is kept apart). */
  moderation?: { reason: HideReason; message: string; at: number; reviewRequestedAt?: number };
  offer?: { buyerId: string; price: number }; // accepted offer (fills the sold price)
}

export interface Message {
  id: string;
  from: string;
  text: string;
  at: number;
  photo?: Pic;
  photos?: Pic[]; // several photos in one message
  offer?: { amount: number; status: 'pending' | 'accepted' | 'declined' | 'countered' | 'cancelled' }; // "Make an offer"
  offerId?: string; // server mode
  state?: 'sending' | 'failed'; // server mode: waiting to send, or "Not sent" (Try again)
  /** May be offensive: hidden behind "Show message". */
  flagged?: boolean;
}

export interface Chat {
  id: string;
  itemId: string;
  buyerId: string;
  sellerId: string;
  messages: Message[];
  readBy: Record<string, number>;
  /** Server: open, closed (the item was removed) or paused (Admin is reviewing the post). Demo: worked out from the item. */
  state?: 'open' | 'closed' | 'paused';
  /** Server: can_message for me (true / false); undefined while not known. */
  canSend?: boolean;
  /** People who deleted this chat from their list (a new message brings it back). */
  hiddenFor?: string[];
  /** 'direct' = a direct message from a profile (no post). Missing = about a post. */
  kind?: 'post' | 'direct';
}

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
  buyerId: string | null;
  price: number;
  feeRate: number;
  fee: number;
  at: number;
  history: PriceChange[];
  buyerStatus: 'none' | 'pending' | 'confirmed' | 'claimed' | 'kept' | 'denied' | 'auto';
  buyerClaim?: number;
  flagged?: boolean;
  /** The buyer's window after "Sold": only for app buyers, sales made from this update on. */
  buyerPrompt?: boolean;
  buyerSeenAt?: number;
  /** "I didn't buy this": the buyer who said so (the sale stays as "Someone else"). */
  deniedBuyerId?: string;
  /** "Wrong price?": the buyer's price, kept apart; the seller answers Update or Keep mine. */
  claim?: { price: number; answer?: 'updated' | 'kept' };
}

/** One of my purchases, as the buyer sees it (the price the seller entered; never the seller's total). */
export interface Purchase {
  saleId: string;
  itemId: string;
  title: string;
  photo?: string;
  price: number;
  sellerId: string;
  sellerName: string;
  at: number;
  prompt: boolean;
  claimedPrice?: number;
  claimAnswer?: 'updated' | 'kept';
  iRated: boolean;
}

/** One balance per user: + means the user owes the app, − means credit. */
export interface LedgerEntry {
  id: string;
  userId: string;
  at: number;
  kind: 'fee' | 'change' | 'payment' | 'refund' | 'credit_used';
  amount: number;
  saleId?: string;
  orderId?: string;
  refundId?: string;
  payMethod?: PayMethod;
  note?: L10n;
  held?: boolean; // reserved inside a card hold: counts as paid / used only when the money is taken
}

/** Option groups: sizes (one, own price), choices (one, e.g. sauce), extras (many, + price), remove (many, no price). */
export type OptKind = 'size' | 'choice' | 'extra' | 'remove';
export interface OptChoice {
  id: string;
  name: L10n;
  price: number; // size: full price; choice/extra: added price; remove: 0
  available: boolean;
  stock?: number; // sizes: own stock (empty = no limit)
}
export interface OptGroup {
  id: string;
  kind: OptKind;
  name: L10n;
  required?: boolean; // choices only (sizes are always required)
  max?: number; // extras: most the customer can pick
  choices: OptChoice[];
}
/** Why a product can't be returned (picked from a list, never free text). */
export type NoReturn = 'food' | 'custom' | 'hygiene' | 'digital';

export interface Product {
  id: string;
  name: L10n;
  description: L10n;
  price: number;
  salePrice?: number;
  pics: Pic[]; // first is the main photo (up to 10)
  kind: 'product' | 'service';
  category?: string;
  minutes?: number; // service duration
  prepMinutes?: number;
  options?: OptGroup[];
  calories?: number;
  sale?: { id: string; kind: 'pct' | 'sar'; value: number; start: string; end: string; base: number }; // approved store discount (with licence)
  sellHours?: Range; // daily hours when it is sold (minutes from midnight)
  ingredients?: L10n;
  allergy?: L10n;
  stock?: number;
  returnable?: boolean;
  noReturn?: NoReturn;
  available: boolean;
  soldOutToday?: string; // dayKey
  staffIds?: string[]; // services: which staff can do it (empty = all)
  order: number;
}

export interface Range {
  from: number; // minutes from midnight
  to: number;
}

export interface DayHours {
  closed?: boolean;
  ranges: Range[]; // split hours
}

export interface Staff {
  id: string;
  name: string; // English name
  nameAr?: string; // Arabic name (shown when the app is in Arabic)
  photo?: Pic;
  serviceIds: string[]; // empty = all services
  hours?: Record<number, DayHours>; // per weekday; default = store hours
  breaks: Range[];
  daysOff: number[]; // weekdays 0=Sun .. 6=Sat
  holidays: string[]; // dayKeys
  paused?: boolean;
  removed?: boolean;
}

export type StoreType = 'bakery' | 'cafe' | 'restaurant' | 'barber' | 'salon' | 'laundry' | 'bodycare' | 'home' | 'shop' | 'other';
export type StoreStatus = 'draft' | 'pending' | 'approved' | 'changes' | 'suspended' | 'rejected';
/** Store papers (private: only the store's owner and Admin see them). */
export type PaperKind = 'cr' | 'freelance' | 'family' | 'balady' | 'sitePermit' | 'signPhoto' | 'health' | 'vat';
export interface Paper {
  id: string;
  kind: PaperKind;
  who?: string; // health certificates: staff id or "owner"
  number?: string;
  expiry?: string; // dayKey
  file?: string; // photo or PDF
  isPdf?: boolean;
  review?: 'ok' | 'change'; // Admin
  reason?: string; // Admin: what to change
  viewedAt?: number; // Admin opened it
  warned?: number[]; // expiry warnings sent (30, 7 days)
}

export interface Offer {
  id: string;
  title: L10n;
  percent: number;
  until?: string; // dayKey
  active: boolean;
}

export interface Store {
  id: string;
  ownerId: string;
  type: StoreType;
  sells: 'products' | 'bookings' | 'both';
  name: L10n;
  about: L10n;
  logo?: Pic;
  cover: Pic;
  area: AreaId;
  locationText: string;
  mapPin?: { lat: number; lng: number };
  phone: string;
  whatsapp?: string;
  week: Record<number, DayHours>; // 0=Sun .. 6=Sat
  ramadan?: Record<number, DayHours>;
  ramadanOn?: boolean;
  holidays: string[]; // dayKeys closed
  savedGroups?: OptGroup[];
  discounts?: Discount[];
  bizKind?: 'shop' | 'home' | 'self'; // how the store works (decides which papers it needs)
  papers?: Paper[];
  vatRegistered?: boolean;
  useSitePermit?: boolean; // the site uses a permit from its operator instead of a Balady licence
  pinConfirmed?: boolean; // the store confirmed its map pin
  reviewLog?: { at: number; by: string; action: string; note?: string }[]; // discounts with a Ministry of Commerce licence (Admin approves) // option groups the store saved to reuse on many products
  pickup: boolean;
  delivery: boolean;
  deliveryAreas: AreaId[];
  deliveryFee: number;
  minOrder: number;
  prepMinutes: number;
  busyExtra: number; // minutes added by the "Busy" button
  licence: { type: 'cr' | 'freelance' | 'home'; number: string; expiry: string; photo?: Pic; vat?: string };
  bank: { name: string; iban: string; sample?: boolean };
  status: StoreStatus;
  statusReason?: string;
  submittedAt?: number;
  approvedAt?: number;
  checklist?: Record<string, boolean>;
  tempClosed?: { until?: string; note?: string };
  cancelHours: number; // free cancellation until this many hours before a booking
  sounds: boolean;
  ownerPin: string;
  products: Product[];
  staff: Staff[];
  offers: Offer[];
  wizardStep?: number;
  agreedAt?: number; // agreed to the store terms (last step of Add my store)
}

export interface Discount {
  id: string;
  kind: 'pct' | 'sar';
  value: number;
  productIds: string[]; // empty = all products
  start: string; // dayKey
  end: string; // dayKey
  licence: { number: string; photo?: string; from: string; to: string };
  status: 'pending' | 'approved' | 'rejected';
  reason?: string;
  createdAt: number;
  decidedBy?: string;
  decidedAt?: number;
}

export type OrderStatus = 'new' | 'accepted' | 'ready' | 'completed' | 'cancelled' | 'noshow';

export interface OrderLine {
  productId: string;
  name: L10n;
  qty: number;
  price: number; // unit price incl. chosen options, saved when ordered (never changes later)
  options?: string; // old orders: e.g. "Large"
  picks?: L10n; // every choice in both languages, e.g. "Large, extra cheese, no salt"
  note?: string; // customer note, e.g. the text on a cake
  sizeId?: string; // the size chosen (for size stock)
  listPrice?: number; // price before a store discount (shown crossed out)
}

/** Money for one order: held on the card first, taken later (bookings: when free cancellation ends; orders: when the store accepts). */
export type PayState = 'held' | 'paid' | 'released' | 'refunded' | 'failed';
export interface OrderPay {
  state: PayState;
  ref: string; // payment reference (shown in "Money not back yet?")
  heldAt: number;
  captureAt?: number; // bookings: when the money is taken
  capturedAt?: number;
  releasedAt?: number;
  failedAt?: number;
  releasePending?: number; // a release that failed and will be tried again (count)
  takenNow?: boolean; // booked after free cancellation ended: taken at once
  reversed?: boolean; // taken, then reversed in full within about 2 hours (nothing kept)
}
/** A booking time reserved for 5 minutes while the customer is on the payment page. */
export interface SlotLock {
  id: string;
  storeId: string;
  staffId: string;
  day: string;
  time: string;
  minutes: number;
  userId: string;
  until: number;
}

export interface StoreOrder {
  id: string;
  storeId: string;
  buyerId: string;
  kind: 'order' | 'booking' | 'block'; // block = phone booking set by the store (no app fee)
  lines: OrderLine[];
  delivery: 'pickup' | 'delivery';
  deliveryFee: number;
  subtotal: number;
  discount: number;
  total: number; // what the store's order is worth (the store sees only this)
  feeRate: number;
  fee: number; // 10% of total (0 when refunded or a phone booking)
  extraFee: number; // the user's earlier unpaid fee paid in the same payment (goes to the app)
  extraFeeNote?: L10n;
  extraSaleId?: string; // the earlier used-item sale that fee belongs to (Admin only)
  creditUsed: number; // app balance used
  smallFee?: number; // small order fee (orders under SAR 20); goes fully to the app, returned on a full release or refund
  cardType?: CardType;
  charged: number; // paid by card / Apple Pay = total + extraFee − creditUsed
  status: OrderStatus;
  payMethod: PayMethod;
  booking?: { day: string; time: string; minutes: number; staffId: string; anyStaff?: boolean };
  block?: { name?: string; phone?: string; note?: string };
  readyAt?: string; // "18:30" (or next opening)
  readyDay?: string;
  rejectReason?: string;
  cancelledBy?: 'store' | 'buyer' | 'system';
  refundId?: string;
  reviewed?: boolean;
  reminded?: boolean; // 2-hour booking reminder sent
  pay?: OrderPay;
  stockTaken?: boolean; // stock was reduced for this order (returned when cancelled, rejected or unanswered)
  restocked?: boolean; // returned items put back in stock by the store
  openedAt?: number; // the store opened this new order (the sound and the top message stop)
  answerBy?: number; // orders: cancelled with the hold released if the store has not answered by then
  nudged?: number[]; // minutes after which the store was reminded (2, 5)
  proposal?: { staffId: string; day: string; time: string; at: number }; // another time offered by the store
  at: number;
  updatedAt: number;
}

export type RefundReason = 'rejected' | 'store_cancelled' | 'no_answer' | 'not_provided' | 'buyer_cancelled' | 'admin' | 'return';

export interface Refund {
  id: string;
  orderId: string;
  userId: string;
  storeId: string;
  amount: number;
  reason: RefundReason;
  note?: string;
  status: 'choose' | 'balance' | 'card_pending' | 'card_done' | 'requested' | 'denied';
  choice?: 'balance' | 'card';
  choiceAt?: number;
  auto?: boolean; // card chosen automatically after 3 days
  createdAt: number;
  doneAt?: number;
  approvedBy?: string;
}

export interface Review {
  id: string;
  target: 'store' | 'user';
  targetId: string;
  byUserId: string;
  ref: string; // order or sale id
  stars: number;
  text: Text;
  at: number;
  reply?: { text: string; at: number };
}

export interface Report {
  id: string;
  kind: 'item' | 'user' | 'store' | 'order';
  targetId: string;
  by: string;
  reason: string;
  note?: string;
  at: number;
  status: 'open' | 'removed' | 'dismissed' | 'refunded' | 'closed';
  chatId?: string; // reported from a chat (Admin may read that chat)
  closedNote?: string;
  closedAt?: number;
}

export type NotifPrefs = { messages: boolean; offers: boolean; savedSearches: boolean; tickets: boolean };

export interface Notice {
  id: string;
  userId: string;
  text: L10n;
  at: number;
  link?: { screen: string; params?: Record<string, string> };
  readAt?: number;
  /** 'message', 'warning', 'photo_removed', 'suspended' (older alerts have none). */
  kind?: string;
}

export interface AdminLog {
  id: string;
  at: number;
  adminId: string;
  action: string;
  detail: string;
}

export interface Settings {
  sellFee: number;
  payAt: number;
  blockDays: number;
  editDays: number;
  confirmDays: number;
  storeFee: number;
  holdMinutes: number;
  minOrder: number;
  answerMinutes: number; // store must accept a new order within this
  refundChoiceDays: number; // after this the refund goes to the card
  returnDays: number; // unused shop products can be returned
  categories: L10n[];
  cardCostPct?: number; // estimated card / Apple Pay processing cost, % of what the customer paid
  bookDaysAhead?: number; // bookings up to this many days ahead (a mada hold lasts 14 days at most)
  smallFeeOn?: boolean; // small order fee on/off
  smallFeePct?: number; // 6 (%)
  smallFeeFreeFrom?: number; // SAR 20
  minOrderAll?: number; // SAR 5: minimum order or booking
  cardCosts?: Partial<Record<'mada' | 'saudi' | 'foreign', { pct: number; fixed: number }>>; // estimated card costs (Admin)
  cardVatPct?: number; // 15
  releaseCost?: number;
  paperRules?: { shop?: PaperKind[]; home?: PaperKind[]; self?: PaperKind[]; healthTypes?: string[] }; // required papers (Admin can change) // cost of releasing a hold (SAR 0 by default)
  demoStoresOpen?: boolean; // demo-only: test stores open while STORES_ENABLED is false
  demoFailCapture?: boolean; // demo: the next "take the money" fails
  demoFailRelease?: boolean; // demo: the next "release the hold" fails once
}

/** "Tell me when a bike under SAR 300 is posted." */
export interface SavedSearch {
  id: string;
  userId: string;
  q: string;
  cat?: string;
  min?: number;
  max?: number;
  cond?: Condition;
  area?: AreaId;
  at: number;
  hits?: string[]; // items already alerted
}

export type HideReason = 'not_allowed' | 'misleading' | 'spam' | 'wrong_category' | 'contact_info' | 'other';
export type TicketSubject = 'account' | 'post' | 'user' | 'app_error' | 'suggestion' | 'other';
export type TicketStatus = 'open' | 'answered' | 'closed';
export interface TicketMsg {
  id: string;
  from: string;
  fromAdmin: boolean;
  body: string;
  photos: Pic[];
  at: number;
  state?: 'sending' | 'failed';
}
/** "Contact us" ticket: only that person and Admin can see it. Admin's notes stay with Admin. */
export interface Ticket {
  id: string;
  number: number;
  userId: string;
  subject: TicketSubject;
  status: TicketStatus;
  userName: string;
  userEmail: string;
  userPhone?: string;
  appVersion: string;
  device: string;
  os: string;
  lang: Lang;
  createdAt: number;
  updatedAt: number;
  messages: TicketMsg[];
}

export interface DB {
  version: number;
  patch?: number;
  locks?: SlotLock[];
  savedSearches?: SavedSearch[];
  storeInterest?: { id: string; userId: string; name: string; type: string; area: string; at: number }[];
  blockCounts?: Record<string, number>; // server mode, Admin only: how many different people blocked each user
  storeWaitlist?: string[]; // users who tapped "Tell me when it opens"
  drafts?: Record<string, { title: string; price: string; category?: string; condition?: Condition; issue?: string; description: string; area?: AreaId; leavingSoon: boolean; photos: Pic[]; whatsapp?: boolean; at: number }>;
  recentSearches?: Record<string, string[]>;
  catList?: { id: string; name: L10n; emoji: string; hidden?: boolean }[]; // categories (Admin can edit)
  tickets?: Ticket[];
  /** Saved posts that are no longer available (removed, hidden or gone): shown as "This item is no longer available". */
  savedGone?: string[];
  /** Server: my purchases (from my_purchases()). Demo: worked out from sales. */
  purchases?: Purchase[];
  /** Which alerts pop up (and, later, which phone notifications are sent), per person. */
  notifPrefs?: Record<string, NotifPrefs>;
  ticketNotes?: { id: string; ticketId: string; adminId: string; body: string; at: number }[]; // Admin only
  postNotes?: { id: string; postId: string; adminId: string; note: string; at: number }[]; // Admin only
  ticketDrafts?: Record<string, { id: string; subject: TicketSubject | ''; body: string; photos: Pic[] }>; // kept if sending fails
  clockOffset?: number; // demo: Admin moved time forward by this many ms // small data updates applied once (keeps saved stores, orders and balances)
  users: User[];
  items: Item[];
  chats: Chat[];
  sales: Sale[];
  stores: Store[];
  orders: StoreOrder[];
  refunds: Refund[];
  reviews: Review[];
  reports: Report[];
  notices: Notice[];
  ledger: LedgerEntry[];
  dueSince: Record<string, number>;
  reminded: Record<string, number[]>;
  translations: Record<string, string>; // "ar>en|text" -> translated text
  adminLog: AdminLog[];
  announcements: { id: string; area: AreaId | 'all'; text: L10n; at: number }[];
  settings: Settings;
}
