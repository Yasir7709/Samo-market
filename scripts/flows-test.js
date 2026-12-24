// Runs the end-to-end flows against the data layer (compiled to plain JS).
// Usage: npx tsc src/data/repo.ts --outDir <dir> --module commonjs --target es2020 --esModuleInterop --skipLibCheck --resolveJsonModule
//        node scripts/flows-test.js <dir>
const Module = require('module');
const path = require('path');
const orig = Module._load;
Module._load = function (req, ...rest) {
  if (req === '@react-native-async-storage/async-storage') return { default: { getItem: async () => null, setItem: async () => {} } };
  if (req === 'react') return { useSyncExternalStore: () => null };
  return orig.call(this, req, ...rest);
};
const { repo, storeWeek, feeTotals, balanceOf, dueInfo } = require(path.join(process.argv[2], 'data', 'repo.js'));
let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) fails++; };
const D = 86400000;
const sale = (id) => repo.get().sales.find((s) => s.id === id);
const bal = (u) => balanceOf(repo.get(), u);
const post = (title, price) => repo.postItem('u_seller', { title, price, condition: 'good', description: 'x', area: 'rsi', leavingSoon: false, photos: ['art:lamp'] });

// Flow 1: post -> buyer messages and holds (cash) -> seller closes post -> picks buyer -> sold -> 3% fee on balance -> buyer confirms.
repo.reset();
ok(bal('u_seller') === 4.5, 'Sample Seller starts with SAR 4.50 balance (microwave fee)');
const id = post('Test lamp', 320);
const chat = repo.openChat(id, 'u_buyer');
repo.sendMessage(chat, 'u_buyer', 'Is it still available?');
ok(repo.placeHold(id, 'u_buyer'), 'buyer holds the item (pay cash when they meet)');
ok(!repo.placeHold(id, 'u_buyer2'), 'nobody else can hold it');
const it = repo.get().items.find((x) => x.id === id);
ok(it.hold && Math.round((it.hold.until - Date.now()) / 60000) === 120, 'hold lasts 2 hours');
const s1 = repo.recordSale(id, 'u_buyer', 320);
ok(sale(s1).fee === 9.6 && sale(s1).buyerStatus === 'pending', `sold for SAR 320, 3% fee SAR ${sale(s1).fee}, buyer asked to confirm`);
ok(repo.get().items.find((x) => x.id === id).status === 'sold', 'post is marked sold');
ok(bal('u_seller') === 14.1 && dueInfo(repo.get(), 'u_seller').mustPay, 'balance SAR 14.10 is over SAR 10, so the app asks to pay');
ok(repo.get().notices.some((n) => n.userId === 'u_buyer' && n.link?.screen === 'confirmSale'), 'buyer gets "Did you buy this for SAR 320?"');
repo.buyerConfirm(s1);
ok(sale(s1).buyerStatus === 'confirmed', 'buyer says Yes');
repo.payBalance('u_seller', 'mada');
ok(bal('u_seller') === 0 && !repo.get().dueSince.u_seller, 'seller pays the balance with mada; nothing owed');

// Editing the price later (7 days): fee difference goes on the balance.
repo.editSalePrice(s1, 300, 'seller');
ok(sale(s1).fee === 9 && bal('u_seller') === -0.6, 'lower price after paying: SAR 0.60 credit');
repo.editSalePrice(s1, 400, 'seller');
ok(sale(s1).fee === 12 && bal('u_seller') === 2.4, 'higher price: SAR 3 more owed (balance SAR 2.40)');
ok(sale(s1).history.length === 2, 'every price change is kept for Admin');
ok(sale(s1).buyerStatus === 'pending', 'the buyer is asked again after the seller changes the price');
repo.get().sales.find((s) => s.id === s1).at = Date.now() - 8 * D;
ok(!repo.canEditSale(s1) && !repo.editSalePrice(s1, 350, 'seller'), 'after 7 days the seller can no longer edit');

// Flow 2: "Didn't sell, remove post" with Undo, no fee.
repo.reset();
const before = repo.get().ledger.length;
const snap = repo.removeItem('i_sofa');
ok(repo.get().items.find((x) => x.id === 'i_sofa').status === 'removed' && repo.get().ledger.length === before, 'post removed with no fee');
repo.restoreItem('i_sofa', snap);
ok(repo.get().items.find((x) => x.id === 'i_sofa').status === 'active', 'Undo brings the post back');

// Buyer says a different price -> seller accepts / keeps; buyer says they didn't buy.
const a = repo.recordSale('i_sofa', 'u_buyer2', 450);
repo.buyerClaim(a, 400);
ok(sale(a).buyerStatus === 'claimed' && sale(a).fee === 13.5, 'buyer says SAR 400; fee unchanged until the seller answers');
ok(repo.get().notices.some((n) => n.userId === 'u_seller' && n.link?.screen === 'reviewClaim'), 'seller is asked "The buyer says SAR 400. Is that right?"');
repo.sellerAcceptClaim(a);
ok(sale(a).price === 400 && sale(a).fee === 12 && sale(a).buyerStatus === 'confirmed', 'seller accepts: price SAR 400, fee SAR 12');
const b = repo.recordSale('i_chair', 'u_buyer3', 180);
repo.buyerClaim(b, 150);
repo.sellerKeep(b);
ok(sale(b).price === 180 && sale(b).flagged, 'seller keeps the price: shown to Admin');
const c = repo.recordSale('i_lamp', 'u_buyer', 60);
repo.buyerDeny(c);
ok(sale(c).flagged && sale(c).buyerStatus === 'denied', '"I didn\'t buy this": shown to Admin');
const e = repo.recordSale('i_fan', null, 45);
ok(sale(e).buyerStatus === 'none', '"Someone else": no buyer question');
repo.get().sales.find((s) => s.id === c).buyerStatus = 'pending';
repo.get().sales.find((s) => s.id === c).at = Date.now() - 4 * D;
repo.runChecks();
ok(sale(c).buyerStatus === 'auto', 'no answer in 3 days: the seller\'s price is kept');

// Balance under SAR 10: nothing to pay now.
repo.reset();
const u = repo.recordSale('i_chair', 'u_buyer', 100);
ok(bal('u_seller') === 7.5 && !dueInfo(repo.get(), 'u_seller').mustPay, 'balance SAR 7.50 is under SAR 10: "Nothing to pay now"');
void u;

// Reminders after 3 and 7 days; posting blocked after 14 days unpaid.
repo.reset();
repo.recordSale('i_sofa', 'u_buyer', 450);
repo.demoAgeBalance('u_seller', 15);
const rem = repo.get().notices.filter((n) => n.userId === 'u_seller' && n.link?.screen === 'balance').length;
ok(rem === 2, `two polite reminders sent (${rem})`);
ok(dueInfo(repo.get(), 'u_seller').blocked && post('Blocked post', 100) === null, 'after 14 days unpaid the seller cannot post');
ok(!!repo.openChat('i_bike', 'u_buyer') && repo.get().items.some((x) => x.sellerId === 'u_seller' && x.status === 'hold'), 'old posts and chats keep working');
repo.payBalance('u_seller', 'visa');
ok(!dueInfo(repo.get(), 'u_seller').blocked && post('After paying', 100) !== null, 'after paying, posting works again');
repo.setSettings({ sellFee: 4, payAt: 20, blockDays: 10 });
ok(repo.get().settings.sellFee === 4 && repo.get().settings.payAt === 20 && repo.get().settings.blockDays === 10, 'Admin can change the 3%, the SAR 10 limit and the 14 days');

// Flow 3: store order -> accept -> ready -> complete -> 10% in dashboard and admin.
repo.reset();
const w0 = storeWeek(repo.get(), 'st_bakery1');
const f0 = feeTotals(repo.get());
const oid = repo.placeOrder('st_bakery1', 'u_buyer', [{ productId: 'p_b1_cherry', name: { en: 'Cherry cake', ar: 'كيكة الكرز' }, qty: 1, price: 85 }], 'pickup', 'apple');
['accepted', 'ready', 'completed'].forEach((st) => repo.setOrderStatus(oid, st));
const w1 = storeWeek(repo.get(), 'st_bakery1');
const f1 = feeTotals(repo.get());
ok(w1.sales - w0.sales === 85 && Math.round((w1.fees - w0.fees) * 100) === 850, `store order: sales +85, fee +${(w1.fees - w0.fees).toFixed(2)} (10%)`);
ok(Math.round((f1.storeFees - f0.storeFees) * 100) === 850, 'admin 10% total grows by the same SAR 8.50');

// Flow 4: barber booking blocks the slot.
const day = new Date(Date.now() + D);
const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
const bid = repo.placeBooking('st_barber1', 'u_buyer', 'p_br_cut', key, '20:00', 'apple');
ok(!!bid && !repo.isSlotFree('st_barber1', key, '20:00', 30), 'booked time is no longer free');
ok(repo.placeBooking('st_barber1', 'u_buyer2', 'p_br_cut', key, '20:00', 'apple') === null, 'no double booking');

// Sample history matches everywhere.
repo.reset();
const ft = feeTotals(repo.get());
ok(ft.itemFees === 57.75 && ft.paid === 27 && ft.owed === 30.75, `admin: item fees ${ft.itemFees}, paid ${ft.paid}, owed ${ft.owed}`);
ok(ft.blocked.length === 1 && ft.blocked[0] === 'u_faisal', 'admin: Faisal cannot post (16 days unpaid)');
ok(repo.get().sales.some((s) => s.buyerId === 'u_buyer' && s.buyerStatus === 'pending'), 'Sample Buyer has a sale waiting to confirm (bookshelf)');
console.log(fails ? `\n${fails} FAILED` : '\nAll flows passed.');
process.exit(fails ? 1 : 0);
