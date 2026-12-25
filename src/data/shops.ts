/** Data actions for stores: orders, bookings, refunds, reviews, staff, blocks, store setup, and admin. */
import { blockedWith } from './privacy';
import { hasContactInfo } from './contact';
import { clock, clockNow } from '../core/clock';
import { capturePayment, captureTime, HOLD_MAX_DAYS, holdPayment, isHeld, LOCK_MINUTES, payAgain, releasePayment, returnMoney, reversePayment } from './payments';
import { dayKey } from '../i18n';
import {
  balanceOf, createRefund, lastFeeSaleId, DAY, dateOf, fee, findStore, freeCancelUntil, freeTimes, hhmm, isOpenNow, logAdmin, MIN, nextOpening, notify, notifyAdmins,
  quote, staffFree, startMs, state, storeAccepting, textOf, toMin, uid, update, updateDue,
} from './core';
import type { AreaId, CardType, DB, DayHours, Discount, Paper, L10n, OrderLine, PayMethod, Product, Refund, Settings, Staff, Store, StoreOrder } from './types';
import { addSar } from './fees';
import { marketRepo } from './market';
import { expiredRequired, PAPER_NAMES, paperFor, papersAllOk, requiredPapers } from './papers';
import { listPriceOf, moveStock, stockProblem, unitPriceOf } from './menu';

/** Cancelled, rejected or unanswered orders give their stock back (once). */
function giveBackStock(d: DB, o: StoreOrder) {
  if (o.kind !== 'order' || !o.stockTaken) return;
  const st = findStore(d, o.storeId);
  if (st) moveStock(st.products, o.lines, 1);
  o.stockTaken = false;
}
/** Card behind a payment when none was chosen (demo): mada for mada, Visa otherwise. */
const defaultCard = (m: PayMethod): CardType => (m === 'mada' ? 'mada' : 'visa');

export const shopRepo = {
  /** Food and product orders: the money is held now and taken when the store accepts. The store must answer in time while open. */
  placeOrder(storeId: string, buyerId: string, lines: OrderLine[], delivery: 'pickup' | 'delivery', payMethod: PayMethod, useCredit: boolean, cardType?: CardType): string | null {
    const s = findStore(state.db, storeId);
    if (!s || !storeAccepting(s) || s.ownerId === buyerId || !lines.length) return null;
    const q = quote(buyerId, storeId, lines, delivery, useCredit);
    if (q.belowMin > 0) return null; // minimum order (SAR 5)
    if (stockProblem(s.products, lines)) return null; // stock changed: take no money
    const id = uid('o');
    update((d) => {
      const st = findStore(d, storeId)!;
      const startAt = isOpenNow(st) ? clockNow() : nextOpening(st) ?? clockNow();
      const prep = Math.max(st.prepMinutes, ...lines.map((l) => st.products.find((p) => p.id === l.productId)?.prepMinutes ?? 0)) + st.busyExtra;
      const ready = new Date(startAt + prep * MIN);
      const rm = Math.ceil((ready.getHours() * 60 + ready.getMinutes()) / 15) * 15;
      const o: StoreOrder = {
        id, storeId, buyerId, kind: 'order', lines, delivery, deliveryFee: q.deliveryFee, subtotal: q.subtotal, discount: q.discount, total: q.total,
        feeRate: d.settings.storeFee, fee: fee(q.total, d.settings.storeFee), extraFee: q.extraFee, extraFeeNote: q.extraFeeNote, extraSaleId: q.extraFee ? lastFeeSaleId(d, buyerId) : undefined, creditUsed: q.creditUsed,
        smallFee: q.smallFee, cardType: cardType ?? defaultCard(payMethod), charged: q.charged, status: 'new', payMethod, readyAt: hhmm(Math.min(rm, 24 * 60 - 15)), readyDay: dayKey(ready.getTime()), at: clockNow(), updatedAt: clockNow(),
        answerBy: startAt + d.settings.answerMinutes * MIN, nudged: [],
      };
      d.orders.unshift(o);
      moveStock(st.products, lines, -1); // two people can never buy the last item
      o.stockTaken = true;
      holdPayment(d, o);
      notify(d, st.ownerId, { en: `New order: ${lines.map((l) => `${l.qty} ${l.name.en}`).join(', ')}. Accept or reject within ${d.settings.answerMinutes} minutes.`, ar: `طلب جديد: ${lines.map((l) => `${l.qty} ${l.name.ar}`).join('، ')}. اقبله أو ارفضه خلال ${d.settings.answerMinutes} دقائق.` }, { screen: 'storeOrder', params: { orderId: id } });
    });
    return id;
  },

  // ---------- booking times reserved while paying ----------
  /** Reserve a time for one barber for 5 minutes while the customer is on the payment page. "Any available" picks one real barber. */
  lockSlot(storeId: string, serviceId: string, day: string, time: string, staffId: string | 'any', userId: string): { lockId: string; staffId: string } | null {
    const s = findStore(state.db, storeId);
    const p = s?.products.find((x) => x.id === serviceId);
    if (!s || !p) return null;
    update((d) => {
      d.locks = (d.locks ?? []).filter((l) => l.until > clockNow() && l.userId !== userId);
    });
    const slot = freeTimes(storeId, serviceId, day, staffId).find((x) => x.time === time);
    if (!slot) return null;
    const chosen = staffId === 'any' ? slot.staff[0] : staffId;
    const lockId = uid('lk');
    update((d) => {
      (d.locks = d.locks ?? []).push({ id: lockId, storeId, staffId: chosen, day, time, minutes: p.minutes ?? 30, userId, until: clockNow() + LOCK_MINUTES * MIN });
    });
    return { lockId, staffId: chosen };
  },
  releaseLock(lockId: string) {
    if (!(state.db.locks ?? []).some((l) => l.id === lockId)) return;
    update((d) => {
      d.locks = (d.locks ?? []).filter((l) => l.id !== lockId);
    });
  },
  lockAlive: (lockId: string) => (state.db.locks ?? []).some((l) => l.id === lockId && l.until > clockNow()),
  /** The nearest free times for this service (to offer when a time was just taken). */
  nearestFree(storeId: string, serviceId: string, staffId: string | 'any', day: string, n = 4): { day: string; time: string }[] {
    const out: { day: string; time: string }[] = [];
    for (let i = 0; i < 10 && out.length < n; i++) {
      const dk = dayKey(dateOf(day).getTime() + i * DAY + 12 * 3600 * 1000);
      for (const x of freeTimes(storeId, serviceId, dk, staffId)) {
        if (out.length < n) out.push({ day: dk, time: x.time });
      }
    }
    return out;
  },
  /**
   * Bookings are confirmed at once (no Accept). The money is held now and taken when free cancellation ends.
   * The time is checked again at the moment of payment: if it was just taken, nothing is held.
   */
  placeBooking(storeId: string, buyerId: string, serviceId: string, day: string, time: string, staffId: string | 'any', payMethod: PayMethod, useCredit: boolean, lockId?: string, cardType?: CardType): string | null {
    const s = findStore(state.db, storeId);
    const p = s?.products.find((x) => x.id === serviceId);
    if (!s || !p || !storeAccepting(s) || s.ownerId === buyerId) return null;
    const minutes = p.minutes ?? 30;
    if (startMs(day, time) > clockNow() + (state.db.settings.bookDaysAhead ?? HOLD_MAX_DAYS) * DAY) return null;
    const team = s.staff.filter((st) => !st.removed && !st.paused && (staffId === 'any' || st.id === staffId) && (!st.serviceIds.length || st.serviceIds.includes(serviceId)));
    const chosen = team.find((st) => staffFree(state.db, s, st, day, toMin(time), minutes, lockId) && startMs(day, time) > clockNow());
    if (!chosen) return null;
    const now = unitPriceOf(p, {});
    const list = listPriceOf(p, {});
    const line: OrderLine = { productId: p.id, name: p.name, qty: 1, price: now, listPrice: now !== list ? list : undefined };
    const q = quote(buyerId, storeId, [line], 'pickup', useCredit);
    if (q.belowMin > 0) return null; // minimum booking (SAR 5)
    const id = uid('o');
    update((d) => {
      const st = findStore(d, storeId)!;
      const o: StoreOrder = {
        id, storeId, buyerId, kind: 'booking', lines: [line], delivery: 'pickup', deliveryFee: 0, subtotal: q.subtotal, discount: q.discount, total: q.total,
        feeRate: d.settings.storeFee, fee: fee(q.total, d.settings.storeFee), extraFee: q.extraFee, extraFeeNote: q.extraFeeNote, extraSaleId: q.extraFee ? lastFeeSaleId(d, buyerId) : undefined, creditUsed: q.creditUsed,
        smallFee: q.smallFee, cardType: cardType ?? defaultCard(payMethod), charged: q.charged, status: 'accepted', payMethod, booking: { day, time, minutes, staffId: chosen.id, anyStaff: staffId === 'any' }, at: clockNow(), updatedAt: clockNow(),
      };
      d.orders.unshift(o);
      d.locks = (d.locks ?? []).filter((l) => l.id !== lockId);
      holdPayment(d, o);
      notify(d, st.ownerId, { en: `New booking (confirmed): ${p.name.en}, ${chosen.name}, ${day} ${time}`, ar: `حجز جديد (مؤكد): ${p.name.ar}، ${chosen.nameAr || chosen.name}، ${day} ${time}` }, { screen: 'storeOrder', params: { orderId: id } });
    });
    return id;
  },
  /** Store: accept (takes the money), ready, complete, reject/cancel (hold released, or a full refund once taken), no-show (no refund). */
  setOrderStatus(orderId: string, status: StoreOrder['status'], reason?: string) {
    const o0 = state.db.orders.find((x) => x.id === orderId);
    if (!o0) return;
    update((d) => {
      const o = d.orders.find((x) => x.id === orderId)!;
      o.status = status;
      o.updatedAt = clockNow();
      const s = findStore(d, o.storeId)!;
      if (status === 'accepted' && o.kind === 'order') capturePayment(d, o);
      if ((status === 'completed' || status === 'noshow') && o.pay?.state === 'held') capturePayment(d, o);
      if (status === 'cancelled') {
        Object.assign(o, { rejectReason: reason, cancelledBy: 'store', fee: 0, proposal: undefined });
        if (o.kind !== 'block') returnMoney(d, o, o0.status === 'new' ? 'rejected' : 'store_cancelled');
        giveBackStock(d, o);
      }
      if (o.kind === 'block') return;
      const names: Record<string, L10n> = {
        accepted: { en: 'accepted', ar: 'مقبول' }, ready: { en: 'ready', ar: 'جاهز' }, completed: { en: 'completed', ar: 'مكتمل' }, new: { en: 'new', ar: 'جديد' },
        cancelled: o.refundId ? { en: 'cancelled by the store; your full refund is waiting', ar: 'ألغاه المتجر؛ استردادك الكامل بانتظارك' } : { en: 'cancelled by the store; we did not take your money', ar: 'ألغاه المتجر؛ لم نأخذ أي مبلغ' },
        noshow: { en: 'marked as no-show (no refund)', ar: 'سُجّل كعدم حضور (بلا استرداد)' },
      };
      notify(d, o.buyerId, { en: `${s.name.en}: your ${o.kind === 'booking' ? 'booking' : 'order'} is ${names[status].en}.`, ar: `${s.name.ar}: ${o.kind === 'booking' ? 'حجزك' : 'طلبك'} ${names[status].ar}.` }, o.refundId && status === 'cancelled' ? { screen: 'refund', params: { refundId: o.refundId } } : { screen: 'orderDetail', params: { orderId } });
    });
  },
  /** Store sends a discount with its licence; it shows only after Admin approves it. */
  submitDiscount(storeId: string, disc: Omit<Discount, 'id' | 'status' | 'createdAt'>): string {
    const id = uid('dc');
    update((d) => {
      const st = findStore(d, storeId);
      if (!st) return;
      (st.discounts = st.discounts ?? []).unshift({ ...disc, id, status: 'pending', createdAt: clockNow() });
      notifyAdmins(d, { en: `Discount to approve: ${st.name.en}`, ar: `خصم بانتظار الموافقة: ${st.name.ar}` }, { screen: 'adminStores' });
    });
    return id;
  },
  /** Admin approves (the discount runs on its dates and ends by itself) or rejects with a reason. */
  adminDecideDiscount(adminId: string, storeId: string, discId: string, approve: boolean, reason?: string) {
    update((d) => {
      const st = findStore(d, storeId);
      const disc = st?.discounts?.find((x) => x.id === discId);
      if (!st || !disc) return;
      Object.assign(disc, { status: approve ? 'approved' : 'rejected', reason, decidedBy: adminId, decidedAt: clockNow() });
      if (approve) {
        for (const p of st.products) {
          if (disc.productIds.length && !disc.productIds.includes(p.id)) continue;
          p.sale = { id: disc.id, kind: disc.kind, value: disc.value, start: disc.start, end: disc.end < disc.licence.to ? disc.end : disc.licence.to, base: p.salePrice ?? p.price };
        }
      }
      notify(d, st.ownerId, approve ? { en: 'Your discount was approved.', ar: 'تمت الموافقة على خصمك.' } : { en: `Your discount was not approved: ${reason ?? ''}`, ar: `لم تتم الموافقة على خصمك: ${reason ?? ''}` }, { screen: 'offers' });
      logAdmin(d, adminId, approve ? 'approve_discount' : 'reject_discount', `${st.name.en} · ${disc.kind === 'pct' ? disc.value + '%' : 'SAR ' + disc.value}`);
    });
  },
  /** Store adds or fixes a paper. A fixed paper waits for Admin again. */
  savePaper(storeId: string, kind: Paper['kind'], who: string | undefined, patch: Partial<Paper>) {
    update((d) => {
      const st = findStore(d, storeId);
      if (!st) return;
      const list = (st.papers = st.papers ?? []);
      let p = list.find((x) => x.kind === kind && (x.who ?? '') === (who ?? ''));
      if (!p) list.push((p = { id: uid('pp'), kind, who }));
      Object.assign(p, patch, { review: undefined, reason: undefined, viewedAt: undefined, warned: patch.expiry ? [] : p.warned });
    });
  },
  /** Admin opened a paper (needed before marking it OK). */
  adminViewPaper(storeId: string, paperId: string) {
    update((d) => {
      const p = findStore(d, storeId)?.papers?.find((x) => x.id === paperId);
      if (p && !p.viewedAt) p.viewedAt = clockNow();
    });
  },
  /** Admin: "OK" (only after opening it) or "Needs change" with a reason. */
  adminReviewPaper(adminId: string, storeId: string, paperId: string, review: 'ok' | 'change', reason?: string): boolean {
    const p = findStore(state.db, storeId)?.papers?.find((x) => x.id === paperId);
    if (!p || (review === 'ok' && !p.viewedAt)) return false;
    update((d) => {
      const st = findStore(d, storeId)!;
      const x = st.papers!.find((y) => y.id === paperId)!;
      Object.assign(x, { review, reason: review === 'change' ? reason : undefined });
      (st.reviewLog = st.reviewLog ?? []).unshift({ at: clockNow(), by: adminId, action: review === 'ok' ? 'paper_ok' : 'paper_change', note: `${x.kind}${x.who ? ' · ' + x.who : ''}${reason ? ' · ' + reason : ''}` });
    });
    return true;
  },
  /** Admin: approve (all required papers OK), ask for changes (sends the list), reject or pause, with a record. */
  adminDecideStore(adminId: string, storeId: string, action: 'approved' | 'changes' | 'rejected' | 'suspended', note?: string): boolean {
    const st0 = findStore(state.db, storeId);
    if (!st0) return false;
    if (action === 'approved' && st0.status !== 'suspended' && !papersAllOk(st0, state.db.settings)) return false;
    shopRepo.adminSetStoreStatus(adminId, storeId, action, note);
    update((d) => {
      const st = findStore(d, storeId)!;
      (st.reviewLog = st.reviewLog ?? []).unshift({ at: clockNow(), by: adminId, action, note });
    });
    return true;
  },
  /** Returned items go back into stock only when the store confirms. */
  restockOrder(orderId: string) {
    update((d) => {
      const o = d.orders.find((x) => x.id === orderId);
      const st = o && findStore(d, o.storeId);
      if (!o || !st || o.restocked) return;
      moveStock(st.products, o.lines, 1);
      o.restocked = true;
    });
  },
  /** The store opened a new order: the ringing and the top message stop for it. */
  markOpened(orderId: string) {
    const o = state.db.orders.find((x) => x.id === orderId);
    if (!o || o.openedAt || o.status !== 'new') return;
    update((d) => {
      const x = d.orders.find((y) => y.id === orderId);
      if (x) x.openedAt = clockNow();
    });
  },
  /** Store offers another time; the customer must agree (or gets all the money back). Within 10 days of the payment. */
  proposeTime(orderId: string, staffId: string, day: string, time: string): boolean {
    const o = state.db.orders.find((x) => x.id === orderId);
    const s = o && findStore(state.db, o.storeId);
    const st = s?.staff.find((x) => x.id === staffId);
    if (!o || !o.booking || !s || !st) return false;
    const limit = (o.pay?.heldAt ?? o.at) + HOLD_MAX_DAYS * DAY;
    if (startMs(day, time) > limit || !staffFree(state.db, s, st, day, toMin(time), o.booking.minutes, o.id)) return false;
    update((d) => {
      const x = d.orders.find((y) => y.id === orderId)!;
      x.proposal = { staffId, day, time, at: clockNow() };
      notify(d, x.buyerId, { en: `${s.name.en} offers another time: ${st.name}, ${day} ${time}. Agree, or get all your money back.`, ar: `يقترح ${s.name.ar} وقتًا آخر: ${st.nameAr || st.name}، ${day} ${time}. وافق أو استرد كامل المبلغ.` }, { screen: 'orderDetail', params: { orderId } });
    });
    return true;
  },
  /** Customer answers the store's new time. No → cancelled with all the money back. */
  answerProposal(orderId: string, agree: boolean): boolean {
    const o = state.db.orders.find((x) => x.id === orderId);
    if (!o?.proposal || !o.booking) return false;
    const pr = o.proposal;
    const s = findStore(state.db, o.storeId)!;
    const st = s.staff.find((x) => x.id === pr.staffId);
    if (agree && (!st || !staffFree(state.db, s, st, pr.day, toMin(pr.time), o.booking.minutes, o.id))) return false;
    update((d) => {
      const x = d.orders.find((y) => y.id === orderId)!;
      x.proposal = undefined;
      x.updatedAt = clockNow();
      if (agree) {
        x.booking = { ...x.booking!, staffId: pr.staffId, day: pr.day, time: pr.time, anyStaff: false };
        if (x.pay && isHeld(x)) {
          x.pay.captureAt = captureTime(d, x);
          if ((x.pay.captureAt ?? 0) <= clockNow()) capturePayment(d, x);
        }
        notify(d, s.ownerId, { en: `The customer agreed to the new time: ${pr.day} ${pr.time}.`, ar: `وافق العميل على الوقت الجديد: ${pr.day} ${pr.time}.` }, { screen: 'storeOrder', params: { orderId } });
      } else {
        Object.assign(x, { status: 'cancelled', cancelledBy: 'store', fee: 0 });
        returnMoney(d, x, 'store_cancelled');
        notify(d, s.ownerId, { en: 'The customer did not agree to the new time. The booking was cancelled with all the money back.', ar: 'لم يوافق العميل على الوقت الجديد. أُلغي الحجز مع إعادة كامل المبلغ.' }, { screen: 'storeOrder', params: { orderId } });
      }
    });
    return true;
  },
  /** After a failed "take the money": the customer pays again. */
  payAgain(orderId: string) {
    update((d) => {
      const o = d.orders.find((x) => x.id === orderId);
      if (o) payAgain(d, o);
    });
  },
  /**
   * Customer cancels. While the money is only held (bookings before free cancellation ends, orders before the store
   * accepts): the hold is released and the time opens again. After the money is taken: the normal rules.
   */
  buyerCancel(orderId: string): 'released' | 'refund' | 'norefund' | 'no' {
    const o = state.db.orders.find((x) => x.id === orderId);
    const s = o && findStore(state.db, o.storeId);
    if (!o || !s || ['completed', 'cancelled', 'noshow'].includes(o.status)) return 'no';
    const held = isHeld(o);
    let free = false;
    if (held) free = true;
    else if (o.booking) free = clockNow() < (freeCancelUntil(o, s) ?? 0);
    else if (o.status === 'new') free = true;
    else return 'no';
    update((d) => {
      const x = d.orders.find((y) => y.id === orderId)!;
      Object.assign(x, { status: 'cancelled', cancelledBy: 'buyer', updatedAt: clockNow(), proposal: undefined });
      if (free) returnMoney(d, x, 'buyer_cancelled');
      giveBackStock(d, x);
      notify(d, s.ownerId, { en: 'A customer cancelled. The time is free again.', ar: 'ألغى عميل. الوقت متاح مرة أخرى.' }, { screen: 'storeOrder', params: { orderId } });
    });
    return held ? 'released' : free ? 'refund' : 'norefund';
  },
  /** Demo: move time forward (Admin), then run the checks that would have happened. */
  moveTime(ms: number) {
    clock.set(ms === 0 ? 0 : clock.offset() + ms);
    update((d) => {
      d.clockOffset = clock.offset();
    });
    shopRepo.runChecks();
    marketRepo.runMarketChecks();
  },
  reportProblem(orderId: string, userId: string, note: string, kind: 'not_provided' | 'return' = 'not_provided') {
    update((d) => {
      const o = d.orders.find((x) => x.id === orderId);
      if (!o || o.refundId) return;
      const r: Refund = { id: uid('rf'), orderId, userId, storeId: o.storeId, amount: addSar(o.total, o.smallFee ?? 0), reason: kind, note, status: 'requested', createdAt: clockNow() };
      d.refunds.unshift(r);
      o.refundId = r.id;
      d.reports.unshift({ id: uid('r'), kind: 'order', targetId: orderId, by: userId, reason: kind === 'return' ? 'return' : 'problem', note, at: clockNow(), status: 'open' });
      notifyAdmins(d, { en: kind === 'return' ? 'A customer asked to return a product.' : 'A customer reported a problem with an order.', ar: kind === 'return' ? 'طلب عميل إرجاع منتج.' : 'أبلغ عميل عن مشكلة في طلب.' }, { screen: 'adminRefunds' });
    });
  },
  /** Unused shop products: within 7 days, not food, only items marked "can be returned". */
  canReturn(o: StoreOrder) {
    const s = findStore(state.db, o.storeId);
    if (!s || o.kind !== 'order' || o.status !== 'completed' || o.refundId || ['bakery', 'cafe', 'restaurant'].includes(s.type)) return false;
    if (clockNow() - o.updatedAt > state.db.settings.returnDays * DAY) return false;
    return o.lines.every((l) => s.products.find((p) => p.id === l.productId)?.returnable);
  },
  chooseRefund(refundId: string, choice: 'balance' | 'card', auto = false) {
    update((d) => {
      const r = d.refunds.find((x) => x.id === refundId);
      if (!r || r.status !== 'choose') return;
      Object.assign(r, { choice, choiceAt: clockNow(), auto });
      if (choice === 'balance') {
        Object.assign(r, { status: 'balance', doneAt: clockNow() });
        d.ledger.push({ id: uid('l'), userId: r.userId, at: clockNow(), kind: 'refund', amount: -r.amount, refundId, orderId: r.orderId });
        updateDue(d, r.userId);
      } else r.status = 'card_pending';
    });
  },
  adminApproveRefund(adminId: string, refundId: string, reason: string) {
    update((d) => {
      const r = d.refunds.find((x) => x.id === refundId);
      if (!r || r.status !== 'requested') return;
      Object.assign(r, { status: 'choose', reason: r.reason === 'return' ? 'return' : 'admin', note: reason, approvedBy: adminId, createdAt: clockNow() });
      const o = d.orders.find((x) => x.id === r.orderId);
      if (o) o.fee = 0;
      if (o && reversePayment(d, o)) Object.assign(r, { status: 'card_done', choice: 'card', choiceAt: clockNow(), doneAt: clockNow(), note: `${reason} · reversed in full` });
      else if (o?.pay) o.pay.state = 'refunded';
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
      Object.assign(r, { status: 'card_done', doneAt: clockNow() });
      logAdmin(d, adminId, 'card_refund_done', `${r.amount} SAR`);
    });
  },
  addReview(target: 'store' | 'user', targetId: string, byUserId: string, ref: string, stars: number, text: string) {
    if (target === 'user' && blockedWith(state.db, byUserId, targetId)) return;
    if (target === 'user' && hasContactInfo(text)) return; // no phone numbers, emails or links in ratings
    update((d) => {
      d.reviews.unshift({ id: uid('rv'), target, targetId, byUserId, ref, stars, text: textOf(text || ' '), at: clockNow() });
      const o = d.orders.find((x) => x.id === ref);
      if (o) o.reviewed = true;
    });
  },
  canReview: (userId: string, ref: string) => !state.db.reviews.some((r) => r.ref === ref && r.byUserId === userId),
  replyReview(reviewId: string, text: string) {
    update((d) => {
      const r = d.reviews.find((x) => x.id === reviewId);
      if (r) r.reply = { text, at: clockNow() };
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
      Object.assign(s, { status: 'pending', submittedAt: clockNow(), agreedAt: clockNow(), statusReason: undefined });
      notifyAdmins(d, { en: `New store to approve: ${s.name.en || s.name.ar}`, ar: `متجر جديد للموافقة: ${s.name.ar || s.name.en}` }, { screen: 'adminStores' });
    });
  },
  adminSetStoreStatus(adminId: string, storeId: string, status: Store['status'], reason?: string) {
    update((d) => {
      const s = findStore(d, storeId);
      if (!s) return;
      Object.assign(s, { status, statusReason: reason });
      if (status === 'approved') s.approvedAt = clockNow();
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
    const today = dayKey(clockNow());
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
      x.updatedAt = clockNow();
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
        creditUsed: 0, charged: 0, status: 'accepted', payMethod: 'cash', booking: { day, time, minutes, staffId }, block: info, at: clockNow(), updatedAt: clockNow(),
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
      u.suspended = reason ? { reason, at: clockNow() } : undefined;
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
      d.announcements.unshift({ id: uid('an'), area, text, at: clockNow() });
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

  /**
   * Runs every second: take money when free cancellation ends, cancel unanswered orders (hold released),
   * remind the store after 2 and 5 minutes, retry failed releases, refund choices (card after 3 days),
   * buyer confirmations, booking and balance reminders, and drop expired payment-page reservations.
   */
  runChecks() {
    const now = clockNow();
    const st = state.db.settings;
    const unanswered = (o: StoreOrder) => o.kind === 'order' && o.status === 'new' && now > (o.answerBy ?? o.at + st.answerMinutes * MIN);
    const nudge = (o: StoreOrder) => o.kind === 'order' && o.status === 'new' && [2, 5].some((m) => now >= (o.answerBy ?? o.at + st.answerMinutes * MIN) - st.answerMinutes * MIN + m * MIN && !(o.nudged ?? []).includes(m));
    const captureDue = (o: StoreOrder) => o.kind === 'booking' && o.pay?.state === 'held' && o.status === 'accepted' && (o.pay.captureAt ?? Infinity) <= now;
    const releaseRetry = (o: StoreOrder) => !!o.pay?.releasePending && isHeld(o);
    const dueReminder = (o: StoreOrder) => o.kind === 'booking' && !!o.booking && !o.reminded && ['new', 'accepted'].includes(o.status) && startMs(o.booking.day, o.booking.time) - now <= 2 * 3600 * 1000 && startMs(o.booking.day, o.booking.time) > now;
    const db = state.db;
    const late = db.sales.some((s) => s.buyerStatus === 'pending' && now - s.at > st.confirmDays * DAY);
    const remind = Object.keys(db.dueSince).some((u) => {
      const days = (now - db.dueSince[u]) / DAY;
      const sent = db.reminded[u] ?? [];
      return (days >= 3 && !sent.includes(3)) || (days >= 7 && !sent.includes(7));
    });
    const refundsLate = db.refunds.some((r) => r.status === 'choose' && now - r.createdAt > st.refundChoiceDays * DAY);
    const oldLocks = (db.locks ?? []).some((l) => l.until <= now);
    const today0 = dayKey(now);
    const warnDays = (p: Paper) => (p.expiry ? Math.ceil((dateOf(p.expiry).getTime() - dateOf(today0).getTime()) / DAY) : 999);
    const paperDue = db.stores.some((st) => st.status === 'approved' && (st.papers ?? []).some((p) => (warnDays(p) <= 30 && !(p.warned ?? []).includes(30)) || (warnDays(p) <= 7 && !(p.warned ?? []).includes(7)) || (warnDays(p) <= 0 && !(p.warned ?? []).includes(0))));
    if (!late && !remind && !refundsLate && !oldLocks && !paperDue && !db.orders.some((o) => unanswered(o) || nudge(o) || captureDue(o) || releaseRetry(o) || dueReminder(o))) return;
    update((d) => {
      d.locks = (d.locks ?? []).filter((l) => l.until > now);
      d.stores.forEach((st) => {
        if (st.status !== 'approved') return;
        for (const p of st.papers ?? []) {
          const left = warnDays(p);
          const w = (p.warned = p.warned ?? []);
          const name = PAPER_NAMES[p.kind];
          if (left <= 0 && !w.includes(0)) {
            w.push(0, 7, 30);
            notify(d, st.ownerId, { en: `${name.en} expired. New orders are paused until you renew it. Existing orders continue.`, ar: `انتهت ${name.ar}. أُوقفت الطلبات الجديدة حتى تجددها. الطلبات الحالية مستمرة.` }, { screen: 'wizard' });
          } else if (left <= 7 && !w.includes(7)) {
            w.push(7, 30);
            notify(d, st.ownerId, { en: `${name.en} expires in ${left} days. Please renew it.`, ar: `تنتهي ${name.ar} خلال ${left} أيام. يرجى تجديدها.` }, { screen: 'wizard' });
          } else if (left <= 30 && !w.includes(30)) {
            w.push(30);
            notify(d, st.ownerId, { en: `${name.en} expires in ${left} days. Please renew it.`, ar: `تنتهي ${name.ar} خلال ${left} يومًا. يرجى تجديدها.` }, { screen: 'wizard' });
          }
        }
      });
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
          Object.assign(o, { status: 'cancelled', cancelledBy: 'system', fee: 0 });
          const s = findStore(d, o.storeId);
          returnMoney(d, o, 'no_answer');
          giveBackStock(d, o);
          if (s) notify(d, s.ownerId, { en: 'An order was cancelled because nobody answered in time.', ar: 'أُلغي طلب لأنه لم يُرد عليه في الوقت المحدد.' }, { screen: 'storeOrder', params: { orderId: o.id } });
        } else if (nudge(o)) {
          const s = findStore(d, o.storeId);
          for (const m of [2, 5]) if (now >= (o.answerBy ?? o.at) - d.settings.answerMinutes * MIN + m * MIN && !(o.nudged ?? []).includes(m)) (o.nudged = o.nudged ?? []).push(m);
          if (s) notify(d, s.ownerId, { en: `Reminder: a new order is waiting. Accept or reject it.`, ar: 'تذكير: طلب جديد بانتظارك. اقبله أو ارفضه.' }, { screen: 'storeOrder', params: { orderId: o.id } });
        }
        if (captureDue(o)) capturePayment(d, o);
        if (releaseRetry(o)) releasePayment(d, o);
        if (dueReminder(o)) {
          o.reminded = true;
          const s = findStore(d, o.storeId);
          notify(d, o.buyerId, { en: `Reminder: your booking at ${s?.name.en} is at ${o.booking!.time}.`, ar: `تذكير: حجزك في ${s?.name.ar} الساعة ${o.booking!.time}.` }, { screen: 'orderDetail', params: { orderId: o.id } });
        }
      });
    });
  },
};
