// Fait jouer le bot dans le navigateur sur chaque zone (vagues tardives + boss) : captures + erreurs console.
// node tools/zones.mjs <dossier> [largeur hauteur] [secondes]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startServer } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out = 'shots', w = '1280', h = '720', secs = '22'] = process.argv;
fs.mkdirSync(out, { recursive: true });
const { srv, url } = await startServer(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const runs = [['clairiere', 'mid', 7], ['marais', 'late', 4], ['marais', 'late', 8], ['col', 'late', 5], ['col', 'late', 9], ['cratere', 'late', 3], ['cratere', 'late', 7], ['cratere', 'late', 11]];
let bad = 0;
// trois pages à la fois : le rendu logiciel sature vite la machine
for (let k = 0; k < runs.length; k += 3) await Promise.all(runs.slice(k, k + 3).map(async ([zone, deck, wave], i) => {
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  const logs = [];
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|GL Driver|Oscillator/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
  await page.goto(`${url}/index.html?run=${zone}&auto=1&deck=${deck}&speed=2&wave=${wave}&rich=1`);
  await page.waitForFunction(() => window.__game && window.__game.run, null, { timeout: 120000 }).catch(() => logs.push('pas de partie'));
  await page.waitForTimeout(+secs * 500);
  await page.screenshot({ path: `${out}/${zone}-v${wave + 1}-a.png` });
  await page.waitForTimeout(+secs * 500);
  await page.screenshot({ path: `${out}/${zone}-v${wave + 1}-b.png` });
  const st = await page.evaluate(() => { const g = window.__game; const s = g.run && g.run.sim; return s ? `phase=${s.phase} vague=${s.wave + 1} flamme=${s.flame} unités=${s.units.length} machines=${s.enemies.length} sac=${s.bag.ferraille}` : 'état=' + g.state; });
  console.log(`${zone} v${wave + 1} : ${st}${logs.length ? '\n   ' + [...new Set(logs)].slice(0, 6).join('\n   ') : ' — aucune erreur'}`);
  if (logs.length) bad++;
  await page.close();
}));
await browser.close(); srv.close();
process.exit(bad ? 1 : 0);
