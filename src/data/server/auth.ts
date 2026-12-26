/**
 * Accounts (server mode): email and password for now (at least 8 characters). The session stays on the phone
 * in secure storage, so people stay logged in. Confirm-email and forgot-password links open the app
 * (villagemarket://auth). Apple and Google sign-in are prepared here but hidden (SOCIAL_LOGIN_ENABLED).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Linking, Platform } from 'react-native';
import { AUTH_REDIRECT, MIN_PASSWORD } from '../../config/server';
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

export type AuthResult = { ok: true; needsConfirm?: boolean } | { ok: false; kind: ReturnType<typeof errorKind> | 'short' | 'bad_email' | 'phone_missing' | 'phone_invalid' | 'phone_used' | 'same_password' | 'expired' | 'wrong_current' | 'cancelled' | 'provider' };
/** Supabase's password answers in plain kinds: the same password again, a weak password, or an expired code / login. */
export function passwordError(e: any): AuthResult & { ok: false } {
  const p = passwordProblem(e);
  return p ? { ok: false, kind: p } : { ok: false, kind: errorKind(e) };
}
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
const redirect = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : AUTH_REDIRECT);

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
 */
export async function signInWithProvider(provider: 'apple' | 'google' | 'facebook'): Promise<AuthResult> {
  if (provider === 'apple' && Platform.OS === 'ios') return signInWithApple();
  const fail = (e: any): AuthResult => ({ ok: false, kind: errorKind(e) === 'offline' ? 'offline' : 'provider' });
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
  const { error } = type === 'recovery' ? await sb().auth.resetPasswordForEmail(e) : await sb().auth.resend({ type: type === 'signup' ? 'signup' : 'email_change', email: e });
  return error ? { ok: false, kind: errorKind(error) } : { ok: true };
}
/** Forgot password: always the same answer, so nobody can find out who has an account. */
export async function sendResetCode(email: string): Promise<AuthResult> {
  if (!emailOk(email)) return { ok: false, kind: 'bad_email' };
  const { error } = await sb().auth.resetPasswordForEmail(email.trim());
  if (error && errorKind(error) === 'offline') return { ok: false, kind: 'offline' };
  return { ok: true };
}
/** Change the email: a code goes to the new address. */
export async function changeEmail(email: string): Promise<AuthResult> {
  if (!emailOk(email)) return { ok: false, kind: 'bad_email' };
  const { error } = await sb().auth.updateUser({ email: email.trim() });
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
    await handleAuthUrl(window.location.href);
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
