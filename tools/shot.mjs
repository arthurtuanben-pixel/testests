// Capture d'écran d'une page du dépôt : node tools/shot.mjs "<chemin?query>" sortie.png [largeur hauteur] [attente_ms]
// ex : node tools/shot.mjs "tools/gallery.html?mod=../src/models_cards.js&ids=cloueuse,mortier" /tmp/x.png 960 540
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { startServer } from './serve.mjs';
const [, , page_ = 'index.html', out = 'shot.png', w = '960', h = '540', wait = '1200'] = process.argv;
const { srv, url } = await startServer(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|GL Driver Message/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(`${url}/${page_}`);
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
await browser.close(); srv.close();
if (logs.length) console.log(logs.join('\n')); else console.log('ok, aucune erreur console →', out);
