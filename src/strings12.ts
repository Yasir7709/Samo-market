import type { L10n } from './data/types';

/** Text for the App Store version: translation consent, push, optional phone, email codes, visitors, offensive words,
 *  account deletion, appearance, the buyer's window and Admin. Written by hand in both languages. */
export const S12 = {
  // ---- translation ----
  trConsentTitle: { en: 'Turn on translation?', ar: 'تفعيل الترجمة؟' },
  trConsentText: { en: 'To translate, the text of posts and chats is sent to Microsoft.', ar: 'للترجمة، يُرسل نص الإعلانات والمحادثات إلى Microsoft.' },
  trTurnOn: { en: 'Turn on', ar: 'تفعيل' },
  // ---- push ----
  pushTitle: { en: 'Get told when someone messages you.', ar: 'اعرف عندما يراسلك أحد.' },
  pushSub: { en: 'We will tell you about new messages, offers and holds, even when the app is closed. You can change this any time.', ar: 'سنخبرك بالرسائل والعروض والحجوزات الجديدة حتى عندما يكون التطبيق مغلقًا. يمكنك تغيير ذلك في أي وقت.' },
  pushAllow: { en: 'Allow notifications', ar: 'السماح بالإشعارات' },
  pushStatusOn: { en: 'Phone notifications: On', ar: 'إشعارات الجوال: مفعّلة' },
  pushStatusOff: { en: 'Phone notifications: Off', ar: 'إشعارات الجوال: متوقفة' },
  pushOpenSettings: { en: 'Open iPhone Settings', ar: 'فتح إعدادات الآيفون' },
  pushOffHelp: { en: 'The app works fully without them. To turn them on, allow notifications for Village Marketplace in iPhone Settings.', ar: 'يعمل التطبيق بالكامل بدونها. لتفعيلها، اسمح بالإشعارات لسوق القرية في إعدادات الآيفون.' },
  // ---- phone optional ----
  phOptLabel: { en: 'Phone number (optional)', ar: 'رقم الجوال (اختياري)' },
  phOptHint: { en: 'Used only for safety and support. Other users never see it.', ar: 'يُستخدم للأمان والدعم فقط، ولا يراه المستخدمون الآخرون.' },
  phRemove: { en: 'Remove phone number', ar: 'حذف رقم الجوال' },
  phRemoved: { en: 'Phone number removed.', ar: 'تم حذف رقم الجوال.' },
  phAdd: { en: 'Add phone number', ar: 'إضافة رقم الجوال' },
  // ---- email codes ----
  otpTitle: { en: 'Enter the code', ar: 'أدخل الرمز' },
  otpSub: { en: 'We sent a 6-digit code to {e}.', ar: 'أرسلنا رمزًا من 6 أرقام إلى {e}.' },
  otpResend: { en: 'Send again', ar: 'إرسال مرة أخرى' },
  otpResendIn: { en: 'Send again in {s} s', ar: 'إرسال مرة أخرى بعد {s} ث' },
  otpWrong: { en: 'This code is not right. Check it and try again.', ar: 'هذا الرمز غير صحيح. تحقق منه وحاول مرة أخرى.' },
  otpExpired: { en: 'This code has expired. Tap "Send again" for a new one.', ar: 'انتهت صلاحية هذا الرمز. اضغط "إرسال مرة أخرى" للحصول على رمز جديد.' },
  otpSent: { en: 'A new code was sent.', ar: 'تم إرسال رمز جديد.' },
  otpVerify: { en: 'Confirm', ar: 'تأكيد' },
  otpExpires: { en: 'The code expires in 10 minutes.', ar: 'تنتهي صلاحية الرمز خلال 10 دقائق.' },
  fpTitle: { en: 'Forgot password', ar: 'نسيت كلمة المرور' },
  fpSub: { en: 'Write the email of your account. We will send a 6-digit code.', ar: 'اكتب بريد حسابك، وسنرسل رمزًا من 6 أرقام.' },
  fpSendCode: { en: 'Send the code', ar: 'إرسال الرمز' },
  fpSent: { en: 'If this email has an account, we sent a code.', ar: 'إذا كان لهذا البريد حساب، فقد أرسلنا رمزًا.' },
  fpSocial: { en: 'Signed up with Apple or Google? Go back and tap "Continue with Apple" or "Continue with Google" — no password is needed.', ar: 'سجلت عبر Apple أو Google؟ ارجع واضغط "المتابعة باستخدام Apple" أو "المتابعة باستخدام Google"، ولا تحتاج كلمة مرور.' },
  fpNewPw: { en: 'Choose a new password', ar: 'اختر كلمة مرور جديدة' },
  ceTitle: { en: 'Change email', ar: 'تغيير البريد الإلكتروني' },
  ceNew: { en: 'New email', ar: 'البريد الجديد' },
  ceDone: { en: 'Your email was changed.', ar: 'تم تغيير بريدك.' },
  suContinue: { en: 'Confirm your email', ar: 'أكّد بريدك' },
  suContinueSub: { en: 'You started creating an account with {e}. Enter the code we sent to finish.', ar: 'بدأت إنشاء حساب بالبريد {e}. أدخل الرمز الذي أرسلناه للإكمال.' },
  // ---- visitors ----
  vLogIn: { en: 'Log in to continue', ar: 'سجّل الدخول للمتابعة' },
  vLogInSub: { en: 'Log in or create an account to post, message, make offers, buy, save or report.', ar: 'سجّل الدخول أو أنشئ حسابًا للنشر والمراسلة وتقديم العروض والشراء والحفظ والإبلاغ.' },
  vLogInBtn: { en: 'Log in or create account', ar: 'تسجيل الدخول أو إنشاء حساب' },
  vBrowse: { en: 'Browse without an account', ar: 'تصفح بدون حساب' },
  // ---- offensive words ----
  wOffensive: { en: 'Please remove offensive words.', ar: 'يرجى حذف الكلمات المسيئة.' },
  wHidden: { en: 'This message may be offensive.', ar: 'قد تكون هذه الرسالة مسيئة.' },
  wShow: { en: 'Show message', ar: 'إظهار الرسالة' },
  wAdminTitle: { en: 'Offensive words', ar: 'الكلمات المسيئة' },
  wAdminHint: { en: 'Posts, names, ratings and first messages with these words are refused. Later chat messages are hidden behind "Show message".', ar: 'تُرفض الإعلانات والأسماء والتقييمات وأول الرسائل التي تحتوي هذه الكلمات، وتُخفى الرسائل اللاحقة خلف "إظهار الرسالة".' },
  wAdd: { en: 'Add', ar: 'إضافة' },
  wNew: { en: 'New word', ar: 'كلمة جديدة' },
  // ---- delete account ----
  delExplain: { en: 'This deletes your profile, phone number, email, posts and photos. Messages you sent stay with the other person without your name. It cannot be undone.', ar: 'سيُحذف ملفك ورقمك وبريدك وإعلاناتك وصورك، وتبقى الرسائل التي أرسلتها لدى الطرف الآخر دون اسمك. لا يمكن التراجع عن ذلك.' },
  // ---- appearance ----
  apTitle: { en: 'Appearance', ar: 'المظهر' },
  apLight: { en: 'Light', ar: 'فاتح' },
  apDark: { en: 'Dark', ar: 'داكن' },
  apSystem: { en: 'System', ar: 'حسب الجهاز' },
  // ---- the buyer's window / post page after the sale ----
  bYouBought: { en: 'You bought this', ar: 'اشتريت هذا' },
  bDenyPending: { en: 'We will review it. The ratings stay until then.', ar: 'سنراجع الأمر، وتبقى التقييمات حتى ذلك الحين.' },
  // ---- Admin ----
  adDenyTitle: { en: '"I didn\'t buy this" to review', ar: 'طلبات "لم أشترِ هذا" للمراجعة' },
  adDenyText: { en: 'The buyer says they did not buy "{t}". The seller already rated them.', ar: 'يقول المشتري إنه لم يشترِ "{t}"، وقد قيّمه البائع.' },
  adDenyRemove: { en: 'Remove the buyer and ratings', ar: 'إزالة المشتري والتقييمات' },
  adDenyKeep: { en: 'Keep', ar: 'إبقاء' },
  adDenyNone: { en: 'Nothing to review.', ar: 'لا شيء للمراجعة.' },
  adUsage: { en: 'Space used (free plan)', ar: 'المساحة المستخدمة (الخطة المجانية)' },
  adUsageDb: { en: 'Database: {u} of {l}', ar: 'قاعدة البيانات: {u} من {l}' },
  adUsageFiles: { en: 'Photos: {u} of {l}', ar: 'الصور: {u} من {l}' },
  adUsageWarn: { en: 'More than 70% is used. Think about removing old photos or a bigger plan.', ar: 'تم استخدام أكثر من 70%. فكّر في حذف صور قديمة أو خطة أكبر.' },
  adOldReports: { en: 'Older than 12 hours', ar: 'أقدم من 12 ساعة' },
  // ---- legal links ----
  lgPrivacy: { en: 'Privacy Policy', ar: 'سياسة الخصوصية' },
  lgTerms: { en: 'Terms of Use', ar: 'شروط الاستخدام' },
  lgAgreeSignup: { en: 'Before creating your account, please read:', ar: 'قبل إنشاء حسابك، يرجى قراءة:' },
} satisfies Record<string, L10n>;
