// All sound is synthesised here. There are no audio files.
export class Sound {
  constructor(settings) { this.settings = settings; this.ctx = null; }

  /** Browsers only allow sound after a tap or key press. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const c = this.ctx = new C();
    this.out = c.createGain(); this.out.gain.value = this.settings.sound;
    const comp = c.createDynamicsCompressor(); this.out.connect(comp); comp.connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.crowdLoop();
    if (this.settings.music && this.wantMusic) this.music(true);
  }
  setVolume(v) { this.settings.sound = v; if (this.out) this.out.gain.value = v; }

  env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  tone(freq, { type = 'sine', at = 0, dur = 0.2, vol = 0.2, to, attack = 0.004, dest } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    this.env(g, t, attack, vol, dur); o.connect(g); g.connect(dest || this.out); o.start(t); o.stop(t + attack + dur + 0.05);
  }
  hiss({ at = 0, dur = 0.1, vol = 0.3, freq = 2000, q = 0.8, type = 'bandpass', to, attack = 0.002, dest } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); f.Q.value = q;
    this.env(g, t, attack, vol, dur); s.connect(f); f.connect(g); g.connect(dest || this.out); s.start(t, Math.random()); s.stop(t + attack + dur + 0.05);
  }
  crowdLoop() {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), f2 = c.createBiquadFilter(), g = this.crowd = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 0.5; f2.type = 'lowpass'; f2.frequency.value = 1500;
    g.gain.value = 0.03; s.connect(f); f.connect(f2); f2.connect(g); g.connect(this.out); s.start();
  }
  roar(level, dur = 1.6) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, g = this.crowd.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.03 + level * 0.3, t + 0.14); g.exponentialRampToValueAtTime(0.03, t + dur + 1);
    const n = Math.round(level * 22);
    for (let i = 0; i < n; i++) this.hiss({ at: 0.1 + Math.random() * dur, dur: 0.04, vol: 0.05, freq: 1300 + Math.random() * 1300, q: 2 });
    if (level > 0.7) for (let i = 0; i < 3; i++) this.tone(2100 + Math.random() * 500, { at: 0.2 + Math.random() * 1, dur: 0.22, vol: 0.035, to: 2900 });
  }
  play(e, m) {
    if (!this.ctx) return;
    switch (e.type) {
      case 'release': this.hiss({ dur: 0.12, vol: 0.07, freq: 900, to: 2400 }); break;
      case 'bounce': this.tone(150, { dur: 0.09, vol: e.pitch ? 0.3 : 0.14, to: 60 }); this.hiss({ dur: 0.05, vol: 0.1, freq: 700 }); break;
      case 'swing': this.hiss({ at: 0.03, dur: 0.13, vol: 0.1, freq: 500, to: 1900, q: 1.4 }); break;
      case 'hit': {
        const p = e.contact === 'edge' ? 0.35 : e.contact === 'block' ? 0.3 : 0.45 + (e.quality || 0) * 0.5;
        this.hiss({ dur: 0.05, vol: 0.55 * p, freq: 1700, q: 1.2 }); this.tone(e.contact === 'edge' ? 900 : 420, { type: 'triangle', dur: 0.09, vol: 0.5 * p, to: 180 }); this.tone(1150, { dur: 0.05, vol: 0.18 * p, to: 700 });
        if (e.label === 'Perfect') this.tone(1568, { at: 0.02, dur: 0.3, vol: 0.06 });
        if (e.kind === 'loft' && e.quality > 0.5) this.roar(0.3, 1);
        break;
      }
      case 'stumps': [420, 610, 350].forEach((f, i) => { this.tone(f, { type: 'square', at: i * 0.035, dur: 0.1, vol: 0.12, to: f * 0.6 }); this.hiss({ at: i * 0.03, dur: 0.06, vol: 0.25, freq: 1200 }); }); break;
      case 'catch': this.hiss({ dur: 0.05, vol: 0.2, freq: 500 }); break;
      case 'gather': this.hiss({ dur: 0.04, vol: 0.09, freq: 400 }); break;
      case 'drop': this.roar(0.35, 0.8); this.tone(240, { type: 'triangle', dur: 0.4, vol: 0.06, to: 130 }); break;
      case 'four': this.roar(0.65, 1.4); break;
      case 'six':
        this.roar(1, 2.4); this.dhol(0.1);
        if (e.golden) { [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, { at: 0.5 + i * 0.07, dur: 1.2, vol: 0.09 })); this.dhol(1.1); }
        break;
      case 'lantern':
        // Paper rips, the flame catches, then the bells.
        this.hiss({ dur: 0.09, vol: 0.4, freq: 3200, q: 0.7 }); this.hiss({ at: 0.05, dur: 0.5, vol: 0.18, freq: 500, to: 1400, q: 0.6, type: 'lowpass' });
        [659, 784, 988, 1175, 1568, 1976].forEach((f, i) => this.tone(f, { at: 0.18 + i * 0.08, dur: 0.9, vol: 0.12 }));
        this.dhol(0.4); this.roar(1, 2.8);
        break;
      case 'wall': this.wall(e.kind); break;
      case 'hattrickball': this.roar(0.55, 2.5); [0, 0.25, 0.5].forEach((t) => this.drum(t, 1)); break;
      case 'perfectover': this.dhol(0); [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, { at: 0.2 + i * 0.1, dur: 0.6, vol: 0.1 })); break;
      case 'read': case 'adapt': this.tone(392, { type: 'triangle', dur: 0.14, vol: 0.06, to: 330 }); break;
      case 'aunty': [310, 523, 817, 1190].forEach((f) => this.tone(f, { type: 'square', dur: 0.9, vol: 0.06 })); this.hiss({ dur: 0.18, vol: 0.3, freq: 2600 }); for (let i = 0; i < 4; i++) this.tone(520 + i * 40, { type: 'sawtooth', at: 0.7 + i * 0.22, dur: 0.16, vol: 0.06, to: 380 }); this.roar(0.6, 2); break;
      case 'dead': if (e.out && e.out !== 'aunty') this.roar(0.8, 2); if (e.wide || e.noball) this.tone(300, { type: 'triangle', dur: 0.2, vol: 0.08, to: 250 }); break;
      case 'milestone': this.dhol(0); this.roar(0.9, 2.4); break;
      case 'result': if (m && m.result.winner === m.user) { this.dhol(0); this.dhol(1.2); this.roar(1, 4); } break;
    }
  }
  /** What a six ran into beyond the rope. */
  wall(kind) {
    if (kind === 'window') {
      this.hiss({ dur: 0.08, vol: 0.5, freq: 4200, q: 0.6 });
      for (let i = 0; i < 16; i++) this.tone(2400 + Math.random() * 3600, { at: 0.03 + Math.random() * 0.7, dur: 0.06 + Math.random() * 0.12, vol: 0.05 + Math.random() * 0.04 });
      this.hiss({ at: 0.05, dur: 0.5, vol: 0.12, freq: 6000, q: 1.5 });
      this.roar(0.5, 1.6);
    } else if (kind === 'clock') {
      for (let i = 0; i < 6; i++) { const at = 0.15 + i * 0.42; this.tone(196, { at, dur: 1.6, vol: 0.16 }); this.tone(392, { at, dur: 1.1, vol: 0.06 }); this.tone(587, { at, dur: 0.7, vol: 0.035 }); }
    } else if (kind === 'sea') {
      this.hiss({ dur: 0.5, vol: 0.35, freq: 900, to: 300, q: 0.5, type: 'lowpass' }); this.hiss({ at: 0.05, dur: 0.3, vol: 0.15, freq: 2600, q: 0.8 });
    } else if (kind === 'wall') this.tone(110, { dur: 0.12, vol: 0.18, to: 70 });
  }
  /** Small sounds for things in the world that are not part of the match. */
  egg(type) {
    if (!this.ctx) return;
    if (type === 'lanternland') { this.hiss({ dur: 0.35, vol: 0.3, freq: 300, q: 0.5, type: 'lowpass' }); this.tone(90, { dur: 0.3, vol: 0.2, to: 50 }); }
    else if (type === 'train') { [[311, 0], [392, 0]].forEach(([f]) => this.tone(f, { type: 'sawtooth', at: 0.1, dur: 1.3, vol: 0.035, attack: 0.08 })); this.tone(311, { type: 'sawtooth', at: 1.7, dur: 0.6, vol: 0.03, attack: 0.05 }); }
    else if (type === 'powercut') { this.tone(120, { type: 'sawtooth', dur: 0.7, vol: 0.06, to: 40 }); this.roar(0.4, 1.2); }
    else if (type === 'powerback') { for (let i = 0; i < 5; i++) this.tone(70, { type: 'square', at: i * 0.11, dur: 0.08, vol: 0.05 }); this.roar(0.6, 1.4); }
    else if (type === 'bulb') { this.tone(3200, { dur: 0.04, vol: 0.12, to: 900 }); this.hiss({ dur: 0.06, vol: 0.2, freq: 5000 }); }
    else if (type === 'dog') { [0, 0.22].forEach((at) => { this.tone(520, { type: 'square', at, dur: 0.07, vol: 0.05, to: 380 }); this.hiss({ at, dur: 0.06, vol: 0.06, freq: 900 }); }); }
    else if (type === 'toss') { this.tone(1400, { type: 'triangle', dur: 0.08, vol: 0.08 }); for (let i = 0; i < 6; i++) this.tone(2200, { type: 'triangle', at: 0.08 + i * 0.12, dur: 0.03, vol: 0.03 }); }
    else if (type === 'coin') { this.tone(1800, { type: 'triangle', dur: 0.25, vol: 0.1, to: 1500 }); this.tone(2700, { at: 0.02, dur: 0.18, vol: 0.05 }); }
    else if (type === 'tick') this.tone(900, { type: 'triangle', dur: 0.03, vol: 0.05 });
  }
  dhol(at, dest, vol = 1) {
    [[0, 1], [0.3, 0], [0.45, 0], [0.6, 1], [0.75, 0], [0.9, 0], [1.05, 0]].forEach(([t, low]) => this.drum(at + t, low, dest, vol));
  }
  drum(at, low, dest, vol = 1) {
    if (low) { this.tone(115, { at, dur: 0.26, vol: 0.34 * vol, to: 58, dest }); this.hiss({ at, dur: 0.04, vol: 0.1 * vol, freq: 300, dest }); }
    else { this.tone(330, { type: 'triangle', at, dur: 0.07, vol: 0.12 * vol, to: 250, dest }); this.hiss({ at, dur: 0.04, vol: 0.1 * vol, freq: 2400, dest }); }
  }
  click(soft) { this.tone(soft ? 520 : 700, { type: 'triangle', dur: 0.06, vol: 0.12, to: 420 }); }
  tick(good) { this.tone(good ? 1180 : 300, { type: 'triangle', dur: 0.12, vol: 0.14 }); }

  music(on) {
    this.wantMusic = on;
    clearInterval(this.timer); this.timer = null;
    if (!this.ctx || !on || !this.settings.music) { if (this.bus) this.bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); return; }
    this.bus ??= Object.assign(this.ctx.createGain()); this.bus.connect(this.out);
    this.bus.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.5);
    const scale = [293.7, 329.6, 370, 440, 493.9, 587.3, 659.3];
    let beat = 0, idx = 3;
    this.timer = setInterval(() => {
      if (document.hidden) return;
      const b = beat++ % 16;
      const low = [0, 6, 8, 14].includes(b), hi = [2, 3, 5, 7, 10, 11, 13].includes(b);
      if (low) this.drum(0.02, 1, this.bus, 0.8); else if (hi) this.drum(0.02, 0, this.bus, 0.6);
      if (b % 2 === 0 && Math.random() < 0.72) {
        idx = Math.max(0, Math.min(6, idx + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]));
        this.tone(scale[idx], { type: 'triangle', at: 0.02, dur: 0.5, vol: 0.09, dest: this.bus }); this.tone(scale[idx] * 2, { at: 0.02, dur: 0.22, vol: 0.03, dest: this.bus });
      }
      if (b === 0) this.tone(146.8, { type: 'sawtooth', at: 0, dur: 2.6, vol: 0.018, attack: 0.6, dest: this.bus });
    }, 165);
  }
}
