/**
 * The maths of the photo viewer (also run by the tests): the photo always starts fully visible (fitted, never cut
 * or stretched), zoom is 1x to 4x around the fingers, and a zoomed photo can never be moved past its edges.
 * Each function is a "worklet", so it can run on the UI thread during gestures.
 */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
export const DOUBLE_TAP_ZOOM = 2.5;

/** The photo's size on screen at 1x: as large as possible while fully visible. */
export function fitSize(imgW: number, imgH: number, viewW: number, viewH: number) {
  'worklet';
  if (!(imgW > 0) || !(imgH > 0) || !(viewW > 0) || !(viewH > 0)) return { w: viewW, h: viewW };
  const k = Math.min(viewW / imgW, viewH / imgH);
  return { w: imgW * k, h: imgH * k };
}
export function clampZoom(s: number) {
  'worklet';
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, s));
}
/** How far the photo may move from the center at this zoom (0 when it fits). */
export function maxShift(fitted: number, view: number, scale: number) {
  'worklet';
  return Math.max(0, (fitted * scale - view) / 2);
}
export function clampShift(t: number, fitted: number, view: number, scale: number) {
  'worklet';
  const m = maxShift(fitted, view, scale);
  return Math.min(m, Math.max(-m, t));
}
/** Zoom from `from` to `to` keeping the point under the fingers still (focal is measured from the center). */
export function zoomAround(t: number, focal: number, from: number, to: number) {
  'worklet';
  if (!(from > 0)) return t;
  return focal - (focal - t) * (to / from);
}
/** Sliding down/up at 1x closes after this distance (or a quick flick). */
export function shouldClose(dy: number, vy: number, viewH: number) {
  'worklet';
  return Math.abs(dy) > Math.min(140, viewH * 0.18) || Math.abs(vy) > 900;
}
/** Background darkness while sliding to close (1 = black). */
export function fadeFor(dy: number, viewH: number) {
  'worklet';
  return Math.max(0.25, 1 - Math.abs(dy) / Math.max(1, viewH * 0.7));
}
/** Sideways at 1x: go to the next/previous photo after this distance (or a quick flick). */
export function pageStep(dx: number, vx: number, viewW: number) {
  'worklet';
  if (dx < -viewW * 0.22 || vx < -700) return 1;
  if (dx > viewW * 0.22 || vx > 700) return -1;
  return 0;
}
