// Sauvegarde locale (localStorage) : progression entre les veillées et options.
import { CARDS, STARTER_COLLECTION, STARTER_DECK } from './data/cards.js';

const KEY = 'cire-ferraille-v1';

export function defaultSave() {
  return {
    v: 1,
    ferraille: 0, noyaux: 0,
    collection: Object.fromEntries(STARTER_COLLECTION.map((id) => [id, 1])), // id → niveau
    deck: [...STARTER_DECK],
    upgrades: {},            // id d'amélioration → niveau
    zones: {},               // id de zone → { best: vagues max, cleared: bool, runs }
    secrets: {},             // id → 0 inconnu / 1 disponible / 2 ouvert
    shop: null,              // cartes proposées par le Cirier
    seen: {},                // ennemis déjà rencontrés, conseils déjà vus
    stats: { runs: 0, extracted: 0, lost: 0, kills: 0, bestHaul: 0, streak: 0, totalFerraille: 0 },
    tutorial: 0,             // 0 : jamais joué, 1 : première veillée faite
    ending: false,
    options: { master: 0.8, music: 0.6, sfx: 0.9, crt: 0.7, dither: 1, res: 300, shake: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1, speed: 1, fullHand: true },
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const s = JSON.parse(raw);
    const d = defaultSave();
    // fusion prudente : une ancienne sauvegarde garde ses valeurs, les nouveaux champs prennent leur défaut
    const out = { ...d, ...(s && typeof s === 'object' && !Array.isArray(s) ? s : {}) };
    const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    // chaque champ objet reprend son défaut s'il est absent ou abîmé
    for (const k of ['collection', 'upgrades', 'zones', 'secrets', 'seen', 'stats', 'options']) if (!obj(out[k])) out[k] = d[k];
    out.options = { ...d.options, ...out.options };
    out.stats = { ...d.stats, ...out.stats };
    out.collection = { ...d.collection, ...out.collection };
    for (const id of Object.keys(out.collection)) if (!CARDS[id]) delete out.collection[id];
    // le deck ne garde que des cartes connues et possédées ; vide, il redevient le deck de départ
    out.deck = Array.isArray(out.deck) ? out.deck.filter((id) => CARDS[id] && out.collection[id]) : [];
    if (!out.deck.length) out.deck = [...STARTER_DECK];
    if (Array.isArray(out.shop)) out.shop = out.shop.filter((id) => CARDS[id]); else out.shop = null;
    for (const k of ['ferraille', 'noyaux', 'tutorial']) if (typeof out[k] !== 'number' || !isFinite(out[k])) out[k] = d[k];
    return out;
  } catch (e) {
    console.warn('sauvegarde illisible, on repart de zéro', e);
    return defaultSave();
  }
}

export function writeSave(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { return false; }
}

export function resetSave() { try { localStorage.removeItem(KEY); } catch (e) { /* rien */ } return defaultSave(); }
