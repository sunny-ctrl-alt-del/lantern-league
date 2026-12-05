export const G = 9.81;
export const DT = 1 / 120;
export const BALL_R = 0.06;

// The pitch runs along z. The striker is at +z and the bowler runs in from -z.
// Seen from behind the striker, +x is to the right.
export const PITCH = {
  stumpZ: 9, creaseZ: 7.8, hitZ: 7.1, halfWidth: 1.35,
  stumpHeight: 0.74, stumpHalf: 0.14,
};

export const SIDE = 8;              // players in a side
export const ALL_OUT = SIDE - 1;
export const BALLS_PER_OVER = 6;
export const LANTERN_BONUS = 2;
/** One lantern a match is golden: bigger, brighter, and worth four extra. It is hit about one match in four. */
export const GOLDEN = { bonus: 4, hit: 6 };

/** Short games have fewer wickets: 1 over is a decider with 2, 2 overs gets 5, 5 gets 6, 8 or more gets all 7. */
export const wicketsFor = (overs) => overs <= 1 ? 2 : overs <= 3 ? 5 : overs <= 6 ? 6 : ALL_OUT;

/** Angle around the ground in degrees: 0 is straight past the bowler, + is towards +x. */
export const fieldAngle = (x, z) => Math.atan2(x, -z) * 180 / Math.PI;
