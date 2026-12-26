// Village Marketplace: send-push — sends each new alert to the person's iPhones directly through Apple (APNs).
// ONE FILE: paste it in Supabase → Edge Functions → Deploy a new function → name "send-push".
// Switch: "Verify JWT with legacy secret" / "Enforce JWT verification" = OFF for this function (the database calls it
// with its own random secret instead; calls without that secret are refused).
// Secrets (Edge Functions → Secrets): APNS_KEY (full text of the .p8 file), APNS_KEY_ID, APPLE_TEAM_ID.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are given by Supabase itself (never in the app or GitHub).
// Called by the database (setup.sql: trigger notifications_push, through pg_net) only while settings.push_enabled = true.
//
// Apple's token is made once and reused for about 45 minutes (memory + the private table apns_provider_token in setup.sql).
// The log shows only Apple's status and reason (never the key, the token or the message).
//
// Rules: each phone's language; never a phone number, email, link or sold price; nothing from a blocked person;
// follows Settings > Notifications; the red number on the app icon = unread alerts; tokens Apple rejects are removed.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const BUNDLE_ID = 'com.villagemarketplace.app';
const APNS_HOST = 'https://api.push.apple.com'; // production: TestFlight and the App Store

type Row = { id: string; user_id: string; text_en: string; text_ar: string; link: { screen?: string; params?: Record<string, string> } | null };
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

// ---------- Apple's sign-in token for APNs (ES256), made from the .p8 key
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  bytes.forEach((x) => (s += String.fromCharCode(x)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
async function makeAppleJwt(keyText: string, keyId: string, teamId: string) {
  const pem = keyText.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: keyId }));
  const body = b64url(JSON.stringify({ iss: teamId, iat: Math.floor(Date.now() / 1000) }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

// Apple allows a new token only every 20 minutes (else 429 TooManyProviderTokenUpdates), so one token is used for about
// 45 minutes: kept in memory, and in the private table apns_provider_token (only this function can read it), so a restart
// of the function or another copy running at the same time uses the same token. save_apns_token keeps the first one saved:
// if two runs make a token at the same moment, both end up using the one that was saved first.
const KEEP_MS = 45 * 60 * 1000;
let memo: { token: string; kid: string; at: number } | null = null;
async function appleJwt(keyText: string, keyId: string, teamId: string, stale?: string): Promise<string> {
  if (!stale && memo && memo.kid === keyId && Date.now() - memo.at < KEEP_MS) return memo.token;
  if (!stale) {
    // { token, age in seconds } when the saved one is younger than 45 minutes.
    const { data: saved } = await db.rpc('current_apns_token', { p_kid: keyId });
    if (saved?.token) {
      memo = { token: saved.token, kid: keyId, at: Date.now() - Number(saved.age ?? 0) * 1000 };
      return saved.token;
    }
  }
  const fresh = await makeAppleJwt(keyText, keyId, teamId);
  const { data: kept, error } = await db.rpc('save_apns_token', { p_token: fresh, p_kid: keyId, p_stale: stale ?? null });
  if (!error && kept?.token) {
    memo = { token: kept.token, kid: keyId, at: Date.now() - Number(kept.age ?? 0) * 1000 };
    return kept.token;
  }
  memo = { token: fresh, kid: keyId, at: Date.now() };
  return fresh;
}
const RETRY_MS = Number(Deno.env.get('APNS_RETRY_MS') ?? '1500'); // the short wait before trying once more after 429 / 5xx
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Only Apple's status and reason are written in the log: never the key, the token, the phone token or the message.
const log = (status: number, reason: string, note = '') => console.log(`apns status=${status} reason=${reason || '-'}${note ? ' ' + note : ''}`);

// ---------- which switch in Settings > Notifications an alert belongs to (same rules as the app)
function kindOf(n: Row): 'messages' | 'offers' | 'saved_searches' | 'tickets' | 'other' {
  const en = n.text_en ?? '';
  const screen = n.link?.screen ?? '';
  if (/saved search/i.test(en)) return 'saved_searches';
  if (/ticket/i.test(en) || /ticket/i.test(screen)) return 'tickets';
  if (/^(Offer|Another price|Your offer)/.test(en) || /hold|on hold/i.test(en) || /sold|bought|price was/i.test(en) || screen === 'saleClaim' || screen === 'purchases') return 'offers';
  if (screen === 'chat') return 'messages';
  return 'other';
}
// Never a phone number, an email or a link in a notification; never a sold price.
function clean(t: string, n: Row, lang: 'ar' | 'en') {
  if (n.link?.screen === 'saleClaim') return lang === 'en' ? 'The buyer sent a price for your sale. Tap to see it.' : 'أرسل المشتري سعرًا لبيعك. اضغط لرؤيته.';
  return t
    .replace(/https?:\/\/\S+|www\.\S+/gi, '…')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '…')
    .replace(/(\+|00)?[\d٠-٩][\d٠-٩\s\-().]{6,}[\d٠-٩]/g, '…')
    .slice(0, 178);
}

Deno.serve(async (req) => {
  // 1. Only the database (with the random secret from app_secrets) may call this.
  const { data: sec } = await db.from('app_secrets').select('value').eq('key', 'push_secret').maybeSingle();
  if (!sec?.value || req.headers.get('x-push-secret') !== sec.value) return new Response('not allowed', { status: 401 });
  const { data: on } = await db.from('settings').select('value').eq('key', 'push_enabled').maybeSingle();
  if (!on || String(on.value) !== 'true') return new Response('push is off');
  const keyText = Deno.env.get('APNS_KEY'), keyId = Deno.env.get('APNS_KEY_ID'), teamId = Deno.env.get('APPLE_TEAM_ID');
  if (!keyText || !keyId || !teamId) return new Response('APNs secrets missing', { status: 500 });

  const body = await req.json().catch(() => null);
  const n: Row | undefined = body?.record;
  if (!n?.user_id) return new Response('nothing');

  // 2. Settings > Notifications
  const kind = kindOf(n);
  if (kind !== 'other') {
    const { data: p } = await db.from('notification_prefs').select('*').eq('user_id', n.user_id).maybeSingle();
    if (p && p[kind] === false) return new Response('switched off');
  }
  // 3. Never from (or about a chat with) a blocked person.
  if (n.link?.screen === 'chat' && n.link.params?.chatId) {
    const { data: c } = await db.from('chats').select('buyer_id, seller_id').eq('id', n.link.params.chatId).maybeSingle();
    if (c) {
      const other = c.buyer_id === n.user_id ? c.seller_id : c.buyer_id;
      if (other) {
        const { count } = await db.from('blocks').select('*', { count: 'exact', head: true })
          .or(`and(blocker_id.eq.${n.user_id},blocked_id.eq.${other}),and(blocker_id.eq.${other},blocked_id.eq.${n.user_id})`);
        if (count) return new Response('blocked');
      }
    }
  }
  // 4. The person's iPhones, and the red number (unread alerts).
  const { data: tokens } = await db.from('push_tokens').select('token, lang').eq('user_id', n.user_id).eq('kind', 'apns');
  if (!tokens?.length) return new Response('no phones');
  const { count: unread } = await db.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', n.user_id).is('read_at', null);
  let jwt = await appleJwt(keyText, keyId, teamId);
  const gone: string[] = [];
  for (const t of tokens) {
    const lang = t.lang === 'en' ? 'en' : 'ar';
    const payload = {
      aps: { alert: { title: lang === 'en' ? 'Village Marketplace' : 'سوق القرية', body: clean(lang === 'en' ? n.text_en : n.text_ar, n, lang) }, sound: 'default', badge: unread ?? 1, 'thread-id': n.link?.params?.chatId ?? kind },
      link: n.link ?? null,
      nid: n.id,
    };
    const send = () => fetch(`${APNS_HOST}/3/device/${t.token}`, {
      method: 'POST',
      headers: { authorization: `bearer ${jwt}`, 'apns-topic': BUNDLE_ID, 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-collapse-id': n.id.slice(0, 60), 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const reasonOf = async (r: Response) => (r.status === 200 ? '' : String((await r.json().catch(() => ({})))?.reason ?? ''));
    try {
      let r = await send();
      let reason = await reasonOf(r);
      log(r.status, reason);
      if (r.status === 403 && reason === 'ExpiredProviderToken') {
        // Apple says the token is too old: make a new one (shared with other runs) and try once more.
        jwt = await appleJwt(keyText, keyId, teamId, jwt);
        r = await send();
        reason = await reasonOf(r);
        log(r.status, reason, 'retry=new-token');
      } else if (r.status === 429 || r.status >= 500) {
        // Too many requests or Apple is busy: wait a moment and try once more with the same token.
        await wait(RETRY_MS);
        r = await send();
        reason = await reasonOf(r);
        log(r.status, reason, 'retry=same-token');
      }
      if (r.status === 410) gone.push(t.token);
      else if (r.status === 400 && ['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic'].includes(reason)) gone.push(t.token);
    } catch {
      // Apple did not answer: the alert is already saved in the app
      log(0, 'NoAnswer');
    }
  }
  // 5. Tokens Apple says are no longer valid are removed.
  if (gone.length) await db.from('push_tokens').delete().in('token', gone);
  return new Response('sent');
});
