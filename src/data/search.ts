/**
 * The Home list and search, 20 posts at a time.
 * Demo mode: searched on the phone. Server mode: searched on the server (same spelling rules,
 * both languages, small spelling mistakes, every filter), with pull to refresh and the next 20 on scroll.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeDigits } from '../i18n';
import { state } from './core';
import { expand, Filters, searchItems } from './market';
import { isServer } from './mode';
import { useDB } from './api';
import type { Item } from './types';
import { errorKind, sb } from './server/client';
import { net, visitorPosts, withPostRows, type ErrKind } from './server/sync';

const PAGE = 20;

export type SearchState = {
  items: Item[];
  loading: boolean; // first page
  more: boolean; // next page loading
  refreshing: boolean;
  error: ErrKind | null;
  hasMore: boolean;
  loadMore: () => void;
  refresh: () => void;
};

/** Search groups for the server: each word with its meaning in the other language. */
export const groupsFor = (q: string) => expand(q).filter((g) => g.length);

export function usePostSearch(f: Filters, viewer: string | null, enabled = true): SearchState {
  const db = useDB();
  const server = isServer();
  const [ids, setIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(server);
  const [more, setMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<ErrKind | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const key = JSON.stringify(f);
  const run = useRef(0);

  // The person this list is for: after logging in or out the list is loaded again for the new person, and an answer
  // that started for the earlier person is ignored (never shown, never kept).
  const fetchPage = useCallback(async (offset: number, mode: 'first' | 'more' | 'refresh') => {
    const my = ++run.current;
    const forViewer = viewer;
    const stale = () => my !== run.current || (net().me ?? null) !== (forViewer ?? null);
    if (mode === 'first') setLoading(true);
    if (mode === 'more') setMore(true);
    if (mode === 'refresh') setRefreshing(true);
    try {
      const min = Number(normalizeDigits(f.min)) || null;
      const max = Number(normalizeDigits(f.max)) || null;
      let rows: any[];
      if (!viewer) {
        // Visitors (not logged in): only the safe fields of visible posts.
        rows = await visitorPosts({ p_groups: groupsFor(f.q), p_cat: f.cat || null, p_min: min, p_max: max, p_cond: f.cond || null, p_area: f.area || null, p_sort: f.sort, p_limit: PAGE, p_offset: offset });
      } else {
        const { data, error: e } = await sb().rpc('search_posts', {
          p_groups: groupsFor(f.q), p_cat: f.cat || null, p_min: min, p_max: max, p_cond: f.cond || null, p_area: f.area || null,
          p_days: f.days || null, p_leaving: f.leaving, p_photos: f.photos, p_sort: f.sort, p_limit: PAGE, p_offset: offset,
        });
        if (e) throw e;
        rows = (data ?? []) as any[];
        if (stale()) return;
        await withPostRows(rows);
      }
      if (stale()) return;
      setIds((old) => (offset === 0 ? rows.map((r) => r.id) : [...old, ...rows.map((r) => r.id).filter((id) => !old.includes(id))]));
      setHasMore(rows.length === PAGE);
      setError(null);
    } catch (e) {
      if (!stale()) setError(errorKind(e));
    } finally {
      if (my === run.current) {
        setLoading(false);
        setMore(false);
        setRefreshing(false);
      }
    }
  }, [key, viewer]);

  useEffect(() => {
    if (!server || !enabled) return;
    setIds([]);
    setHasMore(true);
    fetchPage(0, 'first');
  }, [key, server, enabled, viewer]);

  // Demo: everything is on the phone; show 20 more each time the list end is reached.
  useEffect(() => setLimit(PAGE), [key]);
  if (!server) {
    const all = searchItems(db, f, viewer);
    return {
      items: all.slice(0, limit), loading: false, more: false, refreshing: false, error: null, hasMore: all.length > limit,
      loadMore: () => setLimit((n) => n + PAGE), refresh: () => setLimit(PAGE),
    };
  }
  const blocked = db.users.find((u) => u.id === viewer)?.blocked ?? [];
  const items = ids
    .map((id) => db.items.find((x) => x.id === id))
    .filter((x): x is Item => !!x && (x.status === 'active' || x.status === 'hold') && !x.hidden && !blocked.includes(x.sellerId));
  return {
    items, loading, more, refreshing, error, hasMore,
    loadMore: () => { if (!loading && !more && hasMore && !error) fetchPage(ids.length, 'more'); },
    refresh: () => fetchPage(0, 'refresh'),
  };
}

/** Posts loaded so far (for suggestions while typing). */
export const loadedItems = () => state.db.items;
