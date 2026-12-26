// Tests the database setup on this computer, with no Supabase keys:
// a small Postgres (PGlite) with stand-ins for Supabase's auth, storage and live-update parts.
// 1) runs supabase/setup.sql twice (it must be safe to run again), 2) runs supabase/tests/security_check.sql,
// 3) checks the server spelling rules match the app's.
// Usage: node scripts/db-test.mjs <folder where @electric-sql/pglite is installed>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const pgDir = process.argv[2] || process.env.PGLITE_DIR;
if (!pgDir) {
  console.log('Usage: node scripts/db-test.mjs <folder with @electric-sql/pglite installed>');
  process.exit(2);
}
const req = createRequire(path.join(pgDir, 'package.json'));
const { PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href);
const { pg_trgm } = await import(pathToFileURL(req.resolve('@electric-sql/pglite/contrib/pg_trgm')).href);

const STUBS = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema extensions;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{"provider":"email"}'::jsonb, created_at timestamptz default now());
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant execute on function auth.jwt() to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')), '')::uuid $$;
grant usage on schema auth, storage, extensions to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid default auth.uid(), created_at timestamptz default now());
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated;
create publication supabase_realtime;
`;

let fails = 0;
const pass = (m) => console.log('PASS  ' + m);
const fail = (m) => { fails++; console.log('FAIL  ' + m); };

const db = new PGlite({ extensions: { pg_trgm } });
await db.exec(STUBS);
const setup = fs.readFileSync(path.join(root, 'supabase', 'setup.sql'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'supabase', 'migrations', '20261224000000_marketplace.sql'), 'utf8');
if (setup === migration) pass('setup.sql is the same as the migration'); else fail('setup.sql differs from supabase/migrations');
try { await db.exec(setup); pass('setup runs'); } catch (e) { fail('setup failed: ' + e.message); }

// Some data, then run the setup again: nothing may be lost.
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('11111111-1111-4111-8111-111111111111', 'keep@example.invalid', '{"first_name":"Keep","area":"rsi","phone":"0599999999"}');
  update public.categories set name_en = 'Edited by Admin' where id = 'books';`);
try { await db.exec(setup); pass('setup runs a second time'); } catch (e) { fail('second run failed: ' + e.message); }
const kept = await db.query(`select (select count(*) from public.profiles where first_name = 'Keep')::int as p, (select name_en from public.categories where id = 'books') as c`);
if (kept.rows[0].p === 1 && kept.rows[0].c === 'Edited by Admin') pass('running again kept profiles and Admin edits'); else fail('running again changed data');

// Phone optional: the first run sets phone_required to false ONE time; a later choice stays when the file runs again.
{
  const p1 = (await db.query(`select value #>> '{}' v from public.settings where key = 'phone_required'`)).rows[0].v;
  await db.exec(`update public.settings set value = 'true' where key = 'phone_required'`);
  await db.exec(setup);
  const p2 = (await db.query(`select value #>> '{}' v from public.settings where key = 'phone_required'`)).rows[0].v;
  await db.exec(`update public.settings set value = 'false' where key = 'phone_required'`);
  if (p1 === 'false' && p2 === 'true') pass('phone number optional: phone_required became false once; changing it back to true and running the file again keeps your choice');
  else fail('phone_required one-time change wrong: ' + p1 + ' / ' + p2);
}
// Every table has the rules switched on.
const noRls = await db.query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
if (!noRls.rows.length) pass('row level security is on for every table'); else fail('no RLS on: ' + noRls.rows.map((r) => r.relname).join(', '));
// Every function has a fixed search_path.
const noPath = await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%')`);
if (!noPath.rows.length) pass('every server function has a fixed search_path'); else fail('no search_path: ' + noPath.rows.map((r) => r.proname).join(', '));
// Logged-out visitors (anon) have no table rights at all.
const anonGrants = await db.query(`select table_name, privilege_type from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'`);
if (!anonGrants.rows.length) pass('logged-out visitors have no access to any table'); else fail('anon grants: ' + JSON.stringify(anonGrants.rows));
const anonExec = await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.proname not in ('check_signup_phone', 'public_settings', 'public_post_rows', 'public_profile', 'public_catalog', 'public_avatars')`);
if (!anonExec.rows.length) pass('logged-out visitors can call no server function except the sign-up phone check and the safe browsing functions (public_settings, public_post_rows, public_profile, public_catalog)'); else fail('anon can call: ' + anonExec.rows.map((r) => r.proname).join(', '));
const phoneCopy = await db.query(`select (select count(*) from public.private_phones where phone = '+966599999999')::int as n, (select count(*) from auth.users where raw_user_meta_data ? 'phone')::int as m`);
if (phoneCopy.rows[0].n === 1 && phoneCopy.rows[0].m === 0) pass('the phone from sign-up is kept only in private_phones (not in the login account\'s extra data)'); else fail('phone copy: ' + JSON.stringify(phoneCopy.rows[0]));
const internal = await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  and p.proname in ('notify_user', 'end_hold', 'admin_log', 'handle_new_user', 'posts_after', 'messages_after', 'setting_int') and has_function_privilege('authenticated', p.oid, 'execute')`);
if (!internal.rows.length) pass('internal helpers cannot be called from the app'); else fail('app can call: ' + internal.rows.map((r) => r.proname).join(', '));
// Fix 12: visitors may use the schema (for the sign-up phone check) but still have no table access (checked above).
const usage = await db.query(`select has_schema_privilege('anon', 'public', 'USAGE') as a`);
if (usage.rows[0].a) pass('fix 12: visitors can use the schema for the sign-up phone check (and still no table)'); else fail('anon has no usage on public');
// Fix 2: the secret and the one-way codes cannot be read by anyone from the app.
const secretGrants = await db.query(`select table_name from information_schema.role_table_grants where grantee in ('anon', 'authenticated') and table_schema = 'public' and table_name in ('app_secrets', 'blocked_identities')`);
if (!secretGrants.rows.length) pass('fix 2: the secret and the one-way codes of suspended accounts are not readable from the app'); else fail('readable: ' + JSON.stringify(secretGrants.rows));
// Fix 6: closing notes only in the Admin-only table.
const noteCols = await db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'reports' and column_name like 'closed%'`);
if (!noteCols.rows.length) pass('fix 6: closing notes are only in report_reviews (Admin only)'); else fail('reports still has ' + noteCols.rows.map((r) => r.column_name).join(', '));
// The sold price is not in any table other users can read.
const priceCols = await db.query(`select table_name from information_schema.columns where table_schema = 'public' and column_name = 'price' and table_name not in ('posts', 'sale_prices')`);
if (!priceCols.rows.length) pass('sold prices live only in sale_prices'); else fail('price also in ' + priceCols.rows.map((r) => r.table_name).join(', '));

// The security check (it always ends with an error on purpose, which undoes everything).
const check = fs.readFileSync(path.join(root, 'supabase', 'tests', 'security_check.sql'), 'utf8');
try {
  await db.exec(check);
  fail('security check did not finish');
} catch (e) {
  if (/ALL \d+ SECURITY CHECKS PASSED/.test(e.message)) pass('security check: ' + e.message.split('.')[0]);
  else fail('security check: ' + e.message);
}
const left = await db.query(`select count(*)::int as n from auth.users where email like 'test-%@example.invalid'`);
if (left.rows[0].n === 0) pass('the security check left nothing behind'); else fail('security check left test users');

// The security check on a database with real users' data and your own Admin choices: a normal new sale (buyer window
// still to show) older than 1 hour, other hold / ask / hide times, a renamed category, a real post waiting for review and an
// old alert with "400.00". The check must still pass, and must leave all of it exactly as it was.
try {
  await db.exec(`do $$
  declare s uuid := '61111111-1111-4111-8111-111111111111'; b uuid := '62222222-2222-4222-8222-222222222222';
    p1 uuid := '71111111-1111-4111-8111-111111111111'; p2 uuid := '72222222-2222-4222-8222-222222222222';
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      (s, 'real-s@example.invalid', '{"first_name":"Real seller","area":"rsi","terms_version":"2026-12-24"}'),
      (b, 'real-b@example.invalid', '{"first_name":"Real buyer","area":"rsi","terms_version":"2026-12-24"}');
    insert into public.posts (id, seller_id, title, price, condition, category, area) values (p1, s, 'Real sofa', 300, 'good', 'furniture', 'rsi'), (p2, s, 'Real lamp', 20, 'good', 'home', 'rsi');
    update public.posts set status = 'sold' where id = p1;
    insert into public.sales (id, post_id, seller_id, buyer_id, buyer_kind, buyer_prompt, created_at) values ('81111111-1111-4111-8111-111111111111', p1, s, b, 'app', true, now() - interval '2 hours');
    update public.posts set hidden = true, hidden_by = 'admin' where id = p2;
    insert into public.post_moderation (post_id, seller_id, reason, message, hidden_at, review_requested_at) values (p2, s, 'other', 'Please fix', now(), now());
    insert into public.notifications (user_id, text_en, text_ar) values (s, 'Old alert: SAR 400.00', 'تنبيه قديم');
    update public.settings set value = '60' where key = 'hold_minutes';
    update public.settings set value = '30' where key = 'ask_days';
    update public.settings set value = '45' where key = 'hide_days';
    update public.settings set value = '3' where key = 'direct_chats_per_day';
    update public.categories set name_en = 'Other things' where id = 'other';
  end $$;`);
  const SNAP = `select (select string_agg(key || '=' || value::text, ',' order by key) from public.settings where key in ('hold_minutes', 'ask_days', 'hide_days', 'direct_chats_per_day')) st,
    (select name_en from public.categories where id = 'other') cat, (select count(*) from public.sales where buyer_prompt)::int sp,
    (select count(*) from public.post_moderation where review_requested_at is not null)::int rv, (select count(*) from public.notifications where text_en like '%400.00')::int nt`;
  const before = (await db.query(SNAP)).rows[0];
  try { await db.exec(check); fail('security check with real data did not finish'); } catch (e) {
    if (/ALL \d+ SECURITY CHECKS PASSED/.test(e.message)) pass('security check with real users\' data and changed Admin settings: ' + e.message.split('.')[0]);
    else fail('security check with real data: ' + e.message);
  }
  const after = (await db.query(SNAP)).rows[0];
  if (JSON.stringify(before) === JSON.stringify(after)) pass('the security check saved nothing: real sales, settings, category names, reviews and alerts are unchanged'); else fail(`the security check changed real data: ${JSON.stringify(before)} → ${JSON.stringify(after)}`);
  await db.exec(`update public.settings set value = '120' where key = 'hold_minutes'; update public.settings set value = '14' where key = 'ask_days';
    update public.settings set value = '21' where key = 'hide_days'; update public.settings set value = '10' where key = 'direct_chats_per_day';
    update public.categories set name_en = 'Other' where id = 'other'; delete from auth.users where email like 'real-%@example.invalid';`);
} catch (e) { fail('real-data security check setup failed: ' + e.message); }

// run_post_checks: one post that fails (a stand-in error, only in this local copy) never stops the others.
try {
  await db.exec(`do $$
  declare s uuid := '41111111-1111-4111-8111-111111111111'; b uuid := '42222222-2222-4222-8222-222222222222';
    q1 uuid := '51111111-1111-4111-8111-111111111111'; q2 uuid := '52222222-2222-4222-8222-222222222222'; r text;
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      (s, 'rpc-seller@example.invalid', '{"first_name":"Nora","area":"rsi","terms_version":"2026-12-24"}'),
      (b, 'rpc-buyer@example.invalid', '{"first_name":"Omar","area":"rsi","terms_version":"2026-12-24"}');
    perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(q1, 'Broken one', '', 10, 'good', null, 'other', 'rsi', false, '[]');
    perform public.publish_post(q2, 'Good one', '', 10, 'good', null, 'other', 'rsi', false, '[]');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    set local role authenticated;
    r := public.place_hold(q1); r := public.place_hold(q2);
    reset role;
  end $$;
  update public.posts set hold_until = now() - interval '1 minute' where id in ('51111111-1111-4111-8111-111111111111', '52222222-2222-4222-8222-222222222222');
  update public.settings set value = '0' where key = 'last_checks';
  create function public.test_break() returns trigger language plpgsql set search_path = '' as $f$ begin
    if new.id = '51111111-1111-4111-8111-111111111111' then raise exception 'stand-in failure'; end if; return new; end $f$;
  create trigger test_break before update on public.posts for each row execute function public.test_break();`);
  await db.exec(`do $$ begin
    perform set_config('request.jwt.claims', json_build_object('sub', '42222222-2222-4222-8222-222222222222', 'role', 'authenticated')::text, true);
    set local role authenticated; perform public.run_post_checks(); reset role; end $$;`);
  const st = (await db.query(`select string_agg(status, ',' order by title) s from public.posts where id in ('51111111-1111-4111-8111-111111111111', '52222222-2222-4222-8222-222222222222')`)).rows[0].s;
  if (st === 'hold,active') pass('run_post_checks: one post that fails is skipped and the other hold still ends'); else fail('run_post_checks with one bad post: ' + st);
} catch (e) { fail('run_post_checks with one bad post failed: ' + e.message); }
await db.exec(`drop trigger if exists test_break on public.posts; drop function if exists public.test_break();
  delete from auth.users where email like 'rpc-%@example.invalid';`);

// Upgrade test: the setup.sql that is live now (tests/upgrade_from.sql) with real-looking accounts, posts, chats,
// offers, holds and sales, then the new setup.sql twice. Nothing may be lost, the new columns must exist,
// and the security check must still pass on the upgraded database.
{
  const up = new PGlite({ extensions: { pg_trgm } });
  await up.exec(STUBS);
  await up.exec(fs.readFileSync(path.join(root, 'supabase', 'tests', 'upgrade_from.sql'), 'utf8'));
  await up.exec(`do $$
  declare s uuid := '21111111-1111-4111-8111-111111111111'; b uuid := '22222222-2222-4222-8222-222222222222';
    p1 uuid := '31111111-1111-4111-8111-111111111111'; p2 uuid := '32222222-2222-4222-8222-222222222222'; p3 uuid := '33333333-3333-4333-8333-333333333333';
    c1 uuid; c2 uuid; r text;
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      (s, 'real-seller@example.invalid', '{"first_name":"Sami","area":"rsi","terms_version":"2026-12-24","phone":"0599999301"}'),
      (b, 'real-buyer@example.invalid', '{"first_name":"Huda","area":"rsi","terms_version":"2026-12-24","phone":"0599999302"}');
    perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(p1, 'Sofa', 'Clean', 900, 'good', null, 'furniture', 'rsi', false, '[]');
    perform public.publish_post(p2, 'Bike', '', 300, 'good', null, 'sports', 'rsi', false, '[]');
    perform public.publish_post(p3, 'Lamp', '', 40, 'good', null, 'home', 'rsi', false, '[]');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    set local role authenticated;
    c1 := public.open_chat(p1, gen_random_uuid());
    insert into public.messages (id, chat_id, body) values (gen_random_uuid(), c1, 'Is it still available?');
    r := public.make_offer(c1, gen_random_uuid(), gen_random_uuid(), 800);
    c2 := public.open_chat(p2, gen_random_uuid());
    insert into public.messages (id, chat_id, body) values (gen_random_uuid(), c2, 'I will take it');
    r := public.place_hold(p2);
    insert into public.saved_items (post_id) values (p3);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', s, 'role', 'authenticated')::text, true);
    set local role authenticated;
    r := public.mark_sold(p2, gen_random_uuid(), b, 280);
    reset role;
  end $$;`);
  const COUNT = `select (select count(*) from auth.users)::int u, (select count(*) from public.profiles)::int pr, (select count(*) from public.private_phones)::int ph,
    (select count(*) from public.posts)::int po, (select count(*) from public.chats)::int ch, (select count(*) from public.messages)::int me,
    (select count(*) from public.offers)::int o, (select count(*) from public.holds)::int h, (select count(*) from public.sales)::int sa,
    (select count(*) from public.sale_prices)::int sp, (select count(*) from public.saved_items)::int sv, (select count(*) from public.notifications)::int n,
    (select string_agg(status, ',' order by title) from public.posts) st`;
  const before = (await up.query(COUNT)).rows[0];
  let okUp = true;
  for (const run of [1, 2]) {
    try { await up.exec(setup); } catch (e) { okUp = false; fail(`upgrade: the new setup.sql failed on a database with data (run ${run}): ${e.message}`); }
  }
  const after = (await up.query(COUNT)).rows[0];
  if (okUp && JSON.stringify(before) === JSON.stringify(after) && before.po === 3 && before.me >= 3 && before.sa === 1) pass(`upgrade: the new setup.sql ran twice on a database with accounts, posts, chats, messages, offers, holds and a sale, and kept every row (${JSON.stringify(after)})`);
  else fail(`upgrade changed data: before ${JSON.stringify(before)} after ${JSON.stringify(after)}`);
  const cols = await up.query(`select count(*)::int n from information_schema.columns where table_schema = 'public' and table_name = 'chats' and column_name in ('buyer_hidden_at', 'seller_hidden_at')`);
  const tabs = await up.query(`select count(*)::int n from information_schema.tables where table_schema = 'public' and table_name in ('push_tokens', 'notification_prefs')`);
  if (cols.rows[0].n === 2 && tabs.rows[0].n === 2) pass('upgrade: the new chat columns were added to the existing chats table, and the push tables exist'); else fail('upgrade: new columns or tables missing');
  const kinds = await up.query(`select (select count(*) from public.chats where kind = 'post')::int p, (select count(*) from public.chats)::int a, (select count(*) from public.sales where buyer_prompt)::int bp, (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'sale_claims')::int sc, (select value #>> '{}' from public.settings where key = 'direct_chats_per_day') dl`);
  const kk = kinds.rows[0];
  if (kk.p === kk.a && kk.sc === 1 && kk.dl === '10') pass('upgrade: existing chats stay "post" chats (old closed chats never become direct), sale_claims exists, direct_chats_per_day = 10');
  else fail('upgrade: new chat type / sale columns wrong: ' + JSON.stringify(kk));
  const sett = await up.query(`select count(*)::int n from public.settings where key in ('profile_required', 'push_enabled')`);
  if (sett.rows[0].n === 2) pass('upgrade: the new settings were added (profile_required on, push_enabled off)'); else fail('upgrade: new settings missing');
  // Profile photos and alert kinds: the new optional fields exist, and the functions the app you have now uses still work.
  {
    const r = (await up.query(`select (select count(*) from information_schema.columns where table_schema = 'public' and ((table_name = 'profiles' and column_name = 'avatar_path') or (table_name = 'notifications' and column_name = 'kind')))::int c,
      (select count(*) from pg_proc where proname in ('admin_read_chat', 'admin_warn', 'admin_suspend', 'admin_close_report', 'mark_chat_read', 'public_profile', 'set_my_avatar', 'admin_read_chat_v2', 'public_avatars'))::int f,
      (select count(*) from public.profiles where avatar_path is not null)::int a`)).rows[0];
    if (r.c === 2 && r.f === 9 && r.a === 0) pass('upgrade: profile photos and alert kinds were added (all optional, nobody has a photo yet); the functions the current app uses are still there');
    else fail('upgrade: photo/alert fields or old functions missing: ' + JSON.stringify(r));
  }
  // An old post (from before the upgrade) gets a word Admin adds now: changing its price and removing it still work.
  try {
    await up.exec(`insert into public.blocked_words (word) values ('lamp');
    do $$ declare r text; begin
      perform set_config('request.jwt.claims', json_build_object('sub', '21111111-1111-4111-8111-111111111111', 'role', 'authenticated')::text, true);
      set local role authenticated;
      update public.posts set price = 35 where id = '33333333-3333-4333-8333-333333333333';
      r := public.remove_post('33333333-3333-4333-8333-333333333333');
      if r <> 'ok' then raise exception 'remove: %', r; end if;
      reset role; end $$;
    delete from public.blocked_words where word = 'lamp';`);
    pass('upgrade: Admin added a word an old post has; changing its price and removing it still work');
  } catch (e) { fail('upgrade: an old post with a new word could not be changed: ' + e.message); }
  try { await up.exec(check); fail('security check on the upgraded database did not finish'); } catch (e) {
    if (/ALL \d+ SECURITY CHECKS PASSED/.test(e.message)) pass('upgrade: the security check also passes on the upgraded database'); else fail('security check on the upgraded database: ' + e.message);
  }
  await up.close();
}

// Server spelling rules = app spelling rules.
const samples = ['دراجةٌ هوائية', 'أريكة إضافية آمنة', 'مستشفى', 'Sofa, 3-SEAT!', 'جوال ١٢٨ جيجا', 'كَنَبَة'];
const { norm } = await (async () => {
  const dir = process.argv[3];
  if (!dir) return { norm: null };
  // The compiled app code needs a few phone-only modules; plain stand-ins are enough for the spelling rules.
  const Module = createRequire(import.meta.url)('module');
  const orig = Module._load;
  Module._load = function (r, ...rest) {
    if (r === '@react-native-async-storage/async-storage') return { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } };
    if (r === 'react') return { useSyncExternalStore: () => null, useEffect: () => {}, useState: (v) => [v, () => {}] };
    if (r === 'react-native') return { Platform: { OS: 'web' } };
    return orig.call(this, r, ...rest);
  };
  globalThis.__VM_DATA_MODE = 'demo';
  const m = createRequire(path.join(dir, 'x.js'))(path.join(dir, 'data', 'market.js'));
  return { norm: m.norm };
})();
if (norm) {
  for (const s of samples) {
    const r = await db.query('select public.norm_text($1) as n', [s]);
    if (r.rows[0].n === norm(s)) pass(`spelling rules match: ${s} → ${r.rows[0].n}`); else fail(`spelling differs for ${s}: server "${r.rows[0].n}" app "${norm(s)}"`);
  }
}

// Server phone rules = app phone rules (one international format).
if (process.argv[3]) {
  const ph = createRequire(path.join(process.argv[3], 'x.js'))(path.join(process.argv[3], 'data', 'phone.js'));
  let same = 0;
  for (const [input, cc, expected] of ph.PHONE_SAMPLES) {
    const sql = (await db.query('select public.normalize_phone($1) as p', [input.startsWith('+') || cc === 'SA' ? input : ph.toInternational(input, cc)])).rows[0].p;
    const app = ph.normalizePhone(input, cc).e164;
    if ((sql ?? null) === expected && (app ?? null) === expected) same++;
    else fail(`phone rule for "${input}" (${cc}): expected ${expected}, server ${sql}, app ${app}`);
  }
  if (same === ph.PHONE_SAMPLES.length) pass(`phone rules match on the server and in the app (${same} samples: 05…, 5…, +966…, ٠٥…, other countries, wrong numbers)`);
}

// Server contact rules = app contact rules (phone numbers, emails, links).
if (process.argv[3]) {
  const c = createRequire(path.join(process.argv[3], 'x.js'))(path.join(process.argv[3], 'data', 'contact.js'));
  let same = 0;
  for (const [text, expected] of c.CONTACT_SAMPLES) {
    const r = await db.query('select public.has_contact($1) as h', [text]);
    const server = r.rows[0].h;
    const app = c.hasContactInfo(text);
    if (server === expected && app === expected) same++;
    else fail(`contact rule for "${text}": expected ${expected}, server ${server}, app ${app}`);
  }
  if (same === c.CONTACT_SAMPLES.length) pass(`contact rules match on the server and in the app (${same} samples: phones, emails and links refused; prices, sizes, years and models allowed)`);
}

console.log(fails ? `\n${fails} database checks failed.` : '\nAll database checks passed.');
process.exit(fails ? 1 : 0);
