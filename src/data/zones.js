// Zones : plateau 7 × 9, chemins, décor, vagues. Données pures.
// Cases (c, r) : c = colonne 0..6 (gauche→droite), r = rangée 0..8 (fond, côté hôte → devant, côté joueur).
// Les machines tombent au fond et marchent vers la cabane miniature, tout près du joueur.
export const COLS = 7;
export const ROWS = 9;

export const ZONES = [
  {
    id: 'clairiere', name: 'La Clairière', sub: 'Là où tout a commencé à tomber.',
    hpMul: 1.65, lootMul: 1, waves: 8, boss: 'glas', unlock: null,
    // points de passage (coins) de chaque chemin, du largage à la cabane
    paths: [[[1, 0], [1, 2], [5, 2], [5, 5], [2, 5], [2, 7], [3, 7], [3, 8]]],
    blocks: [[6, 0], [3, 0], [0, 4], [3, 3], [6, 7], [0, 8], [4, 6]],
    decor: { ground: 'herbe', props: ['sapin', 'sapin', 'rocher', 'souche', 'buisson', 'sapin'], border: ['sapin', 'sapin', 'rocher', 'buisson'] },
    palette: { ground: 0x3e6234, ground2: 0x34562e, path: 0xb09060, path2: 0xa38455, edge: 0x3a2a1a, chev: 0x6e5636, drop: 0x4a3a2c, fog: 0x06080a, accent: 0x6aa060, amb: [0.11, 0.12, 0.13] },
    weather: 'brume', mods: {}, modText: 'Brume légère : rien à signaler. Profites-en.',
    pool: [['tique', 0], ['glaneur', 0], ['bourdon', 2], ['levrier', 3], ['blinde', 4], ['couveuse', 5]],
    intro: 'Une clairière. Des sapins. Trop calme.',
  },
  {
    id: 'marais', name: 'Le Marais aux Épaves', sub: 'Elles rouillent. Puis elles se relèvent.',
    hpMul: 2.25, lootMul: 1.5, startBraise: 2, advice: 'Deux chemins : prévois de quoi couvrir les deux, et quelque chose contre ce qui vole.', waves: 9, boss: 'enclume', unlock: 'clairiere',
    paths: [
      [[0, 0], [0, 2], [3, 2], [3, 5], [5, 5], [5, 7], [3, 7], [3, 8]],
      [[6, 0], [6, 2], [3, 2], [3, 5], [5, 5], [5, 7], [3, 7], [3, 8]],
    ],
    blocks: [[3, 0], [1, 4], [0, 6], [6, 4], [5, 3], [1, 8], [6, 8], [2, 6]],
    decor: { ground: 'vase', props: ['epave', 'roseaux', 'tronc_noye', 'roseaux', 'epave', 'arbre_mort'], border: ['roseaux', 'arbre_mort', 'epave', 'roseaux'] },
    palette: { ground: 0x2c403e, ground2: 0x243634, path: 0x9a8a62, path2: 0x8e7e58, edge: 0x1c1a16, chev: 0x5a4e36, drop: 0x3a3428, fog: 0x060a0c, accent: 0x5a8a8a, amb: [0.11, 0.13, 0.15] },
    weather: 'pluie', mods: { burnDur: 0.65, chain: 1 }, modText: 'Pluie : les brûlures durent moins longtemps, mais la foudre saute une fois de plus.',
    pool: [['tique', 0], ['glaneur', 0], ['levrier', 1], ['bourdon', 1], ['blinde', 2], ['soudeur', 3], ['brouilleur', 4], ['couveuse', 4], ['spectre', 6]],
    intro: 'Le marais digère les machines. Lentement.',
  },
  {
    id: 'col', name: 'Le Col Blanc', sub: 'Le froid conserve tout. Même elles.',
    hpMul: 2.9, lootMul: 2.2, startBraise: 2, advice: 'Chemin très long, machines solides : rouille, gel et gros calibres.', waves: 10, boss: 'archange', unlock: 'marais',
    paths: [[[5, 0], [5, 1], [1, 1], [1, 3], [5, 3], [5, 5], [1, 5], [1, 7], [3, 7], [3, 8]]],
    blocks: [[0, 0], [6, 2], [3, 2], [0, 4], [3, 4], [6, 6], [3, 6], [6, 8], [0, 8]],
    decor: { ground: 'neige', props: ['sapin_neige', 'rocher_neige', 'congere', 'sapin_neige', 'rocher_neige'], border: ['sapin_neige', 'rocher_neige', 'congere'] },
    palette: { ground: 0xb2c4de, ground2: 0x9fb2d0, path: 0x5a4838, path2: 0x524234, edge: 0x241c18, chev: 0xa89478, drop: 0x2c2420, fog: 0x080a10, accent: 0x8ab0d8, amb: [0.12, 0.13, 0.17] },
    weather: 'neige', mods: { slowMul: 1.3, freezeMul: 1.4 }, modText: 'Grand froid : gel et ralentissements sont plus forts. L\'huile fige : elle ne ralentit plus.',
    pool: [['glaneur', 0], ['levrier', 0], ['bourdon', 0], ['blinde', 1], ['spectre', 2], ['bouclier', 3], ['soudeur', 3], ['belier', 5], ['obusier', 6], ['couveuse', 2], ['brouilleur', 4]],
    intro: 'Là-haut, on entend le ciel grincer.',
  },
  {
    id: 'cratere', name: 'Le Cratère', sub: 'L\'endroit exact où la première est tombée.',
    hpMul: 4.2, lootMul: 3, startBraise: 3, advice: 'Trois maîtres reviennent. Viens avec un deck renforcé (★) et la cabane améliorée.', waves: 12, boss: 'archange', unlock: 'col', final: true,
    paths: [
      [[1, 0], [1, 4], [5, 4], [5, 7], [3, 7], [3, 8]],
      [[5, 0], [5, 2], [3, 2], [3, 4], [5, 4], [5, 7], [3, 7], [3, 8]],
    ],
    blocks: [[3, 0], [0, 2], [6, 3], [3, 6], [0, 6], [1, 8], [6, 8], [2, 1]],
    decor: { ground: 'cendre', props: ['pic_cendre', 'debris', 'os_geant', 'pic_cendre', 'debris'], border: ['pic_cendre', 'debris', 'os_geant'] },
    palette: { ground: 0x2c282e, ground2: 0x242026, path: 0x9c8468, path2: 0x90795e, edge: 0xe85a18, edgeGlow: 0.6, chev: 0x54402e, drop: 0x3a2a22, fog: 0x0a0504, accent: 0xe8905a, amb: [0.20, 0.17, 0.17] },
    weather: 'cendres', mods: { burnDps: 1.4, carnage: 3 }, modText: 'Cendres chaudes : les brûlures cuisent plus fort, et un carnage (3 machines d\'un coup) rend une braise.',
    pool: [['glaneur', 0], ['levrier', 0], ['bourdon', 0], ['blinde', 0], ['couveuse', 1], ['spectre', 1], ['bouclier', 2], ['soudeur', 2], ['brouilleur', 2], ['belier', 3], ['obusier', 4], ['mante', 5]],
    bossAt: { 4: 'glas', 8: 'enclume', 11: 'archange' },
    intro: 'Tout en bas, quelque chose bat encore.',
  },
];
export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z]));

/** Déplie les points de passage en liste de cases contiguës. */
export function expandPath(way) {
  const out = [];
  for (let i = 0; i < way.length - 1; i++) {
    let [c, r] = way[i];
    const [c2, r2] = way[i + 1];
    const dc = Math.sign(c2 - c), dr = Math.sign(r2 - r);
    while (c !== c2 || r !== r2) { out.push([c, r]); c += dc; r += dr; }
  }
  out.push(way[way.length - 1]);
  return out;
}

export function cellX(c) { return c - (COLS - 1) / 2; }
export function cellZ(r) { return r - (ROWS - 1) / 2; }

// ---------------------------------------------------------------------------
// Génération des vagues : budget croissant, puisé dans le « pool » de la zone.
import { ENEMIES } from './enemies.js';

/**
 * Renvoie la vague `w` (0-indexée) : { groups:[{type,count,gap,delay,path}], boss, budget, label }
 * rand : générateur 0..1 (déterministe par veillée)
 */
export function makeWave(zone, w, rand, extraElites = 0, budgetMul = 1) {
  const last = w === zone.waves - 1;
  const bossId = zone.bossAt ? zone.bossAt[w] : (last ? zone.boss : null);
  const nPaths = zone.paths.length;
  let budget = (9 + w * 6.5 + w * w * 1.5) * (zone.final ? 0.95 : 1);
  budget *= budgetMul;
  if (bossId) budget *= 0.55;
  const pool = zone.pool.filter(([, from]) => w >= from).map(([id]) => id);
  const groups = [];
  let t = 0;
  // les nouveautés d'abord : le type débloqué à cette vague ouvre la marche
  const fresh = zone.pool.filter(([, from]) => from === w && w > 0).map(([id]) => id);
  let left = budget;
  let guard = 0;
  while (left > 0.9 && guard++ < 24) {
    let id = fresh.length ? fresh.shift() : pool[Math.floor(rand() * pool.length)];
    let def = ENEMIES[id];
    if (def.cost > left + 2 && id !== 'tique') { id = left >= 2.5 && pool.includes('glaneur') ? 'glaneur' : (pool.includes('tique') ? 'tique' : pool[0]); def = ENEMIES[id]; }
    const maxN = id === 'tique' ? 8 : def.cost >= 10 ? 1 : def.cost >= 6 ? 2 : 5;
    let n = Math.max(1, Math.min(maxN, Math.floor(left / def.cost), 1 + Math.floor(rand() * maxN)));
    if (id === 'tique') n = Math.max(3, n);
    const gap = id === 'tique' ? 0.35 : def.speed > 1 ? 0.5 : 0.9 + def.size;
    groups.push({ type: id, count: n, gap, delay: t, path: Math.floor(rand() * nPaths) });
    left -= n * def.cost;
    t += n * gap * 0.55 + 1.4 + rand() * 1.6;
  }
  for (let i = 0; i < extraElites; i++) {
    const el = pool.includes('mante') ? 'mante' : pool.includes('belier') ? 'belier' : 'blinde';
    groups.push({ type: el, count: 1, gap: 1, delay: 2 + i * 3, path: Math.floor(rand() * nPaths), bonus: true });
  }
  if (bossId) groups.push({ type: bossId, count: 1, gap: 1, delay: Math.min(t, 6), path: Math.floor(rand() * nPaths), boss: true });
  return { groups, boss: bossId, budget, index: w };
}

/** Résumé lisible d'une vague pour l'aperçu : [{type, count}] trié par menace */
export function waveSummary(wave) {
  const m = new Map();
  for (const g of wave.groups) m.set(g.type, (m.get(g.type) || 0) + g.count);
  return [...m.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => (ENEMIES[b.type].cost || 99) - (ENEMIES[a.type].cost || 99));
}
