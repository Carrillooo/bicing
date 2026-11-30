// Procedural environments for the Studio / Ride Simulator / Night Lab.
// Each environment owns its lights, ground and backdrop; the vehicle + accessories are untouched
// when switching, so the configuration is always preserved.
import * as THREE from 'three';
import { asphaltTextures, concreteTextures, dirtTextures, dashTexture } from './materials.js';
import { E, studioEnv, refreshShadows } from './engine.js';

export const ENVIRONMENTS = [
  { id: 'studio', label: 'Estudio premium negro' },
  { id: 'garage', label: 'Garaje industrial' },
  { id: 'road', label: 'Carretera (día)' },
  { id: 'night', label: 'Carretera nocturna' },
  { id: 'city', label: 'Ciudad' },
  { id: 'mountain', label: 'Montaña' },
  { id: 'circuit', label: 'Circuito' },
  { id: 'adventure', label: 'Aventura' },
];

function sky(top, mid, bottom, { stars = 0, sun = null } = {}) {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(top) }, mid: { value: new THREE.Color(mid) }, bottom: { value: new THREE.Color(bottom) }, sunDir: { value: new THREE.Vector3(...(sun?.dir || [0, -1, 0])).normalize() }, sunCol: { value: new THREE.Color(sun?.color || '#000') } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, mid, bottom, sunDir, sunCol; varying vec3 vP;
      void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(mid, top, pow(clamp(h,0.,1.), 0.55)) : mix(mid, bottom, pow(clamp(-h,0.,1.), 0.35));
      float s = max(dot(vP, sunDir), 0.0); c += sunCol * (pow(s, 600.0) * 4.0 + pow(s, 12.0) * 0.35);
      gl_FragColor = vec4(c, 1.0); }`,
  });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(180, 48, 24), mat));
  if (stars) {
    const n = stars, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const th = Math.random() * Math.PI * 2, ph = Math.random() * 0.45 * Math.PI; pos.set([Math.cos(th) * Math.cos(ph) * 170, Math.sin(ph) * 170 + 4, Math.sin(th) * Math.cos(ph) * 170], i * 3); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: '#cfd8ff', size: 0.6, sizeAttenuation: true, fog: false, transparent: true, opacity: 0.8 })));
  }
  return g;
}

function keyLight(color, intensity, pos, shadow = true, size = 4) {
  const l = new THREE.DirectionalLight(color, intensity); l.position.set(...pos);
  if (shadow) {
    l.castShadow = true; l.shadow.mapSize.set(1024, 1024);
    Object.assign(l.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.5, far: 40 });
    l.shadow.bias = -0.0004; l.shadow.normalBias = 0.02; l.shadow.radius = 4;
  }
  l.target.position.set(0, 0.5, 0);
  return l;
}

function roadStrip(group, { night = false, width = 7, len = 260, lanes = true } = {}) {
  const { map, rough } = asphaltTextures(512);
  map.repeat.set(len / 4, width / 4); rough.repeat.copy(map.repeat);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(len, width), new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0.0, color: night ? '#8a8a8a' : '#a7a7a7' }));
  road.rotation.x = -Math.PI / 2; road.receiveShadow = true; group.add(road);
  if (lanes) {
    const dash = dashTexture(); dash.repeat.set(len / 6, 1);
    const lineMat = new THREE.MeshStandardMaterial({ color: '#d9d9d2', alphaMap: dash, transparent: true, roughness: 0.6, emissive: night ? '#2a2a26' : '#000' });
    const center = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.12), lineMat); center.rotation.x = -Math.PI / 2; center.position.set(0, 0.003, -1.6); group.add(center);
    const edgeMat = new THREE.MeshStandardMaterial({ color: '#d9d9d2', roughness: 0.6, emissive: night ? '#1a1a18' : '#000' });
    for (const z of [-width / 2 + 0.25, width / 2 - 0.25]) { const e = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.1), edgeMat); e.rotation.x = -Math.PI / 2; e.position.set(0, 0.003, z); group.add(e); }
  }
  return road;
}

function groundPlane(group, color, tex, repeat = 60, rough = 0.95) {
  if (tex) tex.repeat.set(repeat, repeat);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color, map: tex || null, roughness: rough }));
  m.rotation.x = -Math.PI / 2; m.position.y = -0.01; m.receiveShadow = true; group.add(m); return m;
}

function noiseHills(color, { radius = 120, height = 26, seed = 1, z = 0 } = {}) {
  const geo = new THREE.PlaneGeometry(400, 160, 160, 60); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position; let s = seed;
  const n = (x, z) => Math.sin(x * 0.05 + s) * Math.cos(z * 0.07 + s * 2) + 0.5 * Math.sin(x * 0.13 + z * 0.11 + s * 3) + 0.25 * Math.sin(x * 0.31 - z * 0.23);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), zz = p.getZ(i); const d = Math.max(0, (-zz - 30) / 50); p.setY(i, Math.max(0, n(x, zz) + 0.6) * height * Math.min(d, 1.6)); }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }));
  m.position.z = z - 60; return m;
}

const B = {};
B.studio = (g) => {
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 96), new THREE.MeshPhysicalMaterial({ color: '#08080a', roughness: 0.82, metalness: 0.0, clearcoat: 0.15, clearcoatRoughness: 0.5, envMap: studioEnv(), envMapIntensity: 0.1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; g.add(floor);
  // subtle light ring on the floor
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.35, 2.37, 128), new THREE.MeshBasicMaterial({ color: '#3a3d42', transparent: true, opacity: 0.6 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.002; g.add(ring);
  g.add(sky('#0c0d0f', '#2a2c31', '#17181b'));
  g.add(keyLight('#ffffff', 2.6, [3, 6, 4]));
  const rim = new THREE.SpotLight('#cfe0ff', 22, 20, 0.45, 0.8); rim.position.set(-4, 4, -3); rim.target.position.set(0, 0.6, 0); g.add(rim, rim.target);
  const rim2 = new THREE.SpotLight('#ffffff', 16, 20, 0.45, 0.9); rim2.position.set(4, 3, -4); rim2.target.position.set(0, 0.6, 0); g.add(rim2, rim2.target);
  return { background: '#17181b', fog: ['#17181b', 10, 32], exposure: 1.2, envIntensity: 1.25, rig: 1 };
};
B.garage = (g) => {
  const { map } = concreteTextures(); groundPlane(g, '#9a9a96', map, 18, 0.85);
  const wallMat = new THREE.MeshStandardMaterial({ color: '#1c1d1f', roughness: 0.7, metalness: 0.4 });
  const back = new THREE.Mesh(new THREE.BoxGeometry(24, 7, 0.3), wallMat); back.position.set(0, 3.5, -5); g.add(back);
  for (let i = -5; i <= 5; i++) { const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 7, 0.2), new THREE.MeshStandardMaterial({ color: '#2b2d30', roughness: 0.5, metalness: 0.8 })); rib.position.set(i * 2, 3.5, -4.8); g.add(rib); }
  const side = new THREE.Mesh(new THREE.BoxGeometry(0.3, 7, 14), wallMat); side.position.set(-8, 3.5, 2); g.add(side);
  for (let i = -2; i <= 2; i++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 0.12), new THREE.MeshBasicMaterial({ color: '#f4f2ea' })); strip.position.set(i * 2.6, 4.6, -1 + (i % 2) * 1.2); g.add(strip);
  }
  for (let s = 0; s < 3; s++) { const shelf = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.05, 0.5), new THREE.MeshStandardMaterial({ color: '#3a3c40', metalness: 0.8, roughness: 0.4 })); shelf.position.set(4.5, 0.9 + s * 0.9, -4.6); g.add(shelf); }
  const tb = new THREE.Mesh(new THREE.BoxGeometry(2, 0.9, 0.8), new THREE.MeshStandardMaterial({ color: '#7a1712', roughness: 0.5, metalness: 0.3 })); tb.position.set(-4.5, 0.45, -4.3); tb.castShadow = true; g.add(tb);
  g.add(sky('#0b0b0c', '#141416', '#111'));
  g.add(keyLight('#fff6e8', 1.8, [2, 6, 3]));
  const fill = new THREE.PointLight('#ffd8a8', 6, 12); fill.position.set(-3, 3, 2); g.add(fill);
  const cool = new THREE.SpotLight('#cfe0ff', 50, 18, 0.6, 0.8); cool.position.set(3, 5, -2); cool.target.position.set(0, 0.5, 0); g.add(cool, cool.target);
  return { background: '#141518', fog: ['#141518', 10, 30], exposure: 1.2, envIntensity: 1.0, rig: 0.9 };
};
function roadEnv(g, night) {
  roadStrip(g, { night });
  groundPlane(g, night ? '#07080a' : '#3b3f2f', null);
  // street lamps
  const lampMat = new THREE.MeshStandardMaterial({ color: '#2a2c30', metalness: 0.8, roughness: 0.4 });
  for (let i = -6; i <= 6; i++) {
    const x = i * 14, z = -4.4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6, 10), lampMat); pole.position.set(x, 3, z); g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.4), lampMat); arm.position.set(x, 6, z + 0.7); g.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.22), new THREE.MeshBasicMaterial({ color: night ? '#ffc27a' : '#9a9a96' })); head.position.set(x, 5.95, z + 1.35); g.add(head);
    if (night && Math.abs(i) <= 2) { const pl = new THREE.PointLight('#ffb35c', 14, 16, 1.6); pl.position.set(x, 5.6, z + 1.35); g.add(pl); }
  }
  if (night) {
    g.add(sky('#02030a', '#0b1022', '#020203', { stars: 900 }));
    const moon = new THREE.DirectionalLight('#a9bcff', 0.9); moon.position.set(-5, 8, 4); g.add(moon);
    g.add(new THREE.HemisphereLight('#3a4a7a', '#0c0c10', 0.7));
    return { background: '#05070f', fog: ['#070a14', 14, 75], exposure: 1.15, envIntensity: 0.35, night: true, rig: 0.45 };
  }
  g.add(sky('#3d6fb6', '#b9cde0', '#3b3f2f', { sun: { dir: [0.4, 0.5, 0.3], color: '#fff2d6' } }));
  g.add(keyLight('#fff3df', 2.6, [6, 9, 4], true, 6));
  g.add(new THREE.HemisphereLight('#bcd4ff', '#4a4a3a', 0.6));
  return { background: '#b9cde0', fog: ['#b9cde0', 30, 160], exposure: 1.05, envIntensity: 0.9, rig: 0.6 };
}
B.road = (g) => roadEnv(g, false);
B.night = (g) => roadEnv(g, true);
B.city = (g) => {
  roadStrip(g, {}); groundPlane(g, '#1a1b1e', null);
  const win = document.createElement('canvas'); win.width = 64; win.height = 128; const c = win.getContext('2d');
  c.fillStyle = '#16171a'; c.fillRect(0, 0, 64, 128);
  for (let y = 4; y < 128; y += 10) for (let x = 4; x < 64; x += 10) { c.fillStyle = Math.random() < 0.45 ? `rgba(255,${190 + Math.random() * 50 | 0},120,${0.5 + Math.random() * 0.5})` : '#0c0d10'; c.fillRect(x, y, 6, 6); }
  const wt = new THREE.CanvasTexture(win); wt.colorSpace = THREE.SRGBColorSpace; wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
  for (let i = 0; i < 26; i++) {
    const w = 4 + Math.random() * 6, h = 8 + Math.random() * 26, d = 4 + Math.random() * 5;
    const t = wt.clone(); t.needsUpdate = true; t.repeat.set(w / 4, h / 6);
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: '#2a2b2f', emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.8, map: t }));
    const side = i % 2 ? 1 : -1; b.position.set(-60 + (i >> 1) * 10 + Math.random() * 3, h / 2, side * (9 + d / 2 + Math.random() * 4)); g.add(b);
  }
  const walk = new THREE.Mesh(new THREE.BoxGeometry(260, 0.15, 2.4), new THREE.MeshStandardMaterial({ color: '#3a3b3e', roughness: 0.9 })); walk.position.set(0, 0.075, -4.7); walk.receiveShadow = true; g.add(walk);
  g.add(sky('#141a33', '#c0603a', '#16171a', { sun: { dir: [-0.6, 0.04, -0.8], color: '#ff8a4a' } }));
  g.add(keyLight('#ffb27a', 1.4, [-8, 4, -6], true, 6));
  g.add(new THREE.HemisphereLight('#6a7bb5', '#201a18', 0.6));
  return { background: '#3a2a3a', fog: ['#4a3040', 25, 120], exposure: 1.1, envIntensity: 0.8, rig: 0.7 };
};
B.mountain = (g) => {
  const { map } = dirtTextures(); groundPlane(g, '#7d8a5a', map, 40);
  const trail = new THREE.Mesh(new THREE.PlaneGeometry(260, 3.2), new THREE.MeshStandardMaterial({ map: dirtTextures().map, color: '#b49a78', roughness: 1 })); trail.material.map.repeat.set(60, 1); trail.rotation.x = -Math.PI / 2; trail.position.y = 0.002; trail.receiveShadow = true; g.add(trail);
  g.add(noiseHills('#56634a', { height: 22, seed: 2 }));
  g.add(noiseHills('#7d8aa0', { height: 48, seed: 5, z: -70 }));
  const tm = new THREE.MeshStandardMaterial({ color: '#2f3d26', roughness: 1, flatShading: true });
  for (let i = 0; i < 60; i++) { const s = 0.8 + Math.random() * 1.6; const tr = new THREE.Mesh(new THREE.ConeGeometry(0.9 * s, 3.2 * s, 7), tm); const side = Math.random() < 0.5 ? -1 : 1; tr.position.set(-50 + Math.random() * 100, 1.6 * s, side * (5 + Math.random() * 30)); tr.castShadow = true; g.add(tr); }
  g.add(sky('#4f86c6', '#cfe1ef', '#7d8a5a', { sun: { dir: [0.5, 0.6, 0.2], color: '#fff6e0' } }));
  g.add(keyLight('#fff6e6', 2.8, [6, 10, 5], true, 6));
  g.add(new THREE.HemisphereLight('#cfe1ff', '#5a6040', 0.7));
  return { background: '#cfe1ef', fog: ['#cfe1ef', 30, 150], exposure: 1.05, envIntensity: 0.9, rig: 0.5 };
};
B.circuit = (g) => {
  roadStrip(g, { width: 12, lanes: false }); groundPlane(g, '#3f6b33', null);
  const kc = document.createElement('canvas'); kc.width = 64; kc.height = 8; const k = kc.getContext('2d');
  k.fillStyle = '#d21b12'; k.fillRect(0, 0, 32, 8); k.fillStyle = '#f2f2f2'; k.fillRect(32, 0, 32, 8);
  const kt = new THREE.CanvasTexture(kc); kt.colorSpace = THREE.SRGBColorSpace; kt.wrapS = THREE.RepeatWrapping; kt.repeat.set(130, 1);
  for (const z of [-6.4, 6.4]) { const kb = new THREE.Mesh(new THREE.BoxGeometry(260, 0.06, 0.8), new THREE.MeshStandardMaterial({ map: kt, roughness: 0.6 })); kb.position.set(0, 0.03, z); kb.receiveShadow = true; g.add(kb); }
  const wall = new THREE.Mesh(new THREE.BoxGeometry(260, 1.1, 0.4), new THREE.MeshStandardMaterial({ color: '#d8d8d8', roughness: 0.7 })); wall.position.set(0, 0.55, -9); g.add(wall);
  const stand = new THREE.Mesh(new THREE.BoxGeometry(80, 8, 10), new THREE.MeshStandardMaterial({ color: '#2a2c30', roughness: 0.8 })); stand.position.set(0, 4, -18); stand.rotation.x = -0.25; g.add(stand);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(84, 0.4, 12), new THREE.MeshStandardMaterial({ color: '#111214', metalness: 0.6, roughness: 0.4 })); roof.position.set(0, 10, -18); g.add(roof);
  g.add(sky('#3f74c0', '#d4e2ee', '#3f6b33', { sun: { dir: [0.3, 0.7, 0.4], color: '#fff6e0' } }));
  g.add(keyLight('#fff6e6', 3, [5, 10, 6], true, 6));
  g.add(new THREE.HemisphereLight('#cfe1ff', '#4a5a3a', 0.6));
  return { background: '#d4e2ee', fog: ['#d4e2ee', 40, 170], exposure: 1.05, envIntensity: 0.9, rig: 0.5 };
};
B.adventure = (g) => {
  const { map } = dirtTextures(); groundPlane(g, '#c08a5a', map, 50);
  const rm = new THREE.MeshStandardMaterial({ color: '#7a5038', roughness: 1, flatShading: true });
  for (let i = 0; i < 70; i++) { const s = 0.2 + Math.random() * (i < 10 ? 3 : 0.8); const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rm); const side = Math.random() < 0.5 ? -1 : 1; r.position.set(-40 + Math.random() * 80, s * 0.3, side * (3 + Math.random() * 25)); r.rotation.set(Math.random(), Math.random(), Math.random()); r.scale.y = 0.6; r.castShadow = true; g.add(r); }
  g.add(noiseHills('#9a5d3a', { height: 30, seed: 9 }));
  g.add(sky('#2d3f6e', '#f08a4b', '#c08a5a', { sun: { dir: [-0.7, 0.08, -0.7], color: '#ffb066' } }));
  g.add(keyLight('#ffb27a', 2.6, [-8, 3.5, -5], true, 6));
  g.add(new THREE.HemisphereLight('#7a8ac0', '#6a4028', 0.7));
  return { background: '#f08a4b', fog: ['#e49a6a', 25, 130], exposure: 1.05, envIntensity: 0.8, rig: 0.6 };
};

// Photo-studio style lighting aimed at the vehicle, added to every environment (scaled per scene):
// soft front key, opposite fill, two rims for the silhouette and a top light for the bodywork.
function vehicleRig(g, k) {
  if (!k) return;
  const T = new THREE.Vector3(0, 0.6, 0);
  const add = (light, pos) => { light.position.set(...pos); if (light.target) { light.target.position.copy(T); g.add(light.target); } g.add(light); };
  add(new THREE.DirectionalLight('#ffffff', 1.6 * k), [3.5, 3.2, 3.8]);        // key, front-right
  add(new THREE.DirectionalLight('#eef3ff', 1.0 * k), [-3.8, 2.0, 3.2]);       // fill, front-left
  add(new THREE.DirectionalLight('#ffffff', 0.9 * k), [-3.5, 2.6, -3.8]);      // rim, back-left
  add(new THREE.DirectionalLight('#ffffff', 0.9 * k), [3.5, 2.6, -3.8]);       // rim, back-right
  add(new THREE.DirectionalLight('#ffffff', 0.8 * k), [0.3, 6, 0.2]);          // top
  g.add(new THREE.HemisphereLight('#ffffff', '#3a3a3e', 0.5 * k));
}

export class EnvManager {
  constructor(scene) { this.scene = scene; this.group = new THREE.Group(); this.group.name = 'environment'; scene.add(this.group); this.current = null; this.cfg = null; }
  set(id) {
    if (this.current === id) return this.cfg;
    this.clear();
    const fn = B[id] || B.studio;
    this.cfg = fn(this.group); this.current = id;
    vehicleRig(this.group, this.cfg.rig ?? 0.6);
    const s = this.scene;
    s.background = new THREE.Color(this.cfg.background);
    s.fog = this.cfg.fog ? new THREE.Fog(this.cfg.fog[0], this.cfg.fog[1], this.cfg.fog[2]) : null;
    s.environment = studioEnv();
    s.environmentIntensity = this.cfg.envIntensity ?? 1;
    E.renderer.toneMappingExposure = this.cfg.exposure ?? 1;
    refreshShadows();
    return this.cfg;
  }
  clear() {
    this.group.traverse(o => { o.geometry?.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); }); } });
    this.group.clear(); this.current = null;
  }
}
