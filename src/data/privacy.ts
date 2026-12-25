/**
 * Blocking (demo data on the phone; the server has the same rules in supabase/setup.sql).
 * It works both ways: neither person sees the other's posts, profile, search results or alerts, and they cannot
 * send messages, photos or offers, or hold each other's items. The blocked person is never told.
 */
import { clockNow } from '../core/clock';
import { state, update } from './core';
import type { Chat, DB } from './types';

/** Did either of them block the other? */
export function blockedWith(d: DB, a?: string | null, b?: string | null): boolean {
  if (!a || !b || a === b) return false;
  return !!d.users.find((u) => u.id === a)?.blocked.includes(b) || !!d.users.find((u) => u.id === b)?.blocked.includes(a);
}
export const iBlocked = (d: DB, me?: string | null, other?: string | null) => !!me && !!other && !!d.users.find((u) => u.id === me)?.blocked.includes(other);
export const chatOther = (c: Chat, me: string) => (c.buyerId === me ? c.sellerId : c.buyerId);
/** Can I send in this chat? (never says who blocked) */
export function canMessage(d: DB, c: Chat | undefined, me: string): boolean {
  if (!c) return false;
  const other = chatOther(c, me);
  if (!other || other === 'deleted' || !d.users.some((u) => u.id === other && !u.deleted)) return false;
  if (d.users.find((u) => u.id === me)?.suspended) return false;
  return !blockedWith(d, me, other);
}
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
