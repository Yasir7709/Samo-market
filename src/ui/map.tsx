/**
 * A small map without any key or secret: OpenStreetMap tiles drawn as images, with the pin in the middle.
 * Store side: drag the map so the pin is on the door, zoom, search a place, "Use my current location"
 * (permission asked only on that tap), or paste a Google Maps link. Customer side: a small map and
 * "Open in Google Maps" with directions to the exact pin.
 * (For a production app with heavy use, a map service with its own key would be used; see the README.)
 */
import React, { useMemo, useRef, useState } from 'react';
import { Image, Linking, PanResponder, Platform, Pressable, TextInput, View } from 'react-native';
import { useApp, useL } from '../core/ctx';
import { C, F, R } from '../theme';
import { Icon } from './Icon';
import { Btn, T } from './kit';

export type LatLng = { lat: number; lng: number };
const TILE = 256;
const project = (p: LatLng, z: number) => {
  const s = TILE * 2 ** z;
  const sin = Math.sin((p.lat * Math.PI) / 180);
  return { x: ((p.lng + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
};
const unproject = (x: number, y: number, z: number): LatLng => {
  const s = TILE * 2 ** z;
  const lng = (x / s) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / s;
  return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng };
};
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Reads a location from a Google Maps link (full links; short links are followed first). */
export function coordsFromLink(url: string): LatLng | null {
  const t = decodeURIComponent(url);
  const pats = [/@(-?\d+\.\d+),(-?\d+\.\d+)/, /[?&](?:q|ll|query|destination|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /^\s*(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)\s*$/];
  for (const p of pats) {
    const m = t.match(p);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}
export async function coordsFromAnyLink(url: string): Promise<LatLng | null> {
  const direct = coordsFromLink(url);
  if (direct) return direct;
  if (!/^https?:\/\//.test(url.trim())) return null;
  try {
    const res = await fetch(url.trim(), { method: 'GET' });
    return coordsFromLink(res.url) ?? coordsFromLink(await res.text());
  } catch {
    return null;
  }
}
export const mapsUrl = (p: LatLng) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

/** The tile picture of the map, with the pin in the middle. */
function Tiles({ center, z, w, h, off }: { center: LatLng; z: number; w: number; h: number; off: { x: number; y: number } }) {
  const c = project(center, z);
  const cx = c.x - off.x;
  const cy = c.y - off.y;
  const x0 = Math.floor((cx - w / 2) / TILE);
  const y0 = Math.floor((cy - h / 2) / TILE);
  const x1 = Math.floor((cx + w / 2) / TILE);
  const y1 = Math.floor((cy + h / 2) / TILE);
  const n = 2 ** z;
  const out: React.ReactNode[] = [];
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= n) continue;
      const tx = ((x % n) + n) % n;
      out.push(
        <Image
          key={`${x}-${y}`}
          source={{ uri: `https://tile.openstreetmap.org/${z}/${tx}/${y}.png`, headers: Platform.OS === 'web' ? undefined : { 'User-Agent': 'VillageMarketplaceDemo/1.0' } }}
          style={{ position: 'absolute', width: TILE, height: TILE, left: x * TILE - (cx - w / 2), top: y * TILE - (cy - h / 2) }}
        />,
      );
    }
  }
  return <>{out}</>;
}

export function MapView({ value, onMove, height = 220, still }: { value: LatLng; onMove?: (p: LatLng) => void; height?: number; still?: boolean }) {
  const L = useL();
  const [w, setW] = useState(0);
  const [z, setZ] = useState(16);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const live = useRef({ value, z });
  live.current = { value, z };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !still,
    onMoveShouldSetPanResponder: () => !still,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => setOff({ x: g.dx, y: g.dy }),
    onPanResponderRelease: (_e, g) => {
      const c = project(live.current.value, live.current.z);
      setOff({ x: 0, y: 0 });
      const p = unproject(c.x - g.dx, c.y - g.dy, live.current.z);
      onMove?.({ lat: round6(p.lat), lng: round6(p.lng) });
    },
  }), [still]);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height, borderRadius: 12, overflow: 'hidden', backgroundColor: '#E8E4DA', borderWidth: 1, borderColor: C.border }} {...pan.panHandlers}>
      {w ? <Tiles center={value} z={z} w={w} h={height} off={off} /> : null}
      <View pointerEvents="none" style={{ position: 'absolute', left: w / 2 - 16, top: height / 2 - 34 }}>
        <Icon name="pin" size={32} color={C.brown} stroke={2.4} />
      </View>
      {!still ? (
        <View style={{ position: 'absolute', [L.rtl ? 'left' : 'right']: 8, top: 8, gap: 6 } as any}>
          <Pressable accessibilityLabel="zoom in" onPress={() => setZ(Math.min(19, z + 1))} style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}><Icon name="plus" size={18} /></Pressable>
          <Pressable accessibilityLabel="zoom out" onPress={() => setZ(Math.max(5, z - 1))} style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}><Icon name="minus" size={18} /></Pressable>
        </View>
      ) : null}
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 2, [L.rtl ? 'left' : 'right']: 4, backgroundColor: 'rgba(255,255,255,0.8)', paddingHorizontal: 4, borderRadius: 4 } as any}>
        <T size={12} color={C.sub}>{L.t('mapCredit')}</T>
      </View>
    </View>
  );
}

/** Store: move the pin, search, use my location, paste a Google Maps link, then confirm. */
export function MapPicker({ value, confirmed, onChange, onConfirm }: { value: LatLng; confirmed: boolean; onChange: (p: LatLng) => void; onConfirm: () => void }) {
  const app = useApp();
  const L = useL();
  const [q, setQ] = useState('');
  const [link, setLink] = useState('');
  const [hits, setHits] = useState<{ name: string; p: LatLng }[]>([]);
  const [busy, setBusy] = useState(false);
  const search = async () => {
    if (!q.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=sa&accept-language=${L.lang}&q=${encodeURIComponent(q.trim())}`);
      const list = (await res.json()) as { display_name: string; lat: string; lon: string }[];
      setHits(list.map((x) => ({ name: x.display_name, p: { lat: Number(x.lat), lng: Number(x.lon) } })));
      if (!list.length) app.toast(L.t('nothingFoundPlace'));
    } catch {
      app.toast(L.t('nothingFoundPlace'));
    }
    setBusy(false);
  };
  const myLocation = async () => {
    try {
      const Loc = await import('expo-location');
      const perm = await Loc.requestForegroundPermissionsAsync(); // asked only on this tap
      if (!perm.granted) return app.toast(L.t('locDenied'), { ms: 5000 });
      const pos = await Loc.getCurrentPositionAsync({});
      onChange({ lat: round6(pos.coords.latitude), lng: round6(pos.coords.longitude) });
    } catch {
      app.toast(L.t('locDenied'), { ms: 5000 });
    }
  };
  const fromLink = async () => {
    const p = await coordsFromAnyLink(link);
    if (p) {
      onChange(p);
      setLink('');
    } else app.toast(L.t('linkNoPlace'), { ms: 6000 });
  };
  const input = (v: string, set: (s: string) => void, ph: string, onSubmit: () => void) => (
    <TextInput value={v} onChangeText={set} placeholder={ph} placeholderTextColor="#8C8C7A" onSubmitEditing={onSubmit} style={{ flex: 1, minWidth: 0, height: 46, borderRadius: R.field, borderWidth: 1, borderColor: C.border, backgroundColor: C.card, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: L.rtl ? 'right' : 'left', ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null) }} />
  );
  return (
    <View style={{ gap: 10 }}>
      <T size={13} color={C.sub}>{L.t('mapHelp')}</T>
      <MapView value={value} onMove={onChange} height={240} />
      <T size={12} color={C.sub} ltr>{`${value.lat}, ${value.lng}`}</T>
      <Btn small v="outline" icon="pin" title={L.t('useMyLocation')} onPress={myLocation} />
      <View style={{ flexDirection: L.row, gap: 8 }}>
        {input(q, setQ, L.t('searchPlace'), search)}
        <Btn small title={L.t('findBtn')} busy={busy} onPress={search} style={{ height: 46 }} />
      </View>
      {hits.map((h, i) => (
        <Pressable key={i} onPress={() => { onChange(h.p); setHits([]); }} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border }}>
          <T size={14}>{h.name}</T>
        </Pressable>
      ))}
      <View style={{ flexDirection: L.row, gap: 8 }}>
        {input(link, setLink, L.t('pasteMapsLink'), fromLink)}
        <Btn small v="soft" title={L.t('done')} disabled={!link.trim()} onPress={fromLink} style={{ height: 46 }} />
      </View>
      <Btn v={confirmed ? 'soft' : 'ink'} icon={confirmed ? 'check' : undefined} title={confirmed ? L.t('pinConfirmed') : L.t('confirmPin')} onPress={onConfirm} />
    </View>
  );
}

/** Customers: a small map and "Open in Google Maps" (directions to the exact pin). */
export function StoreMap({ pin }: { pin: LatLng }) {
  const L = useL();
  return (
    <View style={{ gap: 8 }}>
      <MapView value={pin} still height={150} />
      <Btn small v="outline" icon="pin" title={L.t('openInMaps')} onPress={() => Linking.openURL(mapsUrl(pin)).catch(() => {})} />
    </View>
  );
}
