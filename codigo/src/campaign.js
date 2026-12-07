// Campanha: três missões ligadas, com cenas cinematográficas, rádio, objetivos e checkpoints.
import * as THREE from 'three';
import { Actor, gunState } from './actor.js';
import { Bot } from './ai.js';
import { resetLoadout } from './economy.js';

const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const P = (x, z) => new THREE.Vector3(x, 0, z);

export const CAST = {
  vega: { name: 'Cap. Vega', color: '#7fd6ff', pitch: 1.15, role: 'Capitã Helena Duarte. Comanda o esquadrão. Fala pouco, decide rápido.' },
  corvo: { name: 'Ten. Corvo', color: '#b9f28a', pitch: 0.75, role: 'Caio Nunes. Atirador, sarcástico, nunca erra o momento de reclamar.' },
  pixel: { name: 'Pixel', color: '#d9a6ff', pitch: 1.45, role: 'Lia Takeda. Analista e hacker. É a voz no seu ouvido.' },
  arquiteto: { name: 'O Arquiteto', color: '#ff7a5a', pitch: 0.55, role: 'Dante Seixas. Ex-engenheiro da rede elétrica, hoje chefe da Milícia Leviatã.' },
  faisca: { name: 'Faísca (você)', color: '#ffd76a', pitch: 1.0, role: 'Sargento Rafael Lima. Especialista em infiltração, recém-chegado ao esquadrão.' },
};

const ENEMY_TYPES = {
  rifle: { weapon: 'carcara', hp: 90 },
  smg: { weapon: 'vespa', hp: 80 },
  shotgun: { weapon: 'marreta', hp: 110 },
  sniper: { weapon: 'artico', hp: 80, hold: true },
  heavy: { weapon: 'bastiao', hp: 540, heavy: true },
};

export const MISSIONS = [
  {
    id: 'apagao', num: 1, name: 'APAGÃO', atm: 'apagao', money: 6000,
    brief: 'Porto Cinzento está sem energia. Encontre o terminal do informante no Café Aurora, roube os dados e saia vivo.',
    start: [-32, 0], yaw: -Math.PI / 2,
    intro: [
      { from: [-44, 26, 34], to: [-20, 20, 30], look: [4, 2, -4], lookTo: [8, 2, -2], dur: 6.5, who: 'pixel', text: 'Porto Cinzento, 23 horas e 47. A cidade inteira está no escuro há seis horas.' },
      { from: [26, 3.2, 2.5], to: [8, 2.6, 0.5], look: [-6, 1.8, 0], lookTo: [-10, 1.6, 0], dur: 6.5, who: 'vega', text: 'A Milícia Leviatã tomou a subestação. Quem controla a rede, controla a cidade.' },
      { from: [-9.5, 2.5, 0], to: [-3.5, 2.0, -0.8], look: [-2.5, 2.3, -6], lookTo: [-0.5, 2.1, -7], dur: 6, who: 'pixel', text: 'Meu informante deixou um terminal ligado no Café Aurora. É a nossa única pista.' },
      { from: [-26, 1.7, 5], to: [-29.5, 1.8, 1.5], look: [-33, 1.4, -1], lookTo: [-34, 1.5, 0], dur: 5.5, who: 'corvo', text: 'Café à meia-noite, cidade apagada, cem mercenários. Adorei o convite.' },
    ],
    steps: [
      {
        type: 'goto', pos: [-4, -8.6], radius: 2.6, text: 'Chegue ao Café Aurora', label: 'CAFÉ',
        lines: [['vega', 'Faísca, você vai na frente. Use as coberturas.'], ['pixel', 'O café fica no meio do quarteirão norte. Patrulhas na área.']],
        enemies: [['smg', -15, -2], ['rifle', -10, -9], ['rifle', -10, -17], ['smg', 3, -9], ['shotgun', -3, -7.5]],
      },
      {
        type: 'interact', pos: [-1.2, -9.4], hold: 4, text: 'Acesse o terminal no balcão', label: 'TERMINAL', verb: 'Segure [use] para conectar o Pixel',
        lines: [['pixel', 'É esse aí. Conecta o meu módulo no terminal.']],
        enemies: [],
      },
      {
        type: 'defend', pos: [-1, -9], duration: 55, text: 'Defenda o café enquanto os dados são baixados', label: 'DEFENDA',
        lines: [['pixel', 'Baixando. Cinquenta e cinco segundos. E... eles perceberam.'], ['arquiteto', 'Visitantes no meu apagão? Apaguem eles também.'], ['vega', 'Segurem as portas! Eles vêm do leste.']],
        waves: [
          { at: 2, enemies: [['rifle', 22, -2], ['smg', 8, -18]] },
          { at: 15, enemies: [['smg', 12, -26], ['shotgun', 14, -2], ['rifle', -14, -20]] },
          { at: 30, enemies: [['rifle', 24, -14], ['rifle', 20, 2], ['smg', -12, 0]] },
          { at: 43, enemies: [['shotgun', 8, -14], ['rifle', 18, -22]] },
        ],
      },
      {
        type: 'goto', pos: [17, -20], radius: 3.2, text: 'Siga para a extração no Ponto A', label: 'EXTRAÇÃO', clear: true,
        lines: [['pixel', 'Consegui. O Arquiteto vai cortar a energia do hospital ao amanhecer.'], ['vega', 'Então temos até o amanhecer. Extração no estacionamento norte. Limpem a área.']],
        enemies: [['rifle', 11, -23], ['sniper', 21, -27.5], ['smg', 22, -16], ['rifle', 14, -13]],
      },
    ],
    outro: [['pixel', 'Os dados apontam três bloqueadores de sinal no pátio de cargas.'], ['corvo', 'Deixa eu adivinhar. Vamos explodir os três.']],
  },
  {
    id: 'sinal', num: 2, name: 'SINAL FANTASMA', atm: 'neblina', money: 8000,
    brief: 'Três bloqueadores mantêm o hospital isolado. Destrua todos e elimine a atiradora Gralha.',
    start: [-32, 8], yaw: -Math.PI / 2,
    intro: [
      { from: [30, 18, 40], to: [8, 14, 34], look: [-4, 1, 14], lookTo: [-6, 1, 10], dur: 6, who: 'pixel', text: 'Amanhecer. O hospital está no gerador de emergência. Restam duas horas de combustível.' },
      { from: [-24, 3, 24], to: [-12, 2.6, 22], look: [4, 1.6, 18], lookTo: [10, 1.6, 19], dur: 6, who: 'vega', text: 'Os bloqueadores impedem a religação remota. Sem eles, o Pixel devolve a luz.' },
      { from: [10, 6, -16], to: [14, 4, -22], look: [22, 1.8, -27], lookTo: [21, 1.8, -27.5], dur: 5.5, who: 'corvo', text: 'Tem uma atiradora na doca norte. Chamam de Gralha. Eu chamo de problema.' },
    ],
    steps: [
      {
        type: 'interact', pos: [-8, 18.2], hold: 3, text: 'Destrua o bloqueador 1 no pátio de cargas', label: 'BLOQUEADOR 1', verb: 'Segure [use] para plantar a carga', prop: 'jammer', explode: true,
        lines: [['vega', 'Primeiro bloqueador entre os contêineres. Neblina densa, olhos abertos.']],
        enemies: [['rifle', -14, 19], ['smg', -2, 17], ['shotgun', -4, 23], ['rifle', 1, 14]],
      },
      {
        type: 'interact', pos: [17, 22.8], hold: 3, text: 'Destrua o bloqueador 2 no Ponto B', label: 'BLOQUEADOR 2', verb: 'Segure [use] para plantar a carga', prop: 'jammer', explode: true,
        lines: [['pixel', 'Um já foi. O segundo está no fundo do pátio, lado leste.']],
        enemies: [['rifle', 12, 19], ['rifle', 22, 25], ['smg', 22, 15], ['shotgun', 9, 24], ['smg', 8, 16]],
      },
      {
        type: 'interact', pos: [19, -17], hold: 3, text: 'Destrua o bloqueador 3 no Ponto A', label: 'BLOQUEADOR 3', verb: 'Segure [use] para plantar a carga', prop: 'jammer', explode: true,
        lines: [['vega', 'O terceiro está sob a mira da Gralha. Aproximem-se pela lateral.']],
        enemies: [['sniper', 21.5, -27.5, 'Gralha'], ['rifle', 12, -16], ['rifle', 22, -12], ['smg', 4, -20], ['shotgun', 18, -23]],
      },
      {
        type: 'kill', tag: 'Gralha', text: 'Elimine a atiradora Gralha', label: 'GRALHA',
        lines: [['corvo', 'Sinal voltando. Agora me façam um favor e calem aquela atiradora.']],
        enemies: [['smg', 26, -14], ['rifle', 6, -26]],
      },
    ],
    outro: [['arquiteto', 'Vocês devolveram a luz ao hospital. Que bonito. Vamos ver o que fazem com o resto da cidade.'], ['pixel', 'Pessoal... detectei duas bombas na rede. Ele vai destruir a subestação.']],
  },
  {
    id: 'horazero', num: 3, name: 'HORA ZERO', atm: 'chuva', money: 10000,
    brief: 'Desarme as duas bombas antes do tempo acabar e derrube Kraken, o braço direito do Arquiteto.',
    start: [-32, -4], yaw: -Math.PI / 2,
    intro: [
      { from: [40, 24, -34], to: [26, 17, -30], look: [0, 4, 0], lookTo: [-4, 3, 4], dur: 6, who: 'arquiteto', text: 'Seis horas de escuridão já dobraram esta cidade. Imagine seis meses.' },
      { from: [-6, 2.0, 3.8], to: [2, 2.2, 3.8], look: [-1, 1.8, 0], lookTo: [10, 1.6, 0], dur: 5.5, who: 'vega', text: 'Duas bombas, um relógio e o Kraken no meio da avenida. Ninguém volta sem terminar.' },
      { from: [-27, 1.8, -5], to: [-29, 1.7, -3], look: [-33, 1.5, -4], lookTo: [-33, 1.6, -3], dur: 4.5, who: 'corvo', text: 'Se a gente sair dessa, o próximo café é por conta da capitã.' },
    ],
    steps: [
      {
        type: 'interact', pos: [17, -20], hold: 5, text: 'Desarme a bomba no Ponto A', label: 'BOMBA A', verb: 'Segure [use] para desarmar', prop: 'bomb', timer: 150,
        lines: [['pixel', 'Cronômetro rodando. A bomba A está no estacionamento norte.']],
        enemies: [['rifle', -8, -22], ['smg', 8, -24], ['rifle', 14, -17], ['shotgun', 20, -22], ['sniper', 22, -27.5], ['rifle', -2, -8]],
      },
      {
        type: 'interact', pos: [17, 20.5], hold: 5, text: 'Desarme a bomba no Ponto B', label: 'BOMBA B', verb: 'Segure [use] para desarmar', prop: 'bomb', timer: 120,
        lines: [['vega', 'Uma desarmada. Cruzem a avenida até o pátio sul. Rápido!']],
        enemies: [['rifle', 22, 0], ['smg', 4, 9], ['rifle', 12, 16], ['shotgun', 15, 24], ['rifle', 22, 24], ['smg', -4, 18]],
      },
      {
        type: 'kill', tag: 'Kraken', text: 'Derrube o Kraken', label: 'KRAKEN', boss: 'Kraken',
        lines: [['arquiteto', 'Kraken. Termine isso.'], ['corvo', 'Ele é grande. Ele é feio. Ele tem uma metralhadora. Cubram-se!']],
        enemies: [['heavy', 14, 0, 'Kraken'], ['rifle', 20, -3], ['smg', 20, 3]],
      },
      {
        type: 'goto', pos: [-31, 0], radius: 3.5, text: 'Volte à base para a extração', label: 'BASE',
        lines: [['pixel', 'Subestação segura. A cidade está reacendendo. Voltem para casa.']],
        enemies: [['rifle', -14, -2], ['smg', -20, 3]],
      },
    ],
    outro: [['arquiteto', 'Você apagou o meu apagão, sargento. Isso não acaba aqui.'], ['vega', 'Para hoje, acabou. Bom trabalho, Faísca.']],
  },
];

export class CampaignMode {
  constructor(game, cfg) {
    this.game = game; this.cfg = cfg; this.my = 'alfa';
    this.mission = MISSIONS[cfg.mission || 0];
    this.step = -1; this.phase = 'intro'; this.lines = []; this.lineT = 0;
    this.stats = { kills: 0, heads: 0, deaths: 0, time: 0 };
    this.props = []; this.pickups = [];
  }

  init() {
    const g = this.game, m = this.mission;
    const me = g.createPlayer({ name: 'Faísca', team: 'alfa' });
    me.money = m.money; me.dmgMul = 1;
    me.spawn(m.start[0], m.start[1], m.yaw);
    for (const [name, dx, dz, w] of [['Vega', -1, -2.4, 'lince'], ['Corvo', -1.6, 2.4, 'carcara']]) {
      const a = new Actor(g, { name, team: 'alfa', hp: 160 });
      a.inv.primary = gunState(w); a.slot = 'primary'; a.invulnerable = true; a.dmgMul = 0.45; a.helmet = true; a.armor = 100;
      a.spawn(m.start[0] + dx, m.start[1] + dz, m.yaw);
      g.actors.push(a);
      new Bot(g, a, 'soldado', { range: 34 });
      a.brain.ally = name === 'Vega' ? -1 : 1;
    }
    this.makePickups();
    g.frozen = true;
    this.startCinematic();
  }

  // ---------- Cinemáticas ----------
  startCinematic() {
    const g = this.game;
    this.phase = 'intro'; this.shot = 0; this.shotT = 0;
    g.cinematic = true;
    g.hud.letterbox(true, `MISSÃO ${this.mission.num} · ${this.mission.name}`);
    g.audio.setBaseIntensity(0.2);
    this.playShotLine();
  }

  playShotLine() {
    const s = this.mission.intro[this.shot], c = CAST[s.who];
    this.game.hud.subtitle(c.name, s.text, s.dur, c.color);
    this.game.audio.say(s.text, { pitch: c.pitch });
  }

  cameraOverride(camera) {
    if (this.phase !== 'intro') return false;
    const s = this.mission.intro[Math.min(this.shot, this.mission.intro.length - 1)];
    const t = Math.min(1, this.shotT / s.dur), e = t * t * (3 - 2 * t) * 0.6 + t * 0.4;
    camera.position.set(...s.from).lerp(_a.set(...s.to), e);
    _b.set(...s.look).lerp(_a.set(...s.lookTo), e);
    camera.lookAt(_b);
    if (camera.fov !== 52) { camera.fov = 52; camera.updateProjectionMatrix(); }
    return true;
  }

  endCinematic() {
    const g = this.game;
    g.cinematic = false; g.audio.hush();
    g.hud.letterbox(false); g.hud.subtitle(null);
    this.phase = 'buy';
    g.player.reset();
    g.openBuy(true);
    g.hud.banner(`MISSÃO ${this.mission.num}: ${this.mission.name}`, 'Prepare o equipamento e comece quando quiser', 4);
  }

  skipBuy() {
    if (this.phase !== 'buy') return;
    this.phase = 'play';
    this.game.frozen = false;
    this.game.closeBuy();
    this.startStep(0);
  }

  canBuy() { return this.phase === 'buy'; }
  onBuy() {}

  // ---------- Roteiro ----------
  say(who, text) { this.lines.push([who, text]); }

  startStep(i) {
    const g = this.game, m = this.mission;
    this.step = i;
    const s = m.steps[i];
    this.stepT = 0; this.hold = 0; this.waveI = 0; this.stepDone = false;
    this.saveCheckpoint();
    for (const e of s.enemies || []) this.spawnEnemy(...e);
    // Se o alvo já foi abatido antes da hora, o rádio não pede para caçá-lo.
    const gone = s.type === 'kill' && !g.actors.some((a) => a.tag === s.tag && a.alive);
    if (!gone) for (const [w, t] of s.lines || []) this.say(w, t);
    this.clearProps();
    if (s.prop) this.makeProp(s.prop, s.pos);
    else if (s.type === 'interact') this.makeProp('terminal', [s.pos[0], s.pos[1] - 1.0]);
    this.countdown = s.timer || null;
    if (i > 0) { g.audio.play('objective', { vol: 0.55 }); g.hud.banner('NOVO OBJETIVO', s.text, 2.6); }
  }

  saveCheckpoint() {
    const a = this.game.player.actor;
    const g = (s) => s && { id: s.id, mag: s.def.mag, reserve: s.def.reserve };
    this.checkpoint = {
      step: this.step, x: a.pos.x, y: a.pos.y, z: a.pos.z, yaw: a.yaw, primary: g(a.inv.primary), secondary: g(a.inv.secondary),
      frag: a.inv.frag, flash: a.inv.flash, smoke: a.inv.smoke, medkit: a.inv.medkit, armor: a.armor, helmet: a.helmet, slot: a.slot,
      // Alvos nomeados que vieram de etapas anteriores precisam voltar junto.
      carry: this.game.actors.filter((e) => e.campaignEnemy && e.alive && e.tag).map((e) => e.spawnArgs),
    };
  }

  restoreCheckpoint() {
    const g = this.game, c = this.checkpoint, a = g.player.actor;
    this.removeEnemies();
    g.clearRound();
    resetLoadout(a);
    if (c.primary) a.inv.primary = gunState(c.primary.id);
    if (c.secondary) a.inv.secondary = gunState(c.secondary.id);
    for (const k of ['frag', 'flash', 'smoke', 'medkit']) a.inv[k] = c[k];
    // Quem volta para enfrentar o chefe ganha ao menos meio colete.
    a.armor = this.mission.steps[c.step].boss ? Math.max(c.armor, 50) : c.armor; a.helmet = c.helmet; a.slot = c.slot;
    a.spawn(c.x, c.z, c.yaw, c.y);
    g.player.reset();
    let k = 0;
    for (const o of g.actors) if (!o.isPlayer && o.team === 'alfa') {
      const p = g.world.nav.randomNear(a.pos, 2.5);
      o.spawn(p.x, p.z, c.yaw, p.y); o.refill(); o.brain.reset(); k++;
    }
    this.lines = []; this.phase = 'play'; g.frozen = false;
    g.hud.fade(false);
    for (const args of c.carry) this.spawnEnemy(...args);
    this.startStep(c.step);
    a.spawnShield = 1.5;
  }

  spawnEnemy(type, x, z, tag = null, wave = false) {
    const g = this.game;
    const def = ENEMY_TYPES[type] || ENEMY_TYPES.smg;
    const name = tag || ['Mercenário', 'Capanga', 'Sentinela', 'Vigia'][(Math.random() * 4) | 0];
    const a = new Actor(g, { name, team: 'omega', hp: def.hp, heavy: def.heavy });
    a.inv.primary = gunState(def.weapon); a.inv.primary.reserve = 999; a.slot = 'primary';
    if (def.heavy) { a.armor = 100; a.helmet = true; a.dmgMul = 0.75; }
    a.inv.frag = Math.random() < 0.2 ? 1 : 0;
    const p = g.world.nav.snap(x, z);
    // Atiradores ficam na altura da doca quando for o caso.
    a.spawn(p.x, p.z, Math.PI / 2 + (Math.random() - 0.5), p.y);
    a.tag = tag; a.campaignEnemy = true; a.wave = wave; a.spawnArgs = [type, x, z, tag];
    g.actors.push(a);
    const bot = new Bot(g, a, this.cfg.difficulty || 'recruta', { holdPosition: !!def.hold, stationary: !!def.hold, range: def.hold ? 60 : 38, speed: def.heavy ? 0.55 : 0.92 });
    bot.home = p.clone();
    bot.patrol = !def.hold && !def.heavy && Math.random() < 0.5 ? g.world.nav.randomNear(p, 5) : null;
    return a;
  }

  removeEnemies() {
    const g = this.game;
    for (const a of g.actors) if (a.campaignEnemy) a.removeModel();
    g.actors = g.actors.filter((a) => !a.campaignEnemy);
  }

  enemiesAlive() { return this.game.actors.filter((a) => a.campaignEnemy && a.alive); }

  // ---------- Objetos de cena ----------
  makeProp(kind, pos) {
    const g = this.game, grp = new THREE.Group();
    const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.5, ...o });
    const mesh = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; grp.add(o); return o; };
    let box = null;
    if (kind === 'terminal') {
      mesh(new THREE.BoxGeometry(0.7, 0.46, 0.05), std(0x111418), 0, 1.4, 0);
      this.screen = mesh(new THREE.PlaneGeometry(0.64, 0.4), std(0x001208, { emissive: 0x25ff86, emissiveIntensity: 1.2 }), 0, 1.4, 0.03);
      mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), std(0x222222), 0, 1.13, 0);
      mesh(new THREE.BoxGeometry(0.5, 0.03, 0.18), std(0x1a1c20), 0, 1.1, 0.22);
    } else if (kind === 'jammer') {
      mesh(new THREE.BoxGeometry(0.9, 0.7, 0.6), std(0x30362c), 0, 0.35, 0);
      mesh(new THREE.BoxGeometry(0.7, 0.14, 0.02), std(0x220000, { emissive: 0xff3020, emissiveIntensity: 2 }), 0, 0.45, 0.31);
      for (const x of [-0.28, 0, 0.28]) mesh(new THREE.CylinderGeometry(0.02, 0.03, 1.1, 8), std(0x222428), x, 1.25, 0);
      this.screen = mesh(new THREE.SphereGeometry(0.07, 10, 8), std(0x220000, { emissive: 0xff2010, emissiveIntensity: 5 }), 0, 1.84, 0);
      box = g.world.physics.add(pos[0] - 0.45, 0, pos[1] - 0.3, pos[0] + 0.45, 0.7, pos[1] + 0.3, 'metal');
    } else {
      mesh(new THREE.BoxGeometry(0.8, 0.35, 0.5), std(0x2f3426), 0, 0.18, 0);
      for (const x of [-0.24, 0, 0.24]) mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.46, 10).rotateX(Math.PI / 2), std(0x7a2018), x, 0.42, 0);
      this.screen = mesh(new THREE.SphereGeometry(0.045, 10, 8), std(0x220000, { emissive: 0xff2010, emissiveIntensity: 6 }), 0, 0.55, 0);
    }
    grp.position.set(pos[0], 0, pos[1]);
    g.world.scene.add(grp);
    this.props.push({ grp, box, kind });
  }

  clearProps() {
    for (const p of this.props) {
      this.game.world.scene.remove(p.grp);
      if (p.box) this.game.world.physics.remove(p.box);
    }
    this.props = []; this.screen = null;
  }

  makePickups() {
    const g = this.game;
    for (const [kind, x, z] of [['med', -22, -1.5], ['ammo', -11, -14], ['med', 4.2, -11.6], ['ammo', -6.6, -6.4], ['med', 7, -17], ['ammo', 15, 2.6], ['med', -13, 17], ['ammo', 0, 24], ['med', 13, 26], ['ammo', 23, -22], ['med', 25, -3], ['ammo', -24, 24]]) {
      const grp = new THREE.Group();
      const med = kind === 'med';
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.3), new THREE.MeshStandardMaterial({ color: med ? 0xd8dde2 : 0x4a5236, roughness: 0.5, emissive: med ? 0x223322 : 0x222200 }));
      grp.add(body);
      const mk = new THREE.MeshStandardMaterial({ color: 0, emissive: med ? 0x30ff70 : 0xffc030, emissiveIntensity: 2 });
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.06), mk); a.position.y = 0.13; grp.add(a);
      if (med) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.18), mk); b.position.y = 0.13; grp.add(b); }
      const p = g.world.nav.snap(x, z);
      grp.position.set(p.x, p.y + 0.35, p.z);
      g.world.scene.add(grp);
      this.pickups.push({ grp, kind, y: p.y + 0.35, cd: 0 });
    }
  }

  updatePickups(dt) {
    const g = this.game, me = g.player.actor;
    for (const p of this.pickups) {
      p.cd -= dt;
      p.grp.visible = p.cd <= 0;
      if (!p.grp.visible) continue;
      p.grp.rotation.y += dt * 1.5; p.grp.position.y = p.y + Math.sin(g.time * 2.5) * 0.05;
      if (!me.alive || dist2d(me.pos, p.grp.position) > 1.1) continue;
      if (p.kind === 'med') {
        if (me.hp >= me.maxHp) continue;
        me.hp = Math.min(me.maxHp, me.hp + 50); g.audio.play('heal', { vol: 0.6 }); g.hud.toast('+50 de vida', 1.6);
      } else {
        let used = false;
        for (const s of ['primary', 'secondary']) { const w = me.inv[s]; if (w && w.reserve < w.def.reserve) { w.reserve = w.def.reserve; used = true; } }
        if (me.inv.frag < 2) { me.inv.frag++; used = true; }
        if (!used) continue;
        g.audio.play('magin', { vol: 0.8 }); g.hud.toast('Munição reabastecida', 1.6);
      }
      p.cd = 45;
    }
  }

  // ---------- Laço ----------
  update(dt) {
    const g = this.game, me = g.player.actor, inp = g.input;

    if (this.phase === 'intro') {
      this.shotT += dt;
      const skip = inp.pressed.has('Space') || inp.pressed.has('Enter') || this.skipRequested;
      if (skip) { this.skipRequested = false; this.endCinematic(); return; }
      if (this.shotT >= this.mission.intro[this.shot].dur) {
        this.shot++; this.shotT = 0;
        if (this.shot >= this.mission.intro.length) this.endCinematic(); else this.playShotLine();
      }
      return;
    }
    if (this.phase === 'buy') return;

    // Rádio
    this.lineT -= dt;
    if (this.lineT <= 0 && this.lines.length) {
      const [who, text] = this.lines.shift(), c = CAST[who];
      this.lineT = 1.8 + text.length * 0.058;
      g.hud.subtitle(c.name, text, this.lineT, c.color);
      g.audio.say(text, { pitch: c.pitch });
    }

    if (this.phase === 'dead') {
      this.deadT -= dt;
      if (this.deadT <= 0) this.restoreCheckpoint();
      return;
    }
    if (this.phase === 'outro') {
      this.outroT -= dt;
      if (this.outroT <= 0 && !this.lines.length && this.lineT <= 0) this.finish();
      return;
    }
    if (this.phase === 'failed') return;

    this.stats.time += dt; this.stepT += dt;
    me.spawnShield = Math.max(0, me.spawnShield - dt);
    // Regeneração parcial fora de combate
    if (me.alive && me.hp < 55 && g.time - (me.lastHurt || 0) > 5) me.hp = Math.min(55, me.hp + dt * 9);
    for (const a of g.actors) if (a.invulnerable && a.hp < a.maxHp && g.time - (a.lastHurt || 0) > 4) a.hp = Math.min(a.maxHp, a.hp + dt * 30);
    this.updatePickups(dt);

    // Limpa corpos antigos para não acumular modelos
    for (let i = g.actors.length - 1; i >= 0; i--) {
      const a = g.actors[i];
      if (a.campaignEnemy && !a.alive && a.deadT > 14) { a.removeModel(); g.actors.splice(i, 1); }
    }

    const s = this.mission.steps[this.step];
    const pos = P(...s.pos || [0, 0]);
    this.progress = null; this.prompt = null;
    let done = false;
    if (this.screen) this.screen.visible = Math.sin(g.time * 8) > -0.4;

    if (this.countdown !== null) {
      this.countdown -= dt;
      this.beepT = (this.beepT || 0) - dt;
      if (this.beepT <= 0 && this.countdown < 30) { this.beepT = Math.max(0.15, this.countdown / 30); g.audio.play('beep', { vol: 0.35, jitter: 0 }); }
      if (this.countdown <= 0) {
        g.explodeAt(P(...s.pos).setY(0.5), 16, 400, null);
        this.fail('A bomba explodiu');
        return;
      }
    }

    if (s.type === 'goto') {
      if (dist2d(me.pos, pos) < s.radius) {
        const near = s.clear ? this.enemiesAlive().filter((e) => dist2d(e.pos, pos) < 12) : [];
        if (near.length) this.prompt = `Limpe a área antes (${near.length} inimigo${near.length > 1 ? 's' : ''})`;
        else done = true;
      }
    } else if (s.type === 'interact') {
      const near = dist2d(me.pos, pos) < 1.9;
      if (near && me.alive) {
        this.prompt = s.verb;
        if (inp.enabled && !g.uiOpen && inp.held('use')) {
          if (this.hold === 0) g.audio.play('magin', { vol: 0.8 });
          this.hold += dt;
          this.progress = { label: s.label, p: this.hold / s.hold };
          if (this.hold >= s.hold) {
            done = true;
            if (s.explode) {
              const at = P(...s.pos).setY(0.6);
              g.hud.toast('Carga armada! Afaste-se!', 3);
              g.audio.play('planted', { vol: 0.6 });
              const prop = this.props[0];
              this.props = []; this.screen = null;
              const remove = () => { g.world.scene.remove(prop.grp); if (prop.box) g.world.physics.remove(prop.box); };
              this.delayed = { t: 3, remove, fn: () => { g.explodeAt(at, 6.5, 130, null); remove(); } };
            } else g.audio.play('defused', { vol: 0.6 });
          }
        } else this.hold = 0;
      } else this.hold = 0;
    } else if (s.type === 'defend') {
      const inside = dist2d(me.pos, pos) < 11;
      if (!inside) { this.prompt = 'Volte para o café! O download está pausado.'; this.stepT -= dt; }
      while (this.waveI < s.waves.length && this.stepT >= s.waves[this.waveI].at) {
        for (const [t, x, z] of s.waves[this.waveI].enemies) this.spawnEnemy(t, x, z, null, true);
        this.waveI++;
        if (this.waveI > 1) this.say(this.waveI % 2 ? 'corvo' : 'vega', this.waveI % 2 ? 'Mais deles chegando!' : 'Nova leva, fiquem em cobertura!');
      }
      this.progress = { label: 'Baixando dados', p: this.stepT / s.duration };
      if (this.stepT >= s.duration) done = true;
    } else if (s.type === 'kill') {
      const target = g.actors.find((a) => a.tag === s.tag);
      if (!target || !target.alive) done = true;
    }

    if (this.delayed) { this.delayed.t -= dt; if (this.delayed.t <= 0) { const f = this.delayed.fn; this.delayed = null; f(); } }

    if (done) {
      if (this.step + 1 >= this.mission.steps.length) this.complete();
      else this.startStep(this.step + 1);
    }

    // Trilha conforme o combate
    const fighting = this.enemiesAlive().some((e) => e.brain.visible);
    g.audio.setBaseIntensity(s.type === 'defend' || s.boss ? 0.85 : fighting ? 0.65 : 0.18);
  }

  complete() {
    this.phase = 'outro'; this.outroT = 3;
    this.game.audio.play('win', { vol: 0.6 });
    this.game.audio.setBaseIntensity(0.1);
    this.game.hud.banner('MISSÃO CUMPRIDA', this.mission.name, 4, 'good');
    this.removeEnemies();
    for (const [w, t] of this.mission.outro) this.say(w, t);
    try {
      const done = new Set(JSON.parse(localStorage.getItem('ob-missions') || '[]'));
      done.add(this.mission.id); localStorage.setItem('ob-missions', JSON.stringify([...done]));
    } catch (_) { /* sem armazenamento */ }
  }

  finish() {
    if (this.over) return;
    this.over = true;
    const s = this.stats;
    const next = this.mission.num < MISSIONS.length ? this.mission.num : null;
    this.game.endScreen({
      title: next === null ? 'CAMPANHA CONCLUÍDA' : 'MISSÃO CUMPRIDA', good: true,
      sub: `${this.mission.name}  ·  Tempo ${((s.time / 60) | 0)}:${String((s.time | 0) % 60).padStart(2, '0')}  ·  Abates ${s.kills}  ·  Na cabeça ${s.heads}  ·  Quedas ${s.deaths}`,
      next: next === null ? null : { ...this.cfg, mission: next },
    });
  }

  fail(reason) {
    if (this.phase === 'dead') return;
    this.phase = 'dead'; this.deadT = 3.6; this.stats.deaths++;
    this.game.audio.hush(); this.lines = []; this.lineT = 0;
    if (this.delayed) { this.delayed.remove(); this.delayed = null; }
    this.game.hud.subtitle(null);
    this.game.hud.banner('MISSÃO FALHOU', `${reason}. Voltando ao último checkpoint…`, 3.4, 'bad');
    this.game.audio.play('lose', { vol: 0.5 });
    setTimeout(() => this.game.mode === this && this.game.hud.fade(true), 2600);
  }

  onKill(victim, killer, weapon, head) {
    if (victim.isPlayer) { this.fail('Você caiu em combate'); return; }
    if (killer && killer.isPlayer) { this.stats.kills++; if (head) this.stats.heads++; }
    if (victim.tag === 'Kraken') this.say('corvo', 'O grandão caiu! Alguém tira uma foto.');
    if (victim.tag === 'Gralha') this.say('corvo', 'Gralha fora do ninho.');
  }

  // ---------- Objetivos dos bots ----------
  botGoal(bot) {
    const g = this.game, a = bot.actor, me = g.player.actor;
    const s = this.mission.steps[Math.max(0, this.step)];
    if (a.team === 'alfa') {
      if (s.type === 'defend') {
        const spot = a.brain.ally < 0 ? P(-5.6, -9.2) : P(3.6, -9);
        return { pos: g.world.nav.snap(spot.x, spot.z), look: P(a.brain.ally < 0 ? -14 : 16, -9) };
      }
      const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw);
      const d = dist2d(a.pos, me.pos);
      // Aliados muito longe reaparecem atrás do jogador.
      if (d > 26) { const p = g.world.nav.snap(me.pos.x - fx * 4, me.pos.z - fz * 4); a.pos.set(p.x, p.y, p.z); bot.path = null; }
      const tx = me.pos.x - fx * 2.4 + rx * a.brain.ally * 2.0, tz = me.pos.z - fz * 2.4 + rz * a.brain.ally * 2.0;
      const follow = bot.follow && dist2d(bot.follow, { x: tx, z: tz }) < 2.2 ? bot.follow : (bot.follow = g.world.nav.snap(tx, tz));
      return { pos: follow, arrive: 1.2, run: d > 5, look: _look.set(me.pos.x + fx * 20, 0, me.pos.z + fz * 20) };
    }
    // Inimigos
    const heard = bot.heard && g.time - bot.heard.t < 8;
    if (a.wave) return { pos: s.type === 'defend' ? (bot.waveSpot || (bot.waveSpot = g.world.nav.randomNear(P(...s.pos), 4))) : me.pos, run: false, arrive: 1.2 };
    if (a.tag === 'Kraken') return { pos: bot.alerted ? me.pos : bot.home, walk: true, arrive: 6 };
    if (bot.opts.holdPosition) return { pos: bot.home, look: me.pos };
    if (heard) return { pos: g.world.nav.snap(bot.heard.pos.x, bot.heard.pos.z), run: false, arrive: 2 };
    if (bot.patrol) {
      if (!bot.leg) bot.leg = bot.patrol;
      if (dist2d(a.pos, bot.leg) < 1) bot.leg = bot.leg === bot.patrol ? bot.home : bot.patrol;
      return { pos: bot.leg, walk: true, arrive: 0.8 };
    }
    return { pos: bot.home, look: P(-32, bot.home.z) };
  }

  hud() {
    const g = this.game;
    const h = { timer: '', sub: '', objective: [], markers: [], progress: this.progress, prompt: this.prompt, buy: this.phase === 'buy', buyPhase: this.phase === 'buy' };
    if (this.step < 0) return h;
    const s = this.mission.steps[this.step];
    h.objective = [s.text];
    if (s.type === 'defend') h.objective.push(`Restam ${Math.max(0, Math.ceil(s.duration - this.stepT))} s`);
    h.stepInfo = `Objetivo ${this.step + 1} de ${this.mission.steps.length}`;
    if (this.countdown !== null) { h.timer = `${(Math.max(0, this.countdown) / 60) | 0}:${String(Math.max(0, this.countdown | 0) % 60).padStart(2, '0')}`; h.urgent = this.countdown < 30; }
    if (s.type === 'kill') {
      const t = g.actors.find((a) => a.tag === s.tag && a.alive);
      if (t) {
        h.markers.push({ pos: t.pos, label: s.label, color: '#ff5a45', y: 2.2 });
        if (s.boss) h.boss = { name: 'KRAKEN', p: t.hp / t.maxHp };
      }
    } else if (this.phase === 'play') h.markers.push({ pos: P(...s.pos), label: s.label, color: '#ffd23c' });
    return h;
  }

  dispose() { this.game.audio.hush(); this.delayed = null; }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _look = new THREE.Vector3();
