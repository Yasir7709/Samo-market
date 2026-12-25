import { TERMS_VERSION } from '../terms';
import { clockNow } from '../core/clock';
import { dayKey } from '../i18n';
import { TEMPLATES } from './menu';
import { clearSaleFees } from './nofees';
import type {
  AreaId, Chat, Condition, DayHours, DB, Item, ItemCategory, L10n, LedgerEntry, Paper, Product, Refund, Review, Sale, Staff, Store, StoreOrder, User,
} from './types';

export const DB_VERSION = 5;
export const PATCH = 11;

/** Demo accounts shown in the account switcher. */
export const DEMO_ACCOUNTS: { id: string; label: L10n; mode: 'user' | 'store' | 'admin' }[] = [
  { id: 'u_user1', label: { en: 'User 1 (has sold items)', ar: 'المستخدم 1 (باع أغراضًا)' }, mode: 'user' },
  { id: 'u_user2', label: { en: 'User 2', ar: 'المستخدم 2' }, mode: 'user' },
  { id: 'u_user3', label: { en: 'User 3', ar: 'المستخدم 3' }, mode: 'user' },
  { id: 'u_bakery', label: { en: 'Bakery owner', ar: 'صاحب المخبز' }, mode: 'store' },
  { id: 'u_barber', label: { en: 'Barber owner (3 barbers)', ar: 'صاحب الحلاقة (3 حلاقين)' }, mode: 'store' },
  { id: 'u_new', label: { en: 'New user', ar: 'مستخدم جديد' }, mode: 'user' },
  { id: 'u_admin', label: { en: 'Admin', ar: 'المشرف' }, mode: 'admin' },
];
/** Old (v4) demo ids → new ids, used when moving saved data to the new structure. */
export const OLD_IDS: Record<string, string> = { u_seller: 'u_user1', u_buyer: 'u_user2', u_buyer2: 'u_user3', u_buyer3: 'u_user3', u_store: 'u_bakery' };

const MIN = 60 * 1000;
const H = 60 * MIN;
const D = 24 * H;
const hm = (h: number, m = 0) => h * 60 + m;

function users(now: number): User[] {
  const u = (id: string, name: string, phone: string, area: AreaId, extra: Partial<User> = {}): User => ({
    id, name, phone, area, blocked: [], createdAt: now - 90 * D, acceptedTermsAt: now - 90 * D, termsVersion: TERMS_VERSION, ...extra,
  });
  return [
    u('u_user1', 'User 1', '+966500000001', 'rsi', { demo: true, email: 'user1@example.com' }),
    u('u_user2', 'User 2', '+966500000002', 'rsi', { demo: true, email: 'user2@example.com' }),
    u('u_user3', 'User 3', '+966500000003', 'umluj', { demo: true, email: 'user3@example.com' }),
    u('u_bakery', 'Bakery owner', '+966 50 000 0004', 'rsi', { demo: true, storeId: 'st_bakery1' }),
    u('u_barber', 'Barber owner', '+966 50 000 0005', 'rsi', { demo: true, storeId: 'st_barber1' }),
    u('u_new', 'New user', '+966500000006', 'rsi', { demo: true, email: 'new@example.com' }),
    u('u_admin', 'Admin', '+966500000007', 'rsi', { demo: true, admin: true, email: 'admin@example.com' }),
    u('u_o_bakery2', 'Salem', '+966 55 222 3301', 'umluj', { storeId: 'st_bakery2' }),
    u('u_o_cafe1', 'Reem', '+966 55 222 3302', 'rsi', { storeId: 'st_cafe1' }),
    u('u_o_cafe2', 'Majed', '+966 55 222 3303', 'wajh', { storeId: 'st_cafe2' }),
    u('u_o_barber2', 'Fahad', '+966 55 222 3304', 'amaala', { storeId: 'st_barber2' }),
    u('u_noura', 'Noura', '+966551112201', 'rsi', { email: 'noura@example.com' }),
    u('u_faisal', 'Faisal', '+966551112202', 'wajh', { email: 'faisal@example.com' }),
    u('u_huda', 'Huda', '+966551112203', 'umluj', { email: 'huda@example.com' }),
    u('u_omar', 'Omar', '+966551112204', 'amaala', { email: 'omar@example.com' }),
  ];
}

type ItemSeed = [string, string, string | null, string | null, number, AreaId, Condition, ItemCategory, string | null, string | null, boolean, string, 'en' | 'ar'];
// id, seller, title en, title ar, price, area, condition, category, desc en, desc ar, leavingSoon, art, original language
const ITEMS: ItemSeed[] = [
  ['i_sofa', 'u_user1', 'Three-seat sofa', 'كنبة ثلاثة مقاعد', 450, 'rsi', 'good', 'furniture',
    'Used for one year and very clean. The cushion is included. You need two people to carry it.', 'مستعملة لمدة سنة ونظيفة جدًا، والوسادة معها. تحتاج إلى شخصين لحملها.', true, 'sofa', 'en'],
  ['i_bike', 'u_user1', 'City bike', 'دراجة هوائية', 320, 'rsi', 'good', 'sports',
    'Light city bike with new tyres. Good brakes, small scratch on the frame.', 'دراجة خفيفة للمدينة بإطارات جديدة. الفرامل ممتازة وفيها خدش بسيط.', false, 'bike', 'en'],
  ['i_laptop_ar', 'u_user3', null, 'لابتوب للبيع ماك ١٦ جيجا', 2400, 'rsi', 'good', 'electronics',
    null, 'لابتوب ماك نظيف، ذاكرة ١٦ جيجا، البطارية ممتازة، مع الشاحن.', false, 'laptop', 'ar'],
  ['i_phone', 'u_faisal', 'Phone, 256 GB', 'جوال 256 جيجابايت', 1100, 'rsi', 'new', 'electronics',
    'Battery health 92%. Box, cable and a clear case included.', 'صحة البطارية 92%. مع العلبة والكابل وغطاء شفاف.', false, 'phone', 'en'],
  ['i_fridge', 'u_noura', 'Small fridge', 'ثلاجة صغيرة', 250, 'rsi', 'good', 'appliances',
    'Quiet small fridge, good for a room or office. Works well.', 'ثلاجة صغيرة وهادئة، مناسبة لغرفة أو مكتب. تعمل جيدًا.', true, 'fridge', 'en'],
  ['i_chair', 'u_user1', 'Desk chair', 'كرسي مكتب', 180, 'umluj', 'good', 'furniture',
    'Comfortable desk chair. Height and back can be changed.', 'كرسي مكتب مريح. الارتفاع والظهر قابلان للتعديل.', false, 'deskChair', 'en'],
  ['i_controller', 'u_omar', 'Game controller', 'يد تحكم ألعاب', 120, 'umluj', 'new', 'electronics',
    'Wireless controller, used a few times. Charging cable included.', 'يد تحكم لاسلكية استُخدمت مرات قليلة. مع كابل الشحن.', false, 'controller', 'en'],
  ['i_tv', 'u_user1', '43-inch TV', 'تلفاز 43 بوصة', 900, 'wajh', 'good', 'electronics',
    'Smart TV with remote and wall mount. Clear picture.', 'تلفاز ذكي مع الريموت وحامل الجدار. صورة واضحة.', false, 'tv', 'en'],
  ['i_table', 'u_huda', 'Dining table with 4 chairs', 'طاولة طعام مع 4 كراسي', 600, 'umluj', 'good', 'furniture',
    'Solid wood table and four chairs. A few small marks on the top.', 'طاولة خشب متين مع أربعة كراسي. علامات بسيطة على السطح.', false, 'table', 'ar'],
  ['i_lamp', 'u_user1', 'Floor lamp', 'مصباح أرضي', 60, 'amaala', 'new', 'home',
    'Warm light floor lamp. Bulb included.', 'مصباح أرضي بإضاءة دافئة. مع اللمبة.', false, 'lamp', 'en'],
  ['i_guitar', 'u_omar', 'Acoustic guitar', 'جيتار أكوستيك', 380, 'wajh', 'good', 'other',
    'Full size guitar with soft bag. New strings.', 'جيتار بالحجم الكامل مع حقيبة. أوتار جديدة.', false, 'guitar', 'en'],
  ['i_stroller', 'u_noura', 'Baby stroller', 'عربة أطفال', 280, 'umluj', 'good', 'kids',
    'Folds flat, with rain cover. Clean and safe.', 'تُطوى بسهولة، مع غطاء للمطر. نظيفة وآمنة.', false, 'stroller', 'ar'],
  ['i_washer', 'u_faisal', 'Washing machine, 7 kg', 'غسالة ملابس 7 كيلو', 700, 'wajh', 'fair', 'appliances',
    'Front loading washer. Works well, some marks on the side.', 'غسالة تحميل أمامي. تعمل جيدًا مع علامات على الجانب.', true, 'washer', 'en'],
  ['i_microwave', 'u_user1', 'Microwave', 'مايكروويف', 100, 'amaala', 'good', 'appliances',
    '25 litre microwave with grill.', 'مايكروويف 25 لتر مع شواية.', false, 'microwave', 'en'],
  ['i_bookshelf', 'u_huda', 'Bookshelf', 'رف كتب', 140, 'amaala', 'good', 'furniture',
    'Five shelves, easy to take apart.', 'خمسة أرفف، سهل الفك والتركيب.', false, 'bookshelf', 'ar'],
  ['i_camera', 'u_faisal', 'Camera with lens', 'كاميرا مع عدسة', 1500, 'rsi', 'new', 'electronics',
    'Mirrorless camera, 18-55 lens, two batteries and a bag.', 'كاميرا بدون مرآة مع عدسة 18-55 وبطاريتين وحقيبة.', false, 'camera', 'en'],
  ['i_headphones', 'u_noura', 'Wireless headphones', 'سماعات رأس لاسلكية', 95, 'umluj', 'new', 'electronics',
    'Noise cancelling, long battery. With case.', 'عازلة للضوضاء وبطارية طويلة. مع الحافظة.', false, 'headphones', 'en'],
  ['i_coffeemachine', 'u_huda', 'Coffee machine', 'آلة قهوة', 210, 'wajh', 'good', 'appliances',
    'Makes espresso and coffee with milk. Cleaned and ready.', 'تحضر الإسبريسو والقهوة بالحليب. نظيفة وجاهزة.', false, 'coffeeMachine', 'ar'],
  ['i_fan', 'u_user1', 'Table fan', 'مروحة طاولة', 45, 'wajh', 'good', 'home',
    'Three speeds, quiet.', 'ثلاث سرعات وهادئة.', false, 'fan', 'en'],
  ['i_wardrobe', 'u_faisal', 'Wardrobe, two doors', 'خزانة ملابس بابين', 520, 'amaala', 'fair', 'furniture',
    'Big wardrobe with hanging rail and shelves. You take it apart and carry it.', 'خزانة كبيرة مع علاقة وأرفف. الفك والنقل على المشتري.', false, 'wardrobe', 'en'],
];

const wk = (ranges: [number, number][], closedDays: number[] = [], special: Record<number, [number, number][]> = {}): Record<number, DayHours> => {
  const out: Record<number, DayHours> = {};
  for (let d = 0; d < 7; d++) {
    if (closedDays.includes(d)) out[d] = { closed: true, ranges: [] };
    else out[d] = { ranges: (special[d] ?? ranges).map(([from, to]) => ({ from, to })) };
  }
  return out;
};

let pn = 0;
function prod(id: string, en: string, ar: string, price: number, pic: string, kind: 'product' | 'service' = 'product', extra: Partial<Product> = {}): Product {
  return {
    id, name: { en, ar }, description: { en: '', ar: '' }, price, pics: [`art:${pic}`], kind, available: true, order: pn++, returnable: false, ...extra,
  };
}
const desc = (en: string, ar: string) => ({ en, ar });

function baseStore(s: Partial<Store> & Pick<Store, 'id' | 'ownerId' | 'type' | 'sells' | 'name' | 'about' | 'cover' | 'area' | 'week'>): Store {
  return {
    locationText: '', phone: '+966 12 000 0000', holidays: [], pickup: true, delivery: false, deliveryAreas: [], deliveryFee: 0, minOrder: 30,
    prepMinutes: 30, busyExtra: 0, licence: { type: 'cr', number: '7001234567', expiry: '2027-12-31' }, bank: { name: 'Sample Store', iban: 'SA0000000000000000000000', sample: true },
    status: 'approved', cancelHours: 2, sounds: true, ownerPin: '1234', products: [], staff: [], offers: [], ...s,
  } as Store;
}

function stores(now: number): Store[] {
  const sizes = demoGroups('coffee');
  const barberStaff: Staff[] = [
    { id: 'sf_ahmed', name: 'Ahmed', nameAr: 'أحمد', serviceIds: [], breaks: [{ from: hm(14), to: hm(14, 30) }], daysOff: [], holidays: [] },
    { id: 'sf_khalid', name: 'Khalid', nameAr: 'خالد', serviceIds: ['p_br_cut', 'p_br_beard', 'p_br_kids'], breaks: [], daysOff: [4], holidays: [] }, // off every Thursday
    { id: 'sf_saeed', name: 'Saeed', nameAr: 'سعيد', serviceIds: [], breaks: [{ from: hm(19), to: hm(19, 30) }], daysOff: [5], holidays: [] },
  ];
  return [
    baseStore({
      id: 'st_bakery1', ownerId: 'u_bakery', type: 'bakery', sells: 'products', name: { en: 'Bakery 1', ar: 'مخبز 1' },
      about: { en: 'Cakes and fresh bread baked every morning.', ar: 'كيك وخبز طازج يُخبز كل صباح.' }, cover: 'art:cake', area: 'rsi',
      locationText: 'Airport road, next to the fuel station', week: wk([[hm(6), hm(23)]]), delivery: true, deliveryAreas: ['rsi'], deliveryFee: 10, prepMinutes: 30,
      offers: [{ id: 'of_b1', title: { en: '10% off cakes this week', ar: 'خصم 10% على الكيك هذا الأسبوع' }, percent: 10, until: dayKey(now + 5 * D), active: false }],
      products: [
        prod('p_b1_cherry', 'Cherry cake', 'كيكة الكرز', 85, 'cake', 'product', { category: 'Cakes', description: desc('Vanilla sponge, fresh cream and cherries. Serves 8.', 'كيك فانيلا مع كريمة طازجة وكرز. تكفي 8 أشخاص.'), prepMinutes: 40, allergy: desc('Contains milk, eggs and gluten.', 'يحتوي على الحليب والبيض والجلوتين.') }),
        prod('p_b1_choc', 'Chocolate cake', 'كيكة الشوكولاتة', 110, 'cakeChoc', 'product', { category: 'Cakes', description: desc('Rich chocolate cake with ganache.', 'كيكة شوكولاتة غنية مع الغاناش.') }),
        prod('p_b1_bread', 'Fresh bread', 'خبز طازج', 12, 'bread', 'product', { category: 'Bread', description: desc('Baked this morning.', 'مخبوز صباح اليوم.') }),
        prod('p_b1_samoli', 'Samoli bread', 'خبز صامولي', 3, 'rolls', 'product', { category: 'Bread' }),
        prod('p_b1_croissant', 'Butter croissant', 'كرواسون بالزبدة', 8, 'croissant', 'product', { category: 'Pastry' }),
        prod('p_b1_coffee', 'Coffee', 'قهوة', 14, 'coffee', 'product', { category: 'Drinks', options: sizes }),
        ...DEMO_PRODUCTS(),
      ],
    }),
    baseStore({
      id: 'st_bakery2', ownerId: 'u_o_bakery2', type: 'bakery', sells: 'products', name: { en: 'Bakery 2', ar: 'مخبز 2' },
      about: { en: 'Arabic bread, manakish and family cakes.', ar: 'خبز عربي ومناقيش وكيك عائلي.' }, cover: 'art:bread', area: 'umluj',
      week: wk([[hm(5), hm(23)]]), delivery: true, deliveryAreas: ['umluj'], deliveryFee: 8,
      products: [
        prod('p_b2_arabic', 'Arabic bread, 5 pieces', 'خبز عربي 5 حبات', 5, 'rolls'),
        prod('p_b2_loaf', 'Whole wheat loaf', 'خبز بر', 10, 'bread'),
        prod('p_b2_zaatar', 'Zaatar manakish', 'مناقيش زعتر', 7, 'manakish'),
        prod('p_b2_date', 'Date cake', 'كيكة التمر', 60, 'dateCake'),
        prod('p_b2_birthday', 'Birthday cake', 'كيكة عيد الميلاد', 120, 'cakeChoc'),
        prod('p_b2_cookies', 'Cookies, box of 6', 'كوكيز، علبة 6 حبات', 24, 'cookies'),
      ],
    }),
    baseStore({
      id: 'st_barber1', ownerId: 'u_barber', type: 'barber', sells: 'bookings', name: { en: 'Barber 1', ar: 'حلاق 1' },
      about: { en: 'Clean cuts and beard care. Book your barber and time.', ar: 'قصات نظيفة والعناية باللحية. احجز حلاقك ووقتك.' }, cover: 'art:barberChair', area: 'rsi',
      locationText: 'Main street, near the mosque', week: wk([[hm(10), hm(13)], [hm(16), hm(23)]], [], { 5: [[hm(16), hm(23)]] }), cancelHours: 2,
      staff: barberStaff,
      products: [
        prod('p_br_cut', 'Haircut', 'قص شعر', 30, 'scissors', 'service', { minutes: 30, description: desc('Wash, cut and style.', 'غسل وقص وتصفيف.') }),
        prod('p_br_cutbeard', 'Haircut and beard', 'شعر ولحية', 45, 'razor', 'service', { minutes: 60 }),
        prod('p_br_beard', 'Beard trim', 'تهذيب اللحية', 25, 'razor', 'service', { minutes: 30 }),
        prod('p_br_kids', 'Kids haircut', 'قص شعر أطفال', 25, 'comb', 'service', { minutes: 30 }),
      ],
    }),
    baseStore({
      id: 'st_cafe1', ownerId: 'u_o_cafe1', type: 'cafe', sells: 'products', name: { en: 'Café 1', ar: 'مقهى 1' },
      about: { en: 'Specialty coffee by the airport road.', ar: 'قهوة مختصة على طريق المطار.' }, cover: 'art:coffee', area: 'rsi',
      week: wk([[hm(7), hm(24)]]), delivery: true, deliveryAreas: ['rsi'], deliveryFee: 7, minOrder: 20,
      products: [
        prod('p_c1_day', 'Coffee of the day', 'قهوة اليوم', 10, 'coffee'),
        prod('p_c1_latte', 'Latte', 'لاتيه', 18, 'latte', 'product', { options: demoGroups('coffee', 18) }),
        prod('p_c1_capp', 'Cappuccino', 'كابتشينو', 16, 'espresso'),
        prod('p_c1_iced', 'Iced latte', 'لاتيه مثلج', 20, 'icedDrink'),
        prod('p_c1_saudi', 'Saudi coffee pot', 'دلة قهوة سعودية', 22, 'dallah'),
        prod('p_c1_croissant', 'Croissant', 'كرواسون', 9, 'croissant'),
      ],
    }),
    baseStore({
      id: 'st_cafe2', ownerId: 'u_o_cafe2', type: 'cafe', sells: 'products', name: { en: 'Café 2', ar: 'مقهى 2' },
      about: { en: 'Small café with desserts and cold drinks.', ar: 'مقهى صغير مع حلويات ومشروبات باردة.' }, cover: 'art:icedDrink', area: 'wajh',
      week: wk([[hm(8), hm(23)]]), licence: { type: 'cr', number: '7009876543', expiry: dayKey(now + 20 * D) },
      products: [
        prod('p_c2_espresso', 'Espresso', 'إسبريسو', 12, 'espresso'),
        prod('p_c2_flat', 'Flat white', 'فلات وايت', 17, 'latte'),
        prod('p_c2_spanish', 'Spanish latte', 'سبانش لاتيه', 22, 'icedDrink'),
        prod('p_c2_tea', 'Red tea', 'شاي أحمر', 10, 'tea'),
        prod('p_c2_brownie', 'Brownie', 'براونيز', 15, 'brownie'),
      ],
    }),
    baseStore({
      id: 'st_barber2', ownerId: 'u_o_barber2', type: 'barber', sells: 'bookings', name: { en: 'Barber 2', ar: 'حلاق 2' },
      about: { en: 'New barber shop waiting for approval.', ar: 'صالون حلاقة جديد بانتظار الموافقة.' }, cover: 'art:barberChair', area: 'amaala',
      week: wk([[hm(12), hm(23)]]), status: 'pending', submittedAt: now - 5 * H, licence: { type: 'freelance', number: 'FL-55821', expiry: dayKey(now + 200 * D) },
      staff: [{ id: 'sf_b2_1', name: 'Yousef', nameAr: 'يوسف', serviceIds: [], breaks: [], daysOff: [], holidays: [] }],
      products: [
        prod('p_br2_cut', 'Haircut', 'قص شعر', 35, 'scissors', 'service', { minutes: 30 }),
        prod('p_br2_shave', 'Shave', 'حلاقة ذقن', 25, 'razor', 'service', { minutes: 30 }),
      ],
    }),
  ];
}

/** Template groups with fixed ids (so demo data is the same every time). */
function demoGroups(t: string, base?: number) {
  const gs = TEMPLATES.find((x) => x.id === t)!.groups();
  return gs.map((gr, i) => ({ ...gr, id: `g_${t}_${i}`, choices: gr.choices.map((ch, j) => ({ ...ch, id: `c_${t}_${i}_${j}`, price: base !== undefined && gr.kind === 'size' ? base + (j - 1) * 2 : ch.price })) }));
}
/** New demo products: fries (3 sizes + extras), a cake with a text note. Also added to saved data once. */
export function DEMO_PRODUCTS(): Product[] {
  return [
    prod('p_b1_fries', 'Fries', 'بطاطس مقلية', 8, 'croissant', 'product', { category: 'Snacks', description: desc('Crispy fries, made fresh.', 'بطاطس مقرمشة تُحضّر طازجة.'), prepMinutes: 10, calories: 320, options: demoGroups('fries') }),
    prod('p_b1_bday', 'Birthday cake with your text', 'كيكة عيد ميلاد مع عبارتك', 85, 'cakeChoc', 'product', { category: 'Cakes', description: desc('Write the text for the top of the cake in the note.', 'اكتب العبارة التي تريدها على الكيكة في الملاحظة.'), prepMinutes: 120, noReturn: 'custom', allergy: desc('Contains milk, eggs and gluten.', 'يحتوي على الحليب والبيض والجلوتين.'), ingredients: desc('Flour, eggs, butter, sugar, cocoa, cream.', 'دقيق، بيض، زبدة، سكر، كاكاو، كريمة.'), options: demoGroups('cake') }),
  ];
}
/** Today's (or tomorrow's) booked times for Barber 1, so the booking page shows greyed-out times. */
export function demoBookedTimes(now: number): { day: string; time: string; staffId: string }[] {
  const d = new Date(now);
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const open = [[hm(10), hm(13)], [hm(16), hm(23)]];
  const picks: number[] = [];
  for (let m = Math.ceil((nowMin + 60) / 30) * 30; m + 30 <= hm(23) && picks.length < 4; m += 30) if (open.some(([a, b]) => m >= a && m + 30 <= b)) picks.push(m);
  const today = picks.length >= 2 && d.getDay() !== 5 ? dayKey(now) : null;
  const list = today ? picks : [hm(10), hm(11), hm(16, 30), hm(17)];
  const day = today ?? dayKey(now + D);
  const who = ['sf_ahmed', 'sf_ahmed', 'sf_saeed', 'sf_ahmed'];
  return list.map((m, i) => ({ day, time: hhmm(m), staffId: who[i] }));
}

function hhmm(min: number) {
  return `${Math.floor(min / 60).toString().padStart(2, '0')}:${(min % 60).toString().padStart(2, '0')}`;
}

export function makeSeed(now = clockNow()): DB {
  pn = 0;
  const settings = {
    sellFee: 3, payAt: 10, blockDays: 14, editDays: 7, confirmDays: 3, storeFee: 10, holdMinutes: 120, minOrder: 30,
    answerMinutes: 10, refundChoiceDays: 3, returnDays: 7, cardCostPct: 1.5, bookDaysAhead: 10,
    categories: [
      { en: 'Furniture', ar: 'أثاث' }, { en: 'Electronics', ar: 'إلكترونيات' }, { en: 'Appliances', ar: 'أجهزة منزلية' },
      { en: 'Home', ar: 'المنزل' }, { en: 'Sports', ar: 'رياضة' }, { en: 'Kids', ar: 'أطفال' }, { en: 'Other', ar: 'أخرى' },
    ],
  };
  const items: Item[] = ITEMS.map(([id, sellerId, en, ar, price, area, condition, category, dEn, dAr, leavingSoon, art, orig], i) => ({
    id, sellerId, price, area, condition, category, leavingSoon,
    title: { orig, ...(en ? { en } : {}), ...(ar ? { ar } : {}) },
    description: { orig, ...(dEn ? { en: dEn } : {}), ...(dAr ? { ar: dAr } : {}) },
    leaveBy: leavingSoon ? now + (10 + i) * D : undefined,
    photos: art === 'sofa' ? ['art:sofa', 'art:sofa', 'art:sofa'] : [`art:${art}`],
    status: 'active', createdAt: now - (i * 7 + 3) * H, savedBy: [],
  }));
  const byId = (id: string) => items.find((x) => x.id === id)!;
  byId('i_bike').status = 'hold';
  byId('i_bike').hold = { buyerId: 'u_user3', until: now + 95 * MIN, startedAt: now - 25 * MIN };

  const sales: Sale[] = [];
  const ledger: LedgerEntry[] = [];
  const sold = (id: string, itemId: string, sellerId: string, buyerId: string | null, price: number, agoMs: number, buyerStatus: Sale['buyerStatus'], extra: Partial<Sale> = {}) => {
    const it = byId(itemId);
    it.status = 'sold';
    it.saleId = id;
    const fee = Math.round(price * settings.sellFee) / 100;
    sales.push({ id, itemId, sellerId, buyerId, price, feeRate: settings.sellFee, fee, at: now - agoMs, history: [], buyerStatus, ...extra });
    ledger.push({ id: 'l_' + id, userId: sellerId, at: now - agoMs, kind: 'fee', amount: fee, saleId: id });
  };
  sold('s_tv', 'i_tv', 'u_user1', 'u_user2', 900, 3 * D, 'confirmed');
  ledger.push({ id: 'l_pay_tv', userId: 'u_user1', at: now - 3 * D + H, kind: 'payment', amount: -27, payMethod: 'apple' });
  sold('s_mw', 'i_microwave', 'u_user1', 'u_user3', 100, 2 * D, 'confirmed'); // User 1 owes SAR 3
  sold('s_hp_old', 'i_headphones', 'u_noura', 'u_user2', 95, 6 * D, 'confirmed');
  sold('s_ctrl', 'i_controller', 'u_omar', 'u_user3', 120, 1 * D, 'kept', { buyerClaim: 100, flagged: true });
  sold('s_shelf', 'i_bookshelf', 'u_huda', 'u_user2', 140, 5 * H, 'pending');
  sold('s_wardrobe', 'i_wardrobe', 'u_faisal', 'u_user3', 520, 16 * D, 'auto');

  const chats: Chat[] = [
    { id: 'c_sofa_u2', itemId: 'i_sofa', buyerId: 'u_user2', sellerId: 'u_user1', readBy: {}, messages: [
      { id: 'm1', from: 'u_user2', text: 'Hello, is the sofa still available?', at: now - 3 * H },
      { id: 'm2', from: 'u_user1', text: 'Yes, it is. You can see it today after 5.', at: now - 170 * MIN },
      { id: 'm2b', from: 'u_user2', text: '', at: now - 160 * MIN, offer: { amount: 400, status: 'pending' } },
    ] },
    { id: 'c_sofa_u3', itemId: 'i_sofa', buyerId: 'u_user3', sellerId: 'u_user1', readBy: {}, messages: [
      { id: 'm3', from: 'u_user3', text: 'السلام عليكم، هل تقبل 400 ريال؟', at: now - 26 * H },
    ] },
    { id: 'c_bike_u3', itemId: 'i_bike', buyerId: 'u_user3', sellerId: 'u_user1', readBy: {}, messages: [
      { id: 'm4', from: 'u_user3', text: 'حجزت الدراجة، سأدفع نقدًا عندما نلتقي.', at: now - 25 * MIN },
      { id: 'm5', from: 'u_user1', text: 'Great, see you at the airport road café.', at: now - 20 * MIN },
    ] },
    { id: 'c_tv_u2', itemId: 'i_tv', buyerId: 'u_user2', sellerId: 'u_user1', readBy: { u_user2: now, u_user1: now }, messages: [
      { id: 'm6', from: 'u_user2', text: 'Paid you in cash. Thanks, the TV works great.', at: now - 3 * D },
    ] },
  ];

  const st = stores(now);
  const P = (storeId: string, pid: string) => st.find((s) => s.id === storeId)!.products.find((p) => p.id === pid)!;
  let n = 0;
  const base = (storeId: string, buyerId: string, kind: StoreOrder['kind'], lines: StoreOrder['lines'], status: StoreOrder['status'], agoMs: number, delivery: 'pickup' | 'delivery' = 'pickup'): StoreOrder => {
    const store = st.find((s) => s.id === storeId)!;
    const subtotal = lines.reduce((a, l) => a + l.qty * l.price, 0);
    const deliveryFee = delivery === 'delivery' ? store.deliveryFee : 0;
    const total = subtotal + deliveryFee;
    return {
      id: `o_seed_${++n}`, storeId, buyerId, kind, lines, delivery, deliveryFee, subtotal, discount: 0, total, feeRate: settings.storeFee,
      fee: Math.round(total * settings.storeFee) / 100, extraFee: 0, creditUsed: 0, charged: total, status, payMethod: 'apple',
      at: now - agoMs, updatedAt: now - agoMs + 50 * MIN,
    };
  };
  const order = (storeId: string, buyerId: string, ls: [string, number][], status: StoreOrder['status'], agoMs: number, delivery: 'pickup' | 'delivery' = 'pickup', readyAt?: string) => {
    const o = base(storeId, buyerId, 'order', ls.map(([pid, qty]) => ({ productId: pid, name: P(storeId, pid).name, qty, price: P(storeId, pid).price })), status, agoMs, delivery);
    const r = new Date(now - agoMs + 40 * MIN);
    o.readyAt = readyAt ?? hhmm(r.getHours() * 60 + (r.getMinutes() < 30 ? 30 : 0));
    o.readyDay = dayKey(now - agoMs);
    return o;
  };
  const booking = (buyerId: string, pid: string, dayMs: number, time: string, staffId: string, status: StoreOrder['status'], agoMs: number) => {
    const p = P('st_barber1', pid);
    const o = base('st_barber1', buyerId, 'booking', [{ productId: pid, name: p.name, qty: 1, price: p.price }], status, agoMs);
    o.booking = { day: dayKey(dayMs), time, minutes: p.minutes ?? 30, staffId };
    return o;
  };
  const tomorrow = now + D;
  const orders: StoreOrder[] = [
    order('st_bakery1', 'u_user2', [['p_b1_cherry', 1], ['p_b1_coffee', 2]], 'completed', 2 * D),
    order('st_bakery1', 'u_user3', [['p_b1_choc', 1], ['p_b1_croissant', 6]], 'completed', 3 * D, 'delivery'),
    order('st_bakery1', 'u_user1', [['p_b1_cherry', 2], ['p_b1_samoli', 10]], 'completed', 1 * D),
    order('st_cafe1', 'u_user2', [['p_c1_latte', 2]], 'completed', 5 * D),
    order('st_bakery2', 'u_user3', [['p_b2_date', 1], ['p_b2_zaatar', 4]], 'completed', 2 * D, 'delivery'),
    order('st_bakery1', 'u_user3', [['p_b1_croissant', 4], ['p_b1_coffee', 1]], 'accepted', 40 * MIN),
    order('st_bakery1', 'u_user1', [['p_b1_cherry', 1]], 'new', 12 * MIN, 'pickup', '18:00'),
    order('st_bakery1', 'u_user3', [['p_b1_bread', 3]], 'new', 8 * MIN, 'pickup', '18:30'),
    booking('u_user2', 'p_br_cutbeard', now - 4 * D, '18:00', 'sf_ahmed', 'completed', 5 * D),
    booking('u_user3', 'p_br_cut', tomorrow, '17:00', 'sf_ahmed', 'accepted', 2 * H),
    booking('u_user1', 'p_br_beard', tomorrow, '18:00', 'sf_saeed', 'new', 30 * MIN),
  ];
  // Some booked times (greyed out on the booking page) and a cake order with a text note.
  const names = ['u_noura', 'u_faisal', 'u_omar', 'u_user3'];
  demoBookedTimes(now).forEach((b, i) => {
    const o = booking(names[i], i % 2 ? 'p_br_beard' : 'p_br_cut', now, b.time, b.staffId, 'accepted', (i + 2) * H);
    o.booking!.day = b.day;
    orders.push(o);
  });
  const cakeOrder = order('st_bakery1', 'u_user2', [['p_b1_bday', 1]], 'new', 5 * MIN, 'pickup', '19:00');
  cakeOrder.lines[0] = { ...cakeOrder.lines[0], picks: { en: '6 people, Chocolate', ar: '6 أشخاص، شوكولاتة' }, note: 'Happy birthday Sara' };
  orders.push(cakeOrder);
  // Huda owed SAR 4.20 (bookshelf sale) and paid it inside a haircut booking: SAR 30 + SAR 4.20 = SAR 34.20.
  const hb = booking('u_huda', 'p_br_cut', now + 2 * D, '17:30', 'sf_saeed', 'accepted', 1 * H);
  hb.extraFee = 4.2;
  hb.extraFeeNote = { en: 'Unpaid fee: bookshelf sale', ar: 'رسوم غير مدفوعة: بيع رف كتب' };
  hb.extraSaleId = 's_shelf';
  hb.charged = 34.2;
  orders.push(hb);
  // A phone booking blocked by the barber (no app fee).
  const blk = base('st_barber1', 'u_barber', 'block', [{ productId: 'p_br_cut', name: P('st_barber1', 'p_br_cut').name, qty: 1, price: 30 }], 'accepted', 3 * H);
  blk.fee = 0;
  blk.booking = { day: dayKey(tomorrow), time: '20:00', minutes: 30, staffId: 'sf_khalid' };
  blk.block = { name: 'Abu Saleh', phone: '0555 111 222', note: 'Phone booking' };
  orders.push(blk);

  // User 2's cancelled booking: refund chosen as app balance → SAR 30 credit.
  const cancelled = booking('u_user2', 'p_br_cut', now - 2 * D, '19:00', 'sf_ahmed', 'cancelled', 3 * D);
  cancelled.fee = 0;
  cancelled.cancelledBy = 'buyer';
  cancelled.refundId = 'rf_seed_u2';
  orders.push(cancelled);
  // User 3's café order rejected 11 days ago; card refund still pending (Admin warning after 10 days).
  const rejected = order('st_cafe1', 'u_user3', [['p_c1_saudi', 1], ['p_c1_iced', 1]], 'cancelled', 11 * D);
  rejected.fee = 0;
  rejected.cancelledBy = 'store';
  rejected.rejectReason = 'Out of stock';
  rejected.refundId = 'rf_seed_u3';
  orders.push(rejected);
  const refunds: Refund[] = [
    { id: 'rf_seed_u2', orderId: cancelled.id, userId: 'u_user2', storeId: 'st_barber1', amount: 30, reason: 'buyer_cancelled', status: 'balance', choice: 'balance', choiceAt: now - 3 * D + H, createdAt: now - 3 * D, doneAt: now - 3 * D + H },
    { id: 'rf_seed_u3', orderId: rejected.id, userId: 'u_user3', storeId: 'st_cafe1', amount: 42, reason: 'rejected', status: 'card_pending', choice: 'card', choiceAt: now - 11 * D + 2 * H, createdAt: now - 11 * D },
  ];
  ledger.push({ id: 'l_pay_huda', userId: 'u_huda', at: now - 1 * H, kind: 'payment', amount: -4.2, orderId: hb.id, payMethod: 'apple', note: hb.extraFeeNote });
  ledger.push({ id: 'l_rf_u2', userId: 'u_user2', at: now - 3 * D + H, kind: 'refund', amount: -30, refundId: 'rf_seed_u2', orderId: cancelled.id });

  const reviews: Review[] = [
    { id: 'rv1', target: 'store', targetId: 'st_bakery1', byUserId: 'u_user2', ref: orders[0].id, stars: 5, text: { orig: 'en', en: 'Fresh cake and kind staff.' }, at: now - 2 * D + 3 * H },
    { id: 'rv2', target: 'store', targetId: 'st_bakery1', byUserId: 'u_user1', ref: orders[2].id, stars: 4, text: { orig: 'ar', ar: 'الخبز ممتاز لكن الانتظار طويل قليلًا.' }, at: now - 20 * H, reply: { text: 'Thank you! We added a second oven.', at: now - 10 * H } },
    { id: 'rv3', target: 'store', targetId: 'st_barber1', byUserId: 'u_user2', ref: orders[8].id, stars: 5, text: { orig: 'en', en: 'Ahmed is very good with beards.' }, at: now - 4 * D + 2 * H },
    { id: 'rv4', target: 'user', targetId: 'u_user1', byUserId: 'u_user2', ref: 's_tv', stars: 5, text: { orig: 'en', en: 'Honest seller, the TV is as described.' }, at: now - 3 * D + 2 * H },
  ];
  seedPayments(orders, ledger, now, settings.answerMinutes);
  demoPapers(st, now);
  // A licensed, Admin-approved discount: Cherry cake SAR 85 − 20% = SAR 68 (the store pays for it; the app's 10% is on 68).
  const b1 = st.find((x) => x.id === 'st_bakery1')!;
  const cherry = b1.products.find((x) => x.id === 'p_b1_cherry')!;
  const dStart = dayKey(now - D);
  const dEnd = dayKey(now + 9 * D);
  b1.discounts = [{ id: 'dc_demo', kind: 'pct', value: 20, productIds: [cherry.id], start: dStart, end: dEnd, licence: { number: 'DL-2026-104582', photo: 'art:cake', from: dStart, to: dEnd }, status: 'approved', createdAt: now - D, decidedBy: 'u_admin', decidedAt: now - D + H }];
  cherry.sale = { id: 'dc_demo', kind: 'pct', value: 20, start: dStart, end: dEnd, base: cherry.price };

  const db0 = {
    version: DB_VERSION,
    patch: PATCH,
    users: users(now),
    items, chats, sales, stores: st, orders, refunds, reviews,
    reports: [{ id: 'r_seed1', kind: 'item', targetId: 'i_camera', by: 'u_user3', reason: 'rWrong', at: now - 5 * H, status: 'open' }],
    notices: [],
    ledger,
    dueSince: { u_faisal: now - 16 * D },
    reminded: { u_faisal: [3, 7] },
    translations: {},
    adminLog: [{ id: 'al1', at: now - 2 * D, adminId: 'u_admin', action: 'approve_store', detail: 'Café 1' }],
    announcements: [],
    settings,
  } as DB;
  clearSaleFees(db0); // marketplace first: no sale fees
  return db0;
}

/**
 * Payment states for sample (and older saved) orders: future bookings before free cancellation ends are HELD,
 * new food orders are HELD with an answer time, everything else was PAID (refunded ones REFUNDED).
 */
export function seedPayments(orders: StoreOrder[], ledger: LedgerEntry[], now: number, answerMinutes: number, legacy = false) {
  const cards = ['mada', 'visa', 'mada', 'foreign', 'mastercard'] as const;
  orders.forEach((o, i) => {
    if (o.kind !== 'block' && !o.cardType) o.cardType = cards[i % cards.length];
  });
  for (const o of orders) {
    if (o.kind === 'block' || o.pay) continue;
    if (o.kind === 'booking' && o.status === 'new') o.status = 'accepted';
    const ref = `PAY-DEMO-${o.id.slice(-6).toUpperCase()}`;
    const startAt = o.booking ? new Date(o.booking.day + 'T' + o.booking.time + ':00').getTime() : 0;
    const captureAt = o.booking ? startAt - 2 * H : undefined;
    if (o.refundId) o.pay = { state: 'refunded', ref, heldAt: o.at, captureAt, capturedAt: o.at };
    else if (!legacy && o.kind === 'order' && o.status === 'new') {
      o.pay = { state: 'held', ref, heldAt: o.at };
      o.answerBy = now + 6 * MIN;
      o.nudged = [];
      void answerMinutes;
    } else if (!legacy && o.kind === 'booking' && o.status === 'accepted' && captureAt! > now) {
      o.pay = { state: 'held', ref, heldAt: o.at, captureAt };
      ledger.forEach((l) => {
        if (l.orderId === o.id && (l.kind === 'payment' || l.kind === 'credit_used')) l.held = true;
      });
    } else o.pay = { state: 'paid', ref, heldAt: o.at, captureAt, capturedAt: Math.min(now, captureAt ?? o.at) };
  }
}

/**
 * Demo papers (fake numbers, sample pictures — do not upload real documents):
 * Bakery 1 and Barber 1 are complete and approved (Bakery 1's Balady licence expires in 25 days → reminder);
 * Barber 2 is waiting for Admin and is missing Yousef's health certificate, so it cannot be approved yet.
 */
export function demoPapers(stores: Store[], now: number) {
  const day = (n: number) => dayKey(now + n * D);
  const P = (kind: Paper['kind'], number: string | undefined, exp: string | undefined, file: string, who?: string, review?: 'ok'): Paper => ({ id: `pp_${kind}_${who ?? 'x'}`, kind, who, number, expiry: exp, file, review, viewedAt: review ? now - 3 * D : undefined, warned: [] });
  for (const st of stores) {
    if (st.papers) continue;
    if (st.id === 'st_bakery1') {
      st.bizKind = 'shop';
      st.mapPin = { lat: 25.6312, lng: 36.5514 };
      st.pinConfirmed = true;
      st.papers = [P('cr', '7001234567', day(500), 'art:bread', undefined, 'ok'), P('balady', 'BL-449120', day(25), 'art:cake', undefined, 'ok'), P('signPhoto', undefined, undefined, 'art:bread', undefined, 'ok'), P('health', 'HC-20391', day(200), 'art:croissant', 'owner', 'ok')];
    }
    if (st.id === 'st_barber1') {
      st.bizKind = 'shop';
      st.mapPin = { lat: 25.6271, lng: 36.5588 };
      st.pinConfirmed = true;
      st.papers = [P('cr', '7009988776', day(400), 'art:barberChair', undefined, 'ok'), P('balady', 'BL-552301', day(300), 'art:scissors', undefined, 'ok'), P('signPhoto', undefined, undefined, 'art:barberChair', undefined, 'ok'),
        ...st.staff.map((x) => P('health', 'HC-' + x.id.slice(3, 9).toUpperCase(), day(180), 'art:comb', x.id, 'ok'))];
    }
    if (st.id === 'st_barber2') {
      st.bizKind = 'shop';
      st.papers = [P('cr', '7005512345', day(600), 'art:barberChair'), P('balady', 'BL-771200', day(250), 'art:scissors'), P('signPhoto', undefined, undefined, 'art:barberChair')];
      st.mapPin = { lat: 25.0224, lng: 37.2688 };
      st.pinConfirmed = true;
    }
  }
}
