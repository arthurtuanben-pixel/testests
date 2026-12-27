// La cabane entre deux veillées : choix de zone, deck, marché du Cirier, établi, secrets, réglages.
import { CARDS, CARD_IDS, SHOP_PRICE, UPGRADE_PRICE, RARE_NAMES } from './data/cards.js';
import { ZONES } from './data/zones.js';
import { UPGRADES, SECRETS, SECRET_BY_ID, ENDING, STORY, deckSize, DECK_MIN, MAX_COPIES, pickLine } from './data/meta.js';
import { cardHTML } from './ui.js';
import { resetSave } from './save.js';
import { ENEMIES, ENEMY_IDS } from './data/enemies.js';
import { thumb } from './models.js';

const cost = (f, n) => `${f ? `${f} <i class="ico fer" style="display:inline-block;vertical-align:middle"></i>` : ''}${n ? ` ${n} <i class="ico noyau" style="display:inline-block;vertical-align:middle"></i>` : ''}` || 'gratuit';

export class Hub {
  constructor(game) { this.g = game; }
  get save() { return this.g.save; }
  get ui() { return this.g.ui; }

  wallet() { const s = this.save; return `<div class="hud-g"><div class="pill"><i class="ico fer"></i>${s.ferraille}</div><div class="pill"><i class="ico noyau"></i>${s.noyaux}</div></div>`; }

  secretsAvailable() { const s = this.save; return SECRETS.filter((x) => (s.secrets[x.id] || 0) < 2 && x.cond(s) && s.noyaux >= (x.price.noyaux || 0)).length; }
  syncSecrets() {
    const s = this.save;
    for (const x of SECRETS) { const st = s.secrets[x.id] || 0; const v = st >= 2 ? 2 : x.cond(s) ? 1 : 0; this.g.cabin.setSecret(x.id, v); }
    if ((s.secrets.masque || 0) >= 2) this.g.cabin.host.reveal(0);
  }

  open(special) {
    const g = this.g, s = this.save;
    g.state = 'hub'; this._going = false;
    g.setCam('large', false, 1.6);
    g.audio.music('hub');
    g.cabin.host.setMood('calme'); g.cabin.host.eyes(1); g.cabin.host.visible(true);
    this.syncSecrets();
    if (special === 'ending' && !s.ending) { this.ending(); return; }
    const nSec = this.secretsAvailable();
    const canBuy = UPGRADES.some((u) => { const l = s.upgrades[u.id] || 0; return l < u.cost.length && s.ferraille >= u.cost[l] && s.noyaux >= (u.noyaux[l] || 0); });
    this.ui.screen(`<div class="hub">
      <div class="top"><h2>La cabane</h2>${this.wallet()}</div>
      <div class="menu">
        <button class="btn or" data-a="zones">S'asseoir à la table<span class="sub">choisir où tombe la nuit</span></button>
        <button class="btn" data-a="deck">Ton deck<span class="sub">${s.deck.length} cartes</span></button>
        <button class="btn" data-a="shop">Le marché du Cirier<span class="sub">acheter, renforcer</span></button>
        <button class="btn" data-a="etabli">L'établi${canBuy ? '<span class="badge">!</span>' : ''}<span class="sub">améliorer la cabane</span></button>
        <button class="btn" data-a="secrets">Fouiller${nSec ? `<span class="badge">${nSec}</span>` : ''}<span class="sub">la cabane a de la mémoire</span></button>
        <button class="btn" data-a="carnet">Le carnet<span class="sub">machines croisées</span></button>
        <button class="btn" data-a="options">Réglages</button>
      </div></div>`, {
      carnet: () => this.carnet(),
      zones: () => this.zones(), deck: () => this.deck(), shop: () => this.shop(), etabli: () => this.etabli(), secrets: () => this.secrets(), options: () => this.options(() => this.open()),
    });
    if (!s.seen._hub) {
      // première fois dans la cabane : le Cirier explique quoi faire de la ferraille
      s.seen._hub = 1; g.persist(); this._greeted = true;
      setTimeout(() => { if (g.state === 'hub') this.ui.say(['Te revoilà. Avec de la ferraille, j\'espère.', 'Le marché : des cartes. L\'établi : une cabane plus solide. Dépense. Puis rassieds-toi.'], { hold: 3800 }); }, 900);
    } else if (special === 'retour' && (s.seen._story || 0) < STORY.length && !s.ending) {
      // au retour d'une veillée : une confidence, toujours la suivante
      const line = STORY[s.seen._story || 0]; s.seen._story = (s.seen._story || 0) + 1; g.persist(); this._greeted = true;
      setTimeout(() => { if (g.state === 'hub') { g.cabin.host.setMood('grave'); this.ui.say(line, { hold: Math.max(4200, line.length * 70) }); } }, 900);
    } else if (!this._greeted || Math.random() < 0.4) { this._greeted = true; setTimeout(() => { if (g.state === 'hub') g.bark('hub', true); }, 700); }
  }
  back() { this.ui.hush(); this.open(); }
  panel(title, body, bind, { cam, wide } = {}) {
    if (cam) this.g.setCam(cam, false, 1.8);
    this.ui.screen(`<div class="panel ${wide ? 'wide' : ''}"><button class="btn petit back close" data-a="back">← Retour</button><h2>${title}</h2>${body}</div>`, { back: () => this.back(), ...bind }, 'dim');
  }

  // ------------------------------------------------------------------ zones
  /** Petite carte pixel d'une zone : sol, chemin, décor, largages (rouge), cabane (or). */
  zoneMap(z) {
    this._maps = this._maps || {};
    if (this._maps[z.id]) return this._maps[z.id];
    const S = 8, cv = document.createElement('canvas'); cv.width = 7 * S; cv.height = 9 * S; const x = cv.getContext('2d');
    const hex = (n, f = 1) => '#' + [n >> 16 & 255, n >> 8 & 255, n & 255].map((v) => Math.min(255, Math.round(v * f)).toString(16).padStart(2, '0')).join('');
    for (let r = 0; r < 9; r++) for (let c = 0; c < 7; c++) { x.fillStyle = hex((c + r) % 2 ? z.palette.ground : z.palette.ground2, 0.8); x.fillRect(c * S, r * S, S, S); }
    for (const [c, r] of z.blocks) { x.fillStyle = hex(z.palette.ground2, 0.4); x.fillRect(c * S + 2, r * S + 2, S - 4, S - 4); }
    for (const way of z.paths) for (let i = 0; i < way.length - 1; i++) {
      let [c, r] = way[i]; const [c2, r2] = way[i + 1];
      while (c !== c2 || r !== r2) { x.fillStyle = hex(z.palette.path, 1.1); x.fillRect(c * S + 1, r * S + 1, S - 2, S - 2); c += Math.sign(c2 - c); r += Math.sign(r2 - r); }
    }
    for (const way of z.paths) { const [c, r] = way[0]; x.fillStyle = '#ff3a2a'; x.fillRect(c * S + 2, r * S + 2, S - 4, S - 4); const [c1, r1] = way[way.length - 1]; x.fillStyle = '#ecc766'; x.fillRect(c1 * S + 1, r1 * S + 1, S - 2, S - 2); }
    return (this._maps[z.id] = cv.toDataURL());
  }
  zones() {
    const s = this.save;
    const html = ZONES.map((z, i) => {
      const zs = s.zones[z.id]; const open = !z.unlock || (s.zones[z.unlock] && s.zones[z.unlock].cleared);
      return `<button class="zone ${open ? '' : 'locked'}" ${open ? `data-a="go" data-v="${z.id}"` : 'disabled'}>
        ${open ? `<img class="zmap" src="${this.zoneMap(z)}" alt="">` : ''}<h4>${i + 1}. ${open ? z.name : '???'}</h4><p>${open ? z.sub : 'Fais tomber le maître de la zone précédente.'}</p>
        <p>${z.waves} vagues · ${z.paths.length > 1 ? 'deux chemins' : 'un chemin'}${open && z.lootMul > 1 ? ' · butin <span class="n" style="font-size:1.15em">×' + String(z.lootMul).replace('.', ',') + '</span>' : ''}</p>${open ? `<p class="cold">${z.modText}</p>${z.advice ? `<p>${z.advice}</p>` : ''}` : ''}
        <p class="st">${zs ? (zs.cleared ? '★ Nettoyée' : 'Record : vague ' + zs.best) : open ? 'Jamais visitée' : ''}</p></button>`;
    }).join('');
    this.panel('Où tombe la nuit\u00a0?', `<p class="quote">« Choisis. Elles tombent partout, de toute façon. »</p><div class="zones">${html}</div>
      <p>Plus tu restes, plus le sac vaut cher. Si la flamme meurt, le Cirier garde tout.</p>`, {
      go: (id) => { if (this._going) return; if (s.deck.length < DECK_MIN) { this.ui.toast('Ton deck est trop mince : ' + DECK_MIN + ' cartes au moins.'); return; } this._going = true; this.ui.hush(); this.g.fade(1, 350).then(() => { this.g.startRun(id); this.g.fade(0, 700); }); },
    }, { cam: 'table', wide: true });
  }

  // ------------------------------------------------------------------ deck
  deck() {
    const s = this.save; const max = deckSize(s);
    const count = (id) => s.deck.filter((x) => x === id).length;
    const owned = CARD_IDS.filter((id) => s.collection[id]).sort((a, b) => CARDS[a].type.localeCompare(CARDS[b].type) || CARDS[a].cost - CARDS[b].cost);
    const missing = CARD_IDS.filter((id) => !s.collection[id] && CARDS[id].rare < 3).length;
    const grid = owned.map((id) => `<div class="slot">${cardHTML(id, { level: s.collection[id] })}<div class="pm"><button class="btn petit" data-a="minus" data-v="${id}" ${count(id) ? '' : 'disabled'}>−</button><span class="n">${count(id)}/${MAX_COPIES}</span><button class="btn petit" data-a="plus" data-v="${id}" ${count(id) < MAX_COPIES && s.deck.length < max ? '' : 'disabled'}>+</button></div></div>`).join('');
    const avg = s.deck.length ? (s.deck.reduce((a, id) => a + CARDS[id].cost, 0) / s.deck.length).toFixed(1).replace('.', ',') : '0';
    this.panel('Ton deck', `<div class="deckbar"><span style="font-size:26px" class="${s.deck.length < DECK_MIN ? 'danger' : 'gold'}">${s.deck.length} / ${max} cartes</span><span style="font-size:20px">coût moyen ${avg} · ${owned.length} cartes connues${missing ? ', ' + missing + ' à trouver' : ''}</span></div>
      <p>Jusqu'à ${MAX_COPIES} exemplaires de chaque carte. ${DECK_MIN} cartes au minimum. Un petit deck revient plus vite en main.</p><div class="grid">${grid}</div>`, {
      plus: (id) => { if (s.deck.length < max && count(id) < MAX_COPIES) { s.deck.push(id); this.g.persist(); this.g.audio.sfx('card_place'); this.deck(); } },
      minus: (id) => { const i = s.deck.indexOf(id); if (i >= 0) { s.deck.splice(i, 1); this.g.persist(); this.g.audio.sfx('card_draw'); this.deck(); } },
    }, { cam: 'etagere', wide: true });
  }

  // ------------------------------------------------------------------ marché
  rollShop() {
    const s = this.save;
    const pool = CARD_IDS.filter((id) => !s.collection[id] && CARDS[id].rare < 3);
    const out = [];
    while (out.length < 4 && pool.length) {
      const i = Math.floor(Math.random() * pool.length); const id = pool[i];
      if (CARDS[id].rare === 2 && Math.random() < 0.45 && pool.length > 4) continue;
      out.push(id); pool.splice(i, 1);
    }
    s.shop = out; this.g.persist();
  }
  shop() {
    const s = this.save;
    if (!s.shop) this.rollShop();
    const offers = s.shop.filter((id) => !s.collection[id]);
    const buy = offers.map((id) => { const p = SHOP_PRICE[CARDS[id].rare]; return `<div class="slot">${cardHTML(id)}<button class="btn petit ${s.ferraille >= p ? 'or' : ''}" data-a="buy" data-v="${id}">${cost(p)}</button></div>`; }).join('');
    const ups = CARD_IDS.filter((id) => s.collection[id] === 1 && CARDS[id].type !== 'rituel' || (s.collection[id] === 1 && CARDS[id].dmg)).map((id) => { const p = UPGRADE_PRICE[CARDS[id].rare]; return `<div class="slot">${cardHTML(id)}<button class="btn petit ${s.ferraille >= p ? 'or' : ''}" data-a="up" data-v="${id}">★ ${cost(p)}</button></div>`; }).join('');
    this.panel('Le marché du Cirier', `<div class="deckbar"><span class="quote" style="margin:0">« ${pickLine('shop')} »</span>${this.wallet()}</div>
      <h3>À vendre cette nuit</h3>${offers.length ? `<div class="grid">${buy}</div>` : '<p>Il n\'a plus rien à te vendre pour l\'instant. Reviens après une veillée.</p>'}
      <p>L'étal change après chaque veillée. Les cartes trouvées à table sont gratuites… si tu repars vivant.</p>
      <h3>Renforcer une carte (★ : +35 % de puissance)</h3><div class="grid">${ups || '<p>Rien à renforcer.</p>'}</div>`, {
      buy: (id) => { const p = SHOP_PRICE[CARDS[id].rare]; if (s.ferraille < p) { this.no(); return; } s.ferraille -= p; s.collection[id] = 1; if (s.deck.length < deckSize(s)) s.deck.push(id); this.g.persist(); this.g.audio.sfx('upgrade'); this.g.cabin.host.gesture('donner'); this.ui.toast(CARDS[id].name + ' rejoint ta collection.'); this.shop(); },
      up: (id) => { const p = UPGRADE_PRICE[CARDS[id].rare]; if (s.ferraille < p) { this.no(); return; } s.ferraille -= p; s.collection[id] = 2; this.g.persist(); this.g.audio.sfx('upgrade'); this.ui.toast(CARDS[id].name + ' ★ : renforcée.'); this.shop(); },
    }, { cam: 'hote', wide: true });
  }
  no() { this.g.audio.sfx('ui_error'); this.ui.toast(pickLine('cantAfford')); this.g.cabin.host.setMood('amuse'); }

  // ------------------------------------------------------------------ établi
  etabli() {
    const s = this.save;
    const rows = UPGRADES.map((u) => {
      const l = s.upgrades[u.id] || 0; const max = u.cost.length; const done = l >= max;
      const ok = !done && s.ferraille >= u.cost[l] && s.noyaux >= (u.noyaux[l] || 0);
      return `<div class="up"><div><h4>${u.name} <span class="pips">${'●'.repeat(l)}${'○'.repeat(max - l)}</span></h4><p>${u.text}</p></div>
        <button class="btn petit ${ok ? 'or' : ''}" ${done ? 'disabled' : ''} data-a="buy" data-v="${u.id}">${done ? 'Au maximum' : cost(u.cost[l], u.noyaux[l])}</button></div>`;
    }).join('');
    this.panel('L\'établi', `<div class="deckbar"><span style="font-size:22px">Ce que tu bricoles ici reste pour toutes les veillées.</span>${this.wallet()}</div>${rows}
      <p>Les <span class="cold">noyaux</span> tombent des machines d'élite et des maîtres de zone.</p>`, {
      buy: (id) => { const u = UPGRADES.find((x) => x.id === id); const l = s.upgrades[id] || 0; if (s.ferraille < u.cost[l] || s.noyaux < (u.noyaux[l] || 0)) { this.no(); return; } s.ferraille -= u.cost[l]; s.noyaux -= u.noyaux[l] || 0; s.upgrades[id] = l + 1; this.g.persist(); this.g.audio.sfx('upgrade'); this.etabli(); },
    }, { cam: 'etabli' });
  }

  // ------------------------------------------------------------------ carnet
  carnet() {
    const s = this.save; const st = s.stats;
    const seen = ENEMY_IDS.filter((id) => s.seen[id]).length;
    const foes = ENEMY_IDS.filter((id) => s.seen[id]).map((id) => {
      const d = ENEMIES[id]; const ok = true;
      return `<div class="secret"><div style="display:flex;gap:10px;align-items:center"><div class="foe ${d.boss ? 'boss' : ''}" style="flex:none;${ok ? '' : 'filter:brightness(0)'}"><img src="${thumb('e:' + id)}" alt=""></div><div><h4 class="${d.boss ? 'danger' : ok ? 'cold' : ''}">${ok ? d.name : '? ? ?'}</h4><p>${ok ? d.text : 'Pas encore croisée.'}</p></div></div>
        <div style="text-align:right;font-family:var(--txt);font-size:17px;color:var(--doux)">${ok ? `vie ${d.hp}${d.armor ? ' · armure ' + d.armor : ''}<br>${d.fly ? 'vole · ' : ''}butin ${d.loot}` : ''}</div></div>`;
    }).join('');
    const owned = CARD_IDS.filter((id) => s.collection[id]).length;
    this.panel('Le carnet', `<p class="quote">« Note tout. Moi, je ne retiens que les prénoms. »</p>
      <div class="tally" style="font-size:22px"><span>Veillées</span><span>${st.runs}</span><span>Retours vivants</span><span>${st.extracted}</span><span>Flammes mortes</span><span>${st.lost}</span><span>Machines détruites</span><span>${st.kills}</span><span>Meilleur sac</span><span>${st.bestHaul}</span><span>Cartes connues</span><span>${owned} / ${CARD_IDS.length}</span></div>
      <h3>Machines croisées : ${seen} / ${ENEMY_IDS.length}</h3>${foes}${seen < ENEMY_IDS.length ? `<p>${ENEMY_IDS.length - seen} machine${ENEMY_IDS.length - seen > 1 ? 's' : ''} encore inconnue${ENEMY_IDS.length - seen > 1 ? 's' : ''}. Elles tombent plus loin, plus tard.</p>` : '<p class="gold">Tu les as toutes vues tomber.</p>'}`, {}, { cam: 'etagere' });
  }

  // ------------------------------------------------------------------ secrets
  secrets() {
    const s = this.save;
    const rows = SECRETS.map((x) => {
      const st = s.secrets[x.id] || 0; const avail = x.cond(s); const pay = x.price.noyaux || 0;
      const payable = s.noyaux >= pay;
      const label = st >= 2 ? 'Revoir' : avail ? (pay ? 'Ouvrir · ' + cost(0, pay) : 'Regarder de près') : 'Rien à faire… encore';
      return `<div class="secret"><div><h4 class="${st >= 2 ? 'gold' : avail ? '' : 'cold'}">${st >= 2 || avail ? x.name : '· · ·'}</h4><p>${st >= 2 ? 'Tu sais ce qu\'il y a là.' : x.hint}</p></div>
        <button class="btn petit ${avail && st < 2 && payable ? 'or' : ''}" ${avail || st >= 2 ? '' : 'disabled'} data-a="open" data-v="${x.id}">${label}</button></div>`;
    }).join('');
    const found = SECRETS.filter((x) => (s.secrets[x.id] || 0) >= 2).length;
    this.panel('Fouiller la cabane', `<p class="quote">« Fouille. Je n'ai rien à cacher. Presque rien. »</p>${rows}<p>${found} secret${found > 1 ? 's' : ''} trouvé${found > 1 ? 's' : ''} sur ${SECRETS.length}.</p>`, {
      open: (id) => this.openSecret(id),
    }, { cam: 'large' });
  }
  openSecret(id) {
    const s = this.save; const x = SECRET_BY_ID[id]; const st = s.secrets[id] || 0; const g = this.g;
    const firstTime = st < 2;
    if (firstTime) {
      if (!x.cond(s)) return;
      if (s.noyaux < (x.price.noyaux || 0)) { this.ui.toast('Il te faut ' + x.price.noyaux + ' noyaux.'); g.audio.sfx('ui_error'); return; }
      s.noyaux -= x.price.noyaux || 0;
      s.secrets[id] = 2;
      if (x.reward.card) { s.collection[x.reward.card] = s.collection[x.reward.card] || 1; }
      if (x.reward.ferraille) s.ferraille += x.reward.ferraille;
      if (x.reward.noyaux) s.noyaux += x.reward.noyaux;
      g.persist();
    }
    g.setCam(x.spot, false, 1.4);
    g.cabin.setSecret(id, 2);
    g.audio.sfx(id === 'radio' ? 'radio_static' : id === 'trappe' ? 'door_creak' : 'secret');
    if (id === 'masque') { g.setCam('hote', false, 1.2); g.cabin.host.reveal(1); g.cabin.host.setMood('grave'); }
    const rw = x.reward;
    setTimeout(() => {
      this.ui.screen(`<div class="panel" style="margin-top:auto"><h2>${x.name}</h2><div class="lore">${x.lore}</div>
        ${firstTime ? `<h3>Tu trouves</h3><div class="cards-row">${rw.card ? cardHTML(rw.card, { big: true }) : ''}</div><p class="gold" style="text-align:center">${rw.card ? CARDS[rw.card].name + ' rejoint ta collection (' + RARE_NAMES[CARDS[rw.card].rare].toLowerCase() + ').' : ''}${rw.ferraille ? ' +' + rw.ferraille + ' de ferraille.' : ''}${rw.noyaux ? ' +' + rw.noyaux + ' noyau.' : ''}</p>` : ''}
        <div class="row"><button class="btn or" data-a="ok">Refermer</button></div></div>`, { ok: () => { if (id === 'masque') g.cabin.host.reveal(0); this.secrets(); } }, '');
      if (firstTime) g.audio.sfx('reward');
    }, 1100);
    this.ui.closeScreen();
  }

  // ------------------------------------------------------------------ fin
  async ending() {
    const g = this.g, s = this.save;
    s.ending = true; g.persist();
    this.ui.closeScreen();
    g.audio.music('ending');
    g.setCam('hote', false, 0.8);
    g.cabin.host.setMood('grave'); g.cabin.host.reveal(1);
    await new Promise((r) => setTimeout(r, 1500));
    await this.ui.say(ENDING.slice(0, 4), { block: true, who: false });
    g.cabin.host.eyes(0);
    g.setCam('porte', false, 0.6);
    await this.ui.say(ENDING.slice(4), { block: true, who: false });
    g.cabin.host.visible(false);
    this.ui.screen(`<div class="panel"><h2>Fin de la veillée</h2><p class="quote">Tu tiens la maquette, maintenant.</p>
      <p>${s.stats.runs} veillée${s.stats.runs > 1 ? 's' : ''} · ${s.stats.extracted} retour${s.stats.extracted > 1 ? 's' : ''} vivant${s.stats.extracted > 1 ? 's' : ''} · ${s.stats.kills} machine${s.stats.kills > 1 ? 's' : ''} détruite${s.stats.kills > 1 ? 's' : ''} · ${s.stats.totalFerraille} de ferraille rapportée.</p>
      <p>Le Cratère reste ouvert : les machines, elles, ne savent pas que c'est fini. ${(() => { const n = SECRETS.filter((x) => (s.secrets[x.id] || 0) < 2).length; return n ? 'La cabane garde encore ' + n + ' secret' + (n > 1 ? 's' : '') + '.' : 'La cabane n\'a plus de secret pour toi.'; })()}</p>
      <div class="row"><button class="btn or" data-a="ok">Rester à la table</button></div></div>`, { ok: () => { g.cabin.host.visible(true); g.cabin.host.reveal(0); g.cabin.host.eyes(1); this.open(); } }, 'dim');
  }

  // ------------------------------------------------------------------ réglages
  options(onBack, inRun = false) {
    const g = this.g, o = this.save.options;
    const sl = (k, label, min = 0, max = 1, step = 0.05) => `<div class="opt"><label for="o-${k}">${label}</label><input id="o-${k}" type="range" min="${min}" max="${max}" step="${step}" value="${o[k]}" data-in="set" data-k="${k}"></div>`;
    const seg = (k, label, vals) => `<div class="opt"><span>${label}</span><div class="seg">${vals.map(([v, n]) => `<button class="${String(o[k]) === String(v) ? 'on' : ''}" data-a="seg" data-v="${k}:${v}">${n}</button>`).join('')}</div></div>`;
    const html = `<div class="panel"><button class="btn petit back close" data-a="back">← Retour</button><h2>Réglages</h2>
      <h3>Son</h3>${sl('master', 'Volume général')}${sl('music', 'Musique')}${sl('sfx', 'Bruitages')}
      <h3>Image</h3>${sl('crt', 'Effet de vieux téléviseur')}${sl('dither', 'Tramage des couleurs')}
      ${seg('res', 'Finesse de l\'image', [[220, 'Brute'], [300, 'PSX'], [400, 'Fine'], [540, 'Nette']])}
      ${sl('shake', 'Secousses de l\'écran', 0, 1.5, 0.1)}
      <h3>Jeu</h3>${seg('speed', 'Vitesse des vagues', [[1, 'Normale'], [2, 'Double']])}
      <div class="opt"><span>Plein écran</span><button class="btn petit" data-a="fs">Basculer</button></div>
      ${inRun ? '' : '<div class="opt"><span>Effacer la sauvegarde</span><button class="btn petit rouge" data-a="reset">Tout oublier</button></div>'}
      <p class="kbd">Clavier : 1–8 choisir une carte · Espace sonner la cloche · A attiser · F vitesse · P piocher · Échap pause · clic droit : lâcher la carte.</p></div>`;
    const bind = {
      back: () => { g.persist(); onBack(); },
      set: (v, el) => { o[el.dataset.k] = Number(v); g.applyOptions(); if (el.dataset.k === 'sfx') g.audio.sfx('loot'); clearTimeout(this._saveT); this._saveT = setTimeout(() => g.persist(), 250); },
      seg: (v) => { const [k, val] = v.split(':'); o[k] = Number(val); if (k === 'speed') g.speed = o[k]; g.applyOptions(); g.persist(); this.options(onBack, inRun); },
      fs: () => { const d = document; if (d.fullscreenElement) d.exitFullscreen(); else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().catch(() => {}); },
      reset: (v, b) => { if (b.dataset.sure) { g.save = resetSave(); g.persist(); g.applyOptions(); this.ui.toast('Tout est oublié.'); g.title(); } else { b.dataset.sure = '1'; b.textContent = 'Sûr ? Touche encore'; } },
    };
    if (inRun) this.ui.modal(html, bind); else this.ui.screen(html, bind, 'dim');
  }
  credits(onBack) {
    this.ui.screen(`<div class="panel"><button class="btn petit back close" data-a="back">← Retour</button><h2>Crédits</h2>
      <p>Cire &amp; Ferraille — un jeu fabriqué en une nuit.</p>
      <p>Moteur : three.js (MIT). Polices : Jersey 10, VT323, Jacquard 12 (SIL Open Font License).</p>
      <p>Modèles, textures, sons et musique : entièrement procéduraux, générés par le code du jeu.</p>
      <p>Fond de l'écran-titre : fabriqué avec le labo « Fonds d'accueil ».</p><p>Détails dans CREDITS.md.</p></div>`, { back: onBack }, 'dim');
  }
}
