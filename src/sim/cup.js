import { simulate } from './match.js';
import { makeConditions, VENUES, PITCHES, WEATHERS } from './conditions.js';
import { Rng } from './util.js';

export const ROUND_NAMES = ['Quarter-final', 'Semi-final', 'Final'];
const MAX_TEAMS = 8;

export const cupSize = (n) => n >= MAX_TEAMS ? MAX_TEAMS : n >= 4 ? 4 : 2;
export const cupRoundCount = (cup) => cup.size ? Math.log2(cup.size) : Math.max(ROUND_NAMES.length, cup.rounds.length);
export const roundNames = (cup) => ROUND_NAMES.slice(ROUND_NAMES.length - cupRoundCount(cup));

/** A knockout bracket. Everything in it is plain data, so it can be saved. */
export function newCup({ teams, user, overs, difficulty, seed = Date.now() }) {
  const rng = new Rng(seed);
  const pool = [...new Set(teams.map((t) => t.id))].filter((id) => id !== user);
  const size = cupSize(pool.length + 1);
  shuffle(pool, rng);
  // You are seeded in; the rest of the field is drawn from the chosen circuit.
  const ids = [user, ...pool.slice(0, size - 1)];
  shuffle(ids, rng);
  const tie = (a, b) => ({ a, b, winner: null, score: null });
  const round = [];
  for (let i = 0; i < ids.length; i += 2) round.push(tie(ids[i], ids[i + 1]));
  return { user, overs, difficulty, seed, size, entrants: ids, round: 0, rounds: [round], out: false, champion: null };
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i--) { const j = rng.int(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}

export const userTie = (cup) => cup.rounds[cup.round]?.find((t) => t.a === cup.user || t.b === cup.user);

/** Each round has its own ground and weather, fixed by the cup's seed. */
export function roundConditions(cup) {
  const rng = new Rng(cup.seed + cup.round * 977), venues = Object.keys(VENUES);
  const venue = venues[(cup.seed + cup.round) % venues.length];
  const pitch = rng.chance(0.65) ? VENUES[venue].pitch : rng.pick(Object.keys(PITCHES));
  const final = cup.round === cupRoundCount(cup) - 1;
  const weather = final ? 'clear' : rng.pick(Object.keys(WEATHERS));
  return { venue, pitch, weather };
}

export const scoreText = (i) => `${i.runs}/${i.wkts}`;

/** Record the user's result, play the other ties, and draw the next round. */
export function finishRound(cup, teams, { winner, score }) {
  const byId = (id) => teams.find((t) => t.id === id);
  const mine = userTie(cup);
  cup.rounds[cup.round].forEach((t, i) => {
    if (t === mine) { t.winner = winner; t.score = score; return; }
    if (t.winner) return;
    const m = simulate({ teams: [byId(t.a), byId(t.b)], overs: cup.overs, seed: cup.seed + cup.round * 100 + i * 7, cond: makeConditions({ ...roundConditions(cup), rng: new Rng(cup.seed + i) }) });
    const w = m.result.winner ?? (cup.seed + i) % 2;
    t.winner = w === 0 ? t.a : t.b;
    const of = (n) => m.innings.find((q) => q.bat === n);
    t.score = [scoreText(of(0)), scoreText(of(1))];
  });
  const next = cup.rounds[cup.round].map((t) => t.winner);
  if (winner !== cup.user) cup.out = true;
  if (next.length === 1) { cup.champion = next[0]; return cup; }
  const round = [];
  for (let i = 0; i < next.length; i += 2) round.push({ a: next[i], b: next[i + 1], winner: null, score: null });
  cup.rounds.push(round); cup.round++;
  // Once the user is out, play the rest so the cup still has a champion.
  if (cup.out) while (!cup.champion) {
    const r = cup.rounds[cup.round];
    r.forEach((t, i) => {
      const m = simulate({ teams: [byId(t.a), byId(t.b)], overs: cup.overs, seed: cup.seed + cup.round * 100 + i * 7, cond: makeConditions({ ...roundConditions(cup), rng: new Rng(cup.seed + i) }) });
      t.winner = (m.result.winner ?? 0) === 0 ? t.a : t.b;
      t.score = [0, 1].map((n) => scoreText(m.innings.find((q) => q.bat === n)));
    });
    const w = r.map((t) => t.winner);
    if (w.length === 1) { cup.champion = w[0]; break; }
    cup.rounds.push([{ a: w[0], b: w[1], winner: null, score: null }]); cup.round++;
  }
  return cup;
}
