// Textures procédurales propres à la cabane (rondins, plateau de table, nuit, tableau, tapis…).
import { makeTex } from './textures.js';

const cache = {};
const lazy = (name, fn) => () => cache[name] || (cache[name] = fn());
function px(ctx, x, y, r, g, b) { ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; ctx.fillRect(x, y, 1, 1); }

export const CTEX = {
  /** rondins horizontaux (4 par tuile), joints sombres */
  logs: lazy('logs', () => makeTex(64, (ctx, s, r) => {
    for (let b = 0; b < 4; b++) {
      const tone = 150 + r() * 50, ph = r() * 9, cut = r() * s | 0;
      for (let y = 0; y < 16; y++) for (let x = 0; x < s; x++) {
        const round = 0.5 + 0.5 * Math.sin(Math.PI * (y + 0.5) / 16);
        let v = tone * (0.5 + 0.5 * round) + Math.sin(x * 0.22 + ph + Math.sin(y * 0.9) * 1.5) * 9 + (r() - 0.5) * 22;
        if (y === 0) v *= 0.3; if (y === 15) v *= 0.5;
        if (x === cut) v *= 0.55;
        px(ctx, x, b * 16 + y, v, v * 0.9, v * 0.8);
      }
      for (let k = 0; k < 2; k++) { ctx.fillStyle = 'rgba(30,22,16,0.8)'; ctx.fillRect(r() * s | 0, b * 16 + 5 + r() * 6 | 0, 3, 2); }
    }
  })),
  /** plateau de table : planches verticales, rayures, taches, rond de tasse */
  table: lazy('ctable', () => makeTex(64, (ctx, s, r) => {
    for (let b = 0; b < 4; b++) {
      const tone = 168 + r() * 44, ph = r() * 7;
      for (let y = 0; y < s; y++) for (let x = 0; x < 16; x++) {
        let v = tone + Math.sin(x * 0.9 + ph + Math.sin(y * 0.13 + ph) * 2.5) * 11 + (r() - 0.5) * 20;
        if (x === 0) v *= 0.42; if (x === 15) v *= 0.75;
        px(ctx, b * 16 + x, y, v, v * 0.9, v * 0.78);
      }
    }
    // taches sombres
    for (let i = 0; i < 4; i++) { const x = r() * s, y = r() * s, rad = 3 + r() * 5; const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(40,26,16,0.5)'); g.addColorStop(1, 'rgba(40,26,16,0)'); ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
    // rond de tasse
    ctx.strokeStyle = 'rgba(46,30,20,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(44, 20, 5, 0, 5.2); ctx.stroke();
    // rayures claires et sombres
    for (let i = 0; i < 9; i++) {
      let x = r() * s, y = r() * s; const dx = (r() - 0.5) * 1.6, dy = 0.4 + r(), l = 4 + r() * 12 | 0, light = r() < 0.5;
      for (let k = 0; k < l; k++) { if (light) px(ctx, x & 63, y & 63, 232, 214, 180); else px(ctx, x & 63, y & 63, 70, 50, 36); x += dx; y += dy; }
    }
  })),
  /** ciel de nuit bleuté : dégradé, étoiles, crête lointaine */
  night: lazy('night', () => makeTex(64, (ctx, s, r) => {
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const k = Math.min(1, y / 46); const n = (r() - 0.5) * 6;
      px(ctx, x, y, 8 + k * k * 38 + n, 12 + k * k * 62 + n, 30 + k * 86 + n);
    }
    for (let i = 0; i < 16; i++) { const v = 150 + r() * 100; px(ctx, r() * s | 0, r() * 34 | 0, v * 0.85, v * 0.92, v); }
    // crête de montagnes
    for (let x = 0; x < s; x++) {
      const h = 44 + Math.sin(x * 0.21) * 4 + Math.sin(x * 0.07 + 2) * 5 + (r() - 0.5) * 2;
      for (let y = h | 0; y < s; y++) px(ctx, x, y, 7, 13, 26);
    }
  }, { repeat: false })),
  /** traînées lumineuses (machines qui tombent) : fond noir, additif, défile en diagonale */
  streaks: lazy('streaks', () => makeTex(64, (ctx, s) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, s, s);
    const one = (x0, y0, len, hot) => {
      for (let k = 0; k < len; k++) {
        const f = 1 - k / len, x = Math.round(x0 + k * 0.5) & 63, y = Math.round(y0 - k) & 63;
        px(ctx, x, y, 255 * f * (k < 2 ? 1 : 0.9), (k < 2 ? 235 : 150 * f + 20) * f * hot, (k < 2 ? 200 : 50) * f * hot);
      }
      px(ctx, (x0 + 1) & 63, y0 & 63, 190, 110, 60);
    };
    one(8, 52, 13, 1); one(38, 30, 9, 0.8); one(55, 8, 16, 1);
  })),
  /** le tableau : vallée au crépuscule, cabane éclairée, points rouges dans le ciel. Cadre inclus. */
  tableau: lazy('tableau', () => makeTex(64, (ctx, s, r) => {
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const k = y / 40; const n = (r() - 0.5) * 10;
      px(ctx, x, y, 34 + k * 92 + n, 44 + k * 66 + n, 52 + k * 18 + n); // ciel verdâtre → ocre
    }
    // versants de la vallée (V)
    const ridge = (x) => 22 + Math.abs(x - 34) * -0.55 + 20 + Math.sin(x * 0.5) * 1.5;
    for (let x = 0; x < s; x++) {
      const far = 36 + Math.sin(x * 0.3) * 2 - Math.abs(x - 34) * 0.12;
      for (let y = far | 0; y < s; y++) px(ctx, x, y, 44, 52, 50);
      const h = Math.max(20, Math.min(52, 64 - ridge(x)));
      const top = x < 34 ? 24 + x * 0.75 : 24 + (64 - x) * 0.85;
      for (let y = top | 0; y < s; y++) { const n = (r() - 0.5) * 8; px(ctx, x, y, 22 + n, 30 + n, 24 + n); }
      void h;
    }
    // rivière + sapins
    for (let y = 48; y < 62; y++) { const x = 34 + Math.sin(y * 0.7) * 2; px(ctx, x, y, 96, 120, 126); px(ctx, x + 1, y, 70, 92, 100); }
    for (let i = 0; i < 16; i++) { const x = 4 + r() * 56 | 0, y = 40 + r() * 18 | 0; if (Math.abs(x - 34) < 4) continue; for (let k = 0; k < 4; k++) { ctx.fillStyle = 'rgb(10,18,14)'; ctx.fillRect(x - (k >> 1), y + k, 1 + (k >> 1) * 2, 1); } }
    // la cabane, fenêtre allumée
    ctx.fillStyle = 'rgb(30,22,18)'; ctx.fillRect(25, 50, 5, 3); ctx.fillRect(26, 49, 3, 1);
    px(ctx, 27, 51, 255, 190, 80);
    // les points rouges dans le ciel
    for (const [x, y] of [[12, 9], [22, 15], [31, 7], [40, 12], [49, 17], [53, 8], [17, 21]]) { px(ctx, x, y, 240, 48, 34); px(ctx, x, y + 1, 120, 30, 24); }
    // cadre
    ctx.fillStyle = 'rgb(86,62,34)'; ctx.fillRect(0, 0, s, 4); ctx.fillRect(0, s - 4, s, 4); ctx.fillRect(0, 0, 3, s); ctx.fillRect(s - 3, 0, 3, s);
    ctx.fillStyle = 'rgb(150,116,58)'; ctx.fillRect(1, 1, s - 2, 1); ctx.fillRect(1, 1, 1, s - 2);
    ctx.fillStyle = 'rgb(40,28,18)'; ctx.fillRect(3, s - 5, s - 6, 1); ctx.fillRect(s - 4, 4, 1, s - 8); ctx.fillRect(3, 4, s - 6, 1);
  }, { repeat: false })),
  /** tapis élimé : fond rouge sombre, bordure ocre, losange central */
  tapis: lazy('tapis', () => makeTex(32, (ctx, s, r) => {
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const n = (r() - 0.5) * 26; const e = Math.min(x, y, s - 1 - x, s - 1 - y);
      let c = [112 + n, 36 + n * 0.5, 34 + n * 0.5];
      if (e === 2 || e === 4) c = [156 + n, 124 + n, 70 + n];
      if (e < 2) c = [60 + n, 26 + n * 0.4, 26 + n * 0.4];
      const d = Math.abs(x - 15.5) + Math.abs(y - 15.5) * 0.7;
      if (d > 6 && d < 7.6) c = [150 + n, 118 + n, 66 + n];
      if (d < 2.2) c = [40 + n, 44 + n, 58 + n];
      px(ctx, x, y, c[0], c[1], c[2]);
    }
  }, { repeat: false })),
};
