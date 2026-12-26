/**
 * Server mode: the same actions the screens already use (repo.* and marketRepo.*), sent to Supabase.
 * Each action changes the app's copy at once (so the screen answers immediately), then the server decides.
 * If the server says no, the copy is loaded again from the server and a short message is shown.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clockNow } from '../../core/clock';
import { state, update, uuid } from '../core';
import { expand, marketRepo } from '../market';
import { repo } from '../api';
import type { Item, Message } from '../types';
import type { ItemForm } from '../people';
import { sb, errorKind } from './client';
import { deleteMyFiles, isRemote, Progress, uploadChatPhotos, uploadPostPhotos, uploadTicketPhotos } from './photos';
import { ticketApi, TicketResult } from '../tickets';
import { phoneApi } from '../phoneActions';
import type { HideReason, TicketMsg } from '../types';
import { apply, ensurePost, fetchPosts, loadAll, loadPurchases, loadTickets, net, netHooks, refreshChat, refreshChatStates, reportError, signedOut, sideData } from './sync';
import { alertsApi, canDirect, chatApi, directChatWith, prefsOf } from '../privacy';
import { purchaseApi } from '../purchases';
import { setServerTranslator } from '../../core/translate';
import { problemCode, problemOf, uploadProblem } from '../errors';
import { loginCheck } from './session';
import { unregisterPush } from '../../core/push';

const me = () => net().me!;
type Res = { data: any; error: any };
/** Run a server call; on failure show a message and reload what changed. */
async function send(p: PromiseLike<Res>, after?: () => void | Promise<void>, expect?: string): Promise<boolean> {
  try {
    const { data, error } = await p;
    if (error) throw error;
    if (expect && data !== expect) {
      const k = (['taken', 'not_available', 'blocked', 'suspended'].includes(data) ? data : 'not_allowed') as any;
      (await import('./sync')).netHooks.onError?.(k);
      await after?.();
      return false;
    }
    return true;
  } catch (e) {
    reportError(e);
    await after?.();
    return false;
  }
}
const reloadPost = (id: string) => async () => {
  sideData.posts.delete(id);
  await fetchPosts([id]).catch(() => {});
};

// ---------------------------------------------------------------- posting (all photos, or nothing)
export async function publishPost(sellerId: string, f: ItemForm, onProgress?: Progress, fixedId?: string): Promise<{ ok: true; id: string } | { ok: false; kind: string; code?: string }> {
  // The same id on every try, so a second try can never make a second post.
  const id = fixedId ?? uuid();
  try {
    // The login is checked first: an ended login says "Please log in to post" (never a photo problem).
    const lc = await loginCheck();
    if (lc !== 'ok') return { ok: false, kind: lc };
    let photos: { path: string; thumb: string | null }[];
    try { photos = await uploadPostPhotos(sellerId, f.photos, onProgress); } catch (e) { return { ok: false, kind: await uploadKind(e), code: problemCode(e) }; }
    const { error } = await sb().rpc('publish_post', {
      p_id: id, p_title: f.title.trim(), p_description: f.description ?? '', p_price: f.price, p_condition: f.condition, p_issue: f.issue ?? null,
      p_category: f.category || 'other', p_area: f.area, p_leaving_soon: f.leavingSoon, p_photos: photos,
    });
    // Already saved on an earlier try whose answer was lost: that counts as posted.
    if (error && error.code !== '23505') throw error;
    await fetchPosts([id]);
    return { ok: true, id };
  } catch (e) {
    return { ok: false, kind: await afterFail(e), code: problemCode(e) };
  }
}
/** Why a photo upload failed (a refused upload with an ended login counts as "log in again"). */
async function uploadKind(e: any): Promise<string> {
  const k = uploadProblem(e);
  if (k === 'other' && (await loginCheck()) === 'login') return 'login';
  return k;
}
/** Any other failure: if the login ended meanwhile, say so (else the usual reason). */
async function afterFail(e: any): Promise<string> {
  const k = problemOf(e);
  if ((k === 'profile' || k === 'other') && (await loginCheck()) === 'login') return 'login';
  return k;
}
export async function savePostEdit(id: string, f: ItemForm, onProgress?: Progress): Promise<{ ok: boolean; kind?: string; code?: string }> {
  try {
    const lc = await loginCheck();
    if (lc !== 'ok') return { ok: false, kind: lc };
    const old = state.db.items.find((x) => x.id === id);
    const changedPhotos = !old || old.photos.join('|') !== f.photos.join('|') || f.photos.some((p) => !isRemote(p));
    let photos: { path: string; thumb: string | null }[] | null = null;
    if (changedPhotos) {
      try { photos = await uploadPostPhotos(me(), f.photos, onProgress); } catch (e) { return { ok: false, kind: await uploadKind(e), code: problemCode(e) }; }
    }
    const { error } = await sb().from('posts').update({
      title: f.title.trim(), description: f.description ?? '', price: f.price, condition: f.condition, issue: f.issue?.trim() || null,
      category: f.category || 'other', area: f.area, leaving_soon: f.leavingSoon,
    }).eq('id', id);
    if (error) throw error;
    if (photos) {
      // Keep the small copies of photos that were already on the server.
      const known = sideData.photos.get(id) ?? [];
      const list = photos.map((p) => ({ path: p.path, thumb: p.thumb ?? known.find((k) => k.path === p.path)?.thumb ?? null }));
      const r = await sb().rpc('set_post_photos', { p_post: id, p_photos: list });
      if (r.error) throw r.error;
      sideData.photos.delete(id);
    }
    sideData.posts.delete(id);
    await fetchPosts([id]);
    return { ok: true };
  } catch (e) {
    return { ok: false, kind: await afterFail(e), code: problemCode(e) };
  }
}

// ---------------------------------------------------------------- chat: messages wait with "Not sent" and Try again
const sending = new Set<string>();
/** New chats being made on the server: the first message waits for its chat. */
const opening = new Map<string, Promise<unknown>>();
/** A chat that already existed on the server gets that id: the open page follows it. */
const alias = new Map<string, string>();
const finalId = (id: string) => { let x = id; for (let i = 0; i < 5 && alias.has(x); i++) x = alias.get(x)!; return x; };
async function deliver(chatId: string, msgId: string) {
  if (sending.has(msgId)) return;
  const c = state.db.chats.find((x) => x.id === chatId);
  const m = c?.messages.find((x) => x.id === msgId);
  if (!c || !m || !m.state) return;
  sending.add(msgId);
  setMsgState(chatId, msgId, 'sending');
  try {
    await opening.get(chatId)?.catch(() => {});
    if (!state.db.chats.some((x) => x.id === chatId)) throw new Error('not_allowed');
    const pics = m.photos ?? (m.photo ? [m.photo] : []);
    // A photo: the login is checked first, so an ended login says "Please log in again" (not a photo problem).
    if (pics.length && (await loginCheck()) === 'login') throw new Error('login_ended');
    const paths = pics.length ? await uploadChatPhotos(me(), chatId, msgId, pics) : [];
    const { error } = await sb().from('messages').insert({ id: msgId, chat_id: chatId, body: m.text, photos: paths });
    // Already saved earlier (the answer was lost on a bad connection): that counts as sent.
    if (error && error.code !== '23505') throw error;
    apply((d) => {
      d.chats = d.chats.map((x) => (x.id !== chatId ? x : { ...x, messages: x.messages.map((y) => (y.id !== msgId ? y : { ...y, state: undefined, photo: paths[0] ? 'chat:' + paths[0] : undefined, photos: paths.length > 1 ? paths.map((p) => 'chat:' + p) : undefined })) }));
    });
  } catch (e) {
    const k = errorKind(e);
    setMsgState(chatId, msgId, 'failed');
    if (problemOf(e) === 'login') netHooks.onError?.('login');
    else if (k !== 'offline') reportError(e);
  } finally {
    sending.delete(msgId);
  }
}
function setMsgState(chatId: string, msgId: string, st: Message['state']) {
  apply((d) => {
    d.chats = d.chats.map((x) => (x.id !== chatId ? x : { ...x, messages: x.messages.map((y) => (y.id === msgId ? { ...y, state: st } : y)) }));
  });
}
/** Try again every message that is still waiting (after the connection comes back). */
export function retryWaiting() {
  state.db.chats.forEach((c) => c.messages.forEach((m) => { if (m.state) deliver(c.id, m.id); }));
}

// ---------------------------------------------------------------- the actions
export function installServerActions() {
  // Translation on the server (Microsoft Azure Translator through the Supabase function "translate"): only ids are sent.
  setServerTranslator(async (ref, to) => {
    const { data, error } = await sb().functions.invoke('translate', { body: { kind: ref.kind, id: ref.id, to } });
    if (error || !data?.ok) return null;
    if (ref.kind === 'post') {
      const p = sideData.posts.get(ref.id);
      if (!p) return null;
      return [[p.title ?? '', data.title ?? ''], [p.description ?? '', data.description ?? ''], [p.issue ?? '', data.issue ?? '']] as [string, string][];
    }
    const m = state.db.chats.flatMap((c) => c.messages).find((x) => x.id === ref.id);
    return m ? [[m.text, data.body ?? '']] as [string, string][] : null;
  });
  const local = { ...repo };
  const localM = { ...marketRepo };
  const R = repo as any;
  const M = marketRepo as any;

  R.load = async () => {};
  R.reset = () => {};
  R.releaseExpiredHolds = () => {
    // An expired hold counts as free at once (the server ends it on its next check).
    const now = clockNow();
    if (!state.db.items.some((x) => x.status === 'hold' && x.hold && x.hold.until <= now)) return;
    apply((d) => { d.items = d.items.map((x) => (x.status === 'hold' && x.hold && x.hold.until <= now ? { ...x, status: 'active', hold: undefined } : x)); });
  };
  let lastChecks = 0;
  M.runMarketChecks = () => {
    if (Date.now() - lastChecks < 5 * 60 * 1000 || !net().me) return;
    lastChecks = Date.now();
    sb().rpc('run_post_checks').then(() => {}, () => {});
  };

  // ----- profile
  R.updateProfile = (id: string, p: { name?: string; area?: any; lang?: 'ar' | 'en' }) => {
    local.updateProfile(id, p);
    const pub: Record<string, any> = {};
    if (p.name !== undefined) pub.first_name = p.name.trim().slice(0, 40);
    if (p.area !== undefined) pub.area = p.area;
    if (p.lang !== undefined) pub.lang = p.lang;
    if (Object.keys(pub).length) send(sb().from('profiles').update(pub).eq('id', id), loadAll);
  };
  // Blocking: the server also ends holds and cancels open offers between them, and hides each from the other.
  R.toggleBlock = (userId: string, otherId: string) => {
    const was = !!state.db.users.find((u) => u.id === userId)?.blocked.includes(otherId);
    local.toggleBlock(userId, otherId);
    send(sb().rpc(was ? 'unblock_user' : 'block_user', { p_other: otherId }), loadAll, 'ok').then(() => loadAll());
  };
  R.blockUser = (me: string, other: string) => {
    if (state.db.users.find((u) => u.id === me)?.blocked.includes(other)) return;
    R.toggleBlock(me, other);
  };
  R.unblockUser = (me: string, other: string) => {
    if (!state.db.users.find((u) => u.id === me)?.blocked.includes(other)) return;
    R.toggleBlock(me, other);
  };
  R.acceptTerms = (id: string, version: string) => {
    local.acceptTerms(id, version);
    send(sb().rpc('accept_terms', { p_version: version }), loadAll, 'ok');
  };

  // ----- posts
  R.postItem = (sellerId: string, f: ItemForm) => {
    // Screens publish with publishPost (photos first, then the post). Kept for safety.
    publishPost(sellerId, f);
    return null;
  };
  R.editItem = (id: string, f: ItemForm) => {
    local.editItem(id, f);
    savePostEdit(id, f).then((r) => { if (!r.ok) { reportError({ message: r.kind }); reloadPost(id)(); } });
  };
  R.toggleSave = (itemId: string, userId: string) => {
    const saved = local.toggleSave(itemId, userId);
    if (saved) sideData.saved.add(itemId);
    else sideData.saved.delete(itemId);
    send(saved ? sb().from('saved_items').insert({ post_id: itemId }) : sb().from('saved_items').delete().eq('user_id', userId).eq('post_id', itemId), reloadPost(itemId));
    return saved;
  };
  R.removeItem = (itemId: string) => {
    const snap = local.removeItem(itemId);
    send(sb().rpc('remove_post', { p_post: itemId }), reloadPost(itemId), 'ok').then(() => refreshChatStates(true));
    return snap;
  };
  R.restoreItem = (itemId: string, snap: any) => {
    local.restoreItem(itemId, snap);
    send(sb().rpc('repost', { p_post: itemId, p_new: uuid() }), reloadPost(itemId)).then(() => refreshChatStates(true));
  };
  R.repost = (itemId: string) => {
    const id = local.repost(itemId);
    if (id) send(sb().rpc('repost', { p_post: itemId, p_new: id }), async () => { await reloadPost(itemId)(); await loadAll(); }).then(() => { fetchPosts([id]).catch(() => {}); refreshChatStates(true); });
    return id;
  };
  M.answerStill = (itemId: string, answer: 'yes' | 'remove') => {
    localM.answerStill(itemId, answer);
    send(sb().rpc('answer_still', { p_post: itemId, p_answer: answer }), reloadPost(itemId), 'ok');
  };
  R.report = (kind: 'item' | 'user', targetId: string, by: string, reason: string, note?: string, chatId?: string) => {
    send(sb().from('reports').insert({ kind, target_id: targetId, reason, note: note ?? null, chat_id: chatId ?? null }));
  };

  // ----- holds and sales
  R.placeHold = (itemId: string, buyerId: string) => {
    const ok = local.placeHold(itemId, buyerId);
    if (ok) send(sb().rpc('place_hold', { p_post: itemId }), reloadPost(itemId), 'ok');
    return ok;
  };
  R.placeHoldAsync = async (itemId: string, buyerId: string) => {
    const { data, error } = await sb().rpc('place_hold', { p_post: itemId });
    if (error) { reportError(error); return false; }
    await reloadPost(itemId)();
    if (data === 'ok') {
      sideData.holds.set(itemId, { buyerId, until: clockNow() + state.db.settings.holdMinutes * 60000 });
      await reloadPost(itemId)();
      return true;
    }
    (await import('./sync')).netHooks.onError?.((['taken', 'blocked', 'suspended'].includes(data) ? data : 'not_available') as any);
    return false;
  };
  R.cancelHold = (itemId: string, by: string) => {
    local.cancelHold(itemId, by);
    sideData.holds.delete(itemId);
    send(sb().rpc('cancel_hold', { p_post: itemId }), reloadPost(itemId), 'ok');
  };
  R.recordSale = (itemId: string, buyerId: string | null, price: number) => {
    const saleId = local.recordSale(itemId, buyerId, price);
    send(sb().rpc('mark_sold', { p_post: itemId, p_sale: saleId, p_buyer: buyerId && buyerId !== 'other' ? buyerId : null, p_price: price }), async () => { await loadAll(); }, 'ok')
      .then((ok) => { if (ok) reloadPost(itemId)(); });
    return saleId;
  };
  R.editSalePrice = (saleId: string, price: number, by: 'seller' | 'buyer' = 'seller') => {
    const ok = local.editSalePrice(saleId, price, by);
    if (ok) send(sb().rpc('correct_sale_price', { p_sale: saleId, p_price: price }), loadAll, 'ok');
    return ok;
  };
  R.addReview = (target: 'store' | 'user', targetId: string, byUserId: string, ref: string, stars: number, text: string) => {
    local.addReview(target, targetId, byUserId, ref, stars, text);
    send(sb().rpc('rate_sale', { p_sale: ref, p_stars: stars, p_body: text ?? '' }), loadAll, 'ok');
  };
  /** Rating with the server's answer: true when it is saved (or was already saved). */
  R.addReviewAsync = async (target: 'store' | 'user', targetId: string, byUserId: string, ref: string, stars: number, text: string) => {
    try {
      const { data, error } = await sb().rpc('rate_sale', { p_sale: ref, p_stars: stars, p_body: text ?? '' });
      if (error) throw error;
      if (data === 'ok' || data === 'already') {
        if (data === 'ok') local.addReview(target, targetId, byUserId, ref, stars, text);
        loadAll();
        return true;
      }
      (await import('./sync')).netHooks.onError?.(data === 'contact_info' ? ('contact_info' as any) : data === 'blocked' ? 'blocked' : 'not_allowed');
      return false;
    } catch (e) {
      reportError(e);
      return false;
    }
  };

  // ----- chats
  R.openChat = (itemId: string, buyerId: string) => {
    const known = state.db.chats.find((c) => c.itemId === itemId && c.buyerId === buyerId);
    if (known) return known.id;
    const id = local.openChat(itemId, buyerId);
    const p = Promise.resolve(sb().rpc('open_chat', { p_post: itemId, p_id: id })).then(async ({ data, error }) => {
      if (error) { reportError(error); return; }
      if (data && data !== id) {
        alias.set(id, data);
        // The chat already existed on the server: move anything typed into that one.
        const waiting = state.db.chats.find((c) => c.id === id)?.messages ?? [];
        await refreshChat(data);
        apply((d) => {
          d.chats = d.chats.filter((c) => c.id !== id).map((c) => (c.id === data ? { ...c, messages: [...c.messages, ...waiting.filter((w) => !c.messages.some((m) => m.id === w.id))] } : c));
        });
        waiting.forEach((w) => { if (w.state) deliver(data, w.id); });
      }
    });
    opening.set(id, p);
    p.finally(() => { opening.delete(id); refreshChatStates(true); });
    return id;
  };
  // The first tap on "Message" on a new post: the chat page waits here until the server has made the chat
  // (before, it asked the server "can I send?" too early and got "no", so it showed "can't send").
  chatApi.ready = async (chatId: string) => {
    await opening.get(chatId)?.catch(() => {});
    return finalId(chatId);
  };
  // "Message" on a profile: a direct chat (made on the server; the first message waits for it, like a new post chat).
  chatApi.openDirect = (userId: string, other: string) => {
    const known = directChatWith(state.db, userId, other);
    if (known) {
      apply((d) => { d.chats = d.chats.map((c) => (c.id !== known.id ? c : { ...c, hiddenFor: c.hiddenFor?.filter((x) => x !== userId) })); });
      Promise.resolve(sb().rpc('open_direct_chat', { p_other: other, p_id: known.id })).then(() => {}, () => {});
      return known.id;
    }
    if (!canDirect(state.db, userId, other)) return null;
    const id = uuid();
    apply((d) => { d.chats = [...d.chats, { id, itemId: '', kind: 'direct', buyerId: userId, sellerId: other, messages: [], readBy: {} }]; });
    const p = Promise.resolve(sb().rpc('open_direct_chat', { p_other: other, p_id: id })).then(async ({ data, error }) => {
      if (error) {
        const tooMany = String(error.message ?? '').includes('too_many');
        apply((d) => { d.chats = d.chats.filter((c) => c.id !== id || c.messages.length); });
        (await import('./sync')).netHooks.onError?.(tooMany ? ('direct_too_many' as any) : 'not_available');
        return;
      }
      if (data && data !== id) {
        alias.set(id, data);
        const waiting = state.db.chats.find((c) => c.id === id)?.messages ?? [];
        await refreshChat(data);
        apply((d) => { d.chats = d.chats.filter((c) => c.id !== id).map((c) => (c.id === data ? { ...c, messages: [...c.messages, ...waiting.filter((w) => !c.messages.some((m) => m.id === w.id))] } : c)); });
        waiting.forEach((w) => { if (w.state) deliver(data, w.id); });
      }
    });
    opening.set(id, p);
    p.finally(() => { opening.delete(id); refreshChatStates(true); });
    return id;
  };
  // The buyer's window after "Sold" (server answers decide; the seller's price never changes by itself).
  const pcall = async (p: PromiseLike<Res>): Promise<'ok' | 'already' | 'not_allowed' | 'offline' | 'other' | 'pending'> => {
    try {
      const { data, error } = await p;
      if (error) throw error;
      await loadPurchases();
      return data === 'ok' ? 'ok' : data === 'already' ? 'already' : data === 'pending' ? 'pending' : 'not_allowed';
    } catch (e) {
      return problemOf(e) === 'offline' ? 'offline' : 'other';
    }
  };
  purchaseApi.seen = (saleId: string) => {
    apply((d) => { d.purchases = (d.purchases ?? []).map((x) => (x.saleId === saleId ? { ...x, prompt: false } : x)); });
    sb().rpc('purchase_seen', { p_sale: saleId }).then(() => {}, () => {});
  };
  purchaseApi.claim = (saleId: string, _me: string, price: number) => pcall(sb().rpc('claim_sale_price', { p_sale: saleId, p_price: price }));
  purchaseApi.answer = async (saleId: string, _me: string, updatePrice: boolean) => { const r = await pcall(sb().rpc('answer_sale_claim', { p_sale: saleId, p_update: updatePrice })); await loadAll(); return r; };
  purchaseApi.deny = async (saleId: string) => { const r = await pcall(sb().rpc('deny_purchase', { p_sale: saleId })); await loadAll(); return r; };
  purchaseApi.refresh = () => loadPurchases();
  chatApi.markRead = (chatId: string, userId: string) => {
    const now = clockNow();
    apply((d) => { d.chats = d.chats.map((c) => (c.id !== chatId ? c : { ...c, readBy: { ...c.readBy, [userId]: now } })); });
    sb().rpc('mark_chat_read', { p_chat: chatId }).then(() => {}, () => {});
  };
  chatApi.hide = (chatId: string, userId: string) => {
    apply((d) => { d.chats = d.chats.map((c) => (c.id !== chatId ? c : { ...c, hiddenFor: [...new Set([...(c.hiddenFor ?? []), userId])] })); });
    send(sb().rpc('hide_chat', { p_chat: chatId }), () => refreshChat(chatId), 'ok');
  };
  chatApi.unsave = (itemId: string, userId: string) => {
    sideData.saved.delete(itemId);
    apply((d) => {
      d.savedGone = (d.savedGone ?? []).filter((x) => x !== itemId);
      d.items = d.items.map((x) => (x.id !== itemId ? x : { ...x, savedBy: x.savedBy.filter((u) => u !== userId) }));
    });
    send(sb().from('saved_items').delete().eq('user_id', userId).eq('post_id', itemId), loadAll);
  };
  // Alerts: read on the server too (read_at), so the red number is the same on every phone.
  alertsApi.markRead = (ids: string[]) => {
    const want = ids.filter((id) => state.db.notices.some((n) => n.id === id && !n.readAt));
    if (!want.length) return;
    const now = clockNow();
    apply((d) => { d.notices = d.notices.map((n) => (want.includes(n.id) ? { ...n, readAt: now } : n)); });
    send(sb().from('notifications').update({ read_at: new Date(now).toISOString() }).in('id', want));
  };
  alertsApi.markAllRead = (userId: string) => {
    const now = clockNow();
    apply((d) => { d.notices = d.notices.map((n) => (n.userId === userId && !n.readAt ? { ...n, readAt: now } : n)); });
    send(sb().from('notifications').update({ read_at: new Date(now).toISOString() }).eq('user_id', userId).is('read_at', null));
  };
  alertsApi.setPrefs = (userId: string, p) => {
    const next = { ...prefsOf(state.db, userId), ...p };
    apply((d) => { d.notifPrefs = { ...(d.notifPrefs ?? {}), [userId]: next }; });
    send(sb().from('notification_prefs').upsert({ user_id: userId, messages: next.messages, offers: next.offers, saved_searches: next.savedSearches, tickets: next.tickets, updated_at: new Date().toISOString() }));
  };
  R.sendMessage = (chatId: string, from: string, text: string, photo?: string | string[]) => {
    const clean = text.trim();
    const photos = (Array.isArray(photo) ? photo : photo ? [photo] : []).filter(Boolean);
    if (!clean && !photos.length) return;
    const id = uuid();
    update((d) => {
      const c = d.chats.find((x) => x.id === chatId);
      if (!c) return;
      c.messages.push({ id, from, text: clean, at: clockNow(), photo: photos[0], photos: photos.length > 1 ? photos : undefined, state: 'sending' });
    });
    deliver(chatId, id);
  };
  R.retryMessage = (chatId: string, msgId: string) => deliver(chatId, msgId);
  R.markRead = (chatId: string, userId: string) => {
    const c = state.db.chats.find((x) => x.id === chatId);
    const last = c?.messages.filter((m) => !m.state).slice(-1)[0];
    if (!c || !last || (c.readBy[userId] ?? 0) >= last.at) return;
    local.markRead(chatId, userId);
    sb().rpc('mark_chat_read', { p_chat: chatId }).then(() => {}, () => {});
  };

  // ----- offers
  M.makeOffer = (chatId: string, from: string, amount: number) => {
    if (!(amount > 0)) return;
    const offerId = uuid();
    const msgId = uuid();
    sideData.offers.set(offerId, { amount, status: 'pending', postId: state.db.chats.find((c) => c.id === chatId)?.itemId ?? null, chatId, from, at: clockNow() });
    update((d) => {
      const c = d.chats.find((x) => x.id === chatId);
      if (c) c.messages.push({ id: msgId, from, text: '', at: clockNow(), offer: { amount, status: 'pending' }, offerId });
    });
    send(sb().rpc('make_offer', { p_chat: chatId, p_offer: offerId, p_message: msgId, p_amount: amount }), () => refreshChat(chatId), 'ok');
  };
  M.answerOffer = (chatId: string, messageId: string, by: string, answer: 'accepted' | 'declined' | 'countered', counter?: number) => {
    const c = state.db.chats.find((x) => x.id === chatId);
    const m = c?.messages.find((x) => x.id === messageId);
    if (!c || !m?.offer || !m.offerId || m.offer.status !== 'pending' || m.from === by) return;
    const newOffer = uuid();
    const newMsg = uuid();
    update((d) => {
      const cc = d.chats.find((x) => x.id === chatId)!;
      const mm = cc.messages.find((x) => x.id === messageId)!;
      mm.offer = { amount: mm.offer!.amount, status: answer };
      if (answer === 'countered' && counter && counter > 0) cc.messages.push({ id: newMsg, from: by, text: '', at: clockNow(), offer: { amount: counter, status: 'pending' }, offerId: newOffer });
    });
    send(sb().rpc('answer_offer', { p_offer: m.offerId, p_answer: answer, p_new_offer: answer === 'declined' ? null : newOffer, p_new_message: answer === 'declined' ? null : newMsg, p_counter: counter ?? null }),
      () => refreshChat(chatId), 'ok').then((ok) => { if (ok && answer === 'accepted') { refreshChat(chatId); reloadPost(c.itemId)(); } });
  };

  // ----- saved searches, stores later
  M.saveSearch = (userId: string, s: any) => {
    const id = localM.saveSearch(userId, s);
    send(sb().from('saved_searches').insert({ id, q: s.q ?? '', q_groups: expand(s.q ?? ''), cat: s.cat || null, min_price: s.min ?? null, max_price: s.max ?? null, cond: s.cond || null, area: s.area || null }), loadAll);
    return id;
  };
  M.deleteSearch = (id: string) => {
    localM.deleteSearch(id);
    send(sb().from('saved_searches').delete().eq('id', id), loadAll);
  };
  M.joinStoreWaitlist = (userId: string) => {
    localM.joinStoreWaitlist(userId);
    send(sb().from('store_interest').insert({ kind: 'waitlist' }));
  };
  M.addStoreInterest = (userId: string, x: { name: string; type: string; area: string }) => {
    localM.addStoreInterest(userId, x);
    send(sb().from('store_interest').insert({ kind: 'owner', store_name: x.name, store_type: x.type, area: x.area }), loadAll);
  };

  // ----- Admin (the server checks the Admin role every time)
  M.adminHidePost = (adminId: string, itemId: string, hide: boolean, reason: HideReason = 'other', message = '', note = '') => {
    localM.adminHidePost(adminId, itemId, hide, reason, message, note);
    send(sb().rpc('admin_hide_post', { p_post: itemId, p_hide: hide, p_reason: reason, p_message: message, p_note: note }), reloadPost(itemId), 'ok').then(() => loadAll());
    refreshChatStates();
  };
  M.requestReview = (itemId: string) => {
    localM.requestReview(itemId);
    send(sb().rpc('request_review', { p_post: itemId }), reloadPost(itemId), 'ok');
  };
  M.adminKeepHidden = (adminId: string, itemId: string, message: string) => {
    localM.adminKeepHidden(adminId, itemId, message);
    send(sb().rpc('admin_keep_hidden', { p_post: itemId, p_message: message }), loadAll, 'ok');
  };
  M.adminWarn = (adminId: string, userId: string, note: string) => {
    localM.adminWarn(adminId, userId, note);
    send(sb().rpc('admin_warn', { p_user: userId, p_note: note }), loadAll, 'ok');
  };
  R.adminSuspendUser = (adminId: string, userId: string, note: string | null) => {
    local.adminSuspendUser?.(adminId, userId, note as any);
    send(sb().rpc('admin_suspend', { p_user: userId, p_note: note }), loadAll, 'ok');
  };
  M.adminCloseReport = (adminId: string, reportId: string, note: string) => {
    localM.adminCloseReport(adminId, reportId, note);
    send(sb().rpc('admin_close_report', { p_report: reportId, p_note: note }), loadAll, 'ok');
  };
  M.adminSetCats = (adminId: string, list: { id: string; name: { en: string; ar: string }; emoji: string; hidden?: boolean }[]) => {
    localM.adminSetCats(adminId, list);
    send(sb().from('categories').upsert(list.map((c, i) => ({ id: c.id.replace(/^c_/, '').replace(/[^a-z0-9_]/g, '_').slice(0, 40) || 'cat', name_en: c.name.en.slice(0, 40), name_ar: c.name.ar.slice(0, 40), emoji: c.emoji, hidden: !!c.hidden, sort: c.id === 'other' ? 99 : i + 1 }))), loadAll);
  };
  // Demo-only switches do nothing on the server.
  R.adminSetSettings = (adminId: string, p: any) => local.adminSetSettings(adminId, { ...p, demoStoresOpen: false });
  R.moveTime = () => {};
  R.endHoldNow = () => {};
}

// ---------------------------------------------------------------- tickets
function tkMsgLocal(ticketId: string, m: TicketMsg) {
  apply((d) => { d.tickets = (d.tickets ?? []).map((t) => (t.id !== ticketId ? t : { ...t, messages: [...t.messages.filter((x) => x.id !== m.id), m] })); });
}
export function installServerTickets() {
  ticketApi.refresh = () => loadTickets();
  ticketApi.open = async (userId, id, subject, body, photos, info): Promise<TicketResult> => {
    try {
      const paths = await uploadTicketPhotos(userId, id, 'm0', photos);
      const { data, error } = await sb().rpc('open_ticket', { p_id: id, p_subject: subject, p_body: body, p_photos: paths, p_app_version: info.appVersion, p_device: info.device, p_os: info.os, p_lang: info.lang });
      if (error) throw error;
      await loadTickets();
      return { ok: true, number: Number(data) };
    } catch (e) {
      const k = errorKind(e);
      return { ok: false, kind: k === 'too_many' ? 'too_many' : k === 'offline' ? 'offline' : String((e as any)?.message ?? '').includes('too_many_photos') ? 'too_many_photos' : 'other' };
    }
  };
  ticketApi.reply = async (ticketId, userId, msgId, body, photos) => {
    tkMsgLocal(ticketId, { id: msgId, from: userId, fromAdmin: false, body, photos, at: Date.now(), state: 'sending' });
    try {
      const paths = await uploadTicketPhotos(userId, ticketId, msgId, photos);
      const { data, error } = await sb().rpc('reply_ticket', { p_ticket: ticketId, p_msg: msgId, p_body: body, p_photos: paths });
      if (error) throw error;
      if (data !== 'ok') throw new Error(String(data));
      await loadTickets();
      return true;
    } catch (e) {
      tkMsgLocal(ticketId, { id: msgId, from: userId, fromAdmin: false, body, photos, at: Date.now(), state: 'failed' });
      reportError(e);
      return false;
    }
  };
  ticketApi.adminReply = async (adminId, ticketId, msgId, body, photos) => {
    try {
      const paths = await uploadTicketPhotos(adminId, ticketId, msgId, photos);
      const { data, error } = await sb().rpc('admin_reply_ticket', { p_ticket: ticketId, p_msg: msgId, p_body: body, p_photos: paths });
      if (error) throw error;
      await loadTickets();
      return data === 'ok';
    } catch (e) {
      reportError(e);
      return false;
    }
  };
  ticketApi.adminNote = async (_adminId, ticketId, body) => send(sb().rpc('admin_ticket_note', { p_ticket: ticketId, p_body: body }), () => loadTickets(), 'ok').then(async (ok) => { await loadTickets(); return ok; });
  ticketApi.adminClose = async (_adminId, ticketId) => send(sb().rpc('admin_close_ticket', { p_ticket: ticketId }), () => loadTickets(), 'ok').then(async (ok) => { await loadTickets(); return ok; });
}

// ---------------------------------------------------------------- phone (private: only the owner and Admin)
export function installServerPhone() {
  phoneApi.check = async (e164) => {
    if (!e164) return 'invalid';
    const { data, error } = await sb().rpc('check_signup_phone', { p_phone: e164 });
    if (error) return errorKind(error) === 'offline' ? 'offline' : 'invalid';
    return data === 'used' ? 'used' : data === 'ok' ? 'ok' : 'invalid';
  };
  phoneApi.remove = async () => {
    try {
      const { data, error } = await sb().rpc('remove_my_phone');
      if (error) throw error;
      if (data === 'ok') await loadAll();
      return data === 'ok' ? 'ok' : data === 'required' ? 'required' : 'other';
    } catch (e) {
      return errorKind(e) === 'offline' ? 'offline' : 'other';
    }
  };
  phoneApi.set = async (_userId, e164, password) => {
    if (!e164) return 'invalid';
    const call = async () => {
      const { data, error } = await sb().rpc('set_my_phone', { p_phone: e164 });
      if (error) throw error;
      return String(data);
    };
    try {
      let r = await call();
      if (r === 'reauth') {
        // Changing the phone asks for the password: log in again (a fresh login), then try once more.
        const email = state.db.users.find((u) => u.id === net().me)?.email;
        if (!email || !password) return 'reauth';
        const { error } = await sb().auth.signInWithPassword({ email, password });
        if (error) return errorKind(error) === 'offline' ? 'offline' : 'wrong_password';
        r = await call();
      }
      if (r === 'ok') await loadAll();
      return (['ok', 'invalid', 'used', 'reauth'].includes(r) ? r : 'other') as any;
    } catch (e) {
      return errorKind(e) === 'offline' ? 'offline' : 'other';
    }
  };
}

// ---------------------------------------------------------------- account
export async function deleteAccount(): Promise<{ ok: boolean; kind?: string }> {
  try {
    const id = me();
    await unregisterPush();
    await Promise.race([sb().functions.invoke('apple-auth', { body: { action: 'revoke' } }).catch(() => null), new Promise((r) => setTimeout(r, 6000))]);
    await deleteMyFiles(id);
    const { error } = await sb().rpc('delete_my_account');
    if (error) throw error;
    await sb().auth.signOut().catch(() => {});
    await AsyncStorage.removeItem(`village-server-cache-${id}`).catch(() => {});
    signedOut();
    return { ok: true };
  } catch (e) {
    return { ok: false, kind: errorKind(e) };
  }
}

export { ensurePost };
export type { Item };

// ---------------------------------------------------------------- finish the profile (after Apple, Google or Facebook)
/** What is still missing from my profile: first name, phone, terms, email (the server decides). */
export async function myProfileMissing(): Promise<string[] | null> {
  const { data, error } = await sb().rpc('my_profile_missing');
  if (error) return null;
  return (data ?? []) as string[];
}
export async function completeProfile(p: { firstName: string; area: string; phone: string; terms: string; email?: string }): Promise<'ok' | 'phone_invalid' | 'phone_used' | 'name_contact' | 'name_missing' | 'terms_missing' | 'email_sent' | 'offline' | 'other'> {
  try {
    const { data, error } = await sb().rpc('complete_profile', { p_first_name: p.firstName.trim(), p_area: p.area, p_phone: p.phone, p_terms: p.terms });
    if (error) throw error;
    if (data !== 'ok') return (['phone_invalid', 'phone_used', 'name_contact', 'name_missing', 'terms_missing'].includes(data) ? data : 'other') as any;
    let sent = false;
    if (p.email) {
      // Some Facebook accounts have no email: it is added and confirmed by a link (until then the account cannot post or message).
      const r = await sb().auth.updateUser({ email: p.email.trim() });
      if (r.error) throw r.error;
      sent = true;
    }
    await loadAll();
    return sent ? 'email_sent' : 'ok';
  } catch (e) {
    return errorKind(e) === 'offline' ? 'offline' : 'other';
  }
}
