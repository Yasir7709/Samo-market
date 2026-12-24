# Village Marketplace · سوق القرية (DEMO)

Used items (cash between people) + local stores (bakeries, cafés, barbers…) in one app. Expo SDK 54 (React Native 0.81, TypeScript), Arabic and English. Test payments and sample data only — no real charges, no server.

- App name **Village Marketplace** / **سوق القرية**. Bundle id and Android package stay **com.yasir.samoraimarket** (updates the old Samorai app without losing data — never change it).
- Everything is saved on the phone. All data goes through one layer (`src/data/repo.ts` → `core.ts`, `people.ts`, `shops.ts`, `api.ts`). A Supabase server can be added later with the settings in `src/config/server.ts` (empty; never put secret keys in the code).
- Auto-translate runs on the device and is free: `expo-translate-text` **0.2.1** (Apple Translation on iOS 18+, Google ML Kit on Android). Keep it at 0.2.1: newer versions use iOS 26 code that Xcode 16.4 cannot build. Translations are saved so they are not repeated; if a translation is not available the original text is shown. Refund rules and terms are written by hand in both languages.
- Icons are drawn from `src/ui/logo.json` by `node scripts/make-assets.js` (iOS icon, Android adaptive + one-colour icon, splash, notification icon, web icon).

## Put it on GitHub
The **contents of this folder** are the repository root. Commit and push to `main` with GitHub Desktop. GitHub Actions (`.github/workflows/build.yml`) then:
1. builds an unsigned iPhone file **VillageMarketplace.ipa** (macOS 15, Xcode 16.4, Release, JavaScript inside),
2. builds **VillageMarketplace.apk** with `assembleRelease` (signed with the debug key; Gradle has 4 GB heap and 1 GB Metaspace),
3. replaces the release **latest** with the new files (the .ipa is still published if only Android fails).
Pushing again cancels the older build; changing only README does not build. If a build fails, the summary lists the lines with "error:" or "Error:".

## How to test
Demo mode is ON. Everything happens on one phone: switch accounts on the first screen or in **Me → Switch demo account**. All accounts share the same data. The sign-in code is always **123456**. Payments open a **TEST** sheet (**Success** / **Fail** — a failed payment changes nothing). Refunds are simulated.

| Demo account | What it has |
|---|---|
| User 1 | owes SAR 3 (microwave sale), sells the sofa and bike |
| User 2 | SAR 30 app-balance credit |
| User 3 | a café refund going back to the card (older than 10 days, Admin warning) |
| Bakery owner | Bakery 1 (opens in store mode) |
| Barber owner | Barber 1 with 3 barbers: Ahmed, Khalid (off every Thursday), Saeed (off every Friday) |
| New user | no store yet (try "Add my store") |
| Admin | dashboard, stores, refunds, reports, users, settings |

**a) Sell → owe SAR 3 → book a SAR 30 haircut → pay SAR 33 → balance 0** — New user: **+** → post an item for SAR 100. User 3: open it → **Buy** ("You pay the seller directly…") → **Hold it for me**. New user: Me → My posts → the item → **Close post** → tap User 3 → **Sold for SAR 100** → "Nice sale!" (you owe SAR 3). Stores → Barber 1 → Haircut → a barber → day and time → **Book and pay**. The summary shows *Barber 1 SAR 30 · Unpaid fee: … sale SAR 3 · Total SAR 33* (tap "!" on any line). Pay → Success → Me shows balance SAR 0. The barber sees SAR 30 and a 10% fee of SAR 3.
**b) Cancel in time → app balance → use it in the bakery** — Orders → the booking → **Cancel (full refund)** → **Add SAR 30 to my app balance** → Me shows "SAR 30 credit". Stores → Bakery 1 → add items → Review order → "App balance used − SAR 30" (switch it off for that order if you want) → Pay.
**c) Cancel in time → card** — book again, cancel, choose **Return it to my card**. Admin → Refunds shows it as pending (cards older than 10 days are marked).
**d) No-show gets no refund** — Barber owner: open a booking after its time → **No-show**; the customer gets no refund (they can still "Report a problem"; Admin can approve one).
**e) Add a store → Admin approves → it appears** — New user: Me → **Add my store** → 9 steps (Use sample data only for the bank) → agree → Submit. Admin → Stores → tick the checklist → Approve. It now shows in Stores.
**f) Book while the store is closed for the night** — late in the evening (or any day it is closed), open Barber 1 or Bakery 1: "Closed now · Opens …"; you can still book a future time or order for after opening. Only "Temporarily closed" (store setting) or "Suspended" (Admin) blocks.
**g) Block 7:30 PM for one barber** — Barber owner → Calendar → **+ Block time** → Khalid → 7:30 PM → Done (Undo available). Customers can no longer pick 7:30 PM with Khalid.
**h) A barber's day off can't be picked** — on a Thursday Khalid shows "Day off" and has no times; "Any available" never gives him.
**i) Translate** — the Arabic post "لابتوب للبيع ماك ١٦ جيجا" shows in English as "Mac laptop for sale, 16 GB" with "Translated · Show original"; post something in English and view it in Arabic. In chat, tap **Translate** under a message. (On iPhone this uses Apple Translation, iOS 18+; on Android Google ML Kit; on the web preview a small demo phrase list.)
**j) Zoom a photo** — tap any photo (item, product, store cover, chat): pinch or double-tap to zoom, drag while zoomed, swipe between photos, swipe down or X to close; the counter shows "2 / 6".

Store tablet: Store mode works on 8–11 inch Android tablets in both orientations (side menu, orders list beside details, big buttons). The screen stays on; a sound repeats until new orders are accepted; warnings show when offline or when the sound is off. **More → Settings → Tablet mode** keeps it signed in on Orders and asks for the owner PIN (demo **1234**) for sales, bank, prices and settings.

**Me → Reset demo data** puts everything back. Data saved by the old Samorai app is moved to the new structure on first start (people's own posts are kept).

### Web and desktop preview
`npm run build` then `npm run desktop` (or serve `dist/`). Wide windows show User 1, User 2 and the Barber owner side by side sharing the same data; add `?single` for one phone, `?single&w=1024&as=u_barber&mode=store&tablet=1` for the tablet layout.

## Checks
- `npx tsc --noEmit` — passes.
- `npx expo-doctor` — 18/18.
- `npx expo prebuild --platform ios|android --clean --no-install` — passes; no iOS-only keys in Android strings; empty iOS entitlements.
- Flow tests a–i: `npx tsc src/data/repo.ts src/core/translate.ts --outDir /tmp/vm --module commonjs --target es2020 --esModuleInterop --skipLibCheck --resolveJsonModule --jsx react && node scripts/flows-test.js /tmp/vm` — 45/45 pass.
