// Runs the REAL account loading (src/data/server/sync.ts: startFor, loadAll, signedOut, live updates) with a stand-in
// server whose answers arrive in an order the test chooses. No keys, nothing sent anywhere.
// Usage (after the flows compile step): node scripts/loading-test.js /tmp/vm
const fs = require('fs');
const path = require('path');
const Module = require('module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const dir = process.argv[2];
if (!dir) { console.log('Usage: node scripts/loading-test.js <compiled dir>'); process.exit(2); }
let fails = 0, passes = 0;
const ok = (c, m) => { if (c) { passes++; console.log('PASS  ' + m); } else { fails++; console.log('FAIL  ' + m); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The two files that load account data, compiled next to the rest of the data layer.
fs.mkdirSync(path.join(dir, 'data', 'server'), { recursive: true });
for (const f of ['sync', 'merge']) {
  const js = ts.transpileModule(fs.readFileSync(path.join(root, 'src', 'data', 'server', f + '.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  fs.writeFileSync(path.join(dir, 'data', 'server', f + '.js'), js);
}

// ---------- the stand-in server
const now = Date.now();
const iso = (ago) => new Date(now - ago).toISOString();
const post = (id, seller, extra = {}) => ({ id, seller_id: seller, title: 'Post ' + id, description: '', price: 100, condition: 'good', issue: null, category: 'other', area: 'rsi', status: 'active', hidden: false, hidden_by: null, leaving_soon: false, created_at: iso(3600000), updated_at: iso(3600000), ...extra });
const ACCOUNTS = {
  u_me: {
    tables: {
      profiles: [{ id: 'u_me', first_name: 'Me', area: 'rsi', lang: 'en', created_at: iso(9e8) }, { id: 's1', first_name: 'Sami', area: 'rsi', lang: 'en', created_at: iso(9e8) }, { id: 'u_blk', first_name: 'Blocked', area: 'rsi', lang: 'en', created_at: iso(9e8) }],
      private_profiles: [{ user_id: 'u_me', email: 'me@example.invalid', terms_version: 't' }],
      posts: [post('m1', 'u_me'), post('h1', 's1'), post('h2', 's1'), post('hb', 'u_blk')],
      chats: [{ id: 'c1', post_id: 'h1', buyer_id: 'u_me', seller_id: 's1', kind: 'post', created_at: iso(5e6), last_at: iso(1000) }],
      messages: [{ id: 'msg1', chat_id: 'c1', sender_id: 's1', body: 'Hi', photos: [], created_at: iso(2000) }],
      notifications: [{ id: 'n1', user_id: 'u_me', text_en: 'Hello', text_ar: 'مرحبا', link: null, created_at: iso(3000), read_at: null }],
    },
    rpc: { my_blocked_users: [{ id: 'u_blk', first_name: 'Blocked' }] },
  },
  u_b: {
    tables: {
      profiles: [{ id: 'u_b', first_name: 'Bee', area: 'rsi', lang: 'en', created_at: iso(9e8) }, { id: 's1', first_name: 'Sami', area: 'rsi', lang: 'en', created_at: iso(9e8) }],
      private_profiles: [{ user_id: 'u_b', email: 'b@example.invalid', terms_version: 't' }],
      posts: [post('h1', 's1'), post('h2', 's1')],
      chats: [{ id: 'cB', post_id: 'h2', buyer_id: 'u_b', seller_id: 's1', kind: 'post', created_at: iso(5e6), last_at: iso(1000) }],
      messages: [{ id: 'msgB', chat_id: 'cB', sender_id: 's1', body: 'Only for B', photos: [], created_at: iso(2000) }],
      notifications: [{ id: 'nB', user_id: 'u_b', text_en: 'For B', text_ar: 'لـ B', link: null, created_at: iso(3000), read_at: null }],
    },
    rpc: {},
  },
};
const srv = { me: null, delays: {}, live: {} };
const answer = (name, data) => new Promise((r) => setTimeout(() => r({ data, error: null, count: Array.isArray(data) ? data.length : 0 }), srv.delays[name] ?? 3));
function resolve(table, filters, who) {
  let list = (ACCOUNTS[who]?.tables[table] ?? []).slice();
  for (const [m, col, val] of filters) {
    if (m === 'eq') list = list.filter((r) => r[col] === undefined || r[col] === val);
    if (m === 'in') list = list.filter((r) => r[col] === undefined || (val ?? []).includes(r[col]));
  }
  return list;
}
function from(table) {
  const filters = [];
  const who = srv.me; // the account this question was asked for (an answer can arrive after a switch)
  const b = { then: (res, rej) => answer(table, resolve(table, filters, who)).then(res, rej) };
  for (const m of ['select', 'eq', 'in', 'or', 'order', 'limit', 'is', 'gte', 'lte', 'neq', 'not', 'filter', 'range', 'match']) b[m] = (...a) => { filters.push([m, ...a]); return b; };
  b.maybeSingle = () => answer(table, resolve(table, filters, who)[0] ?? null);
  b.single = b.maybeSingle;
  for (const m of ['insert', 'update', 'upsert', 'delete']) b[m] = () => b;
  return b;
}
const fakeSb = {
  from,
  rpc: (name) => { const who = srv.me; return answer(name, name === 'is_admin' ? false : ACCOUNTS[who]?.rpc[name] ?? []); },
  channel: () => { const ch = { on: (_t, f, cb) => { srv.live[f.table] = cb; return ch; }, subscribe: (cb) => { cb?.('SUBSCRIBED'); return ch; }, unsubscribe: () => {} }; return ch; },
  removeChannel: () => Promise.resolve(),
  auth: { getSession: async () => ({ data: { session: null } }) },
};
const mem = new Map();
const stubs = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async (k) => mem.get(k) ?? null, setItem: async (k, v) => { mem.set(k, v); }, removeItem: async (k) => { mem.delete(k); } } },
  react: { useSyncExternalStore: () => null, useEffect: () => {}, useState: (v) => [v, () => {}] },
  'react-native': { Platform: { OS: 'web' }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
  './client': { sb: () => fakeSb, errorKind: (e) => (/network|fetch|offline/i.test(String(e?.message ?? e)) ? 'offline' : 'other') },
  './photos': { publicUrl: (p) => 'https://example.invalid/' + p },
};
const orig = Module._load;
Module._load = function (req, ...rest) { return Object.prototype.hasOwnProperty.call(stubs, req) ? stubs[req] : orig.call(this, req, ...rest); };
globalThis.__VM_DATA_MODE = 'server';
const core = require(path.join(dir, 'data', 'core.js'));
const S = require(path.join(dir, 'data', 'server', 'sync.js'));
const db = () => core.state.db;
const ids = (list) => list.map((x) => x.id).sort().join(',');
const home = async (rowsIds, who) => { const list = ACCOUNTS[who ?? 'u_me'].tables.posts.filter((p) => rowsIds.includes(p.id)); return S.withPostRows(list); };
const reset = async () => { S.signedOut(); await wait(20); mem.clear(); srv.delays = {}; };

(async () => {
  try {
    // 1. New account: the Home answer arrives first, the account data later. The posts stay.
    await reset();
    srv.me = 'u_me';
    // The first answers come quickly; the last steps (tickets, purchases, photos) are slow: Home answers in between.
    srv.delays = { tickets: 90, my_purchases: 90, ticket_notes: 90 };
    const p1 = S.startFor('u_me');
    await wait(40);
    await home(['h1', 'h2']);
    ok(ids(db().items).includes('h1'), '1) Home answer first: the posts are shown while the account loads');
    await p1;
    ok(['h1', 'h2', 'm1'].every((id) => db().items.some((x) => x.id === id)) && S.net().phase === 'ready', '1) …and they stay after the account data arrives (merged, not replaced by the older copy)');
    // 2. Account data first, Home answer later.
    await reset();
    srv.me = 'u_me';
    await S.startFor('u_me');
    await home(['h1', 'h2']);
    ok(['h1', 'h2', 'm1'].every((id) => db().items.some((x) => x.id === id)), '2) account data first, Home answer later: the posts stay');
    // 3. Many different orders of the server answers: the posts always stay.
    let allGood = true;
    for (let k = 0; k < 15; k++) {
      await reset();
      srv.me = 'u_me';
      const tables = ['chats', 'notifications', 'posts', 'profiles', 'private_profiles', 'messages', 'saved_items', 'sales', 'ratings', 'my_blocked_users', 'is_admin', 'tickets', 'my_purchases', 'post_photos'];
      srv.delays = Object.fromEntries(tables.map((t) => [t, Math.floor(Math.random() * 60)]));
      const p = S.startFor('u_me');
      await wait(Math.floor(Math.random() * 150));
      await home(['h1', 'h2']);
      await p;
      if (!['h1', 'h2', 'm1'].every((id) => db().items.some((x) => x.id === id))) allGood = false;
    }
    ok(allGood, '3) 15 random orders of the server answers: Home posts and my posts are never lost');
    // 4. Visitor on Home, then log in: the posts stay (and a blocked person's post disappears).
    await reset();
    srv.me = null;
    S.withVisitorRows(ACCOUNTS.u_me.tables.posts.filter((p) => ['h1', 'h2', 'hb'].includes(p.id)).map((p) => ({ ...p, seller_name: 'X', seller_since: iso(9e8), photos: [] })));
    ok(['h1', 'h2', 'hb'].every((id) => db().items.some((x) => x.id === id)), '4) visitor on Home: the posts are shown');
    srv.me = 'u_me';
    await S.startFor('u_me');
    ok(['h1', 'h2'].every((id) => db().items.some((x) => x.id === id)), '4) …log in: the posts stay');
    ok(!db().items.some((x) => x.id === 'hb'), '8) someone I blocked: their post does not show after login');
    // 5. A new message and alert that arrive while the account data is loading are not lost.
    await reset();
    srv.me = 'u_me';
    srv.delays = { chats: 50, notifications: 50, messages: 50 };
    const p5 = S.startFor('u_me');
    await wait(10);
    S.apply((d) => {
      d.notices.push({ id: 'n_live', userId: 'u_me', text: { en: 'New!', ar: 'جديد!' }, at: Date.now() });
      d.chats.push({ id: 'c_live', itemId: 'h2', buyerId: 'u_me', sellerId: 's1', messages: [{ id: 'm_live', from: 's1', text: 'Just now', at: Date.now() }], readBy: {}, kind: 'post' });
    });
    await p5;
    ok(db().notices.some((n) => n.id === 'n_live') && db().notices.some((n) => n.id === 'n1'), '5) an alert that arrived while loading is kept (with the loaded ones)');
    ok(db().chats.some((c) => c.id === 'c_live') && db().chats.some((c) => c.id === 'c1'), '5) a new chat/message that arrived while loading is kept');
    // 6. Coming back from the background (loadAll again): Home does not become empty, a removed chat does not come back.
    S.apply((d) => { d.chats.push({ id: 'c_removed', itemId: 'h1', buyerId: 'u_me', sellerId: 's1', messages: [], readBy: {}, kind: 'post' }); });
    await home(['h1', 'h2']);
    await S.loadAll();
    ok(['h1', 'h2'].every((id) => db().items.some((x) => x.id === id)), '6) back from the background: Home posts are still there');
    ok(!db().chats.some((c) => c.id === 'c_removed'), '6) a chat the server no longer has does not come back');
    // 7. Log out and log in with another account: nothing from the first account appears, not even for a moment.
    const seen = [];
    const unsub = core.subscribe ? core.subscribe(() => seen.push(JSON.stringify(db().chats.map((c) => c.id)) + JSON.stringify(db().notices.map((n) => n.id)))) : null;
    S.signedOut();
    ok(!db().chats.length && !db().notices.length, '7) after logging out: no chats or alerts of the first account are left');
    srv.me = 'u_b';
    await S.startFor('u_b');
    ok(db().chats.some((c) => c.id === 'cB') && !db().chats.some((c) => c.id === 'c1') && !db().notices.some((n) => n.id === 'n1') && !db().items.some((x) => x.id === 'm1'), '7) the second account sees only its own chats, alerts and posts');
    if (unsub) unsub();
    ok(!seen.some((x) => /"c1"|"n1"/.test(x)), '7) …not even for a moment while it loaded');
    // 7b. Switching accounts while the first one is still loading: its late answers are thrown away.
    await reset();
    srv.me = 'u_me';
    srv.delays = { chats: 80, notifications: 80, messages: 80, posts: 80 };
    const pa = S.startFor('u_me');
    await wait(10);
    S.signedOut();
    srv.me = 'u_b';
    srv.delays = {};
    await S.startFor('u_b');
    await pa;
    await wait(100);
    ok(!db().chats.some((c) => c.id === 'c1') && !db().notices.some((n) => n.id === 'n1') && db().chats.some((c) => c.id === 'cB'), '7) switching accounts while the first was still loading: its late answers never appear');
    // 7c. Another account signs in without a sign-out in between: the first account's data is cleared at once.
    await reset();
    srv.me = 'u_me';
    await S.startFor('u_me');
    srv.me = 'u_b';
    const pb = S.startFor('u_b');
    ok(!db().chats.some((c) => c.id === 'c1') && !db().notices.some((n) => n.id === 'n1'), '7) a different account signing in: nothing of the first one stays, from the first moment');
    await pb;
    // 9. Live updates start before loading, so nothing that arrives during the first load is missed.
    const src = fs.readFileSync(path.join(root, 'src', 'data', 'server', 'sync.ts'), 'utf8');
    ok(src.indexOf('  startLive();\n  await loadAll();\n}') > 0, '5) live updates start before the first load (messages and alerts during loading are merged in)');
    // 10. The Home list uses the logged-in person (not "visitor") and ignores answers that started for someone else.
    const se = fs.readFileSync(path.join(root, 'src', 'data', 'search.ts'), 'utf8');
    ok(/\}, \[key, viewer\]\);/.test(se) && /const stale = \(\) => my !== run\.current \|\| \(net\(\)\.me \?\? null\) !== \(forViewer \?\? null\);/.test(se) && /if \(stale\(\)\) return;\n        await withPostRows\(rows\);/.test(se), '4) Home and pull to refresh load as the logged-in person; an answer for the earlier person is ignored');
    // 11. Email, Apple and Google sign-in (and a first login that opens "Finish your profile") all go through the same startFor.
    const au = fs.readFileSync(path.join(root, 'src', 'data', 'server', 'auth.ts'), 'utf8');
    ok(/if \(id && id !== net\(\)\.me\) startFor\(id\);/.test(au) && !/state\.db\s*=/.test(au), 'logins (email, Apple, Google) all load the account through startFor (none replaces the data itself)');
    const sh = fs.readFileSync(path.join(root, 'src', 'core', 'Shell.tsx'), 'utf8');
    ok(/setStack\(\(st\) => \(st\.some\(\(r\) => r\.name === 'completeProfile'\) \? st : \[\.\.\.st, \{ key: rk\(\), name: 'completeProfile' \}\]\)\);/.test(sh), 'a first login that needs "Finish your profile" opens it on top (Home underneath keeps its posts)');
    // 12. An empty list while the account is still loading shows "Loading…".
    ok(/\(search\.loading \|\| accountLoading\) && !search\.items\.length/.test(fs.readFileSync(path.join(root, 'src', 'screens', 'mhome.tsx'), 'utf8')) && /accountLoading \?/.test(fs.readFileSync(path.join(root, 'src', 'screens', 'chat.tsx'), 'utf8')) && /accountLoading \?/.test(fs.readFileSync(path.join(root, 'src', 'screens', 'msell.tsx'), 'utf8')), 'an empty Home, Chats or My posts while the account loads shows "Loading…", not "Nothing here yet"');
    // 13. No other place puts an older copy over the data.
    const replacers = (src.match(/state\.db = [^;]+;/g) ?? []).filter((x) => !/emptyDb|merged|mergeCached|= d;/.test(x));
    ok(!/state\.db = d;\n      scheduleSave\(\);\n      emit\(\);\n      setNet\(\{ phase: 'ready'/.test(src) && replacers.length === 0, 'no other place replaces the data with an older copy after waiting');
  } catch (e) {
    fails++;
    console.log('FAIL  ' + (e.stack || e));
  }
  console.log(fails ? `\n${fails} loading checks failed.` : `\nAll ${passes} loading checks passed.`);
  process.exit(fails ? 1 : 0);
})();
