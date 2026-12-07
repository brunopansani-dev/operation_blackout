// Partículas, traçantes, clarões, marcas de tiro, cápsulas e fumaça.
import * as THREE from 'three';
import { radialSprite, smokeSprite, flashSprite, holeSprite } from './textures.js';

let TEX = null;
function textures() {
  if (!TEX) TEX = { dot: radialSprite(), smoke: smokeSprite(), flash: flashSprite(), hole: holeSprite() };
  return TEX;
}

class Particles {
  constructor(scene, max, additive) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    this.data = Array.from({ length: max }, () => ({ v: new THREE.Vector3(), life: 0, max: 1, g: 0, drag: 0, a: 1 }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { map: { value: textures().dot }, scale: { value: 500 } },
      vertexShader: `attribute vec4 aColor; attribute float aSize; uniform float scale; varying vec4 vC;
        void main(){ vC=aColor; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=min(aSize*scale/max(0.1,-mv.z), 220.0); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vC;
        void main(){ float a=texture2D(map, gl_PointCoord).a; if(a*vC.a<0.01) discard; gl_FragColor=vec4(vC.rgb, vC.a*a); }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.cursor = 0;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, color, size, life, gravity = 9, drag = 0.5, alpha = 1) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    const d = this.data[i];
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    d.v.set(vx, vy, vz); d.life = d.max = life; d.g = gravity; d.drag = drag; d.a = alpha;
    this.col[i * 4] = color.r; this.col[i * 4 + 1] = color.g; this.col[i * 4 + 2] = color.b; this.col[i * 4 + 3] = alpha;
    this.size[i] = size;
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const d = this.data[i];
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { this.size[i] = 0; this.col[i * 4 + 3] = 0; continue; }
      d.v.y -= d.g * dt;
      d.v.multiplyScalar(Math.max(0, 1 - d.drag * dt));
      this.pos[i * 3] += d.v.x * dt; this.pos[i * 3 + 1] += d.v.y * dt; this.pos[i * 3 + 2] += d.v.z * dt;
      if (this.pos[i * 3 + 1] < 0.02 && d.g > 0) { this.pos[i * 3 + 1] = 0.02; d.v.set(d.v.x * 0.4, -d.v.y * 0.3, d.v.z * 0.4); }
      this.col[i * 4 + 3] = d.a * Math.min(1, (d.life / d.max) * 2);
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = true;
  }
}

const C = {
  spark: new THREE.Color(3.2, 1.8, 0.6), ember: new THREE.Color(2.5, 0.8, 0.2), dust: new THREE.Color(0.35, 0.33, 0.3),
  wood: new THREE.Color(0.28, 0.16, 0.07), blood: new THREE.Color(0.28, 0.01, 0.01), glass: new THREE.Color(0.6, 0.8, 1),
  debris: new THREE.Color(0.09, 0.08, 0.07),
};
const rr = (a) => (Math.random() - 0.5) * a;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    const T = textures();
    this.add = new Particles(scene, 900, true);
    this.solid = new Particles(scene, 700, false);

    const tg = new THREE.BoxGeometry(0.014, 0.014, 1); tg.translate(0, 0, 0.5);
    this.tracers = Array.from({ length: 48 }, () => {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.1, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; m.frustumCulled = false; scene.add(m);
      return { m, t: 0, from: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0 };
    });
    this.flashes = Array.from({ length: 20 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.flash, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      s.material.color.setRGB(2.4, 1.9, 1.3); s.visible = false; scene.add(s);
      return { s, t: 0 };
    });
    const dg = new THREE.PlaneGeometry(0.11, 0.11);
    const dm = new THREE.MeshBasicMaterial({ map: T.hole, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.decals = Array.from({ length: 140 }, () => { const m = new THREE.Mesh(dg, dm); m.visible = false; scene.add(m); return m; });
    const bg = new THREE.PlaneGeometry(1, 1);
    this.scorches = Array.from({ length: 8 }, () => {
      const m = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: T.dot, color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m;
    });
    this.puffs = Array.from({ length: 90 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.smoke, transparent: true, depthWrite: false }));
      s.visible = false; scene.add(s);
      return { s, t: 0, max: 1, v: new THREE.Vector3(), grow: 1, size: 1, alpha: 1 };
    });
    const cg = new THREE.CylinderGeometry(0.008, 0.008, 0.032, 6);
    const cm = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 0.9, roughness: 0.3 });
    this.casings = Array.from({ length: 40 }, () => {
      const m = new THREE.Mesh(cg, cm); m.visible = false; scene.add(m);
      return { m, v: new THREE.Vector3(), t: 0, bounced: false };
    });
    this.light = new THREE.PointLight(0xffb060, 0, 11, 1.6);
    scene.add(this.light);
    this.lightT = 0; this.lightPeak = 0; this.lightDur = 0.06;
    this.di = 0; this.ti = 0; this.fi = 0; this.pi = 0; this.ci = 0; this.si = 0;
    this.smokes = [];
  }

  flashLight(pos, intensity, dur = 0.06, color = 0xffb060, dist = 11) {
    this.light.position.copy(pos); this.light.color.setHex(color); this.light.distance = dist;
    this.lightPeak = intensity; this.lightT = this.lightDur = dur;
  }

  muzzle(pos, size = 0.5) {
    const f = this.flashes[this.fi++ % this.flashes.length];
    f.s.position.copy(pos); f.s.scale.setScalar(size * (0.8 + Math.random() * 0.4));
    f.s.material.rotation = Math.random() * 6.28; f.s.visible = true; f.t = 0.05;
    this.flashLight(pos, 18, 0.06);
  }

  tracer(from, to) {
    const t = this.tracers[this.ti++ % this.tracers.length];
    t.from.copy(from); t.dir.subVectors(to, from); t.len = t.dir.length();
    if (t.len < 3) return;
    t.dir.normalize(); t.t = 0; t.m.visible = true;
    t.m.position.copy(from); t.m.lookAt(to);
  }

  puff(pos, size, life, color, alpha, vy = 0.3, grow = 1.5, vx = 0, vz = 0) {
    const p = this.puffs[this.pi++ % this.puffs.length];
    p.s.position.copy(pos); p.t = p.max = life; p.size = size; p.alpha = alpha; p.grow = grow;
    p.v.set(vx + rr(0.2), vy, vz + rr(0.2));
    p.s.material.color.setHex(color); p.s.material.opacity = 0; p.s.material.rotation = Math.random() * 6.28;
    p.s.scale.setScalar(size); p.s.visible = true;
  }

  impact(point, normal, surf, decal = true) {
    const { x, y, z } = point, n = normal;
    const metal = surf === 'metal', wood = surf === 'wood', glass = surf === 'glass';
    const count = metal ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const s = metal ? 6 : 3;
      if (metal || (i < 2 && !wood)) this.add.emit(x, y, z, n.x * s * Math.random() + rr(4), n.y * s * Math.random() + rr(3) + 1, n.z * s * Math.random() + rr(4), C.spark, 0.035, 0.12 + Math.random() * 0.22, 12, 1);
      else this.solid.emit(x, y, z, n.x * 2.5 * Math.random() + rr(2), n.y * 2 + Math.random() * 1.5, n.z * 2.5 * Math.random() + rr(2), wood ? C.wood : glass ? C.glass : C.dust, 0.04 + Math.random() * 0.03, 0.5, 9, 1);
    }
    if (!metal && !glass) this.puff(point.clone().addScaledVector(n, 0.08), 0.18, 0.7, wood ? 0x6a5030 : 0x8a847a, 0.35, 0.25, 2.4, n.x * 0.5, n.z * 0.5);
    if (decal) {
      const d = this.decals[this.di++ % this.decals.length];
      d.position.copy(point).addScaledVector(n, 0.004);
      d.lookAt(d.position.x + n.x, d.position.y + n.y, d.position.z + n.z);
      d.rotateZ(Math.random() * 6.28);
      d.scale.setScalar(glass ? 1.6 : 0.8 + Math.random() * 0.4);
      d.visible = true;
    }
  }

  blood(point, dir, heavy = false) {
    const { x, y, z } = point;
    const n = heavy ? 18 : 9;
    for (let i = 0; i < n; i++) this.solid.emit(x, y, z, dir.x * 3 * Math.random() + rr(1.8), rr(1.8) + 0.6, dir.z * 3 * Math.random() + rr(1.8), C.blood, 0.045 + Math.random() * 0.04, 0.45, 9, 1.5, 0.9);
    this.puff(point, 0.15, 0.35, 0x5a0808, 0.5, 0, 2.5, dir.x, dir.z);
  }

  casing(pos, right) {
    const c = this.casings[this.ci++ % this.casings.length];
    c.m.position.copy(pos); c.v.copy(right).multiplyScalar(1.8 + Math.random()); c.v.y = 1.4 + Math.random();
    c.t = 1.4; c.bounced = false; c.m.visible = true; c.m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
  }

  explosion(pos) {
    const p = pos.clone(); p.y += 0.2;
    this.flashLight(p.clone().setY(p.y + 0.8), 140, 0.35, 0xff9a40, 20);
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * 6.28, u = Math.random(), s = 4 + Math.random() * 12;
      this.add.emit(p.x, p.y, p.z, Math.cos(a) * Math.sqrt(1 - u * u) * s, u * s, Math.sin(a) * Math.sqrt(1 - u * u) * s, i % 3 ? C.spark : C.ember, 0.06 + Math.random() * 0.08, 0.3 + Math.random() * 0.7, 10, 1.6);
    }
    for (let i = 0; i < 40; i++) this.solid.emit(p.x, p.y, p.z, rr(11), Math.random() * 8, rr(11), C.debris, 0.07 + Math.random() * 0.08, 1.3, 12, 0.5);
    for (let i = 0; i < 6; i++) this.add.emit(p.x + rr(0.8), p.y + Math.random() * 0.8, p.z + rr(0.8), rr(2), 1.5, rr(2), C.ember, 1.6 + Math.random(), 0.22 + Math.random() * 0.15, 0, 2, 0.9);
    for (let i = 0; i < 14; i++) this.puff(p.clone().add(new THREE.Vector3(rr(1.8), Math.random() * 1.2, rr(1.8))), 1.1 + Math.random(), 2 + Math.random() * 1.6, i < 7 ? 0x2a2724 : 0x55504a, 0.6, 0.5 + Math.random() * 0.6, 1.1, rr(1.4), rr(1.4));
    const s = this.scorches[this.si++ % this.scorches.length];
    s.position.set(pos.x, Math.max(0.025, pos.y - 0.08), pos.z); s.scale.setScalar(3.4); s.visible = true;
  }

  smokeCloud(pos, duration = 14, radius = 3.2) {
    const sprites = [];
    for (let i = 0; i < 30; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures().smoke, color: 0x9298a0, transparent: true, opacity: 0, depthWrite: false }));
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * radius * 0.78;
      s.userData = { target: new THREE.Vector3(pos.x + Math.cos(a) * r, pos.y + 0.4 + Math.random() * 2.1, pos.z + Math.sin(a) * r), rot: rr(0.3) };
      s.position.copy(pos); s.material.rotation = Math.random() * 6.28; s.scale.setScalar(0.4);
      this.scene.add(s); sprites.push(s);
    }
    const cloud = { pos: pos.clone().setY(pos.y + 1.2), radius, t: 0, duration, sprites, active: false };
    this.smokes.push(cloud);
    return cloud;
  }

  smokeBlocks(a, b) {
    for (const s of this.smokes) {
      if (!s.active) continue;
      const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
      const l2 = abx * abx + aby * aby + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((s.pos.x - a.x) * abx + (s.pos.y - a.y) * aby + (s.pos.z - a.z) * abz) / l2));
      const dx = a.x + abx * t - s.pos.x, dy = a.y + aby * t - s.pos.y, dz = a.z + abz * t - s.pos.z;
      if (dx * dx + dy * dy + dz * dz < s.radius * s.radius * 0.8) return true;
    }
    return false;
  }

  clear() {
    for (const s of this.smokes) for (const sp of s.sprites) { this.scene.remove(sp); sp.material.dispose(); }
    this.smokes = [];
    this.decals.forEach((d) => (d.visible = false));
    this.scorches.forEach((d) => (d.visible = false));
  }

  update(dt, viewHeight) {
    this.add.points.material.uniforms.scale.value = viewHeight * 0.7;
    this.solid.points.material.uniforms.scale.value = viewHeight * 0.7;
    this.add.update(dt); this.solid.update(dt);
    for (const t of this.tracers) {
      if (!t.m.visible) continue;
      t.t += dt;
      const head = t.t * 190, tail = Math.max(0, head - 7);
      if (tail >= t.len) { t.m.visible = false; continue; }
      t.m.position.copy(t.from).addScaledVector(t.dir, tail);
      t.m.scale.z = Math.max(0.01, Math.min(head, t.len) - tail);
    }
    for (const f of this.flashes) if (f.s.visible && (f.t -= dt) <= 0) f.s.visible = false;
    for (const p of this.puffs) {
      if (!p.s.visible) continue;
      p.t -= dt;
      if (p.t <= 0) { p.s.visible = false; continue; }
      const k = 1 - p.t / p.max;
      p.s.position.addScaledVector(p.v, dt); p.v.multiplyScalar(1 - dt * 1.2);
      p.s.scale.setScalar(p.size * (1 + k * p.grow));
      p.s.material.opacity = p.alpha * Math.min(1, k * 10) * (1 - k);
    }
    for (const c of this.casings) {
      if (!c.m.visible) continue;
      c.t -= dt;
      if (c.t <= 0) { c.m.visible = false; continue; }
      c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += dt * 12; c.m.rotation.z += dt * 7;
      if (c.m.position.y < 0.02) {
        c.m.position.y = 0.02; c.v.set(c.v.x * 0.4, Math.abs(c.v.y) * 0.3, c.v.z * 0.4);
        if (!c.bounced) { c.bounced = true; if (this.onCasing) this.onCasing(c.m.position); }
      }
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.t += dt; s.active = s.t > 0.5 && s.t < s.duration - 1.5;
      const grow = Math.min(1, s.t / 1.2), fade = Math.min(1, (s.duration - s.t) / 2.5);
      for (const sp of s.sprites) {
        sp.position.lerp(sp.userData.target, Math.min(1, dt * 3));
        sp.scale.setScalar(0.4 + grow * 2.5);
        sp.material.opacity = 0.85 * Math.max(0, fade) * Math.min(1, s.t * 2);
        sp.material.rotation += sp.userData.rot * dt;
      }
      if (s.t >= s.duration) { for (const sp of s.sprites) { this.scene.remove(sp); sp.material.dispose(); } this.smokes.splice(i, 1); }
    }
    if (this.lightT > 0) { this.lightT -= dt; this.light.intensity = this.lightPeak * Math.max(0, this.lightT / this.lightDur); } else this.light.intensity = 0;
  }
}
