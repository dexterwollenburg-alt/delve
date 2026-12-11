'use strict';
// Tiny synthesized sound effects (no audio files).
const Sfx = (() => {
  let ac = null;
  function ctx() {
    if (Sfx.muted) return null;
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function noise(dur, freq, q, vol, sweepTo) {
    const a = ctx(); if (!a) return;
    const len = Math.floor(a.sampleRate * dur);
    const b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = a.createBufferSource(); src.buffer = b;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(freq, a.currentTime);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, a.currentTime + dur);
    const g = a.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(a.destination); src.start();
  }
  function tone(freq, dur, vol, type = 'square', slideTo) {
    const a = ctx(); if (!a) return;
    const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, a.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, a.currentTime + dur);
    const g = a.createGain(); g.gain.setValueAtTime(vol, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + dur);
    o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + dur);
  }
  return {
    unlock: ctx,
    swing: () => noise(0.18, 900, 1.2, 0.35, 2600),
    hit: () => { noise(0.12, 300, 0.8, 0.6); tone(120, 0.1, 0.15, 'square', 60); },
    hurt: () => { tone(180, 0.25, 0.2, 'sawtooth', 70); noise(0.15, 500, 1, 0.3); },
    die: () => tone(220, 0.5, 0.15, 'triangle', 55),
    coin: () => { tone(988, 0.08, 0.08); setTimeout(() => tone(1318, 0.12, 0.08), 70); },
    potion: () => tone(440, 0.3, 0.1, 'sine', 880),
    step: () => noise(0.05, 200, 1, 0.08),
    creak: () => { noise(0.3, 260, 3, 0.16, 120); tone(150, 0.28, 0.04, 'sawtooth', 95); },
  };
})();
Sfx.muted = localStorage.getItem('delve.muted') === '1';
