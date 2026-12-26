-- =====================================================================================
-- Village Marketplace / سوق القرية: the whole database for the marketplace.
-- Paste this into Supabase > SQL Editor > New query > Run.
-- Safe to run more than once, also on a database that already has real accounts, posts, chats and sales.
-- It never deletes or resets data: it only creates what is missing (new columns use "add column if not exists")
-- and refreshes the rules and server functions.
-- Stores are NOT part of this (they stay locked in the app).
-- =====================================================================================

create extension if not exists pg_trgm with schema extensions;
grant usage on schema public to authenticated;
grant usage on schema public to anon; -- only for the sign-up phone check; visitors still have no access to any table

-- ---------------------------------------------------------------- text helper
-- Same spelling rules as the app: أ إ آ → ا, ة → ه, ى → ي, no tashkeel, Arabic digits → 0-9, lower case.
create or replace function public.norm_text(t text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(
    translate(lower(coalesce(t, '')), 'أإآةى٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', 'اااهي01234567890123456789'),
    '[ً-ْـ]', '', 'g'),
    '[[:punct:]،؛؟«»]+', ' ', 'g'),
    '\s+', ' ', 'g'))
$$;

-- ---------------------------------------------------------------- lists
create table if not exists public.areas (
  id text primary key,
  name_en text not null,
  name_ar text not null,
  sort int not null default 0
);
insert into public.areas (id, name_en, name_ar, sort) values
  ('umluj', 'Umluj', 'أملج', 1),
  ('rsi', 'Red Sea International Airport area', 'منطقة مطار البحر الأحمر الدولي', 2),
  ('wajh', 'Al Wajh area', 'منطقة الوجه', 3),
  ('amaala', 'AMAALA area', 'منطقة أمالا', 4)
on conflict (id) do nothing;

create table if not exists public.categories (
  id text primary key check (id ~ '^[a-z0-9_]{1,40}$'),
  name_en text not null check (char_length(name_en) between 1 and 40),
  name_ar text not null check (char_length(name_ar) between 1 and 40),
  emoji text not null default '🏷️' check (char_length(emoji) <= 8),
  hidden boolean not null default false,
  sort int not null default 0
);
insert into public.categories (id, name_en, name_ar, emoji, sort) values
  ('electronics', 'Electronics', 'إلكترونيات', '💻', 1),
  ('phones', 'Phones', 'جوالات', '📱', 2),
  ('furniture', 'Furniture', 'أثاث', '🛋️', 3),
  ('home', 'Home and kitchen', 'المنزل والمطبخ', '🍳', 4),
  ('appliances', 'Appliances', 'أجهزة منزلية', '🧺', 5),
  ('clothes', 'Clothes and shoes', 'ملابس وأحذية', '👕', 6),
  ('sports', 'Sports and bikes', 'رياضة ودراجات', '🚲', 7),
  ('cars', 'Cars and parts', 'سيارات وقطع', '🚗', 8),
  ('games', 'Games and hobbies', 'ألعاب وهوايات', '🎮', 9),
  ('books', 'Books', 'كتب', '📚', 10),
  ('kids', 'Baby and kids', 'أطفال ومواليد', '🧸', 11),
  ('tools', 'Tools', 'عدد وأدوات', '🔧', 12),
  ('beauty', 'Beauty', 'تجميل', '💄', 13),
  ('other', 'Other', 'أخرى', '📦', 99)
on conflict (id) do nothing;

create table if not exists public.settings (
  key text primary key check (key ~ '^[a-z_]{1,40}$'),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
insert into public.settings (key, value) values
  ('hold_minutes', '120'), ('ask_days', '14'), ('hide_days', '21'), ('last_checks', '0'), ('phone_required', 'true'), ('sms_verification', 'false'), ('profile_required', 'true'), ('push_enabled', 'false'), ('direct_chats_per_day', '10')
on conflict (key) do nothing;

-- ---------------------------------------------------------------- people
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Public profile: what every logged-in person may see.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '' check (char_length(first_name) <= 40),
  area text references public.areas(id) on delete set null,
  lang text not null default 'ar' check (lang in ('ar', 'en')),
  created_at timestamptz not null default now(),
  sold_count int not null default 0,
  rating_sum int not null default 0,
  rating_count int not null default 0
);

-- Private profile: only the person and Admin.
create table if not exists public.private_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  terms_version text,
  terms_accepted_at timestamptz,
  suspended_at timestamptz,
  suspend_note text check (char_length(suspend_note) <= 500),
  warnings jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Phone numbers: their own private table (only the person and Admin). One international format (+9665…),
-- one account per number. "verified" stays false until SMS verification is turned on later.
create table if not exists public.private_phones (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone text not null unique check (phone ~ '^[+][1-9][0-9]{7,14}$'),
  verified boolean not null default false,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.blocks (
  blocker_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ---------------------------------------------------------------- posts
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  price numeric(10, 2) not null check (price >= 0 and price <= 1000000),
  condition text not null check (condition in ('new', 'like_new', 'good', 'fair', 'repair', 'parts')),
  issue text check (issue is null or char_length(issue) <= 300),
  category text not null default 'other' references public.categories(id),
  area text not null references public.areas(id),
  leaving_soon boolean not null default false,
  leave_by timestamptz,
  status text not null default 'active' check (status in ('active', 'hold', 'sold', 'removed')),
  hold_until timestamptz,
  hold_started timestamptz,
  prev_price numeric(10, 2),
  asked_at timestamptz,
  confirmed_at timestamptz,
  hidden boolean not null default false,
  hidden_by text check (hidden_by in ('stale', 'admin')),
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search_text text not null default '',
  constraint posts_issue_needed check (condition not in ('repair', 'parts') or char_length(btrim(coalesce(issue, ''))) >= 2)
);
create index if not exists posts_list on public.posts (status, hidden, created_at desc);
create index if not exists posts_seller on public.posts (seller_id, created_at desc);
create index if not exists posts_search on public.posts using gin (search_text extensions.gin_trgm_ops);

create table if not exists public.post_photos (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  path text not null check (path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'),
  thumb_path text check (thumb_path is null or thumb_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'),
  sort int not null default 0 check (sort between 0 and 9),
  created_at timestamptz not null default now()
);
create index if not exists post_photos_post on public.post_photos (post_id, sort);

create table if not exists public.saved_items (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  q text not null default '' check (char_length(q) <= 100),
  q_groups jsonb not null default '[]'::jsonb check (jsonb_typeof(q_groups) = 'array' and pg_column_size(q_groups) <= 4000),
  cat text check (char_length(cat) <= 40),
  min_price numeric(10, 2),
  max_price numeric(10, 2),
  cond text check (cond is null or cond in ('new', 'like_new', 'good', 'fair', 'repair', 'parts')),
  area text check (char_length(area) <= 20),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- chats
create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.posts(id) on delete set null,
  buyer_id uuid references auth.users(id) on delete set null,
  seller_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  buyer_read_at timestamptz,
  seller_read_at timestamptz,
  buyer_hidden_at timestamptz,
  seller_hidden_at timestamptz,
  unique (post_id, buyer_id)
);
-- Databases made with an earlier version of this file get the new columns too (nothing is deleted).
alter table public.chats add column if not exists buyer_hidden_at timestamptz;
alter table public.chats add column if not exists seller_hidden_at timestamptz;
-- 'post' = about a post; 'direct' = a direct message from a profile (no post). Existing chats are all 'post'.
alter table public.chats add column if not exists kind text not null default 'post';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chats_kind_check') then
    alter table public.chats add constraint chats_kind_check check (kind in ('post', 'direct'));
  end if;
end $$;

create table if not exists public.offers (
  id uuid primary key,
  chat_id uuid not null references public.chats(id) on delete cascade,
  post_id uuid references public.posts(id) on delete set null,
  from_id uuid references auth.users(id) on delete set null,
  amount numeric(10, 2) not null check (amount > 0 and amount <= 1000000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'countered', 'cancelled')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);

-- The id is made on the phone, so a message is never saved twice after a bad connection.
create table if not exists public.messages (
  id uuid primary key,
  chat_id uuid not null references public.chats(id) on delete cascade,
  sender_id uuid default auth.uid() references auth.users(id) on delete set null,
  body text not null default '' check (char_length(body) <= 2000),
  photos text[] not null default '{}' check (cardinality(photos) <= 6),
  offer_id uuid references public.offers(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint messages_not_empty check (char_length(btrim(body)) > 0 or cardinality(photos) > 0 or offer_id is not null)
);
create index if not exists messages_chat on public.messages (chat_id, created_at);
create index if not exists messages_sender on public.messages (sender_id, created_at desc);

-- ---------------------------------------------------------------- holds, sales, ratings
create table if not exists public.holds (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  buyer_id uuid references auth.users(id) on delete set null,
  seller_id uuid references auth.users(id) on delete set null,
  started_at timestamptz not null default now(),
  until timestamptz not null,
  ended_at timestamptz,
  end_reason text check (end_reason in ('expired', 'cancelled', 'sold', 'removed')),
  via_offer boolean not null default false
);
create index if not exists holds_post on public.holds (post_id, started_at desc);

-- Who bought what (no price). Seller, buyer and Admin can see it.
create table if not exists public.sales (
  id uuid primary key,
  post_id uuid unique references public.posts(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  buyer_id uuid references auth.users(id) on delete set null,
  buyer_kind text not null default 'app' check (buyer_kind in ('app', 'other')),
  created_at timestamptz not null default now()
);
-- The sold price, in its own table: only that seller and Admin can read it.
create table if not exists public.sale_prices (
  sale_id uuid primary key references public.sales(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  price numeric(10, 2) not null check (price >= 0 and price <= 1000000),
  history jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.sales add column if not exists buyer_prompt boolean not null default false; -- false for sales made before this update
alter table public.sales add column if not exists buyer_seen_at timestamptz;
alter table public.sales add column if not exists buyer_denied_at timestamptz;
alter table public.sales add column if not exists denied_buyer_id uuid references auth.users(id) on delete set null;

create table if not exists public.ratings (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  from_id uuid references auth.users(id) on delete set null,
  to_id uuid not null references auth.users(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  body text not null default '' check (char_length(body) <= 300),
  created_at timestamptz not null default now(),
  unique (sale_id, from_id)
);

-- ---------------------------------------------------------------- reports, alerts, admin
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid default auth.uid() references auth.users(id) on delete set null,
  kind text not null check (kind in ('item', 'user')),
  target_id uuid not null,
  chat_id uuid references public.chats(id) on delete set null,
  reason text not null check (char_length(reason) between 1 and 200),
  note text check (char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open', 'closed', 'removed')),
  created_at timestamptz not null default now()
);
-- Admin's closing note and who closed a report: only Admin can read this (the reporter sees only Open / Reviewed).
create table if not exists public.report_reviews (
  report_id uuid primary key references public.reports(id) on delete cascade,
  admin_id uuid references auth.users(id) on delete set null,
  note text check (char_length(note) <= 1000),
  reviewed_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  text_en text not null,
  text_ar text not null,
  link jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user on public.notifications (user_id, created_at desc);

create table if not exists public.store_interest (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('waitlist', 'owner')),
  store_name text check (char_length(store_name) <= 80),
  store_type text check (char_length(store_type) <= 40),
  area text check (char_length(area) <= 60),
  created_at timestamptz not null default now()
);
create unique index if not exists store_interest_waitlist_once on public.store_interest (user_id) where kind = 'waitlist';

create table if not exists public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_id uuid,
  detail text,
  created_at timestamptz not null default now()
);

-- =====================================================================================
-- Small checks used by the rules (they only ever answer about the person asking)
-- =====================================================================================
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.admins a where a.user_id = auth.uid())
$$;

-- Logged in and not suspended.
create or replace function public.can_act() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not exists (select 1 from public.private_profiles p where p.user_id = auth.uid() and p.suspended_at is not null)
    -- phone required (setting phone_required): no posting, messages, offers or holds without a phone number
    and (exists (select 1 from public.private_phones ph where ph.user_id = auth.uid())
      or coalesce((select (s.value #>> '{}')::boolean from public.settings s where s.key = 'phone_required'), true) = false)
    -- profile finished (also after Apple / Google / Facebook): first name, accepted terms and an email
    and (coalesce((select (s.value #>> '{}')::boolean from public.settings s where s.key = 'profile_required'), true) = false
      or (exists (select 1 from public.profiles pr where pr.id = auth.uid() and btrim(pr.first_name) <> '')
        and exists (select 1 from public.private_profiles pp where pp.user_id = auth.uid() and pp.terms_version is not null)
        and exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(btrim(u.email), '') <> '')))
$$;

-- Is this seller suspended? (their posts are hidden from everyone except them and Admin while suspended)
create or replace function public.is_suspended(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.private_profiles p where p.user_id = u and p.suspended_at is not null)
$$;

-- Did I block them, or did they block me?
create or replace function public.blocked_with(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = other) or (b.blocker_id = other and b.blocked_id = auth.uid()))
$$;

create or replace function public.is_chat_member(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chats x where x.id = c and auth.uid() is not null and (x.buyer_id = auth.uid() or x.seller_id = auth.uid()))
$$;

-- Admin may open a chat only when it was reported.
create or replace function public.chat_reported(c uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() and exists (select 1 from public.reports r where r.chat_id = c)
$$;

-- Can I send in this chat? (false after a block either way, for BOTH people; it never says who blocked)
create or replace function public.can_message(p_chat uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chats c left join public.posts p on p.id = c.post_id
    where c.id = p_chat and auth.uid() is not null
    and c.buyer_id is not null and c.seller_id is not null and auth.uid() in (c.buyer_id, c.seller_id)
    and case when c.kind = 'direct'
      -- direct message: open while neither is blocked and the other person is not suspended
      then not public.is_suspended(case when c.buyer_id = auth.uid() then c.seller_id else c.buyer_id end)
      -- about a post: closed when the post was removed or deleted, paused while Admin hides it
      else p.id is not null and p.status <> 'removed' and p.hidden_by is distinct from 'admin' end
    and not public.blocked_with(case when c.buyer_id = auth.uid() then c.seller_id else c.buyer_id end))
    and public.can_act();
$$;

-- Prices in alerts: "SAR 300", "SAR 12.50" (never "300.00").
create or replace function public.sar(x numeric) returns text
language sql immutable set search_path = '' as $$
  select case when x is null then '' when x = trunc(x) then trunc(x)::text else to_char(x, 'FM999999990.00') end
$$;

-- Storage paths look like "<user id>/<...>". Returns the n-th part as a uuid, or null.
create or replace function public.path_uuid(p text, n int) returns uuid
language plpgsql immutable set search_path = '' as $$
declare part text := split_part(p, '/', n);
begin
  if part ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return part::uuid; end if;
  return null;
end $$;

-- Internal: write an alert for someone (not callable from the app).
create or replace function public.notify_user(p_user uuid, p_en text, p_ar text, p_link jsonb default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, text_en, text_ar, link)
  select p_user, left(p_en, 300), left(p_ar, 300), p_link where p_user is not null
$$;

create or replace function public.setting_int(k text, fallback int) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::int from public.settings s where s.key = k), fallback)
$$;

-- =====================================================================================
-- Triggers
-- =====================================================================================
-- New account: create the public and private profile (first name, area and language from sign-up).
-- Sign-up: phone required (setting phone_required), valid and not used by another account. The number is taken out
-- of the login account's extra data at once, so the only copy is in private_phones.
create or replace function public.check_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare raw text := new.raw_user_meta_data ->> 'phone'; ph text; required boolean;
begin
  select coalesce((value #>> '{}')::boolean, true) into required from public.settings where key = 'phone_required';
  required := coalesce(required, true);
  if coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email' and coalesce(btrim(new.email), '') = '' then
    raise exception 'email_missing' using hint = 'An email is required';
  end if;
  if public.has_contact(new.raw_user_meta_data ->> 'first_name') then
    raise exception 'name_contact' using hint = 'For your privacy, contact is through the app chat only.';
  end if;
  if public.has_offensive(new.raw_user_meta_data ->> 'first_name') then
    raise exception 'name_offensive' using hint = 'Offensive words are not allowed.';
  end if;
  if public.identity_blocked('email', new.email) or public.identity_blocked('phone', public.normalize_phone(raw)) then
    raise exception 'account_blocked' using hint = 'This account cannot be created. Contact us.';
  end if;
  if raw is not null or coalesce(new.raw_app_meta_data ->> 'provider', 'email') = 'email' then
    ph := public.normalize_phone(raw);
    if raw is null and required then raise exception 'phone_missing' using hint = 'A phone number is required';
    elsif raw is not null and ph is null then raise exception 'phone_invalid' using hint = 'The phone number is not valid';
    elsif ph is not null and exists (select 1 from public.private_phones where phone = ph) then raise exception 'phone_used' using hint = 'This phone number is already used';
    end if;
  end if;
  perform set_config('vm.signup_phones', (coalesce(nullif(current_setting('vm.signup_phones', true), ''), '{}')::jsonb || jsonb_build_object(new.id::text, coalesce(ph, '')))::text, true);
  new.raw_user_meta_data := coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'phone';
  return new;
end $$;
drop trigger if exists on_auth_user_check on auth.users;
create trigger on_auth_user_check before insert on auth.users for each row execute function public.check_new_user();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ph text := nullif(coalesce(nullif(current_setting('vm.signup_phones', true), ''), '{}')::jsonb ->> new.id::text, '');
begin
  if ph is not null then
    insert into public.private_phones (user_id, phone) values (new.id, ph);
  end if;
  insert into public.profiles (id, first_name, area, lang)
  values (
    new.id,
    left(btrim(coalesce(nullif(new.raw_user_meta_data ->> 'first_name', ''), split_part(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), ' ', 1), '')), 40),
    (select a.id from public.areas a where a.id = new.raw_user_meta_data ->> 'area'),
    case when new.raw_user_meta_data ->> 'lang' = 'en' then 'en' else 'ar' end
  ) on conflict (id) do nothing;
  insert into public.private_profiles (user_id, email, terms_version, terms_accepted_at)
  values (new.id, new.email, left(new.raw_user_meta_data ->> 'terms_version', 20), case when new.raw_user_meta_data ->> 'terms_version' is not null then now() end)
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.handle_user_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.private_profiles set email = new.email where user_id = new.id;
  return new;
end $$;
drop trigger if exists on_auth_user_email on auth.users;
create trigger on_auth_user_email after update of email on auth.users for each row execute function public.handle_user_email();

-- Accounts made before this setup was run get their profiles now (nothing existing is changed).
insert into public.profiles (id, first_name, area, lang)
select u.id, left(btrim(coalesce(u.raw_user_meta_data ->> 'first_name', '')), 40),
  (select a.id from public.areas a where a.id = u.raw_user_meta_data ->> 'area'),
  case when u.raw_user_meta_data ->> 'lang' = 'en' then 'en' else 'ar' end
from auth.users u
on conflict (id) do nothing;
insert into public.private_profiles (user_id, email) select u.id, u.email from auth.users u on conflict (user_id) do nothing;

-- Phone numbers in one international format. Accepts 05…, 5…, +966…, 00966… and Arabic digits (٠٥…) for Saudi
-- numbers, and +<country code><number> for other countries. Returns null when the number is not valid.
-- The app uses the same rules (src/data/phone.ts); scripts/db-test.mjs checks both agree.
create or replace function public.normalize_phone(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare s text;
begin
  if p is null then return null; end if;
  s := translate(p, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  s := regexp_replace(s, '[[:space:]().-]', '', 'g');
  if s ~ '^00[1-9]' then s := '+' || substr(s, 3); end if;
  if s ~ '^[+]96605[0-9]{8}$' then s := '+966' || substr(s, 6); end if;
  if s ~ '^05[0-9]{8}$' then s := '+966' || substr(s, 2);
  elsif s ~ '^5[0-9]{8}$' then s := '+966' || s;
  elsif s ~ '^9665[0-9]{8}$' then s := '+' || s;
  end if;
  if s !~ '^[+][1-9][0-9]{7,14}$' then return null; end if;
  if s ~ '^[+]966' and s !~ '^[+]9665[0-9]{8}$' then return null; end if;
  return s;
end $$;

-- Before sign-up (also for anyone not logged in): is this number valid and free? Says only ok / invalid / used.
create or replace function public.check_signup_phone(p_phone text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare ph text := public.normalize_phone(p_phone);
begin
  if ph is null then return 'invalid'; end if;
  if exists (select 1 from public.private_phones where phone = ph) or public.identity_blocked('phone', ph) then return 'used'; end if;
  return 'ok';
end $$;

-- No phone numbers, emails or links in posts (Arabic digits too). Prices, sizes, years and model numbers are fine.
-- The app uses the same rules (src/data/contact.ts).
create or replace function public.has_contact(t text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare s text; m text;
begin
  if t is null or btrim(t) = '' then return false; end if;
  s := translate(lower(t), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789');
  if s ~ '[a-z0-9._%+-]+[[:space:]]*@[[:space:]]*[a-z0-9-]+([.][a-z0-9-]+)*[.][a-z]{2,}' then return true; end if;
  if s ~ '(https?://|www[.]|wa[.]me|t[.]me/)' then return true; end if;
  if s ~ '[a-z0-9-]+[.](com|net|org|sa|me|io|co|ly|info|biz|app|link|site|online|store|shop)([^a-z0-9]|$)' then return true; end if;
  if s ~ '[0-9]{10,}' then return true; end if;
  -- digits written with spaces, dashes, dots or brackets between them
  m := regexp_replace(s, '([0-9])[[:space:]()._/-]+(?=[0-9])', '\1', 'g');
  if m ~ '(^|[^0-9])(00|[+])?966[0-9]{8,9}([^0-9]|$)' or m ~ '(^|[^0-9])0?5[0-9]{8}([^0-9]|$)' or m ~ '[+][0-9]{9,}' or m ~ '[0-9]{11,}' then return true; end if;
  return false;
end $$;

-- Posts: search text, price drops, "leaving soon" date, and limits on very fast posting.
create or replace function public.posts_before() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record; t_new boolean; d_new boolean; i_new boolean;
begin
  -- Contact details and offensive words are checked only for a new post, or for the text that really changed.
  -- Changing the status, hold, price or hidden always works, even when Admin later adds a word an old post has.
  t_new := tg_op = 'INSERT' or btrim(coalesce(new.title, '')) is distinct from btrim(coalesce(old.title, ''));
  d_new := tg_op = 'INSERT' or btrim(coalesce(new.description, '')) is distinct from btrim(coalesce(old.description, ''));
  i_new := tg_op = 'INSERT' or btrim(coalesce(new.issue, '')) is distinct from btrim(coalesce(old.issue, ''));
  if (t_new and public.has_contact(new.title)) or (d_new and public.has_contact(new.description)) or (i_new and public.has_contact(new.issue)) then
    raise exception 'contact_info' using hint = 'For your privacy, contact is through the app chat only.';
  end if;
  if (t_new and public.has_offensive(new.title)) or (d_new and public.has_offensive(new.description)) or (i_new and public.has_offensive(new.issue)) then
    raise exception 'offensive' using hint = 'Offensive words are not allowed.';
  end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.posts p where p.seller_id = new.seller_id and p.created_at > now() - interval '1 hour') >= 15 then
      raise exception 'too_fast' using hint = 'Too many posts in one hour';
    end if;
    if new.leaving_soon then new.leave_by := now() + interval '10 days'; end if;
  else
    if new.price < old.price then new.prev_price := old.price;
    elsif new.price > old.price then new.prev_price := null; end if;
    if new.leaving_soon and not old.leaving_soon then new.leave_by := now() + interval '10 days'; end if;
    if not new.leaving_soon then new.leave_by := null; end if;
  end if;
  if new.condition not in ('repair', 'parts') then new.issue := null; end if;
  select name_en, name_ar into c from public.categories where id = new.category;
  new.search_text := public.norm_text(concat_ws(' ', new.title, new.description, c.name_en, c.name_ar));
  new.updated_at := now();
  return new;
end $$;
create or replace function public.profiles_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Only a name that really changes is checked (an unchanged older name never blocks other changes).
  if btrim(coalesce(new.first_name, '')) is not distinct from btrim(coalesce(old.first_name, '')) then return new; end if;
  if public.has_contact(new.first_name) then raise exception 'contact_info' using hint = 'For your privacy, contact is through the app chat only.'; end if;
  if public.has_offensive(new.first_name) then raise exception 'offensive' using hint = 'Offensive words are not allowed.'; end if;
  return new;
end $$;
drop trigger if exists profiles_before on public.profiles;
create trigger profiles_before before update of first_name on public.profiles for each row execute function public.profiles_before();

drop trigger if exists posts_before on public.posts;
create trigger posts_before before insert or update on public.posts for each row execute function public.posts_before();

-- Does a post match a search? (the app sends each word with its meaning in the other language)
create or replace function public.groups_match(groups jsonb, hay text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare g jsonb; w text; hit boolean;
begin
  if groups is null or jsonb_typeof(groups) <> 'array' or jsonb_array_length(groups) = 0 then return true; end if;
  for g in select * from jsonb_array_elements(groups) loop
    hit := false;
    if jsonb_typeof(g) = 'array' then
      for w in select public.norm_text(x) from jsonb_array_elements_text(g) x loop
        if w <> '' and (position(w in hay) > 0 or (char_length(w) >= 4 and extensions.word_similarity(w, hay) >= 0.6)) then hit := true; exit; end if;
      end loop;
    end if;
    if not hit then return false; end if;
  end loop;
  return true;
end $$;

create or replace function public.posts_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s record; u record;
begin
  if tg_op = 'INSERT' and new.hidden then return null; end if;
  if tg_op = 'INSERT' then
    for s in select * from public.saved_searches ss where ss.user_id <> new.seller_id
      and (ss.cat is null or ss.cat = new.category) and (ss.min_price is null or new.price >= ss.min_price)
      and (ss.max_price is null or new.price <= ss.max_price) and (ss.cond is null or ss.cond = new.condition)
      and (ss.area is null or ss.area = new.area) and public.groups_match(ss.q_groups, new.search_text)
      and not exists (select 1 from public.blocks b where (b.blocker_id = ss.user_id and b.blocked_id = new.seller_id) or (b.blocker_id = new.seller_id and b.blocked_id = ss.user_id))
    loop
      perform public.notify_user(s.user_id,
        format('New post for your saved search "%s": %s, SAR %s', coalesce(nullif(s.q, ''), 'all'), new.title, public.sar(new.price)),
        format('إعلان جديد لبحثك المحفوظ "%s": %s، %s ريال', coalesce(nullif(s.q, ''), 'الكل'), new.title, public.sar(new.price)),
        jsonb_build_object('screen', 'item', 'params', jsonb_build_object('itemId', new.id)));
    end loop;
  elsif new.price < old.price and new.status in ('active', 'hold') then
    for u in select si.user_id from public.saved_items si where si.post_id = new.id and si.user_id <> new.seller_id
      and not exists (select 1 from public.blocks b where (b.blocker_id = si.user_id and b.blocked_id = new.seller_id) or (b.blocker_id = new.seller_id and b.blocked_id = si.user_id)) loop
      perform public.notify_user(u.user_id,
        format('Price dropped: %s now SAR %s (was %s)', new.title, public.sar(new.price), public.sar(old.price)),
        format('انخفض السعر: %s الآن %s ريال (كان %s)', new.title, public.sar(new.price), public.sar(old.price)),
        jsonb_build_object('screen', 'item', 'params', jsonb_build_object('itemId', new.id)));
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists posts_after on public.posts;
create trigger posts_after after insert or update of price on public.posts for each row execute function public.posts_after();

create or replace function public.photos_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.post_photos p where p.post_id = new.post_id) >= 6 then
    raise exception 'too_many_photos';
  end if;
  return new;
end $$;
drop trigger if exists photos_before on public.post_photos;
create trigger photos_before before insert on public.post_photos for each row execute function public.photos_before();

-- Messages: limits on very fast messaging; update the chat and alert the other person.
create or replace function public.messages_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.messages m where m.sender_id = new.sender_id and m.created_at > now() - interval '1 minute') >= 20 then
    raise exception 'too_fast' using hint = 'Too many messages in one minute';
  end if;
  -- Offensive words: refused in the first message of a chat; later ones are kept but hidden behind "Show message".
  if public.has_offensive(new.body) then
    if not exists (select 1 from public.messages m where m.chat_id = new.chat_id and m.sender_id = new.sender_id) then
      raise exception 'offensive' using hint = 'Offensive words are not allowed.';
    end if;
    new.flagged := true;
  end if;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists messages_before on public.messages;
create trigger messages_before before insert on public.messages for each row execute function public.messages_before();

create or replace function public.messages_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record; other uuid; sender text; short text;
begin
  select * into c from public.chats where id = new.chat_id;
  update public.chats set last_at = new.created_at, buyer_hidden_at = null, seller_hidden_at = null,
    buyer_read_at = case when new.sender_id = c.buyer_id then new.created_at else buyer_read_at end,
    seller_read_at = case when new.sender_id = c.seller_id then new.created_at else seller_read_at end
  where id = new.chat_id;
  other := case when new.sender_id = c.buyer_id then c.seller_id else c.buyer_id end;
  if other is null or exists (select 1 from public.blocks b where (b.blocker_id = other and b.blocked_id = new.sender_id) or (b.blocker_id = new.sender_id and b.blocked_id = other)) then return null; end if;
  if new.offer_id is not null then return null; end if; -- offers write their own alert
  select first_name into sender from public.profiles where id = new.sender_id;
  short := case when new.body = '' then 'Photo' when char_length(new.body) > 60 then left(new.body, 57) || '…' else new.body end;
  perform public.notify_user(other, coalesce(sender, '') || ': ' || short, coalesce(sender, '') || ': ' || case when new.body = '' then 'صورة' else short end,
    jsonb_build_object('screen', 'chat', 'params', jsonb_build_object('chatId', new.chat_id)));
  return null;
end $$;
drop trigger if exists messages_after on public.messages;
create trigger messages_after after insert on public.messages for each row execute function public.messages_after();

-- Limits on reports, saved searches and the store list.
create or replace function public.limit_rows() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if tg_table_name = 'reports' then
    select count(*) into n from public.reports r where r.reporter_id = new.reporter_id and r.created_at > now() - interval '1 hour';
    if n >= 10 then raise exception 'too_fast'; end if;
  elsif tg_table_name = 'saved_searches' then
    select count(*) into n from public.saved_searches s where s.user_id = new.user_id;
    if n >= 20 then raise exception 'too_many'; end if;
  elsif tg_table_name = 'store_interest' then
    select count(*) into n from public.store_interest s where s.user_id = new.user_id and s.created_at > now() - interval '1 day';
    if n >= 5 then raise exception 'too_fast'; end if;
  end if;
  return new;
end $$;
drop trigger if exists reports_limit on public.reports;
create trigger reports_limit before insert on public.reports for each row execute function public.limit_rows();
drop trigger if exists saved_searches_limit on public.saved_searches;
create trigger saved_searches_limit before insert on public.saved_searches for each row execute function public.limit_rows();
drop trigger if exists store_interest_limit on public.store_interest;
create trigger store_interest_limit before insert on public.store_interest for each row execute function public.limit_rows();

create or replace function public.reports_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  for a in select user_id from public.admins loop
    perform public.notify_user(a.user_id, 'New report to check.', 'بلاغ جديد للمراجعة.', jsonb_build_object('screen', 'adminReports'));
  end loop;
  return null;
end $$;
drop trigger if exists reports_after on public.reports;
create trigger reports_after after insert on public.reports for each row execute function public.reports_after();

-- =====================================================================================
-- Rules (Row Level Security): the server decides what each person can see and change.
-- =====================================================================================
alter table public.areas enable row level security;
alter table public.categories enable row level security;
alter table public.settings enable row level security;
alter table public.admins enable row level security;
alter table public.profiles enable row level security;
alter table public.private_profiles enable row level security;
alter table public.blocks enable row level security;
alter table public.posts enable row level security;
alter table public.post_photos enable row level security;
alter table public.saved_items enable row level security;
alter table public.saved_searches enable row level security;
alter table public.chats enable row level security;
alter table public.offers enable row level security;
alter table public.messages enable row level security;
alter table public.holds enable row level security;
alter table public.sales enable row level security;
alter table public.sale_prices enable row level security;
alter table public.ratings enable row level security;
alter table public.reports enable row level security;
alter table public.notifications enable row level security;
alter table public.store_interest enable row level security;
alter table public.admin_actions enable row level security;

drop policy if exists areas_read on public.areas;
create policy areas_read on public.areas for select to authenticated using (true);

drop policy if exists categories_read on public.categories;
create policy categories_read on public.categories for select to authenticated using (true);
drop policy if exists categories_admin_add on public.categories;
create policy categories_admin_add on public.categories for insert to authenticated with check (public.is_admin());
drop policy if exists categories_admin_edit on public.categories;
create policy categories_admin_edit on public.categories for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists settings_read on public.settings;
create policy settings_read on public.settings for select to authenticated using (true);
drop policy if exists settings_admin_edit on public.settings;
create policy settings_admin_edit on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- admins: no access from the app at all (the app asks is_admin()).

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin() or not public.blocked_with(id));
drop policy if exists profiles_edit_own on public.profiles;
create policy profiles_edit_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists private_read on public.private_profiles;
create policy private_read on public.private_profiles for select to authenticated using (user_id = auth.uid() or public.is_admin());
alter table public.private_phones enable row level security;
drop policy if exists phones_own on public.private_phones;
create policy phones_own on public.private_phones for select to authenticated using (user_id = auth.uid() or public.is_admin());
revoke all on public.private_phones from anon, authenticated;
grant select on public.private_phones to authenticated; -- changes only through set_my_phone

drop policy if exists private_edit_own on public.private_profiles;
create policy private_edit_own on public.private_profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists blocks_own_read on public.blocks;
create policy blocks_own_read on public.blocks for select to authenticated using (blocker_id = auth.uid());
-- Blocking and unblocking go through block_user / unblock_user (no direct writes).
drop policy if exists blocks_own_add on public.blocks;
drop policy if exists blocks_own_remove on public.blocks;

-- Posts: everyone logged in sees active posts; sellers see all of theirs; buyers and savers still see
-- the posts they chatted about or saved (to see "sold"); Admin sees all.
drop policy if exists posts_read on public.posts;
create policy posts_read on public.posts for select to authenticated using (
  seller_id = auth.uid()
  or public.is_admin()
  or (not public.blocked_with(seller_id) and not public.is_suspended(seller_id) and (
    (status in ('active', 'hold') and not hidden)
    or (status <> 'removed' and hidden_by is distinct from 'admin' and (
      exists (select 1 from public.saved_items s where s.post_id = posts.id and s.user_id = auth.uid())
      or exists (select 1 from public.chats c where c.post_id = posts.id and c.buyer_id = auth.uid())))
  ))
);
drop policy if exists posts_add_own on public.posts;
create policy posts_add_own on public.posts for insert to authenticated with check (seller_id = auth.uid() and status = 'active' and public.can_act());
drop policy if exists posts_edit_own on public.posts;
create policy posts_edit_own on public.posts for update to authenticated using (seller_id = auth.uid()) with check (seller_id = auth.uid() and public.can_act());

drop policy if exists photos_read on public.post_photos;
create policy photos_read on public.post_photos for select to authenticated using (exists (select 1 from public.posts p where p.id = post_photos.post_id));
drop policy if exists photos_add_own on public.post_photos;
create policy photos_add_own on public.post_photos for insert to authenticated with check (
  owner_id = auth.uid() and public.can_act()
  and exists (select 1 from public.posts p where p.id = post_photos.post_id and p.seller_id = auth.uid())
  and split_part(path, '/', 1) = auth.uid()::text
  and (thumb_path is null or split_part(thumb_path, '/', 1) = auth.uid()::text)
);
drop policy if exists photos_remove_own on public.post_photos;
create policy photos_remove_own on public.post_photos for delete to authenticated using (owner_id = auth.uid());

drop policy if exists saved_own_read on public.saved_items;
create policy saved_own_read on public.saved_items for select to authenticated using (user_id = auth.uid());
drop policy if exists saved_own_add on public.saved_items;
create policy saved_own_add on public.saved_items for insert to authenticated with check (user_id = auth.uid() and exists (select 1 from public.posts p where p.id = saved_items.post_id));
drop policy if exists saved_own_remove on public.saved_items;
create policy saved_own_remove on public.saved_items for delete to authenticated using (user_id = auth.uid());

drop policy if exists searches_own_read on public.saved_searches;
create policy searches_own_read on public.saved_searches for select to authenticated using (user_id = auth.uid());
drop policy if exists searches_own_add on public.saved_searches;
create policy searches_own_add on public.saved_searches for insert to authenticated with check (user_id = auth.uid());
drop policy if exists searches_own_remove on public.saved_searches;
create policy searches_own_remove on public.saved_searches for delete to authenticated using (user_id = auth.uid());

-- Chats, offers and messages: only the two people. (Admin reads a reported chat through admin_read_chat, which is recorded.)
drop policy if exists chats_members on public.chats;
create policy chats_members on public.chats for select to authenticated using (
  (buyer_id = auth.uid() and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = chats.seller_id))
  or (seller_id = auth.uid() and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = chats.buyer_id))
);

drop policy if exists offers_members on public.offers;
create policy offers_members on public.offers for select to authenticated using (public.is_chat_member(chat_id) and exists (select 1 from public.chats c where c.id = offers.chat_id));

drop policy if exists messages_members on public.messages;
create policy messages_members on public.messages for select to authenticated using (public.is_chat_member(chat_id) and exists (select 1 from public.chats c where c.id = messages.chat_id));
drop policy if exists messages_send on public.messages;
create policy messages_send on public.messages for insert to authenticated with check (
  sender_id = auth.uid() and offer_id is null and public.is_chat_member(chat_id) and public.can_message(chat_id)
  and (char_length(btrim(body)) > 0 or cardinality(photos) > 0)
  and not exists (select 1 from unnest(photos) p where split_part(p, '/', 1) <> auth.uid()::text or split_part(p, '/', 2) <> chat_id::text)
);

drop policy if exists holds_people on public.holds;
create policy holds_people on public.holds for select to authenticated using (buyer_id = auth.uid() or seller_id = auth.uid() or public.is_admin());

drop policy if exists sales_people on public.sales;
create policy sales_people on public.sales for select to authenticated using (seller_id = auth.uid() or buyer_id = auth.uid() or public.is_admin());
drop policy if exists sale_prices_seller on public.sale_prices;
create policy sale_prices_seller on public.sale_prices for select to authenticated using (seller_id = auth.uid() or public.is_admin());

drop policy if exists ratings_read on public.ratings;
create policy ratings_read on public.ratings for select to authenticated using (public.is_admin() or (not public.blocked_with(to_id) and (from_id is null or not public.blocked_with(from_id))));

drop policy if exists reports_read on public.reports;
create policy reports_read on public.reports for select to authenticated using (reporter_id = auth.uid() or public.is_admin());
drop policy if exists reports_add on public.reports;
create policy reports_add on public.reports for insert to authenticated with check (
  reporter_id = auth.uid() and status = 'open' and (chat_id is null or public.is_chat_member(chat_id))
);

drop policy if exists notes_own_read on public.notifications;
create policy notes_own_read on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists notes_own_mark on public.notifications;
create policy notes_own_mark on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists interest_read on public.store_interest;
create policy interest_read on public.store_interest for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists interest_add on public.store_interest;
create policy interest_add on public.store_interest for insert to authenticated with check (user_id = auth.uid());

alter table public.report_reviews enable row level security;
drop policy if exists report_reviews_admin on public.report_reviews;
create policy report_reviews_admin on public.report_reviews for select to authenticated using (public.is_admin());
revoke all on public.report_reviews from anon, authenticated;
grant select on public.report_reviews to authenticated;

drop policy if exists admin_actions_read on public.admin_actions;
create policy admin_actions_read on public.admin_actions for select to authenticated using (public.is_admin());

-- =====================================================================================
-- Exactly what the app may do with each table (automatic API access is off).
-- Logged-out visitors (anon) get nothing. Columns not listed can't be changed from the app.
-- =====================================================================================
revoke all on public.areas, public.categories, public.settings, public.admins, public.profiles, public.private_profiles,
  public.blocks, public.posts, public.post_photos, public.saved_items, public.saved_searches, public.chats, public.offers,
  public.messages, public.holds, public.sales, public.sale_prices, public.ratings, public.reports, public.notifications,
  public.store_interest, public.admin_actions from anon, authenticated;

grant select on public.areas to authenticated;
grant select on public.categories to authenticated;
grant insert (id, name_en, name_ar, emoji, hidden, sort), update (name_en, name_ar, emoji, hidden, sort) on public.categories to authenticated;
grant select on public.settings to authenticated;
grant update (value) on public.settings to authenticated;
grant select on public.profiles to authenticated;
grant update (first_name, area, lang) on public.profiles to authenticated;
grant select on public.private_profiles to authenticated;
grant select on public.blocks to authenticated; -- blocking and unblocking go through block_user / unblock_user
grant select on public.posts to authenticated;
grant insert (id, title, description, price, condition, issue, category, area, leaving_soon) on public.posts to authenticated;
grant update (title, description, price, condition, issue, category, area, leaving_soon) on public.posts to authenticated;
grant select, delete on public.post_photos to authenticated;
grant insert (id, post_id, path, thumb_path, sort) on public.post_photos to authenticated;
grant select, delete on public.saved_items to authenticated;
grant insert (post_id) on public.saved_items to authenticated;
grant select, delete on public.saved_searches to authenticated;
grant insert (id, q, q_groups, cat, min_price, max_price, cond, area) on public.saved_searches to authenticated;
grant select on public.chats to authenticated;
grant select on public.offers to authenticated;
grant select on public.messages to authenticated;
grant insert (id, chat_id, body, photos) on public.messages to authenticated;
grant select on public.holds to authenticated;
grant select on public.sales to authenticated;
grant select on public.sale_prices to authenticated;
grant select on public.ratings to authenticated;
grant select on public.reports to authenticated;
grant insert (kind, target_id, chat_id, reason, note) on public.reports to authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select on public.store_interest to authenticated;
grant insert (kind, store_name, store_type, area) on public.store_interest to authenticated;
grant select on public.admin_actions to authenticated;

-- =====================================================================================
-- Server actions (each one is a single step: it all happens, or nothing does)
-- =====================================================================================

-- Publish a post with all its photos at once (never half of the photos). Runs with the person's own rights.
create or replace function public.publish_post(p_id uuid, p_title text, p_description text, p_price numeric, p_condition text,
  p_issue text, p_category text, p_area text, p_leaving_soon boolean, p_photos jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare ph jsonb; i int := 0;
begin
  if p_photos is null or jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) > 6 then raise exception 'bad_photos'; end if;
  insert into public.posts (id, title, description, price, condition, issue, category, area, leaving_soon)
  values (p_id, btrim(p_title), coalesce(p_description, ''), p_price, p_condition, nullif(btrim(coalesce(p_issue, '')), ''),
    coalesce(p_category, 'other'), p_area, coalesce(p_leaving_soon, false));
  for ph in select * from jsonb_array_elements(p_photos) loop
    insert into public.post_photos (post_id, path, thumb_path, sort) values (p_id, ph ->> 'path', ph ->> 'thumb', i);
    i := i + 1;
  end loop;
  return p_id;
end $$;

-- Replace a post's photo list after editing (in one step). Runs with the person's own rights.
create or replace function public.set_post_photos(p_post uuid, p_photos jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare ph jsonb; i int := 0;
begin
  if p_photos is null or jsonb_typeof(p_photos) <> 'array' or jsonb_array_length(p_photos) > 6 then raise exception 'bad_photos'; end if;
  if not exists (select 1 from public.posts p where p.id = p_post and p.seller_id = auth.uid()) then raise exception 'not_yours'; end if;
  delete from public.post_photos where post_id = p_post;
  for ph in select * from jsonb_array_elements(p_photos) loop
    insert into public.post_photos (post_id, path, thumb_path, sort) values (p_post, ph ->> 'path', ph ->> 'thumb', i);
    i := i + 1;
  end loop;
end $$;

-- Search on the server: both languages (the app sends each word with its meaning in the other language),
-- the same spelling rules, small spelling mistakes, every filter, 20 at a time. Runs with the person's own rights.
create or replace function public.search_posts(p_groups jsonb default '[]', p_cat text default null, p_min numeric default null,
  p_max numeric default null, p_cond text default null, p_area text default null, p_days int default null,
  p_leaving boolean default false, p_photos boolean default false, p_sort text default 'new', p_limit int default 20, p_offset int default 0)
returns setof public.posts language sql stable security invoker set search_path = '' as $$
  select p.* from public.posts p
  where p.status in ('active', 'hold') and not p.hidden
    and not exists (select 1 from public.blocks b where b.blocker_id = auth.uid() and b.blocked_id = p.seller_id)
    and not public.blocked_with(p.seller_id)
    and (p_cat is null or p.category = p_cat)
    and (p_min is null or p.price >= p_min) and (p_max is null or p.price <= p_max)
    and (p_cond is null or p.condition = p_cond) and (p_area is null or p.area = p_area)
    and (p_days is null or p.created_at >= now() - make_interval(days => p_days))
    and (not coalesce(p_leaving, false) or p.leaving_soon)
    and (not coalesce(p_photos, false) or exists (select 1 from public.post_photos f where f.post_id = p.id))
    and public.groups_match(p_groups, p.search_text)
  order by case when p_sort = 'low' then p.price end asc nulls last,
           case when p_sort = 'high' then p.price end desc nulls last,
           p.created_at desc, p.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)
$$;

-- Internal: who holds this post (the newest hold that has not ended). Not callable from the app.
create or replace function public.hold_buyer_of(p_post uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select h.buyer_id from public.holds h where h.post_id = p_post and h.ended_at is null order by h.started_at desc limit 1
$$;

-- Internal: end the current hold of a post.
create or replace function public.end_hold(p_post uuid, p_reason text) returns void
language sql security definer set search_path = '' as $$
  update public.holds set ended_at = now(), end_reason = p_reason where post_id = p_post and ended_at is null;
$$;

-- Hold an item for 2 hours. If two people try at the same moment, only one gets it.
-- An expired hold counts as free straight away.
create or replace function public.place_hold(p_post uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare p record; me uuid := auth.uid(); mins int := public.setting_int('hold_minutes', 120); u record; buyer text; hb uuid; cid uuid;
begin
  if me is null then return 'login'; end if;
  if not public.can_act() then return 'suspended'; end if;
  select * into p from public.posts where id = p_post for update;
  if not found or p.hidden or public.is_suspended(p.seller_id) then return 'not_found'; end if;
  if p.seller_id = me then return 'own'; end if;
  if public.blocked_with(p.seller_id) then return 'blocked'; end if;
  hb := public.hold_buyer_of(p_post);
  if p.status = 'hold' and hb = me and p.hold_until > now() then return 'ok'; end if;
  if not (p.status = 'active' or (p.status = 'hold' and p.hold_until <= now())) then return 'taken'; end if;
  if (select count(*) from public.holds h where h.buyer_id = me and h.ended_at is null and h.until > now()) >= 3 then return 'too_many'; end if;
  perform public.end_hold(p_post, 'expired');
  update public.posts set status = 'hold', hold_started = now(), hold_until = now() + make_interval(mins => mins) where id = p_post;
  insert into public.holds (post_id, buyer_id, seller_id, until) values (p_post, me, p.seller_id, now() + make_interval(mins => mins));
  -- The chat moves to the top of both lists (and comes back if it was deleted from a list); the alert opens it.
  insert into public.chats (post_id, buyer_id, seller_id) values (p_post, me, p.seller_id)
  on conflict (post_id, buyer_id) do update set buyer_hidden_at = null, seller_hidden_at = null, last_at = now() returning id into cid;
  select first_name into buyer from public.profiles where id = me;
  perform public.notify_user(p.seller_id,
    format('%s put your %s on hold and will pay when you meet.', coalesce(buyer, ''), p.title),
    format('حجز %s %s وسيدفع عند اللقاء.', coalesce(buyer, ''), p.title),
    jsonb_build_object('screen', 'chat', 'params', jsonb_build_object('chatId', cid)));
  for u in select si.user_id from public.saved_items si where si.post_id = p_post and si.user_id is distinct from me and si.user_id is distinct from p.seller_id
      and not exists (select 1 from public.blocks b where (b.blocker_id = si.user_id and b.blocked_id = p.seller_id) or (b.blocker_id = p.seller_id and b.blocked_id = si.user_id)) loop
    perform public.notify_user(u.user_id, format('%s is now on hold.', p.title), format('%s محجوز الآن.', p.title),
      jsonb_build_object('screen', 'item', 'params', jsonb_build_object('itemId', p_post)));
  end loop;
  return 'ok';
end $$;

create or replace function public.cancel_hold(p_post uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare p record; me uuid := auth.uid(); other uuid; hb uuid;
begin
  select * into p from public.posts where id = p_post for update;
  hb := public.hold_buyer_of(p_post);
  if not found or p.status <> 'hold' or me is null or (me is distinct from p.seller_id and me is distinct from hb) then return 'not_allowed'; end if;
  other := case when me = p.seller_id then hb else p.seller_id end;
  perform public.end_hold(p_post, 'cancelled');
  update public.posts set status = 'active', hold_until = null, hold_started = null where id = p_post;
  perform public.notify_user(other, format('The hold on %s was cancelled.', p.title), format('أُلغي حجز %s.', p.title),
    jsonb_build_object('screen', 'item', 'params', jsonb_build_object('itemId', p_post)));
  return 'ok';
end $$;

-- Open (or find) the chat about a post.
create or replace function public.open_chat(p_post uuid, p_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p record; me uuid := auth.uid(); cid uuid;
begin
  if me is null or not public.can_act() then raise exception 'not_allowed'; end if;
  select * into p from public.posts where id = p_post;
  if not found or p.seller_id = me then raise exception 'not_allowed'; end if;
  select id into cid from public.chats where post_id = p_post and buyer_id = me;
  if cid is not null then return cid; end if;
  if p.status not in ('active', 'hold') or p.hidden or public.is_suspended(p.seller_id) then raise exception 'not_available'; end if;
  if public.blocked_with(p.seller_id) then raise exception 'blocked'; end if;
  insert into public.chats (id, post_id, buyer_id, seller_id) values (coalesce(p_id, gen_random_uuid()), p_post, me, p.seller_id)
  on conflict (post_id, buyer_id) do nothing returning id into cid;
  if cid is null then select id into cid from public.chats where post_id = p_post and buyer_id = me; end if;
  return cid;
end $$;

create or replace function public.mark_chat_read(p_chat uuid) returns void
language sql security definer set search_path = '' as $$
  update public.chats set
    buyer_read_at = case when buyer_id = auth.uid() then now() else buyer_read_at end,
    seller_read_at = case when seller_id = auth.uid() then now() else seller_read_at end
  where id = p_chat and auth.uid() in (buyer_id, seller_id);
$$;

-- Make an offer in a chat.
create or replace function public.make_offer(p_chat uuid, p_offer uuid, p_message uuid, p_amount numeric) returns text
language plpgsql security definer set search_path = '' as $$
declare c record; p record; me uuid := auth.uid(); other uuid;
begin
  if me is null or not public.can_act() then return 'not_allowed'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then return 'bad_amount'; end if;
  select * into c from public.chats where id = p_chat;
  if not found or me is null or (me is distinct from c.buyer_id and me is distinct from c.seller_id) or c.buyer_id is null or c.seller_id is null then return 'not_allowed'; end if;
  other := case when me = c.buyer_id then c.seller_id else c.buyer_id end;
  if other is null or public.blocked_with(other) then return 'blocked'; end if;
  select * into p from public.posts where id = c.post_id;
  if not found or p.status not in ('active', 'hold') or p.hidden or public.is_suspended(p.seller_id) then return 'not_available'; end if;
  if (select count(*) from public.offers o where o.from_id = me and o.created_at > now() - interval '1 minute') >= 5 then return 'too_fast'; end if;
  insert into public.offers (id, chat_id, post_id, from_id, amount) values (p_offer, p_chat, c.post_id, me, round(p_amount, 2));
  insert into public.messages (id, chat_id, sender_id, body, offer_id) values (p_message, p_chat, me, '', p_offer);
  perform public.notify_user(other, format('Offer: SAR %s for %s', public.sar(round(p_amount, 2)), p.title), format('عرض: %s ريال على %s', public.sar(round(p_amount, 2)), p.title),
    jsonb_build_object('screen', 'chat', 'params', jsonb_build_object('chatId', p_chat)));
  return 'ok';
end $$;

-- Answer an offer: accept (holds the item for the buyer for 2 hours and saves the price), decline, or another price.
create or replace function public.answer_offer(p_offer uuid, p_answer text, p_new_offer uuid default null, p_new_message uuid default null, p_counter numeric default null)
returns text language plpgsql security definer set search_path = '' as $$
declare o record; c record; p record; me uuid := auth.uid(); mins int := 120;
begin
  if me is null or not public.can_act() then return 'not_allowed'; end if;
  if p_answer not in ('accepted', 'declined', 'countered') then return 'bad_answer'; end if;
  select * into o from public.offers where id = p_offer for update;
  if not found or o.status <> 'pending' or o.from_id is not distinct from me then return 'not_allowed'; end if;
  select * into c from public.chats where id = o.chat_id;
  if not found or (me is distinct from c.buyer_id and me is distinct from c.seller_id) or c.buyer_id is null or c.seller_id is null then return 'not_allowed'; end if;
  if o.from_id is null or public.blocked_with(o.from_id) then return 'blocked'; end if;
  select * into p from public.posts where id = c.post_id for update;
  if not found or p.status = 'removed' or p.hidden_by is not distinct from 'admin' then return 'not_available'; end if;
  if p_answer = 'accepted' then
    if not found or p.hidden or public.is_suspended(p.seller_id) or not (p.status = 'active' or (p.status = 'hold' and (p.hold_until <= now() or public.hold_buyer_of(p.id) = c.buyer_id))) then return 'not_available'; end if;
    update public.offers set status = 'accepted', answered_at = now() where id = p_offer;
    perform public.end_hold(p.id, 'expired');
    update public.posts set status = 'hold', hold_started = now(), hold_until = now() + make_interval(mins => mins) where id = p.id;
    insert into public.holds (post_id, buyer_id, seller_id, until, via_offer) values (p.id, c.buyer_id, c.seller_id, now() + make_interval(mins => mins), true);
    update public.chats set buyer_hidden_at = null, seller_hidden_at = null, last_at = now() where id = c.id;
    -- (The accepted offer itself shows "Accepted"; no second message is written.)
    perform public.notify_user(c.buyer_id, format('Offer accepted: SAR %s. It is held for you for 2 hours.', public.sar(o.amount)), format('قُبل العرض: %s ريال. محجوز لك لمدة ساعتين.', public.sar(o.amount)),
      jsonb_build_object('screen', 'chat', 'params', jsonb_build_object('chatId', c.id)));
  elsif p_answer = 'countered' then
    if p_counter is null or p_counter <= 0 or p_counter > 1000000 or p_new_offer is null or p_new_message is null then return 'bad_amount'; end if;
    update public.offers set status = 'countered', answered_at = now() where id = p_offer;
    insert into public.offers (id, chat_id, post_id, from_id, amount) values (p_new_offer, c.id, c.post_id, me, round(p_counter, 2));
    insert into public.messages (id, chat_id, sender_id, body, offer_id) values (p_new_message, c.id, me, '', p_new_offer);
    perform public.notify_user(o.from_id, format('Another price: SAR %s', public.sar(round(p_counter, 2))), format('سعر آخر: %s ريال', public.sar(round(p_counter, 2))),
      jsonb_build_object('screen', 'chat', 'params', jsonb_build_object('chatId', c.id)));
  else
    update public.offers set status = 'declined', answered_at = now() where id = p_offer;
    perform public.notify_user(o.from_id, 'Your offer was declined.', 'رُفض عرضك.', jsonb_build_object('screen', 'chat', 'params', jsonb_build_object('chatId', c.id)));
  end if;
  return 'ok';
end $$;

-- Remove a post (didn't sell).
create or replace function public.remove_post(p_post uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  select * into p from public.posts where id = p_post for update;
  if not found or p.seller_id is distinct from auth.uid() then return 'not_allowed'; end if;
  if p.status = 'sold' then return 'sold'; end if;
  if p.status = 'hold' and p.hold_until > now() then
    perform public.notify_user(public.hold_buyer_of(p_post), format('%s was removed by the seller.', p.title), format('حذف البائع %s.', p.title));
  end if;
  perform public.end_hold(p_post, 'removed');
  update public.posts set status = 'removed', removed_at = now(), hold_until = null, hold_started = null where id = p_post;
  update public.offers set status = 'cancelled', answered_at = now() where post_id = p_post and status = 'pending';
  -- Touch its chats so both people's apps hear about it at once (live update) and show the chat as closed.
  update public.chats set last_at = last_at where post_id = p_post;
  return 'ok';
end $$;

-- Put a removed post back, or copy a sold one as a new post.
create or replace function public.repost(p_post uuid, p_new uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p record; nid uuid;
begin
  if not public.can_act() then raise exception 'not_allowed'; end if;
  select * into p from public.posts where id = p_post for update;
  if not found or p.seller_id is distinct from auth.uid() then raise exception 'not_allowed'; end if;
  if p.status = 'removed' then
    update public.posts set status = 'active', removed_at = null, hidden = (hidden_by is not distinct from 'admin'),
      hidden_by = case when hidden_by = 'admin' then 'admin' end, asked_at = null, confirmed_at = null, created_at = now() where id = p_post;
    update public.chats set buyer_hidden_at = null, seller_hidden_at = null where post_id = p_post;
    return p_post;
  elsif p.status = 'sold' then
    insert into public.posts (id, seller_id, title, description, price, condition, issue, category, area, leaving_soon, hidden, hidden_by)
    values (p_new, p.seller_id, p.title, p.description, p.price, p.condition, p.issue, p.category, p.area, p.leaving_soon,
      p.hidden_by is not distinct from 'admin', case when p.hidden_by = 'admin' then 'admin' end) returning id into nid;
    insert into public.post_photos (post_id, owner_id, path, thumb_path, sort) select nid, owner_id, path, thumb_path, sort from public.post_photos where post_id = p_post;
    if p.hidden_by is not distinct from 'admin' then
      -- A copy of a post Admin hid stays hidden and waits for review.
      insert into public.post_moderation (post_id, seller_id, reason, message, hidden_at, review_requested_at)
      select nid, p.seller_id, coalesce(m.reason, 'other'), coalesce(m.message, ''), now(), now() from (select 1) one left join public.post_moderation m on m.post_id = p_post;
    end if;
    return nid;
  end if;
  return p_post;
end $$;

-- Remove a post as sold, in one step: buyer, sold price, seller's total sold and the right to rate each other.
create or replace function public.mark_sold(p_post uuid, p_sale uuid, p_buyer uuid, p_price numeric) returns text
language plpgsql security definer set search_path = '' as $$
declare p record; me uuid := auth.uid(); u record;
begin
  if p_price is null or p_price < 0 or p_price > 1000000 then return 'bad_price'; end if;
  select * into p from public.posts where id = p_post for update;
  if not found or p.seller_id is distinct from me then return 'not_allowed'; end if;
  if p.status not in ('active', 'hold') then return 'not_available'; end if;
  if p_buyer is not null and (p_buyer = me or not (
       exists (select 1 from public.chats c where c.post_id = p_post and c.buyer_id = p_buyer)
       or exists (select 1 from public.holds h where h.post_id = p_post and h.buyer_id = p_buyer))) then
    return 'bad_buyer';
  end if;
  insert into public.sales (id, post_id, seller_id, buyer_id, buyer_kind, buyer_prompt) values (p_sale, p_post, me, p_buyer, case when p_buyer is null then 'other' else 'app' end, p_buyer is not null);
  insert into public.sale_prices (sale_id, seller_id, price) values (p_sale, me, round(p_price, 2));
  if p.status = 'hold' and p.hold_until > now() and public.hold_buyer_of(p_post) is distinct from p_buyer then
    perform public.notify_user(public.hold_buyer_of(p_post), format('%s was sold to someone else.', p.title), format('بيع %s لشخص آخر.', p.title));
  end if;
  perform public.end_hold(p_post, 'sold');
  update public.posts set status = 'sold', hold_until = null, hold_started = null where id = p_post;
  update public.profiles set sold_count = sold_count + 1 where id = me;
  if p_buyer is not null then
    perform public.notify_user(p_buyer, format('You bought %s. You can rate the seller in My purchases.', p.title), format('اشتريت %s. يمكنك تقييم البائع في مشترياتي.', p.title),
      jsonb_build_object('screen', 'purchases', 'params', jsonb_build_object('saleId', p_sale)));
  end if;
  for u in select si.user_id from public.saved_items si where si.post_id = p_post and si.user_id <> me and si.user_id is distinct from p_buyer
      and not exists (select 1 from public.blocks b where (b.blocker_id = si.user_id and b.blocked_id = me) or (b.blocker_id = me and b.blocked_id = si.user_id)) loop
    perform public.notify_user(u.user_id, format('%s was sold.', p.title), format('بيع %s.', p.title), jsonb_build_object('screen', 'item', 'params', jsonb_build_object('itemId', p_post)));
  end loop;
  return 'ok';
end $$;

-- The seller corrects the sold price (no buyer approval).
create or replace function public.correct_sale_price(p_sale uuid, p_price numeric) returns text
language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  if p_price is null or p_price < 0 or p_price > 1000000 then return 'bad_price'; end if;
  select * into s from public.sale_prices where sale_id = p_sale for update;
  if not found or s.seller_id is distinct from auth.uid() then return 'not_allowed'; end if;
  update public.sale_prices set history = history || jsonb_build_array(jsonb_build_object('at', now(), 'from', s.price, 'to', round(p_price, 2))),
    price = round(p_price, 2), updated_at = now() where sale_id = p_sale;
  return 'ok';
end $$;

-- Seller and buyer rate each other once per sale (only when the buyer used the app).
create or replace function public.rate_sale(p_sale uuid, p_stars int, p_body text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare s record; me uuid := auth.uid(); other uuid; rid uuid;
begin
  if p_stars is null or p_stars < 1 or p_stars > 5 then return 'bad_stars'; end if;
  if public.has_contact(p_body) then return 'contact_info'; end if;
  if public.has_offensive(p_body) then return 'offensive'; end if;
  select * into s from public.sales where id = p_sale;
  if not found or s.buyer_id is null or me is null or (me is distinct from s.seller_id and me is distinct from s.buyer_id) then return 'not_allowed'; end if;
  other := case when me = s.seller_id then s.buyer_id else s.seller_id end;
  if public.blocked_with(other) then return 'blocked'; end if;
  insert into public.ratings (sale_id, from_id, to_id, stars, body) values (p_sale, me, other, p_stars, left(coalesce(p_body, ''), 300))
  on conflict (sale_id, from_id) do nothing returning id into rid;
  if rid is null then return 'already'; end if;
  update public.profiles set rating_sum = rating_sum + p_stars, rating_count = rating_count + 1 where id = other;
  return 'ok';
end $$;

-- "Is it still available?": yes (stays up) or remove.
create or replace function public.answer_still(p_post uuid, p_answer text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if p_answer = 'yes' then
    update public.posts set confirmed_at = now(), asked_at = null,
      hidden = case when hidden_by = 'admin' then hidden else false end,
      hidden_by = case when hidden_by = 'admin' then 'admin' end
    where id = p_post and seller_id = auth.uid();
    if not found then return 'not_allowed'; end if;
    return 'ok';
  elsif p_answer = 'remove' then
    return public.remove_post(p_post);
  end if;
  return 'bad_answer';
end $$;

-- Housekeeping, safe for anyone to call (the app calls it when it opens, and every few minutes): ends expired holds,
-- asks "Is it still available?" after 14 days and hides posts after 21 days with no answer. Runs at most once every 5 minutes.
create or replace function public.run_post_checks() returns void
language plpgsql security definer set search_path = '' as $$
declare p record; last bigint; hb uuid; ask int := public.setting_int('ask_days', 14); hide int := public.setting_int('hide_days', 21);
begin
  if auth.uid() is null then return; end if;
  select (value #>> '{}')::bigint into last from public.settings where key = 'last_checks' for update;
  if coalesce(last, 0) > extract(epoch from now())::bigint - 300 then return; end if;
  update public.settings set value = to_jsonb(extract(epoch from now())::bigint), updated_at = now() where key = 'last_checks';
  -- Each post on its own: one post that fails is skipped (and logged) and never stops the others.
  for p in select * from public.posts where status = 'hold' and hold_until <= now() for update skip locked loop
    begin
      hb := public.hold_buyer_of(p.id);
      perform public.end_hold(p.id, 'expired');
      update public.posts set status = 'active', hold_until = null, hold_started = null where id = p.id;
      perform public.notify_user(hb, format('Your hold on %s ended.', p.title), format('انتهى حجزك على %s.', p.title), jsonb_build_object('screen', 'item', 'params', jsonb_build_object('itemId', p.id)));
      perform public.notify_user(p.seller_id, format('The hold on %s ended. It is back on sale.', p.title), format('انتهى الحجز على %s. عاد للبيع.', p.title), jsonb_build_object('screen', 'myPost', 'params', jsonb_build_object('itemId', p.id)));
    exception when others then
      raise warning 'run_post_checks: hold of post % skipped (%)', p.id, sqlerrm;
    end;
  end loop;
  for p in select * from public.posts where status = 'active' and not hidden and asked_at is null
      and coalesce(confirmed_at, created_at) <= now() - make_interval(days => ask) for update skip locked loop
    begin
      update public.posts set asked_at = now() where id = p.id;
      perform public.notify_user(p.seller_id, format('Is %s still available? Tap to answer: Yes, Sold or Remove.', p.title),
        format('هل %s ما زال متوفرًا؟ اضغط للرد: نعم أو بيع أو إزالة.', p.title), jsonb_build_object('screen', 'myPost', 'params', jsonb_build_object('itemId', p.id)));
    exception when others then
      raise warning 'run_post_checks: question for post % skipped (%)', p.id, sqlerrm;
    end;
  end loop;
  for p in select id from public.posts where status = 'active' and not hidden and asked_at is not null
      and asked_at <= now() - make_interval(days => hide - ask) for update skip locked loop
    begin
      update public.posts set hidden = true, hidden_by = 'stale' where id = p.id;
    exception when others then
      raise warning 'run_post_checks: hiding post % skipped (%)', p.id, sqlerrm;
    end;
  end loop;
end $$;

-- Delete my account: the account, posts, photo list, saved data, ratings given and private data.
-- In old chats the other person sees "Deleted user". (The app deletes the photo files first.)
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_allowed'; end if;
  if public.is_suspended(me) then perform public.remember_suspended(me); end if; -- deleting still works
  update public.profiles pr set rating_sum = pr.rating_sum - x.s, rating_count = pr.rating_count - x.n
  from (select to_id, sum(stars)::int as s, count(*)::int as n from public.ratings where from_id = me group by to_id) x where pr.id = x.to_id;
  delete from public.ratings where from_id = me;
  delete from public.posts where seller_id = me;
  delete from auth.users where id = me;
end $$;

-- ---------------------------------------------------------------- suspended accounts cannot sign up again
-- A secret that exists only in the database (nobody can read it from the app).
create table if not exists public.app_secrets (key text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
insert into public.app_secrets (key, value)
values ('identity_pepper', encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')), 'hex'))
on conflict (key) do nothing;
-- One-way codes of the phone and email of suspended accounts (never the number or email itself). No user can read it.
create table if not exists public.blocked_identities (
  code text primary key,
  kind text not null check (kind in ('phone', 'email')),
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.blocked_identities enable row level security;
revoke all on public.blocked_identities from anon, authenticated;

create or replace function public.identity_code(p_kind text, p_value text) returns text
language sql stable security definer set search_path = '' as $$
  select case when p_value is null or btrim(p_value) = '' then null
    else encode(sha256(convert_to((select value from public.app_secrets where key = 'identity_pepper') || '|' || p_kind || '|' || lower(btrim(p_value)), 'UTF8')), 'hex') end
$$;
create or replace function public.identity_blocked(p_kind text, p_value text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_value is not null and exists (select 1 from public.blocked_identities b where b.code = public.identity_code(p_kind, p_value))
$$;
-- Keep the codes of this account's phone and email (when suspended, and again before a suspended account is deleted).
create or replace function public.remember_suspended(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.blocked_identities (code, kind, user_id)
  select public.identity_code('phone', phone), 'phone', p_user from public.private_phones where user_id = p_user
  on conflict (code) do update set user_id = excluded.user_id;
  insert into public.blocked_identities (code, kind, user_id)
  select public.identity_code('email', email), 'email', p_user from auth.users where id = p_user and coalesce(email, '') <> ''
  on conflict (code) do update set user_id = excluded.user_id;
end $$;

-- ---------------------------------------------------------------- Admin (each action is recorded)
create or replace function public.admin_log(p_action text, p_target uuid, p_detail text) returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_actions (admin_id, action, target_id, detail) values (auth.uid(), p_action, p_target, left(p_detail, 500));
$$;

create or replace function public.admin_hide_post(p_post uuid, p_hide boolean, p_reason text default 'other', p_message text default '', p_note text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare p record; b record;
begin
  if not public.is_admin() then return 'not_allowed'; end if;
  if p_hide and coalesce(p_reason, '') not in ('not_allowed', 'misleading', 'spam', 'wrong_category', 'contact_info', 'other') then return 'bad_reason'; end if;
  if p_hide then
    -- Chats about it are paused for both people; any hold ends and open offers are cancelled. Buyers get a short alert, no reason.
    for b in select distinct x.uid from (
        select public.hold_buyer_of(p_post) as uid from public.posts where id = p_post and status = 'hold' and hold_until > now()
        union select c.buyer_id from public.offers o join public.chats c on c.id = o.chat_id where o.post_id = p_post and o.status = 'pending'
      ) x where x.uid is not null loop
      perform public.notify_user(b.uid, 'An item you were talking about is not available for now.', 'غرض كنت تتحدث عنه غير متاح حاليًا.');
    end loop;
    perform public.end_hold(p_post, 'cancelled');
    update public.posts set status = 'active', hold_until = null, hold_started = null where id = p_post and status = 'hold';
    update public.offers set status = 'cancelled', answered_at = now() where post_id = p_post and status = 'pending';
  end if;
  update public.posts set hidden = p_hide, hidden_by = case when p_hide then 'admin' end where id = p_post returning * into p;
  if not found then return 'not_found'; end if;
  -- Touch its chats so both people's apps pause (or reopen) the chat at once (live update).
  update public.chats set last_at = last_at where post_id = p_post;
  if p_hide then
    insert into public.post_moderation (post_id, seller_id, reason, message, hidden_at, review_requested_at, decided_at)
    values (p_post, p.seller_id, p_reason, left(coalesce(p_message, ''), 500), now(), null, null)
    on conflict (post_id) do update set reason = excluded.reason, message = excluded.message, hidden_at = now(), review_requested_at = null, decided_at = null;
    perform public.notify_user(p.seller_id, format('Your post %s was hidden. Tap to read why.', p.title), format('تم إخفاء إعلانك %s. اضغط لمعرفة السبب.', p.title),
      jsonb_build_object('screen', 'myPost', 'params', jsonb_build_object('itemId', p_post)));
  else
    update public.post_moderation set decided_at = now(), review_requested_at = null where post_id = p_post;
    perform public.notify_user(p.seller_id, format('Your post %s is visible again.', p.title), format('إعلانك %s ظاهر مرة أخرى.', p.title),
      jsonb_build_object('screen', 'myPost', 'params', jsonb_build_object('itemId', p_post)));
  end if;
  if btrim(coalesce(p_note, '')) <> '' then
    insert into public.post_admin_notes (post_id, admin_id, note) values (p_post, auth.uid(), left(p_note, 1000));
  end if;
  perform public.admin_log(case when p_hide then 'hide_post' else 'show_post' end, p_post, p.title);
  return 'ok';
end $$;

create or replace function public.admin_warn(p_user uuid, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() or char_length(btrim(coalesce(p_note, ''))) < 2 then return 'not_allowed'; end if;
  update public.private_profiles set warnings = jsonb_build_array(jsonb_build_object('at', now(), 'note', left(p_note, 500), 'by', auth.uid())) || warnings where user_id = p_user;
  perform public.notify_user(p_user, 'A warning from Village Marketplace: ' || left(p_note, 200), 'تنبيه من سوق القرية: ' || left(p_note, 200));
  perform public.admin_log('warn_user', p_user, p_note);
  return 'ok';
end $$;

-- Suspend (with a note) or unsuspend (note null).
create or replace function public.admin_suspend(p_user uuid, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() or p_user = auth.uid() then return 'not_allowed'; end if;
  update public.private_profiles set suspended_at = case when p_note is null then null else now() end, suspend_note = left(p_note, 500) where user_id = p_user;
  -- Suspended: keep one-way codes of the phone and email (so a deleted account cannot sign up again). Unsuspended: remove them.
  if p_note is null then delete from public.blocked_identities where user_id = p_user; else perform public.remember_suspended(p_user); end if;
  perform public.admin_log(case when p_note is null then 'unsuspend_user' else 'suspend_user' end, p_user, coalesce(p_note, ''));
  return 'ok';
end $$;

create or replace function public.admin_close_report(p_report uuid, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then return 'not_allowed'; end if;
  update public.reports set status = 'closed' where id = p_report;
  insert into public.report_reviews (report_id, admin_id, note) values (p_report, auth.uid(), left(p_note, 1000))
  on conflict (report_id) do update set admin_id = excluded.admin_id, note = excluded.note, reviewed_at = now();
  perform public.admin_log('close_report', p_report, p_note);
  return 'ok';
end $$;

-- Admin reads a chat only if it was reported; every time is recorded.
create or replace function public.admin_read_chat(p_chat uuid)
returns table (id uuid, sender_id uuid, body text, photos text[], offer_amount numeric, offer_status text, created_at timestamptz, post_id uuid, buyer_id uuid, seller_id uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() or not public.chat_reported(p_chat) then raise exception 'not_allowed'; end if;
  perform public.admin_log('read_chat', p_chat, 'reported chat opened');
  return query select m.id, m.sender_id, m.body, m.photos, o.amount, o.status, m.created_at, c.post_id, c.buyer_id, c.seller_id
    from public.chats c left join public.messages m on m.chat_id = c.id left join public.offers o on o.id = m.offer_id
    where c.id = p_chat order by m.created_at;
end $$;

-- Dashboard numbers for today / week / month / all (p_days null = all).
create or replace function public.admin_stats(p_days int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare since timestamptz := case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => p_days) end; r jsonb;
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  select jsonb_build_object(
    'new_users', (select count(*) from public.profiles where created_at >= since),
    'users', (select count(*) from public.profiles),
    'active_posts', (select count(*) from public.posts where status in ('active', 'hold') and not hidden),
    'new_posts', (select count(*) from public.posts where created_at >= since),
    'sold', (select count(*) from public.sales where created_at >= since),
    'sold_total', (select coalesce(sum(sp.price), 0) from public.sale_prices sp join public.sales s on s.id = sp.sale_id where s.created_at >= since),
    'chats', (select count(*) from public.chats where created_at >= since),
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'open_tickets', (select count(*) from public.tickets where status = 'open'),
    'review_posts', (select count(*) from public.post_moderation m join public.posts p on p.id = m.post_id where p.hidden and m.review_requested_at is not null),
    'store_interest', (select count(*) from public.store_interest),
    'top_categories', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select category, count(*) as n from public.posts where created_at >= since group by category order by n desc limit 5) x)
  ) into r;
  return r;
end $$;

-- =====================================================================================
-- Blocking (works both ways; the blocked person is never told)
-- =====================================================================================
create or replace function public.block_user(p_other uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); p record;
begin
  if me is null or p_other is null or p_other = me then return 'not_allowed'; end if;
  if not exists (select 1 from public.profiles where id = p_other) then return 'not_found'; end if;
  insert into public.blocks (blocker_id, blocked_id) values (me, p_other) on conflict do nothing;
  -- A hold between them ends at once and the item is available again.
  for p in select po.id from public.posts po
      where po.status = 'hold' and po.seller_id in (me, p_other)
        and public.hold_buyer_of(po.id) = case when po.seller_id = me then p_other else me end
      for update loop
    perform public.end_hold(p.id, 'cancelled');
    update public.posts set status = 'active', hold_until = null, hold_started = null where id = p.id;
  end loop;
  -- Open offers between them are cancelled.
  update public.offers o set status = 'cancelled', answered_at = now()
  from public.chats c
  where c.id = o.chat_id and o.status = 'pending'
    and ((c.buyer_id = me and c.seller_id = p_other) or (c.buyer_id = p_other and c.seller_id = me));
  return 'ok';
end $$;

-- Unblocking: they can see and message each other again. Old offers and holds do not come back.
create or replace function public.unblock_user(p_other uuid) returns text
language sql security definer set search_path = '' as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_other;
  select 'ok'::text;
$$;

-- My own block list (with first names), for Me > Settings > Blocked users. Nobody can see who blocked them.
create or replace function public.my_blocked_users() returns table (id uuid, first_name text, blocked_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.blocked_id, coalesce(p.first_name, ''), b.created_at from public.blocks b left join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid() order by b.created_at desc;
$$;



-- Admin: how many different people blocked each user (a warning shows at 3 or more; never automatic).
create or replace function public.admin_block_counts() returns table (user_id uuid, blocked_by int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return query select b.blocked_id, count(distinct b.blocker_id)::int from public.blocks b group by b.blocked_id;
end $$;

-- =====================================================================================
-- Hidden posts: the reason and Admin's message for the seller; Admin's private note in its own table
-- =====================================================================================
create table if not exists public.post_moderation (
  post_id uuid primary key references public.posts(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('not_allowed', 'misleading', 'spam', 'wrong_category', 'contact_info', 'other')),
  message text not null default '' check (char_length(message) <= 500),
  hidden_at timestamptz not null default now(),
  review_requested_at timestamptz,
  decided_at timestamptz
);
-- Only Admin ever reads these (never sent to the seller's phone).
create table if not exists public.post_admin_notes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  admin_id uuid references auth.users(id) on delete set null,
  note text not null check (char_length(note) between 1 and 1000),
  created_at timestamptz not null default now()
);
alter table public.post_moderation enable row level security;
alter table public.post_admin_notes enable row level security;
drop policy if exists moderation_seller on public.post_moderation;
create policy moderation_seller on public.post_moderation for select to authenticated using (seller_id = auth.uid() or public.is_admin());
drop policy if exists admin_notes_admin on public.post_admin_notes;
create policy admin_notes_admin on public.post_admin_notes for select to authenticated using (public.is_admin());
revoke all on public.post_moderation, public.post_admin_notes from anon, authenticated;
grant select on public.post_moderation, public.post_admin_notes to authenticated;

-- After editing, the seller asks for a review. The post stays hidden until Admin shows it again.
create or replace function public.request_review(p_post uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare a record;
begin
  update public.post_moderation m set review_requested_at = now()
  from public.posts p where m.post_id = p_post and p.id = p_post and p.seller_id = auth.uid() and p.hidden and p.hidden_by = 'admin';
  if not found then return 'not_allowed'; end if;
  for a in select user_id from public.admins loop
    perform public.notify_user(a.user_id, 'A hidden post was edited and waits for review.', 'إعلان مخفي تم تعديله وينتظر المراجعة.', jsonb_build_object('screen', 'adminPosts'));
  end loop;
  return 'ok';
end $$;

create or replace function public.admin_keep_hidden(p_post uuid, p_message text) returns text
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  if not public.is_admin() then return 'not_allowed'; end if;
  select * into p from public.posts where id = p_post;
  if not found then return 'not_found'; end if;
  update public.post_moderation set review_requested_at = null, decided_at = now(),
    message = case when btrim(coalesce(p_message, '')) = '' then message else left(p_message, 500) end where post_id = p_post;
  perform public.notify_user(p.seller_id, format('Your post %s stays hidden. Tap to read why.', p.title), format('يبقى إعلانك %s مخفيًا. اضغط لمعرفة السبب.', p.title),
    jsonb_build_object('screen', 'myPost', 'params', jsonb_build_object('itemId', p_post)));
  perform public.admin_log('keep_hidden', p_post, p.title);
  return 'ok';
end $$;

-- =====================================================================================
-- Contact us: tickets (only that person and Admin can see a ticket and its photos)
-- =====================================================================================
create sequence if not exists public.ticket_number_seq start 1001;
create table if not exists public.tickets (
  id uuid primary key, -- made on the phone, so the same ticket is never sent twice
  number bigint not null unique default nextval('public.ticket_number_seq'),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (subject in ('account', 'post', 'user', 'app_error', 'suggestion', 'other')),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  user_name text check (char_length(user_name) <= 40),
  user_email text,
  user_phone text,
  app_version text check (char_length(app_version) <= 40),
  device_model text check (char_length(device_model) <= 80),
  os_version text check (char_length(os_version) <= 40),
  lang text check (lang in ('ar', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tickets_user on public.tickets (user_id, created_at desc);
create table if not exists public.ticket_messages (
  id uuid primary key,
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  from_admin boolean not null default false,
  body text not null default '' check (char_length(body) <= 4000),
  photos text[] not null default '{}' check (cardinality(photos) <= 3),
  created_at timestamptz not null default now()
);
create index if not exists ticket_messages_ticket on public.ticket_messages (ticket_id, created_at);
create table if not exists public.ticket_notes (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  admin_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table public.tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.ticket_notes enable row level security;
drop policy if exists tickets_own on public.tickets;
create policy tickets_own on public.tickets for select to authenticated using (user_id = auth.uid() or public.is_admin());
drop policy if exists ticket_messages_own on public.ticket_messages;
create policy ticket_messages_own on public.ticket_messages for select to authenticated using (exists (select 1 from public.tickets t where t.id = ticket_messages.ticket_id));
drop policy if exists ticket_notes_admin on public.ticket_notes;
create policy ticket_notes_admin on public.ticket_notes for select to authenticated using (public.is_admin());
revoke all on public.tickets, public.ticket_messages, public.ticket_notes from anon, authenticated;
grant select on public.tickets, public.ticket_messages, public.ticket_notes to authenticated;
revoke all on sequence public.ticket_number_seq from anon, authenticated;

-- The email copy of each new ticket is prepared but OFF (it needs an email service; see the README).
insert into public.settings (key, value) values ('ticket_email', '{"enabled": false, "to": "villagemarket.help@gmail.com"}') on conflict (key) do nothing;

-- Photos must be in my own folder of this ticket: "<my id>/<ticket id>/<file>", at most 3 per message.
create or replace function public.ticket_photos_ok(p_ticket uuid, p_photos text[]) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(cardinality(p_photos), 0) <= 3 and not exists (select 1 from unnest(coalesce(p_photos, '{}')) x
    where public.path_uuid(x, 1) is distinct from auth.uid() or public.path_uuid(x, 2) is distinct from p_ticket);
$$;

-- Open a ticket (also for suspended accounts). Adds name, account email, app version, phone model, system version and language.
create or replace function public.open_ticket(p_id uuid, p_subject text, p_body text, p_photos text[], p_app_version text, p_device text, p_os text, p_lang text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n bigint; a record;
begin
  if me is null then raise exception 'not_allowed'; end if;
  select number into n from public.tickets where id = p_id and user_id = me;
  if n is not null then return n; end if; -- the same ticket sent again after a bad connection
  if char_length(btrim(coalesce(p_body, ''))) < 1 then raise exception 'empty'; end if;
  if not public.ticket_photos_ok(p_id, p_photos) then raise exception 'too_many_photos'; end if;
  if (select count(*) from public.tickets t where t.user_id = me and t.created_at > now() - interval '1 day') >= 5 then raise exception 'too_many'; end if;
  insert into public.tickets (id, user_id, subject, user_name, user_email, user_phone, app_version, device_model, os_version, lang)
  values (p_id, me, p_subject, (select left(first_name, 40) from public.profiles where id = me), (select email from auth.users where id = me),
    (select phone from public.private_phones where user_id = me),
    left(p_app_version, 40), left(p_device, 80), left(p_os, 40), case when p_lang = 'en' then 'en' else 'ar' end)
  returning number into n;
  insert into public.ticket_messages (id, ticket_id, author_id, body, photos) values (gen_random_uuid(), p_id, me, left(p_body, 4000), coalesce(p_photos, '{}'));
  for a in select user_id from public.admins loop
    perform public.notify_user(a.user_id, format('New ticket #%s', n), format('تذكرة جديدة #%s', n), jsonb_build_object('screen', 'adminTicket', 'params', jsonb_build_object('ticketId', p_id)));
  end loop;
  return n;
end $$;

-- The person replies (a closed ticket opens again).
create or replace function public.reply_ticket(p_ticket uuid, p_msg uuid, p_body text, p_photos text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare t record; a record;
begin
  select * into t from public.tickets where id = p_ticket for update;
  if not found or t.user_id is distinct from auth.uid() then return 'not_allowed'; end if;
  if exists (select 1 from public.ticket_messages where id = p_msg) then return 'ok'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 1 and coalesce(cardinality(p_photos), 0) = 0 then return 'empty'; end if;
  if not public.ticket_photos_ok(p_ticket, p_photos) then return 'too_many_photos'; end if;
  if (select count(*) from public.ticket_messages m where m.author_id = auth.uid() and m.created_at > now() - interval '1 minute') >= 10 then return 'too_fast'; end if;
  insert into public.ticket_messages (id, ticket_id, author_id, body, photos) values (p_msg, p_ticket, auth.uid(), left(coalesce(p_body, ''), 4000), coalesce(p_photos, '{}'));
  update public.tickets set status = 'open', updated_at = now() where id = p_ticket;
  for a in select user_id from public.admins loop
    perform public.notify_user(a.user_id, format('New reply on ticket #%s', t.number), format('رد جديد على التذكرة #%s', t.number), jsonb_build_object('screen', 'adminTicket', 'params', jsonb_build_object('ticketId', p_ticket)));
  end loop;
  return 'ok';
end $$;

-- Admin answers (the person gets an alert), writes a private note, or closes.
create or replace function public.admin_reply_ticket(p_ticket uuid, p_msg uuid, p_body text, p_photos text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if not public.is_admin() then return 'not_allowed'; end if;
  select * into t from public.tickets where id = p_ticket for update;
  if not found then return 'not_found'; end if;
  if exists (select 1 from public.ticket_messages where id = p_msg) then return 'ok'; end if;
  if not public.ticket_photos_ok(p_ticket, p_photos) then return 'too_many_photos'; end if;
  insert into public.ticket_messages (id, ticket_id, author_id, from_admin, body, photos) values (p_msg, p_ticket, auth.uid(), true, left(coalesce(p_body, ''), 4000), coalesce(p_photos, '{}'));
  update public.tickets set status = 'answered', updated_at = now() where id = p_ticket;
  perform public.notify_user(t.user_id, format('We answered your ticket #%s', t.number), format('تم الرد على تذكرتك #%s', t.number),
    jsonb_build_object('screen', 'ticket', 'params', jsonb_build_object('ticketId', p_ticket)));
  perform public.admin_log('reply_ticket', p_ticket, format('#%s', t.number));
  return 'ok';
end $$;
create or replace function public.admin_ticket_note(p_ticket uuid, p_body text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then return 'not_allowed'; end if;
  insert into public.ticket_notes (ticket_id, admin_id, body) values (p_ticket, auth.uid(), left(p_body, 2000));
  return 'ok';
end $$;
create or replace function public.admin_close_ticket(p_ticket uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  if not public.is_admin() then return 'not_allowed'; end if;
  update public.tickets set status = 'closed', updated_at = now() where id = p_ticket returning * into t;
  if not found then return 'not_found'; end if;
  perform public.notify_user(t.user_id, format('Ticket #%s was closed. Reply to open it again.', t.number), format('أُغلقت التذكرة #%s. رد عليها لفتحها مرة أخرى.', t.number),
    jsonb_build_object('screen', 'ticket', 'params', jsonb_build_object('ticketId', p_ticket)));
  perform public.admin_log('close_ticket', p_ticket, format('#%s', t.number));
  return 'ok';
end $$;

-- =====================================================================================
-- My phone number: add one (accounts without a phone must add one), or change it. Changing needs a password login in
-- the last 10 minutes (the app asks for the password first). Always valid and never used by another account.
-- =====================================================================================
create or replace function public.set_my_phone(p_phone text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); ph text := public.normalize_phone(p_phone); cur text; authed bigint;
begin
  if me is null then return 'not_allowed'; end if;
  if ph is null then return 'invalid'; end if;
  select phone into cur from public.private_phones where user_id = me;
  if cur = ph then return 'ok'; end if;
  if exists (select 1 from public.private_phones where phone = ph and user_id <> me) or public.identity_blocked('phone', ph) then return 'used'; end if;
  if cur is not null then
    select max((x ->> 'timestamp')::bigint) into authed from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) x where x ->> 'method' = 'password';
    if authed is null or authed < extract(epoch from now())::bigint - 600 then return 'reauth'; end if;
  end if;
  insert into public.private_phones (user_id, phone) values (me, ph)
  on conflict (user_id) do update set phone = excluded.phone, verified = false, verified_at = null, updated_at = now();
  return 'ok';
exception when unique_violation then
  return 'used';
end $$;

-- =====================================================================================
-- Terms: the accepted version and date are saved; when the terms change the app asks again.
-- =====================================================================================
create or replace function public.accept_terms(p_version text) returns text
language sql security definer set search_path = '' as $$
  update public.private_profiles set terms_version = left(p_version, 20), terms_accepted_at = now() where user_id = auth.uid();
  select 'ok'::text;
$$;

-- =====================================================================================
-- Share page (prepared, NOT published): only what the web page may show for one post.
-- Nobody can call it from outside until you run supabase/enable_share_page.sql.
-- =====================================================================================
create or replace function public.share_card(p_id uuid)
returns table (available boolean, title text, price numeric, area_en text, area_ar text, condition text, photo_path text)
language sql stable security definer set search_path = '' as $$
  select (p.status in ('active', 'hold') and not p.hidden), case when p.status in ('active', 'hold') and not p.hidden then p.title end,
    case when p.status in ('active', 'hold') and not p.hidden then p.price end, a.name_en, a.name_ar,
    case when p.status in ('active', 'hold') and not p.hidden then p.condition end,
    case when p.status in ('active', 'hold') and not p.hidden then (select ph.path from public.post_photos ph where ph.post_id = p.id order by ph.sort limit 1) end
  from public.posts p left join public.areas a on a.id = p.area where p.id = p_id;
$$;

-- Rights for these functions.
do $$
declare f text;
begin
  foreach f in array array['is_suspended(uuid)', 'sar(numeric)', 'profiles_before()', 'identity_code(text, text)', 'identity_blocked(text, text)', 'remember_suspended(uuid)', 'normalize_phone(text)', 'check_signup_phone(text)', 'check_new_user()', 'set_my_phone(text)', 'has_contact(text)', 'block_user(uuid)', 'unblock_user(uuid)', 'my_blocked_users()', 'can_message(uuid)', 'admin_block_counts()',
    'request_review(uuid)', 'admin_keep_hidden(uuid, text)', 'ticket_photos_ok(uuid, text[])', 'open_ticket(uuid, text, text, text[], text, text, text, text)',
    'reply_ticket(uuid, uuid, text, text[])', 'admin_reply_ticket(uuid, uuid, text, text[])', 'admin_ticket_note(uuid, text)', 'admin_close_ticket(uuid)',
    'accept_terms(text)', 'share_card(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  -- Sign-up asks whether a number is valid and free (answers only ok / invalid / used, never a number).
  execute 'grant execute on function public.check_signup_phone(text) to anon, authenticated';
  execute 'grant execute on function public.set_my_phone(text) to authenticated';
  -- Used inside the rules (answers only true/false about a seller).
  execute 'grant execute on function public.is_suspended(uuid) to authenticated';
  foreach f in array array['has_contact(text)', 'block_user(uuid)', 'unblock_user(uuid)', 'my_blocked_users()', 'can_message(uuid)', 'admin_block_counts()',
    'request_review(uuid)', 'admin_keep_hidden(uuid, text)', 'open_ticket(uuid, text, text, text[], text, text, text, text)',
    'reply_ticket(uuid, uuid, text, text[])', 'admin_reply_ticket(uuid, uuid, text, text[])', 'admin_ticket_note(uuid, text)', 'admin_close_ticket(uuid)',
    'accept_terms(text)'] loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- =====================================================================================
-- Chat states for the app: open, closed (the item was removed or is gone) or paused (Admin is reviewing the post).
-- It never says why a post was hidden or who blocked whom. can_send = the server's can_message.
-- =====================================================================================
create or replace function public.my_chat_states() returns table (chat_id uuid, state text, can_send boolean, hidden_for_me boolean)
language sql stable security definer set search_path = '' as $$
  select c.id,
    case when c.kind = 'direct' then case when c.buyer_id is null or c.seller_id is null then 'closed' else 'open' end
      when p.id is null or p.status = 'removed' then 'closed' when p.hidden_by = 'admin' then 'paused' else 'open' end,
    public.can_message(c.id),
    case when c.buyer_id = auth.uid() then c.buyer_hidden_at is not null else c.seller_hidden_at is not null end
  from public.chats c left join public.posts p on p.id = c.post_id
  where auth.uid() is not null and auth.uid() in (c.buyer_id, c.seller_id);
$$;

-- "Delete chat from my list" (only for me; the other person keeps it). A new message brings it back.
create or replace function public.hide_chat(p_chat uuid) returns text
language sql security definer set search_path = '' as $$
  update public.chats set
    buyer_hidden_at = case when buyer_id = auth.uid() then now() else buyer_hidden_at end,
    seller_hidden_at = case when seller_id = auth.uid() then now() else seller_hidden_at end
  where id = p_chat and auth.uid() in (buyer_id, seller_id);
  select 'ok'::text;
$$;

-- =====================================================================================
-- Push notifications (PREPARED, OFF: settings push_enabled = false). Each phone's token is private:
-- only its owner can see or remove it. Tokens are removed at log out and with the account.
-- =====================================================================================
create table if not exists public.push_tokens (
  token text primary key check (char_length(token) between 10 and 300),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android', 'web')),
  lang text not null default 'ar' check (lang in ('ar', 'en')),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user on public.push_tokens (user_id);
create table if not exists public.notification_prefs (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  messages boolean not null default true,
  offers boolean not null default true,
  saved_searches boolean not null default true,
  tickets boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.push_tokens enable row level security;
alter table public.notification_prefs enable row level security;
drop policy if exists push_tokens_own on public.push_tokens;
create policy push_tokens_own on public.push_tokens for select to authenticated using (user_id = auth.uid());
drop policy if exists push_tokens_own_delete on public.push_tokens;
create policy push_tokens_own_delete on public.push_tokens for delete to authenticated using (user_id = auth.uid());
drop policy if exists prefs_own on public.notification_prefs;
create policy prefs_own on public.notification_prefs for select to authenticated using (user_id = auth.uid());
drop policy if exists prefs_own_add on public.notification_prefs;
create policy prefs_own_add on public.notification_prefs for insert to authenticated with check (user_id = auth.uid());
drop policy if exists prefs_own_edit on public.notification_prefs;
create policy prefs_own_edit on public.notification_prefs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.push_tokens, public.notification_prefs from anon, authenticated;
grant select, delete on public.push_tokens to authenticated;
grant select on public.notification_prefs to authenticated;
grant insert (messages, offers, saved_searches, tickets), update (messages, offers, saved_searches, tickets, updated_at) on public.notification_prefs to authenticated;

-- Save this phone's token (a token moves to the account that registers it last).
create or replace function public.register_push_token(p_token text, p_platform text, p_lang text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_token is null or char_length(p_token) not between 10 and 300 or p_platform not in ('ios', 'android', 'web') then return 'not_allowed'; end if;
  insert into public.push_tokens (token, user_id, platform, lang) values (p_token, auth.uid(), p_platform, case when p_lang = 'en' then 'en' else 'ar' end)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, lang = excluded.lang, updated_at = now();
  return 'ok';
end $$;

-- Finish the profile (after Apple / Google / Facebook sign-in). Until it is finished, can_act() is false:
-- no posting, messages, offers or holds.
create or replace function public.complete_profile(p_first_name text, p_area text, p_phone text, p_terms text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); nm text := left(btrim(coalesce(p_first_name, '')), 40); r text;
begin
  if me is null then return 'not_allowed'; end if;
  if nm = '' then return 'name_missing'; end if;
  if public.has_contact(nm) then return 'name_contact'; end if;
  if coalesce(p_terms, '') = '' then return 'terms_missing'; end if;
  r := public.set_my_phone(p_phone);
  if r = 'reauth' and exists (select 1 from public.private_phones where user_id = me) then r := 'ok'; end if; -- keeps the saved phone
  if r <> 'ok' then return case when r = 'invalid' then 'phone_invalid' when r = 'used' then 'phone_used' else r end; end if;
  update public.profiles set first_name = nm, area = coalesce((select a.id from public.areas a where a.id = p_area), area) where id = me;
  update public.private_profiles set terms_version = left(p_terms, 20), terms_accepted_at = now() where user_id = me;
  return 'ok';
end $$;

-- What is still missing from my profile (only about me).
create or replace function public.my_profile_missing() returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when not exists (select 1 from public.profiles pr where pr.id = auth.uid() and btrim(pr.first_name) <> '') then 'first_name' end,
    case when not exists (select 1 from public.private_phones ph where ph.user_id = auth.uid()) then 'phone' end,
    case when not exists (select 1 from public.private_profiles pp where pp.user_id = auth.uid() and pp.terms_version is not null) then 'terms' end,
    case when not exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(btrim(u.email), '') <> '') then 'email' end
  ], null);
$$;

-- Rights for these functions.
do $$
declare f text;
begin
  foreach f in array array['my_chat_states()', 'hide_chat(uuid)', 'register_push_token(text, text, text)', 'complete_profile(text, text, text, text)', 'my_profile_missing()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- =====================================================================================
-- Direct messages from a profile: chats of their own type ('direct'), one for each two people, not about a post.
-- (A chat whose post was deleted keeps type 'post' with an empty post_id: it stays closed and never becomes direct.)
-- =====================================================================================
create unique index if not exists chats_direct_pair on public.chats (least(buyer_id, seller_id), greatest(buyer_id, seller_id)) where kind = 'direct';
create index if not exists chats_direct_starter on public.chats (buyer_id, created_at) where kind = 'direct';

-- Open (or find) the direct chat with another person. Up to direct_chats_per_day new ones a day (settings).
-- Nobody can message a blocked or suspended person, or someone who blocked them; the answer never says which.
create or replace function public.open_direct_chat(p_other uuid, p_id uuid default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); cid uuid; lim int := public.setting_int('direct_chats_per_day', 10);
begin
  if me is null or not public.can_act() then raise exception 'not_allowed'; end if;
  if p_other is null or p_other = me or not exists (select 1 from public.profiles where id = p_other) then raise exception 'not_available'; end if;
  if public.blocked_with(p_other) or public.is_suspended(p_other) then raise exception 'not_available'; end if;
  select id into cid from public.chats where kind = 'direct' and ((buyer_id = me and seller_id = p_other) or (buyer_id = p_other and seller_id = me));
  if cid is not null then
    -- Back into my list if I had deleted it from my list.
    update public.chats set buyer_hidden_at = case when buyer_id = me then null else buyer_hidden_at end,
      seller_hidden_at = case when seller_id = me then null else seller_hidden_at end where id = cid;
    return cid;
  end if;
  if (select count(*) from public.chats where kind = 'direct' and buyer_id = me and created_at > now() - interval '1 day') >= lim then raise exception 'too_many'; end if;
  insert into public.chats (id, kind, post_id, buyer_id, seller_id) values (coalesce(p_id, gen_random_uuid()), 'direct', null, me, p_other)
  on conflict do nothing returning id into cid;
  if cid is null then
    select id into cid from public.chats where kind = 'direct' and ((buyer_id = me and seller_id = p_other) or (buyer_id = p_other and seller_id = me));
  end if;
  return cid;
end $$;

-- =====================================================================================
-- After "Sold" to an app user: a window on the buyer's phone (price the seller entered, rate the seller,
-- "Wrong price?" once, "I didn't buy this"). The buyer's price is kept apart and never changes the seller's
-- price or total by itself. Only the seller, that buyer and Admin can see a sale's price.
-- =====================================================================================

create table if not exists public.sale_claims (
  sale_id uuid primary key references public.sales(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  seller_id uuid not null references auth.users(id) on delete cascade,
  claimed_price numeric(10, 2) not null check (claimed_price >= 0 and claimed_price <= 1000000),
  answer text check (answer in ('updated', 'kept')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
alter table public.sale_claims enable row level security;
drop policy if exists sale_claims_people on public.sale_claims;
create policy sale_claims_people on public.sale_claims for select to authenticated using (buyer_id = auth.uid() or seller_id = auth.uid() or public.is_admin());
revoke all on public.sale_claims from anon, authenticated;
grant select on public.sale_claims to authenticated;

-- My purchases, with the price the seller entered (only for me), and whether the window should open.
create or replace function public.my_purchases()
returns table (sale_id uuid, post_id uuid, title text, photo text, price numeric, seller_id uuid, seller_name text, created_at timestamptz, prompt boolean, claimed_price numeric, claim_answer text, i_rated boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.post_id, coalesce(p.title, ''), (select coalesce(ph.thumb_path, ph.path) from public.post_photos ph where ph.post_id = s.post_id order by ph.sort limit 1),
    sp.price, s.seller_id, coalesce(pr.first_name, ''), s.created_at,
    s.buyer_prompt and s.buyer_seen_at is null and not public.blocked_with(s.seller_id),
    cl.claimed_price, cl.answer,
    exists (select 1 from public.ratings r where r.sale_id = s.id and r.from_id = auth.uid())
  from public.sales s
  left join public.posts p on p.id = s.post_id
  left join public.sale_prices sp on sp.sale_id = s.id
  left join public.profiles pr on pr.id = s.seller_id
  left join public.sale_claims cl on cl.sale_id = s.id
  where auth.uid() is not null and s.buyer_id = auth.uid()
  order by s.created_at desc
  limit 200;
$$;

-- The window was shown (each sale's window opens only once).
create or replace function public.purchase_seen(p_sale uuid) returns text
language sql security definer set search_path = '' as $$
  update public.sales set buyer_seen_at = coalesce(buyer_seen_at, now()) where id = p_sale and buyer_id = auth.uid();
  select 'ok'::text;
$$;

-- "Wrong price?": the buyer's price is saved apart (once per sale); the seller decides.
create or replace function public.claim_sale_price(p_sale uuid, p_price numeric) returns text
language plpgsql security definer set search_path = '' as $$
declare s record; me uuid := auth.uid(); nm text; ok uuid;
begin
  if p_price is null or p_price < 0 or p_price > 1000000 then return 'bad_price'; end if;
  select * into s from public.sales where id = p_sale;
  if not found or me is null or s.buyer_id is distinct from me then return 'not_allowed'; end if;
  if public.blocked_with(s.seller_id) then return 'blocked'; end if;
  insert into public.sale_claims (sale_id, buyer_id, seller_id, claimed_price) values (p_sale, me, s.seller_id, round(p_price, 2))
  on conflict (sale_id) do nothing returning sale_id into ok;
  if ok is null then return 'already'; end if;
  select first_name into nm from public.profiles where id = me;
  perform public.notify_user(s.seller_id,
    format('%s says the price was SAR %s. Update it?', coalesce(nm, ''), public.sar(round(p_price, 2))),
    format('يقول %s إن السعر كان %s ريال. هل تريد تحديثه؟', coalesce(nm, ''), public.sar(round(p_price, 2))),
    jsonb_build_object('screen', 'saleClaim', 'params', jsonb_build_object('saleId', p_sale)));
  return 'ok';
end $$;

-- The seller answers: "Update" (the price and total change) or "Keep mine".
create or replace function public.answer_sale_claim(p_sale uuid, p_update boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare cl record; sp record;
begin
  select * into cl from public.sale_claims where sale_id = p_sale for update;
  if not found or cl.seller_id is distinct from auth.uid() then return 'not_allowed'; end if;
  if cl.answer is not null then return 'already'; end if;
  if p_update then
    select * into sp from public.sale_prices where sale_id = p_sale for update;
    update public.sale_prices set history = history || jsonb_build_array(jsonb_build_object('at', now(), 'from', sp.price, 'to', cl.claimed_price, 'by', 'buyer')),
      price = cl.claimed_price, updated_at = now() where sale_id = p_sale;
  end if;
  update public.sale_claims set answer = case when p_update then 'updated' else 'kept' end, answered_at = now() where sale_id = p_sale;
  return 'ok';
end $$;

-- "I didn't buy this": the buyer is taken off this sale (it stays for the seller, as "Someone else"),
-- the ratings of this sale are removed and both people's rating totals are corrected. The seller and Admin are told.
create or replace function public.deny_purchase(p_sale uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare s record; me uuid := auth.uid(); r record; nm text; t text;
begin
  select * into s from public.sales where id = p_sale for update;
  if not found or me is null or s.buyer_id is distinct from me then return 'not_allowed'; end if;
  for r in select to_id, stars from public.ratings where sale_id = p_sale loop
    update public.profiles set rating_sum = greatest(0, rating_sum - r.stars), rating_count = greatest(0, rating_count - 1) where id = r.to_id;
  end loop;
  delete from public.ratings where sale_id = p_sale;
  delete from public.sale_claims where sale_id = p_sale;
  update public.sales set buyer_id = null, buyer_kind = 'other', denied_buyer_id = me, buyer_denied_at = now(), buyer_prompt = false where id = p_sale;
  select first_name into nm from public.profiles where id = me;
  select title into t from public.posts where id = s.post_id;
  perform public.notify_user(s.seller_id,
    format('%s says they did not buy %s. Your sale stays, as "Someone else".', coalesce(nm, ''), coalesce(t, '')),
    format('يقول %s إنه لم يشترِ %s. يبقى بيعك باسم "شخص آخر".', coalesce(nm, ''), coalesce(t, '')),
    jsonb_build_object('screen', 'myPosts'));
  for r in select a.user_id from public.admins a loop
    perform public.notify_user(r.user_id, 'A buyer says they did not buy an item.', 'مشترٍ يقول إنه لم يشترِ غرضًا.',
      jsonb_build_object('screen', 'adminUser', 'params', jsonb_build_object('userId', s.seller_id)));
  end loop;
  return 'ok';
end $$;

-- Rights for these functions.
do $$
declare f text;
begin
  foreach f in array array['open_direct_chat(uuid, uuid)', 'my_purchases()', 'purchase_seen(uuid)', 'claim_sale_price(uuid, numeric)', 'answer_sale_claim(uuid, boolean)', 'deny_purchase(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- =====================================================================================
-- APP STORE VERSION (26 December 2026)
-- =====================================================================================

-- ---------------------------------------------------------------- phone number is optional (one time only)
-- The first time this file runs after this update, phone_required becomes false. If you change it later and run
-- the file again, your choice stays (the marker below remembers that it was done).
insert into public.settings (key, value) values ('phone_optional_done', 'false') on conflict (key) do nothing;
do $$ begin
  if (select value #>> '{}' from public.settings where key = 'phone_optional_done') = 'false' then
    update public.settings set value = 'false'::jsonb where key = 'phone_required';
    update public.settings set value = 'true'::jsonb where key = 'phone_optional_done';
  end if;
end $$;

-- What the app needs to know before login (no table access for visitors).
create or replace function public.public_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'phone_required', coalesce((select (value #>> '{}')::boolean from public.settings where key = 'phone_required'), false),
    'hold_minutes', coalesce((select (value #>> '{}')::int from public.settings where key = 'hold_minutes'), 120));
$$;

-- Remove my phone number (allowed while the phone is optional).
create or replace function public.remove_my_phone() returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return 'not_allowed'; end if;
  if coalesce((select (value #>> '{}')::boolean from public.settings where key = 'phone_required'), false) then return 'required'; end if;
  delete from public.private_phones where user_id = auth.uid();
  return 'ok';
end $$;

-- Finish the profile: first name and terms always; phone only if one is given (or while the phone is required).
create or replace function public.complete_profile(p_first_name text, p_area text, p_phone text, p_terms text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); nm text := left(btrim(coalesce(p_first_name, '')), 40); r text;
  req boolean := coalesce((select (value #>> '{}')::boolean from public.settings where key = 'phone_required'), false);
begin
  if me is null then return 'not_allowed'; end if;
  if nm = '' then return 'name_missing'; end if;
  -- The name is checked only when it really changes.
  if nm is distinct from (select btrim(coalesce(first_name, '')) from public.profiles where id = me) then
    if public.has_contact(nm) then return 'name_contact'; end if;
    if public.has_offensive(nm) then return 'name_offensive'; end if;
  end if;
  if coalesce(p_terms, '') = '' then return 'terms_missing'; end if;
  if coalesce(btrim(p_phone), '') <> '' then
    r := public.set_my_phone(p_phone);
    if r = 'reauth' and exists (select 1 from public.private_phones where user_id = me) then r := 'ok'; end if;
    if r <> 'ok' then return case when r = 'invalid' then 'phone_invalid' when r = 'used' then 'phone_used' else r end; end if;
  elsif req and not exists (select 1 from public.private_phones where user_id = me) then
    return 'phone_missing';
  end if;
  update public.profiles set first_name = nm, area = coalesce((select a.id from public.areas a where a.id = p_area), area) where id = me;
  update public.private_profiles set terms_version = left(p_terms, 20), terms_accepted_at = now() where user_id = me;
  return 'ok';
end $$;

create or replace function public.my_profile_missing() returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when not exists (select 1 from public.profiles pr where pr.id = auth.uid() and btrim(pr.first_name) <> '') then 'first_name' end,
    case when coalesce((select (s.value #>> '{}')::boolean from public.settings s where s.key = 'phone_required'), false)
      and not exists (select 1 from public.private_phones ph where ph.user_id = auth.uid()) then 'phone' end,
    case when not exists (select 1 from public.private_profiles pp where pp.user_id = auth.uid() and pp.terms_version is not null) then 'terms' end,
    case when not exists (select 1 from auth.users u where u.id = auth.uid() and coalesce(btrim(u.email), '') <> '') then 'email' end
  ], null);
$$;

-- ---------------------------------------------------------------- offensive words (Arabic and English; Admin can edit)
create table if not exists public.blocked_words (
  word text primary key check (char_length(btrim(word)) between 2 and 60),
  added_at timestamptz not null default now()
);
alter table public.blocked_words enable row level security;
drop policy if exists blocked_words_read on public.blocked_words;
create policy blocked_words_read on public.blocked_words for select to authenticated using (true);
drop policy if exists blocked_words_admin_add on public.blocked_words;
create policy blocked_words_admin_add on public.blocked_words for insert to authenticated with check (public.is_admin());
drop policy if exists blocked_words_admin_remove on public.blocked_words;
create policy blocked_words_admin_remove on public.blocked_words for delete to authenticated using (public.is_admin());
revoke all on public.blocked_words from anon, authenticated;
grant select on public.blocked_words to authenticated;
grant insert (word), delete on public.blocked_words to authenticated;
-- A starting list of clearly offensive words only (normal words are not on it). Added once; your edits stay.
insert into public.blocked_words (word) values
  ('fuck'), ('fucking'), ('motherfucker'), ('shit'), ('bitch'), ('cunt'), ('dick'), ('pussy'), ('whore'), ('slut'), ('bastard'),
  ('nigger'), ('nigga'), ('faggot'), ('retard'), ('porn'), ('rape'), ('rapist'), ('kill you'), ('i will kill'),
  ('شرموط'), ('شرموطه'), ('عاهره'), ('قحبه'), ('منيوك'), ('منيك'), ('متناك'), ('نيك'), ('زب'), ('كس امك'), ('كسمك'), ('طيز'),
  ('خول'), ('لوطي'), ('سكس'), ('يلعن ابوك'), ('يلعن امك'), ('ابن الكلب'), ('ابن القحبه'), ('بقتلك'), ('اقتلك'), ('راح اقتلك')
on conflict (word) do nothing;

-- Normal form for the word check: the search spelling rules, look-alike digits (0 1 3 4 @ $) and letters repeated 3+ times.
create or replace function public.offense_norm(t text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  return ' ' || btrim(regexp_replace(regexp_replace(translate(lower(public.norm_text(coalesce(t, ''))), '0134@$', 'oieaas'), '(.)\1{2,}', '\1', 'g'), '\s+', ' ', 'g')) || ' ';
end $$;

-- Clearly offensive, sexual, hateful or threatening words? (whole words; Arabic with ال / و / ب / لل in front; English plural -s)
create or replace function public.has_offensive(t text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare n text; w record; x text;
begin
  if t is null or btrim(t) = '' then return false; end if;
  n := regexp_replace(public.offense_norm(t), '[^[:alnum:] ]', ' ', 'g');
  n := ' ' || btrim(regexp_replace(n, '\s+', ' ', 'g')) || ' ';
  for w in select word from public.blocked_words loop
    x := btrim(public.offense_norm(w.word));
    if x = '' then continue; end if;
    if position(' ' || x || ' ' in n) > 0 or position(' ' || x || 's ' in n) > 0
       or position(' ال' || x || ' ' in n) > 0 or position(' و' || x || ' ' in n) > 0 or position(' وال' || x || ' ' in n) > 0
       or position(' بال' || x || ' ' in n) > 0 or position(' لل' || x || ' ' in n) > 0 or position(' ب' || x || ' ' in n) > 0 then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- Later chat messages with such words are kept but hidden behind "Show message" (the first message is refused).
alter table public.messages add column if not exists flagged boolean not null default false;

-- ---------------------------------------------------------------- saved translations (server function "translate")
create table if not exists public.post_translations (
  post_id uuid not null references public.posts(id) on delete cascade,
  lang text not null check (lang in ('ar', 'en')),
  title text not null default '', description text not null default '', issue text not null default '',
  created_at timestamptz not null default now(),
  primary key (post_id, lang)
);
create table if not exists public.message_translations (
  message_id uuid not null references public.messages(id) on delete cascade,
  lang text not null check (lang in ('ar', 'en')),
  body text not null default '',
  created_at timestamptz not null default now(),
  primary key (message_id, lang)
);
create table if not exists public.translate_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null default current_date,
  chars int not null default 0,
  calls int not null default 0,
  primary key (user_id, day)
);
alter table public.post_translations enable row level security;
alter table public.message_translations enable row level security;
alter table public.translate_usage enable row level security;
-- The same visibility as the post / message itself.
drop policy if exists post_tr_read on public.post_translations;
create policy post_tr_read on public.post_translations for select to authenticated using (exists (select 1 from public.posts p where p.id = post_translations.post_id));
drop policy if exists msg_tr_read on public.message_translations;
create policy msg_tr_read on public.message_translations for select to authenticated using (exists (select 1 from public.messages m where m.id = message_translations.message_id and public.is_chat_member(m.chat_id)));
revoke all on public.post_translations, public.message_translations, public.translate_usage from anon, authenticated;
grant select on public.post_translations, public.message_translations to authenticated;
-- Editing a post: its saved translations are made again later.
create or replace function public.posts_translations_reset() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.title is distinct from old.title or new.description is distinct from old.description or new.issue is distinct from old.issue then
    delete from public.post_translations where post_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists posts_translations_reset on public.posts;
create trigger posts_translations_reset after update of title, description, issue on public.posts for each row execute function public.posts_translations_reset();

-- ---------------------------------------------------------------- browse without an account (safe fields only)
-- Visitors (not logged in) have no access to any table; these functions give only what a buyer may see of
-- visible posts: never hidden, removed or suspended users' posts, never a phone, email or sold price.
create or replace function public.public_post_rows(p_ids uuid[] default null, p_groups jsonb default '[]', p_cat text default null,
  p_min numeric default null, p_max numeric default null, p_cond text default null, p_area text default null,
  p_sort text default 'new', p_limit int default 20, p_offset int default 0)
returns table (id uuid, seller_id uuid, title text, description text, price numeric, prev_price numeric, condition text, issue text,
  category text, area text, leaving_soon boolean, leave_by timestamptz, status text, hold_until timestamptz, created_at timestamptz,
  seller_name text, seller_rating_sum int, seller_rating_count int, seller_sold_count int, seller_since timestamptz, photos jsonb, translations jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.seller_id, p.title, p.description, p.price, p.prev_price, p.condition, p.issue, p.category, p.area, p.leaving_soon, p.leave_by,
    case when p.status = 'hold' and p.hold_until <= now() then 'active' else p.status end, case when p.status = 'hold' then p.hold_until end, p.created_at,
    pr.first_name, pr.rating_sum, pr.rating_count, pr.sold_count, pr.created_at,
    coalesce((select jsonb_agg(jsonb_build_object('path', f.path, 'thumb', f.thumb_path) order by f.sort) from public.post_photos f where f.post_id = p.id), '[]'::jsonb),
    coalesce((select jsonb_object_agg(t.lang, jsonb_build_object('title', t.title, 'description', t.description, 'issue', t.issue)) from public.post_translations t where t.post_id = p.id), '{}'::jsonb)
  from public.posts p join public.profiles pr on pr.id = p.seller_id
  where not p.hidden and not public.is_suspended(p.seller_id)
    and (case when p_ids is not null then p.id = any(p_ids) and p.status in ('active', 'hold', 'sold') else p.status in ('active', 'hold') end)
    and (p_cat is null or p.category = p_cat)
    and (p_min is null or p.price >= p_min) and (p_max is null or p.price <= p_max)
    and (p_cond is null or p.condition = p_cond) and (p_area is null or p.area = p_area)
    and public.groups_match(coalesce(p_groups, '[]'::jsonb), p.search_text)
  order by case when p_sort = 'low' then p.price end asc nulls last, case when p_sort = 'high' then p.price end desc nulls last, p.created_at desc, p.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)
$$;
-- A seller's public profile for visitors: first name, member since, rating, items sold. Nothing else.
create or replace function public.public_profile(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', pr.id, 'first_name', pr.first_name, 'created_at', pr.created_at, 'rating_sum', pr.rating_sum, 'rating_count', pr.rating_count, 'sold_count', pr.sold_count)
  from public.profiles pr where pr.id = p_user and not public.is_suspended(pr.id);
$$;
-- Categories and areas for visitors.
create or replace function public.public_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name_en', c.name_en, 'name_ar', c.name_ar, 'emoji', c.emoji, 'hidden', c.hidden, 'sort', c.sort) order by c.sort) from public.categories c), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------- Sign in with Apple: the token needed to cancel it when the account is deleted
create table if not exists public.apple_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  updated_at timestamptz not null default now()
);
alter table public.apple_tokens enable row level security;
revoke all on public.apple_tokens from anon, authenticated;

-- ---------------------------------------------------------------- push notifications to iPhones (Apple APNs), sent by the server function "send-push"
alter table public.push_tokens add column if not exists kind text not null default 'expo';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'push_tokens_kind_check') then
    alter table public.push_tokens add constraint push_tokens_kind_check check (kind in ('expo', 'apns', 'fcm'));
  end if;
end $$;
-- Save this phone's token (APNs on iPhone). A token moves to the account that registers it last.
create or replace function public.register_device_token(p_token text, p_platform text, p_lang text, p_kind text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_token is null or char_length(p_token) not between 10 and 300 or p_platform not in ('ios', 'android', 'web') or p_kind not in ('expo', 'apns', 'fcm') then return 'not_allowed'; end if;
  insert into public.push_tokens (token, user_id, platform, lang, kind) values (p_token, auth.uid(), p_platform, case when p_lang = 'en' then 'en' else 'ar' end, p_kind)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, lang = excluded.lang, kind = excluded.kind, updated_at = now();
  return 'ok';
end $$;
-- Unread alerts = the red number on the app icon.
create or replace function public.my_unread_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.notifications where user_id = auth.uid() and read_at is null;
$$;

-- The address of the function and a random secret (kept here; only the database and the function know it).
insert into public.app_secrets (key, value) values ('push_url', 'https://hogpituryxkzjykkrkya.supabase.co/functions/v1/send-push') on conflict (key) do nothing;
insert into public.app_secrets (key, value) values ('push_secret', encode(sha256(convert_to(gen_random_uuid()::text || clock_timestamp()::text || gen_random_uuid()::text, 'UTF8')), 'hex')) on conflict (key) do nothing;
-- pg_net sends the call in the background after the alert is saved (if it is missing, nothing breaks).
do $$ begin
  create extension if not exists pg_net;
exception when others then raise notice 'pg_net is not available here; push calls are skipped';
end $$;

-- Each new alert goes to send-push (only while push_enabled is on). A failed call never stops the alert or the message.
create or replace function public.notifications_push() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u text; s text;
begin
  if not coalesce((select (value #>> '{}')::boolean from public.settings where key = 'push_enabled'), false) then return null; end if;
  select value into u from public.app_secrets where key = 'push_url';
  select value into s from public.app_secrets where key = 'push_secret';
  if u is null or s is null then return null; end if;
  begin
    execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
      using u, jsonb_build_object('record', jsonb_build_object('id', new.id, 'user_id', new.user_id, 'text_en', new.text_en, 'text_ar', new.text_ar, 'link', new.link)),
        jsonb_build_object('content-type', 'application/json', 'x-push-secret', s);
  exception when others then
    -- push is extra: the alert is already saved
    null;
  end;
  return null;
end $$;
drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications for each row execute function public.notifications_push();

-- ---------------------------------------------------------------- "I didn't buy this" after the seller already rated: Admin decides
alter table public.sales add column if not exists deny_requested_at timestamptz;
alter table public.sales add column if not exists deny_requested_by uuid references auth.users(id) on delete set null;

create or replace function public.remove_buyer_from_sale(p_sale uuid, p_buyer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select to_id, stars from public.ratings where sale_id = p_sale loop
    update public.profiles set rating_sum = greatest(0, rating_sum - r.stars), rating_count = greatest(0, rating_count - 1) where id = r.to_id;
  end loop;
  delete from public.ratings where sale_id = p_sale;
  delete from public.sale_claims where sale_id = p_sale;
  update public.sales set buyer_id = null, buyer_kind = 'other', denied_buyer_id = p_buyer, buyer_denied_at = now(), buyer_prompt = false,
    deny_requested_at = null, deny_requested_by = null where id = p_sale;
end $$;

-- If the seller has not rated the buyer yet: as before. If the seller already rated: the ratings stay until Admin decides.
create or replace function public.deny_purchase(p_sale uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare s record; me uuid := auth.uid(); r record; nm text; t text;
begin
  select * into s from public.sales where id = p_sale for update;
  if not found or me is null or s.buyer_id is distinct from me then return 'not_allowed'; end if;
  select first_name into nm from public.profiles where id = me;
  select title into t from public.posts where id = s.post_id;
  if exists (select 1 from public.ratings where sale_id = p_sale and from_id = s.seller_id) then
    if s.deny_requested_at is not null then return 'pending'; end if;
    update public.sales set deny_requested_at = now(), deny_requested_by = me where id = p_sale;
    for r in select a.user_id from public.admins a loop
      perform public.notify_user(r.user_id, 'A buyer says they did not buy an item. The seller already rated: please decide.', 'مشترٍ يقول إنه لم يشترِ غرضًا وقد قيّمه البائع. يرجى اتخاذ قرار.',
        jsonb_build_object('screen', 'adminDeny', 'params', jsonb_build_object('saleId', p_sale)));
    end loop;
    perform public.notify_user(me, 'We will review it. The ratings stay until then.', 'سنراجع الأمر، وتبقى التقييمات حتى ذلك الحين.');
    return 'pending';
  end if;
  perform public.remove_buyer_from_sale(p_sale, me);
  perform public.notify_user(s.seller_id,
    format('%s says they did not buy %s. Your sale stays, as "Someone else".', coalesce(nm, ''), coalesce(t, '')),
    format('يقول %s إنه لم يشترِ %s. يبقى بيعك باسم "شخص آخر".', coalesce(nm, ''), coalesce(t, '')),
    jsonb_build_object('screen', 'myPosts'));
  for r in select a.user_id from public.admins a loop
    perform public.notify_user(r.user_id, 'A buyer says they did not buy an item.', 'مشترٍ يقول إنه لم يشترِ غرضًا.',
      jsonb_build_object('screen', 'adminUser', 'params', jsonb_build_object('userId', s.seller_id)));
  end loop;
  return 'ok';
end $$;

-- Admin: "Remove the buyer and ratings" or "Keep". Both people are told.
create or replace function public.admin_decide_deny(p_sale uuid, p_remove boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare s record; t text;
begin
  if not public.is_admin() then return 'not_allowed'; end if;
  select * into s from public.sales where id = p_sale for update;
  if not found or s.deny_requested_at is null then return 'not_found'; end if;
  select title into t from public.posts where id = s.post_id;
  if p_remove then
    perform public.remove_buyer_from_sale(p_sale, s.deny_requested_by);
    perform public.notify_user(s.deny_requested_by, format('You were taken off the sale of %s and its ratings were removed.', coalesce(t, '')), format('أُزلت من بيع %s وحُذفت تقييماته.', coalesce(t, '')));
    perform public.notify_user(s.seller_id, format('The buyer was taken off the sale of %s; the ratings were removed. Your sale stays, as "Someone else".', coalesce(t, '')), format('أُزيل المشتري من بيع %s وحُذفت التقييمات. يبقى بيعك باسم "شخص آخر".', coalesce(t, '')));
  else
    update public.sales set deny_requested_at = null, deny_requested_by = null where id = p_sale;
    perform public.notify_user(s.buyer_id, format('We reviewed the sale of %s: it stays as it is.', coalesce(t, '')), format('راجعنا بيع %s: يبقى كما هو.', coalesce(t, '')));
    perform public.notify_user(s.seller_id, format('We reviewed the sale of %s: it stays as it is.', coalesce(t, '')), format('راجعنا بيع %s: يبقى كما هو.', coalesce(t, '')));
  end if;
  perform public.admin_log(case when p_remove then 'deny_remove' else 'deny_keep' end, p_sale, coalesce(t, ''));
  return 'ok';
end $$;
-- Admin: sales waiting for a decision.
create or replace function public.admin_deny_requests() returns table (sale_id uuid, post_title text, seller_id uuid, buyer_id uuid, requested_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, coalesce(p.title, ''), s.seller_id, s.deny_requested_by, s.deny_requested_at
  from public.sales s left join public.posts p on p.id = s.post_id
  where public.is_admin() and s.deny_requested_at is not null order by s.deny_requested_at;
$$;

-- ---------------------------------------------------------------- Admin dashboard: space used (free plan: 500 MB database, 1 GB files)
create or replace function public.admin_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare dbs bigint := 0; files bigint := 0;
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  dbs := pg_database_size(current_database());
  begin
    execute 'select coalesce(sum((metadata ->> ''size'')::bigint), 0) from storage.objects' into files;
  exception when others then files := 0;
  end;
  return jsonb_build_object('db_bytes', dbs, 'db_limit', 524288000, 'files_bytes', files, 'files_limit', 1073741824);
end $$;

-- ---------------------------------------------------------------- the server functions' rights (service_role), only what they need
-- ("Automatically expose new tables" is off in your project, so these are given here, one by one.)
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    -- send-push: the secret, the switch, the phones, the choices in Settings > Notifications, blocks (never from a blocked person), the unread count
    grant usage on schema public to service_role;
    grant select on public.app_secrets, public.settings, public.notification_prefs, public.chats, public.blocks, public.notifications to service_role;
    grant select, delete on public.push_tokens to service_role;
    -- translate: what the person may read is checked with their own login; the function saves the result and counts use
    grant select on public.posts, public.messages to service_role;
    grant select, insert, update on public.post_translations, public.message_translations, public.translate_usage to service_role;
    -- apple-auth: the Sign in with Apple token, to cancel it when the account is deleted
    grant select, insert, update, delete on public.apple_tokens to service_role;
  end if;
end $$;

-- ---------------------------------------------------------------- one word: which visible posts already have it (Admin)
-- The same whole-word rules as has_offensive, for one word.
create or replace function public.has_word(t text, p_word text) returns boolean
language plpgsql stable set search_path = '' as $$
declare n text; x text;
begin
  if t is null or btrim(t) = '' then return false; end if;
  x := btrim(public.offense_norm(p_word));
  if x = '' then return false; end if;
  n := regexp_replace(public.offense_norm(t), '[^[:alnum:] ]', ' ', 'g');
  n := ' ' || btrim(regexp_replace(n, '\s+', ' ', 'g')) || ' ';
  return position(' ' || x || ' ' in n) > 0 or position(' ' || x || 's ' in n) > 0
    or position(' ال' || x || ' ' in n) > 0 or position(' و' || x || ' ' in n) > 0 or position(' وال' || x || ' ' in n) > 0
    or position(' بال' || x || ' ' in n) > 0 or position(' لل' || x || ' ' in n) > 0 or position(' ب' || x || ' ' in n) > 0;
end $$;
-- When Admin adds a word: the posts people can see now (on sale or on hold, not hidden) that already have it, so Admin
-- can hide them. Old posts with the word are never blocked from other changes (posts_before checks only changed text).
create or replace function public.admin_posts_with_word(p_word text)
returns table (id uuid, title text, status text, seller_id uuid, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return query
    select p.id, p.title, p.status, p.seller_id, p.created_at from public.posts p
    where not p.hidden and p.status in ('active', 'hold')
      and (public.has_word(p.title, p_word) or public.has_word(p.description, p_word) or public.has_word(p.issue, p_word))
    order by p.created_at desc limit 200;
end $$;

-- ---------------------------------------------------------------- Apple's push token (send-push), shared by every run
-- Apple allows a new token only every 20 minutes, so send-push keeps one for about 45 minutes, here and in memory.
-- Only the server function (service_role) can read or write it; users never can.
create table if not exists public.apns_provider_token (
  id int primary key default 1 check (id = 1),
  kid text not null,
  token text not null,
  issued_at timestamptz not null default now()
);
alter table public.apns_provider_token enable row level security;
revoke all on public.apns_provider_token from public, anon, authenticated;
-- The saved token and its age in seconds, if it is younger than 45 minutes and made with the same key (else nothing).
create or replace function public.current_apns_token(p_kid text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('token', token, 'age', floor(extract(epoch from now() - issued_at))::int)
  from public.apns_provider_token where id = 1 and kid = p_kid and issued_at > now() - interval '45 minutes'
$$;
-- Save a new token, unless another run saved a fresh one first: then that one is returned, so runs that start
-- together all use the same token. p_stale = the token Apple called expired (it is replaced even if young).
create or replace function public.save_apns_token(p_token text, p_kid text, p_stale text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  insert into public.apns_provider_token as a (id, kid, token, issued_at) values (1, p_kid, p_token, now())
  on conflict (id) do update set kid = excluded.kid, token = excluded.token, issued_at = now()
    where a.issued_at <= now() - interval '45 minutes' or a.kid <> excluded.kid or (p_stale is not null and a.token = p_stale)
  returning jsonb_build_object('token', a.token, 'age', 0) into r;
  if r is null then
    select jsonb_build_object('token', a.token, 'age', floor(extract(epoch from now() - a.issued_at))::int) into r from public.apns_provider_token a where a.id = 1;
  end if;
  return r;
end $$;
do $$ begin
  revoke all on function public.current_apns_token(text) from public, anon, authenticated;
  revoke all on function public.save_apns_token(text, text, text) from public, anon, authenticated;
  revoke all on function public.has_word(text, text) from public, anon;
  grant execute on function public.has_word(text, text) to authenticated;
  revoke all on function public.admin_posts_with_word(text) from public, anon, authenticated;
  grant execute on function public.admin_posts_with_word(text) to authenticated;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select on public.apns_provider_token to service_role;
    grant execute on function public.current_apns_token(text), public.save_apns_token(text, text, text) to service_role;
  end if;
end $$;

-- Rights for the new functions.
do $$
declare f text;
begin
  foreach f in array array['public_settings()', 'public_post_rows(uuid[], jsonb, text, numeric, numeric, text, text, text, integer, integer)', 'public_profile(uuid)', 'public_catalog()'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
  foreach f in array array['remove_my_phone()', 'register_device_token(text, text, text, text)', 'my_unread_count()', 'admin_decide_deny(uuid, boolean)', 'admin_deny_requests()', 'admin_usage()', 'has_offensive(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['remove_buyer_from_sale(uuid, uuid)', 'notifications_push()', 'posts_translations_reset()', 'offense_norm(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;

-- =====================================================================================
-- Who may call which function. Helpers used inside the rules answer only about the person asking.
-- =====================================================================================
do $$
declare f text;
begin
  foreach f in array array[
    'norm_text(text)', 'is_admin()', 'can_act()', 'blocked_with(uuid)', 'is_chat_member(uuid)', 'chat_reported(uuid)', 'path_uuid(text, int)',
    'notify_user(uuid, text, text, jsonb)', 'setting_int(text, int)', 'handle_new_user()', 'handle_user_email()', 'posts_before()', 'groups_match(jsonb, text)',
    'posts_after()', 'photos_before()', 'messages_before()', 'messages_after()', 'limit_rows()', 'reports_after()', 'end_hold(uuid, text)', 'hold_buyer_of(uuid)', 'admin_log(text, uuid, text)',
    'publish_post(uuid, text, text, numeric, text, text, text, text, boolean, jsonb)', 'set_post_photos(uuid, jsonb)',
    'search_posts(jsonb, text, numeric, numeric, text, text, int, boolean, boolean, text, int, int)', 'place_hold(uuid)', 'cancel_hold(uuid)',
    'open_chat(uuid, uuid)', 'mark_chat_read(uuid)', 'make_offer(uuid, uuid, uuid, numeric)', 'answer_offer(uuid, text, uuid, uuid, numeric)',
    'remove_post(uuid)', 'repost(uuid, uuid)', 'mark_sold(uuid, uuid, uuid, numeric)', 'correct_sale_price(uuid, numeric)', 'rate_sale(uuid, int, text)',
    'answer_still(uuid, text)', 'run_post_checks()', 'delete_my_account()', 'admin_hide_post(uuid, boolean, text, text, text)', 'admin_warn(uuid, text)',
    'admin_suspend(uuid, text)', 'admin_close_report(uuid, text)', 'admin_read_chat(uuid)', 'admin_stats(int)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  -- Used inside the rules (each answers only about the person asking) and by search and photo storage.
  foreach f in array array['norm_text(text)', 'is_admin()', 'can_act()', 'blocked_with(uuid)', 'is_chat_member(uuid)', 'chat_reported(uuid)',
    'path_uuid(text, int)', 'groups_match(jsonb, text)'] loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  -- Actions the app may call (each one checks who is calling).
  foreach f in array array[
    'publish_post(uuid, text, text, numeric, text, text, text, text, boolean, jsonb)', 'set_post_photos(uuid, jsonb)',
    'search_posts(jsonb, text, numeric, numeric, text, text, int, boolean, boolean, text, int, int)', 'place_hold(uuid)', 'cancel_hold(uuid)',
    'open_chat(uuid, uuid)', 'mark_chat_read(uuid)', 'make_offer(uuid, uuid, uuid, numeric)', 'answer_offer(uuid, text, uuid, uuid, numeric)',
    'remove_post(uuid)', 'repost(uuid, uuid)', 'mark_sold(uuid, uuid, uuid, numeric)', 'correct_sale_price(uuid, numeric)', 'rate_sale(uuid, int, text)',
    'answer_still(uuid, text)', 'run_post_checks()', 'delete_my_account()', 'admin_hide_post(uuid, boolean, text, text, text)', 'admin_warn(uuid, text)',
    'admin_suspend(uuid, text)', 'admin_close_report(uuid, text)', 'admin_read_chat(uuid)', 'admin_stats(int)'
  ] loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- =====================================================================================
-- Photos: post photos in one bucket (viewable by link), chat photos in a private bucket (temporary links,
-- only the two people). Images only (JPEG, PNG, WebP), up to 5 MB. Each person uploads only to their own folder.
-- =====================================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('post-photos', 'post-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('chat-photos', 'chat-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('ticket-photos', 'ticket-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Post photo path: "<my user id>/<file>"
drop policy if exists "post photos: upload to own folder" on storage.objects;
create policy "post photos: upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-photos' and public.path_uuid(name, 1) = auth.uid() and public.can_act());
drop policy if exists "post photos: see own folder" on storage.objects;
create policy "post photos: see own folder" on storage.objects for select to authenticated
  using (bucket_id = 'post-photos' and public.path_uuid(name, 1) = auth.uid());
drop policy if exists "post photos: delete own" on storage.objects;
create policy "post photos: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'post-photos' and public.path_uuid(name, 1) = auth.uid());

-- Chat photo path: "<my user id>/<chat id>/<file>"
drop policy if exists "chat photos: upload to own folder" on storage.objects;
create policy "chat photos: upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-photos' and public.path_uuid(name, 1) = auth.uid() and public.is_chat_member(public.path_uuid(name, 2)) and public.can_act());
drop policy if exists "chat photos: only the two people" on storage.objects;
create policy "chat photos: only the two people" on storage.objects for select to authenticated
  using (bucket_id = 'chat-photos' and (public.is_chat_member(public.path_uuid(name, 2))
    or (public.is_admin() and public.chat_reported(public.path_uuid(name, 2)))));
drop policy if exists "chat photos: delete own" on storage.objects;
create policy "chat photos: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'chat-photos' and public.path_uuid(name, 1) = auth.uid());

-- Ticket photo path: "<my user id>/<ticket id>/<file>". The person and Admin see them; nobody else.
drop policy if exists "ticket photos: upload to own folder" on storage.objects;
create policy "ticket photos: upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'ticket-photos' and public.path_uuid(name, 1) = auth.uid());
drop policy if exists "ticket photos: the person and Admin" on storage.objects;
create policy "ticket photos: the person and Admin" on storage.objects for select to authenticated
  using (bucket_id = 'ticket-photos' and (public.path_uuid(name, 1) = auth.uid() or public.is_admin()
    or exists (select 1 from public.tickets t where t.id = public.path_uuid(name, 2) and t.user_id = auth.uid())));
drop policy if exists "ticket photos: delete own" on storage.objects;
create policy "ticket photos: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'ticket-photos' and public.path_uuid(name, 1) = auth.uid());

-- =====================================================================================
-- Live updates (messages, offers, holds, item status, alerts). Each person only receives rows
-- the rules above let them read.
-- =====================================================================================
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['posts', 'chats', 'messages', 'offers', 'notifications', 'holds', 'post_photos', 'tickets', 'ticket_messages', 'post_moderation'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- =====================================================================================
-- Profile photos, Admin reports and better alerts (27 December 2026).
-- Safe to run again: only adds what is missing; nothing is deleted or reset. The app version you have now keeps working
-- (new columns are optional, the old functions stay, and the new functions have new names).
-- =====================================================================================

-- ---------------------------------------------------------------- profile photos
-- One optional photo per person: "<user id>/avatar-<uuid>.jpg" in the public post-photos storage (their own folder).
alter table public.profiles add column if not exists avatar_path text
  check (avatar_path is null or avatar_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/avatar-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$');
-- Photo changes per person (at most 10 a day). Nobody can read it from the app.
create table if not exists public.avatar_changes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  changed_at timestamptz not null default now()
);
create index if not exists avatar_changes_user on public.avatar_changes (user_id, changed_at desc);
alter table public.avatar_changes enable row level security;
revoke all on public.avatar_changes from anon, authenticated;

-- Set my photo (a file already uploaded to my own folder) or remove it (null). Never a web link or another person's file.
-- A suspended person cannot add or change a photo (removing it always works).
create or replace function public.set_my_avatar(p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then return 'not_allowed'; end if;
  if p_path is null or btrim(p_path) = '' then
    update public.profiles set avatar_path = null where id = me;
    return 'ok';
  end if;
  if public.is_suspended(me) then return 'suspended'; end if;
  if p_path !~ ('^' || me::text || '/avatar-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then return 'bad_path'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'post-photos' and o.name = p_path) then return 'missing_file'; end if;
  if (select count(*) from public.avatar_changes a where a.user_id = me and a.changed_at > now() - interval '1 day') >= 10 then return 'too_many'; end if;
  insert into public.avatar_changes (user_id) values (me);
  update public.profiles set avatar_path = p_path where id = me;
  return 'ok';
end $$;

-- Photos for visitors' lists (posts, sellers). Suspended people show none; people who blocked each other never see each other's.
create or replace function public.public_avatars(p_ids uuid[]) returns table (id uuid, avatar_path text)
language sql stable security definer set search_path = '' as $$
  select pr.id, pr.avatar_path from public.profiles pr
  where pr.id = any (coalesce(p_ids, '{}')) and pr.avatar_path is not null and not public.is_suspended(pr.id)
    and (auth.uid() is null or not public.blocked_with(pr.id))
  limit 200
$$;
-- The public profile, now with the photo (null when blocked either way).
create or replace function public.public_profile(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', pr.id, 'first_name', pr.first_name, 'created_at', pr.created_at, 'rating_sum', pr.rating_sum, 'rating_count', pr.rating_count, 'sold_count', pr.sold_count,
    'avatar_path', case when auth.uid() is not null and public.blocked_with(pr.id) then null else pr.avatar_path end)
  from public.profiles pr where pr.id = p_user and not public.is_suspended(pr.id);
$$;
-- Admin can delete a photo file it removed (post-photos only).
drop policy if exists "post photos: admin delete" on storage.objects;
create policy "post photos: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'post-photos' and public.is_admin());
drop policy if exists "post photos: admin sees profile photos" on storage.objects;
create policy "post photos: admin sees profile photos" on storage.objects for select to authenticated
  using (bucket_id = 'post-photos' and public.is_admin() and split_part(name, '/', 2) like 'avatar-%');

-- ---------------------------------------------------------------- notices with their own kind
-- kind: 'message', 'warning', 'photo_removed', 'suspended' (older alerts have none). Older app versions ignore it.
alter table public.notifications add column if not exists kind text check (kind is null or char_length(kind) <= 30);
-- Internal: an alert with a kind (not callable from the app).
create or replace function public.notify_kind(p_user uuid, p_en text, p_ar text, p_link jsonb, p_kind text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, text_en, text_ar, link, kind)
  select p_user, left(p_en, 300), left(p_ar, 300), p_link, p_kind where p_user is not null
$$;
-- Keeps a name or a message apart from the text around it (Unicode direction isolates), so Arabic and English mix correctly.
create or replace function public.bidi(t text) returns text
language sql immutable set search_path = '' as $$
  select chr(8296) || coalesce(t, '') || chr(8297)
$$;

-- New message alert: a message hidden as offensive in the chat is hidden here too (and so in the phone notification):
-- only "Jon: sent a message". The name and message are kept apart (isolates); the sender is in the link for the photo.
create or replace function public.messages_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record; other uuid; sender text; short text; en text; ar text;
begin
  select * into c from public.chats where id = new.chat_id;
  update public.chats set last_at = new.created_at, buyer_hidden_at = null, seller_hidden_at = null,
    buyer_read_at = case when new.sender_id = c.buyer_id then new.created_at else buyer_read_at end,
    seller_read_at = case when new.sender_id = c.seller_id then new.created_at else seller_read_at end
  where id = new.chat_id;
  other := case when new.sender_id = c.buyer_id then c.seller_id else c.buyer_id end;
  if other is null or exists (select 1 from public.blocks b where (b.blocker_id = other and b.blocked_id = new.sender_id) or (b.blocker_id = new.sender_id and b.blocked_id = other)) then return null; end if;
  if new.offer_id is not null then return null; end if; -- offers write their own alert
  select first_name into sender from public.profiles where id = new.sender_id;
  if new.flagged or public.has_offensive(new.body) then
    en := 'sent a message'; ar := 'أرسل رسالة';
  elsif new.body = '' then
    en := 'Photo'; ar := 'صورة';
  else
    short := case when char_length(new.body) > 60 then left(new.body, 57) || '…' else new.body end;
    en := short; ar := short;
  end if;
  perform public.notify_kind(other, public.bidi(coalesce(sender, '')) || ': ' || public.bidi(en), public.bidi(coalesce(sender, '')) || ': ' || public.bidi(ar),
    jsonb_build_object('screen', 'chat', 'params', jsonb_build_object('chatId', new.chat_id, 'from', new.sender_id)), 'message');
  return null;
end $$;

-- Opening a chat also marks that chat's alerts as read (only my own), so the red numbers are right on every phone.
create or replace function public.mark_chat_read(p_chat uuid) returns void
language sql security definer set search_path = '' as $$
  update public.chats set
    buyer_read_at = case when buyer_id = auth.uid() then now() else buyer_read_at end,
    seller_read_at = case when seller_id = auth.uid() then now() else seller_read_at end
  where id = p_chat and auth.uid() in (buyer_id, seller_id);
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and link ->> 'screen' = 'chat' and link -> 'params' ->> 'chatId' = p_chat::text;
$$;

-- ---------------------------------------------------------------- Admin: warnings, suspensions and photo removal with a reason
-- Ready texts, polite and firm, in both languages (the app shows the same text before sending). Never says who reported.
create or replace function public.warning_text(p_reason text, p_lang text) returns text
language sql immutable set search_path = '' as $$
  select case p_lang when 'ar' then case p_reason
      when 'scam' then 'وصلنا بلاغ بأن إعلانك أو رسائلك قد تكون مضللة. نرجو الصدق في كل تعامل. وفي حال تكرار ذلك قد يتم إيقاف حسابك.'
      when 'not_as_described' then 'وصلنا بلاغ بأن سلعة لم تكن مطابقة للوصف. نرجو وصف سلعك بصدق واستخدام صورك الخاصة. وفي حال تكرار ذلك قد يتم إيقاف حسابك.'
      when 'not_allowed' then 'وصلنا بلاغ بخصوص سلعة غير مسموح بها في التطبيق. نرجو مراجعة قائمة الممنوعات في الشروط. وفي حال تكرار ذلك قد يتم إيقاف حسابك.'
      when 'behaviour' then 'وصلنا بلاغ بخصوص رسائلك. نرجو احترام الآخرين في الحديث. وفي حال تكرار ذلك قد يتم إيقاف حسابك.'
      when 'spam' then 'وصلنا بلاغ بخصوص إعلانات أو رسائل متكررة أو مزعجة. نرجو نشر كل سلعة مرة واحدة ومراسلة الآخرين بخصوص السلعة فقط. وفي حال تكرار ذلك قد يتم إيقاف حسابك.'
      else 'وصلنا بلاغ بخصوص حسابك. نرجو الالتزام بشروط الاستخدام. وفي حال تكرار ذلك قد يتم إيقاف حسابك.' end
    else case p_reason
      when 'scam' then 'We received a report that your post or messages may be misleading. Please be honest in every deal. If it happens again, your account may be suspended.'
      when 'not_as_described' then 'We received a report that an item was not as described. Please describe your items honestly and use your own photos. If it happens again, your account may be suspended.'
      when 'not_allowed' then 'We received a report about an item that is not allowed in the app. Please check the list of items that are not allowed in the Terms. If it happens again, your account may be suspended.'
      when 'behaviour' then 'We received a report about your messages. Please speak to others with respect. If it happens again, your account may be suspended.'
      when 'spam' then 'We received a report about repeated or unwanted posts or messages. Please post each item once and message people only about the item. If it happens again, your account may be suspended.'
      else 'We received a report about your account. Please follow the Terms of Use. If it happens again, your account may be suspended.' end
  end
$$;
create or replace function public.admin_reason_ok(p_reason text, p_note text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_reason, '') in ('scam', 'not_as_described', 'not_allowed', 'behaviour', 'spam', 'other')
    and (p_reason <> 'other' or char_length(btrim(coalesce(p_note, ''))) >= 2)
$$;

-- Warn with a ready reason (and an optional note). The person gets "Warning about your account" and the ready text.
create or replace function public.admin_warn_user(p_user uuid, p_reason text, p_note text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare n text := left(btrim(coalesce(p_note, '')), 300);
begin
  if not public.is_admin() or p_user is null or p_user = auth.uid() then return 'not_allowed'; end if;
  if not public.admin_reason_ok(p_reason, n) then return 'bad_reason'; end if;
  if not exists (select 1 from public.private_profiles where user_id = p_user) then return 'not_found'; end if;
  update public.private_profiles set warnings = jsonb_build_array(jsonb_build_object('at', now(), 'note', p_reason || case when n <> '' then ': ' || n else '' end, 'reason', p_reason, 'by', auth.uid())) || warnings where user_id = p_user;
  perform public.notify_kind(p_user,
    'Warning about your account: ' || public.warning_text(p_reason, 'en') || case when n <> '' then ' Note from the team: ' || public.bidi(n) else '' end,
    'تنبيه بخصوص حسابك: ' || public.warning_text(p_reason, 'ar') || case when n <> '' then ' ملاحظة من الفريق: ' || public.bidi(n) else '' end,
    jsonb_build_object('screen', 'notices', 'params', jsonb_build_object('notice', 'warning', 'reason', p_reason, 'msg', n)), 'warning');
  perform public.admin_log('warn_user', p_user, p_reason || case when n <> '' then ': ' || n else '' end);
  return 'ok';
end $$;

-- Suspend with a ready reason (the person gets a notice); unsuspend with admin_suspend(user, null) as before.
create or replace function public.admin_suspend_user(p_user uuid, p_reason text, p_note text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare n text := left(btrim(coalesce(p_note, '')), 300); r text;
begin
  if not public.is_admin() or p_user is null or p_user = auth.uid() then return 'not_allowed'; end if;
  if not public.admin_reason_ok(p_reason, n) then return 'bad_reason'; end if;
  if not exists (select 1 from public.private_profiles where user_id = p_user) then return 'not_found'; end if;
  r := public.admin_suspend(p_user, p_reason || case when n <> '' then ': ' || n else '' end);
  if r <> 'ok' then return r; end if;
  perform public.notify_kind(p_user,
    'Your account is suspended. You can still read your messages and contact us.' || case when n <> '' then ' Note from the team: ' || public.bidi(n) else '' end,
    'تم إيقاف حسابك. ما زال بإمكانك قراءة رسائلك والتواصل معنا.' || case when n <> '' then ' ملاحظة من الفريق: ' || public.bidi(n) else '' end,
    jsonb_build_object('screen', 'notices', 'params', jsonb_build_object('notice', 'suspended', 'reason', p_reason, 'msg', n)), 'suspended');
  return 'ok';
end $$;

-- Remove a person's photo (with a reason). The person gets a notice; it is written in the Admin log.
create or replace function public.admin_remove_avatar(p_user uuid, p_reason text, p_note text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare n text := left(btrim(coalesce(p_note, '')), 300); old text;
begin
  if not public.is_admin() or p_user is null or p_user = auth.uid() then return 'not_allowed'; end if;
  if not public.admin_reason_ok(p_reason, n) then return 'bad_reason'; end if;
  select avatar_path into old from public.profiles where id = p_user;
  if old is null then return 'no_photo'; end if;
  update public.profiles set avatar_path = null where id = p_user;
  perform public.notify_kind(p_user,
    'Your profile photo was removed because it does not follow the Terms of Use. You can add a different photo.' || case when n <> '' then ' Note from the team: ' || public.bidi(n) else '' end,
    'تمت إزالة صورتك الشخصية لأنها لا تتوافق مع شروط الاستخدام. يمكنك إضافة صورة أخرى.' || case when n <> '' then ' ملاحظة من الفريق: ' || public.bidi(n) else '' end,
    jsonb_build_object('screen', 'notices', 'params', jsonb_build_object('notice', 'photo', 'reason', p_reason, 'msg', n)), 'photo_removed');
  perform public.admin_log('remove_avatar', p_user, p_reason || case when n <> '' then ': ' || n else '' end || ' · ' || old);
  return 'ok';
end $$;

-- The older warning (still used by the app version you have now) also refuses warning yourself.
create or replace function public.admin_warn(p_user uuid, p_note text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() or p_user = auth.uid() or char_length(btrim(coalesce(p_note, ''))) < 2 then return 'not_allowed'; end if;
  update public.private_profiles set warnings = jsonb_build_array(jsonb_build_object('at', now(), 'note', left(p_note, 500), 'by', auth.uid())) || warnings where user_id = p_user;
  perform public.notify_kind(p_user, 'Warning about your account: ' || public.bidi(left(p_note, 200)), 'تنبيه بخصوص حسابك: ' || public.bidi(left(p_note, 200)),
    jsonb_build_object('screen', 'notices', 'params', jsonb_build_object('notice', 'warning', 'reason', 'other', 'msg', left(p_note, 200))), 'warning');
  perform public.admin_log('warn_user', p_user, p_note);
  return 'ok';
end $$;

-- Admin reads a reported chat: the same rules as admin_read_chat (only reported chats, recorded each time), plus which
-- messages are hidden as offensive, so the Admin sees who wrote what.
create or replace function public.admin_read_chat_v2(p_chat uuid)
returns table (id uuid, sender_id uuid, body text, photos text[], offer_amount numeric, offer_status text, created_at timestamptz, post_id uuid, buyer_id uuid, seller_id uuid, flagged boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() or not public.chat_reported(p_chat) then raise exception 'not_allowed'; end if;
  perform public.admin_log('read_chat', p_chat, 'reported chat opened');
  return query select m.id, m.sender_id, m.body, m.photos, o.amount, o.status, m.created_at, c.post_id, c.buyer_id, c.seller_id, coalesce(m.flagged, false)
    from public.chats c left join public.messages m on m.chat_id = c.id left join public.offers o on o.id = m.offer_id
    where c.id = p_chat order by m.created_at;
end $$;

-- Rights for this section.
do $$
declare f text;
begin
  foreach f in array array['public_avatars(uuid[])', 'public_profile(uuid)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
  foreach f in array array['set_my_avatar(text)', 'admin_warn_user(uuid, text, text)', 'admin_suspend_user(uuid, text, text)', 'admin_remove_avatar(uuid, text, text)', 'admin_read_chat_v2(uuid)', 'mark_chat_read(uuid)', 'admin_warn(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['notify_kind(uuid, text, text, jsonb, text)', 'bidi(text)', 'warning_text(text, text)', 'admin_reason_ok(text, text)', 'messages_after()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
