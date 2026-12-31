// The version line on the Me page, and leftover "demo / test / sample / preview" words a real user could see.
// Runs the real text table and the real version reader on this computer (no phone, no server).
// Usage: node scripts/version-test.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const ts = require('typescript');

const root = path.join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('PASS  ' + m); } else { fails++; console.log('FAIL  ' + m); } };
const file = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// Compile the text tables, the clock and the version reader into a temporary folder (same layout as src/).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vtest-'));
const put = (rel) => {
  const out = path.join(tmp, 'src', rel.replace(/\.tsx?$/, '.js'));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, ts.transpileModule(file('src/' + rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText);
};
for (const f of fs.readdirSync(path.join(root, 'src')).filter((f) => /^(i18n|strings\d*)\.ts$/.test(f))) put(f);
put('core/clock.ts');
put('core/appVersion.ts');
fs.copyFileSync(path.join(root, 'app.json'), path.join(tmp, 'app.json'));
const i18n = require(path.join(tmp, 'src', 'i18n.js'));
const { APP_VERSION } = require(path.join(tmp, 'src', 'core', 'appVersion.js'));
const appJsonVersion = JSON.parse(file('app.json')).expo.version;

// ---------------------------------------------------------------- 1. the version line
const NOT_REAL = /demo|test|sample|preview|beta|تجريبي|تجربة|اختبار|معاينة|نموذج/i;
// The app wraps filled-in values in invisible direction marks (so numbers never flip in Arabic); they are not text.
const plain = (x) => x.replace(/[\u2066-\u2069]/g, '');
const en = plain(i18n.t('version', 'en', { v: APP_VERSION }));
const ar = plain(i18n.t('version', 'ar', { v: APP_VERSION }));
ok(APP_VERSION === appJsonVersion && APP_VERSION === JSON.parse(file('package.json')).version, `the version is read from the app's settings (app.json: ${appJsonVersion})`);
ok(en === `Version ${appJsonVersion}` && ar === `الإصدار ${appJsonVersion}`, `the Me page line is "${en}" / "${ar}"`);
ok(!NOT_REAL.test(en) && !NOT_REAL.test(ar), 'the version line has no "demo" / "تجريبي" (or test, sample, preview, beta)');
ok(!/\d/.test(i18n.S.version.en + i18n.S.version.ar) && /\{v\}/.test(i18n.S.version.en) && /\{v\}/.test(i18n.S.version.ar), 'no version number is typed by hand in the text (it is filled in from the app\'s settings)');
for (const p of ['src/screens/mme.tsx', 'src/screens/me.tsx']) {
  const s = file(p);
  ok(/L\.t\('version', \{ v: APP_VERSION \}\)/.test(s) && /import \{ APP_VERSION \} from '\.\.\/core\/appVersion';/.test(s) && !/L\.t\('version'\)/.test(s), `${p.split('/').pop()}: the version line uses the real version`);
}
ok(/APP_VERSION/.test(file('src/core/deviceInfo.ts')) && !/'1\.0\.0'/.test(file('src/core/deviceInfo.ts')), 'tickets send the same real version (no typed fallback)');

// ---------------------------------------------------------------- 2. leftover words a real user could see
// Every text with demo / test / sample / preview words must be one of these, used only where a real user never sees
// it: in demo mode (session.demo / !server / demo), on the old demo pages that the marketplace replaced, or on the
// store pages that stay locked ("Coming soon") while stores are off.
const S = Object.assign({}, ...Object.values(i18n).filter((x) => x && typeof x === 'object' && x.version === undefined && Object.values(x).some((v) => v && v.en)), i18n.S);
const WORDS = /\b(demo|test|sample|preview)\b|تجريبي|التجريبية|تجربة|للتجربة|معاينة|المعاينة|نموذجية/i;
const ALLOWED = {
  // demo mode only (hidden on the real server)
  phoneHint: 'demo login page', demoAccounts: 'demo login page', demoAccountsHint: 'demo login page', codeDemo: 'demo code 123456', demoOnly: 'demo buttons',
  sampleArt: 'demo picture choice', demoMode: 'demo switch', demoModeSub: 'demo switch', demoSwitchHint: 'demo', resetDemo: 'demo tools', resetDone: 'demo tools', newPhoneCode: 'old demo page',
  accountSwitcher: 'demo', siDemoNote: 'demo sign-in page', mDemoStores: 'Admin demo tools', mDemoStoresSub: 'Admin demo tools', mDemoTime: 'Admin demo tools', mDemoTimeSub: 'Admin demo tools',
  demoTools: 'old demo Admin', demoToolsSub: 'old demo Admin', demoAge: 'demo', useSampleBank: 'demo store wizard', pinHint: 'demo store PIN',
  // the test payment sheet and refunds: store orders only (stores are locked on the real server)
  test: 'store test payments', testSheetNote: 'store test payments', testCard: 'store test payments', payFailed: 'store test payments', payDone: 'store test payments', refunded: 'store refunds', demoRefund: 'store refunds',
  noRealDocs: 'store papers (locked)', wPreview: 'store wizard (locked)', previewCustomer: 'store owner (locked)', previewTitle: 'store owner (locked)', closePreview: 'store owner (locked)',
  // real meaning, not a test word
  step2: '"Check the item and test it" (test the item before paying)',
};
const flagged = Object.keys(S).filter((k) => S[k] && (WORDS.test(String(S[k].en)) || WORDS.test(String(S[k].ar))));
const unknown = flagged.filter((k) => !(k in ALLOWED));
ok(unknown.length === 0, `no new visible text with demo / test / sample / preview words (${flagged.length} known, all demo-only or locked)` + (unknown.length ? ': ' + unknown.join(', ') : ''));
// Where the marketplace pages (what real users see) use them, the line is behind a demo gate.
const MARKET = ['mme.tsx', 'madmin.tsx', 'mhome.tsx', 'mpost.tsx', 'msell.tsx', 'signin.tsx', 'sauth.tsx', 'shared.tsx', 'item.tsx', 'alertsui.tsx', 'mcontact.tsx', 'madmin2.tsx', 'madminreports.tsx', 'mprivacy.tsx', 'chat.tsx', 'postbody.tsx'];
const ungated = [];
for (const f of MARKET) {
  const lines = file('src/screens/' + f).split('\n');
  lines.forEach((line, n) => {
    for (const k of flagged) {
      if (k === 'step2' || !new RegExp(`L\\.t\\('${k}'`).test(line)) continue;
      const near = lines.slice(Math.max(0, n - 6), n + 1).join('\n');
      if (!/session\.demo|!server|\bdemo\b \?|demo &&|s\.demo|\bdemo\)|if \(demo\)/.test(near)) ungated.push(`${f}:${n + 1} ${k}`);
    }
  });
}
ok(ungated.length === 0, 'on the pages real users see, every demo text is only shown in demo mode' + (ungated.length ? ': ' + ungated.join(', ') : ''));
const reg = file('src/screens/registry.ts');
ok(/me: Me2/.test(reg) && /welcome: SignInHome/.test(reg) && /export const STORES_ENABLED = false;/.test(file('src/config/features.ts')), 'the old demo pages are replaced (Me, sign-in) and the store pages with test payments stay locked');
// The website pages, the page template and the emails.
const site = ['index', 'privacy', 'terms', 'support', 'delete-account', '404'].map((p) => file(`web/site/${p}.html`)).join(' ') + file('public/index.html') + file('public/manifest.webmanifest')
  + fs.readdirSync(path.join(root, 'supabase/emails')).filter((f) => f.endsWith('.html')).map((f) => file('supabase/emails/' + f)).join(' ');
const publicSiteCopy = site.replace(/<!--[\s\S]*?-->/g, '').replace(/\b(?:class="preview"|src="preview-(?:ar|en)\.png")/g, '');
ok(!/\b(demo|sample|preview)\b|تجريبي|معاينة/i.test(publicSiteCopy), 'the website, its app page and the emails have no demo / sample / preview words');

console.log(fails ? `\n${fails} version checks failed.` : `\nAll ${passes} version checks passed.`);
process.exit(fails ? 1 : 0);
