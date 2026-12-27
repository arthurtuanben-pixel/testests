# PROGRESS — Cire & Ferraille

Mis à jour : 27/12 01:55 (Berlin). Une autre session peut reprendre ici (lis aussi DECISIONS.md).

## Fait
- **Jeu complet et jouable** de l'écran-titre à la fin : intro, tutoriel intégré (pose, piège, cloche, allumette en pleine vague, sacrifice), 4 zones, 3 boss, extraction, cabane (deck, marché, établi, secrets, réglages), sauvegarde locale, fin.
- **Contenu** : 43 cartes (15 tourelles, 8 pièges, 7 créatures, 13 rituels dont 3 secrètes), 13 machines + 3 boss, 4 zones avec météo qui change les règles, 14 breloques, 8 contrats, 3 offres du Cirier, 8 améliorations de cabane, 5 secrets + fin, carnet.
- **Rendu PSX** (`src/psx.js`) : basse résolution, vertex snapping, textures affines, éclairage par sommet, brouillard, tramage 15 bits, CRT réglable. Écran-titre : fond du labo « Fonds d'accueil » fondu sur la cabane 3D.
- **Tout procédural** : modèles (`models_cards.js`, `models_enemies.js`, `cabin.js`), textures, sons et musique (`audio.js`).
- **Simulation pure** (`src/sim.js`) + bot (`src/bot.js`) : équilibrage par parties entières (`npm run bot`).
- **Tests** : `npm test` = 29 tests de simulation + fumée Playwright (PC avec glisser-déposer, portrait, paysage). `node tests/audio.spec.mjs` pour l'audio.
- **Cycles** : 1 (premières captures : cartes, HUD mobile, lisibilité), 2 (équilibrage au bot, économie), 3 (critique sévère n°1 : fun 5, lisibilité 5, beauté 7, performance 7).

## Cycles faits
- 1 : premières captures (cartes, HUD mobile, lisibilité). 2 : équilibrage au bot, économie.
- 3 : critique sévère n°1 → fun 5, lisibilité 5, beauté 7, performance 7.
- 4 : dilemme partir/rester, offres du Cirier, tutoriel actif, glisser-déposer réparé.
- 5 : lisibilité du combat (barres, pictogrammes, chemins), breloques, pièges réarmés, QA de la cabane.
- 6 : critique sévère n°2 → fun 6, lisibilité 6, beauté 7,5, performance 8.
- 7 : économie aplatie, la nuit prend flamme/braises/carte, bouton Partir, barre de boss, cadrage téléphone, three.js minifié.
- 8 : contrats de veillée, le Cirier visible pendant les choix, confidences au retour, carte qui vole vers la case.

- 9 : identité visuelle des machines, maquette pivotée sur téléphone en paysage, critique sévère n°3 → fun 6,5, lisibilité 6,5, beauté 7,5, performance 8,5.
- 10 : boss à la porte (plus de mort sèche), présage de la vague, butin de zone progressif, bêtes et pièges renforcés, caméra qui suit le front, cartes des zones.

## En cours (cycle 11)
- Vérification longue dans le navigateur (toutes les zones au bot), tests des nouvelles règles (29 tests de simulation), puis critique n°4.

## À faire ensuite
- Idées en réserve : nuit sans fin après la fin, plus de breloques et d'offres, rotation du plateau en paysage téléphone.
- Dès 07:15 : corrections seulement, puis résumé de la nuit dans le README.

## Repères
- Mode de test sans toucher à la sauvegarde : `index.html?run=clairiere&auto=1&deck=mid&wave=4&speed=2`, `index.html?run=hub&rich=1`.
- Outils : `tools/play.mjs`, `tools/burst.mjs`, `tools/zones.mjs`, `tools/hubshots.mjs`, `tools/balance.mjs`, `tools/shot.mjs`.
