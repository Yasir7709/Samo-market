// End-to-end flows (a–j) against the data layer, compiled to plain JS.
// Usage: npx tsc src/data/repo.ts src/core/translate.ts --outDir <dir> --module commonjs --target es2020 --esModuleInterop --skipLibCheck --resolveJsonModule --jsx react
//        node scripts/flows-test.js <dir>
const Module = require('module');
const path = require('path');
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@react-native-async-storage/async-storage') return { default: { getItem: async () => null, setItem: async () => {} } };
  if (req === 'react') return { useSyncExternalStore: () => null, useEffect: () => {}, useState: (v) => [v, () => {}] };
  if (req === 'react-native') return { Platform: { OS: 'web' } };
  return orig.call(this, req, ...rest);
};
const dir = process.argv[2];
const R = require(path.join(dir, 'data', 'repo.js'));
const core = require(path.join(dir, 'data', 'core.js'));
const people = require(path.join(dir, 'data', 'people.js'));
const { translateText } = require(path.join(dir, 'core', 'translate.js'));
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

  // ---------- b) cancel in time → app balance → SAR 30 credit → use it in the bakery ----------
  ok(repo.buyerCancel(b1) === 'refund', 'cancelled in time: full refund');
  const rf1 = db().orders.find((o) => o.id === b1).refundId;
  const r1 = db().refunds.find((r) => r.id === rf1);
  ok(r1.amount === 30 && r1.status === 'choose', 'refund is SAR 30 (the earlier SAR 3 fee is not refunded); the customer chooses');
  ok(db().orders.find((o) => o.id === b1).fee === 0, 'a refunded booking has no 10% fee');
  repo.chooseRefund(rf1, 'balance');
  ok(bal('u_new') === -30 && db().refunds.find((r) => r.id === rf1).choiceAt > 0, 'chose app balance → SAR 30 credit, saved with the date');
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
