/**
 * A person's round picture wherever the letter circle was used: their profile photo if they added one (and it loads),
 * otherwise the letter. `enlarge`: tapping opens the photo bigger (on profiles).
 */
import React from 'react';
import { useApp } from '../core/ctx';
import { useDB } from '../data/repo';
import { Avatar } from './kit';

export function UserAvatar({ userId, name, size = 44, enlarge, onPress, bg, color }: { userId?: string; name?: string; size?: number; enlarge?: boolean; onPress?: () => void; bg?: string; color?: string }) {
  const app = useApp();
  const db = useDB();
  const u = userId ? db.users.find((x) => x.id === userId) : undefined;
  const photo = u?.avatar && !u.deleted ? u.avatar : undefined;
  const nm = name ?? u?.name ?? '?';
  const press = onPress ?? (enlarge && photo ? () => app.viewPhotos([photo], 0) : undefined);
  return <Avatar name={nm} size={size} photo={photo} onPress={press} bg={photo ? undefined : bg} color={photo ? undefined : color} />;
}
