// Construção dos cenários: a cidade de Porto Cinzento e o centro de treinamento.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Physics } from './physics.js';
import { NavGrid } from './nav.js';
import { materials, UV_SCALE, radialSprite, textTexture, reseed, rnd } from './textures.js';

export const ATMOSPHERES = {
  chuva: { name: 'Noite chuvosa', sky: [0x05070d, 0x1b2740, 0x3a3348], fog: 0x141c2c, fogDensity: 0.0115, sun: 0x9db8ff, sunI: 1.7, hemiSky: 0x7e98cc, hemiGround: 0x3a3028, hemiI: 1.5, rain: 1, lamps: 1, exposure: 1.18 },
  neblina: { name: 'Amanhecer com neblina', sky: [0x35465e, 0x9aa6b4, 0xd8b59a], fog: 0x8e98a6, fogDensity: 0.019, sun: 0xffd2a8, sunI: 1.9, hemiSky: 0xbccbe0, hemiGround: 0x4a4238, hemiI: 1.35, rain: 0, lamps: 0.55, exposure: 1.0 },
  entardecer: { name: 'Entardecer', sky: [0x1d2a4a, 0x7a5a78, 0xff9a55], fog: 0x5a4a5e, fogDensity: 0.0075, sun: 0xffa866, sunI: 2.9, hemiSky: 0x9ab0e0, hemiGround: 0x4a3426, hemiI: 1.2, rain: 0, lamps: 0.8, exposure: 1.08 },
  apagao: { name: 'Apagão', sky: [0x020308, 0x0c1322, 0x351c1c], fog: 0x0b101b, fogDensity: 0.016, sun: 0x8aa6ee, sunI: 1.55, hemiSky: 0x6a82b8, hemiGround: 0x2e241e, hemiI: 1.35, rain: 1, lamps: 0.4, exposure: 1.28 },
};

class Builder {
  constructor() {
    this.M = materials();
    this.physics = new Physics();
    this.group = new THREE.Group();
    this.bins = new Map();       // material -> geometrias (fundidas no fim)
    this.glows = [];             // manchas de luz no chão
    this.lights = [];
    this.coverPoints = [];
  }

  push(mat, geo) {
    if (!this.bins.has(mat)) this.bins.set(mat, []);
    this.bins.get(mat).push(geo);
  }

  // Caixa com UVs proporcionais ao tamanho (textura não estica).
  geoBox(x0, y0, z0, x1, y1, z1, scale) {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    if (scale > 0) {
      const faces = [[d, h, z0, y0], [d, h, z0, y0], [w, d, x0, z0], [w, d, x0, z0], [w, h, x0, y0], [w, h, x0, y0]];
      for (let f = 0; f < 6; f++) {
        const [fw, fh, ou, ov] = faces[f];
        for (let v = 0; v < 4; v++) {
          const i = f * 4 + v;
          uv.setXY(i, (ou + uv.getX(i) * fw) / scale, (ov + uv.getY(i) * fh) / scale);
        }
      }
    }
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return g;
  }

  // Bloco visual (sem colisão), por limites.
  deco(mat, x0, y0, z0, x1, y1, z1) { this.push(mat, this.geoBox(x0, y0, z0, x1, y1, z1, UV_SCALE[mat] ?? 2)); }

  // Bloco sólido: visual + colisão.
  solid(mat, x0, y0, z0, x1, y1, z1, surf = 'concrete', extra = null) {
    this.deco(mat, x0, y0, z0, x1, y1, z1);
    return this.physics.add(x0, y0, z0, x1, y1, z1, surf, extra);
  }

  // Centro + tamanho.
  box(mat, cx, cz, w, h, d, y = 0, surf = 'concrete', extra = null) {
    return this.solid(mat, cx - w / 2, y, cz - d / 2, cx + w / 2, y + h, cz + d / 2, surf, extra);
  }
  vis(mat, cx, cz, w, h, d, y = 0) { this.deco(mat, cx - w / 2, y, cz - d / 2, cx + w / 2, y + h, cz + d / 2); }

  cyl(mat, cx, y, cz, r, h, seg = 12, rotX = 0, rotZ = 0, r2 = r) {
    const g = new THREE.CylinderGeometry(r2, r, h, seg);
    if (rotX) g.rotateX(rotX);
    if (rotZ) g.rotateZ(rotZ);
    g.translate(cx, y, cz);
    this.push(mat, g);
  }

  // Mancha de luz aditiva no chão (reflexo molhado barato).
  glow(x, z, w, d, color, opacity = 0.25, y = 0.02) { this.glows.push({ x, z, w, d, color, opacity, y }); }

  light(color, intensity, distance, x, y, z, kind = 'lamp') {
    const l = new THREE.PointLight(color, intensity, distance, 1.7);
    l.position.set(x, y, z); l.userData.base = intensity; l.userData.kind = kind;
    this.lights.push(l); this.group.add(l);
    return l;
  }

  // ---------- Peças de cenário ----------
  crate(x, z, s = 1.1, y = 0) {
    const g = new THREE.BoxGeometry(s, s, s);
    g.translate(x, y + s / 2, z);
    this.push('crate', g);
    this.physics.add(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, 'wood');
  }

  container(x, z, along, mat, y = 0, len = 6) {
    const w = along === 'x' ? len : 2.4, d = along === 'x' ? 2.4 : len, h = 2.6;
    this.box(mat, x, z, w, h, d, y, 'metal');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.vis('darkSteel', x + sx * (w / 2 - 0.06), z + sz * (d / 2 - 0.06), 0.18, h + 0.04, 0.18, y);
    this.vis('darkSteel', x, z, w + 0.06, 0.12, d + 0.06, y + h - 0.08);
    const ex = along === 'x' ? x + w / 2 + 0.02 : x, ez = along === 'x' ? z : z + d / 2 + 0.02;
    for (const o of [-0.5, 0.5]) this.vis('steel', ex + (along === 'x' ? 0 : o), ez + (along === 'x' ? o : 0), 0.06, h - 0.4, 0.06, y + 0.2);
  }

  car(x, z, along, paint) {
    const L = 4.3, W = 1.9;
    const w = along === 'x' ? L : W, d = along === 'x' ? W : L;
    const rbox = (mat, lx, ly, lz, sx, sy, sz) => {
      const px = along === 'x' ? lx : lz, pz = along === 'x' ? lz : lx;
      this.vis(mat, x + px, z + pz, along === 'x' ? sx : sz, sy, along === 'x' ? sz : sx, ly);
    };
    rbox(paint, 0, 0.34, 0, L, 0.56, W);
    rbox(paint, 0, 0.9, 0, L * 0.98, 0.06, W * 0.96);
    rbox('glass', -0.2, 0.96, 0, 2.3, 0.46, W * 0.9);
    rbox(paint, -0.25, 1.42, 0, 1.8, 0.09, W * 0.86);
    for (const px of [-1.35, -0.2, 0.9]) rbox(paint, px, 0.96, 0, 0.08, 0.48, W * 0.91);
    rbox('rubber', L / 2, 0.34, 0, 0.14, 0.24, W); rbox('rubber', -L / 2, 0.34, 0, 0.14, 0.24, W);
    for (const s of [-0.62, 0.62]) { rbox('coolGlow', L / 2 + 0.05, 0.66, s, 0.05, 0.14, 0.36); rbox('redGlow', -L / 2 - 0.05, 0.66, s, 0.05, 0.12, 0.38); }
    for (const a of [-1.35, 1.35]) for (const s of [-0.9, 0.9]) {
      const px = along === 'x' ? a : s, pz = along === 'x' ? s : a;
      this.cyl('rubber', x + px, 0.37, z + pz, 0.37, 0.28, 16, along === 'x' ? Math.PI / 2 : 0, along === 'x' ? 0 : Math.PI / 2);
      this.cyl('steel', x + px, 0.37, z + pz, 0.18, 0.31, 10, along === 'x' ? Math.PI / 2 : 0, along === 'x' ? 0 : Math.PI / 2);
    }
    this.physics.add(x - w / 2, 0.0, z - d / 2, x + w / 2, 0.98, z + d / 2, 'metal');
    const cw = along === 'x' ? 2.3 : W * 0.9, cd = along === 'x' ? W * 0.9 : 2.3;
    const cx = along === 'x' ? x - 0.2 : x, cz = along === 'x' ? z : z - 0.2;
    this.physics.add(cx - cw / 2, 0.98, cz - cd / 2, cx + cw / 2, 1.5, cz + cd / 2, 'glass');
  }

  bus(x, z, along) {
    const L = 8.4, W = 2.5;
    const w = along === 'x' ? L : W, d = along === 'x' ? W : L;
    this.vis('busBody', x, z, w, 0.95, d, 0.45);
    this.vis('glass', x, z, w - 0.12, 0.95, d - 0.12, 1.4);
    this.vis('busBody', x, z, w, 0.45, d, 2.35);
    this.vis('carWhite', x, z, w - 0.5, 0.18, d - 0.4, 2.8);
    for (let k = -3; k <= 3; k++) this.vis('darkSteel', x + (along === 'x' ? k * 1.18 : 0), z + (along === 'x' ? 0 : k * 1.18), along === 'x' ? 0.12 : W - 0.06, 0.96, along === 'x' ? W - 0.06 : 0.12, 1.4);
    this.vis('lampGlow', x, z, along === 'x' ? L * 0.8 : W + 0.04, 0.05, along === 'x' ? W + 0.04 : L * 0.8, 2.3);
    for (const a of [-2.9, 2.9]) for (const s of [-1.15, 1.15]) {
      this.cyl('rubber', x + (along === 'x' ? a : s), 0.5, z + (along === 'x' ? s : a), 0.5, 0.34, 18, along === 'x' ? Math.PI / 2 : 0, along === 'x' ? 0 : Math.PI / 2);
    }
    this.physics.add(x - w / 2, 0, z - d / 2, x + w / 2, 2.98, z + d / 2, 'metal');
  }

  barrier(x, z, along, len = 2) {
    const w = along === 'x' ? len : 0.55, d = along === 'x' ? 0.55 : len;
    this.vis('concrete', x, z, w, 0.28, d);
    this.vis('concrete', x, z, along === 'x' ? len : 0.34, 0.76, along === 'x' ? 0.34 : len, 0.28);
    this.vis('paintYellow', x, z, along === 'x' ? len * 0.9 : 0.36, 0.1, along === 'x' ? 0.36 : len * 0.9, 0.82);
    this.physics.add(x - w / 2, 0, z - d / 2, x + w / 2, 1.05, z + d / 2, 'concrete');
  }

  sandbags(x, z, along, len = 2.4, rows = 3) {
    const g = new THREE.CapsuleGeometry(0.17, 0.34, 3, 8);
    g.rotateZ(Math.PI / 2);
    if (along === 'z') g.rotateY(Math.PI / 2);
    g.scale(1, 0.8, 1);
    for (let r = 0; r < rows; r++) {
      for (let p = -len / 2 + 0.3 + (r % 2) * 0.22; p < len / 2 - 0.1; p += 0.62) {
        const c = g.clone();
        c.translate(x + (along === 'x' ? p : 0), 0.15 + r * 0.27, z + (along === 'x' ? 0 : p));
        this.push('sandbag', c);
      }
    }
    const w = along === 'x' ? len : 0.45, d = along === 'x' ? 0.45 : len;
    this.physics.add(x - w / 2, 0, z - d / 2, x + w / 2, rows * 0.28 + 0.04, z + d / 2, 'sand');
  }

  barrel(x, z, mat = 'metalBlue') {
    this.cyl(mat, x, 0.56, z, 0.38, 1.12, 16);
    for (const y of [0.12, 0.56, 1.0]) this.cyl('darkSteel', x, y, z, 0.4, 0.05, 16);
    this.physics.add(x - 0.35, 0, z - 0.35, x + 0.35, 1.12, z + 0.35, 'metal');
  }

  dumpster(x, z, along) {
    const w = along === 'x' ? 2.2 : 1.2, d = along === 'x' ? 1.2 : 2.2;
    this.vis('metalGreen', x, z, w, 1.1, d, 0.18);
    this.vis('rubber', x, z, w + 0.1, 0.1, d + 0.1, 1.28);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.cyl('rubber', x + sx * (w / 2 - 0.2), 0.11, z + sz * (d / 2 - 0.2), 0.11, 0.1, 8, Math.PI / 2);
    this.physics.add(x - w / 2, 0, z - d / 2, x + w / 2, 1.38, z + d / 2, 'metal');
  }

  streetlamp(x, z, dirX, dirZ, lit = true, real = true) {
    this.cyl('darkSteel', x, 2.6, z, 0.09, 5.2, 8);
    this.cyl('darkSteel', x, 0.2, z, 0.18, 0.4, 8);
    const hx = x + dirX * 0.9, hz = z + dirZ * 0.9;
    this.vis('darkSteel', (x + hx) / 2, (z + hz) / 2, Math.abs(dirX) * 0.9 + 0.08, 0.08, Math.abs(dirZ) * 0.9 + 0.08, 5.15);
    this.vis('darkSteel', hx, hz, 0.46, 0.14, 0.46, 5.06);
    if (lit) {
      this.vis('lampGlow', hx, hz, 0.36, 0.05, 0.36, 5.01);
      this.glow(hx, hz, 7.5, 7.5, 0xffb766, 0.2);
      if (real) this.light(0xffbd75, 38, 15, hx, 4.7, hz);
    }
    this.physics.add(x - 0.12, 0, z - 0.12, x + 0.12, 5.2, z + 0.12, 'metal');
  }

  tree(x, z) {
    this.box('concrete', x, z, 1.3, 0.55, 1.3);
    this.cyl('wood', x, 1.55, z, 0.14, 2.2, 7);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.IcosahedronGeometry(0.55 + rnd() * 0.4, 1);
      g.translate(x + (rnd() - 0.5) * 1.2, 2.9 + rnd() * 0.9, z + (rnd() - 0.5) * 1.2);
      this.push('green', g);
    }
    this.physics.add(x - 0.16, 0.55, z - 0.16, x + 0.16, 2.6, z + 0.16, 'wood');
  }

  stairs(x, z, dir, width, height, mat = 'concreteDark') {
    // Sobe no sentido dir, terminando em (x, z).
    const n = Math.ceil(height / 0.25), rise = height / n, run = 0.6;
    const [dx, dz] = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] }[dir];
    for (let i = 0; i < n; i++) {
      const back = (n - i - 0.5) * run;
      const cx = x - dx * back, cz = z - dz * back;
      this.box(mat, cx, cz, dx ? run : width, rise * (i + 1), dz ? run : width);
    }
  }

  sign(text, x, y, z, rotY, w, h, color, glow) {
    const t = textTexture(text, { w: 512, h: Math.round(512 * h / w), color, glow, font: `bold ${Math.round(512 * h / w * 0.66)}px Arial Narrow, Arial, sans-serif` });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false }));
    m.position.set(x, y, z); m.rotation.y = rotY;
    this.group.add(m);
    return m;
  }

  // Prédio maciço com fachada, térreo, marquise e telhado detalhado.
  building(x0, z0, x1, z1, h, facade, baseMat = 'concreteDark') {
    this.solid(baseMat, x0, 0, z0, x1, 3.2, z1);
    this.solid(facade, x0, 3.2, z0, x1, h, z1);
    this.deco('concrete', x0 - 0.12, 3.1, z0 - 0.12, x1 + 0.12, 3.34, z1 + 0.12);
    this.deco('concrete', x0 - 0.15, h, z0 - 0.15, x1 + 0.15, h + 0.25, z1 + 0.15);
    // Portas e vitrines no térreo.
    for (const [axis, fixed, a, b, out] of [['x', z0, x0, x1, -1], ['x', z1, x0, x1, 1], ['z', x0, z0, z1, -1], ['z', x1, z0, z1, 1]]) {
      for (let p = a + 1.6; p < b - 1.2; p += 3.2) {
        const kind = rnd();
        const put = (mat, off, w, y, hh, depth) => {
          if (axis === 'x') this.deco(mat, p + off - w / 2, y, fixed + Math.min(0, out * depth), p + off + w / 2, y + hh, fixed + Math.max(0, out * depth));
          else this.deco(mat, fixed + Math.min(0, out * depth), y, p + off - w / 2, fixed + Math.max(0, out * depth), y + hh, p + off + w / 2);
        };
        if (kind < 0.3) { put('darkSteel', 0, 1.25, 0, 2.35, 0.05); put('steel', 0.4, 0.06, 1.05, 0.16, 0.09); }
        else if (kind < 0.62) { put('darkSteel', 0, 2.2, 0.85, 1.55, 0.04); put('glass', 0, 2.0, 0.95, 1.35, 0.06); }
        else if (kind < 0.8) put('metalGray', 0, 2.3, 0, 2.5, 0.07);
        else { put('darkSteel', 0.7, 0.7, 1.4, 0.9, 0.28); put('steel', 0.7, 0.5, 1.55, 0.6, 0.31); }
      }
    }
    // Telhado
    for (let i = 0; i < 3; i++) {
      const cx = x0 + 1 + rnd() * Math.max(0.1, x1 - x0 - 2), cz = z0 + 1 + rnd() * Math.max(0.1, z1 - z0 - 2);
      this.vis('metalGray', cx, cz, 0.8 + rnd(), 0.5 + rnd() * 0.7, 0.8 + rnd(), h + 0.25);
    }
  }

  // Parede com vãos. openings: [{a, b, y0, y1}] em coordenadas ao longo da parede.
  wall(mat, axis, fixed, a, b, height, openings = [], thick = 0.35, y = 0) {
    const put = (p0, p1, h0, h1) => {
      if (p1 - p0 < 0.01 || h1 - h0 < 0.01) return;
      if (axis === 'x') this.solid(mat, p0, y + h0, fixed - thick / 2, p1, y + h1, fixed + thick / 2);
      else this.solid(mat, fixed - thick / 2, y + h0, p0, fixed + thick / 2, y + h1, p1);
    };
    let cur = a;
    for (const o of [...openings].sort((m, n) => m.a - n.a)) {
      put(cur, o.a, 0, height);
      put(o.a, o.b, 0, o.y0 || 0);
      put(o.a, o.b, o.y1, height);
      cur = o.b;
    }
    put(cur, b, 0, height);
  }

  finish() {
    for (const [mat, geos] of this.bins) {
      const list = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      const merged = mergeGeometries(list, false);
      const mesh = new THREE.Mesh(merged, this.M[mat]);
      const emissive = /Glow|neon|paint/.test(mat);
      mesh.castShadow = !emissive && mat !== 'asphalt' && mat !== 'sidewalk';
      mesh.receiveShadow = !/Glow|neon/.test(mat);
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      list.forEach((g) => g.dispose());
    }
    const spot = radialSprite('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)');
    this.glowMeshes = [];
    for (const g of this.glows) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(g.w, g.d),
        new THREE.MeshBasicMaterial({ map: spot, color: g.color, transparent: true, opacity: g.opacity, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
      );
      m.rotation.x = -Math.PI / 2; m.position.set(g.x, g.y, g.z); m.userData.base = g.opacity;
      this.group.add(m); this.glowMeshes.push(m);
    }
  }
}

// ======================= CIDADE =======================
function buildCity(B) {
  const bounds = { x0: -36, x1: 36, z0: -30, z1: 30 };
  // Chão
  const ground = new THREE.PlaneGeometry(150, 130);
  ground.rotateX(-Math.PI / 2);
  const uv = ground.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 150 / 9, uv.getY(i) * 130 / 9);
  B.push('asphalt', ground);

  // Calçadas e pintura viária
  for (const [x0, z0, x1, z1] of [[-24, -5, -12, -3.6], [-8, -5, 6, -3.6], [10, -5, 24, -3.6], [-24, 3.6, -14, 5], [-10, 3.6, 2, 5], [6, 3.6, 24, 5], [-8, -15, 6, -13], [10, 11, 24, 13]]) {
    B.deco('sidewalk', x0, 0, z0, x1, 0.045, z1);
  }
  for (let x = -22; x < 23; x += 3.2) if (Math.abs(x) > 5) B.deco('paintYellow', x, 0, -0.09, x + 1.7, 0.012, 0.09);
  for (const x of [-23.4, 22.2]) for (let z = -3; z < 3.2; z += 0.9) B.deco('paintLine', x, 0, z, x + 1.4, 0.012, z + 0.45);
  for (let x = -22; x < 8; x += 3.4) B.deco('paintLine', x, 0, -22.05, x + 1.6, 0.012, -21.9);

  // ---- Perímetro: prédios altos em volta ----
  let x = -42;
  let k = 0;
  while (x < 42) {
    const w = 7 + rnd() * 6, hN = 9 + rnd() * 11, hS = 8 + rnd() * 9;
    B.building(x, -37, Math.min(42, x + w), -30, hN, 'facade' + (k % 4), ['concreteDark', 'brick', 'concrete'][k % 3]);
    B.building(x, 30, Math.min(42, x + w), 37, hS, 'facade' + ((k + 2) % 4), ['brick', 'concreteDark', 'concreteWarm'][k % 3]);
    x += w; k++;
  }
  let z = -30;
  while (z < 30) {
    const d = Math.min(30 - z, 8 + rnd() * 6);
    B.building(-43, z, -36, z + d, 8 + rnd() * 10, 'facade' + (k % 4), 'brick');
    B.building(36, z, 43, z + d, 8 + rnd() * 10, 'facade' + ((k + 1) % 4), 'concreteDark');
    z += d; k++;
  }
  // Skyline distante
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2, r = 62 + rnd() * 26;
    const w = 6 + rnd() * 8, h = 18 + rnd() * 34;
    B.vis('facade' + (i % 4), Math.cos(a) * r, Math.sin(a) * r * 0.9, w, h, w);
    if (rnd() < 0.3) B.vis('redGlow', Math.cos(a) * r, Math.sin(a) * r * 0.9, 0.4, 0.4, 0.4, h + 1.5);
  }

  // ---- Separadores entre as rotas ----
  // B1: Hotel (oeste, norte)
  B.building(-24, -13, -12, -5, 9.5, 'facade1', 'brick');
  // B2: Café Aurora (interior jogável)
  B.deco('sidewalk', -8, 0, -13, 6, 0.04, -5);
  B.wall('plasterOchre', 'x', -5.18, -8, 6, 3.4, [{ a: -6.4, b: -4.6, y1: 2.5 }, { a: -2.6, b: 0.8, y0: 1.05, y1: 2.5 }, { a: 2.6, b: 4.4, y1: 2.5 }]);
  B.wall('plasterOchre', 'x', -12.82, -8, 6, 3.4, [{ a: -4.8, b: -3.0, y1: 2.5 }, { a: -0.6, b: 1.8, y0: 1.2, y1: 2.4 }, { a: 3.4, b: 5.2, y1: 2.5 }]);
  B.wall('plasterOchre', 'z', -7.82, -13, -5, 3.4, [{ a: -10.2, b: -8.4, y1: 2.5 }]);
  B.wall('plasterOchre', 'z', 5.82, -13, -5, 3.4, [{ a: -10.0, b: -8.2, y1: 2.5 }]);
  B.solid('concreteDark', -8, 3.4, -13, 6, 3.65, -5);
  B.solid('facade0', -8, 3.65, -13, 6, 8.4, -5);
  B.box('wood', -1.2, -10.4, 4.4, 1.08, 0.8, 0, 'wood');        // balcão
  B.vis('steel', -2.4, -10.4, 0.6, 0.5, 0.45, 1.08);
  for (const [tx, tz] of [[-5.6, -7.4], [3.4, -7.2]]) {
    B.vis('darkSteel', tx, tz, 0.12, 0.76, 0.12);
    B.box('wood', tx, tz, 1.05, 0.08, 1.05, 0.76, 'wood');
  }
  B.box('wood', 4.9, -11.8, 1.2, 2.1, 0.5, 0, 'wood');
  B.vis('lampGlow', -1, -9, 3.2, 0.05, 0.22, 3.33);
  B.light(0xffc890, 14, 10, -1, 2.9, -9, 'indoor');
  B.sign('CAFÉ AURORA', -1, 3.02, -4.98, 0, 5.2, 0.7, '#ffd9a0', '#ff9a30');
  B.glow(-1, -4, 6, 3, 0xff9a40, 0.2);
  // B3: Banco (leste, norte)
  B.building(10, -11, 24, -5, 7.5, 'facade3', 'concrete');
  B.sign('BANCO DO PORTO', 17, 2.85, -4.9, 0, 6.5, 0.6, '#cfe4ff', '#4a8cff');
  // B4: Farmácia (oeste, sul)
  B.building(-24, 5, -14, 13, 8.5, 'facade2', 'concreteWarm');
  B.sign('FARMÁCIA 24H', -19, 2.85, 4.88, Math.PI, 5.5, 0.65, '#b8ffd0', '#18d868');
  B.vis('greenGlow', -14.9, 4.88, 0.9, 0.28, 0.06, 2.7); B.vis('greenGlow', -14.9, 4.88, 0.28, 0.9, 0.06, 2.39);
  B.glow(-19, 3.4, 8, 3.5, 0x30e880, 0.14);
  // B5: Cinema (centro, sul)
  B.building(-10, 6, 2, 13, 10, 'facade0', 'brick');
  B.vis('darkSteel', -4, 5.4, 6.4, 0.35, 1.3, 3.0);
  B.vis('neonPink', -4, 4.74, 6.4, 0.07, 0.05, 3.02); B.vis('neonPink', -4, 4.74, 6.4, 0.07, 0.05, 3.3);
  B.sign('CINE IMPÉRIO', -4, 4.25 - 0.32, 5.9, Math.PI, 6.2, 0.9, '#ff9ccb', '#ff2d84');
  B.glow(-4, 3.2, 9, 5, 0xff3d90, 0.2);
  // B6: Oficina (leste, sul)
  B.building(6, 5, 24, 11, 6.8, 'facade2', 'concreteDark');
  B.sign('OFICINA MARÉ', 14, 2.85, 4.9, Math.PI, 5.5, 0.6, '#a8f4ff', '#18c8e8');
  B.vis('neonCyan', 14, 4.93, 6.2, 0.06, 0.04, 2.45);
  B.glow(14, 3.2, 8, 3.5, 0x25d8ff, 0.15);

  // ---- Bases ----
  // muros com cartaz na saída das bases (cortam a visão de base a base)
  for (const s of [-1, 1]) {
    B.wall('concreteDark', 'z', s * 27.5, -3, 3, 2.7, [], 0.45);
    B.vis('paintYellow', s * 27.5, 0, 0.47, 0.12, 6.02, 1.1);
    B.sign(s < 0 ? 'SETOR OESTE' : 'SETOR LESTE', s * 27.5 - s * 0.24, 2.1, 0, -s * Math.PI / 2, 4, 0.55, '#e8eef6', '#000000');
    B.sign('PORTO CINZENTO', s * 27.5 + s * 0.24, 2.1, 0, s * Math.PI / 2, 4.4, 0.55, '#ffb238', '#ff8a10');
  }
  B.container(-28.5, -14, 'z', 'metalBlue', 0, 6);
  B.container(-28.5, 14, 'z', 'metalBlue', 0, 6);
  B.container(28.5, -9.5, 'z', 'metalRed', 0, 5);
  B.container(28.5, 9.5, 'z', 'metalRed', 0, 5);
  B.car(-33, -22, 'z', 'carBlack'); B.car(33, 21, 'z', 'carWhite');
  B.sandbags(-31, 7, 'z'); B.sandbags(31, -4.6, 'z');

  // ---- Meio: Avenida Central ----
  B.bus(-1.5, 1.6, 'x');
  B.car(9.5, -2.3, 'x', 'carYellow');
  B.car(-14.5, 1.9, 'x', 'carRed');
  B.barrier(-8.6, -2.4, 'z', 2.4); B.barrier(6, 2.6, 'z', 2.2); B.barrier(17, 1.2, 'z', 2.6);
  B.crate(-19.5, -2.6, 1.1); B.crate(-19.5, -1.45, 1.1); B.crate(-19.5, -2.0, 1.0, 1.1);
  B.crate(14, 3.0, 1.2);
  B.sandbags(-4.5, -2.6, 'x', 2.4, 3);
  B.dumpster(21, -3.9, 'x');

  // ---- Norte: Rua do Mercado / Ponto A ----
  B.car(-18, -17, 'x', 'carWhite');
  B.dumpster(-21.5, -14.0, 'x');
  B.crate(-13, -28.9, 1.2); B.crate(-11.7, -28.9, 1.2); B.crate(-12.4, -28.9, 1.1, 1.2);
  // barracas do mercado
  for (const [sx, sz, fab] of [[-6, -27, 'fabricRed'], [0, -27, 'fabricBlue'], [-3, -18.5, 'fabricBlue']]) {
    B.box('wood', sx, sz, 2.6, 0.95, 1.0, 0, 'wood');
    for (const px of [-1.25, 1.25]) for (const pz of [-0.5, 0.5]) B.vis('darkSteel', sx + px, sz + pz, 0.07, 2.4, 0.07);
    B.vis(fab, sx, sz, 3.0, 0.07, 1.8, 2.4);
    for (let i = 0; i < 7; i++) B.vis(['carYellow', 'carRed', 'green'][i % 3], sx - 1 + i * 0.33, sz + (rnd() - 0.5) * 0.4, 0.24, 0.14, 0.3, 0.95);
  }
  B.vis('lampGlow', -3, -18.5, 1.4, 0.05, 0.08, 2.34);
  B.crate(3.5, -15.5, 1.2); B.crate(4.7, -15.8, 1.0);
  // muro que quebra a linha de visão até o ponto A
  B.wall('brick', 'z', 8, -30, -19.5, 3.4, [{ a: -26.6, b: -24.2, y1: 2.6 }]);
  B.deco('concrete', 7.78, 3.4, -30, 8.22, 3.56, -19.5);
  // Ponto A: doca elevada
  B.box('concreteDark', 20.5, -27.4, 9, 1.0, 5.2);
  B.deco('paintYellow', 16, 1.0, -24.95, 25, 1.012, -24.8);
  B.stairs(16, -27.4, '+x', 2.4, 1.0);
  B.crate(22.5, -28.4, 1.2, 1.0); B.crate(18.2, -25.6, 0.9, 1.0);
  B.container(24, -16, 'z', 'metalYellow', 0, 5);
  B.crate(14, -19, 1.3); B.crate(15.35, -19, 1.1); B.crate(14.5, -19, 0.9, 1.3);
  B.sandbags(20.5, -20, 'z', 2.6);
  B.barrel(12.2, -27.8, 'metalRed'); B.barrel(13.1, -28.5); B.barrel(11.6, -13, 'metalRed');
  B.car(19, -13.6, 'x', 'carBlack');
  B.sign('A', 25.0, 2.9, -29.9, 0, 2.4, 2.4, '#ff5040', '#ff2010');
  B.sign('A', 9.95, 2.4, -8, -Math.PI / 2, 1.6, 1.6, '#ff5040', '#ff2010');

  // ---- Sul: Pátio de Cargas / Ponto B ----
  B.container(-19, 21, 'x', 'metalRed');
  B.container(-19, 21, 'x', 'metalGreen', 2.6);
  B.container(-8, 15.4, 'x', 'metalGray');
  B.container(-5, 26.5, 'x', 'metalBlue');
  B.container(4, 20, 'z', 'metalGreen');
  B.container(8.6, 27, 'x', 'metalYellow', 0, 5);
  B.crate(-12, 23.5, 1.2); B.crate(-1.5, 20.5, 1.3); B.crate(-1.5, 21.8, 1.0);
  B.barrel(-24, 28.6); B.barrel(-23.1, 28.9, 'metalYellow');
  B.dumpster(-12, 14.2, 'x');
  // Ponto B
  B.container(24.5, 18, 'z', 'metalBlue', 0, 6);
  B.container(18, 28.2, 'x', 'metalRed', 0, 6);
  B.container(14.5, 15.6, 'x', 'metalGray', 0, 4);
  B.crate(19.5, 21.5, 1.3); B.crate(20.9, 21.5, 1.1); B.crate(19.9, 21.5, 0.9, 1.3);
  B.crate(13.5, 23.5, 1.1);
  B.sandbags(16.5, 19, 'x', 2.4);
  B.barrel(24.6, 26.8, 'metalRed'); B.barrel(23.7, 27.4);
  B.sign('B', 24.5 - 1.23, 1.5, 18, -Math.PI / 2, 2, 2, '#ffb640', '#ff8a10');
  B.sign('B', 6.4, 3.9, 11.12, 0, 1.8, 1.8, '#ffb640', '#ff8a10');
  for (const [sx, sz, col] of [[17, -20, 0xff4030], [17, 20.5, 0xffa020]]) {
    B.glow(sx, sz, 9, 9, col, 0.09, 0.016);
    for (const o of [-3.2, 3.2]) { B.deco('paintYellow', sx - 3.2, 0, sz + o - 0.06, sx + 3.2, 0.014, sz + o + 0.06); B.deco('paintYellow', sx + o - 0.06, 0, sz - 3.2, sx + o + 0.06, 0.014, sz + 3.2); }
  }

  // ---- Torre de transmissão (marco visual) ----
  const tx = 31.5, tz = -26;
  B.box('concrete', tx, tz, 3.2, 0.9, 3.2);
  for (let y = 0.9; y < 17; y += 2) {
    const s = 1.2 - y * 0.045;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.vis('metalGray', tx + sx * s, tz + sz * s, 0.14, 2.05, 0.14, y);
    B.vis('darkSteel', tx, tz - s, s * 2, 0.08, 0.08, y); B.vis('darkSteel', tx, tz + s, s * 2, 0.08, 0.08, y);
    B.vis('darkSteel', tx - s, tz, 0.08, 0.08, s * 2, y); B.vis('darkSteel', tx + s, tz, 0.08, 0.08, s * 2, y);
  }
  B.cyl('darkSteel', tx, 18.5, tz, 0.07, 4, 6);
  B.vis('redGlow', tx, tz, 0.24, 0.24, 0.24, 20.5);

  // Postes
  B.streetlamp(-25.5, -4.4, 0, 1); B.streetlamp(-11, 4.4, 0, -1); B.streetlamp(8, -4.4, 0, 1);
  B.streetlamp(25.5, 4.4, 0, -1); B.streetlamp(-14, -29, 0, 1); B.streetlamp(17, -23.4, 0, -1, true, true);
  B.streetlamp(-14, 29, 0, -1); B.streetlamp(11, 20.5, 1, 0); B.streetlamp(-33.5, -8, 1, 0, true, false);
  B.streetlamp(33.5, 14, -1, 0, true, false); B.streetlamp(-3, -29.3, 0, 1, true, false);

  B.tree(-32, 21); B.tree(32, -17); B.tree(-22.5, 15); B.tree(33, 2.5);

  // Fios cruzando a rua
  for (const [wx, wy] of [[-17, 6.2], [-2, 6.8], [15, 6]]) B.deco('rubber', wx, wy, -5, wx + 0.035, wy + 0.035, 5);

  return {
    bounds,
    spawns: {
      alfa: [[-32, -2.5], [-32, 2.5], [-33.5, -6], [-33.5, 6], [-31, -9], [-31, 10], [-33, 0]],
      omega: [[32, -2.5], [32, 2.5], [33.5, -6], [33.5, 6], [31, -9], [31, 13], [33, 0]],
    },
    spawnYaw: { alfa: -Math.PI / 2, omega: Math.PI / 2 },
    sites: { A: new THREE.Vector3(17, 0, -20), B: new THREE.Vector3(17, 0, 20.5) },
    points: { A: new THREE.Vector3(-1, 0, -22), B: new THREE.Vector3(1, 0, -1.6), C: new THREE.Vector3(-2, 0, 20) },
    hotspots: [[-18, -22], [-2, -22], [17, -20], [-10, -9], [-1, -8], [-12, 0], [1, -2], [12, 0], [-12, 9], [4, 9], [-14, 17], [-2, 18], [17, 20], [8, 15], [26, -15], [-26, -20], [-26, 22], [26, 23]],
    holds: {
      A: [[22, -26.5], [23, -21], [13, -13.5], [18, -16], [25, -12], [11, -22], [18, -22.5]],
      B: [[22, 25], [22, 15], [10, 15], [14, 26], [21, 18], [11, 23], [26, 23]],
      mid: [[18, -1.5], [22, 3], [12, 2], [26, -2]],
    },
    stages: { A: [[1, -22], [-8, -22], [4.5, -9]], B: [[1, 17], [-8, 20], [4, 8]] },
    mapRects: [[-24, -13, -12, -5], [-8, -13, 6, -5], [10, -11, 24, -5], [-24, 5, -14, 13], [-10, 6, 2, 13], [6, 5, 24, 11]],
  };
}

// ======================= TREINAMENTO =======================
function buildTraining(B) {
  const bounds = { x0: -28, x1: 28, z0: -22, z1: 22 };
  const ground = new THREE.PlaneGeometry(90, 80);
  ground.rotateX(-Math.PI / 2);
  const uv = ground.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 36, uv.getY(i) * 32);
  B.push('sidewalk', ground);
  B.solid('concrete', -29, 0, -23, 29, 4.5, -22); B.solid('concrete', -29, 0, 22, 29, 4.5, 23);
  B.solid('concrete', -29, 0, -22, -28, 4.5, 22); B.solid('concrete', 28, 0, -22, 29, 4.5, 22);
  for (let x = -24; x <= 24; x += 8) { B.vis('lampGlow', x, -21.9, 1.6, 0.18, 0.12, 4.0); B.vis('lampGlow', x, 21.9, 1.6, 0.18, 0.12, 4.0); }
  for (let i = 0; i < 20; i++) B.vis('facade' + (i % 4), Math.cos(i / 20 * 6.28) * 55, Math.sin(i / 20 * 6.28) * 48, 9, 16 + rnd() * 20, 9);

  // Estande de tiro (norte), atira no sentido -z
  B.deco('paintYellow', -20, 0, -1.1, 4, 0.014, -0.9);
  for (let x = -20; x <= 4; x += 4) {
    B.box('darkSteel', x, -2.4, 0.14, 1.2, 1.6);
    B.deco('paintLine', x - 0.03, 0, -21, x + 0.03, 0.012, -3.4);
  }
  for (let x = -18; x <= 2; x += 4) B.box('wood', x, -1.7, 2.6, 0.98, 0.35, 0, 'wood');
  for (const [d, z] of [['10 M', -11], ['20 M', -21]]) B.sign(d, -23.5, 1.6, z + 0.3, 0, 2, 0.7, '#ffd25a', '#a86a00');
  B.wall('concreteDark', 'z', 6, -22, -4, 3, [{ a: -8, b: -5.8, y1: 2.4 }]);
  B.sign('ESTANDE DE TIRO', -8, 3.8, -21.85, 0, 9, 0.9, '#cfe9ff', '#2a8cff');

  // Percurso de movimentação (sul)
  B.sign('PERCURSO TÁTICO', -8, 3.8, 21.85, Math.PI, 9, 0.9, '#ffd9a0', '#ff8a20');
  B.wall('concreteDark', 'x', 6, -22, 14, 1.0, [{ a: -18, b: -16, y1: 1.0 }]);
  B.box('crate', -14, 11, 1.4, 0.45, 3, 0, 'wood');
  B.box('crate', -11, 11, 1.4, 0.9, 3, 0, 'wood');
  B.box('crate', -8, 11, 1.4, 1.35, 3, 0, 'wood');
  // túnel baixo (agachar/deslizar)
  B.box('metalGray', -2, 9.6, 4.5, 2.4, 0.3, 0, 'metal'); B.box('metalGray', -2, 12.4, 4.5, 2.4, 0.3, 0, 'metal');
  B.box('metalYellow', -2, 11, 4.5, 0.35, 2.5, 1.38, 'metal');
  B.barrier(4, 11, 'z', 3); B.sandbags(8, 10.5, 'z', 2.6); B.barrier(12, 12.5, 'z', 3);
  B.box('concreteDark', 20, 13, 6, 1.5, 5); B.stairs(17, 13, '+x', 2, 1.5);
  B.crate(-20, 14, 1.2); B.crate(-20, 15.3, 1.0); B.container(10, 18.5, 'x', 'metalBlue');
  B.sign('AGACHE / DESLIZE', -4.3, 2.8, 11, -Math.PI / 2, 3.2, 0.45, '#ffffff', '#000000');

  // Armaria
  B.box('wood', 19, -15, 6, 1.0, 1.1, 0, 'wood');
  for (let i = 0; i < 5; i++) { B.vis('darkSteel', 16.8 + i * 1.1, -15, 0.8, 0.16, 0.2, 1.0); B.vis('darkSteel', 16.7 + i * 1.1, -15, 0.14, 0.14, 0.14, 1.16); }
  B.box('metalGreen', 19, -20.4, 8, 2.6, 1.4, 0, 'metal');
  B.sign('ARMARIA  [B]', 19, 3.1, -19.6, 0, 6, 0.8, '#b8ffd0', '#18d868');
  B.glow(19, -13, 8, 6, 0x40ff90, 0.08);
  B.light(0xffe0b0, 30, 18, 18, 3.8, -13);
  B.light(0xffe0b0, 28, 18, -8, 4.2, -6);
  B.light(0xffe0b0, 28, 18, -6, 4.2, 12);
  B.light(0x9fd4ff, 26, 18, 18, 4.2, 10);
  for (const [x, z] of [[-26, -3], [26, 3], [-26, 20], [26, -20]]) B.streetlamp(x, z, x < 0 ? 1 : -1, 0, true, false);

  return {
    bounds,
    spawns: { alfa: [[14, -4], [14, 0], [16, 2]], omega: [[22, 4], [24, 8], [20, 3], [23, 18]] },
    spawnYaw: { alfa: Math.PI / 2, omega: Math.PI / 2 },
    sites: {}, points: {},
    hotspots: [[14, 0], [22, 8], [0, 3], [-20, 18], [20, 18], [-18, 2]],
    holds: { A: [], B: [], mid: [] }, stages: { A: [], B: [] },
    mapRects: [[-22, 5.8, 14, 6.2], [5.8, -22, 6.2, -4]],
    targets: [
      { x: -18, z: -11 }, { x: -14, z: -16 }, { x: -10, z: -21 }, { x: -6, z: -11, move: 1.6 },
      { x: -2, z: -16, move: 1.8 }, { x: 2, z: -21 }, { x: -18, z: -21 }, { x: -10, z: -11 },
    ],
    course: { start: new THREE.Vector3(-17, 0, 4.4), end: new THREE.Vector3(20, 1.5, 13) },
  };
}

// ---------- Céu, chuva, ambiente ----------
function makeSky(atm) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(atm.sky[0]) }, mid: { value: new THREE.Color(atm.sky[1]) }, low: { value: new THREE.Color(atm.sky[2]) },
      time: { value: 0 }, flash: { value: 0 },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top, mid, low; uniform float time, flash; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fb(vec2 p){ float v=0.0,a=0.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.1; a*=0.5; } return v; }
      void main(){
        vec3 d = normalize(vP);
        float y = max(d.y, 0.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.22, y));
        c = mix(c, top, smoothstep(0.22, 0.75, y));
        vec2 uv = d.xz / (y + 0.18) * 1.4 + vec2(time*0.008, time*0.004);
        float cl = smoothstep(0.42, 0.85, fb(uv));
        c = mix(c, c*0.45 + low*0.18, cl * smoothstep(0.02,0.2,y));
        c += flash * (0.25 + cl*0.9) * vec3(0.55,0.65,0.9);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), mat);
  m.renderOrder = -10; m.frustumCulled = false;
  return m;
}

function makeRain(count) {
  const pos = new Float32Array(count * 6), seed = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = Math.random() * 36 - 18, y = Math.random() * 18, z = Math.random() * 36 - 18, s = Math.random();
    pos.set([x, y, z, x, y, z], i * 6); seed[i * 2] = s; seed[i * 2 + 1] = s;
  }
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) end[i * 2 + 1] = 1;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, cam: { value: new THREE.Vector3() } },
    vertexShader: `
      uniform float time; uniform vec3 cam; attribute float aSeed, aEnd; varying float vA;
      void main(){
        vec3 p = position;
        float speed = 17.0 + aSeed*7.0;
        p.x = mod(p.x - cam.x + 18.0, 36.0) - 18.0 + cam.x;
        p.z = mod(p.z - cam.z + 18.0, 36.0) - 18.0 + cam.z;
        p.y = mod(p.y - time*speed, 18.0);
        p.y += aEnd * 0.55; p.x += aEnd * 0.05;
        vec4 mv = viewMatrix * vec4(p,1.0);
        vA = (0.12 + aEnd*0.25) * smoothstep(26.0, 6.0, -mv.z) * smoothstep(0.4, 1.6, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.62,0.72,0.9, vA); }',
  });
  const l = new THREE.LineSegments(g, mat);
  l.frustumCulled = false;
  return l;
}

// Mapa de ambiente para reflexos (céu + letreiros).
function makeEnvironment(renderer, atm) {
  const s = new THREE.Scene();
  const sky = makeSky(atm); sky.scale.setScalar(0.3); s.add(sky);
  const panel = (color, i, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, y * 0.6, 0); s.add(m);
  };
  panel(0xffb766, 5, 9, 5, -4, 1.6, 1.0); panel(0xff3d90, 4, -8, 3, 8, 4, 0.8); panel(0x30d8ff, 4, 8, 2.5, 9, 3.5, 0.7);
  panel(0xffc890, 3, -10, 6, -6, 2, 2); panel(0x8fb4ff, 1.6, 0, 14, 0, 10, 10);
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.28; panel(0x151b26, 1, Math.cos(a) * 16, 1 + (i % 5), Math.sin(a) * 16, 4, 5 + (i % 4) * 2); }
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 16), new THREE.MeshBasicMaterial({ color: 0x0c0d10 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -2; s.add(floor);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.03);
  pm.dispose();
  return rt.texture;
}

export function createWorld(renderer, mapId, atmId, quality) {
  reseed(mapId === 'city' ? 777 : 991);
  const atm = ATMOSPHERES[atmId] || ATMOSPHERES.chuva;
  const B = new Builder();
  const data = mapId === 'training' ? buildTraining(B) : buildCity(B);
  B.finish();

  const scene = new THREE.Scene();
  scene.add(B.group);
  scene.fog = new THREE.FogExp2(atm.fog, atm.fogDensity);
  const sky = makeSky(atm); scene.add(sky);
  scene.environment = makeEnvironment(renderer, atm);
  scene.environmentIntensity = 0.75;

  const hemi = new THREE.HemisphereLight(atm.hemiSky, atm.hemiGround, atm.hemiI);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(atm.sun, atm.sunI);
  sun.position.set(-26, 42, 18);
  sun.castShadow = quality.shadows;
  const sm = quality.level === 'alta' ? 2048 : 1024;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -46, right: 46, top: 40, bottom: -40, near: 5, far: 110 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
  scene.add(sun);

  for (const l of B.lights) {
    l.intensity = l.userData.base * (l.userData.kind === 'indoor' ? 1 : atm.lamps);
    if (quality.level === 'baixa') l.visible = false;
  }
  if (quality.level === 'baixa') hemi.intensity *= 1.25;
  for (const m of B.glowMeshes) m.material.opacity = m.userData.base * (0.4 + atm.lamps * 0.6) * (atm.rain ? 1 : 0.55);

  let rain = null;
  if (atm.rain && quality.weather) { rain = makeRain(quality.level === 'baixa' ? 900 : quality.level === 'media' ? 1800 : 3200); scene.add(rain); }

  // Névoa baixa em camadas
  const mist = [];
  if (quality.weather) {
    const tex = radialSprite('rgba(255,255,255,0.55)', 'rgba(255,255,255,0)');
    for (let i = 0; i < 16; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(atm.fog).multiplyScalar(1.7), transparent: true, opacity: atmId === 'neblina' ? 0.17 : 0.09, depthWrite: false }));
      sp.position.set((rnd() - 0.5) * (data.bounds.x1 - data.bounds.x0), 0.7, (rnd() - 0.5) * (data.bounds.z1 - data.bounds.z0));
      sp.scale.set(12 + rnd() * 8, 2.6 + rnd() * 1.5, 1);
      sp.userData.v = 0.15 + rnd() * 0.3;
      scene.add(sp); mist.push(sp);
    }
  }

  const seeds = [...data.spawns.alfa, ...data.spawns.omega].map(([x, z]) => ({ x, z }));
  const nav = new NavGrid(B.physics, data.bounds, [seeds[0]]);

  let lightning = 0, nextLightning = 8 + Math.random() * 14, t = 0;
  return {
    id: mapId, atmId, atm, scene, physics: B.physics, nav, data, sun,
    update(dt, camera, onThunder) {
      t += dt;
      sky.material.uniforms.time.value = t;
      sky.position.copy(camera.position);
      if (rain) { rain.material.uniforms.time.value = t; rain.material.uniforms.cam.value.copy(camera.position); }
      for (const m of mist) { m.position.x += m.userData.v * dt; if (m.position.x > data.bounds.x1) m.position.x = data.bounds.x0; }
      if (atm.rain && quality.weather) {
        nextLightning -= dt;
        if (nextLightning <= 0) { nextLightning = 14 + Math.random() * 24; lightning = 1; if (onThunder) onThunder(0.5 + Math.random() * 1.6); }
        lightning = Math.max(0, lightning - dt * 2.6);
        const f = lightning * (Math.sin(t * 50) > -0.2 ? 1 : 0.25);
        sky.material.uniforms.flash.value = f;
        sun.intensity = atm.sunI + f * 3.2;
      }
      // Cintilar do apagão
      if (atmId === 'apagao') {
        for (let i = 0; i < B.lights.length; i += 3) {
          const l = B.lights[i];
          l.intensity = l.userData.base * atm.lamps * (Math.sin(t * 13 + i * 7) + Math.sin(t * 31 + i) > 1.2 ? 0.15 : 1);
        }
      }
    },
    dispose() {
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && !Object.values(B.M).includes(o.material)) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
      });
      scene.environment.dispose();
      if (sun.shadow.map) sun.shadow.map.dispose();
    },
  };
}
