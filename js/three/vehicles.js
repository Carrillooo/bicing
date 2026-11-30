// Vehicle loading, normalisation, wheels, paint zones, anchors and accessory mounting.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DB, vehicle as vehicleDef, product as productDef, variantOf } from '../core/data.js';
import { makePaintable, applyPaint, clearPaint } from './materials.js';
import { buildAccessory } from './accessories.js';
import { disposeObject, refreshShadows } from './engine.js';
import { gsap } from '../core/gsap.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const gltfCache = new Map();

// Hosts that can't serve .glb may set window.RIDE_MODEL_SUFFIX (e.g. '.wasm') and publish renamed copies.
const resolveUrl = (u) => u.startsWith('blob:') ? u : u + (window.RIDE_MODEL_SUFFIX || '');
async function loadGLTF(url) {
  url = resolveUrl(url);
  if (!gltfCache.has(url)) gltfCache.set(url, loader.loadAsync(url).catch(e => { gltfCache.delete(url); throw e; }));
  return gltfCache.get(url);
}
async function exists(url) {
  if (url.startsWith('blob:')) return true;
  url = resolveUrl(url);
  try { const r = await fetch(url, { method: 'HEAD' }); return r.ok; } catch { return false; }
}

const V3 = (a) => new THREE.Vector3(...a);

export class VehicleRig {
  constructor(def) {
    this.def = def; this.id = def.id; this.world = def.world;
    this.rig = DB.rigs[def.rig] || DB.rigs[def.world];
    this.root = new THREE.Group(); this.root.name = 'vehicle:' + def.id;
    this.mounts = new THREE.Group(); this.mounts.name = 'mounts'; this.root.add(this.mounts);
    this.installed = new Map(); // productId -> { obj, variantId }
    this.wheels = []; this.paintMats = {}; this.zoneOriginal = {};
    this.provisional = false; this.failed = false; this.usedDef = def;
  }

  async load() {
    let def = this.def;
    if (!(await exists(def.model)) && def.standIn) { this.provisional = true; def = vehicleDef(def.standIn); }
    this.usedDef = def;
    try {
      const gltf = await loadGLTF(def.model);
      this.setupModel(gltf.scene.clone(true), def);
    } catch (e) {
      console.warn('[RIDE] modelo no disponible', def.model, e);
      this.failed = true; this.buildGhost();
    }
    return this;
  }

  setupModel(scene, def) {
    const inner = scene; inner.rotation.y = def.yaw || 0;
    const wrap = new THREE.Group(); wrap.name = 'model'; wrap.add(inner);
    wrap.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(wrap);
    const size = box.getSize(new THREE.Vector3());
    const k = (def.length || 2) / Math.max(size.x, 1e-6);
    wrap.scale.setScalar(k); wrap.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(wrap);
    const c = box.getCenter(new THREE.Vector3());
    wrap.position.set(-c.x, -box.min.y, -c.z);
    this.root.add(wrap); this.model = wrap;
    this.root.updateMatrixWorld(true);
    this.bbox = new THREE.Box3().setFromObject(wrap);

    // materials: per-instance clones, fixes, paintable zones
    const fix = def.materialFix || {};
    const zones = def.paint?.zones || {};
    const meshes = []; wrap.traverse(o => { if (o.isMesh) meshes.push(o); });
    const matClone = new Map();
    const findZoneForMesh = (mesh) => {
      if (def.paint?.mode !== 'mask') return null;
      const names = []; let q = mesh; while (q && q !== wrap) { names.push(q.name || ''); q = q.parent; }
      for (const [zid, z] of Object.entries(zones)) if (z.meshes?.some(pref => names.some(n => n.startsWith(pref)))) return zid;
      return null;
    };
    for (const mesh of meshes) {
      mesh.castShadow = true; mesh.receiveShadow = true;
      const src = mesh.material;
      if (def.paint?.mode === 'mask') {
        const zid = findZoneForMesh(mesh);
        const key = src.uuid + ':' + (zid || 'none');
        if (!matClone.has(key)) {
          const m = zid ? makePaintable(src, zones[zid].mask) : src.clone();
          if (zid) { this.paintMats[zid] ||= []; this.paintMats[zid].push(m); }
          matClone.set(key, m);
        }
        mesh.material = matClone.get(key);
      } else {
        if (!matClone.has(src.uuid)) {
          let m = src.clone();
          const f = fix[src.name];
          if (f) { m.color?.set(f.color); m.metalness = f.metalness; m.roughness = f.roughness; }
          else if (m.metalness > 0.9 && m.roughness > 0.8) m.metalness = 0.5;
          const zid = Object.entries(zones).find(([, z]) => z.materials?.includes(src.name))?.[0];
          if (zid) { m = makePaintable(m, 'full'); this.paintMats[zid] ||= []; this.paintMats[zid].push(m); }
          matClone.set(src.uuid, m);
        }
        mesh.material = matClone.get(src.uuid);
      }
    }
    // imported models: every material is a candidate zone
    if (def.paint?.mode === 'pick') {
      const seen = new Map();
      meshes.forEach(mesh => {
        const src = mesh.material;
        if (!seen.has(src.uuid)) { const m = makePaintable(src, 'full'); seen.set(src.uuid, m); this.paintMats['mat:' + (src.name || src.uuid.slice(0, 6))] = [m]; }
        mesh.material = seen.get(src.uuid);
      });
    }

    // wheels → pivots so they can spin
    this.root.updateMatrixWorld(true);
    for (const prefix of def.wheels || []) {
      const parts = meshes.filter(m => { let q = m; while (q && q !== wrap) { if ((q.name || '').startsWith(prefix)) return true; q = q.parent; } return false; });
      if (!parts.length) continue;
      const wb = new THREE.Box3(); parts.forEach(p => wb.expandByObject(p));
      const centerW = wb.getCenter(new THREE.Vector3());
      const parent = parts[0].parent;
      const pivot = new THREE.Group(); pivot.name = prefix + ':pivot';
      parent.add(pivot);
      pivot.position.copy(parent.worldToLocal(centerW.clone()));
      pivot.updateMatrixWorld(true);
      parts.forEach(p => pivot.attach(p));
      const pq = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(pq).normalize();
      const radius = (wb.max.y - wb.min.y) / 2;
      this.wheels.push({ pivot, axis, radius, angle: 0, base: pivot.quaternion.clone(), center: centerW, rest: pivot.position.clone() });
    }
  }

  // Minimal outline placeholder shown ONLY if no model file could be loaded at all.
  buildGhost() {
    const g = new THREE.Group(); g.name = 'ghost';
    const mat = new THREE.LineBasicMaterial({ color: '#B8BEC5', transparent: true, opacity: 0.6 });
    const L = this.def.length || 2, r = this.world === 'moto' ? 0.33 : 0.36;
    const circle = (x) => { const pts = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; pts.push(new THREE.Vector3(x + Math.cos(a) * r, r + Math.sin(a) * r, 0)); } return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat); };
    g.add(circle(L / 2 - r - 0.03), circle(-L / 2 + r + 0.03));
    this.root.add(g); this.model = g; this.bbox = new THREE.Box3().setFromObject(g);
  }

  anchor(id) { return this.rig?.anchors?.[id]; }
  anchorPos(id) { const a = this.anchor(id); return a ? V3(a.pos) : new THREE.Vector3(0, 0.8, 0); }
  anchorWorld(id) { return this.root.localToWorld(this.anchorPos(id)); }

  spin(distance) { for (const w of this.wheels) { w.angle -= distance / Math.max(w.radius, 0.05); w.pivot.quaternion.copy(w.base).multiply(new THREE.Quaternion().setFromAxisAngle(w.axis, w.angle)); } }

  // ── paint
  zones() {
    const z = this.usedDef.paint?.zones || {};
    if (this.usedDef.paint?.mode === 'pick') return Object.keys(this.paintMats).map(k => ({ id: k, label: k.replace('mat:', 'Material ') }));
    return Object.entries(z).filter(([id]) => this.paintMats[id]).map(([id, v]) => ({ id, label: v.label }));
  }
  setPaint(zone, hex, finish) { (this.paintMats[zone] || []).forEach(m => applyPaint(m, hex, finish)); }
  resetPaint(zone) { (this.paintMats[zone] || []).forEach(m => clearPaint(m)); }
  applyPaintState(paint = {}) { Object.keys(this.paintMats).forEach(z => { const p = paint[z]; if (p) this.setPaint(z, p.color, p.finish); else this.resetPaint(z); }); }
  setPaintEnabled(on) { Object.values(this.paintMats).flat().forEach(m => { const u = m.userData.paint; if (!u) return; if (!on) { u._was = u.uPaintOn.value; u.uPaintOn.value = 0; } else if (u._was != null) { u.uPaintOn.value = u._was; u._was = null; } }); }

  // ── accessories
  async install(productId, variantId, { animate = true } = {}) {
    const p = productDef(productId); if (!p || !p.mount) return null;
    if (this.installed.has(productId)) this.uninstall(productId, { animate: false });
    const v = variantOf(p, variantId);
    let obj;
    if (p.model) {
      try { const g = await loadGLTF(p.model); obj = g.scene.clone(true); obj.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); }
      catch { obj = null; }
    }
    if (!obj) obj = buildAccessory(p.proc, { color: v.color, rig: this.def.rig || this.world, vehicle: this, product: p });
    if (!obj) return null;
    const base = this.anchorPos(p.mount.anchor).add(V3(p.mount.offset || [0, 0, 0]));
    obj.position.add(base);
    obj.userData.productId = productId; obj.userData.restPos = obj.position.clone();
    obj.userData.mountAnchor = p.mount.anchor; obj.userData.normal = this.anchor(p.mount.anchor)?.normal || [0, 1, 0];
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.mounts.add(obj);
    this.installed.set(productId, { obj, variantId: v.id });
    if (animate) {
      const n = V3(this.anchor(p.mount.anchor)?.normal || [0, 1, 0]).normalize().multiplyScalar(0.28);
      const to = obj.position.clone();
      obj.position.add(n); obj.scale.setScalar(0.001);
      gsap.to(obj.position, { x: to.x, y: to.y, z: to.z, duration: 0.7, ease: 'expo.out' });
      gsap.to(obj.scale, { x: 1, y: 1, z: 1, duration: 0.55, ease: 'back.out(1.6)', onComplete: refreshShadows });
    }
    refreshShadows();
    return obj;
  }

  uninstall(productId, { animate = true } = {}) {
    const it = this.installed.get(productId); if (!it) return;
    this.installed.delete(productId);
    const done = () => { this.mounts.remove(it.obj); disposeObject(it.obj); refreshShadows(); };
    if (animate) gsap.to(it.obj.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.3, ease: 'power2.in', onComplete: done }); else done();
  }

  clearAccessories() { [...this.installed.keys()].forEach(id => this.uninstall(id, { animate: false })); }

  async syncAccessories(list = []) {
    const want = new Map(list.map(a => [a.productId, a.variantId]));
    for (const id of [...this.installed.keys()]) if (!want.has(id)) this.uninstall(id, { animate: false });
    for (const [id, vid] of want) { const cur = this.installed.get(id); if (!cur || cur.variantId !== vid) await this.install(id, vid, { animate: false }); }
  }

  lightEmitters(type) {
    const out = [];
    this.installed.forEach(({ obj }, pid) => { const p = productDef(pid); if (p?.light && (!type || p.light.type === type)) out.push({ p, obj }); });
    return out;
  }

  dispose() { this.clearAccessories(); disposeObject(this.root); }
}

const rigCache = new Map();
export async function getVehicle(id, defOverride) {
  if (rigCache.has(id)) return rigCache.get(id);
  const def = defOverride || vehicleDef(id);
  const p = new VehicleRig(def).load();
  rigCache.set(id, p);
  return p;
}
export function dropVehicle(id) { rigCache.get(id)?.then(v => v.dispose()); rigCache.delete(id); }
