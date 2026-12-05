import { DT, BALL_R, PITCH, SIDE, BALLS_PER_OVER, LANTERN_BONUS, GOLDEN, fieldAngle, wicketsFor } from './constants.js';
import { clamp, lerp, Rng, wrapDeg } from './util.js';
import { AUNTY, makeConditions } from './conditions.js';
import { stepBall, predict } from './ball.js';
import { buildDelivery, posAt, releaseError, runupTime, DELIVERIES, deliveriesFor, isSpin, LENGTH_MIN, LENGTH_MAX, LINE_MAX, speedKph } from './delivery.js';
import { resolveContact, SWING_LEAD, DIFFICULTY, sectorOf } from './batting.js';
import { placeField } from './field.js';
import * as ai from './ai.js';

const RUN_LEN = PITCH.creaseZ + 0.15;
/** The computer's own timing window; its timing errors come from ai.planShot. */
export const AI_WINDOW = 1.05;
const END_PAUSE = 1.7;
/** Of the catches that are missed, the share that are visibly dropped; the rest are only stopped. */
export const DROP_SHARE = 0.4;
/** A throw that reaches somebody at the stumps is gathered this often; the rest are fumbled. */
const OVERTHROW_FUMBLE_SAFE = 0.975;

/** Runs per over. */
export const runRate = (runs, balls) => balls > 0 ? runs / balls * 6 : 0;
/** Runs per over needed to reach a target. */
export const requiredRate = (need, balls) => balls > 0 ? Math.max(0, need) / balls * 6 : 0;

const newInnings = (bat) => ({
  bat, runs: 0, wkts: 0, balls: 0, extras: 0, wides: 0, noballs: 0, lanterns: 0,
  order: [], bats: {}, bowl: {}, log: [], shots: [], worm: [0], fow: [], over: [],
  partnerships: [], partner: null, overRuns: 0,
  // What the bowlers have learned about where this side likes to hit, and which balls went to the rope.
  read: { sec: Array(12).fill(0), hit: [] }, broken: [],
});

/**
 * A whole match, with no graphics in it. The renderer reads positions from here and drains
 * `events`. Anything a person can do is one of: chooseBowler, setField, aimDelivery, startRunup,
 * release, swing, callRun, sendBack, tapCatch.
 */
export class Match {
  constructor({ teams, overs = 5, cond, difficulty = 'medium', user = null, seed, rules = {}, autoRun = true, wickets, fast = false }) {
    this.rng = new Rng(seed ?? (Math.random() * 2 ** 32));
    this.teams = teams; this.overs = overs; this.difficulty = DIFFICULTY[difficulty] ? difficulty : 'medium'; this.user = user;
    this.cond = cond || makeConditions({ rng: this.rng });
    this.rules = { aunty: true, lanterns: true, ...rules };
    this.autoRun = autoRun; this.allOut = wickets ?? wicketsFor(overs); this.fast = fast;
    this.form = 1; this.autoUntil = null; this.wallHook = null; this.overPerfects = 0;
    // One golden lantern a match, hung where big hits often go. Once it is down it stays down.
    const likely = this.cond.lanterns.filter((l) => Math.abs(l.deg) <= 50);
    this.goldenId = this.rules.lanterns && likely.length ? this.rng.pick(likely).id : null; this.goldenDone = false;
    this.totalBalls = overs * BALLS_PER_OVER;
    this.innings = []; this.innIndex = -1; this.target = null; this.result = null;
    this.events = []; this.phase = 'pre'; this.time = 0; this.acc = 0; this.fieldId = 'balanced';
    this.ball = { x: 0, y: 1, z: -8, state: 'held', vx: 0, vy: 0, vz: 0, bounces: 0, rolling: false };
    this.perfects = 0; this.perfectStreak = 0; this.bestPerfectStreak = 0;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }

  get inn() { return this.innings[this.innIndex]; }
  get batTeam() { return this.teams[this.inn.bat]; }
  get bowlTeam() { return this.teams[1 - this.inn.bat]; }
  get striker() { return this.batTeam.players[this.strikerIdx]; }
  get nonStriker() { return this.batTeam.players[this.nonStrikerIdx]; }
  get bowler() { return this.bowlTeam.players[this.bowlerIdx]; }
  armSide() { return this.bowler.arm === 'L' ? -1 : 1; }
  hand() { return this.striker.hand === 'L' ? -1 : 1; }
  ballsLeft() { return this.totalBalls - this.inn.balls; }
  maxOvers() { return Math.max(1, Math.ceil(this.overs / 4)); }
  userBatting() { return this.user != null && this.inn?.bat === this.user && this.autoUntil == null; }
  /** The user's side is batting, whether or not the computer is batting for them. */
  userInnings() { return this.user != null && this.inn?.bat === this.user; }
  userBowling() { return this.user != null && this.inn && this.inn.bat !== this.user && this.autoUntil == null; }
  /** The user's side is in the field, whether or not the computer is bowling for them. */
  userFielding() { return this.user != null && this.inn && this.inn.bat !== this.user; }

  startInnings(bat) {
    this.innings.push(newInnings(bat)); this.innIndex++;
    const inn = this.inn;
    inn.order = [0, 1]; inn.bats = { 0: bat0(), 1: bat0() };
    if (this.goldenDone) inn.broken.push(this.goldenId);
    this.strikerIdx = 0; this.nonStrikerIdx = 1; this.nextBat = 2;
    this.beginPartnership();
    this.bowlerIdx = null; this.lastBowler = null; this.freeHit = false; this.slog = 0.3; this.form = 1;
    this.emit('innings', { index: this.innIndex });
    this.beginOver();
  }

  /** Start tracking the pair that is in the middle. */
  beginPartnership() {
    const inn = this.inn;
    inn.partner = {
      a: this.strikerIdx, b: this.nonStrikerIdx, runs: 0, balls: 0,
      startA: inn.bats[this.strikerIdx]?.runs || 0,
      startB: inn.bats[this.nonStrikerIdx]?.runs || 0,
    };
  }

  /** Close the current partnership. `wkt` is the wicket number, or null at the end of an innings. */
  finishPartnership(wkt = null) {
    const inn = this.inn, p = inn.partner;
    if (!p) return null;
    const entry = {
      runs: p.runs, balls: p.balls, a: p.a, b: p.b, wkt,
      aRuns: (inn.bats[p.a]?.runs || 0) - p.startA,
      bRuns: (inn.bats[p.b]?.runs || 0) - p.startB,
    };
    inn.partnerships.push(entry);
    inn.partner = null;
    return entry;
  }

  beginOver() {
    this.inn.over = [];
    this.inn.overRuns = 0; this.overPerfects = 0;
    this.phase = 'overbreak'; this.phaseT = 0;
    if (this.autoUntil != null && this.inn.balls >= this.autoUntil) this.autoUntil = null;
    this.suggested = ai.pickBowler(this);
    this.bowlerIdx = this.suggested;       // so the field can be drawn before the choice is made
    this.resetFor();
    this.emit('overstart', { over: Math.floor(this.inn.balls / 6) });
    if (!this.userBowling()) this.chooseBowler(this.suggested);
  }

  bowlerOptions() {
    const max = this.maxOvers() * 6;
    const list = this.bowlTeam.players.map((p, i) => ({ p, i, balls: this.inn.bowl[i]?.balls || 0, runs: this.inn.bowl[i]?.runs || 0, wkts: this.inn.bowl[i]?.wkts || 0 }))
      .filter((o) => o.p.style);
    for (const o of list) o.ok = o.i !== this.lastBowler && o.balls < max;
    if (!list.some((o) => o.ok)) for (const o of list) o.ok = o.i !== this.lastBowler;
    return list;
  }

  chooseBowler(i) {
    this.bowlerIdx = i;
    this.inn.bowl[i] ??= { balls: 0, runs: 0, wkts: 0, dots: 0, wides: 0, noballs: 0, maidens: 0 };
    this.ready();
  }

  ready() {
    this.phase = 'ready'; this.phaseT = 0;
    this.resetFor();
    const types = deliveriesFor(this.bowler.style);
    if (!types.some((t) => t.id === this.aim?.type)) this.aim = { type: types[0].id, x: 0.12 * this.hand(), z: 3.6 };
    this.plan = this.userBowling() ? null : ai.planBowling(this);
    if (this.plan) {
      this.setField(this.plan.field, this.plan.sweep);
      if (this.plan.sweep != null && this.userBatting() && this.inn.balls - (this.inn.lastSweep ?? -99) > 5) { this.inn.lastSweep = this.inn.balls; this.emit('adapt', { deg: this.plan.sweep }); }
    }
    const bw = this.inn.bowl[this.bowlerIdx];
    if (bw?.streak >= 2) this.emit('hattrickball', { name: this.bowler.name });
    this.emit('ready');
  }

  resetFor() {
    this.delivery = null; this.contact = null; this.swingReq = null; this.aiShot = null;
    this.ballT = 0; this.playT = 0; this.outcome = null; this.catchTap = null; this.catchChance = null;
    this.runsThis = 0; this.deadT = 0; this.throwing = null; this.holder = null; this.ballStumps = null;
    this.ball = { x: 0.4, y: 1.1, z: -17, state: 'bowler', vx: 0, vy: 0, vz: 0, bounces: 0, rolling: false };
    const hand = this.hand();
    this.runners = [
      { idx: this.strikerIdx, x: -0.5 * hand, z: PITCH.creaseZ - 0.1, side: 1, target: 1, running: false, pace: 0 },
      { idx: this.nonStrikerIdx, x: 1.5, z: -PITCH.creaseZ - 0.1, side: -1, target: -1, running: false, pace: 0 },
    ];
    this.run = null;
    this.setField(this.fieldId);
  }

  /** sweep: a bat-relative direction the bowling side wants a deep fielder in. */
  setField(id, sweep = null) {
    this.fieldId = id;
    const spots = placeField(id, this.hand(), this.cond.radius);
    if (sweep != null) {
      // Move the nearest fielder back to guard the batter's favourite slice of ground.
      const want = wrapDeg(sweep * this.hand()), a = (want + (this.rng.next() - 0.5) * 12) * Math.PI / 180;
      let best = 0, gap = 999;
      spots.forEach((s, k) => { const g = Math.abs(wrapDeg(fieldAngle(s.x, s.z) - want)); if (g < gap) { gap = g; best = k; } });
      const r = this.cond.radius * 0.88;
      spots[best] = { name: 'Sweeper', x: Math.sin(a) * r, z: -Math.cos(a) * r };
    }
    const keeper = this.keeperIdx(), spin = isSpin(this.bowler.style);
    const others = this.bowlTeam.players.map((_, i) => i).filter((i) => i !== this.bowlerIdx && i !== keeper);
    const mk = (i, x, z, role, name) => ({ idx: i, player: this.bowlTeam.players[i], x, z, hx: x, hz: z, role, name, state: 'idle', cool: 0, speed: 4.9 + this.bowlTeam.players[i].field / 100 * 1.5, vx: 0, vz: 0 });
    this.fielders = [
      mk(this.bowlerIdx, 0.75 * this.armSide(), spin ? -13 : -17.5, 'bowler', 'Bowler'),
      mk(keeper, 0.15, spin ? 11 : 13.4, 'keeper', 'Keeper'),
      ...others.slice(0, 6).map((i, k) => mk(i, spots[k].x, spots[k].z, 'field', spots[k].name)),
    ];
  }

  keeperIdx() {
    // Best pair of hands that is not bowling.
    let best = -1;
    this.bowlTeam.players.forEach((p, i) => { if (i !== this.bowlerIdx && (best < 0 || p.field > this.bowlTeam.players[best].field)) best = i; });
    return best;
  }

  // ---- controls -------------------------------------------------------------------------------
  aimDelivery({ type, x, z }) {
    if (type && DELIVERIES[type]) this.aim.type = type;
    if (x != null) this.aim.x = clamp(x, -LINE_MAX, LINE_MAX);
    if (z != null) this.aim.z = clamp(z, LENGTH_MIN, LENGTH_MAX);
  }
  startRunup() {
    if (this.phase !== 'ready') return false;
    this.phase = 'runup'; this.phaseT = 0; this.runupT = runupTime(this.bowler.style);
    this.emit('runup');
    return true;
  }
  /** 0 to 1 through the run-up. 0.9 is the perfect release; 0.975 and over is a no-ball. */
  meter() { return this.phase === 'runup' ? clamp(this.phaseT / this.runupT, 0, 1) : 0; }
  release() {
    if (this.phase !== 'runup' || !this.userBowling() || this.meter() < 0.35) return false;
    this.doRelease(this.meter());
    return true;
  }
  swing(kind, angle = null) {
    if (this.phase !== 'flight' || this.swingReq || !this.userBatting()) return false;
    this.queueSwing(kind, angle);
    return true;
  }
  queueSwing(kind, angle) {
    this.slog = this.slog * 0.78 + (kind === 'loft' ? 0.22 : 0);
    this.swingReq = { kind, angle, impactT: this.ballT + SWING_LEAD };
    this.emit('swing', { kind, angle });
  }
  callRun() {
    if (this.phase !== 'play' || this.run || this.outcome || this.runners.some((r) => r.out)) return false;
    this.run = { back: false };
    for (const r of this.runners) { r.target = -r.side; r.running = true; r.wait = 0.12; }
    this.emit('run');
    return true;
  }
  sendBack() {
    if (!this.run || this.run.back) return false;
    const p = this.progress();
    if (p > 0.55) return false;
    this.run.back = true;
    for (const r of this.runners) { r.target = r.side; r.running = true; r.wait = 0.15; }
    this.emit('back');
    return true;
  }
  progress() {
    const r = this.runners[0];
    return clamp(Math.abs(r.z - r.side * RUN_LEN) / (2 * RUN_LEN), 0, 1);
  }
  tapCatch() {
    if (!this.catchChance || this.catchTap || !this.userBowling()) return null;
    const off = Math.abs(this.playT - this.catchChance.t);
    this.catchTap = { off, good: off < 0.16 };
    this.emit('catchtap', this.catchTap);
    return this.catchTap;
  }

  // ---- clock ----------------------------------------------------------------------------------
  update(dt) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT) { this.acc -= DT; this.tick(DT); }
  }

  tick(dt) {
    this.time += dt;
    this.phaseT = (this.phaseT || 0) + dt;
    if (this.phase === 'ready' && !this.userBowling()) {
      if (this.phaseT > (this.fast ? 0 : 1.0)) this.startRunup();
    } else if (this.phase === 'runup') this.tickRunup(dt);
    else if (this.phase === 'flight') this.tickFlight(dt);
    else if (this.phase === 'play') this.tickPlay(dt);
    else if (this.phase === 'dead') {
      // A ball that reaches the scenery this tick keeps the dead ball open one tick longer, so the
      // game can still ask for its highlight. `holdDead` keeps it open while a replay plays;
      // fast play (autoplay and its trial innings) never waits for one.
      const walled = this.tickFollow(dt);
      if (this.phaseT > (this.fast ? 0 : this.pause) && !walled && (!this.holdDead || this.fast)) this.nextBall();
    }
  }

  tickRunup() {
    const b = this.fielders[0], m = this.meter(), spin = isSpin(this.bowler.style);
    b.z = lerp(spin ? -13 : -17.5, -8.3, m); b.x = lerp(0.75, 0.62, m) * this.armSide(); b.state = 'bowl';
    this.ball.x = b.x - 0.2 * this.armSide(); this.ball.z = b.z; this.ball.y = 1.2;
    if (this.userBowling()) { if (m >= 1) this.doRelease(1); }
    else if (m >= 0.9) this.doRelease(0.9);
  }

  doRelease(m) {
    const user = this.userBowling(), b = this.bowler;
    const noball = user ? m >= 0.975 : this.rng.chance(0.012 * (this.cond.grip ?? 1) ** 2);
    // When autoplay takes the ball from the user, the computer plans the delivery there and then.
    const choice = user ? { type: this.aim.type, target: { x: this.aim.x, z: this.aim.z } } : (this.plan ??= ai.planBowling(this));
    const meterErr = user ? Math.max(0, Math.abs(m - 0.9) - 0.018) : 0.015;
    const diff = DIFFICULTY[this.difficulty], atUser = this.userBatting();
    // A wet ball slips: dew makes every bowler less accurate, the user included.
    const scale = (user ? 1 : atUser ? diff.aiBowl : 1) * (this.cond.grip ?? 1);
    const err = releaseError(b, Math.min(meterErr, 0.35), this.rng, scale);
    this.delivery = buildDelivery({ bowler: b, typeId: choice.type, target: choice.target, err, cond: this.cond, rng: this.rng, hand: this.hand(), boost: atUser ? diff : null });
    this.releaseQuality = meterErr < 0.004 ? 'Perfect release' : meterErr < 0.05 ? 'Good release' : 'Loose release';
    this.noball = noball; this.phase = 'flight'; this.phaseT = 0; this.ballT = 0; this.bounced = false; this.fielders[0].z = -8.3;
    if (user) {
      // Remember what the user bowls, so the batters can punish a repeat.
      const d = this.delivery, inn = this.inn;
      (inn.seen ??= []).push({ ball: inn.balls, type: d.typeId, zb: ai.lengthBand(d.bounceZ), xb: Math.round(d.bounceX * this.hand() * 3) });
      if (inn.seen.length > 10) inn.seen.shift();
    }
    if (!this.userBatting()) this.aiShot = ai.planShot(this, this.delivery);
    this.emit('release', { kph: speedKph(this.delivery.speed), typeId: choice.type, label: DELIVERIES[choice.type].label, quality: user ? this.releaseQuality : null });
    if (noball) this.emit('noball');
  }

  /** 0 to 0.45: how well the bowlers have read a shot in this direction from the batter's earlier ones. */
  readOf(angle, kind) {
    if (kind === 'block') return 0;
    const sec = this.inn.read.sec, i = sectorOf(angle == null ? 0 : wrapDeg(angle * this.hand()));
    const w = sec[i] + 0.5 * (sec[(i + 11) % 12] + sec[(i + 1) % 12]);
    const sharp = this.userBatting() ? DIFFICULTY[this.difficulty].adapt : 0.6;
    return clamp((w - 0.8) * 0.22, 0, 0.45) * (0.5 + 0.5 * sharp);
  }

  tickFlight(dt) {
    const d = this.delivery;
    this.ballT += dt;
    if (this.aiShot && !this.swingReq && this.ballT >= this.aiShot.pressAt) this.queueSwing(this.aiShot.kind, this.aiShot.angle);
    Object.assign(this.ball, posAt(d, this.ballT), { state: 'flight' });
    if (!this.bounced && this.ballT >= d.bounceT) { this.bounced = true; this.emit('bounce', { x: d.bounceX, z: d.bounceZ, pitch: true }); }

    const s = this.swingReq;
    // The ball meets the bat at the ideal time or at the swing's, whichever the swing can still reach.
    if (s && !s.done && this.ballT >= Math.max(d.hitT, Math.min(s.impactT, d.hitT + 0.12))) {
      s.done = true;
      const user = this.userBatting(), diff = DIFFICULTY[this.difficulty];
      const read = this.readOf(s.angle, s.kind);
      if (user && read > 0.2 && this.inn.balls - (this.inn.lastRead ?? -99) > 4) { this.inn.lastRead = this.inn.balls; this.emit('read', { n: read }); }
      const c = resolveContact({
        d, timing: s.impactT - d.hitT, angle: s.angle, kind: s.kind, batter: this.striker, rng: this.rng,
        windowScale: user ? diff.window : AI_WINDOW, cond: this.cond, assist: user ? diff.assist : 0, read,
        pressure: this.inn.over.filter((q) => q === '6' || q === '8').length, premed: !user && !!this.aiShot?.premed,
        // Batting against the user, the computer keeps its drives down a little better.
        keepDown: this.userBowling() ? 0.55 : 1,
      });
      this.contact = c;
      if (c.contact === 'miss') { if (this.userBatting()) this.perfectStreak = 0; this.emit('miss', { label: c.label }); }
      else { this.startPlay(c); return; }
    }
    if (d.hitsStumps && this.ballT >= d.stumpT) {
      this.ballStumps = 1;
      this.emit('stumps', { end: 1 });
      if (this.noball || this.freeHit) { this.emit('saved'); this.deadBall(0, {}); } else this.deadBall(0, { out: 'bowled' });
      return;
    }
    if (this.ball.z >= this.fielders[1].z - 0.3) {
      const k = this.fielders[1];
      k.x = lerp(k.x, this.ball.x, 1); k.state = 'catch';
      this.emit('keeper');
      const bx = d.atBat.x * this.hand();
      const wide = !this.contact && !this.noball && (bx > 1.08 || bx < -0.62);
      this.ball.state = 'held'; this.holder = k;
      this.deadBall(0, { wide });
    }
    if (!this.contact && this.ballT > d.hitT - 0.35) {
      const k = this.fielders[1], end = posAt(d, d.stumpT + 0.15);
      k.x += clamp(end.x - k.x, -4 * dt, 4 * dt);
    }
  }

  // ---- ball in play ---------------------------------------------------------------------------
  startPlay(c) {
    this.phase = 'play'; this.playT = 0; this.phaseT = 0;
    Object.assign(this.ball, c.ball, { state: 'free' });
    this.dropped = false; this.autoT = 0.28;
    this.emit('hit', { contact: c.contact, label: c.label, quality: c.quality, kind: this.swingReq.kind, speed: c.speed, dir: c.dir });
    if (this.userBatting()) {
      if (c.label === 'Perfect') {
        this.perfects++; this.perfectStreak++; this.overPerfects++;
        this.bestPerfectStreak = Math.max(this.bestPerfectStreak, this.perfectStreak);
        if ([3, 5, 10].includes(this.perfectStreak)) this.emit('streak', { n: this.perfectStreak });
      } else if (c.contact !== 'block') this.perfectStreak = 0;
    }
    // In haze the fielders pick the ball up late.
    this.planFielding((c.contact === 'edge' ? 0.1 : 0.34) + (this.cond.react || 0));
  }

  planFielding(react) {
    const path = predict(this.ball, this.cond);
    this.path = path;
    const last = path[path.length - 1];
    this.willCross = Math.hypot(last.x, last.z) >= this.cond.radius - 0.05;
    const plans = [];
    for (const f of this.fielders) {
      if (f === this.holder) continue;
      for (const p of path) {
        if (p.y > 2.25) continue;
        const dist = Math.hypot(p.x - f.x, p.z - f.z);
        const t = p.t - react - f.cool;
        if (t > 0 && f.speed * t + 0.75 >= dist) { plans.push({ f, p, dist }); break; }
        if (t <= 0 && dist < 0.9) { plans.push({ f, p, dist }); break; }
      }
    }
    plans.sort((a, b) => a.p.t - b.p.t);
    for (const f of this.fielders) { f.state = f.state === 'bowl' ? 'idle' : f.state; f.goal = null; }
    const chasers = plans.slice(0, 2);
    for (const { f, p } of chasers) { f.goal = { x: p.x, z: p.z }; f.state = 'run'; f.react = react; }
    this.intercept = chasers[0] ? { f: chasers[0].f, ...chasers[0].p, at: this.playT + chasers[0].p.t } : null;
    if (!chasers.length) {
      // Nobody cuts it off: the nearest fielder still gives chase.
      const f = [...this.fielders].sort((a, b) => Math.hypot(a.x - last.x, a.z - last.z) - Math.hypot(b.x - last.x, b.z - last.z))[0];
      f.goal = { x: last.x * 0.97, z: last.z * 0.97 }; f.state = 'run'; f.react = react;
    }
    this.catchChance = null;
    if (this.intercept && this.intercept.bounces === 0 && this.intercept.t > 0.3 && !this.dropped) this.catchChance = { t: this.intercept.at, x: this.intercept.x, z: this.intercept.z, f: this.intercept.f };
    // Cover both ends.
    const free = this.fielders.filter((f) => !f.goal);
    const cover = (z) => {
      free.sort((a, b) => Math.hypot(a.x, a.z - z) - Math.hypot(b.x, b.z - z));
      const f = free.shift();
      if (f) { f.goal = { x: 0.35, z }; f.state = 'run'; f.react = react + 0.1; }
    };
    cover(9.4); cover(-9.4);
  }

  tickPlay(dt) {
    this.playT += dt;
    const b = this.ball;
    if (b.state === 'free') {
      const bounce = stepBall(b, dt, this.cond);
      if (bounce && Math.abs(b.vy) > 0.8) this.emit('bounce', { x: b.x, z: b.z });
      if (Math.hypot(b.x, b.z) >= this.cond.radius) { this.boundary(); return; }
    } else if (b.state === 'held' && this.holder) {
      b.x = this.holder.x; b.z = this.holder.z; b.y = 1.1;
    } else if (b.state === 'thrown') this.tickThrow(dt);
    if (this.phase !== 'play') return;

    this.moveFielders(dt);
    if (b.state === 'free') this.tryField();
    if (this.phase !== 'play') return;
    this.moveRunners(dt);
    this.autoRunning(dt);
    this.throwLogic(dt);
    if (this.phase === 'play') this.checkDead(dt);
  }

  moveFielders(dt) {
    for (const f of this.fielders) {
      f.cool = Math.max(0, f.cool - dt);
      f.react = Math.max(0, (f.react || 0) - dt);
      f.vx = f.vz = 0;
      if (!f.goal || f.react > 0 || f === this.holder) continue;
      const dx = f.goal.x - f.x, dz = f.goal.z - f.z, dist = Math.hypot(dx, dz);
      if (dist < 0.15) { if (f.state === 'run') f.state = 'set'; continue; }
      const step = Math.min(dist, f.speed * dt);
      f.vx = dx / dist * f.speed; f.vz = dz / dist * f.speed;
      f.x += dx / dist * step; f.z += dz / dist * step; f.state = 'run';
    }
  }

  tryField() {
    const b = this.ball;
    if (b.y > 2.35) return;
    for (const f of this.fielders) {
      if (f.cool > 0 || this.playT < 0.12) continue;
      const dist = Math.hypot(b.x - f.x, b.z - f.z);
      const reach = b.bounces === 0 ? 1.05 : 0.85;
      if (dist > reach) continue;
      const sp = Math.hypot(b.vx, b.vy, b.vz), skill = f.player.field / 100;
      const quick = this.playT < 0.55 ? lerp(0.35, 1, (this.playT - 0.12) / 0.43) : 1;
      const lofted = this.swingReq?.kind === 'loft' || this.contact.label === 'Popped up';
      if (b.bounces === 0 && !this.dropped && (this.contact.contact !== 'block' || lofted)) {
        let p = (0.7 + 0.22 * skill - this.cond.catchDrop - Math.max(0, sp - 13) * 0.016 - (dist > 0.6 ? 0.1 : 0)) * quick;
        if (f.role === 'keeper') p += 0.08;
        if (this.userBatting()) p += DIFFICULTY[this.difficulty].catch;
        if (this.swingReq?.kind === 'loft') p -= 0.16;
        if (this.contact.label === 'Popped up') p += 0.12;
        if (this.userBowling() && this.catchChance) p = this.catchTap ? (this.catchTap.good ? p + 0.12 : p - 0.2) : p - 0.08;
        if (this.rng.chance(clamp(p, 0.04, 0.96))) {
          this.hold(f);
          f.state = 'celebrate';
          if (this.noball || this.freeHit) { this.emit('saved'); } else { this.emit('catch', { name: f.player.name }); this.deadBall(0, { out: 'caught', fielder: f.idx }); return; }
        } else if (this.rng.chance(DROP_SHARE)) {
          this.dropped = true; f.cool = 0.9; f.state = 'drop'; this.catchChance = null;
          b.vx *= 0.2; b.vz *= 0.2; b.vy = Math.min(1.5, Math.abs(b.vy) * 0.2);
          b.vx += this.rng.gauss() * 1.2; b.vz += this.rng.gauss() * 1.2;
          this.emit('drop', { name: f.player.name });
          this.planFielding(0.45);
        } else {
          // Not quite a chance: it dips in front of the fielder, who stops it and picks it up.
          this.dropped = true; f.cool = 0.3; f.state = 'set'; this.catchChance = null;
          b.vx *= 0.3; b.vz *= 0.3; b.vy = -Math.max(3, Math.abs(b.vy));
          this.planFielding(0.2);
        }
        return;
      }
      const p = (0.9 + 0.1 * skill - Math.max(0, sp - 11) * 0.05) * (quick < 1 ? lerp(0.6, 1, quick) : 1) - this.cond.catchDrop * 0.2;
      if (this.rng.chance(clamp(p, 0.2, 1))) this.hold(f);
      else {
        f.cool = 0.7; b.vx = b.vx * 0.45 + this.rng.gauss(); b.vz = b.vz * 0.45 + this.rng.gauss();
        this.emit('misfield', { name: f.player.name });
        this.planFielding(0.3);
      }
      return;
    }
  }

  hold(f) {
    this.holder = f; f.state = 'gather'; f.goal = null; this.gatherT = 0;
    Object.assign(this.ball, { state: 'held', vx: 0, vy: 0, vz: 0, x: f.x, z: f.z, y: 0.7 });
    this.catchChance = null;
    this.emit('gather', { name: f.player.name });
  }

  moveRunners(dt) {
    let moving = false;
    for (const r of this.runners) {
      if (!r.running) continue;
      if (r.wait > 0) { r.wait -= dt; moving = true; continue; }
      const p = this.batTeam.players[r.idx];
      const top = 6.5 + p.field / 100 * 0.9;
      r.pace = Math.min(top, r.pace + 16 * dt);
      const goal = r.target * RUN_LEN, dir = Math.sign(goal - r.z);
      r.z += dir * r.pace * dt;
      const tx = r.target * 1.25 * (r === this.runners[0] ? 1 : -1);
      r.x += clamp(tx - r.x, -2.5 * dt, 2.5 * dt);
      if ((goal - r.z) * dir <= 0) { r.z = goal; r.running = false; r.pace = 0; }
      else moving = true;
    }
    if (this.run && !moving) {
      if (!this.run.back) {
        this.runsThis++;
        for (const r of this.runners) r.side = r.target;
        this.emit('ranone', { n: this.runsThis });
      }
      this.run = null; this.autoT = 0.06;
    }
  }

  /** Seconds until the ball could be back at the nearer end. */
  returnTime() {
    const b = this.ball;
    const thr = (x, z) => Math.min(Math.hypot(x, z - 9), Math.hypot(x, z + 9)) / 16 + 0.2;
    if (b.state === 'held') return 0.1 + thr(b.x, b.z);
    if (b.state === 'thrown') return 0.1;
    if (!this.intercept) return 3.4;
    return Math.max(0, this.intercept.at - this.playT) + 0.5 + thr(this.intercept.x, this.intercept.z);
  }

  autoRunning(dt) {
    const auto = this.userBatting() ? this.autoRun : true;
    if (!auto || this.run || this.outcome) return;
    this.autoT -= dt;
    if (this.autoT > 0) return;
    this.autoT = 0.12;
    if (this.willCross && !this.intercept && this.ball.bounces === 0) return;
    if (this.catchChance && !this.dropped) {
      // Wait on a ball in the air unless it is clearly safe.
      if (this.catchChance.t - this.playT > 0) return;
    }
    const speed = Math.min(...this.runners.map((r) => 6.5 + this.batTeam.players[r.idx].field / 100 * 0.9));
    const need = 2 * RUN_LEN / speed + 0.32;
    const margin = lerp(0.3, -0.12, ai.aggression(this)) + this.rng.gauss() * 0.06 + (this.userBatting() ? 0.14 : 0);
    if (need + margin < this.returnTime()) this.callRun();
  }

  throwLogic(dt) {
    if (this.ball.state !== 'held' || !this.holder) return;
    this.gatherT += dt;
    if (this.gatherT < 0.42) return;
    const h = this.holder;
    // Throw at whichever end a runner is furthest from making.
    let best = null;
    for (const end of [1, -1]) {
      const r = this.runners.find((q) => q.running && q.target === end);
      if (!r) continue;
      const left = Math.abs(end * PITCH.creaseZ - r.z) * (Math.sign(end * RUN_LEN - r.z) === end ? 1 : 0) / 6.9;
      const t = Math.hypot(h.x, h.z - end * 9) / 16 + 0.15;
      const gain = left - t;
      if (!best || gain > best.gain) best = { end, gain, t };
    }
    if (best && best.gain > -0.7) return this.throwTo(best.end, best.t);
    if (!this.run && this.gatherT > 0.5 && Math.abs(Math.abs(h.z) - 9) + Math.abs(h.x) > 4) {
      this.throwTo(Math.abs(h.z - 9) < Math.abs(h.z + 9) ? 1 : -1, null, true);
    }
  }

  throwTo(end, t, lob = false) {
    const h = this.holder;
    const dur = t ?? Math.hypot(h.x, h.z - end * 9) / 17 + 0.15;
    const wild = this.rng.gauss() * lerp(0.75, 0.22, h.player.field / 100);
    // The nearest fielder runs to take the throw at the stumps.
    const base = { x: 0.35, z: end * 9.4 };
    const to = this.fielders.filter((f) => f !== h).sort((p, q) => Math.hypot(p.x - base.x, p.z - base.z) - Math.hypot(q.x - base.x, q.z - base.z))[0];
    if (to) { to.goal = base; to.state = 'run'; to.react = 0; }
    this.throwing = { fx: h.x, fz: h.z, tx: wild, tz: end * 9, end, t: 0, dur: Math.max(0.12, dur), lob, by: h, to };
    h.state = 'throw'; this.holder = null; this.ball.state = 'thrown';
    this.emit('throw', { end, lob });
  }

  tickThrow(dt) {
    const th = this.throwing, b = this.ball;
    th.t += dt;
    const k = clamp(th.t / th.dur, 0, 1), dist = Math.hypot(th.tx - th.fx, th.tz - th.fz);
    b.x = lerp(th.fx, th.tx, k); b.z = lerp(th.fz, th.tz, k);
    b.y = lerp(1.6, 0.55, k) + Math.sin(k * Math.PI) * dist * 0.045;
    if (k < 1) return;
    const end = th.end;
    const near = (f) => Math.hypot(f.x - b.x, f.z - b.z);
    const cover = th.to && near(th.to) < 3.4 ? th.to : this.fielders.filter((f) => f !== th.by).sort((p, q) => near(p) - near(q))[0];
    const there = cover && near(cover) < (cover === th.to ? 3.4 : 2.6);
    const runner = this.runners.find((r) => r.running && r.target === end);
    const short = runner && end * runner.z < PITCH.creaseZ - 0.02;
    const direct = Math.abs(th.tx) < PITCH.stumpHalf + 0.03;
    this.throwing = null;
    if ((direct || (there && Math.abs(th.tx) < 0.9)) && runner) {
      this.emit('stumps', { end }); this.ballStumps = end;
      if (short) { if (there) this.hold(cover); this.deadBall(this.runsThis, { out: 'runout', runner }); return; }
    }
    if (there && (th.lob || this.rng.chance(OVERTHROW_FUMBLE_SAFE))) { this.hold(cover); this.gatherT = 0.1; return; }
    // Nobody home, or fumbled: the ball runs on. Only with a run on is it an overthrow.
    Object.assign(b, { state: 'free', vx: (th.tx - th.fx) / th.dur * 0.35, vz: (th.tz - th.fz) / th.dur * 0.35, vy: 1, bounces: 1, rolling: false });
    if (!th.lob) this.emit('overthrow');
    this.planFielding(0.25);
  }

  checkDead(dt) {
    const held = this.ball.state === 'held' && !this.run;
    const near = held && (Math.hypot(this.ball.x, this.ball.z - 9) < 4.2 || Math.hypot(this.ball.x, this.ball.z + 9) < 4.2);
    this.deadT = held ? this.deadT + dt : 0;
    const limit = near ? 0.4 : 1.6;
    if (this.deadT > limit || this.playT > 14) this.deadBall(this.runsThis, {});
  }

  boundary() {
    const b = this.ball;
    const dist = Math.round(Math.hypot(b.x, b.z - PITCH.hitZ));
    const full = b.bounces === 0 && !this.dropped;
    if (!full) { this.emit('four'); this.deadBall(4, { boundary: 4 }); return; }
    // Carry on past the rope to see what it hits, and how far it would have gone.
    const p = { ...b }; let lantern = null, aunty = false, far = dist;
    for (let t = 0; t < 4 && p.y > BALL_R + 0.01; t += 1 / 120) {
      stepBall(p, 1 / 120, this.cond);
      const r = Math.hypot(p.x, p.z);
      if (this.rules.lanterns && !lantern) for (const l of this.cond.lanterns) if (!this.inn.broken.includes(l.id) && Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z) < (l.id === this.goldenId ? GOLDEN.hit : l.hit)) lantern = l;
      if (this.rules.aunty && r >= this.cond.radius + AUNTY.depth && !aunty && !p.past) {
        p.past = true;
        const off = Math.abs(wrapDeg(fieldAngle(p.x, p.z) - this.cond.venue.aunty));
        aunty = off < AUNTY.halfAngle && p.y > AUNTY.minY && p.y < AUNTY.maxY;
      }
      far = Math.hypot(p.x, p.z - PITCH.hitZ);
      if (p.bounces) break;
    }
    if (aunty && !this.noball && !this.freeHit) { this.emit('aunty'); this.deadBall(0, { out: 'aunty' }); return; }
    const near = this.rules.aunty && !aunty && Math.abs(wrapDeg(fieldAngle(b.x, b.z) - this.cond.venue.aunty)) < 16;
    const golden = !!lantern && lantern.id === this.goldenId;
    if (lantern) {
      this.inn.lanterns++; this.inn.broken.push(lantern.id);
      if (golden) { this.goldenDone = true; this.inn.golden = (this.inn.golden || 0) + 1; }
      this.emit('lantern', { id: lantern.id, golden, left: this.cond.lanterns.length - this.inn.broken.length });
    }
    this.emit('six', { dist: Math.round(far), lantern: !!lantern, golden });
    this.deadBall(6 + (golden ? GOLDEN.bonus : lantern ? LANTERN_BONUS : 0), { boundary: 6, lantern: !!lantern, golden, dist: Math.round(far), near });
  }

  // ---- scoring --------------------------------------------------------------------------------
  deadBall(runs, o) {
    const inn = this.inn, s = inn.bats[this.strikerIdx], bw = inn.bowl[this.bowlerIdx];
    const strikerName = this.batTeam.players[this.strikerIdx].name;
    const hitBall = this.contact && this.contact.contact !== 'miss';
    let extra = 0, code;
    if (this.noball) { extra = 1; inn.noballs++; bw.noballs++; }
    if (o.wide) { extra = 1; inn.wides++; bw.wides++; }
    const legal = !this.noball && !o.wide;
    const batRuns = hitBall ? runs : 0;
    const total = batRuns + extra;
    inn.runs += total; inn.extras += extra; bw.runs += total;
    inn.overRuns += total;
    if (inn.partner) {
      inn.partner.runs += total;
      if (legal) inn.partner.balls++;
    }
    s.runs += batRuns;
    if (!o.wide) s.balls++;
    if (o.boundary === 4) s.fours++;
    if (o.boundary === 6) { s.sixes++; s.longest = Math.max(s.longest, o.dist || 0); }
    if (o.lantern) s.lanterns++;
    if (legal) { inn.balls++; bw.balls++; if (!total) bw.dots++; }
    if (hitBall && this.contact.contact !== 'block') {
      const b = this.ball;
      inn.shots.push({ bat: this.strikerIdx, runs: batRuns, x: b.x, z: b.z, out: !!o.out && o.out !== 'runout', kind: o.boundary || 0 });
    }
    this.learn(batRuns, o, legal, hitBall);
    if (o.out && o.out !== 'runout') bw.streak = (bw.streak || 0) + 1;
    else if (legal || o.out === 'runout') bw.streak = 0;

    let outIdx = null;
    if (o.out) {
      outIdx = o.out === 'runout' ? o.runner.idx : this.strikerIdx;
      const ob = inn.bats[outIdx];
      ob.out = true;
      ob.how = o.out === 'bowled' ? `b ${this.bowler.name}`
        : o.out === 'caught' ? (o.fielder === this.bowlerIdx ? `c & b ${this.bowler.name}` : `c ${this.bowlTeam.players[o.fielder].name} b ${this.bowler.name}`)
          : o.out === 'aunty' ? `hit Aunty's balcony b ${this.bowler.name}` : 'run out';
      inn.wkts++;
      if (o.out !== 'runout') bw.wkts++;
      inn.fow.push({ runs: inn.runs, wkts: inn.wkts, balls: inn.balls, name: this.batTeam.players[outIdx].name, bowler: o.out === 'runout' ? null : this.bowlerIdx, out: o.out });
      this.finishPartnership(inn.wkts);
    }
    code = o.out ? (this.noball ? 'NbW' : 'W') : o.wide ? 'Wd' : this.noball ? 'Nb' + (batRuns || '') : String(batRuns);
    inn.over.push(code); inn.log.push(code);
    inn.worm.push(inn.runs);

    // Who is at which end now?
    if (!o.boundary && !o.wide) {
      const at = (end) => this.runners.find((r) => (r.running ? r.target : r.side) === end);
      const top = at(1), bottom = at(-1);
      if (top && bottom && o.out !== 'caught' && o.out !== 'bowled' && o.out !== 'aunty') { this.strikerIdx = top.idx; this.nonStrikerIdx = bottom.idx; }
    }
    this.outcome = { ...o, runs: batRuns, total, extra, code, legal, outIdx, noball: this.noball };
    const milestone = [50, 30].find((n) => s.runs >= n && s.runs - batRuns < n);
    if (milestone) this.emit('milestone', { name: strikerName, n: milestone });
    this.phase = 'dead'; this.phaseT = 0;
    this.pause = o.lantern ? 3.9 : o.out ? 2.7 : o.boundary === 6 ? 2.9 : o.boundary ? 2.0 : END_PAUSE * (hitBall ? 0.85 : 0.7);
    this.emit('dead', this.outcome);
    if (legal && inn.balls % 6 === 0 && this.overPerfects >= 6 && this.userBatting()) this.emit('perfectover');
  }

  /** The fielding side remembers where runs come from, and which balls went to the rope. */
  learn(runs, o, legal, hitBall) {
    const read = this.inn.read, c = this.contact;
    if (legal) for (let i = 0; i < 12; i++) read.sec[i] *= 0.82;
    if (!hitBall || !c || c.contact === 'block' || c.dirBat == null) return;
    const i = sectorOf(c.dirBat), w = runs >= 6 ? 1.3 : runs >= 4 ? 1 : runs >= 1 ? 0.35 : 0.12;
    read.sec[i] += w; read.sec[(i + 1) % 12] += w * 0.4; read.sec[(i + 11) % 12] += w * 0.4;
    const d = this.delivery;
    if (o.boundary && d) read.hit.push({ ball: this.inn.balls, type: d.typeId, zb: ai.lengthBand(d.bounceZ), xb: Math.round(d.bounceX * this.hand() * 3) });
  }

  tickFollow(dt) {
    // The ball keeps flying after a boundary so the camera has something to watch.
    const b = this.ball;
    if (this.outcome?.boundary || this.outcome?.out === 'aunty') {
      if (b.gone) return;
      stepBall(b, dt, this.cond);
      const r = Math.hypot(b.x, b.z);
      if (b.walled || r < this.cond.radius + 1) return;
      // The renderer knows where the windows, the sea and the train are; without one, the
      // ball just meets a wall.
      const hit = this.wallHook ? this.wallHook(b) : (r > this.cond.radius + 5.4 && b.y < 9 ? { kind: 'wall' } : null);
      if (!hit) return;
      b.walled = true;
      if (hit.gone) { b.gone = true; b.vx = b.vy = b.vz = 0; } else { b.vx *= -0.3; b.vz *= -0.3; }
      this.emit('wall', { ...hit, x: b.x, y: b.y, z: b.z });
      return true;
      if (hit.kind !== 'wall') this.pause = Math.max(this.pause, this.phaseT + 2.4);
    } else if (this.outcome?.out === 'bowled') {
      if (!b.loose) { const p = posAt(this.delivery, this.ballT); Object.assign(b, p, { loose: true, vx: this.delivery.turn * 0.4, vz: 5, vy: 1.6, bounces: 1, rolling: false }); }
      stepBall(b, dt, this.cond);
    } else if (b.state === 'held' && this.holder) { b.x = this.holder.x; b.z = this.holder.z; b.y = this.outcome?.out === 'caught' ? 2 : 1.1; }
    for (const f of this.fielders) f.vx = f.vz = 0;
  }

  /**
   * The computer bowls for the user for a number of overs, all at once. `form` is how well the
   * batting side plays meanwhile (1 is a normal night). Returns every event, in order, so the
   * scorecard can be played back quickly.
   */
  autoplay(overs, form = 1) {
    if (this.user == null || !this.inn || ['done', 'inningsbreak', 'flight', 'play', 'runup'].includes(this.phase)) return [];
    const inn = this.inn, idx = this.innIndex, fast = this.fast, before = this.form, seen = [];
    this.autoUntil = Math.min(this.totalBalls, (Math.floor(inn.balls / 6) + Math.max(1, overs)) * 6);
    this.fast = true; this.form = form; this.holdDead = false;
    seen.push(...this.drain());
    if (this.phase === 'overbreak') this.chooseBowler(this.suggested);
    // A ball never lasts more than a few seconds, so 30 seconds without a dead ball means
    // something is holding it up: let it go. Two minutes, and autoplay gives up and hands back.
    let still = 0;
    try {
      for (let n = 0; n < 4e6; n++) {
        if (this.innIndex !== idx || this.phase === 'done' || this.phase === 'inningsbreak') break;
        // beginOver clears autoUntil once the overs asked for are bowled.
        if (this.autoUntil == null) break;
        this.tick(DT);
        const fresh = this.drain();
        seen.push(...fresh);
        if (fresh.some((e) => e.type === 'dead')) still = 0;
        else if (++still === 30 / DT) { this.holdDead = false; if (this.phase === 'dead') this.nextBall(); }
        else if (still > 120 / DT) break;
      }
    } finally {
      this.autoUntil = null; this.fast = fast; this.form = before;
    }
    return seen;
  }

  inningsOver() {
    const i = this.inn;
    return i.wkts >= this.allOut || i.balls >= this.totalBalls || (this.target && i.runs >= this.target);
  }

  nextBall() {
    const o = this.outcome, inn = this.inn;
    if (o.out && inn.wkts < this.allOut && this.nextBat < SIDE) {
      const n = this.nextBat++;
      inn.order.push(n); inn.bats[n] = bat0();
      if (o.outIdx === this.strikerIdx) this.strikerIdx = n; else this.nonStrikerIdx = n;
      this.beginPartnership();
      this.emit('newbatter', { idx: n, name: this.batTeam.players[n].name });
    }
    this.freeHit = o.noball || (this.freeHit && !o.legal);
    if (this.inningsOver()) return this.endInnings();
    if (o.legal && inn.balls % 6 === 0) {
      [this.strikerIdx, this.nonStrikerIdx] = [this.nonStrikerIdx, this.strikerIdx];
      this.lastBowler = this.bowlerIdx;
      const maiden = inn.overRuns === 0;
      if (maiden) inn.bowl[this.bowlerIdx].maidens++;
      this.emit('over', { over: inn.balls / 6, runs: inn.runs, wkts: inn.wkts, overRuns: inn.overRuns, maiden, rr: runRate(inn.runs, inn.balls) });
      this.beginOver();
      return;
    }
    this.ready();
  }

  endInnings() {
    this.finishPartnership(null);
    if (this.innIndex === 0) {
      this.target = this.inn.runs + 1;
      this.phase = 'inningsbreak'; this.phaseT = 0;
      this.emit('inningsbreak');
      return;
    }
    const [a, b] = this.innings;
    let winner = null, text;
    if (b.runs >= this.target) { winner = b.bat; text = `${this.teams[winner].name} won by ${this.allOut - b.wkts} wicket${this.allOut - b.wkts === 1 ? '' : 's'}`; }
    else if (b.runs === a.runs) text = 'Scores level. A tie!';
    else { winner = a.bat; const n = a.runs - b.runs; text = `${this.teams[winner].name} won by ${n} run${n === 1 ? '' : 's'}`; }
    this.result = { winner, text, player: this.bestPlayer() };
    this.phase = 'done'; this.emit('result', this.result);
  }

  startSecond() { if (this.phase === 'inningsbreak') this.startInnings(1 - this.innings[0].bat); }

  /**
   * Write the current innings from a known total and number of wickets, ball by ball, without
   * playing it, then close it. Used for the daily challenge, so every player faces the same
   * target. Only whole-number maths and the given generator are used.
   */
  scriptInnings(runs, wkts, rng) {
    const inn = this.inn, balls = this.totalBalls, bat = this.batTeam, bowl = this.bowlTeam;
    wkts = Math.min(wkts, this.allOut - 1);
    const codes = Array(balls).fill(0), outs = new Set();
    while (outs.size < wkts) outs.add(rng.int(balls));
    for (const i of outs) codes[i] = -1;
    const up = { 0: 1, 1: 2, 2: 4, 4: 6 };
    let sum = 0;
    for (let n = 0; sum < runs && n < 50000; n++) {
      const i = rng.int(balls), v = codes[i];
      if (v < 0 || up[v] == null || sum + up[v] - v > runs) continue;
      sum += up[v] - v; codes[i] = up[v];
    }
    const bowlers = bowl.players.map((p, i) => ({ p, i })).filter((o) => o.p.style).sort((a, b) => b.p.bowl - a.p.bowl);
    const used = {}, overBowler = [];
    let last = -1;
    for (let o = 0; o < Math.ceil(balls / 6); o++) {
      const c = bowlers.find((q) => q.i !== last && (used[q.i] || 0) < this.maxOvers()) || bowlers.find((q) => q.i !== last) || bowlers[0];
      overBowler.push(c.i); used[c.i] = (used[c.i] || 0) + 1; last = c.i;
    }
    let striker = 0, non = 1, next = 2, overRuns = 0;
    inn.order = [0, 1]; inn.bats = { 0: bat0(), 1: bat0() }; inn.partnerships = []; inn.partner = null;
    for (let b = 0; b < balls; b++) {
      const bi = overBowler[Math.floor(b / 6)], bw = (inn.bowl[bi] ??= { balls: 0, runs: 0, wkts: 0, dots: 0, wides: 0, noballs: 0, maidens: 0 });
      const v = codes[b], s = inn.bats[striker];
      s.balls++; bw.balls++; inn.balls++;
      if (v < 0) {
        const fielders = bowl.players.map((_, i) => i).filter((i) => i !== bi);
        const f = fielders[rng.int(fielders.length)], bowled = rng.int(4) === 0;
        s.out = true; s.how = bowled ? `b ${bowl.players[bi].name}` : `c ${bowl.players[f].name} b ${bowl.players[bi].name}`;
        bw.wkts++; inn.wkts++; bw.dots++;
        inn.fow.push({ runs: inn.runs, wkts: inn.wkts, balls: inn.balls, name: bat.players[striker].name, bowler: bi, out: bowled ? 'bowled' : 'caught' });
        inn.log.push('W');
        if (next < SIDE) { striker = next++; inn.order.push(striker); inn.bats[striker] = bat0(); }
      } else {
        s.runs += v; inn.runs += v; bw.runs += v; overRuns += v;
        if (!v) bw.dots++;
        if (v === 4) s.fours++;
        if (v === 6) { s.sixes++; s.longest = Math.max(s.longest, 62 + rng.int(20)); }
        inn.log.push(String(v));
        if (v % 2) [striker, non] = [non, striker];
      }
      inn.worm.push(inn.runs);
      if (b % 6 === 5) { if (!overRuns) bw.maidens++; overRuns = 0; [striker, non] = [non, striker]; }
    }
    inn.over = inn.log.slice(-6);
    this.strikerIdx = striker; this.nonStrikerIdx = non;
    this.endInnings();
  }

  bestPlayer() {
    let best = null;
    this.innings.forEach((inn) => {
      for (const [i, s] of Object.entries(inn.bats)) rate(inn.bat, i, s.runs + s.sixes * 2 + s.lanterns * 2 + s.runs * Math.max(0, s.runs / Math.max(1, s.balls) - 1.2) * 0.4);
      for (const [i, s] of Object.entries(inn.bowl)) rate(1 - inn.bat, i, s.wkts * 14 + s.dots * 1.4 - s.runs * 0.4);
    });
    function rate(team, i, v) {
      const key = team + ':' + i;
      best ??= {};
      best[key] = (best[key] || 0) + v;
    }
    const [key] = Object.entries(best).sort((p, q) => q[1] - p[1])[0];
    const [t, i] = key.split(':').map(Number);
    return { team: t, idx: i, name: this.teams[t].players[i].name };
  }
}

function bat0() { return { runs: 0, balls: 0, fours: 0, sixes: 0, lanterns: 0, longest: 0, out: false, how: 'not out' }; }

/** Play a match to the end with nobody at the controls. */
export function simulate(opts) {
  const m = new Match({ ...opts, user: null, fast: true });
  m.startInnings(opts.first ?? (m.rng.chance(0.5) ? 0 : 1));
  let guard = 0;
  while (m.phase !== 'done' && guard++ < 4e6) {
    if (m.phase === 'inningsbreak') m.startSecond();
    m.tick(DT);
    m.events.length = 0;
  }
  return m;
}
