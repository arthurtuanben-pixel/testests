// Les Séraphes : machines ennemies, boss, et décors de la maquette (low-poly PSX).
// Acier froid bleuté, câbles noirs, œil rouge lumineux. Avant = +Z, origine au sol.
import { THREE, psxMaterial } from './psx.js';
import { geo } from './geo.js';
import { PAL } from './palette.js';

const { PI, sin, cos, abs, max, min } = Math;
// acier des Séraphes : teintes de la palette, plus saturées pour rester FROIDES sous la lumière de bougie
const cold = (c, k = 2.4) => { const col = new THREE.Color(c), h = {}; col.getHSL(h); return col.setHSL(h.h, min(1, h.s * k), h.l).getHex(); };
const A = cold(PAL.acier), AS = cold(PAL.acierSombre), AC = cold(PAL.acierClair), K = PAL.cable, E = PAL.oeil, H = PAL.holo;
// accents de RÔLE, lisibles en tout petit (lumières ou aplats francs, jamais un repeint complet) :
// jaune pâle = rapide · cyan = vole / égide · blanc cassé = blindé · vert = répare · bleu électrique = brouille · orange = couvée / obus
const RY = 0xffe98a, RW = 0xf6f2e6, RW2 = 0xb6bac4, RV = 0x54ff62, RB = 0x3f7dff, RO = 0xff6420;
/** plaque de blindage : blanc cassé qui reste clair même loin de la bougie */
const armor = (o = {}) => ({ color: RW, color2: RW2, glow: 0.45, jitter: 0.03, ...o });

// ---------------------------------------------------------------- outils
function rng(seed, id = '') {
  let a = Math.imul((seed | 0) + 101, 0x9e3779b1) >>> 0;
  for (let i = 0; i < id.length; i++) a = Math.imul(a ^ id.charCodeAt(i), 0x85ebca6b) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** oriente l'axe Y local de p vers q */
function aim(p, q, o) {
  const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], L = Math.hypot(dx, dy, dz) || 1e-4;
  return [L, { x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, z: (p[2] + q[2]) / 2, rx: Math.atan2(dz, dy), rz: -Math.asin(dx / L), ...o }];
}
/** poutre (boîte étirée) entre deux points : pattes, câbles, antennes. color = côté q, color2 = côté p */
function seg(b, p, q, w, o = {}, d = w) { const [L, t] = aim(p, q, o); return b.box(w, L, d, t); }
/** prisme effilé entre deux points (rayon r0 en p, r1 en q) ; pointe fine → simple cône */
function spike(b, p, q, r0, r1, n = 4, o = {}) { const [L, t] = aim(p, q, o); return r1 <= 0.006 ? b.cone(r0, L, n, t) : b.cyl(r1, r0, L, n, t); }
function chain(b, pts, w, o = {}) {
  for (let i = 0; i < pts.length - 1; i++) seg(b, pts[i], pts[i + 1], Array.isArray(w) ? w[i] : w, o);
  return b;
}
const ico = (b, r, o) => b.add(new THREE.IcosahedronGeometry(r, 0), o);
/** rotation + translation de tout un Geo (pour pencher un assemblage) */
function tilt(b, rx = 0, ry = 0, rz = 0, x = 0, y = 0, z = 0) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  const v = new THREE.Vector3();
  for (let i = 0; i < b.pos.length; i += 3) { v.set(b.pos[i], b.pos[i + 1], b.pos[i + 2]).applyMatrix4(m); b.pos[i] = v.x; b.pos[i + 1] = v.y; b.pos[i + 2] = v.z; }
  return b;
}
const mesh = (b, mat, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(b.build(), mat); m.position.set(x, y, z); parent.add(m); return m; };
/** œil rouge : la signature des Séraphes */
const eye = (b, x, y, z, r, o = {}) => b.sphere(r, 5, 3, { x, y, z, color: E, glow: 1, jitter: 0, ...o });
/** pas : un jeu de pattes translaté (avance levée, recule posée) */
const step = (m, a, dz, dy) => { m.position.z = sin(a) * dz; m.position.y = max(0, cos(a)) * dy; };
/** jeux de pattes fusionnés ; fn(l, ...args) dessine une patte */
const legSets = (root, mat, sets, fn) => sets.map((set) => { const l = geo(); for (const a of set) fn(l, ...a); return mesh(l, mat, root); });
const DIAG = [[[-1, 1], [1, -1]], [[1, 1], [-1, -1]]];

/** ombre portée tramée des volants (hors userData.mats ; exposée dans userData.shadow) */
function shadow(g, r) {
  const b = geo().add(new THREE.CircleGeometry(r, 10), { rx: -PI / 2, y: 0.03, color: 0x000000, jitter: 0 });
  const m = new THREE.Mesh(b.build(), psxMaterial({ blend: 'door', opacity: 0.78, lit: false, color: 0x000000, fog: 0 }));
  g.add(m); g.userData.shadow = m; return m;
}
/** bouclier holographique (dôme ou sphère) que le jeu montre/cache : userData.shield */
function shieldMesh(g, radius, y, dome) {
  const b = geo().add(new THREE.SphereGeometry(radius, 10, dome ? 4 : 7, 0, PI * 2, 0, dome ? PI / 2 : PI), { y, color: 0x405060, color2: 0xffffff, jitter: 0 });
  const m = new THREE.Mesh(b.build(), psxMaterial({ blend: 'add', holo: 1, color: PAL.holo, lit: false, side: THREE.DoubleSide, depthWrite: false, opacity: 0.32 }));
  m.renderOrder = 5; g.add(m); g.userData.shield = m; return m;
}

/**
 * Cadre commun d'un ennemi. build(root, mat, g, mats) construit les Mesh et renvoie
 * tick(w, t, f, s) : w = phase de marche (avance avec la vitesse), t = temps propre (figé si étourdi), f = s.fire.
 */
function enemy(height, radius, build, matOpts) {
  const g = new THREE.Group(), root = new THREE.Group(), mat = psxMaterial({ emissive: 0x080c15, ...matOpts }), mats = [mat], u = g.userData;
  g.add(root);
  u.mats = mats; u.height = height; u.radius = radius;
  const tick = build(root, mat, g, mats);
  let w = null, it = 0, lt = 0;
  u.anim = (t, s = {}) => {
    const stun = min(1, s.stun || 0), hp = s.hp ?? 1;
    if (w === null) w = it = lt = t;
    const d = min(0.1, max(0, t - lt)) * (1 - stun); lt = t;
    it += d; if (s.moving !== false) w += d * (s.speed ?? 1);
    // étourdi : figé et tremblant ; presque détruit : la carcasse gîte
    root.position.x = stun ? sin(t * 83) * 0.014 * stun * (0.6 + radius) : 0;
    root.position.z = stun ? cos(t * 67) * 0.014 * stun * (0.6 + radius) : 0;
    root.rotation.z = hp < 0.35 ? sin(it * 9) * 0.05 * (1 - hp / 0.35) : 0;
    tick(w, it, s.fire || 0, s);
  };
  return g;
}

// ---------------------------------------------------------------- ennemis
const ENEMIES = {
  // Tique : minuscule, ronde, 4 pattes vives
  tique: () => enemy(0.22, 0.16, (r, mat) => {
    const b = geo();
    b.sphere(0.1, 5, 3, { y: 0.115, sy: 0.85, sz: 1.15, ry: PI, color: A, color2: AS });
    b.box(0.09, 0.035, 0.17, { y: 0.2, z: -0.015, color: RY, glow: 1, jitter: 0 });       // dos jaune : rapide
    b.box(0.2, 0.03, 0.05, { y: 0.17, z: -0.05, color: RY, glow: 1, jitter: 0 });
    eye(b, 0, 0.142, 0.095, 0.052);
    const body = mesh(b, mat, r);
    const legs = legSets(r, mat, DIAG, (l, sx, sz) => chain(l, [[sx * 0.06, 0.1, sz * 0.05], [sx * 0.15, 0.17, sz * 0.1], [sx * 0.18, 0, sz * 0.13]], 0.024, { color: K, color2: A }));
    return (w) => {
      const p = w * 20;
      legs.forEach((l, i) => step(l, p + i * PI, 0.035, 0.03));
      body.position.y = abs(sin(p)) * 0.012; body.rotation.z = sin(p) * 0.08;
    };
  }),

  // Glaneur : bipède voûté, tête-lanterne rouge, bras-pinces
  glaneur: () => enemy(0.6, 0.24, (r, mat) => {
    const b = geo();
    b.box(0.2, 0.08, 0.13, { y: 0.3, color: AS });
    b.box(0.22, 0.22, 0.17, { y: 0.41, z: 0.05, rx: 0.55, color: A, color2: AS });       // torse voûté
    b.box(0.16, 0.13, 0.1, { y: 0.48, z: -0.05, rx: 0.55, color: AS, color2: K });       // bosse dorsale
    seg(b, [0, 0.5, 0.1], [0, 0.51, 0.2], 0.035, { color: K });
    b.cone(0.11, 0.08, 6, { y: 0.54, z: 0.22, color: AS });                              // tête-lanterne
    b.cyl(0.082, 0.082, 0.11, 6, { y: 0.445, z: 0.22, color: E, glow: 1, jitter: 0 });
    b.cyl(0.09, 0.06, 0.03, 6, { y: 0.38, z: 0.22, color: K });
    seg(b, [0.05, 0.52, -0.06], [0.1, 0.68, -0.13], 0.018, { color: K });
    const body = mesh(b, mat, r);
    const a = geo();
    for (const sx of [-1, 1]) {
      chain(a, [[sx * 0.13, 0, 0], [sx * 0.17, -0.13, 0.05], [sx * 0.14, -0.2, 0.16]], 0.038, { color: AS });
      for (const k of [-1, 1]) spike(a, [sx * 0.14 + k * 0.02, -0.2, 0.16], [sx * 0.14 + k * 0.04, -0.21, 0.28], 0.02, 0.005, 3, { color: AC });
    }
    const arms = mesh(a, mat, body, 0, 0.44, 0.08);
    const legs = [-1, 1].map((sx) => {
      const l = geo();
      chain(l, [[0, 0, 0], [0, -0.1, -0.08], [0, -0.26, 0]], 0.048, { color: AS, color2: A });
      l.box(0.065, 0.03, 0.13, { y: -0.275, z: 0.03, color: K });
      return mesh(l, mat, r, sx * 0.08, 0.29, -0.01);
    });
    return (w, t, f) => {
      const p = w * 9;
      legs.forEach((l, i) => { const k = p + i * PI; l.rotation.x = sin(k) * 0.55; l.position.y = 0.29 + max(0, -cos(k)) * 0.03; });
      body.position.y = abs(cos(p)) * 0.015; body.rotation.z = sin(p) * 0.04;
      arms.rotation.x = sin(p) * 0.2 - f * 1.1;
    };
  }),

  // Bourdon : drone volant à deux rotors, œil ventral
  bourdon: () => enemy(1.0, 0.3, (r, mat, g) => {
    shadow(g, 0.23);
    const hov = new THREE.Group(); r.add(hov);
    const b = geo();
    b.sphere(0.13, 6, 4, { sy: 0.8, sz: 1.25, color: A, color2: AS });
    b.box(0.1, 0.05, 0.17, { y: 0.09, z: -0.02, color: AC });
    b.box(0.52, 0.03, 0.06, { y: 0.03, color: AS });                                     // bras des rotors
    for (const sx of [-1, 1]) b.cyl(0.035, 0.045, 0.07, 5, { x: sx * 0.26, y: 0.04, color: K });
    b.cyl(0.08, 0.055, 0.04, 6, { y: -0.09, z: 0.05, rx: 0.5, color: K });               // orbite ventrale
    eye(b, 0, -0.1, 0.075, 0.06);
    spike(b, [0, 0, -0.12], [0, 0.06, -0.36], 0.05, 0.01, 4, { color: AS });             // queue
    seg(b, [0.05, -0.08, -0.06], [0.07, -0.25, -0.1], 0.018, { color: K });              // câbles pendants
    seg(b, [-0.05, -0.08, -0.04], [-0.06, -0.21, -0.1], 0.018, { color: K });
    mesh(b, mat, hov);
    const rot = [-1, 1].map((sx) => {
      const p = geo();
      p.box(0.4, 0.012, 0.075, { color: H, glow: 1, jitter: 0 }); p.box(0.075, 0.012, 0.4, { color: H, color2: 0x2aa8c0, glow: 1, jitter: 0 });   // pales cyan : vole
      return mesh(p, mat, hov, sx * 0.26, 0.085, 0);
    });
    let lean = 0;
    return (w, t, f, s) => {
      lean += ((s.moving === false ? 0 : 0.22) - lean) * 0.1;
      hov.position.y = 0.8 + sin(t * 2.6) * 0.04 - f * 0.05;
      hov.rotation.x = lean + f * 0.3; hov.rotation.z = sin(t * 1.7) * 0.06;
      rot[0].rotation.y = t * 31; rot[1].rotation.y = -t * 31;
    };
  }),

  // Carapace : cloporte blindé, plaques claires chevauchées
  blinde: () => enemy(0.3, 0.42, (r, mat) => {
    const b = geo();
    const arch = (rt, rb, len, o) => b.add(new THREE.CylinderGeometry(rt, rb, len, 6, 1, false, PI / 2, PI), { rx: PI / 2, y: 0.04, sx: 1.7, sz: 0.95, ...o });
    b.box(0.62, 0.07, 0.6, { y: 0.075, color: K });                                      // jupe sombre : le bord des plaques
    [0.15, 0.2, 0.225, 0.21, 0.16].forEach((rr, i) => {
      const z = 0.24 - i * 0.12;
      arch(rr * 0.84, rr, 0.165, { z, ...armor(i % 2 ? { color: 0xdcdad0 } : {}) });      // plaques blanc cassé
      arch(rr * 1.05, rr * 1.05, 0.024, { z: z - 0.086, color: K });                      // liseré sombre au bord de chaque plaque
      if (i % 4) b.box(0.09, 0.03, 0.11, { y: 0.035 + rr * 0.93, z, color: K });           // arête rivetée
    });
    b.box(0.22, 0.09, 0.1, { y: 0.075, z: 0.36, color: K });
    b.box(0.15, 0.05, 0.03, { y: 0.1, z: 0.415, rx: -0.4, color: E, glow: 1, jitter: 0 });   // visière rouge
    for (const sx of [-1, 1]) seg(b, [sx * 0.07, 0.1, 0.4], [sx * 0.18, 0.17, 0.54], 0.018, { color: K });
    const body = mesh(b, mat, r);
    const legs = legSets(r, mat, [[[-1, 0.2], [1, 0], [-1, -0.2]], [[1, 0.2], [-1, 0], [1, -0.2]]],
      (l, sx, z) => seg(l, [sx * 0.24, 0.1, z], [sx * 0.45, 0, z + 0.03], 0.04, { color: AS, color2: A }));
    return (w) => {
      const p = w * 7;
      legs.forEach((l, i) => step(l, p + i * PI, 0.03, 0.025));
      body.rotation.z = sin(p) * 0.025; body.position.y = abs(sin(p)) * 0.006;
    };
  }),

  // Lévrier : quadrupède effilé, bas devant, haut derrière
  levrier: () => enemy(0.45, 0.34, (r, mat) => {
    const b = geo();
    spike(b, [0, 0.33, -0.26], [0, 0.17, 0.2], 0.085, 0.055, 5, { color: A, color2: AS, sx: 0.75 });   // échine
    b.cone(0.058, 0.24, 4, { y: 0.15, z: 0.3, rx: PI / 2 + 0.25, color: AC, color2: A });              // museau
    b.box(0.075, 0.035, 0.06, { y: 0.2, z: 0.26, color: E, glow: 1, jitter: 0 });
    for (let i = 0; i < 3; i++) { const y = 0.36 - i * 0.055, z = -0.2 + i * 0.14; spike(b, [0, y, z], [0, y + 0.17, z - 0.13], 0.05, 0.004, 3, { color: RY, glow: 1, jitter: 0, sx: 0.4 }); }   // crête jaune : rapide
    seg(b, [0, 0.385, -0.27], [0, 0.215, 0.17], 0.1, { color: RY, glow: 1, jitter: 0 }, 0.03);         // bande dorsale lumineuse
    seg(b, [0, 0.34, -0.28], [0, 0.52, -0.48], 0.018, { color: K });                                   // fouet
    b.box(0.04, 0.04, 0.04, { y: 0.53, z: -0.49, color: RY, glow: 1, jitter: 0 });
    const body = mesh(b, mat, r);
    const fl = geo(), hl = geo();
    for (const sx of [-1, 1]) {
      chain(hl, [[sx * 0.09, 0, 0], [sx * 0.14, -0.1, -0.15], [sx * 0.14, -0.25, -0.04], [sx * 0.14, -0.31, 0.05]], [0.075, 0.045, 0.036], { color: AS, color2: AC });
      chain(fl, [[sx * 0.07, 0, 0], [sx * 0.11, -0.08, 0.07], [sx * 0.11, -0.18, 0.02]], [0.05, 0.036], { color: AS, color2: AC });
    }
    const hind = mesh(hl, mat, r, 0, 0.31, -0.2), front = mesh(fl, mat, r, 0, 0.18, 0.08);
    return (w) => {
      const p = w * 13;
      front.rotation.x = sin(p) * 0.6; hind.rotation.x = sin(p + 2.2) * 0.5;
      body.rotation.x = sin(p + 0.5) * 0.07; body.position.y = abs(sin(p)) * 0.025;
    };
  }),

  // Couveuse : sac translucide gonflé d'œufs, 4 pattes fines
  couveuse: () => enemy(0.7, 0.36, (r, mat, g, mats) => {
    const core = new THREE.Group(); r.add(core);
    const b = geo();
    b.cyl(0.1, 0.15, 0.06, 6, { y: 0.57, color: AS });
    b.cyl(0.05, 0.1, 0.05, 6, { y: 0.62, color: K });
    eye(b, 0, 0.6, 0.12, 0.05);
    b.cone(0.05, 0.1, 4, { y: 0.11, rx: PI, color: K });                                 // ovipositeur
    mesh(b, mat, core);
    const e = geo();
    [[0.06, 0.02, 0.05, PAL.flamme], [-0.07, -0.03, 0.03, 0xffe9a0], [0.01, -0.08, -0.06, PAL.flamme], [-0.02, 0.08, -0.05, 0xffe9a0], [0.07, -0.05, -0.05, PAL.flamme], [-0.03, 0, 0.1, 0xffe9a0]]
      .forEach(([x, y, z, c]) => e.sphere(0.06, 5, 3, { x, y, z, sy: 1.25, color: c, glow: 1, jitter: 0 }));   // œufs clairs, visibles à travers le sac
    const eggs = mesh(e, mat, core, 0, 0.35, 0);
    const sm = psxMaterial({ blend: 'door', opacity: 0.72 }); mats.push(sm);
    const sac = mesh(geo().sphere(0.26, 7, 5, { sy: 1.08, color: RO, color2: 0xd02a14, glow: 0.8, jitter: 0.05 }), sm, core, 0, 0.35, 0);   // sac orange-rouge : couvée
    g.userData.sac = sac;
    const legs = legSets(r, mat, DIAG, (l, sx, sz) => chain(l, [[sx * 0.1, 0.58, sz * 0.08], [sx * 0.3, 0.7, sz * 0.24], [sx * 0.35, 0, sz * 0.29]], 0.026, { color: AS, color2: A }));
    return (w, t, f) => {
      const p = w * 8;
      legs.forEach((l, i) => step(l, p + i * PI, 0.04, 0.04));
      core.position.y = abs(sin(p)) * 0.015;
      const k = 1 + sin(t * 3) * 0.05;
      sac.scale.set(k + f * 0.15, (2 - k) * (1 - f * 0.2), k + f * 0.15);
      eggs.rotation.y = t * 0.6; eggs.position.y = 0.35 + sin(t * 2.1) * 0.012;
    };
  }),

  // Brouilleur : mât ambulant, parabole tournante, anneaux d'ondes
  brouilleur: () => enemy(1.1, 0.28, (r, mat, g, mats) => {
    const b = geo();
    b.cyl(0.1, 0.13, 0.1, 6, { y: 0.21, color: A, color2: AS });
    eye(b, 0, 0.23, 0.11, 0.045);
    b.cyl(0.024, 0.04, 0.62, 4, { y: 0.56, color: AS });                                 // mât
    for (const [y, w, ry] of [[0.5, 0.34, 0], [0.66, 0.24, PI / 2]]) {                   // antennes râteaux
      b.box(w, 0.028, 0.028, { y, ry, color: K });
      for (const k of [-0.5, 0.5]) b.box(0.034, 0.13, 0.034, { x: ry ? 0 : k * w, z: ry ? k * w : 0, y: y + 0.05, color: RB, color2: K, glow: 0.9, jitter: 0 });
    }
    spike(b, [0, 0.86, 0], [0, 1.1, 0], 0.018, 0.008, 3, { color: K });
    b.sphere(0.045, 4, 2, { y: 1.12, color: RB, glow: 1, jitter: 0 });
    const body = mesh(b, mat, r);
    const d = geo();
    d.cone(0.33, 0.1, 8, { rx: -PI / 2 - 0.4, color: 0x9cc0ff, color2: RB, glow: 0.85, jitter: 0.04 });   // grande parabole bleu électrique : brouille
    d.torus(0.33, 0.022, 3, 8, { rx: -0.4, y: 0.02, z: 0.046, color: 0xd8e6ff, glow: 1, jitter: 0 });       // jante claire
    seg(d, [0, 0, 0], [0, 0.08, 0.19], 0.026, { color: K });
    d.sphere(0.05, 4, 2, { y: 0.08, z: 0.19, color: 0xd8e6ff, glow: 1, jitter: 0 });
    d.box(0.05, 0.08, 0.05, { y: -0.05, z: -0.03, color: AS });
    const dish = mesh(d, mat, body, 0, 0.92, 0);
    const l = geo();
    for (let i = 0; i < 3; i++) { const a = -PI / 2 + i * 2.094, c = cos(a), s = sin(a); chain(l, [[c * 0.1, 0.2, s * 0.1], [c * 0.23, 0.27, s * 0.23], [c * 0.28, 0, s * 0.28]], 0.032, { color: AS, color2: A }); }
    const legs = mesh(l, mat, r);
    const rg = geo().torus(0.3, 0.02, 3, 8, { rx: PI / 2, jitter: 0 }).build();
    const rings = [0, 1].map(() => {
      const m = new THREE.Mesh(rg, psxMaterial({ blend: 'add', color: 0x5a90ff, lit: false, depthWrite: false }));
      m.position.y = 0.92; r.add(m); mats.push(m.material); return m;
    });
    return (w, t) => {
      const p = w * 8;
      legs.rotation.y = sin(p) * 0.25; body.position.y = abs(sin(p)) * 0.02; body.rotation.z = sin(p) * 0.05;
      dish.rotation.y = t * 2.2;
      rings.forEach((m, i) => { const k = (t * 0.55 + i * 0.5) % 1; m.scale.setScalar(0.3 + k * 1.6); m.material.uniforms.uOpacity.value = (1 - k) * 0.8; });
    };
  }),

  // Soudeur : crabe réparateur, bras-chalumeau, bonbonne
  soudeur: () => enemy(0.45, 0.42, (r, mat) => {
    const b = geo();
    b.cyl(0.19, 0.23, 0.1, 6, { y: 0.17, sx: 1.25, sz: 0.85, color: A, color2: AS });    // carapace plate
    b.box(0.3, 0.035, 0.2, { y: 0.235, color: AC });
    b.cyl(0.1, 0.1, 0.36, 6, { y: 0.34, z: -0.08, rz: PI / 2, color: RV, glow: 1, jitter: 0.04 });   // bonbonne vert vif : répare
    b.cyl(0.106, 0.106, 0.05, 6, { y: 0.34, z: -0.08, rz: PI / 2, color: K });
    b.box(0.05, 0.06, 0.05, { x: 0.2, y: 0.34, z: -0.08, color: K });
    b.box(0.05, 0.06, 0.05, { x: -0.2, y: 0.34, z: -0.08, color: K });
    b.box(0.2, 0.02, 0.06, { y: 0.255, z: 0.08, color: RV, glow: 1, jitter: 0 });         // croix verte sur le capot
    b.box(0.06, 0.02, 0.17, { y: 0.255, z: 0.08, color: RV, glow: 1, jitter: 0 });
    seg(b, [0.18, 0.32, -0.08], [0.17, 0.24, 0.1], 0.02, { color: K });                  // tuyau
    eye(b, -0.07, 0.22, 0.17, 0.05);
    chain(b, [[-0.2, 0.18, 0.1], [-0.27, 0.2, 0.26]], 0.04, { color: AS });              // petite pince
    for (const k of [-1, 1]) spike(b, [-0.27 + k * 0.02, 0.2, 0.26], [-0.27 + k * 0.045, 0.2, 0.36], 0.02, 0.005, 3, { color: AC });
    const body = mesh(b, mat, r);
    const legs = legSets(r, mat, DIAG, (l, sx, sz) => chain(l, [[sx * 0.2, 0.17, sz * 0.07 - 0.03], [sx * 0.36, 0.28, sz * 0.14 - 0.03], [sx * 0.42, 0, sz * 0.18 - 0.03]], 0.036, { color: AS, color2: A }));
    const a = geo();
    chain(a, [[0, 0, 0], [0.02, 0.2, 0.1], [-0.06, 0.12, 0.3]], 0.055, { color: AC, color2: A });
    spike(a, [-0.06, 0.12, 0.3], [-0.09, 0.08, 0.39], 0.035, 0.014, 4, { color: K });    // buse
    const arm = mesh(a, mat, body, 0.16, 0.22, 0.12);
    const sp = geo();
    sp.sphere(0.055, 4, 2, { color: 0xd8ffd0, glow: 1, jitter: 0 });
    for (const rz of [0, PI / 2, PI / 4, -PI / 4]) sp.box(rz % (PI / 2) ? 0.15 : 0.24, 0.026, 0.026, { rz, color: RV, glow: 1, jitter: 0 });
    const spark = mesh(sp, mat, arm, -0.1, 0.065, 0.42);
    return (w, t, f) => {
      const p = w * 10;
      legs.forEach((l, i) => step(l, p + i * PI, 0.035, 0.035));
      body.position.y = abs(sin(p)) * 0.01;
      arm.rotation.x = sin(t * 2.3) * 0.12 + f * 0.5; arm.rotation.y = sin(t * 1.1) * 0.2;
      spark.scale.setScalar(0.35 + abs(sin(t * 41) * sin(t * 17)) * 1.1 + f * 0.8); spark.rotation.z = t * 13;
    };
  }),

  // Porte-égide : pilier flottant, émetteur, dôme de bouclier (userData.shield)
  bouclier: () => enemy(0.92, 0.28, (r, mat, g) => {
    shadow(g, 0.2);
    const hov = new THREE.Group(); r.add(hov);
    const b = geo();
    b.cone(0.13, 0.14, 6, { y: 0.07, rx: PI, color: K, color2: AS });                    // tuyère
    b.cyl(0.11, 0.17, 0.46, 6, { by: 0.14, ry: PI / 6, color: A, color2: AS });          // pilier
    b.cyl(0.2, 0.2, 0.04, 6, { y: 0.28, ry: PI / 6, color: AC });
    b.box(0.13, 0.055, 0.03, { y: 0.45, z: 0.118, color: E, glow: 1, jitter: 0 });       // fente rouge
    b.cyl(0.21, 0.12, 0.07, 6, { y: 0.635, color: AC, color2: A });                      // coupe émettrice
    b.sphere(0.125, 5, 3, { y: 0.78, color: 0xb8fbff, color2: H, glow: 1, jitter: 0 });    // émetteur cyan : égide
    b.cyl(0.175, 0.185, 0.05, 6, { y: 0.2, ry: PI / 6, color: H, glow: 1, jitter: 0 });
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; spike(b, [cos(a) * 0.19, 0.66, sin(a) * 0.19], [cos(a) * 0.13, 0.96, sin(a) * 0.13], 0.03, 0.005, 3, { color: AC }); }
    mesh(b, mat, hov);
    const rg = geo().torus(0.27, 0.024, 3, 8, { rx: PI / 2, color: AS });
    for (let i = 0; i < 4; i++) rg.box(0.07, 0.07, 0.07, { x: cos(i * PI / 2) * 0.27, z: sin(i * PI / 2) * 0.27, color: H, glow: 1, jitter: 0 });
    const ring = mesh(rg, mat, hov, 0, 0.42, 0);
    const sh = shieldMesh(g, 1.3, 0, true);
    return (w, t, f) => {
      hov.position.y = 0.07 + sin(t * 1.8) * 0.03;
      ring.rotation.y = t * 1.4; ring.rotation.x = sin(t * 0.9) * 0.25; ring.position.y = 0.42 + sin(t * 1.3) * 0.04;
      sh.scale.setScalar(1 + sin(t * 2.4) * 0.012 + f * 0.05);
    };
  }),

  // Spectre : silhouette haute en lames, drapée, holographique (furtif)
  spectre: () => enemy(1.05, 0.26, (r, mat) => {
    const hov = new THREE.Group(); r.add(hov);
    const b = geo();
    spike(b, [0, 0.08, -0.05], [0, 0.74, 0], 0.012, 0.11, 5, { color: A, color2: K, sz: 0.6 });   // corps effilé vers le bas
    b.box(0.44, 0.04, 0.1, { y: 0.74, color: AC });                                               // épaules en lame
    b.cone(0.09, 0.28, 4, { y: 0.9, sz: 0.8, color: AS, color2: K });                             // capuche
    eye(b, 0, 0.84, 0.065, 0.042);
    mesh(b, mat, hov);
    const c = geo();
    for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.09; spike(c, [x * 1.5, -0.44 - (i % 2) * 0.12, -0.1], [x, 0, -0.05], 0.004, 0.05, 3, { color: A, color2: K, sz: 0.3 }); }
    const cape = mesh(c, mat, hov, 0, 0.73, 0);
    const a = geo();
    for (const sx of [-1, 1]) {
      seg(a, [sx * 0.2, 0, 0], [sx * 0.28, -0.2, 0.06], 0.035, { color: AS });
      spike(a, [sx * 0.28, -0.2, 0.06], [sx * 0.23, -0.58, 0.2], 0.04, 0.004, 3, { color: AC, sz: 0.3 });   // lames
    }
    const arms = mesh(a, mat, hov, 0, 0.74, 0);
    let trail = 0;
    return (w, t, f, s) => {
      trail += ((s.moving === false ? 0.05 : 0.3) - trail) * 0.1;
      hov.position.y = 0.06 + sin(t * 1.7) * 0.04; hov.rotation.z = sin(t * 1.1) * 0.05;
      cape.rotation.x = trail + sin(t * 2.3) * 0.08;
      arms.rotation.x = sin(t * 1.5) * 0.12 - f * 1.2;
    };
  }, { holo: 0.7, blend: 'door' }),

  // Bélier : quadrupède trapu, énorme front-bouclier
  belier: () => enemy(0.86, 0.5, (r, mat) => {
    const b = geo();
    b.box(0.46, 0.34, 0.62, { y: 0.42, z: -0.1, color: A, color2: AS });
    b.box(0.52, 0.16, 0.34, { y: 0.63, color: AS, color2: A });                                    // garrot
    b.box(0.86, 0.68, 0.07, { y: 0.44, z: 0.3, rx: -0.18, color: K });                             // cadre sombre du front
    b.box(0.78, 0.6, 0.1, { y: 0.44, z: 0.34, rx: -0.18, ...armor() });                            // front-bouclier blanc cassé : blindé
    b.box(0.16, 0.66, 0.16, { y: 0.44, z: 0.38, rx: -0.18, ry: PI / 4, ...armor({ color2: 0x8e94a2 }) });   // étrave
    b.box(0.5, 0.05, 0.36, { y: 0.725, z: -0.02, ...armor() });                                    // plaque de garrot (visible d'en haut)
    b.box(0.56, 0.03, 0.42, { y: 0.705, z: -0.02, color: K });
    for (const sx of [-1, 1]) {
      b.box(0.1, 0.5, 0.3, { x: sx * 0.41, y: 0.42, z: 0.2, ry: -sx * 0.5, color: A, color2: AS });   // joues
      spike(b, [sx * 0.3, 0.7, 0.28], [sx * 0.4, 0.92, 0.56], 0.065, 0.008, 4, armor());              // cornes
      b.cyl(0.035, 0.035, 0.2, 5, { x: sx * 0.14, y: 0.78, z: -0.3, color: K });                      // échappements
      b.box(0.19, 0.07, 0.04, { x: sx * 0.21, y: 0.61, z: 0.35, rx: -0.18, rz: -sx * 0.3, color: E, glow: 1, jitter: 0 });   // yeux en fente
    }
    const body = mesh(b, mat, r);
    const legs = legSets(r, mat, DIAG, (l, sx, sz) => {
      const z = sz * 0.22 - 0.1;
      l.box(0.15, 0.3, 0.17, { x: sx * 0.22, y: 0.18, z, color: AS, color2: K });
      l.box(0.19, 0.06, 0.23, { x: sx * 0.22, y: 0.03, z: z + 0.02, color: K });
    });
    return (w, t, f) => {
      const p = w * 8;
      legs.forEach((l, i) => step(l, p + i * PI, 0.06, 0.05));
      body.position.y = abs(sin(p)) * 0.02; body.position.z = f * 0.1;
      body.rotation.x = 0.04 + sin(p * 2) * 0.015 + f * 0.15;
    };
  }),

  // Obusier : plateforme à 6 pattes, long canon incliné (recule au tir)
  obusier: () => enemy(0.82, 0.48, (r, mat) => {
    const b = geo();
    b.cyl(0.25, 0.3, 0.1, 6, { y: 0.25, color: A, color2: AS });
    b.cyl(0.15, 0.18, 0.08, 6, { y: 0.34, color: AS });
    eye(b, 0, 0.26, 0.27, 0.05);
    b.box(0.18, 0.07, 0.14, { y: 0.29, z: -0.27, color: K });                            // caisse à obus
    const body = mesh(b, mat, r);
    const c = geo();
    c.cyl(0.05, 0.07, 0.92, 6, { z: 0.42, rx: PI / 2, color: K, color2: AS });           // long tube sombre : artillerie
    c.cyl(0.09, 0.09, 0.11, 6, { z: 0.86, rx: PI / 2, color: K });                       // frein de bouche
    c.cyl(0.07, 0.07, 0.03, 6, { z: 0.92, rx: PI / 2, color: RO, glow: 1, jitter: 0 });  // bouche orange
    c.cyl(0.094, 0.094, 0.03, 6, { z: 0.78, rx: PI / 2, color: RO, glow: 1, jitter: 0 });
    c.box(0.17, 0.17, 0.24, { z: -0.04, color: AS, color2: K });                         // culasse
    for (const sx of [-1, 1]) c.cyl(0.022, 0.022, 0.3, 4, { x: sx * 0.078, y: -0.02, z: 0.2, rx: PI / 2, color: A });
    c.box(0.05, 0.06, 0.1, { x: 0.1, y: 0.11, color: K });
    eye(c, 0.1, 0.115, 0.055, 0.03);
    const can = mesh(c, mat, body, 0, 0.4, -0.04); can.rotation.x = -0.6;
    const L = (l, d) => { const a = d * PI / 180, x = cos(a), z = sin(a); chain(l, [[x * 0.24, 0.25, z * 0.24], [x * 0.4, 0.37, z * 0.4], [x * 0.47, 0, z * 0.47]], 0.04, { color: AS, color2: A }); };
    const legs = legSets(r, mat, [[[30], [150], [270]], [[90], [210], [330]]], L);
    return (w, t, f) => {
      const p = w * 7;
      legs.forEach((l, i) => step(l, p + i * PI, 0.045, 0.04));
      body.position.y = abs(sin(p)) * 0.012 - f * 0.035;
      can.position.set(0, 0.4 - f * 0.085, -0.04 - f * 0.125); can.rotation.x = -0.6 - f * 0.07;
    };
  }),

  // Mante : élite, deux grandes lames-faux levées
  mante: () => enemy(1.08, 0.36, (r, mat) => {
    const b = geo();
    spike(b, [0, 0.2, -0.48], [0, 0.38, -0.04], 0.015, 0.075, 5, { color: AS, color2: K, sx: 0.8 });   // abdomen
    for (let i = 0; i < 3; i++) b.box(0.11 - i * 0.025, 0.02, 0.09, { y: 0.41 - i * 0.05, z: -0.12 - i * 0.11, rx: -0.4, color: AC });
    spike(b, [0, 0.36, -0.06], [0, 0.74, 0.1], 0.06, 0.042, 5, { color: A, color2: AS });              // thorax dressé
    b.cone(0.09, 0.12, 3, { y: 0.8, z: 0.13, rx: PI, sz: 0.6, color: AS, color2: AC });                // tête en triangle
    for (const sx of [-1, 1]) {
      eye(b, sx * 0.07, 0.845, 0.15, 0.032);
      seg(b, [sx * 0.03, 0.85, 0.1], [sx * 0.11, 1.0, -0.03], 0.014, { color: K });
    }
    const body = mesh(b, mat, r);
    const arms = [-1, 1].map((sx) => {
      const a = geo();
      seg(a, [0, 0, 0], [sx * 0.14, 0.1, 0.06], 0.045, { color: A });
      spike(a, [sx * 0.14, 0.08, 0.05], [sx * 0.12, 0.46, 0.38], 0.085, 0.004, 4, { color: 0xffffff, color2: RW, glow: 0.75, jitter: 0, sz: 0.3 });   // grandes faux blanches : élite
      seg(a, [sx * 0.14, 0.05, 0.1], [sx * 0.12, 0.44, 0.4], 0.026, { color: E, glow: 1, jitter: 0 });                 // liseré rouge du tranchant
      spike(a, [sx * 0.14, 0.1, 0.06], [sx * 0.2, 0.18, -0.08], 0.035, 0.004, 3, { color: RW, glow: 0.6 });
      return mesh(a, mat, body, sx * 0.06, 0.7, 0.1);
    });
    const legs = legSets(r, mat, DIAG, (l, sx, sz) => chain(l, [[sx * 0.05, 0.36, sz * 0.06 - 0.1], [sx * 0.22, 0.5, sz * 0.2 - 0.1], [sx * 0.28, 0, sz * 0.26 - 0.1]], 0.028, { color: AS, color2: A }));
    return (w, t, f) => {
      const p = w * 12;
      legs.forEach((l, i) => step(l, p + i * PI, 0.05, 0.05));
      body.position.y = abs(sin(p)) * 0.015; body.rotation.y = sin(p) * 0.05;
      arms.forEach((a, i) => { a.rotation.x = sin(t * 2 + i * 2) * 0.08 + f * 1.4; a.rotation.z = (i ? 1 : -1) * sin(t * 1.3) * 0.05; });
    };
  }),

  // ------------------------------------------------------------ boss
  // Le Glas : cloche de bronze noirci sur trois pattes, battant, fissure rouge
  glas: () => enemy(2.75, 1.05, (r, mat, g) => {
    const top = new THREE.Group(); r.add(top);
    const b = geo();
    b.cyl(0.2, 0.3, 0.2, 6, { y: 2.12, color: A, color2: AS });                          // joug
    b.cyl(0.1, 0.16, 0.12, 6, { y: 2.28, color: AS });
    eye(b, 0, 2.14, 0.24, 0.07);
    spike(b, [0, 2.3, 0], [0, 2.75, 0], 0.028, 0.006, 3, { color: K });
    spike(b, [0.1, 2.3, -0.05], [0.2, 2.55, -0.12], 0.02, 0.005, 3, { color: K });
    mesh(b, mat, top);
    // profil de la cloche [y, rayon] sous le pivot
    const P = [[-0.02, 0.14], [-0.13, 0.24], [-0.35, 0.44], [-0.82, 0.52], [-1.08, 0.64], [-1.24, 0.8], [-1.29, 0.77]];
    const C = [0x2e2218, 0x3a2a18, 0x4a341a, 0x5c401c, 0x76541f, 0xa67c2c, 0x5a421e];   // bronze franc, presque auto-éclairé : si haut, il serait délavé par la lampe
    const rAt = (y) => { for (let i = 0; i < P.length - 1; i++) if (y >= P[i + 1][0]) { const k = (y - P[i][0]) / (P[i + 1][0] - P[i][0]); return P[i][1] + (P[i + 1][1] - P[i][1]) * k; } return 0.77; };
    const c = geo();
    for (let i = 0; i < P.length - 1; i++) c.add(new THREE.CylinderGeometry(P[i][1], P[i + 1][1], P[i][0] - P[i + 1][0], 8, 1, true), { y: (P[i][0] + P[i + 1][0]) / 2, ry: PI / 8, color: C[i], color2: C[i + 1], glow: 0.85, jitter: 0.12 });
    c.cyl(0.14, 0.14, 0.03, 8, { y: -0.015, color: C[0] });
    c.add(new THREE.CylinderGeometry(rAt(-0.65) + 0.014, rAt(-0.71) + 0.014, 0.06, 8, 1, true), { y: -0.68, ry: PI / 8, color: 0x6a5634 });   // frette
    c.add(new THREE.CircleGeometry(0.78, 8), { rx: PI / 2, ry: PI / 8, y: -1.24, color: 0x1a0806 });               // gueule sombre
    c.add(new THREE.CircleGeometry(0.36, 6), { rx: PI / 2, y: -1.245, color: E, glow: 1 });                         // œil sous la cloche
    // fissure lumineuse sur la face avant + brèche en forme d'œil
    const F = [[0.08, -1.28], [-0.07, -1.08], [0.07, -0.92], [-0.05, -0.66], [0.06, -0.48], [0, -0.33]];
    const fp = ([x, y]) => [x, y, rAt(y) * 0.924 + 0.014];
    for (let i = 0; i < F.length - 1; i++) seg(c, fp(F[i]), fp(F[i + 1]), 0.075 - i * 0.009, { color: E, glow: 1, jitter: 0 }, 0.02);
    for (let i = 0; i < F.length - 2; i++) { const p = fp(F[i]), q = fp(F[i + 1]); seg(c, [-p[0], p[1], -p[2]], [-q[0], q[1], -q[2]], 0.07 - i * 0.009, { color: E, glow: 1, jitter: 0 }, 0.02); }   // la fissure court aussi dans le dos
    c.add(new THREE.CylinderGeometry(0.815, 0.8, 0.05, 8, 1, true), { y: -1.25, ry: PI / 8, color: E, color2: PAL.lave, glow: 1, jitter: 0 });   // lèvre rougeoyante
    c.box(0.2, 0.2, 0.02, { x: 0.01, y: -0.79, z: rAt(-0.79) * 0.924 + 0.024, rz: PI / 4, color: E, glow: 1, jitter: 0 });
    c.box(0.05, 0.14, 0.02, { x: 0.01, y: -0.79, z: rAt(-0.79) * 0.924 + 0.036, color: 0x1a0806, jitter: 0 });
    const bell = mesh(c, mat, top, 0, 2.0, 0);
    const k = geo();
    seg(k, [0, 0, 0], [0, -0.9, 0], 0.035, { color: K });
    k.sphere(0.14, 6, 4, { y: -0.98, color: AS, color2: K });
    eye(k, 0, -1.03, 0.1, 0.085);
    const clap = mesh(k, mat, bell, 0, -0.45, 0);
    const legs = [0, 1, 2].map((i) => {
      const a = -PI / 2 + i * 2.094, x = cos(a), z = sin(a), l = geo();
      const p0 = [x * 0.22, 2.12, z * 0.22], p1 = [x * 0.8, 2.42, z * 0.8], p2 = [x * 1.06, 1.15, z * 1.06], p3 = [x * 0.92, 0.06, z * 0.92];
      seg(l, p0, p1, 0.11, { color: A, color2: AS });
      seg(l, p1, p2, 0.095, { color: AS, color2: A });
      seg(l, p2, p3, 0.075, { color: AS, color2: A });
      l.box(0.17, 0.17, 0.17, { x: p1[0], y: p1[1], z: p1[2], ry: -a, color: AC });
      l.box(0.14, 0.14, 0.14, { x: p2[0], y: p2[1], z: p2[2], ry: -a, color: A });
      seg(l, [x * 0.86, 2.2, z * 0.86], [x * 1.0, 1.4, z * 1.0], 0.03, { color: AC });   // vérin
      l.cyl(0.06, 0.17, 0.1, 5, { x: p3[0], y: 0.05, z: p3[2], color: K });
      return mesh(l, mat, r);
    });
    g.userData.bell = bell; g.userData.clapper = clap;
    return (w, t, f) => {
      const p = w * 3.2;
      legs.forEach((l, i) => step(l, p + i * 2.094, 0.12, 0.14));
      top.position.set(sin(p) * 0.03, sin(p * 3) * 0.02, 0); top.rotation.z = sin(p) * 0.02;
      // la cloche sonne : oscillation amortie pilotée par l'impulsion fire (1→0)
      bell.rotation.x = sin(t * 1.2) * 0.05 + sin((1 - f) * 10) * f * 0.55;
      bell.rotation.z = cos(t * 0.9) * 0.04;
      clap.rotation.x = -bell.rotation.x * 1.5 + sin(t * 1.9 + 1) * 0.07;
    };
  }),

  // Mère Enclume : porteuse blindée, 4 plaques amovibles (userData.plates), 6 pattes lourdes
  enclume: () => enemy(1.95, 1.1, (r, mat, g) => {
    const body = new THREE.Group(); r.add(body);
    const b = geo();
    b.box(0.84, 0.5, 1.5, { y: 1.1, z: -0.1, color: AS, color2: K });                    // coque interne
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {                                // entrailles rougeoyantes (visibles sans plaque)
      b.plane(0.24, 0.5, 1, 1, { x: sx * 0.24, y: 1.356, z: sz * 0.37 - 0.1, color: E, glow: 0.95 });
      b.wall(0.5, 0.24, 1, 1, { x: sx * 0.425, y: 1.12, z: sz * 0.37 - 0.1, ry: sx * PI / 2, color: E, glow: 0.95 });
    }
    b.box(0.13, 0.1, 1.7, { y: 1.43, z: -0.1, color: A });                               // épine dorsale
    b.box(1.02, 0.1, 0.1, { y: 1.41, z: -0.1, color: A });
    b.cone(0.3, 0.62, 6, { y: 1.22, z: 0.93, rx: PI / 2, sz: 0.75, color: AC, color2: A });   // corne de l'enclume
    b.box(0.8, 0.34, 0.3, { y: 1.2, z: -0.98, color: A, color2: AS });                   // talon
    b.box(0.56, 0.36, 0.3, { y: 0.92, z: 0.7, color: AS, color2: K });                   // tête
    eye(b, 0, 0.95, 0.84, 0.13);
    eye(b, 0, 1.47, 0.7, 0.11);                                                          // œil frontal, visible d'en haut
    for (const sx of [-1, 1]) {
      eye(b, sx * 0.2, 0.86, 0.85, 0.045, { jitter: 0 });
      spike(b, [sx * 0.2, 0.78, 0.8], [sx * 0.09, 0.56, 1.04], 0.06, 0.01, 4, { color: AC });   // mandibules
      b.box(0.03, 0.05, 1.1, { x: sx * 0.41, y: 0.5, z: -0.1, color: PAL.braise, glow: 1 });    // lueur des trappes ventrales
    }
    b.box(0.56, 0.3, 1.0, { y: 0.76, z: -0.1, color: AS, color2: K });                   // taille
    b.box(0.8, 0.16, 1.3, { y: 0.56, z: -0.1, color: A, color2: AS });                   // ventre
    for (const sz of [-1, 1]) b.box(0.4, 0.03, 0.3, { y: 0.4, z: sz * 0.32 - 0.1, rx: sz * 0.45, color: AS });   // trappes entrouvertes
    for (const [x, z, h] of [[0, -0.42, 0.5], [0, -0.68, 0.36], [0, 0.2, 0.28]]) b.cyl(0.07, 0.095, h, 5, { x, by: 1.44, z, color: K, color2: AS });   // cheminées
    mesh(b, mat, body);
    const plates = [];
    for (const sz of [1, -1]) for (const sx of [-1, 1]) {
      const p = geo(), c2 = sz > 0 ? 0xaeb4c2 : 0x969cac;
      p.box(0.48, 0.07, 0.72, { x: sx * 0.26, y: -0.025, rz: -sx * 0.12, ...armor({ color2: c2 }) });
      p.box(0.07, 0.58, 0.72, { x: sx * 0.5, y: -0.33, rz: sx * 0.1, ...armor({ color2: c2 }) });
      p.box(0.5, 0.03, 0.05, { x: sx * 0.26, y: 0.0, z: -sz * 0.355, rz: -sx * 0.12, color: K });   // joint sombre entre plaques
      p.box(0.09, 0.06, 0.74, { x: sx * 0.535, y: -0.62, color: K });
      const m = mesh(p, mat, body, sx * 0.07, 1.46, sz * 0.38 - 0.1);
      m.userData.side = sx; plates.push(m);
    }
    g.userData.plates = plates;
    const L = (l, sx, z0, dz) => {
      const k = [sx * 0.84, 1.02, z0 + dz], f = [sx * 0.9, 0.08, z0 + dz * 1.6];
      seg(l, [sx * 0.3, 0.72, z0], k, 0.17, { color: A, color2: AS });
      seg(l, k, f, 0.14, { color: AS, color2: A });
      l.box(0.22, 0.1, 0.3, { x: f[0], y: 0.05, z: f[2], color: K });
    };
    const legs = legSets(r, mat, [[[-1, 0.4, 0.12], [1, -0.1, 0], [-1, -0.6, -0.12]], [[1, 0.4, 0.12], [-1, -0.1, 0], [1, -0.6, -0.12]]], L);
    return (w, t, f, s) => {
      const p = w * 3;
      legs.forEach((l, i) => step(l, p + i * PI, 0.1, 0.1));
      body.position.y = abs(sin(p)) * 0.025 - f * 0.06; body.rotation.z = sin(p) * 0.015;
      // les plaques s'entrouvrent comme des élytres quand elle largue ses tiques
      plates.forEach((m, i) => { m.rotation.z = m.userData.side * (f * 0.3 + abs(sin(p * 2 + i)) * 0.012); });
    };
  }),

  // L'Archange : séraphin volant, masque à œil unique, 6 ailes-panneaux, auréole, bouclier sphérique
  archange: () => enemy(2.5, 0.7, (r, mat, g) => {
    shadow(g, 0.62);
    const hov = new THREE.Group(); r.add(hov);
    const b = geo();
    b.cyl(0.25, 0.1, 0.5, 6, { y: 0.14, sz: 0.65, color: AC, color2: A });               // buste
    b.box(0.6, 0.08, 0.2, { y: 0.41, color: AS });
    for (const sx of [-1, 1]) b.cone(0.09, 0.2, 4, { x: sx * 0.31, y: 0.5, rz: -sx * 0.5, color: AC });
    b.box(0.06, 0.2, 0.05, { y: 0.18, z: 0.14, color: H, glow: 1, jitter: 0 });          // cœur holographique
    b.cone(0.1, 0.72, 5, { y: -0.46, rx: PI, color: K, color2: AS });                    // traîne effilée
    b.cyl(0.085, 0.07, 0.04, 5, { y: -0.27, color: AC });
    seg(b, [0, 0.44, 0], [0, 0.54, 0.02], 0.07, { color: K });
    b.sphere(0.13, 6, 4, { y: 0.67, z: 0.03, sy: 1.35, sz: 0.75, color: 0xe2e8f2, color2: A, jitter: 0.02 });   // masque lisse
    eye(b, 0, 0.68, 0.125, 0.048);
    for (const k of [-1, 0, 1]) spike(b, [k * 0.06, 0.76, -0.05], [k * 0.15, 1.0 - abs(k) * 0.07, -0.12], 0.04, 0.005, 3, { color: AS });
    mesh(b, mat, hov);
    const a = geo();
    for (const sx of [-1, 1]) {
      chain(a, [[sx * 0.3, 0, 0], [sx * 0.38, -0.3, 0.03], [sx * 0.34, -0.58, 0.12]], [0.05, 0.04], { color: AS, color2: A });
      spike(a, [sx * 0.34, -0.58, 0.12], [sx * 0.3, -0.8, 0.2], 0.03, 0.004, 3, { color: AC });
    }
    const arms = mesh(a, mat, hov, 0, 0.4, 0);
    const h = geo().torus(0.3, 0.026, 3, 8, { color: H, glow: 1, jitter: 0 });
    for (let i = 0; i < 4; i++) h.sphere(0.05, 4, 2, { x: cos(i * PI / 2) * 0.3, y: sin(i * PI / 2) * 0.3, sx: 0.6, sy: 1.8, rz: i * PI / 2 - PI / 2, color: PAL.foudre, glow: 1, jitter: 0 });
    const halo = mesh(h, mat, hov, 0, 0.74, -0.14);
    const ANG = [0.95, 0.2, -0.55], LEN = [1.0, 1.15, 0.8], wings = [];
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
      const wg = geo(), L = LEN[k];
      wg.box(L + 0.12, 0.045, 0.045, { x: sx * (L / 2 + 0.06), y: 0.13, color: AC });    // longeron
      for (let j = 0; j < 2; j++) wg.box(L / 2 - 0.04, 0.25 - j * 0.05, 0.02, { x: sx * (0.14 + (j + 0.5) * L / 2), y: j * 0.025, color: j ? 0x8ff4ff : H, color2: 0x1a4a78, glow: 0.85, jitter: 0.03 });   // pennes cyan lumineuses : vole
      spike(wg, [sx * (L + 0.1), 0.13, 0], [sx * (L + 0.34), 0.08, 0], 0.03, 0.003, 3, { color: AC });
      const m = mesh(wg, mat, hov, sx * 0.12, 0.28, -0.13);
      m.userData = { sx, k }; m.rotation.z = sx * ANG[k]; wings.push(m);
    }
    const sh = shieldMesh(g, 1.6, 1.45, false);
    g.userData.wings = wings; g.userData.halo = halo;
    return (w, t, f) => {
      hov.position.y = 1.4 + sin(t * 1.3) * 0.07; hov.rotation.x = sin(t * 0.8) * 0.04;
      halo.rotation.z = t * 0.9;
      arms.rotation.x = sin(t * 1.1) * 0.06 - f * 0.9;
      for (const m of wings) {
        const { sx, k } = m.userData, q = t * 1.5 - k * 0.6;
        m.rotation.z = sx * (ANG[k] + sin(q + 1) * 0.07 + f * 0.22 * (1 - k));
        m.rotation.y = sx * sin(q) * 0.28;
      }
      sh.scale.setScalar(1 + sin(t * 2.1) * 0.01 + f * 0.04);
    };
  }),
};

export const ENEMY_MODEL_IDS = Object.keys(ENEMIES);
export function buildEnemyModel(id) { return ENEMIES[id] ? ENEMIES[id]() : null; }

// ---------------------------------------------------------------- décors de maquette
function sapin(b, R, snow) {
  const h = 0.7 + R() * 0.6, n = h > 1 || R() > 0.6 ? 3 : 2, th = h * (0.84 - 0.7 * (n - 1) / n), k = 0.82 + h * 0.2;
  b.cyl(0.035, 0.055, h * 0.3, 5, { by: 0, color: PAL.boisSombre, color2: 0x1c120c });
  for (let i = 0; i < n; i++) {
    b.cone((0.3 - 0.1 * i) * k, th, 6, { by: h * (0.16 + 0.7 * i / n), ry: R() * 3, rz: (R() - 0.5) * 0.08, color: snow ? PAL.neige : 0x3a5a3c, color2: snow ? PAL.sapin : 0x16261c, jitter: 0.1 });
  }
  if (snow) b.cone(0.07 * k, th * 0.4, 5, { by: h * 0.86 - th * 0.18, color: PAL.neige, jitter: 0.02 });
}
function rocher(b, R, snow) {
  const n = 2 + (R() * 2 | 0);
  for (let i = 0; i < n; i++) {
    const r = i ? 0.09 + R() * 0.08 : 0.17 + R() * 0.08, a = R() * 6.28, d = i ? 0.15 + R() * 0.1 : 0;
    const o = { x: cos(a) * d, y: r * 0.35, z: sin(a) * d, rx: (R() - 0.5) * 1.2, ry: R() * 6, rz: (R() - 0.5) * 1.2, sx: 1.1 + R() * 0.5, sy: 0.65 + R() * 0.3, sz: 0.85 + R() * 0.3 };
    ico(b, r, { ...o, color: PAL.roche, color2: 0x2e2e36, jitter: 0.14 });
    if (snow) b.sphere(r * 0.85, 6, 3, { x: o.x, y: o.y + r * 0.5, z: o.z, sx: o.sx, sy: 0.4, ry: o.ry, color: PAL.neige, color2: 0x9ab0c8, jitter: 0.03 });
  }
}

const PROPS = {
  // la cabane à défendre : rondins, toit sombre, cheminée, fenêtres éclairées
  cabane: (b) => {
    const W = PAL.bois, W2 = 0x7a5636, WD = PAL.boisSombre, WC = PAL.boisClair, F = PAL.flamme;
    b.box(0.86, 0.04, 0.86, { by: 0, color: PAL.roche, color2: 0x34343c });
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {                               // rondins croisés
      b.box(0.82, 0.125, 0.09, { y: 0.1 + i * 0.13, z: s * 0.33, color: i % 2 ? W : W2, color2: WD });
      b.box(0.09, 0.125, 0.82, { y: 0.14 + i * 0.13, x: s * 0.33, color: i % 2 ? W2 : W, color2: WD });
    }
    for (const s of [-1, 1]) {
      b.box(0.5, 0.5, 0.07, { y: 0.43, z: s * 0.33, rz: PI / 4, color: W, color2: WD });   // pignons
      b.box(0.34, 0.05, 0.94, { x: s * 0.118, y: 0.715, rz: -s * PI / 4, color: 0x3a3240, color2: 0x241e2a, jitter: 0.1 });   // toit (2 rangs)
      b.box(0.38, 0.05, 1.0, { x: s * 0.3, y: 0.5, rz: -s * PI / 4, color: 0x2c2632, color2: 0x18141c, jitter: 0.1 });
      b.box(0.03, 0.14, 0.17, { x: s * 0.385, y: 0.27, z: 0.02, color: F, glow: 1, jitter: 0 });   // fenêtres latérales
    }
    b.box(0.07, 0.07, 1.0, { y: 0.835, rz: PI / 4, color: WD });                         // faîtière
    b.box(0.15, 0.52, 0.15, { x: -0.2, by: 0.45, z: -0.16, color: PAL.roche, color2: 0x3c3c44, jitter: 0.12 });   // cheminée
    b.box(0.19, 0.04, 0.19, { x: -0.2, y: 0.985, z: -0.16, color: 0x44444c });
    b.box(0.09, 0.02, 0.09, { x: -0.2, y: 1.01, z: -0.16, color: PAL.braise, glow: 1, jitter: 0 });
    b.box(0.17, 0.27, 0.03, { x: -0.15, y: 0.175, z: 0.385, color: WD, color2: 0x1c120c });   // porte
    b.box(0.23, 0.035, 0.04, { x: -0.15, y: 0.33, z: 0.385, color: WC });
    b.box(0.022, 0.022, 0.022, { x: -0.09, y: 0.17, z: 0.405, color: PAL.laiton });
    b.box(0.26, 0.03, 0.1, { x: -0.15, y: 0.045, z: 0.46, color: PAL.roche });           // marche
    b.box(0.18, 0.15, 0.03, { x: 0.17, y: 0.26, z: 0.385, color: F, glow: 1, jitter: 0 });   // fenêtre chaude
    b.box(0.022, 0.15, 0.04, { x: 0.17, y: 0.26, z: 0.385, color: WD });
    b.box(0.18, 0.022, 0.04, { x: 0.17, y: 0.26, z: 0.385, color: WD });
    b.box(0.22, 0.025, 0.05, { x: 0.17, y: 0.175, z: 0.39, color: WC });
    b.box(0.07, 0.07, 0.03, { y: 0.58, z: 0.36, color: PAL.braise, glow: 0.9, jitter: 0 });   // lucarne
  },
  // capsule de largage plantée de travers dans son cratère
  capsule: (b, R) => {
    b.cyl(0.3, 0.47, 0.08, 7, { by: 0, color: 0x4a3a2c, color2: PAL.terre, jitter: 0.12 });
    b.cyl(0.27, 0.3, 0.02, 7, { y: 0.078, color: 0x16121a });
    for (let i = 0; i < 3; i++) { const a = i * 2.3 + 1; ico(b, 0.05 + i * 0.012, { x: cos(a) * 0.4, y: 0.03, z: sin(a) * 0.4, color: PAL.roche, color2: 0x2e2e36 }); }
    const p = geo();
    p.cyl(0.17, 0.2, 0.42, 6, { by: 0, color: AC, color2: A });
    p.cyl(0.12, 0.17, 0.12, 6, { by: 0.42, color: A });
    p.cyl(0.15, 0.09, 0.13, 6, { by: 0.54, color: K, color2: AS });                      // tuyère
    p.cyl(0.21, 0.21, 0.05, 6, { y: 0.3, color: AS });
    p.sphere(0.045, 4, 2, { y: 0.47, z: 0.17, color: E, glow: 1, jitter: 0 });           // voyant rouge
    for (let i = 0; i < 3; i++) {                                                        // panneaux ouverts en pétales
      const a = i * 2.094 + 0.9, d = 0.2 + 0.12 * sin(0.95);
      p.box(0.02, 0.24, 0.18, { x: cos(a) * d, y: 0.1 + 0.12 * cos(0.95), z: sin(a) * d, rz: -0.95, ry: -a, color: AS, color2: A });
    }
    tilt(p, 0.22, 0, 0.42, 0.05, 0.03, 0);
    b.merge(p);
  },
  sapin: (b, R) => sapin(b, R, false),
  arbre_mort: (b, R) => {
    const h = 0.6 + R() * 0.35, lx = (R() - 0.5) * 0.2, lz = (R() - 0.5) * 0.2, C = 0x564a40, C2 = 0x241c18;
    spike(b, [0, 0, 0], [lx, h, lz], 0.065, 0.022, 5, { color: C, color2: C2 });
    for (let i = 0; i < 3; i++) {
      const k = 0.42 + i * 0.2, a = R() * 2 + i * 2.1, L = 0.2 + R() * 0.14, p = [lx * k, h * k, lz * k];
      const q = [p[0] + cos(a) * L, p[1] + L * (0.6 + R() * 0.5), p[2] + sin(a) * L];
      spike(b, p, q, 0.026, 0.008, 3, { color: C });
      spike(b, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [q[0] + cos(a + 1.3) * 0.09, q[1] + 0.02, q[2] + sin(a + 1.3) * 0.09], 0.014, 0.005, 3, { color: C });
    }
  },
  rocher: (b, R) => rocher(b, R, false),
  souche: (b, R) => {
    b.cyl(0.11, 0.15, 0.16, 6, { by: 0, color: PAL.bois, color2: PAL.boisSombre });
    b.cyl(0.095, 0.095, 0.012, 6, { y: 0.163, color: PAL.boisClair, jitter: 0.03 });
    b.cyl(0.04, 0.04, 0.012, 6, { y: 0.167, color: PAL.bois });
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + R() * 0.8; spike(b, [cos(a) * 0.1, 0.07, sin(a) * 0.1], [cos(a) * 0.27, 0, sin(a) * 0.27], 0.045, 0.012, 3, { color: PAL.boisSombre }); }
    const a = R() * 6.28, x = cos(a) * 0.21, z = sin(a) * 0.21;                          // champignon rouge
    b.cyl(0.014, 0.018, 0.07, 4, { x, by: 0, z, color: PAL.os });
    b.cone(0.045, 0.04, 5, { x, y: 0.085, z, color: 0xb02a22 });
  },
  buisson: (b, R) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + R(), d = i ? 0.13 : 0, r = i ? 0.12 + R() * 0.05 : 0.17;
      ico(b, r, { x: cos(a) * d, y: r * 0.6, z: sin(a) * d, ry: R() * 6, sy: 0.85, color: PAL.herbe, color2: 0x1e3020, jitter: 0.12 });
    }
    for (let i = 0; i < 4; i++) { const a = R() * 6.28, y = 0.1 + R() * 0.12; b.box(0.03, 0.03, 0.03, { x: cos(a) * 0.19, y, z: sin(a) * 0.19, color: 0xb02a2a, glow: 0.3 }); }
  },
  // carcasse rouillée de machine à moitié enterrée
  epave: (b, R) => {
    const p = geo();
    p.sphere(0.3, 6, 4, { sy: 0.6, sz: 1.2, color: 0x6e3a20, color2: 0x2a2630, jitter: 0.18 });
    p.box(0.34, 0.05, 0.3, { y: 0.17, z: -0.05, rx: 0.2, color: AS, jitter: 0.12 });
    p.cyl(0.09, 0.09, 0.05, 6, { y: 0.05, z: 0.33, rx: PI / 2, color: K });
    p.sphere(0.055, 4, 2, { y: 0.05, z: 0.355, color: 0x3a1410 });                       // œil mort
    tilt(p, -0.25, (R() - 0.5) * 0.8, 0.35, 0, 0.06, 0);
    b.merge(p);
    chain(b, [[-0.2, 0.05, -0.1], [-0.34, 0.44, -0.16], [-0.46, 0.3, 0]], 0.045, { color: 0x6e3a20, color2: K });   // patte dressée
    seg(b, [0.18, 0, 0.2], [0.3, 0.16, 0.3], 0.025, { color: K });
    b.box(0.22, 0.02, 0.15, { x: 0.3, y: 0.03, z: -0.22, ry: 0.5, rz: 0.25, color: 0x6e3a20, color2: AS });
  },
  roseaux: (b, R) => {
    const n = 6 + (R() * 3 | 0);
    for (let i = 0; i < n; i++) {
      const a = R() * 6.28, d = R() * 0.22, x = cos(a) * d, z = sin(a) * d, h = 0.35 + R() * 0.4, lx = (R() - 0.5) * 0.14, lz = (R() - 0.5) * 0.14;
      spike(b, [x, 0, z], [x + lx, h, z + lz], 0.02, 0.008, 3, { color: 0x8a9050, color2: 0x34442a });
      if (i % 2 === 0) b.box(0.045, 0.1, 0.045, { x: x + lx * 0.84, y: h * 0.84, z: z + lz * 0.84, color: PAL.boisSombre });
    }
  },
  tronc_noye: (b, R) => {
    const C = 0x40362c, C2 = 0x18140f;
    spike(b, [-0.42, 0, 0.08], [0.4, 0.13, -0.06], 0.1, 0.075, 6, { color: C, color2: C2 });
    spike(b, [0.1, 0.1, -0.02], [0.22, 0.36, 0.08], 0.032, 0.01, 3, { color: C });
    spike(b, [-0.14, 0.07, 0.04], [-0.2, 0.24, -0.1], 0.026, 0.008, 3, { color: C });
    b.box(0.22, 0.03, 0.1, { x: 0.12, y: 0.17, z: -0.03, rz: 0.16, color: 0x4a6a3a });   // mousse
  },
  nenuphar: (b, R) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.2 + R(), d = i ? 0.2 + R() * 0.08 : 0, r = i ? 0.1 + R() * 0.04 : 0.15;
      b.cyl(r, r * 0.9, 0.015, 7, { x: cos(a) * d, y: 0.014 + i * 0.004, z: sin(a) * d, ry: R() * 6, color: i % 2 ? 0x3e6a40 : 0x4a7a44, color2: 0x1e3a2a });
    }
    b.cone(0.05, 0.06, 5, { y: 0.05, rx: PI, color: 0xd8a8a8, color2: PAL.os });
    b.sphere(0.022, 4, 2, { y: 0.075, color: PAL.flamme, glow: 0.6 });
  },
  rocher_neige: (b, R) => rocher(b, R, true),
  sapin_neige: (b, R) => sapin(b, R, true),
  congere: (b, R) => {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.3 + R(), d = i ? 0.2 : 0, r = i ? 0.17 + R() * 0.08 : 0.3;
      b.sphere(r, 6, 3, { x: cos(a) * d, z: sin(a) * d, sy: 0.4 + R() * 0.15, sx: 1.2, ry: R() * 3, color: PAL.neige, color2: 0x8ea4c0, jitter: 0.04 });
    }
  },
  // aiguille de roche noire, fissures de lave
  pic_cendre: (b, R) => {
    const h = 0.9 + R() * 0.4, lx = (R() - 0.5) * 0.2, lz = (R() - 0.5) * 0.2, o = { color: 0x1c181e, color2: PAL.cendre, jitter: 0.15 };
    spike(b, [0, 0, 0], [lx, h, lz], 0.22, 0.01, 5, o);
    spike(b, [0.16, 0, 0.1], [0.3, h * 0.45, 0.2], 0.12, 0.01, 4, o);
    spike(b, [-0.15, 0, -0.1], [-0.27, h * 0.3, -0.17], 0.09, 0.01, 4, o);
    for (const k of [0, 2, 3]) {                                                         // une fissure par face
      const th = 0.628 + k * 1.2566, pt = (y, off) => { const q = 0.809 * 0.22 * (1 - y / h) + 0.01; return [sin(th) * q + cos(th) * off + lx * y / h, y, cos(th) * q - sin(th) * off + lz * y / h]; };
      const ys = [0.02, 0.16 + R() * 0.06, 0.34, 0.5 + R() * 0.1].map((v) => v * h);
      for (let j = 0; j < 3; j++) seg(b, pt(ys[j], j % 2 ? 0.025 : -0.03), pt(ys[j + 1], j % 2 ? -0.02 : 0.025), 0.04 - j * 0.008, { color: PAL.flamme, color2: PAL.lave, glow: 1, jitter: 0 }, 0.02);
    }
  },
  debris: (b, R) => {
    b.cyl(0.22, 0.27, 0.012, 7, { y: 0.012, color: 0x1e1814 });                           // sol calciné
    for (let i = 0; i < 4; i++) {
      const a = i * 1.6 + R(), d = 0.06 + R() * 0.14;
      b.box(0.2 + R() * 0.14, 0.025, 0.12 + R() * 0.1, { x: cos(a) * d, y: 0.07 + R() * 0.1, z: sin(a) * d, rx: (R() - 0.5) * 1.6, ry: R() * 3, rz: (R() - 0.5) * 1.6, color: i % 2 ? AS : 0x7a4022, color2: K, jitter: 0.15 });
    }
    chain(b, [[-0.1, 0, 0.1], [-0.05, 0.3, 0.02], [0.1, 0.37, -0.05]], 0.04, { color: K });
    for (let i = 0; i < 3; i++) b.box(0.04, 0.035, 0.04, { x: (R() - 0.5) * 0.36, y: 0.035, z: (R() - 0.5) * 0.36, color: PAL.braise, glow: 1, jitter: 0 });
  },
  // côtes d'une machine géante
  os_geant: (b, R) => {
    const C = 0xaab4c4, C2 = 0x56607a;
    seg(b, [0, 0.03, -0.42], [0, 0.07, 0.42], 0.1, { color: C2 });
    for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) {
      const z = (i - 1) * 0.3, s = [0.78, 1, 0.66][i] * (0.9 + R() * 0.2), cut = R() < 0.2 ? 2 : 3;
      const P = [[sx * 0.04, 0.04, z], [sx * 0.38 * s, 0.3 * s, z + 0.03], [sx * 0.37 * s, 0.62 * s, z + 0.02], [sx * 0.15 * s, 0.84 * s, z - 0.02]], w = [0.045, 0.034, 0.024, 0.006];
      for (let j = 0; j < cut; j++) spike(b, P[j], P[j + 1], w[j], w[j + 1], 3, { color: j === 2 ? C : 0x8e98ac, color2: j ? 0x8e98ac : C2 });
    }
  },
  ferraille: (b, R) => {
    b.box(0.14, 0.022, 0.1, { y: 0.025, rx: 0.2, ry: R() * 3, color: PAL.fer, color2: PAL.ferSombre });
    b.cyl(0.055, 0.055, 0.025, 6, { x: 0.04, y: 0.06, z: 0.02, rx: 0.6, rz: 0.3, color: PAL.laiton, color2: 0x6a5220 });   // rouage de laiton
    spike(b, [-0.09, 0.02, 0.06], [0.02, 0.08, -0.06], 0.02, 0.02, 5, { color: PAL.cuivre });
    b.box(0.055, 0.055, 0.055, { x: -0.04, y: 0.035, z: -0.04, rx: 0.6, ry: 0.5, color: PAL.acier });
    b.box(0.02, 0.02, 0.02, { x: 0.05, y: 0.09, z: 0.03, color: 0xf0d890, glow: 0.9, jitter: 0 });   // éclat
  },
  // noyau de séraphe : octaèdre cyan cerclé de laiton (tourne)
  noyau: (b) => {
    b.sphere(0.075, 4, 2, { y: 0.18, sy: 1.3, color: H, glow: 1, jitter: 0 });
    b.torus(0.11, 0.016, 3, 8, { y: 0.18, rx: PI / 2 + 0.35, color: PAL.laiton });
    b.torus(0.11, 0.016, 3, 8, { y: 0.18, ry: PI / 2, rz: 0.3, color: PAL.laiton, color2: 0x6a5220 });
    return { anim: (m, t) => { m.rotation.y = t * 1.5; m.position.y = sin(t * 2.2) * 0.02; } };
  },
  poteau: (b, R) => {
    const p = geo(), lean = (R() - 0.5) * 0.24;
    p.box(0.055, 0.56, 0.055, { by: 0, color: PAL.bois, color2: PAL.boisSombre });
    p.box(0.3, 0.085, 0.028, { x: 0.08, y: 0.46, z: 0.035, rz: 0.06, color: PAL.boisClair });
    p.box(0.25, 0.075, 0.028, { x: -0.07, y: 0.33, z: 0.035, rz: -0.1, color: 0x8a6840 });
    tilt(p, lean * 0.5, (R() - 0.5) * 0.6, lean);
    b.merge(p);
    ico(b, 0.05, { x: 0.06, y: 0.02, z: -0.05, color: PAL.roche, color2: 0x2e2e36 });
  },
  barriere: (b, R) => {
    for (const sx of [-1, 1]) b.box(0.06, 0.32 + R() * 0.05, 0.06, { x: sx * 0.36, by: 0, rz: (R() - 0.5) * 0.14, color: PAL.bois, color2: PAL.boisSombre });
    seg(b, [-0.46, 0.24, 0.035], [0.46, 0.22 + R() * 0.04, 0.035], 0.05, { color: PAL.boisClair }, 0.028);
    seg(b, [-0.46, 0.12, 0.035], R() > 0.6 ? [0.1, 0.03, 0.08] : [0.46, 0.13, 0.035], 0.05, { color: 0x8a6840 }, 0.028);
  },
  lanterne_sol: (b) => {
    b.cyl(0.06, 0.07, 0.025, 6, { by: 0, color: PAL.ferSombre });
    b.box(0.08, 0.1, 0.08, { y: 0.08, color: PAL.flamme, color2: PAL.braise, glow: 1, jitter: 0 });
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(0.016, 0.11, 0.016, { x: x * 0.042, y: 0.08, z: z * 0.042, color: PAL.ferSombre });
    b.cone(0.08, 0.05, 4, { y: 0.16, ry: PI / 4, color: PAL.ferSombre });
    b.torus(0.03, 0.009, 3, 6, { y: 0.205, color: PAL.fer });
  },
};

export const PROP_IDS = Object.keys(PROPS);
/** Décor de maquette (1 Mesh). seed : variation déterministe de forme. */
export function buildProp(id, seed = 0) {
  if (!PROPS[id]) return null;
  const b = geo(), extra = PROPS[id](b, rng(seed, id)) || {};
  const g = new THREE.Group(), mat = psxMaterial(), m = new THREE.Mesh(b.build(), mat), bb = m.geometry.boundingBox;
  g.add(m);
  g.userData.mats = [mat]; g.userData.height = bb.max.y;
  g.userData.radius = max(bb.max.x, -bb.min.x, bb.max.z, -bb.min.z);
  if (extra.anim) g.userData.anim = (t) => extra.anim(m, t);
  return g;
}
