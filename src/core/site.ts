/**
 * The public website (https://…/village-marketplace/app/) versus the local preview used for development and tests.
 *
 * Public website = a web page that is either built for publishing (EXPO_PUBLIC_VM_WEB=public, set by
 * scripts/build-site.js and the "Website" workflow) or opened from any address that is not this computer.
 * On the public website:
 * - the app always uses the real server (DATA_MODE), never demo data;
 * - the three-phone demo preview never appears (PCs and tablets get the real app in a centred column);
 * - the address-bar switches of the preview (?data=demo, ?as=, ?scene=, ?screen=, ?theme=, ?kb=, ?w=, ?single…)
 *   do nothing (previewSearch() is empty).
 * The iPhone and Android apps are never "web", so nothing here changes them.
 */
import { Platform } from 'react-native';
import { WEB_APP_URL } from '../config/server';

const LOCAL_HOSTS = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|::1|0\.0\.0\.0|)$/;
/** Set at build time by scripts/build-site.js (Expo puts EXPO_PUBLIC_ values into the web bundle). */
export const PUBLIC_BUILD = process.env.EXPO_PUBLIC_VM_WEB === 'public';
/** The build's own id (version.json next to index.html has the newest one). */
export const WEB_BUILD_ID = String(process.env.EXPO_PUBLIC_VM_BUILD ?? '');

export function computePublicSite(os: string, loc: { hostname?: string; protocol?: string } | null | undefined, publicBuild: boolean): boolean {
  if (os !== 'web' || !loc) return false;
  if (publicBuild) return true;
  if (loc.protocol === 'file:') return false;
  return !LOCAL_HOSTS.test(String(loc.hostname ?? ''));
}
const winLoc = () => (typeof window !== 'undefined' && (window as any).location ? (window as any).location : null);
export const PUBLIC_SITE = computePublicSite(Platform.OS, winLoc(), PUBLIC_BUILD);
export const isPublicSite = () => PUBLIC_SITE;

/** The address-bar switches of the local preview. Always empty in the apps and on the public website. */
export function previewSearch(): string {
  if (Platform.OS !== 'web' || PUBLIC_SITE) return '';
  return String(winLoc()?.search ?? '');
}
export const previewQuery = () => new URLSearchParams(previewSearch());

/** The folder the website lives in, e.g. "/village-marketplace/app" (no "/" at the end). */
export function webBasePath(url = WEB_APP_URL): string {
  try {
    return new URL(url).pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}
/**
 * Where Google sign-in and email links started on the web come back to: the exact website address with its
 * sub-folder (never just the domain). The local preview comes back to its own page.
 */
export function webReturnUrl(): string {
  if (PUBLIC_SITE) return WEB_APP_URL;
  const l = winLoc();
  if (!l) return WEB_APP_URL;
  return `${l.origin}${String(l.pathname ?? '/').replace(/index\.html$/, '')}`;
}
