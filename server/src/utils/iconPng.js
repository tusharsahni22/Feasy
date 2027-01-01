// Dynamic PNG app icons (M1 member / A6 admin / S1 super / TIC landing).
// iOS ignores SVG apple-touch-icons (falls back to a letter tile) and
// binary PNGs cannot go through the snapshot-push deploy, so the exact
// approved SVG designs are rasterised here in pure JS (no new deps):
// analytic shapes on a 100x100 canvas, 3x supersampling, PNG encoder
// via zlib. Designs mirror client/public/icons/*.svg pixel-for-pixel
// in layout/colours.
import zlib from 'node:zlib';

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const W = hex('#ffffff');

const ICONS = {
  'member-m1': {
    bg: ['#6366f1', '#a855f7'],
    shapes: [
      // Tilted dumbbell (rotate -18deg about centre, as in the SVG)
      { t: 'rrect', x: 13, y: 39, w: 10, h: 22, r: 3.5, fill: W, rot: -18 },
      { t: 'rrect', x: 25, y: 30, w: 10.5, h: 40, r: 3.5, fill: W, rot: -18 },
      { t: 'rrect', x: 35.5, y: 45, w: 29, h: 10, r: 5, fill: W, rot: -18 },
      { t: 'rrect', x: 64.5, y: 30, w: 10.5, h: 40, r: 3.5, fill: W, rot: -18 },
      { t: 'rrect', x: 77, y: 39, w: 10, h: 22, r: 3.5, fill: W, rot: -18 },
    ],
  },
  'admin-a6': {
    bg: ['#7c3aed', '#db2777'],
    shapes: [
      { t: 'rrect', x: 33, y: 17, w: 7.5, h: 17, r: 3.75, fill: W },
      { t: 'rrect', x: 59.5, y: 17, w: 7.5, h: 17, r: 3.75, fill: W },
      { t: 'rrect', x: 21, y: 25, w: 58, h: 55, r: 11, fill: W },
      { t: 'rrect', x: 21, y: 25, w: 58, h: 18, r: 11, fill: hex('#f59e0b') },
      { t: 'rect', x: 21, y: 36, w: 58, h: 7, fill: hex('#f59e0b') },
      { t: 'line', pts: [[38, 61], [46.5, 69.5], [63, 53]], width: 8.5, fill: hex('#6d28d9') },
    ],
  },
  'super-s1': {
    bg: ['#312e81', '#111827'],
    shapes: [
      { t: 'poly', pts: [[21, 68], [16.5, 33], [37, 47.5], [50, 24], [63, 47.5], [83.5, 33], [79, 68]], fill: hex('#fbbf24') },
      { t: 'rrect', x: 22, y: 73, w: 56, h: 9, r: 4.5, fill: W },
      { t: 'circle', cx: 16.5, cy: 29, r: 5, fill: W },
      { t: 'circle', cx: 50, cy: 19, r: 5.5, fill: W },
      { t: 'circle', cx: 83.5, cy: 29, r: 5, fill: W },
    ],
  },
  'tic-logo': {
    // Team Iron Champs landing mark: orange rounded square, thin black dumbbell
    bg: ['#ffbc55', '#e8971f'],
    shapes: [
      { t: 'line', pts: [[29.2, 29.2], [29.2, 70.8]], width: 6.9, fill: hex('#171006') },
      { t: 'line', pts: [[17.5, 38.8], [17.5, 61.3]], width: 6.9, fill: hex('#171006') },
      { t: 'line', pts: [[70.8, 29.2], [70.8, 70.8]], width: 6.9, fill: hex('#171006') },
      { t: 'line', pts: [[82.5, 38.8], [82.5, 61.3]], width: 6.9, fill: hex('#171006') },
      { t: 'line', pts: [[29.2, 50], [70.8, 50]], width: 6.9, fill: hex('#171006') },
    ],
  },
};

function inRRect(x, y, s) {
  if (x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.h) return false;
  const r = Math.min(s.r || 0, s.w / 2, s.h / 2);
  const cx = Math.max(s.x + r, Math.min(x, s.x + s.w - r));
  const cy = Math.max(s.y + r, Math.min(y, s.y + s.h - r));
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i]; const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distSeg(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax; const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
function shapeHit(x, y, s) {
  let px = x; let py = y;
  if (s.rot) {
    const a = (-s.rot * Math.PI) / 180;
    const dx = x - 50; const dy = y - 50;
    px = 50 + dx * Math.cos(a) - dy * Math.sin(a);
    py = 50 + dx * Math.sin(a) + dy * Math.cos(a);
  }
  if (s.t === 'rrect' || s.t === 'rect') return inRRect(px, py, { ...s, r: s.t === 'rect' ? 0 : s.r });
  if (s.t === 'circle') return (px - s.cx) ** 2 + (py - s.cy) ** 2 <= s.r * s.r;
  if (s.t === 'poly') return inPoly(px, py, s.pts);
  if (s.t === 'line') {
    for (let i = 0; i < s.pts.length - 1; i++) {
      if (distSeg(px, py, s.pts[i], s.pts[i + 1]) <= s.width / 2) return true;
    }
  }
  return false;
}

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function renderIconPng(name, size, maskable = false) {
  const icon = ICONS[name];
  if (!icon) return null;
  const SS = size > 256 ? 2 : 3; // supersampling for anti-aliased edges
  const [c1, c2] = icon.bg.map(hex);
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let py = 0; py < size; py++) {
    let o = py * (1 + size * 4);
    raw[o++] = 0; // filter: none
    for (let px = 0; px < size; px++) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        // sample point in 100x100 design space
        let x = ((px + (sx + 0.5) / SS) / size) * 100;
        let y = ((py + (sy + 0.5) / SS) / size) * 100;
        // rounded-corner clip (maskable = full bleed)
        if (!maskable && !inRRect(x, y, { x: 0, y: 0, w: 100, h: 100, r: 24 })) continue;
        const t = (x + y) / 200;
        let col = [c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t];
        // soft top sheen like the SVG ellipse
        const sheen = Math.max(0, 1 - Math.hypot((x - 50) / 62, (y - 8) / 30));
        col = col.map((v) => v + (255 - v) * 0.16 * sheen);
        const gx = maskable ? (x - 10) / 0.8 : x;
        const gy = maskable ? (y - 10) / 0.8 : y;
        for (const s of icon.shapes) if (shapeHit(gx, gy, s)) col = s.fill;
        r += col[0]; g += col[1]; b += col[2]; a += 255;
      }
      const n = SS * SS;
      raw[o++] = Math.round(r / n); raw[o++] = Math.round(g / n);
      raw[o++] = Math.round(b / n); raw[o++] = Math.round(a / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const cache = new Map();
export function iconPngHandler(req, res, next) {
  const m = /^\/icons\/(member-m1|admin-a6|super-s1|tic-logo)(-maskable)?-(180|192|512)\.png$/.exec(req.path);
  if (!m) return next();
  const key = `${m[1]}${m[2] || ''}-${m[3]}`;
  if (!cache.has(key)) cache.set(key, renderIconPng(m[1], Number(m[3]), Boolean(m[2])));
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.send(cache.get(key));
}
