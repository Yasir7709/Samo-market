/**
 * Reads the answer a sign-in window or an email link sends back to the app (villagemarket://auth…): the login itself
 * (tokens or a code), that the person said no / closed it, or that Google or Supabase failed. No network, no keys.
 */
export type AuthAnswer =
  | { kind: 'tokens'; access: string; refresh: string; type: string | null }
  | { kind: 'code'; code: string; type: string | null }
  | { kind: 'cancelled' }
  | { kind: 'failed'; reason: string }
  | { kind: 'none' };

export function readAuthUrl(url: string | null | undefined): AuthAnswer {
  if (!url) return { kind: 'none' };
  const hash = url.includes('#') ? url.split('#')[1] : '';
  const query = url.includes('?') ? url.split('?')[1].split('#')[0] : '';
  const h = new URLSearchParams(hash);
  const q = new URLSearchParams(query);
  const get = (k: string) => h.get(k) ?? q.get(k);
  const err = get('error') ?? get('error_code');
  if (err) {
    // The person said no on Google's page (or closed it): back to the login page quietly.
    if (err === 'access_denied' || /cancel/i.test(get('error_description') ?? '')) return { kind: 'cancelled' };
    return { kind: 'failed', reason: String(get('error_description') ?? err).slice(0, 120) };
  }
  const type = get('type');
  const access = get('access_token');
  const refresh = get('refresh_token');
  if (access && refresh) return { kind: 'tokens', access, refresh, type };
  const code = q.get('code');
  if (code) return { kind: 'code', code, type };
  return { kind: 'none' };
}
