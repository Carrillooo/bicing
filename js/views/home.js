// HOME — The Crossroad. Interactive 3D scene with two lanes; HTML overlay for copy + CTAs.
import { $, $$, h } from '../core/util.js';
import { state, update, prefersReducedMotion } from '../core/store.js';
import { navigate } from '../core/router.js';
import { stage } from '../three/stage.js';
import { E } from '../three/engine.js';
import { BRAND } from '../config/brand.js';
import { icon } from '../ui/icons.js';
import { t } from '../i18n/index.js';
import { vehicle } from '../core/data.js';
import { sfx } from '../ui/sound.js';

let off = [];
export async function renderHome(root, { webgl }) {
  document.documentElement.style.setProperty('--accent', '#ffffff');
  const vb = vehicle(state.activeVehicle.bike), vm = vehicle(state.activeVehicle.moto);
  root.innerHTML = `<section class="home ${webgl ? '' : 'no3d'}">
    <div class="home-veil l"></div><div class="home-veil r"></div>
    <header class="hero-copy">
      <h1 class="display"><span>TWO WORLDS.</span><span>ONE PASSION.</span></h1>
      <p class="claim">${BRAND.claim}</p>
    </header>
    ${webgl ? '' : fallbackArt()}
    <div class="lane-cta bike" data-world="bike">
      <div class="lane-label"><b>BIKE</b><span>${vb.name}</span></div>
      <p class="lane-line">${t('home.bikeLine')}</p>
      <a class="btn cta" href="#/studio/bike" data-go="bike">${t('home.exploreBike')} ${icon('chevron')}</a>
    </div>
    <div class="lane-cta moto" data-world="moto">
      <div class="lane-label"><b>MOTO</b><span>${vm.name}</span></div>
      <p class="lane-line">${t('home.motoLine')}</p>
      <a class="btn cta" href="#/studio/moto" data-go="moto">${t('home.exploreMoto')} ${icon('chevron')}</a>
    </div>
    <div class="home-foot">
      <a class="link" href="#/shop">${icon('cart')} ${t('home.quickshop')}</a>
      <label class="chk"><input type="checkbox" id="skip-intro-pref" ${state.prefs.skipIntro ? 'checked' : ''}> ${t('home.skipAlways')}</label>
      <span class="home-status" id="home-status">${webgl ? 'Cargando modelos 3D…' : 'Modo visual alternativo (sin WebGL): la tienda funciona con normalidad.'}</span>
    </div>
  </section>`;
  const el = root.querySelector('.home');
  requestAnimationFrame(() => el.classList.add('in'));
  $('#skip-intro-pref', el).addEventListener('change', (e) => update('prefs', s => { s.prefs.skipIntro = e.target.checked; }));

  const go = (world) => {
    if (!webgl || !stage.ready) { navigate('/studio/' + world); return; }
    update('prefs', s => { s.world = world; });
    if (!state.prefs.skipIntro && !prefersReducedMotion()) { window.__pendingTransition = world; el.classList.add('leaving', 'leaving-' + world); }
    navigate('/studio/' + world);
  };
  el.addEventListener('click', (e) => { const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); sfx.play('click'); go(a.dataset.go); } });

  if (!webgl) return () => { };
  sfx.ambientOn();
  stage.showHome().then(() => { const s = $('#home-status'); if (s) { s.textContent = ''; } el.classList.add('ready'); });

  // hover / touch focus
  const cr = stage.crossroad;
  const ndc = { x: 0, y: 0 };
  const setFocus = (w) => { cr.setHover(w); el.dataset.focus = w || ''; };
  const move = (e) => {
    const x = (e.clientX / innerWidth) * 2 - 1, y = -(e.clientY / innerHeight) * 2 + 1;
    ndc.x = x; ndc.y = y; cr.pointer.set(x, y);
    if (e.pointerType === 'touch') return;
    const overCta = e.target.closest?.('.lane-cta');
    setFocus(overCta ? overCta.dataset.world : cr.pick(ndc));
  };
  const tap = (e) => {
    if (e.target.closest('a,button,label,input')) return;
    const hit = cr.pick({ x: (e.clientX / innerWidth) * 2 - 1, y: -(e.clientY / innerHeight) * 2 + 1 });
    if (e.pointerType !== 'mouse') { setFocus(hit); return; }
    if (hit) go(hit);
  };
  addEventListener('pointermove', move); el.addEventListener('pointerup', tap);
  const leave = () => setFocus(null);
  document.addEventListener('pointerleave', leave);
  // keep CTA blocks near their vehicles on wide screens
  const place = () => {
    if (innerWidth < 900) return;
    for (const w of ['bike', 'moto']) {
      const p = cr.screenPos(w, 0); const c = el.querySelector('.lane-cta.' + w); if (!p || !c) continue;
      const y = Math.round(Math.max(innerHeight * 0.45, Math.min(innerHeight - 190, p.y + 34)));
      if (Math.abs((c._py || 0) - y) > 24) { c._py = y; c.style.setProperty('--py', y + 'px'); }
    }
  };
  E.overlayHooks.add(place);
  off = [() => removeEventListener('pointermove', move), () => document.removeEventListener('pointerleave', leave), () => E.overlayHooks.delete(place), () => sfx.ambientOff()];
  return () => { off.forEach(f => f()); off = []; };
}

function fallbackArt() {
  // Non-3D illustration for browsers without WebGL. Clearly not presented as 3D.
  return `<svg class="fallback-art" viewBox="0 0 1200 600" role="img" aria-label="Ilustración de dos carriles que se separan">
    <defs><linearGradient id="fg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16171a"/><stop offset="1" stop-color="#080808"/></linearGradient></defs>
    <rect width="1200" height="600" fill="url(#fg)"/>
    <path d="M560 120 L540 120 C520 300 300 420 -40 600 L180 600 C400 440 560 320 580 120Z" fill="#1d1e21"/>
    <path d="M640 120 L660 120 C680 300 900 420 1240 600 L1020 600 C800 440 640 320 620 120Z" fill="#1d1e21"/>
    <path d="M600 120 V300" stroke="#d9d9d2" stroke-width="3" stroke-dasharray="14 14"/>
    <g fill="none" stroke="#B8BEC5" stroke-width="3"><circle cx="300" cy="430" r="58"/><circle cx="460" cy="430" r="58"/><path d="M300 430 L360 340 H440 L460 430 M360 340 L400 430 H300 M440 340 L430 315"/></g>
    <g fill="none" stroke="#B8BEC5" stroke-width="3"><circle cx="760" cy="440" r="56"/><circle cx="960" cy="440" r="56"/><path d="M760 440 L820 370 H900 L960 440 M820 370 L850 330 H900 L910 370 M900 330 H940"/></g>
  </svg>`;
}
