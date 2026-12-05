import { Rng } from './util.js';
import { wicketsFor } from './constants.js';
import { VENUES, PITCHES, WEATHERS } from './conditions.js';

// The daily challenge: the same chase or defence for everybody on the same day.
// Everything here uses whole-number maths from a seeded generator, so every browser
// arrives at the same target.

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const hashText = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Challenge number, counting from the first one on 1 December 2026. */
export const dayNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 11, 1)) / 864e5) + 1; };

export function dailyChallenge(key, teams) {
  const rng = new Rng(hashText('lantern-daily:' + key));
  const pool = teams.filter((t) => t.group !== 'secret');
  const you = pool[rng.int(pool.length)];
  let them = pool[rng.int(pool.length)];
  while (them.id === you.id) them = pool[rng.int(pool.length)];
  const overs = [2, 3, 3, 4, 5][rng.int(5)];
  const venues = Object.keys(VENUES), venue = venues[rng.int(venues.length)];
  const pitch = rng.chance(0.5) ? VENUES[venue].pitch : Object.keys(PITCHES)[rng.int(4)];
  const weather = Object.keys(WEATHERS)[rng.int(4)];
  const kind = rng.chance(0.5) ? 'chase' : 'defend';
  // About nine an over on Street, nudged by the pitch, the weather and the ground.
  const lean = { concrete: 1.5, dusty: -1, matting: 0, damp: -1.8 }[pitch] + { clear: 0, dew: 0.8, breeze: 0.6, haze: -0.8 }[weather] + { chowk: 0.6, harbour: 0, railway: -0.6 }[venue];
  const runs = Math.max(overs * 5, Math.round((9 + lean + rng.range(-1.2, 2.2)) * overs));
  const wkts = rng.int(wicketsFor(overs));
  return { key, number: dayNumber(key), seed: hashText('match:' + key), you: you.id, them: them.id, overs, venue, pitch, weather, kind, runs, wkts, difficulty: 'medium' };
}

/** Plain words for a challenge: "Chase 41 off 3 overs" or "Defend 37 in 3 overs". */
export function dailyTitle(ch) {
  return ch.kind === 'chase' ? `Chase ${ch.runs + 1} off ${ch.overs} over${ch.overs > 1 ? 's' : ''}` : `Defend ${ch.runs} in ${ch.overs} over${ch.overs > 1 ? 's' : ''}`;
}

/** Days in a row, up to today, with a win. */
export function dailyStreak(results, today = dayKey()) {
  let n = 0;
  const d = new Date(today + 'T12:00:00');
  if (!results[today]?.won) d.setDate(d.getDate() - 1);
  while (results[dayKey(d)]?.won) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
