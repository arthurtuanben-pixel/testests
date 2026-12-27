// Bot de test et d'équilibrage : joue des veillées entières sur la simulation pure.
import { CARDS } from './data/cards.js';
import { ZONES, COLS, ROWS } from './data/zones.js';
import { Sim, dist2 } from './sim.js';

/** Choisit la meilleure case pour une carte (heuristique simple mais raisonnable). */
export function bestCell(sim, id) {
  const def = CARDS[id];
  const cells = sim.validCells(id);
  if (!cells.length) return null;
  let best = null, bs = -Infinity;
  for (const { c, r } of cells) {
    let s = 0;
    if (def.type === 'tourelle') {
      if (def.special === 'soutien') {
        for (const u of sim.units) if (u.kind === 'tourelle' && u.def.rate && Math.abs(u.c - c) <= 1 && Math.abs(u.r - r) <= 1) s += 3;
        s += sim.coverage(c, r, def.range) * 0.05;
      } else {
        s = sim.coverage(c, r, def.range);
        if (def.minRange) s -= sim.coverage(c, r, def.minRange);
        for (const u of sim.units) if (u.def.aura && Math.abs(u.c - c) <= 1 && Math.abs(u.r - r) <= 1) s += 2;
        s += r * 0.15; // un peu plus près de la cabane
      }
    } else {
      // pièges et créatures : sur le chemin, là où les tourelles couvrent le mieux
      const x = c - (COLS - 1) / 2, z = r - (ROWS - 1) / 2;
      for (const u of sim.units) if (u.kind === 'tourelle' && u.def.rate && dist2(u, x, z) <= sim.unitRange(u) ** 2) s += 2;
      for (const u of sim.units) if (u.kind !== 'tourelle' && Math.abs(u.c - c) + Math.abs(u.r - r) <= 1) s -= 1.5;
      const d = sim.paths[0].cellD.get(c + r * COLS);
      if (d !== undefined) s += def.type === 'creature' ? d * 0.08 : -Math.abs(d - sim.paths[0].len * 0.45) * 0.1;
      if (id === 'brasero') for (const u of sim.units) if (u.id === 'flaque') { const du = sim.paths[0].cellD.get(u.c + u.r * COLS); if (du !== undefined && d === du + 1) s += 6; }
    }
    s += sim.rand() * 0.3;
    if (s > bs) { bs = s; best = { c, r }; }
  }
  return best;
}

/** Joue les cartes de pose pendant la préparation. */
export function botPrep(sim, style = {}) {
  let guard = 0;
  while (guard++ < 30) {
    let played = false;
    // d'abord les tourelles et créatures les plus chères jouables, puis les pièges
    const order = sim.hand.map((id, i) => ({ id, i, def: CARDS[id] }))
      .filter((h) => h.def.type !== 'rituel' && h.def.cost <= sim.braise)
      .sort((a, b) => (b.def.type === 'tourelle') - (a.def.type === 'tourelle') || b.def.cost - a.def.cost);
    for (const h of order) {
      const cell = bestCell(sim, h.id);
      if (cell && sim.playCard(h.i, cell).ok) { played = true; break; }
    }
    if (!played) {
      const pacte = sim.hand.indexOf('pacte');
      if (pacte >= 0 && sim.flame > 3 && style.greedy) { sim.playCard(pacte); continue; }
      const recel = sim.hand.indexOf('recel');
      if (recel >= 0 && sim.braise >= 1 && style.greedy) { sim.playCard(recel); continue; }
      if (sim.braise >= sim.drawCost() + 2 && sim.hand.length < 4 && sim.buyDraw()) continue;
      break;
    }
  }
}

/** Rituels en cours de vague. */
export function botWave(sim) {
  if (!sim.enemies.length) return;
  if (!sim.stoked && (sim.enemies.length >= 6 || sim.enemies.some((e) => e.def.boss && e.d > 2))) sim.attise();
  for (let i = 0; i < sim.hand.length; i++) {
    const id = sim.hand[i]; const def = CARDS[id];
    if (def.type !== 'rituel' || def.cost > sim.braise) continue;
    const n = sim.enemies.length;
    if (def.target === 'zone') {
      // vise la case avec le plus de machines
      let best = null, bn = 0;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const x = c - (COLS - 1) / 2, z = r - (ROWS - 1) / 2; let k = 0;
        for (const e of sim.enemies) if (dist2(e, x, z) <= (def.radius || 1) ** 2) k++;
        if (k > bn) { bn = k; best = { c, r }; }
      }
      const need = id === 'tonnerre' ? 1 : id === 'signal' ? 3 : 2;
      const strong = id === 'tonnerre' ? sim.enemies.some((e) => e.hp > 50) : true;
      if (best && bn >= need && strong) { sim.playCard(i, best); return; }
    } else if (def.target === 'aucune') {
      if ((id === 'cloche' || id === 'blizzard' || id === 'maree' || id === 'minuit') && n >= 5) { sim.playCard(i); return; }
      if (id === 'colle' && sim.units.some((u) => u.kind === 'creature' && u.hp < u.maxHp * 0.4)) { sim.playCard(i); return; }
    } else if (def.target === 'tourelle' && n >= 4) {
      const t = sim.units.filter((u) => u.kind === 'tourelle' && u.def.rate && u.boost <= 0).sort((a, b) => b.def.cost - a.def.cost)[0];
      if (t) { sim.playCard(i, { c: t.c, r: t.r }); return; }
    }
  }
  // pose en urgence ce qui est jouable
  if (sim.braise >= 2 && sim.enemies.length > 6) botPrep(sim);
}

/**
 * Joue une veillée complète. policy : { leaveAfter (nb de vagues, 99 = jusqu'au bout), minFlame (part si flamme ≤), greedy }
 * Renvoie le résultat de la simulation + quelques mesures.
 */
export function playRun(opts, policy = {}) {
  const sim = new Sim(opts);
  const leaveAfter = policy.leaveAfter ?? 99;
  const minFlame = policy.minFlame ?? 0;
  const dt = 0.05;
  let ticks = 0; let waveSeconds = 0;
  const flameByWave = [];
  while (!sim.outcome && ticks < 400000) {
    ticks++;
    switch (sim.phase) {
      case 'prep': botPrep(sim, policy); sim.startWave(); break;
      case 'vague':
        sim.update(dt); waveSeconds += dt;
        if (ticks % 8 === 0) botWave(sim);
        break;
      case 'recompense': {
        // préfère les tourelles rares
        if (sim.rewardKind === 'breloque') { sim.pickReward(0); break; }
        const o = sim.rewardOptions; let bi = 0, bs = -1;
        o.forEach((id, i) => { const d = CARDS[id]; const s = d.rare * 2 + (d.type === 'tourelle' ? 1.5 : d.type === 'creature' ? 1 : 0.5) + d.cost * 0.1; if (s > bs) { bs = s; bi = i; } });
        sim.pickReward(bi);
        break;
      }
      case 'choix':
        flameByWave.push(sim.flame);
        if (policy.offers && sim.offer && (sim.offer !== 'flamme' || sim.flame > 3)) sim.acceptOffer();
        if (sim.wavesCleared >= leaveAfter || sim.flame <= minFlame) sim.leave(); else { const w = sim.wickOptions(); sim.stay(w.includes('braises') && sim.flame <= 3 ? 'braises' : w.includes('flamme') ? 'flamme' : w[0]); }
        break;
      default: sim.update(dt);
    }
    sim.events.length = 0;
  }
  return { ...sim.result, flame: sim.flame, waveSeconds, flameByWave, units: sim.units.length, dmg: sim.stats.dmg, timeout: !sim.outcome };
}

export { ZONES };
