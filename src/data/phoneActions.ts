/**
 * Phone actions used by the screens (sign-up check, add or change my phone). Demo mode works on the phone's data;
 * server mode replaces these with the server versions (src/data/server/actions.ts → installServerPhone).
 * A number is only ever shown to its owner and to Admin.
 */
import { state, update } from './core';
import { normalizeRaw } from './phone';

export type PhoneCheck = 'ok' | 'invalid' | 'used' | 'offline';
export type PhoneSet = 'ok' | 'invalid' | 'used' | 'reauth' | 'wrong_password' | 'offline' | 'other';

const usedBy = (e164: string) => state.db.users.find((u) => !u.deleted && u.phone && normalizeRaw(u.phone) === e164);

export const phoneApi = {
  /** Remove my phone number (allowed while it is optional). */
  remove: async (userId: string): Promise<'ok' | 'required' | 'offline' | 'other'> => {
    update((d) => { const u = d.users.find((x) => x.id === userId); if (u) Object.assign(u, { phone: '', phoneVerified: false }); });
    return 'ok';
  },
  /** Before sign-up: is this number valid and free? (never says whose number it is) */
  check: async (e164: string | null): Promise<PhoneCheck> => {
    const n = normalizeRaw(e164);
    if (!n) return 'invalid';
    return usedBy(n) ? 'used' : 'ok';
  },
  /** Add or change my phone. Changing asks for the password (on the server the password is checked by logging in again). */
  set: async (userId: string, e164: string | null, _password?: string): Promise<PhoneSet> => {
    const n = normalizeRaw(e164);
    if (!n) return 'invalid';
    const other = usedBy(n);
    if (other && other.id !== userId) return 'used';
    update((d) => {
      const u = d.users.find((x) => x.id === userId);
      if (u) Object.assign(u, { phone: n, phoneVerified: false });
    });
    return 'ok';
  },
};
