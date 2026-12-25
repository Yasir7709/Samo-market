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
 * Sign in with Apple, Google or Facebook: each has its own ON/OFF switch, ALL OFF NOW. A button is hidden while it is OFF
 * (demo mode shows all of them). Turn one on only after it is set up in Supabase (Authentication > Sign In / Providers),
 * see README "Sign in with Apple, Google and Facebook". They use the web sign-in page, so no Apple entitlement is added.
 */
export const SIGN_IN_WITH = { apple: false, google: false, facebook: false };
/** Older name: true when any of them is on. */
export const SOCIAL_LOGIN_ENABLED = SIGN_IN_WITH.apple || SIGN_IN_WITH.google || SIGN_IN_WITH.facebook;

/** Push notifications need the paid Apple account; alerts work inside the app until then. */
export const PUSH_ENABLED = false;

/**
 * Phone number at sign-up: REQUIRED (ON). Accounts without a phone must add one before using the app.
 * The same rule is on the server (settings: phone_required). Numbers are private: only the owner and Admin see them.
 */
export const PHONE_REQUIRED = true;
/** SMS codes are not sent now; numbers are saved as "not verified". Prepared for later (see README). */
export const SMS_VERIFICATION_ENABLED = false;

/** Minimum password length (also set this in Supabase: Authentication > Providers > Email). */
export const MIN_PASSWORD = 8;

/** Legacy shape kept for older imports. */
export const SERVER = { enabled: DATA_MODE === 'server', provider: 'supabase' as const, supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_PUBLISHABLE_KEY };
