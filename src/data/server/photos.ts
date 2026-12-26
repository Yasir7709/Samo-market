/**
 * Photos for the server:
 * - before upload each photo is made smaller (longest side 1280 px, about 250 KB) and a small copy (400 px) is made for lists;
 *   both are saved again as new JPEG files, which drops the photo's hidden data (including where it was taken).
 * - post photos go to the "post-photos" bucket, chat photos to the private "chat-photos" bucket (temporary links).
 * - each person uploads only into their own folder: "<user id>/...".
 */
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'react-native';
import { SUPABASE_URL } from '../../config/server';
import { picUri } from '../../core/pics';
import { uuid } from '../core';
import { sb } from './client';

export const POST_BUCKET = 'post-photos';
export const CHAT_BUCKET = 'chat-photos';
export const TICKET_BUCKET = 'ticket-photos';
export const publicUrl = (path: string) => `${SUPABASE_URL}/storage/v1/object/public/${POST_BUCKET}/${path}`;
/** Paths saved in the app for photos already on the server. */
export const isRemote = (p: string) => p.startsWith('http') || p.startsWith('chat:') || p.startsWith('ticket:');
export const pathFromUrl = (url: string) => url.split(`/object/public/${POST_BUCKET}/`)[1] ?? null;

function size(uri: string): Promise<{ w: number; h: number }> {
  return new Promise((res) => Image.getSize(uri, (w, h) => res({ w, h }), () => res({ w: 0, h: 0 })));
}

/** Smaller copy + list copy, both new JPEG files without hidden location data. */
export async function preparePhoto(pic: string): Promise<{ full: string; thumb: string }> {
  const uri = picUri(pic);
  const { w, h } = await size(uri);
  const long = Math.max(w, h);
  const resize = (max: number) => (long > max ? [w >= h ? { resize: { width: max } } : { resize: { height: max } }] : []);
  // Free plan (1 GB of files, 5 GB traffic a month): at most 1280 px and about 250 KB; lists use a 400 px copy.
  let full = await manipulateAsync(uri, resize(1280), { compress: 0.72, format: SaveFormat.JPEG });
  for (const q of [0.6, 0.5, 0.42]) {
    const bytes = await fileSize(full.uri);
    if (!bytes || bytes <= 260 * 1024) break;
    full = await manipulateAsync(uri, resize(1280), { compress: q, format: SaveFormat.JPEG });
  }
  const thumb = await manipulateAsync(uri, resize(400), { compress: 0.62, format: SaveFormat.JPEG });
  return { full: full.uri, thumb: thumb.uri };
}
async function fileSize(u: string): Promise<number> {
  try { const r = await fetch(u); const b = await r.blob(); return b.size; } catch { return 0; }
}

export async function uploadFile(bucket: string, path: string, uri: string) {
  const res = await fetch(uri);
  const body = await res.arrayBuffer();
  if (body.byteLength > 5 * 1024 * 1024) throw new Error('too_big');
  const { error } = await sb().storage.from(bucket).upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error && !/exists|duplicate/i.test(error.message)) throw error;
}

export type Progress = (done: number, total: number) => void;

/**
 * Uploads post photos. Photos already on the server are kept as they are. Returns the list for the server
 * (path + small copy) in the same order. Throws if any photo fails, so a post is never published with half of its photos.
 */
export async function uploadPostPhotos(me: string, pics: string[], onProgress?: Progress): Promise<{ path: string; thumb: string | null }[]> {
  const out: { path: string; thumb: string | null }[] = [];
  const todo = pics.filter((p) => !p.startsWith('http')).length;
  let done = 0;
  onProgress?.(0, todo);
  for (const p of pics) {
    if (p.startsWith('http')) {
      const path = pathFromUrl(p);
      if (path) out.push({ path, thumb: null });
      continue;
    }
    const id = uuid();
    const { full, thumb } = await preparePhoto(p).catch((e) => { throw Object.assign(new Error('photo_prepare: ' + String(e?.message ?? e)), { cause: e }); });
    const path = `${me}/${id}.jpg`;
    const tpath = `${me}/${id}-s.jpg`;
    await uploadFile(POST_BUCKET, path, full);
    await uploadFile(POST_BUCKET, tpath, thumb);
    out.push({ path, thumb: tpath });
    done++;
    onProgress?.(done, todo);
  }
  return out;
}

/** Chat photos: "<my id>/<chat id>/<message id>-<n>.jpg" in the private bucket. */
export async function uploadChatPhotos(me: string, chatId: string, msgId: string, pics: string[]): Promise<string[]> {
  const out: string[] = [];
  let i = 0;
  for (const p of pics) {
    if (p.startsWith('chat:')) {
      out.push(p.slice(5));
      continue;
    }
    const { full } = await preparePhoto(p).catch((e) => { throw Object.assign(new Error('photo_prepare: ' + String(e?.message ?? e)), { cause: e }); });
    const path = `${me}/${chatId}/${msgId}-${i++}.jpg`;
    await uploadFile(CHAT_BUCKET, path, full);
    out.push(path);
  }
  return out;
}

/** Ticket photos: "<my id>/<ticket id>/<file>" in the private bucket (only that person and Admin can open them). */
export async function uploadTicketPhotos(me: string, ticketId: string, msgId: string, pics: string[]): Promise<string[]> {
  const out: string[] = [];
  let i = 0;
  for (const p of pics) {
    if (p.startsWith('ticket:')) {
      out.push(p.slice(7));
      continue;
    }
    const { full } = await preparePhoto(p);
    const path = `${me}/${ticketId}/${msgId}-${i++}.jpg`;
    await uploadFile(TICKET_BUCKET, path, full);
    out.push(path);
  }
  return out;
}

// Temporary links for private chat photos (1 hour), kept for 50 minutes.
const signed = new Map<string, { url: string; until: number }>();
export async function chatPhotoUrl(path: string, bucket = CHAT_BUCKET): Promise<string> {
  const key = bucket + '/' + path;
  const hit = signed.get(key);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await sb().storage.from(bucket).createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw error ?? new Error('no_url');
  signed.set(key, { url: data.signedUrl, until: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}
export const ticketPhotoUrl = (path: string) => chatPhotoUrl(path, TICKET_BUCKET);

/** Delete every file in my own folders (before deleting the account). */
export async function deleteMyFiles(me: string) {
  for (const bucket of [POST_BUCKET, CHAT_BUCKET, TICKET_BUCKET]) {
    const folders = bucket === POST_BUCKET ? [me] : [me, ...(await listNames(bucket, me)).map((n) => `${me}/${n}`)];
    for (const folder of folders) {
      const names = await listNames(bucket, folder);
      const files = names.filter((n) => n.includes('.')).map((n) => `${folder}/${n}`);
      for (let i = 0; i < files.length; i += 100) await sb().storage.from(bucket).remove(files.slice(i, i + 100));
    }
  }
}
async function listNames(bucket: string, folder: string): Promise<string[]> {
  const out: string[] = [];
  for (let offset = 0; offset < 5000; offset += 100) {
    const { data, error } = await sb().storage.from(bucket).list(folder, { limit: 100, offset });
    if (error || !data?.length) break;
    out.push(...data.map((x) => x.name));
    if (data.length < 100) break;
  }
  return out;
}
