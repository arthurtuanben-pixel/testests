# Cire & Ferraille

*Une cabane. Une bougie. Un hôte. Et dehors, des machines qui tombent du ciel.*

Tower defense + deck de cartes + extraction, en 3D low-poly façon PSX. Dans une cabane sombre, face au **Cirier**,
tu poses des cartes sur une maquette : elles deviennent tourelles, pièges et créatures. Les **Séraphes** attaquent par vagues.
Entre deux vagues : **partir avec le sac**, ou **rester** pour le remplir — au risque de tout perdre.

Jeu en français, sans build : Three.js en modules ES, `index.html` à la racine, chemins relatifs, `.nojekyll`.
Se joue à la souris/clavier et au doigt (portrait et paysage).

## Lancer

```bash
npm start
```

puis ouvre http://127.0.0.1:8080 (n'importe quel serveur statique convient ; le jeu n'a aucune dépendance à installer).

## Commandes

```bash
npm test
```
Tous les tests : simulation (`node --test`) puis test de fumée dans Chromium (PC, téléphone portrait, téléphone paysage).
Le test de fumée a besoin de Playwright (`npm i -D playwright && npx playwright install chromium` si tu ne l'as pas).

```bash
npm run test:sim
```
Seulement la simulation (rapide, sans navigateur).

```bash
npm run bot
```
Équilibrage : un bot joue des veillées entières dans chaque zone et affiche victoires, butin, durée.

```bash
node tools/play.mjs captures 1280 720
```
Joue le début d'une partie dans Chromium et enregistre des captures (`390 844 mobile` pour un téléphone).

```bash
node tools/zones.mjs captures
```
Le bot joue les vagues tardives et les boss des quatre zones dans le navigateur.

Adresses de test : `index.html?run=clairiere&auto=1&deck=mid&wave=4&speed=2` (le bot joue), `index.html?run=hub&rich=1` (la cabane, poches pleines).
Ces modes ne touchent pas à ta sauvegarde.

## Jouer

- **Choisir une carte** : clic/toucher, puis clic sur une case. Ou glisser-déposer. Touches `1`–`8`.
- **Tourelles** hors du chemin, **pièges** et **créatures** sur le chemin, **rituels** n'importe quand.
- **Sonner la cloche** (`Espace`) lance la vague. `A` : **attiser** (une fois par vague, tes tourelles s'emballent). `F` : vitesse double. `P` : piocher (coûte des braises). `Échap` : pause. Clic droit : lâcher la carte.
- Toucher une carte posée : la **sacrifier** contre des braises.
- Entre deux vagues : **partir** (le sac × la prime de veillée est à toi, cartes trouvées comprises) ou **rester**. Rester use la bougie : après les vagues 3, 5, 7… la nuit prend une flamme, trois braises ou une carte posée, à toi de choisir. Si la flamme meurt, le Cirier garde tout.
- Avant de sonner, lis le **présage** (ce que donnerait la vague si tu ne touchais plus à rien) et le **contrat** de la veillée (un objectif facultatif, un noyau à la clé).
- Le Cirier propose parfois un marché entre deux vagues, et des **breloques** (objets passifs pour la veillée) après les vagues 3 et 7.
- Le maître d'une zone ne te tue pas d'un coup : arrivé à la porte, il souffle une flamme toutes les 1,5 s. Finis-le.
- Synergies : huile + feu (dégâts doublés, incendie), gel + coups (+50 %), rouille (armure annulée, la foudre saute plus loin), meute des Bêtes, soutiens sur les cases voisines. La météo de chaque zone change les règles.
- Dans la cabane : deck, marché, établi… et des secrets à fouiller.

## Organisation

| Fichier | Rôle |
|---|---|
| `src/sim.js` | Simulation pure (aucun rendu) : cartes, machines, états, vagues, extraction. Tourne aussi dans Node. |
| `src/data/` | Cartes, machines, zones et vagues, améliorations, secrets, répliques. |
| `src/psx.js` | Rendu PSX : basse résolution, vertex snapping, textures affines, éclairage par sommet, tramage, CRT. |
| `src/main.js`, `src/hub.js` | Boucle, caméra, déroulé d'une veillée, tutoriel ; la cabane entre deux veillées. |
| `src/board.js`, `src/view.js` | La maquette, les unités, les effets. |
| `src/cabin.js` | La cabane et le Cirier. |
| `src/ui.js`, `css/style.css` | Interface HTML. |
| `src/audio.js` | Sons et musique procéduraux. |
| `src/bot.js`, `tools/` | Bot d'équilibrage, captures, serveur. |

Journal de la nuit : `PROGRESS.md`, choix pris seul : `DECISIONS.md`, sources et licences : `CREDITS.md`.
