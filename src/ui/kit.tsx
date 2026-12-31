import RA, { FadeIn as RFadeIn, FadeOut as RFadeOut, runOnJS, SlideInDown as RSlideInDown, SlideOutDown as RSlideOutDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Image, Platform, Pressable, RefreshControl, ScrollView, StyleProp, Text, TextInputProps, TextStyle, View, ViewStyle,
} from 'react-native';
import { TextInput } from './TextBox';
import { picResolvers, picUri } from '../core/pics';
import { closeOnTap, useKbInset, useKeyboard } from './keyboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import { Art } from '../art/Art';
import { useApp, useL } from '../core/ctx';
import { BTN_H, C, F, PAD, R } from '../theme';
import { Icon, IconName } from './Icon';
import { usePageActive } from '../core/stack';
import { previewSearch } from '../core/site';
import { addBackLayer } from '../core/webBack';

// ---------- text ----------
type W = 'r' | 'm' | 's' | 'b';
const FAM: Record<W, string> = { r: F.regular, m: F.medium, s: F.semibold, b: F.bold };
const PREVIEW_SCALE = (() => {
  if (!/single/.test(previewSearch())) return 1; // never on the public website
  const m = /[?&]textScale=([\d.]+)/.exec(previewSearch());
  return m ? Math.min(2, Math.max(1, Number(m[1]))) : 1;
})();

export function T({
  children, size = 16, w = 'r', color = C.ink, align, style, center, lh, onPress, selectable, ltr, auto, lines,
}: {
  children: React.ReactNode; size?: number; w?: W; color?: string; align?: 'left' | 'right' | 'center'; style?: StyleProp<TextStyle>;
  center?: boolean; lh?: number; onPress?: () => void; selectable?: boolean; ltr?: boolean;
  /** User text (messages, previews, titles, descriptions): the direction comes from the text itself, so an Arabic
   *  sentence on an English screen keeps its full stop on the right side (and English on an Arabic screen too). */
  auto?: boolean;
  /** Cut to this many lines with "…". */
  lines?: number;
}) {
  const L = useL();
  // ltr: phone numbers and codes always read left to right, even inside Arabic text.
  const own = auto ? textIsRtl(children) : undefined;
  const dirRtl = own ?? (L.rtl && !ltr);
  const s = Math.round(Math.max(12, size) * PREVIEW_SCALE);
  return (
    <Text
      {...(Platform.OS === 'web' ? ({ dir: dirRtl ? 'rtl' : 'ltr' } as any) : null)}
      onPress={onPress}
      selectable={selectable}
      numberOfLines={lines}
      ellipsizeMode={lines ? 'tail' : undefined}
      style={[
        {
          fontFamily: FAM[w], fontSize: s, color, lineHeight: lh ? Math.round(lh * PREVIEW_SCALE) : Math.round(s * (L.rtl ? 1.55 : 1.4)),
          textAlign: center ? 'center' : align ?? L.align, writingDirection: dirRtl ? 'rtl' : 'ltr',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** Right-to-left text? Decided by the first letter that has a direction (Arabic or Latin). */
export function textIsRtl(x: React.ReactNode): boolean | undefined {
  const str = Array.isArray(x) ? x.filter((p) => typeof p === 'string' || typeof p === 'number').join('') : typeof x === 'string' || typeof x === 'number' ? String(x) : '';
  const m = str.match(/[\u0590-\u08FF\uFB1D-\uFEFC]|[A-Za-z\u00C0-\u024F]/);
  if (!m) return undefined;
  return /[\u0590-\u08FF\uFB1D-\uFEFC]/.test(m[0]);
}

// ---------- layout ----------
export function Row({ children, style, gap, align = 'center' }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number; align?: ViewStyle['alignItems'] }) {
  const L = useL();
  return <View style={[{ flexDirection: L.row, alignItems: align, gap }, style]}>{children}</View>;
}

export function Gap({ h = 12 }: { h?: number }) {
  return <View style={{ height: h }} />;
}

export function Card({ children, style, pad = 16 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; pad?: number }) {
  return <View style={[{ backgroundColor: C.card, borderRadius: R.card, padding: pad }, style]}>{children}</View>;
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: 1, backgroundColor: C.border }, style]} />;
}

// ---------- logo ----------
const LOGO_128 = require('../../assets/brand/logo-128.png');
const LOGO_256 = require('../../assets/brand/logo-256.png');
/** The Village Marketplace logo (assets/brand/logo.png, used as it is; small copies load fast). */
export function Mark({ size = 30 }: { size?: number; tile?: boolean }) {
  return <Image source={size > 64 ? LOGO_256 : LOGO_128} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors accessibilityLabel="Village Marketplace" />;
}

export function Logo({ size = 30 }: { size?: number }) {
  const L = useL();
  return (
    <Row gap={8}>
      <Mark size={size} />
      <T size={Math.round(size * 0.7)} w="b" color={C.ink}>{L.t('appName')}</T>
    </Row>
  );
}

// ---------- pictures ----------
export function Pic({ pic, w, h, radius = 0, style, contain }: { pic?: string; w: number | `${number}%`; h: number | `${number}%`; radius?: number; style?: StyleProp<ViewStyle>; contain?: boolean }) {
  const box: ViewStyle = { width: w, height: h, borderRadius: radius, overflow: 'hidden', backgroundColor: C.tab };
  if (!pic) return <View style={[box, style]} />;
  if (pic.startsWith('art:')) {
    return (
      <View style={[box, style]}>
        <Art name={pic.slice(4)} width="100%" height="100%" meet={contain} />
      </View>
    );
  }
  if (pic.startsWith('chat:')) return <PrivatePic path={pic.slice(5)} box={box} style={style} contain={contain} />;
  if (pic.startsWith('ticket:')) return <PrivatePic path={pic.slice(7)} kind="ticket" box={box} style={style} contain={contain} />;
  return <PhotoPic uri={picUri(pic)} box={box} style={style} contain={contain} />;
}

/** A private chat photo: a temporary link is asked for first (only the two people in the chat get one). */
function PrivatePic({ path, box, style, contain, kind = 'chat' }: { path: string; box: ViewStyle; style?: StyleProp<ViewStyle>; contain?: boolean; kind?: 'chat' | 'ticket' }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    const get = picResolvers[kind];
    if (!get) setUri('about:blank');
    else get(path).then((u) => on && setUri(u), () => on && setUri('about:blank'));
    return () => { on = false; };
  }, [path]);
  if (!uri) return <View style={[box, style]} />;
  return <PhotoPic uri={uri} box={box} style={style} contain={contain} />;
}

/** A real photo: a light pulse while it loads, then the photo. If the file is gone, a photo icon (never an empty box). */
function PhotoPic({ uri, box, style, contain }: { uri: string; box: ViewStyle; style?: StyleProp<ViewStyle>; contain?: boolean }) {
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [tries, setTries] = useState(0);
  const pulse = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    setState('loading');
  }, [uri]);
  useEffect(() => {
    if (state !== 'loading') return;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(pulse, { toValue: 0.45, duration: 650, useNativeDriver: Platform.OS !== 'web' }),
    ]));
    a.start();
    return () => a.stop();
  }, [state]);
  return (
    <View style={[box, style]}>
      <Image
        key={tries}
        source={{ uri, cache: 'force-cache' }} // kept on the phone: not downloaded again
        style={{ width: '100%', height: '100%', opacity: state === 'ok' ? 1 : 0 }}
        resizeMode={contain ? 'contain' : 'cover'}
        onLoad={() => setState('ok')}
        onError={() => {
          if (tries < 1) setTimeout(() => setTries((n) => n + 1), 600);
          else setState('error');
        }}
      />
      {state === 'loading' ? <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: C.skeleton, opacity: pulse }} /> : null}
      {state === 'error' ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="image" size={26} color={C.dim} />
        </View>
      ) : null}
    </View>
  );
}

export function Label({ text, dark = true, style }: { text: string; dark?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ backgroundColor: dark ? C.label : C.card, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3 }, style]}>
      <T size={12} w="s" color={dark ? C.white : C.ink} center>
        {text}
      </T>
    </View>
  );
}

// ---------- buttons ----------
type BV = 'ink' | 'red' | 'outline' | 'ghost' | 'soft' | 'danger';
export function Btn({
  title, onPress, v = 'ink', disabled, style, small, icon, busy, flex,
}: {
  title: string; onPress?: () => void; v?: BV; disabled?: boolean; style?: StyleProp<ViewStyle>; small?: boolean; icon?: IconName; busy?: boolean; flex?: boolean;
}) {
  const L = useL();
  const last = useRef(0);
  const press = () => {
    const now = Date.now();
    if (now - last.current < 800) return; // a quick second tap is ignored: Send, Post, Save and offers happen once
    last.current = now;
    onPress?.();
  };
  // Dark mode: a disabled button is grey with readable grey text (not a faded colour); Light: as before (faded).
  const greyOff = !!disabled && !!C.disabledBg;
  const bg = greyOff ? (v === 'ghost' ? 'transparent' : C.disabledBg) : v === 'ink' || v === 'red' ? C.primary : v === 'danger' ? C.brown : v === 'soft' ? C.tab : 'transparent';
  // Text, icons and the spinner on the coloured buttons: white in Light, very dark in Dark (the colours are light there).
  const fg = greyOff ? C.disabledFg : v === 'ink' || v === 'red' ? C.onPrimary : v === 'danger' ? C.onDanger : v === 'outline' ? C.primary : C.ink;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={disabled || busy || !onPress ? undefined : press}
      style={({ pressed }) => [
        {
          height: small ? 40 : BTN_H, borderRadius: R.btn, backgroundColor: bg, alignItems: 'center', justifyContent: 'center',
          paddingHorizontal: small ? 14 : 16, borderWidth: v === 'outline' ? 1.5 : 0, borderColor: greyOff ? C.border : C.primary,
          opacity: greyOff ? 1 : disabled ? 0.35 : pressed ? 0.85 : 1, flexDirection: L.row, gap: 8,
        },
        flex && { flex: 1 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : null}
      {icon && !busy ? <Icon name={icon} size={18} color={fg} rtl={L.rtl} /> : null}
      {!busy ? (
        <T size={small ? 14 : 16} w="b" color={fg} center style={{ flexShrink: 1 }}>
          {title}
        </T>
      ) : null}
    </Pressable>
  );
}

export function LinkBtn({ title, onPress, color = C.sub, style }: { title: string; onPress: () => void; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} style={[{ paddingVertical: 8 }, style]}>
      <T size={14} w="s" color={color}>
        {title}
      </T>
    </Pressable>
  );
}

export function IconBtn({ name, onPress, size = 40, bg = C.card, color = C.ink, style, label }: { name: IconName; onPress: () => void; size?: number; bg?: string; color?: string; style?: StyleProp<ViewStyle>; label?: string }) {
  const L = useL();
  return (
    <Pressable
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 }, style]}
    >
      <Icon name={name} size={size * 0.52} color={color} rtl={L.rtl} />
    </Pressable>
  );
}

// ---------- header ----------
export function Header({ title, onBack, right, sub, onTitlePress, titleLabel, leading }: { title?: string; onBack?: () => void; right?: React.ReactNode; sub?: string; onTitlePress?: () => void; titleLabel?: string; leading?: React.ReactNode }) {
  const L = useL();
  const app = useApp();
  return (
    <Row style={{ minHeight: 56, paddingHorizontal: PAD - 6, gap: 6 }}>
      {onBack !== undefined || app.stack.length > 1 ? (
        <Pressable onPress={onBack ?? app.pop} hitSlop={10} accessibilityLabel={L.t('back')} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="back" size={24} rtl={L.rtl} />
        </Pressable>
      ) : (
        <View style={{ width: 6 }} />
      )}
      {leading}
      <Pressable disabled={!onTitlePress} onPress={onTitlePress} accessibilityRole={onTitlePress ? 'button' : undefined} accessibilityLabel={onTitlePress ? titleLabel : undefined} hitSlop={6} style={{ flex: 1 }}>
        {title ? (
          <T size={20} w="b" color={onTitlePress ? C.primary : C.ink}>
            {title}
          </T>
        ) : null}
        {sub ? (
          <T size={13} color={C.sub}>
            {sub}
          </T>
        ) : null}
      </Pressable>
      {right}
    </Row>
  );
}

// ---------- screen with keyboard-safe scroll ----------
type ScrollCtxT = { focus: (node: View | null) => void };
const ScrollCtx = createContext<ScrollCtxT | null>(null);

export function Screen({
  children, header, footer, scroll = true, scrollFooter = false, pad = true, bg = C.bg, top = true, contentStyle, refScroll, onRefresh, refreshing, onEndReached, onScrollY,
}: {
  children: React.ReactNode; header?: React.ReactNode; footer?: React.ReactNode; scroll?: boolean; scrollFooter?: boolean; pad?: boolean; bg?: string; top?: boolean;
  contentStyle?: StyleProp<ViewStyle>; refScroll?: React.RefObject<ScrollView | null>;
  /** Pull to refresh. */
  onRefresh?: () => void; refreshing?: boolean;
  /** Called when the person scrolls near the end (to load the next 20). */
  onEndReached?: () => void;
  /** The scroll position (e.g. to change the status bar when a photo scrolls away). */
  onScrollY?: (y: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const kb = useKbInset();
  const layerApi = useRef<HostT | null>(null);
  const hostVal = useRef<HostT>({ set: (id, el) => layerApi.current?.set(id, el) }).current;
  const own = useRef<ScrollView>(null);
  const sv = refScroll ?? own;
  const content = useRef<View>(null);
  const ctx: ScrollCtxT = {
    focus: (node) => {
      setTimeout(() => {
        if (!node || !content.current) return;
        try {
          node.measureLayout(content.current as any, (_x, y) => {
            sv.current?.scrollTo({ y: Math.max(0, y - 110), animated: true });
          }, () => {});
        } catch {
          // ignore
        }
      }, Platform.OS === 'android' ? 350 : 280);
    },
  };
  // Popups (Sheet, and components marked isSheet) float over the whole screen, not inside the scrolling page.
  const all = React.Children.toArray(children);
  const isSheet = (k: React.ReactNode) => React.isValidElement(k) && !!(k.type as any)?.isSheet;
  const sheets = all.filter(isSheet);
  const page = all.filter((k) => !isSheet(k));
  const inlineFooter = scroll && scrollFooter && footer;
  const body = scroll ? (
    <ScrollView
      ref={sv}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={inlineFooter ? { flexGrow: 1 } : { paddingBottom: 28 }}
      showsVerticalScrollIndicator={false}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={C.primary} colors={[C.primary]} /> : undefined}
      scrollEventThrottle={onScrollY ? 32 : onEndReached ? 200 : undefined}
      onScroll={onEndReached || onScrollY ? (e) => { const n = e.nativeEvent; onScrollY?.(n.contentOffset.y); if (onEndReached && n.contentOffset.y + n.layoutMeasurement.height >= n.contentSize.height - 600) onEndReached(); } : undefined}
    >
      <View ref={content} style={[pad && { paddingHorizontal: PAD }, contentStyle]}>
        {Platform.OS === 'web' && onRefresh ? <WebRefresh onRefresh={onRefresh} busy={!!refreshing} /> : null}
        {page}
      </View>
      {inlineFooter ? <View style={{ marginTop: 'auto', paddingTop: 16 }}><Footer>{footer}</Footer></View> : null}
    </ScrollView>
  ) : (
    <View ref={content} style={[{ flex: 1 }, pad && { paddingHorizontal: PAD }, contentStyle]}>
      {page}
    </View>
  );
  return (
    <ScrollCtx.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: bg, paddingTop: top ? insets.top : 0 }} {...closeOnTap}>
        <HostCtx.Provider value={hostVal}>
          <View ref={kb.ref} onLayout={kb.onLayout} style={{ flex: 1, paddingBottom: kb.pad }}>
            {header}
            <View style={{ flex: 1 }}>{body}</View>
            {footer && !inlineFooter ? <Footer>{footer}</Footer> : null}
          </View>
        </HostCtx.Provider>
        {sheets}
        <SheetLayer api={layerApi} />
      </View>
    </ScrollCtx.Provider>
  );
}

/** Website: pull to refresh needs a finger, so pages that have it also get a small Refresh button (mouse and touch). */
function WebRefresh({ onRefresh, busy }: { onRefresh: () => void; busy: boolean }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, justifyContent: 'flex-end', paddingTop: 8, paddingHorizontal: 4 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={L.t('webRefresh')} disabled={busy} onPress={onRefresh} hitSlop={6}
        style={({ pressed }) => ({ flexDirection: L.row, alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: C.tab, opacity: pressed ? 0.7 : 1 })}>
        {busy ? <ActivityIndicator size="small" color={C.primary} /> : <Icon name="refresh" size={16} color={C.primary} />}
        <T size={13} w="s" color={C.primary}>{L.t('webRefresh')}</T>
      </Pressable>
    </View>
  );
}

export function Footer({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const k = useKeyboard();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.bg, paddingHorizontal: PAD, paddingTop: 12, paddingBottom: k.shown ? 10 : Math.max(insets.bottom, 12) + 4 }}>
      {children}
    </View>
  );
}

// ---------- inputs ----------
export function Field({
  label, value, onChangeText, placeholder, keyboardType, multiline, suffix, big, style, autoFocus, maxLength, inputRef, onSubmitEditing, prefix, dir, secure, autoComplete, textContentType,
}: {
  label?: string; value: string; onChangeText: (s: string) => void; placeholder?: string; keyboardType?: TextInputProps['keyboardType'];
  multiline?: boolean; suffix?: string; big?: boolean; style?: StyleProp<ViewStyle>; autoFocus?: boolean; maxLength?: number;
  inputRef?: React.RefObject<TextInput | null>; onSubmitEditing?: () => void; prefix?: string; dir?: 'ltr' | 'rtl' | 'auto';
  /** Passwords: hidden text. */ secure?: boolean; autoComplete?: TextInputProps['autoComplete']; textContentType?: TextInputProps['textContentType'];
}) {
  const L = useL();
  const sc = useContext(ScrollCtx);
  const wrap = useRef<View>(null);
  // Inputs follow the text: Arabic text runs right-to-left, numbers and phone numbers stay readable.
  const hasArabic = /[؀-ۿ]/.test(value);
  const rtlText = dir === 'rtl' || (dir !== 'ltr' && (hasArabic || (!value && L.rtl)));
  return (
    <View ref={wrap} style={style}>
      {label ? (
        <T size={15} w="s" style={{ marginBottom: 8 }}>
          {label}
        </T>
      ) : null}
      <View style={{ flexDirection: dir === 'ltr' && prefix ? 'row' : L.row, alignItems: multiline ? 'flex-start' : 'center', backgroundColor: C.card, borderRadius: R.field, borderWidth: 1, borderColor: C.border, paddingHorizontal: 16, minHeight: big ? 64 : 52, gap: 8 }}>
        {prefix ? (
          <T ltr size={16} color={C.sub}>
            {prefix}
          </T>
        ) : null}
        <TextInput keyboardAppearance={C.dark ? 'dark' : 'light'}
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.placeholder}
          keyboardType={keyboardType}
          multiline={multiline}
          autoFocus={autoFocus}
          maxLength={maxLength}
          onSubmitEditing={onSubmitEditing}
          secureTextEntry={secure}
          autoCapitalize={secure || keyboardType === 'email-address' ? 'none' : undefined}
          autoCorrect={secure || keyboardType === 'email-address' ? false : undefined}
          autoComplete={autoComplete}
          textContentType={textContentType}
          onFocus={() => sc?.focus(wrap.current)}
          style={{
            flex: 1, minWidth: 0, fontFamily: big ? F.bold : F.regular, fontSize: big ? 26 : 16, color: C.ink, paddingVertical: multiline ? 14 : 0,
            minHeight: multiline ? 110 : big ? 62 : 50, textAlign: rtlText || (dir === 'ltr' && !prefix && L.rtl) ? 'right' : 'left', writingDirection: rtlText ? 'rtl' : 'ltr',
            textAlignVertical: multiline ? 'top' : 'center',
            ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
          }}
        />
        {suffix ? (
          <T size={15} color={C.sub}>
            {suffix}
          </T>
        ) : null}
      </View>
    </View>
  );
}

/** A button that looks like a field and opens our own picker sheet (never a system menu). */
export function SelectField({ label, value, onPress }: { label?: string; value: string; onPress: () => void }) {
  const L = useL();
  return (
    <View>
      {label ? (
        <T size={15} w="s" style={{ marginBottom: 8 }}>
          {label}
        </T>
      ) : null}
      <Pressable onPress={onPress} style={{ flexDirection: L.row, alignItems: 'center', backgroundColor: C.card, borderRadius: R.field, borderWidth: 1, borderColor: C.border, paddingHorizontal: 16, minHeight: 52, gap: 8 }}>
        <View style={{ flex: 1, paddingVertical: 12 }}>
          <T>{value}</T>
        </View>
        <Icon name="down" size={20} />
      </Pressable>
    </View>
  );
}

// ---------- choices ----------
export function Choice({
  title, sub, selected, onPress, right, disabled, check = true, style, left,
}: {
  title: string; sub?: string; selected?: boolean; onPress?: () => void; right?: React.ReactNode; disabled?: boolean; check?: boolean;
  style?: StyleProp<ViewStyle>; left?: React.ReactNode;
}) {
  const L = useL();
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={[
        {
          flexDirection: L.row, alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 12, borderRadius: R.card,
          backgroundColor: selected ? C.selBg : C.card, borderWidth: selected ? 1.5 : 1, borderColor: selected ? C.red : C.border, opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {left}
      <View style={{ flex: 1 }}>
        <T size={16} w={sub ? 's' : 'r'}>
          {title}
        </T>
        {sub ? (
          <T size={13} color={C.sub} style={{ marginTop: 2 }}>
            {sub}
          </T>
        ) : null}
      </View>
      {right}
      {check && selected ? <Icon name="check" size={20} color={C.red} stroke={2.2} /> : null}
    </Pressable>
  );
}

export function Radio({ on }: { on: boolean }) {
  return on ? (
    <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="check" size={16} color={C.onPrimary} stroke={2.6} />
    </View>
  ) : (
    <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: C.dim }} />
  );
}

export function Chip({ title, selected, onPress, disabled, style, strike, minW }: { title: string; selected?: boolean; onPress?: () => void; disabled?: boolean; style?: StyleProp<ViewStyle>; strike?: boolean; minW?: number }) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={[
        {
          minHeight: 46, minWidth: minW, paddingHorizontal: 14, borderRadius: R.btn, alignItems: 'center', justifyContent: 'center',
          backgroundColor: disabled ? C.tab : selected ? C.selBg : C.card, borderWidth: selected ? 1.5 : 1, borderColor: selected ? C.red : C.border,
        },
        style,
      ]}
    >
      <T size={14} w={selected ? 's' : 'r'} color={disabled ? C.dim : C.ink} center style={strike ? { textDecorationLine: 'line-through' } : undefined}>
        {title}
      </T>
    </Pressable>
  );
}

/** A sideways-scrolling row of chips with visible padding at both edges (flips in Arabic). */
export function ChipRow({ children, pad = PAD }: { children: React.ReactNode; pad?: number }) {
  const L = useL();
  const ref = useRef<ScrollView>(null);
  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -pad, flexGrow: 0, transform: L.row === 'row-reverse' ? [{ scaleX: -1 }] : undefined }}
      contentContainerStyle={{ paddingHorizontal: pad, gap: 8, flexDirection: 'row' }}
    >
      {React.Children.map(children, (c) => (c ? <View style={{ transform: L.row === 'row-reverse' ? [{ scaleX: -1 }] : undefined }}>{c}</View> : null))}
    </ScrollView>
  );
}

export function Segments({ items, value, onChange }: { items: { id: string; title: string }[]; value: string; onChange: (id: string) => void }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, backgroundColor: C.tab, borderRadius: R.card, padding: 4 }}>
      {items.map((it) => (
        <Pressable key={it.id} onPress={() => onChange(it.id)} style={{ flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: value === it.id ? C.card : 'transparent', paddingHorizontal: 6 }}>
          <T size={15} w={value === it.id ? 'b' : 's'} center>
            {it.title}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

export function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const L = useL();
  // In Arabic the knob's "on" side is the left (mirror of English).
  const onSide = L.rtl ? 'flex-start' : 'flex-end';
  const offSide = L.rtl ? 'flex-end' : 'flex-start';
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      onPress={() => onChange(!on)}
      hitSlop={8}
      style={{ width: 54, height: 32, borderRadius: 16, backgroundColor: on ? C.primary : C.dim, padding: 3, alignItems: on ? onSide : offSide, justifyContent: 'center' }}
    >
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.white }} />
    </Pressable>
  );
}

export function SwitchRow({ title, sub, on, onChange }: { title: string; sub?: string; on: boolean; onChange: (v: boolean) => void }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, alignItems: 'center', gap: 14, minHeight: 56 }}>
      <View style={{ flex: 1 }}>
        <T size={16} w="s">
          {title}
        </T>
        {sub ? (
          <T size={13} color={C.sub}>
            {sub}
          </T>
        ) : null}
      </View>
      <Toggle on={on} onChange={onChange} />
    </View>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, alignItems: 'center', backgroundColor: C.card, borderRadius: 22, height: 44, paddingHorizontal: 4, borderWidth: 1, borderColor: C.border }}>
      <Pressable accessibilityLabel="minus" onPress={() => value > min && onChange(value - 1)} hitSlop={6} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center', opacity: value > min ? 1 : 0.35 }}>
        <Icon name="minus" size={18} color={C.red} stroke={2.4} />
      </Pressable>
      <View style={{ minWidth: 26, alignItems: 'center' }}>
        <T size={16} w="b" center>
          {value}
        </T>
      </View>
      <Pressable accessibilityLabel="plus" onPress={() => value < max && onChange(value + 1)} hitSlop={6} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="plus" size={18} color={C.red} stroke={2.4} />
      </Pressable>
    </View>
  );
}

// ---------- notices, money card, steps ----------
export function Notice({ title, text, style, children }: { title?: string; text?: string; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  return (
    <View style={[{ backgroundColor: C.notice, borderRadius: R.card, padding: 16 }, style]}>
      {title ? (
        <T size={16} w="b">
          {title}
        </T>
      ) : null}
      {text ? (
        <T size={14} color={C.ink} style={title ? { marginTop: 2 } : undefined}>
          {text}
        </T>
      ) : null}
      {children}
    </View>
  );
}

export function MoneyCard({ label, amount, rows }: { label: string; amount: string; rows: { k: string; v: string }[] }) {
  return (
    <View style={{ backgroundColor: C.money, borderRadius: R.card, padding: 20 }}>
      <T size={14} color={C.onDarkSub}>
        {label}
      </T>
      <T size={34} w="b" color={C.white} lh={46}>
        {amount}
      </T>
      <View style={{ height: 1, backgroundColor: C.onDarkSub, marginVertical: 14 }} />
      {rows.map((r) => (
        <KV key={r.k} k={r.k} v={r.v} color={C.white} />
      ))}
    </View>
  );
}

export function KV({ k, v, color = C.ink, bold, size = 15, sub }: { k: string; v: string; color?: string; bold?: boolean; size?: number; sub?: boolean }) {
  const L = useL();
  return (
    <View style={{ flexDirection: L.row, alignItems: 'flex-start', paddingVertical: 4, gap: 12 }}>
      <View style={{ flex: 1 }}>
        <T size={size} w={bold ? 'b' : 'r'} color={sub ? C.sub : color}>
          {k}
        </T>
      </View>
      <T size={size} w={bold ? 'b' : 'r'} color={color} style={{ flexShrink: 0 }}>
        {v}
      </T>
    </View>
  );
}

export function Steps({ items }: { items: string[] }) {
  const L = useL();
  return (
    <View style={{ gap: 12 }}>
      {items.map((s, i) => (
        <View key={i} style={{ flexDirection: L.row, alignItems: 'flex-start', gap: 12 }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.selBg, alignItems: 'center', justifyContent: 'center' }}>
            <T size={14} w="b" color={C.red} center>
              {i + 1}
            </T>
          </View>
          <View style={{ flex: 1, paddingTop: 2 }}>
            <T size={15}>{s}</T>
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * The round person picture: their profile photo, or the first letter when there is none (or it cannot load).
 * The letter circle uses C.avatarBg / C.avatarFg (4.5:1 or more in Light and Dark). Photos are kept on the phone (cache).
 */
export function Avatar({ name, size = 44, bg, color, photo, onPress, label }: { name: string; size?: number; bg?: string; color?: string; photo?: string; onPress?: () => void; label?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [photo]);
  const ch = (name || '?').trim().charAt(0).toUpperCase() || '?';
  const showPhoto = !!photo && !failed;
  const body = (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: showPhoto ? C.card : bg ?? C.avatarBg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {showPhoto ? (
        <Image source={{ uri: picUri(photo!), cache: 'force-cache' }} onError={() => setFailed(true)} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />
      ) : (
        <T size={size * 0.4} w="b" color={color ?? C.avatarFg} center lh={size * 0.6}>
          {ch}
        </T>
      )}
    </View>
  );
  return onPress ? <Pressable onPress={onPress} accessibilityRole="imagebutton" accessibilityLabel={label ?? name} hitSlop={6}>{body}</Pressable> : body;
}

export function SectionTitle({ title, right, style }: { title: string; right?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const L = useL();
  return (
    <View style={[{ flexDirection: L.row, alignItems: 'center', marginTop: 22, marginBottom: 12, gap: 10 }, style]}>
      <View style={{ flex: 1 }}>
        <T size={18} w="b">
          {title}
        </T>
      </View>
      {right}
    </View>
  );
}

export function Empty({ text, icon = 'box' }: { text: string; icon?: IconName }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}>
      <Icon name={icon} size={36} color={C.dim} />
      <T size={15} color={C.sub} center>
        {text}
      </T>
    </View>
  );
}

// ---------- bottom sheet (inside the phone, not a system dialog) ----------
type HostT = { set: (id: string, el: React.ReactNode | null) => void };
const HostCtx = createContext<HostT | null>(null);
let sheetN = 0;
/** Popups opened from inside a page (e.g. the time picker in the hours list) float over the whole screen. */
function SheetLayer({ api }: { api: React.MutableRefObject<HostT | null> }) {
  const [m, setM] = useState<Record<string, React.ReactNode>>({});
  api.current = { set: (id, el) => setM((p) => (el === null && !(id in p) ? p : { ...p, [id]: el })) };
  return <>{Object.entries(m).map(([id, el]) => (el ? <React.Fragment key={id}>{el}</React.Fragment> : null))}</>;
}

export function Sheet(props: { visible: boolean; onClose?: () => void; children: React.ReactNode; dim?: boolean }) {
  const host = useContext(HostCtx);
  const id = useRef(`s${++sheetN}`).current;
  React.useLayoutEffect(() => {
    if (host) host.set(id, props.visible ? <SheetView {...props} /> : null);
  });
  React.useEffect(() => () => host?.set(id, null), []);
  return host ? null : <SheetView {...props} />;
}

function SheetView({ visible, onClose, children, dim = true }: { visible: boolean; onClose?: () => void; children: React.ReactNode; dim?: boolean }) {
  const insets = useSafeAreaInsets();
  const kb = useKbInset();
  // Website: the browser's Back closes this sheet (the apps keep their own Back).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || !onClose) return;
    return addBackLayer(() => closeRef.current?.());
  }, [visible, !!onClose]);
  if (!visible) return null;
  return (
    <View ref={kb.ref} onLayout={kb.onLayout} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, paddingBottom: kb.pad }} {...closeOnTap}>
      <RA.View entering={noMotion() ? undefined : RFadeIn.duration(180)} exiting={noMotion() ? undefined : RFadeOut.duration(160)} style={{ flex: 1, backgroundColor: dim ? C.overlay : 'transparent' }}><Pressable onPress={onClose} style={{ flex: 1 }} /></RA.View>
      <SheetPanel onClose={onClose} bottom={kb.shown ? 12 : Math.max(insets.bottom, 16) + 8}>
        <ScrollView bounces={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      </SheetPanel>
    </View>
  );
}

(Sheet as any).isSheet = true;

const noMotion = () => /single/.test(previewSearch()); // preview pictures only (never on the public website)
/** The panel of a bottom window: slides up, and the handle at the top can be dragged down to close it. */
function SheetPanel({ onClose, bottom, children }: { onClose?: () => void; bottom: number; children: React.ReactNode }) {
  const y = useSharedValue(0);
  const close = () => onClose?.();
  const drag = Gesture.Pan()
    .onUpdate((e) => { y.value = Math.max(0, e.translationY); })
    .onEnd((e) => {
      if (e.translationY > 110 || e.velocityY > 900) runOnJS(close)();
      else y.value = withTiming(0, { duration: 180 });
    });
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <RA.View entering={noMotion() ? undefined : RSlideInDown.duration(260)} exiting={noMotion() ? undefined : RSlideOutDown.duration(200)} style={[{ backgroundColor: C.sheet, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: PAD, paddingBottom: bottom, maxHeight: 640 }, st]}>
      <GestureDetector gesture={drag}>
        <View style={{ height: 26, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.border }} /></View>
      </GestureDetector>
      {children}
    </RA.View>
  );
}

export function useInterval(fn: () => void, ms: number) {
  const ref = useRef(fn);
  ref.current = fn;
  const active = usePageActive(); // a page that is closing runs no timers
  useEffect(() => {
    if (!active) return;
    const h = setInterval(() => ref.current(), ms);
    return () => clearInterval(h);
  }, [ms, active]);
}

export { C, PAD };
