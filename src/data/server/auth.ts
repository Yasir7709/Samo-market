/**
 * Accounts (server mode): email and password for now (at least 8 characters). The session stays on the phone
 * in secure storage, so people stay logged in. Confirm-email and forgot-password links open the app
 * (villagemarket://auth). Apple and Google sign-in are prepared here but hidden (SOCIAL_LOGIN_ENABLED).
 */
import { AppState, Linking, Platform } from 'react-native';
import { AUTH_REDIRECT, MIN_PASSWORD } from '../../config/server';
import type { AreaId, Lang } from '../types';
import { TERMS_VERSION } from '../../terms';
import { installServerActions, installServerTickets, retryWaiting } from './actions';
import { errorKind, sb } from './client';
import { chatPhotoUrl, ticketPhotoUrl } from './photos';
import { picResolvers } from '../../core/pics';
import { loadAll, net, setNet, signedOut, startFor } from './sync';

export type AuthResult = { ok: true; needsConfirm?: boolean } | { ok: false; kind: ReturnType<typeof errorKind> | 'short' | 'bad_email' };
const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());
const redirect = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : AUTH_REDIRECT);

export async function signUp(p: { email: string; password: string; firstName: string; area: AreaId; lang: Lang }): Promise<AuthResult> {
  if (!emailOk(p.email)) return { ok: false, kind: 'bad_email' };
  if (p.password.length < MIN_PASSWORD) return { ok: false, kind: 'short' };
  const { data, error } = await sb().auth.signUp({
    email: p.email.trim(), password: p.password,
    options: { data: { first_name: p.firstName.trim().slice(0, 40), area: p.area, lang: p.lang, terms_version: TERMS_VERSION }, emailRedirectTo: redirect() },
  });
  if (error) return { ok: false, kind: errorKind(error) };
  // Email confirmation ON: no session until the link in the email is opened.
  if (!data.session) return { ok: true, needsConfirm: true };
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
  if (password.length < MIN_PASSWORD) return { ok: false, kind: 'short' };
  const { error } = await sb().auth.updateUser({ password });
  if (error) return { ok: false, kind: errorKind(error) };
  setNet({ recovery: false });
  return { ok: true };
}
export async function signOut() {
  await sb().auth.signOut().catch(() => {});
  signedOut();
}
/** Prepared for later (hidden now). Needs the providers set up in Supabase; Apple also needs the paid Apple account. */
export async function signInWithProvider(provider: 'apple' | 'google'): Promise<AuthResult> {
  const { data, error } = await sb().auth.signInWithOAuth({ provider, options: { redirectTo: redirect(), skipBrowserRedirect: Platform.OS !== 'web' } });
  if (error) return { ok: false, kind: errorKind(error) };
  if (data?.url && Platform.OS !== 'web') await Linking.openURL(data.url);
  return { ok: true };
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
  picResolvers.chat = (p) => chatPhotoUrl(p);
  picResolvers.ticket = ticketPhotoUrl;
  const client = sb();
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') setNet({ recovery: true });
    const id = session?.user?.id ?? null;
    if (id && id !== net().me) startFor(id);
    if (!id && event === 'SIGNED_OUT') signedOut();
  });
  if (Platform.OS !== 'web') {
    Linking.getInitialURL().then(handleAuthUrl, () => {});
    Linking.addEventListener('url', (e) => handleAuthUrl(e.url));
    AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        client.auth.startAutoRefresh();
        if (net().me) { loadAll(); retryWaiting(); }
      } else client.auth.stopAutoRefresh();
    });
  } else if (typeof window !== 'undefined') {
    await handleAuthUrl(window.location.href);
  }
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
