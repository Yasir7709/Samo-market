// Village Marketplace: apple-auth — keeps what is needed to cancel Sign in with Apple, and cancels it when the account is deleted.
// ONE FILE: paste it in Supabase → Edge Functions → Deploy a new function → name "apple-auth".
// Switch: "Verify JWT" / "Enforce JWT verification" = OFF. The function checks the login itself (see loggedIn below);
// only the logged-in person can call it, for their own account.
// Secrets: SIWA_KEY (full text of a .p8 key with "Sign in with Apple") and SIWA_KEY_ID — or, if those are missing,
// APNS_KEY and APNS_KEY_ID are used (an APNs key works only if it also has Sign in with Apple enabled). APPLE_TEAM_ID.
// The app id (client id) is com.villagemarketplace.app.
//
// POST { action: 'store', code }  → after signing in with Apple: exchanges Apple's one-time code for a refresh token (kept privately).
// POST { action: 'revoke' }        → before deleting the account: tells Apple to cancel the sign-in. If Apple does not answer,
//                                    the app still deletes the account.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const CLIENT_ID = 'com.villagemarketplace.app';
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const json = (x: unknown) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  bytes.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

// The "client secret" Apple asks for: a short-lived ES256 token signed with the key.
async function clientSecret() {
  const keyText = Deno.env.get('SIWA_KEY') || Deno.env.get('APNS_KEY');
  const keyId = Deno.env.get('SIWA_KEY_ID') || Deno.env.get('APNS_KEY_ID');
  const teamId = Deno.env.get('APPLE_TEAM_ID');
  if (!keyText || !keyId || !teamId) return null;
  const der = Uint8Array.from(atob(keyText.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const body = b64url(JSON.stringify({ iss: teamId, iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: CLIENT_ID }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

// The login is checked here, by the function itself ("Verify JWT" is OFF in Supabase, because that switch can refuse
// valid users in projects with the new signing keys). No login, a wrong one or an expired one: 401, nothing else happens.
const refuse = () => new Response(JSON.stringify({ ok: false, reason: 'login' }), { status: 401, headers: { 'content-type': 'application/json' } });
async function loggedIn(req: Request) {
  const auth = req.headers.get('Authorization') ?? '';
  const m = auth.match(/^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/);
  if (!m) return null;
  const user = createClient(Deno.env.get('SUPABASE_URL')!, (Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY'))!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  // Supabase Auth checks the signature and the expiry (it works with the old and the new signing keys).
  const { data, error } = await user.auth.getUser(m[1]);
  if (error || !data?.user?.id) return null;
  return data;
}

Deno.serve(async (req) => {
  try {
    const u = await loggedIn(req);
    if (!u) return refuse();
    const { action, code } = await req.json();
    const secret = await clientSecret();
    if (!secret) return json({ ok: false, reason: 'secrets_missing' });

    if (action === 'store' && typeof code === 'string' && code.length < 2000) {
      const r = await fetch('https://appleid.apple.com/auth/token', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: secret, code, grant_type: 'authorization_code' }),
      });
      const t = await r.json().catch(() => ({}));
      if (!t?.refresh_token) return json({ ok: false, reason: 'apple' });
      await admin.from('apple_tokens').upsert({ user_id: u.user.id, refresh_token: t.refresh_token, updated_at: new Date().toISOString() });
      return json({ ok: true });
    }
    if (action === 'revoke') {
      const { data: row } = await admin.from('apple_tokens').select('refresh_token').eq('user_id', u.user.id).maybeSingle();
      if (row?.refresh_token) {
        await fetch('https://appleid.apple.com/auth/revoke', {
          method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: secret, token: row.refresh_token, token_type_hint: 'refresh_token' }),
        }).catch(() => null);
        await admin.from('apple_tokens').delete().eq('user_id', u.user.id);
      }
      return json({ ok: true });
    }
    return json({ ok: false, reason: 'bad' });
  } catch {
    return json({ ok: false, reason: 'error' });
  }
});
