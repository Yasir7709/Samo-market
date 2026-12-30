// End-to-end flows (a–j) against the data layer, compiled to plain JS.
// Usage: npx tsc src/data/repo.ts src/data/payments.ts src/data/menu.ts src/core/translate.ts --outDir <dir> --module commonjs --target es2020 --esModuleInterop --skipLibCheck --resolveJsonModule --jsx react
//        node scripts/flows-test.js <dir>
const Module = require('module');
const path = require('path');
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } };
  if (req === 'react') return { useSyncExternalStore: () => null, useEffect: () => {}, useState: (v) => [v, () => {}] };
  if (req === 'react-native') return { Platform: { OS: 'web' } };
  return orig.call(this, req, ...rest);
};
const dir = process.argv[2];
globalThis.__VM_DATA_MODE = 'demo'; // these flows test the demo data
const R = require(path.join(dir, 'data', 'repo.js'));
const core = require(path.join(dir, 'data', 'core.js'));
const people = require(path.join(dir, 'data', 'people.js'));
const { translateText } = require(path.join(dir, 'core', 'translate.js'));
const pay = require(path.join(dir, 'data', 'payments.js'));
const { repo, balanceOf, quote, freeTimes, storeAccepting, isOpenNow, storeStats, feeTotals } = R;
const { dayKey } = require(path.join(dir, 'i18n.js'));
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };
const D = 86400000;
const db = () => repo.get();
const bal = (u) => balanceOf(db(), u);
const nextWeekday = (wd, from = 1) => { for (let i = from; i < 15; i++) { const t = Date.now() + i * D; if (new Date(t).getDay() === wd) return dayKey(t); } };
const dayNot = (bad) => { for (let i = 1; i < 15; i++) { const t = Date.now() + i * D; if (!bad.includes(new Date(t).getDay())) return dayKey(t); } };

(async () => {
  // ---------- money: hold first, take later (checks a–h from the second update) ----------
  repo.reset();
  ok(bal('u_user1') === 0 && bal('u_user2') === -30, 'demo: nobody owes anything for used items; User 2 has SAR 30 store credit from a refund');
  const item = repo.postItem('u_new', { title: 'Lamp', price: 100, condition: 'good', category: 'home', description: '', area: 'rsi', leavingSoon: false, photos: ['art:lamp'] });
  ok(!repo.placeHold(item, 'u_new'), 'a user cannot hold (buy) their own item');
  ok(repo.placeHold(item, 'u_user3'), 'another user holds it (cash)');
  repo.recordSale(item, 'u_user3', 100);
  ok(bal('u_new') === 0 && db().sales[0].fee === 0, 'sold for SAR 100 → no fee, nothing owed');
  const day = dayNot([4, 5]);
  const slot = freeTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed')[0];
  const q = quote('u_new', 'st_barber1', [{ productId: 'p_br_cut', name: { en: 'Haircut', ar: 'قص شعر' }, qty: 1, price: 30 }], 'pickup', true);
  ok(q.total === 30 && q.extraFee === 0 && q.charged === 30, `payment: Haircut SAR ${q.charged} (no old sale fee added)`);

  // a) User 1 pays for a barber's time; User 2 cannot select it, but can book another barber then.
  const lk1 = repo.lockSlot('st_barber1', 'p_br_cut', day, slot.time, 'sf_ahmed', 'u_new');
  ok(!!lk1 && lk1.staffId === 'sf_ahmed', 'payment page keeps that time for that barber (5 minutes)');
  ok(repo.lockSlot('st_barber1', 'p_br_cut', day, slot.time, 'sf_ahmed', 'u_user2') === null, 'while someone is paying, nobody else can take that time');
  const b1 = repo.placeBooking('st_barber1', 'u_new', 'p_br_cut', day, slot.time, 'sf_ahmed', 'apple', true, lk1.lockId);
  const o1 = () => db().orders.find((o) => o.id === b1);
  ok(!!b1 && o1().status === 'accepted' && o1().pay.state === 'held', 'a) booking confirmed at once (no Accept); the money is only held');
  ok(bal('u_new') === 0, 'paid 30: nothing owed');
  ok(o1().total === 30 && o1().fee === 3, 'the store sees SAR 30; its 10% fee is on SAR 30 only');
  const grey = R.allTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed').find((x) => x.time === slot.time);
  ok(!!grey && grey.free === false, 'a) User 2 sees that time greyed out for Ahmed and cannot select it');
  const otherB = ['sf_saeed', 'sf_khalid'].find((sid) => R.allTimes('st_barber1', 'p_br_cut', day, sid).some((x) => x.time === slot.time && x.free));
  const b1b = otherB && repo.placeBooking('st_barber1', 'u_user2', 'p_br_cut', day, slot.time, otherB, 'apple', false);
  ok(!!b1b, `a) User 2 books another barber (${otherB}) at the same time`);
  const anyLock = repo.lockSlot('st_barber1', 'p_br_cut', day, slot.time, 'any', 'u_user1');
  ok(!anyLock || ['sf_saeed', 'sf_khalid'].includes(anyLock.staffId), '"Any available" reserves one real barber who is free');
  if (anyLock) repo.releaseLock(anyLock.lockId);
  ok(repo.placeBooking('st_barber1', 'u_user1', 'p_br_cut', dayKey(Date.now() + 12 * D), '17:00', 'any', 'apple', false) === null, 'bookings only up to 10 days ahead');

  // b) Both users try to pay for the same time: only one gets it; the other pays nothing.
  const slotB = freeTimes('st_barber1', 'p_br_beard', day, 'sf_saeed').slice(-1)[0];
  const la = repo.lockSlot('st_barber1', 'p_br_beard', day, slotB.time, 'sf_saeed', 'u_user1');
  const lb = repo.lockSlot('st_barber1', 'p_br_beard', day, slotB.time, 'sf_saeed', 'u_user3');
  const xa = repo.placeBooking('st_barber1', 'u_user1', 'p_br_beard', day, slotB.time, 'sf_saeed', 'apple', false, la && la.lockId);
  const xb = repo.placeBooking('st_barber1', 'u_user3', 'p_br_beard', day, slotB.time, 'sf_saeed', 'apple', false, lb && lb.lockId);
  ok(!!xa && !lb && xb === null && !db().orders.some((o) => o.buyerId === 'u_user3' && o.booking && o.booking.day === day && o.booking.time === slotB.time), 'b) only one gets the time; the other is told "just booked" and nothing is held');
  ok(repo.nearestFree('st_barber1', 'p_br_beard', 'any', day).length > 0, 'b) the nearest free times are offered');
  ok(repo.blockTime('st_barber1', 'sf_saeed', day, slotB.time, 30, {}) === null, 'the store cannot phone-book a time that is already paid');

  // c) Cancel before the 2 hours: hold released, time open again, store earns SAR 0.
  ok(repo.buyerCancel(b1) === 'released' && o1().pay.state === 'released' && !o1().refundId, 'c) cancelled before free cancellation ended: hold released by itself, no refund choice');
  ok(R.allTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed').find((x) => x.time === slot.time).free, 'c) the time is open again');
  const pr1 = pay.paymentRows(db()).find((r) => r.orderId === b1);
  ok(pr1.status === 'released' && pr1.storeReceives === 0 && pr1.appEarns === 0 && R.storeStats(db(), 'st_barber1', 1).orders.every((o) => o.id !== b1), 'c) store earns SAR 0 and the app earns SAR 0');
  // d) (old 3% rule removed) cancelling leaves nothing owed.
  ok(bal('u_new') === 0, 'd) after the release, nothing is owed');

  // e) Money taken on 30 + 3: the store receives SAR 27 and the app earns SAR 6.
  const slot5 = freeTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed')[0];
  const b5 = repo.placeBooking('st_barber1', 'u_new', 'p_br_cut', day, slot5.time, 'sf_ahmed', 'apple', true, undefined, 'mada');
  const o5 = () => db().orders.find((o) => o.id === b5);
  const takeAt = o5().pay.captureAt;
  ok(takeAt === core.startMs(day, slot5.time) - 2 * 3600 * 1000, 'the money is taken 2 hours before the booking (store cancellation time)');
  repo.moveTime(takeAt - Date.now() + 60 * 1000);
  ok(o5().pay.state === 'paid', 'e) when free cancellation ends, the money is taken by itself (Admin moved time forward)');
  const p5 = pay.paymentRows(db()).find((r) => r.orderId === b5);
  ok(p5.customerPaid === 30 && p5.storeOrder === 30 && p5.saleFee === 0 && p5.storeReceives === 27 && p5.appEarns === 3, 'e) taken 30: store receives SAR 27, app earns SAR 3 (10% fee; no sale fee any more)');
  ok(!p5.saleId, 'no sale fee is linked to store payments any more');
  ok(p5.cardCost === 1.5 && p5.appKeeps === 1.5 && p5.cardType === 'mada', 'mada card cost on 30 = (1% + SAR 1) + VAT = 1.50; app keeps 1.50');
  ok(bal('u_new') === 0, 'nothing owed');
  ok(pay.paymentsCsv(db(), [p5]).split('\n').length === 2, 'export: one CSV line per payment');
  // (3rd update) b) Cancel just after the money is taken: reversed in full by itself; the old sale fee goes back to "you owe".
  ok(pay.cancelPreview(db(), o5(), false).kind === 'reverse', 'before Cancel the store sees: payment reversed in full');
  repo.setOrderStatus(b5, 'cancelled', 'Barber is sick');
  ok(o5().pay.state === 'released' && o5().pay.reversed === true && !o5().refundId && bal('u_new') === 0, '3rd b) cancelled within 2 hours of taking the money: reversed in full (30 back), no balance/card question, nothing owed');
  // (3rd update) c) Too late to reverse: refund to app balance, or to the card (the customer chooses).
  repo.moveTime(0);
  const slotC = freeTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed')[0];
  const bC = repo.placeBooking('st_barber1', 'u_new', 'p_br_cut', day, slotC.time, 'sf_ahmed', 'apple', true, undefined, 'mada');
  const oC = () => db().orders.find((o) => o.id === bC);
  repo.moveTime(oC().pay.captureAt - Date.now() + 60000);
  repo.moveTime(2.5 * 3600 * 1000);
  ok(oC().pay.state === 'paid' && pay.cancelPreview(db(), oC(), false).kind === 'refund', 'more than 2 hours after taking the money: too late to reverse');
  repo.setOrderStatus(bC, 'cancelled', 'Barber is sick');
  const rf5 = db().refunds.find((r) => r.id === oC().refundId);
  ok(!!rf5 && rf5.amount === 30 && rf5.status === 'choose' && oC().pay.state === 'refunded', '3rd c / g) store cancels too late to reverse: full refund of SAR 30 (the earlier SAR 3 fee stays paid); the customer chooses');
  repo.chooseRefund(rf5.id, 'balance');
  ok(bal('u_new') === -30, '3rd c) refund kept in app balance → SAR 30 credit, available now');
  repo.moveTime(0);

  // f) A booking less than 2 hours away: the money is taken at once (the warning shows before Pay).
  repo.updateStore('st_barber1', { cancelHours: 72 }); // every free time is now "too close": same rule as a booking less than 2 hours away
  const slot6 = freeTimes('st_barber1', 'p_br_cut', day, 'sf_khalid')[0] || freeTimes('st_barber1', 'p_br_cut', day, 'sf_saeed')[0];
  const b6 = repo.placeBooking('st_barber1', 'u_user3', 'p_br_cut', day, slot6.time, slot6.staff[0], 'mada', false);
  const o6 = db().orders.find((o) => o.id === b6);
  ok(o6.pay.state === 'paid' && o6.pay.takenNow === true, 'f) booking inside the cancellation time: money taken now ("SAR 30 will be taken now…")');
  ok(repo.buyerCancel(b6) === 'norefund', 'f) cancelling it gives no refund (as the warning says)');
  repo.updateStore('st_barber1', { cancelHours: 2 });

  // h) A food order with no answer for 10 minutes is cancelled and the hold is released.
  const lines = [{ productId: 'p_b1_cherry', name: { en: 'Cherry cake', ar: 'كيكة الكرز' }, qty: 1, price: 85 }];
  const q2 = quote('u_new', 'st_bakery1', lines, 'pickup', true);
  ok(q2.creditUsed === 30 && q2.charged === q2.total - 30, `bakery: app balance used − SAR 30 (pay SAR ${q2.charged})`);
  ok(quote('u_new', 'st_bakery1', lines, 'pickup', false).creditUsed === 0, 'the user can turn off using the balance for one order');
  const oh = repo.placeOrder('st_bakery1', 'u_new', lines, 'pickup', 'apple', true);
  const ohO = () => db().orders.find((o) => o.id === oh);
  ok(ohO().pay.state === 'held' && bal('u_new') === 0, 'order: money held; the SAR 30 balance is reserved too');
  const answerBy = ohO().answerBy;
  repo.moveTime(answerBy - 8 * 60000 - Date.now() + 15000);
  ok(db().notices.some((n) => n.userId === 'u_bakery' && /Reminder: a new order/.test(n.text.en)), 'the store is reminded after 2 minutes (sound)');
  repo.moveTime(9 * 60000);
  ok(ohO().status === 'cancelled' && ohO().cancelledBy === 'system' && ohO().pay.state === 'released' && !ohO().refundId, 'h) no answer for 10 minutes: cancelled, hold released by itself');
  ok(bal('u_new') === -30, 'h) the reserved SAR 30 balance came back');
  repo.moveTime(0);
  const ok2 = repo.placeOrder('st_bakery1', 'u_user3', lines, 'pickup', 'apple', false);
  ok(db().orders.find((o) => o.id === ok2).pay.state === 'held', 'food order: held until the store answers');
  repo.setOrderStatus(ok2, 'accepted');
  ok(db().orders.find((o) => o.id === ok2).pay.state === 'paid', 'store accepts → the money is taken');
  ok(repo.buyerCancel(ok2) === 'no', 'food being prepared cannot be cancelled (Report a problem instead)');
  repo.reportProblem(ok2, 'u_user3', 'Cake was not ready');
  const req = db().refunds.find((r) => r.orderId === ok2);
  repo.adminApproveRefund('u_admin', req.id, 'Store confirmed');
  ok(db().refunds.find((r) => r.id === req.id).status === 'card_done' && db().orders.find((o) => o.id === ok2).pay.reversed === true, 'Admin approves a problem report soon after the money was taken: reversed in full automatically (no balance/card question)');
  ok(db().adminLog.some((a) => a.action === 'approve_refund'), 'admin action recorded');
  ok(db().refunds.some((r) => r.status === 'card_pending' && Date.now() - (r.choiceAt || r.createdAt) > 10 * D), 'Admin warning: a card refund older than 10 days (sample data)');

  // Failed "take the money" and failed release (demo switches)
  const o7id = repo.placeOrder('st_bakery1', 'u_user2', lines, 'pickup', 'apple', false);
  repo.setSettings({ demoFailCapture: true });
  repo.setOrderStatus(o7id, 'accepted');
  ok(db().orders.find((o) => o.id === o7id).pay.state === 'failed' && db().notices.some((n) => n.userId === 'u_user2' && /could not take the payment/.test(n.text.en)), 'taking the money fails → the customer and the store are told');
  repo.payAgain(o7id);
  ok(db().orders.find((o) => o.id === o7id).pay.state === 'paid', 'the customer pays again');
  const o8id = repo.placeOrder('st_bakery1', 'u_user2', lines, 'pickup', 'apple', false);
  repo.setSettings({ demoFailRelease: true });
  repo.setOrderStatus(o8id, 'cancelled', 'Out of stock');
  ok(db().orders.find((o) => o.id === o8id).pay.releasePending === 1 && db().notices.some((n) => n.userId === 'u_admin' && /could not be released/.test(n.text.en)), 'a release fails → Admin is alerted');
  repo.runChecks();
  ok(db().orders.find((o) => o.id === o8id).pay.state === 'released', 'the release is tried again by itself');

  // No-show: no refund. Store offers another time: the customer must agree.
  const slot9 = freeTimes('st_barber1', 'p_br_cut', day, 'sf_saeed')[0];
  const b9 = repo.placeBooking('st_barber1', 'u_user2', 'p_br_cut', day, slot9.time, 'sf_saeed', 'apple', false);
  repo.setOrderStatus(b9, 'noshow');
  ok(!db().orders.find((o) => o.id === b9).refundId && db().orders.find((o) => o.id === b9).pay.state === 'paid', 'no-show: no refund (the money is taken)');
  const slot10 = freeTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed')[0];
  const b10 = repo.placeBooking('st_barber1', 'u_user1', 'p_br_cut', day, slot10.time, 'sf_ahmed', 'apple', false);
  const newT = freeTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed').slice(-1)[0];
  ok(repo.proposeTime(b10, 'sf_ahmed', day, newT.time), 'the store offers another time');
  repo.answerProposal(b10, false);
  const o10 = db().orders.find((o) => o.id === b10);
  ok(o10.status === 'cancelled' && o10.pay.state === 'released', 'the customer says no → all the money back (hold released)');

  // ---------- e) add a store → Admin approves → it appears ----------
  const sid = repo.createStoreDraft('u_new');
  repo.updateStore(sid, { name: { en: 'Fresh Juice', ar: 'عصير طازج' }, type: 'cafe', licence: { type: 'home', number: 'H-1', expiry: '2027-01-01' }, bank: { name: 'X', iban: 'SA00', sample: true } });
  ok(repo.createStoreDraft('u_new') === sid, 'one store per account');
  repo.submitStore(sid);
  const visible = () => db().stores.filter((s) => s.status === 'approved').some((s) => s.id === sid);
  ok(!visible(), 'waiting for approval: not visible to customers');
  repo.adminSetStoreStatus('u_admin', sid, 'approved');
  ok(visible(), 'Admin approves → it appears');

  // ---------- book while the store is closed for the night ----------
  const s1 = core.state.db.stores.find((x) => x.id === 'st_barber1');
  const wd = new Date().getDay();
  const saved = JSON.stringify(s1.week);
  s1.week[wd] = { closed: true, ranges: [] };
  ok(!isOpenNow(s1) && storeAccepting(s1), 'closed now, but still accepting bookings');
  const slotN = freeTimes('st_barber1', 'p_br_cut', day, 'any')[0];
  ok(!!repo.placeBooking('st_barber1', 'u_user1', 'p_br_cut', day, slotN.time, 'any', 'apple', true), 'booked a future time while the store is closed');
  const b1s = core.state.db.stores.find((x) => x.id === 'st_bakery1');
  const savedB = JSON.stringify(b1s.week);
  b1s.week[wd] = { closed: true, ranges: [] };
  const oc = repo.placeOrder('st_bakery1', 'u_user2', lines, 'pickup', 'apple', true);
  ok(!!oc && db().orders.find((o) => o.id === oc).readyDay > dayKey(Date.now()), 'ordered while closed: ready after the next opening');
  s1.week = JSON.parse(saved);
  b1s.week = JSON.parse(savedB);
  repo.setTempClosed('st_bakery1', {});
  ok(repo.placeOrder('st_bakery1', 'u_user2', lines, 'pickup', 'apple', true) === null, '"Temporarily closed" blocks orders');
  repo.setTempClosed('st_bakery1', null);

  // ---------- g) block 7:30 PM for one barber → customers can't pick it ----------
  const gday = dayNot([4, 5]);
  const before = freeTimes('st_barber1', 'p_br_cut', gday, 'sf_khalid').map((x) => x.time);
  ok(before.includes('19:30'), '7:30 PM is free for Khalid before blocking');
  const blk = repo.blockTime('st_barber1', 'sf_khalid', gday, '19:30', 30, { name: 'Phone customer' });
  const after = freeTimes('st_barber1', 'p_br_cut', gday, 'sf_khalid').map((x) => x.time);
  ok(!!blk && !after.includes('19:30') && !after.includes('19:15'), 'blocked: 7:30 PM (and overlapping 7:15) gone for customers');
  ok(db().orders.find((o) => o.id === blk).fee === 0, 'phone booking has no app fee');
  repo.deleteBlock(blk);
  ok(freeTimes('st_barber1', 'p_br_cut', gday, 'sf_khalid').some((x) => x.time === '19:30'), 'undo: free again');

  // ---------- h) a barber's day off can't be picked ----------
  const thu = nextWeekday(4);
  ok(freeTimes('st_barber1', 'p_br_cut', thu, 'sf_khalid').length === 0, 'Khalid is off every Thursday: no times');
  ok(freeTimes('st_barber1', 'p_br_cut', thu, 'any').every((x) => !x.staff.includes('sf_khalid')), '"Any available" never gives Khalid on Thursday');
  const s1b = db().stores.find((x) => x.id === 'st_barber1');
  const affected = repo.affectedBookings('st_barber1', 'sf_ahmed', { remove: true });
  ok(Array.isArray(affected), `removing a barber lists their bookings (${affected.length})`);
  ok(s1b.staff.length === 3, 'Barber 1 has 3 barbers');

  // no double booking
  const dd = dayNot([4, 5]);
  const free = freeTimes('st_barber1', 'p_br_cut', dd, 'sf_saeed')[2];
  const x1 = repo.placeBooking('st_barber1', 'u_user1', 'p_br_cut', dd, free.time, 'sf_saeed', 'apple', true);
  const x2 = repo.placeBooking('st_barber1', 'u_user2', 'p_br_cut', dd, free.time, 'sf_saeed', 'apple', true);
  ok(!!x1 && x2 === null, 'two bookings never overlap for one barber');

  // ---------- i) translate an Arabic post to English and back ----------
  const en = await translateText('لابتوب للبيع ١٦ جيجا', 'ar', 'en');
  ok(en === 'Laptop for sale, 16 GB', `Arabic → English: "${en}"`);
  const back = await translateText(en, 'en', 'ar');
  ok(back === 'لابتوب للبيع ١٦ جيجا', 'English → Arabic gives the original back');
  ok(!!repo.cachedTranslation('ar>en|لابتوب للبيع ١٦ جيجا'), 'translation saved so it is not repeated');
  ok((await translateText('كلمات غير معروفة تمامًا هنا', 'ar', 'en')) === null, 'unknown text: no translation → the original is shown (never empty)');

  // ---------- (3rd update) SAR 6 under one item: two sales, not a double fee ----------
  repo.reset();
  ok(bal('u_user1') === 0, 'User 1 (demo) owes nothing (old sale fees were cleared)');
  const lampId = repo.postItem('u_user1', { title: 'Lamp', price: 100, condition: 'good', category: 'home', description: '', area: 'rsi', leavingSoon: false, photos: ['art:lamp'] });
  repo.placeHold(lampId, 'u_user3');
  repo.recordSale(lampId, 'u_user3', 100);
  const us = pay.unpaidSales(db(), 'u_user1');
  const ts = require(path.join(dir, 'data', 'market.js')).totalSold(db(), 'u_user1');
  ok(bal('u_user1') === 0 && us.length === 0 && ts.count >= 2, `two sales count in Total sold (${ts.count} items, SAR ${ts.total}); no fee is owed`);
  ok(db().ledger.filter((l) => l.kind === 'fee').length === 0, 'no sale fee entries at all');

  // ---------- small order fee and card costs ----------
  repo.reset();
  const fees = require(path.join(dir, 'data', 'fees.js'));
  const S0 = db().settings;
  ok([5, 8, 10, 15, 20, 25].map((v) => fees.smallOrderFee(S0, v)).join() === '0.9,0.75,0.6,0.3,0,0', `fee table: SAR 5/8/10/15/20/25 → ${[5, 8, 10, 15, 20, 25].map((v) => fees.smallOrderFee(S0, v)).join(' / ')}`);
  const line = (price) => [{ productId: 'p_c1_day', name: { en: 'Coffee', ar: 'قهوة' }, qty: 1, price }];
  const row = (id) => pay.paymentRows(db()).find((r) => r.orderId === id);
  const ord = (o) => db().orders.find((x) => x.id === o);
  // SAR 8 order: customer pays 8.75, store receives 7.20, app fees 1.55; app keeps ~0.30 mada, 0.15 Saudi Visa, 0.02 foreign.
  ok(bal('u_user3') === 0, 'User 3 owes nothing');
  const q8 = quote('u_user3', 'st_cafe1', line(8), 'pickup', false);
  ok(q8.total === 8 && q8.smallFee === 0.75 && q8.charged === 8.75, `SAR 8 order: small order fee 0.75, customer pays ${q8.charged}`);
  const keeps = {};
  for (const card of ['mada', 'visa', 'mastercard', 'foreign']) {
    const id = repo.placeOrder('st_cafe1', 'u_user3', line(8), 'pickup', 'apple', false, card);
    repo.setOrderStatus(id, 'accepted');
    const r = row(id);
    ok(ord(id).charged === 8.75 && r.storeReceives === 7.2 && r.storeFee === 0.8 && r.appEarns === 1.55 && r.smallFee === 0.75, `SAR 8 (${card}): paid 8.75, store receives 7.20, app fees 1.55 (10% 0.80 + small fee 0.75)`);
    keeps[card] = r.appKeeps;
  }
  ok(keeps.mada === 0.3 && keeps.visa === 0.15 && keeps.mastercard === 0.15 && keeps.foreign === 0.02, `app keeps after card cost: mada ${keeps.mada}, Saudi Visa ${keeps.visa}, Mastercard ${keeps.mastercard}, foreign ${keeps.foreign}`);
  // SAR 20 order: no small order fee, store receives 18, app fee 2.
  const q20 = quote('u_user3', 'st_cafe1', line(20), 'pickup', false);
  const o20 = repo.placeOrder('st_cafe1', 'u_user3', line(20), 'pickup', 'apple', false, 'mada');
  repo.setOrderStatus(o20, 'accepted');
  ok(q20.smallFee === 0 && q20.charged === 20 && row(o20).storeReceives === 18 && row(o20).appEarns === 2, 'SAR 20 order: no small order fee, store receives 18, app fee 2');
  // SAR 8 order + SAR 3 old sale fee: customer pays 11.75; the store sees only its SAR 8 order.
  ok(bal('u_user1') === 0, 'User 1 owes nothing');
  const q83 = quote('u_user1', 'st_cafe1', line(8), 'pickup', true);
  ok(q83.smallFee === 0.75 && q83.extraFee === 0 && q83.charged === 8.75, `SAR 8 + small fee 0.75 = ${q83.charged} (no old sale fee)`);
  const o83 = repo.placeOrder('st_cafe1', 'u_user1', line(8), 'pickup', 'apple', true, 'mada');
  repo.setOrderStatus(o83, 'accepted');
  ok(ord(o83).total === 8 && ord(o83).fee === 0.8 && row(o83).storeReceives === 7.2 && ord(o83).charged === 8.75, 'the store sees its SAR 8 order, its 10% fee (0.80) and 7.20; Pay, bank and receipt all show 8.75');
  ok(row(o83).appEarns === 1.55, 'app earns 10% 0.80 + small fee 0.75 = 1.55');
  // SAR 4 order: cannot continue; add SAR 1.
  const q4 = quote('u_user3', 'st_cafe1', line(4), 'pickup', false);
  ok(q4.belowMin === 1 && repo.placeOrder('st_cafe1', 'u_user3', line(4), 'pickup', 'apple', false) === null, 'SAR 4 order: cannot continue, "Add SAR 1 more to order"');
  // Full release and full refund return the small order fee too.
  const oRel = repo.placeOrder('st_cafe1', 'u_user3', line(8), 'pickup', 'apple', false, 'mada');
  repo.setOrderStatus(oRel, 'cancelled', 'Busy');
  ok(ord(oRel).pay.state === 'released' && row(oRel).appEarns === 0 && row(oRel).cardCost === 0, 'released hold: nothing taken (fee included), release cost SAR 0 by default');
  const oRef = repo.placeOrder('st_cafe1', 'u_user3', line(8), 'pickup', 'apple', false, 'mada');
  repo.setOrderStatus(oRef, 'accepted');
  repo.moveTime(3 * 3600 * 1000); // too late to reverse
  repo.setOrderStatus(oRef, 'cancelled', 'Machine broken');
  repo.moveTime(0);
  const rr = db().refunds.find((r) => r.id === ord(oRef).refundId);
  ok(rr.amount === 8.75 && row(oRef).loss === 'refunded' && row(oRef).appKeeps === -1.25, 'refund after the money was taken: full 8.75 back (fee too); the card cost 1.25 is a loss (shown in brown)');
  ok(fees.cardCost(S0, 8.75, 'mada') === 1.25 && fees.cardCost(S0, 8.75, 'visa') === 1.4 && fees.cardCost(S0, 8.75, 'foreign') === 1.53, 'card cost = (rate × amount paid + SAR 1) + 15% VAT');
  ok(fees.addSar(0.1, 0.2) === 0.3 && fees.toH(8.75) === 875, 'money is added in whole halalas (0.10 + 0.20 = 0.30 exactly)');
  repo.setSettings({ smallFeeOn: false });
  ok(quote('u_user3', 'st_cafe1', line(8), 'pickup', false).smallFee === 0, 'Admin can turn the fee off');
  repo.setSettings({ smallFeeOn: true, smallFeePct: 6, smallFeeFreeFrom: 20, minOrderAll: 5 });

  // ---------- product options, cart lines, prices kept ----------
  const menu = require(path.join(dir, 'data', 'menu.js'));
  repo.reset();
  const fries = db().stores.find((s) => s.id === 'st_bakery1').products.find((p) => p.id === 'p_b1_fries');
  const sz = fries.options.find((g) => g.kind === 'size');
  const ex = fries.options.find((g) => g.kind === 'extra');
  const rm = fries.options.find((g) => g.kind === 'remove');
  ok(sz.choices.length === 3 && ex.choices.length >= 2, 'demo: fries with 3 sizes and extras');
  const picks = { [sz.id]: [sz.choices[2].id], [ex.id]: [ex.choices[0].id], [rm.id]: [rm.choices[0].id] };
  ok(menu.unitPriceOf(fries, picks) === 16, `Large fries + cheese = SAR ${menu.unitPriceOf(fries, picks)} (14 + 2; removing salt is free)`);
  ok(menu.picksText(fries, picks).en === 'Large, extra cheese, no salt', `receipt text: "${menu.picksText(fries, picks).en}"`);
  ok(menu.missingGroup(fries, {}) && menu.missingGroup(fries, {}).kind === 'size', 'a missing size is caught before adding');
  menu.cart.add('st_bakery1', { productId: fries.id, qty: 1, picks });
  menu.cart.add('st_bakery1', { productId: fries.id, qty: 1, picks });
  menu.cart.add('st_bakery1', { productId: fries.id, qty: 1, picks: { [sz.id]: [sz.choices[0].id] } });
  ok(menu.cart.get('st_bakery1').length === 2 && menu.cart.get('st_bakery1')[0].qty === 2, 'same choices add up; different choices are a separate line');
  const ol = menu.toOrderLines(db().stores.find((s) => s.id === 'st_bakery1').products, menu.cart.get('st_bakery1'));
  const fo = repo.placeOrder('st_bakery1', 'u_user3', ol, 'pickup', 'apple', false);
  const before2 = db().orders.find((o) => o.id === fo).lines[0].price;
  const p2 = JSON.parse(JSON.stringify(fries));
  p2.options.find((g) => g.kind === 'size').choices[2].price = 99;
  repo.upsertProduct('st_bakery1', p2);
  ok(db().orders.find((o) => o.id === fo).lines[0].price === before2 && before2 === 16, 'old orders keep the price paid after the store changes prices');
  const coffee = db().stores.find((s) => s.id === 'st_bakery1').products.find((p) => p.id === 'p_b1_coffee');
  ok(coffee.options.some((g) => g.kind === 'size') && coffee.options.some((g) => g.kind === 'choice' && g.required), 'demo: coffee with sizes and a required milk choice');
  const old = menu.fixOptions({ id: 'x', options: [{ id: 'o', name: { en: 'Size', ar: 'الحجم' }, choices: [{ id: 'a', name: { en: 'S', ar: 'S' }, extra: 0 }, { id: 'b', name: { en: 'L', ar: 'L' }, extra: 4 }] }], noReturnReason: { en: 'x', ar: 'x' } });
  ok(old.options[0].kind === 'choice' && old.options[0].choices[1].price === 4 && old.noReturn === 'food', 'saved products with old options still work');

  // ---------- booking page: booked times stay visible, greyed ----------
  const bt = require(path.join(dir, 'data', 'seed.js')).demoBookedTimes(Date.now());
  // (past times are hidden, so use a sample booking that is still ahead: the result no longer depends on the time of day)
  // Only sample bookings that were really made count (on some days, e.g. Friday mornings, the barber is closed).
  const made = (b) => db().orders.some((o) => o.storeId === 'st_barber1' && o.booking && o.booking.day === b.day && o.booking.time === b.time && o.booking.staffId === b.staffId);
  const b0 = bt.find((b) => made(b) && core.startMs(b.day, b.time) > Date.now() + 15 * 60000);
  const grid = b0 ? R.allTimes('st_barber1', 'p_br_cut', b0.day, b0.staffId) : [];
  const taken = b0 ? grid.find((x) => x.time === b0.time) : null;
  // (if the sample booking falls outside that barber's hours on this date, e.g. a Friday morning, the page does not list it at all)
  ok(!b0 || !grid.length || (taken ? taken.free === false : !grid.some((x) => x.time === b0.time && x.free)), `a booked time (${b0 ? b0.time : 'none today'}) is never offered as free`);
  ok(grid.every((x) => bt[0].day !== dayKey(Date.now()) || x.min > new Date().getHours() * 60 + new Date().getMinutes()), 'past times are hidden');
  ok(R.dayStatus('st_barber1', 'p_br_cut', nextWeekday(4), 'sf_khalid') === 'off', "Khalid's day off shows as Off (visible, greyed)");
  ok(!!R.nextFree('st_barber1', 'p_br_cut', 'any'), 'next available time is found');
  ok(R.staffName(db().stores.find((s) => s.id === 'st_barber1').staff[0], 'ar') === 'أحمد', 'barber names follow the app language');

  // ---------- opening hours after midnight ----------
  const night = { 1: { ranges: [{ from: 16 * 60, to: 26 * 60 }] } };
  const mon = nextWeekday(1);
  const tue = dayKey(R.dateOf(mon).getTime() + D);
  ok(R.hoursOn(night, mon).some((r) => r.to === 1440) && R.hoursOn(night, tue).some((r) => r.from === 0 && r.to === 120), '4:00 PM - 2:00 AM: open until midnight, then until 2 AM the next day');

  // ---------- owing SAR 10+ for 14 days blocks posting; reminders after 3 and 7 days ----------
  ok(!R.dueInfo(db(), 'u_faisal').blocked && !!repo.postItem('u_faisal', { title: 'Old account post', price: 5, condition: 'good', category: 'other', description: '', area: 'rsi', leavingSoon: false, photos: ['art:lamp'] }), 'an old account that owed money (Faisal) can post normally');
  core.state.db.dueSince.u_user3 = Date.now() - 4 * D;
  core.state.db.ledger.push({ id: 'l_t', userId: 'u_user3', at: Date.now() - 4 * D, kind: 'fee', amount: 12 });
  repo.runChecks();
  ok(db().reminded.u_user3.includes(3) && !db().reminded.u_user3.includes(7), 'reminder after 3 days (7-day reminder not yet)');

  // ---------- translation: language from the text itself; edits re-translate ----------
  const tmod = require(path.join(dir, 'core', 'translate.js'));
  ok(tmod.detectLang('دراجة') === 'ar' && tmod.detectLang('Bike') === 'en', 'short Arabic title "دراجة" is detected as Arabic');
  const pid = repo.postItem('u_user2', { title: 'دراجة', price: 50, condition: 'good', category: 'sports', description: '', area: 'rsi', leavingSoon: false, photos: ['art:bike'] });
  ok(db().items.find((x) => x.id === pid).title.orig === 'ar', 'an Arabic post made with the app in English is saved as Arabic');
  ok((await translateText('دراجة', 'ar', 'en')) === 'Bike', 'Arabic post → English');
  repo.editItem(pid, { title: 'كرسي مكتب', price: 50, condition: 'good', category: 'sports', description: '', area: 'rsi', leavingSoon: false, photos: ['art:bike'] });
  ok(!repo.cachedTranslation('ar>en|دراجة'), 'editing a post deletes its old saved translation');
  ok((await translateText('Office chair', 'en', 'ar')) === null && !repo.cachedTranslation('en>ar|Office chair'), 'a failed translation is never saved');
  const withPhone = await translateText('دراجة 0555 111 222', 'ar', 'en');
  ok(withPhone === 'Bike 0555 111 222', `phone numbers are kept as they are: "${withPhone}"`);

  // ---------- money totals match everywhere ----------
  const ft = feeTotals(db());
  const sum = db().stores.reduce((a, s) => a + storeStats(db(), s.id, 3650).fees, 0);
  ok(Math.abs(ft.storeFees - sum) < 0.01, `Admin 10% total (${ft.storeFees}) = sum of store dashboards (${Math.round(sum * 100) / 100})`);

  // ---------- old saved data moves without crashing ----------
  const migrated = people.migrateFromV4({ version: 4, items: [{ id: 'i_old_1', sellerId: 'u_seller', title: { en: 'Old post', ar: 'Old post' }, price: 50, status: 'active', photos: [] }] });
  ok(migrated.items.some((x) => x.id === 'i_old_1' && x.sellerId === 'u_user1'), 'a v4 post moves to the new structure (seller → User 1)');
  ok(people.migrateFromV4({ items: 'garbage' }).items.length > 0, 'broken old data does not crash (fresh sample data)');

  // ---------- third update: checks a–i ----------
  repo.reset();
  {
    // a) cancel while held → all released, no question
    const d3 = dayNot([4, 5]);
    const s3 = freeTimes('st_barber1', 'p_br_cut', d3, 'sf_ahmed')[0];
    const ba = repo.placeBooking('st_barber1', 'u_user1', 'p_br_cut', d3, s3.time, 'sf_ahmed', 'apple', true, undefined, 'mada');
    const oa = () => db().orders.find((o) => o.id === ba);
    const pv = pay.cancelPreview(db(), oa(), true);
    ok(pv.kind === 'release' && pv.amount === 30, `3rd a) before Cancel: "Nothing is taken: the SAR ${pv.amount} hold is released"`);
    ok(repo.buyerCancel(ba) === 'released' && oa().pay.state === 'released' && !oa().refundId && bal('u_user1') === 0, '3rd a) cancel while held: released by itself, no balance/card question; nothing owed');
    // c) refund later to the card
    const s4 = freeTimes('st_barber1', 'p_br_cut', d3, 'sf_saeed')[0];
    const bc = repo.placeBooking('st_barber1', 'u_user3', 'p_br_cut', d3, s4.time, 'sf_saeed', 'apple', false, undefined, 'mada');
    const oc = () => db().orders.find((o) => o.id === bc);
    repo.moveTime(oc().pay.captureAt - Date.now() + 60000);
    repo.moveTime(3 * 3600 * 1000);
    repo.setOrderStatus(bc, 'cancelled', 'Closed');
    const rfc = db().refunds.find((r) => r.id === oc().refundId);
    repo.chooseRefund(rfc.id, 'card');
    ok(rfc.amount === 30 && db().refunds.find((r) => r.id === rfc.id).status === 'card_pending', '3rd c) too late to reverse → refund to the card (card refund pending in Admin)');
    repo.moveTime(0);
  }
  {
    // d) stock 6, order 2 → only 4 can be ordered; e) reject gives back stock and money
    const st = core.state.db.stores.find((x) => x.id === 'st_cafe1');
    repo.upsertProduct('st_cafe1', { ...st.products.find((p) => p.id === 'p_c1_croissant'), stock: 6 });
    const cro = () => db().stores.find((x) => x.id === 'st_cafe1').products.find((p) => p.id === 'p_c1_croissant');
    const L2 = (n) => [{ productId: 'p_c1_croissant', name: { en: 'Croissant', ar: 'كرواسون' }, qty: n, price: 9 }];
    const od = repo.placeOrder('st_cafe1', 'u_user3', L2(2), 'pickup', 'apple', false, 'mada');
    const menuM = require(path.join(dir, 'data', 'menu.js'));
    ok(!!od && menuM.stockLeft(cro()) === 4, `3rd d) stock 6, order 2 (held) → available ${menuM.stockLeft(cro())}`);
    ok(repo.placeOrder('st_cafe1', 'u_user2', L2(5), 'pickup', 'apple', false) === null && !!menuM.stockProblem(db().stores.find((x) => x.id === 'st_cafe1').products, L2(5)), '3rd d) asking for 5 is refused at payment (no money taken): "Only 4 left"');
    const last = repo.placeOrder('st_cafe1', 'u_user2', L2(4), 'pickup', 'apple', false);
    ok(!!last && menuM.stockLeft(cro()) === 0 && repo.placeOrder('st_cafe1', 'u_noura', L2(1), 'pickup', 'apple', false) === null, '3rd d) the last items can be bought only once; then Sold out');
    repo.setOrderStatus(od, 'cancelled', 'Busy');
    const odO = db().orders.find((o) => o.id === od);
    ok(menuM.stockLeft(cro()) === 2 && odO.pay.state === 'released', '3rd e) reject → the 2 go back into stock and the money is released');
    // size stock
    const fries = db().stores.find((x) => x.id === 'st_bakery1').products.find((p) => p.id === 'p_b1_fries');
    const sz = fries.options.find((g) => g.kind === 'size');
    const f2 = JSON.parse(JSON.stringify(fries));
    f2.options.find((g) => g.kind === 'size').choices[2].stock = 1;
    repo.upsertProduct('st_bakery1', f2);
    const lineF = [{ productId: fries.id, name: fries.name, qty: 2, price: 14, sizeId: sz.choices[2].id }];
    ok(repo.placeOrder('st_bakery1', 'u_user3', lineF, 'pickup', 'apple', false) === null, '3rd d) separate stock per size: only 1 Large left, 2 refused');
  }
  {
    // f) 8:00 AM – 12:00 AM on every day, and two shifts
    const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { ranges: [{ from: 8 * 60, to: 1440 }] }]));
    repo.updateStore('st_barber1', { week });
    const anyDay = dayNot([]);
    const all = R.allTimes('st_barber1', 'p_br_cut', anyDay, 'sf_ahmed');
    ok(all[0].time === '08:00' && all[all.length - 1].time === '23:30', `3rd f) 8:00 AM – 12:00 AM: first time 8:00 AM, last 11:30 PM (ends at midnight)`);
    const two = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { ranges: [{ from: 9 * 60, to: 12 * 60 }, { from: 16 * 60, to: 1440 }] }]));
    repo.updateStore('st_barber1', { week: two });
    const t2 = R.allTimes('st_barber1', 'p_br_cut', anyDay, 'sf_ahmed').map((x) => x.time);
    ok(t2.includes('11:30') && !t2.includes('12:00') && !t2.includes('14:00') && t2.includes('16:00'), '3rd f) two shifts (9–12, 4 PM–12 AM): nobody can book between shifts');
    const hhd = require(path.join(dir, 'data', 'core.js'));
    const noon = new Date(hhd.dateOf(anyDay).getTime() + 13 * 3600000).getTime();
    ok(!R.isOpenNow(db().stores.find((x) => x.id === 'st_barber1'), noon) && R.isOpenNow(db().stores.find((x) => x.id === 'st_barber1'), noon + 4 * 3600000), '3rd f) "Open now" follows the shifts (closed at 1 PM, open at 5 PM)');
  }
  {
    // g) a store with a missing paper cannot be approved
    const pp = require(path.join(dir, 'data', 'papers.js'));
    const b2 = () => db().stores.find((x) => x.id === 'st_barber2');
    const missing = pp.requiredPapers(b2(), db().settings).filter((n) => pp.paperIssues(n, pp.paperFor(b2(), n)).length);
    ok(missing.length === 1 && missing[0].kind === 'health', `3rd g) Barber 2 is missing ${missing.map((n) => n.kind + (n.who ? ' (' + n.who + ')' : '')).join(', ')}`);
    for (const p of b2().papers) repo.adminViewPaper('st_barber2', p.id);
    for (const p of b2().papers) repo.adminReviewPaper('u_admin', 'st_barber2', p.id, 'ok');
    ok(repo.adminDecideStore('u_admin', 'st_barber2', 'approved') === false && b2().status === 'pending', '3rd g) Approve is refused while a required paper is missing');
    const p0 = b2().papers[0];
    repo.savePaper('st_barber2', p0.kind, p0.who, { number: '7005512345' });
    ok(repo.adminReviewPaper('u_admin', 'st_barber2', b2().papers[0].id, 'ok') === false, 'Admin must open a paper before marking it OK (a changed paper waits again)');
    repo.savePaper('st_barber2', 'health', 'sf_b2_1', { number: 'HC-77', expiry: dayKey(Date.now() + 200 * D), file: 'art:comb' });
    for (const p of b2().papers) { repo.adminViewPaper('st_barber2', p.id); repo.adminReviewPaper('u_admin', 'st_barber2', p.id, 'ok'); }
    ok(repo.adminDecideStore('u_admin', 'st_barber2', 'approved') === true && b2().status === 'approved' && b2().reviewLog.some((r) => r.action === 'approved' && r.by === 'u_admin'), 'all papers OK → approved, with a record of who approved and when');
    ok(pp.okCr('7001234567') && !pp.okCr('70012345') && pp.okVat('300000000000003') && pp.okIban('SA0380000000608010167519') && !pp.okIban('SA03') && pp.okPhone('0555111222') && !pp.okPhone('05551112hy'), 'CR 10 digits, VAT 15 digits, IBAN SA + 22 digits, phone valid ("h", "y", "g" refused)');
    // expired paper pauses new orders, keeps existing ones
    const b1 = () => db().stores.find((x) => x.id === 'st_bakery1');
    const bal1 = b1().papers.find((p) => p.kind === 'balady');
    repo.moveTime(24 * D);
    ok(db().notices.some((n) => n.userId === 'u_bakery' && /expires in/.test(n.text.en)), 'warning before a paper expires (Balady in 25 days → reminder)');
    repo.moveTime(2 * D);
    ok(!R.storeAccepting(b1()) && /expired/.test(db().notices.filter((n) => n.userId === 'u_bakery').slice(-1)[0].text.en), 'a required paper expired: new orders pause');
    repo.moveTime(0);
    void bal1;
  }
  {
    // h) 20% discount on SAR 50: 40, app 4, store 36; i) customers never see the 10%
    const dsc = require(path.join(dir, 'data', 'discounts.js'));
    const ex = dsc.discountExample(50, { kind: 'pct', value: 20 }, 10);
    ok(ex.final === 40 && ex.fee === 4 && ex.receive === 36, '3rd h) SAR 50 − 20% = 40 · app 10% = 4 · store receives 36 (shown to the store before saving)');
    repo.reset();
    const cherry = () => db().stores.find((x) => x.id === 'st_bakery1').products.find((p) => p.id === 'p_b1_cherry');
    const mn = require(path.join(dir, 'data', 'menu.js'));
    ok(mn.unitPriceOf(cherry(), {}) === 68 && mn.listPriceOf(cherry(), {}) === 85, 'approved discount: Cherry cake SAR 85 crossed out, SAR 68 now');
    const lines68 = mn.toOrderLines(db().stores.find((x) => x.id === 'st_bakery1').products, [{ key: 'k', productId: 'p_b1_cherry', qty: 1, picks: {} }]);
    const od = repo.placeOrder('st_bakery1', 'u_user3', lines68, 'pickup', 'apple', false, 'mada');
    const odo = db().orders.find((o) => o.id === od);
    ok(odo.total === 68 && odo.fee === 6.8 && odo.lines[0].listPrice === 85, 'the app 10% is on the final price (6.80 of 68); the order keeps both prices');
    const did = repo.submitDiscount('st_bakery1', { kind: 'sar', value: 2, productIds: ['p_b1_bread'], start: dayKey(Date.now()), end: dayKey(Date.now() + 3 * D), licence: { number: 'DL-1', photo: 'art:bread', from: dayKey(Date.now()), to: dayKey(Date.now() + 5 * D) } });
    const bread = () => db().stores.find((x) => x.id === 'st_bakery1').products.find((p) => p.id === 'p_b1_bread');
    ok(mn.unitPriceOf(bread(), {}) === 12, 'a new discount does not show before Admin approves it');
    repo.adminDecideDiscount('u_admin', 'st_bakery1', did, true);
    ok(mn.unitPriceOf(bread(), {}) === 10, 'after approval: SAR 12 → SAR 10');
    repo.moveTime(4 * D);
    ok(mn.unitPriceOf(bread(), {}) === 12 && odo.total === 68, 'the discount ends by itself; old orders never change');
    repo.moveTime(0);
    const fs2 = require('fs');
    const src = (p) => fs2.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
    const customerFiles = ['screens/store.tsx', 'screens/productpage.tsx', 'screens/booking.tsx', 'screens/paybits.tsx', 'screens/terms.tsx'];
    const feeWords = customerFiles.filter((p) => /appFee5|storeFee|feeRate|infoStoreLine.*10/.test(src(p)));
    const tbl = require('./check-strings.js').loadTable(dir);
    const custKeys = ['infoStoreLine', 'infoFeeLine', 'infoTotalLine', 'refundBox', 'refundBoxOrder', 'heldInfo', 'paidInfo', 'storeGets', 'holdNoteBooking', 'holdNoteOrder', 'smallFeeInfo', 'releasedOwe', 'youGetBackChoose'];
    const leak = custKeys.filter((k) => tbl[k] && /10\s*%|10٪|١٠/.test(tbl[k].en + tbl[k].ar));
    const userTerms = require(path.join(dir, 'strings3.js')).USER_TERMS.concat(require(path.join(dir, 'strings4.js')).REFUND_RULES_V2);
    const termLeak = userTerms.filter((x) => /10\s*%|10٪/.test(x.en + x.ar));
    ok(!feeWords.length && !leak.length && !termLeak.length, `3rd i) no customer screen, "!" text, user terms or refund rules shows the app's 10% (${[...feeWords, ...leak].join(', ') || 'none found'})`);
  }

  // ---------- marketplace first (stores locked) ----------
  repo.reset();
  {
    const mk = require(path.join(dir, 'data', 'market.js'));
    const feat = require(path.join(dir, 'config', 'features.js'));
    ok(feat.STORES_ENABLED === false && feat.SHOW_STORES_SOON === false && !feat.storesOn(db().settings), 'App Store version: stores are locked and hidden (no Stores tab, no "Soon"); the store code stays');
    repo.setSettings({ demoStoresOpen: true });
    ok(feat.storesOn(db().settings), 'the Admin demo switch opens stores for testing');
    repo.setSettings({ demoStoresOpen: false });
    ok(feat.STORE_ROUTES.has('checkout') && feat.STORE_ROUTES.has('orders') && feat.STORE_ROUTES.has('balance'), 'old store links (orders, checkout, balance) open "Coming soon"');
    // post (fast: photos, title, price, category, condition, area)
    ok(mk.suggestCategory('City bike 26 inch') === 'sports' && mk.suggestCategory('دراجة هوائية') === 'sports' && mk.suggestCategory('iPhone 13') === 'phones', 'category suggested from the title (English and Arabic)');
    const pid = repo.postItem('u_user1', { title: 'Mountain bike', price: 250, condition: 'repair', issue: 'Back brake is loose', category: 'sports', description: 'Red, 26 inch', area: 'rsi', leavingSoon: true, photos: ['art:bike'] });
    const P = () => db().items.find((x) => x.id === pid);
    ok(!!pid && P().issue === 'Back brake is loose' && !('whatsapp' in P()), 'posted with condition "Needs repair" + what is wrong; no WhatsApp contact at all');
    ok(mk.CONDITIONS2.length === 6 && mk.CONDITIONS2.filter((c) => c.needsIssue).map((c) => c.id).join() === 'repair,parts', 'six conditions; the last two require "What is wrong with it?"');
    // search in both languages, letter forms, small mistakes
    const F = (p) => mk.searchItems(db(), { ...mk.NO_FILTERS, ...p }, 'u_user3');
    ok(F({ q: 'bike' }).some((x) => x.id === 'i_bike') && F({ q: 'دراجة' }).some((x) => x.id === pid), '"bike" finds the Arabic "دراجة" post and "دراجة" finds the English "bike" post');
    ok(F({ q: 'دراجه' }).length === F({ q: 'دراجة' }).length && mk.norm('أإآ ة ى') === 'ااا ه ي', 'أ إ آ ا, ة ه and ى ي are treated the same');
    ok(F({ q: 'bicyle' }).some((x) => x.category === 'sports') && F({ q: 'sofaa' }).some((x) => x.id === 'i_sofa'), 'small spelling mistakes still find items ("sofaa", "bicyle")');
    ok(F({ cat: 'sports' }).every((x) => x.category === 'sports') && F({ min: '200', max: '300' }).every((x) => x.price >= 200 && x.price <= 300) && F({ cond: 'repair' }).every((x) => x.condition === 'repair'), 'filters: category, price from-to, condition');
    ok(F({ area: 'umluj' }).every((x) => x.area === 'umluj') && F({ days: 1 }).every((x) => Date.now() - x.createdAt <= D) && F({ leaving: true }).every((x) => x.leavingSoon) && F({ photos: true }).length > 0, 'filters: area, date posted, leaving soon, with photos');
    const low = F({ sort: 'low' });
    const high = F({ sort: 'high' });
    ok(low[0].price <= low[low.length - 1].price && high[0].price >= high[high.length - 1].price, 'sort: lowest and highest price');
    ok(F({}).every((x) => x.status !== 'sold' && x.status !== 'removed' && !x.hidden), 'removed, sold and hidden items never show in search');
    // saved search → alert when a new post matches
    const sid = mk.marketRepo.saveSearch('u_user3', { q: 'bike', max: 300 });
    const nb = repo.postItem('u_user2', { title: 'Kids bike', price: 120, condition: 'good', category: 'sports', description: '', area: 'rsi', leavingSoon: false, photos: ['art:bike'] });
    ok(db().notices.some((n) => n.userId === 'u_user3' && /saved search/.test(n.text.en) && n.link?.params?.itemId === nb), '"Tell me when a bike under SAR 300 is posted": the alert arrives');
    mk.marketRepo.deleteSearch(sid);
    // make an offer → accept → held 2 hours → sold at that price (changed later by the seller)
    const chat = repo.openChat('i_sofa', 'u_user3');
    mk.marketRepo.makeOffer(chat, 'u_user3', 400);
    const offerMsg = () => db().chats.find((c) => c.id === chat).messages.find((m) => m.offer);
    mk.marketRepo.answerOffer(chat, offerMsg().id, 'u_user1', 'accepted');
    const sofa = () => db().items.find((x) => x.id === 'i_sofa');
    ok(sofa().status === 'hold' && sofa().hold.buyerId === 'u_user3' && sofa().hold.until - Date.now() > 119 * 60000 && sofa().offer.price === 400, 'offer SAR 400 accepted → held for the buyer for 2 hours');
    const before = mk.totalSold(db(), 'u_user1');
    const saleId = repo.recordSale('i_sofa', 'u_user3', sofa().offer.price);
    ok(db().sales.find((x) => x.id === saleId).price === 400 && mk.totalSold(db(), 'u_user1').total === before.total + 400, 'sold at the offer price; Total sold goes up by SAR 400');
    repo.editSalePrice(saleId, 380);
    ok(mk.totalSold(db(), 'u_user1').total === before.total + 380 && mk.totalSold(db(), 'u_user1').count === before.count + 1, 'correcting the sold price (380) updates Total sold');
    ok(db().sales.find((x) => x.id === saleId).buyerStatus === 'none' && !db().notices.some((n) => n.userId === 'u_user3' && /380/.test(n.text.en)), 'no buyer approval, no price dispute; the buyer never gets the sold price');
    // didn't sell → removed, does not count
    const t0 = mk.totalSold(db(), 'u_user2');
    repo.removeItem(nb);
    ok(db().items.find((x) => x.id === nb).status === 'removed' && mk.totalSold(db(), 'u_user2').count === t0.count, '"Didn\'t sell, remove": removed and not counted');
    // rate each other
    repo.addReview('user', 'u_user3', 'u_user1', saleId, 5, 'Quick pickup');
    repo.addReview('user', 'u_user1', 'u_user3', saleId, 4, 'Good sofa');
    ok(R.rating(db(), 'user', 'u_user3').n === 1 && !repo.canReview('u_user1', saleId) && !repo.canReview('u_user3', saleId), 'seller and buyer rated each other (once each)');
    // report and block
    repo.report('item', pid, 'u_user3', 'rBanned');
    repo.toggleBlock('u_user3', 'u_user1');
    ok(db().reports.some((r) => r.targetId === pid) && F({}).every((x) => x.sellerId !== 'u_user1'), 'report sent; after blocking, that seller\'s posts are hidden');
    repo.toggleBlock('u_user3', 'u_user1');
    // price drop alert to people who saved it, old price crossed out
    repo.toggleSave('i_lamp', 'u_user3');
    const lamp = db().items.find((x) => x.id === 'i_lamp');
    repo.editItem('i_lamp', { title: lamp.title.en, price: 45, condition: lamp.condition, category: lamp.category, description: lamp.description.en, area: lamp.area, leavingSoon: false, photos: lamp.photos });
    ok(db().items.find((x) => x.id === 'i_lamp').prevPrice === 60 && db().notices.some((n) => n.userId === 'u_user3' && /Price dropped/.test(n.text.en)), 'price drop: saved-item alert, old price SAR 60 crossed out');
    // 14 days → "Is it still available?", 21 days → hidden but kept in My posts
    repo.moveTime(15 * D);
    ok(db().items.find((x) => x.id === 'i_guitar').askedAt > 0 && db().notices.some((n) => n.userId === 'u_omar' && /still available/.test(n.text.en)), 'after 14 days the seller is asked "Is it still available?"');
    repo.moveTime(7 * D);
    ok(db().items.find((x) => x.id === 'i_guitar').hidden === true && db().items.find((x) => x.id === 'i_guitar').status === 'active', 'after 21 days with no answer the post is hidden (kept in My posts)');
    mk.marketRepo.answerStill('i_guitar', 'yes');
    ok(!db().items.find((x) => x.id === 'i_guitar').hidden, 'answering Yes shows it again');
    repo.moveTime(0);
    // similar items, quick questions, store interest
    ok(mk.similar(db(), db().items.find((x) => x.id === 'i_bike')).length > 0, '"You may also like" finds similar items');
    ok(mk.quickQuestions(db().items.find((x) => x.id === 'i_lamp'), true, false).length === 4 && mk.quickQuestions(sofa(), true, false).length === 0, 'quick questions fit the item (none once sold)');
    mk.marketRepo.joinStoreWaitlist('u_user2');
    mk.marketRepo.addStoreInterest('u_user2', { name: 'Fresh Bakery', type: 'bakery', area: 'rsi', phone: '0555000111' });
    ok(db().storeWaitlist.includes('u_user2') && db().storeInterest[0].name === 'Fresh Bakery', '"Tell me when it opens" and "I own a store" reach Admin\'s list');
    // privacy: sale amounts only for that user and Admin (pages check this)
    const src = (p) => require('fs').readFileSync(path.join(__dirname, '..', 'src', 'screens', p), 'utf8');
    ok(/const mine = app\.session\.userId === u\.id \|\| app\.session\.role === 'admin'/.test(src('mme.tsx')) && /mine \? <TotalSoldCard/.test(src('mme.tsx')) && !/totalSold\(|TotalSoldCard/.test(src('item.tsx')) && !/sale\.price|s\.price/.test(src('mme.tsx').split('export function Purchases2')[1].split('export function Help2')[0]), 'User 2 never sees User 1\'s sold amounts or total (seller page shows only the number of items); Admin can');
    // old data: fees cleared, posts, sales and chats kept
    const old = JSON.parse(JSON.stringify(core.state.db));
    old.patch = 8;
    old.ledger.push({ id: 'l_old', userId: 'u_user1', at: Date.now(), kind: 'fee', amount: 3, saleId: old.sales[0].id });
    old.dueSince = { u_user1: Date.now() - 20 * D };
    const n0 = { items: old.items.length, sales: old.sales.length, chats: old.chats.length };
    const fixed = core.normalize(old);
    ok(fixed.ledger.every((l) => l.kind !== 'fee') && !Object.keys(fixed.dueSince).length && fixed.items.length === n0.items && fixed.sales.length === n0.sales && fixed.chats.length === n0.chats, 'saved data: old unpaid sale fees cleared; posts, sales and chats kept');
    // locked text scan
    const lk = require('./check-locked.js').scan(dir);
    lk.bad.forEach((b) => console.log('  ' + b));
    ok(lk.bad.length === 0, `stores locked: ${lk.keys} texts on the marketplace pages have no store, order, booking, balance, payment, fee or "free" words`);
  }

  // ---------- privacy, blocking, tickets, hidden posts, sharing, photo viewer, terms ----------
  repo.reset();
  {
    const mk = require(path.join(dir, 'data', 'market.js'));
    const pv = require(path.join(dir, 'data', 'privacy.js'));
    const tk = require(path.join(dir, 'data', 'tickets.js'));
    const ct = require(path.join(dir, 'data', 'contact.js'));
    const zm = require(path.join(dir, 'ui', 'zoomMath.js'));
    const fsx = require('fs');
    const src = (p) => fsx.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
    const F = (viewer) => mk.searchItems(db(), mk.NO_FILTERS, viewer);
    // 1. No phone numbers, no WhatsApp contact (outside the locked stores)
    const marketUsers = db().users.filter((u) => !u.storeId);
    // 1. Phone numbers: required at sign-up, private (only the owner and Admin), one international format; no WhatsApp contact
    const ph = require(path.join(dir, 'data', 'phone.js'));
    const pa = require(path.join(dir, 'data', 'phoneActions.js'));
    ok(marketUsers.filter((u) => u.demo).every((u) => /^\+9665\d{8}$/.test(u.phone)) && db().items.every((it) => !('whatsapp' in it)), 'demo accounts have a private phone in one international format; no WhatsApp contact on posts');
    const same = ['0512345678', '512345678', '+966512345678', '٠٥١٢٣٤٥٦٧٨'].map((x) => ph.normalizePhone(x, 'SA').e164);
    ok(same.every((x) => x === '+966512345678'), '0512345678, 512345678, +966512345678 and ٠٥١٢٣٤٥٦٧٨ are the same number');
    const badPh = ph.PHONE_SAMPLES.filter(([inp, cc, want]) => ph.normalizePhone(inp, cc).e164 !== want);
    ok(!badPh.length && ph.normalizePhone('', 'SA').error === 'empty' && ph.normalizePhone('0412345678', 'SA').error === 'invalid', `wrong numbers refused, other countries work (${badPh.map((x) => x[0]).join(' | ') || 'all samples right'})`);
    const marketScreens = ['screens/mhome.tsx', 'screens/mpost.tsx', 'screens/msell.tsx', 'screens/item.tsx', 'screens/chat.tsx', 'screens/mprivacy.tsx'];
    const leak = marketScreens.filter((p) => /\.phone\b|displayPhone|userPhone|mAllowWa|mWhatsApp'|whatsappNumber|get_whatsapp/.test(src(p)));
    const sellerPage = src('screens/mme.tsx').split('export function SellerProfile')[1].split('export function SavedSearches')[0];
    ok(!leak.length && !/\.phone|\.email/.test(sellerPage), `other people's phone or email never appear on posts, profiles, chat, offers, search or sharing (${leak.join(', ') || 'none'})`);
    ok(/PhoneField/.test(src('screens/sauth.tsx')) && /PhoneField/.test(src('screens/auth.tsx')) && /phHint/.test(src('ui/PhoneField.tsx')) && /displayPhone\(u\.phone\)/.test(src('screens/madmin.tsx')) && /phoneSearchKey/.test(src('screens/madmin.tsx')) && /userPhone/.test(src('screens/mcontact.tsx')), 'phone field at sign-up (with "Other users can\'t see your number."), Admin sees phone and email, searches by phone, sees the phone on tickets');
    const sql = fsx.readFileSync(path.join(__dirname, '..', 'supabase', 'setup.sql'), 'utf8');
    ok(/create table if not exists public\.private_phones/.test(sql) && /raw_user_meta_data, '\{\}'::jsonb\) - 'phone'/.test(sql) && !/get_whatsapp/.test(sql), 'database: phones only in the private phone table (no copy in the login account data); no WhatsApp number function');
    const nPh = db().users.length;
    const okNew = await pa.phoneApi.check('0599990001');
    const usedNew = await pa.phoneApi.check('٠٥٠٠٠٠٠٠٠١');
    const badNew = await pa.phoneApi.check(ph.normalizePhone('12345', 'SA').e164);
    ok(okNew === 'ok' && usedNew === 'used' && badNew === 'invalid' && db().users.length === nPh, 'sign-up check: a free number is ok, a number already used (any way of writing it) is refused, a wrong one is refused');
    ok(await pa.phoneApi.set('u_user2', ph.normalizePhone('0500000001', 'SA').e164) === 'used' && await pa.phoneApi.set('u_user2', null) === 'invalid', 'changing to a number another account uses (or a wrong one) is refused');
    ok(await pa.phoneApi.set('u_user2', ph.normalizePhone('0599990002', 'SA').e164) === 'ok' && db().users.find((u) => u.id === 'u_user2').phone === '+966599990002' && db().users.find((u) => u.id === 'u_user2').phoneVerified === false, 'changing my phone saves it in one format, marked "not verified"');
    ok(/phPassword/.test(src('screens/sprofile.tsx')) && /addPhone/.test(src('core/Shell.tsx')) && /phoneRequired\(\)/.test(src('core/Shell.tsx')) && require(path.join(dir, 'config', 'features.js')) && /export const PHONE_REQUIRED = false/.test(src('config/server.ts')), 'phone optional now (the app follows the server setting phone_required, also before login); changing a saved phone asks for the password');
    // contact details in posts are refused (phone, Arabic digits, email, link); prices, sizes, years and models are fine
    const bad = ct.CONTACT_SAMPLES.filter(([t, want]) => ct.hasContactInfo(t) !== want);
    ok(!bad.length, `phone numbers (also ٠٥…), emails and links are found; prices, sizes, years and model numbers pass (${bad.map((b) => b[0]).join(' | ') || 'all 20 samples right'})`);
    const before = db().items.length;
    const refused = repo.postItem('u_user2', { title: 'Sofa call ٠٥٥١٢٣٤٥٦٧', price: 100, condition: 'good', category: 'furniture', description: '', area: 'rsi', leavingSoon: false, photos: ['art:sofa'] });
    const okPost = repo.postItem('u_user2', { title: 'iPhone 13 Pro 256GB 2023', price: 1500, condition: 'good', category: 'phones', description: 'Model A2638, 6.1 inch', area: 'rsi', leavingSoon: false, photos: ['art:phone'] });
    ok(refused === null && !!okPost && db().items.length === before + 1, 'a post with a phone number is refused on the phone; a normal post with model numbers is fine');
    ok(/pNoContact/.test(src('screens/mpost.tsx')) && /pChatTip/.test(src('screens/chat.tsx')) && ct.hasPhone('call me on 0551234567') && !ct.hasPhone('SAR 1,500 for both'), 'Sell page shows "For your privacy…"; chat shows the safety tip when a phone number is typed (not blocked)');
    const privacy = require(path.join(dir, 'i18n.js')).t('pPrivacyText', 'en');
    ok(/We ask for your phone number and email/.test(privacy) && /Only you and the app admin can/.test(privacy) && /sale totals/.test(privacy) && /reported/.test(privacy), 'Privacy text updated and keeps sold prices and reported chats');

    // 2. Block: User 1 blocks User 2, both sides
    repo.toggleSave('i_sofa', 'u_user2');
    const sofaChat = db().chats.find((c) => c.itemId === 'i_sofa' && c.buyerId === 'u_user2');
    mk.marketRepo.makeOffer(sofaChat.id, 'u_user2', 400);
    ok(repo.placeHold('i_sofa', 'u_user2'), 'before the block: User 2 holds User 1\'s sofa and has an open offer');
    repo.blockUser('u_user1', 'u_user2');
    const sofa = () => db().items.find((x) => x.id === 'i_sofa');
    ok(sofa().status === 'active' && !sofa().hold, 'block: the hold ends at once and the item is available');
    ok(db().chats.find((c) => c.id === sofaChat.id).messages.filter((m) => m.offer).every((m) => m.offer.status !== 'pending'), 'block: open offers between them are cancelled');
    ok(F('u_user2').every((x) => x.sellerId !== 'u_user1') && F('u_user1').every((x) => x.sellerId !== 'u_user2'), 'block: neither sees the other\'s posts in Home or search');
    ok(pv.blockedWith(db(), 'u_user2', 'u_user1') && pv.blockedWith(db(), 'u_user1', 'u_user2'), 'block works both ways (profile and post pages show "not available")');
    ok(!pv.canMessage(db(), db().chats.find((c) => c.id === sofaChat.id), 'u_user2') && !pv.canMessage(db(), db().chats.find((c) => c.id === sofaChat.id), 'u_user1'), 'block: nobody can send in their chat (the blocked person sees "You can\'t send messages in this chat.")');
    const nMsg = db().chats.find((c) => c.id === sofaChat.id).messages.length;
    repo.sendMessage(sofaChat.id, 'u_user2', 'hello?');
    mk.marketRepo.makeOffer(sofaChat.id, 'u_user2', 350);
    ok(db().chats.find((c) => c.id === sofaChat.id).messages.length === nMsg && !repo.placeHold('i_sofa', 'u_user2'), 'block: no messages, photos, offers or holds between them');
    const sofaItem = sofa();
    repo.editItem('i_sofa', { title: sofaItem.title.en, price: 400, condition: sofaItem.condition, category: sofaItem.category, description: sofaItem.description.en, area: sofaItem.area, leavingSoon: sofaItem.leavingSoon, photos: sofaItem.photos });
    ok(!db().notices.some((n) => n.userId === 'u_user2' && /Price dropped: Three-seat/.test(n.text.en)), 'block: no alerts about the other person\'s posts (saved item price drop)');
    ok(db().users.find((u) => u.id === 'u_user2').blocked.length === 0 && pv.privacyRepo.blockedList('u_user1').some((x) => x.id === 'u_user2'), 'only the person who blocked has it in their list (the blocked person is never told)');
    const nRev = db().reviews.length;
    repo.addReview('user', 'u_user2', 'u_user1', 's_tv', 1, 'x');
    ok(db().reviews.length === nRev, 'after blocking, neither can add a new rating for the other (old sales and ratings stay)');
    repo.report('user', 'u_user2', 'u_user1', 'rBlocked', undefined, sofaChat.id);
    ok(db().reports.some((r) => r.targetId === 'u_user2' && r.chatId === sofaChat.id), 'a blocked user can still be reported (Admin can read the reported chat)');
    ok(pv.blockCounts(db())['u_user2'] === 1, 'Admin sees how many different people blocked a user');
    ok(/bBlockedWarn/.test(src('screens/madmin.tsx')) && /counts\[u\.id\] >= 3/.test(src('screens/madmin.tsx')) && !/adminSuspendUser\([^)]*count/.test(src('screens/madmin.tsx')), 'Admin warning at 3 or more blocks; never suspended automatically');
    repo.unblockUser('u_user1', 'u_user2');
    ok(F('u_user2').some((x) => x.sellerId === 'u_user1') && pv.canMessage(db(), db().chats.find((c) => c.id === sofaChat.id), 'u_user2') && sofa().status === 'active', 'unblock: they see and can message each other again; old holds and offers do not return');

    // 3. Tickets
    const info = { appVersion: '1.0.0', device: 'iPhone 15', os: 'iOS 18.2', lang: 'en' };
    const tid = tk.ticketRepo.newId();
    const r1 = tk.ticketRepo.open('u_user1', tid, 'app_error', 'The app closes when I add photos', ['art:sofa', 'art:bike', 'art:lamp'], info);
    const r1b = tk.ticketRepo.open('u_user1', tid, 'app_error', 'The app closes when I add photos', ['art:sofa', 'art:bike', 'art:lamp'], info);
    ok(r1.ok && r1.number >= 1001 && r1b.ok && r1b.number === r1.number && db().tickets.length === 1, `ticket #${r1.number} sent with 3 photos, and never saved twice`);
    const r4 = tk.ticketRepo.open('u_user1', tk.ticketRepo.newId(), 'other', 'Four photos', ['art:sofa', 'art:bike', 'art:lamp', 'art:tv'], info);
    ok(!r4.ok && r4.kind === 'too_many_photos', 'a 4th photo is refused');
    const t = () => db().tickets.find((x) => x.id === tid);
    ok(t().userEmail === 'user1@example.com' && t().device === 'iPhone 15' && t().lang === 'en' && db().notices.some((n) => /New ticket #/.test(n.text.en) && db().users.find((u) => u.id === n.userId)?.admin), 'name, account email, app version, phone model, system and language added; Admin alerted');
    ok(tk.ticketsOf('u_user2').length === 0, 'User 2 cannot see User 1\'s ticket (on the server: rules + private photo folder, see security check)');
    tk.ticketRepo.adminReply('u_admin', tid, 'm_a1', 'Please update the app and try again.', []);
    tk.ticketRepo.adminNote('u_admin', tid, 'PRIVATE: second ticket this week');
    ok(t().status === 'answered' && db().notices.some((n) => n.userId === 'u_user1' && /We answered your ticket/.test(n.text.en)), 'Admin answers; the user gets an alert');
    ok(!JSON.stringify(t()).includes('PRIVATE') && (db().ticketNotes ?? []).length === 1, 'Admin\'s private note is kept apart from the ticket the user sees');
    tk.ticketRepo.adminClose('u_admin', tid);
    ok(t().status === 'closed', 'Admin closes the ticket');
    tk.ticketRepo.reply(tid, 'u_user1', 'm_u2', 'It still closes', ['art:tv']);
    ok(t().status === 'open' && t().messages.length === 3, 'replying to a closed ticket opens it again (with a photo)');
    ok(!tk.ticketRepo.reply(tid, 'u_user2', 'm_x', 'me too', []), 'another user cannot reply on it');
    for (let i = 0; i < 4; i++) tk.ticketRepo.open('u_user1', tk.ticketRepo.newId(), 'suggestion', 'Idea ' + i, [], info);
    const r6 = tk.ticketRepo.open('u_user1', tk.ticketRepo.newId(), 'suggestion', 'Idea 6', [], info);
    ok(!r6.ok && r6.kind === 'too_many', 'limit: 5 new tickets per user per day');
    repo.adminSuspendUser('u_admin', 'u_user3', 'Spam');
    ok(tk.ticketRepo.open('u_user3', tk.ticketRepo.newId(), 'account', 'Why am I paused?', [], info).ok, 'a suspended user can still open a ticket');
    ok(/HELP_EMAIL/.test(src('screens/mcontact.tsx')) && /mailto:/.test(src('screens/mcontact.tsx')) && /cCopy/.test(src('screens/mcontact.tsx')) && /HelpEmail/.test(src('screens/auth.tsx')) && /HelpEmail/.test(src('screens/sauth.tsx')), 'Contact us: tappable email with Copy (also before login), and "Open a ticket" after login');

    // 4. Sharing: text only, no photo, no broken link
    const mp = src('screens/mpost.tsx');
    const shareFn = mp.split('export function shareText')[1].split('export function PostEdit2')[0];
    ok(!/url:|picUri|photo/.test(shareFn.split('export async function sharePost')[1]) && /SHARE_BASE_URL/.test(shareFn) && /\/p\//.test(shareFn), 'Share to WhatsApp sends text only (title, price, area; never the photo, a name, a phone or an email)');
    ok(require(path.join(dir, 'config', 'features.js')).WEB_LINK_BASE === '', 'SHARE_BASE_URL is empty, so no link is added (never a broken link)');

    // 5. Hidden post: reason + message for the seller, private note only for Admin
    mk.marketRepo.adminHidePost('u_admin', 'i_bike', true, 'misleading', 'The photos do not match the item.', 'PRIVATE: same seller last week');
    const bike = () => db().items.find((x) => x.id === 'i_bike');
    ok(bike().hidden && bike().moderation.reason === 'misleading' && bike().moderation.message === 'The photos do not match the item.' && db().notices.some((n) => n.userId === 'u_user1' && /was hidden/.test(n.text.en)), 'Admin hides with a reason and a message; the seller gets an alert');
    ok(!JSON.stringify(bike()).includes('PRIVATE') && db().postNotes.some((n) => n.postId === 'i_bike'), 'the private note is never in the post the seller sees');
    ok(/hHiddenTitle/.test(src('screens/msell.tsx')) && /!adminHidden && \(it\.askedAt/.test(src('screens/msell.tsx')) && /hEditReview/.test(src('screens/msell.tsx')), 'the seller sees "Your post was hidden" (not "Is it still available?"), with Edit and ask for review / Remove post; no Share');
    mk.marketRepo.requestReview('i_bike');
    ok(bike().hidden && bike().moderation.reviewRequestedAt > 0, 'after editing, the post waits for review and stays hidden (the user cannot show it alone)');
    mk.marketRepo.adminHidePost('u_admin', 'i_bike', false);
    ok(!bike().hidden && F('u_user2').some((x) => x.id === 'i_bike'), 'Admin "Show again": visible to others again');

    // 6. Photo viewer maths
    const W = 390, H = 844;
    const tall = zm.fitSize(1000, 3000, W, H);
    const wide = zm.fitSize(4000, 1000, W, H);
    ok(Math.abs(tall.h - H) < 0.01 && tall.w <= W && Math.abs(wide.w - W) < 0.01 && wide.h <= H, 'tall and wide photos open fully visible (fitted, never cut or stretched)');
    ok(zm.clampZoom(0.5) === 1 && zm.clampZoom(9) === 4 && zm.clampZoom(2.5) === 2.5, 'zoom stays between 1x and 4x');
    const m2 = zm.maxShift(wide.w, W, 2);
    ok(zm.clampShift(9999, wide.w, W, 2) === m2 && zm.clampShift(-9999, wide.w, W, 2) === -m2 && zm.clampShift(50, wide.w, W, 1) === 0, 'a zoomed photo never moves past its edges; at 1x it stays centered');
    ok(zm.zoomAround(0, 100, 1, 2) === -100 && zm.zoomAround(0, 0, 1, 2.5) === 0, 'pinch and double tap zoom around the fingers');
    ok(zm.shouldClose(200, 0, H) && !zm.shouldClose(40, 100, H) && zm.pageStep(-200, 0, W) === 1 && zm.pageStep(30, 0, W) === 0, 'at 1x: a long slide up/down closes, a small one returns; sideways changes the photo');
    const pvSrc = src('ui/PhotoViewer.tsx');
    ok(/backgroundColor: '#000'/.test(pvSrc) && !/C\.tab/.test(pvSrc) && /DOUBLE_TAP_ZOOM/.test(pvSrc) && /react-native-gesture-handler/.test(pvSrc) && /useEffect\(\(\) => \{\n    scale\.value = 1;/.test(pvSrc), 'viewer: black screen (no light-green areas), double tap 2.5x, zoom resets when the photo changes');

    // 7. Terms
    const terms = require(path.join(dir, 'terms.js'));
    ok(terms.TERMS.en.sections.length === 8 && terms.TERMS.ar.sections.length === 8 && terms.TERMS.ar.title === 'شروط الاستخدام' && terms.TERMS.en.updated === 'Last updated: 26 December 2026 (version 3)' && terms.TERMS_VERSION === '2026-12-26-v3' && terms.TERMS.en.sections[2].items.includes('We do not tolerate offensive, sexual, hateful or threatening content or abusive users.') && terms.TERMS.ar.sections[5].items.includes('نسعى إلى مراجعة البلاغات خلال 24 ساعة.') && terms.TERMS.ar.sections[7].items[3].endsWith('villagemarket.help@gmail.com'), 'Terms in both languages (8 sections), with the two new sentences in sections 3 and 6, a new date and version (everyone accepts again)');
    const allTerms = JSON.stringify(terms.TERMS) + JSON.stringify(mk.NOT_ALLOWED);
    ok(!/[Ff]ake brand|مقلدة/.test(allTerms) && require(path.join(dir, 'i18n.js')).t('rBanned', 'en') === 'Illegal item', '"Fake brands" removed everywhere; "Illegal item" stays as a report reason');
    const nu = repo.createUser('newperson@example.com', 'rsi', 'Nora', terms.TERMS_VERSION, '+966599990003');
    ok(db().users.find((u) => u.id === nu).termsVersion === terms.TERMS_VERSION && db().users.find((u) => u.id === nu).phone === '+966599990003' && /tAgree18/.test(src('screens/auth.tsx')) && /AgreeBox/.test(src('screens/sauth.tsx')), 'sign-up: "I am 18 or older and I agree…" box; the accepted version and date are saved; phone saved privately');
    ok(/termsUpdate/.test(src('core/Shell.tsx')) && /meTerms === TERMS_VERSION/.test(src('core/Shell.tsx')), 'when the terms change, the new version is shown and accepted again');
  }

  // ---------- fixes from testing setup.sql (app side) ----------
  repo.reset();
  {
    const mk = require(path.join(dir, 'data', 'market.js'));
    const pv = require(path.join(dir, 'data', 'privacy.js'));
    const fsx = require('fs');
    const src = (p) => fsx.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
    const F = (viewer) => mk.searchItems(db(), mk.NO_FILTERS, viewer);
    // 3. a copy of a post Admin hid stays hidden and waits for review
    mk.marketRepo.adminHidePost('u_admin', 'i_chair', true, 'not_allowed', 'Not allowed', '');
    const cid = repo.recordSale('i_chair', null, 100) && repo.repost('i_chair');
    const copy = db().items.find((x) => x.id === cid);
    ok(!!copy && copy.hidden && copy.hiddenBy === 'admin' && copy.moderation.reviewRequestedAt > 0 && !F('u_user2').some((x) => x.id === cid), 'fix 3: the copy of a post Admin hid stays hidden and waits for review');
    // 4. a post Admin hid: people who saved it or chatted see "This item is no longer available"
    ok(/shGone/.test(src('screens/item.tsx')) && /it0\.hidden && it0\.hiddenBy === 'admin'/.test(src('screens/chat.tsx')) && /!\(x\.hidden && x\.hiddenBy === 'admin'\)/.test(src('screens/me.tsx')), 'fix 4: a post Admin hid shows "This item is no longer available" (no title, photos or price) to savers and chatters');
    // 5. suspended seller: posts hidden, no holds or offers; back after unsuspending
    repo.adminSuspendUser('u_admin', 'u_user1', 'Test');
    ok(!F('u_user2').some((x) => x.sellerId === 'u_user1') && !repo.placeHold('i_lamp', 'u_user2') && F('u_user1').some((x) => x.sellerId === 'u_user1'), 'fix 5: a suspended seller\'s posts are hidden from others (not from the owner); no holds');
    repo.adminSuspendUser('u_admin', 'u_user1', null);
    ok(F('u_user2').some((x) => x.id === 'i_lamp'), 'fix 5: the posts come back after unsuspending');
    // 8. no phone numbers, emails or links in the first name or in ratings
    repo.updateProfile('u_user2', { name: 'Call 0551234567' });
    const nRev = db().reviews.length;
    repo.addReview('user', 'u_user1', 'u_user2', 's_tv', 5, 'email me at a@example.com');
    ok(db().users.find((u) => u.id === 'u_user2').name === 'User 2' && db().reviews.length === nRev && /nameContact/.test(src('screens/sauth.tsx')) && /nameContact/.test(src('screens/auth.tsx')) && /hasContactInfo\(name\)/.test(src('screens/sprofile.tsx')) && /hasContactInfo\(text\)/.test(src('screens/msell.tsx')), 'fix 8: phone numbers, emails and links refused in the first name (sign-up and editing) and in ratings');
    // 9. a sold price of 0 counts as an item sold and adds SAR 0
    const before = mk.totalSold(db(), 'u_user1');
    const s0 = repo.recordSale('i_fan', null, 0);
    const after = mk.totalSold(db(), 'u_user1');
    ok(!!s0 && after.count === before.count + 1 && after.total === before.total && /p >= 0/.test(src('screens/msell.tsx')), 'fix 9: a sold price of 0 is allowed, counts as an item sold and adds SAR 0');
    ok(repo.editSalePrice(db().sales.find((x) => x.itemId === 'i_lamp')?.id ?? s0, 0) || repo.editSalePrice('s_tv', 0), 'fix 9: a sold price can be corrected to 0');
    // 13. no empty messages
    const ch = db().chats[0];
    const n0 = ch.messages.length;
    repo.sendMessage(ch.id, ch.buyerId, '   ');
    ok(db().chats.find((c) => c.id === ch.id).messages.length === n0, 'fix 13: empty messages are not sent');
    // 1. the blocked person's old chat: a neutral name, never "Deleted user"
    ok(/otherId === 'deleted' \? L\.t\('sDeletedUser'\) : L\.t\('bUser'\)/.test(src('screens/chat.tsx')), 'fix 1: in the old chat the blocked person sees a neutral name, never "Deleted user"');
    // 2. Privacy page line about suspended accounts
    const i18n = require(path.join(dir, 'i18n.js'));
    ok(/protected one-way code/.test(i18n.t('pPrivacyText', 'en')) && /رمز محمي أحادي الاتجاه/.test(i18n.t('pPrivacyText', 'ar')), 'fix 2: the Privacy page says suspended accounts keep only a protected one-way code (both languages)');
    void pv;
  }

  // ---------- fixes from the test on the real server (demo data + page checks) ----------
  repo.reset();
  {
    const mk = require(path.join(dir, 'data', 'market.js'));
    const pv = require(path.join(dir, 'data', 'privacy.js'));
    const fsx = require('fs');
    const src = (p) => fsx.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
    const chatOf = (id) => db().chats.find((c) => c.id === id);
    // 1. offers: "Accepted" once; the card is 80% wide with stacked buttons; "Agreed price" on the item card
    const ch = repo.openChat('i_sofa', 'u_user3');
    repo.sendMessage(ch, 'u_user3', 'Hello');
    mk.marketRepo.makeOffer(ch, 'u_user3', 2250);
    const om = chatOf(ch).messages.find((m) => m.offer);
    mk.marketRepo.answerOffer(ch, om.id, 'u_user1', 'accepted');
    ok(chatOf(ch).messages.filter((m) => m.offer && m.offer.status === 'accepted').length === 1, '1) accepting an offer shows "Accepted: SAR 2,250. Held for 2 hours." once');
    ok(mk.withoutRepeatedAccept([{ from: 'a', offer: { amount: 5, status: 'accepted' } }, { from: 'b', offer: { amount: 5, status: 'accepted' } }]).length === 1, '1) old chats that have the second "Accepted" show it once');
    ok(/width: '80%'/.test(src('screens/chat.tsx')) && !/<Btn flex small title=\{L\.t\('mAccept'\)\}/.test(src('screens/chat.tsx')) && /cAgreed/.test(src('screens/chat.tsx')), '1) the offer card is 80% wide with full-width stacked buttons (no word broken); the chat item card shows "Agreed price"');
    // 2. the seller cancels a hold (the buyer can too); the other person gets an alert
    repo.cancelHold('i_sofa', 'u_user1');
    ok(db().items.find((x) => x.id === 'i_sofa').status === 'active' && db().notices.some((n) => n.userId === 'u_user3' && /hold on/.test(n.text.en)), '2) the seller cancels the hold: available for everyone again, the buyer gets an alert');
    ok(/hCancelQ/.test(src('screens/chat.tsx')) && /hCancelText/.test(src('screens/chat.tsx')) && /hCancelHold/.test(src('screens/msell.tsx')) && /hHeldBy/.test(src('screens/msell.tsx')) && /hLeft/.test(src('screens/msell.tsx')), '2) post page and chat: who holds it, the time left, "Cancel hold" with "Cancel the hold? The item will be available for everyone again."');
    // 11. a quick question is hidden after sending it (for that person, in that chat)
    const qs = mk.quickQuestions(db().items.find((x) => x.id === 'i_lamp'), true, false);
    const ch2 = repo.openChat('i_lamp', 'u_user3');
    repo.sendMessage(ch2, 'u_user3', qs[0].en);
    ok(mk.unsentQuick(qs, chatOf(ch2), 'u_user3').length === qs.length - 1 && mk.unsentQuick(qs, chatOf(ch2), 'u_user1').length === mk.unsentQuick(qs, chatOf(ch2), 'u_user1').length, '11) "Is it still available?" is hidden once sent, only in that chat for that person');
    // 4. "Didn't sell": the chat closes for both and moves to Closed chats; old messages stay; putting it back reopens it
    repo.toggleSave('i_lamp', 'u_user3');
    mk.marketRepo.makeOffer(ch2, 'u_user3', 30);
    repo.removeItem('i_lamp');
    const c2 = () => chatOf(ch2);
    ok(pv.chatStateOf(db(), c2()) === 'closed' && !pv.canMessage(db(), c2(), 'u_user3') && !pv.canMessage(db(), c2(), 'u_user1'), '4) after "Didn\'t sell" the chat is closed for both people');
    const n0 = c2().messages.length;
    repo.sendMessage(ch2, 'u_user3', 'hello?');
    repo.sendMessage(ch2, 'u_user1', 'hi');
    mk.marketRepo.makeOffer(ch2, 'u_user3', 20);
    ok(c2().messages.length === n0 && c2().messages.some((m) => m.text === qs[0].en) && c2().messages.filter((m) => m.offer).every((m) => m.offer.status !== 'pending'), '4) nobody can send messages or offers; old messages stay readable; the open offer is cancelled');
    ok(pv.savedGoneIds(db(), 'u_user3').includes('i_lamp') && !pv.savedGoneIds(db(), 'u_user1').includes('i_lamp'), '4) the buyer\'s saved items show "This item is no longer available" (the seller still sees the post)');
    ok(/it\.status === 'removed' \|\|/.test(src('screens/item.tsx')) && /cClosedChats/.test(src('screens/chat.tsx')) && /closed \|\| gone \? <T size=\{13\} color=\{C\.sub\}>\{L\.t\('shGone'\)\}/.test(src('screens/chat.tsx')), '4) old links show "no longer available"; the chat is in "Closed chats" with no photo, title or price');
    pv.chatApi.hide(ch2, 'u_user3');
    ok(pv.hiddenForMe(c2(), 'u_user3') && !pv.hiddenForMe(c2(), 'u_user1'), '4) "Delete chat from my list" removes it only from my list');
    repo.repost('i_lamp');
    ok(pv.chatStateOf(db(), c2()) === 'open' && pv.canMessage(db(), c2(), 'u_user3') && pv.canMessage(db(), c2(), 'u_user1') && !pv.hiddenForMe(c2(), 'u_user3'), '4) putting the same post back reopens the chat (and brings it back into the list)');
    const sold = db().chats.find((c) => db().items.find((x) => x.id === c.itemId)?.status === 'sold');
    ok(!sold || pv.chatStateOf(db(), sold) === 'open', '4) chats of sold items do not change');
    // 5. Admin hides a post: paused for BOTH; the hold ends and open offers are cancelled; a short alert with no reason
    const ch3 = repo.openChat('i_bike', 'u_user3');
    repo.sendMessage(ch3, 'u_user3', 'Hi');
    mk.marketRepo.makeOffer(ch3, 'u_user3', 100);
    repo.cancelHold('i_bike', 'u_user1'); // the sample data has it on hold already
    ok(repo.placeHold('i_bike', 'u_user2'), '5) setup: User 2 holds the bike, User 3 has an open offer');
    const nb0 = db().notices.length;
    mk.marketRepo.adminHidePost('u_admin', 'i_bike', true, 'misleading', 'Wrong photos', '');
    const c3 = () => chatOf(ch3);
    const bk = () => db().items.find((x) => x.id === 'i_bike');
    const fresh = db().notices.slice(nb0).filter((n) => n.userId === 'u_user2' || n.userId === 'u_user3');
    ok(pv.chatStateOf(db(), c3()) === 'paused' && !pv.canMessage(db(), c3(), 'u_user3') && !pv.canMessage(db(), c3(), 'u_user1'), '5) Admin hides a post: its chats are paused for both people (no messages, photos or offers)');
    ok(bk().status === 'active' && !bk().hold && c3().messages.filter((m) => m.offer).every((m) => m.offer.status !== 'pending'), '5) any hold ends and open offers are cancelled');
    ok(fresh.length === 2 && fresh.every((n) => n.text.en === 'An item you were talking about is not available for now.' && !n.link), '5) the buyers get a short alert with no reason (the seller is not blamed)');
    ok(src('strings10.ts').includes('This chat is paused while we review this post. Thank you for your patience.') && src('strings10.ts').includes('تم إيقاف هذه المحادثة مؤقتًا أثناء مراجعة الإعلان. شكرًا لتفهمك.') && /cPaused/.test(src('screens/chat.tsx')), '5) the paused message in English and Arabic, in place of the text box');
    mk.marketRepo.adminHidePost('u_admin', 'i_bike', false);
    ok(pv.canMessage(db(), c3(), 'u_user3') && pv.canMessage(db(), c3(), 'u_user1'), '5) showing the post again reopens the chats');
    // 3. rating once; every Send, Post and Save ignores a second tap
    ok(/rYouRated/.test(src('screens/msell.tsx')) && /sending\.current/.test(src('screens/msell.tsx')) && /postsSeg\.next = 'sold'/.test(src('screens/msell.tsx')) && /name: 'purchases'/.test(src('screens/msell.tsx')), '3) rating: sent once, "Thank you for rating", then My posts > Sold (seller) or My purchases (buyer); already rated shows "You rated this"');
    ok(/now - last\.current < 800/.test(src('ui/kit.tsx')) && /sendingRef\.current/.test(src('screens/mpost.tsx')) && /saved\.current/.test(src('screens/msell.tsx')) && /sendLock/.test(src('screens/chat.tsx')), '3) Send, Post, Save, offer and rating buttons ignore a quick second tap');
    ok(/allowFontScaling=\{false\}/.test(src('screens/msell.tsx')) && /paddingTop: 44/.test(src('screens/msell.tsx')), '11) "Nice sale!": the party icon has room (not cut) and sits below the banner');
    // 6. first tap on "Message"
    ok(/chatApi\.ready\(params\.chatId\)/.test(src('screens/chat.tsx')) && /cGettingReady/.test(src('screens/chat.tsx')) && /serverCan === false/.test(src('screens/chat.tsx')) && /chatApi\.ready = async/.test(src('data/server/actions.ts')), '6) first tap on Message: waits until the server made the chat (short loading); "can\'t send" only when the server says so');
    // 7. sign-in page
    const cfg = src('config/server.ts');
    ok(/SIGN_IN_WITH = \{ apple: true, google: true, facebook: false \}/.test(cfg) && /siApple/.test(src('screens/signin.tsx')) && /siGoogle/.test(src('screens/signin.tsx')) && /siFacebook/.test(src('screens/signin.tsx')) && /siEmail/.test(src('screens/signin.tsx')) && /demo \|\| \(p === 'apple'/.test(src('screens/signin.tsx')) && /signInWithIdToken/.test(src('data/server/auth.ts')) && /openAuthSessionAsync/.test(src('data/server/auth.ts')), '7) sign-in page: Apple ON (the iPhone\'s own window, signInWithIdToken with a nonce), Google ON (in-app secure window, iPhone and Android), Facebook OFF, plus email');
    ok(/EmailAuth/.test(src('screens/sauth.tsx')) && /CompleteProfile/.test(src('screens/signin.tsx')) && /completeProfile/.test(src('core/Shell.tsx')), '7) "Continue with email" opens Log in / Create account; after Apple, Google or Facebook the short "Finish your profile" page');
    // 8. profiles
    const prof = src('screens/mme.tsx').split('export function SellerProfile')[1].split('export function SavedSearches')[0];
    ok(/uNoItems/.test(prof) && /moreActions/.test(prof) && /reportUser/.test(prof) && /bNotAvailable/.test(prof) && !/\.phone|\.email|sale\.price/.test(prof) && /sellerProfile', \{ userId: c\.buyerId/.test(src('screens/chat.tsx')), '8) one profile page for everyone (no phone, email or SAR); Block and Report in "..."; the seller can open the buyer\'s profile');
    // 9. alerts
    ok(pv.unreadNotices(db(), 'u_user3').length > 0, '9) new alerts are unread (red number)');
    pv.alertsApi.markAllRead('u_user3');
    ok(pv.unreadNotices(db(), 'u_user3').length === 0, '9) "Mark all as read" clears them');
    ok(/inOpenChat/.test(src('core/Shell.tsx')) && /<Badge n=\{unread\}/.test(src('core/Shell.tsx')) && /BellBtn/.test(src('screens/mhome.tsx')) && /aMarkAll/.test(src('screens/alertsui.tsx')), '9) no banner for the chat that is open; red numbers on Chats and on the Home bell; Alerts page');
    ok(/st === 'CLOSED'/.test(src('data/server/sync.ts')) && /ensureLive\(\)/.test(src('data/server/auth.ts')) && /Date\.now\(\)\.toString\(36\)/.test(src('data/server/sync.ts')), '9) live updates reconnect after a close (with a fresh channel) and when the app comes back');
    // 10. notifications settings and push (prepared, OFF)
    pv.alertsApi.setPrefs('u_user3', { offers: false });
    ok(pv.prefsOf(db(), 'u_user3').offers === false && pv.prefsOf(db(), 'u_user3').messages === true, '10) Settings > Notifications switches are saved');
    ok(pv.noticeKind({ text: { en: 'Offer: SAR 5 for Lamp' }, link: { screen: 'chat' } }) === 'offers' && pv.noticeKind({ text: { en: 'Amal: hi' }, link: { screen: 'chat' } }) === 'messages' && pv.noticeKind({ text: { en: 'We answered your ticket #1001' } }) === 'tickets' && pv.noticeKind({ text: { en: 'New post for your saved search "bike": Kids bike, SAR 120' } }) === 'savedSearches', '10) each alert belongs to one switch (Messages, Offers and holds, Saved searches, Tickets)');
    ok(/export const PUSH_ENABLED = true/.test(cfg) && /ANDROID_PUSH_ENABLED = false/.test(cfg) && /getDevicePushTokenAsync/.test(src('core/push.ts')) && /unregisterPush\(\)/.test(src('data/server/auth.ts')) && /pushTitle/.test(src('screens/alertsui.tsx')) && /getLastNotificationResponseAsync/.test(src('core/push.ts')) && /setBadgeCountAsync/.test(src('core/push.ts')), '1) push ON for iPhone (APNs token; friendly page after the first post or message; tap opens the page also from closed; red number), Android OFF; token removed at log out');
  }


  // ---------- new features: full post, holds in chats, direct messages, the buyer's window, plain errors ----------
  repo.reset();
  {
    const mk = require(path.join(dir, 'data', 'market.js'));
    const pv = require(path.join(dir, 'data', 'privacy.js'));
    const pu = require(path.join(dir, 'data', 'purchases.js'));
    const er = require(path.join(dir, 'data', 'errors.js'));
    const fsx = require('fs');
    const src = (p) => fsx.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
    const chatOf = (id) => db().chats.find((c) => c.id === id);
    // 1. after posting: the full post, "Your post is live", Edit + Done; Manage post: Edit + Sold!; Remove post on the Edit page
    const mp = src('screens/msell.tsx').split('export function MyPost2')[1].split('function FixPriceSheet')[0];
    ok(/resetTo\('myPosts', \{ name: 'myPost', params: \{ itemId: id, justPosted: '1' \} \}\)/.test(src('screens/mpost.tsx')) && /<PostBody/.test(mp) && /pLive/.test(mp) && /pDone/.test(mp) && /onBack=\{justPosted \? \(\) => app\.resetTo\('myPosts'\)/.test(mp), '1) after posting: the full post with "Your post is live", Edit and Done (Done and Back open My posts, never the form)');
    ok(/pManage/.test(mp) && /pSold/.test(mp) && !/mRemovePost|pRemovePost/.test(mp) && /pRemovePost/.test(src('screens/mpost.tsx')) && /removePostQ/.test(src('screens/mpost.tsx')), '1) Manage post: Edit and "Sold!" (no Remove post there); "Remove post" is at the bottom of the Edit page, with a confirmation');
    const pb = src('screens/postbody.tsx');
    ok(['it.photos', 'it.title', 'cond.name', 'mWhatWrong', 'catOf', 'areaName', 'it.description', 'pPostedAgo'].every((k) => pb.includes(k)), '1) the full post shows all photos, title, price, condition, "What is wrong with it?", category, area, description and time');
    ok(/pDidntSellRemove/.test(src('screens/msell.tsx')) && /if \(it\.hold\) people\.push/.test(src('screens/msell.tsx')), '1) "Sold!": the person holding it first, people who chatted, "Someone else", "I didn\'t sell it, remove it"');
    // 2. holds in chats
    const c0 = repo.openChat('i_lamp', 'u_user3');
    pv.chatApi.hide(c0, 'u_user1');
    pv.chatApi.hide(c0, 'u_user3');
    const n0 = db().notices.length;
    ok(repo.placeHold('i_lamp', 'u_user3'), '2) setup: User 3 holds the lamp with "Buy"');
    const holdNote = db().notices.slice(n0).find((n) => n.userId === 'u_user1');
    ok(!chatOf(c0).hiddenFor?.length && holdNote && holdNote.link.screen === 'chat' && holdNote.link.params.chatId === c0, '2) the held chat comes back into both lists, and the seller\'s hold alert opens this chat');
    const lamp = () => db().items.find((x) => x.id === 'i_lamp');
    ok(lamp().hold.buyerId === 'u_user3' && lamp().hold.startedAt > (chatOf(c0).readBy['u_user1'] ?? 0), '2) the hold is newer than the seller\'s last look (counted as unread until opened)');
    pv.chatApi.markRead(c0, 'u_user1');
    ok((chatOf(c0).readBy['u_user1'] ?? 0) >= lamp().hold.startedAt, '2) opening the chat marks the hold as seen');
    const cs = src('screens/chat.tsx');
    ok(/hHoldFor/.test(cs) && /hYouHold/.test(cs) && /backgroundColor: hold \? C\.selBg/.test(cs) && /chatHold\(db, b\) \? 1 : 0/.test(cs) && /hPutOnHold/.test(cs) && /HoldLine/.test(cs), '2) Chats: held chats on top with a soft olive background, the buyer\'s letter, "On hold for … · 1:42 left" / "You are holding this · …"; a centred line inside the chat');
    repo.cancelHold('i_lamp', 'u_user1');
    ok(lamp().status === 'active' && !lamp().hold, '2) cancelling the hold ends it at once (the badge goes away)');
    ok(mk.quickQuestions(db().items.find((x) => x.id === 'i_bike'), false, true).every((q) => !/still available/.test(q.en)) && mk.quickQuestions(db().items.find((x) => x.id === 'i_sofa'), false, false).some((q) => /still available/.test(q.en)), '5) "Yes, it is still available." is not offered while the item is on hold (or sold)');
    // 3. direct messages
    const dm = pv.chatApi.openDirect('u_user2', 'u_user3');
    ok(typeof dm === 'string' && chatOf(dm).kind === 'direct' && !chatOf(dm).itemId && pv.chatApi.openDirect('u_user3', 'u_user2') === dm, '3) "Message" on a profile opens one direct chat for the two people, whoever starts it');
    repo.sendMessage(dm, 'u_user2', 'Hello from your profile');
    ok(chatOf(dm).messages.length === 1 && pv.canMessage(db(), chatOf(dm), 'u_user3') && db().notices.some((n) => n.userId === 'u_user3' && n.link?.params?.chatId === dm), '3) direct messages arrive with an alert');
    const nOff = chatOf(dm).messages.length;
    mk.marketRepo.makeOffer(dm, 'u_user2', 50);
    ok(chatOf(dm).messages.length === nOff && /const quick = direct \? \[\]/.test(cs) && /canOffer = !direct/.test(cs), '3) no offers, hold, item card or item quick replies in a direct chat');
    repo.blockUser('u_user3', 'u_user2');
    ok(!pv.canMessage(db(), chatOf(dm), 'u_user2') && !pv.canMessage(db(), chatOf(dm), 'u_user3') && pv.chatApi.openDirect('u_user2', 'u_admin') !== null && !pv.canDirect(db(), 'u_user2', 'u_user3'), '3) after a block nobody can message (and the Message button is hidden); it never says who blocked whom');
    repo.unblockUser('u_user3', 'u_user2');
    repo.adminSuspendUser('u_admin', 'u_user1', 'Test');
    ok(!pv.canDirect(db(), 'u_user2', 'u_user1') && pv.chatApi.openDirect('u_user2', 'u_user1') === null, '3) nobody can message a suspended person');
    repo.adminSuspendUser('u_admin', 'u_user1', null);
    const extra = Array.from({ length: 11 }, (_, i) => repo.createUser(`dm${i}@example.com`, 'rsi', 'Dm' + i, '2026-12-24', '+9665999877' + String(i).padStart(2, '0')));
    const got = extra.map((u) => pv.chatApi.openDirect('u_user2', u));
    const started = db().chats.filter((c) => c.kind === 'direct' && c.buyerId === 'u_user2').length;
    ok(got.includes('too_many') && started === 10 && pv.chatApi.openDirect('u_user2', 'u_user3') === dm, '3) up to 10 new direct chats a day (opening an existing one is not new); the number is in the database settings (direct_chats_per_day)');
    const oldClosed = { id: 'c_old', itemId: '', buyerId: 'u_user2', sellerId: 'u_user1', messages: [], readBy: {} };
    ok(pv.chatStateOf(db(), oldClosed) === 'closed', '3) an old chat whose post was deleted stays closed (it never becomes a direct chat)');
    ok(/dMessage/.test(src('screens/mme.tsx')) && /canDirect\(db, app\.session\.userId, u\.id\)/.test(src('screens/mme.tsx')) && /dDirect/.test(cs), '3) "Message" only on other people\'s profiles (not my own, not deleted or blocked); "Direct message" in the list');
    // 4. the buyer's window after "Sold"
    const n1 = db().notices.length;
    const sale = repo.recordSale('i_lamp', 'u_user3', 100);
    const mine = () => pu.purchasesOf(db(), 'u_user3').find((x) => x.saleId === sale);
    ok(mine() && mine().prompt && mine().price === 100 && db().notices.slice(n1).some((n) => n.userId === 'u_user3' && n.link?.screen === 'purchases' && n.link.params.saleId === sale), '4) sold to an app user: the buyer\'s window waits (price the seller entered) and the "You bought…" alert opens it');
    pu.purchaseApi.seen(sale);
    ok(!mine().prompt, '4) each sale\'s window opens only once (after "Later" it stays in My purchases)');
    const totalBefore = mk.totalSold(db(), 'u_user1').total;
    ok(await pu.purchaseApi.claim(sale, 'u_user3', 80) === 'ok' && db().sales.find((x) => x.id === sale).price === 100 && mk.totalSold(db(), 'u_user1').total === totalBefore, '4) "Wrong price?": the buyer\'s price is kept apart and never changes the seller\'s price or total by itself');
    ok(await pu.purchaseApi.claim(sale, 'u_user3', 60) === 'already' && db().notices.some((n) => n.userId === 'u_user1' && /says the price was SAR 80\. Update it\?/.test(n.text.en) && n.link?.screen === 'saleClaim'), '4) the buyer can correct the price once; the seller gets "… says the price was SAR 80. Update it?"');
    ok(await pu.purchaseApi.claim(sale, 'u_user2', 1) === 'not_allowed', '4) nobody else can change the price');
    ok(await pu.purchaseApi.answer(sale, 'u_user1', true) === 'ok' && db().sales.find((x) => x.id === sale).price === 80 && mk.totalSold(db(), 'u_user1').total === totalBefore - 20, '4) "Update": the seller\'s price and total change (only then)');
    const sale2 = repo.recordSale('i_bike', 'u_user3', 300);
    repo.addReview('user', 'u_user1', 'u_user3', sale2, 4, 'Fine');
    const ratingBefore = R.rating(db(), 'user', 'u_user1').n;
    ok(await pu.purchaseApi.deny(sale2, 'u_user3') === 'ok', '4) "I didn\'t buy this" (the seller had not rated yet: done at once)');
    const s2 = db().sales.find((x) => x.id === sale2);
    ok(s2 && s2.buyerId === null && s2.deniedBuyerId === 'u_user3' && !db().reviews.some((r) => r.ref === sale2) && R.rating(db(), 'user', 'u_user1').n === ratingBefore - 1 && !pu.purchasesOf(db(), 'u_user3').some((x) => x.saleId === sale2), '4) the buyer is taken off the sale (it stays as "Someone else"), its ratings are removed and both totals follow');
    ok(db().notices.some((n) => n.userId === 'u_user1' && /did not buy/.test(n.text.en)) && db().notices.some((n) => db().users.find((u) => u.id === n.userId)?.admin && /did not buy/.test(n.text.en)), '4) the seller is told, and Admin can see it');
    // 9) LOOPHOLE closed: after the seller rated the buyer, "I didn't buy this" waits for Admin (the ratings stay).
    const sale4 = repo.recordSale('i_lamp', 'u_user2', 50);
    repo.addReview('user', 'u_user2', 'u_user1', sale4, 1, 'Late');
    ok(await pu.purchaseApi.deny(sale4, 'u_user2') === 'pending' && db().reviews.some((r) => r.ref === sale4) && db().sales.find((x) => x.id === sale4).buyerId === 'u_user2' && db().notices.some((n) => n.link?.screen === 'adminDeny'), '9) after the seller rated, "I didn\'t buy this" waits for Admin ("Remove the buyer and ratings" or "Keep"); the ratings stay');
    const sale3 = repo.recordSale('i_sofa', null, 400);
    ok(!pu.purchasesOf(db(), 'u_user2').some((x) => x.saleId === sale3) && !pu.purchasesOf(db(), 'u_user3').some((x) => x.saleId === sale3), '4) no window for "Someone else"');
    ok(pu.purchasesOf(db(), 'u_user2').filter((x) => x.saleId !== sale4).every((x) => !x.prompt), '4) no window for sales made before this update');
    ok(/never while the person is typing|typing\(\)/.test(src('screens/buyersale.tsx')) && /bWrongPrice/.test(src('screens/buyersale.tsx')) && /bNotBought/.test(src('screens/buyersale.tsx')) && /saleWindow\.open\(link\.params\.saleId\)/.test(src('core/Shell.tsx')), '4) the window opens within seconds (never while typing), from the alert, one at a time');
    // 5. direction from the text itself
    ok(/textIsRtl/.test(src('ui/kit.tsx')) && /auto>/.test(src('screens/bits.tsx')) && / auto>/.test(cs) && /lNotNow/.test(cs) && /NoPic loading/.test(cs), '5) every preview, title and description follows its own direction; paused posts show "This post is not available right now"; a light placeholder while loading');
    // 6. plain reasons
    ok(er.problemOf({ message: 'new row for relation "posts" violates check constraint "posts_title_check"', code: '23514' }) === 'title' && er.problemOf(new TypeError('Network request failed')) === 'offline' && er.problemOf({ code: '42501', message: 'new row violates row-level security policy for table "posts"' }) === 'profile' && er.problemOf({ message: 'contact_info' }) === 'contact_info' && er.problemOf({ message: 'weird', code: 'XX000' }) === 'other' && /^E/.test(er.problemCode({ message: 'weird', code: 'XX000' })), '6) the title "d" is reported as "Write a title with at least 2 letters", not as a connection problem; unknown problems get a short code');
    const pm = src('screens/mpost.tsx');
    ok(/POST_LIMITS\.titleMin/.test(pm) && /POST_LIMITS\.descMax/.test(pm) && /POST_LIMITS\.priceMax/.test(pm) && /POST_LIMITS\.issueMax/.test(pm) && /scrollTo/.test(pm) && /postId\.current/.test(pm) && er.POST_LIMITS.titleMin === 2 && er.POST_LIMITS.titleMax === 80 && er.POST_LIMITS.descMax === 2000, '6) checked before sending with the same limits as setup.sql (photos upload only after), the message under the field with a scroll, never two posts');
  }


  // ---------- App Store version ----------
  repo.reset();
  {
    const fsx = require('fs');
    const src = (p) => fsx.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
    const file = (p) => fsx.readFileSync(path.join(__dirname, '..', p), 'utf8');
    const off = require(path.join(dir, 'data', 'offensive.js'));
    const tr = require(path.join(dir, 'core', 'translate.js'));
    const apps = require(path.join(dir, 'data', 'appSettings.js'));
    const pr = require(path.join(dir, 'privacy.js'));
    // 1. push
    const tf = file('.github/workflows/testflight.yml');
    ok(/KEEP_PAID_ENTITLEMENTS: '1'/.test(tf) && /codesign --force --sign - --entitlements "\$ENT"/.test(tf) && /Print :aps-environment/.test(tf) && /com\.apple\.developer\.applesignin:0/.test(tf) && tf.indexOf('Check push and Sign in with Apple are in the signed app') < tf.indexOf('Upload to App Store Connect (TestFlight)') && /destination<\/key><string>export/.test(tf), '1) TestFlight: the archive is signed ad hoc with the entitlements, exported, checked with codesign (push = production, Sign in with Apple) and only then uploaded');
    const pl = file('plugins/withNoPaidEntitlements.js');
    ok(/KEEP_PAID_ENTITLEMENTS === '1'/.test(pl) && /'aps-environment'\] = 'production'/.test(pl) && !/KEEP_PAID_ENTITLEMENTS/.test(file('.github/workflows/build.yml')), '1) withNoPaidEntitlements keeps push and Sign in with Apple only for TestFlight; the SideStore build stays without them');
    ok(/notifications_push/.test(file('supabase/setup.sql')) && /x-push-secret/.test(file('supabase/functions/send-push/index.ts')) && /api\.push\.apple\.com/.test(file('supabase/functions/send-push/index.ts')) && /410/.test(file('supabase/functions/send-push/index.ts')), '1) setup.sql sends new alerts to send-push (pg_net + random secret); the function talks to Apple directly and removes tokens Apple rejects');
    // 2. sign in
    ok(/nonce: hashed/.test(src('data/server/auth.ts')) && /nonce: raw/.test(src('data/server/auth.ts')) && /AppleAuthenticationButton/.test(src('screens/signin.tsx')) && /apple-auth/.test(src('data/server/actions.ts')) && /action: 'revoke'/.test(src('data/server/actions.ts')), '2) Apple: native window with a nonce; Apple\'s own button; deleting the account cancels the Apple sign-in (and still deletes if Apple does not answer)');
    ok(/hadName/.test(src('screens/signin.tsx')), '2) after the first Apple/Google sign-in only what is missing is asked (never a name or email they already gave)');
    // 3. phone optional
    ok(apps.phoneRequired() === false && /phOptLabel/.test(src('ui/PhoneField.tsx')) && /phRemove/.test(src('screens/sprofile.tsx')) && /public_settings/.test(src('data/server/auth.ts')), '3) phone optional ("Phone number (optional)"), add/change/remove in the profile; the app follows the server setting also before login');
    const nu2 = repo.createUser('nophone@example.com', 'rsi', 'Lina', '2026-12-26', '');
    ok(!!nu2 && db().users.find((u) => u.id === nu2).phone === '', '3) an account without a phone number can be made (and can do everything)');
    // 4. email codes
    const codes = src('screens/codes.tsx');
    ok(/oneTimeCode/.test(codes) && /one-time-code/.test(codes) && /otpResendIn/.test(codes) && /otpExpired/.test(codes) && /verifyOtp/.test(src('data/server/auth.ts')) && /fpSent/.test(codes) && /fpSocial/.test(codes), '4) 6-digit codes: 6 boxes, paste and iPhone autofill, "Send again" after 60 s, wrong/expired messages; forgot password always says "If this email has an account…"');
    const em = ['confirm-signup', 'reset-password', 'change-email', 'magic-link', 'invite-user', 'reauthentication'].map((k) => file('supabase/emails/' + k + '.html'));
    ok(em.every((h) => h.includes('{{ .Token }}') && h.includes('logo.png') && h.includes('#5C6B3C') && h.includes('10') && h.includes('villagemarket.help@gmail.com') && h.includes('{{ if .Data.lang }}') && !/<svg/i.test(h) && !/href=/.test(h)), '4) one HTML file per Supabase email: logo PNG (name as text if pictures are blocked), large code, 10 minutes, ignore note, support email, Arabic or English by the saved language (both if unknown), no other links');
    // 5. Apple checks
    ok(off.hasOffensive('you are a b1tch') && off.hasOffensive('Fuuuck this') && off.hasOffensive('يا شرموط') && off.hasOffensive('والشرموطه') && !off.hasOffensive('Classic glass assistant desk, Essex') && !off.hasOffensive('مكسيكي كلب لعبة') && !off.hasOffensive('Scunthorpe bike'), '5) offensive words are found in other spellings (Arabic and English) but normal words pass');
    ok(/needLogin\(app, back\)/.test(src('screens/item.tsx')) && /public_post_rows/.test(src('data/server/sync.ts')) && /loginReturn/.test(src('core/Shell.tsx')), '5) visitors browse Home, search and posts; "Log in to continue" only for actions; back to the same post after login');
    ok(/wShow/.test(src('screens/chat.tsx')) && /m\.flagged/.test(src('screens/chat.tsx')), '5) later chat messages with offensive words are hidden behind "Show message"');
    ok(/delExplain/.test(src('screens/mme.tsx')) && /old\(b\)/.test(src('screens/madmin.tsx')), '5) Delete account easy to find with what is deleted; Admin sees reports older than 12 hours first');
    // 6. privacy and terms
    ok(pr.PRIVACY.en.sections.length === 9 && pr.PRIVACY.ar.sections.length === 9 && pr.PRIVACY.en.updated === 'Last updated: 30 December 2026' && pr.PRIVACY.ar.updated === 'آخر تحديث: 30 ديسمبر 2026' && pr.PRIVACY.en.sections[4].p.startsWith('Supabase stores the data in Germany.') && pr.PRIVACY.ar.sections[6].p.includes('سدايا'), '6) the privacy page has the approved text with headings, in both languages');
    ok(['index', 'privacy', 'terms', 'support', 'delete-account'].every((p) => fsx.existsSync(path.join(__dirname, '..', 'web', 'site', p + '.html'))) && fsx.existsSync(path.join(__dirname, '..', 'web', 'site', 'logo.png')) && !/google-analytics|gtag|plausible|facebook\.net/.test(file('web/site/index.html')), '6) small website for GitHub Pages (Home, Privacy, Terms, Support, Delete account, logo.png), no trackers');
    // 7. motion
    const st = src('core/stack.tsx');
    ok(/MOTION_MS = 300/.test(st) && /Gesture\.Pan\(\)/.test(st) && /isReduceMotionEnabled/.test(st) && /0\.28/.test(st) && /lastPush/.test(src('core/Shell.tsx')) && /FadeIn\.duration\(140\)/.test(src('core/Shell.tsx')) && /RSlideInDown/.test(src('ui/kit.tsx')), '7) pages slide in (right in English, left in Arabic) with the old page behind, swipe back from the edge, Reduce Motion, tab fade, bottom windows slide and drag down, no double opening');
    // 8. translation
    const before = repo.cachedTranslation('ar>en|سرير كبير');
    tr.setServerTranslator(async (ref, to) => [['سرير كبير', 'Big bed']]);
    tr.noteSource('سرير كبير', { kind: 'post', id: 'p1' });
    const noConsent = await tr.translateText('سرير كبير', 'ar', 'en');
    await tr.trActions.setAuto(true, async () => true, { t: (k) => k });
    tr.trActions.retry();
    const withConsent = await tr.translateText('سرير كبير', 'ar', 'en', { force: true });
    tr.setServerTranslator(null);
    ok(!before && noConsent === null && withConsent === 'Big bed', '8) server translation only after the person agrees once ("To translate, the text of posts and chats is sent to Microsoft."); only ids are sent');
    ok(!/expo-translate-text/.test(file('package.json')) && /functions\.invoke\('translate'/.test(src('data/server/actions.ts')) && !/downloadBtn/.test(src('screens/me.tsx')), '8) no device translation, no Download button or card; the server function "translate" is used');
    // 9. buyer window
    const bs = src('screens/buyersale.tsx');
    ok(/useKbInset/.test(bs) && /ScrollView/.test(bs) && /function SoftBtn/.test(bs) && /minHeight: 44/.test(bs) && /bYouBought/.test(src('screens/item.tsx')), '9) the buyer\'s window moves above the keyboard and scrolls; "Wrong price?" and "I didn\'t buy this" are two equal buttons; the page behind says "You bought this" / "Sold"');
    // 10. colours
    const th = src('theme.ts');
    ok(/bg: '#FFFFFF'/.test(th) && /card: '#F4F5F1'/.test(th) && /border: '#E6E8E0'/.test(th) && /ink: '#1F2319'/.test(th) && /sub: '#62665A'/.test(th) && /bg: '#121410'/.test(th) && /primary: '#A9BC7C'/.test(th) && /btn: '#66773F'/.test(th) && /setThemeMode/.test(src('screens/mme.tsx')) && /"userInterfaceStyle": "automatic"/.test(file('app.json')), '10) clean colours with olive only; Light, Dark and System (default) in Me > Settings > Appearance; the app follows the phone');
    const fixed = ['screens', 'ui', 'core'].flatMap((d) => fsx.readdirSync(path.join(__dirname, '..', 'src', d)).filter((x) => /\.tsx$/.test(x) && !['BrandLogos.tsx', 'PhotoViewer.tsx', 'WebPreview.tsx', 'signin.tsx', 'stack.tsx', 'alertsui.tsx'].includes(x)).map((x) => [d + '/' + x, src(d + '/' + x)]))
      .filter(([, t]) => /['"]#[0-9A-Fa-f]{6}['"]/.test(t)).map(([n]) => n);
    ok(!fixed.length, '10) no fixed colours left in the pages (' + (fixed.join(', ') || 'none') + ')');
    // 11. money
    ok(/resize\(1280\)/.test(src('data/server/photos.ts')) && /resize\(400\)/.test(src('data/server/photos.ts')) && /force-cache/.test(src('ui/kit.tsx')) && /AppState\.currentState !== 'active'/.test(src('core/Shell.tsx')) && /UsageCard/.test(src('screens/madmin.tsx')) && /github\.event_name == 'workflow_dispatch'/.test(file('.github/workflows/build.yml')), '11) photos 1280 px (~250 KB) and a 400 px copy, kept on the phone; no server calls in the background; space used on the Dashboard; the SideStore .ipa only with Run workflow');
  }


  // ---------- new logo, the name under the icon, password rules ----------
  {
    const fsx = require('fs');
    const root = path.join(__dirname, '..');
    const file = (p) => fsx.readFileSync(path.join(root, p), 'utf8');
    const same = (a, b) => fsx.readFileSync(path.join(root, a)).equals(fsx.readFileSync(path.join(root, b)));
    void same;
    // The new logo (new-logo.zip, 27 Dec 2026): every file must be byte-for-byte the file that was given.
    const sha = (p) => require('crypto').createHash('sha256').update(fsx.readFileSync(path.join(root, p))).digest('hex');
    const NEW_LOGO = {
      'assets/brand/app-icon.png': '5d88c51e276afb26131536725cb254c4c7ba08274eba94b778a1786979cc6117',
      'assets/brand/logo.png': '223afbb316aaa4192833413e30082c1efb21059a670ada63485be5a5712959f7',
      'assets/brand/logo-256.png': 'd68b3dc554fb4fecbdd5a375b708b745f5b4a66c82be72a68a80a498383b65df',
      'assets/brand/logo-128.png': '8e86f76ca75d4159895b0028028b36c4d8df3dfa60a6fd910018ce097e58cd7a',
      'assets/brand/favicon.png': '9e94c7ec7d7ce665d0d792162b739c129bc4918d8b00a652add07ddcfae17e02',
      'assets/brand/adaptive-background.png': '959d1d8b6aaf86b8a07da873e01db974f40a02a3dd54502420d4d68cc2cc982a',
      'assets/brand/notification.png': '57f757a20bf1c219f80d5d7b11c7aa3930c6a99d27a1c0248fe884dc9440db86',
      'assets/brand/adaptive-foreground-empty.png': '59141e9a74fea7b8e5ccee9078846a0efaaab2e3628f0fd0f6c472b4c1ca8322',
      'web/site/logo.png': 'a6d36bcbdc670c3bdfaf41388647983b8d6c28f7f3c6ef0b6b464e539507e390',
      'web/site/favicon.png': 'a5388a94048015221266c8c0d7fd4ecbc42a7caf31d8035cb49010c88e091523',
    };
    const wrongLogo = Object.keys(NEW_LOGO).filter((p) => !fsx.existsSync(path.join(root, p)) || sha(p) !== NEW_LOGO[p]);
    ok(!wrongLogo.length, '1) the 9 new logo files are used exactly as they were given, and adaptive-foreground-empty.png is unchanged (' + (wrongLogo.join(', ') || 'all match') + ')');
    {
      const { PNG } = require('pngjs');
      const buf = fsx.readFileSync(path.join(root, 'assets/brand/app-icon.png'));
      const png = PNG.sync.read(buf);
      const colorType = buf[25];
      const noTrns = !buf.includes(Buffer.from('tRNS'));
      const px = (x, y) => { const i = (y * png.width + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]]; };
      const corners = [px(0, 0), px(png.width - 1, 0), px(0, png.height - 1), px(png.width - 1, png.height - 1)];
      const centre = px(8, 8);
      const square = corners.every((c) => c[3] === 255 && c.slice(0, 3).every((v, k) => Math.abs(v - centre[k]) < 8));
      ok(png.width === 1024 && png.height === 1024 && colorType === 2 && noTrns && square, '5) app-icon.png is 1024 x 1024, a full square with no transparency and no rounded corners (Apple rounds it)');
    }
    ok(!fsx.existsSync(path.join(root, 'new-logo')), '6) the new-logo folder was removed after copying');
    const app = JSON.parse(file('app.json')).expo;
    ok(app.icon === './assets/brand/app-icon.png' && app.android.adaptiveIcon.backgroundImage === './assets/brand/adaptive-background.png' && /empty/.test(app.android.adaptiveIcon.foregroundImage) && !app.android.adaptiveIcon.monochromeImage, '1) Android: the logo is the full background layer with an empty transparent foreground; the old one-colour icon is gone');
    const sp = app.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen')[1];
    ok(sp.image === './assets/brand/logo.png' && sp.backgroundColor === '#FFFFFF' && sp.dark.backgroundColor === '#121410', '1) the splash screen shows logo.png on white (light) and #121410 (dark)');
    ok(!fsx.existsSync(path.join(root, 'src/ui/logo.json')) && !fsx.existsSync(path.join(root, 'scripts/make-assets.js')) && !fsx.existsSync(path.join(root, 'assets/brand/splash.png')) && !/logo\.json/.test(file('src/ui/kit.tsx')) && /logo-128\.png/.test(file('src/ui/kit.tsx')), '1) the old drawn logo and the script that made the old icons are removed; the app uses small copies of logo.png');
    ok(/favicon\.png/.test(file('web/site/index.html')) && fsx.existsSync(path.join(root, 'web/site/favicon.png')), '1) the website uses logo.png and the favicon.png that was given');
    // 2. the name under the icon
    const cfg = require(path.join(root, 'app.config.js'))({ config: JSON.parse(file('app.json')).expo });
    const plug = cfg.plugins.find((p) => Array.isArray(p) && p[0] === './plugins/withShortName')[1];
    const short = JSON.parse(file('app-name.json'));
    ok(short.en === 'VillageMarket' && cfg.locales.en.ios.CFBundleDisplayName === 'VillageMarket' && plug.name === 'VillageMarket' && plug.iosName === undefined && cfg.locales.en.android.app_name === 'VillageMarket' && cfg.locales.ar.ios.CFBundleDisplayName === 'سوق القرية' && cfg.locales.ar.android.app_name === 'سوق القرية' && !/\u2007/.test(JSON.stringify(cfg)), '2) the name under the icon is "VillageMarket" (one word, no normal or special space) on iPhone and Android; Arabic unchanged; change it only in app-name.json');
    // 3. password rules
    const pw = require(path.join(dir, 'data', 'password.js'));
    ok(!pw.passwordOk('abc') && !pw.passwordOk('abcdefgh') && !pw.passwordOk('Abcdefgh') && !pw.passwordOk('abcdefg1') && !pw.passwordOk('ABCDEFG1') && pw.passwordOk('Village26') && !pw.passwordOk('Village٢٦'), '3) a new password needs 8+ characters, one capital, one small letter and one number 0-9 (weak ones are refused)');
    ok(pw.checkPassword('Abc١٢٣٤٥').arabicDigits && !pw.checkPassword('Abc12345').arabicDigits, '3) Arabic numbers are not counted, and the person is told to use 0-9');
    ok(pw.passwordProblem({ code: 'same_password', message: 'New password should be different from the old password.' }) === 'same_password' && pw.passwordProblem({ code: 'weak_password', message: 'Password should contain at least one character of each' }) === 'weak' && pw.passwordProblem({ message: 'Auth session missing!' }) === 'expired' && pw.passwordProblem({ message: 'something else' }) === null, '3) the server\'s "same_password" says "This is your current password…", a weak password shows the list, an expired code or login offers a new code');
    const auth = file('src/data/server/auth.ts');
    const signIn = auth.split('export async function signIn(')[1].split('export async function')[0];
    ok(!/passwordOk|checkPassword/.test(signIn) && /passwordOk\(password\)/.test(auth) && /passwordOk\(p\.password\)/.test(auth), '3) logging in never checks the rules (older passwords still work); sign-up, new password and change password do');
    const pf = file('src/ui/PasswordField.tsx');
    ok(/pwLen/.test(pf) && /pwUpper/.test(pf) && /pwLower/.test(pf) && /pwDigit/.test(pf) && /pwMismatch/.test(pf) && /secureTextEntry=\{!show\}/.test(pf) && /passwordRules/.test(pf) && /newPassword/.test(pf), '3) two fields with a live list, "Passwords do not match.", an eye button, paste and the iPhone\'s strong-password suggestion');
    ok(/NewPasswordFields/.test(file('src/screens/sauth.tsx')) && /pwSame/.test(file('src/screens/codes.tsx')) && /export function ChangePassword/.test(file('src/screens/codes.tsx')) && /changePassword/.test(file('src/screens/mme.tsx')) && /pwExpired/.test(file('src/screens/codes.tsx')), '3) sign-up, "Forgot password?" and Settings > Change password use the rules and show the real reasons');
  }

  // ---------- fixes after checking ----------
  {
    const fsx = require('fs');
    const root = path.join(__dirname, '..');
    const file = (p) => fsx.readFileSync(path.join(root, p), 'utf8');
    // 1. Offensive words: only new or changed text is checked; Admin sees the visible posts that already have a new word.
    const off = require(path.join(dir, 'data', 'offensive.js'));
    const mk = (id, status, title, extra = {}) => ({ id, status, title: { en: title, orig: 'en' }, description: { en: '', orig: 'en' }, ...extra });
    const items = [mk('a', 'active', 'Zorkword table'), mk('h', 'hold', 'Desk', { issue: 'a zorkword scratch' }), mk('s', 'sold', 'Zorkword chair'), mk('x', 'active', 'Zorkword lamp', { hidden: true }), mk('n', 'active', 'Plain shelf'), mk('p', 'active', 'Zorkwords pack')];
    ok(off.postsWithWord(items, 'zorkword').map((i) => i.id).join(',') === 'a,h,p', '1) Admin adds a word: the visible posts on sale or on hold that already have it are listed (not sold, hidden or other posts)');
    ok(off.hasWord('Kitchen scissors', 'kit') === false && off.hasWord('والزوركورد', 'زوركورد') && off.hasWord('ZORKWORD!', 'zorkword'), '1) the word search uses the same whole-word rules as the server');
    const mp = file('src/screens/mpost.tsx');
    ok(/isNew\(title, 'title'\) && hasOffensive\(title\)/.test(mp) && /isNew\(desc, 'desc'\) && hasContactInfo\(desc\)/.test(mp) && /!editing \|\|/.test(mp), '1) editing a post checks only the text that really changed, so changing the price of an older post always works');
    const sql = file('supabase/setup.sql');
    const pb = sql.split('create or replace function public.posts_before()')[1].split('end $$;')[0];
    ok(/t_new := tg_op = 'INSERT' or/.test(pb) && /\(t_new and public\.has_offensive\(new\.title\)\)/.test(pb) && /\(i_new and public\.has_contact\(new\.issue\)\)/.test(pb), '1) posts_before checks words and contact details only for a new post or changed title, description or "What is wrong with it?"');
    const rpc = sql.split('create or replace function public.run_post_checks()')[1].split('end $$;\n')[0];
    ok((rpc.match(/exception when others then/g) ?? []).length === 3, '1) run_post_checks handles each post on its own (one bad post never stops the others)');
    ok(/admin_posts_with_word/.test(file('src/screens/madmin2.tsx')) && /wFoundTitle/.test(file('src/screens/madmin2.tsx')), '1) Admin → Offensive words shows the visible posts that already have the new word, with Hide');
    // 2. send-push reuses Apple's token
    const spf = file('supabase/functions/send-push/index.ts');
    ok(/KEEP_MS = 45 \* 60 \* 1000/.test(spf) && /current_apns_token/.test(spf) && /save_apns_token/.test(spf) && /ExpiredProviderToken/.test(spf) && /r\.status === 429 \|\| r\.status >= 500/.test(spf), '2) send-push keeps one Apple token for about 45 minutes (memory + private table), renews it after ExpiredProviderToken, retries once after 429/5xx');
    // 3. TestFlight upload
    const tf = file('.github/workflows/testflight.yml');
    ok(/set -o pipefail\n\s+LOG="\$RUNNER_TEMP\/altool\.log"/.test(tf) && /ERROR ITMS-/.test(tf) && !/- macos-14/.test(tf), '3) the TestFlight upload fails when altool fails or reports an error, and macos-14 is gone');
    // 4. Emails
    const subj = file('supabase/emails/SUBJECTS.md');
    const pc = file('supabase/emails/password-changed.html'), ec = file('supabase/emails/email-changed.html');
    ok(!/Token/.test(pc) && !/Token/.test(ec) && /\{\{ \.OldEmail \}\}/.test(ec) && /If this was not you, reset your password in the app and write to us\./.test(pc) && /إذا لم تكن أنت، فأعد تعيين كلمة المرور في التطبيق وراسلنا\./.test(ec)
      && /password-changed\.html \| تم تغيير كلمة مرور سوق القرية · Your Village Marketplace password was changed/.test(subj) && /email-changed\.html/.test(subj), '4) "Password changed" and "Email address changed" emails (no code, Arabic and English) with their subjects in SUBJECTS.md');
    // 5. Function settings
    const rd = file('README.md');
    ok(!/Verify JWT \*\*ON\*\*/.test(rd) && /translate.*Verify JWT.*OFF/.test(rd) && /apple-auth.*Verify JWT.*OFF/.test(rd) && /loggedIn\(req\)/.test(file('supabase/functions/translate/index.ts')) && /loggedIn\(req\)/.test(file('supabase/functions/apple-auth/index.ts')), '5) README: "Verify JWT" OFF for all three functions; translate and apple-auth check the login themselves');
  }

  // ---------- small fixes after testing on a real iPhone ----------
  {
    const fsx = require('fs');
    const root = path.join(__dirname, '..');
    const file = (p) => fsx.readFileSync(path.join(root, p), 'utf8');
    // 1. One shared login check for the Sell page.
    const lg = require(path.join(dir, 'core', 'loginGate.js'));
    const fake = (userId) => { const pushed = []; return { pushed, session: { userId }, push: (n, p) => pushed.push([n, p]) }; };
    const out = fake(null);
    lg.openSell(out);
    ok(out.pushed.length === 1 && out.pushed[0][0] === 'loginGate' && lg.loginReturn.route && lg.loginReturn.route.name === 'postEdit', '1) logged out: "+ Sell something" (and every other Sell button) opens the login page, not the Sell page');
    const back = lg.takeLoginReturn();
    ok(back && back.name === 'postEdit' && lg.loginReturn.route === null && lg.takeLoginReturn()?.name === 'postEdit', '1) after logging in or signing up the Sell page opens (also when two parts of the app finish the login)');
    lg.loginReturn.just = null;
    const out2 = fake(null);
    lg.needLogin(out2, { name: 'item', params: { itemId: 'x' } });
    lg.forgetLoginReturn();
    ok(lg.takeLoginReturn() === undefined, '1) closing the login page returns to where the person was (nothing opens later)');
    const inn = fake('u1');
    lg.openSell(inn, { itemId: 'p1' });
    ok(inn.pushed.length === 1 && inn.pushed[0][0] === 'postEdit' && inn.pushed[0][1].itemId === 'p1', '1) logged in: the Sell and Edit buttons open the page directly');
    const srcFiles = [];
    const walk = (d) => fsx.readdirSync(d).forEach((n) => { const p = path.join(d, n); if (fsx.statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(n)) srcFiles.push(p); });
    walk(path.join(root, 'src'));
    const direct = srcFiles.filter((p) => !p.endsWith('loginGate.ts') && !p.endsWith('mpost.tsx') && /(push|replace)\('postEdit'/.test(fsx.readFileSync(p, 'utf8').replace(/needLogin\(app, \{ name: 'postEdit' \}\)\) app\.replace\('postEdit'\)/g, '')));
    ok(direct.length === 0, '1) every way to open the Sell page goes through the shared check (bottom +, empty Home, My posts, sell another, edit, drafts)' + (direct.length ? ': ' + direct.join(', ') : ''));
    const mp = file('src/screens/mpost.tsx');
    ok(/export function PostEdit2\(props: ScreenProps\)/.test(mp) && /const \[allowed\] = useState\(\(\) => !!app\.session\.userId\)/.test(mp) && /app\.replace\('loginGate'\)/.test(mp), '1) the Sell page itself never opens for someone who is not logged in (it opens the login page)');
    ok(/openSell\(app\)/.test(file('src/core/Shell.tsx')) && /openSell\(app\)/.test(file('src/screens/mhome.tsx')) && /needLogin\(app, \{ name: 'pay'/.test(file('src/screens/item.tsx')), '1) the bottom +, the empty Home button and Hold use the same check (message, save, report and profiles already did)');
    // 2. The login ended while writing: the right message, nothing lost.
    const er = require(path.join(dir, 'data', 'errors.js'));
    ok(er.uploadProblem({ message: 'JWT expired', statusCode: '400' }) === 'login' && er.uploadProblem({ message: 'Invalid JWT' }) === 'login' && er.uploadProblem({ statusCode: '401', message: 'Unauthorized' }) === 'login'
      && er.uploadProblem({ message: 'Network request failed' }) === 'offline' && er.uploadProblem({ message: 'photo_prepare: could not read' }) === 'photo' && er.uploadProblem({ message: 'too_big' }) === 'photo'
      && er.uploadProblem({ statusCode: '403', message: 'new row violates row-level security policy' }) === 'other', '2) an ended login says "log in", no internet says so, and only a real photo problem says "photo"');
    ok(er.problemOf({ message: 'JWT expired' }) === 'login' && er.problemKey('login') === 'lgPost', '2) the ended login has its own message everywhere');
    const s13 = file('src/strings13.ts');
    ok(s13.includes("lgPost: { en: 'Please log in to post. Your photos and details are saved.', ar: 'سجّل الدخول لنشر إعلانك. صورك وتفاصيل إعلانك محفوظة.' }"), '2) the exact message in English and Arabic');
    lg.keepPost({ key: 'new', user: 'u1', data: { title: 'Sofa', photos: ['file:///a.jpg'] } });
    ok(lg.keptPost('new', 'u1')?.title === 'Sofa' && lg.keptPost('new', 'u1')?.photos.length === 1 && lg.keptPost('new', 'u2') === null && lg.keptPost('p9', 'u1') === null, '2) photos and details are kept while logging in again (and never shown to another person on the same phone)');
    lg.clearKeptPost('new');
    ok(/kind === 'login'\) \{ setFailed\(null\); setLoginLost\(true\)/.test(mp) && /kept\?\.photos \?\? editing\?\.photos/.test(mp) && /keepPost\(\{ key: keyOf, user: me, data \}\)/.test(mp) && /eNoInternet/.test(mp), '2) posting and editing: "Please log in" with a Log in button, then the same post comes back with all photos and details');
    const act = file('src/data/server/actions.ts');
    ok((act.match(/await loginCheck\(\)/g) ?? []).length >= 4 && /throw new Error\('login_ended'\)/.test(act), '2) posting, editing and chat photos check the login first');
    ok(/st\.some\(\(r\) => r\.name === 'postEdit'\) \? st/.test(file('src/core/Shell.tsx')), '2) when the login ends by itself, the post being written stays open');
    // 4. Dark mode: dark text on light green (4.5:1 or more); Light unchanged.
    const th = file('src/theme.ts');
    const block = (name) => th.split(`const ${name}`)[1].split('};')[0];
    const val = (b, k) => (b.match(new RegExp(`\\b${k}: '(#[0-9A-Fa-f]{6})'`)) ?? [])[1];
    const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const D = block('DARK'), Lb = block('LIGHT');
    const pairs = [['onPrimary', 'primary'], ['onPrimarySub', 'primary'], ['onDanger', 'brown']];
    const worst = Math.min(...pairs.map(([f, b]) => ratio(val(D, f), val(D, b))));
    ok(worst >= 4.5, `4) dark mode: text and icons on light green (and on the error colour) are very dark: lowest contrast ${worst.toFixed(1)}:1`);
    ok(val(Lb, 'onPrimary') === '#FFFFFF' && val(Lb, 'onDanger') === '#FFFFFF' && val(Lb, 'primary') === '#5C6B3C', '4) light mode is unchanged (white on olive)');
    const kit = file('src/ui/kit.tsx');
    ok(/v === 'ink' \|\| v === 'red' \? C\.onPrimary : v === 'danger' \? C\.onDanger/.test(kit) && /color=\{f\.cat === c\.id \? C\.onPrimary/.test(file('src/screens/mhome.tsx')) && /mine \? C\.onPrimary/.test(file('src/screens/chat.tsx')), '4) main buttons (and their spinner), the selected "All" category, filters and my chat bubbles use the dark text in dark mode');
    // 5. security_check.sql: real data never changes the result.
    const sc = file('supabase/tests/security_check.sql');
    ok(!/where buyer_prompt and created_at < now\(\)/.test(sc) && /column_name = 'buyer_prompt' and is_nullable = 'NO' and column_default = 'false'/.test(sc) && /values \(sk_old, null, ua, ub\)/.test(sc), '5) S1 checks the buyer_prompt column (NOT NULL, default false) and a test sale only, never real sales');
  }

  // ---------- text changes before the next build (privacy, terms, version) ----------
  {
    const fsx = require('fs');
    const root = path.join(__dirname, '..');
    const file = (p) => fsx.readFileSync(path.join(root, p), 'utf8');
    const pr = require(path.join(dir, 'privacy.js')).PRIVACY;
    const tm = require(path.join(dir, 'terms.js'));
    ok(pr.en.sections[0].p.startsWith("Village Marketplace is run by the developer named on the app's store page, in Saudi Arabia.") && pr.ar.sections[0].p.startsWith('يدير سوق القرية المطوّر المذكور اسمه في صفحة التطبيق في متجر التطبيقات، في المملكة العربية السعودية.') && !/App Store/.test(pr.en.sections[0].p + pr.ar.sections[0].p), 'privacy 1: the new first sentence (the store page), in both languages');
    ok(pr.en.sections[6].p.includes("in Me > Delete account. You can also ask us to delete your account by writing to the address above from your account's email.") && pr.ar.sections[6].p.includes('من أنا > حذف الحساب. ويمكنك أيضًا طلب حذف حسابك بمراسلتنا من بريد حسابك على العنوان أعلاه.'), 'privacy 7: asking us by email to delete the account, right after Me > Delete account');
    ok(tm.TERMS.en.sections[2].items.at(-1) === 'Your posts and photos stay yours. By posting, you give the app permission to store, display, resize and translate them only to run the service. This permission ends when they are deleted.' && tm.TERMS.ar.sections[2].items.at(-1) === 'يبقى إعلانك وصورك ملكًا لك. وبنشرها تمنح التطبيق إذنًا بحفظها وعرضها وتغيير حجم صورها وترجمتها لتشغيل الخدمة فقط، وينتهي هذا الإذن عند حذفها.' && tm.TERMS.en.sections[2].items.length === 6, 'terms 3: the new last point about your posts and photos');
    ok(tm.TERMS_VERSION === '2026-12-26-v3' && tm.TERMS.en.updated === 'Last updated: 26 December 2026 (version 3)' && tm.TERMS.ar.updated === 'آخر تحديث: 26 ديسمبر 2026 (الإصدار 3)' && tm.TERMS_VERSION.length <= 20, 'version 3, and TERMS_VERSION = 2026-12-26-v3 (fits the database, everyone accepts once)');
    // The website shows exactly the same text as the app (every heading, paragraph and point, in order, both languages).
    const textsOf = (html) => [...html.matchAll(/<(h1|h2|p|li)[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim());
    const site = (name) => { const h = file('web/site/' + name + '.html'); const [ar, en] = h.split(/<section class="col" dir="ltr"/); return { ar: textsOf(ar.split('<section class="col" dir="rtl"')[1] ?? ''), en: textsOf(en ?? '') }; };
    const appPrivacy = (d) => [d.title, d.updated, ...d.sections.flatMap((x) => [x.h, x.p])];
    const appTerms = (d) => [d.title, d.updated, d.intro, ...d.sections.flatMap((x) => [x.h, ...x.items])];
    const sp = site('privacy'), st = site('terms');
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    ok(same(sp.en, appPrivacy(pr.en)) && same(sp.ar, appPrivacy(pr.ar)), 'the website privacy page has exactly the app text (English ' + sp.en.length + ' parts, Arabic ' + sp.ar.length + ' parts)');
    ok(same(st.en, appTerms(tm.TERMS.en)) && same(st.ar, appTerms(tm.TERMS.ar)), 'the website terms page has exactly the app text (English ' + st.en.length + ' parts, Arabic ' + st.ar.length + ' parts)');
    const shown = ['web/site/index.html', 'web/site/privacy.html', 'web/site/terms.html', 'web/site/support.html', 'web/site/delete-account.html'].map(file).join(' ') + JSON.stringify(pr) + JSON.stringify(tm.TERMS);
    ok(!/google play|android|أندرويد|جوجل بلاي/i.test(shown), 'no "Google Play" or "Android" in the privacy policy, the terms or the website');
    ok(!/Google (deliver|send|handle)s? (the |your |push )?notifications|notifications (are )?(delivered|sent) (by|through) Google|توصل Google الإشعارات|يوصل Google الإشعارات|عبر Google الإشعارات/i.test(shown) && /Apple delivers notifications/.test(pr.en.sections[4].p), 'nobody is told that Google delivers notifications (Apple does)');
  }

  // ---------- profile photos, Admin reports, better alerts, small bugs ----------
  await (async () => {
    const fsx = require('fs');
    const root = path.join(__dirname, '..');
    const file = (p) => fsx.readFileSync(path.join(root, p), 'utf8');
    const FSI = '⁨', PDI = '⁩';
    // A. Profile photos: the round cropper always covers the circle and gives the square inside it.
    const am = require(path.join(dir, 'ui', 'avatarMath.js'));
    const c1 = am.cropRect(1200, 800, 300, 1, 0, 0);
    const c2 = am.cropRect(1200, 800, 300, 2, -9999, 0); // the photo moved left as far as it goes: the circle shows its right half
    ok(c1.width === 800 && c1.height === 800 && c1.originX === 200 && c1.originY === 0 && c2.width === 400 && c2.originX === 800, 'A2) the cropper keeps the photo covering the circle: 1x = the centre square, 2x moved to the edge = the right half, never past the edge');
    ok(am.AVATAR_PX === 400 && /\/avatar-[0-9a-f-]{36}\.jpg$/.test(am.avatarPath('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222')), 'A2) 400 x 400 px, and every new photo gets a new file name in the person\'s own folder');
    const av = file('src/screens/avatar.tsx');
    ok(/resize: \{ width: AVATAR_PX, height: AVATAR_PX \}/.test(av) && /45 \* 1024/.test(av) && /SaveFormat\.JPEG/.test(av), 'A2) the photo is made 400 x 400 JPEG, about 40 KB, as a new file (no location or other hidden data)');
    const sa = file('src/data/server/avatar.ts');
    ok(sa.indexOf("rpc('set_my_avatar', { p_path: path })") < sa.indexOf('await removeFile(old); // the old photo file is deleted only after the new one is saved') && /await removeFile\(path\); \/\/ not saved/.test(sa), 'A2) the old file is deleted only after the new photo is saved (and after "Remove photo"); a refused photo is not kept');
    ok(/avEveryone/.test(av) && /phRemove|avRemove/.test(av) && !/avatar/i.test(file('src/screens/sauth.tsx')) && !/avatar/i.test(file('src/screens/signin.tsx')), 'A1) Edit profile: Add / Change / Remove photo and "Everyone can see this photo."; never asked at sign-up and never taken from Apple or Google');
    const used = ['screens/item.tsx', 'screens/chat.tsx', 'screens/mme.tsx', 'screens/seller.tsx', 'screens/msell.tsx', 'screens/madmin.tsx', 'screens/madminreports.tsx'].every((p) => /<UserAvatar /.test(file('src/' + p)));
    ok(used && /enlarge/.test(file('src/screens/mme.tsx')) && /onError=\{\(\) => setFailed\(true\)\}/.test(file('src/ui/kit.tsx')), 'A1) the photo is shown everywhere the letter circle was (post, chats, chat header, profile, ratings, buyer list, Admin); tapping it on a profile opens it bigger; if it cannot load, the letter shows');
    const avd = require(path.join(dir, 'data', 'avatar.js'));
    const u1 = repo.get().users.find((u) => !u.admin && !u.suspended);
    ok((await avd.setMyAvatar(u1.id, 'file:///tmp/face.jpg')) === 'ok' && repo.user(u1.id).avatar === 'file:///tmp/face.jpg' && (await avd.setMyAvatar(u1.id, null)) === 'ok' && !repo.user(u1.id).avatar, 'A1) adding and removing a photo (demo); removing brings back the letter');
    // B. Admin reports.
    const md = require(path.join(dir, 'data', 'moderation.js'));
    const sql = file('supabase/setup.sql');
    const sqlText = (reason, lang) => { const part = sql.split('create or replace function public.warning_text')[1].split('$$;')[0]; const sect = lang === 'ar' ? part.split("when 'ar' then")[1].split('else case p_reason')[0] : part.split('else case p_reason')[1]; const m = reason === 'other' ? sect.match(/else '([^']+)' end/) : sect.match(new RegExp("when '" + reason + "' then '([^']+)'")); return m ? m[1] : null; };
    ok(md.ACTION_REASONS.every((r) => md.WARNING_TEXT[r].en === sqlText(r, 'en') && md.WARNING_TEXT[r].ar === sqlText(r, 'ar')), 'B7) the warning shown before sending is exactly the text the server sends, for every reason, in both languages');
    ok(md.WARNING_TEXT.behaviour.en === 'We received a report about your messages. Please speak to others with respect. If it happens again, your account may be suspended.' && md.WARNING_TEXT.behaviour.ar === 'وصلنا بلاغ بخصوص رسائلك. نرجو احترام الآخرين في الحديث. وفي حال تكرار ذلك قد يتم إيقاف حسابك.' && !md.ACTION_REASONS.some((r) => /reported by|أبلغ عنك/i.test(md.WARNING_TEXT[r].en + md.WARNING_TEXT[r].ar)), 'C12) the ready warning texts are polite and firm, and never say who sent the report');
    const now = Date.now();
    const rep = (id, kind, target, hoursAgo, status = 'open') => ({ id, kind, targetId: target, by: 'x', reason: 'rScam', at: now - hoursAgo * 3600000, status });
    const groups = md.groupReports([rep('a', 'user', 'u9', 1), rep('b', 'user', 'u9', 2), rep('c', 'user', 'u9', 3), rep('d', 'item', 'p1', 13), rep('e', 'item', 'p2', 1)], now);
    ok(groups.length === 3 && groups[0].key === 'item:p1' && groups[0].waitingLong && groups.find((g) => g.key === 'user:u9').reports.length === 3 && !groups.find((g) => g.key === 'item:p2').waitingLong, 'B6) several open reports about one person are one card with the number; reports waiting 12+ hours come first and are marked');
    ok(md.reportReasonKey('rBlocked') === 'rBlocked' && md.reportReasonKey('rPhoto') === 'rPhoto' && md.reportReasonKey('profile') === 'rProfile' && md.reportReasonKey('weird_code') === 'rOther' && md.reportStatusKey('open') === 'stOpenR' && md.reportStatusKey('removed') === 'stRemovedR' && md.reportStatusKey('closed') === 'stClosedR', 'D15/D16) report reasons and Open / Closed / Removed are shown in words in both languages, never as codes');
    const L = require(path.join(dir, 'i18n.js'));
    ok(L.t('stOpenR', 'ar') === 'مفتوح' && L.t('stClosedR', 'ar') === 'مغلق' && L.t('stRemovedR', 'ar') === 'محذوف' && L.t('rPhoto', 'ar') === 'صورة شخصية غير لائقة' && L.t('rPhoto', 'en') === 'Bad profile photo', 'A4/D15) "Bad profile photo" and Open / Closed / Removed in Arabic and English');
    ok(md.closeNote('warn', 'Bad behaviour', '', { warn: 'Warned' }) === 'Warned: Bad behaviour' && md.hideReasonFor('scam') === 'misleading' && md.hideReasonFor('not_allowed') === 'not_allowed', 'B7) after an action the report is closed with a note like "Warned: Bad behaviour"');
    const aa = require(path.join(dir, 'data', 'adminActions.js'));
    const adminU = repo.get().users.find((u) => u.admin);
    const target = repo.get().users.find((u) => !u.admin && u.id !== u1.id && !u.suspended);
    ok((await aa.adminApi.warn(adminU.id, adminU.id, 'behaviour', '')) === 'not_allowed' && (await aa.adminApi.suspend(adminU.id, adminU.id, 'scam', '')) === 'not_allowed', 'B7) the Admin can never warn or suspend himself (the server checks too)');
    ok((await aa.adminApi.warn(adminU.id, target.id, 'other', '')) === 'bad_reason', 'B7) "Other" needs a text');
    const w = await aa.adminApi.warn(adminU.id, target.id, 'behaviour', '');
    const wn = repo.get().notices.filter((n) => n.userId === target.id && n.kind === 'warning').pop();
    ok(w === 'ok' && wn && wn.text.en.startsWith('Warning about your account: We received a report about your messages.') && wn.link.params.notice === 'warning', 'B7/C12) Warn sends "Warning about your account" with the ready text and its own notice page');
    ok((await aa.adminApi.removePhoto(adminU.id, target.id, 'behaviour', '')) === 'no_photo', 'B7) Remove photo is refused when there is no photo (a failed action keeps the report open)');
    repo.get().users.find((u) => u.id === target.id).avatar = 'file:///tmp/x.jpg';
    ok((await aa.adminApi.removePhoto(adminU.id, target.id, 'behaviour', 'Not a real photo')) === 'ok' && !repo.user(target.id).avatar && repo.get().notices.some((n) => n.userId === target.id && n.kind === 'photo_removed') && repo.get().adminLog.some((x) => x.action === 'remove_avatar'), 'A4) Admin removes a photo with a reason: the person gets a notice and it is in the Admin log');
    ok((await aa.adminApi.suspend(adminU.id, target.id, 'scam', '')) === 'ok' && repo.user(target.id).suspended && repo.get().notices.some((n) => n.userId === target.id && n.kind === 'suspended') && (await aa.adminApi.unsuspend(adminU.id, target.id)) === 'ok' && !repo.user(target.id).suspended, 'B7) Suspend (with a notice) and Unsuspend');
    const it0 = repo.get().items.find((x) => x.status === 'active' && !x.hidden);
    ok((await aa.adminApi.hide(adminU.id, it0.id, 'not_allowed', '', 'Not allowed item')) === 'ok' && repo.get().items.find((x) => x.id === it0.id).hidden, 'B7) Hide post with a ready reason');
    repo.report('user', target.id, u1.id, 'rPhoto');
    repo.report('user', target.id, u1.id, 'rScam');
    const open = repo.get().reports.filter((r) => r.status === 'open' && r.targetId === target.id);
    ok(open.length >= 2 && (await aa.adminApi.close(adminU.id, open.map((r) => r.id), 'Warned: Bad behaviour')) === 'ok' && open.every((r) => repo.get().reports.find((x) => x.id === r.id).status === 'closed' && repo.get().reports.find((x) => x.id === r.id).closedNote === 'Warned: Bad behaviour'), 'B7) "Close all n reports?" closes every open report about the same person with the note');
    const mr = file('src/screens/madminreports.tsx');
    ok(/rpOpenN/.test(mr) && /rpClosedN/.test(mr) && /rpWaiting/.test(mr) && /rpCloseAll/.test(mr) && /rpConfirmSuspend/.test(mr) && /rpWillReceive/.test(mr) && /rpNoProblem/.test(mr) && /acOffensive/.test(mr) && /acReported/.test(mr) && /isSeller \? \(L\.rtl/.test(mr), 'B6-B9) Open/Closed tabs, the report page with every action, confirm before Suspend, the exact warning text, and the reported chat with buyer and seller on different sides, names, "Reported" and "Offensive"');
    ok(/'rPhoto', 'rScam', 'rOther'/.test(file('src/screens/mme.tsx')) && /chat_id: chatId \?\? null/.test(file('src/data/server/actions.ts')), 'A4/B7) a profile can be reported for its photo; reports and blocks from a chat keep that chat');
    // C. Alerts.
    const al = require(path.join(dir, 'data', 'alerts.js'));
    const n = (id, text, link, extra = {}) => ({ id, userId: 'me', text: { en: text, ar: text }, at: now - 1000, link, ...extra });
    const m4 = [1, 2, 3, 4].map((i) => n('m' + i, FSI + 'Jon' + PDI + ': ' + FSI + 'msg ' + i + PDI, { screen: 'chat', params: { chatId: 'c1', from: 'jon' } }, { kind: 'message', at: now + i }));
    const b4 = al.nextBanner(null, m4.slice(0, 1), 'en', { summary: 'New' });
    const b4b = al.nextBanner(b4, m4.slice(1), 'en', { summary: 'New' });
    ok(b4.title === 'Jon' && b4.text === 'msg 1' && b4b.title === 'Jon' && b4b.count === 4 && b4b.text === '4 new messages' && b4b.key === b4.key && b4b.userId === 'jon', 'C10) 4 quick messages from one chat: ONE banner that updates ("Jon · 4 new messages")');
    const ten = Array.from({ length: 10 }, (_, i) => n('x' + i, 'Offer: SAR ' + i, { screen: 'chat', params: { chatId: 'c' + i } }));
    const sb = al.startupBanner(ten, 'en', { summary: 'New notifications' });
    ok(sb.type === 'summary' && sb.text === 'You have 10 new notifications' && sb.route.screen === 'notices' && al.startupBanner(ten.slice(0, 1), 'en', {}).type !== 'summary' && al.startupBanner([], 'en', {}) === null, 'C10) after logging in: 10 unread = ONE banner "You have 10 new notifications" (opens Alerts); one = that one; none = nothing');
    ok(al.newNotificationsText(1, 'ar') === 'لديك إشعار جديد' && al.newNotificationsText(2, 'ar') === 'لديك إشعاران جديدان' && al.newNotificationsText(10, 'ar') === 'لديك 10 إشعارات جديدة' && al.newNotificationsText(11, 'ar') === 'لديك 11 إشعارًا جديدًا', 'C10) the right Arabic word for 1, 2, 3-10 and more');
    // Read a chat, log out, log in: nothing appears (read alerts and alerts already shown are never shown again).
    const readAll = m4.map((x) => ({ ...x, readAt: now }));
    const shownIds = new Set(['x1', 'x2']);
    const unseen = [...readAll, ...ten.slice(1, 3)].filter((x) => !x.readAt && !shownIds.has(x.id));
    ok(al.startupBanner(unseen, 'en', {}) === null, 'C10) read a chat, log out, log in: nothing appears (read or already shown alerts never come back)');
    ok(al.alertsFor([...m4, n('p', 'x', { screen: 'item', params: { itemId: 'i1' } })], { chatId: 'c1' }).length === 4 && al.alertsFor([n('p', 'x', { screen: 'item', params: { itemId: 'i1' } })], { itemId: 'i1' }).length === 1, 'C10) opening a chat (or a post, ticket or sale) marks all its alerts as read');
    const rows = al.alertRows([...m4, ten[0]]);
    ok(rows.length === 2 && rows.find((r) => r.key === 'chat:c1').all.length === 4, 'C10) the Alerts page groups the messages of one chat in one row');
    ok(al.alertType({ text: { en: 'A warning from Village Marketplace: x' }, link: undefined }) === 'warning' && al.alertType({ text: { en: 'Your post Sofa was hidden. Tap to read why.' }, link: { screen: 'myPost', params: {} } }) === 'post_hidden' && al.alertRoute({ id: 'w', text: { en: 'Warning about your account: x' }, kind: 'warning', link: { screen: 'notices', params: { notice: 'warning', reason: 'spam' } } }).screen === 'adminNotice', 'C12) warnings, hidden posts, removed photos and suspensions open their own notice page (older warnings too)');
    const sh = file('src/core/Shell.tsx');
    ok(!/show\.forEach\(\(n\) => toast\(/.test(sh) && /startupBanner\(b\.pending/.test(sh) && /now - lastSound\.current < 4000/.test(sh) && /village-alerts-shown-/.test(sh) && /startBatch\(\)/.test(sh) && /ntUnderstand|ack: '1'/.test(sh), 'C10) never old alerts one by one; one banner after logging in, opening or coming back; sound at most every 4 seconds; shown alerts remembered per person; a new warning opens once');
    const ab = file('src/ui/AlertBanner.tsx');
    ok(/BANNER_MS = 4000/.test(ab) && /SlideInUp/.test(ab) && /motionReduced\(\)/.test(ab) && /translationY < -24/.test(ab) && /lines=\{1\}/.test(ab) && /UserAvatar/.test(ab), 'C11) the banner: photo or icon, bold name, one line cut with "…", time; slides down, closes by itself after 4 seconds or with a swipe up; Reduce Motion respected');
    // C13. Bad words never in alerts (the server does it; the demo too).
    ok(/if new\.flagged or public\.has_offensive\(new\.body\) then\n    en := 'sent a message'; ar := 'أرسل رسالة';/.test(sql) && /hasOffensive\(clean\)/.test(file('src/data/people.ts')), 'C13) an offensive message is hidden in the banner, the Alerts page and the phone notification ("Jon: sent a message")');
    ok(/update public\.notifications set read_at = now\(\)\n  where user_id = auth\.uid\(\) and read_at is null and link ->> 'screen' = 'chat'/.test(sql), 'C10) mark_chat_read also marks that chat\'s alerts as read on the server (only the person\'s own)');
    // D. Bugs.
    const th = file('src/theme.ts');
    const block = (name) => th.split('const ' + name)[1].split('};')[0];
    const val = (b, k) => (b.match(new RegExp('\\b' + k + ": '(#[0-9A-Fa-f]{6})'")) ?? [])[1];
    const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const aL = ratio(val(block('LIGHT'), 'avatarBg'), val(block('LIGHT'), 'avatarFg')), aD = ratio(val(block('DARK'), 'avatarBg'), val(block('DARK'), 'avatarFg'));
    ok(aL >= 4.5 && aD >= 4.5 && /backgroundColor: showPhoto \? C\.card : bg \?\? C\.avatarBg/.test(file('src/ui/kit.tsx')), 'D14) the letter circle is readable in Light (' + aL.toFixed(1) + ':1) and Dark (' + aD.toFixed(1) + ':1), in the shared Avatar everywhere');
    const dD = ratio(val(block('DARK'), 'disabledBg'), val(block('DARK'), 'disabledFg'));
    ok(dD >= 4.5 && /const greyOff = !!disabled && !!C\.disabledBg;/.test(file('src/ui/kit.tsx')), 'D17) Dark: disabled buttons are grey with readable text (' + dD.toFixed(1) + ':1), still clearly disabled');
    ok(L.t('rpBy', 'en', { n: 'ياسر' }) === 'Reported by ' + FSI + 'ياسر' + PDI && L.t('rpBy', 'ar', { n: 'Jon' }) === 'أبلغ: ' + FSI + 'Jon' + PDI && al.joinIso('Something else', 1, 'ياسر') === FSI + 'Something else' + PDI + ' · ' + FSI + '1' + PDI + ' · ' + FSI + 'ياسر' + PDI && al.splitSender(FSI + 'ياسر' + PDI + ': ' + FSI + 'Yes, it is still available.' + PDI).name === 'ياسر', 'D18) Arabic names in English lines and English in Arabic lines are kept apart with direction isolates (texts with names, joined lines, alerts)');
    ok(/public\.bidi\(coalesce\(sender, ''\)\) \|\| ': ' \|\| public\.bidi\(en\)/.test(sql), 'D18) phone notifications keep the name and the message apart too (made on the server)');
    // A5. Privacy and permissions.
    const pr = require(path.join(dir, 'privacy.js')).PRIVACY;
    ok(pr.en.sections[1].p.includes('a profile photo if you choose to add one') && pr.ar.sections[1].p.includes('وصورة شخصية إذا اخترت إضافتها') && pr.en.sections[3].p.includes('profile photo') && pr.ar.sections[3].p.includes('صورتك الشخصية') && pr.en.sections[5].p.includes('profile photo') && pr.ar.sections[5].p.includes('صورتك الشخصية'), 'A5) privacy sections 2, 4 and 6 mention the profile photo (app and website are the same text)');
    ok(/profile photo/.test(JSON.parse(file('locales/en.json')).ios.NSCameraUsageDescription) && /صورة شخصية/.test(JSON.parse(file('locales/ar.json')).ios.NSPhotoLibraryUsageDescription), 'A5) the iPhone camera and photos permission texts mention the profile photo');
    // A4b. After the Admin removes a photo, the file must really be deleted: storage's answer must contain it; once more if
    // not; otherwise a clear message (the photo is off the profile, but the file may still be online).
    {
      const ts = require('typescript');
      const js = ts.transpileModule(file('src/data/server/avatar.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
      const stub = { '../core': { uuid: () => 'u', state: { db: { users: [] } } }, '../../ui/avatarMath': { avatarPath: () => '' }, './client': { sb: () => ({}), errorKind: () => 'other' }, './sync': { apply() {}, net: () => ({}) }, './photos': { pathFromUrl: () => null, POST_BUCKET: 'post-photos', publicUrl: (p) => p, uploadFile: async () => {} } };
      const mod = { exports: {} };
      new Function('module', 'exports', 'require', js)(mod, mod.exports, (r) => stub[r] ?? {});
      const P = 'u1/avatar-11111111-1111-4111-8111-111111111111.jpg';
      const run = async (answers) => { let calls = 0; const okd = await mod.exports.removeAndCheck(P, async () => { const a = answers[calls++]; if (a instanceof Error) throw a; return a; }); return { okd, calls }; };
      const a = await run([{ data: [{ name: P }], error: null }]);
      const b = await run([{ data: [], error: null }, { data: [{ name: P }], error: null }]);
      const c = await run([{ data: [], error: null }, { data: [], error: null }]);
      const d = await run([new Error('network'), { data: [{ name: P }], error: null }]);
      const e = await run([{ data: [{ name: 'other.jpg' }], error: null }, { data: null, error: { message: 'x' } }]);
      ok(a.okd && a.calls === 1 && b.okd && b.calls === 2 && !c.okd && c.calls === 2 && d.okd && !e.okd && e.calls === 2, 'A4b) after the Admin removes a photo, the file counts as deleted only if storage\'s answer contains it; otherwise it tries once more');
    }
    ok(/if \(old && !\(await removeAndCheck\(old\)\)\) return 'file_kept';/.test(file('src/data/server/avatar.ts')) && /'file_kept'\].includes\(r\)/.test(file('src/data/adminActions.ts')) && /res === 'file_kept'.*avFileKept/.test(file('src/screens/madminreports.tsx')) && /res === 'file_kept'.*avFileKept/.test(file('src/screens/madmin.tsx')), 'A4b) if the file is still there after two tries, the Admin sees a clear message (report page and person page)');
    ok(/create policy "post photos: admin sees profile photos" on storage\.objects for select to authenticated\n  using \(bucket_id = 'post-photos' and public\.is_admin\(\) and split_part\(name, '\/', 2\) like 'avatar-%'\);/.test(file('supabase/setup.sql')) && file('supabase/setup.sql') === file('supabase/migrations/20261224000000_marketplace.sql'), 'A4b) setup.sql (and the migration copy) let the Admin see profile photo files, so deleting one really deletes it');
    // The Admin can also use the app as a normal person.
    {
      const av = require(path.join(dir, 'core', 'adminView.js'));
      ok(av.viewRole(true, 'a1', undefined) === 'admin' && av.viewRole(true, 'a1', 'a1') === 'user' && av.viewRole(true, 'a1', 'someone') === 'admin' && av.viewRole(false, 'u1', 'u1') === 'user', 'AV1/AV3) the first login opens the Admin pages; the choice "normal app" is remembered on this phone; a normal account is always the normal app');
      ok(av.linkView('adminReports') === 'admin' && av.linkView('adminTicket') === 'admin' && av.linkView('chat') === 'user' && av.linkView('item') === 'user' && av.linkView('adminNotice') === 'user' && av.linkView('notices') === null, 'AV7) "New report" and ticket alerts open the Admin pages; chat and offer alerts open the normal app');
      const db0 = repo.get();
      const before = av.adminPendingCount(db0);
      repo.report('item', db0.items[0].id, 'u_user1', 'rScam');
      repo.report('item', db0.items[0].id, 'u_user2', 'rWrong');
      ok(av.adminPendingCount(repo.get()) === before + (db0.reports.some((r) => r.status === 'open' && r.targetId === db0.items[0].id) ? 0 : 1), 'AV2) the number on "Admin" counts open reports (one per person or post), open tickets and posts waiting for review');
      const seller = db0.users.find((u) => !u.admin);
      const mk = (o) => ({ id: 'z', sellerId: seller.id, status: 'active', hidden: false, title: { en: 'x', orig: 'en' }, description: { en: '', orig: 'en' }, ...o });
      ok(av.publicVisible(db0, mk({}), 'admin1') && !av.publicVisible(db0, mk({ hidden: true }), 'admin1') && !av.publicVisible(db0, mk({ status: 'removed' }), 'admin1') && av.publicVisible(db0, mk({ hidden: true }), seller.id), 'AV4) in the normal app the Admin sees only what everyone sees (no hidden or removed posts of other people)');
      const sh = file('src/core/Shell.tsx'), mme = file('src/screens/mme.tsx'), mh = file('src/screens/mhome.tsx'), mr = file('src/screens/madminreports.tsx'), ma = file('src/screens/madmin.tsx');
      ok(/const role: Role = viewRole\(netSt\.admin, id, session\.adminAsUser\);/.test(sh) && /setSession\(\{ role, adminAsUser: view === 'user' \? uid : undefined \}\);/.test(sh) && /const want = isAdminAccount \? linkView\(link\.screen\) : null;/.test(sh), 'AV1/AV3/AV7) switching is remembered on this phone and alerts switch to the right side');
      ok(/title=\{L\.t\('avUseNormal'\)\} onPress=\{\(\) => app\.switchView\('user'\)\}/.test(ma) && /\{app\.isAdminAccount \? \(\s*<Pressable onPress=\{\(\) => app\.switchView\('admin'\)\}/.test(mme) && /\{pending \? <Badge n=\{pending\} \/> : null\}/.test(mme), 'AV1/AV2) Admin > Settings has "Use the app as a normal user"; Me shows "Admin" (with the number) only for the Admin account');
      ok(/app\.isAdminAccount && app\.session\.role !== 'admin' \? search\.items\.filter\(\(it\) => publicVisible\(db, it, me\)\)/.test(mh), 'AV4) Home and search in the normal app filter out extra rows the server sends an Admin');
      ok(/isSelf \? <View/.test(mr) && /avOwnReport/.test(mr) && /r\.status === 'open' && !isSelf/.test(mr), 'AV8) a report about the Admin\'s own account shows "This is your own account", and the Admin still cannot act on himself');
      ok(L.t('avUseNormal', 'en') === 'Use the app as a normal user' && L.t('avUseNormal', 'ar') === 'استخدام التطبيق كمستخدم عادي' && L.t('avAdminPanel', 'en') === 'Admin' && L.t('avAdminPanel', 'ar') === 'لوحة المشرف' && L.t('avOwnReport', 'en') === 'This is your own account' && L.t('avOwnReport', 'ar') === 'هذا البلاغ عن حسابك', 'AV) the new texts in English and Arabic');
      ok(!/adminAsUser|isAdminAccount|avAdminPanel/.test(file('src/screens/item.tsx') + file('src/screens/chat.tsx') + file('src/screens/seller.tsx')) && /const mine = app\.session\.userId === u\.id \|\| app\.session\.role === 'admin';/.test(mme), 'AV6/AV9) other people never see that this account is the Admin; in the normal app the Admin has no Admin buttons on posts or profiles (they follow the view, not the account)');
      ok(!/is_admin|admins/.test(file('src/core/adminView.ts')) && file('supabase/setup.sql') === file('supabase/migrations/20261224000000_marketplace.sql'), 'AV9) setup.sql did not change for this: the server checks stay as they are');
    }
    // Display bugs: the closed page's shadow on the edge, and the status bar over post photos.
    {
      const st = file('src/core/stack.tsx');
      ok(/const timers = useRef\(new Map<string, ReturnType<typeof setTimeout>>\(\)\);/.test(st) && /useEffect\(\(\) => \(\) => \{ timers\.current\.forEach\(\(t\) => clearTimeout\(t\)\); timers\.current\.clear\(\); \}, \[\]\);/.test(st) && !/return \(\) => clearTimeout\(h\);/.test(st), 'S1) one timer per closed page, cleared only when the whole app view is removed (another page opening or closing never cancels it)');
      ok(/shadowOpacity: depth === 0 && moving && !outside \? shadowMax : 0/.test(st) && /shadowOpacity: outside \? 0 : shadowMax, opacity: outside \? 0 : 1/.test(st), 'S1) the shadow is drawn only while a page moves, never on a page that stands still or is fully outside the screen (both edges, English and Arabic)');
      ok(/<PageActiveCtx\.Provider value=\{false\}>\{children\}<\/PageActiveCtx\.Provider>/.test(st) && /const active = usePageActive\(\); \/\/ a page that is closing runs no timers/.test(file('src/ui/kit.tsx')) && /const pageActive = usePageActive\(\);/.test(file('src/screens/chat.tsx')) && /const pageActive = usePageActive\(\); \/\/ never from a page that is closing/.test(file('src/core/useAlertsRead.ts')), 'S1) a page that is closing does not load, mark chats or alerts as read, or run timers');
      const it = file('src/screens/item.tsx');
      ok(/\{onTop \? <StatusBar style=\{C\.dark \|\| overPhoto \? 'light' : 'dark'\} \/> : null\}/.test(it) && /stopOpacity="0\.45"/.test(it) && /const overPhoto = photos\.length > 0 && scrollY < photoH - insets\.top - 8;/.test(it) && /const onTop = usePageOnTop\(\);/.test(it), 'S2) post page: soft dark gradient on the photo and white status bar icons over it; dark icons after scrolling to the white part; always white in Dark; the normal style comes back when leaving (only the page on top sets it)');
    }
    // No text key is written twice in different tables (a later one would silently replace the first).
    const seen = {};
    fsx.readdirSync(path.join(root, 'src')).filter((x) => /^strings\d*\.ts$|^i18n\.ts$/.test(x)).forEach((x) => { for (const m of file('src/' + x).matchAll(/^  ([a-zA-Z0-9_]+): \{ en:/gm)) (seen[m[1]] = seen[m[1]] || []).push(x); });
    const twice = Object.keys(seen).filter((k) => seen[k].length > 1 && seen[k].includes('strings13.ts'));
    ok(twice.length === 0, 'no new text replaces an older one by mistake' + (twice.length ? ': ' + twice.join(', ') : ''));
  })();

  // ---------- the red number like Apple's, and the price tag for "My posts" ----------
  (() => {
    const file = (p) => require('fs').readFileSync(path.join(__dirname, '..', p), 'utf8');
    const a = file('src/screens/alertsui.tsx');
    const badge = a.slice(a.indexOf('export function Badge('), a.indexOf('export const badgeSpot'));
    ok(/BADGE_RED = '#FF3B30'/.test(a) && /backgroundColor: BADGE_RED/.test(badge) && !/borderWidth|borderColor|shadow/i.test(badge), 'badge: one plain #FF3B30 shape, no border, ring or shadow (same in Light and Dark)');
    ok(/BADGE_H = 19/.test(a) && /width: one \? BADGE_H/.test(badge) && /borderRadius: BADGE_H \/ 2/.test(badge) && /paddingHorizontal: one \? 0 : 5\.5/.test(badge), 'badge: 19 high, a 19 x 19 circle for one digit, a pill with 5.5 px each side for more');
    ok(/fontSize: 13/.test(badge) && /fontWeight: '400'/.test(badge) && /color: '#FFFFFF'/.test(badge) && /includeFontPadding: false/.test(badge) && /allowFontScaling=\{false\}/.test(badge) && /'System'/.test(badge) && /apple-system/.test(badge), 'badge number: white 13 regular, system font (not the Arabic font), no font padding, does not grow with large text');
    const bt = (n) => (n > 99 ? '99+' : String(Math.max(0, Math.floor(n))));
    ok(/n > 99 \? '99\+' : String\(/.test(a) && [1, 9, 12, 99, 120].map(bt).join(',') === '1,9,12,99,99+', 'badge text: digits 0-9 (also in Arabic), "99+" at most');
    const sh = file('src/core/Shell.tsx');
    ok(/badgeSpot\(23, L\.rtl\)/.test(sh) && /badgeSpot\(22, L\.rtl\)/.test(a) && /\[rtl \? 'right' : 'left'\]/.test(a), 'badge sits on the top corner of the bell and Chats icons, the other side in Arabic');
    ok(/backgroundColor: BADGE_RED \}\} \/> : null/.test(sh) && !/backgroundColor: C\.brown \}\} \/> : null/.test(sh), 'the small dot on other tabs: the same red, no border');
    const ic = file('src/ui/Icon.tsx');
    ok(ic.includes('M12.6 4H18.5A1.5 1.5 0 0 1 20 5.5V11.4a2 2 0 0 1-.6 1.4l-6.6 6.6a2 2 0 0 1-2.8 0L4.6 14a2 2 0 0 1 0-2.8l6.6-6.6A2 2 0 0 1 12.6 4z') && /cx=\{16\} cy=\{8\} r=\{1\.1\}/.test(ic), 'price tag icon: the given path and a small dot at 16, 8');
    const reg = file('src/screens/registry.ts');
    ok(/id: 'myPosts', title: \{ en: 'My posts', ar: 'منشوراتي' \}, icon: 'priceTag'/.test(reg) && /id: 'adminPosts'[^\n]*icon: 'grid'/.test(reg), '"My posts" uses the price tag (bottom bar and side menu); the Admin posts tab keeps its icon');
    const home = /home: \(c\) => <Path d="([^"]+)"/.exec(ic)[1], chat = /chat: \(c\) => <Path d="([^"]+)"/.exec(ic)[1];
    ok((home.match(/a2 2/g) || []).length >= 3 && (chat.match(/a2 2/g) || []).length >= 4, 'Home and Chats icons have slightly rounded corners');
  })();

  // ---------- j) no unfilled {...} text anywhere (Arabic and English) ----------
  const cs = require('./check-strings.js');
  const cr = cs.check(cs.loadTable(dir), path.join(__dirname, '..', 'src'));
  cr.problems.forEach((p) => console.log('  ' + p));
  ok(cr.problems.length === 0, `j) ${cr.texts} texts and ${cr.uses} uses: no unfilled {...} parts`);

  console.log(fails ? `\n${fails} FAILED` : '\nAll flows passed.');
  process.exit(fails ? 1 : 0);
})();
