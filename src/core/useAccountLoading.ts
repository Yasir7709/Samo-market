/**
 * true while a logged-in account's data is still loading (server mode). An empty list then shows "Loading…", never
 * "Nothing here yet".
 */
import { isServer } from '../data/mode';
import { useNet } from '../data/server/sync';

export function useAccountLoading(): boolean {
  const n = useNet();
  return isServer() && !!n.me && (n.phase === 'loading' || n.phase === 'starting');
}
