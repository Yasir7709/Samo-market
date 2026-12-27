/**
 * Add or edit a product or service. Required: a name (one language is enough) and a price (or sizes with prices).
 * Everything else is folded under "Add more details". "Add options" builds sizes, choices, extras and things to remove,
 * from ready templates or the store's own saved groups. "Preview as customer" before saving.
 */
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { TextInput } from '../ui/TextBox';
import { useApp, useL } from '../core/ctx';
import { cloneGroup, KIND_HINT, KIND_NAMES, newGroup, NO_RETURN, oid, QUICK_SIZES, TEMPLATES } from '../data/menu';
import { hhmm, repo, staffName } from '../data/repo';
import type { OptGroup, OptKind, Product, Store } from '../data/types';
import { cleanPriceInput, parsePrice, timeLabel } from '../i18n';
import { C, F } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Chip, ChipRow, Field, Header, Screen, SwitchRow, T, Toggle } from '../ui/kit';
import { PhotoGrid } from '../ui/photos';
import { TimeSheet } from './hours';
import { PinGate, useMyStore } from './owner';
import type { ScreenProps } from './registry';
import { PhotoSheet } from './shared';

const KINDS: OptKind[] = ['size', 'choice', 'extra', 'remove'];

/** Small text box for option rows. */
function Mini({ value, onChange, placeholder, rtl, num, flex = 1 }: { value: string; onChange: (s: string) => void; placeholder: string; rtl?: boolean; num?: boolean; flex?: number }) {
  return (
    <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={C.placeholder}
      keyboardType={num ? 'decimal-pad' : 'default'}
      style={{ flex, minWidth: 0, height: 44, borderRadius: 10, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, paddingHorizontal: 10, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) }}
    />
  );
}

function GroupCard({ g, onChange, onRemove, onSave }: { g: OptGroup; onChange: (g: OptGroup) => void; onRemove: () => void; onSave: () => void }) {
  const L = useL();
  const set = (p: Partial<OptGroup>) => onChange({ ...g, ...p });
  const setChoice = (i: number, p: Partial<OptGroup['choices'][number]>) => set({ choices: g.choices.map((c, j) => (j === i ? { ...c, ...p } : c)) });
  const add = (name = { en: '', ar: '' }) => set({ choices: [...g.choices, { id: oid('c'), name, price: 0, available: true }] });
  return (
    <Card style={{ marginTop: 12, borderWidth: 1, borderColor: C.border }}>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T size={16} w="b">{L.tr(KIND_NAMES[g.kind])}</T>
          <T size={12} color={C.sub}>{L.tr(KIND_HINT[g.kind])}</T>
        </View>
        <Pressable accessibilityLabel={L.t('removeGroup')} onPress={onRemove} hitSlop={8}><Icon name="trash" size={20} color={C.brown} /></Pressable>
      </View>
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 10 }}>
        <Mini value={g.name.en} onChange={(t) => set({ name: { ...g.name, en: t } })} placeholder={L.t('groupNameEn')} />
        <Mini value={g.name.ar} onChange={(t) => set({ name: { ...g.name, ar: t } })} placeholder={L.t('groupNameAr')} rtl />
      </View>
      {g.kind === 'choice' ? (
        <View style={{ flexDirection: L.row, gap: 8, marginTop: 10 }}>
          <Chip title={L.t('requiredTag')} selected={!!g.required} onPress={() => set({ required: true })} style={{ flex: 1 }} />
          <Chip title={L.t('optionalTag')} selected={!g.required} onPress={() => set({ required: false })} style={{ flex: 1 }} />
        </View>
      ) : null}
      {g.kind === 'extra' ? (
        <View style={{ marginTop: 10 }}>
          <T size={13} w="s" style={{ marginBottom: 6 }}>{L.t('maxPick')}</T>
          <ChipRow pad={16}>
            {[0, 1, 2, 3, 4, 5].map((n) => <Chip key={n} minW={50} title={n ? String(n) : L.t('noMax')} selected={(g.max ?? 0) === n} onPress={() => set({ max: n || undefined })} />)}
          </ChipRow>
        </View>
      ) : null}
      {g.kind === 'size' ? (
        <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {QUICK_SIZES.filter((q) => !g.choices.some((c) => c.name.en === q.en)).map((q) => <Chip key={q.en} title={`+ ${L.tr(q)}`} onPress={() => add(q)} />)}
        </View>
      ) : null}
      {g.choices.map((c, i) => (
        <View key={c.id} style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border, gap: 8, opacity: c.available ? 1 : 0.55 }}>
          <View style={{ flexDirection: L.row, gap: 8 }}>
            <Mini value={c.name.en} onChange={(t) => setChoice(i, { name: { ...c.name, en: t } })} placeholder={L.t('optNameEn')} />
            <Mini value={c.name.ar} onChange={(t) => setChoice(i, { name: { ...c.name, ar: t } })} placeholder={L.t('optNameAr')} rtl />
          </View>
          <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
            {g.kind !== 'remove' ? (
              <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, width: 130 }}>
                <T size={13} color={C.sub}>{g.kind === 'size' ? L.t('priceShort') : L.t('plusPrice')}</T>
                <Mini value={c.price ? String(c.price) : ''} onChange={(t) => setChoice(i, { price: parsePrice(cleanPriceInput(t)) || 0 })} placeholder="0" num />
              </View>
            ) : null}
            {g.kind === 'size' ? (
              <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, width: 104 }}>
                <T size={13} color={C.sub}>{L.t('sizeStock')}</T>
                <Mini value={c.stock === undefined ? '' : String(c.stock)} onChange={(t) => setChoice(i, { stock: t.trim() ? Number(t.replace(/\D/g, '')) : undefined })} placeholder="∞" num />
              </View>
            ) : null}
            <View style={{ flex: 1 }} />
            <T size={13} color={C.sub}>{L.t('available')}</T>
            <Toggle on={c.available} onChange={(v) => setChoice(i, { available: v })} />
            <Pressable accessibilityLabel={L.t('delete')} onPress={() => set({ choices: g.choices.filter((_, j) => j !== i) })} hitSlop={8}><Icon name="x" size={20} color={C.sub} /></Pressable>
          </View>
        </View>
      ))}
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <Btn small v="soft" title={`+ ${L.t('addAnother')}`} onPress={() => add()} />
        <Btn small v="ghost" title={L.t('saveGroup')} onPress={onSave} />
      </View>
    </Card>
  );
}

export function ProductEdit({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const s = useMyStore();
  const existing = s?.products.find((p) => p.id === params.productId);
  const [p, setP] = useState<Product>(() => existing ?? {
    id: repo.newId('p'), name: { en: '', ar: '' }, description: { en: '', ar: '' }, price: 0, pics: [], kind: params.kind ?? (s?.sells === 'bookings' ? 'service' : 'product'),
    available: true, order: s?.products.length ?? 0, minutes: 30, returnable: false, staffIds: [], options: [],
  });
  const [price, setPrice] = useState(existing ? String(existing.price || '') : '');
  const [sale, setSale] = useState(existing?.salePrice ? String(existing.salePrice) : '');
  const [more, setMore] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [hourPick, setHourPick] = useState<null | 'from' | 'to'>(null);
  if (!s) return null;
  const set = (patch: Partial<Product>) => setP((old) => ({ ...old, ...patch }));
  const groups = p.options ?? [];
  const hasSizes = groups.some((g) => g.kind === 'size' && g.choices.length);
  const draft = (): Product => {
    const sp = parsePrice(sale);
    const name = { en: p.name.en.trim(), ar: p.name.ar.trim() };
    return { ...p, name, price: hasSizes ? Math.min(...groups.find((g) => g.kind === 'size')!.choices.map((c) => c.price || 0)) : parsePrice(price), salePrice: sp > 0 ? sp : undefined, options: groups.filter((g) => g.choices.length) };
  };
  const save = () => {
    const d = draft();
    if (!d.name.en && !d.name.ar) return app.toast(L.t('needName'));
    if (!(d.price > 0)) return app.toast(L.t('needPriceOrSizes'));
    repo.upsertProduct(s.id, d);
    app.toast(L.t('savedChanges'));
    app.pop();
  };
  const setGroup = (i: number, g: OptGroup) => set({ options: groups.map((x, j) => (j === i ? g : x)) });
  const saveGroup = (g: OptGroup) => {
    const list = (s.savedGroups ?? []).filter((x) => !(x.name.en === g.name.en && x.kind === g.kind));
    repo.updateStore(s.id, { savedGroups: [...list, cloneGroup(g)] });
    app.toast(L.t('groupSaved'));
  };
  const templates = TEMPLATES.slice().sort((a, b) => (b.types.includes(s.type) ? 1 : 0) - (a.types.includes(s.type) ? 1 : 0));
  const cats = [...new Set(s.products.map((x) => x.category).filter(Boolean))] as string[];
  return (
    <PinGate>
      <Screen header={<Header title={existing ? L.t('editProduct') : L.t('addProduct')} />} footer={
        <View style={{ flexDirection: L.row, gap: 10 }}>
          {p.kind === 'product' ? <Btn flex v="outline" title={L.t('previewCustomer')} onPress={() => app.push('product', { storeId: s.id, preview: draft() })} /> : null}
          <Btn flex title={L.t('save')} onPress={save} />
        </View>
      }>
        <View style={{ flexDirection: L.row, gap: 10 }}>
          <Chip title={L.t('kindProduct')} selected={p.kind === 'product'} onPress={() => set({ kind: 'product' })} style={{ flex: 1 }} />
          <Chip title={L.t('kindService')} selected={p.kind === 'service'} onPress={() => set({ kind: 'service' })} style={{ flex: 1 }} />
        </View>
        <T size={15} w="s" style={{ marginTop: 16 }}>{L.t('nameOneLang')}</T>
        <Field style={{ marginTop: 8 }} value={p.name.en} onChangeText={(t) => set({ name: { ...p.name, en: t } })} placeholder={L.t('nameEnShort')} dir="ltr" />
        <Field style={{ marginTop: 8 }} value={p.name.ar} onChangeText={(t) => set({ name: { ...p.name, ar: t } })} placeholder={L.t('nameArShort')} dir="rtl" />
        {hasSizes ? (
          <T size={14} color={C.primary} w="s" style={{ marginTop: 12 }}>{L.t('sizesSetPrice')}</T>
        ) : (
          <Field style={{ marginTop: 12 }} label={L.t('priceSar')} value={price} onChangeText={(t) => setPrice(cleanPriceInput(t))} keyboardType="decimal-pad" dir="ltr" suffix={L.t('riyals')} />
        )}
        {p.kind === 'service' ? (
          <>
            <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>{L.t('durationMin')}</T>
            <ChipRow>{[15, 30, 45, 60, 90, 120].map((m) => <Chip key={m} minW={64} title={L.t('minShort', { n: m })} selected={(p.minutes ?? 30) === m} onPress={() => set({ minutes: m })} />)}</ChipRow>
            <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>{L.t('whoCanDo')}</T>
            <ChipRow>
              <Chip title={L.t('everyone')} selected={!p.staffIds?.length} onPress={() => set({ staffIds: [] })} />
              {s.staff.filter((x) => !x.removed).map((x) => <Chip key={x.id} title={staffName(x, L.lang)} selected={!!p.staffIds?.includes(x.id)} onPress={() => set({ staffIds: p.staffIds?.includes(x.id) ? p.staffIds.filter((y) => y !== x.id) : [...(p.staffIds ?? []), x.id] })} />)}
            </ChipRow>
          </>
        ) : (
          <>
            <T size={18} w="b" style={{ marginTop: 22 }}>{L.t('addOptions')}</T>
            {groups.map((g, i) => <GroupCard key={g.id} g={g} onChange={(x) => setGroup(i, x)} onRemove={() => set({ options: groups.filter((_, j) => j !== i) })} onSave={() => saveGroup(g)} />)}
            <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {KINDS.filter((k) => k !== 'size' || !groups.some((g) => g.kind === 'size')).map((k) => <Btn key={k} small v="outline" title={`+ ${L.tr(KIND_NAMES[k])}`} onPress={() => set({ options: [...groups, newGroup(k)] })} />)}
            </View>
            <T size={14} w="s" style={{ marginTop: 14, marginBottom: 6 }}>{L.t('readyTemplates')}</T>
            <ChipRow>{templates.map((t) => <Chip key={t.id} title={L.tr(t.name)} onPress={() => set({ options: [...groups.filter((g) => !(g.kind === 'size' && t.groups().some((x) => x.kind === 'size'))), ...t.groups()] })} />)}</ChipRow>
            {s.savedGroups?.length ? (
              <>
                <T size={14} w="s" style={{ marginTop: 12, marginBottom: 6 }}>{L.t('savedGroupsLbl')}</T>
                <ChipRow>{s.savedGroups.map((g) => <Chip key={g.id} title={`${L.tr(g.name)} (${g.choices.length})`} onPress={() => set({ options: [...groups, cloneGroup(g)] })} />)}</ChipRow>
              </>
            ) : null}
          </>
        )}
        <T size={15} w="s" style={{ marginTop: 22, marginBottom: 8 }}>{L.t('photosUpTo10')}</T>
        <PhotoGrid pics={p.pics} onChange={(pics) => set({ pics })} max={10} onAdd={() => setPhotoOpen(true)} size={92} />
        <Pressable onPress={() => setMore(!more)} style={{ flexDirection: L.row, alignItems: 'center', gap: 10, marginTop: 18, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: C.card, borderRadius: 12 }}>
          <View style={{ flex: 1 }}><T size={16} w="b">{more ? L.t('hideDetails') : L.t('addMoreDetails')}</T></View>
          <View style={{ transform: [{ rotate: more ? '180deg' : '0deg' }] }}><Icon name="down" /></View>
        </Pressable>
        {more ? <MoreDetails p={p} set={set} sale={sale} setSale={setSale} cats={cats} store={s} onHours={setHourPick} /> : null}
        <View style={{ marginTop: 14 }}><SwitchRow title={L.t('available')} on={p.available} onChange={(v) => set({ available: v })} /></View>
        <PhotoSheet store visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => set({ pics: [...p.pics, ...ps].slice(0, 10) })} max={10 - p.pics.length} />
        <TimeSheet open={!!hourPick} title={hourPick === 'from' ? L.t('fromLbl') : L.t('toLbl')} value={hourPick === 'to' ? p.sellHours?.to ?? 1320 : p.sellHours?.from ?? 360} onClose={() => setHourPick(null)} onPick={(m) => set({ sellHours: hourPick === 'from' ? { from: m, to: p.sellHours?.to ?? Math.min(1440, m + 360) } : { from: p.sellHours?.from ?? 360, to: m } })} />
      </Screen>
    </PinGate>
  );
}

function MoreDetails({ p, set, sale, setSale, cats, store, onHours }: { p: Product; set: (x: Partial<Product>) => void; sale: string; setSale: (s: string) => void; cats: string[]; store: Store; onHours: (k: 'from' | 'to') => void }) {
  const L = useL();
  const [newCat, setNewCat] = useState('');
  const l10 = (v: Product['ingredients']) => v ?? { en: '', ar: '' };
  void store;
  return (
    <View>
      <Field style={{ marginTop: 12 }} label={L.t('descEn')} value={p.description.en} onChangeText={(t) => set({ description: { ...p.description, en: t } })} multiline dir="ltr" />
      <Field style={{ marginTop: 10 }} label={L.t('descAr')} value={p.description.ar} onChangeText={(t) => set({ description: { ...p.description, ar: t } })} multiline dir="rtl" />
      <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>{L.t('category')}</T>
      <ChipRow>{cats.map((c) => <Chip key={c} title={c} selected={p.category === c} onPress={() => set({ category: p.category === c ? undefined : c })} />)}</ChipRow>
      <View style={{ flexDirection: L.row, gap: 8, marginTop: 8, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><Field value={newCat} onChangeText={setNewCat} placeholder={`+ ${L.t('category')}`} /></View>
        <Btn small v="soft" title={L.t('save')} disabled={!newCat.trim()} onPress={() => { set({ category: newCat.trim() }); setNewCat(''); }} />
      </View>
      {p.kind === 'product' ? (
        <>
          <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>{L.t('prepTime')}</T>
          <ChipRow>{[0, 5, 10, 15, 20, 30, 45, 60, 120].map((m) => <Chip key={m} minW={56} title={m ? L.t('minShort', { n: m }) : '—'} selected={(p.prepMinutes ?? 0) === m} onPress={() => set({ prepMinutes: m || undefined })} />)}</ChipRow>
          <View style={{ flexDirection: L.row, gap: 10, marginTop: 12 }}>
            <Field style={{ flex: 1 }} label={L.t('stockOptional')} value={p.stock === undefined ? '' : String(p.stock)} onChangeText={(t) => set({ stock: t.trim() ? Number(t.replace(/\D/g, '')) : undefined })} keyboardType="number-pad" dir="ltr" />
            <Field style={{ flex: 1 }} label={L.t('caloriesLbl')} value={p.calories ? String(p.calories) : ''} onChangeText={(t) => set({ calories: Number(t.replace(/\D/g, '')) || undefined })} keyboardType="number-pad" dir="ltr" />
          </View>
          <Field style={{ marginTop: 12 }} label={L.t('ingredientsEn')} value={l10(p.ingredients).en} onChangeText={(t) => set({ ingredients: { ...l10(p.ingredients), en: t } })} dir="ltr" />
          <Field style={{ marginTop: 10 }} label={L.t('ingredientsAr')} value={l10(p.ingredients).ar} onChangeText={(t) => set({ ingredients: { ...l10(p.ingredients), ar: t } })} dir="rtl" />
          <Field style={{ marginTop: 10 }} label={L.t('allergyEn')} value={l10(p.allergy).en} onChangeText={(t) => set({ allergy: { ...l10(p.allergy), en: t } })} dir="ltr" />
          <Field style={{ marginTop: 10 }} label={L.t('allergyAr')} value={l10(p.allergy).ar} onChangeText={(t) => set({ allergy: { ...l10(p.allergy), ar: t } })} dir="rtl" />
          <T size={15} w="s" style={{ marginTop: 14, marginBottom: 8 }}>{L.t('sellHoursLbl')}</T>
          <View style={{ flexDirection: L.row, gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Chip title={L.t('allDayLbl')} selected={!p.sellHours} onPress={() => set({ sellHours: undefined })} />
            <Chip title={p.sellHours ? timeLabel(hhmm(p.sellHours.from % 1440), L.lang) : L.t('fromLbl')} selected={!!p.sellHours} onPress={() => onHours('from')} />
            <T color={C.sub}>–</T>
            <Chip title={p.sellHours ? timeLabel(hhmm(p.sellHours.to % 1440), L.lang) : L.t('toLbl')} selected={!!p.sellHours} onPress={() => onHours('to')} />
          </View>
          <View style={{ marginTop: 12 }}><SwitchRow title={L.t('canReturnLbl')} on={!p.noReturn} onChange={(v) => set({ noReturn: v ? undefined : 'food', returnable: v })} /></View>
          {p.noReturn ? (
            <>
              <T size={14} w="s" style={{ marginBottom: 8 }}>{L.t('noReturnPick')}</T>
              <View style={{ gap: 8 }}>
                {NO_RETURN.map((r) => <Chip key={r.id} title={L.tr(r.name)} selected={p.noReturn === r.id} onPress={() => set({ noReturn: r.id, returnable: false })} />)}
              </View>
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
