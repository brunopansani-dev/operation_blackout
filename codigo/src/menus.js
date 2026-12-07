// Menus: principal, campanha, partidas, configurações, pausa, loja, placar e fim de jogo.
import { settings, saveSettings, resetSettings, BIND_LABELS, keyName } from './settings.js';
import { WEAPONS, GEAR, DIFFICULTY, TEAMS } from './config.js';
import { MISSIONS, CAST } from './campaign.js';
import { MODE_INFO } from './modes.js';
import { ATMOSPHERES } from './world.js';
import { itemPrice, ownedState, purchase, quickBuy } from './economy.js';
import { esc } from './hud.js';

export class Menus {
  constructor(game, root) {
    this.game = game;
    this.layer = document.createElement('div'); this.layer.className = 'menu-layer'; root.appendChild(this.layer);
    this.buyEl = document.createElement('div'); this.buyEl.className = 'buy'; this.buyEl.hidden = true; root.appendChild(this.buyEl);
    this.board = document.createElement('div'); this.board.className = 'scoreboard'; this.board.hidden = true; root.appendChild(this.board);
    this.screen = null; this.back = null;
    this.match = { type: 'snd', difficulty: 'soldado', startMoney: 4000, side: 'attack', atm: 'entardecer', rounds: 5 };
    this.campaignDiff = 'recruta';
    this.buyCat = 'Fuzis';
    this.layer.addEventListener('click', (e) => this.onClick(e));
    this.layer.addEventListener('input', (e) => this.onInput(e));
    this.layer.addEventListener('mouseover', (e) => {
      const b = e.target.closest('button');
      if (b && b !== this.hovered) { this.hovered = b; game.audio.play('ui', { vol: 0.18, jitter: 0 }); }
    });
    this.buyEl.addEventListener('click', (e) => this.onBuyClick(e));
    this.buyEl.addEventListener('mouseover', (e) => { const c = e.target.closest('[data-item]'); if (c) this.showDetail(c.dataset.item); });
  }

  show(name, data) {
    this.screen = name;
    this.layer.hidden = false;
    this.layer.className = 'menu-layer ' + name;
    this.layer.innerHTML = this[name](data);
    this.data = data;
  }

  hide() { this.screen = null; this.layer.hidden = true; this.layer.innerHTML = ''; }

  header(title, sub = '') {
    return `<header class="screen-head"><button data-act="back" class="back">‹ Voltar</button><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div></header>`;
  }

  main() {
    return `<div class="main-col">
      <div class="brand"><span>PORTO CINZENTO · 23:47</span><h1>OPERATION<br><em>BLACKOUT</em></h1></div>
      <nav>
        <button data-act="campaign"><b>Campanha</b><small>Três missões, uma cidade no escuro</small></button>
        <button data-act="multiplayer"><b>Partida 4 x 4</b><small>Busca e Destruição, Team Deathmatch, Dominação</small></button>
        <button data-act="training"><b>Treinamento</b><small>Estande de tiro, percurso e armaria</small></button>
        <button data-act="settings"><b>Configurações</b><small>Áudio, vídeo e controles</small></button>
        <button data-act="about"><b>História e controles</b><small>Quem é quem e como jogar</small></button>
      </nav>
    </div>
    <footer>Jogue com teclado e mouse · clique na tela do jogo para capturar o mouse</footer>`;
  }

  diffPicker(current, key) {
    return `<div class="seg">${Object.entries(DIFFICULTY).map(([k, d]) => `<button data-set="${key}" data-val="${k}" class="${current === k ? 'on' : ''}">${d.label}</button>`).join('')}</div>`;
  }

  campaign() {
    let done = [];
    try { done = JSON.parse(localStorage.getItem('ob-missions') || '[]'); } catch (_) { /* sem armazenamento */ }
    return `<div class="panel wide">${this.header('Campanha', 'As missões se conectam. Comece pela primeira para entender a história.')}
      <div class="cards three">${MISSIONS.map((m, i) => `
        <button class="card mission" data-act="mission" data-i="${i}">
          <span class="num">Missão ${m.num}${done.includes(m.id) ? ' · concluída ✓' : ''}</span>
          <b>${m.name}</b><p>${m.brief}</p>
          <small>${ATMOSPHERES[m.atm].name} · ${m.steps.length} objetivos</small>
          <i>Iniciar ›</i>
        </button>`).join('')}</div>
      <div class="row"><label>Dificuldade</label>${this.diffPicker(this.campaignDiff, 'campaignDiff')}</div>
    </div>`;
  }

  multiplayer() {
    const m = this.match;
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-set="match.${key}" data-val="${v}" class="${String(m[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    return `<div class="panel wide">${this.header('Partida 4 x 4', 'Você e três aliados contra quatro inimigos, todos controlados pela IA. Esta versão não tem jogo online.')}
      <div class="cards three">${Object.entries(MODE_INFO).map(([k, v]) => `
        <button class="card mode ${m.type === k ? 'on' : ''}" data-set="match.type" data-val="${k}"><b>${v.name}</b><p>${v.desc}</p></button>`).join('')}</div>
      <div class="form">
        <div class="row"><label>Dificuldade</label>${this.diffPicker(m.difficulty, 'match.difficulty')}</div>
        <div class="row"><label>Dinheiro inicial</label>${seg('startMoney', [[800, '$800 clássico'], [4000, '$4.000'], [16000, '$16.000']])}</div>
        <div class="row"><label>Clima</label>${seg('atm', [['entardecer', 'Entardecer'], ['chuva', 'Noite chuvosa'], ['neblina', 'Neblina']])}</div>
        ${m.type === 'snd' ? `<div class="row"><label>Começar no</label>${seg('side', [['attack', 'Ataque'], ['defend', 'Defesa']])}</div>
        <div class="row"><label>Rodadas para vencer</label>${seg('rounds', [[3, '3'], [5, '5'], [8, '8']])}</div>` : ''}
      </div>
      <button class="primary" data-act="startMatch">Começar partida</button>
    </div>`;
  }

  training() {
    return `<div class="panel">${this.header('Treinamento', 'Todas as armas liberadas, munição infinita.')}
      <ul class="plain">
        <li><b>Estande de tiro</b> com alvos fixos e móveis a 10 e 20 metros, mostrando o dano de cada acerto.</li>
        <li><b>Percurso tático</b> cronometrado: pular, agachar, deslizar sob o túnel e subir na plataforma.</li>
        <li><b>Armaria</b>: aperte ${keyName(settings.binds.buy)} a qualquer momento.</li>
        <li><b>Parceiros de treino</b>: aperte H para chamar três bots.</li>
      </ul>
      <button class="primary" data-act="startTraining">Entrar no centro de treinamento</button>
    </div>`;
  }

  controlsTable() {
    const b = settings.binds;
    const rows = [['Mouse', 'Olhar'], ['Clique esquerdo', 'Atirar / golpear'], ['Clique direito', 'Mirar'], ['Roda do mouse', 'Trocar de arma'], ['Esc', 'Pausar']];
    for (const [k, label] of Object.entries(BIND_LABELS)) rows.push([keyName(b[k]), label]);
    return `<div class="keys">${rows.map(([k, l]) => `<div><kbd>${k}</kbd><span>${l}</span></div>`).join('')}</div>`;
  }

  about() {
    return `<div class="panel wide">${this.header('História e controles')}
      <p class="lead">Porto Cinzento está no escuro. Dante Seixas, o Arquiteto, ex-engenheiro da rede elétrica, tomou a subestação com a Milícia Leviatã. O Esquadrão Alfa tem uma noite para devolver a luz.</p>
      <div class="cast">${Object.values(CAST).map((c) => `<div><b style="color:${c.color}">${c.name}</b><p>${c.role}</p></div>`).join('')}</div>
      <h3>Controles</h3>${this.controlsTable()}
      <h3>Dicas</h3>
      <ul class="plain"><li>Corra e aperte agachar para <b>deslizar</b>.</li><li>Agache atrás de algo baixo e <b>mire</b> para se erguer e atirar por cima.</li><li>Use ${keyName(settings.binds.leanLeft)} e ${keyName(settings.binds.leanRight)} para espiar nas quinas.</li><li>Atire parado e em rajadas curtas; puxe o mouse para baixo contra o recuo.</li><li>Tiros atravessam madeira e vidro com menos força.</li></ul>
    </div>`;
  }

  settings(data = {}) {
    const tab = (this.tab = data.tab || this.tab || 'audio');
    const range = (key, label, min, max, step, fmt) => `<div class="row"><label for="s-${key}">${label}</label><input id="s-${key}" type="range" min="${min}" max="${max}" step="${step}" value="${settings[key]}" data-key="${key}"><output>${fmt(settings[key])}</output></div>`;
    const toggle = (key, label) => `<div class="row"><label>${label}</label><div class="seg"><button data-toggle="${key}" class="${settings[key] ? 'on' : ''}">Ligado</button><button data-toggle="${key}" class="${settings[key] ? '' : 'on'}">Desligado</button></div></div>`;
    const pct = (v) => Math.round(v * 100) + '%';
    let body = '';
    if (tab === 'audio') body = range('master', 'Volume geral', 0, 1, 0.05, pct) + range('sfx', 'Efeitos', 0, 1, 0.05, pct) + range('music', 'Trilha sonora', 0, 1, 0.05, pct) + toggle('voice', 'Vozes do rádio');
    if (tab === 'video') body = `<div class="row"><label>Qualidade</label><div class="seg">${[['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']].map(([v, l]) => `<button data-set="quality" data-val="${v}" class="${settings.quality === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>`
      + toggle('shadows', 'Sombras dinâmicas') + toggle('bloom', 'Brilho (bloom)') + toggle('weather', 'Chuva e neblina')
      + range('renderScale', 'Resolução de renderização', 0.5, 1, 0.05, pct) + range('fov', 'Campo de visão', 65, 100, 1, (v) => v + '°')
      + range('brightness', 'Brilho da imagem', 0.7, 1.7, 0.05, pct) + toggle('showFps', 'Mostrar FPS')
      + '<p class="note">Se o jogo estiver lento, use qualidade Baixa ou reduza a resolução. Mudanças de qualidade e sombras valem a partir da próxima partida.</p>';
    if (tab === 'controls') body = range('sensitivity', 'Sensibilidade do mouse', 0.2, 3, 0.05, (v) => (+v).toFixed(2))
      + range('adsSensitivity', 'Sensibilidade mirando', 0.2, 1.5, 0.05, (v) => (+v).toFixed(2))
      + toggle('invertY', 'Inverter eixo vertical') + toggle('toggleAds', 'Mira alternada (clicar uma vez)') + toggle('toggleCrouch', 'Agachar alternado')
      + `<div class="binds">${Object.entries(BIND_LABELS).map(([k, l]) => `<div><span>${l}</span><button data-bind="${k}">${keyName(settings.binds[k])}</button></div>`).join('')}</div>`
      + '<p class="note">Ctrl também agacha, mas Ctrl+W fecha a aba do navegador. Prefira C.</p>';
    return `<div class="panel">${this.header('Configurações')}
      <div class="tabs">${[['audio', 'Áudio'], ['video', 'Vídeo'], ['controls', 'Controles']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="form">${body}</div>
      <button class="ghost" data-act="reset">Restaurar padrões</button>
    </div>`;
  }

  pause() {
    return `<div class="panel narrow"><h2>Pausado</h2>
      <button class="primary" data-act="resume">Continuar</button>
      <button data-act="settings">Configurações</button>
      <button data-act="about">Controles</button>
      <button data-act="restart">Reiniciar</button>
      <button data-act="quit">Sair para o menu</button>
    </div>`;
  }

  clickToPlay() {
    return `<button class="clickplay" data-act="resume"><b>Clique para jogar</b><span>O mouse será capturado. Esc pausa.</span></button>`;
  }

  loading(text) { return `<div class="loading"><h2>${esc(text)}</h2><div></div></div>`; }

  end(d) {
    return `<div class="panel wide end ${d.good ? 'good' : 'bad'}"><h1>${d.title}</h1><p class="lead">${esc(d.sub)}</p>
      ${d.board ? this.boardHTML() : ''}
      <div class="actions">
        ${d.next ? '<button class="primary" data-act="next">Próxima missão</button>' : ''}
        <button class="${d.next ? '' : 'primary'}" data-act="restart">Jogar novamente</button>
        <button data-act="quit">Menu principal</button>
      </div></div>`;
  }

  boardHTML() {
    const g = this.game;
    const mine = g.mode.my;
    const table = (team) => `<table style="--c:${TEAMS[team].color}"><caption>${TEAMS[team].name}</caption>
      <tr><th>Combatente</th><th>Abates</th><th>Quedas</th><th>Pontos</th><th>$</th></tr>
      ${g.actors.filter((a) => a.team === team).sort((a, b) => b.kills - a.kills).map((a) => `<tr class="${a.isPlayer ? 'me' : ''} ${a.alive ? '' : 'dead'}"><td>${esc(a.name)}</td><td>${a.kills}</td><td>${a.deaths}</td><td>${a.kills * 2 + a.score}</td><td>${team === mine ? a.money : '—'}</td></tr>`).join('')}</table>`;
    return `<div class="tables">${table(mine)}${table(mine === 'alfa' ? 'omega' : 'alfa')}</div>`;
  }

  showBoard(v) {
    if (v && this.board.hidden) this.board.innerHTML = this.boardHTML();
    this.board.hidden = !v;
  }

  onInput(e) {
    const key = e.target.dataset.key;
    if (!key) return;
    settings[key] = parseFloat(e.target.value);
    const out = e.target.nextElementSibling;
    out.textContent = key === 'fov' ? settings[key] + '°' : /sensitivity/i.test(key) ? settings[key].toFixed(2) : Math.round(settings[key] * 100) + '%';
    saveSettings();
    this.game.applySettings();
  }

  onClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const g = this.game;
    g.audio.init();
    g.audio.play('uiselect', { vol: 0.35, jitter: 0 });
    const { act, set, val, toggle, tab, bind } = b.dataset;
    if (set) {
      if (set === 'quality') {
        settings.quality = val;
        settings.shadows = val !== 'baixa'; settings.bloom = val !== 'baixa';
        settings.renderScale = val === 'baixa' ? 0.75 : 1;
        saveSettings(); g.applySettings();
      } else if (set === 'campaignDiff') this.campaignDiff = val;
      else if (set.startsWith('match.')) {
        const k = set.slice(6);
        this.match[k] = k === 'startMoney' || k === 'rounds' ? +val : val;
      }
      this.show(this.screen, this.data);
      return;
    }
    if (toggle) {
      const on = b === b.parentElement.firstElementChild;
      settings[toggle] = on; saveSettings(); g.applySettings(); this.show('settings', this.data);
      return;
    }
    if (tab) { this.tab = tab; this.show('settings', { tab }); return; }
    if (bind) {
      b.textContent = 'Pressione uma tecla…';
      g.input.capture = (code) => {
        if (code !== 'Escape') {
          // Troca com a ação que já usa a tecla.
          const other = Object.keys(settings.binds).find((k) => settings.binds[k] === code && k !== bind);
          if (other) settings.binds[other] = settings.binds[bind];
          settings.binds[bind] = code; saveSettings();
        }
        this.show('settings', { tab: 'controls' });
      };
      return;
    }
    switch (act) {
      case 'campaign': case 'multiplayer': case 'training': this.show(act); break;
      case 'settings': case 'about': this.back = this.screen === 'pause' ? 'pause' : 'main'; this.show(act); break;
      case 'back': this.show(this.back || 'main'); this.back = null; break;
      case 'mission': g.startGame({ kind: 'campaign', mission: +b.dataset.i, difficulty: this.campaignDiff }); break;
      case 'startMatch': g.startGame({ kind: 'match', ...this.match }); break;
      case 'startTraining': g.startGame({ kind: 'training' }); break;
      case 'resume': g.resume(); break;
      case 'restart': g.startGame(g.cfg); break;
      case 'next': g.startGame({ ...this.data.next }); break;
      case 'quit': g.toMenu(); break;
      case 'reset': resetSettings(); g.applySettings(); this.show('settings', this.data); break;
      default: break;
    }
  }

  // ---------- Loja ----------
  openBuy() {
    this.buyEl.hidden = false;
    this.detail = null;
    this.renderBuy();
  }

  closeBuy() { this.buyEl.hidden = true; }

  renderBuy() {
    const g = this.game, a = g.player.actor, training = g.modeName === 'training';
    const cats = ['Pistolas', 'Submetralhadoras', 'Escopetas', 'Fuzis', 'Precisão', 'Pesadas', 'Equipamento'];
    const items = this.buyCat === 'Equipamento' ? Object.keys(GEAR) : Object.keys(WEAPONS).filter((k) => WEAPONS[k].cat === this.buyCat);
    const card = (id, i) => {
      const it = WEAPONS[id] || GEAR[id];
      const own = ownedState(a, id);
      const price = training ? 0 : itemPrice(a, id);
      const poor = a.money < price;
      const count = !WEAPONS[id] && GEAR[id].max > 1 ? ` <em>${a.inv[id]}/${it.max}</em>` : '';
      return `<button data-item="${id}" class="${own ? 'owned' : ''} ${poor ? 'poor' : ''}">
        <kbd>${i + 1}</kbd><b>${it.name}${count}</b><span>${own ? 'EQUIPADO' : price ? '$ ' + price : 'GRÁTIS'}</span></button>`;
    };
    const m = g.mode;
    this.buyEl.innerHTML = `<div class="buy-panel">
      <header><div><h2>${training ? 'Armaria' : 'Loja de armas'}</h2><p>${training ? 'Tudo liberado' : m.phase === 'buy' ? 'Prepare-se antes do combate' : 'Janela de compra'}</p></div>
        <div class="cash">${training ? '∞' : '$ ' + a.money}</div><div class="timer" data-timer></div></header>
      <nav>${cats.map((c) => `<button data-cat="${c}" class="${c === this.buyCat ? 'on' : ''}">${c}</button>`).join('')}</nav>
      <div class="items">${items.map(card).join('')}</div>
      <aside data-detail></aside>
      <footer>
        <div class="loadout">${[a.inv.primary, a.inv.secondary].filter(Boolean).map((w) => `<span>${w.def.name}</span>`).join('')}
          ${a.armor ? `<span>Colete${a.helmet ? ' + capacete' : ''}</span>` : ''}${['frag', 'flash', 'smoke', 'medkit'].filter((k) => a.inv[k]).map((k) => `<span>${GEAR[k].name} ×${a.inv[k]}</span>`).join('')}${a.inv.kit ? '<span>Kit de desarme</span>' : ''}</div>
        <button data-auto>Compra rápida</button>
        <button class="primary" data-close>${m.phase === 'buy' ? 'Começar [Enter]' : 'Fechar [' + keyName(settings.binds.buy) + ']'}</button>
      </footer></div>`;
    this.showDetail(this.detail && items.includes(this.detail) ? this.detail : items[0]);
  }

  showDetail(id) {
    this.detail = id;
    const box = this.buyEl.querySelector('[data-detail]');
    if (!box) return;
    const w = WEAPONS[id];
    if (!w) { box.innerHTML = `<h3>${GEAR[id].name}</h3><p>${GEAR[id].desc}</p>`; return; }
    const bar = (label, v) => `<div class="stat"><span>${label}</span><div><i style="width:${Math.round(Math.max(0.06, Math.min(1, v)) * 100)}%"></i></div></div>`;
    box.innerHTML = `<h3>${w.name}</h3><p>${w.desc}</p>
      ${bar('Dano', (w.damage * (w.pellets || 1)) / 135)}${bar('Cadência', w.rpm / 900)}${bar('Precisão', 1 - Math.min(0.9, (w.scope ? w.adsSpread : w.adsSpread) / 0.045))}
      ${bar('Controle', 1 - w.recoilV / 0.085)}${bar('Mobilidade', (w.speed - 0.72) / 0.3)}
      <small>${w.mag} no pente · recarga ${w.shellReload ? 'por cartucho' : w.reload.toFixed(1) + ' s'}</small>`;
  }

  buyItem(id) {
    const g = this.game, a = g.player.actor;
    if (!g.mode.canBuy()) return;
    const training = g.modeName === 'training';
    if (training && ownedState(a, id)) { g.audio.play('deny', { vol: 0.4 }); return; }
    if (purchase(a, id, training)) {
      g.audio.play('buy', { vol: 0.45, jitter: 0 });
      g.audio.play('draw', { vol: 0.4 });
      g.mode.onBuy();
    } else g.audio.play('deny', { vol: 0.35, jitter: 0 });
    this.renderBuy();
  }

  buyKey(code) {
    const m = code.match(/^(?:Digit|Numpad)(\d)$/);
    if (!m) return;
    const btn = this.buyEl.querySelectorAll('[data-item]')[+m[1] - 1];
    if (btn) this.buyItem(btn.dataset.item);
  }

  onBuyClick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const g = this.game;
    if (b.dataset.cat) { this.buyCat = b.dataset.cat; this.detail = null; g.audio.play('ui', { vol: 0.4 }); this.renderBuy(); }
    else if (b.dataset.item) this.buyItem(b.dataset.item);
    else if (b.hasAttribute('data-auto')) {
      const a = g.player.actor;
      if (g.modeName === 'training') { for (const id of ['lince', 'trovao', 'helmet']) purchase(a, id, true); }
      else { if (!g.mode.canBuy()) return; quickBuy(a); g.mode.onBuy(); }
      g.audio.play('buy', { vol: 0.45 }); this.renderBuy();
    } else if (b.hasAttribute('data-close')) {
      if (g.mode.phase === 'buy') g.mode.skipBuy(); else g.closeBuy();
      g.input.lock();
    }
  }

  buyTimer(text) {
    const t = this.buyEl.querySelector('[data-timer]');
    if (t && t.textContent !== text) t.textContent = text;
  }
}
