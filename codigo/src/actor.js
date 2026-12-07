// Combatente (jogador ou bot): vida, inventário, zonas de acerto e animação do modelo.
import * as THREE from 'three';
import { WEAPONS, TEAMS } from './config.js';
import { buildSoldier, worldGun } from './models.js';
import { rayBox, raySphere } from './physics.js';

export const RADIUS = 0.34;
export const GRAVITY = 17;

export function gunState(id) {
  const def = WEAPONS[id];
  return { id, def, mag: def.mag, reserve: def.reserve };
}

let nextId = 1;

export class Actor {
  constructor(game, { name, team, isPlayer = false, heavy = false, hp = 100 }) {
    this.game = game; this.id = nextId++; this.name = name; this.team = team; this.isPlayer = isPlayer; this.heavy = heavy;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.lean = 0; this.crouching = false; this.crouchAmt = 0; this.sliding = 0;
    this.onGround = true; this.alive = true; this.maxHp = hp; this.hp = hp; this.armor = 0; this.helmet = false;
    this.money = 800; this.kills = 0; this.deaths = 0; this.score = 0;
    this.blind = 0; this.spawnShield = 0;
    this.inv = { primary: null, secondary: gunState('p9'), knife: gunState('faca'), frag: 0, flash: 0, smoke: 0, medkit: 0, kit: false };
    this.slot = 'secondary';
    this.nextShot = 0; this.reloadT = 0; this.reloadDur = 0; this.drawT = 0; this.recoilIndex = 0; this.lastShot = -9; this.bloom = 0;
    this.model = null; this.phase = Math.random() * 6; this.deadT = 0; this.modelGun = null; this.stepAcc = 0; this.flinch = 0;
    if (!isPlayer) this.createModel();
  }

  createModel() {
    this.model = buildSoldier(TEAMS[this.team], { heavy: this.heavy });
    this.game.world.scene.add(this.model.root);
  }

  removeModel() { if (this.model) { this.game.world.scene.remove(this.model.root); this.model = null; } }

  get weapon() { return this.inv[this.slot] || this.inv.knife; }
  get height() { return 1.8 - this.crouchAmt * 0.55; }
  get eyeHeight() { return 1.64 - this.crouchAmt * 0.52; }

  eye(out = new THREE.Vector3()) {
    const l = this.lean;
    return out.set(this.pos.x + Math.cos(this.yaw) * l * 0.45, this.pos.y + this.eyeHeight - Math.abs(l) * 0.05, this.pos.z - Math.sin(this.yaw) * l * 0.45);
  }

  chest(out = new THREE.Vector3()) { return out.set(this.pos.x, this.pos.y + 1.2 - this.crouchAmt * 0.45, this.pos.z); }

  forward(out = new THREE.Vector3()) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  hitTest(ox, oy, oz, dx, dy, dz) {
    const s = this.heavy ? 1.14 : 1;
    const c = this.crouchAmt, p = this.pos;
    const lx = Math.cos(this.yaw) * this.lean, lz = -Math.sin(this.yaw) * this.lean;
    const head = raySphere(ox, oy, oz, dx, dy, dz, p.x + lx * 0.38, p.y + (1.65 - c * 0.45) * s, p.z + lz * 0.38, 0.145 * s);
    const hip = (0.88 - c * 0.35) * s, top = (1.52 - c * 0.43) * s, w = 0.27 * s;
    const tx = p.x + lx * 0.2, tz = p.z + lz * 0.2;
    const torso = rayBox(ox, oy, oz, dx, dy, dz, tx - w, p.y + hip, tz - w, tx + w, p.y + top, tz + w);
    const legs = rayBox(ox, oy, oz, dx, dy, dz, p.x - 0.2 * s, p.y, p.z - 0.2 * s, p.x + 0.2 * s, p.y + hip, p.z + 0.2 * s);
    const best = Math.min(head, torso, legs);
    if (best === Infinity) return null;
    return { dist: best, part: head <= Math.min(torso, legs) + 0.12 && head < Infinity ? 'head' : torso <= legs ? 'torso' : 'legs' };
  }

  spawn(x, z, yaw, y = 0) {
    this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.yaw = yaw; this.pitch = 0; this.lean = 0;
    this.alive = true; this.hp = this.maxHp; this.crouching = false; this.crouchAmt = 0; this.sliding = 0;
    this.blind = 0; this.deadT = 0; this.reloadT = 0; this.drawT = 0.4; this.nextShot = 0; this.flinch = 0;
    this.onGround = true;
    if (this.model) {
      this.model.root.visible = true; this.model.root.rotation.set(0, yaw, 0); this.model.root.position.copy(this.pos);
    }
  }

  // Recarrega a munição de tudo que carrega.
  refill() {
    for (const s of ['primary', 'secondary']) { const g = this.inv[s]; if (g) { g.mag = g.def.mag; g.reserve = g.def.reserve; } }
  }

  bestSlot() { return this.inv.primary ? 'primary' : this.inv.secondary ? 'secondary' : 'knife'; }

  switchTo(slot) {
    if (!this.inv[slot] || this.slot === slot) return false;
    this.slot = slot; this.reloadT = 0; this.drawT = slot === 'knife' ? 0.3 : 0.45; this.recoilIndex = 0;
    return true;
  }

  startReload() {
    const g = this.weapon;
    if (!g || g.def.melee || this.reloadT > 0 || g.mag >= g.def.mag || g.reserve <= 0 || this.drawT > 0) return false;
    this.reloadDur = g.def.shellReload ? g.def.reload : g.def.reload;
    this.reloadT = this.reloadDur + (g.def.shellReload ? 0.25 : 0);
    return true;
  }

  tickWeapon(dt) {
    if (this.drawT > 0) this.drawT -= dt;
    this.bloom = Math.max(0, this.bloom - dt * (this.bloom * 5 + 0.01));
    if (this.game.time - this.lastShot > 0.28) this.recoilIndex = 0;
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const g = this.weapon;
        if (g.def.shellReload) {
          g.mag++; g.reserve--;
          this.game.sfxAt('magin', this, 0.6, 1.3);
          if (g.mag < g.def.mag && g.reserve > 0) this.reloadT = this.reloadDur;
          else { this.reloadT = 0; this.game.sfxAt('bolt', this, 0.7); }
        } else {
          const n = Math.min(g.def.mag - g.mag, g.reserve);
          g.mag += n; g.reserve -= n; this.reloadT = 0;
        }
      }
    }
  }

  // Movimento físico comum: acelera até a velocidade desejada, aplica gravidade e colide.
  move(dt, wishX, wishZ, jump, accel = 12) {
    const k = Math.min(1, (this.onGround ? accel : accel * 0.18) * dt);
    this.vel.x += (wishX - this.vel.x) * k;
    this.vel.z += (wishZ - this.vel.z) * k;
    if (jump && this.onGround) { this.vel.y = 5.6; this.onGround = false; this.game.sfxAt('jump', this, 0.35); }
    this.vel.y -= GRAVITY * dt;
    const delta = _d.set(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt);
    const was = this.onGround;
    const fall = this.vel.y;
    const h = this.crouching || this.sliding > 0 ? 1.22 : 1.78;
    const res = this.game.world.physics.move(this.pos, delta, RADIUS, h, was && this.vel.y <= 0);
    this.onGround = res.onGround;
    if (res.onGround) {
      if (!was && fall < -4.5) { this.game.sfxAt('land', this, Math.min(1, -fall / 10)); this.landImpact = Math.min(1, -fall / 12); }
      if (!was && fall < -11) this.game.damage(this, (-fall - 11) * 9, null, 'queda', false);
      this.vel.y = 0;
    } else if (res.hitCeil) this.vel.y = Math.min(0, this.vel.y);
    const b = this.game.world.data.bounds;
    this.pos.x = Math.max(b.x0 + RADIUS, Math.min(b.x1 - RADIUS, this.pos.x));
    this.pos.z = Math.max(b.z0 + RADIUS, Math.min(b.z1 - RADIUS, this.pos.z));
  }

  canStand() { return !this.game.world.physics.overlap(this.pos.x, this.pos.y + 0.05, this.pos.z, RADIUS - 0.02, 1.7); }

  footsteps(dt) {
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (!this.onGround || sp < 1.2 || this.sliding > 0) return;
    this.stepAcc += sp * dt;
    if (this.stepAcc > 2.1) {
      this.stepAcc = 0;
      const quiet = this.crouching || sp < 2.8;
      const wet = this.game.world.atm.rain && Math.random() < 0.35;
      const surf = this.pos.y > 0.2 ? 'metalstep' : wet ? 'splash' : 'step' + (1 + ((Math.random() * 3) | 0));
      this.game.sfxAt(surf, this, quiet ? 0.08 : this.isPlayer ? 0.3 : 0.75);
      if (!quiet) this.game.noise(this, 14);
    }
  }

  die(dir) {
    this.alive = false; this.hp = 0; this.deadT = 0; this.reloadT = 0; this.deaths++;
    const f = dir ? dir.x * -Math.sin(this.yaw) + dir.z * -Math.cos(this.yaw) : -1;
    this.fallSign = f > 0 ? -1 : 1;
    this.fallRoll = (Math.random() - 0.5) * 0.7;
  }

  updateModel(dt) {
    const m = this.model;
    if (!m) return;
    const c = this.crouchAmt;
    if (!this.alive) {
      this.deadT += dt;
      const t = Math.min(1, this.deadT / 0.6), e = t * t;
      m.root.rotation.set(this.fallSign * e * Math.PI / 2 * 0.97, this.yaw, this.fallRoll * e, 'YXZ');
      m.root.position.set(this.pos.x, this.pos.y + e * 0.16, this.pos.z);
      m.aim.rotation.x = -e * 0.9; m.head.rotation.x = this.fallSign * -0.3 * e;
      for (let i = 0; i < 2; i++) { m.legs[i].thigh.rotation.x = e * (i ? 0.25 : -0.1); m.legs[i].shin.rotation.x = -e * (i ? 0.6 : 0.2); }
      m.hips.position.y = 0.92 - c * 0.38 * (1 - e);
      return;
    }
    const sp = Math.hypot(this.vel.x, this.vel.z);
    this.phase += dt * (sp * 2.1 + (sp > 0.3 ? 1.5 : 0));
    const amp = Math.min(1, sp / 4.2) * 0.72;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const fwd = sp > 0.1 ? (this.vel.x * fx + this.vel.z * fz) / sp : 1;
    const dir = fwd < -0.35 ? -1 : 1;
    m.root.position.copy(this.pos);
    m.root.rotation.set(0, this.yaw, 0, 'YXZ');
    m.hips.position.y = 0.92 - c * 0.38 + Math.abs(Math.cos(this.phase)) * amp * 0.07 + (sp < 0.3 ? Math.sin(this.game.time * 1.8 + this.id) * 0.006 : 0);
    for (let i = 0; i < 2; i++) {
      const ph = this.phase + i * Math.PI;
      const leg = m.legs[i];
      let th = Math.sin(ph) * amp * dir, sh = -Math.max(0, Math.cos(ph) * dir) * amp * 1.4 - 0.06;
      if (!this.onGround) { th = i ? 0.55 : 0.15; sh = i ? -1.0 : -0.4; }
      leg.thigh.rotation.x = th * (1 - c * 0.5) + c * (i ? 1.45 : 0.85);
      leg.shin.rotation.x = sh * (1 - c * 0.5) - c * (i ? 1.9 : 1.9);
      leg.thigh.rotation.z = (i ? 1 : -1) * c * 0.08;
    }
    this.flinch = Math.max(0, this.flinch - dt * 5);
    m.torso.rotation.set(-0.07 - c * 0.18 - (sp > 4.5 ? 0.14 : 0) + this.flinch * 0.18, Math.sin(this.phase) * amp * 0.1, -this.lean * 0.3);
    const reload = this.reloadT > 0 ? Math.sin(Math.min(1, 1 - this.reloadT / this.reloadDur) * Math.PI) : 0;
    m.aim.rotation.x = this.pitch + 0.07 + c * 0.18 - reload * 0.45;
    m.aim.rotation.z = reload * 0.25;
    m.head.rotation.x = this.pitch * 0.4;
    const id = this.weapon.id;
    if (this.modelGun !== id) {
      this.modelGun = id; m.gunMount.clear();
      const g = worldGun(id);
      if (this.weapon.def.slot === 'secondary') g.position.set(-0.04, 0, -0.04);
      m.gunMount.add(g);
      this.gunObj = g;
    }
  }

  muzzleWorld(out = new THREE.Vector3()) {
    if (this.gunObj && this.model) {
      this.model.root.updateWorldMatrix(true, true);
      return out.copy(this.gunObj.userData.muzzle).applyMatrix4(this.gunObj.matrixWorld);
    }
    return this.eye(out);
  }
}

const _d = new THREE.Vector3();
