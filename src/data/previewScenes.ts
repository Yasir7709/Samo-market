/**
 * Web preview only (demo mode, for pictures and tests): ?scene=moderation adds sample reports, a reported chat with an
 * offensive message, a warning and unread alerts. Never used in the phone app or with the real server.
 */
import { clockNow } from '../core/clock';
import { update } from './core';
import { isServer } from './mode';
import { previewSearch } from '../core/site';

const previewQuery = () => (/single/.test(previewSearch()) ? previewSearch() : ''); // empty on the public website
/** Web preview only (demo): ?badgeN=12 shows this number on the bell and on Chats (pictures of 1, 9, 12 and 120). */
export function previewBadge(): number | null {
  if (isServer()) return null;
  const m = /[?&]badgeN=(\d+)/.exec(previewQuery());
  return m ? Number(m[1]) : null;
}

export function applyPreviewScene(name: string | null, me: string | null) {
  if (!name || isServer()) return;
  // ?scene=live: 6 seconds after opening, 4 messages from one chat arrive quickly (the banner must update, not queue).
  if (name === 'live' && me) {
    [0, 1, 2, 3].forEach((i) => setTimeout(() => update((d) => {
      d.notices.push({ id: `n_live_${Date.now()}_${i}`, userId: me, text: { en: `⁨ياسر⁩: ⁨Message ${i + 1}⁩`, ar: `⁨ياسر⁩: ⁨رسالة ${i + 1}⁩` }, at: clockNow(), link: { screen: 'chat', params: { chatId: 'c_sofa_u2', from: 'u_user2' } }, kind: 'message' } as any);
    }), 6000 + i * 400));
    return;
  }
  if (name !== 'moderation') return;
  const now = clockNow();
  const H = 3600000;
  update((d) => {
    const first = !d.reports.some((r) => r.id === 'r_scene1');
    const chat = d.chats.find((c) => c.id === 'c_sofa_u2');
    if (chat && !chat.messages.some((m) => m.id === 'm_scene_bad')) chat.messages.push({ id: 'm_scene_bad', from: chat.buyerId, text: 'this is shit', at: now - 2 * H, flagged: true } as any);
    const ar = d.users.find((u) => u.id === 'u_user2');
    if (ar) ar.name = 'ياسر';
    if (first) d.reports.push(
      { id: 'r_scene1', kind: 'user', targetId: 'u_user2', by: 'u_user1', reason: 'rPhoto', note: 'The photo is not a person.', at: now - 1 * H, status: 'open', chatId: 'c_sofa_u2' },
      { id: 'r_scene2', kind: 'user', targetId: 'u_user2', by: 'u_user3', reason: 'rScam', at: now - 3 * H, status: 'open' },
      { id: 'r_scene3', kind: 'user', targetId: 'u_user3', by: 'u_user1', reason: 'rBlocked', at: now - 14 * H, status: 'open' },
      { id: 'r_scene4', kind: 'user', targetId: 'u_user3', by: 'u_user2', reason: 'rOther', at: now - 30 * H, status: 'closed', closedNote: 'Warned: Bad behaviour', closedAt: now - 20 * H },
    );
    if (me && !d.notices.some((n) => n.id === `n_scene_h_${me}`)) {
      const add = (id: string, en: string, ar2: string, link: any, kind?: string, ago = 0, read = false) => d.notices.push({ id: `${id}_${me}`, userId: me, text: { en, ar: ar2 }, at: now - ago, link, kind, readAt: read ? now : undefined } as any);
      add('n_scene_w', 'Warning about your account: We received a report about your messages. Please speak to others with respect. If it happens again, your account may be suspended.', 'تنبيه بخصوص حسابك: وصلنا بلاغ بخصوص رسائلك. نرجو احترام الآخرين في الحديث. وفي حال تكرار ذلك قد يتم إيقاف حسابك.', { screen: 'notices', params: { notice: 'warning', reason: 'behaviour', msg: '' } }, 'warning', 30 * 60000, true);
      for (let i = 1; i <= 4; i++) add(`n_scene_m${i}`, `⁨ياسر⁩: ⁨${i === 4 ? 'sent a message' : 'Is it still available?'}⁩`, `⁨ياسر⁩: ⁨${i === 4 ? 'أرسل رسالة' : 'هل ما زال متوفرًا؟'}⁩`, { screen: 'chat', params: { chatId: 'c_sofa_u2', from: 'u_user2' } }, 'message', i * 60000);
      if (d.users.find((u) => u.id === me)?.admin) {
        add('n_scene_r', 'New report to check.', 'بلاغ جديد للمراجعة.', { screen: 'adminReports' }, undefined, 5 * 60000);
        if (!d.reports.some((r) => r.id === 'r_scene_self')) d.reports.push({ id: 'r_scene_self', kind: 'user', targetId: me, by: 'u_user3', reason: 'rOther', at: now - 2 * H, status: 'open' });
      }
      add('n_scene_h', 'Sara put your City bike on hold and will pay when you meet.', 'حجزت سارة دراجتك وستدفع عند اللقاء.', { screen: 'myPosts' }, undefined, 10 * 60000);
    }
  });
}
