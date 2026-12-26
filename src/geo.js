// Constructeur de modèles low-poly : fusionne des primitives colorées par sommet
// en une seule BufferGeometry (facettes plates, 1 draw call).
import * as THREE from '../vendor/three.module.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c1 = new THREE.Color();
const _c2 = new THREE.Color();
const _v = new THREE.Vector3();

// petit générateur déterministe pour la variation de teinte par facette
let _seed = 1337;
function rnd() { _seed = (_seed * 1664525 + 1013904223) >>> 0; return _seed / 4294967296; }

export class Geo {
  constructor() { this.pos = []; this.col = []; this.uv = []; this.glow = []; }

  /**
   * Ajoute une géométrie three.js transformée.
   * o : { x,y,z | by (y du bas), rx,ry,rz, sx,sy,sz, color, color2 (teinte du bas → dégradé vertical),
   *       glow (0..1 : ignore l'éclairage), jitter (variation de teinte par facette, défaut 0.06), h (hauteur pour by) }
   */
  add(g, o = {}) {
    const src = g.index ? g.toNonIndexed() : g;
    const P = src.attributes.position, U = src.attributes.uv;
    src.computeBoundingBox();
    const bb = src.boundingBox;
    const h = bb.max.y - bb.min.y || 1;
    const sy = o.sy ?? o.s ?? 1;
    let y = o.y ?? 0;
    if (o.by !== undefined) y = o.by - bb.min.y * sy;
    _e.set(o.rx || 0, o.ry || 0, o.rz || 0);
    _q.setFromEuler(_e);
    _s.set(o.sx ?? o.s ?? 1, sy, o.sz ?? o.s ?? 1);
    _p.set(o.x || 0, y, o.z || 0);
    _m.compose(_p, _q, _s);
    _c1.set(o.color ?? 0xffffff);
    _c2.set(o.color2 ?? o.color ?? 0xffffff);
    const jit = o.jitter ?? 0.06;
    const glow = o.glow || 0;
    for (let i = 0; i < P.count; i += 3) {
      const f = 1 + (rnd() - 0.5) * 2 * jit;
      for (let k = 0; k < 3; k++) {
        const j = i + k;
        _v.fromBufferAttribute(P, j);
        const t = (_v.y - bb.min.y) / h;
        _v.applyMatrix4(_m);
        this.pos.push(_v.x, _v.y, _v.z);
        this.col.push(
          (_c2.r + (_c1.r - _c2.r) * t) * f,
          (_c2.g + (_c1.g - _c2.g) * t) * f,
          (_c2.b + (_c1.b - _c2.b) * t) * f,
        );
        if (U) this.uv.push(U.getX(j), U.getY(j)); else this.uv.push(0, 0);
        this.glow.push(glow);
      }
    }
    if (src !== g) src.dispose();
    g.dispose();
    return this;
  }
  box(w, h, d, o) { return this.add(new THREE.BoxGeometry(w, h, d), o); }
  /** cylindre / prisme / cône tronqué : rayon haut, rayon bas, hauteur, segments */
  cyl(rt, rb, h, seg = 6, o) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg, 1), o); }
  cone(r, h, seg = 5, o) { return this.add(new THREE.ConeGeometry(r, h, seg, 1), o); }
  sphere(r, ws = 6, hs = 4, o) { return this.add(new THREE.SphereGeometry(r, ws, hs), o); }
  /** plan horizontal (face vers +Y), subdivisé pour l'éclairage par sommet */
  plane(w, d, sw = 1, sd = 1, o = {}) {
    const g = new THREE.PlaneGeometry(w, d, sw, sd);
    g.rotateX(-Math.PI / 2);
    if (o.uvScale) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * o.uvScale[0], u.getY(i) * o.uvScale[1]); }
    return this.add(g, o);
  }
  /** plan vertical (face vers +Z) */
  wall(w, h, sw = 1, sh = 1, o = {}) {
    const g = new THREE.PlaneGeometry(w, h, sw, sh);
    if (o.uvScale) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * o.uvScale[0], u.getY(i) * o.uvScale[1]); }
    return this.add(g, o);
  }
  torus(r, tube, rs = 4, ts = 8, o) { return this.add(new THREE.TorusGeometry(r, tube, rs, ts), o); }
  /** fusionne un autre Geo (avec décalage optionnel) */
  merge(other, o = {}) {
    const dx = o.x || 0, dy = o.y || 0, dz = o.z || 0, s = o.s ?? 1;
    for (let i = 0; i < other.pos.length; i += 3) this.pos.push(other.pos[i] * s + dx, other.pos[i + 1] * s + dy, other.pos[i + 2] * s + dz);
    this.col.push(...other.col); this.uv.push(...other.uv); this.glow.push(...other.glow);
    return this;
  }
  get triCount() { return this.pos.length / 9; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.computeVertexNormals(); // non indexé → normales de facette
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export function geo() { return new Geo(); }
