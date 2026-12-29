/**
 * How long a 32-team season takes, a stage at a time, and a hash of the world it ends in (work on speed must not move
 * it). One thread, the same steps the app takes (src/client/league/sim.ts): learn the rules if due, every game, the
 * weekly fold, the offseason. Built with the other sims and run in node, or in a browser from a page that calls
 * `timeSeasons` (docs/decisions/season_speed.md says how).
 */
import type { DeepPartial, GameConfig } from '../engine/src';
import { generateFranchise, type FranchiseState } from '../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, franchiseOf, pendingJobs, playJob, startYear, withResults, yearWorld, type LeagueSimConfig } from '../src/league';
import { leagueFor, withLeague } from '../src/league/saved';
import { learningRules } from '../src/league/store/rewind';

/** The house rule timed: three points to the offense when a hurdle beats a tackler. */
export const HOUSE_RULE: DeepPartial<GameConfig> = { customRules: { list: [{ when: [{ id: 'moveBeat', n: 3 }], then: { id: 'offensePoints', n: 3 } }] } };

export interface SeasonTime { year: number; games: number; snaps: number; learnEpMs: number; practiceMs: number; startMs: number; gamesMs: number; slowestGameMs: number; weekMs: number; offseasonMs: number; totalMs: number; hash: string }

/** FNV-1a over the text (two halves with different bases): a fingerprint, not a secret. */
export function hashOf(text: string): string {
  let a = 0x811c9dc5, b = 0x1234567;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b ^ c, 16777619) ^ (b >>> 13); }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export const newLeague = (seed: number, rules?: DeepPartial<GameConfig>): FranchiseState => {
  const f = generateFranchise(seed);
  return rules ? withLeague(f, { ...leagueFor(f), rules }) : f;
};

/** Play one season from `state` and time it. `maxGames`: time only that many games and stop there (no offseason). */
export function timeSeason(state: FranchiseState, maxGames = Infinity, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): { state: FranchiseState; time: SeasonTime } {
  const now = (): number => performance.now();
  const t = { learnEpMs: 0, practiceMs: 0, startMs: 0, gamesMs: 0, slowestGameMs: 0, weekMs: 0, offseasonMs: 0, games: 0, snaps: 0 }, t0 = now();
  let cur = state;
  for (const run = learningRules(cur, cfg); ;) {
    const s = now(), r = run.next(), ms = now() - s;
    if (r.done) { t.practiceMs += ms; cur = r.value; break; }
    t[r.value.traits ? 'practiceMs' : 'learnEpMs'] += ms;
  }
  let s = now();
  const results: string[] = [];
  let j = startYear(yearWorld(cur), cfg);
  t.startMs = now() - s;
  while (j.stage !== 'done') {
    const next = pendingJobs(j)[0];
    s = now();
    if (next) {
      if (t.games >= maxGames) break;
      const g = playJob(j.context, next), ms = now() - s;
      t.games++; t.snaps += g.plays; t.gamesMs += ms; t.slowestGameMs = Math.max(t.slowestGameMs, ms);
      if (maxGames < Infinity) results.push(JSON.stringify(g));
      s = now();
      j = withResults(j, [g]);
      t.weekMs += now() - s;
    } else { j = finishYear(j); t.offseasonMs = now() - s; }
  }
  const totalMs = now() - t0, out = j.world ? franchiseOf(j.world, state.userTeamId) : cur;
  return { state: out, time: { year: j.season.year, ...t, totalMs, hash: hashOf(j.world ? JSON.stringify(out) : results.join('\n')) } };
}

/** The three seasons of the table: a standard league's first, a house rule's first, and the one after `from` (a league already played). */
export function report(name: string, t: SeasonTime): string {
  const f = (ms: number): string => (ms / 1000).toFixed(1).padStart(7);
  return `${name.padEnd(12)} total ${f(t.totalMs)} s | learn ${f(t.learnEpMs)} | practice ${f(t.practiceMs)} | start ${f(t.startMs)} | ${t.games} games ${f(t.gamesMs)} (${t.snaps} snaps, slowest ${f(t.slowestGameMs)}) | weeks ${f(t.weekMs)} | offseason ${f(t.offseasonMs)} | ${t.hash}`;
}
