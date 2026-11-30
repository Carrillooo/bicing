// Optional ambient sound, synthesised with WebAudio (no audio files). OFF by default.
import { state, update } from '../core/store.js';

let ctx = null, ambient = null;
function ac() { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }
function noiseBuffer(c, sec = 2) { const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }

const voices = {
  whoosh(c) {
    const src = c.createBufferSource(); src.buffer = noiseBuffer(c, 1.6);
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(300, c.currentTime); f.frequency.exponentialRampToValueAtTime(2400, c.currentTime + 1.2);
    const g = c.createGain(); g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.22, c.currentTime + 0.5); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 1.5);
    src.connect(f).connect(g).connect(c.destination); src.start();
  },
  rev(c) {
    const o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(55, c.currentTime); o.frequency.exponentialRampToValueAtTime(190, c.currentTime + 1.0); o.frequency.exponentialRampToValueAtTime(120, c.currentTime + 1.6);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    const g = c.createGain(); g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(0.12, c.currentTime + 0.15); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 1.8);
    o.connect(f).connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 1.9);
    voices.whoosh(c);
  },
  click(c) {
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 1800;
    const g = c.createGain(); g.gain.setValueAtTime(0.06, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.06);
    o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + 0.07);
  },
  install(c) {
    [0, 0.07].forEach((t, i) => { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = i ? 2400 : 1600; const g = c.createGain(); g.gain.setValueAtTime(0.03, c.currentTime + t); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t + 0.05); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 900; o.connect(f).connect(g).connect(c.destination); o.start(c.currentTime + t); o.stop(c.currentTime + t + 0.06); });
  },
};

export const sfx = {
  play(name) { if (!state.prefs.sound) return; try { voices[name]?.(ac()); } catch { } },
  ambientOn() {
    if (!state.prefs.sound || ambient) return;
    try {
      const c = ac(); const src = c.createBufferSource(); src.buffer = noiseBuffer(c, 4); src.loop = true;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
      const g = c.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.05, c.currentTime + 1.5);
      src.connect(f).connect(g).connect(c.destination); src.start(); ambient = { src, g };
    } catch { }
  },
  ambientOff() { if (!ambient) return; try { ambient.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4); const a = ambient; setTimeout(() => a.src.stop(), 500); } catch { } ambient = null; },
  toggle() { update('prefs', s => { s.prefs.sound = !s.prefs.sound; }); if (state.prefs.sound) { this.play('click'); this.ambientOn(); } else this.ambientOff(); return state.prefs.sound; },
};
