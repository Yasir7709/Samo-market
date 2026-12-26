/**
 * The Admin can also use the app as a normal person (same account): Admin > Settings > "Use the app as a normal user",
 * and back with "Admin" at the top of Me. The choice is remembered on this phone; the first login opens the Admin pages.
 * In the normal app the Admin sees exactly what everyone sees (extra rows the server sends an Admin are filtered out),
 * and other people never see that this account is the Admin. The server checks do not change.
 */
import type { DB, Item, Role } from '../data/types';

/** Which pages to show: the Admin pages, unless this Admin chose the normal app on this phone. */
export function viewRole(isAdmin: boolean, userId: string | null, adminAsUser?: string): Role {
  return isAdmin && userId && adminAsUser !== userId ? 'admin' : 'user';
}

/** A tapped alert opens on the right side: Admin pages for reports, tickets and other Admin alerts; the normal app for
 *  chats, offers, holds, sales and posts. null: open where the person is now. */
const NORMAL_SCREENS = ['chat', 'item', 'myPost', 'myPosts', 'purchases', 'saleClaim', 'hold', 'sellerProfile', 'pay', 'savedSearches', 'adminNotice'];
export function linkView(screen: string): 'admin' | 'user' | null {
  if (screen === 'adminNotice') return 'user'; // a notice to this person about their own account
  if (/^admin/.test(screen)) return 'admin';
  return NORMAL_SCREENS.includes(screen) ? 'user' : null;
}

/** The small number on "Admin" in Me: open reports (one per person or post), open tickets and posts waiting for review. */
export function adminPendingCount(db: DB): number {
  const reports = new Set(db.reports.filter((r) => r.status === 'open' && (r.kind === 'item' || r.kind === 'user')).map((r) => `${r.kind}:${r.targetId}`)).size;
  const tickets = (db.tickets ?? []).filter((t) => t.status === 'open').length;
  const review = db.items.filter((it) => it.hidden && it.hiddenBy === 'admin' && it.moderation?.reviewRequestedAt).length;
  return reports + tickets + review;
}

/** What everyone may see in lists (normal app): on sale or on hold, not hidden, seller not suspended. */
export function publicVisible(db: DB, it: Item, viewer: string | null): boolean {
  if (it.sellerId === viewer) return it.status === 'active' || it.status === 'hold';
  const seller = db.users.find((u) => u.id === it.sellerId);
  return (it.status === 'active' || it.status === 'hold') && !it.hidden && !seller?.suspended && !seller?.deleted;
}
