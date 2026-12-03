'use strict';   // part of the Me Tanks game script; see index.html for the load order
// ---------- Audio ----------
let AC = null, muted = false, sfxNode = null;
let sfxVol = clamp(+(store.get('mt_sfx') ?? 1) || 0, 0, 1);   // effects volume, 0..1 (title-screen slider)
// every sound effect goes through one gain node, so the Effects slider sets them all
function sfxOut(a) { if (!sfxNode) { sfxNode = a.createGain(); sfxNode.connect(a.destination); } sfxNode.gain.value = sfxVol; return sfxNode; }
function audio() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } } return AC; }
function beep(f, d, type = 'square', v = 0.04, f2) {
  const a = audio(); if (!a || muted) return;
  const t = a.currentTime, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(sfxOut(a)); o.start(t); o.stop(t + d + 0.02);
}
let noiseBuf = null;
function boom(v = 0.3, d = 0.6) {
  const a = audio(); if (!a || muted) return;
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate); const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = rand() * 2 - 1; }
  const t = a.currentTime, s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(1200, t); f.frequency.exponentialRampToValueAtTime(80, t + d);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(f).connect(g).connect(sfxOut(a)); s.start(t); s.stop(t + d);
}
