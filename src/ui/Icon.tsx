import { C } from '../theme';
import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'home' | 'chat' | 'plus' | 'receipt' | 'user' | 'search' | 'pin' | 'back' | 'forward' | 'down'
  | 'heart' | 'heartFill' | 'check' | 'camera' | 'image' | 'flag' | 'x' | 'info' | 'clock' | 'store'
  | 'tag' | 'priceTag' | 'grid' | 'settings' | 'trash' | 'edit' | 'bell' | 'minus' | 'send' | 'shield' | 'chart' | 'list' | 'box' | 'sliders' | 'more' | 'phone' | 'drag' | 'globe' | 'wifiOff' | 'refresh';

const P: Record<IconName, (c: string) => React.ReactNode> = {
  home: (c) => <Path d="M4 10.9a2 2 0 0 1 .73-1.55l6-4.9a2 2 0 0 1 2.54 0l6 4.9A2 2 0 0 1 20 10.9V19a2 2 0 0 1-2 2h-3.5v-5.5a1 1 0 0 0-1-1h-3a1 1 0 0 0-1 1V21H6a2 2 0 0 1-2-2z" stroke={c} />,
  chat: (c) => <Path d="M6 5h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7.5l-3.9 3.1a.6.6 0 0 1-.97-.47V17H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" stroke={c} />,
  priceTag: (c) => (
    <>
      <Path d="M12.6 4H18.5A1.5 1.5 0 0 1 20 5.5V11.4a2 2 0 0 1-.6 1.4l-6.6 6.6a2 2 0 0 1-2.8 0L4.6 14a2 2 0 0 1 0-2.8l6.6-6.6A2 2 0 0 1 12.6 4z" stroke={c} />
      <Circle cx={16} cy={8} r={1.1} fill={c} stroke="none" />
    </>
  ),
  plus: (c) => <Path d="M12 5v14M5 12h14" stroke={c} />,
  receipt: (c) => <Path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3" stroke={c} />,
  user: (c) => (
    <>
      <Circle cx={12} cy={8} r={4} stroke={c} />
      <Path d="M4.5 20.5c1.2-4 4.2-6 7.5-6s6.3 2 7.5 6" stroke={c} />
    </>
  ),
  search: (c) => (
    <>
      <Circle cx={10.5} cy={10.5} r={6} stroke={c} />
      <Path d="m15 15 5 5" stroke={c} />
    </>
  ),
  pin: (c) => (
    <>
      <Path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" stroke={c} />
      <Circle cx={12} cy={10} r={2.3} stroke={c} />
    </>
  ),
  back: (c) => <Path d="M15 5l-7 7 7 7" stroke={c} />,
  forward: (c) => <Path d="M9 5l7 7-7 7" stroke={c} />,
  down: (c) => <Path d="M6 9l6 6 6-6" stroke={c} />,
  heart: (c) => <Path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" stroke={c} />,
  heartFill: (c) => <Path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" stroke={c} fill={c} />,
  check: (c) => <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={c} />,
  camera: (c) => (
    <>
      <Path d="M4 8h3.5L9 5.5h6L16.5 8H20a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" stroke={c} />
      <Circle cx={12} cy={13} r={3.5} stroke={c} />
    </>
  ),
  image: (c) => (
    <>
      <Rect x={3.5} y={4.5} width={17} height={15} rx={2} stroke={c} />
      <Path d="M3.5 16l5-5 4 4 3-3 5 5" stroke={c} />
      <Circle cx={15.5} cy={8.5} r={1.5} stroke={c} />
    </>
  ),
  flag: (c) => <Path d="M5 21V4m0 1h11l-2 4 2 4H5" stroke={c} />,
  x: (c) => <Path d="M6 6l12 12M18 6 6 18" stroke={c} />,
  info: (c) => <Path d="M12 6.5v7M12 17.2v.3" stroke={c} />,
  clock: (c) => (
    <>
      <Circle cx={12} cy={12} r={8.5} stroke={c} />
      <Path d="M12 7.5V12l3 2" stroke={c} />
    </>
  ),
  store: (c) => <Path d="M4 9.5 5.5 4h13L20 9.5M4 9.5c0 1.5 1.2 2.5 2.7 2.5s2.6-1 2.6-2.5c0 1.5 1.2 2.5 2.7 2.5s2.7-1 2.7-2.5c0 1.5 1.1 2.5 2.6 2.5S20 11 20 9.5M5.5 12v8h13v-8M10 20v-4.5h4V20" stroke={c} />,
  tag: (c) => (
    <>
      <Path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9z" stroke={c} />
      <Circle cx={8} cy={8} r={1.5} stroke={c} />
    </>
  ),
  grid: (c) => <Path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" stroke={c} />,
  settings: (c) => (
    <>
      <Circle cx={12} cy={12} r={3} stroke={c} />
      <Path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" stroke={c} />
    </>
  ),
  trash: (c) => <Path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" stroke={c} />,
  edit: (c) => <Path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" stroke={c} />,
  bell: (c) => <Path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4" stroke={c} />,
  minus: (c) => <Path d="M5 12h14" stroke={c} />,
  send: (c) => <Path d="M4 12 20 4l-5 16-3-7zM12 13l8-9" stroke={c} />,
  shield: (c) => <Path d="M12 3.5 5 6v5.5c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6zM9 12l2.2 2.2L15.5 10" stroke={c} />,
  sliders: (c) => (
    <>
      <Path d="M4 7h9M17 7h3M4 17h3M11 17h9" stroke={c} />
      <Circle cx={15} cy={7} r={2} stroke={c} />
      <Circle cx={9} cy={17} r={2} stroke={c} />
    </>
  ),
  more: (c) => (
    <>
      <Circle cx={6} cy={12} r={1.3} stroke={c} fill={c} />
      <Circle cx={12} cy={12} r={1.3} stroke={c} fill={c} />
      <Circle cx={18} cy={12} r={1.3} stroke={c} fill={c} />
    </>
  ),
  phone: (c) => <Path d="M6.5 4h3l1.5 4-2 1.5a11 11 0 0 0 5.5 5.5L16 13l4 1.5v3A2 2 0 0 1 18 19.5 15.5 15.5 0 0 1 4.5 6 2 2 0 0 1 6.5 4z" stroke={c} />,
  drag: (c) => <Path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke={c} />,
  globe: (c) => (
    <>
      <Circle cx={12} cy={12} r={8.5} stroke={c} />
      <Path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z" stroke={c} />
    </>
  ),
  wifiOff: (c) => <Path d="M4 4l16 16M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 5-2.6M14.5 10a10 10 0 0 1 4.5 2.5M2 9a14 14 0 0 1 4-2.5M12 19.5v.01" stroke={c} />,
  refresh: (c) => <Path d="M19 12a7 7 0 1 1-2.05-4.95M19 5v4h-4" stroke={c} />,
  chart: (c) => <Path d="M4 20h16M7 16v-5M12 16V7M17 16v-8" stroke={c} />,
  list: (c) => <Path d="M8 6h12M8 12h12M8 18h12M4 6h.5M4 12h.5M4 18h.5" stroke={c} />,
  box: (c) => <Path d="M4 7.5 12 4l8 3.5v9L12 20l-8-3.5zM4 7.5l8 3.5 8-3.5M12 11v9" stroke={c} />,
};

const MIRROR: IconName[] = ['back', 'forward', 'send'];

export function Icon({ name, size = 22, color = C.ink, stroke = 1.8, rtl = false }: { name: IconName; size?: number; color?: string; stroke?: number; rtl?: boolean }) {
  const mirror = rtl && MIRROR.includes(name);
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={mirror ? { transform: [{ scaleX: -1 }] } : undefined}>
      <G fill="none" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round">
        {P[name](color)}
      </G>
    </Svg>
  );
}
