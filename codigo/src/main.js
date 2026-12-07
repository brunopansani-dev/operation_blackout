// OPERATION: BLACKOUT — núcleo do jogo.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { settings, saveSettings } from './settings.js';
import { WEAPONS } from './config.js';
import { Input } from './input.js';
import { AudioSys } from './audio.js';
import { createWorld } from './world.js';
import { Effects } from './effects.js';
import { Actor, gunState } from './actor.js';
import { Player, ViewModel } from './player.js';
import { updateGrenades, explode } from './combat.js';
import { MatchMode, TrainingMode } from './modes.js';
import { CampaignMode } from './campaign.js';
import { HUD } from './hud.js';
import { Menus } from './menus.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, hurt: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, hurt; varying vec2 vUv;
    void main(){
      vec2 d = vUv - 0.5; float r = dot(d,d);
      float ab = 0.0012 + hurt*0.012;
      vec3 c = vec3(texture2D(tDiffuse, vUv - d*ab).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + d*ab).b);
      float l = dot(c, vec3(0.299,0.587,0.114));
      c = mix(vec3(l), c, 1.1 - hurt*0.5);
      c = mix(c, c*c*(3.0-2.0*c), 0.16);
      c += vec3(-0.008, 0.0, 0.016) * (1.0 - l);
      c += vec3(0.018, 0.008, -0.012) * l;
      c *= 1.0 - smoothstep(0.12, 0.62, r) * 0.55;
      float n = fract(sin(dot(vUv*vec2(1234.5,987.6) + fract(time)*61.7, vec2(12.9898,78.233))) * 43758.5453);
      c += (n - 0.5) * 0.028;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

const MODE_NAMES = { match: 'match', campaign: 'campaign', training: 'training' };

class Game {
  constructor(root) {
    this.root = root;
    this.canvas = document.createElement('canvas'); this.canvas.className = 'view'; root.appendChild(this.canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.08, 400);
    this.viewModel = new ViewModel(this.renderer);
    this.input = new Input(this.canvas);
    this.audio = new AudioSys();
    this.hud = new HUD(this, root);
    this.menus = new Menus(this, root);
    this.hint = document.createElement('div'); this.hint.className = 'lock-hint'; this.hint.textContent = 'Clique para capturar o mouse'; this.hint.hidden = true; root.appendChild(this.hint);

    this.state = 'menu'; this.actors = []; this.grenades = []; this.time = 0; this.frozen = false; this.cinematic = false; this.uiOpen = false;
    this.world = null; this.effects = null; this.mode = null; this.player = null; this.modeName = '';
    this.dynScale = 1; this.frameAvg = 16; this.dynT = 0; this.menuT = 0; this.menuActors = [];

    this.input.onUnlock = () => { if (this.state === 'playing' && !this.uiOpen) this.pause(); };
    this.input.onKey = (code, e) => this.onKey(code, e);
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing' && !this.uiOpen) { this.input.unlock(); this.pause(); } });
    addEventListener('beforeunload', (e) => { if (this.state === 'playing') { e.preventDefault(); e.returnValue = ''; } });
    // O áudio só pode começar depois de um gesto do usuário.
    const wake = () => { this.audio.init(); if (this.state === 'menu') { this.audio.setMusic('menu'); this.audio.ambience(true, true); } };
    addEventListener('pointerdown', wake); addEventListener('keydown', wake);

    this.resize();
    this.toMenu();
    this.last = performance.now();
    const loop = (now) => {
      requestAnimationFrame(loop);
      const raw = now - this.last;
      this.last = now;
      this.frame(Math.min(0.05, Math.max(0, raw / 1000)), raw);
    };
    requestAnimationFrame(loop);
  }

  // ---------- Renderização ----------
  pixelRatio() {
    const cap = settings.quality === 'alta' ? 1.5 : settings.quality === 'media' ? 1.15 : 1;
    return Math.min(window.devicePixelRatio || 1, cap) * settings.renderScale * this.dynScale;
  }

  resize() {
    const w = this.root.clientWidth || innerWidth, h = this.root.clientHeight || innerHeight;
    this.width = w; this.height = h;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.viewModel.camera.aspect = w / h; this.viewModel.camera.updateProjectionMatrix();
    if (this.composer) { this.composer.setPixelRatio(this.pixelRatio()); this.composer.setSize(w, h); }
  }

  buildComposer() {
    if (this.composer) { this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose(); this.bloom.dispose(); this.composer = null; }
    if (!settings.bloom || !this.world) return;
    const size = new THREE.Vector2(this.width, this.height);
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: settings.quality === 'alta' ? 4 : 2 });
    const c = new EffectComposer(this.renderer, rt);
    c.setPixelRatio(this.pixelRatio()); c.setSize(size.x, size.y);
    c.addPass(new RenderPass(this.world.scene, this.camera));
    const vp = new RenderPass(this.viewModel.scene, this.viewModel.camera);
    vp.clear = false; vp.clearDepth = true;
    c.addPass(vp);
    this.bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.5, 0.45, 0.92);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    c.addPass(this.grade);
    this.composer = c;
  }

  applySettings() {
    this.audio.applyVolumes();
    const key = settings.quality + settings.bloom;
    if (this.world) {
      this.renderer.toneMappingExposure = this.world.atm.exposure * settings.brightness;
      this.world.sun.castShadow = settings.shadows;
    }
    if (this.composerKey !== key) { this.composerKey = key; this.dynScale = 1; this.buildComposer(); }
    this.resize();
  }

  render() {
    if (!this.world) return;
    const showView = this.state !== 'menu' && this.player && !this.cinematic;
    this.viewModel.holder.parent.visible = true;
    if (!showView) this.viewModel.holder.visible = false;
    if (this.composer) {
      this.grade.uniforms.time.value = this.time;
      this.grade.uniforms.hurt.value = this.player ? Math.min(1, this.hud.damage * 0.6 + this.player.suppression * 0.35) : 0;
      this.composer.render();
    } else {
      this.renderer.autoClear = true;
      this.renderer.render(this.world.scene, this.camera);
      if (showView) { this.renderer.autoClear = false; this.renderer.clearDepth(); this.renderer.render(this.viewModel.scene, this.viewModel.camera); this.renderer.autoClear = true; }
    }
  }

  // Reduz a resolução quando o computador não acompanha e recupera quando sobra folga.
  adapt(ms) {
    if (document.hidden || ms > 250) return;
    this.frameAvg += (ms - this.frameAvg) * 0.04;
    this.dynT += ms;
    if (this.dynT < 2500) return;
    this.dynT = 0;
    let s = this.dynScale;
    if (this.frameAvg > 24) s = Math.max(0.55, s - 0.12);
    else if (this.frameAvg < 17.5) s = Math.min(1, s + 0.08);
    if (Math.abs(s - this.dynScale) > 0.001) { this.dynScale = s; this.resize(); }
  }

  // ---------- Mundo ----------
  disposeWorld() {
    if (this.mode) { this.mode.dispose(); this.mode = null; }
    this.clearRound();
    for (const a of this.actors) a.removeModel();
    this.actors = []; this.menuActors = [];
    this.player = null;
    if (this.world) { this.effects.clear(); this.world.dispose(); this.world = null; }
  }

  loadWorld(map, atm) {
    this.disposeWorld();
    this.world = createWorld(this.renderer, map, atm, { level: settings.quality, shadows: settings.shadows, weather: settings.weather });
    this.effects = new Effects(this.world.scene);
    this.effects.onCasing = (p) => { if (Math.random() < 0.3) this.audio.play('ping', { pos: p, vol: 0.18, rate: 1.7 }); };
    this.viewModel.setEnvironment(this.world.scene.environment);
    this.composerKey = settings.quality + settings.bloom;
    this.buildComposer();
    this.renderer.toneMappingExposure = this.world.atm.exposure * settings.brightness;
  }

  toMenu() {
    this.state = 'menu';
    this.input.enabled = false; this.input.unlock();
    this.uiOpen = false; this.frozen = false; this.cinematic = false; this.time = 0;
    this.menus.closeBuy(); this.menus.showBoard(false);
    this.hud.reset(); this.hud.show(false);
    this.audio.hush();
    this.loadWorld('city', 'chuva');
    // Esquadrão posando na avenida, ao fundo do menu.
    for (const [x, z, yaw, w, crouch] of [[8.2, 1.6, -1.9, 'lince', 0], [9.6, 3.6, -1.35, 'artico', 1], [11.2, 0.4, -2.3, 'carcara', 0]]) {
      const a = new Actor(this, { name: '', team: 'alfa' });
      a.inv.primary = gunState(w); a.slot = 'primary';
      a.spawn(x, z, yaw); a.crouchAmt = crouch; a.pitch = -0.08;
      a.updateModel(0.016);
      this.menuActors.push(a); this.actors.push(a);
    }
    this.menus.show('main');
    this.audio.setMusic('menu'); this.audio.ambience(true, true);
  }

  startGame(cfg) {
    this.cfg = cfg;
    this.audio.init();
    this.state = 'loading';
    this.hud.show(false); this.menus.closeBuy();
    this.menus.show('loading', cfg.kind === 'training' ? 'Preparando o centro de treinamento' : 'Entrando em Porto Cinzento');
    this.uiOpen = false;
    // Campanha e treino capturam o mouse já neste clique.
    if (cfg.kind !== 'match') this.input.lock();
    setTimeout(() => this.build(cfg), 60);
  }

  build(cfg) {
    const campaign = cfg.kind === 'campaign' ? new CampaignMode(this, cfg) : null;
    this.time = 0; this.frozen = false; this.cinematic = false; this.uiOpen = false;
    this.modeName = MODE_NAMES[cfg.kind];
    this.hud.reset();
    if (cfg.kind === 'campaign') this.loadWorld('city', campaign.mission.atm);
    else if (cfg.kind === 'training') this.loadWorld('training', 'entardecer');
    else this.loadWorld('city', cfg.atm);
    this.state = 'playing';
    this.menus.hide();
    this.hud.show(true);
    this.input.enabled = true;
    this.mode = campaign || (cfg.kind === 'training' ? new TrainingMode(this) : new MatchMode(this, cfg));
    this.mode.init();
    this.input.endFrame();
    this.audio.setMusic('game');
    this.audio.ambience(!!this.world.atm.rain, true);
    this.dynT = 0; this.frameAvg = 16;
  }

  createPlayer(opts) {
    const a = new Actor(this, { ...opts, isPlayer: true });
    this.actors.push(a);
    this.player = new Player(this, a);
    return a;
  }

  clearRound() {
    for (const n of this.grenades) if (this.world) this.world.scene.remove(n.mesh);
    this.grenades = [];
    if (this.effects) this.effects.clear();
  }

  // ---------- Eventos ----------
  sfxAt(name, actor, vol = 1, rate = 1) {
    if (actor.isPlayer) this.audio.play(name, { vol: vol * 0.8, rate });
    else this.audio.play(name, { pos: actor.pos, vol, rate });
  }

  weaponName(id) { return WEAPONS[id] ? WEAPONS[id].name : id; }

  noise(source, radius, pos) {
    if (!source) return;
    const p = pos || source.pos;
    for (const a of this.actors) if (a.brain && a.alive && a.team !== source.team && a.pos.distanceTo(p) < radius) a.brain.hear(p);
  }

  onShot(actor, def, from) {
    if (actor.isPlayer) this.audio.play(def.sound, { vol: 0.62, rev: 0.4 });
    else this.audio.play(def.sound, { pos: from, vol: 1.15, rev: 0.5 });
    if ((def.sound === 'sniper' || def.sound === 'shotgun')) this.audio.play('bolt', { pos: actor.isPlayer ? null : from, vol: 0.5, delay: 0.38 });
    this.noise(actor, 42);
    const me = this.player && this.player.actor;
    if (me && (actor === me || actor.pos.distanceTo(me.pos) < 28)) this.audio.excite(actor === me ? 0.07 : 0.045);
    if (this.mode && this.mode.onShot) this.mode.onShot(actor);
  }

  onGrenadeThrown(actor, type) {
    const me = this.player && this.player.actor;
    if (me && actor !== me && actor.team === me.team && actor.pos.distanceTo(me.pos) < 22) this.audio.say(type === 'frag' ? 'Granada!' : type === 'flash' ? 'Luz, cuidado!' : 'Fumaça!', { rate: 1.3 });
  }

  explodeAt(pos, radius, power, owner) { explode(this, pos, radius, power, owner, 'frag'); }

  damage(victim, amount, attacker, source, head, point, dir) {
    if (!victim.alive || (this.mode && this.mode.over) || victim.spawnShield > 0) return;
    if (attacker && attacker !== victim && attacker.team === victim.team) return;
    if (attacker && attacker !== victim && attacker.dmgMul) amount *= attacker.dmgMul;
    if (victim.isPlayer && attacker && attacker.brain && attacker !== victim) amount *= attacker.brain.diff.dmg;
    if (source !== 'queda' && source !== 'faca') {
      if (head) {
        if (victim.helmet) amount *= source === 'artico' || source === 'carcara' || source === 'trovao' ? 0.75 : 0.5;
      } else if (victim.armor > 0) {
        const pen = { artico: 0.95, carcara: 0.77, lince: 0.72, trovao: 0.8, bastiao: 0.75, frag: 0.65 }[source] ?? 0.58;
        victim.armor = Math.max(0, victim.armor - amount * 0.35);
        amount *= pen;
      }
    }
    if (victim.heavy && head) amount *= 0.6;
    amount = Math.max(1, Math.round(amount));
    victim.hp -= amount;
    victim.lastHurt = this.time;
    if (victim.invulnerable) victim.hp = Math.max(1, victim.hp);
    const dead = victim.hp <= 0;
    if (victim.isPlayer) {
      this.hud.damaged(amount, attacker && attacker !== victim ? attacker.pos : null);
      this.player.shake(Math.min(0.6, amount / 70));
      this.audio.play('hurt', { vol: 0.7 });
      this.audio.excite(0.2);
    } else this.audio.play('flesh', { pos: victim.pos, vol: 0.5 });
    if (attacker && attacker.isPlayer && attacker !== victim) {
      this.hud.hitmarker(head, dead);
      this.audio.play(head ? 'headshot' : 'hit', { vol: head ? 0.55 : 0.4 });
    }
    if (victim.brain) victim.brain.onDamaged(attacker);
    if (!dead) return;

    victim.die(dir);
    if (attacker && attacker !== victim) {
      attacker.kills++;
      const def = WEAPONS[source];
      attacker.money = Math.min(16000, attacker.money + (def ? def.reward : 300));
      if (attacker.isPlayer) this.audio.play('kill', { vol: 0.35 });
    }
    this.hud.kill(attacker !== victim ? attacker : null, victim, source, head);
    if (victim.isPlayer) { this.player.ads = 0; this.player.nadeAnim = 0; this.player.quickMelee = 0; this.audio.hush(); }
    if (this.mode) this.mode.onKill(victim, attacker, source, head);
  }

  // ---------- Interface ----------
  onKey(code, e) {
    if (this.state === 'paused' && code === 'Escape' && this.input.noLock) { this.resume(); return; }
    if (this.state !== 'playing') return;
    const b = settings.binds;
    if (this.uiOpen) {
      if (code === b.buy || code === 'Escape') { if (this.mode.phase === 'buy' && code === 'Escape') return; this.closeBuy(); this.input.lock(); }
      else if (code === 'Enter' || code === 'NumpadEnter') { e.preventDefault(); if (this.mode.phase === 'buy') this.mode.skipBuy(); else this.closeBuy(); this.input.lock(); }
      else this.menus.buyKey(code);
      return;
    }
    if (code === b.buy && this.mode.canBuy() && !this.cinematic) this.openBuy();
    else if (code === 'Enter' && this.mode.phase === 'buy') this.mode.skipBuy();
    else if (code === 'KeyP' || (code === 'Escape' && this.input.noLock)) { this.input.unlock(); this.pause(); }
  }

  openBuy() {
    if (this.state !== 'playing' || !this.mode) return;
    this.uiOpen = true;
    this.input.enabled = false;
    this.input.unlock();
    this.input.mouse = [false, false, false];
    this.menus.openBuy();
  }

  closeBuy() {
    if (!this.uiOpen) return;
    this.uiOpen = false;
    this.menus.closeBuy();
    this.input.enabled = this.state === 'playing';
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.enabled = false;
    this.audio.hush();
    this.menus.back = null;
    this.menus.show('pause');
    if (this.audio.ctx) this.audio.ctx.suspend();
  }

  resume() {
    if (this.state !== 'paused') return;
    if (this.audio.ctx) this.audio.ctx.resume();
    this.state = 'playing';
    this.menus.hide();
    this.input.enabled = !this.uiOpen;
    this.input.down.clear(); this.input.endFrame();
    if (!this.uiOpen) this.input.lock();
  }

  endScreen(data) {
    this.closeBuy();
    this.state = 'ended';
    this.input.enabled = false; this.input.unlock();
    this.cinematic = false;
    this.menus.showBoard(false);
    this.hud.show(false); this.hud.letterbox(false); this.hud.subtitle(null);
    this.menus.show('end', data);
  }

  // ---------- Laço principal ----------
  step(dt) {
    this.time += dt;
    const me = this.player.actor;
    for (const a of this.actors) {
      a.blind = Math.max(0, a.blind - dt);
      if (a.brain) a.brain.update(dt);
    }
    this.player.update(dt);
    if (!me.alive) me.deadT += dt;
    updateGrenades(this, dt);
    this.mode.update(dt);
    if (this.state !== 'playing' || !this.mode) return;
    for (const a of this.actors) a.updateModel(dt);

    // Câmera
    const cine = this.mode.cameraOverride && this.mode.cameraOverride(this.camera);
    if (!cine) {
      this.player.applyCamera(this.camera, dt);
      const s = this.mode.spec;
      if (!me.alive && s && s.alive) {
        const eye = s.eye(_a), f = s.forward(_b);
        const back = _c.set(-f.x, -f.y * 0.5 + 0.22, -f.z).normalize();
        const hit = this.world.physics.raycast(eye.x, eye.y, eye.z, back.x, back.y, back.z, 2.6);
        this.camera.position.copy(eye).addScaledVector(back, hit ? Math.max(0.2, hit.dist - 0.15) : 2.6);
        this.camera.lookAt(eye.addScaledVector(f, 6));
        this.audio.setListener(this.camera.position, s.yaw);
      }
    } else this.audio.setListener(this.camera.position, this.camera.rotation.y);
    this.player.animateView(dt);

    this.effects.update(dt, this.height * this.pixelRatio());
    this.world.update(dt, this.camera, (d) => this.audio.play('thunder', { vol: 0.5, delay: d, rev: 0.4 }));
    this.audio.update(dt);
    this.menus.showBoard(this.modeName === 'match' && this.input.down.has(settings.binds.scoreboard));
    if (this.uiOpen) {
      if (this.mode.phase === 'buy' && this.modeName === 'match') this.menus.buyTimer(Math.max(0, Math.ceil(this.mode.timer)) + ' s');
      else if (!this.mode.canBuy()) this.closeBuy();
    }
    this.hud.update(dt);
    this.input.endFrame();
  }

  idle(dt) {
    this.time += dt;
    this.effects.update(dt, this.height * this.pixelRatio());
    this.world.update(dt, this.camera);
    this.audio.update(dt);
  }

  menuStep(dt) {
    this.menuT += dt;
    const t = this.menuT * 0.07;
    this.camera.position.set(3.6 + Math.sin(t) * 1.6, 1.55 + Math.sin(t * 1.7) * 0.25, 4.0 + Math.cos(t * 0.8) * 0.5);
    this.camera.lookAt(10.5 - Math.sin(t) * 0.8, 1.45, -0.6);
    // Desloca o enquadramento para deixar o esquadrão à direita do texto.
    this.camera.rotateY(this.width > 900 ? 0.2 : 0);
    if (this.camera.fov !== 54) { this.camera.fov = 54; this.camera.updateProjectionMatrix(); }
    for (const a of this.menuActors) a.updateModel(dt);
    this.idle(dt);
  }

  frame(dt, raw) {
    if (this.state === 'playing') {
      this.step(dt);
      this.adapt(raw);
    } else if (this.state === 'menu') {
      this.menuStep(dt);
      this.adapt(raw);
    } else if (this.state === 'ended') {
      for (const a of this.actors) a.updateModel(dt);
      this.idle(dt);
    }
    if (this.state !== 'loading') this.render();
    const needHint = this.state === 'playing' && !this.uiOpen && !this.input.locked && !this.input.noLock;
    if (this.hint.hidden === needHint) this.hint.hidden = !needHint;
    if (settings.showFps && this.state === 'playing') this.hud.fpsEl.textContent = `${Math.round(1000 / this.frameAvg)} FPS · ${Math.round(this.dynScale * 100)}%`;
    else if (this.hud.fpsEl.textContent) this.hud.fpsEl.textContent = '';
  }
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

function boot() {
  const root = document.getElementById('game');
  try {
    const game = new Game(root);
    window.__blackout = game;
    const loading = document.getElementById('boot');
    if (loading) loading.remove();
    saveSettings();
  } catch (err) {
    console.error(err);
    const loading = document.getElementById('boot');
    if (loading) loading.textContent = 'Não foi possível iniciar o jogo. Use um navegador de computador atualizado (Chrome, Edge ou Firefox) com aceleração de hardware ativada.';
  }
}

setTimeout(boot, 30);
