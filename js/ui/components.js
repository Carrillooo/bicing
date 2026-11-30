// Shared UI: toasts, modal, product card, price, thumbnails, cart drawer.
import { $, $$, esc, h, money } from '../core/util.js';
import { icon } from './icons.js';
import { product, variantOf, has3D, stockLabel, categoryLabel, isCompatible } from '../core/data.js';
import { isFav, toggleFav } from '../commerce/lists.js';
import { addToCart, setQty, removeItem, clearCart, totals, applyPromo, removePromo, changeVariant, cartCount } from '../commerce/cart.js';
import { recommend } from '../commerce/recommend.js';
import { state, on } from '../core/store.js';
import { t } from '../i18n/index.js';
import { hydrateThumbs } from '../three/thumbs.js';
import { COMMERCE } from '../config/brand.js';

// ── Toasts
export function toast(msg, { action, onAction, tone = '' , ms = 3600 } = {}) {
  const root = $('#toasts');
  const el = h(`<div class="toast ${tone}" role="status"><span>${msg}</span>${action ? `<button class="toast-act">${esc(action)}</button>` : ''}</div>`);
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const kill = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); };
  el.querySelector('.toast-act')?.addEventListener('click', () => { onAction?.(); kill(); });
  setTimeout(kill, ms);
}

// ── Modal
export function modal(html, { cls = '', onClose } = {}) {
  const root = $('#modal-root');
  const el = h(`<div class="modal-wrap ${cls}" role="dialog" aria-modal="true"><div class="modal-bg"></div><div class="modal">${html}<button class="icon-btn modal-x" aria-label="${t('common.close')}">${icon('close')}</button></div></div>`);
  root.appendChild(el);
  const prevFocus = document.activeElement;
  requestAnimationFrame(() => { el.classList.add('in'); el.querySelector('button, [href], input, select')?.focus(); });
  const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); document.removeEventListener('keydown', key); onClose?.(); prevFocus?.focus?.(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  el.querySelector('.modal-bg').onclick = close; el.querySelector('.modal-x').onclick = close;
  return { el, close };
}
export function confirmDialog({ title, body, ok = 'Aceptar', cancel = t('common.cancel'), tone = '' }) {
  return new Promise(res => {
    const m = modal(`<div class="dialog"><h3>${title}</h3><div class="dialog-body">${body}</div><div class="row end gap"><button class="btn ghost" data-r="0">${cancel}</button><button class="btn ${tone || 'solid'}" data-r="1">${ok}</button></div></div>`, { cls: 'small', onClose: () => res(false) });
    m.el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { res(b.dataset.r === '1'); m.close(); });
  });
}

// ── Product visuals
export function thumbHTML(p, variantId, cls = '') {
  const v = variantOf(p, variantId);
  if (p.proc) return `<div class="thumb ${cls}" data-thumb="${p.id}|${v.id}" style="--sw:${v.color}"><span class="thumb-ph">${icon(p.category)}</span></div>`;
  return `<div class="thumb noimg ${cls}" style="--sw:${v.color}"><span class="thumb-ph">${icon(p.category)}</span></div>`;
}

export function badge3D(p) { return has3D(p) ? `<span class="tag t3d" title="Prueba virtual disponible (modelo provisional)">3D</span>` : `<span class="tag muted" title="${t('studio.noVirtual')}">Sin 3D</span>`; }

export function productCard(p, { vehicleId = null, compact = false } = {}) {
  const fav = isFav(p.id);
  const compat = vehicleId ? isCompatible(p, vehicleId) : null;
  return `<article class="pcard ${compact ? 'compact' : ''}" data-pid="${p.id}">
    <a class="pcard-media" href="#/product/${p.id}" aria-label="${esc(p.name)}">${thumbHTML(p)}${badge3D(p)}</a>
    <button class="icon-btn fav ${fav ? 'on' : ''}" data-fav="${p.id}" aria-pressed="${fav}" aria-label="Guardar en favoritos">${icon(fav ? 'heartFill' : 'heart')}</button>
    <div class="pcard-body">
      <div class="pcard-brand">${esc(p.brand)} · ${esc(p.sub)}</div>
      <a class="pcard-name" href="#/product/${p.id}">${esc(p.name)}</a>
      <div class="pcard-meta"><span class="price">${money(p.price)}</span>${p.variants.length > 1 ? `<span class="swatches">${p.variants.map(v => `<i style="--c:${v.color}" title="${esc(v.label)}"></i>`).join('')}</span>` : ''}</div>
      ${compat === false ? '<div class="warn-line">No compatible con el vehículo seleccionado (demo)</div>' : ''}
      ${compact ? '' : `<div class="pcard-actions">
        <button class="btn sm solid" data-add="${p.id}" ${p.stock <= 0 ? 'disabled' : ''}>${icon('cart')}<span>${t('common.add')}</span></button>
        ${has3D(p) ? `<a class="btn sm outline" href="#/studio/${p.world}?try=${p.id}">${t('common.viewOnVehicle')}</a>` : `<button class="btn sm ghost" data-quick="${p.id}">Vista rápida</button>`}
      </div>`}
    </div>
  </article>`;
}

// Global delegated handlers for cards (favourites, add to cart, quick view)
export function bindCardActions(root) {
  root.addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]');
    if (fav) { e.preventDefault(); const onNow = toggleFav(fav.dataset.fav); fav.classList.toggle('on', onNow); fav.innerHTML = icon(onNow ? 'heartFill' : 'heart'); fav.setAttribute('aria-pressed', onNow); toast(onNow ? 'Guardado en favoritos' : 'Eliminado de favoritos'); return; }
    const add = e.target.closest('[data-add]');
    if (add) { e.preventDefault(); const p = product(add.dataset.add); addToCart(p.id, add.dataset.variant || p.variants[0].id); pulseCart(); toast(`<b>${esc(p.name)}</b> añadido al carrito`, { action: 'Ver carrito', onAction: openCart }); return; }
    const q = e.target.closest('[data-quick]');
    if (q) { e.preventDefault(); quickView(q.dataset.quick); }
  });
}

export function quickView(pid) {
  const p = product(pid); let vid = p.variants[0].id;
  const m = modal(`<div class="qv">
    <div class="qv-media">${thumbHTML(p, vid, 'xl')}</div>
    <div class="qv-info">
      <div class="pcard-brand">${esc(p.brand)} · ${esc(categoryLabel(p.world, p.category))}</div>
      <h3>${esc(p.name)}</h3><div class="price lg">${money(p.price)}</div>
      <p class="muted">${esc(p.description)}</p>
      <div class="variant-row">${p.variants.map((v, i) => `<button class="sw ${i ? '' : 'on'}" data-v="${v.id}" style="--c:${v.color}" aria-label="${esc(v.label)}"><i></i>${esc(v.label)}</button>`).join('')}</div>
      <div class="stock">${stockLabel(p.stock)}</div>
      <div class="row gap wrap"><button class="btn solid" data-qadd>${icon('cart')}<span>${t('common.add')}</span></button>
      ${has3D(p) ? `<a class="btn outline" href="#/studio/${p.world}?try=${p.id}">${t('common.viewOnVehicle')}</a>` : `<span class="muted small">${t('studio.noVirtual')}</span>`}
      <a class="btn ghost" href="#/product/${p.id}">Ficha completa</a></div>
    </div></div>`, { cls: 'wide' });
  hydrateThumbs(m.el);
  m.el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { vid = b.dataset.v; m.el.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b)); const media = m.el.querySelector('.qv-media'); media.innerHTML = thumbHTML(p, vid, 'xl'); hydrateThumbs(media); });
  m.el.querySelector('[data-qadd]').onclick = () => { addToCart(p.id, vid); pulseCart(); toast(`<b>${esc(p.name)}</b> añadido`); m.close(); };
  m.el.querySelectorAll('a').forEach(a => a.addEventListener('click', () => m.close()));
}

// ── Cart drawer
export function pulseCart() { const b = $('#cart-btn'); b?.classList.remove('pulse'); void b?.offsetWidth; b?.classList.add('pulse'); }
export function openCart() { $('#cart-drawer').classList.add('open'); $('#scrim').classList.add('on'); renderCart(); $('#cart-drawer .drawer-x')?.focus(); }
export function closeCart() { $('#cart-drawer').classList.remove('open'); $('#scrim').classList.remove('on'); }

export function renderCart() {
  const d = $('#cart-drawer'); if (!d) return;
  const items = state.cart.items;
  const tt = totals();
  const vehicleId = state.activeVehicle[state.world];
  const recs = items.length ? recommend({ vehicleId, limit: 3 }) : [];
  d.innerHTML = `<div class="drawer-head"><h2>${t('cart.title')} <span class="count">${cartCount()}</span></h2><button class="icon-btn drawer-x" aria-label="${t('common.close')}">${icon('close')}</button></div>
  ${items.length ? `<div class="ship-progress"><div class="bar"><i style="width:${tt.progress * 100}%"></i></div><span>${tt.freeShip ? t('cart.freeShipDone') : t('cart.freeShipLeft', { amount: money(tt.toFreeShip) })}</span></div>` : ''}
  <div class="drawer-body">
    ${items.length ? items.map(i => {
      const p = product(i.productId); if (!p) return '';
      return `<div class="line" data-key="${esc(i.key)}">
        ${thumbHTML(p, i.variantId, 'sm')}
        <div class="line-info"><a href="#/product/${p.id}" class="line-name">${esc(p.name)}</a>
          <div class="line-meta">${esc(p.brand)}${i.pack ? ` · <span class="tag">Pack</span>` : ''}</div>
          ${p.variants.length > 1 ? `<select class="mini-select" data-variant aria-label="Variante">${p.variants.map(v => `<option value="${v.id}" ${v.id === i.variantId ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>` : `<div class="line-meta">${esc(variantOf(p, i.variantId).label)}</div>`}
          <div class="qty"><button data-q="-1" aria-label="Restar">${icon('minus')}</button><span>${i.qty}</span><button data-q="1" aria-label="Sumar">${icon('plus')}</button></div>
        </div>
        <div class="line-right"><div class="price">${money(p.price * i.qty)}</div>${i.packPct ? `<div class="save">−${money(p.price * i.packPct / 100)} pack (simulado)</div>` : ''}<button class="icon-btn" data-rm aria-label="Eliminar">${icon('trash')}</button></div>
      </div>`;
    }).join('') : `<div class="empty"><p>${t('cart.empty')}</p><a class="btn outline" href="#/shop">Ir a Quick Shop</a></div>`}
    ${recs.length ? `<div class="recs"><h4>Compatibles con tu selección</h4>${recs.map(r => `<div class="rec">${thumbHTML(r.p, null, 'xs')}<div><div class="line-name">${esc(r.p.name)}</div><div class="muted small">${esc(r.reason)}</div></div><button class="btn xs outline" data-add="${r.p.id}">+ ${money(r.p.price)}</button></div>`).join('')}</div>` : ''}
  </div>
  ${items.length ? `<div class="drawer-foot">
    <form class="promo" autocomplete="off">${state.cart.promo ? `<div class="promo-on">${icon('check')} <b>${state.cart.promo}</b> · ${esc(COMMERCE.promoCodes[state.cart.promo]?.label || '')}<button type="button" class="link" data-unpromo>Quitar</button></div>${tt.promoNote ? `<div class="warn-line">${esc(tt.promoNote)}</div>` : ''}` : `<input name="code" placeholder="${t('cart.promo')} (RIDE10, DEMO20…)" aria-label="${t('cart.promo')}"><button class="btn sm outline">${t('cart.apply')}</button>`}</form>
    <dl class="sum"><dt>${t('cart.subtotal')}</dt><dd>${money(tt.subtotal)}</dd>
      ${tt.discount ? `<dt>${t('cart.discount')}</dt><dd class="save">−${money(tt.discount)}</dd>` : ''}
      <dt>${t('cart.shipping')} (estándar)</dt><dd>${tt.shipping ? money(tt.shipping) : 'Gratis'}</dd>
      <dt class="tot">${t('cart.total')}</dt><dd class="tot">${money(tt.total)}</dd></dl>
    <a class="btn solid block" href="#/checkout">${t('cart.checkout')}</a>
    <button class="link center" data-clear>${t('cart.clear')}</button>
    <p class="fine">Simulación: no se procesan pagos reales.</p>
  </div>` : ''}`;
  hydrateThumbs(d);
}

export function initCartDrawer() {
  const d = $('#cart-drawer');
  d.addEventListener('click', async (e) => {
    if (e.target.closest('.drawer-x')) return closeCart();
    if (e.target.closest('a')) { closeCart(); return; }
    const line = e.target.closest('.line');
    const q = e.target.closest('[data-q]');
    if (q && line) { const i = state.cart.items.find(x => x.key === line.dataset.key); setQty(i.key, i.qty + +q.dataset.q); return; }
    if (e.target.closest('[data-rm]') && line) { removeItem(line.dataset.key); return; }
    if (e.target.closest('[data-clear]')) { if (await confirmDialog({ title: 'Vaciar carrito', body: '¿Eliminar todos los productos del carrito?', ok: 'Vaciar' })) clearCart(); return; }
    if (e.target.closest('[data-unpromo]')) { removePromo(); return; }
    const add = e.target.closest('[data-add]');
    if (add) { const p = product(add.dataset.add); addToCart(p.id, p.variants[0].id); toast(`<b>${esc(p.name)}</b> añadido`); }
  });
  d.addEventListener('change', (e) => { const s = e.target.closest('[data-variant]'); if (s) changeVariant(s.closest('.line').dataset.key, s.value); });
  d.addEventListener('submit', (e) => { e.preventDefault(); const r = applyPromo(new FormData(e.target).get('code')); toast(r.msg, { tone: r.ok ? '' : 'warn' }); });
  $('#scrim').addEventListener('click', closeCart);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && d.classList.contains('open')) closeCart(); });
  on('change:cart', () => { updateCartBadge(); if (d.classList.contains('open')) renderCart(); });
  updateCartBadge();
}
export function updateCartBadge() { const c = cartCount(); const b = $('#cart-count'); if (b) { b.textContent = c; b.hidden = !c; } }
