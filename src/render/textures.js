import * as THREE from '../../vendor/three.module.min.js';
import { Rng } from '../sim/util.js';

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
export function shade(color, k) {
  const c = new THREE.Color(color);
  if (k < 0) c.multiplyScalar(1 + k); else c.lerp(new THREE.Color(0xffffff), k);
  return '#' + c.getHexString();
}
export function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
export function tex(c, { srgb = true, repeat } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function grime(g, w, h, rng, n, alpha = 0.06) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rng.chance(0.5) ? `rgba(0,0,0,${rng.range(0, alpha)})` : `rgba(255,240,210,${rng.range(0, alpha * 0.7)})`;
    const r = rng.range(2, 34);
    g.beginPath(); g.ellipse(rng.range(0, w), rng.range(0, h), r, r * rng.range(0.3, 1), rng.range(0, 3), 0, 7); g.fill();
  }
}

const SIGNS = ['NIGHT OWL TEA', 'BULBUL RADIO', 'MOTI TAILORS', 'PATANG HOUSE', 'SWEET & SALT', 'CYCLE DOCTOR', 'LUCKY LAMPS', 'PAPER & INK', 'HALWA CORNER', 'UNCLE KEYS', 'GOLA ICE', 'BRASS BAND'];

/** A painted building front, and a matching map of what glows on it. */
export function facade(seed, wall) {
  const rng = new Rng(seed), W = 384, H = 512;
  const [c, g] = canvas(W, H), [e, k] = canvas(W, H);
  const base = hex(wall);
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, shade(base, 0.08)); grad.addColorStop(1, shade(base, -0.35));
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  grime(g, W, H, rng, 190);
  k.fillStyle = '#000'; k.fillRect(0, 0, W, H);
  // Damp stains and a painted band
  for (let i = 0; i < 7; i++) { const x = rng.range(0, W); g.fillStyle = 'rgba(20,14,20,.16)'; g.fillRect(x, 0, rng.range(4, 16), rng.range(60, 280)); }
  if (rng.chance(0.6)) { g.fillStyle = shade(base, -0.55); g.fillRect(0, H * 0.72, W, 14); }
  const cols = rng.pick([2, 3, 3]), rows = 3, trim = rng.pick(['#f6e7c8', '#1f6f78', '#7c2f2a', '#e6b450', '#304a7d']);
  const cw = W / cols, ch = H * 0.68 / rows, windows = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
    const x = i * cw + cw * 0.22, y = r * ch + ch * 0.2 + 8, w = cw * 0.56, h = ch * 0.62;
    const lit = rng.chance(0.56), glow = rng.pick(['#ffcf6b', '#ffb347', '#ffe3a3', '#7fe0d6', '#ff9db0', '#ffd890']);
    // Kept in texture space (u across, v up from the bottom) so a ball can find the window it hits.
    windows.push({ u0: x / W, u1: (x + w) / W, v0: 1 - (y + h) / H, v1: 1 - y / H, lit, glow });
    g.fillStyle = shade(trim, -0.1); g.fillRect(x - 7, y - 7, w + 14, h + 14);
    g.fillStyle = lit ? glow : '#161225'; g.fillRect(x, y, w, h);
    if (lit) {
      const lg = k.createLinearGradient(0, y, 0, y + h);
      lg.addColorStop(0, glow); lg.addColorStop(1, shade(glow, -0.5));
      k.fillStyle = lg; k.fillRect(x, y, w, h);
      if (rng.chance(0.35)) for (const q of [g, k]) { q.fillStyle = '#1b1020'; const px = x + w * rng.range(0.3, 0.7); q.beginPath(); q.arc(px, y + h * 0.5, w * 0.11, 0, 7); q.fill(); q.fillRect(px - w * 0.17, y + h * 0.6, w * 0.34, h * 0.4); }
      if (rng.chance(0.4)) for (const q of [g, k]) { q.fillStyle = q === g ? shade(glow, -0.4) : shade(glow, -0.65); q.fillRect(x, y, w * 0.28, h); }
    }
    for (const q of [g, k]) { q.strokeStyle = q === g ? trim : '#000'; q.lineWidth = 4; q.strokeRect(x, y, w, h); q.beginPath(); q.moveTo(x + w / 2, y); q.lineTo(x + w / 2, y + h); q.moveTo(x, y + h * 0.4); q.lineTo(x + w, y + h * 0.4); q.stroke(); }
    if (rng.chance(0.3)) { g.fillStyle = '#c9c6bd'; g.fillRect(x + 4, y + h + 8, w * 0.6, 20); g.fillStyle = '#77746c'; for (let q = 0; q < 5; q++) g.fillRect(x + 8, y + h + 11 + q * 3, w * 0.5, 1.4); }
    else { g.fillStyle = shade(trim, -0.3); g.fillRect(x - 10, y + h + 7, w + 20, 6); }
  }
  // Shop at street level
  const sy = H * 0.74, name = SIGNS[seed % SIGNS.length];
  g.fillStyle = '#241a2c'; g.fillRect(16, sy + 46, W - 32, H - sy - 46);
  const open = rng.chance(0.65);
  g.fillStyle = open ? '#ffcf7a' : '#5b6670'; g.fillRect(26, sy + 52, W - 52, H - sy - 56);
  if (open) { k.fillStyle = '#d99a3e'; k.fillRect(26, sy + 52, W - 52, H - sy - 56); for (let i = 0; i < 26; i++) { const col = rng.pick(['#d8345f', '#1f8f85', '#f2e6c9', '#2d3d8f', '#8e3bb0']); for (const q of [g, k]) { q.fillStyle = col; } const x = 34 + rng.range(0, W - 88), y = sy + 62 + rng.int(3) * 22; g.fillRect(x, y, 12, 16); k.globalAlpha = 0.6; k.fillRect(x, y, 12, 16); k.globalAlpha = 1; } }
  else for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#4b555e' : '#6b7680'; g.fillRect(26, sy + 52 + i * 6, W - 52, 4); }
  const sc = rng.pick([['#d8243f', '#ffe9a8'], ['#0f6f69', '#fff0c9'], ['#f2b32b', '#4a1030'], ['#253a8e', '#ffd75e'], ['#6f1f7a', '#ffe1f0']]);
  g.fillStyle = sc[0]; g.fillRect(10, sy - 2, W - 20, 44); g.strokeStyle = sc[1]; g.lineWidth = 4; g.strokeRect(15, sy + 3, W - 30, 34);
  g.font = '30px Bungee, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = sc[1]; g.fillText(name, W / 2, sy + 21, W - 48);
  k.fillStyle = shade(sc[0], -0.35); k.fillRect(10, sy - 2, W - 20, 44); k.font = g.font; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = sc[1]; k.fillText(name, W / 2, sy + 21, W - 48);
  return { map: tex(c), emissiveMap: tex(e), windows };
}

/** A smashed pane: dark room behind, cracks running out from where the ball went in. */
export function crackTexture(seed = 1) {
  const S = 256, rng = new Rng(seed), [c, g] = canvas(S, S);
  // The bulb inside swings on its wire: a dim, warm room behind the broken glass.
  const room = g.createRadialGradient(S * 0.5, S * 0.35, 8, S * 0.5, S * 0.5, S * 0.75);
  room.addColorStop(0, '#b8783c'); room.addColorStop(0.55, '#5a3324'); room.addColorStop(1, '#1a1020');
  g.fillStyle = room; g.fillRect(0, 0, S, S);
  const cx = S * rng.range(0.38, 0.62), cy = S * rng.range(0.38, 0.62);
  g.fillStyle = '#000'; g.beginPath(); g.ellipse(cx, cy, 22, 19, rng.range(0, 3), 0, 7); g.fill();
  g.strokeStyle = 'rgba(235,245,255,.92)'; g.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    let a = i / 14 * Math.PI * 2 + rng.range(-0.2, 0.2), x = cx, y = cy;
    g.lineWidth = rng.range(1.4, 3.2); g.beginPath(); g.moveTo(x, y);
    for (let q = 0; q < 6; q++) { const len = rng.range(16, 34); a += rng.range(-0.35, 0.35); x += Math.cos(a) * len; y += Math.sin(a) * len; g.lineTo(x, y); }
    g.stroke();
  }
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(235,245,255,.6)';
  for (const r of [30, 52, 80]) { g.beginPath(); for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI * 2, rr = r * rng.range(0.85, 1.15); const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
  g.strokeStyle = '#2a2038'; g.lineWidth = 10; g.strokeRect(0, 0, S, S);
  return tex(c);
}

/** A person leaning out of a window, in silhouette, waving a fist. */
export function silhouetteTexture() {
  const [c, g] = canvas(128, 160);
  g.fillStyle = '#120b18';
  g.beginPath(); g.arc(64, 54, 22, 0, 7); g.fill();
  g.beginPath(); g.moveTo(22, 160); g.quadraticCurveTo(26, 86, 64, 82); g.quadraticCurveTo(102, 86, 106, 160); g.fill();
  g.lineWidth = 15; g.lineCap = 'round'; g.strokeStyle = '#120b18';
  g.beginPath(); g.moveTo(94, 104); g.lineTo(112, 64); g.lineTo(104, 30); g.stroke();
  g.beginPath(); g.arc(103, 24, 11, 0, 7); g.fill();
  return tex(c);
}

export function groundTexture(seed, pitchColor, radius) {
  const S = 2048, rng = new Rng(seed), [c, g] = canvas(S, S);
  const px = S / (radius * 2 + 16);
  g.fillStyle = '#9a6d45'; g.fillRect(0, 0, S, S);
  grime(g, S, S, rng, 1300, 0.05);
  for (let i = 0; i < 170; i++) {
    const a = rng.range(0, 7), r = Math.sqrt(rng.range(0.1, 1)) * radius * px, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, q = rng.range(14, 62);
    const soft = g.createRadialGradient(x, y, 0, x, y, q);
    const tint = rng.pick(['116,134,62', '92,116,56', '70,46,32', '176,128,82']);
    soft.addColorStop(0, `rgba(${tint},.34)`); soft.addColorStop(1, `rgba(${tint},0)`);
    g.fillStyle = soft; g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  // Tufts and pebbles
  for (let i = 0; i < 2600; i++) { g.fillStyle = rng.pick(['rgba(96,120,52,.5)', 'rgba(60,40,26,.35)', 'rgba(236,204,150,.35)']); g.fillRect(rng.range(0, S), rng.range(0, S), rng.range(1, 2.6), rng.range(1, 2.6)); }
  // Worn middle
  const w = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, 17 * px);
  w.addColorStop(0, 'rgba(226,186,130,.75)'); w.addColorStop(1, 'rgba(226,186,130,0)');
  g.fillStyle = w; g.fillRect(0, 0, S, S);
  // Scooter tracks
  g.strokeStyle = 'rgba(40,26,20,.18)'; g.lineWidth = 3;
  for (let i = 0; i < 5; i++) { const y = rng.range(0, S); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(S * 0.3, rng.range(0, S), S * 0.7, rng.range(0, S), S, rng.range(0, S)); g.stroke(); }
  // Chalk ring and a thirty-yard dashes ring
  g.strokeStyle = 'rgba(255,246,226,.92)'; g.lineWidth = 9; g.beginPath(); g.arc(S / 2, S / 2, radius * px, 0, 7); g.stroke();
  g.setLineDash([18, 32]); g.lineWidth = 4; g.strokeStyle = 'rgba(255,246,226,.35)'; g.beginPath(); g.arc(S / 2, S / 2, radius * 0.58 * px, 0, 7); g.stroke(); g.setLineDash([]);
  // Paving outside
  g.save(); g.beginPath(); g.rect(0, 0, S, S); g.moveTo(S / 2 + (radius + 1) * px, S / 2); g.arc(S / 2, S / 2, (radius + 1) * px, 0, Math.PI * 2, true); g.clip();
  g.fillStyle = '#5c5266'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 16) for (let x = 0; x < S; x += 24) { g.fillStyle = `rgba(${rng.chance(0.5) ? '255,240,220' : '0,0,0'},${rng.range(0, 0.09)})`; g.fillRect(x + (y / 16 % 2) * 12, y, 22, 14); }
  g.restore();
  return { map: tex(c), size: radius * 2 + 16 };
}

export function pitchTexture(color, seed) {
  const W = 256, H = 1536, rng = new Rng(seed), [c, g] = canvas(W, H);
  g.fillStyle = hex(color); g.fillRect(0, 0, W, H);
  grime(g, W, H, rng, 420, 0.1);
  for (let i = 0; i < 22; i++) { g.strokeStyle = 'rgba(20,12,8,.25)'; g.lineWidth = rng.range(0.6, 2); g.beginPath(); let x = rng.range(0, W), y = rng.range(0, H); g.moveTo(x, y); for (let q = 0; q < 6; q++) { x += rng.range(-30, 30); y += rng.range(-40, 40); g.lineTo(x, y); } g.stroke(); }
  const m = H / 21; // canvas covers z from -10.5 to +10.5
  const line = (z, x0, x1) => { g.fillStyle = 'rgba(255,250,235,.92)'; g.fillRect(W / 2 + x0 * W / 3.2, (z + 10.5) * m - 4, (x1 - x0) * W / 3.2, 8); };
  for (const s of [1, -1]) { line(s * 7.8, -1.6, 1.6); line(s * 9, -0.9, 0.9); g.fillStyle = 'rgba(255,250,235,.8)'; for (const x of [-0.95, 0.95]) g.fillRect(W / 2 + x * W / 3.2 - 3, (s > 0 ? 7.8 + 10.5 : -9.6 + 10.5) * m, 6, 1.8 * m); }
  return tex(c);
}

export function glowTexture() {
  const [c, g] = canvas(64, 64), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,.62)'); r.addColorStop(0.5, 'rgba(255,255,255,.13)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return tex(c, { srgb: false });
}
export function jerseyTexture(number, name, bg, fg) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = bg; g.fillRect(0, 0, 128, 128);
  g.fillStyle = fg; g.textAlign = 'center'; g.font = '700 18px Mukta, sans-serif'; g.fillText(name.toUpperCase(), 64, 28, 118);
  g.font = '74px Bungee, Impact, sans-serif'; g.textBaseline = 'middle'; g.fillText(number, 64, 78);
  return tex(c);
}
export function lanternTexture(color, golden = false) {
  const [c, g] = canvas(128, 128);
  g.fillStyle = color; g.fillRect(0, 0, 128, 128);
  if (golden) {
    // Gold leaf: bright bands and a painted star.
    const gr = g.createLinearGradient(0, 0, 128, 0);
    for (let i = 0; i <= 8; i++) gr.addColorStop(i / 8, i % 2 ? '#fff0a0' : '#ffb800');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#c2410c'; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 11 : 26; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 8; i += 2) g.fillRect(i * 16, 0, 16, 128);
  g.strokeStyle = 'rgba(60,10,20,.4)'; g.lineWidth = 2; for (let y = 10; y < 128; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  return tex(c);
}
export function signTexture(lines, bg, fg, w = 512, h = 160) {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 10; g.strokeRect(12, 12, w - 24, h - 24);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.font = `${Math.floor((h - 50) / lines.length * 0.86)}px Bungee, Impact, sans-serif`; g.fillText(l, w / 2, 25 + (h - 50) * (i + 0.5) / lines.length + 3, w - 60); });
  return tex(c);
}
export function skyTexture(cols, seed) {
  const W = 4096, H = 1024, hz = H * 0.5, rng = new Rng(seed), [c, g] = canvas(W, H);
  const l = g.createLinearGradient(0, 0, 0, H);
  l.addColorStop(0, hex(cols[0])); l.addColorStop(0.34, hex(cols[1])); l.addColorStop(0.5, hex(cols[2])); l.addColorStop(0.53, hex(cols[1])); l.addColorStop(1, hex(cols[0]));
  g.fillStyle = l; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) { const y = Math.pow(rng.next(), 1.4) * hz * 0.9; g.fillStyle = `rgba(255,250,235,${rng.range(0.15, 0.9) * (1 - y / hz)})`; const r = rng.range(0.6, 2); g.beginPath(); g.arc(rng.range(0, W), y, r, 0, 7); g.fill(); }
  // Two rows of distant rooftops
  for (const [tint, low, high, step] of [[shade(hex(cols[1]), -0.35), 20, 62, 60], [hex(cols[0]), 8, 40, 46]]) {
    for (let x = 0; x < W;) {
      const w = rng.range(step * 0.5, step * 1.3), h = rng.range(low, high), y = hz + 6 - h;
      g.fillStyle = tint; g.fillRect(x, y, w + 1, h + 30);
      if (rng.chance(0.3)) g.fillRect(x + w * 0.3, y - 9, w * 0.3, 10);
      if (rng.chance(0.2)) g.fillRect(x + w / 2, y - 22, 2, 24);
      g.fillStyle = 'rgba(255,205,120,.75)';
      for (let q = 0; q < 5; q++) if (rng.chance(0.45)) g.fillRect(x + rng.range(4, w - 6), y + rng.range(5, h), 3, 4);
      x += w;
    }
  }
  const t = tex(c); t.mapping = THREE.EquirectangularReflectionMapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}
export function toonRamp() {
  const d = new Uint8Array([96, 160, 228, 255]);
  const t = new THREE.DataTexture(d, 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}
