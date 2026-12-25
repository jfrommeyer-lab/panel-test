// The screen: tabs, previews, photos, the set and the battery estimate.
'use strict';
const $ = (id) => document.getElementById(id);
const TABS = [['looks', 'Looks'], ['name', 'Name'], ['photo', 'Photo'], ['live', 'Live'], ['set', 'Set'], ['power', 'Power']], MOTIONS = ['Still', 'Breathe', 'Pulse', 'Color wash'], SECS = [5, 10, 20, 30], KEY = 'packlights';
const look = (id, o) => { const l = LOOKS.find((q) => q.id === id); return { k: 'look', id, pal: l.pal, size: 1, speed: 5, ...o }; };
const S = { tab: 'looks', pack: 0, at: [0, 0, 0], tune: {}, text: { k: 'text', text: 'DECADENCE', layout: 0, fx: 0, pal: 5, speed: 5 }, pic: { zoom: 1, punch: 5, speed: 5, motion: 0, x: 0, y: 0 }, bright: 8, set: ['disco', 'deca', 'msound', 'count'].map((q) => look(q)), sel: 0, secs: 10, live: { pal: 1, goal: 0, lag: 0 }, run: null, mode: 'gif', fill: 6, v: 4,
  bat: { mah: 25000, used: 0, since: 0, watts: 0, cal: 1, cold: false, started: false } };
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o) for (const k in o) S[k] = o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? { ...S[k], ...o[k] } : o[k]; } catch { /* first visit */ }
if (S.v !== 4) { S.v = 4; S.bright = Math.max(S.bright, 8); S.fill = 6; S.tune = {}; S.text.speed = 5; for (const i of S.set) i.speed = 5; }
setFill(S.fill);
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
const curItem = () => { if (S.tab === 'looks') { const l = curLook(); return look(l.id, S.tune[l.id]); } if (S.tab === 'name') return { ...S.text }; if (S.tab === 'live') return { k: 'live' }; if (S.tab === 'photo') { const f = picFrames(); return f && { k: 'pic', frames: f, speed: S.pic.speed }; } return S.set[S.sel] || null; };
const nameOf = (i) => (!i ? '' : i.k === 'live' ? (S.live.goal ? 'One-minute test' : 'Midnight countdown') : i.k === 'look' ? LOOKS.find((l) => l.id === i.id).name : i.k === 'text' ? cleanText(i.text) || 'Hello' : 'Your picture');
// Idle draw is set so a typical look lands near 2 W, matching the maker's "15+ hours" on a 10,000 mAh bank.
const IDLE = 1.2;
const some = (s) => (s.n < 5 ? Array.from({ length: s.n }, (_, i) => s.at(i)) : [0, 0.25, 0.5, 0.75].map((q) => s.at(floor(q * s.n))));
const watts = (frames, b) => { let s = 0; for (const f of frames) for (let i = 0; i < f.length; i++) s += GAMMA[LIFT[f[i]]]; return IDLE + 9 * (s / (frames.length * W * H * 3 * 255)) * (b / 10); };
const usable = () => S.bat.mah * 3.7 / 1000 * 0.8 * (S.bat.cold ? 0.75 : 1);     // about 20% goes to the bank's 5 V conversion
const hrs = (h) => (h >= 10 ? `${Math.round(h)} h` : `${floor(h)} h ${Math.round((h % 1) * 60 / 5) * 5} min`.replace(' 60 min', ' 55 min'));
let item = null, show = null, frame = 0, last = 0;
function refresh() { item = curItem(); if (item?.k === 'live') { liveShown = ''; const face = [new Uint8ClampedArray(W * H * 3)]; show = { face, n: 1, at: () => face[0], delay: 1000 }; return livePaint(); } if (item?.k === 'pic') framesOf2(item); show = item && build(item); frame = 0; info(); draw(); }
const framesOf2 = (i) => { if (!i.frames) framesOf(i); };
function info() {
  const L = packLooks(), n = S.tab === 'looks' ? `${S.at[S.pack] % L.length + 1} of ${L.length}` : S.tab === 'name' ? LAYOUTS[S.text.layout] : S.tab === 'photo' ? (src ? 'Drag the picture to move it' : '') : S.set.length ? `${S.sel + 1} of ${S.set.length} in your set` : '';
  $('nm').textContent = item ? nameOf(item) : S.tab === 'photo' ? 'Pick a picture' : 'Your set is empty'; $('pos').textContent = item ? n : S.tab === 'photo' ? 'Faces and logos work best zoomed in.' : 'Add looks from the other tabs.';
  const w = show ? watts(some(show), S.bright) * S.bat.cal : 0; $('use').textContent = show ? `About ${w.toFixed(1)} watts,` : ''; $('use2').textContent = show ? `${hrs(usable() / w)} on a full bank` : '';
  document.querySelector('.arr').hidden = S.tab === 'live' || (S.tab === 'photo' && !src);
}
const cx = $('cv').getContext('2d'), img = cx.createImageData(W, H); img.data.fill(255);
let SOFT = lutFor(FILL[S.fill - 1] / FILL[5]);                                   // the preview moves with the fill slider
function draw() {
  const f = show?.at(frame % show.n), d = img.data;
  for (let i = 0; i < W * H; i++) for (let j = 0; j < 3; j++) d[i * 4 + j] = Math.max(24, f ? SOFT[f[i * 3 + j]] : 0);
  cx.putImageData(img, 0, 0);
}
function loop(t) { if (S.tab === 'live' && !document.hidden) livePaint(); if (show && show.n > 1 && S.tab !== 'power' && !document.hidden && t - last >= show.delay) { last = t; frame = (frame + 1) % show.n; draw(); } requestAnimationFrame(loop); }

// ---------- controls ----------
const chips = (id, names, get, set) => { const el = $(id); el.replaceChildren(...names.map((n, i) => { const b = document.createElement('button'); b.textContent = n; b.setAttribute('aria-pressed', get() === i); b.onclick = () => { set(i); paintUI(); refresh(); save(); }; return b; })); };
const swatches = (id, get, set) => { $(id).replaceChildren(...PALS.map((p, i) => { const b = document.createElement('button'); b.setAttribute('aria-label', p.name); b.setAttribute('aria-pressed', get() === i); b.style.background = `linear-gradient(135deg,${p.c.map((c) => `rgb(${c})`).join(',')})`; b.onclick = () => { set(i); paintUI(); refresh(); save(); }; return b; })); };
const tune = (o) => { const id = curLook().id; S.tune[id] = { ...S.tune[id], ...o }; };
function paintUI() {
  $('nav').replaceChildren(...TABS.map(([k, n]) => { const b = document.createElement('button'); b.textContent = n; b.role = 'tab'; b.setAttribute('aria-selected', S.tab === k); b.onclick = () => { S.tab = k; say(''); paintUI(); refresh(); save(); }; return b; }));
  for (const [k] of TABS) $('t-' + k).hidden = S.tab !== k; $('stage').hidden = S.tab === 'power'; $('foot').hidden = S.tab === 'power'; const wide = S.tab === 'set' || S.tab === 'live'; $('add').hidden = wide; $('go').style.gridColumn = wide ? '1/-1' : '';
  $('go').firstChild.textContent = S.tab === 'set' ? 'Save set to panel' : S.tab === 'live' ? (S.live.goal ? 'Start the test' : 'Start countdown') : 'Send to panel';
  const l = curLook(), t = look(l.id, S.tune[l.id]);
  chips('packs', PACKS, () => S.pack, (i) => (S.pack = i)); swatches('pal1', () => t.pal, (i) => tune({ pal: i })); $('speed').value = t.speed; $('size').value = t.size; $('size').disabled = !!l.flat;
  chips('lay', LAYOUTS, () => S.text.layout, (i) => (S.text.layout = i)); chips('fx', EFFECTS, () => S.text.fx, (i) => (S.text.fx = i)); swatches('pal2', () => S.text.pal, (i) => (S.text.pal = i)); if (document.activeElement !== $('txt')) $('txt').value = S.text.text; $('tspeed').value = S.text.speed;
  chips('mot', MOTIONS, () => S.pic.motion, (i) => (S.pic.motion = i)); $('mot').hidden = !!src && src.frames.length > 1; $('pz').value = S.pic.zoom; $('pp').value = S.pic.punch; $('ps').value = S.pic.speed;
  chips('lgoal', ['Midnight', 'One-minute test'], () => S.live.goal, (i) => (S.live.goal = i)); swatches('pal3', () => S.live.pal, (i) => (S.live.pal = i));
  chips('secs', SECS.map((s) => `${s} sec`), () => SECS.indexOf(S.secs), (i) => (S.secs = SECS[i])); $('fill').value = S.fill; $('br1').value = $('br2').value = S.bright; $('rm').disabled = $('one').disabled = !S.set.length;
  if (S.tab === 'set') thumbs(); if (S.tab === 'power') power();
}
function thumbs() {
  S.sel = Math.max(0, Math.min(S.sel, S.set.length - 1));
  $('thumbs').replaceChildren(...Array.from({ length: 8 }, (_, i) => { const it = S.set[i]; if (!it) return document.createElement('i'); const b = document.createElement('button'), c = document.createElement('canvas'); c.width = W; c.height = H; if (it.k === 'pic') framesOf(it); const s = build(it), f = s.at(floor(s.n * 0.4)), d = new ImageData(W, H); for (let q = 0; q < W * H; q++) { d.data.set(f.subarray(q * 3, q * 3 + 3), q * 4); d.data[q * 4 + 3] = 255; } c.getContext('2d').putImageData(d, 0, 0); b.append(c); b.setAttribute('aria-label', nameOf(it)); b.setAttribute('aria-pressed', i === S.sel); b.onclick = () => { S.sel = i; paintUI(); refresh(); save(); }; return b; }));
}
const step = (d) => { const go = (v, n) => (v + d + n) % n; if (S.tab === 'looks') S.at[S.pack] = go(S.at[S.pack], packLooks().length); else if (S.tab === 'name') S.text.layout = go(S.text.layout, 4); else if (S.tab === 'photo') { if (src?.frames.length === 1) S.pic.motion = go(S.pic.motion, 4); } else if (S.set.length) S.sel = go(S.sel, S.set.length); paintUI(); refresh(); save(); };
$('prev').onclick = () => step(-1); $('next').onclick = () => step(1);
let heavy = 0; const soon = () => { clearTimeout(heavy); heavy = setTimeout(() => { refresh(); save(); }, 60); };
const slide = (id, fn) => ($(id).oninput = (e) => { fn(+e.target.value); soon(); });
slide('fill', (v) => { S.fill = v; setFill(v); SOFT = lutFor(FILL[v - 1] / FILL[5]); }); slide('speed', (v) => tune({ speed: v })); slide('size', (v) => tune({ size: v })); slide('tspeed', (v) => (S.text.speed = v)); slide('pz', (v) => (S.pic.zoom = v)); slide('pp', (v) => (S.pic.punch = v)); slide('ps', (v) => (S.pic.speed = v));
$('txt').oninput = (e) => { S.text.text = e.target.value; soon(); };
for (const id of ['br1', 'br2']) { $(id).oninput = (e) => { S.bright = +e.target.value; $('br1').value = $('br2').value = S.bright; info(); if (S.tab === 'power') power(); }; $(id).onchange = async () => { const was = onPanel; mark(was); save(); if (S.tab === 'power') power(); if (Panel.live && !busy) try { await Panel.bright(S.bright); } catch (e) { say(e.message, 1); } }; }
let grab = null; $('stage').onpointerdown = (e) => { if (e.target.closest('button')) return; grab = { x: e.clientX, y: e.clientY, px: S.pic.x, py: S.pic.y }; e.currentTarget.setPointerCapture?.(e.pointerId); };
$('stage').onpointermove = (e) => { if (!grab || S.tab !== 'photo' || !src) return; const r = $('led').getBoundingClientRect(), k = Math.max(r.width / src.w, r.height / src.h) * S.pic.zoom, mx = (src.w * k - r.width) / 2, my = (src.h * k - r.height) / 2; if (mx > 0.5) S.pic.x = clamp(grab.px + (e.clientX - grab.x) / mx, -1, 1); if (my > 0.5) S.pic.y = clamp(grab.py + (e.clientY - grab.y) / my, -1, 1); soon(); };
$('stage').onpointerup = (e) => { const d = grab ? e.clientX - grab.x : 0; grab = null; if (S.tab !== 'photo' && Math.abs(d) > 35) step(d < 0 ? 1 : -1); }; $('stage').onpointercancel = () => (grab = null);
$('pick').onclick = () => $('file').click();
$('file').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; say('Opening it…'); try { await loadPhoto(f); say(''); } catch { say("That file didn't open. Try a JPG, PNG or GIF.", 1); } paintUI(); refresh(); };
$('add').onclick = () => { if (!item) return say('Pick a picture first.', 1); if (S.set.length >= 8) return say('Your set holds 8. Remove one first.', 1); const it = item.k === 'pic' ? { k: 'pic', speed: item.speed, gif: b64(writeGif(item.frames, 100, 128)) } : { ...item }; S.set.push(it); S.sel = S.set.length - 1; if (save()) say(`Added. ${S.set.length} in your set.`); else { S.set.pop(); say('No room left to save that picture. Remove one from your set.', 1); } };
$('rm').onclick = () => { S.set.splice(S.sel, 1); paintUI(); refresh(); save(); };

// ---------- sending ----------
let busy = false, onPanel = 0;                                                   // onPanel: watts at full brightness scale, see mark()
const say = (t, bad) => { $('msg').textContent = t; $('msg').className = bad ? 'bad' : ''; };
const foot = [...$('foot').children], footBack = () => $('foot').replaceChildren(...foot);
const NOBT = "This browser can't use Bluetooth. Open this address in the free Bluefy app.";
function friendly(e) { return e?.kind === 'nopick' ? `No panel picked. If your panel wasn't listed, unplug the panel, plug it back in and tap Connect. (${e.message})` : e?.kind === 'nolist' ? `Bluefy didn't open its device list. Check Bluetooth is on, close Bluefy fully, open it and tap Connect. (${e.message})` : e?.kind === 'away' ? `${e.message} Check that it's lit and iLEDColor is closed, then tap Connect.` : e?.kind === 'lost' ? `${e.message} Turn it off and on, then tap Connect.` : e?.message || String(e); }
addEventListener('pagehide', () => Panel.forget());                                // a reload must let go, or the panel stays hidden from the list
Panel.onState = () => { $('con').textContent = Panel.opening ? 'Connecting…' : Panel.live ? (Panel.dev.name || 'Connected').replace(/^iled(color|eyes)-/, 'Panel ') : Panel.dev ? 'Reconnect' : 'Connect'; $('con').className = Panel.live ? 'on' : ''; };
async function connect(all) { if (!navigator.bluetooth) { say(NOBT, 1); return false; } say(Panel.dev && !all ? 'Connecting. This can take a few seconds.' : 'Pick the name that matches the code on your panel.'); try { Panel.dev && !all ? await Panel.open() : await Panel.pick(all); await Panel.bright(S.bright).catch(() => {}); say('Connected.'); return true; } catch (e) { if (Panel.dev && !Panel.live) Panel.forget(); say(friendly(e), 1); return false; } }
let tries = 0; $('con').onclick = async () => { if (Panel.opening) return say('Still connecting. Give it a few seconds.'); if (busy) return say('Still sending. Give it a few seconds.'); if (Panel.live) { say('Checking the panel…'); try { await Panel.bright(S.bright); return say('Connected, and the panel is answering.'); } catch { try { Panel.dev.gatt.disconnect(); } catch { /* closed */ } } } const ok = await connect(tries >= 1); tries = ok ? 0 : tries + 1; if (!ok && tries === 1 && navigator.bluetooth) say(`${$('msg').textContent} The next try lists every device.`, 1); };
async function work(label, job) {
  if (busy) return false; if (!Panel.live && !Panel.dev && !(await connect())) return false;
  busy = true; const go = $('go'), t = go.firstChild, b = go.lastChild, was = t.textContent; go.disabled = true; t.textContent = label; say('Keep this page open until it finishes.'); let lock; try { lock = await Promise.race([navigator.wakeLock?.request('screen'), sleep(500)]); } catch { /* optional */ }
  try { await new Promise((r) => setTimeout(r, 30)); await job((f) => { b.style.width = f * 100 + '%'; t.textContent = f ? `${label} ${Math.round(f * 100)}%` : 'Trying again, smaller pieces'; }); return true; }
  catch (e) { if (e.kind === 'away' || (e.kind === 'lost' && !Panel.live)) Panel.forget(); say(friendly(e), 1); if (e.kind === 'full') offerWipe(); return false; }
  finally { busy = false; go.disabled = false; t.textContent = was; b.style.width = 0; lock?.release?.(); Panel.onState(); }
}
const ask2 = (yes, no, onYes, onNo) => { const mk = (n, f, c) => { const b = document.createElement('button'); b.textContent = n; b.className = c || ''; b.onclick = () => { footBack(); f(); }; return b; }; const d = [mk(no, onNo), mk(yes, onYes, 'main')]; $('foot').replaceChildren(...d); };
function offerWipe() { say("The panel's memory is full. Clearing it erases everything saved on the panel, including what iLEDColor put there. Your set here stays.", 1); ask2('Clear the panel', 'Not now', () => work('Clearing', () => Panel.wipe()).then((ok) => ok && say('Cleared. Send again.')), () => say('')); }
async function sendOne(it) {
  if (!it) return say('Pick a picture first.', 1); const s = build(it), ok = await work('Sending', async (f) => { $('go').firstChild.textContent = 'Preparing'; const p = await pack(s, S.mode); return Panel.show(p, f); }); if (!ok) return;
  S.run = null; mark(watts(some(s), 10) - IDLE); save(); say(`${nameOf(it)} is on your panel.`);
}
$('go').onclick = async () => {
  if (S.tab === 'live') return startLive(); if (S.tab !== 'set') return sendOne(item); if (!S.set.length) return say('Add a few looks first.', 1);
  const shows = S.set.map((i) => { if (i.k === 'pic') framesOf(i); return build(i); }), ok = await work('Saving', async (f) => { const list = []; for (const [i, s] of shows.entries()) { f(0.001); $('go').firstChild.textContent = `Preparing ${i + 1} of ${shows.length}`; await sleep(10); list.push(await (async (s) => { const n = s.n === 1 ? 5000 : s.n * s.delay; return { p: await pack(s, S.mode, true), times: Math.max(1, Math.min(100, Math.round(S.secs * 1000 / n))) }; })(s)); } return Panel.playlist(list, f); });
  if (ok) { S.run = null; mark(shows.reduce((a, s) => a + watts(some(s), 10) - IDLE, 0) / shows.length); save(); say(`Your set is on the panel. Each one plays about ${S.secs} seconds.`); }
};

// ---------- live countdown ----------
let liveShown = '';
function livePaint() {
  const now = Date.now(), run = S.run && now < S.run.target + 3e6 ? S.run : null, target = run ? run.target : S.live.goal ? now + 60000 : nextMidnight(now), r = target - now, key = liveKey(r, run ? run.fine : 600000), id = key + S.live.pal + (run ? 1 : 0); if (id === liveShown) return; liveShown = id;
  show.face[0] = liveFrame(key, run ? run.pal : S.live.pal, partyYear(nextMidnight(now))); info(); draw(); const h = Math.max(0, r) / 36e5;
  $('pos').textContent = run ? (r > 0 ? 'Your panel should match this' : 'Happy New Year') : 'Preview'; $('lv1').textContent = run ? 'Running on the panel. You can put your phone away.' : S.live.goal ? 'Counts down from 60 to check the timing.' : `Midnight is ${hrs(h)} away by your phone's clock.`;
  $('lv2').textContent = S.live.goal ? 'Tap the button the moment your panel hits zero, and the app corrects any drift.' : 'Shows hours and minutes, then seconds near the end, then fireworks. Start it again in the last 10 minutes for the tightest finish.';
}
async function startLive() {
  if (S.mode === 'frames') return say('The countdown needs GIFs, and this panel was switched to the slower method. Change it under Power.', 1);
  const test = S.live.goal === 1, pal = S.live.pal; let run = null, load = 0; S.run = null; liveShown = '';
  const ok = await work('Loading', async (f) => {
    if (!Panel.live) await Panel.open(); let guess = 0, room = 140000;
    for (let go = 0; ; go++) {
      const goal = nextMidnight(), lead0 = 6000, began = Date.now(), make = (t0) => { const target = test ? t0 + 60000 : goal; return { target, ...liveShow(target - t0, pal, partyYear(nextMidnight()), S.live.lag, room) }; };
      const size = make(began + lead0).gif.length, t0 = 2 * Date.now() - began + Math.ceil(size / Panel.size * Panel.rate * 1.15) + 2500 + guess; if (!test && goal - t0 < 3000) throw new Error('Too close to midnight to load it in time.');
      const m = make(t0), nonce = crypto.getRandomValues(new Uint8Array(6)), gif = join(m.gif.subarray(0, -1), [0x21, 0xfe, 6], nonce, [0, 0x3b]), p = program(S.mode === 'gif2' ? CAP_GIF : head(6, 1, 5), gif); load = watts([m.sample], 10) - IDLE;
      try { await Panel.show(p, f, async () => { const wait = t0 - Date.now(); if (wait < -120) throw new PanelError('Loading ran long.', 'late'); await sleep(Math.max(0, wait)); }); run = { target: m.target, fine: m.fine, pal, n: m.before, test }; return; }
      catch (e) { if (e.kind === 'refused' && room > ROOM) { room = ROOM - 40; continue; } if (e.kind !== 'late' || go >= 2) throw e; guess = guess * 2 + 4000; f(0); }
    }
  });
  if (!ok) return; S.run = run; liveShown = ''; mark(load); save(); if (!test) return say('Started. Your panel is counting on its own.');
  say('Watch the panel.'); ask2('Panel just hit zero', 'Cancel', () => { const off = Date.now() - run.target - 200; S.run = null; liveShown = ''; if (Math.abs(off) > 20000) return say("That's too far off to correct. Run the test again.", 1); if (Math.abs(off) < 400) return say('Right on time.'); S.live.lag = clamp(S.live.lag + off / run.n, -100, 300); save(); say(`It ran ${(Math.abs(off) / 1000).toFixed(1)} seconds ${off > 0 ? 'slow' : 'fast'}. Corrected. Run it once more to check.`); }, () => { S.run = null; liveShown = ''; say(''); });
}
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
$('alt').onclick = () => { S.mode = MODES[(MODES.indexOf(S.mode) + 1) % 3]; S.tab = 'looks'; save(); paintUI(); refresh(); say(`Switched to method ${MODES.indexOf(S.mode) + 1} of 3. Send a look to try it.`); };
setInterval(() => { if (S.tab === 'power') power(); }, 20000);

// Keep the page exactly as tall as what is visible, so the browser's bars never make it scroll or bounce.
const vv = window.visualViewport, tall = () => { if (document.activeElement?.tagName !== 'INPUT' || document.activeElement.type === 'range') document.documentElement.style.setProperty('--vh', Math.round(vv ? vv.height : innerHeight) + 'px'); scrollTo(0, 0); };
(vv || window).addEventListener('resize', tall); document.addEventListener('focusout', () => setTimeout(tall, 80)); tall();
document.addEventListener('gesturestart', (e) => e.preventDefault());
const fit = () => $('stage').style.setProperty('--lw', floor(Math.min($('stage').clientHeight / 2, $('stage').clientWidth * 0.5)) + 'px'); const fitter = new ResizeObserver(fit); fitter.observe($('stage')); fit();
paintUI(); refresh(); if (!navigator.bluetooth) say(NOBT, 1); requestAnimationFrame(loop);
