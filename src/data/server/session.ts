/**
 * Is the login still valid? Checked before posting, saving an edited post or sending a chat photo, so an ended login
 * says "Please log in" (and keeps everything) instead of a wrong photo error.
 */
import { loginEnded, problemOf } from '../errors';
import { sb } from './client';
import { net, signedOut } from './sync';

export type LoginState = 'ok' | 'login' | 'offline';

/** 'ok', 'login' (the login ended: log in again) or 'offline' (it can't be checked now). */
export async function loginCheck(): Promise<LoginState> {
  try {
    const { data, error } = await sb().auth.getSession();
    if (error) return problemOf(error) === 'offline' || error.name === 'AuthRetryableFetchError' ? 'offline' : 'login';
    const s = data.session;
    if (!s?.user?.id) return 'login';
    // About to end (or already ended): try to renew it once.
    if (s.expires_at && s.expires_at * 1000 < Date.now() + 30000) {
      const r = await sb().auth.refreshSession();
      if (r.error) return problemOf(r.error) === 'offline' || r.error.name === 'AuthRetryableFetchError' ? 'offline' : 'login';
      if (!r.data.session) return 'login';
    }
    return 'ok';
  } catch (e) {
    return problemOf(e) === 'offline' ? 'offline' : loginEnded(e) ? 'login' : 'offline';
  }
}

/** Forget the ended login on this phone only (so the login page can open). Nothing is deleted on the server. */
export async function forgetEndedLogin() {
  await sb().auth.signOut({ scope: 'local' }).catch(() => {});
  if (net().me) signedOut(); // when Supabase did not say "signed out" by itself
}
