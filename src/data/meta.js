// Méta-progression : améliorations de la cabane, secrets, répliques du Cirier. Données pures.

export const UPGRADES = [
  { id: 'meche', name: 'Mèche tressée', text: '+1 flamme au départ.', cost: [150, 380, 700], noyaux: [0, 1, 2] },
  { id: 'foyer', name: 'Foyer garni', text: '+1 braise au départ.', cost: [120, 320], noyaux: [0, 0] },
  { id: 'tisonnier', name: 'Tisonnier', text: '+1 braise à chaque vague.', cost: [350, 800], noyaux: [1, 2] },
  { id: 'manches', name: 'Manches longues', text: '+1 carte dans la main de départ.', cost: [200, 480], noyaux: [0, 1] },
  { id: 'doigts', name: 'Doigts agiles', text: '+1 carte piochée à chaque vague.', cost: [850], noyaux: [2] },
  { id: 'sac', name: 'Double fond', text: 'Si la flamme meurt, tu gardes 25 % de la ferraille (puis 50 %).', cost: [240, 620], noyaux: [0, 1] },
  { id: 'balance', name: 'Balance truquée', text: 'Prime de veillée +0,1 : tout ce que tu rapportes vaut plus.', cost: [280, 600, 1000], noyaux: [0, 1, 2] },
  { id: 'presentoir', name: 'Présentoir', text: 'Ton deck peut contenir 2 cartes de plus.', cost: [220, 560], noyaux: [0, 1] },
];
export const UP_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export function metaFromSave(save) {
  const u = save.upgrades || {};
  return {
    flameMax: 5 + (u.meche || 0),
    braiseStart: 4 + (u.foyer || 0),
    braiseWave: 4 + (u.tisonnier || 0),
    handStart: 5 + (u.manches || 0),
    drawWave: 2 + (u.doigts || 0),
    insurance: 0.25 * (u.sac || 0),
    lootBonus: 0.1 * (u.balance || 0),
  };
}
export function deckSize(save) { return 12 + 2 * ((save.upgrades || {}).presentoir || 0); }
export const DECK_MIN = 10;
export const MAX_COPIES = 3;

// ---------------------------------------------------------------------------
// Secrets de la cabane. cond(save) → disponible ?
export const SECRETS = [
  {
    id: 'radio', name: 'La radio', spot: 'radio',
    hint: 'Elle grésille quand tu rentres avec des noyaux en poche. Il lui en faut deux.',
    cond: (s) => s.noyaux >= 2 || s.stats.runs >= 2, price: { noyaux: 2 },
    reward: { card: 'signal' },
    lore: 'Tu enfonces les deux noyaux dans le châssis. Les lampes rougissent.\nD\'abord du souffle. Puis une voix, très loin, très patiente, qui répète la même phrase dans une langue de métal.\nLe Cirier ne se retourne pas.\n« Ils disent : RENDEZ-NOUS LE PREMIER. Ils le disent depuis longtemps. Éteins ça. »',
  },
  {
    id: 'trappe', name: 'La trappe', spot: 'trappe',
    hint: 'Fermée de l\'intérieur. Quelque chose a sonné, dessous, quand le Glas est tombé.',
    cond: (s) => !!(s.zones.clairiere && s.zones.clairiere.cleared), price: {},
    reward: { card: 'ours', ferraille: 120 },
    lore: 'L\'anneau cède. Une échelle, et l\'odeur du suif froid.\nEn bas : des étagères. Des centaines de bougies éteintes, rangées avec soin. Sous chacune, un prénom gravé au couteau.\nLa dernière étagère est vide. Sauf une étiquette, déjà prête.\nC\'est le tien.',
  },
  {
    id: 'horloge', name: 'L\'horloge', spot: 'horloge',
    hint: 'Arrêtée. Elle attend peut-être quelqu\'un qui sait repartir à temps.',
    cond: (s) => s.stats.extracted >= 4, price: {},
    reward: { card: 'minuit' },
    lore: 'Tu es reparti vivant assez souvent pour qu\'elle te fasse confiance. Le balancier frémit.\nLes aiguilles étaient figées sur la minute où la première machine est tombée.\nDerrière le cadran, quelqu\'un a écrit : « Ce n\'est pas l\'heure qui s\'est arrêtée. C\'est lui. »',
  },
  {
    id: 'tableau', name: 'Le tableau', spot: 'tableau',
    hint: 'Une vallée peinte. Depuis la Mère Enclume, il pend de travers.',
    cond: (s) => !!(s.zones.marais && s.zones.marais.cleared), price: {},
    reward: { card: 'blizzard', noyaux: 1 },
    lore: 'Derrière la toile, pas de mur : un trou, et le froid.\nTu regardes. Dehors, la vraie vallée. Les mêmes sapins. Le même chemin. Tes tourelles, grandes comme des clochers.\nEt tout au bout, une cabane. À sa fenêtre, une lueur de bougie, et quelqu\'un de minuscule qui regarde par un trou dans un tableau.',
  },
  {
    id: 'masque', name: 'Le masque', spot: 'table',
    hint: 'Il ne l\'enlève jamais. Pas tant que l\'Archange vole.',
    cond: (s) => !!(s.zones.col && s.zones.col.cleared), price: {},
    reward: { card: 'coeur' },
    lore: '« Tu as mérité de voir. »\nIl soulève la cire. Dessous, pas de visage : une cage de laiton noirci, et au milieu, un œil de machine, éteint, qui tient une flamme comme on tient un oiseau.\n« Je suis tombé le premier. J\'ai eu froid. Alors j\'ai appris la cire. Ils ne viennent pas pour ta vallée. Ils viennent me chercher. »\nIl pousse vers toi quelque chose de tiède.',
  },
];
export const SECRET_BY_ID = Object.fromEntries(SECRETS.map((s) => [s.id, s]));

// Ce que le Cirier laisse échapper, une phrase à chaque retour dans la cabane (dans l'ordre).
export const STORY = [
  'Tu te demandes pourquoi la maquette. Parce qu\'une vallée, on ne peut pas la tenir dans ses mains.',
  'Avant toi, il y en a eu d\'autres. Ils s\'asseyaient là. Ils avaient de bonnes mains, eux aussi.',
  'Les machines ne sont pas méchantes. Elles cherchent quelque chose qu\'on leur a pris.',
  'Tu as remarqué la trappe. Ne dis pas non, je t\'ai vu regarder.',
  'La radio ? Elle marche. Je n\'aime pas ce qu\'elle dit, c\'est différent.',
  'Je coule mes bougies moi-même. Chacune dure exactement une personne.',
  'L\'horloge s\'est arrêtée à la minute de la première chute. J\'y étais. Très près.',
  'Tu ne m\'as jamais demandé ce qu\'il y a sous la cire. C\'est poli. Ou prudent.',
  'Là-haut, ils ont un mot pour moi. Ça veut dire « le premier ». Ou « le voleur ». Leur langue est avare.',
  'Quand tout sera tombé, il faudra bien que quelqu\'un garde la table. Je me fais vieux. La cire aussi.',
];

export const ENDING = [
  'Le Cratère se tait. Pour la première fois, rien ne tombe.',
  'Le Cirier souffle sa propre bougie. Il pose son masque sur la table, face à toi.',
  '« Quelqu\'un doit tenir la maquette. Tant qu\'une flamme la regarde, la vallée existe. »',
  '« Moi, je vais dehors. Il y a longtemps que je n\'ai pas vu le ciel sans avoir peur. »',
  'La porte s\'ouvre. Elle n\'était pas barrée. Elle ne l\'a jamais été.',
  'Tu restes seul avec la cire tiède. En bas, dans la cave, une bougie neuve attend son prénom.',
];

// ---------------------------------------------------------------------------
// Répliques. Tutoiement, phrases courtes.
export const LINES = {
  intro: [
    'Ah. Tu es réveillé.',
    'Ne te lève pas. Dehors, ça tombe.',
    'Regarde la table. C\'est la vallée. Ce qui s\'y passe… se passe dehors.',
    'Elles viennent pour la cabane. Pour nous. Joue.',
  ],
  zone: {
    clairiere: ['La clairière. Elles y tombent comme des pommes.', 'Encore la clairière. Elle ne se lasse pas de nous.'],
    marais: ['Le marais. Deux chemins, une seule cabane. Compte bien.', 'Ça sent la rouille mouillée. J\'aime assez.'],
    col: ['Le col. Le chemin est long. Elles ont tout le temps de te détester.', 'Il neige sur la maquette. Ne souffle pas dessus.'],
    cratere: ['Le Cratère. C\'est ici que la première est tombée.', 'Ne me demande pas comment je le sais.'],
  },
  bell: ['Sonne.', 'Elles arrivent.', 'Écoute le ciel grincer.', 'Voilà.'],
  leak: ['Elle a touché la porte.', 'Tu as senti ? La cabane aussi.', 'Une de moins. De flamme, je veux dire.', 'Ne les laisse pas frapper chez moi.'],
  lastFlame: ['Une seule flamme. Elle tremble. Toi aussi.', 'Souffle doucement. Il n\'en reste qu\'une.'],
  kill: ['Jolie ferraille.', 'Elle ne grincera plus.', 'Tu apprends.', 'Dans le sac.'],
  sacrifice: ['Il a servi.', 'Rien ne se perd. Tout fond.', 'Bien. Il faut savoir donner.', 'Je l\'aimais bien, celui-là.'],
  unitDead: ['Elles l\'ont défait.', 'Ça se recoud. Parfois.'],
  boss: {
    glas: ['Tu l\'entends ? C\'est LE GLAS. Quand il sonne, tes jouets se taisent.'],
    enclume: ['LA MÈRE ENCLUME. Elle porte ses petits sous ses plaques. Arrache-les.'],
    archange: ['L\'ARCHANGE. Ne tire pas quand son égide brille. Attends qu\'elle tombe.'],
  },
  bossDown: ['…Il est tombé. Vraiment tombé.', 'Garde ce silence. Il est rare.'],
  choiceStay: ['Tu restes. Bien. La nuit paie mieux ceux qui restent.', 'Encore une. Je savais.', 'Gourmand. Ça me plaît.', 'Le sac s\'alourdit. La flamme, non.'],
  choiceLeave: ['Tu pars déjà ? La nuit est jeune.', 'Prudent. Vivant. Ennuyeux.', 'Emporte. Je garde la table chaude.', 'Tu reviendras. Ils reviennent tous.'],
  choiceAsk: ['Pars avec ton sac. Ou reste, et remplis-le.', 'La suivante est plus grosse. Le sac aussi.', 'Alors ? La porte, ou la table ?', 'Tu peux encore partir. Je dis ça pour être poli.'],
  reward: ['Prends-en une. Elle est à toi si tu repars vivant.', 'J\'ai trouvé ça dans la cire. Choisis.', 'Une carte. Cadeau. Rien n\'est gratuit.'],
  contractDone: ['Contrat tenu. Je paie toujours.', 'Un noyau. Ne le perds pas en route.', 'Bien joué. Ça m\'agace.'],
  relic: ['Une breloque. Elle ne quittera pas cette table.', 'Choisis. Ça porte chance. À moi, surtout.', 'Des vieilleries. Elles marchent encore.'],
  defeat: ['La flamme est morte. Le sac est à moi.', 'Tout ce que tu portais… je le fondrai.', 'Rendors-toi. On recommencera.', 'Tu as voulu une vague de trop. Ils en veulent tous une de trop.'],
  extract: ['Va. La porte n\'est pas fermée pour ceux qui savent s\'arrêter.', 'Bonne nuit de travail.', 'Compte ta ferraille. Moi, je compte les bougies.'],
  win: ['La zone est vide. Profite. Ça ne dure jamais.', 'Tout emporté. Jusqu\'à la dernière vis.'],
  hub: ['Assieds-toi quand tu veux.', 'La cire est encore tiède.', 'Fouille si tu veux. La cabane a de la mémoire.', 'J\'ai des cartes à vendre. Pas chères. Pas données.'],
  shop: ['Regarde. Touche avec les yeux. Paie avec la ferraille.', 'Celle-là a déjà servi. Elle n\'en dit rien.'],
  cantAfford: ['Il te manque de quoi payer.', 'Reviens plus riche.'],
  idle: ['Prends ton temps. Elles, elles ne le prennent pas.', 'La bougie baisse.', 'Tu réfléchis. C\'est nouveau.'],
  carnage: ['Encore.', 'Oui. Comme ça.', 'Elles tombent en grappes.', 'J\'entends la ferraille pleuvoir.'],
  oilFire: ['De l\'huile, puis du feu. Tu as compris quelque chose.', 'Ça brûle bien. Ça sent le progrès.'],
  greed: ['Recel. Tu deviens comme moi.'],
  tuto: {
    place: 'Prends la Cloueuse. Pose-la près du chemin.',
    trap: 'Bien. Le piège, lui, va SUR le chemin.',
    bell: 'Quand tu es prêt, sonne la cloche.',
    outside: 'Tu entends ? Dehors. Elle vient de tomber pour de bon.',
    loot: 'La ferraille, elle, va dans ton sac.',
    braise: 'Tes braises paient tes cartes. Je t\'en redonne à chaque vague.',
    block: 'Le Chien se pose sur le chemin : il bloque.',
    match: 'Elles grouillent. L\'Allumette : lance-la sur le tas.',
    matchOk: 'Voilà. Ça sent déjà meilleur.',
    radio: '…Ce n\'est rien. La radio. Elle fait ça, la nuit.',
    goat: 'Une Chèvre noire. Pose-la sur le chemin.',
    knife: 'Maintenant touche-la… et sacrifie-la. Il faut savoir donner.',
    knifeOk: 'Tu vois. Rien ne se perd. Tout fond.',
    choice: ['Maintenant, écoute bien.', 'Tu peux partir avec ton sac. Il est à toi.', 'Ou rester. La nuit paie mieux ceux qui restent.', 'Mais si la flamme meurt… le sac est à moi.'],
  },
};
export function pickLine(key, i) {
  const a = key.split('.').reduce((o, k) => (o ? o[k] : null), LINES);
  if (!a) return '';
  if (typeof a === 'string') return a;
  return a[i !== undefined ? i % a.length : Math.floor(Math.random() * a.length)];
}
