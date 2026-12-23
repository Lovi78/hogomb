// A music box. The letters of the name become the opening motif; a small set
// of old-fashioned rules turns it into sixteen bars that end where they should.
import { makeRng, normalizeName } from './rng.js';

const MODES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], lydian: [0, 2, 4, 6, 7, 9, 11] };
const PROGRESSIONS = { // four bars, as scale degrees of the chord roots
  major: [[0, 5, 3, 4], [0, 3, 0, 4], [0, 4, 5, 3], [0, 2, 3, 4]],
  minor: [[0, 5, 2, 6], [0, 3, 0, 6], [0, 6, 5, 6], [0, 5, 3, 4]],
  dorian: [[0, 3, 0, 6], [0, 6, 3, 0], [0, 2, 3, 6]],
  lydian: [[0, 1, 0, 4], [0, 4, 1, 4], [0, 5, 1, 4]],
};
const RHYTHMS = { // note lengths in eighths
  6: [[2, 2, 2], [4, 2], [3, 1, 2], [2, 1, 1, 2], [2, 4], [1, 1, 2, 2]],
  8: [[2, 2, 2, 2], [4, 2, 2], [3, 1, 4], [2, 2, 4], [2, 1, 1, 2, 2], [3, 1, 2, 2]],
};

/** @returns {{mode, meter, root, bpm, bars, notes: {t, len, midi, vel, part}[]}} times in eighths */
export function compose(name) {
  const key = normalizeName(name) || 'hógömb', rng = makeRng(key + '/music');
  const mode = rng.weighted([['major', 46], ['minor', 24], ['dorian', 16], ['lydian', 14]]);
  const meter = rng.weighted([[6, 62], [8, 38]]), root = rng.int(60, 67), bpm = rng.int(84, 112);
  const scale = MODES[mode], letters = [...key.normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '')].map((c) => c.codePointAt(0));
  if (!letters.length) letters.push(1, 4, 2);
  const pitch = (deg, octave = 0) => root + 12 * (octave + Math.floor(deg / 7)) + scale[((deg % 7) + 7) % 7];

  // letters -> steps up and down
  const steps = letters.map((c) => [2, 1, -1, 2, -2, 1, 3, -1, -3][c % 9]);
  const chordA = rng.pick(PROGRESSIONS[mode]), chordB = rng.pick(PROGRESSIONS[mode]).map((d, i) => (i === 0 ? 3 : d));
  const rA = [rng.pick(RHYTHMS[meter]), rng.pick(RHYTHMS[meter])], rB = [rng.pick(RHYTHMS[meter]), rng.pick(RHYTHMS[meter])];
  const settle = (deg, chord) => { // nearest chord tone
    let best = deg, bd = 99;
    for (let d = deg - 3; d <= deg + 3; d++) if ([0, 2, 4].includes((((d - chord) % 7) + 7) % 7) && Math.abs(d - deg) < bd) { best = d; bd = Math.abs(d - deg); }
    return best;
  };
  const notes = [];
  let k = 0;
  const phrase = (bar0, chords, rhythms, flip, cadence) => {
    let deg = 7 + settle(flip ? 5 : 2, 0); k = 0;
    for (let b = 0; b < 4; b++) {
      const last = cadence && b === 3, chord = last ? 0 : chords[b], r = last ? [meter] : rhythms[b % 2];
      let t = 0;
      r.forEach((len, i) => {
        if (i || b) deg += steps[k++ % steps.length] * (flip ? -1 : 1);
        if (deg > 14) deg -= 5; if (deg < 5) deg += 5;
        const strong = t === 0 || t === meter / 2;
        if (strong) deg = settle(deg, chord);
        if (deg > 12) deg -= 7;
        const d = last ? 7 : deg;
        notes.push({ t: (bar0 + b) * meter + t, len, midi: pitch(d, 1), vel: strong ? 0.95 : 0.72, part: 'tune' });
        t += len;
      });
      // the comb's low teeth: bass and broken chord
      const arp = meter === 6 ? [0, 2, 4, 7, 4, 2] : [0, 4, 7, 4, 2, 4, 7, 4];
      arp.forEach((a, i) => { if (!(last && i > 3)) notes.push({ t: (bar0 + b) * meter + i, len: 1, midi: pitch(chord + a - (chord > 3 ? 7 : 0), 0), vel: i ? 0.26 : 0.5, part: 'comb' }); });
    }
  };
  phrase(0, chordA, rA, false, false);
  phrase(4, chordA, rA, false, true);
  phrase(8, chordB, rB, true, false);
  phrase(12, chordA, rA, false, true);
  notes.sort((a, b) => a.t - b.t);
  return { mode, meter, root, bpm, bars: 16, notes };
}

export class MusicBox {
  constructor() { this.spring = 0; this.on = false; this.pos = 0; this.i = 0; this.pins = new Map(); }

  /** Must be called from a click or key press the first time. */
  start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = (this.ctx = new AC());
      this.out = c.createGain(); this.out.gain.value = 1;
      const comp = c.createDynamicsCompressor(); this.out.connect(comp); comp.connect(c.destination);
      const wet = c.createGain(), rev = c.createConvolver(); wet.gain.value = 0.38; rev.buffer = this.hall(2.8);
      this.bus = c.createGain(); this.bus.connect(this.out); this.bus.connect(rev); rev.connect(wet); wet.connect(this.out);
      const n = c.createBufferSource(), nb = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = nb.getChannelData(0);
      let b = 0; for (let i = 0; i < d.length; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 5; }
      for (let i = 0; i < 4000; i++) { const t = i / 4000; d[i] = d[i] * t + d[d.length - 4000 + i] * (1 - t); }
      n.buffer = nb; n.loop = true; n.loopEnd = 3 - 4000 / c.sampleRate;
      this.swirlFilter = c.createBiquadFilter(); this.swirlFilter.type = 'bandpass'; this.swirlFilter.Q.value = 0.7;
      this.swirl = c.createGain(); this.swirl.gain.value = 0;
      n.connect(this.swirlFilter); this.swirlFilter.connect(this.swirl); this.swirl.connect(this.bus); n.start();
    }
    this.ctx.resume(); this.on = true; this.next = this.ctx.currentTime + 0.12;
  }
  stop() { this.on = false; if (this.ctx) this.ctx.suspend(); }
  load(tune) { this.tune = tune; this.pos = 0; this.i = 0; }
  wind(amount = 1) { this.spring = Math.min(1, this.spring + amount); if (this.ctx) this.next = Math.max(this.next || 0, this.ctx.currentTime + 0.1); }
  /** The spring drives it: steady at first, dragging at the end, then silence. */
  get tempo() { return this.spring <= 0.004 ? 0 : 0.28 + 0.72 * Math.min(1, this.spring / 0.2) ** 0.7; }

  hall(sec) {
    const c = this.ctx, b = c.createBuffer(2, c.sampleRate * sec, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / d.length; lp += (Math.random() * 2 - 1 - lp) * (0.65 - 0.5 * t); d[i] = lp * (1 - t) ** 3.2; } }
    return b;
  }
  /** One steel tooth: a clamped bar, so its overtones are not harmonic. */
  tooth(midi) {
    let b = this.pins.get(midi); if (b) return b;
    const c = this.ctx, sr = c.sampleRate, f = 440 * 2 ** ((midi - 69) / 12), len = Math.min(3.2, 900 / f + 0.9);
    b = c.createBuffer(1, sr * len, sr); const d = b.getChannelData(0), P = [[1, 0.7, 1], [2.001, 0.16, 1.7], [3.01, 0.05, 2.4], [6.267, 0.16, 7], [17.55, 0.035, 22]];
    for (const [m, a, dec] of P) { const w = 2 * Math.PI * f * m; if (f * m > sr * 0.45) continue; const g = (2.4 + f / 700) * dec; for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] += a * Math.sin(w * t) * Math.exp(-g * t); } }
    for (let i = 0; i < 260; i++) d[i] += (Math.random() * 2 - 1) * 0.09 * (1 - i / 260); // the pin letting go
    for (let i = 0; i < 40; i++) d[i] *= i / 40;
    for (let i = 0; i < 2000; i++) d[d.length - 1 - i] *= i / 2000;
    this.pins.set(midi, b); return b;
  }
  pluck(midi, when, vel, pan = 0) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.tooth(midi); g.gain.value = vel * 0.5;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; s.connect(g); g.connect(p); p.connect(this.bus); } else { s.connect(g); g.connect(this.bus); }
    s.start(when);
  }
  /** A run of small bells in the tune's own scale. */
  chime(notes, gap = 0.07, vel = 0.3) {
    if (!this.on || !this.tune) return; const s = MODES[this.tune.mode], t = this.ctx.currentTime + 0.02;
    notes.forEach((d, i) => this.pluck(this.tune.root + 24 + 12 * Math.floor(d / 7) + s[((d % 7) + 7) % 7], t + i * gap, vel * (1 - i * 0.05), (i / notes.length - 0.5) * 0.8));
  }
  /** Call every frame. */
  tick(dt, stir) {
    if (!this.on || !this.ctx || !this.tune) return;
    const now = this.ctx.currentTime, k = Math.min(1, stir * 1.6);
    this.swirl.gain.setTargetAtTime(0.32 * k * k, now, 0.12); this.swirlFilter.frequency.setTargetAtTime(380 + 1500 * k, now, 0.15);
    this.spring = Math.max(0, this.spring - dt / 95);
    if (this.next < now) this.next = now + 0.05;
    while (this.tempo > 0 && this.next < now + 0.16) {
      const { notes, meter, bars, bpm } = this.tune, end = meter * bars;
      while (this.i < notes.length && notes[this.i].t <= this.pos) {
        const n = notes[this.i++]; this.pluck(n.midi, this.next + Math.random() * 0.006, n.vel * (0.92 + 0.16 * Math.random()), (n.midi - 76) / 40);
      }
      this.next += 30 / bpm / this.tempo; this.pos++;
      if (this.pos >= end) { this.pos = 0; this.i = 0; }
    }
  }
}
