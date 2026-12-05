import * as THREE from '../../vendor/three.module.min.js';
import { getGlow } from './world.js';

/** A pool of soft particles plus the ball's trail. */
export class Effects {
  constructor(scene, max = 420) {
    this.max = max; this.n = 0; this.items = [];
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.34, map: getGlow(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false; scene.add(this.points);
    this.trailN = 26;
    this.trailPos = new Float32Array(this.trailN * 3); this.trailCol = new Float32Array(this.trailN * 3);
    const tg = this.trailGeo = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(this.trailCol, 3));
    this.trail = new THREE.Points(tg, new THREE.PointsMaterial({ size: 0.24, map: getGlow(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.trail.frustumCulled = false; scene.add(this.trail);
    this.hist = [];
  }
  burst(x, y, z, { n = 14, color = 0xffd27a, speed = 2, up = 1.5, life = 0.7, g = 5 } = {}) {
    const cols = [].concat(color).map((c) => new THREE.Color(c));
    for (let i = 0; i < n && this.items.length < this.max; i++) {
      const a = Math.random() * 6.28, s = speed * (0.3 + Math.random() * 0.7);
      this.items.push({ x, y, z, vx: Math.cos(a) * s, vy: up * (0.3 + Math.random()), vz: Math.sin(a) * s, t: 0, life: life * (0.6 + Math.random() * 0.7), g, c: cols[i % cols.length] });
    }
  }
  pushTrail(x, y, z, on) {
    if (on) this.hist.unshift([x, y, z]); else this.hist.pop();
    this.hist.length = Math.min(this.hist.length, this.trailN);
    for (let i = 0; i < this.trailN; i++) {
      const h = this.hist[i], k = h ? Math.pow(1 - i / this.trailN, 1.6) * 0.75 : 0;
      this.trailPos.set(h || [0, -50, 0], i * 3); this.trailCol.set([k, k * 0.78, k * 0.42], i * 3);
    }
    this.trailGeo.attributes.position.needsUpdate = this.trailGeo.attributes.color.needsUpdate = true;
  }
  clearTrail() { this.hist.length = 0; }
  update(dt) {
    this.items = this.items.filter((p) => (p.t += dt) < p.life);
    for (let i = 0; i < this.max; i++) {
      const p = this.items[i];
      if (!p) { this.pos[i * 3 + 1] = -60; continue; }
      p.vy -= p.g * dt; p.x += p.vx * dt; p.y = Math.max(0.03, p.y + p.vy * dt); p.z += p.vz * dt;
      const k = 1 - p.t / p.life;
      this.pos.set([p.x, p.y, p.z], i * 3); this.col.set([p.c.r * k, p.c.g * k, p.c.b * k], i * 3);
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true;
  }
}
