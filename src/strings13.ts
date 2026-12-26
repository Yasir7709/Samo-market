import type { L10n } from './data/types';

/** Text for the password rules (written by hand in both languages). */
export const S13 = {
  pwPassword: { en: 'Password', ar: 'كلمة المرور' },
  pwConfirm: { en: 'Confirm password', ar: 'تأكيد كلمة المرور' },
  pwCurrent: { en: 'Current password', ar: 'كلمة المرور الحالية' },
  pwLen: { en: '8 characters or more', ar: '8 أحرف أو أكثر' },
  pwUpper: { en: 'One capital letter', ar: 'حرف إنجليزي كبير' },
  pwLower: { en: 'One small letter', ar: 'حرف إنجليزي صغير' },
  pwDigit: { en: 'One number', ar: 'رقم واحد' },
  pwArabicDigits: { en: 'Please use the numbers 0-9.', ar: 'يرجى استخدام الأرقام 0-9.' },
  pwMismatch: { en: 'Passwords do not match.', ar: 'كلمتا المرور غير متطابقتين.' },
  pwSame: { en: 'This is your current password. Choose a different one.', ar: 'هذه كلمة مرورك الحالية. اختر كلمة مرور مختلفة.' },
  pwWeak: { en: 'Choose a stronger password: tick every line in the list.', ar: 'اختر كلمة مرور أقوى: أكمل كل سطر في القائمة.' },
  pwExpired: { en: 'This code or login has expired. Get a new code to continue.', ar: 'انتهت صلاحية الرمز أو تسجيل الدخول. اطلب رمزًا جديدًا للمتابعة.' },
  pwNewCode: { en: 'Send a new code', ar: 'إرسال رمز جديد' },
  pwWrongCurrent: { en: 'The current password is not right.', ar: 'كلمة المرور الحالية غير صحيحة.' },
  pwChange: { en: 'Change password', ar: 'تغيير كلمة المرور' },
  pwChanged: { en: 'Your password was changed.', ar: 'تم تغيير كلمة المرور.' },
  pwShow: { en: 'Show password', ar: 'إظهار كلمة المرور' },
  pwHide: { en: 'Hide password', ar: 'إخفاء كلمة المرور' },
  // Admin: visible posts that already have a word just added to the list.
  wFoundTitle: { en: 'Visible posts that already have “{w}”', ar: 'إعلانات ظاهرة تحتوي “{w}”' },
  wFoundNone: { en: 'No visible post has “{w}”.', ar: 'لا يوجد إعلان ظاهر يحتوي “{w}”.' },
  wFoundHint: { en: 'Old posts are not blocked: the seller can still sell, hold or remove them. Hide the ones that should not be seen.', ar: 'الإعلانات القديمة لا تُمنع: يستطيع البائع بيعها أو حجزها أو حذفها. أخفِ ما لا يجب أن يظهر.' },
  wHide: { en: 'Hide', ar: 'إخفاء' },
  wHidden: { en: 'Hidden', ar: 'مخفي' },
  wHideMsg: { en: 'Your post has a word that is not allowed in the app.', ar: 'إعلانك يحتوي كلمة غير مسموحة في التطبيق.' },
} satisfies Record<string, L10n>;
