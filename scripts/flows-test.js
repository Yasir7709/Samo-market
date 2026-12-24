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
  // ---------- a) sell an item → owe SAR 3 → book a SAR 30 haircut → pay SAR 33 → balance 0 ----------
  repo.reset();
  ok(bal('u_user1') === 3 && bal('u_user2') === -30, 'demo: User 1 owes SAR 3, User 2 has SAR 30 credit');
  const item = repo.postItem('u_new', { title: 'Lamp', price: 100, condition: 'good', category: 'home', description: '', area: 'rsi', leavingSoon: false, photos: ['art:lamp'] });
  ok(!repo.placeHold(item, 'u_new'), 'a user cannot hold (buy) their own item');
  ok(repo.placeHold(item, 'u_user3'), 'another user holds it (cash)');
  repo.recordSale(item, 'u_user3', 100);
  ok(bal('u_new') === 3, 'sold for SAR 100 → owes SAR 3');
  const day = dayNot([4, 5]);
  const slot = freeTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed')[0];
  const q = quote('u_new', 'st_barber1', [{ productId: 'p_br_cut', name: { en: 'Haircut', ar: 'قص شعر' }, qty: 1, price: 30 }], 'pickup', true);
  ok(q.total === 30 && q.extraFee === 3 && q.charged === 33, `payment: Haircut SAR 30 + unpaid fee SAR 3 = SAR ${q.charged}`);
  const b1 = repo.placeBooking('st_barber1', 'u_new', 'p_br_cut', day, slot.time, 'sf_ahmed', 'apple', true);
  const o1 = db().orders.find((o) => o.id === b1);
  ok(!!b1 && bal('u_new') === 0, 'paid SAR 33 → balance 0');
  ok(o1.total === 30 && o1.fee === 3, 'the store sees SAR 30; its 10% fee is on SAR 30 only (SAR 3)');
  const p1 = pay.paymentRows(db()).find((r) => r.orderId === b1);
  ok(p1.customerPaid === 33 && p1.storeOrder === 30 && p1.saleFee === 3 && p1.storeReceives === 27 && p1.appEarns === 6, 'Admin payment: paid 33 = order 30 + sale fee 3; store receives 27; app earns 6 (10% fee 3 + sale fee 3)');
  ok(p1.saleId && db().sales.find((x) => x.id === p1.saleId).itemId === item, 'the unpaid sale fee links to that sale');
  ok(p1.cardCost === 0.5 && p1.appKeeps === 5.5 && p1.status === 'paid', 'estimated card cost 1.5% (0.50); app keeps 5.50; status paid');
  const wk = R.storeStats(db(), 'st_barber1', 3650);
  ok(Math.abs(wk.sales - wk.orders.reduce((a, o) => a + o.total, 0)) < 0.01, 'store sales are store order totals only (no customer fee or balance)');
  const t0 = pay.paymentTotals(db(), pay.paymentRows(db()), pay.periodStart('today'));
  ok(t0.storeFees >= 3 && t0.saleFeesCollected >= 3, 'today totals keep 10% store fees and 3% sale fees separate');
  ok(pay.paymentsCsv(db(), [p1]).split('\n').length === 2, 'export: one CSV line per payment');

  // ---------- b) cancel in time → app balance → SAR 30 credit → use it in the bakery ----------
  ok(repo.buyerCancel(b1) === 'refund', 'cancelled in time: full refund');
  const rf1 = db().orders.find((o) => o.id === b1).refundId;
  const r1 = db().refunds.find((r) => r.id === rf1);
  ok(r1.amount === 30 && r1.status === 'choose', 'refund is SAR 30 (the earlier SAR 3 fee is not refunded); the customer chooses');
  ok(db().orders.find((o) => o.id === b1).fee === 0, 'a refunded booking has no 10% fee');
  repo.chooseRefund(rf1, 'balance');
  ok(bal('u_new') === -30 && db().refunds.find((r) => r.id === rf1).choiceAt > 0, 'chose app balance → SAR 30 credit, saved with the date');
  const p1r = pay.paymentRows(db()).find((r) => r.orderId === b1);
  ok(p1r.status === 'refunded_balance' && p1r.storeReceives === 0 && p1r.appEarns === 3, 'after the refund: status refunded to balance, store receives 0, app keeps only the earlier sale fee');
  const lines = [{ productId: 'p_b1_cherry', name: { en: 'Cherry cake', ar: 'كيكة الكرز' }, qty: 1, price: 85 }];
  const q2 = quote('u_new', 'st_bakery1', lines, 'pickup', true);
  ok(q2.creditUsed === 30 && q2.charged === q2.total - 30, `bakery: app balance used − SAR 30 (pay SAR ${q2.charged})`);
  const q3 = quote('u_new', 'st_bakery1', lines, 'pickup', false);
  ok(q3.creditUsed === 0, 'the user can turn off using the balance for one order');
  repo.placeOrder('st_bakery1', 'u_new', lines, 'pickup', 'apple', true);
  ok(bal('u_new') === 0, 'credit used up → balance 0');

  // ---------- c) cancel in time → card → pending in Admin ----------
  const slot2 = freeTimes('st_barber1', 'p_br_cut', day, 'sf_ahmed')[0];
  const b2 = repo.placeBooking('st_barber1', 'u_user3', 'p_br_cut', day, slot2.time, 'sf_ahmed', 'mada', true);
  repo.buyerCancel(b2);
  const rf2 = db().orders.find((o) => o.id === b2).refundId;
  repo.chooseRefund(rf2, 'card');
  ok(db().refunds.find((r) => r.id === rf2).status === 'card_pending', 'chose card → shows as pending in Admin');
  ok(db().refunds.some((r) => r.status === 'card_pending' && Date.now() - (r.choiceAt || r.createdAt) > 10 * D), 'Admin warning: a card refund older than 10 days (sample data)');

  // ---------- d) no-show gets no refund; late cancel gets no refund ----------
  const slot3 = freeTimes('st_barber1', 'p_br_cut', day, 'sf_saeed')[0];
  const b3 = repo.placeBooking('st_barber1', 'u_user2', 'p_br_cut', day, slot3.time, 'sf_saeed', 'apple', false);
  repo.setOrderStatus(b3, 'noshow');
  ok(!db().orders.find((o) => o.id === b3).refundId, 'no-show: no refund');
  const slot4 = freeTimes('st_barber1', 'p_br_beard', day, 'sf_saeed')[0];
  const b4 = repo.placeBooking('st_barber1', 'u_user2', 'p_br_beard', day, slot4.time, 'sf_saeed', 'apple', false);
  const o4 = core.state.db.orders.find((o) => o.id === b4);
  const soon = new Date(Date.now() + 60 * 60000);
  o4.booking.day = dayKey(soon.getTime());
  o4.booking.time = `${String(soon.getHours()).padStart(2, '0')}:${String(soon.getMinutes()).padStart(2, '0')}`;
  ok(repo.buyerCancel(b4) === 'norefund', 'cancelling a booking too late (1 hour before): no refund');
  ok(!db().orders.find((o) => o.id === b4).refundId, 'late cancel created no refund');
  const ordered = repo.placeOrder('st_bakery1', 'u_user3', lines, 'pickup', 'apple', false);
  repo.setOrderStatus(ordered, 'accepted');
  ok(repo.buyerCancel(ordered) === 'no', 'food being prepared cannot be cancelled (Report a problem instead)');
  repo.reportProblem(ordered, 'u_user3', 'Cake was not ready');
  const req = db().refunds.find((r) => r.orderId === ordered);
  repo.adminApproveRefund('u_admin', req.id, 'Store confirmed');
  ok(db().refunds.find((r) => r.id === req.id).status === 'choose', 'Admin can approve a refund with a reason');
  ok(db().adminLog.some((a) => a.action === 'approve_refund'), 'admin action recorded');

  // ---------- e) add a store → Admin approves → it appears ----------
  const sid = repo.createStoreDraft('u_new');
  repo.updateStore(sid, { name: { en: 'Fresh Juice', ar: 'عصير طازج' }, type: 'cafe', licence: { type: 'home', number: 'H-1', expiry: '2027-01-01' }, bank: { name: 'X', iban: 'SA00', sample: true } });
  ok(repo.createStoreDraft('u_new') === sid, 'one store per account');
  repo.submitStore(sid);
  const visible = () => db().stores.filter((s) => s.status === 'approved').some((s) => s.id === sid);
  ok(!visible(), 'waiting for approval: not visible to customers');
  repo.adminSetStoreStatus('u_admin', sid, 'approved');
  ok(visible(), 'Admin approves → it appears');

  // ---------- f) book while the store is closed for the night ----------
  const s1 = core.state.db.stores.find((x) => x.id === 'st_barber1');
  const wd = new Date().getDay();
  const saved = JSON.stringify(s1.week);
  s1.week[wd] = { closed: true, ranges: [] };
  ok(!isOpenNow(s1) && storeAccepting(s1), 'closed now, but still accepting bookings');
  const slot5 = freeTimes('st_barber1', 'p_br_cut', day, 'any')[0];
  ok(!!repo.placeBooking('st_barber1', 'u_user1', 'p_br_cut', day, slot5.time, 'any', 'apple', true), 'booked a future time while the store is closed');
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
  const en = await translateText('لابتوب للبيع ماك ١٦ جيجا', 'ar', 'en');
  ok(en === 'Mac laptop for sale, 16 GB', `Arabic → English: "${en}"`);
  const back = await translateText(en, 'en', 'ar');
  ok(back === 'لابتوب للبيع ماك ١٦ جيجا', 'English → Arabic gives the original back');
  ok(!!repo.cachedTranslation('ar>en|لابتوب للبيع ماك ١٦ جيجا'), 'translation saved so it is not repeated');
  ok((await translateText('كلمات غير معروفة تمامًا هنا', 'ar', 'en')) === null, 'unknown text: no translation → the original is shown (never empty)');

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
  const grid = R.allTimes('st_barber1', 'p_br_cut', bt[0].day, bt[0].staffId);
  const taken = grid.find((x) => x.time === bt[0].time);
  ok(!!taken && taken.free === false, `a booked time (${bt[0].time}) is shown but cannot be picked`);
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
  ok(R.dueInfo(db(), 'u_faisal').blocked && repo.postItem('u_faisal', { title: 'x', price: 5, condition: 'good', category: 'other', description: '', area: 'rsi', leavingSoon: false, photos: ['art:lamp'] }) === null, 'owes SAR 10+ for 14 days: cannot post until paid');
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

  console.log(fails ? `\n${fails} FAILED` : '\nAll flows passed.');
  process.exit(fails ? 1 : 0);
})();
