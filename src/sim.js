// Simulation pure de « Cire & Ferraille » : aucune dépendance au rendu.
// Tourne dans le navigateur ET dans Node (bot d'équilibrage, tests).
import { CARDS, levelMul } from './data/cards.js';
import { ENEMIES } from './data/enemies.js';
import { COLS, ROWS, expandPath, cellX, cellZ, makeWave } from './data/zones.js';
import { RELIC_IDS } from './data/relics.js';
import { CONTRACTS, CONTRACT_IDS } from './data/contracts.js';

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const HAND_MAX = 8;
const PROJ_SPEED = { clou: 10, balle: 24, harpon: 11, abeille: 5.5, huile: 6.5, rouille: 7.5, obus: 5 };
const key = (c, r) => c + r * COLS;

export class Sim {
  /**
   * opts : { zone, deck:[ids], levels:{id:niveau}, seed, meta:{flameMax, braiseStart, braiseWave, handStart, drawWave, insurance, lootBonus},
   *          noShuffle, waveOverride(w) → vague, rewardPool:[ids], collection:[ids] }
   */
  constructor(opts) {
    this.zone = opts.zone;
    this.mods = opts.zone.mods || {};
    this.rand = mulberry(opts.seed ?? 1);
    this.levels = opts.levels || {};
    this.opts = opts;
    const m = opts.meta || {};
    this.meta = { flameMax: 5, braiseStart: 4, braiseWave: 4, handStart: 5, drawWave: 2, insurance: 0, lootBonus: 0, ...m };
    this.flameMax = this.meta.flameMax;
    this.flame = this.flameMax;
    this.braise = this.meta.braiseStart + (opts.zone.startBraise || 0);
    this.phase = 'prep';
    this.wave = 0;            // index de la vague à venir / en cours
    this.wavesCleared = 0;
    this.time = 0;
    this.waveTime = 0;
    this.uid = 1;
    this.units = [];
    this.enemies = [];
    this.projs = [];
    this.pools = [];          // effets au sol temporaires (cire fondue…)
    this.spawnQueue = [];
    this.events = [];
    this.bag = { ferraille: 0, noyaux: 0, cards: [] };
    this.lootBonus = this.meta.lootBonus;
    this.extraElites = 0;
    this.bossDown = false;
    this.minuit = 0;
    this.killTimes = [];
    this.relics = new Set(opts.relics || []);
    // contrat de veillée (facultatif) : { id, n, done }
    this.contract = opts.noContract ? null : { id: opts.contract || this._pickContract(opts.deck), n: 0, done: false };
    this.cleanStreak = 0; this.waveLeaks = 0;
    this.freeLeak = false;
    this.stoke = 0; this.stoked = false;
    this.offer = null;
    this.loan = 0;
    this.drawsBought = 0;
    this.stats = { kills: 0, leaks: 0, played: 0, sacrificed: 0, dmg: {}, lostUnits: 0 };
    this.rewardOptions = null;
    this.outcome = null;
    this._buildGrid();
    this._recalc();
    // deck
    this.draw = [...opts.deck];
    if (!opts.noShuffle) this._shuffle(this.draw);
    this.hand = [];
    this.discard = [];
    for (let i = 0; i < this.meta.handStart; i++) this.drawCard(true);
    this.nextWave = this._makeWave(0);
  }

  // ------------------------------------------------------------------ plateau
  _buildGrid() {
    const z = this.zone;
    this.grid = [];
    for (let r = 0; r < ROWS; r++) { const row = []; for (let c = 0; c < COLS; c++) row.push({ c, r, type: 'libre', unit: null }); this.grid.push(row); }
    for (const [c, r] of z.blocks) this.grid[r][c].type = 'bloc';
    this.paths = z.paths.map((way) => {
      const cells = expandPath(way);
      const pts = cells.map(([c, r]) => ({ x: cellX(c), z: cellZ(r) }));
      const cellD = new Map();
      cells.forEach(([c, r], i) => { if (!cellD.has(key(c, r))) cellD.set(key(c, r), i); this.grid[r][c].type = 'chemin'; });
      return { cells, pts, len: cells.length - 1, cellD };
    });
    for (const p of this.paths) {
      const [c0, r0] = p.cells[0]; this.grid[r0][c0].type = 'largage';
      const [c1, r1] = p.cells[p.cells.length - 1]; this.grid[r1][c1].type = 'cabane';
    }
    // couverture : pour chaque case libre, nombre de points de chemin à portée (aide au bot et aux surbrillances)
    this.pathSamples = [];
    for (const p of this.paths) for (let d = 0; d <= p.len; d += 0.5) { const o = {}; this.pathPos(p, d, o); this.pathSamples.push({ x: o.x, z: o.z }); }
  }
  cell(c, r) { return (c >= 0 && c < COLS && r >= 0 && r < ROWS) ? this.grid[r][c] : null; }
  pathPos(p, d, out) {
    const n = p.len;
    const dd = d < 0 ? 0 : d > n ? n : d;
    const i = Math.min(n - 1, Math.floor(dd));
    const f = dd - i;
    const a = p.pts[i], b = p.pts[i + 1];
    out.x = a.x + (b.x - a.x) * f; out.z = a.z + (b.z - a.z) * f;
    out.dx = b.x - a.x; out.dz = b.z - a.z;
    return out;
  }
  coverage(c, r, range) {
    const x = cellX(c), z = cellZ(r); let n = 0; const r2 = range * range;
    for (const s of this.pathSamples) { const dx = s.x - x, dz = s.z - z; if (dx * dx + dz * dz <= r2) n++; }
    return n;
  }

  // ------------------------------------------------------------------ deck
  _shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }
  drawCard(silent) {
    if (this.hand.length >= HAND_MAX) return null;
    if (!this.draw.length) {
      if (!this.discard.length) return null;
      this.draw = this.discard; this.discard = []; this._shuffle(this.draw);
      this.events.push({ t: 'shuffle' });
    }
    const id = this.draw.pop();
    this.hand.push(id);
    if (!silent) this.events.push({ t: 'draw', id });
    return id;
  }
  /** Tire un contrat que le deck peut tenir (pas de « Bûcher » sans feu, pas de « Meute » sans bêtes). */
  _pickContract(deck) {
    const n = (fn) => deck.filter((id) => CARDS[id] && fn(CARDS[id])).length;
    const pool = ['donateur', 'porte', 'econome', 'carnassier'];
    if (n((c) => c.tags.includes('feu')) >= 2) pool.push('bucher', 'bucher');
    if (n((c) => c.tags.includes('givre')) >= 2) pool.push('givreur', 'givreur');
    if (n((c) => c.type === 'piege') >= 3) pool.push('bourreau', 'bourreau');
    if (n((c) => c.type === 'creature' && c.tags.includes('bete')) >= 3) pool.push('meute', 'meute');
    return pool[Math.floor(this.rand() * pool.length)];
  }
  /** Avance le contrat de veillée ; tenu, il met un noyau dans le sac. */
  _contract(id, n = 1, set = false) {
    const c = this.contract;
    if (!c || c.done || c.id !== id) return;
    c.n = set ? Math.max(c.n, n) : c.n + n;
    const goal = CONTRACTS[id].goal;
    if (c.n >= goal) { c.n = goal; c.done = true; this.bag.noyaux += 1; this.events.push({ t: 'contract', id }); }
  }
  /** Attiser : une fois par vague, toutes les tourelles tirent 50 % plus vite pendant 6 s, puis s'essoufflent 1,5 s. */
  attise() {
    if (this.phase !== 'vague' || this.stoked) return false;
    this.stoked = true; this.stoke = this.relics.has('soufflet') ? 10 : 6;
    this.events.push({ t: 'attise' });
    return true;
  }
  drawCost() { return this.relics.has('patte') ? 1 : 1 + this.drawsBought; }
  buyDraw() {
    const cost = this.drawCost();
    if (this.phase !== 'prep' && this.phase !== 'vague') return false;
    if (this.braise < cost || this.hand.length >= HAND_MAX || (!this.draw.length && !this.discard.length)) return false;
    this.braise -= cost; this.drawsBought++;
    this.drawCard();
    return true;
  }
  cardLevel(id) { return this.levels[id] || 1; }

  // ------------------------------------------------------------------ jouer une carte
  /** Peut-on poser/viser cette case avec cette carte ? → null si OK, sinon la raison */
  whyNot(id, tgt) {
    const def = CARDS[id];
    if (!def) return 'Carte inconnue';
    if (this.phase !== 'prep' && this.phase !== 'vague') return 'Pas maintenant';
    if (this.braise < def.cost) return 'Pas assez de braises';
    if (def.type === 'rituel') {
      if (def.target === 'aucune') return null;
      if (!tgt) return 'Choisis une cible';
      const cell = this.cell(tgt.c, tgt.r);
      if (!cell) return 'Hors du plateau';
      if (def.target === 'unite') return cell.unit ? null : 'Vise une de tes cartes posées';
      if (def.target === 'tourelle') return (cell.unit && cell.unit.kind === 'tourelle' && cell.unit.def.rate) ? null : 'Vise une tourelle qui tire';
      return null; // zone
    }
    if (!tgt) return 'Choisis une case';
    const cell = this.cell(tgt.c, tgt.r);
    if (!cell) return 'Hors du plateau';
    if (cell.unit) return 'Case occupée';
    if (def.type === 'tourelle') return cell.type === 'libre' ? null : 'Les tourelles se posent hors du chemin';
    return cell.type === 'chemin' ? null : 'À poser sur le chemin';
  }
  validCells(id) {
    const out = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!this.whyNot(id, { c, r })) out.push({ c, r });
    return out;
  }
  playCard(handIdx, tgt) {
    const id = this.hand[handIdx];
    const why = id ? this.whyNot(id, tgt) : 'Carte absente';
    if (why) { this.events.push({ t: 'refus', why }); return { ok: false, why }; }
    const def = CARDS[id];
    this.braise -= def.cost;
    this.hand.splice(handIdx, 1);
    this.discard.push(id);
    this.stats.played++;
    if (def.type === 'rituel') this._ritual(def, tgt);
    else this._place(def, tgt.c, tgt.r);
    return { ok: true };
  }
  _place(def, c, r) {
    const lvl = this.cardLevel(def.id);
    const mul = levelMul(lvl);
    const u = {
      uid: this.uid++, id: def.id, def, lvl, mul, c, r, x: cellX(c), z: cellZ(r), kind: def.type,
      hp: Math.round((def.hp || 1) * mul * (def.type === 'creature' && this.relics.has('dent') ? 1.3 : 1)), maxHp: Math.round((def.hp || 1) * mul * (def.type === 'creature' && this.relics.has('dent') ? 1.3 : 1)),
      cd: 0.3, uses: def.uses || 0, usesMax: def.uses || 0, disabled: 0, boost: 0, aim: 0, fire: 0, t2: 0, trapCd: 0,
      rangeAdd: 0, rateMul: 1, chainAdd: 0, burnMul: 1, blocking: [], alive: true, born: this.time,
    };
    this.grid[r][c].unit = u;
    this.units.push(u);
    this._recalc();
    this.events.push({ t: 'place', u });
    return u;
  }
  _recalc() {
    // auras de soutien (cases voisines, diagonales comprises) — une même carte ne se cumule pas
    for (const u of this.units) { u.rangeAdd = 0; u.rateMul = 1; u.chainAdd = 0; u.burnMul = 1; u.pathD = null; }
    for (const s of this.units) {
      const a = s.def.aura; if (!a || !s.alive) continue;
      for (const u of this.units) {
        if (u === s || u.kind !== 'tourelle' || Math.abs(u.c - s.c) > 1 || Math.abs(u.r - s.r) > 1) continue;
        if (a.rangeAdd) u.rangeAdd = Math.max(u.rangeAdd, a.rangeAdd);
        if (a.rateMul) u.rateMul = Math.max(u.rateMul, a.rateMul);
        if (a.burnMul) u.burnMul = Math.max(u.burnMul, a.burnMul);
        if (a.chainAdd && u.def.special === 'chain') u.chainAdd = Math.max(u.chainAdd, a.chainAdd);
      }
    }
    // meute : chaque Bête gagne +25 % de dégâts par Bête posée sur une case voisine
    for (const u of this.units) {
      u.pack = 0;
      if (u.kind !== 'creature' || !u.def.tags.includes('bete')) continue;
      for (const o of this.units) if (o !== u && o.kind === 'creature' && o.def.tags.includes('bete') && Math.abs(o.c - u.c) <= 1 && Math.abs(o.r - u.r) <= 1) u.pack++;
    }
    this._contract('meute', this.units.filter((u) => u.kind === 'creature' && u.def.tags.includes('bete')).length, true);
    // positions des unités de chemin le long de chaque chemin
    this.pathUnits = this.paths.map((p) => {
      const list = [];
      for (const u of this.units) {
        if (!u.alive || u.kind === 'tourelle') continue;
        const d = p.cellD.get(key(u.c, u.r));
        if (d !== undefined) list.push({ u, d });
      }
      return list.sort((a, b) => a.d - b.d);
    });
  }
  unitRange(u) { return (u.def.range || 0) + u.rangeAdd + (u.kind === 'tourelle' && this.relics.has('oeil') ? 0.3 : 0); }
  /** Retire une unité. reason : 'sacrifice' | 'mort' | 'use' | 'ecrase' */
  removeUnit(u, reason) {
    if (!u.alive) return;
    u.alive = false;
    const cell = this.grid[u.r][u.c];
    if (cell.unit === u) cell.unit = null;
    for (const e of u.blocking) e.blockedBy = null;
    u.blocking.length = 0;
    this.units.splice(this.units.indexOf(u), 1);
    if (u.def.death === 'cire') { this.pools.push({ x: u.x, z: u.z, r: 0.95, t: 9, slow: 0.5, kind: 'cire' }); this.events.push({ t: 'pool', x: u.x, z: u.z, r: 0.95, dur: 9, kind: 'cire' }); }
    if (reason !== 'sacrifice' && reason !== 'use') this.stats.lostUnits++;
    this._recalc();
    this.events.push({ t: 'remove', u, reason });
  }
  /** Sacrifice direct (bouton) : rend la moitié du coût. bonus = couteau */
  sacrifice(u, knife = false) {
    if (!u || !u.alive) return false;
    if (this.phase !== 'prep' && this.phase !== 'vague') return false;
    let gain = knife ? u.def.cost + 1 : Math.floor(u.def.cost / 2);
    let draw = knife ? 1 : 0;
    if (u.def.sacrifice) { gain = Math.max(gain, u.def.sacrifice.braise + (knife ? 1 : 0)); draw += u.def.sacrifice.draw || 0; }
    if (this.relics.has('lame')) gain += 1;
    this.braise += gain;
    this.stats.sacrificed++;
    this._contract('donateur');
    this.events.push({ t: 'sacrifice', u, gain });
    this.removeUnit(u, 'sacrifice');
    for (let i = 0; i < draw; i++) this.drawCard();
    return true;
  }
  _ritual(def, tgt) {
    const x = tgt ? cellX(tgt.c) : 0, z = tgt ? cellZ(tgt.r) : 0;
    this.events.push({ t: 'rituel', id: def.id, x, z, r: def.radius || 0, tgt });
    switch (def.id) {
      case 'allumette': {
        for (const e of this._inRadius(x, z, def.radius, true)) { this.damage(e, def.dmg * levelMul(this.cardLevel(def.id)), { kind: 'rituel', fire: true, card: def.id }); this.apply(e, def.apply, { fire: true }); }
        this._igniteCell(x, z, def.radius);
        break;
      }
      case 'tonnerre': {
        const near = this._inRadius(x, z, def.radius + 0.4, true).sort((a, b) => dist2(a, x, z) - dist2(b, x, z));
        if (near[0]) this.damage(near[0], def.dmg * levelMul(this.cardLevel(def.id)), { kind: 'rituel', card: def.id, pierce: true });
        for (const e of this._inRadius(x, z, def.radius, true)) this.apply(e, def.apply);
        break;
      }
      case 'couteau': this.sacrifice(this.grid[tgt.r][tgt.c].unit, true); break;
      case 'colle':
        for (const u of this.units) { if (u.kind === 'creature') u.hp = u.maxHp; if (u.kind === 'piege') { u.uses = u.usesMax; u.spent = false; u.trapCd = 0; } u.disabled = 0; }
        break;
      case 'pacte':
        this.loseFlame(1, 'pacte'); this.braise += 4; this.drawCard(); this.drawCard();
        break;
      case 'cloche': for (const e of this.enemies) this.apply(e, { stun: 2.5 }); break;
      case 'poudre': { const u = this.grid[tgt.r][tgt.c].unit; if (u) u.boost = 10; break; }
      case 'recel': this.lootBonus += 0.25; this.extraElites++; this.nextWave = this._makeWave(this.phase === 'vague' ? this.wave + 1 : this.wave); break;
      case 'maree': for (const e of this.enemies) this.apply(e, { oil: 8 }); break;
      case 'blizzard': for (const e of this.enemies) { this.apply(e, { freeze: 2 }); this.apply(e, { slow: [0.4, 8] }); } break;
      case 'signal': for (const e of this._inRadius(x, z, def.radius, true)) if (!e.def.boss) e.st.fear = 3; break;
      case 'minuit': this.minuit = 6; break;
    }
  }
  _igniteCell(x, z, r) {
    // une flamme qui touche une flaque d'huile l'embrase : elle brûle 6 s
    for (const u of this.units) if (u.id === 'flaque' && dist2(u, x, z) <= (r + 0.3) * (r + 0.3)) { u.burning = 6; this.events.push({ t: 'embrase', u }); }
  }

  // ------------------------------------------------------------------ vagues
  _makeWave(w) {
    if (w >= this.zone.waves) return null;
    if (this.opts.waveOverride) { const o = this.opts.waveOverride(w); if (o) return o; }
    const wr = mulberry((this.opts.seed ?? 1) * 7919 + w * 104729 + this.extraElites * 31);
    return makeWave(this.zone, w, wr, this.extraElites, 1 + 0.3 * this.loan);
  }
  startWave() {
    if (this.phase !== 'prep') return false;
    const wave = this.nextWave;
    this.currentWave = wave;
    this.phase = 'vague';
    this.waveTime = 0;
    this.spawnQueue = [];
    for (const g of wave.groups) for (let i = 0; i < g.count; i++) this.spawnQueue.push({ t: 1.2 + g.delay + i * g.gap, type: g.type, path: g.path });
    this.spawnQueue.sort((a, b) => a.t - b.t);
    this.extraElites = 0; this.loan = 0; this.stoked = false; this.stoke = 0;
    this.freeLeak = this.relics.has('cire');
    this.waveLeaks = 0;
    this.carnages = 0;
    this.events.push({ t: 'wave_start', wave, boss: wave.boss });
    const used = new Set(wave.groups.map((g) => g.path));
    for (const p of used) this.events.push({ t: 'pod', path: p, x: this.paths[p].pts[0].x, z: this.paths[p].pts[0].z });
    return true;
  }
  spawn(type, path, d = 0) {
    const def = ENEMIES[type];
    const z = this.zone;
    const hpMul = def.boss ? (z.final && this.wave === z.waves - 1 ? 1.3 : 1) : z.hpMul * (1 + 0.1 * this.wave);
    const e = {
      uid: this.uid++, id: type, def, path, d, x: 0, z: 0, hp: Math.round(def.hp * hpMul), maxHp: Math.round(def.hp * hpMul),
      armor: def.armor || 0, fly: !!def.fly, grounded: 0, off: (this.rand() - 0.5) * (def.boss ? 0 : 0.42),
      st: { burn: 0, burnDps: 0, poison: 0, poisonDps: 0, oil: 0, slow: 0, slowAmt: 0, rust: 0, stun: 0, frozen: 0, mark: 0, fear: 0 },
      blockedBy: null, atkCd: 0.5, specialT: 0, spawnT: 0, shieldOn: false, plates: def.plates || 0, cloaked: false, shielded: false, revealed: 0,
      alive: true, fire: 0, leapt: false, dotAcc: 0, dotT: 0, traps: new Set(), born: this.time, ang: 0,
    };
    if (def.special === 'archange') e.shieldOn = true;
    this._place_e(e);
    this.enemies.push(e);
    this.events.push({ t: 'spawn', e });
    return e;
  }
  _place_e(e) {
    const p = this.paths[e.path]; const o = _tmp;
    this.pathPos(p, e.d, o);
    e.x = o.x - o.dz * e.off; e.z = o.z + o.dx * e.off;
    e.ang = Math.atan2(o.dx, o.dz);
  }

  // ------------------------------------------------------------------ dégâts & états
  _inRadius(x, z, r, air = true) {
    const out = []; const r2 = r * r;
    for (const e of this.enemies) if (e.alive && (air || !this.isFlying(e)) && dist2(e, x, z) <= r2) out.push(e);
    return out;
  }
  isFlying(e) { return e.fly && e.grounded <= 0; }
  damage(e, amount, src = {}) {
    if (!e.alive) return 0;
    let dmg = amount;
    const st = e.st;
    let combo = null;
    if (src.fire && st.oil > 0) { dmg *= 2; combo = 'huile'; }
    if (st.frozen > 0 && !src.fire && src.kind !== 'dot') { dmg *= 1.5; combo = 'eclat'; }
    if (combo && src.kind !== 'dot' && this.time - (e.comboT || -9) > 1.6) { e.comboT = this.time; this.stats.combos = (this.stats.combos || 0) + 1; this.events.push({ t: 'combo', e, k: combo }); }
    if (st.mark > 0) dmg *= 1.3;
    if (st.rust > 0) dmg *= 1.25;
    let shield = false;
    if (!src.pierce) {
      if (src.kind === 'tir' && e.shielded) { dmg *= 0.4; shield = true; }
      if (e.shieldOn) { dmg *= 1 - (e.def.reduce || 0); shield = true; }
      if (src.kind !== 'dot' && st.rust <= 0 && e.armor > 0) dmg = Math.max(1, dmg - e.armor);
    }
    e.hp -= dmg;
    if (src.card) this.stats.dmg[src.card] = (this.stats.dmg[src.card] || 0) + dmg;
    if (src.kind === 'dot') { e.dotAcc += dmg; } else this.events.push({ t: 'hit', e, dmg, shield, fire: !!src.fire, kind: src.kind });
    if (src.fire && st.oil > 0 && src.kind !== 'dot') this.apply(e, { burn: [6, 4] }, src);
    if (e.def.special === 'enclume') this._platesCheck(e);
    if (e.hp <= 0) this.kill(e, src);
    return dmg;
  }
  apply(e, ap, src = {}) {
    if (!ap || !e.alive) return;
    const st = e.st; const boss = e.def.boss;
    const M = this.mods;
    if (ap.burn) { if (st.burn <= 0) this._contract('bucher'); st.burn = Math.max(st.burn, ap.burn[1] * (M.burnDur || 1) * (this.relics.has('pierre') ? 1.5 : 1)); st.burnDps = Math.max(st.burnDps, ap.burn[0] * (src.burnMul || 1) * (src.mul || 1) * (M.burnDps || 1)); st.burnCard = src.card || st.burnCard; this.events.push({ t: 'status', e, s: 'burn' }); }
    if (ap.poison) { st.poison = Math.max(st.poison, ap.poison[1]); st.poisonDps = Math.max(st.poisonDps, ap.poison[0] * (src.mul || 1)); st.poisonCard = src.card || st.poisonCard; }
    if (ap.oil) { if (st.oil <= 0) this.events.push({ t: 'status', e, s: 'oil' }); st.oil = Math.max(st.oil, ap.oil * (this.relics.has('suie') ? 2 : 1)); }
    if (ap.slow) { const amt = Math.min(0.8, ap.slow[0] * (M.slowMul || 1)) * (boss ? 0.5 : 1); if (amt >= st.slowAmt || st.slow <= 0) st.slowAmt = amt; st.slow = Math.max(st.slow, ap.slow[1]); }
    if (ap.rust) { if (st.rust <= 0) this.events.push({ t: 'status', e, s: 'rust' }); st.rust = Math.max(st.rust, ap.rust); }
    if (ap.stun) { const d = ap.stun * (boss ? 0.3 : 1); if (st.stun < d) { st.stun = d; this.events.push({ t: 'status', e, s: 'stun' }); } }
    if (ap.freeze) { if (st.frozen <= 0) this._contract('givreur'); const d = ap.freeze * (M.freezeMul || 1) * (boss ? 0.3 : 1); st.stun = Math.max(st.stun, d); st.frozen = Math.max(st.frozen, d); this.events.push({ t: 'status', e, s: 'freeze' }); }
    if (ap.mark) st.mark = Math.max(st.mark, ap.mark);
  }
  kill(e, src = {}) {
    if (!e.alive) return;
    e.alive = false;
    if (e.blockedBy) { const b = e.blockedBy.blocking; const i = b.indexOf(e); if (i >= 0) b.splice(i, 1); e.blockedBy = null; }
    let loot = e.def.loot; let mul = 1; let bonus = 0;
    for (const u of this.units) {
      if (u.def.special === 'butin' && dist2(e, u.x, u.z) <= this.unitRange(u) ** 2) mul = Math.max(mul, u.def.lootMul);
      if (u.def.special === 'aimant' && dist2(e, u.x, u.z) <= u.def.radius ** 2) mul = Math.max(mul, u.def.lootMul);
    }
    if (src.unit && src.unit.def.killLoot) bonus += src.unit.def.killLoot;
    loot = Math.ceil(loot * mul * this.zoneMul()) + bonus;
    this.bag.ferraille += loot;
    let noyaux = e.def.noyaux || 0;
    if (e.def.elite) noyaux += 1;
    else if (!e.def.boss && this.rand() < 0.012) noyaux += 1;
    this.bag.noyaux += noyaux;
    if (e.def.elite) this.braise += 1;
    if (e.def.boss) { this.braise += 3; this.bossDown = true; }
    this.stats.kills++;
    const kt = this.killTimes; kt.push(this.time); while (kt.length && this.time - kt[0] > 2.2) kt.shift();
    if (kt.length >= (this.mods.carnage || 4) && (this.carnages || 0) < 2 + (this.relics.has('grelot') ? 1 : 0)) { kt.length = 0; this.carnages = (this.carnages || 0) + 1; this.braise += 1; this._contract('carnassier'); this.stats.carnages = (this.stats.carnages || 0) + 1; this.events.push({ t: 'braise', e, n: 1, carnage: true }); }
    this.events.push({ t: 'death', e, loot, noyaux, rich: mul > 1 || bonus > 0 });
    if (e.def.special === 'couvee') this._brood(e, e.def.brood, 'tique');
  }
  _brood(e, n, type) {
    for (let i = 0; i < n; i++) { const b = this.spawn(type, e.path, Math.max(0, e.d - 0.15 - i * 0.22)); b.off = (this.rand() - 0.5) * 0.5; this._place_e(b); }
  }
  _platesCheck(e) {
    const total = e.def.plates;
    const should = Math.max(0, Math.ceil((e.hp / e.maxHp) * (total + 1)) - 1); // plaques restantes selon la vie
    while (e.plates > should && e.plates > 0) {
      e.plates--; e.armor = Math.max(0, e.armor - 2);
      this.events.push({ t: 'plate', e, left: e.plates });
      if (e.hp > 0) { this._brood(e, 3, 'tique'); this._brood(e, 1, 'glaneur'); }
    }
  }
  loseFlame(n, why) {
    this.flame = Math.max(0, this.flame - n);
    this.events.push({ t: 'flame', n, why, left: this.flame });
    if (this.flame <= 0 && this.phase !== 'perdu') this._end('perdu');
  }

  // ------------------------------------------------------------------ boucle
  update(dt) {
    if (this.phase !== 'vague') { this.time += dt; for (const u of this.units) u.fire = Math.max(0, u.fire - dt * 4); return; }
    this.time += dt; this.waveTime += dt;
    if (this.minuit > 0) this.minuit -= dt;
    if (this.stoke > 0) {
      this.stoke -= dt;
      // après l'emballement, les tourelles reprennent leur souffle
      if (this.stoke <= 0) { for (const u of this.units) if (u.kind === 'tourelle' && u.def.rate) u.disabled = Math.max(u.disabled, 1.5); this.events.push({ t: 'essouffle' }); }
    }
    // largages
    while (this.spawnQueue.length && this.spawnQueue[0].t <= this.waveTime) { const s = this.spawnQueue.shift(); this.spawn(s.type, s.path); }
    this._updEnemies(dt);
    this._updUnits(dt);
    this._updProjs(dt);
    for (let i = this.pools.length - 1; i >= 0; i--) { this.pools[i].t -= dt; if (this.pools[i].t <= 0) this.pools.splice(i, 1); }
    // nettoyage
    if (this.enemies.some((e) => !e.alive)) this.enemies = this.enemies.filter((e) => e.alive);
    if (this.phase === 'vague' && !this.spawnQueue.length && !this.enemies.length) this._waveCleared();
  }

  _updEnemies(dt) {
    const boucliers = this.enemies.filter((e) => e.alive && e.def.special === 'egide');
    const reveals = this.units.filter((u) => u.def.reveal && u.disabled <= 0);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const st = e.st, def = e.def;
      e.fire = Math.max(0, e.fire - dt * 3);
      e.spawnT += dt;
      // états
      if (st.burn > 0) { st.burn -= dt; this.damage(e, st.burnDps * dt, { kind: 'dot', fire: true, card: st.burnCard }); if (!e.alive) continue; if (st.burn <= 0) st.burnDps = 0; }
      if (st.poison > 0) { st.poison -= dt; this.damage(e, st.poisonDps * dt, { kind: 'dot', card: st.poisonCard }); if (!e.alive) continue; if (st.poison <= 0) st.poisonDps = 0; }
      if (e.dotAcc > 0) { e.dotT += dt; if (e.dotT >= 0.5) { this.events.push({ t: 'dot', e, dmg: e.dotAcc, fire: st.burn > 0 }); e.dotAcc = 0; e.dotT = 0; } }
      if (st.oil > 0) st.oil -= dt;
      if (st.slow > 0) { st.slow -= dt; if (st.slow <= 0) st.slowAmt = 0; }
      if (st.rust > 0) st.rust -= dt;
      if (st.mark > 0) st.mark -= dt;
      if (st.frozen > 0) st.frozen -= dt;
      if (st.fear > 0) st.fear -= dt;
      if (e.grounded > 0) e.grounded -= dt;
      if (e.revealed > 0) e.revealed -= dt;
      // l'huile enflammée se propage aux voisines huilées
      if (st.burn > 0 && st.oil > 0) { e.t3 = (e.t3 || 0) + dt; if (e.t3 > 0.5) { e.t3 = 0; for (const o of this.enemies) if (o !== e && o.alive && o.st.oil > 0 && o.st.burn <= 0 && dist2(o, e.x, e.z) < 0.8) this.apply(o, { burn: [6, 4] }, { card: st.burnCard }); } }
      // égide
      e.shielded = false;
      for (const b of boucliers) if (b !== e && b.alive && dist2(e, b.x, b.z) <= b.def.radius ** 2) { e.shielded = true; break; }
      // furtivité
      if (def.special === 'furtif') {
        let seen = st.burn > 0 || st.oil > 0 || st.poison > 0 || e.revealed > 0;
        if (!seen) for (const u of reveals) if (dist2(e, u.x, u.z) <= this.unitRange(u) ** 2) { seen = true; break; }
        if (!seen) for (const u of this.units) if (u.kind !== 'tourelle' && dist2(e, u.x, u.z) <= 1.45) { seen = true; break; }
        if (e.cloaked === seen) this.events.push({ t: 'cloak', e, on: !seen });
        e.cloaked = !seen;
      }
      if (st.stun > 0) { st.stun -= dt; continue; }
      // capacités spéciales
      if (def.special) this._special(e, dt);
      if (!e.alive) continue;
      // bloqué par une créature ?
      if (e.blockedBy) {
        const u = e.blockedBy;
        if (!u.alive || this.isFlying(e)) { e.blockedBy = null; } else {
          e.atkCd -= dt;
          if (e.atkCd <= 0 && def.dmg) {
            e.atkCd = 1 / def.rate; e.fire = 1;
            u.hp -= def.dmg * (1 + 0.05 * this.wave) * (this.zone.hpMul ** 0.5);
            this.events.push({ t: 'bite', e, u });
            if (u.hp <= 0) this.removeUnit(u, 'mort');
          }
          continue;
        }
      }
      // déplacement
      let sp = def.speed * (this.relics.has('sablier') ? 0.9 : 1);
      if (st.oil > 0 && !this.mods.slowMul) sp *= 0.75;
      if (st.slowAmt > 0) sp *= 1 - st.slowAmt;
      for (const pl of this.pools) if (!this.isFlying(e) && dist2(e, pl.x, pl.z) <= pl.r * pl.r) { sp *= 1 - pl.slow; break; }
      const prev = e.d;
      e.d += (st.fear > 0 ? -0.8 : 1) * sp * dt;
      if (e.d < 0) e.d = 0;
      const p = this.paths[e.path];
      // pièges et créatures sur ce chemin
      const flying = this.isFlying(e);
      for (const pu of this.pathUnits[e.path]) {
        const u = pu.u;
        if (!u.alive) continue;
        if (u.kind === 'piege') {
          if (u.def.special === 'aimant') { if (e.fly && Math.abs(e.d - pu.d) < 0.6 && e.grounded <= 0) { e.grounded = u.def.ground; this.events.push({ t: 'trap', u, e }); } continue; }
          if (flying || e.traps.has(u.uid)) continue;
          if (Math.abs(e.d - pu.d) < 0.42) this._trap(u, e);
          if (!e.alive) break;
        } else if (u.kind === 'creature' && u.def.block && !flying && st.fear <= 0) {
          if (prev < pu.d - 0.42 + 1e-6 && e.d >= pu.d - 0.42 && u.blocking.length < u.def.block) {
            if (def.special === 'bond' && !e.leapt) { e.leapt = true; e.d = pu.d + 0.5; this.events.push({ t: 'leap', e }); continue; }
            e.d = pu.d - 0.42; e.blockedBy = u; u.blocking.push(e); e.atkCd = 0.4;
            break;
          }
        }
      }
      if (!e.alive) continue;
      if (e.d >= p.len - 0.3) {
        if (def.boss) {
          // dernier carré : il cogne à la porte, tes tourelles peuvent encore le finir
          e.d = p.len - 0.3; this._place_e(e);
          if (!e.atDoor) { e.atDoor = true; e.doorT = 0.6; this.waveLeaks++; this.events.push({ t: 'door', e }); }
          e.doorT -= dt;
          if (e.doorT <= 0) { e.doorT = 1.5; e.fire = 1; this.lastLeak = def.name; this.events.push({ t: 'leak', e, door: true }); this.loseFlame(1, 'fuite'); if (this.phase === 'perdu') return; }
          continue;
        }
        e.alive = false;
        this.stats.leaks++; this.waveLeaks++;
        this.lastLeak = def.name;
        this.events.push({ t: 'leak', e });
        if (this.freeLeak) { this.freeLeak = false; this.events.push({ t: 'relic', id: 'cire' }); } else this.loseFlame(def.leak, 'fuite');
        if (this.phase === 'perdu') return;
        continue;
      }
      this._place_e(e);
    }
  }

  _trap(u, e) {
    if (u.trapCd > 0 || u.uses <= 0 || u.spent || u.disabled > 0) return;
    const def = u.def;
    e.traps.add(u.uid);
    u.fire = 1;
    e.revealed = 1.5;
    const src = { kind: 'piege', card: def.id, unit: u, fire: !!def.fire || u.burning > 0, mul: u.mul };
    const exec = (o) => (o.st.stun > 0 || o.st.frozen > 0 ? 2 : 1);
    if (def.splash) {
      for (const o of this._inRadius(u.x, u.z, def.splash, false)) { const k = exec(o); if (k > 1) { this.events.push({ t: 'combo', e: o, k: 'exec' }); this._contract('bourreau'); } this.damage(o, def.dmg * u.mul * k, src); this.apply(o, def.apply, src); }
      this.events.push({ t: 'aoe', x: u.x, z: u.z, r: def.splash, kind: 'mine' });
    } else {
      const k = exec(e);
      if (def.dmg) { if (k > 1) { this.events.push({ t: 'combo', e, k: 'exec' }); this._contract('bourreau'); } this.damage(e, def.dmg * u.mul * k, src); }
      this.apply(e, def.apply, src);
      if (u.burning > 0 && e.alive) this.apply(e, { burn: [6, 4] }, src);
    }
    this.events.push({ t: 'trap', u, e });
    if (this.relics.has('bocal')) for (const o of this._inRadius(u.x, u.z, 1.1, true)) this.damage(o, 8, { kind: 'piege', pierce: true, card: def.id });
    if (def.cd) u.trapCd = def.cd;
    if (u.usesMax < 900) u.uses--;
    if (e.alive && e.def.special === 'belier' && u.usesMax < 900) { u.uses = 0; this.events.push({ t: 'crush', u, e }); }
    if (u.uses <= 0) { if (e.def.special === 'belier') this.removeUnit(u, 'ecrase'); else if (!u.spent) { u.spent = true; this.events.push({ t: 'spent', u }); } }
  }

  _special(e, dt) {
    const def = e.def;
    e.specialT += dt;
    switch (def.special) {
      case 'brouille':
      case 'glas':
        if (e.specialT >= def.every) {
          e.specialT = 0; e.fire = 1;
          for (const u of this.units) if (u.kind === 'tourelle' && dist2(u, e.x, e.z) <= def.radius ** 2) u.disabled = Math.max(u.disabled, def.dur);
          this.events.push({ t: def.special === 'glas' ? 'toll' : 'jam', e, x: e.x, z: e.z, r: def.radius });
          if (def.special === 'glas') this._brood(e, def.brood, 'tique');
        }
        break;
      case 'soin':
        for (const o of this.enemies) if (o !== e && o.alive && o.hp < o.maxHp && dist2(o, e.x, e.z) <= def.radius ** 2) o.hp = Math.min(o.maxHp, o.hp + def.heal * (o.def.boss ? 0.5 : 1) * this.zone.hpMul * dt);
        if (e.specialT >= 1) { e.specialT = 0; this.events.push({ t: 'heal', e, r: def.radius }); }
        break;
      case 'obus':
        if (e.specialT >= def.every) {
          const c = this.units.filter((u) => u.kind === 'tourelle' && u.disabled <= 0 && dist2(u, e.x, e.z) <= def.radius ** 2);
          if (c.length) { e.specialT = 0; e.fire = 1; const u = c[Math.floor(this.rand() * c.length)]; u.disabled = def.dur; this.events.push({ t: 'shell', e, u }); } else e.specialT = def.every - 1;
        }
        break;
      case 'archange': {
        e.t4 = (e.t4 || 0) + dt;
        if (e.t4 >= def.phase) { e.t4 = 0; e.shieldOn = !e.shieldOn; this.events.push({ t: 'shield', e, on: e.shieldOn }); }
        if (e.specialT >= def.every) {
          e.specialT = 0; e.fire = 1;
          const cr = this.units.filter((u) => u.kind === 'creature');
          if (cr.length) { const u = cr[Math.floor(this.rand() * cr.length)]; this.events.push({ t: 'gaze', e, u }); this.removeUnit(u, 'mort'); } else {
            const tu = this.units.filter((u) => u.kind === 'tourelle');
            for (let i = 0; i < 2 && tu.length; i++) { const u = tu.splice(Math.floor(this.rand() * tu.length), 1)[0]; u.disabled = 4; this.events.push({ t: 'gaze', e, u }); }
          }
          this._brood(e, 2, 'bourdon');
        }
        break;
      }
    }
  }

  targetable(e, air) { return e.alive && !e.cloaked && (air || !this.isFlying(e)); }
  pickTarget(x, z, range, minRange, air, prio) {
    let best = null, bestScore = -Infinity; const r2 = range * range, m2 = (minRange || 0) ** 2;
    for (const e of this.enemies) {
      if (!this.targetable(e, air)) continue;
      const d2 = dist2(e, x, z);
      if (d2 > r2 || d2 < m2) continue;
      const prog = e.d - this.paths[e.path].len; // plus proche de la cabane = plus grand
      let s = prog;
      if (prio === 'fort') s = e.hp + prog * 0.01;
      else if (prio === 'vol') s = (this.isFlying(e) ? 1000 : 0) + prog;
      if (s > bestScore) { bestScore = s; best = e; }
    }
    return best;
  }

  _updUnits(dt) {
    const fast = (this.minuit > 0 ? 2 : 1) * (this.stoke > 0 ? 1.5 : 1);
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (!u || !u.alive) continue;
      const def = u.def;
      u.fire = Math.max(0, u.fire - dt * 4);
      if (u.boost > 0) u.boost -= dt;
      if (u.trapCd > 0) u.trapCd -= dt;
      if (u.burning > 0) u.burning -= dt;
      if (u.disabled > 0) { u.disabled -= dt; continue; }
      if (u.kind === 'tourelle') {
        if (!def.rate) continue;
        u.cd -= dt * u.rateMul * (u.boost > 0 ? 2 : 1) * fast;
        if (u.cd > 0) continue;
        const range = this.unitRange(u);
        const src = { kind: 'tir', card: def.id, unit: u, fire: def.tags.includes('feu'), pierce: !!def.pierce, burnMul: u.burnMul, mul: u.mul };
        const tgt = this.pickTarget(u.x, u.z, range, def.minRange, def.air, def.prio);
        if (!tgt) { u.cd = 0.12; continue; }
        u.cd += 1 / def.rate; if (u.cd < 0) u.cd = 0;
        u.aim = Math.atan2(tgt.x - u.x, tgt.z - u.z); u.fire = 1;
        const dmg = def.dmg * u.mul;
        switch (def.special) {
          case 'cone': {
            for (const e of this.enemies) {
              if (!this.targetable(e, true) || dist2(e, u.x, u.z) > range * range) continue;
              let da = Math.atan2(e.x - u.x, e.z - u.z) - u.aim; da = Math.atan2(Math.sin(da), Math.cos(da));
              if (Math.abs(da) < 0.6) { this.damage(e, dmg, src); this.apply(e, def.apply, src); }
            }
            this._igniteCell(u.x + Math.sin(u.aim) * range * 0.6, u.z + Math.cos(u.aim) * range * 0.6, 0.6);
            this.events.push({ t: 'cone', u, range });
            break;
          }
          case 'chain': {
            const pts = [{ x: u.x, z: u.z }];
            const hit = new Set(); let cur = tgt; let d = dmg;
            let jumps = def.chain + u.chainAdd + (tgt.st.rust > 0 ? 1 : 0) + (this.mods.chain || 0);
            while (cur && jumps-- > 0) {
              hit.add(cur); pts.push({ x: cur.x, z: cur.z, fly: this.isFlying(cur) });
              this.damage(cur, d, src); d *= 0.8;
              let nx = null, nd = 2.6; // 1,6 case
              for (const e of this.enemies) { if (hit.has(e) || !this.targetable(e, true)) continue; const dd = dist2(e, cur.x, cur.z); if (dd < nd) { nd = dd; nx = e; } }
              cur = nx;
            }
            this.events.push({ t: 'zap', u, pts });
            break;
          }
          case 'aura': {
            for (const e of this.enemies) if (e.alive && dist2(e, u.x, u.z) <= range * range) { this.apply(e, def.apply, src); this.damage(e, dmg, { ...src, kind: 'dot' }); }
            u.t2 += 1 / def.rate;
            if (u.t2 >= def.freezeEvery) { u.t2 = 0; this.apply(tgt, { freeze: def.freeze }, src); this.events.push({ t: 'frost', u, e: tgt }); }
            break;
          }
          case 'eclair': {
            const c = this.enemies.filter((e) => this.targetable(e, true) && dist2(e, u.x, u.z) <= range * range);
            const e = c[Math.floor(this.rand() * c.length)] || tgt;
            this.damage(e, dmg, { ...src, pierce: true }); this.apply(e, def.apply, src);
            this.events.push({ t: 'bolt', u, x: e.x, z: e.z, fly: this.isFlying(e) });
            break;
          }
          case 'salve': {
            const c = this.enemies.filter((e) => this.targetable(e, true) && dist2(e, u.x, u.z) <= range * range);
            for (let k = 0; k < def.volley; k++) this._shoot(u, c[Math.floor(this.rand() * c.length)], dmg, src, k * 0.07);
            this.events.push({ t: 'shot', u, kind: 'salve' });
            break;
          }
          case 'rayon':
            this.damage(tgt, dmg, src);
            this.events.push({ t: 'beam', u, e: tgt });
            break;
          default:
            if (def.id === 'cloueuse' && this.relics.has('clou')) this.apply(tgt, { rust: 2 });
            this._shoot(u, tgt, dmg, src, 0);
            this.events.push({ t: 'shot', u, kind: def.proj });
        }
      } else if (u.kind === 'creature') {
        if (def.markAura) for (const e of this.enemies) if (e.alive && dist2(e, u.x, u.z) <= def.markAura ** 2) e.st.mark = 0.4;
        if (def.webEvery) { u.t2 += dt; if (u.t2 >= def.webEvery) { const e = u.blocking[0] || this.pickTarget(u.x, u.z, 1.3, 0, false); if (e) { u.t2 = 0; this.apply(e, { stun: def.web }); this.events.push({ t: 'web', u, e }); } } }
        if (!def.dmg) continue;
        u.cd -= dt;
        if (u.cd > 0) continue;
        const src = { kind: 'melee', card: def.id, unit: u, mul: u.mul };
        let dmg = def.dmg * u.mul * (1 + 0.35 * (u.pack || 0));
        if (def.rage && u.hp < u.maxHp * 0.5) dmg *= def.rage;
        if (def.fly) {
          const e = this.pickTarget(u.x, u.z, def.range, 0, true, def.prio);
          if (!e) { u.cd = 0.15; continue; }
          u.cd = 1 / def.rate; u.fire = 1; u.aim = Math.atan2(e.x - u.x, e.z - u.z);
          this.events.push({ t: 'peck', u, e });
          this.damage(e, dmg, src);
        } else {
          let targets = u.blocking.filter((e) => e.alive);
          if (!targets.length) { const e = this.pickTarget(u.x, u.z, 1.15, 0, false); if (e) targets = [e]; }
          if (!targets.length) { u.cd = 0.15; continue; }
          if (!def.cleave) targets = [targets[0]];
          u.cd = 1 / def.rate; u.fire = 1; u.aim = Math.atan2(targets[0].x - u.x, targets[0].z - u.z);
          this.events.push({ t: 'melee', u, e: targets[0] });
          for (const e of targets) { this.damage(e, dmg, src); this.apply(e, def.apply, src); }
        }
      }
    }
  }

  _shoot(u, tgt, dmg, src, delay) {
    if (!tgt) return;
    const def = u.def;
    const d = Math.sqrt(dist2(tgt, u.x, u.z));
    const speed = PROJ_SPEED[def.proj] || 9;
    const pr = { kind: def.proj, x: u.x, z: u.z, sx: u.x, sz: u.z, tx: tgt.x, tz: tgt.z, tgt, dmg, src, def, t: -delay, dur: def.proj === 'obus' ? Math.max(0.55, d / speed) : d / speed, uid: this.uid++, alive: true, tfly: this.isFlying(tgt) };
    this.projs.push(pr);
    this.events.push({ t: 'proj', pr });
  }
  _updProjs(dt) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.t += dt;
      if (p.t < 0) continue;
      if (p.kind !== 'obus' && p.tgt.alive) { p.tx = p.tgt.x; p.tz = p.tgt.z; }
      const f = Math.min(1, p.t / p.dur);
      p.x = p.sx + (p.tx - p.sx) * f; p.z = p.sz + (p.tz - p.sz) * f;
      if (f < 1) continue;
      const def = p.def;
      if (def.splash) {
        for (const e of this._inRadius(p.tx, p.tz, def.splash, def.air)) { this.damage(e, p.dmg, p.src); this.apply(e, def.apply, p.src); }
        this.events.push({ t: 'aoe', x: p.tx, z: p.tz, r: def.splash, kind: p.kind });
      } else if (p.tgt.alive) {
        let dmg = p.dmg;
        if (def.airMul && p.tgt.fly) dmg *= def.airMul;
        this.damage(p.tgt, dmg, p.src);
        if (p.tgt.alive) {
          this.apply(p.tgt, def.apply, p.src);
          if (def.pull && !p.tgt.def.boss) { p.tgt.d = Math.max(0, p.tgt.d - def.pull); if (p.tgt.blockedBy) { const b = p.tgt.blockedBy.blocking; b.splice(b.indexOf(p.tgt), 1); p.tgt.blockedBy = null; } this._place_e(p.tgt); }
        }
      }
      p.alive = false;
      this.projs.splice(i, 1);
    }
  }

  // ------------------------------------------------------------------ fin de vague, choix, extraction
  mult() { return 1 + 0.06 * this.wavesCleared + this.lootBonus; }
  /** Le butin d'une zone riche se mérite : son multiplicateur monte sur les cinq premières vagues. */
  zoneMul() { const m = this.zone.lootMul || 1; return 1 + (m - 1) * Math.min(1, this.wave / 5); }
  wavePrime() { return Math.round(40 * this.zoneMul()); }
  _waveCleared() {
    this.wavesCleared++;
    this.projs.length = 0;
    for (const u of this.units) {
      u.disabled = 0; u.boost = 0;
      // entre deux vagues, tout se réarme et se recoud
      // un piège qui a tenu une vague s'aiguise : +1 usage (ceux qui ne s'usent pas n'en ont pas besoin)
      if (u.kind === 'piege') { if (u.usesMax < 900 && u.usesMax > 1) u.usesMax += 1; u.uses = u.usesMax; u.spent = false; u.trapCd = 0; }
      if (u.kind === 'creature') u.hp = u.maxHp;
    }
    if (this.waveLeaks === 0) this.cleanStreak++; else this.cleanStreak = 0;
    this._contract('porte', this.cleanStreak, true);
    if (this.braise >= 6) this._contract('econome');
    const prime = this.wavePrime();
    this.bag.ferraille += prime;
    this.events.push({ t: 'wave_clear', wave: this.wave, prime });
    this.wave++;
    if (this.wave >= this.zone.waves) { this._end('gagne'); return; }
    this.nextWave = this._makeWave(this.wave);
    if (this.wavesCleared % 2 === 1 && !this.opts.noRewards) {
      this.rewardKind = this.wavesCleared % 4 === 3 && !this.opts.noRelics ? 'breloque' : 'carte';
      this.rewardOptions = this.rewardKind === 'breloque' ? this._relicOptions() : this._rewardOptions();
      if (!this.rewardOptions.length) { this.rewardKind = 'carte'; this.rewardOptions = this._rewardOptions(); }
      this.phase = 'recompense'; this.events.push({ t: 'reward', kind: this.rewardKind, options: this.rewardOptions });
    } else this._toChoice();
  }
  _toChoice() {
    this.phase = 'choix';
    this.offer = null;
    if (!this.opts.noOffers && this.wavesCleared >= 2 && this.rand() < 0.45) {
      const list = [];
      if (this.flame >= 3) list.push('flamme');
      if (this.units.length >= 3) list.push('unite');
      list.push('pret');
      this.offer = list[Math.floor(this.rand() * list.length)];
    }
    this.events.push({ t: 'choice', offer: this.offer });
  }
  /** Le marché que propose parfois le Cirier entre deux vagues. Renvoie ce qui a été donné/pris. */
  acceptOffer() {
    if (this.phase !== 'choix' || !this.offer) return null;
    const o = this.offer; this.offer = null; let out = { id: o };
    if (o === 'flamme') {
      this.flame -= 1; this.events.push({ t: 'flame', n: 1, why: 'marche', left: this.flame });
      const pool = Object.keys(CARDS).filter((id) => CARDS[id].rare === 2);
      const id = pool[Math.floor(this.rand() * pool.length)];
      this.bag.cards.push(id); if (this.hand.length < HAND_MAX) this.hand.push(id); else this.discard.push(id);
      out.card = id; this.events.push({ t: 'gain_card', id });
    } else if (o === 'unite') {
      const u = [...this.units].sort((a, b) => b.def.cost - a.def.cost)[0];
      if (u) { out.unit = u.def.name; this.events.push({ t: 'sacrifice', u, gain: 0 }); this.removeUnit(u, 'sacrifice'); this.lootBonus += 0.35; }
    } else if (o === 'pret') {
      this.braise += 5; this.loan = 1; this.nextWave = this._makeWave(this.wave);
    }
    this.stats.offers = (this.stats.offers || 0) + 1;
    return out;
  }
  /** Rester use la bougie : après les vagues 3, 5, 7… la mèche fond d'une flamme (jamais la dernière). */
  stayCost() { return this.wavesCleared >= 3 && this.wavesCleared % 2 === 1 && !this.opts.noBurn ? 1 : 0; }
  /** Ce que la nuit accepte en paiement quand la mèche fond. */
  wickOptions() {
    if (!this.stayCost()) return [];
    const out = [];
    if (this.flame > 1) out.push('flamme');
    if (this.waveBraise() >= 3) out.push('braises');
    const u = this.priciest();
    if (u) out.push('carte');
    return out;
  }
  priciest() { return [...this.units].sort((a, b) => b.def.cost - a.def.cost || b.born - a.born)[0] || null; }
  _rewardOptions() {
    const pool = (this.opts.rewardPool || Object.keys(CARDS)).filter((id) => CARDS[id].rare < 3);
    const out = [];
    let guard = 0;
    while (out.length < 3 && guard++ < 200) {
      const id = pool[Math.floor(this.rand() * pool.length)];
      const rare = CARDS[id].rare;
      const w = rare === 0 ? 1 : rare === 1 ? 0.6 + this.wavesCleared * 0.04 : 0.16 + this.wavesCleared * 0.03;
      if (out.includes(id) || this.rand() > w) continue;
      out.push(id);
    }
    return out;
  }
  _relicOptions() {
    const pool = RELIC_IDS.filter((id) => !this.relics.has(id));
    this._shuffle(pool);
    return pool.slice(0, 3);
  }
  pickReward(i) {
    if (this.phase !== 'recompense') return false;
    const id = this.rewardOptions && this.rewardOptions[i];
    if (id && this.rewardKind === 'breloque') { this.addRelic(id); this.rewardOptions = null; this._toChoice(); return true; }
    if (id) { this.bag.cards.push(id); if (this.hand.length < HAND_MAX) this.hand.push(id); else this.discard.push(id); this.events.push({ t: 'gain_card', id }); } else { this.bag.ferraille += 8; this.events.push({ t: 'skip_reward' }); }
    this.rewardOptions = null;
    this._toChoice();
    return true;
  }
  waveBraise() { return this.meta.braiseWave + Math.floor(this.wave / 3) + (this.relics.has('meche') ? 2 : 0); }
  /** Prend une breloque (effets immédiats compris). */
  addRelic(id) {
    if (this.relics.has(id)) return;
    this.relics.add(id);
    if (id === 'poche') this.lootBonus += 0.15;
    if (id === 'meche') { this.flameMax = Math.max(1, this.flameMax - 1); this.flame = Math.min(this.flame, this.flameMax); }
    if (id === 'dent') for (const u of this.units) if (u.kind === 'creature') { u.maxHp = Math.round(u.maxHp * 1.3); u.hp = u.maxHp; }
    this.events.push({ t: 'gain_relic', id });
  }
  stay(pay) {
    if (this.phase !== 'choix') return false;
    let less = 0;
    if (this.stayCost()) {
      const opts = this.wickOptions();
      if (!opts.includes(pay)) pay = opts[0];
      if (pay === 'flamme') { this.flame -= 1; this.events.push({ t: 'flame', n: 1, why: 'meche', left: this.flame }); }
      else if (pay === 'braises') { less = 3; this.events.push({ t: 'wick', pay }); }
      else if (pay === 'carte') { const u = this.priciest(); if (u) { this.events.push({ t: 'wick', pay, u }); this.removeUnit(u, 'sacrifice'); } }
    }
    this.offer = null;
    this.phase = 'prep';
    this.braise += Math.max(0, this.waveBraise() - less);
    this.drawsBought = 0;
    for (let i = 0; i < this.meta.drawWave; i++) this.drawCard();
    this.events.push({ t: 'prep', wave: this.wave });
    return true;
  }
  leave() {
    if (this.phase !== 'choix' && !(this.phase === 'prep' && this.wavesCleared > 0)) return false;
    this._end('parti');
    return true;
  }
  _end(outcome) {
    this.phase = outcome; this.outcome = outcome;
    const mult = this.mult();
    let res;
    if (outcome === 'perdu') res = { outcome, mult: 0, raw: this.bag.ferraille, ferraille: Math.floor(this.bag.ferraille * this.meta.insurance), noyaux: 0, cards: [], lostCards: this.bag.cards, lostNoyaux: this.bag.noyaux };
    else res = { outcome, mult, raw: this.bag.ferraille, ferraille: Math.round(this.bag.ferraille * mult), noyaux: this.bag.noyaux, cards: [...this.bag.cards] };
    res.wavesCleared = this.wavesCleared; res.zone = this.zone.id; res.kills = this.stats.kills; res.boss = this.bossDown;
    res.top = Object.entries(this.stats.dmg).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, d]) => ({ id, dmg: Math.round(d) }));
    res.combos = this.stats.combos || 0;
    this.result = res;
    this.events.push({ t: 'end', outcome, res });
  }
  /**
   * Présage : rejoue la prochaine vague sur une copie de la maquette, sans rituel ni attise.
   * Renvoie { lost: flammes perdues, dead: la flamme meurt, boss: le maître atteint la porte }.
   */
  forecast() {
    if (!this.nextWave || (this.phase !== 'prep' && this.phase !== 'choix')) return null;
    const f = new Sim({ ...this.opts, deck: [], seed: 99991 + this.wave * 7 + this.units.length, noContract: true, noOffers: true, noRewards: true, waveOverride: null, relics: [...this.relics] });
    f.wave = this.wave; f.wavesCleared = this.wavesCleared; f.flameMax = this.flameMax; f.flame = this.flame; f.braise = 0; f.levels = this.levels;
    for (const u of this.units) { const c = f._place(u.def, u.c, u.r); c.hp = u.hp; c.uses = u.kind === 'piege' ? u.usesMax : u.uses; }
    f.nextWave = this.nextWave; f.events.length = 0;
    f.startWave();
    let door = false; let guard = 0;
    while (f.phase === 'vague' && guard++ < 6000) { f.update(0.06); for (const ev of f.events) if (ev.t === 'door') door = true; f.events.length = 0; }
    return { lost: this.flame - f.flame, dead: f.phase === 'perdu' || f.flame <= 0, boss: door, timeout: guard >= 6000 };
  }
  takeEvents() { const e = this.events; this.events = []; return e; }
}

const _tmp = {};
function dist2(a, x, z) { const dx = a.x - x, dz = a.z - z; return dx * dx + dz * dz; }
export { dist2 };
