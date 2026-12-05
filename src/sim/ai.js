import { PITCH, fieldAngle } from './constants.js';
import { clamp, lerp, wrapDeg } from './util.js';
import { deliveriesFor, isSpin } from './delivery.js';
import { idealAngle, reachable, suitability, SWING_LEAD, DIFFICULTY, isYorker } from './batting.js';
import { AUNTY } from './conditions.js';

/** How hard the batting side should be swinging: 0 careful, 1 all out. */
export function aggression(m) {
  const inn = m.inn, left = m.ballsLeft(), wktsLeft = m.allOut - inn.wkts;
  let a = 0.42 + 0.35 * (1 - left / m.totalBalls);
  if (m.target) {
    const need = m.target - inn.runs, rr = need / Math.max(1, left);
    a = clamp(0.1 + rr * 0.36, 0.12, 1);
  }
  a *= lerp(0.6, 1.08, clamp(wktsLeft / m.allOut, 0, 1));
  if (m.overs <= 2) a += 0.18;
  return clamp(a, 0.08, 1);
}

const band = (z) => z < 1.5 ? 0 : z < 3 ? 1 : z < 4.8 ? 2 : z < 6 ? 3 : 4;
export const lengthBand = band;

/** The slice of ground the batting side keeps scoring in, if the bowlers have noticed one. */
export function hottest(read) {
  if (!read) return null;
  let best = null;
  read.sec.forEach((w, i) => {
    const v = w + 0.5 * (read.sec[(i + 11) % 12] + read.sec[(i + 1) % 12]);
    if (!best || v > best.w) best = { w: v, i, deg: i * 30 - 165 };
  });
  return best && best.w > 0.9 ? best : null;
}

/**
 * The bowler's plan for the next ball. Bowlers read the batter: the slice of ground they keep
 * hitting gets starved, a ball that just went for a boundary is not served up again, and a
 * batter who is swinging at everything sees yorkers, bouncers and slower balls.
 */
export function planBowling(m) {
  const { rng } = m, b = m.bowler, hand = m.hand(), types = deliveriesFor(b.style);
  const diff = DIFFICULTY[m.difficulty], vsUser = m.userBatting();
  const smart = vsUser ? diff.adapt : 0.55, vary = vsUser ? diff.vary : 0.4;
  const ag = aggression(m), spin = isSpin(b.style);
  const slog = m.slog > 0.55;
  const death = slog || m.ballsLeft() <= m.totalBalls * 0.25;
  const hurt = m.inn.overRuns >= 10 || m.inn.over.some((c) => c === '6' || c === '8');
  const hot = hottest(m.inn.read);
  const pick = (id) => types.find((t) => t.id === id) || types[0];
  const field = slog || ag > 0.68 || hurt ? (rng.chance(0.5) ? 'spread' : 'straight') : m.inn.balls < m.totalBalls * 0.25 ? 'attack' : 'balanced';

  const draft = () => {
    let type = rng.chance(1 - vary) ? types[0] : rng.pick(types);
    // Swing balls are the exception, not the rule.
    if (type.swing && rng.chance(0.55)) type = types[0];
    if ((death || hurt) && !spin && rng.chance(vary * (hurt ? 1 : 0.7))) type = pick('slower');
    let z;
    const r = rng.next();
    if (smart < 0.4) {
      // A friendly bowler lands most of them in the slot.
      z = r < 0.55 ? rng.range(3, 5.4) : r < 0.75 ? rng.range(5.4, 7.2) : r < 0.9 ? rng.range(1.2, 3) : rng.range(-0.5, 1.2);
    } else if (slog || hurt) z = r < 0.12 + 0.42 * smart ? rng.range(6.2, 7.1) : r < 0.8 ? rng.range(2.8, 4.6) : rng.range(-0.8, 1);
    else if (death) z = r < 0.5 ? rng.range(6, 7) : r < 0.75 ? rng.range(2.8, 4.6) : rng.range(-0.5, 1.5);
    else if (spin) z = r < 0.7 ? rng.range(3.2, 4.6) : r < 0.85 ? rng.range(2, 3.2) : rng.range(4.6, 5.6);
    // Mostly a good length, which is hard to hit in the air; the odd yorker, bouncer or loose half-volley.
    else z = r < 0.52 ? rng.range(3.4, 4.8) : r < 0.68 ? rng.range(2.2, 3.4) : r < 0.82 ? rng.range(0, 1.9) : r < 0.93 ? rng.range(6, 6.9) : rng.range(4.8, 5.9);
    let x = (rng.chance(0.42) ? rng.range(-0.14, 0.14) : rng.range(-0.22, 0.42)) * hand;

    // Starve the batter's favourite slice of ground.
    if (hot && rng.chance(smart * clamp(hot.w / 1.6, 0, 1))) {
      if (hot.deg < -25) { x = rng.range(0.42, 0.72) * hand; z = rng.chance(0.5) ? rng.range(5.6, 6.9) : rng.range(2.8, 4.2); }
      else if (hot.deg > 25) { x = rng.range(-0.18, 0.04) * hand; z = rng.chance(0.55) ? rng.range(5.8, 7) : rng.range(-0.6, 1.2); }
      else if (rng.chance(0.5)) { z = rng.range(-0.8, 1); x = rng.range(-0.1, 0.3) * hand; }
      else { z = rng.range(6.2, 7); x = rng.range(0.5, 0.7) * hand; }
      if (rng.chance(vary)) type = spin ? rng.pick(types) : rng.chance(0.5) ? pick('slower') : rng.pick(types);
    }
    if (spin && type.turn) {
      const way = (b.style === 'off' ? -1 : 1) * (b.arm === 'L' ? -1 : 1);
      x -= type.turn * way * lerp(0.95, 2.05, b.bowl / 100) * m.cond.spin * (PITCH.hitZ - z) / 12.5 * 0.75;
    }
    return { type: type.id, target: { x: clamp(x, -1.05, 1.05), z }, field, sweep: hot && hot.w > 1.1 && smart >= 0.4 ? hot.deg : null };
  };
  // Never serve up again, soon after, the ball that just went to the rope.
  const repeats = (p) => smart >= 0.4 && m.inn.read.hit.some((q) => m.inn.balls - q.ball < 9 && q.type === p.type
    && q.zb === band(p.target.z) && Math.abs(q.xb - Math.round(p.target.x * hand * 3)) <= 1);
  let plan = draft();
  for (let i = 0; i < 5 && repeats(plan); i++) plan = draft();
  return plan;
}

/** Pick the next bowler: the best one available, with spinners on turners and seamers on quick pitches. */
export function pickBowler(m) {
  const t = m.bowlTeam, max = m.maxOvers(), c = m.cond;
  const suits = (p) => isSpin(p.style) ? (c.spin - 1) * 22 + c.uneven * 6 : (c.pace - 0.86) * 60 + c.seam * 8 + (c.swing - 1) * 8;
  const list = t.players.map((p, i) => ({ p, i })).filter(({ p, i }) => p.style && i !== m.lastBowler && (m.inn.bowl[i]?.balls || 0) < max * 6);
  if (!list.length) {
    const any = t.players.map((p, i) => ({ p, i })).filter(({ p, i }) => p.style && i !== m.lastBowler);
    return (any[0] || { i: 0 }).i;
  }
  for (const o of list) o.score = o.p.bowl + suits(o.p) + m.rng.gauss() * 4;
  list.sort((a, b) => b.score - a.score);
  return list[0].i;
}

/** How many of the user's last six balls looked like this one: same type, length and line. */
export function familiarity(m, d) {
  const hand = m.hand(), zb = band(d.bounceZ), xb = Math.round(d.bounceX * hand * 3);
  return Math.min(3, (m.inn.seen || []).filter((q) => m.inn.balls - q.ball <= 6 && q.ball < m.inn.balls + 1 && q !== m.inn.seen.at(-1)
    && q.type === d.typeId && Math.abs(q.zb - zb) <= (zb >= 3 ? 1 : 0) && Math.abs(q.xb - xb) <= 1).length);
}

/** The batter decides at release. Returns null to leave the ball alone. */
export function planShot(m, d) {
  const { rng } = m, bat = m.striker, hand = m.hand(), diff = DIFFICULTY[m.difficulty];
  if (!reachable(d, hand) || d.atBat.x * hand > 1.05) return null;
  const ag = aggression(m), ideal = idealAngle(d, hand);
  const free = m.freeHit, power = bat.power / 100, form = m.form || 1;
  const wicketBall = d.hitsStumps && Math.abs(PITCH.hitZ - d.bounceZ) < 1.6;
  if (!free && !d.hitsStumps && ag < 0.3 && rng.chance(0.2)) return null;

  // Against the user's bowling the batter remembers what it has just seen: the same ball again
  // gets picked early and hit hard, and anything over-pitched is there to be driven.
  const fam = m.userBowling() ? familiarity(m, d) : 0;
  const len = PITCH.hitZ - d.bounceZ, yorker = isYorker(d), slot = len < 2.3 && !yorker;
  let pLoft = clamp(ag * 0.56 * lerp(0.6, 1.25, power) * clamp(form, 0.75, 1.3) - (wicketBall ? 0.25 : 0), 0.02, 0.92);
  if (yorker && fam < 2) pLoft *= 0.35;
  if (m.userBowling() && slot) pLoft = Math.max(pLoft, 0.5);
  if (fam) pLoft = Math.max(pLoft, clamp(0.42 + 0.2 * fam, 0, 0.88));
  if (free) pLoft = 0.9;
  const pBlock = free ? 0 : clamp((wicketBall ? 0.26 : 0.09) * (1.15 - ag), 0, 0.45);
  const roll = rng.next();
  const kind = roll < pBlock ? 'block' : roll < pBlock + pLoft ? 'loft' : 'ground';

  // Try a few directions near the natural one and pick the biggest gap.
  let best = null;
  for (let i = 0; i < 6; i++) {
    const aBat = ideal + rng.gauss() * 30;
    const world = wrapDeg(aBat * hand);
    let gap = 180;
    for (const f of m.fielders) gap = Math.min(gap, Math.abs(wrapDeg(fieldAngle(f.x, f.z) - world)));
    let score = Math.min(gap, 40) / 40 + suitability(d, hand, aBat) * 1.2 + rng.range(0, 0.3);
    if (kind === 'loft' && m.rules.aunty && Math.abs(wrapDeg(world - m.cond.venue.aunty)) < AUNTY.halfAngle + 9) score -= 1.1;
    if (!best || score > best.score) best = { score, world };
  }
  const spread = (0.104 - 0.06 * (bat.bat / 100)) * diff.aiBat / form / (1 + 0.75 * fam + (m.userBowling() && slot ? 0.25 : 0))
    * (1 + d.movement * 0.9 + (wicketBall ? 0.18 : 0) + (kind === 'loft' ? 0.16 : 0) + (d.typeId === 'slower' || d.typeId === 'floater' ? 0.16 : 0));
  const timing = rng.gauss() * spread + (d.typeId === 'slower' && fam === 0 ? -0.02 : 0);
  // With a repeat, the batter goes for the ideal line rather than a gap.
  const angle = fam >= 1 ? ideal * hand : best.world;
  // Against the user, a batter who is not quite on it checks the big shot and keeps it on the ground.
  let shot = kind;
  if (shot === 'loft' && m.userBowling() && !free && Math.abs(timing) > 0.045 && rng.chance(0.6)) shot = 'ground';
  return { kind: shot, angle, pressAt: d.hitT - SWING_LEAD + timing, premed: fam >= 2 };
}
