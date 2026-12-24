/**
 * Customer product page: large photo, name, description, sizes as big buttons with prices, choices, extras,
 * things to remove, a note, quantity and "Add to order, SAR __" with a live total. Only the parts the store filled in.
 * A missing required choice scrolls to it with a clear message. Also used for the store's "Preview as customer".
 */
import { clockNow } from '../core/clock';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp, useL } from '../core/ctx';
import { cart, defaultPicks, listPriceOf, missingGroup, NO_RETURN, Picks, soldNow, stockLeft, unitPriceOf, useCart } from '../data/menu';
import { activeSale } from '../data/discounts';
import { hhmm, storeAccepting, useDB } from '../data/repo';
import type { OptGroup, Product } from '../data/types';
import { dayKey, round2, timeLabel } from '../i18n';
import { C, PAD } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Field, IconBtn, Label, Pic, Screen, Stepper, T } from '../ui/kit';
import { TText } from './bits';
import type { ScreenProps } from './registry';

export function ProductPage({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const insets = useSafeAreaInsets();
  const s = db.stores.find((x) => x.id === params.storeId);
  const lines = useCart(params.storeId);
  const editing = params.editKey ? lines.find((x) => x.key === params.editKey) : undefined;
  const p: Product | undefined = params.preview ?? s?.products.find((x) => x.id === params.productId);
  const [picks, setPicks] = useState<Picks>(() => (editing ? editing.picks : p ? defaultPicks(p) : {}));
  const [note, setNote] = useState(editing?.note ?? '');
  const [qty, setQty] = useState(editing?.qty ?? 1);
  const [missing, setMissing] = useState<string | null>(null);
  const sv = useRef<ScrollView>(null);
  const ys = useRef<Record<string, number>>({});
  if (!s || !p) return null;
  const preview = !!params.preview;
  const groups = (p.options ?? []).filter((g) => g.choices.some((c) => c.available));
  const unit = unitPriceOf(p, picks);
  const list = listPriceOf(p, picks);
  const sale = activeSale(p);
  const disc = sale ? s.discounts?.find((x) => x.id === sale.id) : undefined;
  const total = round2(unit * qty);
  // Stock: what is left minus what is already in my cart (other lines of the same product / size).
  const sz = (p.options ?? []).find((g) => g.kind === 'size');
  const sizeId = sz ? picks[sz.id]?.[0] : undefined;
  const inCart = lines.filter((l) => l.productId === p.id && l.key !== editing?.key && (!sizeId || !sz || l.picks[sz.id]?.[0] === sizeId)).reduce((a, l) => a + l.qty, 0);
  const left = Math.max(0, stockLeft(p, sizeId) - inCart);
  const soldOut = p.soldOutToday === dayKey(clockNow()) || left <= 0 || !soldNow(p);
  const canAdd = preview || (storeAccepting(s) && s.ownerId !== app.session.userId && !soldOut && p.available);
  const toggle = (g: OptGroup, id: string) => {
    const cur = picks[g.id] ?? [];
    let next: string[];
    if (g.kind === 'size' || g.kind === 'choice') next = cur[0] === id && g.kind === 'choice' && !g.required ? [] : [id];
    else if (cur.includes(id)) next = cur.filter((x) => x !== id);
    else if (g.kind === 'extra' && g.max && cur.length >= g.max) return app.toast(L.t('pickUpTo', { n: g.max }));
    else next = [...cur, id];
    setPicks({ ...picks, [g.id]: next });
    if (missing === g.id) setMissing(null);
  };
  const add = () => {
    const miss = missingGroup(p, picks);
    if (miss) {
      setMissing(miss.id);
      sv.current?.scrollTo({ y: Math.max(0, (ys.current[miss.id] ?? 0) - 80), animated: true });
      return app.toast(L.t('pleaseChoose', { g: L.tr(miss.name) }));
    }
    if (preview) return app.toast(L.t('previewTitle'));
    if (qty > left) return app.toast(left <= 0 ? L.t('soldOutWord') : L.t('onlyLeft', { n: left }));
    cart.add(s.id, { productId: p.id, qty, picks, note: note.trim() || undefined }, editing?.key);
    app.toast(editing ? L.t('savedChanges') : L.t('addedToOrder'));
    app.pop();
  };
  const hint = (g: OptGroup) => (g.kind === 'size' || (g.kind === 'choice' && g.required) ? L.t('requiredTag') : g.kind === 'choice' ? `${L.t('optionalTag')} · ${L.t('pickOne')}` : g.kind === 'extra' && g.max ? L.t('pickUpTo', { n: g.max }) : L.t('pickAny'));
  return (
    <Screen
      pad={false}
      top={false}
      refScroll={sv}
      footer={
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12 }}>
          <View style={{ alignItems: 'center' }}>
            <Stepper value={Math.min(qty, Math.max(1, left))} onChange={setQty} min={1} max={Number.isFinite(left) ? Math.max(1, left) : 50} />
            {Number.isFinite(left) ? <T size={12} w="s" color={left <= 0 ? C.brown : C.sub}>{left <= 0 ? L.t('soldOutWord') : L.t('onlyLeft', { n: left })}</T> : null}
          </View>
          <Btn flex title={soldOut && !preview ? L.t('soldOutToday') : L.t(editing ? 'updateLine' : 'addToOrder', { p: L.m(total) })} disabled={!canAdd} onPress={add} />
        </View>
      }
    >
      <View>
        <Pressable onPress={() => app.viewPhotos(p.pics)}>
          <Pic pic={p.pics[0]} w="100%" h={260 + insets.top} />
        </Pressable>
        <IconBtn name="back" label={L.t('back')} onPress={app.pop} style={{ position: 'absolute', top: insets.top + 14, [L.start]: 16 } as any} />
        {preview ? <Label text={L.t('previewTitle')} style={{ position: 'absolute', top: insets.top + 22, [L.end]: 16 } as any} /> : null}
      </View>
      <View style={{ paddingHorizontal: PAD, paddingTop: 16 }}>
        <TText l={p.name} store size={24} w="b" />
        <T size={18} w="b" color={C.primary} style={{ marginTop: 2 }}>
          {L.m(unit)}{list !== unit ? '  ' : ''}
          {list !== unit ? <T size={15} color={C.sub} style={{ textDecorationLine: 'line-through' }}>{L.m(list)}</T> : null}
        </T>
        {sale && disc ? (
          <Pressable onPress={() => disc.licence.photo && app.viewPhotos([disc.licence.photo])} hitSlop={6}>
            <T size={13} w="s" color={C.primary}>{`${L.t('seeLicence')} · ${L.t('licenceValid', { n: disc.licence.number, a: disc.licence.from, b: disc.licence.to })}`}</T>
          </Pressable>
        ) : null}
        {p.description.en || p.description.ar ? <View style={{ marginTop: 6 }}><TText l={p.description} store size={15} color={C.sub} lh={23} /></View> : null}
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 12, marginTop: 6 }}>
          {p.calories ? <T size={13} color={C.sub}>{L.t('kcal', { n: p.calories })}</T> : null}
          {p.prepMinutes ? <T size={13} color={C.sub}>{L.t('minShort', { n: p.prepMinutes })}</T> : null}
          {p.sellHours ? <T size={13} color={C.sub}>{L.t('soldBetween', { a: timeLabel(hhmm(p.sellHours.from % 1440), L.lang), b: timeLabel(hhmm(p.sellHours.to % 1440), L.lang) })}</T> : null}
        </View>
        {p.ingredients?.en || p.ingredients?.ar ? <View style={{ marginTop: 8 }}><T size={13} w="s">{L.t('ingredientsLbl')}</T><TText l={p.ingredients} store size={13} color={C.sub} /></View> : null}
        {p.allergy?.en || p.allergy?.ar ? <View style={{ marginTop: 6, backgroundColor: C.notice, borderRadius: 8, padding: 8 }}><T size={13} w="s" color={C.brown}>{L.t('allergyLbl')}</T><TText l={p.allergy} store size={13} /></View> : null}
        {p.kind === 'product' && p.noReturn ? <T size={12} color={C.sub} style={{ marginTop: 6 }}>{L.t('notReturnable', { r: L.tr(NO_RETURN.find((x) => x.id === p.noReturn)?.name) })}</T> : null}

        {groups.map((g) => {
          const on = picks[g.id] ?? [];
          const big = g.kind === 'size';
          return (
            <View key={g.id} onLayout={(e) => { ys.current[g.id] = e.nativeEvent.layout.y + 260; }} style={{ marginTop: 22, padding: missing === g.id ? 10 : 0, borderRadius: 12, borderWidth: missing === g.id ? 1.5 : 0, borderColor: C.brown, backgroundColor: missing === g.id ? '#F8EDE6' : 'transparent' }}>
              <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <View style={{ flex: 1 }}><T size={18} w="b">{L.tr(g.name)}</T></View>
                <View style={{ backgroundColor: g.kind === 'size' || g.required ? C.selBg : C.tab, borderRadius: 8, paddingHorizontal: 8 }}>
                  <T size={12} w="s" color={g.kind === 'size' || g.required ? C.primary : C.sub}>{hint(g)}</T>
                </View>
              </View>
              {missing === g.id ? <T size={14} w="s" color={C.brown} style={{ marginBottom: 8 }}>{L.t('pleaseChoose', { g: L.tr(g.name) })}</T> : null}
              <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 10 }}>
                {g.choices.filter((c) => c.available).map((c) => {
                  const sel = on.includes(c.id);
                  const price = g.kind === 'size' ? L.m(c.price) : g.kind === 'remove' || !c.price ? '' : `+ ${L.m(c.price)}`;
                  return (
                    <Pressable
                      key={c.id}
                      accessibilityRole={g.kind === 'extra' || g.kind === 'remove' ? 'checkbox' : 'radio'}
                      accessibilityState={{ checked: sel }}
                      onPress={() => toggle(g, c.id)}
                      style={{ minWidth: big ? '30%' : undefined, flexGrow: big ? 1 : 0, minHeight: big ? 64 : 48, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, borderWidth: sel ? 2 : 1, borderColor: sel ? C.primary : C.border, backgroundColor: sel ? C.selBg : C.card, alignItems: 'center', justifyContent: 'center', flexDirection: big ? 'column' : L.row, gap: big ? 0 : 6 }}
                    >
                      {!big && sel ? <Icon name="check" size={16} color={C.primary} stroke={2.6} /> : null}
                      <T size={big ? 16 : 15} w={sel ? 'b' : 's'} center>{L.tr(c.name)}</T>
                      {price ? <T size={13} color={sel ? C.primary : C.sub} center>{price}</T> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          );
        })}
        <Field style={{ marginTop: 22 }} label={L.t('noteLbl')} value={note} onChangeText={setNote} placeholder={L.t('notePh')} multiline maxLength={140} />
      </View>
    </Screen>
  );
}
