/**
 * Server settings — the ONE place to connect a real backend later.
 *
 * Today the app saves everything on the phone (see src/data/repo.ts), so this stays off.
 * To add a server later, use Supabase (free tier):
 *   1. Create a project at supabase.com.
 *   2. Put its Project URL and the PUBLIC "anon" key below (never a service_role / secret key).
 *   3. Switch `enabled` to true and implement the same functions of src/data/repo.ts with Supabase calls.
 *
 * Never put secret keys in this file or anywhere in the app code.
 */
export const SERVER = {
  enabled: false,
  provider: 'supabase' as const,
  supabaseUrl: '', // e.g. https://YOUR-PROJECT.supabase.co
  supabaseAnonKey: '', // public anon key only
};
