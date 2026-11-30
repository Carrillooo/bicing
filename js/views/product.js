// PRODUCT DETAILS — premium product page. No invented reviews, no fake scarcity.
import { $, $$, esc, money } from '../core/util.js';
import { DB, product, vehicle, isCompatible, has3D, categoryLabel, stockLabel, variantOf } from '../core/data.js';
import { state } from '../core/store.js';
import { addToCart } from '../commerce/cart.js';
import { isFav, toggleFav, trackView } from '../commerce/lists.js';
import { productCard, bindCardActions, thumbHTML, toast, pulseCart, openCart } from '../ui/components.js';
import { hydrateThumbs } from '../three/thumbs.js';
import { icon } from '../ui/icons.js';
import { t } from '../i18n/index.js';

export function renderProduct(root, { params }) {
  const p = product(params.id);
  if (!p) { root.innerHTML = `<section class="page"><h1>Producto no encontrado</h1><a class="btn outline" href="#/shop">Volver a la tienda</a></section>`; return; }
  trackView(p.id);
  let vid = p.variants[0].id, qty = 1;
  const compatVehicles = DB.vehicles.filter(v => !v.imported && isCompatible(p, v.id));
  const complements = (p.complements || []).map(product).filter(Boolean);
  const related = DB.products.filter(x => x.id !== p.id && x.world === p.world && x.category === p.category).slice(0, 4);
  const cur = state.activeVehicle[p.world];
  root.innerHTML = `<section class="page pdp">
    <nav class="crumbs"><a href="#/shop">Quick Shop</a> / <a href="#/shop?world=${p.world}">${p.world === 'bike' ? 'Bike' : 'Moto'}</a> / <a href="#/shop?world=${p.world}&cat=${p.world}:${p.category}">${esc(categoryLabel(p.world, p.category))}</a></nav>
    <div class="pdp-grid">
      <div class="pdp-media">
        <div class="pdp-main">${thumbHTML(p, vid, 'xl')}</div>
        <div class="pdp-alts">${p.variants.map(v => `<button class="alt ${v.id === vid ? 'on' : ''}" data-alt="${v.id}" aria-label="${esc(v.label)}">${thumbHTML(p, v.id, 'xs')}</button>`).join('')}</div>
        <p class="fine">${p.proc ? 'Imágenes renderizadas desde el modelo 3D provisional del accesorio.' : 'Sin modelo 3D: se muestra icono de categoría. Fotografías pendientes del proveedor.'}</p>
      </div>
      <div class="pdp-info">
        <div class="pcard-brand">${esc(p.brand)} · ${esc(p.sub)} <span class="tag muted">Demo</span></div>
        <h1 class="pdp-name">${esc(p.name)}</h1>
        <div class="price xl">${money(p.price)}</div>
        <p class="pdp-desc">${esc(p.description)}</p>
        <div class="fld"><span>Variante: <b id="vlabel">${esc(variantOf(p, vid).label)}</b></span><div class="variant-row">${p.variants.map(v => `<button class="sw ${v.id === vid ? 'on' : ''}" data-v="${v.id}" style="--c:${v.color}"><i></i>${esc(v.label)}</button>`).join('')}</div></div>
        <div class="stock ${p.stock <= 5 ? 'low' : ''}">${stockLabel(p.stock)}</div>
        <div class="pdp-buy">
          <div class="qty lg"><button data-q="-1" aria-label="Restar">${icon('minus')}</button><span id="qty">1</span><button data-q="1" aria-label="Sumar">${icon('plus')}</button></div>
          <button class="btn solid lg" id="add" ${p.stock <= 0 ? 'disabled' : ''}>${icon('cart')}<span>${t('common.add')}</span></button>
          <button class="icon-btn lg fav ${isFav(p.id) ? 'on' : ''}" id="fav" aria-label="Favorito">${icon(isFav(p.id) ? 'heartFill' : 'heart')}</button>
        </div>
        ${has3D(p) ? `<a class="btn outline block try" href="#/studio/${p.world}?try=${p.id}">${icon('eye')} ${t('common.viewOnVehicle')}</a><p class="fine">Abre el ${p.world === 'bike' ? 'Bike' : 'Moto'} Studio, recupera tu vehículo, enfoca la zona y lo instala virtualmente (modelo 3D provisional).</p>` : `<p class="fine">${t('studio.noVirtual')}. Puedes comprarlo normalmente.</p>`}
        <div class="pdp-sec"><h3>Compatibilidad <small>(datos de demostración)</small></h3>
          <ul class="compat">${compatVehicles.map(v => `<li class="${v.id === cur ? 'cur' : ''}">${icon('check')}${esc(v.name)} <span class="muted">${esc(v.type)}</span>${v.id === cur ? ' <span class="tag">Tu vehículo</span>' : ''}</li>`).join('')}</ul>
          ${p.slot ? `<p class="fine">Posición de montaje: ${esc(DB.rigs[p.world]?.anchors[p.mount?.anchor]?.label || p.slot)}. Incompatible a la vez con otros productos de la misma posición.</p>` : ''}
          ${p.requires ? `<p class="fine">Requiere: ${p.requires.map(r => `<a href="#/product/${r}">${esc(product(r).name)}</a>`).join(', ')}</p>` : ''}
        </div>
        <div class="pdp-sec"><h3>Especificaciones <small>(ficticias)</small></h3><dl class="specs">${Object.entries(p.specs).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>
        ${(p.pros?.length || p.cons?.length) ? `<div class="pdp-sec two"><div><h3>Ventajas</h3><ul class="plain">${(p.pros || []).map(x => `<li>${esc(x)}</li>`).join('') || '<li class="muted">—</li>'}</ul></div><div><h3>Limitaciones</h3><ul class="plain">${(p.cons || []).map(x => `<li>${esc(x)}</li>`).join('') || '<li class="muted">—</li>'}</ul></div></div>` : ''}
        <p class="fine">Sin reseñas todavía. No mostramos valoraciones inventadas.</p>
      </div>
    </div>
    ${complements.length ? `<h2 class="h-sec">Complementos</h2><div class="grid">${complements.map(x => productCard(x)).join('')}</div>` : ''}
    ${related.length ? `<h2 class="h-sec">Relacionados</h2><div class="grid">${related.map(x => productCard(x)).join('')}</div>` : ''}
  </section>`;
  const el = root.querySelector('.pdp');
  bindCardActions(el); hydrateThumbs(el);
  const setV = (id) => {
    vid = id; $('#vlabel', el).textContent = variantOf(p, vid).label;
    $$('[data-v]', el).forEach(b => b.classList.toggle('on', b.dataset.v === vid));
    $$('[data-alt]', el).forEach(b => b.classList.toggle('on', b.dataset.alt === vid));
    const m = $('.pdp-main', el); m.innerHTML = thumbHTML(p, vid, 'xl'); hydrateThumbs(m);
    const tr = $('.try', el); if (tr) tr.href = `#/studio/${p.world}?try=${p.id}`;
  };
  el.addEventListener('click', (e) => {
    const v = e.target.closest('[data-v]') || e.target.closest('[data-alt]'); if (v) { setV(v.dataset.v || v.dataset.alt); return; }
    const q = e.target.closest('.pdp-buy [data-q]'); if (q) { qty = Math.max(1, Math.min(20, qty + +q.dataset.q)); $('#qty', el).textContent = qty; }
  });
  $('#add', el).onclick = () => { addToCart(p.id, vid, { qty }); pulseCart(); toast(`<b>${esc(p.name)}</b> ×${qty} añadido`, { action: 'Ver carrito', onAction: openCart }); };
  $('#fav', el).onclick = (e) => { const on = toggleFav(p.id); e.currentTarget.classList.toggle('on', on); e.currentTarget.innerHTML = icon(on ? 'heartFill' : 'heart'); toast(on ? 'Guardado en favoritos' : 'Eliminado de favoritos'); };
  scrollTo(0, 0);
}
