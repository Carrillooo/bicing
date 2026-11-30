// RIDE STUDIO — application entry.
import { loadData, DB, vehicle } from './core/data.js';
import { state, update, on } from './core/store.js';
import { route, fallback, startRouter, navigate } from './core/router.js';
import { $, $$, webglAvailable, esc } from './core/util.js';
import { BRAND } from './config/brand.js';
import { t } from './i18n/index.js';
import { icon } from './ui/icons.js';
import { initCartDrawer, openCart, toast } from './ui/components.js';
import { sfx } from './ui/sound.js';
import { renderHome } from './views/home.js';
import { renderStudio } from './views/studio.js';
import { renderShop } from './views/shop.js';
import { renderProduct } from './views/product.js';
import { renderSmartBuild, renderPacks, renderGarage, renderCompare, renderWishlist, renderCheckout, renderTracking } from './views/pages.js';

let stage = null, webgl = false, cleanup = null, navToken = 0;

async function boot() {
  try { await loadData(); }
  catch (e) { $('#boot').innerHTML = `<p class="boot-err">No se pudieron cargar los datos del catálogo.<br><small>Abre el proyecto con un servidor local (ver README) — los navegadores bloquean <code>fetch</code> en <code>file://</code>.</small></p>`; return; }

  // sanitize persisted refs (e.g. an imported GLB from a past session)
  update('prefs', s => { for (const w of ['bike', 'moto']) if (!vehicle(s.activeVehicle[w])) s.activeVehicle[w] = w === 'bike' ? 'bike-urban' : 'moto-mx'; });

  webgl = webglAvailable();
  if (webgl) {
    try { stage = (await import('./three/stage.js')).stage; stage.init($('#gl')); }
    catch (e) { console.error(e); webgl = false; stage = null; }
  }
  document.body.classList.toggle('no-webgl', !webgl);

  // handy for debugging / integration tests
  window.RIDE = { stage, state, DB };
  renderChrome();
  initCartDrawer();
  on('change:wishlist', updateFavBadge); updateFavBadge();

  const page = (fn, opts = {}) => async (ctx) => {
    const token = ++navToken;
    try { cleanup?.(); } catch { }
    cleanup = null;
    const root = $('#view');
    root.onclick = null; root.onchange = null; root.oninput = null;
    document.body.dataset.page = opts.name || '';
    document.body.classList.toggle('immersive', !!opts.immersive);
    if (!opts.immersive && stage) stage.off();
    markNav(opts.name);
    closeMenu();
    if (!opts.immersive) window.scrollTo(0, 0);
    root.classList.remove('enter'); void root.offsetWidth; root.classList.add('enter');
    const c = await fn(root, { ...ctx, webgl });
    if (token !== navToken) { try { c?.(); } catch { } return; }
    cleanup = typeof c === 'function' ? c : null;
    if (!opts.immersive) root.focus({ preventScroll: true });
  };

  const studioRoute = (ctx) => webgl ? renderStudio : noWebglStudio;
  route('/', page(renderHome, { name: 'home', immersive: webgl }));
  route('/studio/:world', page((r, c) => (webgl ? renderStudio : noWebglStudio)(r, c), { name: 'studio', immersive: webgl }));
  route('/studio/:world/:mode', page((r, c) => (webgl ? renderStudio : noWebglStudio)(r, c), { name: 'night', immersive: webgl }));
  route('/night-lab', (ctx) => navigate('/studio/' + state.world + '/night', { replace: true }));
  route('/shop', page(renderShop, { name: 'shop' }));
  route('/product/:id', page(renderProduct, { name: 'shop' }));
  route('/smart-build', page(renderSmartBuild, { name: 'smart' }));
  route('/packs', page(renderPacks, { name: 'packs' }));
  route('/garage', page(renderGarage, { name: 'garage' }));
  route('/compare', page(renderCompare, { name: 'compare' }));
  route('/wishlist', page(renderWishlist, { name: 'wishlist' }));
  route('/cart', (ctx) => { navigate('/shop', { replace: true }); setTimeout(openCart, 50); });
  route('/checkout', page(renderCheckout, { name: 'checkout' }));
  route('/tracking', page(renderTracking, { name: 'tracking' }));
  route('/tracking/:id', page(renderTracking, { name: 'tracking' }));
  route('/credits', page(renderCredits, { name: 'credits' }));
  fallback(() => navigate('/', { replace: true }));

  const bootEl = $('#boot');
  startRouter();
  setTimeout(() => { bootEl.classList.add('out'); setTimeout(() => bootEl.remove(), 700); }, 250);
}

// ── Header / nav / footer
const NAV = [
  ['studio-bike', '#/studio/bike', 'nav.bike'], ['studio-moto', '#/studio/moto', 'nav.moto'], ['shop', '#/shop', 'nav.shop'],
  ['smart', '#/smart-build', 'nav.smart'], ['night', '#/night-lab', 'nav.night'], ['packs', '#/packs', 'nav.packs'], ['compare', '#/compare', 'nav.compare'],
];
function renderChrome() {
  $('#nav').innerHTML = NAV.map(([id, href, key]) => `<a href="${href}" data-nav="${id}">${t(key)}</a>`).join('') +
    `<a href="#/garage" data-nav="garage" class="only-mobile">${t('nav.garage')}</a><a href="#/wishlist" data-nav="wishlist" class="only-mobile">${t('nav.wishlist')}</a><a href="#/tracking" class="only-mobile">Seguimiento de pedidos</a>`;
  $('[data-nav="garage"].icon-btn').innerHTML = icon('garage');
  $('[data-nav="wishlist"].icon-btn').insertAdjacentHTML('afterbegin', icon('heart'));
  $('#cart-btn').insertAdjacentHTML('afterbegin', icon('cart'));
  $('#menu-btn').innerHTML = icon('menu');
  const sb = $('#sound-btn');
  const drawSound = () => { sb.innerHTML = icon(state.prefs.sound ? 'sound' : 'mute'); sb.setAttribute('aria-pressed', state.prefs.sound); };
  drawSound();
  sb.onclick = () => { const on = sfx.toggle(); drawSound(); toast(on ? 'Sonido ambiental activado' : 'Sonido desactivado'); };
  $('#cart-btn').onclick = openCart;
  $('#menu-btn').onclick = () => { const open = !$('#topbar').classList.contains('menu-open'); $('#topbar').classList.toggle('menu-open', open); $('#menu-btn').setAttribute('aria-expanded', open); };
  // footer is appended to non-immersive pages
  const foot = document.createElement('footer'); foot.className = 'site-foot'; foot.id = 'site-foot';
  foot.innerHTML = `<div class="foot-brand">RIDE<b>STUDIO</b><span>${BRAND.slogan}</span></div>
    <nav><a href="#/shop">Quick Shop</a><a href="#/smart-build">Smart Build</a><a href="#/packs">Ready to Ride</a><a href="#/garage">My Garage</a><a href="#/tracking">Seguimiento</a><a href="#/credits">Créditos y licencias</a></nav>
    <p class="fine">${BRAND.demoNotice} Pagos, cuentas e inventario simulados.</p>
    <p class="fine">3D: “MOTO” por Gianmarco.Caruso1 (CC-BY-4.0) · “Bike - game-ready” por Leanid (Sketchfab Standard). <a href="#/credits">Ver créditos</a></p>`;
  document.body.insertBefore(foot, $('#scrim'));
}
function closeMenu() { $('#topbar').classList.remove('menu-open'); $('#menu-btn')?.setAttribute('aria-expanded', 'false'); }
function markNav(name) {
  const w = state.world;
  const key = name === 'studio' ? 'studio-' + (location.hash.includes('/moto') ? 'moto' : 'bike') : name;
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === key));
}
function updateFavBadge() { const b = $('#fav-count'); if (b) { b.textContent = state.wishlist.length; b.hidden = !state.wishlist.length; } }

function noWebglStudio(root, { params }) {
  const world = params.world === 'moto' ? 'moto' : 'bike';
  root.innerHTML = `<section class="page"><div class="empty big"><h1 class="display sm">${world === 'bike' ? 'Bike' : 'Moto'} Studio</h1>
    <p>Tu navegador no tiene WebGL disponible, así que el configurador 3D no puede mostrarse. Este es el modo visual alternativo: no es una experiencia 3D.</p>
    <p class="muted">Puedes comprar todo el catálogo, usar favoritos, packs, garaje y checkout simulado con normalidad.</p>
    <div class="row gap wrap center"><a class="btn solid" href="#/shop?world=${world}">Ver accesorios ${world === 'bike' ? 'Bike' : 'Moto'}</a><a class="btn outline" href="#/packs?world=${world}">Ready to Ride</a><a class="btn ghost" href="#/smart-build?world=${world}">Smart Build</a></div></div></section>`;
}

function renderCredits(root) {
  root.innerHTML = `<section class="page credits"><header class="page-head"><h1 class="display sm">Créditos y licencias</h1></header>
    <h3>Modelos 3D</h3><ul class="plain">${Object.values(DB.credits).map(c => `<li><b>${esc(c.title)}</b> — ${esc(c.author)} · <a href="${c.source}" target="_blank" rel="noopener">${c.source}</a> · Licencia: <a href="${c.licenseUrl}" target="_blank" rel="noopener">${esc(c.license)}</a></li>`).join('')}</ul>
    <p class="fine">Los modelos se han optimizado (unión de mallas, separación de ruedas, compresión Meshopt y texturas WebP). Ver <code>assets/licenses/</code> y <code>CREDITS.md</code>.</p>
    <p class="fine">Aviso: el modelo “MOTO” incluye calcomanías con marcas de terceros. Para un uso comercial real se recomienda retirarlas o sustituir el modelo.</p>
    <h3>Accesorios</h3><p>Los accesorios 3D son modelos procedurales provisionales generados en código. Se sustituyen por GLB reales indicando la ruta en <code>data/catalog.json</code> (campo <code>model</code>).</p>
    <h3>Software</h3><ul class="plain"><li>three.js r170 — MIT</li><li>GSAP 3.12.5 — licencia estándar sin coste de GreenSock</li><li>Tipografías Archivo e Inter Tight — SIL Open Font License (Google Fonts)</li></ul>
    <h3>Datos</h3><p>${BRAND.demoNotice}</p></section>`;
}

boot();
