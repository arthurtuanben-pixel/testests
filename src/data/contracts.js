// Contrats de veillée : un objectif facultatif tiré au début de chaque veillée. Tenu, il rapporte un noyau.
export const CONTRACTS = {
  bucher: { name: 'Bûcher', text: 'Enflamme 12 machines.', goal: 12 },
  givreur: { name: 'Givreur', text: 'Fige 8 machines.', goal: 8 },
  carnassier: { name: 'Carnassier', text: 'Déclenche 4 carnages.', goal: 4 },
  bourreau: { name: 'Bourreau', text: 'Réussis 4 exécutions : un piège sur une machine figée ou étourdie.', goal: 4 },
  donateur: { name: 'Donateur', text: 'Sacrifie 3 cartes posées.', goal: 3 },
  meute: { name: 'Meute', text: 'Aie 3 Bêtes posées en même temps.', goal: 3 },
  porte: { name: 'Porte close', text: 'Tiens 3 vagues de suite sans qu\'une machine atteigne la cabane.', goal: 3 },
  econome: { name: 'Économe', text: 'Termine une vague avec 6 braises ou plus en poche.', goal: 1 },
};
for (const id in CONTRACTS) CONTRACTS[id].id = id;
export const CONTRACT_IDS = Object.keys(CONTRACTS);
