// Joue le début d'une partie dans Chromium et prend des captures.
// node tools/play.mjs <dossier_sortie> [largeur hauteur] [mobile]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { startServer } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out = 'shots', w = '1280', h = '720', mobile = ''] = process.argv;
fs.mkdirSync(out, { recursive: true });
const { srv, url } = await startServer(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: !!mobile, isMobile: !!mobile });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|GL Driver Message/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
let n = 0;
const shot = async (name) => { await page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` }); };
const tap = async (x, y) => { if (mobile) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); };
const cell = (c, r) => page.evaluate(([c, r]) => { const g = window.__game; const T = g.camera.position.constructor; const v = new T(c - 3, 0.3, r - 4); const p = g.project(v); return [p.x, p.y]; }, [c, r]);
const cardPos = (id) => page.evaluate((id) => { const g = window.__game; const i = g.run.sim.hand.indexOf(id); const el = document.getElementById('hand').children[i]; if (!el) return null; const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height * 0.4]; }, id);
const st = () => page.evaluate(() => { const g = window.__game; const s = g.run && g.run.sim; return s ? { phase: s.phase, wave: s.wave, flame: s.flame, braise: s.braise, hand: s.hand, units: s.units.length, enemies: s.enemies.length, bag: s.bag.ferraille, frames: g.frames } : { state: g.state, frames: g.frames }; });
await page.goto(url + '/index.html');
await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 20000 });
await page.waitForTimeout(1200);
await shot('titre');
await page.click('[data-a="play"]');
// intro : on clique sur les répliques
for (let i = 0; i < 40; i++) {
  await page.waitForTimeout(500);
  const s = await page.evaluate(() => ({ state: window.__game.state, block: document.getElementById('dialogue').classList.contains('block') && !document.getElementById('dialogue').classList.contains('hidden') }));
  if (i === 7) await shot('intro');
  if (s.block) { await page.click('#dialogue'); await page.waitForTimeout(120); await page.click('#dialogue').catch(() => {}); }
  if (s.state === 'run') break;
}
await page.waitForTimeout(2500);
await shot('tuto-debut');
console.log('état', JSON.stringify(await st()));
// pose une cloueuse
let p = await cardPos('cloueuse'); await tap(p[0], p[1]); await page.waitForTimeout(400); await shot('carte-choisie');
p = await cell(3, 4); await tap(p[0], p[1]); await page.waitForTimeout(900); await shot('cloueuse-posee');
console.log('état', JSON.stringify(await st()));
p = await cardPos('machoires'); if (p) { await tap(p[0], p[1]); await page.waitForTimeout(300); p = await cell(4, 5); await tap(p[0], p[1]); await page.waitForTimeout(700); }
await shot('piege-pose');
await page.waitForSelector('#bell', { timeout: 5000 }); await page.click('#bell');
await page.waitForTimeout(2500); await shot('vague1-capsule');
await page.waitForFunction(() => { const r = window.__game.run; return (r.tuto && r.tuto.step === 3.5) || r.sim.phase !== 'vague'; }, null, { timeout: 40000 }).catch(() => {});
await page.waitForTimeout(700); await shot('lecon-allumette');
p = await cardPos('allumette');
if (p) { await tap(p[0], p[1]); await page.waitForTimeout(300); const lead = await page.evaluate(() => { const g = window.__game; const V = g.camera.position.constructor; let l = null; for (const e of g.run.sim.enemies) if (!l || e.d > l.d) l = e; if (!l) return null; const q = g.project(new V(l.x, 0.4, l.z)); return [q.x, q.y]; }); if (lead) { await tap(lead[0], lead[1]); await page.waitForTimeout(350); await shot('allumette-lancee'); } }
await page.waitForTimeout(1500); await shot('vague1-combat');
console.log('état', JSON.stringify(await st()));
// laisse finir la vague 1, pose ce qu'on peut, lance la 2
for (let k = 0; k < 60; k++) { const s = await st(); if (s.phase !== 'vague') break; await page.waitForTimeout(500); }
await page.waitForTimeout(1500); await shot('apres-vague1');
console.log('état', JSON.stringify(await st()));
for (let k = 0; k < 40; k++) {
  const s = await st();
  if (s.phase === 'recompense') { await page.waitForSelector('[data-a="pick"]'); await shot('recompense'); await page.click('[data-a="pick"]'); await page.waitForTimeout(600); continue; }
  if (s.phase === 'choix') { const blk = await page.evaluate(() => document.getElementById('dialogue').classList.contains('block') && !document.getElementById('dialogue').classList.contains('hidden')); if (blk) { await page.click('#dialogue'); await page.waitForTimeout(250); continue; } const ok = await page.$('[data-a="stay"]'); if (ok) { await shot('choix'); await page.click('[data-a="stay"]'); await page.waitForTimeout(800); } else await page.waitForTimeout(500); continue; }
  if (s.phase === 'prep') {
    // joue via la simulation les cartes posables (le bot), pour avancer vite
    if (s.wave === 1) { await page.waitForTimeout(1500); await shot('lecon-chevre'); }
    await page.evaluate(async () => { const { botPrep } = await import('./src/bot.js'); botPrep(window.__game.run.sim); });
    await page.waitForTimeout(700); await shot('prep-vague' + (s.wave + 1));
    await page.click('#bell').catch(() => {});
    await page.waitForTimeout(6000); await shot('combat-vague' + (s.wave + 1));
    for (let q = 0; q < 80; q++) { const s2 = await st(); if (s2.phase !== 'vague') break; await page.waitForTimeout(500); }
    await page.waitForTimeout(1200);
    if (s.wave >= 3) break;
  } else await page.waitForTimeout(500);
}
await shot('fin');
console.log('état', JSON.stringify(await st()));
const fps = await page.evaluate(() => new Promise((res) => { const f0 = window.__game.frames; const t0 = performance.now(); setTimeout(() => res(((window.__game.frames - f0) * 1000 / (performance.now() - t0)).toFixed(1)), 2000); }));
console.log('i/s (rendu logiciel) :', fps);
await browser.close(); srv.close();
console.log(logs.length ? logs.join('\n') : 'aucune erreur console');
