import { growWorld, FLOOR } from './world.js';
import { Renderer, LENS } from './renderer.js';
import { Fluid } from './fluid.js';
import { Snow } from './snow.js';
import { MusicBox, compose } from './music.js';
import { paginate, flakesFor } from './writing.js';
import { encodeGift, decodeGift, LIMITS } from './link.js';
import { normalizeName, hash4 } from './rng.js';
import { T } from './i18n.js';
import { qAxis, qMul, qConj, qRot, qMat, mul, translate, clamp, TAU } from './math.js';

const $ = (id) => document.getElementById(id), canvas = $('globe');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700;
const store = { get(k) { try { return localStorage.getItem('hogomb.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('hogomb.' + k, v); } catch { /* private mode */ } } };

let lang = store.get('lang') || (/^hu/i.test(navigator.language || '') ? 'hu' : 'en'), t = T[lang] || T.en;
let gift = decodeGift(location.hash), view = gift ? 'gift' : 'make', opened = false, found = false;

let R;
try { R = new Renderer(canvas); } catch (e) { document.body.dataset.view = 'none'; $('sorry').hidden = false; $('sorry').textContent = t.nogl; throw e; }

const fluid = new Fluid(24, FLOOR), snow = new Snow(small ? 13000 : 24000), box = new MusicBox();
const S = { // everything the renderer looks at
  q: [0, 0, 0, 1], pos: [0, 0, 0], zoom: 1, shift: 0, time: 0, now: new Date(), lit: 0, veil: 1, writing: 0, wind: 0, fade: 1, world: null, snow,
};
const body = { yaw: 0, yawV: calm ? 0 : 0.05, pitch: 0, pitchV: 0, roll: 0, rollV: 0, x: 0, vx: 0, lift: 0, held: false, touched: false, omega: [0, 0, 0], vel: [0, 0, 0], prev: [0, 0, 0], shaking: 0 };

// ---- worlds ----------------------------------------------------------------
let current = null, wanted = null, pages = [], pageIx = -1, pageEnd = 0, writeAt = Infinity;

function plateLines() {
  const g = view === 'gift' ? gift : draft();
  return [g.to || t.default, g.from ? t.plate(g.from) : ''];
}
function grow(name) {
  current = normalizeName(name);
  const world = growWorld(name);
  S.world = world; S.lit = 0; found = false;
  R.setWorld(world, hash4(current + '/base')[0]);
  R.setPlate(plateLines());
  fluid.calm(); snow.reset(world.height, Math.sqrt(world.height.length));
  box.load(compose(name));
  const m = world.mood, css = document.documentElement.style, hex = (c) => `rgb(${c.map((v) => Math.round(255 * clamp(v, 0, 1) ** (1 / 2.2))).join(' ')})`;
  css.setProperty('--ink', m.ink); css.setProperty('--room', hex(m.room[0].map((v) => v * 0.55))); css.setProperty('--table', hex(m.table.map((v) => v * 0.5)));
  document.documentElement.dataset.mood = world.info.mood;
  words();
}
const want = (name) => { if (normalizeName(name) !== (wanted ?? current)) { wanted = normalizeName(name); stopWriting(); } };

// ---- shaking and writing ---------------------------------------------------
function agitate(p) { // p: 0..1, how hard
  const n = Math.round(2 + 4 * p);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, b = Math.random() * TAU, r = 0.5 * Math.random();
    fluid.vortex(Math.cos(a) * r, -0.15 + 0.5 * Math.random(), Math.sin(a) * r, Math.cos(b), 1.4 * (Math.random() - 0.3), Math.sin(b), (0.7 + 1.5 * p) * (Math.random() < 0.5 ? -1 : 1), 0.28 + 0.2 * Math.random());
  }
  // and a ring that lifts the middle and falls along the glass
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; fluid.vortex(Math.cos(a) * 0.45, -0.05, Math.sin(a) * 0.45, Math.sin(a), 0, -Math.cos(a), 1.1 * p, 0.3); }
  snow.stir(0.2 + 0.65 * p, 0.4 + 0.8 * p);
}
function shake() {
  if (wanted !== null) return;
  stopWriting(); body.shaking = 1; body.touched = true; box.wind(0.6);
  agitate(0.7); if (box.on) box.chime([14, 11, 9, 7, 11, 14, 16], 0.05, 0.16);
}
function plan() {
  const g = view === 'gift' ? gift : draft();
  const text = g.msg || (view === 'gift' ? g.to : t.msgHint);
  pages = paginate(text); if (g.from) pages.push(...paginate('– ' + g.from));
  pageIx = -1; writeAt = S.time + (calm ? 0.4 : 1.5);
  $('spoken').textContent = text + (g.from ? ' — ' + g.from : '');
}
function stopWriting() { snow.release(); pageIx = -1; pages = []; writeAt = Infinity; }
function script() {
  if (S.time < writeAt) return;
  if (pageIx + 1 < pages.length) {
    const p = pages[++pageIx], len = p.join(' ').length;
    snow.write(flakesFor(p, Math.floor(snow.count * 0.5)));
    writeAt = S.time + 2.7 + len * 0.07; box.chime([7, 9, 11, 14], 0.09, 0.2);
  } else {
    stopWriting();
    if (view === 'gift' && !opened) { opened = true; words(); }
  }
}

// ---- physics of the thing in your hands -------------------------------------
let energy = 0, armed = false;
function simulate(dt) {
  const b = body;
  S.time += dt; S.now = new Date();
  if (b.shaking > 0) {
    b.shaking = Math.max(0, b.shaking - dt / 0.95);
    const e = Math.sin(Math.PI * Math.min(1, b.shaking * 1.2)) * (calm ? 0.25 : 1);
    b.x += (0.13 * e * Math.sin(S.time * 27) - b.x) * 0.5; b.roll = 0.16 * e * Math.sin(S.time * 27 + 0.6); b.lift += (0.1 * e - b.lift) * 0.3;
    if (Math.random() < dt * 9) agitate(0.35);
    if (!b.shaking) plan();
  } else {
    const k = b.held ? 0 : 26;
    b.pitchV += (-k * Math.atan2(Math.sin(b.pitch), Math.cos(b.pitch)) - (b.held ? 14 : 5.5) * b.pitchV) * dt; b.pitch += b.pitchV * dt;
    b.rollV += (-60 * b.roll - 9 * b.rollV) * dt; b.roll += b.rollV * dt;
    b.vx += (-90 * b.x - 11 * b.vx) * dt; b.x += b.vx * dt;
    b.lift += ((b.held ? 0.03 : 0) - b.lift) * (1 - Math.exp(-dt * 8));
  }
  b.yawV += ((b.touched || calm ? 0 : 0.05) - b.yawV) * (1 - Math.exp(-dt * (b.held ? 9 : 0.9))); b.yaw += b.yawV * dt;
  const q = qMul(qMul(qAxis(1, 0, 0, b.pitch), qAxis(0, 0, 1, b.roll)), qAxis(0, 1, 0, b.yaw));
  const up = qRot(q, [0, 1, 0])[1], tilt = Math.acos(clamp(up, -1, 1)), low = Math.max(1, 1.055 * Math.cos(tilt) + 1.08 * Math.sin(tilt));
  const pos = [b.x, Math.max(0, low - 1.055) + b.lift, -0.5 * Math.max(0, low - 1.055)];

  // rotation and acceleration as felt inside
  const d = qMul(qConj(S.q), q), s = (d[3] < 0 ? -2 : 2) / dt, om = [d[0] * s, d[1] * s, d[2] * s], dw = om.map((v, i) => clamp(v - b.omega[i], -5, 5) * 0.35);
  b.omega = om; fluid.twist(...dw);
  const vel = pos.map((v, i) => (v - S.pos[i]) / dt), inv = qConj(q);
  const acc = qRot(inv, vel.map((v, i) => clamp(-(v - b.vel[i]) / dt, -30, 30) * 0.05)); b.vel = vel;
  S.q = q; S.pos = pos;

  // a hand that jerks the globe counts as shaking
  energy *= Math.exp(-dt * 2.2);
  if (b.held && energy > 1) { agitate(Math.min(0.5, energy * 0.12)); energy *= 0.6; armed = true; box.wind(0.12); }
  if (armed && !b.held && Math.abs(b.pitch) < 0.4) { armed = false; stopWriting(); plan(); }

  fluid.step(dt, 0.3, small ? 7 : 10);
  const m = qMat(inv), rot = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  snow.step(dt, fluid, qRot(inv, [0, -1, 0]), acc, rot, S.time);
  if (!calm && up > 0.9 && Math.random() < dt * 75) snow.drizzle(1);
  if (body.shaking === 0) script();

  S.writing += ((snow.writing ? 1 : 0) - S.writing) * (1 - Math.exp(-dt * 3));
  if (wanted !== null) { S.veil = Math.min(1, S.veil + dt * 2.6); if (S.veil === 1) { const n = wanted; wanted = null; grow(n); if (preview) { preview = false; plan(); } } }
  else { S.veil = Math.max(0, S.veil - dt * 0.9); S.lit = Math.min(1, S.lit + dt * (S.veil < 0.5 ? 0.42 : 0)); }
  S.wind += dt * (box.on ? box.tempo : 0) * 1.1;
  box.tick(dt, fluid.speed);
}

// ---- frame loop, with resolution that adapts to the machine ------------------
let last = 0, quality = 1, slow = 0, fast = 0, frames = 0;
function fit() {
  const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(devicePixelRatio || 1, small ? 1.75 : 2);
  const k = dpr * quality * Math.min(1, Math.sqrt((small ? 1.5e6 : 4e6) / (w * h * dpr * dpr)));
  const W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; R.resize(W, H); }
  const panel = $('panel').offsetHeight || 0;
  const p = clamp((panel - 34) / h, 0, 0.5); S.room = 1 - p; S.shift = p + (S.zoom - 1) * 0.16;
}
function frame(ms) {
  requestAnimationFrame(frame);
  const raw = (ms - last) / 1000; last = ms;
  if (raw > 0 && raw < 0.2 && ++frames > 90 && S.veil === 0) {
    if (raw > 0.0235) { slow++; fast = 0; } else { slow = Math.max(0, slow - 0.5); fast++; }
    if (slow > 45 && quality > 0.5) { quality *= 0.85; slow = 0; frames = 0; }
  }
  const dt = clamp(raw, 0.001, 0.034);
  if (dt > 0.02) { simulate(dt / 2); simulate(dt / 2); } else simulate(dt);
  fit(); R.render(S);
}

// ---- hands -------------------------------------------------------------------
const fingers = new Map(); let pinch = 0, moved = 0, lastV = [0, 0], lastT = 0;
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; lastV = [0, 0]; lastT = e.timeStamp; if (fingers.size === 1) { body.held = true; body.touched = true; } });
canvas.addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId); if (!f) { hover(e); return; }
  const dx = e.clientX - f[0], dy = e.clientY - f[1]; f[0] = e.clientX; f[1] = e.clientY;
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(d / pinch); pinch = d; return; }
  moved += Math.abs(dx) + Math.abs(dy);
  const k = 3.2 / canvas.clientHeight, dt = Math.max(4, e.timeStamp - lastT) / 1000; lastT = e.timeStamp;
  body.yaw += dx * k; body.yawV = (dx * k) / dt * 0.6; body.pitch += dy * k; body.pitchV = 0; body.x = clamp(body.x + dx * k * 0.16, -0.2, 0.2);
  const v = [(dx * k) / dt, (dy * k) / dt], jerk = Math.hypot(v[0] - lastV[0], v[1] - lastV[1]);
  if (v[0] * lastV[0] + v[1] * lastV[1] < 0 && jerk > 5) energy += Math.min(1.2, jerk * 0.045); // changed direction, fast
  lastV = v;
});
const up = (e) => { if (!fingers.delete(e.pointerId)) return; pinch = 0; if (!fingers.size) { body.held = false; body.yawV = clamp(body.yawV, -5, 5); if (moved < 6 && e.type === 'pointerup') tap(e); } };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('dblclick', shake);
const zoom = (k) => { S.zoom = clamp(S.zoom * k, 0.85, 4); };
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * 0.0014)); }, { passive: false });

/** Where a point of the globe appears on the page, seen through the water. */
function onPage(p, inside = true) {
  const w = canvas.clientWidth, h = canvas.clientHeight, cam = R.camera(w, h, S), m = mul(cam.vp, mul(translate(...S.pos), qMat(S.q)));
  const at = (v) => { const W = m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15]; return [((m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12]) / W * 0.5 + 0.5) * w, (0.5 - (m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13]) / W * 0.5) * h]; };
  const a = at(p); if (!inside) return a; const c = at([0, 0, 0]); return [c[0] + (a[0] - c[0]) / LENS, c[1] + (a[1] - c[1]) / LENS];
}
const guestAt = () => { const d = S.world.dyn.find((x) => x.guest); return d ? d.where(S.time) : S.world.info.guestAt; };
const near = (e, p, r) => Math.hypot(e.clientX - p[0], e.clientY - p[1]) < r;
function tap(e) {
  if (near(e, onPage([1.12, -0.8, 0], false), 34)) { music(true); box.wind(1); return; }
  const g = guestAt();
  if (g && !found && near(e, onPage(g), 20 + 14 * S.zoom)) { found = true; box.chime([7, 11, 14, 18, 21], 0.08, 0.35); words(); say(t.found(t.guests[S.world.info.guest])); }
}
function hover(e) { if (S.world) canvas.style.cursor = near(e, onPage([1.12, -0.8, 0], false), 34) ? 'pointer' : ''; }

addEventListener('keydown', (e) => {
  if (e.target.closest('input,textarea,button')) return;
  if (e.code === 'Space') { e.preventDefault(); shake(); }
  if (e.key === 'ArrowLeft') { body.touched = true; body.yawV -= 0.6; } if (e.key === 'ArrowRight') { body.touched = true; body.yawV += 0.6; }
  if (e.key === '+') zoom(1.15); if (e.key === '-') zoom(1 / 1.15);
});

// a phone can simply be shaken
let motion = false, lastA = null;
async function listen() {
  if (motion || !('DeviceMotionEvent' in window) || !small) return;
  try { if (DeviceMotionEvent.requestPermission && (await DeviceMotionEvent.requestPermission()) !== 'granted') return; } catch { return; }
  motion = true;
  addEventListener('devicemotion', (e) => {
    const a = e.accelerationIncludingGravity; if (!a || a.x === null) return;
    if (lastA) { energyPhone = energyPhone * 0.9 + Math.hypot(a.x - lastA[0], a.y - lastA[1], a.z - lastA[2]); if (energyPhone > 45 && !body.shaking) { energyPhone = 0; shake(); } }
    lastA = [a.x, a.y, a.z];
  });
}
let energyPhone = 0;

// ---- words around the globe ----------------------------------------------------
const draft = () => ({ to: $('to').value.trim(), msg: $('msg').value.trim(), from: $('from').value.trim() });
let sayTimer = 0;
function say(text) { const n = $('note'); n.textContent = text; n.dataset.on = '1'; clearTimeout(sayTimer); sayTimer = setTimeout(() => { delete n.dataset.on; }, 4200); }

function words() {
  document.documentElement.lang = lang; document.body.dataset.view = view;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t[el.dataset.t];
  $('to').placeholder = t.toHint; $('msg').placeholder = t.msgHint; $('from').placeholder = t.fromHint;
  $('sound').textContent = box.on ? t.soundOff : t.soundOn; $('sound').setAttribute('aria-pressed', box.on);
  canvas.setAttribute('aria-label', t.title + '. ' + t.help);
  if (S.world) {
    const i = S.world.info; $('what').textContent = `${t.kinds[i.kind]} ${t.moods[i.mood]}`;
    $('counts').textContent = `${t.count(i)}. ${found ? t.found(t.guests[i.guest]) : t.hidden}`;
  }
  if (gift) $('arrived').textContent = gift.from ? t.arrivedFrom(gift.to, gift.from) : t.arrived(gift.to);
  $('open').textContent = opened ? t.again : t.open; $('reply').hidden = !opened;
}
function music(on) { if (on) box.start(); else box.stop(); if (on && box.spring < 0.3) box.wind(1); store.set('sound', on ? '1' : '0'); words(); }

let naming = 0, typing = 0, preview = false; // separate timers: people tab on quickly
$('to').addEventListener('input', () => { clearTimeout(naming); naming = setTimeout(() => { want($('to').value || t.default); if (wanted === null) R.setPlate(plateLines()); }, 420); });
for (const id of ['msg', 'from']) $(id).addEventListener('input', () => { clearTimeout(typing); if (id === 'from') R.setPlate(plateLines()); typing = setTimeout(() => { if (!draft().msg) return; if (wanted !== null) { preview = true; return; } stopWriting(); plan(); writeAt = S.time; }, 900); });
$('make').addEventListener('submit', async (e) => {
  e.preventDefault(); const g = draft(); if (!g.to) { $('to').focus(); return; }
  if (!g.msg) g.msg = t.msgHint;
  const url = location.href.split('#')[0] + encodeGift(g);
  try { if (navigator.share && small) { await navigator.share({ url }); return; } await navigator.clipboard.writeText(url); say(t.copied); box.chime([7, 11, 14], 0.08, 0.3); }
  catch (err) { if (err && err.name === 'AbortError') return; const u = $('url'); u.hidden = false; u.value = url; u.select(); say(t.copyBy); }
});
for (const id of ['open', 'stir']) $(id).addEventListener('click', () => { listen(); if (!box.ctx && store.get('sound') !== '0') music(true); shake(); });
$('sound').addEventListener('click', () => music(!box.on));
$('lang').addEventListener('click', () => { const old = t.default; lang = lang === 'hu' ? 'en' : 'hu'; t = T[lang]; store.set('lang', lang); words(); if (view === 'make' && !$('to').value && old !== t.default) want(t.default); else R.setPlate(plateLines()); });
$('reply').addEventListener('click', () => { const g = gift; view = 'make'; gift = null; opened = false; history.replaceState(null, '', location.pathname + location.search); $('to').value = g.from; $('from').value = g.to; stopWriting(); words(); want(g.from || t.default); $('msg').focus(); });
$('save').addEventListener('click', () => {
  const W = 1200, H = 1500, w = canvas.width, h = canvas.height, keep = { zoom: S.zoom, shift: S.shift, room: S.room };
  canvas.width = W; canvas.height = H; R.resize(W, H); S.zoom = 1; S.shift = 0; S.room = 1; R.render(S);
  canvas.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `hogomb-${current.replace(/[^\p{L}\p{N}]+/gu, '-')}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/png');
  Object.assign(S, keep); canvas.width = w; canvas.height = h; R.resize(w, h); R.render(S);
});
addEventListener('hashchange', () => { const g = decodeGift(location.hash); if (g) { gift = g; view = 'gift'; opened = false; words(); want(g.to); if (normalizeName(g.to) === current) R.setPlate(plateLines()); } });
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
for (const k of ['to', 'msg', 'from']) $(k).maxLength = LIMITS[k];

words(); fit(); grow(gift ? gift.to : t.default);
if (new URLSearchParams(location.search).has('dev')) window.hogomb = { S, R, body, fluid, snow, box, simulate, fit, shake, grow, want, plan, agitate, onPage, guestAt, stopWriting, render: () => R.render(S), pages: () => pages };
else requestAnimationFrame(frame);
if (new URLSearchParams(location.search).get('dev') === 'live') requestAnimationFrame(frame);
