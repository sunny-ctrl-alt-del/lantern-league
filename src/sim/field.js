import { wrapDeg } from './util.js';
// Positions for a right-hander; mirrored for left-handers. r is a fraction of the ground's radius.
// deg: 0 straight, + off side, measured from the middle of the ground.
const P = (name, deg, r) => ({ name, deg, r });
export const FIELDS = {
  attack: { name: 'Attack', spots: [P('Slip', 170, 0.36), P('Point', 92, 0.42), P('Cover', 48, 0.5), P('Mid-on', -24, 0.5), P('Midwicket', -62, 0.48), P('Fine leg', -150, 0.8)] },
  balanced: { name: 'Balanced', spots: [P('Third', 152, 0.82), P('Point', 88, 0.6), P('Cover', 44, 0.72), P('Long-on', -18, 0.9), P('Midwicket', -58, 0.7), P('Square leg', -108, 0.78)] },
  spread: { name: 'Spread', spots: [P('Deep point', 96, 0.9), P('Deep cover', 54, 0.92), P('Long-off', 17, 0.92), P('Long-on', -17, 0.92), P('Deep mid', -56, 0.92), P('Deep square', -100, 0.9)] },
  straight: { name: 'Straight', spots: [P('Short third', 150, 0.5), P('Cover', 58, 0.7), P('Long-off', 20, 0.93), P('Long-on', -20, 0.93), P('Cow corner', -44, 0.92), P('Square leg', -100, 0.7)] },
};
export const FIELD_ORDER = ['balanced', 'attack', 'spread', 'straight'];

export function placeField(id, hand, radius) {
  return FIELDS[id].spots.map((s) => {
    const a = wrapDeg(s.deg * hand) * Math.PI / 180, r = s.r * radius;
    return { name: s.name, x: Math.sin(a) * r, z: -Math.cos(a) * r };
  });
}
