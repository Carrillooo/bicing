// GSAP is loaded as a classic script (vendor/gsap/gsap.min.js). Fallback shim keeps the app
// working (without animation) if the file fails to load.
const shim = {
  to(target, vars) { const { duration, ease, delay, onUpdate, onComplete, ...rest } = vars || {}; Object.assign(target, rest); onUpdate?.(); onComplete?.(); return { kill() { } }; },
  fromTo(t, from, to) { return shim.to(t, to); },
  set(t, v) { Object.assign(t, v); },
  timeline(o = {}) { const tl = { to(t, v) { shim.to(t, v); return tl; }, fromTo(t, f, v) { shim.to(t, v); return tl; }, add(fn) { if (typeof fn === 'function') fn(); return tl; }, call(fn) { fn(); return tl; }, set(t, v) { Object.assign(t, v); return tl; }, kill() { }, progress() { return tl; }, play() { return tl; } }; setTimeout(() => o.onComplete?.(), 0); return tl; },
  killTweensOf() { },
  delayedCall(d, fn) { setTimeout(fn, d * 1000); return { kill() { } }; },
};
export const gsap = window.gsap || shim;
// Keep animations on real time even when a frame is slow (low-end GPUs), instead of stretching them.
window.gsap?.ticker?.lagSmoothing(0);
