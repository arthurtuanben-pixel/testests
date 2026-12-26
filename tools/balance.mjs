// Équilibrage : fait jouer des veillées entières au bot.  node tools/balance.mjs [zone] [parties] [deck=starter|full]
import { playRun, ZONES } from '../src/bot.js';
import { CARDS, STARTER_DECK } from '../src/data/cards.js';

const zi = process.argv[2] !== undefined ? [Number(process.argv[2])] : [0, 1, 2, 3];
const N = Number(process.argv[3] || 40);
const DECKS = {
  starter: STARTER_DECK,
  mid: ['cloueuse', 'cloueuse', 'mortier', 'guetteur', 'cracheur', 'lancebraise', 'bobine', 'machoires', 'pieux', 'chien', 'golem', 'allumette', 'lanterne', 'harpon'],
  late: ['cloueuse', 'guetteur', 'guetteur', 'rouilleur', 'lancebraise', 'bobine', 'paratonnerre', 'orgue', 'harpon', 'ruche', 'alambic', 'soufflet', 'golem', 'ours', 'glyphe', 'cloche', 'lanterne', 'cracheur'],
};
const META = {
  starter: {},
  mid: { flameMax: 6, braiseStart: 5, braiseWave: 4 },
  late: { flameMax: 8, braiseStart: 6, braiseWave: 5, handStart: 6 },
};
const LVL = { starter: {}, mid: {}, late: Object.fromEntries(Object.keys(CARDS).map((k) => [k, 2])) };
for (const z of zi) {
  const zone = ZONES[z];
  for (const dk of (process.argv[4] ? [process.argv[4]] : z === 0 ? ['starter', 'mid'] : z === 1 ? ['starter', 'mid', 'late'] : ['mid', 'late'])) {
    const rows = [];
    for (const leaveAfter of [3, 5, 99]) {
      let win = 0, lost = 0, fer = 0, waves = 0, secs = 0, flame = 0; const dmg = {};
      for (let i = 0; i < N; i++) {
        const r = playRun({ zone, deck: DECKS[dk], seed: 1000 + i * 17 + z, meta: META[dk], levels: LVL[dk] }, { leaveAfter });
        if (r.outcome === 'gagne') win++; if (r.outcome === 'perdu') lost++;
        fer += r.ferraille; waves += r.wavesCleared; secs += r.waveSeconds; flame += r.flame;
        for (const k in r.dmg) dmg[k] = (dmg[k] || 0) + r.dmg[k];
      }
      rows.push({ zone: zone.id, deck: dk, partAprès: leaveAfter, victoires: win, défaites: lost, ferrailleMoy: Math.round(fer / N), vaguesMoy: +(waves / N).toFixed(1), flammeMoy: +(flame / N).toFixed(1), minutes: +(secs / N / 60).toFixed(1) });
      if (leaveAfter === 99) { const tot = Object.values(dmg).reduce((a, b) => a + b, 0) || 1; console.log('  dégâts :', Object.entries(dmg).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / tot * 100)}%`).join(', ')); }
    }
    console.table(rows);
  }
}
