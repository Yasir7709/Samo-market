// Generates the app icon, splash seal, favicon and the alert chime.
// Run: node scripts/make-assets.js   (no extra packages needed)
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const RED = [0xc8, 0x34, 0x1e];
const WHITE = [255, 255, 255];

// The 侍 seal glyph, drawn as strokes on a 100 x 100 grid (same strokes as src/ui/Seal.tsx).
const STROKES = require('../src/ui/sealStrokes.json');

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  const x = ax + t * dx, y = ay + t * dy;
  return Math.hypot(px - x, py - y);
}

function inGlyph(u, v, width) {
  for (const s of STROKES.lines) {
    for (let i = 0; i < s.length - 1; i++) {
      if (distToSeg(u, v, s[i][0], s[i][1], s[i + 1][0], s[i + 1][1]) <= width / 2) return true;
    }
  }
  return false;
}

function inRoundRect(x, y, x0, y0, w, h, r) {
  if (x < x0 || y < y0 || x > x0 + w || y > y0 + h) return false;
  const cx = Math.max(x0 + r, Math.min(x, x0 + w - r));
  const cy = Math.max(y0 + r, Math.min(y, y0 + h - r));
  return Math.hypot(x - cx, y - cy) <= r;
}

// opts: size, bg (rgb|null), square {x,y,w,h,r} in px or null, glyphBox {x,y,s} px
function render({ size, bg, square, glyphBox, glyphColor }) {
  const SS = 3;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS, py = y + (sy + 0.5) / SS;
          let col = bg, alpha = bg ? 1 : 0;
          if (square && inRoundRect(px, py, square.x, square.y, square.w, square.h, square.r)) { col = RED; alpha = 1; }
          const u = ((px - glyphBox.x) / glyphBox.s) * 100, v = ((py - glyphBox.y) / glyphBox.s) * 100;
          if (u >= 0 && v >= 0 && u <= 100 && v <= 100 && inGlyph(u, v, STROKES.width)) { col = glyphColor; alpha = 1; }
          if (alpha) { r += col[0]; g += col[1]; b += col[2]; a += 1; }
        }
      }
      const n = SS * SS, o = (y * size + x) * 4;
      buf[o] = a ? Math.round(r / a) : 0; buf[o + 1] = a ? Math.round(g / a) : 0; buf[o + 2] = a ? Math.round(b / a) : 0;
      buf[o + 3] = Math.round((a / n) * 255);
    }
  }
  return buf;
}

function crc32(b) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < b.length; n++) {
    c = (crc ^ b[n]) & 0xff;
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
    for (let x = 0; x < size; x++) {
      for (let c = 0; c < ch; c++) raw[y * (size * ch + 1) + 1 + x * ch + c] = rgba[(y * size + x) * 4 + c];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = opaque ? 2 : 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = path.join(__dirname, '..', 'assets');
fs.mkdirSync(out, { recursive: true });
function write(name, size, opts, opaque) {
  fs.writeFileSync(path.join(out, name), png(size, render({ size, ...opts }), opaque));
  console.log('wrote', name);
}

// iOS / general icon: full red square, white glyph.
write('icon.png', 1024, { bg: RED, square: null, glyphBox: { x: 212, y: 212, s: 600 }, glyphColor: WHITE }, true);
// Android adaptive foreground: transparent, glyph inside the safe zone.
write('adaptive-icon.png', 1024, { bg: null, square: null, glyphBox: { x: 312, y: 312, s: 400 }, glyphColor: WHITE }, false);
// Splash: rounded red seal on transparent (splash background is the warm off-white).
write('splash-icon.png', 512, { bg: null, square: { x: 56, y: 56, w: 400, h: 400, r: 44 }, glyphBox: { x: 136, y: 136, s: 240 }, glyphColor: WHITE }, false);
write('favicon.png', 64, { bg: null, square: { x: 2, y: 2, w: 60, h: 60, r: 8 }, glyphBox: { x: 12, y: 12, s: 40 }, glyphColor: WHITE }, false);

// Alert chime: two soft sine notes, 16-bit mono WAV.
(function chime() {
  const rate = 22050, dur = 0.42, n = Math.floor(rate * dur);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const f = t < 0.16 ? 880 : 1318.5;
    const local = t < 0.16 ? t : t - 0.16;
    const env = Math.exp(-local * 9) * Math.min(1, local * 200);
    const s = Math.sin(2 * Math.PI * f * t) * env * 0.35;
    data.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  fs.mkdirSync(path.join(out, 'sounds'), { recursive: true });
  fs.writeFileSync(path.join(out, 'sounds', 'chime.wav'), Buffer.concat([h, data]));
  console.log('wrote sounds/chime.wav');
})();
