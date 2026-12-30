/**
 * The whole post, as buyers see it: all photos (slide, tap to open), price, title, condition, "What is wrong with it?",
 * category, area, description and when it was posted. Used right after posting and on "Manage post".
 */
import React, { useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, ScrollView, View } from 'react-native';
import { WebPagerArrows } from '../ui/WebPager';
import { useApp, useL } from '../core/ctx';
import { catOf, condOf } from '../data/market';
import { useDB } from '../data/repo';
import type { Item } from '../data/types';
import { ago, areaName } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Pic, T } from '../ui/kit';
import { TText } from './bits';

export function PostBody({ it, price }: { it: Item; price?: number }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [w, setW] = useState(0);
  const [page, setPage] = useState(0);
  const photos = it.photos.length ? it.photos : [''];
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, w)));
  const cond = condOf(it.condition);
  const pager = useRef<ScrollView>(null);
  return (
    <View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ borderRadius: 12, overflow: 'hidden' }}>
        {w ? (
          <ScrollView ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScroll} onScrollEndDrag={onScroll} onScroll={Platform.OS === 'web' ? onScroll : undefined} scrollEventThrottle={16}>
            {photos.map((p, i) => (
              <Pressable key={i} onPress={() => app.viewPhotos(it.photos, i)}>
                <Pic pic={p} w={w} h={Math.round(w * 0.75)} />
              </Pressable>
            ))}
          </ScrollView>
        ) : <View style={{ height: 240, backgroundColor: C.tab }} />}
        <WebPagerArrows count={photos.length} page={page} width={w} scrollRef={pager} onPage={setPage} labels={{ prev: L.t('webPrevPhoto'), next: L.t('webNextPhoto') }} />
        {photos.length > 1 ? (
          <View style={{ position: 'absolute', bottom: 10, [L.end]: 10, backgroundColor: C.label, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 2 } as any}>
            <T size={13} w="b" color={C.white} center>{`${page + 1} / ${photos.length}`}</T>
          </View>
        ) : null}
      </View>
      <View style={{ flexDirection: L.row, alignItems: 'baseline', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <T size={24} w="b" color={C.primary}>{L.m(price ?? it.price)}</T>
        {it.prevPrice && price === undefined ? <T size={15} color={C.sub} style={{ textDecorationLine: 'line-through' }}>{L.m(it.prevPrice)}</T> : null}
      </View>
      <TText t={it.title} size={20} w="s" />
      <View style={{ marginTop: 8, alignSelf: L.rtl ? 'flex-end' : 'flex-start', backgroundColor: cond.needsIssue ? C.errBg : C.selBg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
        <T size={14} w="b" color={cond.needsIssue ? C.brown : C.primary}>{`${L.tr(cond.name)} · ${L.tr(cond.sub)}`}</T>
      </View>
      {it.issue ? <T size={14} color={C.brown} style={{ marginTop: 6 }}>{`${L.t('mWhatWrong')} ${it.issue}`}</T> : null}
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, marginTop: 8 }}>
        <Icon name="pin" size={16} color={C.sub} />
        <T size={14} color={C.sub} style={{ flexShrink: 1 }}>{`${areaName(it.area, L.lang)} · ${L.tr(catOf(db, it.category).name)}`}</T>
      </View>
      {(it.description.en ?? it.description.ar ?? '').trim() ? <View style={{ marginTop: 12 }}><TText t={it.description} size={16} lh={26} /></View> : null}
      <T size={13} color={C.sub} style={{ marginTop: 8 }}>{L.t('pPostedAgo', { t: ago(it.createdAt, L.lang) })}</T>
    </View>
  );
}
