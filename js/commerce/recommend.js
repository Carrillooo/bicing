// Local recommendation + Smart Build rule engine. No AI API — transparent, deterministic rules.
import { DB, product, isCompatible } from '../core/data.js';
import { state } from '../core/store.js';

const GOAL_LABEL = { seguridad: 'Seguridad', comodidad: 'Comodidad', rendimiento: 'Rendimiento', estetica: 'Estética', visibilidad: 'Visibilidad', transporte: 'Transporte', aventura: 'Aventura', competicion: 'Competición' };
export const GOALS = Object.entries(GOAL_LABEL).map(([id, label]) => ({ id, label }));

export function recommend({ vehicleId, installed = [], limit = 6, budget = null, exclude = [] }) {
  const cartIds = state.cart.items.map(i => i.productId);
  const owned = new Set([...installed, ...cartIds, ...exclude]);
  const usedSlots = new Set(installed.map(id => product(id)?.slot).filter(Boolean));
  const ctx = [...installed, ...cartIds].map(product).filter(Boolean);
  const complementSet = new Map();
  ctx.forEach(p => (p.complements || []).forEach(c => complementSet.set(c, p)));
  const tagCount = {}; ctx.forEach(p => p.tags.forEach(t => tagCount[t] = (tagCount[t] || 0) + 1));
  return DB.products
    .filter(p => isCompatible(p, vehicleId) && !owned.has(p.id) && !(p.slot && usedSlots.has(p.slot)) && (budget == null || p.price <= budget))
    .map(p => {
      let score = 0, reason = '';
      if (complementSet.has(p.id)) { score += 6; reason = 'Complementa ' + complementSet.get(p.id).name; }
      const vc = state.visitedCats[p.world + ':' + p.category] || 0; score += Math.min(vc, 4) * 0.6;
      if (state.viewed.includes(p.id)) { score += 1.5; reason ||= 'Lo has visto recientemente'; }
      p.tags.forEach(t => score += (tagCount[t] || 0) * 0.5);
      if (p.proc) score += 0.4;
      if ((p.requires || []).every(r => installed.includes(r) || cartIds.includes(r))) score += 0.3;
      if (state.wishlist.includes(p.id)) { score += 1; reason ||= 'En tus favoritos'; }
      return { p, score, reason: reason || 'Compatible con tu vehículo (demo)' };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// Contextual suggestion right after installing a product.
export function contextualFor(productId, vehicleId, installed) {
  const p = product(productId); if (!p) return null;
  const usedSlots = new Set(installed.map(id => product(id)?.slot));
  for (const c of p.complements || []) {
    const cp = product(c);
    if (cp && isCompatible(cp, vehicleId) && !installed.includes(c) && !usedSlots.has(cp.slot)) return cp;
  }
  return null;
}

// ── Smart Build
export function smartBuild({ vehicleId, budget, use, level = 1, goals = [] }) {
  const cands = DB.products.filter(p => isCompatible(p, vehicleId) && p.stock > 0);
  const scoreOf = (p) => {
    let s = 0;
    goals.forEach(g => { if (p.tags.includes(g)) s += 3; });
    if (use && p.use?.includes(use)) s += 2;
    if ((p.level || 1) <= level + 1) s += 1; else s -= 2;
    if (p.proc) s += 0.6; // can be previewed
    return s;
  };
  const ranked = cands.map(p => ({ p, s: scoreOf(p) })).filter(x => x.s > 1).sort((a, b) => (b.s / Math.sqrt(b.p.price)) - (a.s / Math.sqrt(a.p.price)));

  const tiers = [
    { id: 'essential', name: 'Essential Build', share: 0.45, max: 3, pitch: 'Lo imprescindible para tus objetivos, con margen de presupuesto.' },
    { id: 'performance', name: 'Performance Build', share: 0.75, max: 6, pitch: 'Equilibrio entre prestaciones y precio.' },
    { id: 'ultimate', name: 'Ultimate Build', share: 1.0, max: 10, pitch: 'La configuración más completa sin superar tu presupuesto.' },
  ];
  const out = [];
  for (const tier of tiers) {
    const cap = budget * tier.share;
    const chosen = []; const slots = new Set(); let total = 0;
    const tryAdd = (p) => {
      if (chosen.includes(p) || (p.slot && slots.has(p.slot))) return false;
      const reqs = (p.requires || []).map(product).filter(r => r && !chosen.includes(r));
      const cost = p.price + reqs.reduce((s, r) => s + r.price, 0);
      if (total + cost > cap || reqs.some(r => r.slot && slots.has(r.slot))) return false;
      [...reqs, p].forEach(x => { chosen.push(x); if (x.slot) slots.add(x.slot); total += x.price; });
      return true;
    };
    for (const { p } of ranked) { if (chosen.length >= tier.max) break; tryAdd(p); }
    if (!chosen.length) continue;
    const sig = chosen.map(p => p.id).sort().join();
    if (out.some(o => o.sig === sig)) continue;
    const covered = goals.filter(g => chosen.some(p => p.tags.includes(g)));
    out.push({
      ...tier, sig, items: chosen, total, remaining: budget - total,
      reasons: [
        covered.length ? 'Cubre: ' + covered.map(g => GOAL_LABEL[g]).join(', ') + '.' : 'Selección general compatible.',
        use ? `Priorizado para uso ${use}.` : '',
        `${chosen.filter(p => p.proc).length} de ${chosen.length} productos se pueden probar en 3D.`,
      ].filter(Boolean),
    });
  }
  return out;
}
