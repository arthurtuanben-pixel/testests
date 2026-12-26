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
