import { h, svg } from './dom.js';
import { FIELDS } from '../sim/field.js';

const lastName = (name) => name.split(' ').pop();
const polar = (deg, r) => {
  const a = deg * Math.PI / 180;
  return [80 + Math.sin(a) * r, 80 - Math.cos(a) * r];
};
const pt = (deg, r) => polar(deg, r).map((n) => n.toFixed(1)).join(' ');
const wedge = (deg, half, inner, outer) => {
  const a = deg - half, b = deg + half;
  return `M${pt(a, inner)}A${inner} ${inner} 0 0 1 ${pt(b, inner)}L${pt(b, outer)}A${outer} ${outer} 0 0 0 ${pt(a, outer)}Z`;
};

/** The little broadcast tower on the right: a living runner and a top-down field. */
export class Rail {
  constructor(root, game) {
    this.game = game;
    this.el = h('aside.rail', { 'aria-label': 'Broadcast view', 'aria-hidden': 'true' });
    this.name = h('b.rail-name');
    this.score = h('span.rail-score', '0 (0)');
    this.state = h('span.rail-state', 'ON STRIKE');
    this.fieldName = h('span.rail-field', 'Balanced');
    this.makeRunner();
    this.makeRadar();
    this.el.append(
      h('section.railcard.runnercard',
        h('div.railhead', h('span', 'At the crease'), this.score),
        this.runnerSvg,
        h('div.railfoot', this.state, this.name)),
      h('section.railcard.radarcard',
        h('div.railhead', h('span', 'The lane'), this.fieldName),
        this.radarSvg,
        h('div.radarkey', h('i.key-batter'), 'Batter', h('i.key-ball'), 'Ball', h('i.key-light'), 'Lantern')));
    root.append(this.el);
    this.venueId = null;
  }

  makeRunner() {
    const s = this.runnerSvg = svg('svg', { viewBox: '0 0 160 118', class: 'runnerart', 'aria-hidden': 'true' });
    const defs = svg('defs');
    const grad = svg('linearGradient', { id: 'runnerSky', x1: '0', y1: '0', x2: '0', y2: '1' });
    grad.append(svg('stop', { offset: '0', 'stop-color': '#2a2050' }), svg('stop', { offset: '1', 'stop-color': '#15112e' }));
    defs.append(grad);
    s.append(defs, svg('rect', { x: 0, y: 0, width: 160, height: 118, rx: 7, fill: 'url(#runnerSky)' }),
      svg('circle', { cx: 132, cy: 19, r: 10, class: 'rail-moon' }),
      svg('path', { d: 'M8 102h144', class: 'rail-ground' }),
      svg('path', { d: 'M18 110h124', class: 'rail-ground faint' }));
    this.dust = svg('g', { class: 'rail-dust' });
    for (let i = 0; i < 3; i++) this.dust.append(svg('circle', { cx: 48 + i * 8, cy: 100 - i * 3, r: 3 + i * 0.8 }));
    this.figure = svg('g', { class: 'rail-figure' });
    // Legs use their own local origin at the hip.
    this.legBack = svg('g', { class: 'limb back' }, svg('path', { d: 'M0 0l-3 24 5 26', class: 'leg' }), svg('path', { d: 'M-3 24l12 3', class: 'pad' }), svg('path', { d: 'M2 50l12 0', class: 'boot' }));
    this.legFront = svg('g', { class: 'limb front' }, svg('path', { d: 'M0 0l4 24-3 26', class: 'leg' }), svg('path', { d: 'M4 24l12 4', class: 'pad' }), svg('path', { d: 'M1 50l12 0', class: 'boot' }));
    this.armBack = svg('g', { class: 'limb back' }, svg('path', { d: 'M0 0l-10 19 4 17', class: 'arm' }));
    this.armFront = svg('g', { class: 'limb front' }, svg('path', { d: 'M0 0l9 20-6 14', class: 'arm' }),
      svg('g', { class: 'rail-bat' }, svg('path', { d: 'M3 30l22 30', class: 'bat-handle' }), svg('path', { d: 'M22 56l13 17 7-6-12-17z', class: 'bat-blade' })));
    this.body = svg('g', { class: 'rail-body' }, svg('path', { d: 'M-11 0h22l5 29-7 12H-9l-7-12z', class: 'jersey' }), svg('path', { d: 'M-8 4h16', class: 'trim' }));
    const head = svg('g', { class: 'rail-head' }, svg('circle', { cx: 0, cy: -8, r: 8, class: 'skin' }), svg('path', { d: 'M-9 -10a9 9 0 0118 0v3h-18z', class: 'helmet' }), svg('path', { d: 'M-9 -8h-3M9 -8h3', class: 'helmet-bar' }));
    this.body.append(head);
    this.figure.append(this.legBack, this.legFront, this.armBack, this.body, this.armFront);
    s.append(this.dust, this.figure);
    this.legBack.setAttribute('transform', 'translate(80 73)');
    this.legFront.setAttribute('transform', 'translate(80 73)');
    this.armBack.setAttribute('transform', 'translate(76 47)');
    this.armFront.setAttribute('transform', 'translate(84 47)');
    this.body.setAttribute('transform', 'translate(80 44)');
  }

  makeRadar() {
    const s = this.radarSvg = svg('svg', { viewBox: '0 0 160 160', class: 'radarart', 'aria-hidden': 'true' });
    this.radarField = svg('circle', { cx: 80, cy: 80, r: 70, class: 'radar-field' });
    this.radarRing = svg('circle', { cx: 80, cy: 80, r: 43, class: 'radar-ring' });
    s.append(svg('circle', { cx: 80, cy: 80, r: 76, class: 'radar-halo' }), this.radarField, this.radarRing,
      svg('rect', { x: 76, y: 46, width: 8, height: 68, rx: 2, class: 'radar-pitch' }),
      svg('path', { d: 'M76 96h8M76 54h8', class: 'radar-crease' }));
    this.aunty = svg('path', { class: 'radar-aunty' }); s.append(this.aunty);
    this.lights = svg('g', { class: 'radar-lights' }); s.append(this.lights);
    this.fielders = svg('g', { class: 'radar-fielders' }); s.append(this.fielders);
    this.batters = svg('g', { class: 'radar-batters' }); s.append(this.batters);
    this.ball = svg('circle', { cx: 80, cy: 80, r: 3.4, class: 'radar-ball' }); s.append(this.ball);
    this.ballGlow = svg('circle', { cx: 80, cy: 80, r: 7, class: 'radar-ballglow' }); s.insertBefore(this.ballGlow, this.ball);
  }

  show(on) {
    const visible = !!on && this.game.settings.rail !== false;
    this.el.classList.toggle('on', visible);
    this.el.setAttribute('aria-hidden', String(!visible));
  }

  update(m) {
    if (!m?.inn || !this.el.classList.contains('on')) return;
    if (!this.game.settings.rail) { this.show(false); return; }
    this.updateRunner(m);
    this.updateRadar(m);
  }

  updateRunner(m) {
    const active = m.runners.find((r) => r.running) || m.runners[0];
    const idx = active.idx, bat = m.batTeam.players[idx], st = m.inn.bats[idx] || { runs: 0, balls: 0 };
    const running = !!active.running || (m.phase === 'play' && !!m.run && !m.outcome);
    const back = running && m.run?.back;
    const phase = running ? m.time * (m.run?.back ? 11 : 13) : m.time * 2.4;
    const sw = Math.sin(phase);
    const bob = running ? Math.abs(Math.cos(phase)) * 2 : Math.sin(phase) * 0.5;
    const mirror = running && active.target === -1;
    this.figure.setAttribute('transform', mirror ? 'translate(160 0) scale(-1 1)' : '');
    const legA = running ? sw * 34 : 2;
    const legB = running ? -sw * 34 : -2;
    this.legFront.setAttribute('transform', `translate(80 73) rotate(${legA})`);
    this.legBack.setAttribute('transform', `translate(80 73) rotate(${legB})`);
    this.armFront.setAttribute('transform', `translate(84 47) rotate(${-lag(sw, 26)})`);
    this.armBack.setAttribute('transform', `translate(76 47) rotate(${lag(sw, 30)})`);
    this.body.setAttribute('transform', `translate(80 ${44 - bob}) rotate(${running ? 4 : 0})`);
    this.dust.style.opacity = running ? String(0.35 + Math.abs(sw) * 0.5) : '0';
    const jersey = m.batTeam.colors?.[0] || '#ffb01f';
    const trim = m.batTeam.colors?.[2] || '#fff2d8';
    this.figure.querySelectorAll('.jersey').forEach((n) => { n.style.fill = jersey; });
    this.figure.querySelectorAll('.trim,.helmet').forEach((n) => { n.style.stroke = trim; });
    this.name.textContent = lastName(bat.name);
    this.score.textContent = `${st.runs} (${st.balls})`;
    const out = m.phase === 'dead' && m.outcome?.out && m.outcome.outIdx === idx;
    this.state.textContent = out ? 'OUT' : running ? back ? 'SENT BACK' : 'RUNNING' : idx === m.strikerIdx ? 'ON STRIKE' : 'OTHER END';
    this.el.classList.toggle('running', running);
    this.el.classList.toggle('out', !!out);
  }

  updateRadar(m) {
    const cond = m.cond, R = 70, scale = R / cond.radius;
    const map = (x, z) => [80 + x * scale, 80 + z * scale];
    const lightKey = cond.venueId + ':' + cond.lanterns.length;
    if (this.venueId !== lightKey) {
      this.venueId = lightKey;
      this.lights.replaceChildren(...cond.lanterns.map((l) => {
        const [x, y] = map(l.x, l.z);
        return svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: l.id === m.goldenId ? 3.4 : 2.1, class: 'radar-light' + (l.id === m.goldenId ? ' golden' : ''), 'data-id': l.id });
      }));
      this.aunty.setAttribute('d', wedge(cond.venue.aunty, 6.5, 67, 76));
      this.aunty.style.display = m.rules.aunty ? '' : 'none';
    }
    // Broken lanterns go dark on the map.
    const broken = m.inn.broken.join();
    if (broken !== this.broken) { this.broken = broken; for (const n of this.lights.childNodes) n.classList.toggle('broken', m.inn.broken.includes(+n.dataset.id)); }
    const fs = m.fielders || [];
    while (this.fielders.childNodes.length < fs.length) this.fielders.append(svg('circle', { r: 2.2, class: 'radar-fielder' }));
    fs.forEach((f, i) => {
      let n = this.fielders.childNodes[i];
      if (!n) { n = svg('circle', { r: 2.2 }); this.fielders.append(n); }
      const [x, y] = map(f.x, f.z);
      n.setAttribute('cx', x.toFixed(1)); n.setAttribute('cy', y.toFixed(1));
      n.setAttribute('class', 'radar-fielder ' + (f.role === 'bowler' ? 'bowler' : f.role === 'keeper' ? 'keeper' : ''));
    });
    while (this.batters.childNodes.length < 2) this.batters.append(svg('circle', { r: 2.5, class: 'radar-batter' }));
    m.runners.forEach((r, i) => {
      const n = this.batters.childNodes[i];
      const [x, y] = map(r.x, r.z);
      n.setAttribute('cx', x.toFixed(1)); n.setAttribute('cy', y.toFixed(1));
      n.setAttribute('class', 'radar-batter' + (r === m.runners[0] ? ' striker' : ''));
    });
    const b = m.ball, [bx, by] = map(b.x, b.z);
    this.ball.setAttribute('cx', bx.toFixed(1)); this.ball.setAttribute('cy', by.toFixed(1));
    this.ballGlow.setAttribute('cx', bx.toFixed(1)); this.ballGlow.setAttribute('cy', by.toFixed(1));
    const showBall = b.state === 'flight' || b.state === 'free' || b.state === 'thrown' || b.state === 'held';
    this.ball.style.opacity = this.ballGlow.style.opacity = showBall ? '1' : '0';
    this.ballGlow.setAttribute('r', (6 + Math.min(8, b.y * 0.8)).toFixed(1));
    this.fieldName.textContent = FIELDS[m.fieldId]?.name || 'Balanced';
  }
}

function lag(s, k) { return s * k; }
