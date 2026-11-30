// QUICK SHOP — fast conventional store sharing catalogue, cart, favourites and builds with the Studio.
import { $, $$, esc, money } from '../core/util.js';
import { DB, isCompatible, has3D, categoryLabel } from '../core/data.js';
import { state, update } from '../core/store.js';
import { navigate } from '../core/router.js';
import { productCard, bindCardActions } from '../ui/components.js';
import { hydrateThumbs } from '../three/thumbs.js';
import { icon } from '../ui/icons.js';

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// light synonym expansion for Spanish queries against an English-named demo catalogue
const SYN = { luz: 'luces luz faro piloto', luces: 'luces luz faro piloto', faro: 'faro luz luces', movil: 'telefono smartphone', telefono: 'telefono smartphone movil', bici: 'bike bicicleta', moto: 'moto motocicleta', casco: 'casco cascos helmet', bolsa: 'bolsa bolsas bag maleta', candado: 'candado candados lock antirrobo', espejo: 'espejo espejos retrovisor mirror', bidon: 'bidon bidones bottle' };
const expand = (w) => (SYN[w] || w).split(' ');

export function renderShop(root, { query }) {
  const f = {
    q: query.q || '', world: query.world || 'all', cat: query.cat || '', sub: query.sub || '',
    min: +query.min || 0, max: +query.max || 0, brands: query.brands ? query.brands.split(',') : [],
    compat: query.compat || '', only3d: query.only3d === '1', sort: query.sort || 'rel', instock: query.instock === '1',
  };
  const brands = [...new Set(DB.products.map(p => p.brand))].sort();
  const maxPrice = Math.ceil(Math.max(...DB.products.map(p => p.price)) / 10) * 10;
  root.innerHTML = `<section class="page shop">
    <header class="page-head"><h1 class="display sm">Quick Shop</h1><p class="muted">Compra directa. Si el producto tiene modelo 3D, pruébalo en tu vehículo con un clic.</p>
      <div class="search" role="combobox" aria-expanded="false" aria-owns="ac-list" aria-haspopup="listbox">
        ${icon('search')}<input id="q" type="search" placeholder="Buscar luces, soportes, bolsas, cascos…" value="${esc(f.q)}" autocomplete="off" aria-autocomplete="list" aria-controls="ac-list" aria-label="Buscar productos">
        <ul id="ac-list" class="ac" role="listbox" hidden></ul>
      </div>
    </header>
    <div class="shop-grid">
      <aside class="filters" id="filters" aria-label="Filtros">
        <div class="filters-head"><b>Filtros</b><button class="link" id="f-reset">Limpiar</button><button class="icon-btn only-mobile" id="f-close" aria-label="Cerrar filtros">${icon('close')}</button></div>
        <div class="seg w3"><button data-w="all">Todo</button><button data-w="bike">${icon('bike')} Bike</button><button data-w="moto">${icon('moto')} Moto</button></div>
        <div class="fgroup"><h4>Categorías</h4><div id="f-cats"></div></div>
        <div class="fgroup"><h4>Precio</h4><div class="price-range"><label>Mín <input type="number" id="f-min" min="0" max="${maxPrice}" step="5" value="${f.min || ''}" placeholder="0"></label><label>Máx <input type="number" id="f-max" min="0" max="${maxPrice}" step="5" value="${f.max || ''}" placeholder="${maxPrice}"></label></div></div>
        <div class="fgroup"><h4>Marca <small>(ficticias)</small></h4>${brands.map(b => `<label class="chk"><input type="checkbox" value="${esc(b)}" data-brand ${f.brands.includes(b) ? 'checked' : ''}> ${esc(b)}</label>`).join('')}</div>
        <div class="fgroup"><h4>Compatible con</h4><select id="f-compat"><option value="">Cualquier vehículo</option>${DB.vehicles.filter(v => !v.imported).map(v => `<option value="${v.id}" ${f.compat === v.id ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select><p class="fine">Compatibilidad de demostración.</p></div>
        <div class="fgroup"><label class="chk"><input type="checkbox" id="f-3d" ${f.only3d ? 'checked' : ''}> Solo con prueba virtual 3D</label><label class="chk"><input type="checkbox" id="f-stock" ${f.instock ? 'checked' : ''}> Solo en stock (simulado)</label></div>
      </aside>
      <div class="results">
        <div class="results-bar"><span id="count"></span><div class="row gap"><button class="btn sm ghost only-mobile" id="f-open">${icon('menu')}<span>Filtros</span></button>
          <label class="sort">Ordenar <select id="sort"><option value="rel">Relevancia</option><option value="pa">Precio: menor a mayor</option><option value="pd">Precio: mayor a menor</option><option value="name">Nombre</option><option value="3d">Prueba 3D primero</option></select></label></div></div>
        <div id="featured"></div>
        <div class="grid" id="grid"></div>
      </div>
    </div>
  </section>`;
  const el = root.querySelector('.shop');
  bindCardActions(el);
  $('#sort', el).value = f.sort;

  const sync = () => {
    if (!el.isConnected || !location.hash.startsWith('#/shop')) return;
    const qs = new URLSearchParams();
    if (f.q) qs.set('q', f.q); if (f.world !== 'all') qs.set('world', f.world); if (f.cat) qs.set('cat', f.cat); if (f.sub) qs.set('sub', f.sub);
    if (f.min) qs.set('min', f.min); if (f.max) qs.set('max', f.max); if (f.brands.length) qs.set('brands', f.brands.join(','));
    if (f.compat) qs.set('compat', f.compat); if (f.only3d) qs.set('only3d', '1'); if (f.instock) qs.set('instock', '1'); if (f.sort !== 'rel') qs.set('sort', f.sort);
    history.replaceState(null, '', '#/shop' + (qs.toString() ? '?' + qs : ''));
  };

  const drawCats = () => {
    const worlds = f.world === 'all' ? ['bike', 'moto'] : [f.world];
    $('#f-cats', el).innerHTML = worlds.map(w => `${f.world === 'all' ? `<div class="fworld">${w === 'bike' ? 'Bike' : 'Moto'}</div>` : ''}${DB.categories[w].map(c => `<button class="fcat ${f.cat === w + ':' + c.id ? 'on' : ''}" data-cat="${w}:${c.id}">${icon(c.id)}${esc(c.label)}</button>
      ${f.cat === w + ':' + c.id ? `<div class="fsubs">${c.subs.map(s => `<button class="${f.sub === s ? 'on' : ''}" data-sub="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}`).join('')}`).join('');
    $$('[data-w]', el).forEach(b => b.classList.toggle('on', b.dataset.w === f.world));
  };

  const score = (p, q) => {
    if (!q) return 1;
    const hay = norm([p.name, p.brand, p.sub, categoryLabel(p.world, p.category), p.description, p.world === 'bike' ? 'bicicleta bike' : 'moto motocicleta', ...p.tags].join(' '));
    return norm(q).split(/\s+/).filter(Boolean).reduce((s, w) => { const alts = expand(w); return s + (alts.some(a => hay.includes(a)) ? (alts.some(a => norm(p.name).includes(a)) ? 3 : 1) : -100); }, 0);
  };
  const filtered = () => {
    let list = DB.products.map(p => ({ p, s: score(p, f.q) })).filter(x => x.s > 0).map(x => ({ ...x }));
    list = list.filter(({ p }) => (f.world === 'all' || p.world === f.world)
      && (!f.cat || p.world + ':' + p.category === f.cat) && (!f.sub || p.sub === f.sub)
      && (!f.min || p.price >= f.min) && (!f.max || p.price <= f.max)
      && (!f.brands.length || f.brands.includes(p.brand)) && (!f.compat || isCompatible(p, f.compat))
      && (!f.only3d || has3D(p)) && (!f.instock || p.stock > 0));
    const s = { rel: (a, b) => b.s - a.s || has3D(b.p) - has3D(a.p), pa: (a, b) => a.p.price - b.p.price, pd: (a, b) => b.p.price - a.p.price, name: (a, b) => a.p.name.localeCompare(b.p.name), '3d': (a, b) => has3D(b.p) - has3D(a.p) }[f.sort];
    return list.sort(s).map(x => x.p);
  };

  const draw = () => {
    drawCats();
    const list = filtered();
    const vid = f.compat || null;
    $('#count', el).textContent = `${list.length} producto${list.length === 1 ? '' : 's'}`;
    const isDefault = !f.q && !f.cat && !f.min && !f.max && !f.brands.length && !f.compat && !f.only3d && !f.instock;
    const feat = isDefault ? DB.products.filter(p => has3D(p) && (f.world === 'all' || p.world === f.world)).sort((a, b) => b.tags.length - a.tags.length).slice(0, 4) : [];
    $('#featured', el).innerHTML = feat.length ? `<h2 class="h-sec">Destacados · prueba en 3D</h2><div class="grid feat">${feat.map(p => productCard(p)).join('')}</div><h2 class="h-sec">Catálogo</h2>` : '';
    $('#grid', el).innerHTML = list.length ? list.map(p => productCard(p, { vehicleId: vid })).join('') : `<div class="empty"><p>Sin resultados con estos filtros.</p><button class="btn outline" id="f-reset2">Limpiar filtros</button></div>`;
    $('#f-reset2', el)?.addEventListener('click', reset);
    hydrateThumbs(el); sync();
  };
  const reset = () => { Object.assign(f, { q: '', world: 'all', cat: '', sub: '', min: 0, max: 0, brands: [], compat: '', only3d: false, instock: false, sort: 'rel' }); $('#q', el).value = ''; $('#f-min', el).value = ''; $('#f-max', el).value = ''; $$('[data-brand]', el).forEach(c => c.checked = false); $('#f-compat', el).value = ''; $('#f-3d', el).checked = false; $('#f-stock', el).checked = false; $('#sort', el).value = 'rel'; draw(); };

  el.addEventListener('click', (e) => {
    const w = e.target.closest('[data-w]'); if (w) { f.world = w.dataset.w; f.cat = ''; f.sub = ''; draw(); return; }
    const c = e.target.closest('[data-cat]'); if (c) { f.cat = f.cat === c.dataset.cat ? '' : c.dataset.cat; f.sub = ''; draw(); return; }
    const s = e.target.closest('[data-sub]'); if (s) { f.sub = f.sub === s.dataset.sub ? '' : s.dataset.sub; draw(); return; }
  });
  $('#f-reset', el).onclick = reset;
  $('#f-min', el).oninput = (e) => { f.min = +e.target.value || 0; draw(); };
  $('#f-max', el).oninput = (e) => { f.max = +e.target.value || 0; draw(); };
  $$('[data-brand]', el).forEach(c => c.onchange = () => { f.brands = $$('[data-brand]:checked', el).map(x => x.value); draw(); });
  $('#f-compat', el).onchange = (e) => { f.compat = e.target.value; draw(); };
  $('#f-3d', el).onchange = (e) => { f.only3d = e.target.checked; draw(); };
  $('#f-stock', el).onchange = (e) => { f.instock = e.target.checked; draw(); };
  $('#sort', el).onchange = (e) => { f.sort = e.target.value; draw(); };
  $('#f-open', el).onclick = () => $('#filters', el).classList.add('open');
  $('#f-close', el).onclick = () => $('#filters', el).classList.remove('open');

  // search + autocomplete
  const q = $('#q', el), ac = $('#ac-list', el); let sel = -1, deb;
  const suggest = () => {
    const v = q.value.trim(); f.q = v;
    clearTimeout(deb); deb = setTimeout(() => el.isConnected && draw(), 120);
    if (v.length < 2) { ac.hidden = true; q.parentElement.setAttribute('aria-expanded', 'false'); return; }
    const n = norm(v);
    const alts = expand(n);
    const prods = DB.products.map(p => ({ p, s: score(p, v) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).map(x => x.p).slice(0, 6);
    const cats = Object.entries(DB.categories).flatMap(([w, cs]) => cs.flatMap(c => c.subs.filter(s => alts.some(a => norm(s).includes(a))).map(s => ({ w, c, s })))).slice(0, 3);
    const items = [...cats.map(x => `<li role="option" data-acsub="${x.w}:${x.c.id}|${esc(x.s)}">${icon(x.c.id)}<span>${esc(x.s)}</span><small>${x.w === 'bike' ? 'Bike' : 'Moto'} · categoría</small></li>`), ...prods.map(p => `<li role="option" data-acp="${p.id}">${icon(p.category)}<span>${hl(p.name, v)}</span><small>${esc(p.brand)} · ${money(p.price)}</small></li>`)];
    ac.innerHTML = items.join('') || '<li class="muted">Sin sugerencias</li>'; ac.hidden = false; sel = -1;
    q.parentElement.setAttribute('aria-expanded', 'true');
  };
  const hl = (s, v) => { const i = norm(s).indexOf(norm(v)); return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + v.length)) + '</mark>' + esc(s.slice(i + v.length)); };
  q.addEventListener('input', suggest);
  q.addEventListener('keydown', (e) => {
    const opts = $$('[role=option]', ac);
    if (e.key === 'ArrowDown') { sel = Math.min(opts.length - 1, sel + 1); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); }
    else if (e.key === 'Enter') { if (sel >= 0 && opts[sel]) { opts[sel].click(); e.preventDefault(); } else { ac.hidden = true; draw(); } return; }
    else if (e.key === 'Escape') { ac.hidden = true; return; } else return;
    opts.forEach((o, i) => o.classList.toggle('sel', i === sel)); e.preventDefault();
  });
  ac.addEventListener('mousedown', (e) => {
    const p = e.target.closest('[data-acp]'); if (p) { e.preventDefault(); navigate('/product/' + p.dataset.acp); return; }
    const s = e.target.closest('[data-acsub]'); if (s) { e.preventDefault(); const [cat, sub] = s.dataset.acsub.split('|'); f.cat = cat; f.sub = sub; f.world = cat.split(':')[0]; f.q = ''; q.value = ''; ac.hidden = true; draw(); }
  });
  q.addEventListener('blur', () => setTimeout(() => ac.hidden = true, 150));
  draw();
  return () => { };
}
