/**
 * Which data the app uses: the real server (Supabase) or demo data on the phone.
 * Set in src/config/server.ts (DATA_MODE). The web preview can still show demo data:
 * the side-by-side preview and links with a demo account (?as=u_user1) or ?data=demo use demo mode — only on this
 * computer (the public website always uses DATA_MODE, see src/core/site.ts).
 */
import { Platform } from 'react-native';
import { DATA_MODE } from '../config/server';
import { previewQuery, previewSearch, PUBLIC_SITE } from '../core/site';

function decide(): 'server' | 'demo' {
  const forced = (globalThis as any).__VM_DATA_MODE;
  if (forced === 'demo' || forced === 'server') return forced; // tests
  // The public website: always the real server. ?data=demo, ?as=… and a wide window do nothing there.
  if (PUBLIC_SITE) return DATA_MODE;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const q = previewQuery();
    const d = q.get('data');
    if (d === 'demo' || d === 'server') return d;
    const as = q.get('as');
    if (as && as.startsWith('u_')) return 'demo';
    const wide = (window.innerWidth || 0) >= 1000 && !previewSearch().includes('single');
    if (wide) return 'demo'; // the three-phone preview shares demo data
  }
  return DATA_MODE;
}

const MODE = decide();
export const dataMode = () => MODE;
export const isServer = () => MODE === 'server';
export const isDemo = () => MODE === 'demo';
