// Cart domain logic (pure-ish). Persisted through the store. Ready to be swapped for a server cart.
import { state, update } from '../core/store.js';
import { product, variantOf } from '../core/data.js';
import { COMMERCE } from '../config/brand.js';

const keyOf = (productId, variantId) => productId + '|' + variantId;

export function cartCount() { return state.cart.items.reduce((s, i) => s + i.qty, 0); }
export function inCart(productId) { return state.cart.items.some(i => i.productId === productId); }

export function addToCart(productId, variantId, { qty = 1, pack = null, packPct = 0, source = 'shop', noDuplicate = false } = {}) {
  const p = product(productId); if (!p) return { added: false };
  const v = variantOf(p, variantId).id;
  const key = keyOf(productId, v);
  let result = { added: true, existed: false };
  update('cart', s => {
    const ex = s.cart.items.find(i => i.key === key);
    if (ex) {
      result.existed = true;
      if (noDuplicate) { result.added = false; if (pack) { ex.pack = pack; ex.packPct = packPct; } return; }
      ex.qty = Math.min(ex.qty + qty, 20);
      if (pack) { ex.pack = pack; ex.packPct = packPct; }
    } else s.cart.items.push({ key, productId, variantId: v, qty, pack, packPct, source, addedAt: Date.now() });
  });
  return result;
}

// Adds a list without creating involuntary duplicates (configurator "add all").
export function addMany(list, opts = {}) {
  let added = 0, skipped = 0;
  list.forEach(({ productId, variantId }) => { const r = addToCart(productId, variantId, { ...opts, noDuplicate: true }); r.added ? added++ : skipped++; });
  return { added, skipped };
}

export function setQty(key, qty) { update('cart', s => { const i = s.cart.items.find(x => x.key === key); if (!i) return; if (qty <= 0) s.cart.items = s.cart.items.filter(x => x.key !== key); else i.qty = Math.min(qty, 20); }); }
export function removeItem(key) { update('cart', s => { s.cart.items = s.cart.items.filter(x => x.key !== key); }); }
export function clearCart() { update('cart', s => { s.cart.items = []; s.cart.promo = null; }); }
export function changeVariant(key, variantId) {
  update('cart', s => {
    const i = s.cart.items.find(x => x.key === key); if (!i) return;
    const nk = keyOf(i.productId, variantId);
    const dup = s.cart.items.find(x => x.key === nk && x !== i);
    if (dup) { dup.qty += i.qty; s.cart.items = s.cart.items.filter(x => x !== i); }
    else { i.variantId = variantId; i.key = nk; }
  });
}

export function applyPromo(code) {
  const c = (code || '').trim().toUpperCase();
  const def = COMMERCE.promoCodes[c];
  if (!def) return { ok: false, msg: 'Código no válido (prueba RIDE10, DEMO20 o ENVIOGRATIS).' };
  update('cart', s => { s.cart.promo = c; });
  return { ok: true, msg: def.label };
}
export function removePromo() { update('cart', s => { s.cart.promo = null; }); }

export function totals(shippingId = 'standard', items = state.cart.items, promo = state.cart.promo) {
  let subtotal = 0, packSaving = 0;
  for (const i of items) {
    const p = product(i.productId); if (!p) continue;
    subtotal += p.price * i.qty;
    if (i.packPct) packSaving += p.price * Math.min(i.qty, 1) * i.packPct / 100;
  }
  const afterPack = subtotal - packSaving;
  let promoSaving = 0, freeShipPromo = false, promoNote = '';
  const def = promo && COMMERCE.promoCodes[promo];
  if (def) {
    if (def.type === 'percent') {
      if (!def.min || afterPack >= def.min) promoSaving = afterPack * def.value / 100;
      else promoNote = `Mínimo ${def.min} € para ${promo}`;
    }
    if (def.type === 'shipping') freeShipPromo = true;
  }
  const merch = afterPack - promoSaving;
  const method = COMMERCE.shippingMethods.find(m => m.id === shippingId) || COMMERCE.shippingMethods[0];
  const freeShip = freeShipPromo || merch >= COMMERCE.freeShippingThreshold;
  const shipping = items.length === 0 ? 0 : (freeShip ? 0 : method.price);
  return {
    subtotal, packSaving, promoSaving, promoNote, discount: packSaving + promoSaving, shipping, freeShip,
    total: Math.max(0, merch + shipping), toFreeShip: Math.max(0, COMMERCE.freeShippingThreshold - merch),
    progress: Math.min(1, merch / COMMERCE.freeShippingThreshold),
  };
}
