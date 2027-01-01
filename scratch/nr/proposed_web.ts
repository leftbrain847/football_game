// The proposed setup's waits in a browser (order of 05:10 ET, Jan 1): a summer and a new league's first week, `n` workers worked out from each piece's own time.
// Systems: `classic`, `new` (as main ships it), `proposed` (matrix off, offenses acting on their film too: a constant in the code, so it is set here).
import './summer_web';
import { newWorld, playJob, pendingJobs, ruledOf, startYear, withResults, type LeagueWorld } from '../../src/league';
import { bootstrapJobs, foldBootstrap, playBootstrapGame } from '../../src/league/ep_bootstrap';
import { practiceGame, isAsk, type PracticeSnap } from '../../src/league/trait_practice';
import { epStarting, epStartDue, practiceDue, practicing } from '../../src/league/world';
import { bootToPlay } from '../../src/league/ep_bootstrap';
import { adaptInUse } from '../../src/league/learning/state';
import { DEFAULT_WEIGH } from '../../src/league/learning/weigh';
import { applySandbox, sandboxOf } from '../../src/league/sandbox';
import { generateFranchise } from '../../src/franchise';
type G = { summer: (j: string, n: number, how: string, s: string) => Promise<string>; timed: unknown };
const g = globalThis as never as G, secs = <T>(f: () => T): [number, T] => { const t = performance.now(), r = f(); return [(performance.now() - t) / 1000, r]; };
/** Pieces handed in order to whichever of `n` workers is free first. */
const deal = (parts: readonly number[], n: number): number => { const free = Array.from({ length: n }, () => 0); for (const p of parts) free[free.indexOf(Math.min(...free))]! += p; return Math.max(0, ...free); };
const sum = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0), set = (system: string): void => { DEFAULT_WEIGH.offense = system === 'proposed'; };
const learn = (w: LeagueWorld, system: string): LeagueWorld => applySandbox(w, { ...sandboxOf(w.franchise), learning: system === 'classic' ? {} : { system: 'new', ...(system === 'proposed' ? { matrix: { enabled: false } } : {}) } } as never);
g.timed = async (json: string, n: number, what: string, system: string): Promise<string> => {
  set(system);
  const { w: w0, season, cfg } = JSON.parse(json), teams = w0.franchise.league.teams.length;
  if (what === 'summer') return g.summer(JSON.stringify({ w: learn(w0, system), season, cfg }), n, 'tasks', system === 'classic' ? 'classic' : 'new');
  let w = learn(what === 'aged' ? w0 : newWorld(generateFranchise(7, teams === 12 ? { league: { conferences: 1, divisionsPerConference: 3, teamsPerDivision: 4 } } : undefined), { adaptive: true }), system);
  const game = ruledOf(w, cfg).game, sim = epStartDue(w, game) ? bootToPlay(w.franchise, adaptInUse(w), game) : null, points = sim ? bootstrapJobs(w.franchise, sim.seed, sim.games).map((j) => secs(() => playBootstrapGame(w.franchise, game, j))) : [];
  { const run = epStarting(w, game, sim ? foldBootstrap(points.map((p) => p[1])) : undefined); let r = run.next(); while (!r.done) r = run.next(); w = r.value; }
  const trial: number[] = []; let between = 0;
  if (practiceDue(w, cfg)) { const run = practicing(w, cfg, true); let snaps: readonly PracticeSnap[] | undefined; for (;;) { const [s, r] = secs(() => run.next(snaps as never)); between += s; snaps = undefined; if (r.done) { w = r.value; break; } if (isAsk(r.value)) { const ask = r.value, [t, p] = secs(() => [...practiceGame(ask.ctx, ask.job)]); trial.push(t); snaps = p; } } }
  const weeks: string[] = [], waits: number[] = []; let [lay, j] = secs(() => startYear(w, cfg));
  const before = deal(points.map((p) => p[0]), n) + deal(trial, n) + between + lay;
  for (let k = 0; k < 3; k++) { const [a, jobs] = secs(() => pendingJobs(j)), played = jobs.map((x) => secs(() => playJob(j.context, x))), [b, next] = secs(() => withResults(j, played.map((p) => p[1]))); j = next; const wait = deal(played.map((p) => p[0]), n) + a + b; waits.push(wait); weeks.push(`${wait.toFixed(1)} (${jobs.length} games, ${(sum(played.map((p) => p[0])) / jobs.length).toFixed(2)} each)`); }
  return `first week ${(before + waits[0]!).toFixed(1)} s = points ${deal(points.map((p) => p[0]), n).toFixed(1)} (${points.length} games) + trial ${deal(trial, n).toFixed(1)} (${trial.length} games) + between ${(between + lay).toFixed(1)} + week; one thread ${(sum(points.map((p) => p[0])) + sum(trial) + between + lay).toFixed(0)} before it; weeks ${weeks.join(', ')}`;
};
