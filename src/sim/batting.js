import { PITCH } from './constants.js';
import { clamp, lerp, RAD, wrapDeg } from './util.js';
import { stepBall } from './ball.js';

export const SWING_LEAD = 0.13;       // press to impact, in seconds
// Seconds either side of the ideal moment, before difficulty and the batter's skill scale them.
// Only a Perfect lofted hit is strong enough to clear the rope.
export const TIMING = { perfect: 0.036, good: 0.076, ok: 0.112, edge: 0.155 };

/**
 * Friendly is forgiving: a wide window, an aim assist, a guide to the right direction and loose bowling.
 * Street asks for good timing against proper variations. Floodlit wants perfect timing every ball.
 * window: timing window. assist: how far a shot is pulled towards the right direction.
 * catch: how much better or worse the computer's fielders hold catches off you.
 * aiBat: how loose the computer's batting is. aiBowl: how far its deliveries stray.
 * pace and move: speed and late movement of the computer's bowling. adapt: how quickly bowlers read you.
 * vary: how often they reach for a variation. ringLead: seconds of warning the timing ring gives.
 */
export const DIFFICULTY = {
  easy: { name: 'Friendly', blurb: 'Wide timing window, aim assist and a direction guide. Loose bowling.', window: 1.5, catch: -0.16, assist: 0.5, aiBat: 1.3, aiBowl: 1.6, pace: 0.9, move: 0.7, adapt: 0.3, vary: 0.15, landing: true, wedge: true, ringLead: 9 },
  medium: { name: 'Street', blurb: 'Yorkers, bouncers and slower balls. Good timing gets fours; sixes need perfect.', window: 1.0, catch: 0, assist: 0.12, aiBat: 1.0, aiBowl: 1, pace: 1, move: 1, adapt: 0.7, vary: 0.45, landing: true, wedge: false, ringLead: 9 },
  hard: { name: 'Floodlit', blurb: 'Quick, late movement and bowlers who read you. Only perfect timing survives.', window: 0.76, catch: 0.05, assist: 0, aiBat: 0.85, aiBowl: 0.72, pace: 1.07, move: 1.25, adapt: 1, vary: 0.7, landing: false, wedge: false, ringLead: 0.34 },
};

/** Best direction for a ball, in degrees seen by a right-hander (+ is off side). */
export function idealAngle(d, hand) {
  const bx = d.atBat.x * hand, len = PITCH.hitZ - d.bounceZ;
  let a = clamp(bx * 95, -80, 80);
  if (len > 4.8) a = (bx >= -0.02 ? 1 : -1) * Math.max(70, Math.abs(a));
  else if (len < 2) a *= 0.6;
  return a;
}

/** 1 when the shot suits the ball, down to 0 when it is played across it. */
export function suitability(d, hand, angleBat) {
  const diff = Math.abs(wrapDeg(angleBat - idealAngle(d, hand)));
  return 1 - clamp((diff - 48) / 105, 0, 1);
}

export function reachable(d, hand) {
  const bx = d.atBat.x * hand;
  return bx > -0.85 && bx < 1.25 && d.atBat.y < 2.1;
}

/** Metres from the striker to the rope along a world direction. */
export function ropeDistance(dirDeg, radius, x0 = 0) {
  const a = dirDeg * RAD, dx = Math.sin(a), dz = -Math.cos(a);
  const b = x0 * dx + PITCH.hitZ * dz, c = x0 * x0 + PITCH.hitZ * PITCH.hitZ - radius * radius;
  return -b + Math.sqrt(Math.max(0, b * b - c));
}

/** How far a ball carries in still air before its first bounce. */
export function carryOf(speed, elevDeg, cond = {}, y0 = 0.6) {
  const e = elevDeg * RAD, c = { drag: cond.drag ?? 0.012, wind: { x: 0, z: 0 }, roll: 2.5, turfBounce: 0.46 };
  const b = { x: 0, y: y0, z: 0, vx: 0, vy: speed * Math.sin(e), vz: -speed * Math.cos(e), bounces: 0, rolling: false };
  for (let t = 0; t < 8 && !b.bounces; t += 1 / 60) stepBall(b, 1 / 60, c);
  return Math.hypot(b.x, b.z);
}

/** Launch speed that carries `dist` metres at `elevDeg`. */
export function speedFor(dist, elevDeg, cond, y0) {
  let lo = 3, hi = 60;
  for (let i = 0; i < 13; i++) { const mid = (lo + hi) / 2; if (carryOf(mid, elevDeg, cond, y0) < dist) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/**
 * How well a length can be hit in the air. The half-volley is the one to launch; a yorker is
 * almost impossible to get under; a good length is risky; a short ball can be pulled on a bouncy pitch.
 */
export function loftLength(d, cond = {}, premed = false) {
  const len = PITCH.hitZ - d.bounceZ;
  // A batter who saw this ball coming steps out and turns it into a half-volley.
  const l = len < 0.15 ? 1 : len < 0.95 ? 0.55 : len < 2.3 ? 1.03 : len < 3.6 ? 0.86 : len < 4.8 ? 0.92 : (cond.bounce ?? 0.55) > 0.62 ? 1 : 0.94;
  return premed ? Math.max(l, 0.98) : l;
}
/** A yorker: right at the toes, the hardest ball to score off. A full toss is not one. */
export const isYorker = (d) => { const len = PITCH.hitZ - d.bounceZ; return len >= 0.15 && len < 0.95; };

/** Bat-relative direction to one of twelve 30-degree slices of the ground. */
export const sectorOf = (dirBat) => Math.floor((wrapDeg(dirBat) + 180) / 30) % 12;

/**
 * Bat meets ball.
 * timing: seconds early (-) or late (+). angle: world degrees the batter aimed, or null for no aim,
 * which means straight back down the ground. read: 0 to 0.45, how well the bowlers have read this
 * shot from the batter's earlier ones. pressure: sixes already hit this over.
 */
export function resolveContact({ d, timing, angle, kind, batter, rng, windowScale = 1, cond = {}, assist = 0, read = 0, pressure = 0, premed = false, keepDown = 1 }) {
  const hand = batter.hand === 'L' ? -1 : 1;
  const skill = batter.bat / 100, power = batter.power / 100;
  // Late movement, a poor view and a slow pitch all make a ball harder to time.
  const view = (cond.time ?? 1) / (1 + d.movement * 0.35);
  const w = windowScale * view * lerp(0.82, 1.16, skill) * (kind === 'block' ? 1.4 : 1) * (1 - read * 0.45);
  const adt = Math.abs(timing) / w;
  const label = adt < TIMING.perfect ? 'Perfect' : adt < TIMING.good ? 'Good' : timing < 0 ? 'Early' : 'Late';

  if (!reachable(d, hand)) return { contact: 'miss', label: 'Out of reach', timing };
  if (adt > TIMING.edge) return { contact: 'miss', label, timing };

  const ideal = idealAngle(d, hand);
  // Direction is the batter's call. No aim at all means straight back past the bowler.
  let aimBat = angle == null ? 0 : wrapDeg(angle * hand);
  if (assist && Math.abs(wrapDeg(aimBat - ideal)) < 80) aimBat = wrapDeg(aimBat + wrapDeg(ideal - aimBat) * assist);
  const suit = suitability(d, hand, aimBat);
  const edgy = (cond.edge ?? 1) * (1 + d.movement * 0.8);

  if (kind === 'block') {
    // A block is a shot, not a force field. Good timing keeps it down; a
    // half-hearted poke can pop up, edge, or miss altogether.
    const bq = adt < TIMING.perfect ? 1 : adt < TIMING.good ? 0.76 : 0.45;
    if (adt > TIMING.ok * 1.02) return rng.chance(0.52) ? edge(d, rng, hand, label, timing) : { contact: 'miss', label, timing };
    if (adt > TIMING.good && rng.chance(0.34)) return rng.chance(0.55) ? edge(d, rng, hand, label, timing) : { contact: 'miss', label, timing };
    if (suit < 0.3 && rng.chance(0.3)) return edge(d, rng, hand, 'Wrong line', timing);
    const pop = adt > TIMING.perfect ? rng.chance(0.34) : rng.chance(0.1);
    const dir = (clamp(ideal, -40, 40) + rng.gauss() * 12) * hand;
    return shot(d, dir, pop ? rng.range(3.6, 6.2) : rng.range(2.2, 4.4), pop ? rng.range(8, 25) : rng.range(-7, 2),
      { contact: 'block', label: pop ? 'Popped up' : 'Blocked', timing, quality: bq, suit, dirBat: dir * hand });
  }

  const tq = adt < TIMING.perfect ? 1 : adt < TIMING.good ? lerp(0.9, 0.72, (adt - TIMING.perfect) / (TIMING.good - TIMING.perfect))
    : adt < TIMING.ok ? lerp(0.72, 0.5, (adt - TIMING.good) / (TIMING.ok - TIMING.good)) : 0.34;
  const lift = kind === 'loft' ? loftLength(d, cond, premed) : 1;

  if (adt > TIMING.ok) return rng.chance(kind === 'loft' ? 0.45 : 0.5) ? edge(d, rng, hand, label, timing) : { contact: 'miss', label, timing };
  if (suit < 0.25 && rng.chance(kind === 'loft' ? 0.26 : 0.32)) return edge(d, rng, hand, 'Wrong line', timing);
  // Seam, bounce and turn find the edge of a bat that is not quite on time.
  if (rng.chance((adt < TIMING.perfect ? 0.012 : adt < TIMING.good ? 0.065 : 0.13) * edgy * (kind === 'loft' ? 1.25 : 1))) return edge(d, rng, hand, 'Edged', timing);

  // Mistimed balls squirt: early goes to leg, late goes to off.
  const drift = clamp(timing / w / TIMING.ok, -1, 1) * 24;
  const q = tq * lerp(0.64, 1, suit) * (1 - read * 0.3);
  const spread = kind === 'loft' ? 2 + 10 * (1 - tq) : 3 + 15 * (1 - q);
  const dirBat = wrapDeg(aimBat + drift + rng.gauss() * spread);
  const dirWorld = dirBat * hand;
  const behind = Math.abs(dirBat) > 115 ? (kind === 'loft' ? 0.84 : 0.72) : 1;
  const tag = suit < 0.45 ? 'Across the line' : lift < 0.8 ? 'Too full to lift' : label;
  const y0 = Math.max(0.15, d.atBat.y);

  if (kind === 'loft') {
    // How far a perfect hit off this ball would carry, in metres.
    const full = lerp(40, 58, power) * lerp(0.7, 1, suit) * lift * (cond.carry ?? 1) * behind
      * (1 - read * 0.55) * (1 - pressure * 0.06) * (1 + rng.gauss() * 0.05);
    let dist, elev;
    if (adt < TIMING.perfect) { dist = full; elev = 31 + rng.gauss() * 2.5; }
    else if (adt < TIMING.good) {
      // Good, not perfect: into the deep, where it can be caught or run away for four.
      const f = (adt - TIMING.perfect) / (TIMING.good - TIMING.perfect);
      dist = Math.min(full * lerp(0.62, 0.47, f), ropeDistance(dirWorld, cond.radius ?? 38, d.atBat.x) * 0.95);
      elev = 36 + f * 8 + rng.gauss() * 4;
    } else {
      const f = (adt - TIMING.good) / (TIMING.ok - TIMING.good);
      dist = full * lerp(0.45, 0.28, f); elev = 44 + f * 12 + rng.gauss() * 6;
    }
    elev = clamp(elev, 18, 64);
    return shot(d, dirWorld, speedFor(Math.max(4, dist), elev, cond, y0), elev, { contact: 'hit', label: tag, timing, quality: q, suit, dirBat, carry: dist });
  }
  const speed = (8 + 16 * q) * lerp(0.92, 1.08, power) * behind * Math.sqrt(cond.carry ?? 1);
  const elev = rng.range(-5, 4) + Math.abs(rng.gauss()) * (1 - q) * 21 * keepDown;
  return shot(d, dirWorld, speed, clamp(elev, -12, 74), { contact: 'hit', label: tag, timing, quality: q, suit, dirBat });
}

function edge(d, rng, hand, label, timing) {
  const side = rng.chance(0.68) ? 1 : -1;
  return shot(d, side * hand * rng.range(138, 176), d.speed * rng.range(0.42, 0.72), rng.range(2, 30),
    { contact: 'edge', label: label === 'Wrong line' ? label : 'Edged', timing, quality: 0.1, suit: 0, dirBat: side * 160 });
}

function shot(d, dirDeg, speed, elevDeg, info) {
  const a = dirDeg * RAD, e = elevDeg * RAD, h = speed * Math.cos(e);
  return {
    ...info, dir: dirDeg, speed, elev: elevDeg,
    ball: {
      x: d.atBat.x, y: Math.max(0.15, d.atBat.y), z: PITCH.hitZ,
      vx: Math.sin(a) * h, vy: speed * Math.sin(e), vz: -Math.cos(a) * h, bounces: 0, rolling: false,
    },
  };
}
