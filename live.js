// A countdown that runs on the panel by itself: one long GIF whose frame times follow the real clock,
// started at an exact moment by holding back the "finished" message until then.
'use strict';
const HOLD = 60000;                                                              // longest single frame; some firmware keeps ms in 16 bits
const nextMidnight = (now = Date.now()) => { const d = new Date(now); d.setHours(24, 0, 0, 0); return d.getTime(); };
const partyYear = (target) => { const d = new Date(target); return String(d.getMonth() === 0 && d.getDate() === 1 ? d.getFullYear() : d.getFullYear() + 1); };

// Which frame shows with r ms to go, and when it ends.
function liveStep(r, fine) {
  if (r > 54e5) { const m = Math.ceil(r / 3e5) * 5; return { key: `m${m}`, end: Math.max(54e5, (m - 5) * 60000) }; }   // far out, every 5 minutes is plenty
  if (r > fine) { const m = Math.ceil(r / 60000); return { key: `m${m}`, end: Math.max(fine, (m - 1) * 60000) }; }
  if (r > 10000) { const s = Math.ceil(r / 1000); return { key: `s${s}`, end: (s - 1) * 1000 }; }
  const k = Math.ceil(r / 250); return { key: `z${k}`, end: (k - 1) * 250 };
}
const party = [...Array.from({ length: 20 }, (_, i) => [`b${i}`, 150]), ...Array.from({ length: 10 }, (_, i) => [i % 2 ? 'y' : 'h', 3000]), ...Array.from({ length: 20 }, () => ['y', HOLD])];
function liveFrame(key, pal, year) {
  const f = new Uint8ClampedArray(W * H * 3), n = +key.slice(1), put = (x, y, c) => { const o = (y * W + x) * 3; f[o] = c[0]; f[o + 1] = c[1]; f[o + 2] = c[2]; };
  const shade = (y, p = 0) => color(pal, floor(y / 22) / 4 + p), white = [255, 255, 255], soft = [120, 120, 120];
  const each = (fn) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = fn(x, y); if (c) put(x, y, c); } };
  const row = (s, y0, kx, ky) => { const g = 2, w = s.length * 5 * kx + (s.length - 1) * g, x0 = (W - w) / 2; return (x, y) => inLine(s, x + 0.01 - x0, y - y0, kx, ky, g); };
  const small = (s, y0) => { const x0 = floor((W - (s.length * 6 - 1)) / 2); return (x, y) => inLine(s, x - x0, y - y0, 1, 1, 1); };
  const pair = (a, la, b, lb) => { const A = row(a, 1, 2.8, 2.86), LA = small(la, 23), B = row(b, 34, 2.8, 2.86), LB = small(lb, 56); each((x, y) => (A(x, y) || B(x, y) ? shade(y) : LA(x, y) || LB(x, y) ? soft : null)); };
  const alone = (a, la) => { const A = row(a, 8, 2.8, 5), LA = small(la, 48); each((x, y) => (A(x, y) ? shade(y) : LA(x, y) ? soft : null)); };
  if (key[0] === 'm') n >= 60 ? pair(String(floor(n / 60)), n < 120 ? 'HOUR' : 'HOURS', String(n % 60).padStart(2, '0'), 'MIN') : alone(String(n), 'MIN');
  else if (key[0] === 's') n >= 60 ? pair(String(floor(n / 60)), 'MIN', String(n % 60).padStart(2, '0'), 'SEC') : alone(String(n), 'SEC');
  else if (key[0] === 'z') { const s = String(Math.ceil(n / 4)), q = ((n - 1) % 4 + 1) / 4, A = row(s, 16, s.length > 1 ? 2.8 : 4.6, 4.6); each((x, y) => { if (A(x, y)) return q === 1 ? white : shade(y); const r = hypot(x - 15.5, (y - 31.5) * 0.52); return r > 13.6 && r < 16.4 && fr(Math.atan2(x - 15.5, 31.5 - y) / TAU + 1) < q ? shade(y, 0.4) : null; }); }
  else if (key === 'h') { const A = (x, y) => inLine('HAPPY', x - 1, y - 5, 1, 2, 1), B = row('NEW', 24, 1.8, 2.3), C = (x, y) => inLine('YEAR', x - 4, y - 45, 1, 2, 1); each((x, y) => (A(x, y) || C(x, y) ? shade(y) : B(x, y) ? white : null)); }
  else { const A = row(year.slice(0, 2), 7, 2.8, 3.3), B = row(year.slice(2), 34, 2.8, 3.3), g = key[0] === 'b' ? n / 20 : 1; each((x, y) => { if (A(x, y) || B(x, y)) return key[0] === 'b' && n < 6 ? white : shade(y); if (key[0] === 'y') return null; const X = x - 15.5, Y = y - 31.5, v = max(burst(X, Y, -6, -14, clamp(0.18 + g), 1, 20), burst(X, Y, 7, 12, clamp(0.02 + g), 5, 18)); return v > 0.12 ? color(pal, rnd(floor(x / 6) + floor(y / 6) * 9)).map((c) => c * Math.ceil(v * 4) / 4) : null; }); }
  return f;
}
function liveKey(r, fine) { if (r > 0) return liveStep(r, fine).key; let t = -r; for (const [k, ms] of party) { if (t < ms) return k; t -= ms; } return 'y'; }

// Everything from r0 ms before zero to the end of the party. lag: extra ms the panel spends on each frame.
function liveShow(r0, pal, year, lag, room) {
  const far = r0 > 54e5 ? 90 + (r0 - 54e5) / 3e5 : r0 / 6e4;
  for (const fine of [600000, 480000, 360000, 300000, 240000, 180000, 120000, 60000]) {
    if (fine > 60000 && (far + min(r0, fine) / 1000 + 90) * 265 > room) continue;           // skip builds that clearly won't fit
    const seq = []; let r = r0; while (r > 0) { const s = liveStep(r, fine); seq.push([s.key, r - s.end]); r = s.end; } const before = seq.length; seq.push(...party);
    const cache = liveShow.cache ||= new Map(), frames = [], delays = []; let due = 0, spent = 0;
    for (const [key, ms] of seq) { const k = `${key}|${pal}|${year}|${LIFT[128]}`; if (!cache.has(k)) cache.set(k, forLed(liveFrame(key, pal, year))); frames.push(cache.get(k)); due += ms; const d = Math.max(20, Math.round((due - spent - lag) / 10) * 10); delays.push(d); spent += d + lag; }
    const gif = writeGif(frames, delays, 8); if (gif.length <= room || fine === 60000) return { gif, before, fine, delays, sample: frames[0] };
  }
}
