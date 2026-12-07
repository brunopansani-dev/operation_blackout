// Texturas procedurais (canvas) e biblioteca de materiais PBR.
import * as THREE from 'three';

let seed = 1337;
export function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
export function reseed(s) { seed = s; }

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// Ruído de valor repetível (sem emendas).
function noiseField(size, cells) {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells; const y0 = Math.floor(fy); let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells; const x0 = Math.floor(fx); let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
      const a = g[(y0 % cells) * cells + (x0 % cells)], b = g[(y0 % cells) * cells + ((x0 + 1) % cells)];
      const c = g[((y0 + 1) % cells) * cells + (x0 % cells)], d = g[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
      out[y * size + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  }
  return out;
}

function fbm(size, base = 4, oct = 5) {
  const out = new Float32Array(size * size);
  let amp = 0.5, total = 0;
  for (let o = 0; o < oct; o++) {
    const n = noiseField(size, base << o);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp; amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function paintNoise(ctx, size, rgb, field, contrast, grain = 12) {
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = (field[i] - 0.5) * contrast + (rnd() - 0.5) * grain;
    img.data[i * 4] = rgb[0] + v; img.data[i * 4 + 1] = rgb[1] + v; img.data[i * 4 + 2] = rgb[2] + v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function normalFromHeight(src, strength) {
  const w = src.width, h = src.height;
  const s = src.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h); const ctx = out.getContext('2d'); const img = ctx.createImageData(w, h);
  const H = (x, y) => s[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x - 1, y) - H(x + 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1); const i = (y * w + x) * 4;
      img.data[i] = (dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function tex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(ctx, size, n, color, rmin, rmax) {
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) { ctx.beginPath(); ctx.arc(rnd() * size, rnd() * size, rmin + rnd() * (rmax - rmin), 0, 7); ctx.fill(); }
}

function cracks(ctx, size, n, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    let x = rnd() * size, y = rnd() * size, a = rnd() * 6.28;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 18; k++) { a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * 7; y += Math.sin(a) * 7; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}

function makeAsphalt() {
  const S = 512; const c = canvas(S); const x = c.getContext('2d');
  paintNoise(x, S, [62, 64, 68], fbm(S, 4), 40, 38);
  speckle(x, S, 1400, 'rgba(160,160,165,0.25)', 0.4, 1.6);
  cracks(x, S, 9, 'rgba(10,10,12,0.55)');
  // Rugosidade: poças lisas (escuras) sobre asfalto áspero.
  const r = canvas(S); const rx = r.getContext('2d');
  const f = fbm(S, 3, 4); const img = rx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) {
    let v = f[i] < 0.44 ? 14 : f[i] < 0.49 ? 14 + (f[i] - 0.44) / 0.05 * 140 : 165 + (rnd() - 0.5) * 60;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  rx.putImageData(img, 0, 0);
  x.globalCompositeOperation = 'multiply';
  const dark = canvas(S); const dx = dark.getContext('2d'); const di = dx.createImageData(S, S);
  for (let i = 0; i < S * S; i++) { const v = f[i] < 0.47 ? 150 : 255; di.data[i * 4] = di.data[i * 4 + 1] = di.data[i * 4 + 2] = v; di.data[i * 4 + 3] = 255; }
  dx.putImageData(di, 0, 0); x.drawImage(dark, 0, 0); x.globalCompositeOperation = 'source-over';
  return { map: tex(c), rough: tex(r, { srgb: false }), normal: tex(normalFromHeight(c, 1.4), { srgb: false }) };
}

function makeTiles() {
  const S = 512; const c = canvas(S); const x = c.getContext('2d');
  paintNoise(x, S, [118, 116, 112], fbm(S, 5), 45, 20);
  x.strokeStyle = 'rgba(30,28,26,0.75)'; x.lineWidth = 4;
  for (let i = 0; i <= 4; i++) {
    x.beginPath(); x.moveTo(i * 128, 0); x.lineTo(i * 128, S); x.stroke();
    x.beginPath(); x.moveTo(0, i * 128); x.lineTo(S, i * 128); x.stroke();
  }
  for (let i = 0; i < 16; i++) if (rnd() < 0.35) { x.fillStyle = `rgba(0,0,0,${0.08 + rnd() * 0.12})`; x.fillRect((i % 4) * 128, (i >> 2) * 128, 128, 128); }
  speckle(x, S, 60, 'rgba(25,22,20,0.35)', 1, 4);
  return { map: tex(c), normal: tex(normalFromHeight(c, 2.0), { srgb: false }) };
}

function makeConcrete() {
  const S = 512; const c = canvas(S); const x = c.getContext('2d');
  paintNoise(x, S, [138, 136, 132], fbm(S, 4), 60, 18);
  cracks(x, S, 5, 'rgba(40,38,36,0.4)');
  for (let i = 0; i < 26; i++) {
    const g = x.createLinearGradient(0, 0, 0, 200); g.addColorStop(0, 'rgba(40,36,30,0.22)'); g.addColorStop(1, 'rgba(40,36,30,0)');
    x.save(); x.translate(rnd() * S, rnd() * S * 0.5); x.fillStyle = g; x.fillRect(0, 0, 3 + rnd() * 16, 80 + rnd() * 180); x.restore();
  }
  x.fillStyle = 'rgba(30,30,30,0.5)';
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(64 + i * 128, 64 + j * 128, 3, 0, 7); x.fill(); }
  x.fillStyle = 'rgba(30,30,30,0.35)'; x.fillRect(0, 254, S, 3); x.fillRect(0, 0, S, 2);
  return { map: tex(c), normal: tex(normalFromHeight(c, 1.6), { srgb: false }) };
}

function makeBrick() {
  const S = 512; const c = canvas(S); const x = c.getContext('2d');
  paintNoise(x, S, [126, 118, 108], fbm(S, 8), 30, 20);
  const bw = 64, bh = 28;
  const h = canvas(S); const hx = h.getContext('2d'); hx.fillStyle = '#333'; hx.fillRect(0, 0, S, S);
  for (let row = 0; row * bh < S; row++) {
    for (let col = -1; col * bw < S; col++) {
      const ox = col * bw + (row % 2 ? bw / 2 : 0), oy = row * bh;
      const t = rnd() * 36 - 18;
      x.fillStyle = `rgb(${128 + t},${66 + t * 0.6},${50 + t * 0.4})`;
      x.fillRect(ox + 2, oy + 2, bw - 4, bh - 4);
      if (rnd() < 0.15) { x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(ox + 2, oy + 2, bw - 4, bh - 4); }
      hx.fillStyle = '#ccc'; hx.fillRect(ox + 2, oy + 2, bw - 4, bh - 4);
    }
  }
  speckle(x, S, 2200, 'rgba(20,12,8,0.22)', 0.5, 2);
  return { map: tex(c), normal: tex(normalFromHeight(h, 3.0), { srgb: false }) };
}

function makePlaster() {
  const S = 512; const c = canvas(S); const x = c.getContext('2d');
  paintNoise(x, S, [196, 192, 184], fbm(S, 5), 36, 14);
  for (let i = 0; i < 700; i++) {
    x.fillStyle = `rgba(60,50,40,${0.02 + rnd() * 0.05})`;
    x.beginPath(); x.ellipse(rnd() * S, rnd() * S, 1 + rnd() * 9, 1 + rnd() * 6, rnd() * 3, 0, 7); x.fill();
  }
  for (let i = 0; i < 14; i++) {
    const g = x.createLinearGradient(0, 0, 0, 150); g.addColorStop(0, 'rgba(60,45,30,0.16)'); g.addColorStop(1, 'rgba(60,45,30,0)');
    x.save(); x.translate(rnd() * S, rnd() * S * 0.4); x.fillStyle = g; x.fillRect(0, 0, 2 + rnd() * 9, 60 + rnd() * 90); x.restore();
  }
  cracks(x, S, 4, 'rgba(60,50,40,0.35)');
  return { map: tex(c), normal: tex(normalFromHeight(c, 1.0), { srgb: false }) };
}

function makeCorrugated() {
  const S = 512; const c = canvas(S); const x = c.getContext('2d');
  const h = canvas(S); const hx = h.getContext('2d');
  paintNoise(x, S, [180, 180, 180], fbm(S, 4), 55, 14);
  for (let i = 0; i < S; i += 32) {
    const g = x.createLinearGradient(i, 0, i + 32, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(0.35, 'rgba(255,255,255,0.16)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
    x.fillStyle = g; x.fillRect(i, 0, 32, S);
    const gh = hx.createLinearGradient(i, 0, i + 32, 0);
    gh.addColorStop(0, '#222'); gh.addColorStop(0.5, '#eee'); gh.addColorStop(1, '#222');
    hx.fillStyle = gh; hx.fillRect(i, 0, 32, S);
  }
  for (let i = 0; i < 60; i++) {
    x.fillStyle = `rgba(120,60,20,${0.1 + rnd() * 0.3})`;
    x.beginPath(); x.ellipse(rnd() * S, rnd() < 0.6 ? S - rnd() * 80 : rnd() * S, 3 + rnd() * 14, 3 + rnd() * 22, 0, 0, 7); x.fill();
  }
  return { map: tex(c), normal: tex(normalFromHeight(h, 2.2), { srgb: false }) };
}

function makeCrate() {
  const S = 512; const c = canvas(S); const x = c.getContext('2d');
  paintNoise(x, S, [140, 104, 66], fbm(S, 4), 30, 18);
  for (let i = 0; i < 8; i++) {
    x.fillStyle = `rgba(0,0,0,${rnd() * 0.18})`; x.fillRect(0, i * 64, S, 64);
    x.fillStyle = 'rgba(30,18,8,0.8)'; x.fillRect(0, i * 64, S, 3);
    x.strokeStyle = 'rgba(60,36,16,0.35)';
    for (let k = 0; k < 7; k++) { const y = i * 64 + 6 + rnd() * 52; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(170, y + rnd() * 9 - 4, 340, y + rnd() * 9 - 4, S, y); x.stroke(); }
  }
  x.strokeStyle = '#6e4d2b'; x.lineWidth = 46; x.strokeRect(23, 23, S - 46, S - 46);
  x.beginPath(); x.moveTo(40, 40); x.lineTo(S - 40, S - 40); x.stroke();
  x.strokeStyle = 'rgba(20,10,4,0.7)'; x.lineWidth = 3; x.strokeRect(46, 46, S - 92, S - 92); x.strokeRect(2, 2, S - 4, S - 4);
  x.fillStyle = '#2a2118';
  for (const [px, py] of [[22, 22], [S - 22, 22], [22, S - 22], [S - 22, S - 22], [S / 2, 22], [S / 2, S - 22]]) { x.beginPath(); x.arc(px, py, 6, 0, 7); x.fill(); }
  x.fillStyle = 'rgba(20,14,8,0.55)'; x.font = 'bold 40px monospace'; x.fillText('PC-07 / CARGA', 90, 150);
  return { map: tex(c), normal: tex(normalFromHeight(c, 1.8), { srgb: false }) };
}

function makeSandbag() {
  const S = 256; const c = canvas(S); const x = c.getContext('2d');
  paintNoise(x, S, [134, 118, 84], fbm(S, 6), 40, 40);
  x.strokeStyle = 'rgba(50,40,20,0.25)';
  for (let i = 0; i < S; i += 5) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, S); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(S, i); x.stroke(); }
  return { map: tex(c), normal: tex(normalFromHeight(c, 1.5), { srgb: false }) };
}

// Fachada com janelas: devolve mapa de cor e mapa emissivo (janelas acesas).
function makeFacade(base, litChance, warm) {
  const W = 512, H = 512; const c = canvas(W, H); const x = c.getContext('2d');
  const e = canvas(W, H); const ex = e.getContext('2d'); ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  paintNoise(x, W, base, fbm(W, 4), 30, 14);
  for (let row = 0; row < 4; row++) {
    x.fillStyle = 'rgba(0,0,0,0.35)'; x.fillRect(0, row * 128 + 120, W, 8);
    for (let col = 0; col < 4; col++) {
      const wx = col * 128 + 26, wy = row * 128 + 24, ww = 76, wh = 80;
      x.fillStyle = '#17191d'; x.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      const g = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
      g.addColorStop(0, '#2a3848'); g.addColorStop(0.5, '#10161f'); g.addColorStop(1, '#223040');
      x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
      if (rnd() < litChance) {
        const col2 = rnd() < warm ? [255, 186, 110] : [150, 205, 255];
        const k = 0.45 + rnd() * 0.55;
        ex.fillStyle = `rgb(${col2[0] * k | 0},${col2[1] * k | 0},${col2[2] * k | 0})`; ex.fillRect(wx, wy, ww, wh);
        ex.fillStyle = 'rgba(0,0,0,0.5)';
        if (rnd() < 0.5) ex.fillRect(wx, wy, ww, wh * (0.2 + rnd() * 0.4));
        if (rnd() < 0.4) ex.fillRect(wx + rnd() * 50, wy + 40, 16, 40);
      }
      x.fillStyle = '#3b3e43'; x.fillRect(wx + ww / 2 - 2, wy, 4, wh); x.fillRect(wx, wy + wh / 2 - 2, ww, 4);
      ex.fillStyle = '#000'; ex.fillRect(wx + ww / 2 - 2, wy, 4, wh); ex.fillRect(wx, wy + wh / 2 - 2, ww, 4);
      x.fillStyle = '#6a6862'; x.fillRect(wx - 8, wy + wh + 4, ww + 16, 6);
    }
  }
  return { map: tex(c), emissive: tex(e) };
}

export function radialSprite(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128) {
  const c = canvas(size); const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, size, size);
  return tex(c, { repeat: false });
}

export function smokeSprite() {
  const S = 128; const c = canvas(S); const x = c.getContext('2d');
  const f = fbm(S, 4, 5); const img = x.createImageData(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const d = Math.hypot(i - S / 2, j - S / 2) / (S / 2);
    const a = Math.max(0, 1 - d) * (0.4 + f[j * S + i] * 1.2);
    const k = (j * S + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 200 + (f[j * S + i] - 0.5) * 120;
    img.data[k + 3] = Math.min(255, a * 255);
  }
  x.putImageData(img, 0, 0);
  return tex(c, { repeat: false });
}

export function flashSprite() {
  const S = 128; const c = canvas(S); const x = c.getContext('2d');
  x.translate(S / 2, S / 2);
  for (let i = 0; i < 9; i++) {
    x.rotate((Math.PI * 2) / 9 + rnd() * 0.2);
    const len = 30 + rnd() * 32;
    const g = x.createLinearGradient(0, 0, len, 0); g.addColorStop(0, 'rgba(255,235,180,0.95)'); g.addColorStop(1, 'rgba(255,120,30,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, -8); x.lineTo(len, 0); x.lineTo(0, 8); x.fill();
  }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 30); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(1, 'rgba(255,170,60,0)');
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, 30, 0, 7); x.fill();
  return tex(c, { repeat: false });
}

export function holeSprite() {
  const c = canvas(64); const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.22, 'rgba(8,8,8,0.95)'); g.addColorStop(0.34, 'rgba(110,104,96,0.65)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = 'rgba(0,0,0,0.6)';
  for (let i = 0; i < 6; i++) { const a = rnd() * 6.28; x.beginPath(); x.moveTo(32, 32); x.lineTo(32 + Math.cos(a) * (12 + rnd() * 16), 32 + Math.sin(a) * (12 + rnd() * 16)); x.stroke(); }
  return tex(c, { repeat: false });
}

export function textTexture(text, { w = 512, h = 128, color = '#fff', bg = null, font = 'bold 76px Arial Narrow, Arial, sans-serif', glow = null } = {}) {
  const c = canvas(w, h); const x = c.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (glow) { x.shadowColor = glow; x.shadowBlur = 18; }
  x.fillStyle = color; x.fillText(text, w / 2, h / 2, w - 24); x.fillText(text, w / 2, h / 2, w - 24);
  return tex(c, { repeat: false });
}

let LIB = null;

export function materials() {
  if (LIB) return LIB;
  reseed(4242);
  const asphalt = makeAsphalt(), tiles = makeTiles(), concrete = makeConcrete(), brick = makeBrick();
  const plaster = makePlaster(), metal = makeCorrugated(), crate = makeCrate(), sand = makeSandbag();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const N = (t, color, roughness, metalness = 0, extra = {}) =>
    std({ map: t.map, normalMap: t.normal, color, roughness, metalness, ...extra });

  LIB = {
    asphalt: std({ map: asphalt.map, normalMap: asphalt.normal, normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: asphalt.rough, roughness: 1, metalness: 0.12, color: 0xffffff, envMapIntensity: 1.5 }),
    sidewalk: N(tiles, 0xb8b6b4, 0.55, 0.05),
    concrete: N(concrete, 0xc4c2be, 0.85),
    concreteDark: N(concrete, 0x74767a, 0.8),
    concreteWarm: N(concrete, 0xc8b49a, 0.85),
    brick: N(brick, 0xffffff, 0.85),
    plaster: N(plaster, 0xd8d0c2, 0.9),
    plasterBlue: N(plaster, 0x7f99ac, 0.88),
    plasterOchre: N(plaster, 0xc09a5a, 0.9),
    plasterGreen: N(plaster, 0x7e9684, 0.9),
    metalRed: N(metal, 0xa63c30, 0.5, 0.45),
    metalBlue: N(metal, 0x2c5f8e, 0.5, 0.45),
    metalGreen: N(metal, 0x3f6e4c, 0.52, 0.45),
    metalYellow: N(metal, 0xc08f22, 0.5, 0.4),
    metalGray: N(metal, 0x777c84, 0.45, 0.6),
    crate: N(crate, 0xffffff, 0.75),
    sandbag: N(sand, 0xffffff, 0.95),
    steel: std({ color: 0x6b7078, roughness: 0.35, metalness: 0.85 }),
    darkSteel: std({ color: 0x23262b, roughness: 0.4, metalness: 0.75 }),
    rubber: std({ color: 0x101113, roughness: 0.9 }),
    glass: std({ color: 0x1a2836, roughness: 0.06, metalness: 0.9, envMapIntensity: 1.6 }),
    carWhite: std({ color: 0xbfc3c8, roughness: 0.22, metalness: 0.6 }),
    carRed: std({ color: 0x7a1f1c, roughness: 0.2, metalness: 0.65 }),
    carBlack: std({ color: 0x14161a, roughness: 0.18, metalness: 0.7 }),
    carYellow: std({ color: 0xc79a16, roughness: 0.25, metalness: 0.5 }),
    busBody: std({ color: 0x1f6b74, roughness: 0.28, metalness: 0.55 }),
    green: std({ color: 0x24422a, roughness: 0.95 }),
    fabricRed: std({ color: 0x8c2a22, roughness: 0.95, side: THREE.DoubleSide }),
    fabricBlue: std({ color: 0x1f4a6e, roughness: 0.95, side: THREE.DoubleSide }),
    wood: std({ map: crate.map, color: 0x8a6a4c, roughness: 0.8 }),
    lampGlow: std({ color: 0x222222, emissive: 0xffc982, emissiveIntensity: 3.2 }),
    coolGlow: std({ color: 0x222222, emissive: 0x9fd4ff, emissiveIntensity: 2.6 }),
    redGlow: std({ color: 0x220000, emissive: 0xff2a1a, emissiveIntensity: 3 }),
    greenGlow: std({ color: 0x002200, emissive: 0x2aff7a, emissiveIntensity: 2.4 }),
    neonPink: std({ color: 0x111111, emissive: 0xff2d84, emissiveIntensity: 2.4 }),
    neonCyan: std({ color: 0x111111, emissive: 0x25e6ff, emissiveIntensity: 2.2 }),
    paintLine: std({ color: 0xc9c6b8, roughness: 0.4, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2 }),
    paintYellow: std({ color: 0xd0a21c, roughness: 0.4, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2 }),
  };

  const facades = [
    makeFacade([86, 82, 78], 0.2, 0.75), makeFacade([112, 78, 64], 0.16, 0.85),
    makeFacade([66, 76, 90], 0.24, 0.35), makeFacade([132, 124, 108], 0.12, 0.7),
  ];
  facades.forEach((f, i) => {
    LIB['facade' + i] = std({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.6, metalness: 0.2 });
  });
  return LIB;
}

// Metros cobertos por uma repetição de textura, por material.
export const UV_SCALE = {
  asphalt: 9, sidewalk: 2.4, concrete: 3, concreteDark: 3, concreteWarm: 3, brick: 2.6, plaster: 3.5, plasterBlue: 3.5,
  plasterOchre: 3.5, plasterGreen: 3.5, metalRed: 2.4, metalBlue: 2.4, metalGreen: 2.4, metalYellow: 2.4, metalGray: 2.4,
  crate: 0, sandbag: 0.8, wood: 1.5, facade0: 12.8, facade1: 12.8, facade2: 12.8, facade3: 12.8,
};
