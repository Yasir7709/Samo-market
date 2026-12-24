/** Data actions for stores: orders, bookings, refunds, reviews, staff, blocks, store setup, and admin. */
import { dayKey } from '../i18n';
import {
  balanceOf, createRefund, lastFeeSaleId, DAY, dateOf, fee, findStore, freeCancelUntil, freeTimes, hhmm, isOpenNow, logAdmin, MIN, nextOpening, notify, notifyAdmins,
  quote, settlePayment, staffFree, startMs, state, storeAccepting, textOf, toMin, uid, update, updateDue,
} from './core';
import type { AreaId, DayHours, L10n, OrderLine, PayMethod, Product, Refund, Settings, Staff, Store, StoreOrder } from './types';

export const shopRepo = {
  placeOrder(storeId: string, buyerId: string, lines: OrderLine[], delivery: 'pickup' | 'delivery', payMethod: PayMethod, useCredit: boolean): string | null {
    const s = findStore(state.db, storeId);
    if (!s || !storeAccepting(s) || s.ownerId === buyerId) return null;
    const q = quote(buyerId, storeId, lines, delivery, useCredit);
    const id = uid('o');
    update((d) => {
      const st = findStore(d, storeId)!;
      const startAt = isOpenNow(st) ? Date.now() : nextOpening(st) ?? Date.now();
      const prep = Math.max(st.prepMinutes, ...lines.map((l) => st.products.find((p) => p.id === l.productId)?.prepMinutes ?? 0)) + st.busyExtra;
      const ready = new Date(startAt + prep * MIN);
      const rm = Math.ceil((ready.getHours() * 60 + ready.getMinutes()) / 15) * 15;
      const o: StoreOrder = {
        id, storeId, buyerId, kind: 'order', lines, delivery, deliveryFee: q.deliveryFee, subtotal: q.subtotal, discount: q.discount, total: q.total,
        feeRate: d.settings.storeFee, fee: fee(q.total, d.settings.storeFee), extraFee: q.extraFee, extraFeeNote: q.extraFeeNote, extraSaleId: q.extraFee ? lastFeeSaleId(d, buyerId) : undefined, creditUsed: q.creditUsed,
        charged: q.charged, status: 'new', payMethod, readyAt: hhmm(Math.min(rm, 24 * 60 - 15)), readyDay: dayKey(ready.getTime()), at: Date.now(), updatedAt: Date.now(),
      };
      d.orders.unshift(o);
      settlePayment(d, o);
      notify(d, st.ownerId, { en: `New order: ${lines.map((l) => `${l.qty} ${l.name.en}`).join(', ')}`, ar: `طلب جديد: ${lines.map((l) => `${l.qty} ${l.name.ar}`).join('، ')}` }, { screen: 'storeOrder', params: { orderId: id } });
    });
    return id;
  },
  placeBooking(storeId: string, buyerId: string, serviceId: string, day: string, time: string, staffId: string | 'any', payMethod: PayMethod, useCredit: boolean): string | null {
    const s = findStore(state.db, storeId);
    const p = s?.products.find((x) => x.id === serviceId);
    if (!s || !p || !storeAccepting(s) || s.ownerId === buyerId) return null;
    const slot = freeTimes(storeId, serviceId, day, staffId).find((x) => x.time === time);
    if (!slot) return null;
    const chosen = staffId === 'any' ? slot.staff[0] : staffId;
    const line: OrderLine = { productId: p.id, name: p.name, qty: 1, price: p.salePrice ?? p.price };
    const q = quote(buyerId, storeId, [line], 'pickup', useCredit);
    const id = uid('o');
    update((d) => {
      const st = findStore(d, storeId)!;
      const o: StoreOrder = {
        id, storeId, buyerId, kind: 'booking', lines: [line], delivery: 'pickup', deliveryFee: 0, subtotal: q.subtotal, discount: q.discount, total: q.total,
        feeRate: d.settings.storeFee, fee: fee(q.total, d.settings.storeFee), extraFee: q.extraFee, extraFeeNote: q.extraFeeNote, extraSaleId: q.extraFee ? lastFeeSaleId(d, buyerId) : undefined, creditUsed: q.creditUsed,
        charged: q.charged, status: 'new', payMethod, booking: { day, time, minutes: p.minutes ?? 30, staffId: chosen, anyStaff: staffId === 'any' }, at: Date.now(), updatedAt: Date.now(),
      };
      d.orders.unshift(o);
      settlePayment(d, o);
      const staff = st.staff.find((x) => x.id === chosen);
      notify(d, st.ownerId, { en: `New booking: ${p.name.en}, ${staff?.name}, ${day} ${time}`, ar: `حجز جديد: ${p.name.ar}، ${staff?.name}، ${day} ${time}` }, { screen: 'storeOrder', params: { orderId: id } });
    });
    return id;
  },
  /** Store: accept, ready, complete, reject/cancel (full refund), no-show (no refund). */
  setOrderStatus(orderId: string, status: StoreOrder['status'], reason?: string) {
    const o0 = state.db.orders.find((x) => x.id === orderId);
    if (!o0) return;
    update((d) => {
      const o = d.orders.find((x) => x.id === orderId)!;
      o.status = status;
      o.updatedAt = Date.now();
      const s = findStore(d, o.storeId)!;
      if (status === 'cancelled') {
        Object.assign(o, { rejectReason: reason, cancelledBy: 'store', fee: 0 });
        if (o.kind !== 'block') createRefund(d, o, o0.status === 'new' ? 'rejected' : 'store_cancelled');
      }
      if (o.kind === 'block') return;
      const names: Record<string, L10n> = {
        accepted: { en: 'accepted', ar: 'مقبول' }, ready: { en: 'ready', ar: 'جاهز' }, completed: { en: 'completed', ar: 'مكتمل' }, new: { en: 'new', ar: 'جديد' },
        cancelled: { en: 'cancelled by the store; your refund is waiting', ar: 'ألغاه المتجر؛ المبلغ المسترد بانتظارك' }, noshow: { en: 'marked as no-show (no refund)', ar: 'سُجّل كعدم حضور (بلا استرداد)' },
      };
      notify(d, o.buyerId, { en: `${s.name.en}: your ${o.kind === 'booking' ? 'booking' : 'order'} is ${names[status].en}.`, ar: `${s.name.ar}: ${o.kind === 'booking' ? 'حجزك' : 'طلبك'} ${names[status].ar}.` }, o.refundId && status === 'cancelled' ? { screen: 'refund', params: { refundId: o.refundId } } : { screen: 'orderDetail', params: { orderId } });
    });
  },
  /** Customer cancels: free before the store's cancellation time (bookings) or before food is prepared (orders). */
  buyerCancel(orderId: string): 'refund' | 'norefund' | 'no' {
    const o = state.db.orders.find((x) => x.id === orderId);
    const s = o && findStore(state.db, o.storeId);
    if (!o || !s || ['completed', 'cancelled', 'noshow'].includes(o.status)) return 'no';
    let free = false;
    if (o.booking) free = Date.now() < (freeCancelUntil(o, s) ?? 0);
    else if (o.status === 'new') free = true;
    else return 'no';
    update((d) => {
      const x = d.orders.find((y) => y.id === orderId)!;
      Object.assign(x, { status: 'cancelled', cancelledBy: 'buyer', updatedAt: Date.now() });
      if (free) createRefund(d, x, 'buyer_cancelled');
      notify(d, s.ownerId, { en: 'A customer cancelled.', ar: 'ألغى عميل.' }, { screen: 'storeOrder', params: { orderId } });
    });
    return free ? 'refund' : 'norefund';
  },
  reportProblem(orderId: string, userId: string, note: string, kind: 'not_provided' | 'return' = 'not_provided') {
    update((d) => {
      const o = d.orders.find((x) => x.id === orderId);
      if (!o || o.refundId) return;
      const r: Refund = { id: uid('rf'), orderId, userId, storeId: o.storeId, amount: o.total, reason: kind, note, status: 'requested', createdAt: Date.now() };
      d.refunds.unshift(r);
      o.refundId = r.id;
      d.reports.unshift({ id: uid('r'), kind: 'order', targetId: orderId, by: userId, reason: kind === 'return' ? 'return' : 'problem', note, at: Date.now(), status: 'open' });
      notifyAdmins(d, { en: kind === 'return' ? 'A customer asked to return a product.' : 'A customer reported a problem with an order.', ar: kind === 'return' ? 'طلب عميل إرجاع منتج.' : 'أبلغ عميل عن مشكلة في طلب.' }, { screen: 'adminRefunds' });
    });
  },
  /** Unused shop products: within 7 days, not food, only items marked "can be returned". */
  canReturn(o: StoreOrder) {
    const s = findStore(state.db, o.storeId);
    if (!s || o.kind !== 'order' || o.status !== 'completed' || o.refundId || ['bakery', 'cafe', 'restaurant'].includes(s.type)) return false;
    if (Date.now() - o.updatedAt > state.db.settings.returnDays * DAY) return false;
    return o.lines.every((l) => s.products.find((p) => p.id === l.productId)?.returnable);
  },
  chooseRefund(refundId: string, choice: 'balance' | 'card', auto = false) {
    update((d) => {
      const r = d.refunds.find((x) => x.id === refundId);
      if (!r || r.status !== 'choose') return;
      Object.assign(r, { choice, choiceAt: Date.now(), auto });
      if (choice === 'balance') {
        Object.assign(r, { status: 'balance', doneAt: Date.now() });
        d.ledger.push({ id: uid('l'), userId: r.userId, at: Date.now(), kind: 'refund', amount: -r.amount, refundId, orderId: r.orderId });
        updateDue(d, r.userId);
      } else r.status = 'card_pending';
    });
  },
  adminApproveRefund(adminId: string, refundId: string, reason: string) {
    update((d) => {
      const r = d.refunds.find((x) => x.id === refundId);
      if (!r || r.status !== 'requested') return;
      Object.assign(r, { status: 'choose', reason: r.reason === 'return' ? 'return' : 'admin', note: reason, approvedBy: adminId, createdAt: Date.now() });
      const o = d.orders.find((x) => x.id === r.orderId);
      if (o) o.fee = 0;
      notify(d, r.userId, { en: 'Your refund was approved. Choose where it goes.', ar: 'تمت الموافقة على الاسترداد. اختر وجهته.' }, { screen: 'refund', params: { refundId } });
      logAdmin(d, adminId, 'approve_refund', `${r.amount} SAR · ${reason}`);
    });
  },
  adminDenyRefund(adminId: string, refundId: string, reason: string) {
    update((d) => {
      const r = d.refunds.find((x) => x.id === refundId);
      if (!r) return;
      Object.assign(r, { status: 'denied', note: reason });
      notify(d, r.userId, { en: `Refund request not approved: ${reason}`, ar: `لم تتم الموافقة على الاسترداد: ${reason}` });
      logAdmin(d, adminId, 'deny_refund', `${r.amount} SAR · ${reason}`);
    });
  },
  adminCardRefundDone(adminId: string, refundId: string) {
    update((d) => {
      const r = d.refunds.find((x) => x.id === refundId);
      if (!r || r.status !== 'card_pending') return;
      Object.assign(r, { status: 'card_done', doneAt: Date.now() });
      logAdmin(d, adminId, 'card_refund_done', `${r.amount} SAR`);
    });
  },
  addReview(target: 'store' | 'user', targetId: string, byUserId: string, ref: string, stars: number, text: string) {
    update((d) => {
      d.reviews.unshift({ id: uid('rv'), target, targetId, byUserId, ref, stars, text: textOf(text || ' '), at: Date.now() });
      const o = d.orders.find((x) => x.id === ref);
      if (o) o.reviewed = true;
    });
  },
  canReview: (userId: string, ref: string) => !state.db.reviews.some((r) => r.ref === ref && r.byUserId === userId),
  replyReview(reviewId: string, text: string) {
    update((d) => {
      const r = d.reviews.find((x) => x.id === reviewId);
      if (r) r.reply = { text, at: Date.now() };
    });
  },

  // ---------- store setup and running ----------
  createStoreDraft(ownerId: string): string {
    const u = state.db.users.find((x) => x.id === ownerId);
    if (u?.storeId) return u.storeId;
    const id = uid('st');
    update((d) => {
      const week: Record<number, DayHours> = {};
      for (let i = 0; i < 7; i++) week[i] = { ranges: [{ from: 9 * 60, to: 22 * 60 }] };
      d.stores.push({
        id, ownerId, type: 'shop', sells: 'products', name: { en: '', ar: '' }, about: { en: '', ar: '' }, cover: 'art:bread', area: u?.area ?? 'rsi', locationText: '',
        phone: u?.phone ?? '', week, holidays: [], pickup: true, delivery: false, deliveryAreas: [], deliveryFee: 0, minOrder: d.settings.minOrder, prepMinutes: 20, busyExtra: 0,
        licence: { type: 'cr', number: '', expiry: '' }, bank: { name: '', iban: '' }, status: 'draft', cancelHours: 2, sounds: true, ownerPin: '1234', products: [], staff: [], offers: [], wizardStep: 1,
      });
      const uu = d.users.find((x) => x.id === ownerId);
      if (uu) uu.storeId = id;
    });
    return id;
  },
  updateStore(storeId: string, patch: Partial<Store>) {
    update((d) => {
      const s = findStore(d, storeId);
      if (s) Object.assign(s, patch);
    });
  },
  submitStore(storeId: string) {
    update((d) => {
      const s = findStore(d, storeId);
      if (!s) return;
      Object.assign(s, { status: 'pending', submittedAt: Date.now(), agreedAt: Date.now(), statusReason: undefined });
      notifyAdmins(d, { en: `New store to approve: ${s.name.en || s.name.ar}`, ar: `متجر جديد للموافقة: ${s.name.ar || s.name.en}` }, { screen: 'adminStores' });
    });
  },
  adminSetStoreStatus(adminId: string, storeId: string, status: Store['status'], reason?: string) {
    update((d) => {
      const s = findStore(d, storeId);
      if (!s) return;
      Object.assign(s, { status, statusReason: reason });
      if (status === 'approved') s.approvedAt = Date.now();
      const msg: Record<string, L10n> = {
        approved: { en: `${s.name.en} is approved and visible to customers.`, ar: `تمت الموافقة على ${s.name.ar} وأصبح ظاهرًا للعملاء.` },
        changes: { en: `Changes needed: ${reason ?? ''}`, ar: `تعديلات مطلوبة: ${reason ?? ''}` },
        suspended: { en: `Your store was suspended: ${reason ?? ''}`, ar: `تم إيقاف متجرك: ${reason ?? ''}` },
      };
      if (msg[status]) notify(d, s.ownerId, msg[status], { screen: 'storeHome' });
      logAdmin(d, adminId, `store_${status}`, `${s.name.en}${reason ? ' · ' + reason : ''}`);
    });
  },
  setTempClosed(storeId: string, closed: { until?: string; note?: string } | null) {
    update((d) => {
      const s = findStore(d, storeId);
      if (s) s.tempClosed = closed ?? undefined;
    });
  },
  setBusy(storeId: string, extra: number) {
    update((d) => {
      const s = findStore(d, storeId);
      if (s) s.busyExtra = extra;
    });
  },
  upsertProduct(storeId: string, p: Product) {
    update((d) => {
      const s = findStore(d, storeId);
      if (!s) return;
      const i = s.products.findIndex((x) => x.id === p.id);
      if (i >= 0) s.products[i] = p;
      else s.products.push({ ...p, order: s.products.length });
    });
  },
  duplicateProduct(storeId: string, productId: string) {
    update((d) => {
      const s = findStore(d, storeId);
      const p = s?.products.find((x) => x.id === productId);
      if (s && p) s.products.push({ ...JSON.parse(JSON.stringify(p)), id: uid('p'), name: { en: p.name.en ? p.name.en + ' (copy)' : '', ar: p.name.ar ? p.name.ar + ' (نسخة)' : '' }, order: s.products.length });
    });
  },
  deleteProduct(storeId: string, productId: string) {
    update((d) => {
      const s = findStore(d, storeId);
      if (s) s.products = s.products.filter((x) => x.id !== productId);
    });
  },
  moveProduct(storeId: string, productId: string, dir: -1 | 1) {
    update((d) => {
      const s = findStore(d, storeId);
      if (!s) return;
      const list = s.products.slice().sort((a, b) => a.order - b.order);
      const i = list.findIndex((x) => x.id === productId);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      list.forEach((p, k) => (p.order = k));
      s.products = list;
    });
  },
  newId: (p: string) => uid(p),
  upsertStaff(storeId: string, st: Staff) {
    update((d) => {
      const s = findStore(d, storeId);
      if (!s) return;
      const i = s.staff.findIndex((x) => x.id === st.id);
      if (i >= 0) s.staff[i] = st;
      else s.staff.push(st);
    });
  },
  /** Bookings that would lose their barber (removed, or a new day off / holiday). */
  affectedBookings(storeId: string, staffId: string, change: { remove?: boolean; daysOff?: number[]; holidays?: string[] }) {
    const today = dayKey(Date.now());
    return state.db.orders.filter((o) => {
      if (o.storeId !== storeId || !o.booking || o.booking.staffId !== staffId || o.booking.day < today || ['cancelled', 'completed', 'noshow'].includes(o.status)) return false;
      if (change.remove) return true;
      if (change.daysOff?.includes(dateOf(o.booking.day).getDay())) return true;
      return !!change.holidays?.includes(o.booking.day);
    });
  },
  moveBooking(orderId: string, staffId: string, day?: string, time?: string): boolean {
    const o = state.db.orders.find((x) => x.id === orderId);
    const s = o && findStore(state.db, o.storeId);
    const st = s?.staff.find((x) => x.id === staffId);
    if (!o || !o.booking || !s || !st) return false;
    const nd = day ?? o.booking.day, nt = time ?? o.booking.time;
    if (!staffFree(state.db, s, st, nd, toMin(nt), o.booking.minutes, o.id)) return false;
    update((d) => {
      const x = d.orders.find((y) => y.id === orderId)!;
      x.booking = { ...x.booking!, staffId, day: nd, time: nt, anyStaff: false };
      x.updatedAt = Date.now();
      if (x.kind === 'booking') notify(d, x.buyerId, { en: `Your booking moved: ${st.name}, ${nd} ${nt}.`, ar: `تم نقل حجزك: ${st.name}، ${nd} ${nt}.` }, { screen: 'orderDetail', params: { orderId } });
    });
    return true;
  },
  /** "+ Block time" (phone booking): no app fee; gone for customers right away. */
  blockTime(storeId: string, staffId: string, day: string, time: string, minutes: number, info: { name?: string; phone?: string; note?: string } = {}): string | null {
    const s = findStore(state.db, storeId);
    const st = s?.staff.find((x) => x.id === staffId);
    if (!s || !st || !staffFree(state.db, s, st, day, toMin(time), minutes)) return null;
    const id = uid('blk');
    update((d) => {
      d.orders.unshift({
        id, storeId, buyerId: s.ownerId, kind: 'block', lines: [], delivery: 'pickup', deliveryFee: 0, subtotal: 0, discount: 0, total: 0, feeRate: 0, fee: 0, extraFee: 0,
        creditUsed: 0, charged: 0, status: 'accepted', payMethod: 'cash', booking: { day, time, minutes, staffId }, block: info, at: Date.now(), updatedAt: Date.now(),
      });
    });
    return id;
  },
  editBlock(id: string, info: { name?: string; phone?: string; note?: string }) {
    update((d) => {
      const o = d.orders.find((x) => x.id === id);
      if (o && o.kind === 'block') o.block = info;
    });
  },
  deleteBlock(id: string) {
    update((d) => {
      d.orders = d.orders.filter((x) => !(x.id === id && x.kind === 'block'));
    });
  },
  upsertOffer(storeId: string, offer: Store['offers'][number]) {
    update((d) => {
      const s = findStore(d, storeId);
      if (!s) return;
      const i = s.offers.findIndex((x) => x.id === offer.id);
      if (i >= 0) s.offers[i] = offer;
      else s.offers.push(offer);
    });
  },

  // ---------- admin ----------
  adminDismissReport(adminId: string, reportId: string) {
    update((d) => {
      const r = d.reports.find((x) => x.id === reportId);
      if (r) r.status = 'dismissed';
      logAdmin(d, adminId, 'dismiss_report', reportId);
    });
  },
  adminSuspendUser(adminId: string, userId: string, reason: string | null) {
    update((d) => {
      const u = d.users.find((x) => x.id === userId);
      if (!u) return;
      u.suspended = reason ? { reason, at: Date.now() } : undefined;
      logAdmin(d, adminId, reason ? 'suspend_user' : 'unsuspend_user', `${u.name}${reason ? ' · ' + reason : ''}`);
    });
  },
  adminSetSettings(adminId: string, s: Partial<Settings>) {
    update((d) => {
      d.settings = { ...d.settings, ...s };
      logAdmin(d, adminId, 'settings', Object.entries(s).map(([k, v]) => `${k}=${Array.isArray(v) ? 'list' : v}`).join(', '));
    });
  },
  setSettings(s: Partial<Settings>) {
    update((d) => {
      d.settings = { ...d.settings, ...s };
    });
  },
  adminAnnounce(adminId: string, area: AreaId | 'all', text: L10n) {
    update((d) => {
      d.announcements.unshift({ id: uid('an'), area, text, at: Date.now() });
      d.users.filter((u) => !u.deleted && (area === 'all' || u.area === area)).forEach((u) => notify(d, u.id, text));
      logAdmin(d, adminId, 'announce', `${area}: ${text.en}`);
    });
  },
  cachedTranslation: (key: string) => state.db.translations[key],
  saveTranslation(key: string, text: string) {
    if (state.db.translations[key] === text) return;
    update((d) => {
      d.translations[key] = text;
    });
  },

  /** Refund choices (card after 3 days), unanswered orders, buyer confirmations, booking and balance reminders. */
  runChecks() {
    const now = Date.now();
    const st = state.db.settings;
    const unanswered = (o: StoreOrder) => o.kind !== 'block' && o.status === 'new' && now - o.at > st.answerMinutes * MIN && !(o.booking && startMs(o.booking.day, o.booking.time) > now + 3600 * 1000);
    const dueReminder = (o: StoreOrder) => o.kind === 'booking' && !!o.booking && !o.reminded && ['new', 'accepted'].includes(o.status) && startMs(o.booking.day, o.booking.time) - now <= 2 * 3600 * 1000 && startMs(o.booking.day, o.booking.time) > now;
    const db = state.db;
    const late = db.sales.some((s) => s.buyerStatus === 'pending' && now - s.at > st.confirmDays * DAY);
    const remind = Object.keys(db.dueSince).some((u) => {
      const days = (now - db.dueSince[u]) / DAY;
      const sent = db.reminded[u] ?? [];
      return (days >= 3 && !sent.includes(3)) || (days >= 7 && !sent.includes(7));
    });
    const refundsLate = db.refunds.some((r) => r.status === 'choose' && now - r.createdAt > st.refundChoiceDays * DAY);
    if (!late && !remind && !refundsLate && !db.orders.some(unanswered) && !db.orders.some(dueReminder)) return;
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
            notify(d, u, { en: `A friendly reminder: you owe SAR ${bal}. Please pay when you can.`, ar: `تذكير لطيف: عليك ${bal} ريال. نرجو الدفع عندما يناسبك.` }, { screen: 'balance' });
          }
        }
      });
      d.refunds.forEach((r) => {
        if (r.status === 'choose' && now - r.createdAt > d.settings.refundChoiceDays * DAY) Object.assign(r, { status: 'card_pending', choice: 'card', choiceAt: now, auto: true });
      });
      d.orders.forEach((o) => {
        if (unanswered(o)) {
          Object.assign(o, { status: 'cancelled', cancelledBy: 'system' });
          createRefund(d, o, 'no_answer');
        }
        if (dueReminder(o)) {
          o.reminded = true;
          const s = findStore(d, o.storeId);
          notify(d, o.buyerId, { en: `Reminder: your booking at ${s?.name.en} is at ${o.booking!.time}.`, ar: `تذكير: حجزك في ${s?.name.ar} الساعة ${o.booking!.time}.` }, { screen: 'orderDetail', params: { orderId: o.id } });
        }
      });
    });
  },
};
