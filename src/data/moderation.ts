/**
 * Admin reports (pure helpers, also run by the tests): report reasons in plain words, the ready reasons for actions and
 * the exact warning texts the person receives (the same as warning_text in supabase/setup.sql), grouping several open
 * reports about one person or post, and "Waiting 12+ hours".
 */
import type { DB, HideReason, Lang, Report } from './types';

/** Ready reasons for Hide, Warn, Suspend and Remove photo. "Other" needs a text. */
export const ACTION_REASONS = ['scam', 'not_as_described', 'not_allowed', 'behaviour', 'spam', 'other'] as const;
export type ActionReason = (typeof ACTION_REASONS)[number];
export const actionReasonKey = (r: string) => `ar_${r}` as 'ar_other';
export const reasonNeedsText = (r: ActionReason) => r === 'other';

/** The warning text the person receives (exactly as the server writes it). Never says who reported. */
export const WARNING_TEXT: Record<ActionReason, Record<Lang, string>> = {
  scam: {
    en: 'We received a report that your post or messages may be misleading. Please be honest in every deal. If it happens again, your account may be suspended.',
    ar: 'وصلنا بلاغ بأن إعلانك أو رسائلك قد تكون مضللة. نرجو الصدق في كل تعامل. وفي حال تكرار ذلك قد يتم إيقاف حسابك.',
  },
  not_as_described: {
    en: 'We received a report that an item was not as described. Please describe your items honestly and use your own photos. If it happens again, your account may be suspended.',
    ar: 'وصلنا بلاغ بأن سلعة لم تكن مطابقة للوصف. نرجو وصف سلعك بصدق واستخدام صورك الخاصة. وفي حال تكرار ذلك قد يتم إيقاف حسابك.',
  },
  not_allowed: {
    en: 'We received a report about an item that is not allowed in the app. Please check the list of items that are not allowed in the Terms. If it happens again, your account may be suspended.',
    ar: 'وصلنا بلاغ بخصوص سلعة غير مسموح بها في التطبيق. نرجو مراجعة قائمة الممنوعات في الشروط. وفي حال تكرار ذلك قد يتم إيقاف حسابك.',
  },
  behaviour: {
    en: 'We received a report about your messages. Please speak to others with respect. If it happens again, your account may be suspended.',
    ar: 'وصلنا بلاغ بخصوص رسائلك. نرجو احترام الآخرين في الحديث. وفي حال تكرار ذلك قد يتم إيقاف حسابك.',
  },
  spam: {
    en: 'We received a report about repeated or unwanted posts or messages. Please post each item once and message people only about the item. If it happens again, your account may be suspended.',
    ar: 'وصلنا بلاغ بخصوص إعلانات أو رسائل متكررة أو مزعجة. نرجو نشر كل سلعة مرة واحدة ومراسلة الآخرين بخصوص السلعة فقط. وفي حال تكرار ذلك قد يتم إيقاف حسابك.',
  },
  other: {
    en: 'We received a report about your account. Please follow the Terms of Use. If it happens again, your account may be suspended.',
    ar: 'وصلنا بلاغ بخصوص حسابك. نرجو الالتزام بشروط الاستخدام. وفي حال تكرار ذلك قد يتم إيقاف حسابك.',
  },
};
const FSI = '⁨', PDI = '⁩';
/** The full warning the person receives (as the server writes it into the alert). */
export function warningMessage(reason: ActionReason, note: string, lang: Lang): string {
  const n = note.trim();
  return lang === 'ar'
    ? `تنبيه بخصوص حسابك: ${WARNING_TEXT[reason].ar}${n ? ` ملاحظة من الفريق: ${FSI}${n}${PDI}` : ''}`
    : `Warning about your account: ${WARNING_TEXT[reason].en}${n ? ` Note from the team: ${FSI}${n}${PDI}` : ''}`;
}
/** The reason to keep with a hidden post (the list the server accepts). */
export function hideReasonFor(r: ActionReason): HideReason {
  return r === 'scam' || r === 'not_as_described' ? 'misleading' : r === 'not_allowed' ? 'not_allowed' : r === 'spam' ? 'spam' : 'other';
}
/** The report reason in plain words (never the code). */
export function reportReasonKey(reason: string): string {
  const known: Record<string, string> = { rScam: 'rScam', rWrong: 'rWrong', rBanned: 'rBanned', rBlocked: 'rBlocked', rOther: 'rOther', rPhoto: 'rPhoto', profile: 'rProfile', chat: 'rChat' };
  return known[reason] ?? 'rOther';
}
/** Open / Closed / Removed in the app language (never the English code). */
export function reportStatusKey(status: string): string {
  return status === 'open' ? 'stOpenR' : status === 'removed' ? 'stRemovedR' : 'stClosedR';
}

/** Who a report is about: the person (for a post: its seller) and the post if it is about a post. */
export function reportTarget(db: DB, r: Report): { userId?: string; itemId?: string } {
  if (r.kind === 'user') return { userId: r.targetId };
  const it = db.items.find((x) => x.id === r.targetId);
  return { userId: it?.sellerId, itemId: r.targetId };
}
export const WAIT_LONG_MS = 12 * 3600000;
export type ReportGroup = { key: string; kind: 'item' | 'user'; targetId: string; reports: Report[]; newest: number; oldest: number; waitingLong: boolean };
/** Several open reports about one person or post become one card (oldest waiting first: we aim to answer within 24 hours). */
export function groupReports(list: Report[], now: number): ReportGroup[] {
  const map = new Map<string, ReportGroup>();
  for (const r of list) {
    if (r.kind !== 'item' && r.kind !== 'user') continue;
    const key = `${r.kind}:${r.targetId}`;
    const g = map.get(key) ?? { key, kind: r.kind, targetId: r.targetId, reports: [], newest: 0, oldest: Infinity, waitingLong: false };
    g.reports.push(r);
    g.newest = Math.max(g.newest, r.at);
    g.oldest = Math.min(g.oldest, r.at);
    map.set(key, g);
  }
  const out = [...map.values()].map((g) => ({ ...g, reports: g.reports.sort((a, b) => b.at - a.at), waitingLong: g.reports.some((r) => r.status === 'open' && now - r.at > WAIT_LONG_MS) }));
  return out.sort((a, b) => Number(b.waitingLong) - Number(a.waitingLong) || (a.waitingLong ? a.oldest - b.oldest : b.newest - a.newest));
}
/** The note written on the closed report, e.g. "Warned: Bad behaviour". */
export function closeNote(action: 'warn' | 'suspend' | 'hide' | 'photo' | 'none', reasonLabel: string, note: string, words: Record<string, string>): string {
  const head = words[action] ?? '';
  const n = note.trim();
  return action === 'none' ? (n ? `${head}: ${n}` : head) : `${head}: ${reasonLabel}${n ? ` · ${n}` : ''}`;
}
