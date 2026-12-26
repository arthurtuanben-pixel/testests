// Modèles 3D low-poly PSX des CARTES du joueur : tourelles, pièges, créatures, objets de rituel.
// Tout est chaud et artisanal (bois, laiton, cuivre, cire, os, corde, cuir, braise).
// buildCardModel(id) → Group avec userData { mats, height, anim(t, s, dt), muzzle? }.
import { THREE, psxMaterial } from './psx.js';
import { geo } from './geo.js';
import { PAL as P } from './palette.js';
import { TEX } from './textures.js';

const TAU = Math.PI * 2, H = Math.PI / 2;
const S0 = { aim: 0, fire: 0, moving: false, stun: 0, hp: 1, active: true };
const _c = new THREE.Color(), _c2 = new THREE.Color();
const mul = (c, f) => _c.set(c).multiplyScalar(f).getHex();
const mix = (a, b, t) => _c.set(a).lerp(_c2.set(b), t).getHex();

// teintes dérivées de la palette
const FERC = 0xb6b2a8;                    // fer poli (clous, lames)
const VDG = 0x5f9a86;                     // vert-de-gris
const PAILLE = 0xc9a651;
const NUIT = 0x3d394c, NUIT2 = 0x15131b;  // « noir » qui reste lisible
const ROUGE = 0xa8281e;                   // rouge d'aimant (mat, pas lumineux)
const BRONZE = 0x8f6f38;
const ENCRE = 0x1c1410;
const POIL = 0x6b4a2f;
const VIOLET = 0x5a4a8a;                  // reflet d'huile

// ───────────── outils de construction ─────────────
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const M = (b, mat) => new THREE.Mesh(b.build(), mat);

/** tige / cône tronqué entre deux points (r0 en p0, r1 en p1) */
function rod(b, p0, p1, r0, r1 = r0, seg = 4, o = {}, open = false) {
  _a.set(p0[0], p0[1], p0[2]); _b.set(p1[0], p1[1], p1[2]); _d.subVectors(_b, _a);
  const len = _d.length() || 0.001; _d.divideScalar(len);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, open);
  g.applyQuaternion(_q.setFromUnitVectors(UP, _d));
  g.translate((_a.x + _b.x) / 2, (_a.y + _b.y) / 2, (_a.z + _b.z) / 2);
  return b.add(g, o);
}
/** disque plat (une face) centré en p, tourné vers la direction n */
function disc(b, p, n, r, seg = 6, o = {}) {
  const g = new THREE.CircleGeometry(r, seg);
  g.applyQuaternion(_q.setFromUnitVectors(_a.set(0, 0, 1), _d.set(n[0], n[1], n[2]).normalize()));
  g.translate(p[0], p[1], p[2]);
  return b.add(g, o);
}
/** polygone plat double face (éventail depuis le 1er point) */
function poly(b, pts, o = {}) {
  const pos = [];
  for (let i = 1; i < pts.length - 1; i++) pos.push(...pts[0], ...pts[i], ...pts[i + 1], ...pts[0], ...pts[i + 1], ...pts[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return b.add(g, o);
}
/** prisme : contour [x,z] extrudé de y0 à y1 */
function prism(b, pts, y0, y1, o = {}) {
  let A = 0, cx = 0, cz = 0; const n = pts.length;
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; A += p[0] * q[1] - q[0] * p[1]; cx += p[0] / n; cz += p[1] / n; }
  if (A > 0) pts = pts.slice().reverse();
  const pos = [];
  for (let i = 0; i < n; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % n];
    pos.push(x0, y0, z0, x1, y0, z1, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y1, z0);
    pos.push(cx, y1, cz, x0, y1, z0, x1, y1, z1);
    if (!o.noBottom) pos.push(cx, y0, cz, x1, y0, z1, x0, y0, z0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return b.add(g, o);
}
/** contour irrégulier (flaques) */
function blob(n, r, seed, wob = 0.25, ox = 0, oz = 0, sx = 1, sz = 1) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, k = r * (1 + Math.sin(i * 2.4 + seed) * wob + Math.sin(i * 5.1 + seed * 2) * wob * 0.5);
    pts.push([ox + Math.sin(a) * k * sx, oz + Math.cos(a) * k * sz]);
  }
  return pts;
}
/** socle de bois commun aux tourelles */
function socle(b, r = 0.33) { b.cyl(r - 0.03, r, 0.07, 6, { by: 0, color: P.bois, color2: P.boisSombre }); return b; }
/** flamme (origine à la base) */
function flame(mat, r = 0.05, h = 0.16) {
  const f = geo();
  f.cone(r, h, 5, { by: 0, color: P.flamme, color2: P.braise, glow: 1, jitter: 0.03 });
  f.cone(r * 0.5, h * 0.5, 4, { by: -h * 0.04, color: P.blanc, color2: P.flamme, glow: 1, jitter: 0 , z: r * 0.62 });
  return M(f, mat);
}
function flick(m, t, k = 1) {
  m.scale.y = k * (1 + Math.sin(t * 19) * 0.16 + Math.sin(t * 31 + 2) * 0.1);
  m.scale.x = m.scale.z = k * (1 + Math.sin(t * 23 + 1) * 0.1);
  m.rotation.y = t * 2.3;
}
/** tourelle : socle fixe + tête qui pivote (visée lissée) et recule au tir */
function turret(g, mat, base, head, o = {}) {
  const mb = M(base, mat), mh = M(head, mat);
  mh.rotation.order = 'YXZ';
  g.add(mb, mh);
  const U = g.userData; U.head = mh;
  if (o.muzzle) U.muzzle = new THREE.Vector3(...o.muzzle);
  const rec = o.recoil ?? 0.07, dip = o.dip || 0; let a = 0;
  U.anim = (t, s, dt) => {
    const d = (s.aim || 0) - a;
    a += Math.atan2(Math.sin(d), Math.cos(d)) * (dt > 0 ? Math.min(1, dt * 14) : 1);
    const f = s.fire || 0;
    mh.rotation.y = a;
    mh.rotation.z = (s.stun || 0) * Math.sin(t * 31) * 0.07;
    mh.position.set(-Math.sin(a) * f * rec, -f * dip, -Math.cos(a) * f * rec);
    if (o.extra) o.extra(t, s, f, mh);
  };
  return mh;
}
/** marche à deux groupes de pattes alternés */
function walk(t, s, A, B, sp = 10, amp = 0.05) {
  const m = s.moving ? 1 : 0, w = t * sp;
  A.position.z = Math.sin(w) * amp * m; A.position.y = Math.max(0, Math.cos(w)) * amp * 0.7 * m;
  B.position.z = -Math.sin(w) * amp * m; B.position.y = Math.max(0, -Math.cos(w)) * amp * 0.7 * m;
}

const BUILD = {
  // ═════════════ TOURELLES ═════════════
  cloueuse(g, mat) { // arbalète à clous sur trépied
    const b = socle(geo());
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5; rod(b, [Math.sin(a) * 0.26, 0.06, Math.cos(a) * 0.26], [0, 0.47, 0], 0.032, 0.026, 4, { color: P.boisClair, color2: P.bois }); }
    b.cyl(0.07, 0.08, 0.06, 6, { y: 0.48, color: P.laiton });
    const h = geo();
    h.box(0.1, 0.08, 0.6, { y: 0.55, z: 0.02, color: P.boisClair, color2: P.bois });                 // fût
    h.box(0.08, 0.15, 0.14, { y: 0.51, z: -0.32, rx: 0.3, color: P.bois });                          // crosse
    for (const s of [-1, 1]) {
      rod(h, [0, 0.57, 0.3], [s * 0.33, 0.57, 0.14], 0.036, 0.02, 4, { color: P.fer, color2: P.ferSombre }); // bras d'arc
      rod(h, [s * 0.33, 0.57, 0.14], [0, 0.6, -0.14], 0.012, 0.012, 3, { color: P.corde }, true);            // corde
    }
    h.box(0.15, 0.3, 0.16, { y: 0.75, z: 0.04, color: 0xd0a444, color2: mul(P.laiton, 0.55) });      // chargeur
    h.box(0.17, 0.03, 0.18, { y: 0.91, z: 0.04, color: P.boisSombre });
    rod(h, [0, 0.6, 0.18], [0, 0.6, 0.52], 0.024, 0, 4, { color: FERC });                            // clou
    turret(g, mat, b, h, { muzzle: [0, 0.6, 0.5], recoil: 0.06 });
    g.userData.height = 0.95;
  },

  mortier(g, mat) { // gros tube de fonte incliné
    const b = socle(geo());
    b.cyl(0.2, 0.22, 0.05, 6, { by: 0.07, color: P.ferSombre });
    const h = geo(), a = 0.5, at = (d) => [0, 0.3 + Math.cos(a) * d, Math.sin(a) * d - 0.1];
    for (const s of [-1, 1]) h.box(0.06, 0.3, 0.3, { x: s * 0.23, by: 0.1, z: -0.02, color: P.bois, color2: P.boisSombre });
    rod(h, at(-0.04), at(0.5), 0.21, 0.17, 7, { color: P.ferSombre, color2: mul(P.ferSombre, 0.55) });
    rod(h, at(0.08), at(0.14), 0.22, 0.215, 7, { color: P.laiton });
    rod(h, at(0.44), at(0.52), 0.195, 0.195, 7, { color: P.laiton, color2: mul(P.laiton, 0.7) });
    rod(h, at(0.5), at(0.525), 0.14, 0.14, 7, { color: P.noir });
    rod(h, [-0.27, 0.36, -0.06], [0.27, 0.36, -0.06], 0.04, 0.04, 5, { color: P.fer });              // tourillons
    turret(g, mat, b, h, { muzzle: at(0.55), recoil: 0.05, dip: 0.07 });
    g.userData.height = 0.85;
  },

  lancebraise(g, mat) { // réservoir de cuivre + soufflet + buse, flamme pilote
    const b = socle(geo());
    b.cyl(0.16, 0.18, 0.3, 7, { by: 0.07, color: P.cuivre, color2: mul(P.cuivre, 0.45) });
    b.cyl(0.175, 0.175, 0.04, 7, { y: 0.3, color: P.laiton });
    b.cyl(0.07, 0.12, 0.06, 6, { by: 0.37, color: P.ferSombre });
    const h = geo();
    h.box(0.24, 0.14, 0.3, { y: 0.54, z: -0.12, color: P.cuir, color2: mul(P.cuir, 0.55) });         // soufflet
    h.box(0.28, 0.03, 0.34, { y: 0.62, z: -0.12, rx: -0.12, color: P.boisClair });
    h.box(0.28, 0.03, 0.34, { y: 0.46, z: -0.12, color: P.bois });
    rod(h, [0, 0.64, -0.26], [0, 0.76, -0.46], 0.022, 0.022, 4, { color: P.boisSombre });            // poignée
    rod(h, [0, 0.53, 0.02], [0, 0.53, 0.5], 0.085, 0.03, 6, { color: P.cuivre, color2: mul(P.cuivre, 0.6) }); // buse
    rod(h, [0, 0.53, 0.26], [0, 0.53, 0.31], 0.07, 0.065, 6, { color: P.laiton });
    const mh = turret(g, mat, b, h, { muzzle: [0, 0.53, 0.52], recoil: 0.03, extra: (t, s, f) => { flick(fl, t, 0.8 + f * 1.8); } });
    const fl = flame(mat, 0.05, 0.14); fl.position.set(0, 0.53, 0.5); fl.rotation.x = 1.2; fl.rotation.order = 'XYZ'; mh.add(fl);
    g.userData.height = 0.8;
  },

  bobine(g, mat) { // bobine de cuivre + sphère de laiton, arcs bleu pâle
    const b = socle(geo());
    b.box(0.36, 0.1, 0.36, { by: 0.07, color: P.bois, color2: P.boisSombre });
    for (let i = 0; i < 6; i++) { const r = i % 2 ? 0.125 : 0.165; b.cyl(r, r, 0.075, 6, { by: 0.17 + i * 0.075, color: i % 2 ? mul(P.cuivre, 0.55) : P.cuivre }); }
    b.cyl(0.04, 0.07, 0.14, 5, { by: 0.62, color: P.ferSombre });
    b.sphere(0.14, 6, 4, { y: 0.87, color: P.laiton, color2: mul(P.laiton, 0.55) });
    const a = geo();
    for (let i = 0; i < 4; i++) {
      const an = i * TAU / 4 + 0.4, c = Math.cos(an), s = Math.sin(an), y1 = (i % 2 ? 0.1 : -0.06);
      rod(a, [c * 0.13, 0.02, s * 0.13], [c * 0.24, y1, s * 0.2], 0.016, 0.014, 3, { color: P.foudre, glow: 1 }, true);
      rod(a, [c * 0.24, y1, s * 0.2], [c * 0.3 - s * 0.06, y1 + 0.1, s * 0.3 + c * 0.06], 0.014, 0, 3, { color: P.givre, glow: 1 }, true);
    }
    a.sphere(0.05, 4, 2, { y: 0.17, color: P.foudre, glow: 1 });
    const ma = M(a, mat); ma.position.y = 0.87;
    g.add(M(b, mat), ma);
    g.userData.muzzle = new THREE.Vector3(0, 1.0, 0);
    g.userData.height = 1.05;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0, k = Math.sin(t * 13) > 0.2 || f > 0.05 ? 1 : 0.55;
      ma.rotation.y = Math.floor(t * 7) * 1.7; ma.scale.setScalar(k * (0.8 + f * 0.9));
    };
  },

  alambic(g, mat) { // ballon de verre givré sur trépied, col de cygne
    const b = socle(geo());
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 1.05; rod(b, [Math.sin(a) * 0.27, 0.06, Math.cos(a) * 0.27], [Math.sin(a) * 0.15, 0.42, Math.cos(a) * 0.15], 0.022, 0.022, 4, { color: P.ferSombre }); }
    b.cyl(0.17, 0.17, 0.03, 6, { y: 0.42, color: P.fer });
    b.cyl(0.05, 0.06, 0.1, 5, { by: 0.07, color: P.cire });
    b.cone(0.035, 0.1, 4, { by: 0.17, color: P.flamme, color2: P.braise, glow: 1 });
    const h = geo();
    h.sphere(0.21, 6, 4, { y: 0.58, color: P.givre, color2: mul(P.givre, 0.5), glow: 0.4 });
    h.sphere(0.12, 5, 3, { y: 0.56, color: P.foudre, glow: 0.9, sy: 0.5 });
    h.cyl(0.05, 0.09, 0.2, 5, { by: 0.74, color: P.givre, color2: mul(P.givre, 0.7), glow: 0.3 });
    h.cyl(0.065, 0.065, 0.04, 5, { y: 0.95, color: P.laiton });
    rod(h, [0, 0.95, 0], [0, 1.04, 0.2], 0.03, 0.03, 4, { color: P.cuivre });
    const z = [[0, 1.04, 0.2], [0.09, 0.93, 0.27], [-0.09, 0.82, 0.31], [0.09, 0.71, 0.35], [0, 0.6, 0.4]]; // serpentin
    for (let i = 0; i < 4; i++) rod(h, z[i], z[i + 1], 0.028, 0.026, 4, { color: i % 2 ? mul(P.cuivre, 0.7) : P.cuivre });
    rod(h, [0, 0.6, 0.4], [0, 0.56, 0.52], 0.035, 0, 4, { color: P.blanc, glow: 0.8 });              // goutte de givre
    turret(g, mat, b, h, { muzzle: [0, 0.57, 0.5], recoil: 0.02 });
    g.userData.height = 1.1;
  },

  cracheur(g, mat) { // bidon ventru noir à bec de cruche
    const b = socle(geo());
    b.cyl(0.2, 0.25, 0.14, 6, { by: 0.07, color: P.bois, color2: P.boisSombre });
    const h = geo(), N = 0x4d4560;
    h.sphere(0.27, 7, 4, { y: 0.48, color: N, color2: NUIT2 });
    h.cyl(0.275, 0.275, 0.035, 7, { y: 0.48, color: P.laiton, color2: mul(P.laiton, 0.6) });
    h.cyl(0.1, 0.14, 0.1, 6, { by: 0.7, color: N });
    h.cyl(0.12, 0.12, 0.03, 6, { y: 0.81, color: P.laiton });
    rod(h, [0, 0.52, 0.18], [0, 0.84, 0.46], 0.085, 0.04, 5, { color: N, color2: NUIT });             // bec
    rod(h, [0, 0.82, 0.44], [0, 0.86, 0.48], 0.05, 0.05, 5, { color: P.laiton });
    rod(h, [0, 0.76, -0.1], [0, 0.7, -0.36], 0.025, 0.025, 4, { color: P.ferSombre });               // anse
    rod(h, [0, 0.7, -0.36], [0, 0.44, -0.27], 0.025, 0.025, 4, { color: P.ferSombre });
    h.sphere(0.04, 4, 2, { y: 0.72, z: 0.52, sy: 1.5, color: VIOLET, glow: 0.25 });                  // gouttes
    h.sphere(0.03, 4, 2, { y: 0.58, z: 0.53, sy: 1.5, color: VIOLET, glow: 0.25 });
    turret(g, mat, b, h, { muzzle: [0, 0.86, 0.5], recoil: 0.04 });
    g.userData.height = 0.9;
  },

  guetteur(g, mat) { // très long fusil sur monopode
    const b = socle(geo());
    rod(b, [0, 0.07, 0], [0, 1.0, 0], 0.04, 0.03, 5, { color: P.bois, color2: P.boisSombre });
    b.cyl(0.07, 0.09, 0.08, 6, { by: 0.07, color: P.laiton });
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3; rod(b, [Math.sin(a) * 0.24, 0.07, Math.cos(a) * 0.24], [0, 0.34, 0], 0.018, 0.018, 3, { color: P.ferSombre }, true); }
    const h = geo(), y = 1.06;
    h.cyl(0.05, 0.05, 0.08, 6, { y: y - 0.06, color: P.laiton });
    rod(h, [0, y, 0.05], [0, y, 0.74], 0.024, 0.018, 4, { color: P.ferSombre, color2: P.ferSombre });  // canon
    rod(h, [0, y, 0.7], [0, y, 0.76], 0.03, 0.03, 4, { color: P.laiton });
    h.box(0.07, 0.1, 0.24, { y, z: -0.02, color: P.fer, color2: P.ferSombre });                      // culasse
    h.box(0.06, 0.1, 0.22, { y: y - 0.03, z: -0.24, rx: 0.2, color: P.boisClair, color2: P.bois });   // crosse
    h.box(0.06, 0.17, 0.09, { y: y - 0.07, z: -0.38, color: P.bois });
    rod(h, [0, y + 0.1, -0.2], [0, y + 0.1, 0.18], 0.038, 0.038, 6, { color: P.laiton, color2: mul(P.laiton, 0.6) }); // lunette
    rod(h, [0, y + 0.1, 0.18], [0, y + 0.1, 0.185], 0.028, 0.028, 6, { color: P.flamme, glow: 0.9 });
    h.box(0.03, 0.06, 0.03, { y: y + 0.05, z: -0.1, color: P.ferSombre });
    h.box(0.03, 0.06, 0.03, { y: y + 0.05, z: 0.1, color: P.ferSombre });
    turret(g, mat, b, h, { muzzle: [0, y, 0.76], recoil: 0.1 });
    g.userData.height = 1.25;
  },

  harpon(g, mat) { // baliste basse, treuil et harpon barbelé
    const b = socle(geo());
    b.cyl(0.1, 0.13, 0.2, 5, { by: 0.07, color: P.bois, color2: P.boisSombre });
    const h = geo(), y = 0.34;
    h.box(0.14, 0.09, 0.66, { y, z: 0, color: P.bois, color2: P.boisSombre });
    for (const s of [-1, 1]) {
      rod(h, [0, y + 0.03, 0.28], [s * 0.42, y + 0.03, 0.02], 0.06, 0.03, 4, { color: P.bois, color2: P.boisSombre });
      rod(h, [s * 0.42, y + 0.03, 0.02], [0, y + 0.08, -0.12], 0.012, 0.012, 3, { color: P.corde }, true);
      rod(h, [s * 0.15, y + 0.12, -0.26], [s * 0.19, y + 0.12, -0.26], 0.16, 0.16, 7, { color: P.ferSombre }); // flasques du treuil
    }
    rod(h, [-0.15, y + 0.12, -0.26], [0.15, y + 0.12, -0.26], 0.13, 0.13, 6, { color: 0xc8b078, color2: mul(P.corde, 0.7) }); // corde enroulée
    rod(h, [0.19, y + 0.12, -0.26], [0.27, y + 0.24, -0.26], 0.02, 0.02, 3, { color: P.fer });        // manivelle
    rod(h, [0.24, y + 0.24, -0.26], [0.34, y + 0.24, -0.26], 0.025, 0.025, 4, { color: P.boisClair });
    const p = geo(), py = y + 0.09;
    rod(p, [0, py, -0.1], [0, py, 0.5], 0.03, 0.03, 4, { color: P.fer });
    rod(p, [0, py, 0.48], [0, py, 0.8], 0.08, 0, 4, { color: FERC });
    for (const s of [-1, 1]) rod(p, [0, py, 0.62], [s * 0.15, py, 0.42], 0.035, 0, 3, { color: FERC });
    const mp = M(p, mat);
    const mh = turret(g, mat, b, h, { muzzle: [0, py, 0.78], recoil: 0.05, extra: (t, s, f) => { mp.visible = f < 0.55; mp.position.z = -f * 0.4; } });
    mh.add(mp);
    g.userData.height = 0.6;
  },

  rouilleur(g, mat) { // canon évasé corrodé sur affût à roues
    const b = socle(geo());
    const h = geo(), R = P.rouille, R2 = mul(P.rouille, 0.55);
    for (const s of [-1, 1]) {
      rod(h, [s * 0.24, 0.27, -0.06], [s * 0.3, 0.27, -0.06], 0.2, 0.2, 8, { color: P.bois, color2: P.boisSombre });
      rod(h, [s * 0.3, 0.27, -0.06], [s * 0.33, 0.27, -0.06], 0.06, 0.05, 5, { color: P.laiton });
    }
    h.box(0.42, 0.08, 0.36, { y: 0.27, z: -0.1, color: P.bois, color2: P.boisSombre });
    rod(h, [0, 0.27, -0.2], [0, 0.09, -0.4], 0.045, 0.04, 4, { color: P.boisSombre });
    rod(h, [0, 0.44, -0.3], [0, 0.52, 0.18], 0.11, 0.12, 7, { color: R, color2: R2 });               // fût
    rod(h, [0, 0.52, 0.18], [0, 0.56, 0.42], 0.12, 0.26, 7, { color: mix(P.rouille, P.braise, 0.35), color2: R }); // tromblon
    rod(h, [0, 0.558, 0.41], [0, 0.561, 0.43], 0.2, 0.2, 7, { color: P.noir });
    h.sphere(0.09, 5, 3, { y: 0.43, z: -0.34, color: VDG });
    rod(h, [0, 0.465, -0.17], [0, 0.48, -0.08], 0.125, 0.127, 7, { color: VDG });                    // bagues vert-de-gris
    rod(h, [0, 0.513, 0.12], [0, 0.523, 0.19], 0.135, 0.135, 7, { color: VDG, color2: mul(VDG, 0.7) });
    h.box(0.08, 0.03, 0.1, { x: 0.05, y: 0.6, z: 0.02, rx: -0.16, color: P.braise, jitter: 0.2 });    // taches de rouille
    h.box(0.07, 0.03, 0.07, { x: -0.07, y: 0.565, z: -0.22, rx: -0.16, color: mix(P.rouille, P.braise, 0.6) });
    h.box(0.1, 0.04, 0.05, { x: -0.12, y: 0.72, z: 0.33, rx: -0.16, rz: 0.7, color: VDG });
    turret(g, mat, b, h, { muzzle: [0, 0.56, 0.46], recoil: 0.1 });
    g.userData.height = 0.85;
  },

  lanterne(g, mat) { // lanterne-tempête pendue à une potence
    const b = socle(geo());
    rod(b, [-0.2, 0.07, 0], [-0.2, 1.05, 0], 0.045, 0.035, 4, { color: P.bois, color2: P.boisSombre });
    rod(b, [-0.24, 1.0, 0], [0.2, 1.0, 0], 0.032, 0.03, 4, { color: P.boisClair });
    rod(b, [-0.2, 0.72, 0], [0.04, 1.0, 0], 0.022, 0.022, 4, { color: P.bois });
    rod(b, [-0.2, 0.3, 0], [-0.02, 0.07, 0.12], 0.022, 0.022, 4, { color: P.boisSombre });
    rod(b, [-0.2, 0.3, 0], [-0.02, 0.07, -0.12], 0.022, 0.022, 4, { color: P.boisSombre });
    const l = geo();
    rod(l, [0, 0, 0], [0, -0.1, 0], 0.012, 0.012, 3, { color: P.ferSombre }, true);
    l.cone(0.12, 0.1, 6, { y: -0.14, color: P.laiton, color2: mul(P.laiton, 0.6) });
    l.cyl(0.03, 0.04, 0.04, 5, { y: -0.08, color: P.ferSombre });
    l.cyl(0.1, 0.085, 0.22, 6, { y: -0.3, color: P.flamme, color2: P.braise, glow: 1, jitter: 0.02 });
    l.cyl(0.045, 0.03, 0.12, 4, { y: -0.31, color: P.blanc, glow: 1, z: 0.07 });
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5; rod(l, [Math.sin(a) * 0.11, -0.19, Math.cos(a) * 0.11], [Math.sin(a) * 0.1, -0.42, Math.cos(a) * 0.1], 0.013, 0.013, 3, { color: P.ferSombre }, true); }
    l.cyl(0.11, 0.12, 0.06, 6, { y: -0.44, color: P.laiton, color2: mul(P.laiton, 0.5) });
    const ml = M(l, mat); ml.position.set(0.12, 0.98, 0);
    g.add(M(b, mat), ml);
    g.userData.height = 1.1;
    g.userData.anim = (t, s) => { ml.rotation.z = Math.sin(t * 1.4) * 0.12 + (s.fire || 0) * 0.2; ml.rotation.x = Math.sin(t * 1.1 + 1) * 0.06; };
  },

  soufflet(g, mat) { // grand soufflet de forge qui pompe
    const b = socle(geo());
    const plate = [[-0.07, 0], [0.07, 0], [0.22, -0.2], [0.26, -0.44], [0.14, -0.58], [-0.14, -0.58], [-0.26, -0.44], [-0.22, -0.2]];
    b.box(0.08, 0.2, 0.3, { x: 0.14, by: 0.07, z: 0, color: P.bois, color2: P.boisSombre });
    b.box(0.08, 0.2, 0.3, { x: -0.14, by: 0.07, z: 0, color: P.bois, color2: P.boisSombre });
    prism(b, plate, 0.27, 0.31, { z: 0.26, color: P.bois, color2: P.boisSombre });
    rod(b, [0, 0.31, 0.22], [0, 0.3, 0.58], 0.075, 0.03, 5, { color: P.ferSombre, color2: mul(P.ferSombre, 0.6) }); // tuyère
    rod(b, [0, 0.31, 0.27], [0, 0.31, 0.33], 0.085, 0.08, 5, { color: P.laiton });
    const l = geo(), C1 = mix(P.cuir, P.braise, 0.3), C2 = mul(P.cuir, 0.6);                                              // cuir (coin de hauteur 1)
    poly(l, [[-0.06, 0, 0], [-0.25, 0, -0.5], [-0.25, 1, -0.5]], { color: C1, color2: C2 });
    poly(l, [[0.06, 0, 0], [0.25, 0, -0.5], [0.25, 1, -0.5]], { color: C1, color2: C2 });
    poly(l, [[-0.25, 0, -0.5], [-0.13, 0, -0.57], [0.13, 0, -0.57], [0.25, 0, -0.5], [0.25, 1, -0.5], [0.13, 1, -0.57], [-0.13, 1, -0.57], [-0.25, 1, -0.5]], { color: C1, color2: C2 });
    for (const yy of [0.33, 0.66]) poly(l, [[-0.27, yy, -0.5], [-0.14, yy, -0.6], [0.14, yy, -0.6], [0.27, yy, -0.5], [0.2, yy, -0.36], [-0.2, yy, -0.36]], { color: P.corde }); // plis
    const ml = M(l, mat); ml.position.set(0, 0.31, 0.26);
    const tp = geo();
    prism(tp, plate, 0, 0.04, { color: P.boisClair, color2: P.bois });
    rod(tp, [0, 0.03, -0.5], [0, 0.07, -0.78], 0.03, 0.025, 4, { color: P.bois });
    for (const s of [-1, 1]) tp.box(0.04, 0.02, 0.04, { x: s * 0.16, y: 0.05, z: -0.4, color: P.laiton });
    tp.box(0.04, 0.02, 0.04, { y: 0.05, z: -0.12, color: P.laiton });
    const mt = M(tp, mat); mt.position.set(0, 0.31, 0.26);
    const root = new THREE.Group(); root.rotation.y = 1.05; root.add(M(b, mat), ml, mt); g.add(root);
    g.userData.height = 0.75;
    g.userData.anim = (t, s) => {
      const k = s.active === false ? 0.3 : 0.5 + 0.5 * Math.sin(t * 2.6), th = 0.14 + 0.42 * k;
      mt.rotation.x = th; ml.scale.y = Math.sin(th) * 0.55 + 0.02; ml.scale.z = Math.cos(th) * 0.55 / 0.5 * 0.92;
    };
  },

  paratonnerre(g, mat) { // haute tige à pointes, boule, câble
    const b = socle(geo());
    b.cyl(0.11, 0.15, 0.14, 5, { by: 0.07, color: P.roche, color2: mul(P.roche, 0.6) });
    rod(b, [0, 0.2, 0], [0, 1.02, 0], 0.03, 0.02, 4, { color: P.fer, color2: P.ferSombre });
    b.cyl(0.055, 0.055, 0.05, 5, { y: 0.42, color: P.os });
    b.cyl(0.05, 0.05, 0.05, 5, { y: 0.52, color: P.os });
    b.sphere(0.085, 5, 3, { y: 0.84, color: P.laiton, color2: mul(P.laiton, 0.55) });
    rod(b, [0, 1.0, 0], [0, 1.26, 0], 0.024, 0, 4, { color: FERC });
    for (let i = 0; i < 4; i++) { const a = i * H + 0.4; rod(b, [0, 0.98, 0], [Math.sin(a) * 0.17, 1.15, Math.cos(a) * 0.17], 0.02, 0, 3, { color: FERC }); }
    rod(b, [0, 0.84, 0], [0.26, 0.09, 0.18], 0.013, 0.013, 3, { color: P.cuivre }, true);             // câble
    rod(b, [0.26, 0.2, 0.18], [0.27, 0.05, 0.19], 0.025, 0.012, 4, { color: P.boisClair });
    const sp = geo();
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3; rod(sp, [0, 0, 0], [Math.sin(a) * 0.12, 0.05 + (i % 2) * 0.06, Math.cos(a) * 0.12], 0.02, 0, 3, { color: P.foudre, glow: 1 }, true); }
    sp.sphere(0.04, 4, 2, { color: P.foudre, glow: 1 });
    const ms = M(sp, mat); ms.position.y = 1.27;
    g.add(M(b, mat), ms);
    g.userData.muzzle = new THREE.Vector3(0, 1.27, 0);
    g.userData.height = 1.3;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0, on = f > 0.02 || Math.sin(t * 2.1) > 0.93;
      ms.visible = on; ms.rotation.y = Math.floor(t * 11) * 2.1; ms.scale.setScalar(0.7 + f * 1.6);
    };
  },

  ruche(g, mat) { // ruche en paille tressée, abeilles lumineuses
    const b = socle(geo());
    b.cyl(0.28, 0.22, 0.1, 6, { by: 0.07, color: P.boisClair, color2: P.bois });
    const R = [0.25, 0.27, 0.26, 0.22, 0.16, 0.09];
    R.forEach((r, i) => b.cyl(r * 0.94, r, 0.09, 7, { by: 0.17 + i * 0.085, color: i % 2 ? mul(PAILLE, 0.72) : PAILLE, color2: mul(PAILLE, i % 2 ? 0.55 : 0.8) }));
    b.cyl(0.03, 0.05, 0.06, 5, { by: 0.68, color: P.corde });
    b.cyl(0.065, 0.065, 0.03, 6, { rx: H, y: 0.3, z: 0.262, color: P.noir });                         // trou d'envol
    b.box(0.16, 0.02, 0.1, { y: 0.21, z: 0.3, color: P.bois });
    const a = geo();
    const bees = [[0.34, 0.3, 0], [0.4, 0.56, 1.3], [0.3, 0.75, 2.5], [0.42, 0.42, 3.6], [0.33, 0.62, 4.9], [0.2, 0.86, 5.6]];
    for (const [r, y, an] of bees) a.box(0.035, 0.035, 0.035, { x: Math.sin(an) * r, y, z: Math.cos(an) * r, color: P.flamme, glow: 1, ry: an });
    const ma = M(a, mat);
    g.add(M(b, mat), ma);
    g.userData.muzzle = new THREE.Vector3(0, 0.45, 0.28);
    g.userData.height = 0.85;
    g.userData.anim = (t, s) => { const f = s.fire || 0; ma.rotation.y = t * 2.2; ma.position.y = Math.sin(t * 5) * 0.03; ma.scale.set(1 + f * 0.5, 1 + Math.sin(t * 3.3) * 0.08, 1 + f * 0.5); };
  },

  orgue(g, mat) { // rangée de tubes de laiton
    const b = socle(geo(), 0.36);
    b.cyl(0.12, 0.16, 0.08, 6, { by: 0.07, color: P.ferSombre });
    const h = geo(), a = 0.55, ca = Math.cos(a), sa = Math.sin(a);
    for (const s of [-1, 1]) {
      h.box(0.06, 0.34, 0.12, { x: s * 0.4, by: 0.12, z: -0.06, color: P.bois, color2: P.boisSombre });
      rod(h, [s * 0.4, 0.14, -0.2], [s * 0.4, 0.44, 0.16], 0.04, 0.035, 4, { color: P.boisClair, color2: P.bois });
    }
    h.box(0.86, 0.07, 0.1, { y: 0.19, z: -0.12, color: P.bois, color2: P.boisSombre });
    let top = 0;
    for (let i = 0; i < 6; i++) {
      const x = -0.3 + i * 0.12, L = 0.44 + [0.3, 0.14, 0, 0.06, 0.2, 0.36][i] * 0.75, p0 = [x, 0.2, -0.16], p1 = [x, 0.2 + ca * L, -0.16 + sa * L];
      rod(h, p0, p1, 0.062, 0.062, 6, { color: 0xdcb04a, color2: mul(P.laiton, 0.6) }, true);
      disc(h, p1, [0, ca, sa], 0.062, 6, { color: 0xdcb04a });
      disc(h, [x, p1[1] + ca * 0.004, p1[2] + sa * 0.004], [0, ca, sa], 0.044, 6, { color: P.noir });
      top = Math.max(top, p1[1]);
    }
    for (const d of [0.1, 0.36]) h.box(0.76, 0.05, 0.15, { y: 0.2 + ca * d, z: -0.16 + sa * d, rx: a, color: P.ferSombre });
    turret(g, mat, b, h, { muzzle: [0, 0.2 + ca * 0.6, -0.16 + sa * 0.6], recoil: 0.1, dip: 0.03 });
    g.userData.height = Math.round((top + 0.1) * 100) / 100;
  },

  recuperateur(g, mat) { // gros aimant en fer à cheval sur un mât + caisse de ferraille
    const b = socle(geo());
    rod(b, [0, 0.07, 0], [0, 0.82, 0], 0.045, 0.035, 5, { color: P.bois, color2: P.boisSombre });
    b.box(0.26, 0.2, 0.26, { x: 0.17, by: 0.07, z: 0.1, ry: 0.3, color: P.boisClair, color2: P.bois });
    b.box(0.28, 0.03, 0.05, { x: 0.17, y: 0.2, z: 0.1, ry: 0.3, color: P.boisSombre });
    rod(b, [0.12, 0.25, 0.1], [0.06, 0.42, 0.16], 0.04, 0, 3, { color: P.fer });
    b.box(0.12, 0.03, 0.14, { x: 0.2, y: 0.29, z: 0.08, rx: 0.5, rz: 0.4, color: FERC });
    b.box(0.08, 0.08, 0.08, { x: 0.24, y: 0.3, z: 0.18, rx: 0.4, ry: 0.5, color: P.rouille });
    b.cyl(0.06, 0.06, 0.03, 6, { x: 0.12, y: 0.29, z: 0.2, rx: 1.1, color: P.ferSombre });
    const h = geo();
    h.cyl(0.06, 0.07, 0.1, 5, { y: 0.02, color: P.laiton });
    h.box(0.5, 0.14, 0.14, { z: -0.14, color: ROUGE, color2: mul(ROUGE, 0.6) });
    for (const s of [-1, 1]) {
      h.box(0.14, 0.14, 0.3, { x: s * 0.18, z: 0.06, color: ROUGE, color2: mul(ROUGE, 0.6) });
      h.box(0.145, 0.145, 0.13, { x: s * 0.18, z: 0.27, color: FERC, color2: P.fer });
      h.box(0.12, 0.14, 0.12, { x: s * 0.21, z: -0.17, ry: s * 0.78, color: ROUGE, color2: mul(ROUGE, 0.6) }); // coins arrondis
    }
    h.box(0.03, 0.03, 0.06, { x: 0.1, y: -0.03, z: 0.36, rx: 0.5, color: P.fer });                    // ferraille aimantée
    h.box(0.05, 0.02, 0.05, { x: -0.16, y: 0.02, z: 0.37, rz: 0.6, color: P.rouille });
    const mh = turret(g, mat, b, h, { muzzle: [0, 0.8, 0.3], recoil: -0.04 });
    mh.rotation.x = 0.85; mh.scale.setScalar(0.9);
    const an = g.userData.anim; g.userData.anim = (t, s, dt) => { an(t, s, dt); mh.position.y += 0.9; };
    mh.position.y = 0.9;
    g.userData.height = 1.1;
  },

  // ═════════════ PIÈGES (à plat sur le chemin) ═════════════
  machoires(g, mat) { // piège à loup ; s.fire → claque
    const b = geo();
    b.cyl(0.13, 0.15, 0.03, 7, { by: 0, color: P.laiton, color2: mul(P.laiton, 0.5) });               // palette
    b.box(0.86, 0.03, 0.07, { y: 0.02, color: P.rouille, color2: mul(P.rouille, 0.6) });              // ressorts
    b.box(0.08, 0.05, 0.12, { x: 0.4, y: 0.03, color: P.ferSombre });
    b.box(0.08, 0.05, 0.12, { x: -0.4, y: 0.03, color: P.ferSombre });
    const j = geo(), r = 0.32;
    for (let k = 0; k < 5; k++) {
      const a0 = k * Math.PI / 5, a1 = (k + 1) * Math.PI / 5;
      rod(j, [Math.cos(a0) * r, 0, Math.sin(a0) * r], [Math.cos(a1) * r, 0, Math.sin(a1) * r], 0.032, 0.032, 4, { color: P.fer, color2: P.ferSombre });
      const at = 0.15 + k * 0.6;
      rod(j, [Math.cos(at) * r, 0, Math.sin(at) * r], [Math.cos(at) * r * 0.95, 0.13, Math.sin(at) * r * 0.95], 0.034, 0, 3, { color: P.os });
    }
    const jA = M(j, mat), jB = M(j, mat); jB.rotation.y = Math.PI;
    jA.position.y = jB.position.y = 0.03;
    g.add(M(b, mat), jA, jB);
    g.userData.height = 0.25;
    g.userData.anim = (t, s) => { const a = 0.16 + Math.min(1, (s.fire || 0) * 1.6) * 1.2 + Math.sin(t * 2) * 0.02; jA.rotation.x = -a; jB.rotation.x = a; };
  },

  pieux(g, mat) { // fosse carrée sombre hérissée de pieux
    const b = geo();
    b.plane(0.66, 0.66, 1, 1, { y: 0.012, color: 0x0c0a0e });
    for (let i = 0; i < 4; i++) { const a = i * H; b.box(0.78, 0.05, 0.08, { x: Math.sin(a) * 0.36, y: 0.025, z: Math.cos(a) * 0.36, ry: a, color: i % 2 ? P.terre : mul(P.terre, 0.8), color2: P.boisSombre }); }
    const st = geo();
    const S = [[-0.2, -0.18, 0.22], [0.02, -0.22, 0.17], [0.22, -0.15, 0.24], [-0.1, 0.0, 0.19], [0.14, 0.04, 0.25], [-0.22, 0.18, 0.24], [0.02, 0.22, 0.2], [0.23, 0.2, 0.17]];
    S.forEach(([x, z, hh], i) => {
      const dx = Math.sin(i * 2.3) * 0.04, dz = Math.cos(i * 1.7) * 0.04;
      rod(st, [x, 0.01, z], [x + dx * 0.6, hh * 0.6, z + dz * 0.6], 0.045, 0.036, 4, { color: P.bois, color2: P.boisSombre }, true);
      rod(st, [x + dx * 0.6, hh * 0.6, z + dz * 0.6], [x + dx, hh, z + dz], 0.036, 0, 4, { color: P.os, color2: P.boisClair }, true);
    });
    const ms = M(st, mat);
    g.add(M(b, mat), ms);
    g.userData.height = 0.25;
    g.userData.anim = (t, s) => { ms.scale.y = 1 + (s.fire || 0) * 0.6; };
  },

  flaque(g, mat) { // flaque d'huile irisée
    const b = geo();
    prism(b, blob(9, 0.36, 1.3, 0.2), 0.004, 0.012, { color: VIOLET, color2: 0x2a2440, noBottom: true });
    prism(b, blob(9, 0.3, 1.3, 0.22), 0.012, 0.018, { color: 0x1a1624, noBottom: true });
    prism(b, blob(6, 0.11, 4, 0.15, 0.33, -0.22), 0.004, 0.014, { color: 0x2a2440, noBottom: true });
    prism(b, blob(5, 0.07, 2, 0.15, -0.36, 0.2), 0.004, 0.014, { color: 0x2a2440, noBottom: true });
    prism(b, blob(6, 0.12, 5, 0.2, 0.08, 0.1, 1.5, 0.6), 0.018, 0.021, { color: 0x3a3160, noBottom: true });
    const r = geo();
    prism(r, [[-0.16, -0.1], [-0.02, -0.17], [0.02, -0.13], [-0.13, -0.06]], 0.02, 0.024, { color: 0xc8baf0, glow: 0.9, noBottom: true });
    prism(r, [[0.06, -0.14], [0.11, -0.12], [0.08, -0.1]], 0.02, 0.024, { color: P.givre, glow: 0.8, noBottom: true });
    const mr = M(r, mat);
    g.add(M(b, mat), mr);
    g.userData.height = 0.05;
    g.userData.anim = (t, s) => { mr.position.x = Math.sin(t * 0.9) * 0.03; mr.scale.setScalar(1 + Math.sin(t * 1.7) * 0.08 + (s.fire || 0) * 0.3); };
  },

  mine(g, mat) { // disque de fer hérissé de clous, voyant braise
    const b = geo();
    b.cyl(0.2, 0.25, 0.08, 8, { by: 0, color: P.fer, color2: mul(P.ferSombre, 0.6) });
    b.cyl(0.11, 0.16, 0.04, 8, { by: 0.08, color: P.ferSombre });
    b.cyl(0.21, 0.21, 0.02, 8, { y: 0.075, color: P.rouille });
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.2, c = Math.sin(a), s = Math.cos(a); rod(b, [c * 0.2, 0.05, s * 0.2], [c * 0.39, 0.13 + (i % 2) * 0.05, s * 0.39], 0.022, 0, 3, { color: FERC, color2: P.fer }); }
    for (let i = 0; i < 4; i++) { const a = i * H + 0.8, c = Math.sin(a), s = Math.cos(a); rod(b, [c * 0.12, 0.09, s * 0.12], [c * 0.2, 0.25, s * 0.2], 0.02, 0, 3, { color: FERC }); }
    b.cyl(0.06, 0.06, 0.02, 6, { by: 0.12, color: 0x3a1408 });
    const l = geo(); l.cyl(0.04, 0.05, 0.035, 6, { by: 0, color: P.flamme, color2: P.braise, glow: 1 });
    const ml = M(l, mat); ml.position.y = 0.13;
    g.add(M(b, mat), ml);
    g.userData.height = 0.25;
    g.userData.anim = (t, s) => { const f = s.fire || 0, on = (t * 1.3) % 1 < 0.55 || f > 0; ml.scale.setScalar(on ? 1 + f * 2.5 : 0.01); };
  },

  barbeles(g, mat) { // piquets et fil barbelé en zigzag
    const b = geo();
    const S = [[-0.36, -0.2], [-0.12, 0.2], [0.12, -0.2], [0.36, 0.2]];
    S.forEach(([x, z], i) => {
      rod(b, [x, 0, z], [x + (i % 2 ? 0.03 : -0.03), 0.25, z], 0.04, 0.03, 4, { color: P.boisClair, color2: P.boisSombre });
      if (i < 3) {
        const [x1, z1] = S[i + 1];
        for (const [y0, y1] of [[0.2, 0.09], [0.09, 0.2]]) {
          rod(b, [x, y0, z], [x1, y1, z1], 0.013, 0.013, 3, { color: P.fer }, true);
          for (const k of [0.25, 0.5, 0.75]) {
            const px = x + (x1 - x) * k, py = y0 + (y1 - y0) * k, pz = z + (z1 - z) * k;
            rod(b, [px - 0.035, py - 0.03, pz], [px + 0.035, py + 0.03, pz], 0.012, 0.012, 3, { color: FERC }, true);
            rod(b, [px, py + 0.04, pz - 0.03], [px, py - 0.04, pz + 0.03], 0.012, 0.012, 3, { color: FERC }, true);
          }
        }
      }
    });
    const m = M(b, mat); g.add(m);
    g.userData.height = 0.25;
    g.userData.anim = (t, s) => { m.position.x = Math.sin(t * 60) * 0.012 * (s.fire || 0); };
  },

  glyphe(g, mat) { // cercle de runes givrées + cristaux
    const b = geo();
    for (let i = 0; i < 3; i++) {
      const a = i * TAU / 3, a1 = a + TAU / 3, r = 0.25;
      rod(b, [Math.sin(a) * r, 0.016, Math.cos(a) * r], [Math.sin(a1) * r, 0.016, Math.cos(a1) * r], 0.02, 0.02, 4, { color: P.foudre, glow: 1, sy: 0.3 }, true);
      rod(b, [Math.sin(a) * 0.28, 0, Math.cos(a) * 0.28], [Math.sin(a) * 0.3, 0.2 + i * 0.03, Math.cos(a) * 0.3], 0.05, 0, 4, { color: P.blanc, color2: P.givre, glow: 0.45 }); // cristaux
      rod(b, [Math.sin(a + 0.3) * 0.3, 0, Math.cos(a + 0.3) * 0.3], [Math.sin(a + 0.36) * 0.34, 0.11, Math.cos(a + 0.36) * 0.34], 0.035, 0, 4, { color: P.givre, color2: mul(P.givre, 0.7), glow: 0.4 });
    }
    b.cyl(0.05, 0.05, 0.012, 6, { y: 0.018, color: P.blanc, glow: 1 });
    const r = geo();
    r.torus(0.34, 0.022, 3, 10, { rx: H, y: 0.02, color: P.givre, glow: 1, sz: 1 });
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; r.box(0.03, 0.012, 0.09, { x: Math.sin(a) * 0.42, y: 0.016, z: Math.cos(a) * 0.42, ry: a + (i % 2) * 0.6, color: P.givre, glow: 0.9 }); }
    const mr = M(r, mat);
    g.add(M(b, mat), mr);
    g.userData.height = 0.25;
    g.userData.anim = (t, s) => { mr.rotation.y = t * 0.5; const k = 1 + (s.fire || 0) * 0.25 + Math.sin(t * 2) * 0.02; mr.scale.set(k, 1, k); };
  },

  aimant(g, mat) { // plaque + aimant en U couché, ferraille collée
    const b = geo();
    b.box(0.66, 0.03, 0.66, { by: 0, color: P.ferSombre, color2: mul(P.ferSombre, 0.6) });
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.05, 0.02, 0.05, { x: x * 0.28, y: 0.035, z: z * 0.28, color: P.laiton });
    const R2 = mul(ROUGE, 0.55);
    b.box(0.46, 0.12, 0.14, { by: 0.03, z: -0.2, color: ROUGE, color2: R2 });
    for (const s of [-1, 1]) {
      b.box(0.14, 0.12, 0.26, { x: s * 0.16, by: 0.03, z: -0.02, color: ROUGE, color2: R2 });
      b.box(0.145, 0.125, 0.12, { x: s * 0.16, by: 0.03, z: 0.16, color: FERC, color2: P.fer });
    }
    const f = geo();
    rod(f, [0.14, 0.06, 0.22], [0.2, 0.1, 0.33], 0.03, 0, 3, { color: P.fer });
    rod(f, [-0.18, 0.05, 0.22], [-0.12, 0.16, 0.3], 0.025, 0, 3, { color: FERC });
    f.box(0.07, 0.02, 0.09, { x: -0.03, y: 0.06, z: 0.18, rx: 0.4, ry: 0.6, color: P.rouille });
    f.box(0.05, 0.05, 0.05, { x: 0.05, y: 0.06, z: 0.26, rx: 0.6, rz: 0.5, color: P.fer });
    f.cyl(0.04, 0.04, 0.02, 6, { x: -0.24, y: 0.1, z: 0.2, rz: 1.2, color: P.laiton });
    const mf = M(f, mat);
    g.add(M(b, mat), mf);
    g.userData.height = 0.2;
    g.userData.anim = (t, s) => { const k = (s.fire || 0); mf.position.set(Math.sin(t * 47) * 0.008 * (0.3 + k * 2), 0, -k * 0.03 + Math.sin(t * 39) * 0.004); };
  },

  brasero(g, mat) { // vasque de fer sur trois pieds, braises
    const b = geo();
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5; rod(b, [Math.sin(a) * 0.28, 0, Math.cos(a) * 0.28], [Math.sin(a) * 0.15, 0.24, Math.cos(a) * 0.15], 0.028, 0.028, 4, { color: P.ferSombre }); }
    b.cyl(0.28, 0.13, 0.15, 7, { by: 0.18, color: P.fer, color2: mul(P.ferSombre, 0.5) });
    b.cyl(0.3, 0.3, 0.03, 7, { y: 0.335, color: P.ferSombre });
    b.cyl(0.25, 0.25, 0.02, 7, { y: 0.35, color: P.braise, color2: P.lave, glow: 1, jitter: 0.15 });
    b.box(0.1, 0.06, 0.09, { x: 0.08, y: 0.37, z: 0.05, rx: 0.5, ry: 0.4, color: P.flamme, glow: 1 });
    b.box(0.09, 0.06, 0.1, { x: -0.1, y: 0.37, z: -0.04, rz: 0.5, ry: 1, color: 0x3a1408 });
    b.box(0.08, 0.05, 0.08, { x: 0.02, y: 0.37, z: -0.13, rx: 0.3, color: P.lave, glow: 0.8 });
    b.box(0.07, 0.05, 0.07, { x: -0.06, y: 0.37, z: 0.13, rz: 0.4, color: 0x3a1408 });
    const fl = flame(mat, 0.09, 0.22); fl.position.y = 0.36;
    g.add(M(b, mat), fl);
    g.userData.height = 0.55;
    g.userData.anim = (t, s) => flick(fl, t, 0.8 + (s.fire || 0) * 0.9);
  },

  // ═════════════ CRÉATURES ═════════════
  chien(g, mat) { // chien rapiécé, mâchoire-piège
    const b = geo();
    b.box(0.2, 0.2, 0.44, { y: 0.32, z: -0.04, color: mix(P.cuir, P.boisClair, 0.45), color2: mul(P.cuir, 0.7) });
    b.box(0.23, 0.13, 0.17, { y: 0.37, z: 0.1, color: 0xa4a6aa, color2: P.fer });                       // plaques
    b.box(0.215, 0.1, 0.13, { y: 0.36, z: -0.19, color: mix(P.rouille, P.braise, 0.3) });
    b.box(0.03, 0.02, 0.4, { y: 0.43, z: -0.04, color: P.corde });                                    // couture dorsale
    rod(b, [0, 0.36, 0.14], [0, 0.46, 0.3], 0.09, 0.08, 5, { color: P.cuir });                         // cou
    b.box(0.19, 0.17, 0.18, { y: 0.49, z: 0.33, color: 0xa4a6aa, color2: P.fer });                      // crâne
    b.box(0.15, 0.07, 0.24, { y: 0.47, z: 0.5, color: P.fer, color2: P.ferSombre });                                 // mâchoire haute
    for (const s of [-1, 1]) {
      poly(b, [[s * 0.04, 0.57, 0.28], [s * 0.11, 0.57, 0.38], [s * 0.12, 0.74, 0.27]], { color: mix(P.rouille, P.braise, 0.3) });   // oreilles
      b.box(0.03, 0.05, 0.06, { x: s * 0.095, y: 0.52, z: 0.37, color: P.flamme, glow: 1 });           // yeux de braise
      for (const z of [0.44, 0.52, 0.6]) rod(b, [s * 0.055, 0.44, z], [s * 0.055, 0.37, z], 0.02, 0, 3, { color: P.os });
    }
    rod(b, [0, 0.4, -0.25], [0, 0.58, -0.36], 0.02, 0.016, 3, { color: P.ferSombre });                 // queue en fil de fer
    rod(b, [0, 0.58, -0.36], [0, 0.66, -0.28], 0.016, 0.01, 3, { color: P.ferSombre });
    const j = geo();
    j.box(0.14, 0.045, 0.24, { y: -0.02, z: 0.12, color: P.fer });
    for (const s of [-1, 1]) for (const z of [0.08, 0.16, 0.23]) rod(j, [s * 0.05, 0, z], [s * 0.05, 0.07, z], 0.02, 0, 3, { color: P.os });
    const mj = M(j, mat); mj.position.set(0, 0.4, 0.38);
    const leg = (L, x, z) => { rod(L, [x, 0.3, z], [x * 1.15, 0.13, z - 0.03], 0.045, 0.03, 4, { color: mix(P.cuir, P.boisClair, 0.3), color2: P.fer }); rod(L, [x * 1.15, 0.13, z - 0.03], [x * 1.15, 0, z + 0.02], 0.028, 0.038, 4, { color: P.fer, color2: P.ferSombre }); };
    const A = geo(), B = geo();
    leg(A, 0.1, 0.12); leg(A, -0.1, -0.2); leg(B, -0.1, 0.12); leg(B, 0.1, -0.2);
    const mb = M(b, mat), mA = M(A, mat), mB = M(B, mat); mb.add(mj);
    const root = new THREE.Group(); root.scale.setScalar(1.3); root.add(mb, mA, mB); g.add(root);
    g.userData.height = 0.95;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0;
      walk(t, s, mA, mB, 12, 0.05);
      mb.position.y = Math.sin(t * (s.moving ? 24 : 3)) * (s.moving ? 0.012 : 0.006); mb.position.z = f * 0.1;
      mb.rotation.z = (s.stun || 0) * Math.sin(t * 30) * 0.08;
      mj.rotation.x = 0.12 + Math.max(0, Math.sin(t * 3)) * 0.1 + Math.sin(f * Math.PI) * 0.7;
    };
  },

  golem(g, mat) { // colosse de cire fondue, mèche allumée
    const b = geo(), C = P.cire, O = P.cireOmbre, O2 = mul(P.cireOmbre, 0.7);
    prism(b, blob(8, 0.4, 2, 0.14), 0, 0.04, { color: O, color2: O2 });
    b.cyl(0.26, 0.36, 0.3, 7, { by: 0.03, color: O, color2: O2 });
    b.cyl(0.36, 0.27, 0.42, 7, { by: 0.3, color: C, color2: O });
    b.cyl(0.24, 0.36, 0.1, 7, { by: 0.72, color: C });
    b.sphere(0.17, 6, 4, { y: 0.86, z: 0.03, sy: 0.9, color: C, color2: O });
    for (let i = 0; i < 7; i++) { const a = i * TAU / 7 + 0.3, r = 0.35; rod(b, [Math.sin(a) * r, 0.74, Math.cos(a) * r], [Math.sin(a) * r * 0.96, 0.5 - (i % 3) * 0.06, Math.cos(a) * r * 0.96], 0.05, 0, 4, { color: C, color2: O }); } // coulures
    for (const s of [-1, 1]) b.box(0.055, 0.07, 0.04, { x: s * 0.07, y: 0.87, z: 0.17, rz: s * 0.25, color: 0x3a2412 });
    b.box(0.1, 0.035, 0.04, { y: 0.79, z: 0.17, color: 0x3a2412 });
    rod(b, [0, 0.98, 0.02], [0.015, 1.06, 0.02], 0.014, 0.012, 3, { color: ENCRE });
    const arm = (s) => {
      const a = geo();
      a.sphere(0.13, 5, 3, { color: C, color2: O });
      rod(a, [0, 0, 0], [s * 0.1, -0.42, 0.06], 0.11, 0.13, 6, { color: C, color2: O });
      a.sphere(0.15, 5, 3, { x: s * 0.1, y: -0.45, z: 0.06, color: O, color2: O2 });
      rod(a, [s * 0.12, -0.52, 0.1], [s * 0.12, -0.7, 0.1], 0.05, 0, 4, { color: O });
      const m = M(a, mat); m.position.set(s * 0.4, 0.68, 0); return m;
    };
    const mb = M(b, mat), aL = arm(1), aR = arm(-1), fl = flame(mat, 0.05, 0.16);
    fl.position.set(0.015, 1.05, 0.02);
    mb.add(fl); g.add(mb, aL, aR);
    g.userData.height = 1.2;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0, w = s.moving ? Math.sin(t * 5) * 0.35 : Math.sin(t * 1.6) * 0.06, br = 1 + Math.sin(t * 1.8) * 0.015;
      mb.scale.set(1 / br, br, 1 / br); mb.rotation.z = s.moving ? Math.sin(t * 5) * 0.04 : 0;
      const sm = -Math.sin(Math.min(1, f * 1.3) * Math.PI) * 1.5;
      aL.rotation.x = w + sm; aR.rotation.x = -w + sm; aL.position.y = aR.position.y = 0.68 * br;
      flick(fl, t, 1 + f * 0.5);
    };
  },

  corbeau(g, mat) { // corbeau en vol stationnaire, bec d'os
    const b = geo(), N = 0x5a5574;
    b.sphere(0.13, 6, 4, { sz: 1.7, sy: 0.95, color: N, color2: NUIT2 });
    b.sphere(0.1, 5, 3, { y: 0.09, z: 0.2, color: N, color2: NUIT2 });
    rod(b, [0, 0.09, 0.26], [0, 0.03, 0.5], 0.05, 0, 4, { color: P.os, color2: P.cireOmbre });          // bec
    for (const s of [-1, 1]) {
      b.box(0.02, 0.035, 0.035, { x: s * 0.085, y: 0.12, z: 0.25, color: P.flamme, glow: 1 });
      rod(b, [s * 0.05, -0.1, -0.02], [s * 0.06, -0.2, 0.03], 0.014, 0.012, 3, { color: P.os }, true);  // pattes
      rod(b, [s * 0.06, -0.2, 0.03], [s * 0.06, -0.22, 0.1], 0.012, 0, 3, { color: P.os }, true);
    }
    poly(b, [[0, 0.0, -0.16], [0.14, -0.02, -0.46], [0.05, -0.03, -0.42], [0, -0.03, -0.52], [-0.05, -0.03, -0.42], [-0.14, -0.02, -0.46]], { color: NUIT, color2: NUIT2 }); // queue
    const wing = (s) => {
      const w = geo();
      poly(w, [[0, 0, 0.11], [s * 0.28, 0.04, 0.15], [s * 0.32, 0.03, -0.12], [0, 0, -0.12]], { color: N });
      poly(w, [[s * 0.26, 0.04, 0.15], [s * 0.62, 0, 0.08], [s * 0.3, 0.03, 0.02]], { color: NUIT });
      poly(w, [[s * 0.28, 0.035, 0.06], [s * 0.58, 0, -0.08], [s * 0.3, 0.03, -0.06]], { color: 0x2c2938 });
      poly(w, [[s * 0.28, 0.03, -0.02], [s * 0.48, 0, -0.22], [s * 0.26, 0.03, -0.13]], { color: NUIT });
      rod(w, [0, 0.01, 0.1], [s * 0.28, 0.05, 0.15], 0.025, 0.02, 3, { color: 0x6a6684 }, true);          // bord d'attaque
      const m = M(w, mat); m.position.set(s * 0.09, 0.04, 0); return m;
    };
    const root = new THREE.Group(), wL = wing(1), wR = wing(-1);
    root.add(M(b, mat), wL, wR); root.position.y = 0.72; g.add(root);
    g.userData.height = 1.0;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0, w = Math.sin(t * 11) * 0.65 + 0.15;
      wL.rotation.z = w; wR.rotation.z = -w;
      root.position.y = 0.72 - Math.sin(t * 11 - 0.6) * 0.035 - Math.sin(f * Math.PI) * 0.15;
      root.rotation.x = Math.sin(f * Math.PI) * 0.7 + (s.moving ? 0.15 : 0); root.position.z = Math.sin(f * Math.PI) * 0.14;
      root.rotation.z = (s.stun || 0) * Math.sin(t * 25) * 0.2;
    };
  },

  chevre(g, mat) { // petite chèvre noire, cornes en spirale, yeux pâles
    const b = geo(), N = 0x5c5672;
    b.box(0.19, 0.21, 0.4, { y: 0.36, z: -0.03, color: N, color2: NUIT2 });
    rod(b, [0, 0.4, 0.12], [0, 0.6, 0.24], 0.08, 0.065, 5, { color: NUIT, color2: NUIT2 });
    b.box(0.12, 0.12, 0.22, { y: 0.61, z: 0.31, rx: 0.4, color: N, color2: NUIT });
    rod(b, [0, 0.53, 0.37], [0, 0.4, 0.38], 0.03, 0, 3, { color: 0x6a6480 });                           // barbiche
    b.sphere(0.035, 4, 2, { y: 0.42, z: 0.25, color: P.laiton });                                      // clochette
    rod(b, [0, 0.44, -0.22], [0, 0.52, -0.28], 0.03, 0.01, 3, { color: NUIT });
    for (const s of [-1, 1]) {
      const hp = [[s * 0.04, 0.66, 0.26], [s * 0.1, 0.8, 0.19], [s * 0.17, 0.8, 0.05], [s * 0.21, 0.69, 0.01], [s * 0.2, 0.6, 0.1], [s * 0.16, 0.6, 0.2]];
      const hr = [0.06, 0.054, 0.045, 0.035, 0.024, 0];
      for (let i = 0; i < 5; i++) rod(b, hp[i], hp[i + 1], hr[i], hr[i + 1], 4, { color: i % 2 ? P.cireOmbre : P.os });
      b.box(0.025, 0.04, 0.05, { x: s * 0.066, y: 0.63, z: 0.31, color: P.blanc, glow: 1 });            // yeux pâles
      rod(b, [s * 0.06, 0.63, 0.22], [s * 0.15, 0.6, 0.2], 0.025, 0, 3, { color: NUIT });               // oreilles
    }
    const leg = (L, x, z) => { rod(L, [x, 0.3, z], [x, 0.04, z], 0.035, 0.022, 4, { color: NUIT, color2: NUIT2 }); L.box(0.05, 0.04, 0.06, { x, y: 0.02, z: z + 0.01, color: P.cireOmbre }); };
    const A = geo(), B = geo();
    leg(A, 0.07, 0.11); leg(A, -0.07, -0.17); leg(B, -0.07, 0.11); leg(B, 0.07, -0.17);
    const mb = M(b, mat), mA = M(A, mat), mB = M(B, mat);
    const root = new THREE.Group(); root.scale.setScalar(1.15); root.add(mb, mA, mB); g.add(root);
    g.userData.height = 1.0;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0, k = Math.sin(f * Math.PI);
      walk(t, s, mA, mB, 13, 0.045);
      mb.position.y = s.moving ? Math.abs(Math.sin(t * 13)) * 0.015 : Math.sin(t * 2.2) * 0.005;
      mb.position.z = k * 0.12; mb.rotation.x = k * 0.3 + Math.sin(t * 1.3) * 0.02;
      mb.rotation.z = (s.stun || 0) * Math.sin(t * 30) * 0.08;
    };
  },

  epouvantail(g, mat) { // croix de bois, tête de jute, chapeau, lambeaux
    const b = geo();
    b.cyl(0.13, 0.2, 0.05, 6, { by: 0, color: P.terre, color2: mul(P.terre, 0.6) });
    const u = geo(), T = P.tissu, T2 = mul(P.tissu, 0.5);
    rod(u, [0, 0, 0], [0, 0.95, 0], 0.035, 0.03, 4, { color: P.bois, color2: P.boisSombre });
    rod(u, [-0.46, 0.77, 0], [0.46, 0.74, 0], 0.028, 0.028, 4, { color: P.boisClair });
    u.cyl(0.11, 0.19, 0.4, 6, { by: 0.4, color: T, color2: T2 });
    for (const s of [-1, 1]) {
      rod(u, [s * 0.08, 0.77, 0], [s * 0.36, 0.76, 0], 0.07, 0.055, 5, { color: T, color2: T2 });
      poly(u, [[s * 0.14, 0.72, 0.01], [s * 0.36, 0.72, 0.01], [s * 0.3, 0.5, 0.03], [s * 0.24, 0.6, 0.02], [s * 0.18, 0.46, 0.03]], { color: mul(T, 0.8), color2: T2 }); // lambeaux
      for (const d of [-0.1, 0, 0.1]) rod(u, [s * 0.38, 0.76, 0], [s * 0.52, 0.76 + d, d * 0.4], 0.016, 0.006, 3, { color: PAILLE }, true); // paille
      poly(u, [[s * 0.03, 0.42, 0.12], [s * 0.16, 0.42, 0.08], [s * 0.1, 0.24, 0.1]], { color: T2 });
    }
    u.sphere(0.14, 6, 4, { y: 0.94, sy: 1.1, color: P.corde, color2: mul(P.corde, 0.55) });            // tête de jute
    u.cyl(0.07, 0.09, 0.04, 6, { y: 0.81, color: ENCRE });
    for (const s of [-1, 1]) { u.box(0.05, 0.015, 0.02, { x: s * 0.055, y: 0.97, z: 0.125, rz: 0.78, color: ENCRE }); u.box(0.05, 0.015, 0.02, { x: s * 0.055, y: 0.97, z: 0.125, rz: -0.78, color: ENCRE }); }
    u.box(0.11, 0.015, 0.02, { y: 0.89, z: 0.125, color: ENCRE });
    for (const x of [-0.035, 0, 0.035]) u.box(0.012, 0.04, 0.02, { x, y: 0.89, z: 0.127, color: ENCRE });
    u.cyl(0.24, 0.24, 0.025, 7, { y: 1.05, rz: 0.08, color: P.boisSombre, color2: 0x1c1410 });          // chapeau
    u.cone(0.14, 0.26, 6, { by: 1.05, x: 0.03, rz: -0.22, color: mul(P.bois, 0.75), color2: P.boisSombre });
    const mu = M(u, mat);
    g.add(M(b, mat), mu);
    g.userData.height = 1.35;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0;
      mu.rotation.z = Math.sin(t * 1.5) * 0.04 + (s.stun || 0) * Math.sin(t * 30) * 0.06; mu.rotation.x = Math.sin(t * 1.1) * 0.03 + Math.sin(f * Math.PI) * 0.25;
      mu.rotation.y = Math.sin(f * Math.PI) * 1.1 + Math.sin(t * 0.7) * 0.05;
    };
  },

  veuve(g, mat) { // grosse araignée noire, sablier braise
    const b = geo(), N = 0x443f55;
    b.sphere(0.21, 6, 4, { y: 0.34, z: -0.2, sy: 0.9, sz: 1.2, color: N, color2: NUIT2 });
    b.sphere(0.12, 5, 3, { y: 0.26, z: 0.1, color: NUIT, color2: NUIT2 });
    const hy = 0.535;
    poly(b, [[-0.07, hy - 0.03, -0.07], [0.07, hy - 0.03, -0.07], [0, hy, -0.2]], { color: P.lave, glow: 1 });   // sablier
    poly(b, [[-0.07, hy - 0.04, -0.33], [0.07, hy - 0.04, -0.33], [0, hy, -0.2]], { color: P.braise, glow: 1 });
    for (const s of [-1, 1]) {
      b.box(0.03, 0.03, 0.03, { x: s * 0.04, y: 0.31, z: 0.2, color: P.cire, glow: 1 });
      b.box(0.02, 0.02, 0.02, { x: s * 0.085, y: 0.28, z: 0.17, color: P.cire, glow: 1 });
      rod(b, [s * 0.04, 0.22, 0.2], [s * 0.03, 0.1, 0.24], 0.025, 0, 3, { color: P.os });               // crochets
    }
    const A = geo(), B = geo(), AN = [0.45, 1.1, 1.85, 2.5];
    for (const s of [-1, 1]) AN.forEach((a, i) => {
      const L = (i + (s > 0 ? 0 : 1)) % 2 ? A : B, dx = s * Math.sin(a), dz = Math.cos(a), hip = [s * 0.08, 0.26, 0.08], kn = [hip[0] + dx * 0.22, 0.5, hip[2] + dz * 0.22], ft = [hip[0] + dx * 0.42, 0, hip[2] + dz * 0.42];
      rod(L, hip, kn, 0.028, 0.022, 3, { color: N, color2: NUIT });
      rod(L, kn, ft, 0.024, 0.008, 3, { color: NUIT, color2: NUIT2 });
    });
    const mb = M(b, mat), mA = M(A, mat), mB = M(B, mat);
    g.add(mb, mA, mB);
    g.userData.height = 0.65;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0, k = Math.sin(f * Math.PI);
      walk(t, s, mA, mB, 14, 0.04);
      mb.position.y = Math.sin(t * 2.4) * 0.012 - k * 0.04; mb.position.z = k * 0.12; mb.rotation.x = -k * 0.25;
      mb.rotation.z = (s.stun || 0) * Math.sin(t * 30) * 0.1;
    };
  },

  ours(g, mat) { // ours empaillé dressé, coutures, gueule ouverte
    const b = geo(), F = POIL, F2 = mul(POIL, 0.5);
    for (const s of [-1, 1]) {
      b.cyl(0.11, 0.13, 0.32, 5, { x: s * 0.14, by: 0, color: F, color2: F2 });
      b.box(0.16, 0.07, 0.24, { x: s * 0.14, by: 0, z: 0.05, color: F2 });
      b.sphere(0.065, 5, 3, { x: s * 0.14, y: 1.2, z: 0, color: F });                                  // oreilles
    }
    b.cyl(0.28, 0.3, 0.3, 7, { by: 0.26, color: F, color2: F2 });
    b.cyl(0.21, 0.28, 0.32, 7, { by: 0.56, color: mul(F, 1.1), color2: F });
    b.box(0.26, 0.36, 0.04, { y: 0.52, z: 0.27, rx: -0.06, color: P.corde, color2: mul(P.corde, 0.6) }); // ventre rapiécé
    b.box(0.02, 0.4, 0.03, { y: 0.52, z: 0.295, rx: -0.06, color: ENCRE });                           // couture
    for (let i = 0; i < 5; i++) b.box(0.1, 0.018, 0.03, { y: 0.37 + i * 0.075, z: 0.3 - i * 0.004, rz: i % 2 ? 0.3 : -0.3, color: ENCRE });
    b.sphere(0.06, 4, 3, { x: 0.22, y: 0.66, z: 0.14, color: P.cire });                                // bourre qui dépasse
    b.box(0.1, 0.018, 0.03, { x: 0.2, y: 0.72, z: 0.17, rz: 0.9, color: ENCRE });
    b.sphere(0.19, 6, 4, { y: 1.03, z: 0.03, color: mul(F, 1.1), color2: F });
    b.box(0.16, 0.08, 0.16, { y: 1.05, z: 0.21, rx: -0.2, color: P.corde, color2: mul(P.corde, 0.7) });  // museau
    b.box(0.07, 0.04, 0.04, { y: 1.1, z: 0.3, color: ENCRE });
    b.box(0.13, 0.09, 0.1, { y: 0.96, z: 0.2, color: P.sang, color2: mul(P.sang, 0.5) });               // gueule
    b.box(0.14, 0.05, 0.15, { y: 0.9, z: 0.2, rx: 0.3, color: F, color2: F2 });
    for (const s of [-1, 1]) {
      rod(b, [s * 0.055, 1.01, 0.27], [s * 0.055, 0.94, 0.28], 0.022, 0, 3, { color: P.os });
      rod(b, [s * 0.05, 0.92, 0.26], [s * 0.05, 0.98, 0.25], 0.02, 0, 3, { color: P.os });
    }
    b.cyl(0.035, 0.035, 0.02, 6, { rx: H, x: 0.085, y: 1.1, z: 0.19, color: P.laiton });               // œil-bouton
    b.box(0.06, 0.015, 0.02, { x: -0.085, y: 1.1, z: 0.19, rz: 0.78, color: ENCRE });
    b.box(0.06, 0.015, 0.02, { x: -0.085, y: 1.1, z: 0.19, rz: -0.78, color: ENCRE });
    const arm = (s) => {
      const a = geo();
      a.sphere(0.11, 5, 3, { color: F });
      rod(a, [0, 0, 0], [s * 0.1, 0.1, 0.3], 0.095, 0.08, 5, { color: F, color2: F2 });
      a.sphere(0.1, 5, 3, { x: s * 0.1, y: 0.1, z: 0.32, color: F2 });
      for (const d of [-0.05, 0, 0.05]) rod(a, [s * 0.1 + d, 0.1, 0.38], [s * 0.1 + d * 1.3, 0.03, 0.5], 0.02, 0, 3, { color: P.os });
      const m = M(a, mat); m.position.set(s * 0.27, 0.78, 0.04); return m;
    };
    const mb = M(b, mat), aL = arm(1), aR = arm(-1);
    g.add(mb, aL, aR);
    g.userData.height = 1.35;
    g.userData.anim = (t, s) => {
      const f = s.fire || 0, k = Math.sin(Math.min(1, f * 1.2) * Math.PI), sw = s.moving ? Math.sin(t * 6) * 0.07 : Math.sin(t * 1.4) * 0.02;
      mb.rotation.z = sw; mb.rotation.x = k * 0.12;
      aL.rotation.x = -0.35 + Math.sin(t * 1.4) * 0.05 + k * 1.3; aR.rotation.x = -0.5 + Math.sin(t * 1.4 + 1) * 0.05 + k * 0.6;
      aL.rotation.z = sw; aR.rotation.z = sw + (s.stun || 0) * Math.sin(t * 30) * 0.1;
    };
  },

  // ═════════════ RITUELS (objets-symboles) ═════════════
  allumette(g, mat) {
    const b = geo();
    b.cyl(0.16, 0.22, 0.07, 6, { by: 0, color: P.cireOmbre, color2: mul(P.cireOmbre, 0.6) });
    rod(b, [-0.06, 0.03, 0], [0.13, 0.6, 0], 0.035, 0.03, 4, { color: P.boisClair, color2: P.bois });
    rod(b, [0.13, 0.6, 0], [0.16, 0.69, 0], 0.03, 0.03, 4, { color: ENCRE });
    b.sphere(0.065, 5, 3, { x: 0.17, y: 0.72, sy: 1.2, color: P.sang, color2: 0x3a1010 });
    const fl = flame(mat, 0.11, 0.34); fl.position.set(0.17, 0.74, 0);
    g.add(M(b, mat), fl);
    g.userData.height = 1.1;
    g.userData.anim = (t) => flick(fl, t, 1);
  },

  tonnerre(g, mat) {
    const b = geo(), N1 = 0x6a6480, N2 = 0x2a2636;
    b.sphere(0.17, 5, 3, { x: -0.16, y: 0.86, sy: 0.75, color: N1, color2: N2 });
    b.sphere(0.22, 6, 3, { x: 0.04, y: 0.92, sy: 0.8, color: mul(N1, 1.15), color2: N2 });
    b.sphere(0.15, 5, 3, { x: 0.24, y: 0.85, sy: 0.75, color: N1, color2: N2 });
    b.cyl(0.15, 0.2, 0.1, 5, { by: 0, color: P.roche, color2: mul(P.roche, 0.5) });
    b.box(0.1, 0.07, 0.1, { x: 0.18, y: 0.03, z: 0.1, ry: 0.5, color: P.roche });
    const z = geo(), J = 0xfff2a8, pts = [[0.04, 0.8, 0], [-0.13, 0.5, 0.02], [0.07, 0.47, 0], [-0.04, 0.1, 0.02]], rr = [0.06, 0.05, 0.05, 0];
    rod(z, pts[0], pts[1], 0.03, rr[1], 4, { color: J, glow: 1, jitter: 0 });
    rod(z, pts[1], pts[2], rr[1], rr[2], 4, { color: P.blanc, glow: 1, jitter: 0 });
    rod(z, pts[2], pts[3], rr[2], 0, 4, { color: J, glow: 1, jitter: 0 });
    for (let i = 0; i < 4; i++) { const a = i * H + 0.5; rod(z, [-0.04, 0.11, 0.02], [-0.04 + Math.sin(a) * 0.16, 0.17 + (i % 2) * 0.06, 0.02 + Math.cos(a) * 0.16], 0.018, 0, 3, { color: P.flamme, glow: 1 }, true); }
    const mz = M(z, mat);
    g.add(M(b, mat), mz);
    g.userData.height = 1.1;
    g.userData.anim = (t) => { const k = (t * 1.1) % 1; mz.visible = k < 0.75 || Math.sin(t * 40) > 0; mz.scale.x = mz.scale.z = 1 + Math.sin(t * 37) * 0.12; };
  },

  couteau(g, mat) {
    const b = geo();
    b.cyl(0.28, 0.3, 0.3, 8, { by: 0, color: P.bois, color2: P.boisSombre });
    b.cyl(0.26, 0.26, 0.012, 8, { y: 0.303, color: P.boisClair });
    b.cyl(0.14, 0.14, 0.012, 8, { y: 0.306, color: mul(P.boisClair, 0.8) });
    prism(b, blob(6, 0.09, 3, 0.3, 0.08, 0.06), 0.31, 0.316, { color: P.sang, noBottom: true });      // sang
    b.box(0.05, 0.16, 0.02, { x: 0.1, y: 0.23, z: 0.285, color: P.sang });
    const d = [-0.3, 0.954], at = (k, n = 0) => [0.03 + d[0] * k + d[1] * n, 0.26 + d[1] * k - d[0] * n, 0];
    rod(b, at(0), at(0.2), 0.05, 0.075, 4, { color: P.sang, color2: 0x4a1010, sz: 0.25 });             // lame tachée
    rod(b, at(0.2), at(0.42), 0.075, 0.07, 4, { color: FERC, color2: mul(FERC, 0.75), sz: 0.25 });
    rod(b, at(0.42, -0.13), at(0.42, 0.13), 0.025, 0.025, 4, { color: P.laiton });                     // garde
    rod(b, at(0.43), at(0.62), 0.035, 0.03, 5, { color: P.cuir, color2: mul(P.cuir, 0.6) });
    rod(b, at(0.5), at(0.53), 0.04, 0.04, 5, { color: P.corde });
    b.sphere(0.05, 5, 3, { x: at(0.65)[0], y: at(0.65)[1], color: P.os });
    g.add(M(b, mat));
    g.userData.height = 0.95;
  },

  colle(g, mat) {
    const b = geo();
    b.cyl(0.19, 0.19, 0.045, 8, { by: 0, x: -0.08, color: P.bois, color2: P.boisSombre });             // bobine
    b.cyl(0.13, 0.14, 0.3, 8, { by: 0.045, x: -0.08, color: 0x9a2f2a, color2: mul(P.tissu, 0.7) });
    for (const y of [0.12, 0.2, 0.28]) b.cyl(0.145, 0.145, 0.012, 8, { y, x: -0.08, color: mul(P.tissu, 0.6) });
    b.cyl(0.19, 0.19, 0.045, 8, { by: 0.345, x: -0.08, color: P.boisClair, color2: P.bois });
    b.cyl(0.04, 0.04, 0.01, 6, { y: 0.395, x: -0.08, color: ENCRE });
    rod(b, [-0.34, 0.12, 0.16], [0.14, 0.74, 0.02], 0, 0.035, 4, { color: P.os, color2: P.cireOmbre }); // aiguille d'os
    rod(b, [0.14, 0.74, 0.02], [0.17, 0.78, 0.01], 0.035, 0.015, 4, { color: P.os });
    b.box(0.02, 0.07, 0.05, { x: 0.115, y: 0.7, z: 0.02, rz: -0.66, color: ENCRE });                   // chas
    rod(b, [0.12, 0.7, 0.03], [0.22, 0.5, 0.06], 0.012, 0.012, 3, { color: 0x9a2f2a }, true);            // fil
    rod(b, [0.22, 0.5, 0.06], [0.06, 0.3, 0.1], 0.012, 0.012, 3, { color: 0x9a2f2a }, true);
    b.cyl(0.09, 0.11, 0.17, 6, { by: 0, x: 0.24, z: 0.14, color: P.laiton, color2: mul(P.laiton, 0.5) }); // pot de colle
    b.cyl(0.085, 0.085, 0.03, 6, { y: 0.18, x: 0.24, z: 0.14, color: 0xe0a848, glow: 0.35 });
    rod(b, [0.3, 0.17, 0.2], [0.31, 0.04, 0.22], 0.03, 0, 4, { color: 0xe0a848, glow: 0.3 });
    rod(b, [0.24, 0.16, 0.14], [0.34, 0.4, 0.06], 0.016, 0.016, 3, { color: P.boisClair });
    g.add(M(b, mat));
    g.userData.height = 0.85;
  },

  pacte(g, mat) {
    const b = geo(), th = 0.95, s = Math.sin(th), c = Math.cos(th), ctr = [0.04, 0.28, 0.06];
    const on = (d, x = 0, n = 0.012) => ({ x: ctr[0] + x, y: ctr[1] - s * d + c * n, z: ctr[2] + c * d + s * n, rx: th }); // d : vers le bas de la feuille
    b.box(0.42, 0.016, 0.6, { ...on(0, 0, 0), color: P.cire, color2: P.cireOmbre });
    for (const d of [-0.3, 0.3]) { const o = on(d, 0, 0.02); rod(b, [ctr[0] - 0.23, o.y, o.z], [ctr[0] + 0.23, o.y, o.z], 0.04, 0.04, 5, { color: P.cireOmbre, color2: mul(P.cireOmbre, 0.7) }); }
    [-0.2, -0.13, -0.06, 0.01].forEach((d, i) => b.box(i === 3 ? 0.18 : 0.3, 0.006, 0.022, { ...on(d, i === 3 ? -0.06 : 0), color: 0x3a2a1c }));
    b.box(0.16, 0.006, 0.03, { ...on(0.12, -0.08), rz: 0.2, color: P.sang });                          // signature de sang
    b.cyl(0.075, 0.08, 0.03, 7, { ...on(0.17, 0.11, 0.02), color: 0xb8281e, color2: P.sang });         // sceau de cire
    b.cyl(0.04, 0.04, 0.012, 5, { ...on(0.17, 0.11, 0.04), color: P.sang });
    poly(b, [[0.13, on(0.2).y, on(0.2).z + 0.02], [0.19, on(0.2).y, on(0.2).z + 0.02], [0.22, 0.02, 0.34], [0.14, 0.03, 0.36]], { color: P.tissu });
    b.box(0.08, 0.5, 0.06, { x: 0.04, y: 0.2, z: -0.16, rx: -0.35, color: P.boisSombre });             // béquille
    b.cyl(0.065, 0.075, 0.56, 6, { by: 0, x: -0.2, z: -0.2, color: P.cire, color2: P.cireOmbre });     // bougie
    b.cyl(0.09, 0.11, 0.04, 6, { by: 0, x: -0.2, z: -0.2, color: P.cireOmbre });
    for (const [x, z, l] of [[-0.14, -0.2, 0.2], [-0.2, -0.13, 0.3], [-0.26, -0.18, 0.14]]) rod(b, [x, 0.56, z], [x, 0.56 - l, z], 0.03, 0, 4, { color: P.cire });
    b.sphere(0.05, 4, 2, { ...on(-0.2, -0.14, 0.02), sy: 0.4, color: P.cire });                        // cire tombée
    b.sphere(0.035, 4, 2, { ...on(-0.1, -0.17, 0.02), sy: 0.4, color: P.cire });
    rod(b, [-0.2, 0.56, -0.2], [-0.2, 0.61, -0.2], 0.01, 0.01, 3, { color: ENCRE }, true);
    const fl = flame(mat, 0.045, 0.15); fl.position.set(-0.2, 0.6, -0.2);
    g.add(M(b, mat), fl);
    g.userData.height = 0.8;
    g.userData.anim = (t) => flick(fl, t, 1);
  },

  cloche(g, mat) {
    const b = geo();
    for (const s of [-1, 1]) {
      rod(b, [s * 0.3, 0, 0], [s * 0.26, 0.84, 0], 0.04, 0.035, 4, { color: P.bois, color2: P.boisSombre });
      b.box(0.1, 0.05, 0.36, { x: s * 0.3, by: 0, color: P.boisSombre });
      rod(b, [s * 0.29, 0.25, 0], [s * 0.3, 0.03, 0.15], 0.02, 0.02, 3, { color: P.boisSombre }, true);
      rod(b, [s * 0.29, 0.25, 0], [s * 0.3, 0.03, -0.15], 0.02, 0.02, 3, { color: P.boisSombre }, true);
    }
    rod(b, [-0.36, 0.84, 0], [0.36, 0.84, 0], 0.045, 0.045, 4, { color: P.boisClair, color2: P.bois });
    const c = geo(), r8 = Math.PI / 8, B1 = BRONZE, B2 = mul(BRONZE, 0.5);
    rod(c, [0, 0, 0], [0, -0.1, 0], 0.025, 0.025, 4, { color: P.ferSombre });
    c.cyl(0.07, 0.12, 0.07, 8, { y: -0.13, ry: r8, color: mul(B1, 1.2) });
    c.cyl(0.12, 0.18, 0.22, 8, { y: -0.275, ry: r8, color: mul(B1, 1.15), color2: B1 });
    c.cyl(0.18, 0.25, 0.1, 8, { y: -0.435, ry: r8, color: B1, color2: B2 });
    c.cyl(0.26, 0.26, 0.025, 8, { y: -0.49, ry: r8, color: P.laiton });
    const K = [[0.0, -0.5, 0.245], [0.04, -0.42, 0.215], [-0.01, -0.36, 0.185], [0.03, -0.27, 0.155], [0.0, -0.2, 0.135]]; // fêlure
    for (let i = 0; i < 4; i++) rod(c, K[i], K[i + 1], 0.022 - i * 0.004, 0.018 - i * 0.004, 3, { color: 0x0e0a08 });
    rod(c, [0, -0.3, 0], [0, -0.52, 0], 0.014, 0.014, 3, { color: P.ferSombre }, true);
    c.sphere(0.045, 4, 2, { y: -0.54, color: P.ferSombre });
    const mc = M(c, mat); mc.position.y = 0.82;
    g.add(M(b, mat), mc);
    g.userData.height = 0.95;
    g.userData.anim = (t, s) => { mc.rotation.z = Math.sin(t * 2.3) * (0.13 + (s.fire || 0) * 0.3); };
  },

  poudre(g, mat) {
    const b = geo();
    b.cyl(0.21, 0.17, 0.2, 8, { by: 0, x: -0.06, color: P.bois, color2: P.boisSombre });               // barillet
    b.cyl(0.17, 0.21, 0.2, 8, { by: 0.2, x: -0.06, color: P.boisClair, color2: P.bois });
    for (const [y, r] of [[0.04, 0.185], [0.2, 0.218], [0.36, 0.185]]) b.cyl(r, r, 0.03, 8, { y, x: -0.06, color: P.ferSombre });
    b.cyl(0.15, 0.15, 0.012, 8, { y: 0.404, x: -0.06, color: mul(P.boisClair, 0.8) });
    b.cone(0.07, 0.05, 6, { by: 0.41, x: -0.06, color: 0x1a181c });
    const F = [[-0.06, 0.42, 0], [-0.02, 0.56, 0.0], [0.08, 0.63, 0.02], [0.17, 0.6, 0.03]];             // mèche
    for (let i = 0; i < 3; i++) rod(b, F[i], F[i + 1], 0.016, 0.016, 3, { color: P.corde }, true);
    const HN = [[0.16, 0.03, 0.22], [0.27, 0.14, 0.16], [0.31, 0.3, 0.06], [0.28, 0.44, -0.02]], HR = [0.075, 0.06, 0.04, 0.012]; // corne à poudre
    for (let i = 0; i < 3; i++) rod(b, HN[i], HN[i + 1], HR[i], HR[i + 1], 5, { color: i ? P.os : P.laiton, color2: i ? P.cireOmbre : mul(P.laiton, 0.6) });
    b.cone(0.11, 0.05, 6, { by: 0, x: 0.06, z: 0.3, color: 0x1a181c });
    const sp = geo();
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5; rod(sp, [0, 0, 0], [Math.sin(a) * 0.1, Math.cos(a) * 0.1, (i % 2 - 0.5) * 0.1], 0.02, 0, 3, { color: i % 2 ? P.flamme : P.blanc, glow: 1 }, true); }
    sp.sphere(0.04, 4, 2, { color: P.blanc, glow: 1 });
    const ms = M(sp, mat); ms.position.set(0.18, 0.6, 0.03);
    g.add(M(b, mat), ms);
    g.userData.height = 0.8;
    g.userData.anim = (t) => { ms.rotation.z = Math.floor(t * 12) * 1.3; ms.rotation.y = t * 5; ms.scale.setScalar(0.75 + Math.abs(Math.sin(t * 21)) * 0.5); };
  },

  recel(g, mat) {
    const b = geo(), J = P.corde, J2 = mul(P.corde, 0.5);
    b.sphere(0.3, 7, 4, { y: 0.22, sy: 0.78, color: J, color2: J2 });
    b.cyl(0.2, 0.25, 0.14, 7, { by: 0.36, color: mul(J, 1.1), color2: J });
    b.cyl(0.24, 0.2, 0.05, 7, { by: 0.5, color: mul(J, 1.15) });                                       // bord roulé
    b.cyl(0.19, 0.19, 0.01, 7, { y: 0.552, color: 0x1a1410 });
    b.box(0.14, 0.12, 0.03, { x: -0.1, y: 0.22, z: 0.27, rx: -0.15, rz: 0.2, color: P.tissu });          // rapiéçage
    rod(b, [0.2, 0.4, 0.14], [0.3, 0.2, 0.2], 0.014, 0.014, 3, { color: P.boisSombre }, true);
    const A = P.acierClair, A2 = P.acier;                                                             // ferraille froide
    rod(b, [-0.08, 0.5, -0.02], [-0.2, 0.86, -0.08], 0.05, 0, 3, { color: A, color2: A2 });
    b.box(0.16, 0.2, 0.03, { x: 0.02, y: 0.66, z: -0.08, rz: -0.3, rx: -0.2, color: A2, color2: P.acierSombre });
    b.cyl(0.08, 0.08, 0.03, 6, { x: -0.1, y: 0.6, z: 0.1, rx: 1.0, rz: 0.4, color: A });
    rod(b, [0.1, 0.5, -0.06], [0.24, 0.74, -0.1], 0.025, 0.02, 4, { color: P.acierSombre });
    b.box(0.1, 0.03, 0.08, { x: 0.3, y: 0.02, z: 0.26, ry: 0.5, color: A });
    rod(b, [-0.3, 0.02, 0.24], [-0.22, 0.02, 0.36], 0.025, 0, 3, { color: A2 });
    rod(b, [0.1, 0.56, 0.1], [0.12, 0.6, 0.17], 0.1, 0.095, 6, { color: P.cable });                    // œil de machine
    rod(b, [0.06, 0.52, 0.02], [-0.02, 0.5, -0.04], 0.02, 0.02, 3, { color: P.cable }, true);
    const e = geo(); e.sphere(0.075, 6, 4, { color: P.oeil, glow: 1, jitter: 0.02 }); e.sphere(0.035, 4, 2, { z: 0.055, y: 0.01, color: 0xffb0a0, glow: 1 });
    const me = M(e, mat); me.position.set(0.125, 0.61, 0.19);
    g.add(M(b, mat), me);
    g.userData.height = 0.9;
    g.userData.anim = (t) => { me.scale.setScalar((t * 0.7) % 1 > 0.9 ? 0.5 : 1 + Math.sin(t * 6) * 0.06); };
  },

  maree(g, mat) {
    const b = geo(), T = mix(P.cuivre, P.terre, 0.25), T2 = mul(T, 0.5), ox = -0.14;
    const J = [[-0.34, 0.2, -0.04], [-0.24, 0.21, -0.03], [-0.04, 0.2, 0.0], [0.1, 0.17, 0.03], [0.18, 0.15, 0.045], [0.21, 0.145, 0.05]], JR = [0.09, 0.2, 0.21, 0.1, 0.085, 0.12];
    for (let i = 0; i < 5; i++) rod(b, J[i], J[i + 1], JR[i], JR[i + 1], 7, { x: ox, color: i === 1 ? mul(T, 1.1) : T, color2: T2 });
    rod(b, [-0.12, 0.2, -0.01], [-0.08, 0.2, -0.005], 0.214, 0.214, 7, { x: ox, color: P.boisSombre });  // bande peinte
    rod(b, [0.205, 0.146, 0.049], [0.215, 0.145, 0.051], 0.09, 0.09, 7, { x: ox, color: 0x0c0a10 });
    rod(b, [0.0, 0.38, 0.01], [0.12, 0.34, 0.03], 0.022, 0.022, 3, { x: ox, color: T2 });                // anse
    rod(b, [0.12, 0.34, 0.03], [0.14, 0.25, 0.035], 0.022, 0.022, 3, { x: ox, color: T2 });
    rod(b, [0.2, 0.11, 0.05], [0.33, 0.02, 0.09], 0.075, 0.1, 5, { x: ox, color: 0x1a1624, color2: 0x0c0a10 }); // filet d'huile
    prism(b, blob(9, 0.3, 2.2, 0.2, 0.26, 0.16, 1.15, 0.9), 0.004, 0.012, { color: VIOLET, color2: 0x2a2440, noBottom: true });
    prism(b, blob(9, 0.25, 2.2, 0.22, 0.26, 0.16, 1.15, 0.9), 0.012, 0.018, { color: 0x1a1624, noBottom: true });
    prism(b, blob(5, 0.08, 1, 0.2, -0.1, 0.36), 0.004, 0.014, { color: 0x2a2440, noBottom: true });
    const r = geo();
    prism(r, [[0.24, 0.24], [0.4, 0.17], [0.42, 0.2], [0.27, 0.28]], 0.019, 0.023, { color: 0xc8baf0, glow: 0.9, noBottom: true });
    const mr = M(r, mat);
    g.add(M(b, mat), mr);
    g.userData.height = 0.5;
    g.userData.anim = (t) => { mr.position.x = Math.sin(t * 0.9) * 0.03; mr.scale.setScalar(1 + Math.sin(t * 1.7) * 0.06); };
  },

  blizzard(g, mat) {
    const b = geo();
    b.cyl(0.23, 0.25, 0.05, 8, { by: 0, color: P.bois, color2: P.boisSombre });
    b.sphere(0.19, 6, 3, { y: 0.06, sy: 0.55, color: P.neige, color2: mul(P.neige, 0.6) });
    b.box(0.11, 0.08, 0.09, { x: -0.03, y: 0.17, color: P.boisSombre });                               // petite cabane
    b.cyl(0.1, 0.1, 0.1, 3, { rx: H, ry: Math.PI, sz: 0.6, x: -0.03, y: 0.235, color: P.neige });
    b.box(0.03, 0.035, 0.01, { x: -0.03, y: 0.17, z: 0.047, color: P.flamme, glow: 1 });
    b.cone(0.045, 0.16, 4, { by: 0.12, x: 0.1, z: -0.03, color: P.sapin, color2: mul(P.sapin, 0.6) });
    b.cyl(0.15, 0.15, 0.06, 8, { by: 0.66, color: P.laiton, color2: mul(P.laiton, 0.55) });            // couvercle
    b.cyl(0.05, 0.07, 0.04, 6, { by: 0.72, color: P.ferSombre });
    const f = geo();
    for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.05 + (i * 37 % 11) / 11 * 0.11, s = i % 3 ? 0.028 : 0.04; f.box(s, s, s, { x: Math.sin(a) * r, y: 0.2 + (i * 53 % 14) / 14 * 0.42, z: Math.cos(a) * r, ry: a, rx: a, color: i % 2 ? P.foudre : P.blanc, glow: 1 }); }
    const mf = M(f, mat);
    const gm = psxMaterial({ map: TEX.grain(), blend: 'door', opacity: 0.42 });
    const v = geo();
    v.cyl(0.21, 0.21, 0.5, 8, { by: 0.05, color: P.givre, color2: mul(P.givre, 0.55), glow: 0.35 });
    v.cyl(0.15, 0.21, 0.11, 8, { by: 0.55, color: P.foudre, color2: P.givre, glow: 0.35 });
    g.add(M(b, mat), mf, M(v, gm));
    g.userData.mats.push(gm);
    g.userData.height = 0.85;
    g.userData.anim = (t) => { mf.rotation.y = t * 2.6; mf.position.y = Math.sin(t * 3.1) * 0.025; mf.rotation.z = Math.sin(t * 1.7) * 0.08; };
  },

  signal(g, mat) {
    const b = geo(), zf = 0.125;
    b.box(0.52, 0.3, 0.25, { by: 0.04, color: P.bois, color2: P.boisSombre });
    b.cyl(0.26, 0.26, 0.25, 8, { rx: H, ry: Math.PI / 8, y: 0.34, color: P.boisClair, color2: P.bois });  // dessus en arche
    for (const s of [-1, 1]) { b.box(0.08, 0.04, 0.2, { x: s * 0.2, by: 0, color: P.boisSombre }); b.cyl(0.04, 0.04, 0.03, 6, { rx: H, x: s * 0.17, y: 0.11, z: zf + 0.01, color: P.laiton }); }
    b.cyl(0.17, 0.17, 0.02, 8, { rx: H, ry: Math.PI / 8, y: 0.39, z: zf, color: 0x3a2a1c });           // toile du haut-parleur
    for (const x of [-0.08, 0, 0.08]) b.box(0.025, 0.28 - Math.abs(x) * 0.8, 0.02, { x, y: 0.39, z: zf + 0.012, color: P.bois });
    b.box(0.22, 0.09, 0.02, { y: 0.2, z: zf, color: P.flamme, color2: P.braise, glow: 1, jitter: 0.02 }); // cadran
    b.box(0.26, 0.02, 0.025, { y: 0.25, z: zf, color: P.laiton }); b.box(0.26, 0.02, 0.025, { y: 0.15, z: zf, color: P.laiton });
    for (const s of [-1, 1]) {                                                                         // lampes
      b.cyl(0.04, 0.045, 0.04, 5, { x: s * 0.1 - 0.06, by: 0.55, z: -0.04, color: P.laiton });
      b.cyl(0.03, 0.04, 0.12, 5, { x: s * 0.1 - 0.06, by: 0.56, z: -0.04, color: P.flamme, color2: P.braise, glow: 0.9 });
    }
    rod(b, [0.2, 0.44, -0.06], [0.36, 1.02, -0.06], 0.014, 0.01, 3, { color: P.fer }, true);            // antenne
    b.sphere(0.03, 4, 2, { x: 0.36, y: 1.03, z: -0.06, color: P.laiton });
    const n = geo(); n.box(0.014, 0.075, 0.01, { y: 0.03, color: ENCRE });
    const mn = M(n, mat); mn.position.set(0, 0.165, zf + 0.012);
    g.add(M(b, mat), mn);
    g.userData.height = 1.1;
    g.userData.anim = (t) => { mn.rotation.z = Math.sin(t * 0.9) * 0.9 + Math.sin(t * 13) * 0.05; };
  },

  minuit(g, mat) {
    const b = geo(), zf = 0.105;
    b.box(0.44, 0.06, 0.28, { by: 0, color: P.boisSombre });
    b.box(0.36, 0.66, 0.2, { by: 0.06, color: P.bois, color2: P.boisSombre });
    b.box(0.44, 0.04, 0.26, { by: 0.72, color: P.boisClair });
    b.cyl(0.25, 0.25, 0.24, 3, { rx: H, ry: Math.PI, sz: 0.62, y: 0.835, color: P.bois, color2: P.boisSombre }); // fronton
    b.cyl(0.03, 0.03, 0.08, 5, { by: 0.97, color: P.laiton });
    b.cyl(0.155, 0.155, 0.02, 8, { rx: H, ry: Math.PI / 8, y: 0.53, z: zf, color: P.laiton, color2: mul(P.laiton, 0.6) });
    b.cyl(0.13, 0.13, 0.02, 8, { rx: H, ry: Math.PI / 8, y: 0.53, z: zf + 0.008, color: P.blanc, color2: P.cire, glow: 0.7 }); // cadran pâle
    for (let i = 0; i < 4; i++) { const a = i * H; b.box(0.02, 0.03, 0.01, { x: Math.sin(a) * 0.105, y: 0.53 + Math.cos(a) * 0.105, z: zf + 0.02, rz: -a, color: ENCRE }); }
    b.box(0.018, 0.115, 0.012, { y: 0.585, z: zf + 0.022, color: 0x0a0808 });                          // deux aiguilles vers le haut
    b.box(0.036, 0.075, 0.012, { y: 0.562, z: zf + 0.02, color: 0x2a1610 });
    b.cyl(0.02, 0.02, 0.02, 5, { rx: H, y: 0.53, z: zf + 0.024, color: P.laiton });
    b.box(0.2, 0.24, 0.01, { y: 0.22, z: zf - 0.003, color: 0x120e0c });                               // fenêtre du balancier
    const p = geo();
    rod(p, [0, 0, 0], [0, -0.17, 0], 0.012, 0.012, 3, { color: P.laiton }, true);
    p.cyl(0.05, 0.05, 0.015, 7, { rx: H, y: -0.18, color: P.laiton, color2: mul(P.laiton, 0.6) });
    const mp = M(p, mat); mp.position.set(0, 0.34, zf + 0.012);
    g.add(M(b, mat), mp);
    g.userData.height = 1.05;
    g.userData.anim = (t) => { mp.rotation.z = Math.sin(t * 3.2) * 0.4; };
  },

  coeur(g, mat) { // cœur de séraphe : noyau cyan dans une cage de laiton
    const b = geo();
    b.cyl(0.13, 0.19, 0.06, 6, { by: 0, color: P.boisSombre });
    rod(b, [0, 0.06, 0], [0, 0.26, 0], 0.03, 0.02, 4, { color: P.laiton, color2: mul(P.laiton, 0.5) });
    for (let i = 0; i < 3; i++) { const a = i * TAU / 3; rod(b, [0, 0.22, 0], [Math.sin(a) * 0.14, 0.32, Math.cos(a) * 0.14], 0.018, 0.012, 3, { color: P.laiton }, true); }
    const c = geo(), L = P.laiton;
    c.torus(0.24, 0.02, 3, 10, { color: L });
    c.torus(0.24, 0.02, 3, 10, { ry: H, color: mul(L, 0.8) });
    c.torus(0.24, 0.02, 3, 10, { rx: H, color: mul(L, 1.1) });
    c.cyl(0.05, 0.07, 0.05, 5, { y: 0.25, color: L }); c.cyl(0.07, 0.05, 0.05, 5, { y: -0.25, color: mul(L, 0.6) });
    rod(c, [0.05, 0.08, 0], [0.1, 0.3, 0.03], 0.035, 0.03, 4, { color: P.acier, color2: P.acierSombre });  // aortes d'acier
    rod(c, [-0.04, 0.08, 0.02], [-0.13, 0.27, -0.02], 0.03, 0.025, 4, { color: P.acierSombre });
    rod(c, [0, -0.1, 0], [0.04, -0.24, 0.02], 0.02, 0.02, 3, { color: P.cable }, true);
    const k = geo();
    k.sphere(0.11, 5, 3, { x: -0.035, y: 0.02, color: P.holo, glow: 1, jitter: 0.1 });
    k.sphere(0.095, 5, 3, { x: 0.05, y: -0.02, z: 0.02, color: mix(P.holo, P.blanc, 0.35), glow: 1, jitter: 0.1 });
    k.sphere(0.05, 4, 2, { y: -0.11, color: P.holo, glow: 1 });
    const mc = M(c, mat), mk = M(k, mat), root = new THREE.Group();
    root.add(mc, mk); root.position.y = 0.58; g.add(M(b, mat), root);
    g.userData.height = 0.95;
    g.userData.anim = (t) => {
      const bt = Math.pow(Math.max(0, Math.sin(t * 5)), 6) * 0.22 + Math.pow(Math.max(0, Math.sin(t * 5 - 0.9)), 6) * 0.12;
      mk.scale.setScalar(1 + bt); mc.rotation.y = t * 0.6; root.position.y = 0.58 + Math.sin(t * 1.5) * 0.02;
    };
  },
};

export const CARD_MODEL_IDS = Object.keys(BUILD);

/** Construit le modèle d'une carte ; null si l'id est inconnu. */
export function buildCardModel(id, phase = Math.random() * 10) {
  const f = BUILD[id];
  if (!f) return null;
  const g = new THREE.Group();
  g.name = id;
  const mat = psxMaterial({ map: TEX.grain() });
  g.userData.mats = [mat];
  g.userData.height = 0.8;
  f(g, mat);
  const an = g.userData.anim, ph = +phase || 0;
  if (an) { g.userData.anim = (t = 0, s, dt = 0.016) => an(t + ph, s || S0, dt); g.userData.anim(0, S0, 0); }
  return g;
}
