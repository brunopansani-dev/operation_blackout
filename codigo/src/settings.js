// Configurações persistentes (o armazenamento pode falhar; o jogo segue sem ele).

export const DEFAULT_BINDS = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', jump: 'Space',
  crouch: 'KeyC', leanLeft: 'KeyQ', leanRight: 'KeyE', reload: 'KeyR', use: 'KeyF', grenade: 'KeyG',
  nextNade: 'KeyT', melee: 'KeyV', heal: 'KeyX', buy: 'KeyB', primary: 'Digit1', secondary: 'Digit2',
  knife: 'Digit3', inspect: 'KeyI', scoreboard: 'Tab',
};

export const BIND_LABELS = {
  forward: 'Andar para frente', back: 'Andar para trás', left: 'Andar para a esquerda', right: 'Andar para a direita',
  sprint: 'Correr', jump: 'Pular', crouch: 'Agachar / Deslizar', leanLeft: 'Inclinar à esquerda',
  leanRight: 'Inclinar à direita', reload: 'Recarregar', use: 'Interagir / Plantar / Desarmar',
  grenade: 'Lançar granada', nextNade: 'Trocar granada', melee: 'Golpe de faca', heal: 'Usar kit médico',
  buy: 'Loja de armas', primary: 'Arma principal', secondary: 'Pistola', knife: 'Faca',
  inspect: 'Inspecionar arma', scoreboard: 'Placar',
};

const DEFAULTS = {
  master: 0.8, sfx: 0.9, music: 0.55, voice: true,
  quality: 'alta', shadows: true, bloom: true, weather: true, renderScale: 1.0, fov: 80, brightness: 1.0, showFps: false,
  sensitivity: 1.0, adsSensitivity: 0.75, invertY: false, toggleAds: false, toggleCrouch: false,
  binds: { ...DEFAULT_BINDS },
};

const KEY = 'operation-blackout-settings-v1';

export const settings = load();

function load() {
  const s = { ...DEFAULTS, binds: { ...DEFAULT_BINDS } };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw) Object.assign(s, raw, { binds: { ...DEFAULT_BINDS, ...(raw.binds || {}) } });
  } catch (_) { /* sem armazenamento */ }
  return s;
}

export function saveSettings() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (_) { /* ignora */ }
}

export function resetSettings() {
  Object.assign(settings, DEFAULTS, { binds: { ...DEFAULT_BINDS } });
  saveSettings();
}

export function keyName(code) {
  if (!code) return '—';
  const map = {
    ShiftLeft: 'Shift', ShiftRight: 'Shift Dir.', ControlLeft: 'Ctrl', ControlRight: 'Ctrl Dir.', Space: 'Espaço',
    AltLeft: 'Alt', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Caps',
  };
  if (map[code]) return map[code];
  return code.replace(/^Key/, '').replace(/^Digit/, '');
}
