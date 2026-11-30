// BIKE STUDIO / MOTO STUDIO / NIGHT LAB — configurator UI on top of the shared 3D stage.
import { $, $$, esc, h, money, encodeCfg, decodeCfg, copyText, download, clamp } from '../core/util.js';
import { DB, product, vehicle, isCompatible, variantOf, has3D, categoryLabel, stockLabel } from '../core/data.js';
import { state, update, getBuild, prefersReducedMotion } from '../core/store.js';
import { navigate } from '../core/router.js';
import { stage } from '../three/stage.js';
import { E, setViewCenter } from '../three/engine.js';
import { VIEWS } from '../three/studio.js';
import { ENVIRONMENTS } from '../three/environments.js';
import { PAINTS, FINISHES } from '../three/materials.js';
import { getVehicle, dropVehicle } from '../three/vehicles.js';
import { icon } from '../ui/icons.js';
import { toast, modal, confirmDialog, thumbHTML, openCart, pulseCart } from '../ui/components.js';
import { hydrateThumbs } from '../three/thumbs.js';
import { addMany, addToCart, inCart } from '../commerce/cart.js';
import { saveToGarage, isFav, toggleFav, trackView } from '../commerce/lists.js';
import { recommend, contextualFor } from '../commerce/recommend.js';
import { PALETTE, BRAND } from '../config/brand.js';
import { t } from '../i18n/index.js';
import { gsap } from '../core/gsap.js';
import { sfx } from '../ui/sound.js';

// Hotspot → which products are relevant there (anchors + extra ids)
const HOTSPOT_MAP = {
  bike: {
    handlebar: { anchors: ['handlebar', 'bar-left', 'bar-right', 'gear'] },
    head: { lights: ['front'] },
    saddle: { anchors: ['saddle', 'seatpost'], exclude: ['rear'] },
    toptube: { anchors: ['toptube', 'seattube'] },
    downtube: { anchors: ['downtube'] },
    fork: { ids: ['b-fender-clip', 'b-front-400', 'b-front-1200'] },
    frontwheel: { ids: ['b-fender-clip', 'b-pump-mini', 'b-tool-16'] },
    pedals: { anchors: ['pedals'] },
    rear: { anchors: ['rear'], lights: ['rear'] },
  },
  moto: {
    handlebar: { anchors: ['handlebar', 'bar-left', 'bar-right', 'gear'] },
    mirrors: { anchors: ['mirrors'] },
    headlight: { anchors: ['headlight', 'forklow'] },
    screen: { anchors: ['screen'] },
    body: { anchors: ['body', 'tank'] },
    seat: { anchors: ['seat', 'tank'], ids: ['m-tailbag-20'] },
    frontwheel: { anchors: ['disc'], ids: ['m-cover'] },
    rear: { anchors: ['rear', 'sides'] },
    protection: { anchors: ['protection', 'body'], ids: ['m-handguards'] },
  },
};

let S = null; // view state

export async function renderStudio(root, { params, query }) {
  const night = params.mode === 'night';
  const world = params.world === 'moto' ? 'moto' : params.world === 'bike' ? 'bike' : state.world;
  update('prefs', s => { s.world = world; });
  let vehicleId = state.activeVehicle[world];
  // shared configuration link
  if (query.cfg) {
    const cfg = decodeCfg(query.cfg);
    if (cfg && vehicle(cfg.v)) {
      vehicleId = cfg.v;
      update('builds', s => { s.builds[cfg.v] = { paint: cfg.p || {}, accessories: (cfg.a || []).filter(([id]) => product(id)).map(([productId, variantId]) => ({ productId, variantId })), env: cfg.e || 'studio' }; s.activeVehicle[vehicle(cfg.v).world] = cfg.v; });
      toast('Configuración compartida cargada');
    }
  }
  if (query.garage) {
    const g = state.garage.find(x => x.id === query.garage);
    if (g) { vehicleId = g.vehicleId; update('builds', s => { s.builds[g.vehicleId] = { paint: structuredClone(g.paint), accessories: structuredClone(g.accessories), env: g.env || 'studio' }; s.activeVehicle[vehicle(g.vehicleId).world] = g.vehicleId; }); }
  }
  const accent = world === 'bike' ? PALETTE.accentBike : PALETTE.accentMoto;
  document.documentElement.style.setProperty('--accent', accent);

  S = { world, vehicleId, night, rig: null, zone: null, hotspot: null, filterCat: 'all', ab: null, split: null, xray: false, driver: false, showHotspots: true, garageId: query.garage || null };
  const build = getBuild(vehicleId);
  if (night) build.env = 'night';
  else if (build.env === 'night') build.env = 'studio'; // Night Lab scene is not a default backdrop

  root.innerHTML = layout(world, night);
  updateViewCenter(false);
  const el = root.querySelector('.studio');
  el.classList.add('pre');

  const reveal = () => { el.classList.remove('pre'); el.classList.add('in'); $('#skip-intro')?.remove(); if (window.gsap) gsap.globalTimeline.timeScale(1); };
  const pending = window.__pendingTransition; window.__pendingTransition = null;
  if (pending) {
    const skip = h(`<button id="skip-intro" class="btn ghost skip">${t('intro.skip')} ${icon('chevron')}</button>`);
    document.body.appendChild(skip);
    skip.onclick = () => { if (window.gsap) gsap.globalTimeline.timeScale(8); skip.remove(); };
  }
  setLoading(el, true);
  const rig = await stage.enterStudio(vehicleId, { fromWorld: pending, onReveal: reveal }).then(p => p);
  S.rig = await rig;
  if (!pending) reveal();
  setLoading(el, false);
  if (!el.isConnected) return;
  if (night) stage.studio.setEnv('night');
  await afterRig(el);
  if (query.try) tryProduct(query.try, null, { focus: true });
  if (night) openNightPanel(el);
  return cleanup;
}

function cleanup() {
  E.overlayHooks.delete(hotspotTick);
  removeEventListener('resize', onResize);
  gsap.killTweensOf(E.view); E.view.fw = 1; E.view.fh = 1; setViewCenter(0.5, 0.5);
  stage.studio.setSplit(null);
  if (S?.xray) stage.studio.setXray(false);
  if (S?.driver) stage.studio.setDriver(false);
  $('#skip-intro')?.remove();
  document.removeEventListener('keydown', keys);
  document.removeEventListener('fullscreenchange', onFs);
  S = null;
}

function setLoading(el, on) { el.querySelector('.stage-loading').hidden = !on; }

function layout(world, night) {
  const vs = DB.vehicles.filter(v => v.world === world);
  return `<section class="studio ${world} ${night ? 'is-night' : ''}" aria-label="${world === 'bike' ? 'Bike Studio' : 'Moto Studio'}">
    <div class="stage-loading" hidden><div class="loader"><i></i></div><span>Cargando modelo 3D…</span></div>
    <div class="hotspots" aria-label="Zonas del vehículo"></div>
    <div class="split-ui" hidden><div class="split-line" role="slider" aria-label="Comparador antes y después" tabindex="0" aria-valuemin="0" aria-valuemax="100"><span class="split-knob">${icon('split')}</span></div><span class="split-tag l">Original</span><span class="split-tag r">Tu configuración</span></div>

    <aside class="panel left" id="panel-left" aria-label="Personalización">
      <button class="panel-toggle" data-toggle="left" aria-label="Plegar panel">${icon('chevronL')}</button>
      <div class="panel-scroll">
        <h1 class="studio-title">${world === 'bike' ? 'Bike' : 'Moto'} <span>Studio</span>${night ? '<em>Night Lab</em>' : ''}</h1>
        <section class="blk"><h3>${t('studio.vehicle')}</h3>
          <div class="seg" role="tablist"><a href="#/studio/bike${night ? '/night' : ''}" class="${world === 'bike' ? 'on' : ''}">${icon('bike')} Bike</a><a href="#/studio/moto${night ? '/night' : ''}" class="${world === 'moto' ? 'on' : ''}">${icon('moto')} Moto</a></div>
          <label class="fld"><span>${t('studio.model')}</span><select id="model-select">${vs.map(v => `<option value="${v.id}" ${v.id === S.vehicleId ? 'selected' : ''}>${esc(v.name)} — ${esc(v.type)}${v.standIn ? ' (modelo pendiente)' : ''}${v.imported ? ' (importado)' : ''}</option>`).join('')}</select></label>
          <div class="model-note" id="model-note"></div>
          <label class="btn xs ghost upload">${icon('upload')}<span>Importar GLB</span><input type="file" accept=".glb,.gltf,model/gltf-binary" id="glb-input" hidden></label>
        </section>
        <section class="blk" id="paint-blk"><h3>${t('studio.color')} <small>visualización — sin coste</small></h3>
          <div class="zones" id="zones"></div>
          <div class="paints" id="paints">${PAINTS.map(p => `<button class="paint" data-paint="${p.id}" style="--c:${p.hex}" title="${esc(p.label)}" aria-label="${esc(p.label)}"></button>`).join('')}
            <label class="paint custom" title="Color personalizado"><input type="color" id="custom-color" value="#c8ff2e" aria-label="Color personalizado"></label></div>
          <div class="finishes" id="finishes">${Object.entries(FINISHES).map(([id, f]) => `<button data-finish="${id}">${esc(f.label)}</button>`).join('')}</div>
          <button class="link" id="paint-reset">Restaurar color original</button>
        </section>
        <section class="blk"><h3>${t('studio.scene')}</h3>
          <select id="env-select" aria-label="Escenario">${ENVIRONMENTS.map(e => `<option value="${e.id}">${esc(e.label)}</option>`).join('')}</select>
        </section>
        <section class="blk"><h3>${t('studio.modes')}</h3>
          <div class="modes">
            <button data-mode="night">${icon('moon')}<span>Night Lab</span></button>
            <button data-mode="split">${icon('split')}<span>Before &amp; After</span></button>
            <button data-mode="xray">${icon('xray')}<span>X-Ray</span></button>
            <button data-mode="driver">${icon('eye')}<span>Vista conductor</span></button>
            <button data-mode="spin">${icon('rotate')}<span>Giro 360° auto</span></button>
            <button data-mode="hotspots" class="on">${icon('plus')}<span>Puntos de compra</span></button>
          </div>
          <div class="xray-ctl" hidden><label class="fld"><span>Separar componentes</span><input type="range" min="0" max="1" step="0.01" value="0" id="explode"></label><p class="fine">Muestra zonas de anclaje y accesorios. No representa componentes internos.</p></div>
        </section>
        <section class="blk"><h3>${t('studio.tools')}</h3>
          <div class="tools"><a href="#/smart-build?world=${world}">${icon('spark')} Smart Build</a><a href="#/packs?world=${world}">${icon('layers')} Ready to Ride</a><a href="#/compare?world=${world}">${icon('compare')} Compare Lab</a><a href="#/garage">${icon('garage')} My Garage</a></div>
        </section>
      </div>
    </aside>

    <div class="stage-ctl">
      <div class="views" role="toolbar" aria-label="${t('studio.views')}">${Object.entries(VIEWS).map(([id, v], i) => `<button data-view="${id}" title="${esc(v.label)} (${i + 1})">${esc(v.label)}</button>`).join('')}</div>
      <div class="cam-btns"><button class="icon-btn" data-cam="reset" title="${t('studio.reset')} (R)">${icon('reset')}</button><button class="icon-btn" data-cam="full" title="${t('studio.fullscreen')} (F)">${icon('full')}</button></div>
    </div>
    <div class="stage-note">${icon('info')}<span>Accesorios con modelo 3D provisional · compatibilidad de demostración</span></div>
    <div class="ab-chip" hidden></div>
    <div class="night-panel" hidden></div>

    <aside class="panel right" id="panel-right" aria-label="Accesorios">
      <button class="panel-toggle" data-toggle="right" aria-label="Plegar panel">${icon('chevron')}</button>
      <div class="panel-head">
        <div class="zone-head" hidden><span></span><button class="link" data-clear-zone>Ver todo</button></div>
        <div class="cat-tabs" id="cat-tabs"></div>
      </div>
      <div class="panel-scroll" id="acc-list"></div>
    </aside>

    <footer class="build-bar">
      <div class="bb-info"><span class="bb-count" id="bb-count">0</span><span class="bb-l">${t('studio.accessories')} ${t('studio.installed')}</span><span class="bb-total" id="bb-total">${money(0)}</span><span class="bb-incart" id="bb-incart"></span></div>
      <div class="bb-actions">
        <button class="btn sm ghost" id="bb-save">${icon('save')}<span>${t('studio.save')}</span></button>
        <button class="btn sm ghost" id="bb-share">${icon('share')}<span>${t('studio.share')}</span></button>
        <button class="btn sm solid" id="bb-add">${icon('cart')}<span>${t('studio.addAll')}</span></button>
      </div>
      <div class="mobile-tabs"><button data-sheet="left">${icon('spark')}Personalizar</button><button data-sheet="right">${icon('box')}Accesorios</button></div>
    </footer>
  </section>`;
}

async function afterRig(el) {
  const rig = S.rig;
  const def = vehicle(S.vehicleId);
  const note = el.querySelector('#model-note');
  if (rig.failed) note.innerHTML = `<span class="warn-line">No se pudo cargar el modelo 3D. Se muestra un contorno provisional; el catálogo y el carrito siguen operativos.</span>`;
  else if (rig.provisional) note.innerHTML = `<span class="tag warn">Modelo provisional</span> Falta <code>${esc(def.model)}</code>. Se muestra <b>${esc(rig.usedDef.name)}</b> hasta que añadas el archivo.`;
  else if (def.imported) note.innerHTML = `<span class="tag">Importado</span> Modelo local de esta sesión. Puntos de anclaje aproximados. <button class="link" id="flip">Girar 180°</button>`;
  else note.innerHTML = creditLine(def);
  el.querySelector('#flip')?.addEventListener('click', () => { def.yaw = (def.yaw || 0) + Math.PI; dropVehicle(def.id); renderAgain(); });

  const b = getBuild(S.vehicleId);
  await rig.syncAccessories(b.accessories);
  stage.studio.rebuildLights();
  el.querySelector('#env-select').value = b.env || 'studio';

  renderZones(el); renderCats(el); renderList(el); renderBar(el); bindStudio(el);
  E.overlayHooks.add(hotspotTick);
  buildHotspots(el);
  document.addEventListener('keydown', keys);
  document.addEventListener('fullscreenchange', onFs);
  addEventListener('resize', onResize);
  updateViewCenter(false);
}

function creditLine(def) {
  const c = DB.credits[def.credit]; if (!c) return '';
  return `<span class="fine">Modelo: “${esc(c.title)}” · ${esc(c.author)} · <a href="${c.source}" target="_blank" rel="noopener">${esc(c.license)}</a></span>`;
}

function renderAgain() { navigate(location.hash.slice(1).replace(/\?.*$/, ''), { replace: true }); }

// ── Paint
function renderZones(el) {
  const zones = S.rig.zones();
  const zc = el.querySelector('#zones');
  if (!zones.length) { el.querySelector('#paint-blk').innerHTML += '<p class="fine">Este modelo no tiene zonas pintables.</p>'; return; }
  S.zone ||= zones[0].id;
  zc.innerHTML = zones.map(z => `<button data-zone="${z.id}" class="${z.id === S.zone ? 'on' : ''}">${esc(z.label)}</button>`).join('');
  markPaint(el);
}
function markPaint(el) {
  const p = getBuild(S.vehicleId).paint[S.zone];
  $$('[data-paint]', el).forEach(b => b.classList.toggle('on', !!p && PAINTS.find(x => x.id === b.dataset.paint)?.hex === p.color));
  $$('[data-finish]', el).forEach(b => b.classList.toggle('on', !!p && b.dataset.finish === p.finish));
}
function setPaint(el, color, finish) {
  const b = getBuild(S.vehicleId);
  const cur = b.paint[S.zone];
  finish ||= cur?.finish || 'gloss';
  color ||= cur?.color || '#0b0b0c';
  update('builds', () => { b.paint[S.zone] = { color, finish }; });
  S.rig.setPaint(S.zone, color, finish);
  markPaint(el); sfx.play('click');
}

// ── Catalogue in the right panel
function relevant() {
  return DB.products.filter(p => p.world === S.world);
}
function inHotspot(p, hs) {
  const m = HOTSPOT_MAP[S.world]?.[hs]; if (!m) return true;
  if (m.ids?.includes(p.id)) return true;
  if (m.exclude && p.light && m.exclude.includes(p.light.type)) return false;
  if (m.lights && p.light && m.lights.includes(p.light.type)) return true;
  return !!(p.mount && m.anchors?.includes(p.mount.anchor));
}
function renderCats(el) {
  const cats = DB.categories[S.world];
  el.querySelector('#cat-tabs').innerHTML = `<button data-cat="all" class="${S.filterCat === 'all' ? 'on' : ''}">Todo</button><button data-cat="recs" class="${S.filterCat === 'recs' ? 'on' : ''}">Para ti</button>${cats.map(c => `<button data-cat="${c.id}" class="${S.filterCat === c.id ? 'on' : ''}">${esc(c.label)}</button>`).join('')}`;
}
function renderList(el) {
  const list = el.querySelector('#acc-list');
  const zh = el.querySelector('.zone-head');
  const installedIds = [...S.rig.installed.keys()];
  let items;
  if (S.hotspot) {
    zh.hidden = false; zh.querySelector('span').innerHTML = `${icon('plus')} Zona: <b>${esc(S.rig.anchor(S.hotspot)?.label || S.hotspot)}</b>`;
    items = relevant().filter(p => inHotspot(p, S.hotspot));
  } else {
    zh.hidden = true;
    if (S.filterCat === 'recs') items = recommend({ vehicleId: S.vehicleId, installed: installedIds, limit: 8 }).map(r => ({ ...r.p, _reason: r.reason }));
    else items = relevant().filter(p => S.filterCat === 'all' || p.category === S.filterCat);
  }
  // installed first, then 3D, then others
  items.sort((a, b) => (installedIds.includes(b.id) - installedIds.includes(a.id)) || (has3D(b) - has3D(a)));
  list.innerHTML = items.length ? items.map(p => accRow(p, installedIds.includes(p.id))).join('') : '<p class="muted pad">No hay productos para esta zona en el catálogo de demostración.</p>';
  hydrateThumbs(list);
}
function accRow(p, installed) {
  const compat = isCompatible(p, S.vehicleId);
  const vid = S.rig.installed.get(p.id)?.variantId || p.variants[0].id;
  const cart = inCart(p.id);
  return `<article class="acc ${installed ? 'installed' : ''}" data-pid="${p.id}">
    <div class="acc-media">${thumbHTML(p, vid, 'sm')}</div>
    <div class="acc-info">
      <div class="acc-top"><span class="pcard-brand">${esc(p.brand)}</span>${installed ? '<span class="tag on">Probando</span>' : ''}${cart ? '<span class="tag">En carrito</span>' : ''}</div>
      <a class="acc-name" href="#/product/${p.id}">${esc(p.name)}</a>
      <div class="acc-meta"><span class="price">${money(p.price)}</span><span class="${compat ? 'ok' : 'warn'}">${compat ? 'Compatible (demo)' : 'No compatible'}</span></div>
      ${p._reason ? `<div class="fine">${esc(p._reason)}</div>` : ''}
      ${p.variants.length > 1 ? `<div class="acc-sw">${p.variants.map(v => `<button class="${v.id === vid ? 'on' : ''}" data-var="${v.id}" style="--c:${v.color}" title="${esc(v.label)}" aria-label="${esc(v.label)}"></button>`).join('')}</div>` : ''}
      <div class="acc-actions">
        ${has3D(p) ? (installed ? `<button class="btn xs outline" data-uninstall>${t('studio.remove')}</button>` : `<button class="btn xs outline" data-try ${compat ? '' : 'disabled'}>${t('studio.tryOn')}</button>`) : `<span class="fine">${t('studio.noVirtual')}</span>`}
        <button class="btn xs solid" data-cart ${p.stock <= 0 ? 'disabled' : ''}>${cart ? '+1' : 'Añadir'}</button>
        <button class="icon-btn xs fav ${isFav(p.id) ? 'on' : ''}" data-favr aria-label="Favorito">${icon(isFav(p.id) ? 'heartFill' : 'heart')}</button>
      </div>
    </div></article>`;
}
function renderBar(el) {
  const ids = [...S.rig.installed.keys()];
  const total = ids.reduce((s, id) => s + product(id).price, 0);
  el.querySelector('#bb-count').textContent = ids.length;
  el.querySelector('#bb-total').textContent = money(total);
  const inC = ids.filter(id => inCart(id)).length;
  el.querySelector('#bb-incart').textContent = ids.length ? `${inC}/${ids.length} en el carrito` : 'Prueba accesorios sin compromiso';
}
function persistInstalled() {
  const b = getBuild(S.vehicleId);
  update('builds', () => { b.accessories = [...S.rig.installed.entries()].map(([productId, { variantId }]) => ({ productId, variantId })); });
}

// ── Try-on with conflicts / requirements / A-B
async function tryProduct(pid, variantId, { focus = true, silent = false } = {}) {
  const p = product(pid); const el = $('.studio'); if (!p || !el) return;
  if (!has3D(p)) { toast(`${esc(p.name)}: ${t('studio.noVirtual')}. Puedes comprarlo igualmente.`); return; }
  if (!isCompatible(p, S.vehicleId)) { toast('Este producto no es compatible con el vehículo seleccionado (datos de demostración).', { tone: 'warn' }); return; }
  trackView(pid);
  // slot conflict
  const conflict = [...S.rig.installed.keys()].map(product).find(q => q.id !== p.id && q.slot && q.slot === p.slot);
  if (conflict && !silent) {
    const choice = await new Promise(res => {
      const m = modal(`<div class="dialog"><h3>Mismo punto de instalación</h3><div class="dialog-body"><p><b>${esc(conflict.name)}</b> y <b>${esc(p.name)}</b> usan la misma posición (${esc(S.rig.anchor(p.mount.anchor)?.label || p.slot)}) y no pueden montarse a la vez.</p></div>
        <div class="row end gap wrap"><button class="btn ghost" data-c="cancel">${t('common.cancel')}</button><button class="btn outline" data-c="ab">Comparar A/B</button><button class="btn solid" data-c="replace">${t('common.replace')}</button></div></div>`, { cls: 'small', onClose: () => res('cancel') });
      m.el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { res(b.dataset.c); m.close(); });
    });
    if (choice === 'cancel') return;
    S.rig.uninstall(conflict.id);
    if (choice === 'ab') setAB(conflict.id, p.id);
  } else if (conflict) S.rig.uninstall(conflict.id, { animate: false });
  // requirements
  const missing = (p.requires || []).filter(r => !S.rig.installed.has(r));
  if (missing.length && !silent) {
    const names = missing.map(id => product(id).name).join(', ');
    const ok = await confirmDialog({ title: 'Requiere otro accesorio', body: `<p><b>${esc(p.name)}</b> necesita <b>${esc(names)}</b> para montarse. ¿Probar ambos?</p>`, ok: 'Probar ambos' });
    if (!ok) return;
    for (const r of missing) { const rp = product(r); await S.rig.install(r, rp.variants[0].id); }
  }
  await S.rig.install(p.id, variantId || p.variants[0].id);
  sfx.play('install');
  persistInstalled();
  stage.studio.rebuildLights();
  if (S.xray) { stage.studio.setXray(false); stage.studio.setXray(true, getComputedStyle(document.documentElement).getPropertyValue('--accent')); }
  if (focus) { stage.studio.focusAnchor(p.mount.anchor, p.mount.view); }
  renderList(el); renderBar(el);
  if (!silent) {
    const c = contextualFor(p.id, S.vehicleId, [...S.rig.installed.keys()]);
    if (c) toast(`Instalado. Combina con <b>${esc(c.name)}</b>`, { action: has3D(c) ? 'Probar' : 'Ver', onAction: () => has3D(c) ? tryProduct(c.id) : navigate('/product/' + c.id) });
    else toast(`<b>${esc(p.name)}</b> instalado virtualmente · no está en el carrito`, { action: 'Añadir', onAction: () => { addToCart(p.id, variantId || p.variants[0].id, { source: 'studio' }); pulseCart(); renderList(el); renderBar(el); } });
  }
}
function removeProduct(pid) {
  S.rig.uninstall(pid); persistInstalled(); stage.studio.rebuildLights();
  const dependants = [...S.rig.installed.keys()].filter(id => product(id).requires?.includes(pid));
  dependants.forEach(id => S.rig.uninstall(id));
  if (dependants.length) { persistInstalled(); toast('También se ha retirado ' + dependants.map(id => product(id).name).join(', ')); }
  if (S.ab && (S.ab.includes(pid))) clearAB();
  const el = $('.studio'); renderList(el); renderBar(el);
}
function setAB(a, b) {
  S.ab = [a, b];
  const chip = $('.ab-chip'); chip.hidden = false;
  const pa = product(a), pb = product(b);
  chip.innerHTML = `<span>Comparar</span><button data-ab="${a}">A · ${esc(pa.name)}</button><button data-ab="${b}" class="on">B · ${esc(pb.name)}</button><button class="icon-btn xs" data-ab-x aria-label="Cerrar comparación">${icon('close')}</button>`;
  chip.onclick = async (e) => {
    if (e.target.closest('[data-ab-x]')) return clearAB();
    const btn = e.target.closest('[data-ab]'); if (!btn) return;
    const want = btn.dataset.ab, other = want === a ? b : a;
    S.rig.uninstall(other, { animate: false }); await S.rig.install(want, product(want).variants[0].id);
    chip.querySelectorAll('[data-ab]').forEach(x => x.classList.toggle('on', x === btn));
    persistInstalled(); stage.studio.rebuildLights(); renderList($('.studio')); renderBar($('.studio'));
  };
}
function clearAB() { S.ab = null; const c = $('.ab-chip'); if (c) c.hidden = true; }

// ── Hotspots
function buildHotspots(el) {
  const layer = el.querySelector('.hotspots');
  const pts = stage.studio.projectAnchors();
  layer.innerHTML = pts.map(p => `<button class="hs" data-hs="${p.id}" aria-label="${esc(p.label)}"><i></i><span>${esc(p.label)}</span></button>`).join('');
  layer.onclick = (e) => {
    const b = e.target.closest('[data-hs]'); if (!b) return;
    S.hotspot = b.dataset.hs; $$('.hs', layer).forEach(x => x.classList.toggle('active', x === b));
    stage.studio.focusAnchor(S.hotspot);
    renderList(el);
    el.classList.add('sheet-right'); el.classList.remove('sheet-left');
    if (el.querySelector('#panel-right').classList.contains('collapsed')) el.querySelector('#panel-right').classList.remove('collapsed');
  };
}
function hotspotTick() {
  if (!S) return;
  const layer = $('.studio .hotspots'); if (!layer) return;
  const hide = !S.showHotspots || S.driver || S.split != null || stage.mode !== 'studio';
  layer.classList.toggle('off', hide);
  if (hide) return;
  const pts = stage.studio.projectAnchors();
  for (const p of pts) {
    const b = layer.querySelector(`[data-hs="${p.id}"]`); if (!b) continue;
    b.style.transform = `translate(${p.x}px, ${p.y}px)`;
    b.classList.toggle('hidden', !p.visible);
    b.classList.toggle('far', p.facing < 0.15);
  }
}

// ── Night panel
function openNightPanel(el) {
  const panel = el.querySelector('.night-panel'); panel.hidden = false;
  const lights = DB.products.filter(p => p.world === S.world && p.light && isCompatible(p, S.vehicleId));
  const st = stage.studio;
  const installedLights = () => lights.filter(p => S.rig.installed.has(p.id));
  const draw = () => {
    const inst = installedLights();
    panel.innerHTML = `<div class="np-head"><b>${icon('moon')} Night Lab</b><div class="seg sm"><button data-dn="road" class="${st.night ? '' : 'on'}">${icon('sun')} Día</button><button data-dn="night" class="${st.night ? 'on' : ''}">${icon('moon')} Noche</button></div><button class="icon-btn xs" data-np-x aria-label="Cerrar">${icon('close')}</button></div>
      ${['front', 'rear', 'aux'].map(type => {
        const has = inst.some(p => p.light.type === type);
        const lbl = { front: 'Luz delantera', rear: 'Luz trasera', aux: 'Auxiliares' }[type];
        if (!lights.some(p => p.light.type === type)) return '';
        return `<div class="np-row ${has ? '' : 'dim'}"><label class="sw-toggle"><input type="checkbox" data-lt="${type}" ${st.lightsOn[type] ? 'checked' : ''} ${has ? '' : 'disabled'}><span></span>${lbl}</label>
          <input type="range" min="0" max="1.5" step="0.05" value="${st.lightLevels[type]}" data-ll="${type}" ${has ? '' : 'disabled'} aria-label="Intensidad visual ${lbl}"></div>`;
      }).join('')}
      <div class="np-list"><span class="fine">Comparar iluminación</span>${lights.map(p => `<button class="np-prod ${S.rig.installed.has(p.id) ? 'on' : ''}" data-np="${p.id}">${esc(p.name)}<small>${p.light.type === 'front' ? 'Delantera' : p.light.type === 'rear' ? 'Trasera' : 'Auxiliar'} · ${money(p.price)}</small></button>`).join('')}</div>
      ${inst.length ? '' : '<p class="fine warn-line">Instala una luz para ver su haz sobre el asfalto.</p>'}
      <p class="fine">Simulación orientativa: no representa mediciones certificadas de potencia, alcance ni seguridad.</p>`;
  };
  draw();
  panel.onclick = async (e) => {
    if (e.target.closest('[data-np-x]')) { panel.hidden = true; $('[data-mode="night"]')?.classList.remove('on'); return; }
    const dn = e.target.closest('[data-dn]');
    if (dn) { const env = dn.dataset.dn; st.setEnv(env); update('builds', () => { getBuild(S.vehicleId).env = env; }); el.querySelector('#env-select').value = env; draw(); return; }
    const np = e.target.closest('[data-np]');
    if (np) { const id = np.dataset.np; if (S.rig.installed.has(id)) removeProduct(id); else await tryProduct(id, null, { focus: false }); stage.studio.fly(nightView()); draw(); }
  };
  panel.oninput = (e) => {
    const lt = e.target.closest('[data-lt]'); if (lt) st.setLight(lt.dataset.lt, { on: lt.checked });
    const ll = e.target.closest('[data-ll]'); if (ll) st.setLight(ll.dataset.ll, { level: +ll.value });
  };
  $('[data-mode="night"]')?.classList.add('on');
  if (!st.night) { st.setEnv('night'); el.querySelector('#env-select').value = 'night'; draw(); }
  st.fly(nightView());
}
const nightView = () => (innerWidth < 900 ? { pos: [-3.6, 2.2, 4.4], target: [1.2, 0.5, 0] } : { pos: [-3.2, 1.6, 2.6], target: [1.2, 0.55, -0.4] });

// ── Before / After
function toggleSplit(el, on) {
  const ui = el.querySelector('.split-ui');
  if (!on) { S.split = null; ui.hidden = true; stage.studio.setSplit(null); el.querySelector('.ba-list')?.remove(); return; }
  S.split = 0.5; ui.hidden = false; stage.studio.setSplit(0.5);
  const line = ui.querySelector('.split-line');
  const place = () => { line.style.left = (S.split * 100) + '%'; line.setAttribute('aria-valuenow', Math.round(S.split * 100)); stage.studio.split = S.split; };
  place();
  let drag = false;
  line.onpointerdown = (e) => { drag = true; line.setPointerCapture(e.pointerId); E.controls.enabled = false; };
  line.onpointermove = (e) => { if (!drag) return; const r = el.getBoundingClientRect(); S.split = clamp((e.clientX - r.left) / r.width, 0, 1); place(); };
  line.onpointerup = () => { drag = false; E.controls.enabled = true; };
  line.onkeydown = (e) => { if (e.key === 'ArrowLeft') { S.split = clamp(S.split - 0.05, 0, 1); place(); } if (e.key === 'ArrowRight') { S.split = clamp(S.split + 0.05, 0, 1); place(); } };
  const ids = [...S.rig.installed.keys()];
  const paint = getBuild(S.vehicleId).paint;
  const total = ids.reduce((s, id) => s + product(id).price, 0);
  const list = h(`<div class="ba-list"><div class="ba-head"><b>Cambios</b><div class="seg sm"><button data-ba="0">Original</button><button data-ba="0.5" class="on">Dividir</button><button data-ba="1">Personalizado</button></div></div>
    <ul>${Object.entries(paint).map(([z, p]) => `<li><i class="dot" style="--c:${p.color}"></i>${esc(S.rig.zones().find(x => x.id === z)?.label || z)}: ${esc(FINISHES[p.finish]?.label || '')} <span class="muted">sin coste</span></li>`).join('')}
    ${ids.map(id => `<li>${esc(product(id).name)} <span>${money(product(id).price)}</span></li>`).join('') || '<li class="muted">Sin accesorios instalados</li>'}</ul>
    <div class="ba-total">Accesorios: <b>${money(total)}</b></div></div>`);
  el.appendChild(list);
  list.onclick = (e) => { const b = e.target.closest('[data-ba]'); if (!b) return; S.split = +b.dataset.ba === 0 ? 1 : +b.dataset.ba === 1 ? 0 : 0.5; place(); list.querySelectorAll('[data-ba]').forEach(x => x.classList.toggle('on', x === b)); };
}

// ── Bindings
function bindStudio(el) {
  el.addEventListener('click', async (e) => {
    const tg = e.target.closest('[data-toggle]');
    if (tg) { const p = el.querySelector('#panel-' + tg.dataset.toggle); p.classList.toggle('collapsed'); el.classList.toggle('col-' + tg.dataset.toggle, p.classList.contains('collapsed')); updateViewCenter(); return; }
    const sh = e.target.closest('[data-sheet]');
    if (sh) { const k = 'sheet-' + sh.dataset.sheet; const was = el.classList.contains(k); el.classList.remove('sheet-left', 'sheet-right'); if (!was) el.classList.add(k); updateViewCenter(); return; }
    const z = e.target.closest('[data-zone]');
    if (z) { S.zone = z.dataset.zone; $$('[data-zone]', el).forEach(b => b.classList.toggle('on', b === z)); markPaint(el); return; }
    const pb = e.target.closest('[data-paint]');
    if (pb) { const p = PAINTS.find(x => x.id === pb.dataset.paint); setPaint(el, p.hex, getBuild(S.vehicleId).paint[S.zone]?.finish || p.finish); return; }
    const fb = e.target.closest('[data-finish]');
    if (fb) { setPaint(el, null, fb.dataset.finish); return; }
    if (e.target.closest('#paint-reset')) { const b = getBuild(S.vehicleId); update('builds', () => { delete b.paint[S.zone]; }); S.rig.resetPaint(S.zone); markPaint(el); return; }
    const v = e.target.closest('[data-view]');
    if (v) { if (S.driver) toggleMode(el, 'driver'); stage.studio.fly(v.dataset.view); return; }
    const cam = e.target.closest('[data-cam]');
    if (cam?.dataset.cam === 'reset') { if (S.driver) toggleMode(el, 'driver'); stage.studio.fly('threeQuarter'); S.hotspot = null; renderList(el); return; }
    if (cam?.dataset.cam === 'full') { toggleFull(el); return; }
    const mode = e.target.closest('[data-mode]');
    if (mode) { toggleMode(el, mode.dataset.mode); return; }
    const cat = e.target.closest('[data-cat]');
    if (cat) { S.filterCat = cat.dataset.cat; S.hotspot = null; renderCats(el); renderList(el); return; }
    if (e.target.closest('[data-clear-zone]')) { S.hotspot = null; $$('.hs', el).forEach(x => x.classList.remove('active')); renderList(el); return; }
    const row = e.target.closest('.acc');
    if (row) {
      const pid = row.dataset.pid, p = product(pid);
      if (e.target.closest('[data-try]')) { await tryProduct(pid, row.querySelector('.acc-sw .on')?.dataset.var); return; }
      if (e.target.closest('[data-uninstall]')) { removeProduct(pid); return; }
      if (e.target.closest('[data-cart]')) { const vid = S.rig.installed.get(pid)?.variantId || row.querySelector('.acc-sw .on')?.dataset.var || p.variants[0].id; addToCart(pid, vid, { source: 'studio' }); pulseCart(); toast(`<b>${esc(p.name)}</b> añadido al carrito`, { action: 'Ver carrito', onAction: openCart }); renderList(el); renderBar(el); return; }
      if (e.target.closest('[data-favr]')) { toggleFav(pid); renderList(el); return; }
      const sw = e.target.closest('[data-var]');
      if (sw) { row.querySelectorAll('[data-var]').forEach(x => x.classList.toggle('on', x === sw)); if (S.rig.installed.has(pid)) { await S.rig.install(pid, sw.dataset.var, { animate: false }); persistInstalled(); stage.studio.rebuildLights(); } const media = row.querySelector('.acc-media'); media.innerHTML = thumbHTML(p, sw.dataset.var, 'sm'); hydrateThumbs(media); return; }
    }
  });
  el.querySelector('#custom-color').addEventListener('input', (e) => setPaint(el, e.target.value, null));
  el.querySelector('#env-select').addEventListener('change', (e) => { const cfg = stage.studio.setEnv(e.target.value); update('builds', () => { getBuild(S.vehicleId).env = e.target.value; }); if (!el.querySelector('.night-panel').hidden) openNightPanel(el); });
  el.querySelector('#explode').addEventListener('input', (e) => stage.studio.setExplode(+e.target.value));
  el.querySelector('#model-select').addEventListener('change', (e) => { update('prefs', s => { s.activeVehicle[S.world] = e.target.value; }); renderAgain(); });
  el.querySelector('#glb-input').addEventListener('change', (e) => importGLB(e.target.files[0]));
  el.querySelector('#bb-add').addEventListener('click', () => {
    const list = [...S.rig.installed.entries()].map(([productId, { variantId }]) => ({ productId, variantId }));
    if (!list.length) return toast('Aún no has probado ningún accesorio.');
    const r = addMany(list, { source: 'studio' }); pulseCart();
    toast(`${r.added} añadidos al carrito${r.skipped ? ` · ${r.skipped} ya estaban (sin duplicar)` : ''}`, { action: 'Ver carrito', onAction: openCart });
    renderList(el); renderBar(el);
  });
  el.querySelector('#bb-save').addEventListener('click', () => saveDialog());
  el.querySelector('#bb-share').addEventListener('click', () => shareDialog());
}

function toggleMode(el, mode) {
  const btn = el.querySelector(`[data-mode="${mode}"]`);
  const on = !btn.classList.contains('on');
  if (mode === 'night') { if (on) openNightPanel(el); else { el.querySelector('.night-panel').hidden = true; btn.classList.remove('on'); } return; }
  btn.classList.toggle('on', on);
  if (mode === 'split') toggleSplit(el, on);
  if (mode === 'xray') { S.xray = on; stage.studio.setXray(on, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()); el.querySelector('.xray-ctl').hidden = !on; if (!on) el.querySelector('#explode').value = 0; }
  if (mode === 'driver') { S.driver = on; stage.studio.setDriver(on); if (!on) stage.studio.fly('threeQuarter'); }
  if (mode === 'spin') { E.controls.autoRotate = on; }
  if (mode === 'hotspots') { S.showHotspots = on; }
}

function toggleFull(el) {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el).catch?.(() => toast('Pantalla completa no disponible en este navegador.'));
}
function onFs() { $('.studio')?.classList.toggle('is-full', !!document.fullscreenElement); }

function keys(e) {
  if (!S || /input|select|textarea/i.test(e.target.tagName)) return;
  const el = $('.studio'); if (!el) return;
  const ids = Object.keys(VIEWS);
  if (/^[1-7]$/.test(e.key)) stage.studio.fly(ids[+e.key - 1]);
  if (e.key === 'r' || e.key === 'R') stage.studio.fly('threeQuarter');
  if (e.key === 'f' || e.key === 'F') toggleFull(el);
  if (e.key === 'x' || e.key === 'X') toggleMode(el, 'xray');
}

// ── Save / share
function saveDialog() {
  const existing = S.garageId && state.garage.find(g => g.id === S.garageId);
  const m = modal(`<form class="dialog"><h3>Guardar en My Garage</h3><label class="fld"><span>Nombre</span><input name="name" required maxlength="40" value="${esc(existing?.name || vehicle(S.vehicleId).name)}"></label>
    ${existing ? '<label class="chk"><input type="checkbox" name="asNew"> Guardar como vehículo nuevo</label>' : ''}
    <div class="row end gap"><button type="button" class="btn ghost" data-x>${t('common.cancel')}</button><button class="btn solid">Guardar</button></div></form>`, { cls: 'small' });
  m.el.querySelector('[data-x]').onclick = m.close;
  m.el.querySelector('form').onsubmit = (e) => {
    e.preventDefault(); const fd = new FormData(e.target);
    const entry = saveToGarage({ id: existing && !fd.get('asNew') ? existing.id : null, name: fd.get('name'), vehicleId: S.vehicleId, build: getBuild(S.vehicleId) });
    S.garageId = entry.id; m.close();
    toast(`Guardado en My Garage: <b>${esc(entry.name)}</b>`, { action: 'Abrir garaje', onAction: () => navigate('/garage') });
  };
}
export function shareURL(vehicleId, b) {
  const cfg = { v: vehicleId, p: b.paint, a: b.accessories.map(a => [a.productId, a.variantId]), e: b.env };
  return location.href.split('#')[0] + '#/studio/' + vehicle(vehicleId).world + '?cfg=' + encodeCfg(cfg);
}
function shareDialog() {
  const b = getBuild(S.vehicleId);
  const url = shareURL(S.vehicleId, b);
  const m = modal(`<div class="dialog"><h3>Compartir configuración</h3><p class="muted">El enlace contiene el vehículo, los colores y los accesorios. No incluye datos personales.</p>
    <div class="copy-row"><input readonly value="${esc(url)}" aria-label="Enlace"><button class="btn sm solid" data-copy>${icon('copy')}<span>Copiar</span></button></div>
    <div class="row gap"><button class="btn sm ghost" data-json>${icon('download')}<span>Exportar JSON</span></button>${navigator.share ? `<button class="btn sm ghost" data-native>${icon('share')}<span>Compartir…</span></button>` : ''}</div></div>`, { cls: 'small' });
  m.el.querySelector('[data-copy]').onclick = async () => { toast(await copyText(url) ? 'Enlace copiado' : 'No se pudo copiar'); };
  m.el.querySelector('[data-json]').onclick = () => download(`ride-studio-${S.vehicleId}.json`, JSON.stringify({ app: BRAND.name, version: 1, name: vehicle(S.vehicleId).name, vehicleId: S.vehicleId, ...b }, null, 2));
  m.el.querySelector('[data-native]')?.addEventListener('click', () => navigator.share({ title: BRAND.name, url }).catch(() => { }));
}

// ── Local GLB import
async function importGLB(file) {
  if (!file) return;
  if (!/\.(glb|gltf)$/i.test(file.name)) return toast('Formato no soportado. Usa .glb', { tone: 'warn' });
  const url = URL.createObjectURL(file);
  const id = 'import-' + S.world + '-' + Date.now().toString(36);
  const def = { id, world: S.world, rig: S.world, name: file.name.replace(/\.(glb|gltf)$/i, ''), type: 'Modelo importado', model: url, length: S.world === 'bike' ? 1.8 : 2.1, yaw: 0, imported: true, paint: { mode: 'pick' } };
  // auto orientation: longest horizontal axis should be X
  DB.vehicles.push(def); DB.vehicleById.set(id, def);
  try {
    const rig = await getVehicle(id);
    if (rig.failed) throw new Error('fail');
    const size = rig.bbox.getSize(new (await import('three')).Vector3());
    if (size.z > size.x * 1.15) { def.yaw = Math.PI / 2; dropVehicle(id); }
  } catch { toast('No se pudo leer el archivo GLB.', { tone: 'warn' }); return; }
  update('prefs', s => { s.activeVehicle[S.world] = id; });
  toast('Modelo importado para esta sesión. Si mira hacia atrás, usa “Girar 180°”.');
  renderAgain();
}

// ── Keep the vehicle centred in the part of the screen not covered by panels / bars.
// Uses offset* geometry (ignores CSS transforms), so it is correct even while panels animate.
function freeRect(el) {
  const W = innerWidth, H = innerHeight;
  let l = 0, r = W, t = document.getElementById('topbar')?.offsetHeight || 60, b = H;
  const bar = el.querySelector('.build-bar'); if (bar) b = Math.min(b, bar.offsetTop - 8);
  const pl = el.querySelector('#panel-left'), pr = el.querySelector('#panel-right');
  if (innerWidth > 900 && !el.classList.contains('is-full')) {
    if (pl && !pl.classList.contains('collapsed')) l = pl.offsetLeft + pl.offsetWidth;
    if (pr && !pr.classList.contains('collapsed')) r = pr.offsetLeft;
    const ctl = el.querySelector('.stage-ctl'); if (ctl) b = Math.min(b, ctl.offsetTop - 6);
  } else {
    const open = el.classList.contains('sheet-left') ? pl : el.classList.contains('sheet-right') ? pr : null;
    if (open) b = Math.min(b, open.offsetTop - 6);
    else { const ctl = el.querySelector('.stage-ctl'); if (ctl) b = Math.min(b, ctl.offsetTop - 6); }
  }
  if (r - l < 160) { l = 0; r = W; } // panels overlap: fall back to full width
  return { l, r, t, b, W, H };
}
function updateViewCenter(animate = true) {
  const el = $('.studio'); if (!el) return;
  const { l, r, t, b, W, H } = freeRect(el);
  const to = { cx: (l + r) / 2 / W, cy: (t + b) / 2 / H, fw: (r - l) / W, fh: Math.max(0.2, (b - t) / H) };
  gsap.killTweensOf(E.view);
  if (stage.mode !== 'studio') { Object.assign(E.view, to); return; } // applied when the studio mounts
  if (!animate || prefersReducedMotion()) { Object.assign(E.view, to); setViewCenter(to.cx, to.cy); return; }
  gsap.to(E.view, { ...to, duration: 0.5, ease: 'power2.out', onUpdate: () => setViewCenter(E.view.cx, E.view.cy) });
}
let rsT = 0;
function onResize() { clearTimeout(rsT); rsT = setTimeout(() => updateViewCenter(false), 80); }
