// Everything that draws. A look is { id, name, pack, pal, n (frames), at(t, i) -> shade(x, y) }.
// t runs 0..1 and every motion fits a whole number of times into it, so each look loops with no jump.
// shade returns [p, b, w]: position on the palette, brightness 0..1, and how much white to mix in.
'use strict';
const W = 32, H = 64, TAU = Math.PI * 2;
const sin = Math.sin, cos = Math.cos, abs = Math.abs, min = Math.min, max = Math.max, floor = Math.floor, hypot = Math.hypot;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const fr = (v) => v - floor(v);
const rnd = (n) => fr(sin(n * 127.1 + 11.7) * 43758.5453);
const glow = (d, w) => { const q = d / w; return 1 / (1 + q * q * q * q); };   // soft-edged line of half-width w

const PALS = [
  { name: 'Neon', c: [[30, 60, 255], [150, 40, 255], [255, 30, 170]] },
  { name: 'Gold', c: [[255, 165, 20], [255, 225, 120], [210, 90, 0]] },
  { name: 'Ice', c: [[0, 90, 255], [0, 220, 255], [190, 240, 255]] },
  { name: 'Fire', c: [[255, 25, 0], [255, 120, 0], [255, 210, 40]] },
  { name: 'Acid', c: [[60, 255, 0], [200, 255, 0], [0, 255, 130]] },
  { name: 'Rainbow', c: [[255, 0, 0], [255, 180, 0], [0, 255, 40], [0, 200, 255], [70, 40, 255], [255, 0, 200]] },
  { name: 'Sunset', c: [[255, 50, 80], [255, 130, 30], [150, 30, 210]] },
];
function color(pal, p) { const c = PALS[pal].c, q = fr(p) * c.length, i = floor(q) % c.length, f = q - floor(q), a = c[i], b = c[(i + 1) % c.length]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; }

// ---------- letters: 5 columns each, lowest bit at the top ----------
const FONT = {};
(' 0000000000 !00005F0000 \'0004030000 #147F147F14 &3649562050 +08083E0808 -0808080808 .0000606000 /2010080402 :0000140000 ?0201590906 ' +
 '03E5149453E 100427F4000 27249494946 32141494D33 41814127F10 52745454539 63C4A494931 74121110907 83649494936 9464949291E ' +
 'A7C1211127C B7F49494936 C3E41414122 D7F4141413E E7F49494941 F7F09090901 G3E41415173 H7F0808087F I00417F4100 J2040413F01 K7F08142241 L7F40404040 M7F021C027F ' +
 'N7F0408107F O3E4141413E P7F09090906 Q3E4151215E R7F09192946 S2649494932 T03017F0103 U3F4040403F V1F2040201F W3F4038403F X6314081463 Y0304780403 Z6159494D43 \u26650E1F3E1F0E')
  .replace(/^ 0000000000 /, () => { FONT[' '] = [0, 0, 0, 0, 0]; return ''; })
  .split(' ').forEach((s) => { FONT[s[0]] = s.slice(1).match(/../g).map((h) => parseInt(h, 16)); });
const ink = (ch, x, y) => x >= 0 && x < 5 && y >= 0 && y < 7 && !!((FONT[ch] || FONT['?'])[x] >> y & 1);
const cleanText = (s) => [...s.toUpperCase().replace(/[\u2764\u2665]\uFE0F?/g, '\u2665')].filter((c) => FONT[c]).join('').replace(/\s+/g, ' ').trim();

// A line of text at a given scale, tested at local (x, y).
const inLine = (s, x, y, sx, sy, gap) => { const adv = 5 * sx + gap, i = floor(x / adv); return i >= 0 && i < s.length && ink(s[i], floor((x - i * adv) / sx), floor(y / sy)); };
function blocks(text) {
  const s = text.replace(/ /g, '').length <= 3 ? text.replace(/ /g, '') : text, rows = [];
  for (const w of s.split(' ')) for (let i = 0; i < w.length; i += 3) rows.push(w.slice(i, i + 3));
  const r = rows.slice(0, 4), wide = max(1, ...r.map((q) => q.length)), fit = floor((H - 2 * (r.length - 1)) / (7 * r.length)), k = min(wide === 1 ? 6 : wide === 2 ? 3 : 2, max(1, r.length > 1 && wide < 3 ? fit + 1 : 6)), ks = max(1, min(fit, k * 2)), g = max(1, min(5, floor((H - r.length * 7 * ks) / (r.length + 1))));
  const y0 = floor((H - r.length * 7 * ks - (r.length - 1) * g) / 2);
  return (x, y) => { const i = floor((y - y0) / (7 * ks + g)); if (i < 0 || i >= r.length) return false; const q = r[i], w = q.length * (5 * k + 1) - 1; return inLine(q, x - floor((W - w) / 2), y - y0 - i * (7 * ks + g), k, ks, 1); };
}
const LAYOUTS = ['Blocks', 'Sideways', 'Scroll', 'One by one'], EFFECTS = ['Flow', 'Pulse', 'Sparkle', 'On waves'];
function textLook(o) {
  const s = cleanText(o.text) || 'HELLO', len = [...s].length, chars = [...s], fx = EFFECTS[o.fx], lay = LAYOUTS[o.layout];
  let n = 36, mask;
  if (lay === 'Blocks') { const m = blocks(s); mask = () => m; }
  else if (lay === 'Sideways') { const sx = max(1, min(5, floor(H / (6 * len - 1)))), sy = min(4, sx + 2), w = len * 6 * sx - sx, y0 = floor((H - w) / 2), x0 = floor((W - 7 * sy) / 2); mask = () => (x, y) => inLine(chars, y - y0, W - 1 - x - x0, sx, sy, sx); }
  else if (lay === 'Scroll') { const w = len * 24 + H; n = min(90, max(24, Math.ceil(w / 3))); mask = (t) => (x, y) => inLine(chars, y - H + t * w, W - 1 - x - 2, 4, 4, 4); }
  else { const l = chars.filter((c) => c !== ' '); n = min(72, l.length * 6); mask = (t) => { const q = t * l.length + 1e-6, c = l[min(l.length - 1, floor(q))], z = 5 + min(1, fr(q) * 3); return (x, y) => ink(c, floor((x - 15.5) / z + 2.5), floor((y - 31.5) / (z + 1) + 3.5)); }; }
  const wave = LOOKS.find((q) => q.id === 'ribbons');
  return { n, at: (t) => { const m = mask(t), back = fx === 'On waves' ? wave.at(t) : null; return (x, y) => {
    if (m(x, y)) return fx === 'Pulse' ? [y / 64, 0.45 + 0.55 * (0.5 + 0.5 * cos(TAU * t * 2)), 0] : fx === 'Sparkle' ? [y / 90 + x / 90, 0.75, max(0, sin(TAU * (t + rnd(x * 7 + y * 91))) * 6 - 5)] : fx === 'On waves' ? [0, 1, 1] : [y / 64 + x / 96 + t, 1, 0];
    if (!back) return [0, 0, 0]; const b = back(x, y); return [b[0], b[1] * 0.4, 0]; }; } };
}

// ---------- shared pieces ----------
const tri = (x) => abs(fr(x) - 0.5) * 2;                                        // 0..1 zigzag
const ridge = (x, k) => 9 * tri(x / 23 + k * 0.37) + 5 * tri(x / 11 + k * 0.61) + 2 * tri(x / 5 + k * 0.2);
const snowcap = (d, x) => (d < 2.2 + 1.5 * tri(x / 4) ? 1 : 0);
function burst(x, y, cx, cy, q, seed, r) {                                        // one firework; q is its age 0..1
  if (q < 0.18) { const yy = 34 + (cy - 34) * (q / 0.18); return hypot(x - cx, y - yy) < 1 ? 0.9 : 0; }
  const a = (q - 0.18) / 0.82, R = r * (1 - (1 - a) ** 3), fade = (1 - a) ** 0.7; let v = 0;
  for (let i = 0; i < 22; i++) { const g = TAU * (i / 11) + seed + (i > 10 ? 0.28 : 0), m = R * (i > 10 ? 0.55 : 1) * (0.85 + 0.15 * rnd(i + seed * 9)), X = x - cx, Y = y - cy - 5 * a * a, al = X * cos(g) + Y * sin(g), d = abs(X * sin(g) - Y * cos(g)), tail = 1.2 + 4.5 * (1 - a); if (al < m + 0.8 && al > m - tail) v = max(v, glow(d, 0.8) * fade * (0.35 + 0.65 * (1 - (m - al) / tail))); }
  return v;
}
const beat = (t) => (1 - fr(t * 2)) ** 2;                                         // two kicks per loop

const LOOKS = [
  // ===== Decadence =====
  { id: 'disco', name: 'Mile High Disco', pack: 'Decadence', pal: 0, at: (t) => (x, y) => {
    // Every light stays on: seams and gaps between beams are dimmer colors, never black, so nothing looks dead on the panel.
    const dx = x, dy = y + 13, r = hypot(dx, dy), R = 14.2, top = 27 - ridge(x + 40, 1) * 1.1;
    if (y > top) { const d = y - top, s = snowcap(d, x); return [0.36 - 0.3 * clamp(d / 18), s ? 1 : 0.95 - 0.3 * clamp(d / 24), s]; }
    if (r < R) {
      const row = floor((dy + 14) / 4), mid = row * 4 - 12, hw = Math.sqrt(R * R - mid * mid), u = (Math.asin(clamp(dx / hw, -1, 1)) / TAU + t / 2) * 16 + 32 + (row % 2) * 0.5, col = floor(u) % 8, s = rnd(row * 31 + col * 7 + 3);
      const seam = fr((dy + 14) / 4) > 0.75 || (fr(u) < 0.22 && abs(dx) < hw * 0.75), flash = max(0, cos(TAU * (t * 2 + s * 9))) ** 6, w = s > 0.8 ? 1 : flash * 0.9;
      return [(floor(s * 47) % 3) / 3, seam ? 0.5 : 1, seam ? 0 : w];
    }
    if (r < R + 1.1) return [0, 0, 0];                                            // a thin outline lifts the ball off the beams
    if (abs(dx) < 1.1 && dy < 0) return [0, 0.9, 1];
    const q = (Math.atan2(dy, dx) / TAU + 1) * 6 + t * 3, i = Math.round(q), e = abs(q - i) * 2;   // six beams, one solid color each
    return [(i % 3) / 3, e < 0.62 ? 1 : 0.42, 0];
  } },
  { id: 'peaks', name: 'Dancing Peaks', pack: 'Decadence', pal: 6, at: (t) => (x, y) => {
    for (let k = 2; k >= 0; k--) { const b = 0.5 + 0.5 * sin(TAU * (t * (k === 1 ? 2 : 1) + k / 3 + floor(x / 11 + 5) * 0.21)), top = -6 + k * 13 + 12 - ridge(x + 30 + k * 17, k) * (0.6 + 0.9 * b); if (y > top) return [k / 3 + (y - top) / 60, (y - top < 1.2 ? 1 : 0.92 - k * 0.12) * clamp(1 - (y - top) / 60, 0.45), snowcap(y - top, x) * (k === 0 ? 0.8 : 0.25)]; }
    const s = rnd(floor(x + 50) * 13 + floor(y + 50) * 57); return [0.7, s > 0.975 ? 0.5 + 0.5 * sin(TAU * (t + s * 40)) : 0, 1];
  } },
  { id: 'msound', name: 'Mountain Soundwave', pack: 'Decadence', pal: 0, at: (t) => (x, y) => {
    const X = x + 16, i = floor(X / 3), gap = X - i * 3 > 2, m = i * 3 + 1, env = max(33 - abs(m - 13) * 2.5, 23 - abs(m - 25) * 2.4, 20 - abs(m - 3) * 2.6, 5), h = env * (0.76 + 0.24 * sin(TAU * (t * (1 + i % 2) + rnd(i)))), d = y - 6;
    if (gap) return [0, 0, 0]; if (d <= 0 && -d < h) return [i / 14 + t, 0.55 + 0.45 * (-d / h), -d > h - 1.5 ? 0.7 : 0]; if (d > 0 && d < h * 0.6) return [i / 14 + t, 0.35 * (1 - d / (h * 0.6)), 0]; return [0, 0, 0];
  } },
  { id: 'deca', name: 'Decadence', pack: 'Decadence', pal: 1, flat: true, at: (t) => { const m = blocks('DECADENCE'); return (X, Y) => { const x = X + 15.5, y = Y + 31.5; if (m(x, y)) { const s = fr((x + y) / 96 - t + 1); return [y / 64, 1, s < 0.09 ? 0.9 : 0]; } const s = rnd(floor(x) * 7 + floor(y) * 91); return [s, s > 0.965 ? max(0, sin(TAU * (t + s * 60))) * 0.6 : 0, 0.3]; }; } },
  { id: 'count', name: 'Midnight Countdown', pack: 'Decadence', pal: 1, flat: true, n: 60, slow: 2.2, at: (t) => { const q = t * 12 + 1e-6, i = floor(q), f = fr(q); if (i < 10) { const s = String(10 - i), kx = s.length > 1 ? 2.6 : 4, w = s.length * 6 * kx - kx; return (x, y) => { const r = hypot(x, y * 0.72), on = inLine(s, x + w / 2, y + 3.5 * 4.4, kx, 4.4, kx), a = fr(Math.atan2(x, -y) / TAU + 1); return on ? [0.3, 1, 0.55 * (1 - f)] : [a, r > 17.5 && r < 20.5 ? (a > f ? 0.8 : 0.1) : 0, 0]; }; }
    const g = (t - 10 / 12) * 6; return (x, y) => { const on = inLine('20', x + 14, y + 25, 2.6, 3.3, 2) || inLine('27', x + 14, y - 2, 2.6, 3.3, 2); if (on) return [0.3, 1, 0.8 * (1 - g)]; const v = max(burst(x, y, 0, -4, clamp(0.18 + g * 0.8), 1, 34), burst(x, y, 0, 6, clamp(0.18 + g * 0.8), 5, 24)); return [rnd(floor(x / 6) + floor(y / 6) * 9), v, 0.1]; }; } },
  { id: 'fire', name: 'Fireworks', pack: 'Decadence', pal: 5, n: 30, at: (t) => { const F = [[-7, -16, 0, 15], [7, -4, 0.27, 14], [-4, 8, 0.52, 13], [6, -20, 0.76, 14]]; return (x, y) => { let v = 0, c = 0; F.forEach(([a, b, o, r], i) => { const q = burst(x, y, a, b, fr(t + 1 - o), i * 1.7, r); if (q > v) { v = q; c = i / 4 + 0.05; } }); return [c + hypot(x, y) / 200, v, v > 0.85 ? 0.5 : 0]; }; } },
  { id: 'champ', name: 'Champagne', pack: 'Decadence', pal: 1, at: (t) => { const B = Array.from({ length: 26 }, (_, i) => { const k = 1 + (i % 2), y = 38 - fr(rnd(i) + t * k) * 76; return [rnd(i + 50) * 34 - 17 + 1.6 * sin(TAU * (t + rnd(i + 9))), y, 0.8 + 1.9 * rnd(i + 80)]; }); return (x, y) => { let v = 0, w = 0; for (const [a, b, r] of B) { const d = hypot(x - a, y - b); if (d < r + 0.8) { const q = r < 1.4 ? glow(d, r) : max(glow(abs(d - r), 0.65), 0.15); if (q > v) { v = q; w = hypot(x - a + r / 2, y - b + r / 2) < 0.9 ? 0.9 : 0.15; } } } const top = -27 + 1.4 * sin(x / 4 + TAU * t); return y < top + 2 && y > top - 1 ? [0.35, 0.9, 0.6] : [0.02 + v * 0.3, max(v, y > top ? 0.2 + 0.12 * (y / 32) : 0), w]; }; } },
  { id: 'stack', name: 'Bass Stack', pack: 'Decadence', pal: 3, at: (t) => { const b = beat(t); return (x, y) => { const cy = y < 0 ? -16 : 16, r = hypot(x, y - cy) / (1 + 0.13 * b), up = y < 0 ? 0 : 0.35; if (abs(x) > 15 || abs(y - cy) > 15) return [up, 0.2, 0]; if (r < 3.4) return [up + 0.1, 0.45 + 0.55 * b, 0.6 * b]; if (r < 9.5) return [up + r / 30, (0.35 + 0.6 * b) * (0.4 + 0.6 * tri(r / 3 - fr(t * 2))), 0]; if (r < 11.6) return [up + 0.4, 0.35 + 0.65 * b, 0.25]; if (r < 13) return [up, 0.05, 0]; const s = hypot(abs(x) - 13, abs(y - cy) - 13); return [up, s < 1 ? 0.5 : 0.1, 0.5]; }; } },
  { id: 'deco', name: 'Gold Deco', pack: 'Decadence', pal: 1, at: (t) => (x, y) => { let best = 99; for (let j = 6; j >= -5; j--) { const cy = j * 8 + 4, off = ((j % 2) + 2) % 2 * 8, cx = Math.round((x - off) / 16) * 16 + off, d = hypot(x - cx, y - cy); if (d < 8.6 && y <= cy + 0.5) { best = d; const l = fr(d / 2.9 - t); return [d / 18 + j * 0.05, (l < 0.42 ? 0.95 : 0.06) * (d > 7.8 ? 0.4 : 1), l < 0.12 ? 0.4 : 0]; } } return [0, 0, 0]; } },
  { id: 'snow', name: 'Snow Night', pack: 'Decadence', pal: 2, n: 30, at: (t) => { const S = Array.from({ length: 34 }, (_, i) => [rnd(i) * 34 - 17 + 1.5 * sin(TAU * (t + rnd(i + 5))), fr(rnd(i + 30) + t * (1 + i % 2)) * 70 - 35, i % 3 ? 0.55 : 0.95]); return (x, y) => { for (const [a, b, r] of S) if (hypot(x - a, y - b) < r + 0.15) return [0.6, r > 0.6 ? 1 : 0.6, 0.95]; const top = 22 - ridge(x + 30, 3); if (y > top) return [0.1, 0.34 + 0.4 * snowcap(y - top, x), snowcap(y - top, x) * 0.8]; const c = -14 + 6 * sin(x / 7 + TAU * t) + 3 * sin(x / 3.4 - TAU * t); return [0.35 + x / 80, y > c ? 0.75 * clamp(1 - (y - c) / 22) : 0.75 * glow(c - y, 2), 0]; }; } },
  // ===== EDM =====
  { id: 'eq', name: 'Equalizer', pack: 'EDM', pal: 5, at: (t) => (x, y) => { const X = x + 16, i = floor(X / 4), gap = X - i * 4 > 3, Y = floor((31.5 - y) / 3), gy = fr((31.5 - y) / 3) < 0.34, h = 3 + 17 * (0.5 + 0.3 * sin(TAU * (t * (1 + i % 3) + rnd(i))) + 0.2 * sin(TAU * (t * 3 + rnd(i + 9)))); if (gap || gy) return [0, 0, 0]; return Y < h ? [0.36 - Y / 60, 0.95, 0] : Y === floor(h) + 2 ? [0.9, 0.9, 0.8] : [0, 0.04, 0]; } },
  { id: 'tunnel', name: 'Tunnel', pack: 'EDM', pal: 0, at: (t) => (x, y) => { const d = max(abs(x) * 1.9, abs(y)) + 0.6, z = 7 * Math.log2(34 / d), l = fr(z / 2.4 + 2 * t); return [z / 14 - t + 1, (l < 0.4 ? 1 : 0.05) * clamp(d / 12), 0]; } },
  { id: 'plasma', name: 'Plasma', pack: 'EDM', pal: 5, at: (t) => (x, y) => { const v = sin(x / 5 + TAU * t) + sin(y / 7 - TAU * t) + sin((x + y) / 9 + TAU * t) + sin(hypot(x + 6 * sin(TAU * t), y) / 5); return [v / 6 + 1 + t, 0.45 + 0.5 * sin(v * 1.7) ** 2, 0]; } },
  { id: 'laser', name: 'Laser Show', pack: 'EDM', pal: 4, at: (t) => (x, y) => { let v = 0, c = 0; for (let i = 0; i < 6; i++) { const left = i % 2 ? 1 : -1, a = -Math.PI / 2 - left * (0.1 + 0.55 * (0.5 + 0.5 * sin(TAU * (t * (1 + (i > 3 ? 1 : 0)) + i / 6)))), ox = left * 15, d = abs((x - ox) * sin(a) - (y - 33) * cos(a)), q = glow(d, 0.75); if (q > v) { v = q; c = i / 6; } } const h = hypot(abs(x) - 15, y - 31); return [c, max(v, glow(h, 3)), v > 0.9 ? 0.45 : 0]; } },
  { id: 'vinyl', name: 'Turntable', pack: 'EDM', pal: 6, at: (t) => (x, y) => { const r = hypot(x, y + 6), a = Math.atan2(y + 6, x) + TAU * t; if (r < 1.1) return [0, 1, 1]; if (r < 5) return [fr(a / TAU + 1), 0.9, abs(sin(a)) < 0.25 ? 0.7 : 0]; if (r < 15.3) { const g = r > 14.3 ? 0.55 : 0.14 + 0.1 * (floor(r) % 2); return [0.3 + r / 40, g + 0.75 * max(0, cos(a * 2)) ** 14, 0]; } const h = 6 * (0.35 + 0.65 * abs(sin(TAU * (t * (1 + floor((x + 16) / 3) % 2) + rnd(floor((x + 16) / 3)))))), Y = 30 - y; return y > 13 && fr((x + 16) / 3) < 0.67 && Y < h * 2 && Y > 0 ? [Y / 18, 0.9, 0] : [0, 0, 0]; } },
  { id: 'kick', name: 'Kick Drum', pack: 'EDM', pal: 3, at: (t) => (x, y) => { const r = hypot(x, y), b = beat(t); let v = glow(r, 4 + 5 * b) * (0.5 + 0.5 * b), c = 0; for (let i = 0; i < 2; i++) { const q = fr(t + i / 2), R = q * 44, g = glow(abs(r - R), 1.6 + q) * (1 - q); if (g > v) { v = g; c = 0.2 + q * 0.6; } } return [c, v, r < 3 + 3 * b ? 0.7 * b : 0]; } },
  { id: 'warp', name: 'Warp Speed', pack: 'EDM', pal: 2, at: (t) => { const S = Array.from({ length: 46 }, (_, i) => { const a = TAU * rnd(i), q = fr(rnd(i + 70) + t * (1 + i % 2)); return [cos(a), sin(a), 1.5 + q * q * 44, q]; }); return (x, y) => { let v = 0, w = 0; for (const [c, s, r, q] of S) { const along = x * c + y * s, d = abs(x * s - y * c), len = 0.8 + q * 9; if (along < r && along > r - len) { const g = glow(d, 0.55 + q * 0.35) * (0.25 + 0.75 * q) * (1 - (r - along) / len * 0.8); if (g > v) { v = g; w = along > r - 1.6 ? 0.8 : 0; } } } return [x / 60 + y / 90 + 1, v, w]; }; } },
  { id: 'heart', name: 'Heartbeat', pack: 'EDM', pal: 6, at: (t) => { const b = beat(t), k = 11.5 * (1 + 0.16 * b); return (x, y) => { const X = x / k, Y = -(y + 7) / k + 0.12, f = (X * X + Y * Y - 1) ** 3 - X * X * Y ** 3; if (f < 0) return [0.02 + Y * 0.1 + 1, 0.55 + 0.45 * b, f > -0.12 ? 0.5 : 0]; const px = x + 16, d = fr((px / 32 - t) + 1), q = px % 16, e = q > 6 && q < 11 ? [0, -7, 6, -2, 0][floor(q - 6)] : 0, l = glow(abs(y - 21 - e), 1.1); return [0.35, l * (0.15 + 0.85 * d * d), 0.2]; }; } },
  { id: 'chev', name: 'Hardstyle', pack: 'EDM', pal: 3, at: (t) => (x, y) => { const q = fr((y - abs(x) * 0.9) / 16 + t), e = q < 0.5; return [(y - abs(x) * 0.9) / 64 + 1, e ? 0.35 + 0.65 * (1 - q * 2) : 0.03, q < 0.07 ? 0.7 : 0]; } },
  { id: 'spiral', name: 'Hypno Spiral', pack: 'EDM', pal: 0, at: (t) => (x, y) => { const r = hypot(x, y), a = Math.atan2(y, x), q = 0.5 + 0.5 * sin(a * 3 + r / 2.3 - TAU * t); return [r / 40 - t + 1, q ** 2.2 * clamp(r / 3, 0.2), 0]; } },
  // ===== Waves =====
  { id: 'ribbons', name: 'Ribbons', pack: 'Waves', pal: 5, at: (t) => (x, y) => { let v = 0, c = 0; for (let i = 0; i < 4; i++) { const cx = 9.5 * sin(y / (8 + i * 2) + TAU * (t * (i % 2 ? 1 : -1) + i / 4)) + 2.5 * sin(y / 4.5 - TAU * t), g = glow(abs(x - cx), 1.5); if (g > v) { v = g; c = i / 4; } } return [c + y / 160 + 1, v, v > 0.97 ? 0.3 : 0]; } },
  { id: 'ocean', name: 'Ocean', pack: 'Waves', pal: 2, at: (t) => (x, y) => { for (let k = 4; k >= 0; k--) { const top = -20 + k * 11 + 3.2 * sin(x / (4 + k * 0.6) + TAU * (t * (k % 2 ? -1 : 1) + k * 0.29)) + 1.6 * sin(x / 2.6 - TAU * t + k); if (y > top) return [0.04 + k * 0.07, clamp(0.8 - (y - top) / 16, 0.12), y - top < 1.3 ? 0.75 : 0]; } const r = hypot(x - 7, y + 26); return [0.6, r < 4 ? 0.9 : 0, 0.9]; } },
  { id: 'aurora', name: 'Aurora', pack: 'Waves', pal: 4, at: (t) => (x, y) => { let v = 0, c = 0; for (let i = 0; i < 3; i++) { const base = 14 - i * 13 + 5 * sin(x / 6 + TAU * (t + i / 3)) + 3 * sin(x / 3.1 - TAU * (t - i / 5)), d = base - y, g = d > 0 ? Math.exp(-d / 15) * (0.55 + 0.45 * sin(x * 1.3 + i * 2 + TAU * t * (i % 2 ? 1 : -1))) : glow(d, 1.2); if (g > v) { v = g; c = i / 5 + clamp(d / 50); } } const s = rnd(floor(x + 50) * 13 + floor(y + 50) * 57); return s > 0.985 && v < 0.3 ? [0, 0.7, 1] : [c, v, 0]; } },
  { id: 'neon', name: 'Neon Soundwave', pack: 'Waves', pal: 0, at: (t) => (x, y) => { const e = Math.exp(-((y / 20) ** 2)), a = 13 * e * (0.6 * sin(y / 2.4 + TAU * 2 * t) + 0.4 * sin(y / 4.7 - TAU * t)), d = abs(x - a), d2 = abs(x + a * 0.7); return [y / 64 + 0.5 + t, max(glow(d, 1), 0.45 * glow(d2, 1), 0.22 * Math.exp(-d / 4)), d < 0.7 ? 0.6 : 0]; } },
  { id: 'ripple', name: 'Ripples', pack: 'Waves', pal: 2, at: (t) => (x, y) => { const a = sin(hypot(x - 7, y + 15) / 1.9 - TAU * 2 * t), b = sin(hypot(x + 8, y - 14) / 1.9 - TAU * 2 * t), v = (a + b) / 2; return [0.3 + v * 0.2 + y / 100 + 1, max(0, v) ** 1.4, v > 0.86 ? 0.5 : 0]; } },
  { id: 'silk', name: 'Silk', pack: 'Waves', pal: 6, at: (t) => (x, y) => { const u = x / 9 + 1.3 * sin(y / 13 + TAU * t), v = y / 15 + 0.9 * sin(x / 8 - TAU * t), f = 0.5 + 0.5 * sin(3 * u + 2 * sin(v * 2 + TAU * t)); return [u / 5 + v / 6 + 2, 0.12 + 0.88 * f * f, f > 0.96 ? 0.3 : 0]; } },
  { id: 'lava', name: 'Lava Lamp', pack: 'Waves', pal: 3, n: 30, at: (t) => { const B = Array.from({ length: 7 }, (_, i) => [8 * sin(TAU * (t + rnd(i))) * (0.5 + rnd(i + 4) * 0.6), 27 * cos(TAU * (t + i / 7)) + 4 * sin(TAU * (2 * t + rnd(i + 8))), 4 + 3.5 * rnd(i + 20)]); return (x, y) => { let s = 0; for (const [a, b, r] of B) s += (r * r) / ((x - a) ** 2 + (y - b) ** 2 + 1); const q = clamp((s - 0.85) * 4); return [y / 90 + s / 14 + 1, q * (0.6 + 0.4 * clamp(s - 1)) + 0.05, s > 2.6 ? 0.35 : 0]; }; } },
  { id: 'river', name: 'Rainbow River', pack: 'Waves', pal: 5, at: (t) => (x, y) => { const q = (y + 7 * sin(x / 6 + TAU * t) + x * 0.6) / 32 - t, l = fr(q * 4); return [q / 2 + t * 1.5 + 2, l < 0.72 ? 0.55 + 0.45 * sin(l / 0.72 * Math.PI) : 0.04, 0]; } },
];
const PACKS = ['Decadence', 'EDM', 'Waves'];

// ---------- turn a saved item into frames ----------
function painter(look, pal, size) {
  const n = look.n || 36, k = look.flat ? 1 : size || 1, isText = !look.id;
  return (i) => {
    const s = look.at(i / n, i), f = new Uint8ClampedArray(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [p, b, w] = isText ? s(x, y) : s((x - 15.5) / k, (y - 31.5) / k), o = (y * W + x) * 3; if (!(b > 0)) continue;
      const c = color(pal, p), q = clamp(w), v = clamp(b); for (let j = 0; j < 3; j++) f[o + j] = (c[j] + (255 - c[j]) * q) * v;
    }
    return f;
  };
}
const pace = (speed) => [360, 290, 230, 180, 140, 110, 90, 70, 55, 45][speed - 1];
// Frames are drawn only when asked for, so swiping stays quick.
function build(it) {
  if (it.k === 'pic') return { n: it.frames.length, at: (i) => it.frames[i], delay: it.frames.length > 1 ? pace(it.speed) : 1000 };
  const look = it.k === 'text' ? textLook(it) : LOOKS.find((l) => l.id === it.id);
  const draw = painter(look, it.pal, it.size), done = []; return { n: look.n || 36, at: (i) => (done[i] ||= draw(i)), delay: Math.round(pace(it.speed) * (look.slow || 1)) };
}
