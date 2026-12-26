/**
 * Feature switches (one place). Marketplace first, stores later.
 *
 * STORES_ENABLED = false hides everything about stores: store pages and search results, products, bookings,
 * orders, cart, payments, holds on money, refunds, app balance, "Add my store", store mode, tablet mode,
 * store terms and store texts in Help. Store timers, sounds and reminders stop; old store links open
 * "Coming soon". All store code and data stay; set it to true to bring stores back (without the 3% sale fee).
 *
 * SHOW_STORES_SOON = true shows the "Stores" tab on Home with a small "Soon" label and the "Coming soon" page.
 * Set it to false to hide the Stores tab completely.
 */
export const STORES_ENABLED = false;
export const SHOW_STORES_SOON = false; // App Store version: no stores, no "Soon" (the store code stays for later)

/** Link used when sharing a post to WhatsApp. Empty for now; set to the real web address later, e.g. "https://village.example/p/". */
/** Moved: the share link address is SHARE_BASE_URL in src/config/server.ts. */
export { SHARE_BASE_URL as WEB_LINK_BASE } from './server';

/** Stores are open: the config switch, or the demo-only switch in Admin (to test both). */
export const storesOn = (settings?: { demoStoresOpen?: boolean }) => STORES_ENABLED || !!settings?.demoStoresOpen;

/** Screens that belong to stores; when stores are locked they open "Coming soon". */
export const STORE_ROUTES = new Set([
  'store', 'book', 'checkout', 'cart', 'product', 'orders', 'orderDetail', 'storeOrder', 'refund', 'holdHelp', 'bookings', 'balance',
  'wizard', 'storeToday', 'storeOrders', 'storeCalendar', 'storeProducts', 'storeMore', 'productEdit', 'staff', 'staffEdit', 'hours',
  'storePageEdit', 'storeReviews', 'storeSales', 'offers', 'storeSettings', 'storeTerms', 'adminStores', 'adminStoreReview',
  'adminRefunds', 'adminPayments', 'adminPayment',
]);
