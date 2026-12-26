/**
 * Profile photos (optional, never asked at sign-up, never taken from Apple or Google): set or remove my photo.
 * Demo mode keeps it on the phone; server mode: data/server/avatar.ts.
 */
import { clockNow } from '../core/clock';
import { isServer } from './mode';
import { update } from './core';

export type AvatarResult = 'ok' | 'suspended' | 'too_many' | 'offline' | 'other';

/** Set my photo (a 400 x 400 JPEG made by the cropper) or remove it (null). */
export async function setMyAvatar(userId: string, file: string | null): Promise<AvatarResult> {
  if (isServer()) return require('./server/avatar').serverSetAvatar(file);
  let res: AvatarResult = 'ok';
  update((d) => {
    const u = d.users.find((x) => x.id === userId);
    if (!u) { res = 'other'; return; }
    if (file && u.suspended) { res = 'suspended'; return; }
    u.avatar = file ?? undefined;
    if (file) (d as any).avatarChanges = [...(((d as any).avatarChanges ?? []) as { u: string; at: number }[]).filter((x) => clockNow() - x.at < 86400000), { u: userId, at: clockNow() }];
  });
  return res;
}
