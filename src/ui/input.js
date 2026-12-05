import { clamp } from '../sim/util.js';
import { deliveriesFor, LENGTH_MIN, LENGTH_MAX } from '../sim/delivery.js';

const DIRS = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };

/** Some browsers and automation tools leave `code` empty. Fall back to `key`. */
function codeOf(e) {
  if (e.code) return e.code;
  const k = e.key;
  if (k === ' ' || k === 'Spacebar') return 'Space';
  if (/^[0-9]$/.test(k)) return 'Digit' + k;
  if (/^[a-zA-Z]$/.test(k)) return 'Key' + k.toUpperCase();
  return k;
}

export class Keys {
  constructor(game) {
    this.game = game; this.held = new Set();
    addEventListener('keydown', (e) => this.down(e));
    addEventListener('keyup', (e) => this.held.delete(codeOf(e)));
    addEventListener('blur', () => this.held.clear());
  }
  vec() {
    let x = 0, y = 0;
    for (const c of this.held) if (DIRS[c]) { x += DIRS[c][0]; y += DIRS[c][1]; }
    return { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }
  down(e) {
    const g = this.game, m = g.match, code = codeOf(e);
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (g.replay?.on) { e.preventDefault(); g.replay.skip(); return; }
    if (code === 'Escape' || (code === 'KeyP' && m)) { if (m && g.playing) g.pause(); else g.back(); return; }
    if (!m || !g.playing) return;
    if (DIRS[code] || code === 'Space') e.preventDefault();
    if (e.repeat) return;
    g.sound.unlock();
    this.held.add(code);
    if (m.userBatting()) {
      if (code === 'Space' || code === 'KeyJ') g.hit('ground');
      else if (code === 'KeyF' || code === 'KeyK') g.hit('loft');
      else if (code === 'KeyC' || code === 'KeyL') g.hit('block');
      else if (code === 'KeyR' || code === 'Enter') m.callRun();
      else if (code === 'KeyX') m.sendBack();
    } else if (m.userBowling()) {
      if (code === 'Space' || code === 'Enter') g.bowlButton();
      else if (code === 'KeyV') g.cycleField();
      else if (/^Digit[1-9]$/.test(code)) { const d = deliveriesFor(m.bowler.style)[+code.slice(5) - 1]; if (d && m.phase === 'ready') { m.aimDelivery({ type: d.id }); g.sound.click(true); } }
    }
  }
}

/** On-screen stick and buttons. */
export class Touch {
  constructor(root, game, h) {
    this.root = root; this.game = game; this.v = { x: 0, y: 0 };
    this.on = matchMedia('(pointer: coarse)').matches;
    addEventListener('touchstart', () => { if (!this.on) { this.on = true; this.mode = null; } }, { once: true, passive: true });
    this.knob = h('i'); this.lab = h('span');
    this.stick = h('div.stick', this.lab, this.knob);
    this.pad = h('div.pad');
    root.append(this.stick, this.pad); this.h = h;
    const move = (e) => {
      const r = this.stick.getBoundingClientRect(), R = r.width / 2;
      let x = (e.clientX - r.left - R) / (R * 0.8), y = (e.clientY - r.top - R) / (R * 0.8);
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      this.v = { x, y: -y }; this.knob.style.transform = `translate(${x * R * 0.62}px, ${y * R * 0.62}px)`;
    };
    const end = () => { this.v = { x: 0, y: 0 }; this.knob.style.transform = ''; };
    this.stick.addEventListener('pointerdown', (e) => { this.stick.setPointerCapture(e.pointerId); game.sound.unlock(); move(e); });
    this.stick.addEventListener('pointermove', (e) => { if (this.stick.hasPointerCapture(e.pointerId)) move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) this.stick.addEventListener(n, end);
  }
  vec() { return Math.hypot(this.v.x, this.v.y) > 0.22 ? this.v : { x: 0, y: 0 }; }
  update(m, playing) {
    document.body.classList.toggle('touch', this.on);
    const show = this.on && playing && m?.inn && (m.userBatting() || m.userBowling()) && !['overbreak', 'inningsbreak', 'done'].includes(m.phase);
    this.root.hidden = !show;
    if (!show) { this.mode = null; return; }
    const mode = m.userBatting() ? 'bat' : 'bowl';
    if (mode !== this.mode) {
      this.mode = mode; const { h, game: g } = this;
      const b = (cls, text, fn) => { const el = h('button.tbtn.' + cls, text); el.addEventListener('pointerdown', (e) => { e.preventDefault(); g.sound.unlock(); fn(); }); return el; };
      this.lab.textContent = mode === 'bat' ? 'Aim' : 'Target';
      this.pad.replaceChildren(...(mode === 'bat'
        ? [b('t-hit', 'HIT', () => g.hit('ground')), b('t-loft', 'LOFT', () => g.hit('loft')), b('t-block', 'BLOCK', () => g.hit('block')), b('t-run', 'RUN', () => m.phase === 'play' && (m.run ? m.sendBack() : m.callRun()))]
        : [this.bowlBtn = b('t-bowl', 'BOWL', () => g.bowlButton())]));
    }
    if (mode === 'bowl') { const t = m.phase === 'runup' ? 'LET GO' : m.phase === 'play' ? 'CATCH' : 'BOWL'; if (this.bowlBtn.textContent !== t) this.bowlBtn.textContent = t; }
  }
}

/** Move the bowling target with whatever direction is held. */
export function steerTarget(m, v, dt) {
  if (m.phase !== 'ready' && m.phase !== 'runup') return;
  if (!v.x && !v.y) return;
  const k = m.phase === 'runup' ? 0.35 : 1;
  // The bowling camera looks down the pitch, so left and right are flipped.
  m.aimDelivery({ x: m.aim.x - v.x * dt * 1.5 * k, z: clamp(m.aim.z + v.y * dt * 5.2 * k, LENGTH_MIN, LENGTH_MAX) });
}
