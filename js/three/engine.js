// Shared WebGL engine: one renderer/canvas for Home (crossroad) and the Studios, so the
// transition between worlds never reloads anything.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ASSETS } from '../config/brand.js';
import { deviceTier } from '../core/util.js';
import { state } from '../core/store.js';

export const E = {
  THREE, renderer: null, scene: null, camera: null, controls: null, composer: null, bloom: null,
  envTex: null, roomEnv: null, hdriEnv: null, clock: new THREE.Clock(), tier: 'mid',
  running: false, hooks: new Set(), overlayHooks: new Set(), dprCap: 2, dpr: 1, customRender: null, canvas: null,
};

export function initEngine(canvas) {
  E.canvas = canvas;
  E.tier = state.prefs.quality === 'auto' ? deviceTier() : (state.prefs.quality === 'low' ? 'low' : 'high');
  const r = new THREE.WebGLRenderer({ canvas, antialias: E.tier !== 'low', powerPreference: 'high-performance', alpha: false });
  E.dprCap = E.tier === 'low' ? 1.25 : E.tier === 'mid' ? 1.6 : 2;
  E.dpr = Math.min(devicePixelRatio, E.dprCap);
  r.setPixelRatio(E.dpr);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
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
  Object.assign(E.controls, { enableDamping: true, dampingFactor: 0.08, enablePan: true, panSpeed: 0.6, rotateSpeed: 0.7, zoomSpeed: 0.8, minDistance: 1.2, maxDistance: 9, maxPolarAngle: Math.PI / 2 - 0.04, minPolarAngle: 0.15, screenSpacePanning: true });
  E.controls.enabled = false;
  // keep the orbit target inside a box around the vehicle so it never leaves the frame
  E.controls.addEventListener('change', () => {
    const t = E.controls.target; t.x = THREE.MathUtils.clamp(t.x, -1.4, 1.4); t.y = THREE.MathUtils.clamp(t.y, 0.15, 1.4); t.z = THREE.MathUtils.clamp(t.z, -1, 1);
    if (E.camera.position.y < 0.08) E.camera.position.y = 0.08;
  });

  E.composer = new EffectComposer(r);
  E.composer.addPass(new RenderPass(E.scene, E.camera));
  E.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.6, 0.85);
  E.bloom.enabled = E.tier !== 'low';
  E.composer.addPass(E.bloom);
  E.composer.addPass(new OutputPass());

  addEventListener('resize', resize);
  resize();
  document.addEventListener('visibilitychange', () => { if (document.hidden) E.clock.stop(); else E.clock.start(); });
  r.setAnimationLoop(frame);
  return E;
}

async function tryLoadHDRI() {
  if (!ASSETS.hdri) return;
  try {
    const head = await fetch(ASSETS.hdri, { method: 'HEAD' });
    if (!head.ok) return;
    const tex = await new RGBELoader().loadAsync(ASSETS.hdri);
    E.hdriEnv = E.pmrem.fromEquirectangular(tex).texture; tex.dispose();
    if (E.scene.environment === E.roomEnv) E.scene.environment = E.hdriEnv;
    console.info('[RIDE] HDRI cargado:', ASSETS.hdri);
  } catch { /* optional asset */ }
}
export const studioEnv = () => E.hdriEnv || E.roomEnv;

export function resize() {
  const w = E.canvas.clientWidth || innerWidth, h = E.canvas.clientHeight || innerHeight;
  E.renderer.setSize(w, h, false);
  E.composer.setSize(w, h);
  E.composer.setPixelRatio?.(E.dpr);
  E.camera.aspect = w / h; E.camera.updateProjectionMatrix();
  E.hooks.forEach(hk => hk.resize?.(w, h));
}

// Dynamic resolution: drop DPR when frames get slow, recover when fast.
let acc = 0, frames = 0;
function adapt(dt) {
  acc += dt; frames++;
  if (acc < 1.5) return;
  const avg = acc / frames; acc = 0; frames = 0;
  let nd = E.dpr;
  if (avg > 1 / 40 && E.dpr > 0.75) nd = Math.max(0.75, E.dpr - 0.2);
  else if (avg < 1 / 58 && E.dpr < Math.min(devicePixelRatio, E.dprCap)) nd = Math.min(Math.min(devicePixelRatio, E.dprCap), E.dpr + 0.1);
  if (Math.abs(nd - E.dpr) > 0.01) { E.dpr = nd; E.renderer.setPixelRatio(nd); E.composer.setPixelRatio?.(nd); resize(); }
}

function frame() {
  if (!E.running) return;
  const dt = Math.min(E.clock.getDelta(), 0.05);
  const t = E.clock.elapsedTime;
  E.hooks.forEach(h => h.update?.(dt, t));
  if (E.controls.enabled) E.controls.update();
  if (E.customRender) E.customRender();
  else if (E.bloom.enabled && E.bloom.strength > 0.01) E.composer.render(dt);
  else E.renderer.render(E.scene, E.camera);
  E.overlayHooks.forEach(h => h(dt, t));
  adapt(dt);
}

export function start() { if (!E.running) { E.running = true; E.clock.getDelta(); } }
export function stop() { E.running = false; }

export function disposeObject(o) {
  o.traverse(c => {
    if (c.geometry) c.geometry.dispose();
    if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => { for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.userData.shared) v.dispose(); } m.dispose(); });
  });
}
