// Áudio 100% sintetizado: efeitos posicionais, ambiente, trilha adaptativa e rádio por voz.
import { settings } from './settings.js';

const SR = 32000;

function render(dur, fn) {
  const n = Math.floor(SR * dur), d = new Float32Array(n);
  fn(d, n);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  if (peak > 0) for (let i = 0; i < n; i++) d[i] = (d[i] / peak) * 0.9;
  return d;
}

// Tiro: estalo + corpo de ruído filtrado + pancada grave + cauda.
function gunshot({ dur, crack, body, bodyCut, thump, thumpF, tail }) {
  return render(dur, (d, n) => {
    let lp = 0, lp2 = 0, ph = 0, prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, w = Math.random() * 2 - 1;
      lp += (w - lp) * bodyCut; lp2 += (w - lp2) * 0.05;
      const hp = w - prev; prev = w;
      ph += (2 * Math.PI * (thumpF * Math.exp(-t * 14) + 38)) / SR;
      const s = hp * crack * Math.exp(-t * 220) + lp * body * Math.exp(-t * 28) * 2.2
        + Math.sin(ph) * thump * Math.exp(-t * 16) + lp2 * tail * Math.exp(-t * (3.2 / dur)) * 2.4;
      d[i] = Math.tanh(s * 1.7);
    }
  });
}

function click(freq, dur, noise = 0.6, decay = 90) {
  return render(dur, (d, n) => {
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR, w = Math.random() * 2 - 1;
      d[i] = ((w - prev) * noise + Math.sin(2 * Math.PI * freq * t) * (1 - noise * 0.5)) * Math.exp(-t * decay); prev = w;
    }
  });
}

function noiseBurst(dur, cut, decay, attack = 0.002) {
  return render(dur, (d, n) => {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR; lp += (Math.random() * 2 - 1 - lp) * cut;
      d[i] = lp * Math.min(1, t / attack) * Math.exp(-t * decay);
    }
  });
}

function tone(freqs, dur, decay = 8, slide = 0) {
  return render(dur, (d, n) => {
    for (let i = 0; i < n; i++) {
      const t = i / SR; let s = 0;
      for (const f of freqs) s += Math.sin(2 * Math.PI * (f + slide * t) * t);
      d[i] = s * Math.min(1, t * 400) * Math.exp(-t * decay);
    }
  });
}

export class AudioSys {
  constructor() {
    this.ctx = null; this.buf = {};
    this.listener = { x: 0, y: 0, z: 0, yaw: 0 };
    this.intensity = 0; this.targetIntensity = 0; this.musicMode = 'off';
    this.nextNote = 0; this.step = 0;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 5;
    this.master = ctx.createGain(); this.comp.connect(this.master); this.master.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.comp);
    this.music = ctx.createGain(); this.music.connect(this.comp);
    // Reverberação urbana gerada
    const len = Math.floor(ctx.sampleRate * 1.7), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    this.reverb = ctx.createConvolver(); this.reverb.buffer = ir;
    this.revSend = ctx.createGain(); this.revSend.gain.value = 0.22;
    this.revSend.connect(this.reverb); this.reverb.connect(this.sfx);
    this.makeBank();
    this.applyVolumes();
    this.startRain();
    this.timer = setInterval(() => this.schedule(), 60);
  }

  add(name, data) {
    const b = this.ctx.createBuffer(1, data.length, SR);
    b.getChannelData(0).set(data);
    this.buf[name] = b;
  }

  makeBank() {
    const G = (n, o) => this.add(n, gunshot(o));
    G('pistol', { dur: 0.5, crack: 0.9, body: 0.8, bodyCut: 0.35, thump: 0.6, thumpF: 170, tail: 0.16 });
    G('magnum', { dur: 0.9, crack: 1.0, body: 1.0, bodyCut: 0.22, thump: 1.2, thumpF: 150, tail: 0.4 });
    G('smg', { dur: 0.35, crack: 0.8, body: 0.7, bodyCut: 0.5, thump: 0.45, thumpF: 210, tail: 0.1 });
    G('rifle', { dur: 0.7, crack: 1.1, body: 1.0, bodyCut: 0.38, thump: 0.8, thumpF: 160, tail: 0.28 });
    G('ak', { dur: 0.8, crack: 0.9, body: 1.2, bodyCut: 0.24, thump: 1.1, thumpF: 135, tail: 0.34 });
    G('lmg', { dur: 0.6, crack: 0.8, body: 1.1, bodyCut: 0.2, thump: 1.2, thumpF: 120, tail: 0.25 });
    G('shotgun', { dur: 1.0, crack: 0.7, body: 1.4, bodyCut: 0.17, thump: 1.4, thumpF: 110, tail: 0.5 });
    G('sniper', { dur: 1.5, crack: 1.4, body: 1.2, bodyCut: 0.2, thump: 1.5, thumpF: 125, tail: 0.7 });
    G('explosion', { dur: 2.2, crack: 0.3, body: 1.4, bodyCut: 0.05, thump: 1.8, thumpF: 80, tail: 1.2 });
    G('flashbang', { dur: 0.9, crack: 1.8, body: 0.8, bodyCut: 0.5, thump: 0.5, thumpF: 220, tail: 0.3 });
    this.add('dry', click(1800, 0.06));
    this.add('magout', click(420, 0.14, 0.75, 38));
    this.add('magin', click(620, 0.13, 0.8, 42));
    this.add('bolt', click(980, 0.16, 0.85, 30));
    this.add('draw', noiseBurst(0.22, 0.14, 14, 0.04));
    this.add('step1', noiseBurst(0.12, 0.12, 40));
    this.add('step2', noiseBurst(0.12, 0.08, 36));
    this.add('step3', noiseBurst(0.13, 0.18, 44));
    this.add('metalstep', click(260, 0.14, 0.6, 34));
    this.add('splash', noiseBurst(0.18, 0.55, 26, 0.008));
    this.add('slide', noiseBurst(0.55, 0.3, 5, 0.05));
    this.add('jump', noiseBurst(0.18, 0.06, 20, 0.02));
    this.add('land', noiseBurst(0.22, 0.045, 18));
    this.add('swing', noiseBurst(0.24, 0.22, 14, 0.08));
    this.add('stab', noiseBurst(0.18, 0.09, 24));
    this.add('hit', click(1900, 0.07, 0.25, 55));
    this.add('headshot', tone([1560, 2340], 0.22, 18));
    this.add('kill', tone([520, 780], 0.28, 11, 300));
    this.add('hurt', noiseBurst(0.25, 0.04, 14));
    this.add('flesh', noiseBurst(0.1, 0.1, 45));
    this.add('impact', noiseBurst(0.09, 0.45, 55));
    this.add('ping', tone([2650, 3910], 0.18, 22));
    this.add('whiz', noiseBurst(0.16, 0.6, 18, 0.05));
    this.add('pin', click(2600, 0.09, 0.4, 50));
    this.add('bounce', click(340, 0.1, 0.5, 46));
    this.add('hiss', render(2.5, (d, n) => { let p = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; d[i] = (w - p) * Math.min(1, i / 2000) * (1 - i / n); p = w; } }));
    this.add('beep', tone([1760], 0.11, 12));
    this.add('planted', tone([660, 880], 0.7, 4));
    this.add('defused', tone([523, 659, 784], 1.0, 3));
    this.add('ui', tone([900], 0.05, 70));
    this.add('uiselect', tone([620, 1240], 0.12, 32));
    this.add('buy', tone([780, 1170], 0.18, 18, 200));
    this.add('deny', tone([180, 190], 0.2, 12));
    this.add('radio', noiseBurst(0.16, 0.55, 9, 0.005));
    this.add('objective', tone([392, 587, 784], 0.9, 3.5));
    this.add('win', tone([392, 494, 587, 784], 1.8, 1.8));
    this.add('lose', tone([220, 262, 311], 1.8, 1.8, -20));
    this.add('thunder', render(3.5, (d, n) => {
      let a = 0, b = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SR; a += (Math.random() * 2 - 1 - a) * 0.02; b += (a - b) * 0.05;
        d[i] = b * Math.min(1, t * 12) * Math.exp(-t * 1.1) * (1 + Math.sin(t * 17) * 0.4 + Math.sin(t * 5.3) * 0.4);
      }
    }));
    this.add('heal', tone([440, 554, 659], 0.7, 4, 120));
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.master;
    this.sfx.gain.value = settings.sfx;
    this.music.gain.value = settings.music * 0.55;
  }

  setListener(pos, yaw) { this.listener.x = pos.x; this.listener.y = pos.y; this.listener.z = pos.z; this.listener.yaw = yaw; }

  play(name, { pos = null, vol = 1, rate = 1, rev = 0, delay = 0, jitter = 0.05 } = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.buf[name]) return;
    let gain = vol, pan = 0, cut = 20000;
    if (pos) {
      const L = this.listener, dx = pos.x - L.x, dz = pos.z - L.z, d = Math.hypot(dx, pos.y - L.y, dz);
      gain *= 1 / (1 + (d * d) / 160);
      if (gain < 0.008) return;
      const rx = Math.cos(L.yaw), rz = -Math.sin(L.yaw);
      pan = Math.max(-0.9, Math.min(0.9, (dx * rx + dz * rz) / Math.max(3, d)));
      cut = Math.max(900, 18000 - d * 330);
    }
    const src = ctx.createBufferSource();
    src.buffer = this.buf[name];
    src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * jitter * 2);
    const g = ctx.createGain(); g.gain.value = gain;
    let node = src;
    if (cut < 18000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; node.connect(f); node = f; }
    node.connect(g);
    let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    out.connect(this.sfx);
    if (rev) { const s = ctx.createGain(); s.gain.value = rev; out.connect(s); s.connect(this.revSend); }
    src.start(ctx.currentTime + delay);
  }

  startRain() {
    const ctx = this.ctx, len = ctx.sampleRate * 3, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1; lp += (w - lp) * 0.28;
      d[i] = lp * 0.5 + (Math.random() < 0.0015 ? w * 0.9 : 0);
    }
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 500;
    this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
    src.connect(f); f.connect(this.rainGain); this.rainGain.connect(this.sfx); src.start();
    // Zumbido distante da cidade
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 48;
    const of = ctx.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 120;
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0;
    o.connect(of); of.connect(this.humGain); this.humGain.connect(this.sfx); o.start();
  }

  ambience(rain, city) {
    if (!this.ctx) return;
    this.rainGain.gain.setTargetAtTime(rain ? 0.17 : 0, this.ctx.currentTime, 0.6);
    this.humGain.gain.setTargetAtTime(city ? 0.05 : 0, this.ctx.currentTime, 0.6);
  }

  // ---------- Trilha adaptativa ----------
  setMusic(mode) { this.musicMode = mode; if (mode === 'menu') this.targetIntensity = 0.3; }
  excite(v) { this.intensity = Math.min(1, this.intensity + v); }
  setBaseIntensity(v) { this.targetIntensity = v; }

  update(dt) {
    const k = this.intensity > this.targetIntensity ? 0.09 : 0.5;
    this.intensity += Math.max(-k * dt, Math.min(k * dt, this.targetIntensity - this.intensity));
  }

  voiceNote(freq, t, dur, vol, type = 'sawtooth', cut = 900, attack = 0.01) {
    const ctx = this.ctx;
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(this.music);
    o.start(t); o.stop(t + dur + 0.05);
  }

  drum(name, t, vol, rate = 1) {
    const src = this.ctx.createBufferSource(); src.buffer = this.buf[name]; src.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = vol; src.connect(g); g.connect(this.music); src.start(t);
  }

  schedule() {
    const ctx = this.ctx;
    if (!ctx || this.musicMode === 'off' || ctx.state !== 'running') return;
    const spb = 60 / 104 / 4;
    if (this.nextNote < ctx.currentTime) this.nextNote = ctx.currentTime + 0.05;
    const roots = [36.71, 36.71, 29.14, 32.7]; // Ré, Ré, Si♭, Dó
    const chords = [[1, 1.189, 1.498], [1, 1.189, 1.498], [1, 1.26, 1.498], [1, 1.26, 1.498]];
    while (this.nextNote < ctx.currentTime + 0.25) {
      const t = this.nextNote, s = this.step % 16, bar = Math.floor(this.step / 16) % 4, I = this.intensity;
      const root = roots[bar];
      if (s === 0) {
        for (const c of chords[bar]) {
          this.voiceNote(root * 4 * c, t, spb * 17, 0.045, 'sawtooth', 420 + I * 900, 0.7);
          this.voiceNote(root * 4 * c * 1.004, t, spb * 17, 0.035, 'sawtooth', 420 + I * 900, 0.9);
        }
        this.voiceNote(root, t, spb * 16, 0.16, 'sine', 200, 0.3);
      }
      if (this.musicMode === 'menu' && s % 4 === 2) {
        const m = [8, 9.514, 11.98, 14.27][(Math.floor(this.step / 4)) % 4];
        this.voiceNote(root * m, t, spb * 5, 0.028, 'triangle', 2400);
      }
      if (I > 0.2 && s % 2 === 0) this.voiceNote(root * (s % 8 === 6 ? 3 : 2), t, spb * 1.6, 0.06 + I * 0.07, 'sawtooth', 220 + I * 700);
      if (I > 0.45) {
        if (s === 0 || s === 8 || (I > 0.75 && (s === 6 || s === 11))) { this.voiceNote(58, t, 0.22, 0.45, 'sine', 400, 0.002); this.drum('step2', t, 0.3, 0.6); }
        if (s === 4 || s === 12) this.drum('impact', t, 0.22 * I, 0.55);
        if (I > 0.6 && s % 2 === 1) this.drum('dry', t, 0.1 * I, 1.6);
      }
      if (I > 0.78) {
        const arp = [8, 9.514, 12, 16, 12, 9.514];
        this.voiceNote(root * arp[this.step % 6], t, spb * 1.2, 0.03, 'square', 1800);
        if (s === 0 && bar % 2 === 0) this.voiceNote(root * 4, t, spb * 10, 0.09, 'sawtooth', 1100, 0.12);
      }
      this.nextNote += spb; this.step++;
    }
  }

  // ---------- Rádio / vozes ----------
  say(text, { pitch = 1, rate = 1.08 } = {}) {
    this.play('radio', { vol: 0.25 });
    if (!settings.voice || !window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'pt-BR'; u.pitch = pitch; u.rate = rate; u.volume = Math.min(1, settings.master * 0.9);
      const v = speechSynthesis.getVoices().find((x) => x.lang && x.lang.toLowerCase().startsWith('pt'));
      if (v) u.voice = v;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (_) { /* sem voz */ }
  }

  hush() { try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (_) { /* ignora */ } }
}
