// OPERATION: BLACKOUT — dados de armas, equipamentos, times e dificuldade.

export const WEAPONS = {
  faca: {
    name: 'Faca Tática', cat: 'Corpo a corpo', slot: 'knife', price: 0, damage: 55, headMult: 1.8,
    rpm: 110, mag: Infinity, reserve: 0, reload: 0, auto: true, melee: true, speed: 1.08, reward: 900,
    desc: 'Silenciosa. Golpe pelas costas é fatal.',
  },
  p9: {
    name: 'P9 Falcão', cat: 'Pistolas', slot: 'secondary', price: 200, damage: 28, headMult: 3.6, rpm: 380,
    mag: 15, reserve: 60, reload: 1.5, auto: false, spread: 0.012, adsSpread: 0.004, moveSpread: 0.018,
    recoilV: 0.016, recoilH: 0.005, range: 30, adsFov: 62, speed: 1.0, reward: 300, sound: 'pistol',
    desc: 'Pistola padrão. Rápida de sacar e precisa.',
  },
  trovao: {
    name: 'Trovão .50', cat: 'Pistolas', slot: 'secondary', price: 700, damage: 54, headMult: 2.6, rpm: 220,
    mag: 7, reserve: 35, reload: 1.9, auto: false, spread: 0.018, adsSpread: 0.004, moveSpread: 0.04,
    recoilV: 0.055, recoilH: 0.012, range: 40, adsFov: 58, speed: 0.98, reward: 300, sound: 'magnum',
    desc: 'Um tiro na cabeça resolve. Recuo violento.',
  },
  vespa: {
    name: 'Vespa SMG', cat: 'Submetralhadoras', slot: 'primary', price: 1500, damage: 23, headMult: 3.2,
    rpm: 880, mag: 30, reserve: 120, reload: 1.9, auto: true, spread: 0.022, adsSpread: 0.01,
    moveSpread: 0.012, recoilV: 0.011, recoilH: 0.007, range: 22, adsFov: 60, speed: 0.98, reward: 600,
    sound: 'smg', desc: 'Cadência altíssima. Atire em movimento.',
  },
  marreta: {
    name: 'Marreta 12', cat: 'Escopetas', slot: 'primary', price: 1800, damage: 15, headMult: 1.7, rpm: 78,
    mag: 7, reserve: 32, reload: 0.5, shellReload: true, auto: false, spread: 0.065, adsSpread: 0.045,
    moveSpread: 0.015, recoilV: 0.07, recoilH: 0.015, range: 11, pellets: 9, adsFov: 62, speed: 0.95,
    reward: 900, sound: 'shotgun', desc: 'Devastadora de perto. Recarga cartucho a cartucho.',
  },
  carcara: {
    name: 'KV Carcará', cat: 'Fuzis', slot: 'primary', price: 2700, damage: 36, headMult: 4.0, rpm: 600,
    mag: 30, reserve: 90, reload: 2.4, auto: true, spread: 0.019, adsSpread: 0.0045, moveSpread: 0.055,
    recoilV: 0.019, recoilH: 0.009, range: 55, adsFov: 55, speed: 0.9, reward: 300, sound: 'ak',
    desc: 'Dano pesado. Um capacete não salva ninguém.',
  },
  lince: {
    name: 'AR-4 Lince', cat: 'Fuzis', slot: 'primary', price: 3100, damage: 32, headMult: 3.8, rpm: 720,
    mag: 30, reserve: 90, reload: 2.2, auto: true, spread: 0.015, adsSpread: 0.0028, moveSpread: 0.048,
    recoilV: 0.0135, recoilH: 0.0055, range: 55, adsFov: 52, speed: 0.92, reward: 300, sound: 'rifle',
    desc: 'Equilibrado e estável, com mira holográfica.',
  },
  bastiao: {
    name: 'Bastião LMG', cat: 'Pesadas', slot: 'primary', price: 4200, damage: 31, headMult: 3.0, rpm: 660,
    mag: 75, reserve: 150, reload: 4.2, auto: true, spread: 0.03, adsSpread: 0.009, moveSpread: 0.07,
    recoilV: 0.0125, recoilH: 0.008, range: 50, adsFov: 56, speed: 0.82, reward: 300, sound: 'lmg',
    desc: 'Fogo de supressão sem parar.',
  },
  artico: {
    name: 'Ártico .338', cat: 'Precisão', slot: 'primary', price: 4750, damage: 115, headMult: 3.0, rpm: 42,
    mag: 5, reserve: 25, reload: 3.1, auto: false, spread: 0.09, adsSpread: 0.0004, moveSpread: 0.09,
    recoilV: 0.075, recoilH: 0.012, range: 120, adsFov: 20, scope: true, speed: 0.85, reward: 100,
    sound: 'sniper', desc: 'Luneta. Mata com um tiro no tronco.',
  },
};

export const GEAR = {
  frag: { name: 'Granada Frag', price: 300, max: 2, desc: 'Explode após 2,2 s.' },
  flash: { name: 'Granada de Luz', price: 200, max: 2, desc: 'Cega quem estiver olhando.' },
  smoke: { name: 'Granada de Fumaça', price: 300, max: 1, desc: 'Bloqueia a visão por 14 s.' },
  vest: { name: 'Colete', price: 650, max: 1, desc: 'Reduz o dano no tronco.' },
  helmet: { name: 'Colete + Capacete', price: 1000, max: 1, desc: 'Protege tronco e cabeça.' },
  medkit: { name: 'Kit Médico', price: 400, max: 2, desc: 'Cura 50 de vida (tecla X).' },
  kit: { name: 'Kit de Desarme', price: 400, max: 1, desc: 'Desarma a bomba em metade do tempo.' },
};

export const TEAMS = {
  alfa: { name: 'ESQUADRÃO ALFA', short: 'ALFA', color: '#5bc8ff', hex: 0x3aa7e8, cloth: 0x2c3a4d, vest: 0x1d2631 },
  omega: { name: 'MILÍCIA LEVIATÃ', short: 'LEVIATÃ', color: '#ff7a45', hex: 0xe8602c, cloth: 0x4a4033, vest: 0x2b241d },
};

export const DIFFICULTY = {
  recruta: { label: 'Recruta', reaction: 0.75, aimError: 0.09, settle: 1.1, turn: 4.5, dmg: 0.6, headBias: 0.05, burst: 0.8, nade: 0.04 },
  soldado: { label: 'Soldado', reaction: 0.45, aimError: 0.055, settle: 0.8, turn: 7, dmg: 0.85, headBias: 0.12, burst: 1.0, nade: 0.1 },
  veterano: { label: 'Veterano', reaction: 0.27, aimError: 0.032, settle: 0.55, turn: 10, dmg: 1.0, headBias: 0.25, burst: 1.15, nade: 0.18 },
  elite: { label: 'Elite', reaction: 0.17, aimError: 0.018, settle: 0.35, turn: 14, dmg: 1.0, headBias: 0.4, burst: 1.3, nade: 0.25 },
};

export const BOT_NAMES = {
  alfa: ['Vega', 'Corvo', 'Pixel', 'Brasa', 'Lobo', 'Nina', 'Tatu'],
  omega: ['Víbora', 'Ferrão', 'Cinza', 'Marfim', 'Urutu', 'Sombra', 'Gralha'],
};

export const MAX_MONEY = 16000;

// Cada arma conhece o próprio identificador (usado por animações e efeitos).
for (const [id, w] of Object.entries(WEAPONS)) w.id = id;
