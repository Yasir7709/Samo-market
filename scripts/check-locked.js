// While stores are locked: no store, order, booking, balance, payment, fee or "free" text on the marketplace pages
// (except the "Coming soon" page). Scans every text key used by those pages, in Arabic and English.
// Usage: node scripts/check-locked.js <compiled dir with i18n.js>
const fs = require('fs');
const path = require('path');
const { loadTable } = require('./check-strings.js');

const FILES = ['mhome.tsx', 'mpost.tsx', 'msell.tsx', 'mme.tsx', 'item.tsx', 'chat.tsx', 'auth.tsx', 'shared.tsx', 'bits.tsx', 'madmin.tsx', 'mcontact.tsx', 'mprivacy.tsx', 'sauth.tsx', 'sprofile.tsx'];
// From me.tsx only the language and auto-translate parts are used now (the old Me page stays in the code, unused).
const EXTRA_KEYS = ['language', 'autoTranslate', 'autoTranslateSub', 'trStatusLbl', 'trReady', 'trNotDownloaded', 'trDownloading', 'trSlow', 'trUnsupported', 'downloadBtn', 'tryAgain', 'trHelpIos', 'trHelpAndroid'];
// Keys used only inside "stores open" branches, or that name the Stores tab / Coming soon page itself.
const STORE_ONLY = new Set(['myOrders', 'myStore', 'openStoreMode', 'continueSetup', 'addMyStore', 'refundsLbl', 'mStores', 'mSoon', 'mStoresSoonTitle', 'mDemoStores', 'mDemoStoresSub', 'mInterest', 'mWaitlistN', 'adminDash', 'storeSub', 'storeTitle', 'payWith', 'payMethodNote', 'refundBox', 'refundBoxOrder', 'aStoreInterest']);
const BAD_EN = /\b(fee|fees|free|owe|owes|owed|balance|payment|payments|refund|refunds|order|orders|booking|bookings|store|stores|checkout|cart)\b/i;
const BAD_AR = /(رسوم|مجان|عليك|رصيد|استرداد|الطلبات|طلبك|طلباتي|الحجوزات|متجر|المتاجر|الدفع الإلكتروني)/;

function scan(dir) {
  const table = loadTable(dir);
  const keys = new Set();
  for (const f of FILES) {
    const text = fs.readFileSync(path.join(__dirname, '..', 'src', 'screens', f), 'utf8');
    for (const m of text.matchAll(/\bL\.t\(\s*'([a-zA-Z]\w*)'/g)) keys.add(m[1]);
  }
  EXTRA_KEYS.forEach((k) => keys.add(k));
  const bad = [];
  for (const k of keys) {
    if (STORE_ONLY.has(k) || !table[k]) continue;
    const v = table[k];
    if (BAD_EN.test(v.en) || BAD_AR.test(v.ar)) bad.push(`${k}: ${v.en} | ${v.ar}`);
  }
  return { bad, keys: keys.size };
}
module.exports = { scan };
if (require.main === module) {
  const r = scan(process.argv[2]);
  r.bad.forEach((b) => console.log('FAIL  ' + b));
  console.log(`${r.keys} texts checked: ${r.bad.length ? r.bad.length + ' problems' : 'no store or fee words'}`);
}
