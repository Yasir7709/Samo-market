-- Make your own account Admin (after you have signed up in the app).
-- 1) Replace YOUR-EMAIL@example.com with the email you signed up with (keep the quotes).
-- 2) Supabase > SQL Editor > New query > paste > Run.
-- 3) Close and open the app again: the Admin pages appear.
insert into public.admins (user_id) select id from auth.users where email = 'YOUR-EMAIL@example.com' on conflict do nothing;
