import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { balanceOf, dueInfo, repo, sellerTotals, useDB } from '../data/repo';
import type { AreaId, Condition, LedgerEntry, PayMethod, Sale } from '../data/types';
import { ago, areaName, cleanPriceInput, countdown, CONDITIONS, dateLabel, PAY_NAMES, parsePrice, round2, tr } from '../i18n';
import { C, F } from '../theme';
import { Icon } from '../ui/Icon';
import {
  Avatar, Btn, Card, Chip, ChipRow, Empty, Field, Gap, Header, KV, LinkBtn, MoneyCard, Notice, Pic, Screen, SelectField, Sheet, SwitchRow, T, useInterval,
} from '../ui/kit';
import type { ScreenProps } from './registry';
import { AreaSheet, BALANCE_METHODS, ItemRow, PayMethods, PhotoSheet, statusLabel } from './shared';

const feeOf = (price: number, rate: number) => (isNaN(price) || price <= 0 ? 0 : round2((price * rate) / 100));

// ---------- the live fee line under the price ----------
export function FeeLine({ price }: { price: number }) {
  const L = useL();
  const db = useDB();
  const [info, setInfo] = useState(false);
  const rate = db.settings.sellFee;
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ flexDirection: L.row, alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T size={14} color={C.sub}>
            {L.t('feeLine', { r: L.pct(rate), p: L.m(feeOf(price, rate)) })}
          </T>
        </View>
        <Pressable accessibilityLabel="info" onPress={() => setInfo(!info)} hitSlop={10} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: info ? C.red : C.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="info" size={18} color={C.white} stroke={2.6} />
        </Pressable>
      </View>
      {info ? (
        <View style={{ backgroundColor: C.notice, borderRadius: 10, padding: 12, marginTop: 8 }}>
          <T size={14} lh={22}>
            {L.t('feeInfo')}
          </T>
        </View>
      ) : null}
    </View>
  );
}

// ---------- paying the balance (Apple Pay, Google Pay, mada, Visa) ----------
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
      <T size={22} w="b">
        {L.t('payWithTitle')}
      </T>
      <View style={{ marginTop: 14 }}>
        <PayMethods value={method} onChange={setMethod} methods={BALANCE_METHODS} />
      </View>
      <Btn v="red" title={L.t('payX', { p: L.m(amount) })} onPress={pay} style={{ marginTop: 18 }} disabled={amount <= 0} />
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
  const [title, setTitle] = useState(editing ? L.tr(editing.title) : '');
  const [price, setPrice] = useState(editing ? String(editing.price) : '');
  const [cond, setCond] = useState<Condition>(editing?.condition ?? 'good');
  const [desc, setDesc] = useState(editing ? L.tr(editing.description) : '');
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
    const f = { title: title.trim(), price: p, condition: cond, description: desc.trim(), area, leavingSoon: leaving, photos };
    if (editing) {
      repo.editItem(editing.id, f);
      app.toast(L.t('savedChanges'));
      app.pop();
    } else {
      const id = repo.postItem(app.session.userId!, f);
      if (!id) return setPayOpen(true);
      app.toast(L.t('posted'));
      app.resetTo(app.session.role === 'seller' ? 'posts' : undefined, { name: 'myPost', params: { itemId: id } });
    }
  };
  return (
    <Screen
      header={<Header title={editing ? L.t('editItem') : L.t('sellItem')} />}
      footer={blocked ? <Btn v="red" title={L.t('payX', { p: L.m(due.balance) })} onPress={() => setPayOpen(true)} /> : <Btn title={editing ? L.t('saveChanges') : L.t('postItem')} onPress={submit} />}
    >
      {blocked ? <Notice style={{ marginBottom: 16 }} title={L.t('blockedTitle')} text={L.t('blockedText', { p: L.m(due.balance), d: due.days })} /> : null}
      <ChipRow>
        {photos.map((ph, i) => (
          <View key={`${ph}-${i}`}>
            <Pic pic={ph} w={84} h={84} radius={10} />
            <Pressable accessibilityLabel="remove photo" onPress={() => setPhotos(photos.filter((_, j) => j !== i))} hitSlop={6} style={{ position: 'absolute', top: 4, [L.end]: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(26,26,26,0.8)', alignItems: 'center', justifyContent: 'center' } as any}>
              <Icon name="x" size={14} color={C.white} stroke={2.4} />
            </Pressable>
          </View>
        ))}
        {photos.length < 6 ? (
          <Pressable onPress={() => setPhotoOpen(true)} style={{ width: 84, height: 84, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.red, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: C.card }}>
            <Icon name="camera" size={22} color={C.red} />
            <T size={12} w="s" color={C.red} center lh={15}>
              {L.t('addPhoto')}
            </T>
          </Pressable>
        ) : null}
      </ChipRow>
      <T size={12} color={C.sub} style={{ marginTop: 6 }}>
        {L.t('photosMax')} · {photos.length}/6
      </T>
      <Field style={{ marginTop: 16 }} label={L.t('whatSelling')} value={title} onChangeText={setTitle} placeholder={L.t('titlePh')} maxLength={80} />
      <Field style={{ marginTop: 16 }} label={L.t('priceSar')} value={price} onChangeText={(s) => setPrice(cleanPriceInput(s))} keyboardType="decimal-pad" placeholder="0" dir="ltr" suffix={L.t('riyals')} />
      <FeeLine price={p} />
      <T size={15} w="s" style={{ marginTop: 20, marginBottom: 8 }}>
        {L.t('condition')}
      </T>
      <View style={{ flexDirection: L.row, gap: 10 }}>
        {CONDITIONS.map((c) => (
          <Chip key={c.id} title={L.tr(c.name)} selected={cond === c.id} onPress={() => setCond(c.id)} style={{ flex: 1 }} />
        ))}
      </View>
      <Field style={{ marginTop: 18 }} label={L.t('description')} value={desc} onChangeText={setDesc} placeholder={L.t('descPh')} multiline maxLength={600} />
      <View style={{ marginTop: 18 }}>
        <SelectField label={L.t('pickupArea')} value={areaName(area, L.lang)} onPress={() => setAreaOpen(true)} />
      </View>
      <View style={{ marginTop: 14 }}>
        <SwitchRow title={L.t('leavingSwitch')} sub={L.t('leavingSwitchSub')} on={leaving} onChange={setLeaving} />
      </View>
      <PhotoSheet visible={photoOpen} onClose={() => setPhotoOpen(false)} onPicked={(ps) => setPhotos((old) => [...old, ...ps].slice(0, 6))} />
      <AreaSheet visible={areaOpen} value={area} onPick={setArea} onClose={() => setAreaOpen(false)} />
      <PayBalanceSheet visible={payOpen} onClose={() => setPayOpen(false)} />
    </Screen>
  );
}

export function MyPosts(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const me = app.session.userId!;
  const [seg, setSeg] = useState<'all' | 'active' | 'hold' | 'sold'>('all');
  const mine = db.items.filter((x) => x.sellerId === me && x.status !== 'removed');
  const shown = seg === 'all' ? mine : mine.filter((x) => x.status === seg);
  return (
    <Screen header={<Header title={L.t('myPosts')} />}>
      <ChipRow>
        {(['all', 'active', 'hold', 'sold'] as const).map((s) => (
          <Chip key={s} selected={seg === s} onPress={() => setSeg(s)}
            title={`${s === 'all' ? L.t('allPosts') : s === 'active' ? L.t('active') : s === 'hold' ? L.t('onHold') : L.t('sold')} (${s === 'all' ? mine.length : mine.filter((x) => x.status === s).length})`} />
        ))}
      </ChipRow>
      <Gap h={6} />
      {shown.length ? shown.map((it) => (
        <ItemRow key={it.id} pic={it.photos[0]} title={L.tr(it.title)} onPress={() => app.push('myPost', { itemId: it.id })}
          line={<T size={15} w="b" color={C.red}>{L.m(it.price)}</T>}
          line2={it.status === 'hold' && it.hold ? `${L.t('heldBy', { b: L.tr(repo.user(it.hold.buyerId)?.name) })} · ${countdown(it.hold.until - Date.now())}` : areaName(it.area, L.lang)}
          tag={statusLabel(it, L)} />
      )) : <Empty text={L.t('noPosts')} />}
    </Screen>
  );
}

export function MyPost({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [simple, setSimple] = useState(false);
  const [, tick] = useState(0);
  useInterval(() => tick((n) => n + 1), 1000);
  const it = db.items.find((x) => x.id === params.itemId);
  if (!it) return null;
  const sale = it.saleId ? db.sales.find((s) => s.id === it.saleId) : undefined;
  const chats = db.chats.filter((c) => c.itemId === it.id && (c.messages.length || it.hold?.buyerId === c.buyerId));
  const footer = it.status === 'removed' ? null : it.status === 'sold' ? (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      {sale ? <Btn flex v="outline" title={L.t('mySales')} onPress={() => app.push('sold', { saleId: sale.id })} /> : null}
      <Btn flex icon="trash" title={L.t('remove')} onPress={() => setSimple(true)} />
    </View>
  ) : (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      <Btn flex v="outline" icon="edit" title={L.t('edit')} onPress={() => app.push('postEdit', { itemId: it.id })} />
      <Btn flex title={L.t('closePost')} onPress={() => app.push('whoBought', { itemId: it.id })} />
    </View>
  );
  return (
    <Screen header={<Header title={L.t('yourPost')} />} footer={footer}>
      <Pic pic={it.photos[0]} w="100%" h={260} radius={12} />
      <T size={26} w="b" color={C.red} style={{ marginTop: 14 }}>
        {L.m(it.price)}
      </T>
      <T size={18}>{L.tr(it.title)}</T>
      <T size={14} color={C.sub}>
        {areaName(it.area, L.lang)} · {statusLabel(it, L) ?? L.t('active')}
      </T>
      {it.status === 'hold' && it.hold ? (
        <Notice style={{ marginTop: 16 }} title={L.t('heldBy', { b: L.tr(repo.user(it.hold.buyerId)?.name) })} text={`${L.t('timeLeft')} ${countdown(it.hold.until - Date.now())} · ${L.t('payCashNote')}`}>
          <View style={{ flexDirection: L.row, flexWrap: 'wrap', gap: 10, marginTop: 10, alignItems: 'center' }}>
            <LinkBtn title={L.t('cancelHold')} color={C.red} onPress={() => { repo.cancelHold(it.id, it.sellerId); app.toast(L.t('holdCancelled')); }} />
            {app.session.demo ? <Btn small v="soft" title={`${L.t('endHoldNow')} (${L.t('demoOnly')})`} onPress={() => repo.endHoldNow(it.id)} /> : null}
          </View>
        </Notice>
      ) : null}
      {sale ? (
        <Pressable onPress={() => app.push('sold', { saleId: sale.id })}>
          <Notice style={{ marginTop: 16 }} title={L.t('itemSold')} text={`${L.m(sale.price)} · ${L.t('ourFee', { r: L.pct(sale.feeRate) })}: ${L.m(sale.fee)}`} />
        </Pressable>
      ) : null}
      <T size={17} w="b" style={{ marginTop: 22, marginBottom: 4 }}>
        {L.t('views')}
      </T>
      {chats.length ? chats.map((c) => {
        const b = repo.user(c.buyerId);
        const last = c.messages[c.messages.length - 1];
        return (
          <Pressable key={c.id} onPress={() => app.push('chat', { chatId: c.id })} style={{ flexDirection: L.row, gap: 12, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border }}>
            <Avatar name={L.tr(b?.name)} size={40} />
            <View style={{ flex: 1 }}>
              <T size={16} w="s">
                {L.tr(b?.name)}
              </T>
              <T size={13} color={C.sub}>
                {it.hold?.buyerId === c.buyerId ? L.t('hasHold') : last ? L.t('messagedAgo', { t: ago(last.at, L.lang) }) : ''}
              </T>
            </View>
            <Icon name="chat" size={20} color={C.sub} />
          </Pressable>
        );
      }) : <T color={C.sub}>{L.t('noMessagesYet')}</T>}

      <Sheet visible={simple} onClose={() => setSimple(false)}>
        <T size={24} w="b">
          {L.t('deletePaidTitle')}
        </T>
        <View style={{ gap: 12, marginTop: 20 }}>
          <Btn title={L.t('remove')} onPress={() => { setSimple(false); repo.removeItem(it.id); app.toast(L.t('removedPost')); app.pop(); }} />
          <Btn v="ghost" title={L.t('keepPost')} onPress={() => setSimple(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

const AV_BG = ['#FBEFD6', '#E3ECF0', '#F9E1E1', '#E5EFE6', '#EDE3F0'];

/** Step 1 of closing a post: tap who bought it (no Continue button). */
export function WhoBought({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const it = db.items.find((x) => x.id === params.itemId);
  if (!it) return null;
  const people: { id: string; sub: string }[] = [];
  if (it.hold) people.push({ id: it.hold.buyerId, sub: L.t('hasHold') });
  db.chats
    .filter((c) => c.itemId === it.id && c.messages.length)
    .sort((a, b) => b.messages[b.messages.length - 1].at - a.messages[a.messages.length - 1].at)
    .forEach((c) => {
      if (!people.some((p) => p.id === c.buyerId)) people.push({ id: c.buyerId, sub: L.t('messagedAgo', { t: ago(c.messages[c.messages.length - 1].at, L.lang) }) });
    });
  const go = (buyerId: string) => app.push('soldPrice', { itemId: it.id, buyerId });
  const remove = () => {
    const snap = repo.removeItem(it.id);
    const sellerTab = app.session.role === 'seller' ? 'posts' : undefined;
    app.resetTo(sellerTab);
    app.toast(L.t('postRemoved'), {
      ms: 5000,
      action: { label: L.t('undo'), onPress: () => { if (snap) repo.restoreItem(it.id, snap); app.toast(L.t('postBack')); } },
    });
  };
  const row = (id: string, n: string, title: string, sub: string, bg: string) => (
    <Pressable key={id} onPress={() => go(id)} style={({ pressed }) => ({ flexDirection: L.row, alignItems: 'center', gap: 14, padding: 14, borderRadius: 12, backgroundColor: pressed ? C.selBg : C.card, borderWidth: 1, borderColor: pressed ? C.red : C.border })}>
      <Avatar name={n} size={44} bg={bg} color={C.ink} />
      <View style={{ flex: 1 }}>
        <T size={16} w="s">
          {title}
        </T>
        <T size={13} color={C.sub}>
          {sub}
        </T>
      </View>
      <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
    </Pressable>
  );
  return (
    <Screen header={<Header title={L.t('whoBought')} />} footer={<LinkBtn title={L.t('didntSell')} onPress={remove} style={{ alignSelf: 'center' }} />}>
      <T size={15} color={C.sub} style={{ marginBottom: 12 }}>
        {L.t('whoBoughtSub', { x: L.tr(it.title) })}
      </T>
      <View style={{ gap: 10 }}>
        {people.map((p, i) => row(p.id, String(i + 1), L.tr(repo.user(p.id)?.name), p.sub, AV_BG[i % AV_BG.length]))}
        {row('other', L.rtl ? '؟' : '?', L.t('someoneElse'), L.t('notInMessages'), C.tab)}
      </View>
    </Screen>
  );
}

/** A large price with an "Edit price" button and a live fee line. */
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
          <View style={{ flex: 1 }}>
            <T size={34} w="b" lh={46}>
              {L.m(isNaN(p) ? 0 : p)}
            </T>
          </View>
          <Btn small v="outline" icon="edit" title={L.t('editPrice')} onPress={() => setEditing(true)} />
        </View>
      )}
      <View style={{ marginTop: 10 }}>
        <KV k={L.t('ourFee', { r: L.pct(rate) })} v={L.m(feeOf(p, rate))} bold size={16} />
      </View>
    </View>
  );
}

/** Step 2: how much did you sell it for? Nothing is saved until "Sold for" is tapped. */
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
    app.resetTo(app.session.role === 'seller' ? 'posts' : undefined, { name: 'sold', params: { saleId, fresh: 1 } });
  };
  return (
    <Screen header={<Header title={L.t('howMuch')} />} footer={<Btn v="red" disabled={!ok} title={L.t('soldFor', { p: L.m(ok ? p : 0) })} onPress={sold} />}>
      <ItemRow pic={it.photos[0]} title={L.tr(it.title)} line={buyerId ? L.tr(repo.user(buyerId)?.name) : L.t('someoneElse')} />
      <Gap h={18} />
      <PriceEditor value={value} onChange={setValue} rate={db.settings.sellFee} />
    </Screen>
  );
}

function statusText(s: Sale, L: ReturnType<typeof useL>) {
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

/** Step 3: "Nice sale!" with the fee, an Edit button, and pay now / later (or Done under the limit). */
export function Sold({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const sale = db.sales.find((s) => s.id === params.saleId);
  const it = db.items.find((x) => x.id === sale?.itemId);
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  if (!sale || !it) return null;
  const me = app.session.userId!;
  const mine = sale.sellerId === me;
  const balance = balanceOf(db, sale.sellerId);
  const mustPay = balance >= db.settings.payAt;
  const canEdit = mine && repo.canEditSale(sale.id);
  const done = () => app.pop();
  const footer = !mine ? null : mustPay ? (
    <View style={{ flexDirection: L.row, gap: 12 }}>
      <Btn flex v="outline" title={L.t('payLater')} onPress={done} />
      <Btn flex v="red" title={L.t('payX', { p: L.m(balance) })} onPress={() => setPayOpen(true)} />
    </View>
  ) : (
    <Btn title={L.t('done')} onPress={done} />
  );
  return (
    <Screen header={<Header />} footer={footer}>
      <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', alignSelf: L.rtl ? 'flex-end' : 'flex-start' }}>
        <Icon name="check" size={38} color={C.white} stroke={2.6} />
      </View>
      <T size={28} w="b" style={{ marginTop: 18 }}>
        {L.t('niceSale')}
      </T>
      <T size={16} color={C.sub} style={{ marginTop: 6 }} lh={26}>
        {L.t('niceSaleText', { x: L.tr(it.title), p: L.m(sale.price), r: L.pct(sale.feeRate), f: L.m(sale.fee) })}
      </T>
      <Card style={{ marginTop: 18 }}>
        <View style={{ flexDirection: L.row, alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T size={14} color={C.sub}>
              {L.tr(it.title)}
            </T>
            <T size={28} w="b" lh={38}>
              {L.m(sale.price)}
            </T>
          </View>
          {canEdit ? <Btn small v="outline" icon="edit" title={L.t('edit')} onPress={() => setEditOpen(true)} /> : null}
        </View>
        <KV k={L.t('ourFee', { r: L.pct(sale.feeRate) })} v={L.m(sale.fee)} bold />
        <KV k={L.t('buyer')} v={sale.buyerId ? L.tr(repo.user(sale.buyerId)?.name) : L.t('someoneElse')} sub />
        <T size={13} color={C.sub} style={{ marginTop: 4 }}>
          {statusText(sale, L)}
        </T>
      </Card>
      {mine ? (
        mustPay ? (
          <Notice style={{ marginTop: 16 }} text={`${L.t('balanceNow', { p: L.m(balance) })} ${L.t('payAtNote', { p: L.m(db.settings.payAt) })}`} />
        ) : (
          <Notice style={{ marginTop: 16 }} text={L.t('nothingToPay', { f: L.m(sale.fee) })} />
        )
      ) : null}
      <EditSalePriceSheet sale={sale} visible={editOpen} onClose={() => setEditOpen(false)} />
      <PayBalanceSheet visible={payOpen} onClose={() => setPayOpen(false)} onPaid={done} />
    </Screen>
  );
}

export function EditSalePriceSheet({ sale, visible, onClose }: { sale: Sale; visible: boolean; onClose: () => void }) {
  const app = useApp();
  const L = useL();
  const [value, setValue] = useState(String(sale.price));
  const daysLeft = Math.max(0, Math.ceil((sale.at + repo.get().settings.editDays * 86400000 - Date.now()) / 86400000));
  const p = parsePrice(value);
  const save = () => {
    if (!(p > 0)) return app.toast(L.t('enterAmount'));
    if (p !== sale.price) {
      repo.editSalePrice(sale.id, p, 'seller');
      app.toast(L.t('priceUpdated', { f: L.m(feeOf(p, sale.feeRate)) }));
    }
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose}>
      <T size={22} w="b">
        {L.t('editPrice')}
      </T>
      <T size={13} color={C.sub} style={{ marginTop: 4, marginBottom: 12 }}>
        {L.t('editUntil', { n: daysLeft })}
      </T>
      <Field value={value} onChangeText={(s) => setValue(cleanPriceInput(s))} keyboardType="decimal-pad" big suffix={L.t('riyals')} dir="ltr" />
      <View style={{ marginTop: 10 }}>
        <KV k={L.t('ourFee', { r: L.pct(sale.feeRate) })} v={L.m(feeOf(p, sale.feeRate))} bold />
      </View>
      <Btn title={L.t('save')} onPress={save} style={{ marginTop: 16 }} />
    </Sheet>
  );
}
(EditSalePriceSheet as any).isSheet = true;

/** The seller answers when the buyer says a different price. */
export function ReviewClaim({ params }: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const sale = db.sales.find((s) => s.id === params.saleId);
  const it = db.items.find((x) => x.id === sale?.itemId);
  if (!sale || !it) return null;
  const open = sale.buyerStatus === 'claimed';
  return (
    <Screen
      header={<Header title={L.tr(it.title)} />}
      footer={open ? (
        <View style={{ gap: 10 }}>
          <Btn title={L.t('yesUpdate')} onPress={() => { repo.sellerAcceptClaim(sale.id); app.toast(L.t('priceUpdated', { f: L.m(feeOf(sale.buyerClaim ?? 0, sale.feeRate)) })); app.pop(); }} />
          <Btn v="outline" title={L.t('keepMine')} onPress={() => { repo.sellerKeep(sale.id); app.toast(L.t('keptSent')); app.pop(); }} />
        </View>
      ) : <Btn title={L.t('done')} onPress={app.pop} />}
    >
      <ItemRow pic={it.photos[0]} title={L.tr(it.title)} line={L.t('yourPrice', { p: L.m(sale.price) })} />
      <T size={24} w="b" style={{ marginTop: 18 }}>
        {open ? L.t('reviewTitle', { p: L.m(sale.buyerClaim ?? 0) }) : statusText(sale, L)}
      </T>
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
  const item = sale ? L.tr(db.items.find((x) => x.id === sale.itemId)?.title) : '';
  if (l.kind === 'payment') return L.t('lPayment', { m: tr(PAY_NAMES[l.payMethod ?? 'apple'], L.lang) });
  if (l.kind === 'change') return L.t('lChange', { x: item });
  return L.t('lFee', { r: L.pct(sale?.feeRate ?? db.settings.sellFee), x: item });
}

/** Balance card + fee history (used on My sales and in the profile). */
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
        <T size={14} color={C.sub}>
          {L.t('balanceTitle')}
        </T>
        <T size={30} w="b" lh={42} color={due.balance > 0 ? C.ink : C.green}>
          {due.balance < 0 ? `${L.t('yourCredit')} ${L.m(-due.balance)}` : L.m(due.balance)}
        </T>
        <T size={13} color={C.sub}>
          {due.balance <= 0 ? L.t('allPaid') : L.t('payAtNote', { p: L.m(db.settings.payAt) })}
          {due.mustPay && due.days > 0 ? ` ${L.t('unpaidDays', { d: due.days })}` : ''}
        </T>
        {due.blocked ? <Notice style={{ marginTop: 10 }} title={L.t('blockedTitle')} text={L.t('blockedText', { p: L.m(due.balance), d: due.days })} /> : null}
        {due.balance > 0 ? <Btn v="red" title={L.t('payX', { p: L.m(due.balance) })} onPress={onPay} style={{ marginTop: 12 }} /> : null}
        {app.session.demo && due.mustPay && !due.blocked ? (
          <Btn small v="soft" title={`${L.t('demoAge')} (${L.t('demoOnly')})`} onPress={() => repo.demoAgeBalance(me, 15)} style={{ marginTop: 10 }} />
        ) : null}
      </Card>
      <T size={17} w="b" style={{ marginTop: 20, marginBottom: 4 }}>
        {L.t('feeHistory')}
      </T>
      {history.length ? history.map((l) => (
        <View key={l.id} style={{ flexDirection: L.row, gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.border, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <T size={15}>{ledgerLabel(l, L)}</T>
            <T size={12} color={C.sub}>
              {dateLabel(l.at, L.lang)}
            </T>
          </View>
          <T size={15} w="b" color={l.amount < 0 ? C.green : C.ink}>
            {L.m(l.amount)}
          </T>
        </View>
      )) : <T color={C.sub}>{L.t('noneHere')}</T>}
    </View>
  );
}

export function Sales(_: ScreenProps) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const tot = sellerTotals(db, me);
  const mine = db.sales.filter((s) => s.sellerId === me);
  const [editing, setEditing] = useState<Sale | null>(null);
  return (
    <Screen header={<Header title={L.t('mySales')} />}>
      <MoneyCard label={L.t('totalSold')} amount={L.m(tot.sold)} rows={[
        { k: L.t('ourFee', { r: L.pct(db.settings.sellFee) }), v: L.m(tot.fees) },
        { k: L.t('balanceTitle'), v: L.m(tot.balance) },
      ]} />
      <Gap h={14} />
      <BalanceSummaryLink />
      <T size={17} w="b" style={{ marginTop: 22 }}>
        {L.t('recentSales')}
      </T>
      {mine.length ? mine.map((s) => {
        const it = db.items.find((x) => x.id === s.itemId);
        const canEdit = repo.canEditSale(s.id);
        return (
          <ItemRow key={s.id} pic={it?.photos[0] ?? ''} title={L.tr(it?.title)} onPress={() => app.push('sold', { saleId: s.id })}
            line={<T size={15} w="b" color={C.red}>{L.m(s.price)}</T>}
            line2={`${L.t('ourFee', { r: L.pct(s.feeRate) })}: ${L.m(s.fee)} · ${statusText(s, L)}`}
            right={canEdit ? <Btn small v="outline" title={L.t('edit')} onPress={() => setEditing(s)} /> : null} />
        );
      }) : <Empty text={L.t('noSales')} />}
      {editing ? <EditSalePriceSheet key={editing.id} sale={editing} visible onClose={() => setEditing(null)} /> : null}
    </Screen>
  );
}

function BalanceSummaryLink() {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const due = dueInfo(db, app.session.userId!);
  return (
    <Pressable onPress={() => app.push('balance')} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: 12, padding: 16 }}>
      <View style={{ flex: 1 }}>
        <T size={16} w="s">
          {L.t('seeBalance')}
        </T>
        <T size={13} color={due.blocked ? C.red : C.sub}>
          {due.blocked ? L.t('blockedTitle') : due.balance > 0 ? L.t('payAtNote', { p: L.m(db.settings.payAt) }) : L.t('allPaid')}
        </T>
      </View>
      <Icon name="forward" size={18} color={C.sub} rtl={L.rtl} />
    </Pressable>
  );
}

/** Balance and fee history page (from the profile and My sales). */
export function Balance(_: ScreenProps) {
  const L = useL();
  const [payOpen, setPayOpen] = useState(false);
  return (
    <Screen header={<Header title={L.t('seeBalance')} />}>
      <BalanceBlock onPay={() => setPayOpen(true)} />
      <PayBalanceSheet visible={payOpen} onClose={() => setPayOpen(false)} />
    </Screen>
  );
}

export const _f = F;
