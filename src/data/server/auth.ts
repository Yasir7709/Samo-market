/**
 * Accounts (server mode): email and password for now (at least 8 characters). The session stays on the phone
 * in secure storage, so people stay logged in. Confirm-email and forgot-password links open the app
 * (villagemarket://auth). Apple and Google sign-in are prepared here but hidden (SOCIAL_LOGIN_ENABLED).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Linking, Platform } from 'react-native';
import { AUTH_REDIRECT, GOOGLE_IOS_CLIENT_ID, GOOGLE_IOS_REDIRECT, MIN_PASSWORD } from '../../config/server';
import type { AreaId, Lang } from '../types';
import { TERMS_VERSION } from '../../terms';
import { installServerActions, installServerPhone, installServerTickets, retryWaiting } from './actions';
import { normalizeRaw } from '../phone';
import { passwordOk, passwordProblem } from '../password';
import { phoneRequired, setPublicSettings } from '../appSettings';
import { errorKind, sb } from './client';
import { chatPhotoUrl, ticketPhotoUrl } from './photos';
import { picResolvers } from '../../core/pics';
import { ensureLive, loadAll, net, setNet, signedOut, startFor } from './sync';
import { unregisterPush } from '../../core/push';
import { readAuthUrl } from '../authUrl';
import { webReturnUrl } from '../../core/site';

export type AuthResult = { ok: true; needsConfirm?: boolean } | { ok: false; kind: ReturnType<typeof errorKind> | 'short' | 'bad_email' | 'phone_missing' | 'phone_invalid' | 'phone_used' | 'same_password' | 'expired' | 'wrong_current' | 'cancelled' | 'provider' };
/** Supabase's password answers in plain kinds: the same password again, a weak password, or an expired code / login. */
export function passwordError(e: any): AuthResult & { ok: false } {
  const p = passwordProblem(e);
  return p ? { ok: false, kind: p } : { ok: false, kind: errorKind(e) };
}
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
/**
 * Where Google and email links come back to. iPhone and Android: villagemarket://auth (unchanged).
 * Website: the exact website address with its sub-folder (WEB_APP_URL), never just the domain.
 */
const isWeb = () => Platform.OS === 'web' && typeof window !== 'undefined';
const redirect = () => (isWeb() ? webReturnUrl() : AUTH_REDIRECT);
/** Website only: redirectTo for the email calls that had none (the apps send exactly what they sent before). */
const webOnly = () => (isWeb() ? { redirectTo: redirect() } : undefined);

export async function signUp(p: { email: string; password: string; firstName: string; area: AreaId; lang: Lang; phone: string | null }): Promise<AuthResult> {
  if (!emailOk(p.email)) return { ok: false, kind: 'bad_email' };
  if (!passwordOk(p.password)) return { ok: false, kind: 'weak' };
  // Phone: required, valid and not used by another account (the server checks again when the account is made).
  const phone = normalizeRaw(p.phone);
  if (!p.phone && phoneRequired()) return { ok: false, kind: 'phone_missing' };
  if (p.phone && !phone) return { ok: false, kind: 'phone_invalid' };
  if (phone) {
    const chk = await sb().rpc('check_signup_phone', { p_phone: phone });
    if (!chk.error && chk.data === 'used') return { ok: false, kind: 'phone_used' };
    if (!chk.error && chk.data === 'invalid') return { ok: false, kind: 'phone_invalid' };
  }
  const { data, error } = await sb().auth.signUp({
    email: p.email.trim(), password: p.password,
    // The number goes to the server once; the server keeps it only in its private phone table (not in the account data).
    options: { data: { first_name: p.firstName.trim().slice(0, 40), area: p.area, lang: p.lang, terms_version: TERMS_VERSION, ...(phone ? { phone } : {}) }, emailRedirectTo: redirect() },
  });
  if (error) {
    const m = String(error.message ?? '').toLowerCase();
    if (m.includes('phone_used')) return { ok: false, kind: 'phone_used' };
    if (passwordError(error).kind === 'weak') return { ok: false, kind: 'weak' };
    if (m.includes('phone_invalid') || m.includes('phone_missing')) return { ok: false, kind: 'phone_invalid' };
    if (m.includes('database error') && phone) {
      const again = await sb().rpc('check_signup_phone', { p_phone: phone });
      if (again.data === 'used') return { ok: false, kind: 'phone_used' };
    }
    return { ok: false, kind: errorKind(error) };
  }
  // Email confirmation ON: no session until the 6-digit code is entered (the app remembers it, so the person can continue later).
  if (!data.session) { await setPendingSignup(p.email.trim()); return { ok: true, needsConfirm: true }; }
  return { ok: true };
}
export async function signIn(email: string, password: string): Promise<AuthResult> {
  if (!emailOk(email)) return { ok: false, kind: 'bad_email' };
  const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password });
  if (error) return { ok: false, kind: errorKind(error) };
  return { ok: true };
}
export async function resendConfirm(email: string): Promise<AuthResult> {
  const { error } = await sb().auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: redirect() } });
  return error ? { ok: false, kind: errorKind(error) } : { ok: true };
}
export async function forgotPassword(email: string): Promise<AuthResult> {
  if (!emailOk(email)) return { ok: false, kind: 'bad_email' };
  const { error } = await sb().auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect() });
  return error ? { ok: false, kind: errorKind(error) } : { ok: true };
}
export async function setNewPassword(password: string): Promise<AuthResult> {
  if (!passwordOk(password)) return { ok: false, kind: 'weak' };
  const { error } = await sb().auth.updateUser({ password });
  if (error) return passwordError(error);
  setNet({ recovery: false });
  return { ok: true };
}
/** Settings > Change password: the current password is checked first (a fresh login), then the new one is saved. */
export async function changePassword(email: string, current: string, password: string): Promise<AuthResult> {
  if (!passwordOk(password)) return { ok: false, kind: 'weak' };
  const r = await sb().auth.signInWithPassword({ email: email.trim(), password: current });
  if (r.error) return errorKind(r.error) === 'offline' ? { ok: false, kind: 'offline' } : { ok: false, kind: 'wrong_current' };
  const { error } = await sb().auth.updateUser({ password });
  if (error) return passwordError(error);
  return { ok: true };
}
export async function signOut() {
  await unregisterPush(); // this phone stops getting notifications for the account
  await sb().auth.signOut().catch(() => {});
  signedOut();
}
/**
 * Google (ON), Facebook (OFF) and Apple on non-iPhones (see SIGN_IN_WITH in src/config/server.ts). The Client ID and
 * secret are only in Supabase, never in the app.
 * iPhone and Android: Google opens inside the app in the secure sign-in window (iPhone: ASWebAuthenticationSession,
 * Android: Custom Tabs), comes back to villagemarket://auth, and the login is saved on the phone (secure storage).
 * Closing the window: 'cancelled' (back to the login page, no message). Google or the internet failing: 'provider' /
 * 'offline' (a clear message). After the first sign-in a short page asks only for what is still missing.
 * Google on iPhone (when GOOGLE_IOS_CLIENT_ID is set): straight to Google, see signInWithGoogleIos.
 */
export async function signInWithProvider(provider: 'apple' | 'google' | 'facebook', lang: Lang = 'en'): Promise<AuthResult> {
  if (provider === 'apple' && Platform.OS === 'ios') return signInWithApple();
  if (provider === 'google' && Platform.OS === 'ios' && GOOGLE_IOS_CLIENT_ID) return signInWithGoogleIos(lang);
  const fail = (e: any): AuthResult => ({ ok: false, kind: errorKind(e) === 'offline' ? 'offline' : 'provider' });
  if (isWeb()) {
    // Website: no internet → the offline message (the page does not go to Google).
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, kind: 'offline' };
    try { sessionStorage.setItem(WEB_OAUTH_MARK, provider); } catch { /* private mode */ }
  }
  try {
    const { data, error } = await sb().auth.signInWithOAuth({ provider, options: { redirectTo: redirect(), skipBrowserRedirect: Platform.OS !== 'web' } });
    if (error) return fail(error);
    if (Platform.OS === 'web') return { ok: true }; // the web page itself goes to Google and comes back
    if (!data?.url) return { ok: false, kind: 'provider' };
    const WebBrowser = await import('expo-web-browser');
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirect());
    // Closed or cancelled by the person: no message.
    if (res.type !== 'success' || !res.url) return { ok: false, kind: 'cancelled' };
    const r = await handleAuthUrl(res.url);
    if (r === 'cancelled') return { ok: false, kind: 'cancelled' };
    if (r === 'offline') return { ok: false, kind: 'offline' };
    if (r !== 'ok') return { ok: false, kind: 'provider' };
    // The login is saved on the phone (the app then opens the page the person wanted, e.g. Sell).
    const { data: s } = await sb().auth.getSession();
    return s.session?.user?.id ? { ok: true } : { ok: false, kind: 'provider' };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Google on iPhone, straight to Google (the popup says "google.com"). Only expo-web-browser and expo-crypto.
 * 1. New random state, raw nonce and PKCE code_verifier every time (secure random bytes from expo-crypto).
 * 2. Google's page opens in the secure sign-in window (openAuthSessionAsync) with the SHA-256 of the nonce (hex) and
 *    of the verifier (base64url, no "="), and comes back to GOOGLE_IOS_REDIRECT. A different state is refused.
 * 3. The code goes to Google's token address as a form, with the verifier and NO secret (iPhone clients have none).
 * 4. Google's id_token goes to Supabase with the raw nonce (signInWithIdToken), like Sign in with Apple, so people
 *    who already used Google keep the same account.
 * The code, the verifier and Google's tokens stay in this function only: never saved, never logged.
 * Closing the window or Cancel on Google's page: 'cancelled' (no message). No internet: 'offline'. Anything else: 'provider'.
 * A second tap while the window is open does nothing (only one window).
 */
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** Bytes → base64url without "=" (only A-Z a-z 0-9 - _, all allowed in a PKCE verifier). */
function b64url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const left = bytes.length - i;
    out += B64URL[(n >> 18) & 63] + B64URL[(n >> 12) & 63] + (left > 1 ? B64URL[(n >> 6) & 63] : '') + (left > 2 ? B64URL[n & 63] : '');
  }
  return out;
}
const toB64url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const formOf = (o: Record<string, string>) => Object.keys(o).map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(o[k])}`).join('&');
/** The values in Google's answer (after "?" or "#"). */
function answerOf(url: string): Record<string, string> {
  const out: Record<string, string> = {};
  const at = url.search(/[?#]/);
  if (at < 0) return out;
  for (const part of url.slice(at + 1).split(/[&#]/)) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    try { out[decodeURIComponent(part.slice(0, eq))] = decodeURIComponent(part.slice(eq + 1).replace(/\+/g, ' ')); } catch { /* a broken value is ignored */ }
  }
  return out;
}
async function offlineNow(): Promise<boolean> {
  try {
    const Net = await import('expo-network');
    const st = await Net.getNetworkStateAsync();
    return st?.isConnected === false || st?.isInternetReachable === false;
  } catch {
    return false;
  }
}
let googleWindowOpen = false;
export async function signInWithGoogleIos(lang: Lang): Promise<AuthResult> {
  if (googleWindowOpen) return { ok: false, kind: 'cancelled' }; // double tap: the first window carries on
  googleWindowOpen = true;
  try {
    return await googleIosSteps(lang);
  } finally {
    googleWindowOpen = false;
  }
}
async function googleIosSteps(lang: Lang): Promise<AuthResult> {
  const cancelled: AuthResult = { ok: false, kind: 'cancelled' };
  const provider: AuthResult = { ok: false, kind: 'provider' };
  try {
    if (await offlineNow()) return { ok: false, kind: 'offline' };
    const Crypto = await import('expo-crypto');
    const WebBrowser = await import('expo-web-browser');
    const state = b64url(Crypto.getRandomBytes(32));
    const rawNonce = b64url(Crypto.getRandomBytes(32));
    const verifier = b64url(Crypto.getRandomBytes(64)); // 86 characters (43 to 128 allowed)
    const nonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce); // hex
    const challenge = toB64url(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, { encoding: Crypto.CryptoEncoding.BASE64 }));
    const url = `${GOOGLE_AUTH_URL}?${formOf({
      client_id: GOOGLE_IOS_CLIENT_ID, redirect_uri: GOOGLE_IOS_REDIRECT, response_type: 'code', scope: 'openid email profile',
      state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account', hl: lang === 'ar' ? 'ar' : 'en',
    })}`;
    const res = await WebBrowser.openAuthSessionAsync(url, GOOGLE_IOS_REDIRECT);
    if (res.type !== 'success' || !res.url) return cancelled;
    if (!res.url.startsWith(GOOGLE_IOS_REDIRECT)) return provider;
    const back = answerOf(res.url);
    if (back.state !== state) return provider; // not the answer to this window
    if (back.error) return back.error === 'access_denied' ? cancelled : provider;
    if (!back.code) return provider;
    const tr = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: formOf({ client_id: GOOGLE_IOS_CLIENT_ID, code: back.code, code_verifier: verifier, redirect_uri: GOOGLE_IOS_REDIRECT, grant_type: 'authorization_code' }),
    });
    const answer: any = await tr.json().catch(() => null);
    const idToken = tr.ok && answer && typeof answer.id_token === 'string' ? answer.id_token : '';
    if (!idToken) return provider;
    const { data, error } = await sb().auth.signInWithIdToken({ provider: 'google', token: idToken, nonce: rawNonce });
    if (error) return errorKind(error) === 'offline' ? { ok: false, kind: 'offline' } : provider;
    const user = data?.user;
    if (!user?.id) return provider;
    // The first name from Google, only when the profile has none yet (never replaces a name).
    const meta: any = user.user_metadata ?? {};
    const given = String(meta.given_name || String(meta.full_name || meta.name || '').trim().split(/\s+/)[0] || '').trim();
    if (given) {
      try { await sb().from('profiles').update({ first_name: given.slice(0, 40) }).eq('id', user.id).eq('first_name', ''); } catch { /* optional */ }
    }
    return { ok: true };
  } catch (e) {
    return errorKind(e) === 'offline' ? { ok: false, kind: 'offline' } : provider;
  }
}

/**
 * Sign in with Apple: the iPhone's own window (no web page, no Services ID). A random "nonce" protects the answer:
 * Apple gets its SHA-256, Supabase checks it with the original (signInWithIdToken). Apple gives the name only the first
 * time: it is saved at once, so it is never asked again; private relay emails (…@privaterelay.appleid.com) are fine.
 * Apple's one-time code is sent to the function apple-auth, which keeps what is needed to cancel the sign-in when the
 * account is deleted. If an account with the same email already exists, Supabase links it (never a second account).
 */
export async function signInWithApple(): Promise<AuthResult> {
  try {
    const Apple = await import('expo-apple-authentication');
    const Crypto = await import('expo-crypto');
    const raw = Crypto.randomUUID() + Crypto.randomUUID();
    const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
    const cred = await Apple.signInAsync({ requestedScopes: [Apple.AppleAuthenticationScope.FULL_NAME, Apple.AppleAuthenticationScope.EMAIL], nonce: hashed });
    if (!cred.identityToken) return { ok: false, kind: 'other' };
    const given = (cred.fullName?.givenName ?? '').trim();
    const { data, error } = await sb().auth.signInWithIdToken({ provider: 'apple', token: cred.identityToken, nonce: raw });
    if (error) return { ok: false, kind: errorKind(error) };
    const id = data.user?.id;
    if (id && given) {
      // Only when the profile has no first name yet (Apple gives the name only on the first sign-in).
      await sb().from('profiles').update({ first_name: given.slice(0, 40) }).eq('id', id).eq('first_name', '');
      await sb().auth.updateUser({ data: { first_name: given.slice(0, 40) } }).catch(() => null);
    }
    if (cred.authorizationCode) sb().functions.invoke('apple-auth', { body: { action: 'store', code: cred.authorizationCode } }).then(() => {}, () => {});
    return { ok: true };
  } catch (e: any) {
    if (String(e?.code ?? '').includes('ERR_REQUEST_CANCELED') || String(e?.code ?? '').includes('ERR_CANCELED')) return { ok: false, kind: 'cancelled' as any };
    return { ok: false, kind: errorKind(e) };
  }
}

// ---------------------------------------------------------------- 6-digit email codes (no links)
export type CodeType = 'signup' | 'recovery' | 'email_change';
const PENDING = 'village-pending-signup';
/** Sign-up waiting for its code (so the person can continue later if the app was closed). */
export async function pendingSignup(): Promise<string | null> {
  try { return (await AsyncStorage.getItem(PENDING)) || null; } catch { return null; }
}
export async function setPendingSignup(email: string | null) {
  try { if (email) await AsyncStorage.setItem(PENDING, email); else await AsyncStorage.removeItem(PENDING); } catch { /* optional */ }
}
/** Check the 6-digit code. 'expired' when it is older than 10 minutes. */
export async function verifyCode(email: string, token: string, type: CodeType, sentAt: number): Promise<'ok' | 'wrong' | 'expired' | 'offline' | 'other'> {
  try {
    const { error } = await sb().auth.verifyOtp({ email: email.trim(), token: token.trim(), type: type === 'signup' ? 'signup' : type });
    if (!error) {
      if (type === 'signup') await setPendingSignup(null);
      return 'ok';
    }
    const k = errorKind(error);
    if (k === 'offline') return 'offline';
    const m = String(error.message ?? '').toLowerCase();
    if (Date.now() - sentAt > 10 * 60 * 1000) return 'expired';
    return m.includes('expired') || m.includes('invalid') || String((error as any).code ?? '').includes('otp') ? 'wrong' : 'other';
  } catch (e) {
    return errorKind(e) === 'offline' ? 'offline' : 'other';
  }
}
/** "Send again" (after 60 seconds). */
export async function resendCode(email: string, type: CodeType): Promise<AuthResult> {
  const e = email.trim();
  const w = webOnly();
  const { error } = type === 'recovery'
    ? await (w ? sb().auth.resetPasswordForEmail(e, w) : sb().auth.resetPasswordForEmail(e))
    : await sb().auth.resend(w ? { type: type === 'signup' ? 'signup' : 'email_change', email: e, options: { emailRedirectTo: w.redirectTo } } : { type: type === 'signup' ? 'signup' : 'email_change', email: e });
  return error ? { ok: false, kind: errorKind(error) } : { ok: true };
}
/** Forgot password: always the same answer, so nobody can find out who has an account. */
export async function sendResetCode(email: string): Promise<AuthResult> {
  if (!emailOk(email)) return { ok: false, kind: 'bad_email' };
  const w = webOnly();
  const { error } = await (w ? sb().auth.resetPasswordForEmail(email.trim(), w) : sb().auth.resetPasswordForEmail(email.trim()));
  if (error && errorKind(error) === 'offline') return { ok: false, kind: 'offline' };
  return { ok: true };
}
/** Change the email: a code goes to the new address. */
export async function changeEmail(email: string): Promise<AuthResult> {
  if (!emailOk(email)) return { ok: false, kind: 'bad_email' };
  const w = webOnly();
  const { error } = await (w ? sb().auth.updateUser({ email: email.trim() }, { emailRedirectTo: w.redirectTo }) : sb().auth.updateUser({ email: email.trim() }));
  return error ? { ok: false, kind: errorKind(error) } : { ok: true };
}

/** How this account signs in: 'email', 'apple', 'google' or 'facebook'. */
export async function signInProvider(): Promise<string> {
  try {
    const { data } = await sb().auth.getSession();
    return String(data.session?.user?.app_metadata?.provider ?? 'email');
  } catch {
    return 'email';
  }
}

/**
 * Answers that come back to the app (villagemarket://auth…): Google sign-in, confirm email, reset password.
 * The same answer can arrive twice (Android sends it to the window and as a link): it is used once, and both get the result.
 */
export type AuthUrlResult = 'ok' | 'cancelled' | 'failed' | 'offline' | 'none';
/** Website: remembered while the page is away at Google, so the answer that comes back gets Google's messages. */
const WEB_OAUTH_MARK = 'vm-oauth-started';
let webReturn: { result: AuthUrlResult; google: boolean } | null = null;
/** Website: the result of coming back from Google or an email link (read once by the app to show a message). */
export function takeWebAuthReturn() {
  const r = webReturn;
  webReturn = null;
  return r;
}
/** Website: removes the sign-in answer (#access_token…, ?code=…, ?error=…) from the address bar, keeping the folder. */
export function cleanAuthFromAddress(win: { location: { href: string; pathname: string }; history: { replaceState: (s: any, t: string, u: string) => void; state: any } }) {
  const u = new URL(win.location.href);
  for (const k of ['code', 'error', 'error_code', 'error_description', 'type', 'access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'provider_token', 'provider_refresh_token', 'state']) u.searchParams.delete(k);
  const q = u.searchParams.toString();
  win.history.replaceState(win.history.state, '', u.pathname + (q ? '?' + q : ''));
}
const answered = new Map<string, Promise<AuthUrlResult>>();
export function handleAuthUrl(url: string | null): Promise<AuthUrlResult> {
  const a = readAuthUrl(url);
  if (a.kind === 'none') return Promise.resolve('none');
  if (a.kind === 'cancelled') return Promise.resolve('cancelled');
  if (a.kind === 'failed') return Promise.resolve('failed');
  const key = a.kind === 'tokens' ? a.refresh : a.code;
  const known = answered.get(key);
  if (known) return known;
  const run = (async (): Promise<AuthUrlResult> => {
    try {
      const { error } = a.kind === 'tokens'
        ? await sb().auth.setSession({ access_token: a.access, refresh_token: a.refresh })
        : await sb().auth.exchangeCodeForSession(a.code);
      if (error) return errorKind(error) === 'offline' ? 'offline' : 'failed';
      if (a.type === 'recovery') setNet({ recovery: true });
      if (a.type === 'signup' || a.type === 'email') setNet({ confirmed: true });
      return 'ok';
    } catch (e) {
      // an old or used link: the person can ask for a new one
      return errorKind(e) === 'offline' ? 'offline' : 'failed';
    }
  })();
  answered.set(key, run);
  setTimeout(() => answered.delete(key), 60000); // a used answer is forgotten after a minute
  return run;
}

let started = false;
/** Start server mode: actions, session, links from emails, and refreshing the login while the app is open. */
export async function initServer() {
  if (started) return;
  started = true;
  // Website: read the address first (before the Supabase client can change it).
  const landing = typeof window !== 'undefined' && window.location ? window.location.href : '';
  installServerActions();
  installServerTickets();
  installServerPhone();
  picResolvers.chat = (p) => chatPhotoUrl(p);
  picResolvers.ticket = ticketPhotoUrl;
  const client = sb();
  Promise.resolve(client.rpc('public_settings')).then(({ data }) => { if (data) setPublicSettings({ phoneRequired: !!data.phone_required }); }, () => {});
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') setNet({ recovery: true });
    const id = session?.user?.id ?? null;
    if (id && id !== net().me) startFor(id);
    if (event === 'TOKEN_REFRESHED') ensureLive();
    if (!id && event === 'SIGNED_OUT') signedOut();
  });
  if (Platform.OS !== 'web') {
    Linking.getInitialURL().then(handleAuthUrl, () => {});
    Linking.addEventListener('url', (e) => handleAuthUrl(e.url));
    AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        client.auth.startAutoRefresh();
        // Back from the background: load missed messages and alerts, and make sure live updates are connected again.
        if (net().me) { loadAll(); retryWaiting(); ensureLive(); }
      } else client.auth.stopAutoRefresh();
    });
  } else if (typeof window !== 'undefined') {
    // Website: the page came back from Google or from an email link. Read it, sign in, then clean the address bar.
    if (readAuthUrl(landing).kind !== 'none') {
      let google = false;
      try { google = !!sessionStorage.getItem(WEB_OAUTH_MARK); sessionStorage.removeItem(WEB_OAUTH_MARK); } catch { /* private mode */ }
      const result = await handleAuthUrl(landing);
      webReturn = { result, google };
      try { cleanAuthFromAddress(window as any); } catch { /* old browser */ }
    }
    window.addEventListener('focus', () => { if (net().me) ensureLive(); });
  }
  // While the app is open: check the live channel every 30 seconds.
  setInterval(() => { if (net().me && (Platform.OS === 'web' || AppState.currentState === 'active')) ensureLive(); }, 30000);
  const { data } = await client.auth.getSession();
  const id = data.session?.user?.id ?? null;
  if (id) startFor(id);
  else signedOut();
}

/** The connection came back: load fresh data and send waiting messages. */
export function backOnline() {
  setNet({ offline: false });
  if (net().me) {
    loadAll();
    retryWaiting();
  }
}
