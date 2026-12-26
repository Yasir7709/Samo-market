/**
 * Blocking (demo data on the phone; the server has the same rules in supabase/setup.sql).
 * It works both ways: neither person sees the other's posts, profile, search results or alerts, and they cannot
 * send messages, photos or offers, or hold each other's items. The blocked person is never told.
 */
import { clockNow } from '../core/clock';
import { state, update } from './core';
import { isServer } from './mode';
import type { Chat, DB, L10n, Notice, NotifPrefs } from './types';

/** Did either of them block the other? */
export function blockedWith(d: DB, a?: string | null, b?: string | null): boolean {
  if (!a || !b || a === b) return false;
  return !!d.users.find((u) => u.id === a)?.blocked.includes(b) || !!d.users.find((u) => u.id === b)?.blocked.includes(a);
}
export const iBlocked = (d: DB, me?: string | null, other?: string | null) => !!me && !!other && !!d.users.find((u) => u.id === me)?.blocked.includes(other);
export const chatOther = (c: Chat, me: string) => (c.buyerId === me ? c.sellerId : c.buyerId);
/**
 * A chat is open, closed (the item was removed, or is gone) or paused (Admin is reviewing the post).
 * Closed and paused chats keep their old messages; nobody can send messages, photos or offers.
 * On the server the state comes from my_chat_states(); here it is worked out from the item.
 */
export type ChatState = 'open' | 'closed' | 'paused';
export function chatStateOf(d: DB, c: Chat): ChatState {
  if (c.state) return c.state;
  // A direct message (from a profile) is not about a post: open while both people are there.
  if (c.kind === 'direct') return c.buyerId === 'deleted' || c.sellerId === 'deleted' ? 'closed' : 'open';
  const it = d.items.find((x) => x.id === c.itemId);
  // Server: a post I cannot read yet is decided by the server state (and can_message); demo: a missing post is gone.
  if (!it) return isServer() ? 'open' : 'closed';
  if (it.status === 'removed') return 'closed';
  if (it.hidden && it.hiddenBy === 'admin') return 'paused';
  return 'open';
}
/** "Delete chat from my list" hides it only for me. */
export const hiddenForMe = (c: Chat, me: string) => !!c.hiddenFor?.includes(me);
/** Can I send in this chat? (never says who blocked) */
export function canMessage(d: DB, c: Chat | undefined, me: string): boolean {
  if (!c) return false;
  if (chatStateOf(d, c) !== 'open') return false;
  const other = chatOther(c, me);
  if (!other || other === 'deleted' || !d.users.some((u) => u.id === other && !u.deleted)) return false;
  if (d.users.find((u) => u.id === me)?.suspended) return false;
  if (c.kind === 'direct' && d.users.find((u) => u.id === other)?.suspended) return false;
  return !blockedWith(d, me, other);
}
/** The direct chat between two people (one for each pair, whoever started it). */
export const directChatWith = (d: DB, me: string, other: string) => d.chats.find((c) => c.kind === 'direct' && ((c.buyerId === me && c.sellerId === other) || (c.buyerId === other && c.sellerId === me)));
/** Can I start (or open) a direct chat with this person? Never says who blocked whom. */
export function canDirect(d: DB, me: string | null | undefined, other: string | null | undefined): boolean {
  if (!me || !other || me === other || other === 'deleted') return false;
  const u = d.users.find((x) => x.id === other);
  if (!u || u.deleted || u.suspended) return false;
  return !blockedWith(d, me, other);
}
export const DIRECT_PER_DAY = 10;
/** Admin: how many different people blocked each user. */
export function blockCounts(d: DB): Record<string, number> {
  const out: Record<string, number> = {};
  d.users.forEach((u) => u.blocked.forEach((b) => (out[b] = (out[b] ?? 0) + 1)));
  return out;
}

export const privacyRepo = {
  /** Block: a hold between them ends at once (the item is available again) and open offers between them are cancelled. */
  blockUser(me: string, other: string) {
    if (!me || !other || me === other) return;
    update((d) => {
      const u = d.users.find((x) => x.id === me);
      if (!u) return;
      if (!u.blocked.includes(other)) u.blocked = [...u.blocked, other];
      const now = clockNow();
      d.items.forEach((x) => {
        if (x.status === 'hold' && x.hold && ((x.sellerId === me && x.hold.buyerId === other) || (x.sellerId === other && x.hold.buyerId === me))) {
          Object.assign(x, { status: 'active', hold: undefined, lastHoldEndedAt: now, offer: undefined });
        }
      });
      d.chats.forEach((c) => {
        if (!((c.buyerId === me && c.sellerId === other) || (c.buyerId === other && c.sellerId === me))) return;
        c.messages.forEach((m) => { if (m.offer && m.offer.status === 'pending') m.offer = { ...m.offer, status: 'cancelled' }; });
      });
    });
  },
  /** Unblock: they see and can message each other again. Old offers and holds do not come back. */
  unblockUser(me: string, other: string) {
    update((d) => {
      const u = d.users.find((x) => x.id === me);
      if (u) u.blocked = u.blocked.filter((x) => x !== other);
    });
  },
  blockedList: (me: string) => (state.db.users.find((u) => u.id === me)?.blocked ?? []).map((id) => ({ id, name: state.db.users.find((u) => u.id === id)?.name ?? '' })),
};

/** Is this seller suspended? Their posts are hidden from everyone except them and Admin; nobody can hold or make offers. */
export const sellerSuspended = (d: DB, sellerId?: string | null) => !!sellerId && !!d.users.find((u) => u.id === sellerId)?.suspended;

/** Chat list actions (demo here; the server versions are set in server/actions.ts). */
export const chatApi = {
  /** "Delete chat from my list" (the other person keeps it). */
  hide(chatId: string, me: string) {
    update((d) => {
      const c = d.chats.find((x) => x.id === chatId);
      if (c) c.hiddenFor = [...new Set([...(c.hiddenFor ?? []), me])];
    });
  },
  /** "Message" on a profile: the direct chat with that person (made if needed; up to 10 new ones a day). Null if not allowed. */
  openDirect(me: string, other: string): string | null | 'too_many' {
    const known = directChatWith(state.db, me, other);
    if (known) {
      if (known.hiddenFor?.includes(me)) update((d) => { const c = d.chats.find((x) => x.id === known.id); if (c) c.hiddenFor = c.hiddenFor?.filter((x) => x !== me); });
      return known.id;
    }
    if (!canDirect(state.db, me, other)) return null;
    const today = state.db.chats.filter((c) => c.kind === 'direct' && c.buyerId === me && Number(c.id.split('_')[2] ?? 0) > clockNow() - 86400000).length;
    if (today >= DIRECT_PER_DAY) return 'too_many';
    const id = `c_dm_${clockNow()}_${Math.random().toString(36).slice(2, 7)}`;
    update((d) => { d.chats.push({ id, itemId: '', kind: 'direct', buyerId: me, sellerId: other, messages: [], readBy: {} }); });
    return id;
  },
  /** Opening the chat marks it read (also when only a new hold made it unread). */
  markRead(chatId: string, me: string) {
    update((d) => { const c = d.chats.find((x) => x.id === chatId); if (c) c.readBy = { ...c.readBy, [me]: clockNow() }; });
  },
  /** Waits until the chat exists on the server (a new chat is made there first); gives its final id. */
  ready: async (chatId: string): Promise<string> => chatId,
  /** Take a saved post that is no longer available out of Saved items. */
  unsave(itemId: string, me: string) {
    update((d) => {
      const it = d.items.find((x) => x.id === itemId);
      if (it) it.savedBy = it.savedBy.filter((u) => u !== me);
      d.savedGone = (d.savedGone ?? []).filter((x) => x !== itemId);
    });
  },
};

/** Saved posts I can no longer open (removed, hidden by Admin, seller suspended or blocked): "This item is no longer available". */
export function savedGoneIds(d: DB, me: string): string[] {
  const local = d.items.filter((x) => x.savedBy.includes(me) && x.sellerId !== me && (x.status === 'removed' || (x.hidden && x.hiddenBy === 'admin') || sellerSuspended(d, x.sellerId) || blockedWith(d, me, x.sellerId))).map((x) => x.id);
  return [...new Set([...local, ...(d.savedGone ?? [])])];
}

// ---------------------------------------------------------------- alerts (read / unread) and which ones pop up
export const DEFAULT_PREFS: NotifPrefs = { messages: true, offers: true, savedSearches: true, tickets: true };
export const prefsOf = (d: DB, me?: string | null): NotifPrefs => ({ ...DEFAULT_PREFS, ...(me ? d.notifPrefs?.[me] : undefined) });
/** Which switch an alert belongs to (the same rules are used by the push function on the server). */
export function noticeKind(n: { text: L10n; link?: Notice['link'] }): keyof NotifPrefs | 'other' {
  const en = n.text.en ?? '';
  const screen = n.link?.screen ?? '';
  if (/saved search/i.test(en)) return 'savedSearches';
  if (/ticket/i.test(en) || /ticket/i.test(screen)) return 'tickets';
  if (/^(Offer|Another price|Your offer)/.test(en) || /hold|on hold/i.test(en) || /sold|bought/i.test(en)) return 'offers';
  if (screen === 'chat') return 'messages';
  return 'other';
}
export const unreadNotices = (d: DB, me?: string | null) => d.notices.filter((n) => n.userId === me && !n.readAt);
export const alertsApi = {
  markRead(ids: string[]) {
    if (!ids.length) return;
    update((d) => { d.notices.forEach((n) => { if (ids.includes(n.id) && !n.readAt) n.readAt = clockNow(); }); });
  },
  markAllRead(me: string) {
    alertsApi.markRead(unreadNotices(state.db, me).map((n) => n.id));
  },
  setPrefs(me: string, p: Partial<NotifPrefs>) {
    update((d) => { d.notifPrefs = { ...(d.notifPrefs ?? {}), [me]: { ...prefsOf(d, me), ...p } }; });
  },
};
