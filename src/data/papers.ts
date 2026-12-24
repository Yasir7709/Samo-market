/**
 * Store papers: which ones a store needs (by how it works and its type), and the checks before approval.
 * Admin can change the lists (rules change). Papers are private: only the store's owner and Admin see them.
 */
import { clockNow } from '../core/clock';
import { dayKey } from '../i18n';
import type { L10n, Paper, PaperKind, Settings, Store } from './types';

export const PAPER_NAMES: Record<PaperKind, L10n> = {
  cr: { en: 'Commercial registration (CR)', ar: 'السجل التجاري' },
  freelance: { en: 'Freelance document', ar: 'وثيقة العمل الحر' },
  family: { en: 'Productive family certificate', ar: 'شهادة الأسر المنتجة' },
  balady: { en: 'Municipal (Balady) commercial licence', ar: 'الرخصة التجارية من بلدي' },
  sitePermit: { en: 'Permit from the site operator', ar: 'تصريح من مشغل الموقع' },
  signPhoto: { en: 'Outside photo with the shop sign', ar: 'صورة خارجية مع لوحة المحل' },
  health: { en: 'Health certificate', ar: 'الشهادة الصحية' },
  vat: { en: 'VAT certificate', ar: 'شهادة ضريبة القيمة المضافة' },
};
/** Papers with a number and an expiry date (the sign photo is only a photo). */
export const HAS_NUMBER: PaperKind[] = ['cr', 'freelance', 'family', 'balady', 'sitePermit', 'health', 'vat'];

export const DEFAULT_RULES = {
  shop: ['cr', 'balady', 'signPhoto'] as PaperKind[],
  home: ['family'] as PaperKind[],
  self: ['freelance'] as PaperKind[],
  healthTypes: ['bakery', 'cafe', 'restaurant', 'barber', 'salon', 'laundry', 'bodycare', 'home'] as string[],
};
export const paperRules = (s: Settings) => ({ ...DEFAULT_RULES, ...(s.paperRules ?? {}) });

export type Need = { kind: PaperKind; who?: string; whoName?: string };
/** The papers this store needs now. */
export function requiredPapers(st: Store, settings: Settings): Need[] {
  if (!st.bizKind) return [];
  const r = paperRules(settings);
  const out: Need[] = [];
  for (const k of r[st.bizKind] ?? []) {
    if (k === 'balady' && st.useSitePermit) out.push({ kind: 'sitePermit' });
    else out.push({ kind: k });
  }
  if (r.healthTypes.includes(st.type)) {
    const team = st.staff.filter((x) => !x.removed);
    if (team.length) team.forEach((x) => out.push({ kind: 'health', who: x.id, whoName: x.name }));
    if (!team.length || st.bizKind === 'home') out.push({ kind: 'health', who: 'owner' });
  }
  if (st.vatRegistered) out.push({ kind: 'vat' });
  return out;
}
export const paperFor = (st: Store, n: Need): Paper | undefined => (st.papers ?? []).find((p) => p.kind === n.kind && (p.who ?? '') === (n.who ?? ''));

export const digits = (s: string) => (s ?? '').replace(/\D/g, '');
export const okCr = (s: string) => /^\d{10}$/.test(digits(s));
export const okVat = (s: string) => /^\d{15}$/.test(digits(s));
export const okIban = (s: string) => /^SA\d{22}$/.test((s ?? '').replace(/\s/g, '').toUpperCase());
/** Saudi mobile: 05XXXXXXXX, 5XXXXXXXX, +9665XXXXXXXX or 9665XXXXXXXX (letters like "h", "y", "g" are not accepted). */
export const okPhone = (s: string) => /^(?:\+?9665|05|5)\d{8}$/.test((s ?? '').replace(/[\s-]/g, ''));

export type PaperIssue = 'needNumber' | 'needExpiry' | 'needFile' | 'expiredPaper' | 'badCr' | 'badVat';
/** What is missing or wrong for one paper (shown beside it). */
export function paperIssues(n: Need, p?: Paper, today = dayKey(clockNow())): PaperIssue[] {
  const out: PaperIssue[] = [];
  if (!p?.file) out.push('needFile');
  if (HAS_NUMBER.includes(n.kind)) {
    if (!p?.number?.trim()) out.push('needNumber');
    else if (n.kind === 'cr' && !okCr(p.number)) out.push('badCr');
    else if (n.kind === 'vat' && !okVat(p.number)) out.push('badVat');
    if (!p?.expiry) out.push('needExpiry');
    else if (p.expiry <= today) out.push('expiredPaper');
  }
  return out;
}
/** Every required paper is complete (store side) and, for approval, marked OK by Admin. */
export const papersComplete = (st: Store, settings: Settings) => requiredPapers(st, settings).every((n) => !paperIssues(n, paperFor(st, n)).length);
export const papersAllOk = (st: Store, settings: Settings) => requiredPapers(st, settings).every((n) => paperFor(st, n)?.review === 'ok' && !paperIssues(n, paperFor(st, n)).length);
/** A required paper has expired: new orders pause (existing ones continue). */
export function expiredRequired(st: Store, settings: Settings, today = dayKey(clockNow())): Paper | undefined {
  if (!st.bizKind) return undefined;
  for (const n of requiredPapers(st, settings)) {
    const p = paperFor(st, n);
    if (p?.expiry && p.expiry <= today) return p;
  }
  return undefined;
}
