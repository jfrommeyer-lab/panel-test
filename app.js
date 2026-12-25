// The screen: tabs, previews, photos, the set and the battery estimate.
'use strict';
const $ = (id) => document.getElementById(id);
const TABS = [['looks', 'Looks'], ['name', 'Name'], ['photo', 'Photo'], ['set', 'Set'], ['power', 'Power']], MOTIONS = ['Still', 'Breathe', 'Pulse', 'Color wash'], SECS = [5, 10, 20, 30], KEY = 'packlights';
const look = (id, o) => { const l = LOOKS.find((q) => q.id === id); return { k: 'look', id, pal: l.pal, size: 1, speed: 6, ...o }; };
const S = { tab: 'looks', pack: 0, at: [0, 0, 0], tune: {}, text: { k: 'text', text: 'DECADENCE', layout: 0, fx: 0, pal: 5, speed: 6 }, pic: { zoom: 1, punch: 5, speed: 5, motion: 0, x: 0, y: 0 }, bright: 6, set: ['disco', 'deca', 'msound', 'count'].map((q) => look(q)), sel: 0, secs: 10, mode: 'gif', sure: false,
  bat: { mah: 25000, used: 0, since: 0, watts: 0, cal: 1, cold: false, started: false } };
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o) for (const k in o) S[k] = o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? { ...S[k], ...o[k] } : o[k]; } catch { /* first visit */ }
S.set = S.set.filter((i) => i.k !== 'look' || LOOKS.some((l) => l.id === i.id));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ ...S, set: S.set.map(({ frames, ...i }) => i) })); return true; } catch { return false; } };

// ---------- photos ----------
let src = null;                                                                  // { w, h, frames: [canvas], delay }
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rgbOf = (d) => { const f = new Uint8ClampedArray(W * H * 3); for (let i = 0; i < W * H; i++) for (let j = 0; j < 3; j++) f[i * 3 + j] = d[i * 4 + j]; return f; };
const framesOf = (it) => (it.frames ||= readGif(unb64(it.gif), 80).frames.map((f) => rgbOf(f.rgba)));
async function loadPhoto(file) {
  const u = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...u.subarray(0, 3)) === 'GIF') {
    const g = readGif(u, 200); if (!g.frames.length) throw new Error('empty'); const step = Math.ceil(g.frames.length / 36), fs = g.frames.filter((_, i) => i % step === 0);
    src = { w: g.w, h: g.h, frames: fs.map((f) => { const c = document.createElement('canvas'); c.width = g.w; c.height = g.h; c.getContext('2d').putImageData(new ImageData(f.rgba, g.w, g.h), 0, 0); return c; }) };
    S.pic.speed = 10 - [40, 50, 62, 75, 90, 105, 125, 150, 180].filter((d) => g.frames[0].delay * step > d).length;
  } else {
    const url = URL.createObjectURL(file), im = new Image(); im.src = url; await im.decode(); const k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); src = { w: c.width, h: c.height, frames: [c] };
  }
  Object.assign(S.pic, { zoom: 1, x: 0, y: 0 });
}
const big = document.createElement('canvas'); big.width = W * 8; big.height = H * 8;
function shrink(c, zoom) {                                                       // average in linear light, so thin bright details survive
  const k = Math.max(big.width / src.w, big.height / src.h) * zoom, w = src.w * k, h = src.h * k, g = big.getContext('2d', { willReadFrequently: true }), out = new Float32Array(W * H * 3);
  const mx = (w - big.width) / 2, my = (h - big.height) / 2; g.fillStyle = '#000'; g.fillRect(0, 0, big.width, big.height); g.imageSmoothingQuality = 'high'; g.drawImage(c, -mx + S.pic.x * mx, -my + S.pic.y * my, w, h);
  const d = g.getImageData(0, 0, big.width, big.height).data; for (let y = 0; y < H * 8; y++) for (let x = 0; x < W * 8; x++) { const i = (y * W * 8 + x) * 4, o = ((y >> 3) * W + (x >> 3)) * 3; for (let j = 0; j < 3; j++) out[o + j] += (d[i + j] / 255) ** 2.2 / 64; }
  return out.map((v) => v ** (1 / 2.2));
}
function sharpen(f, punch) {
  const lum = new Float32Array(W * H), o = new Uint8ClampedArray(f.length), a = punch / 10; for (let i = 0; i < W * H; i++) lum[i] = 0.3 * f[i * 3] + 0.59 * f[i * 3 + 1] + 0.11 * f[i * 3 + 2];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < W && Y < H) { s += lum[Y * W + X]; n++; } } const q = y * W + x, L = lum[q], c = clamp(L + (L - s / n) * 1.4 * a), t = c + (c * c * (3 - 2 * c) - c) * a * 1.3; for (let j = 0; j < 3; j++) o[q * 3 + j] = 255 * clamp(t + (f[q * 3 + j] - L) * (1 + a * 1.1)); }
  return o;
}
function hue(f, t) { const a = TAU * t, c = cos(a), s = sin(a) / Math.sqrt(3), k = (1 - c) / 3, o = new Uint8ClampedArray(f.length); for (let i = 0; i < f.length; i += 3) { const [r, g, b] = [f[i], f[i + 1], f[i + 2]]; o[i] = r * (c + k) + g * (k - s) + b * (k + s); o[i + 1] = r * (k + s) + g * (c + k) + b * (k - s); o[i + 2] = r * (k - s) + g * (k + s) + b * (c + k); } return o; }
function picFrames() {
  if (!src) return null; const p = S.pic, m = src.frames.length > 1 ? 0 : p.motion;
  let raw = m === 1 ? Array.from({ length: 20 }, (_, i) => shrink(src.frames[0], p.zoom * (1.1 - 0.1 * cos(TAU * i / 20)))) : src.frames.map((c) => shrink(c, p.zoom));
  const all = []; for (const f of raw) for (let i = 0; i < f.length; i += 9) all.push(Math.max(f[i], f[i + 1], f[i + 2])); all.sort((a, b) => a - b); const lo = Math.min(0.3, all[floor(all.length * 0.02)]) * 0.8, hi = Math.max(lo + 0.25, all[floor(all.length * 0.985)]);
  raw = raw.map((f) => sharpen(f.map((v) => clamp((v - lo) / (hi - lo))), p.punch));
  if (m === 2) return Array.from({ length: 20 }, (_, i) => raw[0].map((v) => v * (0.62 + 0.38 * cos(TAU * i / 20)))); if (m === 3) return Array.from({ length: 24 }, (_, i) => hue(raw[0], i / 24)); return raw;
}

// ---------- what is on the stage ----------
const packLooks = (p = S.pack) => LOOKS.filter((l) => l.pack === PACKS[p]);
const curLook = () => packLooks()[S.at[S.pack] % packLooks().length];
const curItem = () => { if (S.tab === 'looks') { const l = curLook(); return look(l.id, S.tune[l.id]); } if (S.tab === 'name') return { ...S.text }; if (S.tab === 'photo') { const f = picFrames(); return f && { k: 'pic', frames: f, speed: S.pic.speed }; } return S.set[S.sel] || null; };
const nameOf = (i) => (!i ? '' : i.k === 'look' ? LOOKS.find((l) => l.id === i.id).name : i.k === 'text' ? cleanText(i.text) || 'Hello' : 'Your picture');
// Idle draw is set so a typical look lands near 2 W, matching the maker's "15+ hours" on a 10,000 mAh bank.
const IDLE = 1.2;
const watts = (frames, b) => { let s = 0; for (const f of frames) for (const v of f) s += GAMMA[v]; return IDLE + 9 * (s / (frames.length * W * H * 3 * 255)) * (b / 10); };
const usable = () => S.bat.mah * 3.7 / 1000 * 0.8 * (S.bat.cold ? 0.75 : 1);     // about 20% goes to the bank's 5 V conversion
const hrs = (h) => (h >= 10 ? `${Math.round(h)} h` : `${floor(h)} h ${Math.round((h % 1) * 60 / 5) * 5} min`.replace(' 60 min', ' 55 min'));
let item = null, show = null, frame = 0, last = 0;
function refresh() { item = curItem(); if (item?.k === 'pic') framesOf2(item); show = item && build(item); frame = 0; info(); draw(); }
const framesOf2 = (i) => { if (!i.frames) framesOf(i); };
function info() {
  const L = packLooks(), n = S.tab === 'looks' ? `${S.at[S.pack] % L.length + 1} of ${L.length}` : S.tab === 'name' ? LAYOUTS[S.text.layout] : S.tab === 'photo' ? (src ? 'Drag the picture to move it' : '') : S.set.length ? `${S.sel + 1} of ${S.set.length} in your set` : '';
  $('nm').textContent = item ? nameOf(item) : S.tab === 'photo' ? 'Pick a picture' : 'Your set is empty'; $('pos').textContent = item ? n : S.tab === 'photo' ? 'Faces and logos work best zoomed in.' : 'Add looks from the other tabs.';
  const w = show ? watts(show.frames, S.bright) * S.bat.cal : 0; $('use').textContent = show ? `About ${w.toFixed(1)} watts,` : ''; $('use2').textContent = show ? `${hrs(usable() / w)} on a full bank` : '';
  document.querySelector('.arr').hidden = S.tab === 'photo' && !src;
}
const cx = $('cv').getContext('2d');
function draw() {
  cx.fillStyle = '#070707'; cx.fillRect(0, 0, 256, 512); const f = show?.frames[frame % show.frames.length];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 3, on = f && f[o] + f[o + 1] + f[o + 2] > 12; cx.fillStyle = on ? `rgb(${f[o]},${f[o + 1]},${f[o + 2]})` : '#1a1a1a'; cx.beginPath(); cx.arc(x * 8 + 4, y * 8 + 4, 3.5, 0, 7); cx.fill(); }
}
function loop(t) { if (show && show.frames.length > 1 && S.tab !== 'power' && !document.hidden && t - last >= show.delay) { last = t; frame = (frame + 1) % show.frames.length; draw(); } requestAnimationFrame(loop); }

// ---------- controls ----------
const chips = (id, names, get, set) => { const el = $(id); el.replaceChildren(...names.map((n, i) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', get() === i); b.onclick = () => { set(i); paintUI(); refresh(); save(); }; return b; })); };
const swatches = (id, get, set) => { $(id).replaceChildren(...PALS.map((p, i) => { const b = document.createElement('button'); b.setAttribute('aria-label', p.name); b.setAttribute('aria-pressed', get() === i); b.style.background = `linear-gradient(135deg,${p.c.map((c) => `rgb(${c})`).join(',')})`; b.onclick = () => { set(i); paintUI(); refresh(); save(); }; return b; })); };
const tune = (o) => { const id = curLook().id; S.tune[id] = { ...S.tune[id], ...o }; };
function paintUI() {
  $('nav').replaceChildren(...TABS.map(([k, n]) => { const b = document.createElement('button'); b.textContent = n; b.role = 'tab'; b.setAttribute('aria-selected', S.tab === k); b.onclick = () => { S.tab = k; say(''); paintUI(); refresh(); save(); }; return b; }));
  for (const [k] of TABS) $('t-' + k).hidden = S.tab !== k; $('stage').hidden = S.tab === 'power'; $('foot').hidden = S.tab === 'power'; $('add').hidden = S.tab === 'set'; $('go').style.gridColumn = S.tab === 'set' ? '1/-1' : '';
  $('go').firstChild.textContent = S.tab === 'set' ? 'Save set to panel' : 'Send to panel';
  const l = curLook(), t = look(l.id, S.tune[l.id]);
  chips('packs', PACKS, () => S.pack, (i) => (S.pack = i)); swatches('pal1', () => t.pal, (i) => tune({ pal: i })); $('speed').value = t.speed; $('size').value = t.size; $('size').disabled = !!l.flat;
  chips('lay', LAYOUTS, () => S.text.layout, (i) => (S.text.layout = i)); chips('fx', EFFECTS, () => S.text.fx, (i) => (S.text.fx = i)); swatches('pal2', () => S.text.pal, (i) => (S.text.pal = i)); if (document.activeElement !== $('txt')) $('txt').value = S.text.text; $('tspeed').value = S.text.speed;
  chips('mot', MOTIONS, () => S.pic.motion, (i) => (S.pic.motion = i)); $('mot').hidden = !!src && src.frames.length > 1; $('pz').value = S.pic.zoom; $('pp').value = S.pic.punch; $('ps').value = S.pic.speed;
  chips('secs', SECS.map((s) => `${s} sec`), () => SECS.indexOf(S.secs), (i) => (S.secs = SECS[i])); $('br1').value = $('br2').value = S.bright; $('rm').disabled = $('one').disabled = !S.set.length;
  if (S.tab === 'set') thumbs(); if (S.tab === 'power') power();
}
function thumbs() {
  S.sel = Math.max(0, Math.min(S.sel, S.set.length - 1));
  $('thumbs').replaceChildren(...Array.from({ length: 8 }, (_, i) => { const it = S.set[i]; if (!it) return document.createElement('i'); const b = document.createElement('button'), c = document.createElement('canvas'); c.width = W; c.height = H; if (it.k === 'pic') framesOf(it); const s = build(it), f = s.frames[floor(s.frames.length * 0.4)], d = new ImageData(W, H); for (let q = 0; q < W * H; q++) { d.data.set(f.subarray(q * 3, q * 3 + 3), q * 4); d.data[q * 4 + 3] = 255; } c.getContext('2d').putImageData(d, 0, 0); b.append(c); b.setAttribute('aria-label', nameOf(it)); b.setAttribute('aria-pressed', i === S.sel); b.onclick = () => { S.sel = i; paintUI(); refresh(); save(); }; return b; }));
}
const step = (d) => { const go = (v, n) => (v + d + n) % n; if (S.tab === 'looks') S.at[S.pack] = go(S.at[S.pack], packLooks().length); else if (S.tab === 'name') S.text.layout = go(S.text.layout, 4); else if (S.tab === 'photo') { if (src?.frames.length === 1) S.pic.motion = go(S.pic.motion, 4); } else if (S.set.length) S.sel = go(S.sel, S.set.length); paintUI(); refresh(); save(); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
let heavy = 0; const soon = () => { clearTimeout(heavy); heavy = setTimeout(() => { refresh(); save(); }, 60); };
const slide = (id, fn) => ($(id).oninput = (e) => { fn(+e.target.value); soon(); });
slide('speed', (v) => tune({ speed: v })); slide('size', (v) => tune({ size: v })); slide('tspeed', (v) => (S.text.speed = v)); slide('pz', (v) => (S.pic.zoom = v)); slide('pp', (v) => (S.pic.punch = v)); slide('ps', (v) => (S.pic.speed = v));
$('txt').oninput = (e) => { S.text.text = e.target.value; soon(); };
for (const id of ['br1', 'br2']) { $(id).oninput = (e) => { S.bright = +e.target.value; $('br1').value = $('br2').value = S.bright; info(); if (S.tab === 'power') power(); }; $(id).onchange = async () => { const was = onPanel; mark(was); save(); if (S.tab === 'power') power(); if (Panel.live && !busy) try { await Panel.bright(S.bright); } catch (e) { say(e.message, 1); } }; }
let grab = null; $('led').onpointerdown = (e) => { grab = { x: e.clientX, y: e.clientY, px: S.pic.x, py: S.pic.y }; $('led').setPointerCapture(e.pointerId); };
$('led').onpointermove = (e) => { if (!grab || S.tab !== 'photo' || !src) return; const r = $('led').getBoundingClientRect(), k = Math.max(r.width / src.w, r.height / src.h) * S.pic.zoom, mx = (src.w * k - r.width) / 2, my = (src.h * k - r.height) / 2; if (mx > 0.5) S.pic.x = clamp(grab.px + (e.clientX - grab.x) / mx, -1, 1); if (my > 0.5) S.pic.y = clamp(grab.py + (e.clientY - grab.y) / my, -1, 1); soon(); };
$('led').onpointerup = (e) => { const d = grab ? e.clientX - grab.x : 0; grab = null; if (S.tab !== 'photo' && Math.abs(d) > 35) step(d < 0 ? 1 : -1); }; $('led').onpointercancel = () => (grab = null);
$('pick').onclick = () => $('file').click();
$('file').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; say('Opening it…'); try { await loadPhoto(f); say(''); } catch { say("That file didn't open. Try a JPG, PNG or GIF.", 1); } paintUI(); refresh(); };
$('add').onclick = () => { if (!item) return say('Pick a picture first.', 1); if (S.set.length >= 8) return say('Your set holds 8. Remove one first.', 1); const it = item.k === 'pic' ? { k: 'pic', speed: item.speed, gif: b64(writeGif(item.frames, 100, 128)) } : { ...item }; S.set.push(it); S.sel = S.set.length - 1; if (save()) say(`Added. ${S.set.length} in your set.`); else { S.set.pop(); say('No room left to save that picture. Remove one from your set.', 1); } };
$('rm').onclick = () => { S.set.splice(S.sel, 1); paintUI(); refresh(); save(); };

// ---------- sending ----------
let busy = false, onPanel = 0;                                                   // onPanel: watts at full brightness scale, see mark()
const say = (t, bad) => { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; };
const foot = [...$('foot').children], footBack = () => $('foot').replaceChildren(...foot);
const NOBT = "This browser can't use Bluetooth. Open this address in the free Bluefy app.";
function friendly(e) { return e?.name === 'NotFoundError' ? 'No panel picked. Turn it on and close iLEDColor, then try again.' : e?.kind === 'lost' ? `${e.message} Turn it off and on, then send again.` : e?.message || String(e); }
Panel.onState = () => { $('con').textContent = Panel.live ? (Panel.dev.name || 'Connected').replace(/^iled(color|eyes)-/, 'Panel ') : Panel.dev ? 'Reconnect' : 'Connect'; $('con').className = Panel.live ? 'on' : ''; };
async function connect(all) { if (!navigator.bluetooth) { say(NOBT, 1); return false; } say('Pick the name that matches the code on your panel.'); try { Panel.dev && !all ? await Panel.open() : await Panel.pick(all); await Panel.bright(S.bright).catch(() => {}); say('Connected.'); return true; } catch (e) { if (Panel.dev && !Panel.live) { Panel.dev = null; Panel.onState(); } say(friendly(e), 1); return false; } }
let tries = 0; $('con').onclick = async () => { if (busy || Panel.live) return Panel.live && say('Already connected.'); const ok = await connect(tries >= 1); tries = ok ? 0 : tries + 1; if (!ok && tries === 1 && navigator.bluetooth) say(`${$('msg').textContent} The next try lists every device.`, 1); };
async function work(label, job) {
  if (busy) return false; if (!Panel.live && !Panel.dev && !(await connect())) return false;
  busy = true; const go = $('go'), t = go.firstChild, b = go.lastChild, was = t.textContent; go.disabled = true; t.textContent = label; say('Keep this page open until it finishes.'); let lock; try { lock = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
  try { await new Promise((r) => setTimeout(r, 30)); await job((f) => { b.style.width = f * 100 + '%'; t.textContent = f ? `${label} ${Math.round(f * 100)}%` : 'Trying again, smaller pieces'; }); return true; }
  catch (e) { say(friendly(e), 1); if (e.kind === 'full') offerWipe(); return false; }
  finally { busy = false; go.disabled = false; t.textContent = was; b.style.width = 0; lock?.release?.(); Panel.onState(); }
}
const ask2 = (yes, no, onYes, onNo) => { const mk = (n, f, c) => { const b = document.createElement('button'); b.textContent = n; b.className = c || ''; b.onclick = () => { footBack(); f(); }; return b; }; const d = [mk(no, onNo), mk(yes, onYes, 'main')]; $('foot').replaceChildren(...d); };
function offerWipe() { say("The panel's memory is full. Clearing it erases everything saved on the panel, including what iLEDColor put there. Your set here stays.", 1); ask2('Clear the panel', 'Not now', () => work('Clearing', () => Panel.wipe()).then((ok) => ok && say('Cleared. Send again.')), () => say('')); }
async function sendOne(it) {
  if (!it) return say('Pick a picture first.', 1); const s = build(it), ok = await work('Sending', (f) => Panel.show(pack(s, S.mode), f)); if (!ok) return;
  mark(watts(s.frames, 10) - IDLE); save(); say(`${nameOf(it)} is on your panel.`); if (s.frames.length > 1 && !S.sure) checkMoving(it);
}
function checkMoving(it) { say('Quick check: is it moving on the panel?'); ask2("Yes, it's moving", 'No', () => { S.sure = true; save(); say("Good. I won't ask again."); }, () => { const i = MODES.indexOf(S.mode) + 1; if (i >= MODES.length) { S.mode = 'gif'; save(); return say('None of the three ways worked. Tell Claude: "all 3 modes failed".', 1); } S.mode = MODES[i]; save(); sendOne(it); }); }
$('go').onclick = async () => {
  if (S.tab !== 'set') return sendOne(item); if (!S.set.length) return say('Add a few looks first.', 1);
  const shows = S.set.map((i) => { if (i.k === 'pic') framesOf(i); return build(i); }), ok = await work('Saving', (f) => Panel.playlist(shows.map((s) => { const n = s.frames.length === 1 ? 5000 : s.frames.length * s.delay; return { p: pack(s, S.mode, true), times: Math.max(1, Math.min(100, Math.round(S.secs * 1000 / n))) }; }), f));
  if (ok) { mark(shows.reduce((a, s) => a + watts(s.frames, 10) - IDLE, 0) / shows.length); save(); say(`Your set is on the panel. Each one plays about ${S.secs} seconds.`); }
};
$('one').onclick = () => sendOne(S.set[S.sel]);

// ---------- battery ----------
const B = S.bat; onPanel = B.load || 0;
const nowW = () => (IDLE + onPanel * S.bright / 10) * B.cal;
function accrue() { if (B.since) { const n = Date.now(); B.used += B.watts * (n - B.since) / 3.6e6; B.since = n; } }
function mark(load) { accrue(); onPanel = B.load = load; B.watts = nowW(); if (load && !B.since) { B.since = Date.now(); B.started = true; } }
function power() {
  accrue(); const full = usable(), left = Math.max(0, full - B.used), p = left / full, w = B.since ? B.watts : nowW(), h = left / Math.max(0.3, w), b = $('bar').firstChild;
  $('left').textContent = left <= 0 ? 'Probably empty' : `${hrs(h)} left`; b.style.width = p * 100 + '%'; b.className = p < 0.15 ? 'bad' : p < 0.35 ? 'warn' : '';
  const at = new Date(Date.now() + h * 36e5); $('dies').textContent = !B.since ? 'Starts counting when you send something.' : left <= 0 ? 'Enter the real % below if your bank disagrees.' : `Dies around ${at.toLocaleString([], h > 20 ? { weekday: 'short', hour: 'numeric' } : { hour: 'numeric', minute: '2-digit' })}`;
  $('draw').textContent = `${Math.round(p * 100)}% charge, about ${w.toFixed(1)} watts ${B.since ? 'now' : 'with this look'}`; $('pwr').textContent = B.since ? 'Turn panel off' : 'Panel is on'; $('cold').setAttribute('aria-pressed', !!B.cold); if (document.activeElement !== $('mah')) $('mah').value = B.mah;
}
$('full').onclick = () => { B.used = 0; if (B.since) B.since = Date.now(); say('Starting from 100%.'); power(); save(); };
$('pwr').onclick = async () => { if (busy) return; if (B.since) { accrue(); B.since = 0; if (Panel.live) try { await Panel.power(false); say('Panel off, and the clock is paused.'); } catch (e) { say(friendly(e), 1); } else say('Clock paused. Switch the panel off at the cable.'); } else { if (Panel.live) try { await Panel.power(true); } catch (e) { say(friendly(e), 1); } B.watts = nowW(); B.since = Date.now(); say('Counting.'); } power(); save(); };
$('mah').onchange = (e) => { const v = +e.target.value; if (v >= 1000 && v <= 200000) B.mah = v; power(); save(); }; $('cold').onclick = () => { B.cold = !B.cold; power(); save(); };
$('fix').onclick = () => { const raw = $('pct').value, v = +raw; if (raw === '' || !(v >= 0 && v <= 100)) return say('Type the % your power bank shows.', 1); accrue(); const real = usable() * (1 - v / 100), learned = B.used > usable() * 0.04 && real > 0; if (learned) { B.cal = Math.max(0.3, Math.min(3, B.cal * real / B.used)); B.watts = nowW(); } B.used = real; $('pct').value = ''; $('pct').blur(); say(learned ? `Matched. Your panel really draws about ${B.watts.toFixed(1)} watts.` : 'Set. Do it again after an hour or two so it can learn.'); power(); save(); };
$('alt').onclick = () => { S.mode = MODES[(MODES.indexOf(S.mode) + 1) % 3]; S.sure = false; S.tab = 'looks'; save(); paintUI(); refresh(); say(`Switched to method ${MODES.indexOf(S.mode) + 1} of 3. Send a look to try it.`); };
setInterval(() => { if (S.tab === 'power') power(); }, 20000);

const fit = () => $('stage').style.setProperty('--lw', floor(Math.min($('stage').clientHeight / 2, $('stage').clientWidth * 0.5)) + 'px'); const fitter = new ResizeObserver(fit); fitter.observe($('stage')); fit();
paintUI(); refresh(); if (!navigator.bluetooth) say(NOBT, 1); requestAnimationFrame(loop);
