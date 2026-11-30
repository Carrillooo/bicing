// P1 / P2 pages: Smart Build, Ready to Ride, My Garage, Compare Lab, Wishlist, Checkout, Order Tracking.
import { $, $$, esc, money, download, copyText } from '../core/util.js';
import { DB, product, vehicle, isCompatible, has3D, categoryLabel, variantOf, stockLabel } from '../core/data.js';
import { state, update, getBuild } from '../core/store.js';
import { navigate } from '../core/router.js';
import { addToCart, addMany, totals, clearCart } from '../commerce/cart.js';
import { buildTotal, renameCar, duplicateCar, deleteCar, importCar, createOrder, orderStage, ORDER_STAGES, advanceOrder, toggleFav } from '../commerce/lists.js';
import { smartBuild, GOALS, recommend } from '../commerce/recommend.js';
import { productCard, bindCardActions, thumbHTML, toast, confirmDialog, modal, pulseCart, openCart } from '../ui/components.js';
import { hydrateThumbs } from '../three/thumbs.js';
import { icon } from '../ui/icons.js';
import { COMMERCE } from '../config/brand.js';
import { shareURL } from './studio.js';

// Put a list of products on a vehicle's build (resolving slot conflicts: later wins), then open the studio.
export function installIntoBuild(vehicleId, items, { replace = false, open = true } = {}) {
  const b = getBuild(vehicleId);
  update('builds', () => {
    let acc = replace ? [] : [...b.accessories];
    const add = (productId, variantId) => {
      const p = product(productId); if (!p || !has3D(p) || !isCompatible(p, vehicleId)) return;
      acc = acc.filter(a => a.productId !== productId && !(p.slot && product(a.productId)?.slot === p.slot));
      acc.push({ productId, variantId: variantId || p.variants[0].id });
    };
    items.forEach(i => { (product(i.productId)?.requires || []).forEach(r => { if (!acc.some(a => a.productId === r) && !items.some(x => x.productId === r)) add(r); }); add(i.productId, i.variantId); });
    b.accessories = acc;
  });
  update('prefs', s => { s.activeVehicle[vehicle(vehicleId).world] = vehicleId; s.world = vehicle(vehicleId).world; });
  if (open) navigate('/studio/' + vehicle(vehicleId).world);
}

const worldSeg = (world, base) => `<div class="seg"><a href="#${base}?world=bike" class="${world === 'bike' ? 'on' : ''}">${icon('bike')} Bike</a><a href="#${base}?world=moto" class="${world === 'moto' ? 'on' : ''}">${icon('moto')} Moto</a></div>`;

// ── SMART BUILD
export function renderSmartBuild(root, { query }) {
  const world = query.world === 'moto' ? 'moto' : query.world === 'bike' ? 'bike' : state.world;
  const vs = DB.vehicles.filter(v => v.world === world && !v.imported);
  const uses = world === 'bike' ? [['urbano', 'Ciudad'], ['carretera', 'Carretera'], ['montaña', 'Montaña']] : [['urbano', 'Ciudad'], ['viaje', 'Viaje'], ['montaña', 'Off-road'], ['circuito', 'Circuito']];
  const st = { vehicleId: state.activeVehicle[world], budget: state.budget || (world === 'bike' ? 200 : 600), use: uses[0][0], level: 1, goals: ['seguridad'] };
  if (!vs.some(v => v.id === st.vehicleId)) st.vehicleId = vs[0].id;
  root.innerHTML = `<section class="page smart">
    <header class="page-head"><h1 class="display sm">Smart Build</h1><p class="muted">Cinco preguntas. Reglas locales de compatibilidad y presupuesto, sin inteligencia artificial externa.</p>${worldSeg(world, '/smart-build')}</header>
    <div class="smart-grid">
      <form class="wizard" id="wiz">
        <fieldset><legend><b>1</b> ¿Qué vehículo tienes?</legend><div class="opts">${vs.map(v => `<label class="opt"><input type="radio" name="veh" value="${v.id}" ${v.id === st.vehicleId ? 'checked' : ''}><span>${esc(v.name)}<small>${esc(v.type)}${v.standIn ? ' · modelo 3D pendiente' : ''}</small></span></label>`).join('')}</div></fieldset>
        <fieldset><legend><b>2</b> Presupuesto máximo</legend><div class="budget"><input type="range" name="budget" min="${world === 'bike' ? 30 : 80}" max="${world === 'bike' ? 700 : 2000}" step="10" value="${st.budget}" aria-label="Presupuesto"><output id="bout">${money(st.budget)}</output></div></fieldset>
        <fieldset><legend><b>3</b> ¿Qué uso le das?</legend><div class="opts row">${uses.map(([id, l], i) => `<label class="opt pill"><input type="radio" name="use" value="${id}" ${i ? '' : 'checked'}><span>${l}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend><b>4</b> Nivel de experiencia</legend><div class="opts row">${[[1, 'Inicial'], [2, 'Intermedio'], [3, 'Experto']].map(([v, l], i) => `<label class="opt pill"><input type="radio" name="level" value="${v}" ${i ? '' : 'checked'}><span>${l}</span></label>`).join('')}</div></fieldset>
        <fieldset><legend><b>5</b> ¿Qué quieres resolver?</legend><div class="opts grid4">${GOALS.map(g => `<label class="opt pill"><input type="checkbox" name="goals" value="${g.id}" ${st.goals.includes(g.id) ? 'checked' : ''}><span>${g.label}</span></label>`).join('')}</div></fieldset>
      </form>
      <div class="builds" id="builds" aria-live="polite"></div>
    </div>
  </section>`;
  const el = root.querySelector('.smart');
  const form = $('#wiz', el);
  const run = () => {
    const fd = new FormData(form);
    st.vehicleId = fd.get('veh'); st.budget = +fd.get('budget'); st.use = fd.get('use'); st.level = +fd.get('level'); st.goals = fd.getAll('goals');
    $('#bout', el).textContent = money(st.budget);
    update('signals', s => { s.budget = st.budget; });
    const res = smartBuild(st);
    const box = $('#builds', el);
    if (!st.goals.length) { box.innerHTML = '<div class="empty"><p>Elige al menos un objetivo.</p></div>'; return; }
    if (!res.length) { box.innerHTML = '<div class="empty"><p>Con este presupuesto no hay combinaciones compatibles. Prueba a subirlo.</p></div>'; return; }
    box.innerHTML = res.map((b, i) => `<article class="build-card ${b.id}" data-i="${i}">
      <header><h2>${b.name}</h2><div class="price lg">${money(b.total)}</div></header>
      <p class="muted">${b.pitch}</p>
      <div class="meter" aria-label="Uso del presupuesto"><i style="width:${Math.min(100, b.total / st.budget * 100)}%"></i></div>
      <div class="fine">Presupuesto restante: <b>${money(b.remaining)}</b> · Compatibilidad verificada con ${esc(vehicle(st.vehicleId).name)} (demo)</div>
      <ul class="bitems">${b.items.map(p => `<li>${thumbHTML(p, null, 'xs')}<span>${esc(p.name)}<small>${esc(p.brand)} · ${has3D(p) ? '3D' : 'sin 3D'}</small></span><b>${money(p.price)}</b></li>`).join('')}</ul>
      <ul class="why">${b.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
      <div class="row gap wrap"><button class="btn solid" data-install="${i}">${icon('eye')}<span>Instalar todo y ver en 3D</span></button><button class="btn outline" data-cartall="${i}">${icon('cart')}<span>Añadir todo</span></button></div>
    </article>`).join('');
    hydrateThumbs(box);
    box.onclick = (e) => {
      const ins = e.target.closest('[data-install]'); if (ins) { const b = res[+ins.dataset.install]; installIntoBuild(st.vehicleId, b.items.map(p => ({ productId: p.id })), { replace: true }); toast(`${b.name} instalada en el estudio`); return; }
      const ca = e.target.closest('[data-cartall]'); if (ca) { const b = res[+ca.dataset.cartall]; const r = addMany(b.items.map(p => ({ productId: p.id, variantId: p.variants[0].id })), { source: 'smart' }); pulseCart(); toast(`${r.added} añadidos al carrito${r.skipped ? ` · ${r.skipped} ya estaban` : ''}`, { action: 'Ver carrito', onAction: openCart }); }
    };
  };
  form.addEventListener('input', run);
  run();
}

// ── READY TO RIDE (packs)
export function renderPacks(root, { query }) {
  const world = query.world === 'moto' ? 'moto' : query.world === 'bike' ? 'bike' : state.world;
  const vid = state.activeVehicle[world];
  const packs = DB.packs.filter(p => p.world === world);
  root.innerHTML = `<section class="page packs">
    <header class="page-head"><h1 class="display sm">Ready to Ride</h1><p class="muted">Packs pensados por uso. Puedes quitar productos antes de comprar. El ahorro del pack es <b>simulado</b> para esta demo.</p>${worldSeg(world, '/packs')}</header>
    <div class="pack-list">${packs.map(pk => {
      const items = pk.items.map(product).filter(Boolean);
      return `<article class="pack" data-pack="${pk.id}">
        <div class="pack-visual">${items.slice(0, 4).map(p => thumbHTML(p, null, 'sm')).join('')}</div>
        <div class="pack-body"><h2>${esc(pk.name)}</h2><p class="muted">${esc(pk.pitch)}</p>
          <ul class="pack-items">${items.map(p => `<li><label class="chk"><input type="checkbox" data-it="${p.id}" checked> ${esc(p.name)}</label><span class="muted small">${has3D(p) ? '3D' : 'sin 3D'} · ${isCompatible(p, vid) ? 'compatible (demo)' : 'no compatible'}</span><b>${money(p.price)}</b></li>`).join('')}</ul>
          <div class="pack-sum"></div>
          <div class="row gap wrap"><button class="btn solid" data-padd>${icon('cart')}<span>Añadir pack</span></button><button class="btn outline" data-pinstall>${icon('eye')}<span>Instalar y ver en 3D</span></button></div>
        </div></article>`;
    }).join('')}</div>
  </section>`;
  const el = root.querySelector('.packs');
  hydrateThumbs(el);
  const sel = (card) => $$('[data-it]:checked', card).map(c => product(c.dataset.it));
  const sum = (card) => {
    const pk = DB.packs.find(p => p.id === card.dataset.pack), items = sel(card);
    const ind = items.reduce((s, p) => s + p.price, 0), save = ind * pk.discountPct / 100;
    $('.pack-sum', card).innerHTML = `<div><span>Precio individual</span><s>${money(ind)}</s></div><div><span>Precio del pack</span><b class="price lg">${money(ind - save)}</b></div><div class="save">Ahorro simulado (−${pk.discountPct} %): ${money(save)}</div>`;
  };
  $$('.pack', el).forEach(sum);
  el.addEventListener('change', (e) => { const c = e.target.closest('.pack'); if (c) sum(c); });
  el.addEventListener('click', (e) => {
    const card = e.target.closest('.pack'); if (!card) return;
    const pk = DB.packs.find(p => p.id === card.dataset.pack), items = sel(card);
    if (!items.length) return toast('Selecciona al menos un producto.');
    if (e.target.closest('[data-padd]')) { items.forEach(p => addToCart(p.id, p.variants[0].id, { pack: pk.id, packPct: pk.discountPct, noDuplicate: true, source: 'pack' })); pulseCart(); toast(`Pack <b>${esc(pk.name)}</b> en el carrito (ahorro simulado aplicado)`, { action: 'Ver carrito', onAction: openCart }); }
    if (e.target.closest('[data-pinstall]')) { const inst = items.filter(p => has3D(p) && isCompatible(p, vid)); installIntoBuild(vid, inst.map(p => ({ productId: p.id })), { replace: false }); toast(`${inst.length} productos del pack instalados${items.length - inst.length ? ` · ${items.length - inst.length} sin prueba 3D` : ''}`); }
  });
}

// ── MY GARAGE
export function renderGarage(root) {
  const draw = () => {
    const cars = state.garage;
    root.innerHTML = `<section class="page garage">
      <header class="page-head"><h1 class="display sm">My Garage</h1><p class="muted">Tus configuraciones guardadas en este navegador (LocalStorage). Sin cuentas todavía.</p>
        <div class="row gap wrap"><a class="btn outline" href="#/studio/bike">${icon('bike')} Nueva bici</a><a class="btn outline" href="#/studio/moto">${icon('moto')} Nueva moto</a><label class="btn ghost">${icon('upload')}<span>Importar JSON</span><input type="file" accept="application/json,.json" id="imp" hidden></label></div></header>
      ${cars.length ? `<div class="bays">${cars.map(c => {
        const v = vehicle(c.vehicleId); const tot = buildTotal(c);
        return `<article class="bay" data-id="${c.id}">
          <div class="bay-plate"><span class="bay-world">${v?.world === 'moto' ? icon('moto') : icon('bike')}</span><input class="bay-name" value="${esc(c.name)}" aria-label="Nombre" maxlength="40"></div>
          <div class="bay-veh">${esc(v?.name || c.vehicleId)} <span class="muted">· ${esc(v?.type || '')}</span></div>
          <div class="bay-paint">${Object.entries(c.paint || {}).map(([z, p]) => `<i class="dot" style="--c:${p.color}" title="${esc(z)}"></i>`).join('') || '<span class="muted small">Color original</span>'}</div>
          <div class="bay-acc">${(c.accessories || []).map(a => product(a.productId)).filter(Boolean).map(p => thumbHTML(p, null, 'xs')).join('') || '<span class="muted small">Sin accesorios</span>'}</div>
          <div class="bay-total"><span>${(c.accessories || []).length} accesorios</span><b>${money(tot)}</b></div>
          <div class="bay-actions">
            <a class="btn sm solid" href="#/studio/${v?.world || 'bike'}?garage=${c.id}">${icon('eye')}<span>Editar</span></a>
            <button class="btn sm outline" data-cart>${icon('cart')}<span>Todo al carrito</span></button>
            <button class="icon-btn" data-dup title="Duplicar">${icon('copy')}</button>
            <button class="icon-btn" data-share title="Compartir enlace">${icon('share')}</button>
            <button class="icon-btn" data-export title="Exportar JSON">${icon('download')}</button>
            <button class="icon-btn" data-del title="Eliminar">${icon('trash')}</button>
          </div></article>`;
      }).join('')}</div>` : `<div class="empty big"><p>Tu garaje está vacío. Configura un vehículo y pulsa “Guardar en garaje”.</p></div>`}
    </section>`;
    hydrateThumbs(root);
    $('#imp', root).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { importCar(JSON.parse(await f.text())); toast('Configuración importada'); draw(); } catch (err) { toast(err.message || 'Archivo no válido', { tone: 'warn' }); } };
  };
  draw();
  root.onchange = (e) => { const n = e.target.closest('.bay-name'); if (n) { renameCar(n.closest('.bay').dataset.id, n.value.trim() || 'Sin nombre'); toast('Nombre actualizado'); } };
  root.onclick = async (e) => {
    const bay = e.target.closest('.bay'); if (!bay) return;
    const c = state.garage.find(x => x.id === bay.dataset.id);
    if (e.target.closest('[data-cart]')) { const r = addMany(c.accessories, { source: 'garage' }); pulseCart(); toast(`${r.added} añadidos${r.skipped ? ` · ${r.skipped} ya estaban` : ''}`, { action: 'Ver carrito', onAction: openCart }); }
    if (e.target.closest('[data-dup]')) { duplicateCar(c.id); draw(); }
    if (e.target.closest('[data-del]')) { if (await confirmDialog({ title: 'Eliminar vehículo', body: `¿Eliminar <b>${esc(c.name)}</b> del garaje?`, ok: 'Eliminar' })) { deleteCar(c.id); draw(); } }
    if (e.target.closest('[data-export]')) download(`ride-studio-${c.name.replace(/\W+/g, '-').toLowerCase()}.json`, JSON.stringify({ app: 'RIDE STUDIO', version: 1, ...c }, null, 2));
    if (e.target.closest('[data-share]')) { const url = shareURL(c.vehicleId, c); toast(await copyText(url) ? 'Enlace copiado al portapapeles' : url); }
  };
}

// ── COMPARE LAB
export function renderCompare(root, { query }) {
  const world = query.world === 'moto' ? 'moto' : query.world === 'bike' ? 'bike' : state.world;
  const cats = DB.categories[world];
  let cat = query.cat || cats[0].id;
  let picked = (query.ids || '').split(',').filter(id => product(id)?.category === cat).slice(0, 3);
  const vid = state.activeVehicle[world];
  const draw = () => {
    const pool = DB.products.filter(p => p.world === world && p.category === cat);
    if (!picked.length) picked = pool.slice(0, Math.min(3, pool.length)).map(p => p.id);
    const items = picked.map(product);
    const specKeys = [...new Set(items.flatMap(p => Object.keys(p.specs)))];
    root.innerHTML = `<section class="page compare">
      <header class="page-head"><h1 class="display sm">Compare Lab</h1><p class="muted">Hasta tres productos de la misma categoría. Datos ficticios de demostración: no inventamos especificaciones de productos reales.</p>${worldSeg(world, '/compare')}</header>
      <div class="cmp-cats">${cats.map(c => `<button data-c="${c.id}" class="${c.id === cat ? 'on' : ''}">${icon(c.id)}${esc(c.label)}</button>`).join('')}</div>
      <div class="cmp-pick">${pool.map(p => `<label class="chk"><input type="checkbox" data-p="${p.id}" ${picked.includes(p.id) ? 'checked' : ''} ${!picked.includes(p.id) && picked.length >= 3 ? 'disabled' : ''}> ${esc(p.name)}</label>`).join('')}</div>
      ${items.length ? `<div class="cmp-table" style="--n:${items.length}">
        <div class="cmp-row head"><div></div>${items.map(p => `<div class="cmp-cell">${thumbHTML(p, null, 'md')}<a href="#/product/${p.id}"><b>${esc(p.name)}</b></a><span class="muted small">${esc(p.brand)}</span></div>`).join('')}</div>
        ${row('Precio', items.map(p => `<b>${money(p.price)}</b>`))}
        ${specKeys.map(k => row(k, items.map(p => esc(p.specs[k] ?? '—')))).join('')}
        ${row('Compatibilidad (demo)', items.map(p => isCompatible(p, vid) ? `${icon('check')} ${esc(vehicle(vid).name)}` : 'No compatible'))}
        ${row('Variantes', items.map(p => p.variants.map(v => `<i class="dot" style="--c:${v.color}" title="${esc(v.label)}"></i>`).join('')))}
        ${row('Prueba 3D', items.map(p => has3D(p) ? 'Sí (provisional)' : 'No'))}
        ${row('Disponibilidad', items.map(p => stockLabel(p.stock)))}
        ${row('Ventajas', items.map(p => (p.pros || []).map(esc).join('<br>') || '—'))}
        ${row('Limitaciones', items.map(p => (p.cons || []).map(esc).join('<br>') || '—'))}
        <div class="cmp-row"><div></div>${items.map(p => `<div class="cmp-cell actions"><button class="btn sm solid" data-add="${p.id}">${icon('cart')}<span>Añadir</span></button>${has3D(p) ? `<a class="btn sm outline" href="#/studio/${world}?try=${p.id}">Ver en mi vehículo</a>` : ''}</div>`).join('')}</div>
      </div>` : '<p class="muted">No hay productos en esta categoría.</p>'}
      ${items.filter(has3D).length >= 2 ? `<div class="cmp-3d"><b>Alternar sobre el vehículo:</b> ${items.filter(has3D).map(p => `<a class="btn sm ghost" href="#/studio/${world}?try=${p.id}">${esc(p.name)}</a>`).join('')}<span class="fine">Si comparten posición, el estudio te ofrecerá un comparador A/B.</span></div>` : ''}
    </section>`;
    hydrateThumbs(root); bindCardActions(root.querySelector('.compare'));
  };
  const row = (label, cells) => `<div class="cmp-row"><div class="cmp-label">${esc(label)}</div>${cells.map(c => `<div class="cmp-cell">${c}</div>`).join('')}</div>`;
  root.onclick = (e) => { const c = e.target.closest('[data-c]'); if (c) { cat = c.dataset.c; picked = []; draw(); } };
  root.onchange = (e) => { const p = e.target.closest('[data-p]'); if (p) { picked = p.checked ? [...picked, p.dataset.p].slice(0, 3) : picked.filter(x => x !== p.dataset.p); if (!picked.length) { p.checked = true; picked = [p.dataset.p]; } draw(); } };
  draw();
}

// ── WISHLIST
export function renderWishlist(root) {
  const items = state.wishlist.map(product).filter(Boolean);
  const vid = state.activeVehicle[state.world];
  const recs = recommend({ vehicleId: vid, limit: 4 });
  root.innerHTML = `<section class="page wishlist"><header class="page-head"><h1 class="display sm">Favoritos</h1><p class="muted">${items.length} guardados en este navegador.</p>${items.length ? `<button class="btn outline" id="all">${icon('cart')}<span>Añadir todos al carrito</span></button>` : ''}</header>
    ${items.length ? `<div class="grid">${items.map(p => productCard(p)).join('')}</div>` : '<div class="empty big"><p>Aún no tienes favoritos. Pulsa el corazón en cualquier producto.</p><a class="btn outline" href="#/shop">Ir a Quick Shop</a></div>'}
    ${recs.length ? `<h2 class="h-sec">Recomendado para ${esc(vehicle(vid).name)}</h2><div class="grid">${recs.map(r => productCard(r.p)).join('')}</div>` : ''}</section>`;
  const el = root.querySelector('.wishlist'); bindCardActions(el); hydrateThumbs(el);
  $('#all', el)?.addEventListener('click', () => { const r = addMany(items.map(p => ({ productId: p.id, variantId: p.variants[0].id })), { source: 'wishlist' }); pulseCart(); toast(`${r.added} añadidos${r.skipped ? ` · ${r.skipped} ya estaban` : ''}`, { action: 'Ver carrito', onAction: openCart }); });
  el.addEventListener('click', (e) => { if (e.target.closest('[data-fav]')) setTimeout(() => renderWishlist(root), 50); });
}

// ── CHECKOUT (simulation only — no payment data collected)
export function renderCheckout(root) {
  const items = state.cart.items;
  if (!items.length) { root.innerHTML = `<section class="page"><div class="empty big"><h1 class="display sm">Checkout</h1><p>Tu carrito está vacío.</p><a class="btn outline" href="#/shop">Ir a Quick Shop</a></div></section>`; return; }
  let ship = 'standard';
  root.innerHTML = `<section class="page checkout">
    <header class="page-head"><h1 class="display sm">Checkout</h1><div class="sim-banner">${icon('info')} Simulación de compra. No introduzcas datos reales: no se procesan pagos ni se envía nada.</div></header>
    <div class="co-grid">
      <form id="co" class="co-form" novalidate>
        <fieldset><legend>1 · Contacto (demo)</legend><div class="two"><label class="fld"><span>Nombre</span><input name="name" required value="Cliente Demo"></label><label class="fld"><span>Email</span><input name="email" type="email" required value="demo@ridestudio.test"></label></div></fieldset>
        <fieldset><legend>2 · Dirección de envío (demo)</legend><label class="fld"><span>Dirección</span><input name="street" required value="Calle Ejemplo 1"></label><div class="three"><label class="fld"><span>Ciudad</span><input name="city" required value="Madrid"></label><label class="fld"><span>C.P.</span><input name="zip" required value="28001" pattern="\\d{5}"></label><label class="fld"><span>País</span><input name="country" value="España"></label></div></fieldset>
        <fieldset><legend>3 · Método de envío</legend>${COMMERCE.shippingMethods.map((m, i) => `<label class="opt line"><input type="radio" name="ship" value="${m.id}" ${i ? '' : 'checked'}><span>${esc(m.label)}</span><b>${m.price ? money(m.price) : 'Gratis'}</b></label>`).join('')}</fieldset>
        <fieldset><legend>4 · Pago (simulado)</legend>${[['card', 'Tarjeta — simulada, sin datos'], ['wallet', 'Monedero digital — simulado'], ['transfer', 'Transferencia — simulada']].map(([id, l], i) => `<label class="opt line"><input type="radio" name="pay" value="${id}" ${i ? '' : 'checked'}><span>${l}</span></label>`).join('')}<p class="fine">Nunca pedimos números de tarjeta en este prototipo.</p></fieldset>
        <button class="btn solid lg block">Confirmar pedido de prueba</button>
      </form>
      <aside class="co-sum" id="sum"></aside>
    </div></section>`;
  const el = root.querySelector('.checkout');
  const drawSum = () => {
    const tt = totals(ship);
    $('#sum', el).innerHTML = `<h3>Resumen</h3><ul class="co-items">${items.map(i => { const p = product(i.productId); return `<li>${thumbHTML(p, i.variantId, 'xs')}<span>${esc(p.name)}<small>${esc(variantOf(p, i.variantId).label)} · ×${i.qty}</small></span><b>${money(p.price * i.qty)}</b></li>`; }).join('')}</ul>
      <dl class="sum"><dt>Subtotal</dt><dd>${money(tt.subtotal)}</dd>${tt.packSaving ? `<dt>Ahorro packs (simulado)</dt><dd class="save">−${money(tt.packSaving)}</dd>` : ''}${tt.promoSaving ? `<dt>Código ${esc(state.cart.promo)}</dt><dd class="save">−${money(tt.promoSaving)}</dd>` : ''}<dt>Envío</dt><dd>${tt.shipping ? money(tt.shipping) : 'Gratis'}</dd><dt class="tot">Total</dt><dd class="tot">${money(tt.total)}</dd></dl><p class="fine">IVA incluido (informativo).</p>`;
    hydrateThumbs($('#sum', el));
  };
  drawSum();
  const form = $('#co', el);
  form.addEventListener('change', (e) => { if (e.target.name === 'ship') { ship = e.target.value; drawSum(); } });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const fd = new FormData(form);
    const order = createOrder({ items, totals: totals(ship), contact: { name: fd.get('name'), email: fd.get('email') }, address: { street: fd.get('street'), city: fd.get('city'), zip: fd.get('zip'), country: fd.get('country') }, shipping: ship, payment: fd.get('pay') });
    clearCart();
    navigate('/tracking/' + order.id);
    toast('Pedido de prueba confirmado (simulación)');
  });
}

// ── ORDER TRACKING (simulated)
export function renderTracking(root, { params }) {
  const orders = state.orders;
  const o = params.id ? orders.find(x => x.id === params.id) : orders[0];
  if (!o) { root.innerHTML = `<section class="page"><div class="empty big"><h1 class="display sm">Seguimiento</h1><p>No hay pedidos de prueba todavía.</p><a class="btn outline" href="#/shop">Ir a Quick Shop</a></div></section>`; return; }
  const draw = () => {
    const stg = orderStage(o);
    root.innerHTML = `<section class="page tracking">
      <header class="page-head"><h1 class="display sm">Pedido ${esc(o.id)}</h1><div class="sim-banner">${icon('info')} Pedido simulado. El estado avanza automáticamente cada 45 s para la demostración.</div></header>
      <ol class="track">${ORDER_STAGES.map((s, i) => `<li class="${i < stg ? 'done' : i === stg ? 'now' : ''}"><span class="tdot">${i < stg ? icon('check') : i + 1}</span><b>${s}</b><small>${i <= stg ? new Date(o.createdAt + i * 45000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '—'}</small></li>`).join('')}</ol>
      <div class="row gap wrap">${stg < ORDER_STAGES.length - 1 ? '<button class="btn outline" id="adv">Avanzar simulación</button>' : ''}<a class="btn ghost" href="#/shop">Seguir comprando</a></div>
      <div class="co-grid"><div><h3>Productos</h3><ul class="co-items">${o.items.map(i => { const p = product(i.productId); return p ? `<li>${thumbHTML(p, i.variantId, 'xs')}<span>${esc(p.name)}<small>×${i.qty}</small></span><b>${money(p.price * i.qty)}</b></li>` : ''; }).join('')}</ul></div>
        <div><h3>Envío</h3><p>${esc(o.address.street)}, ${esc(o.address.zip)} ${esc(o.address.city)}</p><p class="muted">${esc(COMMERCE.shippingMethods.find(m => m.id === o.shipping)?.label || '')}</p><h3>Total</h3><p class="price lg">${money(o.totals.total)}</p></div></div>
      ${orders.length > 1 ? `<h3>Otros pedidos de prueba</h3><ul class="plain">${orders.filter(x => x !== o).map(x => `<li><a href="#/tracking/${x.id}">${x.id}</a> · ${new Date(x.createdAt).toLocaleString('es-ES')}</li>`).join('')}</ul>` : ''}
    </section>`;
    hydrateThumbs(root);
    $('#adv', root)?.addEventListener('click', () => { advanceOrder(o.id); Object.assign(o, state.orders.find(x => x.id === o.id)); draw(); });
  };
  draw();
  const timer = setInterval(() => { if (!root.querySelector('.tracking')) return clearInterval(timer); draw(); }, 5000);
  return () => clearInterval(timer);
}
