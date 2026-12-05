import { Stage } from './render/stage.js';
import { Match } from './sim/match.js';
import { makeConditions } from './sim/conditions.js';
import { Rng } from './sim/util.js';
import { FIELD_ORDER } from './sim/field.js';
import { newCup, finishRound, roundConditions, userTie, scoreText, roundNames } from './sim/cup.js';
import { TEAMS, teamById, visibleTeams } from './data/teams.js';
import { store, recordMatch } from './store.js';
import { checkMatch } from './sim/awards.js';
import { nightForm, chaseForm } from './sim/autoplay.js';
import { dailyChallenge, dayKey } from './sim/daily.js';
import { caption } from './ui/captions.js';
import { Replay, REPLAY_SPEED } from './replay.js';
import { ACHIEVEMENT_BY_ID } from './data/achievements.js';
import { Sound } from './audio.js';
import { Hud } from './ui/hud.js';
import { Screens } from './ui/screens.js';
import { Keys, Touch, steerTarget } from './ui/input.js';
import { h } from './ui/dom.js';
const REPO_URL = 'https://github.com/sunny-ctrl-alt-del/lantern-league';

class Game {
  constructor() {
    this.store = store;
    // A saved cup from an older squad list should not trap the player on a broken bracket.
    const savedCup = store.data.cup;
    if (savedCup && (!teamById(savedCup.user) || (savedCup.entrants || []).some((id) => !teamById(id)))) { store.data.cup = null; store.save(); }
    const s = this.settings = store.data.settings;
    this.sound = new Sound(s);
    this.stage = new Stage(document.getElementById('view'), s);
    this.stage.notify = (type) => this.worldEvent(type);
    this.touch = new Touch(document.getElementById('touch'), this, h);
    this.hud = new Hud(document.getElementById('hud'), this);
    this.screens = new Screens(document.getElementById('ui'), this);
    this.keys = new Keys(this);
    this.match = null; this.playing = false; this.titleTaps = 0; this.secret = [];
    this.replay = new Replay(); this.replayWant = null;
    this.replayTag = h('small');
    this.replayFx = h('div.replayfx', { 'aria-hidden': 'true' }, h('i.top'), h('i.bottom'), h('span.replaytag', h('b', 'Replay'), this.replayTag), h('span.replayhint', 'Any key to skip'));
    document.body.append(this.replayFx);
    addEventListener('pointerdown', () => { if (this.replay.on) this.replay.skip(); });
    addEventListener('keydown', (e) => this.keyEgg(e));
    addEventListener('pointerdown', () => this.sound.unlock(), { passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.playing && this.match && ['flight', 'runup', 'play', 'ready'].includes(this.match.phase)) this.pause(); });
    this.last = performance.now();
    this.home();
    const play = new URLSearchParams(location.search).get('play');
    if (play === 'quick') this.screens.setup('quick');
    else if (play === 'nets') this.screens.setup('nets');
    else if (play === 'cup') this.screens.setup('cup');
    else if (play === 'daily') this.screens.daily();
    requestAnimationFrame((t) => this.frame(t));
  }

  home() {
    this.match = null; this.playing = false; this.cupMatch = false;
    this.stage.clearMatch(); this.hud.show(false);
    this.stage.setWorld(makeConditions({ venue: ['chowk', 'harbour', 'railway'][Math.floor(Math.random() * 3)] }));
    this.screens.title();
  }
  back() { /* Esc on a menu: leave it to the buttons. */ }

  // ---- starting things ------------------------------------------------------------------------
  toss(cfg) { this.screens.toss(cfg, (first) => this.start(cfg, first)); }
  start(cfg, first) {
    const rng = new Rng(cfg.seed ?? Math.random() * 2 ** 32);
    const cond = cfg.cond || makeConditions({ venue: cfg.venue, pitch: cfg.pitch, weather: cfg.weather, rng });
    const rules = { aunty: this.settings.aunty !== false, lanterns: this.settings.lanterns !== false };
    // With the lantern rule off, no lanterns are hung at all.
    if (!rules.lanterns) cond.lanterns = [];
    const m = new Match({ teams: cfg.teams, overs: cfg.overs, difficulty: cfg.difficulty, user: 0, cond, autoRun: this.settings.autoRun, rules, wickets: cfg.wickets, seed: cfg.seed });
    m.nets = !!cfg.nets; m.cfg = cfg; m.eggs = new Set(); m.powerCut = false;
    // Beyond the rope the scenery decides what a six hits: a window, the clock, the train, the sea.
    m.wallHook = (b) => this.stage.world?.wallHit(b) ?? null;
    this.sound.music(false);
    this.match = m; this.cupMatch = !!cfg.cup;
    this.stage.setMatch(m);
    this.screens.clear(); this.hud.show(true); this.playing = true;
    m.startInnings(first);
    if (cfg.daily) {
      // The first innings of a daily challenge is written in, the same for everybody.
      m.scriptInnings(cfg.daily.runs, cfg.daily.wkts, new Rng(cfg.daily.seed ^ 77));
      for (const e of m.drain()) { this.stage.handle(e); this.hud.handle(e, m); }
      this.onEvent({ type: 'inningsbreak' });
    }
    if (!store.data.seenHelp) { store.data.seenHelp = true; store.save(); this.playing = false; this.screens.help(() => (cfg.daily ? this.screens.inningsBreak(m) : this.resume())); }
  }
  /** Today's daily challenge: no toss, the first innings already written. */
  startDaily() {
    const ch = dailyChallenge(dayKey(), TEAMS);
    const teams = [teamById(ch.you), teamById(ch.them)];
    const cond = makeConditions({ venue: ch.venue, pitch: ch.pitch, weather: ch.weather, rng: new Rng(ch.seed) });
    this.start({ teams, overs: ch.overs, difficulty: ch.difficulty, venue: ch.venue, pitch: ch.pitch, weather: ch.weather, cond, seed: ch.seed, daily: ch, title: `Daily #${ch.number}` }, ch.kind === 'chase' ? 1 : 0);
  }
  startNets(st) {
    const all = visibleTeams(store.data.unlocked);
    const opp = all.find((t) => t.id === st.opp && t.id !== st.team) || all.find((t) => t.id !== st.team);
    this.start({ teams: [teamById(st.team), opp], overs: 20, wickets: 999, difficulty: st.difficulty, venue: st.venue, pitch: st.pitch, weather: st.weather, nets: true }, 0);
  }
  startCup(st) {
    const all = visibleTeams(store.data.unlocked);
    const pool = all.filter((t) => st.circuit === 'all' || t.group === st.circuit);
    store.data.cup = newCup({ teams: pool.length >= 2 ? pool : all, user: st.team, overs: st.overs, difficulty: st.difficulty });
    store.save(); this.screens.cup();
  }
  playCup() {
    const cup = store.data.cup, t = userTie(cup), opp = t.a === cup.user ? t.b : t.a;
    this.toss({ teams: [teamById(cup.user), teamById(opp)], overs: cup.overs, difficulty: cup.difficulty, ...roundConditions(cup), cup: true, title: roundNames(cup)[cup.round] });
  }

  // ---- secrets and small discoveries ----------------------------------------------------------
  flash(text, tone = '') {
    const old = document.querySelector('.toast'); if (old) old.remove();
    const el = h('div.toast' + (tone ? '.' + tone : ''), text);
    document.body.append(el);
    requestAnimationFrame(() => el.classList.add('on'));
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => { el.classList.remove('on'); setTimeout(() => el.remove(), 450); }, 4400);
  }
  keyEgg(e) {
    if (this.playing || e.metaKey || e.ctrlKey || e.altKey) return;
    this.secret ??= [];
    this.secret.push(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (this.secret.length > 10) this.secret.shift();
    if (this.secret.join(',') === 'ArrowUp,ArrowUp,ArrowDown,ArrowDown,ArrowLeft,ArrowRight,ArrowLeft,ArrowRight,b,a') this.discover('title');
  }
  discover(kind) {
    if (kind !== 'title') return;
    const d = store.data;
    if (d.unlocked.aun) { this.flash('Somebody on the wall says you already know the code.'); return; }
    d.unlocked.aun = true;
    d.achievements['old-school'] = Date.now();
    store.save();
    this.sound.unlock(); this.sound.play({ type: 'lantern' }, null);
    this.flash('The old code still works. Aunty’s XI is now in the All sides list.', 'gold');
    if (!this.playing && !this.match) this.screens.title();
  }

  // ---- controls -------------------------------------------------------------------------------
  aimVec() { const k = this.keys.vec(); return k.x || k.y ? k : this.touch.vec(); }
  aimAngle() { const v = this.aimVec(); return v.x || v.y ? Math.atan2(v.x, v.y) * 180 / Math.PI : null; }
  hit(kind) { this.match.swing(kind, kind === 'block' ? null : this.aimAngle()); }
  bowlButton() {
    const m = this.match;
    if (m.phase === 'ready') m.startRunup();
    else if (m.phase === 'runup') m.release();
    else if (m.phase === 'play') { const r = m.tapCatch(); if (r) this.sound.tick(r.good); }
  }
  cycleField() {
    const m = this.match;
    if (!m?.userBowling() || m.phase !== 'ready') return;
    m.setField(FIELD_ORDER[(FIELD_ORDER.indexOf(m.fieldId) + 1) % FIELD_ORDER.length]);
    this.sound.click(true);
  }
  pause() {
    if (this.replay.on) { this.replay.skip(); return; }
    if (!this.match?.inn || ['inningsbreak', 'done'].includes(this.match.phase)) return;
    this.playing = false; this.screens.pause(this.match, () => this.resume());
  }
  resume() {
    this.playing = true; this.last = performance.now(); this.screens.clear();
    if (this.match.phase === 'overbreak' && this.match.userBowling()) this.pickBowler();
  }
  pickBowler() { this.screens.bowlers(this.match, (i) => this.match.chooseBowler(i)); }

  /** The computer bowls `overs` overs for the user, at once; then the scorecard plays back. */
  /** Start the second innings. When the computer chases, it leans a little towards a close finish. */
  beginSecond(m) {
    m.startSecond();
    if (m.userFielding() && !m.nets && !m.cfg?.superOver) m.form = chaseForm(m);
  }

  /** The Autoplay button: only between balls. */
  openAutoplay() {
    const m = this.match;
    if (!m || m.user == null || m.nets || !['ready', 'overbreak'].includes(m.phase) || !this.playing) return;
    this.screens.autoPick(m, () => this.resume());
  }

  autoplay(overs) {
    const m = this.match;
    if (!m || m.user == null || this.autoBusy) return;
    this.autoPicking = false; this.autoBusy = true;
    // A highlight still waiting from the last ball would hold the match up: drop it.
    if (this.replay.on) this.endReplay();
    this.replayWant = null; m.holdDead = false;
    this.playing = false; this.hud.show(false);
    this.screens.thinking(m.userInnings() ? 'The computer bats for you…' : 'The computer bowls for you…');
    setTimeout(() => {
      const before = { runs: m.inn.runs, wkts: m.inn.wkts, balls: m.inn.balls, idx: m.innIndex };
      let events;
      try { events = m.autoplay(overs, nightForm(m)); } catch (err) {
        // Never leave the player stuck on the waiting card: hand the match back.
        console.error(err);
        this.autoBusy = false;
        this.screens.clear(); this.hud.show(true); this.playing = true; this.last = performance.now();
        this.flash?.('Autoplay could not finish those overs. Play on, or try again.');
        return;
      }
      this.autoBusy = false;
      this.screens.ticker(m, before, events, () => {
        this.screens.clear(); this.hud.show(true); this.playing = true; this.last = performance.now();
        this.stage.handle({ type: 'ready' });
        const end = events.find((e) => e.type === 'inningsbreak' || e.type === 'result');
        if (end) this.onEvent(end);
        else if (m.phase === 'overbreak' && m.userBowling()) this.pickBowler();
      });
    }, 60);
  }

  /** Things happening in the world around the match. */
  worldEvent(type) {
    this.sound.egg(type);
    if (type === 'train' && this.match?.cond.venueId === 'railway' && Math.random() < 0.35) this.hud.note('The night local rattles past the yard.', '', 2400);
  }

  /** Between overs the lane sometimes has other ideas. */
  betweenOvers(m) {
    if (!m.inn || m.inn.balls === 0 || m.nets && Math.random() < 0.5) return;
    const r = Math.random();
    if (!m.powerCut && r < 0.1) {
      m.powerCut = true; m.eggs.add('powercut');
      this.stage.world.powerCut(); this.sound.egg('powercut');
      this.hud.call('POWER CUT', caption('powercut'), 'plain', 2600);
    } else if (r > 0.9) {
      m.eggs.add('dog');
      this.stage.world.dogRun(); this.sound.egg('dog');
      this.hud.note(caption('dog'), '', 3200);
    }
  }
  quit() {
    if (this.cupMatch) {
      const cup = store.data.cup, t = userTie(cup);
      finishRound(cup, TEAMS, { winner: t.a === cup.user ? t.b : t.a, score: t.a === cup.user ? ['conceded', ''] : ['', 'conceded'] });
      store.save(); this.home(); this.screens.cup(); return;
    }
    this.home();
  }

  // ---- match events ---------------------------------------------------------------------------
  onEvent(e) {
    const m = this.match;
    this.stage.handle(e); this.sound.play(e, m); this.hud.handle(e, m);
    if (e.type === 'wall' && e.kind !== 'wall') m.eggs.add(e.kind);
    this.considerReplay(e, m);
    if (e.type === 'perfectover') m.eggs.add('perfectover');
    if (e.type === 'overstart') this.betweenOvers(m);
    if (e.type === 'overstart' && m.userBowling()) {
      const ask = () => { if (this.match === m && m.phase === 'overbreak' && !this.autoPicking) this.pickBowler(); };
      if (this.playing) ask();
    }
    if (e.type === 'inningsbreak') setTimeout(() => { if (this.match === m) this.screens.inningsBreak(m); }, 500);
    if (e.type === 'result') setTimeout(() => { if (this.match === m) this.finish(m); }, 1800);
  }

  finish(m) {
    this.playing = false;
    if (m.nets) { this.home(); return; }
    const beaten = m.cfg.superOver ? [] : recordMatch(store.data.records, m);
    const btn = this.screens.btn.bind(this.screens);
    let next, cupWin = false;
    if (this.cupMatch) {
      const cup = store.data.cup, t = userTie(cup);
      if (m.result.winner == null) {
        store.save();
        const cfg = { ...m.cfg, overs: 1, wickets: 2, cond: m.cond, superOver: true, main: m.cfg.main || m, title: 'One-over decider' };
        next = btn('.go', 'Play the one-over decider', () => this.start(cfg, 1 - m.innings[0].bat), { 'data-first': true });
      } else {
        const main = m.cfg.main || m, of = (i) => scoreText(main.innings.find((q) => q.bat === i));
        const score = t.a === cup.user ? [of(0), of(1)] : [of(1), of(0)];
        finishRound(cup, TEAMS, { winner: m.teams[m.result.winner].id, score });
        cupWin = cup.champion === cup.user;
        if (cupWin && !cup.rewarded) { cup.rewarded = true; store.data.records.cups++; }
        next = btn('.go', 'See the bracket', () => { this.home(); this.screens.cup(); }, { 'data-first': true });
      }
    } else if (m.cfg.daily) {
      const ch = m.cfg.daily, won = m.result.winner === m.user, mine = m.innings.find((i) => i.bat === m.user);
      const rec = (store.data.daily ??= {})[ch.key] ??= { tries: 0, won: false };
      rec.tries++; if (rec.tries === 1) rec.first = won;
      rec.last = { won, text: m.result.text, score: `${mine.runs}/${mine.wkts}`, balls: mine.balls };
      if (won) rec.won = true;
      next = [btn('', 'Main menu', () => this.home()), btn('.go', 'Back to the daily', () => { this.home(); this.screens.daily(); }, { 'data-first': true })];
    } else {
      next = [btn('', 'Main menu', () => this.home()), btn('.go', 'Play again', () => { const c = m.cfg; this.home(); this.toss({ ...c, cond: null }); }, { 'data-first': true })];
    }
    if (m.cfg.main) for (const k of m.eggs) m.cfg.main.eggs.add(k);
    const award = checkMatch(store.data, m.cfg.main || m, { cupWin });
    store.save();
    const extras = [
      ...award.achievements.map((id) => `Honour: ${ACHIEVEMENT_BY_ID[id]?.name || id}`),
      award.notes.length ? `Almanac: ${award.notes.length} new note${award.notes.length > 1 ? 's' : ''}` : '',
      award.achievements.includes('old-school') && store.data.unlocked.aun ? 'Aunty’s XI unlocked in All sides' : '',
    ].filter(Boolean);
    this.screens.result(m, beaten, next, extras);
  }

  // ---- loop -----------------------------------------------------------------------------------
  frame(t) {
    requestAnimationFrame((q) => this.frame(q));
    const dt = Math.min(0.05, (t - this.last) / 1000 || 0); this.last = t;
    this.step(dt);
  }
  // ---- replays ---------------------------------------------------------------------------------
  /** Highlights: lanterns, wickets, Easter-egg sixes and sixes of 70 metres or more. */
  /** Highlights: every six and eight, lanterns, Aunty's balcony, wickets and the lane's surprises. */
  considerReplay(e, m) {
    // A new ball forgets any highlight still waiting from the last one.
    if (e.type === 'release') { this.replayWant = null; m.holdDead = false; return; }
    if (this.settings.replays === false || !this.playing) return;
    // Only while that ball is still live or just dead; once the next ball is coming, it is too late.
    if (!['flight', 'play', 'dead'].includes(m.phase)) return;
    let kind = null;
    if (e.type === 'dead') kind = e.out ? ({ bowled: 'bowled', runout: 'runout', aunty: 'six' }[e.out] || 'caught') : e.lantern ? 'lantern' : e.boundary === 6 ? 'six' : null;
    if (e.type === 'wall' && !['wall', 'lost'].includes(e.kind)) kind = 'egg';
    if (!kind) return;
    const label = e.out === 'aunty' ? 'Aunty’s balcony'
      : { bowled: 'Bowled', runout: 'Run out', caught: m.outcome?.out === 'caught' ? 'Caught' : 'Wicket', lantern: e.golden ? 'The golden lantern' : 'Lantern', six: e.dist ? `${e.dist} metre six` : 'Six', egg: { window: 'Through the window', clock: 'The clock tower', sea: 'Into the harbour', train: 'On the night train' }[e.kind] || 'Six' }[kind];
    this.replayWant = { kind, label }; m.holdDead = true;
  }
  startReplay() {
    const m = this.match, w = this.replayWant; this.replayWant = null;
    if (!this.replay.start(w.kind, m)) { m.holdDead = false; return; }
    this.stage.beginReplay(w.kind, this.replay.frames.filter((f) => f.at >= this.replay.t0));
    this.replayTag.textContent = w.label;
    this.hud.root.hidden = true; this.hud.rail.show(false);
    this.replayFx.classList.add('on');
  }
  endReplay() {
    const m = this.match;
    this.replayFx.classList.remove('on');
    this.stage.endReplay();
    if (m) { m.holdDead = false; this.hud.show(true); }
  }

  step(dt) {
    const m = this.match;
    if (m && this.replay.on) {
      if (!this.playing) return void this.stage.update(0, {});
      const { view, events } = this.replay.step(dt);
      if (view) {
        this.stage.match = view;
        for (const e of events) this.stage.replayEvent(e);
        this.stage.update(dt * REPLAY_SPEED, {});
        this.stage.match = m;
      }
      if (!this.replay.on) this.endReplay();
      return;
    }
    const scale = m && this.playing ? this.stage.timeScale(dt) : 1;
    if (m && this.playing) {
      if (m.userBowling()) steerTarget(m, this.aimVec(), dt);
      m.update(dt * scale);
      const events = m.drain();
      this.replay.record(m, events, dt * scale);
      for (const e of events) this.onEvent(e);
      if (this.replayWant && m.phase === 'dead' && m.phaseT >= (m.pause || 0) - 0.05) this.startReplay();
      if (m.inn) this.hud.update(m);
    }
    this.touch.update(m, this.playing && !this.screens.root.childNodes.length);
    this.stage.update(dt * (m && !this.playing && m.phase !== 'done' ? 0.25 : scale), { aim: m && m.userBatting() ? this.aimAngle() : null });
  }
}

/** PC only for now: a phone or tablet with no mouse or trackpad gets a note instead of the game. */
function phoneOnly() {
  const coarse = matchMedia('(pointer: coarse)').matches, fine = matchMedia('(any-pointer: fine)').matches;
  return coarse && !fine;
}

async function boot() {
  const box = document.getElementById('boot');
  if (phoneOnly()) {
    box.classList.add('pconly');
    box.replaceChildren(h('div',
      h('b', 'Lantern League'),
      h('p', 'This game is built for a computer with a keyboard, for now. A phone version is on the way.'),
      h('p', 'Open this same link on a PC or Mac to play.'),
      h('a', { href: REPO_URL }, 'See the project on GitHub')));
    return;
  }
  try {
    await Promise.race([Promise.all(['30px Bungee', '700 18px Mukta'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]);
    window.game = new Game();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {});
    box.classList.add('gone'); setTimeout(() => box.remove(), 600);
  } catch (err) {
    console.error(err);
    box.firstElementChild.textContent = 'Lantern League needs WebGL. Try a current version of Chrome, Edge, Firefox or Safari.';
  }
}
boot();
