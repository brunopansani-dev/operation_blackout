// Tiros, dano, faca e granadas — mesma lógica para jogador e bots.
import * as THREE from 'three';
import { rayBox } from './physics.js';

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _p = new THREE.Vector3();

function spreadDir(base, spread, out) {
  _r.set(-base.z, 0, base.x).normalize();
  _u.crossVectors(_r, base).normalize();
  const a = Math.random() * Math.PI * 2, m = Math.sqrt(Math.random()) * spread;
  return out.copy(base).addScaledVector(_r, Math.cos(a) * m).addScaledVector(_u, Math.sin(a) * m).normalize();
}

// Dispara a arma atual. origin/aim: posição do olho e direção; visualFrom: ponta do cano.
export function fireWeapon(game, actor, origin, aim, spread, visualFrom) {
  const g = actor.weapon, def = g.def;
  if (def.melee) return meleeAttack(game, actor, origin, aim);
  g.mag--;
  actor.lastShot = game.time; actor.recoilIndex++;
  const pellets = def.pellets || 1;
  const dir = new THREE.Vector3();
  const hits = new Map();
  for (let i = 0; i < pellets; i++) {
    spreadDir(aim, spread, dir);
    traceBullet(game, actor, def, g.id, origin, dir, visualFrom, i < 3, hits);
  }
  for (const [victim, h] of hits) game.damage(victim, h.dmg, actor, g.id, h.head, h.point, h.dir);
  game.onShot(actor, def, visualFrom);
}

function traceBullet(game, actor, def, id, origin, dir, visualFrom, showTracer, hits) {
  const physics = game.world.physics;
  let ox = origin.x, oy = origin.y, oz = origin.z, travelled = 0, power = 1;
  let end = null;
  for (let pass = 0; pass < 2; pass++) {
    const wall = physics.raycast(ox, oy, oz, dir.x, dir.y, dir.z, 160);
    const maxD = wall ? wall.dist : 160;
    let victim = null, vh = null, best = maxD;
    for (const a of game.actors) {
      if (a === actor || !a.alive || a.team === actor.team) continue;
      const h = a.hitTest(ox, oy, oz, dir.x, dir.y, dir.z);
      if (h && h.dist < best) { best = h.dist; victim = a; vh = h; }
    }
    if (game.mode && game.mode.shootTargets) game.mode.shootTargets(actor, def, ox, oy, oz, dir, best, travelled);
    if (victim) {
      const point = new THREE.Vector3(ox + dir.x * best, oy + dir.y * best, oz + dir.z * best);
      const dist = travelled + best;
      let dmg = def.damage * power * Math.max(def.pellets ? 0.25 : 0.65, 1 - Math.max(0, dist - def.range) / (def.range * (def.pellets ? 1.1 : 2.5)));
      if (vh.part === 'head') dmg *= def.headMult; else if (vh.part === 'legs') dmg *= 0.75;
      const h = hits.get(victim) || { dmg: 0, head: false, point, dir: dir.clone() };
      h.dmg += dmg; h.head = h.head || vh.part === 'head'; h.point = point;
      hits.set(victim, h);
      game.effects.blood(point, dir, vh.part === 'head');
      end = point;
      break;
    }
    if (!wall) { end = new THREE.Vector3(ox + dir.x * 120, oy + dir.y * 120, oz + dir.z * 120); break; }
    end = wall.point;
    game.effects.impact(wall.point, wall.normal, wall.box.surf);
    if (Math.random() < 0.35) game.audio.play(wall.box.surf === 'metal' ? 'ping' : 'impact', { pos: wall.point, vol: 0.5 });
    // Penetração em madeira e vidro
    if (pass === 0 && (wall.box.surf === 'wood' || wall.box.surf === 'glass')) {
      const b = wall.box;
      let t = 0.05;
      while (t < 1.6) {
        const x = wall.point.x + dir.x * t, y = wall.point.y + dir.y * t, z = wall.point.z + dir.z * t;
        if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1 || z < b.z0 || z > b.z1) break;
        t += 0.05;
      }
      if (t >= 1.6) break;
      travelled += wall.dist + t; power *= 0.55;
      ox = wall.point.x + dir.x * (t + 0.01); oy = wall.point.y + dir.y * (t + 0.01); oz = wall.point.z + dir.z * (t + 0.01);
      continue;
    }
    break;
  }
  if (end && showTracer && (!actor.isPlayer || Math.random() < 0.7)) game.effects.tracer(visualFrom, end);
  // Zunido de bala passando perto do jogador
  const pl = game.player && game.player.actor;
  if (end && pl && pl.alive && actor !== pl && actor.team !== pl.team) {
    pl.eye(_p);
    const t = Math.max(0, (_p.x - origin.x) * dir.x + (_p.y - origin.y) * dir.y + (_p.z - origin.z) * dir.z);
    if (t < origin.distanceTo(end) - 1) {
      _o.copy(origin).addScaledVector(dir, t);
      if (_o.distanceTo(_p) < 1.4 && Math.random() < 0.6) { game.audio.play('whiz', { pos: _o, vol: 0.9 }); game.player.suppress(0.25); }
    }
  }
}

export function meleeAttack(game, actor, origin, aim, quick = false) {
  actor.lastShot = game.time;
  game.sfxAt('swing', actor, 0.6);
  const def = { damage: 55, headMult: 1.8 };
  let best = 2.1, victim = null, vh = null;
  const wall = game.world.physics.raycast(origin.x, origin.y, origin.z, aim.x, aim.y, aim.z, best);
  if (wall) best = wall.dist;
  for (const a of game.actors) {
    if (a === actor || !a.alive || a.team === actor.team) continue;
    // Tolerância horizontal maior para o golpe ser confiável.
    const dx = a.pos.x - actor.pos.x, dz = a.pos.z - actor.pos.z, d = Math.hypot(dx, dz);
    if (d < best && Math.abs(a.pos.y - actor.pos.y) < 1.4 && (dx * aim.x + dz * aim.z) / (d * Math.hypot(aim.x, aim.z) || 1) > 0.82) {
      best = d; victim = a; vh = a.hitTest(origin.x, origin.y, origin.z, aim.x, aim.y, aim.z);
    }
  }
  if (game.mode && game.mode.shootTargets) game.mode.shootTargets(actor, def, origin.x, origin.y, origin.z, aim, best, 0);
  if (victim) {
    const back = (-Math.sin(victim.yaw)) * aim.x + (-Math.cos(victim.yaw)) * aim.z > 0.45;
    const head = vh && vh.part === 'head';
    const point = victim.chest(new THREE.Vector3());
    game.effects.blood(point, aim, true);
    game.sfxAt('stab', victim, 0.9);
    game.damage(victim, back ? 220 : def.damage * (head ? def.headMult : 1), actor, 'faca', head, point, aim.clone());
  } else if (wall) {
    game.effects.impact(wall.point, wall.normal, wall.box.surf, false);
    game.audio.play('impact', { pos: wall.point, vol: 0.7 });
  }
  return victim;
}

// ---------- Granadas ----------
const nadeGeo = new THREE.SphereGeometry(0.07, 10, 8);
const nadeMats = {
  frag: new THREE.MeshStandardMaterial({ color: 0x3d4a2a, roughness: 0.5, metalness: 0.4 }),
  flash: new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.3, metalness: 0.8 }),
  smoke: new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.5, metalness: 0.5 }),
};

export function throwGrenade(game, actor, type, dir, strength = 1) {
  const mesh = new THREE.Mesh(nadeGeo, nadeMats[type]);
  mesh.castShadow = true;
  const pos = actor.eye(new THREE.Vector3()).addScaledVector(dir, 0.35);
  // Evita atravessar paredes ao lançar colado nelas.
  const e = actor.eye(new THREE.Vector3());
  if (!game.world.physics.los(e, pos)) pos.copy(e);
  const vel = dir.clone().multiplyScalar(15 * strength);
  vel.y += 3.2 * strength; vel.x += actor.vel.x * 0.6; vel.z += actor.vel.z * 0.6;
  mesh.position.copy(pos);
  game.world.scene.add(mesh);
  game.grenades.push({ mesh, pos, vel, type, owner: actor, t: 0, fuse: type === 'frag' ? 2.2 : type === 'flash' ? 1.5 : 1.8 });
  game.sfxAt('pin', actor, 0.6);
  game.onGrenadeThrown(actor, type);
}

export function updateGrenades(game, dt) {
  const ph = game.world.physics;
  for (let i = game.grenades.length - 1; i >= 0; i--) {
    const n = game.grenades[i];
    n.t += dt;
    n.vel.y -= 14 * dt;
    const steps = Math.ceil(n.vel.length() * dt / 0.1) || 1;
    for (let s = 0; s < steps; s++) {
      for (const ax of ['x', 'y', 'z']) {
        const prev = n.pos[ax];
        n.pos[ax] += n.vel[ax] * dt / steps;
        const hit = ph.overlap(n.pos.x, n.pos.y - 0.07, n.pos.z, 0.07, 0.14) || (ax === 'y' && n.pos.y < 0.07);
        if (hit) {
          n.pos[ax] = prev;
          if (Math.abs(n.vel[ax]) > 1.6) game.audio.play('bounce', { pos: n.pos, vol: 0.6 });
          n.vel[ax] *= -0.42;
          if (ax === 'y') { n.vel.x *= 0.72; n.vel.z *= 0.72; if (Math.abs(n.vel.y) < 0.8) n.vel.y = 0; }
        }
      }
    }
    n.mesh.position.copy(n.pos);
    n.mesh.rotation.x += n.vel.length() * dt * 2;
    if (n.t >= n.fuse) {
      game.world.scene.remove(n.mesh);
      game.grenades.splice(i, 1);
      detonate(game, n);
    }
  }
}

function detonate(game, n) {
  const pos = n.pos.clone(); pos.y += 0.15;
  if (n.type === 'smoke') {
    game.effects.smokeCloud(pos);
    game.audio.play('hiss', { pos, vol: 0.8, rev: 0.2 });
    return;
  }
  if (n.type === 'flash') {
    game.audio.play('flashbang', { pos, vol: 1.2, rev: 0.8 });
    game.effects.flashLight(pos, 300, 0.25, 0xffffff, 20);
    for (const a of game.actors) {
      if (!a.alive) continue;
      const eye = a.eye(new THREE.Vector3());
      const d = eye.distanceTo(pos);
      if (d > 24 || !game.world.physics.los(eye, pos) || game.effects.smokeBlocks(eye, pos)) continue;
      const facing = a.forward(new THREE.Vector3()).dot(_d.subVectors(pos, eye).normalize());
      const k = (facing > 0.35 ? 1 : facing > -0.2 ? 0.55 : 0.18) * Math.max(0.25, 1 - d / 28);
      const dur = 4.2 * k * (a.team === n.owner.team && a !== n.owner ? 0.4 : 1);
      a.blind = Math.max(a.blind, dur);
    }
    return;
  }
  explode(game, pos, 7, 115, n.owner, 'frag');
}

export function explode(game, pos, radius, power, owner, source) {
  game.effects.explosion(pos);
  game.audio.play('explosion', { pos, vol: 2.2, rev: 0.9, jitter: 0.1 });
  game.noise(owner, 60, pos);
  const from = pos.clone(); from.y += 0.35;
  for (const a of [...game.actors]) {
    if (!a.alive) continue;
    if (owner && a.team === owner.team && a !== owner) continue;
    const c = a.chest(new THREE.Vector3());
    const d = c.distanceTo(from);
    if (d > radius) continue;
    if (!game.world.physics.los(from, c) && !game.world.physics.los(from, a.eye(new THREE.Vector3()))) continue;
    let dmg = power * Math.pow(1 - d / radius, 0.8);
    if (a === owner) dmg *= 0.6;
    const dir = c.clone().sub(from).normalize();
    game.damage(a, dmg, owner, source, false, c, dir);
  }
  if (game.mode && game.mode.blastTargets) game.mode.blastTargets(pos, radius);
  if (game.player) game.player.shake(Math.max(0, 1 - game.player.actor.pos.distanceTo(pos) / 22));
}

export { rayBox };
