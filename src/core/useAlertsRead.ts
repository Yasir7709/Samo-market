/**
 * Opening a chat, a post, a ticket or a sale marks its alerts as read (on the server too), so the red numbers are right
 * on every phone and those alerts never pop up again.
 */
import { useEffect } from 'react';
import { alertsFor } from '../data/alerts';
import { alertsApi } from '../data/privacy';
import { useDB } from '../data/repo';
import { useApp } from './ctx';
import { usePageActive } from './stack';

export function useAlertsRead(what: { chatId?: string; itemId?: string; ticketId?: string; saleId?: string }, on = true) {
  const app = useApp();
  const pageActive = usePageActive(); // never from a page that is closing
  const active = on && pageActive;
  const db = useDB();
  const me = app.session.userId;
  useEffect(() => {
    if (!me || !active) return;
    const ids = alertsFor(db.notices.filter((n) => n.userId === me), what);
    if (ids.length) alertsApi.markRead(ids);
  }, [me, active, db.notices.length, what.chatId, what.itemId, what.ticketId, what.saleId]);
}
