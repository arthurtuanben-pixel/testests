// Cire & Ferraille — point d'entrée : démarrage, boucle, caméra, déroulé d'une veillée.
import { THREE, PSXRenderer, G, setLight, setDefaultMap } from './psx.js';
import { TEX } from './textures.js';
import { loadModels, makeAllThumbs, thumb } from './models.js';
import { Sim } from './sim.js';
import { Board, BOARD_Y } from './board.js';
import { View } from './view.js';
import { UI, cardHTML, gd } from './ui.js';
import { CARDS } from './data/cards.js';
import { ENEMIES } from './data/enemies.js';
import { ZONES, ZONE_BY_ID, waveSummary, cellX, cellZ } from './data/zones.js';
import { loadSave, writeSave } from './save.js';
import { metaFromSave, LINES, pickLine } from './data/meta.js';
import { Hub } from './hub.js';
import { RELICS } from './data/relics.js';
import { CONTRACTS } from './data/contracts.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fr = (n) => String(Math.round(n * 100) / 100).replace('.', ',');

// audio de secours si le module manque
const NOAUDIO = { init() {}, resume() {}, sfx() {}, music() {}, setVolumes() {}, setIntensity() {}, ambience() {}, voice() {}, duck() {}, suspend() {}, ready: false };

function fallbackCabin() {
  // table nue + bougie : le jeu reste jouable même sans le décor complet
  const group = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(13, 0.6, 16, 13, 1, 16), new THREE.MeshBasicMaterial({ color: 0x2a1d15 }));
  m.position.y = -0.3; group.add(m);
  const pos = new THREE.Vector3(-5.3, 2.6, 1.2);
  let lit = true, level = 1;
  const noop = () => {};
  return {
    group, hotspots: {},
    update(t) { setLight(0, pos.x, pos.y, pos.z, 0xffa850, lit ? (1.5 + Math.sin(t * 11) * 0.12) * (0.55 + 0.45 * level) : 0, 26); },
    candle: { position: pos, setLevel(x) { level = x; }, setLit(b) { lit = b; }, flare: noop },
    host: { group: new THREE.Group(), headPos: new THREE.Vector3(0, 6.3, -8.2), lookAt: noop, setMood: noop, talk: noop, gesture: noop, eyes: noop, reveal: noop, visible: noop },
    shake: noop, flashWindow: noop, setSecret: noop,
  };
}

class Game {
  constructor() {
    this.canvas = document.getElementById('gl');
    this.save = loadSave();
    this.audio = NOAUDIO;
    this.state = 'boot';
    this.run = null;
    this.t = 0; this.last = 0;
    this.shakeAmt = 0;
    this.speed = 1; this.paused = false;
    this.barkT = 0;
    this.pd = null;
    this.cam = { pos: new THREE.Vector3(9, 9, 17), tgt: new THREE.Vector3(0, 3, -3), fov: 55, gpos: new THREE.Vector3(9, 9, 17), gtgt: new THREE.Vector3(0, 3, -3), gfov: 55, k: 2.2, name: 'large' };
    this.ptr = { x: 0, y: 0 };
  }

  // ------------------------------------------------------------------ démarrage
  async boot() {
    this.psx = new PSXRenderer(this.canvas);
    setDefaultMap(TEX.grain());
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.4, 160);
    this.fitCam = new THREE.PerspectiveCamera(50, 1, 0.4, 160);
    const [aud, cab] = await Promise.all([
      import('./audio.js').catch((e) => { console.warn('audio absent', e.message); return null; }),
      import('./cabin.js').catch((e) => { console.warn('cabane absente', e.message); return null; }),
      loadModels(),
    ]);
    if (aud && aud.audio) this.audio = aud.audio;
    try { this.cabin = cab ? cab.createCabin() : fallbackCabin(); if (cab && cab.applyCabinAtmosphere) cab.applyCabinAtmosphere(); } catch (e) { console.error('cabane en erreur', e); this.cabin = fallbackCabin(); }
    if (!cab || !cab.applyCabinAtmosphere) { G.uAmbient.value.setRGB(0.07, 0.06, 0.09); G.uFogColor.value.set(0x040307); G.uFogNear.value = 22; G.uFogFar.value = 60; }
    this.baseAmbient = G.uAmbient.value.clone();
    this.scene.add(this.cabin.group);
    this.ui = new UI({
      audio: this.audio,
      onAct: (a) => this.onAct(a),
      onCardTap: (i) => this.selectCard(i === this.ui.sel ? -1 : i),
      onCardHover: (i) => this.hoverCard(i),
      onDragStart: (i) => this.selectCard(i, true),
      onDragMove: (i, x, y) => this.boardHover(x, y),
      onDrop: (i, x, y, cancel) => this.dropCard(i, x, y, cancel),
      onTalk: (on) => this.cabin.host.talk(on),
    });
    this.hub = new Hub(this);
    this.applyOptions();
    this.resize();
    makeAllThumbs(this.psx.renderer);
    addEventListener('resize', () => this.resize());
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.audio.suspend && this.audio.suspend(); } else { this.audio.resume && this.audio.resume(); this.last = performance.now(); } });
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => { this.pd = { x: e.clientX, y: e.clientY }; this.firstGesture(); });
    c.addEventListener('pointermove', (e) => { this.ptr.x = (e.clientX / innerWidth) * 2 - 1; this.ptr.y = (e.clientY / innerHeight) * 2 - 1; if (this.run && e.pointerType !== 'touch') this.boardHover(e.clientX, e.clientY); });
    c.addEventListener('pointerup', (e) => { const p = this.pd; this.pd = null; if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 14) this.boardTap(e.clientX, e.clientY); });
    c.addEventListener('pointerleave', () => { if (this.run) this.run.board.hover(null); });
    document.addEventListener('pointerdown', () => this.firstGesture(), { once: false, capture: true });
    addEventListener('keydown', (e) => this.onKey(e));
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.paused = true; this.ui.modal('<div class="panel" style="width:min(460px,100%)"><h2>La bougie a vacillé</h2><p>L\'affichage 3D s\'est interrompu (le navigateur a repris la carte graphique). Ta progression est sauvegardée.</p><div class="row"><button class="btn or" data-a="r">Rallumer</button></div></div>', { r: () => location.reload() }); });
    addEventListener('contextmenu', (e) => { e.preventDefault(); if (this.run && !this.ui.modalOpen) this.clearSel(); });
    this.cabin.candle.setLit(true, true); this.cabin.host.eyes(1);
    requestAnimationFrame((n) => { this.last = n; this.loop(n); });
    document.getElementById('boot').classList.add('out');
    setTimeout(() => document.getElementById('boot').remove(), 900);
    window.__game = this; // pour les tests et la console
    const q = new URLSearchParams(location.search);
    if (q.get('run')) this.devRun(q); else this.title();
  }
  /** Mode de test : ?run=clairiere&auto=1&deck=full&speed=2&wave=5 — saute le titre, le bot peut jouer à ta place. */
  async devRun(q) {
    this.save = JSON.parse(JSON.stringify(this.save)); this.persist = () => {}; // ne touche pas à la vraie sauvegarde
    this.save.tutorial = 1;
    if (q.get('deck')) {
      const sets = { mid: ['cloueuse', 'cloueuse', 'mortier', 'guetteur', 'cracheur', 'lancebraise', 'bobine', 'machoires', 'pieux', 'chien', 'golem', 'allumette', 'lanterne', 'harpon'], late: ['cloueuse', 'guetteur', 'guetteur', 'rouilleur', 'lancebraise', 'bobine', 'paratonnerre', 'orgue', 'harpon', 'ruche', 'alambic', 'soufflet', 'golem', 'ours', 'glyphe', 'cloche', 'lanterne', 'cracheur'] };
      this.save.deck = sets[q.get('deck')] || q.get('deck').split(',');
      for (const id of this.save.deck) this.save.collection[id] = 1;
    }
    if (q.get('rich')) { this.save.ferraille = 2000; this.save.noyaux = 9; for (const z of ['clairiere', 'marais', 'col']) this.save.zones[z] = { best: 9, cleared: true, runs: 3 }; this.save.stats.extracted = 6; this.save.upgrades = { meche: 2, tisonnier: 1, foyer: 2 }; }
    if (q.get('run') === 'hub') { this.state = 'hub'; if (q.get('ending')) this.hub.ending(); else this.hub.open(); return; }
    this.startRun(q.get('run'));
    const sim = this.run.sim;
    if (q.get('speed')) this.speed = Number(q.get('speed'));
    if (q.get('wave')) { sim.wave = Number(q.get('wave')); sim.wavesCleared = sim.wave; sim.braise += sim.wave * 4; sim.nextWave = sim._makeWave(sim.wave); }
    if (q.get('end')) {
      // force une fin de veillée pour vérifier les écrans de bilan
      setTimeout(() => {
        sim.bag.ferraille = 240; sim.bag.noyaux = 1; sim.bag.cards = ['bobine', 'cloueuse']; sim.wavesCleared = 5; sim.stats.kills = 61; sim.stats.dmg = { mortier: 900, cloueuse: 420, allumette: 80 };
        const e = q.get('end');
        if (e === 'perdu') { sim.flame = 0; sim._end('perdu'); } else if (e === 'gagne') { sim.bossDown = true; sim.wave = sim.zone.waves; sim.wavesCleared = sim.zone.waves; sim._end('gagne'); } else { sim.phase = 'choix'; sim.leave(); }
      }, 1500);
    }
    if (q.get('auto')) {
      const { botPrep, botWave } = await import('./bot.js');
      const r = this.run;
      const tick = () => {
        if (this.run !== r) return;
        if (sim.phase === 'prep') { botPrep(sim); sim.startWave(); }
        else if (sim.phase === 'vague') botWave(sim);
        else if (sim.phase === 'recompense') { this.ui.closeModal(); sim.pickReward(0); }
        else if (sim.phase === 'choix') { this.ui.closeModal(); sim.stay(); }
        setTimeout(tick, 400);
      };
      tick();
    }
  }
  firstGesture() {
    if (this._gest) return; this._gest = true;
    this.audio.init(); this.audio.resume();
    this.applyOptions();
    this.audio.ambience(true);
    if (this.state === 'title') this.audio.music('title'); else if (this.state === 'hub') this.audio.music('hub');
  }
  applyOptions() {
    const o = this.save.options;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    this.psx.setQuality({ resH: Math.max(200, o.res - (this.autoDrop || 0) * 60), crt: o.crt, dither: o.dither, maxDpr: this.autoDrop ? 1 : coarse ? 1.5 : 2 });
    document.documentElement.style.setProperty('--crt', String(o.crt));
    this.audio.setVolumes({ master: o.master, music: o.music, sfx: o.sfx });
    if (this.run) this.run.view.setQuality(this.psx.lowH, this.camera.fov);
  }
  persist() { writeSave(this.save); }

  resize() {
    const w = innerWidth, hh = innerHeight;
    this.psx.resize(w, hh);
    this.camera.aspect = w / hh; this.camera.updateProjectionMatrix();
    this.portrait = w / hh < 0.85;
    const cw = Math.round(Math.max(hh < 480 ? 58 : w < 520 ? 84 : 74, Math.min(132, w * 0.085, hh * 0.155)));
    document.documentElement.style.setProperty('--cw', cw + 'px'); document.documentElement.style.setProperty('--ch', Math.round(cw * 1.41) + 'px');
    if (this.cam.name) this.setCam(this.cam.name, true);
    if (this.ui) this.ui.relayout();
    if (this.run) this.run.view.setQuality(this.psx.lowH, this.camera.fov);
  }

  // ------------------------------------------------------------------ caméra
  camPreset(name) {
    const a = this.camera.aspect;
    if (name === 'jeu') return this.fitBoard();
    if (name === 'hote') return a < 0.85 ? { pos: [0, 8.2, 13], tgt: [0, 5.2, -8], fov: 58 } : { pos: [0, 7.2, 9.5], tgt: [0, 5.6, -8], fov: 50 };
    if (name === 'hoteModal') return a < 0.85 ? { pos: [0, 9.5, 10], tgt: [0, 0.5, -5.3], fov: 60 } : { pos: [0, 6.6, 6.4], tgt: [0, 0.6, -5.3], fov: 50 };
    if (name === 'large') return a < 0.85 ? { pos: [4, 12, 24], tgt: [0, 3.5, -4], fov: 62 } : { pos: [9, 9, 17], tgt: [0, 3, -3], fov: 55 };
    if (name === 'titre') return a < 0.85 ? { pos: [0.6, 7.4, 5.5], tgt: [0, 3.9, -8], fov: 54 } : { pos: [4, 7.6, 11.5], tgt: [-5.5, 4.4, -8], fov: 50 };
    const hs = this.cabin.hotspots && this.cabin.hotspots[name];
    if (hs) return { pos: hs.cam.toArray(), tgt: hs.target.toArray(), fov: a < 0.85 ? 62 : 50 };
    return { pos: [9, 9, 17], tgt: [0, 3, -3], fov: 55 };
  }
  setCam(name, instant = false, k = 2.2) {
    const p = this.camPreset(name); const c = this.cam;
    c.name = name; c.k = k;
    c.gpos.fromArray(p.pos); c.gtgt.fromArray(p.tgt); c.gfov = p.fov;
    const hs = this.cabin.hotspots && this.cabin.hotspots[name];
    if (hs && name !== 'table') setLight(5, (p.pos[0] + hs.pos.x) / 2, (p.pos[1] + hs.pos.y) / 2 + 2, (p.pos[2] + hs.pos.z) / 2, 0xffc890, 0.85, 26); else if (name === 'large') setLight(5, 8, 11, 12, 0xffc890, 0.5, 46); else setLight(5, 0, 0, 0, 0x000000, 0, 1);
    if (instant) { c.pos.copy(c.gpos); c.tgt.copy(c.gtgt); c.fov = c.gfov; }
  }
  /** Cadre la maquette dans la zone libre de l'écran, quel que soit le format. */
  fitBoard() {
    const a = this.camera.aspect; const H = innerHeight, W = innerWidth;
    // téléphone en paysage : la maquette pivote d'un quart de tour pour occuper la largeur (les machines vont de droite à gauche)
    const rot = a > 1.5 && H < 520;
    this.rot = rot;
    const base = rot ? { pos: [8.5, 12.5, 0], tgt: [0, 0, 0], fov: 44 }
      : a < 0.85 ? { pos: [0, 17, 8.5], tgt: [0, 0, -1.2], fov: 60 } : a < 1.3 ? { pos: [0, 14, 11], tgt: [0, 0, -1], fov: 54 } : { pos: [0, 12.2, 9.6], tgt: [0, 0, -0.7], fov: 48 };
    const cs = getComputedStyle(document.documentElement);
    const ch = parseFloat(cs.getPropertyValue('--ch')) || 134;
    const topPx = a < 0.85 ? 150 : H < 480 ? 42 : 56, botPx = ch + (a < 0.85 ? 44 : H < 480 ? 6 : 14);
    const nT = 1 - (2 * topPx) / H, nB = -1 + (2 * botPx) / H;
    const nL = rot ? -1 + (2 * 226) / W : -0.97, nR = rot ? 1 - (2 * 150) / W : 0.97;
    const cam = this.fitCam; cam.aspect = a; cam.fov = base.fov; cam.updateProjectionMatrix();
    const tgt = new THREE.Vector3().fromArray(base.tgt); const dir = new THREE.Vector3().fromArray(base.pos).sub(tgt); const dist = dir.length(); dir.normalize();
    const pts = [];
    for (const x of [-3.85, 3.85]) for (const z of [-4.85, 4.85]) pts.push(new THREE.Vector3(x, 0.1, z));
    for (const x of [-3.5, 3.5]) { pts.push(new THREE.Vector3(x, rot ? 1.2 : 1.5, -4.5)); pts.push(new THREE.Vector3(x, 1.0, 4.6)); }
    const v = new THREE.Vector3();
    // dv : décalage le long de l'axe « profondeur à l'écran », dh : le long de l'axe « largeur à l'écran »
    const AV = rot ? 'x' : 'z', AH = rot ? 'z' : 'x';
    const box = (m, dv, dh) => {
      cam.position.copy(tgt).addScaledVector(dir, dist * m); cam.position[AV] += dv; cam.position[AH] += dh;
      v.copy(tgt); v[AV] += dv; v[AH] += dh;
      cam.lookAt(v); cam.updateMatrixWorld(true);
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of pts) { v.copy(p).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      return { w: x1 - x0, h: y1 - y0, cy: (y0 + y1) / 2, cx: (x0 + x1) / 2 };
    };
    let m = 1, dv = 0, dh = 0;
    for (let i = 0; i < 18; i++) {
      let b = box(m, dv, dh);
      const s = Math.max(b.w / (nR - nL), b.h / (nT - nB));
      m = Math.min(2.6, Math.max(0.45, m * Math.pow(s, 0.85)));
      b = box(m, dv, dh);
      const bv = box(m, dv + 0.2, dh); const d = (bv.cy - b.cy) / 0.2;
      if (Math.abs(d) > 1e-4) dv = Math.max(-6, Math.min(6, dv - ((b.cy - (nT + nB) / 2) / d) * 0.8));
      if (rot) { b = box(m, dv, dh); const bh = box(m, dv, dh + 0.2); const e = (bh.cx - b.cx) / 0.2; if (Math.abs(e) > 1e-4) dh = Math.max(-6, Math.min(6, dh - ((b.cx - (nL + nR) / 2) / e) * 0.8)); }
    }
    box(m, dv, dh);
    const t2 = tgt.clone(); t2[AV] += dv; t2[AH] += dh;
    return { pos: cam.position.toArray(), tgt: t2.toArray(), fov: base.fov };
  }
  project(v3) { const v = v3.clone().project(this.camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }; }
  shake(s) { const k = this.save.options.shake; this.shakeAmt = Math.min(1.2, Math.max(this.shakeAmt, s * k)); if (s > 0.3) this.cabin.shake(Math.min(1, s * k)); }
  fade(to, ms = 600) {
    const u = this.psx.postUniforms.uFade; const from = u.value; const t0 = performance.now();
    return new Promise((res) => { const step = () => { const f = Math.min(1, (performance.now() - t0) / ms); u.value = from + (to - from) * f; if (f < 1) requestAnimationFrame(step); else res(); }; step(); });
  }

  // ------------------------------------------------------------------ boucle
  loop(now) {
    requestAnimationFrame((n) => this.loop(n));
    let dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (dt <= 0) return;
    this.t += dt; G.uTime.value = this.t;
    const run = this.run;
    if (run) {
      const sim = run.sim;
      const steps = this.paused || this.ui.modalOpen ? 0 : (sim.phase === 'vague' ? this.speed : 1);
      for (let i = 0; i < steps; i++) sim.update(this.speedHold ? dt * 0.18 : dt);
      run.view.update(dt * Math.max(1, steps));
      run.board.update(this.t, dt);
      this.syncRun(dt);
    }
    this.cabin.update(this.t, dt);
    // caméra
    const c = this.cam; const k = Math.min(1, dt * c.k);
    c.pos.lerp(c.gpos, k); c.tgt.lerp(c.gtgt, k); c.fov += (c.gfov - c.fov) * k;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.2);
    const sh = this.shakeAmt * this.shakeAmt;
    const cam = this.camera;
    cam.position.copy(c.pos);
    let follow = 0;
    if (run && run.sim.phase === 'vague' && !this.portrait && !this.rot && c.name === 'jeu' && run.sel < 0 && !run.selUnit && !this.ui.drag && run.sim.enemies.length) {
      let zs = 0, n = 0; for (const e of run.sim.enemies) { zs += e.z; n++; }
      follow = Math.max(-1, Math.min(1, (zs / n) / 4.5)); // −1 : tout au fond, +1 : à la porte
    }
    this.camFollow = (this.camFollow || 0) + (follow - (this.camFollow || 0)) * Math.min(1, dt * 1.6);
    const cf = this.camFollow;
    cam.position.z += cf * 1.5; cam.position.y -= Math.abs(cf) * 0.9;
    this.camKick = Math.max(0, (this.camKick || 0) - dt * 0.75);
    const ck = this.camKick * this.camKick * (3 - 2 * this.camKick);
    cam.position.y += ck * 1.6; cam.position.z += ck * 2.2;
    cam.position.x += Math.sin(this.t * 0.5) * 0.05 + this.ptr.x * 0.12 + (Math.random() - 0.5) * sh * 0.5;
    cam.position.y += Math.sin(this.t * 0.37) * 0.04 + (Math.random() - 0.5) * sh * 0.5;
    if (Math.abs(cam.fov - c.fov) > 0.01) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
    cam.lookAt(c.tgt.x + this.ptr.x * 0.25, c.tgt.y - this.ptr.y * 0.15 + ck * 1.2, c.tgt.z - ck * 2.6 + cf * 1.7);
    this.psx.postUniforms.uShake.value = sh;
    if (this.psx.postUniforms.uFlashAmt) this.psx.postUniforms.uFlashAmt.value = Math.max(0, this.psx.postUniforms.uFlashAmt.value - dt * 2.4);
    // le Cirier suit le curseur du regard, ou la maquette
    if (run && run.look) this.cabin.host.lookAt(run.look.x, run.look.y, run.look.z); else this.cabin.host.lookAt(c.pos.x + this.ptr.x * 4, c.pos.y - 1, c.pos.z);
    this.psx.render(this.scene, cam);
    this.frames = (this.frames || 0) + 1;
    // qualité adaptative : si l'appareil peine (moins de ~35 i/s pendant 2 s), on allège une fois, puis deux
    if (!navigator.webdriver && !document.hidden) {
      this.ftAcc = (this.ftAcc || 0) + dt; this.ftN = (this.ftN || 0) + 1;
      if (this.ftN >= 90) { const avg = this.ftAcc / this.ftN; this.ftAcc = 0; this.ftN = 0; if (avg > 0.029 && (this.autoDrop || 0) < 2 && this.t > 4) { this.autoDrop = (this.autoDrop || 0) + 1; this.applyOptions(); } }
    }
  }

  // ------------------------------------------------------------------ titre
  title() {
    this.state = 'title';
    if (this.fond) this.fond.ecran('titre', 0.8);
    this.setCam('titre', true);
    this.cabin.host.setMood('calme');
    const has = this.save.tutorial > 0;
    this.ui.screen(`<div class="title">
      <h1>Cire <span>&amp;</span><br>Ferraille</h1>
      <p class="tag">Une cabane. Une bougie. Un hôte. Et dehors, des machines qui tombent du ciel.</p>
      <div class="menu">
        <button class="btn or" data-a="play">${has ? 'Reprendre la veillée' : 'Commencer la veillée'}</button>
        <button class="btn" data-a="options">Réglages</button>
        ${has ? '<button class="btn petit" data-a="credits">Crédits</button>' : ''}
      </div>
      <div class="foot">Tower defense · cartes · extraction — joue au casque, dans le noir.</div>
    </div>`, {
      play: () => this.startFromTitle(),
      options: () => { this.fond && this.fond.ecran('options', 0.8); this.hub.options(() => this.title()); },
      credits: () => { this.fond && this.fond.ecran('options', 0.8); this.hub.credits(() => this.title()); },
    }, 'titre');
    const pb = this.ui.el.screen.querySelector('[data-a="play"]');
    if (pb) { pb.addEventListener('pointerenter', () => { this.cabin.host.setMood('avide'); this.cabin.candle.flare(0.8); }); pb.addEventListener('pointerleave', () => this.cabin.host.setMood('calme')); }
    this.audio.music('title');
    this.titleBg();
  }
  /** Fond de l'écran-titre : braises sous la cendre, fabriqué avec le labo « Fonds d'accueil ». */
  async titleBg() {
    if (this.fond || this._fondBusy) return;
    this._fondBusy = true;
    try {
      const { creerFond } = await import('./fond-accueil.mjs');
      const cv = document.getElementById('titlebg');
      cv.style.display = 'block'; cv.style.opacity = '0';
      const fond = creerFond(cv, { finesse: 0.6 });
      fond.regler({ equilibre: -0.42, contraste: 1.35, vignette: 0.8, vitesse: 0.22 });
      fond.suivre('.title .btn'); fond.texte('.title h1, .title .menu');
      this.fond = fond;
      requestAnimationFrame(() => { cv.style.opacity = ''; });
      if (this.state !== 'title') this.titleBgOff(true);
    } catch (e) { console.warn('fond du titre indisponible', e); }
    this._fondBusy = false;
  }
  async titleBgOff(instant) {
    const f = this.fond; if (!f) return;
    this.fond = null;
    const cv = document.getElementById('titlebg');
    if (!instant) { try { await Promise.race([f.jouer(), wait(1800)]); } catch (e) { /* tant pis */ } }
    cv.style.opacity = '0';
    setTimeout(() => { try { f.detruire(); } catch (e) { /* rien */ } cv.style.display = 'none'; cv.style.opacity = ''; }, instant ? 0 : 350);
  }
  async startFromTitle() {
    this.firstGesture();
    this.audio.sfx('match_strike', { vol: 0.5 });
    this.ui.closeScreen();
    await this.titleBgOff();
    if (this.save.tutorial === 0) { await this.intro(); this.startRun('clairiere', { tutorial: true }); } else this.hub.open();
  }
  async intro() {
    const cab = this.cabin, A = this.audio;
    this.state = 'intro';
    await this.fade(1, 500);
    A.music('none');
    cab.candle.setLit(false, true); cab.host.eyes(0);
    this.setCam('hote', true);
    await wait(700);
    A.sfx('match_strike'); await wait(650);
    cab.candle.setLit(true); A.sfx('candle_light');
    this.fade(0, 1600);
    await wait(1500);
    cab.host.eyes(1); A.sfx('secret', { vol: 0.6, pitch: 0.7 }); cab.host.gesture('pencher');
    await wait(500);
    A.music('prep');
    await this.ui.say(LINES.intro.slice(0, 2), { block: true });
    this.setCam('jeu', false, 1.6);
    cab.host.gesture('pointer');
    await this.ui.say(LINES.intro.slice(2), { block: true });
  }

  // ------------------------------------------------------------------ veillée
  startRun(zoneId, { tutorial = false } = {}) {
    const zone = ZONE_BY_ID[zoneId] || ZONES[0];
    const save = this.save;
    const opts = { zone, deck: [...save.deck], levels: { ...save.collection }, seed: (Date.now() & 0xffffff) + save.stats.runs * 13, meta: metaFromSave(save) };
    if (tutorial) {
      // première veillée guidée : pioche (lue depuis la fin) et premières vagues écrites à la main
      opts.noShuffle = true; opts.noOffers = true; opts.noContract = true;
      opts.deck = ['chien', 'cloueuse', 'machoires', 'mortier', 'allumette', 'cloueuse', 'chien', 'mortier', 'chevre', 'allumette', 'machoires', 'cloueuse'];
      opts.meta.handStart = 3; opts.meta.braiseStart = 5;
      opts.waveOverride = (w) => (w === 0 ? { index: 0, groups: [{ type: 'tique', count: 6, gap: 0.38, delay: 0, path: 0 }] } : w === 1 ? { index: 1, groups: [{ type: 'glaneur', count: 3, gap: 1.6, delay: 0, path: 0 }, { type: 'tique', count: 6, gap: 0.4, delay: 4, path: 0 }, { type: 'levrier', count: 1, gap: 1, delay: 8, path: 0 }] } : null);
    }
    if (this.run) this.endRunScene();
    const sim = new Sim(opts);
    const board = new Board(sim);
    this.scene.add(board.group);
    const view = new View(this.scene, sim, board, {
      audio: this.audio,
      shake: (s) => this.shake(s),
      floater: (v3, text, cls) => { const p = this.project(v3); this.ui.floater(p.x, p.y, text, cls); },
      onLoot: (n, kind) => { this.audio.sfx(kind === 'noyau' ? 'loot_core' : 'loot', { vol: 0.5 }); this.run.shownBag = Math.min(sim.bag.ferraille, (this.run.shownBag || 0) + n); },
      onEvent: (ev) => this.onSimEvent(ev),
      onBoss: (e) => this.onBoss(e),
      onFlash: (f, color) => { const u = this.psx.postUniforms; if (u.uFlashAmt) { u.uFlashAmt.value = Math.max(u.uFlashAmt.value, f * this.save.options.shake); u.uFlashColor.value.set(color); } },
      bagPos: new THREE.Vector3(5.4, 0.7, -1),
      candlePos: this.cabin.candle.position,
    });
    view.setQuality(this.psx.lowH, this.camera.fov);
    this.run = { sim, board, view, zone, tutorial, sel: -1, selUnit: null, shownBag: 0, look: new THREE.Vector3(0, 0, 0), tuto: tutorial ? { step: 0 } : null, hbT: 0, lastHandLen: 0, idle: 0 };
    this.state = 'run'; this.speed = tutorial ? 1 : this.save.options.speed || 1; this.paused = false; this.speedHold = false;
    // lumière propre à la maquette (index 4) : elle luit doucement, comme par magie
    const acc = new THREE.Color(zone.palette.accent).lerp(new THREE.Color(0xffd0a0), 0.45);
    setLight(4, 0, 7.2, 0.8, acc, 0.92, 18);
    G.uAmbient.value.setRGB(...zone.palette.amb);
    this.ui.closeScreen(); this.ui.closeModal();
    this.ui.show('hud', 'hand', 'actions'); this.ui.select(-1); this.ui._handKey = ''; this.ui._hudKey = ''; this.ui._actKey = '';
    this.setCam('jeu', !tutorial, 1.8);
    this.cabin.candle.setLit(true); this.cabin.candle.setLevel(1); this.cabin.host.eyes(1); this.cabin.host.setMood('calme'); this.cabin.host.visible(true);
    if (this.cabin.host.lean) this.cabin.host.lean(1);
    if (this.cabin.setLoot) this.cabin.setLoot(0.15);
    this.audio.music('prep'); this.audio.setIntensity(0);
    this.psx.postUniforms.uDesat.value = 0; this.psx.postUniforms.uPulse.value = 0;
    save.stats.runs++; this.persist();
    if (tutorial) this.tutorial(); else { this.ui.banner(zone.name, zone.sub); this.bark('zone.' + zone.id, true); if (sim.contract) setTimeout(() => { if (this.run && this.run.sim === sim) this.ui.say('Un contrat : « ' + CONTRACTS[sim.contract.id].name + ' ». ' + CONTRACTS[sim.contract.id].text + ' Un noyau si tu le tiens.', { hold: 5200, bark: true }); }, 6500); if (zone.modText && zone !== ZONES[0]) setTimeout(() => { if (this.run && this.run.zone === zone) this.ui.toast(zone.modText); }, 3200); }
  }
  endRunScene() {
    const r = this.run; if (!r) return;
    r.view.dispose(); r.board.dispose();
    this.run = null;
    if (this.cabin.host.lean) this.cabin.host.lean(0);
    if (this.cabin.setLoot) this.cabin.setLoot(0.3);
    setLight(4, 0, 0, 0, 0x000000, 0, 1);
    G.uAmbient.value.copy(this.baseAmbient);
    this.psx.postUniforms.uPulse.value = 0;
    this.ui.hide('hud', 'hand', 'actions', 'wave', 'detail'); this.ui.pointer(null);
  }

  /** Une réplique courte, non bloquante, espacée des précédentes. */
  bark(key, force = false, mood) {
    if (this.run && this.run.sim.outcome) return false;
    if (!force && (this.t - this.barkT < 9 || this.ui.talking)) return false;
    const line = pickLine(key); if (!line) return false;
    this.barkT = this.t;
    if (mood) this.cabin.host.setMood(mood);
    this.ui.say(line, { hold: Math.max(1800, line.length * 60), bark: !!this.run });
    return true;
  }

  syncRun(dt) {
    const r = this.run, sim = r.sim, ui = this.ui;
    const z = r.zone;
    r.shownBag = Math.min(sim.bag.ferraille, r.shownBag);
    if (sim.phase !== 'vague') r.shownBag = sim.bag.ferraille;
    ui.setHud({ flame: sim.flame, flameMax: sim.flameMax, braise: sim.braise, wave: sim.wave, waves: z.waves, bag: r.shownBag, mult: sim.mult(), noyaux: sim.bag.noyaux, cards: sim.bag.cards.length, speed: this.paused ? 0 : this.speed, zoneName: z.name });
    const fresh = sim.hand.length > r.lastHandLen ? r.lastHandLen : -1; r.lastHandLen = sim.hand.length;
    if (r.sel >= sim.hand.length) this.selectCard(-1);
    ui.setHand(sim.hand, sim.braise, sim.levels, fresh);
    const acts = [];
    const canDraw = sim.braise >= sim.drawCost() && sim.hand.length < 8 && (sim.draw.length + sim.discard.length > 0);
    const tut = r.tuto && r.tuto.step < 3;
    if (sim.phase === 'prep') {
      if (!tut || r.tuto.step === 2) acts.push({ id: 'bell', label: sim.nextWave && sim.nextWave.boss ? 'Sonner : BOSS' : 'Sonner la cloche', sub: 'vague ' + (sim.wave + 1), cls: sim.nextWave && sim.nextWave.boss ? 'rouge' : 'or' });
      if (!r.tuto || r.tuto.step >= 9) acts.push({ id: 'draw', label: 'Piocher', sub: sim.drawCost() + ' braise' + (sim.drawCost() > 1 ? 's' : ''), cls: 'petit', disabled: !canDraw });
      if (!r.tuto && sim.wavesCleared > 0) acts.push({ id: 'leave', label: 'Partir', sub: Math.round(sim.bag.ferraille * sim.mult()) + ' ferraille', cls: 'petit froid' });
    } else if (sim.phase === 'vague' && (!r.tuto || r.tuto.step >= 9)) { acts.push({ id: 'attise', label: 'Attiser', sub: sim.stoked ? (sim.stoke > 0 ? 'tes tourelles s\'emballent' : 'déjà fait cette vague') : '6 s de furie, puis 1,5 s de souffle', cls: sim.stoked ? 'petit' : 'rouge', disabled: sim.stoked }); acts.push({ id: 'draw', label: 'Piocher', sub: sim.drawCost() + ' braise' + (sim.drawCost() > 1 ? 's' : ''), cls: 'petit', disabled: !canDraw }); }
    ui.setActions(ui.el.detail.classList.contains('hidden') ? acts : acts.filter((a) => a.id === 'bell' || a.id === 'attise'));
    // présage : la prochaine vague rejouée d'avance, sans tes rituels (recalculé quand la maquette change)
    if (sim.phase === 'prep' || sim.phase === 'choix') {
      const fk = sim.wave + '|' + sim.units.length + '|' + sim.uid + '|' + sim.relics.size + '|' + sim.flame;
      if (r.fcKey !== fk && !(r.tuto && r.tuto.step < 9)) { r.fcKey = fk; try { r.fc = sim.forecast(); } catch (e) { r.fc = null; } }
    }
    const fc = r.fc; let fcHtml = '';
    if (fc && sim.phase === 'prep' && !(r.tuto && r.tuto.step < 9)) fcHtml = `<div class="presage ${fc.dead ? 'bad' : fc.lost ? 'mid' : 'ok'}" data-tip="<b>Présage</b>Ce que donnerait la prochaine vague si tu ne touchais plus à rien : ni rituel, ni attise, ni carte de plus.">${this.presage(fc)}</div>`;
    const ct = sim.contract; const cd = ct && CONTRACTS[ct.id];
    const ctHtml = ct ? `<div class="contrat ${ct.done ? 'done' : ''}" data-tip="<b>Contrat : ${cd.name}</b>${cd.text}<br>Tenu, il met 1 noyau dans ton sac.">${ct.done ? '✓' : '◆'} ${cd.name} ${ct.done ? '' : ct.n + '/' + cd.goal}</div>` : '';
    if (sim.phase === 'prep' && sim.nextWave && !(r.tuto && r.tuto.step < 2)) { if (r._sumOf !== sim.nextWave) { r._sumOf = sim.nextWave; r._sum = waveSummary(sim.nextWave); } ui.setWaveBox(r._sum, sim.nextWave.boss ? 'Elle arrive…' : 'Vague ' + (sim.wave + 1) + ' : ce qui tombe', this.save.seen, fcHtml + ctHtml); }
    else if (sim.phase === 'vague') { const left = sim.spawnQueue.length + sim.enemies.length; ui.setWaveBox([], left ? 'Restent : ' + left : '…', null, ctHtml); } else ui.setWaveBox(null);
    ui.setRelics([...sim.relics].map((id) => RELICS[id]), sim.phase === 'prep' || sim.phase === 'vague');
    let boss = null; for (const e of sim.enemies) if (e.def.boss) boss = e;
    ui.setBoss(boss && !sim.outcome ? boss.def.name : null, boss ? boss.hp / boss.maxHp : 0, boss && boss.shieldOn);
    // bougie et danger
    this.cabin.candle.setLevel(sim.flame / sim.flameMax);
    if (this.cabin.setLoot) this.cabin.setLoot(Math.min(1, 0.15 + r.shownBag / 260));
    const low = sim.flame <= 1 && (sim.phase === 'vague' || sim.phase === 'prep');
    this.psx.postUniforms.uPulse.value = low ? 0.28 + 0.2 * Math.sin(this.t * 5) : 0;
    if (low && sim.phase === 'vague') { r.hbT -= dt; if (r.hbT <= 0) { r.hbT = 0.85; this.audio.sfx('heartbeat'); } }
    if (sim.phase === 'vague') { const n = sim.enemies.length; this.audio.setIntensity(Math.min(1, n / 18 + (sim.currentWave && sim.currentWave.boss ? 0.5 : 0))); }
    // regard du Cirier : la machine la plus avancée, sinon le centre
    let lead = null; for (const e of sim.enemies) if (!lead || e.d > lead.d) lead = e;
    if (lead) r.look.set(lead.x, 0.5, lead.z); else r.look.set(0, 0, 1);
    // conseil d'inactivité
    if (sim.phase === 'prep' && !r.tuto) { r.idle += dt; if (r.idle > 40) { r.idle = 0; this.bark('idle'); } } else r.idle = 0;
    // flèche du tutoriel
    if (r.tuto) this.tutoPointer();
    // détail d'unité : garde les valeurs fraîches
    if (r.selUnit) { if (!r.selUnit.alive) this.clearSel(); else if ((this.frames & 15) === 0) ui.detailUnit(r.selUnit, this.refundOf(r.selUnit)); }
  }
  presage(fc) {
    if (fc.dead) return '☠ Présage : la flamme mourra';
    if (fc.boss && fc.lost) return 'Présage : le maître atteindra la porte (−' + fc.lost + ')';
    if (!fc.lost) return 'Présage : la porte tiendra';
    return 'Présage : ' + fc.lost + ' flamme' + (fc.lost > 1 ? 's' : '') + ' soufflée' + (fc.lost > 1 ? 's' : '');
  }
  refundOf(u) { return u.def.sacrifice ? Math.max(Math.floor(u.def.cost / 2), u.def.sacrifice.braise) : Math.floor(u.def.cost / 2); }

  // ------------------------------------------------------------------ entrées sur la maquette
  cellAt(x, y) { const r = this.run; if (!r) return null; return r.board.pick((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1, this.camera); }
  boardHover(x, y) {
    const r = this.run; if (!r) return false;
    const cell = this.cellAt(x, y);
    const sim = r.sim;
    if (r.sel >= 0 && sim.hand[r.sel]) {
      const id = sim.hand[r.sel], def = CARDS[id];
      if (!cell) { r.board.hover(null); return false; }
      const ok = !sim.whyNot(id, cell);
      r.board.hover(cell, ok, def.type === 'tourelle' ? def.range : def.markAura || (def.fly ? def.range : 0), def.type === 'rituel' && def.target === 'zone' ? def.radius : def.type === 'piege' && (def.splash || def.radius) ? (def.splash || def.radius) : 0);
      return true;
    }
    if (!r.selUnit) r.board.hover(cell && sim.cell(cell.c, cell.r).unit ? cell : null, true, 0);
    return !!cell;
  }
  boardTap(x, y) {
    const r = this.run; if (!r || this.ui.modalOpen) return;
    const cell = this.cellAt(x, y); const sim = r.sim;
    if (r.sel >= 0) {
      const id = sim.hand[r.sel]; const def = CARDS[id];
      if (!cell) { this.selectCard(-1); return; }
      if (def.type === 'rituel' && def.target === 'aucune') { this.playSel(null); return; }
      this.playSel(this.snapCell(id, cell));
      return;
    }
    if (cell) { const u = sim.cell(cell.c, cell.r).unit; if (u) { this.selectUnit(u); return; } }
    this.clearSel();
  }
  /** Si la case touchée n'est pas valable, prend la case valable la plus proche du point touché (moins d'une case). */
  snapCell(id, cell) {
    const sim = this.run.sim; const def = CARDS[id];
    if (!cell || !sim.whyNot(id, cell) || (def.type === 'rituel' && def.target === 'zone')) return cell;
    let best = cell, bd = 0.95 * 0.95;
    for (const v of sim.validCells(id)) { const dx = cellX(v.c) - cell.x, dz = cellZ(v.r) - cell.z; const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = v; } }
    return best;
  }
  /** Petit vol de la carte, de la main jusqu'à la case visée (ou vers la bougie pour un rituel sans cible). */
  flyCard(i, cell) {
    const el = this.ui.el.hand.children[i]; if (!el) return;
    const b = el.getBoundingClientRect();
    const to = cell ? this.project(new THREE.Vector3(cellX(cell.c), BOARD_Y + 0.3, cellZ(cell.r))) : this.project(this.cabin.candle.position.clone());
    const g = el.cloneNode(true); g.className = el.className.replace('sel', '').replace('drag', '') + ' fly'; g.style.cssText = `position:fixed;left:${b.left}px;top:${b.top}px;margin:0;z-index:58;pointer-events:none;transform-origin:50% 50%;transition:transform .22s cubic-bezier(.3,.1,.3,1),opacity .22s ease-in;`;
    document.body.appendChild(g);
    requestAnimationFrame(() => { g.style.transform = `translate(${to.x - b.left - b.width / 2}px, ${to.y - b.top - b.height / 2}px) scale(.22) rotate(${(Math.random() - 0.5) * 40}deg)`; g.style.opacity = '0.2'; });
    setTimeout(() => g.remove(), 260);
  }
  playSel(cell, noFly = false) {
    const r = this.run, sim = r.sim; const i = r.sel; const id = sim.hand[i];
    const why = sim.whyNot(id, cell);
    if (why) { this.ui.toast(why); this.audio.sfx('card_invalid'); return false; }
    if (!noFly) this.flyCard(i, cell);
    sim.playCard(i, cell);
    this.audio.sfx('card_place');
    const def = CARDS[id];
    if (def.type === 'rituel') this.cabin.host.setMood(def.tags.includes('sacrifice') ? 'avide' : 'amuse');
    this.selectCard(-1);
    r.idle = 0;
    return true;
  }
  selectCard(i, fromDrag = false) {
    const r = this.run; if (!r) return;
    const sim = r.sim;
    r.selUnit = null;
    if (i < 0 || !sim.hand[i]) { r.sel = -1; this.ui.select(-1); r.board.showValid(null); r.board.hover(null); this.ui.hideDetail(); return; }
    r.sel = i; this.ui.select(i);
    const id = sim.hand[i], def = CARDS[id];
    if (!fromDrag) this.audio.sfx('card_select');
    const noTarget = def.type === 'rituel' && def.target === 'aucune';
    const zone = def.type === 'rituel' && def.target === 'zone';
    r.board.showValid(noTarget || zone || sim.braise < def.cost ? null : sim.validCells(id));
    r.board.hover(null);
    let extra = '';
    if (sim.braise < def.cost) extra = `<p class="danger">Il te manque ${def.cost - sim.braise} braise${def.cost - sim.braise > 1 ? 's' : ''}.</p>`;
    else if (noTarget) extra = '<div class="row"><button class="btn or petit" data-act="cast">Lancer le rituel</button></div>';
    else extra = `<p class="hint">${def.type === 'tourelle' ? 'Touche une case hors du chemin.' : def.type === 'rituel' ? (def.target === 'zone' ? 'Touche la zone à viser.' : 'Touche une de tes cartes posées.') : 'Touche une case du chemin.'}</p>`;
    this.ui.detailCard(id, sim.cardLevel(id), extra);
  }
  hoverCard(i) {
    const r = this.run; if (!r || r.sel >= 0 || r.selUnit) return;
    if (i < 0) { this.ui.hideDetail(); return; }
    const id = r.sim.hand[i]; if (id) this.ui.detailCard(id, r.sim.cardLevel(id));
  }
  dropCard(i, x, y, cancel) {
    const r = this.run; if (!r) return;
    if (cancel) { this.selectCard(-1); return; }
    const id = r.sim.hand[i]; const def = CARDS[id]; if (!def) return;
    r.sel = i;
    const cell = this.cellAt(x, y);
    const handTop = innerHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ch')) || 134) - 30;
    if (def.type === 'rituel' && def.target === 'aucune') { if (y < handTop) this.playSel(null, true); else this.selectCard(i, true); return; }
    if (cell && y < handTop + 20) { if (!this.playSel(this.snapCell(id, cell), true)) this.selectCard(i, true); } else this.selectCard(i, true);
  }
  selectUnit(u) {
    const r = this.run; this.selectCard(-1);
    r.selUnit = u; this.audio.sfx('card_select', { pitch: 0.8 });
    r.board.hover({ c: u.c, r: u.r }, true, u.kind === 'tourelle' ? r.sim.unitRange(u) : u.def.markAura || u.def.radius || (u.def.fly ? u.def.range : 0));
    this.ui.detailUnit(u, this.refundOf(u));
  }
  clearSel() { const r = this.run; if (!r) return; r.selUnit = null; this.selectCard(-1); }

  onAct(a) {
    const r = this.run;
    switch (a) {
      case 'bell': if (r && r.sim.startWave()) { this.clearSel(); } break;
      case 'draw': if (r && r.sim.buyDraw()) this.audio.sfx('card_draw'); else this.audio.sfx('ui_error'); break;
      case 'leave': if (r && r.sim.phase === 'prep') this.leaveModal(); break;
      case 'attise': if (r && r.sim.attise()) { this.cabin.candle.flare(2); this.cabin.host.setMood('amuse'); } break;
      case 'speed': this.speed = this.speed === 1 ? 2 : 1; this.save.options.speed = this.speed; this.persist(); this.ui._hudKey = ''; break;
      case 'menu': this.pauseMenu(); break;
      case 'cast': if (r && r.sel >= 0) this.playSel(null); break;
      case 'sacrifice': if (r && r.selUnit) { const u = r.selUnit; r.selUnit = null; r.sim.sacrifice(u); this.ui.hideDetail(); r.board.hover(null); this.bark('sacrifice', false, 'avide'); this.cabin.host.gesture('prendre'); } break;
      case 'close-detail': this.clearSel(); break;
    }
  }
  onKey(e) {
    if (e.key === 'Escape' && this.state === 'hub' && !this.run) { const b = this.ui.el.screen.querySelector('[data-a="back"]'); if (b) b.click(); return; }
    if (e.key === 'Escape') { if (this.ui.modalOpen && this._pauseOpen) { this.closePause(); } else if (this.run && !this.ui.modalOpen && !this.run.sim.outcome) { if (this.run.sel >= 0 || this.run.selUnit) this.clearSel(); else this.pauseMenu(); } }
    if (!this.run || this.ui.modalOpen || this.run.sim.outcome) return;
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (this.ui.talking && this.ui.el.dlg.onclick) this.ui.el.dlg.onclick(); else this.onAct('bell'); }
    if (e.key >= '1' && e.key <= '8') this.selectCard(Number(e.key) - 1 === this.run.sel ? -1 : Number(e.key) - 1);
    if (e.key === 'f' || e.key === 'F') this.onAct('speed');
    if (e.key === 'p' || e.key === 'P') this.onAct('draw');
    if (e.key === 'a' || e.key === 'A') this.onAct('attise');
  }
  pauseMenu() {
    if (!this.run || this.run.sim.outcome) return;
    this.paused = true; this._pauseOpen = true;
    this.ui.modal(`<div class="panel" style="width:min(420px,100%)"><h2>Pause</h2><p class="quote">« Je ne bouge pas. Elles non plus. Profite. »</p>
      <p class="legend">Carrés au-dessus des machines : <i style="background:#ff8a1a"></i>brûlure <i style="background:#5a3a8a"></i>huile <i style="background:#6fe0f0"></i>gel <i style="background:#b8622a"></i>rouille <i style="background:#ffe14a"></i>étourdie <i style="background:#7ab648"></i>poison <i style="background:#f0ead8"></i>marquée</p>
      <div class="col"><button class="btn or" data-a="resume">Reprendre</button><button class="btn" data-a="options">Réglages</button><button class="btn rouge" data-a="quit">Abandonner la veillée<span class="sub">tout le sac est perdu</span></button></div></div>`, {
      resume: () => this.closePause(),
      options: () => { this.ui.closeModal(); this.hub.options(() => this.pauseMenu(), true); },
      quit: (v, b) => {
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.innerHTML = 'Sûr ? Touche encore<span class="sub">le Cirier garde tout le sac</span>'; return; }
        this.closePause(); const sim = this.run.sim; if (!sim.outcome) { sim.flame = 0; sim._end('perdu'); }
      },
    });
  }
  closePause() { this.paused = false; this._pauseOpen = false; this.ui.closeModal(); this.last = performance.now(); }

  // ------------------------------------------------------------------ réactions aux événements
  onSimEvent(ev) {
    const r = this.run, sim = r.sim, A = this.audio, host = this.cabin.host;
    switch (ev.t) {
      case 'draw': A.sfx('card_draw'); break;
      case 'refus': this.ui.toast(ev.why); A.sfx('card_invalid'); break;
      case 'wave_start': {
        A.sfx('bell'); host.gesture('cloche'); if (this.cabin.ringBell) this.cabin.ringBell();
        if (!this.portrait && !this.rot && r.sel < 0 && !this.ui.drag) this.camKick = 0.45;
        const boss = ev.boss;
        this.ui.banner(boss ? ENEMIES[boss].name : 'Vague ' + (sim.wave + 1), boss ? 'Il arrive.' : pickLine('bell'), boss ? 'boss' : '');
        A.music(boss ? 'boss' : 'wave');
        for (const g of ev.wave.groups) this.save.seen[g.type] = 1;
        this.cabin.flashWindow(1, 0xffb070);
        host.setMood(boss ? 'grave' : 'calme');
        break;
      }
      case 'pod': this.cabin.flashWindow(0.8, 0xff9050); break;
      case 'wave_clear': this.clearSel(); this.ui.clearGhost(); A.sfx('wave_clear'); A.music(sim.flame <= 1 ? 'danger' : 'prep'); A.setIntensity(0); host.setMood('amuse'); if (ev.prime) { this.ui.toast('Vague repoussée : prime de ' + ev.prime + ' ferraille'); A.sfx('coins', { vol: 0.5 }); } break;
      case 'braise': if (ev.carnage) { this.ui.banner('Carnage', '+1 braise', 'petit'); if (Math.random() < 0.5) this.bark('carnage', false, 'avide'); } break;
      case 'flame': {
        this.cabin.candle.flare(-1);
        if (ev.why === 'meche') { this.ui.toast('La mèche fond : une flamme de moins.'); }
        if (ev.why === 'fuite') { host.setMood('colere'); host.gesture('frapper'); if (ev.left === 1) this.bark('lastFlame', true, 'grave'); else if (ev.left > 0) this.bark('leak', false, 'colere'); }
        if (ev.left > 0) A.sfx('flame_lost');
        if (ev.left === 1) A.music('danger');
        break;
      }
      case 'death': {
        if (ev.e.def.boss) { this.bark('bossDown', true, 'grave'); host.gesture('pencher'); } else if (ev.loot >= 5 && Math.random() < 0.25) this.bark('kill', false, 'amuse');
        if (r.tuto && !r.tuto.lootSaid && r.tuto.step >= 3 && r.tuto.step !== 3.5) {
          // la première machine détruite : on l'entend tomber dehors, pour de vrai
          r.tuto.lootSaid = true;
          setTimeout(() => { if (this.run === r) { A.sfx('pod_impact', { vol: 0.45, pitch: 0.7 }); this.cabin.shake(0.45); this.shake(0.25); this.cabin.flashWindow(0.6, 0xff9050); } }, 350);
          this.ui.say([LINES.tuto.outside, LINES.tuto.loot], { hold: 2400, bark: true });
        }
        break;
      }
      case 'remove': if (ev.reason === 'mort') this.bark('unitDead'); break;
      case 'attise': A.sfx('flame'); A.sfx('ritual_cast', { pitch: 1.3 }); this.ui.banner('Attisé !', 'tes tourelles tirent plus vite', 'petit'); break;
      case 'essouffle': this.ui.toast('Tes tourelles reprennent leur souffle…', 1500); break;
      case 'embrase': this.bark('oilFire', false, 'amuse'); break;
      case 'rituel': if (ev.id === 'recel') this.bark('greed', true, 'avide'); if (ev.id === 'pacte') host.gesture('prendre'); break;
      case 'reward': setTimeout(() => this.rewardModal(), 900); break;
      case 'choice': {
        const early = sim.wavesCleared < 3 && !sim.offer && !(r.tuto && !r.tuto.choiceSaid);
        if (early) setTimeout(() => { if (this.run === r && sim.phase === 'choix') { sim.stay(); this.ui.banner('Vague ' + sim.wave + ' repoussée', 'Tu peux partir quand tu veux, entre deux vagues.', 'petit'); } }, sim.wavesCleared % 2 === 1 ? 250 : 900);
        else setTimeout(() => this.choiceModal(), sim.wavesCleared % 2 === 1 ? 300 : 1100);
        break;
      }
      case 'wick': if (ev.pay === 'carte' && ev.u) this.ui.toast('La nuit prend : ' + ev.u.def.name + '.'); else this.ui.toast('La nuit prend trois braises.'); host.gesture('prendre'); break;
      case 'gain_card': A.sfx('reward'); break;
      case 'contract': A.sfx('secret'); A.sfx('loot_core'); this.ui.banner('Contrat tenu', CONTRACTS[ev.id].name + ' : +1 noyau dans le sac', 'petit'); this.bark('contractDone', true, 'amuse'); break;
      case 'status': {
        const TIPS = { burn: 'Carré orange : elle brûle. Le feu ignore l\'armure.', oil: 'Carré violet : huilée. Ralentie, et le feu lui fait double dégât.', freeze: 'Carré cyan : gelée. Les coups et les pièges lui font bien plus mal.', rust: 'Carré brun : rouillée. Son armure ne compte plus.', stun: 'Carré jaune : étourdie. Un piège la frappe double.' };
        const k = 'tip_' + ev.s;
        if (TIPS[ev.s] && !this.save.seen[k] && !this.ui.modalOpen && !(r.tuto && r.tuto.step < 9)) { this.save.seen[k] = 1; this.ui.toast(TIPS[ev.s], 4200); }
        break;
      }
      case 'gain_relic': A.sfx('secret'); this.ui.toast(RELICS[ev.id].name + ' : ' + RELICS[ev.id].text); break;
      case 'relic': if (ev.id === 'cire') { this.ui.toast('Cire d\'abeille : la porte tient bon.'); A.sfx('shield_hit'); } break;
      case 'prep': host.gesture('donner'); break;
      case 'end': setTimeout(() => this.endRun(ev.res), ev.outcome === 'perdu' ? 400 : 1300); break;
    }
  }
  onBoss(e) { this.bark('boss.' + e.id, true, 'grave'); this.cabin.host.gesture('pencher'); this.cabin.flashWindow(1.5, 0xff4030); }

  rewardModal() {
    const r = this.run; if (!r || r.sim.phase !== 'recompense') return;
    const sim = r.sim; const o = sim.rewardOptions;
    this.cabin.host.gesture('donner'); this.cabin.host.setMood('amuse');
    this.ui.hush();
    this.setCam('hoteModal', false, 2.2);
    this.audio.sfx('card_flip');
    if (sim.rewardKind === 'breloque') {
      this.ui.modal(`<div class="panel"><h2>Le Cirier vide ses poches</h2><p class="quote">« ${pickLine('relic')} »</p>
        <div class="relics-row">${o.map((id, i) => { const b = RELICS[id]; return `<button class="relic" data-a="pick" data-v="${i}"><img src="${thumb(b.icon)}" alt=""><b>${b.name}</b><span>${b.text}</span></button>`; }).join('')}</div>
        <p>Une breloque agit jusqu'à la fin de cette veillée. Elle ne quitte pas la table.</p></div>`, {
        pick: (v) => { this.ui.closeModal(); this.setCam('jeu', false, 2.4); sim.pickReward(Number(v)); },
      }, 'low');
      return;
    }
    const line = r.tuto ? 'Prends-en une. Si tu repars vivant, elle est à toi pour toujours.' : pickLine('reward');
    this.ui.modal(`<div class="panel"><h2>Le Cirier te tend trois cartes</h2><p class="quote">« ${line} »</p>
      <div class="cards-row">${o.map((id, i) => `<div data-a="pick" data-v="${i}">${cardHTML(id, { big: true, level: sim.cardLevel(id) })}${this.save.collection[id] ? '' : '<p class="gold" style="text-align:center;margin:2px 0 0">nouvelle</p>'}</div>`).join('')}</div>
      <div class="row"><button class="btn petit back" data-a="skip">Refuser<span class="sub">+8 de ferraille</span></button></div></div>`, {
      pick: (v) => { this.ui.closeModal(); this.setCam('jeu', false, 2.4); sim.pickReward(Number(v)); },
      skip: () => { this.ui.closeModal(); this.setCam('jeu', false, 2.4); sim.pickReward(-1); },
    }, 'low');
  }
  choiceModal() {
    const r = this.run; if (!r || r.sim.phase !== 'choix') return;
    const sim = r.sim; const z = r.zone;
    if (r.tuto && !r.tuto.choiceSaid) { r.tuto.choiceSaid = true; this.setCam('hote', false, 2); this.cabin.host.gesture('pencher'); this.ui.say(LINES.tuto.choice, { block: true }).then(() => { this.setCam('jeu', false, 2); this.choiceModal(); }); return; }
    const mult = sim.mult(); const now = Math.round(sim.bag.ferraille * mult);
    const next = sim.nextWave; const sum = waveSummary(next);
    const prime = sim.wavePrime();
    const wick = sim.wickOptions(); const pricey = sim.priciest();
    const braise = sim.waveBraise();
    this.cabin.host.setMood('avide');
    this.ui.hush();
    this.setCam('hoteModal', false, 2.2);
    const last = sim.wave === z.waves - 1;
    const minis = sim.bag.cards.length ? `<div class="minis">${sim.bag.cards.map((id) => `<div class="mini" data-tip="<b>${CARDS[id].name}</b>${CARDS[id].text}"><img src="${thumb('c:' + id)}" alt=""></div>`).join('')}</div>` : '';
    const OFFERS = {
      flamme: ['« Souffle une flamme. Je te donne une carte rare. »', 'Souffler <span class="sub">−1 flamme, +1 carte rare</span>'],
      unite: ['« Donne-moi ta plus belle pièce. Ton sac vaudra un tiers de plus. »', 'Donner <span class="sub">perds ta carte posée la plus chère, prime +0,35</span>'],
      pret: ['« Je te prête cinq braises. La prochaine vague viendra plus nombreuse. »', 'Emprunter <span class="sub">+5 braises, vague +30 %</span>'],
    };
    const off = sim.offer && OFFERS[sim.offer];
    const fc = r.fc;
    this.ui.modal(`<div class="panel"><h2>${gd('Vague ' + sim.wave + ' repoussée')}</h2><p class="quote">« ${pickLine('choiceAsk')} »</p>
      ${off ? `<div class="offer"><p>${off[0]}</p><button class="btn petit" data-a="offer">${off[1]}</button></div>` : ''}
      <div class="choice">
        <div class="side"><h3>Partir maintenant</h3><div class="big">${now} <small>ferraille</small></div>
          <p>${sim.bag.ferraille} dans le sac × ${fr(mult)} de prime${sim.bag.noyaux ? ` · <span class="cold">${sim.bag.noyaux} noyau${sim.bag.noyaux > 1 ? 'x' : ''}</span>` : ''}</p>
          ${minis ? `<p class="gold">${sim.bag.cards.length} carte${sim.bag.cards.length > 1 ? 's' : ''} trouvée${sim.bag.cards.length > 1 ? 's' : ''}, à toi pour toujours :</p>${minis}` : ''}
          <button class="btn or" data-a="leave">Prendre le sac et partir</button></div>
        <div class="side"><h3>Rester</h3><div class="big">× ${fr(mult + 0.06)} <small>de prime si tu tiens</small></div>
          <p class="info">${last ? '<span class="danger">Dernière vague : le maître des lieux.</span>' : `Vague ${sim.wave + 1} sur ${z.waves}.`} Tu reçois ${braise} braises et ${sim.meta.drawWave} cartes. Prime de vague : +${prime}.</p>
          <div class="foes" style="display:flex;gap:4px;flex-wrap:wrap">${sum.map((f) => { const d = ENEMIES[f.type]; return `<div class="foe ${d.boss ? 'boss' : ''} ${this.save.seen[f.type] ? '' : 'new'}" data-tip="<b>${d.name}</b>${d.text}"><img src="${thumb('e:' + f.type)}" alt="">${f.count > 1 ? `<b>${f.count}</b>` : ''}</div>`; }).join('')}</div>
          ${fc ? `<p class="presage ${fc.dead ? 'bad' : fc.lost ? 'mid' : 'ok'}">${this.presage(fc)} <span style="color:var(--doux)">(si tu ne changes rien)</span></p>` : ''}
          <p class="danger stake">Flamme : ${sim.flame}/${sim.flameMax}. Si elle meurt, le Cirier garde ${sim.meta.insurance ? 'presque ' : ''}tout${sim.bag.cards.length ? ', cartes comprises' : ''}.</p>
          ${wick.length ? `<p class="danger">La nuit use la bougie. Pour rester, donne-lui quelque chose :</p><div class="wick">${wick.map((w) => `<button class="btn rouge petit" data-a="stay" data-v="${w}">${w === 'flamme' ? 'Une flamme<span class="sub">il t\'en restera ' + (sim.flame - 1) + '</span>' : w === 'braises' ? 'Trois braises<span class="sub">tu en recevras ' + Math.max(0, braise - 3) + '</span>' : 'Une carte posée<span class="sub">' + pricey.def.name + '</span>'}</button>`).join('')}</div>` : '<button class="btn rouge" data-a="stay">Rester à table</button>'}</div>
      </div>
      </div>`, {
      leave: () => { this.ui.closeModal(); this.bark('choiceLeave', true, 'calme'); sim.leave(); },
      stay: (v) => { this.ui.closeModal(); this.setCam('jeu', false, 2.4); this.bark('choiceStay', true, 'avide'); this.audio.sfx('card_draw'); sim.stay(v); },
      offer: () => {
        const o = sim.acceptOffer(); if (!o) return;
        this.audio.sfx('sacrifice'); this.cabin.host.gesture('prendre'); this.cabin.host.setMood('avide');
        this.ui.toast(o.card ? 'Tu reçois : ' + CARDS[o.card].name : o.unit ? o.unit + ' est à lui. Prime +0,35.' : '+5 braises. Elles viendront plus nombreuses.');
        this.choiceModal();
      },
    }, 'low');
  }

  leaveModal() {
    const r = this.run; if (!r) return; const sim = r.sim;
    const mult = sim.mult(); const now = Math.round(sim.bag.ferraille * mult);
    this.cabin.host.setMood('amuse');
    this.ui.modal(`<div class="panel" style="width:min(460px,100%)"><h2>Partir ?</h2><p class="quote">« ${pickLine('choiceLeave')} »</p>
      <p>Tu emportes <b class="gold">${now} de ferraille</b> (${sim.bag.ferraille} × ${fr(mult)})${sim.bag.noyaux ? `, <span class="cold">${sim.bag.noyaux} noyau${sim.bag.noyaux > 1 ? 'x' : ''}</span>` : ''}${sim.bag.cards.length ? ` et <span class="gold">${sim.bag.cards.length} carte${sim.bag.cards.length > 1 ? 's' : ''}</span>` : ''}. Ce que tu as posé reste sur la table.</p>
      <div class="col"><button class="btn or" data-a="go">Prendre le sac et partir</button><button class="btn back" data-a="no">Rester encore</button></div></div>`, {
      go: () => { this.ui.closeModal(); sim.leave(); },
      no: () => this.ui.closeModal(),
    });
  }
  async endRun(res) {
    const r = this.run; if (!r) return;
    const A = this.audio, host = this.cabin.host, save = this.save;
    this.ui.closeModal(); this.ui.hush(); this.clearSel(); this.ui.clearGhost(); this.speedHold = false;
    this.ui.hide('hud', 'hand', 'actions', 'wave', 'detail'); this.ui.pointer(null); this.ui.setRelics([], false); this.ui.setBoss(null);
    const lost = res.outcome === 'perdu';
    // applique le résultat à la sauvegarde
    const zs = save.zones[res.zone] || (save.zones[res.zone] = { best: 0, cleared: false, runs: 0 });
    zs.runs++; zs.best = Math.max(zs.best, res.wavesCleared);
    const first = res.outcome === 'gagne' && !zs.cleared;
    if (res.outcome === 'gagne') zs.cleared = true;
    const newCards = [], dupes = [];
    for (const id of res.cards) { if (save.collection[id]) dupes.push(id); else { save.collection[id] = 1; newCards.push(id); } }
    const dupeFer = dupes.length * 15;
    save.ferraille += res.ferraille + dupeFer; save.noyaux += res.noyaux;
    save.stats.kills += res.kills; save.stats.totalFerraille += res.ferraille;
    if (lost) { save.stats.lost++; save.stats.streak = 0; } else { save.stats.extracted++; save.stats.streak++; save.stats.bestHaul = Math.max(save.stats.bestHaul, res.ferraille); }
    save.tutorial = 1; save.shop = null;
    this.persist();
    if (lost) {
      A.music('none'); A.sfx('defeat'); host.setMood('avide'); host.gesture('prendre');
      this.cabin.candle.setLit(false);
      this.psx.postUniforms.uDesat.value = 0.8;
      this.setCam('hote', false, 1.2);
      await wait(1500);
      await this.ui.say(pickLine('defeat'), { block: true });
    } else {
      A.music('hub'); A.sfx('extract'); host.setMood('calme');
      this.setCam('hote', false, 1.4);
      await wait(600);
      await this.ui.say(pickLine(res.outcome === 'gagne' ? 'win' : 'extract'), { block: true });
      A.sfx('coins');
    }
    const z = ZONE_BY_ID[res.zone];
    const title = lost ? 'La flamme est morte' : res.outcome === 'gagne' ? z.name + ' : nettoyée' : 'Tu repars vivant';
    const nextZone = first ? ZONES[ZONES.indexOf(z) + 1] : null;
    this.ui.modal(`<div class="panel"><h2 class="${lost ? 'danger' : ''}">${title}</h2>
      ${lost && r.sim.lastLeak ? `<p class="danger">La dernière flamme a été soufflée par : ${r.sim.lastLeak}.</p>` : ''}
      <p>${z.name} · ${res.wavesCleared} vague${res.wavesCleared > 1 ? 's' : ''} repoussée${res.wavesCleared > 1 ? 's' : ''} · ${res.kills} machine${res.kills > 1 ? 's' : ''} détruite${res.kills > 1 ? 's' : ''}</p>
      <div class="tally">
        <span>Ferraille ramassée</span><span>${res.raw}</span>
        ${lost ? `<span class="danger">Gardée par le Cirier</span><span class="danger">−${res.raw - res.ferraille}</span>${res.lostCards.length ? `<span class="danger">Cartes perdues</span><span class="danger">${res.lostCards.length}</span>` : ''}`
    : `<span>Prime de veillée</span><span>× ${fr(res.mult)}</span>${res.noyaux ? `<span class="cold">Noyaux de séraphe</span><span class="cold">+${res.noyaux}</span>` : ''}${dupeFer ? `<span>Cartes en double fondues</span><span>+${dupeFer}</span>` : ''}`}
        <span class="tot">${lost ? 'Tu gardes' : 'Dans ta poche'}</span><span class="tot">${res.ferraille + dupeFer}</span>
      </div>
      ${res.top && res.top.length ? `<p>Tes meilleures cartes : ${res.top.map((t) => `<b class="gold">${CARDS[t.id].name}</b> (${t.dmg})`).join(', ')}.${res.combos ? ` ${res.combos} synergie${res.combos > 1 ? 's' : ''} déclenchée${res.combos > 1 ? 's' : ''}.` : ''}</p>` : ''}
      ${newCards.length ? `<h3>Nouvelles cartes</h3><div class="cards-row">${newCards.map((id) => cardHTML(id, { big: true })).join('')}</div>` : ''}
      ${first ? `<h3 class="gold">${z.final ? 'Le Cratère est tombé.' : 'Le maître des lieux est tombé.'}</h3><p>${nextZone ? 'Nouvelle zone ouverte : <b class="gold">' + nextZone.name + '</b>. ' : ''}Quelque chose a bougé dans la cabane.</p>` : ''}
      ${lost && !save.upgrades.sac ? '<p>Un <b class="gold">Double fond</b>, à l\'établi, sauverait une part du sac la prochaine fois.</p>' : ''}
      <div class="row"><button class="btn or" data-a="ok">Retour à la cabane</button></div></div>`, {
      ok: async () => {
        this.ui.closeModal();
        await this.fade(1, 400);
        this.endRunScene(); this.psx.postUniforms.uDesat.value = 0; this.cabin.candle.setLit(true, true); this.cabin.candle.setLevel(1);
        this.ui.hide('hud');
        this.hub.open(first && z.final ? 'ending' : 'retour');
        this.fade(0, 600);
      },
    });
  }

  // ------------------------------------------------------------------ tutoriel (première veillée)
  async tutorial() {
    const r = this.run, sim = r.sim, T = LINES.tuto;
    const until = async (cond) => { while (this.run === r && !cond()) await wait(120); return this.run === r; };
    const say = (line, hold = 60000) => this.ui.say(line, { hold, bark: true });
    r.tuto.step = 0;
    await wait(500);
    say(T.place);
    if (!await until(() => sim.units.some((u) => u.kind === 'tourelle'))) return;
    r.tuto.step = 1; this.audio.sfx('reward', { vol: 0.5 });
    this.cabin.host.gesture('donner');
    say(T.trap);
    if (!await until(() => sim.units.some((u) => u.kind === 'piege') || sim.phase !== 'prep')) return;
    r.tuto.step = 2;
    say(T.bell);
    if (!await until(() => sim.phase === 'vague')) return;
    this.ui.hush(); r.tuto.step = 3;
    // pendant la vague : l'allumette sur le tas
    if (!await until(() => sim.phase !== 'vague' || sim.enemies.filter((e) => e.d > 2.5).length >= 3)) return;
    if (sim.phase === 'vague' && sim.hand.includes('allumette')) {
      r.tuto.step = 3.5; this.speedHold = true;
      say(T.match);
      const t0 = performance.now();
      if (!await until(() => sim.phase !== 'vague' || !sim.hand.includes('allumette') || performance.now() - t0 > 14000)) return;
      this.speedHold = false;
      if (sim.phase === 'vague') say(T.matchOk, 2400);
    }
    r.tuto.step = 4;
    if (!await until(() => sim.phase === 'prep' || sim.outcome)) return;
    if (sim.outcome) return;
    // un grésillement dans le fond de la cabane : le premier fil d'un secret
    await wait(700);
    if (this.run !== r || sim.phase !== 'prep') return;
    this.audio.sfx('radio_static', { vol: 0.5 }); this.cabin.setSecret('radio', 1);
    await this.ui.say(T.radio, { hold: 2600, bark: true });
    if (this.run !== r) return;
    // préparation de la vague 2 : le sacrifice
    if (sim.hand.includes('chevre') && sim.phase === 'prep') {
      r.tuto.step = 5;
      say(T.goat);
      if (!await until(() => sim.units.some((u) => u.id === 'chevre') || sim.phase !== 'prep')) return;
      if (sim.phase !== 'prep') this.ui.hush();
      if (sim.phase === 'prep') {
        r.tuto.step = 6;
        this.cabin.host.gesture('pencher'); this.cabin.host.setMood('avide');
        say(T.knife);
        if (!await until(() => !sim.units.some((u) => u.id === 'chevre') || sim.phase !== 'prep')) return;
        if (sim.phase === 'prep') await this.ui.say([T.knifeOk, T.braise], { hold: 3600, bark: true }); else this.ui.hush();
      }
    }
    if (this.run === r) r.tuto.step = 9;
  }
  tutoPointer() {
    const r = this.run, sim = r.sim, st = r.tuto.step; const ui = this.ui;
    let p = null;
    const cellPx = (c, row) => this.project(new THREE.Vector3(cellX(c), BOARD_Y + 0.3, cellZ(row)));
    const cardPx = (id) => { const i = sim.hand.indexOf(id); const el = ui.el.hand.children[i]; if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + 4 }; };
    const selIs = (id) => r.sel >= 0 && sim.hand[r.sel] === id;
    if (!ui.modalOpen && !ui.drag) {
      if (sim.phase === 'prep') {
        if (st === 0) p = selIs('cloueuse') ? cellPx(3, 4) : cardPx('cloueuse');
        else if (st === 1) p = selIs('machoires') ? cellPx(4, 5) : cardPx('machoires');
        else if (st === 2) { const b = ui.rect('bell'); if (b) p = { x: b.left + b.width / 2, y: b.top + 2 }; }
        else if (st === 5) p = selIs('chevre') ? cellPx(5, 3) : cardPx('chevre');
        else if (st === 6) { const u = sim.units.find((x) => x.id === 'chevre'); const b = document.querySelector('#detail [data-act="sacrifice"]'); if (b && r.selUnit === u) { const q = b.getBoundingClientRect(); p = { x: q.left + q.width / 2, y: q.top + 2 }; } else if (u) p = cellPx(u.c, u.r); }
      } else if (sim.phase === 'vague' && st === 3.5) {
        if (selIs('allumette')) { let lead = null; for (const e of sim.enemies) if (!lead || e.d > lead.d) lead = e; if (lead) p = this.project(new THREE.Vector3(lead.x, BOARD_Y + 0.5, lead.z)); } else p = cardPx('allumette');
      }
    }
    if (p) ui.pointer(p.x, p.y); else ui.pointer(null);
    if (st >= 9) { ui.pointer(null); r.tuto = null; }
  }
}

const game = new Game();
game.boot().catch((e) => {
  console.error(e);
  const b = document.getElementById('boot');
  if (b) b.innerHTML = '<div class="boot-in"><p>La bougie ne veut pas prendre.</p><p style="font-size:16px">' + String(e.message || e) + '</p></div>';
});
