// Test de fumée dans Chromium (Playwright) : le jeu charge, se joue à la souris et au doigt, sans erreur console.
// node tests/smoke.mjs
import { createRequire } from 'node:module';
import { startServer } from '../tools/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const { srv, url } = await startServer(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) failed++; };

async function scenario(name, viewport, mobile) {
  console.log(name);
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: mobile, isMobile: mobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/GPU stall|GL Driver/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  const tap = (x, y) => (mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  const until = (fn, arg, timeout = 8000) => page.waitForFunction(fn, arg, { timeout }).then(() => true, () => false);
  const t0 = Date.now();
  await page.goto(url + '/index.html');
  await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 20000 });
  const load = (Date.now() - t0) / 1000;
  // rendu logiciel et machine parfois chargée : on mesure, et on n'échoue que si c'est vraiment long
  ok(load < 25, `chargement en ${load.toFixed(1)} s${load > 10 ? ' (machine de test chargée ; cible < 10 s sur un vrai appareil)' : ' (< 10 s)'}`);
  ok(await page.isVisible('.title h1'), 'écran-titre affiché');
  await page.waitForTimeout(900); // le voile de démarrage se retire
  await tap(...(await center(page, '[data-a="play"]')));
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => ({ state: window.__game.state, block: !document.getElementById('dialogue').classList.contains('hidden') && document.getElementById('dialogue').classList.contains('block') }));
    if (s.state === 'run') break;
    if (s.block) { const c = await center(page, '#dialogue'); await tap(...c); await page.waitForTimeout(80); await tap(...c); }
  }
  ok(await page.evaluate(() => window.__game.state === 'run'), 'l\'introduction mène à la première veillée');
  await page.waitForTimeout(2200);
  const cellPx = (c, r) => page.evaluate(([c, r]) => { const g = window.__game; const V = g.camera.position.constructor; const p = g.project(new V(c - 3, 0.3, r - 4)); return [p.x, p.y]; }, [c, r]);
  const inView = await page.evaluate(() => { const g = window.__game; const V = g.camera.position.constructor; let ok = true; for (const [x, z] of [[-3.5, -4.5], [3.5, -4.5], [-3.5, 4.5], [3.5, 4.5]]) { const p = g.project(new V(x, 0.2, z)); if (p.x < 0 || p.x > innerWidth || p.y < 0 || p.y > innerHeight) ok = false; } return ok; });
  ok(inView, 'la maquette entière est à l\'écran');
  const cardC = async (id) => page.evaluate((id) => { const i = window.__game.run.sim.hand.indexOf(id); const el = document.getElementById('hand').children[i]; const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + Math.min(40, b.height * 0.4)]; }, id);
  if (mobile) {
    await tap(...(await cardC('cloueuse')));
    ok(await until(() => window.__game.run.sel >= 0), 'une carte se sélectionne');
    await tap(...(await cellPx(3, 4)));
  } else {
    // à la souris : glisser-déposer de la main vers la maquette
    const [cx, cy] = await cardC('cloueuse'); const [tx, ty] = await cellPx(3, 4);
    await page.mouse.move(cx, cy); await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(cx + (tx - cx) * i / 8, cy + (ty - cy) * i / 8); await page.waitForTimeout(40); }
    ok(await page.evaluate(() => !!document.getElementById('ghost')), 'la carte suit la souris pendant le glisser');
    await page.mouse.up();
    ok(await until(() => !document.getElementById('ghost')), 'la carte fantôme disparaît au lâcher');
  }
  ok(await until(() => window.__game.run.sim.units.length === 1), 'la Cloueuse est posée sur la maquette');
  await page.waitForTimeout(400);
  await tap(...(await cardC('machoires')));
  await until(() => window.__game.run.sel >= 0);
  await tap(...(await cellPx(4, 5)));
  ok(await until(() => window.__game.run.sim.units.length === 2), 'le piège est posé sur le chemin');
  await page.waitForSelector('#bell', { timeout: 4000 });
  await tap(...(await center(page, '#bell')));
  ok(await until(() => window.__game.run.sim.phase === 'vague'), 'la cloche lance la vague');
  // leçon de l'allumette : le temps ralentit, on lance le rituel sur le tas
  await page.waitForFunction(() => { const r = window.__game.run; return (r.tuto && r.tuto.step === 3.5) || r.sim.phase !== 'vague'; }, null, { timeout: 40000 });
  if (await page.evaluate(() => window.__game.run.sim.phase === 'vague' && window.__game.run.sim.hand.includes('allumette'))) {
    await tap(...(await cardC('allumette'))); await until(() => window.__game.run.sel >= 0);
    const lead = await page.evaluate(() => { const g = window.__game; const V = g.camera.position.constructor; let l = null; for (const e of g.run.sim.enemies) if (!l || e.d > l.d) l = e; const p = g.project(new V(l.x, 0.4, l.z)); return [p.x, p.y]; });
    await tap(...lead);
    ok(await until(() => !window.__game.run.sim.hand.includes('allumette')), 'l\'Allumette se lance sur les machines pendant la vague');
  }
  await page.waitForFunction(() => window.__game.run.sim.stats.kills > 0 || window.__game.run.sim.phase !== 'vague', null, { timeout: 40000 });
  ok(await page.evaluate(() => window.__game.run.sim.stats.kills > 0), 'la tourelle détruit des machines');
  await page.waitForFunction(() => window.__game.run.sim.phase !== 'vague', null, { timeout: 60000 });
  ok(await page.evaluate(() => window.__game.run.sim.bag.ferraille > 0), 'la ferraille arrive dans le sac');
  await page.waitForSelector('[data-a="pick"]', { timeout: 20000 });
  ok(true, 'le Cirier propose trois cartes');
  const f0 = await page.evaluate(() => window.__game.frames);
  ok(await until((f) => window.__game.frames > f + 3, f0), 'le rendu tourne');
  ok(errors.length === 0, 'aucune erreur console' + (errors.length ? ' : ' + errors.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}
async function center(page, sel) { const b = await (await page.waitForSelector(sel, { timeout: 8000 })).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }

try {
  await scenario('PC 1280×720 (souris)', { width: 1280, height: 720 }, false);
  await scenario('Téléphone portrait 390×844 (tactile)', { width: 390, height: 844 }, true);
  await scenario('Téléphone paysage 844×390 (tactile)', { width: 844, height: 390 }, true);
} catch (e) { console.error(e); failed++; }
await browser.close(); srv.close();
console.log(failed ? `\nÉCHEC : ${failed} vérification(s)` : '\nTout passe.');
process.exit(failed ? 1 : 0);
