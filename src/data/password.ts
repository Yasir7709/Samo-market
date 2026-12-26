/**
 * Password rules for a NEW password (new account, new password after "Forgot password?", changing the password):
 * at least 8 characters, one capital letter (A-Z), one small letter (a-z) and one number (0-9 only).
 * Logging in never checks these rules, so older passwords still work.
 * The same rules can be set in Supabase (Authentication → Providers → Email → password requirements).
 */
export type PwCheck = { length: boolean; upper: boolean; lower: boolean; digit: boolean; arabicDigits: boolean };

export function checkPassword(pw: string): PwCheck {
  return {
    length: pw.length >= 8,
    upper: /[A-Z]/.test(pw),
    lower: /[a-z]/.test(pw),
    digit: /[0-9]/.test(pw),
    // Arabic or Persian digits are not counted: the person is told to use 0-9.
    arabicDigits: /[٠-٩۰-۹]/.test(pw),
  };
}
export const passwordOk = (pw: string) => {
  const c = checkPassword(pw);
  return c.length && c.upper && c.lower && c.digit;
};
/** For the iPhone's strong-password suggestion (it then suggests one that follows these rules). */
export const PASSWORD_RULES_IOS = 'minlength: 8; required: upper; required: lower; required: digit;';

/** Supabase's password answers: the same password again, a weak password, or an expired code / login (else null). */
export function passwordProblem(e: any): 'same_password' | 'weak' | 'expired' | null {
  const code = String(e?.code ?? '');
  const m = String(e?.message ?? '').toLowerCase();
  if (code === 'same_password' || m.includes('different from the old password') || m.includes('same password')) return 'same_password';
  if (code === 'weak_password' || (m.includes('password') && (m.includes('weak') || m.includes('should contain') || m.includes('at least') || m.includes('short')))) return 'weak';
  if (code === 'session_not_found' || code === 'reauthentication_needed' || code === 'otp_expired' || m.includes('session missing') || m.includes('expired') || m.includes('jwt')) return 'expired';
  return null;
}
