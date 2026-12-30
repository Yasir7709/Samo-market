// Makes the Supabase email templates (supabase/emails) and the small website (web/site) from the app's own texts.
// Run: node scripts/make-emails-site.js
// Pictures: web/site/logo.png = the email logo (logo-email.png, also used on the website), web/site/favicon.png = from app-icon.png.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const root = path.join(__dirname, '..');
const load = (rel) => {
  const src = fs.readFileSync(path.join(root, rel), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 } }).outputText;
  const m = { exports: {} };
  new Function('module', 'exports', 'require', js)(m, m.exports, () => ({}));
  return m.exports;
};
const { TERMS } = load('src/terms.ts');
const { PRIVACY } = load('src/privacy.ts');
// The website version of the app: its address and the App Store app come from src/config/server.ts (the one place).
const { WEB_APP_URL, IOS_APP_STORE_ID } = load('src/config/server.ts');
const APP_PATH = new URL(WEB_APP_URL).pathname; // "/village-marketplace/app/"
const SITE_PATH = APP_PATH.replace(/[^/]+\/$/, ''); // "/village-marketplace/"
const STORE_URL = `https://apps.apple.com/app/id${IOS_APP_STORE_ID}`;
const SITE = 'https://yasir7709.github.io/village-marketplace/';
const LOGO = SITE + 'logo.png';
const OLIVE = '#5C6B3C';
const HELP = 'villagemarket.help@gmail.com';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------- emails
// Supabase fills {{ .Token }} (the 6-digit code), {{ .Data.lang }} (language saved at sign-up) and {{ .NewEmail }}.
const TYPES = {
  'confirm-signup': {
    subject: { en: 'Your Village Marketplace code', ar: 'رمز سوق القرية' },
    en: 'Enter this code in the app to confirm your email and finish creating your account.',
    ar: 'أدخل هذا الرمز في التطبيق لتأكيد بريدك وإكمال إنشاء حسابك.',
  },
  'reset-password': {
    subject: { en: 'Your code to choose a new password', ar: 'رمز اختيار كلمة مرور جديدة' },
    en: 'Enter this code in the app to choose a new password.',
    ar: 'أدخل هذا الرمز في التطبيق لاختيار كلمة مرور جديدة.',
  },
  'change-email': {
    subject: { en: 'Confirm your new email', ar: 'تأكيد بريدك الجديد' },
    en: 'Enter this code in the app to confirm {{ .NewEmail }} as your new email.',
    ar: 'أدخل هذا الرمز في التطبيق لتأكيد {{ .NewEmail }} بريدًا جديدًا لك.',
  },
  'magic-link': {
    subject: { en: 'Your Village Marketplace login code', ar: 'رمز الدخول إلى سوق القرية' },
    en: 'Enter this code in the app to log in.',
    ar: 'أدخل هذا الرمز في التطبيق لتسجيل الدخول.',
  },
  'invite-user': {
    subject: { en: 'You are invited to Village Marketplace', ar: 'دعوة إلى سوق القرية' },
    en: 'Enter this code in the app to accept the invitation.',
    ar: 'أدخل هذا الرمز في التطبيق لقبول الدعوة.',
  },
  reauthentication: {
    subject: { en: 'Your confirmation code', ar: 'رمز التأكيد' },
    en: 'Enter this code in the app to confirm it is you.',
    ar: 'أدخل هذا الرمز في التطبيق للتأكد من أنه أنت.',
  },
};
// Security notices (no code): Supabase → Authentication → Emails → Security → "Password changed" and "Email address changed".
// Supabase fills {{ .Email }} (and {{ .OldEmail }} for an email change). These two always show both languages.
const NOTICES = {
  'password-changed': {
    subject: { en: 'Your Village Marketplace password was changed', ar: 'تم تغيير كلمة مرور سوق القرية' },
    en: 'The password of your Village Marketplace account <span dir="ltr">{{ .Email }}</span> was changed.',
    ar: 'تم تغيير كلمة مرور حسابك في سوق القرية <span dir="ltr">{{ .Email }}</span>.',
  },
  'email-changed': {
    subject: { en: 'Your Village Marketplace email was changed', ar: 'تم تغيير بريد حسابك في سوق القرية' },
    en: 'The email of your Village Marketplace account was changed from <span dir="ltr">{{ .OldEmail }}</span> to <span dir="ltr">{{ .Email }}</span>.',
    ar: 'تم تغيير بريد حسابك في سوق القرية من <span dir="ltr">{{ .OldEmail }}</span> إلى <span dir="ltr">{{ .Email }}</span>.',
  },
};
const NOTICE = {
  en: 'If this was not you, reset your password in the app and write to us.',
  ar: 'إذا لم تكن أنت، فأعد تعيين كلمة المرور في التطبيق وراسلنا.',
};
const COMMON = {
  en: { expires: 'This code expires in 10 minutes.', ignore: 'If you did not ask for this, ignore this email. Never share this code.', help: 'Help:' },
  ar: { expires: 'تنتهي صلاحية هذا الرمز خلال 10 دقائق.', ignore: 'إذا لم تطلب ذلك فتجاهل هذه الرسالة، ولا تشارك هذا الرمز مع أحد أبدًا.', help: 'للمساعدة:' },
};
function block(lang, text) {
  const ar = lang === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const align = ar ? 'right' : 'left';
  const font = ar ? "Tahoma, 'Segoe UI', Arial, sans-serif" : "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
  return `
              <tr><td dir="${dir}" style="padding:0 24px 8px 24px;text-align:${align};font-family:${font};font-size:16px;line-height:24px;color:#1F2319;">${text}</td></tr>
              <tr><td align="center" style="padding:16px 32px 8px 32px;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td class="code" style="background:#EDF0E2;border:1px solid #C9D3AE;border-radius:12px;padding:14px 22px;font-family:'Courier New',Courier,monospace;font-size:34px;line-height:40px;font-weight:bold;letter-spacing:8px;color:${OLIVE};direction:ltr;">{{ .Token }}</td></tr></table>
              </td></tr>
              <tr><td dir="${dir}" style="padding:8px 24px 4px 24px;text-align:${align};font-family:${font};font-size:14px;line-height:21px;color:#62665A;">${COMMON[lang].expires}</td></tr>
              <tr><td dir="${dir}" style="padding:4px 24px 18px 24px;text-align:${align};font-family:${font};font-size:14px;line-height:21px;color:#62665A;">${COMMON[lang].ignore}</td></tr>`;
}
// A notice: what changed, and "If this was not you…" (no code).
function noticeBlock(lang, text) {
  const ar = lang === 'ar';
  const dir = ar ? 'rtl' : 'ltr';
  const align = ar ? 'right' : 'left';
  const font = ar ? "Tahoma, 'Segoe UI', Arial, sans-serif" : "-apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
  return `
              <tr><td dir="${dir}" style="padding:0 24px 10px 24px;text-align:${align};font-family:${font};font-size:16px;line-height:24px;color:#1F2319;">${text}</td></tr>
              <tr><td dir="${dir}" style="padding:4px 24px 18px 24px;text-align:${align};font-family:${font};font-size:15px;line-height:22px;font-weight:bold;color:#1F2319;">${NOTICE[lang]}</td></tr>`;
}
const DIVIDER = `
              <tr><td style="padding:0 32px;"><div style="height:1px;background:#E6E8E0;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>
              <tr><td style="height:12px;line-height:12px;font-size:1px;">&nbsp;</td></tr>`;
function email(t) {
  const both = `${block('ar', t.ar)}
              <tr><td style="padding:0 32px;"><div style="height:1px;background:#E6E8E0;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>
              <tr><td style="height:12px;line-height:12px;font-size:1px;">&nbsp;</td></tr>${block('en', t.en)}`;
  return `<!DOCTYPE html>
<html lang="ar">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Village Marketplace | سوق القرية</title>
  <style>
    @media (prefers-color-scheme: dark) {
      body, .page { background:#121410 !important; }
      .card { background:#1C1F19 !important; border-color:#2E3229 !important; }
      .card td { color:#F1F3EC !important; }
      .code { background:#2A3120 !important; border-color:#5C6B3C !important; color:#A9BC7C !important; }
      .muted { color:#A9AE9F !important; }
    }
    @media only screen and (max-width: 520px) { .card { width:100% !important; } }
  </style>
</head>
<body style="margin:0;padding:0;background:#F4F5F1;">
  <table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F4F5F1;">
    <tr><td align="center" style="padding:24px 12px;">
      <!--[if mso]><table role="presentation" width="480" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:480px;background:#FFFFFF;border:1px solid #E6E8E0;border-radius:16px;">
        <tr><td align="center" style="padding:28px 32px 12px 32px;">
          <img src="${LOGO}" width="64" height="64" alt="Village Marketplace | سوق القرية" style="display:block;width:64px;height:64px;border:0;border-radius:14px;font-family:Arial,sans-serif;font-size:14px;font-weight:bold;color:${OLIVE};">
        </td></tr>
        <tr><td align="center" style="padding:0 32px 18px 32px;font-family:Tahoma,Arial,sans-serif;font-size:18px;line-height:26px;font-weight:bold;color:${OLIVE};">سوق القرية | Village Marketplace</td></tr>
${t.notice ? noticeBlock('ar', t.ar) + DIVIDER + noticeBlock('en', t.en) : `{{ if .Data.lang }}{{ if eq .Data.lang "en" }}${block('en', t.en)}{{ else }}${block('ar', t.ar)}{{ end }}{{ else }}${both}{{ end }}`}
        <tr><td class="muted" align="center" style="padding:6px 24px 26px 24px;font-family:Tahoma,Arial,sans-serif;font-size:13px;line-height:20px;color:#62665A;">${COMMON.ar.help} / ${COMMON.en.help}<br>${HELP}</td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>
`;
}
const emailDir = path.join(root, 'supabase', 'emails');
fs.mkdirSync(emailDir, { recursive: true });
let subjects = '# Supabase email templates\n\nPaste each file in Supabase → Authentication → Emails → Templates → the matching template → "Message body" (Source). Subject lines (Supabase has one subject per template, so both languages are in it):\n\n| Template in Supabase | File | Subject |\n|---|---|---|\n';
const names = { 'confirm-signup': 'Confirm sign up', 'reset-password': 'Reset password', 'change-email': 'Change email address', 'magic-link': 'Magic link', 'invite-user': 'Invite user', reauthentication: 'Reauthentication', 'password-changed': 'Security → Password changed', 'email-changed': 'Security → Email address changed' };
for (const [k, t] of [...Object.entries(TYPES), ...Object.entries(NOTICES).map(([k, t]) => [k, { ...t, notice: true }])]) {
  fs.writeFileSync(path.join(emailDir, `${k}.html`), email(t));
  subjects += `| ${names[k]} | ${k}.html | ${t.subject.ar} · ${t.subject.en} |\n`;
}
subjects += '\nThe two Security notices (no code) are sent after the change. Turn each one on in Supabase → Authentication → Emails → Security, then paste the file and the subject. They always show both languages.\n';
fs.writeFileSync(path.join(emailDir, 'SUBJECTS.md'), subjects);

// ---------------------------------------------------------------- website (GitHub Pages): Home, Privacy, Terms, Support, Delete account
const siteDir = path.join(root, 'web', 'site');
fs.mkdirSync(siteDir, { recursive: true });
const page = (title, body, head) => `<!DOCTYPE html>
<html lang="ar">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(title)} · Village Marketplace | سوق القرية</title>
<link rel="icon" href="favicon.png">
<style>
  :root { --bg:#FFFFFF; --card:#F4F5F1; --line:#E6E8E0; --ink:#1F2319; --sub:#62665A; --olive:#5C6B3C; }
  @media (prefers-color-scheme: dark) { :root { --bg:#121410; --card:#1C1F19; --line:#2E3229; --ink:#F1F3EC; --sub:#A9AE9F; --olive:#A9BC7C; } }
  body { margin:0; background:var(--bg); color:var(--ink); font-family:-apple-system, 'Segoe UI', Tahoma, Arial, sans-serif; line-height:1.6; }
  header { display:flex; align-items:center; gap:12px; padding:16px 20px; border-bottom:1px solid var(--line); }
  header img { width:40px; height:40px; border-radius:10px; }
  header a { color:var(--ink); text-decoration:none; font-weight:700; }
  nav { display:flex; flex-wrap:wrap; gap:14px; padding:10px 20px; border-bottom:1px solid var(--line); }
  nav a { color:var(--olive); text-decoration:none; font-weight:600; }
  main { max-width:760px; margin:0 auto; padding:20px; }
  .col { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:18px 20px; margin-bottom:18px; }
  h1 { font-size:24px; margin:0 0 6px 0; } h2 { font-size:17px; margin:18px 0 4px 0; }
  .sub { color:var(--sub); font-size:14px; } a { color:var(--olive); }
  [dir=rtl] { text-align:right; } [dir=ltr] { text-align:left; }
  .btns { display:flex; flex-wrap:wrap; gap:10px; margin:14px 0 4px 0; }
  .btn { display:inline-flex; align-items:center; justify-content:center; min-height:48px; padding:0 20px; border-radius:12px; font-weight:700; font-size:16px; text-decoration:none; }
  .btn.main { background:#2C3E24; color:#FFFFFF; } .btn.store { background:var(--bg); color:var(--ink); border:1px solid var(--line); }
  @media (prefers-color-scheme: dark) { .btn.main { background:#A9BC7C; color:#121410; } }
</style>${head ?? ''}
</head>
<body>
<header><img src="logo.png" alt=""><a href="index.html">سوق القرية | Village Marketplace</a></header>
<nav><a href="index.html">الرئيسية · Home</a><a href="privacy.html">الخصوصية · Privacy</a><a href="terms.html">الشروط · Terms</a><a href="support.html">الدعم · Support</a><a href="delete-account.html">حذف الحساب · Delete account</a></nav>
<main>
${body}
</main>
</body>
</html>
`;
const both = (ar, en) => `<section class="col" dir="rtl" lang="ar">${ar}</section>\n<section class="col" dir="ltr" lang="en">${en}</section>`;
// Home: "Open Village Marketplace" (the website version, app/) and "Download on the App Store". iPhone Safari also
// shows Apple's own Smart App Banner for the App Store app.
const smartBanner = `\n<meta name="apple-itunes-app" content="app-id=${IOS_APP_STORE_ID}">`;
fs.writeFileSync(path.join(siteDir, 'index.html'), page('Home', both(
  `<h1>سوق القرية</h1><p>سوق لبيع وشراء الأغراض الجديدة والمستعملة بين الجيران في أملج والوجه والمناطق المجاورة. التواصل عبر محادثات التطبيق فقط، والدفع والتسليم مباشرة بين البائع والمشتري.</p><div class="btns"><a class="btn main" href="app/">افتح سوق القرية</a><a class="btn store" href="${STORE_URL}">حمّله من App Store</a></div><p class="sub">يعمل في متصفح الجوال والكمبيوتر، أو حمّل تطبيق الآيفون من App Store.</p>`,
  `<h1>Village Marketplace</h1><p>A marketplace to buy and sell new and used items between neighbours in Umluj, Al Wajh and nearby areas. Contact is through the app chat only; payment and pickup happen directly between buyer and seller.</p><div class="btns"><a class="btn main" href="app/">Open Village Marketplace</a><a class="btn store" href="${STORE_URL}">Download on the App Store</a></div><p class="sub">Works in your phone or computer browser, or get the iPhone app on the App Store.</p>`), smartBanner));
const docHtml = (d) => `<h1>${esc(d.title)}</h1><p class="sub">${esc(d.updated)}</p>` + d.sections.map((x) => `<h2>${esc(x.h)}</h2><p>${esc(x.p).replace(HELP, `<a href="mailto:${HELP}">${HELP}</a>`)}</p>`).join('');
fs.writeFileSync(path.join(siteDir, 'privacy.html'), page('Privacy', both(docHtml(PRIVACY.ar), docHtml(PRIVACY.en))));
const termsHtml = (d) => `<h1>${esc(d.title)}</h1><p class="sub">${esc(d.updated)}</p><p>${esc(d.intro)}</p>` + d.sections.map((x) => `<h2>${esc(x.h)}</h2><ul>${x.items.map((i) => `<li>${esc(i).replace(HELP, `<a href="mailto:${HELP}">${HELP}</a>`)}</li>`).join('')}</ul>`).join('');
fs.writeFileSync(path.join(siteDir, 'terms.html'), page('Terms', both(termsHtml(TERMS.ar), termsHtml(TERMS.en))));
fs.writeFileSync(path.join(siteDir, 'support.html'), page('Support', both(
  `<h1>الدعم</h1><p>راسلنا على <a href="mailto:${HELP}">${HELP}</a>، أو افتح تذكرة من داخل التطبيق: أنا ← تواصل معنا.</p><p>للإبلاغ عن إعلان أو مستخدم: اضغط "إبلاغ" في الإعلان أو الملف الشخصي أو المحادثة. نسعى إلى مراجعة البلاغات خلال 24 ساعة.</p>`,
  `<h1>Support</h1><p>Write to <a href="mailto:${HELP}">${HELP}</a>, or open a ticket in the app: Me → Contact us.</p><p>To report a post or a user, tap "Report" on the post, profile or chat. We aim to review reports within 24 hours.</p>`)));
fs.writeFileSync(path.join(siteDir, 'delete-account.html'), page('Delete account', both(
  `<h1>كيف تحذف حسابك</h1><ol><li>افتح التطبيق وسجّل الدخول.</li><li>اضغط "أنا" في الأسفل.</li><li>اضغط "حذف الحساب" ثم أكّد.</li></ol><p>نحذف ملفك ورقمك وبريدك وإعلاناتك وصورك، وتبقى الرسائل التي أرسلتها لدى الطرف الآخر دون اسمك. إذا سجلت عبر Apple نلغي ربط Apple أيضًا.</p><p>لا تستطيع الدخول؟ راسلنا من بريد حسابك على <a href="mailto:${HELP}">${HELP}</a> وسنحذفه لك.</p>`,
  `<h1>How to delete your account</h1><ol><li>Open the app and log in.</li><li>Tap "Me" at the bottom.</li><li>Tap "Delete account" and confirm.</li></ol><p>We delete your profile, phone number, email, posts and photos. Messages you sent stay with the other person without your name. If you signed in with Apple, the Apple sign-in is cancelled too.</p><p>Can't log in? Write to <a href="mailto:${HELP}">${HELP}</a> from your account's email and we will delete it for you.</p>`)));
fs.writeFileSync(path.join(siteDir, '.nojekyll'), '');
// 404.html (GitHub Pages shows it for any address that does not exist): an address inside the app's folder (for example
// after refreshing, or an old link) goes back to the app with the same ?… and #… parts; anything else gets a short page.
const notFound = `<script>
(function () {
  var app = ${JSON.stringify(APP_PATH)};
  var p = location.pathname;
  if (p === app.slice(0, -1) || p.indexOf(app) === 0) location.replace(app + location.search + location.hash);
})();
</script>`;
fs.writeFileSync(path.join(siteDir, '404.html'), page('Not found', both(
  `<h1>الصفحة غير موجودة</h1><p>لم نجد هذه الصفحة.</p><div class="btns"><a class="btn main" href="${APP_PATH}">افتح سوق القرية</a></div>`,
  `<h1>Page not found</h1><p>We could not find this page.</p><div class="btns"><a class="btn main" href="${APP_PATH}">Open Village Marketplace</a></div>`), notFound)
  // The 404 page can open at any depth: its links and pictures use the full folder.
  .replace(/(href|src)="(index|privacy|terms|support|delete-account)\.html"/g, `$1="${SITE_PATH}$2.html"`)
  .replace(/(href|src)="(logo|favicon)\.png"/g, `$1="${SITE_PATH}$2.png"`));
console.log('emails:', Object.keys(TYPES).length + Object.keys(NOTICES).length, '· site pages: 6 (with 404.html)');
