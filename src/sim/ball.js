import { G, BALL_R } from './constants.js';

/** One step of a ball after it leaves the bat (or a hand). */
export function stepBall(b, dt, c) {
  if (b.rolling) {
    const sp = Math.hypot(b.vx, b.vz);
    const ns = Math.max(0, sp - c.roll * dt);
    if (sp > 1e-6) { b.vx *= ns / sp; b.vz *= ns / sp; }
    b.x += b.vx * dt; b.z += b.vz * dt; b.y = BALL_R;
    return false;
  }
  const sp = Math.hypot(b.vx, b.vy, b.vz), k = c.drag * sp;
  b.vx += (-k * b.vx + c.wind.x) * dt;
  b.vy += (-k * b.vy - G) * dt;
  b.vz += (-k * b.vz + c.wind.z) * dt;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.y <= BALL_R && b.vy < 0) {
    b.y = BALL_R; b.vy = -b.vy * c.turfBounce; b.vx *= 0.9; b.vz *= 0.9; b.bounces++;
    if (b.vy < 0.8) { b.vy = 0; b.rolling = true; }
    return true;
  }
  return false;
}

/** Where the ball would go if nobody touched it. Fielders plan with this. */
export function predict(ball, c, maxT = 9, step = 1 / 60) {
  const b = { ...ball }, path = [];
  for (let t = 0; t <= maxT; t += step) {
    path.push({ t, x: b.x, y: b.y, z: b.z, bounces: b.bounces });
    if (Math.hypot(b.x, b.z) >= c.radius) break;
    // A ball that has stopped still has to be walked to, so keep listing it.
    stepBall(b, step, c);
  }
  return path;
}
