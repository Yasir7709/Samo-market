# Village Marketplace / سوق القرية

A marketplace for used items between neighbours (buyers pay sellers directly when they meet), with local stores ready to switch on later. Expo SDK 54 (React Native 0.81, TypeScript), Arabic and English. **Real accounts and data on Supabase**; a demo mode with sample data is still there for trying the app without the server.

- App name **Village Marketplace** / **سوق القرية**. Bundle id and Android package: **com.villagemarketplace.app** (changed on purpose before the first App Store upload; the link scheme stays villagemarket://). File names stay VillageMarketplace.ipa / .apk.
- All data goes through one layer: `src/data/repo.ts`, `privacy.ts`, `tickets.ts`, `contact.ts`, `phone.ts`, `phoneActions.ts` (demo data on the phone) and `src/data/server/` (Supabase: `client.ts`, `sync.ts`, `actions.ts`, `auth.ts`, `photos.ts`). Screens never talk to the server directly.
- Auto-translate stays on the phone: `expo-translate-text` **0.2.1** (keep this version; newer ones need Xcode 26).

## Real server (Supabase)

**One setting** in `src/config/server.ts`: `DATA_MODE = 'server'` (real accounts) or `'demo'` (sample data on the phone). The same file holds the Project URL and the **publishable** key; both are meant to be public. The secret key, service_role key and database password are **never** in the app or this project, and the app never needs them. Server mode has no test accounts, no 123456 code, no sample posts and no "move time forward" button; demo data is never uploaded.

### 1) What you do in Supabase (once)
Your database setup had not been run yet, so **everything (both messages) is in the one file `supabase/setup.sql`**. There is no second file to run.
1. Open supabase.com → your project → **SQL Editor** (left menu) → **New query**.
2. Open `supabase/setup.sql` from this folder (on GitHub: the file → **Raw** → select all → copy). Paste it into the query box → **Run** (bottom right). It should end with "Success. No rows returned". Running it again later is safe: it never deletes or changes your data. (The same file is also in `supabase/migrations/` for the Supabase command-line tool.)
3. **Authentication → Sign In / Providers → Email**: keep it on; set **Minimum password length** to **8**. Leave **Confirm email** OFF while testing.
4. **Authentication → URL Configuration → Redirect URLs → Add URL**: `villagemarket://auth` → Save. (Confirm-email and reset-password links open the app with it.)
5. Install the new app and **create your account** in it (first name, email, **phone number**, password, area, language, and tick "I am 18 or older and I agree to the Terms and Privacy Policy").
6. Make yourself Admin: open `supabase/make_admin.sql`, put your email in place of `YOUR-EMAIL@example.com`, paste it in **SQL Editor → New query → Run**. Close and open the app: the Admin pages appear.
7. Safety check (recommended): paste `supabase/tests/security_check.sql` into **SQL Editor → New query → Run**. It plays Users A–F, a blocked user, a logged-out visitor and an Admin, tries to break every rule, then undoes everything. It **always ends in a red box on purpose**: "ALL 311 SECURITY CHECKS PASSED. Nothing was saved" = good. Anything else: send me the message.

Your project settings already match: automatic RLS ON and automatic API access OFF. The setup gives each table exactly the rights it needs (logged-out visitors get nothing).

### What is stored, and who can see it
Tables: profiles (public: first name, area, rating, member since, items sold), private profiles (email, warnings, suspension, accepted terms version: only that person and Admin), areas, categories, posts, post photos, saved items, saved searches, chats, messages, offers, holds, sales (no price), **sale prices (only that seller and Admin)**, ratings, blocks, reports, notifications, store interest list, tickets, ticket messages, **ticket notes (Admin only)**, hidden-post messages, **hidden-post private notes (Admin only)**, admins, admin actions, settings.
- **Phone number and email are both required at sign-up** (with first name, password, area and the 18+ / Terms box). The phone field starts at +966 (Saudi Arabia) and another country can be chosen; 05…, 5…, +966… and Arabic digits (٠٥…) all work and every number is saved in one format (+9665XXXXXXXX). It is checked on the phone and again on the server (`check_new_user`), and there is **one account per phone number and one per email** ("This phone number is already used. Log in or contact us."). The setting is `PHONE_REQUIRED` in `src/config/server.ts` (ON) and `phone_required` in the database settings (ON). No SMS is sent now: numbers are saved as "not verified" (SMS verification is prepared: `SMS_VERIFICATION_ENABLED`, column `verified`). An account without a phone must add one before using the app. Login stays email + password.
- **Who can see a phone or email: only the owner and Admin.** Phone numbers are in their own private table `private_phones` (RLS: owner or Admin), never in the login account's extra data (the server removes it at sign-up), and no server function gives a number to another user. Other users never see a phone or email anywhere (profile, posts, chat, offers, search, sharing, alerts, error messages). The owner sees both in Me → Edit profile; changing the phone asks for the password (the server only accepts a change after a password login in the last 10 minutes) and the new number must be valid and free. Admin sees phone and email on the user page, can search users by phone, and sees the phone on tickets. Deleting the account deletes the phone number. There is still **no WhatsApp contact button**: users contact each other only through the app chat.
- Row Level Security is on for **every** table; the server decides. Hiding a button is never the protection.
- Posts may not contain phone numbers (also ٠٥… Arabic digits and numbers with spaces or dashes), emails or links; the server refuses them (`has_contact`) and the app shows "For your privacy, contact is through the app chat only." Prices, sizes, years and model numbers are fine (20 examples checked to give the same answer on the server and the phone).
- Everyone logged in reads active posts and public profiles. Only the owner changes their own profile and posts (and only allowed columns: nobody can change ratings, counts, holds, status, hiding or another person's data).
- Chats, offers and chat photos: only the two people. Admin reads a chat only if it was reported (`admin_read_chat`), and every time is recorded.
- **Blocking works both ways and the server enforces it**: neither sees the other's posts (also through old links, old chats or saved items), profile, ratings, search results or alerts; no messages, photos, offers or holds between them. Blocking ends a hold between them and cancels open offers. The person who blocked no longer sees the chat (it comes back after unblocking); the blocked person is never told and sees "You can't send messages in this chat." A person sees only their own block list; nobody can find out who blocked them. Old sales and ratings stay; no new rating after a block. Blocked users can still be reported. Admin sees how many different people blocked each user (warning at 3 or more; never automatic).
- **Tickets**: only that person and Admin see a ticket and its photos (private `ticket-photos` bucket, temporary links). At most 3 photos per message, 5 new tickets per person per day; suspended people can still open one. Admin's private notes are in their own table that only Admin can read.
- **Hidden posts**: the seller reads the reason and Admin's "Message to the user"; Admin's "Private note" is in a separate Admin-only table and never reaches the seller's phone. The seller can edit and ask for a review, but cannot make the post visible; only Admin can ("Show again").
- Server functions check who is calling and use a fixed search_path; text length, prices and allowed values are checked; very fast posting, messaging, offers, reports, saved searches and tickets are limited.

### Contact us and tickets
Me → **Contact us** (also in Help): the email **villagemarket.help@gmail.com** (tap to open the mail app, or **Copy**) and **Open a ticket**. Before login only the email is shown (on the first screen). Ticket: subject (Account problem, Problem with a post, Problem with a user, App error, Suggestion, Other), message and up to 3 photos with "x". The app adds — and tells the person — their name, account email, app version, phone model, system version and language; nothing else. After sending: "We received your ticket" with a number like **#1024**. If the internet fails, what was written is kept and the same ticket is never sent twice. **My tickets** shows Open / Answered / Closed; the person reads the answer and replies (up to 3 photos); replying to a closed ticket opens it again. **Admin → Tickets** (bottom menu): filter by status and subject, search by number, name or email, big zoomable photos, answer, private note, close; open tickets are on the Dashboard. The person gets an alert when you answer; Admin gets an in-app alert for each new ticket and reply. "Problem with a user" also explains how to use the Report button; reports stay separate.
**Email copy of each new ticket: prepared but OFF** (nothing is sent; the app does not pretend it is). To turn it on you need an email service: (1) a free account at resend.com and a sender address you own (they verify it); (2) Supabase → **Edge Functions** → deploy `supabase/functions/ticket-email` (or ask me to); (3) Edge Functions → **Secrets**: `RESEND_API_KEY` (from Resend), `TICKET_EMAIL_FROM` (your verified sender) and `TICKET_EMAIL_ENABLED` = `true`; (4) **Database → Webhooks → Create**: table `tickets`, event Insert, type Supabase Edge Function → `ticket-email`. The API key lives only in Supabase, never in the app.

### Share to WhatsApp and the share page
Sharing sends **text only**: title, price, area, then the link on its own line. Never the photo, a name, a phone or an email. The link address is the one setting `SHARE_BASE_URL` in `src/config/server.ts`; it is **empty now**, so no link is added (never a broken link). When you set it, links look like `SHARE_BASE_URL/p/<the post's random id>` (it cannot be guessed).
The web page is **prepared, not published**: `web/share/worker.js`. It shows only active posts: first photo, title, price, area, condition and "Open in app", with the preview tags WhatsApp reads (photo, title, price). Never the seller's name or chats. Removed, sold or hidden posts show "This item is no longer available". **To host it:** (1) a free Cloudflare account → **Workers & Pages → Create → Worker** → paste `web/share/worker.js` → Deploy (you get an address like `https://village-share.<you>.workers.dev`; a custom domain is optional); (2) in Supabase run `supabase/enable_share_page.sql` (lets the page read those few public details); (3) put the address in `SHARE_BASE_URL` and build the app again.

### Photo viewer (posts, chat and tickets)
Black full screen; the whole photo is visible first (never cut, stretched or on light-green areas). Pinch 1x–4x around the fingers; zooming out stops at 1x and centers; double tap → 2.5x, again → 1x; zoomed, one finger moves the photo but never past its edges; at 1x slide up or down to close (the photo follows the finger and the black fades; a small slide comes back); slide left or right for the next photo (zoom resets). The "x" and "1 / 3" stay readable. Built with `react-native-gesture-handler` and `react-native-reanimated` (the versions made for Expo SDK 54).
**Please test on a real iPhone** (gestures can't be tested in the web preview): a tall photo, a wide photo and a post with 3 photos — pinch in and out (smooth, stops at 1x and 4x), double tap in and out, move while zoomed (stops at the edges), slide down and up to close (small slide comes back), slide sideways between photos, the same in a chat photo and a ticket photo, and in Arabic.

### Hidden posts
Admin → Posts → **Hide**: choose a reason, write the **Message to the user** (green box: the seller sees it) and, separately, an optional **Private note** (yellow box: only Admin). The seller gets an alert and sees "Your post was hidden", the reason, your message and the date, with **Edit and ask for review** and **Remove post** (no Share). After editing, the post waits in **Admin → Posts → Review** with **Show again** or **Keep hidden** (with a new message). "Is it still available?" appears only for the 14-day question.

### Terms
Help and Terms show your new terms exactly, in both languages (numbered headings, bullets, right-to-left Arabic, tappable email). "Fake brands" is removed everywhere; "Illegal item" stays as a report reason. Sign-up has "I am 18 or older and I agree to the Terms and Privacy Policy" with a box and links; the accepted version (`2026-12-24`) and date are saved. When you change the terms, change `TERMS_VERSION` in `src/terms.ts`: everyone sees the new text and is asked again. The Privacy page is separate and says: "We ask for your phone number and email to create your account, keep the app safe and help you when you contact us. Other users cannot see them. Only you and the app admin can. All contact between users is through the app chat." (plus sold prices and reported chats).

### Done (server work and this update)
- **Accounts:** email + password (8+ characters), stay logged in (secure storage on the phone). Check-your-email, Forgot password and New password pages ready for when email confirmation is on. Apple and Google sign-in are ON now (see "Google sign-in turned on"). Profile: first name, area, language. **Delete account** deletes the account, posts, photo files (post, chat and ticket), saved data, tickets, ratings given and private data; old chats show "Deleted user".
- **One-step server actions:** hold for 2 hours (only one person wins; expired holds are free at once), accept an offer, remove as sold (buyer, price, total, rating rights), correct the price, rate once, 14/21-day checks, block/unblock with clean-up, tickets, hide/show/review.
- **Photos:** resized (about 1600 px) plus a small copy, location data dropped; upload progress and Try again; a post is published only with all its photos.
- **Live and offline:** messages, offers, holds, item status, tickets and alerts update at once; 20 posts at a time, pull to refresh, server search in both languages; loading/empty/error/offline states; "Not sent · Try again".
- **Earlier update:** no WhatsApp contact anywhere; chat safety tip when a phone number is typed; phone numbers, emails and links blocked in posts; blocking from the chat "…" menu, the profile and the post (confirm text, then "Do you also want to report this user?"); Me → Settings → **Blocked users**; Contact us and tickets (tickets also include the phone number, and the person is told); text-only sharing; new photo viewer; hidden-post messages and Admin review; new terms and 18+ acceptance.
- **Phone fix (latest):** phone number back at sign-up (required, private, one account per number), Edit profile shows your own phone and email with "Change phone number" (asks for the password), accounts without a phone add one first, Admin sees and searches phones, new Privacy sentence: "We ask for your phone number and email to create your account, keep the app safe and help you when you contact us. Other users cannot see them. Only you and the app admin can. All contact between users is through the app chat."
- **Checks run here:** database setup run twice on a local Postgres (PGlite) with Supabase stand-ins: `node scripts/db-test.mjs <folder with @electric-sql/pglite>` → **all 223 security checks pass** (including: sign-up refused without a phone, without an email, with a wrong number or with a number already used — 0512345678, 512345678, +966512345678 and ٠٥١٢٣٤٥٦٧٨ count as the same number; User B, a logged-out visitor and a blocked user cannot read User A's phone or email, the owner and Admin can; no phone copy in the login data; changing the phone needs a fresh password login; phone/email/link in posts refused; blocking both ways for posts, profile, search, chat, offers, hold, saved items and alerts, and unblocking; User B can't open User A's ticket or its photos; the private notes never reach the user; 4th photo and 6th ticket refused). Weakening a rule makes the test fail (checked). Phone/server contact rules give the same answer on 20 examples, and the phone-number rules on 17 examples (05…, 5…, +966…, ٠٥…, other countries, wrong numbers). App flows: **245/245**. Secret search: no secret keys in the files or the git history.

### Not tested yet (needs your Supabase project and phones)
- Nothing has run against your live database yet (the setup had not been run). After steps 1–7, please test with two phones: sign up on both, post with photos, search in both languages, chat with photos, offer → accept, hold at the same time, remove as sold, rate, **block from each side and unblock**, report, **open a ticket with 3 photos and answer it as Admin**, **hide a post and show it again**, delete an account.
- The photo viewer gestures on a real iPhone (list above).
- Confirm-email and reset-password links, Realtime over mobile data, the offline copy on a phone.
- Phone at sign-up on the live server (including a second account with the same number written another way), changing the phone with your password, and an old account without a phone being asked to add one.
- SMS verification is not built yet (prepared only): it needs an SMS provider (for example Twilio, set up in Supabase → Authentication → Providers → Phone), which costs money per message.
- Not finished on purpose: the ticket email copy (OFF, needs an email service), the share web page (prepared, not hosted), Apple/Google sign-in and push notifications (need the paid Apple account).
- expo-doctor's online package-directory lookup could not reach its server from this computer; its other 17 checks pass.

### Fixes from testing setup.sql (all in the same file)
1. **Blocking:** the message rule now uses `can_message`, so after a block NEITHER person can send messages, photos or offers (tested on the server as the person who blocked). The blocked person's old chat still names the other person (the app shows a neutral "User", never "Deleted user").
2. **Suspended accounts:** deleting still works, but a protected one-way code of the phone and email (made with a secret kept only in the database, table `app_secrets`) is kept in `blocked_identities`; new sign-ups or phone changes that match are refused. Nobody can read either table from the app. Unsuspending removes the codes. The Privacy page says this in both languages.
3. **Hidden posts:** a copy of a post Admin hid (sold, then posted again) stays hidden and waits in Admin → Posts → Review.
4. **Hidden posts:** only the seller and Admin can read a post Admin hid; people who saved it or chatted about it get "This item is no longer available" (no title, photos or price).
5. **Suspended users' posts** are hidden from everyone except the owner and Admin, with no holds, offers or new chats; they come back after unsuspending (except posts Admin hid).
6. **Report notes:** Admin's closing note and who closed it are in `report_reviews` (Admin only); the reporter sees only Open / Reviewed.
7. **Reported chats:** `chat_reported()` answers true only for Admin.
8. **First name and ratings:** phone numbers, emails and links are refused at sign-up, when editing and in ratings, on the phone and on the server.
9. **Price 0:** a sold price of 0 is allowed; it counts as an item sold and adds SAR 0.
10. **Phone required:** the server refuses posting, messages, offers, holds and new chats from an account with no phone while `phone_required` is ON.
11. **Empty values:** cancel_hold, make_offer, answer_offer and rate_sale are safe when one side's account was deleted.
12. **Visitors:** `grant usage on schema public to anon` (for the sign-up phone check); visitors still have no access to any table.
13. **Messages:** empty messages (no text and no photo) are refused; alerts show prices like "SAR 300".
Each point has its own checks in `supabase/tests/security_check.sql` (223 checks in total) and in the app tests (245); the old faulty rules for points 1 and 7 were put back on purpose in a test copy and the checks caught them.

### Admin as a normal user, Home posts after login, page shadow, status bar (27 December 2026)
`setup.sql` did not change, and nothing was run on your Supabase. No function needs to be deployed again.

**The Admin can use the app as a normal person**
- Admin → Settings has "Use the app as a normal user" / "استخدام التطبيق كمستخدم عادي". It opens the normal app with the same account (Home, Chats, +, My posts, Me).
- In Me, only for the Admin account, "Admin" / "لوحة المشرف" is shown at the top. It goes back to the Admin pages and shows the number of open reports (one per person or post), open tickets and posts waiting for review.
- The choice is remembered on this phone. The first login opens the Admin pages as before.
- In the normal app the Admin sees what everyone sees:
  - Admin buttons follow the view, not the account.
  - Home and search filter out hidden or removed posts and posts of suspended people, even if the server sends them to an Admin.
  - No normal page shows other people's private details.
- Other people never see that this account is the Admin. Normal users never see the switch.
- Tapping alerts: "New report" and ticket alerts switch to the Admin pages; chat, offer, hold and post alerts switch to the normal app. Each opens the right page.
- A report about the Admin's own account or post shows "This is your own account" / "هذا البلاغ عن حسابك". The Admin still can't act on himself; the server checks this too.

**Home posts disappearing after login (fixed)**
- `loadAll()` now merges into the current data instead of putting an older copy back. Merged in: posts and sellers from Home, new messages and alerts, saved items and messages waiting to be sent. The newest row wins.
- A chat or post the server says is gone does not come back. Posts of blocked people never show.
- `startFor()` merges the saved copy the same way.
- Live updates start before the first load, so nothing that arrives during loading is missed.
- Another account signing in clears the first account's data at once. A load still running for an earlier account is thrown away.
- Home search now uses the logged-in person (`viewer` added to the hook's list). An answer started for an earlier person is ignored.
- An empty Home, Chats or My posts while the account loads shows "Loading…", not "Nothing here yet".
- Test: `node scripts/loading-test.js /tmp/vm` (22 checks) runs the real `startFor` and `loadAll` with a stand-in server and answers in different orders:
  - Home first or account data first, plus 15 random orders;
  - visitor then login;
  - a message and an alert arriving during loading;
  - coming back from the background;
  - logging out and in with another account, and switching while the first account is still loading;
  - blocked people.
  The old code fails 5 of these checks.

**Shadow on the edge of every page (fixed)**
- Every closed page has its own timer and is always removed after its slide-out. Timers are cleared only when the whole app view goes away.
- The shadow shows only while a page moves, never on a still or off-screen page (both edges, English and Arabic).
- A closing page does not load, mark chats or alerts as read, or run timers.
- Test: `node scripts/stack-test.js` (5 checks, exact timing). The old timer fails 3 of them.
- The click-through test also opens and closes 10 pages quickly in English and Arabic and finds no page or shadow left. In the web preview it passes with the old timer too, so it is only a general check.

**Status bar over post photos**
- The post page has a soft dark gradient at the top of the photo and white status bar icons while the photo is behind them.
- After scrolling to the white part the icons turn dark; in Dark mode they stay white.
- Leaving the page restores the normal style. Only the page on top sets it.

**Red number like Apple's, and a price tag for "My posts"**
- The red number on the bell and on Chats is one plain red shape (#FF3B30, the same in Light and Dark): no border, ring or shadow. It is 19 high: a circle for one digit, a pill with 5.5 px on each side for more, "99+" at most.
- The number is white, size 13, regular, in the middle, in the phone's own font (San Francisco on iPhone), always 0-9. It does not grow with large text.
- It sits on the top corner of the icon (the other side in Arabic), is never cut off and never touches "+". The small dot on other tabs is the same red.
- "My posts" (bottom bar and tablet side menu) has a price tag icon. Home and Chats have slightly rounded corners. "+" and the Admin tabs are unchanged.
- Preview only (demo, web): `?badgeN=12` shows that number, `?textScale=1.35` makes the text larger like "Larger Text". `node scripts/badge-sheet.js shots/r24/badge-sheet.png` makes one picture of 1, 9, 12 and 120 in English and Arabic, Light and Dark, normal and large text.

**Tests**
- App tests: 451.
- Click-through: 55 steps, including the red number (1, 9, 12, 120 on the bell and Chats, measured: colour, size, middle, corner, not cut off, not touching "+", same size with large text),  including the Admin switch in English light and Arabic dark, 10 quick page opens and closes, and the status bar on two photos, after scrolling, after going back, and in Dark mode.
- Security checks: 492.

**Not tested on a real phone:** the status bar icons and the page shadow on a real iPhone (the web preview has no status bar and gets the timing differently), a real login on your server, and the Admin switch on a phone.

### Profile photos, Admin reports, better alerts and small bugs (27 December 2026)
Nothing was run on your real Supabase. No keys or passwords are in the project.

**Your steps, in order**
1. **SQL:** Supabase → SQL Editor → paste all of `supabase/setup.sql` → Run.
   - It is safe on your current database: it deletes nothing, resets nothing, and existing accounts keep working.
   - The app version you have now keeps working after you run it and before you install the new one. The old functions stay; the new ones have new names.
   - Then run `supabase/tests/security_check.sql`. "ALL 492 SECURITY CHECKS PASSED" means it is good. It saves nothing, and real data never changes the result.
2. **Functions:** none need to be deployed again. `send-push`, `translate` and `apple-auth` did not change.
   - Alerts are now written on the server with the offensive words hidden and the name kept apart, so phone notifications get this without changing `send-push`.
3. **App Store Connect → App Privacy:** "Photos or Videos" is already declared, linked to the person, for App Functionality, and not used for tracking. It now also covers the optional profile photo, so nothing new to add. The privacy manifest already lists photos.

**Fix (27 December 2026):** the Admin could delete a removed profile photo file but not see it, so storage deleted nothing and gave no error. `setup.sql` (and the migration copy) now adds the rule "post photos: admin sees profile photos" (Admin, post-photos, files named `avatar-…` only). The app now checks that storage's answer contains the deleted file, tries once more if not, and otherwise tells the Admin the file may still be online. Security check PH4b: a normal user can't delete that file and the Admin can (492 checks). Without the new rule this check fails.

**A. Profile photos**
- In Me → Edit profile there is a round photo with Add photo / Change photo / Remove photo, and the line "Everyone can see this photo." / "يمكن للجميع رؤية هذه الصورة.".
- The person takes a photo or chooses one, then moves and zooms it inside a circle (with pinch or the − / + buttons).
- It is completely optional: never asked at sign-up and never taken from Apple or Google. Remove photo brings back the letter circle.
- The photo is made 400 × 400 px, JPEG, about 40 KB, as a new file. Making a new file drops the location and other hidden data.
- Every new photo has a new name (`<user id>/avatar-<uuid>.jpg` in the public post-photos storage, the person's own folder), so phones never show an old copy. The old file is deleted only after the new one is saved, and after Remove photo. Photos are cached on the phone.
- It is shown wherever the letter circle was: profile, seller on a post, chats, chat header, ratings, buyer list and Admin pages. Tapping it on a profile opens it bigger. If it can't load, the letter shows.
- **Server** (`set_my_avatar`): a person can set only their own photo, only a file in their own folder, never a web link or another person's file.
  - A suspended person can't add or change a photo (removing it always works).
  - At most 10 changes a day.
  - People who blocked each other don't see each other's photo.
  - Visitors see photos through `public_avatars` and `public_profile` (never a suspended person's photo).
  - Nothing deletes photo files automatically. Deleting the account deletes the profile and the photo files with the person's folder, as before.
- **Safety:**
  - "Bad profile photo" / "صورة شخصية غير لائقة" is in the profile report list.
  - Admin can remove a photo with a reason on the person's page and on the report page (`admin_remove_avatar`). The person gets a notice, and it is written in the Admin log.
- **Privacy** (app = website): sections 2, 4 and 6 now mention the profile photo. The iPhone camera and photos texts mention it too (Arabic and English).

**B. Admin reports**
- **The list:** Open (n) / Closed (n) tabs, with Open first.
  - Each card shows the photo or avatar, the name or post title, the reason in words, who reported it and how long ago.
  - Several open reports about one person or post become one card with the number.
  - Reports open longer than 12 hours show "Waiting 12+ hours" and come first.
- **The report page:**
  - What was reported: the post (photos, title, price, status, View post) or the person (photo, area, member since, items sold, rating, View profile).
  - Each reason and the reporter's own note, and who reported it (link).
  - The person's history: earlier reports, warnings, how many people blocked them, and whether they are suspended.
  - "Read the reported chat" when there is one. Reports and blocks made from a chat keep that chat.
- **Actions:** Hide post, Remove photo, Warn, Suspend / Unsuspend, No problem found.
  - Each opens ready reasons (Scam, Not as described, Not allowed item, Bad behaviour, Spam, Other) and an optional text. "Other" needs text.
  - Suspend asks to confirm. Warn shows the exact text the person will receive.
  - After it works, the report closes itself with a note, e.g. "Warned: Bad behaviour". With several open reports, the app asks "Close all n reports?".
  - If an action fails, the report stays open with a clear message.
  - The Admin can never warn, suspend or remove the photo of himself; the server checks too (`admin_warn_user`, `admin_suspend_user`, `admin_remove_avatar`, and the old `admin_warn` now also refuses it).
- **Reading a reported chat** (`admin_read_chat_v2`, still read only, only reported chats, recorded each time):
  - The buyer's messages are on one side and the seller's on the other, in different colours, with names above each group.
  - The title shows both names, and the reported person is marked "Reported" / "مُبلَّغ عنه".
  - Offensive messages are shown with an "Offensive" mark.
- **Closed reports** show what was done, the note and the date. Warn, Suspend and Unsuspend stay on the person's page.

**C. Alerts**
- **Opening a chat** marks all that chat's alerts as read, on the server too (`mark_chat_read`, only the person's own). Opening a post, ticket or sale does the same.
- **After logging in, opening the app or coming back,** old alerts are never shown one by one. Instead:
  - one unread alert shows that alert;
  - more show ONE banner, "You have 10 new notifications" / "لديك 10 إشعارات جديدة", with the right Arabic words for 1, 2, 3–10 and 11+. Tapping it opens Alerts.
  - Alerts already shown or read never come back, also after logging out and in (remembered per person on the phone).
- **While the app is open:**
  - Messages from one chat become one banner that updates ("Jon · 4 new messages").
  - There is never a queue, and the sound plays at most once every 4 seconds.
  - There is no banner for the chat that is open.
- **The banner:** photo or letter (or an icon), the name in bold, the message on one line cut with "…", and the time.
  - It slides down, goes away after about 4 seconds, and can be swiped up. Tapping opens the right page.
  - With Reduce Motion it fades instead of sliding.
- **The Alerts page** groups the messages of one chat in one row. Every row has an icon or photo, a bold title, the text, the time and a dot when unread.
- **Notices from the team:** warning, hidden post, removed photo and suspension each have their own title and icon, and a page with what happened, the reason, the team's text, what to do next, the Terms and Contact us.
  - A new warning opens this page once with "I understand" / "فهمت", and never again.
  - The ready warning texts are polite and firm, in both languages, and never say who reported.
- **Bad words in alerts:** a message hidden in the chat as offensive is also hidden in the banner, the Alerts page and the phone notification ("Jon: sent a message"). This is done on the server with the same rules.

**D. Bugs**
1. Dark mode: the letter circle is now dark olive with a light letter (9.2:1; Light 16:1), in the shared Avatar everywhere.
2. "Open", "Closed" and "Removed" are translated (مفتوح / مغلق / محذوف).
3. Report reasons show words, not codes like rBlocked.
4. Dark mode: disabled buttons are grey with readable grey text (6.2:1) and still look disabled.
5. Names and messages in the other language are kept apart with Unicode direction isolates, in alerts, phone notifications, every text with a name, number or time filled in, and the joined lines (e.g. "Something else · 1 · ياسر").

**Tests**
- `security_check.sql` (490):
  - photos: another person's photo or folder, a web link, a missing file, a direct change, a visitor, blocked people, 10 a day, a suspended person, Admin remove, account deletion;
  - Admin acting on himself;
  - warnings and suspensions with a reason;
  - `mark_chat_read` changing only the person's own alerts;
  - no offensive word in any alert;
  - names kept apart;
  - the reported chat with offensive marks.
- `db-test.mjs`: the new `setup.sql` ran twice on a copy of the previous version with accounts, posts, chats and alerts. Nothing was lost, the new fields were added, and the old functions are still there.
- App tests (424):
  - the cropper maths;
  - every report action, a failed action, several reports about one person, self-actions refused;
  - the warning text in the app = the server's text;
  - alerts: read a chat, log out, log in shows nothing; 10 unread shows one banner; 4 quick messages update one banner; Arabic number words;
  - avatar and disabled-button contrast;
  - names in the other language;
  - privacy text and permissions;
  - no text accidentally replacing another.
- The click-through test (`npx electron . --flow-test`, 28 steps) now also shows one banner after logging in, that it goes away after 4 seconds, and 4 quick messages as one updating banner (English light, Arabic dark). It uses the preview-only `?scene=` setting, demo mode only.
- Pictures: `shots/r23` (reports, report page in Arabic dark, reported chat, Alerts, notice, Edit profile) and `shots/flow/E*` (banners).

**Not tested here**
- Uploading a real photo to your Supabase storage and the real 40 KB size on a phone. The preview can't take photos; the size loop and the server rules are tested.
- Pinching inside the circle on a real iPhone.
- Phone notifications with the hidden words. The text is made on the server, which is tested, but the push itself was not.
- The banner's slide and swipe on a real phone.

### Privacy and terms text, version 3 (26 December 2026)
- **Privacy policy** (`src/privacy.ts` = `web/site/privacy.html`):
  - Section 1 now starts "Village Marketplace is run by the developer named on the app's store page, in Saudi Arabia." (Arabic: "…في صفحة التطبيق في متجر التطبيقات…").
  - Section 7 adds, right after Me > Delete account: "You can also ask us to delete your account by writing to the address above from your account's email."
- **Terms of use** (`src/terms.ts` = `web/site/terms.html`):
  - Section 3 ends with the new point: "Your posts and photos stay yours…".
  - "Last updated: 26 December 2026 (version 3)" / "آخر تحديث: 26 ديسمبر 2026 (الإصدار 3)".
- **`TERMS_VERSION` = `2026-12-26-v3`:** everyone is asked to accept the new terms once. It is 13 characters; the database keeps up to 20, so `setup.sql` did not change.
- The website was made again from the app text (`node scripts/make-emails-site.js`). A test checks that the website pages have exactly the same headings, paragraphs and points as the app, in both languages.
- Tests also check that there is no "Google Play" or "Android" in the policy, the terms or the website, and that nobody is told Google delivers notifications (Apple does).
- Pictures: `shots/r22`.

### Apple button follows Light / Dark (26 December 2026)
- Sign-in page, iPhone: Apple's own button now uses Apple's official **WHITE** style in Dark and **BLACK** in Light. It keeps the same size (54 px, shared with the other buttons), the same rounded corners, the same place and the same "Continue with Apple" text in the phone's language.
- It follows the app's own Light / Dark / System setting (Me → Settings → Appearance), not only the phone's, and changes at once. The page redraws, and the button gets a new key so Apple's button redraws too.
- The drawn Apple button used on other phones and in the preview follows the same rule. The Google and email buttons did not change.
- Tested in the click-through test (`npx electron . --flow-test`, 24 steps, pictures `shots/flow/D*`):
  - black in Light and white in Dark;
  - the app's Light wins while the phone is Dark (in Arabic);
  - in System mode it switches at once when the phone changes, without reopening the page.
- `scripts/google-test.js` (33 checks) checks the iPhone button's WHITE/BLACK style, the key, the size and the corners.
- **Not tested here:** Apple's own button on a real iPhone. The preview draws a stand-in with the same colours.

### Version line fixed (30 December 2026, version 1.0.1)
- The Me page no longer says "Version 1.0 (demo)" / "الإصدار 1.0 (تجريبي)". It shows the real version read from the app's settings (app.json → version): now **"Version 1.0.1" / "الإصدار 1.0.1"**. No version number is typed by hand anymore. Support tickets send the same real version.
- **Leftover words:** every text with "demo", "test", "sample" or "preview" was checked. The version line was the only one a real user could see.
  - The rest appear only in demo mode, which never runs with the real server: the demo accounts, the 123456 code, "Reset demo data", the Admin demo time and stores tools, sample pictures and "End hold now".
  - Some are only on the store pages, which stay locked ("Coming soon"): the TEST payment sheet, refunds and the store wizard.
  - "Check the item and test it" means testing the item, not a test version.
  - The website pages, the app page on the website and the emails have none.
- **Test:** `node scripts/version-test.js` (11 checks). It fails if the version line contains "demo" (or test, sample, preview, beta) or does not match the app's version. It also fails if a new text with these words appears, or if a demo text on a page real users see is not hidden behind demo mode. It also runs in the Website workflow.

### Website version (30 December 2026, app version 1.0.1)
The same app now works as a public website: **https://villagemarketsa.com/app/** (phone browsers and PCs). The iPhone app behaves exactly as before; only its version is now 1.0.1, because the privacy text inside the app changed.

**The address** is in one place: `WEB_APP_URL` in `src/config/server.ts`. The website build's folder, Google's return address, email links started on the website, the manifest's start address and the 404 page all read it. If you buy a domain, change that line (keep the "/" at the end) and add the new address in Supabase (below).

**What the website does**
- **Real app only:** visitors always get the real server. The three-phone demo preview is never shown on the website; it stays for this computer and the tests. Address switches such as `?data=demo`, `?as=`, `?scene=`, `?screen=`, `?theme=`, `?w=` do nothing there (`src/core/site.ts`).
- **Sizes:** on a phone the app fills the screen. On a PC or tablet the real app sits in a centred column (520 px) on a plain background.
- **Sign-in:**
  - Google goes to Google and comes back to the exact website address with its sub-folder. The person is signed in and the address bar is cleaned.
  - Cancel shows nothing. Failure or no internet shows the same messages as the app.
  - Sign up, confirm email, forgot password, resend and change email started on the website send their links back to the website. Today the emails use 6-digit codes, which work on the website as in the app.
  - The iPhone and Android apps send exactly what they sent before.
  - "Sign in with Apple" is not shown on the website.
  - The sign-in stays in the browser's storage until Log out. Log out and Delete account work as in the app.
- **Back button:** the browser's or Android's Back closes the photo viewer, a bottom sheet, a confirm window or the sale window. It then leaves a page and returns to the Home tab, and only then leaves the website (`src/core/webBack.ts`). The address never changes, so refreshing always works.
- **Refresh:** the website has its own `404.html`. Any address inside `app/` goes back to the app, so a refresh or an old link never shows a 404.
- **Keyboard:** the app is as high as the visible part of the page, so the chat box, form fields and the main button stay above the keyboard on iPhone Safari and Android Chrome. Tapping a text box does not zoom or make the page jump.
- **Photos:** "Add photo", chat photos, tickets and the profile photo use the browser's gallery (several at once for posts) or camera.
  - Each file is checked: it must be a photo, not over 20 MB, and openable.
  - Each photo is made smaller right away (1280 px, JPEG 70%), then the app's usual upload limits apply.
  - A file that is too big or not a photo gets a clear message.
- **Notifications:** there are no push notifications on the website, so the permission page and the "phone notifications" line are hidden. Unread badges, alerts and new messages still update live while the site is open.
- **Mouse:**
  - Pages with pull-to-refresh get a small Refresh button.
  - Post photos get ‹ › arrows.
  - The photo viewer has arrows, plus ← → and Esc.
  - Moving photos in a post works by pressing and dragging with the mouse.
  - The app has no long-press-only actions.
- **Feels like an app:**
  - The web app manifest has "Village Marketplace" / "VillageMarket", icons 192, 512 and a maskable 512, #2C3E24, standalone, and the start address in the sub-folder. There is also an Apple touch icon.
  - The page title is "Village Marketplace | سوق القرية", with a description and the favicon. The page language and direction follow the app (Arabic: `lang="ar" dir="rtl"`).
  - iPhone Safari shows Apple's own Smart App Banner for the App Store app (6852365218).
  - Android Chrome shows a small one-time "Add to Home screen" hint that never comes back after closing.
- **No old versions:** the main page asks not to be cached, and `version.json` (written at each build) lets an open page notice a new publish and load it once. App files have new names each time, and old ones are kept, so an older open page never breaks.
- **Site home (`web/site/index.html`):**
  - New buttons "Open Village Marketplace" / "افتح سوق القرية" (goes to `app/`) and "Download on the App Store" / "حمّله من App Store".
  - The Privacy, Terms, Support and Delete account links are kept.
  - New `404.html` and the empty `.nojekyll` file (GitHub Pages otherwise hides the app's `_expo` folder).
- **Privacy (app and website, both languages, "Last updated: 30 December 2026"):**
  - who the app is for (people living in or visiting the areas, in Saudi Arabia),
  - why we use data (needed for the service, consent for the optional things, safety and legal duties),
  - complaining to the data protection authority where you live, if outside Saudi Arabia,
  - on the website, the sign-in is kept in the browser until you log out.

**Publishing:** GitHub → your app repository → Actions → **Website (publish the web version)** → Run workflow. It never runs on push. It does these steps in order:
1. installs, type checks and runs all the tests,
2. builds the website (`node scripts/build-site.js`),
3. tests it in a browser engine,
4. copies the app into `app/` of **Yasir7709/village-marketplace**,
5. copies `web/site/` to its root.

Nothing else in that repository is deleted. The database test is not part of it, because the website does not change the database; run it here as before.

**What you do once**
1. **The token.** On GitHub: your picture → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
   - Repository access: *Only select repositories* → **Yasir7709/village-marketplace**.
   - Permissions: **Contents: Read and write**.
   - Copy the token, then in your **app repository** (the private one with this project): Settings → Secrets and variables → Actions → New repository secret. Name **`SITE_DEPLOY_TOKEN`**, value = the token. The token is never in any file.
2. **GitHub Pages** in Yasir7709/village-marketplace: Settings → Pages → Source **Deploy from a branch**, branch **main**, folder **/ (root)** (it already is if the current site works).
3. **Supabase** (Authentication → URL Configuration → **Redirect URLs**), the custom-domain entries are:
   - `https://villagemarketsa.com/app/`
   - `https://villagemarketsa.com/app/**`

   Keep the existing GitHub Pages entries:
   - `https://yasir7709.github.io/village-marketplace/app/`
   - `https://yasir7709.github.io/village-marketplace/app/**`

   Keep `villagemarket://auth` and the Site URL as they are.
4. **Google Cloud:** nothing to add. Google on the website goes through Supabase, whose address (`https://hogpituryxkzjykkrkya.supabase.co/auth/v1/callback`) is already in the Web client. The iPhone client is unchanged.
5. **Server:** no SQL, setting or function change is needed for the website, so there is no new server file. Nothing was run on your Supabase.

**Tests**
- `node scripts/website-test.js` (72 checks) runs the real code with stand-ins. It covers:
  - the one address,
  - public versus local,
  - demo switches ignored,
  - Google and every email call returning to the sub-folder on the website while the apps keep their old values,
  - coming back from Google (signed in, cancelled, failed, address cleaned) and email links (confirm, new password),
  - Back (sheet, page, tab, leave),
  - the photo checks,
  - the page, the manifest and the icon sizes,
  - the site pages and `404.html`,
  - the privacy text in the app and on the website,
  - the word rules,
  - version 1.0.1,
  - the workflow.
- `node scripts/build-site.js /tmp/vm-site && npx electron scripts/website-browser-test.js /tmp/vm-site` (25 checks) opens the built website at its real address inside the test, with Supabase answered on this computer. It checks:
  - phone and PC widths, every file and font loading from the sub-folder,
  - the manifest and icons, version.json,
  - Back closing the area sheet and the sign-in page and then leaving from Home,
  - refresh and old addresses,
  - the site home buttons, demo switches doing nothing,
  - Arabic `lang`/`dir`, no Apple button,
  - nothing sent outside.

  Pictures are in `shots/web/`.
- **Only on real devices:**
  - the keyboard on iPhone Safari and Android Chrome,
  - the camera and gallery pickers,
  - Chrome's "Add to Home screen" prompt (if Chrome does not offer it, the hint tells people to use the browser menu),
  - the Smart App Banner,
  - a real Google sign-in on the website,
  - a real publish with your token.

### Tapping inside a text box no longer closes the keyboard (27 December 2026)
**The bug (real iPhone, chat box and others):** a tap to move the cursor, a double tap to select a word or a long press closed the keyboard and opened it again; the page jumped and the Select / Select All menu disappeared.
**The cause:** the shared "tap outside closes the keyboard" rule (`closeOnTap` in `src/ui/keyboard.tsx`) closed the keyboard as soon as a parent view was asked about a touch. When a text box is still the touch owner from the tap before, React Native skips the box and asks only its parents, so a tap inside the box looked like a tap outside.
**The fix (for the whole app: Screen and Sheet in `kit.tsx`, the chat page, and everything inside them):**
- The parent's `onStartShouldSetResponder` now only notes the touch and returns false. It never closes anything.
- Every text box is now `src/ui/TextBox.tsx` (React Native's TextInput with the same props and ref) and marks its own touches. A test checks that no page uses React Native's TextInput directly.
- The decision comes in the parent's `onTouchStart`, after the box's own mark. The keyboard stays when the touch started in any text box (the focused one or another one), when the touched view is the focused box, or when it is on the focused box measured on screen with 12 px around it (selection handles).
- Unchanged: tapping an empty area closes the keyboard, scrolling the page closes it, "Done" closes it, and buttons (Send, Make an offer, photo, chips) work with the first tap. A long message scrolling inside the chat box keeps the keyboard.
- Test: `node scripts/keyboard-test.js` (24 checks) runs the real `closeOnTap` and the real text box in a copy of React Native's touch rules. The order is: first tap in the box, second tap while the box is still the touch owner, double tap, triple tap / long press, a selection handle just outside the box, tap in another box, tap on an empty area, tap on Send, and scrolling inside the chat box. The old code (kept in `scripts/fixtures/keyboard-old.tsx.txt`) fails it; the new code passes.
- **Only on a real iPhone:** how it feels with UIKit's own text gestures. That means moving the cursor, the magnifier, dragging the selection handles, and the Select / Select All / Copy / Paste menu, with no jump, in every box (chat, offer and counter offer, new post, search, price filters, Edit profile, login, sign-up, codes, tickets, ratings, reports, Admin).

**Privacy manifest:** `app.json` → `ios.privacyManifests` → `NSPrivacyCollectedDataTypes` now also has **Search History** (saved searches) and **Coarse Location** (the area a person chooses; no GPS). Both are linked to the person, not used for tracking, and for App Functionality only, matching the App Store answers. No location permission was added: none on iPhone, still blocked on Android. Checked in the generated iPhone project's PrivacyInfo.xcprivacy. The version stays 1.0.0.

### Google on iPhone goes straight to Google (27 December 2026)
On iPhone the popup now says **"google.com"** instead of the Supabase address. Only this changed: Android and the web preview still use the way below (through Supabase), and `villagemarket://auth`, email codes, Sign in with Apple, the buttons, `setup.sql` and the functions did not change. Nothing was run on your Supabase.

- **The setting:** `GOOGLE_IOS_CLIENT_ID` in `src/config/server.ts` = `947395927535-ed5ftjnnkimag5fgoqrb27g22j9gd7o7.apps.googleusercontent.com` (an iPhone Client ID is public). An iPhone client has **no secret**, and none is in the project. If this value is emptied, the iPhone goes back to the Supabase way.
- **The return address** (the same in every step): `com.googleusercontent.apps.947395927535-ed5ftjnnkimag5fgoqrb27g22j9gd7o7:/oauth2redirect` (one slash).
- **The path on iPhone** (`signInWithGoogleIos` in `src/data/server/auth.ts`, only `expo-web-browser` and `expo-crypto`, no new package):
  1. Each tap makes a new random state, raw nonce and PKCE verifier (86 characters) from the phone's secure random numbers.
  2. The secure sign-in window opens `https://accounts.google.com/o/oauth2/v2/auth` with client_id, redirect_uri, response_type=code, scope "openid email profile", state, nonce (SHA-256 of the raw nonce, hex), code_challenge (SHA-256 of the verifier, base64url without "="), S256, prompt=select_account and hl=ar or en (the app's language).
  3. When Google comes back, the state must be the same, or it stops with the normal Google message.
  4. The code goes to `https://oauth2.googleapis.com/token` as a form with client_id, code, code_verifier, redirect_uri and grant_type=authorization_code (no secret).
  5. Google's id_token goes to Supabase with the raw nonce (`signInWithIdToken`), like Sign in with Apple. People who already used Google get the same account, never a second one.
  6. The code, the verifier and Google's tokens are never saved or logged.
- **After login, nothing changed:** the first name is filled from Google only when the profile has none; new people get the terms page; the app goes back to the page the person wanted.
- **Messages:** closing the window or Cancel on Google's page: back to the login page with no message. No internet: the offline message. Anything else: "Signing in with Google did not work…". A double tap opens only one window.
- **No internet check:** before the window opens, the app asks the phone whether it is online (`expo-network`, already in the app), so with no internet the window does not open and the offline message shows.
- **Tests:** `node scripts/google-test.js`: **71/71**. With stand-ins for Google, Supabase and the window, it checks the exact address and every value, a new state, nonce and verifier each time, the nonce pair, a wrong or missing state refused, the token request (form, the same redirect_uri, no secret), Supabase's call, cancel (close, swipe, Google's Cancel), no internet (before the window, before the token, before Supabase), Google and Supabase errors, a missing id_token, the first name rule, a double tap, nothing logged, no new package, and that Android, the web preview and an empty Client ID still use the Supabase way.
- **Only on a real iPhone** (cannot be tested on this computer): the popup text "google.com", Google's real page and account picker, Google accepting this Client ID and return address, Google's real token answer, and Supabase accepting the token (it needs the iPhone Client ID in Supabase's Google Client IDs, which you already added, and "Skip nonce check" OFF).

### Google sign-in turned on (26 December 2026)
`SIGN_IN_WITH` in `src/config/server.ts` is now `{ apple: true, google: true, facebook: false }`. The Web Client ID and its secret are only in Supabase (since 27 December the public iPhone Client ID is also in the app, see above). `setup.sql` did not change, and nothing was run on your Supabase.

- **The button:** "Continue with Google" / "المتابعة باستخدام Google" on iPhone and Android, with the official four-colour G.
  - It uses Google's own colours: white with a grey border in light mode, #131314 with a #8E918F border in dark mode.
  - It is the same height as the Apple and email buttons: they share one height, 54 px or taller if a label needs two lines.
  - Right to left in Arabic.
- **The path:**
  1. Supabase gives the Google page.
  2. It opens in the secure sign-in window inside the app (iPhone: ASWebAuthenticationSession; Android: Custom Tabs).
  3. It comes back to `villagemarket://auth`.
  4. The answer is read and the login is saved in the phone's secure storage. Android can send the same answer twice; it is used once.
  5. The app opens the page the person wanted, including the Sell page when login was asked from there.
- **Closing the window,** or tapping Cancel on Google's page, returns quietly to the login page.
- **When something fails:**
  - No internet shows the connection message.
  - Google or Supabase failing shows "Signing in with Google did not work. Try again, or continue with email." / "تعذّر تسجيل الدخول باستخدام Google. حاول مرة أخرى أو تابع بالبريد الإلكتروني."
- **First Google sign-in:** the short page asks only for what the server says is missing.
  - Google already gives the first name and the email, so they are not asked.
  - What remains: the area, the 18+/Terms box, and the phone, which stays optional.
  - A returning person with a finished profile sees no extra page.
- **Your steps in Supabase (once):**
  - Authentication → Sign In / Providers → **Google** → Enable, with the Client ID and secret from Google Cloud: a "Web application" OAuth client whose redirect URI is `https://hogpituryxkzjykkrkya.supabase.co/auth/v1/callback`.
  - Authentication → URL Configuration → Redirect URLs must include `villagemarket://auth`.
  - In Google Cloud's OAuth consent screen, publish the app (or add testers) so every account can sign in.
- **Tests:**
  - `node scripts/google-test.js` (31 checks then; 71 now) runs the real sign-in code with stand-ins for Supabase, the phone and the window. It covers iPhone and Android, cancel, dismiss, Google's Cancel, Google errors, no internet, Google not enabled, a refused answer, the window not opening, an answer arriving twice, the code form, email links and the web preview.
  - The click-through test now also opens the real sign-in page in light, dark, English and Arabic. It checks the official G and that the Google button is as high as the email button (pictures in `shots/flow/A5-google-*`).
- **Not tested here:** a real Google sign-in with your Google Cloud client and Supabase project, on a real iPhone and a real Android phone. That needs the steps above and the phones.

### Small fixes after testing on a real iPhone (26 December 2026)
Nothing was run on your real Supabase, and **setup.sql did not change** (none of these fixes needed it).

**1. "+ Sell something" asks for login**
- One shared login check (`src/core/loginGate.ts`) is used by every way to open the Sell page: the bottom "+", the empty Home button, My posts, "Sell another", Edit post, drafts and links.
- The Sell page also checks by itself: someone who is not logged in never sees it, and the login page opens instead.
- After logging in or signing up, the person arrives at the Sell page. "Not now", Back or a swipe returns them to where they were.
- Message, Buy / hold, save, report, profiles (where Block and Report are) and the Chats, My posts and Me tabs open the same login page when nobody is logged in.

**2. The right message when the login has ended**
- Posting, saving an edited post and sending a chat photo check the login first.
- If the login has ended, the post page shows "Please log in to post. Your photos and details are saved." / "سجّل الدخول لنشر إعلانك. صورك وتفاصيل إعلانك محفوظة." with a **Log in** button. Editing says "Please log in to save your changes…".
- After logging in, the same post comes back with all its photos and details. They are kept only for the same person.
- If the login ends by itself while someone is writing, the page stays open instead of jumping to Home.
- A chat photo shows "Please log in again to send this photo." with Log in, and the same chat opens after login.
- No internet: "No internet connection. Your photos and details are saved. Try again when you are online."
- The photo error now appears only for a real photo problem: the photo can't be read, is too big, or isn't an image.

**3. Name under the icon:** "VillageMarket", one word, on iPhone and Android, with no normal or special space. Checked after prebuild: Info.plist, en.lproj and Android strings.
- Arabic stays "سوق القرية".
- "Village Marketplace" inside the app, in emails and on the website is unchanged.
- The bundle id / package (com.villagemarketplace.app), the URL scheme (villagemarket) and the slug are unchanged.

**4. Dark mode:** text and icons on light green are now very dark green (#141A0C, 8.6:1). This covers:
- main buttons and their loading spinner;
- the selected "All" and the other selected categories;
- the active filter button;
- my chat bubbles (time 5.9:1) and the Send button;
- checkboxes and the ticks.

Text on the light error colour is also dark now (8.9:1). Light mode is unchanged.

**5. security_check.sql:** real data can no longer make it fail.
- S1 now checks that the buyer_prompt column is NOT NULL with default false, and looks only at a test sale made inside the script.
- Also fixed in the same way:
  - the settings the checks rely on (hold time, ask/hide days, direct chats per day) and the "Other" category name are set for the test only;
  - "post waiting for review" no longer counts real posts;
  - the "400.00" alert check looks only at test users.
- It still saves nothing.
- `db-test.mjs` proves it: it adds real-looking data (a normal new sale over 1 hour old, changed settings, a renamed category, a real post waiting for review, an old "400.00" alert). The check still passes, and all that data is unchanged afterwards.

**Tests**
- `npx electron . --flow-test shots/flow-test.json` taps through the app like a person (16 steps, pictures in `shots/flow`). Supabase is answered on this computer, so nothing reaches your server. It checks:
  - logged out with no posts: "+ Sell something" opens the login page, and "Not now" returns to Home;
  - the bottom +, the Chats, My posts and Me tabs, and links to Sell / Edit all open the login page;
  - logging in arrives at the Sell page;
  - the "login ended" message appears in English and Arabic, and after logging in the same post is back ("Blue sofa", 275).
- App tests: 375. Security check: 455. Function checks: 29. Workflow checks: 8.
- Dark-mode pictures: `shots/r21`.

**Not tested here**
- A real ended login on your Supabase project (tested with Supabase's documented answers and on this computer).
- Sending a chat photo with an ended login on a phone.
- The new name under the icon on a real iPhone home screen.
- Photos in the "login ended" test: the photo picker can't be used in the preview, so the test checks the title and price. The photos are kept the same way, by the same code.
- If the app is closed completely while logging in again, a new post comes back from its draft, but changes to an edited post are kept only while the app stays open.

### Fixes after checking (26 December 2026)
Nothing was run on your real Supabase in this round.

**Your steps, in order**
1. **SQL:** Supabase → SQL Editor → New query → paste all of `supabase/setup.sql` → Run.
   - It is safe on your current database: it deletes nothing, the TestFlight version you have keeps working, and it is safe to run again.
   - Then run `supabase/tests/security_check.sql`. "ALL 455 SECURITY CHECKS PASSED" means it is good.
2. **Functions:** paste the new `send-push`, `translate` and `apple-auth` files again (Edge Functions → each function → Code → Deploy).
3. **"Verify JWT" OFF for all three functions:** Edge Functions → each function → Details → "Verify JWT with legacy secret" / "Enforce JWT verification" → OFF → Save.
   - That switch can refuse valid users in projects with the new signing keys.
   - send-push still accepts only the database's own random secret.
   - translate and apple-auth check the login themselves: no login, a wrong login or an expired login gets 401, and nothing is read or sent.
4. **Emails:** Authentication → Emails → **Security**. Turn on **Password changed** and **Email address changed**, then paste `supabase/emails/password-changed.html` and `email-changed.html` with the subjects from `supabase/emails/SUBJECTS.md`.

**1. Offensive words**
- Words and contact details are now checked only in these cases:
  - a new post;
  - when the title, description or "What is wrong with it?" really changes;
  - a profile name only when the name really changes (also in "finish your profile").
- Changing the status, hold, price or hidden always works, even when Admin later adds a word an old post already has.
- `run_post_checks()` handles each post on its own. A post that fails is skipped and written to the database log; the others still run.
- When Admin adds a word, **Admin → Offensive words** lists the visible posts (on sale or on hold) that already have it. Each one has **Hide**; it is hidden with the reason "Not allowed" and the seller gets a short message.
- The app's post editor follows the same rule: editing only the price of an older post never shows the "offensive" message.

**2. send-push reuses Apple's token**
- One Apple token is made and used for about 45 minutes. It is kept in memory and in the new private table `apns_provider_token`; only the function (service_role) can read it, users never can.
- If two runs start together, both end up using the one token that was saved first. A restart of the function uses the saved token.
- 403 ExpiredProviderToken: a new token is made, then one more try.
- 429 or 5xx: a short wait, then one more try with the same token.
- The function log shows only `apns status=… reason=…`. It never shows the key, the token, the phone token or the message.

**3. TestFlight upload**
- The upload step has `set -o pipefail`. It also stops if altool's output contains an upload error (ERROR ITMS-, *** Error, UPLOAD FAILED, Failed to upload, Validation failed).
- "Uploaded" is printed only after a real success.
- macos-14 was removed from the list of Macs, because it has no Xcode 26.

**4. Emails**
- Two new emails without a code, in the same design: "Password changed" and "Email address changed" (old and new address).
- Both end with: "If this was not you, reset your password in the app and write to us." / "إذا لم تكن أنت، فأعد تعيين كلمة المرور في التطبيق وراسلنا."
- They always show Arabic and English.
- In dark mode, the whole email page is now dark, not only the card.
- Pictures are in `shots/emails` (password-changed and email-changed, light and dark).

**Tests added**
- `security_check.sql` W2: Admin adds a word that an active post and a held post already have. Then these all still work:
  - hiding and showing the post;
  - removing it;
  - selling it;
  - holding it, cancelling the hold and holding it again;
  - letting the hold end;
  - `run_post_checks`.
  A changed title with the word, or a new post with it, is still refused. The same is tested for names. Admin sees both posts in the list; a normal user cannot use that list.
- N2: Apple's token is shared, read back, replaced exactly once after "expired", renewed after 45 minutes, and users can't read it.
- `db-test.mjs`:
  - One post made to fail on purpose (only in the local test copy) does not stop `run_post_checks`.
  - Upgrade test: an old post from your current version gets a new word, and its price change and remove still work.
- `node scripts/functions-test.js` (29 checks) runs the three functions with stand-ins for Supabase and Apple:
  - token sharing, restart, the 45-minute limit, expired, 429, 500 and 503;
  - safe logs;
  - translate and apple-auth refuse no login, a non-token, a wrong signature, an expired login, the public key alone and "Basic" (all 401 before anything is read).
- `node scripts/workflow-test.js` (8 checks) runs the real upload step with a stand-in altool: a failure, or an error in the output with exit 0, fails the step; only a real success says "Uploaded".

**Not tested here**
- The real Apple push service, and the 20-minute token rule with your key.
- Supabase's real login check with your project's signing keys (tested with a stand-in that checks the signature and the expiry).
- A real TestFlight upload.
- The two security emails sent by Supabase. Their template words `{{ .Email }}` and `{{ .OldEmail }}` follow Supabase's documentation; check them once after turning the emails on.

### Logo (updated 27 December 2026)
**Logo:** the 9 files from `new-logo.zip` are used exactly as given: no redrawing, cropping, recolouring or compressing. The test (`scripts/flows-test.js`, "the 9 new logo files") checks each file's fingerprint (SHA-256), so a changed or old file fails.
- `assets/brand/app-icon.png` is the iPhone and App Store icon (1024 × 1024, full square, no transparency, no rounded corners). Apple rounds the corners.
- `assets/brand/adaptive-background.png` is the Android icon. It is the full background layer, with an empty transparent foreground (`adaptive-foreground-empty.png`, unchanged).
- `assets/brand/logo.png` (plus `logo-256.png` and `logo-128.png`) is the logo inside the app: Home, welcome and sign-in, sign-up, the code pages, Admin, the store side menu, the web preview and the loading screen. It is also the splash screen: logo.png in the middle on white (light) or #121410 (dark). The sign-in page shows it as it is (no extra corner rounding).
- `assets/brand/favicon.png` is the tab icon of the web preview.
- `web/site/logo.png` and `web/site/favicon.png` are the website's logo and tab icon. Every email loads `logo.png` from the website, so the emails show the new logo without changing their text or design.
- The Android notification icon `assets/brand/notification.png` is white on transparent (it looks empty on a white background; that is correct).
- The `new-logo` folder was deleted after copying.
- Pictures:
  - `shots/brand`: icons, splash light and dark.
  - `shots/logo27`: loading screen, login page and Home, in light and dark, English and Arabic, with the new logo.
  - `shots/emails`.

**Name under the icon:** (changed again on 26 December 2026, see "Small fixes after testing on a real iPhone") it is now "VillageMarket", one word, on iPhone and Android. Change it only in `app-name.json`.
- Arabic stays "سوق القرية".
- The full name inside the app and the App Store name do not change.

**Password rules:** they apply to a new account, a new password after "Forgot password?", and **Me → Settings → Change password**.
- At least 8 characters, one capital letter, one small letter and one number 0-9. If Arabic digits are typed, a note asks for 0-9.
- Two fields, "Password" and "Confirm password", with a live list that ticks each rule. "Passwords do not match." shows under the second field when they differ.
- Every password field has an eye button and allows paste. The iPhone can suggest a strong password that follows these rules.
- Logging in has one field and never checks the rules, so older passwords still work.
- Server answers:
  - "same_password" shows "This is your current password. Choose a different one." under the first field. Before, the app showed a general error.
  - A weak password shows the same list.
  - An expired code or login says so and offers "Send a new code".
- Leaving without saving keeps the old password.

**In Supabase (your step):** Authentication → Providers → Email → Password requirements: minimum length 8, and "Lowercase, uppercase letters and digits".

**Not tested here:**
- The real icon and name on an iPhone home screen, and on an Android launcher.
- The splash on a device.
- The iPhone's strong-password suggestion and autofill.
- The real server's password answers. They were tested against Supabase's documented error codes, not your project.

### App Store version (26 December 2026)
Nothing was run on your real Supabase in this round. Everything below is ready; do the steps in this order.

**Your steps, in order**
1. **SQL** — Supabase → SQL Editor → New query → paste all of `supabase/setup.sql` → Run. Safe on your current database: it deletes nothing, the TestFlight version you have keeps working, and it is safe to run again. It changes `phone_required` to false **one time only** (a marker remembers it; if you set it back to true later, running the file again keeps your choice). It also adds: the offensive-words list, visitor browsing functions, saved translations, Apple sign-in tokens, the push trigger (pg_net + a random secret in `app_secrets`), the Admin decision for "I didn't buy this", the space-used numbers, and **only the rights the server functions need** for `service_role` (written one by one, because "Automatically expose new tables" is off). Then run `supabase/tests/security_check.sql`: "ALL 430 SECURITY CHECKS PASSED" = good.
2. **Functions** — Supabase → Edge Functions → Deploy a new function → "Via editor". For each, paste the ONE file and use exactly this name:
   - `send-push` ← `supabase/functions/send-push/index.ts`. Switch **"Verify JWT"/"Enforce JWT verification" = OFF** (the database calls it with its own random secret; other calls are refused).
   - `translate` ← `supabase/functions/translate/index.ts`. Switch **"Verify JWT" = OFF** (the function checks the login itself; see "Fixes after checking").
   - `apple-auth` ← `supabase/functions/apple-auth/index.ts`. Switch **"Verify JWT" = OFF** (the function checks the login itself).
3. **Secrets** — Edge Functions → Secrets → add: `APNS_KEY` (full text of the APNs .p8 file), `APNS_KEY_ID`, `APPLE_TEAM_ID`, `TRANSLATOR_KEY`, `TRANSLATOR_REGION`, and (recommended) `SIWA_KEY` + `SIWA_KEY_ID` (a key with "Sign in with Apple"; if missing, the APNs key is used, which works only if that key also has Sign in with Apple ticked). Never put any of these in the app or GitHub.
4. **Sign in with Apple** — developer.apple.com → Identifiers → `com.villagemarketplace.app` → tick **Push Notifications** and **Sign in with Apple** → Save. Keys → + → tick "Apple Push Notifications service (APNs)" and "Sign in with Apple" (choose the app id) → download the .p8 once (that is APNS_KEY / SIWA_KEY; the Key ID is shown). Supabase → Authentication → Sign In / Providers → **Apple** → Enable → "Client IDs": `com.villagemarketplace.app` → Save (no Services ID or secret needed for the iPhone's own window). Turn on automatic identity linking if your project shows the option (same verified email → one account, never a second).
   **Google (ON since 26 December 2026; see "Google sign-in turned on")** — Google Cloud Console → APIs & Services → OAuth consent screen (External, app name, support email) → Credentials → Create OAuth client ID → **Web application** → Authorized redirect URI `https://hogpituryxkzjykkrkya.supabase.co/auth/v1/callback` → copy the Client ID and Secret → Supabase → Providers → Google → paste, Enable. Authentication → URL Configuration → Redirect URLs: `villagemarket://auth`. `google: true` is already set in `SIGN_IN_WITH` (`src/config/server.ts`). Facebook stays OFF.
5. **Website** — on GitHub: Settings → Pages → "Deploy from a branch" → choose your branch and the folder that contains `web/site` (if Pages only offers `/` or `/docs`, copy the files of `app/web/site` into a `docs` folder at the top of the repository). The address becomes `https://villagemarketsa.com/` with `logo.png`, `privacy.html`, `terms.html`, `support.html`, `delete-account.html`. Put the Privacy and Support addresses in App Store Connect (App Privacy / Support URL).
6. **Email** —
   - Gmail: turn on 2-Step Verification for villagemarket.help@gmail.com → Google Account → Security → **App passwords** → make one for "Supabase" (16 letters).
   - Supabase → Authentication → Emails → **SMTP Settings** → Enable custom SMTP: Sender email `villagemarket.help@gmail.com`, Sender name `Village Marketplace | سوق القرية`, Host `smtp.gmail.com`, Port `465`, Username `villagemarket.help@gmail.com`, Password = the app password (only here, never in the app, GitHub or setup.sql).
   - Authentication → Rate Limits → "Emails per hour": 30 (Gmail allows about 500 a day).
   - Authentication → Providers → Email: **Email OTP length = 6**, **Email OTP expiration = 600** seconds (10 minutes); turn **"Secure email change" OFF** (one code to the new email).
   - Authentication → Emails → Templates: for each template paste the file from `supabase/emails` into "Message body" and set the subject from `supabase/emails/SUBJECTS.md` (Confirm sign up, Reset password, Change email address, Magic link, Invite user, Reauthentication). They use `{{ .Token }}` (the code), not links.
   - **Turn "Confirm email" ON only after** the SMTP test email arrives and the templates are pasted (Authentication → Providers → Email → Confirm email). Existing accounts still log in as before.
7. **Push switch** — after steps 1–4: SQL Editor → `update public.settings set value = 'true' where key = 'push_enabled';` (to stop: `'false'`). The app side is already ON (`PUSH_ENABLED = true`). Then run the **TestFlight** workflow (Actions → TestFlight → Run workflow).

**What changed (by part)**
0. setup.sql only; one paste-ready file per function; service_role gets only: select on app_secrets, settings, notification_prefs, chats, blocks, notifications, posts, messages; select+delete on push_tokens; select+insert+update on post_translations, message_translations, translate_usage; select+insert+update+delete on apple_tokens.
1. **Push on iPhone**, straight to Apple (APNs, production for TestFlight and the App Store) from `send-push`. New alerts are sent by the database through pg_net with a random secret; a failed push never stops the alert or the message (tested). The same rules as before: each phone's language, no phone numbers, emails, links or sold prices, nothing from blocked people, Settings > Notifications. The app saves the APNs token (`getDevicePushTokenAsync`), removes it at log out and when Apple rejects it; tapping a notification opens the right chat, post or window also from closed, never twice; no phone banner while the app is open (the app's own banner is used, none for the open chat); the red number on the app icon = unread alerts. A friendly page "Get told when someone messages you." after the first post or message (existing users see it once in Chats); Settings > Notifications shows On/Off with "Open iPhone Settings". Android push prepared, OFF. **Signing:** the TestFlight workflow archives without signing, signs the app ad hoc WITH the entitlements file, exports for the App Store, checks with `codesign` that `aps-environment = production` and Sign in with Apple are there (stops with a clear message if not) and only then uploads. `withNoPaidEntitlements` keeps both only when `KEEP_PAID_ENTITLEMENTS=1` (TestFlight); the SideStore build stays without them (checked with prebuild both ways).
2. **Sign in with Apple** with the iPhone's own window (`expo-apple-authentication` + `signInWithIdToken` with a nonce; no web page, no Services ID) and Apple's own button, the same size as the others; Google opens in a secure in-app window (`expo-web-browser`), ON since 26 December 2026; Facebook OFF. After the first sign-in only what is missing is asked (never a name or email Apple/Google gave; private relay emails are fine). Deleting the account also cancels the Apple sign-in through `apple-auth` (the account is deleted even if Apple does not answer).
3. **Phone optional**: "Phone number (optional)" + "Used only for safety and support. Other users never see it." at sign-up, after Apple/Google and in the profile (add, change, remove). Same checks when a number is entered. The server rules (`can_act`, sign-up, `complete_profile`, `my_profile_missing`) and the app follow `phone_required` (read before login with `public_settings()`).
4. **6-digit email codes** (confirm account, forgot password, change email) on a page with 6 boxes: paste and iPhone autofill, "Send again" after 60 seconds, wrong/expired messages, `verifyOtp`. Forgot password always says "If this email has an account, we sent a code" and explains Apple/Google log-in. A sign-up waiting for its code can be continued later from the sign-in page. Email templates: `supabase/emails` (pictures in `shots/emails`).
5. **What Apple checks**: browse without an account (Home, search, filters, a post, seller first name and rating) through safe functions only; "Log in to continue" for posting, messages, offers, Buy, saving, reporting and profiles, then back to the same post. Offensive words (Arabic and English, other spellings caught, normal words pass) refused in posts, names, ratings and first messages, on the phone and on the server; later messages hidden behind "Show message"; Admin edits the list (Dashboard → Offensive words). Report and Block on every post, profile and chat; Admin gets an alert at once and sees reports older than 12 hours first. Stores, "Soon" and demo are gone from the App Store version (code kept). Delete account is a row in Me with what is deleted. Privacy manifest updated.
6. Privacy page = your text with headings; Terms got the two sentences, a new date and version 2 (everyone accepts again); links on the sign-up page and in Me; `web/site` website (no trackers).
7. **Motion**: pages slide in from the right (English) or left (Arabic) with the old page moving behind, Back reverses it, swipe from the edge to go back (follows the finger, cancels if let go early), 300 ms soft slow-down, no flash; tabs fade quickly; bottom windows and "Are you sure?" slide/fade and can be dragged down; the new-post page slides up; light vibration for sending, holding and "Sold!"; a fast double tap never opens a page twice; Reduce Motion is followed.
8. **Translation without downloads**: device translation, the Download button, its status and the Home card are removed (`expo-translate-text` uninstalled). The `translate` function (Azure) gets only ids; posts are translated once for everyone, chat messages only for the two people; limit 300 calls / 40,000 letters per person per day; visitors see saved translations; contact details are not sent. Auto translate is OFF until the person agrees once ("To translate, the text of posts and chats is sent to Microsoft."). Any failure shows the original. (Also fixed: a failed first try could block every later try.)
9. **Buyer's window**: moves above the keyboard and scrolls; while typing it becomes compact so the comment, the price field and Send always fit (pictures with a keyboard: `shots/r18`). "Wrong price?" and "I didn't buy this" are two equal buttons (44 high, border, soft background, icon). The page behind says "You bought this" / "Sold". **Loophole closed**: if the seller already rated the buyer, "I didn't buy this" waits for Admin (Dashboard → "I didn't buy this" to review → "Remove the buyer and ratings" or "Keep"); both are told.
10. **Colours**: white pages, #F4F5F1 cards and fields, olive as the only accent, and a full dark theme; Me > Settings > **Appearance**: Light / Dark / System (default), saved on the phone, changes at once, System follows the phone. All page colours come from the theme (no fixed colours left in pages, also Admin and the locked store pages); splash, status bar, keyboard, windows and the area behind pages follow it.
11. **Saving**: photos at most 1280 px (~250 KB) + a 400 px copy for lists, kept on the phone; no server calls while the app is in the background; Admin Dashboard shows database size and photo storage (warning at 70%); the build workflow makes only the Android .apk after a push (it replaces the .apk in "latest", the .ipa stays) and the SideStore .ipa only with "Run workflow".
12. **Checks**: 430 database security checks (visitors get only safe fields of visible posts, no token or private translation can be read by others, strangers cannot call the functions, a failed push never stops a message, phone optional, offensive words, the Admin decision), the upgrade test (current setup + data, new setup twice, nothing lost) and the one-time phone change; 335 app tests; TypeScript; expo-doctor 17/17; prebuild iOS and Android (TestFlight and SideStore); secret search clean. App Store screenshots: `store-screenshots/` (6 Arabic + 6 English, 1320 × 2868).

**Privacy text — please check these sentences against reality** (I did not change your text):
- "Supabase stores the data in Germany": true only if your project's region is Frankfurt (eu-central-1). Check Supabase → Project Settings → General.
- "You can … get a copy": the app has no "download my data" button; a copy is possible by writing to us. Either keep it (answer such emails) or ask me to add an export.
- "Apple and Google handle sign-in": both are ON (Apple on iPhone, Google on iPhone and Android).
- "We will tell you in the app before important changes": the Terms are asked again in the app when they change; a change of the Privacy Policy alone does not show anything yet.

**Not tested here (needs your server, real iPhones or GitHub's Macs)**: push delivery and badge, Sign in with Apple, Google sign-in, real email codes, the translate function with your Azure key, the TestFlight signing/upload steps, and the motion and swipe on a real iPhone. The web preview cannot open a real keyboard: the keyboard pictures use a stand-in of the same size.
**What Apple may still question**: the app needs your developer name on the App Store page (privacy section 1); the review team needs a working test account (give one in App Review notes); Sign in with Apple must work on their device (the App ID needs the capability, step 4).

### New features, bug fixes and TestFlight (26 December 2026)
**Your real Supabase was not touched** in this round (no accounts, no data, nothing run). When you are ready, run the new `supabase/setup.sql` yourself (SQL Editor → New query → paste → Run), then `supabase/tests/security_check.sql` ("ALL 377 SECURITY CHECKS PASSED" = good). It deletes nothing and the app version you have now keeps working: new columns use `add column if not exists` (`chats.kind`, `sales.buyer_prompt`, `buyer_seen_at`, `buyer_denied_at`, `denied_buyer_id`), new things use `create … if not exists` (table `sale_claims`, setting `direct_chats_per_day` = 10). Tested here on a copy of your current setup with accounts, posts, chats, offers, a hold and a sale: run twice, every row kept, all checks pass.

1. **After posting:** the full post as buyers see it (all photos, title, price, condition, "What is wrong with it?", category, area, description, time) with "Your post is live" / "تم نشر إعلانك", **Edit** and **Done** (Done and Back open My posts, never the posting form), and Share to WhatsApp. **Manage post** (opening my own post later): the same full post with **Edit** and **Sold!** / "تم البيع!"; no Remove button there. **Sold!** → who bought it (the person holding it first, then people who chatted, "Someone else", "I didn't sell it, remove it") → price → "Nice sale!" → rate the buyer. **Remove post** / "حذف الإعلان" is at the bottom of the Edit page, with a confirmation.
2. **Holds in Chats:** a hold (with "Buy" or an accepted offer) moves the chat to the top of the seller's list (also with no messages, also if it was deleted from the list), with a soft olive background, the buyer's first letter and "On hold for Ahmed · 1:42 left"; unread until opened. The buyer sees "You are holding this · 1:42 left". Inside the chat one small centred line: "Ahmed put this on hold for 2 hours". The hold alert opens this chat. Cancelled, ended or sold: the badge changes at once on both phones (live update of the holds table).
3. **Message from a profile:** "Message" / "مراسلة" on other people's profiles (not my own, not deleted, not blocked). One direct chat per two people, whoever starts it, marked with its own type `direct` (old chats whose post was deleted keep type `post` and stay closed). No offers, hold, item card or item quick replies; text, photos, translation, alerts, unread count, report, block and "Delete chat from my list" work the same. The server refuses blocked or suspended people without saying who blocked whom, and allows 10 new direct chats a day (`settings.direct_chats_per_day`). `can_message`, `my_chat_states`, alerts and reports know the new type; Admin still reads only reported chats.
4. **The buyer's window after "Sold":** when the seller chooses an app user, the buyer gets a window sliding up from the bottom with the item photo: "Congrats! You bought {item} for SAR {price}" (the price the seller entered), "How was {seller}?", 5 large stars, a comment, Send and Later; "Wrong price?" (once per sale, saved apart in `sale_claims`; the seller gets "Ahmed says the price was SAR 80. Update it?" with **Update** / **Keep mine**; nothing changes for the seller until they answer) and "I didn't buy this" (after a confirmation: off the sale, the sale stays as "Someone else", its ratings are removed and both rating totals corrected; the seller and Admin are told). It opens within a few seconds (never while typing) or the next time the app opens, once per sale, one at a time; the "You bought…" alert opens it; My purchases keeps everything after "Later". Not for "Someone else", sales from before this update, or after a block. Only the seller, that buyer and Admin can see a sale's price; the buyer never sees the seller's total.
5. **Chat list:** the empty photo box came from a post the buyer can no longer read (Admin hid it): it now shows a soft grey box with a pause sign and "This post is not available right now" (no reason, the chat stays paused; the photo and title come back when the post is shown). Removed posts stay under "Closed chats". While a post loads: a light placeholder, never an empty box. Messages, previews, titles, descriptions, reviews and alerts take their direction from their own text (an Arabic sentence on an English screen keeps its full stop on the right). "Yes, it is still available." is not offered while the item is on hold or sold.
6. **Wrong error when posting (title "d"):** the cause was that every refusal from the server was shown as "Check the connection". Now the form checks first, with the same limits as `setup.sql` (title 2–80, description up to 2,000, price 0–1,000,000, "What is wrong with it?" 2–300 when needed, category, condition and area chosen, 1–6 photos); photos upload only when everything is right; the message is shown in brown under the wrong field and the page scrolls to it ("Write a title with at least 2 letters." / "اكتب عنوانًا من حرفين على الأقل."). A server refusal says why in simple words (contact details, too many, account paused, profile not finished, photo problem); "Check the connection" only when the internet or server cannot be reached; anything else "Something went wrong. Try again or contact us. Code: E…". The same messages are used for sign-up, profile, chat, offers, ratings, reports and tickets. What was typed stays, and one post id per form means a second try never makes a second post.
7. **New app id:** `com.villagemarketplace.app` for iPhone and Android (the link scheme `villagemarket://`, the name, the icon and the file names stay). A new install only needs a login.
8. **TestFlight** (see "Start the TestFlight build" below). The old build that makes the unsigned .ipa and the .apk is unchanged.
9. **What Apple checks:** camera and photo reasons in Arabic and English; the location permission is removed (it was only for the store map, which is locked; the pin, search and map links still work) and `expo-location` was uninstalled; Android also blocks location, microphone and storage-writing permissions. `ITSAppUsesNonExemptEncryption` = NO (normal HTTPS only). A privacy manifest (`PrivacyInfo.xcprivacy`) lists the data the app collects (name, email, phone, photos, posts and messages, account id: used only to run the app, no tracking) and the system data it reads. `UIDesignRequiresCompatibility` keeps our own design on iOS 26 when built with Xcode 26. Push and Sign in with Apple stay OFF (the workflow stops if either is turned on).

**Start the TestFlight build**
1. Once, in App Store Connect → Apps → **+ New App**: platform iOS, name "Village Marketplace", primary language, bundle id **com.villagemarketplace.app** (if it is not in the list: developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → + → App IDs → App → bundle id `com.villagemarketplace.app`, no capabilities), SKU e.g. `villagemarketplace`.
2. Your API key (Users and Access → Integrations → App Store Connect API) must have the **Admin** role, so Xcode can make the App Store certificate and profile for you (cloud-managed by Apple; no test devices needed).
3. On GitHub: your repository → **Actions** → **TestFlight** (left list) → **Run workflow** → keep "macos-15-intel" and "Xcode_26.3" (if GitHub has no free Mac, run again and choose another Mac, or "newest Xcode 26 on this Mac") → **Run workflow**.
4. It takes about 30–60 minutes. It stops at once with a clear message if a secret is missing. The log shows the Xcode versions and the build number (it goes up on every run). The key file and the signed app are deleted at the end, and nothing is saved as an artifact or release.
5. App Store Connect → TestFlight: the build appears after Apple's processing (5–30 minutes). Add yourself as an internal tester and install it with the TestFlight app. Answer the export-compliance question with "No" if asked (it is already set in the app).

**Not tested here:** the TestFlight workflow itself (it needs GitHub's Macs with Xcode 26 and your secrets; this computer can't run Xcode builds). If a package does not build with Xcode 26, the log will show it; send it to me and I will make the smallest fix (Expo was not upgraded). Also not possible here: two real phones on the real server (holds and badges arriving, the buyer window, direct messages, the new error messages). All of these were tested on the local test database and in the app tests: 377 database security checks (direct chats, holds, sale prices and the buyer's price unreadable by a third person, "I didn't buy this", old closed chats), the upgrade test, and 312 app tests.

### Fixes from your test on the real server (25 December 2026)
**What you do now:** run `supabase/setup.sql` again (SQL Editor → New query → paste → Run). It is made for a database that already has real accounts, posts, chats and sales: it never deletes or resets anything. New columns on existing tables use `alter table … add column if not exists` (chats: `buyer_hidden_at`, `seller_hidden_at`); new tables (`push_tokens`, `notification_prefs`) use `create table if not exists`; new settings (`profile_required` = on, `push_enabled` = off) are only added if missing. Tested here: the old live setup + accounts, posts, chats, messages, offers, a hold and a sale → new setup run twice → every row kept, and all security checks still pass on that upgraded copy. Then run `supabase/tests/security_check.sql` once: "ALL 311 SECURITY CHECKS PASSED" = good. Accounts made before the terms box existed are asked to accept the terms once (the server now needs a first name, accepted terms, an email and a phone before posting, messaging, offering or holding).

1. **Offers:** the offer card is 80% of the screen wide; Accept, Decline and Other price are full-width buttons on their own lines, so no word is broken or cut (Arabic, English, small phones, larger text). "Accepted: SAR 2,250. Held for 2 hours." shows once (the server no longer writes a second one, and old chats hide the old duplicate). While the item is held after an accepted offer, the chat's item card shows "Agreed price: SAR 2,250".
2. **Cancel hold:** on the post page and in the chat the seller sees "On hold for <name>", the time left and **Cancel hold**; the buyer has Cancel hold in the chat. Both confirm first: "Cancel the hold? The item will be available for everyone again." The other person gets an alert.
3. **Rating:** Send works once (the button waits for the server). After success: "Thank you for rating.", the page closes and opens My posts → Sold (seller) or My purchases (buyer). Already rated: "You rated this" with your stars, no form. Every button in the app now ignores a quick second tap; Post, Save sold price, Correct price, offers and chat Send also lock themselves until done.
4. **Removed posts ("Didn't sell"):** only the seller and Admin can read the post and its photo list (server rule). Buyers see "This item is no longer available" on the post, in Saved items and from old links. The chat closes for both people and moves to **Closed chats** with no photo, title or price; old messages stay readable; Block, Report and **Delete chat from my list** work (only your list; a new message brings it back). Putting the post back reopens the chat. Chats of sold items do not change.
5. **Posts hidden by Admin:** all its chats are paused for BOTH people (the server refuses messages, photos and offers in `can_message`, `make_offer`, `answer_offer`). In place of the text box: "This chat is paused while we review this post. Thank you for your patience." / "تم إيقاف هذه المحادثة مؤقتًا أثناء مراجعة الإعلان. شكرًا لتفهمك." Any hold ends and open offers are cancelled; the buyers get "An item you were talking about is not available for now." (no reason, the seller is not named). Old messages stay; Block, Report and Contact us work. Show again reopens the chats.
6. **First tap on "Message" — the real cause:** the chat page asked the server "can I send here?" before the server had finished making the new chat, got "no", and showed "can't send". Now the page waits until the chat exists (short "Getting the chat ready…"), and shows "You can't send messages in this chat" only when the server clearly answers no (never while loading or after a connection error). The first message waits for the chat and is always delivered; one chat per buyer and post (database rule).
7. **New sign-in page:** app icon, "Village Marketplace", "Welcome", then Continue with Apple (black), Google (white, thin border), Facebook (blue) and email (olive), all the same size with the official marks; "By continuing, you agree to our Terms of Use and Privacy Policy", language and Contact us. "Continue with email" opens one page with **Log in** / **Create account** and "Forgot password?". After Apple, Google or Facebook a short **Finish your profile** page asks for first name, phone, area, the 18+/Terms box and the email if missing; the server refuses posting, messages, offers and holds until it is finished. Each provider has its own switch, `SIGN_IN_WITH` in `src/config/server.ts`: Apple ON, Google ON, Facebook OFF (hidden); demo mode shows all of them.
8. **Profiles:** one page for everyone: first name, member since, rating and reviews, items sold (a number), items for sale or "No items for sale". Never a phone, email or SAR amount (tested on the server). Block and Report are in the "…" menu. The seller opens the buyer's profile from the chat name, an offer, the hold and "Who bought it?". Blocked people can't open each other's profile.
9. **Alerts inside the app:** banners for new messages, offers, holds, cancelled holds, sales, hidden posts and ticket answers; tap opens the right page; none for the chat you have open. Red numbers on the Chats tab (unread chats) and on the bell on Home (unread alerts). Alerts page: newest first, unread bold, **Mark all as read** (saved on the server). Coming back from the background reloads missed messages and alerts.
   **Live updates tested on your real Supabase:** a temporary test account (deleted straight after; you may see one "New ticket" alert for it) received its live update in under 1 second, so the server side works. **The bug was in the app:** (a) when the live connection was *closed* (for example when the login runs out while the phone sleeps, because it is not refreshed in the background) the app only reconnected on errors, never on a close, so it stayed silent until restarted; (b) reconnecting re-used the same channel name while the old one was still closing, and the Supabase library hands back that closing channel, so the reconnect could fail. Now any close or error reconnects with a fresh channel and reloads what was missed, and the connection is checked when the app comes back, when the login refreshes and every 30 seconds.
10. **Push notifications (prepared, OFF):** one switch, `PUSH_ENABLED = false` in `src/config/server.ts` (and `push_enabled = false` in the database). While OFF nothing is asked or sent; the app never says pushes work. Prepared: private `push_tokens` table (only the owner can read or delete its own; tested), token saved after asking permission once after the first message or first post ("Get told when someone messages you."), removed at log out and with the account; **Me → Notifications** with Messages, Offers and holds, Saved searches and Tickets (these already choose which banners pop up); server function `supabase/functions/send-push` (same alerts, the person's language, numbers and emails hidden, never a sold price, never from a blocked person). No push entitlement is added.
11. **Small fixes:** the "Nice sale!" party icon has room (not cut) and sits lower so the thank-you banner doesn't cover it; a quick question ("Is it still available?") disappears for you in that chat once you sent it.

**Turn on Sign in with Google** (free): Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application) → Authorized redirect URI: `https://hogpituryxkzjykkrkya.supabase.co/auth/v1/callback` → copy Client ID and Client secret → Supabase → Authentication → Sign In / Providers → Google → paste, Enable → set `google: true` in `SIGN_IN_WITH` and build again.
**Turn on Sign in with Facebook** (free): developers.facebook.com → Create app (Consumer) → add Facebook Login → Valid OAuth Redirect URI: the same Supabase callback address → copy App ID and App secret → Supabase → Providers → Facebook → paste, Enable → `facebook: true` → build again. Some Facebook accounts have no email: the app asks for one and sends a confirmation link.
**Turn on Sign in with Apple** (needs the paid Apple Developer account, $99/year): developer.apple.com → Identifiers → a Services ID with Sign in with Apple, return URL = the Supabase callback address → Keys → a Sign in with Apple key → Supabase → Providers → Apple → Services ID, Team ID, Key ID and the key → Enable → `apple: true` → build again. It uses Apple's web sign-in page, so no entitlement is added and SideStore installs keep working.
**Turn on push notifications:** iPhone needs the paid Apple account ($99/year) and a build with the push entitlement (so not a SideStore install with a free account) plus an EAS project id; Android needs a free Firebase project (google-services.json) — EAS can set both up (`eas credentials`). Then: Supabase → Edge Functions → deploy `send-push`; Secrets: `PUSH_WEBHOOK_SECRET` = a long random text; Database → Webhooks → on INSERT into `notifications` → the `send-push` function with header `x-push-secret` = that text; `update public.settings set value = 'true' where key = 'push_enabled';`; set `PUSH_ENABLED = true` and build again. The Expo push service is free; Supabase Edge Functions include 500,000 calls a month on the free plan.

**Can't be tested on this computer (please test with two phones):** the first tap on Message on a new post, offers (accept, decline, other price), cancelling a hold from each side, rating once, removing and putting back a post, Admin hiding and showing a post, and banners/red numbers arriving within seconds — including after the phone was locked for more than an hour. Also Apple/Google sign-in (ON now) and Facebook sign-in (OFF). Everything else was checked here: 311 database security checks (including all the new points), the upgrade test, 278 app flow tests, and screenshots in Arabic and English on a small phone, a large phone and a tablet.

### Must change before real users
0. Note: creating a user from the Supabase dashboard (Add user / Invite) also needs a phone number now; put it in the user metadata as `{"phone":"05…"}`, or turn the rule off for a moment with `update public.settings set value = 'false' where key = 'phone_required';` (and back to `'true'` after).
1. **Turn email confirmation ON** (Authentication → Sign In / Providers → Email → Confirm email) and set up a real email sender (Authentication → Emails → SMTP), because Supabase's built-in email is only for testing and sends very few emails per hour.
2. Turn on **Leaked password protection** if your plan has it, and check the **Rate limits** page.
3. Look at **Advisors → Security Advisor** in Supabase and fix anything it lists.
4. Turn on Apple, Google or Facebook sign-in and push notifications when you want them (steps above); decide whether to turn on the ticket email copy and the share page; consider a daily database backup plan.
5. Remove or move away the demo mode before the store version if you don't want sample data in the app (`DATA_MODE` stays `'server'`).

## Marketplace first, stores later
All store code is kept but **locked**. The switches are in one file, `src/config/features.ts`:

| Setting | Now | What it does |
|---|---|---|
| `STORES_ENABLED` | `false` | `true` brings back stores, products, bookings, orders, cart, payments, holds, refunds, app balance, "Add my store", store mode, tablet mode, store terms and store help, without the old 3% sale fee. |
| `SHOW_STORES_SOON` | `true` | Shows the **Stores · Soon** tab on Home. `false` hides it completely. |
| `WEB_LINK_BASE` | `''` | Put the website address here later and shared posts will include a link to the post. |

While locked: store timers, sounds and alerts don't run, old store links open **Coming soon**, and Admin sees the store interest list. **Admin → Settings → Demo: stores open** turns stores on in the demo only, so you can test both sides.

### How to test in demo mode (`DATA_MODE = 'demo'`, sign in with an email, code always 123456)
Demo accounts on the first screen or **Me → Demo accounts**: **User 1** (has sold items), **User 2**, **User 3**, **New user**, **Admin**. All share the same data on one phone. Demo accounts have private demo phone numbers (+9665000000NN); demo sign-up asks for email and phone too. **Me → Reset demo data** puts everything back.

1. **Post:** tap **+**: photos, title (a category is suggested), price, one of 6 conditions ("Needs repair" and "Not working / for parts" ask *What is wrong with it?* and show it on the card), area, optional description, *Leaving soon*. No phone numbers, emails or links (contact is through the app chat only). Leave half-way and it is saved as a draft. After posting you can **Share to WhatsApp** (text only).
2. **Search:** type *sofa* or *كنبة*; أ/إ/آ/ا, ة/ه and ى/ي count as the same; small typos work (*sofaa*). Filters: category, price from–to, condition, area, date posted, leaving soon, with photos; each shows as a tag with x, plus **Clear all**; sort Newest / Lowest / Highest. Nothing found → **Save this search** (Me → Saved searches); a new matching post sends an alert.
3. **Offer:** User 2 opens User 1's post → Message → **Make an offer**. User 1: **Accept** (holds the item 2 hours and fills in the sold price), **Decline** or **Other price**.
4. **Sell:** User 1 → My posts → the item → **Remove post** → *Who bought it?* (people who messaged, or Someone else; small **Didn't sell, remove**) → *How much did you sell it for?* (editable) → **Nice sale!** with Total sold. Both sides rate each other when the buyer is an app user; the buyer never sees the price. The seller can correct the price later from the sold post.
5. **Total sold:** Me shows the total, item count and this month, *Other users can't see this.* User 2 sees only the number of items User 1 sold. Admin sees totals (Users → a user).
6. **Saved items:** price drop (old price crossed out), on hold and sold alerts.
7. **Old posts:** Admin → Settings → Demo time: **+14 days** → the seller is asked *Is it still available?* (Yes / Sold / Remove); **+7 days** more without an answer → hidden from Home, still in My posts.
8. **Report and block:** on a post or in a chat; "Are you sure?" before blocking, removing a post and deleting the account.
9. **Admin:** Dashboard (today / week / month / all), Posts (hide), Users (warn, suspend, user page), Reports (hide post, read the reported chat only, close with a note), Stores (interest list), Settings (categories, demo switch).

### Done in this update
Stores locked behind one switch with a Coming soon page (Tell me when it opens, I own a store); all sale fees and "You owe / Pay now" removed and old unpaid sale fees cleared (accounts, posts, sales and chats kept); one account with Home · Chats · + · My posts · Me; Remove post flow with Nice sale; private Total sold; 6 conditions; category icons (Admin can edit; not-allowed list in Help and in Report); search in both languages with filters, tags, sort and saved searches; offers in chat; seller profile without phone; quick questions; saved-item alerts; still-available checks; You may also like; drafts; WhatsApp share (text only; WhatsApp contact removed later); safety tip; Admin pages; "Are you sure?" dialogs; tablets show 3–4 columns of items.

### Simulated in the demo
Sign-in code 123456; sample data; the store side (when turned on in the demo) uses a TEST payment sheet with no real payment company; shared posts have no web link yet (`SHARE_BASE_URL` empty); map search uses the public OpenStreetMap search; translation on the web preview uses a small phrase list.

### Not finished
- No store work was left half-done; it is all locked and returns as it was (without the 3% sale fee).
- The GitHub build run and tests on a real phone (WhatsApp sharing with a photo, translation, keyboard, photos) still need to be done by you.
- Real payments and a website for shared links are for later. (The real server is done: see above.)


## Put it on GitHub
The **contents of this folder** are the repository root. Commit and push to `main` with GitHub Desktop. GitHub Actions (`.github/workflows/build.yml`) then:
1. builds an unsigned iPhone file **VillageMarketplace.ipa** (Xcode 16.4, Release, JavaScript inside),
2. builds **VillageMarketplace.apk** with `assembleRelease`,
3. replaces the release **latest** with the new files.
If a build fails, the summary lists the lines with "error:" or "Error:".

## Stores (locked for now): earlier notes
These notes describe the store side. It works again when `STORES_ENABLED` is `true` (or the Admin demo switch is on); the 3% sale fee and "You owe" parts below no longer exist.
Demo mode is ON. Everything happens on one phone: switch accounts on the first screen or in **Me → Switch demo account**. All accounts share the same data. The sign-in code is always **123456**. Payments open a **TEST** sheet (**Success** / **Fail** — a failed payment changes nothing). Refunds are simulated.

| Demo account | What it has |
|---|---|
| User 1 | owes SAR 3 (microwave sale), sells the sofa and bike |
| User 2 | SAR 30 app-balance credit |
| User 3 | a café refund going back to the card (older than 10 days, Admin warning) |
| Bakery owner | Bakery 1 (opens in store mode) |
| Barber owner | Barber 1 with 3 barbers: Ahmed, Khalid (off every Thursday), Saeed (off every Friday) |
| New user | no store yet (try "Add my store") |
| Admin | dashboard, stores, payments, refunds, reports, users, settings |

**a) Sell → owe SAR 3 → book a SAR 30 haircut → pay SAR 33** — New user: **+** → post an item for SAR 100. User 3: open it → **Buy** → **Hold it for me**. New user: Me → My posts → the item → **Close post** → User 3 → **Sold for SAR 100** (you owe SAR 3). Stores → Barber 1 → Haircut → a barber and time → the payment page keeps that time for 5 minutes and says *"Your bank will hold SAR 33 now… We only take the money 2 hours before your booking"* → Pay → Success. The booking is **confirmed at once** (no Accept); Orders shows *Payment: Held (not taken yet)* with the payment reference. The barber sees SAR 30 and a 10% fee of SAR 3.
**b) Cancel before the money is taken** — Orders → the booking → **Cancel (nothing is taken)**: *"Cancelled. We did not take your money…"*, the time is open again and Me shows you owe SAR 3 again. Tap **Money not back yet?** for help and the payment reference.
**c) Store cancels after the money was taken → full refund** — book again; Admin → Dashboard → **Demo tools** → **+1 day** (or +2 hours) until the money is taken (*Payment: Paid*). Barber owner → the booking → **Cancel (all money back)** → the customer chooses app balance or card (card refunds show as pending in Admin → Refunds).
**d) No-show gets no refund** — Barber owner: open a booking after its time → **No-show**; the customer gets no refund (they can still "Report a problem"; Admin can approve one).
**e) Add a store → Admin approves → it appears** — New user: Me → **Add my store** → 9 steps (Use sample data only for the bank) → agree → Submit. Admin → Stores → tick the checklist → Approve. It now shows in Stores.
**f) Book while the store is closed for the night** — late in the evening (or any day it is closed), open Barber 1 or Bakery 1: "Closed now · Opens …"; you can still book a future time or order for after opening. Only "Temporarily closed" (store setting) or "Suspended" (Admin) blocks.
**Payments (Admin)** — Admin → **Payments**: totals for today / this week / this month (10% store fees and 3% sale fees shown apart), filter by store, customer and date, **Export file (CSV)**. Open Barber 1 · Huda to see the full breakdown (customer paid, store order, unpaid sale fee with a link to that sale, store receives, app earns, estimated card cost, what the app keeps, status). Log in as Barber 1 and open the same booking: the store sees only its order, the 10% fee and what it receives.
**g) Block 7:30 PM for one barber** — Barber owner → Calendar → **+ Block time** → Khalid → 7:30 PM → Done (Undo available). Customers can no longer pick 7:30 PM with Khalid.
**h) A barber's day off can't be picked** — on a Thursday Khalid shows "Day off" and has no times; "Any available" never gives him.
**i) Translate** — see *Translation: test on a real phone* below. On the web preview a small demo phrase list stands in for the phone's translator.
**j) Zoom a photo** — tap any photo (item, product, store cover, chat): pinch or double-tap to zoom, drag while zoomed, swipe between photos, swipe down or X to close; the counter shows "2 / 6".

Store tablet: Store mode works on 8–11 inch Android tablets in both orientations (side menu, orders list beside details, big buttons). The screen stays on; a sound repeats until new orders are accepted; warnings show when offline or when the sound is off. **More → Settings → Tablet mode** keeps it signed in on Orders and asks for the owner PIN (demo **1234**) for sales, bank, prices and settings.

**Me → Reset demo data** puts everything back. Data saved by the old Samorai app is moved to the new structure on first start (people's own posts are kept).

#### Second update: hold the money first, lock booking times (test with Admin → Dashboard → Demo tools)
**Demo tools** move the app's time forward (+10 min, +1 hour, +2 hours, +1 day, Back to real time) and can make the next "take the money" or "release the hold" fail, so everything below can be tried without waiting.
- **Locking a time:** the payment page keeps the time for that barber for 5 minutes (full service length). Others see it greyed and crossed out; other barbers stay free. "Any available" picks one real barber. If the time was just taken, nothing is held: *"This time was just booked"* with the nearest free times. The store can't phone-book a paid time.
- **Bookings are confirmed at payment** (no Accept / Reject / answer time). The store can **Cancel (all money back)** or **Offer another time** (the customer agrees, or gets all the money back). Bookings up to 10 days ahead.
- **Money:** held at checkout; bookings are taken when free cancellation ends (2 hours before, or the store's own time; booked later → taken now, with a red warning before Pay); orders are taken when the store accepts. Cancelled / rejected / unanswered before that → released by itself. An unpaid SAR 3 sale fee and any app balance are reserved and only count when taken. Status: Held, Paid, Released, Refunded — for the customer and in Admin → Payments. Store earnings and app fees count only after the money is taken; held bookings show only in *Coming from bookings*.
- **Food orders:** Accept or Reject within 10 minutes while open (Admin can change it); the store is reminded with a sound after 2 and 5 minutes; no answer → cancelled and released.
- **Translation download stuck:** after 3 minutes Me → Language (and the Home card) shows *Download is taking long* with **Try again** and short help (iPhone: Wi-Fi, free space, Apple's Translate app; Android: Wi-Fi, free space). The app keeps showing the original text, checks again each time it opens, and translates everything by itself when ready. All translation lives in `src/core/translate.ts` (`setEngine` can plug in an online service later); all payment logic lives in `src/data/payments.ts` (the simulated gateway is the part to swap for a real payment company + server).

Checks a–h (automatic, all pass): a) User 1 pays for Ahmed's time → User 2 can't select it but books another barber then · b) both pay for the same time → only one gets it, the other is told and nothing is held · c) cancel before the 2 hours → released, time open again, store earns SAR 0 · d) pay 30 + 3 then cancel → owes SAR 3 again · e) money taken on 30 + 3 → store receives SAR 27, app earns SAR 6 · f) booking inside the cancellation time → money taken now (warning before Pay) · g) store cancels after taking → full refund · h) food order unanswered 10 minutes → cancelled, hold released.

#### Small order fee and real profit (Admin)
- **Fee:** store orders and bookings under SAR 20 pay a *Small order fee* = 6% × (SAR 20 − order total), rounded up to SAR 0.05 (SAR 5 → 0.90, 8 → 0.75, 10 → 0.60, 15 → 0.30, 20 → 0). It uses the store total after discounts (never an old 3% sale fee), goes fully to the app, is the same for every card, and is returned with a full release or refund. The store's 10% is calculated without it, and the store never sees it.
- **Where:** only on the last page before paying, inside the breakdown above **Pay** (item lines · Small order fee (!) · Earlier sale fee · Total), and on the receipt. The cart and booking pages say **Continue**. Minimum order or booking SAR 5: the cart says *"Add SAR 1 more to order"* and Continue is off. (A store's own minimum now applies to delivery orders.)
- **Admin → Dashboard:** turn the fee on/off and change 6%, SAR 20 and SAR 5; edit card costs (mada 1% + SAR 1, Saudi Visa/Mastercard 2.5% + SAR 1, foreign 3.75% + SAR 1, all + 15% VAT) and the release cost (SAR 0).
- **Admin → Payments:** card type, card cost (on the full amount paid by card) and what the app keeps per payment; losses over SAR 0.05 in brown with the reason (card cost too high, refunded after the money was taken, release cost); totals per card type. Customers and stores never see card costs or profit.
- **Test it:** the TEST payment sheet lets you pick mada, Saudi Visa, Mastercard or a foreign card. Money is calculated in whole halalas (src/data/fees.ts).
- Checks (automatic, all pass): SAR 8 order → pays 8.75, store receives 7.20, app fees 1.55, app keeps 0.30 (mada) / 0.15 (Saudi Visa) / 0.02 (foreign) · SAR 20 → no fee line, store 18, app 2 · SAR 8 + SAR 3 old fee → 11.75, store sees only 8 / 0.80 / 7.20 · SAR 4 → cannot continue, add SAR 1 · Pay, bank and receipt totals match.

#### Third update (from the phone test)
- **My post:** "Close post" is now **Remove post** (إزالة المنشور), same steps; removing asks "Are you sure?".
- **Photos in chat:** opening a photo closes the keyboard first; the viewer fills the whole screen in black and closing returns to the same place.
- **Text bug:** the booking button no longer shows "{t}". `scripts/check-strings.js` checks every Arabic and English text and every place it is used for unfilled {...} parts (runs inside the flow tests), and the app hides any leftover {...} as a safety net.
- **Receipts:** customers never see the app's 10% (receipts, "!" texts, terms, help). No repeated "Barber 1 SAR 30" line. While held: *Held, not taken yet: SAR 36*; after a release: *You paid: SAR 0. SAR 36 was released*, and if an earlier sale fee is still owed: *You still owe SAR 6 from earlier sales…*. The payment page lists each unpaid sale on its own line (item, sale price, date, 3%).
- **SAR 6 under one item:** checked — it is two sales, not a double fee. The demo User 1 already owes SAR 3 from the sample microwave sale (SAR 100); selling your SAR 100 item added another SAR 3. Each sale is charged once (one fee entry per sale); the old screen only showed the newest item's name.
- **Cancel and refund (same everywhere):** A) money only held → released by itself; B) money taken less than about 2 hours ago → reversed in full by itself (an old sale fee goes back to "you owe"); C) later → the customer chooses app balance (now) or card (mada 1–3, credit cards 7–14 working days); card after 3 days; if B fails, C. Before Cancel the exact result is shown. "Are you sure?" with the real amount for refunds, cancel booking/order, reject order, remove post, delete product, remove staff, approve/reject a store, Admin refunds and discounts.
- **Store location:** a real map (OpenStreetMap tiles, **no key needed**): drag the map under the pin, zoom, search a place, "Use my current location" (permission asked only then), or paste a Google Maps link; confirm the pin before Next. Customers see a small map and "Open in Google Maps" (directions to the pin). For heavy production use you would switch to a map service with its own key (for example Google Maps SDK key for Android, or Mapbox); none is needed for this demo and none is in the code.
- **Opening hours:** three wheels (hour · 00/15/30/45 · AM/PM) that stop on a value, **Done** saves, **Cancel** changes nothing; 8:00 AM – 12:00 AM (midnight) works every day; "Open 24 hours" in words; **+ Add shift** (up to 3, no overlaps); copy copies all shifts; the same for each barber. Bookings, "Open now" and "Opens at" follow the shifts.
- **Store papers:** first "How does your store work?" (shop / home business / self-employed); then only the papers it needs (CR or freelance document or productive family certificate; Balady licence or site operator permit + outside sign photo for shops; health certificate per worker for food, barber, salon, laundry, body care and home food; VAT only if registered; IBAN + account name). Date wheels for expiry, no expired papers, CR 10 digits, VAT 15 digits, IBAN SA + 22 digits, Saudi phone numbers. Each missing item says so beside it. Warnings 30 and 7 days before expiry; an expired required paper pauses new orders (existing ones continue). Admin edits the lists by store type. Papers are private (owner + Admin); the demo says "Do not upload real documents".
- **Admin review:** tabs Waiting / Approved / Needs changes / Paused; a full review page (photos, owner, contact, map, hours, products, bank name, every paper large and zoomable). Each paper OK (only after opening it) or Needs change with a reason; **Approve** only when all required papers are OK; **Ask for changes** sends the list; **Reject** with a reason; every decision is recorded.
- **Stock:** goes down as soon as an order is held or paid, comes back if cancelled, rejected or unanswered; "Only 4 left" / "Sold out"; checked in the cart and again at payment (no money taken if it changed); per-size stock; returned items go back only when the store taps "Items returned: put back in stock".
- **New order message:** its own row at the top (never over buttons); opening the order stops the sound and hides it; after rejecting: "Order rejected. The customer's money was released."
- **Discounts (More → Discounts):** % or SAR, one or many products, start/end dates, the Ministry of Commerce discount licence (number, photo, dates); the store sees *SAR 50 − 20% = 40 · app 10%: 4 · you receive 36* before saving; Admin approves; customers see the old price crossed out and can open the licence; it ends by itself; old orders never change. Demo: Bakery 1 cherry cake SAR 85 → SAR 68.

**Checks (automatic, all pass):** a) cancel while held → released · b) cancel just after the money is taken → reversed in full · c) refund later to app balance and to card · d) stock 6, order 2 → only 4 can be ordered · e) reject returns the stock and the money · f) 8 AM – 12 AM and two shifts · g) Barber 2 (missing Yousef's health certificate) cannot be approved · h) 20% on SAR 50 → 40 / 4 / 36 · i) no customer text shows the 10% · j) no {...} text anywhere.

**Simulated in this demo:** payments (hold, take, reverse, release, refunds — no real payment company or server), sign-in code 123456, map search uses the public OpenStreetMap search, translation on the web preview.
**Not finished / to test on a real phone:** the GitHub build run, real-phone tests (translation, keyboard bar, photo drag, map dragging, location permission, PDF picking), a real payment company and server, real document checks with government systems.

#### Name under the app icon
The icon shows **VillageMarket** (English phones, one word so the iPhone shows it in full) and **سوق القرية** (Arabic phones). Change it in one place: `app-name.json` (e.g. to "Village"); `app.config.js` and `plugins/withShortName.js` apply it on iPhone and Android. The full name inside the app stays **Village Marketplace**; the bundle id, package, app data and the VillageMarketplace.ipa / .apk names do not change.

#### Web and desktop preview
`npm run build` then `npm run desktop` (or serve `dist/`). Wide windows show User 1, User 2 and the Barber owner side by side sharing the same data; add `?single` for one phone, `?single&w=1024&as=u_barber&mode=store&tablet=1` for the tablet layout.

#### What changed in the phone-test update
- **Terms:** two pages. *Terms of use* (used items, 3% fee, safety, customer refunds) in Help, at sign-up and above every Pay button. *Store terms* (10% fee, payouts, duties, licences, refund duties) only in the last step of **Add my store** (with a checkbox) and later in **More → Settings → Store terms**. Not-returnable products need a reason from a list.
- **Keyboard:** a **Done** bar sits on top of every keyboard (number keyboards too); tapping outside a field or scrolling closes it; photo buttons close it first; no gap above the chat box.
- **Photos:** round x on each photo, drag to reorder (hold, then move), the first shows *Main*. Chat photos wait above the text box (with an x and an optional caption) until **Send**; several at once. Grey boxes on Home: photos were saved with the full file path, and on iPhone that folder path changes after every app update or reinstall. Photos are now saved as `doc:photos/…` and old paths are repaired; a light pulse shows while a photo loads.
- **Booking:** booked or blocked times stay visible (greyed, crossed out, can't be picked); past times hidden; Morning / Afternoon / Evening; **Next available** at the top; off or full days greyed; barber cards with initials, name in the app language and next free time; the button reads *Book Ahmed, Today 4:00 PM, SAR 30*.
- **Store home:** Open / Temporarily closed switch → Next customer (Call, Done, No-show) or New orders (Accept, Reject) → big buttons → today's list by barber → small money card (hidden behind the PIN on tablets).
- **Opening hours:** switches per day and a scroll time picker (15-minute steps), Same hours every day, Copy to other days, Open 24 hours, Add break, Friday prayer break, after-midnight hours (e.g. 4:00 PM – 2:00 AM), **Special hours** (Ramadan, closed days). Same design for each barber.
- **Products:** cards with Available switch, Edit and a … menu (Duplicate, Sold out today, Move, Delete); search, category tabs, **+ Add** (Product or Service). Editor: name in one language + price; **Add options** (Sizes, Choices, Extras, Remove — each with English and Arabic names, price and Available switch), ready templates (fries, burger, coffee, cake, juice, clothes), saved groups, **Add more details**, **Preview as customer**.
- **Customer product page:** big size buttons, choices, extras, remove, note, quantity, live total; a missing required choice scrolls to it. Cart lines show every choice (*Fries, Large, extra cheese, no salt*) and can be edited; old orders keep the price paid.
- **Demo data:** Bakery 1 has Fries (3 sizes, extras), Coffee (sizes + milk) and a Birthday cake with your text (note); Barber 1 has booked times today.

#### Translation: test on a real phone (the web preview can't)
**Why new Arabic posts were not translated:** the iPhone translator does only one job at a time and refuses the rest ("A translation is already in progress"). Home asked for many titles at once, so most failed, and a failed text was never tried again. Now requests wait in one queue, failures are never saved, and failed texts are retried when the languages finish downloading, when the app opens again, or when the post is opened. Sample posts looked fine only because they have both languages written by hand.
1. Install the new build. Home should **not** open Apple's *Required Downloads* window. A small card says *Translate posts automatically? Download once.* Tap **Download** → Apple's window → download. (Or **Not now**, then Me → Language → **Download** later.) Me → Language shows *Status: Ready*.
2. App in **English**, User 1: post *دراجة* (and a longer Arabic description). Without restarting, check Home, search (type *bike*) and the post page: English text with *Translated · See original*.
3. App in **Arabic**, User 2 (same phone): post an English title. It shows in Arabic.
4. Edit both posts (change the title). The new text is translated; the old translation is gone.
5. Me → Language → **Auto translate** off: every post shows the original with a small **Translate** link (only that text). Turn it on again: translations come back everywhere at once. Buttons and menus always follow the app language.
6. Chat: messages from the other person translate; your own messages never show *Translate*.
7. Airplane mode, then open a post: the original shows; after reconnecting/downloading it translates by itself.
On Android the same steps use Google ML Kit (no Apple window; it downloads the language once).

## Checks
- `npx tsc --noEmit`: passes.
- `npx expo-doctor`: 17/17 project checks pass (its online package-directory lookup could not reach its server from this computer).
- `npx expo prebuild --clean --no-install` (iOS and Android): passes; bundle id and package com.villagemarketplace.app; the link address villagemarket:// is added; no Face ID or other new permission text; iOS entitlements still empty; Android text files hold only the app name.
- Database: `node scripts/db-test.mjs <folder with @electric-sql/pglite>` (install it in any empty folder with `npm install @electric-sql/pglite`): setup runs twice without losing data, every rule checked, **492/492 security checks**, an upgrade test on a database with data, contact rules match, server spelling rules = app spelling rules.
- Secret search: `node scripts/secret-scan.js`: no secret keys in the files or the git history.
- Server functions: `node scripts/functions-test.js`: 29/29 (send-push token reuse, retries and safe logs; translate and apple-auth refuse a missing, wrong or expired login).
- TestFlight upload step: `node scripts/workflow-test.js`: 8/8 (a failed upload fails the step).
- Google sign-in (iPhone straight to Google, Android and web through Supabase) and the Apple button: `node scripts/google-test.js`: 71/71 (no keys, nothing sent anywhere).
- Keyboard (a tap inside a text box never closes it) and the privacy manifest: `node scripts/keyboard-test.js`: 24/24 (the old code fails it).
- Version line and leftover test words: `node scripts/version-test.js`: 11/11.
- Website version: `node scripts/website-test.js`: 72/72; in a browser engine: `node scripts/build-site.js /tmp/vm-site && npx electron scripts/website-browser-test.js /tmp/vm-site`: 25/25.
- Login check, tapped like a person: `npm run build && npx electron . --flow-test shots/flow-test.json`: 55/55 (Supabase answered on this computer).
- Demo flows: `npx tsc src/data/repo.ts src/data/phone.ts src/data/phoneActions.ts src/data/contact.ts src/data/privacy.ts src/data/purchases.ts src/data/errors.ts src/data/offensive.ts src/data/appSettings.ts src/data/password.ts src/data/tickets.ts src/ui/zoomMath.ts src/data/payments.ts src/data/menu.ts src/data/fees.ts src/data/papers.ts src/data/discounts.ts src/data/market.ts src/config/features.ts src/core/translate.ts src/core/loginGate.ts src/i18n.ts src/privacy.ts src/data/alerts.ts src/data/moderation.ts src/ui/avatarMath.ts src/data/adminActions.ts src/data/avatar.ts src/core/adminView.ts --outDir /tmp/vm --module commonjs --target es2020 --esModuleInterop --skipLibCheck --resolveJsonModule --jsx react && node scripts/flows-test.js /tmp/vm`: 451/451. Account loading: `node scripts/loading-test.js /tmp/vm` (22). Page closing: `node scripts/stack-test.js` (5).
- `node scripts/check-locked.js /tmp/vm` (no store, fee or "free" words on marketplace pages) and `node scripts/check-strings.js /tmp/vm` (no unfilled {...} text).
- Web preview: `npm run build`. The three-phone preview and links with a demo account (`?as=u_user1`) or `?data=demo` use demo data; `?single&as=none` shows the real login.
