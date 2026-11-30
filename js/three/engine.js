// Shared WebGL engine: one renderer/canvas for Home (crossroad) and the Studios.
// Performance model:
//  • render on demand — a frame is drawn only while something moves (camera, tween, animation)
//  • no post-processing pass (direct render, ACES tone mapping in the material shaders)
//  • shadow maps are cached and refreshed only when the scene actually changes
//  • pixel ratio capped (Retina = 4× the pixels) and lowered automatically when frames get slow
//  • camera view offset keeps the vehicle centred in the area not covered by UI panels
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { ASSETS } from '../config/brand.js';
import { deviceTier } from '../core/util.js';
import { state } from '../core/store.js';

export const E = {
  THREE, renderer: null, scene: null, camera: null, controls: null,
  roomEnv: null, hdriEnv: null, clock: new THREE.Clock(), tier: 'mid',
  running: false, hooks: new Set(), overlayHooks: new Set(), dprCap: 1.5, dpr: 1, customRender: null, canvas: null,
  renderUntil: 0, continuous: false, frameRendered: false,
  view: { cx: 0.5, cy: 0.5 }, // desired screen-space centre of the 3D subject (fractions)
};

// Ask for frames for `ms` milliseconds (anything that animates calls this).
export function invalidate(ms = 120) { E.renderUntil = Math.max(E.renderUntil, performance.now() + ms); }
// Refresh cached shadow maps on the next frame.
export function refreshShadows() { if (E.renderer) E.renderer.shadowMap.needsUpdate = true; invalidate(60); }

export function initEngine(canvas) {
  E.canvas = canvas;
  E.tier = state.prefs.quality === 'auto' ? deviceTier() : (state.prefs.quality === 'low' ? 'low' : 'high');
  E.dprCap = E.tier === 'low' ? 1 : E.tier === 'mid' ? 1.25 : 1.5;
  E.dpr = Math.min(devicePixelRatio, E.dprCap);
  const r = new THREE.WebGLRenderer({ canvas, antialias: E.dpr < 1.4, powerPreference: 'high-performance', alpha: false, stencil: false });
  r.setPixelRatio(E.dpr);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.NeutralToneMapping; // product-style: keeps colours and blacks readable
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = E.tier !== 'low';
  r.shadowMap.type = THREE.PCFShadowMap;
  r.shadowMap.autoUpdate = false; // cached; see refreshShadows()
  E.renderer = r;

  E.scene = new THREE.Scene();
  E.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 400);
  E.camera.position.set(0, 1.6, 7);

  const pmrem = new THREE.PMREMGenerator(r);
  E.roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
  E.scene.environment = E.roomEnv;
  E.pmrem = pmrem;
  tryLoadHDRI();

  E.controls = new OrbitControls(E.camera, canvas);
  Object.assign(E.controls, { enableDamping: true, dampingFactor: 0.1, enablePan: true, panSpeed: 0.6, rotateSpeed: 0.7, zoomSpeed: 0.8, minDistance: 1.2, maxDistance: 10, maxPolarAngle: Math.PI / 2 - 0.04, minPolarAngle: 0.15, screenSpacePanning: true });
  E.controls.enabled = false;
  E.controls.addEventListener('change', () => {
    const t = E.controls.target; t.x = THREE.MathUtils.clamp(t.x, -1.4, 1.4); t.y = THREE.MathUtils.clamp(t.y, 0.15, 1.4); t.z = THREE.MathUtils.clamp(t.z, -1, 1);
    if (E.camera.position.y < 0.08) E.camera.position.y = 0.08;
    invalidate(150);
  });
  E.controls.addEventListener('start', () => invalidate(400));

  // any interaction on the page may change what the 3D shows → a short burst of frames
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'input', 'change']) addEventListener(ev, () => invalidate(ev === 'pointermove' ? 120 : 600), { passive: true, capture: true });

  addEventListener('resize', resize);
  resize();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { E.clock.getDelta(); invalidate(300); } });
  r.setAnimationLoop(frame);
  return E;
}

async function tryLoadHDRI() {
  if (!ASSETS.hdri) return;
  try {
    const tex = await new RGBELoader().loadAsync(ASSETS.hdri);
    E.hdriEnv = E.pmrem.fromEquirectangular(tex).texture; tex.dispose();
    if (E.scene.environment === E.roomEnv) E.scene.environment = E.hdriEnv;
    invalidate(100);
  } catch { /* optional asset */ }
}
export const studioEnv = () => E.hdriEnv || E.roomEnv;

// Centre of the 3D subject on screen (fractions of the canvas). Applied as a camera view offset,
// so projection maths (hotspots, picking) stays correct.
export function setViewCenter(cx = 0.5, cy = 0.5) { E.view.cx = cx; E.view.cy = cy; applyViewOffset(); invalidate(200); }
function applyViewOffset() {
  const w = E.canvas.clientWidth || innerWidth, h = E.canvas.clientHeight || innerHeight;
  const dx = (E.view.cx - 0.5) * w, dy = (E.view.cy - 0.5) * h;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) E.camera.clearViewOffset();
  else E.camera.setViewOffset(w, h, -dx, -dy, w, h);
  E.camera.updateProjectionMatrix();
}

export function resize() {
  const w = E.canvas.clientWidth || innerWidth, h = E.canvas.clientHeight || innerHeight;
  E.renderer.setSize(w, h, false);
  E.camera.aspect = w / h;
  applyViewOffset();
  E.hooks.forEach(hk => hk.resize?.(w, h));
  invalidate(300);
}

// Dynamic resolution: drop DPR when frames are slow, recover slowly when fast.
let acc = 0, frames = 0;
function adapt(dt) {
  acc += dt; frames++;
  if (acc < 1) return;
  const avg = acc / frames; acc = 0; frames = 0;
  const max = Math.min(devicePixelRatio, E.dprCap);
  let nd = E.dpr;
  if (avg > 1 / 45 && E.dpr > 0.6) nd = Math.max(0.6, E.dpr - 0.15);
  else if (avg < 1 / 58 && E.dpr < max) nd = Math.min(max, E.dpr + 0.05);
  if (Math.abs(nd - E.dpr) > 0.01) { E.dpr = nd; E.renderer.setPixelRatio(nd); resize(); }
}

function tweening() { const g = window.gsap; return !!g && g.globalTimeline.getChildren(true, true, false).some(t => t.isActive()); }

function frame() {
  if (!E.running) return;
  const dt = Math.min(E.clock.getDelta(), 0.05);
  const t = E.clock.elapsedTime;
  let busy = false;
  E.hooks.forEach(h => { if (h.update?.(dt, t)) busy = true; });
  if (E.controls.enabled && E.controls.update()) busy = true;
  if (E.controls.enabled && E.controls.autoRotate) busy = true;
  const need = busy || E.continuous || performance.now() < E.renderUntil || tweening();
  E.frameRendered = need;
  if (!need) return; // idle: nothing changed, keep the GPU asleep
  if (E.customRender) E.customRender(); else E.renderer.render(E.scene, E.camera);
  E.overlayHooks.forEach(h => h(dt, t));
  adapt(dt);
}

export function start() { if (!E.running) { E.running = true; E.clock.getDelta(); invalidate(500); } }
export function stop() { E.running = false; }

export function disposeObject(o) {
  o.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => { for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.userData.shared) v.dispose(); } m.dispose(); });
  });
}
