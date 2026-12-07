// Inteligência artificial dos bots: percepção, combate, cobertura, navegação e objetivos.
import * as THREE from 'three';
import { fireWeapon, meleeAttack, throwGrenade } from './combat.js';
import { DIFFICULTY } from './config.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Bot {
  constructor(game, actor, difficulty = 'soldado', opts = {}) {
    this.game = game; this.actor = actor; this.opts = opts;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.soldado;
    actor.brain = this;
    this.reset();
  }

  reset() {
    this.target = null; this.visible = false; this.lastSeen = null; this.reactT = 0; this.err = new THREE.Vector2(); this.errMag = 0.1;
    this.thinkT = Math.random() * 0.2; this.errT = 0; this.strafe = Math.random() < 0.5 ? 1 : -1; this.strafeT = 0;
    this.burst = 0; this.pause = 0; this.path = null; this.pathI = 0; this.goalPos = null; this.repathT = 0;
    this.stuckT = 0; this.lastPos = new THREE.Vector3(); this.cover = null; this.coverT = 0; this.nadeCd = rand(6, 18);
    this.heard = null; this.crouchT = 0; this.lookT = 0; this.lookYaw = null; this.goal = null; this.aimHead = false;
  }

  hear(pos) {
    if (this.visible) return;
    this.heard = { pos: pos.clone(), t: this.game.time };
  }

  onDamaged(attacker) {
    if (!attacker || attacker.team === this.actor.team || !attacker.alive) return;
    this.actor.flinch = 1;
    this.alerted = true;
    if (!this.visible) {
      this.lastSeen = { pos: attacker.pos.clone(), t: this.game.time, who: attacker };
      this.heard = this.lastSeen;
      this.urgentT = 1.2;
    }
    if (this.actor.hp < 55 && Math.random() < 0.45 && !this.opts.holdPosition) this.findCover(attacker);
  }

  perceive() {
    const me = this.actor, game = this.game;
    const eye = me.eye(_a);
    let best = null, bestScore = Infinity;
    const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
    const range = this.opts.range || (game.world.atm.fogDensity > 0.015 ? 52 : 70);
    for (const e of game.actors) {
      if (!e.alive || e.team === me.team || e.spawnShield > 0) continue;
      const dx = e.pos.x - me.pos.x, dz = e.pos.z - me.pos.z, d = Math.hypot(dx, dz);
      if (d > range) continue;
      const dot = (dx * fx + dz * fz) / (d || 1);
      const known = e === this.target || this.urgentT > 0;
      if (dot < (known ? -0.35 : 0.34) && d > 3.5) continue;
      // Agachado e parado à distância é mais difícil de notar.
      if (!known && e.crouchAmt > 0.6 && d > 30 && Math.hypot(e.vel.x, e.vel.z) < 1) continue;
      let seen = false, head = false;
      const hp = _b.set(e.pos.x, e.pos.y + 1.65 - e.crouchAmt * 0.45, e.pos.z);
      const cp = e.chest(_c);
      if (game.world.physics.los(eye, cp)) seen = true;
      else if (game.world.physics.los(eye, hp)) { seen = true; head = true; }
      if (!seen || game.effects.smokeBlocks(eye, cp)) continue;
      const score = d - (e === this.target ? 6 : 0);
      if (score < bestScore) { bestScore = score; best = { e, head }; }
    }
    if (best) {
      if (this.target !== best.e || !this.visible) {
        const d = me.pos.distanceTo(best.e.pos);
        const surprised = this.lastSeen && game.time - this.lastSeen.t < 2 ? 0.5 : 1;
        this.reactT = this.diff.reaction * rand(0.8, 1.35) * (0.75 + Math.min(1, d / 45) * 0.7) * surprised * (this.edge || 1);
        this.errMag = this.diff.aimError * 2.6;
        this.aimHead = Math.random() < this.diff.headBias;
        this.burst = 0;
        if (!this.alerted && this.opts.callout) this.opts.callout();
        this.alerted = true;
      }
      this.target = best.e; this.visible = true; this.headOnly = best.head;
      this.lastSeen = { pos: best.e.pos.clone(), t: game.time, who: best.e };
      // Avisa os companheiros próximos.
      for (const o of game.actors) {
        if (o !== me && o.alive && o.team === me.team && o.brain && !o.brain.visible && o.pos.distanceTo(me.pos) < 18) o.brain.heard = { pos: best.e.pos.clone(), t: game.time };
      }
    } else {
      this.visible = false;
      if (this.target && !this.target.alive) { this.target = null; this.lastSeen = null; }
    }
  }

  findCover(threat) {
    const me = this.actor, nav = this.game.world.nav, ph = this.game.world.physics;
    const te = threat.eye(new THREE.Vector3());
    let best = null, bd = Infinity;
    for (let i = 0; i < 18; i++) {
      const p = nav.randomNear(me.pos, 8);
      const probe = _b.set(p.x, p.y + 1.0, p.z);
      if (ph.los(te, probe)) continue;
      const d = p.distanceTo(me.pos);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) { this.cover = best; this.coverT = rand(2, 3.8); this.path = null; }
  }

  navigate(to) {
    this.path = this.game.world.nav.path(this.actor.pos, to);
    this.pathI = 0;
    this.goalPos = to.clone();
    this.repathT = rand(1.5, 2.5);
  }

  // Devolve a direção desejada de movimento até "to" (ou null se chegou).
  steer(to, dt, arrive = 0.7) {
    const me = this.actor;
    const dFinal = Math.hypot(to.x - me.pos.x, to.z - me.pos.z);
    if (dFinal < arrive) return null;
    this.repathT -= dt;
    if (!this.path || !this.goalPos || this.goalPos.distanceToSquared(to) > 4 || (this.repathT <= 0 && this.pathI >= this.path.length)) this.navigate(to);
    if (!this.path) return null;
    while (this.pathI < this.path.length - 1 && Math.hypot(this.path[this.pathI].x - me.pos.x, this.path[this.pathI].z - me.pos.z) < 0.45) this.pathI++;
    const wp = this.path[Math.min(this.pathI, this.path.length - 1)];
    const dx = wp.x - me.pos.x, dz = wp.z - me.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.25) { if (this.pathI >= this.path.length - 1) return null; this.pathI++; return { x: 0, z: 0 }; }
    return { x: dx / d, z: dz / d };
  }

  turnTo(yaw, pitch, dt, speed) {
    const me = this.actor;
    const dy = wrap(yaw - me.yaw), dp = pitch - me.pitch;
    const k = Math.min(1, dt * speed);
    const max = speed * dt;
    me.yaw = wrap(me.yaw + Math.max(-max, Math.min(max, dy * (0.35 + k))));
    me.pitch += Math.max(-max, Math.min(max, dp * (0.35 + k)));
    return Math.abs(wrap(yaw - me.yaw)) + Math.abs(pitch - me.pitch);
  }

  lookAt(point, dt, speed) {
    const eye = this.actor.eye(_a);
    const dx = point.x - eye.x, dy = point.y - eye.y, dz = point.z - eye.z;
    return this.turnTo(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)), dt, speed);
  }

  update(dt) {
    const me = this.actor, game = this.game;
    if (!me.alive) return;
    me.tickWeapon(dt);
    this.urgentT = Math.max(0, (this.urgentT || 0) - dt);
    this.nadeCd -= dt; this.coverT -= dt; this.crouchT -= dt;
    if (me.blind > 0) { this.blindUpdate(dt); return; }
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = rand(0.1, 0.16); if (!game.frozen) this.perceive(); }

    let wishX = 0, wishZ = 0, speed = 4.3, jump = false, wantCrouch = false, lean = 0;
    const def = me.weapon.def;
    const goal = (this.goal = game.mode ? game.mode.botGoal(this, dt) : null);
    let looking = false;

    // Troca para a arma adequada
    if (me.reloadT <= 0 && me.drawT <= 0) {
      const p = me.inv.primary, s = me.inv.secondary;
      if (p && (p.mag > 0 || p.reserve > 0) && me.slot !== 'primary' && (!this.visible || me.weapon.def.melee)) me.switchTo('primary');
      else if ((!p || (p.mag === 0 && p.reserve === 0)) && s && (s.mag > 0 || s.reserve > 0) && me.slot !== 'secondary') me.switchTo('secondary');
      else if (this.visible && p && p.mag === 0 && s && s.mag > 0 && me.slot === 'primary' && me.pos.distanceTo(this.target.pos) < 18) me.switchTo('secondary');
      else if ((!p || p.mag + p.reserve === 0) && (!s || s.mag + s.reserve === 0)) me.switchTo('knife');
    }

    const tgt = this.target;
    if (this.visible && tgt && tgt.alive && !game.frozen) {
      looking = true;
      const d = me.pos.distanceTo(tgt.pos);
      this.reactT -= dt;
      // Erro de mira que diminui enquanto acompanha o alvo
      const moving = Math.hypot(tgt.vel.x, tgt.vel.z);
      const floor = this.diff.aimError * (0.45 + moving * 0.16 + (tgt.sliding > 0 ? 0.8 : 0)) * (this.edge || 1);
      this.errMag += (floor - this.errMag) * Math.min(1, dt / this.diff.settle);
      this.errT -= dt;
      if (this.errT <= 0) { this.errT = rand(0.18, 0.4); this.err.set(rand(-1, 1), rand(-0.7, 0.7)); }
      const head = this.headOnly || this.aimHead;
      const aim = _b.set(tgt.pos.x, tgt.pos.y + (head ? 1.65 - tgt.crouchAmt * 0.45 : 1.22 - tgt.crouchAmt * 0.4), tgt.pos.z);
      const lead = Math.max(0, 0.09 - this.errMag);
      aim.x += tgt.vel.x * lead; aim.z += tgt.vel.z * lead;
      const eye = me.eye(_a);
      const dx = aim.x - eye.x, dy = aim.y - eye.y, dz = aim.z - eye.z, hd = Math.hypot(dx, dz);
      const yaw = Math.atan2(-dx, -dz) + this.err.x * this.errMag;
      const pitch = Math.atan2(dy, hd) + this.err.y * this.errMag * 0.6;
      const off = this.turnTo(yaw, pitch, dt, this.diff.turn);

      if (def.melee) {
        const s = this.steer(tgt.pos, dt, 1.4);
        if (s) { wishX = s.x; wishZ = s.z; speed = 5.2; }
        if (d < 1.9 && game.time >= me.nextShot) { me.nextShot = game.time + 0.7; meleeAttack(game, me, eye.clone(), me.forward(new THREE.Vector3())); }
      } else {
        if (this.reactT <= 0 && off < 0.05 + 0.7 / Math.max(2, d)) this.shoot(d);
        // Movimentação em combate
        this.strafeT -= dt;
        if (this.strafeT <= 0) {
          this.strafeT = rand(0.35, 1.1);
          this.strafe = Math.random() < 0.28 ? 0 : (this.strafe > 0 ? -1 : 1);
          if (Math.random() < 0.18 && d > 8) this.crouchT = rand(0.5, 1.4);
        }
        const rx = -dz / (hd || 1), rz = dx / (hd || 1);
        const scoped = def.scope, close = def.pellets || def.id === 'x';
        if (!scoped && !this.opts.stationary) {
          wishX = rx * this.strafe; wishZ = rz * this.strafe;
          speed = def.range > 40 && d > 20 ? 1.6 : 2.9;
          if ((close && d > 7) || d > def.range * 1.4) { if (!this.opts.holdPosition) { wishX += dx / hd; wishZ += dz / hd; speed = 4; } }
          else if (d < 4 && !close) { wishX -= dx / hd; wishZ -= dz / hd; }
        } else if (scoped) this.crouchT = Math.max(this.crouchT, 0.1);
      }
    } else if (this.lastSeen && game.time - this.lastSeen.t < 4.5 && !game.frozen) {
      // Perdeu o alvo: granada, avanço ou espera mirando na última posição.
      const ls = this.lastSeen.pos;
      const d = me.pos.distanceTo(ls);
      if (this.nadeCd <= 0 && d > 8 && d < 24 && me.inv.frag > 0) {
        this.nadeCd = rand(10, 18);
        if (Math.random() < this.diff.nade * 3) this.lob('frag', ls);
      }
      looking = true;
      this.lookAt(_b.set(ls.x, ls.y + 1.3, ls.z), dt, this.diff.turn * 0.8);
      const urgentObjective = goal && goal.urgent;
      if (!this.opts.holdPosition && !urgentObjective && game.time - this.lastSeen.t > 0.9) {
        const s = this.steer(ls, dt, 2.5);
        if (s) { wishX = s.x; wishZ = s.z; speed = 3.4; }
      } else if (urgentObjective) {
        const s = this.steer(goal.pos, dt, goal.arrive || 0.8);
        if (s) { wishX = s.x; wishZ = s.z; }
      }
    } else if (goal && !game.frozen) {
      const s = this.steer(goal.pos, dt, goal.arrive || 0.9);
      if (s) {
        wishX = s.x; wishZ = s.z;
        speed = goal.walk ? 1.8 : goal.run === false ? 3.4 : 4.7;
        if (this.heard && game.time - this.heard.t < 2.5) { looking = true; this.lookAt(_b.set(this.heard.pos.x, this.heard.pos.y + 1.3, this.heard.pos.z), dt, 6); }
        else { looking = true; this.turnTo(Math.atan2(-wishX, -wishZ), 0, dt, 7); }
      } else {
        // Parado no ponto: vigia ângulos.
        looking = true;
        if (this.heard && game.time - this.heard.t < 4) this.lookAt(_b.set(this.heard.pos.x, this.heard.pos.y + 1.3, this.heard.pos.z), dt, 6);
        else {
          this.lookT -= dt;
          if (this.lookT <= 0) {
            this.lookT = rand(1.1, 2.8);
            const at = goal.look;
            const base = at ? Math.atan2(-(at.x - me.pos.x), -(at.z - me.pos.z)) : Math.random() * 6.28;
            this.lookYaw = base + rand(-0.6, 0.6);
          }
          this.turnTo(this.lookYaw ?? me.yaw, 0, dt, 3.5);
        }
        if (goal.crouch) wantCrouch = true;
      }
    }

    // Recuar para a cobertura tem prioridade
    if (this.cover && this.coverT > 0 && !def.melee) {
      const s = this.steer(this.cover, dt, 0.6);
      if (s) { wishX = s.x; wishZ = s.z; speed = 4.8; }
      else { wishX = 0; wishZ = 0; wantCrouch = true; if (me.weapon.mag < me.weapon.def.mag) me.startReload(); }
    } else this.cover = null;

    // Recarga
    const g = me.weapon;
    if (!def.melee && g.reserve > 0) {
      if (g.mag === 0) { if (me.startReload() && this.visible && tgt && !this.opts.holdPosition) this.findCover(tgt); }
      else if (!this.visible && g.mag < g.def.mag * 0.5 && (!this.lastSeen || game.time - this.lastSeen.t > 2.5)) me.startReload();
    }
    // Cura em combate calmo
    if (!this.visible && me.hp < 45 && me.inv.medkit > 0) { me.inv.medkit--; me.hp = Math.min(me.maxHp, me.hp + 50); }

    if (!looking && (wishX || wishZ)) this.turnTo(Math.atan2(-wishX, -wishZ), 0, dt, 7);

    // Afasta-se de companheiros
    for (const o of game.actors) {
      if (o === me || !o.alive) continue;
      const dx = me.pos.x - o.pos.x, dz = me.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < 0.8 && d2 > 0.0001) { const d = Math.sqrt(d2); wishX += (dx / d) * (0.9 - d); wishZ += (dz / d) * (0.9 - d); }
    }

    // Destravar
    if (Math.abs(wishX) + Math.abs(wishZ) > 0.5 && !game.frozen) {
      this.stuckT += dt;
      if (this.stuckT > 0.8) {
        if (me.pos.distanceTo(this.lastPos) < 0.35) {
          jump = true; this.path = null; this.strafe *= -1;
          this.stuckCount = (this.stuckCount || 0) + 1;
          if (this.stuckCount > 2) { const p = game.world.nav.snap(me.pos.x + rand(-1, 1), me.pos.z + rand(-1, 1)); me.pos.set(p.x, p.y, p.z); this.stuckCount = 0; }
        } else this.stuckCount = 0;
        this.stuckT = 0; this.lastPos.copy(me.pos);
      }
    } else { this.stuckT = 0; this.lastPos.copy(me.pos); }

    me.crouching = wantCrouch || this.crouchT > 0 || (goal && goal.action && !wishX && !wishZ && !this.visible);
    if (!me.crouching && me.crouchAmt > 0.3 && !me.canStand()) me.crouching = true;
    me.crouchAmt += ((me.crouching ? 1 : 0) - me.crouchAmt) * Math.min(1, dt * 10);
    me.lean += (lean - me.lean) * Math.min(1, dt * 8);

    const len = Math.hypot(wishX, wishZ);
    if (len > 1) { wishX /= len; wishZ /= len; }
    let sp = speed * (def.speed || 1) * (this.opts.speed || 1);
    if (me.crouching) sp *= 0.45;
    if (game.frozen) sp = 0;
    me.move(dt, wishX * sp, wishZ * sp, jump);
    me.footsteps(dt);
  }

  blindUpdate(dt) {
    const me = this.actor;
    this.visible = false;
    me.yaw += Math.sin(this.game.time * 5 + me.id) * dt * 1.5;
    me.crouchAmt += (1 - me.crouchAmt) * Math.min(1, dt * 6);
    me.move(dt, 0, 0, false);
  }

  shoot(d) {
    const me = this.actor, game = this.game, g = me.weapon, def = g.def;
    if (me.reloadT > 0 && !def.shellReload) return;
    if (def.shellReload && me.reloadT > 0) { if (g.mag > 0) me.reloadT = 0; else return; }
    if (me.drawT > 0 || g.mag <= 0 || game.time < me.nextShot || this.pause > game.time) return;
    if (this.burst <= 0) {
      const b = !def.auto ? 1 : d < 9 ? 12 : d < 22 ? 5 : 3;
      this.burst = Math.max(1, Math.round(b * this.diff.burst * rand(0.7, 1.3)));
    }
    // Não atira através de um companheiro.
    const eye = me.eye(new THREE.Vector3()), fwd = me.forward(new THREE.Vector3());
    for (const o of game.actors) {
      if (o === me || !o.alive || o.team !== me.team) continue;
      const h = o.hitTest(eye.x, eye.y, eye.z, fwd.x, fwd.y, fwd.z);
      if (h && h.dist < d) return;
    }
    const moving = Math.min(1, Math.hypot(me.vel.x, me.vel.z) / 4);
    const spread = (def.scope ? def.adsSpread + 0.006 : def.spread * 0.55) + (def.moveSpread || 0) * moving * 0.35 + me.bloom;
    me.bloom = Math.min(0.05, me.bloom + def.recoilV * 0.3 * (1.4 - this.diff.settle * 0.5));
    const muzzle = me.muzzleWorld(new THREE.Vector3());
    game.effects.muzzle(muzzle, def.pellets || def.id === 'artico' ? 0.8 : 0.5);
    fireWeapon(game, me, eye, fwd, spread, muzzle);
    const slow = def.auto ? 1 : this.diff.burst > 1.1 ? 1.35 : 2.0;
    me.nextShot = game.time + (60 / def.rpm) * slow;
    this.burst--;
    if (this.burst <= 0) this.pause = game.time + (d < 9 ? rand(0.08, 0.2) : rand(0.2, 0.55)) / this.diff.burst;
  }

  lob(type, target) {
    const me = this.actor, game = this.game;
    const dx = target.x - me.pos.x, dz = target.z - me.pos.z, d = Math.hypot(dx, dz);
    // Só lança se houver espaço acima.
    const eye = me.eye(new THREE.Vector3());
    const dir = new THREE.Vector3(dx / d, 0.38, dz / d).normalize();
    if (game.world.physics.raycast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, 4)) return;
    me.inv[type]--;
    throwGrenade(game, me, type, dir, Math.min(1.15, Math.sqrt(d / 19)));
  }
}
