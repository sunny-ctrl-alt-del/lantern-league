import { h, badge, overText } from './dom.js';
import { deliveriesFor, isSpin } from '../sim/delivery.js';
import { FIELDS } from '../sim/field.js';
import { caption } from './captions.js';
import { runRate } from '../sim/match.js';
import { Rail } from './rail.js';

const bulbClass = (c) => c === 'W' || c === 'NbW' ? 'bw' : /Wd|Nb/.test(c) ? 'bx' : +c >= 6 ? 'b6' : +c >= 4 ? 'b4' : +c > 0 ? 'b1' : 'b0';
const STYLE = { fast: 'Fast', medium: 'Medium pace', off: 'Off spin', leg: 'Leg spin' };

export class Hud {
  constructor(root, game) {
    this.root = root; this.game = game;
    this.score = h('div.plate.score'); this.need = h('div.need'); this.over = h('div.over'); this.men = h('div.plate.men');
    this.info = h('div.info'); this.hint = h('div.hint'); this.free = h('div.free', 'FREE HIT'); this.dels = h('div.dels');
    this.fill = h('div.fill'); this.meter = h('div.meter', this.fill, h('div.ok'), h('div.best'), h('div.no'));
    this.callBox = h('div.call'); this.timing = h('div.timing'); this.overCard = h('div.overcard'); this.noteBox = h('div.note-banner');
    this.flashBox = h('div.flashfx');
    root.append(this.score, this.need, this.over, this.men, this.info, this.hint, this.free, this.dels, this.meter, this.timing, this.callBox, this.overCard, this.noteBox, this.flashBox,
      h('button.pausebtn', { 'aria-label': 'Pause', onclick: () => game.pause() }, h('i')),
      this.autoBtn = h('button.autobtn', { title: 'Let the computer play some overs for you', onclick: () => game.openAutoplay() }, 'Autoplay'));
    this.rail = new Rail(root, game);
    this.key = '';
  }
  show(on) { this.root.hidden = !on; this.rail.show(on); if (on) { this.key = ''; this.lastBall = null; this.callBox.replaceChildren(); this.timing.textContent = ''; this.overCard.classList.remove('on'); } }

  call(text, sub = '', cls = '', ms = 1700) {
    clearTimeout(this.callT);
    this.callBox.className = 'call ' + cls;
    this.callBox.replaceChildren(h('b', text), sub ? h('span', sub) : '');
    this.callT = setTimeout(() => this.callBox.replaceChildren(), ms);
  }
  /** A small line under the score for tactics and asides: the field moving, the bowler reading you. */
  note(text, cls = '', ms = 2600) {
    clearTimeout(this.noteT);
    this.noteBox.className = 'note-banner on ' + cls; this.noteBox.textContent = text;
    this.noteT = setTimeout(() => this.noteBox.classList.remove('on'), ms);
  }
  /** A full-screen colour flash for the biggest moments. */
  flash(cls) {
    this.flashBox.className = 'flashfx'; void this.flashBox.offsetWidth; this.flashBox.className = 'flashfx on ' + cls;
  }
  showTiming(text, cls) {
    clearTimeout(this.timeT);
    this.timing.className = 'timing ' + cls; this.timing.textContent = text;
    this.timeT = setTimeout(() => { this.timing.textContent = ''; }, 1000);
  }

  handle(e, m) {
    switch (e.type) {
      case 'overstart': this.lastBall = null; break;
      case 'release': this.lastBall = `${e.label}, ${e.kph} km/h`; if (e.quality) this.showTiming(e.quality, e.quality[0] === 'P' ? 'p' : e.quality[0] === 'G' ? 'g' : 'b'); break;
      case 'noball': this.call('NO-BALL', caption('noball'), 'plain'); break;
      case 'hit': this.touched = true; if (m.userBatting()) { this.showTiming(e.label, e.label === 'Perfect' ? 'p' : e.label === 'Good' || e.label === 'Blocked' ? 'g' : 'b'); this.coach(m, e.label); } break;
      case 'miss': if (m.userBatting()) { this.showTiming(e.label, 'b'); this.coach(m, e.label); } this.missed = true; break;
      case 'read': this.note(caption('read'), 'warn'); break;
      case 'adapt': this.note(`Field change: a sweeper goes back at ${region(e.deg)}.`, 'warn'); break;
      case 'hattrickball': this.call('HAT-TRICK BALL', caption('hattrick'), 'good', 2200); break;
      case 'perfectover': setTimeout(() => this.call('PERFECT OVER', caption('perfectover'), 'six', 2600), 1200); this.flash('gold'); break;
      case 'lantern': this.flash('gold'); break;
      case 'wall': this.wall(e, m); break;
      case 'innings': if (e.index > 0 && m.rules.lanterns && m.cond.lanterns.length) this.note('The kids on the wall hang fresh lanterns.', '', 2400); break;
      case 'drop': this.call('DROPPED', caption('drop'), 'plain'); break;
      case 'overthrow': this.call('OVERTHROW', '', 'plain', 1000); break;
      case 'saved': this.call('FREE HIT!', 'Not out. It was a free ball.', 'plain'); break;
      case 'catchtap': this.showTiming(e.good ? 'Great hands' : 'Mistimed', e.good ? 'p' : 'b'); break;
      case 'milestone': setTimeout(() => this.call(String(e.n), `${e.name} gets to ${e.n}. Drums, please.`, 'good', 2200), 1300); break;
      case 'streak': this.showTiming(`Perfect ×${e.n}`, 'p'); break;
      case 'over': this.overSummary(e); break;
      case 'newbatter': this.showTiming(`In comes ${e.name}`, 'g'); break;
      case 'dead': this.dead(e); this.missed = this.touched = false; break;
    }
  }
  dead(e) {
    if (e.out) {
      const t = { bowled: 'BOWLED!', caught: 'CAUGHT!', runout: 'RUN OUT!', aunty: "AUNTY'S!" }[e.out];
      this.call(t, caption(e.out), 'out', 2500);
    } else if (e.golden) {
      this.call('GOLDEN LANTERN!', `Six plus four: 10 runs. ${caption('golden')}`, 'six lantern golden', 3800);
    } else if (e.lantern) {
      this.call('LANTERN!', `Six plus two: 8 runs. ${caption('lantern')}`, 'six lantern', 3400);
      const left = this.game.match?.cond.lanterns.length - (this.game.match?.inn.broken.length || 0);
      setTimeout(() => this.note(left > 0 ? `${left} lantern${left === 1 ? '' : 's'} still hanging this innings.` : 'Every lantern is down. Lights out!', 'gold', 2600), 1400);
    } else if (e.boundary === 6) this.call('SIX!', `${e.near ? caption('near') : caption('six')} ${e.dist} metres.`, 'six', 2300);
    else if (e.boundary === 4) this.call('FOUR', caption('four'), '', 1700);
    else if (e.wide) this.call('WIDE', caption('wide'), 'plain', 1300);
    else if (e.runs === 0 && !e.noball) {
      const m = this.game.match;
      // On Street the fielders have opinions.
      if (m?.userBatting() && m.difficulty === 'medium' && Math.random() < 0.3) this.showCaption(caption('sledge'));
      else this.showCaption(caption(this.missed ? 'play' : this.touched ? 'dot' : 'leave'));
    }
    else if (e.runs === 1) this.showCaption(caption('single'));
    else if (e.runs >= 2) this.showCaption(caption('two'));
  }
  showCaption(t) { this.call('', t, 'plain', 1300); }
  /** Six hits something beyond the rope. */
  wall(e) {
    const big = { window: ['SMASH! SIX', 'window'], clock: ['DING DONG! SIX', 'clock'], sea: ['SPLASH! SIX', 'sea'], train: ['ALL ABOARD! SIX', 'train'], lost: ['LOST BALL! SIX', 'lost'] }[e.kind];
    if (!big) return;
    this.call(big[0], caption(big[1]), 'six', 2800);
    if (e.kind === 'window') this.flash('glass');
  }
  /** Friendly only: a tip after a mistimed swing, now and then. */
  coach(m, label) {
    if (m.difficulty !== 'easy') return;
    this.swings = (this.swings || 0) + 1;
    if ((label === 'Early' || label === 'Late') && Math.random() < 0.5) this.note(caption(label === 'Early' ? 'early' : 'late'), 'coach', 2600);
    else if (this.swings === 2 || (label === 'Across the line' && Math.random() < 0.5)) this.note(caption('dirtip'), 'coach', 3000);
  }
  overSummary(e) {
    if (this.game.touch.on) { this.showTiming(e.maiden ? `Maiden over · ${e.runs}/${e.wkts}` : `Over ${e.over} · ${e.runs}/${e.wkts}`, e.maiden ? 'p' : 'g'); return; }
    const runs = `${e.overRuns} run${e.overRuns === 1 ? '' : 's'}`;
    this.overCard.replaceChildren(
      h('b', e.maiden ? 'Maiden over' : `End of over ${e.over}`),
      h('span', `${e.runs}/${e.wkts} · ${runs} · RR ${e.rr.toFixed(2)}`));
    this.overCard.classList.add('on');
    clearTimeout(this.overT);
    this.overT = setTimeout(() => this.overCard.classList.remove('on'), 2300);
  }

  update(m) {
    const inn = m.inn; if (!inn) return;
    this.rail.show(this.game.settings.rail);
    this.rail.update(m);
    const p = inn.partner;
    const bowl = m.userBowling(), key = [m.innIndex, inn.runs, inn.wkts, inn.balls, inn.over.join(), m.strikerIdx, m.nonStrikerIdx, m.bowlerIdx, m.phase, m.freeHit, m.aim?.type, m.fieldId, this.lastBall, this.game.touch.on, p?.runs, p?.balls].join('|');
    if (m.phase === 'runup' && bowl) this.fill.style.width = m.meter() * 100 + '%';
    this.autoBtn.hidden = m.nets || m.user == null || !['ready', 'overbreak'].includes(m.phase);
    if (key === this.key) return;
    this.key = key;
    const t = m.batTeam, bt = m.bowlTeam;
    this.score.replaceChildren(badge(t, 52), h('div.runs.num', `${t.short} ${inn.runs}`, h('small', `/${inn.wkts}`)), h('div.ov.num', m.nets ? 'Practice nets' : `${overText(inn.balls)} / ${m.overs} ov`));
    const chasing = m.target && m.innIndex === 1;
    this.need.hidden = !!m.nets;
    if (chasing) { const n = Math.max(0, m.target - inn.runs), l = m.ballsLeft(); this.need.textContent = n ? `Need ${n} off ${l} · RRR ${(n / Math.max(1, l) * 6).toFixed(1)}` : 'Target reached'; }
    else this.need.textContent = `CRR ${runRate(inn.runs, inn.balls).toFixed(2)}`;
    const slots = Math.max(6, inn.over.length);
    this.over.replaceChildren(...Array.from({ length: slots }, (_, i) => { const c = inn.over[i]; return h(`div.bulb${c != null ? '.' + bulbClass(c) : ''}`, c == null ? '' : c); }));
    const man = (i, on) => { const s = inn.bats[i]; return h('div' + (on ? '.on' : ''), h('span', t.players[i].name.split(' ').pop() + (on ? ' *' : '')), h('span.num', `${s.runs} (${s.balls})`)); };
    const b = inn.bowl[m.bowlerIdx] || { wkts: 0, runs: 0, balls: 0 };
    const stay = !inn.bats[m.strikerIdx].out, stay2 = !inn.bats[m.nonStrikerIdx].out;
    this.men.replaceChildren(...[stay && man(m.strikerIdx, true), stay2 && man(m.nonStrikerIdx, false)].filter(Boolean),
      h('div.bowl', h('span', bt.players[m.bowlerIdx].name.split(' ').pop()), h('span.num', `${b.wkts}/${b.runs} (${overText(b.balls)})`)),
      p ? h('div.part', h('span', 'Partnership'), h('span.num', `${p.runs} (${p.balls})`)) : '');
    this.free.hidden = !m.freeHit;
    const pl = m.bowler;
    this.info.replaceChildren(h('b', pl.name), h('br'), `${pl.arm === 'L' ? 'Left-arm' : 'Right-arm'} ${STYLE[pl.style]?.toLowerCase() || ''}`, this.lastBall ? h('div', this.lastBall) : '');
    this.info.hidden = m.phase === 'overbreak';
    this.dels.hidden = !(bowl && (m.phase === 'ready' || m.phase === 'runup'));
    if (!this.dels.hidden) {
      const locked = m.phase !== 'ready';
      this.dels.replaceChildren(...deliveriesFor(pl.style).map((d, i) => h('button.del', { 'aria-pressed': String(d.id === m.aim.type), disabled: locked, onclick: () => { m.aimDelivery({ type: d.id }); this.game.sound.click(true); } }, this.game.touch.on ? '' : h('small', i + 1), d.label)),
        h('button.del.fieldbtn', { disabled: locked, onclick: () => this.game.cycleField() }, this.game.touch.on ? '' : h('small', 'V'), 'Field: ' + FIELDS[m.fieldId].name));
    }
    this.meter.hidden = !(bowl && m.phase === 'runup');
    this.hint.replaceChildren(...this.hints(m));
    this.hint.hidden = !this.hint.childNodes.length;
  }
  hints(m) {
    const k = (key, t) => h('span', h('kbd', key), t);
    if (m.phase === 'done' || m.phase === 'inningsbreak' || m.phase === 'overbreak') return [];
    if (m.userBatting()) return m.phase === 'play' ? [k('R', 'Run'), k('X', 'Send back')] : [k('Arrows', 'Aim (none = straight)'), k('Space', 'Along the ground'), k('F', 'Loft it'), k('C', 'Block')];
    if (m.userBowling()) return m.phase === 'ready' ? [k('Arrows', 'Move target'), k('1–6', 'Ball'), k('V', 'Field'), k('Space', 'Run in')] : m.phase === 'runup' ? [k('Space', 'Release in the teal')] : m.phase === 'play' && m.catchChance ? [k('Space', 'Catch as the ring closes')] : [];
    return [];
  }
}
/** A bat-relative direction, in words. */
function region(deg) {
  const a = Math.abs(deg), off = deg > 0;
  return a < 25 ? 'long-on and long-off' : a < 60 ? (off ? 'deep cover' : 'deep midwicket') : a < 115 ? (off ? 'deep point' : 'deep square leg') : (off ? 'third man' : 'fine leg');
}
export { STYLE, isSpin };
