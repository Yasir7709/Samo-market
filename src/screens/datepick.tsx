/** Date picker without typing: three wheels (day · month · year). "Done" saves what is shown, "Cancel" changes nothing. */
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { clockNow } from '../core/clock';
import { useL } from '../core/ctx';
import { dateLabel, dayKey } from '../i18n';
import { C, R } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Sheet, T } from '../ui/kit';
import { WheelCol } from './hours';

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

const parts = (k: string) => {
  const [y, m, d] = k.split('-').map(Number);
  return { y, m, d };
};
const keyOf = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, new Date(y, m, 0).getDate())).padStart(2, '0')}`;

export function DateSheet({ open, title, value, onPick, onClose, minKey, years = 10 }: { open: boolean; title: string; value?: string; onPick: (k: string) => void; onClose: () => void; minKey?: string; years?: number }) {
  const L = useL();
  const start = value ?? minKey ?? dayKey(clockNow());
  const [v, setV] = useState(start);
  useEffect(() => setV(value ?? minKey ?? dayKey(clockNow())), [open]);
  const p = parts(v);
  const y0 = new Date(clockNow()).getFullYear();
  const days = Array.from({ length: new Date(p.y, p.m, 0).getDate() }).map((_, i) => ({ v: i + 1, label: String(i + 1) }));
  const months = Array.from({ length: 12 }).map((_, i) => ({ v: i + 1, label: (L.lang === 'ar' ? MONTHS_AR : MONTHS_EN)[i] }));
  const yrs = Array.from({ length: years + 1 }).map((_, i) => ({ v: y0 + i, label: String(y0 + i) }));
  const tooEarly = !!minKey && v < minKey;
  return (
    <Sheet visible={open} onClose={onClose}>
      <T size={20} w="b">{title}</T>
      <T size={15} color={tooEarly ? C.brown : C.sub} style={{ marginTop: 2, marginBottom: 6 }}>{dateLabel(new Date(p.y, p.m - 1, p.d).getTime(), L.lang) + ` ${p.y}`}</T>
      {open ? (
        <View style={{ height: 220, justifyContent: 'center' }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 88, height: 44, backgroundColor: C.selBg, borderRadius: 10, borderWidth: 1.5, borderColor: C.primary }} />
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
            <WheelCol width={70} items={days} value={p.d} onChange={(d) => setV(keyOf(p.y, p.m, d))} />
            <WheelCol width={110} items={months} value={p.m} onChange={(m) => setV(keyOf(p.y, m, p.d))} />
            <WheelCol width={90} items={yrs} value={p.y} onChange={(y) => setV(keyOf(y, p.m, p.d))} />
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: L.row, gap: 10, marginTop: 14 }}>
        <Btn flex v="outline" title={L.t('cancelWord')} onPress={onClose} />
        <Btn flex title={L.t('done')} disabled={tooEarly} onPress={() => { onPick(v); onClose(); }} />
      </View>
    </Sheet>
  );
}
(DateSheet as any).isSheet = true;

/** A field-like button that shows a date and opens the wheels. */
export function DateField({ label, value, onPress, error }: { label: string; value?: string; onPress: () => void; error?: string }) {
  const L = useL();
  const p = value ? parts(value) : null;
  return (
    <View>
      <T size={14} w="s" style={{ marginBottom: 6 }}>{label}</T>
      <Pressable onPress={onPress} style={{ flexDirection: L.row, alignItems: 'center', gap: 8, minHeight: 50, borderRadius: R.field, borderWidth: 1, borderColor: error ? C.brown : C.border, backgroundColor: C.card, paddingHorizontal: 14 }}>
        <View style={{ flex: 1 }}><T size={16} color={p ? C.ink : C.sub}>{p ? `${dateLabel(new Date(p.y, p.m - 1, p.d).getTime(), L.lang)} ${p.y}` : L.t('pickDate')}</T></View>
        <Icon name="clock" size={18} color={C.sub} />
      </Pressable>
      {error ? <T size={13} w="s" color={C.brown} style={{ marginTop: 4 }}>{error}</T> : null}
    </View>
  );
}
