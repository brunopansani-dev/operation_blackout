// Modelos 3D procedurais: armas, mãos e soldados.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const cache = new Map();
function mat(key, o) {
  if (!cache.has(key)) cache.set(key, new THREE.MeshStandardMaterial(o));
  return cache.get(key);
}
export const GM = {
  metal: () => mat('gmetal', { color: 0x3a3e45, metalness: 0.85, roughness: 0.34 }),
  dark: () => mat('gdark', { color: 0x1b1d21, metalness: 0.6, roughness: 0.45 }),
  poly: () => mat('gpoly', { color: 0x202226, metalness: 0.1, roughness: 0.72 }),
  tan: () => mat('gtan', { color: 0x8a7556, metalness: 0.2, roughness: 0.62 }),
  wood: () => mat('gwood', { color: 0x6e3f1e, metalness: 0.05, roughness: 0.5 }),
  olive: () => mat('golive', { color: 0x4a5236, metalness: 0.25, roughness: 0.6 }),
  silver: () => mat('gsilver', { color: 0xb4bac2, metalness: 0.95, roughness: 0.24 }),
  glove: () => mat('glove', { color: 0x24262a, metalness: 0.05, roughness: 0.82 }),
  gloveHard: () => mat('gloveh', { color: 0x101114, metalness: 0.3, roughness: 0.5 }),
  sleeve: () => mat('sleeve', { color: 0x2c3a4d, roughness: 0.95 }),
  skin: () => mat('skin', { color: 0xa8745a, roughness: 0.75 }),
  red: () => mat('gred', { color: 0x220000, emissive: 0xff2418, emissiveIntensity: 4 }),
  lens: () => mat('glens', { color: 0x16304a, metalness: 0.9, roughness: 0.05 }),
};

class Part {
  constructor() { this.bins = new Map(); }
  add(m, geo) { if (!this.bins.has(m)) this.bins.set(m, []); this.bins.get(m).push(geo.index ? geo.toNonIndexed() : geo); return this; }
  box(m, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
    const r = Math.min(w, h, d) * 0.18;
    const g = r > 0.004 ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d);
    if (rx || ry || rz) g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)));
    g.translate(x, y, z);
    return this.add(m, g);
  }
  tube(m, r, len, x, y, z, seg = 12, r2 = r) {
    const g = new THREE.CylinderGeometry(r2, r, len, seg); g.rotateX(-Math.PI / 2); g.translate(x, y, z);
    return this.add(m, g);
  }
  // Cápsula entre dois pontos (dedos, antebraços).
  limb(m, a, b, r, r2 = r) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const d = vb.clone().sub(va); const len = d.length();
    const g = new THREE.CylinderGeometry(r2, r, len, 9, 1, true);
    const caps = [g, new THREE.SphereGeometry(r, 9, 6).translate(0, -len / 2, 0), new THREE.SphereGeometry(r2, 9, 6).translate(0, len / 2, 0)];
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const mid = va.add(vb).multiplyScalar(0.5);
    for (const c of caps) { c.applyQuaternion(q); c.translate(mid.x, mid.y, mid.z); this.add(m, c); }
    return this;
  }
  build(shadows = false) {
    const grp = new THREE.Group();
    for (const [m, geos] of this.bins) {
      const mesh = new THREE.Mesh(mergeGeometries(geos, false), m);
      mesh.castShadow = shadows;
      grp.add(mesh);
    }
    return grp;
  }
}

function rail(p, y, z0, z1) {
  p.box(GM.dark(), 0.022, 0.008, z1 - z0, 0, y, (z0 + z1) / 2);
  for (let z = z0 + 0.01; z < z1; z += 0.022) p.box(GM.dark(), 0.027, 0.007, 0.01, 0, y + 0.006, z);
}

function holoSight(p, y, z) {
  p.box(GM.dark(), 0.046, 0.016, 0.085, 0, y + 0.008, z);
  p.box(GM.dark(), 0.004, 0.046, 0.032, -0.025, y + 0.038, z - 0.012);
  p.box(GM.dark(), 0.004, 0.046, 0.032, 0.025, y + 0.038, z - 0.012);
  p.box(GM.dark(), 0.054, 0.004, 0.032, 0, y + 0.063, z - 0.012);
  p.add(GM.red(), new THREE.SphereGeometry(0.0026, 8, 6).translate(0, y + 0.038, z - 0.03));
  return y + 0.038;
}

// Devolve { root, mag, slide, muzzle, sightY, left, right, kind }
export function buildGun(id) {
  const root = new THREE.Group();
  const body = new Part(), mag = new Part(), slide = new Part();
  const muzzle = new THREE.Object3D();
  let sightY = 0.08, left = [0, -0.02, -0.28], right = [0, -0.06, 0.02], kind = 'long', magPos = [0, 0, 0];
  const M = GM;

  if (id === 'p9' || id === 'trovao') {
    kind = 'pistol';
    const big = id === 'trovao';
    const L = big ? 0.27 : 0.21, H = big ? 0.052 : 0.042, W = big ? 0.036 : 0.03;
    const sm = big ? M.silver() : M.metal();
    slide.box(sm, W, H, L, 0, 0.038, -L / 2 + 0.06);
    for (let i = 0; i < 5; i++) slide.box(M.dark(), W + 0.002, H * 0.7, 0.005, 0, 0.04, 0.045 - i * 0.012);
    slide.box(M.dark(), 0.006, 0.012, 0.008, 0, 0.038 + H / 2 + 0.005, -L + 0.075);
    slide.box(M.dark(), 0.007, 0.012, 0.01, -0.009, 0.038 + H / 2 + 0.005, 0.05);
    slide.box(M.dark(), 0.007, 0.012, 0.01, 0.009, 0.038 + H / 2 + 0.005, 0.05);
    body.box(M.poly(), W * 0.9, 0.028, L * 0.92, 0, 0.005, -L / 2 + 0.065);
    body.box(M.poly(), W * 0.95, 0.12, 0.052, 0, -0.058, 0.032, -0.24);
    body.box(M.poly(), 0.008, 0.006, 0.06, 0, -0.03, -0.025);
    body.box(M.poly(), 0.008, 0.034, 0.006, 0, -0.016, -0.055);
    body.box(M.silver(), 0.005, 0.022, 0.006, 0, -0.012, -0.018, 0.3);
    body.tube(M.dark(), 0.0085, 0.02, 0, 0.04, -L + 0.052);
    mag.box(M.metal(), W * 0.7, 0.105, 0.038, 0, -0.062, 0.033, -0.24);
    mag.box(M.dark(), W, 0.012, 0.05, 0, -0.121, 0.048, -0.24);
    muzzle.position.set(0, 0.04, -L + 0.04);
    sightY = 0.038 + H / 2 + 0.01; left = [-0.012, -0.065, 0.025]; right = [0.004, -0.045, 0.04];
  } else if (id === 'lince') {
    body.box(M.dark(), 0.045, 0.065, 0.21, 0, 0.018, -0.02);
    body.box(M.metal(), 0.047, 0.03, 0.19, 0, 0.055, -0.03);
    body.box(M.tan(), 0.052, 0.058, 0.23, 0, 0.04, -0.245);
    for (let i = 0; i < 5; i++) body.box(M.dark(), 0.054, 0.012, 0.022, 0, 0.04, -0.17 - i * 0.038);
    rail(body, 0.074, -0.35, 0.065);
    body.tube(M.metal(), 0.011, 0.17, 0, 0.04, -0.44);
    body.tube(M.dark(), 0.018, 0.07, 0, 0.04, -0.545);
    body.box(M.poly(), 0.034, 0.095, 0.048, 0, -0.055, 0.055, -0.3);
    body.box(M.dark(), 0.007, 0.006, 0.075, 0, -0.04, -0.005);
    body.box(M.silver(), 0.005, 0.022, 0.006, 0, -0.025, 0.008, 0.25);
    body.tube(M.metal(), 0.017, 0.13, 0, 0.035, 0.145);
    body.box(M.tan(), 0.04, 0.085, 0.11, 0, 0.012, 0.235);
    body.box(M.poly(), 0.044, 0.1, 0.02, 0, 0.008, 0.295);
    body.box(M.dark(), 0.004, 0.025, 0.07, 0.025, 0.04, -0.03);
    body.box(M.tan(), 0.026, 0.07, 0.03, 0, -0.012, -0.31, 0.15);
    mag.box(M.poly(), 0.028, 0.09, 0.062, 0, -0.058, -0.055, 0.08);
    mag.box(M.poly(), 0.028, 0.075, 0.062, 0, -0.128, -0.068, 0.24);
    mag.box(M.tan(), 0.032, 0.012, 0.068, 0, -0.168, -0.078, 0.24);
    slide.box(M.silver(), 0.012, 0.014, 0.05, 0.022, 0.04, -0.01);
    sightY = holoSight(body, 0.078, -0.03);
    muzzle.position.set(0, 0.04, -0.585); left = [-0.005, -0.005, -0.28]; right = [0.004, -0.045, 0.055];
  } else if (id === 'carcara') {
    body.box(M.metal(), 0.044, 0.062, 0.25, 0, 0.018, -0.03);
    body.box(M.dark(), 0.04, 0.028, 0.21, 0, 0.06, -0.015);
    body.box(M.wood(), 0.05, 0.05, 0.16, 0, 0.012, -0.235);
    body.box(M.wood(), 0.042, 0.028, 0.15, 0, 0.056, -0.23);
    body.tube(M.metal(), 0.0105, 0.2, 0, 0.032, -0.41);
    body.tube(M.dark(), 0.0095, 0.16, 0, 0.062, -0.36);
    body.box(M.dark(), 0.022, 0.05, 0.03, 0, 0.05, -0.455);
    body.box(M.dark(), 0.005, 0.034, 0.006, 0, 0.088, -0.455);
    body.tube(M.dark(), 0.015, 0.05, 0, 0.032, -0.53, 10);
    body.box(M.dark(), 0.008, 0.016, 0.02, -0.01, 0.086, -0.12);
    body.box(M.dark(), 0.008, 0.016, 0.02, 0.01, 0.086, -0.12);
    body.box(M.wood(), 0.032, 0.09, 0.045, 0, -0.054, 0.07, -0.34);
    body.box(M.dark(), 0.007, 0.006, 0.075, 0, -0.04, 0.012);
    body.box(M.silver(), 0.005, 0.022, 0.006, 0, -0.025, 0.022, 0.25);
    body.box(M.wood(), 0.034, 0.062, 0.2, 0, -0.004, 0.185, 0.12);
    body.box(M.wood(), 0.038, 0.1, 0.04, 0, -0.025, 0.29, 0.1);
    mag.box(M.dark(), 0.027, 0.075, 0.062, 0, -0.045, -0.075, 0.16);
    mag.box(M.dark(), 0.027, 0.07, 0.06, 0, -0.104, -0.095, 0.44);
    mag.box(M.dark(), 0.027, 0.05, 0.058, 0, -0.152, -0.128, 0.72);
    slide.box(M.silver(), 0.014, 0.012, 0.045, 0.028, 0.045, -0.02);
    muzzle.position.set(0, 0.032, -0.56); sightY = 0.096; left = [-0.004, -0.028, -0.24]; right = [0.004, -0.045, 0.07];
  } else if (id === 'vespa') {
    body.box(M.poly(), 0.048, 0.085, 0.22, 0, 0.015, -0.04);
    body.box(M.dark(), 0.05, 0.03, 0.2, 0, 0.064, -0.045);
    body.box(M.olive(), 0.052, 0.045, 0.09, 0, 0.005, -0.18);
    body.tube(M.metal(), 0.012, 0.09, 0, 0.035, -0.25);
    body.tube(M.dark(), 0.021, 0.1, 0, 0.035, -0.32);
    rail(body, 0.08, -0.15, 0.06);
    body.box(M.poly(), 0.034, 0.1, 0.046, 0, -0.065, 0.045, -0.2);
    body.box(M.dark(), 0.008, 0.008, 0.15, 0.016, 0.05, 0.13);
    body.box(M.dark(), 0.008, 0.008, 0.15, -0.016, 0.05, 0.13);
    body.box(M.poly(), 0.042, 0.085, 0.018, 0, 0.025, 0.21);
    body.box(M.poly(), 0.03, 0.07, 0.034, 0, -0.055, -0.155, 0.1);
    mag.box(M.dark(), 0.026, 0.18, 0.038, 0, -0.1, -0.058, 0.04);
    slide.box(M.silver(), 0.012, 0.012, 0.035, 0.03, 0.045, -0.06);
    sightY = holoSight(body, 0.084, -0.03);
    muzzle.position.set(0, 0.035, -0.375); left = [-0.004, -0.055, -0.155]; right = [0.004, -0.055, 0.048];
  } else if (id === 'marreta') {
    body.box(M.dark(), 0.048, 0.075, 0.19, 0, 0.015, -0.02);
    body.tube(M.metal(), 0.0155, 0.42, 0, 0.042, -0.32);
    body.tube(M.dark(), 0.0135, 0.34, 0, 0.008, -0.28);
    body.box(M.dark(), 0.026, 0.05, 0.016, 0, 0.026, -0.44);
    body.box(M.silver(), 0.007, 0.01, 0.007, 0, 0.064, -0.51);
    body.box(M.dark(), 0.016, 0.012, 0.02, 0, 0.058, 0.04);
    body.box(M.poly(), 0.034, 0.09, 0.048, 0, -0.052, 0.065, -0.38);
    body.box(M.dark(), 0.007, 0.006, 0.07, 0, -0.037, 0.008);
    body.box(M.poly(), 0.038, 0.072, 0.22, 0, -0.008, 0.19, 0.12);
    body.box(M.dark(), 0.042, 0.105, 0.022, 0, -0.025, 0.3, 0.1);
    slide.box(M.wood(), 0.052, 0.05, 0.14, 0, 0.007, -0.27);
    for (let i = 0; i < 5; i++) slide.box(M.dark(), 0.054, 0.03, 0.008, 0, 0.004, -0.32 + i * 0.025);
    mag.box(M.red(), 0.001, 0.001, 0.001, 0, -0.02, -0.05);
    muzzle.position.set(0, 0.042, -0.54); sightY = 0.068; left = [-0.004, -0.028, -0.27]; right = [0.004, -0.045, 0.065];
  } else if (id === 'artico') {
    body.box(M.olive(), 0.05, 0.07, 0.34, 0, 0.0, -0.07);
    body.box(M.metal(), 0.04, 0.04, 0.22, 0, 0.045, -0.02);
    body.tube(M.metal(), 0.0125, 0.44, 0, 0.042, -0.45);
    body.tube(M.dark(), 0.021, 0.08, 0, 0.042, -0.7);
    body.box(M.olive(), 0.034, 0.1, 0.048, 0, -0.065, 0.075, -0.3);
    body.box(M.olive(), 0.044, 0.085, 0.22, 0, -0.012, 0.215);
    body.box(M.olive(), 0.04, 0.035, 0.12, 0, 0.045, 0.22);
    body.box(M.poly(), 0.048, 0.12, 0.025, 0, -0.012, 0.33);
    body.tube(M.dark(), 0.021, 0.2, 0, 0.11, -0.04, 18);
    body.tube(M.dark(), 0.032, 0.07, 0, 0.11, -0.16, 18, 0.021);
    body.tube(M.dark(), 0.021, 0.05, 0, 0.11, 0.08, 18, 0.027);
    body.tube(M.lens(), 0.029, 0.004, 0, 0.11, -0.195, 18);
    body.box(M.dark(), 0.02, 0.04, 0.018, 0, 0.082, -0.09); body.box(M.dark(), 0.02, 0.04, 0.018, 0, 0.082, 0.02);
    body.box(M.dark(), 0.016, 0.016, 0.016, 0, 0.137, -0.035);
    body.box(M.dark(), 0.008, 0.008, 0.14, 0.02, -0.035, -0.28); body.box(M.dark(), 0.008, 0.008, 0.14, -0.02, -0.035, -0.28);
    slide.tube(M.silver(), 0.006, 0.07, 0.035, 0.05, 0.075);
    slide.add(M.dark(), new THREE.SphereGeometry(0.014, 10, 8).translate(0.062, 0.038, 0.075));
    slide.box(M.silver(), 0.036, 0.008, 0.008, 0.043, 0.047, 0.075, 0, 0, -0.45);
    mag.box(M.dark(), 0.032, 0.07, 0.07, 0, -0.06, -0.045);
    muzzle.position.set(0, 0.042, -0.75); sightY = 0.11; left = [-0.004, -0.04, -0.22]; right = [0.004, -0.06, 0.078];
  } else if (id === 'bastiao') {
    body.box(M.dark(), 0.066, 0.095, 0.27, 0, 0.012, -0.02);
    body.box(M.olive(), 0.07, 0.025, 0.24, 0, 0.068, -0.02);
    body.tube(M.metal(), 0.016, 0.34, 0, 0.032, -0.42);
    body.tube(M.dark(), 0.028, 0.18, 0, 0.032, -0.28, 14);
    body.tube(M.dark(), 0.023, 0.06, 0, 0.032, -0.6);
    body.box(M.dark(), 0.008, 0.07, 0.012, 0, 0.07, -0.34);
    body.box(M.dark(), 0.05, 0.008, 0.012, 0, 0.105, -0.34);
    body.box(M.poly(), 0.036, 0.1, 0.05, 0, -0.082, 0.07, -0.3);
    body.box(M.poly(), 0.044, 0.09, 0.2, 0, 0.0, 0.215);
    body.box(M.dark(), 0.05, 0.125, 0.024, 0, -0.008, 0.32);
    rail(body, 0.084, -0.12, 0.09);
    mag.box(M.olive(), 0.1, 0.11, 0.13, -0.012, -0.09, -0.07);
    mag.box(M.silver(), 0.03, 0.012, 0.05, -0.03, -0.028, -0.07);
    slide.box(M.silver(), 0.012, 0.012, 0.045, 0.04, 0.02, -0.03);
    sightY = holoSight(body, 0.09, -0.02);
    muzzle.position.set(0, 0.032, -0.64); left = [-0.004, -0.02, -0.29]; right = [0.004, -0.07, 0.072];
  } else if (id === 'faca') {
    kind = 'knife';
    body.box(M.poly(), 0.026, 0.032, 0.11, 0, 0, 0.02);
    for (let i = 0; i < 4; i++) body.box(M.dark(), 0.029, 0.035, 0.008, 0, 0, -0.015 + i * 0.022);
    body.box(M.dark(), 0.036, 0.055, 0.012, 0, 0.002, -0.04);
    body.box(M.silver(), 0.005, 0.036, 0.15, 0, 0.006, -0.12);
    body.box(M.silver(), 0.004, 0.026, 0.026, 0, 0.0005, -0.195, Math.PI / 4);
    body.box(M.dark(), 0.007, 0.008, 0.12, 0, 0.022, -0.11);
    muzzle.position.set(0, 0, -0.2); sightY = 0.05; right = [0.004, -0.006, 0.025]; left = null;
  } else { // granadas e objetos de mão
    kind = 'nade';
    const col = id === 'flash' ? M.silver() : id === 'smoke' ? M.metal() : M.olive();
    if (id === 'frag') body.add(col, new THREE.SphereGeometry(0.04, 14, 12).scale(1, 1.15, 1));
    else body.add(col, new THREE.CylinderGeometry(0.03, 0.03, 0.1, 16));
    body.box(M.metal(), 0.022, 0.022, 0.022, 0, 0.056, 0);
    body.box(M.silver(), 0.008, 0.07, 0.012, 0, 0.032, 0.036, 0.35);
    body.add(M.silver(), new THREE.TorusGeometry(0.014, 0.0025, 6, 14).translate(0.022, 0.06, 0));
    muzzle.position.set(0, 0, 0); right = [0.008, -0.02, 0.012]; left = null;
  }

  const bodyG = body.build(), magG = mag.build(), slideG = slide.build();
  magG.position.set(...magPos);
  root.add(bodyG, magG, slideG, muzzle);
  return { root, mag: magG, slide: slideG, muzzle, sightY, left, right, kind };
}

// Mão com luva, dedos e antebraço. side: 1 direita, -1 esquerda.
export function buildHand(side, grip) {
  const p = new Part();
  const g = GM.glove(), h = GM.gloveHard(), s = GM.sleeve();
  if (grip === 'pistolgrip') {
    // Envolve um cabo vertical na origem.
    p.box(g, 0.026, 0.07, 0.07, side * 0.028, -0.005, 0.012, -0.28);
    for (let i = 0; i < 4; i++) {
      const y = 0.022 - i * 0.021, z = -0.024 + i * 0.006;
      if (i === 0) { p.limb(g, [side * 0.028, y + 0.006, z + 0.028], [side * 0.02, y + 0.008, z - 0.022], 0.01, 0.0085); continue; }
      p.limb(g, [side * 0.03, y, z + 0.025], [side * 0.018, y - 0.002, z - 0.016], 0.0105, 0.01);
      p.limb(g, [side * 0.018, y - 0.002, z - 0.016], [-side * 0.02, y - 0.004, z - 0.012], 0.01, 0.0085);
    }
    p.limb(g, [side * 0.022, 0.026, 0.04], [-side * 0.024, 0.03, 0.004], 0.012, 0.0095);
    p.box(h, 0.008, 0.055, 0.04, side * 0.043, -0.005, 0.006, -0.28);
    p.limb(g, [side * 0.026, -0.025, 0.052], [side * 0.048, -0.062, 0.12], 0.029, 0.033);
    p.limb(s, [side * 0.048, -0.062, 0.12], [side * 0.13, -0.19, 0.36], 0.037, 0.056);
    p.limb(h, [side * 0.047, -0.06, 0.117], [side * 0.056, -0.075, 0.145], 0.0385, 0.04);
  } else {
    // Apoia por baixo do guarda-mão.
    p.box(g, 0.062, 0.024, 0.075, side * 0.006, -0.032, 0.004, 0, 0, side * 0.12);
    for (let i = 0; i < 4; i++) {
      const z = -0.03 + i * 0.022;
      p.limb(g, [-side * 0.016, -0.036, z], [-side * 0.037, -0.012, z], 0.01, 0.0095);
      p.limb(g, [-side * 0.037, -0.012, z], [-side * 0.03, 0.022, z - 0.002], 0.0095, 0.0085);
    }
    p.limb(g, [side * 0.03, -0.028, 0.018], [side * 0.038, 0.012, -0.022], 0.013, 0.01);
    p.box(h, 0.045, 0.008, 0.05, side * 0.012, -0.047, 0.004);
    p.limb(g, [side * 0.018, -0.04, 0.036], [side * 0.058, -0.075, 0.1], 0.028, 0.033);
    p.limb(s, [side * 0.058, -0.075, 0.1], [side * 0.22, -0.2, 0.32], 0.037, 0.056);
    p.limb(h, [side * 0.056, -0.073, 0.097], [side * 0.07, -0.086, 0.118], 0.0385, 0.04);
  }
  return p.build();
}

export function setSleeveColor(hex) { GM.sleeve().color.setHex(hex); }

// ---------- Soldado em terceira pessoa ----------
const soldierMats = new Map();
function soldierMat(key, color, extra = {}) {
  const k = key + color;
  if (!soldierMats.has(k)) soldierMats.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.82, ...extra }));
  return soldierMats.get(k);
}

export function buildSoldier(team, variant = {}) {
  const heavy = !!variant.heavy;
  const cloth = soldierMat('c', team.cloth), vest = soldierMat('v', heavy ? 0x15161a : team.vest, { roughness: 0.65, metalness: 0.15 });
  const accent = soldierMat('a', team.hex, { emissive: team.hex, emissiveIntensity: 0.55 });
  const skin = soldierMat('s', 0x9a6b52), black = soldierMat('k', 0x15171a, { roughness: 0.6 });
  const visor = soldierMat('vis', 0x101820, { metalness: 0.9, roughness: 0.1 });
  const cap = (r, len) => new THREE.CapsuleGeometry(r, len, 4, 10);

  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
  const pelvis = new Part(); pelvis.box(cloth, 0.34, 0.2, 0.22, 0, 0, 0); pelvis.box(black, 0.36, 0.06, 0.24, 0, 0.07, 0);
  pelvis.box(vest, 0.09, 0.12, 0.08, -0.2, -0.02, 0); pelvis.box(vest, 0.1, 0.1, 0.07, 0.12, -0.01, 0.14);
  hips.add(pelvis.build(true));

  const legs = [];
  for (const side of [-1, 1]) {
    const thigh = new THREE.Group(); thigh.position.set(side * 0.11, -0.04, 0); hips.add(thigh);
    const t = new Part(); t.add(cloth, cap(0.092, 0.28).translate(0, -0.21, 0)); if (side > 0) t.box(black, 0.06, 0.16, 0.1, 0.09, -0.18, 0);
    thigh.add(t.build(true));
    const shin = new THREE.Group(); shin.position.set(0, -0.43, 0); thigh.add(shin);
    const s = new Part();
    s.add(cloth, cap(0.074, 0.27).translate(0, -0.19, 0));
    s.box(black, 0.12, 0.13, 0.06, 0, -0.02, -0.07);
    s.box(black, 0.14, 0.14, 0.18, 0, -0.38, -0.01);
    s.box(black, 0.135, 0.07, 0.27, 0, -0.43, -0.055);
    shin.add(s.build(true));
    legs.push({ thigh, shin });
  }

  const torso = new THREE.Group(); torso.position.y = 0.08; hips.add(torso);
  const tp = new Part();
  tp.add(cloth, cap(0.17, 0.2).scale(1.1, 1, 0.8).translate(0, 0.22, 0));
  tp.box(vest, heavy ? 0.46 : 0.38, 0.34, heavy ? 0.33 : 0.27, 0, 0.27, 0);
  for (const x of [-0.11, 0, 0.11]) tp.box(black, 0.085, 0.13, 0.06, x, 0.17, -0.16);
  tp.box(vest, 0.28, 0.28, 0.12, 0, 0.28, 0.17);
  tp.box(black, 0.06, 0.13, 0.05, -0.1, 0.4, 0.23);
  tp.box(accent, 0.09, 0.025, 0.012, -0.09, 0.39, -0.14);
  tp.box(accent, 0.16, 0.03, 0.012, 0, 0.36, 0.236);
  for (const side of [-1, 1]) {
    tp.add(vest, new THREE.SphereGeometry(heavy ? 0.13 : 0.095, 10, 8).translate(side * 0.23, 0.4, 0));
    tp.box(accent, 0.012, 0.055, 0.075, side * (heavy ? 0.362 : 0.327), 0.4, 0);
  }
  torso.add(tp.build(true));

  const head = new THREE.Group(); head.position.y = 0.56; torso.add(head);
  const hp = new Part();
  hp.add(skin, new THREE.CylinderGeometry(0.055, 0.065, 0.09, 10).translate(0, -0.03, 0));
  hp.add(skin, new THREE.SphereGeometry(0.108, 16, 12).scale(0.95, 1.08, 1).translate(0, 0.07, 0));
  hp.add(black, new THREE.SphereGeometry(0.112, 14, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.35).translate(0, 0.07, -0.002));
  hp.add(vest, new THREE.SphereGeometry(0.132, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56).translate(0, 0.09, 0.004));
  hp.add(vest, new THREE.TorusGeometry(0.128, 0.012, 6, 24).rotateX(Math.PI / 2).translate(0, 0.07, 0.004));
  hp.box(visor, 0.17, 0.045, 0.04, 0, 0.083, -0.097);
  for (const side of [-1, 1]) hp.box(black, 0.035, 0.08, 0.06, side * 0.115, 0.055, 0.005);
  hp.box(accent, 0.05, 0.016, 0.02, 0, 0.18, -0.092);
  if (heavy) hp.box(black, 0.19, 0.1, 0.06, 0, 0.02, -0.1);
  head.add(hp.build(true));

  // Braços e arma presos a um pivô que acompanha a mira.
  const aim = new THREE.Group(); aim.position.y = 0.38; torso.add(aim);
  const ap = new Part();
  ap.limb(cloth, [0.23, 0.02, 0], [0.25, -0.17, -0.06], 0.066, 0.055);
  ap.limb(cloth, [0.25, -0.17, -0.06], [0.1, -0.1, -0.24], 0.052, 0.042);
  ap.add(black, new THREE.SphereGeometry(0.048, 10, 8).translate(0.09, -0.095, -0.255));
  ap.limb(cloth, [-0.23, 0.02, 0], [-0.18, -0.15, -0.22], 0.066, 0.055);
  ap.limb(cloth, [-0.18, -0.15, -0.22], [0.03, -0.075, -0.46], 0.05, 0.04);
  ap.add(black, new THREE.SphereGeometry(0.046, 10, 8).translate(0.045, -0.07, -0.47));
  aim.add(ap.build(true));
  const gunMount = new THREE.Group(); gunMount.position.set(0.08, -0.05, -0.24); aim.add(gunMount);

  const scale = heavy ? 1.14 : 1;
  root.scale.setScalar(scale);
  return { root, hips, torso, head, aim, legs, gunMount, scale };
}

const worldGunCache = new Map();
export function worldGun(id) {
  if (!worldGunCache.has(id)) {
    const g = buildGun(id);
    g.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    worldGunCache.set(id, g);
  }
  const src = worldGunCache.get(id);
  const c = src.root.clone(true);
  c.userData.muzzle = src.muzzle.position.clone();
  return c;
}
