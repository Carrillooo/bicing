// Product "photography": each 3D-capable product is rendered once in a small offscreen studio
// so cards, product pages and the cart share consistent imagery. Products without a 3D model
// get a clean line icon (ui/icons.js). Results are cached in memory for the session.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildAccessory } from './accessories.js';
import { DB, variantOf } from '../core/data.js';

let r = null, scene = null, cam = null;
const cache = new Map();
const waiters = new Map();

function init() {
  const c = document.createElement('canvas'); c.width = c.height = 360;
  r = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(360, 360, false);
  r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
  scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight('#fff', 1.6); key.position.set(2, 3, 2); scene.add(key);
  cam = new THREE.PerspectiveCamera(26, 1, 0.001, 50);
}

function fakeVehicle(world) {
  const rig = DB.rigs[world];
  return { rig, anchorPos: (id) => new THREE.Vector3(...(rig.anchors[id]?.pos || [0, 0, 0])), anchor: (id) => rig.anchors[id] };
}

export function thumb(p, variantId) {
  if (!p.proc) return null;
  const key = p.id + ':' + (variantId || p.variants[0].id);
  if (cache.has(key)) return cache.get(key);
  try {
    if (!r) init();
    const v = variantOf(p, variantId);
    const obj = buildAccessory(p.proc, { color: v.color, rig: p.world, vehicle: fakeVehicle(p.world), product: p });
    if (!obj) return null;
    obj.position.set(0, 0, 0);
    obj.traverse(o => { if (o.material?.emissive && o.material.emissiveIntensity === 0 && o.material.clearcoat === 1) o.material.emissiveIntensity = 0.6; });
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
    const dir = p.mount?.view ? new THREE.Vector3(...p.mount.view) : new THREE.Vector3(0.9, 0.55, 1.15);
    cam.position.copy(c).add(dir.normalize().multiplyScalar(s * 1.7));
    cam.lookAt(c); cam.near = s / 50; cam.far = s * 10; cam.updateProjectionMatrix();
    r.render(scene, cam);
    const url = r.domElement.toDataURL('image/png');
    scene.remove(obj);
    obj.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); });
    cache.set(key, url);
    waiters.get(key)?.forEach(fn => fn(url)); waiters.delete(key);
    return url;
  } catch (e) { console.warn('thumb', e); return null; }
}

// Lazy fill: elements with data-thumb="productId|variantId" get their image when idle.
const schedule = (fn) => window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 120 }) : setTimeout(fn, 16);
export function hydrateThumbs(root = document) {
  const els = [...root.querySelectorAll('[data-thumb]:not([data-done])')];
  if (!els.length) return;
  const run = () => {
    const t0 = performance.now();
    while (els.length && performance.now() - t0 < 24) {
      const el = els.shift(); const [pid, vid] = el.dataset.thumb.split('|');
      const p = DB.byId.get(pid); if (!p) continue;
      const url = thumb(p, vid);
      if (url) { el.style.backgroundImage = `url(${url})`; el.classList.add('has-img'); }
      el.dataset.done = '1';
    }
    if (els.length) schedule(run);
  };
  schedule(run);
}
