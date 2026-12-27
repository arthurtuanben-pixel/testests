// Breloques : petits objets passifs que le Cirier propose pendant une veillée. Ils ne quittent pas la table.
export const RELICS = {
  oeil: { name: 'Œil de verre', text: 'Tes tourelles voient plus loin : portée +0,3.', icon: 'c:guetteur' },
  sablier: { name: 'Sablier fêlé', text: 'Les machines avancent 10 % moins vite.', icon: 'c:minuit' },
  pierre: { name: 'Pierre à feu', text: 'Tes brûlures durent moitié plus longtemps.', icon: 'c:allumette' },
  poche: { name: 'Poche cousue', text: 'Prime de veillée +0,15.', icon: 'c:recel' },
  patte: { name: 'Patte de corbeau', text: 'Piocher coûte toujours 1 braise.', icon: 'c:corbeau' },
  cire: { name: 'Cire d\'abeille', text: 'À chaque vague, la première machine qui atteint la cabane ne souffle rien.', icon: 'c:ruche' },
  soufflet: { name: 'Soufflet d\'or', text: 'Attiser dure 10 s au lieu de 6.', icon: 'c:soufflet' },
  lame: { name: 'Lame émoussée', text: 'Chaque sacrifice rend 1 braise de plus.', icon: 'c:couteau' },
  dent: { name: 'Dent de chien', text: 'Tes créatures ont 30 % de vie en plus.', icon: 'c:chien' },
  meche: { name: 'Mèche courte', text: '+2 braises à chaque vague, mais 1 flamme de moins au maximum.', icon: 'c:pacte' },
  clou: { name: 'Clou rouillé', text: 'Tes Cloueuses rouillent leurs cibles 2 s.', icon: 'c:cloueuse' },
  bocal: { name: 'Bocal de guêpes', text: 'Chaque piège qui se déclenche pique les machines voisines (8 dégâts).', icon: 'c:machoires' },
  grelot: { name: 'Grelot', text: 'Un carnage de plus par vague (3 au lieu de 2).', icon: 'c:cloche' },
  suie: { name: 'Sachet de suie', text: 'L\'huile dure deux fois plus longtemps.', icon: 'c:flaque' },
};
for (const id in RELICS) RELICS[id].id = id;
export const RELIC_IDS = Object.keys(RELICS);
