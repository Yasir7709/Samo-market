/**
 * Contact us: tickets (demo data on the phone; on the server see supabase/setup.sql).
 * Only that person and Admin can see a ticket and its photos. Admin's private notes stay with Admin.
 * At most 3 photos per message, 5 new tickets per person per day; suspended people can still open one.
 * The same ticket is never sent twice (its id is made once, on the phone).
 */
import { clockNow } from '../core/clock';
import { DAY, notify, notifyAdmins, state, uid, update } from './core';
import type { L10n, Lang, Pic, Ticket, TicketSubject } from './types';

export const HELP_EMAIL = 'villagemarket.help@gmail.com';
export const TICKET_SUBJECTS: { id: TicketSubject; name: L10n }[] = [
  { id: 'account', name: { en: 'Account problem', ar: 'مشكلة في الحساب' } },
  { id: 'post', name: { en: 'Problem with a post', ar: 'مشكلة في إعلان' } },
  { id: 'user', name: { en: 'Problem with a user', ar: 'مشكلة مع مستخدم' } },
  { id: 'app_error', name: { en: 'App error', ar: 'خطأ في التطبيق' } },
  { id: 'suggestion', name: { en: 'Suggestion', ar: 'اقتراح' } },
  { id: 'other', name: { en: 'Other', ar: 'أخرى' } },
];
export const MAX_TICKET_PHOTOS = 3;
export const MAX_TICKETS_PER_DAY = 5;
export type TicketInfo = { appVersion: string; device: string; os: string; lang: Lang };
export type TicketResult = { ok: true; number: number } | { ok: false; kind: 'too_many' | 'too_many_photos' | 'empty' | 'offline' | 'other' };

export const ticketsOf = (userId: string) => (state.db.tickets ?? []).filter((t) => t.userId === userId).sort((a, b) => b.updatedAt - a.updatedAt);

export const ticketRepo = {
  newId: () => uid('tk'),
  open(userId: string, id: string, subject: TicketSubject, body: string, photos: Pic[], info: TicketInfo): TicketResult {
    const d = state.db;
    const same = (d.tickets ?? []).find((t) => t.id === id && t.userId === userId);
    if (same) return { ok: true, number: same.number };
    if (!body.trim()) return { ok: false, kind: 'empty' };
    if (photos.length > MAX_TICKET_PHOTOS) return { ok: false, kind: 'too_many_photos' };
    if ((d.tickets ?? []).filter((t) => t.userId === userId && clockNow() - t.createdAt < DAY).length >= MAX_TICKETS_PER_DAY) return { ok: false, kind: 'too_many' };
    const u = d.users.find((x) => x.id === userId);
    const number = Math.max(1000, ...(d.tickets ?? []).map((t) => t.number)) + 1;
    update((x) => {
      const now = clockNow();
      const t: Ticket = {
        id, number, userId, subject, status: 'open', userName: u?.name ?? '', userEmail: u?.email ?? '', userPhone: u?.phone || undefined, appVersion: info.appVersion, device: info.device, os: info.os, lang: info.lang,
        createdAt: now, updatedAt: now, messages: [{ id: uid('tm'), from: userId, fromAdmin: false, body: body.trim(), photos, at: now }],
      };
      x.tickets = [t, ...(x.tickets ?? [])];
      if (x.ticketDrafts) delete x.ticketDrafts[userId];
      notifyAdmins(x, { en: `New ticket #${number}`, ar: `تذكرة جديدة #${number}` }, { screen: 'adminTicket', params: { ticketId: id } });
    });
    return { ok: true, number };
  },
  /** The person replies; a closed ticket opens again. */
  reply(ticketId: string, userId: string, msgId: string, body: string, photos: Pic[]): boolean {
    const t = (state.db.tickets ?? []).find((x) => x.id === ticketId);
    if (!t || t.userId !== userId || photos.length > MAX_TICKET_PHOTOS || (!body.trim() && !photos.length)) return false;
    if (t.messages.some((m) => m.id === msgId)) return true;
    update((d) => {
      const x = d.tickets!.find((y) => y.id === ticketId)!;
      x.messages.push({ id: msgId, from: userId, fromAdmin: false, body: body.trim(), photos, at: clockNow() });
      x.status = 'open';
      x.updatedAt = clockNow();
      notifyAdmins(d, { en: `New reply on ticket #${x.number}`, ar: `رد جديد على التذكرة #${x.number}` }, { screen: 'adminTicket', params: { ticketId } });
    });
    return true;
  },
  adminReply(adminId: string, ticketId: string, msgId: string, body: string, photos: Pic[]): boolean {
    const t = (state.db.tickets ?? []).find((x) => x.id === ticketId);
    if (!t || photos.length > MAX_TICKET_PHOTOS || (!body.trim() && !photos.length)) return false;
    update((d) => {
      const x = d.tickets!.find((y) => y.id === ticketId)!;
      x.messages.push({ id: msgId, from: adminId, fromAdmin: true, body: body.trim(), photos, at: clockNow() });
      x.status = 'answered';
      x.updatedAt = clockNow();
      notify(d, x.userId, { en: `We answered your ticket #${x.number}`, ar: `تم الرد على تذكرتك #${x.number}` }, { screen: 'ticket', params: { ticketId } });
    });
    return true;
  },
  adminNote(adminId: string, ticketId: string, body: string) {
    if (!body.trim()) return;
    update((d) => {
      d.ticketNotes = [...(d.ticketNotes ?? []), { id: uid('tn'), ticketId, adminId, body: body.trim(), at: clockNow() }];
    });
  },
  adminClose(adminId: string, ticketId: string) {
    update((d) => {
      const x = d.tickets?.find((y) => y.id === ticketId);
      if (!x) return;
      x.status = 'closed';
      x.updatedAt = clockNow();
      notify(d, x.userId, { en: `Ticket #${x.number} was closed. Reply to open it again.`, ar: `أُغلقت التذكرة #${x.number}. رد عليها لفتحها مرة أخرى.` }, { screen: 'ticket', params: { ticketId } });
    });
    void adminId;
  },
  /** What the person wrote stays here if sending fails. */
  saveDraft(userId: string, draft: NonNullable<typeof state.db.ticketDrafts>[string]) {
    update((d) => {
      d.ticketDrafts = { ...(d.ticketDrafts ?? {}), [userId]: draft };
    });
  },
};

/** What the screens call (async, so the server version can upload photos first). */
export const ticketApi = {
  open: async (userId: string, id: string, subject: TicketSubject, body: string, photos: Pic[], info: TicketInfo): Promise<TicketResult> => ticketRepo.open(userId, id, subject, body, photos, info),
  reply: async (ticketId: string, userId: string, msgId: string, body: string, photos: Pic[]): Promise<boolean> => ticketRepo.reply(ticketId, userId, msgId, body, photos),
  adminReply: async (adminId: string, ticketId: string, msgId: string, body: string, photos: Pic[]): Promise<boolean> => ticketRepo.adminReply(adminId, ticketId, msgId, body, photos),
  adminNote: async (adminId: string, ticketId: string, body: string): Promise<boolean> => { ticketRepo.adminNote(adminId, ticketId, body); return true; },
  adminClose: async (adminId: string, ticketId: string): Promise<boolean> => { ticketRepo.adminClose(adminId, ticketId); return true; },
  refresh: async (): Promise<void> => {},
};
