/**
 * Password fields: an eye button to show or hide each password, paste allowed, and the iPhone can suggest and save a
 * strong password that follows the rules (passwordRules). For a NEW password: "Password" + "Confirm password", a small
 * live list under the first field (ticked when done), "Passwords do not match." under the second, and a note when
 * Arabic digits are typed. Logging in uses one field and no rules.
 */
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { TextInput } from './TextBox';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useL } from '../core/ctx';
import { checkPassword, PASSWORD_RULES_IOS } from '../data/password';
import { C, F, R } from '../theme';
import { T } from './kit';

function Eye({ open }: { open: boolean }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
      <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" stroke={C.sub} strokeWidth={1.8} strokeLinejoin="round" />
      <Circle cx={12} cy={12} r={3} stroke={C.sub} strokeWidth={1.8} />
      {!open ? <Line x1={4} y1={20} x2={20} y2={4} stroke={C.sub} strokeWidth={1.8} strokeLinecap="round" /> : null}
    </Svg>
  );
}

/** One password field with the eye button. */
export function PasswordInput({ label, value, onChange, error, isNew, onSubmit, autoFocus }: {
  label: string; value: string; onChange: (v: string) => void; error?: boolean; isNew?: boolean; onSubmit?: () => void; autoFocus?: boolean;
}) {
  const L = useL();
  const [show, setShow] = useState(false);
  return (
    <View>
      <T size={15} w="s" style={{ marginBottom: 8 }}>{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: R.field, borderWidth: 1, borderColor: error ? C.brown : C.border, paddingHorizontal: 14, minHeight: 52, gap: 8 }}>
        <TextInput
          keyboardAppearance={C.dark ? 'dark' : 'light'}
          value={value}
          onChangeText={onChange}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={autoFocus}
          maxLength={72}
          onSubmitEditing={onSubmit}
          // New password: the iPhone can suggest (and save) a strong one that follows the rules. Log in: the saved one.
          textContentType={isNew ? 'newPassword' : 'password'}
          autoComplete={isNew ? 'new-password' : 'password'}
          {...(Platform.OS === 'ios' && isNew ? ({ passwordRules: PASSWORD_RULES_IOS } as any) : null)}
          style={{ flex: 1, minWidth: 0, fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: 'left', writingDirection: 'ltr', paddingVertical: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) }}
        />
        <Pressable onPress={() => setShow((v) => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={L.t(show ? 'pwHide' : 'pwShow')} style={{ padding: 4 }}>
          <Eye open={show} />
        </Pressable>
      </View>
    </View>
  );
}

/** "Password" + "Confirm password" for a new password, with the live list. serverError: shown under the first field. */
export function NewPasswordFields({ value, onChange, confirm, onConfirm, serverError, showAll }: {
  value: string; onChange: (v: string) => void; confirm: string; onConfirm: (v: string) => void; serverError?: string; showAll?: boolean;
}) {
  const L = useL();
  const c = checkPassword(value);
  const mismatch = !!confirm && confirm !== value;
  const line = (ok: boolean, key: string) => (
    <View key={key} style={{ flexDirection: L.row, alignItems: 'center', gap: 8 }}>
      <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: ok ? C.btn : 'transparent', borderWidth: ok ? 0 : 1.5, borderColor: showAll && !ok ? C.brown : C.dim, alignItems: 'center', justifyContent: 'center' }}>
        {ok ? <T size={12} w="b" color={C.white} center lh={14}>✓</T> : null}
      </View>
      <T size={13} color={ok ? C.primary : showAll ? C.brown : C.sub} w={ok ? 's' : 'r'}>{L.t(key as any)}</T>
    </View>
  );
  return (
    <View>
      <PasswordInput label={L.t('pwPassword')} value={value} onChange={onChange} isNew error={!!serverError} />
      {serverError ? <T size={13} w="s" color={C.brown} style={{ marginTop: 6 }}>{serverError}</T> : null}
      {/* A small live list: each line is ticked when it is done. */}
      <View style={{ gap: 6, marginTop: 10 }}>
        {line(c.length, 'pwLen')}
        {line(c.upper, 'pwUpper')}
        {line(c.lower, 'pwLower')}
        {line(c.digit, 'pwDigit')}
      </View>
      {c.arabicDigits ? <T size={13} w="s" color={C.brown} style={{ marginTop: 6 }}>{L.t('pwArabicDigits')}</T> : null}
      <View style={{ marginTop: 16 }}>
        <PasswordInput label={L.t('pwConfirm')} value={confirm} onChange={onConfirm} isNew error={mismatch} />
        {mismatch ? <T size={13} w="s" color={C.brown} style={{ marginTop: 6 }}>{L.t('pwMismatch')}</T> : null}
      </View>
    </View>
  );
}
