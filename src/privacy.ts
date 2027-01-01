/**
 * Privacy Policy, exactly as approved (26 December 2026, updated 1 January 2027 for the website), with headings.
 * The Arabic text applies if the two differ. The website's privacy page is made from this file (scripts/make-emails-site.js).
 */
import type { Lang } from './data/types';

export type PrivacyDoc = { title: string; updated: string; sections: { h: string; p: string }[] };

export const PRIVACY: Record<Lang, PrivacyDoc> = {
  en: {
    title: 'Privacy Policy',
    updated: 'Last updated: 1 January 2027',
    sections: [
      { h: '1. Who we are', p: 'Village Marketplace is run by the developer named on the app\'s store page, in Saudi Arabia. The app is meant for people living in or visiting the areas shown in the app, in Saudi Arabia. Contact: support@villagemarketsa.com' },
      { h: '2. What we collect', p: 'Your first name, email, area and language, and your phone number if you choose to add it; a profile photo if you choose to add one; your posts, photos, chats, offers, holds, sales, prices, ratings, saved items, reports and support tickets; a code for notifications if you allow them; and the app version, phone model and system version when you open a ticket. If you use Apple or Google to sign in, we receive your name and email from them. We do not collect your GPS location and we do not track you in other apps.' },
      { h: '3. How we use it', p: 'To run your account, show posts, deliver messages and notifications, translate text, keep users safe, answer you and meet legal duties. We use your data because it is needed to give you the service you asked for; with your consent for the optional things (phone number, profile photo, notifications and translation); and to keep users safe and meet legal duties. We do not sell your data or show ads based on it.' },
      { h: '4. Who can see it', p: 'Visitors and users see your posts, first name, profile photo, rating and number of items sold. Only you and the Admin can see your email, and your phone number if you added it. Chats are seen by the two people in them. The Admin can open a chat only after it is reported. The price of a sale is seen by the seller, the chosen buyer and the Admin.' },
      { h: '5. Companies that help us', p: 'Supabase stores the data in Germany. Apple and Google handle sign-in, and Apple delivers notifications. Brevo sends authentication emails through Supabase SMTP. We use Gmail for support correspondence. Microsoft translates posts and chats only if you turn translation on. They may use your data only to provide these services, and must protect it. Your data is therefore processed outside Saudi Arabia.' },
      { h: '6. How long we keep it', p: 'Until you delete it or your account. When you delete your account, we delete your profile, profile photo, phone number, email, posts and photos. Messages you sent stay with the other person without your name. If an account is suspended, we keep a protected code of its email, and phone if added, to stop it from returning. We may keep records that the law requires.' },
      { h: '7. Your rights', p: 'You can see and correct your data, get a copy, withdraw consent, turn off translation and notifications, and delete your account in Me > Delete account. You can also ask us to delete your account by writing to the address above from your account\'s email. You can also write to us, or complain to the Saudi Data and AI Authority (SDAIA). If you are outside Saudi Arabia, you can also complain to the data protection authority where you live.' },
      { h: '8. Age and safety', p: 'The app is for people aged 18 or older. We use secure connections and access rules, but no system is completely safe. On the website, your sign-in is kept in your browser\'s storage on your device until you log out.' },
      { h: '9. Changes', p: 'We will tell you in the app before important changes. The Arabic text applies if the two differ.' },
    ],
  },
  ar: {
    title: 'سياسة الخصوصية',
    updated: 'آخر تحديث: 1 يناير 2027',
    sections: [
      { h: '1. من نحن', p: 'يدير سوق القرية المطوّر المذكور اسمه في صفحة التطبيق في متجر التطبيقات، في المملكة العربية السعودية. والتطبيق مخصص لمن يسكنون في المناطق الظاهرة فيه أو يزورونها، في المملكة العربية السعودية. للتواصل: support@villagemarketsa.com' },
      { h: '2. ما نجمعه', p: 'اسمك الأول وبريدك ومنطقتك ولغتك، ورقم جوالك إذا اخترت إضافته، وصورة شخصية إذا اخترت إضافتها، وإعلاناتك وصورك ومحادثاتك وعروضك وحجوزاتك ومبيعاتك وأسعارها وتقييماتك والأغراض المحفوظة والبلاغات وتذاكر الدعم، ورمز الإشعارات إذا سمحت بها، وإصدار التطبيق ونوع الجوال وإصدار نظامه عند فتح تذكرة. إذا سجلت الدخول عبر Apple أو Google فنستلم منهما اسمك وبريدك. لا نجمع موقعك الجغرافي ولا نتتبعك في التطبيقات الأخرى.' },
      { h: '3. كيف نستخدمها', p: 'لتشغيل حسابك وعرض الإعلانات وإيصال الرسائل والإشعارات وترجمة النصوص وحماية المستخدمين والرد عليك والوفاء بالالتزامات النظامية. ونستخدم بياناتك لأنها لازمة لتقديم الخدمة التي طلبتها، وبموافقتك للأمور الاختيارية (رقم الجوال والصورة الشخصية والإشعارات والترجمة)، ولحماية المستخدمين والوفاء بالالتزامات النظامية. لا نبيع بياناتك ولا نعرض إعلانات مبنية عليها.' },
      { h: '4. من يراها', p: 'يرى الزوار والمستخدمون إعلاناتك واسمك الأول وصورتك الشخصية وتقييمك وعدد ما بعته. لا يرى بريدك، ورقم جوالك إذا أضفته، إلا أنت والمشرف. لا يرى المحادثة إلا طرفاها، ولا يفتحها المشرف إلا بعد الإبلاغ عنها. ويرى سعر البيع البائع والمشتري المحدد والمشرف.' },
      { h: '5. الجهات التي تساعدنا', p: 'تحفظ Supabase البيانات في ألمانيا، وتتولى Apple وGoogle تسجيل الدخول، وتوصل Apple الإشعارات. ترسل Brevo رسائل المصادقة عبر خدمة SMTP في Supabase، ونستخدم Gmail لمراسلات الدعم. وتترجم Microsoft الإعلانات والمحادثات فقط إذا فعّلت الترجمة. لا يحق لها استخدام بياناتك إلا لتقديم هذه الخدمات وعليها حمايتها. ولذلك تُعالج بياناتك خارج المملكة.' },
      { h: '6. مدة الاحتفاظ', p: 'حتى تحذفها أو تحذف حسابك. عند حذف الحساب نحذف ملفك وصورتك الشخصية ورقمك وبريدك وإعلاناتك وصورك، وتبقى الرسائل التي أرسلتها لدى الطرف الآخر دون اسمك. وإذا أُوقف حساب نحتفظ برمز محمي لبريده، ولرقمه إن وُجد، لمنع عودته. وقد نحتفظ بما يلزمنا به النظام.' },
      { h: '7. حقوقك', p: 'يمكنك الاطلاع على بياناتك وتصحيحها والحصول على نسخة منها وسحب موافقتك وإيقاف الترجمة والإشعارات وحذف حسابك من أنا > حذف الحساب. ويمكنك أيضًا طلب حذف حسابك بمراسلتنا من بريد حسابك على العنوان أعلاه. ويمكنك مراسلتنا أو تقديم شكوى إلى الهيئة السعودية للبيانات والذكاء الاصطناعي (سدايا). وإذا كنت خارج المملكة فيمكنك أيضًا تقديم شكوى إلى جهة حماية البيانات في البلد الذي تعيش فيه.' },
      { h: '8. العمر والأمان', p: 'التطبيق لمن أعمارهم 18 سنة أو أكثر. نستخدم اتصالًا آمنًا وقواعد وصول، لكن لا يوجد نظام آمن تمامًا. وعلى الموقع يُحفظ تسجيل دخولك في تخزين المتصفح على جهازك حتى تسجّل الخروج.' },
      { h: '9. التغييرات', p: 'سنبلغك داخل التطبيق قبل التغييرات المهمة، ويُعتمد النص العربي عند الاختلاف.' },
    ],
  },
};
