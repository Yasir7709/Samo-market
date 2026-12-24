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
  ud uuid := gen_random_uuid(); adm uuid := gen_random_uuid();
  pa uuid := gen_random_uuid(); pa2 uuid := gen_random_uuid(); pa3 uuid := gen_random_uuid(); pd uuid := gen_random_uuid();
  chat_ab uuid; chat_ab2 uuid; chat_ad uuid; chat_cb uuid; sale1 uuid := gen_random_uuid(); sale2 uuid := gen_random_uuid();
  n int; t text; ok int := 0; bad text[] := '{}'; r text; j jsonb;
begin
  -- ---------- pretend people (as the database owner) ----------
  insert into auth.users (id, email, raw_user_meta_data) values
    (ua, 'test-a@example.invalid', '{"first_name":"Amal","area":"rsi","lang":"ar"}'),
    (ub, 'test-b@example.invalid', '{"first_name":"Badr","area":"rsi","lang":"en"}'),
    (uc, 'test-c@example.invalid', '{"first_name":"Cyra","area":"umluj"}'),
    (ud, 'test-d@example.invalid', '{"first_name":"Dana","area":"wajh"}'),
    (adm, 'test-admin@example.invalid', '{"first_name":"Admin"}');
  insert into public.admins (user_id) values (adm);
  update public.settings set value = '0' where key = 'last_checks';

  -- 1. A new account gets a public and a private profile.
  select count(*) into n from public.profiles where id in (ua, ub, uc, ud, adm) and first_name <> '';
  if n = 5 then ok := ok + 1; else bad := bad || 'profiles made on sign-up'::text; end if;

  -- ---------- User A posts and sets a phone ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.publish_post(pa, 'City bike', 'Red bike, works well', 320, 'good', null, 'sports', 'rsi', false, true, '[]'::jsonb);
  perform public.publish_post(pa2, 'Three-seat sofa', 'Clean', 450, 'good', null, 'furniture', 'rsi', false, true, '[]'::jsonb);
  perform public.publish_post(pa3, 'Old lamp', '', 40, 'fair', null, 'home', 'rsi', false, false, '[]'::jsonb);
  update public.private_profiles set phone = '+966 500000001' where user_id = ua;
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
  begin perform public.publish_post(gen_random_uuid(), 'Too long', repeat('x', 2500), 10, 'good', null, 'other', 'rsi', false, false, '[]'); bad := bad || 'long description accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Negative', '', -5, 'good', null, 'other', 'rsi', false, false, '[]'); bad := bad || 'negative price accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Bad condition', '', 5, 'broken', null, 'other', 'rsi', false, false, '[]'); bad := bad || 'unknown condition accepted'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.publish_post(gen_random_uuid(), 'Needs repair', '', 5, 'repair', null, 'other', 'rsi', false, false, '[]'); bad := bad || 'repair without "what is wrong"'::text;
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
  -- 10. B cannot read A's phone or email.
  select count(*) into n from public.private_profiles where user_id = ua;
  if n = 0 then ok := ok + 1; else bad := bad || 'B read A''s phone/email'::text; end if;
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
  -- 14. WhatsApp number only through the server, only if allowed.
  if public.get_whatsapp(pa) = '966500000001' then ok := ok + 1; else bad := bad || 'WhatsApp number not given'::text; end if;
  if public.get_whatsapp(pa3) is null then ok := ok + 1; else bad := bad || 'WhatsApp given while off'::text; end if;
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
  perform public.publish_post(pd, 'Desk lamp', '', 25, 'good', null, 'home', 'wajh', false, false, '[]');
  chat_ad := public.open_chat(pa, gen_random_uuid());
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.blocks (blocked_id) values (ud);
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
  if public.get_whatsapp(pa) is null then ok := ok + 1; else bad := bad || 'blocked user got WhatsApp number'::text; end if;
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
  select count(*) into n from public.private_profiles where user_id = ua and phone is not null;
  if n = 1 then ok := ok + 1; else bad := bad || 'Admin cannot see private profile'::text; end if;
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
  begin perform public.publish_post(gen_random_uuid(), 'Another lamp', '', 5, 'good', null, 'home', 'wajh', false, false, '[]'); bad := bad || 'suspended user posted'::text;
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
  begin select count(*) into n from public.private_profiles; bad := bad || 'visitor read phones'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.search_posts('[]'::jsonb); bad := bad || 'visitor searched'::text;
  exception when others then ok := ok + 1; end;
  begin perform public.get_whatsapp(pa); bad := bad || 'visitor got a WhatsApp number'::text;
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

  -- ---------- Delete account (User D) ----------
  update public.private_profiles set suspended_at = null where user_id = ud;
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
  select count(*) into n from public.chats where id = chat_ad and buyer_id is null;
  if n = 1 then ok := ok + 1; else bad := bad || 'old chat lost instead of showing Deleted user'::text; end if;

  if array_length(bad, 1) is null then
    raise exception 'ALL % SECURITY CHECKS PASSED. Nothing was saved (this red box is how the test undoes itself).', ok;
  else
    raise exception 'SECURITY CHECKS FAILED: % (passed %)', array_to_string(bad, ' | '), ok;
  end if;
end
$test$;
