// Captures des écrans de fin de veillée et de la fin du jeu : node tools/endshots.mjs <dossier> [largeur hauteur] [mobile]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startServer } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out = 'shots', w = '1280', h = '720', mobile = ''] = process.argv;
fs.mkdirSync(out, { recursive: true });
const { srv, url } = await startServer(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let bad = 0;
async function one(name, query, steps) {
  const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: !!mobile, isMobile: !!mobile });
  const page = await ctx.newPage(); const logs = [];
  page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|GL Driver/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
  await page.goto(`${url}/index.html?${query}`);
  await page.waitForFunction(() => window.__game && window.__game.state !== 'boot', null, { timeout: 30000 });
  let n = 0;
  const click = async () => { const d = await page.$('#dialogue.block:not(.hidden)'); if (d) { await d.click(); await page.waitForTimeout(150); await d.click().catch(() => {}); return true; } return false; };
  for (let i = 0; i < steps; i++) {
    await page.waitForTimeout(1300);
    const clicked = await click();
    if (i % 3 === 2 || !clicked) await page.screenshot({ path: `${out}/${name}-${++n}.png` });
    const okb = await page.$('#modal [data-a="ok"], #screen [data-a="ok"]');
    if (okb && !clicked) { await page.screenshot({ path: `${out}/${name}-bilan.png` }); await okb.click(); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/${name}-apres.png` }); break; }
  }
  console.log(name, logs.length ? '\n   ' + [...new Set(logs)].slice(0, 5).join('\n   ') : '— aucune erreur');
  if (logs.length) bad++;
  await ctx.close();
}
await one('perdu', 'run=clairiere&end=perdu', 14);
await one('parti', 'run=marais&end=parti&rich=1', 14);
await one('gagne', 'run=clairiere&end=gagne', 14);
await one('fin', 'run=hub&rich=1&ending=1', 16);
await browser.close(); srv.close();
process.exit(bad ? 1 : 0);
