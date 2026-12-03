/* ===== Adaptive soundtrack (formerly music.js) ===== */
// =============================================================================
// Me Tanks - adaptive layered soundtrack ("the living orchestra")
//
// Architecture (each piece is independent and replaceable):
//   1. MUSIC config  - tempo, key, chord loop, and one entry per instrument layer.
//                      Each layer has a synth `play()` pattern and an optional
//                      `file` (an audio loop in ./audio/) that replaces the synth
//                      when present, so every instrument can be edited on its own.
//   2. ROLES         - which layers each enemy "colour role" contributes.
//   3. RULES         - special enemy-count conditions and their effect.
//   4. evaluate()    - rule evaluator: enemy counts -> desired layer set.
//   5. MusicEngine   - audio controller: one shared clock, beat-quantised fades.
//   6. MusicState /  - enemy tracker + music-state manager. The game only calls
//      Director        spawn(role) / destroy(role); nothing else knows about music.
//
// All music here is original, written for this game.
// =============================================================================
(function (global) {
'use strict';

// ---------------------------------------------------------------- 1. Config
const BPM = 112, STEPS_PER_BEAT = 4, BEATS_PER_BAR = 4, BARS = 4;
const STEP = 60 / BPM / STEPS_PER_BEAT;
const STEPS_PER_BAR = STEPS_PER_BEAT * BEATS_PER_BAR;          // 16
const LOOP_STEPS = STEPS_PER_BAR * BARS;                         // 64 (4 bars)
const FADE = 0.15;                                               // fade time-constant (s)

// D minor, 4-bar loop: Dm | Bb | C | A
const BASS_ROOTS = [38, 34, 36, 33];                             // D2 Bb1 C2 A1 (MIDI)
const CHORDS = [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 61, 64]];
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// [step, midi, lengthInSteps]
const FLUTE = [
  [0,74,2],[2,77,2],[4,81,4],[8,79,2],[10,77,2],[12,76,2],[14,77,2],
  [16,74,4],[20,70,2],[22,74,2],[24,77,6],[30,76,2],
  [32,76,2],[34,79,2],[36,84,4],[40,82,2],[42,81,2],[44,79,2],[46,76,2],
  [48,73,4],[52,76,2],[54,79,2],[56,81,4],[60,79,2],[62,76,2]];
const TRUMPET = [[16,70,3],[20,72,3],[24,74,7],[48,69,3],[52,73,3],[56,76,7]];
const SAX = [[6,62,2],[8,65,4],[12,64,3],[38,64,2],[40,67,4],[44,69,2],[46,67,2],[58,64,4]];
const byStep = list => { const m = new Map(); for (const n of list) m.set(n[0], n); return m; };
const FLUTE_AT = byStep(FLUTE), TRUMPET_AT = byStep(TRUMPET), SAX_AT = byStep(SAX);

// Each layer: label, group ('drums' layers are what the cymbal arrangement replaces),
// play(v, t, s) synth pattern, optional file + fileBars to use a recorded loop instead.
const LAYERS = {
  foundation:     { label: 'Foundation (pizzicato + pad)', file: null, fileBars: 4, play(v, t, s) {
    const bar = s >> 4, sb = s & 15, root = BASS_ROOTS[bar] + 12;
    if (sb === 0 || sb === 8) v.pluck(mtof(root), t, 0.35, 0.22);
    if (sb === 4 || sb === 12) v.pluck(mtof(root + 7), t, 0.3, 0.16);
    if (sb === 0) v.pad(CHORDS[bar].map(mtof), t, STEPS_PER_BAR * STEP, 0.025);
  } },
  snare:          { label: 'Snare drum', group: 'drums', file: null, fileBars: 4, play(v, t, s) {
    const sb = s & 15;
    if (sb === 4 || sb === 12) v.snare(t, 0.22);
    else if (sb === 14) v.snare(t, 0.07);
    else if (sb === 15) v.snare(t, 0.1);
    else if (sb === 13 && (s >> 4) === 3) v.snare(t, 0.12);
  } },
  flute:          { label: 'Flute', file: null, fileBars: 4, play(v, t, s) {
    const n = FLUTE_AT.get(s); if (n) v.flute(mtof(n[1]), t, n[2] * STEP * 0.95, 0.1);
  } },
  triangle:       { label: 'Triangle', file: null, fileBars: 4, play(v, t, s) {
    const sb = s & 15;
    if (sb === 0) v.triangle(t, 0.07); else if (sb % 4 === 2) v.triangle(t, 0.04);
  } },
  timpani:        { label: 'Timpani', group: 'drums', file: null, fileBars: 4, play(v, t, s) {
    const bar = s >> 4, sb = s & 15, root = BASS_ROOTS[bar] + 12;
    if (sb === 0) v.timpani(mtof(root), t, 0.35);
    if (sb === 8) v.timpani(mtof(root + 7), t, 0.25);
  } },
  complexTimpani: { label: 'Complex timpani', group: 'drums', file: null, fileBars: 4, play(v, t, s) {
    const bar = s >> 4, sb = s & 15, root = BASS_ROOTS[bar] + 12;
    if (sb === 0) v.timpani(mtof(root), t, 0.38);
    else if (sb === 8) v.timpani(mtof(root + 7), t, 0.3);
    else if (sb === 3 || sb === 6 || sb === 10) v.timpani(mtof(sb === 6 ? root + 7 : root), t, 0.16, 0.35);
    else if (sb >= 12) v.timpani(mtof(root + (sb & 1 ? 7 : 0)), t, 0.1 + (sb - 12) * 0.06, 0.25);
  } },
  bassDrum:       { label: 'Deep bass drum', group: 'drums', file: null, fileBars: 4, play(v, t, s) {
    const sb = s & 15;
    if (sb === 0 || sb === 8) v.kick(t, 0.6);
    else if (sb === 10 && (s >> 4) % 2 === 1) v.kick(t, 0.32);
  } },
  bells:          { label: 'Bells', file: null, fileBars: 4, play(v, t, s) {
    if (s % 2) return;
    const ch = CHORDS[s >> 4], order = [0, 1, 2, 1, 0, 2, 1, 2], i = (s >> 1) & 7;
    v.bell(mtof(ch[order[i]] + 12), t, i === 0 ? 0.07 : 0.045);
  } },
  gong:           { label: 'Gong', file: null, fileBars: 4, play(v, t, s) {
    if (s === 0) v.gong(t, 0.18); else if (s === 32) v.gong(t, 0.08);
  } },
  tuba:           { label: 'Tuba', file: null, fileBars: 4, play(v, t, s) {
    const bar = s >> 4, sb = s & 15, root = BASS_ROOTS[bar];
    if (sb === 0) v.tuba(mtof(root), t, STEP * 2.5, 0.2);
    if (sb === 8) v.tuba(mtof(root + 7), t, STEP * 2.5, 0.16);
    if (sb === 14) v.tuba(mtof(BASS_ROOTS[(bar + 1) % BARS] - 1), t, STEP * 1.6, 0.12);
  } },
  trumpet:        { label: 'Trumpet', file: null, fileBars: 4, play(v, t, s) {
    const n = TRUMPET_AT.get(s); if (n) v.brass(mtof(n[1]), t, n[2] * STEP * 0.95, 0.06);
  } },
  sax:            { label: 'Saxophone', file: null, fileBars: 4, play(v, t, s) {
    const n = SAX_AT.get(s); if (n) v.sax(mtof(n[1]), t, n[2] * STEP * 0.95, 0.05);
  } },
  cymbals:        { label: 'Cymbals', file: null, fileBars: 4, play(v, t, s) {
    const sb = s & 15;
    if (s % 32 === 0) v.crash(t, 0.13); else if (sb === 0) v.crash(t, 0.06);
    if (s % 2 === 0) v.ride(t, sb % 4 === 0 ? 0.06 : 0.035);
  } },
};

// ---------------------------------------------------------------- 2. Roles
// Colour role -> layers it contributes while at least one enemy of that role is alive.
const ROLES = {
  // keys are the original spec's slot names; labels describe the behaviour slot (tanks keep their own colours)
  brown:  { label: 'Basic turret',    layers: ['snare', 'flute'] },
  grey:   { label: 'Basic mobile',    layers: ['triangle'] },
  teal:   { label: 'Rocket tank',     layers: ['timpani'] },
  yellow: { label: 'Mine layer',      layers: ['bassDrum'] },
  red:    { label: 'Multi-shot',      layers: ['complexTimpani'] },
  green:  { label: 'Ricochet turret', layers: ['bells', 'gong'] },
  purple: { label: 'Assault tank',    layers: ['tuba'] },
  white:  { label: 'Invisible tank',  layers: ['trumpet', 'sax'] },
  black:  { label: 'Elite tank',      layers: ['cymbals'] },
};

// ---------------------------------------------------------------- 3. Rules
// effect: 'cymbal'  -> cymbal arrangement replaces every 'drums' layer (priority 1)
//         'complex' -> complex timpani replaces plain timpani           (priority 2)
//         'noBassDrum' -> bass drum removed (applies on top of any arrangement)
const RULES = [
  { id: 'one-teal',      label: 'Exactly 1 rocket tank → cymbals',          effect: 'cymbal',  when: (c) => c.teal === 1 },
  { id: 'one-yellow',    label: 'Exactly 1 mine layer → cymbals',           effect: 'cymbal',  when: (c) => c.yellow === 1 },
  { id: 'one-purple',    label: 'Exactly 1 assault tank → cymbals',         effect: 'cymbal',  when: (c) => c.purple === 1 },
  { id: 'green-endgame', label: 'Ricochet turret & ≤2 enemies → cymbals',   effect: 'cymbal',  when: (c, n) => c.green > 0 && n <= 2 },
  { id: 'black-present', label: 'Elite tank present → cymbals',             effect: 'cymbal',  when: (c) => c.black > 0 },
  { id: 'one-white',     label: 'Exactly 1 invisible tank → no bass drum',  effect: 'noBassDrum', when: (c) => c.white === 1 },
  { id: 'red-alive',     label: 'Multi-shot alive → complex timpani',       effect: 'complex', when: (c) => c.red > 0 },
  { id: 'yellow-3',      label: '3+ mine layers → complex timpani',         effect: 'complex', when: (c) => c.yellow >= 3 },
  { id: 'teal-3',        label: '3+ rocket tanks → complex timpani',        effect: 'complex', when: (c) => c.teal >= 3 },
];

// ---------------------------------------------------------------- 4. Rule evaluator
function evaluate(counts) {
  const c = {}; let total = 0;
  for (const r in ROLES) { c[r] = counts[r] || 0; total += c[r]; }
  const layers = new Set(['foundation']);
  for (const r in ROLES) if (c[r] > 0) ROLES[r].layers.forEach(l => layers.add(l));
  const active = RULES.filter(rule => rule.when(c, total));
  const has = e => active.some(r => r.effect === e);
  let arrangement;
  if (has('cymbal')) {
    for (const id in LAYERS) if (LAYERS[id].group === 'drums') layers.delete(id);
    layers.add('cymbals'); arrangement = 'Cymbal';
  } else if (has('complex')) {
    layers.delete('timpani'); layers.add('complexTimpani'); arrangement = 'Complex timpani';
  } else arrangement = 'Normal drums';
  if (has('noBassDrum')) layers.delete('bassDrum');
  return { counts: c, total, layers, arrangement, conditions: active.map(r => r.label) };
}

// ---------------------------------------------------------------- Synth voices
function makeVoices(ctx) {
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  let out = null;
  const osc = (type, f, t) => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); return o; };
  const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filt = (type, f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const noiseSrc = t => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.loopStart = Math.random(); return s; };
  // percussive envelope
  const perc = (g, t, vol, dec, att = 0.003) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec); };
  // sustained envelope (no clicks: ramps in and out)
  const sus = (g, t, vol, dur, att, rel) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.setValueAtTime(vol, t + Math.max(att, dur - rel)); g.gain.linearRampToValueAtTime(0, t + dur + rel); };
  const vibrato = (o, t, f, rate, depth) => { const l = osc('sine', rate, t), lg = gain(0); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * depth, t + 0.25); l.connect(lg).connect(o.frequency); l.start(t); return l; };

  return {
    setOut(node) { out = node; },
    pluck(f, t, dur, vol) {
      const o = osc('triangle', f, t), lp = filt('lowpass', f * 6), g = gain(0);
      lp.frequency.setValueAtTime(f * 8, t); lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + dur);
      perc(g, t, vol, dur); o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
    },
    pad(freqs, t, dur, vol) {
      const lp = filt('lowpass', 900, 0.4), g = gain(0); sus(g, t, vol, dur, 0.4, 0.5); lp.connect(g).connect(out);
      for (const f of freqs) for (const det of [-6, 6]) { const o = osc('sawtooth', f, t); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + 0.6); }
    },
    flute(f, t, dur, vol) {
      const o = osc('sine', f, t), o2 = osc('triangle', f * 2, t), g2 = gain(0.12), g = gain(0);
      sus(g, t, vol, dur, 0.05, 0.08); o.connect(g); o2.connect(g2).connect(g); g.connect(out);
      const l = vibrato(o, t + 0.1, f, 5.5, 0.006);
      const b = noiseSrc(t), bp = filt('bandpass', f * 2, 2), bg = gain(0); perc(bg, t, vol * 0.18, 0.09); b.connect(bp).connect(bg).connect(out);
      const end = t + dur + 0.15; o.start(t); o2.start(t); b.start(t); o.stop(end); o2.stop(end); b.stop(t + 0.15); l.stop(end);
    },
    brass(f, t, dur, vol) {
      const lp = filt('lowpass', f * 1.5, 1.2), g = gain(0);
      lp.frequency.setValueAtTime(f * 1.5, t); lp.frequency.linearRampToValueAtTime(f * 6, t + 0.06); lp.frequency.linearRampToValueAtTime(f * 4, t + 0.2);
      sus(g, t, vol, dur, 0.03, 0.07); lp.connect(g).connect(out);
      const end = t + dur + 0.12;
      for (const d of [0, 7]) { const o = osc('sawtooth', f, t); o.detune.value = d; o.connect(lp); o.start(t); o.stop(end); }
    },
    sax(f, t, dur, vol) {
      const o = osc('square', f, t), o2 = osc('sawtooth', f, t), lp = filt('lowpass', f * 5, 2.5), g = gain(0), g2 = gain(0.5);
      sus(g, t, vol, dur, 0.04, 0.08); o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(out);
      const l = vibrato(o, t + 0.12, f, 5, 0.008); const end = t + dur + 0.12;
      o.start(t); o2.start(t); o.stop(end); o2.stop(end); l.stop(end);
    },
    tuba(f, t, dur, vol) {
      const o = osc('sawtooth', f, t), lp = filt('lowpass', Math.min(500, f * 5), 0.9), g = gain(0);
      sus(g, t, vol, dur, 0.025, 0.06); o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + dur + 0.1);
    },
    bell(f, t, vol) {
      [[1, 1, 1.2], [2.76, 0.4, 0.5], [5.4, 0.2, 0.25]].forEach(([m, a, d]) => { const o = osc('sine', f * m, t), g = gain(0); perc(g, t, vol * a, d); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05); });
    },
    gong(t, vol) {
      const f = 92; [[1, 1, 3.5], [1.47, 0.6, 2.8], [2.09, 0.5, 2.2], [2.56, 0.35, 1.8], [3.14, 0.25, 1.5], [4.0, 0.15, 1.2]].forEach(([m, a, d]) => {
        const o = osc('sine', f * m, t), g = gain(0); perc(g, t, vol * a, d, 0.03); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.1); });
      const n = noiseSrc(t), lp = filt('lowpass', 900), g = gain(0); perc(g, t, vol * 0.3, 0.6, 0.01); n.connect(lp).connect(g).connect(out); n.start(t); n.stop(t + 0.7);
    },
    timpani(f, t, vol, dec = 0.8) {
      const o = osc('sine', f * 1.05, t), g = gain(0); o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
      perc(g, t, vol, dec); o.connect(g).connect(out); o.start(t); o.stop(t + dec + 0.05);
      const n = noiseSrc(t), lp = filt('lowpass', 350), ng = gain(0); perc(ng, t, vol * 0.5, 0.08); n.connect(lp).connect(ng).connect(out); n.start(t); n.stop(t + 0.12);
    },
    snare(t, vol) {
      const n = noiseSrc(t), bp = filt('bandpass', 2600, 0.6), g = gain(0); perc(g, t, vol, 0.14); n.connect(bp).connect(g).connect(out); n.start(t); n.stop(t + 0.18);
      const o = osc('triangle', 185, t), og = gain(0); perc(og, t, vol * 0.6, 0.07); o.connect(og).connect(out); o.start(t); o.stop(t + 0.1);
    },
    kick(t, vol) {
      const o = osc('sine', 120, t), g = gain(0); o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
      perc(g, t, vol, 0.5); o.connect(g).connect(out); o.start(t); o.stop(t + 0.55);
    },
    triangle(t, vol) {
      [[4186, 1, 0.9], [6280, 0.45, 0.6], [8400, 0.2, 0.4]].forEach(([f, a, d]) => { const o = osc('sine', f, t), g = gain(0); perc(g, t, vol * a, d); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05); });
    },
    crash(t, vol) {
      const n = noiseSrc(t), hp = filt('highpass', 4000), g = gain(0); perc(g, t, vol, 1.4, 0.005); n.connect(hp).connect(g).connect(out); n.start(t); n.stop(t + 1.5);
    },
    ride(t, vol) {
      const n = noiseSrc(t), hp = filt('highpass', 7000), g = gain(0); perc(g, t, vol, 0.09); n.connect(hp).connect(g).connect(out); n.start(t); n.stop(t + 0.12);
      const o = osc('square', 5300, t), bp = filt('bandpass', 5300, 8), og = gain(0); perc(og, t, vol * 0.25, 0.12); o.connect(bp).connect(og).connect(out); o.start(t); o.stop(t + 0.15);
    },
  };
}

// ---------------------------------------------------------------- 5. Audio controller
class MusicEngine {
  constructor() { this.ctx = null; this.layers = {}; this.running = false; this.muted = false; this.step = 0; this.nextTime = 0; this.timer = null; this.volume = 0.55; }
  ensure() {
    if (this.ctx) return true;
    try { this.ctx = new (global.AudioContext || global.webkitAudioContext)(); } catch (e) { return false; }
    const ctx = this.ctx;
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -16; this.comp.ratio.value = 4; this.comp.connect(ctx.destination);
    this.master = ctx.createGain(); this.master.gain.value = 0; this.master.connect(this.comp);
    this.voices = makeVoices(ctx);
    for (const id in LAYERS) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(this.master);
      this.layers[id] = { id, def: LAYERS[id], gain: g, on: false, audibleUntil: 0, buffer: null };
      if (LAYERS[id].file) this.loadFile(id, LAYERS[id].file);
    }
    return true;
  }
  loadFile(id, url) { // optional recorded loop for a layer (needs the page served over http)
    fetch(url).then(r => r.arrayBuffer()).then(b => this.ctx.decodeAudioData(b)).then(buf => { this.layers[id].buffer = buf; }).catch(() => {});
  }
  // time of the next beat boundary on the shared clock
  nextBeat() { const k = (STEPS_PER_BEAT - (this.step % STEPS_PER_BEAT)) % STEPS_PER_BEAT; return Math.max(this.nextTime + k * STEP, this.ctx.currentTime); }
  setActive(set) {
    if (!this.ensure()) return;
    const t = this.running ? this.nextBeat() : this.ctx.currentTime;
    for (const id in this.layers) {
      const L = this.layers[id], want = set.has(id);
      if (want === L.on) continue;
      L.on = want;
      const p = L.gain.gain;
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t);
      p.setTargetAtTime(want ? 1 : 0, t, FADE);
      if (!want) L.audibleUntil = t + FADE * 6;
    }
  }
  activeLayers() { return Object.values(this.layers).filter(L => L.on).map(L => L.id); }
  start() {
    if (!this.ensure()) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const now = this.ctx.currentTime, m = this.master.gain;
    m.cancelScheduledValues(now); m.setValueAtTime(m.value, now); m.setTargetAtTime(this.muted ? 0 : this.volume, now, 0.25);
    if (this.running) return;
    this.running = true; this.step = 0; this.nextTime = now + 0.08;
    clearTimeout(this.stopTimer);
    this.timer = setInterval(() => this.tick(), 25);
  }
  stop(fade = 0.6) {
    if (!this.ctx || !this.running) return;
    const now = this.ctx.currentTime, m = this.master.gain;
    m.cancelScheduledValues(now); m.setValueAtTime(m.value, now); m.setTargetAtTime(0, now, fade / 4);
    clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => { clearInterval(this.timer); this.running = false; }, fade * 1000 + 300);
  }
  pause() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  setVolume(v) {
    this.volume = v; if (!this.ctx || this.muted || !this.running) return;
    const now = this.ctx.currentTime; this.master.gain.cancelScheduledValues(now); this.master.gain.setTargetAtTime(v, now, 0.05);
  }
  setMuted(m) {
    this.muted = m; if (!this.ctx) return;
    const now = this.ctx.currentTime; this.master.gain.cancelScheduledValues(now); this.master.gain.setTargetAtTime(m || !this.running ? 0 : this.volume, now, 0.08);
  }
  tick() {
    const ctx = this.ctx;
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.02; // recovered from a stall: stay on grid going forward
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.scheduleStep(this.step, this.nextTime);
      this.nextTime += STEP; this.step = (this.step + 1) % LOOP_STEPS;
    }
  }
  scheduleStep(s, t) {
    for (const id in this.layers) {
      const L = this.layers[id];
      if (!L.on && t > L.audibleUntil) continue;  // silent and fully faded: skip
      this.voices.setOut(L.gain);
      if (L.buffer) { // recorded loop replaces the synth pattern
        const span = STEPS_PER_BAR * (L.def.fileBars || 4);
        if (s % span === 0) { const src = this.ctx.createBufferSource(); src.buffer = L.buffer; src.connect(L.gain); src.start(t); src.stop(t + span * STEP + 0.05); }
      } else L.def.play(this.voices, t, s);
    }
  }
}

// ---------------------------------------------------------------- 6. Enemy tracker + director
class MusicState {
  constructor(onChange) { this.counts = {}; this.onChange = onChange; this.batching = false; }
  reset() { this.counts = {}; this.changed(); }
  spawn(role) { if (!ROLES[role]) return; this.counts[role] = (this.counts[role] || 0) + 1; this.changed(); }
  destroy(role) { if (!this.counts[role]) return; if (--this.counts[role] === 0) delete this.counts[role]; this.changed(); }
  batch(fn) { this.batching = true; try { fn(); } finally { this.batching = false; this.changed(); } }
  changed() { if (!this.batching) this.onChange(); }
}

class Director {
  constructor() {
    this.engine = new MusicEngine();
    this.state = new MusicState(() => this.recalc());
    this.current = evaluate({}); this.key = ''; this.listeners = [];
  }
  recalc() {
    const r = evaluate(this.state.counts);
    this.current = r;
    const key = [...r.layers].sort().join(',');
    if (key !== this.key) { this.key = key; this.engine.setActive(r.layers); } // only touch audio when the arrangement changes
    this.listeners.forEach(fn => fn(r));
  }
  onChange(fn) { this.listeners.push(fn); }
}

const director = new Director();
global.TankMusic = {
  ROLES, LAYERS, RULES, BPM, evaluate, director,
  enemySpawned: role => director.state.spawn(role),
  enemyDestroyed: role => director.state.destroy(role),
  setEnemies: roles => director.state.batch(() => { director.state.counts = {}; roles.forEach(r => director.state.spawn(r)); }),
  start: () => director.engine.start(),
  stop: fade => director.engine.stop(fade),
  pause: () => director.engine.pause(),
  resume: () => director.engine.resume(),
  setMuted: m => director.engine.setMuted(m),
  setVolume: v => director.engine.setVolume(v),
  get current() { return director.current; },
  get playing() { return director.engine.running; },
  get audibleLayers() { return director.engine.activeLayers(); },
};
})(window);
