import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { balanceOf, dueInfo, repo, useDB } from '../data/repo';
import type { AreaId, Condition, ItemCategory, LedgerEntry, PayMethod, Sale } from '../data/types';
import { ago, areaName, cleanPriceInput, countdown, CONDITIONS, dateLabel, PAY_NAMES, parsePrice, round2, tr } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Avatar, Btn, Card, Chip, ChipRow, Empty, Field, Gap, Header, KV, LinkBtn, Notice, Pic, Screen, SelectField, Sheet, SwitchRow, T, useInterval } from '../ui/kit';
import { useTitle } from './bits';
import { CATS } from './home';
import type { ScreenProps } from './registry';
import { AreaSheet, BALANCE_METHODS, ItemRow, PayMethods, PhotoSheet, statusLabel } from './shared';

const feeOf = (price: number, rate: number) => (isNaN(price) || price <= 0 ? 0 : round2((price * rate) / 100));
const titleOf = (t: any, lang: 'en' | 'ar') => t?.[lang] ?? t?.en ?? t?.ar ?? '';

export function FeeLine({ price }: { price: number }) {
  const L = useL();
  const db = useDB();
  const [info, setInfo] = useState(false);
  const rate = db.settings.sellFee;
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T size={14} color={C.sub}>{L.t('feeLine', { r: L.pct(rate), p: L.m(feeOf(price, rate)) })}</T>
        </View>
        <Pressable accessibilityLabel="info" onPress={() => setInfo(!info)} hitSlop={10} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: info ? C.primary : C.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="info" size={18} color={C.white} stroke={2.6} />
        </Pressable>
      </View>
      {info ? <View style={{ backgroundColor: C.notice, borderRadius: 10, padding: 12, marginTop: 8 }}><T size={14} lh={22}>{L.t('feeInfo')}</T></View> : null}
    </View>
  );
}

export function PayBalanceSheet({ visible, onClose, onPaid }: { visible: boolean; onClose: () => void; onPaid?: () => void }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [method, setMethod] = useState<PayMethod>('apple');
  const me = app.session.userId!;
  const amount = balanceOf(db, me);
  const pay = async () => {
    onClose();
    const ok = await app.pay({ amount, method, label: L.t('balanceTitle') });
    if (!ok) return;
    repo.payBalance(me, method);
    app.toast(L.t('balancePaidThanks'));
    onPaid?.();
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T size={22} w="b">{L.t('payWithTitle')}</T>
      <View style={{ marginTop: 14 }}><PayMethods value={method} onChange={setMethod} methods={BALANCE_METHODS} /></View>
      <Btn title={L.t('payX', { p: L.m(amount) })} onPress={pay} style={{ marginTop: 18 }} disabled={amount <= 0} />
    </Sheet>
  );
}
(PayBalanceSheet as any).isSheet = true;

export function PostEdit({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const editing = params.itemId ? db.items.find((x) => x.id === params.itemId) : undefined;
  const [photos, setPhotos] = useState<string[]>(editing?.photos ?? []);
  const [title, setTitle] = useState(editing ? titleOf(editing.title, editing.title.orig) : '');
  const [price, setPrice] = useState(editing ? String(editing.price) : '');
  const [cond, setCond] = useState<Condition>(editing?.condition ?? 'good');
  const [cat, setCat] = useState<ItemCategory>(editing?.category ?? 'other');
  const [desc, setDesc] = useState(editing ? titleOf(editing.description, editing.description.orig).trim() : '');
  const [area, setArea] = useState<AreaId>(editing?.area ?? app.session.area);
  const [leaving, setLeaving] = useState(editing?.leavingSoon ?? false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [areaOpen, setAreaOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const due = dueInfo(db, app.session.userId!);
  const blocked = !editing && due.blocked;
  const p = parsePrice(price);
  const submit = () => {
    if (blocked) return setPayOpen(true);
    if (!photos.length) return app.toast(L.t('needPhoto'));
    if (!title.trim()) return app.toast(L.t('needTitle'));
    if (!(p > 0)) return app.toast(L.t('needPrice'));
    const f = { title: title.trim(), price: p, condition: cond, category: cat, description: desc.trim(), area, leavingSoon: leaving, photos };
    if (editing) {
      repo.editItem(editing.id, f);
      app.toast(L.t('savedChanges'));
      return app.pop();
    }
    const id = repo.postItem(app.session.userId!, f);
    if (!id) return setPayOpen(true);
    app.toast(L.t('posted'));
    app.resetTo('home', { name: 'myPost', params: { itemId: id } });
  };
  return (
    <Screen header={<Header title={editing ? L.t('editItem') : L.t('sellItem')} />} footer={blocked ? <Btn title={L.t('payX', { p: L.m(due.balance) })} onPress={() => setPayOpen(true)} /> : <Btn title={editing ? L.t('saveChanges') : L.t('postItem')} onPress={submit} />}>
      {blocked ? <Notice style={{ marginBottom: 16 }} title={L.t('blockedTitle')} text={L.t('blockedText', { p: L.m(due.balance), d: due.days })} /> : null}
      <ChipRow>
        {photos.map((ph, i) => (
          <View key={`${ph}-${i}`}>
            <Pressable onPress={() => app.viewPhotos(photos, i)}><Pic pic={ph} w={84} h={84} radius={10} /></Pressable>
            <Pressable accessibilityLabel="remove photo" onPress={() => setPhotos(photos.filter((_, j) => j !== i))} hitSlop={6} style={{ position: 'absolute', top: 4, [L.end]: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: C.label, alignItems: 'center', justifyContent: 'center' } as any}>
              <Icon name="x" size={14} color={C.white} stroke={2.4} />
            </Pressable>
          </View>
        ))}
        {photos.length < 6 ? (
          <Pressable onPress={() => setPhotoOpen(true)} style={{ width: 84, height: 84, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.primary, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: C.card }}>
            <Icon name="camera" size={22} color={C.primary} />
            <T size={12} w="s" color={C.primary} center lh={15}>{L.t('addPhoto')}</T>
          </Pressable>
        ) : null}
      </ChipRow>
      <T size={12} color={C.sub} style={{ marginTop: 6 }}>{L.t('photosMax')} · {photos.length}/6</T>
      <Field style={{ marginTop: 16 }} label={L.t('whatSelling')} value={title} onChangeText={setTitle} placeholder={L.t('titlePh')} maxLength={80} />
      <Field style={{ marginTop: 16 }} label={L.t('priceSar')} value={price} onChangeText={(s) => setPrice(cleanPriceInput(s))} keyboardType="decimal-pad" placeholder="0" dir="ltr" suffix={L.t('riyals')} />
      <FeeLine price={p} />
      <T size={15} w="s" style={{ marginTop: 20, marginBottom: 8 }}>{L.t('condition')}</T>
      <View style={{ flexDirection: L.row, gap: 10 }}>
        {CONDITIONS.map((c) => <Chip key={c.id} title={L.tr(c.name)} selected={cond === c.id} onPress={() => setCond(c.id)} style={{ flex: 1 }} />)}
      </View>
      <T size={15} w="s" style={{ marginTop: 18, marginBottom: 8 }}>{L.t('category')}</T>
      <ChipRow>
        {CATS.map((c, i) => <Chip key={c} title={L.tr(db.settings.categories[i] ?? { en: c, ar: c })} selected={cat === c} onPress={() => setCat(c)} />)}
      </ChipRow>
      <Field style={{ marginTop: 18 }} label={L.t('description')} value={desc} onChangeText={setDesc} placeholder={L.t('descPh')} multiline maxLength={600} />
      <View style={{ marginTop: 18 }}><SelectField label={L.t('pickupArea')} value={areaName(area, L.lang)} onPress={() => setAreaOpen(true)} /></View>
      <View style={{ marginTop: 14 }}><SwitchRow title={L.t('leavingSwitch')} sub={L.t('leavingSwitchSub')} on={leaving} onChange={setLeaving} /></View>
      <PhotoSheet visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => setPhotos((old) => [...old, ...ps].slice(0, 6))} max={6 - photos.length} />
      <AreaSheet visible={areaOpen} value={area} onPick={setArea} onClose={() => setAreaOpen(false)} />
      <PayBalanceSheet visible={payOpen} onClose={() => setPayOpen(false)} />
    </Screen>
  );
}

/** My posts: Active, On hold, Sold, Removed. Edit, close post, repost. */
export function MyPosts(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const me = app.session.userId!;
  const [seg, setSeg] = useState<'active' | 'hold' | 'sold' | 'removed'>('active');
  const mine = db.items.filter((x) => x.sellerId === me);
  const shown = mine.filter((x) => x.status === seg);
  const labels = { active: L.t('pActive'), hold: L.t('pHold'), sold: L.t('pSold'), removed: L.t('pRemoved') };
  return (
    <Screen header={<Header title={L.t('myPosts')} />}>
      <ChipRow>
        {(['active', 'hold', 'sold', 'removed'] as const).map((s) => (
          <Chip key={s} selected={seg === s} onPress={() => setSeg(s)} title={`${labels[s]} (${mine.filter((x) => x.status === s).length})`} />
        ))}
      </ChipRow>
      <Gap h={6} />
      {shown.length ? shown.map((it) => (
        <ItemRow key={it.id} pic={it.photos[0]} title={titleOf(it.title, L.lang)} onPress={() => app.push('myPost', { itemId: it.id })}
          line={<T size={15} w="b" color={C.primary}>{L.m(it.price)}</T>}
          line2={it.status === 'hold' && it.hold ? `${L.t('heldBy', { b: repo.user(it.hold.buyerId)?.name ?? '' })} · ${countdown(it.hold.until - Date.now())}` : areaName(it.area, L.lang)}
          right={it.status === 'removed' || it.status === 'sold' ? <Btn small v="outline" title={L.t('repost')} onPress={() => { const id = repo.repost(it.id); if (id) app.toast(L.t('reposted')); else app.toast(L.t('blockedTitle')); }} /> : null} />
      )) : <Empty text={L.t('noPosts')} />}
    </Screen>
  );
}

export function MyPost({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const it = db.items.find((x) => x.id === params.itemId);
  const title = useTitle(it?.title);
  if (!it) return null;
  const sale = it.saleId ? db.sales.find((s) => s.id === it.saleId) : undefined;
  const chats = db.chats.filter((c) => c.itemId === it.id && (c.messages.length || it.hold?.buyerId === c.buyerId));
  const footer = it.status === 'removed' || it.status === 'sold' ? (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      {sale ? <Btn flex v="outline" title={L.t('mySales')} onPress={() => app.push('sold', { saleId: sale.id })} /> : null}
      <Btn flex title={L.t('repost')} onPress={() => { const id = repo.repost(it.id); if (id) { app.toast(L.t('reposted')); app.replace('myPost', { itemId: id }); } else app.toast(L.t('blockedTitle')); }} />
    </View>
  ) : (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      <Btn flex v="outline" icon="edit" title={L.t('edit')} onPress={() => app.push('postEdit', { itemId: it.id })} />
      <Btn flex title={L.t('closePost')} onPress={() => app.push('whoBought', { itemId: it.id })} />
    </View>
  );
  return (
    <Screen header={<Header title={L.t('yourPost')} />} footer={footer}>
      <Pressable onPress={() => app.viewPhotos(it.photos)}><Pic pic={it.photos[0]} w="100%" h={260} radius={12} /></Pressable>
      <T size={26} w="b" color={C.primary} style={{ marginTop: 14 }}>{L.m(it.price)}</T>
      <T size={18}>{title}</T>
      <T size={14} color={C.sub}>{areaName(it.area, L.lang)} · {statusLabel(it, L) ?? L.t('active')}</T>
      {it.status === 'hold' && it.hold ? (
        <Notice style={{ marginTop: 16 }} title={L.t('heldBy', { b: repo.user(it.hold.buyerId)?.name ?? '' })} text={`${L.t('timeLeft')} ${countdown(it.hold.until - Date.now())} · ${L.t('payCashNote')}`}>
          <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 10, marginTop: 10, alignItems: 'center' }}>
            <LinkBtn title={L.t('cancelHold')} color={C.brown} onPress={() => { repo.cancelHold(it.id, it.sellerId); app.toast(L.t('holdCancelled')); }} />
            {app.session.demo ? <Btn small v="soft" title={`${L.t('endHoldNow')} (${L.t('demoOnly')})`} onPress={() => repo.endHoldNow(it.id)} /> : null}
          </View>
        </Notice>
      ) : null}
      {sale ? (
        <Pressable onPress={() => app.push('sold', { saleId: sale.id })}>
          <Notice style={{ marginTop: 16 }} title={L.t('itemSold')} text={`${L.m(sale.price)} · ${L.t('ourFee', { r: L.pct(sale.feeRate) })}: ${L.m(sale.fee)}`} />
        </Pressable>
      ) : null}
      <T size={17} w="b" style={{ marginTop: 22, marginBottom: 4 }}>{L.t('views')}</T>
      {chats.length ? chats.map((c) => {
        const b = repo.user(c.buyerId);
        const last = c.messages[c.messages.length - 1];
        return (
          <Pressable key={c.id} onPress={() => app.push('chat', { chatId: c.id })} style={{ flexDirection: L.row, gap: 12, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Avatar name={b?.name ?? '?'} size={40} />
            <View style={{ flex: 1 }}>
              <T size={16} w="s">{b?.name}</T>
              <T size={13} color={C.sub}>{it.hold?.buyerId === c.buyerId ? L.t('hasHold') : last ? L.t('messagedAgo', { t: ago(last.at, L.lang) }) : ''}</T>
            </View>
            <Icon name="chat" size={20} color={C.sub} />
          </Pressable>
        );
      }) : <T color={C.sub}>{L.t('noMessagesYet')}</T>}
    </Screen>
  );
}

const AV_BG = ['#F6EBCB', '#E3ECF0', '#EDF0E2', '#E5EFE6', '#EDE3F0'];

export function WhoBought({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const it = db.items.find((x) => x.id === params.itemId);
  const title = useTitle(it?.title);
  if (!it) return null;
  const people: { id: string; sub: string }[] = [];
  if (it.hold) people.push({ id: it.hold.buyerId, sub: L.t('hasHold') });
  db.chats.filter((c) => c.itemId === it.id && c.messages.length).sort((a, b) => b.messages[b.messages.length - 1].at - a.messages[a.messages.length - 1].at).forEach((c) => {
    if (!people.some((p) => p.id === c.buyerId)) people.push({ id: c.buyerId, sub: L.t('messagedAgo', { t: ago(c.messages[c.messages.length - 1].at, L.lang) }) });
  });
  const remove = () => {
    const snap = repo.removeItem(it.id);
    app.resetTo('me', { name: 'myPosts' });
    app.toast(L.t('postRemoved'), { ms: 5000, action: { label: L.t('undo'), onPress: () => { if (snap) repo.restoreItem(it.id, snap); app.toast(L.t('postBack')); } } });
  };
  const row = (id: string, n: string, name: string, sub: string, bg: string) => (
    <Pressable key={id} onPress={() => app.push('soldPrice', { itemId: it.id, buyerId: id })} style={({ pressed }) => ({ flexDirection: L.row, alignItems: 'center', gap: 14, padding: 14, borderRadius: 12, backgroundColor: pressed ? C.selBg : C.card, borderWidth: 1, borderColor: pressed ? C.primary : C.border })}>
      <Avatar name={n} size={44} bg={bg} color={C.ink} />
      <View style={{ flex: 1 }}>
        <T size={16} w="s">{name}</T>
        <T size={13} color={C.sub}>{sub}</T>
      </View>
      <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
    </Pressable>
  );
  return (
    <Screen header={<Header title={L.t('whoBought')} />} footer={<LinkBtn title={L.t('didntSell')} onPress={remove} style={{ alignSelf: 'center' }} />}>
      <T size={15} color={C.sub} style={{ marginBottom: 12 }}>{L.t('whoBoughtSub', { x: title })}</T>
      <View style={{ gap: 10 }}>
        {people.map((p, i) => row(p.id, String(i + 1), repo.user(p.id)?.name ?? '', p.sub, AV_BG[i % AV_BG.length]))}
        {row('other', L.rtl ? '؟' : '?', L.t('someoneElse'), L.t('notInMessages'), C.tab)}
      </View>
    </Screen>
  );
}

function PriceEditor({ value, onChange, rate }: { value: string; onChange: (s: string) => void; rate: number }) {
  const L = useL();
  const [editing, setEditing] = useState(false);
  const p = parsePrice(value);
  return (
    <View>
      {editing ? (
        <Field value={value} onChangeText={(s) => onChange(cleanPriceInput(s))} keyboardType="decimal-pad" big suffix={L.t('riyals')} dir="ltr" autoFocus onSubmitEditing={() => setEditing(false)} />
      ) : (
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12 }}>
          <View style={{ flex: 1 }}><T size={34} w="b" lh={46}>{L.m(isNaN(p) ? 0 : p)}</T></View>
          <Btn small v="outline" icon="edit" title={L.t('editPrice')} onPress={() => setEditing(true)} />
        </View>
      )}
      <View style={{ marginTop: 10 }}><KV k={L.t('ourFee', { r: L.pct(rate) })} v={L.m(feeOf(p, rate))} bold size={16} /></View>
    </View>
  );
}

export function SoldPrice({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const it = db.items.find((x) => x.id === params.itemId);
  const [value, setValue] = useState(it ? String(it.price) : '');
  if (!it) return null;
  const p = parsePrice(value);
  const ok = p > 0;
  const buyerId = params.buyerId === 'other' ? null : params.buyerId;
  const sold = () => {
    if (!ok || it.status === 'sold' || it.status === 'removed') return;
    const saleId = repo.recordSale(it.id, buyerId, p);
    app.resetTo('me', { name: 'sold', params: { saleId, fresh: 1 } });
  };
  return (
    <Screen header={<Header title={L.t('howMuch')} />} footer={<Btn disabled={!ok} title={L.t('soldFor', { p: L.m(ok ? p : 0) })} onPress={sold} />}>
      <ItemRow pic={it.photos[0]} title={titleOf(it.title, L.lang)} line={buyerId ? repo.user(buyerId)?.name ?? '' : L.t('someoneElse')} />
      <Gap h={18} />
      <PriceEditor value={value} onChange={setValue} rate={db.settings.sellFee} />
    </Screen>
  );
}

export function statusText(s: Sale, L: ReturnType<typeof useL>) {
  switch (s.buyerStatus) {
    case 'pending': return L.t('bsPending');
    case 'confirmed': return L.t('bsConfirmed');
    case 'claimed': return L.t('bsClaimed', { p: L.m(s.buyerClaim ?? 0) });
    case 'kept': return L.t('bsKept');
    case 'denied': return L.t('bsDenied');
    case 'auto': return L.t('bsAuto');
    default: return L.t('bsNone');
  }
}

export function Sold({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const sale = db.sales.find((s) => s.id === params.saleId);
  const it = db.items.find((x) => x.id === sale?.itemId);
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const title = useTitle(it?.title);
  if (!sale || !it) return null;
  const mine = sale.sellerId === app.session.userId;
  const balance = balanceOf(db, sale.sellerId);
  const mustPay = balance >= db.settings.payAt;
  const canEdit = mine && repo.canEditSale(sale.id);
  const footer = !mine ? null : mustPay ? (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      <Btn flex v="outline" title={L.t('payLater')} onPress={app.pop} />
      <Btn flex title={L.t('payX', { p: L.m(balance) })} onPress={() => setPayOpen(true)} />
    </View>
  ) : <Btn title={L.t('done')} onPress={app.pop} />;
  return (
    <Screen header={<Header />} footer={footer}>
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center', alignSelf: L.rtl ? 'flex-end' : 'flex-start' }}>
        <Icon name="check" size={38} color={C.white} stroke={2.6} />
      </View>
      <T size={28} w="b" style={{ marginTop: 18 }}>{L.t('niceSale')}</T>
      <T size={16} color={C.sub} style={{ marginTop: 6 }} lh={26}>{L.t('niceSaleText', { x: title, p: L.m(sale.price), r: L.pct(sale.feeRate), f: L.m(sale.fee) })}</T>
      <Card style={{ marginTop: 18 }}>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T size={14} color={C.sub}>{title}</T>
            <T size={28} w="b" lh={38}>{L.m(sale.price)}</T>
          </View>
          {canEdit ? <Btn small v="outline" icon="edit" title={L.t('edit')} onPress={() => setEditOpen(true)} /> : null}
        </View>
        <KV k={L.t('ourFee', { r: L.pct(sale.feeRate) })} v={L.m(sale.fee)} bold />
        <KV k={L.t('buyer')} v={sale.buyerId ? repo.user(sale.buyerId)?.name ?? '' : L.t('someoneElse')} sub />
        <T size={13} color={C.sub} style={{ marginTop: 4 }}>{statusText(sale, L)}</T>
      </Card>
      {mine ? <Notice style={{ marginTop: 16 }} text={mustPay ? `${L.t('balanceNow', { p: L.m(balance) })} ${L.t('payAtNote', { p: L.m(db.settings.payAt) })}` : L.t('nothingToPay', { f: L.m(sale.fee) })} /> : null}
      <EditSalePriceSheet sale={sale} visible={editOpen} onClose={() => setEditOpen(false)} />
      <PayBalanceSheet visible={payOpen} onClose={() => setPayOpen(false)} onPaid={app.pop} />
    </Screen>
  );
}

export function EditSalePriceSheet({ sale, visible, onClose }: { sale: Sale; visible: boolean; onClose: () => void }) {
  const app = useApp();
  const L = useL();
  const [value, setValue] = useState(String(sale.price));
  const daysLeft = Math.max(0, Math.ceil((sale.at + repo.get().settings.editDays * 86400000 - Date.now()) / 86400000));
  const p = parsePrice(value);
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T size={22} w="b">{L.t('editPrice')}</T>
      <T size={13} color={C.sub} style={{ marginTop: 4, marginBottom: 12 }}>{L.t('editUntil', { n: daysLeft })}</T>
      <Field value={value} onChangeText={(s) => setValue(cleanPriceInput(s))} keyboardType="decimal-pad" big suffix={L.t('riyals')} dir="ltr" />
      <View style={{ marginTop: 10 }}><KV k={L.t('ourFee', { r: L.pct(sale.feeRate) })} v={L.m(feeOf(p, sale.feeRate))} bold /></View>
      <Btn title={L.t('save')} style={{ marginTop: 16 }} onPress={() => {
        if (!(p > 0)) return app.toast(L.t('enterAmount'));
        if (p !== sale.price) { repo.editSalePrice(sale.id, p, 'seller'); app.toast(L.t('priceUpdated', { f: L.m(feeOf(p, sale.feeRate)) })); }
        onClose();
      }} />
    </Sheet>
  );
}
(EditSalePriceSheet as any).isSheet = true;

export function ReviewClaim({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const sale = db.sales.find((s) => s.id === params.saleId);
  const it = db.items.find((x) => x.id === sale?.itemId);
  const title = useTitle(it?.title);
  if (!sale || !it) return null;
  const open = sale.buyerStatus === 'claimed';
  return (
    <Screen header={<Header title={title} />} footer={open ? (
      <View style={{ gap: 10 }}>
        <Btn title={L.t('yesUpdate')} onPress={() => { repo.sellerAcceptClaim(sale.id); app.toast(L.t('priceUpdated', { f: L.m(feeOf(sale.buyerClaim ?? 0, sale.feeRate)) })); app.pop(); }} />
        <Btn v="outline" title={L.t('keepMine')} onPress={() => { repo.sellerKeep(sale.id); app.toast(L.t('keptSent')); app.pop(); }} />
      </View>
    ) : <Btn title={L.t('done')} onPress={app.pop} />}>
      <ItemRow pic={it.photos[0]} title={title} line={L.t('yourPrice', { p: L.m(sale.price) })} />
      <T size={24} w="b" style={{ marginTop: 18 }}>{open ? L.t('reviewTitle', { p: L.m(sale.buyerClaim ?? 0) }) : statusText(sale, L)}</T>
      {open ? (
        <Card style={{ marginTop: 16 }}>
          <T size={15}>{L.t('yourPrice', { p: L.m(sale.price) })}</T>
          <T size={15} w="b">{L.t('bsClaimed', { p: L.m(sale.buyerClaim ?? 0) })}</T>
          <KV k={L.t('ourFee', { r: L.pct(sale.feeRate) })} v={`${L.m(sale.fee)} → ${L.m(feeOf(sale.buyerClaim ?? 0, sale.feeRate))}`} sub />
        </Card>
      ) : null}
    </Screen>
  );
}

function ledgerLabel(l: LedgerEntry, L: ReturnType<typeof useL>) {
  const db = repo.get();
  const sale = l.saleId ? db.sales.find((s) => s.id === l.saleId) : undefined;
  const it = sale ? db.items.find((x) => x.id === sale.itemId) : undefined;
  const item = it ? titleOf(it.title, L.lang) : '';
  const o = l.orderId ? db.orders.find((x) => x.id === l.orderId) : undefined;
  const store = o ? L.tr(db.stores.find((s) => s.id === o.storeId)?.name) : '';
  if (l.kind === 'payment') return `${L.t('hPayment')}${l.payMethod ? ' · ' + tr(PAY_NAMES[l.payMethod], L.lang) : ''}${store ? ' · ' + store : ''}`;
  if (l.kind === 'refund') return `${L.t('hRefund')}${store ? ' · ' + store : ''}`;
  if (l.kind === 'credit_used') return `${L.t('hCreditUsed')}${store ? ' · ' + store : ''}`;
  if (l.kind === 'change') return `${L.t('hChange')} · ${item}`;
  return `${L.t('hFee')} ${L.pct(sale?.feeRate ?? db.settings.sellFee)} · ${item}`;
}

/** One balance: credit or debt, with every change below it. */
export function BalanceBlock({ onPay }: { onPay: () => void }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const due = dueInfo(db, me);
  const history = db.ledger.filter((l) => l.userId === me).slice().sort((a, b) => b.at - a.at);
  return (
    <View>
      <Card>
        <T size={14} color={C.sub}>{L.t('balanceTitle')}</T>
        <T size={28} w="b" lh={40} color={due.balance > 0 ? C.brown : C.primary}>
          {due.balance > 0 ? L.t('youOweX', { p: L.m(due.balance) }) : due.balance < 0 ? L.t('credit', { p: L.m(-due.balance) }) : L.t('balanceZero')}
        </T>
        <T size={13} color={C.sub}>
          {due.balance > 0 ? L.t('payAtNote', { p: L.m(db.settings.payAt) }) : due.balance < 0 ? L.t('balanceRules') : L.t('allPaid')}
          {due.mustPay && due.days > 0 ? ` ${L.t('unpaidDays', { d: due.days })}` : ''}
        </T>
        {due.blocked ? <Notice style={{ marginTop: 10 }} title={L.t('blockedTitle')} text={L.t('blockedText', { p: L.m(due.balance), d: due.days })} /> : null}
        {due.balance > 0 ? <Btn title={L.t('payNowBtn')} onPress={onPay} style={{ marginTop: 12 }} /> : null}
        {app.session.demo && due.mustPay && !due.blocked ? <Btn small v="soft" title={`${L.t('demoAge')} (${L.t('demoOnly')})`} onPress={() => { repo.demoAgeBalance(me, 15); repo.runChecks(); }} style={{ marginTop: 10 }} /> : null}
      </Card>
      <T size={17} w="b" style={{ marginTop: 20, marginBottom: 4 }}>{L.t('feeHistory')}</T>
      {history.length ? history.map((l) => (
        <View key={l.id} style={{ flexDirection: L.row, gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <T size={15}>{ledgerLabel(l, L)}</T>
            <T size={12} color={C.sub}>{dateLabel(l.at, L.lang)}</T>
          </View>
          <T size={15} w="b" color={l.amount < 0 ? C.primary : C.brown}>{L.m(l.amount)}</T>
        </View>
      )) : <T color={C.sub}>{L.t('noneHere')}</T>}
    </View>
  );
}

export function Balance(_: ScreenProps) {
  const L = useL();
  const db = useDB();
  const app = useApp();
  const [payOpen, setPayOpen] = useState(false);
  const [editing, setEditing] = useState<Sale | null>(null);
  const mine = db.sales.filter((s) => s.sellerId === app.session.userId);
  return (
    <Screen header={<Header title={L.t('seeBalance')} />}>
      <BalanceBlock onPay={() => setPayOpen(true)} />
      {mine.length ? <T size={17} w="b" style={{ marginTop: 20 }}>{L.t('mySales')}</T> : null}
      {mine.map((s) => {
        const it = db.items.find((x) => x.id === s.itemId);
        return (
          <ItemRow key={s.id} pic={it?.photos[0] ?? ''} title={titleOf(it?.title, L.lang)} onPress={() => app.push('sold', { saleId: s.id })}
            line={<T size={15} w="b" color={C.primary}>{L.m(s.price)}</T>} line2={`${L.t('ourFee', { r: L.pct(s.feeRate) })}: ${L.m(s.fee)} · ${statusText(s, L)}`}
            right={repo.canEditSale(s.id) ? <Btn small v="outline" title={L.t('edit')} onPress={() => setEditing(s)} /> : null} />
        );
      })}
      <PayBalanceSheet visible={payOpen} onClose={() => setPayOpen(false)} />
      {editing ? <EditSalePriceSheet key={editing.id} sale={editing} visible onClose={() => setEditing(null)} /> : null}
    </Screen>
  );
}
