// Colisão por caixas alinhadas aos eixos (AABB) e lançamento de raios.
import * as THREE from 'three';

const STEP = 0.45;
const EPS = 0.001;

export class Physics {
  constructor() { this.boxes = []; }

  add(x0, y0, z0, x1, y1, z1, surf = 'concrete', extra = null) {
    const b = { x0, y0, z0, x1, y1, z1, surf };
    if (extra) Object.assign(b, extra);
    this.boxes.push(b);
    return b;
  }

  remove(box) { const i = this.boxes.indexOf(box); if (i >= 0) this.boxes.splice(i, 1); }

  overlap(x, y, z, r, h) {
    for (const b of this.boxes) {
      if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1 && y + h > b.y0 + EPS && y < b.y1 - EPS) return b;
    }
    return null;
  }

  // Move um corpo (pos = pés) resolvendo um eixo de cada vez.
  move(pos, delta, r, h, wasGround) {
    let onGround = false, hitWall = false, hitCeil = false;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(delta.x), Math.abs(delta.y), Math.abs(delta.z)) / 0.2));
    const sx = delta.x / steps, sy = delta.y / steps, sz = delta.z / steps;
    for (let s = 0; s < steps; s++) {
      for (const axis of ['x', 'z']) {
        const d = axis === 'x' ? sx : sz;
        if (!d) continue;
        pos[axis] += d;
        for (let guard = 0; guard < 4; guard++) {
          const b = this.overlap(pos.x, pos.y, pos.z, r, h);
          if (!b) break;
          const rise = b.y1 - pos.y;
          if (wasGround && rise > 0 && rise <= STEP && !this.overlap(pos.x, b.y1 + EPS, pos.z, r, h)) { pos.y = b.y1; continue; }
          pos[axis] = d > 0 ? b[axis + '0'] - r - EPS : b[axis + '1'] + r + EPS;
          hitWall = true;
        }
      }
      pos.y += sy;
      const b = this.overlap(pos.x, pos.y, pos.z, r, h);
      if (b) {
        if (sy <= 0) { pos.y = b.y1; onGround = true; } else { pos.y = b.y0 - h - EPS; hitCeil = true; }
      }
      if (pos.y <= 0) { pos.y = 0; onGround = true; }
    }
    // Gruda no chão ao descer escadas.
    if (!onGround && wasGround && delta.y <= 0) {
      const g = this.groundBelow(pos.x, pos.y, pos.z, r, STEP);
      if (g !== null) { pos.y = g; onGround = true; }
    }
    return { onGround, hitWall, hitCeil };
  }

  groundBelow(x, y, z, r, maxDrop) {
    let best = null;
    if (y <= maxDrop) best = 0;
    for (const b of this.boxes) {
      if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1 && b.y1 <= y + EPS && b.y1 >= y - maxDrop) {
        if (best === null || b.y1 > best) best = b.y1;
      }
    }
    return best;
  }

  // Raio contra o mundo. dir deve estar normalizado.
  raycast(ox, oy, oz, dx, dy, dz, max = 200) {
    let best = max, hit = null, axisHit = 0;
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    for (const b of this.boxes) {
      let t1 = (b.x0 - ox) * ix, t2 = (b.x1 - ox) * ix;
      let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2), axis = 0;
      t1 = (b.y0 - oy) * iy; t2 = (b.y1 - oy) * iy;
      let a = Math.min(t1, t2); if (a > tmin) { tmin = a; axis = 1; } tmax = Math.min(tmax, Math.max(t1, t2));
      t1 = (b.z0 - oz) * iz; t2 = (b.z1 - oz) * iz;
      a = Math.min(t1, t2); if (a > tmin) { tmin = a; axis = 2; } tmax = Math.min(tmax, Math.max(t1, t2));
      if (tmax >= tmin && tmax > 0 && tmin < best && tmin >= 0) { best = tmin; hit = b; axisHit = axis; }
    }
    if (dy < 0) {
      const t = -oy / dy;
      if (t >= 0 && t < best) { best = t; hit = GROUND; axisHit = 1; }
    }
    if (!hit) return null;
    const normal = new THREE.Vector3();
    if (axisHit === 0) normal.x = dx > 0 ? -1 : 1; else if (axisHit === 1) normal.y = dy > 0 ? -1 : 1; else normal.z = dz > 0 ? -1 : 1;
    return { dist: best, box: hit, normal, point: new THREE.Vector3(ox + dx * best, oy + dy * best, oz + dz * best) };
  }

  los(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    return !this.raycast(a.x, a.y, a.z, dx / d, dy / d, dz / d, d - 0.05);
  }
}

const GROUND = { surf: 'ground', x0: -999, y0: -1, z0: -999, x1: 999, y1: 0, z1: 999 };

// Raio contra caixa solta (para as zonas de acerto dos personagens).
export function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
  let t1 = (x0 - ox) * ix, t2 = (x1 - ox) * ix;
  let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
  t1 = (y0 - oy) * iy; t2 = (y1 - oy) * iy;
  tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
  t1 = (z0 - oz) * iz; t2 = (z1 - oz) * iz;
  tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
  if (tmax >= tmin && tmax > 0) return Math.max(tmin, 0);
  return Infinity;
}

export function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = cx - ox, ly = cy - oy, lz = cz - oz;
  const tca = lx * dx + ly * dy + lz * dz;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  if (d2 > r * r) return Infinity;
  const t = tca - Math.sqrt(r * r - d2);
  return t >= 0 ? t : (tca > 0 ? 0 : Infinity);
}
