/**
 * Phone numbers: one international format for everyone (+9665XXXXXXXX for Saudi numbers).
 * Accepts 05…, 5…, +966…, 00966… and Arabic digits (٠٥…). Another country can be chosen.
 * The server uses the same rules (public.normalize_phone in supabase/setup.sql); scripts/db-test.mjs checks both agree.
 * Only the owner and Admin ever see a number.
 */
export type Country = { code: string; dial: string; flag: string; name: { en: string; ar: string } };

export const COUNTRIES: Country[] = [
  { code: 'SA', dial: '966', flag: '🇸🇦', name: { en: 'Saudi Arabia', ar: 'السعودية' } },
  { code: 'AE', dial: '971', flag: '🇦🇪', name: { en: 'UAE', ar: 'الإمارات' } },
  { code: 'KW', dial: '965', flag: '🇰🇼', name: { en: 'Kuwait', ar: 'الكويت' } },
  { code: 'BH', dial: '973', flag: '🇧🇭', name: { en: 'Bahrain', ar: 'البحرين' } },
  { code: 'QA', dial: '974', flag: '🇶🇦', name: { en: 'Qatar', ar: 'قطر' } },
  { code: 'OM', dial: '968', flag: '🇴🇲', name: { en: 'Oman', ar: 'عُمان' } },
  { code: 'JO', dial: '962', flag: '🇯🇴', name: { en: 'Jordan', ar: 'الأردن' } },
  { code: 'EG', dial: '20', flag: '🇪🇬', name: { en: 'Egypt', ar: 'مصر' } },
  { code: 'SD', dial: '249', flag: '🇸🇩', name: { en: 'Sudan', ar: 'السودان' } },
  { code: 'YE', dial: '967', flag: '🇾🇪', name: { en: 'Yemen', ar: 'اليمن' } },
  { code: 'IN', dial: '91', flag: '🇮🇳', name: { en: 'India', ar: 'الهند' } },
  { code: 'PK', dial: '92', flag: '🇵🇰', name: { en: 'Pakistan', ar: 'باكستان' } },
  { code: 'BD', dial: '880', flag: '🇧🇩', name: { en: 'Bangladesh', ar: 'بنغلاديش' } },
  { code: 'PH', dial: '63', flag: '🇵🇭', name: { en: 'Philippines', ar: 'الفلبين' } },
  { code: 'GB', dial: '44', flag: '🇬🇧', name: { en: 'United Kingdom', ar: 'المملكة المتحدة' } },
  { code: 'US', dial: '1', flag: '🇺🇸', name: { en: 'United States', ar: 'الولايات المتحدة' } },
];
export const DEFAULT_COUNTRY = 'SA';
export const countryOf = (code: string) => COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];

const AR = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
const latin = (s: string) => s.replace(/[٠-٩۰-۹]/g, (c) => String(AR.indexOf(c) % 10));
const clean = (s: string) => latin(s).replace(/[\s().-]/g, '');

/** The same steps as the server's normalize_phone (for a number already starting with + or 00, or a Saudi number). */
export function normalizeRaw(p: string | null | undefined): string | null {
  if (p == null) return null;
  let s = clean(p);
  if (/^00[1-9]/.test(s)) s = '+' + s.slice(2);
  if (/^\+96605[0-9]{8}$/.test(s)) s = '+966' + s.slice(5);
  if (/^05[0-9]{8}$/.test(s)) s = '+966' + s.slice(1);
  else if (/^5[0-9]{8}$/.test(s)) s = '+966' + s;
  else if (/^9665[0-9]{8}$/.test(s)) s = '+' + s;
  if (!/^\+[1-9][0-9]{7,14}$/.test(s)) return null;
  if (/^\+966/.test(s) && !/^\+9665[0-9]{8}$/.test(s)) return null;
  return s;
}
/** A number typed for another country (without its code) → +<code><number>. */
export function toInternational(input: string, country: string): string {
  const s = clean(input);
  if (s.startsWith('+') || s.startsWith('00') || country === 'SA') return s;
  return '+' + countryOf(country).dial + s.replace(/^0+/, '');
}
export function normalizePhone(input: string, country = DEFAULT_COUNTRY): { e164: string | null; error?: 'empty' | 'invalid' } {
  if (!input || !clean(input)) return { e164: null, error: 'empty' };
  const e164 = normalizeRaw(toInternational(input, country));
  return e164 ? { e164 } : { e164: null, error: 'invalid' };
}
/** Shown only to the owner and Admin: +966 51 234 5678. */
export function displayPhone(e164?: string | null): string {
  if (!e164) return '';
  const m = e164.match(/^\+966(5\d)(\d{3})(\d{4})$/);
  // The left-to-right mark keeps the + in front in Arabic pages.
  return '\u2066' + (m ? `+966 ${m[1]} ${m[2]} ${m[3]}` : e164) + '\u2069';
}
/** For Admin search: digits only, Saudi numbers also without the country code. */
export function phoneSearchKey(s: string): string {
  const d = latin(s).replace(/\D/g, '');
  return d.replace(/^00/, '').replace(/^9660?/, '').replace(/^0/, '');
}

/** Samples used by the tests (the server must give the same answer). */
export const PHONE_SAMPLES: [string, string, string | null][] = [
  ['0512345678', 'SA', '+966512345678'], ['512345678', 'SA', '+966512345678'], ['+966512345678', 'SA', '+966512345678'],
  ['٠٥١٢٣٤٥٦٧٨', 'SA', '+966512345678'], ['00966 51 234 5678', 'SA', '+966512345678'], ['+966 0512345678', 'SA', '+966512345678'],
  ['051 234 5678', 'SA', '+966512345678'], ['051234567', 'SA', null], ['0412345678', 'SA', null], ['12345', 'SA', null], ['abc', 'SA', null],
  ['+9665123', 'SA', null], ['0501234567', 'AE', '+971501234567'], ['501234567', 'AE', '+971501234567'], ['07911 123456', 'GB', '+447911123456'],
  ['+447911123456', 'GB', '+447911123456'], ['+966612345678', 'SA', null],
];
