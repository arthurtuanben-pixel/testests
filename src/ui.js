// Interface HTML : HUD, main de cartes, dialogues, panneaux.
import { CARDS, TYPE_NAMES, TAG_NAMES, TAG_HELP, RARE_NAMES, levelMul } from './data/cards.js';
import { ENEMIES } from './data/enemies.js';
import { thumb } from './models.js';

const $ = (id) => document.getElementById(id);
export const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function cardHTML(id, { level = 1, big = false, cls = '' } = {}) {
  const c = CARDS[id];
  if (!c) return '<div class="card"></div>';
  return `<div class="card t-${c.type} r${c.rare} ${big ? 'big' : ''} ${c.name.length > 13 ? 'long' : ''} ${cls}" data-id="${id}">
    <div class="cost">${c.cost}</div>${level > 1 ? '<div class="lvl">★</div>' : ''}
    <div class="name">${esc(c.name)}</div>
    <div class="art"><img src="${thumb('c:' + id)}" alt="" draggable="false"></div>
    <div class="type">${TYPE_NAMES[c.type]}</div>
    <div class="kw">${c.tags.slice(0, 2).map((t) => TAG_NAMES[t] || t).join(' · ')}</div>
    <div class="txt">${esc(c.text)}</div>
  </div>`;
}

/** Les chiffres passent en police pixel : ceux de la gothique se lisent mal. */
export const gd = (t) => esc(t).replace(/\d+/g, '<span class="n">$&</span>');

export function cardStats(id, level = 1) {
  const c = CARDS[id]; const m = levelMul(level); const out = [];
  const n = (v) => (Math.round(v * 10) / 10).toString().replace('.', ',');
  if (c.dmg) out.push(`Dégâts <b>${n(c.dmg * m)}</b>`);
  if (c.rate && c.type !== 'rituel') out.push(`Cadence <b>${n(c.rate)}/s</b>`);
  if (c.range) out.push(`Portée <b>${n(c.range)}</b>`);
  if (c.splash) out.push(`Zone <b>${n(c.splash)}</b>`);
  if (c.hp) out.push(`Vie <b>${Math.round(c.hp * m)}</b>`);
  if (c.block) out.push(`Bloque <b>${c.block}</b>`);
  if (c.uses && c.uses < 900) out.push(`Usages <b>${c.uses}</b>`);
  if (c.type === 'tourelle' && c.rate) out.push(c.air ? 'Sol + air' : '<span class="danger">Sol seulement</span>');
  return out;
}

export class UI {
  constructor(hooks) {
    this.k = hooks;
    this.el = { hud: $('hud'), wave: $('wavebox'), dlg: $('dialogue'), detail: $('detail'), actions: $('actions'), hand: $('hand'), fl: $('floaters'), banner: $('banner'), screen: $('screen'), modal: $('modal'), toast: $('toast') };
    this.sel = -1; this.handIds = []; this.drag = null; this.tipEl = null; this.dlgToken = 0;
    this._hudKey = '';
    document.addEventListener('pointerover', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) this._tip(t); else this._tip(null); });
    document.addEventListener('pointerdown', (e) => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) this._tip(t); else this._tip(null); }, true);
    addEventListener('pointermove', (e) => this._dragMove(e));
    addEventListener('pointerup', (e) => this._dragEnd(e, false));
    addEventListener('pointercancel', (e) => this._dragEnd(e, true));
    // clic sur un bouton : petit son
    document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('.btn, .zone, .pill.btnlike, .seg button'); if (b && !b.disabled) this.k.audio.sfx(b.classList.contains('back') ? 'ui_back' : 'ui_click'); });
    document.addEventListener('pointerover', (e) => { const b = e.target.closest && e.target.closest('.btn, .zone'); if (b && b !== this._hov) { this._hov = b; this.k.audio.sfx('ui_hover'); } if (!b) this._hov = null; });
  }
  show(...names) { for (const n of names) this.el[n].classList.remove('hidden'); }
  hide(...names) { for (const n of names) this.el[n].classList.add('hidden'); }

  _tip(t) {
    if (this.tipEl) { this.tipEl.remove(); this.tipEl = null; }
    if (!t) return;
    const tip = h(`<div class="tip">${t.dataset.tip}</div>`);
    document.body.appendChild(tip);
    const r = t.getBoundingClientRect(); const w = tip.offsetWidth, hh = tip.offsetHeight;
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + 6;
    if (y + hh > innerHeight - 4) y = r.top - hh - 6;
    tip.style.left = Math.max(4, Math.min(innerWidth - w - 4, x)) + 'px'; tip.style.top = Math.max(4, y) + 'px';
    this.tipEl = tip;
    clearTimeout(this._tipT); this._tipT = setTimeout(() => this._tip(null), 4000);
  }

  // ------------------------------------------------------------------ HUD
  setHud(s) {
    const key = JSON.stringify(s);
    if (key === this._hudKey) return;
    const prev = this._hud || {}; this._hud = s; this._hudKey = key;
    let fl = '';
    if (s.flameMax > 6 || (innerWidth < 520 && s.flameMax > 5)) fl = `<i class="ico flamme"></i>${s.flame}<small>/${s.flameMax}</small>`;
    else for (let i = 0; i < s.flameMax; i++) fl += `<i class="ico flamme ${i < s.flame ? '' : 'off'}"></i>`;
    const total = Math.round(s.bag * s.mult);
    this.el.hud.innerHTML = `
      <div class="hud-g">
        <div class="pill flammes ${s.flame <= 1 ? 'low' : ''}" id="p-flame" data-tip="<b>Flamme</b>Ta vie. Chaque machine qui atteint la cabane en souffle une. À zéro, tout ce que tu portes est perdu.">${fl}</div>
        <div class="pill" id="p-braise" data-tip="<b>Braises</b>Elles paient tes cartes. Tu en reçois à chaque vague."><i class="ico braise"></i>${s.braise}</div>
      </div>
      <div class="hud-g" style="justify-content:center">
        <div class="pill" data-tip="<b>Vague</b>${esc(s.zoneName)}. Tiens jusqu'à la dernière vague pour tout emporter."><span class="wideonly">Vague&nbsp;</span><span class="narrow">V&nbsp;</span>${Math.min(s.wave + 1, s.waves)}<small>/${s.waves}</small></div>
      </div>
      <div class="hud-g" style="justify-content:flex-end">
        <div class="pill" id="p-bag" data-tip="<b>Ton sac</b>${s.bag} de ferraille ramassée × ${s.mult.toFixed(2).replace('.', ',')} si tu repars vivant.${s.noyaux ? '<br>' + s.noyaux + ' noyau(x).' : ''}${s.cards ? '<br>' + s.cards + ' carte(s) trouvée(s).' : ''}<br>Si la flamme meurt, le Cirier garde tout."><i class="ico fer"></i>${total}<small class="wideonly">×${s.mult.toFixed(2).replace('.', ',')}</small>${s.noyaux ? `<i class="ico noyau" style="margin-left:6px"></i>${s.noyaux}` : ''}</div>
        <div class="pill btnlike" id="p-speed" data-act="speed">${s.speed === 2 ? '▶▶' : s.speed === 0 ? '❚❚' : '▶'}</div>
        <div class="pill btnlike" id="p-menu" data-act="menu">☰</div>
      </div>`;
    if (prev.braise !== undefined && prev.braise !== s.braise) this._bump('p-braise');
    if (prev.bag !== undefined && prev.bag !== s.bag) this._bump('p-bag');
    if (prev.flame !== undefined && prev.flame !== s.flame) this._bump('p-flame');
    this.el.hud.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => this.k.onAct(b.dataset.act); });
  }
  _bump(id) { const e = $(id); if (e) { e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); } }
  rect(id) { const e = $(id); return e ? e.getBoundingClientRect() : null; }

  setWaveBox(summary, title, seen, extra = '') {
    if (!summary) { if (this._waveKey !== 'off') { this._waveKey = 'off'; this.hide('wave'); } return; }
    const key = title + '|' + summary.map((f) => f.type + f.count).join(',') + '|' + extra;
    if (key === this._waveKey) return;
    this._waveKey = key;
    this.show('wave');
    this.el.wave.innerHTML = `<h4>${esc(title)}</h4><div class="foes">${summary.map((f) => {
      const d = ENEMIES[f.type];
      return `<div class="foe ${d.boss ? 'boss' : ''} ${seen && !seen[f.type] ? 'new' : ''}" data-tip="<b>${esc(d.name)}</b>${esc(d.text)}"><img src="${thumb('e:' + f.type)}" alt="${esc(d.name)}">${f.count > 1 ? `<b>${f.count}</b>` : ''}</div>`;
    }).join('')}</div>${extra}`;
  }
  setRelics(list, show) {
    let el = document.getElementById('relics');
    if (!el) { el = h('<div id="relics"></div>'); $('ui').appendChild(el); }
    const key = (show ? '1' : '0') + list.map((b) => b.id).join(',');
    if (key === this._relKey) return;
    this._relKey = key;
    el.classList.toggle('hidden', !show || !list.length);
    el.innerHTML = list.map((b) => `<div class="relic-i" data-tip="<b>${esc(b.name)}</b>${esc(b.text)}"><img src="${thumb(b.icon)}" alt="${esc(b.name)}"></div>`).join('');
  }
  /** Barre de vie du maître de zone, sous le compteur de vague. */
  setBoss(name, frac, shield) {
    let el = document.getElementById('bossbar');
    if (!name) { if (el) el.classList.add('hidden'); this._bossKey = ''; return; }
    if (!el) { el = h('<div id="bossbar"><b></b><div class="bar"><i></i></div></div>'); $('ui').appendChild(el); }
    const key = name + '|' + Math.round(frac * 200) + '|' + (shield ? 1 : 0);
    if (key === this._bossKey) return;
    this._bossKey = key;
    el.classList.remove('hidden'); el.classList.toggle('shield', !!shield);
    el.firstChild.textContent = name + (shield ? ' · égide levée' : '');
    el.querySelector('i').style.width = Math.max(0, Math.min(100, frac * 100)) + '%';
  }
  setActions(list, left = false) {
    // list : [{id, label, sub, cls, disabled}]
    const a = this.el.actions;
    a.classList.toggle('left', left);
    const key = JSON.stringify(list);
    if (key === this._actKey) return;
    this._actKey = key;
    a.innerHTML = list.map((b) => `<button class="btn ${b.cls || ''}" id="${b.id}" ${b.disabled ? 'disabled' : ''}>${b.label}${b.sub ? `<span class="sub">${b.sub}</span>` : ''}</button>`).join('');
    a.querySelectorAll('button').forEach((b) => { b.onclick = () => this.k.onAct(b.id); });
    this.el.actions.classList.toggle('hidden', !list.length);
  }

  // ------------------------------------------------------------------ main
  setHand(hand, braise, levels = {}, fresh = -1) {
    const el = this.el.hand;
    if (this.drag) return; // ne reconstruis pas la main pendant qu'on tient une carte
    const key = hand.join(',') + '|' + braise + '|' + this.sel;
    if (key === this._handKey) return;
    this._handKey = key; this.handIds = [...hand];
    el.innerHTML = hand.map((id, i) => cardHTML(id, { level: levels[id] || 1, cls: (CARDS[id].cost > braise ? 'cant ' : '') + (i === this.sel ? 'sel ' : '') + (i >= fresh && fresh >= 0 ? 'in' : '') })).join('');
    this._layoutHand();
    [...el.children].forEach((c, i) => this._bindCard(c, i));
  }
  _layoutHand() {
    const el = this.el.hand; const n = el.children.length; if (!n) return;
    const cw = el.children[0].offsetWidth || 96;
    const avail = Math.min(innerWidth - (innerWidth < 520 ? 52 : 16), 900);
    const ov = n > 1 ? Math.max(-10, (n * cw - avail) / (n - 1)) : 0;
    [...el.children].forEach((c, i) => {
      const k = i - (n - 1) / 2;
      c.style.setProperty('--ov', ov + 'px');
      c.style.setProperty('--rot', (k * (innerWidth < 520 ? (n > 5 ? 1 : 2) : n > 5 ? 2.2 : 3)).toFixed(1) + 'deg');
      if (!c.classList.contains('sel')) c.style.setProperty('--dy', Math.abs(k) * Math.abs(k) * 1.6 + 'px'); else c.style.removeProperty('--dy');
      c.style.zIndex = c.classList.contains('sel') ? 30 : 10 + i;
    });
  }
  relayout() { this._handKey = ''; this._layoutHand(); }
  _bindCard(c, i) {
    c.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || this.drag) return;
      e.preventDefault();
      this.drag = { i, x: e.clientX, y: e.clientY, moved: false, id: this.handIds[i], pid: e.pointerId, el: c, ghost: null };
    });
    c.addEventListener('pointerenter', () => { if (!this.drag && this.sel < 0 && matchMedia('(hover: hover)').matches) this.k.onCardHover(i); });
    c.addEventListener('pointerleave', () => { if (!this.drag && this.sel < 0) this.k.onCardHover(-1); });
  }
  _dragMove(e) {
    const d = this.drag; if (!d || e.pointerId !== d.pid) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) {
      d.moved = true; d.el.classList.add('drag');
      const g = d.el.cloneNode(true); g.id = 'ghost'; g.className = d.el.className.replace('drag', '').replace('sel', ''); g.style.cssText = '';
      document.body.appendChild(g); d.ghost = g;
      this.k.onDragStart(d.i);
    }
    if (d.moved) { d.ghost.style.left = e.clientX + 'px'; d.ghost.style.top = e.clientY + 'px'; const over = this.k.onDragMove(d.i, e.clientX, e.clientY); d.ghost.style.opacity = over ? '0.4' : '0.92'; }
  }
  _dragEnd(e, cancel) {
    const d = this.drag; if (!d || e.pointerId !== d.pid) return;
    this.drag = null; d.el.classList.remove('drag');
    this.clearGhost();
    this._handKey = '';
    if (d.moved) this.k.onDrop(d.i, e.clientX, e.clientY, cancel); else if (!cancel) this.k.onCardTap(d.i);
  }
  clearGhost() { document.querySelectorAll('#ghost').forEach((g) => g.remove()); if (this.drag) { this.drag.el.classList.remove('drag'); this.drag = null; } }
  select(i) { this.sel = i; this._handKey = ''; }

  // ------------------------------------------------------------------ détail
  detailCard(id, level, extra = '') {
    const c = CARDS[id];
    this.el.detail.innerHTML = `<h3>${esc(c.name)}${level > 1 ? ' ★' : ''}</h3><div class="meta">${TYPE_NAMES[c.type]} · ${RARE_NAMES[c.rare]} · coût ${c.cost}</div>
      <p>${esc(c.text)}</p><div class="stats">${cardStats(id, level).map((s) => `<span>${s}</span>`).join('')}</div>
      ${c.tags.length ? `<div class="tags">${c.tags.map((t) => `<span>${TAG_NAMES[t] || t}</span>`).join('')}</div><p class="taghelp">${c.tags.map((t) => TAG_HELP[t] || '').filter(Boolean).join('<br>')}</p>` : ''}${extra}`;
    this.show('detail'); this._bindDetail();
  }
  detailUnit(u, refund) {
    const c = u.def; const lines = [];
    if (u.kind === 'creature') lines.push(`Vie <b>${Math.max(0, Math.ceil(u.hp))}/${u.maxHp}</b>`);
    if (u.kind === 'piege' && u.usesMax < 900) lines.push(`Usages <b>${u.uses}/${u.usesMax}</b>`);
    if (u.rangeAdd) lines.push('<span class="ok">Portée +' + u.rangeAdd.toString().replace('.', ',') + '</span>');
    if (u.rateMul > 1) lines.push('<span class="ok">Cadence +' + Math.round((u.rateMul - 1) * 100) + ' %</span>');
    if (u.chainAdd) lines.push('<span class="ok">+' + u.chainAdd + ' sauts</span>');
    if (u.pack) lines.push('<span class="ok">Meute +' + u.pack * 35 + ' %</span>');
    if (u.disabled > 0) lines.push('<span class="danger">Hors service</span>');
    this.el.detail.innerHTML = `<h3>${esc(c.name)}${u.lvl > 1 ? ' ★' : ''}</h3><div class="meta">${TYPE_NAMES[c.type]} posé${c.type === 'tourelle' || c.type === 'creature' ? 'e' : ''}</div>
      <p>${esc(c.text)}</p><div class="stats">${[...cardStats(u.id, u.lvl), ...lines].map((s) => `<span>${s}</span>`).join('')}</div>
      <div class="row"><button class="btn rouge petit" data-act="sacrifice">Sacrifier <span class="sub">+${refund} braise${refund > 1 ? 's' : ''}</span></button><button class="btn petit back" data-act="close-detail">Fermer</button></div>`;
    this.show('detail'); this._bindDetail();
  }
  _bindDetail() { this.el.detail.querySelectorAll('[data-act]').forEach((b) => { b.onclick = () => this.k.onAct(b.dataset.act); }); }
  hideDetail() { this.hide('detail'); }

  // ------------------------------------------------------------------ dialogue
  /** Affiche des répliques. opts : { block (clic pour continuer), hold (ms pour les répliques libres), who } → Promise */
  say(lines, opts = {}) {
    if (typeof lines === 'string') lines = [lines];
    const token = ++this.dlgToken; const el = this.el.dlg; const block = !!opts.block;
    this.show('dlg'); el.classList.toggle('block', block); el.classList.toggle('bark', !block && !!opts.bark);
    this.k.onTalk && this.k.onTalk(true);
    return new Promise((resolve) => {
      let li = 0;
      const next = () => {
        if (token !== this.dlgToken) { resolve(false); return; }
        if (li >= lines.length) { this.hide('dlg'); el.onclick = null; this.k.onTalk && this.k.onTalk(false); resolve(true); return; }
        const text = lines[li++]; let ci = 0; let done = false;
        el.innerHTML = `${opts.who === false ? '' : '<div class="who">Le Cirier</div>'}<span class="line"></span>${block ? '<span class="next">▼ touche pour continuer</span>' : ''}`;
        const span = el.querySelector('.line'); const nx = el.querySelector('.next'); if (nx) nx.style.visibility = 'hidden';
        const finish = () => { done = true; span.textContent = text; if (nx) nx.style.visibility = 'visible'; this.k.onTalk && this.k.onTalk(false); if (!block) setTimeout(next, opts.hold ?? Math.max(1500, text.length * 55)); };
        const tick = () => {
          if (token !== this.dlgToken) return;
          if (done) return;
          ci += 1; span.textContent = text.slice(0, ci);
          const ch = text[ci - 1];
          if (ch && ch !== ' ' && ci % 2 === 0) this.k.audio.voice(ch.charCodeAt(0));
          if (ci >= text.length) finish(); else setTimeout(tick, /[.,!?…]/.test(ch) ? 190 : 26);
        };
        this.k.onTalk && this.k.onTalk(true);
        tick();
        if (block) el.onclick = () => { if (!done) finish(); else { this.k.audio.sfx('ui_click', { vol: 0.5 }); next(); } };
      };
      next();
    });
  }
  hush() { this.dlgToken++; this.hide('dlg'); this.k.onTalk && this.k.onTalk(false); }
  get talking() { return !this.el.dlg.classList.contains('hidden'); }

  banner(title, sub = '', cls = '') {
    const b = this.el.banner; b.className = cls; b.innerHTML = `<h2>${gd(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}`;
    void b.offsetWidth; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    clearTimeout(this._banT); this._banT = setTimeout(() => b.classList.add('hidden'), 2600);
  }
  toast(text, ms = 2400) { const t = this.el.toast; t.style.animationDuration = ms + 'ms'; t.textContent = text; t.classList.toggle('top', this.modalOpen); t.classList.remove('hidden'); t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; clearTimeout(this._toT); this._toT = setTimeout(() => t.classList.add('hidden'), ms); }
  floater(x, y, text, cls = '') {
    if (this.el.fl.childElementCount > 26) return;
    const f = h(`<div class="fl ${cls}" style="left:${x | 0}px;top:${y | 0}px">${esc(text)}</div>`);
    this.el.fl.appendChild(f); setTimeout(() => f.remove(), 900);
  }
  pointer(x, y) {
    if (x === null || x === undefined) { if (this._ptr) { this._ptr.remove(); this._ptr = null; } return; }
    if (!this._ptr) { this._ptr = h('<div class="pointer"></div>'); $('ui').appendChild(this._ptr); }
    this._ptr.style.left = x + 'px'; this._ptr.style.top = y + 'px';
  }

  // ------------------------------------------------------------------ modales / écrans
  modal(html, bind, cls = '') { const m = this.el.modal; m.className = cls; m.innerHTML = html; this.el.toast.classList.add('hidden'); this._bind(m, bind); return m; }
  closeModal() { this.el.modal.className = 'hidden'; this.el.modal.innerHTML = ''; }
  screen(html, bind, cls = '') { const s = this.el.screen; s.className = cls; s.innerHTML = html; this._bind(s, bind); return s; }
  closeScreen() { this.el.screen.className = 'hidden'; this.el.screen.innerHTML = ''; }
  _bind(root, bind) {
    if (!bind) return;
    root.querySelectorAll('[data-a]').forEach((b) => {
      b.addEventListener('click', (e) => { if (b.disabled) return; const fn = bind[b.dataset.a]; if (fn) fn(b.dataset.v, b, e); });
    });
    root.querySelectorAll('[data-in]').forEach((b) => { b.addEventListener('input', () => { const fn = bind[b.dataset.in]; if (fn) fn(b.value, b); }); });
  }
  get modalOpen() { return !this.el.modal.classList.contains('hidden'); }
}
