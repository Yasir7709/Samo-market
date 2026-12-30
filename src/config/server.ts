/**
 * Server settings: the ONE place for the Supabase connection.
 *
 * DATA_MODE
 *   'server' = real accounts and data on Supabase (no test accounts, no 123456 code, no sample posts,
 *              no "move time forward" button). Demo data is never uploaded.
 *   'demo'   = everything stays on the phone with sample data (for trying the app without a server).
 *
 * Only the Project URL and the PUBLISHABLE key belong here. They are meant to be public: the database
 * rules (Row Level Security, see supabase/setup.sql) decide what each person may see and change.
 * NEVER put the secret key, the service_role key or the database password in this file or anywhere in the app.
 */
export const DATA_MODE: 'server' | 'demo' = 'server';

export const SUPABASE_URL = 'https://hogpituryxkzjykkrkya.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_m5IDSWQyyg-r3pswbqw5OQ_UgGUAhNu';

/**
 * The public website version of the app (GitHub Pages, a sub-folder). THE ONE PLACE for its address: the web build's
 * folder (Expo base URL), Google's return address and email links started on the website, the web app manifest and
 * the Website workflow all read it from here. If you buy a domain, change only this line (keep the "/" at the end),
 * and add the new address in Supabase (see README "Website version").
 */
export const WEB_APP_URL = 'https://yasir7709.github.io/village-marketplace/app/';
/** The iPhone app on the App Store (Apple's Smart App Banner on the website, and the website's "Download" button). */
export const IOS_APP_STORE_ID = '6852365218';

/** Links in emails (confirm email, reset password) open the app with this address. */
export const APP_SCHEME = 'villagemarket';
export const AUTH_REDIRECT = `${APP_SCHEME}://auth`;

/**
 * The web address for shared posts, e.g. 'https://villagemarket.example'. EMPTY NOW: while empty, sharing sends the
 * text only (title, price, area) and never a link, so nobody gets a broken link. When the share page is hosted
 * (see README "Share page"), put the address here: links become SHARE_BASE_URL + '/p/' + the post's random id.
 */
export const SHARE_BASE_URL = '';

/**
 * Sign in with Apple, Google or Facebook: each has its own ON/OFF switch. Apple: ON (the iPhone's own window, shown on iPhone).
 * Google: OFF until you set it up (then it opens inside the app in a secure sign-in window). Facebook: OFF.
 * A button is hidden while it is OFF (demo mode shows all of them). Steps: README "Sign in with Apple and Google".
 */
export const SIGN_IN_WITH = { apple: true, google: true, facebook: false };
/**
 * Google on iPhone: the app goes straight to Google (the iPhone popup says "google.com", not the Supabase address).
 * This is the iPhone OAuth Client ID from Google Cloud. It is PUBLIC (safe in the app). An iPhone client has NO secret:
 * never put one here. The same Client ID must be listed in Supabase (Google > Client IDs). Empty = the old way through
 * Supabase. Android and the web preview always use the old way.
 */
export const GOOGLE_IOS_CLIENT_ID = '947395927535-ed5ftjnnkimag5fgoqrb27g22j9gd7o7.apps.googleusercontent.com';
/** Google's iPhone return address: the Client ID turned around, then ":/oauth2redirect" (one slash). Used in every step. */
export const GOOGLE_IOS_REDIRECT = GOOGLE_IOS_CLIENT_ID
  ? `com.googleusercontent.apps.${GOOGLE_IOS_CLIENT_ID.replace(/\.apps\.googleusercontent\.com$/, '')}:/oauth2redirect`
  : '';
/** Older name: true when any of them is on. */
export const SOCIAL_LOGIN_ENABLED = SIGN_IN_WITH.apple || SIGN_IN_WITH.google || SIGN_IN_WITH.facebook;

/** Push notifications on iPhone: ON (sent by the Supabase function send-push directly to Apple). The server switch is
 *  settings.push_enabled (see README). The app works fully without the permission. */
export const PUSH_ENABLED = true;
/** Android push: prepared, OFF until the app is on Google Play. */
export const ANDROID_PUSH_ENABLED = false;

/**
 * Phone number: OPTIONAL now. The app follows the server setting phone_required (read before login with
 * public_settings()), so it can be changed later without a new build. This is only the value used before the first answer.
 * Numbers are private: only the owner and Admin see them.
 */
export const PHONE_REQUIRED = false;
/** SMS codes are not sent now; numbers are saved as "not verified". Prepared for later (see README). */
export const SMS_VERIFICATION_ENABLED = false;

/** Minimum password length (also set this in Supabase: Authentication > Providers > Email). */
export const MIN_PASSWORD = 8;

/** Legacy shape kept for older imports. */
export const SERVER = { enabled: DATA_MODE === 'server', provider: 'supabase' as const, supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_PUBLISHABLE_KEY };
