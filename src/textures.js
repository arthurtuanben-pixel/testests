// Textures procédurales basse résolution (canvas), filtrage au plus proche.
import * as THREE from '../vendor/three.module.js';

export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Crée une texture canvas. draw(ctx, size, rand) */
export function makeTex(size, draw, { repeat = true, seed = 7 } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function px(ctx, x, y, r, g, b) { ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; ctx.fillRect(x, y, 1, 1); }

/** bruit de teinte autour d'une couleur de base */
function noiseFill(ctx, s, rand, base, amp = 18) {
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const n = (rand() - 0.5) * 2 * amp;
    px(ctx, x, y, base[0] + n, base[1] + n, base[2] + n);
  }
}

const cache = {};
function lazy(name, fn) { return () => cache[name] || (cache[name] = fn()); }

export const TEX = {
  /** grain neutre clair : multiplié par les couleurs de sommet des modèles */
  grain: lazy('grain', () => makeTex(32, (ctx, s, r) => {
    noiseFill(ctx, s, r, [226, 224, 220], 22);
    for (let i = 0; i < 26; i++) { const x = r() * s | 0, y = r() * s | 0, l = 2 + r() * 5 | 0, v = 170 + r() * 40; for (let k = 0; k < l; k++) px(ctx, (x + k) % s, y, v, v, v); }
    for (let i = 0; i < 10; i++) { const v = 150 + r() * 30; px(ctx, r() * s | 0, r() * s | 0, v, v, v); }
  })),
  /** planches de bois verticales (teinte neutre → colorée par sommet) */
  planks: lazy('planks', () => makeTex(64, (ctx, s, r) => {
    const w = 16;
    for (let b = 0; b < s / w; b++) {
      const tone = 150 + r() * 60;
      for (let y = 0; y < s; y++) for (let x = 0; x < w; x++) {
        let v = tone + Math.sin(y * 0.35 + b * 3 + Math.sin(x * 0.9) * 1.2) * 12 + (r() - 0.5) * 22;
        if (x === 0) v *= 0.45; if (x === w - 1) v *= 0.7;
        px(ctx, b * w + x, y, v, v * 0.93, v * 0.85);
      }
      for (let k = 0; k < 2; k++) { const kx = b * w + 3 + r() * 9 | 0, ky = r() * s | 0; ctx.fillStyle = 'rgba(40,30,22,0.8)'; ctx.fillRect(kx, ky, 2, 3); }
      const ny = (r() * s) | 0; ctx.fillStyle = 'rgba(20,16,12,0.9)'; ctx.fillRect(b * w + 2, ny, 1, 1); ctx.fillRect(b * w + w - 3, ny, 1, 1);
    }
  })),
  /** bois de table, veines horizontales */
  wood: lazy('wood', () => makeTex(64, (ctx, s, r) => {
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = 170 + Math.sin(y * 0.8 + Math.sin(x * 0.12) * 3) * 16 + Math.sin(x * 0.05 + y * 0.3) * 8 + (r() - 0.5) * 20;
      px(ctx, x, y, v, v * 0.9, v * 0.8);
    }
    for (let i = 0; i < 5; i++) { const x = r() * s | 0, y = r() * s | 0; ctx.fillStyle = 'rgba(50,34,22,0.55)'; ctx.fillRect(x, y, 6 + r() * 10, 1); }
  })),
  stone: lazy('stone', () => makeTex(32, (ctx, s, r) => {
    noiseFill(ctx, s, r, [150, 150, 156], 30);
    for (let i = 0; i < 9; i++) { let x = r() * s | 0, y = r() * s | 0; for (let k = 0; k < 9; k++) { px(ctx, x, y, 70, 70, 78); x = (x + (r() < 0.6 ? 1 : 0)) % s; y = (y + (r() < 0.5 ? 1 : 0)) % s; } }
  })),
  metal: lazy('metal', () => makeTex(32, (ctx, s, r) => {
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const v = 185 + Math.sin(y * 1.9) * 10 + (r() - 0.5) * 26; px(ctx, x, y, v, v, v * 1.02); }
    for (let i = 0; i < 14; i++) { const x = r() * s | 0, y = r() * s | 0, w = 1 + r() * 3 | 0; ctx.fillStyle = `rgba(${120 + r() * 50 | 0},${60 + r() * 30 | 0},30,0.75)`; ctx.fillRect(x, y, w, 1 + r() * 2 | 0); }
    for (let i = 0; i < 4; i++) { px(ctx, 2 + i * 9, 2, 90, 90, 95); px(ctx, 2 + i * 9, s - 3, 90, 90, 95); }
  })),
  /** sol de maquette : herbe/feutrine */
  grass: lazy('grass', () => makeTex(32, (ctx, s, r) => {
    noiseFill(ctx, s, r, [190, 200, 180], 26);
    for (let i = 0; i < 40; i++) { const x = r() * s | 0, y = r() * s | 0, v = 130 + r() * 50; px(ctx, x, y, v, v + 12, v - 8); px(ctx, x, (y + 1) % s, v + 20, v + 30, v); }
  })),
  dirt: lazy('dirt', () => makeTex(32, (ctx, s, r) => {
    noiseFill(ctx, s, r, [200, 190, 175], 30);
    for (let i = 0; i < 22; i++) { const x = r() * s | 0, y = r() * s | 0, v = 120 + r() * 40; ctx.fillStyle = `rgb(${v | 0},${v * 0.92 | 0},${v * 0.82 | 0})`; ctx.fillRect(x, y, 2, 1); }
  })),
  /** flamme / lueur ronde douce (additif) */
  glow: lazy('glow', () => makeTex(32, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    // pixellise l'alpha en paliers
    const d = ctx.getImageData(0, 0, s, s);
    for (let i = 0; i < d.data.length; i += 4) { const a = d.data[i + 3] / 255; const v = Math.round(a * 5) / 5 * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    ctx.putImageData(d, 0, 0);
  }, { repeat: false })),
  /** étincelle carrée pour particules additives */
  spark: lazy('spark', () => makeTex(8, (ctx, s) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#888'; ctx.fillRect(1, 1, 6, 6);
    ctx.fillStyle = '#fff'; ctx.fillRect(2, 2, 4, 4);
  }, { repeat: false })),
  /** fumée tramée */
  smoke: lazy('smoke', () => makeTex(16, (ctx, s, r) => {
    const d = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const dx = (x - 7.5) / 8, dy = (y - 7.5) / 8; const dist = Math.sqrt(dx * dx + dy * dy);
      const a = Math.max(0, 1 - dist) * (0.6 + r() * 0.4);
      const i = (y * s + x) * 4; const v = 200 + r() * 55;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = a > 0.25 ? 255 * Math.min(1, a * 1.4) : 0;
    }
    ctx.putImageData(d, 0, 0);
  }, { repeat: false })),
};
