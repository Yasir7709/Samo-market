/** Data actions for people, used items, chat, holds, cash sales and the balance. */
import { clock, clockNow } from '../core/clock';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DAY, dueInfo, normalize, fee, hooks, itemName, KEY, logAdmin, MIN, notify, notifyAdmins, OLD_KEY, releaseExpiredHolds, state, textOf, uid, update, updateDue, emit, scheduleSave, balanceOf,
} from './core';
import { DB_VERSION, makeSeed, OLD_IDS } from './seed';
import type { AreaId, Condition, DB, Item, ItemCategory, PayMethod, Pic } from './types';
import { alertSavedSearches } from './market';
import { blockedWith, chatStateOf, privacyRepo, sellerSuspended } from './privacy';
import { hasContactInfo } from './contact';
import { hasOffensive } from './offensive';

export type ItemForm = { title: string; price: number; condition: Condition; category: ItemCategory; description: string; area: AreaId; leavingSoon: boolean; photos: Pic[]; issue?: string };

/** Moves saved Samorai (v4) data: keeps posts people made; the rest is fresh sample data. Never throws. */
export function migrateFromV4(old: any): DB {
  const fresh = makeSeed();
  try {
    const known = new Set(fresh.items.map((i) => i.id));
    for (const x of (old?.items ?? []) as any[]) {
      if (!x || known.has(x.id) || x.status === 'removed') continue;
      const sellerId = OLD_IDS[x.sellerId] ?? x.sellerId;
      if (!fresh.users.some((u) => u.id === sellerId)) continue;
      fresh.items.unshift({
        id: String(x.id), sellerId, title: textOf(String(x.title?.en ?? x.title?.ar ?? '')), description: textOf(String(x.description?.en ?? x.description?.ar ?? ' ')),
        price: Number(x.price) || 0, condition: x.condition ?? 'good', category: 'other', area: x.area ?? 'rsi', leavingSoon: !!x.leavingSoon,
        photos: Array.isArray(x.photos) ? x.photos : [], status: 'active', createdAt: Number(x.createdAt) || clockNow(), savedBy: [],
      });
    }
  } catch {
    // keep the fresh sample data
  }
  return fresh;
}

export const peopleRepo = {
  async load() {
    if (state.loaded) return;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DB;
        if (parsed && parsed.version === DB_VERSION) state.db = normalize(parsed);
      } else {
        const old = await AsyncStorage.getItem(OLD_KEY);
        if (old) state.db = normalize(migrateFromV4(JSON.parse(old)));
      }
    } catch {
      // keep the seed
    }
    state.loaded = true;
    clock.set(state.db.clockOffset ?? 0);
    releaseExpiredHolds();
    emit();
  },
  get: () => state.db,
  reset() {
    clock.set(0);
    state.db = makeSeed();
    scheduleSave();
    emit();
  },

  // ---------- users ----------
  user: (id: string | null | undefined) => state.db.users.find((u) => u.id === id),
  /** Demo login is by email (no phone numbers are collected). */
  findUserByEmail: (email: string) => state.db.users.find((u) => !u.deleted && !!u.email && u.email.toLowerCase() === email.trim().toLowerCase()),
  findUserByPhone: (e164: string) => state.db.users.find((u) => !u.deleted && !!u.phone && u.phone === e164),
  createUser(email: string, area: AreaId, name: string, termsVersion?: string, phone = ''): string {
    const id = uid('u');
    update((d) => {
      d.users.push({ id, name: name || email.split('@')[0], phone, phoneVerified: false, email: email.trim(), area, blocked: [], createdAt: clockNow(), acceptedTermsAt: clockNow(), termsVersion });
    });
    return id;
  },
  acceptTerms(id: string, version: string) {
    update((d) => {
      const u = d.users.find((x) => x.id === id);
      if (u) Object.assign(u, { termsVersion: version, acceptedTermsAt: clockNow() });
    });
  },
  updateProfile(id: string, p: { name?: string; area?: AreaId; lang?: 'ar' | 'en' }) {
    if (p.name !== undefined && hasContactInfo(p.name)) return;
    update((d) => {
      const u = d.users.find((x) => x.id === id);
      if (u) Object.assign(u, p);
    });
  },
  deleteAccount(id: string) {
    update((d) => {
      const u = d.users.find((x) => x.id === id);
      if (!u) return;
      u.deleted = true;
      u.name = 'Deleted user';
      d.items.forEach((x) => {
        if (x.sellerId === id && x.status !== 'sold') x.status = 'removed';
      });
    });
  },
  /** Block or unblock (blocking also ends holds and cancels open offers between them). */
  toggleBlock(userId: string, otherId: string) {
    const was = !!state.db.users.find((x) => x.id === userId)?.blocked.includes(otherId);
    if (was) privacyRepo.unblockUser(userId, otherId);
    else privacyRepo.blockUser(userId, otherId);
  },
  blockUser: (me: string, other: string) => privacyRepo.blockUser(me, other),
  unblockUser: (me: string, other: string) => privacyRepo.unblockUser(me, other),

  // ---------- items ----------
  postItem(sellerId: string, f: ItemForm): string | null {
    // No phone numbers, emails or links in posts (contact is through the app chat only).
    if (hasContactInfo(f.title) || hasContactInfo(f.description) || hasContactInfo(f.issue)) return null;
    const id = uid('i');
    update((d) => {
      const it: Item = {
        id, sellerId, title: textOf(f.title), description: textOf(f.description || ' '), price: f.price, condition: f.condition, category: f.category, area: f.area,
        leavingSoon: f.leavingSoon, leaveBy: f.leavingSoon ? clockNow() + 10 * DAY : undefined, photos: f.photos, status: 'active', createdAt: clockNow(), savedBy: [],
        issue: f.issue?.trim() || undefined,
      };
      d.items.unshift(it);
      alertSavedSearches(d, it);
    });
    return id;
  },
  editItem(id: string, f: ItemForm) {
    if (hasContactInfo(f.title) || hasContactInfo(f.description) || hasContactInfo(f.issue)) return;
    update((d) => {
      const it = d.items.find((x) => x.id === id);
      if (!it) return;
      // Editing a post deletes its old saved translations (both ways), so the new text is translated again.
      const drop = (t: string | undefined) => {
        if (!t) return;
        for (const k of [`ar>en|${t.trim()}`, `en>ar|${t.trim()}`]) delete d.translations[k];
      };
      if (f.title !== it.title.en && f.title !== it.title.ar) {
        drop(it.title.en);
        drop(it.title.ar);
        it.title = textOf(f.title);
      }
      if (f.description !== it.description.en && f.description !== it.description.ar) {
        drop(it.description.en);
        drop(it.description.ar);
        it.description = textOf(f.description || ' ');
      }
      // A price drop: people who saved it get an alert, and the old price is shown crossed out.
      if (f.price < it.price) {
        it.prevPrice = it.price;
        it.savedBy.filter((u) => u !== it.sellerId && !blockedWith(d, u, it.sellerId)).forEach((u) => notify(d, u, { en: `Price dropped: ${itemName(it, 'en')} now SAR ${f.price} (was ${it.price})`, ar: `انخفض السعر: ${itemName(it, 'ar')} الآن ${f.price} ريال (كان ${it.price})` }, { screen: 'item', params: { itemId: it.id } }));
      } else if (f.price > it.price) it.prevPrice = undefined;
      Object.assign(it, { price: f.price, condition: f.condition, category: f.category, area: f.area, photos: f.photos, issue: f.issue?.trim() || undefined });
      if (f.leavingSoon && !it.leavingSoon) it.leaveBy = clockNow() + 10 * DAY;
      it.leavingSoon = f.leavingSoon;
    });
  },
  /** A removed post comes back; a sold one is copied as a new post. */
  repost(itemId: string): string | null {
    const it = state.db.items.find((x) => x.id === itemId);
    if (!it || dueInfo(state.db, it.sellerId).blocked) return null;
    if (it.status === 'removed') {
      update((d) => {
        const x = d.items.find((y) => y.id === itemId)!;
        Object.assign(x, { status: 'active', removedAt: undefined, createdAt: clockNow() });
        d.chats.forEach((c) => { if (c.itemId === itemId) c.hiddenFor = undefined; });
      });
      return itemId;
    }
    const id = uid('i');
    update((d) => {
      const x = d.items.find((y) => y.id === itemId)!;
      const copy = { ...JSON.parse(JSON.stringify(x)), id, status: 'active', hold: undefined, saleId: undefined, createdAt: clockNow(), savedBy: [] };
      // A copy of a post Admin hid stays hidden and waits for review.
      if (x.hidden && x.hiddenBy === 'admin') Object.assign(copy, { hidden: true, hiddenBy: 'admin', moderation: { ...(x.moderation ?? { reason: 'other', message: '', at: clockNow() }), reviewRequestedAt: clockNow() } });
      d.items.unshift(copy);
    });
    return id;
  },
  toggleSave(itemId: string, userId: string): boolean {
    let saved = false;
    update((d) => {
      const it = d.items.find((x) => x.id === itemId);
      if (!it) return;
      saved = !it.savedBy.includes(userId);
      it.savedBy = saved ? [...it.savedBy, userId] : it.savedBy.filter((u) => u !== userId);
    });
    return saved;
  },
  report(kind: 'item' | 'user' | 'store' | 'order', targetId: string, by: string, reason: string, note?: string, chatId?: string) {
    update((d) => {
      d.reports.unshift({ id: uid('r'), kind, targetId, by, reason, note, at: clockNow(), status: 'open', chatId });
      notifyAdmins(d, { en: 'New report to check.', ar: 'بلاغ جديد للمراجعة.' }, { screen: 'adminReports' });
    });
  },

  // ---------- chat ----------
  openChat(itemId: string, buyerId: string): string {
    const existing = state.db.chats.find((c) => c.itemId === itemId && c.buyerId === buyerId);
    if (existing) return existing.id;
    const it = state.db.items.find((x) => x.id === itemId)!;
    const id = uid('c');
    update((d) => {
      d.chats.push({ id, itemId, buyerId, sellerId: it.sellerId, messages: [], readBy: {} });
    });
    return id;
  },
  /** Text and/or photos (sent only when the person taps Send). */
  sendMessage(chatId: string, from: string, text: string, photo?: Pic | Pic[]) {
    const clean = text.trim();
    const photos = (Array.isArray(photo) ? photo : photo ? [photo] : []).filter(Boolean);
    if (!clean && !photos.length) return;
    const c0 = state.db.chats.find((x) => x.id === chatId);
    if (c0 && blockedWith(state.db, c0.buyerId, c0.sellerId)) return; // after a block nobody can send in this chat
    if (c0 && chatStateOf(state.db, c0) !== 'open') return; // the item was removed, or Admin is reviewing it
    update((d) => {
      const c = d.chats.find((x) => x.id === chatId);
      if (!c) return;
      c.messages.push({ id: uid('m'), from, text: clean, at: clockNow(), photo: photos[0], photos: photos.length > 1 ? photos : undefined });
      c.readBy[from] = clockNow();
      c.hiddenFor = undefined; // a new message brings the chat back into both lists
      const to = from === c.buyerId ? c.sellerId : c.buyerId;
      if (d.users.find((u) => u.id === to)?.blocked.includes(from)) return;
      const sender = d.users.find((u) => u.id === from);
      // The same rules as the server: an offensive message is hidden in the alert too ("Jon: sent a message"), and the
      // name and message are kept apart (direction isolates) so Arabic and English mix in the right order.
      const bad = !!clean && hasOffensive(clean);
      const short = clean.length > 60 ? clean.slice(0, 57) + '…' : clean;
      const nm = `\u2068${sender?.name ?? ''}\u2069`;
      const body = (t: string) => `\u2068${t}\u2069`;
      notify(d, to, { en: `${nm}: ${body(bad ? 'sent a message' : short || 'Photo')}`, ar: `${nm}: ${body(bad ? 'أرسل رسالة' : short || 'صورة')}` }, { screen: 'chat', params: { chatId, from } }, 'message');
    });
  },
  markRead(chatId: string, userId: string) {
    const c = state.db.chats.find((x) => x.id === chatId);
    const last = c?.messages[c.messages.length - 1];
    if (!c || !last || (c.readBy[userId] ?? 0) >= last.at) return;
    update((d) => {
      const cc = d.chats.find((x) => x.id === chatId);
      if (cc) cc.readBy[userId] = clockNow();
    });
  },

  // ---------- holds ----------
  placeHold(itemId: string, buyerId: string): boolean {
    const it = state.db.items.find((x) => x.id === itemId);
    if (!it || it.sellerId === buyerId) return false; // users cannot buy or hold their own items
    if (blockedWith(state.db, buyerId, it.sellerId) || it.hidden || sellerSuspended(state.db, it.sellerId)) return false;
    if (it.status === 'hold' && it.hold?.buyerId === buyerId) return true;
    if (it.status !== 'active') return false;
    let placed: Item | null = null;
    update((d) => {
      const x = d.items.find((y) => y.id === itemId)!;
      const now = clockNow();
      x.status = 'hold';
      x.hold = { buyerId, until: now + d.settings.holdMinutes * MIN, startedAt: now };
      placed = x;
      x.savedBy.filter((u) => u !== buyerId && u !== x.sellerId && !blockedWith(d, u, x.sellerId)).forEach((u) => notify(d, u, { en: `${itemName(x, 'en')} is now on hold.`, ar: `${itemName(x, 'ar')} محجوز الآن.` }, { screen: 'item', params: { itemId } }));
      const b = d.users.find((u) => u.id === buyerId);
      let ch = d.chats.find((c) => c.itemId === itemId && c.buyerId === buyerId);
      if (!ch) { ch = { id: uid('c'), itemId, buyerId, sellerId: x.sellerId, messages: [], readBy: {} }; d.chats.push(ch); }
      ch.hiddenFor = undefined; // back into both lists (and to the top)
      notify(d, x.sellerId, { en: `${b?.name} put your ${itemName(x, 'en')} on hold and will pay cash when you meet.`, ar: `حجز ${b?.name} ${itemName(x, 'ar')} وسيدفع نقدًا عند اللقاء.` }, { screen: 'chat', params: { chatId: ch.id } });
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
      Object.assign(x, { status: 'active', hold: undefined, lastHoldEndedAt: clockNow() });
      notify(d, other, { en: `The hold on ${itemName(x, 'en')} was cancelled.`, ar: `أُلغي حجز ${itemName(x, 'ar')}.` }, { screen: 'item', params: { itemId } });
    });
    hooks.holdCleared?.(itemId);
  },
  endHoldNow(itemId: string) {
    update((d) => {
      const x = d.items.find((y) => y.id === itemId);
      if (x && x.hold) x.hold.until = clockNow() - 1;
    });
    releaseExpiredHolds();
  },
  releaseExpiredHolds,

  // ---------- closing a post (cash sales) ----------
  removeItem(itemId: string): { status: Item['status']; hold?: Item['hold'] } | null {
    const before = state.db.items.find((x) => x.id === itemId);
    if (!before) return null;
    const snap = { status: before.status, hold: before.hold ? { ...before.hold } : undefined };
    update((d) => {
      const x = d.items.find((y) => y.id === itemId)!;
      if (x.hold) {
        notify(d, x.hold.buyerId, { en: `${itemName(x, 'en')} was removed by the seller.`, ar: `حذف البائع ${itemName(x, 'ar')}.` });
        x.lastHoldEndedAt = clockNow();
      }
      Object.assign(x, { status: 'removed', removedAt: clockNow(), hold: undefined });
      d.chats.forEach((c) => { if (c.itemId === itemId) c.messages.forEach((m) => { if (m.offer?.status === 'pending') m.offer = { ...m.offer, status: 'cancelled' }; }); });
    });
    hooks.holdCleared?.(itemId);
    return snap;
  },
  restoreItem(itemId: string, snap: { status: Item['status']; hold?: Item['hold'] }) {
    update((d) => {
      const x = d.items.find((y) => y.id === itemId);
      if (x) Object.assign(x, { status: snap.status, hold: snap.hold, removedAt: undefined });
    });
  },
  recordSale(itemId: string, buyerId: string | null, price: number): string {
    const id = uid('s');
    update((d) => {
      const x = d.items.find((y) => y.id === itemId)!;
      // No fee and no buyer approval: the seller's own record of the sale (the buyer never sees the price).
      d.sales.unshift({ id, itemId, sellerId: x.sellerId, buyerId, price, feeRate: 0, fee: 0, at: clockNow(), history: [], buyerStatus: 'none', buyerPrompt: !!buyerId });
      if (x.hold && x.hold.buyerId !== buyerId) notify(d, x.hold.buyerId, { en: `${itemName(x, 'en')} was sold to someone else.`, ar: `بيع ${itemName(x, 'ar')} لشخص آخر.` });
      if (buyerId) notify(d, buyerId, { en: `You bought ${itemName(x, 'en')}. You can rate the seller in My purchases.`, ar: `اشتريت ${itemName(x, 'ar')}. يمكنك تقييم البائع في مشترياتي.` }, { screen: 'purchases', params: { saleId: id } });
      x.savedBy.filter((u) => u !== buyerId && u !== x.sellerId && !blockedWith(d, u, x.sellerId)).forEach((u) => notify(d, u, { en: `${itemName(x, 'en')} was sold.`, ar: `بيع ${itemName(x, 'ar')}.` }, { screen: 'item', params: { itemId } }));
      Object.assign(x, { status: 'sold', hold: undefined, saleId: id, offer: undefined });
    });
    hooks.holdCleared?.(itemId);
    return id;
  },
  /** The seller can correct their own sold price any time (My posts > Sold). */
  canEditSale: (saleId: string) => !!state.db.sales.find((x) => x.id === saleId),
  editSalePrice(saleId: string, price: number, by: 'seller' | 'buyer' = 'seller'): boolean {
    const s0 = state.db.sales.find((x) => x.id === saleId);
    if (!s0 || !(price >= 0) || price === s0.price || (by === 'seller' && !peopleRepo.canEditSale(saleId))) return false;
    update((d) => {
      const s = d.sales.find((x) => x.id === saleId)!;
      s.history.push({ at: clockNow(), by, from: s.price, to: price, feeFrom: 0, feeTo: 0 });
      s.price = price;
    });
    return true;
  },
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
      Object.assign(s, { buyerStatus: 'claimed', buyerClaim: price });
      notify(d, s.sellerId, { en: `The buyer says SAR ${price}. Is that right?`, ar: `يقول المشتري ${price} ريال. هل هذا صحيح؟` }, { screen: 'reviewClaim', params: { saleId } });
    });
  },
  buyerDeny(saleId: string) {
    update((d) => {
      const s = d.sales.find((x) => x.id === saleId);
      if (!s) return;
      Object.assign(s, { buyerStatus: 'denied', flagged: true });
      notifyAdmins(d, { en: 'A buyer says they did not buy an item.', ar: 'مشترٍ يقول إنه لم يشترِ غرضًا.' }, { screen: 'adminReports' });
    });
  },
  sellerAcceptClaim(saleId: string) {
    const s = state.db.sales.find((x) => x.id === saleId);
    if (!s || s.buyerStatus !== 'claimed' || !s.buyerClaim) return;
    peopleRepo.editSalePrice(saleId, s.buyerClaim, 'buyer');
    update((d) => {
      const x = d.sales.find((y) => y.id === saleId);
      if (x) x.buyerStatus = 'confirmed';
    });
  },
  sellerKeep(saleId: string) {
    update((d) => {
      const s = d.sales.find((x) => x.id === saleId);
      if (!s) return;
      Object.assign(s, { buyerStatus: 'kept', flagged: true });
      notifyAdmins(d, { en: 'A seller and buyer disagree on a price.', ar: 'بائع ومشترٍ مختلفان على السعر.' }, { screen: 'adminReports' });
    });
  },
  payBalance(userId: string, payMethod: PayMethod) {
    update((d) => {
      const amt = balanceOf(d, userId);
      if (amt <= 0) return;
      d.ledger.push({ id: uid('l'), userId, at: clockNow(), kind: 'payment', amount: -amt, payMethod });
      updateDue(d, userId);
    });
  },
  demoAgeBalance(userId: string, days: number) {
    update((d) => {
      if (balanceOf(d, userId) < d.settings.payAt) return;
      d.dueSince[userId] = clockNow() - days * DAY;
      d.reminded[userId] = [];
    });
  },
  adminRemoveItem(adminId: string, itemId: string) {
    update((d) => {
      const x = d.items.find((y) => y.id === itemId);
      if (!x) return;
      Object.assign(x, { status: 'removed', removedAt: clockNow(), hold: undefined });
      d.reports.forEach((r) => {
        if (r.targetId === itemId && r.status === 'open') r.status = 'removed';
      });
      notify(d, x.sellerId, { en: 'One of your posts was removed by Village Marketplace.', ar: 'حذف سوق القرية أحد إعلاناتك.' });
      logAdmin(d, adminId, 'remove_post', itemName(x, 'en'));
    });
  },
};
