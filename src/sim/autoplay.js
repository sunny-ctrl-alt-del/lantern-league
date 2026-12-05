import { Match } from './match.js';
import { DT } from './constants.js';
import { Rng, clamp } from './util.js';

/** Play the rest of an innings from a clean slate, quickly, and return what it scores. */
function trial(m, form, seed) {
  const inn = m.inn, balls = m.ballsLeft(), wkts = m.allOut - inn.wkts;
  const t = new Match({ teams: m.teams, overs: Math.max(1, Math.ceil(balls / 6)), cond: m.cond, difficulty: m.difficulty, seed, wickets: Math.max(1, wkts), fast: true, rules: m.rules });
  t.startInnings(inn.bat);
  t.totalBalls = balls;
  if (m.target) t.target = m.target - inn.runs;
  t.form = form;
  for (let n = 0; n < 2e6 && t.phase !== 'inningsbreak' && t.phase !== 'done'; n++) { t.tick(DT); t.events.length = 0; }
  return t.inn.runs;
}

/**
 * How well the batting side plays while the computer bowls for the user: 1 is a normal night.
 * Chasing, it is set so that, before luck, the chase is a coin flip; then a wide dose of luck
 * makes it a great night or a terrible one. The team ratings, pitch, weather, wickets in hand
 * and the rate needed all count, because the trial innings are played under them.
 */
export function nightForm(m, rng = new Rng(Math.random() * 2 ** 32), { luck: lucky = true } = {}) {
  const luck = lucky ? Math.exp(rng.gauss() * 0.3) : 1;
  if (!m.target || m.innIndex === 0) return lucky ? clamp(Math.exp(rng.gauss() * 0.42), 0.5, 2.6) : 1;
  const need = m.target - m.inn.runs;
  if (need <= 0 || m.ballsLeft() <= 0) return 1;
  // Fewer trials for long innings, so the button still answers in well under a second.
  const long = m.ballsLeft() > 36;
  const seeds = Array.from({ length: long ? 6 : 8 }, () => rng.int(2 ** 31));
  // A side never plays so badly that it loses a chase of a handful, or so well that it chases anything.
  let lo = Math.log(0.5), hi = Math.log(3);
  for (let i = 0; i < (long ? 5 : 6); i++) {
    const mid = (lo + hi) / 2, f = Math.exp(mid);
    const wins = seeds.filter((s) => trial(m, f, s) >= need).length;
    if (wins < seeds.length / 2) lo = mid; else hi = mid;
  }
  return clamp(Math.exp((lo + hi) / 2) * luck, 0.45, 3.2);
}

/**
 * When the computer chases the user's total, it leans a little towards a close finish: a huge
 * total lifts its batting, a small one dulls it. Only a little, so a big score can still be
 * defended and a poor one can still be knocked off with overs to spare.
 */
export function chaseForm(m, rng) {
  if (!m.target || m.innIndex !== 1) return 1;
  return 1 + (nightForm(m, rng, { luck: false }) - 1) * 0.4;
}
