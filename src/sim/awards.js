import { ACHIEVEMENTS, ACHIEVEMENT_BY_ID } from '../data/achievements.js';

export function unlockAchievement(store, id) {
  if (!ACHIEVEMENT_BY_ID[id] || store.achievements[id]) return false;
  store.achievements[id] = Date.now();
  return true;
}

export function discoverTeam(store, id) {
  if (!id || store.almanac[id]) return false;
  store.almanac[id] = Date.now();
  return true;
}

/** Check everything a finished match can unlock. Returns the new notes and honours. */
export function checkMatch(store, m, { cupWin = false } = {}) {
  const achievements = [], notes = [], u = m.user;
  const won = m.result?.winner === u;
  const userInn = m.innings.find((i) => i.bat === u);
  const otherInn = m.innings.find((i) => i.bat !== u);

  if (m.cond?.venueId) store.venues[m.cond.venueId] = Date.now();
  for (const t of m.teams) if (discoverTeam(store, t.id)) notes.push(t.id);

  const give = (id) => { if (unlockAchievement(store, id)) achievements.push(id); };
  // Read enough of the lane's history and the balcony lets you in.
  if (Object.keys(store.almanac).length >= 12 && !store.unlocked.aun) {
    store.unlocked.aun = true;
    give('old-school');
  }
  give('first-match');
  if (won) give('first-win');
  if (m.perfects >= 10) give('metronome');

  if (userInn) {
    const first = userInn.log.find((c) => !/Wd|Nb/.test(c));
    if (first === '6' || first === '8') give('first-ball-six');
    if (userInn.lanterns >= 3) give('three-lanterns');
    if (userInn.golden) give('golden');
    if (won && userInn.wkts === 0) give('untouched');
    let aunty = false;
    for (const s of Object.values(userInn.bats)) {
      if (s.runs >= 50) give('fifty');
      if (s.runs >= 100) give('hundred');
      if (s.longest >= 90) give('roof-raiser');
      if (s.how.startsWith('hit Aunty')) { give('aunty-out'); aunty = true; }
    }
    if (won && aunty) give('aunty-win');
  }

  if (otherInn) {
    for (const b of Object.values(otherInn.bowl)) {
      if (b.maidens > 0) give('maiden');
      if (b.wkts >= 5) give('five-wicket');
    }
    const wickets = otherInn.fow.filter((f) => f.out && f.out !== 'runout' && f.bowler != null);
    for (let i = 2; i < wickets.length; i++) {
      if (wickets[i].bowler === wickets[i - 1].bowler && wickets[i].bowler === wickets[i - 2].bowler) { give('hat-trick'); break; }
    }
  }

  if (won && / by 1 (run|wicket)/.test(m.result?.text || '')) give('nail-biter');
  if (won && m.teams[1 - u]?.id === 'aun') give('beat-aunty');
  if (Object.keys(store.venues).length >= 3) give('groundhopper');
  if (cupWin) give('cup');
  const eggs = m.eggs || new Set();
  for (const [egg, id] of [['window', 'glass'], ['clock', 'clockwork'], ['sea', 'splash'], ['train', 'next-station'], ['perfectover', 'perfect-over'], ['dog', 'good-boy'], ['powercut', 'generator']]) if (eggs.has(egg)) give(id);
  if (Object.keys(store.almanac).length >= 10) give('historian');

  return { achievements, notes };
}

export { ACHIEVEMENTS };
