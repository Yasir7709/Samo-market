# Samorai · ساموراي — used-items marketplace + local stores (DEMO)

Expo SDK 54 (React Native 0.81, TypeScript). Arabic and English. Test payments and sample data only — no real charges, no server.

- App name **Samorai**, bundle id / package **com.yasir.samoraimarket** (installs next to the delivery app; never change it).
- Everything is saved on the phone. All data goes through one file, `src/data/repo.ts`. A Supabase server can be added later using the settings in `src/config/server.ts` (empty now; never put secret keys in the code).

## Put it on GitHub
The **contents of this folder** are the repository root (so `.github/workflows/build.yml` sits at the top). Commit and push to `main` with GitHub Desktop. GitHub Actions then:
1. builds an unsigned iPhone file `Samorai.ipa` (macOS 15, Xcode 16.4, Release, JavaScript inside — no Metro or Expo Go needed),
2. builds `Samorai.apk` with `assembleRelease` (signed with the debug key),
3. replaces the release called **latest** with the new files (the .ipa is still published if only Android fails).

On your iPhone open the repository's **Releases → latest**, download `Samorai.ipa` and install it with SideStore. You can also start a build from **Actions → Build Samorai → Run workflow**. Pushing again cancels the older build; changing only README does not build. If a build fails, the run summary lists the lines with `error:`.

## How to test

Demo mode is ON by default. Everything happens on one phone: switch accounts in **Me → Use the app as** (Buyer, Seller, Store, Admin). All accounts share the same data, so what one does shows up at once for the others, with an alert under the header.

### Demo accounts
| Account | Phone | Notes |
|---|---|---|
| Buyer — Sample Buyer | +966 50 000 0001 | bought the TV (cash), has store orders, and one price to confirm (bookshelf) |
| Seller — Sample Seller | +966 50 000 0002 | owns the sofa, bike (on hold by Buyer Two), desk chair, lamp, fan…; balance SAR 4.50 |
| Store — Sample Store | +966 50 000 0003 | runs Bakery 1, Bakery 2, Barber 1, Café 1, Café 2 (and Barber 2, waiting for approval) |
| Admin | +966 50 000 0004 | hidden; only in demo mode |
| Buyer Two, Buyer Three | +966 50 000 0005 / 0006 | already chatted about the sofa |

Sign-in code is always **123456** (no SMS). On the first screen you can also tap a demo account to sign in at once. Payments open a **TEST** sheet: tap **Success** or **Fail**.

**Used items are cash only** between buyer and seller. After a sale the seller owes Samorai **3%**, added to their balance. We ask for payment only when the balance is **SAR 10 or more**; reminders go out after 3 and 7 days, and after **14 days** unpaid the seller can't post new items (old posts and chats keep working). Stores are unchanged: customers pay in the app and the fee is 10%.

### Flow 1 — sell a used item for cash (3% fee)
1. Me → Seller. Tap **+**, add a photo (camera, gallery or a sample picture), a title and a price (type 320: the line under the price shows "App fee after it sells, 3%: SAR 9.60"; the round **!** explains it) → **Post item**.
2. Me → Buyer. Home → open the item → **Message** ("Is it still available?") → back → **Buy** → "Pay the seller in cash when you meet. Check the item first." → **Hold it for me**. It is held for 2 hours with a live countdown (**End hold now** ends it at once, demo only).
3. Me → Seller → My posts → the item → **Close post**. Step 1 "Who bought it?": Sample Buyer is first (has the hold). Tap the name.
4. Step 2 "How much did you sell it for?": SAR 320 is filled in (tap **Edit price** to change it); the 3% fee updates live → **Sold for SAR 320**.
5. Step 3 "Nice sale!": fee SAR 9.60. The seller's balance is now SAR 14.10 (SAR 10 or more), so it shows **Pay SAR 14.10** (Apple Pay, Google Pay, mada or Visa, TEST sheet) and **Pay later**. Under SAR 10 you would see **Done** and "Nothing to pay now. We added SAR __ to your balance."
6. Me → Buyer. The alert (or My orders → Purchases) asks "Did you buy this for SAR 320?" → **Yes**, **Edit price** (then the seller is asked "The buyer says SAR __. Is that right?" → **Yes, update it** or **Keep my price**) or **I didn't buy this**. Disagreements show in Admin → Posts → Sales to check. No answer in 3 days keeps the seller's price.

### Flow 2 — close a post that didn't sell, edit a price, balance
1. Me → Seller → My posts → any item → **Close post** → **Didn't sell, remove post**. "Post removed" shows an **Undo** button for 5 seconds. No fee.
2. Seller → **Sales**: each sale can be edited for 7 days (**Edit**). A lower price after paying gives you credit; a higher price adds to what you owe. Admin → Posts shows the price history.
3. Me (profile) shows the balance, the fee history and a **Pay** button. Demo only: "Pretend the balance is 15 days unpaid" sends the 3- and 7-day reminders and blocks new posts until you pay. (Faisal in the sample data is already blocked.)
4. Admin → Overview: change the 3%, the SAR 10 limit, the 14 days, the store 10% and the hold time.

### Flow 3 — store order (10% fee)
1. As Buyer: Home → **Stores** → Bakery 1 → add 1 Cherry cake (minimum order SAR 30) → **Review order** → Pickup → Apple Pay → **Pay SAR 85** → Success.
2. Me → Store → Dashboard → the new order → **Accept** → **Ready** → **Complete**.
3. Dashboard "You receive this week" grows by SAR 76.50 (sales +85, App fee, 10% − 8.50). Me → Admin → Overview shows the same 10% fee.

### Flow 4 — barber booking
1. As Buyer: Stores → Barber 1 → Haircut → pick a day and a time → **Book and pay SAR 30** → Success.
2. Open Barber 1 again: that time is crossed out (no double booking).
3. Me → Store → pick **Barber 1** at the top of the dashboard → the booking is under New orders.

Other demo tools: **Me → Reset demo data**; Admin can approve/reject stores, see reports, remove posts, see all sales and fees (3% used items, 10% stores), see sales to check with their price history, and change the fees, limits and hold time.

### Web and desktop preview
`npm run desktop` builds the web version and opens a desktop window (Electron) with the three phones; `npx electron . --screenshot shots/now.png` saves a picture of it. The phone app starts from `entry.ts`; `entry.js` is only the desktop preview.

`npx expo start --web` (or `npm run build` and serve `dist/`) shows Buyer, Seller and Store phones side by side, sharing the same data. Add `?single` to the address to see one phone.

## Checks
- `npx tsc --noEmit` — passes.
- `npx expo-doctor` — 18/18 checks pass.
- `node scripts/flows-test.js <dir>` (after compiling `src/data/repo.ts` to `<dir>` with tsc) — all flows pass.
