// HOME — "The Crossroad": two lanes leave a single road and split into two worlds.
import * as THREE from 'three';
import { E } from './engine.js';
import { asphaltTextures, dashTexture, contactShadowTexture } from './materials.js';
import { PALETTE } from '../config/brand.js';
import { gsap } from '../core/gsap.js';

const CAM_BASE = new THREE.Vector3(0, 1.5, 7.6);
const LOOK_BASE = new THREE.Vector3(0, 0.95, 0);
// where each vehicle waits on its lane
const SLOT_TARGET = { bike: new THREE.Vector3(-1.95, 0, -0.1), moto: new THREE.Vector3(2.05, 0, -0.1) };
function nearestT(curve, target) { let best = 0, bd = Infinity; for (let i = 0; i <= 2000; i++) { const t = i / 2000, d = curve.getPointAt(t).distanceToSquared(target); if (d < bd) { bd = d; best = t; } } return best; }

function ribbon(curve, width, segs, mat, y = 0) {
  const pos = [], uv = [], idx = [];
  const len = curve.getLength();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = curve.getPointAt(t), tg = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tg.z, 0, tg.x).normalize().multiplyScalar(width / 2);
    pos.push(p.x - side.x, y, p.z - side.z, p.x + side.x, y, p.z + side.z);
    uv.push(0, t * len / 4, width / 4, t * len / 4);
    if (i < segs) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
}
function offsetCurve(curve, off, n = 200) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, p = curve.getPointAt(t), tg = curve.getTangentAt(t); pts.push(new THREE.Vector3(p.x - tg.z * off, 0, p.z + tg.x * off)); }
  return new THREE.CatmullRomCurve3(pts);
}

export class Crossroad {
  constructor() {
    this.group = new THREE.Group(); this.group.name = 'crossroad';
    this.focus = { bike: 0, moto: 0 }; this.target = { bike: 0, moto: 0 };
    this.lanes = {}; this.slots = {}; this.vehicles = {}; this.busy = false; this.pointer = new THREE.Vector2(); this.parallax = new THREE.Vector2();
    this.build();
  }

  build() {
    const g = this.group;
    const { map, rough } = asphaltTextures(512);
    const asphalt = new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, color: '#9a9a9a' });
    map.repeat.set(0.7, 1); rough.repeat.set(0.7, 1);

    const L = new THREE.CatmullRomCurve3([[-1.35, -90], [-1.35, -30], [-1.35, -6], [-1.5, -2.5], [-2.6, 0.4], [-5.6, 3.4], [-12, 6.6], [-26, 10.5], [-48, 15]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const R = new THREE.CatmullRomCurve3(L.points.map(p => new THREE.Vector3(-p.x, 0, p.z)), false, 'centripetal');
    const dash = dashTexture();
    for (const [key, curve] of [['bike', L], ['moto', R]]) {
      const road = ribbon(curve, 2.6, 400, asphalt);
      const accent = key === 'bike' ? PALETTE.accentBike : PALETTE.accentMoto;
      const lineMat = new THREE.MeshStandardMaterial({ color: '#cfd2d6', emissive: accent, emissiveIntensity: 0, roughness: 0.5 });
      const outer = ribbon(offsetCurve(curve, key === 'bike' ? -1.15 : 1.15), 0.09, 400, lineMat, 0.004);
      const glow = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const glowLine = ribbon(curve, 2.6, 400, glow, 0.006);
      g.add(road, outer, glowLine);
      this.lanes[key] = { curve, lineMat, glow, len: curve.getLength() };
    }
    // center dashed line only where the lanes run together
    const centerCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, -90), new THREE.Vector3(0, 0, -3)]);
    dash.repeat.set(1, 4 / 6);
    const center = ribbon(centerCurve, 0.12, 4, new THREE.MeshStandardMaterial({ color: '#d9d9d2', alphaMap: dash, transparent: true, roughness: 0.6 }), 0.004);
    g.add(center);

    // ground + horizon
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; g.add(ground);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP; uniform float uTime;
        void main(){ float h = vP.y; vec3 top = vec3(0.008,0.009,0.011); vec3 hor = vec3(0.075,0.08,0.09);
        vec3 c = mix(hor, top, pow(clamp(h*1.6,0.,1.), 0.6));
        float band = exp(-pow((h-0.02)*18.0, 2.0)); c += vec3(0.22,0.2,0.18) * band * 0.35;
        if (h < 0.0) c = vec3(0.03);
        gl_FragColor = vec4(c, 1.0); }`,
    });
    g.add(new THREE.Mesh(new THREE.SphereGeometry(190, 48, 24), skyMat));

    // lights
    const key = new THREE.DirectionalLight('#ffffff', 1.6); key.position.set(2, 8, 6); key.castShadow = true;
    const s = E.tier === 'low' ? 1024 : 2048; key.shadow.mapSize.set(s, s);
    Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    g.add(key);
    g.add(new THREE.HemisphereLight('#8da0c0', '#080808', 0.35));
    this.spots = {};
    for (const k of ['bike', 'moto']) {
      const sp = new THREE.SpotLight('#ffffff', 30, 14, 0.42, 0.7, 1.4); sp.castShadow = false;
      g.add(sp, sp.target); this.spots[k] = sp;
      const rim = new THREE.SpotLight(k === 'bike' ? '#e8ffd0' : '#ffd9cf', 18, 12, 0.5, 0.9, 1.5); g.add(rim, rim.target); this.spots[k + 'Rim'] = rim;
    }

    // dust particles
    const n = E.tier === 'low' ? 250 : 600, pos = new Float32Array(n * 3), spd = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos.set([(Math.random() - 0.5) * 18, Math.random() * 4, (Math.random() - 0.5) * 16 - 2], i * 3); spd[i] = 0.05 + Math.random() * 0.15; }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dust = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#c9ccd2', size: 0.018, transparent: true, opacity: 0.45, depthWrite: false }));
    this.dustSpeed = spd; g.add(this.dust);

    // vehicle slots on each lane
    const shadowTex = contactShadowTexture();
    for (const k of ['bike', 'moto']) {
      const lane = this.lanes[k];
      const t = nearestT(lane.curve, SLOT_TARGET[k]);
      const p = lane.curve.getPointAt(t), tg = lane.curve.getTangentAt(t);
      const yaw = Math.atan2(-tg.z, tg.x);
      const slot = new THREE.Group(); slot.position.copy(p); slot.rotation.y = yaw; g.add(slot);
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(k === 'bike' ? 2.3 : 2.7, 0.9), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.008; slot.add(sh);
      this.slots[k] = { group: slot, t, shadow: sh };
      const sp = this.spots[k]; sp.position.set(p.x * 0.4, 5.5, p.z + 3.5); sp.target.position.set(p.x, 0.6, p.z);
      const rim = this.spots[k + 'Rim']; rim.position.set(p.x * 1.8, 2.6, p.z - 4); rim.target.position.set(p.x, 0.7, p.z);
    }
    this.sky = skyMat;
  }

  // lane parameter of the slot for the vehicle
  attach(world, rig) {
    this.vehicles[world] = rig;
    const slot = this.slots[world].group;
    rig.root.position.set(0, 0, 0); rig.root.rotation.set(0, 0, 0);
    slot.add(rig.root);
  }

  enter(scene) {
    scene.add(this.group);
    scene.background = new THREE.Color('#050506');
    scene.fog = new THREE.Fog('#0b0c0e', 14, 70);
    scene.environmentIntensity = 0.55;
    E.renderer.toneMappingExposure = 1.0;
    E.bloom.strength = E.tier === 'low' ? 0 : 0.22;
    E.controls.enabled = false;
    E.camera.fov = innerWidth < 760 ? 46 : 32; E.camera.updateProjectionMatrix();
    E.camera.position.copy(this.camBase()); E.camera.lookAt(LOOK_BASE);
    this.active = true;
  }
  leave(scene) { scene.remove(this.group); this.active = false; }

  camBase() { const v = CAM_BASE.clone(); const a = innerWidth / innerHeight; if (a < 1) { v.set(0, 2.5, 7.6 / Math.max(a, 0.42) * 0.95); } else if (innerWidth < 760) { v.set(0, 2.0, 12); } return v; }

  setHover(world) { this.target.bike = world === 'bike' ? 1 : world ? -0.6 : 0; this.target.moto = world === 'moto' ? 1 : world ? -0.6 : 0; this.hover = world; }

  pick(ndc) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, E.camera);
    let best = null, bd = Infinity;
    for (const k of ['bike', 'moto']) {
      const rig = this.vehicles[k]; if (!rig) continue;
      const box = new THREE.Box3().setFromObject(rig.model || rig.root).expandByScalar(0.15);
      const hit = ray.ray.intersectBox(box, new THREE.Vector3());
      if (hit) { const d = hit.distanceTo(E.camera.position); if (d < bd) { bd = d; best = k; } }
    }
    return best;
  }

  screenPos(world, y = 0) {
    const rig = this.vehicles[world]; if (!rig) return null;
    const p = rig.root.localToWorld(new THREE.Vector3(0, y, 0)).project(E.camera);
    return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight };
  }

  update(dt, t) {
    if (!this.active) return;
    this.sky.uniforms.uTime.value = t;
    const k = 1 - Math.pow(0.0015, dt);
    for (const w of ['bike', 'moto']) {
      this.focus[w] += (this.target[w] - this.focus[w]) * k;
      const f = this.focus[w];
      this.spots[w].intensity = 30 + f * 34;
      this.spots[w + 'Rim'].intensity = 18 + f * 22;
      this.lanes[w].lineMat.emissiveIntensity = Math.max(0, f) * 1.6;
      this.lanes[w].glow.opacity = Math.max(0, f) * 0.06;
      this.slots[w].shadow.material.opacity = 0.85;
    }
    // dust drift
    const p = this.dust.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { let y = p.getY(i) + this.dustSpeed[i] * dt * 0.3; let x = p.getX(i) + Math.sin(t * 0.3 + i) * dt * 0.05; if (y > 4) y = 0; p.setXYZ(i, x, y, p.getZ(i)); }
    p.needsUpdate = true;
    if (this.busy) return;
    // camera: gentle breathing + hover bias + pointer parallax
    const base = this.camBase();
    const bias = (this.focus.moto - this.focus.bike) * 0.9;
    this.parallax.lerp(this.pointer, 1 - Math.pow(0.02, dt));
    const tx = base.x + bias + this.parallax.x * 0.35 + Math.sin(t * 0.25) * 0.08;
    const ty = base.y + this.parallax.y * 0.15 + Math.sin(t * 0.31) * 0.04;
    const tz = base.z - Math.max(this.focus.bike, this.focus.moto) * 0.9;
    E.camera.position.x += (tx - E.camera.position.x) * k;
    E.camera.position.y += (ty - E.camera.position.y) * k;
    E.camera.position.z += (tz - E.camera.position.z) * k;
    const look = LOOK_BASE.clone(); look.x += bias * 1.4;
    this._look = (this._look || look.clone()).lerp(look, k);
    E.camera.lookAt(this._look);
  }

  // Cinematic ride-out. Calls `onSwap` at the cut, returns a promise resolved when the vehicle has left.
  rideOut(world, { onSwap, duration = 1.6 } = {}) {
    this.busy = true;
    const rig = this.vehicles[world]; const lane = this.lanes[world]; const slot = this.slots[world];
    const other = world === 'bike' ? 'moto' : 'bike';
    this.setHover(world);
    const state = { t: slot.t };
    const startCam = E.camera.position.clone();
    const startLook = (this._look || LOOK_BASE).clone();
    const world0 = new THREE.Vector3();
    slot.group.getWorldPosition(world0);
    let lastT = slot.t;
    return new Promise(resolve => {
      const tl = gsap.timeline({ onComplete: () => { resolve(); } });
      tl.to(this.spots[other], { intensity: 4, duration: 0.6 }, 0);
      tl.to(state, {
        t: Math.min(1, slot.t + 0.2), duration, ease: 'power2.in',
        onUpdate: () => {
          const p = lane.curve.getPointAt(state.t), tg = lane.curve.getTangentAt(state.t);
          slot.group.position.copy(p); slot.group.rotation.y = Math.atan2(-tg.z, tg.x);
          rig.spin((state.t - lastT) * lane.len); lastT = state.t;
          const prog = (state.t - slot.t) / 0.2;
          const e = prog * prog * (3 - 2 * prog);
          const chase = p.clone().add(new THREE.Vector3(-tg.x * 3.8 + tg.z * 2.2 * (world === 'bike' ? 1 : -1), 1.4, -tg.z * 3.8 - tg.x * 2.2 * (world === 'bike' ? 1 : -1)));
          E.camera.position.lerpVectors(startCam, chase, Math.min(1, e * 1.25));
          const lk = startLook.clone().lerp(p.clone().setY(0.7), Math.min(1, e * 1.6));
          E.camera.lookAt(lk);
        },
      }, 0);
      tl.call(() => onSwap?.(), null, duration * 0.82);
    });
  }

  resetSlots() {
    for (const k of ['bike', 'moto']) {
      const s = this.slots[k], lane = this.lanes[k];
      const p = lane.curve.getPointAt(s.t), tg = lane.curve.getTangentAt(s.t);
      s.group.position.copy(p); s.group.rotation.y = Math.atan2(-tg.z, tg.x);
    }
    this.busy = false; this.setHover(null);
  }
}
