import * as THREE from '../../vendor/three.module.min.js';
import { World, getGlow } from './world.js';
import { Effects } from './effects.js';
import { Figure, Pose } from './figure.js';
import { clamp, lerp, smooth } from '../sim/util.js';
import { SWING_LEAD, DIFFICULTY, idealAngle } from '../sim/batting.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Draws whatever the match is doing. It never changes the match. */
export class Stage {
  constructor(canvas, settings) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, settings.quality === 'low' ? 1 : 2));
    this.renderer.shadowMap.enabled = settings.quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 420);
    this.fx = new Effects(this.scene);
    this.t = 0; this.camPos = V(0, 8, 20); this.camLook = V(0, 1, 0); this.camMode = 'menu'; this.slow = 0; this.shake = 0;
    this.figs = [[], []]; this.anim = new Map();
    this.makeBall(); this.makeGuides();
    this.umpire = new Figure({ colors: ['#f7eedb', '#2a2038', '#ffb01f'], plain: true, seed: 4 });
    this.umpire.root.position.set(-1.7, 0, -11); this.scene.add(this.umpire.root);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  makeBall() {
    this.ball = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.078, 18, 14), new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xfff0c0, emissiveIntensity: 0.55, roughness: 0.6 }));
    core.castShadow = true;
    // Tape
    for (const r of [0, Math.PI / 2]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.077, 0.012, 6, 24), new THREE.MeshLambertMaterial({ color: 0xe5262b, emissive: 0x60080c })); t.rotation.y = r; core.add(t); }
    this.ball.add(core); this.ballCore = core;
    const glow = this.ballGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlow(), color: 0xffe9b0, opacity: 0.4, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(0.5); this.ball.add(glow);
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2;
    this.scene.add(this.ball, this.blob);
  }

  makeGuides() {
    const ring = (a, b, color, op = 0.9) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 2; this.scene.add(m); return m; };
    this.land = ring(0.16, 0.25, 0xffb01f); this.timeRing = ring(0.92, 1, 0xfff2d8, 0.95); this.timeCore = ring(0.4, 0.47, 0xff3d7f, 0.95);
    this.catchRing = ring(0.86, 1, 0x7dffcf, 0.95);
    const target = new THREE.Group(); target.visible = false;
    const t1 = ring(0.2, 0.27, 0xff3d7f), t2 = ring(0, 0.08, 0xfff2d8); for (const r of [t1, t2]) { r.visible = true; target.add(r); r.position.y = 0.03; }
    this.target = target; this.scene.add(target);
    const shape = new THREE.Shape(); shape.moveTo(-0.09, 0); shape.lineTo(-0.09, 1.5); shape.lineTo(-0.28, 1.5); shape.lineTo(0, 2.1); shape.lineTo(0.28, 1.5); shape.lineTo(0.09, 1.5); shape.lineTo(0.09, 0);
    this.arrow = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0x17c3b2, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.arrow.rotation.order = 'YXZ'; this.arrow.rotation.x = -Math.PI / 2; this.arrow.visible = false; this.scene.add(this.arrow);
    // Friendly only: a soft wedge showing which way this ball wants to be hit.
    const wedge = new THREE.Mesh(new THREE.RingGeometry(1.1, 3.4, 20, 1, (90 - 24) * Math.PI / 180, 48 * Math.PI / 180), new THREE.MeshBasicMaterial({ color: 0x7dffcf, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    wedge.rotation.x = -Math.PI / 2; this.wedge = new THREE.Group(); this.wedge.add(wedge); this.wedge.visible = false; this.wedgeMat = wedge.material; this.scene.add(this.wedge);
    // Ripples for a ball that lands in the sea.
    this.ripple = ring(0.6, 0.85, 0xd8f6ff, 0.8);
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  setWorld(cond) {
    if (this.world) { this.scene.remove(this.world.group); this.world.dispose(); }
    this.world = new World(cond, this.settings.quality);
    this.scene.add(this.world.group);
    this.scene.background = this.world.sky; this.scene.backgroundIntensity = 1;
    const c = cond.venue.sky[1];
    this.scene.fog = cond.fog >= 1 ? new THREE.Fog(new THREE.Color(c).lerp(new THREE.Color(0xc9b8d0), 0.35), 13, 78) : new THREE.Fog(c, cond.fog > 0 ? 34 : 60, cond.fog > 0 ? 140 : 210);
    this.cond = cond;
  }

  setMatch(m) {
    this.match = m;
    for (const list of this.figs) for (const f of list) { this.scene.remove(f.root); f.dispose(); }
    this.setWorld(m.cond);
    this.world.setMoths(m.difficulty === 'hard');
    if (m.goldenId != null) this.world.setGolden(m.goldenId);
    this.ballGone = false; this.focus = null;
    this.figs = m.teams.map((t, ti) => t.players.map((p, i) => {
      const f = new Figure({ colors: t.colors, number: [7, 18, 45, 10, 99, 3, 22, 11][i], name: p.name, seed: ti * 8 + i, bat: true });
      f.gear = f.bat; f.root.visible = false; this.scene.add(f.root);
      f.dist = 0; f.last = V(0, 0, 0);
      return f;
    }));
    this.anim.clear(); this.swingT = null; this.fx.clearTrail();
  }

  clearMatch() {
    this.match = null; this.camMode = 'menu';
    for (const list of this.figs) for (const f of list) { this.scene.remove(f.root); f.dispose(); }
    this.figs = [[], []];
    this.ball.visible = this.blob.visible = false;
    for (const g of [this.land, this.timeRing, this.timeCore, this.catchRing, this.target, this.arrow, this.wedge, this.ripple]) g.visible = false;
  }

  // ---- events ---------------------------------------------------------------------------------
  handle(e) {
    const m = this.match, b = m?.ball, w = this.world;
    switch (e.type) {
      case 'ready': w.resetWickets(); this.swingT = null; this.fx.clearTrail(); this.cut = true; this.umpireSign = null; this.focus = null; this.ballGone = false; this.ripple.visible = false; w.cheer.value = Math.max(w.cheer.value, 0.16); break;
      case 'innings': w.resetLanterns(m?.goldenDone ? [m.goldenId] : []); break;
      case 'swing': this.swingT = 0; this.swingInfo = e; break;
      case 'bounce': this.fx.burst(e.x, 0.06, e.z, { n: e.pitch ? 12 : 6, color: 0xc9a070, speed: 1.2, up: 1.1, life: 0.5 }); break;
      case 'hit': this.fx.burst(b.x, b.y, b.z, { n: e.label === 'Perfect' ? 26 : 12, color: e.label === 'Perfect' ? [0xffb01f, 0xff3d7f, 0xfff2d8] : 0xfff2d8, speed: 3, up: 2, life: 0.45, g: 3 }); this.shake = e.label === 'Perfect' ? 0.16 : 0.06; w.cheer.value = 0.4; break;
      case 'stumps': w.breakWicket(e.end); this.slow = 0.75; this.shake = 0.14; break;
      case 'six': {
        w.cheer.value = 1.15; this.slow = Math.max(this.slow, 0.5); this.fireworks();
        const deg = Math.atan2(b.x, -b.z) * 180 / Math.PI;
        if (m.difficulty === 'hard' && m.contact?.label === 'Perfect' && Math.random() < 0.5) {
          // Floodlit: a perfect hit sometimes pops a bulb on the string.
          const p = w.popBulb(deg);
          if (p) { this.fx.burst(p.x, p.y, p.z, { n: 30, color: [0xfff2d8, 0xffd27a, 0x9fe8ff], speed: 4, up: 1, life: 0.8, g: 9 }); this.notify?.('bulb'); }
        }
        if (m.difficulty === 'easy') { const r = w.R + 3.4, a = deg * Math.PI / 180; for (let i = 0; i < 3; i++) setTimeout(() => this.fx.burst(Math.sin(a + (i - 1) * 0.12) * r, 2, -Math.cos(a + (i - 1) * 0.12) * r, { n: 34, color: [0xff3d7f, 0xffb01f, 0x17c3b2, 0x8f6bff, 0xfff2d8], speed: 3.5, up: 7, life: 1.8, g: 5 }), i * 120); }
        break;
      }
      case 'four': w.cheer.value = 0.8; break;
      case 'lantern': {
        const l = w.breakLantern(e.id);
        if (l) {
          const p = l.g.position;
          this.fx.burst(p.x, p.y, p.z, { n: 110, color: [0xffb01f, 0xff3d7f, 0xfff2d8, 0x17c3b2], speed: 7, up: 5, life: 1.7, g: 4 });
          this.fx.burst(p.x, p.y, p.z, { n: 40, color: [0xff7a1a, 0xffd27a], speed: 2, up: 1, life: 2.4, g: 1.5 });
          if (e.golden) for (let i = 0; i < 4; i++) setTimeout(() => this.fx.burst(p.x, p.y + 1, p.z, { n: 70, color: [0xffd24a, 0xfff2b0, 0xffa000], speed: 8, up: 7, life: 2.2, g: 3 }), i * 180);
          this.shake = 0.26; this.slow = 1.3; this.focus = 'lantern'; this.focusObj = l;
        }
        break;
      }
      case 'perfectover': this.fireworks(); setTimeout(() => this.fireworks(), 700); break;
      case 'aunty': w.auntyMood = 1; this.shake = 0.25; this.focus = 'aunty'; break;
      case 'catch': this.slow = 0.6; w.cheer.value = 0.9; break;
      case 'wall': this.wallEvent(e); break;
      case 'dead': this.umpireSign = e.out ? 'out' : e.boundary === 6 ? 'six' : e.boundary === 4 ? 'four' : e.wide ? 'wide' : e.noball ? 'noball' : null; break;
      case 'throw': this.throwT = 0; break;
      case 'result': w.cheer.value = 1.2; this.fireworks(); break;
    }
  }
  /** Get the scene ready to replay the last ball. */
  beginReplay(kind, frames) {
    const w = this.world;
    w.resetWickets(); this.fx.clearTrail(); this.swingT = null; this.ballGone = false; this.ripple.visible = false; this.focus = null; this.slow = 0;
    for (const f of frames) for (const e of f.events) if (e.type === 'lantern') w.rehangLantern(e.id);
    this.replayCam = { kind, t: 0 }; this.cut = true;
  }
  endReplay() { this.replayCam = null; this.focus = null; this.cut = true; }

  /** Events met while a replay plays: the effects again, without touching the match. */
  replayEvent(e) {
    const m = this.match, b = m?.ball, w = this.world;
    switch (e.type) {
      case 'swing': this.swingT = 0; this.swingInfo = e; break;
      case 'hit': this.fx.burst(b.x, b.y, b.z, { n: e.label === 'Perfect' ? 26 : 12, color: e.label === 'Perfect' ? [0xffb01f, 0xff3d7f, 0xfff2d8] : 0xfff2d8, speed: 3, up: 2, life: 0.6, g: 3 }); this.shake = e.label === 'Perfect' ? 0.12 : 0.04; break;
      case 'bounce': this.fx.burst(e.x, 0.06, e.z, { n: e.pitch ? 12 : 6, color: 0xc9a070, speed: 1.2, up: 1.1, life: 0.6 }); break;
      case 'stumps': w.breakWicket(e.end); this.shake = 0.1; break;
      case 'throw': this.throwT = 0; break;
      case 'six': w.cheer.value = 1.1; break;
      case 'four': w.cheer.value = 0.8; break;
      case 'catch': w.cheer.value = 0.9; break;
      case 'lantern': {
        const l = w.breakLantern(e.id);
        if (l) { const p = l.g.position; this.fx.burst(p.x, p.y, p.z, { n: 90, color: e.golden ? [0xffd24a, 0xfff2b0, 0xffa000] : [0xffb01f, 0xff3d7f, 0xfff2d8, 0x17c3b2], speed: 6, up: 5, life: 1.8, g: 3 }); this.focusObj = l; this.replayCam.lantern = l; }
        break;
      }
      case 'wall':
        if (e.gone) this.ballGone = true;
        if (e.kind === 'window') this.fx.burst(e.x, e.y, e.z, { n: 60, color: [0xe8f6ff, 0xbfe6ff, 0xffffff], speed: 4, up: 2, life: 1.4, g: 9 });
        else if (e.kind === 'sea') this.fx.burst(e.x, 0.3, e.z, { n: 50, color: [0xd8f6ff, 0x7fd0e8, 0xffffff], speed: 2.4, up: 6, life: 1.2, g: 9 });
        else this.fx.burst(e.x, e.y, e.z, { n: 14, color: 0xe8c9a0, speed: 2, up: 1, life: 0.6 });
        break;
    }
  }

  /** The broadcast camera for a replay: low and side-on to start, then after the ball. */
  replayCamera(m, tall) {
    const rc = this.replayCam, b = m.ball, hand = m.hand();
    let pos, look;
    if (rc.kind === 'bowled') { pos = V(0.95 * hand, 0.55, 12.4); look = V(0, 0.5, 1.5); }
    else if (rc.kind === 'runout') {
      const end = m.outcome?.runner?.target ?? (b.z > 0 ? 1 : -1);
      pos = V(-12 * hand, 4.2, end * 6); look = V(0, 0.6, end * 8.6);
    } else if (rc.lantern) {
      const p = rc.lantern.g.position, h = rc.lantern.home, n = Math.hypot(h.x, h.z) || 1, R = m.cond.radius;
      pos = V(h.x / n * (R - 12), 3, h.z / n * (R - 12)); look = V(p.x, Math.max(1, p.y), p.z);
    } else if (m.phase === 'flight' || m.phase === 'runup' || !m.contact || m.contact.contact === 'miss') {
      pos = V(-6.5 * hand, 1.5, 11.5); look = V(0, 1, 5.5);
    } else {
      // Chase the ball from behind and to one side, rising as it climbs.
      const dx = b.x, dz = b.z - 7.1, n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n;
      const back = Math.min(14, 5 + n * 0.35);
      pos = V(b.x - ux * back - uz * 4.5, Math.max(2.2, b.y * 0.55 + 2.4), b.z - uz * back + ux * 4.5);
      look = V(b.x, Math.max(0.6, b.y * 0.8), b.z);
    }
    return { pos, look, fov: tall ? 56 : 38, rate: 4 };
  }

  /** Whatever a six ran into beyond the rope. */
  wallEvent(e) {
    const w = this.world, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
    switch (e.kind) {
      case 'window': {
        const r = w.smashWindow(e); if (!r) break;
        const glass = [0xe8f6ff, 0xbfe6ff, 0xffffff, 0x9fd8ff];
        this.fx.burst(r.x, r.y, r.z, { n: 70, color: glass, speed: 4.5, up: 2, life: 1.4, g: 9 });
        this.fx.burst(r.x, r.y, r.z, { n: 24, color: r.glow ? parseInt(r.glow.slice(1), 16) : 0xffd27a, speed: 1.2, up: 0.4, life: 0.5, g: 0 });
        this.ballGone = true; this.focus = 'spot'; this.spot = V3(r.x, r.y, r.z); this.shake = 0.12;
        break;
      }
      case 'clock': { const p = w.ringClock(); if (p) { this.fx.burst(p.x, p.y, p.z, { n: 40, color: [0xffe9b0, 0xffb01f], speed: 3, up: 2, life: 1.2, g: 3 }); this.focus = 'spot'; this.spot = p.clone(); } break; }
      case 'train': w.catchTrain(e); this.ballGone = true; this.focus = 'spot'; this.spot = V3(e.x, 3.5, e.z); break;
      case 'sea': {
        this.fx.burst(e.x, 0.3, e.z, { n: 60, color: [0xd8f6ff, 0x7fd0e8, 0xffffff], speed: 2.4, up: 6, life: 1.2, g: 9 });
        this.ripple.position.set(e.x, 0.12, e.z); this.ripple.visible = true; this.rippleT = 0;
        this.ballGone = true; this.focus = 'spot'; this.spot = V3(e.x, 0.5, e.z);
        break;
      }
      case 'lost': this.ballGone = true; break;
      default: this.fx.burst(e.x, e.y, e.z, { n: 16, color: 0xe8c9a0, speed: 2, up: 1, life: 0.6 });
    }
  }

  fireworks() {
    for (let i = 0; i < 4; i++) setTimeout(() => { const a = Math.random() * 6.28, r = this.world ? this.world.R + 6 : 40; this.fx.burst(Math.sin(a) * r, 15 + Math.random() * 8, -Math.cos(a) * r, { n: 46, color: [[0xffb01f, 0xfff2d8], [0xff3d7f, 0xffc0d8], [0x17c3b2, 0xd0fff5]][i % 3], speed: 9, up: 6, life: 1.6, g: 5 }); }, i * 260);
  }

  timeScale(dt) {
    if (this.slow > 0) { this.slow -= dt; return 0.38; }
    return 1;
  }

  // ---- per frame ------------------------------------------------------------------------------
  update(dt, ui = {}) {
    this.t += dt;
    const w = this.world;
    if (w) {
      w.update(dt, this.t); w.cheer.value += (0.12 - w.cheer.value) * Math.min(1, dt * 0.45);
      for (const e of w.events.splice(0)) {
        if (e.type === 'lanternland') { this.fx.burst(e.x, e.y, e.z, { n: 60, color: [0xff7a1a, 0xffd27a, 0xff3d7f], speed: 3, up: 3, life: 1.6, g: 5 }); this.shake = Math.max(this.shake, 0.1); w.cheer.value = 1.2; }
        this.notify?.(e.type, e);
      }
      if (this.ripple.visible) { this.rippleT += dt; this.ripple.scale.setScalar(1 + this.rippleT * 5); this.ripple.material.opacity = Math.max(0, 0.8 - this.rippleT * 0.4); if (this.rippleT > 2) this.ripple.visible = false; }
    }
    if (this.match && this.match.inn) this.syncMatch(dt, ui);
    this.updateUmpire(dt);
    this.updateCamera(dt);
    this.fx.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateUmpire(dt) {
    const u = this.umpire;
    u.root.visible = !!this.match;
    u.face(1.2, 18, 1);
    Pose.umpire(u, this.match?.phase === 'dead' ? this.umpireSign : null, this.t);
    u.apply(dt, 9);
  }

  syncMatch(dt, ui) {
    const m = this.match, bat = m.inn.bat, bowl = 1 - bat;
    for (const list of this.figs) for (const f of list) f.root.visible = false;
    for (const f of m.fielders) this.syncFielder(this.figs[bowl][f.idx], f, dt);
    m.runners.forEach((r, i) => this.syncBatter(this.figs[bat][r.idx], r, i, dt));
    this.syncBall(dt);
    this.syncGuides(ui);
  }

  move(fig, x, z) {
    const p = fig.root.position, d = Math.hypot(x - p.x, z - p.z);
    if (d < 2) fig.dist += d;
    p.set(x, 0, z); fig.root.visible = true;
    return d;
  }

  syncFielder(fig, f, dt) {
    const m = this.match, ph = m.phase, b = m.ball;
    if (fig.gear) fig.gear.visible = false;
    const gearless = fig.bat; fig.bat = null;
    this.move(fig, f.x, f.z);
    const look = (k = 0.2) => fig.face(b.x - f.x, b.z - f.z, k);
    let rate = 12;
    if (ph === 'dead') {
      look(0.1);
      const o = m.outcome;
      if (o?.out) Pose.cheer(fig, this.t);
      else if (o?.boundary && f.state !== 'gather') (f.idx % 2 ? Pose.despair : Pose.idle)(fig, this.t);
      else if (f === m.holder) Pose.hold(fig, this.t);
      else Pose.idle(fig, this.t);
    } else if (f.role === 'bowler' && (ph === 'runup' || ph === 'flight')) {
      fig.face(0, 1, 1);
      if (ph === 'runup') {
        const mt = m.meter(), k = (mt - 0.7) / 0.2;
        if (k < 0) Pose.run(fig, fig.dist);
        else { Pose.bowl(fig, clamp(k, 0, 1.1), m.armSide()); rate = 34; }
      } else {
        const k = 1 + m.ballT / 0.42;
        if (k < 2) { Pose.bowl(fig, k, m.armSide()); rate = 34; } else Pose.ready(fig, this.t);
      }
    } else if (ph === 'ready' || ph === 'runup' || ph === 'flight' || ph === 'overbreak' || ph === 'inningsbreak' || ph === 'done') {
      fig.face(-f.x, 8 - f.z + (f.role === 'keeper' ? -8 : 0), f.role === 'keeper' ? 1 : 0.3);
      if (f.role === 'keeper') { const late = ph === 'flight' && m.ballT > (m.delivery?.hitT ?? 9) - 0.15; if (late) Pose.catchLow(fig); else Pose.crouch(fig, this.t, ph === 'ready' ? 0.5 : 1); }
      else if (f.role === 'bowler') { fig.face(0, 1, 0.3); Pose.hold(fig, this.t); }
      else if (ph === 'ready') Pose.idle(fig, this.t);
      else Pose.ready(fig, this.t);
    } else if (f.state === 'run') { const mv = Math.hypot(f.vx, f.vz); if (mv > 0.1) { fig.face(f.vx, f.vz, 0.35); Pose.run(fig, fig.dist); } else { look(); Pose.ready(fig, this.t); } this.maybeCatch(fig, f, b); }
    else if (f.state === 'gather') { look(0.4); if (m.gatherT < 0.28) Pose.gather(fig); else { fig.face(-f.x, (f.z > 0 ? 9 : -9) - f.z, 0.3); Pose.throw(fig, 0); } rate = 20; }
    else if (f.state === 'throw') { const k = clamp((this.throwT ?? 1) / 0.22, 0, 1); fig.face(m.throwing ? m.throwing.tx - f.x : -f.x, m.throwing ? m.throwing.tz - f.z : -f.z, 0.5); Pose.throw(fig, k); rate = 26; }
    else if (f.state === 'celebrate') { Pose.cheer(fig, this.t); }
    else if (f.state === 'drop') { look(); Pose.despair(fig); }
    else { look(); Pose.ready(fig, this.t); this.maybeCatch(fig, f, b); }
    if (f.state === 'throw') this.throwT = (this.throwT ?? 0) + dt;
    fig.apply(dt, rate);
    fig.bat = gearless;
  }
  maybeCatch(fig, f, b) {
    const m = this.match, c = m.catchChance;
    if (c && c.f === f && c.t - m.playT < 0.35) { if (b.y > 1.3) Pose.catchHigh(fig); else Pose.catchLow(fig); fig.face(b.x - f.x, b.z - f.z, 0.4); }
  }

  syncBatter(fig, r, i, dt) {
    const m = this.match, ph = m.phase, hand = m.batTeam.players[r.idx].hand === 'L' ? -1 : 1;
    if (fig.gear) fig.gear.visible = true;
    fig.m = hand;
    let x = r.x, rate = 12;
    const isStriker = i === 0;
    const o = m.outcome;
    if (isStriker && (ph === 'ready' || ph === 'runup' || ph === 'flight' || (this.swingT != null && this.swingT < 0.75 && !r.running))) {
      // Shuffle across so the bat can reach the ball's line.
      if (m.delivery && (ph === 'flight' || ph === 'play' || ph === 'dead')) {
        const want = clamp(m.delivery.atBat.x - 0.46 * hand, -0.5 * hand - 0.5, -0.5 * hand + 0.5);
        const k = smooth(clamp((m.ballT - 0.1) / Math.max(0.2, m.delivery.hitT - 0.2), 0, 1));
        x = lerp(r.x, want, k); fig.shift = x;
      } else fig.shift = null;
      this.move(fig, x, r.z);
      fig.heading = hand * Math.PI / 2; fig.root.rotation.y = fig.heading;
      if (this.swingT != null) {
        this.swingT += dt;
        const aim = (this.swingInfo.angle == null ? (m.delivery ? idealAngle(m.delivery, hand) : 0) : this.swingInfo.angle * hand);
        const info = { twist: clamp((52 - aim * 0.56), -6, 108) * Math.PI / 180, loft: this.swingInfo.kind === 'loft', block: this.swingInfo.kind === 'block', high: m.delivery ? (m.delivery.atBat.y - 0.35) / 0.9 : 0 };
        const k = this.swingT < SWING_LEAD ? this.swingT / SWING_LEAD : 1 + (this.swingT - SWING_LEAD) / 0.26;
        Pose.swing(fig, clamp(k, 0, 2), hand, info); rate = 46;
      } else if (ph === 'flight' || (ph === 'runup' && m.meter() > 0.8)) { Pose.backlift(fig, hand); rate = 13; }
      else Pose.stance(fig, this.t, hand);
      fig.apply(dt, rate);
      return;
    }
    if (fig.shift != null && isStriker && !r.running && ph !== 'ready') x = fig.shift;
    const d = this.move(fig, x, r.z);
    if (r.running && d > 0.005) { fig.face(0, r.target, 0.3); Pose.run(fig, fig.dist, true); }
    else if (ph === 'dead' && o?.out && o.outIdx === r.idx) { fig.face(0, -1, 0.05); Pose.despair(fig); rate = 6; }
    else if (ph === 'dead' && o?.boundary) { fig.face(m.ball.x - x, m.ball.z - r.z, 0.08); Pose.cheer(fig, this.t); rate = 8; }
    else { fig.face(isStriker ? m.ball.x - x : -x * 0.2, isStriker ? m.ball.z - r.z : 8 - r.z, 0.12); Pose.idle(fig, this.t); }
    fig.apply(dt, rate);
  }

  syncBall(dt) {
    const m = this.match, b = m.ball, held = b.state === 'bowler' || (b.state === 'held');
    const vis = !(b.state === 'bowler' && m.phase !== 'runup');
    this.ball.visible = vis && !this.ballGone; this.blob.visible = this.ball.visible && b.y < 14;
    this.ball.position.set(b.x, b.y + (held ? 0 : 0.02), b.z);
    if (m.phase === 'runup') { const f = this.figs[1 - m.inn.bat][m.bowlerIdx], h = new THREE.Vector3(); (m.armSide() > 0 ? f.armR : f.armL).el.localToWorld(h.set(0, -0.32, 0)); this.ball.position.copy(h); }
    else if (b.state === 'held' && m.holder) { const f = this.figs[1 - m.inn.bat][m.holder.idx], h = new THREE.Vector3(); f.armR.el.localToWorld(h.set(0, -0.3, 0)); this.ball.position.copy(h); }
    this.ballCore.rotation.x -= dt * 14; this.ballCore.rotation.z += dt * 5;
    const p = this.ball.position;
    // Keep the ball readable a long way from the camera.
    const far = this.camera.position.distanceTo(p); this.ball.scale.setScalar(clamp(far / 15, 1, 3.2));
    this.blob.position.set(p.x, 0.02, p.z); this.blob.scale.setScalar(clamp(1.6 - p.y * 0.08, 0.5, 1.6) * this.ball.scale.x); this.blob.material.opacity = clamp(0.5 - p.y * 0.03, 0.08, 0.5);
    this.fx.pushTrail(p.x, p.y, p.z, !this.ballGone && (b.state === 'flight' || b.state === 'free' || b.state === 'thrown') && m.phase !== 'ready');
  }

  syncGuides(ui) {
    const m = this.match, d = m.delivery, rules = DIFFICULTY[m.difficulty];
    const bat = m.userBatting(), bowl = m.userBowling(), fl = m.phase === 'flight';
    this.land.visible = bat && fl && !m.bounced && this.settings.ring && rules.landing && m.ballT > 0.02;
    if (this.land.visible) { this.land.position.set(d.bounceX, 0.03, d.bounceZ); this.land.scale.setScalar(1 + Math.sin(this.t * 16) * 0.08); }
    // Floodlit only shows the ring for the last moment before the swing.
    const ring = bat && fl && this.settings.ring && !m.swingReq && d.hitT - SWING_LEAD - m.ballT < rules.ringLead;
    this.timeRing.visible = this.timeCore.visible = ring;
    if (ring) {
      const left = d.hitT - SWING_LEAD - m.ballT, s = 0.47 + Math.max(0, left) * 2.6;
      this.timeCore.position.set(d.atBat.x, 0.03, 7.1); this.timeRing.position.set(d.atBat.x, 0.032, 7.1);
      this.timeRing.scale.setScalar(s);
      const on = Math.abs(left) < 0.05; this.timeRing.material.color.set(on ? 0x17c3b2 : left < 0 ? 0xff3d7f : 0xfff2d8); this.timeCore.material.color.set(on ? 0x17c3b2 : 0xff3d7f);
    }
    this.target.visible = bowl && (m.phase === 'ready' || m.phase === 'runup');
    if (this.target.visible) { this.target.position.set(m.aim.x, 0, m.aim.z); this.target.rotation.y = this.t; }
    // The aim arrow is always there while batting: with nothing held it points straight back.
    this.arrow.visible = bat && (m.phase === 'ready' || m.phase === 'runup' || fl) && !m.swingReq;
    if (this.arrow.visible) {
      const r = m.runners[0]; this.arrow.position.set(0, 0.04, r.z - 0.3); this.arrow.rotation.y = -(ui.aim ?? 0) * Math.PI / 180;
      this.arrow.material.opacity = ui.aim == null ? 0.38 : 0.85;
    }
    this.wedge.visible = bat && fl && rules.wedge && this.settings.ring && !m.swingReq && !!d;
    if (this.wedge.visible) {
      const hand = m.hand(), ideal = idealAngle(d, hand) * hand, r = m.runners[0];
      this.wedge.position.set(0, 0.035, r.z - 0.3); this.wedge.rotation.y = -ideal * Math.PI / 180;
      const on = Math.abs(((ui.aim ?? 0) - ideal + 540) % 360 - 180) < 24;
      this.wedgeMat.color.set(on ? 0x17c3b2 : 0x7dffcf); this.wedgeMat.opacity = on ? 0.4 : 0.2;
    }
    const c = m.catchChance; this.catchRing.visible = !!(c && bowl && m.phase === 'play' && !m.catchTap);
    if (this.catchRing.visible) { const left = c.t - m.playT; this.catchRing.position.set(c.x, 0.05, c.z); this.catchRing.scale.setScalar(0.7 + Math.max(0, left) * 2.2); this.catchRing.material.color.set(Math.abs(left) < 0.16 ? 0xffb01f : 0x7dffcf); }
  }

  updateCamera(dt) {
    const m = this.match, cam = this.camera, tall = cam.aspect < 0.9, wide = cam.aspect;
    let pos, look, fov = 46, rate = 4.5;
    if (!m || !m.inn) {
      const a = this.t * 0.07, R = this.world ? this.world.R * 0.62 : 22;
      pos = V(Math.sin(a) * R, 5.5 + Math.sin(this.t * 0.2) * 1.2, Math.cos(a) * R); look = V(-Math.sin(a) * 22, 5.4, -Math.cos(a) * 22); fov = tall ? 72 : 54; rate = 2;
    } else if (this.replayCam && m.replay) {
      ({ pos, look, fov, rate } = this.replayCamera(m, tall));
      if (this.cut) { this.camPos.copy(pos); this.camLook.copy(look); this.cut = false; }
    } else {
      const b = m.ball, ph = m.phase;
      const follow = ph === 'play' || (ph === 'dead' && (m.contact && m.contact.contact !== 'miss'));
      const R = m.cond.radius;
      if (ph === 'dead' && this.focus === 'lantern' && this.focusObj) {
        const p = this.focusObj.g.position, h = this.focusObj.home, n = Math.hypot(h.x, h.z) || 1;
        pos = V(h.x / n * (R - 10), 3.2, h.z / n * (R - 10)); look = V(p.x, Math.max(1, p.y), p.z); fov = tall ? 58 : 40; rate = 3.5;
      } else if (ph === 'dead' && this.focus === 'spot' && this.spot) {
        const p = this.spot, n = Math.hypot(p.x, p.z) || 1, back = Math.min(16, n - 4);
        pos = V(p.x - p.x / n * back, Math.max(2.5, p.y * 0.7 + 1.5), p.z - p.z / n * back); look = p.clone(); fov = tall ? 58 : 40; rate = 3;
      } else if (this.focus === 'aunty' && m.phaseT > 0.7) {
        const a = m.cond.venue.aunty * Math.PI / 180;
        pos = V(Math.sin(a) * (R - 6), 5.5, -Math.cos(a) * (R - 6)); look = V(Math.sin(a) * (R + 7), 5.6, -Math.cos(a) * (R + 7)); fov = tall ? 60 : 42; rate = 6;
      } else if (follow) {
        const r = Math.hypot(b.x, b.z), behind = b.z > 12;
        const ax = 0, az = behind ? -12 : 17;
        const k = 0.42;
        pos = V(lerp(ax, b.x, k), 5.5 + r * 0.11 + b.y * 0.25, lerp(az, b.z, k * 0.9));
        look = V(b.x, Math.max(0.8, b.y * 0.72), b.z); fov = tall ? 62 : 44; rate = 5;
        if (ph === 'dead' && m.outcome?.out === 'caught' && m.holder) { const h = m.holder; const n = Math.hypot(h.x, h.z) || 1; pos = V(h.x - h.x / n * 5, 2.1, h.z - h.z / n * 5); look = V(h.x, 1.3, h.z); rate = 5; }
      } else if (m.userBowling()) {
        pos = V(-0.55 * m.armSide(), 3.4, -20.5); look = V(0, 0.4, 4); fov = tall ? 48 : 31; rate = 5;
        if (ph === 'flight' || ph === 'dead') { pos = V(-0.4 * m.armSide(), 3.1, -17.5); rate = 2; }
      } else {
        pos = V(0.35 * m.hand(), 2.55, 13.4); look = V(0.1 * m.hand(), 0.85, -3.5); fov = tall ? 62 : 44; rate = 6;
        if (ph === 'runup') fov -= 2 * m.meter();
      }
      // Keep the keeper from standing in front of the batting camera.
      const keep = m.fielders[1], kf = keep && this.figs[1 - m.inn.bat][keep.idx];
      if (kf && !follow && !m.userBowling() && ph !== 'dead') kf.root.visible = false;
      if (this.cut) { this.camPos.copy(pos); this.camLook.copy(look); this.cut = false; }
    }
    const k = 1 - Math.exp(-rate * dt);
    this.camPos.lerp(pos, k); this.camLook.lerp(look, 1 - Math.exp(-rate * 1.5 * dt));
    if (wide > 2) fov *= 0.94;
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix();
    cam.position.copy(this.camPos);
    this.shake = Math.max(0, this.shake - dt * 0.4);
    if (this.shake && this.settings.shake) { cam.position.x += (Math.random() - 0.5) * this.shake; cam.position.y += (Math.random() - 0.5) * this.shake; }
    cam.lookAt(this.camLook);
  }
}
