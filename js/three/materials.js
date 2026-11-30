// Materials: real-time paint system (shader-level recolouring on the 3D materials, not photo swaps),
// finishes, procedural carbon weave and procedural surface textures (asphalt, concrete, contact shadow).
import * as THREE from 'three';

export const FINISHES = {
  gloss: { label: 'Brillante', rough: 0.16, metal: 0.0, cc: 1.0, ccr: 0.03 },
  matte: { label: 'Mate', rough: 0.78, metal: 0.0, cc: 0.0, ccr: 0.5 },
  metallic: { label: 'Metálico', rough: 0.3, metal: 0.78, cc: 0.9, ccr: 0.06 },
  carbon: { label: 'Fibra de carbono', rough: 0.3, metal: 0.0, cc: 1.0, ccr: 0.02, carbon: true },
};

export const PAINTS = [
  { id: 'gloss-black', label: 'Negro brillante', hex: '#0b0b0c', finish: 'gloss' },
  { id: 'matte-black', label: 'Negro mate', hex: '#151515', finish: 'matte' },
  { id: 'white', label: 'Blanco', hex: '#e9e9e6', finish: 'gloss' },
  { id: 'racing-red', label: 'Rojo deportivo', hex: '#b5120c', finish: 'gloss' },
  { id: 'electric-blue', label: 'Azul eléctrico', hex: '#1747d6', finish: 'metallic' },
  { id: 'metal-grey', label: 'Gris metálico', hex: '#5a5f66', finish: 'metallic' },
  { id: 'army-green', label: 'Verde militar', hex: '#3f4a2c', finish: 'matte' },
  { id: 'yellow', label: 'Amarillo', hex: '#e8b90f', finish: 'gloss' },
  { id: 'orange', label: 'Naranja', hex: '#e2560f', finish: 'gloss' },
];

const MASK_MODE = { full: 0, blue: 1, grey: 2 };

// Converts a Standard material into a Physical one with paint uniforms injected.
export function makePaintable(src, mask = 'full', refLum = 0.7) {
  const m = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(m, src);
  m.defines = { STANDARD: '', PHYSICAL: '' }; // Standard.copy() resets defines
  m.name = src.name;
  m.clearcoat = 0.0001; // keeps USE_CLEARCOAT compiled in; real amount comes from the uniform
  const u = {
    uPaint: { value: new THREE.Color(1, 1, 1) }, uPaintOn: { value: 0 }, uMaskMode: { value: MASK_MODE[mask] ?? 0 },
    uRef: { value: refLum }, uRough: { value: 0.4 }, uMetal: { value: 0 }, uCC: { value: 0 }, uCCR: { value: 0.05 }, uCarbon: { value: 0 },
    uOrigRough: { value: src.roughness }, uOrigMetal: { value: src.metalness },
  };
  m.userData.paint = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRsP; varying vec3 vRsN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvRsP = (modelMatrix * vec4(transformed, 1.0)).xyz; vRsN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRsP; varying vec3 vRsN;
uniform vec3 uPaint; uniform float uPaintOn, uMaskMode, uRef, uRough, uMetal, uCC, uCCR, uCarbon;
float rsMask = 0.0;
float rsWeave() {
  vec3 n = abs(normalize(vRsN)); vec3 p = vRsP * 150.0;
  vec2 uv = (n.x > n.y && n.x > n.z) ? p.yz : ((n.y > n.z) ? p.xz : p.xy);
  vec2 id = floor(uv); vec2 f = fract(uv);
  float d = mod(id.x + floor(id.y * 0.5), 2.0);
  float s = d > 0.5 ? f.x : f.y;
  float tow = pow(sin(s * 3.14159), 0.6);
  float gap = smoothstep(0.0, 0.08, f.x) * smoothstep(0.0, 0.08, f.y);
  return tow * gap * (0.55 + 0.45 * d);
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 c = diffuseColor.rgb;
  float mx = max(c.r, max(c.g, c.b)); float mn = min(c.r, min(c.g, c.b));
  float sat = (mx - mn) / (mx + 1e-4);
  float m = 1.0;
  if (uMaskMode > 0.5 && uMaskMode < 1.5) m = smoothstep(0.03, 0.10, c.b - max(c.r, c.g)) * smoothstep(0.25, 0.45, sat);
  else if (uMaskMode > 1.5) m = (1.0 - smoothstep(0.10, 0.22, sat)) * smoothstep(0.16, 0.32, mx);
  rsMask = m * uPaintOn;
  vec3 base = uMaskMode < 0.5 ? uPaint : uPaint * clamp(mx / uRef, 0.3, 1.3);
  if (uCarbon > 0.5) { float w = rsWeave(); base = mix(vec3(0.010), vec3(0.075), w) * (uMaskMode < 0.5 ? 1.0 : clamp(mx / uRef, 0.6, 1.2)); }
  diffuseColor.rgb = mix(c, base, rsMask);
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, uRough, rsMask);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, uMetal, rsMask);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = uCC * rsMask; material.clearcoatRoughness = max(uCCR, 0.01);\n#endif');
  };
  m.customProgramCacheKey = () => 'rs-paint';
  return m;
}

export function applyPaint(mat, hex, finishId) {
  const u = mat.userData.paint; if (!u) return;
  const f = FINISHES[finishId] || FINISHES.gloss;
  u.uPaint.value.set(hex); u.uPaintOn.value = 1;
  u.uRough.value = f.rough; u.uMetal.value = f.metal; u.uCC.value = f.cc; u.uCCR.value = f.ccr; u.uCarbon.value = f.carbon ? 1 : 0;
}
export function clearPaint(mat) { const u = mat.userData.paint; if (u) u.uPaintOn.value = 0; }

// ── Procedural textures ───────────────────────────────────────
function canvasTex(size, draw, { repeat = 1, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}
function rng(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

export function asphaltTextures(size = 512) {
  const r = rng(7);
  const map = canvasTex(size, (g, s) => {
    g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < s * s * 0.18; i++) { const v = 18 + r() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v + 2})`; g.fillRect(r() * s, r() * s, 1 + r() * 1.6, 1 + r() * 1.6); }
    for (let i = 0; i < 260; i++) { const v = 55 + r() * 50 | 0; g.fillStyle = `rgba(${v},${v},${v},0.55)`; g.beginPath(); g.arc(r() * s, r() * s, 0.8 + r() * 1.6, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
    for (let i = 0; i < 6; i++) { g.beginPath(); let x = r() * s, y = r() * s; g.moveTo(x, y); for (let k = 0; k < 14; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
  });
  const rough = canvasTex(size, (g, s) => {
    g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < s * s * 0.08; i++) { const v = 150 + r() * 105 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * s, r() * s, 2, 2); }
  }, { srgb: false });
  return { map, rough };
}

export function concreteTextures(size = 512) {
  const r = rng(11);
  const map = canvasTex(size, (g, s) => {
    g.fillStyle = '#4a4a48'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) { const v = 60 + r() * 30 | 0; g.fillStyle = `rgba(${v},${v},${v - 2},0.18)`; g.beginPath(); g.arc(r() * s, r() * s, 4 + r() * 26, 0, 7); g.fill(); }
    for (let i = 0; i < s * s * 0.05; i++) { const v = 50 + r() * 50 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * s, r() * s, 1, 1); }
    g.strokeStyle = 'rgba(20,20,20,0.6)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s);
  });
  return { map };
}

export function dirtTextures(size = 512) {
  const r = rng(23);
  return { map: canvasTex(size, (g, s) => {
    g.fillStyle = '#5a4634'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 1600; i++) { const v = r(); g.fillStyle = `rgba(${70 + v * 60 | 0},${52 + v * 40 | 0},${36 + v * 26 | 0},0.35)`; g.beginPath(); g.arc(r() * s, r() * s, 1 + r() * 9, 0, 7); g.fill(); }
    for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(40,30,22,0.6)'; g.fillRect(r() * s, r() * s, 2 + r() * 3, 2 + r() * 3); }
  }) };
}

export function contactShadowTexture() {
  return canvasTex(256, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, 'rgba(0,0,0,0.85)'); grd.addColorStop(0.45, 'rgba(0,0,0,0.45)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, s, s);
  }, { srgb: false });
}

export function dashTexture() {
  const t = canvasTex(128, (g, s) => { g.clearRect(0, 0, s, s); g.fillStyle = '#fff'; g.fillRect(0, 0, s, s * 0.55); }, { srgb: true });
  return t;
}

export function carbonTexture() {
  return canvasTex(256, (g, s) => {
    const n = 16, c = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const d = (x + (y >> 1)) % 2;
      const grd = d ? g.createLinearGradient(x * c, 0, x * c + c, 0) : g.createLinearGradient(0, y * c, 0, y * c + c);
      grd.addColorStop(0, '#060606'); grd.addColorStop(0.5, d ? '#2a2a2c' : '#1d1d1f'); grd.addColorStop(1, '#060606');
      g.fillStyle = grd; g.fillRect(x * c, y * c, c, c);
    }
  }, { repeat: 3 });
}

// ── Accessory material presets
const cache = {};
export const MAT = {
  plastic: (hex = '#151515', rough = 0.45) => new THREE.MeshPhysicalMaterial({ color: hex, roughness: rough, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.4 }),
  rubber: (hex = '#111') => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.92, metalness: 0 }),
  alu: (hex = '#b8bec5', rough = 0.32) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 1 }),
  anodized: (hex = '#151515') => new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.38, metalness: 0.7, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
  chrome: () => new THREE.MeshStandardMaterial({ color: '#f2f2f2', roughness: 0.06, metalness: 1 }),
  fabric: (hex = '#161616') => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.95, metalness: 0 }),
  glass: (hex = '#d6e2ea', opacity = 0.35) => new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.04, metalness: 0, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }),
  lens: (hex = '#ffffff') => new THREE.MeshPhysicalMaterial({ color: '#0a0a0a', emissive: hex, emissiveIntensity: 0.0, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02 }),
  screen: () => new THREE.MeshPhysicalMaterial({ color: '#050608', emissive: '#0e1a24', emissiveIntensity: 0.6, roughness: 0.05, clearcoat: 1 }),
  carbon: () => { cache.carbon ||= carbonTexture(); return new THREE.MeshPhysicalMaterial({ map: cache.carbon, roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 }); },
};
