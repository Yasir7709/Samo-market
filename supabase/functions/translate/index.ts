// Village Marketplace: translate — translates a post or a chat message with Microsoft Azure Translator, once, and saves it.
// ONE FILE: paste it in Supabase → Edge Functions → Deploy a new function → name "translate".
// Switch: "Verify JWT" / "Enforce JWT verification" = OFF. The function checks the login itself (see loggedIn below).
// Secrets: TRANSLATOR_KEY and TRANSLATOR_REGION (from your Azure Translator resource). Never in the app or GitHub.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are given by Supabase itself.
//
// The app sends only { kind: 'post' | 'message', id, to: 'ar' | 'en' } — never free text. The function reads the post or
// message WITH THE PERSON'S OWN LOGIN, so the database rules decide whether they may read it. Posts are translated once for
// everyone (again only after an edit); chat messages only for the two people in that chat. Phone numbers, emails and links
// are not sent. A limit per person per day. If anything fails, the app simply shows the original text.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const LIMIT_CALLS = 300; // per person per day
const LIMIT_CHARS = 40000; // per person per day
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const json = (x: unknown) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });

// Hide contact details before sending (numbers like prices and sizes stay as they are).
const mask = (t: string) => (t ?? '')
  .replace(/https?:\/\/\S+|www\.\S+/gi, '…')
  .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '…')
  .replace(/(\+|00)?[\d٠-٩][\d٠-٩\s\-().]{8,}[\d٠-٩]/g, '…');

async function azure(texts: string[], to: 'ar' | 'en'): Promise<string[] | null> {
  const key = Deno.env.get('TRANSLATOR_KEY'), region = Deno.env.get('TRANSLATOR_REGION');
  if (!key || !region) return null;
  const r = await fetch(`https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=${to}`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': key, 'Ocp-Apim-Subscription-Region': region, 'content-type': 'application/json' },
    body: JSON.stringify(texts.map((Text) => ({ Text: mask(Text) }))),
  });
  if (!r.ok) return null; // free limit reached, wrong key, …
  const out = await r.json();
  return (out as any[]).map((x) => x?.translations?.[0]?.text ?? '');
}

// The login is checked here, by the function itself ("Verify JWT" is OFF in Supabase, because that switch can refuse
// valid users in projects with the new signing keys). No login, a wrong one or an expired one: 401, nothing is read or sent.
const refuse = () => new Response(JSON.stringify({ ok: false, reason: 'login' }), { status: 401, headers: { 'content-type': 'application/json' } });
async function loggedIn(req: Request) {
  const auth = req.headers.get('Authorization') ?? '';
  const m = auth.match(/^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/);
  if (!m) return null;
  const user = createClient(Deno.env.get('SUPABASE_URL')!, (Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY'))!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  // Supabase Auth checks the signature and the expiry (it works with the old and the new signing keys).
  const { data, error } = await user.auth.getUser(m[1]);
  if (error || !data?.user?.id) return null;
  return { user, u: data };
}

Deno.serve(async (req) => {
  try {
    const who = await loggedIn(req);
    if (!who) return refuse();
    const { user, u } = who;
    // Only active accounts (not suspended, profile finished).
    const { data: active } = await user.rpc('can_act');
    if (!active) return json({ ok: false, reason: 'not_allowed' });
    const { kind, id, to } = await req.json();
    if (!['post', 'message'].includes(kind) || typeof id !== 'string' || !['ar', 'en'].includes(to)) return json({ ok: false, reason: 'bad' });

    // Saved already?
    if (kind === 'post') {
      const { data: have } = await user.from('post_translations').select('*').eq('post_id', id).eq('lang', to).maybeSingle();
      if (have) return json({ ok: true, ...have });
    } else {
      const { data: have } = await user.from('message_translations').select('*').eq('message_id', id).eq('lang', to).maybeSingle();
      if (have) return json({ ok: true, ...have });
    }
    // May this person read it? (their own login: the database rules decide)
    let texts: string[] = [];
    if (kind === 'post') {
      const { data: p } = await user.from('posts').select('id, title, description, issue').eq('id', id).maybeSingle();
      if (!p) return json({ ok: false, reason: 'not_found' });
      texts = [p.title ?? '', p.description ?? '', p.issue ?? ''];
    } else {
      const { data: m } = await user.from('messages').select('id, body').eq('id', id).maybeSingle();
      if (!m || !m.body) return json({ ok: false, reason: 'not_found' });
      texts = [m.body];
    }
    // A limit per person per day.
    const chars = texts.join('').length;
    const today = new Date().toISOString().slice(0, 10);
    const { data: use } = await admin.from('translate_usage').select('*').eq('user_id', u.user.id).eq('day', today).maybeSingle();
    if (use && (use.calls >= LIMIT_CALLS || use.chars + chars > LIMIT_CHARS)) return json({ ok: false, reason: 'limit' });
    await admin.from('translate_usage').upsert({ user_id: u.user.id, day: today, calls: (use?.calls ?? 0) + 1, chars: (use?.chars ?? 0) + chars });

    const out = await azure(texts, to);
    if (!out) return json({ ok: false, reason: 'unavailable' });
    if (kind === 'post') {
      const row = { post_id: id, lang: to, title: out[0] ?? '', description: out[1] ?? '', issue: out[2] ?? '' };
      await admin.from('post_translations').upsert(row);
      return json({ ok: true, ...row });
    }
    const row = { message_id: id, lang: to, body: out[0] ?? '' };
    await admin.from('message_translations').upsert(row);
    return json({ ok: true, ...row });
  } catch {
    return json({ ok: false, reason: 'error' });
  }
});
