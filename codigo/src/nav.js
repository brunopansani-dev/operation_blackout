// Grade de navegação + A* para os bots.
import * as THREE from 'three';

const CELL = 0.6;
const R = 0.3;

export class NavGrid {
  constructor(physics, bounds, seeds) {
    this.x0 = bounds.x0; this.z0 = bounds.z0;
    this.w = Math.floor((bounds.x1 - bounds.x0) / CELL);
    this.h = Math.floor((bounds.z1 - bounds.z0) / CELL);
    const n = this.w * this.h;
    this.floor = new Float32Array(n);
    const raw = new Uint8Array(n);
    for (let j = 0; j < this.h; j++) {
      for (let i = 0; i < this.w; i++) {
        const x = this.x0 + (i + 0.5) * CELL, z = this.z0 + (j + 0.5) * CELL;
        let floor = 0;
        for (const b of physics.boxes) {
          if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1 && b.y1 <= 1.3 && b.y1 > floor) floor = b.y1;
        }
        const k = j * this.w + i;
        this.floor[k] = floor;
        raw[k] = physics.overlap(x, floor + 0.46, z, R, 1.2) ? 0 : 1;
      }
    }
    // Mantém só a região conectada aos pontos de partida.
    this.walk = new Uint8Array(n);
    const stack = [];
    for (const s of seeds) {
      const k = this.index(s.x, s.z);
      if (raw[k] && !this.walk[k]) { this.walk[k] = 1; stack.push(k); }
    }
    while (stack.length) {
      const k = stack.pop(); const i = k % this.w, j = (k / this.w) | 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= this.w || b >= this.h) continue;
        const q = b * this.w + a;
        if (raw[q] && !this.walk[q] && Math.abs(this.floor[q] - this.floor[k]) <= 0.42) { this.walk[q] = 1; stack.push(q); }
      }
    }
    // Custo extra perto de paredes para os caminhos ficarem naturais.
    this.cost = new Float32Array(n);
    this.cells = [];
    for (let k = 0; k < n; k++) {
      if (!this.walk[k]) continue;
      this.cells.push(k);
      const i = k % this.w, j = (k / this.w) | 0;
      let near = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= this.w || b >= this.h || !this.walk[b * this.w + a]) near++;
      }
      this.cost[k] = near ? 0.8 : 0;
    }
    this.g = new Float32Array(n); this.f = new Float32Array(n);
    this.parent = new Int32Array(n); this.mark = new Int32Array(n); this.stamp = 1;
  }

  index(x, z) {
    const i = Math.max(0, Math.min(this.w - 1, Math.floor((x - this.x0) / CELL)));
    const j = Math.max(0, Math.min(this.h - 1, Math.floor((z - this.z0) / CELL)));
    return j * this.w + i;
  }

  point(k) {
    return new THREE.Vector3(this.x0 + (k % this.w + 0.5) * CELL, this.floor[k], this.z0 + (((k / this.w) | 0) + 0.5) * CELL);
  }

  nearest(x, z) {
    const k = this.index(x, z);
    if (this.walk[k]) return k;
    const ci = k % this.w, cj = (k / this.w) | 0;
    for (let r = 1; r < 20; r++) {
      let best = -1, bd = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const a = ci + di, b = cj + dj;
        if (a < 0 || b < 0 || a >= this.w || b >= this.h) continue;
        const q = b * this.w + a;
        if (this.walk[q]) { const d = di * di + dj * dj; if (d < bd) { bd = d; best = q; } }
      }
      if (best >= 0) return best;
    }
    return this.cells[0];
  }

  snap(x, z) { return this.point(this.nearest(x, z)); }

  randomPoint() { return this.point(this.cells[(Math.random() * this.cells.length) | 0]); }

  randomNear(p, radius) {
    for (let t = 0; t < 12; t++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * radius;
      const k = this.index(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d);
      if (this.walk[k]) return this.point(k);
    }
    return this.snap(p.x, p.z);
  }

  clearLine(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const n = Math.ceil(Math.hypot(dx, dz) / (CELL * 0.5));
    let prev = this.floor[this.index(a.x, a.z)];
    const len = Math.hypot(dx, dz) || 1, px = -dz / len * 0.25, pz = dx / len * 0.25;
    for (let s = 0; s <= n; s++) {
      const t = n ? s / n : 0, x = a.x + dx * t, z = a.z + dz * t;
      const k = this.index(x, z);
      if (!this.walk[k] || !this.walk[this.index(x + px, z + pz)] || !this.walk[this.index(x - px, z - pz)]) return false;
      if (Math.abs(this.floor[k] - prev) > 0.42) return false;
      prev = this.floor[k];
    }
    return true;
  }

  path(from, to) {
    const start = this.nearest(from.x, from.z), goal = this.nearest(to.x, to.z);
    if (start === goal) return [this.point(goal)];
    const { w, h, g, f, parent, mark, walk, floor, cost } = this;
    const stamp = (this.stamp += 2);
    const heap = [];
    const push = (k) => {
      heap.push(k); let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[k]) break; heap[i] = heap[p]; i = p; }
      heap[i] = k;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0;
        for (;;) {
          let c = i * 2 + 1; if (c >= heap.length) break;
          if (c + 1 < heap.length && f[heap[c + 1]] < f[heap[c]]) c++;
          if (f[heap[c]] >= f[last]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      return top;
    };
    const gi = goal % w, gj = (goal / w) | 0;
    const heur = (i, j) => { const a = Math.abs(i - gi), b = Math.abs(j - gj); return Math.max(a, b) + 0.414 * Math.min(a, b); };
    g[start] = 0; f[start] = heur(start % w, (start / w) | 0); parent[start] = -1; mark[start] = stamp; push(start);
    let found = false;
    while (heap.length) {
      const k = pop();
      if (k === goal) { found = true; break; }
      if (mark[k] === stamp + 1) continue;
      mark[k] = stamp + 1;
      const i = k % w, j = (k / w) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const q = b * w + a;
        if (!walk[q] || mark[q] === stamp + 1 || Math.abs(floor[q] - floor[k]) > 0.42) continue;
        if (di && dj && (!walk[j * w + a] || !walk[b * w + i])) continue;
        const ng = g[k] + (di && dj ? 1.414 : 1) + cost[q];
        if (mark[q] !== stamp || ng < g[q]) { g[q] = ng; f[q] = ng + heur(a, b); parent[q] = k; mark[q] = stamp; push(q); }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let k = goal; k >= 0; k = parent[k]) cells.push(k);
    cells.reverse();
    const pts = cells.map((k) => this.point(k));
    // Suavização: pula pontos quando há linha direta.
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = Math.min(pts.length - 1, i + 14);
      while (j > i + 1 && !this.clearLine(pts[i], pts[j])) j--;
      out.push(pts[j]); i = j;
    }
    return out.length ? out : [pts[pts.length - 1]];
  }
}
