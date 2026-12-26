/**
 * Profile photos on the server: the photo (already 400 x 400 JPEG, about 40 KB, no hidden data) is uploaded to the person's
 * own folder with a new name, saved with set_my_avatar (the server checks the folder, the file, a suspended account and
 * 10 changes a day), and only then the old file is deleted. "Remove photo" deletes the file too.
 */
import { uuid } from '../core';
import { avatarPath } from '../../ui/avatarMath';
import { sb, errorKind } from './client';
import { apply, net } from './sync';
import { pathFromUrl, POST_BUCKET, publicUrl, uploadFile } from './photos';
import type { AvatarResult } from '../avatar';

const myAvatarPath = (userId: string) => {
  const u = (require('../core').state.db.users as { id: string; avatar?: string }[]).find((x) => x.id === userId);
  return u?.avatar ? pathFromUrl(u.avatar) : null;
};
const setLocal = (userId: string, path: string | null) => apply((d) => { d.users = d.users.map((u) => (u.id === userId ? { ...u, avatar: path ? publicUrl(path) : undefined } : u)); });
const removeFile = (path: string | null) => (path ? Promise.resolve(sb().storage.from(POST_BUCKET).remove([path])).catch(() => null) : Promise.resolve(null));
const kindOf = (r: any): AvatarResult => (r === 'suspended' ? 'suspended' : r === 'too_many' ? 'too_many' : 'other');

export async function serverSetAvatar(file: string | null): Promise<AvatarResult> {
  const me = net().me;
  if (!me) return 'other';
  const old = myAvatarPath(me);
  try {
    if (!file) {
      const { data, error } = await sb().rpc('set_my_avatar', { p_path: null });
      if (error) throw error;
      if (data !== 'ok') return kindOf(data);
      setLocal(me, null);
      await removeFile(old);
      return 'ok';
    }
    const path = avatarPath(me, uuid());
    await uploadFile(POST_BUCKET, path, file);
    const { data, error } = await sb().rpc('set_my_avatar', { p_path: path });
    if (error || data !== 'ok') {
      await removeFile(path); // not saved: the new file is not kept
      if (error) throw error;
      return kindOf(data);
    }
    setLocal(me, path);
    await removeFile(old); // the old photo file is deleted only after the new one is saved
    return 'ok';
  } catch (e) {
    return errorKind(e) === 'offline' ? 'offline' : 'other';
  }
}

/**
 * Storage answers a delete with the list of files it really deleted (an empty list when the rules did not let it see the
 * file, with no error). So the file counts as deleted only when it is in that list.
 */
export async function removeAndCheck(path: string, remove: (p: string) => PromiseLike<{ data: { name?: string }[] | null; error: any }> = (p) => sb().storage.from(POST_BUCKET).remove([p])): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data, error } = await remove(path);
      if (!error && (data ?? []).some((x) => x?.name === path)) return true;
    } catch {
      // try once more
    }
  }
  return false;
}

/**
 * Admin removes a person's photo with a reason (the person gets a notice; it is in the Admin log), then deletes the file and
 * checks it is really gone (once more if not). 'file_kept' = the photo is off the profile but its file is still online.
 */
export async function serverAdminRemoveAvatar(userId: string, reason: string, note: string): Promise<string> {
  let old = myAvatarPath(userId);
  try {
    if (!old) {
      // The path from the server, so the file can be deleted even if this phone did not load the photo.
      const { data: p } = await sb().from('profiles').select('avatar_path').eq('id', userId).maybeSingle();
      old = (p as any)?.avatar_path ?? null;
    }
    const { data, error } = await sb().rpc('admin_remove_avatar', { p_user: userId, p_reason: reason, p_note: note });
    if (error) throw error;
    if (data !== 'ok') return String(data);
    setLocal(userId, null);
    if (old && !(await removeAndCheck(old))) return 'file_kept';
    return 'ok';
  } catch (e) {
    return errorKind(e) === 'offline' ? 'offline' : 'other';
  }
}
