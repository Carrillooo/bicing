// Stage orchestrator: owns the Crossroad (home) and the Studio, moves vehicle rigs between them
// and runs the world-transition timeline.
import { E, start, stop, initEngine, refreshShadows, setViewCenter } from './engine.js';
import { Crossroad } from './crossroad.js';
import { Studio } from './studio.js';
import { getVehicle } from './vehicles.js';
import { gsap } from '../core/gsap.js';
import { state, getBuild, prefersReducedMotion } from '../core/store.js';
import { sfx } from '../ui/sound.js';
import { vehicle as vehicleDef } from '../core/data.js';

export const stage = {
  mode: 'off', ready: false, crossroad: null, studio: null, homeRigs: {}, studioRig: null, canvas: null,

  init(canvas) {
    this.canvas = canvas;
    initEngine(canvas);
    this.crossroad = new Crossroad();
    this.studio = new Studio();
    E.hooks.add({ update: (dt, t) => { if (this.mode === 'home') this.crossroad.update(dt, t); if (this.mode === 'studio') this.studio.update(dt, t); } });
    this.ready = true;
  },

  // Home rigs are separate instances from the studio rigs so the crossroad stays dressed while
  // the configurator changes. Both load from the same cached GLTF.
  async homeRig(world) {
    const id = state.activeVehicle[world];
    const key = 'home:' + world + ':' + id;
    if (this.homeRigs[world]?.key === key) return this.homeRigs[world].rig;
    const rig = await getVehicle(key, vehicleDef(id));
    const b = getBuild(id); rig.applyPaintState(b.paint); await rig.syncAccessories(b.accessories);
    this.homeRigs[world] = { key, rig };
    return rig;
  },

  async showHome() {
    if (!this.ready) return;
    this.leaveStudio();
    this.canvas.classList.remove('hidden');
    E.view.fw = 1; E.view.fh = 1; setViewCenter(0.5, 0.5);
    this.crossroad.enter(E.scene); this.crossroad.resetSlots();
    this.mode = 'home'; start();
    const [b, m] = await Promise.all([this.homeRig('bike'), this.homeRig('moto')]);
    if (this.mode !== 'home') return { bike: b, moto: m };
    this.crossroad.attach('bike', b); this.crossroad.attach('moto', m);
    refreshShadows();
    // home rigs mirror the saved builds
    for (const [w, rig] of [['bike', b], ['moto', m]]) { const bd = getBuild(state.activeVehicle[w]); rig.applyPaintState(bd.paint); rig.syncAccessories(bd.accessories); }
    return { bike: b, moto: m };
  },

  leaveHome() { if (this.mode === 'home') { this.crossroad.leave(E.scene); } },
  leaveStudio() { if (this.mode === 'studio') { this.studio.leave(E.scene); this.studioRig = null; } },

  async enterStudio(vehicleId, { fromWorld = null, onReveal } = {}) {
    if (!this.ready) return null;
    const reduced = prefersReducedMotion() || state.prefs.skipIntro;
    const rigP = getVehicle(vehicleId);
    if (fromWorld && this.mode === 'home' && !reduced) {
      await this.transition(fromWorld, rigP, onReveal);
    } else {
      const rig = await rigP;
      this.leaveHome();
      this.mountStudio(rig);
      this.studio.fly('threeQuarter', { duration: this.mode === 'studio' ? 0.8 : 0.01 });
      onReveal?.();
    }
    return rigP;
  },

  mountStudio(rig) {
    if (this.mode !== 'studio') this.studio.enter(E.scene);
    this.mode = 'studio';
    setViewCenter(E.view.cx, E.view.cy);
    this.canvas.classList.remove('hidden'); start();
    const b = getBuild(rig.id);
    this.studio.setEnv(b.env || 'studio');
    rig.applyPaintState(b.paint);
    this.studio.setVehicle(rig);
    this.studioRig = rig;
  },

  async transition(world, rigP, onReveal) {
    const veil = document.getElementById('veil');
    this.crossroad.busy = true;
    sfx.play(world === 'moto' ? 'rev' : 'whoosh');
    let swapResolve; const swapped = new Promise(r => swapResolve = r);
    const ride = this.crossroad.rideOut(world, {
      duration: 1.55,
      onSwap: () => {
        veil.classList.add('on', world);
        gsap.delayedCall(0.28, async () => {
          const rig = await rigP;
          this.leaveHome();
          this.mountStudio(rig);
          // roll in from the left of the studio
          const from = { x: -3.6 }; let last = from.x;
          rig.root.position.x = from.x;
          E.camera.position.set(1.6, 1.0, 5.2); E.controls.target.set(-0.4, 0.6, 0);
          this.studio.fly('threeQuarter', { duration: 1.5 });
          E.renderer.shadowMap.autoUpdate = true;
          gsap.to(from, { x: 0, duration: 1.35, ease: 'power3.out', onUpdate: () => { rig.root.position.x = from.x; rig.spin(from.x - last); last = from.x; }, onComplete: () => { E.renderer.shadowMap.autoUpdate = false; refreshShadows(); } });
          veil.classList.remove('on');
          setTimeout(() => veil.classList.remove('bike', 'moto'), 700);
          gsap.delayedCall(0.6, () => onReveal?.());
          swapResolve();
        });
      },
    });
    await ride; await swapped;
  },

  off() { this.leaveHome(); this.leaveStudio(); this.mode = 'off'; stop(); this.canvas?.classList.add('hidden'); setViewCenter(0.5, 0.5); },
};
