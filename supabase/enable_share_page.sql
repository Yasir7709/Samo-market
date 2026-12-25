-- Run ONLY when you publish the share page (see README, "Share page").
-- Lets the share page read the few public details of one active post (photo, title, price, area, condition).
-- It never gives the seller's name, chats, phone or email. Safe to run more than once.
grant execute on function public.share_card(uuid) to anon;
