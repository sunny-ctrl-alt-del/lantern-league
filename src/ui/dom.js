/** h('button.primary', {onclick}, 'text', child...) */
export function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs != null && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, q] of Object.entries(v)) (p.startsWith('--') ? el.style.setProperty(p, q) : (el.style[p] = q));
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat(3)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
export const overText = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;
const SVGNS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}

// Original badges, drawn as simple shapes inside a matchbox-label shield.
const MOTIFS = {
  spark: 'M24 8l4 11 12-3-8 9 8 9-12-3-4 11-4-11-12 3 8-9-8-9 12 3z',
  bird: 'M8 20c8-2 10 2 16 2s8-8 18-9c-5 4-4 8-8 12-5 6-13 9-22 7 4-1 6-3 7-5-4 0-8-2-11-7z',
  chilli: 'M30 8c2 2 1 5-1 6 6 4 6 13 0 19-6 6-14 7-20 5 10-1 13-6 14-12 0-5 0-9 4-12-2-1-2-3-1-5z',
  spool: 'M12 9h24v5h-4v5l3 3-3 3 3 3-3 3v4h4v5H12v-5h4v-4l-3-3 3-3-3-3 3-3v-5h-4z',
  comet: 'M33 9a9 9 0 11-8 13L8 40l9-22-7 4 14-13c3-2 6-1 9 0z',
  wave: 'M6 28c5 0 5-6 10-6s5 6 10 6 5-6 10-6 4 3 7 4v10H6zM12 18a5 5 0 018-4c5 1 8-2 11-1-2 5-8 8-13 7-3 0-6 0-6-2z',
  lion: 'M24 7l5 4 7-1 1 7 4 6-4 6-1 7-7-1-5 5-5-5-7 1-1-7-4-6 4-6 1-7 7 1zM18 22h4v4h-4zm8 0h4v4h-4zm-4 8h4l-2 4z',
  moon: 'M30 8a17 17 0 100 32 14 14 0 010-32zM33 18l2 4 4 1-3 3 1 4-4-2-4 2 1-4-3-3 4-1z',
  star: 'M24 7l5.2 10.5 11.6 1.7-8.4 8.2 2 11.6L24 33.5 13.6 39l2-11.6-8.4-8.2 11.6-1.7z',
  sun: 'M20 16h8a8 8 0 010 16h-8a8 8 0 010-16zM22 3h4v7h-4zM22 38h4v7h-4zM3 22h7v4H3zM38 22h7v4h-7zM8 10l3-3 5 5-3 3zM32 36l3-3 5 5-3 3zM8 38l5-5 3 3-5 5zM32 13l5-5 3 3-5 5z',
  crown: 'M7 16l8 8 9-14 9 14 8-8-3 24H10zM14 34h20v5H14z',
  leaf: 'M39 7C20 7 8 18 8 34c0 3 1 6 3 8 3-12 12-19 24-22-10 5-17 13-20 23 15 2 26-7 27-21 0-6-1-11-3-15zM30 17c-7 4-12 10-15 17 6-4 11-10 15-17z',
  shield: 'M24 6l15 5v12c0 10-7 17-15 20-8-3-15-10-15-20V11zM24 12v23c6-2 9-7 9-14v-6z',
  bolt: 'M28 4L9 28h11l-4 18 21-27H26z',
  flame: 'M25 5c2 8 10 12 10 21 0 7-5 12-11 16-6-4-11-9-11-16 0-6 4-10 6-13 1 3 3 5 5 6-1-6-1-10 1-14zM25 25c1 3 4 5 4 9 0 3-2 5-5 7-3-2-5-4-5-7 0-3 2-5 4-7 0 2 1 3 2 3z',
  lantern: 'M19 6h10v4h-2v3c5 2 8 7 8 13 0 8-5 13-11 13s-11-5-11-13c0-6 3-11 8-13v-3h-2zM20 22h8v14h-8zM18 10h12v3H18z',
};
export function badge(team, size = 56) {
  const [a, b, c] = team.colors;
  return svg('svg', { viewBox: '0 0 48 56', width: size * 48 / 56, height: size, class: 'badge', 'aria-hidden': 'true' },
    svg('path', { d: 'M3 3h42v30c0 11-11 17-21 20C14 50 3 44 3 33z', fill: b, stroke: c, 'stroke-width': 3 }),
    svg('path', { d: 'M7 7h34v25c0 9-9 14-17 17C16 46 7 41 7 32z', fill: a, opacity: 0.95 }),
    svg('path', { d: MOTIFS[team.motif] || MOTIFS.spark, fill: c, stroke: b, 'stroke-width': 1.4, 'fill-rule': 'evenodd', transform: 'translate(0 2)' }));
}

/** Wagon wheel: where every scoring shot of an innings went. */
export function wagonWheel(inn, team, cond, { only = null, size = 300 } = {}) {
  const R = cond.radius, s = svg('svg', { viewBox: '-110 -110 220 220', class: 'wagon', width: size, height: size, role: 'img', 'aria-label': `Wagon wheel for ${team.name}` });
  s.append(svg('circle', { r: 104, class: 'w-out' }), svg('circle', { r: 100, class: 'w-field' }), svg('circle', { r: 58, class: 'w-ring' }), svg('rect', { x: -4, y: -25, width: 8, height: 50, class: 'w-pitch' }));
  const a = cond.venue.aunty * Math.PI / 180, w = 6.5 * Math.PI / 180, pt = (q, r) => `${(Math.sin(q) * r).toFixed(1)} ${(-Math.cos(q) * r).toFixed(1)}`;
  s.append(svg('path', { d: `M${pt(a - w, 101)}L${pt(a - w, 109)}L${pt(a + w, 109)}L${pt(a + w, 101)}z`, class: 'w-aunty' }));
  const oz = 7.1 / R * 100;
  for (const q of inn.shots) {
    if (only != null && q.bat !== only) continue;
    if (!q.runs && !q.out) continue;
    let x = q.x / R * 100, y = q.z / R * 100;
    const r = Math.hypot(x, y); if (r > 103) { x *= 103 / r; y *= 103 / r; }
    const cls = q.out ? 'w-w' : q.runs >= 6 ? 'w-6' : q.runs >= 4 ? 'w-4' : q.runs >= 2 ? 'w-2' : 'w-1';
    s.append(svg('line', { x1: 0, y1: oz, x2: x.toFixed(1), y2: y.toFixed(1), class: cls }));
    if (q.out) s.append(svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 3.4, class: 'w-dot' }));
  }
  return s;
}
export const wagonKey = () => h('div.wagon-key', [['w-1', '1'], ['w-2', '2 or 3'], ['w-4', 'Four'], ['w-6', 'Six'], ['w-w', 'Wicket']].map(([c, t]) => h('span', h('i.' + c), t)));

/** Runs by over, for both sides. */
export function worm(m) {
  const W = 320, H = 150, p = 26, s = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'worm', role: 'img', 'aria-label': 'Runs through the innings' });
  const max = Math.max(20, ...m.innings.map((i) => i.runs)) * 1.08, n = Math.max(...m.innings.map((i) => i.worm.length), m.totalBalls);
  const X = (i) => p + i / n * (W - p - 8), Y = (r) => H - 20 - r / max * (H - 32);
  for (let i = 0; i <= 3; i++) { const r = Math.round(max / 3 * i / 5) * 5; s.append(svg('line', { x1: p, x2: W - 8, y1: Y(r), y2: Y(r), class: 'g-line' })); const t = svg('text', { x: p - 5, y: Y(r) + 3, class: 'g-text', 'text-anchor': 'end' }); t.textContent = r; s.append(t); }
  m.innings.forEach((inn, k) => {
    s.append(svg('path', { d: 'M' + inn.worm.map((r, i) => `${X(i).toFixed(1)} ${Y(r).toFixed(1)}`).join('L'), class: 'g-path', stroke: k ? '#17c3b2' : '#ffb01f', ...(k ? { 'stroke-dasharray': '6 3' } : {}) }));
    const t = svg('text', { x: Math.min(W - 30, X(inn.worm.length - 1) + 4), y: Y(inn.runs) - 5, class: 'g-text strong' }); t.textContent = m.teams[inn.bat].short; s.append(t);
  });
  return s;
}
