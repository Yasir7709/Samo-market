import type { L10n } from './data/types';

/** Text for the second update: holding money, locking booking times, answer times, demo tools, stuck downloads. */
export const S4 = {
  // ---- payment status ----
  psHeld: { en: 'Held (not taken yet)', ar: 'محجوز (لم يُخصم بعد)' },
  psReleased: { en: 'Released (nothing taken)', ar: 'أُلغي الحجز (لم يُخصم شيء)' },
  psFailed: { en: 'Payment failed', ar: 'فشل الدفع' },
  psRefunded: { en: 'Refunded', ar: 'مسترد' },
  payStatusLbl: { en: 'Payment: {s}', ar: 'الدفع: {s}' },
  takenAtLbl: { en: 'We take the money on {t}. Cancel before then and the hold is released.', ar: 'نخصم المبلغ في {t}. ألغِ قبل ذلك ويُلغى حجز المبلغ.' },
  takenWhenAccepted: { en: 'We take the money when the store accepts.', ar: 'نخصم المبلغ عندما يقبل المتجر.' },
  payRef: { en: 'Payment reference: {r}', ar: 'رقم مرجع الدفع: {r}' },
  // ---- before Pay ----
  holdNoteBooking: { en: 'Your bank will hold {p} now. Your bank\'s SMS may look like a purchase. We only take the money {h} hours before your booking ({t}). Cancel before then and the hold is released.', ar: 'سيحجز بنكك {p} الآن. قد تبدو رسالة البنك كأنها عملية شراء. لا نخصم المبلغ إلا قبل حجزك بـ {h} ساعات ({t}). ألغِ قبل ذلك ويُلغى حجز المبلغ.' },
  takeNowBooking: { en: '{p} will be taken now, because your booking is soon. It is not refunded if you cancel.', ar: 'سيُخصم {p} الآن لأن موعد حجزك قريب. لا يُسترد إذا ألغيت.' },
  holdNoteOrder: { en: 'Your bank will hold {p} now. We only take it when the store accepts.', ar: 'سيحجز بنكك {p} الآن. لا نخصمه إلا عندما يقبل المتجر.' },
  cancelRelease: { en: 'Cancel (nothing is taken)', ar: 'إلغاء (لن يُخصم شيء)' },
  holdBtn: { en: 'Hold {p}', ar: 'احجز {p}' },
  // ---- after a release ----
  releasedMsg: { en: 'Cancelled. We did not take your money. The hold was released, and your bank may take time to show it.', ar: 'تم الإلغاء. لم نأخذ أي مبلغ. أُلغي حجز المبلغ، وقد يستغرق ظهوره في بنكك بعض الوقت.' },
  moneyNotBack: { en: 'Money not back yet?', ar: 'لم يعد المبلغ بعد؟' },
  holdHelpTitle: { en: 'Money not back yet?', ar: 'لم يعد المبلغ بعد؟' },
  holdHelp1: { en: 'We never took this money. Your bank only held it, and the hold was released.', ar: 'لم نأخذ هذا المبلغ أبدًا. بنكك حجزه فقط، وأُلغي الحجز.' },
  holdHelp2: { en: 'Most banks show the money again within a few hours. Some (including mada cards) can take up to 14 days.', ar: 'تُظهر معظم البنوك المبلغ مرة أخرى خلال ساعات. بعضها (ومنها بطاقات مدى) قد يستغرق حتى 14 يومًا.' },
  holdHelp3: { en: 'If it is still not back after that, call your bank and give them the payment reference below.', ar: 'إذا لم يعد بعد ذلك، اتصل ببنكك وأعطهم رقم مرجع الدفع أدناه.' },
  releasedOn: { en: 'Released on {t}', ar: 'أُلغي الحجز في {t}' },
  // ---- booking time lock ----
  lockNote: { en: 'We are keeping this time for you for {m} min.', ar: 'نحتفظ لك بهذا الوقت لمدة {m} دقيقة.' },
  lockEnded: { en: 'Your 5 minutes ended. We check the time again when you pay.', ar: 'انتهت الدقائق الخمس. نتحقق من الوقت مرة أخرى عند الدفع.' },
  justBooked: { en: 'This time was just booked', ar: 'تم حجز هذا الوقت للتو' },
  justBookedSub: { en: 'We did not take any money. Pick one of the nearest free times:', ar: 'لم نأخذ أي مبلغ. اختر أحد أقرب الأوقات المتاحة:' },
  upTo10Days: { en: 'Bookings up to 10 days ahead.', ar: 'الحجز حتى 10 أيام مقدمًا.' },
  // ---- bookings (store) ----
  bookingConfirmed: { en: 'Confirmed', ar: 'مؤكد' },
  offerTime: { en: 'Offer another time', ar: 'اقتراح وقت آخر' },
  offerSent: { en: 'New time sent. The customer must agree.', ar: 'تم إرسال الوقت الجديد. يجب أن يوافق العميل.' },
  waitingCustomer: { en: 'Waiting for the customer to agree: {t}', ar: 'بانتظار موافقة العميل: {t}' },
  cancelFullMoney: { en: 'Cancel (all money back)', ar: 'إلغاء (إعادة كامل المبلغ)' },
  cancelSure: { en: 'Cancel this booking? The customer gets all the money back and the time opens again.', ar: 'إلغاء هذا الحجز؟ يسترد العميل كامل المبلغ ويُفتح الوقت مرة أخرى.' },
  proposalTitle: { en: 'The store offers another time', ar: 'المتجر يقترح وقتًا آخر' },
  agreeNewTime: { en: 'Agree', ar: 'موافق' },
  declineNewTime: { en: 'No, all my money back', ar: 'لا، أعيدوا كامل المبلغ' },
  pickNewTime: { en: 'Choose the new time', ar: 'اختر الوقت الجديد' },
  sendOffer: { en: 'Send to customer', ar: 'إرسال للعميل' },
  // ---- orders ----
  answerIn: { en: 'Answer within {m} min or it is cancelled and the hold released.', ar: 'أجب خلال {m} دقيقة وإلا يُلغى الطلب ويُلغى حجز المبلغ.' },
  answerLate: { en: 'Answer now', ar: 'أجب الآن' },
  // ---- failed payment ----
  payFailedNote: { en: 'We could not take the payment. Please pay again to keep this.', ar: 'لم نتمكن من أخذ المبلغ. يرجى الدفع مرة أخرى للاحتفاظ به.' },
  payAgainBtn: { en: 'Pay again', ar: 'ادفع مرة أخرى' },
  // ---- store home ----
  comingBookings: { en: 'Coming from bookings', ar: 'قادم من الحجوزات' },
  // ---- admin ----
  demoTools: { en: 'Demo tools', ar: 'أدوات العرض التجريبي' },
  demoToolsSub: { en: 'Move time forward to test holds, taking money and answer times without waiting.', ar: 'قدّم الوقت لاختبار حجز المبالغ والخصم ومهلة الرد بدون انتظار.' },
  appTime: { en: 'App time: {t}', ar: 'وقت التطبيق: {t}' },
  plus10m: { en: '+10 min', ar: '+10 دقائق' },
  plus1h: { en: '+1 hour', ar: '+ساعة' },
  plus2h: { en: '+2 hours', ar: '+ساعتان' },
  plus1d: { en: '+1 day', ar: '+يوم' },
  realTime: { en: 'Back to real time', ar: 'العودة للوقت الحقيقي' },
  timeMoved: { en: 'Time moved forward. Checks ran.', ar: 'تم تقديم الوقت وتشغيل الفحوصات.' },
  failCapture: { en: 'Next "take the money" fails', ar: 'فشل "خصم المبلغ" التالي' },
  failRelease: { en: 'Next "release the hold" fails once', ar: 'فشل "إلغاء الحجز" التالي مرة واحدة' },
  answerMinutesLbl: { en: 'Stores must answer orders within', ar: 'يجب أن ترد المتاجر على الطلبات خلال' },
  heldTotal: { en: 'Held (not taken yet)', ar: 'محجوز (لم يُخصم بعد)' },
  // ---- stuck translation download ----
  trSlow: { en: 'Download is taking long', ar: 'التحميل يستغرق وقتًا طويلًا' },
  tryAgain: { en: 'Try again', ar: 'حاول مرة أخرى' },
  trHelpIos: { en: 'Check Wi-Fi and free space on the phone. You can also open Apple\'s Translate app, download Arabic and English there (Downloaded Languages), then come back. The app keeps showing the original text meanwhile.', ar: 'تحقق من الواي فاي والمساحة الفارغة في الجوال. يمكنك أيضًا فتح تطبيق الترجمة من Apple وتحميل العربية والإنجليزية فيه (اللغات المحمّلة) ثم العودة. يستمر التطبيق في عرض النص الأصلي خلال ذلك.' },
  trHelpAndroid: { en: 'Check Wi-Fi and free space on the phone. The languages come from Google and download over Wi-Fi; keep the app open for a minute. The app keeps showing the original text meanwhile.', ar: 'تحقق من الواي فاي والمساحة الفارغة في الجوال. اللغات من Google وتُحمّل عبر الواي فاي؛ أبقِ التطبيق مفتوحًا دقيقة. يستمر التطبيق في عرض النص الأصلي خلال ذلك.' },
} satisfies Record<string, L10n>;

/** Refund rules (customers), updated for holding money first. Written by hand in both languages. */
export const REFUND_RULES_V2: L10n[] = [
  { en: 'Used items are paid in cash directly to the seller. The app cannot refund cash sales.', ar: 'الأغراض المستعملة تُدفع نقدًا للبائع مباشرة. لا يستطيع التطبيق استرداد مبالغ البيع النقدي.' },
  { en: 'Store orders and bookings: when you pay, your bank only HOLDS the money. Bookings: we take it when free cancellation ends (usually 2 hours before). Orders: we take it when the store accepts.', ar: 'طلبات وحجوزات المتاجر: عند الدفع يحجز بنكك المبلغ فقط. الحجوزات: نخصمه عند انتهاء الإلغاء المجاني (عادة قبل الموعد بساعتين). الطلبات: نخصمه عندما يقبل المتجر.' },
  { en: 'If it is cancelled, rejected, or an order is not answered in time before we take the money, the hold is released by itself. Nothing is taken.', ar: 'إذا أُلغي أو رُفض، أو لم يُرد على الطلب في الوقت المحدد قبل أن نخصم المبلغ، يُلغى الحجز تلقائيًا ولا يُخصم شيء.' },
  { en: 'After the money is taken, a refund goes where you choose: your app balance (instant) or your card (up to 14 days). If you do not choose within 3 days, it goes back to your card. If the store cancels, the refund is always full.', ar: 'بعد خصم المبلغ، يذهب الاسترداد حيث تختار: رصيدك في التطبيق (فوري) أو بطاقتك (حتى 14 يومًا). إذا لم تختر خلال 3 أيام يعود إلى بطاقتك. إذا ألغى المتجر فالاسترداد كامل دائمًا.' },
  { en: 'No cash refunds from the store or the app.', ar: 'لا يوجد استرداد نقدي من المتجر أو التطبيق.' },
  { en: 'No refund for: no-shows, cancelling a booking after free cancellation ended (or a booking made too late, when we take the money at once), food already accepted, or a completed service. You can still press "Report a problem", and Village Marketplace can approve a refund.', ar: 'لا استرداد عند: عدم الحضور، أو إلغاء الحجز بعد انتهاء الإلغاء المجاني (أو حجز متأخر يُخصم مبلغه فورًا)، أو طعام قبله المتجر، أو خدمة مكتملة. يمكنك الضغط على "الإبلاغ عن مشكلة" ويمكن لسوق القرية الموافقة على الاسترداد.' },
  { en: 'Unused products from shops can be returned within 7 days, except items the shop marks as not returnable for a listed reason.', ar: 'يمكن إرجاع المنتجات غير المستخدمة من المتاجر خلال 7 أيام، عدا ما يحدده المتجر غير قابل للإرجاع لسبب من القائمة.' },
  { en: 'An earlier unpaid app fee in the same payment counts as paid only when the money is taken. If the hold is released, it is back in "you owe". Once taken it is not refunded, because it belongs to an earlier sale.', ar: 'رسوم التطبيق السابقة غير المدفوعة ضمن نفس الدفعة تُحسب مدفوعة فقط عند خصم المبلغ. إذا أُلغي الحجز تعود إلى "عليك". بعد الخصم لا تُسترد لأنها تخص بيعًا سابقًا.' },
  { en: 'App balance used in a payment is reserved too, and comes back if the hold is released. It does not expire, cannot be sent to other users and cannot be topped up.', ar: 'رصيد التطبيق المستخدم في الدفع يُحجز أيضًا ويعود إذا أُلغي الحجز. لا تنتهي صلاحيته، ولا يمكن تحويله لمستخدم آخر ولا شحنه.' },
];

/** Store terms (only in "Add my store" and the store's Settings), updated: bookings are confirmed automatically. */
export const STORE_TERMS_V2: L10n[] = [
  { en: 'Fee: Village Marketplace keeps 10% of each order or booking, counted only when the customer\'s money is taken. Phone bookings you add yourself have no fee.', ar: 'الرسوم: يحتفظ سوق القرية بـ 10% من كل طلب أو حجز، وتُحسب فقط عند خصم مبلغ العميل. الحجوزات الهاتفية التي تضيفها بنفسك بلا رسوم.' },
  { en: 'Small order fee: customers pay it on orders and bookings under SAR 20. It goes to the app, not to you, and your 10% fee is calculated on your order only, without it. You always see only your own order, your 10% fee and what you receive.', ar: 'رسوم الطلب الصغير: يدفعها العملاء على الطلبات والحجوزات الأقل من 20 ريال. تذهب إلى التطبيق لا إليك، ورسومك 10% تُحسب على طلبك فقط بدونها. ترى دائمًا طلبك ورسومك 10% وما تستلمه فقط.' },
  { en: 'Bookings are confirmed automatically when the customer pays. Keep your calendar, hours, days off and breaks correct, and block every phone booking in the app, so nobody can book a time you cannot serve.', ar: 'تُؤكد الحجوزات تلقائيًا عند دفع العميل. أبقِ تقويمك وساعاتك وإجازاتك واستراحاتك صحيحة، واحجز كل حجز هاتفي في التطبيق حتى لا يحجز أحد وقتًا لا تستطيع خدمته.' },
  { en: 'You can cancel a booking or offer another time. If you cancel, the customer gets all the money back. If they do not agree to the new time, they also get all the money back.', ar: 'يمكنك إلغاء الحجز أو اقتراح وقت آخر. إذا ألغيت يسترد العميل كامل المبلغ. وإذا لم يوافق على الوقت الجديد يسترد كامل المبلغ أيضًا.' },
  { en: 'Food and product orders: accept or reject within the answer time (10 minutes while open). Unanswered orders are cancelled and the customer\'s hold is released.', ar: 'طلبات الطعام والمنتجات: اقبل أو ارفض خلال مهلة الرد (10 دقائق أثناء ساعات العمل). الطلبات التي لا يُرد عليها تُلغى ويُلغى حجز مبلغ العميل.' },
  { en: 'Payouts: what you receive (order total minus 10%) is sent to your bank account every week. Only money that was taken and not refunded is paid out.', ar: 'التحويلات: ما تستلمه (قيمة الطلب ناقص 10%) يُحوَّل إلى حسابك البنكي كل أسبوع. يُحوَّل فقط ما خُصم ولم يُسترد.' },
  { en: 'Licences: keep a valid commercial registration, freelance document or home business licence. A store with an expired licence is paused.', ar: 'التراخيص: احتفظ بسجل تجاري أو وثيقة عمل حر أو ترخيص عمل منزلي ساري. يُوقف المتجر إذا انتهى ترخيصه.' },
  { en: 'Refund duties: after the money is taken, the customer gets a full refund when you cancel or do not provide the order. Unused shop products can be returned within 7 days, unless you marked them not returnable for a listed reason.', ar: 'واجبات الاسترداد: بعد خصم المبلغ يسترد العميل كامل المبلغ عند إلغائك أو عدم تقديم الطلب. يمكن إرجاع منتجات المتاجر غير المستخدمة خلال 7 أيام، إلا ما حددته غير قابل للإرجاع لسبب من القائمة.' },
  { en: 'We can pause or remove a store that breaks these terms.', ar: 'يمكننا إيقاف أو حذف المتجر المخالف لهذه الشروط.' },
];
