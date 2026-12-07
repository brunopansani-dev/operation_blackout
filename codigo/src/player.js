// Jogador: movimentação, câmera, armas em primeira pessoa e animações.
import * as THREE from 'three';
import { settings } from './settings.js';
import { fireWeapon, meleeAttack, throwGrenade } from './combat.js';
import { buildGun, buildHand, setSleeveColor } from './models.js';
import { TEAMS } from './config.js';
import { radialSprite, flashSprite } from './textures.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);
const seg = (t, a, b) => smooth(clamp((t - a) / (b - a), 0, 1));

export class ViewModel {
  constructor(renderer) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    this.hemi = new THREE.HemisphereLight(0xa8c0f0, 0x50443a, 1.7);
    this.key = new THREE.DirectionalLight(0xdde6ff, 2.0); this.key.position.set(-1, 2, 1);
    this.rim = new THREE.DirectionalLight(0xffa060, 1.0); this.rim.position.set(2, 0.3, -1);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 3, 1.5); this.flashLight.position.set(0.15, -0.05, -0.8);
    this.scene.add(this.hemi, this.key, this.rim, this.flashLight);
    this.holder = new THREE.Group(); this.scene.add(this.holder);
    this.cache = new Map(); this.current = null; this.id = null;
    const fm = new THREE.SpriteMaterial({ map: flashSprite(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    fm.color.setRGB(2.2, 1.8, 1.2);
    this.flash = new THREE.Sprite(fm); this.flash.visible = false;
    const gm = new THREE.SpriteMaterial({ map: radialSprite(), color: 0xffa040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 });
    this.glow = new THREE.Sprite(gm); this.glow.visible = false;
    this.scene.add(this.flash, this.glow);
    this.flashT = 0;
  }

  setEnvironment(env) { this.scene.environment = env; this.scene.environmentIntensity = 0.9; }

  get(id) {
    if (!this.cache.has(id)) {
      const gun = buildGun(id);
      const group = new THREE.Group();
      group.add(gun.root);
      let leftHand = null;
      if (gun.right) {
        const r = buildHand(1, 'pistolgrip');
        r.position.set(...gun.right);
        if (gun.kind === 'knife') r.rotation.x = -1.25;
        group.add(r);
      }
      if (gun.left) {
        leftHand = buildHand(-1, gun.kind === 'pistol' ? 'pistolgrip' : 'support');
        leftHand.position.set(...gun.left);
        group.add(leftHand);
      }
      gun.group = group; gun.leftHand = leftHand;
      gun.leftBase = leftHand ? leftHand.position.clone() : null;
      gun.magBase = gun.mag.position.clone();
      gun.slideBase = gun.slide.position.clone();
      this.cache.set(id, gun);
    }
    return this.cache.get(id);
  }

  show(id) {
    if (this.id === id) return this.current;
    this.holder.clear();
    this.current = this.get(id); this.id = id;
    this.holder.add(this.current.group);
    return this.current;
  }

  muzzleFlash(size) {
    this.flashT = 0.045;
    this.flash.material.rotation = Math.random() * 6.28;
    this.size = size;
  }

  setTeam(team) { setSleeveColor(TEAMS[team].cloth); }
}

export class Player {
  constructor(game, actor) {
    this.game = game; this.actor = actor;
    this.view = game.viewModel;
    this.view.setTeam(actor.team);
    this.view.flashT = 0; this.view.id = null; this.view.holder.clear();
    this.recoil = new THREE.Vector2(); this.recoilTarget = new THREE.Vector2();
    this.reset();
  }

  reset() {
    this.ads = 0; this.adsWanted = false; this.sprinting = false; this.slideDir = new THREE.Vector3(); this.slideT = 0; this.slideCd = 0;
    this.recoil.set(0, 0); this.recoilTarget.set(0, 0);
    this.bobT = 0; this.bobAmt = 0; this.swayX = 0; this.swayY = 0; this.kick = 0; this.kickRot = 0; this.landDip = 0; this.shakeAmt = 0;
    this.knifeAnim = 0; this.nadeAnim = 0; this.nadeType = 'frag'; this.nadeThrown = true; this.inspectT = 0; this.quickMelee = 0;
    this.fovKick = 0; this.roll = 0; this.eyeY = 1.64; this.suppression = 0; this.healT = 0; this.cooking = false;
    this.inCover = false; this.peek = 0; this.toggleAdsState = false; this.toggleCrouchState = false;
  }

  shake(v) { this.shakeAmt = Math.min(1.2, this.shakeAmt + v); }
  suppress(v) { this.suppression = Math.min(1, this.suppression + v); }

  spread() {
    const a = this.actor, def = a.weapon.def;
    if (def.melee) return 0;
    const sp = Math.hypot(a.vel.x, a.vel.z);
    let s = def.spread + (def.adsSpread - def.spread) * this.ads;
    s += (def.moveSpread || 0) * clamp((sp - 0.6) / 4.5, 0, 1) * (1 - this.ads * 0.55);
    if (!a.onGround) s += 0.06;
    if (a.sliding > 0) s += 0.015;
    if (a.crouchAmt > 0.6 && sp < 2) s *= 0.65;
    return s + a.bloom * (1 - this.ads * 0.45) + this.suppression * 0.01;
  }

  update(dt) {
    const a = this.actor, game = this.game, input = game.input;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.4);
    this.suppression = Math.max(0, this.suppression - dt * 0.8);
    this.slideCd -= dt;
    if (!a.alive) { this.ads = damp(this.ads, 0, 12, dt); return; }
    const frozen = game.frozen;
    const ctrl = input.enabled && !game.uiOpen && !game.cinematic;

    // ---- Olhar ----
    if (ctrl) {
      const zoom = a.weapon.def.adsFov ? 1 + (a.weapon.def.adsFov / settings.fov - 1) * this.ads : 1;
      const sens = 0.0022 * settings.sensitivity * zoom * (this.ads > 0.5 ? settings.adsSensitivity : 1);
      a.yaw -= input.dx * sens;
      a.pitch -= input.dy * sens * (settings.invertY ? -1 : 1);
      if (input.noLock) {
        if (input.down.has('ArrowLeft')) a.yaw += dt * 2.2;
        if (input.down.has('ArrowRight')) a.yaw -= dt * 2.2;
        if (input.down.has('ArrowUp')) a.pitch += dt * 1.6;
        if (input.down.has('ArrowDown')) a.pitch -= dt * 1.6;
      }
      a.pitch = clamp(a.pitch, -1.52, 1.52);
    }
    this.swayX = damp(this.swayX, clamp(ctrl ? -input.dx * 0.00035 : 0, -0.05, 0.05), 9, dt);
    this.swayY = damp(this.swayY, clamp(ctrl ? input.dy * 0.00035 : 0, -0.05, 0.05), 9, dt);

    // ---- Movimento ----
    let mx = 0, mz = 0;
    if (ctrl && !frozen) {
      if (input.held('forward')) mz += 1;
      if (input.held('back')) mz -= 1;
      if (input.held('right')) mx += 1;
      if (input.held('left')) mx -= 1;
    }
    const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
    const fx = -Math.sin(a.yaw), fz = -Math.cos(a.yaw), rx = Math.cos(a.yaw), rz = -Math.sin(a.yaw);
    let wx = fx * mz + rx * mx, wz = fz * mz + rz * mx;
    const horiz = Math.hypot(a.vel.x, a.vel.z);

    if (settings.toggleCrouch && ctrl && input.hit('crouch')) this.toggleCrouchState = !this.toggleCrouchState;
    const crouchKey = ctrl && (settings.toggleCrouch ? this.toggleCrouchState : input.held('crouch'));
    const wantSprint = ctrl && !frozen && input.held('sprint') && mz > 0.5;
    const def = a.weapon.def;

    // Deslize: agachar enquanto corre
    if (ctrl && !frozen && input.hit('crouch') && this.sprinting && horiz > 4.8 && a.onGround && this.slideCd <= 0) {
      a.sliding = 0.8; this.slideCd = 1.3;
      this.slideDir.set(a.vel.x, 0, a.vel.z).normalize();
      this.slideSpeed = Math.min(9.4, horiz + 2.6);
      game.sfxAt('slide', a, 0.55);
      game.noise(a, 12);
    }
    let jump = ctrl && !frozen && input.hit('jump');
    if (a.sliding > 0) {
      a.sliding -= dt;
      this.slideSpeed = Math.max(2.5, this.slideSpeed - dt * 7.5);
      wx = this.slideDir.x * this.slideSpeed + wx * 0.5; wz = this.slideDir.z * this.slideSpeed + wz * 0.5;
      if (jump && a.canStand()) a.sliding = 0;
      if (!a.onGround && a.vel.y < -3) a.sliding = 0;
      a.move(dt, wx, wz, jump, 18);
      this.sprinting = false;
    } else {
      a.crouching = crouchKey;
      if (!a.crouching && a.crouchAmt > 0.4 && !a.canStand()) a.crouching = true;
      if (jump && a.crouching && a.canStand()) { a.crouching = false; this.toggleCrouchState = false; }
      this.sprinting = wantSprint && !a.crouching && this.ads < 0.3 && !(input.mouse[0] && !def.melee);
      let speed = 4.4;
      if (this.sprinting) speed = 6.7;
      if (a.crouching) speed = 2.2;
      speed *= def.speed * (1 - this.ads * 0.42);
      if (game.input.down.has('AltLeft')) speed *= 0.55;
      a.move(dt, wx * speed, wz * speed, jump && !a.crouching);
    }
    const low = a.crouching || a.sliding > 0;

    // ---- Inclinação e cobertura ----
    let lean = 0;
    if (ctrl && a.sliding <= 0 && !this.sprinting) {
      if (input.held('leanLeft')) lean -= 1;
      if (input.held('leanRight')) lean += 1;
    }
    if (lean) {
      const ox = rx * lean * 0.6, oz = rz * lean * 0.6;
      if (game.world.physics.overlap(a.pos.x + ox, a.pos.y + a.eyeHeight - 0.15, a.pos.z + oz, 0.12, 0.3)) lean *= 0.3;
    }
    a.lean = damp(a.lean, lean, 11, dt);
    // Atrás de cobertura baixa, mirar faz o personagem se erguer para espiar.
    this.inCover = false;
    if (a.crouching && a.sliding <= 0) {
      const y = a.pos.y + 0.8;
      const hit = game.world.physics.raycast(a.pos.x, y, a.pos.z, fx, 0, fz, 1.3);
      if (hit && hit.box.y1 !== undefined) {
        const top = hit.box.y1 - a.pos.y;
        if (top > 0.7 && top < 1.5) { this.inCover = true; this.coverTop = top; }
      }
    }
    const peekGoal = this.inCover && this.adsWanted ? Math.max(0, this.coverTop + 0.2 - 1.12) : 0;
    this.peek = damp(this.peek, peekGoal, 10, dt);
    const crouchTarget = clamp((low ? 1 : 0) - this.peek / 0.52, 0, 1);
    a.crouchAmt = damp(a.crouchAmt, crouchTarget, 12, dt);
    a.footsteps(dt);

    // ---- Armas ----
    a.tickWeapon(dt);
    const g = a.weapon;
    const busy = this.nadeAnim > 0 || this.quickMelee > 0;
    if (ctrl && !busy) {
      if (input.hit('primary')) this.switch('primary');
      if (input.hit('secondary')) this.switch('secondary');
      if (input.hit('knife')) this.switch('knife');
      if (input.wheel) {
        const order = ['primary', 'secondary', 'knife'].filter((s) => a.inv[s]);
        const i = order.indexOf(a.slot);
        this.switch(order[(i + (input.wheel > 0 ? 1 : -1) + order.length) % order.length]);
      }
      if (input.hit('reload') && a.startReload()) { this.reloadSounds = 0; this.inspectT = 0; }
      if (input.hit('inspect') && a.reloadT <= 0) this.inspectT = 2.4;
      if (input.hit('nextNade')) this.cycleNade(1);
      if (input.hit('grenade') && !frozen) this.startNade();
      if (input.hit('melee') && !frozen && a.slot !== 'knife') { this.quickMelee = 0.5; this.meleeDone = false; a.reloadT = 0; }
      if (input.hit('heal') && a.inv.medkit > 0 && a.hp < a.maxHp && this.healT <= 0 && !frozen) {
        a.inv.medkit--; this.healT = 1.0; game.audio.play('heal', { vol: 0.7 });
      }
    }
    if (this.healT > 0) { this.healT -= dt; if (this.healT <= 0) a.hp = Math.min(a.maxHp, a.hp + 50); }

    // Mira
    if (settings.toggleAds && ctrl && input.mousePressed[2]) this.toggleAdsState = !this.toggleAdsState;
    this.adsWanted = ctrl && !def.melee && !busy && a.sliding <= 0 && (settings.toggleAds ? this.toggleAdsState : input.mouse[2]);
    const canAds = this.adsWanted && a.reloadT <= 0 && a.drawT <= 0.1;
    this.ads = clamp(this.ads + (canAds ? dt : -dt) / (def.scope ? 0.24 : 0.17), 0, 1);
    if (this.ads > 0) { this.sprinting = false; this.inspectT = 0; }

    // Gatilho
    const trigger = ctrl && (def.auto ? input.mouse[0] : input.mousePressed[0]);
    if (ctrl && input.mousePressed[0]) this.inspectT = 0;
    if (trigger && !frozen && !busy && a.drawT <= 0 && game.time >= a.nextShot) {
      if (def.melee) {
        a.nextShot = game.time + 60 / def.rpm; this.knifeAnim = 0.4; this.knifeSide = -(this.knifeSide || 1);
        const eye = a.eye(new THREE.Vector3());
        setTimeout(() => { if (a.alive) meleeAttack(game, a, eye, a.forward(new THREE.Vector3())); }, 90);
      } else if (a.reloadT > 0 && !(def.shellReload && g.mag > 0)) {
        /* recarregando */
      } else if (g.mag > 0) {
        if (def.shellReload) a.reloadT = 0;
        this.fire();
      } else if (input.mousePressed[0]) {
        game.audio.play('dry', { vol: 0.5 });
        if (a.startReload()) this.reloadSounds = 0;
      }
    }
    if (g.mag === 0 && !def.melee && a.reloadT <= 0 && g.reserve > 0 && game.time - a.lastShot > 0.25) { if (a.startReload()) this.reloadSounds = 0; }

    // Sons da recarga
    if (a.reloadT > 0 && !def.shellReload) {
      const p = 1 - a.reloadT / a.reloadDur;
      if (this.reloadSounds === 0 && p > 0.18) { this.reloadSounds = 1; game.audio.play('magout', { vol: 0.55 }); }
      if (this.reloadSounds === 1 && p > 0.55) { this.reloadSounds = 2; game.audio.play('magin', { vol: 0.6 }); }
      if (this.reloadSounds === 2 && p > 0.82) { this.reloadSounds = 3; game.audio.play('bolt', { vol: 0.6 }); }
    }

    // Animações de golpe rápido e granada
    if (this.quickMelee > 0) {
      this.quickMelee -= dt;
      if (!this.meleeDone && this.quickMelee < 0.36) { this.meleeDone = true; meleeAttack(game, a, a.eye(new THREE.Vector3()), a.forward(new THREE.Vector3()), true); }
      if (this.quickMelee <= 0) a.drawT = 0.25;
    }
    if (this.nadeAnim > 0) {
      this.nadeAnim -= dt;
      // Segurar a tecla mantém a granada na mão.
      if (this.nadeAnim < 0.4 && !this.nadeThrown && (input.down.has(settings.binds.grenade))) this.nadeAnim = 0.4;
      if (this.nadeAnim < 0.28 && !this.nadeThrown) {
        this.nadeThrown = true;
        a.inv[this.nadeType]--;
        throwGrenade(game, a, this.nadeType, a.forward(new THREE.Vector3()), low ? 0.7 : 1);
        if (a.inv[this.nadeType] <= 0) this.cycleNade(1, true);
      }
      if (this.nadeAnim <= 0) a.drawT = 0.35;
    }

    // Recuo: sobe rápido e volta devagar
    const settle = game.time - a.lastShot > 0.1;
    if (settle) this.recoilTarget.multiplyScalar(Math.exp(-dt * 7));
    this.recoil.x = damp(this.recoil.x, this.recoilTarget.x, settle ? 12 : 28, dt);
    this.recoil.y = damp(this.recoil.y, this.recoilTarget.y, settle ? 12 : 28, dt);
  }

  switch(slot) {
    if (this.actor.switchTo(slot)) { this.ads = 0; this.inspectT = 0; this.toggleAdsState = false; this.game.audio.play('draw', { vol: 0.5 }); }
  }

  cycleNade(dir, silent = false) {
    const order = ['frag', 'flash', 'smoke'];
    let i = order.indexOf(this.nadeType);
    for (let k = 0; k < 3; k++) {
      i = (i + dir + 3) % 3;
      if (this.actor.inv[order[i]] > 0) { this.nadeType = order[i]; break; }
    }
    if (!silent) this.game.audio.play('ui', { vol: 0.5 });
  }

  startNade() {
    const a = this.actor;
    if (a.inv[this.nadeType] <= 0) this.cycleNade(1, true);
    if (a.inv[this.nadeType] <= 0) return;
    this.nadeAnim = 0.62; this.nadeThrown = false; this.ads = 0; a.reloadT = 0; this.inspectT = 0;
    this.game.audio.play('pin', { vol: 0.6 });
  }

  fire() {
    const a = this.actor, game = this.game, def = a.weapon.def;
    a.nextShot = game.time + 60 / def.rpm;
    this.sprinting = false;
    const spread = this.spread();
    const eye = a.eye(new THREE.Vector3());
    const yaw = a.yaw + this.recoil.y, pitch = a.pitch + this.recoil.x;
    const cp = Math.cos(pitch);
    const dir = new THREE.Vector3(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    // Ponta do cano em coordenadas do mundo (para traçantes)
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const muzzle = eye.clone().addScaledVector(dir, 0.9).addScaledVector(right, 0.16 * (1 - this.ads));
    muzzle.y -= 0.11 - this.ads * 0.05;
    fireWeapon(game, a, eye, dir, spread, muzzle);

    const n = a.recoilIndex;
    const stance = (a.crouchAmt > 0.6 ? 0.72 : 1) * (1 - this.ads * 0.25) * (a.onGround ? 1 : 1.5);
    const climb = n > 9 ? 0.38 : 1;
    this.recoilTarget.x = Math.min(0.3, this.recoilTarget.x + def.recoilV * stance * climb * (0.85 + Math.random() * 0.3));
    this.recoilTarget.y += def.recoilH * stance * (Math.sin(n * 0.42) * 1.2 + (Math.random() - 0.5) * 1.1);
    // Uma parte do recuo fica na mira: é preciso puxar o mouse.
    a.pitch = clamp(a.pitch + def.recoilV * stance * climb * 0.16, -1.52, 1.52);
    a.bloom = Math.min(0.055, a.bloom + def.recoilV * 0.32);
    this.kick = Math.min(1.4, this.kick + (def.recoilV > 0.04 ? 1 : 0.55));
    this.kickRot = Math.min(1.5, this.kickRot + def.recoilV * 22 + 0.15);
    this.shake(Math.min(0.35, def.recoilV * 3.2));
    this.fovKick = Math.min(3, this.fovKick + def.recoilV * 45);
    this.view.muzzleFlash(def.pellets || def.id === 'artico' ? 0.34 : def.id === 'vespa' ? 0.17 : 0.24);
    const m = eye.clone().addScaledVector(dir, 1.0);
    game.effects.flashLight(m, 22, 0.06);
    if (!def.pellets && def.id !== 'artico') {
      const cpos = eye.clone().addScaledVector(dir, 0.45).addScaledVector(right, 0.2); cpos.y -= 0.13;
      game.effects.casing(cpos, right);
    }
  }

  // Posiciona a câmera principal.
  applyCamera(camera, dt) {
    const a = this.actor, game = this.game;
    const sp = Math.hypot(a.vel.x, a.vel.z);
    const moving = a.onGround && sp > 0.6 && a.sliding <= 0;
    this.bobAmt = damp(this.bobAmt, moving ? Math.min(1.3, sp / 4.8) : 0, 8, dt);
    this.bobT += dt * sp * 1.75;
    if (a.landImpact) { this.landDip = Math.max(this.landDip, a.landImpact); a.landImpact = 0; }
    this.landDip = damp(this.landDip, 0, 7, dt);
    this.roll = damp(this.roll, -a.lean * 0.2 - (a.sliding > 0 ? 0.07 : 0), 12, dt);
    this.fovKick = damp(this.fovKick, 0, 10, dt);

    const eye = a.eye(_v);
    this.eyeY = Math.abs(eye.y - this.eyeY) > 1.5 ? eye.y : damp(this.eyeY, eye.y, 22, dt);
    camera.position.set(eye.x, this.eyeY + Math.abs(Math.cos(this.bobT)) * this.bobAmt * 0.045 * (1 - this.ads * 0.8) - this.landDip * 0.22, eye.z);
    const s = this.shakeAmt * this.shakeAmt;
    camera.rotation.set(
      a.pitch + this.recoil.x + (Math.random() - 0.5) * s * 0.05 - this.landDip * 0.04,
      a.yaw + this.recoil.y + (Math.random() - 0.5) * s * 0.05,
      this.roll + Math.sin(this.bobT) * this.bobAmt * 0.004 + (Math.random() - 0.5) * s * 0.03,
      'YXZ',
    );
    if (!a.alive) {
      const t = Math.min(1, a.deadT / 0.7);
      camera.position.y = a.pos.y + 1.5 - 1.2 * t * t;
      camera.rotation.z = t * 0.7; camera.rotation.x = a.pitch * (1 - t) + 0.1 * t;
    }
    const def = a.weapon.def;
    const base = settings.fov * (this.sprinting ? 1.06 : a.sliding > 0 ? 1.1 : 1);
    const target = base + ((def.adsFov || base) - base) * smooth(this.ads);
    // FOV horizontal configurável convertido para vertical (referência 16:9).
    const v = 2 * Math.atan(Math.tan((target + this.fovKick) * Math.PI / 360) / (16 / 9)) * 180 / Math.PI * 1.12;
    const nf = camera.fov + (v - camera.fov) * Math.min(1, dt * 18);
    if (Math.abs(nf - camera.fov) > 0.001) { camera.fov = nf; camera.updateProjectionMatrix(); }
    game.audio.setListener(camera.position, a.yaw);
  }

  // Animação da arma na tela.
  animateView(dt) {
    const a = this.actor, vm = this.view;
    const quick = this.quickMelee > 0, nade = this.nadeAnim > 0;
    const id = quick ? 'faca' : nade ? this.nadeType : a.weapon.id;
    const gun = vm.show(id);
    const def = a.weapon.def;
    const t = this.game.time;
    this.kick = damp(this.kick, 0, 13, dt);
    this.kickRot = damp(this.kickRot, 0, 10, dt);
    this.inspectT = Math.max(0, this.inspectT - dt);
    this.knifeAnim = Math.max(0, this.knifeAnim - dt);
    this.sprintBlend = damp(this.sprintBlend || 0, this.sprinting && this.ads < 0.1 && a.reloadT <= 0 ? 1 : 0, 9, dt);
    this.slideBlend = damp(this.slideBlend || 0, a.sliding > 0 ? 1 : 0, 10, dt);

    const k = smooth(this.ads), free = 1 - k;
    const hip = gun.kind === 'pistol' ? [0.13, -0.145, -0.36] : gun.kind === 'knife' ? [0.17, -0.16, -0.34] : gun.kind === 'nade' ? [0.15, -0.14, -0.34] : [0.145, -0.158, -0.31];
    const adsPos = [0, -gun.sightY, gun.kind === 'pistol' ? -0.4 : id === 'artico' ? -0.24 : -0.39];
    let px = hip[0] + (adsPos[0] - hip[0]) * k, py = hip[1] + (adsPos[1] - hip[1]) * k, pz = hip[2] + (adsPos[2] - hip[2]) * k;
    let rx = 0, ry = 0.035 * free, rz = 0;

    // Respiração, balanço e passos
    px += (Math.sin(t * 1.3) * 0.0018 + this.swayX * 0.7) * (1 - k * 0.85);
    py += (Math.sin(t * 2.1) * 0.0022 + this.swayY * 0.7) * (1 - k * 0.85);
    px += Math.sin(this.bobT) * this.bobAmt * 0.012 * (1 - k * 0.9);
    py -= Math.abs(Math.cos(this.bobT)) * this.bobAmt * 0.012 * (1 - k * 0.9);
    ry += this.swayX * 1.6 * free; rx += this.swayY * 1.2 * free;
    rz += -a.lean * 0.05 * free;
    py += clamp(-a.vel.y * 0.004, -0.025, 0.03) * free;
    py -= this.landDip * 0.06;

    // Corrida e deslize
    const sb = this.sprintBlend;
    if (sb > 0.001) {
      px -= sb * (gun.kind === 'long' ? 0.06 : 0.01); py -= sb * 0.03; ry += sb * (gun.kind === 'long' ? 0.75 : 0.15); rx -= sb * (gun.kind === 'long' ? 0.18 : -0.35); rz += sb * 0.15;
      px += Math.sin(this.bobT) * sb * 0.018; py += Math.sin(this.bobT * 2) * sb * 0.01;
    }
    rz += this.slideBlend * 0.35; px -= this.slideBlend * 0.04;

    // Recuo
    pz += this.kick * 0.045 * (1 - k * 0.45);
    rx += this.kickRot * 0.07 * (1 - k * 0.75);
    py += this.kick * 0.006 * free;
    if (def.id === 'marreta' || def.id === 'artico') {
      const since = t - a.lastShot, cyc = 60 / def.rpm;
      const p = clamp((since - 0.18) / Math.min(0.6, cyc - 0.2), 0, 1);
      const m = Math.sin(p * Math.PI);
      gun.slide.position.z = gun.slideBase.z + m * 0.07;
      if (def.id === 'artico' && !quick && !nade) { rz += m * 0.25; py -= m * 0.02; }
    } else {
      const since = t - a.lastShot;
      gun.slide.position.z = gun.slideBase.z + (since < 0.06 && !quick && !nade ? Math.sin(since / 0.06 * Math.PI) * 0.03 : 0);
      if (gun.kind === 'pistol' && a.weapon.mag === 0 && a.reloadT <= 0) gun.slide.position.z = gun.slideBase.z + 0.03;
    }

    // Saque
    if (a.drawT > 0 && !quick && !nade) { const d = clamp(a.drawT / 0.45, 0, 1); py -= d * d * 0.28; rx -= d * 0.7; }

    // Recarga
    gun.mag.position.copy(gun.magBase); gun.mag.visible = true;
    if (gun.leftHand) gun.leftHand.position.copy(gun.leftBase);
    if (a.reloadT > 0 && !quick && !nade) {
      if (def.shellReload) {
        const p = clamp(1 - a.reloadT / a.reloadDur, 0, 1);
        rz += 0.45; rx += 0.12; py -= 0.01;
        if (gun.leftHand) { const m = Math.sin(p * Math.PI); gun.leftHand.position.y -= m * 0.07; gun.leftHand.position.z += m * 0.19; }
      } else {
        const p = clamp(1 - a.reloadT / a.reloadDur, 0, 1);
        const tilt = seg(p, 0, 0.15) * (1 - seg(p, 0.82, 1));
        rz += tilt * 0.42; rx += tilt * 0.2; ry += tilt * 0.1; py -= tilt * 0.015; px -= tilt * 0.025;
        const out = seg(p, 0.15, 0.34), back = seg(p, 0.4, 0.58);
        const drop = out * (1 - back);
        gun.mag.position.y -= drop * 0.26; gun.mag.position.z += drop * 0.03;
        gun.mag.visible = !(p > 0.33 && p < 0.41);
        if (gun.leftHand) {
          const grab = seg(p, 0.05, 0.15) * (1 - seg(p, 0.6, 0.72));
          const target = gun.kind === 'pistol' ? [-0.01, -0.14, 0.05] : [-0.01, -0.14, -0.05];
          gun.leftHand.position.x += (target[0] - gun.leftBase.x) * grab;
          gun.leftHand.position.y += (target[1] - gun.leftBase.y) * grab - drop * 0.2;
          gun.leftHand.position.z += (target[2] - gun.leftBase.z) * grab;
          const rack = seg(p, 0.74, 0.8) * (1 - seg(p, 0.84, 0.92));
          gun.leftHand.position.y += rack * 0.09; gun.leftHand.position.z += rack * 0.18;
          gun.slide.position.z = gun.slideBase.z + rack * 0.045;
        }
        rz -= seg(p, 0.55, 0.6) * (1 - seg(p, 0.6, 0.68)) * 0.12;
      }
    }

    // Inspeção
    if (this.inspectT > 0 && !quick && !nade) {
      const p = 1 - this.inspectT / 2.4;
      const w = seg(p, 0, 0.2) * (1 - seg(p, 0.8, 1));
      ry += w * (0.9 - seg(p, 0.45, 0.6) * 1.7); rz += w * (0.3 + seg(p, 0.45, 0.6) * 0.5); px -= w * 0.07; py += w * 0.025; pz -= w * 0.02;
    }

    // Faca
    if (gun.kind === 'knife') {
      rx += 0.12; ry += 0.25; rz -= 0.25;
      let p = 0;
      if (quick) p = 1 - this.quickMelee / 0.5; else if (this.knifeAnim > 0) p = 1 - this.knifeAnim / 0.4;
      if (p > 0) {
        const s = Math.sin(p * Math.PI), side = quick ? 1 : this.knifeSide || 1;
        px -= s * 0.17 * side; pz -= s * 0.14; py += s * 0.045;
        ry += s * 0.85 * side; rz += s * 0.7 * side; rx -= s * 0.2;
      }
    }
    // Granada
    if (nade) {
      const p = 1 - this.nadeAnim / 0.62;
      const wind = seg(p, 0, 0.4), thr = seg(p, 0.45, 0.7);
      py += wind * 0.08 - thr * 0.12; pz += wind * 0.1 - thr * 0.35; px += wind * 0.03 - thr * 0.1;
      rx += wind * 0.8 - thr * 1.8;
      gun.root.visible = !this.nadeThrown;
    } else gun.root.visible = true;
    if (this.healT > 0) { const w = Math.sin((1 - this.healT) * Math.PI); py -= w * 0.18; rz += w * 0.6; }

    gun.group.position.set(px, py, pz);
    gun.group.rotation.set(rx, ry, rz);
    const hideForScope = def.scope && this.ads > 0.85 && !quick && !nade;
    vm.holder.visible = a.alive && !hideForScope && !this.game.cinematic;

    // Clarão do cano
    vm.flashT -= dt;
    const on = vm.flashT > 0 && vm.holder.visible;
    vm.flash.visible = vm.glow.visible = on;
    vm.flashLight.intensity = on ? 3 : 0;
    if (on) {
      gun.group.updateWorldMatrix(true, true);
      gun.muzzle.getWorldPosition(vm.flash.position);
      vm.flash.position.z -= 0.03;
      vm.glow.position.copy(vm.flash.position);
      vm.flash.scale.setScalar(vm.size * (1 - k * 0.55));
      vm.glow.scale.setScalar(vm.size * 1.8 * (1 - k * 0.6));
    }
  }
}

const _v = new THREE.Vector3();
