# PROGRESS — Cire & Ferraille

Mis à jour : 26/12 23:30 (Berlin). Une autre session peut reprendre ici.

## Fait
- Socle : Three.js r188 dans `/vendor`, polices pixel (OFL) dans `/assets/fonts`, `.nojekyll`, serveur statique `tools/serve.mjs`.
- Pipeline PSX (`src/psx.js`) : basse résolution, vertex snapping, textures affines, éclairage par sommet, brouillard, tramage 15 bits, CRT réglable.
- Constructeur low-poly (`src/geo.js`), textures procédurales (`src/textures.js`), palette (`src/palette.js`).
- Données : 43 cartes (`src/data/cards.js`), 13 ennemis + 3 boss (`src/data/enemies.js`), 4 zones + générateur de vagues (`src/data/zones.js`).
- Simulation pure (`src/sim.js`) + bot qui joue des veillées entières (`src/bot.js`, `tools/balance.mjs`).
- Maquette 3D (`src/board.js`), vue/effets (`src/view.js`), interface HTML (`src/ui.js`, `css/style.css`), sauvegarde (`src/save.js`).

## En cours
- `src/main.js` (boucle, caméra, déroulé d'une veillée, tutoriel), cabane/hub, méta-progression.
- Sous-agents : modèles des cartes, modèles des ennemis/décors, cabane + hôte, audio procédural.

## À faire
- Écran-titre avec le fond du labo « Fonds d'accueil ».
- Tests (`npm test`), équilibrage au bot, cycles Playwright PC + mobile, critique sévère tous les 3 cycles.
- README, CREDITS.md.
