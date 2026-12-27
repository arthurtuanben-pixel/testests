// Tests de la simulation et des données (Node, sans navigateur) : node --test tests/sim.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDS, CARD_IDS, STARTER_DECK, STARTER_COLLECTION } from '../src/data/cards.js';
import { ENEMIES } from '../src/data/enemies.js';
import { ZONES, COLS, ROWS, expandPath, makeWave, waveSummary } from '../src/data/zones.js';
import { UPGRADES, SECRETS, metaFromSave, deckSize } from '../src/data/meta.js';
import { Sim, mulberry } from '../src/sim.js';
import { playRun, botPrep } from '../src/bot.js';
import { defaultSave } from '../src/save.js';

const Z = ZONES[0];
const mk = (o = {}) => new Sim({ zone: Z, deck: [...STARTER_DECK], seed: 42, ...o });

test('contenu : 30+ cartes, 10+ ennemis, 3 boss, 4 zones', () => {
  assert.ok(CARD_IDS.length >= 30, 'cartes : ' + CARD_IDS.length);
  const foes = Object.values(ENEMIES);
  assert.ok(foes.filter((e) => !e.boss).length >= 10);
  assert.equal(foes.filter((e) => e.boss).length, 3);
  assert.equal(ZONES.length, 4);
});

test('cartes : données complètes et cohérentes', () => {
  for (const id of CARD_IDS) {
    const c = CARDS[id];
    assert.ok(c.name && c.text && c.type, id);
    assert.ok(['tourelle', 'piege', 'creature', 'rituel'].includes(c.type), id);
    assert.ok(Number.isInteger(c.cost) && c.cost >= 0 && c.cost <= 6, id + ' coût');
    assert.ok(Array.isArray(c.tags), id);
    if (c.type === 'creature') assert.ok(c.hp > 0, id + ' vie');
    if (c.type === 'piege') assert.ok(c.uses > 0, id + ' usages');
    if (c.type === 'rituel') assert.ok(['zone', 'unite', 'tourelle', 'aucune'].includes(c.target), id + ' cible');
  }
  for (const id of [...STARTER_DECK, ...STARTER_COLLECTION]) assert.ok(CARDS[id], 'carte de départ inconnue : ' + id);
  for (const id of STARTER_DECK) assert.ok(STARTER_COLLECTION.includes(id));
});

test('zones : chemins contigus, dans le plateau, arrivant à la cabane', () => {
  for (const z of ZONES) {
    let end = null;
    for (const way of z.paths) {
      const cells = expandPath(way);
      for (let i = 0; i < cells.length; i++) {
        const [c, r] = cells[i];
        assert.ok(c >= 0 && c < COLS && r >= 0 && r < ROWS, z.id + ' hors plateau');
        if (i) assert.equal(Math.abs(c - cells[i - 1][0]) + Math.abs(r - cells[i - 1][1]), 1, z.id + ' chemin non contigu');
        assert.ok(!z.blocks.some(([bc, br]) => bc === c && br === r), z.id + ' décor sur le chemin ' + c + ',' + r);
      }
      const last = cells[cells.length - 1].join(',');
      if (end) assert.equal(last, end, z.id + ' : tous les chemins mènent à la même cabane'); else end = last;
      assert.ok(cells.length >= 10, z.id + ' chemin trop court');
    }
    const sim = new Sim({ zone: z, deck: [...STARTER_DECK], seed: 1 });
    const free = sim.grid.flat().filter((c) => c.type === 'libre').length;
    assert.ok(free >= 20, z.id + ' : assez de cases pour les tourelles (' + free + ')');
    for (const [id] of z.pool) assert.ok(ENEMIES[id], z.id + ' ennemi inconnu ' + id);
    assert.ok(ENEMIES[z.boss].boss);
  }
});

test('vagues : chaque vague a des machines, la dernière a un boss, le budget grandit', () => {
  for (const z of ZONES) {
    let prev = 0;
    for (let w = 0; w < z.waves; w++) {
      const wave = makeWave(z, w, mulberry(w + 5));
      assert.ok(wave.groups.length > 0, z.id + ' vague vide ' + w);
      for (const g of wave.groups) { assert.ok(ENEMIES[g.type]); assert.ok(g.count >= 1); assert.ok(g.path < z.paths.length); }
      assert.ok(waveSummary(wave).length > 0);
      if (w === z.waves - 1) assert.ok(wave.boss, z.id + ' : boss final');
      if (!wave.boss) { assert.ok(wave.budget > prev, z.id + ' budget croissant'); prev = wave.budget; }
    }
  }
});

test('pose : tourelle hors chemin, piège et créature sur le chemin, coût payé', () => {
  const sim = mk({ noShuffle: true, deck: ['chien', 'machoires', 'cloueuse', 'cloueuse', 'cloueuse'] });
  const i = sim.hand.indexOf('cloueuse');
  assert.ok(sim.whyNot('cloueuse', { c: 1, r: 1 }), 'refusée sur le chemin');
  assert.equal(sim.whyNot('cloueuse', { c: 2, r: 3 }), null);
  const b = sim.braise;
  assert.ok(sim.playCard(i, { c: 2, r: 3 }).ok);
  assert.equal(sim.braise, b - CARDS.cloueuse.cost);
  assert.equal(sim.units.length, 1);
  assert.ok(sim.whyNot('cloueuse', { c: 2, r: 3 }), 'case occupée');
  assert.ok(sim.whyNot('machoires', { c: 0, r: 5 }), 'piège refusé hors chemin');
  assert.equal(sim.whyNot('machoires', { c: 1, r: 1 }), null);
  assert.equal(sim.discard.length, 1);
});

test('sacrifice : rend des braises, la chèvre en rend plus et fait piocher', () => {
  const sim = mk({ noShuffle: true, deck: ['mortier', 'mortier', 'mortier', 'chevre', 'cloueuse', 'cloueuse', 'cloueuse', 'cloueuse'] });
  sim.braise = 10;
  sim.playCard(sim.hand.indexOf('chevre'), { c: 1, r: 1 });
  const u = sim.units[0]; const b = sim.braise; const h = sim.hand.length;
  assert.ok(sim.sacrifice(u));
  assert.equal(sim.braise, b + 3);
  assert.equal(sim.hand.length, h + 1);
  assert.equal(sim.units.length, 0);
  assert.equal(sim.cell(1, 1).unit, null);
});

test('vague : les machines avancent, fuient, et soufflent la flamme', () => {
  const sim = mk({ waveOverride: () => ({ index: 0, groups: [{ type: 'tique', count: 2, gap: 0.5, delay: 0, path: 0 }] }) });
  sim.startWave();
  for (let i = 0; i < 2000 && sim.phase === 'vague'; i++) sim.update(0.05);
  assert.equal(sim.flame, sim.flameMax - 2);
  assert.equal(sim.stats.leaks, 2);
});

test('défaite : flamme à zéro → tout le sac est perdu', () => {
  const sim = mk({ meta: { flameMax: 1 }, waveOverride: () => ({ index: 0, groups: [{ type: 'tique', count: 1, gap: 1, delay: 0, path: 0 }] }) });
  sim.bag.ferraille = 100; sim.bag.cards.push('orgue');
  sim.startWave();
  for (let i = 0; i < 2000 && !sim.outcome; i++) sim.update(0.05);
  assert.equal(sim.outcome, 'perdu');
  assert.equal(sim.result.ferraille, 0);
  assert.deepEqual(sim.result.cards, []);
});

test('extraction : partir applique la prime de veillée', () => {
  const sim = mk({ noRewards: true, waveOverride: (w) => (w === 0 ? { index: 0, groups: [{ type: 'tique', count: 3, gap: 1, delay: 0, path: 0 }] } : null) });
  botPrep(sim);
  sim.startWave();
  for (let i = 0; i < 4000 && sim.phase === 'vague'; i++) sim.update(0.05);
  assert.equal(sim.phase, 'choix');
  const raw = sim.bag.ferraille;
  assert.ok(raw >= 3);
  sim.leave();
  assert.equal(sim.outcome, 'parti');
  assert.equal(sim.result.ferraille, Math.round(raw * 1.06));
});

test('synergie : le feu fait double dégât sur une machine huilée', () => {
  const sim = mk();
  sim.phase = 'vague';
  const a = sim.spawn('blinde', 0, 3), b = sim.spawn('blinde', 0, 3);
  sim.apply(b, { oil: 5 });
  const da = sim.damage(a, 20, { kind: 'rituel', fire: true });
  const db = sim.damage(b, 20, { kind: 'rituel', fire: true });
  assert.ok(db > da * 1.8, `huilée ${db} contre ${da}`);
  assert.ok(b.st.burn > 0, 'la machine huilée s\'enflamme');
});

test('synergie : la rouille annule l\'armure, la lanterne étend la portée', () => {
  const sim = mk();
  sim.phase = 'vague';
  const a = sim.spawn('blinde', 0, 3);
  const d1 = sim.damage(a, 6, { kind: 'tir' });
  sim.apply(a, { rust: 5 });
  const d2 = sim.damage(a, 6, { kind: 'tir' });
  assert.ok(d2 > d1 * 2);
  sim.phase = 'prep'; sim.braise = 20; sim.hand = ['cloueuse', 'lanterne'];
  sim.playCard(0, { c: 2, r: 3 });
  const t = sim.units[0]; const r0 = sim.unitRange(t);
  sim.playCard(0, { c: 2, r: 4 });
  assert.ok(sim.unitRange(t) > r0);
});

test('le bot termine une veillée dans chaque zone', () => {
  for (const z of ZONES) {
    const r = playRun({ zone: z, deck: [...STARTER_DECK], seed: 7 }, { leaveAfter: 99 });
    assert.ok(!r.timeout, z.id + ' : la partie se termine');
    assert.ok(['gagne', 'perdu'].includes(r.outcome), z.id);
    assert.ok(r.wavesCleared >= 0 && r.kills >= 0);
    if (z === Z) assert.ok(r.kills > 0, 'le deck de départ détruit des machines dans la première zone');
  }
  const early = playRun({ zone: Z, deck: [...STARTER_DECK], seed: 9 }, { leaveAfter: 2 });
  assert.ok(['parti', 'perdu'].includes(early.outcome));
});

test('méta : améliorations, secrets et sauvegarde par défaut', () => {
  const s = defaultSave();
  assert.equal(deckSize(s), 12);
  assert.equal(metaFromSave(s).flameMax, 5);
  s.upgrades.meche = 2; s.upgrades.presentoir = 1;
  assert.equal(metaFromSave(s).flameMax, 7);
  assert.equal(deckSize(s), 14);
  for (const u of UPGRADES) assert.equal(u.cost.length, u.noyaux.length, u.id);
  for (const x of SECRETS) { assert.equal(typeof x.cond(s), 'boolean'); assert.ok(x.lore.length > 40); if (x.reward.card) assert.ok(CARDS[x.reward.card], x.id); }
});

test('rester use la bougie : une flamme après les vagues 3, 5, 7… mais jamais la dernière', () => {
  const sim = mk({ noOffers: true });
  sim.phase = 'choix'; sim.wavesCleared = 2; sim.wave = 2;
  assert.equal(sim.stayCost(), 0);
  sim.wavesCleared = 3; sim.wave = 3;
  assert.equal(sim.stayCost(), 1);
  const f = sim.flame; sim.stay();
  assert.equal(sim.flame, f - 1);
  sim.phase = 'choix'; sim.wavesCleared = 5; sim.flame = 1;
  assert.ok(!sim.wickOptions().includes('flamme'), 'la dernière flamme ne fond pas');
  const b0 = sim.braise; sim.stay('braises');
  assert.equal(sim.flame, 1); assert.equal(sim.braise, b0 + sim.waveBraise() - 3, 'la nuit prend trois braises à la place');
});

test('offres du Cirier : flamme contre carte rare, pièce contre prime, prêt de braises', () => {
  let sim = mk(); sim.phase = 'choix'; sim.offer = 'flamme';
  let f = sim.flame; let o = sim.acceptOffer();
  assert.equal(sim.flame, f - 1); assert.equal(CARDS[o.card].rare, 2); assert.ok(sim.bag.cards.includes(o.card));
  assert.equal(sim.acceptOffer(), null, 'une offre ne se prend qu\'une fois');
  sim = mk(); sim.braise = 20; sim.hand = ['cloueuse', 'mortier'];
  sim.playCard(0, { c: 2, r: 3 }); sim.playCard(0, { c: 2, r: 4 });
  sim.phase = 'choix'; sim.offer = 'unite'; const lb = sim.lootBonus;
  o = sim.acceptOffer();
  assert.equal(o.unit, CARDS.mortier.name, 'il prend la plus chère'); assert.equal(sim.units.length, 1); assert.ok(sim.lootBonus > lb);
  sim = mk(); sim.phase = 'choix'; sim.offer = 'pret'; const b = sim.braise; const before = sim.nextWave.budget;
  sim.acceptOffer();
  assert.equal(sim.braise, b + 5); assert.ok(sim.nextWave.budget > before, 'la vague suivante grossit');
});

test('attiser : une fois par vague, les tourelles tirent plus vite', () => {
  const sim = mk({ waveOverride: () => ({ index: 0, groups: [{ type: 'blinde', count: 1, gap: 1, delay: 0, path: 0 }] }) });
  assert.equal(sim.attise(), false, 'pas hors vague');
  sim.startWave();
  assert.equal(sim.attise(), true); assert.ok(sim.stoke > 0);
  assert.equal(sim.attise(), false, 'une seule fois');
  sim.braise = 9; sim.hand = ['cloueuse']; sim.playCard(0, { c: 2, r: 3 });
  for (let i = 0; i < 130 && sim.stoke > 0; i++) sim.update(0.05);
  assert.ok(sim.units[0].disabled > 0, 'après l\'emballement, les tourelles s\'essoufflent');
});

test('carnage : quatre machines détruites coup sur coup rendent une braise', () => {
  const sim = mk(); sim.phase = 'vague';
  const b = sim.braise;
  for (let i = 0; i < 4; i++) sim.kill(sim.spawn('tique', 0, 2));
  assert.equal(sim.braise, b + 1);
  for (let i = 0; i < 12; i++) sim.kill(sim.spawn('tique', 0, 2));
  assert.equal(sim.braise, b + 2, 'deux carnages au plus par vague');
});

test('meute : deux Bêtes voisines frappent plus fort', () => {
  const sim = mk(); sim.braise = 20; sim.hand = ['chien', 'chien'];
  sim.playCard(0, { c: 1, r: 1 });
  assert.equal(sim.units[0].pack, 0);
  sim.playCard(0, { c: 1, r: 2 });
  assert.equal(sim.units[0].pack, 1); assert.equal(sim.units[1].pack, 1);
});

test('prime de vague : chaque vague repoussée ajoute de la ferraille au sac', () => {
  const sim = mk({ noRewards: true, noOffers: true, waveOverride: (w) => (w === 0 ? { index: 0, groups: [{ type: 'tique', count: 1, gap: 1, delay: 0, path: 0 }] } : null) });
  botPrep(sim); sim.startWave();
  for (let i = 0; i < 4000 && sim.phase === 'vague'; i++) sim.update(0.05);
  assert.ok(sim.bag.ferraille >= 40, 'prime de 40 dans la Clairière');
});

test('breloques : proposées après la vague 3, effets appliqués', async () => {
  const { RELICS, RELIC_IDS } = await import('../src/data/relics.js');
  assert.ok(RELIC_IDS.length >= 12);
  for (const id of RELIC_IDS) { assert.ok(RELICS[id].name && RELICS[id].text.length > 10); assert.ok(RELICS[id].icon.startsWith('c:') && CARDS[RELICS[id].icon.slice(2)], id + ' : icône'); }
  const sim = mk({ noOffers: true });
  sim.phase = 'vague'; sim.wavesCleared = 2; sim.wave = 2; sim.currentWave = sim.nextWave;
  sim._waveCleared();
  assert.equal(sim.phase, 'recompense'); assert.equal(sim.rewardKind, 'breloque'); assert.equal(sim.rewardOptions.length, 3);
  const id = sim.rewardOptions[0];
  sim.pickReward(0);
  assert.ok(sim.relics.has(id)); assert.equal(sim.phase, 'choix');
  const s2 = mk(); const f = s2.flameMax; const wb = s2.waveBraise();
  s2.addRelic('meche'); assert.equal(s2.flameMax, f - 1); assert.equal(s2.waveBraise(), wb + 2);
  s2.addRelic('oeil'); s2.braise = 9; s2.hand = ['cloueuse']; s2.playCard(0, { c: 2, r: 3 });
  assert.ok(Math.abs(s2.unitRange(s2.units[0]) - (CARDS.cloueuse.range + 0.3)) < 1e-9);
  s2.addRelic('patte'); s2.drawsBought = 3; assert.equal(s2.drawCost(), 1);
});

test('pièges : désarmés quand ils sont usés, réarmés à la vague suivante', () => {
  const sim = mk({ noRewards: true, noOffers: true, waveOverride: (w) => (w === 0 ? { index: 0, groups: [{ type: 'tique', count: 3, gap: 0.8, delay: 0, path: 0 }] } : null) });
  sim.braise = 9; sim.hand = ['mine', 'cloueuse', 'cloueuse', 'cloueuse'];
  sim.playCard(0, { c: 1, r: 1 }); sim.playCard(0, { c: 2, r: 3 }); sim.playCard(0, { c: 4, r: 3 }); sim.playCard(0, { c: 3, r: 4 });
  const mine = sim.units[0];
  sim.startWave();
  let spentSeen = false;
  for (let i = 0; i < 4000 && sim.phase === 'vague'; i++) { sim.update(0.05); if (mine.spent) spentSeen = true; }
  assert.ok(spentSeen, 'la mine a explosé');
  assert.ok(mine.alive, 'elle reste sur la maquette');
  assert.equal(mine.spent, false, 'réarmée après la vague'); assert.equal(mine.uses, 1);
});

test('exécution : un piège frappe double une machine étourdie', () => {
  const sim = mk(); sim.phase = 'vague'; sim.braise = 9; sim.hand = ['pieux'];
  sim.playCard(0, { c: 1, r: 1 });
  const trap = sim.units[0];
  const a = sim.spawn('blinde', 0, 0.9), b = sim.spawn('blinde', 0, 0.9);
  sim.apply(b, { stun: 3 });
  const ha = a.hp, hb = b.hp;
  sim._trap(trap, a); sim._trap(trap, b);
  assert.ok((hb - b.hp) > (ha - a.hp) * 1.8);
});

test('partir depuis la préparation : possible après la première vague, pas avant', () => {
  const sim = mk();
  assert.equal(sim.leave(), false, 'pas avant d\'avoir tenu une vague');
  sim.wavesCleared = 2; sim.wave = 2; sim.bag.ferraille = 100;
  assert.equal(sim.leave(), true); assert.equal(sim.outcome, 'parti');
});

test('contrat de veillée : tenu, il met un noyau dans le sac', async () => {
  const { CONTRACTS, CONTRACT_IDS } = await import('../src/data/contracts.js');
  assert.ok(CONTRACT_IDS.length >= 6);
  for (const id of CONTRACT_IDS) assert.ok(CONTRACTS[id].goal >= 1 && CONTRACTS[id].text.length > 10);
  const sim = mk({ contract: 'donateur' }); sim.braise = 30; sim.hand = ['chevre', 'chevre', 'chevre'];
  for (const r of [1, 2]) { sim.playCard(0, { c: 1, r }); }
  sim.playCard(0, { c: 2, r: 2 });
  const n0 = sim.bag.noyaux;
  for (const u of [...sim.units]) sim.sacrifice(u);
  assert.ok(sim.contract.done); assert.equal(sim.bag.noyaux, n0 + 1);
  const s2 = mk({ contract: 'bucher' }); s2.phase = 'vague';
  for (let i = 0; i < 12; i++) s2.apply(s2.spawn('blinde', 0, 2), { burn: [1, 2] });
  assert.ok(s2.contract.done);
  assert.equal(mk({ noContract: true }).contract, null);
});

test('le maître de zone s\'arrête à la porte et souffle une flamme à la fois', () => {
  const sim = mk({ meta: { flameMax: 60 }, waveOverride: () => ({ index: 0, groups: [{ type: 'glas', count: 1, gap: 1, delay: 0, path: 0, boss: true }] }) });
  sim.startWave();
  let door = false, steps = 0, hits = 0, prev = sim.flame, ok = true;
  while (sim.phase === 'vague' && steps++ < 4000) {
    sim.update(0.05);
    for (const ev of sim.events) { if (ev.t === 'door') door = true; if (ev.t === 'leak' && ev.door) hits++; }
    sim.events.length = 0;
    if (prev - sim.flame > 3) ok = false; // jamais toutes les flammes d'un coup
    prev = sim.flame;
  }
  assert.ok(door, 'il atteint la porte'); assert.ok(hits >= 3, 'il cogne plusieurs fois : ' + hits); assert.ok(ok, 'pas de mort sèche');
  assert.ok(sim.enemies.some((e) => e.def.boss && e.atDoor), 'il reste à la porte, encore attaquable');
});

test('présage : prédit les flammes perdues sans toucher à la vraie partie', () => {
  const sim = mk({ noRewards: true, noOffers: true });
  const snap = JSON.stringify([sim.flame, sim.braise, sim.hand, sim.units.length, sim.wave]);
  const f0 = sim.forecast();
  assert.ok(f0 && f0.lost > 0, 'sans défense, des machines passent');
  assert.equal(JSON.stringify([sim.flame, sim.braise, sim.hand, sim.units.length, sim.wave]), snap, 'la partie n\'a pas bougé');
  sim.braise = 30; sim.hand = ['cloueuse', 'cloueuse', 'mortier', 'mortier'];
  sim.playCard(0, { c: 2, r: 3 }); sim.playCard(0, { c: 4, r: 3 }); sim.playCard(0, { c: 3, r: 4 }); sim.playCard(0, { c: 2, r: 4 });
  const f1 = sim.forecast();
  assert.ok(f1.lost < f0.lost, 'avec des tourelles, le présage s\'améliore');
  sim.startWave(); assert.equal(sim.forecast(), null, 'pas de présage en pleine vague');
});

test('butin des zones riches : le multiplicateur monte sur les premières vagues', () => {
  const sim = new Sim({ zone: ZONES[2], deck: [...STARTER_DECK], seed: 3 });
  assert.equal(sim.zoneMul(), 1); const p0 = sim.wavePrime();
  sim.wave = 5; assert.equal(sim.zoneMul(), ZONES[2].lootMul); assert.ok(sim.wavePrime() > p0 * 2);
});

test('contrat tiré selon le deck : pas de Bûcher sans feu, pas de Meute sans bêtes', () => {
  const plain = ['cloueuse', 'cloueuse', 'cloueuse', 'mortier', 'mortier', 'guetteur', 'guetteur', 'harpon', 'lanterne', 'poudre'];
  for (let seed = 1; seed < 40; seed++) {
    const c = new Sim({ zone: Z, deck: plain, seed }).contract.id;
    assert.ok(!['bucher', 'givreur', 'bourreau', 'meute'].includes(c), 'contrat impossible tiré : ' + c);
  }
});

test('un piège qui a tenu une vague gagne un usage', () => {
  const sim = mk({ noRewards: true, noOffers: true, waveOverride: (w) => (w === 0 ? { index: 0, groups: [{ type: 'tique', count: 2, gap: 1, delay: 0, path: 0 }] } : null) });
  sim.braise = 9; sim.hand = ['pieux', 'cloueuse', 'cloueuse'];
  sim.playCard(0, { c: 1, r: 1 }); sim.playCard(0, { c: 2, r: 3 }); sim.playCard(0, { c: 4, r: 3 });
  const trap = sim.units[0]; const u0 = trap.usesMax;
  sim.startWave();
  for (let i = 0; i < 4000 && sim.phase === 'vague'; i++) sim.update(0.05);
  assert.equal(trap.usesMax, u0 + 1); assert.equal(trap.uses, u0 + 1);
});
