/** Store papers: the store fills each paper (number, expiry date, photo or PDF); Admin opens and reviews each one. */
import React, { useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { clockNow } from '../core/clock';
import { useApp, useL } from '../core/ctx';
import { picStored } from '../core/pics';
import { HAS_NUMBER, Need, PAPER_NAMES, paperFor, paperIssues, requiredPapers } from '../data/papers';
import { repo, useDB } from '../data/repo';
import type { Paper, Store } from '../data/types';
import { dateLabel, dayKey } from '../i18n';
import { C } from '../theme';
import { Icon } from '../ui/Icon';
import { Btn, Card, Field, Notice, Pic, T } from '../ui/kit';
import { Pill } from './bits';
import { DateField, DateSheet } from './datepick';
import { PhotoSheet } from './shared';

const dk = (k: string | undefined, lang: 'en' | 'ar') => {
  if (!k) return '—';
  const [y, m, d] = k.split('-').map(Number);
  return `${dateLabel(new Date(y, m - 1, d).getTime(), lang)} ${y}`;
};
export function needName(n: Need | Paper, st: Store, L: ReturnType<typeof useL>) {
  const base = L.tr(PAPER_NAMES[n.kind]);
  if (n.kind !== 'health' || !n.who) return base;
  const who = n.who === 'owner' ? L.t('owner') : st.staff.find((x) => x.id === n.who)?.[L.lang === 'ar' ? 'nameAr' : 'name'] || st.staff.find((x) => x.id === n.who)?.name || '';
  return L.t('healthFor', { n: who });
}

async function pickPdf(): Promise<string | null> {
  try {
    const DP = await import('expo-document-picker');
    const r = await DP.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets?.[0]) return null;
    const uri = r.assets[0].uri;
    if (Platform.OS === 'web') return uri;
    const FS = await import('expo-file-system/legacy');
    const dir = `${FS.documentDirectory}papers/`;
    await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const to = `${dir}${clockNow()}.pdf`;
    await FS.copyAsync({ from: uri, to });
    return picStored(to);
  } catch {
    return null;
  }
}

/** Store side: one card per required paper, with the missing items shown beside it. */
export function PaperForm({ st }: { st: Store }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const [photoFor, setPhotoFor] = useState<Need | null>(null);
  const [dateFor, setDateFor] = useState<Need | null>(null);
  const needs = requiredPapers(st, db.settings);
  const today = dayKey(clockNow());
  return (
    <View style={{ gap: 12 }}>
      <Notice text={`${L.t('noRealDocs')} ${L.t('papersPrivate')}`} />
      {needs.map((n) => {
        const p = paperFor(st, n);
        const issues = paperIssues(n, p);
        const save = (patch: Partial<Paper>) => repo.savePaper(st.id, n.kind, n.who, patch);
        return (
          <Card key={n.kind + (n.who ?? '')} style={{ borderWidth: 1.5, borderColor: issues.length ? '#E3C9BB' : C.border }}>
            <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}><T size={16} w="b">{needName(n, st, L)}</T></View>
              {p?.review === 'ok' ? <Pill text={L.t('paperOk')} /> : p?.review === 'change' ? <Pill text={L.t('paperChange')} tone="brown" /> : null}
            </View>
            {p?.review === 'change' && p.reason ? <T size={13} w="s" color={C.brown}>{p.reason}</T> : null}
            {HAS_NUMBER.includes(n.kind) ? (
              <>
                <Field style={{ marginTop: 10 }} label={L.t('paperNumber')} value={p?.number ?? ''} onChangeText={(t) => save({ number: n.kind === 'cr' || n.kind === 'vat' ? t.replace(/\D/g, '') : t })} keyboardType={n.kind === 'cr' || n.kind === 'vat' ? 'number-pad' : 'default'} dir="ltr" />
                {issues.includes('badCr') ? <T size={13} w="s" color={C.brown}>{L.t('badCr')}</T> : null}
                {issues.includes('badVat') ? <T size={13} w="s" color={C.brown}>{L.t('badVat')}</T> : null}
                {issues.includes('needNumber') ? <T size={13} w="s" color={C.brown}>{L.t('needNumber')}</T> : null}
                <View style={{ marginTop: 10 }}>
                  <DateField label={L.t('paperExpiry')} value={p?.expiry} onPress={() => setDateFor(n)} error={issues.includes('needExpiry') ? L.t('needExpiry') : issues.includes('expiredPaper') ? L.t('expiredPaper') : undefined} />
                </View>
              </>
            ) : null}
            <T size={14} w="s" style={{ marginTop: 10, marginBottom: 6 }}>{L.t('paperFile')}</T>
            <View style={{ flexDirection: L.row, gap: 10, alignItems: 'center' }}>
              {p?.file ? (
                p.isPdf ? <View style={{ width: 72, height: 72, borderRadius: 10, backgroundColor: C.tab, alignItems: 'center', justifyContent: 'center' }}><T size={14} w="b">PDF</T></View>
                  : <Pressable onPress={() => app.viewPhotos([p.file!])}><Pic pic={p.file} w={72} h={72} radius={10} /></Pressable>
              ) : null}
              <Btn small v="outline" icon="camera" title={L.t('photo')} onPress={() => setPhotoFor(n)} />
              <Btn small v="outline" title={L.t('addPdf')} onPress={async () => { const u = await pickPdf(); if (u) save({ file: u, isPdf: true }); }} />
            </View>
            {issues.includes('needFile') ? <T size={13} w="s" color={C.brown} style={{ marginTop: 4 }}>{L.t('needFile')}</T> : null}
          </Card>
        );
      })}
      <DateSheet open={!!dateFor} title={L.t('paperExpiry')} value={dateFor ? paperFor(st, dateFor)?.expiry : undefined} minKey={dayKey(clockNow() + 86400000)} onClose={() => setDateFor(null)} onPick={(k) => dateFor && repo.savePaper(st.id, dateFor.kind, dateFor.who, { expiry: k > today ? k : undefined })} />
      <PhotoSheet store visible={!!photoFor} onClose={() => setPhotoFor(null)} onPicked={(ps) => { if (ps[0] && photoFor) repo.savePaper(st.id, photoFor.kind, photoFor.who, { file: ps[0], isPdf: false }); }} max={1} />
    </View>
  );
}
(PaperForm as any).isSheet = false;

/** Admin side: every paper with number, expiry and a large zoomable photo; "OK" (after opening) or "Needs change" with a reason. */
export function PaperReview({ st }: { st: Store }) {
  const app = useApp();
  const L = useL();
  const db = useDB();
  const me = app.session.userId!;
  const [reason, setReason] = useState<Record<string, string>>({});
  const needs = requiredPapers(st, db.settings);
  const open = (p: Paper) => {
    repo.adminViewPaper(st.id, p.id);
    if (p.isPdf) Linking.openURL(p.file!).catch(() => app.toast('PDF'));
    else app.viewPhotos([p.file!]);
  };
  return (
    <View style={{ gap: 12 }}>
      {needs.map((n) => {
        const p = paperFor(st, n);
        const issues = paperIssues(n, p);
        return (
          <Card key={n.kind + (n.who ?? '')} style={{ borderWidth: 1.5, borderColor: p?.review === 'ok' ? C.primary : issues.length || p?.review === 'change' ? '#E3C9BB' : C.border }}>
            <View style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}><T size={16} w="b">{needName(n, st, L)}</T></View>
              {p?.review === 'ok' ? <Pill text={L.t('paperOk')} /> : p?.review === 'change' ? <Pill text={L.t('paperChange')} tone="brown" /> : <Pill text={L.t('tabWaiting')} tone="notice" />}
            </View>
            {HAS_NUMBER.includes(n.kind) ? <T size={14} ltr>{`${L.t('paperNumber')}: ${p?.number || '—'} · ${L.t('paperExpiry')}: ${dk(p?.expiry, L.lang)}`}</T> : null}
            {issues.map((i) => <T key={i} size={13} w="s" color={C.brown}>{L.t(i)}</T>)}
            {p?.file ? (
              <Pressable onPress={() => open(p)} style={{ marginTop: 8 }}>
                {p.isPdf ? <View style={{ height: 120, borderRadius: 10, backgroundColor: C.tab, alignItems: 'center', justifyContent: 'center' }}><T size={18} w="b">PDF</T></View> : <Pic pic={p.file} w="100%" h={200} radius={10} contain />}
                <T size={12} color={p.viewedAt ? C.primary : C.sub} center>{p.viewedAt ? `✓ ${dateLabel(p.viewedAt, L.lang)}` : L.t('openFirst')}</T>
              </Pressable>
            ) : null}
            {p ? (
              <>
                <Field style={{ marginTop: 8 }} value={reason[p.id] ?? p.reason ?? ''} onChangeText={(t) => setReason({ ...reason, [p.id]: t })} placeholder={L.t('reasonPh')} />
                <View style={{ flexDirection: L.row, gap: 8, marginTop: 8 }}>
                  <Btn flex small v="outline" title={L.t('paperChange')} disabled={!(reason[p.id] ?? '').trim()} onPress={() => repo.adminReviewPaper(me, st.id, p.id, 'change', reason[p.id])} />
                  <Btn flex small title={L.t('paperOk')} disabled={issues.length > 0} onPress={() => { if (!repo.adminReviewPaper(me, st.id, p.id, 'ok')) app.toast(L.t('openFirst')); }} />
                </View>
              </>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}
export const _i = Icon;
