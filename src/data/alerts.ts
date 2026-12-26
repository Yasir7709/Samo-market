/**
 * Alerts (pure helpers, also run by the tests): what kind each alert is, its title and text, grouping the messages of one
 * chat, the ONE banner shown after logging in or coming back ("You have 10 new notifications"), and the banner that
 * updates while the app is open ("Jon · 4 new messages"). Names and messages are kept apart with Unicode direction
 * isolates, so Arabic names inside English lines (and English inside Arabic) keep the right order.
 */
import type { Lang, Notice } from './types';

export const FSI = '⁨';
export const PDI = '⁩';
/** Keep a name, text, number or time in its own direction inside a line of the other language. */
export const iso = (s: string | number | undefined | null) => `${FSI}${s ?? ''}${PDI}`;
/** Join parts with " · ", each kept apart. */
export const joinIso = (...parts: (string | number | undefined | null | false)[]) => parts.filter((x) => x !== undefined && x !== null && x !== false && x !== '').map((x) => iso(x as string)).join(' · ');
const stripIso = (s: string) => s.replace(/[⁦-⁩]/g, '');

export type AlertType = 'message' | 'offer' | 'hold' | 'sale' | 'ticket' | 'warning' | 'photo_removed' | 'suspended' | 'post_hidden' | 'saved_search' | 'other';
/** The kind of an alert (the server's kind when there is one; older alerts are recognised by their link and words). */
export function alertType(n: Pick<Notice, 'kind' | 'text' | 'link'>): AlertType {
  const k = n.kind;
  if (k === 'message' || k === 'warning' || k === 'photo_removed' || k === 'suspended') return k;
  const en = stripIso(n.text.en ?? '');
  const screen = n.link?.screen ?? '';
  if (n.link?.params?.notice === 'warning' || /^(A warning from Village Marketplace|Warning about your account)/.test(en)) return 'warning';
  if (n.link?.params?.notice === 'photo') return 'photo_removed';
  if (n.link?.params?.notice === 'suspended') return 'suspended';
  if (screen === 'myPost' && /was hidden|stays hidden/.test(en)) return 'post_hidden';
  if (/saved search/i.test(en)) return 'saved_search';
  if (/ticket/i.test(en) || /ticket/i.test(screen)) return 'ticket';
  if (/^(Offer|Another price|Your offer)/.test(en)) return 'offer';
  if (/hold|on hold/i.test(en)) return 'hold';
  if (/sold|bought|price/i.test(en) || screen === 'purchases' || screen === 'saleClaim') return 'sale';
  if (screen === 'chat') return 'message';
  return 'other';
}
/** Admin notices have their own page (what happened, the reason, what to do next). */
export const isAdminNotice = (t: AlertType) => t === 'warning' || t === 'photo_removed' || t === 'suspended' || t === 'post_hidden';
/** Where tapping an alert goes. */
export function alertRoute(n: Notice): { screen: string; params?: Record<string, string> } | undefined {
  const t = alertType(n);
  if (isAdminNotice(t)) {
    const p = n.link?.params ?? {};
    return { screen: 'adminNotice', params: { notice: t, noticeId: n.id, reason: p.reason ?? '', msg: p.msg ?? '', itemId: p.itemId ?? '' } };
  }
  return n.link;
}
/** "Jon: hello" → name and message (the server keeps them apart with isolates; older alerts use the first ": "). */
export function splitSender(text: string): { name: string; body: string } | null {
  const m = text.match(/^⁨([^⁩]*)⁩: ⁨([\s\S]*)⁩$/);
  if (m) return { name: m[1], body: m[2] };
  const i = text.indexOf(': ');
  if (i > 0 && i < 41) return { name: text.slice(0, i), body: text.slice(i + 2) };
  return null;
}
export const chatOf = (n: Pick<Notice, 'link'>) => (n.link?.screen === 'chat' ? n.link.params?.chatId : undefined);

// ---------- numbers in words (Arabic has its own forms for 1, 2, 3-10 and 11+)
export function newNotificationsText(n: number, lang: Lang): string {
  if (lang === 'ar') return n === 1 ? 'لديك إشعار جديد' : n === 2 ? 'لديك إشعاران جديدان' : n <= 10 ? `لديك ${n} إشعارات جديدة` : `لديك ${n} إشعارًا جديدًا`;
  return n === 1 ? 'You have 1 new notification' : `You have ${n} new notifications`;
}
export function newMessagesText(n: number, lang: Lang): string {
  if (lang === 'ar') return n === 1 ? 'رسالة جديدة' : n === 2 ? 'رسالتان جديدتان' : n <= 10 ? `${n} رسائل جديدة` : `${n} رسالة جديدة`;
  return n === 1 ? '1 new message' : `${n} new messages`;
}

export type Banner = { key: string; title: string; text: string; userId?: string; type: AlertType | 'summary'; count: number; at: number; route?: { screen: string; params?: Record<string, string> }; ids: string[] };
/** One alert as a banner: the person's name in bold and the message (or the kind's title), with where it opens. */
export function bannerFor(n: Notice, lang: Lang, titles: Record<string, string>): Banner {
  const t = alertType(n);
  const text = lang === 'ar' ? n.text.ar ?? n.text.en ?? '' : n.text.en ?? n.text.ar ?? '';
  const s = t === 'message' ? splitSender(text) : null;
  return {
    key: chatOf(n) ? `chat:${chatOf(n)}` : n.id,
    title: s ? s.name : titles[t] ?? titles.other ?? '',
    text: s ? s.body : stripIso(text),
    userId: t === 'message' ? n.link?.params?.from : undefined,
    type: t, count: 1, at: n.at, route: alertRoute(n), ids: [n.id],
  };
}
/**
 * While the app is open: new alerts update ONE banner. Several messages from the same chat become "Jon · 4 new
 * messages"; another alert replaces the banner (never a queue).
 */
export function nextBanner(cur: Banner | null, fresh: Notice[], lang: Lang, titles: Record<string, string>): Banner | null {
  let b = cur;
  for (const n of fresh.slice().sort((a, c) => a.at - c.at)) {
    const nb = bannerFor(n, lang, titles);
    if (b && b.key === nb.key && nb.type === 'message') {
      const count = b.count + 1;
      b = { ...nb, count, ids: [...b.ids, n.id], text: count > 1 ? newMessagesText(count, lang) : nb.text };
    } else b = nb;
  }
  return b;
}
/**
 * After logging in, opening the app or coming back: never old alerts one by one. None: nothing. One: that one.
 * More: "You have 10 new notifications" (opens Alerts).
 */
export function startupBanner(unseen: Notice[], lang: Lang, titles: Record<string, string>): Banner | null {
  if (!unseen.length) return null;
  if (unseen.length === 1) return bannerFor(unseen[0], lang, titles);
  return { key: 'summary', title: titles.summary ?? '', text: newNotificationsText(unseen.length, lang), type: 'summary', count: unseen.length, at: Math.max(...unseen.map((n) => n.at)), route: { screen: 'notices' }, ids: unseen.map((n) => n.id) };
}

/** The Alerts page: the messages of one chat in one row (with the number and the newest message). */
export type AlertRow = { key: string; newest: Notice; all: Notice[]; unread: number };
export function alertRows(list: Notice[]): AlertRow[] {
  const rows = new Map<string, AlertRow>();
  for (const n of list.slice().sort((a, b) => b.at - a.at)) {
    const key = chatOf(n) && alertType(n) === 'message' ? `chat:${chatOf(n)}` : n.id;
    const r = rows.get(key);
    if (r) { r.all.push(n); if (!n.readAt) r.unread++; } else rows.set(key, { key, newest: n, all: [n], unread: n.readAt ? 0 : 1 });
  }
  return [...rows.values()];
}
/** Alerts to mark as read when this page is opened (a chat, a post, a ticket or a sale). */
export function alertsFor(list: Notice[], what: { chatId?: string; itemId?: string; ticketId?: string; saleId?: string }): string[] {
  return list.filter((n) => !n.readAt && n.link?.params && (
    (what.chatId && n.link.params.chatId === what.chatId) || (what.itemId && n.link.params.itemId === what.itemId)
    || (what.ticketId && n.link.params.ticketId === what.ticketId) || (what.saleId && n.link.params.saleId === what.saleId))).map((n) => n.id);
}
