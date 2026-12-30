// Tests the real Google sign-in code (src/data/server/auth.ts: signInWithProvider, signInWithGoogleIos, handleAuthUrl) on
// this computer, with stand-ins for Supabase, Google, the phone and the secure sign-in window. No keys, nothing sent anywhere.
// iPhone (GOOGLE_IOS_CLIENT_ID set): straight to Google. Android, web and iPhone with an empty Client ID: the old way via Supabase.
// Usage: node scripts/google-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const nodeCrypto = require('crypto');
const ts = require('typescript');

const root = path.join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('PASS  ' + m); } else { fails++; console.log('FAIL  ' + m); } };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gtest-'));
const compile = (rel, out) => {
  const js = ts.transpileModule(fs.readFileSync(path.join(root, rel), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  fs.writeFileSync(path.join(tmp, out), js);
};
compile('src/data/server/auth.ts', 'auth.js');
compile('src/data/authUrl.ts', 'authUrl.js');
compile('src/config/server.ts', 'server.js');
const realCfg = require(path.join(tmp, 'server.js'));
const cfg = { ...realCfg }; // the real values; a test can empty the iPhone Client ID

// ---------- stand-ins
const S = { os: 'ios', calls: [], session: null, oauth: null, window: null, setSessionError: null, net: null, token: null, idTok: null, meta: null };
let runN = 0;
const reset = (o = {}) => { runN++; return Object.assign(S, { calls: [], session: null, oauth: { data: { url: 'https://example.supabase.co/auth/v1/authorize?provider=google' }, error: null }, window: { type: 'success', url: `villagemarket://auth#access_token=AT${runN}&refresh_token=RT${runN}&expires_in=3600&token_type=bearer` }, setSessionError: null, net: { isConnected: true, isInternetReachable: true }, token: null, idTok: null, meta: { given_name: 'Omar', full_name: 'Omar Ali' } }, o); };
const fakeSb = {
  auth: {
    signInWithOAuth: async (a) => { S.calls.push(['oauth', a]); if (S.oauth instanceof Error) throw S.oauth; return S.oauth; },
    setSession: async (a) => { S.calls.push(['setSession', a]); await new Promise((r) => setTimeout(r, 5)); if (S.setSessionError) return { error: S.setSessionError }; S.session = { user: { id: 'g-user' } }; return { error: null }; },
    exchangeCodeForSession: async (c) => { S.calls.push(['exchange', c]); S.session = { user: { id: 'g-user' } }; return { error: null }; },
    getSession: async () => ({ data: { session: S.session } }),
    signInWithIdToken: async (a) => {
      S.calls.push(['idToken', a]);
      if (S.idTok instanceof Error) throw S.idTok;
      if (S.idTok) return S.idTok;
      S.session = { user: { id: 'g-user' } };
      return { data: { user: { id: 'g-user', user_metadata: S.meta }, session: S.session }, error: null };
    },
  },
  from: (table) => {
    const q = { table, eqs: [] };
    const b = { update: (v) => { q.update = v; return b; }, eq: (k, v) => { q.eqs.push([k, v]); return b; }, then: (res) => { S.calls.push(['profile', q]); return Promise.resolve({ error: null }).then(res); } };
    return b;
  },
};
const errorKind = (e) => (/network|fetch|offline|timeout/i.test(String(e?.message ?? e)) ? 'offline' : 'other');
const stubs = {
  'react-native': { get Platform() { return { OS: S.os }; }, AppState: { addEventListener() {}, currentState: 'active' }, Linking: { getInitialURL: async () => null, addEventListener() {} } },
  '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
  '../../config/server': cfg,
  '../../terms': { TERMS_VERSION: 't' },
  './actions': { installServerActions() {}, installServerPhone() {}, installServerTickets() {}, retryWaiting() {} },
  '../phone': { normalizeRaw: (x) => x },
  '../password': { passwordOk: () => true, passwordProblem: () => null },
  '../appSettings': { phoneRequired: () => false, setPublicSettings() {} },
  './client': { errorKind, sb: () => fakeSb },
  './photos': { chatPhotoUrl() {}, ticketPhotoUrl() {} },
  '../../core/pics': { picResolvers: {} },
  './sync': { ensureLive() {}, loadAll() {}, net: () => ({ me: null }), setNet: (p) => S.calls.push(['setNet', p]), signedOut() {}, startFor() {} },
  '../../core/push': { unregisterPush: async () => {} },
  '../authUrl': require(path.join(tmp, 'authUrl.js')),
  // The website's return address (the real rule is tested in scripts/website-test.js).
  '../../core/site': { webReturnUrl: () => cfg.WEB_APP_URL },
  'expo-web-browser': { openAuthSessionAsync: async (url, redirect) => { S.calls.push(['window', url, redirect]); if (S.window instanceof Error) throw S.window; return typeof S.window === 'function' ? S.window(url, redirect) : S.window; } },
  // Secure random bytes and SHA-256 from this computer, the same results expo-crypto gives on the phone.
  'expo-crypto': {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' }, CryptoEncoding: { HEX: 'hex', BASE64: 'base64' },
    getRandomBytes: (n) => { S.calls.push(['random', n]); return new Uint8Array(nodeCrypto.randomBytes(n)); },
    digestStringAsync: async (alg, data, o) => { if (alg !== 'SHA-256') throw new Error('not SHA-256'); return nodeCrypto.createHash('sha256').update(data, 'utf8').digest(o?.encoding === 'base64' ? 'base64' : 'hex'); },
    randomUUID: () => nodeCrypto.randomUUID(),
  },
  'expo-network': { getNetworkStateAsync: async () => S.net },
};
const orig = Module._load;
Module._load = function (req, ...rest) { return Object.prototype.hasOwnProperty.call(stubs, req) ? stubs[req] : orig.call(this, req, ...rest); };
global.fetch = async (url, init) => {
  S.calls.push(['fetch', url, init]);
  const t = typeof S.token === 'function' ? S.token(init) : S.token;
  if (t instanceof Error) throw t;
  const r = t ?? { status: 200, body: { id_token: 'GOOGLE-ID-TOKEN', access_token: 'GAT', token_type: 'Bearer', expires_in: 3599 } };
  return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.body };
};
const auth = require(path.join(tmp, 'auth.js'));
const call = (name) => S.calls.filter((c) => c[0] === name);

(async () => {
  for (const [osName, iosId] of [['ios', ''], ['android', realCfg.GOOGLE_IOS_CLIENT_ID]]) {
    cfg.GOOGLE_IOS_CLIENT_ID = iosId; // iPhone with an empty Client ID, and Android with it set: the old way
    // 1. The whole path: secure window inside the app → villagemarket://auth → the login is saved.
    reset({ os: osName });
    const r = await auth.signInWithProvider('google');
    const o = call('oauth')[0]?.[1];
    const w = call('window')[0];
    ok(r.ok === true && o.provider === 'google' && o.options.redirectTo === 'villagemarket://auth' && o.options.skipBrowserRedirect === true,
      `${osName}: Google asks Supabase for the sign-in page, to come back to villagemarket://auth (no Client ID or secret in the app)`);
    ok(w && w[1].startsWith('https://') && w[2] === 'villagemarket://auth', `${osName}: it opens in the secure sign-in window inside the app (openAuthSessionAsync), not in Safari or Chrome`);
    ok(call('setSession').length === 1 && call('setSession')[0][1].access_token === `AT${runN}` && S.session?.user?.id === 'g-user', `${osName}: the answer is read and the login is saved on the phone`);
    // 2. Closing the window, or saying no on Google's page: quietly back (no message).
    for (const [label, win] of [['closing the window', { type: 'cancel' }], ['swiping it away', { type: 'dismiss' }], ['"Cancel" on Google\'s page', { type: 'success', url: 'villagemarket://auth?error=access_denied&error_description=The+user+denied' }]]) {
      reset({ os: osName, window: win });
      const c = await auth.signInWithProvider('google');
      ok(c.ok === false && c.kind === 'cancelled' && !call('setSession').length, `${osName}: ${label} → back to the login page with no error`);
    }
    // 3. Google, Supabase or the internet failing: a clear message.
    reset({ os: osName, window: { type: 'success', url: 'villagemarket://auth#error=server_error&error_description=Unable+to+exchange+external+code' } });
    let f = await auth.signInWithProvider('google');
    ok(f.ok === false && f.kind === 'provider', `${osName}: Google fails → "Signing in with Google did not work…"`);
    reset({ os: osName, oauth: new TypeError('Network request failed') });
    f = await auth.signInWithProvider('google');
    ok(f.ok === false && f.kind === 'offline' && !call('window').length, `${osName}: no internet → the connection message (the window does not open)`);
    reset({ os: osName, oauth: { data: null, error: { message: 'Unsupported provider: provider is not enabled' } } });
    f = await auth.signInWithProvider('google');
    ok(f.ok === false && f.kind === 'provider', `${osName}: Google not enabled in Supabase → the clear message`);
    reset({ os: osName, setSessionError: { message: 'Invalid Refresh Token' } });
    f = await auth.signInWithProvider('google');
    ok(f.ok === false && f.kind === 'provider' && !S.session, `${osName}: an answer Supabase refuses → the clear message, nobody logged in`);
    reset({ os: osName, window: new Error('Another web browser is already open') });
    f = await auth.signInWithProvider('google');
    ok(f.ok === false && f.kind === 'provider', `${osName}: the window cannot open → the clear message`);
  }
  cfg.GOOGLE_IOS_CLIENT_ID = realCfg.GOOGLE_IOS_CLIENT_ID;
  // 4. Android sends the answer twice (to the window and as a link): used once, both get "ok".
  reset({ os: 'android' });
  const url = S.window.url;
  const [a, b] = await Promise.all([auth.signInWithProvider('google'), auth.handleAuthUrl(url)]);
  ok(a.ok === true && (b === 'ok') && call('setSession').length <= 1, 'android: the same answer arriving twice is used once (no "code already used" error)');
  // 5. The newer answer form (?code=…) also works.
  reset({ os: 'android', window: { type: 'success', url: 'villagemarket://auth?code=PKCE123' } });
  const p = await auth.signInWithProvider('google');
  ok(p.ok === true && call('exchange')[0]?.[1] === 'PKCE123', 'the code form of the answer is exchanged for the login');
  // 6. Email links still work (confirm email / reset password).
  reset({ os: 'ios' });
  const e = await auth.handleAuthUrl('villagemarket://auth#access_token=AT9&refresh_token=RT9&type=recovery');
  ok(e === 'ok' && call('setNet').some((c) => c[1].recovery === true), 'email links (reset password) still open the new-password page');
  ok((await auth.handleAuthUrl('villagemarket://p/abc123def')) === 'none', 'a shared post link is not mistaken for a sign-in answer');
  // 7. Web: the page itself goes to Google (no in-app window).
  reset({ os: 'web' });
  const wb = await auth.signInWithProvider('google');
  ok(wb.ok === true && call('oauth')[0][1].options.skipBrowserRedirect === false && !call('window').length, 'web preview: the page goes to Google itself');

  // 9. iPhone, straight to Google (GOOGLE_IOS_CLIENT_ID set): Google's page → the code → Google's token address → Supabase.
  const ID = '947395927535-ed5ftjnnkimag5fgoqrb27g22j9gd7o7.apps.googleusercontent.com';
  const REDIRECT = 'com.googleusercontent.apps.947395927535-ed5ftjnnkimag5fgoqrb27g22j9gd7o7:/oauth2redirect';
  const qs = (u) => Object.fromEntries(new URL(u).searchParams.entries());
  const formQs = (b) => Object.fromEntries(new URLSearchParams(b).entries());
  const sha256 = (x, enc) => nodeCrypto.createHash('sha256').update(x, 'utf8').digest(enc);
  // Google answers with the state it was given (or a chosen one) and a one-time code.
  const google = (o = {}) => (url) => {
    const p = qs(url);
    const state = o.state ?? p.state;
    const extra = o.error ? `error=${o.error}` : 'code=4%2F0AQSTgQ-CODE&scope=email+profile+openid';
    return { type: 'success', url: `${REDIRECT}?state=${encodeURIComponent(state)}&${extra}` };
  };
  const logs = [];
  const keep = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  const hush = () => { for (const k of Object.keys(keep)) console[k] = (...a) => logs.push(a.join(' ')); };
  const loud = () => Object.assign(console, keep);

  hush();
  reset({ os: 'ios', window: google() });
  const g1 = await auth.signInWithProvider('google', 'en');
  const run1 = { win: call('window')[0], fetch: call('fetch')[0], idt: call('idToken')[0], prof: call('profile')[0]?.[1], oauth: call('oauth').length, random: call('random') };
  reset({ os: 'ios', window: google() });
  const g2 = await auth.signInWithProvider('google', 'ar');
  const run2 = { win: call('window')[0], fetch: call('fetch')[0], idt: call('idToken')[0] };
  loud();
  const p1 = qs(run1.win[1]), p2 = qs(run2.win[1]);
  const body1 = formQs(run1.fetch[2].body), body2 = formQs(run2.fetch[2].body);
  ok(g1.ok === true && g2.ok === true && run1.oauth === 0 && !call('setSession').length, 'iphone: Google sign-in works straight with Google (Supabase\'s Google page is not used)');
  ok(run1.win[1].split('?')[0] === 'https://accounts.google.com/o/oauth2/v2/auth' && run1.win[2] === REDIRECT,
    'iphone: the secure window (openAuthSessionAsync) opens https://accounts.google.com/o/oauth2/v2/auth and waits for the exact iPhone return address');
  const want = ['client_id', 'redirect_uri', 'response_type', 'scope', 'state', 'nonce', 'code_challenge', 'code_challenge_method', 'prompt', 'hl'];
  ok(JSON.stringify(Object.keys(p1).sort()) === JSON.stringify([...want].sort()) && p1.client_id === ID && p1.redirect_uri === REDIRECT && p1.response_type === 'code'
    && p1.scope === 'openid email profile' && p1.code_challenge_method === 'S256' && p1.prompt === 'select_account',
    'iphone: Google\'s address has exactly client_id, redirect_uri (one slash), response_type=code, scope="openid email profile", state, nonce, code_challenge, S256, prompt=select_account and hl');
  ok(p1.hl === 'en' && p2.hl === 'ar', 'iphone: hl=en in English and hl=ar in Arabic');
  const ver = body1.code_verifier;
  ok(/^[A-Za-z0-9\-._~]{43,128}$/.test(ver) && p1.code_challenge === sha256(ver, 'base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') && !p1.code_challenge.includes('='),
    `iphone: the verifier has ${ver.length} allowed characters (43 to 128) and code_challenge is its SHA-256 in base64url without "="`);
  const raw1 = run1.idt[1].nonce, raw2 = run2.idt[1].nonce;
  ok(/^[0-9a-f]{64}$/.test(p1.nonce) && p1.nonce === sha256(raw1, 'hex') && raw1 !== p1.nonce, 'iphone: the nonce pair: Google gets the SHA-256 of the raw nonce in hex, Supabase gets the raw nonce');
  ok(p1.state !== p2.state && raw1 !== raw2 && ver !== body2.code_verifier && p1.state.length >= 32 && raw1.length >= 32 && run1.random.length === 3,
    'iphone: a new random state, raw nonce and verifier every time (secure random bytes from expo-crypto)');
  ok(run1.fetch[1] === 'https://oauth2.googleapis.com/token' && run1.fetch[2].method === 'POST' && run1.fetch[2].headers['Content-Type'] === 'application/x-www-form-urlencoded'
    && JSON.stringify(Object.keys(body1).sort()) === JSON.stringify(['client_id', 'code', 'code_verifier', 'grant_type', 'redirect_uri'])
    && body1.client_id === ID && body1.code === '4/0AQSTgQ-CODE' && body1.redirect_uri === REDIRECT && body1.grant_type === 'authorization_code' && !/secret/i.test(run1.fetch[2].body),
    'iphone: the code goes to https://oauth2.googleapis.com/token as a form: client_id, code, code_verifier, the same redirect_uri, grant_type=authorization_code, and NO secret');
  ok(run1.idt[1].provider === 'google' && run1.idt[1].token === 'GOOGLE-ID-TOKEN' && Object.keys(run1.idt[1]).sort().join() === 'nonce,provider,token',
    'iphone: Google\'s id_token goes to supabase.auth.signInWithIdToken({ provider: google, token, nonce: raw nonce })');
  ok(run1.prof && run1.prof.table === 'profiles' && run1.prof.update.first_name === 'Omar' && JSON.stringify(run1.prof.eqs) === JSON.stringify([['id', 'g-user'], ['first_name', '']]),
    'iphone: the first name from Google is filled only when the profile has none (never replaces a name)');
  ok(!logs.some((l) => /4\/0AQSTgQ|GOOGLE-ID-TOKEN|GAT/.test(l) || l.includes(ver)) && logs.length === 0, 'iphone: nothing is logged (no code, verifier or Google token)');

  // Cancel: closing, swiping away, or Cancel on Google's page → back to the login page with no message.
  for (const [label, win] of [['closing the window', { type: 'cancel' }], ['swiping it away', { type: 'dismiss' }], ['"Cancel" on Google\'s page', google({ error: 'access_denied' })]]) {
    reset({ os: 'ios', window: win });
    const c = await auth.signInWithProvider('google', 'en');
    ok(c.ok === false && c.kind === 'cancelled' && !call('fetch').length && !call('idToken').length, `iphone: ${label} → back to the login page with no message`);
  }
  // A wrong state is refused.
  reset({ os: 'ios', window: google({ state: 'not-the-same-state' }) });
  let x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === false && x.kind === 'provider' && !call('fetch').length && !call('idToken').length && !S.session, 'iphone: an answer with a different state is refused (the normal Google message, nobody logged in)');
  reset({ os: 'ios', window: (url) => ({ type: 'success', url: `${REDIRECT}?code=abc` }) });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === false && x.kind === 'provider' && !call('fetch').length, 'iphone: an answer with no state is refused too');
  // No internet.
  reset({ os: 'ios', window: google(), net: { isConnected: false, isInternetReachable: false } });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === false && x.kind === 'offline' && !call('window').length, 'iphone: no internet → the offline message (the window does not open)');
  reset({ os: 'ios', window: google(), token: new TypeError('Network request failed') });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === false && x.kind === 'offline' && !call('idToken').length, 'iphone: the internet drops before the code is sent → the offline message');
  reset({ os: 'ios', window: google(), idTok: { data: { user: null, session: null }, error: { message: 'Network request failed' } } });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === false && x.kind === 'offline' && !S.session, 'iphone: the internet drops before Supabase answers → the offline message');
  // Google or Supabase errors → the normal Google message.
  for (const [label, o] of [
    ['Google sends an error to the app', { window: google({ error: 'server_error' }) }],
    ['Google refuses the code (invalid_grant)', { window: google(), token: { status: 400, body: { error: 'invalid_grant', error_description: 'Bad Request' } } }],
    ['Google\'s token address answers with no JSON', { window: google(), token: { status: 502, body: null } }],
    ['Supabase refuses the token (wrong audience or nonce)', { window: google(), idTok: { data: { user: null, session: null }, error: { message: 'Unacceptable audience in id_token' } } }],
    ['the window cannot open', { window: new Error('Another web browser is already open') }],
    ['the answer comes back to another address', { window: { type: 'success', url: 'villagemarket://auth?code=x' } }],
  ]) {
    reset({ os: 'ios', ...o });
    const f = await auth.signInWithProvider('google', 'en');
    ok(f.ok === false && f.kind === 'provider' && !S.session, `iphone: ${label} → the normal Google message, nobody logged in`);
  }
  // Missing id_token.
  reset({ os: 'ios', window: google(), token: { status: 200, body: { access_token: 'GAT', token_type: 'Bearer' } } });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === false && x.kind === 'provider' && !call('idToken').length, 'iphone: Google\'s answer without id_token → the normal Google message, Supabase is not called');
  // No name from Google: nothing is written to the profile.
  reset({ os: 'ios', window: google(), meta: {} });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === true && !call('profile').length, 'iphone: no name from Google → the profile is not touched (the short page asks for it)');
  // Double tap: only one window.
  reset({ os: 'ios' });
  let release;
  const gate = new Promise((r) => { release = r; });
  S.window = async (url) => { await gate; return google()(url); };
  const first = auth.signInWithProvider('google', 'en');
  await new Promise((r) => setTimeout(r, 20));
  const second = await auth.signInWithProvider('google', 'en');
  release();
  const firstR = await first;
  ok(call('window').length === 1 && firstR.ok === true && second.ok === false && second.kind === 'cancelled' && call('idToken').length === 1,
    'iphone: a double tap opens only one window (the second tap does nothing and shows no message)');
  reset({ os: 'ios', window: google() });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === true && call('window').length === 1, 'iphone: after the window closes, the button works again');
  // Android and web keep the old way even with the iPhone Client ID set.
  reset({ os: 'android' });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === true && call('oauth').length === 1 && call('window')[0][1].startsWith('https://example.supabase.co/') && call('window')[0][2] === 'villagemarket://auth' && !call('fetch').length && !call('idToken').length,
    'android: still the old way through Supabase (villagemarket://auth), with the iPhone Client ID set');
  reset({ os: 'web' });
  x = await auth.signInWithProvider('google', 'en');
  ok(x.ok === true && call('oauth').length === 1 && !call('window').length && !call('fetch').length, 'web preview: still the old way through Supabase');
  reset({ os: 'ios' });
  x = await auth.signInWithProvider('apple', 'en');
  ok(!call('fetch').length && !call('window').length, 'iphone: Sign in with Apple does not use the Google way');

  // 8. The app side: switch, button, messages, first sign-in page.
  const file = (p) => fs.readFileSync(path.join(root, p), 'utf8');
  const cfgSrc = file('src/config/server.ts');
  ok(/SIGN_IN_WITH = \{ apple: true, google: true, facebook: false \}/.test(cfgSrc), 'Google ON, Apple ON, Facebook OFF');
  ok(/export const GOOGLE_IOS_CLIENT_ID = '947395927535-ed5ftjnnkimag5fgoqrb27g22j9gd7o7\.apps\.googleusercontent\.com';/.test(cfgSrc)
    && realCfg.GOOGLE_IOS_REDIRECT === 'com.googleusercontent.apps.947395927535-ed5ftjnnkimag5fgoqrb27g22j9gd7o7:/oauth2redirect',
    'src/config/server.ts has GOOGLE_IOS_CLIENT_ID (the public iPhone Client ID) and the exact iPhone return address');
  const authSrc = file('src/data/server/auth.ts');
  ok(!/client_secret|GOCSPX|clientSecret/i.test(cfgSrc + authSrc), 'no Google client secret anywhere in the config or the sign-in code');
  const iosFn = authSrc.split('async function googleIosSteps(')[1].split('\n/**')[0];
  ok(!/console\.|AsyncStorage|SecureStore|setItem/.test(iosFn), 'the iPhone Google steps never log or save the code, the verifier or Google\'s tokens');
  ok((iosFn.match(/await import\('([^']+)'\)/g) || []).every((m) => /expo-crypto|expo-web-browser|expo-network/.test(m)),
    'the iPhone Google steps use only packages the app already has (expo-web-browser, expo-crypto; expo-network for the no-internet check)');
  const pkg = JSON.parse(file('package.json'));
  ok(!Object.keys(pkg.dependencies).some((d) => /auth-session|oauth|google-signin|react-native-google|app-auth/i.test(d)), 'no new package (no Google sign-in, OAuth or auth-session package)');
  const si = file('src/screens/signin.tsx');
  ok(/signInWithProvider\(p, L\.lang\)/.test(si), 'the login page passes the app language, so Google\'s page is in Arabic or English');
  ok(/on\('google'\) \? <PillBtn/.test(si) && /mark=\{<GoogleLogo size=\{20\} \/>\}/.test(si) && /C\.dark \? '#131314' : '#FFFFFF'/.test(si) && /C\.dark \? '#8E918F' : '#747775'/.test(si) && /\{\.\.\.eq\}/.test(si),
    'the Google button: official G, Google\'s light and dark colours, the same height as the Apple and email buttons');
  const appleBtn = si.split('function AppleBtn(')[1].split('\nfunction ')[0];
  ok(/useTheme\(\);\n  const dark = C\.dark;/.test(appleBtn) && /buttonStyle=\{dark \? Apple\.AppleAuthenticationButtonStyle\.WHITE : Apple\.AppleAuthenticationButtonStyle\.BLACK\}/.test(appleBtn)
    && /key=\{dark \? 'apple-white' : 'apple-black'\}/.test(appleBtn) && /cornerRadius=\{27\}/.test(appleBtn) && /height: Math\.max\(54, h\), width: '100%'/.test(appleBtn) && /AppleAuthenticationButtonType\.CONTINUE/.test(appleBtn),
    'iPhone: Apple\'s own button is WHITE in Dark and BLACK in Light, follows the app\'s setting (useTheme), redraws at once (new key); same size, corners and "Continue"');
  ok(/import \{ C, PAD, useTheme \} from '\.\.\/theme';/.test(si) && /on\('google'\) \? <PillBtn title=\{L\.t\('siGoogle'\)\} bg=\{C\.dark \? '#131314' : '#FFFFFF'\}/.test(si) && /<PillBtn title=\{L\.t\('siEmail'\)\} bg=\{C\.btn\} fg=\{C\.white\}/.test(si), 'the Google and email buttons are unchanged');
  ok(/r\.kind !== 'cancelled'/.test(si) && /siProviderFailed/.test(si) && /eOffline/.test(si), 'closing shows nothing; failures show a clear message');
  ok(/missing\.includes\('email'\)/.test(si) && /!missing\.includes\('first_name'\)/.test(si) && /phoneRequired\(\) && !phone\.trim\(\)/.test(si), 'after the first Google sign-in only what is missing is asked (Google gives the name and email); the phone stays optional');

  console.log(fails ? `\n${fails} Google checks failed.` : `\nAll ${passes} Google checks passed.`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
