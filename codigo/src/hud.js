// Interface durante o jogo: mira, vida, munição, radar, objetivos, avisos e marcadores.
import * as THREE from 'three';
import { settings, keyName } from './settings.js';
import { TEAMS, GEAR } from './config.js';

const el = (tag, cls, parent, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  if (parent) parent.appendChild(e);
  return e;
};
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const WEAPON_TAGS = { faca: 'FACA', frag: 'GRANADA', queda: 'QUEDA' };
const _v = new THREE.Vector3();

export class HUD {
  constructor(game, root) {
    this.game = game;
    const h = (this.root = el('div', 'hud', root));
    h.hidden = true;

    this.vignette = el('div', 'vignette', h);
    this.flashEl = el('div', 'flashbang', h);
    this.scope = el('div', 'scope', h, '<div class="scope-ring"><i class="v"></i><i class="h"></i><b></b></div>');
    this.dirLayer = el('div', 'dirlayer', h);
    this.world = el('div', 'worldlayer', h);

    this.cross = el('div', 'crosshair', h, '<i class="t"></i><i class="b"></i><i class="l"></i><i class="r"></i><b></b>');
    this.hit = el('div', 'hitmarker', h, '<i></i><i></i><i></i><i></i>');

    const tl = el('div', 'tl', h);
    this.radar = el('canvas', 'radar', tl); this.radar.width = this.radar.height = 190;
    this.objBox = el('div', 'objectives', tl);

    this.top = el('div', 'topbar', h);
    this.killfeed = el('div', 'killfeed', h);

    const bl = el('div', 'vitals', h);
    this.hpBox = el('div', 'vital hp', bl, '<span>VIDA</span><strong></strong><div class="bar"><i></i></div>');
    this.armorBox = el('div', 'vital armor', bl, '<span>COLETE</span><strong></strong><div class="bar"><i></i></div>');
    this.moneyEl = el('div', 'money', bl);

    const br = el('div', 'arsenal', h);
    this.gearEl = el('div', 'gear', br);
    this.slotsEl = el('div', 'slots', br);
    this.ammoEl = el('div', 'ammo', br, '<strong></strong><span></span>');
    this.weaponName = el('div', 'weapon-name', br);

    this.bannerEl = el('div', 'banner', h, '<h2></h2><p></p>');
    this.toastEl = el('div', 'toast', h);
    this.promptEl = el('div', 'prompt', h);
    this.progressEl = el('div', 'progress', h, '<span></span><div><i></i></div>');
    this.coverEl = el('div', 'cover', h, 'EM COBERTURA · mire para espiar');
    this.bossEl = el('div', 'boss', h, '<span></span><div><i></i></div>');
    this.reloadEl = el('div', 'reload-hint', h);
    this.fpsEl = el('div', 'fps', h);

    this.letter = el('div', 'letterbox', root, '<div class="lb top"><span></span></div><div class="lb bottom"><em>[Espaço] pular cena</em></div>');
    this.sub = el('div', 'subtitle', root, '<b></b><span></span>');
    this.fadeEl = el('div', 'fade', root);

    this.reset();
  }

  reset() {
    this.bannerT = 0; this.toastT = 0; this.subT = 0; this.hitT = 0; this.damage = 0; this.dirs = []; this.numbers = []; this.markerEls = [];
    this.hit.className = 'hitmarker';
    this.killfeed.innerHTML = ''; this.dirLayer.innerHTML = ''; this.world.innerHTML = ''; this.tags = new Map();
    this.cache = {};
    this.bannerEl.classList.remove('on'); this.toastEl.classList.remove('on'); this.sub.classList.remove('on');
    this.letter.classList.remove('on'); this.fadeEl.classList.remove('on');
    this.flashEl.style.opacity = 0; this.vignette.style.opacity = 0; this.scope.style.opacity = 0;
    this.radarT = 0;
  }

  show(v) { this.root.hidden = !v; }

  set(node, key, value) {
    if (this.cache[key] !== value) { this.cache[key] = value; node.innerHTML = value; }
  }

  keys(text) { return text.replace(/\[(\w+)\]/g, (m, a) => (settings.binds[a] ? `[${keyName(settings.binds[a])}]` : m)); }

  banner(title, sub = '', time = 2.5, kind = '') {
    this.bannerEl.querySelector('h2').textContent = title;
    this.bannerEl.querySelector('p').textContent = sub;
    this.bannerEl.className = 'banner on ' + kind;
    this.bannerT = time;
  }

  toast(text, time = 3) { this.toastEl.textContent = this.keys(text); this.toastEl.classList.add('on'); this.toastT = time; }

  subtitle(name, text, time = 3, color = '#fff') {
    if (!name) { this.sub.classList.remove('on'); this.subT = 0; return; }
    const b = this.sub.querySelector('b'); b.textContent = name; b.style.color = color;
    this.sub.querySelector('span').textContent = text;
    this.sub.classList.add('on'); this.subT = time;
  }

  letterbox(on, title = '') { this.letter.classList.toggle('on', on); this.letter.querySelector('span').textContent = title; }
  fade(on) { this.fadeEl.classList.toggle('on', on); }

  hitmarker(head, kill) {
    this.hit.className = 'hitmarker on' + (head ? ' head' : '') + (kill ? ' kill' : '');
    this.hitT = kill ? 0.32 : 0.16;
  }

  damaged(amount, from) {
    this.damage = Math.min(1, this.damage + amount / 55 + 0.15);
    if (!from) return;
    const d = el('div', 'dir', this.dirLayer);
    this.dirs.push({ el: d, from: from.clone(), t: 1.4 });
    if (this.dirs.length > 5) this.dirs.shift().el.remove();
  }

  damageNumber(point, value, head) {
    const d = el('div', 'dmgnum' + (head ? ' head' : ''), this.world, String(value));
    this.numbers.push({ el: d, pos: point.clone(), t: 0.9 });
  }

  kill(killer, victim, weapon, head) {
    const g = this.game, me = g.player && g.player.actor;
    const name = (a) => (a ? `<b style="color:${TEAMS[a.team].color}">${esc(a.name)}</b>` : '');
    const w = WEAPON_TAGS[weapon] || (g.weaponName(weapon) || weapon).toUpperCase();
    const row = el('div', 'kf' + (killer === me || victim === me ? ' mine' : ''), this.killfeed, `${name(killer)}<span>${esc(w)}${head ? ' <i title="na cabeça">◎</i>' : ''}</span>${name(victim)}`);
    setTimeout(() => row.remove(), 5000);
    while (this.killfeed.children.length > 5) this.killfeed.firstChild.remove();
  }

  project(pos, camera, w, h) {
    _v.copy(pos).project(camera);
    const behind = _v.z > 1;
    return { x: (_v.x * 0.5 + 0.5) * w, y: (-_v.y * 0.5 + 0.5) * h, behind };
  }

  update(dt) {
    const g = this.game, pl = g.player, mode = g.mode;
    // Elementos que também aparecem fora do HUD (cinemáticas)
    if (this.subT > 0 && (this.subT -= dt) <= 0) this.sub.classList.remove('on');
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.bannerEl.classList.remove('on');
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) this.toastEl.classList.remove('on');
    this.root.classList.toggle('cine', !!g.cinematic);
    if (!pl || !mode || this.root.hidden) return;
    const a = pl.actor, info = mode.hud();
    const W = innerWidth, H = innerHeight;
    const spectating = !a.alive && mode.spec;

    // Mira dinâmica
    const def = a.weapon.def;
    const spread = pl.spread();
    const px = Math.tan(spread) / Math.tan((g.camera.fov * Math.PI) / 360) * (H / 2);
    const gap = Math.min(90, 3 + px);
    this.cross.style.setProperty('--gap', gap.toFixed(1) + 'px');
    const hideCross = !a.alive || g.cinematic || (pl.ads > 0.6 && !def.pellets) || pl.sprintBlend > 0.5 || (def.scope && pl.ads < 0.6) || g.uiOpen;
    this.cross.style.opacity = hideCross ? 0 : 1;
    this.cross.classList.toggle('melee', !!def.melee);
    this.scope.style.opacity = def.scope && pl.ads > 0.85 && a.alive ? 1 : 0;

    if (this.hitT > 0 && (this.hitT -= dt) <= 0) this.hit.className = 'hitmarker';

    // Dano e cegueira
    this.damage = Math.max(0, this.damage - dt * 1.1);
    const low = a.alive && a.hp < 35 ? (35 - a.hp) / 35 * (0.6 + Math.sin(g.time * 5) * 0.15) : 0;
    this.vignette.style.opacity = Math.min(1, this.damage + low + (a.alive ? 0 : 0.5));
    this.flashEl.style.opacity = Math.min(1, a.blind / 1.6);

    for (let i = this.dirs.length - 1; i >= 0; i--) {
      const d = this.dirs[i];
      d.t -= dt;
      if (d.t <= 0) { d.el.remove(); this.dirs.splice(i, 1); continue; }
      const ang = Math.atan2(-(d.from.x - a.pos.x), -(d.from.z - a.pos.z)) - a.yaw;
      d.el.style.transform = `rotate(${(-ang * 180) / Math.PI}deg)`;
      d.el.style.opacity = Math.min(1, d.t);
    }
    for (let i = this.numbers.length - 1; i >= 0; i--) {
      const n = this.numbers[i];
      n.t -= dt; n.pos.y += dt * 0.6;
      if (n.t <= 0) { n.el.remove(); this.numbers.splice(i, 1); continue; }
      const p = this.project(n.pos, g.camera, W, H);
      n.el.style.display = p.behind ? 'none' : '';
      n.el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      n.el.style.opacity = Math.min(1, n.t * 2);
    }

    // Vida e colete
    const hp = Math.ceil(Math.max(0, a.hp));
    this.set(this.hpBox.querySelector('strong'), 'hp', String(hp));
    this.hpBox.querySelector('i').style.width = (hp / a.maxHp) * 100 + '%';
    this.hpBox.classList.toggle('low', hp <= 30);
    this.set(this.armorBox.querySelector('strong'), 'ar', String(Math.ceil(a.armor)) + (a.helmet ? ' <small>+capacete</small>' : ''));
    this.armorBox.querySelector('i').style.width = a.armor + '%';
    this.set(this.moneyEl, 'money', info.buy && mode.type !== undefined ? `$ ${a.money} <small>[${keyName(settings.binds.buy)}] loja</small>` : info.buy ? `<small>[${keyName(settings.binds.buy)}] ${g.modeName === 'training' ? 'armaria' : 'loja'}</small>` : mode.type !== undefined ? `$ ${a.money}` : '');

    // Armas e munição
    const w = a.weapon;
    this.set(this.ammoEl.querySelector('strong'), 'mag', w.def.melee ? '—' : String(w.mag));
    this.set(this.ammoEl.querySelector('span'), 'res', w.def.melee ? '' : '/ ' + (w.reserve > 900 ? '∞' : w.reserve));
    this.ammoEl.classList.toggle('low', !w.def.melee && w.mag <= Math.ceil(w.def.mag * 0.25));
    this.set(this.weaponName, 'wn', esc(w.def.name));
    let slots = '';
    for (const [slot, bind] of [['primary', 'primary'], ['secondary', 'secondary'], ['knife', 'knife']]) {
      const it = a.inv[slot];
      if (it) slots += `<div class="${a.slot === slot ? 'on' : ''}"><kbd>${keyName(settings.binds[bind])}</kbd>${esc(it.def.name)}</div>`;
    }
    this.set(this.slotsEl, 'slots', slots);
    let gear = '';
    for (const k of ['frag', 'flash', 'smoke']) if (a.inv[k] > 0) gear += `<div class="${pl.nadeType === k ? 'on' : ''}">${GEAR[k].name.replace('Granada ', '').replace('de ', '')} ×${a.inv[k]}</div>`;
    if (a.inv.medkit) gear += `<div>Médico ×${a.inv.medkit} <kbd>${keyName(settings.binds.heal)}</kbd></div>`;
    if (a.inv.kit) gear += '<div>Kit desarme</div>';
    if (info.hasBomb) gear += '<div class="bomb">● BOMBA</div>';
    this.set(this.gearEl, 'gear', gear);
    this.reloadEl.textContent = !a.alive || g.cinematic ? '' : a.reloadT > 0 ? 'RECARREGANDO' : !w.def.melee && w.mag === 0 && w.reserve === 0 ? 'SEM MUNIÇÃO' : '';

    // Barra superior
    let top = '';
    if (info.left) {
      const pips = (n, c) => (n === undefined ? '' : `<em>${`<i style="background:${c}"></i>`.repeat(n)}</em>`);
      top = `<div class="team l" style="--c:${info.left.color}"><span>${info.left.label}</span><strong>${info.left.value}</strong>${pips(info.alive?.[0], info.left.color)}</div>
        <div class="clock ${info.urgent ? 'urgent' : ''}">${info.timer}<small>${esc(this.keys(info.sub))}</small></div>
        <div class="team r" style="--c:${info.right.color}"><span>${info.right.label}</span><strong>${info.right.value}</strong>${pips(info.alive?.[1], info.right.color)}</div>`;
      if (info.points) top += `<div class="points">${info.points.map((p) => `<b style="border-color:${p.color};color:${p.color}">${p.name}</b>`).join('')}</div>`;
    } else if (info.timer) top = `<div class="clock ${info.urgent ? 'urgent' : ''}">${info.timer}</div>`;
    this.set(this.top, 'top', top);

    this.set(this.objBox, 'obj', info.objective.length ? `<h4>${info.stepInfo || 'OBJETIVO'}</h4>` + info.objective.map((o) => `<p>${esc(this.keys(o))}</p>`).join('') : '');
    const prompt = spectating || !a.alive ? info.prompt : info.prompt;
    this.set(this.promptEl, 'prompt', prompt && !g.cinematic ? esc(this.keys(prompt)) : '');
    this.progressEl.classList.toggle('on', !!info.progress);
    if (info.progress) {
      this.set(this.progressEl.querySelector('span'), 'pl', esc(info.progress.label));
      this.progressEl.querySelector('i').style.width = Math.min(100, info.progress.p * 100) + '%';
    }
    this.coverEl.classList.toggle('on', pl.inCover && a.alive && pl.ads < 0.5);
    this.bossEl.classList.toggle('on', !!info.boss);
    if (info.boss) {
      this.set(this.bossEl.querySelector('span'), 'boss', info.boss.name);
      this.bossEl.querySelector('i').style.width = Math.max(0, info.boss.p * 100) + '%';
    }

    this.updateMarkers(info.markers || [], W, H);
    this.updateTags(W, H);
    this.radarT -= dt;
    if (this.radarT <= 0) { this.radarT = 0.05; this.drawRadar(info.markers || []); }
  }

  updateMarkers(markers, W, H) {
    const g = this.game, me = g.player.actor;
    while (this.markerEls.length < markers.length) this.markerEls.push(el('div', 'marker', this.world));
    this.markerEls.forEach((m, i) => {
      const mk = markers[i];
      if (!mk || g.cinematic) { m.style.display = 'none'; return; }
      _v.set(mk.pos.x, mk.y ?? 1.6, mk.pos.z);
      const d = Math.hypot(mk.pos.x - me.pos.x, mk.pos.z - me.pos.z);
      const p = this.project(_v, g.camera, W, H);
      let x = p.x, y = p.y;
      if (p.behind) { x = W - x; y = H - 80; }
      x = Math.max(40, Math.min(W - 40, x)); y = Math.max(90, Math.min(H - 150, y));
      m.style.display = '';
      m.className = 'marker' + (mk.small ? ' small' : '');
      m.style.transform = `translate(${x}px, ${y}px)`;
      m.style.color = mk.color;
      const html = `<i></i><b>${esc(mk.label)}</b><span>${d.toFixed(0)} m</span>`;
      if (m._h !== html) { m._h = html; m.innerHTML = html; }
    });
  }

  updateTags(W, H) {
    const g = this.game, me = g.player.actor;
    const seen = new Set();
    for (const a of g.actors) {
      if (a === me || a.team !== me.team || !a.alive || g.cinematic) continue;
      _v.set(a.pos.x, a.pos.y + 2.05 - a.crouchAmt * 0.45, a.pos.z);
      const d = _v.distanceTo(g.camera.position);
      const p = this.project(_v, g.camera, W, H);
      if (p.behind || d > 60) continue;
      let t = this.tags.get(a);
      if (!t) { t = el('div', 'nametag', this.world, esc(a.name)); t.style.color = TEAMS[a.team].color; this.tags.set(a, t); }
      t.style.transform = `translate(${p.x}px, ${p.y}px)`;
      t.style.opacity = d > 25 ? 0.5 : 0.9;
      seen.add(a);
    }
    for (const [a, t] of this.tags) if (!seen.has(a)) { t.remove(); this.tags.delete(a); }
  }

  drawRadar(markers) {
    const g = this.game, me = g.player.actor, c = this.radar.getContext('2d');
    const S = 190, scale = 3.4, R = S / 2;
    c.clearRect(0, 0, S, S);
    c.save();
    c.beginPath(); c.arc(R, R, R - 2, 0, 7); c.clip();
    c.fillStyle = 'rgba(8,12,18,0.72)'; c.fillRect(0, 0, S, S);
    c.translate(R, R); c.rotate(me.yaw); c.scale(scale, scale); c.translate(-me.pos.x, -me.pos.z);
    const d = g.world.data, b = d.bounds;
    c.strokeStyle = 'rgba(160,190,220,0.35)'; c.lineWidth = 0.5; c.strokeRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
    c.fillStyle = 'rgba(140,165,195,0.32)';
    for (const [x0, z0, x1, z1] of d.mapRects) c.fillRect(x0, z0, x1 - x0, z1 - z0);
    c.fillStyle = 'rgba(140,165,195,0.2)';
    for (const bx of g.world.physics.boxes) if (bx.y1 > 1 && bx.x1 - bx.x0 < 9 && bx.z1 - bx.z0 < 9 && bx.x1 - bx.x0 > 0.8 && bx.z1 - bx.z0 > 0.8) c.fillRect(bx.x0, bx.z0, bx.x1 - bx.x0, bx.z1 - bx.z0);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const m of markers) {
      c.save(); c.translate(m.pos.x, m.pos.z); c.rotate(-me.yaw);
      c.fillStyle = m.color; c.font = 'bold 4.6px sans-serif'; c.fillText(m.label.length > 3 ? '◆' : m.label, 0, 0); c.restore();
    }
    for (const a of g.actors) {
      if (a === me || !a.alive) continue;
      const ally = a.team === me.team;
      // Inimigos só aparecem quando vistos pela equipe ou ao atirar.
      if (!ally) {
        const spotted = g.time - a.lastShot < 1.2 && a.pos.distanceTo(me.pos) < 40 || g.actors.some((o) => o.team === me.team && o.brain && o.brain.visible && o.brain.target === a);
        if (!spotted) continue;
      }
      c.fillStyle = ally ? TEAMS[a.team].color : '#ff4a3c';
      c.beginPath(); c.arc(a.pos.x, a.pos.z, 0.9, 0, 7); c.fill();
      if (ally) {
        c.strokeStyle = c.fillStyle; c.lineWidth = 0.45; c.beginPath(); c.moveTo(a.pos.x, a.pos.z);
        c.lineTo(a.pos.x - Math.sin(a.yaw) * 2, a.pos.z - Math.cos(a.yaw) * 2); c.stroke();
      }
    }
    c.restore();
    // Jogador e norte
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(R, R - 7); c.lineTo(R + 5, R + 5); c.lineTo(R, R + 2); c.lineTo(R - 5, R + 5); c.fill();
    c.strokeStyle = 'rgba(200,225,255,0.4)'; c.lineWidth = 1.5; c.beginPath(); c.arc(R, R, R - 2, 0, 7); c.stroke();
    c.fillStyle = '#cfe4ff'; c.font = 'bold 12px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('N', R + Math.sin(me.yaw) * (R - 12), R - Math.cos(me.yaw) * (R - 12));
  }
}
