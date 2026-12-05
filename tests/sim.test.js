import test from 'node:test';
import assert from 'node:assert/strict';
import { Rng } from '../src/sim/util.js';
import { TEAMS, teamRating } from '../src/data/teams.js';
import { Match, simulate, runRate, requiredRate } from '../src/sim/match.js';
import { makeConditions, VENUES, PITCHES, WEATHERS } from '../src/sim/conditions.js';
import { buildDelivery, posAt, timeAtZ, deliveriesFor, DELIVERIES } from '../src/sim/delivery.js';
import { resolveContact, idealAngle, SWING_LEAD, TIMING, ropeDistance, sectorOf } from '../src/sim/batting.js';
import { wicketsFor } from '../src/sim/constants.js';
import { nightForm } from '../src/sim/autoplay.js';
import { planBowling, familiarity } from '../src/sim/ai.js';
import { dailyChallenge, dailyStreak } from '../src/sim/daily.js';
import { GOLDEN } from '../src/sim/constants.js';
import { predict } from '../src/sim/ball.js';
import { newCup, finishRound, userTie, roundNames } from '../src/sim/cup.js';
import { PITCH, DT } from '../src/sim/constants.js';
import { recordMatch } from '../src/store.js';
import { checkMatch } from '../src/sim/awards.js';

const cond = (o = {}) => makeConditions({ rng: new Rng(3), ...o });
const allPlayers = TEAMS.flatMap((t) => t.players);
const bowler = allPlayers.find((p) => p.style === 'fast');
const spinner = allPlayers.find((p) => p.style === 'leg');
const ball = (o = {}) => buildDelivery({ bowler, typeId: 'stock', target: { x: 0.1, z: 3.5 }, cond: cond(), rng: new Rng(1), hand: 1, ...o });

test('every side has eight players, a full squad and at least five bowlers', () => {
  assert.equal(TEAMS.length, 34);
  assert.deepEqual([...new Set(TEAMS.map((t) => t.group))].sort(), ['club', 'legends', 'secret', 'world']);
  for (const t of TEAMS) {
    assert.equal(t.players.length, 8, t.name);
    if (t.group === 'secret') assert.equal(t.squad.length, 8, `${t.name} squad`);
    else assert.ok(t.squad.length >= 15 && t.squad.length <= 20, `${t.name} squad`);
    assert.ok(t.players.filter((p) => p.style).length >= 5, t.name);
    const names = new Set();
    for (const p of t.players) { assert.ok(!names.has(p.name), p.name); names.add(p.name); }
    for (const v of Object.values(teamRating(t))) assert.ok(v > 40 && v < 100);
  }
  assert.equal(new Set(TEAMS.map((t) => t.id)).size, TEAMS.length);
});

test('a delivery lands where it was aimed and is continuous through the bounce', () => {
  for (const typeId of Object.keys(DELIVERIES)) {
    const d = ball({ typeId, bowler: DELIVERIES[typeId].kind === 'spin' ? spinner : bowler });
    const p = posAt(d, d.bounceT);
    assert.ok(Math.abs(p.x - 0.1) < 0.01 && Math.abs(p.z - 3.5) < 0.01, typeId);
    const a = posAt(d, d.bounceT - 1e-4), b = posAt(d, d.bounceT + 1e-4);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.02, typeId);
    assert.ok(Math.abs(posAt(d, timeAtZ(d, PITCH.hitZ)).z - PITCH.hitZ) < 1e-6);
  }
});

test('turn goes the right way: off spin into a right-hander, leg spin away', () => {
  const off = allPlayers.find((p) => p.style === 'off' && p.arm === 'R');
  const leg = allPlayers.find((p) => p.style === 'leg' && p.arm === 'R');
  const mk = (b) => buildDelivery({ bowler: b, typeId: 'break', target: { x: 0, z: 3 }, cond: cond({ pitch: 'concrete' }), rng: new Rng(9), hand: 1 });
  assert.ok(mk(off).turn < 0); assert.ok(mk(leg).turn > 0);
});

test('better timing hits the ball harder; a mile off misses', () => {
  const avg = (timing) => { let s = 0; for (let i = 0; i < 200; i++) { const d = ball(); const c = resolveContact({ d, timing, angle: idealAngle(d, 1), kind: 'loft', batter: TEAMS[0].players[0], rng: new Rng(i + 1) }); s += c.speed || 0; } return s / 200; };
  assert.ok(avg(0) > avg(0.1)); assert.ok(avg(0.1) > avg(0.17));
  assert.equal(resolveContact({ d: ball(), timing: 0.4, angle: 0, kind: 'ground', batter: TEAMS[0].players[0], rng: new Rng(2) }).contact, 'miss');
});

test('playing across the line is worse than playing with it', () => {
  const q = (angle) => { let s = 0; for (let i = 0; i < 150; i++) s += resolveContact({ d: ball({ target: { x: 0.45, z: 3.5 } }), timing: 0, angle, kind: 'ground', batter: TEAMS[0].players[0], rng: new Rng(i + 1) }).quality || 0; return s / 150; };
  assert.ok(q(40) > q(-120) + 0.2);
});

test('early swings go to leg and late swings to off, for both hands', () => {
  for (const hand of ['R', 'L']) {
    const m = hand === 'L' ? -1 : 1;
    const dir = (timing) => { let s = 0; for (let i = 0; i < 200; i++) s += resolveContact({ d: ball({ hand: m, target: { x: 0, z: 3.5 } }), timing, angle: 0, kind: 'ground', batter: { ...TEAMS[0].players[0], hand }, rng: new Rng(i + 1) }).dir * m || 0; return s / 200; };
    assert.ok(dir(-0.08) < dir(0) && dir(0) < dir(0.08), hand);
  }
});

test('a stopped ball keeps its place in the prediction, so fielders can reach it', () => {
  const path = predict({ x: 0, y: 0.2, z: 7, vx: 1, vy: 0, vz: -1, bounces: 0, rolling: false }, cond());
  assert.ok(path[path.length - 1].t > 8.9);
});

test('scores always add up', () => {
  for (let s = 1; s <= 24; s++) {
    const venue = Object.keys(VENUES)[s % 3], pitch = Object.keys(PITCHES)[s % 4], weather = Object.keys(WEATHERS)[s % 4];
    const m = simulate({ teams: [TEAMS[s % TEAMS.length], TEAMS[(s + 3) % TEAMS.length]], overs: [2, 5, 8][s % 3], difficulty: ['easy', 'medium', 'hard'][s % 3], seed: s * 101, cond: cond({ venue, pitch, weather }) });
    assert.equal(m.phase, 'done');
    for (const [k, inn] of m.innings.entries()) {
      const bat = Object.values(inn.bats).reduce((a, b) => a + b.runs, 0);
      const bowl = Object.values(inn.bowl).reduce((a, b) => a + b.runs, 0);
      assert.equal(bat + inn.extras, inn.runs, 'batting + extras');
      assert.equal(bowl, inn.runs, 'runs conceded');
      assert.equal(Object.values(inn.bowl).reduce((a, b) => a + b.balls, 0), inn.balls);
      assert.equal(Object.values(inn.bats).filter((b) => b.out).length, inn.wkts);
      assert.equal(inn.fow.length, inn.wkts);
      assert.ok(inn.balls <= m.totalBalls && inn.wkts <= 7);
      const legal = inn.log.filter((c) => !/Wd|Nb/.test(c)).length;
      assert.equal(legal, inn.balls, 'one log entry per legal ball');
      for (const b of Object.values(inn.bowl)) assert.ok(b.balls <= m.maxOvers() * 6 + 6);
      const i = m.innings[k]; assert.ok(i.wkts === m.allOut || i.balls === m.totalBalls || i.runs >= m.target);
    }
    const [a, b] = m.innings;
    if (b.runs > a.runs) assert.equal(m.result.winner, b.bat); else if (a.runs > b.runs) assert.equal(m.result.winner, a.bat); else assert.equal(m.result.winner, null);
  }
});

test('the same seed plays the same match', () => {
  const run = () => simulate({ teams: [TEAMS[0], TEAMS[1]], overs: 3, seed: 77, cond: cond() }).innings.map((i) => i.log.join(' ')).join('|');
  assert.equal(run(), run());
});

test('scoring stays in a sensible range', () => {
  let runs = 0, balls = 0, wkts = 0;
  for (let s = 1; s <= 30; s++) { const m = simulate({ teams: [TEAMS[s % TEAMS.length], TEAMS[(s + 5) % TEAMS.length]], overs: 5, seed: s * 17, cond: cond() }); for (const i of m.innings) { runs += i.runs; balls += i.balls; wkts += i.wkts; } }
  const rpo = runs / balls * 6, perWkt = balls / wkts;
  assert.ok(rpo > 7.5 && rpo < 13.5, `run rate ${rpo.toFixed(1)}`);
  assert.ok(perWkt > 5 && perWkt < 12, `balls per wicket ${perWkt.toFixed(1)}`);
});

// Drive a match the way a person would.
function play(m, { bat, bowl }, limit = 3e6) {
  const seen = [];
  for (let n = 0; n < limit && m.phase !== 'done'; n++) {
    if (m.phase === 'inningsbreak') m.startSecond();
    if (m.phase === 'overbreak') m.chooseBowler(m.suggested);
    if (m.userBowling()) bowl?.(m);
    if (m.userBatting()) bat?.(m);
    m.tick(DT);
    for (const e of m.drain()) seen.push(e);
  }
  return seen;
}
const aim = (m) => idealAngle(m.delivery, m.hand()) * m.hand();
const goodBat = (m) => { if (m.phase === 'flight' && !m.swingReq && m.ballT >= m.delivery.hitT - SWING_LEAD) m.swing('ground', aim(m)); };
const goodBowl = (m) => { if (m.phase === 'ready' && m.phaseT > 0.1) m.startRunup(); if (m.phase === 'runup' && m.meter() >= 0.9) m.release(); };

test('a person can play a whole match, with both timing skills rewarded', () => {
  const user = (b) => { let r = 0; for (let s = 1; s <= 8; s++) { const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 0, seed: s * 5, cond: cond() }); m.startInnings(0); play(m, { bat: b, bowl: goodBowl }); assert.equal(m.phase, 'done'); r += m.innings[0].runs; } return r; };
  const well = user(goodBat), badly = user((m) => { if (m.phase === 'flight' && !m.swingReq && m.ballT >= m.delivery.hitT - SWING_LEAD - 0.11) m.swing('ground', aim(m)); });
  assert.ok(well > badly, `${well} v ${badly}`);
});

test('releasing in the red is a no-ball, and the next ball is free', () => {
  const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 1, seed: 4, cond: cond() });
  m.startInnings(0); m.chooseBowler(m.suggested); m.startRunup();
  while (m.phase === 'runup') m.tick(DT);
  assert.ok(m.noball);
  while (m.phase !== 'ready') m.tick(DT);
  assert.equal(m.freeHit, true); assert.equal(m.inn.balls, 0); assert.ok(m.inn.extras >= 1);
});

test('aunty’s balcony is out, a lantern is eight, and the rule can be turned off', () => {
  const launch = (deg, speed, elev, rules = {}) => {
    const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 0, seed: 4, cond: cond(), rules });
    m.startInnings(0);
    while (m.phase !== 'flight') m.tick(DT);
    const a = deg * Math.PI / 180, e = elev * Math.PI / 180, h = speed * Math.cos(e);
    m.swingReq = { kind: 'loft' }; m.contact = { contact: 'hit', quality: 1, label: 'Perfect' };
    m.startPlay({ contact: 'hit', quality: 1, label: 'Perfect', ball: { x: 0, y: 0.6, z: 7.1, vx: Math.sin(a) * h, vy: speed * Math.sin(e), vz: -Math.cos(a) * h, bounces: 0, rolling: false } });
    for (const f of m.fielders) f.x = f.z = 500; // nobody in the way
    while (m.phase === 'play') m.tick(DT);
    return m.outcome;
  };
  const find = (test, rules) => { for (let d = -180; d < 180; d += 1) for (const s of [26, 29, 32]) for (const e of [22, 28, 35, 45]) { const o = launch(d, s, e, rules); if (test(o)) return o; } return null; };
  assert.ok(find((o) => o.out === 'aunty'));
  assert.equal(find((o) => o.lantern).runs, 8);
  let outs = 0; for (let d = -75; d < -25; d += 2) if (launch(d, 29, 28, { aunty: false }).out === 'aunty') outs++;
  assert.equal(outs, 0);
});

test('running: a called run scores, and sending back does not', () => {
  const go = (back) => {
    const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 0, seed: 4, cond: cond(), autoRun: false });
    m.startInnings(0);
    while (m.phase !== 'flight') m.tick(DT);
    m.swingReq = { kind: 'ground' }; m.contact = { contact: 'hit', quality: 1 };
    m.startPlay({ contact: 'hit', ball: { x: 0, y: 0.1, z: 7, vx: 6, vy: 0, vz: -4, bounces: 1, rolling: true } });
    for (const f of m.fielders) { f.x = 30; f.z = 30; f.goal = null; }
    const before = m.strikerIdx;
    assert.ok(m.callRun());
    if (back) { for (let i = 0; i < 40; i++) m.tick(DT); assert.ok(m.sendBack()); }
    while (m.phase === 'play') m.tick(DT);
    return { o: m.outcome, changed: m.strikerIdx !== before };
  };
  const a = go(false); assert.equal(a.o.out, undefined); assert.equal(a.o.runs, 1); assert.ok(a.changed);
  const b = go(true); assert.equal(b.o.runs, 0); assert.ok(!b.changed);
});

test('bowlers never bowl two overs in a row or past their limit', () => {
  for (let s = 1; s < 10; s++) {
    const m = new Match({ teams: [TEAMS[2], TEAMS[6]], overs: 10, seed: s, cond: cond(), fast: true });
    m.startInnings(0);
    const overs = [];
    while (m.phase !== 'done') { if (m.phase === 'inningsbreak') break; m.tick(DT); for (const e of m.drain()) if (e.type === 'ready' && m.inn.over.length === 0) overs.push(m.bowlerIdx); }
    const clean = overs.filter((b, i) => i === 0 || b !== overs[i - 1]);
    assert.equal(clean.length, overs.length);
    for (const b of Object.values(m.inn.bowl)) assert.ok(b.balls <= 18);
  }
});

test('the cup always ends with one champion, whether the user wins or loses', () => {
  for (const win of [true, false]) {
    const cup = newCup({ teams: TEAMS, user: 'ind', overs: 2, difficulty: 'medium', seed: 12 });
    assert.equal(new Set(cup.rounds[0].flatMap((t) => [t.a, t.b])).size, 8);
    let n = 0;
    while (!cup.champion && n++ < 5) { const t = userTie(cup), other = t.a === 'ind' ? t.b : t.a; finishRound(cup, TEAMS, { winner: win ? 'ind' : other, score: ['1/0', '0/7'] }); }
    assert.equal(cup.rounds.length, 3);
    assert.ok(cup.rounds.flat().every((t) => t.winner));
    assert.equal(cup.champion === 'ind', win);
    assert.deepEqual(JSON.parse(JSON.stringify(cup)), cup);
  }
});

test('a finished match writes almanac notes and honours once', () => {
  const store = { almanac: {}, achievements: {}, unlocked: {}, venues: {} };
  const m = simulate({ teams: [TEAMS[0], TEAMS[1]], overs: 2, seed: 42, cond: cond() });
  m.user = 0;
  const first = checkMatch(store, m);
  assert.ok(first.achievements.includes('first-match'));
  assert.equal(first.notes.length, 2);
  assert.ok(store.almanac[TEAMS[0].id] && store.almanac[TEAMS[1].id]);
  assert.ok(store.venues[m.cond.venueId]);
  const again = checkMatch(store, m);
  assert.equal(again.achievements.length, 0);
  assert.equal(again.notes.length, 0);
  assert.equal(Object.keys(store.almanac).length, 2);
});

test('a four-side cup runs two rounds and still crowns one champion', () => {
  const user = TEAMS[3].id;
  const cup = newCup({ teams: TEAMS.slice(0, 3), user, overs: 2, difficulty: 'medium', seed: 9 });
  assert.equal(cup.size, 4);
  assert.deepEqual(roundNames(cup), ['Semi-final', 'Final']);
  let n = 0;
  while (!cup.champion && n++ < 3) { const t = userTie(cup), other = t.a === user ? t.b : t.a; finishRound(cup, TEAMS, { winner: user, score: ['2/0', '1/1'] }); }
  assert.equal(cup.rounds.length, 2);
  assert.ok(cup.rounds.flat().every((t) => t.winner));
  assert.equal(cup.champion, user);
});

test('records keep the best figures', () => {
  const r = { played: 0, won: 0, lost: 0, tied: 0, runs: 0, wickets: 0, sixes: 0, fours: 0, lanterns: 0, aunty: 0, longest: 0, cups: 0, topScore: null, bestBowl: null, topTotal: null };
  for (let s = 1; s < 6; s++) { const m = simulate({ teams: [TEAMS[0], TEAMS[1]], overs: 5, seed: s, cond: cond() }); m.user = 0; recordMatch(r, m); }
  assert.equal(r.played, 5); assert.equal(r.won + r.lost + r.tied, 5);
  assert.ok(r.topTotal.runs > 0 && r.topScore.runs > 0);
});

test('every bowling style has five or six balls to choose from', () => {
  for (const s of ['fast', 'medium', 'off', 'leg']) assert.ok([5, 6].includes(deliveriesFor(s).length));
});

test('run rates read correctly', () => {
  assert.equal(runRate(30, 18), 10);
  assert.equal(runRate(0, 0), 0);
  assert.equal(requiredRate(20, 12), 10);
  assert.equal(requiredRate(-3, 6), 0);
});

test('partnerships and maidens add up', () => {
  let maidens = 0;
  for (let s = 1; s <= 24; s++) {
    const m = simulate({ teams: [TEAMS[s % TEAMS.length], TEAMS[(s + 2) % TEAMS.length]], overs: 8, seed: s * 31, cond: cond() });
    for (const inn of m.innings) {
      assert.ok(inn.partnerships.length >= 1, 'at least one partnership');
      assert.equal(inn.partnerships.reduce((a, p) => a + p.runs, 0), inn.runs, 'partnership runs');
      assert.equal(inn.partnerships.reduce((a, p) => a + p.balls, 0), inn.balls, 'partnership balls');
      assert.equal(inn.partnerships.reduce((a, p) => a + p.aRuns + p.bRuns, 0), Object.values(inn.bats).reduce((a, b) => a + b.runs, 0), 'batter runs inside partnerships');
      for (const p of inn.partnerships) assert.ok(p.runs >= 0 && p.balls >= 0);
      for (const b of Object.values(inn.bowl)) {
        assert.ok(b.maidens >= 0 && b.maidens <= Math.floor(b.balls / 6), 'maidens fit in an over count');
        maidens += b.maidens;
      }
    }
  }
  assert.ok(maidens > 0, 'somebody bowled a maiden in 24 matches');
});

// ---- balance and the newer rules -----------------------------------------------------------------
const batter = { ...allPlayers.find((p) => p.power >= 85 && p.bat >= 80), hand: 'R' };
const halfVolley = () => ball({ target: { x: 0.05, z: 5.4 } });

test('only a perfect loft clears the rope; a good one lands inside it', () => {
  const c = cond({ venue: 'chowk', pitch: 'concrete' });
  let perfectSix = 0, goodSix = 0;
  for (let s = 0; s < 40; s++) {
    const d = halfVolley(), angle = idealAngle(d, 1);
    const go = (t) => resolveContact({ d, timing: t, angle, kind: 'loft', batter, rng: new Rng(s + 1), cond: c });
    const p = go(0.005), g = go(TIMING.good * 0.9);
    if (p.contact === 'hit' && p.carry > ropeDistance(p.dir, c.radius, d.atBat.x)) perfectSix++;
    if (g.contact === 'hit' && g.carry > ropeDistance(g.dir, c.radius, d.atBat.x)) goodSix++;
  }
  assert.ok(perfectSix >= 30, `perfect sixes ${perfectSix}/40`);
  assert.equal(goodSix, 0);
});

test('a shot with no aim goes straight back past the bowler', () => {
  const d = ball({ target: { x: 0.5, z: 3.6 } });
  let sum = 0;
  for (let s = 0; s < 30; s++) { const r = resolveContact({ d, timing: 0, angle: null, kind: 'ground', batter, rng: new Rng(s + 3) }); if (r.contact === 'hit') sum += Math.abs(r.dir); }
  assert.ok(sum / 30 < 25, `mean angle ${sum / 30}`);
});

test('short games have fewer wickets', () => {
  assert.equal(wicketsFor(1), 2); assert.equal(wicketsFor(2), 5); assert.equal(wicketsFor(5), 6); assert.equal(wicketsFor(10), 7);
  assert.equal(new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, cond: cond() }).allOut, 5);
  assert.equal(new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, cond: cond(), wickets: 999 }).allOut, 999);
});

test('bowlers read a batter who keeps hitting one place, and move the field', () => {
  const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 5, user: 0, seed: 9, difficulty: 'hard', cond: cond() });
  m.startInnings(0);
  const leg = sectorOf(-60);
  m.inn.read.sec[leg] = 3;
  assert.ok(m.readOf(-60 * m.hand(), 'loft') > 0.3);
  assert.equal(m.readOf(60 * m.hand(), 'loft'), 0);
  let wide = 0, sweeps = 0;
  for (let i = 0; i < 60; i++) { const p = planBowling(m); if (p.target.x * m.hand() > 0.35) wide++; if (p.sweep != null) sweeps++; }
  assert.ok(wide > 25, `wide of off ${wide}/60`);
  assert.ok(sweeps > 50);
});

test('a lantern breaks once; the same lantern cannot be hit again that innings', () => {
  const c = cond(), l = c.lanterns[0];
  const dx = l.x, dz = l.z - PITCH.hitZ, a = Math.atan2(dx, -dz);
  const hits = (broken) => {
    let n = 0;
    for (const sp of [24, 26, 28, 30, 32, 34]) for (const el of [14, 17, 20, 23, 26, 30]) {
      const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 0, seed: 4, cond: c });
      m.startInnings(0); if (broken) m.inn.broken.push(l.id);
      while (m.phase !== 'flight') m.tick(DT);
      const e = el * Math.PI / 180, hz = sp * Math.cos(e);
      m.swingReq = { kind: 'loft' }; m.contact = { contact: 'hit', quality: 1, label: 'Perfect' };
      m.startPlay({ contact: 'hit', quality: 1, label: 'Perfect', ball: { x: 0, y: 0.6, z: PITCH.hitZ, vx: Math.sin(a) * hz, vy: sp * Math.sin(e), vz: -Math.cos(a) * hz, bounces: 0, rolling: false } });
      for (const f of m.fielders) f.x = f.z = 500;
      while (m.phase === 'play') m.tick(DT);
      if (m.outcome.lantern) { n++; assert.ok(m.inn.broken.includes(l.id)); }
    }
    return n;
  };
  assert.ok(hits(false) > 0, 'the lantern can be hit while it hangs');
  assert.equal(hits(true), 0);
});

test('autoplay bowls the overs asked for and keeps the books straight', () => {
  const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 5, user: 0, seed: 21, cond: cond() });
  m.startInnings(1);
  const events = m.autoplay(2);
  assert.ok(events.some((e) => e.type === 'dead'));
  assert.ok(m.inn.balls === 12 || m.inn.wkts === m.allOut);
  assert.equal(m.phase, 'overbreak');
  assert.equal(m.userBowling(), true);
  const bat = Object.values(m.inn.bats).reduce((a, b) => a + b.runs, 0);
  assert.equal(bat + m.inn.extras, m.inn.runs);
  m.autoplay(10);
  assert.equal(m.phase, 'inningsbreak');
});

test('autoplayed chases are close to a coin flip', () => {
  let wins = 0, n = 0;
  for (let s = 1; s <= 14; s++) {
    const m = new Match({ teams: [TEAMS[s % 20], TEAMS[(s + 7) % 20]], overs: 2, user: 0, seed: s, cond: cond({ venue: 'harbour' }), fast: true });
    m.startInnings(0);
    while (m.phase !== 'inningsbreak') { if (m.phase === 'overbreak') m.chooseBowler(m.suggested); goodBat(m); m.tick(DT); m.drain(); }
    m.startSecond();
    m.autoplay(2, nightForm(m, new Rng(s * 13)));
    n++; if (m.innings[1].runs >= m.target) wins++;
  }
  assert.ok(wins >= 3 && wins <= 11, `chases won ${wins}/${n}`);
});

test('pitches play differently: concrete scores more than damp earth', () => {
  const runs = (pitch) => { let r = 0; for (let s = 1; s <= 10; s++) for (const i of simulate({ teams: [TEAMS[s], TEAMS[s + 9]], overs: 5, seed: s * 7, cond: cond({ venue: 'harbour', pitch }) }).innings) r += i.runs; return r; };
  const hard = runs('concrete'), slow = runs('damp');
  assert.ok(hard > slow * 1.2, `concrete ${hard} v damp ${slow}`);
});

test('batting autoplay plays the user’s overs and hands back control', () => {
  const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 5, user: 0, seed: 31, cond: cond() });
  m.startInnings(0);
  m.autoplay(2);
  assert.ok(m.inn.balls === 12 || m.inn.wkts === m.allOut);
  assert.equal(m.userBatting(), true);
  assert.ok(['ready', 'runup'].includes(m.phase) || m.phase === 'inningsbreak');
  assert.equal(m.form, 1);
});

test('the same ball twice is remembered, and punished', () => {
  const run = (repeat) => {
    let runs = 0, balls = 0;
    for (let s = 1; s <= 10; s++) {
      const m = new Match({ teams: [TEAMS[s], TEAMS[s + 5]], overs: 3, user: 0, seed: s * 3, cond: cond(), difficulty: 'medium' });
      m.startInnings(1);
      const r = new Rng(s);
      while (m.phase !== 'inningsbreak') {
        if (m.phase === 'overbreak') m.chooseBowler(m.suggested);
        if (m.phase === 'ready') { const t = deliveriesFor(m.bowler.style); m.aimDelivery(repeat ? { type: t[0].id, x: 0.1 * m.hand(), z: 3.8 } : { type: r.pick(t).id, x: r.range(-0.2, 0.4) * m.hand(), z: r.pick([1, 3.5, 4.2, 6.4]) }); if (m.phaseT > 0.1) m.startRunup(); }
        if (m.phase === 'runup' && m.meter() >= 0.9) m.release();
        m.tick(DT); m.drain();
      }
      runs += m.innings[0].runs; balls += m.innings[0].balls;
    }
    return runs / balls * 6;
  };
  const same = run(true), varied = run(false);
  assert.ok(same > varied * 1.2, `same ball ${same.toFixed(1)} an over v varied ${varied.toFixed(1)}`);
});

test('one golden lantern a match: worth ten, and it stays down', () => {
  const c = cond(), m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 0, seed: 8, cond: c });
  assert.ok(m.goldenId != null && Math.abs(c.lanterns.find((l) => l.id === m.goldenId).deg) <= 50);
  m.startInnings(0);
  const l = c.lanterns.find((q) => q.id === m.goldenId);
  const a = Math.atan2(l.x, -(l.z - PITCH.hitZ));
  let got = null;
  for (const sp of [26, 28, 30, 32, 34]) for (const el of [16, 20, 24, 28]) {
    if (got) break;
    const t = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 0, seed: 8, cond: c });
    t.startInnings(0);
    while (t.phase !== 'flight') t.tick(DT);
    const e = el * Math.PI / 180, hz = sp * Math.cos(e);
    t.swingReq = { kind: 'loft' }; t.contact = { contact: 'hit', quality: 1, label: 'Perfect' };
    t.startPlay({ contact: 'hit', quality: 1, label: 'Perfect', ball: { x: 0, y: 0.6, z: PITCH.hitZ, vx: Math.sin(a) * hz, vy: sp * Math.sin(e), vz: -Math.cos(a) * hz, bounces: 0, rolling: false } });
    for (const f of t.fielders) f.x = f.z = 500;
    while (t.phase === 'play') t.tick(DT);
    if (t.outcome.golden) got = t;
  }
  assert.ok(got, 'the golden lantern can be hit');
  assert.equal(got.outcome.runs, 6 + GOLDEN.bonus);
  assert.equal(got.goldenDone, true);
  got.innings[0].balls = got.totalBalls; while (got.phase !== 'inningsbreak') got.tick(DT);
  got.startSecond();
  assert.ok(got.inn.broken.includes(got.goldenId));
});

test('the daily challenge is the same for everybody, and its first innings adds up', () => {
  const a = dailyChallenge('2026-12-04', TEAMS), b = dailyChallenge('2026-12-04', TEAMS), c = dailyChallenge('2026-12-05', TEAMS);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  for (const key of ['2026-12-04', '2026-12-05', '2027-03-09']) {
    const ch = dailyChallenge(key, TEAMS);
    const teams = [TEAMS.find((t) => t.id === ch.you), TEAMS.find((t) => t.id === ch.them)];
    const m = new Match({ teams, overs: ch.overs, user: 0, seed: ch.seed, cond: makeConditions({ venue: ch.venue, pitch: ch.pitch, weather: ch.weather, rng: new Rng(ch.seed) }) });
    m.startInnings(ch.kind === 'chase' ? 1 : 0);
    m.scriptInnings(ch.runs, ch.wkts, new Rng(ch.seed ^ 77));
    const i = m.innings[0];
    assert.equal(i.runs, ch.runs); assert.equal(i.wkts, Math.min(ch.wkts, m.allOut - 1));
    assert.equal(Object.values(i.bats).reduce((s, q) => s + q.runs, 0), i.runs);
    assert.equal(Object.values(i.bowl).reduce((s, q) => s + q.runs, 0), i.runs);
    assert.equal(m.target, ch.runs + 1); assert.equal(m.phase, 'inningsbreak');
  }
  assert.equal(dailyStreak({ '2026-12-02': { won: true }, '2026-12-03': { won: true }, '2026-12-04': { won: true } }, '2026-12-04'), 3);
  assert.equal(dailyStreak({ '2026-12-02': { won: true }, '2026-12-03': { won: true } }, '2026-12-04'), 2);
  assert.equal(dailyStreak({ '2026-12-01': { won: true }, '2026-12-03': { won: false } }, '2026-12-04'), 0);
});

test('autoplay finishes even when a replay hold was left on', () => {
  const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 0, cond: cond(), seed: 5 });
  m.startInnings(0);
  m.holdDead = true;                       // as if a highlight had been asked for and never played
  const events = m.autoplay(2);
  assert.equal(m.phase, 'inningsbreak');
  assert.ok(events.filter((e) => e.type === 'dead').length >= 12);
  assert.equal(m.fast, false);             // autoplay hands the match back as it found it
  assert.equal(m.autoUntil, null);
});

test('a held dead ball waits for its replay in play, but never in fast play', () => {
  const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 2, user: 0, cond: cond(), seed: 8 });
  m.startInnings(0);                       // the user bats and leaves the ball, so the computer bowls on its own
  for (let n = 0; n < 60 / DT && m.phase !== 'dead'; n++) m.tick(DT);
  assert.equal(m.phase, 'dead');
  m.holdDead = true;
  for (let n = 0; n < 10 / DT; n++) m.tick(DT);
  assert.equal(m.phase, 'dead');
  m.fast = true; m.tick(DT);
  assert.notEqual(m.phase, 'dead');
});

test('overthrows are rare and dropped catches are the exception', () => {
  let balls = 0, overthrows = 0, drops = 0, caught = 0;
  for (let s = 1; s <= 24; s++) {
    const m = new Match({ teams: [TEAMS[s % 20], TEAMS[(s + 7) % 20]], overs: 5, user: null, fast: true, seed: s, cond: makeConditions({ venue: ['chowk', 'harbour', 'railway'][s % 3], rng: new Rng(s) }) });
    m.startInnings(0);
    for (let n = 0; n < 4e6 && m.phase !== 'done'; n++) {
      if (m.phase === 'inningsbreak') m.startSecond();
      m.tick(DT);
      for (const e of m.drain()) { if (e.type === 'overthrow') overthrows++; if (e.type === 'drop') drops++; if (e.type === 'dead' && e.out === 'caught') caught++; }
    }
    balls += m.innings.reduce((a, i) => a + i.balls, 0);
  }
  const overs = balls / 6;
  assert.ok(overthrows / overs < 0.2, `overthrows per over ${(overthrows / overs).toFixed(2)}`);
  const dropRate = drops / (drops + caught);
  assert.ok(dropRate > 0.08 && dropRate < 0.35, `drop rate ${dropRate.toFixed(2)}`);
});

test('autoplay can take the ball from the user in the middle of their bowling', () => {
  const m = new Match({ teams: [TEAMS[0], TEAMS[1]], overs: 3, user: 0, cond: cond(), seed: 12 });
  m.startInnings(1);                       // the computer bats, the user bowls
  m.chooseBowler(m.suggested);
  assert.equal(m.phase, 'ready');
  assert.equal(m.plan, null);              // the user was about to choose the ball
  const events = m.autoplay(1);
  assert.ok(events.filter((e) => e.type === 'dead').length >= 6);
  assert.equal(m.inn.balls, 6);
});
