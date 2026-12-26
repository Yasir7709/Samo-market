/**
 * Plain reasons for problems, the same everywhere (posting, sign-up, profile, chat, offers, ratings, reports, tickets).
 * "Check the connection" ONLY when the internet or the server cannot be reached. Anything else unknown:
 * "Something went wrong. Try again or contact us" with a short code (so a ticket can say what happened).
 */
export type Problem =
  | 'offline' | 'login' | 'contact_info' | 'too_many' | 'too_fast' | 'suspended' | 'profile' | 'photo' | 'blocked' | 'not_available'
  | 'title' | 'description' | 'price' | 'issue' | 'offensive' | 'other';

/** A short code for an unknown problem, e.g. "E23514-TI" (database code + a hint of where). Never personal data. */
export function problemCode(e: any): string {
  const code = String(e?.code ?? '').replace(/[^0-9A-Z]/gi, '').slice(0, 6);
  const m = String(e?.message ?? e ?? '');
  const hint = (m.match(/[a-z]+_[a-z]+_check|[a-z_]{4,}/i)?.[0] ?? 'x').replace(/[^a-z]/gi, '').slice(0, 2).toUpperCase();
  return `E${code || '0'}-${hint || 'X'}`;
}

/** What went wrong, from an error of the server, the storage or the network. */
export function problemOf(e: any): Problem {
  const m = String(e?.message ?? e ?? '').toLowerCase();
  const code = String(e?.code ?? '');
  if (m.includes('network request failed') || m.includes('failed to fetch') || m.includes('networkerror') || m.includes('timeout') || m.includes('offline') || m.includes('load failed') || code === 'ECONNREFUSED') return 'offline';
  if (loginEnded(e)) return 'login';
  if (m.includes('contact_info') || m.includes('name_contact')) return 'contact_info';
  if (m.includes('offensive')) return 'offensive';
  if (m.includes('too_many')) return 'too_many';
  if (m.includes('too_fast') || m.includes('rate limit') || code === '429') return 'too_fast';
  if (m.includes('suspended')) return 'suspended';
  if (m.includes('bad_photos') || m.includes('photo') || m.includes('storage') || m.includes('bucket') || m.includes('object')) return 'photo';
  if (m.includes('title')) return 'title';
  if (m.includes('description')) return 'description';
  if (m.includes('price')) return 'price';
  if (m.includes('issue')) return 'issue';
  if (m.includes('blocked')) return 'blocked';
  if (m.includes('not_available')) return 'not_available';
  // A rule refused it: the account is suspended or the profile is not finished (decided by the screen, which knows the account).
  if (code === '42501' || m.includes('row-level security') || m.includes('not_allowed') || m.includes('permission')) return 'profile';
  return 'other';
}

/**
 * The login has ended (expired or signed out): the person must log in again. Never shown as a photo problem.
 * Supabase answers with 401, "JWT expired", "Invalid JWT", "Auth session missing" or a refresh-token error.
 */
export function loginEnded(e: any): boolean {
  const m = String(e?.message ?? e ?? '').toLowerCase();
  const code = String(e?.code ?? '');
  const st = String(e?.statusCode ?? e?.status ?? '');
  return m.includes('login_ended') || m.includes('jwt') || m.includes('auth session missing') || m.includes('not authenticated') || m.includes('refresh token')
    || m.includes('session_not_found') || m.includes('invalid claim') || code === 'PGRST301' || code === 'PGRST303' || st === '401';
}
/**
 * Why a photo upload failed: no internet, the login ended, a real problem with the photo (it could not be read or made
 * smaller, or it is too big or not an image), or something else (shown with a code). Only the photo case says "photo".
 */
export function uploadProblem(e: any): 'offline' | 'login' | 'photo' | 'other' {
  if (problemOf(e) === 'offline') return 'offline';
  if (loginEnded(e)) return 'login';
  const m = String(e?.message ?? e ?? '').toLowerCase();
  const st = String(e?.statusCode ?? e?.status ?? '');
  if (m.includes('photo_prepare') || m.includes('too_big') || m.includes('payload too large') || m.includes('mime') || m.includes('invalid image') || st === '413' || st === '415') return 'photo';
  return 'other';
}

/** The text key for a problem (all in strings11.ts / earlier tables). */
export function problemKey(p: Problem): string {
  switch (p) {
    case 'offline': return 'eOffline';
    case 'login': return 'lgPost';
    case 'contact_info': return 'pNoContact';
    case 'offensive': return 'wOffensive';
    case 'too_many': return 'eTooMany';
    case 'too_fast': return 'sTooFast';
    case 'suspended': return 'eSuspended';
    case 'profile': return 'eProfile';
    case 'photo': return 'ePhoto';
    case 'blocked': case 'not_available': return 'sNotAvailable';
    case 'title': return 'vTitleShort';
    case 'description': return 'vDescLong';
    case 'price': return 'vPrice';
    case 'issue': return 'vIssue';
    default: return 'eOther';
  }
}

/** The same limits as supabase/setup.sql (posts table and publish_post). */
export const POST_LIMITS = { titleMin: 2, titleMax: 80, descMax: 2000, priceMax: 1000000, issueMin: 2, issueMax: 300, photosMax: 6 };
