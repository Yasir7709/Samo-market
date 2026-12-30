import { clockNow } from './core/clock';
import type { AreaId, Condition, L10n, Lang, OrderStatus, PayMethod } from './data/types';
import { S2 } from './strings';
import { S3 } from './strings3';
import { S4 } from './strings4';
import { S5 } from './strings5';
import { S6 } from './strings6';
import { S7 } from './strings7';
import { S8 } from './strings8';
import { S9 } from './strings9';
import { S10 } from './strings10';
import { S11 } from './strings11';
import { S12 } from './strings12';
import { S13 } from './strings13';
import { S14 } from './strings14';

const LRM = '\u200E'; // left-to-right mark: keeps a minus sign and digits together in Arabic

/** Turns Arabic-Indic and Persian digits (and the Arabic decimal mark) into 0-9. */
export function normalizeDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,،]/g, '.');
}

/** Parses a typed price (accepts ٠-٩ and 0-9). Returns NaN when empty. */
export function parsePrice(s: string): number {
  const clean = normalizeDigits(s).replace(/[^0-9.]/g, '');
  if (!clean) return NaN;
  const parts = clean.split('.');
  const v = parseFloat(parts[0] + (parts.length > 1 ? '.' + parts.slice(1).join('').slice(0, 2) : ''));
  return isFinite(v) ? v : NaN;
}

/** Keeps only digits and one decimal point while typing. */
export function cleanPriceInput(s: string): string {
  const n = normalizeDigits(s).replace(/[^0-9.]/g, '');
  const i = n.indexOf('.');
  if (i < 0) return n.slice(0, 7);
  return (n.slice(0, i).slice(0, 7) + '.' + n.slice(i + 1).replace(/\./g, '').slice(0, 2));
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function num(n: number): string {
  const r = round2(Math.abs(n));
  const whole = Math.floor(r);
  const cents = Math.round((r - whole) * 100);
  const w = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (n < 0 ? '−' : '') + (cents ? `${w}.${cents.toString().padStart(2, '0')}` : w);
}

/** "SAR 450" in English, "450 ريال" in Arabic (normal right-to-left order; a minus stays with its number). */
export function money(n: number, lang: Lang): string {
  if (lang === 'ar') return n < 0 ? `${LRM}${num(n)} ريال` : `${num(n)} ريال`;
  if (n < 0) return `− SAR ${num(-n)}`;
  return `SAR ${num(n)}`;
}

export function pct(n: number, lang: Lang) {
  return lang === 'ar' ? `%${num(n)}` : `${num(n)}%`;
}

export function tr(l: L10n | undefined, lang: Lang) {
  if (!l) return '';
  return l[lang] || l.en || l.ar;
}

/** "4:30 PM" / "4:30 م". hhmm is "16:30". */
export function timeLabel(hhmm: string, lang: Lang) {
  const [h, m] = hhmm.split(':').map(Number);
  const h12 = ((h + 11) % 12) + 1;
  const mm = m.toString().padStart(2, '0');
  if (lang === 'ar') return `${h12}:${mm} ${h < 12 ? 'ص' : 'م'}`;
  return `${h12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}

export function clockOf(ms: number) {
  const d = new Date(ms);
  return `${d.getHours()}:${d.getMinutes().toString().padStart(2, '0')}`;
}

const MONTHS: L10n[] = [
  { en: 'January', ar: 'يناير' }, { en: 'February', ar: 'فبراير' }, { en: 'March', ar: 'مارس' },
  { en: 'April', ar: 'أبريل' }, { en: 'May', ar: 'مايو' }, { en: 'June', ar: 'يونيو' },
  { en: 'July', ar: 'يوليو' }, { en: 'August', ar: 'أغسطس' }, { en: 'September', ar: 'سبتمبر' },
  { en: 'October', ar: 'أكتوبر' }, { en: 'November', ar: 'نوفمبر' }, { en: 'December', ar: 'ديسمبر' },
];
export const WEEKDAYS_SHORT: L10n[] = [
  { en: 'Sun', ar: 'الأحد' }, { en: 'Mon', ar: 'الاثنين' }, { en: 'Tue', ar: 'الثلاثاء' },
  { en: 'Wed', ar: 'الأربعاء' }, { en: 'Thu', ar: 'الخميس' }, { en: 'Fri', ar: 'الجمعة' }, { en: 'Sat', ar: 'السبت' },
];

export function dateLabel(ms: number, lang: Lang) {
  const d = new Date(ms);
  return lang === 'ar' ? `${d.getDate()} ${MONTHS[d.getMonth()].ar}` : `${d.getDate()} ${MONTHS[d.getMonth()].en}`;
}

export function dayKey(ms: number) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}-${d.getDate().toString().padStart(2, '0')}`;
}

export function dayKeyLabel(key: string, lang: Lang) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const today = dayKey(clockNow());
  if (key === today) return lang === 'ar' ? 'اليوم' : 'Today';
  return tr(WEEKDAYS_SHORT[dt.getDay()], lang);
}

export function ago(ms: number, lang: Lang) {
  const diff = clockNow() - ms;
  const min = Math.floor(diff / 60000);
  if (min < 1) return lang === 'ar' ? 'الآن' : 'Just now';
  if (min < 60) return lang === 'ar' ? `قبل ${min} د` : `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return lang === 'ar' ? `قبل ${h} س` : `${h} h ago`;
  const days = Math.floor(h / 24);
  if (days === 1) return lang === 'ar' ? 'أمس' : 'Yesterday';
  return dateLabel(ms, lang);
}

export function countdown(msLeft: number) {
  const s = Math.max(0, Math.floor(msLeft / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
}

export const AREAS: { id: AreaId; name: L10n; short: L10n }[] = [
  { id: 'umluj', name: { en: 'Umluj', ar: 'أملج' }, short: { en: 'Umluj', ar: 'أملج' } },
  {
    id: 'rsi',
    name: { en: 'Red Sea International Airport area', ar: 'منطقة مطار البحر الأحمر الدولي' },
    short: { en: 'RSI Airport', ar: 'مطار البحر الأحمر' },
  },
  { id: 'wajh', name: { en: 'Al Wajh area', ar: 'منطقة الوجه' }, short: { en: 'Al Wajh', ar: 'الوجه' } },
  { id: 'amaala', name: { en: 'AMAALA area', ar: 'منطقة أمالا' }, short: { en: 'AMAALA', ar: 'أمالا' } },
];
export const areaName = (id: AreaId, lang: Lang) => tr(AREAS.find((a) => a.id === id)?.name, lang);
export const areaShort = (id: AreaId, lang: Lang) => tr(AREAS.find((a) => a.id === id)?.short, lang);

export const CONDITIONS: { id: Condition; name: L10n }[] = [
  { id: 'new', name: { en: 'Like new', ar: 'كالجديد' } },
  { id: 'good', name: { en: 'Good', ar: 'جيدة' } },
  { id: 'fair', name: { en: 'Fair', ar: 'مقبولة' } },
];

export const PAY_NAMES: Record<PayMethod, L10n> = {
  apple: { en: 'Apple Pay', ar: 'Apple Pay' },
  google: { en: 'Google Pay', ar: 'Google Pay' },
  card: { en: 'Bank card (mada, Visa)', ar: 'بطاقة بنكية (مدى، فيزا)' },
  mada: { en: 'mada', ar: 'مدى' },
  visa: { en: 'Visa', ar: 'فيزا' },
  cash: { en: 'Cash', ar: 'نقدًا' },
};

export const STATUS_NAMES: Record<OrderStatus, L10n> = {
  new: { en: 'New', ar: 'جديد' },
  accepted: { en: 'Accepted', ar: 'مقبول' },
  ready: { en: 'Ready', ar: 'جاهز' },
  completed: { en: 'Completed', ar: 'مكتمل' },
  cancelled: { en: 'Cancelled', ar: 'ملغي' },
  noshow: { en: 'No-show', ar: 'لم يحضر' },
};

/** All interface text. Keys are short English hints. */
export const S = {
  appName: { en: 'Village Marketplace', ar: 'سوق القرية' },
  // welcome / sign up
  welcomeTitle: { en: "Buy and sell near you", ar: "اشترِ وبِع بالقرب منك" },
  welcomeSub: { en: "Used things from your neighbours.", ar: "أغراض مستعملة من جيرانك." },
  phoneLabel: { en: 'Your phone number', ar: 'رقم جوالك' },
  phoneHint: { en: 'Demo: we send a code to this email to sign in.', ar: 'تجريبي: نرسل رمزًا إلى هذا البريد لتسجيل الدخول.' },
  continue: { en: 'Continue', ar: 'متابعة' },
  demoAccounts: { en: 'Demo accounts', ar: 'حسابات تجريبية' },
  demoAccountsHint: { en: 'Sign in with one tap to test.', ar: 'ادخل بلمسة واحدة للتجربة.' },
  codeTitle: { en: 'Enter the code', ar: 'أدخل الرمز' },
  codeSub: { en: 'We sent a 6-digit code to', ar: 'أرسلنا رمزًا من 6 أرقام إلى' },
  codeDemo: { en: 'Demo mode: the code is always 123456.', ar: 'الوضع التجريبي: الرمز دائمًا 123456.' },
  codeWrong: { en: 'That code is not right. Try 123456.', ar: 'الرمز غير صحيح. جرّب 123456.' },
  verify: { en: 'Verify', ar: 'تحقق' },
  roleTitle: { en: 'How will you use Village Marketplace?', ar: 'كيف ستستخدم سوق القرية؟' },
  roleSub: { en: 'You can change this later.', ar: 'يمكنك تغيير ذلك لاحقًا.' },
  buyer: { en: 'Buyer', ar: 'مشترٍ' },
  buyerSub: { en: 'Find items, order food, book services', ar: 'ابحث عن أغراض، واطلب الطعام، واحجز الخدمات' },
  seller: { en: 'Seller', ar: 'بائع' },
  sellerSub: { en: 'Sell your belongings, pay a fee when they sell', ar: 'بِع أغراضك وادفع رسومًا عند البيع' },
  store: { en: 'Store', ar: 'متجر' },
  storeSub: { en: 'List free, take orders and bookings', ar: 'اعرض مجانًا واستقبل الطلبات والحجوزات' },
  admin: { en: 'Admin', ar: 'المشرف' },
  areaTitle: { en: 'Where are you?', ar: 'أين أنت؟' },
  areaSub: { en: 'We show things near you first.', ar: 'نعرض لك الأقرب أولًا.' },
  // home
  search: { en: 'Search items and stores', ar: 'ابحث عن أغراض ومتاجر' },
  usedItems: { en: 'Used items', ar: 'أغراض مستعملة' },
  stores: { en: 'Stores', ar: 'متاجر' },
  newNear: { en: 'New near you', ar: 'جديد بالقرب منك' },
  newestFirst: { en: 'Newest first', ar: 'الأحدث أولًا' },
  otherAreas: { en: 'In other areas', ar: 'في مناطق أخرى' },
  nothingFound: { en: 'Nothing found. Try another word or area.', ar: 'لا توجد نتائج. جرّب كلمة أو منطقة أخرى.' },
  leavingSoon: { en: 'Leaving soon', ar: 'مغادر قريبًا' },
  onHold: { en: 'On hold', ar: 'محجوز' },
  sold: { en: 'Sold', ar: 'مباع' },
  removed: { en: 'Removed', ar: 'محذوف' },
  chooseArea: { en: 'Choose your area', ar: 'اختر منطقتك' },
  open: { en: 'Open', ar: 'مفتوح' },
  closed: { en: 'Closed', ar: 'مغلق' },
  closedNow: { en: 'Closed now', ar: 'مغلق الآن' },
  // tabs
  tHome: { en: 'Home', ar: 'الرئيسية' },
  tChats: { en: 'Chats', ar: 'المحادثات' },
  tOrders: { en: 'Orders', ar: 'طلباتي' },
  tMe: { en: 'Me', ar: 'حسابي' },
  tPosts: { en: 'My posts', ar: 'إعلاناتي' },
  tSales: { en: 'Sales', ar: 'المبيعات' },
  tDashboard: { en: 'Dashboard', ar: 'اللوحة' },
  tStoreOrders: { en: 'Orders', ar: 'الطلبات' },
  tMenu: { en: 'Menu', ar: 'القائمة' },
  tOverview: { en: 'Overview', ar: 'نظرة عامة' },
  tStores: { en: 'Stores', ar: 'المتاجر' },
  tPostsAdmin: { en: 'Posts', ar: 'الإعلانات' },
  // item
  pickupBefore: { en: 'Pick up before', ar: 'الاستلام قبل' },
  leavingSoonDot: { en: 'Leaving soon.', ar: 'مغادر قريبًا.' },
  phoneVerified: { en: 'Phone verified', ar: 'رقم الجوال موثّق' },
  report: { en: 'Report', ar: 'إبلاغ' },
  message: { en: 'Message', ar: 'مراسلة' },
  buy: { en: 'Buy', ar: 'شراء' },
  condition: { en: 'Condition', ar: 'الحالة' },
  yourItem: { en: 'This is your post.', ar: 'هذا إعلانك.' },
  manage: { en: 'Manage post', ar: 'إدارة الإعلان' },
  heldForYou: { en: 'On hold for you', ar: 'محجوز لك' },
  heldForOther: { en: 'On hold for another buyer', ar: 'محجوز لمشترٍ آخر' },
  heldOtherSub: { en: 'You can message the seller. It comes back on sale if the hold ends.', ar: 'يمكنك مراسلة البائع. يعود للبيع إذا انتهى الحجز.' },
  itemSold: { en: 'This item is sold', ar: 'تم بيع هذا الغرض' },
  itemRemoved: { en: 'This post was removed', ar: 'تم حذف هذا الإعلان' },
  saved: { en: 'Saved', ar: 'تم الحفظ' },
  unsaved: { en: 'Removed from saved', ar: 'أزيل من المحفوظات' },
  reportTitle: { en: 'Report this post', ar: 'الإبلاغ عن الإعلان' },
  reportSub: { en: 'Tell us what is wrong. We check every report.', ar: 'أخبرنا بالمشكلة. نراجع كل بلاغ.' },
  rScam: { en: 'Looks like a scam', ar: 'يبدو احتيالًا' },
  rWrong: { en: 'Wrong price or photos', ar: 'سعر أو صور غير صحيحة' },
  rBanned: { en: 'Illegal item', ar: 'سلعة ممنوعة' },
  rBlocked: { en: 'Reported after blocking', ar: 'بلاغ بعد الحظر' },
  rOther: { en: 'Something else', ar: 'سبب آخر' },
  reportSent: { en: 'Thanks. We will check this post.', ar: 'شكرًا. سنراجع هذا الإعلان.' },
  cancel: { en: 'Cancel', ar: 'إلغاء' },
  // pay
  howPay: { en: 'How will you pay?', ar: 'كيف ستدفع؟' },
  soldBy: { en: 'Sold by', ar: 'البائع:' },
  payment: { en: 'Payment', ar: 'الدفع' },
  payCashNote: { en: 'You pay when you meet the seller and have the item.', ar: 'تدفع عندما تقابل البائع وتستلم الغرض.' },
  cashOnly: { en: 'Items under SAR 50 are cash only.', ar: 'الأغراض الأقل من 50 ريال نقدًا فقط.' },
  appPayNote: { en: 'The money goes to the seller when you pay. Pay only when you have the item.', ar: 'يذهب المبلغ للبائع عند الدفع. ادفع فقط عندما يكون الغرض معك.' },
  haveTitle: { en: 'Do you have the item with you?', ar: 'هل استلمت الغرض؟' },
  haveSub: { en: 'Only pay when you are with the seller. Once you pay, the money goes to them.', ar: 'ادفع فقط وأنت مع البائع. بعد الدفع يذهب المبلغ إليه.' },
  step1: { en: 'Meet the seller in a public place.', ar: 'قابل البائع في مكان عام.' },
  step2: { en: 'Check the item and test it.', ar: 'افحص الغرض وجرّبه.' },
  step3: { en: 'Take the item, then pay.', ar: 'استلم الغرض ثم ادفع.' },
  yesPay: { en: 'Yes, pay {p} now', ar: 'نعم، ادفع {p} الآن' },
  notYet: { en: 'Not yet, hold it for me', ar: 'ليس بعد، احجزه لي' },
  // hold
  heldUntil: { en: 'Held until {t}', ar: 'محجوز حتى الساعة {t}' },
  today: { en: 'today', ar: 'اليوم' },
  nobodyElse: { en: 'Nobody else can buy it before then.', ar: 'لا يمكن لأحد غيرك شراؤه قبل ذلك.' },
  timeLeft: { en: 'Time left', ar: 'الوقت المتبقي' },
  whatNext: { en: 'What to do next', ar: 'الخطوات التالية' },
  next1: { en: 'Message the seller to agree on a time and place.', ar: 'راسل البائع للاتفاق على الوقت والمكان.' },
  next2: { en: 'Meet, and check the item.', ar: 'قابله وافحص الغرض.' },
  next3: { en: 'Take the item and pay the seller in cash.', ar: 'استلم الغرض وادفع للبائع نقدًا.' },
  changedMind: { en: 'I changed my mind', ar: 'غيّرت رأيي' },
  payNow: { en: 'Pay now', ar: 'ادفع الآن' },
  holdCancelled: { en: 'The hold was cancelled. The item is back on sale.', ar: 'أُلغي الحجز. عاد الغرض للبيع.' },
  holdEnded: { en: 'The hold ended. The item is back on sale.', ar: 'انتهى الحجز. عاد الغرض للبيع.' },
  endHoldNow: { en: 'End hold now', ar: 'إنهاء الحجز الآن' },
  demoOnly: { en: 'Demo only', ar: 'للتجربة فقط' },
  // receipt
  youBought: { en: 'You bought the {x}', ar: 'اشتريت {x}' },
  youBoughtSub: { en: 'You paid {p} in the app. The money went to {s}.', ar: 'دفعت {p} عبر التطبيق. ذهب المبلغ إلى {s}.' },
  done: { en: 'Done', ar: 'تم' },
  youPaid: { en: 'You paid', ar: 'دفعت' },
  // seller sold
  youSold: { en: 'You sold your {x}', ar: 'تم بيع {x}' },
  youSoldSub: { en: '{b} paid {p} in the app. You can hand over the item.', ar: 'دفع {b} مبلغ {p} عبر التطبيق. يمكنك تسليم الغرض.' },
  youReceive: { en: 'You receive', ar: 'ستستلم' },
  buyerPaid: { en: 'Buyer paid', ar: 'دفع المشتري' },
  appFee5: { en: 'App fee, {r}', ar: 'رسوم التطبيق {r}' },
  moneyNote: { en: 'The money goes to your bank account in a few working days. Your post is now marked as sold.', ar: 'يصل المبلغ إلى حسابك البنكي خلال أيام عمل قليلة. تم تعليم إعلانك كمباع.' },
  // post
  sellItem: { en: 'Sell an item', ar: 'بيع غرض' },
  editItem: { en: 'Edit post', ar: 'تعديل الإعلان' },
  addPhoto: { en: 'Add photo', ar: 'أضف صورة' },
  photosMax: { en: 'Up to 6 photos', ar: 'حتى 6 صور' },
  takePhoto: { en: 'Take a photo', ar: 'التقط صورة' },
  fromGallery: { en: 'Choose from gallery', ar: 'اختر من المعرض' },
  sampleArt: { en: 'Use a sample picture', ar: 'استخدم صورة نموذجية' },
  whatSelling: { en: 'What are you selling?', ar: 'ماذا تبيع؟' },
  titlePh: { en: 'For example: City bike', ar: 'مثال: دراجة هوائية' },
  priceSar: { en: 'Price in SAR', ar: 'السعر بالريال' },
  feeBox: { en: 'App fee when it sells', ar: 'رسوم التطبيق عند البيع' },
  feeApp: { en: 'Paid in the app, {r}', ar: 'الدفع عبر التطبيق {r}' },
  feeCash: { en: 'Paid in cash, {r}', ar: 'الدفع نقدًا {r}' },
  fromSar50: { en: 'From SAR 50', ar: 'من 50 ريال' },
  feeInfo: {
    en: "Posting costs nothing now. After you sell and get your cash, you pay us 3% of the sale price. If it doesn't sell, you pay nothing.",
    ar: 'لا تدفع شيئًا الآن. بعد أن تبيع وتستلم المبلغ نقدًا، تدفع لنا 3% من سعر البيع. إذا لم يُبع الغرض فلن تدفع شيئًا.',
  },

  description: { en: 'Description', ar: 'الوصف' },
  descPh: { en: 'Age, size, any marks, why you are selling', ar: 'العمر، المقاس، أي عيوب، وسبب البيع' },
  pickupArea: { en: 'Pickup area', ar: 'منطقة الاستلام' },
  leavingSwitch: { en: "I'm leaving soon", ar: 'سأغادر قريبًا' },
  leavingSwitchSub: { en: 'Shows a label so buyers act fast', ar: 'تظهر علامة ليسرع المشترون' },
  postItem: { en: 'Post item', ar: 'انشر الإعلان' },
  saveChanges: { en: 'Save changes', ar: 'احفظ التغييرات' },
  needTitle: { en: 'Add a title.', ar: 'أضف عنوانًا.' },
  needPrice: { en: 'Add a price.', ar: 'أضف السعر.' },
  needPhoto: { en: 'Add at least one photo.', ar: 'أضف صورة واحدة على الأقل.' },
  posted: { en: 'Your item is posted.', ar: 'تم نشر إعلانك.' },
  savedChanges: { en: 'Changes saved.', ar: 'تم حفظ التغييرات.' },
  permCamera: { en: 'Allow the camera in Settings to take photos.', ar: 'اسمح بالكاميرا من الإعدادات لالتقاط الصور.' },
  permPhotos: { en: 'Allow photos in Settings to add pictures.', ar: 'اسمح بالصور من الإعدادات لإضافة الصور.' },
  // your post / delete
  yourPost: { en: 'Your post', ar: 'إعلانك' },
  edit: { en: 'Edit', ar: 'تعديل' },
  delete: { en: 'Delete', ar: 'حذف' },
  heldBy: { en: 'On hold for {b}', ar: 'محجوز لـ {b}' },
  cancelHold: { en: 'Cancel the hold', ar: 'إلغاء الحجز' },
  views: { en: 'People who messaged', ar: 'من راسلوك' },
  noMessagesYet: { en: 'Nobody has messaged yet.', ar: 'لم يراسلك أحد بعد.' },
  didSell: { en: 'Did you sell it?', ar: 'هل بعته؟' },
  didSellSub: { en: 'Tell us before we remove your post.', ar: 'أخبرنا قبل أن نحذف إعلانك.' },
  yesSold: { en: 'Yes, I sold it', ar: 'نعم، بعته' },
  justRemove: { en: 'No, just remove it', ar: 'لا، احذفه فقط' },
  keepPost: { en: 'Keep my post', ar: 'إبقاء الإعلان' },
  removedPost: { en: 'Your post was removed.', ar: 'تم حذف إعلانك.' },
  deletePaidTitle: { en: 'Remove this post?', ar: 'حذف هذا الإعلان؟' },
  deletePaidSub: { en: 'It was paid in the app, so there is nothing more to do.', ar: 'تم الدفع عبر التطبيق، فلا شيء آخر مطلوب.' },
  remove: { en: 'Remove', ar: 'احذف' },
  whoBought: { en: 'Who bought it?', ar: 'من اشتراه؟' },
  whoBoughtSub: { en: 'These people messaged you about the {x}.', ar: 'هؤلاء راسلوك بخصوص {x}.' },
  hasHold: { en: 'Has this item on hold', ar: 'الغرض محجوز له' },
  messagedAgo: { en: 'Messaged {t}', ar: 'راسلك {t}' },
  someoneElse: { en: 'Someone else', ar: 'شخص آخر' },
  notInMessages: { en: 'Not in my messages', ar: 'ليس في محادثاتي' },
  cashSale: { en: 'Cash sale', ar: 'بيع نقدي' },
  howMuch: { en: 'How much did you sell it for?', ar: 'بكم بعته؟' },
  riyals: { en: 'Riyals', ar: 'ريال' },
  gotCash: { en: 'You got in cash', ar: 'استلمت نقدًا' },
  payFeeWith: { en: 'Pay the fee with', ar: 'ادفع الرسوم عبر' },
  payX: { en: 'Pay {p}', ar: 'ادفع {p}' },
  smallFee: { en: 'Fees under SAR 5 are added to your balance. You pay them later, all together.', ar: 'الرسوم الأقل من 5 ريال تُضاف إلى رصيدك. تدفعها لاحقًا مرة واحدة.' },
  addToBalance: { en: 'Add to my balance', ar: 'أضف إلى رصيدي' },
  feePaid: { en: 'Fee paid. Thank you. Your post is marked as sold.', ar: 'تم دفع الرسوم. شكرًا لك. تم تعليم إعلانك كمباع.' },
  feeAdded: { en: 'Fee added to your balance. Your post is marked as sold.', ar: 'أضيفت الرسوم إلى رصيدك. تم تعليم إعلانك كمباع.' },
  enterAmount: { en: 'Enter the amount.', ar: 'أدخل المبلغ.' },
  // seller tabs
  myPosts: { en: 'My posts', ar: 'إعلاناتي' },
  noPosts: { en: 'You have no posts yet. Tap + to sell something.', ar: 'لا توجد إعلانات بعد. اضغط + لبيع شيء.' },
  active: { en: 'On sale', ar: 'معروض' },
  mySales: { en: 'My sales', ar: 'مبيعاتي' },
  totalSold: { en: 'Total sold', ar: 'إجمالي المبيعات' },
  feesPaid: { en: 'Fees paid', ar: 'الرسوم المدفوعة' },
  youGot: { en: 'You got', ar: 'حصلت على' },
  balanceDue: { en: 'Balance to pay', ar: 'رصيد مستحق' },
  payBalance: { en: 'Pay balance', ar: 'ادفع الرصيد' },
  balanceNote: { en: 'Small cash fees under SAR 5 wait here until you pay them.', ar: 'الرسوم النقدية الصغيرة أقل من 5 ريال تنتظر هنا حتى تدفعها.' },
  noSales: { en: 'No sales yet.', ar: 'لا توجد مبيعات بعد.' },
  paidInApp: { en: 'Paid in the app', ar: 'دُفع عبر التطبيق' },
  paidCash: { en: 'Paid in cash', ar: 'دُفع نقدًا' },
  feeOnBalance: { en: 'Fee on balance', ar: 'الرسوم على الرصيد' },
  feeDue: { en: 'Fee due', ar: 'رسوم مستحقة' },
  feeDone: { en: 'Fee paid', ar: 'الرسوم مدفوعة' },
  balancePaid: { en: 'Balance paid. Thank you.', ar: 'تم دفع الرصيد. شكرًا لك.' },
  // chats
  chats: { en: 'Chats', ar: 'المحادثات' },
  noChats: { en: 'No chats yet. Message a seller from any item.', ar: 'لا توجد محادثات. راسل بائعًا من أي غرض.' },
  typeMessage: { en: 'Write a message', ar: 'اكتب رسالة' },
  send: { en: 'Send', ar: 'إرسال' },
  quick1: { en: 'Is it still available?', ar: 'هل ما زال متوفرًا؟' },
  quick2: { en: 'When can I see it?', ar: 'متى يمكنني رؤيته؟' },
  quick3: { en: 'Can you do a better price?', ar: 'هل يمكن تخفيض السعر؟' },
  you: { en: 'You', ar: 'أنت' },
  // orders
  myOrders: { en: 'My orders', ar: 'طلباتي' },
  holds: { en: 'On hold', ar: 'محجوزة' },
  purchases: { en: 'Purchases', ar: 'المشتريات' },
  storeOrders: { en: 'Store orders', ar: 'طلبات المتاجر' },
  bookings: { en: 'Bookings', ar: 'الحجوزات' },
  noneHere: { en: 'Nothing here yet.', ar: 'لا شيء هنا بعد.' },
  saved2: { en: 'Saved items', ar: 'المحفوظات' },
  // stores
  licence: { en: 'Licence checked', ar: 'تم التحقق من الترخيص' },
  openUntil: { en: 'Open until {t}.', ar: 'مفتوح حتى {t}.' },
  opensAt: { en: 'Opens at {t}.', ar: 'يفتح الساعة {t}.' },
  pickupOrDelivery: { en: 'Pickup or store delivery.', ar: 'استلام أو توصيل من المتجر.' },
  pickupOnly: { en: 'Pickup only.', ar: 'استلام فقط.' },
  inStore: { en: 'At the shop.', ar: 'في المحل.' },
  menu: { en: 'Menu', ar: 'القائمة' },
  services: { en: 'Services', ar: 'الخدمات' },
  reviewOrder: { en: 'Review order, {p}', ar: 'مراجعة الطلب، {p}' },
  minOrder: { en: 'Minimum order {p}. Add {d} more.', ar: 'الحد الأدنى للطلب {p}. أضف {d}.' },
  storeClosedNote: { en: 'This store is closed right now. You can still look.', ar: 'المتجر مغلق الآن. يمكنك التصفح.' },
  reviewPay: { en: 'Review and pay', ar: 'المراجعة والدفع' },
  howGet: { en: 'How will you get it?', ar: 'كيف ستستلم طلبك؟' },
  pickup: { en: 'Pickup', ar: 'استلام' },
  storeDelivery: { en: 'Store delivery', ar: 'توصيل المتجر' },
  payWith: { en: 'Pay with', ar: 'الدفع عبر' },
  free: { en: 'Free', ar: 'مجاني' },
  delivery: { en: 'Delivery', ar: 'التوصيل' },
  total: { en: 'Total', ar: 'الإجمالي' },
  storeGets: { en: 'The store gets your order once payment goes through. Prices include VAT where it applies.', ar: 'يصل طلبك إلى المتجر بعد إتمام الدفع. الأسعار تشمل ضريبة القيمة المضافة عند تطبيقها.' },
  service: { en: 'Service', ar: 'الخدمة' },
  day: { en: 'Day', ar: 'اليوم' },
  time: { en: 'Time', ar: 'الوقت' },
  bookPay: { en: 'Book and pay {p}', ar: 'احجز وادفع {p}' },
  pickTime: { en: 'Pick a time', ar: 'اختر الوقت' },
  slotTaken: { en: 'Booked', ar: 'محجوز' },
  noSlots: { en: 'No times left on this day.', ar: 'لا توجد أوقات متاحة في هذا اليوم.' },
  orderPlaced: { en: 'Order sent to {s}.', ar: 'تم إرسال الطلب إلى {s}.' },
  bookingPlaced: { en: 'Booked at {s}, {d} {t}.', ar: 'تم الحجز في {s}، {d} {t}.' },
  order: { en: 'Order', ar: 'الطلب' },
  booking: { en: 'Booking', ar: 'حجز' },
  orderSteps: { en: 'Order steps', ar: 'مراحل الطلب' },
  refunded: { en: 'Cancelled. Test payment refunded.', ar: 'ملغي. تمت إعادة المبلغ التجريبي.' },
  cancelOrder: { en: 'Cancel order', ar: 'إلغاء الطلب' },
  orderCancelled: { en: 'Order cancelled.', ar: 'تم إلغاء الطلب.' },
  // store dashboard
  listingFree: { en: 'Listing is free', ar: 'العرض مجاني' },
  receiveWeek: { en: 'You receive this week', ar: 'ستستلم هذا الأسبوع' },
  salesLbl: { en: 'Sales', ar: 'المبيعات' },
  newOrders: { en: 'New orders', ar: 'طلبات جديدة' },
  inProgress: { en: 'In progress', ar: 'قيد التنفيذ' },
  accept: { en: 'Accept', ar: 'قبول' },
  reject: { en: 'Reject', ar: 'رفض' },
  markReady: { en: 'Ready', ar: 'جاهز' },
  complete: { en: 'Complete', ar: 'إكمال' },
  noNewOrders: { en: 'No new orders right now.', ar: 'لا توجد طلبات جديدة الآن.' },
  addProduct: { en: 'Add a product or service', ar: 'أضف منتجًا أو خدمة' },
  editProduct: { en: 'Edit product or service', ar: 'تعديل المنتج أو الخدمة' },
  nameEn: { en: 'Name in English', ar: 'الاسم بالإنجليزية' },
  nameAr: { en: 'Name in Arabic', ar: 'الاسم بالعربية' },
  kindProduct: { en: 'Product', ar: 'منتج' },
  kindService: { en: 'Service', ar: 'خدمة' },
  photo: { en: 'Photo', ar: 'الصورة' },
  save: { en: 'Save', ar: 'حفظ' },
  hideItem: { en: 'Hide from menu', ar: 'إخفاء من القائمة' },
  storeOpenSwitch: { en: 'Open for orders', ar: 'مفتوح للطلبات' },
  managing: { en: 'Your stores', ar: 'متاجرك' },
  pendingApproval: { en: 'Waiting for approval', ar: 'بانتظار الموافقة' },
  storeRejected: { en: 'Not approved', ar: 'غير مقبول' },
  allOrders: { en: 'All orders', ar: 'كل الطلبات' },
  completedOrders: { en: 'Completed', ar: 'المكتملة' },
  newOrderAlert: { en: 'New order at {s}: {x}', ar: 'طلب جديد في {s}: {x}' },
  newBookingAlert: { en: 'New booking at {s}: {x}', ar: 'حجز جديد في {s}: {x}' },
  orderUpdate: { en: '{s}: your order is {x}.', ar: '{s}: طلبك {x}.' },
  hidden: { en: 'Hidden', ar: 'مخفي' },
  minutes: { en: '{n} min', ar: '{n} دقيقة' },
  // profile
  profile: { en: 'Profile', ar: 'الملف الشخصي' },
  language: { en: 'Language', ar: 'اللغة' },
  myArea: { en: 'My area', ar: 'منطقتي' },
  useAs: { en: 'Use the app as', ar: 'استخدم التطبيق كـ' },
  demoMode: { en: 'Demo mode', ar: 'الوضع التجريبي' },
  demoModeSub: { en: "Sample data for testing.", ar: "بيانات نموذجية للتجربة." },
  demoSwitchHint: { en: 'In demo mode each role is its own sample account, and they all share the same data on this phone.', ar: 'في الوضع التجريبي لكل دور حساب نموذجي، وكلها تشارك البيانات نفسها على هذا الجوال.' },
  resetDemo: { en: 'Reset demo data', ar: 'إعادة ضبط البيانات التجريبية' },
  resetDone: { en: 'Demo data reset.', ar: 'تمت إعادة ضبط البيانات.' },
  signOut: { en: 'Sign out', ar: 'تسجيل الخروج' },
  switchedTo: { en: 'You are now using the app as {r}.', ar: 'تستخدم التطبيق الآن كـ {r}.' },
  sound: { en: 'Alert sound', ar: 'صوت التنبيهات' },
  version: { en: 'Version {v}', ar: 'الإصدار {v}' },
  // admin
  allSales: { en: 'All sales', ar: 'كل المبيعات' },
  feesEarned: { en: 'Fees earned', ar: 'الرسوم المحصلة' },
  feeAppLbl: { en: 'App fee, {r}', ar: 'رسوم التطبيق {r}' },
  itemsApp: { en: 'Items paid in the app', ar: 'أغراض دُفعت عبر التطبيق' },
  itemsCash: { en: 'Items paid in cash', ar: 'أغراض دُفعت نقدًا' },
  storeOrdersLbl: { en: 'Store orders and bookings', ar: 'طلبات وحجوزات المتاجر' },
  totalFees: { en: 'Total fees', ar: 'إجمالي الرسوم' },
  feesWaiting: { en: 'Fees waiting in balances', ar: 'رسوم في الأرصدة' },
  feeSettings: { en: 'Fees and hold time', ar: 'الرسوم ومدة الحجز' },
  appPayFee: { en: 'Item paid in the app', ar: 'غرض مدفوع عبر التطبيق' },
  cashFee: { en: 'Item paid in cash', ar: 'غرض مدفوع نقدًا' },
  storeFee: { en: 'Store order or booking', ar: 'طلب أو حجز متجر' },
  holdTime: { en: 'Hold time', ar: 'مدة الحجز' },
  hours: { en: '{n} h', ar: '{n} س' },
  mins: { en: '{n} min', ar: '{n} د' },
  approve: { en: 'Approve', ar: 'موافقة' },
  approved: { en: 'Approved', ar: 'مقبول' },
  pending: { en: 'Waiting', ar: 'بانتظار المراجعة' },
  reports: { en: 'Reports', ar: 'البلاغات' },
  noReports: { en: 'No open reports.', ar: 'لا توجد بلاغات مفتوحة.' },
  removePost: { en: 'Remove post', ar: 'حذف الإعلان' },
  dismiss: { en: 'Dismiss', ar: 'تجاهل' },
  allPosts: { en: 'All posts', ar: 'كل الإعلانات' },
  postRemovedAdmin: { en: 'Post removed.', ar: 'تم حذف الإعلان.' },
  reportedBy: { en: 'Reported by {b}', ar: 'أبلغ عنه {b}' },
  recentSales: { en: 'Recent sales', ar: 'آخر المبيعات' },
  // payment sheet
  test: { en: 'TEST', ar: 'تجريبي' },
  testSheetNote: { en: 'Demo payment. No real money moves.', ar: 'دفع تجريبي. لا تتحرك أموال حقيقية.' },
  success: { en: 'Success', ar: 'نجاح' },
  fail: { en: 'Fail', ar: 'فشل' },
  payTo: { en: 'Pay Village Marketplace', ar: 'ادفع لسوق القرية' },
  payFailed: { en: 'The test payment failed. Nothing was charged. Try again.', ar: 'فشل الدفع التجريبي. لم يُخصم شيء. حاول مرة أخرى.' },
  payDone: { en: 'Test payment done.', ar: 'تم الدفع التجريبي.' },
  back: { en: 'Back', ar: 'رجوع' },
  close: { en: 'Close', ar: 'إغلاق' },
  items: { en: 'items', ar: 'أغراض' },
  storeClosedCant: { en: 'This store is closed right now.', ar: 'هذا المتجر مغلق الآن.' },
  notifications: { en: 'Alerts', ar: 'التنبيهات' },
  noNotices: { en: 'No alerts yet.', ar: 'لا توجد تنبيهات بعد.' },
  // ---------- cash-only used items ----------
  buyCashTitle: { en: 'Buy in cash', ar: 'الشراء نقدًا' },
  buyCashNote: { en: 'Pay the seller in cash when you meet. Check the item first.', ar: 'ادفع للبائع نقدًا عند اللقاء. افحص الغرض أولًا.' },
  holdForMe: { en: 'Hold it for me', ar: 'احجزه لي' },
  holdForMeSub: { en: 'We hold it for you for {t}. Nobody else can buy it then.', ar: 'نحجزه لك لمدة {t}. لا يمكن لأحد غيرك شراؤه خلالها.' },
  feeLine: { en: 'App fee after it sells, {r}: {p}', ar: 'رسوم التطبيق بعد البيع {r}: {p}' },
  closePost: { en: 'Remove post', ar: 'إزالة المنشور' },
  didntSell: { en: "Didn't sell, remove post", ar: 'لم يُبع، أزل المنشور' },
  postRemoved: { en: 'Post removed', ar: 'تم حذف الإعلان' },
  undo: { en: 'Undo', ar: 'تراجع' },
  postBack: { en: 'Your post is back.', ar: 'عاد إعلانك.' },
  editPrice: { en: 'Edit price', ar: 'تعديل السعر' },
  soldFor: { en: 'Sold for {p}', ar: 'بيع بمبلغ {p}' },
  ourFee: { en: 'Our fee, {r}', ar: 'رسومنا {r}' },
  niceSale: { en: 'Nice sale!', ar: 'بيعة موفقة!' },
  niceSaleText: {
    en: 'You sold your {x} for {p}. Our {r} fee is {f}. Thank you for helping us keep Village Marketplace running.',
    ar: 'بعت {x} بمبلغ {p}. رسومنا {r} وهي {f}. شكرًا لك على دعم استمرار سوق القرية.',
  },
  payLater: { en: 'Pay later', ar: 'ادفع لاحقًا' },
  nothingToPay: { en: 'Nothing to pay now. We added {f} to your balance.', ar: 'لا شيء للدفع الآن. أضفنا {f} إلى رصيدك.' },
  balanceNow: { en: 'Your balance is {p}.', ar: 'رصيدك الآن {p}.' },
  balanceTitle: { en: 'Your balance', ar: 'رصيدك' },
  youOwe: { en: 'You owe', ar: 'عليك' },
  yourCredit: { en: 'Your credit', ar: 'رصيد لك' },
  allPaid: { en: 'All paid. Thank you.', ar: 'كل شيء مدفوع. شكرًا لك.' },
  feeHistory: { en: 'Fee history', ar: 'سجل الرسوم' },
  lFee: { en: 'Fee {r}, {x}', ar: 'رسوم {r}، {x}' },
  lChange: { en: 'Price changed, {x}', ar: 'تعديل السعر، {x}' },
  lPayment: { en: 'Payment, {m}', ar: 'دفعة، {m}' },
  payAtNote: { en: 'We ask you to pay when your balance reaches {p}.', ar: 'نطلب منك الدفع عندما يصل رصيدك إلى {p}.' },
  unpaidDays: { en: 'Unpaid for {d} days.', ar: 'غير مدفوع منذ {d} يوم.' },
  blockedTitle: { en: 'Please pay your balance to post again', ar: 'يرجى دفع رصيدك لتتمكن من النشر مجددًا' },
  blockedText: {
    en: 'Your balance of {p} has been unpaid for {d} days. Your old posts and chats keep working.',
    ar: 'رصيدك {p} غير مدفوع منذ {d} يومًا. إعلاناتك القديمة ومحادثاتك تعمل كالمعتاد.',
  },
  balancePaidThanks: { en: 'Thank you. Your balance is paid.', ar: 'شكرًا لك. تم دفع رصيدك.' },
  payWithTitle: { en: 'Pay with', ar: 'الدفع عبر' },
  editUntil: { en: 'You can edit the price for {n} more days.', ar: 'يمكنك تعديل السعر لمدة {n} أيام أخرى.' },
  priceUpdated: { en: 'Price updated. The fee is now {f}.', ar: 'تم تحديث السعر. الرسوم الآن {f}.' },
  bsPending: { en: 'Waiting for the buyer to confirm', ar: 'بانتظار تأكيد المشتري' },
  bsConfirmed: { en: 'Buyer confirmed', ar: 'أكد المشتري' },
  bsClaimed: { en: 'Buyer says {p}', ar: 'المشتري يقول {p}' },
  bsKept: { en: 'You kept your price; sent for review', ar: 'أبقيت سعرك، أُرسل للمراجعة' },
  bsDenied: { en: "Buyer says they didn't buy it", ar: 'المشتري يقول إنه لم يشترِ' },
  bsAuto: { en: 'No answer; your price is kept', ar: 'لا رد، اعتُمد سعرك' },
  bsNone: { en: 'Sold to someone else', ar: 'بيع لشخص آخر' },
  confirmTitle: { en: 'Did you buy this for {p}?', ar: 'هل اشتريت هذا بمبلغ {p}؟' },
  confirmSub: { en: '{s} says you bought it. This helps keep prices honest.', ar: 'يقول {s} إنك اشتريته. هذا يساعد على صدق الأسعار.' },
  yes: { en: 'Yes', ar: 'نعم' },
  didntBuy: { en: "I didn't buy this", ar: 'لم أشترِ هذا' },
  whatPaid: { en: 'What did you pay?', ar: 'كم دفعت؟' },
  sendToSeller: { en: 'Send to the seller', ar: 'أرسل إلى البائع' },
  thanksConfirm: { en: 'Thanks for confirming.', ar: 'شكرًا على التأكيد.' },
  claimSent: { en: 'Sent to the seller.', ar: 'أُرسل إلى البائع.' },
  denySent: { en: 'Thanks. We will look into it.', ar: 'شكرًا. سنراجع الأمر.' },
  answered: { en: 'You already answered.', ar: 'لقد أجبت بالفعل.' },
  pleaseConfirm: { en: 'Please confirm the price', ar: 'يرجى تأكيد السعر' },
  reviewTitle: { en: 'The buyer says {p}. Is that right?', ar: 'يقول المشتري {p}. هل هذا صحيح؟' },
  yourPrice: { en: 'Your price: {p}', ar: 'سعرك: {p}' },
  yesUpdate: { en: 'Yes, update it', ar: 'نعم، حدّثه' },
  keepMine: { en: 'Keep my price', ar: 'أبقِ سعري' },
  keptSent: { en: 'Your price is kept. Village Marketplace will review it.', ar: 'أُبقي سعرك. ستراجعه سوق القرية.' },
  itemFeesLbl: { en: 'Used items, fee {r}', ar: 'أغراض مستعملة، رسوم {r}' },
  paidBySellers: { en: 'Paid by sellers', ar: 'دفعه البائعون' },
  stillOwed: { en: 'Still owed', ar: 'مستحق' },
  creditsLbl: { en: 'Credits', ar: 'أرصدة دائنة' },
  blockedSellers: { en: "Sellers who can't post", ar: 'بائعون موقوف نشرهم' },
  salesToCheck: { en: 'Sales to check', ar: 'مبيعات للمراجعة' },
  noSalesToCheck: { en: 'Nothing to check.', ar: 'لا شيء للمراجعة.' },
  priceHistory: { en: 'Price history', ar: 'سجل الأسعار' },
  byBuyer: { en: 'buyer', ar: 'المشتري' },
  bySeller: { en: 'seller', ar: 'البائع' },
  feeSetting: { en: 'Fee after a used item sells', ar: 'الرسوم بعد بيع غرض مستعمل' },
  payAtSetting: { en: 'Ask to pay from', ar: 'طلب الدفع من' },
  blockSetting: { en: 'Stop new posts after unpaid', ar: 'إيقاف النشر بعد عدم الدفع' },
  daysN: { en: '{n} days', ar: '{n} يوم' },
  demoAge: { en: 'Pretend the balance is 15 days unpaid', ar: 'اعتبر الرصيد غير مدفوع منذ 15 يومًا' },
  demoAgeNone: { en: 'The balance is below the payment limit.', ar: 'الرصيد أقل من حد الدفع.' },
  seeBalance: { en: 'Balance and fees', ar: 'الرصيد والرسوم' },
} satisfies Record<string, L10n>;

const ALL = { ...S, ...S2, ...S3, ...S4, ...S5, ...S6, ...S7, ...S8, ...S9, ...S10, ...S11, ...S12, ...S13, ...S14 };
export type SKey = keyof typeof ALL;

export function t(key: SKey, lang: Lang, vars?: Record<string, string | number>) {
  let s = (ALL as Record<string, L10n>)[key][lang];
  // Every name, text, number or time filled in is kept apart with Unicode direction isolates, so an Arabic name inside
  // an English line (or English inside Arabic) keeps the right order ("Reported by ‎ياسر‎", never "ياسر by Reported").
  if (vars) for (const k of Object.keys(vars)) { const v = String(vars[k]); s = s.split(`{${k}}`).join(v.startsWith('⁨') ? v : `⁨${v}⁩`); }
  // Safety net: never show an unfilled {...} part (scripts/check-strings.js finds them before release).
  if (s.includes('{')) s = s.replace(/\s*\{[a-zA-Z]\w*\}/g, '').replace(/\s+([,،.])/g, '$1');
  return s;
}
