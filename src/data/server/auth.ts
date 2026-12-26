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

export type AuthResult = { ok: true; needsConfirm?: boolean } | { ok: false; kind: ReturnType<typeof errorKind> | 'short' | 'bad_email' | 'phone_missing' | 'phone_invalid' | 'phone_used' | 'same_password' | 'expired' | 'wrong_current' };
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
 * Apple, Google and Facebook (each OFF until it is set up in Supabase, see README "Sign in with Apple, Google, Facebook").
 * The sign-in page opens in the browser and comes back to the app (villagemarket://auth). No Apple entitlement is used.
 * After the first sign-in the person finishes a short profile page (first name, phone, area, terms, and email if missing);
 * until then the server refuses posting, messages, offers and holds.
 */
export async function signInWithProvider(provider: 'apple' | 'google' | 'facebook'): Promise<AuthResult> {
  if (provider === 'apple' && Platform.OS === 'ios') return signInWithApple();
  const { data, error } = await sb().auth.signInWithOAuth({ provider, options: { redirectTo: redirect(), skipBrowserRedirect: Platform.OS !== 'web' } });
  if (error) return { ok: false, kind: errorKind(error) };
  if (data?.url && Platform.OS !== 'web') {
    // Google opens inside the app in a secure sign-in window (not in Safari) and comes back here.
    const WebBrowser = await import('expo-web-browser');
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirect());
    if (res.type !== 'success' || !res.url) return { ok: false, kind: 'cancelled' as any };
    await handleAuthUrl(res.url);
  }
  return { ok: true };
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

/** Links from emails: confirm email, reset password (and later Apple/Google). */
export async function handleAuthUrl(url: string | null) {
  if (!url || !(url.includes('access_token') || url.includes('code=') || url.includes('error'))) return;
  try {
    const hash = url.includes('#') ? url.split('#')[1] : '';
    const query = url.includes('?') ? url.split('?')[1].split('#')[0] : '';
    const p = new URLSearchParams(hash || query);
    const q = new URLSearchParams(query);
    const type = p.get('type') ?? q.get('type');
    if (p.get('access_token') && p.get('refresh_token')) {
      await sb().auth.setSession({ access_token: p.get('access_token')!, refresh_token: p.get('refresh_token')! });
    } else if (q.get('code')) {
      await sb().auth.exchangeCodeForSession(q.get('code')!);
    }
    if (type === 'recovery') setNet({ recovery: true });
    if (type === 'signup' || type === 'email') setNet({ confirmed: true });
  } catch {
    // an old or used link: the person can ask for a new one
  }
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
