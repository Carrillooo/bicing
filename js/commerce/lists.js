// Wishlist, garage (saved builds) and simulated orders — all LocalStorage backed.
import { state, update } from '../core/store.js';
import { product, vehicle } from '../core/data.js';
import { uid } from '../core/util.js';

// ── Wishlist
export const isFav = (id) => state.wishlist.includes(id);
export function toggleFav(id) { update('wishlist', s => { s.wishlist = s.wishlist.includes(id) ? s.wishlist.filter(x => x !== id) : [...s.wishlist, id]; }); return isFav(id); }

// ── Browsing signals for recommendations
export function trackView(id) {
  const p = product(id); if (!p) return;
  update('signals', s => {
    s.viewed = [id, ...s.viewed.filter(x => x !== id)].slice(0, 30);
    const k = p.world + ':' + p.category; s.visitedCats[k] = (s.visitedCats[k] || 0) + 1;
  });
}

// ── Garage
export function buildTotal(b) { return (b.accessories || []).reduce((s, a) => s + (product(a.productId)?.price || 0), 0); }
export function saveToGarage({ name, vehicleId, build, id }) {
  const entry = {
    id: id || uid('car'), name: name || vehicle(vehicleId)?.name || 'Mi vehículo', vehicleId,
    paint: structuredClone(build.paint || {}), accessories: structuredClone(build.accessories || []), env: build.env || 'studio',
    updatedAt: Date.now(),
  };
  update('garage', s => {
    const i = s.garage.findIndex(g => g.id === entry.id);
    if (i >= 0) s.garage[i] = { ...s.garage[i], ...entry }; else s.garage.unshift({ ...entry, createdAt: Date.now() });
  });
  return entry;
}
export function renameCar(id, name) { update('garage', s => { const g = s.garage.find(x => x.id === id); if (g) g.name = name; }); }
export function duplicateCar(id) { update('garage', s => { const g = s.garage.find(x => x.id === id); if (g) s.garage.unshift({ ...structuredClone(g), id: uid('car'), name: g.name + ' (copia)', createdAt: Date.now(), updatedAt: Date.now() }); }); }
export function deleteCar(id) { update('garage', s => { s.garage = s.garage.filter(x => x.id !== id); }); }
export function importCar(obj) {
  if (!obj || !obj.vehicleId || !vehicle(obj.vehicleId)) throw new Error('Archivo de configuración no válido');
  const accessories = (obj.accessories || []).filter(a => product(a.productId));
  return saveToGarage({ name: (obj.name || 'Importado') + ' (importado)', vehicleId: obj.vehicleId, build: { paint: obj.paint || {}, accessories, env: obj.env } });
}

// ── Orders (simulated)
const STAGES = ['Pedido recibido', 'Preparando pedido', 'Pedido enviado', 'Pedido entregado'];
export const ORDER_STAGES = STAGES;
export function createOrder({ items, totals, contact, address, shipping, payment }) {
  const order = { id: 'RS-' + Date.now().toString(36).toUpperCase().slice(-6), createdAt: Date.now(), items: structuredClone(items), totals, contact, address, shipping, payment, simulated: true, stageOffset: 0 };
  update('orders', s => { s.orders.unshift(order); });
  return order;
}
// Demo progression: one stage every 45 s, or forced with advanceOrder().
export function orderStage(o) { const auto = Math.floor((Date.now() - o.createdAt) / 45000); return Math.min(STAGES.length - 1, auto + (o.stageOffset || 0)); }
export function advanceOrder(id) { update('orders', s => { const o = s.orders.find(x => x.id === id); if (o) o.stageOffset = (o.stageOffset || 0) + 1; }); }
