/**
 * No phone numbers, emails or links in post titles and descriptions (Arabic digits too).
 * Prices, sizes, years and model numbers still work. The server uses the same rules (public.has_contact in
 * supabase/setup.sql); scripts/db-test.mjs checks both give the same answer.
 */
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
const latin = (s: string) => s.replace(/[٠-٩۰-۹]/g, (c) => String(AR_DIGITS.indexOf(c) % 10));

/** Looks like a phone number (also written with spaces, dashes, dots or brackets). */
export function hasPhone(t: string | undefined | null): boolean {
  if (!t || !t.trim()) return false;
  const s = latin(t.toLowerCase());
  if (/[0-9]{10,}/.test(s)) return true;
  const m = s.replace(/([0-9])[\s()._/-]+(?=[0-9])/g, '$1');
  return /(^|[^0-9])(00|\+)?966[0-9]{8,9}([^0-9]|$)/.test(m) || /(^|[^0-9])0?5[0-9]{8}([^0-9]|$)/.test(m) || /\+[0-9]{9,}/.test(m) || /[0-9]{11,}/.test(m);
}

/** A phone number, an email or a link. */
export function hasContactInfo(t: string | undefined | null): boolean {
  if (!t || !t.trim()) return false;
  const s = latin(t.toLowerCase());
  if (/[a-z0-9._%+-]+\s*@\s*[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/.test(s)) return true;
  if (/(https?:\/\/|www\.|wa\.me|t\.me\/)/.test(s)) return true;
  if (/[a-z0-9-]+\.(com|net|org|sa|me|io|co|ly|info|biz|app|link|site|online|store|shop)([^a-z0-9]|$)/.test(s)) return true;
  return hasPhone(t);
}

/** Samples used by the tests (the server must agree on every one). */
export const CONTACT_SAMPLES: [string, boolean][] = [
  ['Call 0551234567', true], ['كنبة ٠٥٥١٢٣٤٥٦٧', true], ['call me 055 123 4567', true], ['WhatsApp +966 55 123 4567', true], ['00966551234567', true],
  ['mail me at seller@example.com', true], ['photos on www.example.com', true], ['see example.sa/item', true], ['wa.me/966551234567', true], ['تواصل ٠٥٥-١٢٣-٤٥٦٧', true],
  ['iPhone 13 Pro 256GB 2023', false], ['Model A2638, 6.1 inch, battery 89%', false], ['size 120 x 200 cm, SAR 1,500', false], ['سعر 1500 ريال موديل 2022', false],
  ['Shoe sizes 40 41 42 43', false], ['TV 55 inch 4K, 2021', false], ['RTX 3080 10GB', false], ['Galaxy SM-G991B', false], ['Price 2,400', false], ['5 chairs and 1 table', false],
];
