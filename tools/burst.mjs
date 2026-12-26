// Rafale de captures : node tools/burst.mjs "<page?query>" <dossier> [largeur hauteur] [attente_ms] [nombre] [intervalle_ms] [mobile]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startServer } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , pg = 'index.html', out = 'shots', w = '1280', h = '720', wait = '6000', n = '4', gap = '1500', mobile = ''] = process.argv;
fs.mkdirSync(out, { recursive: true });
const { srv, url } = await startServer(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: !!mobile, isMobile: !!mobile });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|GL Driver|Oscillator/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message} ${(e.stack || '').split('\n')[1] || ''}`));
await page.goto(`${url}/${pg}`);
await page.waitForTimeout(+wait);
for (let i = 0; i < +n; i++) { await page.screenshot({ path: `${out}/${String(i + 1).padStart(2, '0')}.png` }); await page.waitForTimeout(+gap); }
await browser.close(); srv.close();
console.log(logs.length ? [...new Set(logs)].join('\n') : 'aucune erreur console');
