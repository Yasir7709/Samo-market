import type { L10n } from './data/types';

/** Text for the website version (written by hand in both languages). Same word rules as the app (see README). */
export const S14 = {
  webRefresh: { en: 'Refresh', ar: 'تحديث' },
  webPrevPhoto: { en: 'Previous photo', ar: 'الصورة السابقة' },
  webNextPhoto: { en: 'Next photo', ar: 'الصورة التالية' },
  webPhotoTooBig: { en: 'This photo is too big. Choose a photo under 20 MB.', ar: 'هذه الصورة كبيرة جدًا. اختر صورة أقل من 20 ميجابايت.' },
  webNotPhoto: { en: 'This file is not a photo. Choose a JPG or PNG photo.', ar: 'هذا الملف ليس صورة. اختر صورة بصيغة JPG أو PNG.' },
  webTooManyPhotos: { en: 'Only the first {n} photos were added.', ar: 'أُضيفت أول {n} صور فقط.' },
  webInstallTitle: { en: 'Add Village Marketplace to your Home screen', ar: 'أضف سوق القرية إلى الشاشة الرئيسية' },
  webInstallSub: { en: 'Open it like an app, in one tap.', ar: 'افتحه مثل التطبيق بضغطة واحدة.' },
  webInstallHow: { en: 'Open the browser menu, then tap "Add to Home screen".', ar: 'افتح قائمة المتصفح ثم اضغط «إضافة إلى الشاشة الرئيسية».' },
  webInstallBtn: { en: 'Add', ar: 'إضافة' },
  webLinkOld: { en: 'This link has expired or was already used. Ask for a new one.', ar: 'انتهت صلاحية هذا الرابط أو استُخدم من قبل. اطلب رابطًا جديدًا.' },
} satisfies Record<string, L10n>;
