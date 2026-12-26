/**
 * The maths of the round photo cropper (also run by the tests). The photo always covers the whole circle (never an empty
 * edge), zoom is 1x to 4x, and it can only be moved as far as it still covers the circle. The result is the square of the
 * original photo that is inside the circle, made 400 x 400 px.
 */
export const AVATAR_PX = 400;
export const AVATAR_MAX_ZOOM = 4;

/** The photo's size on screen at 1x: as small as possible while covering the circle (diameter d). */
export function coverSize(imgW: number, imgH: number, d: number) {
  'worklet';
  if (!(imgW > 0) || !(imgH > 0) || !(d > 0)) return { w: d, h: d };
  const k = Math.max(d / imgW, d / imgH);
  return { w: imgW * k, h: imgH * k };
}
export function clampAvatarZoom(s: number) {
  'worklet';
  return Math.min(AVATAR_MAX_ZOOM, Math.max(1, s));
}
/** How far the photo may move from the center at this zoom and still cover the circle. */
export function clampAvatarShift(t: number, covered: number, d: number, scale: number) {
  'worklet';
  const m = Math.max(0, (covered * scale - d) / 2);
  return Math.min(m, Math.max(-m, t));
}
/** The square of the original photo inside the circle (in the photo's own pixels). */
export function cropRect(imgW: number, imgH: number, d: number, scale: number, tx: number, ty: number) {
  const cov = coverSize(imgW, imgH, d);
  const s = clampAvatarZoom(scale);
  const x = clampAvatarShift(tx, cov.w, d, s);
  const y = clampAvatarShift(ty, cov.h, d, s);
  const k = (cov.w * s) / imgW; // screen px per photo px
  const side = Math.min(imgW, imgH, d / k);
  // The photo's top-left on screen, relative to the circle's top-left.
  const left = (d - cov.w * s) / 2 + x;
  const top = (d - cov.h * s) / 2 + y;
  const originX = Math.min(Math.max(0, -left / k), imgW - side);
  const originY = Math.min(Math.max(0, -top / k), imgH - side);
  return { originX: Math.round(originX), originY: Math.round(originY), width: Math.round(side), height: Math.round(side) };
}
/** A new file name for every new photo, so no phone ever shows an old copy: "<user id>/avatar-<uuid>.jpg". */
export function avatarPath(userId: string, id: string) {
  return `${userId}/avatar-${id}.jpg`;
}
