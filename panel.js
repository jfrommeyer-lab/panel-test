// Encoding pictures for the panel, and sending them over Bluetooth.
// Wire format: iLEDColor service A950, as documented by set4npl/ledsign and zagi/iledcolor_small (both MIT).
'use strict';
// The panel darkens mid tones by itself, so pictures are lifted before sending. Fill 1..10 sets how much.
const FILL = [1.8, 1.4, 1.15, 1, 0.87, 0.75, 0.63, 0.52, 0.43, 0.35], lutFor = (g) => Uint8Array.from({ length: 256 }, (_, v) => (v < 6 ? 0 : Math.round(255 * (v / 255) ** g)));
const GAMMA = lutFor(2.2); let LIFT = lutFor(FILL[5]); const setFill = (n) => { LIFT = lutFor(FILL[n - 1]); };
const forLed = (f) => { const o = new Uint8Array(f.length); for (let i = 0; i < o.length; i++) o[i] = LIFT[f[i]]; return o; };
const join = (...parts) => { const o = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
const u16 = (n) => [(n >> 8) & 255, n & 255], u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n) => [n & 255, (n >> 8) & 255];
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

// ---------- GIF writer ----------
function quantize(frames, maxColors) {
  const hist = new Map(); for (const f of frames) for (let i = 0; i < f.length; i += 3) { const k = (f[i] >> 2) << 12 | (f[i + 1] >> 2) << 6 | f[i + 2] >> 2; hist.set(k, (hist.get(k) || 0) + 1); }
  const pts = [...hist].map(([k, n]) => [k >> 12, (k >> 6) & 63, k & 63, n, k]);
  const box = (p) => { let a = 0, r = -1; for (let c = 0; c < 3; c++) { let lo = 64, hi = -1; for (const q of p) { if (q[c] < lo) lo = q[c]; if (q[c] > hi) hi = q[c]; } if (hi - lo > r) { r = hi - lo; a = c; } } return { p, a, r, n: p.reduce((s, q) => s + q[3], 0) }; };
  const boxes = [box(pts)];
  while (boxes.length < maxColors) {
    let bi = -1, bs = 0; boxes.forEach((b, i) => { const s = b.p.length > 1 ? b.r * Math.sqrt(b.n) : 0; if (s > bs) { bs = s; bi = i; } }); if (bi < 0) break;
    const b = boxes[bi]; b.p.sort((x, y) => x[b.a] - y[b.a]); let s = 0, m = 0; while (m < b.p.length - 1 && s < b.n / 2) s += b.p[m++][3]; m = Math.max(1, m);
    boxes.splice(bi, 1, box(b.p.slice(0, m)), box(b.p.slice(m)));
  }
  const map = new Map(), pal = boxes.map((b, i) => { const c = [0, 0, 0]; for (const q of b.p) { map.set(q[4], i); for (let j = 0; j < 3; j++) c[j] += q[j] * q[3]; } return c.map((v) => { const q = Math.round(v / b.n); return (q << 2) | (q >> 4); }); });
  const seen = new Map(); return { pal, idx: frames.map((f) => { if (seen.has(f)) return seen.get(f); const o = new Uint8Array(f.length / 3); for (let i = 0; i < o.length; i++) o[i] = map.get((f[i * 3] >> 2) << 12 | (f[i * 3 + 1] >> 2) << 6 | f[i * 3 + 2] >> 2); seen.set(f, o); return o; }) };
}
function lzw(px, min) {
  const clear = 1 << min, out = []; let acc = 0, n = 0, size = min + 1, next = clear + 2, dict = new Map(), cur = px[0];
  const put = (c) => { acc |= c << n; n += size; while (n > 7) { out.push(acc & 255); acc >>>= 8; n -= 8; } };
  put(clear);
  for (let i = 1; i < px.length; i++) {
    const key = cur * 256 + px[i]; if (dict.has(key)) { cur = dict.get(key); continue; }
    put(cur);
    if (next < 4096) { dict.set(key, next); if (next === 1 << size && size < 12) size++; next++; } else { put(clear); dict = new Map(); size = min + 1; next = clear + 2; }
    cur = px[i];
  }
  put(cur); put(clear + 1); if (n) out.push(acc & 255);
  return out;
}
function writeGif(frames, delayMs, colors = 96) {
  const { pal, idx } = quantize(frames, colors); let bits = 2; while (1 << bits < pal.length) bits++;
  const b = [...ascii('GIF89a'), ...le16(W), ...le16(H), 0x80 | (bits - 1) << 4 | (bits - 1), 0, 0]; for (let i = 0; i < 1 << bits; i++) b.push(...(pal[i] || [0, 0, 0]));
  b.push(0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  const done = new Map(); for (const [i, f] of idx.entries()) { const ms = Array.isArray(delayMs) ? delayMs[i] : delayMs; b.push(0x21, 0xf9, 4, 4, ...le16(Math.max(2, Math.round(ms / 10))), 0, 0, 0x2c, 0, 0, 0, 0, ...le16(W), ...le16(H), 0, bits); const src = frames[i], d = done.get(src) || lzw(f, bits); done.set(src, d); for (let i = 0; i < d.length; i += 255) { const c = d.slice(i, i + 255); b.push(c.length); for (const v of c) b.push(v); } b.push(0); }
  b.push(0x3b); return Uint8Array.from(b);
}

// ---------- GIF reader (for GIFs the person picks) ----------
function readGif(u, limit = 60) {
  const w = u[6] | u[7] << 8, h = u[8] | u[9] << 8; let p = 13, gct = null; if (u[10] & 128) { const n = 3 << ((u[10] & 7) + 1); gct = u.subarray(p, p + n); p += n; }
  const cv = new Uint8ClampedArray(w * h * 4), out = []; let delay = 100, tr = -1, disp = 0;
  const blocks = () => { const parts = []; while (u[p]) { parts.push(u.subarray(p + 1, p + 1 + u[p])); p += u[p] + 1; } p++; return join(...parts); };
  while (p < u.length && u[p] !== 0x3b && out.length < limit) {
    if (u[p] === 0x21) { const t = u[p + 1]; p += 2; const d = blocks(); if (t === 0xf9 && d.length >= 4) { disp = (d[0] >> 2) & 7; tr = d[0] & 1 ? d[3] : -1; delay = (d[1] | d[2] << 8) * 10 || 100; } continue; }
    if (u[p] !== 0x2c) { p++; continue; }
    const x0 = u[p + 1] | u[p + 2] << 8, y0 = u[p + 3] | u[p + 4] << 8, fw = u[p + 5] | u[p + 6] << 8, fh = u[p + 7] | u[p + 8] << 8, fl = u[p + 9]; p += 10; let ct = gct; if (fl & 128) { const n = 3 << ((fl & 7) + 1); ct = u.subarray(p, p + n); p += n; }
    const min = u[p++], data = blocks(), px = new Uint8Array(fw * fh), pre = new Int16Array(4096), suf = new Uint8Array(4096), st = new Uint8Array(4097), clear = 1 << min; for (let i = 0; i < clear; i++) { pre[i] = -1; suf[i] = i; }
    let size = min + 1, next = clear + 2, prev = -1, first = 0, acc = 0, n = 0, o = 0;
    for (let i = 0; i < data.length && o < px.length; i++) { acc |= data[i] << n; n += 8; while (n >= size) { let c = acc & ((1 << size) - 1); acc >>>= size; n -= size; if (c === clear) { size = min + 1; next = clear + 2; prev = -1; continue; } if (c === clear + 1) { i = data.length; break; } let q = c, s = 0; if (c >= next) { if (prev < 0) break; st[s++] = first; q = prev; } while (q >= 0) { st[s++] = suf[q]; q = pre[q]; } first = st[s - 1]; while (s && o < px.length) px[o++] = st[--s]; if (prev >= 0 && next < 4096) { pre[next] = prev; suf[next++] = first; if (next === 1 << size && size < 12) size++; } prev = c; } }
    const keep = disp === 3 ? cv.slice() : null, row = (j) => { if (!(fl & 64)) return j; const a = Math.ceil(fh / 8), b = Math.ceil((fh - 4) / 8), c = Math.ceil((fh - 2) / 4); return j < a ? j * 8 : j < a + b ? (j - a) * 8 + 4 : j < a + b + c ? (j - a - b) * 4 + 2 : (j - a - b - c) * 2 + 1; };
    for (let j = 0; j < fh; j++) for (let i = 0, y = y0 + row(j); i < fw; i++) { const c = px[j * fw + i], q = (y * w + x0 + i) * 4; if (c === tr || x0 + i >= w || y >= h) continue; cv[q] = ct[c * 3]; cv[q + 1] = ct[c * 3 + 1]; cv[q + 2] = ct[c * 3 + 2]; cv[q + 3] = 255; }
    out.push({ rgba: cv.slice(), delay }); if (disp === 2) for (let j = y0; j < Math.min(h, y0 + fh); j++) cv.fill(0, (j * w + x0) * 4, (j * w + Math.min(w, x0 + fw)) * 4); else if (keep) cv.set(keep); tr = -1; disp = 0;
  }
  return { w, h, frames: out };
}

// ---------- packages ----------
function crc32c(d) { let c = 0xffffffff; for (const b of d) c = (c >>> 8) ^ crc32c.t[(c ^ b) & 255]; return (c ^ 0xffffffff) >>> 0; }
crc32c.t = Uint32Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? (i >>> 1) ^ 0x82f63b78 : i >>> 1; return i; });
function wire(cmd, data) { const b = join([0x54, cmd, ...u16(data.length + 2)], data); let s = 0; for (const v of b) s += v; return join(b, u16(s & 0xffff)); }
function program(tail, content) { const part = join([0, 0, 0, 0, ...u16(W), ...u16(H)], tail, content), id = crc32c(part); return { id, bytes: join(u32(id), [1, 0, 0, 0], new Uint8Array(16), part) }; }
const head = (type, frames, dwell) => [0, 0, 0, type, ...u16(frames), 0, 0, dwell, 0, 100, 0, 0, 0];
const CAP_GIF = [0, 0, 0, 6, 0, 1, 0, 0x64, 4, 0, 0, 0x64, 0, 0];               // header one tested cap uses
const MODES = ['gif', 'gif2', 'frames'], ROOM = 65000;
async function pack(show, mode, forSet) {
  let fs = [], delay = show.delay, t = Date.now(); for (let i = 0; i < show.n; i++) { fs.push(forLed(show.at(i))); if (Date.now() - t > 40) { await sleep(0); t = Date.now(); } }
  if (fs.length === 1 && !forSet) return program(head(1, 1, 5), fs[0]);
  if (fs.length === 1) { fs = [fs[0], fs[0]]; delay = 2500; }                      // a still in a set needs a length of its own
  if (mode === 'frames') { while (fs.length > 12) { fs = fs.filter((_, i) => i % 2 === 0); delay *= 2; } return program(head(2, fs.length, Math.max(1, Math.min(255, Math.round(delay / 20)))), join(...fs.map((f) => join(f, [0, 1])))); }
  let gif = writeGif(fs, delay); for (const c of [48, 24]) if (gif.length > ROOM) gif = writeGif(fs, delay, c);
  while (gif.length > ROOM) { fs = fs.filter((_, i) => i % 2 === 0); delay *= 2; gif = writeGif(fs, delay, 96); }
  return program(mode === 'gif2' ? CAP_GIF : head(6, 1, 5), gif);
}

// ---------- Bluetooth ----------
const uuid = (s) => `0000${s}-0000-1000-8000-00805f9b34fb`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class PanelError extends Error { constructor(m, kind) { super(m); this.kind = kind; } }
const Panel = {
  dev: null, ctl: null, bulk: null, note: null, wait: null, size: 232, rate: 60, onState() {},
  get live() { return !!this.dev?.gatt.connected && !!this.ctl; },
  heard(e) { const v = e.target.value, d = new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice(), w = this.wait; if (w && d[0] === 0x54 && d[1] === w.cmd) { this.wait = null; clearTimeout(w.t); w.ok(d); } },
  ask(ch, cmd, data, ms) {
    return new Promise((ok, no) => {
      const w = this.wait = { cmd, ok, no, t: setTimeout(() => { if (this.wait === w) this.wait = null; no(new PanelError("The panel didn't answer.", 'lost')); }, ms) }, f = wire(cmd, data);
      Promise.resolve().then(() => (ch.writeValueWithoutResponse ? ch.writeValueWithoutResponse(f) : ch.writeValue(f))).catch((e) => { clearTimeout(w.t); if (this.wait === w) this.wait = null; no(new PanelError(e.message || String(e), 'lost')); });
    });
  },
  dropped() { this.ctl = null; const w = this.wait; this.wait = null; if (w) { clearTimeout(w.t); w.no(new PanelError('The panel disconnected.', 'lost')); } this.onState(); },
  async pick(all) {
    const o = { optionalServices: [uuid('a950')] }, t = Date.now(); let dev;
    // Bluefy can reject with a bare number instead of an error, so name the step. A rejection within a second means no list ever opened.
    try { dev = await navigator.bluetooth.requestDevice(all ? { ...o, acceptAllDevices: true } : { ...o, filters: ['iledcolor', 'iLEDColor', 'iledeyes', 'iLedEyes'].map((namePrefix) => ({ namePrefix })) }); if (!dev) throw 'none'; }
    catch (e) { const code = typeof e === 'object' ? e?.name || e?.code || '' : e; throw new PanelError(String(code || 'unknown'), Date.now() - t < 1000 ? 'nolist' : 'nopick'); }
    if (dev !== this.dev) dev.addEventListener('gattserverdisconnected', () => dev === this.dev && this.dropped()); this.dev = dev; await this.open();
  },
  // A phone will wait forever for a panel that is off, so every step has a time limit, and a failed try lets go of the panel.
  // Without letting go, a half-made link keeps the panel out of the pick list.
  open() { return this.opening ||= this.link().finally(() => { this.opening = null; this.onState(); }); },
  async link() {
    const dev = this.dev, turn = this.turn = (this.turn || 0) + 1, away = () => new PanelError("Couldn't reach the panel.", 'away');
    const within = (job, ms) => { let t; return Promise.race([job, new Promise((_, no) => { t = setTimeout(() => no(away()), ms); })]).finally(() => clearTimeout(t)); };
    setTimeout(() => this.onState());
    try {
      const joined = dev.gatt.connect(); joined.then(() => { if (this.turn !== turn || this.gaveUp === turn) dev.gatt.disconnect(); }, () => {});
      const server = await within(joined, 9000), svc = await within(server.getPrimaryService(uuid('a950')), 6000), get = (c) => within(svc.getCharacteristic(uuid(c)), 6000), ctl = await get('a951'), bulk = await get('a952'), note = await get('a953');
      if (note !== this.note) { note.addEventListener('characteristicvaluechanged', (e) => this.heard(e)); this.note = note; } await within(note.startNotifications(), 6000);
      await this.ask(ctl, 0x0d, [0], 3000); await this.ask(ctl, 0x0f, [0, 0, 0, 0, 0, 0], 3000); this.ctl = ctl; this.bulk = bulk;
    } catch (e) { this.gaveUp = turn; this.ctl = null; try { dev.gatt.disconnect(); } catch { /* closed */ } throw e instanceof PanelError ? e : away(); }
  },
  forget() { try { this.dev?.gatt.disconnect(); } catch { /* closed */ } this.dev = this.ctl = null; this.onState(); },
  async simple(cmd, data) { if (!this.live) await this.open(); const r = await this.ask(this.ctl, cmd, data, 3000); return r[4]; },
  bright(n) { return this.simple(0x09, [11 - n, 0, 0, 0, 0, 0, 0, 0, 0]); },     // n: 1 dim .. 10 bright; the panel counts the other way
  power(on) { return this.simple(0x0a, [on ? 1 : 0, 0, 0, 0, 0, 0, 0, 0, 0]); },
  wipe() { return this.simple(0x02, [0]); },
  async body(p, start, tick, hold) {
    const st = (await start())[4]; if (st === 3) { tick(1); return 'stored'; } if (st === 2) throw new PanelError("The panel's memory is full.", 'full'); if (st !== 1) throw new PanelError(`The panel refused it (${st}).`, 'refused');
    const t0 = Date.now(); let n = 0; for (let o = 0, i = 0; o < p.bytes.length; o += this.size, i++) { const c = p.bytes.subarray(o, o + this.size), a = await this.ask(this.bulk, 0x00, join(u32(i), u16(c.length), c), 3000); if (a[8] !== 1) throw new PanelError(`The panel refused part ${i + 1} (${a[8]}).`, 'refused'); tick(Math.min(1, (o + this.size) / p.bytes.length)); n++; }
    if (n > 8) this.rate = (Date.now() - t0) / n; if (hold) await hold();
    if ((await this.ask(this.bulk, 0x01, [1], 8000))[4] !== 1) throw new PanelError('The panel refused the finished file.', 'refused'); return 'sent';
  },
  // Lost data usually means the pieces were too big for this phone, so retry smaller before giving up.
  async retry(job, tick) {
    for (;;) try { if (!this.live) await this.open(); return await job(); } catch (e) { const s = { 232: 170, 170: 100, 100: 20 }[this.size]; if (e.kind !== 'lost' || !s) { if (e.kind === 'lost') this.size = 232; throw e; } this.size = s; tick(0); try { this.dev.gatt.disconnect(); } catch { /* closed */ } this.ctl = null; await sleep(900); }
  },
  show(p, tick, hold) { return this.retry(() => this.body(p, () => this.ask(this.ctl, 0x06, [...u32(p.id), ...u32(p.bytes.length), 0, 0, 0], 4000), tick, hold), tick); },
  playlist(list, tick) {
    return this.retry(async () => { const all = list.reduce((a, q) => a + q.p.bytes.length, 0); let done = 0;
      for (const [i, { p, times }] of list.entries()) { await this.body(p, () => this.ask(this.ctl, 0x03, [list.length, i, ...u32(p.id), ...u32(p.bytes.length), times, 0, 0, 0], 4000), (f) => tick((done + f * p.bytes.length) / all)); done += p.bytes.length; }
      if ((await this.ask(this.ctl, 0x08, [1], 8000))[4] !== 1) throw new PanelError("The panel didn't save the set.", 'refused'); }, tick);
  },
};
