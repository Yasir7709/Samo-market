/**
 * Admin additions for the App Store version: space used on the free plan (warning at 70%), "I didn't buy this" requests
 * after the seller already rated (Remove the buyer and ratings / Keep), and the list of offensive words.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { isServer } from '../data/mode';
import { sb } from '../data/server/client';
import { postsWithWord, setWordList, wordList } from '../data/offensive';
import { marketRepo } from '../data/market';
import { repo } from '../data/repo';
import { dateLabel } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Empty, Field, Header, Screen, T } from '../ui/kit';
import type { ScreenProps } from './registry';
import { joinIso } from '../data/alerts';

const mb = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : `${Math.round(b / 1048576)} MB`);

/** Dashboard card: database size and photo storage (free plan: 500 MB and 1 GB), warning at 70%. */
export function UsageCard() {
  const L = useL();
  const [u, setU] = useState<{ db_bytes: number; db_limit: number; files_bytes: number; files_limit: number } | null>(null);
  useEffect(() => {
    if (!isServer()) { setU({ db_bytes: 42 * 1048576, db_limit: 524288000, files_bytes: 180 * 1048576, files_limit: 1073741824 }); return; }
    Promise.resolve(sb().rpc('admin_usage')).then(({ data }) => data && setU(data as any), () => {});
  }, []);
  if (!u) return null;
  const pd = u.db_bytes / u.db_limit, pf = u.files_bytes / u.files_limit;
  const bar = (p: number) => (
    <View style={{ height: 8, borderRadius: 4, backgroundColor: C.tab, overflow: 'hidden', marginTop: 4 }}>
      <View style={{ height: 8, width: `${Math.min(100, Math.round(p * 100))}%`, backgroundColor: p >= 0.7 ? C.brown : C.btn }} />
    </View>
  );
  return (
    <Card style={{ marginTop: 12, gap: 8 }}>
      <T size={16} w="b">{L.t('adUsage')}</T>
      <View><T size={14}>{L.t('adUsageDb', { u: mb(u.db_bytes), l: mb(u.db_limit) })}</T>{bar(pd)}</View>
      <View><T size={14}>{L.t('adUsageFiles', { u: mb(u.files_bytes), l: mb(u.files_limit) })}</T>{bar(pf)}</View>
      {pd >= 0.7 || pf >= 0.7 ? <T size={13} w="s" color={C.brown}>{L.t('adUsageWarn')}</T> : null}
    </Card>
  );
}

/** "I didn't buy this" after the seller already rated: Admin decides. Both people are told the result. */
export function AdminDeny(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [list, setList] = useState<any[] | null>(null);
  const load = () => {
    if (!isServer()) return setList([]);
    Promise.resolve(sb().rpc('admin_deny_requests')).then(({ data }) => setList((data ?? []) as any[]), () => setList([]));
  };
  useEffect(load, []);
  const decide = async (saleId: string, remove: boolean) => {
    const { data } = await sb().rpc('admin_decide_deny', { p_sale: saleId, p_remove: remove });
    app.toast(L.t(data === 'ok' ? 'savedChanges' : 'eOther'));
    load();
  };
  return (
    <Screen header={<Header title={L.t('adDenyTitle')} sub={L.t('admin')} />}>
      {!list ? <ActivityIndicator color={C.primary} /> : list.length ? list.map((x) => (
        <Card key={x.sale_id} style={{ marginBottom: 10, gap: 8 }}>
          <T size={15} w="s" auto>{L.t('adDenyText', { t: x.post_title })}</T>
          <T size={13} color={C.sub}>{`${joinIso(repo.user(x.buyer_id)?.name)} → ${joinIso(repo.user(x.seller_id)?.name)} · ${joinIso(dateLabel(new Date(x.requested_at).getTime(), L.lang))}`}</T>
          <View style={{ flexDirection: L.row, gap: 8 }}>
            <Btn flex small v="outline" title={L.t('adDenyKeep')} onPress={() => decide(x.sale_id, false)} />
            <Btn flex small v="danger" title={L.t('adDenyRemove')} onPress={() => decide(x.sale_id, true)} />
          </View>
        </Card>
      )) : <Empty text={L.t('adDenyNone')} />}
    </Screen>
  );
}

/** The offensive words list (Admin can add and remove). */
export function AdminWords({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const [list, setList] = useState<string[]>(wordList());
  const [w, setW] = useState('');
  // After adding a word: the visible posts that already have it (Admin decides which to hide).
  const [found, setFound] = useState<{ word: string; posts: { id: string; title: string; status: string }[] } | null>(null);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const findPosts = async (x: string) => {
    if (isServer()) {
      const { data, error } = await sb().rpc('admin_posts_with_word', { p_word: x });
      if (error) return setFound(null);
      setFound({ word: x, posts: ((data ?? []) as any[]).map((p) => ({ id: p.id, title: p.title, status: p.status })) });
    } else {
      const items = postsWithWord(repo.get().items, x);
      setFound({ word: x, posts: items.map((it) => ({ id: it.id, title: it.title[L.lang] ?? it.title.en ?? it.title.ar ?? '', status: it.status })) });
    }
    setHiddenIds([]);
  };
  const hide = async (id: string, title: string) => {
    if (!(await app.confirm({ title: L.t('hHidePost'), text: title, yes: L.t('wHide') }))) return;
    marketRepo.adminHidePost(app.session.userId!, id, true, 'not_allowed', L.t('wHideMsg'), '');
    setHiddenIds((l) => [...l, id]);
  };
  const load = () => {
    if (!isServer()) return;
    Promise.resolve(sb().from('blocked_words').select('word').order('word')).then(({ data }) => { const l = (data ?? []).map((x: any) => x.word); setList(l); setWordList(l); }, () => {});
  };
  useEffect(load, []);
  // Web preview only (for pictures): ?screen=adminWords&found=sofa shows the list for that word.
  useEffect(() => { if (params?.found) findPosts(String(params.found)); }, []);
  const add = async () => {
    const x = w.trim().toLowerCase();
    if (x.length < 2) return;
    if (isServer()) { const { error } = await sb().from('blocked_words').insert({ word: x }); if (error) return app.toast(L.t('eOther')); }
    else setList((l) => [...new Set([...l, x])]);
    setW('');
    load();
    findPosts(x);
  };
  const remove = async (x: string) => {
    if (isServer()) await sb().from('blocked_words').delete().eq('word', x);
    setList((l) => l.filter((y) => y !== x));
    load();
  };
  return (
    <Screen header={<Header title={L.t('wAdminTitle')} sub={L.t('admin')} />}>
      <T size={14} color={C.sub} lh={21}>{L.t('wAdminHint')}</T>
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 12, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Field label={L.t('wNew')} value={w} onChangeText={setW} maxLength={60} /></View>
        <Btn small title={L.t('wAdd')} disabled={w.trim().length < 2} onPress={add} />
      </View>
      {found ? (
        <Card style={{ marginTop: 14, gap: 8 }}>
          <T size={16} w="b" auto>{L.t(found.posts.length ? 'wFoundTitle' : 'wFoundNone', { w: found.word })}</T>
          {found.posts.length ? <T size={13} color={C.sub} lh={19}>{L.t('wFoundHint')}</T> : null}
          {found.posts.map((p) => (
            <View key={p.id} style={{ flexDirection: L.row, alignItems: 'center', gap: 8, paddingVertical: 6, borderTopWidth: 1, borderTopColor: C.border }}>
              <Pressable style={{ flex: 1 }} onPress={() => app.push('item', { itemId: p.id })}>
                <T size={15} w="s" auto>{p.title}</T>
                <T size={12} color={C.sub}>{L.t(p.status === 'hold' ? 'onHold' : 'active')}</T>
              </Pressable>
              {hiddenIds.includes(p.id) ? <T size={13} w="s" color={C.sub}>{L.t('wHiddenDone')}</T>
                : <Btn small v="danger" title={L.t('wHide')} onPress={() => hide(p.id, p.title)} />}
            </View>
          ))}
        </Card>
      ) : null}
      <View style={{ marginTop: 14 }}>
        {list.map((x) => (
          <View key={x} style={{ flexDirection: L.row, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <View style={{ flex: 1 }}><T size={15} auto>{x}</T></View>
            <Pressable hitSlop={8} onPress={() => remove(x)} accessibilityLabel={L.t('remove')}><Icon name="trash" color={C.brown} /></Pressable>
          </View>
        ))}
      </View>
    </Screen>
  );
}
