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
import { deleteMyFiles, isRemote, Progress, uploadChatPhotos, uploadPostPhotos } from './photos';
import { apply, ensurePost, fetchPosts, loadAll, net, refreshChat, reportError, signedOut, sideData } from './sync';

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
export async function publishPost(sellerId: string, f: ItemForm, onProgress?: Progress): Promise<{ ok: true; id: string } | { ok: false; kind: string }> {
  const id = uuid();
  try {
    const photos = await uploadPostPhotos(sellerId, f.photos, onProgress);
    const { error } = await sb().rpc('publish_post', {
      p_id: id, p_title: f.title.trim(), p_description: f.description ?? '', p_price: f.price, p_condition: f.condition, p_issue: f.issue ?? null,
      p_category: f.category || 'other', p_area: f.area, p_leaving_soon: f.leavingSoon, p_whatsapp: !!f.whatsapp, p_photos: photos,
    });
    if (error) throw error;
    await fetchPosts([id]);
    return { ok: true, id };
  } catch (e) {
    return { ok: false, kind: errorKind(e) };
  }
}
export async function savePostEdit(id: string, f: ItemForm, onProgress?: Progress): Promise<{ ok: boolean; kind?: string }> {
  try {
    const old = state.db.items.find((x) => x.id === id);
    const changedPhotos = !old || old.photos.join('|') !== f.photos.join('|') || f.photos.some((p) => !isRemote(p));
    let photos: { path: string; thumb: string | null }[] | null = null;
    if (changedPhotos) photos = await uploadPostPhotos(me(), f.photos, onProgress);
    const { error } = await sb().from('posts').update({
      title: f.title.trim(), description: f.description ?? '', price: f.price, condition: f.condition, issue: f.issue?.trim() || null,
      category: f.category || 'other', area: f.area, leaving_soon: f.leavingSoon, whatsapp: !!f.whatsapp,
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
    return { ok: false, kind: errorKind(e) };
  }
}

// ---------------------------------------------------------------- chat: messages wait with "Not sent" and Try again
const sending = new Set<string>();
/** New chats being made on the server: the first message waits for its chat. */
const opening = new Map<string, Promise<unknown>>();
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
    if (k !== 'offline') reportError(e);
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
  R.updateProfile = (id: string, p: { name?: string; phone?: string; email?: string; area?: any; lang?: 'ar' | 'en' }) => {
    local.updateProfile(id, p);
    const pub: Record<string, any> = {};
    if (p.name !== undefined) pub.first_name = p.name.trim().slice(0, 40);
    if (p.area !== undefined) pub.area = p.area;
    if (p.lang !== undefined) pub.lang = p.lang;
    if (Object.keys(pub).length) send(sb().from('profiles').update(pub).eq('id', id), loadAll);
    if (p.phone !== undefined) send(sb().from('private_profiles').update({ phone: p.phone.trim() || null }).eq('user_id', id), loadAll);
  };
  R.toggleBlock = (userId: string, otherId: string) => {
    const was = !!state.db.users.find((u) => u.id === userId)?.blocked.includes(otherId);
    local.toggleBlock(userId, otherId);
    send(was ? sb().from('blocks').delete().eq('blocker_id', userId).eq('blocked_id', otherId) : sb().from('blocks').insert({ blocked_id: otherId }), loadAll);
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
    send(sb().rpc('remove_post', { p_post: itemId }), reloadPost(itemId), 'ok');
    return snap;
  };
  R.restoreItem = (itemId: string, snap: any) => {
    local.restoreItem(itemId, snap);
    send(sb().rpc('repost', { p_post: itemId, p_new: uuid() }), reloadPost(itemId));
  };
  R.repost = (itemId: string) => {
    const id = local.repost(itemId);
    if (id) send(sb().rpc('repost', { p_post: itemId, p_new: id }), async () => { await reloadPost(itemId)(); await loadAll(); }).then(() => fetchPosts([id]).catch(() => {}));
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

  // ----- chats
  R.openChat = (itemId: string, buyerId: string) => {
    const known = state.db.chats.find((c) => c.itemId === itemId && c.buyerId === buyerId);
    if (known) return known.id;
    const id = local.openChat(itemId, buyerId);
    const p = Promise.resolve(sb().rpc('open_chat', { p_post: itemId, p_id: id })).then(async ({ data, error }) => {
      if (error) { reportError(error); return; }
      if (data && data !== id) {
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
    p.finally(() => opening.delete(id));
    return id;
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
      if (answer === 'accepted') cc.messages.push({ id: newMsg, from: by, text: '', at: clockNow(), offer: { amount: mm.offer.amount, status: 'accepted' }, offerId: newOffer });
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
  M.addStoreInterest = (userId: string, x: { name: string; type: string; area: string; phone: string }) => {
    localM.addStoreInterest(userId, x);
    send(sb().from('store_interest').insert({ kind: 'owner', store_name: x.name, store_type: x.type, area: x.area, phone: x.phone.replace(/[^\d+ ]/g, '') || null }), loadAll);
  };

  // ----- Admin (the server checks the Admin role every time)
  M.adminHidePost = (adminId: string, itemId: string, hide: boolean) => {
    localM.adminHidePost(adminId, itemId, hide);
    send(sb().rpc('admin_hide_post', { p_post: itemId, p_hide: hide }), reloadPost(itemId), 'ok');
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

// ---------------------------------------------------------------- account
export async function deleteAccount(): Promise<{ ok: boolean; kind?: string }> {
  try {
    const id = me();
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

/** WhatsApp number from the server (only if the seller allowed it and nobody is blocked). Never shown on screen. */
export async function whatsappNumber(itemId: string): Promise<string | null> {
  const { data, error } = await sb().rpc('get_whatsapp', { p_post: itemId });
  if (error) { reportError(error); return null; }
  return data || null;
}

export { ensurePost };
export type { Item };
