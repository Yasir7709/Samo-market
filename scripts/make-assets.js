// Draws the Village Marketplace icons from src/ui/logo.json, plus the alert chime.
// Run: node scripts/make-assets.js   (no extra packages needed)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const LOGO = require('../src/ui/logo.json');
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const COLORS = Object.fromEntries(Object.entries(LOGO.colors).map(([k, v]) => [k, hex(v)]));
const BG = COLORS.bg;
const WHITE = [255, 255, 255];

function leafPoly(s) {
  const [bx, by] = s.base, [tx, ty] = s.tip;
  const dx = tx - bx, dy = ty - by, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
  const left = [], right = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, w = (s.width / 2) * Math.sin(Math.PI * t) * (t < 0.5 ? 1 : 1 - (t - 0.5) * 0.35);
    const px = bx + dx * t, py = by + dy * t;
    left.push([px + nx * w, py + ny * w]);
    right.unshift([px - nx * w, py - ny * w]);
  }
  return left.concat(right);
}
function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distSeg(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}
const SHAPES = LOGO.shapes.map((s) => (s.t === 'leaf' ? { ...s, poly: leafPoly(s) } : s));
function hit(s, u, v) {
  if (s.t === 'rect') {
    if (u < s.x || v < s.y || u > s.x + s.w || v > s.y + s.h) return false;
    const r = s.r || 0;
    const cx = Math.max(s.x + r, Math.min(u, s.x + s.w - r)), cy = Math.max(s.y + r, Math.min(v, s.y + s.h - r));
    return Math.hypot(u - cx, v - cy) <= r + 1e-9;
  }
  if (s.t === 'circle') return Math.hypot(u - s.cx, v - s.cy) <= s.r;
  if (s.t === 'line') {
    for (let i = 0; i < s.pts.length - 1; i++) if (distSeg(u, v, s.pts[i], s.pts[i + 1]) <= s.w / 2) return true;
    return false;
  }
  if (s.t === 'leaf') return inPoly(u, v, s.poly);
  return false;
}

/** mode: 'color' | 'mono' (white silhouette, see-through details). box: {x,y,s} where the 100-grid goes, in px. */
function render(size, { bg, box, mode = 'color', ss = 3 }) {
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const px = x + (sx + 0.5) / ss, py = y + (sy + 0.5) / ss;
          const u = ((px - box.x) / box.s) * 100, v = ((py - box.y) / box.s) * 100;
          let col = bg || null;
          if (u >= -2 && v >= -2 && u <= 102 && v <= 102) {
            for (const s of SHAPES) {
              if (!hit(s, u, v)) continue;
              if (mode === 'mono') col = s.mono ? WHITE : bg || null;
              else col = COLORS[s.c];
            }
          }
          if (col) { r += col[0]; g += col[1]; b += col[2]; a++; }
        }
      }
      const n = ss * ss, o = (y * size + x) * 4;
      out[o] = a ? Math.round(r / a) : 0; out[o + 1] = a ? Math.round(g / a) : 0; out[o + 2] = a ? Math.round(b / a) : 0;
      out[o + 3] = Math.round((a / n) * 255);
    }
  }
  return out;
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba, opaque) {
  const ch = opaque ? 3 : 4;
  const raw = Buffer.alloc((size * ch + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * ch + 1)] = 0;
    for (let x = 0; x < size; x++) for (let c = 0; c < ch; c++) raw[y * (size * ch + 1) + 1 + x * ch + c] = rgba[(y * size + x) * 4 + c];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const out = path.join(__dirname, '..', 'assets', 'brand');
fs.mkdirSync(out, { recursive: true });
function write(name, size, opts, opaque) {
  fs.writeFileSync(path.join(out, name), png(size, render(size, opts), opaque));
  console.log('wrote brand/' + name);
}
// The mark spans y 4..84 of its grid, so move it down 6 units to centre it.
const centered = (size, frac) => ({ x: (size * (1 - frac)) / 2, y: (size * (1 - frac)) / 2 + size * frac * 0.06, s: size * frac });

// iOS app icon: 1024, opaque off-white, mark fills ~72%.
write('app-icon.png', 1024, { bg: BG, box: centered(1024, 0.72) }, true);
// Android adaptive icon: foreground inside the 66% safe zone; background colour is set in app.json.
write('adaptive-foreground.png', 1024, { bg: null, box: centered(1024, 0.56) }, false);
// Android 13+ themed (one-colour) icon.
write('adaptive-monochrome.png', 1024, { bg: null, box: centered(1024, 0.56), mode: 'mono' }, false);
// Splash: the mark on transparent (splash background is off-white).
write('splash.png', 512, { bg: null, box: centered(512, 0.8) }, false);
// Android notification icon: white silhouette on transparent.
write('notification.png', 96, { bg: null, box: centered(96, 0.86), mode: 'mono', ss: 4 }, false);
// Web favicon.
write('favicon.png', 64, { bg: BG, box: centered(64, 0.86), ss: 4 }, true);
// Small-size checks (not used by the app).
write('check-48.png', 48, { bg: BG, box: centered(48, 0.72), ss: 4 }, true);

// Alert chime: two soft sine notes, 16-bit mono WAV.
(function chime() {
  const rate = 22050, dur = 0.42, n = Math.floor(rate * dur);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate, f = t < 0.16 ? 880 : 1318.5, local = t < 0.16 ? t : t - 0.16;
    const env = Math.exp(-local * 9) * Math.min(1, local * 200);
    data.writeInt16LE(Math.round(Math.sin(2 * Math.PI * f * t) * env * 0.35 * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.join(__dirname, '..', 'assets', 'sounds'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', 'assets', 'sounds', 'chime.wav'), Buffer.concat([h, data]));
  console.log('wrote sounds/chime.wav');
})();
