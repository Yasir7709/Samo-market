/**
 * Admin actions on a report, each with a ready reason and an optional text, returning whether it worked (so a failed
 * action keeps the report open and shows a clear message). The server checks again that only the Admin can do this,
 * and that the Admin never warns, suspends or removes the photo of himself. Demo mode does the same on the phone.
 */
import { clockNow } from '../core/clock';
import { isServer } from './mode';
import { logAdmin, notify, update } from './core';
import { marketRepo } from './market';
import { repo } from './repo';
import { ActionReason, hideReasonFor, WARNING_TEXT } from './moderation';

/** 'file_kept': the photo was removed from the profile (notice sent, logged), but its file could not be deleted. */
export type AdminResult = 'ok' | 'not_allowed' | 'bad_reason' | 'no_photo' | 'offline' | 'other' | 'file_kept';

const srv = () => require('./server/client') as typeof import('./server/client');
const reload = async () => { try { await (require('./server/sync') as typeof import('./server/sync')).loadAll(); } catch { /* the list refreshes later */ } };
async function rpc(fn: string, args: Record<string, any>): Promise<AdminResult> {
  try {
    const { data, error } = await srv().sb().rpc(fn, args);
    if (error) throw error;
    await reload();
    return data === 'ok' ? 'ok' : (['not_allowed', 'bad_reason', 'no_photo'].includes(data) ? data : 'other');
  } catch (e) {
    return srv().errorKind(e) === 'offline' ? 'offline' : 'other';
  }
}
const okReason = (reason: ActionReason, note: string) => reason !== 'other' || note.trim().length >= 2;
const noticeLink = (notice: string, reason: string, note: string) => ({ screen: 'notices', params: { notice, reason, msg: note.trim() } });

export const adminApi = {
  async warn(adminId: string, userId: string, reason: ActionReason, note: string): Promise<AdminResult> {
    if (userId === adminId) return 'not_allowed';
    if (!okReason(reason, note)) return 'bad_reason';
    if (isServer()) return rpc('admin_warn_user', { p_user: userId, p_reason: reason, p_note: note.trim() });
    update((d) => {
      const u = d.users.find((x) => x.id === userId);
      if (!u) return;
      (u.warnings = u.warnings ?? []).unshift({ at: clockNow(), note: `${reason}${note.trim() ? ': ' + note.trim() : ''}`, by: adminId });
      const n = note.trim();
      notify(d, userId, { en: `Warning about your account: ${WARNING_TEXT[reason].en}${n ? ` Note from the team: ${n}` : ''}`, ar: `تنبيه بخصوص حسابك: ${WARNING_TEXT[reason].ar}${n ? ` ملاحظة من الفريق: ${n}` : ''}` }, noticeLink('warning', reason, n), 'warning');
      logAdmin(d, adminId, 'warn_user', `${u.name} · ${reason}`);
    });
    return 'ok';
  },
  async suspend(adminId: string, userId: string, reason: ActionReason, note: string): Promise<AdminResult> {
    if (userId === adminId) return 'not_allowed';
    if (!okReason(reason, note)) return 'bad_reason';
    if (isServer()) return rpc('admin_suspend_user', { p_user: userId, p_reason: reason, p_note: note.trim() });
    repo.adminSuspendUser(adminId, userId, `${reason}${note.trim() ? ': ' + note.trim() : ''}`);
    update((d) => notify(d, userId, { en: 'Your account is suspended. You can still read your messages and contact us.', ar: 'تم إيقاف حسابك. ما زال بإمكانك قراءة رسائلك والتواصل معنا.' }, noticeLink('suspended', reason, note), 'suspended'));
    return 'ok';
  },
  async unsuspend(adminId: string, userId: string): Promise<AdminResult> {
    if (userId === adminId) return 'not_allowed';
    if (isServer()) return rpc('admin_suspend', { p_user: userId, p_note: null });
    repo.adminSuspendUser(adminId, userId, null);
    return 'ok';
  },
  async hide(adminId: string, itemId: string, reason: ActionReason, note: string, message: string): Promise<AdminResult> {
    if (!okReason(reason, note)) return 'bad_reason';
    if (isServer()) return rpc('admin_hide_post', { p_post: itemId, p_hide: true, p_reason: hideReasonFor(reason), p_message: message, p_note: note.trim() });
    marketRepo.adminHidePost(adminId, itemId, true, hideReasonFor(reason), message, note.trim());
    return 'ok';
  },
  async removePhoto(adminId: string, userId: string, reason: ActionReason, note: string): Promise<AdminResult> {
    if (userId === adminId) return 'not_allowed';
    if (!okReason(reason, note)) return 'bad_reason';
    if (isServer()) {
      const r = await (require('./server/avatar') as typeof import('./server/avatar')).serverAdminRemoveAvatar(userId, reason, note.trim());
      return (['ok', 'not_allowed', 'bad_reason', 'no_photo', 'offline', 'file_kept'].includes(r) ? r : 'other') as AdminResult;
    }
    let res: AdminResult = 'ok';
    update((d) => {
      const u = d.users.find((x) => x.id === userId);
      if (!u?.avatar) { res = 'no_photo'; return; }
      u.avatar = undefined;
      notify(d, userId, { en: 'Your profile photo was removed because it does not follow the Terms of Use. You can add a different photo.', ar: 'تمت إزالة صورتك الشخصية لأنها لا تتوافق مع شروط الاستخدام. يمكنك إضافة صورة أخرى.' }, noticeLink('photo', reason, note), 'photo_removed');
      logAdmin(d, adminId, 'remove_avatar', `${u.name} · ${reason}`);
    });
    return res;
  },
  /** Close these reports with a note (e.g. "Warned: Bad behaviour"). */
  async close(adminId: string, reportIds: string[], note: string): Promise<AdminResult> {
    if (isServer()) {
      for (const id of reportIds) {
        try {
          const { data, error } = await srv().sb().rpc('admin_close_report', { p_report: id, p_note: note });
          if (error) throw error;
          if (data !== 'ok') return 'not_allowed';
        } catch (e) {
          return srv().errorKind(e) === 'offline' ? 'offline' : 'other';
        }
      }
      await reload();
      return 'ok';
    }
    reportIds.forEach((id) => marketRepo.adminCloseReport(adminId, id, note));
    return 'ok';
  },
};
