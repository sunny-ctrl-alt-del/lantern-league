import * as THREE from '../../vendor/three.module.min.js';
import { Rng, wrapDeg } from '../sim/util.js';
import { facade, groundTexture, pitchTexture, glowTexture, lanternTexture, signTexture, skyTexture, shade, crackTexture, silhouetteTexture } from './textures.js';
import { toon, Figure } from './figure.js';

const polar = (deg, r) => { const a = deg * Math.PI / 180; return [Math.sin(a) * r, -Math.cos(a) * r]; };
const RAD = Math.PI / 180;
const BULBS = [0xffd27a, 0xff8f5c, 0xff5f8f, 0x6fe3d4, 0xffe9b8];
let glowTex;
export const getGlow = () => (glowTex ??= glowTexture());

/** Everything that stays put for a match: ground, buildings, lights and crowd. */
export class World {
  constructor(cond, quality) {
    this.group = new THREE.Group();
    this.cond = cond; this.quality = quality;
    this.time = { value: 0 }; this.cheer = { value: 0.12 };
    this.lanterns = []; this.spinners = [];
    // Things the stage should react to: a lantern hitting the ground, a dog leaving, and so on.
    this.events = []; this.shards = []; this.pops = []; this.smashed = new Set(); this.powered = []; this.decals = [];
    const v = cond.venue, R = cond.radius;
    this.R = R;
    this.rng = new Rng(v.seed);
    this.sky = skyTexture(v.sky, v.seed);
    this.ground(); this.pitch(); this.stumps();
    this.buildings(); this.landmark(); this.terraces(); this.lights(); this.props();
    if (cond.lanterns) this.targets();
  }

  add(geo, mat, x = 0, y = 0, z = 0, ry = 0) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; this.group.add(m); return m;
  }

  ground() {
    const { map, size } = groundTexture(this.cond.venue.seed, 0, this.R);
    const m = this.add(new THREE.PlaneGeometry(size, size), new THREE.MeshLambertMaterial({ map }));
    m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
    const far = this.add(new THREE.CircleGeometry(190, 40), new THREE.MeshLambertMaterial({ color: 0x2b2433 }), 0, -0.06, 0);
    far.rotation.x = -Math.PI / 2;
    // Painted boundary kerb
    const n = 72, kerb = new THREE.InstancedMesh(new THREE.BoxGeometry(2 * Math.PI * this.R / n * 0.96, 0.16, 0.26), new THREE.MeshLambertMaterial(), n);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const deg = i * 360 / n, [x, z] = polar(deg, this.R + 0.25);
      q.setFromAxisAngle(up, -deg * Math.PI / 180);
      kerb.setMatrixAt(i, M.compose(new THREE.Vector3(x, 0.07, z), q, new THREE.Vector3(1, 1, 1)));
      kerb.setColorAt(i, c.set(i % 2 ? 0xffb01f : 0xf7eedb));
    }
    this.group.add(kerb);
  }

  pitch() {
    const m = this.add(new THREE.PlaneGeometry(3.2, 21), new THREE.MeshLambertMaterial({ map: pitchTexture(this.cond.pitchInfo.color, this.cond.venue.seed) }), 0, 0.012, 0);
    m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
  }

  stumps() {
    this.wickets = {};
    for (const end of [1, -1]) {
      const g = new THREE.Group(); g.position.z = 9 * end;
      const wood = toon('#e8b75a'), parts = [];
      for (const x of [-0.105, 0, 0.105]) {
        const pivot = new THREE.Group(); pivot.position.x = x;
        const s = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.74, 8), wood); s.position.y = 0.37; s.castShadow = true; pivot.add(s);
        const tape = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.1, 8), toon(['#ff3d7f', '#17c3b2', '#ffb01f'][parts.length])); tape.position.y = 0.6; pivot.add(tape);
        g.add(pivot); parts.push(pivot);
      }
      const bails = [-0.053, 0.053].map((x) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 0.022), toon('#fff2d8')); b.position.set(x, 0.75, 0); g.add(b); return b; });
      // A brick base, as on any lane without soft earth
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.16), toon('#b4472f')));
      this.group.add(g);
      this.wickets[end] = { g, parts, bails, t: -1 };
    }
  }
  breakWicket(end) {
    const w = this.wickets[end]; if (w.t >= 0) return;
    w.t = 0;
    w.v = w.bails.map(() => ({ x: (Math.random() - 0.5) * 3, y: 3 + Math.random() * 2, z: end * (1 + Math.random() * 2.5), r: Math.random() * 14 }));
    w.lean = w.parts.map((_, i) => (i === 1 ? 1 : Math.random()) * 0.9 * end);
  }
  resetWickets() {
    for (const w of Object.values(this.wickets)) {
      w.t = -1; w.parts.forEach((p) => p.rotation.set(0, 0, 0));
      w.bails.forEach((b, i) => { b.position.set(i ? 0.053 : -0.053, 0.75, 0); b.rotation.set(0, 0, 0); });
    }
  }

  buildings() {
    const { venue } = this.cond, R = this.R, rng = this.rng;
    const faces = Array.from({ length: this.quality === 'low' ? 5 : 8 }, (_, i) => facade(venue.seed + i * 13, venue.wall[i % venue.wall.length]));
    const mats = faces.map((f) => new THREE.MeshLambertMaterial({ map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.95 }));
    this.faces = faces;
    for (const m of mats) this.powered.push((k) => { m.emissiveIntensity = 0.95 * k; });
    const roof = new THREE.MeshLambertMaterial({ color: 0x3a3040 }), tank = toon('#1c1a22'), dish = toon('#c9c4ba'), railMat = toon('#7a6a72');
    this.roofs = [];
    let deg = -180;
    while (deg < 180) {
      const w = rng.range(8, 12.5), span = w / (R + 8.5) * 180 / Math.PI;
      const mid = deg + span / 2;
      const isAunty = Math.abs(wrapDeg(mid - venue.aunty)) < span / 2 + 0.01;
      deg += span + 0.5;
      if (this.open(mid)) continue;
      const h = isAunty ? 11.5 : rng.range(6.5, 13), d = 7, r = R + 6.2 + d / 2;
      const [x, z] = polar(mid, r), ry = -mid * Math.PI / 180;
      const face = (this.roofs.length * 3 + rng.int(2)) % mats.length, mat = mats[face];
      const b = this.add(new THREE.BoxGeometry(w, h, d), [roof, roof, roof, roof, mat, roof], x, h / 2, z, ry);
      b.matrixAutoUpdate = false; b.updateMatrix();
      // Parapet and roof clutter
      const g = new THREE.Group(); g.position.set(x, h, z); g.rotation.y = ry; this.group.add(g);
      const put = (geo, m, px, py, pz) => { const q = new THREE.Mesh(geo, m); q.position.set(px, py, pz); g.add(q); return q; };
      put(new THREE.BoxGeometry(w, 0.7, 0.25), mat.map ? toon(shade(venue.wall[rng.int(5)], -0.2)) : roof, 0, 0.35, d / 2 - 0.12);
      if (rng.chance(0.6)) { put(new THREE.CylinderGeometry(0.8, 0.8, 1.5, 12), tank, rng.range(-w / 3, w / 3), 1.6, -1); put(new THREE.BoxGeometry(1.7, 0.9, 1.7), railMat, 0, 0.45, -1); }
      if (rng.chance(0.4)) { const s = put(new THREE.SphereGeometry(0.6, 10, 5, 0, 7, 0, 1.1), dish, rng.range(-w / 3, w / 3), 1.2, 1.5); s.rotation.set(1.9, 0, 0.4); }
      if (rng.chance(0.5)) put(new THREE.CylinderGeometry(0.03, 0.03, 3.6, 5), railMat, w / 3, 1.8, 0);
      if (rng.chance(0.5)) this.washing(g, w, rng);
      this.roofs.push({ x, z, ry, w, h, d, mid, isAunty, face });
    }
    this.auntyHouse(venue.aunty, R + 5.3);
  }
  open(deg) {
    if (this.cond.venueId === 'harbour') return Math.abs(wrapDeg(deg - 150)) < 62;
    if (this.cond.venueId === 'railway') return Math.abs(wrapDeg(deg - 65)) < 40;
    return this.cond.venueId === 'chowk' && Math.abs(wrapDeg(deg - 8)) < 9;
  }
  washing(g, w, rng) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.02, 0.02), toon('#d8cfc0')); line.position.set(0, 1.7, 2); g.add(line);
    for (let i = 0; i < 5; i++) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(0.6, rng.range(0.6, 1)), new THREE.MeshLambertMaterial({ color: rng.pick([0xff3d7f, 0x17c3b2, 0xffb01f, 0xf7eedb, 0x6a4bd8]), side: THREE.DoubleSide }));
      c.position.set(-w * 0.28 + i * w * 0.14, 1.25, 2); g.add(c); this.spinners.push({ o: c, kind: 'flap', ph: rng.range(0, 6) });
    }
  }
  auntyHouse(deg, r) {
    const [x, z] = polar(deg, r), g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = -deg * Math.PI / 180; this.group.add(g);
    const put = (geo, m, px, py, pz) => { const q = new THREE.Mesh(geo, m); q.position.set(px, py, pz); g.add(q); return q; };
    const pink = toon('#ff5f9a'), w = 2 * Math.tan(6.5 * Math.PI / 180) * r;
    put(new THREE.BoxGeometry(w, 0.25, 1.8), pink, 0, 4.2, 0.6);
    put(new THREE.BoxGeometry(w, 7.4, 0.12), new THREE.MeshLambertMaterial({ color: 0xf28ab2, emissive: 0x7a2348, emissiveIntensity: 0.55 }), 0, 5.8, -0.05);
    for (let i = 0; i <= 12; i++) put(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), toon('#fff2d8'), -w / 2 + i * w / 12, 4.8, 1.45);
    put(new THREE.BoxGeometry(w, 0.09, 0.1), toon('#fff2d8'), 0, 5.3, 1.45);
    put(new THREE.PlaneGeometry(2.3, 2.6), new THREE.MeshBasicMaterial({ color: 0xffd890 }), 0, 5.8, 0.03);
    for (const s of [-1, 1]) { put(new THREE.PlaneGeometry(1, 1.6), new THREE.MeshBasicMaterial({ color: 0xffc56b }), s * 2.7, 6, 0.03); for (let i = 0; i < 2; i++) { put(new THREE.CylinderGeometry(0.2, 0.15, 0.3, 8), toon('#b4472f'), s * (1.9 + i * 0.8), 5.5, 1.45); put(new THREE.SphereGeometry(0.28, 8, 6), toon('#2f9e57'), s * (1.9 + i * 0.8), 5.82, 1.45); } }
    const sign = put(new THREE.PlaneGeometry(5.4, 1.25), new THREE.MeshBasicMaterial({ map: signTexture(['AUNTY LIVES HERE', 'HIT IT AND YOU ARE OUT'], '#fff2d8', '#c8102e') }), 0, 8.7, 0.1);
    sign.rotation.x = 0.05; sign.position.y = 8.75;
    this.aunty = new Figure({ colors: ['#8a2be2', '#5a1b8c', '#ffd75e'], plain: true, seed: 2 });
    this.aunty.root.position.set(0.2, 4.3, 0.75); g.add(this.aunty.root);
    // Sari, bun and rolling pin
    this.aunty.hips.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.86, 14, 1), toon('#8a2be2'))); this.aunty.hips.children.at(-1).position.y = -0.42;
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.365, 0.1, 14, 1), toon('#ffd75e')); hem.position.y = -0.8; this.aunty.hips.add(hem);
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.055, 6, 18), toon('#ffd75e')); sash.position.set(0, 0.3, 0); sash.rotation.set(Math.PI / 2, 0.75, 0); this.aunty.torso.add(sash);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), toon('#15100f')); bun.position.set(0, 0.14, -0.15); this.aunty.head.add(bun);
    const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 8), toon('#e0b070')); pin.rotation.x = Math.PI / 2; pin.position.set(0, -0.3, 0.1); this.aunty.armR.el.add(pin);
    this.aunty.root.scale.setScalar(1.15);
    this.auntyMood = 0;
    const lamp = new THREE.PointLight(0xff7fb0, 26, 16, 1.7); lamp.position.set(0, 6.5, 3); g.add(lamp);
  }

  landmark() {
    const R = this.R, id = this.cond.venueId, g = new THREE.Group(); this.group.add(g);
    const put = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); g.add(q); return q; };
    if (id === 'chowk') {
      const [x, z] = polar(8, R + 12), t = new THREE.Group(); t.position.set(x, 0, z); t.rotation.y = -8 * Math.PI / 180; g.add(t);
      const box = (geo, m, px, py, pz) => { const q = new THREE.Mesh(geo, m); q.position.set(px, py, pz); t.add(q); return q; };
      const stone = toon('#c98a5a'), trim = toon('#f2dcb0'), dark = toon('#2a1420');
      box(new THREE.BoxGeometry(6.4, 15, 6.4), stone, 0, 7.5, 0);
      box(new THREE.BoxGeometry(7.4, 0.7, 7.4), trim, 0, 15.2, 0);
      box(new THREE.BoxGeometry(5.2, 5.4, 5.2), stone, 0, 18, 0);
      box(new THREE.BoxGeometry(6, 0.5, 6), trim, 0, 20.9, 0);
      box(new THREE.ConeGeometry(4, 4, 4).rotateY(Math.PI / 4), toon('#2f8f8b'), 0, 23, 0);
      box(new THREE.CircleGeometry(2.1, 32), dark, 0, 18.1, 2.64);
      box(new THREE.CircleGeometry(1.85, 32), new THREE.MeshBasicMaterial({ color: 0xffe9b0 }), 0, 18.1, 2.68);
      this.clock = { hands: [], spin: 0, pos: new THREE.Vector3() };
      for (const [len, rot] of [[1, 0.8], [1.5, -1.1]]) { const hand = box(new THREE.BoxGeometry(0.16, len, 0.05).translate(0, len / 2, 0), dark, 0, 18.1, 2.74); hand.rotation.z = rot; this.clock.hands.push(hand); }
      t.updateMatrixWorld(true); this.clock.pos.set(0, 18.1, 3).applyMatrix4(t.matrixWorld);
      this.clock.tower = { x, z, mid: 8, w: 6.4, d: 6.4, h: 20.6 };
      for (const s of [-1, 0, 1]) box(new THREE.PlaneGeometry(1, 2.4), new THREE.MeshBasicMaterial({ color: 0xffb85a }), s * 1.9, 10.5, 3.25);
    } else if (id === 'harbour') {
      const sea = put(new THREE.CircleGeometry(150, 48, 0, Math.PI * 2), new THREE.MeshLambertMaterial({ color: 0x0d4a5c, emissive: 0x06303f, emissiveIntensity: 0.6 }), 0, 0, 0);
      sea.rotation.x = -Math.PI / 2; const [sx, sz] = polar(150, R + 12 + 150); sea.position.set(sx, 0.05, sz);
      for (let i = 0; i < 7; i++) {
        const [x, z] = polar(150 + (i - 3) * 14, R + 20 + (i * 17) % 23), b = new THREE.Group(); b.position.set(x, 0.3, z); b.rotation.y = i * 1.3; g.add(b);
        const hull = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 4, 3, 10).rotateX(Math.PI / 2).scale(1, 0.55, 1), toon(['#e2543f', '#2f6bff', '#f2b32b', '#17a08f'][i % 4])); b.add(hull);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 5), toon('#c9a06a')); mast.position.y = 2.6; b.add(mast);
        this.glowAt(x, 5, z, 0xffcf7a, 2.4); this.spinners.push({ o: b, kind: 'bob', ph: i });
      }
      const [lx, lz] = polar(112, R + 26);
      put(new THREE.CylinderGeometry(1.4, 2.2, 14, 14), toon('#f7eedb'), lx, 7, lz); put(new THREE.CylinderGeometry(1.72, 1.9, 2.4, 14), toon('#e2543f'), lx, 7, lz); put(new THREE.CylinderGeometry(1.2, 1.2, 1.6, 12), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }), lx, 14.9, lz); put(new THREE.ConeGeometry(1.7, 1.5, 14), toon('#e2543f'), lx, 16.4, lz);
      this.glowAt(lx, 15, lz, 0xfff0b0, 10);
    } else {
      const [cx, cz] = polar(65, R + 13), ry = -65 * Math.PI / 180, t = new THREE.Group(); t.position.set(cx, 0, cz); t.rotation.y = ry; g.add(t);
      const box = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); t.add(q); return q; };
      box(new THREE.BoxGeometry(80, 1, 6), toon('#5a4a44'), 0, 0.5, 0);
      // The night local: five carriages that run along the yard every so often.
      const train = new THREE.Group(); t.add(train);
      const car = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); train.add(q); return q; };
      this.train = { g: train, cars: [], x: 0, mid: 65, cx, cz, t: 14, run: false };
      for (let i = -2; i <= 2; i++) {
        const c = new THREE.Group(); c.position.x = i * 14; train.add(c); this.train.cars.push(c);
        const put = (geo, m, x, y, z) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); c.add(q); return q; };
        put(new THREE.BoxGeometry(13.4, 3.4, 3.2), toon(['#c8402f', '#2a5ea8'][Math.abs(i) % 2]), 0, 3, 0); put(new THREE.BoxGeometry(13.4, 0.3, 3.3), toon('#f2dcb0'), 0, 2.3, 0); put(new THREE.BoxGeometry(13.4, 0.5, 2.8), toon('#b9b2a6'), 0, 4.9, 0);
        for (let k = -4; k <= 4; k++) put(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ color: (k + i) % 3 ? 0xffd98a : 0x2a2038 }), k * 1.4, 3.5, 1.62);
      }
      this.trainBall = car(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0c8 }), 0, 5.3, 0); this.trainBall.visible = false;
      for (const s of [-1, 1]) { box(new THREE.CylinderGeometry(0.12, 0.16, 9), toon('#3a3238'), s * 20, 4.5, 4); box(new THREE.BoxGeometry(0.8, 2.2, 0.5), toon('#15101a'), s * 20, 8.6, 4); const [gx, gz] = polar(65 + s * 22, R + 11); this.glowAt(gx, 9, gz, s > 0 ? 0xff4a3d : 0x4dff8a, 4); }
    }
  }

  terraces() {
    // Two painted steps of seating, and a crowd that bounces in the vertex shader.
    const R = this.R, rng = this.rng, spots = [];
    const stepMat = new THREE.MeshLambertMaterial({ color: 0x6a5568 });
    for (let deg = -180; deg < 180; deg += 10) {
      if (this.open(deg) && this.cond.venueId !== 'railway') continue;
      if (Math.abs(deg) < 5 && this.cond.venueId === 'chowk') continue;
      const ry = -deg * Math.PI / 180;
      for (let s = 0; s < 2; s++) {
        const r = R + 3.1 + s * 1.3, [x, z] = polar(deg, r), w = 2 * r * Math.tan(5 * Math.PI / 180) * 0.96;
        this.add(new THREE.BoxGeometry(w, 0.55 + s * 0.6, 1.25), stepMat, x, (0.55 + s * 0.6) / 2, z, ry);
        for (let i = 0; i < 6; i++) if (rng.chance(0.8)) { const [px, pz] = polar(deg + (i - 2.5) * 10 / 6 + rng.range(-0.4, 0.4), r + rng.range(-0.2, 0.3)); spots.push([px, 0.55 + s * 0.6, pz]); }
      }
    }
    for (const r of this.roofs) {
      if (r.isAunty) continue;
      const n = rng.int(7);
      for (let i = 0; i < n; i++) { const [px, pz] = polar(r.mid + rng.range(-0.4, 0.4) * r.w / (this.R + 9) * 57, this.R + 6.9); spots.push([px, r.h, pz]); }
    }
    const list = this.quality === 'low' ? spots.filter((_, i) => i % 2) : spots, n = list.length;
    const body = new THREE.CapsuleGeometry(0.24, 0.46, 2, 7).translate(0, 0.46, 0), head = new THREE.SphereGeometry(0.16, 8, 6).translate(0, 1.06, 0), arm = new THREE.CapsuleGeometry(0.06, 0.5, 2, 5);
    const arms = arm.clone().rotateZ(-0.5).translate(0.28, 1.1, 0);
    const phase = new Float32Array(n).map(() => rng.next() * 6.28);
    const tints = [0xff8a1f, 0x2f6bff, 0xe5262b, 0x22c7a9, 0xffd84d, 0x7c4dff, 0xf7eedb, 0xff5f9a, 0x12b5cb];
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const [geo, kind] of [[body, 'body'], [head, 'head'], [arms, 'arm']]) {
      geo.setAttribute('phase', new THREE.InstancedBufferAttribute(phase, 1));
      const mat = new THREE.MeshLambertMaterial();
      mat.onBeforeCompile = (s) => {
        s.uniforms.uTime = this.time; s.uniforms.uCheer = this.cheer;
        s.vertexShader = 'attribute float phase; uniform float uTime; uniform float uCheer;\n' + s.vertexShader.replace('#include <begin_vertex>', `
          vec3 transformed = vec3(position);
          float hop = abs(sin(uTime * (3.2 + fract(phase * 3.7) * 2.6) + phase));
          transformed.y += hop * uCheer * 0.5;
          ${kind === 'arm' ? 'transformed.y -= (1.0 - smoothstep(0.1, 0.7, uCheer * (0.5 + fract(phase * 7.1)))) * 0.75;' : ''}
          transformed.x += sin(uTime * 1.3 + phase) * 0.03;`);
      };
      const im = new THREE.InstancedMesh(geo, mat, n);
      const rr = new Rng(5);
      list.forEach(([x, y, z], i) => {
        q.setFromAxisAngle(up, Math.atan2(-x, -z));
        im.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, rr.range(0.9, 1.15), 1)));
        const t = kind === 'body' ? tints[(i * 7 + (i >> 2)) % tints.length] : [0x8a5a3c, 0xa56d47, 0x6f4630, 0xb98256][i % 4];
        im.setColorAt(i, c.set(t));
      });
      im.frustumCulled = false;
      this.group.add(im);
    }
  }

  glowAt(x, y, z, color, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlow(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    s.position.set(x, y, z); s.scale.setScalar(size); this.group.add(s); return s;
  }

  lights() {
    const R = this.R, poles = [], pole = new THREE.CylinderGeometry(0.1, 0.14, 8.6, 7), mat = toon('#4a3a44');
    for (let i = 0; i < 12; i++) { const [x, z] = polar(i * 30, R + 2.2); poles.push([x, 8.4, z]); this.add(pole, mat, x, 4.3, z); }
    const pos = [], col = [], c = new THREE.Color(), wire = [];
    const span = (a, b, sag, n) => {
      let last = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag, a[2] + (b[2] - a[2]) * t];
        if (last) wire.push(...last, ...p);
        last = p;
        if (i && i < n) { pos.push(p[0], p[1] - 0.12, p[2]); c.set(BULBS[(i + pos.length) % BULBS.length]); col.push(c.r, c.g, c.b); }
      }
    };
    poles.forEach((p, i) => span(p, poles[(i + 1) % 12], 1.5, 15));
    // High strings across the ground, out of the ball's way for most shots
    const hi = (deg) => { const [x, z] = polar(deg, R + 7); return [x, 15.5, z]; };
    for (const [a, b] of [[-95, 100], [-140, 40], [-35, 150]]) span(hi(a), hi(b), 2.2, 34);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    this.group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1a1420 })));
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    for (const [size, opacity] of [[1.5, 0.75], [0.42, 1]]) {
      const mat = new THREE.PointsMaterial({ size, map: getGlow(), vertexColors: true, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      this.group.add(new THREE.Points(bg, mat)); this.powered.push((k) => { mat.opacity = opacity * k; });
    }
    this.bulbPos = pos;
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ fog: false }), pos.length / 3), M = new THREE.Matrix4();
    for (let i = 0; i < pos.length / 3; i++) { bulbs.setMatrixAt(i, M.makeTranslation(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])); bulbs.setColorAt(i, c.setRGB(col[i * 3], col[i * 3 + 1], col[i * 3 + 2])); }
    this.group.add(bulbs); this.bulbs = bulbs;
    this.powered.push((k) => bulbs.material.color.setScalar(0.15 + 0.85 * k));
    const moon = this.glowAt(-70, 62, -120, 0xfff0c8, 46); moon.material.opacity = 0.5;
    const disc = this.add(new THREE.CircleGeometry(5, 28), new THREE.MeshBasicMaterial({ color: 0xfff4d8, fog: false }), -70, 62, -120); disc.lookAt(0, 0, 0);

    this.group.add(new THREE.HemisphereLight(0x9a8cff, 0x8a5a3a, 1.25));
    const sun = new THREE.DirectionalLight(0xffe2b0, 2.1);
    sun.position.set(-16, 30, 14); sun.target.position.set(0, 0, 0);
    if (this.quality !== 'low') {
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
      const s = sun.shadow.camera; s.left = s.bottom = -24; s.right = s.top = 24; s.near = 5; s.far = 80; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    }
    this.sun = sun;
    this.group.add(sun, sun.target);
    const rim = new THREE.DirectionalLight(0xff5f9a, 0.7); rim.position.set(20, 12, -18); this.group.add(rim);
    if (this.quality !== 'low') for (const [deg, col2] of [[-120, 0xffa84d], [20, 0x4de0d0], [120, 0xff6a9f]]) { const l = new THREE.PointLight(col2, 90, 34, 1.6); const [x, z] = polar(deg, R + 1); l.position.set(x, 6, z); this.group.add(l); this.powered.push((k) => { l.intensity = 90 * k; }); }
    this.powered.push((k) => { sun.intensity = 2.1 * (0.35 + 0.65 * k); });
  }

  props() {
    // Parked scooters, crates and a chai cart just outside the kerb
    const rng = this.rng, R = this.R;
    for (let i = 0; i < 10; i++) {
      const deg = -170 + i * 36 + rng.range(-6, 6), [x, z] = polar(deg, R + 1.75), g = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = -deg * Math.PI / 180 + rng.range(-0.5, 0.5); this.group.add(g);
      const put = (geo, m, px, py, pz) => { const q = new THREE.Mesh(geo, m); q.position.set(px, py, pz); g.add(q); return q; };
      if (i % 3 === 0) {
        const c = toon(rng.pick(['#e2543f', '#17a08f', '#f2b32b', '#4868d8'])), k = toon('#1a161c');
        for (const s of [-0.6, 0.6]) { const w = put(new THREE.TorusGeometry(0.22, 0.08, 6, 14), k, s, 0.26, 0); w.rotation.y = 0; }
        put(new THREE.CapsuleGeometry(0.22, 0.42, 3, 8).rotateZ(Math.PI / 2), c, -0.35, 0.58, 0); put(new THREE.BoxGeometry(0.6, 0.1, 0.28), k, -0.35, 0.84, 0); put(new THREE.BoxGeometry(0.1, 0.75, 0.36), c, 0.5, 0.65, 0); put(new THREE.CylinderGeometry(0.03, 0.03, 0.6).rotateX(Math.PI / 2), k, 0.5, 1.1, 0);
      } else if (i % 3 === 1) {
        for (let q = 0; q < 3; q++) put(new THREE.BoxGeometry(0.7, 0.45, 0.5), toon(['#2f8f5a', '#d8a23a', '#3a6ab0'][q]), (q % 2) * 0.75 - 0.4, 0.23 + (q > 1 ? 0.45 : 0), 0);
      } else {
        put(new THREE.BoxGeometry(1.6, 0.8, 0.8), toon('#17a08f'), 0, 0.75, 0); put(new THREE.BoxGeometry(1.9, 0.08, 1.2), toon('#ff5f9a'), 0, 2.2, 0); for (const s of [-0.8, 0.8]) put(new THREE.CylinderGeometry(0.04, 0.04, 1.5), toon('#f2dcb0'), s, 1.5, 0.3); put(new THREE.CylinderGeometry(0.22, 0.26, 0.35, 10), toon('#c9c4ba'), 0.3, 1.3, 0); this.glowAt(x, 1.9, z, 0xffb85a, 2.6);
      }
    }
  }

  targets() {
    const cols = ['#ff3d7f', '#ffb01f', '#17c3b2', '#ff6a3d', '#8f6bff'];
    const geo = new THREE.SphereGeometry(0.95, 14, 10).scale(1, 0.82, 1);
    this.cond.lanterns.forEach((l, i) => {
      const col = cols[i % cols.length], g = new THREE.Group();
      g.position.set(l.x, l.y, l.z); this.group.add(g);
      const mat = new THREE.MeshBasicMaterial({ map: lanternTexture(col), fog: false });
      const ball = new THREE.Mesh(geo, mat); g.add(ball);
      for (const s of [1, -1]) { const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.16, 12), toon('#4a1a20')); cap.position.y = s * 0.78; g.add(cap); }
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 8), toon('#ffd84d')); tail.position.y = -1.35; tail.rotation.x = Math.PI; g.add(tail);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 4), toon('#1a1420')); rope.position.set(l.x, l.y + 2.8, l.z); this.group.add(rope);
      const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2), toon('#1a1420')); stub.position.set(l.x, l.y + 4.2, l.z); stub.visible = false; this.group.add(stub);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlow(), color: col, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); glow.scale.setScalar(5.2); g.add(glow);
      this.lanterns.push({ id: l.id, g, glow, mat, rope, stub, col, home: g.position.clone(), hit: 0, ph: i * 1.3, broken: false, fall: null });
    });
  }
  hitLantern(id) { const l = this.lanterns.find((q) => q.id === id); if (l) l.hit = 1; return l; }

  /** The ball goes through the paper: the lantern bursts into flame, the rope snaps and it falls. */
  breakLantern(id) {
    const l = this.lanterns.find((q) => q.id === id);
    if (!l || l.broken) return null;
    l.broken = true; l.hit = 1; l.rope.visible = false; l.stub.visible = true;
    l.fall = { vx: (Math.random() - 0.5) * 2.4, vy: 2.2, vz: (Math.random() - 0.5) * 2.4, spin: (Math.random() - 0.5) * 7, t: 0, landed: false, burn: 1 };
    const p = l.g.position, geo = new THREE.PlaneGeometry(0.42, 0.55);
    for (let i = 0; i < 12; i++) {
      const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: l.mat.map, side: THREE.DoubleSide, transparent: true, fog: false }));
      o.position.copy(p); this.group.add(o);
      const a = Math.random() * 6.28, sp = 2 + Math.random() * 4;
      this.shards.push({ o, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 4, vz: Math.sin(a) * sp, rx: Math.random() * 9, rz: Math.random() * 9, t: 0, life: 2.6 + Math.random() * 1.6 });
    }
    return l;
  }
  /** Dress one lantern in gold: bigger, brighter, with sparks drifting off it. */
  setGolden(id) {
    const l = this.lanterns.find((q) => q.id === id);
    if (!l) return;
    l.golden = true; l.col = '#ffcf3a';
    l.mat.map?.dispose(); l.mat.map = lanternTexture('#ffc21a', true); l.mat.needsUpdate = true;
    l.g.scale.setScalar(1.45); l.baseScale = 1.45; l.glow.material.color.set(l.col);
    const n = 26, pos = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.22, color: 0xffe9a0, map: getGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    pts.frustumCulled = false; this.group.add(pts);
    l.sparks = { pts, pos, seeds: Array.from({ length: n }, (_, i) => ({ a: i / n * 6.28, r: 1.2 + Math.random() * 1.2, y: Math.random() * 3, s: 0.6 + Math.random() }) ) };
  }

  /** For a replay: put one lantern back on its rope, so it can come down again. */
  rehangLantern(id) {
    const l = this.lanterns.find((q) => q.id === id);
    if (!l) return;
    l.broken = false; l.fall = null; l.hit = 0; l.g.position.copy(l.home); l.g.rotation.set(0, 0, 0); l.g.scale.setScalar(l.baseScale || 1);
    l.rope.visible = true; l.stub.visible = false; l.mat.color.setScalar(1); l.glow.material.opacity = 1; l.glow.material.color.set(l.col);
    for (const s of this.shards) this.group.remove(s.o);
    this.shards.length = 0;
  }

  /** New innings, new lanterns: the kids on the wall hang them back up. A fallen golden lantern stays down. */
  resetLanterns(keepDown = []) {
    for (const l of this.lanterns) {
      if (keepDown.includes(l.id)) continue;
      l.broken = false; l.fall = null; l.hit = 0; l.g.position.copy(l.home); l.g.rotation.set(0, 0, 0); l.g.scale.setScalar(l.baseScale || 1);
      l.rope.visible = true; l.stub.visible = false; l.mat.color.setScalar(1); l.glow.material.opacity = 1; l.glow.material.color.set(l.col);
    }
    for (const s of this.shards) this.group.remove(s.o);
    this.shards.length = 0;
  }

  /**
   * Called by the match for a ball flying on beyond the rope. Says what, if anything, it hit:
   * a lit window, a wall, the clock tower, the train, the sea, or nothing yet.
   */
  wallHit(b) {
    const R = this.R, r = Math.hypot(b.x, b.z), deg = Math.atan2(b.x, -b.z) / RAD, id = this.cond.venueId;
    const local = (q) => { const dx = b.x - q.x, dz = b.z - q.z, c = Math.cos(q.mid * RAD), s = Math.sin(q.mid * RAD); return [dx * c + dz * s, -dx * s + dz * c]; };
    if (r > R + 2.9 && r < R + 4.6 && b.y < 1.25 && !(this.open(deg) && id !== 'railway')) return { kind: 'wall' };
    if (Math.abs(wrapDeg(deg - this.cond.venue.aunty)) < 6.5 && r > R + 5.2 && b.y < 11) return { kind: 'wall' };
    for (let i = 0; i < this.roofs.length; i++) {
      const q = this.roofs[i], [lx, lz] = local(q);
      if (Math.abs(lz) > q.d / 2 || Math.abs(lx) > q.w / 2 || b.y > q.h) continue;
      const u = lx / q.w + 0.5, v = b.y / q.h, list = this.faces[q.face].windows;
      const k = list.findIndex((w) => u >= w.u0 - 0.012 && u <= w.u1 + 0.012 && v >= w.v0 - 0.012 && v <= w.v1 + 0.012);
      if (k >= 0 && list[k].lit && !this.smashed.has(i + ':' + k)) return { kind: 'window', gone: true, building: i, window: k };
      return { kind: 'wall' };
    }
    if (this.clock) {
      const q = this.clock.tower, [lx, lz] = local(q);
      if (Math.abs(lx) < q.w / 2 + 0.1 && Math.abs(lz) < q.d / 2 + 0.1 && b.y < q.h) return { kind: 'clock' };
    }
    if (this.train?.run) {
      const q = { x: this.train.cx, z: this.train.cz, mid: this.train.mid }, [lx, lz] = local(q);
      const tx = lx - this.train.x;
      if (Math.abs(lz) < 1.75 && b.y > 1.2 && b.y < 5.3 && Math.abs(tx) < 35 && Math.abs(lx) < 40) return { kind: 'train', gone: true, at: tx };
    }
    if (id === 'harbour' && Math.abs(wrapDeg(deg - 150)) < 62 && r > R + 12 && b.y < 0.5) return { kind: 'sea', gone: true };
    if (r > R + 75) return { kind: 'lost', gone: true };
    return null;
  }

  /** A six through a lit window: cracked glass, the light goes out, somebody leans out. */
  smashWindow(hit) {
    const q = this.roofs[hit.building], w = this.faces[q.face].windows[hit.window];
    if (!q || !w) return null;
    this.smashed.add(hit.building + ':' + hit.window);
    const cw = (w.u1 - w.u0) * q.w, ch = (w.v1 - w.v0) * q.h;
    const lx = ((w.u0 + w.u1) / 2 - 0.5) * q.w, y = (w.v0 + w.v1) / 2 * q.h;
    const c = Math.cos(q.mid * RAD), s = Math.sin(q.mid * RAD), off = q.d / 2 + 0.04;
    const x = q.x + c * lx - s * off, z = q.z + s * lx + c * off;
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(cw * 1.02, ch * 1.02), new THREE.MeshBasicMaterial({ map: crackTexture(hit.building * 31 + hit.window), transparent: true }));
    pane.position.set(x, y, z); pane.rotation.y = -q.mid * RAD; this.group.add(pane); this.decals.push(pane);
    const sil = new THREE.Mesh(new THREE.PlaneGeometry(cw * 0.62, ch * 0.78), new THREE.MeshBasicMaterial({ map: (this.silTex ??= silhouetteTexture()), transparent: true, depthWrite: false }));
    sil.position.set(x - s * 0.02, y - ch * 0.9, z + c * 0.02); sil.rotation.y = pane.rotation.y; sil.visible = false; this.group.add(sil); this.decals.push(sil);
    this.pops.push({ o: sil, t: -0.55, base: y - ch * 0.12, low: y - ch * 0.6, life: 3.6 });
    return { x, y, z, glow: w.glow };
  }

  /** The clock tower chimes and its hands spin. */
  ringClock() { if (this.clock) this.clock.spin = 2.4; return this.clock?.pos; }

  /** A ball lands on the night train and leaves town on its roof. */
  catchTrain(hit) { if (!this.trainBall) return; this.trainBall.visible = true; this.trainBall.position.x = hit.at; }

  /** The lights go out for a moment, then the generator kicks in. */
  powerCut() { this.cut = { t: 0 }; }

  /** A stray dog trots across the ground. */
  dogRun() {
    if (this.dog?.on) return;
    if (!this.dog) this.dog = makeDog();
    const a = Math.random() * 360, b = a + 150 + Math.random() * 60, R = this.R + 1;
    const [x0, z0] = polar(a, R), [x1, z1] = polar(b, R);
    Object.assign(this.dog, { on: true, t: 0, x0, z0, x1, z1, len: Math.hypot(x1 - x0, z1 - z0) });
    this.dog.g.position.set(x0, 0, z0); this.dog.g.rotation.y = Math.atan2(x1 - x0, z1 - z0); this.group.add(this.dog.g);
  }

  /** Moths that circle the lamps on Floodlit nights. */
  setMoths(on) {
    if (!on || this.moths) return;
    const n = 54, pos = new Float32Array(n * 3), seeds = [];
    for (let i = 0; i < n; i++) { const pole = [-30, 0, 30][i % 3], [x, z] = polar(pole, this.R + 2.2); seeds.push({ x, z, a: Math.random() * 6.28, r: 0.4 + Math.random() * 1.2, s: 1.5 + Math.random() * 3, y: 8.2 + Math.random() * 1.6 }); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.16, color: 0xfff0d0, map: getGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    pts.frustumCulled = false; this.group.add(pts);
    this.moths = { pts, pos, seeds };
  }

  /** Knock out one bulb on the string near a direction, for a Floodlit six. */
  popBulb(deg) {
    if (!this.bulbs) return null;
    const [tx, tz] = polar(deg, this.R + 2.2);
    let best = -1, gap = 1e9;
    for (let i = 0; i < this.bulbPos.length / 3; i++) { const d = Math.hypot(this.bulbPos[i * 3] - tx, this.bulbPos[i * 3 + 2] - tz) + Math.abs(this.bulbPos[i * 3 + 1] - 8) * 0.3; if (d < gap) { gap = d; best = i; } }
    if (best < 0) return null;
    this.bulbs.setColorAt(best, new THREE.Color(0x221a22)); this.bulbs.instanceColor.needsUpdate = true;
    return new THREE.Vector3(this.bulbPos[best * 3], this.bulbPos[best * 3 + 1], this.bulbPos[best * 3 + 2]);
  }

  update(dt, t) {
    this.time.value = t;
    for (const l of this.lanterns) {
      if (l.fall) { this.fallLantern(l, dt); continue; }
      l.hit = Math.max(0, l.hit - dt * 0.5);
      if (l.sparks) {
        const { pos, seeds, pts } = l.sparks, p = l.g.position;
        pts.visible = !l.broken;
        seeds.forEach((q, i) => { q.a += dt * q.s; q.y = (q.y + dt * 0.7) % 3; pos[i * 3] = p.x + Math.cos(q.a) * q.r; pos[i * 3 + 1] = p.y - 1.4 + q.y; pos[i * 3 + 2] = p.z + Math.sin(q.a) * q.r; });
        pts.geometry.attributes.position.needsUpdate = true;
      }
      l.g.rotation.z = Math.sin(t * 1.2 + l.ph) * 0.06 + Math.sin(t * 14) * l.hit * 0.5;
      l.g.rotation.y = t * 0.4 + l.ph + l.hit * 10;
      l.glow.scale.setScalar((l.golden ? 9 : 5.2) + Math.sin(t * (l.golden ? 5 : 3) + l.ph) * (l.golden ? 1.2 : 0.3) + l.hit * 9);
    }
    for (const s of this.spinners) {
      if (s.kind === 'flap') s.o.rotation.x = Math.sin(t * 1.6 + s.ph) * 0.16;
      else { s.o.position.y = 0.3 + Math.sin(t * 0.9 + s.ph) * 0.16; s.o.rotation.z = Math.sin(t * 0.7 + s.ph) * 0.05; }
    }
    for (const end of [1, -1]) {
      const w = this.wickets[end]; if (w.t < 0) continue;
      w.t += dt;
      w.parts.forEach((p, i) => { p.rotation.x += (w.lean[i] - p.rotation.x) * Math.min(1, dt * 12); });
      w.bails.forEach((b, i) => { const v = w.v[i]; v.y -= 9.8 * dt; b.position.x += v.x * dt; b.position.y = Math.max(0.03, b.position.y + v.y * dt); b.position.z += (b.position.y > 0.04 ? v.z : 0) * dt; b.rotation.z += v.r * dt; });
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const s = this.shards[i]; s.t += dt;
      // Paper flutters: heavy drag, a little lift, lots of spin.
      s.vx *= 1 - dt * 1.6; s.vz *= 1 - dt * 1.6; s.vy = Math.max(-1.8, s.vy - 6 * dt);
      s.o.position.x += s.vx * dt; s.o.position.y = Math.max(0.05, s.o.position.y + s.vy * dt); s.o.position.z += s.vz * dt;
      s.o.rotation.x += s.rx * dt; s.o.rotation.z += s.rz * dt;
      s.o.material.opacity = Math.min(1, (s.life - s.t) / 0.8);
      if (s.t > s.life) { this.group.remove(s.o); s.o.material.dispose(); this.shards.splice(i, 1); }
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const p = this.pops[i]; p.t += dt;
      p.o.visible = p.t > 0 && p.t < p.life;
      const k = p.t < 0.35 ? Math.max(0, p.t) / 0.35 : p.t > p.life - 0.5 ? (p.life - p.t) / 0.5 : 1;
      p.o.position.y = p.low + (p.base - p.low) * k;
      p.o.rotation.z = Math.sin(p.t * 14) * 0.06;
      if (p.t > p.life) this.pops.splice(i, 1);
    }
    if (this.clock?.spin > 0) { this.clock.spin -= dt; this.clock.hands.forEach((h, i) => { h.rotation.z -= dt * (i ? 9 : 2.5); }); }
    if (this.train) this.runTrain(dt);
    if (this.dog?.on) this.runDog(dt);
    if (this.cut) {
      const c = this.cut; c.t += dt;
      const k = c.t < 0.12 ? 1 - c.t / 0.12 : c.t < 1.5 ? 0.04 : c.t < 2.3 ? (Math.sin(c.t * 40) > 0.2 ? 0.8 : 0.15) : 1;
      for (const f of this.powered) f(k);
      if (c.t > 2.3) { this.cut = null; this.events.push({ type: 'powerback' }); }
    }
    if (this.moths) {
      const { pos, seeds, pts } = this.moths;
      seeds.forEach((m, i) => { m.a += dt * m.s; pos[i * 3] = m.x + Math.cos(m.a) * m.r + Math.sin(t * 7 + i) * 0.15; pos[i * 3 + 1] = m.y + Math.sin(m.a * 1.7) * 0.5; pos[i * 3 + 2] = m.z + Math.sin(m.a) * m.r; });
      pts.geometry.attributes.position.needsUpdate = true;
    }
    this.auntyMood = Math.max(0, this.auntyMood - dt * 0.25);
    if (this.aunty) {
      const a = this.aunty, w = this.auntyMood > 0.1 ? Math.sin(t * 12) * 0.3 : 0;
      a.q.hipY = 0.9; a.q.lean = 0.12;
      a.q.hR.set(-0.3, this.auntyMood > 0.1 ? 0.9 + w * 0.3 : 0.12, 0.25 + w); a.q.hL.set(0.3, 0.08, 0.16);
      a.apply(dt, 10);
    }
  }

  fallLantern(l, dt) {
    const f = l.fall, p = l.g.position;
    if (l.sparks) l.sparks.pts.visible = false;
    f.t += dt;
    if (!f.landed) {
      f.vy -= 7.5 * dt; f.vx *= 1 - dt * 0.6; f.vz *= 1 - dt * 0.6;
      p.x += f.vx * dt; p.y += f.vy * dt; p.z += f.vz * dt;
      l.g.rotation.z += f.spin * dt; l.g.rotation.x += f.spin * 0.6 * dt;
      // It burns brighter as it falls.
      l.glow.scale.setScalar(6 + Math.sin(f.t * 30) * 0.8 + f.t * 2);
      l.glow.material.color.set(0xffa040);
      l.mat.color.setScalar(Math.max(0.35, 1 - f.t * 0.4));
      if (p.y <= 0.75) {
        f.landed = true; p.y = 0.75; l.g.scale.set(1.15, 0.45, 1.15); l.g.rotation.set(0.2, l.g.rotation.y, 0.25);
        this.events.push({ type: 'lanternland', x: p.x, y: 0.5, z: p.z, col: l.col });
      }
    } else {
      f.burn = Math.max(0, f.burn - dt * 0.28);
      l.glow.material.opacity = f.burn; l.glow.scale.setScalar(3 + f.burn * 3 + Math.sin(f.t * 22) * 0.4 * f.burn);
      l.mat.color.setScalar(0.2 + 0.15 * f.burn);
    }
  }

  runTrain(dt) {
    const tr = this.train;
    tr.t -= dt;
    if (!tr.run && tr.t <= 0) { tr.run = true; tr.x = -115; this.events.push({ type: 'train' }); }
    if (tr.run) {
      tr.x += dt * 13;
      tr.g.position.x = tr.x;
      for (const c of tr.cars) c.visible = Math.abs(c.position.x + tr.x) < 46;
      this.trainBall.visible = this.trainBall.visible && Math.abs(this.trainBall.position.x + tr.x) < 46;
      if (tr.x > 115) { tr.run = false; tr.t = 34 + Math.random() * 26; this.trainBall.visible = false; }
    } else for (const c of tr.cars) c.visible = false;
  }

  runDog(dt) {
    const d = this.dog; d.t += dt;
    const k = Math.min(1, d.t * 6.4 / d.len), x = d.x0 + (d.x1 - d.x0) * k, z = d.z0 + (d.z1 - d.z0) * k;
    d.g.position.set(x, Math.abs(Math.sin(d.t * 14)) * 0.05, z);
    d.legs.forEach((l, i) => { l.rotation.x = Math.sin(d.t * 14 + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.6 : 0)) * 0.7; });
    d.tail.rotation.x = -0.7 + Math.sin(d.t * 18) * 0.35;
    if (k >= 1) { d.on = false; this.group.remove(d.g); this.events.push({ type: 'dogdone' }); }
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose?.();
      for (const m of [].concat(o.material || [])) { if (m.map && m.map !== glowTex) m.map.dispose(); m.emissiveMap?.dispose(); if (m.isMeshLambertMaterial || m.isMeshBasicMaterial) m.dispose(); }
    });
    this.sky.dispose();
    this.silTex?.dispose();
  }
}

function makeDog() {
  const g = new THREE.Group(), fur = toon('#b07a45'), dark = toon('#3a2416');
  const put = (geo, m, x, y, z, parent = g) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); parent.add(q); return q; };
  put(new THREE.BoxGeometry(0.32, 0.3, 0.8), fur, 0, 0.55, 0);
  const head = put(new THREE.BoxGeometry(0.26, 0.26, 0.3), fur, 0, 0.78, 0.48);
  put(new THREE.BoxGeometry(0.16, 0.13, 0.18), fur, 0, -0.05, 0.2, head);
  put(new THREE.BoxGeometry(0.06, 0.12, 0.04), dark, -0.1, 0.17, 0, head); put(new THREE.BoxGeometry(0.06, 0.12, 0.04), dark, 0.1, 0.17, 0, head);
  const legs = [];
  for (const [x, z] of [[-0.11, 0.3], [0.11, 0.3], [-0.11, -0.3], [0.11, -0.3]]) {
    const pivot = new THREE.Group(); pivot.position.set(x, 0.45, z); g.add(pivot);
    put(new THREE.BoxGeometry(0.08, 0.42, 0.08), fur, 0, -0.21, 0, pivot); legs.push(pivot);
  }
  const tail = new THREE.Group(); tail.position.set(0, 0.66, -0.4); g.add(tail);
  put(new THREE.BoxGeometry(0.05, 0.05, 0.32), dark, 0, 0, -0.15, tail);
  return { g, legs, tail, on: false };
}
