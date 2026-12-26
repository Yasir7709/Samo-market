/**
 * Clearly offensive, sexual, hateful or threatening words (Arabic and English), checked on the phone before sending —
 * the server checks again with the same rules (supabase/setup.sql: has_offensive). Whole words only, so normal words
 * pass ("class", "assistant", "مكسيكي"); different spellings are caught (Arabic letter forms and marks, look-alike digits
 * 0 1 3 4 @ $, letters repeated 3 or more times, ال / و / ب / لل in front, English plural -s). Admin edits the list.
 */
import { norm } from './market';

/** The same starting list as setup.sql (the server list, once loaded, is used instead). */
const DEFAULT_WORDS = [
  'fuck', 'fucking', 'motherfucker', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'whore', 'slut', 'bastard',
  'nigger', 'nigga', 'faggot', 'retard', 'porn', 'rape', 'rapist', 'kill you', 'i will kill',
  'شرموط', 'شرموطه', 'عاهره', 'قحبه', 'منيوك', 'منيك', 'متناك', 'نيك', 'زب', 'كس امك', 'كسمك', 'طيز',
  'خول', 'لوطي', 'سكس', 'يلعن ابوك', 'يلعن امك', 'ابن الكلب', 'ابن القحبه', 'بقتلك', 'اقتلك', 'راح اقتلك',
];
let words: string[] = DEFAULT_WORDS;
/** The list from the server (blocked_words), when it is loaded. */
export function setWordList(list: string[]) {
  if (list.length) words = list;
}
export const wordList = () => words;

const LOOK = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '@': 'a', $: 's' } as Record<string, string>;
function offenseNorm(t: string) {
  const n = norm(t ?? '').toLowerCase().replace(/[0134@$]/g, (c) => LOOK[c] ?? c).replace(/(.)\1{2,}/g, '$1');
  return ' ' + n.replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim() + ' ';
}
/** Does the text have this one word? (the same rules; setup.sql: has_word) */
export function hasWord(t: string | undefined | null, w: string): boolean {
  if (!t || !t.trim()) return false;
  const n = offenseNorm(t);
  const x = offenseNorm(w).trim();
  if (!x) return false;
  return [x, x + 's', 'ال' + x, 'و' + x, 'وال' + x, 'بال' + x, 'لل' + x, 'ب' + x].some((v) => n.includes(' ' + v + ' '));
}
/** When Admin adds a word: the visible posts (on sale or on hold, not hidden) that already have it (setup.sql: admin_posts_with_word). */
export function postsWithWord<T extends { status: string; hidden?: boolean; title: { en?: string; ar?: string }; description: { en?: string; ar?: string }; issue?: string }>(items: T[], w: string): T[] {
  return items.filter((it) => !it.hidden && (it.status === 'active' || it.status === 'hold')
    && [it.title.en, it.title.ar, it.description.en, it.description.ar, it.issue].some((t) => hasWord(t, w)));
}
export function hasOffensive(t: string | undefined | null): boolean {
  if (!t || !t.trim()) return false;
  return words.some((w) => hasWord(t, w));
}
