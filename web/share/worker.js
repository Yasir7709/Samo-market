/**
 * Village Marketplace share page (PREPARED, NOT PUBLISHED).
 * A small Cloudflare Worker (free plan is enough) that answers https://<your address>/p/<post id>:
 * - active posts: first photo, title, price, area, condition and "Open in app", plus the preview tags WhatsApp
 *   reads (photo, title and price). Never the seller's name, chats, phone or email.
 * - removed, sold or hidden posts (or unknown ids): "This item is no longer available".
 * It reads only public_share data through the database function share_card (run supabase/enable_share_page.sql
 * first). It uses the PUBLISHABLE key only — never a secret key.
 * How to publish: see README, "Share page".
 */
const SUPABASE_URL = 'https://hogpituryxkzjykkrkya.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_m5IDSWQyyg-r3pswbqw5OQ_UgGUAhNu';
const APP_LINK = 'villagemarket://p/';
const COND = { new: ['New', 'جديد'], like_new: ['Like new', 'شبه جديد'], good: ['Good', 'جيد'], fair: ['Fair', 'مقبول'], repair: ['Needs repair', 'يحتاج إصلاح'], parts: ['Not working, for parts', 'لا يعمل - قطع غيار'] };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const page = (head, body) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${head}
<style>body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:#F7F3EC;color:#23261C}main{max-width:520px;margin:0 auto;padding:16px}
img{width:100%;border-radius:14px;background:#000;max-height:70vh;object-fit:contain}h1{font-size:22px;margin:14px 0 4px}.price{color:#5C6B3C;font-size:26px;font-weight:700}
.meta{color:#6B6B5E;margin:6px 0}.btn{display:block;text-align:center;background:#5C6B3C;color:#fff;text-decoration:none;padding:16px;border-radius:12px;font-weight:700;margin-top:18px}
.brand{font-weight:700;margin-bottom:12px}</style></head><body><main><div class="brand">سوق القرية · Village Marketplace</div>${body}</main></body></html>`;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/p\/([0-9a-f-]{36})\/?$/i);
    const gone = () => new Response(page('<title>Village Marketplace</title><meta name="robots" content="noindex">',
      '<h1>هذا الغرض لم يعد متوفرًا</h1><p class="meta">This item is no longer available</p>'), { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
    if (!m) return gone();
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/share_card`, {
      method: 'POST',
      headers: { apikey: PUBLISHABLE_KEY, authorization: `Bearer ${PUBLISHABLE_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_id: m[1] }),
    });
    const rows = r.ok ? await r.json() : [];
    const p = Array.isArray(rows) ? rows[0] : null;
    if (!p || !p.available) return gone();
    const photo = p.photo_path ? `${SUPABASE_URL}/storage/v1/object/public/post-photos/${p.photo_path}` : '';
    const price = `${Number(p.price).toLocaleString('en-US')} SAR · ${Number(p.price).toLocaleString('ar-SA')} ريال`;
    const cond = COND[p.condition] ?? ['', ''];
    const desc = `${price} · ${p.area_ar ?? ''} · ${p.area_en ?? ''}`;
    const head = `<title>${esc(p.title)} · ${esc(price)}</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="Village Marketplace · سوق القرية">
<meta property="og:title" content="${esc(p.title)} · ${esc(price)}"><meta property="og:description" content="${esc(desc)}">
${photo ? `<meta property="og:image" content="${esc(photo)}"><meta name="twitter:card" content="summary_large_image">` : ''}<meta name="robots" content="noindex">`;
    const body = `${photo ? `<img src="${esc(photo)}" alt="">` : ''}<h1>${esc(p.title)}</h1><div class="price">${esc(price)}</div>
<p class="meta">${esc(p.area_ar ?? '')} · ${esc(p.area_en ?? '')}</p><p class="meta">${esc(cond[1])} · ${esc(cond[0])}</p>
<a class="btn" href="${APP_LINK}${esc(m[1])}">افتح في التطبيق · Open in app</a>`;
    return new Response(page(head, body), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300' } });
  },
};
