/**
 * Server mode: keeps the app's copy of the data (state.db) filled from Supabase.
 * Screens keep reading the same data as in demo mode; this file loads it, keeps it live
 * (Supabase Realtime: messages, offers, holds, item status, alerts) and saves a copy on the phone
 * so posts already loaded can be seen offline. The server rules decide what each person receives.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { emit, scheduleSave, state, storage, textOf } from '../core';
import { makeSeed } from '../seed';
import type { AreaId, Chat, Condition, DB, HideReason, Item, Message, Notice, Purchase, Report, Review, Sale, SavedSearch, Ticket, TicketMsg, User } from '../types';
import { errorKind, sb } from './client';
import { problemCode } from '../errors';
import { publicUrl } from './photos';
import { noteSource, rememberTranslation } from '../../core/translate';
import { setWordList } from '../offensive';
import { mergeCached, mergeLoaded } from './merge';

// ---------------------------------------------------------------- status (loading, error, offline)
export type ErrKind = ReturnType<typeof errorKind>;
export type NetStatus = {
  phase: 'starting' | 'signedOut' | 'loading' | 'ready' | 'error';
  me: string | null;
  admin: boolean;
  offline: boolean;
  error?: ErrKind;
  recovery?: boolean; // opened from a "reset password" email
  confirmed?: boolean; // opened from a "confirm email" link
};
let status: NetStatus = { phase: 'starting', me: null, admin: false, offline: false };
const statusListeners = new Set<() => void>();
export function setNet(p: Partial<NetStatus>) {
  status = { ...status, ...p };
  statusListeners.forEach((l) => l());
}
export const net = () => status;
export function useNet(): NetStatus {
  return useSyncExternalStore((l) => { statusListeners.add(l); return () => { statusListeners.delete(l); }; }, () => status, () => status);
}
/** Server actions report problems here (the app shows a short message). */
export const netHooks: { onError?: (kind: ErrKind | 'taken' | 'not_available' | 'blocked' | 'suspended' | 'login') => void } = {};
/** A short code for the last unknown problem (shown as "Code: …" so a ticket can say what happened). */
export const lastProblem: { code: string } = { code: '' };
export function reportError(e: any) {
  const k = errorKind(e);
  if (k === 'other') lastProblem.code = problemCode(e);
  if (k === 'offline') setNet({ offline: true });
  netHooks.onError?.(k);
  return k;
}

// ---------------------------------------------------------------- helpers
const ms = (t?: string | null) => (t ? Date.parse(t) : 0);
const num = (x: any) => (x == null ? undefined : Number(x));
async function rows<T = any>(p: PromiseLike<{ data: any; error: any }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw error;
  return (data ?? []) as T[];
}
const chunks = <T,>(xs: T[], n = 100) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const uniq = <T,>(xs: (T | null | undefined)[]) => [...new Set(xs.filter((x): x is T => x != null))];

/** Server-only details used to build the app's items and messages. */
const side = {
  photos: new Map<string, { path: string; thumb: string | null }[]>(),
  holds: new Map<string, { buyerId: string; until: number }>(),
  offers: new Map<string, { amount: number; status: 'pending' | 'accepted' | 'declined' | 'countered'; postId: string | null; chatId: string; from: string | null; at: number }>(),
  saved: new Set<string>(),
  posts: new Map<string, any>(),
  moderation: new Map<string, { reason: HideReason; message: string; at: number; reviewRequestedAt?: number }>(),
  phones: new Map<string, { phone: string; verified: boolean }>(), // only my own (or all, for Admin): the server rules decide
  /** my_chat_states(): open / closed / paused and can_message, per chat (never says why). */
  chatStates: new Map<string, { state: 'open' | 'closed' | 'paused'; canSend: boolean }>(),
};
/** My purchases with the price the seller entered (only mine), and which windows should open. */
const toPurchase = (x: any): Purchase => ({
  saleId: x.sale_id, itemId: x.post_id ?? '', title: x.title ?? '', photo: x.photo ? publicUrl(x.photo) : undefined, price: Number(x.price ?? 0), sellerId: x.seller_id,
  sellerName: x.seller_name ?? '', at: ms(x.created_at), prompt: !!x.prompt, claimedPrice: x.claimed_price == null ? undefined : Number(x.claimed_price), claimAnswer: x.claim_answer ?? undefined, iRated: !!x.i_rated,
});
export async function loadPurchases(into?: DB) {
  const r = await sb().rpc('my_purchases');
  if (r.error) return; // a server without the new setup.sql: My purchases works as before
  const list = ((r.data ?? []) as any[]).map(toPurchase);
  if (into) into.purchases = list;
  else apply((d) => { d.purchases = list; });
}
/** The server's chat states (open, closed, paused). Missing on a server that has not run the new setup.sql yet: then nothing changes. */
async function fetchChatStates() {
  const r = await sb().rpc('my_chat_states');
  if (r.error) return false;
  side.chatStates = new Map(((r.data ?? []) as any[]).map((x) => [x.chat_id, { state: x.state, canSend: !!x.can_send }]));
  return true;
}
let statesTimer: ReturnType<typeof setTimeout> | null = null;
/** Ask the server again which chats are open, closed or paused (after a post is removed, hidden or shown again). */
export function refreshChatStates(now = false) {
  if (statesTimer) clearTimeout(statesTimer);
  statesTimer = setTimeout(async () => {
    statesTimer = null;
    if (!status.me || !(await fetchChatStates().catch(() => false))) return;
    apply((d) => {
      d.chats = d.chats.map((c) => { const st = side.chatStates.get(c.id); return st ? { ...c, state: st.state, canSend: st.canSend } : c; });
    });
  }, now ? 0 : 800);
}

/** An empty data copy: no sample posts, people or stores (demo data is never used or uploaded in server mode). */
export function emptyDb(keep?: Partial<DB>): DB {
  const s = makeSeed();
  return {
    ...s,
    users: [], items: [], chats: [], sales: [], stores: [], orders: [], refunds: [], reviews: [], reports: [], notices: [], ledger: [],
    dueSince: {}, reminded: {}, adminLog: [], announcements: [], savedSearches: [], storeInterest: [], storeWaitlist: [], locks: [],
    drafts: keep?.drafts ?? {}, recentSearches: keep?.recentSearches ?? {}, translations: keep?.translations ?? {}, catList: keep?.catList,
    settings: { ...s.settings, demoStoresOpen: false }, clockOffset: 0,
  };
}

// ---------------------------------------------------------------- row → app shapes
export function toUser(p: any, priv?: any, prev?: User): User {
  const me = status.me;
  return {
    id: p.id, name: p.first_name || '', phone: side.phones.get(p.id)?.phone ?? '', phoneVerified: side.phones.get(p.id)?.verified, email: priv?.email ?? (p.id === me ? prev?.email : undefined), termsVersion: priv?.terms_version ?? (p.id === me ? prev?.termsVersion : undefined),
    area: (p.area ?? 'rsi') as AreaId, lang: p.lang, blocked: p.id === me ? prev?.blocked ?? [] : [], createdAt: ms(p.created_at),
    admin: p.id === me ? status.admin : undefined,
    suspended: priv?.suspended_at ? { reason: priv.suspend_note ?? '', at: ms(priv.suspended_at) } : p.id === me ? prev?.suspended : undefined,
    warnings: Array.isArray(priv?.warnings) ? priv.warnings.map((w: any) => ({ at: ms(w.at), note: String(w.note ?? ''), by: String(w.by ?? '') })) : prev?.warnings,
    soldCount: p.sold_count ?? 0, ratingN: p.rating_count ?? 0, ratingAvg: p.rating_count ? Math.round((p.rating_sum / p.rating_count) * 10) / 10 : 0,
    // The profile photo (a new file name for every new photo, so a phone never shows an old one).
    avatar: p.avatar_path !== undefined ? (p.avatar_path ? publicUrl(p.avatar_path) : undefined) : prev?.avatar,
  };
}
function acceptedOffer(postId: string): Item['offer'] {
  let best: { buyerId: string; price: number; at: number } | undefined;
  side.offers.forEach((o) => {
    if (o.postId !== postId || o.status !== 'accepted') return;
    const chat = state.db.chats.find((c) => c.id === o.chatId);
    if (chat && (!best || o.at > best.at)) best = { buyerId: chat.buyerId, price: o.amount, at: o.at };
  });
  return best ? { buyerId: best.buyerId, price: best.price } : undefined;
}
export function toItem(p: any, d: DB = state.db): Item {
  // Which post a text belongs to (the translate function gets only the id, never free text).
  noteSource(p.title, { kind: 'post', id: p.id });
  noteSource(p.description, { kind: 'post', id: p.id });
  noteSource(p.issue, { kind: 'post', id: p.id });
  const photos = side.photos.get(p.id) ?? [];
  const until = ms(p.hold_until);
  const holding = p.status === 'hold' && until > Date.now();
  const h = side.holds.get(p.id);
  const sale = d.sales.find((s) => s.itemId === p.id);
  return {
    id: p.id, sellerId: p.seller_id, title: textOf(p.title ?? ''), description: textOf(p.description || ' '), price: Number(p.price),
    condition: p.condition as Condition, category: p.category, area: p.area as AreaId, leavingSoon: !!p.leaving_soon, leaveBy: ms(p.leave_by) || undefined,
    photos: photos.map((x) => publicUrl(x.path)), thumbs: photos.map((x) => publicUrl(x.thumb ?? x.path)),
    status: p.status === 'hold' && !holding ? 'active' : p.status, hold: holding ? { buyerId: h && h.until > Date.now() ? h.buyerId : '', until, startedAt: ms(p.hold_started) } : undefined,
    createdAt: ms(p.created_at), savedBy: side.saved.has(p.id) && status.me ? [status.me] : [], saleId: sale?.id, issue: p.issue ?? undefined,
    prevPrice: num(p.prev_price), askedAt: ms(p.asked_at) || undefined, confirmedAt: ms(p.confirmed_at) || undefined, hidden: !!p.hidden, hiddenBy: p.hidden_by ?? undefined,
    removedAt: ms(p.removed_at) || undefined, offer: acceptedOffer(p.id),
    moderation: p.hidden && p.hidden_by === 'admin' ? side.moderation.get(p.id) : undefined,
  };
}
function toMessage(m: any): Message {
  noteSource(m.body, { kind: 'message', id: m.id });
  const o = m.offer_id ? side.offers.get(m.offer_id) : undefined;
  const photos: string[] = (m.photos ?? []).map((x: string) => 'chat:' + x);
  return {
    id: m.id, from: m.sender_id ?? 'deleted', text: m.body ?? '', at: ms(m.created_at), photo: photos[0], photos: photos.length > 1 ? photos : undefined,
    offer: o ? { amount: o.amount, status: o.status } : undefined, offerId: m.offer_id ?? undefined, flagged: !!m.flagged,
  };
}
function toChat(c: any, messages: Message[]): Chat {
  const readBy: Record<string, number> = {};
  if (c.buyer_id) readBy[c.buyer_id] = ms(c.buyer_read_at);
  if (c.seller_id) readBy[c.seller_id] = ms(c.seller_read_at);
  const hiddenFor = [c.buyer_hidden_at ? c.buyer_id : null, c.seller_hidden_at ? c.seller_id : null].filter(Boolean) as string[];
  const st = side.chatStates.get(c.id);
  return { id: c.id, itemId: c.post_id ?? '', buyerId: c.buyer_id ?? 'deleted', sellerId: c.seller_id ?? 'deleted', messages, readBy, hiddenFor: hiddenFor.length ? hiddenFor : undefined, state: st?.state, canSend: st?.canSend, kind: c.kind === 'direct' ? 'direct' : undefined };
}
function toSale(s: any, price?: any): Sale {
  return {
    id: s.id, itemId: s.post_id ?? '', sellerId: s.seller_id, buyerId: s.buyer_id ?? null, price: price ? Number(price.price) : 0, feeRate: 0, fee: 0, at: ms(s.created_at),
    history: Array.isArray(price?.history) ? price.history.map((h: any) => ({ at: ms(h.at), by: 'seller' as const, from: Number(h.from), to: Number(h.to), feeFrom: 0, feeTo: 0 })) : [],
    buyerStatus: 'none', buyerPrompt: !!s.buyer_prompt, buyerSeenAt: ms(s.buyer_seen_at) || undefined, deniedBuyerId: s.denied_buyer_id ?? undefined,
  };
}
const toReview = (r: any): Review => ({ id: r.id, target: 'user', targetId: r.to_id, byUserId: r.from_id ?? 'deleted', ref: r.sale_id, stars: r.stars, text: textOf(r.body || ' '), at: ms(r.created_at) });
const toNotice = (n: any): Notice => ({ id: n.id, userId: n.user_id, text: { en: n.text_en, ar: n.text_ar }, at: ms(n.created_at), link: n.link ?? undefined, readAt: ms(n.read_at) || undefined, kind: n.kind ?? undefined });
const toReport = (r: any): Report => ({ id: r.id, kind: r.kind, targetId: r.target_id, by: r.reporter_id ?? 'deleted', reason: r.reason, note: r.note ?? undefined, at: ms(r.created_at), status: r.status, chatId: r.chat_id ?? undefined });
const toModeration = (m: any) => ({ reason: m.reason as HideReason, message: m.message ?? '', at: ms(m.hidden_at), reviewRequestedAt: ms(m.review_requested_at) || undefined });
const ticketPhoto = (p: string) => 'ticket:' + p;
export const toTicketMsg = (m: any): TicketMsg => ({ id: m.id, from: m.author_id ?? 'deleted', fromAdmin: !!m.from_admin, body: m.body ?? '', photos: (m.photos ?? []).map(ticketPhoto), at: ms(m.created_at) });
export const toTicket = (t: any, msgs: TicketMsg[]): Ticket => ({
  id: t.id, number: Number(t.number), userId: t.user_id, subject: t.subject, status: t.status, userName: t.user_name ?? '', userEmail: t.user_email ?? '', userPhone: t.user_phone ?? undefined,
  appVersion: t.app_version ?? '', device: t.device_model ?? '', os: t.os_version ?? '', lang: t.lang === 'en' ? 'en' : 'ar', createdAt: ms(t.created_at), updatedAt: ms(t.updated_at), messages: msgs,
});
/** Tickets: mine, or all for Admin (with Admin's private notes, which only Admin can read). */
export async function loadTickets(d?: DB) {
  const c = sb();
  const list = await rows(c.from('tickets').select('*').order('updated_at', { ascending: false }).limit(300));
  const msgs: any[] = [];
  for (const part of chunks(list.map((t) => t.id), 50)) msgs.push(...(await rows(c.from('ticket_messages').select('*').in('ticket_id', part).order('created_at'))));
  const notes = status.admin ? await rows(c.from('ticket_notes').select('*').order('created_at')) : [];
  const by = new Map<string, TicketMsg[]>();
  msgs.forEach((m) => { if (!by.has(m.ticket_id)) by.set(m.ticket_id, []); by.get(m.ticket_id)!.push(toTicketMsg(m)); });
  const apply1 = (x: DB) => {
    const waiting = (x.tickets ?? []).flatMap((t) => t.messages.filter((m) => m.state).map((m) => ({ t: t.id, m })));
    x.tickets = list.map((t) => {
      const got = by.get(t.id) ?? [];
      return toTicket(t, [...got, ...waiting.filter((w) => w.t === t.id && !got.some((g) => g.id === w.m.id)).map((w) => w.m)]);
    });
    x.ticketNotes = notes.map((n) => ({ id: n.id, ticketId: n.ticket_id, adminId: n.admin_id ?? '', body: n.body, at: ms(n.created_at) }));
  };
  if (d) apply1(d);
  else apply((x) => apply1(x));
}

const toSearch = (s: any): SavedSearch => ({ id: s.id, userId: s.user_id, q: s.q ?? '', cat: s.cat ?? undefined, min: num(s.min_price), max: num(s.max_price), cond: s.cond ?? undefined, area: s.area ?? undefined, at: ms(s.created_at) });

/** Put items into the copy (keeps the order of the list; new ones go first). */
export function putItems(d: DB, list: Item[]) {
  for (const it of list) {
    const i = d.items.findIndex((x) => x.id === it.id);
    if (i >= 0) d.items[i] = it;
    else d.items.unshift(it);
  }
}
function putUsers(d: DB, list: User[]) {
  for (const u of list) {
    const i = d.users.findIndex((x) => x.id === u.id);
    if (i >= 0) d.users[i] = { ...u, blocked: d.users[i].blocked.length ? d.users[i].blocked : u.blocked };
    else d.users.push(u);
  }
}
/** Change the copy and tell the screens (no deep copy: server updates replace whole rows). */
export function apply(fn: (d: DB) => void) {
  const d: DB = { ...state.db, items: [...state.db.items], users: [...state.db.users], chats: [...state.db.chats], notices: [...state.db.notices], sales: [...state.db.sales], reviews: [...state.db.reviews], reports: [...state.db.reports] };
  fn(d);
  state.db = d;
  scheduleSave();
  emit();
}

// ---------------------------------------------------------------- loading
export async function fetchPhotos(ids: string[]) {
  for (const part of chunks(ids)) {
    const list = await rows(sb().from('post_photos').select('post_id, path, thumb_path, sort').in('post_id', part).order('sort'));
    part.forEach((id) => side.photos.set(id, []));
    list.forEach((r) => side.photos.get(r.post_id)!.push({ path: r.path, thumb: r.thumb_path }));
  }
}
export async function fetchProfiles(ids: string[]): Promise<User[]> {
  const out: User[] = [];
  for (const part of chunks(ids.filter((x) => x && x !== 'deleted'))) {
    const list = await rows(sb().from('profiles').select('*').in('id', part));
    out.push(...list.map((p) => toUser(p, undefined, state.db.users.find((u) => u.id === p.id))));
  }
  return out;
}
/** Load posts by id (with photos and sellers) into the copy. */
export async function fetchPosts(ids: string[], into?: DB): Promise<Item[]> {
  const want = uniq(ids);
  if (!want.length) return [];
  const found: any[] = [];
  for (const part of chunks(want)) found.push(...(await rows(sb().from('posts').select('*').in('id', part))));
  return withPostRows(found, into);
}
/** Saved translations of posts (made once on the server, for everyone who may read the post). */
async function fetchPostTranslations(rowsIn: any[]) {
  const ids = rowsIn.map((p) => p.id);
  for (const part of chunks(ids)) {
    const list = await rows(sb().from('post_translations').select('*').in('post_id', part)).catch(() => [] as any[]);
    list.forEach((t) => {
      const p = rowsIn.find((x) => x.id === t.post_id);
      if (!p) return;
      rememberTranslation(p.title, t.title, t.lang);
      rememberTranslation(p.description, t.description, t.lang);
      rememberTranslation(p.issue, t.issue, t.lang);
    });
  }
}
/** Saved translations of chat messages (only for the two people in the chat; the database rules decide). */
async function fetchMessageTranslations(msgs: any[]) {
  const withText = msgs.filter((m) => m.body);
  for (const part of chunks(withText.map((m) => m.id))) {
    const list = await rows(sb().from('message_translations').select('*').in('message_id', part)).catch(() => [] as any[]);
    list.forEach((t) => { const m = withText.find((x) => x.id === t.message_id); if (m) rememberTranslation(m.body, t.body, t.lang); });
  }
}
export async function withPostRows(found: any[], into?: DB): Promise<Item[]> {
  found.forEach((p) => side.posts.set(p.id, p));
  if (status.me) await fetchPostTranslations(found);
  await fetchPhotos(found.map((p) => p.id).filter((id) => !side.photos.has(id)));
  const d = into ?? state.db;
  const sellers = uniq(found.map((p) => p.seller_id)).filter((id) => !d.users.some((u) => u.id === id));
  const users = sellers.length ? await fetchProfiles(sellers) : [];
  const items = found.map((p) => toItem(p, d));
  if (into) {
    putUsers(into, users);
    putItems(into, items);
  } else {
    apply((x) => {
      putUsers(x, users);
      putItems(x, items);
    });
  }
  return items;
}

let loading: Promise<void> | null = null;
let loadingFor: string | null = null;
/**
 * Load everything this person may see (and, for Admin, the Admin lists). The result is MERGED into the current data
 * (merge.ts): posts the Home list loaded meanwhile, new messages and alerts, and messages waiting to be sent are kept.
 * If the account changed while loading, the result is thrown away (never mixed between accounts).
 */
export function loadAll(): Promise<void> {
  if (loading && loadingFor === status.me) return loading;
  loadingFor = status.me;
  const mine = (loading = (async () => {
    const me = status.me;
    if (!me) return;
    if (status.phase !== 'ready') setNet({ phase: 'loading' });
    // What was on the phone when loading started (to tell "new meanwhile" from "removed on the server").
    const chatsAtStart = new Set(state.db.chats.map((ch) => ch.id));
    const savedAtStart = new Set(side.saved);
    try {
      const c = sb();
      const [isAdmin, cats, settings, myProf, myPriv, blocks, chatsRows, myPosts, saved, salesRows, priceRows, ratings, notes, searches, interest, holds, moderation, phones] = await Promise.all([
        c.rpc('is_admin').then((r) => !!r.data),
        rows(c.from('categories').select('*').order('sort')),
        rows(c.from('settings').select('key, value')),
        rows(c.from('profiles').select('*').eq('id', me)),
        rows(c.from('private_profiles').select('*').eq('user_id', me)),
        Promise.resolve(c.rpc('my_blocked_users')).then((r) => { if (r.error) throw r.error; return (r.data ?? []) as any[]; }),
        rows(c.from('chats').select('*').or(`buyer_id.eq.${me},seller_id.eq.${me}`).order('last_at', { ascending: false }).limit(300)),
        rows(c.from('posts').select('*').eq('seller_id', me).order('created_at', { ascending: false }).limit(500)),
        rows(c.from('saved_items').select('post_id').eq('user_id', me)),
        rows(c.from('sales').select('*').order('created_at', { ascending: false }).limit(1000)),
        rows(c.from('sale_prices').select('*').limit(1000)),
        rows(c.from('ratings').select('*').or(`from_id.eq.${me},to_id.eq.${me}`).limit(500)),
        rows(c.from('notifications').select('*').eq('user_id', me).order('created_at', { ascending: false }).limit(100)),
        rows(c.from('saved_searches').select('*').eq('user_id', me)),
        rows(c.from('store_interest').select('*').order('created_at', { ascending: false }).limit(500)),
        rows(c.from('holds').select('*').is('ended_at', null)),
        rows(c.from('post_moderation').select('*').limit(1000)),
        rows(c.from('private_phones').select('user_id, phone, verified').limit(2000)),
      ]);
      setNet({ admin: isAdmin });
      side.moderation = new Map(moderation.map((m) => [m.post_id, toModeration(m)]));
      side.phones = new Map(phones.map((p) => [p.user_id, { phone: p.phone, verified: !!p.verified }]));
      await fetchChatStates().catch(() => false);
      const prefs = await rows(c.from('notification_prefs').select('*').eq('user_id', me)).catch(() => [] as any[]);
      const chatIds = chatsRows.map((x) => x.id);
      const msgs: any[] = [];
      const offers: any[] = [];
      for (const part of chunks(chatIds, 50)) {
        msgs.push(...(await rows(c.from('messages').select('*').in('chat_id', part).order('created_at').limit(3000))));
        offers.push(...(await rows(c.from('offers').select('*').in('chat_id', part))));
      }
      await fetchMessageTranslations(msgs);
      // Saved items: the server's list, plus what the person saved or unsaved while it was loading.
      {
        const server = new Set(saved.map((x) => x.post_id));
        side.saved.forEach((id) => { if (!savedAtStart.has(id)) server.add(id); });
        savedAtStart.forEach((id) => { if (!side.saved.has(id)) server.delete(id); });
        side.saved = server;
      }
      side.holds = new Map(holds.map((h) => [h.post_id, { buyerId: h.buyer_id, until: ms(h.until) }]));
      side.offers = new Map(offers.map((o) => [o.id, { amount: Number(o.amount), status: o.status, postId: o.post_id, chatId: o.chat_id, from: o.from_id, at: ms(o.answered_at ?? o.created_at) }]));

      const prev = state.db;
      const d = emptyDb(prev);
      // Keep posts already seen on Home (they are refreshed by the Home list).
      d.items = prev.items.filter((x) => side.posts.has(x.id));
      d.catList = cats.map((x) => ({ id: x.id, name: { en: x.name_en, ar: x.name_ar }, emoji: x.emoji, hidden: x.hidden }));
      const set = Object.fromEntries(settings.map((s) => [s.key, s.value]));
      d.settings.holdMinutes = Number(set.hold_minutes ?? 120);
      const prices = new Map(priceRows.map((p) => [p.sale_id, p]));
      d.sales = salesRows.map((s) => toSale(s, prices.get(s.id)));
      // The buyer's price ("Wrong price?"): only that seller, that buyer and Admin can read it.
      const claims = await rows(c.from('sale_claims').select('*')).catch(() => [] as any[]);
      d.sales = d.sales.map((x) => { const cl = claims.find((y) => y.sale_id === x.id); return cl ? { ...x, claim: { price: Number(cl.claimed_price), answer: cl.answer ?? undefined } } : x; });
      d.reviews = ratings.map(toReview);
      d.notices = notes.map(toNotice).reverse();
      d.savedSearches = searches.map(toSearch);
      if (prefs[0]) d.notifPrefs = { [me]: { messages: prefs[0].messages !== false, offers: prefs[0].offers !== false, savedSearches: prefs[0].saved_searches !== false, tickets: prefs[0].tickets !== false } };
      else if (prev.notifPrefs?.[me]) d.notifPrefs = { [me]: prev.notifPrefs[me] };
      d.storeWaitlist = interest.filter((x) => x.kind === 'waitlist').map((x) => x.user_id);
      d.storeInterest = interest.filter((x) => x.kind === 'owner').map((x) => ({ id: x.id, userId: x.user_id, name: x.store_name ?? '', type: x.store_type ?? '', area: x.area ?? '', at: ms(x.created_at) }));
      const byChat = new Map<string, Message[]>();
      msgs.forEach((m) => { if (!byChat.has(m.chat_id)) byChat.set(m.chat_id, []); byChat.get(m.chat_id)!.push(toMessage(m)); });
      // Messages still waiting to be sent stay in their chat.
      const waiting = new Map<string, Message[]>();
      prev.chats.forEach((ch) => { const w = ch.messages.filter((m) => m.state); if (w.length) waiting.set(ch.id, w); });
      d.chats = chatsRows.map((ch) => toChat(ch, [...(byChat.get(ch.id) ?? []), ...(waiting.get(ch.id) ?? []).filter((w) => !(byChat.get(ch.id) ?? []).some((m) => m.id === w.id))]));

      // Me
      const meUser = myProf[0] ? toUser(myProf[0], myPriv[0], prev.users.find((u) => u.id === me)) : undefined;
      if (meUser) {
        meUser.blocked = blocks.map((b) => b.id);
        meUser.admin = isAdmin;
        d.users.push(meUser);
      }
      // People I blocked: only their first name, for Me > Blocked users (their posts and profile stay hidden).
      blocks.forEach((b) => { if (!d.users.some((u) => u.id === b.id)) d.users.push({ id: b.id, name: b.first_name ?? '', phone: '', area: 'rsi', blocked: [], createdAt: 0 }); });
      await loadTickets(d);
      await loadPurchases(d).catch(() => {});
      rows(c.from('blocked_words').select('word')).then((w) => setWordList(w.map((x) => x.word))).catch(() => {});

      // Posts: mine, saved, in my chats, bought.
      const postIds = uniq([...saved.map((x) => x.post_id), ...chatsRows.map((x) => x.post_id), ...salesRows.map((x) => x.post_id)]).filter((id) => !myPosts.some((p) => p.id === id));
      await withPostRows(myPosts, d);
      const other: any[] = [];
      for (const part of chunks(postIds)) other.push(...(await rows(c.from('posts').select('*').in('id', part))));
      await withPostRows(other, d);
      // Saved posts I can no longer read (removed, hidden by Admin, or gone): "This item is no longer available".
      d.savedGone = saved.map((x) => x.post_id).filter((id) => !other.some((p) => p.id === id) && !myPosts.some((p) => p.id === id));
      // People: chat partners, buyers, raters.
      const people = uniq([
        ...chatsRows.flatMap((x) => [x.buyer_id, x.seller_id]), ...salesRows.flatMap((x) => [x.buyer_id, x.seller_id]), ...ratings.flatMap((x) => [x.from_id, x.to_id]),
        ...Array.from(side.posts.values()).map((p) => p.seller_id),
      ]).filter((id) => !d.users.some((u) => u.id === id));
      putUsers(d, await fetchProfiles(people));

      if (isAdmin) await loadAdmin(d);
      // The account changed while loading: throw this away (never mix data between accounts).
      if (status.me !== me) return;
      // Merge into the CURRENT data (not over it from the older copy).
      const merged = mergeLoaded(state.db, d, {
        chatsAtStart, gone: d.savedGone ?? [], hasRow: (id) => side.posts.has(id),
        blocked: d.users.find((u) => u.id === me)?.blocked ?? [],
      });
      // Posts again from their newest server row, now that sales and chats are known (sold links, accepted offers).
      merged.items = merged.items.map((it) => (side.posts.has(it.id) ? toItem(side.posts.get(it.id), merged) : it));
      state.db = merged;
      scheduleSave();
      emit();
      setNet({ phase: 'ready', error: undefined, offline: false });
      sb().rpc('run_post_checks').then(() => {}, () => {});
    } catch (e) {
      const k = errorKind(e);
      setNet({ phase: state.db.items.length || state.db.chats.length ? 'ready' : 'error', error: k, offline: k === 'offline' });
    }
  })().finally(() => {
    if (loading === mine) { loading = null; loadingFor = null; }
  }));
  return mine;
}

/** Admin lists: all people (with private details), all reports, recent posts and Admin actions. */
async function loadAdmin(d: DB) {
  const c = sb();
  const [profiles, privs, reports, actions, posts, notes, counts, reviews] = await Promise.all([
    rows(c.from('profiles').select('*').order('created_at', { ascending: false }).limit(1000)),
    rows(c.from('private_profiles').select('*').limit(1000)),
    rows(c.from('reports').select('*').order('created_at', { ascending: false }).limit(300)),
    rows(c.from('admin_actions').select('*').order('created_at', { ascending: false }).limit(100)),
    rows(c.from('posts').select('*').order('created_at', { ascending: false }).limit(500)),
    rows(c.from('post_admin_notes').select('*').order('created_at', { ascending: false }).limit(500)),
    Promise.resolve(c.rpc('admin_block_counts')).then((r) => (r.data ?? []) as any[]),
    rows(c.from('report_reviews').select('*').limit(1000)),
  ]);
  const reviewOf = new Map(reviews.map((x) => [x.report_id, x]));
  d.postNotes = notes.map((n) => ({ id: n.id, postId: n.post_id, adminId: n.admin_id ?? '', note: n.note, at: ms(n.created_at) }));
  d.blockCounts = Object.fromEntries(counts.map((x) => [x.user_id, Number(x.blocked_by)]));
  const priv = new Map(privs.map((p) => [p.user_id, p]));
  putUsers(d, profiles.map((p) => toUser(p, priv.get(p.id), d.users.find((u) => u.id === p.id))));
  d.reports = reports.map((r) => ({ ...toReport(r), closedNote: reviewOf.get(r.id)?.note ?? undefined, closedAt: ms(reviewOf.get(r.id)?.reviewed_at) || undefined }));
  d.adminLog = actions.map((a) => ({ id: a.id, at: ms(a.created_at), adminId: a.admin_id ?? '', action: a.action, detail: a.detail ?? '' }));
  await withPostRows(posts, d);
}

/** Admin dashboard numbers from the server. */
export async function adminStats(days: number | null) {
  const { data, error } = await sb().rpc('admin_stats', { p_days: days });
  if (error) throw error;
  return data as { new_users: number; users: number; active_posts: number; new_posts: number; sold: number; sold_total: number; chats: number; open_reports: number; store_interest: number; top_categories: { category: string; n: number }[] };
}

/** Admin reads a reported chat with who wrote what and which messages are offensive (only reported chats; recorded each time). */
export async function adminReadChatV2(chatId: string): Promise<Chat | null> {
  const { data, error } = await sb().rpc('admin_read_chat_v2', { p_chat: chatId });
  if (error) throw error;
  const list = (data ?? []) as any[];
  if (!list.length) return null;
  const r0 = list[0];
  const people = await fetchProfiles([r0.buyer_id, r0.seller_id].filter((x) => x && !state.db.users.some((u) => u.id === x)));
  if (people.length) apply((d) => putUsers(d, people));
  const messages: Message[] = list.filter((r) => r.id).map((r) => {
    const photos: string[] = (r.photos ?? []).map((x: string) => 'chat:' + x);
    return { id: r.id, from: r.sender_id ?? 'deleted', text: r.body ?? '', at: ms(r.created_at), photo: photos[0], photos: photos.length > 1 ? photos : undefined, offer: r.offer_amount != null ? { amount: Number(r.offer_amount), status: r.offer_status } : undefined, flagged: !!r.flagged } as Message;
  });
  return { id: chatId, itemId: r0.post_id ?? '', buyerId: r0.buyer_id ?? 'deleted', sellerId: r0.seller_id ?? 'deleted', messages, readBy: {}, kind: 'post' } as unknown as Chat;
}
/** Admin opens a reported chat (the server checks it was reported and records each time). Not kept on the phone. */
export async function adminReadChat(chatId: string): Promise<Chat | null> {
  const { data, error } = await sb().rpc('admin_read_chat', { p_chat: chatId });
  if (error) throw error;
  const list = (data ?? []) as any[];
  if (!list.length) return null;
  const r0 = list[0];
  if (r0.post_id && !state.db.items.some((x) => x.id === r0.post_id)) await fetchPosts([r0.post_id]).catch(() => {});
  const people = await fetchProfiles([r0.buyer_id, r0.seller_id].filter((x) => x && !state.db.users.some((u) => u.id === x)));
  if (people.length) apply((d) => putUsers(d, people));
  const messages: Message[] = list.filter((r) => r.id).map((r) => {
    const photos: string[] = (r.photos ?? []).map((x: string) => 'chat:' + x);
    return { id: r.id, from: r.sender_id ?? 'deleted', text: r.body ?? '', at: ms(r.created_at), photo: photos[0], photos: photos.length > 1 ? photos : undefined, offer: r.offer_amount != null ? { amount: Number(r.offer_amount), status: r.offer_status } : undefined };
  });
  return { id: chatId, itemId: r0.post_id ?? '', buyerId: r0.buyer_id ?? 'deleted', sellerId: r0.seller_id ?? 'deleted', messages, readBy: {} };
}

/** Make sure a post (and its seller) is in the copy, e.g. when opened from an alert or a link (visitors too). */
export async function ensurePost(id: string) {
  if (!id || state.db.items.some((x) => x.id === id)) return;
  try {
    if (!status.me) { await visitorPosts({ p_ids: [id] }); return; }
    await fetchPosts([id]);
  } catch (e) { reportError(e); }
}

// ---------------------------------------------------------------- visitors (not logged in): safe fields of visible posts only
/** Rows from public_post_rows(): photos, the seller's first name and rating, saved translations. */
export function withVisitorRows(list: any[]): Item[] {
  const items: Item[] = [];
  apply((d) => {
    for (const r of list) {
      side.photos.set(r.id, ((r.photos ?? []) as any[]).map((x) => ({ path: x.path, thumb: x.thumb ?? null })));
      side.posts.set(r.id, { ...r, hidden: false, hidden_by: null, hold_started: null });
      Object.entries((r.translations ?? {}) as Record<string, any>).forEach(([lang, t]) => {
        rememberTranslation(r.title, t.title, lang as any);
        rememberTranslation(r.description, t.description, lang as any);
        rememberTranslation(r.issue, t.issue, lang as any);
      });
      const u = toUser({ id: r.seller_id, first_name: r.seller_name, created_at: r.seller_since, rating_sum: r.seller_rating_sum, rating_count: r.seller_rating_count, sold_count: r.seller_sold_count, area: r.area, lang: 'ar' }, undefined, d.users.find((x) => x.id === r.seller_id));
      putUsers(d, [u]);
      const it = toItem(side.posts.get(r.id), d);
      putItems(d, [it]);
      items.push(it);
    }
  });
  return items;
}
export async function visitorPosts(args: Record<string, any>): Promise<any[]> {
  const { data, error } = await sb().rpc('public_post_rows', args);
  if (error) throw error;
  const list = (data ?? []) as any[];
  withVisitorRows(list);
  loadAvatars(list.map((r) => r.seller_id));
  return list;
}
/** Profile photos of these people (visitors; people who blocked each other and suspended people get none). */
export async function loadAvatars(ids: string[]) {
  const want = [...new Set(ids.filter(Boolean))].slice(0, 200);
  if (!want.length) return;
  try {
    const { data } = await sb().rpc('public_avatars', { p_ids: want });
    const got = new Map(((data ?? []) as any[]).map((x) => [x.id, x.avatar_path]));
    apply((d) => { d.users = d.users.map((u) => (want.includes(u.id) ? { ...u, avatar: got.get(u.id) ? publicUrl(got.get(u.id)) : undefined } : u)); });
  } catch {
    // the letter is shown instead
  }
}
/** Categories for visitors. */
export async function loadVisitor() {
  try {
    const { data } = await sb().rpc('public_catalog');
    const cats = ((data as any)?.categories ?? []) as any[];
    if (cats.length) apply((d) => { d.catList = cats.map((x) => ({ id: x.id, name: { en: x.name_en, ar: x.name_ar }, emoji: x.emoji, hidden: x.hidden })); });
  } catch { /* the built-in categories are used */ }
}
export async function ensureUser(id: string) {
  if (!id || id === 'deleted') return;
  try {
    const [users, ratings, posts] = await Promise.all([
      fetchProfiles([id]),
      rows(sb().from('ratings').select('*').eq('to_id', id).order('created_at', { ascending: false }).limit(50)),
      rows(sb().from('posts').select('*').eq('seller_id', id).in('status', ['active', 'hold']).eq('hidden', false).order('created_at', { ascending: false }).limit(40)),
    ]);
    await withPostRows(posts);
    apply((d) => {
      putUsers(d, users);
      ratings.map(toReview).forEach((r) => { if (!d.reviews.some((x) => x.id === r.id)) d.reviews.push(r); });
    });
  } catch (e) {
    reportError(e);
  }
}

// ---------------------------------------------------------------- live updates
let channel: RealtimeChannel | null = null;
function upsertChatMessage(m: any) {
  const msg = toMessage(m);
  const has = state.db.chats.some((c) => c.id === m.chat_id);
  if (!has) {
    refreshChat(m.chat_id);
    return;
  }
  apply((d) => {
    d.chats = d.chats.map((c) => {
      if (c.id !== m.chat_id) return c;
      const i = c.messages.findIndex((x) => x.id === msg.id);
      const messages = [...c.messages];
      if (i >= 0) messages[i] = msg;
      else messages.push(msg);
      messages.sort((a, b) => (a.state && !b.state ? 1 : !a.state && b.state ? -1 : a.at - b.at));
      return { ...c, messages };
    });
  });
}
export async function refreshChat(id: string) {
  try {
    const [ch] = await rows(sb().from('chats').select('*').eq('id', id));
    if (!ch) return;
    const msgs = await rows(sb().from('messages').select('*').eq('chat_id', id).order('created_at'));
    const offers = await rows(sb().from('offers').select('*').eq('chat_id', id));
    offers.forEach((o) => side.offers.set(o.id, { amount: Number(o.amount), status: o.status, postId: o.post_id, chatId: o.chat_id, from: o.from_id, at: ms(o.answered_at ?? o.created_at) }));
    const people = await fetchProfiles([ch.buyer_id, ch.seller_id].filter((x) => x && !state.db.users.some((u) => u.id === x)));
    if (ch.post_id && !state.db.items.some((x) => x.id === ch.post_id)) await fetchPosts([ch.post_id]);
    await fetchChatStates().catch(() => false);
    apply((d) => {
      putUsers(d, people);
      const waiting = d.chats.find((c) => c.id === id)?.messages.filter((m) => m.state && !msgs.some((x) => x.id === m.id)) ?? [];
      const chat = toChat(ch, [...msgs.map(toMessage), ...waiting]);
      const i = d.chats.findIndex((c) => c.id === id);
      if (i >= 0) d.chats[i] = chat;
      else d.chats.unshift(chat);
    });
  } catch (e) {
    reportError(e);
  }
}
async function onPostChange(p: any, deleted = false) {
  if (deleted) {
    side.posts.delete(p.id);
    apply((d) => { d.items = d.items.filter((x) => x.id !== p.id); });
    return;
  }
  side.posts.set(p.id, p);
  if (state.db.chats.some((c) => c.itemId === p.id)) refreshChatStates();
  if (!side.photos.has(p.id)) await fetchPhotos([p.id]).catch(() => {});
  if (!state.db.users.some((u) => u.id === p.seller_id)) {
    const us = await fetchProfiles([p.seller_id]).catch(() => [] as User[]);
    apply((d) => putUsers(d, us));
  }
  apply((d) => putItems(d, [toItem(p, d)]));
}
function remapItem(postId: string | null) {
  if (!postId) return;
  const p = side.posts.get(postId);
  if (p) apply((d) => putItems(d, [toItem(p, d)]));
}

/**
 * Found while testing on the real server: alerts were missed after the phone was idle. The live channel can be CLOSED by
 * the server (for example when the login token runs out while the app is in the background, where it is not refreshed);
 * the app only reconnected on CHANNEL_ERROR / TIMED_OUT, so after a CLOSED it stayed silent until the app was restarted.
 * Now: any close or error reconnects (after a short wait) and loads what was missed, and ensureLive() checks the channel
 * whenever the app comes back to the front, the login is refreshed, and every 30 seconds while the app is open.
 */
let stopping = false;
let retry: ReturnType<typeof setTimeout> | null = null;
function restartSoon(ms = 3000) {
  if (retry) return;
  retry = setTimeout(() => {
    retry = null;
    if (!status.me) return;
    stopLive();
    startLive();
    loadAll();
  }, ms);
}
/** Make sure the live channel is joined; if not, join again and load anything missed. */
export function ensureLive() {
  if (!status.me) return;
  const st = (channel as any)?.state as string | undefined;
  if (!channel || st === 'closed' || st === 'errored') restartSoon(0);
}
export function startLive() {
  const me = status.me;
  if (!me || channel) return;
  stopping = false;
  const ch = sb()
    .channel(`vm-${me}-${Date.now().toString(36)}`) // a new name each time, so a restart never reuses a closing channel
    .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, (e: any) => { onPostChange(e.eventType === 'DELETE' ? e.old : e.new, e.eventType === 'DELETE'); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'post_photos' }, (e: any) => {
      const id = (e.new ?? e.old)?.post_id;
      if (id) fetchPhotos([id]).then(() => remapItem(id), () => {});
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (e: any) => upsertChatMessage(e.new))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'offers' }, (e: any) => {
      const o = e.new;
      if (!o?.id) return;
      side.offers.set(o.id, { amount: Number(o.amount), status: o.status, postId: o.post_id, chatId: o.chat_id, from: o.from_id, at: ms(o.answered_at ?? o.created_at) });
      apply((d) => {
        d.chats = d.chats.map((c) => (c.id !== o.chat_id ? c : { ...c, messages: c.messages.map((m) => (m.offerId === o.id ? { ...m, offer: { amount: Number(o.amount), status: o.status } } : m)) }));
      });
      remapItem(o.post_id);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'chats' }, (e: any) => {
      const ch = e.new;
      if (!ch?.id) return;
      if (!state.db.chats.some((c) => c.id === ch.id)) { refreshChat(ch.id); return; }
      apply((d) => {
        d.chats = d.chats.map((c) => (c.id !== ch.id ? c : { ...toChat(ch, c.messages) }));
      });
      refreshChatStates();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'holds' }, (e: any) => {
      const h = e.new ?? e.old;
      if (!h?.post_id) return;
      if (e.new && !e.new.ended_at) side.holds.set(h.post_id, { buyerId: h.buyer_id, until: ms(h.until) });
      else side.holds.delete(h.post_id);
      remapItem(h.post_id);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, () => { loadTickets().catch(() => {}); })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ticket_messages' }, () => { loadTickets().catch(() => {}); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'post_moderation' }, (e: any) => {
      const m = e.new ?? e.old;
      if (!m?.post_id) return;
      if (e.new) side.moderation.set(m.post_id, toModeration(e.new));
      remapItem(m.post_id);
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` }, (e: any) => {
      const n = toNotice(e.new);
      apply((d) => { if (!d.notices.some((x) => x.id === n.id)) d.notices.push(n); });
      // "You bought …": load the purchase so its window can open within seconds.
      if (n.link?.screen === 'purchases' || n.link?.screen === 'saleClaim') { loadPurchases().catch(() => {}); if (n.link?.screen === 'saleClaim') loadAll(); }
    })
    ;
  channel = ch;
  ch.subscribe((st: string) => {
      if (channel !== ch || st === 'SUBSCRIBED') return; // an old channel closing after a restart is ignored
      if ((st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') && !stopping) restartSoon(st === 'CLOSED' ? 1000 : 4000);
    });
}
export function stopLive() {
  stopping = true;
  if (channel) sb().removeChannel(channel).catch(() => {});
  channel = null;
}

// ---------------------------------------------------------------- sign in / out
const cacheKey = (me: string) => `village-server-cache-${me}`;
/** Signed in: show the saved copy at once (works offline), then load fresh data and go live. */
export async function startFor(me: string) {
  if (status.me === me && status.phase !== 'signedOut') return;
  const was = status.me;
  stopLive();
  if (was && was !== me) {
    // Another account was signed in: nothing of it may stay, not even for a moment.
    side.photos.clear(); side.posts.clear();
    state.db = emptyDb(state.db);
    state.db.drafts = {};
    emit();
  }
  // Coming from a visitor: the posts already on Home stay (they are public; Home loads them again for this person).
  side.holds.clear(); side.offers.clear(); side.saved.clear(); side.moderation.clear(); side.phones.clear(); side.chatStates.clear();
  setNet({ me, phase: 'loading', error: undefined });
  storage.key = cacheKey(me);
  try {
    const raw = await AsyncStorage.getItem(cacheKey(me));
    if (status.me !== me) return; // signed out (or another account) meanwhile
    if (raw) {
      // The saved copy of THIS account, merged with what is already on the phone (Home posts loaded meanwhile stay).
      const saved = JSON.parse(raw) as DB;
      state.db = mergeCached(state.db, { ...emptyDb(saved), ...saved });
      emit();
      setNet({ phase: 'ready' });
    }
  } catch {
    // no saved copy: the data comes from loadAll
  }
  // Live updates first, so a message or alert that arrives while loading is not lost (it is merged in).
  startLive();
  await loadAll();
}
export function signedOut() {
  stopLive();
  if (retry) { clearTimeout(retry); retry = null; }
  side.chatStates.clear();
  storage.key = null;
  side.photos.clear(); side.holds.clear(); side.offers.clear(); side.saved.clear(); side.posts.clear();
  state.db = emptyDb(state.db);
  state.db.drafts = {};
  emit();
  setNet({ me: null, admin: false, phase: 'signedOut', error: undefined });
  loadVisitor();
}
export const sideData = side;
