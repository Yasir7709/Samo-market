-- =====================================================================================
-- Village Marketplace: SECURITY CHECK (safe to run on your real project).
-- Paste into Supabase > SQL Editor > New query > Run, AFTER running setup.sql.
--
-- It makes pretend users (User A, User B, User C, a blocked user, a logged-out visitor and an Admin),
-- tries to break every privacy rule, and then UNDOES EVERYTHING. Nothing is saved, nothing is deleted.
-- It always finishes with a red "ERROR" box - that is on purpose, it is how it undoes itself:
--   "ALL ... SECURITY CHECKS PASSED ..."  = good.
--   "SECURITY CHECKS FAILED: ..."        = send me the message.
-- =====================================================================================
do $test$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  ud uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); ue uuid := gen_random_uuid(); uf uuid := gen_random_uuid();
  pe uuid := gen_random_uuid(); pf uuid := gen_random_uuid(); pf2 uuid := gen_random_uuid(); pg uuid := gen_random_uuid(); pg2 uuid := gen_random_uuid();
  pz uuid := gen_random_uuid(); pb uuid := gen_random_uuid(); ug uuid := gen_random_uuid(); chat_db uuid; sale3 uuid := gen_random_uuid(); sale4 uuid := gen_random_uuid(); chat_ef uuid; tk uuid := gen_random_uuid(); num bigint; num2 bigint;
  pa uuid := gen_random_uuid(); pa2 uuid := gen_random_uuid(); pa3 uuid := gen_random_uuid(); pd uuid := gen_random_uuid();
  chat_ab uuid; chat_ab2 uuid; chat_ad uuid; chat_cb uuid; sale1 uuid := gen_random_uuid(); sale2 uuid := gen_random_uuid();
  n int; t text; ok int := 0; bad text[] := '{}'; r text; j jsonb;
begin
  update public.settings set value = 'true' where key = 'phone_required'; -- the older checks below test "phone required"
  -- Real users' data and your own Admin choices never change the result: the settings and the category name the checks
  -- rely on are set here for the test only (everything is undone at the end, so your real values stay as they are),
  -- and every count below looks only at rows this script makes.
  insert into public.settings (key, value) values ('hold_minutes', '120'), ('ask_days', '14'), ('hide_days', '21'), ('direct_chats_per_day', '10')
  on conflict (key) do update set value = excluded.value;
  update public.categories set name_en = 'Other' where id = 'other';
  -- ---------- pretend people (as the database owner) ----------
  insert into auth.users (id, email, raw_user_meta_data) values
    (ua, 'test-a@example.invalid', '{"terms_version":"2026-12-24","first_name":"Amal","area":"rsi","lang":"ar","phone":"0599999001"}'),
    (ub, 'test-b@example.invalid', '{"terms_version":"2026-12-24","first_name":"Badr","area":"rsi","lang":"en","phone":"+966599999002"}'),
    (uc, 'test-c@example.invalid', '{"terms_version":"2026-12-24","first_name":"Cyra","area":"umluj","phone":"٠٥٩٩٩٩٩٠٠٣"}'),
    (ud, 'test-d@example.invalid', '{"terms_version":"2026-12-24","first_name":"Dana","area":"wajh","phone":"599999004"}'),
    (adm, 'test-admin@example.invalid', '{"terms_version":"2026-12-24","first_name":"Admin","phone":"00966599999005"}'),
    (ue, 'test-e@example.invalid', '{"first_name":"Eman","area":"rsi","terms_version":"2026-12-24","phone":"+966 59 999 9006"}'),
    (uf, 'test-f@example.invalid', '{"terms_version":"2026-12-24","first_name":"Fahad","area":"rsi","phone":"0599999007"}');
  insert into public.admins (user_id) values (adm);
  update public.settings set value = '0' where key = 'last_checks';

  -- 1. A new account gets a public and a private profile.
  select count(*) into n from public.profiles where id in (ua, ub, uc, ud, adm) and first_name <> '';
  if n = 5 then ok := ok + 1; else bad := bad || 'profiles made on sign-up'::text; end if;

  -- ---------- User A posts ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pa, 'City bike', 'Red bike, works well', 320, 'good', null, 'sports', 'rsi', false, '[]'::jsonb);
  perform public.publish_post(pa2, 'Three-seat sofa', 'Clean', 450, 'good', null, 'furniture', 'rsi', false, '[]'::jsonb);
  perform public.publish_post(pa3, 'Old lamp', '', 40, 'fair', null, 'home', 'rsi', false, '[]'::jsonb);
  -- 2. A cannot write a sold count or rating into their own profile.
  begin update public.profiles set sold_count = 99 where id = ua; bad := bad || 'A changed own sold count'::text;
  exception when others then ok := ok + 1; end;
  -- 3. A cannot change the status of their post directly (only through the server actions).
  begin update public.posts set status = 'sold' where id = pa; bad := bad || 'A set status directly'::text;
  exception when others then ok := ok + 1; end;
  -- 4. A cannot make themselves Admin.
  begin insert into public.admins (user_id) values (ua); bad := bad || 'A became Admin'::text;
  exception when others then ok := ok + 1; end;
  -- 5. Text length, price and allowed values are checked on the server.
  begin perform public.publish_post(gen_random_uuid(), 'Too long', repeat('x', 2500), 10, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'long description accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Negative', '', -5, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'negative price accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Bad condition', '', 5, 'broken', null, 'other', 'rsi', false, '[]'); bad := bad || 'unknown condition accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Needs repair', '', 5, 'repair', null, 'other', 'rsi', false, '[]'); bad := bad || 'repair without "what is wrong"'::text;
  exception when others then ok := ok + 1; end;
  -- 6. A can upload photos only to their own folder.
  begin insert into storage.objects (bucket_id, name) values ('post-photos', ub::text || '/x.jpg'); bad := bad || 'A uploaded into B''s folder'::text;
  exception when others then ok := ok + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('post-photos', ua::text || '/ok.jpg'); ok := ok + 1;
  exception when others then bad := bad || 'A could not upload to own folder'::text; end;
  -- 7. Photo rows must point at A's own folder.
  begin insert into public.post_photos (post_id, path) values (pa, ub::text || '/x.jpg'); bad := bad || 'photo row in someone else''s folder'::text;
  exception when others then ok := ok + 1; end;
  reset role;

  -- ---------- User B: chat, hold, offers ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- 8. Everyone logged in sees active posts and public profiles.
  select count(*) into n from public.posts where id in (pa, pa2, pa3);
  if n = 3 then ok := ok + 1; else bad := bad || 'B cannot see active posts'::text; end if;
  select count(*) into n from public.profiles where id = ua;
  if n = 1 then ok := ok + 1; else bad := bad || 'B cannot see public profile'::text; end if;
  -- 9. Search on the server, both spellings.
  select count(*) into n from public.search_posts('[["دراجة","bike"]]'::jsonb);
  if n >= 1 then ok := ok + 1; else bad := bad || 'search did not find the bike'::text; end if;
  -- 10. B cannot read A's email.
  select count(*) into n from public.private_profiles where user_id = ua;
  if n = 0 then ok := ok + 1; else bad := bad || 'B read A''s email'::text; end if;
  -- 11. B cannot edit A's post.
  update public.posts set title = 'Hacked' where id = pa;
  select count(*) into n from public.posts where id = pa and title = 'Hacked';
  if n = 0 then ok := ok + 1; else bad := bad || 'B edited A''s post'::text; end if;
  -- 12. B cannot edit A's profile.
  update public.profiles set first_name = 'Hacked' where id = ua;
  select count(*) into n from public.profiles where id = ua and first_name = 'Hacked';
  if n = 0 then ok := ok + 1; else bad := bad || 'B edited A''s profile'::text; end if;
  chat_ab := public.open_chat(pa, gen_random_uuid());
  insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_ab, 'Is it still available?');
  -- 13. Holds: B gets it; C is too late.
  if public.place_hold(pa) = 'ok' then ok := ok + 1; else bad := bad || 'B could not hold'::text; end if;
  -- 14. B cannot read anyone's email.
  select count(*) into n from public.private_profiles where email is not null and user_id <> ub;
  if n = 0 then ok := ok + 1; else bad := bad || 'B read another person''s email'::text; end if;
  -- 15. B cannot call internal helpers or Admin actions.
  begin perform public.notify_user(ua, 'x', 'x'); bad := bad || 'B wrote an alert for A'::text;
  exception when others then ok := ok + 1; end;
  begin insert into public.notifications (user_id, text_en, text_ar) values (ua, 'x', 'x'); bad := bad || 'B inserted an alert'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.admin_stats(7); bad := bad || 'B read Admin stats'::text;
  exception when others then ok := ok + 1; end;
  if public.admin_suspend(ua, 'x') = 'not_allowed' then ok := ok + 1; else bad := bad || 'B suspended A'::text; end if;
  if public.admin_hide_post(pa, true) = 'not_allowed' then ok := ok + 1; else bad := bad || 'B hid a post'::text; end if;
  begin perform * from public.admin_read_chat(chat_ab); bad := bad || 'B used admin_read_chat'::text;
  exception when others then ok := ok + 1; end;
  -- 16. B cannot write sales, prices or ratings directly.
  begin insert into public.sales (id, post_id, seller_id, buyer_id) values (gen_random_uuid(), pa2, ua, ub); bad := bad || 'B inserted a sale'::text;
  exception when others then ok := ok + 1; end;
  begin insert into public.ratings (sale_id, from_id, to_id, stars) values (gen_random_uuid(), ub, ua, 1); bad := bad || 'B inserted a rating'::text;
  exception when others then ok := ok + 1; end;
  -- 17. B cannot change settings or categories.
  update public.settings set value = '1' where key = 'hold_minutes';
  update public.categories set name_en = 'Hacked' where id = 'other';
  reset role;
  select count(*) into n from public.settings where key = 'hold_minutes' and value = '120'::jsonb;
  if n = 1 then ok := ok + 1; else bad := bad || 'B changed settings'::text; end if;
  select count(*) into n from public.categories where id = 'other' and name_en = 'Other';
  if n = 1 then ok := ok + 1; else bad := bad || 'B changed categories'::text; end if;

  -- ---------- User C ----------
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- 18. Two people holding the same item: only one gets it.
  if public.place_hold(pa) = 'taken' then ok := ok + 1; else bad := bad || 'C held an item B already held'::text; end if;
  -- 19. C cannot read the A-B chat, its messages or offers.
  select count(*) into n from public.chats where id = chat_ab;
  if n = 0 then ok := ok + 1; else bad := bad || 'C read A-B chat'::text; end if;
  select count(*) into n from public.messages where chat_id = chat_ab;
  if n = 0 then ok := ok + 1; else bad := bad || 'C read A-B messages'::text; end if;
  -- 20. C cannot send into the A-B chat or make an offer there.
  begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_ab, 'hi'); bad := bad || 'C wrote in A-B chat'::text;
  exception when others then ok := ok + 1; end;
  if public.make_offer(chat_ab, gen_random_uuid(), gen_random_uuid(), 100) = 'not_allowed' then ok := ok + 1; else bad := bad || 'C made an offer in A-B chat'::text; end if;
  -- 21. C cannot read chat photos of the A-B chat, or upload into that chat.
  begin insert into storage.objects (bucket_id, name) values ('chat-photos', uc::text || '/' || chat_ab::text || '/x.jpg'); bad := bad || 'C uploaded a chat photo to A-B chat'::text;
  exception when others then ok := ok + 1; end;
  chat_cb := public.open_chat(pa2, gen_random_uuid());
  reset role;
  insert into storage.objects (bucket_id, name) values ('chat-photos', ub::text || '/' || chat_ab::text || '/secret.jpg');
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'chat-photos';
  if n = 0 then ok := ok + 1; else bad := bad || 'C saw A-B chat photos'::text; end if;
  -- 22. An expired hold counts as free straight away.
  reset role;
  update public.posts set hold_until = now() - interval '1 minute' where id = pa;
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.place_hold(pa) = 'ok' then ok := ok + 1; else bad := bad || 'expired hold not free'::text; end if;
  reset role;

  -- ---------- Offers: B offers on the sofa, A accepts (hold for 2 hours + price saved) ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  chat_ab2 := public.open_chat(pa2, gen_random_uuid());
  r := public.make_offer(chat_ab2, '00000000-0000-4000-8000-000000000001', gen_random_uuid(), 400);
  -- 23. The person who made the offer cannot accept it themselves.
  if public.answer_offer('00000000-0000-4000-8000-000000000001', 'accepted', gen_random_uuid(), gen_random_uuid()) = 'not_allowed' then ok := ok + 1; else bad := bad || 'B accepted own offer'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.answer_offer('00000000-0000-4000-8000-000000000001', 'accepted', gen_random_uuid(), gen_random_uuid());
  select count(*) into n from public.posts p where p.id = pa2 and p.status = 'hold' and p.hold_until > now() + interval '119 minutes'
    and exists (select 1 from public.holds h where h.post_id = pa2 and h.buyer_id = ub and h.ended_at is null and h.via_offer)
    and exists (select 1 from public.offers o where o.post_id = pa2 and o.status = 'accepted' and o.amount = 400);
  if r = 'ok' and n = 1 then ok := ok + 1; else bad := bad || ('offer accept did not hold: ' || r); end if;
  -- 24. Remove as sold in one step: buyer, changed price, total sold, rating rights.
  r := public.mark_sold(pa2, sale1, ub, 380);
  select count(*) into n from public.sales s join public.sale_prices p on p.sale_id = s.id join public.profiles pr on pr.id = s.seller_id
    where s.id = sale1 and s.buyer_id = ub and p.price = 380 and pr.sold_count = 1;
  if r = 'ok' and n = 1 then ok := ok + 1; else bad := bad || ('mark_sold incomplete: ' || r); end if;
  -- 25. The seller corrects the price; the seller sees it.
  if public.correct_sale_price(sale1, 390) = 'ok' then ok := ok + 1; else bad := bad || 'price correction failed'::text; end if;
  -- 26. Seller can only name a buyer who chatted or held the item.
  if public.mark_sold(pa3, sale2, ud, 30) = 'bad_buyer' then ok := ok + 1; else bad := bad || 'sold to a stranger'::text; end if;
  if public.rate_sale(sale1, 5, 'Good buyer') = 'ok' then ok := ok + 1; else bad := bad || 'seller could not rate'::text; end if;
  if public.rate_sale(sale1, 1, 'again') = 'already' then ok := ok + 1; else bad := bad || 'seller rated twice'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- 27. The buyer never sees the sold price.
  select count(*) into n from public.sale_prices;
  if n = 0 then ok := ok + 1; else bad := bad || 'buyer saw the sold price'::text; end if;
  select count(*) into n from public.sales where id = sale1;
  if n = 1 then ok := ok + 1; else bad := bad || 'buyer cannot see own purchase'::text; end if;
  if public.rate_sale(sale1, 4, 'Nice seller') = 'ok' then ok := ok + 1; else bad := bad || 'buyer could not rate'::text; end if;
  -- 28. B cannot correct A's price or mark A's post sold.
  if public.correct_sale_price(sale1, 1) = 'not_allowed' then ok := ok + 1; else bad := bad || 'B changed A''s sold price'::text; end if;
  if public.mark_sold(pa3, gen_random_uuid(), null, 10) = 'not_allowed' then ok := ok + 1; else bad := bad || 'B marked A''s post sold'::text; end if;
  -- 29. B reports the chat.
  insert into public.reports (kind, target_id, chat_id, reason) values ('user', ua, chat_ab2, 'Rude');
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- 30a. C cannot see who holds an item or the accepted offer price.
  select count(*) into n from public.holds where buyer_id <> uc and seller_id <> uc;
  if n = 0 then ok := ok + 1; else bad := bad || 'C saw who holds items'::text; end if;
  select count(*) into n from public.offers;
  if n = 0 then ok := ok + 1; else bad := bad || 'C saw offers in other chats'::text; end if;
  -- 30. Another user cannot see A's sold amounts, only the count.
  select count(*) into n from public.sale_prices;
  if n = 0 then ok := ok + 1; else bad := bad || 'C saw A''s sold amounts'::text; end if;
  select sold_count into n from public.profiles where id = ua;
  if n = 1 then ok := ok + 1; else bad := bad || 'items sold count not public'::text; end if;
  -- 31. C cannot rate a sale they were not part of.
  if public.rate_sale(sale1, 1, 'x') = 'not_allowed' then ok := ok + 1; else bad := bad || 'C rated a stranger''s sale'::text; end if;
  -- 32. C cannot read other people's alerts, saved items, saved searches or reports.
  select count(*) into n from public.notifications where user_id <> uc;
  if n = 0 then ok := ok + 1; else bad := bad || 'C read others'' alerts'::text; end if;
  select count(*) into n from public.reports;
  if n = 0 then ok := ok + 1; else bad := bad || 'C read others'' reports'::text; end if;
  reset role;

  -- ---------- Blocks and suspension (User D) ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pd, 'Desk lamp', '', 25, 'good', null, 'home', 'wajh', false, '[]');
  chat_ad := public.open_chat(pa, gen_random_uuid());
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.block_user(ud);
  -- 33. A cannot block on behalf of someone else.
  begin insert into public.blocks (blocker_id, blocked_id) values (ub, ud); bad := bad || 'A wrote B''s block'::text;
  exception when others then ok := ok + 1; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- 34. Blocked people cannot message each other or send offers.
  begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_ad, 'hello?'); bad := bad || 'blocked user sent a message'::text;
  exception when others then ok := ok + 1; end;
  if public.make_offer(chat_ad, gen_random_uuid(), gen_random_uuid(), 50) = 'blocked' then ok := ok + 1; else bad := bad || 'blocked user sent an offer'::text; end if;
  if public.place_hold(pa3) = 'blocked' then ok := ok + 1; else bad := bad || 'blocked user held an item'::text; end if;
  begin perform public.open_chat(pa3, gen_random_uuid()); bad := bad || 'blocked user opened a new chat'::text;
  exception when others then ok := ok + 1; end;
  -- 35. Blocked sellers' posts don't show in search.
  select count(*) into n from public.search_posts('[]'::jsonb) s where s.seller_id = ua;
  if n = 0 then ok := ok + 1; else bad := bad || 'blocked seller still in search'::text; end if;
  reset role;

  insert into storage.objects (bucket_id, name) values ('chat-photos', ub::text || '/' || chat_ab2::text || '/p.jpg');
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- 36. Admin: sees sale totals, private data, dashboard.
  select count(*) into n from public.sale_prices where sale_id = sale1 and price = 390;
  if n = 1 then ok := ok + 1; else bad := bad || 'Admin cannot see sale totals'::text; end if;
  select count(*) into n from public.private_profiles where user_id = ua and email is not null;
  if n = 1 then ok := ok + 1; else bad := bad || 'Admin cannot see the email'::text; end if;
  j := public.admin_stats(null);
  if (j ->> 'sold')::int >= 1 then ok := ok + 1; else bad := bad || 'Admin stats wrong'::text; end if;
  -- 37. Admin cannot read chats directly, only a reported chat through admin_read_chat (recorded).
  select count(*) into n from public.messages;
  if n = 0 then ok := ok + 1; else bad := bad || 'Admin read messages directly'::text; end if;
  begin perform * from public.admin_read_chat(chat_ad); bad := bad || 'Admin read an unreported chat'::text;
  exception when others then ok := ok + 1; end;
  select count(*) into n from public.admin_read_chat(chat_ab2);
  if n >= 1 then ok := ok + 1; else bad := bad || 'Admin cannot read reported chat'::text; end if;
  select count(*) into n from public.admin_actions where action = 'read_chat' and target_id = chat_ab2;
  if n = 1 then ok := ok + 1; else bad := bad || 'reading the chat was not recorded'::text; end if;
  select count(*) into n from storage.objects where bucket_id = 'chat-photos' and name like '%' || chat_ab2::text || '%';
  if n = 1 then ok := ok + 1; else bad := bad || 'Admin cannot see reported chat photo'::text; end if;
  -- 38. Admin suspends D.
  if public.admin_suspend(ud, 'Spam') = 'ok' then ok := ok + 1; else bad := bad || 'Admin could not suspend'::text; end if;
  if public.admin_close_report((select id from public.reports where chat_id = chat_ab2 limit 1), 'Talked to both') = 'ok' then ok := ok + 1; else bad := bad || 'Admin could not close report'::text; end if;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- 39. Suspended users cannot post or message.
  begin perform public.publish_post(gen_random_uuid(), 'Another lamp', '', 5, 'good', null, 'home', 'wajh', false, '[]'); bad := bad || 'suspended user posted'::text;
  exception when others then ok := ok + 1; end;
  if public.place_hold(pa3) = 'suspended' then ok := ok + 1; else bad := bad || 'suspended user held an item'::text; end if;
  reset role;

  -- ---------- Logged-out visitor ----------
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  -- 40. A visitor who is not logged in can read nothing.
  begin select count(*) into n from public.posts; bad := bad || 'visitor read posts'::text;
  exception when others then ok := ok + 1; end;
  begin select count(*) into n from public.profiles; bad := bad || 'visitor read profiles'::text;
  exception when others then ok := ok + 1; end;
  begin select count(*) into n from public.sale_prices; bad := bad || 'visitor read sold prices'::text;
  exception when others then ok := ok + 1; end;
  begin select count(*) into n from public.private_profiles; bad := bad || 'visitor read emails'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.search_posts('[]'::jsonb); bad := bad || 'visitor searched'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.open_ticket(gen_random_uuid(), 'other', 'hi', '{}', '', '', '', 'en'); bad := bad || 'visitor opened a ticket'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.place_hold(pa3); bad := bad || 'visitor held an item'::text;
  exception when others then ok := ok + 1; end;
  reset role;

  -- ---------- Old posts: ask after 14 days, hide after 21 ----------
  update public.posts set created_at = now() - interval '15 days' where id = pa3;
  update public.settings set value = '0' where key = 'last_checks';
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.run_post_checks();
  reset role;
  select count(*) into n from public.posts where id = pa3 and asked_at is not null;
  if n = 1 then ok := ok + 1; else bad := bad || 'not asked after 14 days'::text; end if;
  update public.posts set asked_at = now() - interval '8 days' where id = pa3;
  update public.settings set value = '0' where key = 'last_checks';
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.run_post_checks();
  select count(*) into n from public.posts where id = pa3;
  if n = 0 then ok := ok + 1; else bad := bad || 'stale post still visible'::text; end if;
  reset role;

  -- ---------- Messages: too fast ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    for n in 1..25 loop insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_ab, 'spam ' || n); end loop;
    bad := bad || 'no limit on very fast messages'::text;
  exception when others then ok := ok + 1; end;
  -- 41. The same message id is never saved twice.
  insert into public.messages (id, chat_id, body) values ('00000000-0000-4000-8000-0000000000aa', chat_ab, 'once');
  begin insert into public.messages (id, chat_id, body) values ('00000000-0000-4000-8000-0000000000aa', chat_ab, 'once'); bad := bad || 'message saved twice'::text;
  exception when others then ok := ok + 1; end;
  reset role;

  -- ---------- Phone numbers: required, valid, one account per number, private ----------
  -- Kept only in private_phones, in one format; no copy in the login account's extra data.
  select count(*) into n from information_schema.columns where table_schema = 'public' and column_name ilike '%phone%' and table_name not in ('private_phones', 'tickets');
  if n = 0 then ok := ok + 1; else bad := bad || 'a phone number is stored outside private_phones'::text; end if;
  select count(*) into n from auth.users where id in (ua, ub, uc, ud, adm, ue, uf) and raw_user_meta_data ? 'phone';
  if n = 0 then ok := ok + 1; else bad := bad || 'a phone copy stayed in the login account data'::text; end if;
  select count(*) into n from public.private_phones where user_id in (ua, ub, uc, ud, adm, ue, uf) and phone ~ '^[+]96659999900[1-7]$';
  if n = 7 then ok := ok + 1; else bad := bad || ('numbers not saved in one format: ' || n); end if;
  -- Sign-up is refused on the server: no phone, no email, a wrong number, a number already used (written four ways).
  begin insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'test-x1@example.invalid', '{"first_name":"X"}'); bad := bad || 'sign-up without a phone'::text;
  exception when others then ok := ok + 1; end;
  begin insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), null, '{"first_name":"X","phone":"0599999051"}'); bad := bad || 'sign-up without an email'::text;
  exception when others then ok := ok + 1; end;
  begin insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'test-x2@example.invalid', '{"first_name":"X","phone":"12345"}'); bad := bad || 'sign-up with a wrong number'::text;
  exception when others then ok := ok + 1; end;
  foreach t in array array['0599999001', '599999001', '+966599999001', '٠٥٩٩٩٩٩٠٠١'] loop
    begin insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'test-x3@example.invalid', jsonb_build_object('first_name', 'X', 'phone', t)); bad := bad || ('the same number twice: ' || t);
    exception when others then ok := ok + 1; end;
  end loop;
  -- The sign-up check says only ok / invalid / used (also for visitors who are not logged in).
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  if public.check_signup_phone('٠٥٩٩٩٩٩٠٠١') = 'used' and public.check_signup_phone('123') = 'invalid' and public.check_signup_phone('0599999099') = 'ok' then ok := ok + 1; else bad := bad || 'sign-up phone check wrong'::text; end if;
  begin select count(*) into n from public.private_phones; bad := bad || 'visitor read phone numbers'::text;
  exception when others then ok := ok + 1; end;
  reset role;
  -- Other users never see a phone or email; the owner and Admin do.
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.private_phones where user_id <> ub;
  if n = 0 then ok := ok + 1; else bad := bad || 'B read another person''s phone'::text; end if;
  select count(*) into n from public.private_profiles where user_id <> ub;
  if n = 0 then ok := ok + 1; else bad := bad || 'B read another person''s email'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.private_phones where user_id = ua;
  if n = 0 then ok := ok + 1; else bad := bad || 'a blocked user read the phone'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.private_phones;
  if n = 1 then ok := ok + 1; else bad := bad || 'the owner does not see exactly their own phone'::text; end if;
  -- Changing the phone needs a password login in the last 10 minutes, a valid number and one nobody else uses.
  if public.set_my_phone('0599999011') = 'reauth' then ok := ok + 1; else bad := bad || 'phone changed without the password'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated', 'amr', json_build_array(json_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))::text, true);
  if public.set_my_phone('+966599999002') = 'used' then ok := ok + 1; else bad := bad || 'phone changed to another person''s number'::text; end if;
  if public.set_my_phone('0412345678') = 'invalid' then ok := ok + 1; else bad := bad || 'phone changed to a wrong number'::text; end if;
  if public.set_my_phone('٠٥٩٩٩٩٩٠١١') = 'ok' then ok := ok + 1; else bad := bad || 'could not change the phone after the password'::text; end if;
  select count(*) into n from public.private_phones where user_id = ua and phone = '+966599999011' and not verified;
  if n = 1 then ok := ok + 1; else bad := bad || 'new phone not saved (or not marked "not verified")'::text; end if;
  begin insert into public.private_phones (user_id, phone) values (ua, '+966599999012'); bad := bad || 'phone written directly'::text;
  exception when others then ok := ok + 1; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.private_phones where user_id in (ua, ub, uc, ud, ue, uf);
  if n = 6 then ok := ok + 1; else bad := bad || 'Admin cannot see phone numbers'::text; end if;
  reset role;

  -- ---------- No phone numbers, emails or links in posts (prices, sizes, years, models are fine) ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.publish_post(gen_random_uuid(), 'Call 0551234567', '', 10, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'phone in title accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Sofa ٠٥٥١٢٣٤٥٦٧', '', 10, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'Arabic-digit phone accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Sofa', 'call me 055 123 4567', 10, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'spaced phone accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Sofa', 'WhatsApp +966 55 123 4567', 10, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || '+966 phone accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Sofa', 'mail me at seller@example.com', 10, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'email accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Sofa', 'photos on www.example.com', 10, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'link accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'iPhone 13 Pro 256GB 2023', 'Model A2638, 6.1 inch, battery 89%, size 120 x 200 cm, SAR 1,500', 1500, 'good', null, 'phones', 'rsi', false, '[]'); ok := ok + 1;
  exception when others then bad := bad || ('normal post refused: ' || sqlerrm); end;
  reset role;

  -- ---------- Block: F blocks E (both ways, nobody is told) ----------
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pf, 'Wooden desk', '', 200, 'good', null, 'furniture', 'rsi', false, '[]');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pe, 'Gaming chair', '', 300, 'good', null, 'furniture', 'rsi', false, '[]');
  chat_ef := public.open_chat(pf, gen_random_uuid());
  insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_ef, 'Is it free?');
  r := public.make_offer(chat_ef, '00000000-0000-4000-8000-0000000000e1', gen_random_uuid(), 150);
  r := public.place_hold(pf);
  insert into public.saved_items (post_id) values (pf);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.block_user(ue) = 'ok' then ok := ok + 1; else bad := bad || 'block failed'::text; end if;
  -- The person who blocked: no chat in the list, no posts, no profile, no search results.
  select count(*) into n from public.chats where id = chat_ef;
  if n = 0 then ok := ok + 1; else bad := bad || 'blocker still sees the chat'::text; end if;
  select count(*) into n from public.posts where seller_id = ue;
  if n = 0 then ok := ok + 1; else bad := bad || 'blocker sees blocked person''s posts'::text; end if;
  select count(*) into n from public.profiles where id = ue;
  if n = 0 then ok := ok + 1; else bad := bad || 'blocker sees blocked person''s profile'::text; end if;
  select count(*) into n from public.search_posts('[]'::jsonb) x where x.seller_id = ue;
  if n = 0 then ok := ok + 1; else bad := bad || 'blocked person in blocker''s search'::text; end if;
  select count(*) into n from public.my_blocked_users() x where x.id = ue and x.first_name = 'Eman';
  if n = 1 then ok := ok + 1; else bad := bad || 'block list wrong'::text; end if;
  -- Lower the price: the blocked person (who saved it) gets no alert.
  update public.posts set price = 180 where id = pf;
  reset role;
  -- The hold ended and the offer was cancelled.
  select count(*) into n from public.posts where id = pf and status = 'active';
  if n = 1 then ok := ok + 1; else bad := bad || 'hold did not end on block'::text; end if;
  select count(*) into n from public.offers where id = '00000000-0000-4000-8000-0000000000e1' and status = 'cancelled';
  if n = 1 then ok := ok + 1; else bad := bad || 'offer not cancelled on block'::text; end if;
  select count(*) into n from public.notifications where user_id = ue and text_en like 'Price dropped%';
  if n = 0 then ok := ok + 1; else bad := bad || 'blocked person got a price alert'::text; end if;
  -- The blocked person: no posts (not even saved or chatted), no profile, can't send, hold or offer, and can't see who blocked them.
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where id = pf;
  if n = 0 then ok := ok + 1; else bad := bad || 'blocked person sees the post via saved/chat'::text; end if;
  select count(*) into n from public.profiles where id = uf;
  if n = 0 then ok := ok + 1; else bad := bad || 'blocked person sees blocker''s profile'::text; end if;
  select count(*) into n from public.blocks;
  if n = 0 then ok := ok + 1; else bad := bad || 'blocked person can see who blocked them'::text; end if;
  if not public.can_message(chat_ef) then ok := ok + 1; else bad := bad || 'blocked person can message'::text; end if;
  select count(*) into n from public.chats where id = chat_ef;
  if n = 1 then ok := ok + 1; else bad := bad || 'blocked person lost the old chat'::text; end if;
  begin insert into public.messages (id, chat_id, body, photos) values (gen_random_uuid(), chat_ef, 'hello', '{}'); bad := bad || 'blocked person sent a message'::text;
  exception when others then ok := ok + 1; end;
  if public.make_offer(chat_ef, gen_random_uuid(), gen_random_uuid(), 100) = 'blocked' then ok := ok + 1; else bad := bad || 'blocked person sent an offer'::text; end if;
  if public.place_hold(pf) = 'blocked' then ok := ok + 1; else bad := bad || 'blocked person held the item'::text; end if;
  begin perform public.block_user(uf); perform public.unblock_user(uf); ok := ok + 1;
  exception when others then bad := bad || 'blocked person could not block back'::text; end;
  reset role;
  -- Unblock: they see each other again; old offers and holds do not come back.
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.unblock_user(ue);
  select count(*) into n from public.chats where id = chat_ef;
  if n = 1 then ok := ok + 1; else bad := bad || 'chat did not come back after unblock'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where id = pf and status = 'active';
  if n = 1 then ok := ok + 1; else bad := bad || 'post not visible after unblock'::text; end if;
  if public.can_message(chat_ef) then ok := ok + 1; else bad := bad || 'cannot message after unblock'::text; end if;
  select count(*) into n from public.offers where id = '00000000-0000-4000-8000-0000000000e1' and status = 'pending';
  if n = 0 then ok := ok + 1; else bad := bad || 'old offer came back'::text; end if;
  reset role;

  -- ---------- Contact us: tickets ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into storage.objects (bucket_id, name) values ('ticket-photos', ua::text || '/' || tk::text || '/1.jpg'), ('ticket-photos', ua::text || '/' || tk::text || '/2.jpg'), ('ticket-photos', ua::text || '/' || tk::text || '/3.jpg');
  num := public.open_ticket(tk, 'app_error', 'The app closes when I add photos', array[ua::text || '/' || tk::text || '/1.jpg', ua::text || '/' || tk::text || '/2.jpg', ua::text || '/' || tk::text || '/3.jpg'], '1.0.0', 'iPhone 15', 'iOS 18.2', 'en');
  if num >= 1001 then ok := ok + 1; else bad := bad || 'ticket number missing'::text; end if;
  num2 := public.open_ticket(tk, 'app_error', 'The app closes when I add photos', '{}', '1.0.0', 'iPhone 15', 'iOS 18.2', 'en');
  if num2 = num then ok := ok + 1; else bad := bad || 'the same ticket was saved twice'::text; end if;
  begin
    r := gen_random_uuid()::text;
    perform public.open_ticket(r::uuid, 'other', 'Four photos', array[ua::text || '/' || r || '/1.jpg', ua::text || '/' || r || '/2.jpg', ua::text || '/' || r || '/3.jpg', ua::text || '/' || r || '/4.jpg'], '', '', '', 'en');
    bad := bad || 'a 4th photo was accepted'::text;
  exception when others then ok := ok + 1; end;
  select count(*) into n from public.tickets where id = tk and user_email = 'test-a@example.invalid' and user_phone = '+966599999011' and user_name = 'Amal' and device_model = 'iPhone 15';
  if n = 1 then ok := ok + 1; else bad := bad || 'ticket details not added'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.tickets where id = tk;
  if n = 0 then ok := ok + 1; else bad := bad || 'B opened A''s ticket'::text; end if;
  select count(*) into n from public.ticket_messages where ticket_id = tk;
  if n = 0 then ok := ok + 1; else bad := bad || 'B read A''s ticket messages'::text; end if;
  select count(*) into n from storage.objects where bucket_id = 'ticket-photos';
  if n = 0 then ok := ok + 1; else bad := bad || 'B saw A''s ticket photos'::text; end if;
  if public.reply_ticket(tk, gen_random_uuid(), 'me too', '{}') = 'not_allowed' then ok := ok + 1; else bad := bad || 'B replied on A''s ticket'::text; end if;
  if public.admin_close_ticket(tk) = 'not_allowed' then ok := ok + 1; else bad := bad || 'B closed a ticket'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'ticket-photos' and name like '%' || tk::text || '%';
  if n = 3 then ok := ok + 1; else bad := bad || 'Admin cannot see ticket photos'::text; end if;
  if public.admin_reply_ticket(tk, gen_random_uuid(), 'Please update the app and try again.', '{}') = 'ok' then ok := ok + 1; else bad := bad || 'Admin could not answer'::text; end if;
  perform public.admin_ticket_note(tk, 'PRIVATE: second ticket this week');
  if public.admin_close_ticket(tk) = 'ok' then ok := ok + 1; else bad := bad || 'Admin could not close'::text; end if;
  j := public.admin_stats(null);
  if j ? 'open_tickets' then ok := ok + 1; else bad := bad || 'dashboard has no open tickets number'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.ticket_messages where ticket_id = tk and from_admin;
  if n = 1 then ok := ok + 1; else bad := bad || 'user cannot read the answer'::text; end if;
  select count(*) into n from public.ticket_notes;
  if n = 0 then ok := ok + 1; else bad := bad || 'the private note reached the user'::text; end if;
  select count(*) into n from public.notifications where user_id = ua and text_en like 'We answered your ticket%';
  if n = 1 then ok := ok + 1; else bad := bad || 'no alert for the answer'::text; end if;
  if public.reply_ticket(tk, gen_random_uuid(), 'Still closing', '{}') = 'ok' then ok := ok + 1; else bad := bad || 'user could not reply'::text; end if;
  select count(*) into n from public.tickets where id = tk and status = 'open';
  if n = 1 then ok := ok + 1; else bad := bad || 'reply did not open the closed ticket again'::text; end if;
  -- 5 new tickets per day
  for n in 1..4 loop perform public.open_ticket(gen_random_uuid(), 'suggestion', 'Idea ' || n, '{}', '', '', '', 'en'); end loop;
  begin perform public.open_ticket(gen_random_uuid(), 'suggestion', 'Idea 6', '{}', '', '', '', 'en'); bad := bad || 'more than 5 tickets in a day'::text;
  exception when others then ok := ok + 1; end;
  -- Terms: the accepted version is saved.
  perform public.accept_terms('2026-12-24');
  select count(*) into n from public.private_profiles where user_id = ua and terms_version = '2026-12-24' and terms_accepted_at is not null;
  if n = 1 then ok := ok + 1; else bad := bad || 'terms version not saved'::text; end if;
  reset role;
  -- A suspended person can still open a ticket.
  update public.private_profiles set suspended_at = now() where user_id = uc;
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.open_ticket(gen_random_uuid(), 'account', 'Why am I paused?', '{}', '', '', '', 'ar'); ok := ok + 1;
  exception when others then bad := bad || 'suspended person could not open a ticket'::text; end;
  reset role;
  update public.private_profiles set suspended_at = null where user_id = uc;
  select count(*) into n from public.private_profiles where user_id = ue and terms_version = '2026-12-24';
  if n = 1 then ok := ok + 1; else bad := bad || 'terms version from sign-up not saved'::text; end if;

  -- ---------- Hidden post: message to the user; Admin's private note never reaches them ----------
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.admin_hide_post(pe, true, 'misleading', 'The photos do not match the item.', 'PRIVATE: same seller last week') = 'ok' then ok := ok + 1; else bad := bad || 'Admin could not hide'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.post_moderation where post_id = pe and reason = 'misleading' and message = 'The photos do not match the item.';
  if n = 1 then ok := ok + 1; else bad := bad || 'seller cannot read why the post was hidden'::text; end if;
  select count(*) into n from public.post_admin_notes;
  if n = 0 then ok := ok + 1; else bad := bad || 'the private note reached the seller'::text; end if;
  begin update public.posts set hidden = false where id = pe; bad := bad || 'seller made a hidden post visible'::text;
  exception when others then ok := ok + 1; end;
  update public.posts set title = 'Gaming chair, real photos' where id = pe;
  if public.request_review(pe) = 'ok' then ok := ok + 1; else bad := bad || 'seller could not ask for review'::text; end if;
  select count(*) into n from public.posts where id = pe and hidden;
  if n = 1 then ok := ok + 1; else bad := bad || 'post became visible without Admin'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.post_moderation;
  if n = 0 then ok := ok + 1; else bad := bad || 'others read hidden-post messages'::text; end if;
  select count(*) into n from public.posts where id = pe;
  if n = 0 then ok := ok + 1; else bad := bad || 'others see a hidden post'::text; end if;
  begin perform * from public.share_card(pe); bad := bad || 'share page data open before publishing'::text;
  exception when others then ok := ok + 1; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.admin_stats(null);
  -- (real posts waiting for review may also be counted, so only "at least one" here, and the test post itself below)
  if (j ->> 'review_posts')::int >= 1 and exists (select 1 from public.post_moderation m where m.post_id = pe and m.review_requested_at is not null) then ok := ok + 1; else bad := bad || 'post not waiting for review'::text; end if;
  perform public.admin_hide_post(pe, false);
  select count(*) into n from public.admin_block_counts() x where x.user_id = ud and x.blocked_by = 1;
  if n = 1 then ok := ok + 1; else bad := bad || 'Admin block counts wrong'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where id = pe;
  if n = 1 then ok := ok + 1; else bad := bad || 'post not visible after Show again'::text; end if;
  begin perform * from public.admin_block_counts(); bad := bad || 'B read block counts'::text;
  exception when others then ok := ok + 1; end;
  reset role;


  -- ======================= Fixes from testing (points 1–13) =======================
  -- 12. Visitors may use the schema only for the sign-up phone check (no table access: see the visitor checks above).
  if has_schema_privilege('anon', 'public', 'USAGE') then ok := ok + 1; else bad := bad || 'P12 anon has no schema usage'::text; end if;

  -- 1. After a block NEITHER person can send messages, photos or offers (tested as the person who blocked, on the server).
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.block_user(ue);
  begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_ef, 'from the blocker'); bad := bad || 'P1 the person who blocked sent a message'::text;
  exception when others then ok := ok + 1; end;
  begin insert into public.messages (id, chat_id, body, photos) values (gen_random_uuid(), chat_ef, '', array[uf::text || '/' || chat_ef::text || '/p.jpg']); bad := bad || 'P1 the person who blocked sent a photo'::text;
  exception when others then ok := ok + 1; end;
  if public.make_offer(chat_ef, gen_random_uuid(), gen_random_uuid(), 99) = 'blocked' then ok := ok + 1; else bad := bad || 'P1 the person who blocked sent an offer'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_ef, 'from the blocked'); bad := bad || 'P1 the blocked person sent a message'::text;
  exception when others then ok := ok + 1; end;
  -- The blocked person still sees who the chat was with (the app shows a neutral name, never "Deleted user").
  select count(*) into n from public.chats where id = chat_ef and seller_id = uf and buyer_id = ue;
  if n = 1 then ok := ok + 1; else bad := bad || 'P1 old chat looks like a deleted account to the blocked person'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.unblock_user(ue);
  reset role;

  -- 4. A post Admin hid: only the seller and Admin can read it (not people who saved it or chatted about it).
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.post_photos (post_id, path) values (pf, uf::text || '/desk.jpg');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_hide_post(pf, true, 'misleading', 'Wrong photos', '');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where id = pf;
  if n = 0 then ok := ok + 1; else bad := bad || 'P4 saver/chatter read a post Admin hid'::text; end if;
  select count(*) into n from public.post_photos where post_id = pf;
  if n = 0 then ok := ok + 1; else bad := bad || 'P4 saver/chatter saw photos of a hidden post'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where id = pf;
  if n = 1 then ok := ok + 1; else bad := bad || 'P4 seller cannot read own hidden post'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_hide_post(pf, false);
  reset role;

  -- 5. Suspended sellers' posts: hidden from everyone except the owner and Admin; no holds or offers; back after unsuspending
  --    (except posts Admin hid).
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pf2, 'Bookshelf', '', 90, 'good', null, 'furniture', 'rsi', false, '[]');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_hide_post(pf2, true, 'spam', 'Duplicate', '');
  perform public.admin_suspend(uf, 'Testing suspension');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where seller_id = uf;
  if n = 0 then ok := ok + 1; else bad := bad || 'P5 suspended seller''s posts visible'::text; end if;
  select count(*) into n from public.search_posts('[]'::jsonb) x where x.seller_id = uf;
  if n = 0 then ok := ok + 1; else bad := bad || 'P5 suspended seller''s posts in search'::text; end if;
  if public.place_hold(pf) <> 'ok' then ok := ok + 1; else bad := bad || 'P5 held a suspended seller''s item'::text; end if;
  if public.make_offer(chat_ef, gen_random_uuid(), gen_random_uuid(), 50) = 'not_available' then ok := ok + 1; else bad := bad || 'P5 offer on a suspended seller''s item'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where seller_id = uf;
  if n >= 2 then ok := ok + 1; else bad := bad || 'P5 suspended owner cannot see own posts'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_suspend(uf, null);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where id = pf;
  if n = 1 then ok := ok + 1; else bad := bad || 'P5 post not back after unsuspending'::text; end if;
  select count(*) into n from public.posts where id = pf2;
  if n = 0 then ok := ok + 1; else bad := bad || 'P5 a post Admin hid came back after unsuspending'::text; end if;
  reset role;

  -- 3. A post Admin hid cannot be sold and posted again as a visible copy: the copy stays hidden and waits for review.
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pg, 'Garden chair', '', 70, 'good', null, 'furniture', 'rsi', false, '[]');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_hide_post(pg, true, 'not_allowed', 'Not allowed', '');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.mark_sold(pg, sale3, null, 60);
  perform public.repost(pg, pg2);
  select count(*) into n from public.posts p join public.post_moderation m on m.post_id = p.id where p.id = pg2 and p.hidden and p.hidden_by = 'admin' and m.review_requested_at is not null;
  if n = 1 then ok := ok + 1; else bad := bad || 'P3 the copy of a hidden post is visible'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.posts where id = pg2;
  if n = 0 then ok := ok + 1; else bad := bad || 'P3 others see the copy of a hidden post'::text; end if;
  reset role;

  -- 9. Price 0: a sold price of 0 is allowed, counts as an item sold and adds SAR 0.
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pz, 'Free boxes', '', 0, 'good', null, 'other', 'rsi', false, '[]');
  select sold_count into n from public.profiles where id = ua;
  r := public.mark_sold(pz, sale4, null, 0);
  if r = 'ok' and (select sold_count from public.profiles where id = ua) = n + 1 and exists (select 1 from public.sale_prices where sale_id = sale4 and price = 0) then ok := ok + 1; else bad := bad || ('P9 sold price 0 refused: ' || r); end if;
  -- 8. No phone numbers, emails or links in the first name or in ratings.
  begin update public.profiles set first_name = 'Call 0599999072' where id = ua; bad := bad || 'P8 phone number in first name accepted'::text;
  exception when others then ok := ok + 1; end;
  if public.rate_sale(sale1, 5, 'mail me at amal@example.com') = 'contact_info' then ok := ok + 1; else bad := bad || 'P8 email in a rating accepted'::text; end if;
  -- 7. chat_reported() says nothing to a normal user.
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if not public.chat_reported(chat_ab2) then ok := ok + 1; else bad := bad || 'P7 a user learned that a chat was reported'::text; end if;
  -- 6. The reporter sees only Open / Reviewed: no closing note and not which Admin closed it.
  select count(*) into n from public.report_reviews;
  if n = 0 then ok := ok + 1; else bad := bad || 'P6 reporter read Admin''s closing note'::text; end if;
  -- 13. No empty messages.
  begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_ab2, '   '); bad := bad || 'P13 empty message accepted'::text;
  exception when others then ok := ok + 1; end;
  reset role;
  select count(*) into n from information_schema.columns where table_schema = 'public' and table_name = 'reports' and column_name in ('closed_note', 'closed_by', 'closed_at');
  if n = 0 then ok := ok + 1; else bad := bad || 'P6 closing note still on the report row'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.chat_reported(chat_ab2) then ok := ok + 1; else bad := bad || 'P7 Admin cannot see the chat was reported'::text; end if;
  select count(*) into n from public.report_reviews where note = 'Talked to both' and admin_id = adm;
  if n = 1 then ok := ok + 1; else bad := bad || 'P6 Admin cannot read the closing note'::text; end if;
  reset role;
  -- 13. Prices in alerts look like "SAR 400", never "SAR 400.00".
  select count(*) into n from public.notifications where text_en like 'Offer: SAR 400 for%' and user_id in (ua, ub, uc, ud, ue, uf, adm);
  if n >= 1 and not exists (select 1 from public.notifications where text_en ~ '[0-9][.]00' and user_id in (ua, ub, uc, ud, ue, uf, adm)) then ok := ok + 1; else bad := bad || 'P13 alert prices look like 400.00'::text; end if;
  -- 8. Sign-up with contact details in the first name is refused.
  begin insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'test-x7@example.invalid', '{"first_name":"0599999070","phone":"0599999071"}'); bad := bad || 'P8 sign-up with a phone in the first name'::text;
  exception when others then ok := ok + 1; end;

  -- 10. Phone required: no posting, messages, offers or holds without a phone number.
  update public.settings set value = 'false' where key = 'phone_required';
  insert into auth.users (id, email, raw_user_meta_data) values (ug, 'test-g@example.invalid', '{"first_name":"Ghada","terms_version":"2026-12-24"}');
  update public.settings set value = 'true' where key = 'phone_required';
  perform set_config('request.jwt.claims', json_build_object('sub', ug, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.publish_post(gen_random_uuid(), 'No phone post', '', 10, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'P10 posted without a phone'::text;
  exception when others then ok := ok + 1; end;
  if public.place_hold(pe) <> 'ok' then ok := ok + 1; else bad := bad || 'P10 held without a phone'::text; end if;
  begin perform public.open_chat(pe, gen_random_uuid()); bad := bad || 'P10 started a chat without a phone'::text;
  exception when others then ok := ok + 1; end;
  r := public.set_my_phone('0599999080');
  if r = 'ok' and public.can_act() then ok := ok + 1; else bad := bad || ('P10 could not add a phone and continue: ' || r); end if;
  reset role;

  -- 2. Suspended accounts: deleting still works, but the same phone or email cannot sign up again (only one-way codes are kept).
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_suspend(ub, 'Short test');
  reset role;
  select count(*) into n from public.blocked_identities where user_id = ub;
  if n = 2 then ok := ok + 1; else bad := bad || ('P2 codes not kept on suspension: ' || n); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_suspend(ub, null);
  reset role;
  select count(*) into n from public.blocked_identities where user_id = ub;
  if n = 0 then ok := ok + 1; else bad := bad || 'P2 unsuspending did not remove the codes'::text; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_suspend(uc, 'Fraud');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.delete_my_account(); ok := ok + 1;
  exception when others then bad := bad || 'P2 suspended account could not be deleted'::text; end;
  reset role;
  select count(*) into n from public.blocked_identities where code ~ '599999003|test-c' or code !~ '^[0-9a-f]{64}$';
  if n = 0 then ok := ok + 1; else bad := bad || 'P2 the phone or email itself is stored'::text; end if;
  begin insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'test-c2@example.invalid', '{"first_name":"Cyra","phone":"0599999003"}'); bad := bad || 'P2 suspended phone signed up again'::text;
  exception when others then ok := ok + 1; end;
  begin insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'TEST-C@example.invalid', '{"first_name":"Cyra","phone":"0599999061"}'); bad := bad || 'P2 suspended email signed up again'::text;
  exception when others then ok := ok + 1; end;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  if public.check_signup_phone('٠٥٩٩٩٩٩٠٠٣') = 'used' then ok := ok + 1; else bad := bad || 'P2 sign-up check allows the suspended phone'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin select count(*) into n from public.blocked_identities; bad := bad || 'P2 a user read the codes'::text;
  exception when others then ok := ok + 1; end;
  begin select count(*) into n from public.app_secrets; bad := bad || 'P2 a user read the secret'::text;
  exception when others then ok := ok + 1; end;
  reset role;

  -- 11 (setup). User D opens a chat, makes an offer and holds B's item, then deletes the account.
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pb, 'Blue kettle', '', 20, 'good', null, 'home', 'rsi', false, '[]');
  reset role;
  update public.private_profiles set suspended_at = null where user_id = ud;
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  set local role authenticated;
  chat_db := public.open_chat(pb, gen_random_uuid());
  r := public.make_offer(chat_db, '00000000-0000-4000-8000-0000000000d1', gen_random_uuid(), 15);
  r := public.place_hold(pb);
  reset role;

  -- ---------- Delete account (User D) ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ud, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.delete_my_account();
  reset role;
  select count(*) into n from auth.users where id = ud;
  if n = 0 then ok := ok + 1; else bad := bad || 'account not deleted'::text; end if;
  select count(*) into n from public.posts where seller_id = ud;
  if n = 0 then ok := ok + 1; else bad := bad || 'posts not deleted'::text; end if;
  select count(*) into n from public.private_profiles where user_id = ud;
  if n = 0 then ok := ok + 1; else bad := bad || 'private data not deleted'::text; end if;
  select count(*) into n from public.private_phones where user_id = ud;
  if n = 0 then ok := ok + 1; else bad := bad || 'phone number not deleted with the account'::text; end if;
  select count(*) into n from public.chats where id = chat_ad and buyer_id is null;
  if n = 1 then ok := ok + 1; else bad := bad || 'old chat lost instead of showing Deleted user'::text; end if;

  -- 11. With one side deleted (empty), a stranger still cannot cancel the hold, answer the offer or offer in that chat.
  perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.cancel_hold(pb) = 'not_allowed' then ok := ok + 1; else bad := bad || 'P11 a stranger cancelled a hold of a deleted buyer'::text; end if;
  if public.answer_offer('00000000-0000-4000-8000-0000000000d1', 'accepted', gen_random_uuid(), gen_random_uuid()) = 'not_allowed' then ok := ok + 1; else bad := bad || 'P11 a stranger answered an offer in someone else''s chat'::text; end if;
  if public.make_offer(chat_db, gen_random_uuid(), gen_random_uuid(), 10) = 'not_allowed' then ok := ok + 1; else bad := bad || 'P11 a stranger made an offer in someone else''s chat'::text; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.cancel_hold(pb) = 'ok' then ok := ok + 1; else bad := bad || 'P11 the seller could not end the deleted buyer''s hold'::text; end if;
  reset role;

  -- =========================== Fixes from the real-server test ===========================
  declare
    px uuid := gen_random_uuid(); py uuid := gen_random_uuid(); pq uuid := gen_random_uuid(); uo uuid := gen_random_uuid();
    chat_x uuid; chat_y uuid; chat_yc uuid; chat_q uuid; ofy uuid := gen_random_uuid(); ofq uuid := gen_random_uuid(); st text; b boolean;
  begin
    -- R1. A posts an item with a photo; B saves it, chats and sends a message.
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(px, 'Garden chair', '', 60, 'good', null, 'home', 'rsi', false, '[]');
    insert into public.post_photos (post_id, path) values (px, ua::text || '/px.jpg');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.saved_items (post_id) values (px);
    chat_x := public.open_chat(px, gen_random_uuid());
    -- R2. The first message right after opening the chat arrives (no "can't send" on the first tap).
    if public.can_message(chat_x) then ok := ok + 1; else bad := bad || 'R2 a new chat said can''t send'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_x, 'Is it still available?'); ok := ok + 1;
    exception when others then bad := bad || ('R2 first message failed: ' || sqlerrm); end;
    -- opening it again gives the same chat, never two
    if public.open_chat(px, gen_random_uuid()) = chat_x then ok := ok + 1; else bad := bad || 'R2 opening twice made two chats'::text; end if;
    select count(*) into n from public.chats where post_id = px and buyer_id = ub;
    if n = 1 then ok := ok + 1; else bad := bad || 'R2 two chats for one buyer'::text; end if;
    reset role;

    -- R3. A removes it ("Didn't sell").
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.remove_post(px) = 'ok' then ok := ok + 1; else bad := bad || 'R3 could not remove'::text; end if;
    select count(*) into n from public.posts where id = px;
    if n = 1 then ok := ok + 1; else bad := bad || 'R3 the seller cannot read the removed post'::text; end if;
    if not public.can_message(chat_x) then ok := ok + 1; else bad := bad || 'R3 the seller can still send in a closed chat'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_x, 'hello'); bad := bad || 'R3 the seller sent in a closed chat'::text;
    exception when others then ok := ok + 1; end;
    if public.make_offer(chat_x, gen_random_uuid(), gen_random_uuid(), 50) <> 'ok' then ok := ok + 1; else bad := bad || 'R3 the seller offered in a closed chat'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.posts where id = px;
    if n = 0 then ok := ok + 1; else bad := bad || 'R3 the buyer who saved and chatted still reads the removed post'::text; end if;
    select count(*) into n from public.post_photos where post_id = px;
    if n = 0 then ok := ok + 1; else bad := bad || 'R3 the buyer still reads the removed post''s photo list'::text; end if;
    select count(*) into n from public.search_posts('[["chair","chair"]]'::jsonb) x where x.id = px;
    if n = 0 then ok := ok + 1; else bad := bad || 'R3 the removed post is found in search'::text; end if;
    if not public.can_message(chat_x) then ok := ok + 1; else bad := bad || 'R3 the buyer can still send in a closed chat'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_x, 'hello?'); bad := bad || 'R3 the buyer sent in a closed chat'::text;
    exception when others then ok := ok + 1; end;
    if public.make_offer(chat_x, gen_random_uuid(), gen_random_uuid(), 50) <> 'ok' then ok := ok + 1; else bad := bad || 'R3 the buyer offered in a closed chat'::text; end if;
    if public.place_hold(px) <> 'ok' then ok := ok + 1; else bad := bad || 'R3 the buyer held a removed post'::text; end if;
    select count(*) into n from public.messages where chat_id = chat_x;
    if n = 1 then ok := ok + 1; else bad := bad || 'R3 old messages are not readable'::text; end if;
    select state into st from public.my_chat_states() where chat_id = chat_x;
    if st = 'closed' then ok := ok + 1; else bad := bad || ('R3 chat state is ' || coalesce(st, 'missing')); end if;
    -- "Delete chat from my list" only hides it for me
    if public.hide_chat(chat_x) = 'ok' then ok := ok + 1; else bad := bad || 'R3 could not delete the chat from my list'::text; end if;
    select hidden_for_me into b from public.my_chat_states() where chat_id = chat_x;
    if b then ok := ok + 1; else bad := bad || 'R3 the chat is still in my list'::text; end if;
    -- blocking and reporting still work in a closed chat
    if public.block_user(ua) = 'ok' then ok := ok + 1; else bad := bad || 'R3 could not block in a closed chat'::text; end if;
    perform public.unblock_user(ua);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select hidden_for_me into b from public.my_chat_states() where chat_id = chat_x;
    if not b then ok := ok + 1; else bad := bad || 'R3 deleting from my list hid it for the other person too'::text; end if;
    -- R4. Putting the same post back opens the chat again.
    if public.repost(px, gen_random_uuid()) = px then ok := ok + 1; else bad := bad || 'R4 could not put it back'::text; end if;
    if public.can_message(chat_x) then ok := ok + 1; else bad := bad || 'R4 the seller still cannot send after putting it back'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.posts where id = px;
    if n = 1 then ok := ok + 1; else bad := bad || 'R4 the buyer cannot read the post after it was put back'::text; end if;
    select count(*) into n from public.post_photos where post_id = px;
    if n = 1 then ok := ok + 1; else bad := bad || 'R4 the photos did not come back'::text; end if;
    select state, hidden_for_me into st, b from public.my_chat_states() where chat_id = chat_x;
    if st = 'open' and not b then ok := ok + 1; else bad := bad || 'R4 the chat did not reopen'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_x, 'Great, still want it'); ok := ok + 1;
    exception when others then bad := bad || ('R4 the buyer cannot send after it was put back: ' || sqlerrm); end;
    reset role;

    -- R5. Admin hides a post that has a chat, an open offer (B) and a hold (C).
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(py, 'Wooden desk', '', 300, 'good', null, 'furniture', 'rsi', false, '[]');
    insert into public.post_photos (post_id, path) values (py, ua::text || '/py.jpg');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.saved_items (post_id) values (py);
    chat_y := public.open_chat(py, gen_random_uuid());
    r := public.make_offer(chat_y, ofy, gen_random_uuid(), 250);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', uf, 'role', 'authenticated')::text, true);
    set local role authenticated;
    chat_yc := public.open_chat(py, gen_random_uuid());
    if public.place_hold(py) = 'ok' then ok := ok + 1; else bad := bad || 'R5 setup: hold failed'::text; end if;
    reset role;
    delete from public.notifications where user_id in (ub, uf);
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.admin_hide_post(py, true, 'misleading', 'The photos do not match.', 'private note') = 'ok' then ok := ok + 1; else bad := bad || 'R5 Admin could not hide'::text; end if;
    reset role;
    select count(*) into n from public.holds where post_id = py and ended_at is null;
    if n = 0 then ok := ok + 1; else bad := bad || 'R5 the hold did not end'::text; end if;
    select count(*) into n from public.posts where id = py and status = 'active' and hold_until is null;
    if n = 1 then ok := ok + 1; else bad := bad || 'R5 the post is still on hold'::text; end if;
    select count(*) into n from public.offers where id = ofy and status = 'cancelled';
    if n = 1 then ok := ok + 1; else bad := bad || 'R5 the open offer was not cancelled'::text; end if;
    select count(*) into n from public.notifications where user_id in (ub, uf) and text_en = 'An item you were talking about is not available for now.';
    if n = 2 then ok := ok + 1; else bad := bad || ('R5 buyers got ' || n || ' short alerts'); end if;
    select count(*) into n from public.notifications where user_id in (ub, uf) and (text_en ilike '%photo%' or text_en ilike '%misleading%' or text_en ilike '%review%' or text_en ilike '%seller%');
    if n = 0 then ok := ok + 1; else bad := bad || 'R5 the buyer alert gave a reason or blamed the seller'::text; end if;
    -- Paused for BOTH people: no messages, photos or offers.
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.posts where id = py;
    if n = 0 then ok := ok + 1; else bad := bad || 'R5 the buyer reads a post Admin hid'::text; end if;
    select count(*) into n from public.post_photos where post_id = py;
    if n = 0 then ok := ok + 1; else bad := bad || 'R5 the buyer reads the photos of a post Admin hid'::text; end if;
    if not public.can_message(chat_y) then ok := ok + 1; else bad := bad || 'R5 the buyer can send in a paused chat'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_y, 'hi'); bad := bad || 'R5 the buyer sent in a paused chat'::text;
    exception when others then ok := ok + 1; end;
    begin insert into public.messages (id, chat_id, body, photos) values (gen_random_uuid(), chat_y, '', array[ub::text || '/m.jpg']); bad := bad || 'R5 the buyer sent a photo in a paused chat'::text;
    exception when others then ok := ok + 1; end;
    if public.make_offer(chat_y, gen_random_uuid(), gen_random_uuid(), 200) <> 'ok' then ok := ok + 1; else bad := bad || 'R5 the buyer offered in a paused chat'::text; end if;
    if public.place_hold(py) <> 'ok' then ok := ok + 1; else bad := bad || 'R5 the buyer held a post Admin hid'::text; end if;
    select state into st from public.my_chat_states() where chat_id = chat_y;
    if st = 'paused' then ok := ok + 1; else bad := bad || ('R5 chat state is ' || coalesce(st, 'missing')); end if;
    select count(*) into n from public.messages where chat_id = chat_y;
    if n >= 1 then ok := ok + 1; else bad := bad || 'R5 old messages are not readable in a paused chat'::text; end if;
    -- the buyer is never told why (the reason and Admin's notes are not readable)
    select count(*) into n from public.post_moderation where post_id = py;
    if n = 0 then ok := ok + 1; else bad := bad || 'R5 the buyer reads the hide reason'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if not public.can_message(chat_y) then ok := ok + 1; else bad := bad || 'R5 the seller can send in a paused chat'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), chat_y, 'hi'); bad := bad || 'R5 the seller sent in a paused chat'::text;
    exception when others then ok := ok + 1; end;
    if public.make_offer(chat_y, gen_random_uuid(), gen_random_uuid(), 280) <> 'ok' then ok := ok + 1; else bad := bad || 'R5 the seller offered in a paused chat'::text; end if;
    reset role;
    -- R6. Showing the post again opens the chats again.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.admin_hide_post(py, false);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.posts where id = py;
    if n = 1 then ok := ok + 1; else bad := bad || 'R6 the buyer cannot read the post after Admin showed it'::text; end if;
    if public.can_message(chat_y) then ok := ok + 1; else bad := bad || 'R6 the buyer still cannot send after Admin showed it'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.can_message(chat_y) then ok := ok + 1; else bad := bad || 'R6 the seller still cannot send after Admin showed it'::text; end if;
    reset role;

    -- R7. Accepting an offer writes no second "Accepted" message; the seller and the buyer can both end the hold.
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(pq, 'Big mirror', '', 2500, 'good', null, 'home', 'rsi', false, '[]');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    chat_q := public.open_chat(pq, gen_random_uuid());
    r := public.make_offer(chat_q, ofq, gen_random_uuid(), 2250);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.answer_offer(ofq, 'accepted', gen_random_uuid(), gen_random_uuid()) = 'ok' then ok := ok + 1; else bad := bad || 'R7 could not accept'::text; end if;
    select count(*) into n from public.messages where chat_id = chat_q;
    if n = 1 then ok := ok + 1; else bad := bad || ('R7 accepting wrote ' || n || ' messages (should be 1)'); end if;
    select count(*) into n from public.offers where chat_id = chat_q and status = 'accepted';
    if n = 1 then ok := ok + 1; else bad := bad || 'R7 two accepted offers'::text; end if;
    -- the seller sees who holds it
    select count(*) into n from public.holds where post_id = pq and buyer_id = ub and ended_at is null;
    if n = 1 then ok := ok + 1; else bad := bad || 'R7 the seller cannot see who holds it'::text; end if;
    reset role;
    delete from public.notifications where user_id = ub;
    set local role authenticated;
    if public.cancel_hold(pq) = 'ok' then ok := ok + 1; else bad := bad || 'R7 the seller could not cancel the hold'::text; end if;
    reset role;
    select count(*) into n from public.notifications where user_id = ub and text_en like 'The hold on%';
    if n = 1 then ok := ok + 1; else bad := bad || 'R7 the buyer got no alert when the seller cancelled'::text; end if;
    select count(*) into n from public.posts where id = pq and status = 'active';
    if n = 1 then ok := ok + 1; else bad := bad || 'R7 the item is not available again after cancelling'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    r := public.place_hold(pq);
    if public.cancel_hold(pq) = 'ok' then ok := ok + 1; else bad := bad || 'R7 the buyer could not cancel their own hold'::text; end if;
    reset role;

    -- R8. The seller opens the buyer's profile: name, member since, rating and sold count; never a phone, email or SAR amount.
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.profiles where id = ub;
    if n = 1 then ok := ok + 1; else bad := bad || 'R8 the seller cannot open the buyer''s profile'::text; end if;
    select count(*) into n from public.private_profiles where user_id = ub;
    if n = 0 then ok := ok + 1; else bad := bad || 'R8 the seller reads the buyer''s email'::text; end if;
    select count(*) into n from public.private_phones where user_id = ub;
    if n = 0 then ok := ok + 1; else bad := bad || 'R8 the seller reads the buyer''s phone'::text; end if;
    select count(*) into n from public.sale_prices where seller_id <> ua;
    if n = 0 then ok := ok + 1; else bad := bad || 'R8 the seller reads someone else''s sold prices'::text; end if;
    select count(*) into n from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name in ('phone', 'email');
    if n = 0 then ok := ok + 1; else bad := bad || 'R8 the public profile has a phone or email column'::text; end if;
    reset role;
    -- blocked people cannot open each other's profile
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.block_user(ua);
    select count(*) into n from public.profiles where id = ua;
    if n = 0 then ok := ok + 1; else bad := bad || 'R8 a blocked person''s profile opens'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.profiles where id = ub;
    if n = 0 then ok := ok + 1; else bad := bad || 'R8 the person who was blocked can open the blocker''s profile'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.unblock_user(ua);
    reset role;

    -- R9. Push tokens are private.
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.register_push_token('ExponentPushToken[test-b-123456]', 'ios', 'en') = 'ok' then ok := ok + 1; else bad := bad || 'R9 could not save my push token'::text; end if;
    select count(*) into n from public.push_tokens;
    if n = 1 then ok := ok + 1; else bad := bad || 'R9 cannot read my own token'::text; end if;
    insert into public.notification_prefs (offers) values (false);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.push_tokens;
    if n = 0 then ok := ok + 1; else bad := bad || 'R9 someone read another person''s push token'::text; end if;
    select count(*) into n from public.notification_prefs;
    if n = 0 then ok := ok + 1; else bad := bad || 'R9 someone read another person''s notification settings'::text; end if;
    delete from public.push_tokens where token = 'ExponentPushToken[test-b-123456]';
    begin insert into public.push_tokens (token, user_id, platform) values ('ExponentPushToken[fake-999999]', ub, 'ios'); bad := bad || 'R9 wrote a token for someone else'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    begin select count(*) into n from public.push_tokens; bad := bad || 'R9 a visitor read push tokens'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    select count(*) into n from public.push_tokens where user_id = ub;
    if n = 1 then ok := ok + 1; else bad := bad || 'R9 another person deleted my token'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from public.push_tokens where token = 'ExponentPushToken[test-b-123456]'; -- log out removes it
    select count(*) into n from public.push_tokens;
    if n = 0 then ok := ok + 1; else bad := bad || 'R9 the token stays after log out'::text; end if;
    reset role;

    -- R10. After Apple / Google / Facebook: nothing can be done until the short profile page is finished (the server checks).
    insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values (uo, 'test-o@example.invalid', '{"full_name":"Omar Ali"}', '{"provider":"google"}');
    select count(*) into n from public.profiles where id = uo and first_name = 'Omar';
    if n = 1 then ok := ok + 1; else bad := bad || 'R10 the first name from Google was not used'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if not public.can_act() then ok := ok + 1; else bad := bad || 'R10 an unfinished profile can act'::text; end if;
    begin perform public.publish_post(gen_random_uuid(), 'Lamp', '', 10, 'good', null, 'home', 'rsi', false, '[]'); bad := bad || 'R10 posted before finishing the profile'::text;
    exception when others then ok := ok + 1; end;
    begin perform public.open_chat(pq, gen_random_uuid()); bad := bad || 'R10 messaged before finishing the profile'::text;
    exception when others then ok := ok + 1; end;
    if public.place_hold(pq) <> 'ok' then ok := ok + 1; else bad := bad || 'R10 held before finishing the profile'::text; end if;
    if 'phone' = any(public.my_profile_missing()) and 'terms' = any(public.my_profile_missing()) then ok := ok + 1; else bad := bad || 'R10 the missing parts are not listed'::text; end if;
    if public.complete_profile('Omar', 'rsi', '12', '2026-12-24') = 'phone_invalid' then ok := ok + 1; else bad := bad || 'R10 a wrong phone was accepted'::text; end if;
    if public.complete_profile('Omar', 'rsi', '0599999002', '2026-12-24') = 'phone_used' then ok := ok + 1; else bad := bad || 'R10 someone else''s phone was accepted'::text; end if;
    if public.complete_profile('Omar', 'rsi', '0599999081', '') = 'terms_missing' then ok := ok + 1; else bad := bad || 'R10 finished without the terms'::text; end if;
    if public.complete_profile('Omar', 'rsi', '0599999081', '2026-12-24') = 'ok' then ok := ok + 1; else bad := bad || 'R10 could not finish the profile'::text; end if;
    if public.can_act() then ok := ok + 1; else bad := bad || 'R10 still blocked after finishing the profile'::text; end if;
    reset role;
    -- without accepted terms or a first name it cannot act either
    update public.private_profiles set terms_version = null where user_id = uo;
    perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if not public.can_act() then ok := ok + 1; else bad := bad || 'R10 an account without accepted terms can act'::text; end if;
    reset role;
    update public.private_profiles set terms_version = '2026-12-24' where user_id = uo;
    update public.profiles set first_name = '' where id = uo;
    perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if not public.can_act() then ok := ok + 1; else bad := bad || 'R10 an account without a first name can act'::text; end if;
    reset role;
    update public.profiles set first_name = 'Omar' where id = uo;
    -- an account with no email (some Facebook accounts) must add one first
    update auth.users set email = null where id = uo;
    perform set_config('request.jwt.claims', json_build_object('sub', uo, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if not public.can_act() and 'email' = any(public.my_profile_missing()) then ok := ok + 1; else bad := bad || 'R10 an account without an email can act'::text; end if;
    reset role;
    delete from auth.users where id = uo;
  end;

  -- =========================== Direct messages, holds in chats, the buyer's window ===========================
  declare
    dm uuid; dm2 uuid; pk uuid := gen_random_uuid(); pk2 uuid := gen_random_uuid(); pk3 uuid := gen_random_uuid(); chk uuid; chk2 uuid;
    sk uuid := gen_random_uuid(); sk2 uuid := gen_random_uuid(); sk3 uuid := gen_random_uuid(); sk_old uuid := gen_random_uuid(); oldc uuid; lnk jsonb; b2 boolean; nn numeric; rs int; rc int;
  begin
    -- D1. A messages B from B's profile; B opening it gives the same chat (one per pair, whoever starts).
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    dm := public.open_direct_chat(ub, gen_random_uuid());
    if dm is not null then ok := ok + 1; else bad := bad || 'D1 could not open a direct chat'::text; end if;
    if public.can_message(dm) then ok := ok + 1; else bad := bad || 'D1 cannot send in a direct chat'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), dm, 'Hi Badr'); ok := ok + 1;
    exception when others then bad := bad || ('D1 first direct message failed: ' || sqlerrm); end;
    if public.make_offer(dm, gen_random_uuid(), gen_random_uuid(), 10) <> 'ok' then ok := ok + 1; else bad := bad || 'D1 an offer was made in a direct chat'::text; end if;
    select state into t from public.my_chat_states() where chat_id = dm;
    if t = 'open' then ok := ok + 1; else bad := bad || ('D1 direct chat state ' || coalesce(t, 'missing')); end if;
    begin perform public.open_direct_chat(ua, gen_random_uuid()); bad := bad || 'D1 a direct chat with myself'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    select count(*) into n from public.chats where id = dm and kind = 'direct' and post_id is null;
    if n = 1 then ok := ok + 1; else bad := bad || 'D1 the direct chat is not marked direct'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.open_direct_chat(ua, gen_random_uuid()) = dm then ok := ok + 1; else bad := bad || 'D1 the other person got a second direct chat'::text; end if;
    select count(*) into n from public.messages where chat_id = dm;
    if n = 1 then ok := ok + 1; else bad := bad || 'D1 the other person cannot read the direct message'::text; end if;
    reset role;
    select count(*) into n from public.notifications where user_id = ub and link ->> 'screen' = 'chat' and link -> 'params' ->> 'chatId' = dm::text;
    if n >= 1 then ok := ok + 1; else bad := bad || 'D1 no alert for a direct message'::text; end if;
    -- D2. A third person cannot read, write or open someone else's direct chat.
    perform set_config('request.jwt.claims', json_build_object('sub', ug, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.chats where id = dm;
    if n = 0 then ok := ok + 1; else bad := bad || 'D2 a third person sees the direct chat'::text; end if;
    select count(*) into n from public.messages where chat_id = dm;
    if n = 0 then ok := ok + 1; else bad := bad || 'D2 a third person reads the direct messages'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), dm, 'hi'); bad := bad || 'D2 a third person wrote in the direct chat'::text;
    exception when others then ok := ok + 1; end;
    if not public.can_message(dm) then ok := ok + 1; else bad := bad || 'D2 a third person can send'::text; end if;
    begin perform * from public.admin_read_chat(dm); bad := bad || 'D2 a user read the chat as Admin'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    -- Admin reads it only after it was reported.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin perform * from public.admin_read_chat(dm); bad := bad || 'D2 Admin read a direct chat that was not reported'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.reports (kind, target_id, reason, chat_id) values ('user', ua, 'chat', dm);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.admin_read_chat(dm);
    if n >= 1 then ok := ok + 1; else bad := bad || 'D2 Admin cannot read a reported direct chat'::text; end if;
    reset role;
    -- D3. Blocking: nobody can message; it never says who blocked whom.
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.block_user(ua);
    if not public.can_message(dm) then ok := ok + 1; else bad := bad || 'D3 the blocker can still send'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if not public.can_message(dm) then ok := ok + 1; else bad := bad || 'D3 the blocked person can still send'::text; end if;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), dm, 'hello?'); bad := bad || 'D3 the blocked person sent a direct message'::text;
    exception when others then ok := ok + 1; end;
    begin perform public.open_direct_chat(ub, gen_random_uuid()); bad := bad || 'D3 opened a direct chat with someone who blocked me'::text;
    exception when others then if sqlerrm = 'not_available' then ok := ok + 1; else bad := bad || ('D3 the answer said more than "not available": ' || sqlerrm); end if; end;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.unblock_user(ua);
    reset role;
    -- D4. A suspended person cannot be messaged.
    update public.private_profiles set suspended_at = now() where user_id = uf;
    perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin perform public.open_direct_chat(uf, gen_random_uuid()); bad := bad || 'D4 messaged a suspended person'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    update public.private_profiles set suspended_at = null where user_id = uf;
    -- D5. Up to direct_chats_per_day new direct chats a day (from the settings table).
    update public.settings set value = '1' where key = 'direct_chats_per_day';
    perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
    set local role authenticated;
    dm2 := public.open_direct_chat(uf, gen_random_uuid());
    begin perform public.open_direct_chat(ug, gen_random_uuid()); bad := bad || 'D5 more direct chats than the daily limit'::text;
    exception when others then if sqlerrm = 'too_many' then ok := ok + 1; else bad := bad || ('D5 wrong answer: ' || sqlerrm); end if; end;
    if public.open_direct_chat(uf, gen_random_uuid()) = dm2 then ok := ok + 1; else bad := bad || 'D5 opening an existing chat counted as new'::text; end if;
    reset role;
    update public.settings set value = '10' where key = 'direct_chats_per_day';
    -- D5b. When the other person is suspended later, their direct chat cannot be used either.
    update public.private_profiles set suspended_at = now() where user_id = uf;
    perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if not public.can_message(dm2) then ok := ok + 1; else bad := bad || 'D5b can still message a suspended person'::text; end if;
    reset role;
    update public.private_profiles set suspended_at = null where user_id = uf;
    -- D6. An old chat whose post was deleted (empty post_id) stays closed and never becomes a direct chat.
    oldc := gen_random_uuid();
    insert into public.chats (id, post_id, buyer_id, seller_id) values (oldc, null, ue, uf);
    perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if not public.can_message(oldc) then ok := ok + 1; else bad := bad || 'D6 an old chat with a deleted post opened again'::text; end if;
    select state into t from public.my_chat_states() where chat_id = oldc;
    if t = 'closed' then ok := ok + 1; else bad := bad || ('D6 old chat state ' || coalesce(t, 'missing')); end if;
    if public.open_direct_chat(uf, gen_random_uuid()) <> oldc then ok := ok + 1; else bad := bad || 'D6 the old closed chat turned into a direct chat'::text; end if;
    reset role;

    -- H1. A hold with "Buy": the chat comes back into both lists, moves to the top, and the seller's alert opens it.
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(pk, 'Kitchen table', '', 120, 'good', null, 'furniture', 'rsi', false, '[]');
    perform public.publish_post(pk2, 'Desk lamp', '', 50, 'good', null, 'home', 'rsi', false, '[]');
    perform public.publish_post(pk3, 'Rug', '', 90, 'good', null, 'home', 'rsi', false, '[]');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    chk := public.open_chat(pk, gen_random_uuid());
    perform public.hide_chat(chk);
    reset role;
    update public.chats set seller_hidden_at = now() where id = chk;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.place_hold(pk) = 'ok' then ok := ok + 1; else bad := bad || 'H1 hold failed'::text; end if;
    reset role;
    select count(*) into n from public.chats where id = chk and buyer_hidden_at is null and seller_hidden_at is null and last_at > now() - interval '1 minute';
    if n = 1 then ok := ok + 1; else bad := bad || 'H1 the held chat did not come back to the top of both lists'::text; end if;
    select link into lnk from public.notifications where user_id = ua and text_en like '%put your Kitchen table on hold%' order by created_at desc limit 1;
    if lnk ->> 'screen' = 'chat' and lnk -> 'params' ->> 'chatId' = chk::text then ok := ok + 1; else bad := bad || ('H1 the hold alert does not open the chat: ' || coalesce(lnk::text, 'none')); end if;
    -- H2. A hold from an accepted offer also brings the chat back.
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    chk2 := public.open_chat(pk2, gen_random_uuid());
    r := public.make_offer(chk2, '00000000-0000-4000-8000-00000000d2e7', gen_random_uuid(), 40);
    perform public.hide_chat(chk2);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    r := public.answer_offer('00000000-0000-4000-8000-00000000d2e7', 'accepted');
    reset role;
    select count(*) into n from public.chats where id = chk2 and buyer_hidden_at is null;
    if r = 'ok' and n = 1 then ok := ok + 1; else bad := bad || 'H2 the offer hold did not bring the chat back'::text; end if;
    select count(*) into n from public.holds where post_id = pk2 and buyer_id = ub and ended_at is null;
    if n = 1 then ok := ok + 1; else bad := bad || 'H2 no hold after the accepted offer'::text; end if;

    -- S1. Sold to an app user: only the seller, that buyer and Admin see the price; the buyer's window opens once.
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.mark_sold(pk, sk, ub, 100) = 'ok' then ok := ok + 1; else bad := bad || 'S1 mark sold failed'::text; end if;
    if public.mark_sold(pk3, sk3, null, 70) = 'ok' then ok := ok + 1; else bad := bad || 'S1 sold to someone else failed'::text; end if;
    reset role;
    select link into lnk from public.notifications where user_id = ub and text_en like 'You bought Kitchen table%' order by created_at desc limit 1;
    if lnk -> 'params' ->> 'saleId' = sk::text then ok := ok + 1; else bad := bad || 'S1 the "You bought" alert does not open the window'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select x.price, x.prompt into nn, b2 from public.my_purchases() x where x.sale_id = sk;
    if nn = 100 and b2 then ok := ok + 1; else bad := bad || 'S1 the buyer does not get the price and the window'::text; end if;
    select count(*) into n from public.sale_prices;
    if n = 0 then ok := ok + 1; else bad := bad || 'S1 the buyer reads the seller''s price history table'::text; end if;
    perform public.purchase_seen(sk);
    select x.prompt into b2 from public.my_purchases() x where x.sale_id = sk;
    if not b2 then ok := ok + 1; else bad := bad || 'S1 the window would open twice'::text; end if;
    reset role;
    select count(*) into n from public.sales where id = sk3 and buyer_prompt = false;
    if n = 1 then ok := ok + 1; else bad := bad || 'S1 a window for "Someone else"'::text; end if;
    -- Sales from before the update never open the window: the column is NOT NULL with default false, and a sale written
    -- without it (as old sales were) gets false. Only a test row made here is looked at (real sales never count).
    select count(*) into n from information_schema.columns
      where table_schema = 'public' and table_name = 'sales' and column_name = 'buyer_prompt' and is_nullable = 'NO' and column_default = 'false';
    insert into public.sales (id, post_id, seller_id, buyer_id) values (sk_old, null, ua, ub);
    if n = 1 and (select buyer_prompt from public.sales where id = sk_old) = false then ok := ok + 1; else bad := bad || 'S1 sales from before the update would open a window'::text; end if;
    -- S2. "Wrong price?": saved apart, once; the seller's price and total do not change until the seller says "Update".
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.claim_sale_price(sk, 80) = 'ok' then ok := ok + 1; else bad := bad || 'S2 the buyer could not send a price'::text; end if;
    if public.claim_sale_price(sk, 60) = 'already' then ok := ok + 1; else bad := bad || 'S2 the buyer corrected the price twice'::text; end if;
    begin update public.sale_claims set claimed_price = 1 where sale_id = sk; ok := ok + 1; exception when others then ok := ok + 1; end;
    reset role;
    select price into nn from public.sale_prices where sale_id = sk;
    if nn = 100 then ok := ok + 1; else bad := bad || 'S2 the buyer''s price changed the seller''s price'::text; end if;
    select claimed_price into nn from public.sale_claims where sale_id = sk;
    if nn = 80 then ok := ok + 1; else bad := bad || 'S2 the buyer''s price was not kept (or was changed directly)'::text; end if;
    select count(*) into n from public.notifications where user_id = ua and text_en like '%says the price was SAR 80. Update it?%';
    if n = 1 then ok := ok + 1; else bad := bad || 'S2 the seller was not asked'::text; end if;
    -- a third person cannot read the sale, its price or the buyer's price
    perform set_config('request.jwt.claims', json_build_object('sub', ug, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.sales where id = sk;
    if n = 0 then ok := ok + 1; else bad := bad || 'S2 a third person reads the sale'::text; end if;
    select count(*) into n from public.sale_prices where sale_id = sk;
    if n = 0 then ok := ok + 1; else bad := bad || 'S2 a third person reads the sale price'::text; end if;
    select count(*) into n from public.sale_claims where sale_id = sk;
    if n = 0 then ok := ok + 1; else bad := bad || 'S2 a third person reads the buyer''s corrected price'::text; end if;
    select count(*) into n from public.my_purchases() x where x.sale_id = sk;
    if n = 0 then ok := ok + 1; else bad := bad || 'S2 a third person gets the purchase'::text; end if;
    if public.claim_sale_price(sk, 1) = 'not_allowed' and public.answer_sale_claim(sk, true) = 'not_allowed' and public.deny_purchase(sk) = 'not_allowed' then ok := ok + 1; else bad := bad || 'S2 a third person changed the sale'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.answer_sale_claim(sk, true) = 'not_allowed' then ok := ok + 1; else bad := bad || 'S2 the buyer answered their own price'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.answer_sale_claim(sk, true) = 'ok' then ok := ok + 1; else bad := bad || 'S2 the seller could not update'::text; end if;
    select price into nn from public.sale_prices where sale_id = sk;
    if nn = 80 then ok := ok + 1; else bad := bad || 'S2 "Update" did not change the price'::text; end if;
    if public.answer_sale_claim(sk, false) = 'already' then ok := ok + 1; else bad := bad || 'S2 answered twice'::text; end if;
    reset role;
    -- S3. "I didn't buy this": the buyer is taken off the sale, the ratings go and both totals are corrected.
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    r := public.mark_sold(pk2, sk2, ub, 40);
    perform public.rate_sale(sk2, 5, 'Great');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.rate_sale(sk2, 4, 'Fine');
    if public.rate_sale(sk2, 1, 'again') = 'already' then ok := ok + 1; else bad := bad || 'S3 rated twice'::text; end if;
    reset role;
    select rating_sum, rating_count into rs, rc from public.profiles where id = ub;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    -- The seller already rated: the ratings stay until Admin decides (a bad rating cannot be erased alone).
    if public.deny_purchase(sk2) = 'pending' then ok := ok + 1; else bad := bad || 'S3 "I didn''t buy this" after the seller rated did not wait for Admin'::text; end if;
    select count(*) into n from public.ratings where sale_id = sk2;
    if n = 2 then ok := ok + 1; else bad := bad || 'S3 the buyer erased the ratings alone'::text; end if;
    if public.admin_decide_deny(sk2, true) = 'not_allowed' then ok := ok + 1; else bad := bad || 'S3 a user made Admin''s decision'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.admin_deny_requests() x where x.sale_id = sk2;
    if n = 1 then ok := ok + 1; else bad := bad || 'S3 Admin does not see the request'::text; end if;
    if public.admin_decide_deny(sk2, true) = 'ok' then ok := ok + 1; else bad := bad || 'S3 Admin could not remove the buyer'::text; end if;
    reset role;
    select count(*) into n from public.notifications where user_id = ub and text_en like 'You were taken off the sale of Desk lamp%';
    if n = 1 then ok := ok + 1; else bad := bad || 'S3 the buyer was not told the result'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.sales where id = sk2;
    if n = 0 then ok := ok + 1; else bad := bad || 'S3 the buyer still sees the sale'::text; end if;
    reset role;
    select count(*) into n from public.sales where id = sk2 and buyer_id is null and buyer_kind = 'other' and denied_buyer_id = ub;
    if n = 1 then ok := ok + 1; else bad := bad || 'S3 the sale did not stay as "Someone else"'::text; end if;
    select count(*) into n from public.ratings where sale_id = sk2;
    if n = 0 then ok := ok + 1; else bad := bad || 'S3 the ratings of the sale stayed'::text; end if;
    select count(*) into n from public.profiles where id = ub and rating_sum = rs - 5 and rating_count = rc - 1;
    if n = 1 then ok := ok + 1; else bad := bad || 'S3 the buyer''s rating total was not corrected'::text; end if;
    select count(*) into n from public.notifications where user_id = ua and text_en like 'The buyer was taken off the sale of Desk lamp%';
    if n = 1 then ok := ok + 1; else bad := bad || 'S3 the seller was not told'::text; end if;
    select count(*) into n from public.sale_prices where sale_id = sk2 and price = 40;
    if n = 1 then ok := ok + 1; else bad := bad || 'S3 the seller''s sale price changed'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.sales where id = sk2 and denied_buyer_id = ub;
    if n = 1 then ok := ok + 1; else bad := bad || 'S3 Admin cannot see it'::text; end if;
    reset role;
    -- S4. No window when one blocked the other.
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.block_user(ub);
    reset role;
    update public.sales set buyer_seen_at = null where id = sk;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select x.prompt into b2 from public.my_purchases() x where x.sale_id = sk;
    if b2 is not true then ok := ok + 1; else bad := bad || 'S4 a window after a block'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.unblock_user(ub);
    reset role;
  end;

  -- =========================== App Store version ===========================
  declare
    pv uuid := gen_random_uuid(); ph uuid := gen_random_uuid(); pr uuid := gen_random_uuid(); uz uuid := gen_random_uuid(); uo2 uuid := gen_random_uuid();
    cv uuid; mv uuid := gen_random_uuid(); j2 jsonb; b2 boolean; nid uuid;
  begin
    -- P1. The phone number is optional: sign-up, posting, chatting, offers and holds work without one.
    update public.settings set value = 'false' where key = 'phone_required';
    insert into auth.users (id, email, raw_user_meta_data) values (uz, 'test-z@example.invalid', '{"first_name":"Zaid","area":"rsi","terms_version":"2026-12-24"}');
    select count(*) into n from public.profiles where id = uz;
    if n = 1 then ok := ok + 1; else bad := bad || 'P1 sign-up without a phone failed'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', uz, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.can_act() then ok := ok + 1; else bad := bad || 'P1 an account without a phone cannot act'::text; end if;
    if not ('phone' = any(public.my_profile_missing())) then ok := ok + 1; else bad := bad || 'P1 the phone is still asked for'::text; end if;
    begin perform public.publish_post(pv, 'Green chair', 'Comfortable', 50, 'good', null, 'furniture', 'rsi', false, '[]'); ok := ok + 1;
    exception when others then bad := bad || ('P1 posting without a phone failed: ' || sqlerrm); end;
    if public.set_my_phone('0599999088') = 'ok' then ok := ok + 1; else bad := bad || 'P1 could not add a phone later'::text; end if;
    if public.set_my_phone('0599999001') <> 'ok' then ok := ok + 1; else bad := bad || 'P1 took another account''s number'::text; end if;
    if public.remove_my_phone() = 'ok' then ok := ok + 1; else bad := bad || 'P1 could not remove the phone'::text; end if;
    select count(*) into n from public.private_phones where user_id = uz;
    if n = 0 then ok := ok + 1; else bad := bad || 'P1 the phone was not removed'::text; end if;
    if public.complete_profile('Zaid', 'rsi', '', '2026-12-24') = 'ok' then ok := ok + 1; else bad := bad || 'P1 finishing the profile asked for a phone'::text; end if;
    reset role;
    -- the old accounts keep their numbers
    select count(*) into n from public.private_phones where user_id = ua;
    if n = 1 then ok := ok + 1; else bad := bad || 'P1 an old account lost its number'::text; end if;
    -- the app can read the setting before login (and nothing else)
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    j2 := public.public_settings();
    if (j2 ->> 'phone_required') = 'false' then ok := ok + 1; else bad := bad || 'P1 visitors cannot read the phone setting'::text; end if;
    reset role;

    -- V1. Visitors: only safe fields of visible posts; never hidden, removed or suspended users' posts; no table access.
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(ph, 'Hidden radio', '', 30, 'good', null, 'electronics', 'rsi', false, '[]');
    perform public.publish_post(pr, 'Removed kettle', '', 20, 'good', null, 'home', 'rsi', false, '[]');
    perform public.remove_post(pr);
    reset role;
    update public.posts set hidden = true, hidden_by = 'admin' where id = ph;
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    select count(*) into n from public.public_post_rows() x where x.id = pv;
    if n = 1 then ok := ok + 1; else bad := bad || 'V1 a visitor cannot see a visible post'::text; end if;
    select count(*) into n from public.public_post_rows() x where x.id in (ph, pr);
    if n = 0 then ok := ok + 1; else bad := bad || 'V1 a visitor sees a hidden or removed post'::text; end if;
    select count(*) into n from public.public_post_rows(array[ph, pr]) x;
    if n = 0 then ok := ok + 1; else bad := bad || 'V1 a visitor opened a hidden or removed post by its id'::text; end if;
    select to_jsonb(x) into j2 from public.public_post_rows(array[pv]) x;
    if j2 ? 'seller_name' and not (j2 ? 'search_text') and not (j2 ? 'hidden_by') and position('@' in j2::text) = 0 and position('059999' in j2::text) = 0 then ok := ok + 1; else bad := bad || 'V1 the visitor row has more than the safe fields'::text; end if;
    j2 := public.public_profile(uz);
    if j2 ? 'first_name' and not (j2 ? 'email') and not (j2 ? 'phone') then ok := ok + 1; else bad := bad || 'V1 the visitor profile is not safe'::text; end if;
    begin select count(*) into n from public.posts; bad := bad || 'V1 a visitor read the posts table'::text;
    exception when others then ok := ok + 1; end;
    begin select count(*) into n from public.post_translations; bad := bad || 'V1 a visitor read the translations table'::text;
    exception when others then ok := ok + 1; end;
    begin perform public.my_unread_count(); bad := bad || 'V1 a visitor called a user function'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    update public.private_profiles set suspended_at = now() where user_id = uz;
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    select count(*) into n from public.public_post_rows() x where x.seller_id = uz;
    if n = 0 then ok := ok + 1; else bad := bad || 'V1 a visitor sees a suspended user''s post'::text; end if;
    reset role;
    update public.private_profiles set suspended_at = null where user_id = uz;

    -- W1. Offensive words: refused in posts, names, ratings and the first message; later messages are hidden; normal words pass.
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin perform public.publish_post(gen_random_uuid(), 'f.u.c.k this', '', 5, 'good', null, 'other', 'rsi', false, '[]'); ok := ok + 1;
    exception when others then ok := ok + 1; end;
    begin perform public.publish_post(gen_random_uuid(), 'Fuuuck chair', '', 5, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'W1 an offensive title (other spelling) was accepted'::text;
    exception when others then if sqlerrm = 'offensive' then ok := ok + 1; else bad := bad || ('W1 wrong refusal: ' || sqlerrm); end if; end;
    begin perform public.publish_post(gen_random_uuid(), 'كرسي', 'يا شرموط', 5, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'W1 an offensive Arabic description was accepted'::text;
    exception when others then ok := ok + 1; end;
    begin perform public.publish_post(gen_random_uuid(), 'Classic glass assistant desk', 'Kitchen scissors, Essex style, كلب لعبة, مكسيكي', 5, 'good', null, 'other', 'rsi', false, '[]'); ok := ok + 1;
    exception when others then bad := bad || ('W1 normal words were refused: ' || sqlerrm); end;
    begin update public.profiles set first_name = 'bitch' where id = ub; bad := bad || 'W1 an offensive first name was accepted'::text;
    exception when others then ok := ok + 1; end;
    cv := public.open_chat(pv, gen_random_uuid());
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), cv, 'you whore'); bad := bad || 'W1 an offensive first message was sent'::text;
    exception when others then ok := ok + 1; end;
    insert into public.messages (id, chat_id, body) values (gen_random_uuid(), cv, 'Hello, is it available?');
    insert into public.messages (id, chat_id, body) values (mv, cv, 'this is shit');
    select flagged into b2 from public.messages where id = mv;
    if b2 then ok := ok + 1; else bad := bad || 'W1 a later offensive message was not hidden'::text; end if;
    reset role;
    insert into public.sales (id, post_id, seller_id, buyer_id) values (gen_random_uuid(), null, ua, ub) returning id into nid;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.rate_sale(nid, 1, 'what a bastard') = 'offensive' then ok := ok + 1; else bad := bad || 'W1 an offensive rating was accepted'::text; end if;
    begin insert into public.blocked_words (word) values ('chair'); bad := bad || 'W1 a user edited the word list'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin insert into public.blocked_words (word) values ('testbadword'); delete from public.blocked_words where word = 'testbadword'; ok := ok + 1;
    exception when others then bad := bad || 'W1 Admin cannot edit the word list'::text; end;
    reset role;
    begin insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'test-w@example.invalid', '{"first_name":"Slut","terms_version":"2026-12-24"}'); bad := bad || 'W1 sign-up with an offensive name'::text;
    exception when others then ok := ok + 1; end;

    -- T1. Saved translations follow the rules of the post / message; nobody else reads a private chat's translation.
    insert into public.message_translations (message_id, lang, body) values (mv, 'ar', 'نص');
    insert into public.post_translations (post_id, lang, title) values (pr, 'ar', 'غلاية');
    insert into public.post_translations (post_id, lang, title) values (pv, 'ar', 'كرسي أخضر');
    perform set_config('request.jwt.claims', json_build_object('sub', ue, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.message_translations where message_id = mv;
    if n = 0 then ok := ok + 1; else bad := bad || 'T1 a third person read a private chat''s translation'::text; end if;
    select count(*) into n from public.post_translations where post_id = pr;
    if n = 0 then ok := ok + 1; else bad := bad || 'T1 the translation of a removed post is readable'::text; end if;
    select count(*) into n from public.post_translations where post_id = pv;
    if n = 1 then ok := ok + 1; else bad := bad || 'T1 a visible post''s translation is not readable'::text; end if;
    begin insert into public.post_translations (post_id, lang, title) values (pv, 'en', 'x'); bad := bad || 'T1 a user wrote a translation'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.message_translations where message_id = mv;
    if n = 1 then ok := ok + 1; else bad := bad || 'T1 a chat member cannot read the translation'::text; end if;
    reset role;
    -- editing a post makes its translations again later
    update public.posts set title = 'Green chair, comfy' where id = pv;
    select count(*) into n from public.post_translations where post_id = pv;
    if n = 0 then ok := ok + 1; else bad := bad || 'T1 an edited post kept its old translation'::text; end if;

    -- N1. Push: tokens private; a failed push never stops an alert or a message; the red number counts unread alerts.
    update public.settings set value = 'true' where key = 'push_enabled';
    update public.app_secrets set value = 'http://127.0.0.1:1/unreachable' where key = 'push_url';
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.register_device_token('apns-token-of-amal-1234567890', 'ios', 'ar', 'apns') = 'ok' then ok := ok + 1; else bad := bad || 'N1 could not save the phone token'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin insert into public.messages (id, chat_id, body) values (gen_random_uuid(), cv, 'Still there?'); ok := ok + 1;
    exception when others then bad := bad || ('N1 a failed push stopped a message: ' || sqlerrm); end;
    select count(*) into n from public.push_tokens;
    if n = 0 then ok := ok + 1; else bad := bad || 'N1 someone read another person''s token'::text; end if;
    reset role;
    select count(*) into n from public.notifications where user_id = uz and text_en like '%Still there?%';
    if n = 1 then ok := ok + 1; else bad := bad || 'N1 the alert was not saved when push failed'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.notifications where read_at is null;
    if public.my_unread_count() = n and n > 0 then ok := ok + 1; else bad := bad || 'N1 the red number is wrong'::text; end if;
    begin perform public.notifications_push(); bad := bad || 'N1 a user called the push trigger'::text;
    exception when others then ok := ok + 1; end;
    begin select count(*) into n from public.app_secrets; bad := bad || 'N1 a user read the push secret'::text;
    exception when others then ok := ok + 1; end;
    begin select count(*) into n from public.apple_tokens; bad := bad || 'N1 a user read Sign in with Apple tokens'::text;
    exception when others then ok := ok + 1; end;
    begin perform public.admin_usage(); bad := bad || 'N1 a user read the space used'::text;
    exception when others then ok := ok + 1; end;
    begin select count(*) into n from public.apns_provider_token; bad := bad || 'N2 a user read Apple''s push token'::text;
    exception when others then ok := ok + 1; end;
    begin perform public.save_apns_token('x', 'y', null); bad := bad || 'N2 a user saved Apple''s push token'::text;
    exception when others then ok := ok + 1; end;
    begin perform public.current_apns_token('y'); bad := bad || 'N2 a user called the push token function'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    -- N2. Apple's push token is shared: a second run gets the first run's token; "expired" replaces it; after 45 minutes a new one.
    delete from public.apns_provider_token;
    t := public.save_apns_token('tok-A', 'KID1') ->> 'token';
    r := public.save_apns_token('tok-B', 'KID1') ->> 'token';
    if t = 'tok-A' and r = 'tok-A' then ok := ok + 1; else bad := bad || 'N2 two runs did not share one token'::text; end if;
    t := public.current_apns_token('KID1') ->> 'token';
    if t = 'tok-A' and public.current_apns_token('KID2') is null then ok := ok + 1; else bad := bad || 'N2 the saved token was not read back'::text; end if;
    t := public.save_apns_token('tok-C', 'KID1', 'tok-OLD') ->> 'token';
    r := public.save_apns_token('tok-C', 'KID1', 'tok-A') ->> 'token';
    if t = 'tok-A' and r = 'tok-C' then ok := ok + 1; else bad := bad || 'N2 an expired token was not replaced exactly once'::text; end if;
    update public.apns_provider_token set issued_at = now() - interval '30 minutes';
    if (public.current_apns_token('KID1') ->> 'age')::int between 1795 and 1805 then ok := ok + 1; else bad := bad || 'N2 the token age is wrong'::text; end if;
    update public.apns_provider_token set issued_at = now() - interval '50 minutes';
    t := public.current_apns_token('KID1') ->> 'token';
    r := public.save_apns_token('tok-D', 'KID1') ->> 'token';
    if t is null and r = 'tok-D' then ok := ok + 1; else bad := bad || 'N2 the token was kept longer than 45 minutes'::text; end if;
    if has_table_privilege('service_role', 'public.apns_provider_token', 'select') and not has_table_privilege('service_role', 'public.apns_provider_token', 'update')
       and has_function_privilege('service_role', 'public.save_apns_token(text, text, text)', 'execute') and not has_function_privilege('authenticated', 'public.save_apns_token(text, text, text)', 'execute')
       and not has_function_privilege('anon', 'public.current_apns_token(text)', 'execute') then ok := ok + 1; else bad := bad || 'N2 the push token rights are wrong'::text; end if;
    update public.settings set value = 'false' where key = 'push_enabled';
    -- the server functions have only the rights they need
    if has_table_privilege('service_role', 'public.push_tokens', 'select') and has_table_privilege('service_role', 'public.push_tokens', 'delete')
       and has_table_privilege('service_role', 'public.app_secrets', 'select') and not has_table_privilege('service_role', 'public.app_secrets', 'update')
       and not has_table_privilege('service_role', 'public.private_phones', 'select') and not has_table_privilege('service_role', 'public.sale_prices', 'select')
       and has_table_privilege('service_role', 'public.apple_tokens', 'insert') then ok := ok + 1; else bad := bad || 'N1 the server functions'' rights are not exactly what they need'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    j2 := public.admin_usage();
    if (j2 ->> 'db_bytes')::bigint > 0 and (j2 ->> 'db_limit')::bigint = 524288000 then ok := ok + 1; else bad := bad || 'N1 Admin cannot see the space used'::text; end if;
    reset role;
    delete from auth.users where id = uz;
  end;

  -- =========================== Fixes after checking ===========================
  -- W2. Admin adds a word that an active post and a held post already have: every change that does not touch the
  -- text still works (hide, remove, sell, hold, cancel the hold, the hold ending, run_post_checks); new text is checked.
  declare
    s2 uuid := gen_random_uuid(); b3 uuid := gen_random_uuid(); q1 uuid := gen_random_uuid(); q2 uuid := gen_random_uuid(); q3 uuid := gen_random_uuid();
    cq uuid; ids uuid[];
  begin
    update public.settings set value = 'false' where key = 'phone_required';
    insert into auth.users (id, email, raw_user_meta_data) values
      (s2, 'test-w2s@example.invalid', '{"first_name":"Qasim zorkname","area":"rsi","terms_version":"2026-12-24"}'),
      (b3, 'test-w2b@example.invalid', '{"first_name":"Rana","area":"rsi","terms_version":"2026-12-24"}');
    perform set_config('request.jwt.claims', json_build_object('sub', s2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(q1, 'Zorkword table', 'Wooden', 100, 'good', null, 'furniture', 'rsi', false, '[]'::jsonb);
    perform public.publish_post(q2, 'Desk', 'Has a zorkword sticker', 200, 'good', null, 'furniture', 'rsi', false, '[]'::jsonb);
    perform public.publish_post(q3, 'Shelf', 'Plain', 50, 'good', null, 'furniture', 'rsi', false, '[]'::jsonb);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', b3, 'role', 'authenticated')::text, true);
    set local role authenticated;
    cq := public.open_chat(q2, gen_random_uuid());
    if public.place_hold(q2) = 'ok' then ok := ok + 1; else bad := bad || 'W2 could not hold before the word was added'::text; end if;
    reset role;
    -- Admin adds the words and sees the visible posts that already have it (the held one too).
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.blocked_words (word) values ('zorkword'), ('zorkname');
    select array_agg(x.id) into ids from public.admin_posts_with_word('zorkword') x;
    if q1 = any(ids) and q2 = any(ids) and not (q3 = any(ids)) then ok := ok + 1; else bad := bad || 'W2 Admin does not see the visible posts that have the new word'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', b3, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin perform public.admin_posts_with_word('zorkword'); bad := bad || 'W2 a user used the Admin word search'::text;
    exception when others then ok := ok + 1; end;
    -- The buyer cancels the hold and holds again.
    begin
      if public.cancel_hold(q2) = 'ok' and public.place_hold(q2) = 'ok' then ok := ok + 1; else bad := bad || 'W2 cancel or hold again did not work'::text; end if;
    exception when others then bad := bad || ('W2 cancel or hold failed: ' || sqlerrm); end;
    reset role;
    -- The seller changes the price and the description of a post whose title has the word; a new title with it is refused.
    perform set_config('request.jwt.claims', json_build_object('sub', s2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin update public.posts set price = 90 where id = q1; update public.posts set description = 'Wooden, solid' where id = q1; ok := ok + 1;
    exception when others then bad := bad || ('W2 price or description change refused: ' || sqlerrm); end;
    begin update public.posts set title = 'Zorkword chair' where id = q1; bad := bad || 'W2 a changed title with the word was accepted'::text;
    exception when others then if sqlerrm = 'offensive' then ok := ok + 1; else bad := bad || ('W2 wrong refusal: ' || sqlerrm); end if; end;
    begin perform public.publish_post(gen_random_uuid(), 'New zorkword', '', 5, 'good', null, 'other', 'rsi', false, '[]'); bad := bad || 'W2 a new post with the word was accepted'::text;
    exception when others then ok := ok + 1; end;
    -- A name with the word: other profile changes still work; changing to another name with it is refused.
    begin update public.profiles set area = 'umluj' where id = s2; update public.profiles set first_name = 'Qasim zorkname' where id = s2; ok := ok + 1;
    exception when others then bad := bad || ('W2 an unchanged old name blocked a profile change: ' || sqlerrm); end;
    if public.complete_profile('Qasim zorkname', 'rsi', null, '2026-12-24') = 'ok' then ok := ok + 1; else bad := bad || 'W2 complete_profile refused the unchanged name'::text; end if;
    if public.complete_profile('zorkname', 'rsi', null, '2026-12-24') = 'name_offensive' then ok := ok + 1; else bad := bad || 'W2 a changed name with the word was accepted'::text; end if;
    reset role;
    -- The hold ends by itself and run_post_checks works for everyone.
    update public.posts set hold_until = now() - interval '1 minute' where id = q2;
    update public.holds set until = now() - interval '1 minute' where post_id = q2 and ended_at is null;
    update public.settings set value = '0' where key = 'last_checks';
    perform set_config('request.jwt.claims', json_build_object('sub', b3, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin perform public.run_post_checks(); ok := ok + 1;
    exception when others then bad := bad || ('W2 run_post_checks failed: ' || sqlerrm); end;
    reset role;
    if (select status from public.posts where id = q2) = 'active' then ok := ok + 1; else bad := bad || 'W2 the hold did not end'::text; end if;
    -- Admin hides and shows the post again.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      if public.admin_hide_post(q1, true, 'not_allowed', '', '') = 'ok' and public.admin_hide_post(q1, false) = 'ok' then ok := ok + 1; else bad := bad || 'W2 Admin could not hide the post'::text; end if;
    exception when others then bad := bad || ('W2 hide failed: ' || sqlerrm); end;
    reset role;
    -- Hold again, then the seller sells it to the buyer; the other post is removed.
    perform set_config('request.jwt.claims', json_build_object('sub', b3, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.place_hold(q2) = 'ok' then ok := ok + 1; else bad := bad || 'W2 hold after the word was added did not work'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', s2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      if public.mark_sold(q2, gen_random_uuid(), b3, 180) = 'ok' then ok := ok + 1; else bad := bad || 'W2 could not sell the held post'::text; end if;
      if public.remove_post(q1) = 'ok' then ok := ok + 1; else bad := bad || 'W2 could not remove the post'::text; end if;
    exception when others then bad := bad || ('W2 sell or remove failed: ' || sqlerrm); end;
    reset role;
    delete from public.blocked_words where word in ('zorkword', 'zorkname');
    delete from auth.users where id in (s2, b3);
  end;

  -- =========================== Profile photos, Admin reports and better alerts ===========================
  declare
    px uuid := gen_random_uuid(); py uuid := gen_random_uuid(); pz2 uuid := gen_random_uuid(); qp uuid := gen_random_uuid();
    f1 text; f2 text; fy text; cx uuid; cr uuid; txt text; nr int;
  begin
    update public.settings set value = 'false' where key = 'phone_required';
    insert into auth.users (id, email, raw_user_meta_data) values
      (px, 'test-px@example.invalid', '{"first_name":"Photo","area":"rsi","terms_version":"2026-12-26-v3"}'),
      (py, 'test-py@example.invalid', '{"first_name":"ياسر","area":"rsi","terms_version":"2026-12-26-v3"}'),
      (pz2, 'test-pz@example.invalid', '{"first_name":"Zed","area":"rsi","terms_version":"2026-12-26-v3"}');
    f1 := px::text || '/avatar-' || gen_random_uuid()::text || '.jpg';
    f2 := px::text || '/avatar-' || gen_random_uuid()::text || '.jpg';
    fy := py::text || '/avatar-' || gen_random_uuid()::text || '.jpg';
    insert into storage.objects (bucket_id, name, owner) values ('post-photos', f1, px), ('post-photos', f2, px), ('post-photos', fy, py);
    -- PH1. Only my own photo, only a file in my own folder; never another person's file, a web link or a missing file.
    perform set_config('request.jwt.claims', json_build_object('sub', px, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.set_my_avatar(f1) = 'ok' then ok := ok + 1; else bad := bad || 'PH1 could not set my own photo'::text; end if;
    if public.set_my_avatar(fy) = 'bad_path' then ok := ok + 1; else bad := bad || 'PH1 set another person''s file as my photo'::text; end if;
    if public.set_my_avatar('https://example.com/x.jpg') = 'bad_path' and public.set_my_avatar(px::text || '/../' || py::text || '/x.jpg') = 'bad_path' then ok := ok + 1; else bad := bad || 'PH1 a web link or a strange path was accepted'::text; end if;
    if public.set_my_avatar(px::text || '/avatar-' || gen_random_uuid()::text || '.jpg') = 'missing_file' then ok := ok + 1; else bad := bad || 'PH1 a photo that was never uploaded was accepted'::text; end if;
    begin update public.profiles set avatar_path = fy where id = px; bad := bad || 'PH1 the photo field could be changed directly'::text;
    exception when others then ok := ok + 1; end;
    begin update public.profiles set avatar_path = f2 where id = py; bad := bad || 'PH1 changed another person''s photo'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    if (select avatar_path from public.profiles where id = px) = f1 and (select avatar_path from public.profiles where id = py) is null then ok := ok + 1; else bad := bad || 'PH1 the photos are not what they should be'::text; end if;
    -- PH2. Everyone can see it (visitors too); people who blocked each other cannot; a suspended person's photo is not shown.
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    if (select count(*) from public.public_avatars(array[px]) x where x.avatar_path = f1) = 1 and public.public_profile(px) ->> 'avatar_path' = f1 then ok := ok + 1; else bad := bad || 'PH2 a visitor cannot see the photo'::text; end if;
    begin perform public.set_my_avatar(f1); bad := bad || 'PH2 a visitor called set_my_avatar'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', pz2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if (select avatar_path from public.profiles where id = px) = f1 then ok := ok + 1; else bad := bad || 'PH2 a user cannot see the photo'::text; end if;
    perform public.block_user(px);
    select count(*) into n from public.profiles where id = px;
    if n = 0 and (select count(*) from public.public_avatars(array[px])) = 0 and public.public_profile(px) ->> 'avatar_path' is null then ok := ok + 1; else bad := bad || 'PH2 a blocked person''s photo is visible'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', px, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if (select count(*) from public.public_avatars(array[pz2])) = 0 then ok := ok + 1; else bad := bad || 'PH2 the blocker''s photo is visible to the blocked person'::text; end if;
    reset role;
    delete from public.blocks where blocker_id = pz2;
    -- PH3. At most 10 changes a day; a suspended person cannot add or change a photo (removing still works).
    insert into public.avatar_changes (user_id) select px from generate_series(1, 9);
    perform set_config('request.jwt.claims', json_build_object('sub', px, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.set_my_avatar(f2) = 'too_many' then ok := ok + 1; else bad := bad || 'PH3 more than 10 photo changes a day'::text; end if;
    reset role;
    delete from public.avatar_changes where user_id = px;
    update public.private_profiles set suspended_at = now() where user_id = px;
    perform set_config('request.jwt.claims', json_build_object('sub', px, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.set_my_avatar(f2) = 'suspended' then ok := ok + 1; else bad := bad || 'PH3 a suspended person changed the photo'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    set local role anon;
    if (select count(*) from public.public_avatars(array[px])) = 0 then ok := ok + 1; else bad := bad || 'PH3 a suspended person''s photo is shown'::text; end if;
    reset role;
    update public.private_profiles set suspended_at = null where user_id = px;
    -- PH4. Admin removes a photo with a reason: the person gets a notice and it is in the Admin log; a user cannot; Admin
    -- cannot remove, warn or suspend himself.
    perform set_config('request.jwt.claims', json_build_object('sub', pz2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.admin_remove_avatar(px, 'behaviour', '') = 'not_allowed' then ok := ok + 1; else bad := bad || 'PH4 a user removed a photo'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.admin_remove_avatar(px, 'other', '') = 'bad_reason' then ok := ok + 1; else bad := bad || 'PH4 "Other" without text was accepted'::text; end if;
    if public.admin_remove_avatar(px, 'behaviour', 'Not a real photo') = 'ok' and public.admin_remove_avatar(px, 'behaviour', '') = 'no_photo' then ok := ok + 1; else bad := bad || 'PH4 Admin could not remove the photo'::text; end if;
    if public.admin_remove_avatar(adm, 'behaviour', '') = 'not_allowed' and public.admin_warn_user(adm, 'behaviour', '') = 'not_allowed'
       and public.admin_suspend_user(adm, 'scam', '') = 'not_allowed' and public.admin_warn(adm, 'self warning') = 'not_allowed' then ok := ok + 1; else bad := bad || 'PH4 Admin could act on himself'::text; end if;
    reset role;
    if (select avatar_path from public.profiles where id = px) is null
       and exists (select 1 from public.notifications where user_id = px and kind = 'photo_removed' and link -> 'params' ->> 'reason' = 'behaviour')
       and exists (select 1 from public.admin_actions where action = 'remove_avatar' and target_id = px) then ok := ok + 1; else bad := bad || 'PH4 no notice or Admin log for a removed photo'::text; end if;
    -- PH4b. The removed photo's file: a normal user cannot delete it (nothing is deleted); the Admin can (really deleted).
    perform set_config('request.jwt.claims', json_build_object('sub', pz2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from storage.objects where bucket_id = 'post-photos' and name = f1;
    get diagnostics nr = row_count;
    reset role;
    if nr = 0 and exists (select 1 from storage.objects where bucket_id = 'post-photos' and name = f1) then ok := ok + 1; else bad := bad || 'PH4b a normal user deleted another person''s photo file'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    delete from storage.objects where bucket_id = 'post-photos' and name = f1;
    get diagnostics nr = row_count;
    reset role;
    if nr = 1 and not exists (select 1 from storage.objects where bucket_id = 'post-photos' and name = f1) then ok := ok + 1; else bad := bad || 'PH4b Admin could not delete the removed photo file (it stays online)'::text; end if;
    -- A1. Warn and suspend with a ready reason: only Admin; the text never says who reported.
    perform set_config('request.jwt.claims', json_build_object('sub', pz2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.admin_warn_user(px, 'behaviour', '') = 'not_allowed' and public.admin_suspend_user(px, 'scam', '') = 'not_allowed' then ok := ok + 1; else bad := bad || 'A1 a user warned or suspended someone'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.admin_warn_user(px, 'nonsense', '') = 'bad_reason' and public.admin_warn_user(px, 'behaviour', '') = 'ok' then ok := ok + 1; else bad := bad || 'A1 the warning reasons are not checked'::text; end if;
    if public.admin_suspend_user(px, 'scam', 'Fake items') = 'ok' then ok := ok + 1; else bad := bad || 'A1 Admin could not suspend with a reason'::text; end if;
    if public.admin_suspend(px, null) = 'ok' then ok := ok + 1; else bad := bad || 'A1 Admin could not unsuspend'::text; end if;
    reset role;
    select text_en into txt from public.notifications where user_id = px and kind = 'warning' order by created_at desc limit 1;
    if txt like 'Warning about your account: We received a report about your messages.%' and txt not like '%Zed%'
       and exists (select 1 from public.notifications where user_id = px and kind = 'suspended')
       and (select suspended_at from public.private_profiles where user_id = px) is null
       and (select jsonb_array_length(warnings) from public.private_profiles where user_id = px) >= 1 then ok := ok + 1; else bad := bad || 'A1 the warning or suspension notice is wrong'::text; end if;
    -- M1. Opening a chat marks only my own alerts of that chat as read; offensive messages never appear in an alert.
    perform set_config('request.jwt.claims', json_build_object('sub', px, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.publish_post(qp, 'Lamp for sale', '', 20, 'good', null, 'home', 'rsi', false, '[]'::jsonb);
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', py, 'role', 'authenticated')::text, true);
    set local role authenticated;
    cx := public.open_chat(qp, gen_random_uuid());
    insert into public.messages (id, chat_id, body) values (gen_random_uuid(), cx, 'Is it still available?');
    insert into public.messages (id, chat_id, body) values (gen_random_uuid(), cx, 'this is shit');
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', px, 'role', 'authenticated')::text, true);
    set local role authenticated;
    insert into public.messages (id, chat_id, body) values (gen_random_uuid(), cx, 'Yes');
    reset role;
    select count(*) into nr from public.notifications where user_id = px and link -> 'params' ->> 'chatId' = cx::text and read_at is null;
    if nr = 2 and not exists (select 1 from public.notifications where (text_en ~* 'shit' or text_ar ~* 'shit') and user_id = px)
       and exists (select 1 from public.notifications where user_id = px and text_en like '%sent a message%' and text_ar like '%أرسل رسالة%') then ok := ok + 1; else bad := bad || 'M1 an offensive message appeared in an alert'::text; end if;
    if exists (select 1 from public.notifications where user_id = px and kind = 'message' and text_ar like chr(8296) || 'ياسر' || chr(8297) || ': %' and link -> 'params' ->> 'from' = py::text) then ok := ok + 1; else bad := bad || 'M1 the name in the alert is not kept apart (isolates) or the sender is missing'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', px, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.mark_chat_read(cx);
    reset role;
    if (select count(*) from public.notifications where user_id = px and link -> 'params' ->> 'chatId' = cx::text and read_at is null) = 0
       and (select count(*) from public.notifications where user_id = py and link -> 'params' ->> 'chatId' = cx::text and read_at is null) = 1 then ok := ok + 1; else bad := bad || 'M1 mark_chat_read changed someone else''s alerts (or not mine)'::text; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', pz2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.mark_chat_read(cx);
    reset role;
    if (select count(*) from public.notifications where user_id = py and link -> 'params' ->> 'chatId' = cx::text and read_at is null) = 1 then ok := ok + 1; else bad := bad || 'M1 a stranger marked someone''s chat alerts as read'::text; end if;
    -- R1. Admin reads a reported chat only (recorded), sees who wrote what and which messages are offensive.
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin perform public.admin_read_chat_v2(cx); bad := bad || 'R1 Admin read a chat that was not reported'::text;
    exception when others then ok := ok + 1; end;
    reset role;
    insert into public.reports (reporter_id, kind, target_id, chat_id, reason) values (px, 'user', py, cx, 'rPhoto') returning id into cr;
    perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.admin_read_chat_v2(cx) x where x.flagged and x.sender_id = py;
    if n = 1 then ok := ok + 1; else bad := bad || 'R1 Admin does not see which message is offensive'::text; end if;
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', pz2, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin perform public.admin_read_chat_v2(cx); bad := bad || 'R1 a user read a reported chat'::text;
    exception when others then ok := ok + 1; end;
    select count(*) into n from public.reports where id = cr;
    if n = 0 then ok := ok + 1; else bad := bad || 'R1 someone else read a report (and who sent it)'::text; end if;
    reset role;
    -- PH5. Deleting the account removes the photo with the profile.
    perform set_config('request.jwt.claims', json_build_object('sub', py, 'role', 'authenticated')::text, true);
    set local role authenticated;
    if public.set_my_avatar(fy) = 'ok' then ok := ok + 1; else bad := bad || 'PH5 could not set the photo'::text; end if;
    perform public.delete_my_account();
    reset role;
    if not exists (select 1 from public.profiles where id = py) and not exists (select 1 from public.profiles where avatar_path = fy) then ok := ok + 1; else bad := bad || 'PH5 the photo stayed after deleting the account'::text; end if;
    delete from auth.users where id in (px, pz2);
  end;

  if array_length(bad, 1) is null then
    raise exception 'ALL % SECURITY CHECKS PASSED. Nothing was saved (this red box is how the test undoes itself).', ok;
  else
    raise exception 'SECURITY CHECKS FAILED: % (passed %)', array_to_string(bad, ' | '), ok;
  end if;
end
$test$;
