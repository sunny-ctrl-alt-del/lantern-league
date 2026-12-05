// Pitch, weather and ground change the numbers the ball physics and the batting use.
// Each one has a job: something it helps and something it punishes.
//
// carry: how far a well-hit ball flies.  time: how easy the ball is to time.
// edge: how often the bat finds the edge.  roll: how quickly the outfield stops the ball.
export const PITCHES = {
  concrete: {
    name: 'Concrete', blurb: 'True and quick. The ball comes onto the bat, so big hitting pays.',
    bounce: 0.58, pace: 0.93, spin: 0.72, uneven: 0, seam: 0.05, carry: 1.07, time: 1.07, edge: 0.82, roll: 0.82, color: 0x8f8a83,
  },
  dusty: {
    name: 'Dusty clay', blurb: 'Grips and turns square, and some balls keep low. Spinners rule.',
    bounce: 0.52, pace: 0.84, spin: 1.5, uneven: 0.55, seam: 0.1, carry: 0.95, time: 0.93, edge: 1.12, roll: 1, color: 0xa9744a,
  },
  matting: {
    name: 'Coir matting', blurb: 'Steep, springy bounce and seam. Edges carry; short balls can be pulled.',
    bounce: 0.66, pace: 0.9, spin: 1.1, uneven: 0.15, seam: 0.55, carry: 1.01, time: 0.97, edge: 1.4, roll: 0.95, color: 0x7d8a4e,
  },
  damp: {
    name: 'Damp earth', blurb: 'Slow and low. The ball stops on the bat and big hits die.',
    bounce: 0.46, pace: 0.78, spin: 1, uneven: 0.3, seam: 0.35, carry: 0.87, time: 0.9, edge: 1.15, roll: 1.35, color: 0x5c4433,
  },
};

// grip: how far the bowler's release wanders.  sight: how well the batter picks the ball up.
// react: extra seconds before fielders move.  drag: how heavy the air (or the wet ball) feels.
export const WEATHERS = {
  clear: { name: 'Clear night', blurb: 'Still air and good grip. An even contest.', swing: 1, spin: 1, catchDrop: 0, roll: 1, wind: 0, fog: 0, skid: 1, grip: 1, sight: 1, react: 0, drag: 1 },
  dew: { name: 'Heavy dew', blurb: 'Wet ball: bowlers lose grip and spinners lose their turn. Good for chasing.', swing: 0.8, spin: 0.5, catchDrop: 0.12, roll: 1.15, wind: 0, fog: 0.15, skid: 1.06, grip: 1.75, sight: 1, react: 0, drag: 1.07 },
  breeze: { name: 'Sea breeze', blurb: 'More swing and edges. The wind carries hits one way and kills them the other.', swing: 1.35, spin: 1, catchDrop: 0.03, roll: 1, wind: 3.4, fog: 0, skid: 1, grip: 1, sight: 1, react: 0, drag: 1 },
  haze: { name: 'Lane haze', blurb: 'Hard to pick up: a smaller timing window and late fielders.', swing: 1.1, spin: 1, catchDrop: 0.06, roll: 1.05, wind: 0, fog: 1, skid: 1, grip: 1.05, sight: 0.78, react: 0.12, drag: 1.05 },
};

/** Grounds share one builder; these values give each its own shape, colours, Aunty and quirks. */
export const VENUES = {
  chowk: { name: 'Clocktower Chowk', blurb: 'Tight square: short boundaries and plenty of sixes. Hit the clock and it chimes.', radius: 34, aunty: -50, seed: 11, pitch: 'concrete', breeze: 0, outfield: 0.84, sky: [0x0b0a24, 0x3a1f57, 0xb1466a], wall: [0xd9743c, 0x2f8f8b, 0xe0a83a, 0x8d4a78, 0x4868a8] },
  harbour: { name: 'Harbour Steps', blurb: 'Open to the sea on one side. Always a breeze; sixes that way get wet.', radius: 38, aunty: 38, seed: 47, pitch: 'matting', breeze: 1.2, outfield: 1, sky: [0x06142b, 0x10405f, 0x2fa3a0], wall: [0x3f7ea6, 0xe8d9b0, 0xc9573f, 0x3c9c86, 0x7c6bb0] },
  railway: { name: 'Railway Colony', blurb: 'Big dusty yard: long boundaries, so run your twos. Mind the night train.', radius: 42, aunty: -12, seed: 83, pitch: 'dusty', breeze: 0, outfield: 1.12, sky: [0x120a12, 0x4a1f1c, 0xc9642c], wall: [0xa8492f, 0xc99548, 0x5d6b52, 0x7d5a48, 0xb8763a] },
};

export const AUNTY = { halfAngle: 6.5, minY: 2.2, maxY: 9.5, depth: 6 };

/** Lantern targets hang just over the boundary. Hitting one on the full adds bonus runs. */
export function lanternsFor(venue) {
  const out = [];
  for (let i = 0; i < 12; i++) {
    const deg = -180 + i * 30 + 15;
    const gap = Math.abs(((deg - venue.aunty + 540) % 360) - 180);
    if (gap < 12) continue;
    const r = venue.radius + 1.6, a = deg * Math.PI / 180;
    out.push({ id: i, deg, x: Math.sin(a) * r, z: -Math.cos(a) * r, y: 5.2 + ((i * 7) % 4) * 0.9, hit: 2.1 });
  }
  return out;
}

export function makeConditions({ venue = 'chowk', pitch, weather = 'clear', rng }) {
  const v = VENUES[venue], p = PITCHES[pitch || v.pitch], w = WEATHERS[weather];
  const dir = rng ? rng.range(0, Math.PI * 2) : 0;
  // The harbour always has a little onshore wind, blowing in from the sea.
  const sea = (150 + 180) * Math.PI / 180;
  const wind = { x: Math.cos(dir) * w.wind + Math.sin(sea) * v.breeze, z: Math.sin(dir) * w.wind - Math.cos(sea) * v.breeze };
  return {
    venueId: venue, pitchId: pitch || v.pitch, weatherId: weather, venue: v, pitchInfo: p, weatherInfo: w,
    bounce: p.bounce, pace: p.pace * w.skid, spin: p.spin * w.spin, uneven: p.uneven, seam: p.seam,
    swing: w.swing, catchDrop: w.catchDrop, roll: 2.5 * w.roll * p.roll * (v.outfield ?? 1), radius: v.radius, fog: w.fog,
    wind, drag: 0.012 * w.drag, turfBounce: 0.46,
    carry: p.carry, time: p.time * w.sight, edge: p.edge, grip: w.grip, react: w.react,
    lanterns: lanternsFor(v),
  };
}

/**
 * A plain reading of what a set of conditions favours, for the menus.
 * Each score runs 1 to 5.
 */
export function conditionsProfile(c) {
  const five = (x) => Math.max(1, Math.min(5, Math.round(x)));
  const sixes = five(3 + (c.carry - 1) * 22 + (c.time - 1) * 10 - (c.radius - 38) * 0.45 + Math.hypot(c.wind.x, c.wind.z) * 0.15);
  const pace = five(3 + (c.pace - 0.87) * 22 + (c.bounce - 0.55) * 14 + (c.seam - 0.2) * 3 + (c.swing - 1) * 2.5);
  const spin = five(3 + (c.spin - 1) * 4 + c.uneven * 1.5);
  const runs = five(3 + (c.carry - 1) * 12 + (c.time - 1) * 12 - (c.roll / 2.5 - 1) * 4 + (c.grip - 1) * 3 - (c.radius - 38) * 0.2);
  const label = runs >= 4 ? 'Batting night' : runs <= 2 ? 'Bowlers’ night' : pace > spin + 1 ? 'Seamers’ night' : spin > pace + 1 ? 'Spinners’ night' : 'Even contest';
  return { sixes, pace, spin, runs, label };
}
