// Website version: tests the real code on this computer with stand-ins (no browser, no keys, nothing sent anywhere).
// The browser test (scripts/website-browser-test.js) checks the built website itself.
// Usage: node scripts/website-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const ts = require('typescript');
const YAML = require('yaml');

const root = path.join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('PASS  ' + m); } else { fails++; console.log('FAIL  ' + m); } };
const file = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webtest-'));
const compile = (rel) => {
  const out = path.join(tmp, rel.replace(/[\\/]/g, '_').replace(/\.tsx?$/, '.js'));
  fs.writeFileSync(out, ts.transpileModule(file(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.React } }).outputText);
  return out;
};
const cfgPath = compile('src/config/server.ts');
const CFG = require(cfgPath);
const APP_URL = CFG.WEB_APP_URL;
const APP_PATH = new URL(APP_URL).pathname;

// ---------- stand-ins: the page (window, address bar, history) and the phone or browser
const S = { os: 'web', calls: [] };
function setPage(url, extra = {}) {
  const u = new URL(url);
  const calls = S.calls;
  const loc = { href: u.href, origin: u.origin, hostname: u.hostname, protocol: u.protocol, pathname: u.pathname, search: u.search, hash: u.hash };
  global.window = {
    location: loc, innerWidth: extra.width ?? 1400,
    history: { state: null, replaceState: (s, t, to) => { calls.push(['replaceState', to]); const n = new URL(to, u.origin); Object.assign(loc, { href: n.href, pathname: n.pathname, search: n.search, hash: n.hash }); } },
    addEventListener() {}, removeEventListener() {},
  };
  const store = new Map(Object.entries(extra.session ?? {}));
  global.sessionStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
}
const RN = { get Platform() { return { OS: S.os, select: (o) => o[S.os] ?? o.default }; }, AppState: { addEventListener() { return { remove() {} }; }, currentState: 'active' }, Linking: { getInitialURL: async () => null, addEventListener() {} } };
const fakeSb = {
  auth: {
    signInWithOAuth: async (a) => { S.calls.push(['oauth', a]); return { data: { url: 'https://example.supabase.co/auth/v1/authorize' }, error: null }; },
    signUp: async (a) => { S.calls.push(['signUp', a]); return { data: { session: null }, error: null }; },
    resetPasswordForEmail: async (...a) => { S.calls.push(['reset', a]); return { error: null }; },
    resend: async (a) => { S.calls.push(['resend', a]); return { error: null }; },
    updateUser: async (...a) => { S.calls.push(['updateUser', a]); return { error: null }; },
    setSession: async (a) => { S.calls.push(['setSession', a]); return S.setSessionError ? { error: S.setSessionError } : { error: null }; },
    exchangeCodeForSession: async (c) => { S.calls.push(['exchange', c]); return { error: null }; },
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange() {}, startAutoRefresh() {}, stopAutoRefresh() {},
  },
  rpc: async () => ({ data: null, error: null }),
};
const errorKind = (e) => (/network|fetch|offline/i.test(String(e?.message ?? e)) ? 'offline' : 'other');
let stubs = {};
const orig = Module._load;
Module._load = function (req, ...rest) { return Object.prototype.hasOwnProperty.call(stubs, req) ? stubs[req] : orig.call(this, req, ...rest); };
const sitePath = compile('src/core/site.ts');
const modePath = compile('src/data/mode.ts');
const authPath = compile('src/data/server/auth.ts');
const authUrlPath = compile('src/data/authUrl.ts');
const backPath = compile('src/core/webBack.ts');
const photosPath = compile('src/ui/webPhotos.ts');
const fresh = (p) => { delete require.cache[require.resolve(p)]; return require(p); };
function loadSite(env) {
  if (env) process.env.EXPO_PUBLIC_VM_WEB = env; else delete process.env.EXPO_PUBLIC_VM_WEB;
  stubs = { 'react-native': RN, '../config/server': CFG };
  return fresh(sitePath);
}
function loadMode(env) {
  const site = loadSite(env);
  stubs = { 'react-native': RN, '../config/server': CFG, '../core/site': site };
  return fresh(modePath);
}
function loadAuth(env) {
  const site = loadSite(env);
  stubs = {
    'react-native': RN, '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
    '../../config/server': CFG, '../../terms': { TERMS_VERSION: 't' },
    './actions': { installServerActions() {}, installServerPhone() {}, installServerTickets() {}, retryWaiting() {} },
    '../phone': { normalizeRaw: (x) => x }, '../password': { passwordOk: () => true, passwordProblem: () => null },
    '../appSettings': { phoneRequired: () => false, setPublicSettings() {} }, './client': { errorKind, sb: () => fakeSb },
    './photos': { chatPhotoUrl() {}, ticketPhotoUrl() {} }, '../../core/pics': { picResolvers: {} },
    './sync': { ensureLive() {}, loadAll() {}, net: () => ({ me: null }), setNet: (p) => S.calls.push(['setNet', p]), signedOut() {}, startFor() {} },
    '../../core/push': { unregisterPush: async () => {} }, '../authUrl': fresh(authUrlPath), '../../core/site': site,
    'expo-web-browser': { openAuthSessionAsync: async () => ({ type: 'cancel' }) },
  };
  return fresh(authPath);
}
const call = (n) => S.calls.filter((c) => c[0] === n);
const realSetInterval = global.setInterval;

(async () => {
  global.setInterval = () => 0; // initServer's 30-second check is not needed here
  // ---------------------------------------------------------------- 1. where the website lives
  ok(APP_URL === 'https://villagemarketsa.com/app/' && /export const WEB_APP_URL = /.test(file('src/config/server.ts')), 'WEB_APP_URL in src/config/server.ts is the one place for the address (https://villagemarketsa.com/app/)');
  const others = ['src', 'scripts', '.github', 'app.config.js', 'public'].flatMap(function walk(p) { const a = path.join(root, p); return fs.statSync(a).isDirectory() ? fs.readdirSync(a).flatMap((f) => walk(path.join(p, f))) : [p]; })
    .filter((p) => /\.(ts|tsx|js|yml|html|json|webmanifest)$/.test(p) && p !== 'src/config/server.ts' && !p.startsWith('scripts/fixtures'))
    .filter((p) => /['"`]https:\/\/[^'"`]*village-marketplace\/app/.test(file(p).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')));
  ok(others.every((p) => /website-test|website-browser-test|website\.yml/.test(p)), 'no other app file writes the address (the build, Google, email links and the manifest all read WEB_APP_URL)' + (others.length ? ': ' + others.join(', ') : ''));
  const site = loadSite();
  ok(site.computePublicSite('web', { hostname: 'yasir7709.github.io', protocol: 'https:' }, false) && site.computePublicSite('web', { hostname: 'villagemarket.example', protocol: 'https:' }, false)
    && site.computePublicSite('web', { hostname: '127.0.0.1', protocol: 'http:' }, true)
    && !site.computePublicSite('web', { hostname: '127.0.0.1', protocol: 'http:' }, false) && !site.computePublicSite('web', { hostname: 'localhost', protocol: 'http:' }, false)
    && !site.computePublicSite('ios', { hostname: 'yasir7709.github.io', protocol: 'https:' }, true) && !site.computePublicSite('android', null, true),
    'public website = the published build, or any address that is not this computer; never the iPhone or Android app');
  ok(site.webBasePath() === '/app', 'the build folder (Expo base URL) comes from WEB_APP_URL: /app');
  // app.config.js: the base URL only for the website build.
  const conf = require(path.join(root, 'app.config.js'));
  const base = JSON.parse(file('app.json')).expo;
  delete process.env.VM_WEB;
  const normal = conf({ config: base });
  process.env.VM_WEB = 'public';
  const pub = conf({ config: base });
  delete process.env.VM_WEB;
  ok(!normal.experiments?.baseUrl && pub.experiments?.baseUrl === '/app' && normal.ios.bundleIdentifier === pub.ios.bundleIdentifier, 'the sub-folder is used only for the website build (the iPhone and Android builds are unchanged)');

  // ---------------------------------------------------------------- 2. demo switches do nothing on the public website
  const S0 = { os: 'web' };
  for (const [label, url, env, want] of [
    ['public website, ?data=demo', APP_URL + '?data=demo', null, 'server'],
    ['public website, ?as=u_user1&scene=moderation', APP_URL + '?as=u_user1&scene=moderation&single', null, 'server'],
    ['public website, wide PC window', APP_URL, null, 'server'],
    ['published build opened from this computer, ?data=demo', 'http://127.0.0.1:8080/app/?data=demo&as=u_user1', 'public', 'server'],
    ['local preview, ?data=demo (still works for tests)', 'http://127.0.0.1:8080/?data=demo', null, 'demo'],
    ['local preview, wide window (three phones)', 'http://127.0.0.1:8080/', null, 'demo'],
  ]) {
    S.os = S0.os;
    setPage(url, { width: 1400 });
    const m = loadMode(env);
    ok(m.dataMode() === want, `${label} → ${want === 'server' ? 'the real server' : 'demo data'}`);
  }
  setPage(APP_URL + '?single&as=u_user1&screen=adminDash&theme=dark&kb=300&w=500&textScale=2&hold=starting&badgeN=5');
  const s2 = loadSite();
  ok(s2.previewSearch() === '' && [...s2.previewQuery().keys()].length === 0, 'public website: the preview switches (?single, ?as, ?screen, ?theme, ?kb, ?w, ?textScale, ?hold, ?badgeN) read as empty');
  setPage('http://127.0.0.1:8080/?single&as=u_user1');
  ok(loadSite().previewSearch().includes('as=u_user1'), 'this computer: the preview switches still work for pictures and tests');
  const uses = ['src/App.tsx', 'src/core/Shell.tsx', 'src/theme.ts', 'src/ui/keyboard.tsx', 'src/ui/kit.tsx', 'src/data/previewScenes.ts', 'src/data/mode.ts'];
  ok(uses.every((p) => !/window\.location\.search|location\?\.search/.test(file(p))), 'every preview switch goes through previewSearch() (no other reading of the address bar)');
  const app = file('src/App.tsx');
  ok(/const preview = Platform\.OS === 'web' && !PUBLIC_SITE && width >= 1000/.test(app), 'the three-phone demo preview is never shown on the public website');

  // ---------------------------------------------------------------- 3. sign-in on the website
  S.os = 'web';
  setPage(APP_URL);
  let auth = loadAuth();
  S.calls = [];
  let r = await auth.signInWithProvider('google', 'en');
  const o = call('oauth')[0]?.[1];
  ok(r.ok && o?.provider === 'google' && o.options.redirectTo === APP_URL && o.options.skipBrowserRedirect === false && global.sessionStorage.getItem('vm-oauth-started') === 'google',
    'Google on the website returns to the exact address with the sub-folder (' + o?.options.redirectTo + '), not just the domain');
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
  S.calls = [];
  r = await auth.signInWithProvider('google', 'en');
  ok(!r.ok && r.kind === 'offline' && !call('oauth').length, 'no internet on the website → the offline message (the page does not go to Google)');
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
  S.calls = [];
  await auth.signUp({ email: 'a@b.co', password: 'longpassword1', firstName: 'A', area: 'rsi', lang: 'en', phone: null });
  await auth.forgotPassword('a@b.co');
  await auth.sendResetCode('a@b.co');
  await auth.resendCode('a@b.co', 'recovery');
  await auth.resendCode('a@b.co', 'signup');
  await auth.resendConfirm('a@b.co');
  await auth.changeEmail('new@b.co');
  const webLinks = [call('signUp')[0][1].options.emailRedirectTo, call('reset')[0][1][1].redirectTo, call('reset')[1][1][1].redirectTo, call('reset')[2][1][1].redirectTo, call('resend')[0][1].options.emailRedirectTo, call('resend')[1][1].options.emailRedirectTo, call('updateUser')[0][1][1].emailRedirectTo];
  ok(webLinks.every((x) => x === APP_URL), 'sign-up, confirm, resend, forgot password and change email started on the website send links back to the website (with the sub-folder)', webLinks.join(' '));
  // The iPhone and Android apps: exactly the calls they made before.
  for (const osName of ['ios', 'android']) {
    S.os = osName;
    const a2 = loadAuth();
    S.calls = [];
    await a2.signUp({ email: 'a@b.co', password: 'longpassword1', firstName: 'A', area: 'rsi', lang: 'en', phone: null });
    await a2.forgotPassword('a@b.co');
    await a2.sendResetCode('a@b.co');
    await a2.resendCode('a@b.co', 'recovery');
    await a2.resendCode('a@b.co', 'signup');
    await a2.changeEmail('new@b.co');
    ok(call('signUp')[0][1].options.emailRedirectTo === 'villagemarket://auth' && call('reset')[0][1][1].redirectTo === 'villagemarket://auth'
      && call('reset')[1][1].length === 1 && call('reset')[2][1].length === 1 && !('options' in call('resend')[0][1]) && call('updateUser')[0][1].length === 1,
      `${osName}: email links are unchanged (villagemarket://auth where they were set, nothing added elsewhere)`);
  }
  S.os = 'android';
  S.calls = [];
  await loadAuth().signInWithProvider('google', 'en');
  ok(call('oauth')[0][1].options.redirectTo === 'villagemarket://auth', 'android: Google still returns to villagemarket://auth');
  ok(/p === 'apple' \? SIGN_IN_WITH\.apple && Platform\.OS === 'ios'/.test(file('src/screens/signin.tsx')) && /demo \|\|/.test(file('src/screens/signin.tsx')), 'Sign in with Apple shows only on iPhone (the website is never in demo mode, so it never shows there)');
  // Coming back to the website from Google or an email link.
  const back = async (url, session) => {
    S.os = 'web';
    S.calls = [];
    setPage(url, { session });
    S.setSessionError = null;
    const a = loadAuth();
    await a.initServer();
    return { a, ret: a.takeWebAuthReturn(), url: global.window.location.href };
  };
  let b = await back(APP_URL + '#access_token=AT1&refresh_token=RT1&expires_in=3600&token_type=bearer&provider_token=x', { 'vm-oauth-started': 'google' });
  ok(call('setSession')[0]?.[1].access_token === 'AT1' && b.ret?.result === 'ok' && b.url === APP_URL && call('replaceState')[0]?.[1] === APP_PATH,
    'back from Google: signed in, and the address bar is cleaned to ' + APP_PATH);
  b = await back(APP_URL + '?error=access_denied&error_description=The+user+denied', { 'vm-oauth-started': 'google' });
  ok(b.ret?.result === 'cancelled' && !call('setSession').length && b.url === APP_URL, 'Google cancelled: back on the website with no message, the address cleaned');
  b = await back(APP_URL + '#error=server_error&error_description=Unable+to+exchange+external+code', { 'vm-oauth-started': 'google' });
  ok(b.ret?.result === 'failed' && b.ret.google === true && b.url === APP_URL, 'Google failed: the Google message (same as the app)');
  b = await back(APP_URL + '#access_token=AT2&refresh_token=RT2&type=recovery');
  ok(b.ret?.result === 'ok' && call('setNet').some((c) => c[1].recovery === true) && b.url === APP_URL, 'an email link (new password) opens the website and goes to "choose a new password"');
  b = await back(APP_URL + '#access_token=AT3&refresh_token=RT3&type=signup');
  ok(b.ret?.result === 'ok' && call('setNet').some((c) => c[1].confirmed === true), 'an email link (confirm email) opens the website and confirms');
  b = await back(APP_URL + '?x=1');
  ok(b.ret === null && !call('replaceState').length, 'a normal visit: nothing to read, the address is left alone');
  const shell = file('src/core/Shell.tsx');
  ok(/takeWebAuthReturn\(\)/.test(shell) && /r\.result === 'offline' \? L0\.t\('eOffline'\) : r\.google \? L0\.t\('siProviderFailed', \{ p: 'Google' \}\)/.test(shell) && /r\.result === 'cancelled'/.test(shell), 'the website shows the same messages as the app: offline, "Signing in with Google did not work…", nothing when cancelled');
  ok(/storage: secureStorage\(\)/.test(file('src/data/server/client.ts')) && /localStorage\.setItem/.test(file('src/data/server/client.ts')) && /persistSession: true/.test(file('src/data/server/client.ts')), 'the website keeps the sign-in in the browser\'s storage (stays signed in after closing the browser)');

  // ---------------------------------------------------------------- 4. the Back button
  const wb = require(backPath);
  const H = { entries: [{ s: null }], i: 0 };
  const listeners = [];
  const fakeWin = {
    history: {
      get state() { return H.entries[H.i].s; },
      pushState: (s) => { H.entries = H.entries.slice(0, H.i + 1); H.entries.push({ s }); H.i++; },
      back: () => { if (H.i > 0) { H.i--; setTimeout(() => listeners.forEach((f) => f({})), 0); } else H.left = true; },
    },
    addEventListener: (t, f) => listeners.push(f), removeEventListener() {},
  };
  const A = { stack: 1, sheet: 0, tab: 'home' };
  const atHome = () => A.stack === 1 && A.sheet === 0 && A.tab === 'home';
  const goBack = () => { if (A.sheet) { A.sheet--; return true; } if (A.stack > 1) { A.stack--; return true; } if (A.tab !== 'home') { A.tab = 'home'; return true; } return false; };
  const c = wb.connectBrowserBack(fakeWin, atHome, goBack);
  const tick = () => new Promise((res) => setTimeout(res, 5));
  const press = async () => { if (H.i === 0) { H.left = true; return; } H.i--; listeners.forEach((f) => f({})); await tick(); };
  A.tab = 'chats'; c.sync(); A.stack = 2; c.sync(); A.sheet = 1; c.sync();
  ok(H.entries.length === 2 && H.i === 1, 'one extra history entry while not on Home (same address, so refreshing works)');
  await press();
  ok(A.sheet === 0 && A.stack === 2 && H.i === 1 && !H.left, 'Back 1: closes the sheet, stays on the website');
  await press();
  ok(A.stack === 1 && A.tab === 'chats' && H.i === 1 && !H.left, 'Back 2: leaves the chat / post page');
  await press();
  ok(A.tab === 'home' && H.i === 0 && !H.left, 'Back 3: goes to the Home tab');
  await press();
  ok(H.left === true, 'Back 4: on Home, Back leaves the website');
  H.left = false; H.entries = [{ s: null }]; H.i = 0;
  A.stack = 2; c.sync(); A.stack = 1; c.sync(); await tick();
  ok(H.i === 0 && H.entries.length >= 1 && !H.left, 'reaching Home by tapping in the app removes the extra entry quietly (the next Back leaves)');
  const kit = file('src/ui/kit.tsx');
  ok(/addBackLayer\(\(\) => closeRef\.current\?\.\(\)\)/.test(kit) && /Platform\.OS !== 'web' \|\| !visible \|\| !onClose/.test(kit) && /connectBrowserBack\(window as any, atHome, goBack\)/.test(shell) && /saleWindow\.close\(\)/.test(shell) && /setViewer\(null\)/.test(shell),
    'Back closes bottom sheets, the photo viewer, confirm windows and the sale window; only on the website');
  ok(/hardwareBackPress/.test(shell), 'the apps keep their own Back (unchanged)');

  // ---------------------------------------------------------------- 5. photos
  const wp = require(photosPath);
  const jpg = { uri: 'blob:1', mimeType: 'image/jpeg', fileSize: 3e6, width: 4000, height: 3000 };
  ok(wp.webPhotoProblem(jpg) === null && wp.webPhotoProblem({ ...jpg, mimeType: 'application/pdf' }) === 'not_photo' && wp.webPhotoProblem({ ...jpg, fileSize: 25 * 1024 * 1024 }) === 'too_big'
    && wp.webPhotoProblem({ ...jpg, width: 0, height: 0 }) === 'not_photo' && wp.webPhotoProblem({ uri: 'x', fileName: 'a.HEIC', width: 10, height: 10 }) === null,
    'photo checks: a photo passes; a PDF is "not a photo"; over 20 MB is "too big"; a file the browser cannot open is "not a photo"');
  const sorted = wp.sortWebPhotos([jpg, { ...jpg, mimeType: 'text/plain' }, jpg, jpg], 2);
  ok(sorted.ok.length === 2 && sorted.problem === 'not_photo' && sorted.dropped === 1, 'several photos at once: bad files are left out with a message, and never more than the limit');
  ok(wp.WEB_PHOTO_WIDTH === 1280 && wp.WEB_PHOTO_QUALITY === 0.7 && /resize: \{ width: 1280 \}/.test(file('src/screens/shared.tsx')) && /compress: 0\.7/.test(file('src/screens/shared.tsx')), 'photos are made smaller like in the app (1280 px wide, JPEG 70%) before the app\'s upload limits');
  const shared = file('src/screens/shared.tsx');
  ok(/if \(Platform\.OS === 'web'\) return fromBrowser\(true\)/.test(shared) && /if \(Platform\.OS === 'web'\) return fromBrowser\(false\)/.test(shared) && /allowsMultipleSelection: max > 1/.test(shared) && /webPhotoTooBig/.test(shared) && /webNotPhoto/.test(shared),
    'Add photo, chat photos, tickets and the profile photo: gallery (several at once) and camera from the browser, with clear messages');

  // ---------------------------------------------------------------- 6. notifications, refresh, swiping, keyboard
  ok(/Platform\.OS === 'ios' \|\| \(Platform\.OS === 'android' && ANDROID_PUSH_ENABLED\)/.test(file('src/core/push.ts')) && /Platform\.OS === 'web' \? null : <T size=\{14\} color=\{C\.sub\} style=\{\{ marginTop: 8 \}\} lh=\{21\}>\{L\.t\('nPushOff'\)\}/.test(file('src/screens/alertsui.tsx')),
    'no notification permission page or phone-notification line on the website (live badges and messages still update)');
  ok(/Platform\.OS === 'web' && onRefresh \? <WebRefresh/.test(kit) && /WebPagerArrows/.test(file('src/screens/item.tsx')) && /WebPagerArrows/.test(file('src/screens/postbody.tsx')) && /ArrowLeft/.test(file('src/ui/PhotoViewer.tsx')),
    'mouse: a Refresh button where pull-to-refresh is, arrows on post photos, ← → and Esc in the photo viewer');
  ok(!/onLongPress/.test(['src/screens', 'src/ui', 'src/core'].flatMap((d) => fs.readdirSync(path.join(root, d)).map((f) => file(path.join(d, f)))).join('')), 'no long-press-only actions in the app (moving photos in a post works by pressing and dragging with a mouse too)');
  const web = file('src/core/web.tsx');
  ok(/visualViewport/.test(web) && /window\.scrollTo\(0, 0\)/.test(web) && /useWebViewportHeight/.test(app), 'keyboard: the app is as high as the visible page, so the text box and the main button stay above it (iPhone Safari)');

  // ---------------------------------------------------------------- 7. the page, the manifest, the icons
  const html = file('public/index.html');
  ok(/<title>Village Marketplace \| سوق القرية<\/title>/.test(html) && /name="description"/.test(html) && /rel="icon" type="image\/png" href="favicon\.png"/.test(html) && /<html lang="ar" dir="rtl">/.test(html) && /#root \{[^}]*direction: ltr/.test(html),
    'page title, description, favicon, and the page language and direction (the app lays itself out, as on iPhone)');
  ok(/maximum-scale=1/.test(html) && /interactive-widget=resizes-content/.test(html) && /touch-action: manipulation/.test(html), 'no zoom or jump when a text box is tapped');
  ok(/name="apple-itunes-app" content="app-id=6852365218"/.test(html) && CFG.IOS_APP_STORE_ID === '6852365218', 'Apple\'s Smart App Banner for the App Store app (App ID 6852365218)');
  ok(/rel="manifest" href="manifest\.webmanifest"/.test(html) && /rel="apple-touch-icon" href="icons\/apple-touch-icon\.png"/.test(html), 'manifest and Apple touch icon are linked');
  const mf = JSON.parse(file('public/manifest.webmanifest'));
  const png = (p) => { const b = fs.readFileSync(path.join(root, 'public', p)); return b.slice(1, 4).toString() === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };
  ok(mf.name === 'Village Marketplace' && mf.short_name === 'VillageMarket' && mf.display === 'standalone' && mf.background_color === '#2C3E24' && mf.theme_color === '#2C3E24',
    'manifest: "Village Marketplace", "VillageMarket", standalone, #2C3E24');
  ok(mf.icons.every((i) => { const s = png(i.src); return s && `${s[0]}x${s[1]}` === i.sizes; }) && mf.icons.some((i) => i.sizes === '192x192') && mf.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any') && mf.icons.some((i) => i.purpose === 'maskable')
    && String(png('icons/apple-touch-icon.png')) === '180,180', 'icons 192, 512 and maskable 512 (real PNG sizes), Apple touch icon 180');
  const bs = file('scripts/build-site.js');
  ok(/start_url: `\$\{base\}\/`/.test(bs) && /scope: `\$\{base\}\/`/.test(bs) && /version\.json/.test(bs) && /EXPO_PUBLIC_VM_WEB: 'public'/.test(bs), 'the website build sets the start address to the sub-folder and writes version.json');
  ok(/cache: 'no-store'/.test(web) && /newerBuild/.test(web) && /http-equiv="Cache-Control" content="no-cache/.test(html), 'no old version after publishing: the page is not cached and a newer build is loaded');
  ok(/beforeinstallprompt/.test(web) && /isAndroidChrome/.test(web) && /HINT_KEY, '1'/.test(web), 'Android Chrome: a small one-time "Add to Home screen" hint that does not come back after closing');

  // ---------------------------------------------------------------- 8. the site pages (web/site)
  const idx = file('web/site/index.html');
  ok(idx.includes('href="app/">Browse Marketplace') && idx.includes('href="app/">تصفح السوق') && idx.includes('https://apps.apple.com/app/id6852365218')
    && ['privacy.html', 'terms.html', 'support.html', 'delete-account.html'].every((p) => file('web/site/site.js').includes(p)), 'the landing has marketplace and App Store links in both languages and a legal footer');
  ok(fs.existsSync(path.join(root, 'web/site/.nojekyll')), 'web/site/.nojekyll (GitHub Pages must not hide the app\'s _expo folder)');
  ok(file('web/site/CNAME').trim() === new URL(APP_URL).hostname, 'CNAME matches the public app domain');
  // 404.html: run its script with different addresses.
  const nf = file('web/site/404.html');
  const script = nf.match(/<script>([\s\S]*?)<\/script>/)[1];
  const run404 = (p, search = '', hash = '') => { let to = null; new Function('location', script)({ pathname: p, search, hash, replace: (u) => { to = u; } }); return to; };
  ok(run404(APP_PATH + 'chat/12') === APP_PATH && run404(APP_PATH.slice(0, -1)) === APP_PATH && run404(APP_PATH + 'x', '?a=1', '#b') === APP_PATH + '?a=1#b' && run404('/nothing.html') === null,
    '404.html: any address in the app folder goes back to the app (refresh never shows a 404); other addresses show a short page');
  ok(/href="\/privacy\.html"/.test(nf) && /src="\/logo\.png"/.test(nf), '404.html links work from any depth');

  // ---------------------------------------------------------------- 9. privacy text (app and website)
  const pr = require(compile('src/privacy.ts')).PRIVACY;
  const prHtml = file('web/site/privacy.html');
  ok(pr.en.updated === 'Last updated: 1 January 2027' && pr.ar.updated === 'آخر تحديث: 1 يناير 2027' && prHtml.includes('Last updated: 1 January 2027') && prHtml.includes('آخر تحديث: 1 يناير 2027'),
    'privacy "last updated" is 1 January 2027 in the app and on the website, in both languages');
  const has = (d, i, s) => d.sections[i].p.includes(s) && prHtml.includes(s.replace(/'/g, '&#39;')) || (d.sections[i].p.includes(s) && prHtml.includes(s));
  ok(has(pr.en, 4, 'Brevo sends authentication emails through Supabase SMTP. We use Gmail for support correspondence.')
    && has(pr.ar, 4, 'ترسل Brevo رسائل المصادقة عبر خدمة SMTP في Supabase، ونستخدم Gmail لمراسلات الدعم.')
    && [pr.en, pr.ar].every((doc) => prHtml.includes(`<h2>${doc.sections[4].h}</h2><p>${doc.sections[4].p}</p>`)),
  'privacy section 5 describes Brevo and Gmail and matches the app and website in both languages');
  ok(has(pr.en, 0, 'The app is meant for people living in or visiting the areas shown in the app, in Saudi Arabia.') && has(pr.ar, 0, 'والتطبيق مخصص لمن يسكنون في المناطق الظاهرة فيه أو يزورونها، في المملكة العربية السعودية.'), 'privacy a) "Who we are": for people living in or visiting the areas in the app, in Saudi Arabia (both languages, app and website)');
  ok(has(pr.en, 2, 'We use your data because it is needed to give you the service you asked for; with your consent for the optional things (phone number, profile photo, notifications and translation); and to keep users safe and meet legal duties.')
    && has(pr.ar, 2, 'ونستخدم بياناتك لأنها لازمة لتقديم الخدمة التي طلبتها، وبموافقتك للأمور الاختيارية (رقم الجوال والصورة الشخصية والإشعارات والترجمة)، ولحماية المستخدمين والوفاء بالالتزامات النظامية.'), 'privacy b) "How we use it": needed for the service, consent for the optional things, safety and legal duties');
  ok(has(pr.en, 6, 'If you are outside Saudi Arabia, you can also complain to the data protection authority where you live.') && has(pr.ar, 6, 'وإذا كنت خارج المملكة فيمكنك أيضًا تقديم شكوى إلى جهة حماية البيانات في البلد الذي تعيش فيه.'), 'privacy c) "Your rights": the data protection authority where you live, outside Saudi Arabia');
  ok(pr.en.sections[7].p.endsWith("On the website, your sign-in is kept in your browser's storage on your device until you log out.") && pr.ar.sections[7].p.endsWith('وعلى الموقع يُحفظ تسجيل دخولك في تخزين المتصفح على جهازك حتى تسجّل الخروج.') && prHtml.includes('your browser&#39;s storage') === false && prHtml.includes("your browser's storage"),
    'privacy "Age and safety": on the website the sign-in is kept in the browser until you log out');

  // ---------------------------------------------------------------- 10. words and the version
  const shown = [file('src/strings14.ts'), html, JSON.stringify(mf), ...['index', 'privacy', 'terms', 'support', 'delete-account', '404'].map((p) => file(`web/site/${p}.html`))].join(' ');
  ok(!/\bfree\b|مجان|\bfees?\b|رسوم|google play|android|أندرويد|جوجل بلاي/i.test(shown), 'no "free", fees, "Google Play" or "Android" in the website texts and pages');
  const appText = ['src/i18n.ts', ...fs.readdirSync(path.join(root, 'src')).filter((f) => /^strings\d*\.ts$/.test(f)).map((f) => 'src/' + f)].map(file).join(' ');
  ok(!/App Store/.test(file('src/strings14.ts')) && (appText.match(/App Store/g) || []).length === (file('src/i18n.ts') + fs.readdirSync(path.join(root, 'src')).filter((f) => /^strings\d*\.ts$/.test(f) && f !== 'strings14.ts').map((f) => file('src/' + f)).join(' ')).split('App Store').length - 1, 'the App Store is named only on the website pages (no new mention inside the app)');
  ok(JSON.parse(file('app.json')).expo.version === '1.0.1' && JSON.parse(file('package.json')).version === '1.0.1', 'the app version is 1.0.1');

  // ---------------------------------------------------------------- 11. the Website workflow
  const wf = YAML.parse(file('.github/workflows/website.yml'));
  const on = wf.on ?? wf[true];
  ok(on && Object.keys(on).join() === 'workflow_dispatch', 'the Website workflow runs only with "Run workflow" (never on push)');
  const steps = wf.jobs.website.steps;
  const all = steps.map((s) => (s.run ?? '') + JSON.stringify(s.with ?? {}) + JSON.stringify(s.env ?? {})).join('\n');
  ok(/secrets\.SITE_DEPLOY_TOKEN/.test(all) && !/gh[pousr]_[A-Za-z0-9]{20,}|github_pat_/.test(file('.github/workflows/website.yml')), 'it reads the secret SITE_DEPLOY_TOKEN; no token in any file');
  ok(/npm ci/.test(all) && /npx tsc --noEmit/.test(all) && /flows-test\.js/.test(all) && /website-test\.js/.test(all) && /build-site\.js dist-site/.test(all) && /website-browser-test\.js/.test(all), 'it installs, type checks, runs the tests, builds the website and tests it in a browser');
  ok(steps.some((s) => s.with?.repository === '${{ env.SITE_REPO }}') && wf.env.SITE_REPO === 'Yasir7709/village-marketplace' && /rsync -a dist-site\/ site-repo\/app\//.test(all) && !/--delete/.test(all) && !/git rm|rm -rf site-repo/.test(all),
    'it publishes the app into app/ of Yasir7709/village-marketplace without deleting anything else');
  ok(['index.html', 'privacy.html', 'terms.html', 'support.html', 'delete-account.html', 'logo.png', 'favicon.png'].every((f) => all.includes(f)) && /cp "web\/site\/\$f" "site-repo\/\$f"/.test(all), 'the site pages go to the root of the public repository');
  ok(/for f in .*\bCNAME\b/.test(all) && /git add .*\bCNAME\b/.test(all), 'the workflow copies and stages CNAME at the Pages root');

  global.setInterval = realSetInterval;
  console.log(fails ? `\n${fails} website checks failed.` : `\nAll ${passes} website checks passed.`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
