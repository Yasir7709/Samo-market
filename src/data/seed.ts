import type { AreaId, Chat, Condition, DB, Item, L10n, LedgerEntry, Product, Sale, Store, StoreOrder, User } from './types';
import { dayKey } from '../i18n';

export const DB_VERSION = 4;

export const DEMO_IDS = {
  buyer: 'u_buyer',
  seller: 'u_seller',
  store: 'u_store',
  admin: 'u_admin',
} as const;

const MIN = 60 * 1000;
const H = 60 * MIN;
const D = 24 * H;

const users: User[] = [
  { id: 'u_buyer', name: { en: 'Sample Buyer', ar: 'مشترٍ تجريبي' }, phone: '+966 50 000 0001', role: 'buyer', area: 'rsi', demo: true },
  { id: 'u_seller', name: { en: 'Sample Seller', ar: 'بائع تجريبي' }, phone: '+966 50 000 0002', role: 'seller', area: 'rsi', demo: true },
  { id: 'u_store', name: { en: 'Sample Store', ar: 'متجر تجريبي' }, phone: '+966 50 000 0003', role: 'store', area: 'rsi', demo: true },
  { id: 'u_admin', name: { en: 'Admin', ar: 'المشرف' }, phone: '+966 50 000 0004', role: 'admin', area: 'rsi', demo: true },
  { id: 'u_buyer2', name: { en: 'Buyer Two', ar: 'المشتري الثاني' }, phone: '+966 50 000 0005', role: 'buyer', area: 'rsi', demo: true },
  { id: 'u_buyer3', name: { en: 'Buyer Three', ar: 'المشتري الثالث' }, phone: '+966 50 000 0006', role: 'buyer', area: 'umluj', demo: true },
  { id: 'u_noura', name: { en: 'Noura', ar: 'نورة' }, phone: '+966 55 111 2201', role: 'seller', area: 'rsi' },
  { id: 'u_faisal', name: { en: 'Faisal', ar: 'فيصل' }, phone: '+966 55 111 2202', role: 'seller', area: 'wajh' },
  { id: 'u_huda', name: { en: 'Huda', ar: 'هدى' }, phone: '+966 55 111 2203', role: 'seller', area: 'umluj' },
  { id: 'u_omar', name: { en: 'Omar', ar: 'عمر' }, phone: '+966 55 111 2204', role: 'seller', area: 'amaala' },
];

type ItemSeed = [string, string, L10n, number, AreaId, Condition, L10n, boolean, string];
// id, seller, title, price, area, condition, description, leavingSoon, art
const ITEMS: ItemSeed[] = [
  ['i_sofa', 'u_seller', { en: 'Three-seat sofa', ar: 'كنبة ثلاثة مقاعد' }, 450, 'rsi', 'good',
    { en: 'Used for one year and very clean. The cushion is included. You need two people to carry it.', ar: 'مستعملة لمدة سنة ونظيفة جدًا، والوسادة معها. تحتاج إلى شخصين لحملها.' }, true, 'sofa'],
  ['i_bike', 'u_seller', { en: 'City bike', ar: 'دراجة هوائية' }, 320, 'rsi', 'good',
    { en: 'Light city bike with new tyres. Good brakes, small scratch on the frame.', ar: 'دراجة خفيفة للمدينة بإطارات جديدة. الفرامل ممتازة وفيها خدش بسيط.' }, false, 'bike'],
  ['i_phone', 'u_faisal', { en: 'Phone, 256 GB', ar: 'جوال 256 جيجابايت' }, 1100, 'rsi', 'new',
    { en: 'Battery health 92%. Box, cable and a clear case included.', ar: 'صحة البطارية 92%. مع العلبة والكابل وغطاء شفاف.' }, false, 'phone'],
  ['i_fridge', 'u_noura', { en: 'Small fridge', ar: 'ثلاجة صغيرة' }, 250, 'rsi', 'good',
    { en: 'Quiet small fridge, good for a room or office. Works well.', ar: 'ثلاجة صغيرة وهادئة، مناسبة لغرفة أو مكتب. تعمل جيدًا.' }, true, 'fridge'],
  ['i_chair', 'u_seller', { en: 'Desk chair', ar: 'كرسي مكتب' }, 180, 'umluj', 'good',
    { en: 'Comfortable desk chair. Height and back can be changed.', ar: 'كرسي مكتب مريح. الارتفاع والظهر قابلان للتعديل.' }, false, 'deskChair'],
  ['i_controller', 'u_omar', { en: 'Game controller', ar: 'يد تحكم ألعاب' }, 120, 'umluj', 'new',
    { en: 'Wireless controller, used a few times. Charging cable included.', ar: 'يد تحكم لاسلكية استُخدمت مرات قليلة. مع كابل الشحن.' }, false, 'controller'],
  ['i_tv', 'u_seller', { en: '43-inch TV', ar: 'تلفاز 43 بوصة' }, 900, 'wajh', 'good',
    { en: 'Smart TV with remote and wall mount. Clear picture.', ar: 'تلفاز ذكي مع الريموت وحامل الجدار. صورة واضحة.' }, false, 'tv'],
  ['i_table', 'u_huda', { en: 'Dining table with 4 chairs', ar: 'طاولة طعام مع 4 كراسي' }, 600, 'umluj', 'good',
    { en: 'Solid wood table and four chairs. A few small marks on the top.', ar: 'طاولة خشب متين مع أربعة كراسي. علامات بسيطة على السطح.' }, false, 'table'],
  ['i_lamp', 'u_seller', { en: 'Floor lamp', ar: 'مصباح أرضي' }, 60, 'amaala', 'new',
    { en: 'Warm light floor lamp. Bulb included.', ar: 'مصباح أرضي بإضاءة دافئة. مع اللمبة.' }, false, 'lamp'],
  ['i_guitar', 'u_omar', { en: 'Acoustic guitar', ar: 'جيتار أكوستيك' }, 380, 'wajh', 'good',
    { en: 'Full size guitar with soft bag. New strings.', ar: 'جيتار بالحجم الكامل مع حقيبة. أوتار جديدة.' }, false, 'guitar'],
  ['i_stroller', 'u_noura', { en: 'Baby stroller', ar: 'عربة أطفال' }, 280, 'umluj', 'good',
    { en: 'Folds flat, with rain cover. Clean and safe.', ar: 'تُطوى بسهولة، مع غطاء للمطر. نظيفة وآمنة.' }, false, 'stroller'],
  ['i_washer', 'u_faisal', { en: 'Washing machine, 7 kg', ar: 'غسالة ملابس 7 كيلو' }, 700, 'wajh', 'fair',
    { en: 'Front loading washer. Works well, some marks on the side.', ar: 'غسالة تحميل أمامي. تعمل جيدًا مع علامات على الجانب.' }, true, 'washer'],
  ['i_microwave', 'u_seller', { en: 'Microwave', ar: 'مايكروويف' }, 150, 'amaala', 'good',
    { en: '25 litre microwave with grill.', ar: 'مايكروويف 25 لتر مع شواية.' }, false, 'microwave'],
  ['i_bookshelf', 'u_huda', { en: 'Bookshelf', ar: 'رف كتب' }, 140, 'amaala', 'good',
    { en: 'Five shelves, easy to take apart.', ar: 'خمسة أرفف، سهل الفك والتركيب.' }, false, 'bookshelf'],
  ['i_camera', 'u_faisal', { en: 'Camera with lens', ar: 'كاميرا مع عدسة' }, 1500, 'rsi', 'new',
    { en: 'Mirrorless camera, 18-55 lens, two batteries and a bag.', ar: 'كاميرا بدون مرآة مع عدسة 18-55 وبطاريتين وحقيبة.' }, false, 'camera'],
  ['i_laptop', 'u_omar', { en: 'Laptop, 14-inch', ar: 'لابتوب 14 بوصة' }, 1350, 'amaala', 'good',
    { en: '16 GB memory, 512 GB storage. Charger included.', ar: 'ذاكرة 16 جيجا وتخزين 512 جيجا. مع الشاحن.' }, true, 'laptop'],
  ['i_headphones', 'u_noura', { en: 'Wireless headphones', ar: 'سماعات رأس لاسلكية' }, 95, 'umluj', 'new',
    { en: 'Noise cancelling, long battery. With case.', ar: 'عازلة للضوضاء وبطارية طويلة. مع الحافظة.' }, false, 'headphones'],
  ['i_coffeemachine', 'u_huda', { en: 'Coffee machine', ar: 'آلة قهوة' }, 210, 'wajh', 'good',
    { en: 'Makes espresso and coffee with milk. Cleaned and ready.', ar: 'تحضر الإسبريسو والقهوة بالحليب. نظيفة وجاهزة.' }, false, 'coffeeMachine'],
  ['i_fan', 'u_seller', { en: 'Table fan', ar: 'مروحة طاولة' }, 45, 'wajh', 'good',
    { en: 'Three speeds, quiet. Cash only.', ar: 'ثلاث سرعات وهادئة.' }, false, 'fan'],
  ['i_wardrobe', 'u_faisal', { en: 'Wardrobe, two doors', ar: 'خزانة ملابس بابين' }, 520, 'amaala', 'fair',
    { en: 'Big wardrobe with hanging rail and shelves. You take it apart and carry it.', ar: 'خزانة كبيرة مع علاقة وأرفف. الفك والنقل على المشتري.' }, false, 'wardrobe'],
];

function prod(id: string, en: string, ar: string, price: number, pic: string, kind: 'product' | 'service' = 'product', minutes?: number): Product {
  return { id, name: { en, ar }, price, pic: `art:${pic}`, kind, minutes };
}

function stores(): Store[] {
  return [
    {
      id: 'st_bakery1', ownerId: 'u_store', kind: 'bakery', name: { en: 'Bakery 1', ar: 'مخبز 1' },
      about: { en: 'Cakes and fresh bread baked every morning.', ar: 'كيك وخبز طازج يُخبز كل صباح.' },
      hours: { open: 6, close: 22 }, area: 'rsi', cover: 'art:cake', approval: 'approved', isOpen: true, delivery: true, deliveryFee: 10,
      products: [
        prod('p_b1_cherry', 'Cherry cake', 'كيكة الكرز', 85, 'cake'),
        prod('p_b1_choc', 'Chocolate cake', 'كيكة الشوكولاتة', 110, 'cakeChoc'),
        prod('p_b1_bread', 'Fresh bread', 'خبز طازج', 12, 'bread'),
        prod('p_b1_samoli', 'Samoli bread', 'خبز صامولي', 3, 'rolls'),
        prod('p_b1_croissant', 'Butter croissant', 'كرواسون بالزبدة', 8, 'croissant'),
        prod('p_b1_coffee', 'Coffee', 'قهوة', 14, 'coffee'),
      ],
    },
    {
      id: 'st_bakery2', ownerId: 'u_store', kind: 'bakery', name: { en: 'Bakery 2', ar: 'مخبز 2' },
      about: { en: 'Arabic bread, manakish and family cakes.', ar: 'خبز عربي ومناقيش وكيك عائلي.' },
      hours: { open: 5, close: 23 }, area: 'umluj', cover: 'art:bread', approval: 'approved', isOpen: true, delivery: true, deliveryFee: 8,
      products: [
        prod('p_b2_arabic', 'Arabic bread, 5 pieces', 'خبز عربي 5 حبات', 5, 'rolls'),
        prod('p_b2_loaf', 'Whole wheat loaf', 'خبز بر', 10, 'bread'),
        prod('p_b2_zaatar', 'Zaatar manakish', 'مناقيش زعتر', 7, 'manakish'),
        prod('p_b2_date', 'Date cake', 'كيكة التمر', 60, 'dateCake'),
        prod('p_b2_birthday', 'Birthday cake', 'كيكة عيد الميلاد', 120, 'cakeChoc'),
        prod('p_b2_cookies', 'Cookies, box of 6', 'كوكيز، علبة 6 حبات', 24, 'cookies'),
      ],
    },
    {
      id: 'st_barber1', ownerId: 'u_store', kind: 'barber', name: { en: 'Barber 1', ar: 'حلاق 1' },
      about: { en: 'Clean cuts and beard care. Book your time.', ar: 'قصات نظيفة والعناية باللحية. احجز موعدك.' },
      hours: { open: 10, close: 23 }, area: 'rsi', cover: 'art:barberChair', approval: 'approved', isOpen: true, delivery: false, deliveryFee: 0,
      products: [
        prod('p_br_cut', 'Haircut', 'قص شعر', 30, 'scissors', 'service', 30),
        prod('p_br_cutbeard', 'Haircut and beard', 'شعر ولحية', 45, 'razor', 'service', 60),
        prod('p_br_beard', 'Beard trim', 'تهذيب اللحية', 25, 'razor', 'service', 30),
        prod('p_br_kids', 'Kids haircut', 'قص شعر أطفال', 25, 'comb', 'service', 30),
      ],
    },
    {
      id: 'st_cafe1', ownerId: 'u_store', kind: 'cafe', name: { en: 'Café 1', ar: 'مقهى 1' },
      about: { en: 'Specialty coffee by the airport road.', ar: 'قهوة مختصة على طريق المطار.' },
      hours: { open: 7, close: 24 }, area: 'rsi', cover: 'art:coffee', approval: 'approved', isOpen: true, delivery: true, deliveryFee: 7,
      products: [
        prod('p_c1_day', 'Coffee of the day', 'قهوة اليوم', 10, 'coffee'),
        prod('p_c1_latte', 'Latte', 'لاتيه', 18, 'latte'),
        prod('p_c1_capp', 'Cappuccino', 'كابتشينو', 16, 'espresso'),
        prod('p_c1_iced', 'Iced latte', 'لاتيه مثلج', 20, 'icedDrink'),
        prod('p_c1_saudi', 'Saudi coffee pot', 'دلة قهوة سعودية', 22, 'dallah'),
        prod('p_c1_croissant', 'Croissant', 'كرواسون', 9, 'croissant'),
      ],
    },
    {
      id: 'st_cafe2', ownerId: 'u_store', kind: 'cafe', name: { en: 'Café 2', ar: 'مقهى 2' },
      about: { en: 'Small café with desserts and cold drinks.', ar: 'مقهى صغير مع حلويات ومشروبات باردة.' },
      hours: { open: 8, close: 23 }, area: 'wajh', cover: 'art:icedDrink', approval: 'approved', isOpen: true, delivery: true, deliveryFee: 8,
      products: [
        prod('p_c2_espresso', 'Espresso', 'إسبريسو', 12, 'espresso'),
        prod('p_c2_flat', 'Flat white', 'فلات وايت', 17, 'latte'),
        prod('p_c2_spanish', 'Spanish latte', 'سبانش لاتيه', 22, 'icedDrink'),
        prod('p_c2_tea', 'Red tea', 'شاي أحمر', 10, 'tea'),
        prod('p_c2_brownie', 'Brownie', 'براونيز', 15, 'brownie'),
      ],
    },
    {
      id: 'st_barber2', ownerId: 'u_store', kind: 'barber', name: { en: 'Barber 2', ar: 'حلاق 2' },
      about: { en: 'New barber shop waiting for approval.', ar: 'صالون حلاقة جديد بانتظار الموافقة.' },
      hours: { open: 12, close: 23 }, area: 'amaala', cover: 'art:barberChair', approval: 'pending', isOpen: true, delivery: false, deliveryFee: 0,
      products: [
        prod('p_br2_cut', 'Haircut', 'قص شعر', 35, 'scissors', 'service', 30),
        prod('p_br2_shave', 'Shave', 'حلاقة ذقن', 25, 'razor', 'service', 30),
        prod('p_br2_kids', 'Kids haircut', 'قص شعر أطفال', 25, 'comb', 'service', 30),
        prod('p_br2_full', 'Haircut and beard', 'شعر ولحية', 40, 'razor', 'service', 60),
      ],
    },
  ];
}

function roundSlot(ms: number) {
  const d = new Date(ms);
  return `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes() < 30 ? '00' : '30'}`;
}

export function makeSeed(now = Date.now()): DB {
  const settings = { sellFee: 3, payAt: 10, blockDays: 14, editDays: 7, confirmDays: 3, storeFee: 10, holdMinutes: 120, minOrder: 30 };
  const items: Item[] = ITEMS.map(([id, sellerId, title, price, area, condition, description, leavingSoon, art], i) => ({
    id, sellerId, title, price, area, condition, description, leavingSoon,
    leaveBy: leavingSoon ? now + (10 + i) * D : undefined,
    photos: [`art:${art}`, `art:${art}`, `art:${art}`].slice(0, art === 'sofa' ? 3 : 1),
    status: 'active', createdAt: now - (i * 7 + 3) * H, savedBy: [],
  }));
  const byId = (id: string) => items.find((x) => x.id === id)!;

  // Bike is on hold for Buyer Two (cash when they meet).
  const bike = byId('i_bike');
  bike.status = 'hold';
  bike.hold = { buyerId: 'u_buyer2', until: now + 95 * MIN, startedAt: now - 25 * MIN };

  // History: used items are paid in cash; the seller owes 3% afterwards (kept in the ledger).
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
  sold('s_tv', 'i_tv', 'u_seller', 'u_buyer', 900, 3 * D, 'confirmed');
  ledger.push({ id: 'l_pay_tv', userId: 'u_seller', at: now - 3 * D + H, kind: 'payment', amount: -27, payMethod: 'apple' });
  sold('s_mw', 'i_microwave', 'u_seller', 'u_buyer3', 150, 2 * D, 'confirmed');
  sold('s_hp_old', 'i_headphones', 'u_noura', 'u_buyer', 95, 6 * D, 'confirmed');
  // Buyer Two says they paid 100; Omar kept 120 -> shown to Admin.
  sold('s_ctrl', 'i_controller', 'u_omar', 'u_buyer2', 120, 1 * D, 'kept', { buyerClaim: 100, flagged: true });
  // Waiting for Sample Buyer to confirm the price.
  sold('s_shelf', 'i_bookshelf', 'u_huda', 'u_buyer', 140, 2 * H, 'pending');
  // Faisal hasn't paid for 16 days: he can't post until he pays.
  sold('s_wardrobe', 'i_wardrobe', 'u_faisal', 'u_buyer3', 520, 16 * D, 'auto');

  const chats: Chat[] = [
    {
      id: 'c_sofa_b2', itemId: 'i_sofa', buyerId: 'u_buyer2', sellerId: 'u_seller', readBy: {},
      messages: [
        { id: 'm1', from: 'u_buyer2', text: 'Hello, is the sofa still available?', at: now - 3 * H },
        { id: 'm2', from: 'u_seller', text: 'Yes, it is. You can see it today after 5.', at: now - 170 * MIN },
      ],
    },
    {
      id: 'c_sofa_b3', itemId: 'i_sofa', buyerId: 'u_buyer3', sellerId: 'u_seller', readBy: {},
      messages: [{ id: 'm3', from: 'u_buyer3', text: 'السلام عليكم، هل تقبل 400 ريال؟', at: now - 26 * H }],
    },
    {
      id: 'c_bike_b2', itemId: 'i_bike', buyerId: 'u_buyer2', sellerId: 'u_seller', readBy: {},
      messages: [
        { id: 'm4', from: 'u_buyer2', text: 'I put the bike on hold. I will pay cash when we meet.', at: now - 25 * MIN },
        { id: 'm5', from: 'u_seller', text: 'Great, see you at the airport road café.', at: now - 20 * MIN },
      ],
    },
    {
      id: 'c_tv_b1', itemId: 'i_tv', buyerId: 'u_buyer', sellerId: 'u_seller', readBy: { u_buyer: now, u_seller: now },
      messages: [
        { id: 'm6', from: 'u_buyer', text: 'Paid you in cash. Thanks, the TV works great.', at: now - 3 * D },
        { id: 'm7', from: 'u_seller', text: 'Enjoy it!', at: now - 3 * D + 10 * MIN },
      ],
    },
    {
      id: 'c_mw_b3', itemId: 'i_microwave', buyerId: 'u_buyer3', sellerId: 'u_seller', readBy: { u_buyer3: now, u_seller: now },
      messages: [{ id: 'm8', from: 'u_buyer3', text: 'I can pick it up tonight and pay cash.', at: now - 2 * D - 2 * H }],
    },
  ];

  const st = stores();
  const P = (storeId: string, pid: string) => st.find((s) => s.id === storeId)!.products.find((p) => p.id === pid)!;
  let n = 0;
  const order = (
    storeId: string, buyerId: string, lines: [string, number][], status: StoreOrder['status'], agoMs: number,
    delivery: 'pickup' | 'delivery' = 'pickup', readyAt?: string,
  ): StoreOrder => {
    const store = st.find((s) => s.id === storeId)!;
    const ls = lines.map(([pid, qty]) => ({ productId: pid, name: P(storeId, pid).name, qty, price: P(storeId, pid).price }));
    const subtotal = ls.reduce((a, l) => a + l.qty * l.price, 0);
    const deliveryFee = delivery === 'delivery' ? store.deliveryFee : 0;
    const total = subtotal + deliveryFee;
    return {
      id: `o_seed_${++n}`, storeId, buyerId, kind: 'order', lines: ls, delivery, deliveryFee, subtotal, total,
      feeRate: settings.storeFee, fee: Math.round(total * settings.storeFee) / 100, status, payMethod: 'apple',
      readyAt: readyAt ?? roundSlot(now - agoMs + 40 * MIN), at: now - agoMs, updatedAt: now - agoMs + 50 * MIN,
    };
  };
  const booking = (storeId: string, buyerId: string, pid: string, dayMs: number, time: string, status: StoreOrder['status'], agoMs: number): StoreOrder => {
    const p = P(storeId, pid);
    return {
      id: `o_seed_${++n}`, storeId, buyerId, kind: 'booking', lines: [{ productId: pid, name: p.name, qty: 1, price: p.price }],
      delivery: 'pickup', deliveryFee: 0, subtotal: p.price, total: p.price, feeRate: settings.storeFee,
      fee: Math.round(p.price * settings.storeFee) / 100, status, payMethod: 'apple', booking: { day: dayKey(dayMs), time },
      at: now - agoMs, updatedAt: now - agoMs,
    };
  };

  const orders: StoreOrder[] = [
    // completed this week
    order('st_bakery1', 'u_buyer', [['p_b1_cherry', 1], ['p_b1_coffee', 2]], 'completed', 2 * D),
    order('st_bakery1', 'u_buyer2', [['p_b1_choc', 1], ['p_b1_croissant', 6]], 'completed', 3 * D, 'delivery'),
    order('st_bakery1', 'u_buyer3', [['p_b1_cherry', 2], ['p_b1_samoli', 10]], 'completed', 1 * D),
    order('st_bakery1', 'u_buyer2', [['p_b1_choc', 1], ['p_b1_bread', 3]], 'completed', 4 * D),
    order('st_cafe1', 'u_buyer', [['p_c1_latte', 2]], 'completed', 5 * D),
    order('st_bakery2', 'u_buyer3', [['p_b2_date', 1], ['p_b2_zaatar', 4]], 'completed', 2 * D, 'delivery'),
    order('st_cafe2', 'u_buyer2', [['p_c2_spanish', 2], ['p_c2_brownie', 1]], 'completed', 1 * D),
    booking('st_barber1', 'u_buyer', 'p_br_cutbeard', now - 4 * D, '18:00', 'completed', 5 * D),
    // older (last month)
    order('st_bakery1', 'u_buyer', [['p_b1_choc', 1]], 'completed', 12 * D),
    // a cancelled one
    order('st_cafe1', 'u_buyer3', [['p_c1_iced', 2]], 'cancelled', 6 * D),
    // in progress
    order('st_bakery1', 'u_buyer3', [['p_b1_croissant', 4], ['p_b1_coffee', 1]], 'accepted', 40 * MIN),
    // new orders waiting for the store
    order('st_bakery1', 'u_buyer2', [['p_b1_cherry', 1]], 'new', 12 * MIN, 'pickup', '18:00'),
    order('st_bakery1', 'u_buyer', [['p_b1_bread', 3]], 'new', 8 * MIN, 'pickup', '18:30'),
    order('st_bakery1', 'u_buyer3', [['p_b1_coffee', 3]], 'new', 4 * MIN, 'pickup', '19:00'),
    // bookings ahead
    booking('st_barber1', 'u_buyer2', 'p_br_cut', now + D, '17:00', 'accepted', 2 * H),
    booking('st_barber1', 'u_buyer3', 'p_br_cut', now, '19:00', 'new', 30 * MIN),
  ];

  return {
    version: DB_VERSION,
    users,
    items,
    chats,
    sales,
    stores: st,
    orders,
    reports: [
      { id: 'r_seed1', itemId: 'i_camera', by: 'u_buyer2', reason: 'rWrong', at: now - 5 * H, status: 'open' },
    ],
    notices: [],
    ledger,
    dueSince: { u_faisal: now - 16 * D },
    reminded: { u_faisal: [3, 7] },
    settings,
  };
}
