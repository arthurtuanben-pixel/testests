# MISSION
Créer seul un jeu web excellent, jusqu'au 27/12/2026 à 07:45 (heure de Berlin).

## Autonomie
- Je dors : aucune question, aucune validation, pas de mode plan.
- En cas de doute, choisis, note-le dans DECISIONS.md et continue.
- Si une action est bloquée, n'insiste pas : prends une autre approche.
- Mes autres projets sont en lecture seule. Ne modifie et ne déploie rien ailleurs.
- N'exécute jamais un script téléchargé hors npm.

## Sauvegarde
- Tiens PROGRESS.md à jour (fait / en cours / à faire) : une autre session peut reprendre à tout moment.
- Commit + push sur main au moins toutes les 20 min, avec un jeu toujours jouable. `git pull --rebase` avant chaque push.

## Le jeu
Tower defense + deck de cartes + extraction, en 3D low-poly PSX.
Dans une cabane sombre, face à un hôte inquiétant, le joueur pose des cartes sur une maquette 3D. Elles deviennent tourelles, pièges et créatures. Des machines venues du ciel attaquent par vagues. Entre deux vagues : partir avec le butin, ou rester pour gagner plus au risque de tout perdre. Le butin améliore le deck et la cabane, qui cache des secrets.
Ambiance inspirée d'Inscryption (tension, mystère, sacrifices) et d'Arc Raiders (machines, rétrofutur, extraction). Univers, noms, textes et visuels 100 % originaux. Jeu en français.

Contenu visé : 30+ cartes avec synergies, 10+ ennemis, 3 boss, 4 zones, progression entre les parties, sauvegarde, tutoriel intégré, sons, musique, options. Les 2 premières minutes doivent accrocher.

## Visuel
Basse résolution, vertex snapping, textures affines, dithering, brouillard, palette limitée, lumière de bougie, effet CRT réglable. Shaders bienvenus (hologrammes, boucliers, dissolution, météo) s'ils restent cohérents avec ce style et laissent le jeu lisible.

## Mes outils
Labo de fonds d'écran d'accueil de jeu : [COLLE LE LIEN ICI]
Autres projets : [LIENS degringole, figeons, etc.]
Sans lien, cherche dans mes artifacts. Utilise le labo pour créer un écran d'accueil superbe et inspire-toi de mes projets. Si c'est introuvable en 10 min, continue sans.

## Assets
Télécharge librement modèles, textures, sons, musiques et polices gratuits (Kenney, Quaternius, Poly Haven, ambientCG, OpenGameArt...). CC0 de préférence, sinon CC-BY. Source et licence dans CREDITS.md. Adapte tout au style PSX et stocke les fichiers dans le dépôt.

## Technique
Three.js en modules ES, sans build : index.html à la racine, bibliothèques dans /vendor, chemins relatifs, fichier .nojekyll.
PC (souris/clavier) et téléphone (tactile, portrait et paysage). Vise 60 i/s sur PC, 30+ sur téléphone moyen, chargement sous 10 s.

## Cycles
1. D'abord une version complète et jouable, en 2 h maximum.
2. Puis en boucle : joue avec Playwright (PC + mobile), regarde les captures, lis la console, liste les 5 pires défauts, corrige, teste, pousse.
3. Fais jouer des parties entières à un bot pour équilibrer.
4. Tous les 3 cycles, un sous-agent critique sévère note fun, lisibilité, beauté et performance sur 10. Travaille la note la plus basse.
5. Qualité avant quantité, pas de remplissage.
6. Dès 07:15 : corrections seulement, puis README avec les commandes et le résumé de la nuit.