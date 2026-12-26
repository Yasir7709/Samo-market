// Tests the real Google sign-in code (src/data/server/auth.ts: signInWithProvider, handleAuthUrl) on this computer, with
// stand-ins for Supabase, the phone and the secure sign-in window. No keys, nothing sent anywhere.
// Usage: node scripts/google-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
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

// ---------- stand-ins
const S = { os: 'ios', calls: [], session: null, oauth: null, window: null, setSessionError: null };
let runN = 0;
const reset = (o = {}) => { runN++; return Object.assign(S, { calls: [], session: null, oauth: { data: { url: 'https://example.supabase.co/auth/v1/authorize?provider=google' }, error: null }, window: { type: 'success', url: `villagemarket://auth#access_token=AT${runN}&refresh_token=RT${runN}&expires_in=3600&token_type=bearer` }, setSessionError: null }, o); };
const fakeSb = {
  auth: {
    signInWithOAuth: async (a) => { S.calls.push(['oauth', a]); if (S.oauth instanceof Error) throw S.oauth; return S.oauth; },
    setSession: async (a) => { S.calls.push(['setSession', a]); await new Promise((r) => setTimeout(r, 5)); if (S.setSessionError) return { error: S.setSessionError }; S.session = { user: { id: 'g-user' } }; return { error: null }; },
    exchangeCodeForSession: async (c) => { S.calls.push(['exchange', c]); S.session = { user: { id: 'g-user' } }; return { error: null }; },
    getSession: async () => ({ data: { session: S.session } }),
  },
};
const errorKind = (e) => (/network|fetch|offline|timeout/i.test(String(e?.message ?? e)) ? 'offline' : 'other');
const stubs = {
  'react-native': { get Platform() { return { OS: S.os }; }, AppState: { addEventListener() {}, currentState: 'active' }, Linking: { getInitialURL: async () => null, addEventListener() {} } },
  '@react-native-async-storage/async-storage': { default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } },
  '../../config/server': { AUTH_REDIRECT: 'villagemarket://auth', MIN_PASSWORD: 8 },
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
  'expo-web-browser': { openAuthSessionAsync: async (url, redirect) => { S.calls.push(['window', url, redirect]); if (S.window instanceof Error) throw S.window; return S.window; } },
};
const orig = Module._load;
Module._load = function (req, ...rest) { return Object.prototype.hasOwnProperty.call(stubs, req) ? stubs[req] : orig.call(this, req, ...rest); };
const auth = require(path.join(tmp, 'auth.js'));
const call = (name) => S.calls.filter((c) => c[0] === name);

(async () => {
  for (const osName of ['ios', 'android']) {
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
  // 4. Android sends the answer twice (to the window and as a link): used once, both get "ok".
  reset({ os: 'android' });
  const url = S.window.url;
  const [a, b] = await Promise.all([auth.signInWithProvider('google'), auth.handleAuthUrl(url)]);
  ok(a.ok === true && (b === 'ok') && call('setSession').length <= 1, 'android: the same answer arriving twice is used once (no "code already used" error)');
  // 5. The newer answer form (?code=…) also works.
  reset({ os: 'ios', window: { type: 'success', url: 'villagemarket://auth?code=PKCE123' } });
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

  // 8. The app side: switch, button, messages, first sign-in page.
  const file = (p) => fs.readFileSync(path.join(root, p), 'utf8');
  const cfg = file('src/config/server.ts');
  ok(/SIGN_IN_WITH = \{ apple: true, google: true, facebook: false \}/.test(cfg) && !/GOOGLE_CLIENT|client_secret|apps\.googleusercontent\.com/i.test(cfg), 'Google ON, Apple ON, Facebook OFF; no Google Client ID or secret in the app');
  const si = file('src/screens/signin.tsx');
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
