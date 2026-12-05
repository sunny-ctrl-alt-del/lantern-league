// Highlights: the last few seconds of a big moment, played back a little slower from a
// broadcast camera, while the match waits. Recorded from what the stage draws, so the
// replay shows exactly what happened.

export const REPLAY_SPEED = 0.65;
const KEEP = new Set(['release', 'swing', 'hit', 'bounce', 'stumps', 'lantern', 'catch', 'wall', 'throw', 'six', 'four', 'dead', 'drop', 'gather']);

function snap(m, events, at) {
  const fi = (f) => m.fielders.indexOf(f);
  return {
    at, events: events.filter((e) => KEEP.has(e.type)).map((e) => ({ ...e })),
    phase: m.phase, phaseT: m.phaseT, ballT: m.ballT, playT: m.playT, gatherT: m.gatherT, bounced: m.bounced,
    ball: { ...m.ball }, holder: fi(m.holder),
    fielders: m.fielders.map((f) => ({ idx: f.idx, player: f.player, x: f.x, z: f.z, role: f.role, state: f.state, vx: f.vx, vz: f.vz, name: f.name })),
    runners: m.runners.map((r) => ({ ...r })),
    outcome: m.outcome, contact: m.contact, delivery: m.delivery,
    throwing: m.throwing ? { tx: m.throwing.tx, tz: m.throwing.tz, end: m.throwing.end } : null,
    cc: m.catchChance ? { t: m.catchChance.t, x: m.catchChance.x, z: m.catchChance.z, fi: fi(m.catchChance.f) } : null,
    meter: m.meter(), arm: m.armSide(), hand: m.hand(), bat: m.inn.bat, bowlerIdx: m.bowlerIdx,
  };
}

const mix = (a, b, k) => a + (b - a) * k;

/** A stand-in for the match that the stage can draw from. */
function view(a, b, k, m) {
  const fielders = a.fielders.map((f, i) => { const g = b.fielders[i]; return g ? { ...f, x: mix(f.x, g.x, k), z: mix(f.z, g.z, k) } : f; });
  const ball = { ...a.ball, x: mix(a.ball.x, b.ball.x, k), y: mix(a.ball.y, b.ball.y, k), z: mix(a.ball.z, b.ball.z, k) };
  const runners = a.runners.map((r, i) => { const q = b.runners[i]; return q ? { ...r, x: mix(r.x, q.x, k), z: mix(r.z, q.z, k) } : r; });
  return {
    replay: true, phase: a.phase, phaseT: a.phaseT, ballT: mix(a.ballT, b.ballT, k), playT: a.playT, gatherT: a.gatherT, bounced: a.bounced,
    ball, fielders, holder: a.holder >= 0 ? fielders[a.holder] : null, runners,
    outcome: a.outcome, contact: a.contact, delivery: a.delivery, throwing: a.throwing,
    catchChance: a.cc ? { ...a.cc, f: fielders[a.cc.fi] } : null, catchTap: null, swingReq: null, aim: null,
    inn: { bat: a.bat }, batTeam: m.teams[a.bat], bowlTeam: m.teams[1 - a.bat], teams: m.teams, cond: m.cond,
    difficulty: m.difficulty, rules: m.rules, bowlerIdx: a.bowlerIdx, goldenId: m.goldenId,
    meter: () => a.meter, armSide: () => a.arm, hand: () => a.hand, userBatting: () => false, userBowling: () => false,
  };
}

export class Replay {
  constructor() { this.frames = []; this.on = false; this.clock = 0; }

  /** Keep the frames of the ball in play. A new delivery starts a fresh reel. */
  record(m, events, dt) {
    if (!m.inn) return;
    if (events.some((e) => e.type === 'release')) this.frames = [];
    if (!['runup', 'flight', 'play', 'dead'].includes(m.phase) && !events.length) return;
    this.clock += dt;
    this.frames.push(snap(m, events, this.clock));
    if (this.frames.length > 1500) this.frames.shift();
  }

  /** Begin playback of the last moment. kind: six, lantern, egg, bowled, caught, runout or wicket. */
  start(kind, m) {
    const f = this.frames;
    if (f.length < 12) return false;
    const when = (types) => f.find((q) => q.events.some((e) => types.includes(e.type)))?.at;
    const last = (test) => { for (let i = f.length - 1; i >= 0; i--) if (f[i].events.some(test)) return f[i].at; return null; };
    const contact = when(['hit']) ?? when(['swing']);
    const release = when(['release']) ?? f[0].at;
    const key = kind === 'egg' ? last((e) => e.type === 'wall' && e.kind !== 'wall') : last((e) => e.type === 'dead');
    if (key == null) return false;
    const lead = kind === 'bowled' ? 0.25 : 0.5;
    this.t0 = Math.max(f[0].at, (contact ?? release + 0.45) - lead);
    if (kind === 'bowled') this.t0 = Math.max(f[0].at, release + 0.05);
    this.t1 = Math.min(f.at(-1).at, key + (kind === 'lantern' ? 1.3 : kind === 'egg' ? 1.2 : 0.9));
    this.t = this.t0; this.i = Math.max(0, f.findIndex((q) => q.at >= this.t0) - 1); this.fired = this.i;
    this.kind = kind; this.m = m; this.on = true;
    return true;
  }

  skip() { if (this.on) this.t = this.t1; }

  /** Advance by real seconds. Returns the view to draw, and the events crossed on the way. */
  step(dt) {
    const f = this.frames;
    this.t += dt * REPLAY_SPEED;
    while (this.i < f.length - 2 && f[this.i + 1].at <= this.t) this.i++;
    const events = [];
    while (this.fired < this.i) { this.fired++; events.push(...f[this.fired].events); }
    if (this.t >= this.t1 || this.i >= f.length - 1) { this.on = false; return { view: null, events }; }
    const a = f[this.i], b = f[this.i + 1], k = Math.min(1, Math.max(0, (this.t - a.at) / Math.max(1e-6, b.at - a.at)));
    return { view: view(a, b, k, this.m), events };
  }
}
