// Data access layer. Today: static JSON. Tomorrow: replace fetches with API / Supabase queries.
export const DB = { products: [], byId: new Map(), categories: {}, vehicles: [], vehicleById: new Map(), rigs: {}, packs: [], credits: {} };

export async function loadData() {
  const get = async (p) => { const r = await fetch(p); if (!r.ok) throw new Error('No se pudo cargar ' + p); return r.json(); };
  const [cat, veh, packs] = await Promise.all([get('data/catalog.json'), get('data/vehicles.json'), get('data/packs.json')]);
  DB.products = cat.products;
  DB.categories = cat.categories;
  DB.products.forEach(p => DB.byId.set(p.id, p));
  DB.vehicles = veh.vehicles;
  DB.vehicles.forEach(v => DB.vehicleById.set(v.id, v));
  DB.rigs = veh.rigs;
  DB.credits = veh.credits;
  DB.packs = packs.packs;
  return DB;
}

export const product = (id) => DB.byId.get(id);
export const vehicle = (id) => DB.vehicleById.get(id);

// Demo compatibility rules: patterns like "bike-*" or exact vehicle ids.
export function isCompatible(p, vehicleId) {
  if (!p || !vehicleId) return false;
  return (p.compat || []).some(c => c.endsWith('*') ? vehicleId.startsWith(c.slice(0, -1)) : c === vehicleId);
}

export function variantOf(p, variantId) { return p.variants.find(v => v.id === variantId) || p.variants[0]; }
export const has3D = (p) => !!(p && (p.proc || p.model) && p.mount);
export function categoryLabel(world, id) { return (DB.categories[world] || []).find(c => c.id === id)?.label || id; }
export function stockLabel(n) { return n <= 0 ? 'Sin stock (simulado)' : n <= 5 ? `Últimas ${n} uds. (simulado)` : 'En stock (simulado)'; }
