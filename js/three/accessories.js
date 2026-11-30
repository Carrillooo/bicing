// PROVISIONAL procedural accessory models.
// Every accessory is an independent Object3D mounted on a rig anchor. They are built in code so the
// prototype works without external files; when a real GLB exists, set `model` on the product in
// data/catalog.json and it replaces the procedural one automatically.
// Space: vehicle space (metres), forward +X, up +Y, right +Z, origin = mount base.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT } from './materials.js';

const D = THREE.MathUtils.degToRad;
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

function mesh(geo, mat, pos, rot) { const m = new THREE.Mesh(geo, mat); if (pos) m.position.set(...pos); if (rot) m.rotation.set(...rot); return m; }
const rbox = (w, h, d, r, mat, pos, rot) => mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2) * 0.999), mat, pos, rot);
const cylX = (r, len, mat, pos, seg = 32) => mesh(new THREE.CylinderGeometry(r, r, len, seg), mat, pos, [0, 0, Math.PI / 2]);
const cylY = (r, len, mat, pos, seg = 32) => mesh(new THREE.CylinderGeometry(r, r, len, seg), mat, pos);
const cylZ = (r, len, mat, pos, seg = 32) => mesh(new THREE.CylinderGeometry(r, r, len, seg), mat, pos, [Math.PI / 2, 0, 0]);
const tube = (pts, r, mat, seg = 48) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => v3(...p))), seg, r, 10, false), mat);
const ring = (R, r, mat, pos, rot) => mesh(new THREE.TorusGeometry(R, r, 10, 32), mat, pos, rot);
const disc = (r, mat, pos, rot, seg = 40) => mesh(new THREE.CircleGeometry(r, seg), mat, pos, rot);
const lathe = (pts, mat, pos, rot, seg = 40) => mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat, pos, rot);

// relative position of another rig anchor from the mount base (vehicle space)
function rel(ctx, anchorId, extra = [0, 0, 0]) {
  const a = ctx.vehicle.anchorPos(anchorId); return [a.x - ctx.base.x + extra[0], a.y - ctx.base.y + extra[1], a.z - ctx.base.z + extra[2]];
}
function lightable(g, lenses, emitters) { g.userData.lenses = lenses; g.userData.emitters = emitters; return g; }

const B = {};

// ── BIKE ────────────────────────────────────────────────────────
B.frontLight = ({ color }) => {
  const g = new THREE.Group(), body = MAT.anodized(color), lens = MAT.lens('#fff4e0');
  g.add(ring(0.0135, 0.004, MAT.rubber(), [0, 0, 0]));
  g.add(rbox(0.016, 0.022, 0.02, 0.005, MAT.plastic('#111'), [0, 0.02, 0]));
  g.add(cylX(0.016, 0.085, body, [0.012, 0.038, 0]));
  g.add(cylX(0.0165, 0.006, MAT.alu('#9aa0a6', 0.25), [0.056, 0.038, 0]));
  const l = disc(0.0135, lens, [0.0595, 0.038, 0], [0, Math.PI / 2, 0]); g.add(l);
  g.add(cylX(0.0105, 0.004, MAT.rubber('#202020'), [-0.032, 0.038, 0]));
  return lightable(g, [lens], [{ pos: [0.06, 0.038, 0], dir: [1, -0.09, 0] }]);
};
B.frontLightPro = ({ color }) => {
  const g = new THREE.Group(), body = MAT.anodized(color), lens = MAT.lens('#ffffff');
  g.add(ring(0.0135, 0.0045, MAT.alu('#2a2a2a', 0.4), [0, 0, 0]));
  g.add(rbox(0.02, 0.024, 0.024, 0.004, MAT.alu('#2a2a2a', 0.4), [0, 0.022, 0]));
  g.add(cylX(0.019, 0.115, body, [0.012, 0.044, 0]));
  for (let i = 0; i < 6; i++) g.add(ring(0.019, 0.0022, body, [-0.03 + i * 0.011, 0.044, 0], [0, Math.PI / 2, 0]));
  g.add(cylX(0.0205, 0.012, MAT.alu('#c9cdd2', 0.18), [0.07, 0.044, 0]));
  const l = disc(0.0165, lens, [0.0765, 0.044, 0], [0, Math.PI / 2, 0]); g.add(l);
  g.add(ring(0.0172, 0.0015, MAT.chrome(), [0.0768, 0.044, 0], [0, Math.PI / 2, 0]));
  return lightable(g, [lens], [{ pos: [0.078, 0.044, 0], dir: [1, -0.08, 0] }]);
};
B.rearLight = ({ color }) => {
  const g = new THREE.Group(), lens = MAT.lens('#ff2a1a');
  const post = new THREE.Group(); post.rotation.z = D(17); g.add(post);
  post.add(ring(0.0155, 0.004, MAT.rubber(), [0, 0, 0], [Math.PI / 2, 0, 0]));
  post.add(rbox(0.022, 0.058, 0.03, 0.008, MAT.plastic(color), [-0.026, 0, 0]));
  const l = rbox(0.004, 0.046, 0.022, 0.0019, lens, [-0.038, 0, 0]); post.add(l);
  return lightable(g, [lens], [{ pos: [-0.045, 0, 0], dir: [-1, 0, 0] }]);
};
B.rearLightMax = ({ color }) => {
  const g = new THREE.Group(), lens = MAT.lens('#ff1a10');
  const post = new THREE.Group(); post.rotation.z = D(17); g.add(post);
  post.add(ring(0.0155, 0.0045, MAT.rubber(), [0, 0, 0], [Math.PI / 2, 0, 0]));
  post.add(rbox(0.026, 0.084, 0.036, 0.01, MAT.plastic(color), [-0.03, 0, 0]));
  const l = rbox(0.004, 0.07, 0.028, 0.0019, lens, [-0.044, 0, 0]); post.add(l);
  for (let i = -2; i <= 2; i++) post.add(rbox(0.002, 0.004, 0.024, 0.001, MAT.plastic('#2a0505', 0.3), [-0.0465, i * 0.014, 0]));
  return lightable(g, [lens], [{ pos: [-0.05, 0, 0], dir: [-1, 0, 0] }]);
};
function phone(scale = 1) {
  const g = new THREE.Group();
  g.add(rbox(0.152 * scale, 0.008, 0.074 * scale, 0.004, MAT.plastic('#0d0d0f', 0.3)));
  g.add(rbox(0.146 * scale, 0.0015, 0.068 * scale, 0.0007, MAT.screen(), [0, 0.0042, 0]));
  return g;
}
B.phoneMount = ({ color }) => {
  const g = new THREE.Group(), acc = MAT.plastic(color, 0.4), blk = MAT.plastic('#121212');
  g.add(ring(0.0135, 0.005, blk, [0.02, -0.055, 0]));
  g.add(cylY(0.007, 0.04, blk, [0.02, -0.03, 0]));
  g.add(mesh(new THREE.SphereGeometry(0.011, 20, 16), MAT.alu('#3a3a3a'), [0.02, -0.008, 0]));
  const cradle = new THREE.Group(); cradle.position.set(0.02, 0.004, 0); cradle.rotation.z = D(28); g.add(cradle);
  cradle.add(rbox(0.1, 0.008, 0.06, 0.004, blk, [0, -0.004, 0]));
  cradle.add(phone().translateY(0.006));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cradle.add(rbox(0.016, 0.016, 0.012, 0.004, acc, [sx * 0.07, 0.006, sz * 0.04]));
  return g;
};
B.computer = ({ color }) => {
  const g = new THREE.Group(), blk = MAT.plastic('#111');
  g.add(ring(0.0135, 0.005, MAT.alu('#1a1a1a'), [0, -0.03, 0]));
  g.add(rbox(0.07, 0.01, 0.02, 0.004, MAT.alu('#1a1a1a'), [0.04, -0.022, 0]));
  const u = new THREE.Group(); u.position.set(0.085, -0.008, 0); u.rotation.z = D(12); g.add(u);
  u.add(rbox(0.074, 0.02, 0.05, 0.008, MAT.plastic(color, 0.35)));
  u.add(rbox(0.056, 0.002, 0.038, 0.001, MAT.screen(), [0.002, 0.0105, 0]));
  u.add(rbox(0.008, 0.006, 0.012, 0.002, blk, [0.04, 0, 0.018]));
  return g;
};
B.topTubeBag = ({ color }) => {
  const g = new THREE.Group(), f = MAT.fabric(color), dark = MAT.fabric('#0b0b0b');
  g.add(rbox(0.2, 0.1, 0.058, 0.02, f));
  g.add(rbox(0.185, 0.006, 0.012, 0.003, dark, [0, 0.05, 0]));
  g.add(rbox(0.012, 0.004, 0.014, 0.002, MAT.alu('#888'), [0.06, 0.054, 0]));
  for (const x of [-0.06, 0.06]) g.add(rbox(0.022, 0.03, 0.062, 0.004, dark, [x, -0.046, 0]));
  g.add(rbox(0.05, 0.004, 0.06, 0.002, MAT.plastic('#c8c8c8', 0.4), [-0.02, -0.01, 0.0292]).rotateX(Math.PI / 2).translateY(0));
  return g;
};
B.saddleBag = ({ color }) => {
  const g = new THREE.Group(), f = MAT.fabric(color);
  const b = rbox(0.13, 0.07, 0.085, 0.025, f); b.scale.set(1, 1, 1); b.rotation.z = D(-8); g.add(b);
  g.add(rbox(0.004, 0.012, 0.06, 0.002, MAT.plastic('#e6e6e6', 0.3), [-0.066, 0.0, 0]));
  g.add(rbox(0.02, 0.075, 0.09, 0.004, MAT.fabric('#0a0a0a'), [0.05, 0.005, 0]));
  return g;
};
function downtubeFrame(g) { const f = new THREE.Group(); f.rotation.z = D(36); f.position.y = 0; g.add(f); return f; }
B.cage = () => {
  const g = new THREE.Group(), f = downtubeFrame(g), c = MAT.carbon();
  for (const z of [-0.022, 0.022]) f.add(tube([[-0.08, 0.022, z * 0.6], [-0.06, 0.05, z * 1.4], [0.02, 0.06, z * 1.55], [0.075, 0.045, z * 1.2], [0.08, 0.025, z * 0.4]], 0.0038, c));
  f.add(rbox(0.14, 0.006, 0.018, 0.003, c, [0, 0.024, 0]));
  f.add(tube([[-0.082, 0.024, -0.016], [-0.09, 0.07, 0], [-0.082, 0.024, 0.016]], 0.0035, c, 16));
  return g;
};
B.bottle = ({ color }) => {
  const g = new THREE.Group(), f = downtubeFrame(g), m = MAT.plastic(color, 0.3);
  const b = lathe([[0, -0.1], [0.033, -0.1], [0.036, -0.09], [0.036, 0.05], [0.032, 0.07], [0.022, 0.085], [0.022, 0.095], [0, 0.095]], m);
  b.rotation.z = -Math.PI / 2; b.position.set(0.0, 0.066, 0); f.add(b);
  const cap = cylY(0.014, 0.022, MAT.plastic('#141414'), [0.106, 0.066, 0]); cap.rotation.z = -Math.PI / 2; f.add(cap);
  f.add(cylX(0.0365, 0.02, MAT.rubber('#2a2a2a'), [-0.02, 0.066, 0]));
  return g;
};
function seatTubeFrame(g, side = 0) { const f = new THREE.Group(); f.rotation.z = D(17); f.position.z = side; g.add(f); return f; }
B.uLock = ({ color }) => {
  const g = new THREE.Group(), f = seatTubeFrame(g, 0.038), m = MAT.rubber(color), steel = MAT.alu('#8c9096', 0.3);
  const pts = []; for (let i = 0; i <= 24; i++) { const a = Math.PI * i / 24; pts.push([0.04 + Math.cos(a) * 0.055, 0.03 + Math.sin(a) * 0.055, 0]); }
  pts.unshift([0.095, -0.16, 0]); pts.push([-0.015, -0.16, 0]);
  f.add(tube(pts, 0.009, m, 80));
  f.add(cylY(0.016, 0.04, MAT.plastic('#111'), [0.04, -0.13, 0]).rotateZ(Math.PI / 2));
  f.add(cylX(0.016, 0.13, m, [0.04, -0.13, 0]));
  f.add(disc(0.006, steel, [0.106, -0.13, 0], [0, Math.PI / 2, 0]));
  f.add(rbox(0.03, 0.045, 0.03, 0.006, MAT.plastic('#111'), [-0.03, -0.02, -0.022]));
  return g;
};
B.pump = ({ color }) => {
  const g = new THREE.Group(), f = seatTubeFrame(g, 0.03), m = MAT.alu(color, 0.3);
  f.add(cylY(0.011, 0.16, m, [0, 0, 0]));
  f.add(cylY(0.012, 0.02, MAT.rubber('#111'), [0, 0.085, 0]));
  f.add(cylY(0.0125, 0.024, MAT.rubber('#111'), [0, -0.085, 0]));
  f.add(rbox(0.012, 0.02, 0.016, 0.003, MAT.plastic('#111'), [-0.006, 0.04, -0.012]));
  return g;
};
B.grips = (ctx) => {
  const g = new THREE.Group(), m = MAT.rubber(ctx.color), alu = MAT.anodized('#1a1a1a');
  for (const side of ['bar-left', 'bar-right']) {
    const p = rel(ctx, side); const s = Math.sign(p[2]);
    const gr = new THREE.Group(); gr.position.set(p[0], p[1], p[2] - s * 0.06); g.add(gr);
    gr.add(cylZ(0.0185, 0.11, m, [0, 0, 0]));
    const wing = mesh(new THREE.SphereGeometry(1, 24, 16), m, [-0.012, 0.004, s * 0.01]); wing.scale.set(0.03, 0.017, 0.05); gr.add(wing);
    gr.add(cylZ(0.02, 0.012, alu, [0, 0, -s * 0.06]));
    gr.add(cylZ(0.019, 0.006, alu, [0, 0, s * 0.057]));
  }
  return g;
};
B.pedals = ({ color }) => {
  const g = new THREE.Group(), m = MAT.anodized(color), pin = MAT.alu('#9aa0a6', 0.3);
  for (const [x, y, z] of [[0.134, -0.1, 0.125], [-0.134, 0.1, -0.142]]) {
    const p = new THREE.Group(); p.position.set(x, y, z); g.add(p);
    p.add(rbox(0.1, 0.018, 0.098, 0.006, m));
    p.add(cylZ(0.008, 0.11, MAT.alu('#2a2a2a'), [0, 0, 0]));
    for (const sx of [-1, 1]) for (const sz of [-1, 0, 1]) for (const sy of [-1, 1]) p.add(cylY(0.0018, 0.008, pin, [sx * 0.04, sy * 0.012, sz * 0.035], 6));
  }
  return g;
};
B.barMirror = ({ color }) => {
  const g = new THREE.Group(), m = MAT.plastic(color);
  g.add(cylZ(0.012, 0.03, m, [0, 0, -0.015]));
  g.add(tube([[0, 0, -0.03], [-0.01, 0.02, -0.07], [-0.03, 0.08, -0.09]], 0.005, m, 24));
  const head = new THREE.Group(); head.position.set(-0.035, 0.09, -0.095); head.rotation.y = D(-12); g.add(head);
  head.add(cylX(0.034, 0.016, m, [0, 0, 0]));
  head.add(disc(0.03, MAT.chrome(), [-0.0085, 0, 0], [0, -Math.PI / 2, 0]));
  return g;
};
B.bell = ({ color }) => {
  const g = new THREE.Group(), m = MAT.alu(color, 0.18);
  g.add(ring(0.0135, 0.004, MAT.plastic('#111'), [0, 0, 0]));
  g.add(lathe([[0, 0.022], [0.012, 0.021], [0.022, 0.014], [0.027, 0.0], [0.028, -0.003], [0, -0.003]], m, [0, 0.026, 0]));
  g.add(rbox(0.03, 0.004, 0.008, 0.002, MAT.plastic('#111'), [-0.02, 0.022, 0.01]));
  return g;
};
B.helmet = ({ color }) => {
  const g = new THREE.Group(), shell = MAT.plastic(color, 0.35), dark = MAT.plastic('#0e0e0e', 0.6);
  const s = mesh(new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), shell); s.scale.set(0.135, 0.12, 0.105); g.add(s);
  const liner = mesh(new THREE.SphereGeometry(1, 40, 24, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.06), dark); liner.scale.set(0.13, 0.12, 0.1); g.add(liner);
  for (let i = -2; i <= 2; i++) { const v = rbox(0.06, 0.008, 0.012, 0.004, dark, [0.02, 0.112, i * 0.03]); v.rotation.z = D(-10); g.add(v); }
  g.add(rbox(0.012, 0.012, 0.06, 0.004, MAT.lens('#ff2a1a'), [-0.13, 0.03, 0]));
  g.add(tube([[0.04, -0.01, -0.06], [0.02, 0.06, -0.03], [0.0, 0.14, 0], [0.04, -0.01, 0.06]], 0.003, MAT.fabric('#111'), 30));
  g.rotation.set(D(8), D(-15), D(-12));
  return g;
};
B.rearRack = (ctx) => {
  const g = new THREE.Group(), m = MAT.alu(ctx.color, 0.35);
  const axle = rel(ctx, 'rearwheel');
  for (const z of [-0.065, 0.065]) {
    g.add(tube([[0.2, 0, z * 0.5], [0.16, 0, z], [-0.2, 0, z], [-0.22, -0.01, z]], 0.005, m, 20));
    g.add(tube([[-0.18, 0, z], [-0.1, -0.15, z * 1.15], [axle[0], axle[1] + 0.02, z * 1.2]], 0.005, m, 20));
    g.add(tube([[0.0, 0, z], [axle[0] + 0.02, axle[1] + 0.02, z * 1.2]], 0.0045, m, 12));
  }
  for (const x of [-0.15, -0.05, 0.05, 0.14]) g.add(cylZ(0.0042, 0.13, m, [x, 0, 0], 12));
  g.add(tube([[0.2, 0, -0.035], [0.25, 0.0, 0], [0.2, 0, 0.035]], 0.004, m, 12));
  return g;
};
B.pannier = ({ color }) => {
  const g = new THREE.Group(), f = MAT.fabric(color), dark = MAT.fabric('#0b0b0b');
  g.add(rbox(0.3, 0.3, 0.13, 0.03, f));
  const roll = cylX(0.03, 0.3, dark, [0, 0.16, 0]); g.add(roll);
  g.add(rbox(0.3, 0.012, 0.004, 0.002, MAT.plastic('#d0d0d0', 0.3), [0, -0.08, 0.066]));
  for (const x of [-0.08, 0.08]) g.add(rbox(0.024, 0.04, 0.03, 0.006, MAT.plastic('#111'), [x, 0.17, -0.05]));
  return g;
};

// ── MOTO ────────────────────────────────────────────────────────
B.phoneMountMoto = ({ color }) => {
  const g = new THREE.Group(), alu = MAT.anodized(color), blk = MAT.plastic('#111');
  g.add(ring(0.016, 0.006, alu, [0.03, -0.07, 0]));
  g.add(cylY(0.008, 0.05, alu, [0.03, -0.04, 0]));
  g.add(mesh(new THREE.SphereGeometry(0.014, 20, 16), MAT.alu('#3a3a3a'), [0.03, -0.012, 0]));
  const cradle = new THREE.Group(); cradle.position.set(0.03, 0.004, 0); cradle.rotation.z = D(30); g.add(cradle);
  cradle.add(rbox(0.12, 0.012, 0.07, 0.006, blk, [0, -0.006, 0]));
  cradle.add(phone(1.08).translateY(0.006));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cradle.add(rbox(0.02, 0.02, 0.014, 0.005, alu, [sx * 0.078, 0.006, sz * 0.044]));
  return g;
};
B.motoMirrors = (ctx) => {
  const g = new THREE.Group(), m = MAT.anodized(ctx.color);
  for (const s of [-1, 1]) {
    const base = rel(ctx, 'handlebar', [0, 0, s * 0.27]);
    const st = new THREE.Group(); st.position.set(...base); g.add(st);
    st.add(cylZ(0.02, 0.03, m, [0, 0, 0]));
    st.add(tube([[0, 0.01, 0], [-0.01, 0.08, s * 0.03], [-0.03, 0.17, s * 0.07]], 0.007, m, 20));
    const head = new THREE.Group(); head.position.set(-0.04, 0.19, s * 0.09); head.rotation.y = s * D(-10); st.add(head);
    const hb = rbox(0.022, 0.07, 0.13, 0.02, m); head.add(hb);
    head.add(rbox(0.002, 0.058, 0.115, 0.012, MAT.chrome(), [-0.0115, 0, 0]));
  }
  return g;
};
B.auxLights = (ctx) => {
  const g = new THREE.Group(), body = MAT.anodized(ctx.color), lenses = [], emitters = [];
  for (const s of [-1, 1]) {
    const lens = MAT.lens('#fff1d6'); lenses.push(lens);
    const pod = new THREE.Group(); pod.position.set(0.05, 0.02, s * 0.19); g.add(pod);
    pod.add(cylX(0.036, 0.055, body, [0, 0, 0]));
    pod.add(ring(0.036, 0.004, MAT.alu('#c9cdd2', 0.2), [0.028, 0, 0], [0, Math.PI / 2, 0]));
    pod.add(disc(0.032, lens, [0.0285, 0, 0], [0, Math.PI / 2, 0]));
    for (let i = 0; i < 6; i++) pod.add(ring(0.036, 0.0025, body, [-0.024 + i * 0.008, 0, 0], [0, Math.PI / 2, 0]));
    g.add(tube([[0.05, -0.012, s * 0.19], [0.03, -0.025, s * 0.16], [0.005, -0.02, s * 0.128]], 0.006, MAT.alu('#1a1a1a', 0.4), 12));
    g.add(cylY(0.02, 0.03, MAT.alu('#1a1a1a', 0.4), [0.0, -0.02, s * 0.124]).rotateZ(D(24)));
    emitters.push({ pos: [0.085, 0.02, s * 0.19], dir: [1, -0.1, s * 0.04] });
  }
  return lightable(g, lenses, emitters);
};
B.enduroHeadlight = ({ color }) => {
  const g = new THREE.Group(), shell = MAT.plastic(color, 0.38), lens = MAT.lens('#ffffff');
  const f = new THREE.Group(); f.rotation.z = D(24); g.add(f);
  const sh = rbox(0.05, 0.28, 0.23, 0.04, shell, [0.01, 0, 0]); f.add(sh);
  f.add(rbox(0.03, 0.06, 0.16, 0.02, shell, [0.0, 0.15, 0]));
  f.add(cylX(0.058, 0.03, MAT.plastic('#0a0a0a', 0.3), [0.03, -0.015, 0]));
  f.add(ring(0.058, 0.004, MAT.chrome(), [0.046, -0.015, 0], [0, Math.PI / 2, 0]));
  f.add(disc(0.053, lens, [0.047, -0.015, 0], [0, Math.PI / 2, 0]));
  const drl = MAT.lens('#eaf4ff'); f.add(rbox(0.004, 0.012, 0.15, 0.003, drl, [0.037, 0.075, 0]));
  return lightable(g, [lens, drl], [{ pos: [0.06, -0.02, 0], dir: [1, -0.12, 0] }]);
};
B.tailLight = ({ color }) => {
  const g = new THREE.Group(), lens = MAT.lens('#ff1a10');
  g.add(rbox(0.07, 0.03, 0.13, 0.01, MAT.plastic(color, 0.2)));
  g.add(rbox(0.004, 0.012, 0.1, 0.002, lens, [-0.036, 0.0, 0]));
  g.add(rbox(0.012, 0.1, 0.16, 0.006, MAT.plastic('#0f0f0f'), [-0.02, -0.07, 0]).rotateZ(D(-10)));
  return lightable(g, [lens], [{ pos: [-0.04, 0, 0], dir: [-1, 0, 0] }]);
};
B.tankBag = ({ color }) => {
  const g = new THREE.Group(), f = MAT.fabric(color), dark = MAT.fabric('#0b0b0b');
  const b = rbox(0.3, 0.13, 0.26, 0.05, f, [0, 0.05, 0]); b.rotation.z = D(-6); g.add(b);
  g.add(rbox(0.16, 0.004, 0.18, 0.012, MAT.glass('#a8b4bd', 0.45), [0.02, 0.118, 0]).rotateZ(D(-6)));
  g.add(rbox(0.3, 0.012, 0.262, 0.006, dark, [0, -0.012, 0]));
  for (const z of [-0.1, 0.1]) g.add(rbox(0.03, 0.004, 0.04, 0.002, MAT.plastic('#c8c8c8'), [-0.12, 0.08, z]));
  return g;
};
B.topCase = ({ color }) => {
  const g = new THREE.Group(), alu = MAT.alu(color, 0.42), blk = MAT.plastic('#111', 0.5);
  g.add(rbox(0.36, 0.3, 0.4, 0.015, alu, [0, 0.15, 0]));
  g.add(rbox(0.365, 0.01, 0.405, 0.004, blk, [0, 0.2, 0]));
  for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0.02, 0.28]) g.add(rbox(0.05, 0.05, 0.05, 0.014, blk, [x * 0.165, y, z * 0.185]));
  g.add(rbox(0.008, 0.04, 0.08, 0.003, blk, [-0.184, 0.21, 0]));
  g.add(rbox(0.3, 0.012, 0.28, 0.004, MAT.alu('#2a2a2a', 0.5), [0.0, -0.006, 0]));
  return g;
};
B.tailBag = ({ color }) => {
  const g = new THREE.Group(), f = MAT.fabric(color), dark = MAT.fabric('#0b0b0b');
  g.add(cylZ(0.105, 0.38, f, [0, 0.1, 0]));
  for (const s of [-1, 1]) g.add(cylZ(0.098, 0.03, dark, [0, 0.1, s * 0.2]));
  for (const x of [-0.06, 0.06]) g.add(ring(0.108, 0.006, MAT.fabric('#111'), [x, 0.1, 0], [0, Math.PI / 2, 0]));
  return g;
};
B.panniers = ({ color }) => {
  const g = new THREE.Group(), alu = MAT.alu(color, 0.42), blk = MAT.plastic('#111', 0.5), rack = MAT.alu('#1a1a1a', 0.4);
  for (const s of [-1, 1]) {
    const c = new THREE.Group(); c.position.set(0, 0.04, s * 0.3); g.add(c);
    c.add(rbox(0.44, 0.36, 0.17, 0.014, alu));
    c.add(rbox(0.445, 0.01, 0.175, 0.004, blk, [0, 0.12, 0]));
    for (const x of [-1, 1]) for (const y of [-1, 1]) c.add(rbox(0.05, 0.05, 0.05, 0.014, blk, [x * 0.2, y * 0.16, s * 0.065]));
    g.add(tube([[-0.24, 0.2, s * 0.2], [0.0, 0.22, s * 0.2], [0.22, 0.18, s * 0.2], [0.22, -0.12, s * 0.2], [-0.2, -0.16, s * 0.2]], 0.008, rack, 30));
  }
  return g;
};
B.handguards = (ctx) => {
  const g = new THREE.Group(), shell = MAT.plastic(ctx.color, 0.4), alu = MAT.alu('#aeb3b8', 0.3);
  for (const side of ['bar-left', 'bar-right']) {
    const p = rel(ctx, side); const s = Math.sign(p[2]);
    const h = new THREE.Group(); h.position.set(p[0], p[1], p[2] - s * 0.02); g.add(h);
    h.add(tube([[0, 0, s * 0.02], [0.06, 0.0, s * 0.01], [0.09, 0.0, -s * 0.08], [0.04, -0.01, -s * 0.18], [0.0, -0.01, -s * 0.2]], 0.0065, alu, 30));
    const sh = mesh(new THREE.SphereGeometry(1, 28, 18, Math.PI * 0.5, Math.PI, 0, Math.PI), shell, [0.035, 0.01, -s * 0.07]);
    sh.scale.set(0.075, 0.065, 0.11); sh.rotation.y = -Math.PI / 2; h.add(sh);
  }
  return g;
};
B.skidPlate = ({ color }) => {
  const g = new THREE.Group(), m = MAT.alu(color, 0.38);
  g.add(rbox(0.42, 0.008, 0.2, 0.004, m, [0, 0, 0]));
  const front = rbox(0.16, 0.008, 0.2, 0.004, m, [0.27, 0.06, 0]); front.rotation.z = D(42); g.add(front);
  for (const s of [-1, 1]) { const side = rbox(0.38, 0.1, 0.008, 0.004, m, [0.0, 0.045, s * 0.1]); side.rotation.x = s * D(-14); g.add(side); }
  for (let i = -2; i <= 2; i++) g.add(cylY(0.012, 0.009, MAT.plastic('#0a0a0a'), [i * 0.07, 0.001, 0], 20));
  return g;
};
B.radiatorGuard = ({ color }) => {
  const g = new THREE.Group(), m = MAT.alu(color, 0.4);
  for (const s of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(0, 0, s * 0.215); p.rotation.y = s * D(8); g.add(p);
    p.add(rbox(0.2, 0.22, 0.012, 0.01, m, [0, 0, 0]).translateZ(-s * 0.0));
    for (let i = -4; i <= 4; i++) p.add(rbox(0.17, 0.008, 0.02, 0.003, MAT.plastic('#0b0b0b', 0.6), [0, i * 0.022, s * 0.004]).rotateX(s * D(30)));
  }
  return g;
};
B.windscreen = ({ color }) => {
  const g = new THREE.Group(), glass = MAT.glass(color, 0.42);
  const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.26, 40, 1, true, -0.45, 0.9);
  const sc = new THREE.Mesh(geo, glass); sc.rotation.set(0, Math.PI / 2, D(-34)); sc.position.set(-0.22, 0.02, 0);
  const pivot = new THREE.Group(); pivot.add(sc); pivot.rotation.z = D(0); g.add(pivot);
  for (const s of [-1, 1]) g.add(tube([[0.02, -0.1, s * 0.06], [0.04, 0.0, s * 0.07], [0.07, 0.02, s * 0.075]], 0.005, MAT.alu('#1a1a1a'), 10));
  return g;
};
B.discLock = ({ color }) => {
  const g = new THREE.Group(), m = MAT.plastic(color, 0.25);
  g.add(rbox(0.06, 0.045, 0.034, 0.012, m, [0, 0, 0.0]));
  g.add(cylZ(0.006, 0.05, MAT.alu('#9aa0a6'), [0.0, 0.0, -0.01]));
  g.add(tube([[0.0, 0.025, 0.01], [0.02, 0.15, 0.03], [-0.1, 0.35, 0.05], [-0.38, 0.62, 0.1], [-0.46, 0.68, 0.12]], 0.004, MAT.plastic('#e3570f', 0.4), 60));
  return g;
};
B.helmetMoto = ({ color }) => {
  const g = new THREE.Group(), shell = MAT.plastic(color, 0.3);
  const s = mesh(new THREE.SphereGeometry(1, 48, 32), shell); s.scale.set(0.16, 0.15, 0.135); g.add(s);
  const visor = mesh(new THREE.SphereGeometry(1.02, 40, 20, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.36, Math.PI * 0.24), MAT.glass('#1a2026', 0.82)); visor.scale.set(0.16, 0.15, 0.135); visor.rotation.y = Math.PI / 2; g.add(visor);
  const chin = mesh(new THREE.TorusGeometry(0.1, 0.03, 16, 30, Math.PI * 0.9), shell, [0.07, -0.08, 0], [Math.PI / 2, 0, D(-80)]); g.add(chin);
  const rim = cylY(0.13, 0.02, MAT.fabric('#101010'), [0, -0.135, 0]); rim.scale.set(1.05, 1, 0.9); g.add(rim);
  g.add(tube([[0.0, -0.13, -0.05], [-0.02, 0.0, -0.17], [0.02, 0.18, -0.05]], 0.004, MAT.fabric('#111'), 24));
  g.rotation.set(D(4), D(-20), D(-14));
  return g;
};

export function buildAccessory(proc, ctx) {
  const fn = B[proc]; if (!fn) return null;
  const p = ctx.product;
  ctx.base = ctx.vehicle.anchorPos(p.mount.anchor).add(new THREE.Vector3(...(p.mount.offset || [0, 0, 0])));
  const g = fn(ctx); g.name = 'acc:' + p.id;
  if (p.mount.rot) g.rotation.set(...p.mount.rot.map(D));
  if (p.mount.scale) g.scale.setScalar(p.mount.scale);
  g.userData.provisional = true;
  return g;
}
export const PROC_KEYS = Object.keys(B);
