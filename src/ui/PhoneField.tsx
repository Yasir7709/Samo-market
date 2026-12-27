import { usePhoneRequired } from '../data/appSettings';
/**
 * Phone number field: country code (starts at +966 Saudi Arabia, can be changed) and the number.
 * Accepts 05…, 5…, +966… and Arabic digits (٠٥…). Shows a clear message beside the field and
 * "Other users can't see your number." underneath.
 */
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { TextInput } from './TextBox';
import { useL } from '../core/ctx';
import { COUNTRIES, countryOf } from '../data/phone';
import { C, F, R } from '../theme';
import { Icon } from './Icon';
import { Sheet, T } from './kit';

export function PhoneField({ value, country, onChange, error, label, hint = true, autoFocus }: {
  value: string; country: string; onChange: (text: string, country: string) => void; error?: string; label?: string; hint?: boolean; autoFocus?: boolean;
}) {
  const L = useL();
  const [open, setOpen] = useState(false);
  const required = usePhoneRequired();
  const c = countryOf(country);
  return (
    <View>
      <T size={15} w="s" style={{ marginBottom: 8 }}>{label ?? (required ? L.t('phPhone') : L.t('phOptLabel'))}</T>
      {/* Numbers read left to right in both languages. */}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable accessibilityLabel={L.t('phCountry')} onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.card, borderRadius: R.field, borderWidth: 1, borderColor: error ? C.brown : C.border, paddingHorizontal: 12, minHeight: 52 }}>
          <T size={18}>{c.flag}</T>
          <T ltr size={16} w="s">{`+${c.dial}`}</T>
          <Icon name="down" size={14} color={C.sub} />
        </Pressable>
        <View style={{ flex: 1, backgroundColor: C.card, borderRadius: R.field, borderWidth: 1, borderColor: error ? C.brown : C.border, paddingHorizontal: 14, minHeight: 52, justifyContent: 'center' }}>
          <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'}
            value={value}
            onChangeText={(t) => onChange(t.replace(/[^\d٠-٩۰-۹+\s()-]/g, '').slice(0, 20), country)}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            autoFocus={autoFocus}
            placeholder={country === 'SA' ? '05X XXX XXXX' : ''}
            placeholderTextColor={C.placeholder}
            style={{ fontFamily: F.regular, fontSize: 16, color: C.ink, textAlign: 'left', writingDirection: 'ltr', minHeight: 50, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) }}
          />
        </View>
      </View>
      {error ? <T size={13} w="s" color={C.brown} style={{ marginTop: 6 }}>{error}</T> : null}
      {hint ? <View style={{ flexDirection: L.row, alignItems: 'center', gap: 6, marginTop: 6 }}><Icon name="shield" size={14} color={C.primary} /><View style={{ flex: 1 }}><T size={13} color={C.sub}>{required ? L.t('phHint') : L.t('phOptHint')}</T></View></View> : null}
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <T size={20} w="b">{L.t('phCountry')}</T>
        <View style={{ marginTop: 10 }}>
          {COUNTRIES.map((x) => (
            <Pressable key={x.code} onPress={() => { onChange(value, x.code); setOpen(false); }} style={{ flexDirection: L.row, alignItems: 'center', gap: 12, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: C.border }}>
              <T size={20}>{x.flag}</T>
              <View style={{ flex: 1 }}><T size={16} w={x.code === country ? 'b' : 'r'}>{L.tr(x.name)}</T></View>
              <T ltr size={15} color={C.sub}>{`+${x.dial}`}</T>
            </Pressable>
          ))}
        </View>
      </Sheet>
    </View>
  );
}
(PhoneField as any).isSheet = false;

/** The message beside the field for a check result. */
export function phoneMessage(L: ReturnType<typeof useL>, kind: 'missing' | 'invalid' | 'used' | null): string {
  return kind === 'missing' ? L.t('phMissing') : kind === 'invalid' ? L.t('phInvalid') : kind === 'used' ? L.t('phUsed') : '';
}
