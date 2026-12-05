const KEY = 'lantern-league-v1';
const defaults = () => ({
  settings: { sound: 0.7, music: true, ring: true, autoRun: true, shake: true, replays: true, aunty: true, lanterns: true, rail: true, quality: globalThis.matchMedia?.('(pointer: coarse)').matches ? 'low' : 'high', difficulty: 'medium', overs: 5, team: 'ind', circuit: 'world' },
  records: { played: 0, won: 0, lost: 0, tied: 0, runs: 0, wickets: 0, sixes: 0, fours: 0, lanterns: 0, aunty: 0, longest: 0, cups: 0, topScore: null, bestBowl: null, topTotal: null },
  almanac: {}, achievements: {}, unlocked: {}, venues: {}, daily: {},
  cup: null, seenHelp: false,
});

class Store {
  constructor() {
    const d = defaults();
    this.data = d;
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (raw) this.data = {
        ...d, ...raw,
        settings: { ...d.settings, ...raw.settings },
        records: { ...d.records, ...raw.records },
        almanac: { ...(raw.almanac || {}) },
        achievements: { ...(raw.achievements || {}) },
        unlocked: { ...(raw.unlocked || {}) },
        venues: { ...(raw.venues || {}) },
        daily: { ...(raw.daily || {}) },
      };
    } catch { /* private window: play without saving */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* nothing to do */ } }
  reset() { const s = this.data.settings; this.data = { ...defaults(), settings: s }; this.save(); }
  /** Everything, as a file the player can keep. */
  backup() { return JSON.stringify({ game: 'lantern-league', version: 1, saved: new Date().toISOString(), data: this.data }, null, 1); }
  /** Put back a backup. Returns false if the file is not a Lantern League save. */
  restore(text) {
    const raw = JSON.parse(text);
    if (raw?.game !== 'lantern-league' || typeof raw.data !== 'object') return false;
    const d = defaults(), r = raw.data;
    this.data = { ...d, ...r, settings: { ...d.settings, ...r.settings }, records: { ...d.records, ...r.records } };
    this.save();
    return true;
  }
}
export const store = new Store();

/** Add a finished match to the player's records. Returns the records that were beaten. */
export function recordMatch(records, m) {
  const beaten = [], u = m.user;
  records.played++;
  if (m.result.winner === u) records.won++; else if (m.result.winner == null) records.tied++; else records.lost++;
  for (const inn of m.innings) {
    if (inn.bat === u) {
      records.runs += inn.runs; records.lanterns += inn.lanterns;
      const over = Math.floor(inn.balls / 6) + '.' + inn.balls % 6;
      if (!records.topTotal || inn.runs > records.topTotal.runs) { records.topTotal = { team: m.teams[u].name, runs: inn.runs, wkts: inn.wkts, overs: over }; beaten.push('Highest total'); }
      for (const [i, s] of Object.entries(inn.bats)) {
        records.sixes += s.sixes; records.fours += s.fours;
        if (s.how.startsWith('hit Aunty')) records.aunty++;
        if (s.longest > records.longest) { records.longest = s.longest; beaten.push('Longest six'); }
        if (s.runs && (!records.topScore || s.runs > records.topScore.runs)) { records.topScore = { name: m.teams[u].players[i].name, runs: s.runs, balls: s.balls }; beaten.push('Top score'); }
      }
    } else {
      for (const [i, b] of Object.entries(inn.bowl)) {
        records.wickets += b.wkts;
        const best = records.bestBowl;
        if (b.wkts && (!best || b.wkts > best.wkts || (b.wkts === best.wkts && b.runs < best.runs))) { records.bestBowl = { name: m.teams[u].players[i].name, wkts: b.wkts, runs: b.runs }; beaten.push('Best bowling'); }
      }
    }
  }
  return [...new Set(beaten)];
}
