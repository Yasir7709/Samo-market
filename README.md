# Village Marketplace / سوق القرية

A marketplace for used items between neighbours (buyers pay sellers directly when they meet), with local stores ready to switch on later. Expo SDK 54 (React Native 0.81, TypeScript), Arabic and English. **Real accounts and data on Supabase**; a demo mode with sample data is still there for trying the app without the server.

- App name **Village Marketplace** / **سوق القرية**. Bundle id and Android package stay **com.yasir.samoraimarket** (never change it). File names stay VillageMarketplace.ipa / .apk.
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
7. Safety check (recommended): paste `supabase/tests/security_check.sql` into **SQL Editor → New query → Run**. It plays Users A–F, a blocked user, a logged-out visitor and an Admin, tries to break every rule, then undoes everything. It **always ends in a red box on purpose**: "ALL 223 SECURITY CHECKS PASSED. Nothing was saved" = good. Anything else: send me the message.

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
- **Accounts:** email + password (8+ characters), stay logged in (secure storage on the phone). Check-your-email, Forgot password and New password pages ready for when email confirmation is on. Apple/Google prepared but hidden; no Apple entitlements. Profile: first name, area, language. **Delete account** deletes the account, posts, photo files (post, chat and ticket), saved data, tickets, ratings given and private data; old chats show "Deleted user".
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

### Must change before real users
0. Note: creating a user from the Supabase dashboard (Add user / Invite) also needs a phone number now; put it in the user metadata as `{"phone":"05…"}`, or turn the rule off for a moment with `update public.settings set value = 'false' where key = 'phone_required';` (and back to `'true'` after).
1. **Turn email confirmation ON** (Authentication → Sign In / Providers → Email → Confirm email) and set up a real email sender (Authentication → Emails → SMTP), because Supabase's built-in email is only for testing and sends very few emails per hour.
2. Turn on **Leaked password protection** if your plan has it, and check the **Rate limits** page.
3. Look at **Advisors → Security Advisor** in Supabase and fix anything it lists.
4. Add Apple and Google sign-in and push notifications after you have the paid Apple account; decide whether to turn on the ticket email copy and the share page; consider a daily database backup plan.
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
The icon shows **Village Market** (English phones) and **سوق القرية** (Arabic phones). Change it in one place: `app-name.json` (e.g. to "Village"); `app.config.js` and `plugins/withShortName.js` apply it on iPhone and Android. The full name inside the app stays **Village Marketplace**; the bundle id, package, app data and the VillageMarketplace.ipa / .apk names do not change.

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
- `npx expo prebuild --clean --no-install` (iOS and Android): passes; bundle id and package com.yasir.samoraimarket; the link address villagemarket:// is added; no Face ID or other new permission text; iOS entitlements still empty; Android text files hold only the app name.
- Database: `node scripts/db-test.mjs <folder with @electric-sql/pglite>` (install it in any empty folder with `npm install @electric-sql/pglite`): setup runs twice without losing data, every rule checked, **223/223 security checks**, contact rules match, server spelling rules = app spelling rules.
- Secret search: `node scripts/secret-scan.js`: no secret keys in the files or the git history.
- Demo flows: `npx tsc src/data/repo.ts src/data/phone.ts src/data/phoneActions.ts src/data/contact.ts src/data/privacy.ts src/data/tickets.ts src/ui/zoomMath.ts src/data/payments.ts src/data/menu.ts src/data/fees.ts src/data/papers.ts src/data/discounts.ts src/data/market.ts src/config/features.ts src/core/translate.ts src/i18n.ts --outDir /tmp/vm --module commonjs --target es2020 --esModuleInterop --skipLibCheck --resolveJsonModule --jsx react && node scripts/flows-test.js /tmp/vm`: 245/245.
- `node scripts/check-locked.js /tmp/vm` (no store, fee or "free" words on marketplace pages) and `node scripts/check-strings.js /tmp/vm` (no unfilled {...} text).
- Web preview: `npm run build`. The three-phone preview and links with a demo account (`?as=u_user1`) or `?data=demo` use demo data; `?single&as=none` shows the real login.
