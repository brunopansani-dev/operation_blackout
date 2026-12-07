// Modos 4x4 (Busca e Destruição, Team Deathmatch, Dominação) e Treinamento.
import * as THREE from 'three';
import { Actor, gunState } from './actor.js';
import { Bot } from './ai.js';
import { botBuy, resetLoadout, purchase } from './economy.js';
import { BOT_NAMES, TEAMS, MAX_MONEY } from './config.js';
import { rayBox } from './physics.js';
import { textTexture } from './textures.js';

const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a) => a[(Math.random() * a.length) | 0];
const V = (a) => new THREE.Vector3(a[0], 0, a[1]);
const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const enemyOf = (t) => (t === 'alfa' ? 'omega' : 'alfa');
export const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };

export const MODE_INFO = {
  snd: { name: 'Busca e Destruição', desc: 'Rodadas sem renascimento. Atacantes plantam a bomba no ponto A ou B; defensores impedem ou desarmam.' },
  tdm: { name: 'Team Deathmatch', desc: 'Combate direto com renascimento. A primeira equipe a 30 abates vence.' },
  dom: { name: 'Dominação', desc: 'Capture e segure os pontos A, B e C. Vence quem chegar a 200 pontos.' },
};

export class MatchMode {
  constructor(game, cfg) {
    this.game = game; this.cfg = cfg; this.type = cfg.type;
    this.my = cfg.team || 'alfa';
    this.score = { alfa: 0, omega: 0 };
    this.round = 0; this.phase = 'buy'; this.timer = 0; this.over = false;
    this.lossStreak = { alfa: 0, omega: 0 };
    this.roundsToWin = cfg.rounds || 5;
    this.attackers = cfg.side === 'defend' ? enemyOf(this.my) : this.my;
    this.spec = null;
  }

  init() {
    const g = this.game;
    const names = { alfa: shuffle([...BOT_NAMES.alfa]), omega: shuffle([...BOT_NAMES.omega]) };
    const pa = g.createPlayer({ name: 'Você', team: this.my });
    pa.money = this.cfg.startMoney;
    for (const team of ['alfa', 'omega']) {
      const n = team === this.my ? 3 : 4;
      for (let i = 0; i < n; i++) {
        const a = new Actor(g, { name: names[team][i], team });
        a.money = this.cfg.startMoney;
        g.actors.push(a);
        new Bot(g, a, this.cfg.difficulty);
      }
    }
    this.makeBombModel();
    if (this.type === 'snd') this.startRound();
    else this.startContinuous();
  }

  makeBombModel() {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.3), new THREE.MeshStandardMaterial({ color: 0x3a4030, roughness: 0.6, metalness: 0.4 }));
    body.position.y = 0.07; body.castShadow = true;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 0.1), new THREE.MeshStandardMaterial({ color: 0x001100, emissive: 0x30ff80, emissiveIntensity: 2 }));
    screen.position.set(-0.06, 0.15, 0);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2010, emissiveIntensity: 5 }));
    led.position.set(0.13, 0.16, 0);
    grp.add(body, screen, led);
    grp.visible = false;
    this.game.world.scene.add(grp);
    this.bombModel = grp; this.bombLed = led;
  }

  spawnTeam(team, spawnKey) {
    const g = this.game, d = g.world.data;
    const spots = shuffle(d.spawns[spawnKey].slice(0, 6));
    let i = 0;
    for (const a of g.actors.filter((x) => x.team === team)) {
      const [x, z] = spots[i++ % spots.length];
      const p = g.world.nav.snap(x, z);
      a.spawn(p.x, p.z, d.spawnYaw[spawnKey], p.y);
    }
  }

  // ---------- Busca e Destruição ----------
  startRound() {
    const g = this.game;
    this.round++;
    g.clearRound();
    this.phase = 'buy'; this.timer = 15; g.frozen = true;
    for (const a of g.actors) {
      if (!a.alive || this.freshLoadouts) resetLoadout(a);
      if (!a.alive) a.removeModel();
      if (!a.isPlayer && !a.model) a.createModel();
    }
    this.freshLoadouts = false;
    this.spawnTeam(this.attackers, 'alfa');
    this.spawnTeam(enemyOf(this.attackers), 'omega');
    for (const a of g.actors) {
      a.refill(); a.slot = a.bestSlot(); a.modelGun = null;
      if (a.brain) { a.brain.reset(); botBuy(a); }
      else g.player.reset();
    }
    // Plano da rodada
    this.attackSite = Math.random() < 0.5 ? 'A' : 'B';
    const defs = shuffle(g.actors.filter((a) => a.team !== this.attackers && !a.isPlayer));
    defs.forEach((a, i) => { a.brain.assign = ['A', 'B', 'A', 'B', 'mid'][i % 5]; a.brain.holdSpot = null; });
    // Atacantes se juntam em um ponto e avançam juntos.
    const stages = g.world.data.stages[this.attackSite];
    this.stage = V(stages[(Math.random() * stages.length) | 0]);
    this.execute = false;
    for (const a of g.actors) if (a.brain) {
      a.brain.edge = a.team === this.attackers ? 0.95 : 1.05;
      a.brain.passed = false; a.brain.plantSpot = null; a.brain.holdUntil = 0;
      if (a.team === this.attackers) a.brain.holdSpot = null;
    }
    const atk = g.actors.filter((a) => a.team === this.attackers);
    const me = atk.find((a) => a.isPlayer);
    const carrier = me && Math.random() < 0.5 ? me : pick(atk.filter((a) => !a.isPlayer));
    this.bomb = { state: 'carried', carrier, pos: new THREE.Vector3(), timer: 40, plant: 0, defuse: 0, defuser: null, site: null, beep: 0 };
    this.bombModel.visible = false;
    this.spec = null;
    const attacking = this.my === this.attackers;
    g.hud.banner(`RODADA ${this.round}`, attacking ? 'ATAQUE: plante a bomba em A ou B' : 'DEFESA: proteja os pontos A e B', 3);
    if (carrier === me) g.hud.toast('Você está com a bomba. Plante em A ou B segurando a tecla de interagir.', 6);
    g.openBuy(true);
  }

  goLive() {
    const g = this.game;
    this.phase = 'live'; this.timer = 100; g.frozen = false;
    g.closeBuy();
    g.hud.banner('VÁ!', '', 1.2);
    g.audio.say(this.my === this.attackers ? 'Vamos. Plantar a bomba.' : 'Segurem as posições.');
  }

  endRound(winner, reason) {
    if (this.phase === 'end') return;
    const g = this.game;
    this.phase = 'end'; this.timer = 5.5;
    this.score[winner]++;
    const loser = enemyOf(winner);
    this.lossStreak[loser]++; this.lossStreak[winner] = 0;
    for (const a of g.actors) {
      const money = a.team === winner ? 3250 : 1900 + Math.min(3, this.lossStreak[loser] - 1) * 500;
      a.money = Math.min(MAX_MONEY, a.money + money);
    }
    const mine = winner === this.my;
    g.hud.banner(mine ? 'RODADA VENCIDA' : 'RODADA PERDIDA', reason, 4.5, mine ? 'good' : 'bad');
    g.audio.play(mine ? 'win' : 'lose', { vol: 0.5 });
    if (this.score[winner] >= this.roundsToWin) this.matchOverT = 3.5;
  }

  swapSides() {
    this.attackers = enemyOf(this.attackers);
    this.freshLoadouts = true;
    this.lossStreak = { alfa: 0, omega: 0 };
    for (const a of this.game.actors) a.money = this.cfg.startMoney;
    this.game.hud.toast('Intervalo: os lados foram trocados.', 5);
  }

  updateSnd(dt) {
    const g = this.game, b = this.bomb;
    this.timer -= dt;
    if (this.phase === 'buy') { if (this.timer <= 0) this.goLive(); return; }
    if (this.phase === 'end') {
      if (this.matchOverT !== undefined) {
        this.matchOverT -= dt;
        if (this.matchOverT <= 0) this.finish();
      } else if (this.timer <= 0) {
        if (this.round === this.roundsToWin - 1) this.swapSides();
        this.startRound();
      }
      if (b.state === 'planted') this.bombModel.visible = false;
      return;
    }
    const atk = this.attackers, def = enemyOf(atk);
    if (!this.execute) {
      const bots = g.actors.filter((a) => a.team === atk && a.alive && a.brain);
      const ready = bots.filter((a) => dist2d(a.pos, this.stage) < 5).length;
      if (ready >= Math.max(1, bots.length - 1) || this.timer < 68) this.launchAttack(bots);
    }
    const alive = (t) => g.actors.filter((a) => a.team === t && a.alive).length;

    // Bomba largada / recolhida
    if (b.state === 'carried' && !b.carrier.alive) { b.state = 'dropped'; b.pos.copy(b.carrier.pos); b.carrier = null; if (this.my === atk) g.hud.toast('A bomba caiu!', 3); }
    if (b.state === 'dropped') {
      for (const a of g.actors) if (a.team === atk && a.alive && dist2d(a.pos, b.pos) < 1.2) {
        b.state = 'carried'; b.carrier = a;
        if (a.isPlayer) g.hud.toast('Você pegou a bomba.', 3);
        break;
      }
    }
    this.bombModel.visible = b.state === 'dropped' || b.state === 'planted';
    if (this.bombModel.visible) this.bombModel.position.copy(b.pos);

    // Plantar
    const pl = g.player.actor;
    const use = g.input.enabled && !g.uiOpen && g.input.held('use');
    this.progress = null;
    if (b.state === 'carried') {
      const c = b.carrier;
      const site = this.siteAt(c.pos);
      const still = c.onGround && Math.hypot(c.vel.x, c.vel.z) < 1.5;
      const doing = site && still && (c.isPlayer ? use : !c.brain.visible && c.brain.goal && c.brain.goal.action === 'plant');
      if (doing) {
        if (b.plant === 0) g.audio.play('magin', { pos: c.pos, vol: 0.8 });
        b.plant += dt;
        if (c.isPlayer) this.progress = { label: `Plantando no ponto ${site}…`, p: b.plant / 3.2 };
        if (b.plant >= 3.2) this.plantBomb(c, site);
      } else b.plant = 0;
    } else if (b.state === 'planted') {
      b.timer -= dt;
      b.beep -= dt;
      if (b.beep <= 0) { b.beep = Math.max(0.12, b.timer / 40); g.audio.play('beep', { pos: b.pos, vol: 1.4, jitter: 0 }); this.ledT = 0.08; }
      this.ledT -= dt; this.bombLed.visible = this.ledT > 0;
      // Desarmar
      let d = b.defuser;
      const can = (a) => a.alive && a.team === def && dist2d(a.pos, b.pos) < 1.7 && Math.abs(a.pos.y - b.pos.y) < 1.2
        && (a.isPlayer ? use : !a.brain.visible && a.brain.goal && a.brain.goal.action === 'defuse');
      if (!d || !can(d)) {
        d = g.actors.find(can) || null;
        b.defuser = d; b.defuse = 0;
        if (d) g.audio.play('magout', { pos: b.pos, vol: 1 });
      }
      if (d) {
        const need = d.inv.kit ? 3.5 : 7;
        b.defuse += dt;
        if (d.isPlayer) this.progress = { label: 'Desarmando…', p: b.defuse / need };
        if (b.defuse >= need) {
          b.state = 'defused'; d.score += 3; d.money = Math.min(MAX_MONEY, d.money + 300);
          g.audio.play('defused', { vol: 0.7 }); g.audio.say('Bomba desarmada.');
          this.endRound(def, 'A bomba foi desarmada');
          return;
        }
      }
      if (b.timer <= 0) {
        b.state = 'exploded';
        this.bombModel.visible = false;
        g.explodeAt(b.pos.clone(), 14, 300, null);
        g.effects.explosion(b.pos.clone().add(new THREE.Vector3(1.5, 1, 0)));
        this.endRound(atk, 'A bomba explodiu');
        return;
      }
    }

    if (b.state === 'planted') {
      if (alive(def) === 0) this.endRound(atk, 'Defensores eliminados');
    } else if (alive(atk) === 0) this.endRound(def, 'Atacantes eliminados');
    else if (alive(def) === 0) this.endRound(atk, 'Defensores eliminados');
    else if (this.timer <= 0) this.endRound(def, 'O tempo acabou');

    // Desistir de assistir
    if (!pl.alive && this.phase === 'live') this.updateSpectator();
  }

  // Início da investida: fumaça e granada na entrada do ponto.
  launchAttack(bots) {
    this.execute = true;
    const site = this.game.world.data.sites[this.attackSite];
    let smoke = 1, frag = 1;
    for (const a of bots) {
      if (smoke && a.inv.smoke > 0) { a.brain.lob('smoke', new THREE.Vector3(site.x + 6, 0, site.z)); smoke = 0; }
      else if (frag && a.inv.frag > 0 && Math.random() < 0.6) { a.brain.lob('frag', site); frag = 0; }
    }
  }

  siteAt(p) {
    const s = this.game.world.data.sites;
    for (const k of ['A', 'B']) if (dist2d(p, s[k]) < 3.8) return k;
    return null;
  }

  plantBomb(c, site) {
    const g = this.game, b = this.bomb;
    b.state = 'planted'; b.site = site; b.pos.copy(c.pos); b.timer = 40; b.carrier = null;
    c.score += 2; c.money = Math.min(MAX_MONEY, c.money + 300);
    this.timer = 40;
    g.audio.play('planted', { vol: 0.8 });
    g.audio.say(`Bomba plantada no ponto ${site}.`);
    g.hud.banner('BOMBA PLANTADA', `Ponto ${site}`, 2.5, this.my === this.attackers ? 'good' : 'bad');
    g.audio.setBaseIntensity(0.85);
    for (const a of g.actors) if (a.brain) a.brain.holdSpot = null;
  }

  // ---------- Modos contínuos ----------
  startContinuous() {
    const g = this.game;
    this.phase = 'buy'; this.timer = 12; g.frozen = true;
    this.spawnTeam('alfa', 'alfa'); this.spawnTeam('omega', 'omega');
    for (const a of g.actors) {
      if (a.brain) botBuy(a);
      a.respawnT = 0;
    }
    g.player.reset();
    if (this.type === 'dom') this.makePoints();
    g.hud.banner(MODE_INFO[this.type].name.toUpperCase(), 'Escolha seu equipamento', 3);
    g.openBuy(true);
  }

  goContinuous() {
    const g = this.game;
    this.phase = 'live'; this.timer = this.type === 'tdm' ? 480 : 600; g.frozen = false;
    g.closeBuy();
    this.saveLoadout(g.player.actor);
    for (const a of g.actors) if (a.brain) this.saveLoadout(a);
    g.hud.banner('VÁ!', '', 1.2);
  }

  saveLoadout(a) {
    a.loadout = {
      primary: a.inv.primary && a.inv.primary.id, secondary: a.inv.secondary && a.inv.secondary.id,
      frag: a.inv.frag, flash: a.inv.flash, smoke: a.inv.smoke, medkit: a.inv.medkit, armor: a.armor, helmet: a.helmet,
    };
  }

  respawn(a) {
    const g = this.game, d = g.world.data;
    // Escolhe o ponto de renascimento mais distante dos inimigos.
    let best = null, bd = -1;
    for (const [x, z] of shuffle([...d.spawns[a.team]])) {
      let near = 999;
      for (const e of g.actors) if (e.alive && e.team !== a.team) near = Math.min(near, Math.hypot(e.pos.x - x, e.pos.z - z));
      if (near > bd) { bd = near; best = [x, z]; }
    }
    const p = g.world.nav.snap(best[0], best[1]);
    const L = a.loadout || {};
    resetLoadout(a);
    if (L.secondary) a.inv.secondary = gunState(L.secondary);
    if (L.primary) a.inv.primary = gunState(L.primary);
    for (const k of ['frag', 'flash', 'smoke', 'medkit']) a.inv[k] = L[k] || 0;
    a.armor = L.armor ? 100 : 0; a.helmet = !!L.helmet;
    a.slot = a.bestSlot(); a.modelGun = null;
    if (!a.isPlayer) { a.removeModel(); a.createModel(); }
    a.spawn(p.x, p.z, d.spawnYaw[a.team], p.y);
    a.spawnShield = 2;
    a.buyWindow = 12;
    if (a.brain) { a.brain.reset(); if (!a.inv.primary || Math.random() < 0.3) { botBuy(a); this.saveLoadout(a); } }
    else g.player.reset();
  }

  makePoints() {
    const g = this.game;
    this.points = Object.entries(g.world.data.points).map(([name, pos]) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.1, 3.4, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2; ring.position.set(pos.x, 0.06, pos.z);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 2.2, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      beam.position.set(pos.x, 1.1, pos.z);
      g.world.scene.add(ring, beam);
      return { name, pos, owner: null, prog: 0, by: null, ring, beam };
    });
  }

  updateContinuous(dt) {
    const g = this.game;
    this.timer -= dt;
    if (this.phase === 'buy') { if (this.timer <= 0) this.goContinuous(); return; }
    if (this.phase === 'end') { this.matchOverT -= dt; if (this.matchOverT <= 0) this.finish(); return; }

    for (const a of g.actors) {
      if (a.alive) {
        a.spawnShield = Math.max(0, a.spawnShield - dt); a.buyWindow = Math.max(0, (a.buyWindow || 0) - dt);
      } else {
        a.respawnT -= dt;
        if (a.respawnT <= 0) this.respawn(a);
      }
    }
    this.progress = null;
    if (this.type === 'dom') {
      this.domT = (this.domT || 0) + dt;
      for (const p of this.points) {
        let na = 0, no = 0;
        for (const a of g.actors) if (a.alive && dist2d(a.pos, p.pos) < 3.4) (a.team === 'alfa' ? na++ : no++);
        const only = na && !no ? 'alfa' : no && !na ? 'omega' : null;
        if (only && only !== p.owner) {
          if (p.by !== only) { p.by = only; p.prog = 0; }
          p.prog += dt * (0.16 + 0.06 * Math.min(3, only === 'alfa' ? na : no));
          if (p.prog >= 1) {
            p.owner = only; p.prog = 0; p.by = null;
            g.audio.play('objective', { vol: 0.5 });
            g.hud.toast(`${TEAMS[only].short} capturou o ponto ${p.name}`, 3);
            for (const a of g.actors) if (a.alive && a.team === only && dist2d(a.pos, p.pos) < 3.4) { a.score += 2; a.money = Math.min(MAX_MONEY, a.money + 300); }
          }
        } else if (!only && !na && !no) p.prog = Math.max(0, p.prog - dt * 0.15);
        const col = p.owner ? TEAMS[p.owner].hex : 0xcfd6dd;
        p.ring.material.color.setHex(col); p.beam.material.color.setHex(col);
        const me = g.player.actor;
        if (me.alive && dist2d(me.pos, p.pos) < 3.4 && p.owner !== me.team) {
          this.progress = { label: p.by === me.team ? `Capturando ${p.name}…` : `Ponto ${p.name} em disputa`, p: p.by === me.team ? p.prog : 0 };
        }
      }
      if (this.domT >= 1) {
        this.domT -= 1;
        for (const p of this.points) if (p.owner) this.score[p.owner]++;
      }
    }
    const limit = this.type === 'tdm' ? 30 : 200;
    if (this.score.alfa >= limit || this.score.omega >= limit || this.timer <= 0) {
      this.phase = 'end'; this.matchOverT = 2.5; g.frozen = true;
      const w = this.score.alfa === this.score.omega ? null : this.score.alfa > this.score.omega ? 'alfa' : 'omega';
      g.hud.banner(w === this.my ? 'VITÓRIA' : w ? 'DERROTA' : 'EMPATE', '', 2.5, w === this.my ? 'good' : 'bad');
    }
    if (!g.player.actor.alive) this.updateSpectator(true);
  }

  updateSpectator(respawning = false) {
    const g = this.game, me = g.player.actor;
    if (respawning || me.deadT < 2.2) { this.spec = null; return; }
    const allies = g.actors.filter((a) => a.alive && a.team === me.team && !a.isPlayer);
    if (!this.spec || !this.spec.alive) this.spec = allies[0] || null;
    if (this.spec && g.input.mousePressed[0]) this.spec = allies[(allies.indexOf(this.spec) + 1) % allies.length];
  }

  finish() {
    if (this.over) return;
    this.over = true;
    const mine = this.score[this.my], theirs = this.score[enemyOf(this.my)];
    this.game.endScreen({
      title: mine > theirs ? 'VITÓRIA' : mine < theirs ? 'DERROTA' : 'EMPATE',
      good: mine >= theirs,
      sub: `${MODE_INFO[this.type].name}  ·  ${mine} x ${theirs}`,
      board: true,
    });
  }

  update(dt) {
    if (this.over) return;
    if (this.type === 'snd') this.updateSnd(dt); else this.updateContinuous(dt);
    // Intensidade da trilha conforme a situação
    if (this.phase === 'buy') this.game.audio.setBaseIntensity(0.1);
    else if (!(this.type === 'snd' && this.bomb.state === 'planted')) this.game.audio.setBaseIntensity(0.28);
  }

  skipBuy() {
    if (this.phase !== 'buy') return;
    if (this.type === 'snd') this.goLive(); else this.goContinuous();
  }

  canBuy() {
    const me = this.game.player.actor;
    if (this.phase === 'buy') return true;
    if (this.type === 'snd') {
      const k = me.team === this.attackers ? 'alfa' : 'omega';
      const [x, z] = this.game.world.data.spawns[k][0];
      return me.alive && this.phase === 'live' && this.timer > 85 && Math.hypot(me.pos.x - x, me.pos.z - z) < 12;
    }
    return !me.alive || me.buyWindow > 0;
  }

  onBuy() { if (this.type !== 'snd' && this.phase === 'live') this.saveLoadout(this.game.player.actor); }

  onKill(victim, killer) {
    const g = this.game;
    if (this.type !== 'snd') {
      victim.respawnT = 4;
      if (this.type === 'tdm' && killer && killer.team !== victim.team && this.phase === 'live') this.score[killer.team]++;
      if (victim.isPlayer) g.hud.toast('Renascendo em instantes. Aperte B para trocar o equipamento.', 3.5);
    } else if (this.bomb.defuser === victim) { this.bomb.defuser = null; this.bomb.defuse = 0; }
  }

  // ---------- Objetivos dos bots ----------
  botGoal(bot) {
    const g = this.game, a = bot.actor, d = g.world.data;
    if (this.type === 'tdm') {
      if (!bot.roam || dist2d(a.pos, bot.roam) < 1.5 || g.time > bot.roamUntil) {
        const enemies = g.actors.filter((e) => e.alive && e.team !== a.team);
        bot.roam = enemies.length && Math.random() < 0.55 ? g.world.nav.randomNear(pick(enemies).pos, 8) : g.world.nav.randomNear(V(pick(d.hotspots)), 3);
        bot.roamUntil = g.time + 9 + Math.random() * 6;
      }
      return { pos: bot.roam };
    }
    if (this.type === 'dom') {
      if (!bot.point || g.time > bot.roamUntil) {
        const wanted = this.points.filter((p) => p.owner !== a.team);
        const list = wanted.length ? wanted : this.points;
        list.sort((p, q) => dist2d(a.pos, p.pos) - dist2d(a.pos, q.pos));
        bot.point = Math.random() < 0.65 ? list[0] : pick(this.points);
        bot.roamUntil = g.time + 8 + Math.random() * 8;
        bot.spot = g.world.nav.randomNear(bot.point.pos, 2.6);
      }
      return { pos: bot.spot, look: bot.point.pos, arrive: 0.9 };
    }
    // Busca e Destruição
    const b = this.bomb;
    const atk = a.team === this.attackers;
    const spot = (key) => {
      if (!bot.holdSpot || bot.holdKey !== key) {
        const taken = g.actors.map((o) => o.brain && o !== a && o.team === a.team && o.brain.holdSpot).filter(Boolean);
        const free = d.holds[key].filter(([x, z]) => !taken.some((t) => Math.hypot(t.x - x, t.z - z) < 2));
        bot.holdSpot = g.world.nav.snap(...pick(free.length ? free : d.holds[key]));
        bot.holdKey = key; bot.holdUntil = g.time + 10 + Math.random() * 14;
      }
      return bot.holdSpot;
    };
    if (b.state === 'planted') {
      if (!atk) {
        const others = g.actors.filter((o) => o.alive && o.team === a.team && o !== a);
        const mine = dist2d(a.pos, b.pos);
        const closest = others.every((o) => o.isPlayer ? dist2d(o.pos, b.pos) > 4 : dist2d(o.pos, b.pos) >= mine);
        if (closest) return { pos: b.pos, arrive: 1.2, urgent: b.timer < 18, action: dist2d(a.pos, b.pos) < 1.6 ? 'defuse' : null, run: true, look: b.pos };
        return { pos: g.world.nav.snap(b.pos.x + Math.sin(a.id * 2.4) * 4, b.pos.z + Math.cos(a.id * 2.4) * 4), look: b.pos };
      }
      return { pos: spot(b.site), look: b.pos, crouch: a.id % 2 === 0 };
    }
    if (atk) {
      if (b.state === 'dropped') {
        const mates = g.actors.filter((o) => o.alive && o.team === a.team && o.brain);
        mates.sort((p, q) => dist2d(p.pos, b.pos) - dist2d(q.pos, b.pos));
        if (mates[0] === a) return { pos: b.pos, arrive: 0.6, urgent: true };
      }
      const site = d.sites[this.attackSite];
      if (b.carrier === a) {
        const near = dist2d(a.pos, site) < 3.2;
        if (!bot.plantSpot || bot.plantKey !== this.attackSite) { bot.plantSpot = g.world.nav.randomNear(site, 2); bot.plantKey = this.attackSite; }
        return { pos: bot.plantSpot, arrive: 0.8, action: near ? 'plant' : null, urgent: this.timer < 45, run: true };
      }
      if (!this.execute) {
        return { pos: g.world.nav.snap(this.stage.x + Math.sin(a.id * 2.1) * 1.8, this.stage.z + Math.cos(a.id * 2.1) * 1.8), look: site, arrive: 1.2 };
      }
      if (dist2d(a.pos, site) < 9) return { pos: spot(this.attackSite), look: d.spawns.omega[0] && V(d.spawns.omega[0]) };
      return { pos: g.world.nav.snap(site.x + Math.sin(a.id * 1.9) * 3.5, site.z + Math.cos(a.id * 1.9) * 3.5) };
    }
    // Defesa
    if (bot.holdUntil && g.time > bot.holdUntil) { bot.holdSpot = null; bot.holdUntil = 0; if (Math.random() < 0.2) bot.assign = pick(['A', 'B', 'mid']); }
    const key = bot.assign || 'A';
    const look = key === 'mid' ? new THREE.Vector3(-10, 0, 0) : V(d.stages[key][0]);
    return { pos: spot(key), look, crouch: a.id % 3 === 0 };
  }

  hud() {
    const g = this.game, my = this.my, en = enemyOf(my);
    const h = {
      left: { label: TEAMS[my].short, value: this.score[my], color: TEAMS[my].color },
      right: { label: TEAMS[en].short, value: this.score[en], color: TEAMS[en].color },
      timer: fmtTime(this.timer), sub: '', objective: [], markers: [], progress: this.progress,
      buy: this.canBuy(), buyPhase: this.phase === 'buy',
    };
    const me = g.player.actor;
    if (this.type === 'snd') {
      const attacking = me.team === this.attackers, b = this.bomb;
      h.sub = `Rodada ${this.round} · primeiro a ${this.roundsToWin}`;
      h.alive = [g.actors.filter((a) => a.team === my && a.alive).length, g.actors.filter((a) => a.team === en && a.alive).length];
      if (b.state === 'planted') { h.timer = fmtTime(b.timer); h.urgent = true; h.objective = [attacking ? 'Defenda a bomba até explodir' : 'Desarme a bomba']; }
      else h.objective = attacking ? [b.carrier === me ? 'Plante a bomba em A ou B' : `Apoie o ataque no ponto ${this.attackSite}`] : ['Defenda os pontos A e B'];
      if (b.state === 'planted') h.markers.push({ pos: b.pos, label: 'BOMBA', color: '#ff4438' });
      else for (const k of ['A', 'B']) h.markers.push({ pos: g.world.data.sites[k], label: k, color: k === 'A' ? '#ff6a58' : '#ffb640', small: true });
      if (b.state === 'dropped' && attacking) h.markers.push({ pos: b.pos, label: 'BOMBA', color: '#ffd23c' });
      h.hasBomb = b.carrier === me;
      if (b.state === 'carried' && b.carrier === me && this.siteAt(me.pos)) h.prompt = 'Segure [use] para plantar';
      if (b.state === 'planted' && !attacking && me.alive && dist2d(me.pos, b.pos) < 1.7) h.prompt = 'Segure [use] para desarmar';
    } else if (this.type === 'tdm') {
      h.sub = 'Primeiro a 30 abates'; h.objective = ['Elimine a equipe inimiga'];
    } else {
      h.sub = 'Primeiro a 200 pontos'; h.objective = ['Capture e segure os pontos'];
      for (const p of this.points) h.markers.push({ pos: p.pos, label: p.name, color: p.owner ? TEAMS[p.owner].color : '#e8edf2' });
      h.points = this.points.map((p) => ({ name: p.name, color: p.owner ? TEAMS[p.owner].color : '#7a828c', prog: p.prog }));
    }
    if (this.phase === 'buy') h.sub = 'Fase de compra · [Enter] para começar';
    if (!me.alive && this.type !== 'snd') h.prompt = `Renascendo em ${Math.max(0, Math.ceil(me.respawnT))}…`;
    if (!me.alive && this.spec) h.prompt = `Assistindo ${this.spec.name} · clique para trocar`;
    return h;
  }

  dispose() {}
}

// ======================= TREINAMENTO =======================
export class TrainingMode {
  constructor(game) {
    this.game = game; this.my = 'alfa';
    this.stats = { shots: 0, hits: 0, heads: 0 };
    this.course = { running: false, t: 0, best: null };
    this.targets = []; this.floats = []; this.sparring = false;
  }

  init() {
    const g = this.game;
    const me = g.createPlayer({ name: 'Você', team: 'alfa' });
    me.money = 99999;
    me.spawn(-2, 2, 0.35);
    me.inv.primary = gunState('lince'); me.slot = 'primary';
    me.inv.frag = 2; me.inv.flash = 2; me.inv.smoke = 1; me.inv.medkit = 2;
    for (const t of g.world.data.targets) this.makeTarget(t);
    g.hud.banner('CENTRO DE TREINAMENTO', 'Teste armas, mira e movimentação', 3.5);
    g.hud.toast('[buy] abre a armaria · H chama ou dispensa parceiros de treino', 8);
    g.audio.setBaseIntensity(0.05);
  }

  makeTarget(t) {
    const grp = new THREE.Group();
    const tex = textTexture('◎', { w: 256, h: 256, color: '#ff5a30', font: 'bold 190px sans-serif' });
    const m = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8, emissive: 0x222018 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.86, 0.06), m); torso.position.y = 1.0;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 24).rotateX(Math.PI / 2), m); head.position.y = 1.62;
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.46), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    mark.position.set(0, 1.05, 0.035);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.58, 0.08), new THREE.MeshStandardMaterial({ color: 0x333333 })); post.position.y = 0.29;
    grp.add(torso, head, mark, post);
    torso.castShadow = head.castShadow = true;
    grp.position.set(t.x, 0, t.z);
    this.game.world.scene.add(grp);
    this.targets.push({ grp, x: t.x, z: t.z, move: t.move || 0, hp: 100, down: 0, cx: t.x });
  }

  shootTargets(actor, def, ox, oy, oz, dir, maxDist, travelled) {
    if (!actor.isPlayer) return;
    let best = maxDist, hit = null, head = false;
    for (const t of this.targets) {
      if (t.down > 0) continue;
      const h = rayBox(ox, oy, oz, dir.x, dir.y, dir.z, t.cx - 0.16, 1.45, t.z - 0.05, t.cx + 0.16, 1.79, t.z + 0.05);
      const b = rayBox(ox, oy, oz, dir.x, dir.y, dir.z, t.cx - 0.29, 0.57, t.z - 0.05, t.cx + 0.29, 1.43, t.z + 0.05);
      const m = Math.min(h, b);
      if (m < best) { best = m; hit = t; head = h < b; }
    }
    if (!hit) return;
    const d = travelled + best;
    let dmg = def.damage * Math.max(0.65, 1 - Math.max(0, d - (def.range || 5)) / ((def.range || 5) * 2.5));
    if (head) dmg *= def.headMult || 2;
    this.stats.hits++; if (head) this.stats.heads++;
    const point = new THREE.Vector3(ox + dir.x * best, oy + dir.y * best, oz + dir.z * best);
    this.hurtTarget(hit, dmg, point, head, d);
  }

  hurtTarget(t, dmg, point, head, d) {
    const g = this.game;
    t.hp -= dmg;
    g.effects.impact(point, new THREE.Vector3(0, 0, 1), 'wood', false);
    g.hud.hitmarker(head, t.hp <= 0);
    g.audio.play(head ? 'headshot' : 'hit', { vol: 0.5 });
    g.hud.damageNumber(point, Math.round(dmg), head);
    this.last = `${Math.round(dmg)} de dano a ${d.toFixed(0)} m${head ? ' (cabeça)' : ''}`;
    if (t.hp <= 0) { t.down = 2.2; g.audio.play('ping', { pos: point, vol: 1 }); }
  }

  blastTargets(pos, radius) {
    for (const t of this.targets) {
      if (t.down > 0) continue;
      const d = Math.hypot(t.cx - pos.x, t.z - pos.z);
      if (d < radius) this.hurtTarget(t, 115 * (1 - d / radius), new THREE.Vector3(t.cx, 1.3, t.z), false, d);
    }
  }

  toggleSparring() {
    const g = this.game;
    this.sparring = !this.sparring;
    if (this.sparring) {
      for (const [x, z] of g.world.data.spawns.omega.slice(0, 3)) {
        const a = new Actor(g, { name: pick(BOT_NAMES.omega), team: 'omega' });
        a.inv.primary = gunState('vespa'); a.slot = 'primary';
        a.spawn(x, z, Math.PI / 2);
        g.actors.push(a); new Bot(g, a, 'recruta');
      }
      g.hud.toast('Parceiros de treino ativos (munição real, cuidado).', 4);
    } else {
      for (const a of g.actors.filter((x) => !x.isPlayer)) a.removeModel();
      g.actors = g.actors.filter((x) => x.isPlayer);
      g.hud.toast('Parceiros de treino dispensados.', 3);
    }
  }

  onShot(actor) { if (actor.isPlayer) this.stats.shots += 1; }
  canBuy() { return true; }
  onBuy() {}
  skipBuy() {}
  onKill(victim) { if (!victim.isPlayer) victim.respawnT = 4; else victim.respawnT = 3; }

  botGoal(bot) {
    const g = this.game;
    if (!bot.roam || dist2d(bot.actor.pos, bot.roam) < 1.5 || g.time > bot.roamUntil) {
      bot.roam = Math.random() < 0.5 ? g.world.nav.randomNear(g.player.actor.pos, 7) : g.world.nav.randomNear(V(pick(g.world.data.hotspots)), 3);
      bot.roamUntil = g.time + 8;
    }
    return { pos: bot.roam, run: false };
  }

  update(dt) {
    const g = this.game, me = g.player.actor;
    if (g.input.pressed.has('KeyH') && !g.uiOpen) this.toggleSparring();
    for (const t of this.targets) {
      if (t.move) t.cx = t.x + Math.sin(g.time * 1.4 + t.z) * t.move;
      t.grp.position.x = t.cx;
      if (t.down > 0) { t.down -= dt; if (t.down <= 0) t.hp = 100; }
      const goal = t.down > 0 ? -1.45 : 0;
      t.grp.rotation.x += (goal - t.grp.rotation.x) * Math.min(1, dt * 12);
    }
    // Munição e granadas ilimitadas
    for (const s of ['primary', 'secondary']) if (me.inv[s]) me.inv[s].reserve = me.inv[s].def.reserve;
    this.refillT = (this.refillT || 0) + dt;
    if (this.refillT > 4) { this.refillT = 0; me.inv.frag = 2; me.inv.flash = 2; me.inv.smoke = 1; me.inv.medkit = 2; }
    for (const a of g.actors) {
      if (a.alive) continue;
      a.respawnT -= dt;
      if (a.respawnT <= 0) {
        if (a.isPlayer) { a.spawn(-2, 2, 0.35); a.refill(); g.player.reset(); }
        else {
          a.removeModel(); a.createModel(); a.modelGun = null;
          const [x, z] = pick(g.world.data.spawns.omega);
          a.spawn(x, z, Math.PI / 2); a.refill(); a.brain.reset();
        }
      }
    }
    // Percurso cronometrado
    const c = this.course, d = g.world.data.course;
    if (me.pos.z < 5.7) { c.armed = true; if (c.running) c.running = false; }
    if (!c.running && c.armed && me.pos.z > 6.3 && me.pos.x < -14) { c.running = true; c.t = 0; c.armed = false; g.audio.play('uiselect'); g.hud.toast('Percurso iniciado: suba na plataforma do outro lado.', 3); }
    if (c.running) {
      c.t += dt;
      if (dist2d(me.pos, d.end) < 2.6 && me.pos.y > 1.3) {
        c.running = false; c.best = c.best ? Math.min(c.best, c.t) : c.t;
        g.audio.play('objective'); g.hud.banner(`${c.t.toFixed(2)} s`, `Melhor tempo: ${c.best.toFixed(2)} s`, 3, 'good');
      }
    }
  }

  hud() {
    const s = this.stats;
    const acc = s.shots ? Math.min(100, Math.round((s.hits / s.shots) * 100)) : 0;
    const obj = [`Disparos: ${s.shots} · Acertos: ${s.hits} (${acc}%) · Cabeça: ${s.heads}`];
    if (this.last) obj.push(`Último: ${this.last}`);
    obj.push(this.course.running ? `Percurso: ${this.course.t.toFixed(1)} s` : this.course.best ? `Melhor percurso: ${this.course.best.toFixed(2)} s` : 'Percurso tático: atravesse o muro ao sul');
    obj.push('H: parceiros de treino · [buy]: armaria');
    return { timer: 'TREINO', sub: '', objective: obj, markers: [], progress: null, buy: true };
  }

  dispose() {}
}
