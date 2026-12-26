// La cabane (décor) et l'hôte : « le Cirier ».
// Repère : 1 unité ≈ 10 cm, dessus de table à y=0, table 13×16 centrée à l'origine, joueur côté +Z, hôte côté -Z.
// La zone x∈[-3.7,3.7], z∈[-4.7,4.7] du plateau reste vide (maquette).
// Lumières réservées (setLight) : 0 = bougie, 1 = regard de l'hôte, 2 = fenêtre (lune + éclairs). 3,4,5 : libres pour le jeu.
//
// createCabin() → { group, update(t, dt), candle, host, shake(k), flashWindow(i, couleur), setSecret(id, état), hotspots,
//                   setLoot(x), ringBell() }
//   candle : { position (sommet de la flamme, monde), setLevel(0..1), setLit(bool, instant?), flare(x) }
//   host   : { group, headPos, cardPos, lookAt(x,y,z), setMood(m), talk(on), gesture(nom) → durée (s), eyes(0..1),
//              reveal(0..1), visible(bool), lean(0..1) }
//   Bonus hors contrat : host.lean(x) = posture penchée persistante (à ~1 les braises entrent dans le cadre de la caméra
//   de jeu) ; host.cardPos = position monde de la carte tendue pendant « donner » ; setLoot(x) = remplissage du sac
//   (0 = pas de sac) ; ringBell() = la clochette de table tinte.
// applyCabinAtmosphere() règle l'ambiante et le brouillard (à appeler par le jeu ; createCabin ne le fait pas).
import { THREE, psxMaterial, G, setLight } from './psx.js';
import { geo } from './geo.js';
import { TEX } from './textures.js';
import { PAL } from './palette.js';
import { CTEX } from './cabin_tex.js';

const PI = Math.PI;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const UP = V3(0, 1, 0), FWD = V3(0, 0, 1);
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();
const _a = V3(), _b = V3(), _d = V3(), _p = V3();
const addCol = (c, o, k) => { c.r += o.r * k; c.g += o.g * k; c.b += o.b * k; return c; };

/** Ambiance de la cabane : ambiante très sombre un peu violette, brouillard presque noir. */
export function applyCabinAtmosphere() {
  G.uAmbient.value.setRGB(0.062, 0.05, 0.085);
  G.uFogColor.value.set(0x040308);
  G.uFogNear.value = 22;
  G.uFogFar.value = 60;
  G.uDirCol.value.setRGB(0, 0, 0);
}

/** boîte allant de A à B : w = largeur horizontale, h = épaisseur « verticale » */
function seg(b, A, B, w, h, o = {}) {
  _a.set(A[0], A[1], A[2]); _b.set(B[0], B[1], B[2]); _d.subVectors(_b, _a);
  const len = _d.length();
  _m.lookAt(_b, _a, Math.abs(_d.y) > 0.97 * len ? FWD : UP);
  _e.setFromRotationMatrix(_m, 'XYZ');
  return b.box(w, h, len, { x: (A[0] + B[0]) / 2, y: (A[1] + B[1]) / 2, z: (A[2] + B[2]) / 2, rx: _e.x, ry: _e.y, rz: _e.z, ...o });
}
/** quad vertical (face +Z) avec sous-rectangle d'UV [u0,v0,u1,v1] */
function gq(b, w, h, o = {}, uv = null) {
  const g = new THREE.PlaneGeometry(w, h);
  if (uv) { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, lerp(uv[0], uv[2], u.getX(i)), lerp(uv[1], uv[3], u.getY(i))); }
  return b.add(g, o);
}
const MID = [0.46, 0.46, 0.54, 0.54]; // centre blanc de TEX.glow
/** quad en forme de larme pour les flammes */
function flameQuad(b, w, h, o) {
  const g = new THREE.PlaneGeometry(w, h, 2, 3), P = g.attributes.position, k = [0.12, 0.72, 1, 0.5];
  for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) * k[Math.floor(i / 3)]);
  return b.add(g, o);
}
function flameGeo() {
  const b = geo();
  for (const ry of [0, PI / 2]) {
    flameQuad(b, 0.84, 1.36, { y: 0.56, ry, color: 0xff5a14, color2: 0xffb040, jitter: 0 });
    flameQuad(b, 0.46, 0.84, { y: 0.4, ry, color: 0xfff0b0, color2: 0xffe090, jitter: 0 });
  }
  return b.build();
}
function bellGeo() {
  const b = geo(), LA = PAL.laiton, LA2 = 0x6a5220;
  b.cyl(0.2, 0.55, 0.62, 8, { by: 0.03, color: LA, color2: LA2 });
  b.cyl(0.63, 0.6, 0.08, 8, { by: 0, color: 0xd8b050 });
  b.cyl(0.1, 0.2, 0.12, 6, { by: 0.65, color: LA2 });
  b.cyl(0.09, 0.07, 0.75, 5, { by: 0.75, color: PAL.bois, color2: PAL.boisSombre });
  b.sphere(0.14, 5, 3, { y: 1.55, color: PAL.bois });
  return b.build();
}
function billboard(renderer, scene, camera) {
  this.parent.getWorldQuaternion(_q).invert();
  this.quaternion.copy(_q).multiply(camera.quaternion);
  this.updateMatrix();
  this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
}

// Humeurs de l'hôte : braises (couleur, intensité, taille, vacillement) + posture
const MOODS = {
  calme: { eye: 0xff7a1a, int: 0.9, size: 1.0, flick: 0.12, lean: 0, roll: 0.05, pitch: 0, breath: 1, shrug: 0, drum: 0, trem: 0 },
  amuse: { eye: 0xffa22e, int: 1.1, size: 1.1, flick: 0.22, lean: -0.05, roll: 0.24, pitch: -0.06, breath: 1.5, shrug: 0.1, drum: 0.5, trem: 0 },
  colere: { eye: 0xff2410, int: 1.7, size: 1.4, flick: 0.45, lean: 0.14, roll: 0, pitch: 0.12, breath: 2.1, shrug: 0.45, drum: 0, trem: 1 },
  avide: { eye: 0xffc23a, int: 1.4, size: 1.28, flick: 0.28, lean: 0.11, roll: -0.12, pitch: 0.04, breath: 1.4, shrug: 0.15, drum: 1, trem: 0 },
  grave: { eye: 0xb8300e, int: 0.6, size: 0.8, flick: 0.05, lean: 0.03, roll: 0, pitch: 0.2, breath: 0.6, shrug: -0.1, drum: 0, trem: 0 },
};

// Pose des bras : [poignet droit x,y,z, tangage, lacet, roulis | gauche idem | penché, hochement, lacet tête]
const REST = [-3.1, 0.5, -7.7, 0, 0.35, 0, 3.1, 0.5, -7.7, 0, -0.35, 0, 0, 0, 0];
const K = (t, o = {}, ease) => {
  const p = REST.slice();
  if (o.r) o.r.forEach((v, i) => { p[i] = v; });
  if (o.l) o.l.forEach((v, i) => { p[6 + i] = v; });
  if (o.lean !== undefined) p[12] = o.lean;
  if (o.nod !== undefined) p[13] = o.nod;
  return { t, p, ease };
};
const GESTURES = {
  donner: { dur: 2.5, keys: [
    K(0.42, { r: [-5.6, 1.3, -9.6, 0.1, 0, 0], lean: 0.02 }),
    K(0.6, { r: [-5.6, 0.92, -9.7, 0.05, 0, 0], lean: 0.02 }),
    K(1.3, { r: [-1.9, 3.2, -5.3, 0.36, 0.2, 0], lean: 0.3, nod: 0.05 }),
    K(1.85, { r: [-1.8, 3.1, -5.0, 0.42, 0.2, 0], lean: 0.33, nod: 0.05 }),
  ] },
  pointer: { dur: 2.0, keys: [
    K(0.5, { r: [-1.7, 3.2, -6.0, 0.55, 0.3, 0], lean: 0.15, nod: 0.12 }),
    K(1.4, { r: [-1.6, 3.0, -5.7, 0.6, 0.3, 0], lean: 0.17, nod: 0.12 }),
  ] },
  frapper: { dur: 1.5, keys: [
    K(0.28, { r: [-2.7, 3.9, -7.5, -0.6, 0.2, 0], lean: -0.07, nod: -0.1 }),
    K(0.4, { r: [-2.6, 0.5, -6.7, 0.04, 0.2, 0], lean: 0.13, nod: 0.1 }, (x) => x * x * x),
    K(0.95, { r: [-2.6, 0.5, -6.7, 0, 0.2, 0], lean: 0.11, nod: 0.08 }),
  ], events: [[0.4, 'impact']] },
  prendre: { dur: 2.2, keys: [
    K(0.5, { l: [5.3, 2.0, -3.7, 0.5, 0, 0], lean: 0.28 }),
    K(0.72, { l: [5.3, 1.75, -3.5, 0.55, 0, 0], lean: 0.3 }),
    K(1.5, { l: [5.0, 1.75, -8.7, 0.5, 0, 0], lean: -0.03 }),
    K(1.7, { l: [5.0, 1.75, -8.8, 0.5, 0, 0], lean: -0.03 }),
  ] },
  pencher: { dur: 2.8, keys: [
    K(0.7, { r: [-3.9, 0.8, -7.4, 0.24, 0.25, 0], l: [3.9, 0.8, -7.4, 0.24, -0.25, 0], lean: 0.44, nod: 0.1 }),
    K(1.9, { r: [-3.9, 0.8, -7.3, 0.26, 0.25, 0], l: [3.9, 0.8, -7.3, 0.26, -0.25, 0], lean: 0.47, nod: 0.12 }),
  ] },
  cloche: { dur: 2.0, keys: [
    K(0.4, { r: [-3.6, 3.7, -6.6, 0.3, 0.2, 0], lean: 0.04 }),
    K(1.45, { r: [-3.6, 3.7, -6.6, 0.3, 0.2, 0], lean: 0.04 }),
  ] },
  repos: { dur: 0.5, keys: [] },
};

export function createCabin() {
  const group = new THREE.Group();
  const mk = (g, mat, parent = group) => { const m = new THREE.Mesh(g, mat); parent.add(m); return m; };
  let _s = 90210;
  const rnd = () => (_s = (_s * 1664525 + 1013904223) >>> 0) / 4294967296;

  const mLogs = psxMaterial({ map: CTEX.logs() });
  const mPlanks = psxMaterial({ map: TEX.planks() });
  const mWood = psxMaterial({ map: TEX.wood() });
  const mGrain = psxMaterial({ map: TEX.grain() });
  const W = PAL.bois, WS = PAL.boisSombre, LA = PAL.laiton, LA2 = 0x6a5220, FE = PAL.fer, FS = PAL.ferSombre;
  const CX = -5.3, CZ = 1.2, WAX_Y = 1.02;   // bougie
  const WIN = { x: -28, y: 9, z: -9 };        // fenêtre

  // ---------------- murs en rondins ----------------
  {
    const b = geo(), o = { y: 7.25, color: 0xa48e70, color2: 0x5e4e3c, jitter: 0.05, uvScale: [5, 3] };
    b.wall(56, 29.5, 14, 7, { ...o, z: -28 });
    b.wall(56, 29.5, 8, 4, { ...o, z: 28, ry: PI });
    b.wall(56, 29.5, 14, 7, { ...o, x: -28, ry: PI / 2 });
    b.wall(56, 29.5, 12, 6, { ...o, x: 28, ry: -PI / 2 });
    mk(b.build(), mLogs);
  }
  // ---------------- plancher, plafond, porte ----------------
  {
    const b = geo();
    b.plane(56, 56, 18, 18, { y: -7.5, color: 0x5a4532, jitter: 0.04, uvScale: [7, 4] });
    b.plane(56, 56, 8, 8, { y: 22, rx: PI, color: 0x2e231a, uvScale: [7, 4] });
    b.box(0.5, 19.5, 9, { x: -27.75, by: -7.5, z: 10, color: 0x4e3826, color2: 0x241a13 });
    mk(b.build(), mPlanks);
  }
  // ---------------- boiseries : table, chaises, poutres, cadres, établi, étagère ----------------
  {
    const b = geo();
    b.add(new THREE.BoxGeometry(13, 0.7, 16, 6, 1, 8), { y: -0.4, color: 0x7a5636, color2: 0x4a3220 });
    b.box(11.6, 1.1, 14.6, { y: -1.3, color: WS, color2: 0x1c130d });
    for (const [x, z] of [[-5.6, -7], [5.6, -7], [-5.6, 7], [5.6, 7]]) b.box(1.1, 6.8, 1.1, { x, z, by: -7.5, color: 0x5a3e28, color2: 0x1e150e });
    // chaise haute de l'hôte
    b.box(5.2, 0.5, 4.6, { y: -3.3, z: -11.9, color: WS });
    for (const x of [-2.75, 2.75]) {
      b.box(0.6, 14.6, 0.6, { x, by: -7.5, z: -14, color: 0x4a3423, color2: 0x120c08 });
      b.cone(0.5, 1.0, 4, { x, by: 7.1, z: -14, color: 0x5a4028 });
      b.box(0.5, 4.2, 0.5, { x: x * 0.88, by: -7.5, z: -9.9, color: WS });
    }
    b.box(5.5, 1.2, 0.4, { y: 5.9, z: -14, color: 0x4a3423 }); b.box(5.5, 0.8, 0.4, { y: 1.2, z: -14, color: WS });
    for (const x of [-1.4, 0, 1.4]) b.box(0.5, 4.2, 0.3, { x, y: 3.6, z: -14, color: 0x2c1e14 });
    // chaise du joueur (vide)
    b.box(4.6, 0.5, 4.4, { y: -3.3, z: 12.6, color: W, color2: WS });
    for (const x of [-2.1, 2.1]) { b.box(0.5, 4.2, 0.5, { x, by: -7.5, z: 10.7, color: WS }); b.box(0.5, 11, 0.5, { x, by: -7.5, z: 14.6, color: W, color2: WS }); }
    b.box(4.6, 1.0, 0.35, { y: 2.6, z: 14.6, color: W }); b.box(4.6, 0.7, 0.35, { y: 0.3, z: 14.6, color: WS });
    // poutres du plafond + poteaux d'angle
    for (const z of [-24, -13.25, -2.5, 8.25, 19]) b.add(new THREE.BoxGeometry(56, 1.6, 1.4, 10, 1, 1), { y: 20.6, z, color: 0x4e3826, color2: 0x1e150e });
    b.add(new THREE.BoxGeometry(1.8, 2, 56, 1, 1, 10), { y: 18.9, color: 0x4e3826, color2: 0x1e150e });
    for (const [x, z] of [[-27.3, -27.3], [27.3, -27.3], [-27.3, 27.3], [27.3, 27.3]]) b.box(1.6, 29.5, 1.6, { x, z, y: 7.25, color: 0x3a2a1c, color2: 0x150f0a });
    // fenêtre : cadre et croisillons
    const { y: wy, z: wz } = WIN;
    b.box(0.7, 0.8, 9.6, { x: -27.65, y: wy + 4.9, z: wz, color: W }); b.box(1.4, 0.5, 10, { x: -27.35, y: wy - 4.8, z: wz, color: W });
    for (const dz of [-4.45, 4.45]) b.box(0.7, 9.4, 0.8, { x: -27.65, y: wy, z: wz + dz, color: W, color2: WS });
    b.box(0.3, 9.2, 0.3, { x: -27.7, y: wy, z: wz, color: WS });
    for (const dy of [-1.5, 1.6]) b.box(0.3, 0.3, 8.2, { x: -27.7, y: wy + dy, z: wz, color: WS });
    // porte : dormant + poutre qui la barre
    for (const z of [5.1, 14.9]) b.box(0.8, 20.3, 0.9, { x: -27.6, by: -7.5, z, color: WS, color2: 0x150f0a });
    b.box(0.8, 0.9, 10.7, { x: -27.6, y: 12.5, z: 10, color: WS });
    b.box(0.9, 1.4, 12.4, { x: -27.0, y: 2.4, z: 10, rx: 0.02, color: 0x6e4e32, color2: 0x33241a });
    // établi
    b.box(5.4, 0.7, 14, { x: 25.2, y: 0.6, z: -9, color: W, color2: WS });
    for (const [x, z] of [[23, -15.4], [23, -2.6], [27.3, -15.4], [27.3, -2.6]]) b.box(0.8, 7.8, 0.8, { x, z, by: -7.5, color: WS, color2: 0x120c08 });
    b.box(4.6, 0.4, 13, { x: 25.4, y: -4.5, z: -9, color: WS });
    b.box(0.3, 7.5, 13.5, { x: 27.8, y: 6.2, z: -9, color: 0x3a2a1c });
    // étagère
    for (const z of [4.4, 14.6]) b.box(3, 21, 0.5, { x: 26.4, z, by: -7.5, color: WS, color2: 0x120c08 });
    for (const y of [-6.5, -1.6, 3, 7.6, 12.4]) b.box(3, 0.4, 10, { x: 26.4, y, z: 9.5, color: W, color2: WS });
    // horloge : caisse
    b.box(3.4, 9.5, 1.3, { x: -13, y: 8.2, z: -27.3, color: 0x4e3524, color2: 0x1c120c });
    b.box(4.1, 0.5, 1.7, { x: -13, y: 13.1, z: -27.2, color: W }); b.box(4.1, 0.5, 1.7, { x: -13, y: 3.3, z: -27.2, color: W });
    b.cone(2.3, 1.5, 4, { x: -13, by: 13.3, z: -27.3, sz: 0.35, color: WS });
    mk(b.build(), mWood);
  }
  // ---------------- plateau de table (subdivisé : c'est lui que la bougie éclaire) ----------------
  mk(geo().plane(13, 16, 13, 16, { y: 0, color: 0xa2764a, jitter: 0.035, uvScale: [1.5, 2] }).build(), psxMaterial({ map: CTEX.table() }));
  // ---------------- tapis ----------------
  mk(geo().plane(17, 23, 6, 8, { x: -2.6, y: -7.44, ry: 0.05, color: 0x9a8a80, jitter: 0.03 }).build(), psxMaterial({ map: CTEX.tapis() }));

  // ---------------- accessoires fixes (1 seul maillage) ----------------
  {
    const p = geo();
    // chandelier de laiton
    p.cyl(0.55, 0.8, 0.16, 8, { x: CX, z: CZ, by: 0, color: LA, color2: LA2 });
    p.cyl(0.13, 0.22, 0.62, 6, { x: CX, z: CZ, by: 0.16, color: LA, color2: LA2 });
    p.sphere(0.21, 6, 3, { x: CX, z: CZ, y: 0.5, color: 0xd0a848 });
    p.cyl(0.64, 0.3, 0.14, 8, { x: CX, z: CZ, by: 0.76, color: 0xd0a848, color2: LA2 });
    p.cyl(0.33, 0.28, 0.24, 6, { x: CX, z: CZ, by: 0.86, color: LA });
    p.torus(0.3, 0.06, 3, 6, { x: CX - 0.75, z: CZ, y: 0.55, color: LA });
    // cire figée sur la coupelle, coulure pendante, gouttes sur la table
    p.sphere(0.17, 5, 3, { x: CX + 0.4, z: CZ + 0.25, y: 0.93, sy: 0.6, color: PAL.cire });
    p.sphere(0.14, 5, 3, { x: CX - 0.2, z: CZ + 0.45, y: 0.92, sy: 0.6, color: PAL.cire });
    p.cone(0.08, 0.42, 4, { x: CX + 0.56, z: CZ + 0.3, y: 0.68, rx: PI, color: PAL.cire });
    for (const [x, z, s] of [[-4.5, 2.2, 1], [-6.0, 0.5, 0.8], [-4.55, 0.4, 0.6], [-5.7, 2.5, 1.2], [-4.2, 1.4, 0.5], [-5.0, 3.1, 0.7]]) p.cyl(0.13 * s, 0.2 * s, 0.05, 6, { x, z, by: 0, color: PAL.cire, color2: PAL.cireOmbre });
    // couteau planté
    {
      const x = -5.6, z = -2.6;
      p.box(0.28, 1.3, 0.05, { x: x + 0.13, z, y: 0.6, rz: -0.22, color: 0xb4b8c0, color2: 0x5a5e66 });
      p.box(0.52, 0.1, 0.16, { x: x + 0.28, z, y: 1.27, rz: -0.22, color: LA });
      p.cyl(0.11, 0.13, 0.85, 5, { x: x + 0.38, z, y: 1.74, rz: -0.22, color: PAL.cuir, color2: 0x2a1a10 });
    }
    // pile de cartes face cachée (côté hôte)
    p.box(1.12, 0.36, 1.62, { x: -5.6, z: -6.6, by: 0, ry: -0.1, color: PAL.blanc, color2: 0x8a7e66, jitter: 0.02 });
    p.box(1.15, 0.04, 1.65, { x: -5.6, z: -6.6, by: 0.36, ry: -0.2, color: 0x5e2622, jitter: 0.02 });
    p.plane(0.42, 0.42, 1, 1, { x: -5.6, z: -6.6, y: 0.405, ry: -0.2 + PI / 4, color: PAL.cireOmbre });
    // seconde bougie, éteinte
    p.cyl(0.5, 0.36, 0.1, 7, { x: 5.3, z: 5.4, by: 0, color: FS });
    p.cyl(0.24, 0.28, 0.55, 6, { x: 5.3, z: 5.4, by: 0.1, color: PAL.cire, color2: PAL.cireOmbre });
    p.box(0.04, 0.16, 0.04, { x: 5.3, z: 5.4, by: 0.65, color: 0x100c0a });
    // --- mur du fond : trophée de machine (au-dessus de l'hôte)
    {
      const x = 0, y = 15.4, z = -27.1;
      p.box(5, 6, 0.4, { x, y, z: -27.7, color: WS });
      p.cyl(1.9, 1.3, 1.0, 6, { x, y, z, rx: PI / 2, color: PAL.acierSombre, color2: 0x2a3040, glow: 0.1 });
      p.cyl(0.62, 0.62, 0.3, 8, { x, y: y + 0.1, z: z + 0.42, rx: PI / 2, color: 0x06070a });
      p.sphere(0.2, 5, 3, { x, y: y + 0.1, z: z + 0.56, color: PAL.oeil, glow: 0.5 });
      seg(p, [x - 1.5, y + 0.9, z], [x - 3.1, y + 2.7, z + 0.3], 0.14, 0.3, { color: PAL.acier });
      seg(p, [x + 1.5, y + 0.9, z], [x + 2.6, y + 3.0, z + 0.3], 0.14, 0.3, { color: PAL.acier });
      seg(p, [x + 2.6, y + 3.0, z + 0.3], [x + 3.7, y + 2.6, z + 0.3], 0.12, 0.24, { color: PAL.acier });
      for (const [dx, l] of [[-0.8, 2.6], [-0.2, 3.6], [0.5, 2.2], [1.0, 3.1]]) p.box(0.1, l, 0.1, { x: x + dx, y: y - 1.2 - l / 2, z: z + 0.1, color: PAL.cable });
    }
    // bois de cerf
    {
      const x = -22, y = 12.6, z = -27.4, o = { color: PAL.os, color2: 0x8a8068, glow: 0.05 };
      p.box(2.6, 3.4, 0.3, { x, y, z: -27.75, color: W });
      p.sphere(0.7, 5, 3, { x, y: y + 0.3, z, sz: 0.6, ...o });
      for (const s of [-1, 1]) {
        seg(p, [x + s * 0.4, y + 0.7, z], [x + s * 1.8, y + 2.2, z + 0.4], 0.26, 0.26, o);
        seg(p, [x + s * 1.8, y + 2.2, z + 0.4], [x + s * 2.6, y + 4.4, z + 0.8], 0.22, 0.22, o);
        seg(p, [x + s * 2.6, y + 4.4, z + 0.8], [x + s * 2.0, y + 6.0, z + 1.1], 0.16, 0.16, o);
        seg(p, [x + s * 1.4, y + 1.8, z + 0.3], [x + s * 1.0, y + 3.2, z + 1.2], 0.15, 0.15, o);
        seg(p, [x + s * 2.3, y + 3.4, z + 0.6], [x + s * 3.5, y + 4.6, z + 1.0], 0.15, 0.15, o);
      }
    }
    // aile de machine arrachée
    {
      const z = -27.5;
      seg(p, [18.5, 15.5, z], [22, 12.5, z], 0.2, 1.5, { color: PAL.acierSombre, color2: 0x2a3040 });
      seg(p, [22, 12.5, z], [25, 8.5, z], 0.18, 1.0, { color: PAL.acier, color2: PAL.acierSombre });
      p.cyl(0.5, 0.5, 0.5, 6, { x: 22, y: 12.5, z: z + 0.2, rx: PI / 2, color: PAL.cable });
      p.box(0.08, 3, 0.08, { x: 23.5, y: 9, z: z + 0.1, color: PAL.cable });
    }
    // horloge : cadran, graduations, vitre du balancier, poids
    {
      const x = -13, z = -26.6;
      p.cyl(1.3, 1.3, 0.14, 10, { x, y: 10.6, z, rx: PI / 2, color: PAL.os, color2: 0xa8a088, glow: 0.16, jitter: 0.03 });
      for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; p.box(i % 3 ? 0.07 : 0.13, i % 3 ? 0.16 : 0.3, 0.04, { x: x + Math.sin(a) * 1.05, y: 10.6 + Math.cos(a) * 1.05, z: z + 0.08, rz: -a, color: 0x1a1410 }); }
      p.box(2.4, 4.6, 0.06, { x, y: 6.1, z: z - 0.04, color: 0x0a0807 });
      p.cyl(0.2, 0.2, 1.1, 6, { x: x - 0.75, y: 5.0, z: z + 0.2, color: LA, color2: LA2 }); p.cyl(0.2, 0.2, 1.1, 6, { x: x + 0.75, y: 6.3, z: z + 0.2, color: LA, color2: LA2 });
      p.box(0.04, 3.3, 0.04, { x: x - 0.75, y: 7.2, z: z + 0.2, color: FS }); p.box(0.04, 2, 0.04, { x: x + 0.75, y: 7.85, z: z + 0.2, color: FS });
    }
    // --- mur gauche : sapins en silhouette derrière les croisillons, ferrures de la porte, raquettes
    for (const [dz, h, w] of [[-3.5, 4.2, 1.5], [-2.3, 3.0, 1.2], [-0.7, 5.2, 1.7], [1.1, 3.4, 1.3], [2.5, 4.6, 1.6], [3.6, 2.6, 1.1]]) {
      p.cone(w, h, 4, { x: -27.84, by: WIN.y - 4.5, z: WIN.z + dz, sx: 0.02, color: 0x020409, jitter: 0 });
      p.cone(w * 0.7, h * 0.6, 4, { x: -27.84, by: WIN.y - 4.5 + h * 0.55, z: WIN.z + dz, sx: 0.02, color: 0x020409, jitter: 0 });
    }
    for (const z of [6.2, 13.8]) p.box(0.5, 2.0, 0.5, { x: -27.2, y: 2.3, z, color: FS });
    for (const y of [-4.5, 3.9, 10]) p.box(0.1, 0.5, 2.6, { x: -27.45, y, z: 6.9, color: FS });
    p.torus(0.5, 0.09, 4, 8, { x: -27.4, y: -0.6, z: 13.2, ry: PI / 2, color: FE });
    for (const [z, r] of [[-18.3, 0.12], [-16.6, -0.1]]) {
      p.torus(1.0, 0.1, 3, 8, { x: -27.6, y: 9, z, ry: PI / 2, rx: r, sy: 2.0, color: PAL.boisClair, color2: W });
      for (const dy of [-0.7, 0.5]) p.box(0.08, 0.1, 1.8, { x: -27.6, y: 9 + dy, z, color: PAL.cuir });
    }
    // --- mur droit : établi (étau, outils), étagère (livres, caisse), radio à lampes
    {
      const y = 0.95;
      p.box(1.2, 1.0, 1.6, { x: 23.2, by: y, z: -3.6, color: FE, color2: FS });
      p.box(1.3, 0.9, 0.35, { x: 23.2, by: y + 1.0, z: -3.0, color: FE }); p.box(1.3, 0.9, 0.35, { x: 23.2, by: y + 1.0, z: -3.9, color: FE });
      p.cyl(0.09, 0.09, 2.0, 5, { x: 23.2, y: y + 0.6, z: -2.5, rx: PI / 2, color: FS }); p.box(1.4, 0.1, 0.1, { x: 23.2, y: y + 0.6, z: -1.6, rz: 0.5, color: FE });
      seg(p, [24, y + 0.15, -7.5], [25.6, y + 0.15, -6.3], 0.16, 0.16, { color: PAL.boisClair }); p.box(0.8, 0.4, 0.4, { x: 25.7, y: y + 0.22, z: -6.2, ry: 0.6, color: FS });
      p.cyl(0.9, 0.9, 0.2, 8, { x: 24.8, by: y, z: -10, color: LA, color2: LA2 }); p.cyl(0.3, 0.3, 0.32, 6, { x: 24.8, by: y, z: -10, color: FS });
      p.box(2.2, 1.2, 1.5, { x: 26.2, by: y, z: -13.5, ry: 0.2, color: W, color2: WS });
      p.cyl(0.4, 0.5, 0.9, 6, { x: 24, by: y, z: -13.2, color: PAL.rouille, color2: 0x4a2412 }); p.cone(0.3, 0.9, 5, { x: 24, by: y + 0.9, z: -13.2, color: PAL.rouille });
      p.box(0.06, 1.4, 4.2, { x: 27.55, y: 6.5, z: -12, rx: 0.12, color: 0x9aa0a8, color2: FS }); p.box(0.2, 1.2, 1.0, { x: 27.5, y: 6.75, z: -9.6, color: W });
      seg(p, [27.5, 8.5, -6.5], [27.5, 5.2, -6.1], 0.12, 0.3, { color: FE }); p.torus(0.36, 0.1, 3, 6, { x: 27.5, y: 8.8, z: -6.5, ry: PI / 2, color: FE });
      seg(p, [27.5, 8.6, -4.2], [27.5, 5.6, -4.6], 0.1, 0.14, { color: FS }); seg(p, [27.5, 8.6, -3.8], [27.5, 5.6, -4.0], 0.1, 0.14, { color: FS });
      p.torus(0.8, 0.14, 4, 8, { x: 27.5, y: 8.2, z: -15, ry: PI / 2, color: PAL.corde, color2: 0x5a4a30 });
    }
    {
      const cols = [PAL.tissu, 0x2f4a34, PAL.cuir, 0x3a3a5a, W, 0x5a4a2a];
      for (const [y0, z0, n] of [[-1.4, 5.0, 10], [7.8, 9.4, 8]]) {
        let z = z0;
        for (let i = 0; i < n; i++) { const w = 0.34 + (i * 7 % 3) * 0.12, h = 1.9 + (i * 5 % 4) * 0.3; p.box(1.9, h, w, { x: 26.6, by: y0, z: z + w / 2, rx: i === n - 1 ? -0.25 : 0, color: cols[(i + n) % 6], color2: 0x1a1210 }); z += w + 0.07; }
      }
      p.box(1.9, 0.45, 2.4, { x: 26.4, by: 12.6, z: 7, ry: 0.2, color: PAL.cuir });
      p.box(2.4, 2.6, 3.4, { x: 26.4, by: -6.3, z: 7, color: W, color2: WS });
      // radio (boîtier ; la partie lumineuse est à part)
      const x = 26.3, y = 3.2, z = 11.8, fx = x - 0.86;
      p.box(1.7, 2.1, 3.4, { x, by: y, z, color: 0x70502e, color2: 0x33221a });
      p.cyl(1.7, 1.7, 1.7, 8, { x, y: y + 2.1, z, rz: PI / 2, sx: 0.36, color: 0x70502e });
      p.box(0.06, 1.5, 1.5, { x: fx, y: y + 1.25, z: z - 0.8, color: 0x1c1612 });
      for (const dy of [-0.45, 0, 0.45]) p.box(0.1, 0.1, 1.5, { x: fx - 0.02, y: y + 1.25 + dy, z: z - 0.8, color: 0x8a6a40 });
      p.box(0.06, 0.8, 1.2, { x: fx, y: y + 1.55, z: z + 0.85, color: 0x241c12 });
      for (const dz of [0.5, 1.2]) p.cyl(0.17, 0.17, 0.16, 6, { x: fx - 0.06, y: y + 0.6, z: z + dz, rz: PI / 2, color: LA });
      for (const dz of [-0.5, 0.4]) { p.cyl(0.2, 0.24, 0.7, 6, { x: x + 0.2, by: y + 2.6, z: z + dz, color: 0x3a4444, color2: 0x1a2020 }); p.sphere(0.2, 5, 3, { x: x + 0.2, y: y + 3.3, z: z + dz, color: 0x4a5656 }); }
      seg(p, [x + 0.5, y + 2.7, z + 1.2], [27.8, 11, z + 2], 0.05, 0.05, { color: PAL.cuivre });
    }
    // trou noir sous la trappe
    p.plane(5.2, 5.2, 1, 1, { x: 9, y: -7.47, z: 6, color: 0x000000 });
    mk(p.build(), mGrain);
  }

  // ---------------- lampe-tempête éteinte (balance) ----------------
  const lantern = new THREE.Group(); lantern.position.set(4.2, 19.8, -2.5); group.add(lantern);
  {
    const b = geo();
    b.box(0.07, 6.2, 0.07, { y: -3.1, color: FS });
    b.torus(0.45, 0.06, 3, 8, { y: -6.5, color: FE });
    b.cone(0.78, 0.6, 6, { by: -7.5, color: FS, color2: 0x1c1e24 });
    b.cyl(0.3, 0.3, 0.3, 6, { by: -7.0, color: FS });
    b.cyl(0.52, 0.6, 1.5, 6, { by: -9.0, color: 0x3e4a44, color2: 0x1a2220 });
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; b.box(0.06, 1.6, 0.06, { x: Math.sin(a) * 0.7, z: Math.cos(a) * 0.7, y: -8.25, color: FE }); }
    b.cyl(0.7, 0.76, 0.5, 6, { by: -9.5, color: PAL.rouille, color2: 0x3a2014 });
    mk(b.build(), mGrain, lantern);
  }
  let lanX = 0, lanZ = 0, lanVX = 0, lanVZ = 0;

  // ---------------- bocaux (tremblent) ----------------
  const jars = new THREE.Group(); group.add(jars);
  {
    const b = geo();
    const jar = (x, y, z, r, h, col, lid, inside) => {
      b.cyl(r, r * 0.95, h, 6, { x, by: y, z, color: col, color2: 0x1a2420 });
      b.cyl(r * 0.8, r * 0.8, 0.16, 6, { x, by: y + h, z, color: lid });
      if (inside) b.sphere(r * 0.5, 4, 3, { x: x - r * 0.7, y: y + h * 0.42, z, color: inside[0], glow: inside[1] });
    };
    jar(26.0, 3.2, 5.4, 0.55, 1.5, 0x4a5e54, PAL.rouille);
    jar(26.5, 3.2, 6.8, 0.7, 2.0, 0x566a5a, LA, [PAL.braise, 0.6]); // quelque chose y luit encore
    jar(25.8, 3.2, 8.3, 0.5, 1.2, 0x4a5a5e, FE);
    jar(26.6, 3.2, 9.4, 0.45, 1.7, 0x5a6650, PAL.rouille, [PAL.cire, 0.1]);
    jar(26.2, 7.8, 5.6, 0.6, 1.6, 0x4a5e54, FE);
    jar(26.4, 7.8, 7.2, 0.5, 1.3, 0x566a5a, PAL.rouille, [PAL.poison, 0.35]);
    jar(25.9, 7.8, 8.5, 0.42, 1.0, 0x5a6650, LA);
    mk(b.build(), mGrain, jars);
  }

  // ---------------- clochette et sac de butin ----------------
  const bell = mk(bellGeo(), mGrain); bell.position.set(5.2, 0, 2.5);
  let bellRing = 0;
  const SACK_HOME = V3(5.4, 0, -1);
  const mSack = psxMaterial({ map: TEX.grain(), dissolveColor: 0x1a1210 });
  const sack = new THREE.Group(); sack.position.copy(SACK_HOME); group.add(sack);
  {
    const b = geo(), C = 0x8e784a, C2 = 0x4a3c26;
    b.sphere(1.0, 7, 5, { y: 0.72, sy: 0.78, color: C, color2: C2, jitter: 0.1 });
    b.cyl(0.26, 0.5, 0.55, 6, { x: 0.15, by: 1.3, rz: -0.35, color: C, color2: C2 });
    b.cyl(0.42, 0.3, 0.3, 6, { x: 0.38, by: 1.78, rz: -0.35, color: C });
    b.torus(0.34, 0.07, 3, 6, { x: 0.24, y: 1.74, rx: PI / 2, color: PAL.cuir });
    b.cyl(0.3, 0.3, 0.1, 6, { x: -0.9, z: 0.8, by: 0, color: LA, glow: 0.06 });
    b.box(0.14, 0.14, 0.5, { x: -1.15, z: 0.1, by: 0, ry: 0.7, color: PAL.acier });
    mk(b.build(), mSack, sack);
  }
  let loot = 1, lootS = 1, sackState = 0 /* 0 posé, 1 tenu, 2 disparu */, sackTimer = 0, sackDis = 0;

  // ---------------- bougie ----------------
  const candleG = new THREE.Group(); candleG.position.set(CX, WAX_Y, CZ); group.add(candleG);
  const wax = mk((() => {
    const b = geo();
    b.cyl(0.25, 0.27, 1, 6, { by: 0, color: PAL.cire, color2: PAL.cireOmbre, jitter: 0.03 });
    b.cyl(0.28, 0.25, 0.1, 6, { by: 0.92, color: 0xffe2a8, glow: 0.3 }); // sommet translucide
    for (const [a, l] of [[0.5, 0.5], [2.4, 0.3], [4.1, 0.65]]) b.box(0.1, l, 0.08, { x: Math.sin(a) * 0.27, z: Math.cos(a) * 0.27, y: 0.99 - l / 2, ry: a, color: PAL.cire });
    return b.build();
  })(), mGrain, candleG);
  const mFlame = psxMaterial({ map: TEX.glow(), blend: 'add', lit: false, fog: 0, side: THREE.DoubleSide });
  const flame = mk(flameGeo(), mFlame, candleG);
  const mHalo = psxMaterial({ map: TEX.glow(), blend: 'add', lit: false, fog: 0, color: 0x000000 });
  const halo = mk(geo().wall(1, 1, 1, 1, { jitter: 0 }).build(), mHalo, candleG);
  halo.onBeforeRender = billboard; halo.frustumCulled = false; halo.renderOrder = 5;
  let level = 1, levelS = 1, lit = true, litK = 1, flareV = 0, shakeV = 0;
  const candle = {
    position: V3(CX, WAX_Y + 3.0, CZ),
    setLevel(x) { level = clamp(x, 0, 1); },
    setLit(on, instant) { lit = !!on; if (instant) litK = lit ? 1 : 0; },
    flare(amount = 0.5) { flareV = clamp(flareV + amount, -1, 2); },   // négatif = la flamme accuse le coup
  };

  // ---------------- poussière : motes près de la bougie + chutes du plafond ----------------
  const ND = 44, NF = 44;
  const dust = new THREE.InstancedMesh(geo().wall(1, 1, 1, 1, { jitter: 0 }).build(), psxMaterial({ map: TEX.spark(), blend: 'add', color: 0xffe6b8, fog: 0.5, side: THREE.DoubleSide }), ND + NF);
  dust.frustumCulled = false; group.add(dust);
  const motes = Array.from({ length: ND }, () => ({ x: CX + (rnd() - 0.5) * 13 + 2.5, y: 0.4 + rnd() * 8, z: CZ + (rnd() - 0.5) * 12 - 1.5, a: rnd() * 6.3, b: rnd() * 6.3, s: 0.045 + rnd() * 0.06 }));
  const falls = Array.from({ length: NF }, () => ({ x: 0, y: -99, z: 0, v: 0, a: 0, s: 0, on: false }));
  const dq = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.6, 0, 0)), dsc = V3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  function spawnDust(k) {
    let n = Math.round(6 + k * (NF - 6));
    for (const f of falls) {
      if (n <= 0) break;
      if (f.on) continue;
      f.on = true; f.x = -1.5 + (rnd() - 0.5) * 17; f.z = -1 + (rnd() - 0.5) * 17; f.y = 8 + rnd() * 11; f.v = 2.2 + rnd() * 3.2; f.a = rnd() * 6.3; f.s = 0.09 + rnd() * 0.1; n--;
    }
  }

  // ---------------- fenêtre : nuit, traînées, lumière de lune ----------------
  const mSky = psxMaterial({ map: CTEX.night(), lit: false, vertexColors: false, fog: 0.6 });
  mk(geo().wall(8.4, 9.4, 1, 1, { x: WIN.x + 0.05, y: WIN.y, z: WIN.z, ry: PI / 2, jitter: 0 }).build(), mSky);
  mk(geo().wall(8.4, 9.4, 1, 1, { x: WIN.x + 0.1, y: WIN.y, z: WIN.z, ry: PI / 2, jitter: 0, uvScale: [0.5, 0.5] }).build(),
    psxMaterial({ map: CTEX.streaks(), blend: 'add', lit: false, fog: 0.6, uvScroll: [0.011, 0.022] }));
  let winFlash = 0; const winFlashCol = new THREE.Color(0xcfe4ff), MOON = new THREE.Color(0x5a78c8);

  // ---------------- secrets ----------------
  const secret = { radio: 0, trappe: 0, horloge: 0, tableau: 0, masque: 0 };
  // radio : partie lumineuse (cadran, lampes, halo)
  const mRadio = psxMaterial({ map: TEX.glow(), blend: 'add', lit: false, fog: 0.3, color: 0x000000, side: THREE.DoubleSide });
  const radioGlow = mk((() => {
    const b = geo(), x = 25.4, y = 3.2, z = 11.8;
    gq(b, 1.1, 0.7, { x, y: y + 1.55, z: z + 0.85, ry: -PI / 2, color: 0xffb040, jitter: 0 }, MID);
    for (let i = 0; i < 5; i++) gq(b, 0.05, 0.3, { x: x - 0.02, y: y + 1.6, z: z + 0.45 + i * 0.2, ry: -PI / 2, color: 0xfff0c0, jitter: 0 }, MID);
    for (const dz of [-0.5, 0.4]) gq(b, 0.7, 1.0, { x: 26.2, y: y + 3.1, z: z + dz, ry: -PI / 2, color: 0xff8a2a, jitter: 0 });
    gq(b, 6, 4.5, { x: x - 0.1, y: y + 1.4, z: z + 0.4, ry: -PI / 2, color: 0x5a3410, jitter: 0 });
    return b.build();
  })(), mRadio);
  radioGlow.visible = false;
  let radioK = 0;
  // trappe
  const trapLid = new THREE.Group(); trapLid.position.set(11.5, -7.5, 6); group.add(trapLid);
  {
    const b = geo();
    b.box(4.7, 0.3, 4.7, { x: -2.5, y: 0.15, color: 0x80603f, color2: 0x2a1e14 });
    for (const z of [-1.5, 1.5]) b.box(1.7, 0.08, 0.5, { x: -0.9, y: 0.34, z, color: 0x7c8088 });
    for (const [x, z] of [[-4.5, -2], [-4.5, 2]]) b.box(0.7, 0.07, 0.7, { x, y: 0.33, z, color: 0x7c8088 });
    b.torus(0.62, 0.12, 4, 8, { x: -3.9, y: 0.38, rx: PI / 2, color: 0xa8acb4 });
    b.box(0.32, 0.18, 0.32, { x: -3.9, y: 0.39, z: -0.62, color: FS });
    mk(b.build(), mPlanks, trapLid);
  }
  let trapK = 0, trapV = 0;
  // horloge : aiguilles et balancier
  const mHands = psxMaterial({ map: TEX.grain() });
  const handM = mk(geo().box(0.1, 1.05, 0.04, { y: 0.42, color: 0x15100c }).build(), mHands); handM.position.set(-13, 10.6, -26.44);
  const handH = mk(geo().box(0.15, 0.7, 0.04, { y: 0.27, color: 0x15100c }).build(), mHands); handH.position.set(-13, 10.6, -26.47);
  const pend = mk((() => { const b = geo(); b.box(0.07, 3.2, 0.04, { y: -1.6, color: LA2 }); b.cyl(0.46, 0.46, 0.08, 8, { y: -3.3, rx: PI / 2, color: LA, glow: 0.1 }); return b.build(); })(), mHands);
  pend.position.set(-13, 8.7, -26.5); pend.rotation.z = 0.13;
  let clockT = 7.75 / 12 * PI * 2, clockK = 0, pendPh = 0; // arrêtée à 7 h 45
  // tableau (pivote sur un clou) + trou lumineux derrière
  const painting = new THREE.Group(); painting.position.set(13 - 4.2, 9.2 + 2.9, -27.6); group.add(painting);
  {
    const b = geo();
    b.wall(8.4, 5.8, 2, 2, { x: 4.2, y: -2.9, color: 0xe8e0d0, glow: 0.14, jitter: 0.02 });
    for (const [tx, ty] of [[12, 9], [22, 15], [31, 7], [40, 12], [49, 17], [53, 8], [17, 21]]) {
      const u = (tx + 0.5) / 64, v = 1 - (ty + 0.5) / 64;
      gq(b, 0.17, 0.17, { x: u * 8.4, y: -5.8 + v * 5.8, z: 0.03, color: 0xffffff, glow: 1, jitter: 0 }, [u, v, u, v]);
    }
    b.box(8.4, 5.8, 0.12, { x: 4.2, y: -2.9, z: -0.08, color: 0x2a1c10 });
    mk(b.build(), psxMaterial({ map: CTEX.tableau() }), painting);
  }
  let paintA = 0, paintV = 0;
  const mHole = psxMaterial({ map: TEX.glow(), blend: 'add', lit: false, fog: 0.25, color: 0x000000 });
  const hole = mk((() => {
    const b = geo(), g = new THREE.BufferGeometry(), pos = [], uv = [], n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * PI * 2, a1 = (i + 1) / n * PI * 2, r0 = 1.5 + ((i * 37) % 5) * 0.2, r1 = 1.5 + (((i + 1) % n * 37) % 5) * 0.2;
      pos.push(0, 0, 0, Math.cos(a0) * r0 * 1.2, Math.sin(a0) * r0, 0, Math.cos(a1) * r1 * 1.2, Math.sin(a1) * r1, 0);
      uv.push(0.5, 0.5, 0.5, 0.2, 0.5, 0.2);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    b.add(g, { color: 0xbfe6ff, jitter: 0.12 });
    gq(b, 9, 7, { z: 0.05, color: 0x1c4a66, jitter: 0 });
    return b.build();
  })(), mHole);
  hole.position.set(13.4, 9.0, -27.9); hole.visible = false;
  let holeK = 0;
  // scintillements « secret disponible »
  const SPK = ['radio', 'trappe', 'horloge', 'tableau', 'masque'];
  const spkPos = { radio: V3(25.35, 4.75, 12.65), trappe: V3(7.6, -6.95, 6), horloge: V3(-13, 10.6, -26.3), tableau: V3(13, 9.2, -27.3), masque: V3() };
  const sparks = new THREE.InstancedMesh((() => { const b = geo(); gq(b, 1, 0.2, { jitter: 0 }); gq(b, 0.2, 1, { jitter: 0 }); gq(b, 0.34, 0.34, { rz: PI / 4, jitter: 0 }, MID); return b.build(); })(),
    psxMaterial({ map: TEX.glow(), blend: 'add', lit: false, fog: 0.2, color: 0xffe6a8, side: THREE.DoubleSide, depthTest: true }), SPK.length);
  sparks.frustumCulled = false; sparks.visible = false; sparks.renderOrder = 6; group.add(sparks);
  const spkQ = SPK.map((id) => new THREE.Quaternion().setFromRotationMatrix(_m.lookAt(V3(0, 8, 8), spkPos[id], UP)));

  // =====================================================================
  // L'HÔTE : le Cirier
  // =====================================================================
  const hostG = new THREE.Group(); group.add(hostG);
  const CL = 0x2e2219, CL2 = 0x0f0b0a, CLH = 0x4a3828;
  const mCloak = psxMaterial({ map: TEX.grain() });
  const mWaxy = psxMaterial({ map: TEX.grain() });
  const HIP = V3(0, -3.0, -11.6), LEAN0 = 0.3, LEAN_MAX = 0.72; // au-delà, le masque survolerait la maquette
  // --- torse
  const torso = new THREE.Group(); torso.position.copy(HIP); hostG.add(torso);
  {
    const b = geo();
    b.cyl(2.7, 3.5, 4.2, 7, { by: -1.2, sz: 0.8, color: 0x120e0c, color2: 0x060505 });
    b.cyl(3.0, 2.7, 4.8, 7, { by: 3.0, sx: 1.1, sz: 0.72, color: CL, color2: CL2 });
    b.cyl(1.7, 4.1, 1.7, 8, { by: 7.0, sz: 0.78, color: CLH, color2: CL });                       // pèlerine
    b.sphere(1.6, 6, 4, { x: -3.3, y: 8.0, z: 0.1, sy: 0.8, color: CLH, color2: CL2 });            // épaule droite, plus haute
    b.sphere(1.45, 6, 4, { x: 3.1, y: 7.3, z: 0.25, sy: 0.72, color: CLH, color2: CL2 });
    for (const [x, rz, c] of [[-1.5, 0.06, 0x30231a], [-0.3, -0.03, 0x1a1310], [0.9, -0.05, 0x2c2017], [2.0, -0.1, 0x1c1411]]) b.box(0.5, 5.4, 0.4, { x, y: 4.6, z: 2.08, rz, color: c, color2: CL2 });
    b.cyl(0.2, 0.2, 0.12, 6, { y: 7.55, z: 2.95, rx: PI / 2, color: LA2 });                        // fermoir
    // moignons de bougies soudés aux épaules, coulures de cire sur le manteau
    for (const [x, y, z, h] of [[-4.0, 8.9, 0.6, 0.9], [-2.9, 9.2, -0.2, 0.6], [3.7, 8.0, 0.5, 0.7]]) {
      b.cyl(0.2, 0.25, h, 5, { x, by: y, z, color: PAL.cire, color2: PAL.cireOmbre });
      b.box(0.14, 1.2, 0.12, { x: x + 0.1, y: y - 0.5, z: z + 0.42, rx: -0.25, color: PAL.cireOmbre, color2: 0x6a5a3a });
      b.box(0.1, 0.7, 0.1, { x: x - 0.16, y: y - 0.3, z: z + 0.36, rx: -0.25, color: PAL.cireOmbre });
    }
    mk(b.build(), mCloak, torso);
  }
  // --- tête : capuche profonde (origine au cou, visage vers +Z)
  const HY = 1.65;
  const head = new THREE.Group(); head.rotation.order = 'YXZ'; hostG.add(head);
  {
    const b = geo();
    b.cyl(1.3, 2.7, 2.3, 7, { by: -1.5, z: -0.75, sz: 0.8, color: CL, color2: CL2 });
    b.sphere(1.6, 7, 5, { y: HY + 0.1, z: -0.75, sx: 1.02, sy: 1.28, sz: 1.08, color: CLH, color2: CL2 });
    b.cone(0.75, 2.0, 5, { y: HY + 2.0, z: -1.55, rx: -1.0, color: CL, color2: CL2 });
    b.torus(1.32, 0.36, 4, 9, { y: HY + 0.05, z: 0.85, sy: 1.3, rx: 0.16, color: 0x44311f, color2: 0x15100c });
    b.cyl(1.3, 1.3, 0.1, 8, { y: HY, z: 1.0, rx: PI / 2, sz: 1.3, color: 0x020202, jitter: 0 }); // le vide sous le masque
    mk(b.build(), mCloak, head);
  }
  // --- masque de cire fondue (charnière au front)
  const MASK0 = V3(0, HY + 1.15, 1.08);
  const mask = new THREE.Group(); mask.position.copy(MASK0); head.add(mask);
  const EYE_R = V3(-0.4, -0.98, 0.26), EYE_L = V3(0.43, -1.08, 0.26);
  {
    const b = geo(), C = PAL.cire, C2 = PAL.cireOmbre, R = (y) => clamp(0.74 + 0.26 * (y + 0.3) / 2.1, 0.1, 0.74);
    b.cyl(0.5, 0.74, 0.5, 6, { by: -0.3, sz: 0.42, color: 0xf4e8c0, color2: C, jitter: 0.04 });           // front arrondi
    b.cyl(0.74, 0.48, 2.1, 6, { by: -2.4, sz: 0.42, color: C, color2: C2, jitter: 0.05 });               // plaque à arête médiane
    b.cone(0.48, 1.1, 6, { y: -2.95, sz: 0.42, rx: PI, color: 0x9a8454, color2: C2 });                    // menton étiré
    b.sphere(0.34, 5, 3, { x: 0.5, y: -1.75, z: 0.08, sy: 1.5, sz: 0.5, color: C, color2: C2 });          // joue affaissée
    b.box(0.62, 0.11, 0.16, { x: -0.38, y: -0.72, z: 0.22, ry: -0.24, rz: -0.2, color: 0xf4e8c0 });       // arcades (froncées)
    b.box(0.62, 0.11, 0.16, { x: 0.4, y: -0.74, z: 0.22, ry: 0.24, rz: 0.12, color: 0xf4e8c0 });
    b.box(0.5, 0.34, 0.2, { x: EYE_R.x, y: EYE_R.y, z: 0.13, ry: -0.24, rz: 0.16, color: 0x040303, jitter: 0 });   // orbites
    b.box(0.52, 0.46, 0.2, { x: EYE_L.x, y: EYE_L.y, z: 0.13, ry: 0.24, rz: -0.3, color: 0x040303, jitter: 0 });  // celle-ci a coulé
    b.box(0.1, 0.7, 0.08, { x: 0.47, y: -1.66, z: 0.2, color: 0xf4e8c0 });                                // larme de cire
    for (const [s, y0, l, w] of [[-1, -1.5, 0.8, 0.1], [-1, -2.1, 0.55, 0.08], [1, -2.2, 0.9, 0.1], [0.5, -2.75, 0.6, 0.07], [-0.45, -2.6, 0.95, 0.08], [0, -3.45, 0.7, 0.07]]) {
      b.cone(w, l, 4, { x: s * R(y0) * 0.84, y: y0 - l / 2, z: 0.06, rx: PI, color: C2, color2: C });   // coulures figées
    }
    mk(b.build(), mWaxy, mask);
  }
  // --- braises : cœur + lueur, un maillage par œil (additif)
  const mEye = psxMaterial({ map: TEX.glow(), blend: 'add', lit: false, fog: 0.15, color: 0xff7a1a, side: THREE.DoubleSide });
  const eyeGeo = (() => { const b = geo(); gq(b, 0.17, 0.15, { jitter: 0 }, MID); gq(b, 0.5, 0.5, { z: 0.03, color: 0xa0a0a0, jitter: 0 }); gq(b, 1.15, 1.15, { z: 0.06, color: 0x707070, jitter: 0 }); return b.build(); })();
  const eyeR = mk(eyeGeo, mEye, mask), eyeL = mk(eyeGeo, mEye, mask);
  eyeR.renderOrder = eyeL.renderOrder = 4;
  // --- la flamme sous le masque (secret)
  const mInner = psxMaterial({ map: TEX.glow(), blend: 'add', lit: false, fog: 0, side: THREE.DoubleSide, color: 0x000000 });
  const inner = mk(flameGeo(), mInner, head); inner.position.set(0, HY - 0.75, 1.12); inner.visible = false;
  // --- bras : manche haute, manche basse, main (IK à 2 segments)
  const L1 = 3.6, L2 = 3.6;
  const sleeve = (len, r0, r1, cuff) => { const b = geo(); b.cyl(r1, r0, len + 0.3, 5, { z: len / 2, rx: PI / 2, color: CL, color2: CL2 }); if (cuff) b.cyl(cuff, r1 * 0.9, 1.0, 5, { z: len - 0.3, rx: PI / 2, color: CLH, color2: CL }); return b.build(); };
  function handGeo(side) {
    const b = geo(), C = 0xd2be82, C2 = 0x7d6a3e, KN = 0xe6d6a0, s = -side;
    b.box(1.0, 0.26, 1.2, { y: -0.12, z: 0.5, rx: 0.1, color: C, color2: C2 });
    const fx = [0.39, 0.13, -0.13, -0.39], fl = [0.9, 1.0, 0.93, 0.72], fy = [0.2, 0.07, -0.06, -0.2];
    for (let i = 0; i < 4; i++) {
      const L = fl[i], yaw = fy[i] * s, k = [fx[i] * s, -0.02, 1.08];
      const a = [k[0] + Math.sin(yaw) * 0.9 * L, 0.3, k[2] + Math.cos(yaw) * 0.9 * L];
      const t = [a[0] + Math.sin(yaw) * 0.78 * L, -0.46, a[2] + Math.cos(yaw) * 0.78 * L];
      seg(b, k, a, 0.18, 0.15, { color: C, color2: C2 }); seg(b, a, t, 0.14, 0.13, { color: C, color2: C2 });
      b.box(0.21, 0.21, 0.21, { x: a[0], y: a[1], z: a[2], color: KN });
    }
    seg(b, [s * 0.45, -0.1, 0.2], [s * 1.02, 0.1, 0.8], 0.2, 0.17, { color: C, color2: C2 });
    seg(b, [s * 1.02, 0.1, 0.8], [s * 1.2, -0.44, 1.42], 0.15, 0.13, { color: C, color2: C2 });
    b.box(0.2, 0.2, 0.2, { x: s * 1.02, y: 0.1, z: 0.8, color: KN });
    return b.build();
  }
  const mkArm = (side) => {
    const up = mk(sleeve(L1, 1.0, 0.66), mCloak, hostG), fore = mk(sleeve(L2, 0.66, 0.5, 0.84), mCloak, hostG), hand = mk(handGeo(side), mWaxy, hostG);
    hand.rotation.order = 'YXZ';
    return { up, fore, hand, S: V3(), W: V3(), E: V3(), pole: V3(side * 3.5, -2, -1) }; // pole : le coude part vers l'extérieur et le bas
  };
  const armR = mkArm(-1), armL = mkArm(1);
  // objets tenus : la clochette de l'hôte et la carte qu'il tend
  const hBell = mk(bellGeo().translate(0, -1.6, 0).scale(0.8, 0.8, 0.8), mGrain, armR.hand); hBell.position.set(0, -0.45, 2.3); hBell.visible = false;
  const card = mk((() => { const b = geo(); b.box(1.2, 0.03, 1.7, { y: -0.01, color: PAL.blanc, jitter: 0.02 }); b.box(1.04, 0.03, 1.54, { y: 0.012, color: 0x7e2e28, jitter: 0.02 }); b.plane(0.42, 0.42, 1, 1, { y: 0.03, ry: PI / 4, color: PAL.cire }); return b.build(); })(), mGrain, armR.hand);
  card.position.set(0, -0.5, 3.1); card.visible = false;

  // état de l'hôte
  const mood = { ...MOODS.calme }, moodT = { ...MOODS.calme }, eyeCol = new THREE.Color(MOODS.calme.eye), eyeColT = new THREE.Color(MOODS.calme.eye), tmpCol = new THREE.Color();
  const pose = REST.slice();
  let gest = null, talking = false, talkK = 0, eyeOpen = 1, eyeOpenS = 1, revealT = 0, revealS = 0, leanUser = 0, leanS = 0;
  let hYaw = 0, hPitch = 0, breathPh = 0, nextBlink = 4, blinkT = 0, hostOn = true;
  const lookT = V3(0, 8, 12), neck = V3(), headPos = V3(0, 6.3, -8.2), cardPos = V3(-1, 3.5, -2);

  function startGesture(name) {
    const def = GESTURES[name] || GESTURES.repos;
    gest = { name: GESTURES[name] ? name : 'repos', u: 0, dur: def.dur, keys: [{ t: 0, p: pose.slice() }, ...def.keys, { t: def.dur, p: REST }], ev: (def.events || []).map((e) => ({ t: e[0], id: e[1], done: false })) };
    if (gest.name !== 'prendre' && sackState === 1) sackState = 0;
    return def.dur;
  }
  function solveArm(A) {
    _d.subVectors(A.W, A.S); const d = _d.length() || 1; _d.multiplyScalar(1 / d);
    const dm = clamp(d, 0.8, L1 + L2 - 0.04), a = (L1 * L1 - L2 * L2 + dm * dm) / (2 * dm), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    _p.copy(A.pole).addScaledVector(_d, -A.pole.dot(_d)); if (_p.lengthSq() < 1e-4) _p.set(0, -1, 0); _p.normalize();
    A.E.copy(A.S).addScaledVector(_d, a).addScaledVector(_p, h);
    A.W.copy(A.S).addScaledVector(_d, dm);
    A.up.position.copy(A.S); A.up.quaternion.setFromRotationMatrix(_m.lookAt(A.E, A.S, UP));
    A.fore.position.copy(A.E); A.fore.quaternion.setFromRotationMatrix(_m.lookAt(A.W, A.E, UP));
    A.hand.position.copy(A.W);
  }

  const host = {
    group: hostG, headPos, cardPos,
    lookAt(x, y, z) { lookT.set(x, y, z); hostG.worldToLocal(lookT); },
    setMood(m) { const M = MOODS[m] || MOODS.calme; Object.assign(moodT, M); eyeColT.set(M.eye); },
    talk(on) { talking = !!on; },
    gesture(name) { return startGesture(name); },
    eyes(open) { eyeOpen = clamp(open, 0, 1); },
    reveal(x) { revealT = clamp(x, 0, 1); },
    visible(on) { hostOn = !!on; hostG.visible = hostOn; },
    lean(x) { leanUser = clamp(x, -0.3, 1); },   // (bonus) posture penchée persistante, 0..1
  };

  // =====================================================================
  function shake(k = 0.5) {
    k = clamp(k, 0, 1);
    shakeV = Math.max(shakeV, k);
    lanVX += (rnd() - 0.5) * 2.6 * k + 0.5 * k; lanVZ += (rnd() - 0.5) * 2.0 * k;
    spawnDust(k);
  }
  function flashWindow(intensity = 1, color) {
    winFlash = Math.max(winFlash, intensity);
    winFlashCol.set(color ?? 0xcfe4ff);
  }
  function setSecret(id, state) {
    if (!(id in secret)) return;
    secret[id] = state | 0;
    if (id === 'masque') revealT = state >= 2 ? 1 : 0;
  }
  const setLoot = (x) => { loot = clamp(x, 0, 1); };          // (bonus) 0 = pas de sac, 1 = sac plein
  const ringBell = () => { bellRing = 1; };                    // (bonus) la clochette de table tinte

  function update(t, dt) {
    dt = clamp(dt || 0, 0, 0.1);
    // ---------- bougie ----------
    litK = damp(litK, lit ? 1 : 0, lit ? 5 : 10, dt);
    flareV = damp(flareV, 0, 2.5, dt); shakeV = damp(shakeV, 0, 1.5, dt); levelS = damp(levelS, level, 4, dt);
    const h = 0.4 + 1.45 * levelS, nerv = 1 + (1 - levelS) * 1.3 + shakeV * 3.5;
    const fz = Math.sin(t * 11.3) * 0.05 + Math.sin(t * 23.7 + 1.3) * 0.035 + Math.sin(t * 5.1 + 0.7) * 0.05;
    const dip = Math.pow(Math.max(0, Math.sin(t * 0.83) * Math.sin(t * 1.37 + 2)), 6) * 0.3;
    const fl = clamp(1 + (fz - dip * 0.7) * nerv, 0.3, 1.6);
    const inten = litK * (0.55 + 0.45 * levelS) * fl * (1 + flareV * 0.9);
    wax.scale.y = h;
    flame.visible = halo.visible = litK > 0.02;
    flame.position.y = h;
    const fw = litK * (0.85 + 0.15 * fl) * (1 + flareV * 0.3), fh = litK * (0.72 + 0.32 * fl + flareV * 0.6);
    flame.scale.set(fw, fh, fw);
    flame.rotation.z = (Math.sin(t * 3.1) * 0.06 + Math.sin(t * 7.7) * 0.03) * nerv; flame.rotation.x = Math.cos(t * 2.3) * 0.05 * nerv;
    halo.position.y = h + 0.55; halo.scale.setScalar(2.5 * (0.8 + 0.2 * fl) + flareV * 1.5);
    mHalo.uniforms.uColor.value.setRGB(1, 0.55, 0.2).multiplyScalar(0.2 * inten);
    candle.position.set(CX, WAX_Y + h + 1.15 * fh, CZ); group.localToWorld(candle.position);
    _a.set(CX + Math.sin(t * 9.1) * 0.06 * nerv, WAX_Y + h + 0.7, CZ + Math.cos(t * 7.3) * 0.06 * nerv); group.localToWorld(_a);
    setLight(0, _a.x, _a.y, _a.z, 0xffb468, 1.8 * inten, 26);

    // ---------- fenêtre ----------
    winFlash = damp(winFlash, 0, 4.5, dt);
    const wf = winFlash * (0.65 + 0.35 * Math.sin(t * 61));
    addCol(mSky.uniforms.uColor.value.setRGB(0.85, 0.85, 0.85), winFlashCol, wf * 2.2);
    _a.set(WIN.x + 3.5, WIN.y + 0.5, WIN.z); group.localToWorld(_a);
    G.uLightPos.value[2].copy(_a); G.uLightRange.value[2] = 50 + Math.min(1, wf) * 16;
    addCol(G.uLightCol.value[2].copy(MOON).multiplyScalar(1.0 + Math.sin(t * 0.21) * 0.06), winFlashCol, wf * 2.4);

    // ---------- secousses : lampe, bocaux, poussière ----------
    lanVX += (-11 * lanX - 0.55 * lanVX) * dt; lanVZ += (-11 * lanZ - 0.55 * lanVZ) * dt; lanX += lanVX * dt; lanZ += lanVZ * dt;
    lantern.rotation.z = lanX + Math.sin(t * 0.7) * 0.012; lantern.rotation.x = lanZ;
    jars.position.set(Math.sin(t * 61) * 0.07 * shakeV, Math.abs(Math.sin(t * 47)) * 0.06 * shakeV, Math.sin(t * 53) * 0.07 * shakeV);
    bellRing = damp(bellRing, 0, 3, dt); bell.rotation.z = Math.sin(t * 34) * 0.3 * bellRing + Math.sin(t * 57) * 0.05 * shakeV;
    for (let i = 0; i < ND; i++) {
      const m = motes[i], s = m.s * (0.65 + 0.35 * Math.sin(t * 1.3 + m.a * 3));
      _a.set(m.x + Math.sin(t * 0.13 + m.a) * 0.9, m.y + Math.sin(t * 0.09 + m.b) * 0.7, m.z + Math.cos(t * 0.11 + m.b) * 0.9);
      dust.setMatrixAt(i, _m.compose(_a, dq, dsc.set(s, s, s)));
    }
    for (let i = 0; i < NF; i++) {
      const f = falls[i];
      if (!f.on) { dust.setMatrixAt(ND + i, ZERO); continue; }
      f.y -= f.v * dt; if (f.y < -7.4) { f.on = false; }
      _a.set(f.x + Math.sin(t * 2.1 + f.a) * 0.15, f.y, f.z + Math.cos(t * 1.7 + f.a) * 0.15);
      dust.setMatrixAt(ND + i, _m.compose(_a, dq, dsc.set(f.s, f.s * 1.6, f.s)));
    }
    dust.instanceMatrix.needsUpdate = true;

    // ---------- secrets ----------
    radioK = damp(radioK, secret.radio === 2 ? 1 : 0, 3, dt);
    radioGlow.visible = radioK > 0.01;
    mRadio.uniforms.uColor.value.setRGB(1, 0.82, 0.55).multiplyScalar(radioK * (0.85 + 0.1 * Math.sin(t * 13) + 0.05 * Math.sin(t * 31)));
    trapV += ((secret.trappe === 2 ? 1 : 0) - trapK) * 26 * dt - trapV * 6.5 * dt; trapK += trapV * dt;
    trapLid.rotation.z = -Math.max(0, trapK) * 1.85;
    clockK = damp(clockK, secret.horloge === 2 ? 1 : 0, 2, dt);
    clockT += clockK * dt * 0.09; pendPh += clockK * dt * 4.2;
    handH.rotation.z = -clockT; handM.rotation.z = -clockT * 12;
    pend.rotation.z = lerp(0.13, Math.sin(pendPh) * 0.3, clockK);
    paintV += ((secret.tableau === 2 ? -1.32 : 0) - paintA) * 22 * dt - paintV * 3.2 * dt; paintA += paintV * dt;
    painting.rotation.z = paintA;
    holeK = damp(holeK, secret.tableau === 2 ? 1 : 0, 2.5, dt);
    hole.visible = holeK > 0.01;
    mHole.uniforms.uColor.value.setRGB(0.75, 0.95, 1.1).multiplyScalar(holeK * (0.8 + 0.2 * Math.sin(t * 2.3) + 0.05 * Math.sin(t * 17)));
    let anySpk = false;
    for (let i = 0; i < SPK.length; i++) {
      const id = SPK[i];
      if (secret[id] !== 1) { sparks.setMatrixAt(i, ZERO); continue; }
      anySpk = true;
      const tw = Math.pow(Math.max(0, Math.sin(t * 2.1 + i * 1.7)), 6) * 1.0 + 0.4 + 0.08 * Math.sin(t * 9 + i);
      sparks.setMatrixAt(i, _m.compose(spkPos[id], spkQ[i], dsc.set(tw, tw, tw)));
    }
    sparks.visible = anySpk; if (anySpk) sparks.instanceMatrix.needsUpdate = true;

    // ---------- l'hôte ----------
    for (const k in mood) if (k !== 'eye') mood[k] = damp(mood[k], moodT[k], 2.5, dt);
    eyeCol.lerp(eyeColT, 1 - Math.exp(-3 * dt));
    let bellAmt = 0, cardOn = false;
    if (gest) {
      gest.u += dt;
      const ks = gest.keys; let i = 0;
      while (i < ks.length - 2 && gest.u >= ks[i + 1].t) i++;
      const k0 = ks[i], k1 = ks[i + 1]; let f = clamp((gest.u - k0.t) / Math.max(1e-4, k1.t - k0.t), 0, 1);
      f = k1.ease ? k1.ease(f) : sstep(f);
      for (let j = 0; j < pose.length; j++) pose[j] = lerp(k0.p[j], k1.p[j], f);
      for (const e of gest.ev) if (!e.done && gest.u >= e.t) { e.done = true; if (e.id === 'impact') { shakeV = Math.max(shakeV, 0.35); flareV = Math.min(2, flareV + 0.25); bellRing = 0.6; } /* la table encaisse : flamme, bocaux, clochette */ }
      const u = gest.u;
      if (gest.name === 'cloche') { bellAmt = sstep((u - 0.2) / 0.2) * (1 - sstep((u - 1.5) / 0.25)); pose[5] += Math.sin(u * 40) * 0.32 * sstep((u - 0.4) / 0.1) * (1 - sstep((u - 1.3) / 0.15)); pose[3] += Math.sin(u * 40 + 1) * 0.08 * bellAmt; }
      if (gest.name === 'donner') cardOn = u > 0.6 && u < 2.05;
      if (gest.name === 'prendre') {
        if (u > 0.72 && sackState === 0 && lootS > 0.05) sackState = 1;
        if (u > 1.5 && sackState === 1) { sackState = 2; sackTimer = 6; }
      }
      if (gest.u >= gest.dur) gest = null;
    } else for (let j = 0; j < pose.length; j++) pose[j] = damp(pose[j], REST[j], 8, dt);
    leanS = damp(leanS, leanUser, 2.2, dt);
    breathPh += dt * 0.95 * mood.breath;
    const br = Math.sin(breathPh), chuckle = mood.roll > 0.15 ? Math.max(0, Math.sin(t * 9)) * 0.04 : 0; // « amusé » : petit rire des épaules
    const lean = Math.min(LEAN_MAX, LEAN0 + mood.lean * (1 - 0.5 * leanS) + pose[12] + leanS * 0.26) + br * 0.012;
    torso.rotation.x = lean; torso.scale.set(1 + br * 0.012, 1 + br * 0.008, 1 + br * 0.02);
    const ca = Math.cos(lean), sa = Math.sin(lean), sh = br * 0.09 + mood.shrug + chuckle;
    neck.set(0, HIP.y + 8.3 * ca - 0.9 * sa, HIP.z + 8.3 * sa + 0.9 * ca);
    armR.S.set(-3.5, HIP.y + (7.9 + sh) * ca - 0.3 * sa, HIP.z + (7.9 + sh) * sa + 0.3 * ca);
    armL.S.set(3.3, HIP.y + (7.3 + sh) * ca - 0.4 * sa, HIP.z + (7.3 + sh) * sa + 0.4 * ca);
    // tête : suit doucement la cible
    head.position.copy(neck);
    _d.set(lookT.x - neck.x, lookT.y - neck.y - HY, lookT.z - neck.z);
    const yawT = clamp(Math.atan2(_d.x, _d.z), -0.75, 0.75), pitchT = clamp(Math.atan2(-_d.y, Math.hypot(_d.x, _d.z)), -0.5, 0.65);
    hYaw = damp(hYaw, yawT, 3.2, dt); hPitch = damp(hPitch, pitchT, 3.2, dt);
    talkK = damp(talkK, talking ? 1 : 0, 8, dt);
    const tk = talkK * (Math.sin(t * 9.2) * 0.035 + Math.sin(t * 5.7 + 1) * 0.025);
    head.rotation.set(hPitch * 0.85 + mood.pitch + pose[13] + tk, hYaw + Math.sin(t * 0.31) * 0.03 + pose[14], mood.roll + Math.sin(t * 0.23 + 1) * 0.03 + talkK * Math.sin(t * 4.1) * 0.025);
    headPos.set(0, HY, 0.3).applyEuler(head.rotation).add(neck); hostG.localToWorld(headPos);
    // masque : se soulève (secret), tressaille quand il parle
    revealS = damp(revealS, revealT, 4, dt);
    mask.rotation.x = -revealS * 1.55 - talkK * Math.abs(Math.sin(t * 8.3)) * 0.05;
    mask.position.set(MASK0.x, MASK0.y + revealS * 0.3, MASK0.z + revealS * 0.1);
    inner.visible = revealS > 0.02;
    if (inner.visible) {
      const k = revealS * (0.9 + 0.1 * Math.sin(t * 13) + 0.06 * Math.sin(t * 29));
      inner.scale.set(1.5 * k, 1.7 * k, 1.5 * k); inner.rotation.z = Math.sin(t * 3.7) * 0.07;
      mInner.uniforms.uColor.value.setRGB(1, 0.92, 0.8).multiplyScalar(revealS);
    }
    // braises
    if (t > nextBlink) { blinkT = 0.13; nextBlink = t + 3 + rnd() * 6; }
    blinkT -= dt; eyeOpenS = damp(eyeOpenS, eyeOpen, 6, dt);
    const ef = 1 + mood.flick * (Math.sin(t * 17.3) * 0.5 + Math.sin(t * 7.1 + 2) * 0.5) + talkK * 0.15 * Math.sin(t * 12);
    const eI = mood.int * eyeOpenS * (blinkT > 0 ? 0.3 : 1) * ef * (1 - revealS);
    mEye.uniforms.uColor.value.copy(eyeCol).multiplyScalar(Math.min(2.2, eI * 1.15));
    const es = mood.size * (0.72 + 0.28 * Math.min(1.6, eI)), ex = hYaw * 0.08, ey = -hPitch * 0.05;
    eyeR.position.set(EYE_R.x + ex, EYE_R.y + ey, EYE_R.z); eyeR.scale.setScalar(es);
    eyeL.position.set(EYE_L.x + ex, EYE_L.y + ey, EYE_L.z); eyeL.scale.setScalar(es * 0.92);
    eyeR.visible = eyeL.visible = eI > 0.01;
    _a.set(0, HY - 0.5, 2.9).applyEuler(head.rotation).add(neck); hostG.localToWorld(_a);
    tmpCol.copy(eyeCol).multiplyScalar(0.5 * eI);
    tmpCol.r += revealS * 1.2; tmpCol.g += revealS * 0.8; tmpCol.b += revealS * 0.35;
    if (!hostOn) tmpCol.setRGB(0, 0, 0);
    G.uLightPos.value[1].copy(_a); G.uLightCol.value[1].copy(tmpCol); G.uLightRange.value[1] = 7 + revealS * 6;
    // bras
    const drum = mood.drum * Math.pow(Math.max(0, Math.sin(t * 6.3)), 4) * 0.16, trem = mood.trem * Math.sin(t * 33) * 0.02;
    const idleTap = Math.pow(Math.max(0, Math.sin(t * 0.37 + 1)), 30) * 0.14;
    // penché : les mains au repos s'écartent pour rester visibles hors de l'ombre des épaules
    const sp = clamp((lean - LEAN0) / 0.26, 0, 1);
    const spR = sp * (1 - clamp(Math.hypot(pose[0] - REST[0], pose[1] - REST[1], pose[2] - REST[2]), 0, 1));
    const spL = sp * (1 - clamp(Math.hypot(pose[6] - REST[6], pose[7] - REST[7], pose[8] - REST[8]), 0, 1));
    armR.W.set(pose[0] + trem - spR * 1.0, pose[1], pose[2] + spR * 0.35); armL.W.set(pose[6] - trem + spL * 1.0, pose[7], pose[8] + spL * 0.35);
    solveArm(armR); solveArm(armL);
    armR.hand.rotation.set(pose[3] - idleTap, pose[4] - spR * 0.25, pose[5]);
    armL.hand.rotation.set(pose[9] - drum, pose[10] + spL * 0.25, pose[11]);
    hBell.visible = bellAmt > 0.02; if (hBell.visible) hBell.scale.setScalar(bellAmt);
    card.visible = cardOn;
    if (cardOn) { cardPos.set(0, -0.5, 3.1).applyEuler(armR.hand.rotation).add(armR.W); hostG.localToWorld(cardPos); }
    // spark du masque
    spkPos.masque.set(0.1, HY - 0.6, 1.75).applyEuler(head.rotation).add(neck);

    // ---------- sac de butin ----------
    lootS = damp(lootS, loot, 4, dt);
    if (sackState === 1) { sack.position.set(armL.W.x + 0.1, 0, armL.W.z + 2.5); sackDis = 0; }
    else if (sackState === 2) { sackDis = Math.min(1, sackDis + dt * 2.5); sackTimer -= dt; if (sackTimer <= 0) { sackState = 0; sack.position.copy(SACK_HOME); } }
    else { sackDis = Math.max(0, sackDis - dt * 0.9); sack.position.lerp(SACK_HOME, 1 - Math.exp(-10 * dt)); }
    mSack.uniforms.uDissolve.value = sackDis;
    const ls = 0.55 + 0.45 * lootS; sack.scale.set(ls, 0.4 + 0.6 * lootS, ls); sack.visible = lootS > 0.03 && sackDis < 0.99;
  }

  // ---------------- points d'intérêt ----------------
  const hs = (pos, cam, target, radius) => ({ pos: V3(...pos), cam: V3(...cam), target: V3(...target), radius });
  const hotspots = {
    table: hs([0, 0, 0], [0, 10.5, 11.5], [0, 0, -0.8], 8),
    etabli: hs([25.2, 2.5, -9], [12.5, 6.5, -4], [25.6, 3.2, -9.4], 8),
    etagere: hs([26.4, 4.5, 9.5], [13.5, 5.5, 7.5], [26.4, 3.6, 9.5], 6),
    radio: hs([26.3, 4.4, 11.8], [19.6, 5.6, 10.4], [26.3, 4.5, 11.8], 2.2),
    trappe: hs([9, -7.4, 6], [15.5, 1.5, 12.5], [9, -7.4, 6], 3.5),
    horloge: hs([-13, 8.6, -26.6], [-9, 8.6, -13], [-13, 8.4, -27], 5),
    tableau: hs([13, 9.2, -27.5], [9.5, 8.8, -13], [13, 9, -27.5], 5),
    porte: hs([-27.5, 2.5, 10], [-11, 5.5, 12.5], [-27.6, 2.6, 10], 7),
    fenetre: hs([-27.8, 9, -9], [-13.5, 8, -5.5], [-27.9, 9, -9], 5.5),
  };

  update(0, 0);
  return { group, update, candle, host, shake, flashWindow, setSecret, hotspots, setLoot, ringBell };
}
