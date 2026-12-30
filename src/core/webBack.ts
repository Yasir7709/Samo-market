/**
 * The browser's Back button (and Android's Back in the browser) on the website: it goes back inside the app — closes the
 * open photo, window or bottom sheet, leaves a chat, goes back from a post, then back to Home — and only leaves the
 * website when the person is already on the Home screen.
 *
 * How: while the app is not on the Home screen, one extra history entry (same address, so refreshing still works) sits on
 * top. Back removes it (popstate): the app goes one step back, and if it is still not on Home the entry is added again.
 * When the person reaches Home by tapping inside the app, the extra entry is removed quietly.
 * The iPhone and Android apps never use this (they have their own Back).
 */

/** Open bottom sheets and windows that Back should close (the newest last). */
const layers: { close: () => void }[] = [];
let changed: () => void = () => {};
/** The app is told when a sheet opens or closes (to update the browser's history). */
export function onLayersChanged(f: () => void) { changed = f; }
export function addBackLayer(close: () => void): () => void {
  const l = { close };
  layers.push(l);
  changed();
  return () => {
    const i = layers.lastIndexOf(l);
    if (i >= 0) layers.splice(i, 1);
    changed();
  };
}
export const openLayers = () => layers.length;
/** Back closes the newest open sheet. */
export function closeTopLayer(): boolean {
  const l = layers.pop();
  if (!l) return false;
  try { l.close(); } catch { /* already closed */ }
  return true;
}

type Hist = {
  pushState: (s: any, t: string, u?: string | null) => void;
  back: () => void;
  state: any;
};
type Win = { history: Hist; addEventListener: (t: string, f: (e: any) => void) => void; removeEventListener: (t: string, f: (e: any) => void) => void };

/**
 * Connects the app to the browser's history.
 * - atHome(): true when nothing is open and the Home tab shows (Back would leave the website).
 * - goBack(): one step back inside the app (returns false if there was nothing to do).
 * Returns: sync() to call after every change in the app, and stop().
 */
export function connectBrowserBack(win: Win, atHome: () => boolean, goBack: () => boolean) {
  let guarded = false; // our extra entry is on top
  let skip = 0; // popstate events we caused ourselves (history.back())
  const MARK = { vmBack: 1 };
  const sync = () => {
    const home = atHome();
    if (!home && !guarded) {
      win.history.pushState(MARK, '');
      guarded = true;
    } else if (home && guarded && win.history.state && win.history.state.vmBack) {
      guarded = false;
      skip++;
      win.history.back();
    }
  };
  const onPop = () => {
    if (skip > 0) { skip--; return; }
    guarded = false; // the browser just removed our entry
    if (!atHome()) goBack();
    // After the app has redrawn: add the entry again if still not on Home.
    setTimeout(sync, 0);
  };
  win.addEventListener('popstate', onPop);
  return { sync, stop: () => win.removeEventListener('popstate', onPop), get guarded() { return guarded; } };
}
