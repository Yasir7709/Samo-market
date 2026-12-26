/**
 * Terms of Use (written by hand in both languages, exactly as approved). When the text changes, change
 * TERMS_VERSION: everyone is asked to accept the new version. The Arabic text applies if the two differ.
 */
import type { Lang } from './data/types';

export const TERMS_VERSION = '2026-12-26-v3';

export type TermsDoc = { title: string; updated: string; intro: string; sections: { h: string; items: string[] }[] };

export const TERMS: Record<Lang, TermsDoc> = {
  ar: {
    title: 'شروط الاستخدام',
    updated: 'آخر تحديث: 26 ديسمبر 2026 (الإصدار 3)',
    intro: 'مرحبًا بك في سوق القرية. باستخدامك للتطبيق فإنك توافق على هذه الشروط.',
    sections: [
      { h: '1. عن التطبيق', items: [
        'سوق القرية منصة إعلانات مبوبة تتيح للأفراد عرض السلع الجديدة والمستعملة والتواصل مباشرة للبيع والشراء.',
        'التطبيق مستقل، وليس تابعًا لأي شركة أو جهة عمل أو مجمع سكني أو جهة حكومية، ولا ممولًا أو معتمدًا منها.',
        'يخدم التطبيق أملج والوجه والمناطق المجاورة الموضحة فيه، وهو متاح لعموم الناس وليس مخصصًا لموقع أو مجتمع بعينه.',
        'يجب أن يكون عمرك 18 سنة أو أكثر.',
      ] },
      { h: '2. دور التطبيق', items: [
        'يوفر التطبيق مساحة لنشر الإعلانات وتبادل الرسائل فقط، وليس طرفًا في أي بيع أو شراء أو اتفاق بين المستخدمين.',
        'لا نضمن ملكية السلع أو جودتها أو مطابقتها للوصف، ولا هوية المستخدمين أو مصداقيتهم.',
        'لا يستلم التطبيق أموال البيع بين المستخدمين ولا يحولها. يتم الدفع والتسليم مباشرة بين البائع والمشتري.',
      ] },
      { h: '3. مسؤولياتك', items: [
        'تستخدم الحساب نفسه للبيع والشراء، وأنت مسؤول عن حسابك وإعلاناتك ورسائلك.',
        'صف حالة السلعة بصدق، واستخدم صورك الخاصة، وتعامل باحترام.',
        'يُمنع الاحتيال والتحرش والإساءة وانتحال الشخصية والرسائل المزعجة والإعلانات المضللة.',
        'يُمنع ممارسة نشاط تجاري دون التراخيص النظامية اللازمة.',
        'لا نتسامح مع المحتوى المسيء أو الجنسي أو التحريضي أو التهديدي ولا مع المستخدمين المسيئين.',
        'يبقى إعلانك وصورك ملكًا لك. وبنشرها تمنح التطبيق إذنًا بحفظها وعرضها وتغيير حجم صورها وترجمتها لتشغيل الخدمة فقط، وينتهي هذا الإذن عند حذفها.',
      ] },
      { h: '4. السلامة', items: [
        'التقِ بالطرف الآخر في مكان عام وآمن.',
        'افحص السلعة وتأكد من حالتها قبل الدفع.',
        'لا ترسل أي مبلغ مقدمًا، ولا تشارك بياناتك البنكية أو رموز التحقق.',
        'أبلغ عن أي إعلان أو سلوك مشبوه من خلال زر الإبلاغ، ويمكنك حظر أي مستخدم يزعجك.',
      ] },
      { h: '5. الممنوعات', items: [
        'الأسلحة والذخائر، والأدوات الحادة الخطرة، ولا يشمل ذلك أدوات المطبخ المنزلية المعتادة.',
        'الكحول والمخدرات والمواد الخاضعة للرقابة.',
        'الأدوية والمنتجات الطبية الخاضعة للتنظيم.',
        'المسروقات والسلع مجهولة المصدر.',
        'ممتلكات الشركات وجهات العمل ومعداتها وزيها الرسمي.',
        'الهويات وتصاريح الدخول والوثائق الرسمية.',
        'شرائح الاتصال والأرقام والحسابات المسجلة.',
        'أي سلعة أو خدمة أخرى تمنعها أنظمة المملكة العربية السعودية.',
      ] },
      { h: '6. الإبلاغ وإدارة المحتوى', items: [
        'يجوز لنا إخفاء أو حذف أي إعلان، أو تنبيه الحساب أو إيقافه، عند مخالفة هذه الشروط أو وجود خطر على المستخدمين.',
        'نوضح لك السبب متى أمكن، ويمكنك طلب مراجعة القرار.',
        'نتعاون مع الجهات المختصة في المملكة عند وجود طلب نظامي.',
        'نسعى إلى مراجعة البلاغات خلال 24 ساعة.',
      ] },
      { h: '7. حدود المسؤولية', items: [
        'يُقدَّم التطبيق كما هو، وقد يتوقف أو تحدث فيه أخطاء تقنية.',
        'في الحدود التي يسمح بها النظام، لا يتحمل مشغّل التطبيق المسؤولية عن الخسائر أو النزاعات أو الأضرار الناتجة عن التعاملات بين المستخدمين.',
        'لا يؤثر أي بند هنا على الحقوق التي يكفلها لك النظام.',
      ] },
      { h: '8. الحساب والتعديلات والتواصل', items: [
        'يمكنك حذف حسابك في أي وقت من داخل التطبيق.',
        'قد نحدّث هذه الشروط، وسنبلغك داخل التطبيق بالتغييرات المهمة قبل العمل بها.',
        'تخضع هذه الشروط لأنظمة المملكة العربية السعودية، ويُعتمد النص العربي عند الاختلاف.',
        'للتواصل: افتح تذكرة من صفحة "تواصل معنا" أو راسلنا على villagemarket.help@gmail.com',
      ] },
    ],
  },
  en: {
    title: 'Terms of Use',
    updated: 'Last updated: 26 December 2026 (version 3)',
    intro: 'Welcome to Village Marketplace. By using the app, you agree to these terms.',
    sections: [
      { h: '1. About the app', items: [
        'Village Marketplace is a classifieds platform where individuals list new and used items and contact each other directly to buy and sell.',
        'The app is independent. It is not owned, sponsored or endorsed by, or affiliated with, any company, employer, residential compound or government entity.',
        'It serves Umluj, Al Wajh and the nearby areas shown in the app. It is open to the public and not limited to one site or community.',
        'You must be 18 or older.',
      ] },
      { h: '2. Our role', items: [
        'The app only provides a space for posts and messages. It is not a party to any sale, purchase or agreement between users.',
        'We do not guarantee the ownership, quality or description of items, or the identity or reliability of users.',
        'The app does not receive or transfer money for sales between users. Payment and handover happen directly between the buyer and seller.',
      ] },
      { h: '3. Your responsibilities', items: [
        'You use the same account to buy and sell. You are responsible for your account, posts and messages.',
        'Describe the item honestly, use your own photos and treat others with respect.',
        'Fraud, harassment, abuse, impersonation, spam and misleading posts are not allowed.',
        'Running a business without the required licences is not allowed.',
        'We do not tolerate offensive, sexual, hateful or threatening content or abusive users.',
        'Your posts and photos stay yours. By posting, you give the app permission to store, display, resize and translate them only to run the service. This permission ends when they are deleted.',
      ] },
      { h: '4. Safety', items: [
        'Meet in a safe public place.',
        'Check the item before you pay.',
        'Never send money in advance or share bank details or verification codes.',
        'Report suspicious posts or behaviour with the report button. You can also block any user who bothers you.',
      ] },
      { h: '5. Not allowed', items: [
        'Weapons, ammunition and dangerous sharp objects. Normal household kitchen tools are allowed.',
        'Alcohol, drugs and controlled substances.',
        'Medicines and regulated medical products.',
        'Stolen items or items of unknown origin.',
        'Company or employer property, equipment and uniforms.',
        'ID cards, access passes and official documents.',
        'SIM cards and registered numbers or accounts.',
        'Anything else prohibited by the laws of Saudi Arabia.',
      ] },
      { h: '6. Reports and moderation', items: [
        'We may hide or remove a post, or warn or suspend an account, if these terms are broken or users are at risk.',
        'We explain the reason when possible, and you can ask us to review the decision.',
        'We cooperate with the competent authorities in Saudi Arabia when there is a lawful request.',
        'We aim to review reports within 24 hours.',
      ] },
      { h: '7. Limits of responsibility', items: [
        'The app is provided as it is. It may stop or have technical errors.',
        'As far as the law allows, the app operator is not responsible for losses, disputes or damage resulting from dealings between users.',
        'Nothing here affects the rights the law gives you.',
      ] },
      { h: '8. Account, changes and contact', items: [
        'You can delete your account in the app at any time.',
        'We may update these terms. We will tell you in the app about important changes before they start.',
        'These terms follow the laws of Saudi Arabia. If the texts differ, the Arabic version applies.',
        'Contact: open a ticket from "Contact us" or email villagemarket.help@gmail.com',
      ] },
    ],
  },
};

/** The not-allowed list (Help, posting and the "Illegal item" report reason): the same items as section 5. */
export const NOT_ALLOWED_LIST: { en: string; ar: string }[] = TERMS.en.sections[4].items.map((en, i) => ({ en, ar: TERMS.ar.sections[4].items[i] }));
