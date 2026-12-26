#!/usr/bin/env node
// Test autonome du module audio :  node tests/audio.spec.mjs   (code de sortie 0 = OK)
// Sert le dépôt sur un port libre, ouvre une page vierge dans Chromium (Playwright), joue chaque sfx
// et chaque piste, et vérifie : aucune erreur, signal non nul, aucun échantillon à |1.0|.
// Option : --table affiche les mesures de chaque sfx (crête, RMS, durée).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const started = Date.now();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOW_TABLE = process.argv.includes('--table');

const SFX = [
  'ui_hover', 'ui_click', 'ui_back', 'ui_error',
  'card_draw', 'card_select', 'card_place', 'card_invalid', 'card_flip',
  'build_turret', 'build_trap', 'summon_creature', 'ritual_cast', 'sacrifice',
  'bell', 'wave_clear',
  'shot_nail', 'shot_mortar', 'explode_small', 'explode_big', 'flame', 'zap', 'frost', 'oil', 'harpoon', 'sniper', 'bees', 'rust',
  'trap_snap', 'mine',
  'hit', 'enemy_die_small', 'enemy_die_big', 'shield_hit', 'stun', 'jam',
  'pod_incoming', 'pod_impact',
  'leak', 'flame_lost', 'heartbeat',
  'loot', 'loot_core', 'coins',
  'extract', 'defeat',
  'boss_roar_1', 'boss_roar_2', 'boss_roar_3', 'boss_die',
  'match_strike', 'candle_light', 'thunder', 'door_creak', 'radio_static', 'secret', 'upgrade', 'reward', 'page',
];
const TRACKS = ['title', 'hub', 'prep', 'wave', 'boss', 'danger', 'ending'];
const SFX_RMS_MIN = 0.012;      // RMS minimal (meilleur bloc de 20 ms) pour qu'un sfx compte comme audible
const MUSIC_RMS_MIN = 0.004;
const FLOOR = 0.004;            // niveau considéré comme « silence » entre deux sfx

// Playwright est installé globalement : import ESM si possible, sinon résolution CommonJS (NODE_PATH).
let chromium;
try { ({ chromium } = await import('playwright')); }
catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }

const failures = [];
const fail = msg => { failures.push(msg); console.error('  ✗ ' + msg); };
const ok = msg => console.log('  ✓ ' + msg);
const phase = name => console.log(`${name}  [${((Date.now() - started) / 1000).toFixed(1)} s]`);

// --- Petit serveur statique ---
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const PAGE = `<!doctype html><meta charset="utf-8"><title>test audio</title>
<script type="module">import { audio } from './src/audio.js'; window.audio = audio;</script>`;
const server = http.createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/__audio_test__.html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE); return; }
  if (url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  const file = path.join(ROOT, url);
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('introuvable'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let browser;
const watchdog = setTimeout(() => { console.error('✗ délai dépassé (88 s)'); process.exit(1); }, 88000);

try {
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`console (${m.type()}) : ${m.text()}`); });
  page.on('pageerror', e => errors.push('exception : ' + e.message));
  await page.goto(base + '/__audio_test__.html');
  await page.waitForFunction(() => !!window.audio, null, { timeout: 10000 });

  // 1. Avant init() : tout doit être sans effet et sans erreur.
  phase('Avant init()');
  const before = await page.evaluate(async () => {
    const a = window.audio;
    a.setVolumes({ master: 0.5 }); a.setVolumes(); a.sfx('bell'); a.sfx('bell', { vol: 2, pitch: 0.5, pan: -1, delay: 0.1 });
    a.sfx('inconnu'); a.music('title'); a.music('nimporte'); a.setIntensity(0.5); a.ambience(true); a.voice(3); a.duck(0.5, 200);
    await a.resume(); await a.suspend();
    const r = { ready: a.ready, analyser: a._debugAnalyser(), stats: a._debugStats() };
    a.music('none'); a.ambience(false); a.setIntensity(0); a.setVolumes({ master: 0.8 });     // remise à zéro des réglages mémorisés
    return r;
  });
  if (before.ready !== false || before.analyser !== null || before.stats.state !== 'none') fail('des appels avant init() ont eu un effet : ' + JSON.stringify(before));
  else ok('tous les appels sont sans effet');

  // 2. init() (deux fois) + resume().
  phase('init()');
  await page.evaluate(async () => { const a = window.audio; a.init(); a.init(); await a.resume(); });
  await page.waitForFunction(() => window.audio.ready === true, null, { timeout: 5000 });
  const names = await page.evaluate(() => window.audio._debugSfxNames());
  const missing = SFX.filter(n => !names.includes(n));
  if (missing.length) fail('sfx manquants : ' + missing.join(', '));
  else ok(`contexte actif, ${names.length} sfx définis`);

  // Sonde : l'analyseur du master, lu sur 32768 échantillons (~0,7 s) pour ne manquer aucun échantillon.
  await page.evaluate(() => {
    const an = window.audio._debugAnalyser();
    an.fftSize = 32768; an.smoothingTimeConstant = 0;
    const buf = new Float32Array(an.fftSize), sr = an.context.sampleRate, blk = Math.round(sr * 0.02);
    window.probe = {
      peak: 0,
      now: () => an.context.currentTime,
      // Mesure les `ms` dernières millisecondes : crête, meilleur RMS par bloc de 20 ms, RMS du dernier bloc de 60 ms.
      read(ms) {
        an.getFloatTimeDomainData(buf);
        let all = 0;
        for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > all) all = v; }
        if (all > this.peak) this.peak = all;
        const n = Math.min(buf.length, Math.max(blk, Math.round(sr * ms / 1000))), s0 = buf.length - n;
        let peak = 0, rms = 0;
        for (let b = s0; b + blk <= buf.length; b += blk) {
          let e = 0;
          for (let i = b; i < b + blk; i++) { const v = buf[i]; e += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
          rms = Math.max(rms, Math.sqrt(e / blk));
        }
        let e = 0;
        const tn = blk * 3;
        for (let i = buf.length - tn; i < buf.length; i++) e += buf[i] * buf[i];
        return { peak, rms, tail: Math.sqrt(e / tn) };
      },
    };
    window.sleep = ms => new Promise(r => setTimeout(r, ms));
    setInterval(() => window.probe.read(20), 250);       // surveillance continue de la crête
  });

  // 3. Chaque sfx, un par un, jusqu'au retour au silence.
  phase('Effets sonores');
  const table = await page.evaluate(async ({ list, floor }) => {
    const { audio, probe, sleep } = window, out = [];
    await sleep(300);        // le compresseur de Chrome atténue les ~100 premières ms d'un contexte tout neuf
    for (const name of list) {
      // silence complet d'abord : plus aucune voix, queue de réverbe retombée
      for (let w = 0; (audio._debugStats().voices > 0 || probe.read(60).tail > floor) && w < 4000; w += 20) await sleep(20);
      const pre = probe.read(60).tail, t0 = performance.now();
      let mark = probe.now();
      audio.sfx(name);
      let peak = 0, rms = 0, dur = 0;
      for (;;) {
        await sleep(20);
        // fenêtre calée sur l'horloge audio, avec 40 ms de recouvrement
        const el = performance.now() - t0, at = probe.now(), m = probe.read((at - mark) * 1000 + 40);
        mark = at;
        peak = Math.max(peak, m.peak); rms = Math.max(rms, m.rms);
        if (m.tail > floor) dur = el;
        if ((el > 60 && audio._debugStats().voices === 0 && m.tail < floor) || el > 6000) break;
      }
      out.push({ name, pre, peak, rms, dur: Math.round(dur) });
    }
    return out;
  }, { list: SFX, floor: FLOOR });
  if (SHOW_TABLE) {
    for (const r of table) console.log(`    ${r.name.padEnd(16)} crête ${r.peak.toFixed(3)}  rms ${r.rms.toFixed(3)}  durée ${String(r.dur).padStart(4)} ms  (avant ${r.pre.toFixed(4)})`);
  }
  const mute = table.filter(r => !(r.rms > SFX_RMS_MIN && r.rms > 3 * r.pre));
  const hot = table.filter(r => r.peak >= 1);
  if (mute.length) fail('sfx sans signal : ' + mute.map(r => `${r.name} (rms ${r.rms.toFixed(4)})`).join(', '));
  if (hot.length) fail('sfx saturés : ' + hot.map(r => `${r.name} (crête ${r.peak.toFixed(3)})`).join(', '));
  if (!mute.length && !hot.length) {
    const pk = table.map(r => r.peak), rm = table.map(r => r.rms);
    ok(`${table.length} sfx audibles — crête ${Math.min(...pk).toFixed(2)}…${Math.max(...pk).toFixed(2)}, rms ${Math.min(...rm).toFixed(3)}…${Math.max(...rm).toFixed(3)}`);
  }

  // 4. Options, nom inconnu, anti-spam, polyphonie, voix du Cirier.
  phase('Robustesse');
  const rob = await page.evaluate(async (list) => {
    const { audio, probe, sleep } = window;
    audio.sfx('inconnu'); audio.sfx(undefined); audio.sfx('hit', { vol: NaN, pitch: -3, pan: 9, delay: 'x' });
    audio.sfx('loot', { vol: 0.5, pitch: 1.3, pan: -0.7, delay: 0.05 });
    await sleep(400);
    for (let i = 0; i < 50; i++) audio.sfx('shot_nail');               // même instant : un seul doit partir
    const spam = audio._debugStats().voices;
    await sleep(300);
    let voiceRms = 0;                                                    // huit « caractères » de dialogue
    for (let s = 0; s < 8; s++) { audio.voice(s * 7 + 1); await sleep(75); voiceRms = Math.max(voiceRms, probe.read(80).rms); }
    await sleep(200);
    let maxVoices = 0;
    for (let k = 0; k < 2; k++) {                                       // tout d'un coup : la polyphonie doit plafonner
      for (const n of list) audio.sfx(n, { pan: Math.random() * 2 - 1 });
      maxVoices = Math.max(maxVoices, audio._debugStats().voices);
      await sleep(150);
    }
    for (let w = 0; w < 1200; w += 100) { await sleep(100); probe.read(120); }
    const burst = probe.peak;
    return { spam, maxVoices, burst, voiceRms };
  }, SFX);
  if (rob.spam !== 1) fail(`anti-spam inefficace : ${rob.spam} voix pour 50 appels simultanés`); else ok('anti-spam : 50 appels simultanés → 1 voix');
  if (rob.maxVoices > 24) fail(`polyphonie dépassée : ${rob.maxVoices} voix`); else ok(`polyphonie plafonnée (${rob.maxVoices} voix pour ${SFX.length} sfx simultanés, crête ${rob.burst.toFixed(3)})`);
  if (!(rob.voiceRms > SFX_RMS_MIN)) fail(`voice() sans signal (rms ${rob.voiceRms.toFixed(4)})`); else ok(`voice() audible (rms ${rob.voiceRms.toFixed(3)})`);

  // 5. Chaque piste ~1,5 s (wave et boss : intensité 0 puis 1), puis ambiance.
  phase('Musique et ambiance');
  const mus = await page.evaluate(async (tracks) => {
    const { audio, probe, sleep } = window, out = [];
    for (let w = 0; w < 6000 && (probe.read(60).tail > 0.004 || audio._debugStats().voices > 0); w += 50) await sleep(50);
    const leftover = audio._debugStats().voices;
    for (const tr of tracks) {
      audio.setIntensity(0); audio.music(tr); audio.music(tr);
      await sleep(750); audio.setIntensity(1); probe.read(100);
      await sleep(750);
      out.push({ name: tr, rms: probe.read(500).rms, players: audio._debugStats().players });
    }
    audio.duck(0.8, 150); audio.setVolumes({ master: 1, music: 1, sfx: 1 }); audio.setVolumes({ master: 0.8, music: 0.6, sfx: 0.9 });
    audio.music('none');
    await sleep(1900);
    const quiet = probe.read(100).rms, players = audio._debugStats().players;
    audio.ambience(true); audio.ambience(true);
    await sleep(1500);
    const ambRms = probe.read(400).rms;
    audio.ambience(false);
    await sleep(300);
    await audio.suspend();
    const suspended = audio.ready === false;
    await audio.resume();
    return { out, leftover, quiet, players, ambRms, suspended, resumed: audio.ready === true, peak: probe.peak, stats: audio._debugStats() };
  }, TRACKS);
  const muteTr = mus.out.filter(r => !(r.rms > MUSIC_RMS_MIN));
  if (muteTr.length) fail('pistes sans signal : ' + muteTr.map(r => `${r.name} (rms ${r.rms.toFixed(4)})`).join(', '));
  else ok('pistes audibles : ' + mus.out.map(r => `${r.name} ${r.rms.toFixed(3)}`).join(', '));
  if (mus.out.some(r => r.players > 2)) fail('plus de deux pistes actives pendant un fondu enchaîné');
  if (mus.leftover) fail(`${mus.leftover} voix sfx non libérées après le silence`); else ok('toutes les voix sfx sont libérées');
  if (mus.players !== 0 || mus.quiet > 0.01) fail(`music('none') : ${mus.players} piste(s) restante(s), rms ${mus.quiet.toFixed(4)}`); else ok("music('none') : silence et pistes libérées");
  if (!(mus.ambRms > 0.001)) fail(`ambiance sans signal (rms ${mus.ambRms.toFixed(5)})`); else ok(`ambiance audible (rms ${mus.ambRms.toFixed(4)})`);
  if (!mus.suspended || !mus.resumed) fail('suspend()/resume() ne changent pas `ready`'); else ok('suspend() / resume()');
  if (!(mus.peak < 1)) fail(`un échantillon atteint |1.0| (crête ${mus.peak})`); else ok(`crête maximale sur tout le test : ${mus.peak.toFixed(3)} (< 1.0)`);

  if (errors.length) fail('erreurs dans la page :\n      ' + errors.join('\n      ')); else ok('aucune exception, erreur ni avertissement console');
} catch (e) {
  fail('le test a planté : ' + (e && e.stack || e));
} finally {
  clearTimeout(watchdog);
  if (browser) await browser.close().catch(() => {});
  server.close();
}

const secs = (Date.now() - started) / 1000;
if (secs > 90) fail(`test trop long : ${secs.toFixed(1)} s`);
console.log(failures.length ? `\nÉCHEC — ${failures.length} problème(s), ${secs.toFixed(1)} s` : `\nOK — audio vérifié en ${secs.toFixed(1)} s`);
process.exit(failures.length ? 1 : 0);
