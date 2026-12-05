import { G, BALL_R, PITCH } from './constants.js';
import { clamp, lerp } from './util.js';

// Ball types. swing/turn are relative to a right-handed batter: - goes into them, + goes away.
export const DELIVERIES = {
  stock: { label: 'Stock ball', kind: 'pace', speed: 1 },
  in: { label: 'Inswinger', kind: 'pace', speed: 0.98, swing: -1 },
  out: { label: 'Outswinger', kind: 'pace', speed: 0.98, swing: 1 },
  cutter: { label: 'Cutter', kind: 'pace', speed: 0.93, turn: 0.6 },
  slower: { label: 'Slower ball', kind: 'pace', speed: 0.74 },
  skidder: { label: 'Skidder', kind: 'pace', speed: 1.07, lift: -0.08 },
  break: { label: 'Big turner', kind: 'spin', speed: 0.96, turn: 1 },
  wrong: { label: 'Wrong one', kind: 'spin', speed: 0.98, turn: -0.8 },
  topper: { label: 'Topspinner', kind: 'spin', speed: 1, turn: 0.1, lift: 0.14 },
  quick: { label: 'Quicker one', kind: 'spin', speed: 1.28, turn: 0.15, lift: -0.06 },
  floater: { label: 'Floater', kind: 'spin', speed: 0.84, turn: 0.6, drift: 0.7 },
};
export const isSpin = (style) => style === 'off' || style === 'leg';
export const deliveriesFor = (style) => Object.entries(DELIVERIES)
  .filter(([, d]) => d.kind === (isSpin(style) ? 'spin' : 'pace')).map(([id, d]) => ({ id, ...d }));

export const runupTime = (style) => (isSpin(style) ? 1.35 : 1.9);
export const baseSpeed = (p) => isSpin(p.style) ? lerp(10.9, 12.6, p.bowl / 100)
  : p.style === 'medium' ? lerp(13.8, 15.4, p.bowl / 100) : lerp(15.6, 18.1, p.bowl / 100);
/** Readout only. The game runs the ball slower than life so it can be read and played. */
export const speedKph = (v) => Math.round(v * 3.6 * 1.95);

export const LENGTH_MIN = -1.5, LENGTH_MAX = 7.6, LINE_MAX = 1.1;

/** Build a delivery as a list of parabolas. It can be sampled at any time. */
export function buildDelivery({ bowler, typeId, target, err = { x: 0, z: 0 }, cond, rng, hand, boost = null }) {
  const type = DELIVERIES[typeId];
  const arm = bowler.arm === 'L' ? -1 : 1;
  const p0 = { x: 0.42 * arm, y: 2.02, z: -8.1 };
  const skill = bowler.bowl / 100;
  // Harder levels make the computer's bowlers quicker and their movement later and bigger.
  const pace = boost?.pace ?? 1, move = boost?.move ?? 1;
  const speed = baseSpeed(bowler) * type.speed * pace * rng.range(0.985, 1.015);
  const tx = clamp(target.x + err.x, -1.7, 1.7);
  const tz = clamp(target.z + err.z, -3, 8.6);
  // Swing is a gentle bend that only swing balls get; it is not on every delivery.
  let swing = (type.swing || 0) * hand * lerp(0.55, 1.3, skill) * cond.swing * Math.sqrt(move);
  if (type.drift) swing += type.drift * (bowler.style === 'leg' ? -1 : 1) * 0.45;

  const t1 = (tz - p0.z) / speed;
  const v0 = {
    x: (tx - p0.x) / t1 - 0.5 * swing * t1,
    y: (BALL_R - p0.y + 0.5 * G * t1 * t1) / t1,
    z: speed,
  };
  const turnDir = bowler.style === 'off' ? -1 : bowler.style === 'leg' ? 1 : hand;
  const arms = isSpin(bowler.style) ? arm : 1;
  let turn = (type.turn || 0) * turnDir * arms * (isSpin(bowler.style) ? lerp(0.95, 2.05, skill) * cond.spin : 1.0) * move;
  turn += rng.gauss() * cond.seam * 0.55 * move;
  const e = clamp(cond.bounce + (type.lift || 0) + rng.gauss() * cond.uneven * 0.11, 0.3, 0.92);

  const segs = [{ t0: 0, t1, x: p0.x, y: p0.y, z: p0.z, vx: v0.x, vy: v0.y, vz: v0.z, ax: swing }];
  let vx = (v0.x + swing * t1) * 0.86 + turn, vy = -(v0.y - G * t1) * e, vz = speed * cond.pace;
  let x = tx, z = tz, t = t1;
  for (let i = 0; i < 5; i++) {
    const dur = Math.max(0.05, 2 * vy / G);
    segs.push({ t0: t, t1: t + dur, x, y: BALL_R, z, vx, vy, vz, ax: 0 });
    x += vx * dur; z += vz * dur; t += dur; vy *= 0.5; vx *= 0.8; vz *= 0.8;
  }
  const d = { typeId, type, bowler, speed, segs, bounceT: t1, bounceX: tx, bounceZ: tz, turn, swing };
  d.hitT = timeAtZ(d, PITCH.hitZ);
  d.atBat = posAt(d, d.hitT);
  d.stumpT = timeAtZ(d, PITCH.stumpZ);
  d.atStumps = posAt(d, d.stumpT);
  d.hitsStumps = Math.abs(d.atStumps.x) < PITCH.stumpHalf + BALL_R && d.atStumps.y < PITCH.stumpHeight + BALL_R;
  // How late the ball moves: makes it harder to time.
  d.movement = Math.abs(turn) * 0.16 + Math.abs(swing) * 0.06;
  return d;
}

export function posAt(d, t) {
  let s = d.segs[d.segs.length - 1];
  for (const q of d.segs) if (t <= q.t1) { s = q; break; }
  const k = t - s.t0;
  return {
    x: s.x + s.vx * k + 0.5 * s.ax * k * k,
    y: Math.max(BALL_R, s.y + s.vy * k - 0.5 * G * k * k),
    z: s.z + s.vz * k,
  };
}

export function timeAtZ(d, z) {
  for (const s of d.segs) {
    const t = s.t0 + (z - s.z) / s.vz;
    if (t <= s.t1 + 1e-6 && t >= s.t0 - 1e-6) return t;
  }
  const s = d.segs[d.segs.length - 1];
  return s.t0 + (z - s.z) / s.vz;
}

/** How far a release lands from its target. meterErr is 0 for a perfect release. */
export function releaseError(bowler, meterErr, rng, scale = 1) {
  const loose = (1 - bowler.bowl / 100);
  const sx = (0.05 + 0.16 * loose + 0.9 * meterErr) * scale;
  const sz = (0.16 + 0.55 * loose + 3.2 * meterErr) * scale;
  return { x: rng.gauss() * sx, z: rng.gauss() * sz };
}
