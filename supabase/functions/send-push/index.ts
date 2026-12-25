// Village Marketplace: send-push (PREPARED, OFF).
// Sends the same alerts as inside the app to phones while the app is closed, through the free Expo push service.
// It runs only when ALL of these are true (see README "Push notifications"):
//   1. the app is built with PUSH_ENABLED = true (src/config/server.ts),
//   2. settings.push_enabled = true in the database,
//   3. this function is deployed and a Database Webhook calls it on INSERT into public.notifications,
//      with the header  x-push-secret: <PUSH_WEBHOOK_SECRET>  (set with: supabase secrets set PUSH_WEBHOOK_SECRET=...).
// Keys: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are given to Edge Functions by Supabase itself. They are never in the app or in GitHub.
//
// Rules: the text is in each phone's language; it never contains a phone number, an email or a sold price
// (numbers and emails typed in a message are hidden); Settings > Notifications is followed; nothing is sent
// from (or about a chat with) a blocked person.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type Row = { id: string; user_id: string; text_en: string; text_ar: string; link: { screen?: string; params?: Record<string, string> } | null };

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

/** The same switches as the app (src/data/privacy.ts noticeKind). */
function kindOf(n: Row): 'messages' | 'offers' | 'saved_searches' | 'tickets' | 'other' {
  const en = n.text_en ?? '';
  const screen = n.link?.screen ?? '';
  if (/saved search/i.test(en)) return 'saved_searches';
  if (/ticket/i.test(en) || /ticket/i.test(screen)) return 'tickets';
  if (/^(Offer|Another price|Your offer)/.test(en) || /hold|on hold/i.test(en) || /sold|bought/i.test(en)) return 'offers';
  if (screen === 'chat') return 'messages';
  return 'other';
}
/** Never a phone number or an email in a notification. */
function clean(t: string) {
  return t
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '…')
    .replace(/(\+|00)?[\d٠-٩][\d٠-٩\s\-().]{6,}[\d٠-٩]/g, '…')
    .slice(0, 180);
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-push-secret') !== secret) return new Response('not allowed', { status: 401 });
  const { data: on } = await db.from('settings').select('value').eq('key', 'push_enabled').maybeSingle();
  if (!on || String(on.value) !== 'true') return new Response('push is off');
  const body = await req.json().catch(() => null);
  const n: Row | undefined = body?.record;
  if (!n?.user_id) return new Response('nothing');

  // Settings > Notifications
  const kind = kindOf(n);
  if (kind !== 'other') {
    const { data: p } = await db.from('notification_prefs').select('*').eq('user_id', n.user_id).maybeSingle();
    if (p && p[kind] === false) return new Response('switched off');
  }
  // Never from a blocked person (chats: either of them blocked the other).
  if (n.link?.screen === 'chat' && n.link.params?.chatId) {
    const { data: c } = await db.from('chats').select('buyer_id, seller_id').eq('id', n.link.params.chatId).maybeSingle();
    if (c) {
      const other = c.buyer_id === n.user_id ? c.seller_id : c.buyer_id;
      const { count } = await db.from('blocks').select('*', { count: 'exact', head: true })
        .or(`and(blocker_id.eq.${n.user_id},blocked_id.eq.${other}),and(blocker_id.eq.${other},blocked_id.eq.${n.user_id})`);
      if (count) return new Response('blocked');
    }
  }
  const { data: tokens } = await db.from('push_tokens').select('token, lang').eq('user_id', n.user_id);
  if (!tokens?.length) return new Response('no phones');
  const messages = tokens.map((t) => ({
    to: t.token,
    title: t.lang === 'en' ? 'Village Marketplace' : 'سوق القرية',
    body: clean(t.lang === 'en' ? n.text_en : n.text_ar),
    data: { link: n.link ?? null },
    sound: 'default',
  }));
  const res = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(messages) });
  const out = await res.json().catch(() => ({}));
  // Phones that no longer exist: remove their tokens.
  const gone = (out?.data ?? []).map((r: any, i: number) => (r?.details?.error === 'DeviceNotRegistered' ? tokens[i].token : null)).filter(Boolean);
  if (gone.length) await db.from('push_tokens').delete().in('token', gone);
  return new Response('sent');
});
