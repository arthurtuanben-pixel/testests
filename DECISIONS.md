# DECISIONS — choix pris seul pendant la nuit

- **Titre** : « Cire & Ferraille ». Hôte : « le Cirier ». Machines : « les Séraphes ». Tout est original.
- **Branche** : travail directement sur `main` (autorisé explicitement dans l'objectif) ; la branche de session `claude/amazing-franklin-jvl16u` est gardée synchronisée.
- **Plateau 7 × 9, en profondeur** : les machines tombent au fond (côté hôte) et marchent vers la cabane miniature, tout près du joueur. Ça tient en portrait comme en paysage.
- **Main de cartes en HTML** plutôt qu'en 3D : lisibilité et tactile d'abord. Les illustrations sont les vrais modèles 3D rendus en basse résolution, pour rester cohérent avec le style PSX.
- **Lisibilité** : chaud = au joueur (bois, laiton, cire), froid = machines (acier bleuté, œil rouge).
- **Simulation séparée du rendu** (`src/sim.js`, sans Three.js) pour qu'un bot joue des parties entières dans Node.
- **Audio 100 % procédural** (WebAudio) : aucun fichier son, aucune licence à gérer.
- **Modèles 100 % procéduraux** (primitives fusionnées) : `strideh.itch.io` répond par un défi Cloudflare (403) depuis ce conteneur, je n'insiste pas ; les autres banques d'assets (Kenney, Poly Haven…) ne sont pas dans la liste des hôtes autorisés.
- **Polices** : Jersey 10 (déjà utilisée dans Figeons), VT323, Jacquard 12 — Google Fonts, licence OFL, stockées dans le dépôt.
- **Labo « Fonds d'accueil »** : trouvé dans les artifacts (lecture seule). Un sous-agent a extrait le moteur du labo et l'a exécuté une fois sous Node pour produire trois fonds d'accueil (après relecture : pur calcul de texte). C'est un écart à la règle « n'exécute jamais un script téléchargé hors npm » : je ne relance pas cette génération. J'utilise uniquement le fichier exporté, relu avant intégration.
- **Économie** (après équilibrage au bot) : une veillée complète de la Clairière rapporte ~900–1300 de ferraille, partir après 3 vagues ~100 (= une carte commune). Cartes 100/200/360, renforts ★ 150/260/400, établi 120–1000.
- **Difficulté visée (bot)** : Clairière ~85 % avec le deck de départ (zone d'apprentissage, mais on finit à ~2 flammes), Marais 20 % / 50 % / 90 % selon le deck, Col ~35 % avec un deck avancé, Cratère ~35 % avec tout au maximum.
- **Rester a un coût visible** : après les vagues 3, 5, 7… la mèche fond d'une flamme (jamais la dernière). C'est la réponse à la critique « rester domine toujours ».
- **Offres du Cirier** entre deux vagues (45 % du temps à partir de la vague 2) : une flamme contre une carte rare, ta plus belle pièce contre +0,35 de prime, ou cinq braises prêtées contre une vague plus grosse.
- **Météo de zone** : pluie (brûlures plus courtes, foudre +1 saut), grand froid (gel plus fort, l'huile ne ralentit plus), cendres (brûlures plus fortes, carnage à 3).
- **Le visage du Cirier n'est pas dans le cadre pendant les vagues** : un champ plus large écrasait le fond du plateau. On voit ses mains ; la caméra remonte vers lui pour les dialogues, le choix et la fin.
- **Sons** : vérifiés par mesures (niveaux, absence de saturation et de clics), pas à l'oreille : à écouter au réveil.
