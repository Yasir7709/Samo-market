// Tests the three Supabase functions on this computer, with stand-ins for Supabase and Apple (no keys, no network,
// nothing is sent to your real Supabase): node scripts/functions-test.js
// - send-push: Apple's token is reused (memory + the private table), shared by runs that start together and after a restart,
//   renewed after 45 minutes or when Apple says ExpiredProviderToken; one retry after 429 / 5xx; safe logs.
// - translate and apple-auth: a missing, wrong or expired login is refused (401) by the function itself.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ts = require('typescript');

const root = path.join(__dirname, '..');
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('PASS  ' + m); } else { fails++; console.log('FAIL  ' + m); } };

// Load a function file as Supabase would run it, with the given stand-ins. Each load = a fresh start of the function.
function load(name, { env, createClient, fetch, logs }) {
  const src = fs.readFileSync(path.join(root, 'supabase', 'functions', name, 'index.ts'), 'utf8').replace(/^import .*$/m, '');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  let handler = null;
  const Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
  const cons = { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(a.join(' ')), warn: (...a) => logs.push(a.join(' ')) };
  new Function('Deno', 'createClient', 'fetch', 'console', js)(Deno, createClient, fetch, cons);
  return handler;
}

// A small chainable stand-in for the Supabase client's table calls.
function table(resolve) {
  return (name) => {
    const q = { name, ops: [] };
    const b = {};
    for (const m of ['select', 'eq', 'is', 'in', 'or', 'delete', 'upsert', 'insert', 'update', 'order', 'limit']) b[m] = (...a) => { q.ops.push([m, ...a]); return b; };
    b.maybeSingle = () => Promise.resolve(resolve(q, true));
    b.then = (f, r) => Promise.resolve(resolve(q, false)).then(f, r);
    return b;
  };
}
const tick = (ms = 3) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // ================================================================ send-push
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const env = { SUPABASE_URL: 'http://stand-in', SUPABASE_SERVICE_ROLE_KEY: 'stand-in', APNS_KEY: pem, APNS_KEY_ID: 'KEYID12345', APPLE_TEAM_ID: 'TEAM123456', APNS_RETRY_MS: '5' };
  const MSG = 'Ahmad sent you a private message about the sofa';
  // The private table apns_provider_token, with the same rules as setup.sql (save keeps the first fresh token).
  const store = { row: null, saves: 0, reads: 0 };
  const now = () => Date.now();
  const rpc = async (fn, a) => {
    await tick(); // a database call takes a moment, so runs that start together really overlap
    if (fn === 'current_apns_token') {
      store.reads++;
      const r = store.row;
      return { data: r && r.kid === a.p_kid && now() - r.at < 45 * 60000 ? { token: r.token, age: Math.floor((now() - r.at) / 1000) } : null, error: null };
    }
    if (fn === 'save_apns_token') {
      store.saves++;
      const r = store.row;
      if (!r || now() - r.at >= 45 * 60000 || r.kid !== a.p_kid || (a.p_stale && r.token === a.p_stale)) { store.row = { token: a.p_token, kid: a.p_kid, at: now() }; return { data: { token: a.p_token, age: 0 }, error: null }; }
      return { data: { token: r.token, age: Math.floor((now() - r.at) / 1000) }, error: null };
    }
    return { data: null, error: { message: 'unknown' } };
  };
  const removed = [];
  const dbResolve = (q, single) => {
    const eq = Object.fromEntries(q.ops.filter((o) => o[0] === 'eq').map((o) => [o[1], o[2]]));
    if (q.name === 'app_secrets') return { data: { value: 'push-secret' } };
    if (q.name === 'settings') return { data: { value: true } };
    if (q.name === 'notification_prefs') return { data: null };
    if (q.name === 'push_tokens' && q.ops.some((o) => o[0] === 'delete')) { removed.push(...(q.ops.find((o) => o[0] === 'in')?.[2] ?? [])); return { data: null }; }
    if (q.name === 'push_tokens') return { data: [{ token: 'device-token-abc123', lang: eq.user_id === 'u-ar' ? 'ar' : 'en' }] };
    if (q.name === 'notifications') return { count: 2 };
    return single ? { data: null } : { data: [] };
  };
  const createClient = () => ({ from: table(dbResolve), rpc });
  // Apple stand-in: answers from a list (default 200) and records the token each call used.
  let answers = [];
  const calls = [];
  const fetch = async (url, init) => {
    await tick(1);
    const bearer = String(init.headers.authorization).replace(/^bearer /, '');
    calls.push({ url, bearer });
    const a = answers.shift() ?? { status: 200 };
    return new Response(a.status === 200 ? '' : JSON.stringify({ reason: a.reason }), { status: a.status });
  };
  const logs = [];
  const start = () => load('send-push', { env, createClient, fetch, logs });
  const push = (h, user = 'u-en') => h(new Request('http://x/send-push', { method: 'POST', headers: { 'x-push-secret': 'push-secret', 'content-type': 'application/json' }, body: JSON.stringify({ record: { id: 'n-' + Math.random().toString(36).slice(2), user_id: user, text_en: MSG, text_ar: 'رسالة خاصة', link: null } }) }));

  // 1. Two runs that start together (two copies of the function, nothing saved yet) end up with the same token.
  const h1 = start(), h2 = start();
  const [r1, r2] = await Promise.all([push(h1), push(h2)]);
  ok(r1.status === 200 && r2.status === 200 && calls.length === 2 && calls[0].bearer === calls[1].bearer && calls[0].bearer === store.row.token,
    'send-push: two runs that start together both use the same saved Apple token');
  const first = store.row.token;
  // 2. The same copy again: the token comes from memory (the table is not even read).
  const reads = store.reads, saves = store.saves;
  await push(h1);
  ok(calls[2].bearer === first && store.reads === reads && store.saves === saves, 'send-push: the next alert uses the token kept in memory');
  // 3. Supabase starts the function again: the saved token is used (no new token).
  const h3 = start();
  await push(h3);
  ok(calls[3].bearer === first && store.saves === saves, 'send-push: after a restart the saved token is used (Apple gets no new token)');
  // 4. 30 minutes later it is still the same token; after 45 minutes a new one is made and saved.
  store.row.at = now() - 30 * 60000;
  await push(start());
  ok(calls[4].bearer === first, 'send-push: a 30-minute-old token is still used');
  store.row.at = now() - 46 * 60000;
  await push(start());
  ok(calls[5].bearer !== first && calls[5].bearer === store.row.token, 'send-push: after 45 minutes a new token is made and saved');
  // 4b. A copy that loaded a 44-minute-old token from the table renews it within about a minute (memory counts its age).
  store.row.at = now() - (45 * 60000 - 300); // 300 ms before it is 45 minutes old
  const h4 = start();
  await push(h4);
  const loaded = store.row.token;
  await tick(1400); // now it is older than 45 minutes in total (the age is counted in whole seconds)
  await push(h4);
  ok(calls[6].bearer === loaded && calls[7].bearer !== loaded, 'send-push: memory keeps a token only until it is 45 minutes old in total (never past Apple\'s hour)');
  // 5. 403 ExpiredProviderToken: a new token, then one more try.
  let n0 = calls.length;
  const before403 = store.row.token;
  answers = [{ status: 403, reason: 'ExpiredProviderToken' }];
  await push(h4);
  ok(calls.length === n0 + 2 && calls[n0].bearer === before403 && calls[n0 + 1].bearer !== before403 && calls[n0 + 1].bearer === store.row.token,
    'send-push: Apple says ExpiredProviderToken → a new token is made, saved and tried once more');
  // 5b. Two copies both told "expired" at once: both end up on the same new token.
  const hA = start(), hB = start();
  await Promise.all([push(hA), push(hB)]);
  n0 = calls.length;
  answers = [{ status: 403, reason: 'ExpiredProviderToken' }, { status: 403, reason: 'ExpiredProviderToken' }];
  await Promise.all([push(hA), push(hB)]);
  const retried = calls.slice(n0).filter((c, i) => i >= 2);
  ok(retried.length === 2 && retried[0].bearer === retried[1].bearer, 'send-push: two runs told "expired" at the same time end up on the same new token');
  // 6. 429 and 5xx: wait a moment and try once more with the same token; never a third try.
  for (const a of [{ status: 429, reason: 'TooManyProviderTokenUpdates' }, { status: 503, reason: 'ServiceUnavailable' }, { status: 500, reason: 'InternalServerError' }]) {
    n0 = calls.length;
    answers = [a, a];
    await push(h4);
    ok(calls.length === n0 + 2 && calls[n0].bearer === calls[n0 + 1].bearer, `send-push: ${a.status} ${a.reason} → one more try with the same token (no third try)`);
  }
  // 7. A phone Apple says is gone is removed.
  answers = [{ status: 410, reason: 'Unregistered' }];
  await push(h4);
  ok(removed.includes('device-token-abc123'), 'send-push: a phone token Apple rejects (410) is removed');
  // 8. The log has Apple's status and reason, never the key, Apple's token, the phone token or the message text.
  const all = logs.join('\n');
  const tokens = [...new Set(calls.map((c) => c.bearer))];
  const keyBody = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  ok(/status=403 reason=ExpiredProviderToken/.test(all) && /status=429 reason=TooManyProviderTokenUpdates/.test(all) && /status=200/.test(all),
    'send-push: the function log shows Apple\'s status and reason');
  ok(!tokens.some((t) => all.includes(t) || all.includes(t.split('.')[2])) && !all.includes(keyBody.slice(20, 60)) && !all.includes('device-token-abc123') && !all.includes(MSG) && !all.includes('رسالة خاصة'),
    'send-push: the log never has the key, Apple\'s token, the phone token or the message text');
  // 9. Calls without the database's secret are still refused.
  const bad = await h4(new Request('http://x/send-push', { method: 'POST', headers: { 'x-push-secret': 'wrong' }, body: '{}' }));
  ok(bad.status === 401, 'send-push: a call without the database\'s secret is refused (401)');

  // ================================================================ translate and apple-auth: the login
  const SECRET = 'stand-in-jwt-secret';
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = (claims, secret = SECRET) => {
    const h = b64({ alg: 'HS256', typ: 'JWT' }), p = b64(claims);
    return `${h}.${p}.${crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest('base64url')}`;
  };
  const sec = Math.floor(Date.now() / 1000);
  const good = jwt({ sub: 'user-1', role: 'authenticated', exp: sec + 3600 });
  const cases = {
    'no login': null,
    'not a token': 'Bearer hello',
    'a wrong token (bad signature)': 'Bearer ' + jwt({ sub: 'user-1', role: 'authenticated', exp: sec + 3600 }, 'someone-else'),
    'an expired login': 'Bearer ' + jwt({ sub: 'user-1', role: 'authenticated', exp: sec - 60 }),
    'the public key only (no user)': 'Bearer ' + jwt({ role: 'anon', exp: sec + 3600 }),
    'Basic instead of Bearer': 'Basic ' + good,
  };
  // Supabase Auth stand-in: checks the signature, the expiry and that there is a user (like GET /auth/v1/user).
  const verify = (t) => {
    const [h, p, s] = String(t ?? '').split('.');
    if (!s || crypto.createHmac('sha256', SECRET).update(`${h}.${p}`).digest('base64url') !== s) return null;
    const c = JSON.parse(Buffer.from(p, 'base64url').toString());
    if (!c.sub || !(c.exp > Date.now() / 1000)) return null;
    return { id: c.sub };
  };
  for (const name of ['translate', 'apple-auth']) {
    const used = [];
    const fenv = { SUPABASE_URL: 'http://stand-in', SUPABASE_ANON_KEY: 'publishable-stand-in', SUPABASE_SERVICE_ROLE_KEY: 'stand-in', TRANSLATOR_KEY: 'k', TRANSLATOR_REGION: 'r', APNS_KEY: pem, APNS_KEY_ID: 'KEYID12345', APPLE_TEAM_ID: 'TEAM123456' };
    const cc = () => ({
      auth: { getUser: async (t) => { const u = verify(t); return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid JWT' } }; } },
      rpc: async (fn) => { used.push('rpc:' + fn); return { data: true, error: null }; },
      from: table((q) => { used.push('table:' + q.name); return q.name === 'post_translations' ? { data: { post_id: 'p1', lang: 'en', title: 'Sofa', description: '', issue: '' } } : { data: null }; }),
    });
    const ff = async (url) => { used.push('fetch:' + url); return new Response('{}'); };
    const h = load(name, { env: fenv, createClient: cc, fetch: ff, logs: [] });
    const body = name === 'translate' ? { kind: 'post', id: 'p1', to: 'en' } : { action: 'revoke' };
    for (const [label, auth] of Object.entries(cases)) {
      used.length = 0;
      const r = await h(new Request('http://x/' + name, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify(body) }));
      const j = await r.json().catch(() => ({}));
      ok(r.status === 401 && j.reason === 'login' && used.length === 0, `${name}: ${label} → refused (401) by the function itself, nothing read or sent`);
    }
    used.length = 0;
    const r = await h(new Request('http://x/' + name, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer ' + good }, body: JSON.stringify(body) }));
    const j = await r.json().catch(() => ({}));
    ok(r.status === 200 && j.ok === true, `${name}: a valid login still works`);
  }

  console.log(fails ? `\n${fails} function checks failed.` : `\nAll ${passes} function checks passed.`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL  ' + e.stack); process.exit(1); });
