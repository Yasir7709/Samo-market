/**
 * Photos on the website ("Add photo", chat photos, tickets, the profile photo): the browser's own file picker or camera.
 * Each file is checked first (a photo, not over 20 MB, and it can be opened), then made smaller right away with the
 * same limits as the app (at most 1280 px wide, JPEG 70%). The upload step then applies the app's server limits
 * (1280 px, about 250 KB, a 400 px copy for lists), exactly as on iPhone.
 */
export const WEB_PHOTO_MAX_MB = 20;
export const WEB_PHOTO_MAX_BYTES = WEB_PHOTO_MAX_MB * 1024 * 1024;
export const WEB_PHOTO_WIDTH = 1280;
export const WEB_PHOTO_QUALITY = 0.7;

export type WebAsset = { uri: string; mimeType?: string | null; fileSize?: number | null; width?: number; height?: number; fileName?: string | null; file?: { size?: number; type?: string; name?: string } };
export type WebPhotoProblem = 'not_photo' | 'too_big';

/** What is wrong with a picked file, or null when it is a usable photo. */
export function webPhotoProblem(a: WebAsset): WebPhotoProblem | null {
  const type = String(a.mimeType ?? a.file?.type ?? '').toLowerCase();
  const name = String(a.fileName ?? a.file?.name ?? '');
  const looksLikePhoto = type ? type.startsWith('image/') : /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(name);
  if (!looksLikePhoto) return 'not_photo';
  const size = Number(a.fileSize ?? a.file?.size ?? 0);
  if (size > WEB_PHOTO_MAX_BYTES) return 'too_big';
  if (!a.width || !a.height) return 'not_photo'; // the browser could not open it (a broken file, or a format it cannot show)
  return null;
}

/** Splits the picked files into usable photos (at most `max`) and the first problem to tell the person about. */
export function sortWebPhotos(assets: WebAsset[], max: number): { ok: WebAsset[]; problem: WebPhotoProblem | null; dropped: number } {
  const ok: WebAsset[] = [];
  let problem: WebPhotoProblem | null = null;
  for (const a of assets) {
    const p = webPhotoProblem(a);
    if (p) { problem = problem ?? p; continue; }
    ok.push(a);
  }
  const keep = ok.slice(0, Math.max(0, max));
  return { ok: keep, problem, dropped: ok.length - keep.length };
}

/** A smaller JPEG copy (the browser draws it again, which also drops hidden data such as where it was taken). */
export async function shrinkWebPhoto(a: WebAsset): Promise<string> {
  const IM = await import('expo-image-manipulator');
  const w = a.width ?? 0;
  const r = await IM.manipulateAsync(a.uri, w > WEB_PHOTO_WIDTH ? [{ resize: { width: WEB_PHOTO_WIDTH } }] : [], { compress: WEB_PHOTO_QUALITY, format: IM.SaveFormat.JPEG });
  return r.uri;
}
