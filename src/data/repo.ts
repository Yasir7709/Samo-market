/**
 * The data layer. Every screen reads and changes data only through this file.
 * Today it keeps everything in memory and saves it on the phone (AsyncStorage).
 * A server (Supabase, see src/config/server.ts) can replace the bodies of these functions later
 * without touching the screens.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { dayKey, round2 } from '../i18n';
import { DB_VERSION, makeSeed } from './seed';
import type {
  AreaId, Chat, Condition, Role, DB, Item, L10n, Notice, OrderLine, OrderStatus, PayMethod, Pic, Product, Report, Sale, Settings, StoreOrder,
} from './types';

const KEY = 'samorai-market-db';

let db: DB = makeSeed();
let loaded = false;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export type RepoHooks = {
  holdPlaced?: (item: Item) => void;
  holdCleared?: (itemId: string) => void;
};
export const hooks: RepoHooks = {};

function emit() {
  listeners.forEach((l) => l());
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(KEY, JSON.stringify(db)).catch(() => {});
  }, 250);
}

function update(fn: (d: DB) => void) {
  const next: DB = JSON.parse(JSON.stringify(db));
  fn(next);
  db = next;
  scheduleSave();
  emit();
}

let idn = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}${(++idn).toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;

function notify(d: DB, userId: string, text: L10n, link?: Notice['link']) {
  d.notices.push({ id: uid('n'), userId, text, at: Date.now(), link });
  if (d.notices.length > 200) d.notices = d.notices.slice(-200);
}

const fee = (amount: number, rate: number) => round2((amount * rate) / 100);
const DAY = 24 * 3600 * 1000;

function notifyAdmins(d: DB, text: L10n) {
  d.users.filter((u) => u.role === 'admin').forEach((a) => notify(d, a.id, text, { screen: 'adminPosts' }));
}

/** What the seller owes (+) or has as credit (−). */
export function balanceOf(d: DB, userId: string) {
  return round2(d.ledger.filter((l) => l.userId === userId).reduce((a, l) => a + l.amount, 0));
}

/** Starts or clears the "unpaid since" clock when the balance crosses the payment limit. */
function updateDue(d: DB, userId: string) {
  const bal = balanceOf(d, userId);
  if (bal >= d.settings.payAt) {
    if (!d.dueSince[userId]) {
      d.dueSince[userId] = Date.now();
      d.reminded[userId] = [];
    }
  } else {
    delete d.dueSince[userId];
    delete d.reminded[userId];
  }
}

export function dueInfo(d: DB, userId: string) {
  const balance = balanceOf(d, userId);
  const since = d.dueSince[userId];
  const days = since ? Math.floor((Date.now() - since) / DAY) : 0;
  const mustPay = balance >= d.settings.payAt;
  return { balance, mustPay, days, blocked: mustPay && !!since && Date.now() - since >= d.settings.blockDays * DAY };
}

export const repo = {
  async load() {
    if (loaded) return;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DB;
        if (parsed && parsed.version === DB_VERSION) db = parsed;
      }
    } catch {
      // keep the seed
    }
    loaded = true;
    releaseExpiredHolds();
    emit();
  },
  get: () => db,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  reset() {
    db = makeSeed();
    scheduleSave();
    emit();
  },

  // ---------- users ----------
  user: (id: string) => db.users.find((u) => u.id === id),
  findUserByPhone: (phone: string) => db.users.find((u) => u.phone.replace(/\D/g, '').endsWith(phone.replace(/\D/g, '').slice(-9))),
  createUser(phone: string, area: AreaId, role: Role = "buyer"): string {
    const id = uid('u');
    const tail = phone.replace(/\D/g, '').slice(-4);
    update((d) => {
      d.users.push({ id, name: { en: `User ${tail}`, ar: `مستخدم ${tail}` }, phone, role, area });
    });
    return id;
  },

  // ---------- items ----------
  postItem(sellerId: string, f: { title: string; price: number; condition: Condition; description: string; area: AreaId; leavingSoon: boolean; photos: Pic[] }): string | null {
    if (dueInfo(db, sellerId).blocked) return null;
    const id = uid('i');
    update((d) => {
      d.items.unshift({
        id, sellerId, title: { en: f.title, ar: f.title }, price: f.price, condition: f.condition,
        description: { en: f.description, ar: f.description }, area: f.area, leavingSoon: f.leavingSoon,
        leaveBy: f.leavingSoon ? Date.now() + 10 * 24 * 3600 * 1000 : undefined,
        photos: f.photos, status: 'active', createdAt: Date.now(), savedBy: [],
      });
    });
    return id;
  },
  editItem(id: string, f: { title: string; price: number; condition: Condition; description: string; area: AreaId; leavingSoon: boolean; photos: Pic[] }) {
    update((d) => {
      const it = d.items.find((x) => x.id === id);
      if (!it) return;
      const titleChanged = f.title !== it.title.en && f.title !== it.title.ar;
      if (titleChanged) it.title = { en: f.title, ar: f.title };
      const descChanged = f.description !== it.description.en && f.description !== it.description.ar;
      if (descChanged) it.description = { en: f.description, ar: f.description };
      it.price = f.price;
      it.condition = f.condition;
      it.area = f.area;
      if (f.leavingSoon && !it.leavingSoon) it.leaveBy = Date.now() + 10 * 24 * 3600 * 1000;
      it.leavingSoon = f.leavingSoon;
      it.photos = f.photos;
    });
  },
  toggleSave(itemId: string, userId: string): boolean {
    let saved = false;
    update((d) => {
      const it = d.items.find((x) => x.id === itemId);
      if (!it) return;
      if (it.savedBy.includes(userId)) it.savedBy = it.savedBy.filter((u) => u !== userId);
      else {
        it.savedBy.push(userId);
        saved = true;
      }
    });
    return saved;
  },
  report(itemId: string, by: string, reason: string) {
    update((d) => {
      d.reports.unshift({ id: uid('r'), itemId, by, reason, at: Date.now(), status: 'open' });
      const admin = d.users.find((u) => u.role === 'admin');
      const it = d.items.find((x) => x.id === itemId);
      if (admin && it) notify(d, admin.id, { en: `New report on "${it.title.en}"`, ar: `بلاغ جديد على "${it.title.ar}"` }, { screen: 'adminPosts' });
    });
  },

  // ---------- chat ----------
  chatFor: (itemId: string, buyerId: string) => db.chats.find((c) => c.itemId === itemId && c.buyerId === buyerId),
  openChat(itemId: string, buyerId: string): string {
    const existing = db.chats.find((c) => c.itemId === itemId && c.buyerId === buyerId);
    if (existing) return existing.id;
    const it = db.items.find((x) => x.id === itemId)!;
    const id = uid('c');
    update((d) => {
      d.chats.push({ id, itemId, buyerId, sellerId: it.sellerId, messages: [], readBy: {} });
    });
    return id;
  },
  sendMessage(chatId: string, from: string, text: string) {
    const clean = text.trim();
    if (!clean) return;
    update((d) => {
      const c = d.chats.find((x) => x.id === chatId);
      if (!c) return;
      c.messages.push({ id: uid('m'), from, text: clean, at: Date.now() });
      c.readBy[from] = Date.now();
      const to = from === c.buyerId ? c.sellerId : c.buyerId;
      const sender = d.users.find((u) => u.id === from);
      const short = clean.length > 60 ? clean.slice(0, 57) + '…' : clean;
      notify(d, to, { en: `${sender?.name.en ?? ''}: ${short}`, ar: `${sender?.name.ar ?? ''}: ${short}` }, { screen: 'chat', params: { chatId } });
    });
  },
  markRead(chatId: string, userId: string) {
    const c = db.chats.find((x) => x.id === chatId);
    if (!c) return;
    const last = c.messages[c.messages.length - 1];
    if (last && (c.readBy[userId] ?? 0) >= last.at) return;
    update((d) => {
      const cc = d.chats.find((x) => x.id === chatId);
      if (cc) cc.readBy[userId] = Date.now();
    });
  },

  // ---------- holds (cash when they meet) ----------
  placeHold(itemId: string, buyerId: string): boolean {
    const it = db.items.find((x) => x.id === itemId);
    if (!it) return false;
    if (it.status === 'hold' && it.hold?.buyerId === buyerId) return true;
    if (it.status !== 'active') return false;
    let placed: Item | null = null;
    update((d) => {
      const x = d.items.find((y) => y.id === itemId)!;
      const now = Date.now();
      x.status = 'hold';
      x.hold = { buyerId, until: now + d.settings.holdMinutes * 60000, startedAt: now };
      placed = x;
      const b = d.users.find((u) => u.id === buyerId);
      notify(d, x.sellerId, {
        en: `${b?.name.en} put your ${x.title.en} on hold and will pay cash when you meet.`,
        ar: `حجز ${b?.name.ar} ${x.title.ar} وسيدفع نقدًا عند اللقاء.`,
      }, { screen: 'myPost', params: { itemId } });
      // make sure there is a chat so the seller can find the buyer later
      if (!d.chats.find((c) => c.itemId === itemId && c.buyerId === buyerId)) {
        d.chats.push({ id: uid('c'), itemId, buyerId, sellerId: x.sellerId, messages: [], readBy: {} });
      }
    });
    const p = placed as Item | null;
    if (p) hooks.holdPlaced?.(p);
    return true;
  },
  cancelHold(itemId: string, byUserId: string) {
    update((d) => {
      const x = d.items.find((y) => y.id === itemId);
      if (!x || x.status !== 'hold' || !x.hold) return;
      const other = byUserId === x.sellerId ? x.hold.buyerId : x.sellerId;
      x.status = 'active';
      x.hold = undefined;
      notify(d, other, { en: `The hold on ${x.title.en} was cancelled. It is back on sale.`, ar: `أُلغي حجز ${x.title.ar}. عاد للبيع.` }, { screen: 'item', params: { itemId } });
    });
    hooks.holdCleared?.(itemId);
  },
  endHoldNow(itemId: string) {
    update((d) => {
      const x = d.items.find((y) => y.id === itemId);
      if (x && x.hold) x.hold.until = Date.now() - 1;
    });
    releaseExpiredHolds();
  },
  releaseExpiredHolds,

  // ---------- closing a post ----------
  /** "Didn't sell, remove post": no fee. Returns what is needed to undo it. */
  removeItem(itemId: string): { status: Item['status']; hold?: Item['hold'] } | null {
    const before = db.items.find((x) => x.id === itemId);
    if (!before) return null;
    const snap = { status: before.status, hold: before.hold ? { ...before.hold } : undefined };
    update((d) => {
      const x = d.items.find((y) => y.id === itemId);
      if (!x) return;
      if (x.hold) notify(d, x.hold.buyerId, { en: `${x.title.en} was removed by the seller.`, ar: `حذف البائع ${x.title.ar}.` });
      x.status = 'removed';
      x.hold = undefined;
    });
    hooks.holdCleared?.(itemId);
    return snap;
  },
  restoreItem(itemId: string, snap: { status: Item['status']; hold?: Item['hold'] }) {
    update((d) => {
      const x = d.items.find((y) => y.id === itemId);
      if (!x) return;
      x.status = snap.status;
      x.hold = snap.hold;
    });
  },
  /** The seller tapped "Sold for SAR __". Cash went from buyer to seller; the fee goes on the seller's balance. */
  recordSale(itemId: string, buyerId: string | null, price: number): string {
    const id = uid('s');
    update((d) => {
      const x = d.items.find((y) => y.id === itemId)!;
      const rate = d.settings.sellFee;
      const f = fee(price, rate);
      d.sales.unshift({
        id, itemId, sellerId: x.sellerId, buyerId, price, feeRate: rate, fee: f, at: Date.now(), history: [],
        buyerStatus: buyerId ? 'pending' : 'none',
      });
      d.ledger.push({ id: uid('l'), userId: x.sellerId, at: Date.now(), kind: 'fee', amount: f, saleId: id });
      if (x.hold && x.hold.buyerId !== buyerId) {
        notify(d, x.hold.buyerId, { en: `${x.title.en} was sold to someone else.`, ar: `بيع ${x.title.ar} لشخص آخر.` });
      }
      if (buyerId) {
        notify(d, buyerId, {
          en: `Did you buy ${x.title.en} for SAR ${price}? Tap to answer.`,
          ar: `هل اشتريت ${x.title.ar} بمبلغ ${price} ريال؟ اضغط للرد.`,
        }, { screen: 'confirmSale', params: { saleId: id } });
      }
      x.status = 'sold';
      x.hold = undefined;
      x.saleId = id;
      updateDue(d, x.sellerId);
    });
    hooks.holdCleared?.(itemId);
    return id;
  },
  canEditSale(saleId: string): boolean {
    const s = db.sales.find((x) => x.id === saleId);
    return !!s && Date.now() - s.at <= db.settings.editDays * DAY;
  },
  /** Changes a sold price. The fee difference goes on the balance (credit if lower, owed if higher). */
  editSalePrice(saleId: string, price: number, by: 'seller' | 'buyer' = 'seller'): boolean {
    const s0 = db.sales.find((x) => x.id === saleId);
    if (!s0 || !(price > 0) || price === s0.price) return false;
    if (by === 'seller' && !repo.canEditSale(saleId)) return false;
    update((d) => {
      const s = d.sales.find((x) => x.id === saleId)!;
      const newFee = fee(price, s.feeRate);
      s.history.push({ at: Date.now(), by, from: s.price, to: price, feeFrom: s.fee, feeTo: newFee });
      const diff = round2(newFee - s.fee);
      if (diff) d.ledger.push({ id: uid('l'), userId: s.sellerId, at: Date.now(), kind: 'change', amount: diff, saleId });
      s.price = price;
      s.fee = newFee;
      if (by === 'seller' && s.buyerId && (s.buyerStatus === 'pending' || s.buyerStatus === 'confirmed')) {
        s.buyerStatus = 'pending';
        const it = d.items.find((y) => y.id === s.itemId);
        notify(d, s.buyerId, {
          en: `The seller changed the price of ${it?.title.en} to SAR ${price}. Is that right?`,
          ar: `غيّر البائع سعر ${it?.title.ar} إلى ${price} ريال. هل هذا صحيح؟`,
        }, { screen: 'confirmSale', params: { saleId } });
      }
      updateDue(d, s.sellerId);
    });
    return true;
  },
  // ---------- the buyer confirms ----------
  buyerConfirm(saleId: string) {
    update((d) => {
      const s = d.sales.find((x) => x.id === saleId);
      if (s) s.buyerStatus = 'confirmed';
    });
  },
  buyerClaim(saleId: string, price: number) {
    update((d) => {
      const s = d.sales.find((x) => x.id === saleId);
      if (!s) return;
      s.buyerStatus = 'claimed';
      s.buyerClaim = price;
      const it = d.items.find((y) => y.id === s.itemId);
      notify(d, s.sellerId, {
        en: `The buyer says they paid SAR ${price} for ${it?.title.en}. Is that right?`,
        ar: `يقول المشتري إنه دفع ${price} ريال مقابل ${it?.title.ar}. هل هذا صحيح؟`,
      }, { screen: 'reviewClaim', params: { saleId } });
    });
  },
  buyerDeny(saleId: string) {
    update((d) => {
      const s = d.sales.find((x) => x.id === saleId);
      if (!s) return;
      s.buyerStatus = 'denied';
      s.flagged = true;
      notifyAdmins(d, { en: 'A buyer says they did not buy an item. Please check.', ar: 'مشترٍ يقول إنه لم يشترِ غرضًا. يرجى المراجعة.' });
    });
  },
  sellerAcceptClaim(saleId: string) {
    const s = db.sales.find((x) => x.id === saleId);
    if (!s || s.buyerStatus !== 'claimed' || !s.buyerClaim) return;
    repo.editSalePrice(saleId, s.buyerClaim, 'buyer');
    update((d) => {
      const x = d.sales.find((y) => y.id === saleId);
      if (!x) return;
      x.buyerStatus = 'confirmed';
      if (x.buyerId) notify(d, x.buyerId, { en: `The seller agreed: SAR ${x.price}.`, ar: `وافق البائع: ${x.price} ريال.` });
    });
  },
  sellerKeep(saleId: string) {
    update((d) => {
      const s = d.sales.find((x) => x.id === saleId);
      if (!s) return;
      s.buyerStatus = 'kept';
      s.flagged = true;
      notifyAdmins(d, { en: 'A seller and buyer disagree on a price. Please check.', ar: 'بائع ومشترٍ مختلفان على السعر. يرجى المراجعة.' });
    });
  },
  // ---------- balance ----------
  payBalance(userId: string, payMethod: PayMethod) {
    update((d) => {
      const amt = balanceOf(d, userId);
      if (amt <= 0) return;
      d.ledger.push({ id: uid('l'), userId, at: Date.now(), kind: 'payment', amount: -amt, payMethod });
      updateDue(d, userId);
    });
  },
  /** Auto-confirms unanswered sales, sends balance reminders. Safe to call often. */
  runChecks() {
    const now = Date.now();
    const st = db.settings;
    const late = db.sales.some((s) => s.buyerStatus === 'pending' && now - s.at > st.confirmDays * DAY);
    const remind = Object.keys(db.dueSince).some((u) => {
      const days = (now - db.dueSince[u]) / DAY;
      const sent = db.reminded[u] ?? [];
      return (days >= 3 && !sent.includes(3)) || (days >= 7 && !sent.includes(7));
    });
    if (!late && !remind) return;
    update((d) => {
      d.sales.forEach((s) => {
        if (s.buyerStatus === 'pending' && now - s.at > d.settings.confirmDays * DAY) s.buyerStatus = 'auto';
      });
      Object.keys(d.dueSince).forEach((u) => {
        const days = (now - d.dueSince[u]) / DAY;
        const sent = (d.reminded[u] = d.reminded[u] ?? []);
        for (const r of [3, 7]) {
          if (days >= r && !sent.includes(r)) {
            sent.push(r);
            const bal = balanceOf(d, u);
            notify(d, u, {
              en: `A friendly reminder: your Samorai balance is SAR ${bal}. Please pay it when you can.`,
              ar: `تذكير لطيف: رصيدك في ساموراي ${bal} ريال. نرجو دفعه عندما يناسبك.`,
            }, { screen: 'balance' });
          }
        }
      });
    });
  },
  /** Demo only: pretend the unpaid balance is this many days old (to try reminders and the posting block). */
  demoAgeBalance(userId: string, days: number) {
    update((d) => {
      if (balanceOf(d, userId) < d.settings.payAt) return;
      d.dueSince[userId] = Date.now() - days * DAY;
      d.reminded[userId] = [];
    });
    repo.runChecks();
  },

  // ---------- stores ----------
  placeOrder(storeId: string, buyerId: string, lines: OrderLine[], delivery: 'pickup' | 'delivery', payMethod: PayMethod): string {
    const id = uid('o');
    update((d) => {
      const s = d.stores.find((x) => x.id === storeId)!;
      const subtotal = round2(lines.reduce((a, l) => a + l.qty * l.price, 0));
      const deliveryFee = delivery === 'delivery' ? s.deliveryFee : 0;
      const total = round2(subtotal + deliveryFee);
      const ready = new Date(Date.now() + 40 * 60000);
      const o: StoreOrder = {
        id, storeId, buyerId, kind: 'order', lines, delivery, deliveryFee, subtotal, total,
        feeRate: d.settings.storeFee, fee: fee(total, d.settings.storeFee), status: 'new', payMethod,
        readyAt: `${ready.getHours().toString().padStart(2, '0')}:${ready.getMinutes() < 30 ? '30' : '00'}`,
        at: Date.now(), updatedAt: Date.now(),
      };
      if (ready.getMinutes() >= 30) o.readyAt = `${((ready.getHours() + 1) % 24).toString().padStart(2, '0')}:00`;
      d.orders.unshift(o);
      const what = lines.map((l) => `${l.qty} ${l.name.en}`).join(', ');
      const whatAr = lines.map((l) => `${l.qty} ${l.name.ar}`).join('، ');
      notify(d, s.ownerId, { en: `New order at ${s.name.en}: ${what}`, ar: `طلب جديد في ${s.name.ar}: ${whatAr}` }, { screen: 'storeOrder', params: { orderId: id } });
    });
    return id;
  },
  isSlotFree(storeId: string, day: string, time: string, minutes: number): boolean {
    const toMin = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const start = toMin(time), end = start + minutes;
    return !db.orders.some((o) => {
      if (o.storeId !== storeId || o.kind !== 'booking' || !o.booking || o.booking.day !== day || o.status === 'cancelled') return false;
      const s = toMin(o.booking.time);
      const p = db.stores.find((x) => x.id === storeId)?.products.find((x) => x.id === o.lines[0]?.productId);
      const e = s + (p?.minutes ?? 30);
      return start < e && s < end;
    });
  },
  placeBooking(storeId: string, buyerId: string, serviceId: string, day: string, time: string, payMethod: PayMethod): string | null {
    const s = db.stores.find((x) => x.id === storeId);
    const p = s?.products.find((x) => x.id === serviceId);
    if (!s || !p) return null;
    if (!repo.isSlotFree(storeId, day, time, p.minutes ?? 30)) return null;
    const id = uid('o');
    update((d) => {
      const st = d.stores.find((x) => x.id === storeId)!;
      const o: StoreOrder = {
        id, storeId, buyerId, kind: 'booking', lines: [{ productId: p.id, name: p.name, qty: 1, price: p.price }], delivery: 'pickup',
        deliveryFee: 0, subtotal: p.price, total: p.price, feeRate: d.settings.storeFee, fee: fee(p.price, d.settings.storeFee),
        status: 'new', payMethod, booking: { day, time }, at: Date.now(), updatedAt: Date.now(),
      };
      d.orders.unshift(o);
      notify(d, st.ownerId, { en: `New booking at ${st.name.en}: ${p.name.en}, ${day} ${time}`, ar: `حجز جديد في ${st.name.ar}: ${p.name.ar}، ${day} ${time}` }, { screen: 'storeOrder', params: { orderId: id } });
    });
    return id;
  },
  setOrderStatus(orderId: string, status: OrderStatus) {
    update((d) => {
      const o = d.orders.find((x) => x.id === orderId);
      if (!o) return;
      o.status = status;
      o.updatedAt = Date.now();
      const s = d.stores.find((x) => x.id === o.storeId)!;
      const names: Record<OrderStatus, L10n> = {
        new: { en: 'new', ar: 'جديد' }, accepted: { en: 'accepted', ar: 'مقبول' }, ready: { en: 'ready', ar: 'جاهز' },
        completed: { en: 'completed', ar: 'مكتمل' }, cancelled: { en: 'cancelled and refunded', ar: 'ملغي وتمت إعادة المبلغ' },
      };
      notify(d, o.buyerId, { en: `${s.name.en}: your ${o.kind === 'booking' ? 'booking' : 'order'} is ${names[status].en}.`, ar: `${s.name.ar}: ${o.kind === 'booking' ? 'حجزك' : 'طلبك'} ${names[status].ar}.` }, { screen: 'orderDetail', params: { orderId } });
    });
  },
  buyerCancelOrder(orderId: string) {
    update((d) => {
      const o = d.orders.find((x) => x.id === orderId);
      if (!o || o.status !== 'new') return;
      o.status = 'cancelled';
      o.updatedAt = Date.now();
      const s = d.stores.find((x) => x.id === o.storeId)!;
      notify(d, s.ownerId, { en: `${s.name.en}: an order was cancelled by the buyer.`, ar: `${s.name.ar}: ألغى المشتري طلبًا.` }, { screen: 'storeOrder', params: { orderId } });
    });
  },
  setStoreOpen(storeId: string, open: boolean) {
    update((d) => {
      const s = d.stores.find((x) => x.id === storeId);
      if (s) s.isOpen = open;
    });
  },
  upsertProduct(storeId: string, p: Product) {
    update((d) => {
      const s = d.stores.find((x) => x.id === storeId);
      if (!s) return;
      const i = s.products.findIndex((x) => x.id === p.id);
      if (i >= 0) s.products[i] = p;
      else s.products.push(p);
    });
  },
  newProductId: () => uid('p'),
  setStoreApproval(storeId: string, approval: 'approved' | 'rejected') {
    update((d) => {
      const s = d.stores.find((x) => x.id === storeId);
      if (!s) return;
      s.approval = approval;
      notify(d, s.ownerId, approval === 'approved'
        ? { en: `${s.name.en} is approved and now visible to buyers.`, ar: `تمت الموافقة على ${s.name.ar} وأصبح ظاهرًا للمشترين.` }
        : { en: `${s.name.en} was not approved.`, ar: `لم تتم الموافقة على ${s.name.ar}.` });
    });
  },

  // ---------- admin ----------
  adminRemoveItem(itemId: string) {
    update((d) => {
      const x = d.items.find((y) => y.id === itemId);
      if (!x) return;
      x.status = 'removed';
      x.hold = undefined;
      d.reports.forEach((r) => {
        if (r.itemId === itemId && r.status === 'open') r.status = 'removed';
      });
      notify(d, x.sellerId, { en: `Your post ${x.title.en} was removed by Samorai.`, ar: `حذفت ساموراي إعلانك ${x.title.ar}.` });
    });
    hooks.holdCleared?.(itemId);
  },
  dismissReport(reportId: string) {
    update((d) => {
      const r = d.reports.find((x) => x.id === reportId);
      if (r) r.status = 'dismissed';
    });
  },
  setSettings(s: Partial<Settings>) {
    update((d) => {
      d.settings = { ...d.settings, ...s };
    });
  },
};

function releaseExpiredHolds() {
  const now = Date.now();
  const expired = db.items.filter((x) => x.status === 'hold' && x.hold && x.hold.until <= now);
  if (!expired.length) return;
  update((d) => {
    d.items.forEach((x) => {
      if (x.status === 'hold' && x.hold && x.hold.until <= now) {
        notify(d, x.hold.buyerId, { en: `Your hold on ${x.title.en} ended. It is back on sale.`, ar: `انتهى حجزك على ${x.title.ar}. عاد للبيع.` }, { screen: 'item', params: { itemId: x.id } });
        notify(d, x.sellerId, { en: `The hold on ${x.title.en} ended. It is back on sale.`, ar: `انتهى الحجز على ${x.title.ar}. عاد للبيع.` }, { screen: 'myPost', params: { itemId: x.id } });
        x.status = 'active';
        x.hold = undefined;
      }
    });
  });
  expired.forEach((x) => hooks.holdCleared?.(x.id));
}

/** React hook: re-renders when the shared data changes. */
export function useDB(): DB {
  return useSyncExternalStore(repo.subscribe, repo.get, repo.get);
}

// ---------- derived numbers (same everywhere: buyer, seller, store, admin) ----------
export function storeWeek(d: DB, storeId: string) {
  const since = Date.now() - 7 * 24 * 3600 * 1000;
  const done = d.orders.filter((o) => o.storeId === storeId && o.status === 'completed' && o.updatedAt >= since);
  const sales = round2(done.reduce((a, o) => a + o.total, 0));
  const fees = round2(done.reduce((a, o) => a + o.fee, 0));
  return { sales, fees, receive: round2(sales - fees), count: done.length };
}

export function feeTotals(d: DB) {
  const done = d.orders.filter((o) => o.status === 'completed');
  const itemFees = round2(d.sales.reduce((a, s) => a + s.fee, 0));
  const paid = round2(-d.ledger.filter((l) => l.kind === 'payment').reduce((a, l) => a + l.amount, 0));
  const sellers = [...new Set(d.ledger.map((l) => l.userId))];
  const balances = sellers.map((u) => balanceOf(d, u));
  const owed = round2(balances.filter((b) => b > 0).reduce((a, b) => a + b, 0));
  const credit = round2(-balances.filter((b) => b < 0).reduce((a, b) => a + b, 0));
  const storeFees = round2(done.reduce((a, o) => a + o.fee, 0));
  return {
    itemSales: round2(d.sales.reduce((a, s) => a + s.price, 0)), itemCount: d.sales.length, itemFees, paid, owed, credit,
    blocked: sellers.filter((u) => dueInfo(d, u).blocked),
    storeSales: round2(done.reduce((a, o) => a + o.total, 0)), storeCount: done.length, storeFees,
    total: round2(itemFees + storeFees),
  };
}

export function sellerTotals(d: DB, sellerId: string) {
  const mine = d.sales.filter((s) => s.sellerId === sellerId);
  const sold = round2(mine.reduce((a, s) => a + s.price, 0));
  const fees = round2(mine.reduce((a, s) => a + s.fee, 0));
  return { sold, fees, got: sold, balance: balanceOf(d, sellerId), count: mine.length };
}

export const todayKey = () => dayKey(Date.now());
export type { Chat, Report };
