// PREPARED, OFF: emails a copy of each new ticket to villagemarket.help@gmail.com.
// It needs an email service; nothing is sent until you turn it on (README, "Ticket emails").
// Runs on Supabase (Edge Functions), started by a Database Webhook on new rows in public.tickets.
// Secrets are set in Supabase (never in the app): RESEND_API_KEY, TICKET_EMAIL_FROM.
// deno-lint-ignore-file
// @ts-nocheck
Deno.serve(async (req) => {
  const enabled = Deno.env.get('TICKET_EMAIL_ENABLED') === 'true';
  if (!enabled) return new Response('off', { status: 200 });
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('TICKET_EMAIL_FROM');
  if (!key || !from) return new Response('missing settings', { status: 500 });
  const payload = await req.json().catch(() => null);
  const t = payload?.record;
  if (!t) return new Response('no ticket', { status: 400 });
  const subject = `Ticket #${t.number} · ${t.subject}`;
  const text = [`Ticket #${t.number}`, `Subject: ${t.subject}`, `From: ${t.user_name ?? ''} <${t.user_email ?? ''}>`, `App ${t.app_version ?? ''} · ${t.device_model ?? ''} · ${t.os_version ?? ''} · ${t.lang ?? ''}`, '', 'Open Admin > Tickets in the app to read and answer.'].join('\n');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to: ['villagemarket.help@gmail.com'], subject, text }),
  });
  return new Response(r.ok ? 'sent' : 'failed', { status: r.ok ? 200 : 502 });
});
