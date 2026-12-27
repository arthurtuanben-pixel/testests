// Captures des panneaux de la cabane : node tools/hubshots.mjs <dossier> [largeur hauteur] [mobile]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startServer } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out = 'shots', w = '1280', h = '720', mobile = ''] = process.argv;
fs.mkdirSync(out, { recursive: true });
const { srv, url } = await startServer(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: !!mobile, isMobile: !!mobile });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|GL Driver|Oscillator/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
await page.goto(`${url}/index.html?run=hub&rich=1`);
await page.waitForSelector('.hub .menu', { timeout: 30000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/0-cabane.png` });
for (const a of ['zones', 'deck', 'shop', 'etabli', 'secrets', 'carnet', 'options']) {
  await page.click(`.hub [data-a="${a}"]`); await page.waitForTimeout(2200);
  await page.screenshot({ path: `${out}/${a}.png` });
  if (a === 'secrets') { await page.click('[data-a="open"][data-v="trappe"]'); await page.waitForTimeout(3200); await page.screenshot({ path: `${out}/secret-trappe.png` }); await page.click('[data-a="ok"]'); await page.waitForTimeout(600); }
  if (a === 'shop') { const b = await page.$('[data-a="buy"]'); if (b) { await b.click(); await page.waitForTimeout(500); } }
  await page.click('[data-a="back"]'); await page.waitForTimeout(700);
}
await browser.close(); srv.close();
console.log(logs.length ? [...new Set(logs)].join('\n') : 'aucune erreur console');
