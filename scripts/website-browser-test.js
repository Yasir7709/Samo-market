// Website test in a real browser engine (Electron = Chrome), on this computer:
//   node scripts/build-site.js /tmp/vm-site
//   npx electron scripts/website-browser-test.js /tmp/vm-site [results.json]
// The built website is served at its real address (https://villagemarketsa.com/app/) INSIDE this
// test, the way GitHub Pages does it (the site pages at the root, 404.html for unknown addresses). Supabase is answered
// here too (no posts, nobody logged in). Nothing is sent to the internet or to your real server.
// Pictures: shots/web/.
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, protocol, session } = require('electron');

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dist = path.resolve(args[0] || '/tmp/vm-site');
const outFile = args[1] ? path.resolve(args[1]) : null;
const root = path.join(__dirname, '..');
const siteDir = path.join(root, 'web', 'site');
const cfg = fs.readFileSync(path.join(root, 'src/config/server.ts'), 'utf8');
const APP_URL = cfg.match(/export const WEB_APP_URL = '([^']+)'/)[1];
const U = new URL(APP_URL);
const HOST = U.hostname;
const APP_PATH = U.pathname; // /app/
const SITE_PATH = APP_PATH.replace(/[^/]+\/$/, '');
const shots = path.join(root, 'shots', 'web');
fs.mkdirSync(shots, { recursive: true });
if (process.env.CI || process.argv.includes('--no-sandbox')) app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.css': 'text/css' };
const steps = [];
const ok = (passed, step, detail = '') => { steps.push({ step, passed: !!passed, detail }); console.log(`${passed ? 'PASS' : 'FAIL'}  ${step}${detail ? ' — ' + detail : ''}`); };
const served = [];
const missing = [];
const outside = [];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** GitHub Pages, here: app/ from the build, the root from web/site, folders → index.html, unknown → 404.html (status 404). */
function pages(u) {
  let p = decodeURIComponent(u.pathname);
  let file = null;
  if (p === APP_PATH.slice(0, -1)) return new Response(null, { status: 301, headers: { location: APP_PATH + u.search } });
  if (p.startsWith(APP_PATH)) file = path.join(dist, p.slice(APP_PATH.length) || 'index.html');
  else if (p.startsWith(SITE_PATH)) file = path.join(siteDir, p.slice(SITE_PATH.length) || 'index.html');
  if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!file || !fs.existsSync(file)) {
    missing.push(p);
    return new Response(fs.readFileSync(path.join(siteDir, '404.html')), { status: 404, headers: { 'content-type': TYPES['.html'] } });
  }
  served.push(p);
  return new Response(fs.readFileSync(file), { status: 200, headers: { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'max-age=600' } });
}
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
let populate = false;
const fixturePhotos = ['chair', 'espresso', 'bike', 'bookshelf'];
const fixturePosts = Array.from({ length: 10 }, (_, index) => {
  const [title, ar] = [['Desk chair', 'كرسي مكتب'], ['Coffee machine', 'آلة قهوة'], ['City bike', 'دراجة'], ['Bookshelf', 'رف كتب']][index % 4];
  return { id: `local-fixture-${index}`, seller_id: 'local-fixture-seller', seller_name: 'Local fixture', title: `${title} ${index + 1}`, description: 'Local browser fixture', translations: { ar: { title: `${ar} ${index + 1}` } }, price: 80 + index * 55, condition: 'good', category: 'furniture', area: 'rsi', status: 'active', created_at: new Date(Date.now() - index * 3600000).toISOString(), photos: [{ path: `local-fixture/${fixturePhotos[index % 4]}.jpg` }] };
});
function supabase(req, u) {
  if (u.pathname.endsWith('/rpc/public_post_rows') && populate) return new Response(JSON.stringify(fixturePosts), { headers: { ...cors, 'content-type': 'application/json' } });
  const photo = u.pathname.match(/\/post-photos\/local-fixture\/(chair|espresso|bike|bookshelf)\.jpg$/);
  if (photo) return new Response(fs.readFileSync(path.join(siteDir, `product-${photo[1]}.jpg`)), { headers: { ...cors, 'content-type': 'image/jpeg' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (u.pathname === '/auth/v1/recover') return new Response('{}', { headers: { ...cors, 'content-type': 'application/json' } });
  if (u.pathname.startsWith('/auth/v1/')) return new Response(JSON.stringify({ code: 401, msg: 'no session' }), { status: 401, headers: cors });
  if (u.pathname.includes('/rpc/public_settings')) return new Response(JSON.stringify({ phone_required: false }), { status: 200, headers: cors });
  return new Response('[]', { status: 200, headers: cors });
}

async function main() {
  await app.whenReady();
  // A fresh in-memory browser profile every run (a new visitor: nothing saved from an earlier run).
  const ses = session.fromPartition(`website-test-${Date.now()}`);
  let desktopFixtures = false;
  ses.protocol.handle('https', async (req) => {
    const u = new URL(req.url);
    if (desktopFixtures && u.hostname === HOST && u.pathname === APP_PATH) {
      const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
      return new Response(html.replace('<head>', '<head><script>window.__VM_DATA_MODE="demo"</script>'), { headers: { 'content-type': TYPES['.html'], 'cache-control': 'no-store' } });
    }
    if (u.hostname === HOST) return pages(u);
    if (u.hostname.endsWith('.supabase.co')) return supabase(req, u);
    outside.push(u.hostname);
    return new Response('', { status: 404 });
  });
  ses.protocol.handle('http', async (req) => { outside.push(new URL(req.url).hostname); return new Response('', { status: 404 }); });
  ses.webRequest.onBeforeRequest({ urls: ['wss://*/*', 'ws://*/*'] }, (d, cb) => cb({ cancel: true }));

  const win = new BrowserWindow({ width: 390, height: 844, useContentSize: true, show: false, paintWhenInitiallyHidden: true, webPreferences: { session: ses, backgroundThrottling: false, offscreen: true, contextIsolation: true } });
  const js = (code) => win.webContents.executeJavaScript(code);
  const text = () => js('document.body.innerText');
  const load = async (url, ms = 3500) => {
    await win.loadURL(url).catch(() => {});
    await js('document.fonts ? document.fonts.ready.then(() => true) : true').catch(() => true);
    await wait(ms);
  };
  const landingLayout = async () => js(`(async () => {
    const root = document.documentElement;
    const image = document.querySelector('main > :not([hidden]) .preview img');
    if (image) await image.decode().catch(() => {});
    return { lang: root.lang, dir: root.dir, content: root.clientWidth, scroll: root.scrollWidth, viewport: innerWidth, image: image?.naturalWidth ?? 0 };
  })()`);
  const finalShots = new Set(['landing-1440', 'landing-390', 'marketplace-1440', 'marketplace-768', 'marketplace-ar-1440', 'desktop-sign-in', 'desktop-login-required', 'desktop-email-login', 'desktop-signup', 'desktop-recovery', 'desktop-verification', 'desktop-chats', 'desktop-chat-thread', 'desktop-posts', 'desktop-profile']);
  for (const width of [1280, 1440, 1920]) {
    finalShots.add(`product-${width}`);
    finalShots.add(`messaging-${width}`);
  }
  const snap = async (name, w, h) => {
    if (!finalShots.has(name)) return;
    if (!await until(() => js(`innerWidth === ${w} && innerHeight === ${h}`))) throw new Error(`Viewport did not settle for ${name}`);
    let screenshot;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        screenshot = await win.webContents.capturePage({ x: 0, y: 0, width: w, height: h });
        break;
      } catch (error) {
        if (attempt === 2 || !String(error).includes('UnknownVizError')) throw error;
        await wait(100);
      }
    }
    fs.writeFileSync(path.join(shots, name + '.png'), screenshot.toPNG());
  };
  const info = () => js('JSON.stringify(window.__vmInfo || null)').then((s) => JSON.parse(s));
  const until = async (predicate, timeout = 5000) => {
    const deadline = Date.now() + timeout;
    do {
      if (await predicate()) return true;
      await wait(50);
    } while (Date.now() < deadline);
    return false;
  };
  const tap = async (label) => {
    let at;
    const ready = await until(async () => {
      at = await js(`(() => {
      const want = ${JSON.stringify(label)};
      for (const el of document.querySelectorAll('*')) {
        const own = el.getAttribute('aria-label') === want || (el.childElementCount === 0 && (el.textContent || '').trim() === want);
        if (!own) continue;
        const r = el.getBoundingClientRect();
        const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        const hit = document.elementFromPoint(x, y);
        if (r.width && r.height && hit && el.contains(hit)) return { x, y };
      }
      return null;
    })()`);
      return !!at;
    });
    if (!ready) return false;
    win.webContents.sendInputEvent({ type: 'mouseDown', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await wait(60);
    win.webContents.sendInputEvent({ type: 'mouseUp', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await wait(1400);
    return true;
  };
  const isRealHome = (t) => /New near you|جديد بالقرب منك/.test(t) && !/Web preview|Reset demo data|Three phones/.test(t);
  const densityOnly = process.argv.includes('--desktop-density-only');
  const desktopOnly = densityOnly || process.argv.includes('--desktop-layout-only');

  if (!desktopOnly) {
  // 1. Phone width: the real app fills the screen, every file loads from the sub-folder.
  win.setContentSize(390, 844);
  await load('about:blank', 100);
  await load(APP_URL);
  let t = await text();
  let i = await info();
  const badFiles = missing.filter((p) => p.startsWith(APP_PATH));
  ok(isRealHome(t) && i && i.publicSite === true && i.mode === 'server', 'phone width (390): the real app, real server mode, no demo preview', `mode ${i && i.mode}`);
  ok(served.some((p) => /\/_expo\/static\/js\/web\/entry-.*\.js$/.test(p)) && served.some((p) => p.startsWith(APP_PATH + 'assets/') && p.endsWith('.ttf')) && badFiles.length === 0,
    'every file (app, fonts, pictures, icons) loads from the sub-folder', badFiles.length ? 'missing: ' + badFiles.join(', ') : `${served.length} files`);
  ok(await js(`document.fonts.check('16px Plex400') || [...document.fonts].some((f) => f.family.includes('Plex') && f.status === 'loaded')`), 'the bundled IBM Plex Sans Arabic font loads from the sub-folder');
  const rootW = await js(`Math.round(document.querySelector('#root').getBoundingClientRect().width)`);
  ok(rootW === 390, 'the app fills a phone screen (390 px wide)', `${rootW} px`);
  ok(await js(`document.title`) === 'Village Marketplace | سوق القرية', 'page title "Village Marketplace | سوق القرية"');
  const head = await js(`JSON.stringify({ m: !!document.querySelector('link[rel=manifest]'), a: !!document.querySelector('link[rel=apple-touch-icon]'), b: (document.querySelector('meta[name=apple-itunes-app]') || {}).content, d: !!document.querySelector('meta[name=description]'), v: (document.querySelector('meta[name=viewport]') || {}).content, lang: document.documentElement.lang, dir: document.documentElement.dir })`).then(JSON.parse);
  ok(head.m && head.a && head.b === 'app-id=6852365218' && head.d, 'manifest, Apple touch icon, description and the App Store Smart App Banner (app-id=6852365218)');
  ok(/maximum-scale=1/.test(head.v) && /interactive-widget=resizes-content/.test(head.v), 'no zoom when a text box is tapped; the keyboard makes the page smaller on Android');
  ok(head.lang === 'en' && head.dir === 'ltr', 'English page: <html lang="en" dir="ltr">');
  await snap('phone-en', 390, 844);

  // 2. The manifest is valid and its icons load.
  const mf = await js(`fetch('manifest.webmanifest').then((r) => r.json())`);
  const iconOk = await js(`Promise.all(${JSON.stringify((mf.icons || []).map((x) => x.src))}.map((s) => fetch(s).then((r) => r.ok && r.headers.get('content-type') === 'image/png'))).then((a) => a.every(Boolean))`);
  ok(mf.name === 'Village Marketplace' && mf.short_name === 'VillageMarket' && mf.display === 'standalone' && mf.start_url === APP_PATH && mf.scope === APP_PATH && mf.background_color === '#2C3E24' && mf.theme_color === '#2C3E24' && iconOk
    && ['192x192', '512x512'].every((s) => mf.icons.some((x) => x.sizes === s && x.purpose === 'any')) && mf.icons.some((x) => x.purpose === 'maskable'), 'web app manifest: names, standalone, start address = the sub-folder, #2C3E24, icons 192 / 512 / maskable all load');
  const ver = await js(`fetch('version.json', { cache: 'no-store' }).then((r) => r.json())`);
  ok(!!ver.build && ver.build === i.build, 'version.json names this build (a newer publish is loaded, never an old copy)', ver.build);

  // 3. The Back button: goes back inside the app (sheet, page), and leaves the website only from Home.
  const state = () => js("JSON.stringify(history.state)");
  const onSite = () => win.webContents.getURL().startsWith(APP_URL);
  const marker = '{"vmBack":1}';
  const areaOpen = async () => /Choose your area/i.test(await text());
  const areaExpanded = () => js("document.querySelector('#market-area-picker')?.getAttribute('aria-expanded') === 'true'");
  // Activate the actual control through its click handler. Offscreen mouse input can
  // be lost between hit testing and dispatch, and tap() only confirms it queued input.
  const areaActivated = await until(() => js(`(() => {
    const button = document.querySelector('#market-area-picker[role="button"]');
    const rect = button?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height || button.getAttribute('aria-expanded') !== 'false') return false;
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (!hit || !button.contains(hit)) return false;
    button.click();
    return true;
  })()`));
  const sheetReady = areaActivated && await until(async () => onSite() && await areaExpanded() && await areaOpen() && await state() === marker);
  const openedBeforeBack = await areaExpanded();
  const guardBeforeBack = await state();
  if (sheetReady) await js("history.back()");
  const sheetClosed = sheetReady && await until(async () => onSite() && !await areaExpanded() && !await areaOpen() && await state() === "null");
  ok(sheetClosed, "Back closes an open bottom sheet (the area picker) and stays on the website",
    `activated=${areaActivated}, expanded before Back=${openedBeforeBack}, history before Back=${guardBeforeBack}, url=${win.webContents.getURL()}, history after Back=${await state()}`);
  if (!sheetClosed) {
    await load('about:blank', 100);
    await load(APP_URL);
  }
  const meTapped = await tap("Me");
  const loginTapped = meTapped && await tap("Log in or create account");
  const loginVisible = loginTapped && await until(async () => onSite() && /Continue with email/.test(await text()));
  t = await text();
  ok(loginVisible && !/Apple/.test(t) && /Continue with Google/.test(t), "the sign-in page on the website: Google and email, no \"Sign in with Apple\"",
    `profile clicked=${meTapped}, login clicked=${loginTapped}, url=${win.webContents.getURL()}`);
  await snap("phone-signin-en", 390, 844);
  const loginReady = loginVisible && await until(async () => onSite() && await state() === marker);
  if (loginReady) await js("history.back()");
  const loginClosed = loginReady && await until(async () => onSite() && await state() === "null" && !/Continue with email/.test(await text()) && isRealHome(await text()));
  ok(loginClosed, "Back closes the sign-in page and goes back to Home (still on the website)", win.webContents.getURL());
  if (loginClosed) await js("history.back()");
  ok(loginClosed && await until(() => win.webContents.getURL() === "about:blank"), "on Home, Back leaves the website");


  // 4. Refresh: any address inside the app folder works (no 404 left on screen).
  for (const p of ['', 'index.html', 'chat/123', 'some/old/link?x=1']) {
    missing.length = 0;
    await load(APP_URL + p);
    t = await text();
    ok(isRealHome(t) && win.webContents.getURL().startsWith(APP_URL), `refresh / open ${APP_PATH}${p || ''} → the app (404.html sends app addresses back to the app)`, win.webContents.getURL());
  }
  await load(APP_URL);
  await js('location.reload()');
  await wait(3500);
  ok(isRealHome(await text()), 'reloading the page shows the app again');
  await load(APP_URL.replace(/app\/$/, ''), 800);
  t = await text();
  ok(/Browse Marketplace/.test(t) && /Download on the App Store/.test(t) && !/تصفح السوق/.test(t), 'landing displays the selected language and both primary links');
  await js("document.querySelector('.mast button').click()");
  ok(await js("document.documentElement.dir === 'rtl' && document.querySelector('main > [lang=en]').hidden && !document.querySelector('main > [lang=ar]').hidden"), 'landing language switch displays Arabic RTL only');
  await js("document.querySelector('.mast button').click()");
  await snap('site-home', 390, 844);

  // 5. Demo switches in the address do nothing on the public website.
  await load(APP_URL + '?data=demo&as=u_user1&scene=moderation&screen=adminDash&tab=me&single&w=600&theme=dark&kb=300&lang=ar&hold=starting');
  t = await text();
  i = await info();
  ok(i.mode === 'server' && isRealHome(t) && !/Demo|تجريبي|Reset demo/.test(t), 'the address switches ?data=demo, ?as=, ?scene=, ?screen=, ?tab=, ?w=, ?theme=, ?kb=, ?hold= do nothing', `mode ${i.mode}`);

  for (const width of [1440, 1920, 1024, 768, 390]) {
    const height = width === 390 ? 844 : 960;
    win.setContentSize(width, height);
    await load(APP_URL);
    const desktop = await js("!!document.querySelector('#desktop-navigation') && !!document.querySelector('#desktop-filters')");
    ok(isRealHome(await text()) && desktop === (width >= 1024), `marketplace layout at ${width}px`);
    if (desktop) {
      const navFits = await js(`(() => {
        const bounds = [...document.querySelector('#desktop-navigation').children].map((node) => node.getBoundingClientRect()).sort((a, b) => a.left - b.left);
        return bounds.every((rect, index) => rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth && (!index || bounds[index - 1].right <= rect.left + 1));
      })()`);
      ok(navFits, `desktop navigation fits without overlapping at ${width}px`);
      ok(await js("!!document.querySelector('#desktop-navigation [aria-label=Refresh]')"), `refresh is in the header at ${width}px`);
    }
    await snap(`marketplace-empty-${width}`, width, height);
    populate = true;
    await load(APP_URL, 1100);
    ok(/Desk chair 1/.test(await text()) && (!desktop || await js(`!!document.querySelector('#desktop-grid-${width >= 1600 ? 5 : width >= 1350 ? 4 : 3}')`)), `populated marketplace columns at ${width}px`);
    await snap(`marketplace-${width}`, width, height);
    populate = false;
    await load(U.origin, 500);
    if (width === 390) {
      ok(await js("getComputedStyle(document.querySelector('.mobile-menu')).display !== 'none' && getComputedStyle(document.querySelector('.mast .button')).display === 'none' && !!document.querySelector('.hero a[href=\"app/\"]')"), 'mobile header uses the menu and leaves marketplace links in the hero');
    }
    // Classic scrollbars (including Linux/Xvfb) occupy space inside innerWidth.
    // Exercise that case even on hosts with overlay scrollbars.
    const scrollbar = await win.webContents.insertCSS('html::-webkit-scrollbar { width: 16px; }');
    const en = await landingLayout();
    ok(en.lang === 'en' && en.dir === 'ltr' && en.scroll === en.content && en.image > 0, `landing layout and preview at ${width}px`, JSON.stringify(en));
    await snap(`landing-${width}`, width, height);
    await js("document.querySelector('.mast button').click()");
    const ar = await landingLayout();
    ok(ar.lang === 'ar' && ar.dir === 'rtl' && ar.scroll === ar.content && ar.image > 0, `Arabic landing fits at ${width}px`, JSON.stringify(ar));
    await snap(`landing-ar-${width}`, width, height);
    await js("document.querySelector('.mast button').click()");
    await win.webContents.removeInsertedCSS(scrollbar);
  }

  // 7. Arabic: the page language and direction follow the app (switched on the sign-in page).
  win.setContentSize(390, 844);
  await load(APP_URL);
  await tap("Me");
  await tap("Log in or create account");
  await tap("العربية");
  await wait(800);
  const ar = await js("JSON.stringify({ lang: document.documentElement.lang, dir: document.documentElement.dir })").then(JSON.parse);
  t = await text();
  ok(ar.lang === "ar" && ar.dir === "rtl" && /المتابعة باستخدام Google/.test(t) && !/Apple/.test(t), "Arabic: <html lang=\"ar\" dir=\"rtl\">, the sign-in page in Arabic, no Apple button");
  await snap("phone-signin-ar", 390, 844);
  await js("history.back()");
  await wait(1500);
  await snap("phone-ar", 390, 844);
  populate = true;
  for (const width of [390, 768, 1024, 1440, 1920]) {
    const height = width === 390 ? 844 : 960;
    win.setContentSize(width, height);
    await load(APP_URL, 1100);
    ok(await js("document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl' && document.documentElement.scrollWidth === innerWidth") && /Desk chair 1/.test(await text()), `Arabic populated marketplace fits at ${width}px`);
    await snap(`marketplace-ar-${width}`, width, height);
  }
  ok(/جديد بالقرب منك/.test(await text()) && win.webContents.getURL().startsWith(APP_URL), "Arabic: Back returns to Home in Arabic");
  }

  // 8. Desktop panels use the real exported UI. The signed-in checks below seed local demo data
  // only inside this isolated browser, after all public-server behavior has been checked.
  const desktopWidth = 1440;
  const desktopHeight = 900;
  win.setContentSize(desktopWidth, desktopHeight);
  if (desktopOnly) await load(APP_URL, 100);
  if (!densityOnly) {
  await js(`localStorage.setItem('village-session-phone', JSON.stringify({ lang: 'en' }))`);
  await load(APP_URL);
  const checkAuth = async (label, shot) => {
    const centered = await until(() => js(`(() => {
      const panel = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('#desktop-auth-panel');
      if (!panel) return false;
      const box = panel.getBoundingClientRect();
      return box.width >= 440 && box.width <= 480 && Math.abs(box.left + box.width / 2 - innerWidth / 2) < 3;
    })()`));
    ok(centered, `desktop ${label} uses a centered 440–480 px panel`);
    if (centered) await snap(shot, desktopWidth, desktopHeight);
  };
  await tap('Sell');
  await checkAuth('login required', 'desktop-login-required');
  await tap('Log in or create account');
  await checkAuth('sign-in', 'desktop-sign-in');
  const authContact = (label) => js(`(() => {
    const active = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('#desktop-auth-panel');
    const contact = [...(active?.querySelectorAll('*') ?? [])].find(el => !el.children.length && el.textContent.trim() === ${JSON.stringify(label)});
    if (!contact) return false;
    contact.scrollIntoView({ block: 'center' });
    const rect = contact.getBoundingClientRect();
    const panel = active.getBoundingClientRect();
    const node = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return rect.top >= panel.top && rect.bottom <= panel.bottom && !!node && active.contains(node) && (contact.contains(node) || node.contains(contact));
  })()`);
  win.setContentSize(desktopWidth, 520);
  ok(await until(() => authContact('Contact us')), 'main sign-in Contact us remains reachable at 520 px height');
  await authContact('Continue with email');
  const emailOpened = await tap('Continue with email');
  ok(emailOpened && /Forgot password\?/.test(await text()), 'desktop email login route opens');
  ok(await until(() => authContact('Contact us')), 'email login Contact us scrolls into view above the footer at 520 px height');
  await authContact('العربية');
  const arabic = await tap('العربية');
  ok(arabic && await until(async () => await js("document.documentElement.dir === 'rtl'") && await authContact('تواصل معنا')), 'short Arabic email login keeps Contact us accessible in RTL');
  await authContact('English');
  await tap('English');
  win.setContentSize(desktopWidth, desktopHeight);
  await authContact('Create account');
  await checkAuth('email login', 'desktop-email-login');
  const signupOpened = await tap('Create account');
  ok(signupOpened && !/Forgot password\?/.test(await text()), 'desktop registration tab opens');
  await checkAuth('registration', 'desktop-signup');
  await tap('Log in');
  const recoveryOpened = await tap('Forgot password?');
  ok(recoveryOpened && /Send the code/.test(await text()), 'desktop recovery opens');
  await checkAuth('password recovery', 'desktop-recovery');
  const focusedEmail = await js(`(() => {
    const panel = document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('#desktop-auth-panel');
    const email = panel?.querySelector('input');
    email?.focus();
    return !!email;
  })()`);
  if (focusedEmail) await win.webContents.insertText('desktop-check@example.test');
  const recoverySent = focusedEmail && await tap('Send the code');
  ok(recoverySent && /desktop-check@example\.test/.test(await text()), 'desktop email verification opens after mocked recovery');
  if (recoverySent) await checkAuth('email verification', 'desktop-verification');

  desktopFixtures = true;
  await js(`localStorage.setItem('village-session-phone', JSON.stringify({ userId: 'u_user1', lang: 'en', role: 'user' }))`);
  await load(APP_URL + '?test-layout=desktop');
  const checks = [
    ['Chats', '#desktop-chat-workspace #desktop-conversations', 'desktop-chats'],
    ['My posts', '#desktop-content-panel #desktop-posts-dashboard', 'desktop-posts'],
    ['Me', '#desktop-content-panel', 'desktop-profile'],
  ];
  for (const [label, selector, shot] of checks) {
    const clicked = await tap(label);
    const visible = clicked && await until(() => js(`!!document.querySelector(${JSON.stringify(selector)})`));
    ok(visible, `desktop ${label} opens its layout with a local account`);
    if (visible) await snap(shot, desktopWidth, desktopHeight);
    if (visible && label === 'Chats') {
      const opened = await js(`(() => {
        const row = document.querySelector('[id^="desktop-chat-row-"]');
        if (row) row.click();
        return !!row;
      })()`);
      const split = opened && await until(() => js(`(() => {
        const composer = document.querySelector('#desktop-chat-thread #desktop-message-composer');
        const bounds = composer?.getBoundingClientRect();
        const workspace = composer?.closest('#desktop-chat-workspace');
        const frame = workspace?.getBoundingClientRect();
        if (!bounds || !frame || Math.abs(frame.left - 24) > 2 || Math.abs(innerWidth - frame.right - 24) > 2) return false;
        const visibleAt = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
        return composer.contains(visibleAt) && !!workspace.querySelector('#desktop-conversations');
      })()`));
      ok(split, 'desktop conversation keeps its sidebar, active thread and composer');
      if (split) await snap('desktop-chat-thread', desktopWidth, desktopHeight);
      if (opened) {
        await js('history.back()');
        await until(() => js("!document.querySelector('#desktop-chat-thread')"));
      }
    }
  }
  await js(`localStorage.setItem('village-session-phone', JSON.stringify({ userId: 'u_user1', lang: 'ar', role: 'user' }))`);
  await load(APP_URL + '?test-layout=rtl');
  const rtlOpened = await tap('المحادثات');
  const rtlSidebar = rtlOpened && await until(() => js(`(() => {
    const sidebar = document.querySelector('#desktop-conversations')?.getBoundingClientRect();
    return document.documentElement.dir === 'rtl' && sidebar && sidebar.left > innerWidth / 2;
  })()`));
  ok(rtlSidebar, 'desktop Arabic inbox places the conversation sidebar on the right');
  ok(rtlSidebar && await js(`[...document.querySelectorAll('[id^="desktop-chat-row-"]')].some(row =>
    [...row.querySelectorAll('*')].some(text => getComputedStyle(text).webkitLineClamp === '2'))`),
  'desktop Arabic conversation previews are limited to two lines');
  }

  desktopFixtures = true;
  await js(`localStorage.setItem('village-session-phone', JSON.stringify({ userId: 'u_user2', lang: 'en', role: 'user' }))`);
  for (const width of [1280, 1440, 1920]) {
    win.setContentSize(width, desktopHeight);
    await load(APP_URL + '?test-layout=product', 800);
    await js(`[...document.querySelectorAll('*')].find(el => !el.children.length && el.textContent.trim() === 'Three-seat sofa')?.scrollIntoView({block:'center'})`);
    const opened = await tap('Three-seat sofa');
    const product = opened && await until(() => js(`(() => {
      const container = document.querySelector('#desktop-product');
      const bounds = container?.getBoundingClientRect();
      const gallery = container?.querySelector('#desktop-product-gallery');
      const actions = container?.querySelector('#desktop-product-actions');
      return bounds && bounds.width <= 1281 && Math.abs(bounds.left - (innerWidth - bounds.width) / 2) < 3 &&
        gallery && gallery.clientHeight < 600 && actions && !!gallery.querySelector('#desktop-product-thumbnails [aria-pressed="true"]');
    })()`));
    ok(product, `desktop product has a centered gallery, thumbnails and inline actions at ${width}px`, product ? '' : JSON.stringify({
      opened,
      details: await js(`(() => {
        const el = document.querySelector('#desktop-product');
        return el ? { frame: el.getBoundingClientRect().toJSON(), gallery: el.querySelector('#desktop-product-gallery')?.clientHeight, thumbs: [...el.querySelectorAll('#desktop-product-thumbnails [role=button]')].map(t => t.getAttribute('aria-pressed')) } : document.body.innerText.slice(0, 320);
      })()`)
    }));
    if (product) {
      const thumbnail = await js(`(() => {
        const second = document.querySelectorAll('#desktop-product-thumbnails button, #desktop-product-thumbnails [role="button"]')[1];
        second?.click();
        return !!second;
      })()`);
      ok(thumbnail && await until(() => js(`document.querySelectorAll('#desktop-product-thumbnails [role="button"]')[1]?.getAttribute('aria-pressed') === 'true'`)), `desktop thumbnail selection works at ${width}px`);
      await snap(`product-${width}`, width, desktopHeight);
    }
    const offer = product && await tap('Make an offer');
    const thread = offer && await until(() => js(`(() => {
      const history = document.querySelector('#desktop-message-history');
      const listing = document.querySelector('#desktop-chat-listing');
      const composer = document.querySelector('#desktop-message-composer');
      return history && listing && composer && listing.clientHeight < 78 && composer.clientHeight < 66 && !!document.querySelector('#desktop-conversations');
    })()`));
    ok(thread, `desktop compact messaging opens from product actions at ${width}px`);
    if (thread) {
      const offerSheet = await until(() => js(`[...document.querySelectorAll('input')].some(input => input.getAttribute('placeholder')?.includes('price'))`));
      ok(offerSheet, `product offer opens the existing offer composer at ${width}px`);
      if (offerSheet) {
        await js('history.back()');
        await until(() => js(`history.state?.vmBack === 1 && ![...document.querySelectorAll('input')].some(input => input.getAttribute('placeholder')?.includes('price'))`));
      }
      if (width === 1440) {
        const before = await js("document.querySelector('#desktop-message-composer textarea').clientHeight");
        await js("document.querySelector('#desktop-message-composer textarea').focus()");
        await win.webContents.insertText('First line\nSecond line\nThird line');
        ok(await until(() => js(`document.querySelector('#desktop-message-composer textarea').clientHeight > ${before}`)), 'desktop message composer grows for multiline drafts');
        await js("history.back()");
        await until(() => js("!document.querySelector('#desktop-message-composer')"));
        await tap('Message');
        await until(() => js("!!document.querySelector('#desktop-message-composer')"));
      }
      await snap(`messaging-${width}`, width, desktopHeight);
    }
  }
  await js(`localStorage.setItem('village-session-phone', JSON.stringify({ userId: 'u_user2', lang: 'ar', role: 'user' }))`);
  await load(APP_URL + '?test-layout=product-rtl', 800);
  const sofaName = await js(`(() => {
    const title = [...document.querySelectorAll('*')].find(el => !el.children.length && ['كنبة ثلاثة مقاعد', 'Three-seat sofa'].includes(el.textContent.trim()));
    title?.scrollIntoView({ block: 'center' });
    return title?.textContent.trim();
  })()`);
  const rtlProduct = !!sofaName && await tap(sofaName);
  const rtlMirrored = rtlProduct && await until(() => js(`(() => {
    const gallery = document.querySelector('#desktop-product-gallery')?.getBoundingClientRect();
    const actions = document.querySelector('#desktop-product-actions')?.getBoundingClientRect();
    return document.documentElement.dir === 'rtl' && gallery && actions && gallery.left >= actions.right;
  })()`));
  ok(rtlMirrored, 'desktop Arabic product mirrors gallery and information columns', rtlMirrored ? '' : JSON.stringify({
    sofaName, rtlProduct,
    direction: await js('document.documentElement.dir'),
    bounds: await js(`['desktop-product-gallery', 'desktop-product-actions'].map(id => document.getElementById(id)?.getBoundingClientRect().toJSON())`),
  }));

  // 9. Nothing went to the internet.
  ok(outside.length === 0, 'nothing was sent outside this computer', outside.join(', '));

  const fails = steps.filter((s) => !s.passed).length;
  console.log(fails ? `\n${fails} website browser checks failed.` : `\nAll ${steps.length} website browser checks passed.`);
  if (outFile) { fs.mkdirSync(path.dirname(outFile), { recursive: true }); fs.writeFileSync(outFile, JSON.stringify({ version: 1, steps }, null, 2)); }
  app.exit(fails ? 1 : 0);
}
main().catch((e) => { console.log('FAIL  ' + (e && e.stack)); app.exit(1); });
