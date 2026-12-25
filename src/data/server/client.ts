/**
 * The Supabase connection. The login session is kept in the phone's secure storage
 * (iPhone Keychain / Android Keystore via expo-secure-store), split into small parts because
 * secure storage holds about 2 KB per item. The web preview uses the browser's storage.
 */
import 'react-native-url-polyfill/auto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../config/server';

const PART = 1800;
const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

function secureStorage() {
  if (Platform.OS === 'web') {
    return {
      getItem: async (k: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)),
      setItem: async (k: string, v: string) => { if (typeof localStorage !== 'undefined') localStorage.setItem(k, v); },
      removeItem: async (k: string) => { if (typeof localStorage !== 'undefined') localStorage.removeItem(k); },
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const SS = require('expo-secure-store');
  const opts = { keychainAccessible: SS.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  return {
    async getItem(key: string) {
      try {
        const k = safeKey(key);
        const n = Number(await SS.getItemAsync(`${k}.n`, opts));
        if (!n) return null;
        let out = '';
        for (let i = 0; i < n; i++) {
          const part = await SS.getItemAsync(`${k}.${i}`, opts);
          if (part == null) return null;
          out += part;
        }
        return out;
      } catch {
        return null; // unreadable (e.g. after restoring a backup): the person logs in again
      }
    },
    async setItem(key: string, value: string) {
      const k = safeKey(key);
      const old = Number(await SS.getItemAsync(`${k}.n`, opts)) || 0;
      const n = Math.max(1, Math.ceil(value.length / PART));
      for (let i = 0; i < n; i++) await SS.setItemAsync(`${k}.${i}`, value.slice(i * PART, (i + 1) * PART), opts);
      for (let i = n; i < old; i++) await SS.deleteItemAsync(`${k}.${i}`, opts);
      await SS.setItemAsync(`${k}.n`, String(n), opts);
    },
    async removeItem(key: string) {
      const k = safeKey(key);
      const n = Number(await SS.getItemAsync(`${k}.n`, opts)) || 0;
      for (let i = 0; i < n; i++) await SS.deleteItemAsync(`${k}.${i}`, opts);
      await SS.deleteItemAsync(`${k}.n`, opts);
    },
  };
}

let client: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        storage: secureStorage(),
        storageKey: 'vm-auth',
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: Platform.OS === 'web',
      },
      realtime: { params: { eventsPerSecond: 10 } },
    });
  }
  return client;
}

/** Plain-language reason for an error (never the raw technical text). */
export function errorKind(e: any): 'contact_info' | 'too_many' | 'offline' | 'auth' | 'too_fast' | 'not_allowed' | 'exists' | 'weak' | 'unconfirmed' | 'missing_setup' | 'other' {
  const m = String(e?.message ?? e ?? '').toLowerCase();
  const code = String(e?.code ?? '');
  if (m.includes('contact_info')) return 'contact_info';
  if (m.includes('too_many')) return 'too_many';
  if (m.includes('network') || m.includes('fetch') || m.includes('timeout') || m.includes('offline')) return 'offline';
  if (m.includes('too_fast') || m.includes('rate limit') || code === '429') return 'too_fast';
  if (m.includes('invalid login') || m.includes('invalid_credentials')) return 'auth';
  if (m.includes('email not confirmed')) return 'unconfirmed';
  if (m.includes('already registered') || m.includes('already been registered') || m.includes('user_already_exists')) return 'exists';
  if (m.includes('password') && (m.includes('short') || m.includes('weak') || m.includes('least'))) return 'weak';
  if (code === '42P01' || code === 'PGRST202' || code === 'PGRST205' || m.includes('could not find the function') || m.includes('does not exist')) return 'missing_setup';
  if (code === '42501' || m.includes('not_allowed') || m.includes('permission') || m.includes('row-level security')) return 'not_allowed';
  return 'other';
}
