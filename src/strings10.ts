import type { L10n } from './data/types';

/** Text for the fixes from the real-server test: offers, holds, rating, closed and paused chats, sign-in, profiles, alerts, notifications. Written by hand in both languages. */
export const S10 = {
  // ---- chat states ----
  cPaused: { en: 'This chat is paused while we review this post. Thank you for your patience.', ar: 'تم إيقاف هذه المحادثة مؤقتًا أثناء مراجعة الإعلان. شكرًا لتفهمك.' },
  cClosed: { en: 'This item is no longer available. This chat is closed.', ar: 'هذا الغرض لم يعد متوفرًا. تم إغلاق هذه المحادثة.' },
  cClosedChats: { en: 'Closed chats', ar: 'المحادثات المغلقة' },
  cDeleteFromList: { en: 'Delete chat from my list', ar: 'حذف المحادثة من قائمتي' },
  cDeleteQ: { en: 'Delete this chat from your list?', ar: 'حذف هذه المحادثة من قائمتك؟' },
  cDeleteText: { en: 'Only your list changes. The other person keeps the chat. A new message brings it back.', ar: 'تتغير قائمتك فقط، ويحتفظ الطرف الآخر بالمحادثة. ستعود إذا وصلت رسالة جديدة.' },
  cYesDelete: { en: 'Yes, delete from my list', ar: 'نعم، احذفها من قائمتي' },
  cDeleted: { en: 'Chat deleted from your list.', ar: 'حُذفت المحادثة من قائمتك.' },
  cGettingReady: { en: 'Getting the chat ready…', ar: 'جارٍ تجهيز المحادثة…' },
  cAgreed: { en: 'Agreed price: {p}', ar: 'السعر المتفق عليه: {p}' },
  cViewProfile: { en: 'View profile', ar: 'عرض الملف الشخصي' },
  // ---- holds ----
  hHeldBy: { en: 'On hold for {n}', ar: 'محجوز لـ {n}' },
  hLeft: { en: '{t} left', ar: 'متبقٍ {t}' },
  hCancelHold: { en: 'Cancel hold', ar: 'إلغاء الحجز' },
  hCancelQ: { en: 'Cancel the hold?', ar: 'إلغاء الحجز؟' },
  hCancelText: { en: 'The item will be available for everyone again.', ar: 'سيصبح الغرض متاحًا للجميع مرة أخرى.' },
  hYesCancel: { en: 'Yes, cancel the hold', ar: 'نعم، ألغِ الحجز' },
  hKeep: { en: 'Keep the hold', ar: 'إبقاء الحجز' },
  // ---- rating ----
  rYouRated: { en: 'You rated this', ar: 'لقد قيّمت هذا' },
  // ---- profile (the same page for everyone) ----
  uNoItems: { en: 'No items for sale', ar: 'لا توجد أغراض للبيع' },
  uItemsForSale: { en: 'Items for sale', ar: 'أغراض للبيع' },
  uReviews: { en: 'Reviews', ar: 'التقييمات' },
  // ---- alerts ----
  aMarkAll: { en: 'Mark all as read', ar: 'تحديد الكل كمقروء' },
  aNew: { en: 'New', ar: 'جديد' },
  aAlertsN: { en: 'Alerts, {n} new', ar: 'التنبيهات، {n} جديدة' },
  // ---- notifications settings ----
  nTitle: { en: 'Notifications', ar: 'الإشعارات' },
  nMessages: { en: 'Messages', ar: 'الرسائل' },
  nOffers: { en: 'Offers and holds', ar: 'العروض والحجوزات' },
  nSaved: { en: 'Saved searches', ar: 'عمليات البحث المحفوظة' },
  nTickets: { en: 'Tickets', ar: 'التذاكر' },
  nInApp: { en: 'These switches choose which alerts pop up at the top of the screen while the app is open. Every alert is still kept in Alerts.', ar: 'تختار هذه المفاتيح التنبيهات التي تظهر أعلى الشاشة أثناء فتح التطبيق. تبقى كل التنبيهات محفوظة في صفحة التنبيهات.' },
  nPushOff: { en: 'Phone notifications while the app is closed are not turned on yet.', ar: 'إشعارات الجوال أثناء إغلاق التطبيق غير مفعّلة بعد.' },
  nPushOn: { en: 'The same choices are used for phone notifications while the app is closed.', ar: 'تُستخدم الخيارات نفسها لإشعارات الجوال أثناء إغلاق التطبيق.' },
  nAskTitle: { en: 'Turn on notifications?', ar: 'تفعيل الإشعارات؟' },
  nAskReason: { en: 'Get told when someone messages you.', ar: 'اعرف عندما يراسلك أحد.' },
  nAllow: { en: 'Allow notifications', ar: 'السماح بالإشعارات' },
  nNotNow: { en: 'Not now', ar: 'ليس الآن' },
  // ---- sign in ----
  siWelcome: { en: 'Welcome', ar: 'أهلًا بك' },
  siApple: { en: 'Continue with Apple', ar: 'المتابعة باستخدام Apple' },
  siGoogle: { en: 'Continue with Google', ar: 'المتابعة باستخدام Google' },
  siFacebook: { en: 'Continue with Facebook', ar: 'المتابعة باستخدام Facebook' },
  siEmail: { en: 'Continue with email', ar: 'المتابعة بالبريد الإلكتروني' },
  siAgree: { en: 'By continuing, you agree to our', ar: 'بالمتابعة، أنت توافق على' },
  siTerms: { en: 'Terms of Use', ar: 'شروط الاستخدام' },
  siAnd: { en: 'and', ar: 'و' },
  siPrivacy: { en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
  siDemoNote: { en: 'Demo: this shows the short page that opens after signing in with this account.', ar: 'تجربة: تعرض الصفحة القصيرة التي تفتح بعد تسجيل الدخول بهذا الحساب.' },
  siCancelled: { en: 'Sign-in was cancelled.', ar: 'أُلغي تسجيل الدخول.' },
  // ---- finish the profile (after Apple, Google or Facebook) ----
  cpTitle: { en: 'Finish your profile', ar: 'أكمل ملفك الشخصي' },
  cpSub: { en: 'A few details before you can post, message, make offers or hold items.', ar: 'بعض البيانات قبل أن تتمكن من النشر أو المراسلة أو تقديم العروض أو حجز الأغراض.' },
  cpSave: { en: 'Save and continue', ar: 'حفظ ومتابعة' },
  cpEmailSent: { en: 'We sent a link to {e}. Open it to confirm your email, then come back to the app.', ar: 'أرسلنا رابطًا إلى {e}. افتحه لتأكيد بريدك، ثم عد إلى التطبيق.' },
  cpEmailHint: { en: 'Your email is private. Other users cannot see it.', ar: 'بريدك خاص، ولا يمكن للمستخدمين الآخرين رؤيته.' },
  cpNameMissing: { en: 'Please write your first name.', ar: 'يرجى كتابة اسمك الأول.' },
} satisfies Record<string, L10n>;
