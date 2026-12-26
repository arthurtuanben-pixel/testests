// La maquette : plateau 7 × 9 posé sur la table, cases, chemin, décor, surbrillances, météo.
import { THREE, psxMaterial, G } from './psx.js';
import { geo } from './geo.js';
import { TEX } from './textures.js';
import { PAL } from './palette.js';
import { COLS, ROWS, cellX, cellZ } from './data/zones.js';
import { propModel } from './models.js';

export const BOARD_Y = 0.22; // hauteur de la surface de jeu au-dessus de la table
export const PATH_Y = BOARD_Y - 0.09; // fond du chemin, creusé dans la maquette

function shade(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return c.getHex(); }

export class Board {
  constructor(sim) {
    this.sim = sim;
    this.zone = sim.zone;
    this.group = new THREE.Group();
    this._build();
    this._buildHighlights();
    this._buildWeather();
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_Y);
    this.hit = new THREE.Vector3();
  }

  _build() {
    const z = this.zone, pal = z.palette, sim = this.sim;
    const W = COLS, D = ROWS;
    // cadre en bois de la maquette
    const fr = geo();
    const fw = 0.28, fh = BOARD_Y + 0.1;
    fr.box(W + fw * 2 + 0.1, 0.1, D + fw * 2 + 0.1, { by: 0, color: PAL.boisSombre, color2: 0x1a120c });
    fr.box(W + fw * 2, fh, fw, { by: 0, z: -(D / 2 + fw / 2), color: PAL.bois, color2: PAL.boisSombre });
    fr.box(W + fw * 2, fh, fw, { by: 0, z: (D / 2 + fw / 2), color: PAL.bois, color2: PAL.boisSombre });
    fr.box(fw, fh, D, { by: 0, x: -(W / 2 + fw / 2), color: PAL.bois, color2: PAL.boisSombre });
    fr.box(fw, fh, D, { by: 0, x: (W / 2 + fw / 2), color: PAL.bois, color2: PAL.boisSombre });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) fr.box(0.14, 0.05, 0.14, { by: fh, x: sx * (W / 2 + fw / 2), z: sz * (D / 2 + fw / 2), color: PAL.laiton });
    this.group.add(new THREE.Mesh(fr.build(), psxMaterial({ map: TEX.wood() })));

    // cases : sol en relief, chemin creusé d'une teinte franchement différente
    const tg = geo(), pg = geo();
    const isPath = (c, r) => c >= 0 && c < COLS && r >= 0 && r < ROWS && ['chemin', 'largage', 'cabane'].includes(sim.grid[r][c].type);
    const edge = pal.edge ?? shade(pal.path, 0.4), eg = pal.edgeGlow || 0;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const cell = sim.grid[r][c];
      const x = cellX(c), zz = cellZ(r);
      const alt = (c + r) % 2 === 0;
      if (isPath(c, r)) {
        const col = cell.type === 'largage' ? (pal.drop ?? shade(pal.path, 0.45)) : cell.type === 'cabane' ? (pal.home ?? PAL.boisClair) : alt ? pal.path : (pal.path2 ?? shade(pal.path, 0.9));
        pg.box(1, PATH_Y, 1, { by: 0, x, z: zz, color: col, color2: shade(col, 0.5), jitter: 0.05 });
        // liseré : une bordure nette de chaque côté qui touche le sol, elle dessine le tracé
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (isPath(c + dc, r + dr)) continue;
          const w = 0.09, home = cell.type === 'cabane';
          pg.box(dc ? w : 1, 0.022, dr ? w : 1, { by: PATH_Y - 0.004, x: x + dc * (0.5 - w / 2), z: zz + dr * (0.5 - w / 2), color: home ? PAL.laiton : edge, glow: home ? 0.35 : eg, jitter: 0 });
        }
      } else {
        tg.box(0.98, BOARD_Y, 0.98, { by: 0, x, z: zz, color: alt ? pal.ground : pal.ground2, color2: shade(pal.ground2, 0.4), jitter: 0.06 });
      }
    }
    // chevrons : le sens de marche des machines (discrets mais contrastés)
    const seen = new Set(), chev = pal.chev ?? shade(pal.path, 0.55);
    for (const p of sim.paths) for (let i = 1; i < p.cells.length - 1; i++) {
      const [c, r] = p.cells[i]; const k = c + r * COLS; if (seen.has(k)) continue; seen.add(k);
      const [c2, r2] = p.cells[i + 1];
      const th = Math.atan2(c2 - c, r2 - r), cs = Math.cos(th), sn = Math.sin(th);
      for (const sd of [-1, 1]) { // deux barrettes en « V », pointe vers l'aval
        const lx = sd * 0.1, lz = -0.02;
        pg.box(0.085, 0.014, 0.3, { by: PATH_Y - 0.002, x: cellX(c) + lx * cs + lz * sn, z: cellZ(r) - lx * sn + lz * cs, ry: th - sd * 0.8, color: chev, jitter: 0 });
      }
    }
    // case de largage : cible brûlée cerclée de rouge ; un repère additif y pulse (voir update)
    this.dropMarks = [];
    const mk = new THREE.RingGeometry(0.34, 0.46, 4); mk.rotateX(-Math.PI / 2); mk.rotateY(Math.PI / 4);
    this.dropMat = new THREE.MeshBasicMaterial({ color: 0xff4a2a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    for (const p of sim.paths) {
      const [c, r] = p.cells[0]; const x = cellX(c), zz = cellZ(r);
      pg.add(new THREE.RingGeometry(0.2, 0.28, 8), { rx: -Math.PI / 2, x, y: PATH_Y + 0.012, z: zz, color: 0xff4a2a, glow: 0.9, jitter: 0 });
      for (let a = 0; a < 4; a++) pg.box(0.07, 0.014, 0.16, { by: PATH_Y - 0.002, x: x + Math.sin(a * Math.PI / 2) * 0.37, z: zz + Math.cos(a * Math.PI / 2) * 0.37, ry: a * Math.PI / 2, color: 0xff4a2a, glow: 0.9, jitter: 0 });
      const m = new THREE.Mesh(mk, this.dropMat); m.position.set(x, PATH_Y + 0.03, zz); m.renderOrder = 4;
      this.group.add(m); this.dropMarks.push(m);
    }
    const groundTex = z.decor.ground === 'herbe' ? TEX.grass() : TEX.dirt();
    this.group.add(new THREE.Mesh(tg.build(), psxMaterial({ map: groundTex })));
    this.group.add(new THREE.Mesh(pg.build(), psxMaterial({ map: TEX.dirt() })));

    // décor sur les cases bloquées
    this.props = [];
    z.blocks.forEach(([c, r], i) => {
      const id = z.decor.props[i % z.decor.props.length];
      const p = propModel(id, i + 1);
      p.position.set(cellX(c), BOARD_Y, cellZ(r));
      p.rotation.y = (i * 2.399) % 6.28;
      this.group.add(p); this.props.push(p);
    });
    // cabane miniature à l'arrivée
    const [cc, cr] = sim.paths[0].cells[sim.paths[0].cells.length - 1];
    this.cabane = propModel('cabane');
    this.cabane.position.set(cellX(cc), PATH_Y, cellZ(cr) + 0.05);
    this.cabane.rotation.y = Math.PI; // la porte fait face au chemin
    this.group.add(this.cabane);
    this.cabanePos = new THREE.Vector3(cellX(cc), BOARD_Y, cellZ(cr));
    // repère doré de la case à défendre (pendant du repère rouge de largage)
    this.homeMat = new THREE.MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    const hm = new THREE.Mesh(this.dropMarks[0].geometry, this.homeMat); hm.position.set(cellX(cc), PATH_Y + 0.03, cellZ(cr)); hm.scale.setScalar(1.08); hm.renderOrder = 4;
    this.group.add(hm);
    // capsules de largage (apparaissent à l'impact)
    this.pods = sim.paths.map((p) => {
      const g = propModel('capsule');
      g.position.set(p.pts[0].x, PATH_Y, p.pts[0].z - 0.1);
      g.visible = false;
      this.group.add(g);
      return g;
    });
  }

  _buildHighlights() {
    // un quad par case, additif
    const g = new THREE.PlaneGeometry(0.9, 0.9); g.rotateX(-Math.PI / 2);
    this.hlMatOk = new THREE.MeshBasicMaterial({ color: 0xecc766, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
    this.hlMatHover = new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false });
    this.hlMatBad = new THREE.MeshBasicMaterial({ color: 0xdd3c40, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
    this.hl = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const m = new THREE.Mesh(g, this.hlMatOk);
      m.position.set(cellX(c), BOARD_Y + 0.02, cellZ(r));
      m.visible = false; m.renderOrder = 5;
      this.group.add(m); this.hl.push(m);
    }
    // anneau de portée
    const ring = new THREE.RingGeometry(0.965, 1, 40); ring.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.ring.visible = false; this.ring.renderOrder = 6;
    this.group.add(this.ring);
    const disc = new THREE.CircleGeometry(1, 32); disc.rotateX(-Math.PI / 2);
    this.disc = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: 0xffb050, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.disc.visible = false; this.disc.renderOrder = 5;
    this.group.add(this.disc);
    // curseur de case (cadre)
    const cur = new THREE.RingGeometry(0.56, 0.66, 4); cur.rotateX(-Math.PI / 2); cur.rotateY(Math.PI / 4);
    this.cursor = new THREE.Mesh(cur, new THREE.MeshBasicMaterial({ color: 0xfff1dc, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.cursor.visible = false; this.cursor.renderOrder = 7;
    this.group.add(this.cursor);
    this.validSet = null;
  }

  /** Affiche les cases valides (liste {c,r}) ou efface (null). */
  showValid(cells) {
    for (const m of this.hl) m.visible = false;
    this.validSet = null;
    if (!cells) return;
    this.validSet = new Set();
    for (const { c, r } of cells) { const m = this.hl[c + r * COLS]; m.visible = true; m.material = this.hlMatOk; this.validSet.add(c + r * COLS); }
  }
  /** Survol d'une case. ok : valide ? range : rayon à dessiner (0 = aucun) */
  hover(cell, ok, range = 0, zoneRadius = 0) {
    if (this._hov !== undefined && this.hl[this._hov]) { const m = this.hl[this._hov]; m.material = this.hlMatOk; m.visible = !!(this.validSet && this.validSet.has(this._hov)); }
    this._hov = undefined;
    this.ring.visible = false; this.disc.visible = false; this.cursor.visible = false;
    if (!cell) return;
    const i = cell.c + cell.r * COLS;
    const m = this.hl[i];
    if (this.validSet) { m.visible = true; m.material = ok ? this.hlMatHover : this.hlMatBad; this._hov = i; }
    const x = cellX(cell.c), z = cellZ(cell.r);
    this.cursor.visible = true; this.cursor.position.set(x, BOARD_Y + 0.03, z);
    const rad = range || zoneRadius;
    if (rad > 0) {
      this.ring.visible = true; this.ring.position.set(x, BOARD_Y + 0.04, z); this.ring.scale.setScalar(rad);
      this.disc.visible = true; this.disc.position.set(x, BOARD_Y + 0.035, z); this.disc.scale.setScalar(rad);
      this.ring.material.color.set(zoneRadius ? 0xff7a3a : 0xffd27a);
    }
  }
  showRange(x, z, range) {
    this.ring.visible = range > 0; this.disc.visible = range > 0;
    if (range > 0) { this.ring.position.set(x, BOARD_Y + 0.04, z); this.ring.scale.setScalar(range); this.disc.position.set(x, BOARD_Y + 0.035, z); this.disc.scale.setScalar(range); this.ring.material.color.set(0xffd27a); }
  }

  /** Coordonnées écran (NDC -1..1) → case {c,r} ou null */
  pick(ndcX, ndcY, camera) {
    this.ray.setFromCamera({ x: ndcX, y: ndcY }, camera);
    if (!this.ray.ray.intersectPlane(this.plane, this.hit)) return null;
    const c = Math.round(this.hit.x + (COLS - 1) / 2), r = Math.round(this.hit.z + (ROWS - 1) / 2);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return null;
    return { c, r, x: this.hit.x, z: this.hit.z };
  }

  _buildWeather() {
    const kind = this.zone.weather;
    const N = kind === 'brume' ? 26 : kind === 'pluie' ? 90 : 70;
    const pos = new Float32Array(N * 3);
    this.wSeed = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 9; pos[i * 3 + 1] = Math.random() * 4.5 + 0.3; pos[i * 3 + 2] = (Math.random() - 0.5) * 11; this.wSeed[i] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const col = { brume: 0x8fa0a0, pluie: 0x7fa0c0, neige: 0xe8f0ff, cendres: 0xff7a2a }[kind] || 0xffffff;
    const size = { brume: 1.3, pluie: 0.09, neige: 0.075, cendres: 0.09 }[kind];
    // la neige est en fusion normale : pas de texture d'étincelle (son fond noir dessinerait des cadres)
    const mat = new THREE.PointsMaterial({ color: col, size, map: kind === 'brume' ? TEX.smoke() : kind === 'neige' ? null : TEX.spark(), transparent: true, opacity: kind === 'brume' ? 0.1 : kind === 'pluie' ? 0.45 : 0.75, depthWrite: false, blending: kind === 'neige' || kind === 'brume' ? THREE.NormalBlending : THREE.AdditiveBlending, sizeAttenuation: true });
    if (kind === 'brume') mat.alphaTest = 0.01;
    this.weather = new THREE.Points(g, mat);
    this.weather.frustumCulled = false; this.weather.renderOrder = 8;
    this.weatherKind = kind;
    this.group.add(this.weather);
  }

  update(t, dt) {
    // météo
    const p = this.weather.geometry.attributes.position; const a = p.array; const k = this.weatherKind;
    for (let i = 0; i < a.length; i += 3) {
      const s = this.wSeed[i / 3];
      if (k === 'brume') { a[i] += dt * (0.12 + s * 0.15); a[i + 1] = 0.5 + s * 0.7 + Math.sin(t * 0.4 + s * 20) * 0.1; if (a[i] > 4.6) a[i] = -4.6; }
      else if (k === 'pluie') { a[i + 1] -= dt * (7 + s * 3); a[i] -= dt * 0.6; if (a[i + 1] < BOARD_Y) { a[i + 1] = 4.5 + s; a[i] = (Math.random() - 0.5) * 9; } }
      else if (k === 'neige') { a[i + 1] -= dt * (0.5 + s * 0.5); a[i] += Math.sin(t * 0.9 + s * 30) * dt * 0.35; if (a[i + 1] < BOARD_Y) { a[i + 1] = 4.5; } }
      else { a[i + 1] += dt * (0.35 + s * 0.5); a[i] += Math.sin(t * 1.3 + s * 30) * dt * 0.3; if (a[i + 1] > 4.5) { a[i + 1] = BOARD_Y; a[i] = (Math.random() - 0.5) * 9; } }
    }
    p.needsUpdate = true;
    const pulse = 0.18 + 0.08 * Math.sin(t * 4);
    this.hlMatOk.opacity = pulse;
    this.cursor.scale.setScalar(1 + 0.05 * Math.sin(t * 6));
    // repère de largage : bat plus fort avant la vague, s'efface pendant
    this.dropMat.opacity = (this.sim.phase === 'vague' ? 0.16 : 0.42) * (0.65 + 0.35 * Math.sin(t * 3.2));
    for (const m of this.dropMarks) m.scale.setScalar(1 + 0.07 * Math.sin(t * 3.2));
    this.homeMat.opacity = 0.26 + 0.1 * Math.sin(t * 1.6);
    for (const pr of this.props) if (pr.userData.anim) pr.userData.anim(t, {}, dt);
    if (this.cabane.userData.anim) this.cabane.userData.anim(t, {}, dt);
  }

  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.material.userData.shared) o.material.dispose && o.material.dispose(); });
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
