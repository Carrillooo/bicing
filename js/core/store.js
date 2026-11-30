// Global state + LocalStorage persistence + tiny event bus.
// Swap `persist()`/`load()` for an API client when a backend exists.
import { STORAGE_KEY, PREFS_DEFAULT } from '../config/brand.js';

const listeners = new Map();
export function on(evt, fn) { if (!listeners.has(evt)) listeners.set(evt, new Set()); listeners.get(evt).add(fn); return () => listeners.get(evt).delete(fn); }
export function emit(evt, payload) { listeners.get(evt)?.forEach(fn => { try { fn(payload); } catch (e) { console.error(e); } }); listeners.get('*')?.forEach(fn => fn(evt, payload)); }

const blank = () => ({
  prefs: { ...PREFS_DEFAULT },
  world: 'bike',
  activeVehicle: { bike: 'bike-urban', moto: 'moto-mx' },
  builds: {},          // vehicleId -> { paint:{zone:{color,finish}}, accessories:[{productId,variantId}], env }
  cart: { items: [], promo: null },
  wishlist: [],
  garage: [],
  orders: [],
  viewed: [],
  visitedCats: {},
  budget: null,
});

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return blank();
    const s = JSON.parse(raw);
    const b = blank();
    return { ...b, ...s, prefs: { ...b.prefs, ...(s.prefs || {}) }, cart: { ...b.cart, ...(s.cart || {}) } };
  } catch { return blank(); }
}

export const state = load();
let saveTimer = 0;
export function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode / quota: keep working in memory */ }
  }, 120);
}

export function update(section, fn) {
  fn(state);
  persist();
  emit('change:' + section, state);
  emit('change', section);
}

export function getBuild(vehicleId) {
  if (!state.builds[vehicleId]) state.builds[vehicleId] = { paint: {}, accessories: [], env: 'studio' };
  return state.builds[vehicleId];
}

export function resetAll() {
  try { localStorage.removeItem(STORAGE_KEY); } catch { }
  Object.assign(state, blank());
  emit('change', 'all');
}

export const prefersReducedMotion = () => state.prefs.reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)').matches;
