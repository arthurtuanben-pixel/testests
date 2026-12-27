// Vue 3D d'une veillée : synchronise la simulation avec les modèles, joue les effets et les sons.
import { THREE, G, setLight } from './psx.js';
import { cardModel, enemyModel, propModel } from './models.js';
import { BOARD_Y, PATH_Y } from './board.js';
import { CARDS } from './data/cards.js';

const V = new THREE.Vector3(), _d = new THREE.Vector3();
const POD_FALL = 1.05; // durée de chute d'une capsule (les machines sortent à 1,2 s)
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
    this.seek[i] = { sx: x, sy: y, sz: z, tx, ty, tz, h: 0.7 + Math.random() * 0.9, cb };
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
        const tw = 0.75 + 0.45 * Math.abs(Math.sin(k * 26 + i)); // scintille en vol
        size[i] = base[i * 4 + 3] * tw;
        col[i * 3] = base[i * 4] * 1.3; col[i * 3 + 1] = base[i * 4 + 1] * 1.3; col[i * 3 + 2] = base[i * 4 + 2] * 1.3;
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
// Marques d'écran (barres de vie, pictogrammes d'état) : rectangles calés sur les pixels basse résolution,
// tous dessinés en un seul appel (instances). L'unité de mise en page vaut ~1 pixel basse résolution (≥ 0,055 case).
class Marks {
  constructor(n = 1400) {
    this.n = n; this.count = 0; this.ax = 0; this.ay = 0; this.az = 0;
    this.anchor = new Float32Array(n * 3); this.rc = new Float32Array(n * 4); this.col = new Float32Array(n * 3);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    const dyn = (arr, k) => { const a = new THREE.InstancedBufferAttribute(arr, k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('aAnchor', dyn(this.anchor, 3)); g.setAttribute('aRect', dyn(this.rc, 4)); g.setAttribute('aCol', dyn(this.col, 3));
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      uniforms: { uRes: G.uRes, uUnit: { value: 0.055 } },
      vertexShader: `attribute vec3 aAnchor; attribute vec4 aRect; attribute vec3 aCol; uniform vec2 uRes; uniform float uUnit; varying vec3 vC;
        void main(){
          vC = aCol;
          vec4 clip = projectionMatrix * viewMatrix * vec4(aAnchor, 1.0);
          float w = max(clip.w, 0.001);
          float u = max(1.0, floor(uUnit * projectionMatrix[1][1] * uRes.y / w + 0.5) * 0.5); // pixels par unité de mise en page, par demi-pas
          vec2 base = floor((clip.xy / w * 0.5 + 0.5) * uRes + 0.5);
          vec2 px = base + floor(mix(aRect.xy, aRect.zw, position.xy) * u + 0.5);
          gl_Position = clip.w > 0.0 ? vec4(px / uRes * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.0); }',
      depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 30;
  }
  begin() { this.count = 0; }
  /** point d'ancrage (monde) des rectangles suivants */
  at(x, y, z) { this.ax = x; this.ay = y; this.az = z; }
  /** rectangle x0,y0 → x1,y1 en unités de mise en page autour de l'ancre (y vers le haut) */
  rect(x0, y0, x1, y1, hex) {
    const i = this.count; if (i >= this.n) return; this.count = i + 1;
    this.anchor[i * 3] = this.ax; this.anchor[i * 3 + 1] = this.ay; this.anchor[i * 3 + 2] = this.az;
    this.rc[i * 4] = x0; this.rc[i * 4 + 1] = y0; this.rc[i * 4 + 2] = x1; this.rc[i * 4 + 3] = y1;
    this.col[i * 3] = (hex >> 16 & 255) / 255; this.col[i * 3 + 1] = (hex >> 8 & 255) / 255; this.col[i * 3 + 2] = (hex & 255) / 255;
  }
  end() {
    const g = this.mesh.geometry; g.instanceCount = this.count; this.mesh.visible = this.count > 0;
    g.attributes.aAnchor.needsUpdate = true; g.attributes.aRect.needsUpdate = true; g.attributes.aCol.needsUpdate = true;
  }
}
/** traînée de feu d'une capsule : deux lames croisées le long de +Y, larges et claires en tête, fines et éteintes en queue */
function streakGeo() {
  const P = [], C = [];
  const blade = (ax, az, w0, w1, len, c0) => {
    for (const [sd, y] of [[-w0, 0], [w0, 0], [w1, len], [-w0, 0], [w1, len], [-w1, len]]) { P.push(ax * sd, y, az * sd); if (y) C.push(0, 0, 0); else C.push(c0[0], c0[1], c0[2]); }
  };
  for (const [ax, az] of [[1, 0], [0, 1]]) { blade(ax, az, 0.36, 0.04, 7, [1, 0.42, 0.08]); blade(ax, az, 0.15, 0.02, 4.2, [1, 0.9, 0.6]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
/** ombre de contact : deux disques noirs superposés (pénombre + cœur), à plat, rayon 1 */
function blobGeo() {
  const P = [], N = 12;
  for (const [r, y] of [[1, 0], [0.62, 0.004]]) for (let i = 0; i < N; i++) {
    const a = i / N * 6.2832, b = (i + 1) / N * 6.2832;
    P.push(0, y, 0, Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(b) * r, y, Math.cos(b) * r);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  return g;
}
const SH_MAX = 192;
// pictogrammes d'état : brûlure, huile, gel, rouille, étourdi, poison, marqué → [fond, liseré]
const PIP = [[0xff7a14, 0x000000], [0x3c1f78, 0xd6c2ff], [0x5ae6ff, 0x000000], [0xa8521c, 0x000000], [0xffe93a, 0x000000], [0x5fd83a, 0x000000], [0xf2ead8, 0x000000]];

// ---------------------------------------------------------------------------
export class View {
  /** hooks : { audio, shake(s), floater(vec3, text, cls), onLoot(n, kind), onFlash(force 0..1, couleur) facultatif, cabin, quality } */
  constructor(scene, sim, board, hooks) {
    this.scene = scene; this.sim = sim; this.board = board; this.h = hooks;
    this.group = new THREE.Group(); scene.add(this.group);
    this.units = new Map(); this.enemies = new Map(); this.projs = new Map();
    this.dying = []; this.rings = []; this.lines = []; this.pods = []; this.timers = [];
    this.parts = new Particles(1400); this.group.add(this.parts.points);
    this.marks = new Marks(1400); this.group.add(this.marks.mesh);
    this.flash = 0; this.flashPos = new THREE.Vector3(); this.flashCol = new THREE.Color(0xffc080);
    this.bag = hooks.bagPos || new THREE.Vector3(5.4, 0.6, -1);
    this.t = 0;
    // réserves : rien n'est recréé pendant le combat (anneaux, éclairs, projectiles, modèles de machines)
    this.ringPool = []; this.linePool = []; this.projPool = []; this.modelPool = new Map();
    this._tp = Array.from({ length: 8 }, () => new THREE.Vector3()); // points temporaires des éclairs
    this._pip = new Int8Array(8); this.blazeT = -9;
    this.projGeo = new THREE.BoxGeometry(0.07, 0.07, 0.34);
    this.streakGeo = streakGeo(); this.streaks = [];
    this.projMats = {
      clou: new THREE.MeshBasicMaterial({ color: 0xd8d0b8 }), balle: new THREE.MeshBasicMaterial({ color: 0xfff1b0 }), harpon: new THREE.MeshBasicMaterial({ color: 0xb8923a }),
      abeille: new THREE.MeshBasicMaterial({ color: 0xffd23a }), huile: new THREE.MeshBasicMaterial({ color: 0x6a4ab0 }), rouille: new THREE.MeshBasicMaterial({ color: 0xc8622a }), obus: new THREE.MeshBasicMaterial({ color: 0x5a5a60 }),
    };
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 24); this.ringGeo.rotateX(-Math.PI / 2);
    this.lineMat = new THREE.LineBasicMaterial({ color: 0xc8f0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    // ombres de contact de toutes les unités et machines au sol : UN maillage instancié, matrices réécrites chaque image
    this.shadows = new THREE.InstancedMesh(blobGeo(), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false }), SH_MAX);
    this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shA = this.shadows.instanceMatrix.array; this.shA.fill(0); this.shN = 0;
    for (let i = 0; i < SH_MAX; i++) { this.shA[i * 16 + 5] = 1; this.shA[i * 16 + 15] = 1; }
    this.shadows.count = 0; this.shadows.frustumCulled = false; this.shadows.renderOrder = 1; this.group.add(this.shadows);
    for (const u of sim.units) this._addUnit(u, true);
  }

  // ---------------------------------------------------------------- fabriques
  _addUnit(u, instant) {
    const g = cardModel(u.id);
    g.position.set(u.x, u.kind === 'tourelle' ? BOARD_Y : PATH_Y, u.z);
    if (u.kind !== 'tourelle') { const p = this.sim.paths.find((pp) => pp.cellD.has(u.c + u.r * 7)); if (p) { const d = p.cellD.get(u.c + u.r * 7); const o = {}; this.sim.pathPos(p, Math.max(0, d - 0.01), o); g.rotation.y = Math.atan2(-o.dx, -o.dz); } }
    const v = { g, u, mats: g.userData.mats, born: instant ? -9 : this.t, aim: g.rotation.y, baseRot: g.rotation.y, flash: 0, hpShown: 1, h: (g.userData.height || 0.8) * 1.1 };
    for (const m of v.mats) m.uniforms.uDissolve.value = instant ? 0 : 1;
    g.scale.setScalar(1.1);
    this.group.add(g); this.units.set(u.uid, v);
    return v;
  }
  _addEnemy(e) {
    const pool = this.modelPool.get(e.id);
    let g = pool && pool.pop();
    if (!g) { g = enemyModel(e.id); g.userData.op0 = g.userData.mats.map((m) => m.uniforms.uOpacity.value); }
    g.position.set(e.x, PATH_Y, e.z); g.rotation.y = e.ang;
    const v = { g, e, mats: g.userData.mats, born: this.t, flash: 0, hpShown: 1, burnT: 0, h: g.userData.height || 0.6 };
    v.mats.forEach((m, i) => { const U = m.uniforms; U.uDissolve.value = 1; U.uDissolveColor.value.set(0x9fe8ff); U.uFlash.value = 0; U.uColor.value.setRGB(1, 1, 1); U.uEmissive.value.setRGB(0, 0, 0); U.uOpacity.value = g.userData.op0[i]; });
    if (g.userData.shadow) g.userData.shadow.visible = true;
    this.group.add(g); this.enemies.set(e.uid, v);
    return v;
  }
  /** pose une ombre de contact (disque de rayon r) pour cette image */
  _shadow(x, y, z, r) {
    const i = this.shN; if (i >= SH_MAX || r <= 0.01) return; this.shN = i + 1;
    const a = this.shA, o = i * 16; a[o] = r; a[o + 10] = r; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z;
  }
  /** rend un modèle de machine à la réserve (les boss sont détruits) */
  _recycle(g, e) {
    if (g.parent) g.parent.remove(g);
    if (e.def.boss) { this._free(g); return; }
    let pool = this.modelPool.get(e.id); if (!pool) this.modelPool.set(e.id, pool = []);
    if (pool.length < 14) pool.push(g); else this._free(g);
  }
  /** barre de vie au-dessus d'un point : cadre noir, fond sombre, part perdue en clair, vie en couleur franche. Renvoie sa hauteur. */
  _bar(x, y, z, W, f, ghost, hex, boss) {
    const M = this.marks, x0 = -W / 2, top = boss ? 6 : 4;
    M.at(x, y, z);
    M.rect(x0 - 1, 0, x0 + W + 1, top, 0x000000);
    M.rect(x0, 1, x0 + W, top - 1, 0x2e1412);
    if (ghost > f + 0.01) M.rect(x0 + W * f, 1, x0 + W * ghost, top - 1, 0xfff4d8);
    if (f > 0) M.rect(x0, 1, x0 + Math.max(1, W * f), top - 1, hex);
    return top;
  }
  /** jusqu'à 4 carrés d'état (indices de PIP dans this._pip), posés à la hauteur yb au-dessus de l'ancre courante */
  _pips(k, yb) {
    const M = this.marks, pp = this._pip; let x = -(k * 4 + 1) / 2;
    for (let i = 0; i < k; i++, x += 4) M.rect(x, yb, x + 5, yb + 5, 0x000000);
    x = -(k * 4 + 1) / 2;
    for (let i = 0; i < k; i++, x += 4) {
      const c = PIP[pp[i]];
      if (c[1]) M.rect(x, yb, x + 5, yb + 5, c[1]);
      M.rect(x + 1, yb + 1, x + 4, yb + 4, c[0]);
      if (pp[i] === 0) M.rect(x + 2, yb + 1, x + 3, yb + 3, 0xffe45a); // cœur de flamme
    }
  }
  /** pictogramme « hors service » : croix claire sur fond nuit, cadre cyan */
  _offIcon(x, y, z) {
    const M = this.marks; M.at(x, y, z);
    M.rect(-4, 0, 4, 8, 0x000000); M.rect(-3, 1, 3, 7, 0x4fe0e8); M.rect(-2, 2, 2, 6, 0x0a1830);
    for (let i = 0; i < 4; i++) { M.rect(-2 + i, 2 + i, -1 + i, 3 + i, 0xfff7b0); M.rect(-2 + i, 5 - i, -1 + i, 6 - i, 0xfff7b0); }
  }
  /** anneau au sol qui s'ouvre de r0 à r (r0 > r : il se resserre) */
  _ring(x, z, r, color, dur = 0.45, y = BOARD_Y + 0.05, r0 = 0) {
    const o = this.ringPool.pop() || { m: new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })), r: 0, r0: 0, t: 0, dur: 0 };
    o.m.material.color.set(color); o.m.material.opacity = r0 > r ? 0 : 1;
    o.m.position.set(x, y, z); o.m.renderOrder = 15; o.m.scale.setScalar(Math.max(0.01, r0));
    o.r = r; o.r0 = r0; o.t = 0; o.dur = dur;
    this.group.add(o.m); this.rings.push(o);
  }
  /** éclair brisé passant par les n premiers points de pts (copiés : on peut passer this._tp) */
  _line(pts, n, color, dur = 0.14, jitter = 0.12) {
    let o = this.linePool.pop();
    if (!o) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(29 * 3), 3));
      const l = new THREE.Line(g, this.lineMat.clone()); l.frustumCulled = false; l.renderOrder = 18;
      o = { l, pts: Array.from({ length: 8 }, () => new THREE.Vector3()), n: 0, t: 0, dur: 0, jitter: 0 };
    }
    n = Math.min(n, 8); for (let i = 0; i < n; i++) o.pts[i].copy(pts[i]);
    o.n = n; o.t = 0; o.dur = dur; o.jitter = jitter;
    o.l.material.color.set(color); o.l.material.opacity = 1; o.l.geometry.setDrawRange(0, (n - 1) * 4 + 1);
    this._jag(o); this.group.add(o.l); this.lines.push(o);
  }
  _pt(i, x, y, z) { return this._tp[i].set(x, y, z); }
  _jag(o) {
    const a = o.l.geometry.attributes.position.array; let k = 0;
    for (let i = 0; i < o.n - 1; i++) {
      const p = o.pts[i], q = o.pts[i + 1];
      for (let s = 0; s < 4; s++) { const f = s / 4; const j = s === 0 ? 0 : o.jitter; a[k++] = p.x + (q.x - p.x) * f + (Math.random() - 0.5) * j; a[k++] = p.y + (q.y - p.y) * f + (Math.random() - 0.5) * j; a[k++] = p.z + (q.z - p.z) * f + (Math.random() - 0.5) * j; }
    }
    const e = o.pts[o.n - 1]; a[k++] = e.x; a[k++] = e.y; a[k++] = e.z;
    o.l.geometry.attributes.position.needsUpdate = true;
  }
  /** lueur d'effet : la plus forte du moment l'emporte (un petit impact ne déplace pas la lumière d'une explosion) */
  _flash(x, y, z, color, amount) { if (amount >= this.flash * 0.7) { this.flashPos.set(x, y, z); this.flashCol.set(color); } this.flash = Math.max(this.flash, amount); }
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
        const ud = pod.userData;
        for (let i = this.dying.length - 1; i >= 0; i--) if (this.dying[i].g === pod) this.dying.splice(i, 1); // encore en train de s'effacer
        if (ud.restY === undefined) { ud.restX = pod.position.x; ud.restY = pod.position.y; ud.restZ = pod.position.z; }
        // trajectoire oblique, venue de l'extérieur de la maquette ; une traînée de feu la suit
        ud.dx = (ud.restX < 0 ? -1 : 1) * 3.4; ud.dy = 8.5; ud.dz = -2.2;
        if (!ud.streak) { ud.streak = new THREE.Mesh(this.streakGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); ud.streak.renderOrder = 16; ud.streak.frustumCulled = false; this.group.add(ud.streak); this.streaks.push(ud.streak); }
        ud.streak.quaternion.setFromUnitVectors(V.set(0, 1, 0), _d.set(ud.dx, ud.dy, ud.dz).normalize());
        ud.streak.visible = true; ud.streak.material.opacity = 1; ud.streak.scale.set(1, 1, 1); ud.streak.userData.fade = 0;
        pod.visible = true; pod.position.set(ud.restX + ud.dx, ud.restY + ud.dy, ud.restZ + ud.dz);
        for (const m of ud.mats) m.uniforms.uDissolve.value = 0;
        this.pods.push({ pod, t: 0, x: ev.x, z: ev.z, acc: 0 });
        this._ring(ev.x, ev.z, 0.45, 0xff5a2a, POD_FALL, PATH_Y + 0.05, 2.6); this._ring(ev.x, ev.z, 0.3, 0xffb050, POD_FALL, PATH_Y + 0.05, 1.5); // la cible se resserre sur le point d'impact
        A.sfx('pod_incoming');
        break;
      }
      case 'proj': {
        const p = ev.pr;
        const m = this.projPool.pop() || new THREE.Mesh(this.projGeo, this.projMats.clou);
        m.material = this.projMats[p.kind] || this.projMats.clou;
        if (p.kind === 'obus' || p.kind === 'huile' || p.kind === 'rouille') m.scale.set(2.4, 2.4, 0.5);
        else if (p.kind === 'harpon') m.scale.set(1, 1, 1.8);
        else if (p.kind === 'abeille') m.scale.set(1.2, 1.2, 0.3);
        else m.scale.set(1, 1, 1);
        const uv = this.units.get(p.src.unit.uid);
        m.userData.y0 = uv ? this._muzzle(uv).y : BOARD_Y + 0.5; m.visible = false;
        this.group.add(m); this.projs.set(p.uid, { m, p });
        break;
      }
      case 'shot': {
        const k = ev.kind;
        A.sfx(k === 'obus' ? 'shot_mortar' : k === 'balle' ? 'sniper' : k === 'harpon' ? 'harpoon' : k === 'abeille' ? 'bees' : k === 'huile' ? 'oil' : k === 'rouille' ? 'rust' : 'shot_nail', { vol: k === 'clou' ? 0.5 : 0.8 });
        const v = this.units.get(ev.u.uid);
        if (v) {
          const mz = this._muzzle(v), heavy = k === 'balle' || k === 'obus' || k === 'salve';
          const mc = k === 'huile' ? 0x9a7aff : k === 'rouille' ? 0xff8a3a : 0xffe9a0;
          P.emit(mz.x, mz.y, mz.z, 0, 0, 0, 0.07, heavy ? 0.3 : 0.18, mc, 0); // éclair de bouche
          P.burst(mz.x, mz.y, mz.z, heavy ? 6 : 2, 1.3, 0.2, 0.06, mc, 0);
          if (heavy) this._flash(mz.x, mz.y + 0.3, mz.z, 0xffc070, 0.55);
        }
        break;
      }
      case 'cone': {
        const v = this.units.get(ev.u.uid); if (!v) break;
        const mz = this._muzzle(v); const a = ev.u.aim;
        for (let i = 0; i < 4; i++) { const s = 2.2 + Math.random() * 1.8, da = (Math.random() - 0.5) * 0.7; P.emit(mz.x, mz.y, mz.z, Math.sin(a + da) * s, 0.2 + Math.random() * 0.5, Math.cos(a + da) * s, 0.4 + Math.random() * 0.25, 0.13, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, -0.6); }
        A.sfx('flame', { vol: 0.4 });
        break;
      }
      case 'zap': {
        const v = this.units.get(ev.u.uid); const mz = v ? this._muzzle(v) : V.set(ev.u.x, 1, ev.u.z);
        const tp = this._tp; let n = 0; tp[n++].set(mz.x, mz.y, mz.z);
        for (let i = 1; i < ev.pts.length && n < tp.length; i++) { const q = ev.pts[i]; tp[n++].set(q.x, BOARD_Y + (q.fly ? 0.85 : 0.35), q.z); P.burst(q.x, BOARD_Y + 0.4, q.z, 3, 1.4, 0.22, 0.07, 0xc8f0ff, 3); }
        if (n > 1) { this._line(tp, n, 0xc8f0ff, 0.18, 0.16); this._line(tp, n, 0xffffff, 0.1, 0.08); this._flash(tp[1].x, 1, tp[1].z, 0x9fd0ff, 0.7); }
        A.sfx('zap', { vol: 0.7 });
        break;
      }
      case 'beam': {
        const v = this.units.get(ev.u.uid); if (!v) break; const mz = this._muzzle(v);
        this._pt(0, mz.x, mz.y, mz.z); this._pt(1, ev.e.x, this._ey(ev.e), ev.e.z); this._line(this._tp, 2, 0x4fe0e8, 0.1, 0.03);
        if (Math.random() < 0.3) P.burst(ev.e.x, this._ey(ev.e), ev.e.z, 2, 1, 0.25, 0.05, 0x4fe0e8, 2);
        break;
      }
      case 'bolt': {
        const y = BOARD_Y + (ev.fly ? 0.8 : 0.2);
        this._pt(0, ev.x + 0.4, 6, ev.z - 0.6); this._pt(1, ev.x - 0.2, 3.6, ev.z + 0.2); this._pt(2, ev.x + 0.15, 1.8, ev.z); this._pt(3, ev.x, y, ev.z);
        this._line(this._tp, 4, 0xf0f8ff, 0.22, 0.35); this._line(this._tp, 4, 0xc8e8ff, 0.3, 0.2);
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
        else {
          A.sfx('hit', { vol: 0.35 }); const y = this._ey(ev.e), ic = ev.fire ? 0xff8a2a : 0xffe0a0;
          if (ev.kind === 'tir') { P.emit(ev.e.x, y, ev.e.z, 0, 0, 0, 0.08, ev.dmg > 30 ? 0.34 : 0.22, ev.fire ? 0xffb050 : 0xfff4d0, 0); P.burst(ev.e.x, y, ev.e.z, 2, 1.9, 0.2, 0.06, ic, 4); } // éclat d'impact
          if (ev.dmg >= 6) P.burst(ev.e.x, y, ev.e.z, ev.dmg > 30 ? 8 : 3, 1.6, 0.3, 0.06, ic, 4);
        }
        if (ev.dmg >= 25) this.h.floater(V.set(ev.e.x, this._ey(ev.e) + 0.4, ev.e.z), String(Math.round(ev.dmg)), ev.fire ? 'fire' : 'dmg');
        break;
      }
      case 'combo': {
        const v = this.enemies.get(ev.e.uid); if (!v) break; const y = this._ey(ev.e);
        const ct = this._comboT || (this._comboT = {}); const quiet = this.t - (ct[ev.k] || -9) < 0.9; if (!quiet) ct[ev.k] = this.t;
        if (quiet) { v.flash = 1; if (ev.k === 'huile') this._blaze(ev.e.x, ev.e.z, 0.6); break; }
        this.h.floater(V.set(ev.e.x, y + 0.7, ev.e.z), ev.k === 'huile' ? 'Huile + feu ×2' : ev.k === 'exec' ? 'Exécution ×2' : 'Gelée : éclat ×1,5', ev.k === 'huile' ? 'fire combo' : ev.k === 'exec' ? 'loot rich combo' : 'cold combo');
        if (ev.k === 'huile') { v.flash = 1; this._blaze(ev.e.x, ev.e.z, 1); }
        else if (ev.k === 'exec') { v.flash = 1; P.burst(ev.e.x, y, ev.e.z, 16, 2.8, 0.5, 0.09, 0xfff1b0, 5); this._ring(ev.e.x, ev.e.z, 0.8, 0xffe08a, 0.3); }
        else { P.burst(ev.e.x, y, ev.e.z, 14, 2.6, 0.5, 0.09, 0xbfefff, 5); P.emit(ev.e.x, y, ev.e.z, 0, 0, 0, 0.1, 0.4, 0xe8fbff, 0); this._ring(ev.e.x, ev.e.z, 0.7, 0xbfefff, 0.3); this._flash(ev.e.x, 1, ev.e.z, 0x9fdcf0, 0.9); }
        break;
      }
      case 'dot': { const v = this.enemies.get(ev.e.uid); if (v && ev.fire) { v.flash = Math.max(v.flash, 0.22); } break; }
      case 'status': {
        const e = ev.e; const y = this._ey(e);
        if (ev.s === 'burn') P.burst(e.x, y, e.z, 4, 0.8, 0.5, 0.08, 0xff7a1a, -1);
        else if (ev.s === 'freeze') { P.burst(e.x, y, e.z, 8, 1, 0.5, 0.07, 0x8fd6e8, 1); A.sfx('frost', { vol: 0.6 }); }
        else if (ev.s === 'stun') A.sfx('stun', { vol: 0.5 });
        else if (ev.s === 'oil') P.burst(e.x, y, e.z, 6, 1, 0.45, 0.08, 0x7a52d8, 5);
        else if (ev.s === 'rust') P.burst(e.x, y, e.z, 4, 0.8, 0.4, 0.07, 0xc8622a, 3);
        break;
      }
      case 'death': {
        const e = ev.e; const v = this.enemies.get(e.uid);
        const y = this._ey(e);
        if (v) { this.enemies.delete(e.uid); if (v.g.userData.shield) v.g.userData.shield.visible = false; if (v.g.userData.shadow) v.g.userData.shadow.visible = false; for (const m of v.mats) { m.uniforms.uDissolveColor.value.set(0xff8a2a); m.uniforms.uFlash.value = 0.6; m.uniforms.uFlashColor.value.set(0xffe9c0); } this.dying.push({ g: v.g, mats: v.mats, t: 0, dur: e.def.boss ? 1.6 : 0.45, e }); }
        const big = e.def.boss || e.def.size >= 0.5;
        // éclat net : cœur blanc bref, anneau, lueur, puis la gerbe de ferraille
        const ds = e.def.boss ? 2.4 : big ? 1.25 : 0.9;
        P.emit(e.x, y, e.z, 0, 0, 0, 0.2, 0.42 * ds, 0xfff6e0, 0);
        for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.6; P.emit(e.x + Math.cos(a) * 0.14 * ds, y + (i % 2 ? 0.12 : -0.05) * ds, e.z + Math.sin(a) * 0.14 * ds, Math.cos(a) * 2.2 * ds, 0.4, Math.sin(a) * 2.2 * ds, 0.2, 0.24 * ds, 0xffe2a0, 0); } // croix d'éclats
        this._ring(e.x, e.z, 0.75 * ds, 0xfff0c8, 0.32); this._ring(e.x, e.z, 0.4 * ds, 0xffb050, 0.22);
        if (!e.def.boss) this._flash(e.x, 0.9, e.z, 0xffc880, big ? 1.1 : 0.65);
        P.burst(e.x, y, e.z, e.def.boss ? 60 : big ? 20 : 11, e.def.boss ? 4 : 2.4, 0.7, 0.08, 0xffc23a, 5);
        P.burst(e.x, y, e.z, big ? 9 : 4, 1.6, 0.5, 0.07, 0x9fe8ff, 3);
        A.sfx(e.def.boss ? 'boss_die' : big ? 'enemy_die_big' : 'enemy_die_small', { vol: 0.7 });
        if (e.def.boss) { this.h.shake(1); this._flash(e.x, 2, e.z, 0xffd0a0, 2.5); if (this.h.onFlash) this.h.onFlash(0.7, 0xffd0a0); for (let i = 1; i < 6; i++) this.later(i * 0.22, () => { P.burst(e.x + (Math.random() - 0.5), y + Math.random(), e.z + (Math.random() - 0.5), 24, 3.5, 0.7, 0.09, 0xff8a2a, 5); this.h.audio.sfx('explode_big', { vol: 0.8 }); this.h.shake(0.5); }); }
        // la ferraille vole vers le sac
        const n = Math.min(10, Math.max(1, Math.round(ev.loot / (e.def.boss ? 8 : 1.5))));
        for (let i = 0; i < n; i++) this.later(0.12 + i * 0.05, () => P.fly(e.x + (Math.random() - 0.5) * 0.4, y, e.z + (Math.random() - 0.5) * 0.4, this.bag.x, this.bag.y, this.bag.z, 0.55 + Math.random() * 0.25, ev.rich ? 0.2 : 0.17, ev.rich ? 0xfff6c8 : 0xffd45a, () => { P.burst(this.bag.x, this.bag.y, this.bag.z, 3, 0.9, 0.3, 0.07, 0xffe9a0, 3); if (i === 0) this.h.onLoot(ev.loot, 'ferraille'); }));
        if (ev.noyaux) for (let i = 0; i < ev.noyaux; i++) this.later(0.3 + i * 0.15, () => { A.sfx('loot_core'); P.fly(e.x, y + 0.3, e.z, this.bag.x, this.bag.y, this.bag.z, 0.9, 0.26, 0x4fe0e8, () => { P.burst(this.bag.x, this.bag.y, this.bag.z, 8, 1.4, 0.4, 0.08, 0x9ff4ff, 3); this.h.onLoot(1, 'noyau'); }); });
        this.h.floater(V.set(e.x, y + 0.3, e.z), '+' + ev.loot, ev.rich ? 'loot rich' : 'loot');
        break;
      }
      case 'leak': {
        const e = ev.e; const v = this.enemies.get(e.uid);
        if (v && !ev.door) { this.enemies.delete(e.uid); this._recycle(v.g, e); }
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
      case 'spent': this.h.floater(V.set(ev.u.x, BOARD_Y + 0.5, ev.u.z), 'désarmé', 'dmg'); break;
      case 'door': this.h.floater(V.set(ev.e.x, BOARD_Y + 2.2, ev.e.z), 'Il cogne à la porte !', 'bad combo'); this.h.shake(0.9); break;
      case 'crush': this.h.floater(V.set(ev.u.x, BOARD_Y + 0.6, ev.u.z), 'Écrasé !', 'bad'); break;
      case 'embrase': this._blaze(ev.u.x, ev.u.z, 1.25); A.sfx('flame'); this.h.floater(V.set(ev.u.x, BOARD_Y + 0.7, ev.u.z), 'Embrasée !', 'fire'); break;
      case 'pool': this._ring(ev.x, ev.z, ev.r, 0xe8d9a8, 0.8); break;
      case 'jam': case 'toll': {
        this._ring(ev.x, ev.z, ev.r, ev.t === 'toll' ? 0xff6a3a : 0x4fe0e8, 0.7); this._ring(ev.x, ev.z, ev.r * 0.6, ev.t === 'toll' ? 0xff6a3a : 0x4fe0e8, 0.5);
        A.sfx(ev.t === 'toll' ? 'boss_roar_1' : 'jam'); if (ev.t === 'toll') this.h.shake(0.5);
        break;
      }
      case 'shell': { this._pt(0, ev.e.x, BOARD_Y + 0.6, ev.e.z); this._pt(1, (ev.e.x + ev.u.x) / 2, 2.6, (ev.e.z + ev.u.z) / 2); this._pt(2, ev.u.x, BOARD_Y + 0.4, ev.u.z); this._line(this._tp, 3, 0xff5a3a, 0.3, 0.05); this._ring(ev.u.x, ev.u.z, 0.7, 0x4fe0e8, 0.4); this._flash(ev.u.x, 1, ev.u.z, 0x4fe0e8, 1); P.burst(ev.u.x, BOARD_Y + 0.5, ev.u.z, 12, 2, 0.5, 0.07, 0x4fe0e8, 4); A.sfx('explode_small'); A.sfx('jam', { vol: 0.5 }); break; }
      case 'gaze': { this._pt(0, ev.e.x, BOARD_Y + 1.6, ev.e.z); this._pt(1, ev.u.x, BOARD_Y + 0.4, ev.u.z); this._line(this._tp, 2, 0xff3a2a, 0.5, 0.04); this._flash(ev.u.x, 1, ev.u.z, 0xff3020, 1.4); A.sfx('boss_roar_3', { vol: 0.6 }); this.h.shake(0.4); break; }
      case 'shield': A.sfx('shield_hit'); this.h.floater(V.set(ev.e.x, BOARD_Y + 2.4, ev.e.z), ev.on ? 'Égide levée' : 'Égide tombée !', ev.on ? 'bad' : 'good'); break;
      case 'plate': P.burst(ev.e.x, BOARD_Y + 1, ev.e.z, 30, 3, 0.8, 0.1, 0xb8c2d2, 6); A.sfx('enemy_die_big'); this.h.shake(0.5); this.h.floater(V.set(ev.e.x, BOARD_Y + 2, ev.e.z), 'Plaque arrachée !', 'good'); break;
      case 'heal': this._ring(ev.e.x, ev.e.z, ev.r, 0x5aff8a, 0.5); break;
      case 'bite': { const v = this.units.get(ev.u.uid); if (v) v.flash = 0.7; A.sfx('hit', { vol: 0.4, pitch: 0.7 }); break; }
      case 'melee': case 'peck': { P.burst(ev.e.x, this._ey(ev.e), ev.e.z, 3, 1.4, 0.25, 0.06, 0xe8d9a8, 4); break; }
      case 'web': this._pt(0, ev.u.x, BOARD_Y + 0.4, ev.u.z); this._pt(1, ev.e.x, this._ey(ev.e), ev.e.z); this._line(this._tp, 2, 0xd8d0c8, 0.5, 0.02); break;
      case 'leap': P.burst(ev.e.x, BOARD_Y + 0.3, ev.e.z, 8, 1.6, 0.4, 0.06, 0xb8c2d2, 3); this.h.floater(V.set(ev.e.x, BOARD_Y + 1, ev.e.z), 'Bond !', 'bad'); break;
      case 'cloak': break;
      case 'rituel': this._ritualFx(ev); break;
      case 'flame': break;
      case 'wave_clear': for (const pod of this.board.pods) if (pod.visible) this.dying.push({ g: pod, mats: pod.userData.mats, t: 0, dur: 1.2, keep: true }); break;
    }
  }
  /** incendie d'huile : flash orange, boule de feu, gerbe de flammes, anneaux, détonation (son limité en cadence) */
  _blaze(x, z, s = 1) {
    const P = this.parts, y = BOARD_Y + 0.12;
    for (let i = 0; i < 8; i++) { const a = i * 2.4, d = i ? (0.14 + i * 0.035) * s : 0; P.emit(x + Math.cos(a) * d, y + 0.2 + (i % 3) * 0.17 * s, z + Math.sin(a) * d, 0, 1.4, 0, 0.16 + i * 0.025, (0.36 - i * 0.02) * s, i % 3 === 0 ? 0xfff1c0 : i % 3 === 1 ? 0xffb040 : 0xff7a1a, 0); } // boule de feu
    P.burst(x, y, z, Math.round(24 * s), 2.4, 0.75, 0.14, 0xff7a1a, -1.6, 0.7);   // flammes qui montent
    P.burst(x, y, z, Math.round(14 * s), 1.5, 0.95, 0.11, 0xffd23a, -0.8, 0.7);
    P.burst(x, y + 0.2, z, Math.round(12 * s), 3.6, 0.45, 0.07, 0xfff1b0, 7);     // étincelles
    this._ring(x, z, 1.3 * s, 0xff8a2a, 0.45); this._ring(x, z, 0.75 * s, 0xffe08a, 0.3);
    this._flash(x, 1.1, z, 0xff8a30, 2);
    if (this.h.onFlash) this.h.onFlash(0.16 * s, 0xff8a30);
    if (this.t - this.blazeT > 0.22) { this.blazeT = this.t; this.h.audio.sfx('explode_small', { vol: 0.75 }); this.h.shake(0.1); }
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
    const M = this.marks; M.begin(); this.shN = 0;
    // unités
    for (const v of this.units.values()) {
      const u = v.u; const age = t - v.born;
      const dis = Math.max(0, 1 - age / 0.55);
      const off = u.disabled > 0, offP = off ? 0.24 + 0.16 * Math.sin(t * 11 + u.uid) : 0; // hors service : pulsation froide
      v.flash = Math.max(0, v.flash - dt * 5);
      const fl = Math.max(v.flash * 0.7, offP), fc = off && v.flash * 0.7 < offP ? 0x4fe0e8 : 0xffffff;
      for (const m of v.mats) {
        const U = m.uniforms;
        U.uDissolve.value = dis; U.uFlash.value = fl; U.uFlashColor.value.set(fc);
        if (off) U.uColor.value.setRGB(0.3, 0.46, 0.85); else if (u.spent) U.uColor.value.setRGB(0.36, 0.34, 0.4); else if (u.boost > 0 || sim.minuit > 0 || (sim.stoke > 0 && u.kind === 'tourelle')) U.uColor.value.setRGB(1.25, 1.1, 0.8); else U.uColor.value.setRGB(1, 1, 1);
        if (u.burning > 0) U.uEmissive.value.setRGB(0.5, 0.18, 0.02); else U.uEmissive.value.setRGB(0, 0, 0);
      }
      if (u.kind === 'tourelle') this._shadow(u.x, BOARD_Y + 0.014, u.z, 0.5 * (1 - dis)); else if (u.kind === 'creature') this._shadow(v.g.position.x, PATH_Y + 0.024, v.g.position.z, 0.4 * (1 - dis));
      if (v.pop) { v.pop = Math.max(0, v.pop - dt * 3); const s = 1.1 * (1 + Math.sin(v.pop * Math.PI) * 0.25); v.g.scale.set(s, 1.1 * (1 + Math.sin(v.pop * Math.PI) * 0.4), s); }
      if (off && Math.random() < dt * 20) P.emit(u.x + (Math.random() - 0.5) * 0.5, BOARD_Y + 0.3 + Math.random() * 0.6, u.z + (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 1.4, 0.4 + Math.random(), (Math.random() - 0.5) * 1.4, 0.28, 0.08, Math.random() < 0.3 ? 0xffffff : 0x4fe0e8, 3);
      if (u.burning > 0 && Math.random() < dt * 22) P.emit(u.x + (Math.random() - 0.5) * 0.7, BOARD_Y + 0.05, u.z + (Math.random() - 0.5) * 0.7, 0, 0.8 + Math.random(), 0, 0.55, 0.13, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, -0.5);
      v.aim = lerpAng(v.aim, u.kind === 'tourelle' || u.fire > 0 ? u.aim : v.baseRot, Math.min(1, dt * 12));
      const st = v.st || (v.st = {});
      st.fire = u.fire; st.moving = false; st.stun = off ? 1 : 0; st.hp = u.hp / u.maxHp; st.active = active;
      if (u.kind === 'tourelle') st.aim = v.aim; else { st.aim = 0; if (u.kind === 'creature') v.g.rotation.y = v.aim; }
      if (v.g.userData.anim) { try { v.g.userData.anim(t, st, dt); } catch (e) { v.g.userData.anim = null; } }
      // barre de vie dorée des créatures, pictogramme clignotant des tourelles hors service
      if (u.kind === 'creature') { const hf = Math.max(0, u.hp / u.maxHp); v.hpShown = Math.max(hf, v.hpShown - dt * 0.7); if (hf < 0.999 && dis <= 0) this._bar(u.x, v.g.position.y + v.h + 0.12, u.z, 10, hf, v.hpShown, 0xffc640, false); }
      if (off && Math.sin(t * 7) > -0.6) this._offIcon(u.x, BOARD_Y + v.h + 0.14, u.z);
    }
    // ennemis
    for (const v of this.enemies.values()) {
      const e = v.e, st = e.st, g = v.g;
      const k = Math.min(1, dt * 16);
      g.position.x += (e.x - g.position.x) * k; g.position.z += (e.z - g.position.z) * k;
      g.rotation.y = lerpAng(g.rotation.y, st.fear > 0 ? e.ang + Math.PI : e.ang, Math.min(1, dt * 8));
      const age = t - v.born;
      const sc = Math.min(1, age / 0.35) * (e.def.boss ? 1 : 1.38) * (e.grounded > 0 ? 0.92 : 1); g.scale.setScalar(Math.max(0.01, sc));
      if (e.fly) g.position.y += ((e.grounded > 0 ? PATH_Y - 0.5 : PATH_Y) - g.position.y) * Math.min(1, dt * 6);
      if (!g.userData.shadow) this._shadow(g.position.x, e.def.boss ? BOARD_Y + 0.014 : PATH_Y + 0.024, g.position.z, (g.userData.radius || 0.3) * sc * (e.def.boss ? 0.95 : 0.82)); // les volants portent leur propre ombre
      v.flash = Math.max(0, v.flash - dt * 7);
      const frozen = st.frozen > 0, oil = st.oil > 0, burn = st.burn > 0;
      // teintes d'état franches : huile = sombre à reflets violets, rouille = orange, gel = cyan clair, brûlure = braise pulsante
      // acier légèrement bleuté et lueur froide de base : les machines se détachent du sol sous la bougie
      let cr = 0.95, cg = 1.02, cb = 1.14, er = 0.035, eg = 0.055, eb = 0.1, fl = v.flash * 0.62, fc = 0xffffff;
      if (oil) { cr = 0.3; cg = 0.2; cb = 0.55; er = 0.04; eb = 0.13; }
      else if (st.rust > 0) { cr = 1.45; cg = 0.6; cb = 0.2; if (!burn) { er = 0.1; eg = 0.03; } }
      else if (st.mark > 0) { cr = 1.25; cg = 1.05; cb = 0.8; }
      else if (st.slow > 0) { cr = 0.78; cg = 0.95; cb = 1.25; }
      if (st.poison > 0) eg += 0.1;
      if (burn) { const pu = 0.5 + 0.5 * Math.sin(t * 12 + e.uid); const bk = e.def.boss ? 0.55 : 1; cr *= 0.85; cg *= 0.55; cb *= 0.42; er += (0.2 + 0.24 * pu) * bk; eg += (0.05 + 0.08 * pu) * bk; } // carcasse noircie, braise qui bat
      else if (e.shielded) { eg += 0.1; eb += 0.14; }
      if (frozen) { cr = 0.65; cg = 1; cb = 1.3; if (v.flash < 0.6) { fl = 0.6; fc = 0xb4ecff; } }
      else if (oil && v.flash < 0.3) { const gl = Math.max(0, Math.sin(t * 4.5 + e.uid * 1.7)); fl = Math.max(fl, gl * gl * gl * 0.34); fc = 0xb99cff; } // le reflet passe
      const dis = Math.max(0, 1 - age / 0.4), furtif = e.def.special === 'furtif';
      for (const m of v.mats) {
        const U = m.uniforms;
        U.uDissolve.value = dis; U.uFlash.value = fl; U.uFlashColor.value.set(fc);
        U.uColor.value.setRGB(cr, cg, cb); U.uEmissive.value.setRGB(er, eg, eb);
        if (furtif) U.uOpacity.value += ((e.cloaked ? 0.3 : 1) - U.uOpacity.value) * Math.min(1, dt * 5);
      }
      if (burn) { v.burnT -= dt; if (v.burnT <= 0) { v.burnT = 0.07; P.emit(e.x + (Math.random() - 0.5) * 0.3, this._ey(e), e.z + (Math.random() - 0.5) * 0.3, 0, 0.9 + Math.random() * 0.7, 0, 0.42, 0.12, Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, -0.5); } }
      if (oil && Math.random() < dt * 5) P.emit(e.x + (Math.random() - 0.5) * 0.3, this._ey(e), e.z + (Math.random() - 0.5) * 0.3, 0, 0, 0, 0.4, 0.07, 0x7a52d8, 4);
      if (st.poison > 0 && Math.random() < dt * 5) P.emit(e.x, this._ey(e), e.z, 0, 0.5, 0, 0.4, 0.07, 0x7ab648, 0);
      if (st.stun > 0 && !frozen && Math.random() < dt * 6) P.emit(e.x + (Math.random() - 0.5) * 0.3, this._ey(e) + 0.3, e.z, 0, 0.3, 0, 0.3, 0.06, 0xfff1b0, 0);
      const s = v.st || (v.st = {});
      s.moving = !e.blockedBy && st.stun <= 0 && active; s.fire = e.fire; s.stun = st.stun > 0 ? 1 : 0; s.hp = e.hp / e.maxHp; s.speed = e.def.speed;
      if (g.userData.anim) { try { g.userData.anim(t, s, dt); } catch (err) { console.warn('anim', e.id, err); g.userData.anim = null; } }
      if (g.userData.shield) { const sh = g.userData.shield; sh.visible = e.def.special === 'archange' ? e.shieldOn : true; if (!e.def.boss && sc > 0.05 && g.userData.anim) sh.scale.multiplyScalar(1 / sc); } // le dôme garde sa portée réelle malgré le grossissement du modèle
      if (g.userData.plates) { const pl = g.userData.plates; for (let i = 0; i < pl.length; i++) pl[i].visible = i < e.plates; }
      // barre de vie et pictogrammes d'état (rien tant que la machine est furtive)
      const f = Math.max(0, e.hp / e.maxHp); v.hpShown = Math.max(f, v.hpShown - dt * 0.7);
      if (!e.cloaked && dis < 0.5) {
        const pp = this._pip; let n = 0;
        if (burn) pp[n++] = 0;
        if (oil) pp[n++] = 1;
        if (frozen) pp[n++] = 2;
        if (st.rust > 0) pp[n++] = 3;
        if (st.stun > 0 && !frozen && n < 4) pp[n++] = 4;
        if (st.poison > 0 && n < 4) pp[n++] = 5;
        if (st.mark > 0 && n < 4) pp[n++] = 6;
        const boss = !!e.def.boss, bar = f < 0.999 && !boss;
        if (bar || n) {
          const ay = g.position.y + v.h * sc + 0.1; let yb = 0;
          if (bar) yb = this._bar(g.position.x, ay, g.position.z, boss ? 40 : 6 + 2 * Math.round(e.def.size * 5), f, v.hpShown, 0xff3326, boss) - 1; else M.at(g.position.x, ay, g.position.z);
          if (n) this._pips(n, yb);
        }
      }
    }
    M.end();
    this.shadows.count = this.shN; this.shadows.visible = this.shN > 0; this.shadows.instanceMatrix.needsUpdate = true;
    // projectiles : traînée courte derrière chaque tir
    for (const pv of this.projs.values()) {
      const p = pv.p, m = pv.m;
      if (!p.alive) { this.group.remove(m); this.projs.delete(p.uid); this.projPool.push(m); continue; }
      if (p.t < 0) continue;
      m.visible = true;
      const f = Math.min(1, p.t / p.dur), kd = p.kind;
      const ty = BOARD_Y + (p.tfly ? 0.8 : 0.3);
      let y = m.userData.y0 + (ty - m.userData.y0) * f;
      if (kd === 'obus') y += Math.sin(f * Math.PI) * 2.2; else if (kd === 'huile' || kd === 'rouille') y += Math.sin(f * Math.PI) * 0.7;
      V.set(p.x, y, p.z);
      m.lookAt(V.x + (p.tx - p.sx), y + (kd === 'obus' ? Math.cos(f * Math.PI) * 2 : 0), V.z + (p.tz - p.sz));
      m.position.copy(V);
      if (kd === 'obus') { if (Math.random() < 0.7) P.emit(V.x, V.y, V.z, 0, 0, 0, 0.3, 0.09, 0xff8a2a, 0); }
      else if (kd === 'huile') P.emit(V.x, V.y, V.z, 0, 0, 0, 0.22, 0.09, 0x6a48c8, 0);
      else if (kd === 'rouille') P.emit(V.x, V.y, V.z, 0, 0, 0, 0.22, 0.09, 0xc8622a, 0);
      else if (kd !== 'abeille') P.emit(V.x, V.y, V.z, 0, 0, 0, 0.13, 0.075, kd === 'balle' ? 0xfff1b0 : 0xd8c8a0, 0);
    }
    // disparitions par dissolution (les machines s'effacent dans un éclat, puis leur modèle retourne à la réserve)
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i]; d.t += dt;
      const f = Math.min(1, d.t / d.dur);
      for (const m of d.mats) { m.uniforms.uDissolve.value = f; if (d.e) m.uniforms.uFlash.value = 0.6 * (1 - f); }
      if (f >= 1) { this.dying.splice(i, 1); if (d.keep) { d.g.visible = false; for (const m of d.mats) m.uniforms.uDissolve.value = 0; } else if (d.e) this._recycle(d.g, d.e); else { if (d.g.parent) d.g.parent.remove(d.g); this._free(d.g); } }
    }
    // anneaux
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt; const f = Math.min(1, r.t / r.dur);
      if (r.r0 > r.r) { r.m.scale.setScalar(r.r0 + (r.r - r.r0) * f * f); r.m.material.opacity = Math.min(1, f * 3) * (f > 0.9 ? (1 - f) * 10 : 1); } // cible qui se resserre
      else { const e = 1 - (1 - f) * (1 - f); r.m.scale.setScalar(Math.max(0.01, r.r0 + (r.r - r.r0) * e)); r.m.material.opacity = 1 - f; }
      if (f >= 1) { this.group.remove(r.m); this.rings.splice(i, 1); this.ringPool.push(r); }
    }
    // éclairs
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i]; l.t += dt;
      if (l.t >= l.dur) { this.group.remove(l.l); this.lines.splice(i, 1); this.linePool.push(l); continue; }
      this._jag(l); l.l.material.opacity = 1 - l.t / l.dur;
    }
    // capsules : elles arrivent en biais en traînant le feu, puis percutent la maquette
    for (const sk of this.streaks) if (sk.visible && sk.userData.fade) { // la traînée s'attarde après l'impact
      sk.userData.fade -= dt * 2.2; const o = Math.max(0, sk.userData.fade);
      sk.material.opacity = o * o; sk.scale.set(0.3 + 0.7 * o, 1, 0.3 + 0.7 * o); if (o <= 0) { sk.visible = false; sk.userData.fade = 0; }
    }
    for (let i = this.pods.length - 1; i >= 0; i--) {
      const p = this.pods[i], pod = p.pod, ud = pod.userData; p.t += dt;
      const f = Math.min(1, p.t / POD_FALL), k = 1 - f;
      pod.position.set(ud.restX + k * ud.dx, ud.restY + k * ud.dy, ud.restZ + k * ud.dz);
      ud.streak.position.set(pod.position.x, pod.position.y + 0.35, pod.position.z);
      if (f < 1) {
        const px = pod.position.x, py = pod.position.y + 0.4, pz = pod.position.z;
        ud.streak.material.opacity = 0.75 + 0.25 * Math.sin(t * 60);
        p.acc += dt * 150;
        while (p.acc >= 1) { // braises et flammèches semées le long de la trajectoire
          p.acc -= 1; const r = Math.random(), b = Math.random() * 0.12;
          P.emit(px + b * ud.dx + (r - 0.5) * 0.4, py + b * ud.dy + (Math.random() - 0.5) * 0.3, pz + b * ud.dz + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2, 0.35 + r * 0.45, 0.14 + r * 0.2, r < 0.25 ? 0xfff1b0 : r < 0.65 ? 0xffa030 : 0xff5a1a, 1.5);
        }
        this._flash(px, Math.min(py, 3.5), pz, 0xff8a30, 0.6 + f * 1.4); // la lueur grandit à l'approche
      } else {
        this.pods.splice(i, 1); ud.streak.userData.fade = 1;
        const x = p.x, z = p.z, y = BOARD_Y + 0.1;
        for (let j = 0; j < 9; j++) { const a = j * 2.4, d = j ? 0.18 + j * 0.035 : 0; P.emit(x + Math.cos(a) * d, y + 0.25 + (j % 3) * 0.16, z + Math.sin(a) * d, 0, 1.2, 0, 0.16 + j * 0.02, 0.48 - j * 0.03, j % 3 === 0 ? 0xfff6d8 : j % 3 === 1 ? 0xffc060 : 0xff8a2a, 0); } // boule de feu
        P.burst(x, y, z, 54, 4.6, 0.9, 0.13, 0xff8a2a, 6);  // gerbe de feu
        P.burst(x, y, z, 30, 3.2, 1.4, 0.13, 0xc8d4e6, 8);  // débris d'acier qui rebondissent
        for (let j = 0; j < 14; j++) P.emit(x + (Math.random() - 0.5) * 0.3, y, z + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.8, 3 + Math.random() * 4, (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.3, 0.17, 0xffd23a, 3); // colonne de feu
        for (let j = 0; j < 34; j++) { const a = j / 34 * 6.283, sp = 1.8 + Math.random() * 2; P.emit(x, y + 0.05, z, Math.cos(a) * sp, 0.15 + Math.random() * 0.5, Math.sin(a) * sp, 1 + Math.random() * 0.7, 0.24, 0x7a6248, 0.4); } // poussière au ras du sol
        this._ring(x, z, 3.6, 0xffe2b0, 0.75); this._ring(x, z, 2.3, 0xff8a3a, 0.5); this._ring(x, z, 1.2, 0xff5a1a, 0.35);
        this._flash(x, 1.6, z, 0xffb060, 3.6); this.h.shake(0.75); this.h.audio.sfx('pod_impact');
        if (this.h.onFlash) this.h.onFlash(0.55, 0xffb060); // flash d'écran facultatif (voir psx.postUniforms.uFlashAmt)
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
    for (const pool of this.modelPool.values()) for (const g of pool) this._free(g);
    for (const r of this.ringPool) r.m.material.dispose();
    for (const l of this.linePool) { l.l.geometry.dispose(); l.l.material.dispose(); }
    this.marks.mesh.material.dispose(); this.parts.points.material.dispose(); this.shadows.material.dispose(); this.shadows.dispose();
    for (const sk of this.streaks) sk.material.dispose();
    this.scene.remove(this.group);
    setLight(3, 0, 0, 0, 0x000000, 0, 1);
  }
}
