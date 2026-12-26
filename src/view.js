// Vue 3D d'une veillée : synchronise la simulation avec les modèles, joue les effets et les sons.
import { THREE, G, setLight } from './psx.js';
import { cardModel, enemyModel, propModel } from './models.js';
import { BOARD_Y } from './board.js';
import { CARDS } from './data/cards.js';

const V = new THREE.Vector3();
const lerpAng = (a, b, t) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * t; };

// ---------------------------------------------------------------------------
// Particules additives carrées (étincelles, braises, éclats de ferraille)
class Particles {
  constructor(n = 700) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3); this.size = new Float32Array(n);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n);
    this.grav = new Float32Array(n); this.base = new Float32Array(n * 4); // couleur de base + taille
    this.seek = new Array(n).fill(null);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.uScale = { value: 300 };
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: this.uScale },
      vertexShader: 'attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale; void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=max(1.0,size*uScale/-mv.z); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.0); }',
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false; this.points.renderOrder = 20;
  }
  emit(x, y, z, vx, vy, vz, life, size, color, grav = 0) {
    const i = this.i; this.i = (i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.grav[i] = grav; this.seek[i] = null;
    const c = _c.set(color); this.base[i * 4] = c.r; this.base[i * 4 + 1] = c.g; this.base[i * 4 + 2] = c.b; this.base[i * 4 + 3] = size;
    return i;
  }
  burst(x, y, z, n, speed, life, size, color, grav = 3, up = 1) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, e = Math.random();
      const s = speed * (0.4 + Math.random() * 0.6);
      this.emit(x, y, z, Math.cos(a) * s * (1 - e * 0.5), (0.3 + e) * s * up, Math.sin(a) * s * (1 - e * 0.5), life * (0.6 + Math.random() * 0.6), size * (0.7 + Math.random() * 0.6), color, grav);
    }
  }
  /** particule qui vole en cloche vers une cible, puis appelle cb */
  fly(x, y, z, tx, ty, tz, dur, size, color, cb) {
    const i = this.emit(x, y, z, 0, 0, 0, dur, size, color, 0);
    this.seek[i] = { sx: x, sy: y, sz: z, tx, ty, tz, h: 1.2 + Math.random() * 1.2, cb };
  }
  update(dt) {
    const { pos, vel, life, max, col, size, base, grav, seek } = this;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) { if (size[i] !== 0) size[i] = 0; continue; }
      life[i] -= dt;
      const f = Math.max(0, life[i] / max[i]);
      const s = seek[i];
      if (s) {
        const k = 1 - f; const e = k * k * (3 - 2 * k);
        pos[i * 3] = s.sx + (s.tx - s.sx) * e; pos[i * 3 + 2] = s.sz + (s.tz - s.sz) * e;
        pos[i * 3 + 1] = s.sy + (s.ty - s.sy) * e + Math.sin(k * Math.PI) * s.h;
        size[i] = base[i * 4 + 3];
        col[i * 3] = base[i * 4]; col[i * 3 + 1] = base[i * 4 + 1]; col[i * 3 + 2] = base[i * 4 + 2];
        if (life[i] <= 0) { size[i] = 0; seek[i] = null; if (s.cb) s.cb(); }
        continue;
      }
      vel[i * 3 + 1] -= grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < BOARD_Y && grav[i] > 0) { pos[i * 3 + 1] = BOARD_Y; vel[i * 3 + 1] *= -0.35; vel[i * 3] *= 0.6; vel[i * 3 + 2] *= 0.6; }
      col[i * 3] = base[i * 4] * f; col[i * 3 + 1] = base[i * 4 + 1] * f; col[i * 3 + 2] = base[i * 4 + 2] * f;
      size[i] = base[i * 4 + 3] * (0.5 + 0.5 * f);
      if (life[i] <= 0) size[i] = 0;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.size.needsUpdate = true;
  }
}
const _c = new THREE.Color();

// ---------------------------------------------------------------------------
export class View {
  /** hooks : { audio, shake(s), floater(vec3, text, cls), onLoot(n, kind), cabin, quality } */
  constructor(scene, sim, board, hooks) {
    this.scene = scene; this.sim = sim; this.board = board; this.h = hooks;
    this.group = new THREE.Group(); scene.add(this.group);
    this.units = new Map(); this.enemies = new Map(); this.projs = new Map();
    this.dying = []; this.rings = []; this.lines = []; this.pods = []; this.timers = [];
    this.parts = new Particles(700); this.group.add(this.parts.points);
    this.flash = 0; this.flashPos = new THREE.Vector3(); this.flashCol = new THREE.Color(0xffc080);
    this.bag = hooks.bagPos || new THREE.Vector3(5.4, 0.6, -1);
    this.t = 0;
    // barres de vie : sprites partagés
    this.hpBg = new THREE.SpriteMaterial({ color: 0x140c0a, depthTest: false });
    this.hpFgE = new THREE.SpriteMaterial({ color: 0xe84a3a, depthTest: false });
    this.hpFgU = new THREE.SpriteMaterial({ color: 0xecc766, depthTest: false });
    this.projGeo = new THREE.BoxGeometry(0.05, 0.05, 0.22);
    this.projMats = {
      clou: new THREE.MeshBasicMaterial({ color: 0xd8d0b8 }), balle: new THREE.MeshBasicMaterial({ color: 0xfff1b0 }), harpon: new THREE.MeshBasicMaterial({ color: 0xb8923a }),
      abeille: new THREE.MeshBasicMaterial({ color: 0xffd23a }), huile: new THREE.MeshBasicMaterial({ color: 0x3a2a4a }), rouille: new THREE.MeshBasicMaterial({ color: 0xc8622a }), obus: new THREE.MeshBasicMaterial({ color: 0x5a5a60 }),
    };
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 24); this.ringGeo.rotateX(-Math.PI / 2);
    this.lineMat = new THREE.LineBasicMaterial({ color: 0xc8f0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const u of sim.units) this._addUnit(u, true);
  }

  // ---------------------------------------------------------------- fabriques
  _addUnit(u, instant) {
    const g = cardModel(u.id);
    g.position.set(u.x, BOARD_Y - (u.kind === 'tourelle' ? 0 : 0.06), u.z);
    if (u.kind !== 'tourelle') { const p = this.sim.paths.find((pp) => pp.cellD.has(u.c + u.r * 7)); if (p) { const d = p.cellD.get(u.c + u.r * 7); const o = {}; this.sim.pathPos(p, Math.max(0, d - 0.01), o); g.rotation.y = Math.atan2(-o.dx, -o.dz); } }
    const v = { g, u, mats: g.userData.mats, born: instant ? -9 : this.t, aim: g.rotation.y, baseRot: g.rotation.y, flash: 0, bar: null };
    if (u.kind === 'creature') v.bar = this._bar(g, (g.userData.height || 0.8) + 0.18, this.hpFgU, 0.5);
    for (const m of v.mats) m.uniforms.uDissolve.value = instant ? 0 : 1;
    g.scale.setScalar(1.1);
    this.group.add(g); this.units.set(u.uid, v);
    return v;
  }
  _addEnemy(e) {
    const g = enemyModel(e.id);
    g.position.set(e.x, BOARD_Y - 0.06, e.z); g.rotation.y = e.ang;
    const v = { g, e, mats: g.userData.mats, born: this.t, flash: 0, bar: null, hpShown: 1, burnT: 0 };
    v.bar = this._bar(g, (g.userData.height || 0.6) + 0.16, this.hpFgE, e.def.boss ? 1.5 : 0.46);
    v.bar.visible = !!e.def.boss;
    for (const m of v.mats) { m.uniforms.uDissolve.value = 1; m.uniforms.uDissolveColor.value.set(0x9fe8ff); }
    this.group.add(g); this.enemies.set(e.uid, v);
    return v;
  }
  _bar(parent, y, fgMat, w) {
    const grp = new THREE.Group(); grp.position.y = y;
    const bg = new THREE.Sprite(this.hpBg); bg.scale.set(w + 0.05, 0.085, 1); bg.renderOrder = 30;
    const fg = new THREE.Sprite(fgMat); fg.center.set(0, 0.5); fg.position.x = -w / 2; fg.scale.set(w, 0.05, 1); fg.renderOrder = 31;
    grp.add(bg, fg); grp.userData = { fg, w }; parent.add(grp);
    return grp;
  }
  _ring(x, z, r, color, dur = 0.45, y = BOARD_Y + 0.05) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.renderOrder = 15;
    this.group.add(m); this.rings.push({ m, r, t: 0, dur });
  }
  _line(pts, color, dur = 0.14, jitter = 0.12) {
    const n = (pts.length - 1) * 4 + 1;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const mat = this.lineMat.clone(); mat.color.set(color);
    const l = new THREE.Line(g, mat); l.frustumCulled = false; l.renderOrder = 18;
    const o = { l, pts, t: 0, dur, jitter };
    this._jag(o); this.group.add(l); this.lines.push(o);
  }
  _jag(o) {
    const a = o.l.geometry.attributes.position.array; let k = 0;
    for (let i = 0; i < o.pts.length - 1; i++) {
      const p = o.pts[i], q = o.pts[i + 1];
      for (let s = 0; s < 4; s++) { const f = s / 4; const j = s === 0 ? 0 : o.jitter; a[k++] = p.x + (q.x - p.x) * f + (Math.random() - 0.5) * j; a[k++] = p.y + (q.y - p.y) * f + (Math.random() - 0.5) * j; a[k++] = p.z + (q.z - p.z) * f + (Math.random() - 0.5) * j; }
    }
    const e = o.pts[o.pts.length - 1]; a[k++] = e.x; a[k++] = e.y; a[k++] = e.z;
    o.l.geometry.attributes.position.needsUpdate = true;
  }
  _flash(x, y, z, color, amount) { this.flash = Math.max(this.flash, amount); this.flashPos.set(x, y, z); this.flashCol.set(color); }
  _muzzle(v) {
    const m = v.g.userData.muzzle; const y = m ? m.y : (v.g.userData.height || 0.7) * 0.75; const r = m ? Math.hypot(m.x, m.z) : 0.3;
    return V.set(v.u.x + Math.sin(v.u.aim) * r, BOARD_Y + y, v.u.z + Math.cos(v.u.aim) * r);
  }
  _ey(e) { const v = this.enemies.get(e.uid); return BOARD_Y + (v ? (v.g.userData.height || 0.5) * 0.6 : 0.3); }
  later(delay, fn) { this.timers.push({ t: delay, fn }); }

  // ---------------------------------------------------------------- événements de la simulation
  handle(ev) {
    const A = this.h.audio, P = this.parts;
    switch (ev.t) {
      case 'place': {
        const v = this._addUnit(ev.u);
        P.burst(ev.u.x, BOARD_Y + 0.1, ev.u.z, 14, 1.6, 0.6, 0.07, 0xff9a3a, 2);
        this._ring(ev.u.x, ev.u.z, 0.75, 0xffb050, 0.4);
        A.sfx(ev.u.kind === 'tourelle' ? 'build_turret' : ev.u.kind === 'piege' ? 'build_trap' : 'summon_creature');
        v.pop = 1;
        break;
      }
      case 'remove': {
        const v = this.units.get(ev.u.uid); if (!v) break;
        this.units.delete(ev.u.uid);
        if (v.bar) v.bar.visible = false;
        for (const m of v.mats) m.uniforms.uDissolveColor.value.set(ev.reason === 'sacrifice' ? 0xff3a1a : 0xff8a2a);
        this.dying.push({ g: v.g, mats: v.mats, t: 0, dur: 0.6 });
        if (ev.reason === 'sacrifice') { P.burst(ev.u.x, BOARD_Y + 0.3, ev.u.z, 22, 1.2, 1.0, 0.08, 0xff5a1a, -1.5); A.sfx('sacrifice'); }
        else if (ev.reason === 'mort' || ev.reason === 'ecrase') { P.burst(ev.u.x, BOARD_Y + 0.3, ev.u.z, 16, 2, 0.6, 0.07, 0xe8d9a8, 5); A.sfx('enemy_die_small', { pitch: 0.7 }); this.h.floater(V.set(ev.u.x, BOARD_Y + 0.8, ev.u.z), ev.u.def.name + ' †', 'bad'); }
        else P.burst(ev.u.x, BOARD_Y + 0.1, ev.u.z, 8, 1, 0.4, 0.06, 0x8a8a8a, 3);
        break;
      }
      case 'sacrifice': this.h.floater(V.set(ev.u.x, BOARD_Y + 0.9, ev.u.z), '+' + ev.gain + ' braises', 'braise'); break;
      case 'spawn': {
        const v = this._addEnemy(ev.e);
        if (ev.e.def.boss) { A.sfx({ glas: 'boss_roar_1', enclume: 'boss_roar_2', archange: 'boss_roar_3' }[ev.e.id] || 'boss_roar_1'); this.h.shake(0.7); this.h.onBoss && this.h.onBoss(ev.e); }
        v.g.scale.setScalar(0.01);
        break;
      }
      case 'pod': {
        const pod = this.board.pods[ev.path];
        pod.visible = true; pod.position.y = 16;
        for (const m of pod.userData.mats) m.uniforms.uDissolve.value = 0;
        this.pods.push({ pod, t: 0, x: ev.x, z: ev.z });
        this._line([new THREE.Vector3(ev.x + 2.5, 17, ev.z - 3), new THREE.Vector3(ev.x + 1.2, 8, ev.z - 1.4), new THREE.Vector3(ev.x, BOARD_Y + 0.3, ev.z)], 0xffa050, 0.85, 0.12);
        A.sfx('pod_incoming');
        break;
      }
      case 'proj': {
        const p = ev.pr;
        const m = new THREE.Mesh(this.projGeo, this.projMats[p.kind] || this.projMats.clou);
        if (p.kind === 'obus' || p.kind === 'huile' || p.kind === 'rouille') m.scale.set(2.2, 2.2, 0.6);
        if (p.kind === 'harpon') m.scale.set(1, 1, 2.4);
        if (p.kind === 'abeille') m.scale.set(1, 1, 0.3);
        const uv = this.units.get(p.src.unit.uid);
        const y0 = uv ? this._muzzle(uv).y : BOARD_Y + 0.5;
        m.userData = { y0 }; m.visible = false;
        this.group.add(m); this.projs.set(p.uid, { m, p });
        break;
      }
      case 'shot': {
        const k = ev.kind;
        A.sfx(k === 'obus' ? 'shot_mortar' : k === 'balle' ? 'sniper' : k === 'harpon' ? 'harpoon' : k === 'abeille' ? 'bees' : k === 'huile' ? 'oil' : k === 'rouille' ? 'rust' : 'shot_nail', { vol: k === 'clou' ? 0.5 : 0.8 });
        const v = this.units.get(ev.u.uid);
        if (v && (k === 'balle' || k === 'obus' || k === 'salve')) { const mz = this._muzzle(v); P.burst(mz.x, mz.y, mz.z, 5, 1.2, 0.2, 0.06, 0xffd27a, 0); this._flash(mz.x, mz.y + 0.3, mz.z, 0xffc070, 0.5); }
        break;
      }
      case 'flame': {
        const v = this.units.get(ev.u.uid); if (!v) break;
        const mz = this._muzzle(v); const a = ev.u.aim;
        for (let i = 0; i < 4; i++) { const s = 2.2 + Math.random() * 1.8, da = (Math.random() - 0.5) * 0.7; P.emit(mz.x, mz.y, mz.z, Math.sin(a + da) * s, 0.2 + Math.random() * 0.5, Math.cos(a + da) * s, 0.4 + Math.random() * 0.25, 0.13, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, -0.6); }
        A.sfx('flame', { vol: 0.4 });
        break;
      }
      case 'zap': {
        const v = this.units.get(ev.u.uid); const mz = v ? this._muzzle(v) : V.set(ev.u.x, 1, ev.u.z);
        const pts = [new THREE.Vector3(mz.x, mz.y, mz.z)];
        for (let i = 1; i < ev.pts.length; i++) pts.push(new THREE.Vector3(ev.pts[i].x, BOARD_Y + (ev.pts[i].fly ? 0.85 : 0.35), ev.pts[i].z));
        this._line(pts, 0xc8f0ff, 0.16, 0.16); this._flash(pts[1].x, 1, pts[1].z, 0x9fd0ff, 0.6);
        A.sfx('zap', { vol: 0.7 });
        break;
      }
      case 'beam': {
        const v = this.units.get(ev.u.uid); if (!v) break; const mz = this._muzzle(v);
        this._line([new THREE.Vector3(mz.x, mz.y, mz.z), new THREE.Vector3(ev.e.x, this._ey(ev.e), ev.e.z)], 0x4fe0e8, 0.09, 0.03);
        if (Math.random() < 0.3) P.burst(ev.e.x, this._ey(ev.e), ev.e.z, 2, 1, 0.25, 0.05, 0x4fe0e8, 2);
        break;
      }
      case 'bolt': {
        const y = BOARD_Y + (ev.fly ? 0.8 : 0.2);
        this._line([new THREE.Vector3(ev.x + 0.4, 6, ev.z - 0.6), new THREE.Vector3(ev.x - 0.2, 3.6, ev.z + 0.2), new THREE.Vector3(ev.x + 0.15, 1.8, ev.z), new THREE.Vector3(ev.x, y, ev.z)], 0xf0f8ff, 0.22, 0.35);
        P.burst(ev.x, y, ev.z, 12, 2.4, 0.4, 0.08, 0xc8f0ff, 4); this._flash(ev.x, 1.5, ev.z, 0xc8e8ff, 1.2); this._ring(ev.x, ev.z, 0.8, 0xc8f0ff, 0.3);
        A.sfx('thunder', { vol: 0.7 });
        break;
      }
      case 'frost': P.burst(ev.e.x, this._ey(ev.e), ev.e.z, 10, 1.2, 0.6, 0.07, 0x8fd6e8, 1); A.sfx('frost'); break;
      case 'aoe': {
        const big = ev.kind === 'mine' || ev.kind === 'obus';
        const col = ev.kind === 'huile' ? 0x6a4a8a : ev.kind === 'rouille' ? 0xc8622a : 0xffb050;
        this._ring(ev.x, ev.z, ev.r, col, 0.4);
        P.burst(ev.x, BOARD_Y + 0.15, ev.z, big ? 22 : 9, big ? 3 : 1.6, 0.5, big ? 0.1 : 0.07, col, 5);
        if (big) { this._flash(ev.x, 1, ev.z, 0xffa040, 1.1); this.h.shake(0.12); A.sfx(ev.kind === 'mine' ? 'mine' : 'explode_small'); }
        break;
      }
      case 'hit': {
        const v = this.enemies.get(ev.e.uid); if (!v) break;
        v.flash = 1;
        if (ev.shield) { A.sfx('shield_hit', { vol: 0.4 }); P.burst(ev.e.x, this._ey(ev.e) + 0.2, ev.e.z, 3, 1, 0.25, 0.06, 0x4fe0e8, 0); }
        else { A.sfx('hit', { vol: 0.35 }); if (ev.dmg >= 6) P.burst(ev.e.x, this._ey(ev.e), ev.e.z, ev.dmg > 30 ? 8 : 3, 1.6, 0.3, 0.055, ev.fire ? 0xff8a2a : 0xffe0a0, 4); }
        if (ev.dmg >= 25) this.h.floater(V.set(ev.e.x, this._ey(ev.e) + 0.4, ev.e.z), String(Math.round(ev.dmg)), ev.fire ? 'fire' : 'dmg');
        break;
      }
      case 'combo': { const v = this.enemies.get(ev.e.uid); if (!v) break; const y = this._ey(ev.e); this.h.floater(V.set(ev.e.x, y + 0.7, ev.e.z), ev.k === 'huile' ? 'Huile + feu ×2' : 'Gelée : éclat ×1,5', ev.k === 'huile' ? 'fire combo' : 'cold combo'); P.burst(ev.e.x, y, ev.e.z, 10, 2.2, 0.5, 0.09, ev.k === 'huile' ? 0xffb030 : 0xbfefff, 2); break; }
      case 'dot': { const v = this.enemies.get(ev.e.uid); if (v && ev.fire) { v.flash = Math.max(v.flash, 0.35); } break; }
      case 'status': {
        const e = ev.e; const y = this._ey(e);
        if (ev.s === 'burn') P.burst(e.x, y, e.z, 4, 0.8, 0.5, 0.08, 0xff7a1a, -1);
        else if (ev.s === 'freeze') { P.burst(e.x, y, e.z, 8, 1, 0.5, 0.07, 0x8fd6e8, 1); A.sfx('frost', { vol: 0.6 }); }
        else if (ev.s === 'stun') A.sfx('stun', { vol: 0.5 });
        else if (ev.s === 'oil') P.burst(e.x, y, e.z, 4, 0.8, 0.4, 0.07, 0x4a3a6a, 4);
        else if (ev.s === 'rust') P.burst(e.x, y, e.z, 4, 0.8, 0.4, 0.07, 0xc8622a, 3);
        break;
      }
      case 'death': {
        const e = ev.e; const v = this.enemies.get(e.uid);
        const y = this._ey(e);
        if (v) { this.enemies.delete(e.uid); v.bar.visible = false; if (v.g.userData.shield) v.g.userData.shield.visible = false; if (v.g.userData.shadow) v.g.userData.shadow.visible = false; for (const m of v.mats) m.uniforms.uDissolveColor.value.set(0xff8a2a); this.dying.push({ g: v.g, mats: v.mats, t: 0, dur: e.def.boss ? 1.6 : 0.5 }); }
        const big = e.def.boss || e.def.size >= 0.5;
        P.burst(e.x, y, e.z, e.def.boss ? 60 : big ? 18 : 9, e.def.boss ? 4 : 2.2, 0.7, 0.07, 0xffc23a, 5);
        P.burst(e.x, y, e.z, big ? 8 : 3, 1.5, 0.5, 0.06, 0x9fe8ff, 3);
        A.sfx(e.def.boss ? 'boss_die' : big ? 'enemy_die_big' : 'enemy_die_small', { vol: 0.7 });
        if (e.def.boss) { this.h.shake(1); this._flash(e.x, 2, e.z, 0xffd0a0, 2.5); for (let i = 1; i < 6; i++) this.later(i * 0.22, () => { P.burst(e.x + (Math.random() - 0.5), y + Math.random(), e.z + (Math.random() - 0.5), 24, 3.5, 0.7, 0.09, 0xff8a2a, 5); this.h.audio.sfx('explode_big', { vol: 0.8 }); this.h.shake(0.5); }); }
        // la ferraille vole vers le sac
        const n = Math.min(10, Math.max(1, Math.round(ev.loot / (e.def.boss ? 8 : 1.5))));
        for (let i = 0; i < n; i++) this.later(0.12 + i * 0.05, () => P.fly(e.x + (Math.random() - 0.5) * 0.4, y, e.z + (Math.random() - 0.5) * 0.4, this.bag.x, this.bag.y, this.bag.z, 0.55 + Math.random() * 0.25, 0.09, ev.rich ? 0xfff1b0 : 0xecc766, i === 0 ? () => this.h.onLoot(ev.loot, 'ferraille') : null));
        if (ev.noyaux) for (let i = 0; i < ev.noyaux; i++) this.later(0.3 + i * 0.15, () => { A.sfx('loot_core'); P.fly(e.x, y + 0.3, e.z, this.bag.x, this.bag.y, this.bag.z, 0.9, 0.16, 0x4fe0e8, () => this.h.onLoot(1, 'noyau')); });
        this.h.floater(V.set(e.x, y + 0.3, e.z), '+' + ev.loot, ev.rich ? 'loot rich' : 'loot');
        break;
      }
      case 'leak': {
        const e = ev.e; const v = this.enemies.get(e.uid);
        if (v) { this.enemies.delete(e.uid); this.group.remove(v.g); this._free(v.g); }
        const c = this.board.cabanePos;
        P.burst(c.x, c.y + 0.4, c.z, 26, 2.6, 0.7, 0.09, 0xff3a2a, 4); this._ring(c.x, c.z, 1.3, 0xff3a2a, 0.5);
        this._flash(c.x, 1.2, c.z, 0xff3020, 1.6); this.h.shake(0.8); A.sfx('leak');
        break;
      }
      case 'trap': {
        const v = this.units.get(ev.u.uid);
        const id = ev.u.id;
        A.sfx(id === 'machoires' ? 'trap_snap' : id === 'glyphe' ? 'frost' : id === 'flaque' ? 'oil' : id === 'brasero' ? 'flame' : 'trap_snap', { vol: 0.6 });
        if (v) v.flash = 0.6;
        break;
      }
      case 'braise': this.h.floater(V.set(ev.e.x, this._ey(ev.e) + 0.9, ev.e.z), '+1 braise', 'braise'); { const c = this.h.candlePos; if (c) P.fly(ev.e.x, this._ey(ev.e), ev.e.z, c.x, c.y, c.z, 0.7, 0.12, 0xff7a1a, null); } break;
      case 'crush': this.h.floater(V.set(ev.u.x, BOARD_Y + 0.6, ev.u.z), 'Écrasé !', 'bad'); break;
      case 'embrase': P.burst(ev.u.x, BOARD_Y + 0.1, ev.u.z, 20, 1.5, 0.9, 0.1, 0xff7a1a, -1); A.sfx('flame'); this.h.floater(V.set(ev.u.x, BOARD_Y + 0.7, ev.u.z), 'Embrasée !', 'fire'); break;
      case 'pool': this._ring(ev.x, ev.z, ev.r, 0xe8d9a8, 0.8); break;
      case 'jam': case 'toll': {
        this._ring(ev.x, ev.z, ev.r, ev.t === 'toll' ? 0xff6a3a : 0x4fe0e8, 0.7); this._ring(ev.x, ev.z, ev.r * 0.6, ev.t === 'toll' ? 0xff6a3a : 0x4fe0e8, 0.5);
        A.sfx(ev.t === 'toll' ? 'boss_roar_1' : 'jam'); if (ev.t === 'toll') this.h.shake(0.5);
        break;
      }
      case 'shell': { this._line([new THREE.Vector3(ev.e.x, BOARD_Y + 0.6, ev.e.z), new THREE.Vector3((ev.e.x + ev.u.x) / 2, 2.6, (ev.e.z + ev.u.z) / 2), new THREE.Vector3(ev.u.x, BOARD_Y + 0.4, ev.u.z)], 0xff5a3a, 0.3, 0.05); P.burst(ev.u.x, BOARD_Y + 0.5, ev.u.z, 12, 2, 0.5, 0.07, 0x4fe0e8, 4); A.sfx('explode_small'); A.sfx('jam', { vol: 0.5 }); break; }
      case 'gaze': { this._line([new THREE.Vector3(ev.e.x, BOARD_Y + 1.6, ev.e.z), new THREE.Vector3(ev.u.x, BOARD_Y + 0.4, ev.u.z)], 0xff3a2a, 0.5, 0.04); this._flash(ev.u.x, 1, ev.u.z, 0xff3020, 1.4); A.sfx('boss_roar_3', { vol: 0.6 }); this.h.shake(0.4); break; }
      case 'shield': A.sfx('shield_hit'); this.h.floater(V.set(ev.e.x, BOARD_Y + 2.4, ev.e.z), ev.on ? 'Égide levée' : 'Égide tombée !', ev.on ? 'bad' : 'good'); break;
      case 'plate': P.burst(ev.e.x, BOARD_Y + 1, ev.e.z, 30, 3, 0.8, 0.1, 0xb8c2d2, 6); A.sfx('enemy_die_big'); this.h.shake(0.5); this.h.floater(V.set(ev.e.x, BOARD_Y + 2, ev.e.z), 'Plaque arrachée !', 'good'); break;
      case 'heal': this._ring(ev.e.x, ev.e.z, ev.r, 0x5aff8a, 0.5); break;
      case 'bite': { const v = this.units.get(ev.u.uid); if (v) v.flash = 0.7; A.sfx('hit', { vol: 0.4, pitch: 0.7 }); break; }
      case 'melee': case 'peck': { P.burst(ev.e.x, this._ey(ev.e), ev.e.z, 3, 1.4, 0.25, 0.06, 0xe8d9a8, 4); break; }
      case 'web': this._line([new THREE.Vector3(ev.u.x, BOARD_Y + 0.4, ev.u.z), new THREE.Vector3(ev.e.x, this._ey(ev.e), ev.e.z)], 0xd8d0c8, 0.5, 0.02); break;
      case 'leap': P.burst(ev.e.x, BOARD_Y + 0.3, ev.e.z, 8, 1.6, 0.4, 0.06, 0xb8c2d2, 3); this.h.floater(V.set(ev.e.x, BOARD_Y + 1, ev.e.z), 'Bond !', 'bad'); break;
      case 'cloak': break;
      case 'rituel': this._ritualFx(ev); break;
      case 'flame': break;
      case 'wave_clear': for (const pod of this.board.pods) if (pod.visible) this.dying.push({ g: pod, mats: pod.userData.mats, t: 0, dur: 1.2, keep: true }); break;
    }
  }
  _ritualFx(ev) {
    const P = this.parts, A = this.h.audio; const { x, z } = ev;
    A.sfx('ritual_cast');
    switch (ev.id) {
      case 'allumette': P.burst(x, BOARD_Y + 0.2, z, 40, 2.4, 0.8, 0.11, 0xff7a1a, -0.5); P.burst(x, BOARD_Y + 0.2, z, 20, 1.5, 0.6, 0.1, 0xffc23a, 0); this._ring(x, z, ev.r, 0xff7a1a, 0.5); this._flash(x, 1, z, 0xff8030, 1.5); A.sfx('match_strike'); A.sfx('flame'); break;
      case 'tonnerre': this.handle({ t: 'bolt', x, z }); this._ring(x, z, ev.r, 0xc8f0ff, 0.5); this.h.shake(0.4); break;
      case 'cloche': A.sfx('bell'); this._ring(0, 0, 6, 0xecc766, 1); this._ring(0, 0, 4, 0xecc766, 0.8); this.h.shake(0.3); break;
      case 'blizzard': for (let i = 0; i < 80; i++) P.emit((Math.random() - 0.5) * 7, 3 + Math.random() * 2, (Math.random() - 0.5) * 9, 1.5, -3 - Math.random() * 2, 0.5, 1.6, 0.09, 0xcfeeff, 0); A.sfx('frost'); this._flash(0, 3, 0, 0x8fd6e8, 1.5); break;
      case 'maree': for (const e of this.sim.enemies) P.burst(e.x, BOARD_Y + 0.3, e.z, 5, 1, 0.5, 0.08, 0x4a3a6a, 4); A.sfx('oil'); break;
      case 'pacte': { const c = this.h.candlePos; if (c) P.burst(c.x, c.y, c.z, 30, 1.6, 1, 0.1, 0xff5a1a, -1); A.sfx('flame_lost'); break; }
      case 'poudre': P.burst(x, BOARD_Y + 0.6, z, 20, 2, 0.6, 0.08, 0xffd27a, 1); A.sfx('upgrade'); break;
      case 'colle': for (const u of this.sim.units) if (u.kind !== 'tourelle') P.burst(u.x, BOARD_Y + 0.4, u.z, 8, 1, 0.7, 0.07, 0x9aff8a, -1); A.sfx('upgrade'); break;
      case 'signal': this._ring(x, z, ev.r, 0xffb050, 0.9); this._ring(x, z, ev.r * 0.5, 0xffb050, 0.6); A.sfx('radio_static'); break;
      case 'minuit': this._ring(0, 0, 6, 0xfff1dc, 1.2); A.sfx('bell', { pitch: 0.6 }); this._flash(0, 4, 0, 0xfff1dc, 1.5); break;
      case 'recel': A.sfx('coins'); break;
    }
  }
  _free(g) { g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose && !(o.isSprite)) o.material.dispose(); }); }

  // ---------------------------------------------------------------- mise à jour par image
  update(dt, simDt) {
    this.t += dt; const t = this.t; const sim = this.sim; const P = this.parts;
    for (const ev of sim.takeEvents()) { try { this.handle(ev); this.h.onEvent && this.h.onEvent(ev); } catch (err) { console.error('fx', ev.t, err); } }
    for (let i = this.timers.length - 1; i >= 0; i--) { const tm = this.timers[i]; tm.t -= dt; if (tm.t <= 0) { this.timers.splice(i, 1); tm.fn(); } }
    const active = sim.phase === 'vague';
    // unités
    for (const v of this.units.values()) {
      const u = v.u; const age = t - v.born;
      const dis = Math.max(0, 1 - age / 0.55);
      for (const m of v.mats) {
        m.uniforms.uDissolve.value = dis;
        v.flash = Math.max(0, v.flash - dt * 5);
        m.uniforms.uFlash.value = v.flash * 0.7;
        if (u.disabled > 0) m.uniforms.uColor.value.setRGB(0.4, 0.5, 0.7); else if (u.boost > 0 || sim.minuit > 0) m.uniforms.uColor.value.setRGB(1.25, 1.1, 0.8); else m.uniforms.uColor.value.setRGB(1, 1, 1);
        if (u.burning > 0) m.uniforms.uEmissive.value.setRGB(0.5, 0.18, 0.02); else m.uniforms.uEmissive.value.setRGB(0, 0, 0);
      }
      if (v.pop) { v.pop = Math.max(0, v.pop - dt * 3); const s = 1.1 * (1 + Math.sin(v.pop * Math.PI) * 0.25); v.g.scale.set(s, 1.1 * (1 + Math.sin(v.pop * Math.PI) * 0.4), s); }
      if (u.disabled > 0 && Math.random() < dt * 8) P.emit(u.x + (Math.random() - 0.5) * 0.4, BOARD_Y + 0.5 + Math.random() * 0.4, u.z + (Math.random() - 0.5) * 0.4, 0, 0.6, 0, 0.3, 0.05, 0x4fe0e8, 0);
      if (u.burning > 0 && Math.random() < dt * 14) P.emit(u.x + (Math.random() - 0.5) * 0.7, BOARD_Y + 0.05, u.z + (Math.random() - 0.5) * 0.7, 0, 0.8 + Math.random(), 0, 0.5, 0.1, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, -0.5);
      v.aim = lerpAng(v.aim, u.kind === 'tourelle' || u.fire > 0 ? u.aim : v.baseRot, Math.min(1, dt * 12));
      const st = v.st || (v.st = {});
      st.fire = u.fire; st.moving = false; st.stun = u.disabled > 0 ? 1 : 0; st.hp = u.hp / u.maxHp; st.active = active;
      if (u.kind === 'tourelle') st.aim = v.aim; else { st.aim = 0; if (u.kind === 'creature') v.g.rotation.y = v.aim; }
      if (v.g.userData.anim) { try { v.g.userData.anim(t, st, dt); } catch (e) { v.g.userData.anim = null; } }
      if (v.bar) { const f = Math.max(0, u.hp / u.maxHp); v.bar.visible = f < 0.999; v.bar.userData.fg.scale.x = v.bar.userData.w * f; v.bar.rotation.y = -v.g.rotation.y; }
    }
    // ennemis
    for (const v of this.enemies.values()) {
      const e = v.e, st = e.st, g = v.g;
      const k = Math.min(1, dt * 16);
      g.position.x += (e.x - g.position.x) * k; g.position.z += (e.z - g.position.z) * k;
      g.rotation.y = lerpAng(g.rotation.y, st.fear > 0 ? e.ang + Math.PI : e.ang, Math.min(1, dt * 8));
      const age = t - v.born;
      const sc = Math.min(1, age / 0.35); g.scale.setScalar(sc * (e.def.boss ? 1 : 1.22) * (e.grounded > 0 ? 0.92 : 1));
      if (e.fly) g.position.y += ((e.grounded > 0 ? BOARD_Y - 0.55 : BOARD_Y - 0.06) - g.position.y) * Math.min(1, dt * 6);
      v.flash = Math.max(0, v.flash - dt * 7);
      const frozen = st.frozen > 0;
      for (const m of v.mats) {
        const U = m.uniforms;
        U.uDissolve.value = Math.max(0, 1 - age / 0.4);
        U.uFlash.value = frozen ? Math.max(0.5, v.flash) : v.flash * 0.85;
        U.uFlashColor.value.set(frozen ? 0x9fdcf0 : 0xffffff);
        if (st.oil > 0) U.uColor.value.setRGB(0.45, 0.38, 0.6); else if (st.rust > 0) U.uColor.value.setRGB(1.1, 0.62, 0.36); else if (st.mark > 0) U.uColor.value.setRGB(1.15, 0.95, 0.75); else U.uColor.value.setRGB(1, 1, 1);
        if (st.burn > 0) U.uEmissive.value.setRGB(0.32 + 0.1 * Math.sin(t * 30), 0.1, 0); else if (e.shielded) U.uEmissive.value.setRGB(0, 0.1, 0.14); else U.uEmissive.value.setRGB(0, 0, 0);
        if (e.def.special === 'furtif') U.uOpacity.value += ((e.cloaked ? 0.3 : 1) - U.uOpacity.value) * Math.min(1, dt * 5);
      }
      if (st.burn > 0) { v.burnT -= dt; if (v.burnT <= 0) { v.burnT = 0.09; P.emit(e.x + (Math.random() - 0.5) * 0.25, this._ey(e), e.z + (Math.random() - 0.5) * 0.25, 0, 0.9 + Math.random() * 0.6, 0, 0.4, 0.09, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, -0.5); } }
      if (st.poison > 0 && Math.random() < dt * 5) P.emit(e.x, this._ey(e), e.z, 0, 0.5, 0, 0.4, 0.06, 0x7ab648, 0);
      if (st.stun > 0 && !frozen && Math.random() < dt * 6) P.emit(e.x + (Math.random() - 0.5) * 0.3, this._ey(e) + 0.3, e.z, 0, 0.3, 0, 0.3, 0.05, 0xfff1b0, 0);
      const s = v.st || (v.st = {});
      s.moving = !e.blockedBy && st.stun <= 0 && active; s.fire = e.fire; s.stun = st.stun > 0 ? 1 : 0; s.hp = e.hp / e.maxHp; s.speed = e.def.speed;
      if (g.userData.anim) { try { g.userData.anim(t, s, dt); } catch (err) { console.warn('anim', e.id, err); g.userData.anim = null; } }
      if (g.userData.shield) g.userData.shield.visible = e.def.special === 'archange' ? e.shieldOn : true;
      if (g.userData.plates) g.userData.plates.forEach((pl, i) => { pl.visible = i < e.plates; });
      const f = Math.max(0, e.hp / e.maxHp);
      v.bar.visible = (f < 0.999 || e.def.boss) && !(e.cloaked);
      v.bar.userData.fg.scale.x = v.bar.userData.w * f; v.bar.rotation.y = -g.rotation.y;
    }
    // projectiles
    for (const [id, pv] of this.projs) {
      const p = pv.p, m = pv.m;
      if (!p.alive) { this.group.remove(m); this.projs.delete(id); continue; }
      if (p.t < 0) continue;
      m.visible = true;
      const f = Math.min(1, p.t / p.dur);
      const ty = BOARD_Y + (p.tfly ? 0.8 : 0.3);
      let y = m.userData.y0 + (ty - m.userData.y0) * f;
      if (p.kind === 'obus') y += Math.sin(f * Math.PI) * 2.2; else if (p.kind === 'huile' || p.kind === 'rouille') y += Math.sin(f * Math.PI) * 0.7;
      V.set(p.x, y, p.z);
      m.lookAt(V.x + (p.tx - p.sx), y + (p.kind === 'obus' ? Math.cos(f * Math.PI) * 2 : 0), V.z + (p.tz - p.sz));
      m.position.copy(V);
      if (p.kind === 'obus' && Math.random() < 0.5) P.emit(V.x, V.y, V.z, 0, 0, 0, 0.25, 0.06, 0xff8a2a, 0);
    }
    // disparitions par dissolution
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i]; d.t += dt;
      const f = Math.min(1, d.t / d.dur);
      for (const m of d.mats) m.uniforms.uDissolve.value = f;
      if (f >= 1) { this.dying.splice(i, 1); if (d.keep) { d.g.visible = false; for (const m of d.mats) m.uniforms.uDissolve.value = 0; } else { if (d.g.parent) d.g.parent.remove(d.g); this._free(d.g); } }
    }
    // anneaux
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; const f = Math.min(1, r.t / r.dur);
      const e = 1 - (1 - f) * (1 - f);
      r.m.scale.setScalar(Math.max(0.01, r.r * e)); r.m.material.opacity = 1 - f;
      if (f >= 1) { this.group.remove(r.m); r.m.material.dispose(); this.rings.splice(i, 1); }
    }
    // éclairs
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i]; l.t += dt;
      if (l.t >= l.dur) { this.group.remove(l.l); l.l.geometry.dispose(); l.l.material.dispose(); this.lines.splice(i, 1); continue; }
      this._jag(l); l.l.material.opacity = 1 - l.t / l.dur;
    }
    // capsules qui tombent
    for (let i = this.pods.length - 1; i >= 0; i--) {
      const p = this.pods[i]; p.t += dt;
      const f = Math.min(1, p.t / 0.8);
      p.pod.position.y = BOARD_Y - 0.06 + (1 - f * f) * 16;
      if (f < 1) { P.emit(p.x + (Math.random() - 0.5) * 0.2, p.pod.position.y + 0.6, p.z, 0, 1.5, 0, 0.5, 0.14, 0xff7a1a, 0); }
      else {
        this.pods.splice(i, 1);
        P.burst(p.x, BOARD_Y + 0.1, p.z, 40, 3.4, 0.9, 0.1, 0xff8a2a, 5); P.burst(p.x, BOARD_Y + 0.1, p.z, 20, 2, 1.2, 0.12, 0x8a7a6a, 2);
        this._ring(p.x, p.z, 1.8, 0xffb050, 0.6); this._ring(p.x, p.z, 1.1, 0xff5a1a, 0.4);
        this._flash(p.x, 1.5, p.z, 0xffa050, 2.2); this.h.shake(0.75); this.h.audio.sfx('pod_impact');
      }
    }
    P.update(dt);
    // lumière d'effets (index 3)
    this.flash = Math.max(0, this.flash - dt * 6);
    setLight(3, this.flashPos.x, this.flashPos.y, this.flashPos.z, this.flashCol, this.flash * 1.6, 9);
  }

  setQuality(lowH, fovDeg) { this.parts.uScale.value = lowH / (2 * Math.tan((fovDeg * Math.PI) / 360)); }

  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.scene.remove(this.group);
    setLight(3, 0, 0, 0, 0x000000, 0, 1);
  }
}
