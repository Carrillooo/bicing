// STUDIO — 3D side of Bike Studio / Moto Studio / Night Lab.
import * as THREE from 'three';
import { E, refreshShadows, invalidate } from './engine.js';
import { EnvManager } from './environments.js';
import { contactShadowTexture } from './materials.js';
import { gsap } from '../core/gsap.js';
import { prefersReducedMotion } from '../core/store.js';

const V = (a) => new THREE.Vector3(...a);

export const VIEWS = {
  threeQuarter: { label: 'Tres cuartos', pos: [2.9, 1.35, 3.6], target: [0.05, 0.62, 0] },
  left: { label: 'Lateral izquierda', pos: [0.0, 0.85, -4.6], target: [0, 0.6, 0] },
  right: { label: 'Lateral derecha', pos: [0.0, 0.85, 4.6], target: [0, 0.6, 0] },
  front: { label: 'Frontal', pos: [4.4, 1.0, 0.0], target: [0, 0.62, 0] },
  rear: { label: 'Trasera', pos: [-4.4, 1.1, 0.0], target: [0, 0.62, 0] },
  top: { label: 'Superior', pos: [0.01, 5.2, 0.6], target: [0, 0.4, 0] },
  detail: { label: 'Detalle', pos: [1.25, 1.45, 1.1], target: [0.25, 1.0, 0] },
};

export class Studio {
  constructor() {
    this.root = new THREE.Group(); this.root.name = 'studio-stage';
    this.env = null; this.rig = null; this.active = false;
    this.lightGroup = new THREE.Group(); this.root.add(this.lightGroup);
    this.lightLevels = { front: 1, rear: 1, aux: 1 }; this.lightsOn = { front: true, rear: true, aux: true };
    this.split = null; this.xray = false; this.explode = 0;
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.9 }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.004; sh.renderOrder = 1; this.contact = sh; this.root.add(sh);
    this.markers = new THREE.Group(); this.markers.visible = false; this.root.add(this.markers);
    this.focusRing = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.062, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthTest: false, side: THREE.DoubleSide }));
    this.focusRing.renderOrder = 10; this.root.add(this.focusRing);
  }

  enter(scene) {
    if (!this.env) this.env = new EnvManager(scene);
    scene.add(this.root); this.active = true;
    E.controls.enabled = true; E.controls.autoRotate = false; E.controls.autoRotateSpeed = 0.6;
    E.camera.fov = innerWidth / innerHeight < 1 ? 38 : 30; E.camera.updateProjectionMatrix();
  }
  leave(scene) {
    scene.remove(this.root); this.active = false; E.controls.enabled = false;
    this.setSplit(null); this.setDriver(false);
    if (this.env) this.env.clear();
    if (this.rig) { this.root.remove(this.rig.root); this.rig = null; }
  }

  setVehicle(rig) {
    if (this.rig && this.rig !== rig) this.root.remove(this.rig.root);
    this.rig = rig; rig.root.position.set(0, 0, 0); rig.root.rotation.set(0, 0, 0);
    this.root.add(rig.root);
    const size = rig.bbox ? rig.bbox.getSize(new THREE.Vector3()) : new THREE.Vector3(2, 1, 0.6);
    this.contact.scale.set(size.x * 1.35, Math.max(size.z * 2.4, 0.9), 1);
    this.buildMarkers();
    this.rebuildLights();
    refreshShadows();
  }

  setEnv(id) { const cfg = this.env.set(id); this.night = !!cfg.night; this.contact.material.opacity = cfg.night ? 0.5 : 0.9; this.rebuildLights(); return cfg; }

  fly(view, { duration = 1.1 } = {}) {
    const v = typeof view === 'string' ? VIEWS[view] : view;
    const pos = V(v.pos), tgt = V(v.target);
    if (typeof view === 'string' && view !== 'detail') {
      // keep the whole vehicle inside the free (uncovered) part of the screen
      const W = E.canvas.clientWidth || innerWidth, H = E.canvas.clientHeight || innerHeight;
      const tanV = Math.tan(THREE.MathUtils.degToRad(E.camera.fov / 2));
      const fw = E.view.fw ?? 1, fh = E.view.fh ?? 1;
      const need = Math.max(1.3 / (tanV * fw * W / H), 0.8 / (tanV * fh));
      const off = pos.clone().sub(tgt), len = off.length();
      if (need > len) pos.copy(tgt).add(off.multiplyScalar(need / len));
    }
    if (prefersReducedMotion()) duration = 0.01;
    gsap.killTweensOf(E.camera.position); gsap.killTweensOf(E.controls.target);
    gsap.to(E.camera.position, { x: pos.x, y: pos.y, z: pos.z, duration, ease: 'power3.inOut' });
    gsap.to(E.controls.target, { x: tgt.x, y: tgt.y, z: tgt.z, duration, ease: 'power3.inOut' });
  }

  focusAnchor(anchorId, viewOverride) {
    const a = this.rig?.anchor(anchorId); if (!a) return;
    const p = V(a.pos); const dir = V(viewOverride || a.view || [1, 0.5, 1]);
    this.fly({ pos: p.clone().add(dir).toArray(), target: p.toArray() }, { duration: 0.9 });
    // focus ring pulse
    this.focusRing.position.copy(p);
    this.focusRing.lookAt(p.clone().add(dir));
    gsap.killTweensOf(this.focusRing.material); gsap.killTweensOf(this.focusRing.scale);
    this.focusRing.material.opacity = 0.9; this.focusRing.scale.setScalar(0.6);
    gsap.to(this.focusRing.scale, { x: 2.2, y: 2.2, z: 2.2, duration: 1.4, ease: 'expo.out' });
    gsap.to(this.focusRing.material, { opacity: 0, duration: 1.4, ease: 'power2.in' });
  }

  // anchors projected to screen for HTML hotspots
  projectAnchors() {
    if (!this.rig?.rig) return [];
    const out = []; const cam = E.camera; const camDir = new THREE.Vector3();
    const w = E.canvas.clientWidth, h = E.canvas.clientHeight;
    for (const [id, a] of Object.entries(this.rig.rig.anchors)) {
      if (!a.hotspot) continue;
      const wp = this.rig.root.localToWorld(V(a.pos));
      camDir.subVectors(cam.position, wp).normalize();
      const n = V(a.normal).normalize();
      const facing = n.dot(camDir);
      const p = wp.clone().project(cam);
      out.push({ id, label: a.label, x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, visible: p.z < 1 && facing > -0.35, facing, dist: wp.distanceTo(cam.position) });
    }
    return out;
  }

  // ── X-Ray: transparent body, highlighted accessories, anchor markers, exploded view
  buildMarkers() {
    this.markers.clear();
    if (!this.rig?.rig) return;
    const geo = new THREE.SphereGeometry(0.018, 16, 12);
    for (const [id, a] of Object.entries(this.rig.rig.anchors)) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: a.hotspot ? '#ffffff' : '#8a9099', depthTest: false, transparent: true, opacity: 0.9 }));
      m.position.set(...a.pos); m.renderOrder = 20; m.userData.anchor = id; this.markers.add(m);
    }
  }
  setXray(on, accent = '#C8FF2E') {
    this.xray = on; this.markers.visible = on;
    const rig = this.rig; if (!rig?.model) return;
    rig.model.traverse(o => {
      if (!o.isMesh) return;
      if (on) {
        if (!o.userData.xrMat) { o.userData.xrMat = o.material; o.material = new THREE.MeshBasicMaterial({ color: '#9fb3c8', transparent: true, opacity: 0.08, depthWrite: false, wireframe: false }); o.castShadow = false; }
      } else if (o.userData.xrMat) { o.material.dispose(); o.material = o.userData.xrMat; delete o.userData.xrMat; o.castShadow = true; }
    });
    rig.mounts.traverse(o => {
      if (!o.isMesh || !o.material.emissive) return;
      if (on) { o.userData.xrEm = o.userData.xrEm ?? o.material.emissive.getHex(); o.userData.xrEi = o.userData.xrEi ?? o.material.emissiveIntensity; o.material.emissive.set(accent); o.material.emissiveIntensity = 0.35; }
      else if (o.userData.xrEm != null) { o.material.emissive.setHex(o.userData.xrEm); o.material.emissiveIntensity = o.userData.xrEi; delete o.userData.xrEm; delete o.userData.xrEi; }
    });
    if (!on) this.setExplode(0);
  }
  setExplode(k) {
    refreshShadows();
    this.explode = k; const rig = this.rig; if (!rig) return;
    rig.installed.forEach(({ obj }, pid) => {
      const a = rig.anchor(obj.userData.mountAnchor || rig.rig && Object.keys(rig.rig.anchors)[0]);
      const rest = obj.userData.restPos; if (!rest) return;
      const n = V(obj.userData.normal || [0, 1, 0]).normalize();
      obj.position.copy(rest).addScaledVector(n, k * 0.45);
    });
    rig.wheels.forEach((w, i) => { w.pivot.position.copy(w.rest); });
    if (k > 0) rig.wheels.forEach((w, i) => {
      const p = w.pivot.parent; const off = new THREE.Vector3((i === 0 ? 1 : -1) * k * 0.35, 0, 0);
      const local = p.worldToLocal(rig.root.localToWorld(off.clone())).sub(p.worldToLocal(rig.root.localToWorld(new THREE.Vector3())));
      w.pivot.position.add(local);
    });
  }

  // ── Before / After split render
  setSplit(fr) {
    this.split = fr;
    if (fr == null) { E.customRender = null; E.renderer.setScissorTest(false); return; }
    E.customRender = () => {
      const r = E.renderer, w = E.canvas.clientWidth, h = E.canvas.clientHeight, cut = Math.round(w * this.split);
      const rig = this.rig;
      r.setScissorTest(true);
      // left: original (no paint, no accessories)
      r.setScissor(0, 0, cut, h); r.setViewport(0, 0, w, h);
      if (rig) { rig.setPaintEnabled(false); rig.mounts.visible = false; this.lightGroup.visible = false; }
      r.render(E.scene, E.camera);
      if (rig) { rig.setPaintEnabled(true); rig.mounts.visible = true; this.lightGroup.visible = true; }
      r.setScissor(cut, 0, w - cut, h);
      r.render(E.scene, E.camera);
      r.setScissorTest(false);
    };
  }

  // ── Night Lab lights generated from installed lighting accessories
  rebuildLights() {
    this.lightGroup.children.slice().forEach(c => { this.lightGroup.remove(c); c.geometry?.dispose(); c.material?.dispose?.(); if (c.dispose) c.dispose(); });
    this.beams = [];
    const rig = this.rig; if (!rig) return;
    rig.root.updateMatrixWorld(true);
    for (const { p, obj } of rig.lightEmitters()) {
      const type = p.light.type;
      for (const em of obj.userData.emitters || []) {
        const wp = obj.localToWorld(V(em.pos)), dir = V(em.dir).normalize();
        const worldDir = dir.clone().applyQuaternion(obj.getWorldQuaternion(new THREE.Quaternion()));
        const col = new THREE.Color(p.light.color);
        if (type === 'rear') {
          const pl = new THREE.PointLight(col, 0, 3.2, 2); pl.position.copy(wp).addScaledVector(worldDir, 0.05); pl.userData = { type, base: 2.2 * p.light.intensity }; this.lightGroup.add(pl);
        } else {
          const sl = new THREE.SpotLight(col, 0, 30, p.light.angle || 0.4, 0.55, 1.2);
          sl.position.copy(wp); sl.target.position.copy(wp.clone().addScaledVector(worldDir, 10)).setY(0);
          sl.castShadow = E.tier !== 'low' && type === 'front' && !!this.night; if (sl.castShadow) { sl.shadow.mapSize.set(1024, 1024); sl.shadow.bias = -0.0005; }
          sl.userData = { type, base: 90 * p.light.intensity }; this.lightGroup.add(sl, sl.target);
          // visible beam (fake volumetric cone)
          const len = 4.5, ang = (p.light.angle || 0.4) * 0.85;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(Math.tan(ang) * len, len, 40, 1, true), new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
            uniforms: { uCol: { value: col }, uI: { value: 0 } },
            vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = position.y; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
            fragmentShader: `uniform vec3 uCol; uniform float uI; varying float vY; varying vec3 vN; varying vec3 vV;
              void main(){ float along = clamp(( ${(len / 2).toFixed(2)} - vY) / ${len.toFixed(2)}, 0., 1.); float f = pow(abs(dot(vN, vV)), 1.6);
              float a = (1.0 - along) * (1.0 - along) * f * uI; gl_FragColor = vec4(uCol * a, a); }`,
          }));
          cone.position.copy(wp).addScaledVector(worldDir, len / 2);
          cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), worldDir);
          cone.userData = { type, beam: true }; this.lightGroup.add(cone); this.beams.push(cone);
        }
      }
      (obj.userData.lenses || []).forEach(m => { m.userData.lightType = type; });
    }
    this.applyLightLevels();
    refreshShadows();
  }
  applyLightLevels() {
    invalidate(200);
    const nightK = this.night ? 1 : 0.35;
    this.lightGroup.children.forEach(c => {
      const t = c.userData.type; if (!t) return;
      const on = this.lightsOn[t] ? this.lightLevels[t] : 0;
      if (c.userData.beam) c.material.uniforms.uI.value = on * (this.night ? 0.22 : 0.05);
      else if (c.isLight) c.intensity = c.userData.base * on * nightK;
    });
    this.rig?.installed.forEach(({ obj }) => (obj.userData.lenses || []).forEach(m => { const t = m.userData.lightType || 'front'; m.emissiveIntensity = (this.lightsOn[t] ? this.lightLevels[t] : 0) * (this.night ? 4 : 1.6); }));
  }
  setLight(type, { on, level } = {}) { if (on != null) this.lightsOn[type] = on; if (level != null) this.lightLevels[type] = level; this.applyLightLevels(); }

  // ── Driver POV (approximate rider eye height)
  setDriver(on) {
    this.driver = on; const r = this.rig?.rig?.rider;
    if (on && r) {
      E.controls.minDistance = 0.01; E.controls.maxDistance = 6; E.controls.enablePan = false;
      this.fly({ pos: r.eye, target: r.look }, { duration: 1.2 });
    } else {
      E.controls.minDistance = 1.2; E.controls.maxDistance = 9; E.controls.enablePan = true;
    }
  }

  update() {
    if (!this.active) return false;
    if (this.rig) this.contact.position.x = this.rig.root.position.x;
    if (this.xray && this.markers.visible) { const s = 1 + Math.sin(performance.now() / 300) * 0.15; this.markers.children.forEach(m => m.scale.setScalar(s)); return true; }
    return false;
  }
}
