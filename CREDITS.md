# Crédits — Cire & Ferraille

## Bibliothèque
- **three.js** r188 — © 2010-2026 three.js authors — licence MIT (`vendor/THREE_LICENSE`).
  Fichier : `vendor/three.module.js` — le paquet npm `three` (build ES) regroupé et minifié en un seul module avec esbuild (2,2 Mo → 0,76 Mo). Le jeu lui-même reste sans build.

## Polices (stockées dans `assets/fonts/`, téléchargées depuis Google Fonts)
- **Jersey 10** — Sarah Cadigan-Fried — SIL Open Font License 1.1 — https://fonts.google.com/specimen/Jersey+10
- **VT323** — Peter Hull — SIL Open Font License 1.1 — https://fonts.google.com/specimen/VT323
- **Jacquard 12** — Sarah Cadigan-Fried — SIL Open Font License 1.1 — https://fonts.google.com/specimen/Jacquard+12

## Fond de l'écran-titre
- `src/fond-accueil.mjs` : fond « braises sous la cendre », exporté depuis ton labo **« Fonds d'accueil »** (artifact personnel),
  réglages « Cire et Ferraille cire-bougie » (écrits en tête du fichier : recolle-les dans le labo pour le rouvrir).

## Tout le reste est fabriqué par le code du jeu
- **Modèles 3D** (43 cartes, 16 machines, 22 décors, la cabane, le Cirier) : primitives fusionnées, couleurs par sommet — `src/models_cards.js`, `src/models_enemies.js`, `src/cabin.js`.
- **Textures** : générées sur canvas en basse résolution — `src/textures.js`, `src/cabin_tex.js`.
- **Sons et musique** : synthèse WebAudio, aucun fichier audio — `src/audio.js`.
- **Univers, noms, textes** : originaux.

Aucun asset tiers (modèle, texture, son, musique) n'a été téléchargé : les banques habituelles (Kenney, Poly Haven, ambientCG…)
n'étaient pas joignables depuis l'environnement de la nuit, et `strideh.itch.io` répondait par un défi anti-robot.
