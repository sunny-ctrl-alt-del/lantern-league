import * as THREE from '../../vendor/three.module.min.js';
import { clamp, lerp, smooth } from '../sim/util.js';
import { jerseyTexture, toonRamp, shade } from './textures.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const DOWN = V(0, -1, 0);
const L1 = 0.29, L2 = 0.28, THIGH = 0.43, SHIN = 0.42;
const geo = {};
const G = (k, make) => (geo[k] ??= make());
let ramp;
const mats = new Map();
export function toon(color) {
  const key = String(color);
  if (!mats.has(key)) mats.set(key, new THREE.MeshToonMaterial({ color, gradientMap: (ramp ??= toonRamp()) }));
  return mats.get(key);
}
const SKINS = ['#8a5a3c', '#a56d47', '#6f4630', '#b98256', '#94623f'];
const HAIRS = ['#15100f', '#221813', '#2c1c14'];

const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; };

/** A jointed street cricketer. Local +z is forward and local +x is the figure's left. */
export class Figure {
  constructor({ colors, number = 7, name = '', seed = 0, bat = false, keeper = false, plain = false, scale = 1 }) {
    const [c1, c2, c3] = colors;
    const shirt = toon(c1), trim = toon(c3), pants = toon(c2), skin = toon(SKINS[seed % SKINS.length]);
    const hair = toon(HAIRS[seed % HAIRS.length]), shoe = toon(seed % 3 ? '#f4efe6' : '#ff5d5d');
    this.root = new THREE.Group(); this.root.scale.setScalar(scale);
    this.hips = new THREE.Group(); this.root.add(this.hips);
    this.torso = new THREE.Group(); this.hips.add(this.torso);
    this.hips.add(mesh(G('pelvis', () => new THREE.SphereGeometry(0.175, 12, 8).scale(1, 0.72, 0.82)), pants));
    const chest = mesh(G('chest', () => new THREE.CapsuleGeometry(0.185, 0.27, 4, 12).scale(1.1, 1, 0.76)), shirt, 0, 0.3, 0);
    this.torso.add(chest);
    this.torso.add(mesh(G('hem', () => new THREE.CylinderGeometry(0.2, 0.215, 0.12, 12, 1).scale(1, 1, 0.8)), shirt, 0, 0.06, 0));
    this.torso.add(mesh(G('band', () => new THREE.CylinderGeometry(0.213, 0.218, 0.035, 12, 1).scale(1, 1, 0.81)), trim, 0, 0.01, 0));
    if (!plain) {
      const bg = shade(c1, 0), fg = c3;
      this.jersey = new THREE.MeshToonMaterial({ map: jerseyTexture(number, name.split(' ').pop() || '', bg, fg), gradientMap: (ramp ??= toonRamp()) });
      this.torso.add(mesh(G('back', () => new THREE.CylinderGeometry(0.208, 0.208, 0.34, 10, 1, true, Math.PI - 0.82, 1.64).scale(1.02, 1, 0.8)), this.jersey, 0, 0.3, 0));
    }
    this.neck = new THREE.Group(); this.neck.position.y = 0.55; this.torso.add(this.neck);
    this.neck.add(mesh(G('neck', () => new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8)), skin, 0, 0.02, 0));
    const head = new THREE.Group(); head.position.y = 0.2; this.neck.add(head);
    head.add(mesh(G('head', () => new THREE.SphereGeometry(0.155, 16, 12).scale(0.92, 1.1, 0.98)), skin));
    for (const s of [1, -1]) {
      const eye = mesh(G('eye', () => new THREE.SphereGeometry(0.019, 8, 6)), toon('#140d0d'), s * 0.055, 0.02, 0.142); eye.castShadow = false; head.add(eye);
      head.add(mesh(G('ear', () => new THREE.SphereGeometry(0.034, 6, 6)), skin, s * 0.143, 0, 0));
    }
    const style = seed % 4;
    if (keeper || style === 0) { // cap worn backwards or forwards
      head.add(mesh(G('cap', () => new THREE.SphereGeometry(0.168, 14, 8, 0, 7, 0, 1.45)), trim, 0, 0.03, 0));
      const peak = mesh(G('peak', () => new THREE.CylinderGeometry(0.12, 0.13, 0.018, 12, 1, false, -1.1, 2.2).scale(1, 1, 1.4)), trim, 0, 0.055, keeper ? 0.08 : -0.08);
      if (!keeper) peak.rotation.y = Math.PI;
      head.add(peak);
    } else {
      head.add(mesh(G('hair', () => new THREE.SphereGeometry(0.166, 14, 9, 0, 7, 0, 1.5)), hair, 0, 0.035, -0.015));
      if (style === 1) head.add(mesh(G('headband', () => new THREE.CylinderGeometry(0.16, 0.162, 0.04, 14, 1, true)), trim, 0, 0.065, 0));
      if (style === 2) head.add(mesh(G('quiff', () => new THREE.SphereGeometry(0.09, 10, 8).scale(1.3, 0.8, 1)), hair, 0, 0.16, 0.07));
      if (style === 3) head.add(mesh(G('beard', () => new THREE.SphereGeometry(0.135, 12, 8, 0, 7, 1.75, 1.4).scale(0.98, 1.08, 1.05)), hair, 0, -0.005, 0.02));
    }
    this.head = head;
    const arm = (s) => {
      const sh = new THREE.Group(); sh.position.set(s * 0.235, 0.47, 0); this.torso.add(sh);
      sh.add(mesh(G('sleeve', () => new THREE.CapsuleGeometry(0.073, 0.12, 3, 8)), shirt, 0, -0.07, 0));
      sh.add(mesh(G('cuff', () => new THREE.CylinderGeometry(0.076, 0.076, 0.028, 10)), trim, 0, -0.165, 0));
      sh.add(mesh(G('upper', () => new THREE.CapsuleGeometry(0.047, 0.16, 3, 8)), skin, 0, -0.18, 0));
      const el = new THREE.Group(); el.position.y = -L1; sh.add(el);
      el.add(mesh(G('fore', () => new THREE.CapsuleGeometry(0.042, 0.18, 3, 8)), skin, 0, -0.13, 0));
      el.add(mesh(G(keeper ? 'glove' : 'hand', () => new THREE.SphereGeometry(keeper ? 0.1 : 0.06, 10, 8)), keeper ? toon('#ffb01f') : skin, 0, -L2, 0));
      return { sh, el, s };
    };
    this.armL = arm(1); this.armR = arm(-1);
    const leg = (s) => {
      const th = new THREE.Group(); th.position.set(s * 0.1, -0.03, 0); this.hips.add(th);
      th.add(mesh(G('thigh', () => new THREE.CapsuleGeometry(0.086, 0.26, 3, 10)), pants, 0, -0.2, 0));
      const kn = new THREE.Group(); kn.position.y = -THIGH; th.add(kn);
      kn.add(mesh(G('shin', () => new THREE.CapsuleGeometry(0.066, 0.26, 3, 10)), pants, 0, -0.17, 0));
      kn.add(mesh(G('stripe', () => new THREE.BoxGeometry(0.02, 0.3, 0.05)), trim, s * 0.064, -0.17, 0));
      const ft = new THREE.Group(); ft.position.y = -SHIN; kn.add(ft);
      ft.add(mesh(G('shoe', () => new THREE.CapsuleGeometry(0.055, 0.13, 3, 8).rotateX(Math.PI / 2).scale(1, 0.8, 1)), shoe, 0, 0.02, 0.05));
      return { th, kn, ft };
    };
    this.legL = leg(1); this.legR = leg(-1);
    if (bat) {
      this.bat = new THREE.Group(); this.torso.add(this.bat);
      this.bat.add(mesh(G('grip', () => new THREE.CylinderGeometry(0.021, 0.023, 0.3, 8)), toon(c3), 0, -0.1, 0));
      this.bat.add(mesh(G('blade', () => new THREE.BoxGeometry(0.115, 0.54, 0.05)), toon('#d9a866'), 0, -0.5, 0));
      this.bat.add(mesh(G('spine', () => new THREE.BoxGeometry(0.05, 0.5, 0.035)), toon('#c08a48'), 0, -0.5, -0.035));
      this.bat.add(mesh(G('sticker', () => new THREE.BoxGeometry(0.117, 0.17, 0.052)), toon(c1), 0, -0.42, 0));
    }
    for (const o of [this.hips, this.torso, this.neck, head, this.armL.sh, this.armL.el, this.armR.sh, this.armR.el, this.legL.th, this.legL.kn, this.legL.ft, this.legR.th, this.legR.kn, this.legR.ft, this.bat]) if (o) bake(o);
    this.p = basePose(); this.q = basePose();
    this.phase = seed * 1.7; this.heading = 0; this.squash = 0;
    this.m = 1;
  }

  face(dx, dz, k = 1) {
    const want = Math.atan2(dx, dz);
    let d = want - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.heading += d * k; this.root.rotation.y = this.heading;
  }

  /** Ease towards the target pose, then put every joint where it belongs. */
  apply(dt, rate = 12) {
    const k = 1 - Math.exp(-rate * dt), p = this.p, q = this.q;
    for (const key in q) {
      if (q[key].isVector3) p[key].lerp(q[key], k); else p[key] += (q[key] - p[key]) * k;
    }
    this.hips.position.set(p.sway, p.hipY, p.push);
    this.hips.rotation.set(0, p.turn, 0);
    this.torso.rotation.set(p.lean, p.twist, p.tilt, 'YXZ');
    this.neck.rotation.set(p.headX, p.headY, 0);
    const leg = (l, t, kn, sp, s) => { l.th.rotation.set(t, 0, s * sp); l.kn.rotation.x = kn; l.ft.rotation.x = -t - kn; };
    leg(this.legL, p.tL, p.kL, p.sL, 1); leg(this.legR, p.tR, p.kR, p.sR, -1);
    if (this.bat) {
      const dir = p.batDir.clone().normalize();
      this.bat.position.copy(p.hands);
      this.bat.quaternion.setFromUnitVectors(DOWN, dir);
      if (p.oneHand < 0.5) {
        const a = p.hands, b = p.hands.clone().addScaledVector(dir, 0.13);
        const top = this.m > 0 ? a : b, low = this.m > 0 ? b : a;
        this.reach(this.armL, top); this.reach(this.armR, low);
        return;
      }
      this.reach(this.armR, p.hands); this.reach(this.armL, p.hL);
      return;
    }
    this.reach(this.armL, p.hL); this.reach(this.armR, p.hR);
  }

  reach(arm, target) {
    const v = target.clone().sub(arm.sh.position);
    const d = clamp(v.length(), 0.12, L1 + L2 - 0.004);
    const dir = v.normalize();
    const pole = V(arm.s * 0.75, -0.5, -0.55);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const up = dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(pole, Math.sin(a));
    arm.sh.quaternion.setFromUnitVectors(DOWN, up);
    const fore = dir.clone().multiplyScalar(d).addScaledVector(up, -L1).normalize().applyQuaternion(arm.sh.quaternion.clone().invert());
    arm.el.quaternion.setFromUnitVectors(DOWN, fore);
  }

  dispose() { this.jersey?.map.dispose(); this.jersey?.dispose(); this.root.traverse((o) => { if (o.isMesh && o.material === bakedMat) o.geometry.dispose(); }); }
}

function basePose() {
  return {
    hipY: 0.9, sway: 0, push: 0, turn: 0, lean: 0, twist: 0, tilt: 0, headX: 0, headY: 0,
    hL: V(0.26, -0.03, 0.06), hR: V(-0.26, -0.03, 0.06), tL: 0, kL: 0, sL: 0.05, tR: 0, kR: 0, sR: 0.05,
    hands: V(0.02, 0, 0.32), batDir: V(0, -1, 0.1), oneHand: 0,
  };
}
let bakedMat;
/** Merge the plain meshes directly under a joint into one mesh with vertex colours. */
function bake(group) {
  const list = group.children.filter((o) => o.isMesh && !o.material.map);
  if (list.length < 1) return;
  const pos = [], nor = [], col = [];
  for (const o of list) {
    o.updateMatrix();
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
    const p = g.attributes.position.array, n = g.attributes.normal.array, c = o.material.color;
    for (let i = 0; i < p.length; i += 3) { pos.push(p[i], p[i + 1], p[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]); col.push(c.r, c.g, c.b); }
    group.remove(o); g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  bakedMat ??= new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: (ramp ??= toonRamp()) });
  const m = new THREE.Mesh(g, bakedMat); m.castShadow = true; group.add(m);
}
const set = (q, o) => { for (const k in o) { if (Array.isArray(o[k])) q[k].set(...o[k]); else q[k] = o[k]; } };

// ---- poses ------------------------------------------------------------------------------------
export const Pose = {
  idle(f, t) {
    const b = Math.sin(t * 1.8 + f.phase) * 0.012;
    set(f.q, { hipY: 0.9 + b, sway: 0, push: 0, turn: 0, lean: 0.04, twist: 0, tilt: 0, headX: 0, headY: 0, hL: [0.27, -0.02, 0.08], hR: [-0.27, -0.02, 0.08], tL: 0, kL: 0.02, sL: 0.1, tR: 0, kR: 0.02, sR: 0.1, oneHand: 1, batDir: [0.1, -1, 0.1], hands: [-0.28, -0.04, 0.1] });
  },
  ready(f, t) {
    const b = Math.sin(t * 3 + f.phase) * 0.018;
    set(f.q, { hipY: 0.74 + b, sway: 0, push: -0.06, turn: 0, lean: 0.62, twist: 0, tilt: 0, headX: -0.5, headY: 0, hL: [0.2, 0.02, 0.36], hR: [-0.2, 0.02, 0.36], tL: -0.75, kL: 1.05, sL: 0.2, tR: -0.75, kR: 1.05, sR: 0.2 });
  },
  crouch(f, t, low = 1) {
    const b = Math.sin(t * 2.4 + f.phase) * 0.012;
    set(f.q, { hipY: lerp(0.8, 0.46, low) + b, sway: 0, push: -0.08, turn: 0, lean: 0.5, twist: 0, tilt: 0, headX: -0.35, headY: 0, hL: [0.1, 0.0, 0.42], hR: [-0.1, 0.0, 0.42], tL: lerp(-0.5, -1.5, low), kL: lerp(0.8, 2.3, low), sL: 0.35, tR: lerp(-0.5, -1.5, low), kR: lerp(0.8, 2.3, low), sR: 0.35 });
  },
  run(f, dist, hasBat) {
    const a = dist * 2.15, s = Math.sin(a), c = Math.cos(a);
    set(f.q, { hipY: 0.87 + Math.abs(c) * 0.06, sway: 0, push: 0, turn: 0, lean: 0.24, twist: s * 0.16, tilt: 0, headX: -0.12, headY: 0, hL: [0.2, 0.14 + Math.max(0, -s) * 0.16, 0.08 - s * 0.3], hR: [-0.2, 0.14 + Math.max(0, s) * 0.16, 0.08 + s * 0.3], tL: -s * 0.95 - 0.15, kL: 0.35 + Math.max(0, c) * 1.25, sL: 0.03, tR: s * 0.95 - 0.15, kR: 0.35 + Math.max(0, -c) * 1.25, sR: 0.03 });
    if (hasBat) set(f.q, { oneHand: 1, hands: [-0.24, 0.12 + s * 0.06, 0.1 + s * 0.24], batDir: [-0.15, -0.35, -0.9] });
  },
  gather(f) { set(f.q, { hipY: 0.56, lean: 0.95, push: -0.12, twist: 0, headX: -0.4, hL: [0.1, 0.0, 0.5], hR: [-0.1, 0.0, 0.5], tL: -1.2, kL: 1.7, sL: 0.16, tR: -0.5, kR: 1.5, sR: 0.16 }); },
  hold(f, t) { set(f.q, { hipY: 0.9, lean: 0.05, push: 0, twist: 0, headX: 0, hL: [0.1, 0.28, 0.32], hR: [-0.1, 0.28, 0.32], tL: 0, kL: 0.05, sL: 0.1, tR: 0, kR: 0.05, sR: 0.1 }); },
  throw(f, k) {
    const a = lerp(-2.3, 1.5, smooth(k));
    set(f.q, { hipY: 0.86, lean: lerp(-0.18, 0.42, k), push: 0, twist: lerp(-0.8, 0.6, smooth(k)), headX: -0.1, hL: [0.36, lerp(0.5, 0.1, k), lerp(0.42, -0.1, k)], hR: [-0.3, 0.46 + Math.cos(a) * 0.5, Math.sin(a) * 0.5], tL: -0.5 * (1 - k), kL: 0.3, sL: 0.1, tR: 0.35, kR: 0.5, sR: 0.1 });
  },
  catchHigh(f) { set(f.q, { hipY: 0.86, lean: -0.12, push: 0, twist: 0, headX: -0.5, hL: [0.09, 0.86, 0.26], hR: [-0.09, 0.86, 0.26], tL: -0.15, kL: 0.3, sL: 0.14, tR: -0.15, kR: 0.3, sR: 0.14 }); },
  catchLow(f) { set(f.q, { hipY: 0.78, lean: 0.35, push: 0, twist: 0, headX: -0.2, hL: [0.09, 0.26, 0.46], hR: [-0.09, 0.26, 0.46], tL: -0.5, kL: 0.8, sL: 0.18, tR: -0.5, kR: 0.8, sR: 0.18 }); },
  cheer(f, t) {
    const j = Math.abs(Math.sin(t * 5 + f.phase)), w = Math.sin(t * 9 + f.phase) * 0.08;
    set(f.q, { hipY: 0.9 + j * 0.2, lean: -0.08, push: 0, twist: w, headX: -0.25, hL: [0.36, 0.9 + w, 0.08], hR: [-0.36, 0.9 - w, 0.08], tL: -0.2 * j, kL: 0.4 * j, sL: 0.16, tR: -0.1 * j, kR: 0.3 * j, sR: 0.16, oneHand: 1, hands: [-0.3, 0.86, 0.1], batDir: [-0.15, 0.95, 0.1] });
  },
  despair(f) { set(f.q, { hipY: 0.86, lean: 0.3, push: 0, twist: 0, headX: 0.5, hL: [0.12, 0.76, 0.1], hR: [-0.12, 0.76, 0.1], tL: -0.1, kL: 0.2, sL: 0.1, tR: -0.1, kR: 0.2, sR: 0.1, oneHand: 1, hands: [-0.24, -0.04, 0.12], batDir: [0, -1, 0.2] }); },
  umpire(f, kind, t) {
    Pose.idle(f, t);
    if (kind === 'out') set(f.q, { hR: [-0.16, 1.0, 0.2] });
    if (kind === 'six') set(f.q, { hR: [-0.2, 1.02, 0.02], hL: [0.2, 1.02, 0.02] });
    if (kind === 'four') set(f.q, { hR: [-0.05 + Math.sin(t * 9) * 0.3, 0.34, 0.45], hL: [0.24, 0, 0.1] });
    if (kind === 'wide') set(f.q, { hR: [-0.78, 0.47, 0.02], hL: [0.78, 0.47, 0.02] });
    if (kind === 'noball') set(f.q, { hR: [-0.8, 0.47, 0.05] });
  },
  /** k: 0 at the start of the action, 1 at release, 2 at the end of the follow-through. */
  bowl(f, k, armSide) {
    const a = k < 1 ? lerp(-3.7, 0.15, smooth(k)) : lerp(0.15, 2.5, smooth(k - 1));
    const R = [armSide * -0.24, 0.47 + Math.cos(a) * 0.56, Math.sin(a) * 0.56];
    const o = k < 1 ? lerp(-0.4, 0.7, 1 - k) : -0.5;
    const L = [armSide * 0.24, 0.4 + Math.cos(o * 2) * (k < 1 ? 0.44 * (1 - k * 0.6) : -0.2), 0.32 * (1 - k * 0.7)];
    const jump = Math.max(0, Math.sin(clamp((k - 0.1) / 0.75, 0, 1) * Math.PI)) * 0.16;
    set(f.q, { hipY: 0.87 + jump, lean: k < 1 ? lerp(-0.16, 0.15, k) : lerp(0.15, 0.72, k - 1), push: 0, twist: armSide * (k < 1 ? lerp(-0.6, 0.25, k) : lerp(0.25, 0.8, k - 1)), tilt: armSide * (k < 1.2 ? -0.2 * smooth(k) : -0.05), headX: -0.1, headY: 0, tL: k < 1 ? -0.75 * k : lerp(-0.75, 0.5, k - 1), kL: 0.22, sL: 0.06, tR: k < 1 ? 0.5 * k : lerp(0.5, -0.7, k - 1), kR: k < 1 ? 0.55 : 0.9, sR: 0.06 });
    f.q[armSide > 0 ? 'hR' : 'hL'].set(...R); f.q[armSide > 0 ? 'hL' : 'hR'].set(...L);
  },
  // Batting. m is +1 for right-handers and -1 for left; local +x*m is towards the bowler.
  stance(f, t, m) {
    const tap = Math.max(0, Math.sin(t * 4.2)) * 0.05;
    set(f.q, { hipY: 0.79, sway: 0, push: -0.05, turn: 0, lean: 0.42, twist: 0.1 * m, tilt: 0, headX: -0.12, headY: 1.15 * m, hands: [-0.03 * m, 0.06 + tap, 0.34], batDir: [-0.18 * m, -1, 0.02], oneHand: 0, tL: -0.42, kL: 0.62, sL: 0.22, tR: -0.42, kR: 0.62, sR: 0.22 });
  },
  backlift(f, m) {
    set(f.q, { hipY: 0.79, push: -0.04, lean: 0.36, twist: -0.22 * m, tilt: 0, headX: -0.1, headY: 1.3 * m, hands: [-0.27 * m, 0.3, 0.22], batDir: [-0.62 * m, 0.72, -0.28], oneHand: 0, tL: -0.45, kL: 0.62, sL: 0.26, tR: -0.45, kR: 0.66, sR: 0.22 });
  },
  /** k: 0 backlift, 1 impact, 2 follow-through. twist: how far the body opens, in radians. */
  swing(f, k, m, { twist, loft, high, block }) {
    const up = clamp(high, 0, 1.3);
    if (k <= 1) {
      const e = smooth(k);
      set(f.q, { hipY: lerp(0.79, 0.76 + up * 0.08, e), sway: m * lerp(0, 0.16, e), lean: lerp(0.36, 0.34 - up * 0.2, e), twist: m * lerp(-0.22, twist * 0.55, e), headX: 0.05, headY: m * lerp(1.3, 0.8, e), hands: [m * lerp(-0.27, 0.12, e), lerp(0.3, 0.08 + up * 0.3, e), lerp(0.22, 0.42, e)], batDir: [m * lerp(-0.62, 0.1, e), lerp(0.72, -0.85 + up * 0.75, e), lerp(-0.28, 0.5, e)] });
      const front = m > 0 ? 'L' : 'R', back = m > 0 ? 'R' : 'L';
      f.q['t' + front] = lerp(-0.45, -0.35, e); f.q['k' + front] = lerp(0.62, 0.4, e); f.q['s' + front] = lerp(0.26, 0.55, e);
      f.q['t' + back] = -0.2; f.q['k' + back] = 0.5; f.q['s' + back] = lerp(0.22, 0.28, e);
    } else if (block) {
      set(f.q, { hands: [m * 0.12, 0.12 + up * 0.25, 0.4], batDir: [m * -0.08, -1, 0.15], twist: m * 0.15 });
    } else {
      const e = smooth(k - 1);
      set(f.q, { hipY: lerp(0.8, 0.88, e), lean: lerp(0.3, loft ? -0.1 : 0.12, e), twist: m * lerp(twist * 0.55, twist, e), headX: loft ? -0.3 : -0.05, headY: m * lerp(0.8, 0.15, e), hands: [m * lerp(0.12, loft ? 0.24 : 0.34, e), lerp(0.1, loft ? 0.68 : 0.46, e), lerp(0.42, loft ? 0.2 : 0.3, e)], batDir: [m * lerp(0.1, loft ? 0.3 : 0.75, e), lerp(-0.85 + up * 0.75, loft ? 0.55 : 0.55, e), lerp(0.5, loft ? -0.8 : -0.1, e)] });
    }
  },
};
