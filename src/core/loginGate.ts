/**
 * One shared login check for everything that needs an account (selling, messages, holds, saving, reports, blocks,
 * ratings). Nobody logged in: the "Log in to continue" page opens instead, and after logging in or signing up the person
 * goes to the page they wanted (for selling: the Sell page). Closing the login page returns them to where they were.
 */
export type BackRoute = { name: string; params?: Record<string, any> };
type GateApp = { session: { userId: string | null }; push: (name: string, params?: Record<string, any>) => void };

/** Where to go after logging in (set by needLogin). `just` = the page opened right after the last login, for a few seconds. */
export const loginReturn: { route: BackRoute | null; just: { route: BackRoute; at: number } | null } = { route: null, just: null };

/** After logging in or signing up: the page to open, once. Whichever part of the app finishes the login last gets the same page. */
export function takeLoginReturn(): BackRoute | undefined {
  const r = loginReturn.route;
  if (r) {
    loginReturn.route = null;
    loginReturn.just = { route: r, at: Date.now() };
    return r;
  }
  if (loginReturn.just && Date.now() - loginReturn.just.at < 8000) return loginReturn.just.route;
  return undefined;
}
/** The login page was closed without logging in: forget where to go. */
export function forgetLoginReturn() {
  loginReturn.route = null;
}

/** true when the person must log in first (the "Log in to continue" page is opened, and `back` is opened after login). */
export function needLogin(app: GateApp, back?: BackRoute): boolean {
  if (app.session.userId) return false;
  loginReturn.route = back ?? null;
  loginReturn.just = null;
  app.push('loginGate');
  return true;
}

/** Every way to open the Sell page (bottom "+", the empty Home button, My posts, drafts, edit, links) goes through here. */
export function openSell(app: GateApp, params?: Record<string, any>) {
  if (needLogin(app, { name: 'postEdit', params })) return;
  app.push('postEdit', params);
}

/**
 * A post being written when the login ended: kept here (photos and every field) while the person logs in again, then put
 * back in the same form. `key` = 'new' for a new post, or the post id when editing.
 */
export type KeptPost = { key: string; user: string; data: Record<string, any> };
let kept: KeptPost | null = null;
export function keepPost(k: KeptPost) {
  kept = k;
}
/** The kept post for this form and this person, or null (kept until it is posted or saved, so the form can open again
 *  safely). Someone else logging in on the same phone never sees it. */
export function keptPost(key: string, user: string | null): Record<string, any> | null {
  return kept && kept.key === key && kept.user === user ? kept.data : null;
}
export function clearKeptPost(key?: string) {
  if (!key || kept?.key === key) kept = null;
}
