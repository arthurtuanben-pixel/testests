// ============================================================================
// CIRE & FERRAILLE — moteur audio 100 % procédural (WebAudio pur, aucun fichier).
//
//   voix sfx ─> sfxBus ──────────────┐
//   pistes ─> duck ─> musicBus ──────┼─> master ─> passe-bas lo-fi (9 kHz)
//   réverbe sombre (envois post-bus) ┘        ─> compresseur ─> écrêteur doux ─> sortie
//
// - Avant init() rien ne sonne et rien ne jette ; seuls les réglages (volumes, piste,
//   ambiance, intensité) sont mémorisés et s'appliquent dès que le contexte tourne.
// - Tant que le contexte n'est pas « running », sfx() et voice() sont ignorés
//   (pas de rafale de sons en retard au premier geste).
// - Volumes 0..1 en loi quadratique (gain = v²) ; duck(a) multiplie la musique par 1 − a.
// - Musique : ordonnanceur à anticipation (setInterval 100 ms + ctx.currentTime).
// ============================================================================

const MAX_VOICES = 24;          // polyphonie sfx
const MIN_GAP = 0.035;          // anti-mitraillette : écart minimal pour un même sfx (s)
const XFADE = 1.5;              // fondu enchaîné des pistes (s)
const GAPS = { explode_big: 0.09, enemy_die_big: 0.09, pod_impact: 0.09, boss_die: 0.3, coins: 0.25, thunder: 0.3 };   // écarts propres aux sons lourds

const vols = { master: 0.8, music: 0.6, sfx: 0.9 };       // mêmes valeurs par défaut que les options du jeu
const BUS = { master: 1, music: 1.6, sfx: 0.8 };           // calage interne du mixage (musique sous les effets)
let ctx = null, master, sfxBus, sfxRev, musicBus, duckG, analyser, noiseBuf;
let CV = null;                  // voix sfx en construction (pour le suivi des sources)
let voices = [], players = [], amb = null;
let wantTrack = 'none', curTrack = 'none', wantAmb = false, intensity = 0;
const lastPlay = Object.create(null);

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const rnd = (a, b) => a + Math.random() * (b - a);
const hz = m => 440 * 2 ** ((m - 69) / 12);
const num = (x, d) => (x == null || !Number.isFinite(+x) ? d : +x);
const live = () => !!ctx && ctx.state === 'running';
const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
const biquad = (type, f, q = 0.7) => {
  const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b;
};
const off = n => { try { n.disconnect(); } catch { /* déjà débranché */ } };

// Fondu linéaire depuis la valeur courante, sans clic même si un fondu est en cours.
function fade(p, v, dur) {
  const t = ctx.currentTime, cur = p.value;
  if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else p.cancelScheduledValues(t);
  p.setValueAtTime(cur, t);
  p.linearRampToValueAtTime(v, t + dur);
}

// ----------------------------------------------------------------------------
// Graphe global
// ----------------------------------------------------------------------------

// Écrêteur doux : linéaire jusqu'à 0,6 puis tanh vers 0,98 (l'entrée arrive atténuée de 6 dB).
function softClipCurve(n = 4097) {
  const c = new Float32Array(n), K = 0.6, L = 0.98;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1) * 2 - 1) * 2, a = Math.abs(x);
    c[i] = Math.sign(x) * (a <= K ? a : K + (L - K) * Math.tanh((a - K) / (L - K)));
  }
  return c;
}

// Réponse impulsionnelle générée : bruit qui s'éteint et s'assombrit (cabane, ~1,6 s).
function makeIR(sec) {
  const n = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n;
      lp += (0.45 - 0.39 * x) * (Math.random() * 2 - 1 - lp);      // passe-bas qui se referme
      d[i] = lp * Math.exp(-5.5 * x) * (1 - x) * Math.min(1, i / 64);
    }
  }
  return buf;
}

function build() {
  const lvl = k => vols[k] * vols[k] * BUS[k];
  master = gain(lvl('master')); sfxBus = gain(lvl('sfx')); musicBus = gain(lvl('music'));
  sfxRev = gain(lvl('sfx')); duckG = gain(1);
  const lofi = biquad('lowpass', 9000, 0.5);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5;
  comp.attack.value = 0.004; comp.release.value = 0.22;
  const pre = gain(0.4);                                   // 0,8 (appoint du compresseur) × 0,5 (domaine de l'écrêteur)
  const clip = ctx.createWaveShaper(); clip.curve = softClipCurve();
  analyser = ctx.createAnalyser(); analyser.fftSize = 2048;
  duckG.connect(musicBus); musicBus.connect(master); sfxBus.connect(master);
  master.connect(lofi); lofi.connect(comp); comp.connect(pre); pre.connect(clip);
  clip.connect(ctx.destination); clip.connect(analyser);
  // Réverbe partagée ; les envois sont pris après les volumes de bus.
  const conv = ctx.createConvolver(); conv.buffer = makeIR(1.6);
  const mSend = gain(0.3), ret = gain(0.8);
  musicBus.connect(mSend); mSend.connect(conv); sfxRev.connect(conv); conv.connect(ret); ret.connect(master);
  // Bruit blanc partagé (3 s, lu en boucle à un décalage aléatoire).
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

// ----------------------------------------------------------------------------
// Briques de synthèse
// ----------------------------------------------------------------------------

// Enveloppe : attaque linéaire (≥ 3 ms), palier optionnel, puis décroissance exponentielle qui vise −60 dB à `dur`.
// La chute est coupée en douceur dès −40 dB (aux 2/3) pour libérer les nœuds plus tôt. Renvoie l'instant d'arrêt.
function envAD(g, t, a, hold, dur, vol) {
  a = Math.max(a, 0.003); vol = Math.max(vol, 1e-4);
  const top = t + a + hold, end = top + Math.max(dur - a - hold, 0.015) * 0.667;
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(vol, t + a);
  if (hold) g.setValueAtTime(vol, top);
  g.exponentialRampToValueAtTime(vol * 0.01, end);
  g.linearRampToValueAtTime(0, end + 0.015);
  return end + 0.02;
}

// Nettoyage à la fin de la source ; libère la voix sfx quand sa dernière source se tait.
function trackSrc(src, nodes, end) {
  const v = CV;
  if (v) { v.n++; v.srcs.push(src); if (end > v.end) v.end = end; }
  src.onended = () => {
    nodes.forEach(off);
    if (v && --v.n <= 0) freeVoice(v);
  };
}

function lfo(param, t, stop, rate, depth, nodes, type = 'sine') {
  const l = ctx.createOscillator(), g = gain(depth);
  l.type = type; l.frequency.value = rate;
  l.connect(g); g.connect(param); l.start(t); l.stop(stop);
  nodes.push(l, g);
}

// Maillons optionnels : filtre lp/bp/hp (balayage vers ff2 en ft s), trémolo am:[Hz, profondeur, forme],
// hachage aléatoire chop:[pas, plancher, proba « ouvert »].
function shape(n, t, dur, stop, o, nodes) {
  const ft = o.lp ? 'lowpass' : o.bp ? 'bandpass' : o.hp ? 'highpass' : null;
  if (ft) {
    const fl = biquad(ft, 1000, o.q);
    fl.frequency.setValueAtTime(o.lp || o.bp || o.hp, t);
    if (o.ff2) fl.frequency.exponentialRampToValueAtTime(o.ff2, t + (o.ft || dur));
    n.connect(fl); nodes.push(fl); n = fl;
  }
  if (o.am) {
    const m = gain(1 - o.am[1] / 2);
    lfo(m.gain, t, stop, o.am[0], o.am[1] / 2, nodes, o.am[2]);
    n.connect(m); nodes.push(m); n = m;
  }
  if (o.chop) {
    const m = gain(1), [step, floor, gate] = o.chop;
    for (let x = t; x < stop; x += step * rnd(0.5, 1.5))
      m.gain.setTargetAtTime(gate ? (Math.random() < gate ? 1 : floor) : rnd(floor, 1), x, 0.003);
    n.connect(m); nodes.push(m); n = m;
  }
  return n;
}

// Oscillateur enveloppé. o : type, f2 (glissé en pt s), a, hold, det, jit:[pas, cents],
// vib:[Hz, écart Hz], fm:[rapport, indice, durée de l'indice] + options de shape().
function T(dest, t, f, dur, vol, o = {}) {
  const osc = ctx.createOscillator(), g = gain(0), nodes = [osc, g];
  const stop = envAD(g.gain, t, o.a ?? 0.005, o.hold || 0, dur, vol);
  osc.type = o.type || 'sine';
  osc.frequency.setValueAtTime(f, t);
  if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + (o.pt || dur));
  if (o.det) osc.detune.value = o.det;
  if (o.jit) for (let x = t; x < stop; x += o.jit[0] * rnd(0.5, 1.5)) osc.detune.setValueAtTime(rnd(-o.jit[1], o.jit[1]), x);
  if (o.vib) lfo(osc.frequency, t, stop, o.vib[0], o.vib[1], nodes);
  if (o.fm) {
    const m = ctx.createOscillator(), mg = gain(0), [r, idx, md = dur] = o.fm;
    const mf = Math.min(f * r, ctx.sampleRate * 0.4);            // modulateur gardé sous Nyquist
    m.frequency.value = mf;
    mg.gain.setValueAtTime(idx * mf, t);
    mg.gain.exponentialRampToValueAtTime(idx * mf * 0.01, t + md);
    m.connect(mg); mg.connect(osc.frequency); m.start(t); m.stop(stop);
    nodes.push(m, mg);
  }
  shape(osc, t, dur, stop, o, nodes).connect(g);
  g.connect(dest);
  osc.start(t); osc.stop(stop);
  trackSrc(osc, nodes, stop);
}

// Bruit filtré enveloppé. Le niveau est compensé selon la bande passante : vol ≈ crête, quel que soit le filtre.
function N(dest, t, dur, vol, o = {}) {
  const src = ctx.createBufferSource(), g = gain(0), nodes = [src, g], ny = ctx.sampleRate / 2;
  src.buffer = noiseBuf; src.loop = true;
  let f = o.lp || o.bp || o.hp || 0;
  if (f && o.ff2) f = Math.sqrt(f * o.ff2);
  const bw = o.lp ? f * 1.2 : o.bp ? f * 1.57 / (o.q ?? 0.7) : o.hp ? ny - f : ny;
  const k = 0.58 * Math.min(8, Math.sqrt(ny / clamp(bw, 30, ny)));
  const stop = envAD(g.gain, t, o.a ?? 0.004, o.hold || 0, dur, vol * k);
  shape(src, t, dur, stop, o, nodes).connect(g);
  g.connect(dest);
  src.start(t, Math.random() * 2.5); src.stop(stop);
  trackSrc(src, nodes, stop);
}

// --- Instruments partagés par les sfx et la musique ---

// Boîte à musique : chaque lame garde son propre désaccord (±17 cents), éclat métallique bref à l'attaque.
function mbox(o, t, m, vol = 0.2, dur = 1.6, p = 1) {
  const f = hz(m) * p * 2 ** (((m * 37 % 11 - 5) * 3.5 + Math.sin(t * 0.83) * 5) / 1200);     // + pleurage lent du mécanisme
  T(o, t, f, dur, vol, { fm: [5.4, 0.9, 0.08] });
  T(o, t, f * 2.005, dur * 0.45, vol * 0.28);
}

function wood(o, t, f, vol) {                       // bloc de bois
  T(o, t, f, 0.08, vol, { type: 'triangle', f2: f * 0.8 });
  N(o, t, 0.03, vol * 0.5, { bp: f * 2.3, q: 2 });
}

function kick(o, t, vol, f = 120) {                 // coup sourd
  T(o, t, f, 0.24, vol, { f2: 42, pt: 0.1 });
  N(o, t, 0.025, vol * 0.3, { lp: 1600 });
}

const hat = (o, t, vol) => N(o, t, 0.04, vol, { bp: 5200, q: 1.2 });                                        // tic métallique

const ping = (o, t, f, dur, vol, r = 1.41) => T(o, t, f, dur, vol, { type: 'triangle', fm: [r, 2.2] });   // tintement FM

function clank(o, t, f, dur, vol) {                 // ferraille : deux partiels FM inharmoniques + choc
  ping(o, t, f, dur, vol);
  T(o, t, Math.min(f * 2.76, 5200), dur * 0.6, vol * 0.4, { fm: [f < 900 ? 3.47 : 1.41, 1.2] });
  N(o, t, 0.02, vol * 0.5, { bp: f * 3, q: 1 });
}

function debris(o, t, n, span, vol, fa = 900, fb = 3200) {    // pluie de débris métalliques
  for (let i = 0; i < n; i++)
    ping(o, t + span * (i / n) ** 1.3 + rnd(0, 0.04), rnd(fa, fb), rnd(0.05, 0.14), vol * rnd(0.5, 1), [1.41, 2.76, 3.47][i % 3]);
}

function bass(o, t, m, dur, vol, cut) {
  T(o, t, hz(m), dur, vol, { type: 'sawtooth', lp: cut, ff2: cut * 0.4, q: 3, a: 0.006 });
  T(o, t, hz(m + 12), dur * 0.7, vol * 0.25, { type: 'square', lp: cut * 1.5 });     // octave, audible sur petits haut-parleurs
}

function pad(o, t, notes, dur, vol) {               // nappe lente
  for (const m of notes) T(o, t, hz(m), dur, vol, { type: 'sawtooth', lp: 700, q: 0.5, a: dur * 0.4, det: rnd(-9, 9) });
}

// Cloche : bourdon, fondamentale, tierce mineure, quinte, nominal et partiels hauts ; crack = fêlure qui grésille.
const BELL = [[0.5, 1, 1], [1, 0.9, 0.8], [1.19, 0.6, 0.65], [1.5, 0.35, 0.5], [2, 0.5, 0.4], [2.51, 0.3, 0.3],
  [3.01, 0.2, 0.22], [4.16, 0.12, 0.15], [5.43, 0.08, 0.1], [6.8, 0.05, 0.07]];
function bell(o, t, f, dur, vol, crack) {
  for (const [r, a, d] of BELL) T(o, t, f * r * rnd(0.998, 1.002), dur * d, vol * a * 0.36, { a: 0.003 });
  if (crack) {
    T(o, t, f * 2.67, dur * 0.3, vol * 0.1, { type: 'square', am: [47, 1, 'square'], lp: 2600 });
    T(o, t, f * 1.07, dur * 0.5, vol * 0.12);
  }
  N(o, t, 0.035, vol * 0.5, { bp: f * 5, q: 1 });
}

// Grincement de bois : train d'impulsions irrégulier (stick-slip) dans deux résonances.
function creak(o, t, dur, vol, p = 1) {
  for (const [bf, q, g] of [[430, 9, 1], [1080, 12, 0.6]])
    T(o, t, 46 * p, dur, vol * 8 * g, { type: 'sawtooth', f2: 105 * p, jit: [0.05, 500], bp: bf * p, ff2: bf * p * 1.25, q, a: dur * 0.25 });
}

// Souffle sur une bougie (flame_lost, defeat).
function blowOut(o, t, p) {
  N(o, t, 0.34, 0.45, { bp: 1000 * p, ff2: 380 * p, q: 1, a: 0.05 });
  T(o, t, 140 * p, 0.3, 0.16, { f2: 70, a: 0.04 });
  N(o, t + 0.22, 0.4, 0.06, { hp: 5000, a: 0.1 });                       // filet de fumée
}

// ----------------------------------------------------------------------------
// Effets sonores : nom -> [envoi réverbe, gain, constructeur(o = sortie, t = départ, p = hauteur)]
// ----------------------------------------------------------------------------
const SFX = {
  // ---- Interface ----
  ui_hover: [0, 2.4, (o, t, p) => { T(o, t, 1500 * p, 0.045, 0.14, { type: 'triangle', f2: 1150 * p }); }],
  ui_click: [0, 1.3, (o, t, p) => { wood(o, t, 640 * p, 0.32); N(o, t, 0.02, 0.14, { hp: 3000 }); }],
  ui_back: [0, 1, (o, t, p) => {
    T(o, t, 520 * p, 0.08, 0.24, { type: 'triangle', f2: 440 * p });
    T(o, t + 0.065, 392 * p, 0.11, 0.24, { type: 'triangle', f2: 330 * p });
  }],
  ui_error: [0, 1, (o, t, p) => {
    for (const d of [0, 0.11]) {
      T(o, t + d, 98 * p, 0.1, 0.26, { type: 'square', lp: 700 });
      T(o, t + d, 104 * p, 0.1, 0.2, { type: 'square', lp: 700 });
    }
  }],

  // ---- Cartes ----
  card_draw: [0, 1.4, (o, t, p) => {
    N(o, t, 0.17, 0.4, { bp: 1600 * p, ff2: 4200 * p, q: 1.2, a: 0.04 });
    N(o, t + 0.02, 0.06, 0.08, { hp: 5000, a: 0.01 });
  }],
  card_select: [0.1, 1.3, (o, t, p) => { N(o, t, 0.03, 0.16, { hp: 3500 }); mbox(o, t, 81, 0.16, 0.5, p); }],
  card_place: [0.08, 1, (o, t, p) => {
    T(o, t, 170 * p, 0.13, 0.5, { f2: 70, pt: 0.07 });
    N(o, t, 0.05, 0.3, { lp: 1400 });
    N(o, t, 0.09, 0.14, { bp: 3200, q: 0.8 });
  }],
  card_invalid: [0, 1, (o, t, p) => {
    wood(o, t, 190 * p, 0.36);
    T(o, t + 0.01, 92 * p, 0.17, 0.22, { type: 'square', lp: 520 });
    T(o, t + 0.01, 97.5 * p, 0.17, 0.18, { type: 'square', lp: 520 });
  }],
  card_flip: [0, 1.6, (o, t, p) => {
    N(o, t, 0.07, 0.32, { bp: 3200 * p, ff2: 1500 * p, q: 1.5, a: 0.012 });
    N(o, t + 0.08, 0.1, 0.36, { bp: 1400 * p, ff2: 3800 * p, q: 1.5, a: 0.02 });
  }],

  // ---- Pose et rituels ----
  build_turret: [0.1, 1, (o, t, p) => {             // bois posé, puis métal, puis cliquet
    wood(o, t, 210 * p, 0.45); T(o, t, 120, 0.12, 0.35, { f2: 60 });
    clank(o, t + 0.07, 540 * p, 0.28, 0.3);
    N(o, t + 0.16, 0.02, 0.2, { hp: 2500 }); T(o, t + 0.16, 1900 * p, 0.03, 0.08, { type: 'square' });
  }],
  build_trap: [0.05, 1, (o, t, p) => {              // double clic de ressort
    clank(o, t, 1900 * p, 0.09, 0.28); N(o, t, 0.015, 0.22, { hp: 4000 });
    clank(o, t + 0.05, 1250 * p, 0.12, 0.3);
  }],
  summon_creature: [0.25, 1, (o, t, p) => {         // souffle puis grognement bref
    N(o, t, 0.32, 0.35, { bp: 500, ff2: 1300, q: 1.5, a: 0.14 });
    T(o, t + 0.12, 74 * p, 0.45, 0.5, { type: 'sawtooth', f2: 52 * p, lp: 650, q: 2, am: [27, 0.8], a: 0.05, hold: 0.1 });
    T(o, t + 0.12, 111 * p, 0.4, 0.9, { type: 'sawtooth', f2: 80 * p, bp: 900, q: 3, am: [31, 0.9], a: 0.05, hold: 0.1 });
  }],
  ritual_cast: [0.5, 1, (o, t, p) => {              // chuintement qui monte + voix de verre
    N(o, t, 0.6, 0.3, { bp: 900, ff2: 5200, q: 6, a: 0.25 });
    N(o, t, 0.6, 0.18, { bp: 2400, ff2: 700, q: 8, a: 0.3 });
    T(o, t + 0.05, 587.3 * p, 0.7, 0.12, { vib: [6, 9], a: 0.2 });
    T(o, t + 0.05, 886 * p, 0.7, 0.08, { vib: [7.3, 12], a: 0.25 });
    T(o, t + 0.05, 622.3 * p, 0.6, 0.04, { a: 0.3 });
  }],
  sacrifice: [0.35, 1.15, (o, t, p) => {               // lame, chair humide, souffle grave
    N(o, t, 0.05, 0.45, { bp: 2800, q: 1.2 }); T(o, t, 1900, 0.07, 0.07, { f2: 3400 });
    N(o, t + 0.03, 0.17, 0.5, { lp: 900, ff2: 250, q: 4, chop: [0.018, 0.2] });
    T(o, t + 0.03, 140, 0.12, 0.4, { f2: 60 });
    N(o, t + 0.15, 0.7, 0.3, { lp: 320, a: 0.2 });
    T(o, t + 0.15, 62 * p, 0.8, 0.35, { f2: 46 * p, a: 0.25 });
    T(o, t + 0.15, 124 * p, 0.7, 0.1, { f2: 92 * p, a: 0.25 });
  }],

  // ---- Vagues ----
  bell: [0.6, 1.25, (o, t, p) => { bell(o, t, 293.7 * p, 2.9, 1, true); }],
  wave_clear: [0.5, 1, (o, t, p) => { [62, 69, 74, 78].forEach((m, i) => mbox(o, t + i * 0.07, m, 0.17, 1.4, p)); }],

  // ---- Tirs ----
  shot_nail: [0, 1, (o, t, p) => {
    N(o, t, 0.018, 0.5, { hp: 2200 });
    T(o, t, 950 * p, 0.04, 0.3, { type: 'triangle', f2: 500 * p });
    T(o, t + 0.004, 3300 * p, 0.05, 0.06, { type: 'square' });
  }],
  shot_mortar: [0.15, 1, (o, t, p) => {
    T(o, t, 160 * p, 0.26, 0.6, { f2: 44, pt: 0.12 });
    N(o, t, 0.12, 0.3, { bp: 230 * p, q: 6 }); N(o, t, 0.06, 0.3, { lp: 600 });
  }],
  explode_small: [0.2, 0.8, (o, t, p) => {
    N(o, t, 0.34, 0.6, { lp: 2600, ff2: 280 });
    T(o, t, 120 * p, 0.28, 0.5, { f2: 40, pt: 0.15 });
  }],
  explode_big: [0.45, 1, (o, t, p) => {
    N(o, t, 1.0, 0.65, { lp: 3200, ff2: 110, ft: 0.6 }); N(o, t, 0.08, 0.35, { hp: 1500 });
    T(o, t, 85 * p, 0.8, 0.65, { f2: 28, pt: 0.4 });
    debris(o, t + 0.15, 5, 0.7, 0.12);
  }],
  flame: [0.1, 1, (o, t, p) => {
    N(o, t, 0.42, 0.45, { bp: 500 * p, ff2: 1900 * p, q: 0.9, a: 0.08, hold: 0.08 });
    N(o, t, 0.4, 0.25, { lp: 260, a: 0.1, hold: 0.06 });
    N(o, t + 0.05, 0.25, 0.12, { hp: 4500, chop: [0.012, 0.1], a: 0.05 });
  }],
  zap: [0.1, 1, (o, t, p) => {                      // arc électrique : hauteur et amplitude qui sautent
    T(o, t, 180 * p, 0.24, 1.2, { type: 'sawtooth', jit: [0.008, 2400], bp: 2200, q: 1.2, chop: [0.012, 0.15], hold: 0.1 });
    N(o, t, 0.24, 0.5, { hp: 3500, chop: [0.009, 0], hold: 0.1 });
    T(o, t, 55 * p, 0.22, 0.25, { type: 'square', lp: 400, hold: 0.08 });
  }],
  frost: [0.3, 1.4, (o, t, p) => {                    // cristal : partiels de verre décalés
    [2637, 3520, 4186, 5274].forEach((f, i) => T(o, t + i * 0.022, f * p, 0.34 - i * 0.04, 0.14, { fm: [1.5, 0.4] }));
    N(o, t, 0.03, 0.22, { hp: 6000 });
    N(o, t + 0.06, 0.12, 0.1, { bp: 7000, q: 5, chop: [0.01, 0] });
  }],
  oil: [0.05, 1, (o, t, p) => {                     // splat visqueux + bulles
    N(o, t, 0.2, 0.5, { lp: 1000, ff2: 180, q: 5, a: 0.006 });
    T(o, t + 0.02, 190 * p, 0.14, 0.3, { f2: 85 * p });
    T(o, t + 0.12, 130 * p, 0.12, 0.22, { f2: 210 * p });
  }],
  harpoon: [0.1, 1, (o, t, p) => {                  // twang + chaîne qui file
    T(o, t, 196 * p, 0.4, 1.5, { type: 'sawtooth', f2: 170 * p, bp: 800, ff2: 400, q: 2.5, vib: [38, 14] });
    N(o, t, 0.02, 0.3, { hp: 2500 });
    for (let i = 0; i < 6; i++) ping(o, t + 0.05 + i * 0.033, rnd(2200, 3200) * p, 0.045, 0.12, 2.76);
  }],
  sniper: [0.6, 1.3, (o, t, p) => {                   // détonation sèche + queue
    N(o, t, 0.03, 0.7, { hp: 700 }); N(o, t, 0.14, 0.45, { bp: 1300 * p, ff2: 300, q: 0.8 });
    T(o, t, 200 * p, 0.1, 0.4, { f2: 60 });
    N(o, t + 0.03, 1.0, 0.2, { lp: 1100, ff2: 250, a: 0.02 });
  }],
  bees: [0.05, 0.8, (o, t, p) => {
    T(o, t, 205 * p, 0.3, 2, { type: 'sawtooth', vib: [23, 22], am: [105, 0.7], bp: 1300, q: 1.5, a: 0.03, hold: 0.12 });
    T(o, t, 236 * p, 0.28, 1.6, { type: 'sawtooth', vib: [31, 26], am: [118, 0.7], bp: 1700, q: 2, a: 0.04, hold: 0.1 });
  }],
  rust: [0.1, 1.6, (o, t, p) => {                     // crissement
    N(o, t, 0.38, 0.4, { bp: 2900 * p, ff2: 1900 * p, q: 14, am: [68, 0.9], a: 0.03, hold: 0.15 });
    T(o, t, 3100 * p, 0.34, 0.06, { type: 'sawtooth', f2: 2350 * p, jit: [0.01, 90], am: [53, 1], a: 0.04, hold: 0.12 });
    N(o, t, 0.38, 0.16, { bp: 900, q: 3, chop: [0.02, 0.2], a: 0.03, hold: 0.15 });
  }],

  // ---- Pièges ----
  trap_snap: [0.1, 1, (o, t, p) => {                // mâchoire : cla-clac
    clank(o, t, 820 * p, 0.14, 0.4); N(o, t, 0.02, 0.4, { hp: 2000 });
    clank(o, t + 0.028, 1150 * p, 0.1, 0.3); T(o, t, 140, 0.08, 0.3, { f2: 70 });
  }],
  mine: [0.25, 1, (o, t, p) => {                    // déclic puis détonation
    T(o, t, 2400 * p, 0.03, 0.14, { type: 'square' });
    N(o, t + 0.07, 0.4, 0.6, { lp: 3000, ff2: 220 }); N(o, t + 0.07, 0.05, 0.3, { hp: 2500 });
    T(o, t + 0.07, 140 * p, 0.32, 0.55, { f2: 36, pt: 0.16 });
  }],

  // ---- Combat ----
  hit: [0, 1, (o, t, p) => { ping(o, t, rnd(1150, 1500) * p, 0.09, 0.3); N(o, t, 0.02, 0.22, { bp: 2600, q: 1 }); }],
  enemy_die_small: [0.1, 1, (o, t, p) => {
    T(o, t, 900 * p, 0.18, 0.2, { type: 'square', f2: 180 * p, lp: 2400 });
    N(o, t, 0.12, 0.3, { lp: 1800, ff2: 400 });
    ping(o, t + 0.05, 1500 * p, 0.07, 0.2); ping(o, t + 0.11, 1100 * p, 0.08, 0.16, 2.76);
  }],
  enemy_die_big: [0.3, 1, (o, t, p) => {            // ferraille qui s'effondre
    T(o, t, 110 * p, 0.4, 0.55, { f2: 38, pt: 0.2 });
    T(o, t, 320 * p, 0.5, 0.2, { type: 'sawtooth', f2: 60, lp: 900 });               // moteur qui cale
    N(o, t, 0.7, 0.4, { lp: 1500, ff2: 150, a: 0.01 });
    debris(o, t + 0.04, 7, 0.7, 0.26, 500, 1700);
  }],
  shield_hit: [0.3, 1.4, (o, t, p) => {               // résonance holographique
    T(o, t, 1180 * p, 0.38, 0.22, { f2: 1260 * p, am: [61, 1] });
    T(o, t, 1790 * p, 0.3, 0.13, { f2: 1700 * p, am: [87, 1] });
    N(o, t, 0.25, 0.16, { bp: 3100, q: 18 });
  }],
  stun: [0.2, 1, (o, t, p) => {                     // ding grave qui vacille
    T(o, t, 294 * p, 0.55, 0.4, { fm: [2, 1.2, 0.15], vib: [9, 7] });
    T(o, t, 147 * p, 0.5, 0.25, { vib: [9, 3] }); N(o, t, 0.02, 0.15, { bp: 1500, q: 1 });
  }],
  jam: [0, 1.3, (o, t, p) => {                        // parasite brouilleur
    N(o, t, 0.36, 0.45, { bp: 1800, q: 2, chop: [0.02, 0, 0.5], hold: 0.18 });
    T(o, t, 1040 * p, 0.36, 0.13, { type: 'square', jit: [0.03, 700], chop: [0.025, 0, 0.5], lp: 3000, hold: 0.18 });
    T(o, t, 60, 0.36, 0.12, { type: 'sawtooth', lp: 500, hold: 0.18 });
  }],

  // ---- Machines et cabane ----
  pod_incoming: [0.15, 1.3, (o, t, p) => {            // sifflement de chute
    T(o, t, 2500 * p, 0.82, 0.22, { f2: 480 * p, a: 0.5, hold: 0.15, vib: [11, 22] });
    N(o, t, 0.82, 0.3, { bp: 3000 * p, ff2: 600 * p, q: 4, a: 0.55, hold: 0.12 });
  }],
  pod_impact: [0.5, 1, (o, t, p) => {               // gros boum + débris
    T(o, t, 78 * p, 1.1, 0.75, { f2: 24, pt: 0.5 }); T(o, t, 156 * p, 0.5, 0.25, { f2: 50, pt: 0.3 });
    N(o, t, 1.1, 0.65, { lp: 2200, ff2: 70, ft: 0.7 }); N(o, t, 0.06, 0.35, { hp: 1200 });
    debris(o, t + 0.12, 8, 1.0, 0.2);
  }],
  leak: [0.2, 1.25, (o, t, p) => {                     // coup sourd sur la porte + flamme qui grésille
    T(o, t, 96 * p, 0.22, 0.7, { f2: 52 }); wood(o, t, 240, 0.22);
    N(o, t, 0.07, 0.4, { lp: 520 }); N(o, t, 0.16, 0.3, { bp: 185, q: 5 });
    N(o, t + 0.1, 0.7, 0.3, { hp: 3200, chop: [0.014, 0.05], a: 0.04 });
    N(o, t + 0.1, 0.5, 0.14, { bp: 900, ff2: 400, q: 1, a: 0.05 });
  }],
  flame_lost: [0.2, 1, (o, t, p) => { blowOut(o, t, p); }],
  heartbeat: [0, 1, (o, t, p) => {
    T(o, t, 62 * p, 0.16, 0.7, { f2: 40, a: 0.008 }); T(o, t, 124 * p, 0.12, 0.2, { f2: 80 }); N(o, t, 0.045, 0.14, { bp: 380, q: 2 });
    T(o, t + 0.17, 54 * p, 0.2, 0.5, { f2: 36, a: 0.008 }); T(o, t + 0.17, 108 * p, 0.14, 0.14, { f2: 72 }); N(o, t + 0.17, 0.045, 0.09, { bp: 330, q: 2 });   // tocs médium : audibles sur téléphone
  }],

  // ---- Butin ----
  loot: [0.1, 1.3, (o, t, p) => { clank(o, t, 1750 * p, 0.12, 0.25); clank(o, t + 0.06, 2350 * p, 0.16, 0.22); }],
  loot_core: [0.6, 1.3, (o, t, p) => {                // note cristalline rare
    T(o, t, 1174.7 * p, 1.3, 0.2, { am: [5.5, 0.35] }); T(o, t + 0.03, 1760 * p, 1.1, 0.13, { am: [6.7, 0.4] });
    T(o, t + 0.06, 2358 * p, 0.9, 0.09, { am: [4.1, 0.5] }); T(o, t, 587.3 * p, 0.6, 0.1);
    N(o, t, 0.02, 0.15, { hp: 6000 });
  }],
  coins: [0.2, 1.7, (o, t, p) => { debris(o, t, 14, 1.1, 0.24, 1400 * p, 3600 * p); }],
  extract: [0.6, 1.3, (o, t, p) => {                  // montée de boîte à musique, soulagement trouble
    [62, 69, 74, 77, 81].forEach((m, i) => mbox(o, t + i * 0.17, m, 0.2, 1.2, p));
    mbox(o, t + 0.9, 78, 0.2, 1.5, p); mbox(o, t + 0.9, 86, 0.14, 1.5, p);
    mbox(o, t + 0.94, 51, 0.1, 1.5, p);                                               // mi bémol grave : le doute
  }],
  defeat: [0.5, 1, (o, t, p) => {                   // bougie soufflée + bourdon qui sombre
    blowOut(o, t, p);
    T(o, t + 0.25, 146.8, 2.9, 0.4, { type: 'sawtooth', f2: 55, lp: 1200, ff2: 140, a: 0.3, hold: 0.8 });
    T(o, t + 0.25, 148.6, 2.9, 0.3, { type: 'sawtooth', f2: 54.2, lp: 900, ff2: 120, a: 0.3, hold: 0.8 });
    T(o, t + 0.25, 220, 2.7, 0.14, { f2: 77.8, a: 0.4, hold: 0.6 });
  }],

  // ---- Boss ----
  boss_roar_1: [0.7, 1, (o, t, p) => {              // glas colossal
    bell(o, t, 146.8 * p, 3.4, 1.1, true);
    T(o, t, 55, 0.6, 0.5, { f2: 28, pt: 0.3 }); N(o, t, 0.15, 0.3, { lp: 700 });
  }],
  boss_roar_2: [0.5, 1, (o, t, p) => {              // corne mécanique grave
    for (const [m, v] of [[1, 0.5], [1.006, 0.4], [1.5, 0.22], [2, 0.15]])
      T(o, t, 49 * m * p, 2.2, v, { type: 'sawtooth', f2: 55 * m * p, pt: 0.4, lp: 260, ff2: 900, ft: 0.6, q: 2.5, a: 0.15, hold: 1.2, am: [12 + m, 0.3] });
    N(o, t, 2.0, 0.1, { bp: 500, q: 1, a: 0.2, hold: 1.1 });
  }],
  boss_roar_3: [0.7, 1, (o, t, p) => {              // chœur synthétique en secondes mineures
    [50, 51, 57, 58, 64, 65].forEach((m, i) => T(o, t + i * 0.03, hz(m) * p, 2.4, 1.2, {
      type: 'sawtooth', bp: [650, 1050, 800, 1200, 700, 2400][i], q: 5, vib: [4.5 + i * 0.4, hz(m) * 0.012], a: 0.35, hold: 1.2, det: rnd(-12, 12),
    }));
    N(o, t, 2.2, 0.06, { bp: 2600, q: 4, a: 0.4, hold: 1 });
  }],
  boss_die: [0.6, 1, (o, t, p) => {                 // rugissement qui s'effondre, ferraille, dernier choc
    for (const d of [0, 36, -56]) T(o, t, 210 * p, 1.7, 0.28, { type: 'sawtooth', f2: 30, lp: 1800, ff2: 200, a: 0.02, det: d, am: [19, 0.4] });
    N(o, t, 1.6, 0.3, { lp: 2500, ff2: 200, a: 0.02, chop: [0.03, 0.3] });
    debris(o, t + 0.2, 9, 1.4, 0.22, 400, 2400);
    T(o, t + 1.5, 80, 1.3, 0.7, { f2: 24, pt: 0.6 }); N(o, t + 1.5, 1.2, 0.55, { lp: 2000, ff2: 80, ft: 0.8 });
    debris(o, t + 1.6, 5, 0.9, 0.15);
  }],

  // ---- Cabane, secrets, récompenses ----
  match_strike: [0.1, 1.2, (o, t, p) => {             // frottement granuleux puis embrasement
    N(o, t, 0.1, 0.4, { bp: 3800 * p, q: 1.2, chop: [0.006, 0.1], a: 0.01 });
    N(o, t + 0.09, 0.45, 0.4, { bp: 1100, ff2: 2800, q: 0.8, a: 0.07 });
    N(o, t + 0.09, 0.4, 0.15, { lp: 400, a: 0.08 });
  }],
  candle_light: [0.15, 1, (o, t, p) => {
    N(o, t, 0.4, 0.3, { bp: 650 * p, ff2: 1500 * p, q: 0.8, a: 0.1 });
    T(o, t, 180 * p, 0.25, 0.12, { f2: 280 * p, a: 0.08 });
  }],
  thunder: [0.5, 1.6, (o, t, p) => {                  // claquement puis roulements
    N(o, t, 0.14, 0.5, { bp: 1500, q: 0.6, chop: [0.012, 0.2] });
    for (let i = 0, x = t + 0.06; i < 5; i++, x += rnd(0.25, 0.5))
      N(o, x, rnd(0.9, 1.5), rnd(0.3, 0.55), { lp: rnd(200, 450) * p, ff2: 70, a: 0.08, chop: [0.06, 0.35] });
    T(o, t + 0.06, 52 * p, 2.6, 0.3, { f2: 30, a: 0.1, chop: [0.07, 0.3] });
  }],
  door_creak: [0.3, 1, (o, t, p) => { creak(o, t, 1.2, 0.5, p); }],
  radio_static: [0.1, 1.3, (o, t, p) => {             // friture + sifflement d'accord
    N(o, t, 1.5, 0.3, { bp: 1900, q: 0.7, chop: [0.03, 0.3], a: 0.05, hold: 1.2 });
    T(o, t, 900 * p, 1.5, 0.07, { f2: 2300 * p, pt: 0.7, jit: [0.05, 150], chop: [0.06, 0.1], a: 0.1, hold: 1.1 });
    T(o, t, 100, 1.5, 0.1, { type: 'sawtooth', lp: 400, a: 0.05, hold: 1.2 });
  }],
  secret: [0.7, 1.4, (o, t, p) => {                   // la – ré – mi♭ – la♭ : question sans réponse
    [69, 74, 75, 80].forEach((m, i) => {
      mbox(o, t + i * 0.24, m, 0.2, 1.6, p);
      T(o, t + i * 0.24, hz(m) * 2 * p, 1.2, 0.035, { a: 0.1, vib: [5, 4] });
    });
  }],
  upgrade: [0.25, 1, (o, t, p) => {                 // bois + ding
    wood(o, t, 300 * p, 0.4); T(o, t, 130, 0.1, 0.3, { f2: 70 });
    T(o, t + 0.08, 880 * p, 0.7, 0.22, { fm: [2.01, 0.8, 0.1] });
    T(o, t + 0.08, 1320 * p, 0.6, 0.12, { fm: [3, 0.5, 0.1] });
  }],
  reward: [0.6, 1, (o, t, p) => {                   // révélation : arpège, nappe, souffle qui s'ouvre
    [62, 69, 74, 78, 81, 86].forEach((m, i) => mbox(o, t + i * 0.085, m, 0.17, 1.6, p));
    pad(o, t, [50, 57, 62, 66], 1.8, 0.05);
    N(o, t, 0.7, 0.1, { bp: 1500, ff2: 6500, q: 3, a: 0.5 });
  }],
  page: [0, 1.5, (o, t, p) => {
    N(o, t, 0.12, 0.34, { bp: 2400 * p, ff2: 3600 * p, q: 0.9, a: 0.05, chop: [0.011, 0.5] });
    N(o, t + 0.1, 0.16, 0.3, { bp: 3400 * p, ff2: 1500 * p, q: 0.9, a: 0.04, chop: [0.013, 0.5] });
  }],
};

// Blip de voix du Cirier : scie grave dans deux formants, sous-octave, claquement de salive.
function cirier(o, t, seed) {
  const h = Math.abs(Math.sin(seed * 12.9898 + 4.1) * 43758.5453) % 1;      // hachage stable de la graine
  const f = hz([38, 39, 41, 36, 38, 43][Math.floor(h * 6)]) * (1 + ((h * 7) % 1 - 0.5) * 0.05);
  const [f1, f2] = [[430, 900], [600, 1050], [340, 780], [520, 1400]][Math.floor(h * 97) % 4];
  T(o, t, f, 0.1, 3, { type: 'sawtooth', f2: f * 0.9, bp: f1, q: 4, a: 0.01 });
  T(o, t, f * 1.006, 0.1, 2.4, { type: 'sawtooth', f2: f * 0.9, bp: f2, q: 6, a: 0.012 });
  T(o, t, f / 2, 0.1, 0.2, { type: 'square', lp: 300, a: 0.01 });
  N(o, t, 0.025, 0.1, { bp: 2500, ff2: 900, q: 3 });
}

// ----------------------------------------------------------------------------
// Voix sfx : polyphonie limitée, vol de voix, nettoyage
// ----------------------------------------------------------------------------
function newVoice(vol, pan, rev) {
  const out = gain(vol), v = { out, n: 0, end: 0, srcs: [], nodes: [out] };
  let tail = out;
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
    out.connect(p); v.nodes.push(p); tail = p;
  }
  tail.connect(sfxBus);
  if (rev) { const s = gain(rev); tail.connect(s); s.connect(sfxRev); v.nodes.push(s); }
  voices.push(v);
  return v;
}

function freeVoice(v) {
  if (v.dead) return;
  v.dead = true; v.nodes.forEach(off);
  const i = voices.indexOf(v);
  if (i >= 0) voices.splice(i, 1);
}

// Polyphonie pleine : coupe vite et proprement la voix la plus proche de sa fin (les longues, marquantes, survivent).
function steal() {
  const t = ctx.currentTime;
  let v = voices[0];
  for (const w of voices) if (w.end < v.end) v = w;
  v.out.gain.setTargetAtTime(0, t, 0.008);
  for (const s of v.srcs) { try { s.stop(t + 0.05); } catch { /* déjà finie */ } }
  const i = voices.indexOf(v);
  if (i >= 0) voices.splice(i, 1);
  setTimeout(() => freeVoice(v), 250);
}

function play(key, gap, vol, pan, rev, delay, builder) {
  const when = ctx.currentTime + Math.max(0, delay) + 0.005, last = lastPlay[key];
  if (last !== undefined && Math.abs(when - last) < gap) return;
  lastPlay[key] = when;
  while (voices.length >= MAX_VOICES) steal();
  const v = newVoice(vol, pan, rev);
  CV = v;
  try { builder(v.out, when); } catch (e) { console.debug('[audio]', key, e); } finally { CV = null; }
  if (!v.n) freeVoice(v);
}

// ----------------------------------------------------------------------------
// Musique générative — tout en ré (mineur / phrygien), pour des fondus propres
// ----------------------------------------------------------------------------

// Thème : 8 mesures à 3/4, un pas = une croche, 0 = silence.
const THEME = [69, 0, 74, 77, 76, 0, 74, 0, 0, 69, 0, 0, 70, 0, 74, 77, 76, 0, 73, 0, 0, 69, 0, 0,
  67, 0, 70, 74, 72, 0, 75, 0, 0, 70, 0, 0, 69, 0, 73, 76, 77, 76, 74, 0, 0, 62, 0, 0];
const THEME_BASS = [50, 50, 46, 45, 43, 51, 45, 50];
const THEME_CHORD = [[57, 65], [57, 65], [58, 65], [57, 61], [55, 58], [55, 63], [57, 61], [57, 62]];
const MAJ = m => m + ({ 5: 1, 10: 1, 3: 1, 0: 1 }[m % 12] || 0);       // ré mineur -> ré majeur
const HUB = [62, 0, 0, 69, 0, 65, 0, 0, 0, 0, 70, 0, 69, 0, 0, 0, 74, 0, 0, 0, 75, 0, 74, 0, 0, 0, 0, 57, 0, 0, 0, 0];

// Bourdon permanent d'une piste (coupé à la fin de son fondu de sortie).
function drone(P, m, vol, type = 'sine', lp = 0, wob = 0, det = 0) {
  const o = ctx.createOscillator(), g = gain(vol);
  o.type = type; o.frequency.value = hz(m); o.detune.value = det;
  let n = o;
  if (lp) { const f = biquad('lowpass', lp, 1); o.connect(f); P.live.push(f); n = f; }
  if (wob) {                                          // respiration lente
    const l = ctx.createOscillator(), lg = gain(vol * 0.45);
    l.frequency.value = wob; l.connect(lg); lg.connect(g.gain); l.start(); P.live.push(l, lg);
  }
  n.connect(g); g.connect(P.out); o.start(); P.live.push(o, g);
}

// Le thème en boîte à musique : nu au premier passage, puis basse et valse ; map = MAJ pour la fin.
function themeStep(P, i, t, map, full) {
  const k = i % 48, pass = Math.floor(i / 48), bar = Math.floor(k / 6), b = k % 6, m = THEME[k];
  const h = rnd(0, 0.012);                            // mécanisme un peu irrégulier
  if (m) mbox(P.out, t + h, map(m), 0.27, 2);
  if (m && pass % 2 === 1 && b === 4) mbox(P.out, t + h, map(m) + 12, 0.06, 1.2);     // reflet à l'octave
  if (pass === 0 && !full) return;
  if (b === 0) mbox(P.out, t, map(THEME_BASS[bar]), 0.19, 2.4);
  if (full && (b === 2 || b === 4)) for (const c of THEME_CHORD[bar]) mbox(P.out, t + rnd(0, 0.015), map(c), 0.055, 1);
}

const TRACKS = {
  title: {
    bpm: 84, div: 2, vol: 1.4,
    start(P) { drone(P, 38, 0.1, 'sawtooth', 210, 0.07); drone(P, 38, 0.13, 'sine', 0, 0, 9); drone(P, 45, 0.04); drone(P, 50, 0.03, 'triangle', 0, 0.11); },
    step(P, i, t) { themeStep(P, i, t, m => m, i >= 48); },
  },
  ending: {
    bpm: 72, div: 2, vol: 1.5,
    start(P) { drone(P, 50, 0.06); drone(P, 57, 0.035, 'sine', 0, 0.09); drone(P, 66, 0.014, 'sine', 0, 0.17); },
    step(P, i, t) { themeStep(P, i, t, MAJ, false); },
  },
  hub: {
    bpm: 60, div: 2, vol: 1.25,
    start(P) { drone(P, 38, 0.13); drone(P, 38, 0.07, 'sawtooth', 170, 0.05, -7); drone(P, 45, 0.03, 'sine', 0, 0.08); drone(P, 50, 0.02, 'triangle', 0, 0.13); },
    step(P, i, t) {                                    // notes isolées, parfois absentes
      const m = i % 2 ? 0 : HUB[(i / 2) % 32];
      if (m && Math.random() < 0.85) mbox(P.out, t + rnd(0, 0.03), m, 0.17, 2.6);
      if (i % 64 === 40) pad(P.out, t, [[50, 57, 65], [46, 58, 65], [43, 55, 62], [45, 57, 61]][(i >> 6) % 4], 7, 0.03);
    },
  },
  prep: {
    bpm: 72, div: 2, vol: 1.4,
    start(P) { drone(P, 38, 0.1); drone(P, 50, 0.04, 'sawtooth', 300, 0.13); drone(P, 63, 0.01, 'sine', 0, 0.31); },
    step(P, i, t) {                                    // pouls lent, tic-tac, quelques notes
      const k = i % 32;
      if (k % 2 === 0) kick(P.out, t, k % 8 === 0 ? 0.3 : 0.2, 90);
      else wood(P.out, t, k % 4 === 1 ? 1900 : 1500, 0.035);
      const m = { 0: 62, 6: 65, 12: 63, 16: 62, 22: 57, 28: 61 }[k];
      if (m) mbox(P.out, t, m, 0.15, 2);
      if (k === 24) pad(P.out, t, [50, 57, 63], 3.2, 0.025);
    },
  },
  wave: {
    bpm: 116, div: 4, vol: 1.05,
    start(P) { drone(P, 38, 0.08, 'sawtooth', 260, 0.1); drone(P, 50, 0.025, 'triangle'); },
    step(P, i, t, x) {                                 // x = intensité : densité des percussions et de la basse
      const k = i % 16, bar = (i >> 4) % 4, r = [38, 38, 34, 33][bar], o = P.out;
      if (k === 0 || k === 8 || (x > 0.5 && k === 10) || (bar === 3 && k === 14)) kick(o, t, 0.5);
      if (k === 4 || k === 12) wood(o, t, 420, 0.2 + x * 0.1);
      if (x > 0.3 && (k === 7 || k === 15)) wood(o, t, 640, 0.1);
      if (x > 0.7 || (x > 0.15 && k % 2 === 0)) hat(o, t, k % 4 === 2 ? 0.13 : 0.07);
      if (x > 0.55 && k === 12 && bar % 2) clank(o, t, 760, 0.25, 0.13);
      const bi = [0, 3, 6, 8, 11, 14].indexOf(k);
      if (bi >= 0 && (x > 0.35 || bi % 3 === 0 || k === 6)) bass(o, t, r + (k === 6 ? 12 : k === 14 ? 7 : 0), 0.22, 0.28, 320 + x * 700);
      // rappel du thème, en accéléré
      const lead = [x > 0.7 && { 0: 69, 2: 74, 3: 77, 4: 76, 8: 74, 12: 69 }, 0, x > 0.4 && { 0: 70, 2: 74, 3: 77, 4: 76 }, x > 0.4 && { 0: 73, 6: 69, 12: 64 }][bar];
      if (lead && lead[k]) mbox(o, t, lead[k], 0.1, 0.7);
    },
  },
  boss: {
    bpm: 140, div: 4, vol: 1,
    start(P) { drone(P, 38, 0.08, 'sawtooth', 320); drone(P, 44, 0.04, 'sawtooth', 300, 0.2); },
    step(P, i, t, x) {                                 // quatre temps lourds, ostinato ré – mi♭ – la♭
      const k = i % 16, bar = (i >> 4) % 4, o = P.out, O = [38, 38, 39, 38, 44, 38, 39, 36];
      if (k % 4 === 0 || k === 14 || (x > 0.5 && k === 3)) kick(o, t, 0.6, 100);
      if (k === 4 || k === 12) { clank(o, t, 300, 0.3, 0.2); N(o, t, 0.12, 0.16, { bp: 1800, q: 0.7 }); }
      if (x > 0.3 || k % 2 === 0) hat(o, t, k % 2 ? 0.06 : 0.11);
      if (k % 2 === 0) bass(o, t, O[k / 2], 0.17, 0.24, 380 + x * 600);
      else if (x > 0.6) bass(o, t, O[(k - 1) / 2] + 12, 0.08, 0.1, 900);
      if ((k === 0 && bar % 2 === 0) || (k === 10 && bar === 3))
        for (const m of [62, 63, 68]) T(o, t, hz(m), 0.5, 0.07, { type: 'sawtooth', lp: 1400, ff2: 500, a: 0.01 });
      if (x > 0.7 && bar === 3 && k >= 8 && k % 2 === 0) T(o, t, hz(k % 4 ? 82 : 81), 0.1, 0.05, { type: 'square', lp: 3000 });
    },
  },
  danger: {
    bpm: 80, div: 2, vol: 1.25,
    start(P) {                                         // bourdon qui bat + grappe aiguë ré – mi♭ – mi
      drone(P, 38, 0.1, 'sawtooth', 200); drone(P, 38, 0.08, 'sawtooth', 200, 0, 35); drone(P, 50, 0.02, 'triangle');
      drone(P, 86, 0.012, 'sine', 0, 0.23); drone(P, 87, 0.012, 'sine', 0, 0.31); drone(P, 88, 0.008, 'sine', 0, 0.41);
    },
    step(P, i, t) {                                    // battements de cœur
      const k = i % 4;
      if (k === 0) kick(P.out, t, 0.5, 80); else if (k === 1) kick(P.out, t, 0.32, 66);
      if (i % 16 === 8) pad(P.out, t, [50, 51, 56], 4, 0.03);
      if (i % 32 === 20) { mbox(P.out, t, 75, 0.08, 2); mbox(P.out, t + 0.75, 74, 0.08, 2.5); }
    },
  },
};

function killPlayer(P) {
  for (const n of P.live) { try { if (n.stop) n.stop(); } catch { /* jamais lancé */ } off(n); }
  off(P.out);
}

function switchTrack(t) {
  let had = false;
  for (const P of players) if (!P.killAt) { fade(P.out.gain, 0, XFADE); P.killAt = t + XFADE + 0.1; had = true; }
  curTrack = wantTrack;
  const def = TRACKS[curTrack];
  if (!def) return;                                     // 'none'
  const P = { def, out: gain(0), live: [], step: 0, t0: t + 0.55, killAt: 0 };   // les notes entrent après le bourdon
  P.out.connect(duckG);
  def.start(P);
  fade(P.out.gain, def.vol, had ? XFADE : 0.5);
  players.push(P);
}

// ----------------------------------------------------------------------------
// Ambiance de la cabane : vent dehors, bois qui craque, bougie qui crépite
// ----------------------------------------------------------------------------
function ambStart(t) {
  const out = gain(0), src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  const wLP = biquad('lowpass', 380, 0.4), wG = gain(0.3);          // vent sourd
  const wBP = biquad('bandpass', 760, 7), wG2 = gain(0.03);         // sifflement dans les fentes
  const cHP = biquad('highpass', 5200, 0.5), cG = gain(0.01);      // souffle de la flamme
  src.connect(wLP); wLP.connect(wG); wG.connect(out);
  src.connect(wBP); wBP.connect(wG2); wG2.connect(out);
  src.connect(cHP); cHP.connect(cG); cG.connect(out);
  out.connect(sfxBus); src.start();
  amb = { out, src, wLP, wG, wBP, wG2, nodes: [src, wLP, wG, wBP, wG2, cHP, cG, out], gust: 0, creak: t + rnd(2.5, 6), pop: t + 0.5 };
  fade(out.gain, 1, 2.5);
}

function ambStop() {
  const a = amb; amb = null;
  fade(a.out.gain, 0, 1.5);
  a.src.onended = () => a.nodes.forEach(off);
  a.src.stop(ctx.currentTime + 1.6);
}

function ambTick(t) {
  if (t >= amb.gust) {                                 // rafales : nouvelles cibles toutes les 2 à 5 s
    const g = Math.random();
    amb.wG.gain.setTargetAtTime(0.12 + g * 0.45, t, 1.2);
    amb.wLP.frequency.setTargetAtTime(240 + g * 460, t, 1.4);
    amb.wBP.frequency.setTargetAtTime(600 + g * 500, t, 1.2);
    amb.wG2.gain.setTargetAtTime(g > 0.55 ? 0.6 * (g - 0.45) : 0.03, t, 1.5);
    amb.gust = t + rnd(2, 5);
  }
  if (t >= amb.creak) {
    creak(amb.out, t + 0.05, rnd(0.25, 0.7), rnd(0.1, 0.22), rnd(0.7, 1.3));
    if (Math.random() < 0.35) wood(amb.out, t + rnd(0.3, 0.8), rnd(150, 260), 0.12);     // petit coup dans la charpente
    amb.creak = t + rnd(4, 12);
  }
  if (t >= amb.pop) {                                  // crépitement discret de la mèche
    N(amb.out, t + 0.02, 0.012, rnd(0.03, 0.1), { hp: rnd(3000, 6000) });
    amb.pop = t + 0.08 - Math.log(1 - Math.random()) * 0.7;
  }
}

// ----------------------------------------------------------------------------
// Ordonnanceur : setInterval (100 ms) + horloge audio, sans dérive
// ----------------------------------------------------------------------------
function tick() {
  if (!live()) return;
  try {
    const t = ctx.currentTime;
    if (wantTrack !== curTrack) switchTrack(t);
    const ahead = typeof document !== 'undefined' && document.hidden ? 1.6 : 0.3;   // onglet caché : minuteries ralenties
    for (let i = players.length - 1; i >= 0; i--) {
      const P = players[i], sd = 60 / P.def.bpm / P.def.div;
      if (P.killAt && t >= P.killAt) { killPlayer(P); players.splice(i, 1); continue; }
      let when = P.t0 + P.step * sd;
      if (when < t - 0.02) { P.step = Math.ceil((t - P.t0) / sd); when = P.t0 + P.step * sd; }   // retard : on saute, pas de rafale
      while (when < t + ahead) { P.def.step(P, P.step, when, intensity); P.step++; when = P.t0 + P.step * sd; }
    }
    if (wantAmb && !amb) ambStart(t); else if (!wantAmb && amb) ambStop();
    if (amb) ambTick(t);
  } catch (e) { console.debug('[audio] tick', e); }
}

// ----------------------------------------------------------------------------
// API publique
// ----------------------------------------------------------------------------
export const audio = {
  /** Crée l'AudioContext (paresseux). Sûr à rappeler ; ne jette jamais. */
  init() {
    if (ctx) return;
    try {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return;
      ctx = new AC({ latencyHint: 'interactive' });
      build();
      setInterval(tick, 100);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', tick);   // onglet caché : on planifie plus loin tout de suite
    } catch (e) {
      try { if (ctx) ctx.close(); } catch { /* rien */ }
      ctx = null;
      console.debug('[audio] init impossible', e);
    }
  },

  /** À appeler sur un geste utilisateur. */
  resume() {
    try { if (ctx && ctx.state !== 'running') return ctx.resume().then(tick, () => {}); } catch { /* rien */ }
    return Promise.resolve();
  },

  suspend() {
    try { if (ctx && ctx.state === 'running') return ctx.suspend().catch(() => {}); } catch { /* rien */ }
    return Promise.resolve();
  },

  get ready() { return live(); },

  /** Volumes 0..1 (loi quadratique), appliqués en douceur. */
  setVolumes(v) {
    for (const k of ['master', 'music', 'sfx']) if (v && Number.isFinite(v[k])) vols[k] = clamp(v[k], 0, 1);
    if (!ctx) return;
    const t = ctx.currentTime, set = (p, k) => p.setTargetAtTime(vols[k] * vols[k] * BUS[k], t, 0.05);
    set(master.gain, 'master'); set(musicBus.gain, 'music'); set(sfxBus.gain, 'sfx'); set(sfxRev.gain, 'sfx');
  },

  /** Joue un effet. opts : { vol = 1, pitch = 1, pan = 0, delay = 0 }. Nom inconnu : ignoré. */
  sfx(name, opts) {
    if (!live()) return;
    const def = Object.prototype.hasOwnProperty.call(SFX, name) ? SFX[name] : null;
    if (!def) { console.debug('[audio] sfx inconnu :', name); return; }
    try {
      const o = opts || {}, p = clamp(num(o.pitch, 1), 0.25, 4) * rnd(0.96, 1.04);      // ±4 % : jamais deux fois le même son
      play(name, GAPS[name] || MIN_GAP, clamp(num(o.vol, 1), 0, 2) * def[1], num(o.pan, 0), def[0], num(o.delay, 0),
        (out, t) => def[2](out, t, p));
    } catch (e) { console.debug('[audio] sfx', name, e); }
  },

  /** Piste : 'title'|'hub'|'prep'|'wave'|'boss'|'danger'|'ending'|'none'. Même piste = sans effet. */
  music(track) {
    if (track !== 'none' && !Object.prototype.hasOwnProperty.call(TRACKS, track)) { console.debug('[audio] piste inconnue :', track); return; }
    wantTrack = track;
    tick();
  },

  /** 0..1 : densité et percussions de 'wave' et 'boss'. */
  setIntensity(x) { intensity = clamp(+x || 0, 0, 1); },

  /** Ambiance de cabane en boucle. */
  ambience(on) { wantAmb = !!on; tick(); },

  /** Un blip de voix du Cirier par caractère ; la hauteur dépend de seed. */
  voice(seed) {
    if (!live()) return;
    const s = num(seed, 0);
    try { play('#voice', 0.04, 0.55, 0, 0.12, 0, (o, t) => cirier(o, t, s)); } catch (e) { console.debug('[audio] voice', e); }
  },

  /** Baisse la musique de amount (0..1) pendant ms, puis la laisse remonter. */
  duck(amount = 0.5, ms = 400) {
    if (!ctx) return;
    const t = ctx.currentTime, g = duckG.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - clamp(+amount || 0, 0, 1), t, 0.03);
    g.setTargetAtTime(1, t + Math.max(0, +ms || 0) / 1000, 0.25);
  },

  // --- Outils de test ---
  _debugAnalyser() { return analyser || null; },
  _debugStats() { return { state: ctx ? ctx.state : 'none', voices: voices.length, players: players.length, track: curTrack, ambience: !!amb }; },
  _debugSfxNames() { return Object.keys(SFX); },
};
