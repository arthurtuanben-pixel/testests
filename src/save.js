// Sauvegarde locale (localStorage) : progression entre les veillées et options.
import { STARTER_COLLECTION, STARTER_DECK } from './data/cards.js';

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
    options: { master: 0.8, music: 0.6, sfx: 0.9, crt: 0.7, dither: 1, res: 300, shake: 1, speed: 1, fullHand: true },
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const s = JSON.parse(raw);
    const d = defaultSave();
    // fusion prudente : une ancienne sauvegarde garde ses valeurs, les nouveaux champs prennent leur défaut
    const out = { ...d, ...s };
    out.options = { ...d.options, ...(s.options || {}) };
    out.stats = { ...d.stats, ...(s.stats || {}) };
    out.collection = { ...d.collection, ...(s.collection || {}) };
    if (!Array.isArray(out.deck) || out.deck.length < 8) out.deck = [...STARTER_DECK];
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
