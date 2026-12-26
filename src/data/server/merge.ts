/**
 * Putting freshly loaded account data into the app WITHOUT losing what arrived while it was loading (pure, also run by
 * the tests with the server answers in different orders).
 *
 * loadAll() asks the server for many things at once and finishes later. Meanwhile the Home list, live updates (new
 * messages and alerts) and the person's own actions keep changing the data. So the result is merged into the CURRENT
 * data, never put over it from an older copy:
 * - posts and people that arrived meanwhile (e.g. Home) stay; for rows in both, the newer one wins (the caller rebuilds
 *   posts from the newest server row);
 * - chats: the server's list wins, but a chat that appeared while loading stays; a chat that was there before loading
 *   and is no longer on the server (removed or hidden) does not come back; messages are joined by id (new ones that
 *   arrived meanwhile and messages waiting to be sent stay);
 * - alerts are joined by id, and one read meanwhile stays read;
 * - tickets: messages joined by id;
 * - posts the server says are gone, and posts of people blocked either way, never come back.
 */
import type { DB, Item, Message } from '../types';

export type MergeInfo = {
  /** Chats that were already on the phone when loading started. */
  chatsAtStart: Set<string>;
  /** People blocked either way (their posts never show). */
  blocked: string[];
  /** Posts the server says are gone (removed, hidden or deleted). */
  gone: string[];
  /** true when this post has a server row (from loading or from the Home list). */
  hasRow: (id: string) => boolean;
};

const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
function joinMessages(a: Message[], b: Message[]): Message[] {
  const out = byId(a);
  for (const m of b) {
    const x = out.get(m.id);
    // The server's copy wins once it is saved; a message still waiting to be sent stays as it is.
    if (!x) out.set(m.id, m);
    else if (x.state && !m.state) out.set(m.id, m);
  }
  return [...out.values()].sort((p, q) => p.at - q.at);
}

export function mergeLoaded(cur: DB, fresh: DB, info: MergeInfo): DB {
  const out: DB = { ...fresh };
  const gone = new Set(info.gone);
  const blocked = new Set(info.blocked);
  // Posts: fresh first, then everything that arrived meanwhile (Home, live updates), never a gone or blocked one.
  const items = byId(fresh.items);
  for (const it of cur.items) if (!items.has(it.id) && info.hasRow(it.id) && !gone.has(it.id)) items.set(it.id, it);
  out.items = [...items.values()].filter((it: Item) => !blocked.has(it.sellerId) && !gone.has(it.id));
  // People: fresh first, plus sellers that arrived meanwhile.
  const users = byId(fresh.users);
  for (const u of cur.users) if (!users.has(u.id)) users.set(u.id, u);
  out.users = [...users.values()];
  // Chats.
  const curChats = byId(cur.chats);
  out.chats = fresh.chats.map((c) => { const x = curChats.get(c.id); return x ? { ...c, messages: joinMessages(c.messages, x.messages) } : c; });
  for (const c of cur.chats) if (!info.chatsAtStart.has(c.id) && !out.chats.some((x) => x.id === c.id)) out.chats.unshift(c);
  // Alerts.
  const notes = byId(fresh.notices);
  for (const n of cur.notices) {
    const x = notes.get(n.id);
    if (!x) notes.set(n.id, n);
    else if (n.readAt && !x.readAt) notes.set(n.id, { ...x, readAt: n.readAt });
  }
  out.notices = [...notes.values()].sort((a, b) => a.at - b.at);
  // Tickets: messages joined by id.
  if (cur.tickets?.length) {
    const curT = byId(cur.tickets);
    out.tickets = (fresh.tickets ?? []).map((t) => { const x = curT.get(t.id); if (!x) return t; const ids = new Set(t.messages.map((m) => m.id)); return { ...t, messages: [...t.messages, ...x.messages.filter((m) => !ids.has(m.id))] }; });
  }
  // Kept on the phone: drafts, recent searches and translations made meanwhile.
  out.drafts = { ...(fresh.drafts ?? {}), ...(cur.drafts ?? {}) };
  out.translations = { ...(fresh.translations ?? {}), ...(cur.translations ?? {}) };
  return out;
}

/**
 * Signed in: the copy saved on the phone is shown at once, merged with what is already there (posts and sellers the
 * Home list loaded meanwhile stay). Everything private comes from the saved copy of THIS account only.
 */
export function mergeCached(cur: DB, saved: DB): DB {
  const items = byId(saved.items ?? []);
  for (const it of cur.items) items.set(it.id, it); // loaded just now: newer than the saved copy
  const users = byId(saved.users ?? []);
  for (const u of cur.users) if (!users.has(u.id)) users.set(u.id, u);
  return { ...saved, items: [...items.values()], users: [...users.values()], stores: [], orders: [] };
}
