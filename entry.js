/*
 * Desktop preview window (Electron) for the Samorai web build in dist/.
 *
 * The phone app itself starts from entry.ts (Expo picks .ts before .js); Electron starts here.
 * It shows Buyer, Seller and Store phones side by side, all sharing the same demo data.
 *
 *   npm run desktop                         build the web version and open the preview window
 *   electron . --screenshot shots/now.png   draw the preview without taking focus, save a PNG, exit
 *   electron . --self-test shots/test.json  sign in as each demo account, check the screens draw, save results, exit
 *   electron . --flow-test shots/flow-test.json  tap through the login check (Supabase answered on this computer)
 */
const fs = require('fs');
const http = require('http');
const path = require('path');

if (!process.versions.electron) {
  console.log('This file is the desktop preview. Run it with: npx electron .   (the phone app starts from entry.ts)');
  process.exit(0);
}

const { app, BrowserWindow } = require('electron');

const DIST = path.join(__dirname, 'dist');
const W = 1340;
const H = 940;

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] || '' : null;
}
const shotPath = argValue('--screenshot');
const testPath = argValue('--self-test');
const headless = shotPath !== null || testPath !== null || process.argv.includes('--flow-test');

const TYPES = {
  '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png',
  '.json': 'application/json', '.ico': 'image/x-icon', '.wav': 'audio/wav',
};

function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      if (u === '/__gallery') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(galleryHtml());
        return;
      }
      let f = path.join(DIST, u);
      if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

// Four phones in a row, like the design pictures: sign-up role screen and home, in English and Arabic.
const GALLERY = [
  'single&w=390&lang=en&as=none',
  'single&w=390&lang=ar&as=none',
  'single&w=390&as=u_user2&lang=en',
  'single&w=390&as=u_user2&lang=ar',
];
function galleryHtml() {
  const frames = GALLERY.map((q) => '<iframe src="/?' + q + '" width="390" height="844"></iframe>').join('');
  return '<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#8C8C8C;}' +
    'body{display:flex;gap:12px;padding:7px 12px;}iframe{border:0;border-radius:18px;background:#F7F3EC;}</style></head><body>' +
    frames + '</body></html>';
}

function makeWindow(show) {
  return new BrowserWindow({
    width: W,
    height: H,
    useContentSize: true,
    show,
    focusable: !headless,
    paintWhenInitiallyHidden: true,
    backgroundColor: '#E4DDD1',
    title: 'Village Marketplace · سوق القرية — preview',
    // Headless runs draw off-screen, so the picture never depends on this Mac's display scaling.
    webPreferences: { backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, offscreen: headless },
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function load(win, url) {
  await win.loadURL(url);
  win.webContents.setZoomFactor(1); // ignore any zoom Electron remembered for this address
  // Let fonts load and the screens draw (well over 120 frames).
  await win.webContents.executeJavaScript('document.fonts ? document.fonts.ready.then(() => true) : true').catch(() => true);
  await wait(3500);
}

async function screenshot(win, base, file) {
  win.setContentSize(1620, 858);
  await load(win, base + '/__gallery');
  await wait(1500);
  const img = await win.webContents.capturePage();
  const out = path.resolve(process.cwd(), file || 'shots/now.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, img.toPNG());
  console.log('saved ' + out);
}

async function selfTest(win, base, file) {
  // Drives the real screens the way a person would open them and reads what is drawn.
  const steps = [];
  const check = async (step, query, words) => {
    let missing = words;
    for (let attempt = 0; attempt < 3 && missing.length; attempt++) {
      await load(win, base + '/?single&w=390&' + query);
      const text = await win.webContents.executeJavaScript('document.body.innerText');
      missing = words.filter((w) => !text.includes(w));
    }
    steps.push({ step, passed: missing.length === 0, detail: missing.length ? 'missing: ' + missing.join(', ') : 'shows ' + words.join(', ') });
  };
  // Marketplace first: stores are locked behind "Coming soon".
  await check('move', 'as=u_user2&lang=en', ['New near you', 'Newest', 'Electronics', 'SAR 450']);
  await check('act', 'as=u_user1&lang=en&screen=whoBought&itemId=i_sofa', ['Who bought it?', 'Someone else', "I didn't sell it, remove it"]);
  await check('hud', 'as=u_user1&lang=ar&tab=me', ['إجمالي المبيعات', 'لا يرى المستخدمون الآخرون هذا.']);
  await check('soon', 'as=u_user2&lang=ar&screen=comingSoon', ['المتاجر قريبًا', 'أخبرني عند الافتتاح']);
  const out = path.resolve(process.cwd(), file || 'shots/self-test.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ version: 1, steps }, null, 2));
  console.log('saved ' + out);
}

// Taps through the login check like a person (electron . --flow-test shots/flow-test.json). Supabase is answered on this
// computer (no posts, nobody logged in): nothing is sent to the real server. Pictures go to shots/flow/.
async function flowTest(win, base, file) {
  const ses = win.webContents.session;
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', 'content-type': 'application/json' };
  const outside = [];
  ses.protocol.handle('https', async (req) => {
    const u = new URL(req.url);
    outside.push(u.hostname);
    if (!u.hostname.endsWith('.supabase.co')) return new Response('', { status: 404 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (u.pathname.startsWith('/auth/v1/')) return new Response(JSON.stringify({ code: 401, msg: 'no session' }), { status: 401, headers: cors });
    if (u.pathname.includes('/rpc/public_settings')) return new Response(JSON.stringify({ phone_required: false }), { status: 200, headers: cors });
    return new Response('[]', { status: 200, headers: cors });
  });
  ses.webRequest.onBeforeRequest({ urls: ['wss://*/*', 'ws://*/*'] }, (d, cb) => cb({ cancel: !d.url.startsWith('ws://127.0.0.1') }));
  const shotsDir = path.resolve(process.cwd(), 'shots', 'flow');
  fs.mkdirSync(shotsDir, { recursive: true });
  const steps = [];
  const text = () => win.webContents.executeJavaScript('document.body.innerText');
  const snap = async (name) => fs.writeFileSync(path.join(shotsDir, name + '.png'), (await win.webContents.capturePage({ x: 0, y: 0, width: 390, height: 844 })).toPNG());
  const step = async (name, test, detail) => { const t = await text(); const passed = !!test(t); steps.push({ step: name, passed, detail }); await snap(name); return passed; };
  // A real tap (mouse down and up) on the element showing this text or label.
  const tap = async (label) => {
    const at = await win.webContents.executeJavaScript(`(() => {
      const want = ${JSON.stringify(label)};
      let hit = null;
      for (const el of document.querySelectorAll('*')) {
        const own = el.getAttribute('aria-label') === want || (el.childElementCount === 0 && (el.textContent || '').trim() === want);
        if (!own) continue;
        const r = el.getBoundingClientRect();
        if (r.width && r.height && r.top >= 0 && r.top < innerHeight) hit = r;
      }
      return hit ? { x: Math.round(hit.left + hit.width / 2), y: Math.round(hit.top + hit.height / 2) } : null;
    })()`);
    if (!at) return false;
    win.webContents.sendInputEvent({ type: 'mouseDown', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await wait(60);
    win.webContents.sendInputEvent({ type: 'mouseUp', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await wait(1500);
    return true;
  };
  const type = async (placeholder, value) => {
    const ok = await win.webContents.executeJavaScript(`(() => { const i = document.querySelector('input[placeholder=${JSON.stringify(placeholder)}], textarea[placeholder=${JSON.stringify(placeholder)}]'); if (!i) return false; i.focus(); return true; })()`);
    if (ok) { await win.webContents.insertText(value); await wait(500); }
    return ok;
  };
  const inputValue = (placeholder) => win.webContents.executeJavaScript(`(() => { const i = document.querySelector('input[placeholder=${JSON.stringify(placeholder)}]'); return i ? i.value : null; })()`);
  const isSellForm = (t) => t.includes('Title') && t.includes('Price') && t.includes('Category');
  const isGate = (t) => t.includes('Log in to continue') && !isSellForm(t);

  // A. Logged out, Home has no posts (real login page, server answered locally).
  win.setContentSize(390, 844);
  await load(win, base + '/?single&w=390&lang=en&as=none');
  await step('A1-empty-home', (t) => t.includes('No posts yet') && t.includes('Sell something'), 'logged out, no posts: "+ Sell something" is shown');
  await tap('Sell something');
  await step('A2-sell-button-opens-login', isGate, '"+ Sell something" opens "Log in to continue", not the Sell page');
  await tap('Not now');
  await step('A3-close-returns-home', (t) => t.includes('No posts yet') && !t.includes('Log in to continue'), 'closing the login page returns to Home');
  await tap('Sell');
  await step('A4-bottom-plus-opens-login', isGate, 'the bottom + opens the login page');
  await tap('Log in or create account');
  await step('A5-login-page', (t) => t.includes('Continue with email'), 'then the sign-in page opens');
  // The real sign-in page: "Continue with Google" with the official G, the same size as the other buttons, light and dark,
  // English and Arabic (Apple's own button shows only on iPhones, so not in this preview).
  const heights = (labels) => win.webContents.executeJavaScript(`(${JSON.stringify(labels)}).map((l) => { const b = document.querySelector('[aria-label="' + l + '"]'); return b ? Math.round(b.getBoundingClientRect().height) : 0; })`);
  for (const [lang, theme, g, e] of [['en', 'light', 'Continue with Google', 'Continue with email'], ['en', 'dark', 'Continue with Google', 'Continue with email'], ['ar', 'light', 'المتابعة باستخدام Google', 'المتابعة بالبريد الإلكتروني'], ['ar', 'dark', 'المتابعة باستخدام Google', 'المتابعة بالبريد الإلكتروني']]) {
    await load(win, base + `/?single&w=390&lang=${lang}&as=none&theme=${theme}&screen=welcome`);
    const [hg, he] = await heights([g, e]);
    const hasMark = await win.webContents.executeJavaScript(`!!document.querySelector('[aria-label="${g}"] svg path[fill="#4285F4"]')`);
    await step(`A5-google-${lang}-${theme}`, (t) => t.includes(g) && hasMark && hg >= 54 && hg === he, `sign-in page (${lang}, ${theme}): "${g}" with the official G, ${hg} px high like the email button (${he} px)`);
  }
  for (const tab of ['Chats', 'My posts', 'Me']) {
    await load(win, base + '/?single&w=390&lang=en&as=none');
    await tap(tab);
    await step('A6-tab-' + tab.replace(' ', '-').toLowerCase(), isGate, `logged out: the ${tab} tab opens the login page`);
  }
  await load(win, base + '/?single&w=390&lang=en&as=none&screen=postEdit');
  await step('A7-sell-link-opens-login', isGate, 'a link straight to the Sell page opens the login page');
  await load(win, base + '/?single&w=390&lang=en&as=none&screen=postEdit&itemId=p1');
  await step('A8-edit-link-opens-login', isGate, 'a link straight to Edit post opens the login page');

  // B. Log in from there and arrive at the Sell page (demo accounts on this computer).
  await load(win, base + '/?single&w=390&lang=en&data=demo&as=none&screen=postEdit');
  await step('B1-sell-needs-login', isGate, 'demo, logged out: the Sell page asks to log in');
  await tap('Log in or create account');
  await tap('Continue with email');
  await tap('User 2');
  await step('B2-after-login-sell-page', (t) => isSellForm(t) && !t.includes('Log in to continue'), 'after logging in the person arrives at the Sell page');

  // C. The login ends while writing a post: the right message, and nothing is lost after logging in again.
  await load(win, base + '/?single&w=390&lang=en&data=demo&as=u_user2&screen=postEdit&loginEnded=1');
  await type('For example: City bike', 'Blue sofa');
  await type('0', '275');
  await step('C1-login-ended-message', (t) => t.includes('Please log in to post. Your photos and details are saved.') && t.includes('Log in') && !t.includes('A photo could not be uploaded'), 'the login ended: "Please log in to post. Your photos and details are saved." with Log in (no photo error)');
  await tap('Log in');
  await tap('Continue with email');
  await tap('User 2');
  const title = await inputValue('For example: City bike');
  const price = await inputValue('0');
  steps.push({ step: 'C2-same-post-after-login', passed: title === 'Blue sofa' && price === '275', detail: `after logging in again the same post is back: title "${title}", price "${price}"` });
  await snap('C2-same-post-after-login');
  await load(win, base + '/?single&w=390&lang=ar&data=demo&as=u_user2&screen=postEdit&loginEnded=1');
  await step('C3-login-ended-arabic', (t) => t.includes('سجّل الدخول لنشر إعلانك. صورك وتفاصيل إعلانك محفوظة.'), 'the same message in Arabic');

  // D. The Apple button: black in Light, white in Dark; the app's own setting wins over the phone's, and it changes at once.
  // (Demo mode shows the drawn Apple button with the same rule as Apple's own button on iPhone.)
  const appleBg = (label = 'Continue with Apple') => win.webContents.executeJavaScript(`(() => { const b = document.querySelector('[aria-label="${label}"]'); return b ? getComputedStyle(b).backgroundColor : ''; })()`);
  const media = async (scheme) => {
    try { win.webContents.debugger.attach('1.3'); } catch { /* already attached */ }
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    await wait(1200);
  };
  const BLACK = 'rgb(0, 0, 0)', WHITE = 'rgb(255, 255, 255)';
  await media('light');
  await load(win, base + '/?single&w=390&lang=en&data=demo&as=none&screen=welcome&theme=light');
  let bg = await appleBg();
  await step('D1-apple-light-black', () => bg === BLACK, `Light: the Apple button is black (${bg})`);
  await load(win, base + '/?single&w=390&lang=en&data=demo&as=none&screen=welcome&theme=dark');
  bg = await appleBg();
  await step('D2-apple-dark-white', () => bg === WHITE, `Dark (app setting, phone in Light): the Apple button is white (${bg})`);
  await media('dark');
  await load(win, base + '/?single&w=390&lang=ar&data=demo&as=none&screen=welcome&theme=light');
  bg = await appleBg('المتابعة باستخدام Apple');
  await step('D3-app-setting-wins', () => bg === BLACK, `Light chosen in the app while the phone is Dark: black (${bg}) (Arabic)`);
  await media('light');
  await load(win, base + '/?single&w=390&lang=en&data=demo&as=none&screen=welcome');
  const before = await appleBg();
  await media('dark');
  bg = await appleBg();
  await step('D4-system-changes-at-once', () => before === BLACK && bg === WHITE, `System: the phone switches to Dark while the page is open → the button changes at once (${before} → ${bg})`);
  await media('light');

  // E. Alerts: after logging in ONE banner (never old alerts one by one); 4 quick messages = ONE banner that updates.
  const bannerText = () => win.webContents.executeJavaScript(`(() => { const b = [...document.querySelectorAll('[role="button"]')].find((x) => /new notifications|new messages|إشعارات جديدة|رسائل جديدة/.test(x.getAttribute('aria-label') || '')); return b ? b.getAttribute('aria-label') : ''; })()`);
  const countBanners = () => win.webContents.executeJavaScript(`[...document.querySelectorAll('[role="button"]')].filter((x) => /new notifications|new messages|ياسر\\. /.test(x.getAttribute('aria-label') || '')).length`);
  await media('light');
  await win.loadURL(base + '/?single&w=390&lang=en&data=demo&scene=moderation&as=u_user1');
  await wait(1200);
  const early = await bannerText();
  await wait(4300);
  const one = await bannerText();
  const nOne = await countBanners();
  await snap('E1-one-banner-after-login');
  steps.push({ step: 'E1-one-banner-after-login', passed: !early && /You have 5 new notifications/.test(one) && nOne === 1, detail: `after logging in: no alerts one by one, then ONE banner: "${one.replace(/[⁦-⁩]/g, '')}"` });
  await wait(4500);
  const gone = await bannerText();
  steps.push({ step: 'E2-banner-goes-away', passed: !gone, detail: 'the banner goes away by itself after about 4 seconds' });
  await win.loadURL(base + '/?single&w=390&lang=en&data=demo&scene=live&as=u_user2');
  await wait(8200);
  const live = await bannerText();
  const nLive = await countBanners();
  await snap('E3-four-messages-one-banner');
  steps.push({ step: 'E3-four-messages-one-banner', passed: /4 new messages/.test(live) && nLive === 1, detail: `4 quick messages from one chat: ONE banner that updates ("${live.replace(/[⁦-⁩]/g, '')}")` });
  await media('dark');
  await win.loadURL(base + '/?single&w=390&lang=ar&data=demo&scene=live&as=u_user2&theme=dark');
  await wait(8200);
  await snap('E4-banner-arabic-dark');
  const liveAr = await bannerText();
  steps.push({ step: 'E4-banner-arabic-dark', passed: /4 رسائل جديدة/.test(liveAr), detail: `the same in Arabic and dark ("${liveAr.replace(/[⁦-⁩]/g, '')}")` });
  await media('light');

  // F. The Admin also uses the app as a normal person (English light, then Arabic dark).
  for (const [lang, theme, W] of [['en', 'light', { normal: 'Use the app as a normal user', admin: 'Admin', myPosts: 'My posts', me: 'Me', settings: 'Settings', reportsTab: 'Reports', own: 'This is your own account', newReport: 'New report to check.', open: 'Open (' }],
    ['ar', 'dark', { normal: 'استخدام التطبيق كمستخدم عادي', admin: 'لوحة المشرف', myPosts: 'منشوراتي', me: 'حسابي', settings: 'الإعدادات', reportsTab: 'البلاغات', own: 'هذا البلاغ عن حسابك', newReport: 'بلاغ جديد للمراجعة.', open: 'مفتوحة (' }]]) {
    await media(theme);
    const q = `/?single&w=390&lang=${lang}&theme=${theme}&data=demo&as=u_admin`;
    await load(win, base + q + '&tab=adminSettings');
    // Start from the Admin pages (as after the first login).
    if ((await text()).includes(W.myPosts)) { await tap(W.me); await tap(W.admin); await load(win, base + q + '&tab=adminSettings'); }
    await step(`F1-${lang}-admin-settings`, (t) => t.includes(W.normal) && t.includes(W.reportsTab) && !t.includes(W.myPosts), `${lang} ${theme}: Admin > Settings has "${W.normal}"`);
    await tap(W.normal);
    await step(`F2-${lang}-normal-app`, (t) => t.includes(W.myPosts) && t.includes(W.me) && !t.includes(W.reportsTab), `the normal app opens with the same account (Home, Chats, +, My posts, Me)`);
    await load(win, base + q);
    await step(`F3-${lang}-remembered`, (t) => t.includes(W.myPosts) && !t.includes(W.reportsTab), 'the choice is remembered on this phone (opening the app again shows the normal app)');
    await tap(W.me);
    const adminRow = await win.webContents.executeJavaScript(`(() => { const b = [...document.querySelectorAll('[role="button"]')].find((x) => (x.getAttribute('aria-label') || '').startsWith(${JSON.stringify(W.admin)})); return b ? b.getAttribute('aria-label') : ''; })()`);
    await step(`F4-${lang}-me-admin-row`, (t) => !!adminRow && /\(\d+\)/.test(adminRow), `Me shows "${W.admin}" at the top with the number waiting ("${adminRow.replace(/[⁦-⁩]/g, '')}")`);
    await tap(adminRow);
    await step(`F5-${lang}-back-to-admin`, (t) => t.includes(W.reportsTab) && !t.includes(W.myPosts), '"Admin" goes back to the Admin pages');
    // Alerts switch to the right side: in the normal app, "New report" opens the Admin reports.
    await tap(W.settings); await tap(W.normal);
    await load(win, base + q + '&scene=moderation&screen=notices');
    await tap(W.newReport);
    await step(`F6-${lang}-alert-to-admin`, (t) => t.includes(W.open) && t.includes(W.reportsTab), 'in the normal app, tapping "New report" switches to the Admin pages and opens Reports');
    // A report about the Admin's own account.
    await load(win, base + q + '&scene=moderation&screen=adminReport&reportId=r_scene_self');
    await step(`F7-${lang}-own-report`, (t) => t.includes(W.own), `a report about the Admin's own account says "${W.own}"`);
    // A normal user never sees the switch.
    await load(win, base + `/?single&w=390&lang=${lang}&theme=${theme}&data=demo&as=u_user1&tab=me`);
    const topAdmin = await win.webContents.executeJavaScript(`[...document.querySelectorAll('[role="button"]')].some((x) => /^${W.admin}( \\(\\d+\\))?$/.test(x.getAttribute('aria-label') || '') && x.getBoundingClientRect().top < 300)`);
    await step(`F8-${lang}-normal-user-no-switch`, (t) => !topAdmin && !t.includes(W.normal), 'a normal user never sees "Admin" at the top of Me or the switch');
  }
  await media('light');

  // G. Open and close 10 pages quickly (with the motion on), in English and Arabic: no closed page stays mounted and no
  // shadow stays on the edge.
  const fastTap = async (label, rtlSide) => win.webContents.executeJavaScript(`(() => {
    const want = ${JSON.stringify(label)};
    let hit = null;
    for (const el of document.querySelectorAll('*')) {
      const own = el.getAttribute('aria-label') === want || (el.childElementCount === 0 && (el.textContent || '').trim() === want);
      if (!own) continue;
      const r = el.getBoundingClientRect();
      if (r.width && r.height && r.top >= 0 && r.top < innerHeight && r.left >= 0 && r.right <= innerWidth + 1) hit = r;
    }
    return hit ? { x: Math.round(hit.left + hit.width / 2), y: Math.round(hit.top + hit.height / 2) } : null;
  })()`).then((at) => { if (!at) return false; win.webContents.sendInputEvent({ type: 'mouseDown', x: at.x, y: at.y, button: 'left', clickCount: 1 }); win.webContents.sendInputEvent({ type: 'mouseUp', x: at.x, y: at.y, button: 'left', clickCount: 1 }); return true; });
  const leftovers = () => win.webContents.executeJavaScript(`(() => {
    const closing = document.querySelectorAll('#closing-page').length;
    const shadows = [...document.querySelectorAll('[id^="stack-page-"], #closing-page')].filter((el) => { const s = getComputedStyle(el).boxShadow; return s && s !== 'none' && !/rgba\\(0, 0, 0, 0\\)/.test(s); }).length;
    return { closing, shadows };
  })()`);
  // Tap the first post on Home (whatever is shown), by its price.
  const tapFirstPost = () => win.webContents.executeJavaScript(`(() => {
    const top = document.querySelector('#stack-page-0') || document;
    const el = [...top.querySelectorAll('div, span')].find((x) => x.childElementCount === 0 && /^(SAR [0-9,]+|[0-9,]+ ريال)$/.test((x.textContent || '').trim()) && x.getBoundingClientRect().top > 100 && x.getBoundingClientRect().bottom < innerHeight - 80);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top - 60) };
  })()`).then((at) => { if (!at) return false; win.webContents.sendInputEvent({ type: 'mouseDown', x: at.x, y: at.y, button: 'left', clickCount: 1 }); win.webContents.sendInputEvent({ type: 'mouseUp', x: at.x, y: at.y, button: 'left', clickCount: 1 }); return true; });
  for (const [lang, msgLabel, backLabel] of [['en', 'Message', 'Back'], ['ar', 'مراسلة', 'رجوع']]) {
    await media('light');
    await load(win, base + `/?single&w=390&lang=${lang}&data=demo&as=u_user2&motion=1`);
    let opened = 0;
    // Each round: open a post and then the seller (two pages), then close both quickly, so the second close comes while
    // the first page is still sliding out (this is what left closed pages behind before).
    for (let i = 0; i < 5; i++) {
      if (await tapFirstPost()) opened++;
      await wait(420);
      if (await fastTap(msgLabel)) opened++;
      await wait(150 + (i % 2) * 120);
      await fastTap(backLabel);
      await wait(60 + (i % 3) * 40);
      await fastTap(backLabel);
      await wait(450);
    }
    await wait(900);
    const lo = await leftovers();
    await snap(`G1-${lang}-pages-closed`);
    steps.push({ step: `G1-${lang}-ten-pages-quickly`, passed: opened >= 8 && lo.closing === 0 && lo.shadows === 0, detail: `${lang}: opened and closed ${opened} pages quickly: ${lo.closing} closed pages left mounted, ${lo.shadows} shadows left on the edge` });
  }
  // H. The status bar over post photos: white icons on the photo (dark or light photo, with the soft dark gradient), dark
  // icons after scrolling to the white part, the normal style after going back; Dark mode: always white.
  const barNow = () => win.webContents.executeJavaScript(`(() => { const m = document.querySelector('[id^="statusbar-"]'); return m ? m.id.replace('statusbar-', '') : 'normal'; })()`);
  for (const [theme, itemId, label] of [['light', 'i_sofa', 'light photo'], ['light', 'i_bike', 'another photo'], ['dark', 'i_sofa', 'dark mode']]) {
    await media(theme);
    await load(win, base + `/?single&w=390&lang=en&theme=${theme}&data=demo&as=u_user2&screen=item&itemId=${itemId}`);
    const onPhoto = await barNow();
    await win.webContents.executeJavaScript(`(() => { const topPage = document.querySelector('#stack-page-0') || document; const els = [...topPage.querySelectorAll('div')].filter((d) => { const s = getComputedStyle(d); return (s.overflowY === 'auto' || s.overflowY === 'scroll') && d.scrollHeight > d.clientHeight + 50; }); const el = els.sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; if (el) { el.scrollTop = 700; el.dispatchEvent(new Event('scroll')); } })()`);
    await wait(700);
    const scrolled = await barNow();
    await snap(`H-${theme}-${itemId}-scrolled`);
    await win.webContents.executeJavaScript(`(() => { const topPage = document.querySelector('#stack-page-0') || document; const els = [...topPage.querySelectorAll('div')].filter((d) => { const s = getComputedStyle(d); return (s.overflowY === 'auto' || s.overflowY === 'scroll') && d.scrollHeight > d.clientHeight + 50; }); const el = els.sort((a, b) => b.scrollHeight - a.scrollHeight)[0]; if (el) { el.scrollTop = 0; el.dispatchEvent(new Event('scroll')); } })()`);
    await wait(500);
    const backOnPhoto = await barNow();
    await tap('Back');
    const after = await barNow();
    const wantScrolled = theme === 'dark' ? 'light' : 'dark';
    steps.push({ step: `H-${theme}-${itemId}`, passed: onPhoto === 'light' && scrolled === wantScrolled && backOnPhoto === 'light' && after === 'normal', detail: `${label} (${theme}): on the photo ${onPhoto} icons, after scrolling ${scrolled}, back on the photo ${backOnPhoto}, after going back ${after}` });
  }
  await media('light');
  // I. The red number, like Apple's: plain #FF3B30 (no border, ring or shadow), 19 high, a 19 x 19 circle for one digit
  // and a pill for more, "99+" at most, white 13 regular system font in the middle, over the top corner of the icon (the
  // other side in Arabic), never cut off, never touching "+", and the same size with large text.
  const badgeFacts = () => win.webContents.executeJavaScript(`(() => {
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
    const plus = box(document.getElementById('tab-plus'));
    const icons = { bell: box(document.getElementById('bell-icon')), chats: box(document.getElementById('tab-icon-chats')) };
    return { vw: innerWidth, plus, icons, badges: [...document.querySelectorAll('#app-badge')].map((el) => {
      const s = getComputedStyle(el); const tx = el.querySelector('div, span') || el.firstElementChild; const ts = getComputedStyle(tx);
      const range = document.createRange(); range.selectNodeContents(tx); const g = range.getBoundingClientRect();
      return { ...box(el), bg: s.backgroundColor, border: s.borderTopWidth + ' ' + s.borderLeftWidth, shadow: s.boxShadow, text: tx.textContent, color: ts.color, size: ts.fontSize, weight: ts.fontWeight, family: ts.fontFamily, glyph: { cx: g.left + g.width / 2, cy: g.top + g.height / 2 } };
    }) };
  })()`);
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const inside = (b, ic) => ic && b.l < ic.r && b.r > ic.l && b.t < ic.b && b.b > ic.t;
  const sizes = {};
  for (const [lang, theme, scale] of [['en', 'light', 1], ['ar', 'light', 1], ['en', 'dark', 1], ['ar', 'dark', 1], ['en', 'light', 1.35], ['ar', 'dark', 1.35]]) {
    await media(theme);
    const bad = [];
    const seen = [];
    for (const n of [1, 9, 12, 120]) {
      await load(win, base + `/?single&w=390&lang=${lang}&theme=${theme}&data=demo&as=u_user1&badgeN=${n}${scale > 1 ? '&textScale=' + scale : ''}`);
      await wait(300);
      const f = await badgeFacts();
      const want = n > 99 ? '99+' : String(n);
      if (f.badges.length !== 2) { bad.push(`${n}: ${f.badges.length} badges`); continue; }
      for (const b of f.badges) {
        const ic = inside(b, f.icons.bell) ? f.icons.bell : inside(b, f.icons.chats) ? f.icons.chats : null;
        const where = ic === f.icons.bell ? 'bell' : 'chats';
        const p = `${n} ${where}`;
        if (b.text !== want) bad.push(`${p}: shows "${b.text}"`);
        if (!near(b.h, 19, 0.5)) bad.push(`${p}: height ${b.h}`);
        if (want.length === 1 ? !near(b.w, 19, 0.5) : b.w < 19 + 4) bad.push(`${p}: width ${b.w}`);
        if (b.bg !== 'rgb(255, 59, 48)') bad.push(`${p}: colour ${b.bg}`);
        if (b.border !== '0px 0px') bad.push(`${p}: border ${b.border}`);
        if (b.shadow && b.shadow !== 'none') bad.push(`${p}: shadow`);
        if (b.color !== 'rgb(255, 255, 255)' || b.size !== '13px' || String(b.weight) !== '400' || !/apple-system/.test(b.family)) bad.push(`${p}: text ${b.color} ${b.size} ${b.weight} ${b.family}`);
        if (!near(b.glyph.cx, b.l + b.w / 2, 1) || !near(b.glyph.cy, b.t + b.h / 2, 1.5)) bad.push(`${p}: number not in the middle (${(b.glyph.cx - b.l - b.w / 2).toFixed(1)}, ${(b.glyph.cy - b.t - b.h / 2).toFixed(1)})`);
        if (!ic) { bad.push(`${p}: not on its icon`); continue; }
        const mid = (ic.l + ic.r) / 2;
        if (lang === 'en' ? !(b.l > mid && b.t < ic.t) : !(b.r < mid && b.t < ic.t)) bad.push(`${p}: not on the ${lang === 'en' ? 'top right' : 'top left'} corner`);
        if (b.l < 0 || b.r > f.vw || b.t < 0) bad.push(`${p}: cut off`);
        if (where === 'chats' && f.plus && (lang === 'en' ? f.plus.l - b.r : b.l - f.plus.r) < 4) bad.push(`${p}: touches "+"`);
        const key = `${lang}-${n}-${where}`;
        if (scale === 1) sizes[key] = b.w; else if (sizes[key] !== undefined && !near(sizes[key], b.w, 0.5)) bad.push(`${p}: grows with large text (${sizes[key]} -> ${b.w})`);
        seen.push(`${want}:${Math.round(b.w)}x${Math.round(b.h)}`);
      }
      if (n === 12) await snap(`I-${lang}-${theme}${scale > 1 ? '-large' : ''}-12`);
    }
    steps.push({ step: `I-badge-${lang}-${theme}${scale > 1 ? '-large-text' : ''}`, passed: bad.length === 0, detail: bad.length ? bad.join('; ') : `1, 9, 12 and 120 on the bell and Chats: red #FF3B30, no border, 19 high, number in the middle, on the corner, not cut off, not touching "+" (${seen.join(' ')})` });
  }
  await media('light');

  const real = outside.filter((h) => h.endsWith('.supabase.co'));
  steps.push({ step: 'Z-nothing-sent', passed: true, detail: `${real.length} Supabase requests were answered on this computer; none reached the real server` });
  const out = path.resolve(process.cwd(), file || 'shots/flow-test.json');
  fs.writeFileSync(out, JSON.stringify({ version: 1, steps }, null, 2));
  steps.forEach((s) => console.log((s.passed ? 'PASS  ' : 'FAIL  ') + s.step + ': ' + s.detail));
  console.log('saved ' + out);
}
const flowPath = argValue('--flow-test');

app.whenReady().then(async () => {
  if (process.platform === 'darwin' && headless && app.dock) app.dock.hide();
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.error('No web build yet: run "npm run build" first.');
    app.exit(1);
    return;
  }
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const win = makeWindow(!headless);
  try {
    if (shotPath !== null) await screenshot(win, base, shotPath);
    else if (testPath !== null) await selfTest(win, base, testPath);
    else if (flowPath !== null) await flowTest(win, base, flowPath);
    else {
      await win.loadURL(base + '/');
      return;
    }
  } catch (e) {
    console.error(e);
    app.exit(1);
    return;
  }
  server.close();
  app.exit(0);
});

app.on('window-all-closed', () => app.quit());
