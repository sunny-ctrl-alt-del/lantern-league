import { h, badge, overText, wagonWheel, wagonKey, worm, svg } from './dom.js';
import { TEAMS, teamById, teamRating, visibleTeams, TEAM_GROUPS } from '../data/teams.js';
import { PITCHES, WEATHERS, VENUES, makeConditions, conditionsProfile } from '../sim/conditions.js';
import { wicketsFor } from '../sim/constants.js';
import { dailyChallenge, dailyTitle, dailyStreak, dayKey } from '../sim/daily.js';
import { DIFFICULTY } from '../sim/batting.js';
import { roundNames, cupRoundCount, cupSize, roundConditions, userTie } from '../sim/cup.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { STYLE } from './hud.js';
import { runRate } from '../sim/match.js';
import { VERSION } from '../version.js';

const bulb = (c) => c === 'W' || c === 'NbW' ? 'bw' : /Wd|Nb/.test(c) ? 'bx' : +c >= 6 ? 'b6' : +c >= 4 ? 'b4' : +c > 0 ? 'b1' : 'b0';

/**
 * The computer's call after winning the toss, and the reason it gives. Conditions lean its choice
 * but never fix it, so over many matches you bat first about as often as you bowl first.
 * `u` is a fair random number from 0 to 1.
 */
export function tossChoice(cond, u) {
  const lean = cond.weatherId === 'dew' ? -0.15 : cond.weatherId === 'breeze' ? -0.1 : 0;
  const pitch = cond.pitchId === 'dusty' || cond.pitchId === 'damp' ? 0.15 : cond.pitchId === 'concrete' ? 0.05 : 0;
  const bat = u < 0.5 + lean + pitch;
  const why = bat
    ? (pitch > 0.1 ? 'This pitch will only get slower and grip more, so they want runs on the board.' : 'They want to put a total up and make you chase it.')
    : (lean < -0.12 ? 'The dew will turn the ball to soap later on, so they would rather chase.' : lean < 0 ? 'The breeze will swing the new ball, so they want it first.' : 'They like to know what they are chasing.');
  return { bat, why };
}

const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const lastName = (name) => name.split(' ').pop();

export const CREDIT = 'All teams and players are affectionate fictional aliases; no official licence.';
export const REPO = 'https://github.com/sunny-ctrl-alt-del/lantern-league';
/** Plain-words forms on GitHub, so players can help build the game. */
export const IDEA_URL = `${REPO}/issues/new?template=1-idea.yml`;
export const BUG_URL = `${REPO}/issues/new?template=3-bug.yml&version=${encodeURIComponent(VERSION)}`;
const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);

/** Full-screen panels. Each function returns a .screen element. */
export class Screens {
  constructor(root, game) { this.root = root; this.game = game; this.store = game.store; this.hud = game.hud; }
  show(el) { this.hud.root.hidden = true; this.root.replaceChildren(el); el.scrollTop = 0; (el.querySelector('[data-first]') || el.querySelector('button'))?.focus({ preventScroll: true }); }
  clear() { this.root.replaceChildren(); if (this.game.playing && this.game.match?.inn) this.hud.show(true); }
  btn(cls, text, fn, attrs = {}) { return h('button.btn' + cls, { ...attrs, onclick: () => { this.game.sound.unlock(); this.game.sound.click(); fn(); } }, text); }
  wrap(cls, ...kids) { return h('section.screen.dim.center', h('div.label' + cls, ...kids)); }

  title() {
    const g = this.game, cup = this.store.data.cup;
    const live = cup && !cup.champion && teamById(cup.user);
    this.show(h('section.screen.title',
      h('div',
        h('h1', { onclick: () => this.titleTap() }, 'Lantern', h('span', 'League')),
        h('p.tag', 'Night cricket in the lane. Clear the rope, light the lanterns, and stay away from Aunty’s balcony.'),
        h('div.menu',
          this.btn('.go', 'Quick match', () => this.setup('quick'), { 'data-first': true }),
          this.btn('.hot', live ? 'Continue cup' : 'Lantern Cup', () => (live ? this.cup() : this.setup('cup'))),
          this.btn('.cool', this.store.data.daily?.[dayKey()]?.won ? 'Daily challenge ✓' : 'Daily challenge', () => this.daily()),
          this.btn('', 'Nets', () => this.setup('nets')),
          this.btn('', 'Almanac', () => this.almanac()),
          this.btn('', 'Records', () => this.records()),
          this.btn('', 'How to play', () => this.help(() => this.title())),
          this.btn('', 'Settings', () => this.settings(() => this.title()))),
        h('p.foot', 'Lantern League is an original game, and its open-source code is ', out(REPO, 'on GitHub'), '. ', CREDIT),
        h('p.foot.save', 'Your records, almanac, honours and cup run are saved in this browser. Back them up from Settings.'),
        h('p.foot.links', out(IDEA_URL, '💡 Suggest an idea'), out(BUG_URL, 'Report a bug'), h('span', `Build ${VERSION}`)))));
    g.sound.music(true);
  }

  titleTap() {
    const g = this.game;
    g.titleTaps = (g.titleTaps || 0) + 1;
    if (g.titleTaps === 3) g.flash?.('The lanterns flicker. Somebody on the wall is counting.');
    if (g.titleTaps >= 7) { g.titleTaps = 0; g.discover?.('title'); }
  }

  setup(mode) {
    this.mode = mode;
    const s = this.store.data.settings, all = visibleTeams(this.store.data.unlocked);
    const valid = (id) => all.some((t) => t.id === id);
    const fallback = all[0]?.id || TEAMS[0].id;
    const startTeam = valid(s.team) ? s.team : fallback;
    const startObj = teamById(startTeam);
    const circuits = [['all', 'All sides'], ...TEAM_GROUPS.map((g) => [g.id, g.name])];
    const startCircuit = circuits.some(([id]) => id === s.circuit) ? s.circuit : (startObj?.group === 'secret' ? 'all' : startObj?.group || 'world');
    const st = this.pick ??= { team: startTeam, opp: all.find((t) => t.id !== startTeam)?.id || fallback, overs: s.overs, difficulty: s.difficulty, venue: 'chowk', pitch: '', weather: 'clear', circuit: startCircuit };
    if (!valid(st.team)) st.team = startTeam;
    if (!valid(st.opp) || st.opp === st.team) st.opp = all.find((t) => t.id !== st.team)?.id || st.team;
    if (!circuits.some(([id]) => id === st.circuit)) st.circuit = startCircuit;
    this.slot ??= 'team';
    const render = () => {
      const pool = all.filter((t) => st.circuit === 'all' || t.group === st.circuit);
      if (!pool.length) { st.circuit = 'all'; return render(); }
      const two = mode !== 'cup';
      if (!two) this.slot = 'team';
      if (!pool.some((t) => t.id === st.team) && this.slot === 'team') st.team = pool[0].id;
      if (two && st.opp === st.team) st.opp = (all.find((t) => t.id !== st.team) || { id: st.team }).id;
      const team = teamById(st.team), opp = teamById(st.opp);
      const n = cupSize(pool.length), rounds = Math.round(Math.log2(n));
      const circuitName = circuits.find(([id]) => id === st.circuit)?.[1] || 'circuit';
      const keep = { page: this.root.querySelector('.screen')?.scrollTop || 0, list: this.root.querySelector('.tscroll')?.scrollTop || 0 };
      const pick = (key, id) => { st[key] = id; this.game.sound.click(true); render(); };
      // One row of buttons per choice. Labels only: what a choice means shows on hover.
      const seg = (key, list) => h('div.seg', { role: 'group' }, list.map(([id, label, tip]) => h('button', { 'aria-pressed': String(st[key] === id), title: tip || '', onclick: () => pick(key, id) }, h('b', label))));
      const about = (text) => h('p.about', text);
      const slotCard = (key, label) => {
        const t = teamById(st[key]), r = teamRating(t);
        return h('button.slot' + (this.slot === key ? '.on' : ''), { 'aria-pressed': String(this.slot === key), title: `${t.line}\nBat ${r.bat} · Power ${r.power} · Bowl ${r.bowl} · Field ${r.field}`, onclick: () => { this.slot = key; this.game.sound.click(true); render(); } },
          badge(t, 44), h('span.slotlabel', label), h('b', t.name));
      };
      const choose = (t) => {
        this.game.sound.click(true);
        if (!two) { st.team = t.id; return render(); }
        const other = this.slot === 'team' ? 'opp' : 'team';
        if (st[other] === t.id) st[other] = st[this.slot];        // picking the other side's team swaps them
        st[this.slot] = t.id;
        if (this.slot === 'team' && !this.pickedOpp) this.slot = 'opp'; else this.pickedOpp = true;
        render();
      };
      const filters = h('div.filters', { role: 'group', 'aria-label': 'Competition' }, circuits.map(([id, label]) => h('button.filter', {
        'aria-pressed': String(st.circuit === id), onclick: () => { st.circuit = id; this.game.sound.click(true); render(); },
      }, label, h('small', all.filter((t) => id === 'all' || t.group === id).length))));
      const list = h('div.tlist', pool.map((t) => {
        const r = teamRating(t), avg = Math.round((r.bat + r.power + r.bowl + r.field) / 4);
        const tag = t.id === st.team ? h('span.who', 'You') : two && t.id === st.opp ? h('span.who.opp', 'Them') : '';
        return h('button.trow', { 'aria-pressed': String(t.id === st[this.slot]), title: `${t.line}\nBat ${r.bat} · Power ${r.power} · Bowl ${r.bowl} · Field ${r.field}`, onclick: () => choose(t) }, badge(t, 30), h('span', h('b', t.name)), tag, h('span.rate.num', avg));
      }));
      const sideName = mode === 'nets' ? 'Bowling at you' : 'Opposition';
      const col1 = h('section.col',
        h('h3.step', h('i', '1'), two ? 'The sides' : 'Your side'),
        two ? h('div.slots', slotCard('team', 'Your side'), h('span.vs', 'v'), slotCard('opp', sideName)) : h('div.slots.one', slotCard('team', 'Your side')),
        filters, h('div.tscroll', list), this.squadPanel(teamById(st[this.slot])));
      const col2 = h('section.col',
        h('h3.step', h('i', '2'), 'The match'),
        mode === 'nets' ? '' : [h('h4', 'Overs each'), seg('overs', [2, 5, 8, 10].map((o) => [o, String(o), `${o} overs a side, ${wicketsFor(o)} wickets`]))],
        h('h4', 'Difficulty'), seg('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name, d.blurb])),
        mode === 'nets' ? '' : this.houseRules());
      const local = PITCHES[VENUES[st.venue].pitch];
      const col3 = two ? h('section.col',
        h('h3.step', h('i', '3'), 'The night'),
        h('h4', 'Ground'), seg('venue', Object.entries(VENUES).map(([k, v]) => [k, v.name.split(' ')[0], `${v.name}: ${v.blurb}`])),
        h('h4', 'Pitch'), seg('pitch', [['', 'Local', `${local.name}, as usual here: ${local.blurb}`], ...Object.keys(PITCHES).map((k) => [k, { concrete: 'Concrete', dusty: 'Dusty', matting: 'Matting', damp: 'Damp' }[k], `${PITCHES[k].name}: ${PITCHES[k].blurb}`])]),
        h('h4', 'Weather'), seg('weather', Object.keys(WEATHERS).map((k) => [k, { clear: 'Clear', dew: 'Dew', breeze: 'Breeze', haze: 'Haze' }[k], WEATHERS[k].blurb])))
        : h('section.col',
          h('h3.step', h('i', '3'), 'The draw'),
          about(`${n} sides · ${rounds} knockout round${rounds === 1 ? '' : 's'}`),
          h('div.drawnote', badge(team, 52), h('span', h('b', team.name))));
      const summary = mode === 'cup' ? `${team.name} · ${n}-side cup · ${st.overs} overs · ${DIFFICULTY[st.difficulty].name}`
        : mode === 'nets' ? `${team.name} in the nets v ${opp.name} · ${DIFFICULTY[st.difficulty].name} · ${VENUES[st.venue].name}`
          : `${team.name} v ${opp.name} · ${st.overs} overs, ${wicketsFor(st.overs)} wickets · ${DIFFICULTY[st.difficulty].name} · ${VENUES[st.venue].name}`;
      const go = this.btn('.go', mode === 'cup' ? 'Draw the cup' : mode === 'nets' ? 'Start batting' : 'Go to the toss', () => {
        Object.assign(s, { team: st.team, overs: st.overs, difficulty: st.difficulty, circuit: st.circuit }); this.store.save();
        const pitch = st.pitch || undefined;
        if (mode === 'cup') this.game.startCup(st);
        else if (mode === 'nets') this.game.startNets({ ...st, pitch });
        else this.game.toss({ teams: [team, opp], overs: st.overs, difficulty: st.difficulty, venue: st.venue, pitch, weather: st.weather });
      }, { 'data-first': true });
      this.show(h('section.screen.dim.center', h('div.label.setup',
        h('div.setuphead', h('h2', { quick: 'Quick match', cup: 'Lantern Cup', nets: 'Nets' }[mode])),
        h('div.setupgrid' + (two ? '' : '.cupgrid'), col1, col2, col3),
        h('div.setupfoot', this.btn('', 'Back', () => this.title()), h('span.summary', summary), go))));
      const el = this.root.querySelector('.screen'); if (el) el.scrollTop = keep.page;
      const ls = this.root.querySelector('.tscroll'); if (ls) ls.scrollTop = keep.list;
    };
    render();
  }

  /** Today's challenge: everybody plays the same one. */
  daily() {
    const key = dayKey(), ch = dailyChallenge(key, TEAMS), you = teamById(ch.you), them = teamById(ch.them);
    const all = this.store.data.daily || {}, rec = all[key], streak = dailyStreak(all, key);
    const date = new Date(key + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const v = VENUES[ch.venue], p = PITCHES[ch.pitch], w = WEATHERS[ch.weather];
    const story = ch.kind === 'chase'
      ? `${them.name} made ${ch.runs}/${ch.wkts} in ${ch.overs} overs. You are ${you.name}, with ${wicketsFor(ch.overs)} wickets to get ${ch.runs + 1}.`
      : `You are ${you.name}, and you made ${ch.runs}/${ch.wkts} in ${ch.overs} overs. Keep ${them.name} under ${ch.runs + 1}.`;
    const status = !rec ? 'Not played yet today.'
      : rec.won ? `Done: ${rec.last?.won ? rec.last.text : 'won'}${rec.first ? ', first try.' : `, after ${rec.tries} tries.`}`
        : `Not won yet after ${rec.tries} ${rec.tries === 1 ? 'try' : 'tries'}. Have another go.`;
    const share = rec ? this.btn('', 'Share', async () => {
      const text = `Lantern League Daily #${ch.number}: ${dailyTitle(ch)}\n${rec.won ? '✅ Won' : '❌ Not yet'}${rec.last ? ` (${rec.last.score})` : ''}${rec.won && rec.first ? ', first try' : ''}\n🔥 Streak: ${streak} day${streak === 1 ? '' : 's'}\n${REPO.replace('github.com/sunny-ctrl-alt-del', 'sunny-ctrl-alt-del.github.io')}/?play=daily`;
      try {
        if (navigator.share) await navigator.share({ title: 'Lantern League Daily', text });
        else { await navigator.clipboard.writeText(text); share.textContent = 'Copied'; setTimeout(() => { share.textContent = 'Share'; }, 1600); }
      } catch { /* cancelled */ }
    }) : '';
    this.show(this.wrap('.slim.dailycard',
      h('p.dailydate', `Daily challenge #${ch.number} · ${date}`),
      h('div.headline', badge(you, 62), h('h2', dailyTitle(ch)), badge(them, 62)),
      h('p.sub', story),
      h('div.setting', h('span', h('b', `${v.name}, ${p.name.toLowerCase()}, ${w.name.toLowerCase()}`), h('small', `Street difficulty. ${p.blurb}`))),
      this.tonight(makeConditions({ venue: ch.venue, pitch: ch.pitch, weather: ch.weather })),
      h('div.dailystat', h('span', status), h('b', `Streak: ${streak} day${streak === 1 ? '' : 's'}`)),
      h('p.about', 'Everybody gets the same challenge today. A new one arrives at midnight. Share your result and see how your friends get on.'),
      h('div.row.between', this.btn('', 'Back', () => this.title()), h('div.row', share, this.btn('.go', rec ? 'Play again' : 'Play', () => this.game.startDaily(), { 'data-first': true })))));
  }

  /** What a set of conditions favours, as five-dot scales. */
  tonight(cond) {
    const p = conditionsProfile(cond);
    const pips = (n) => h('span.pips', { 'aria-label': `${n} of 5` }, [1, 2, 3, 4, 5].map((i) => h('i' + (i <= n ? '.on' : ''))));
    return h('div.tonight', h('b', p.label), ...[['Runs', p.runs], ['Sixes', p.sixes], ['Pace', p.pace], ['Spin', p.spin]].map(([n, v]) => h('span.pip', n, pips(v))));
  }

  /** House rules, switched on and off before a match. */
  houseRules() {
    const s = this.store.data.settings;
    const rule = (key, name, sub) => h('button.rule', { 'aria-pressed': String(s[key] !== false), title: sub, onclick: (e) => { s[key] = s[key] === false; e.currentTarget.setAttribute('aria-pressed', String(s[key])); this.store.save(); this.game.sound.click(true); } }, h('b', name));
    return h('div', h('h4', 'House rules'), h('div.rules',
      rule('lanterns', 'Lanterns', 'Hit one on the full: six becomes eight, and it falls.'),
      rule('aunty', 'Aunty’s balcony', 'Land one on it on the full and you are out.')));
  }

  squadPanel(team) {
    if (!team?.squad?.length) return '';
    const rows = team.squad.map((name, si) => {
      const p = team.players.find((q) => q.squadIndex === si);
      return h('div.squadrow' + (p ? '.xi' : ''), h('span', name), h('small', p ? `${p.role === 'bat' ? 'Batter' : p.role === 'all' ? 'All-rounder' : 'Bowler'}${p.style ? ' · ' + STYLE[p.style] : ''}` : 'Reserve'));
    });
    return h('details.squadbox', h('summary', `Full squad · ${team.squad.length}`), h('div.squadlist', rows));
  }

  /**
   * A fair coin: heads or tails, from the browser's own random source. The winner chooses;
   * if that is the computer, it says why.
   */
  toss(cfg, done) {
    const v = VENUES[cfg.venue];
    const cond = cfg.cond || makeConditions({ venue: cfg.venue, pitch: cfg.pitch, weather: cfg.weather });
    const coin = h('div.coin', { 'aria-hidden': 'true' }, h('div.face.heads', h('span', 'H')), h('div.face.tails', h('span', 'T')));
    const out = h('div.tossout', { 'aria-live': 'polite' });
    const g = this.game;
    const call = (pick) => {
      for (const b of row.querySelectorAll('button')) b.disabled = true;
      const r = new Uint32Array(1); crypto.getRandomValues(r);
      const face = r[0] & 1 ? 'Heads' : 'Tails', won = face === pick;
      coin.className = 'coin spin-' + face.toLowerCase();
      g.sound.egg?.('toss');
      setTimeout(() => {
        g.sound.egg?.('coin');
        if (won) {
          out.replaceChildren(h('h2', `${face}! You win the toss`), h('p.sub', 'Your call. What will you do?'),
            h('div.row', this.btn('.go', 'Bat first', () => done(0), { 'data-first': true }), this.btn('.cool', 'Bowl first', () => done(1))));
        } else {
          const u = new Uint32Array(1); crypto.getRandomValues(u);
          const ai = tossChoice(cond, u[0] / 2 ** 32);
          out.replaceChildren(h('h2', `${face}. ${cfg.teams[1].name} win the toss`), h('p.sub', `They ${ai.bat ? 'bat' : 'bowl'} first.`),
            h('div.row', this.btn('.go', ai.bat ? 'Take the field' : 'Pad up', () => done(ai.bat ? 1 : 0), { 'data-first': true })));
        }
        out.querySelector('[data-first]')?.focus({ preventScroll: true });
      }, 1350);
    };
    const row = h('div.row', this.btn('.go', 'Heads', () => call('Heads'), { 'data-first': true }), this.btn('.cool', 'Tails', () => call('Tails')));
    this.show(this.wrap('.slim', h('div.headline', badge(cfg.teams[0], 62), h('h2', `${cfg.teams[0].name} v ${cfg.teams[1].name}`), badge(cfg.teams[1], 62)),
      h('p.sub', `${cfg.title ? cfg.title + ' · ' : ''}${cfg.overs} overs · ${v.name}`),
      h('div.tossbox', coin, h('div', h('h3', 'Call it'), row)), out));
  }

  /** Let the computer bowl for you: choose how many overs, then watch the scorecard run. */
  autoPick(m, back) {
    // While this is open the match waits, and the start of an over must not jump to the bowler list.
    this.game.autoPicking = true; this.game.playing = false;
    const leave = () => { this.game.autoPicking = false; back(); };
    const left = Math.ceil(m.ballsLeft() / 6), batting = m.userInnings(), mid = m.inn.balls % 6 !== 0;
    const counts = left <= 6 ? Array.from({ length: left }, (_, i) => i + 1) : [1, 2, 3, 5, left];
    this.show(this.wrap('.slim', h('h2', batting ? 'Autoplay the batting' : 'Autoplay the bowling'), h('p.sub', `The computer ${batting ? 'bats' : 'bowls'} for ${batting ? m.batTeam.name : m.bowlTeam.name}. ${m.target ? `${m.batTeam.name} need ${Math.max(0, m.target - m.inn.runs)} from ${m.ballsLeft()} balls.` : `${m.batTeam.name} are ${m.inn.runs}/${m.inn.wkts}.`} It could go either way: a big night or a collapse.`),
      h('h3', 'How many overs?'),
      h('div.picks.autopicks', counts.map((n, i) => this.btn(i === counts.length - 1 ? '.go' : '', n === left ? (left === 1 && mid ? 'Rest of this over' : `All ${n} left`) : mid ? (n === 1 ? 'Rest of this over' : `This over + ${n - 1} more`) : `${n} over${n === 1 ? '' : 's'}`, () => this.game.autoplay(n), i === counts.length - 1 ? { 'data-first': true } : {}))),
      h('div.row.end', this.btn('', batting ? 'I’ll bat myself' : 'I’ll bowl myself', leave))));
  }

  /** Thinking: shown for the moment it takes to play the overs out. */
  thinking(text) { this.show(this.wrap('.slim.thinking', h('div.spinner', { 'aria-hidden': 'true' }), h('h2', text))); }

  /** The scorecard in fast-forward: every ball of the autoplayed overs, then a summary. */
  ticker(m, before, events, done) {
    const inn = m.innings[before.idx], t = m.teams[inn.bat];
    const balls = events.filter((e) => e.type === 'dead');
    let runs = before.runs, wkts = before.wkts, legal = before.balls, i = 0;
    // The summary counts every ball, however far the playback got before a skip.
    const sixes = balls.filter((e) => e.boundary === 6).length, fours = balls.filter((e) => e.boundary === 4).length, lost = balls.filter((e) => e.out).length;
    const score = h('div.tick-score.num'), ov = h('div.tick-overs.num'), bulbs = h('div.over.tick-bulbs'), line = h('div.tick-line'), bar = h('i');
    let over = [];
    const paint = () => {
      score.replaceChildren(`${t.short} ${runs}`, h('small', `/${wkts}`));
      ov.textContent = `${overText(legal)} / ${m.overs} ov${m.target && before.idx === 1 ? ` · need ${Math.max(0, m.target - runs)}` : ''}`;
      bulbs.replaceChildren(...Array.from({ length: Math.max(6, over.length) }, (_, k) => { const c = over[k]; return h('div.bulb' + (c != null ? '.' + bulb(c) : ''), c ?? ''); }));
      bar.style.width = (balls.length ? i / balls.length * 100 : 100) + '%';
    };
    const step = () => {
      const e = balls[i++];
      if (!e) return finish();
      if (over.length >= 6 && over.filter((c) => !/Wd|Nb/.test(c)).length >= 6) over = [];
      runs += e.total; if (e.out) wkts++; if (e.legal) legal++;
      over.push(e.code);
      line.textContent = e.out ? `WICKET! ${e.out === 'runout' ? 'Run out' : e.out === 'aunty' ? 'Aunty’s balcony' : e.out[0].toUpperCase() + e.out.slice(1)}` : e.lantern ? 'LANTERN! 8' : e.boundary === 6 ? 'SIX' : e.boundary === 4 ? 'FOUR' : e.wide ? 'Wide' : e.noball ? 'No-ball' : e.runs ? `${e.runs} run${e.runs > 1 ? 's' : ''}` : 'Dot ball';
      line.className = 'tick-line ' + (e.out ? 'w' : e.boundary ? 'b' : '');
      this.game.sound.egg?.(e.out || e.boundary ? 'coin' : 'tick');
      paint();
      this.tickT = setTimeout(step, per);
    };
    const finish = () => {
      clearTimeout(this.tickT); i = balls.length;
      runs = inn.runs; wkts = inn.wkts; legal = inn.balls; paint();
      const made = inn.runs - before.runs, n = inn.balls - before.balls;
      line.className = 'tick-line'; line.textContent = `${overText(n)} overs: ${made} run${made === 1 ? '' : 's'}, ${lost} wicket${lost === 1 ? '' : 's'}, ${sixes} six${sixes === 1 ? '' : 'es'}, ${fours} four${fours === 1 ? '' : 's'}.`;
      skip.replaceWith(go); go.focus({ preventScroll: true });
    };
    const per = Math.max(55, Math.min(170, 5200 / Math.max(1, balls.length)));
    const skip = this.btn('', 'Skip to the end', finish), go = this.btn('.go', 'Continue', () => { clearTimeout(this.tickT); done(); });
    paint();
    this.show(this.wrap('.slim.ticker', h('p.sub', `Autoplay · ${t.name} batting`), score, ov, h('div.tick-bar', bar), bulbs, line, h('div.row.end', skip)));
    this.tickT = setTimeout(step, 400);
  }

  bowlers(m, done) {
    const inn = m.inn, over = Math.floor(inn.balls / 6);
    const list = m.bowlerOptions().sort((a, b) => b.ok - a.ok || b.p.bowl - a.p.bowl);
    // Click a bowler to choose, then confirm. A double-click goes straight in.
    let sel = list.find((o) => o.ok && o.i === m.suggested) || list.find((o) => o.ok);
    const go = (o) => { if (!o) return; this.game.sound.click(); this.clear(); done(o.i); };
    const confirm = this.btn('.go', '', () => go(sel), { 'data-first': true });
    const label = () => { confirm.textContent = sel ? `${lastName(sel.p.name)} to bowl` : 'Choose a bowler'; confirm.disabled = !sel; };
    const rows = list.map((o) => h('button.pick' + (o.i === m.suggested ? '.best' : ''), {
      disabled: !o.ok, 'aria-pressed': String(o === sel),
      onclick: () => { sel = o; this.game.sound.click(true); rows.forEach((r, k) => r.setAttribute('aria-pressed', String(list[k] === sel))); label(); },
      ondblclick: () => go(o),
    },
      h('span', h('b', o.p.name), h('br'), h('small', `${o.p.arm === 'L' ? 'Left-arm ' : ''}${STYLE[o.p.style]}${o.i === m.lastBowler ? ', bowled the last over' : !o.ok ? ', bowled out' : ''}`)),
      h('span', 'Skill ', h('span.num', o.p.bowl)), h('span.num', o.balls ? `${o.wkts}/${o.runs} (${overText(o.balls)})` : '–')));
    label();
    this.show(this.wrap('.slim', h('h2', `Over ${over + 1}`), h('p.sub', `${m.batTeam.name} ${inn.runs}/${inn.wkts}${m.target ? `, chasing ${m.target}` : ''}. Who bowls?`),
      h('div.picks', rows),
      h('div.row.end', { style: { marginTop: '12px' } }, this.btn('.cool', 'Autoplay overs…', () => this.autoPick(m, () => { this.game.playing = true; this.bowlers(m, done); })), confirm),
    ));
  }

  card(m, k) {
    const inn = m.innings[k], t = m.teams[inn.bat], bt = m.teams[1 - inn.bat];
    const dnb = t.players.map((_, i) => i).filter((i) => !inn.order.includes(i));
    const bowlers = Object.entries(inn.bowl).filter(([, b]) => b.balls || b.runs || b.wkts || b.wides || b.noballs);
    const totalRow = h('tr.total', h('td', `Extras ${inn.extras} (w ${inn.wides}, nb ${inn.noballs})`), h('td.r', { colspan: 5 }, `${inn.runs}/${inn.wkts} (${overText(inn.balls)} ov, RR ${runRate(inn.runs, inn.balls).toFixed(2)})`));
    return h('div', h('div.scroll-x', h('table',
      h('tr', h('th', t.name), h('th.r', 'R'), h('th.r', 'B'), h('th.r', '4s'), h('th.r', '6s'), h('th.r', 'SR')),
      inn.order.map((i) => { const s = inn.bats[i]; return h('tr', h('td', t.players[i].name, h('small', s.how + (s.lanterns ? `, ${s.lanterns} lantern${s.lanterns > 1 ? 's' : ''}` : ''))), h('td.r', h('b', s.runs)), h('td.r', s.balls), h('td.r', s.fours), h('td.r', s.sixes), h('td.r', s.balls ? Math.round(s.runs / s.balls * 100) : '–')); }),
      totalRow)),
    dnb.length ? h('p', { style: { marginTop: '8px', fontSize: '14px' } }, h('b', 'Did not bat: '), dnb.map((i) => t.players[i].name).join(', ')) : '',
    h('h3', 'Bowling'), h('div.scroll-x', h('table', h('tr', h('th', bt.name), h('th.r', 'O'), h('th.r', 'M'), h('th.r', 'R'), h('th.r', 'W'), h('th.r', 'Dots'), h('th.r', 'Econ')),
      bowlers.length ? bowlers.map(([i, b]) => h('tr', h('td', bt.players[i].name), h('td.r', overText(b.balls)), h('td.r', b.maidens || 0), h('td.r', b.runs), h('td.r', h('b', b.wkts)), h('td.r', b.dots), h('td.r', b.balls ? (b.runs / b.balls * 6).toFixed(1) : '–'))) : h('tr', h('td', { colspan: 7, style: { color: '#6d5a6e' } }, 'No bowling yet.')))),
    inn.partnerships?.length ? [h('h3', 'Partnerships'), h('div.scroll-x', h('table',
      h('tr', h('th', 'Wkt'), h('th', 'Pair'), h('th.r', 'Runs'), h('th.r', 'Balls')),
      inn.partnerships.map((p, i) => h('tr', h('td', ORD[i] || `${i + 1}th`), h('td', `${lastName(t.players[p.a].name)} & ${lastName(t.players[p.b].name)}`, h('small', `${p.aRuns} + ${p.bRuns}`)), h('td.r', h('b', p.runs)), h('td.r', p.balls || '–')))))] : '',
    inn.fow.length ? h('p', { style: { marginTop: '10px', fontSize: '14px' } }, h('b', 'Fall of wickets: '), inn.fow.map((f) => `${f.runs}-${f.wkts} (${f.name.split(' ').pop()}, ${overText(f.balls)})`).join(', ')) : '');
  }
  wheelView(m, k) {
    const inn = m.innings[k], t = m.teams[inn.bat], box = h('div');
    let only = null;
    const draw = () => box.replaceChildren(
      h('div.opts', { style: { marginBottom: '10px' } }, [[null, 'Everyone'], ...inn.order.filter((i) => inn.shots.some((s) => s.bat === i)).map((i) => [i, t.players[i].name.split(' ').pop()])].map(([i, n]) => h('button.opt', { 'aria-pressed': String(only === i), onclick: () => { only = i; draw(); } }, n))),
      wagonWheel(inn, t, m.cond, { only, size: 330 }), wagonKey(), h('p', { style: { fontSize: '14px', marginTop: '6px' } }, 'Seen from above with the striker at the bottom. Pink on the rim is Aunty’s balcony.'));
    draw();
    return box;
  }
  /** Tabs shared by the innings break, pause and result screens. */
  report(m) {
    const box = h('div'), bar = h('div.tabs', { role: 'tablist' });
    const views = m.innings.flatMap((inn, k) => [[`${m.teams[inn.bat].short} card`, () => this.card(m, k)], [`${m.teams[inn.bat].short} wheel`, () => this.wheelView(m, k)]]);
    views.push(['Run race', () => worm(m)]);
    const go = (i) => { [...bar.children].forEach((b, q) => b.setAttribute('aria-selected', String(q === i))); box.replaceChildren(views[i][1]()); };
    views.forEach(([n], i) => bar.append(h('button.tab', { role: 'tab', onclick: () => go(i) }, n)));
    go(0);
    return h('div', bar, box);
  }

  inningsBreak(m) {
    const i = m.innings[0], t = m.teams[i.bat], c = m.teams[1 - i.bat];
    const need = m.target, rrr = need / Math.max(1, m.totalBalls) * 6;
    this.show(this.wrap('.wide', h('div.headline', badge(t, 62), h('h2', `${t.name} make ${i.runs}`)), h('p.sub', `${c.name} need ${need} from ${m.totalBalls} balls. That is ${rrr.toFixed(2)} an over.`), this.report(m),
      h('div.row.end', m.user == null || m.nets ? '' : this.btn('.cool', m.user === i.bat ? 'Autoplay the bowling' : 'Autoplay the batting', () => {
        this.game.beginSecond(m);
        this.autoPick(m, m.user === i.bat ? () => { this.game.playing = true; this.game.pickBowler(); } : () => this.game.resume());
      }),
        this.btn('.go', m.user === 1 - i.bat ? 'Start the chase' : 'Defend it', () => { this.clear(); this.game.beginSecond(m); }, { 'data-first': true }))));
  }

  result(m, beaten, next, extras = []) {
    const w = m.result.winner, win = w === m.user, t = m.teams[w ?? m.user];
    const perfect = m.perfects ? h('span.chip', { style: { background: '#17c3b2' } }, `${m.perfects} perfect${m.perfects === 1 ? '' : 's'} timed`) : '';
    const score = m.innings.map((i) => `${m.teams[i.bat].short} ${i.runs}/${i.wkts}`).join(' · ');
    const shareBtn = (navigator.share || navigator.clipboard) ? this.btn('', 'Share result', async () => {
      const text = `${m.result.text} — ${score}. Lantern League, night gully cricket.`;
      try {
        if (navigator.share) await navigator.share({ title: 'Lantern League', text, url: location.href });
        else { await navigator.clipboard.writeText(`${text} ${location.href}`); shareBtn.textContent = 'Copied'; setTimeout(() => { shareBtn.textContent = 'Share result'; }, 1600); }
      } catch { /* the player cancelled the share sheet */ }
    }) : null;
    this.show(this.wrap('.wide', h('div.headline', badge(t, 70), h('div', h('h2', m.result.text), h('p', w == null ? 'Nobody blinked.' : win ? 'Drums in the lane tonight.' : 'The lane will remember. For a day or two.'))),
      h('div.scoreline', m.innings.map((i) => h('div', h('span', m.teams[i.bat].name), h('span.num', `${i.runs}/${i.wkts} `, h('small', `(${overText(i.balls)})`))))),
      h('div.chips', { style: { margin: '12px 0 14px' } }, h('span.chip', `Player of the match: ${m.result.player.name}`), perfect, beaten.map((b) => h('span.chip', { style: { background: '#ffb01f' } }, `New record: ${b}`)), extras.map((x) => h('span.chip', { style: { background: '#17c3b2' } }, x))),
      h('div.row.end', { style: { margin: '2px 0 16px' } }, shareBtn, next), this.report(m)));
  }

  pause(m, resume) {
    const g = this.game;
    this.show(this.wrap('.wide', h('h2', 'Paused'), h('p.sub', `${m.batTeam.name} ${m.inn.runs}/${m.inn.wkts} after ${overText(m.inn.balls)}. ${m.cond.venue.name}, ${m.cond.pitchInfo.name.toLowerCase()}, ${m.cond.weatherInfo.name.toLowerCase()}.`),
      h('div.row', this.btn('.go', 'Resume', resume, { 'data-first': true }), m.user != null && !m.nets && !['dead', 'play', 'flight', 'runup'].includes(m.phase) ? this.btn('.cool', 'Autoplay overs…', () => this.autoPick(m, () => this.pause(m, resume))) : '', this.btn('', 'How to play', () => this.help(() => this.pause(m, resume))), this.btn('', 'Settings', () => this.settings(() => this.pause(m, resume))), this.btn('.hot', m.nets ? 'Leave the nets' : 'Quit match', () => (m.nets ? g.quit() : this.confirmQuit(() => this.pause(m, resume))))),
      h('p.sub.help', 'Spotted something odd, or thought of something better? ', out(IDEA_URL, 'Suggest an idea'), ' or ', out(BUG_URL, 'report a bug'), '.'),
      h('div', { style: { marginTop: '18px' } }, this.report(m))));
  }
  confirmQuit(back) {
    this.show(this.wrap('.slim', h('h2', 'Quit this match?'), h('p.sub', this.game.cupMatch ? 'It counts as a defeat, and your cup run ends.' : 'The match is not saved and does not count.'), h('div.row', this.btn('.hot', 'Quit match', () => this.game.quit()), this.btn('', 'Keep playing', back, { 'data-first': true }))));
  }

  cup() {
    const cup = this.store.data.cup, t = cup.champion ? null : userTie(cup), c = roundConditions(cup);
    const line = (tie, id, n) => id ? h('div' + (tie.winner ? (tie.winner === id ? '.won' : '.lost') : ''), badge(teamById(id), 24), h('span', teamById(id).name), h('span', tie.score ? tie.score[n] : '')) : h('div', h('span', 'To be decided'));
    const names = roundNames(cup), first = cup.size ? cup.size / 2 : (cup.rounds[0]?.length || 4);
    const rounds = names.map((name, r) => {
      const count = Math.max(1, Math.round(first / 2 ** r));
      return h('div.round', h('h3', name + (count > 1 ? 's' : '')), Array.from({ length: count }, (_, i) => {
        const q = cup.rounds[r]?.[i];
        return q ? h('div.tie' + (q.a === cup.user || q.b === cup.user ? '.mine' : ''), line(q, q.a, 0), line(q, q.b, 1)) : h('div.tie.empty', line({}, null), line({}, null));
      }));
    });
    const won = cup.champion === cup.user, opp = t ? teamById(t.a === cup.user ? t.b : t.a) : null;
    const head = cup.champion ? h('div', won ? this.trophy() : '', h('h2', { style: { textAlign: 'center', font: '28px Bungee, sans-serif', color: '#b4472f' } }, won ? 'You won the Lantern Cup!' : `${teamById(cup.champion).name} win the Lantern Cup`), h('p.sub', { style: { textAlign: 'center' } }, won ? 'The whole lane is out on the roofs.' : 'Same time next year?')) : h('div', h('h2', { style: { font: '27px Bungee, sans-serif', color: '#b4472f' } }, `Lantern Cup: ${names[cup.round]}`), h('p.sub', `${cup.size || 8} sides · ${cup.overs} overs each · ${VENUES[c.venue].name}, ${PITCHES[c.pitch].name.toLowerCase()}, ${WEATHERS[c.weather].name.toLowerCase()}.`));
    this.show(this.wrap('.wide', head, h('div.bracket', { style: { gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` } }, rounds),
      h('div.row.between', this.btn('', 'Main menu', () => this.game.home()),
        cup.champion ? this.btn('.go', 'New cup', () => { this.store.data.cup = null; this.store.save(); this.setup('cup'); }, { 'data-first': true }) : h('div.row', this.btn('', 'Abandon cup', () => { this.store.data.cup = null; this.store.save(); this.game.home(); }), opp ? this.btn('.go', `Play ${opp.name}`, () => this.game.playCup(), { 'data-first': true }) : ''))));
  }
  trophy() {
    return svg('svg', { viewBox: '0 0 100 120', width: 110, height: 132, class: 'trophy', 'aria-hidden': 'true' }, svg('path', { d: 'M50 4v12', stroke: '#1d1436', 'stroke-width': 4 }), svg('ellipse', { cx: 50, cy: 48, rx: 33, ry: 30, fill: '#ffb01f', stroke: '#1d1436', 'stroke-width': 4 }), svg('ellipse', { cx: 50, cy: 48, rx: 17, ry: 30, fill: '#ff3d7f', stroke: '#1d1436', 'stroke-width': 3 }), svg('rect', { x: 34, y: 13, width: 32, height: 9, rx: 3, fill: '#b4472f', stroke: '#1d1436', 'stroke-width': 3 }), svg('rect', { x: 34, y: 75, width: 32, height: 9, rx: 3, fill: '#b4472f', stroke: '#1d1436', 'stroke-width': 3 }), svg('path', { d: 'M43 84h14l4 18H39zM28 102h44v12H28z', fill: '#17c3b2', stroke: '#1d1436', 'stroke-width': 3 }));
  }

  records() {
    const r = this.store.data.records, notes = Object.keys(this.store.data.almanac).length, honours = Object.keys(this.store.data.achievements).length;
    const rec = (n, v) => h('div.rec', h('span', n), h('b', v ?? '–'));
    this.show(this.wrap('.wide', h('h2', 'Records'), h('p.sub', r.played ? 'Kept in this browser.' : 'Nothing yet. Finish a match and it will show up here.'),
      h('h3', 'Best'), h('div.recs', rec('Top score', r.topScore && `${r.topScore.runs} (${r.topScore.balls}), ${r.topScore.name}`), rec('Best bowling', r.bestBowl && `${r.bestBowl.wkts}/${r.bestBowl.runs}, ${r.bestBowl.name}`), rec('Highest total', r.topTotal && `${r.topTotal.runs}/${r.topTotal.wkts} (${r.topTotal.overs}), ${r.topTotal.team}`), rec('Longest six', r.longest ? r.longest + ' m' : null)),
      h('h3', 'Overall'), h('div.recs', rec('Matches', r.played), rec('Won', r.won), rec('Lost', r.lost), rec('Tied', r.tied), rec('Cups', r.cups), rec('Runs', r.runs), rec('Wickets', r.wickets), rec('Sixes', r.sixes), rec('Fours', r.fours), rec('Lanterns hit', r.lanterns), rec('Out to Aunty', r.aunty), rec('Almanac notes', `${notes} / 34`), rec('Honours', `${honours} / ${ACHIEVEMENTS.length}`)),
      h('div.row.end', this.btn('', 'Open almanac', () => this.almanac()), this.btn('.go', 'Back', () => this.title(), { 'data-first': true }))));
  }

  almanac() {
    const store = this.store.data, teams = visibleTeams(store.unlocked);
    const all = visibleTeams({ ...store.unlocked, aun: true });
    const found = all.filter((t) => store.almanac[t.id]).length;
    const groupName = (g) => g === 'world' ? 'World' : g === 'club' ? 'Clubs' : g === 'legends' ? 'Legends' : 'The balcony';
    const cards = teams.map((t) => h('div.note' + (store.almanac[t.id] ? '.found' : '.locked'),
      badge(t, 38),
      h('div.notehead', h('b', t.name), h('small', `${groupName(t.group)} · ${t.short}`)),
      h('p', store.almanac[t.id] ? t.lore : 'Not yet spotted in the lane. Play them, or against them, to write their note.')));
    if (!store.unlocked.aun) cards.push(h('div.note.locked.secretnote', h('div.unknown', '?'), h('div.notehead', h('b', 'The Balcony'), h('small', 'A side that watches from above')), h('p', 'Somebody on the wall still remembers the old code. The title screen is listening.')));
    const honours = ACHIEVEMENTS.map((a) => h('div.honour' + (store.achievements[a.id] ? '.got' : ''), h('b', a.name), h('small', store.achievements[a.id] ? a.desc : a.hint)));
    this.show(this.wrap('.wide', h('h2', 'The Lane Almanac'), h('p.sub', `${found} of ${all.length} notes found. ${Object.keys(store.achievements).length} of ${ACHIEVEMENTS.length} honours earned. Every side has a story; every match can write one.`),
      h('h3', 'Team notes'), h('div.notes', cards),
      h('h3', 'Honours board'), h('div.honours', honours),
      h('div.row.end', this.btn('', 'Records', () => this.records()), this.btn('.go', 'Back', () => this.title(), { 'data-first': true }))));
  }

  help(back) {
    const k = (...keys) => h('span', keys.map((q) => [h('kbd', q), ' ']));
    const keys = (rows) => h('div.keys', rows.map(([a, b]) => [k(...a), h('span', b)]));
    this.show(this.wrap('.wide', h('h2', 'How to play'), h('p.sub', 'Eight a side, under the lanterns. You choose where every shot goes: aim with the arrows or the stick, and with no aim the ball goes straight back past the bowler.'),
      h('div.cols',
        h('div', h('h3', 'Batting'), keys([[['Arrows'], 'Aim. No aim means straight back.'], [['Space'], 'Hit along the ground'], [['F'], 'Loft it'], [['C'], 'Block'], [['R'], 'Run'], [['X'], 'Send your partner back']]), h('p', { style: { marginTop: '10px' } }, 'Swing as the closing ring meets the small one. Only a Perfect loft clears the rope; a Good one goes into the deep, where it can be caught or run away for four. Half-volleys are the balls to launch; yorkers and good lengths are hard to get under. Keep hitting the same place and the bowlers will notice: the field moves and the ball changes.')),
        h('div', h('h3', 'Bowling'), keys([[['Arrows'], 'Move the target'], [['1', '–', '6'], 'Choose the ball'], [['V'], 'Change the field'], [['Space'], 'Run in, then release in the teal'], [['Space'], 'Catch as the ring closes']]), h('p', { style: { marginTop: '10px' } }, 'Release too late, in the red, and it is a no-ball and a free hit. On a phone, tap BOWL to run in and tap again in the teal to let go.'))),
      h('h3', 'House rules'),
      h('div', [['Lanterns', 'Hit one on the full and a six becomes eight, and the lantern comes down for the rest of the innings. Switch it off in the match setup.'], ['Aunty’s balcony', 'Land one there on the full and you are out.'], ['No leg before', 'Nobody in the lane agrees on it, so nobody is given out.'], ['Wickets by format', '2 overs: 5 wickets. 5 overs: 6. 8 or more: all 7.']].map(([a, b]) => h('div.setting', h('span', h('b', a), h('small', b))))),
      h('h3', 'Levels'),
      h('div', Object.values(DIFFICULTY).map((d) => h('div.setting', h('span', h('b', d.name), h('small', d.blurb))))),
      h('p', { style: { marginTop: '12px', fontSize: '14px' } }, 'The lane has its secrets. Lit windows, the clock tower, the harbour, the night train: see what a six can find out there.'),
      h('div.row.end', this.btn('.go', 'Got it', back, { 'data-first': true }))));
  }

  settings(back) {
    const s = this.store.data.settings, g = this.game;
    const sw = (key, name, sub, fn) => h('div.setting', h('span', h('b', name), h('small', sub)), h('button.switch', { role: 'switch', 'aria-label': name, 'aria-checked': String(!!s[key]), onclick: (e) => { s[key] = !s[key]; e.currentTarget.setAttribute('aria-checked', String(s[key])); this.store.save(); fn?.(); } }));
    this.show(this.wrap('.slim', h('h2', 'Settings'), h('p.sub', 'Saved in this browser.'),
      h('div.setting', h('span', h('b', 'Sound')), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.sound, 'aria-label': 'Sound volume', oninput: (e) => { g.sound.unlock(); g.sound.setVolume(+e.target.value); this.store.save(); } })),
      sw('music', 'Menu music', 'Drums and strings on the menu.', () => g.sound.music(!g.match)),
      sw('ring', 'Batting guides', 'Landing spot and timing ring. The ring is off on Floodlit.'),
      sw('autoRun', 'Automatic running', 'Batters take the safe runs. You can still call for more.', () => { if (g.match) g.match.autoRun = s.autoRun; }),
      sw('lanterns', 'Lantern rule', 'A lantern hit on the full is worth eight. Applies from the next match.'),
      sw('aunty', 'Aunty rule', 'Hitting the pink balcony is out. Applies from the next match.'),
      sw('shake', 'Camera shake', 'A small jolt on big moments.'),
      sw('replays', 'Replays', 'Semi-slow-motion highlights of lanterns, wickets and big sixes. Any key skips one.'),
      sw('rail', 'Broadcast rail', 'The runner and field map on the right.', () => { if (g.match) g.hud.rail.show(s.rail); }),
      h('div.setting', h('span', h('b', 'Graphics'), h('small', 'Takes effect when the game is reloaded.')), h('div.opts', ['low', 'high'].map((q) => h('button.opt', { 'aria-pressed': String(s.quality === q), onclick: () => { s.quality = q; this.store.save(); this.settings(back); } }, q === 'low' ? 'Light' : 'Full')))),
      h('div.setting', h('span', h('b', 'Your save'), h('small', 'Records, almanac, honours, daily streak and cup live in this browser. Keep a copy, or move them to another computer.')),
        h('div.row', this.btn('.small', 'Back up', () => {
          const url = URL.createObjectURL(new Blob([this.store.backup()], { type: 'application/json' }));
          const a = h('a', { href: url, download: `lantern-league-save-${dayKey()}.json` }); document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 2000);
        }), this.btn('.small', 'Restore', () => {
          const input = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
            const file = input.files[0]; if (!file) return;
            let ok = false; try { ok = this.store.restore(await file.text()); } catch { ok = false; }
            this.game.flash(ok ? 'Save restored.' : 'That file is not a Lantern League save.', ok ? 'gold' : '');
            if (ok) setTimeout(() => location.reload(), 900);
          } });
          input.click();
        }))),
      h('div.setting', h('span', h('b', 'Records and cup'), h('small', 'Clears them from this browser.')), this.btn('.small', 'Reset', () => this.confirmReset(back))),
      h('div.row.end', this.btn('.go', 'Done', back, { 'data-first': true }))));
  }
  confirmReset(back) {
    this.show(this.wrap('.slim', h('h2', 'Reset records?'), h('p.sub', 'Your records and any cup in progress will be gone for good.'), h('div.row', this.btn('.hot', 'Reset records', () => { this.store.reset(); this.settings(back); }), this.btn('', 'Keep them', () => this.settings(back), { 'data-first': true }))));
  }
}
