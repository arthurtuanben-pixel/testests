// Façade des modèles : charge les bibliothèques de modèles (cartes, ennemis, décors),
// fournit des remplaçants simples si un modèle manque, et fabrique les vignettes des cartes.
import { THREE, psxMaterial, G, setLight } from './psx.js';
import { geo } from './geo.js';
import { PAL } from './palette.js';
import { CARDS } from './data/cards.js';
import { ENEMIES } from './data/enemies.js';

let MC = null, ME = null;
export async function loadModels() {
  [MC, ME] = await Promise.all([
    import('./models_cards.js').catch((e) => { console.warn('modèles de cartes absents', e.message); return null; }),
    import('./models_enemies.js').catch((e) => { console.warn('modèles ennemis absents', e.message); return null; }),
  ]);
}

function finish(g, fallbackH) {
  if (!g.userData.mats) { const set = new Set(); g.traverse((o) => { if (o.material) set.add(o.material); }); g.userData.mats = [...set]; }
  if (!g.userData.height) g.userData.height = fallbackH;
  return g;
}

function fallbackCard(id) {
  const def = CARDS[id]; const g = new THREE.Group(); const mat = psxMaterial(); const b = geo();
  if (!def || def.type === 'tourelle') { b.box(0.6, 0.15, 0.6, { by: 0, color: PAL.bois, color2: PAL.boisSombre }); b.cyl(0.12, 0.18, 0.5, 6, { by: 0.15, color: PAL.laiton }); b.box(0.12, 0.12, 0.5, { y: 0.65, z: 0.15, color: PAL.fer }); }
  else if (def.type === 'piege') { b.cyl(0.36, 0.38, 0.08, 8, { by: 0, color: PAL.fer, color2: PAL.ferSombre }); b.cone(0.07, 0.16, 4, { by: 0.08, color: PAL.rouille }); }
  else if (def.type === 'creature') { b.box(0.4, 0.4, 0.55, { by: 0.15, color: PAL.cuir, color2: PAL.boisSombre }); b.box(0.26, 0.26, 0.26, { y: 0.62, z: 0.3, color: PAL.os }); }
  else { b.cyl(0.1, 0.16, 0.6, 6, { by: 0, color: PAL.cire, color2: PAL.cireOmbre }); b.sphere(0.1, 5, 3, { y: 0.72, color: PAL.flamme, glow: 1 }); }
  g.add(new THREE.Mesh(b.build(), mat)); g.userData.mats = [mat]; g.userData.height = 0.8;
  return g;
}
function fallbackEnemy(id) {
  const def = ENEMIES[id] || { size: 0.4 }; const s = def.size / 0.4; const g = new THREE.Group(); const mat = psxMaterial(); const b = geo();
  const y = def.fly ? 0.8 : 0.2 * s;
  b.box(0.34 * s, 0.3 * s, 0.44 * s, { by: y, color: PAL.acier, color2: PAL.acierSombre });
  b.sphere(0.07 * s, 5, 3, { y: y + 0.2 * s, z: 0.23 * s, color: PAL.oeil, glow: 1 });
  g.add(new THREE.Mesh(b.build(), mat)); g.userData.mats = [mat]; g.userData.height = y + 0.5 * s; g.userData.radius = 0.25 * s;
  return g;
}
function fallbackProp(id) {
  const g = new THREE.Group(); const mat = psxMaterial(); const b = geo();
  if (id === 'cabane') { b.box(0.7, 0.4, 0.6, { by: 0, color: PAL.bois, color2: PAL.boisSombre }); b.cone(0.6, 0.35, 4, { by: 0.4, ry: Math.PI / 4, color: PAL.boisSombre }); b.box(0.14, 0.14, 0.02, { y: 0.22, z: 0.31, color: PAL.flamme, glow: 1 }); }
  else if (id === 'capsule') { b.cyl(0.2, 0.32, 0.7, 6, { by: 0, rz: 0.25, color: PAL.acier, color2: PAL.acierSombre }); b.sphere(0.06, 4, 3, { y: 0.55, z: 0.2, color: PAL.oeil, glow: 1 }); }
  else if (id === 'ferraille') { b.box(0.12, 0.06, 0.1, { by: 0, color: PAL.laiton }); }
  else if (id === 'noyau') { b.sphere(0.1, 4, 2, { y: 0.12, color: PAL.holo, glow: 1 }); }
  else { b.cone(0.3, 0.8, 5, { by: 0.15, color: PAL.sapin }); b.cyl(0.06, 0.08, 0.2, 5, { by: 0, color: PAL.boisSombre }); }
  g.add(new THREE.Mesh(b.build(), mat)); g.userData.mats = [mat]; g.userData.height = 0.8;
  return g;
}

function safe(fn, id, seed) { try { return fn ? fn(id, seed) : null; } catch (e) { console.warn('modèle en erreur', id, e); return null; } }
export function cardModel(id) { return finish(safe(MC && MC.buildCardModel, id) || fallbackCard(id), 0.8); }
export function enemyModel(id) { return finish(safe(ME && ME.buildEnemyModel, id) || fallbackEnemy(id), 0.6); }
export function propModel(id, seed = 0) { return finish(safe(ME && ME.buildProp, id, seed) || fallbackProp(id), 0.8); }

// ---------------------------------------------------------------------------
// Vignettes : chaque carte/ennemi est illustré par son propre modèle, rendu en basse résolution.
const thumbs = new Map();
let tRT = null, tScene = null, tCam = null;
export function makeThumbs(renderer, list) {
  // list : [{key, group, zoom?}]
  const S = 64;
  if (!tRT) {
    tRT = new THREE.WebGLRenderTarget(S, S, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    tScene = new THREE.Scene();
    tCam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  }
  // sauvegarde l'ambiance, pose un éclairage de studio chaud
  const save = { amb: G.uAmbient.value.clone(), fogN: G.uFogNear.value, fogF: G.uFogFar.value, res: G.uRes.value.clone(), lp: G.uLightPos.value.map((v) => v.clone()), lc: G.uLightCol.value.map((v) => v.clone()), lr: [...G.uLightRange.value] };
  G.uAmbient.value.setRGB(0.78, 0.72, 0.7); G.uFogNear.value = 100; G.uFogFar.value = 200; G.uRes.value.set(S, S);
  for (let i = 0; i < G.uLightCol.value.length; i++) G.uLightCol.value[i].setRGB(0, 0, 0);
  setLight(0, 2, 3, 3, 0xffd8a8, 2.1, 14); setLight(1, -3, 1.5, -1, 0x6080c0, 1.0, 12);
  const buf = new Uint8Array(S * S * 4);
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const ctx = cv.getContext('2d');
  const img = ctx.createImageData(S, S);
  const prevRT = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color()); const prevA = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  const box = new THREE.Box3(); const c = new THREE.Vector3(); const sz = new THREE.Vector3();
  for (const it of list) {
    const g = it.group; tScene.add(g);
    g.rotation.y = it.ry ?? -0.55;
    // boucliers et ombres au sol masqués : on veut voir la machine, pas sa bulle
    for (const k of ['shield', 'shadow']) { const o = g.userData[k]; if (o && o.parent) o.parent.remove(o); }
    if (g.userData.anim) { try { g.userData.anim(0.4, { aim: 0, fire: 0, moving: false, stun: 0, hp: 1, active: true }, 0.016); g.userData.anim(0.42, { aim: 0, fire: 0, moving: false, stun: 0, hp: 1, active: true }, 0.016); } catch (e) { /* tant pis */ } }
    g.updateMatrixWorld(true);
    box.setFromObject(g); box.getCenter(c); box.getSize(sz);
    const rad = Math.max(sz.x, sz.y, sz.z, 0.16) * 0.5;
    const dist = rad / Math.tan((30 * Math.PI) / 360) * (it.zoom || 1.12);
    tCam.position.set(c.x + 0, c.y + dist * 0.42, c.z + dist * 0.92);
    tCam.lookAt(c);
    renderer.setRenderTarget(tRT); renderer.clear(); renderer.render(tScene, tCam);
    renderer.readRenderTargetPixels(tRT, 0, 0, S, S, buf);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const si = ((S - 1 - y) * S + x) * 4, di = (y * S + x) * 4;
      // quantification 15 bits pour le grain PSX
      img.data[di] = buf[si] & 0xf8; img.data[di + 1] = buf[si + 1] & 0xf8; img.data[di + 2] = buf[si + 2] & 0xf8; img.data[di + 3] = buf[si + 3] > 40 ? 255 : 0;
    }
    ctx.putImageData(img, 0, 0);
    thumbs.set(it.key, cv.toDataURL());
    tScene.remove(g);
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  }
  renderer.setRenderTarget(prevRT); renderer.setClearColor(prevClear, prevA);
  G.uAmbient.value.copy(save.amb); G.uFogNear.value = save.fogN; G.uFogFar.value = save.fogF; G.uRes.value.copy(save.res);
  save.lp.forEach((v, i) => G.uLightPos.value[i].copy(v)); save.lc.forEach((v, i) => G.uLightCol.value[i].copy(v)); G.uLightRange.value.splice(0, save.lr.length, ...save.lr);
}
export function makeAllThumbs(renderer) {
  const list = [];
  for (const id in CARDS) list.push({ key: 'c:' + id, group: cardModel(id) });
  for (const id in ENEMIES) list.push({ key: 'e:' + id, group: enemyModel(id), ry: 0.6 });
  makeThumbs(renderer, list);
}
export function thumb(key) { return thumbs.get(key) || ''; }
