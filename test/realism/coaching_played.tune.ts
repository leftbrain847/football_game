/**
 * Real football in a league whose former players coach (src/league/mind/coaching.ts), against the same league with only
 * teaching on: points and yards, the run share, and how even the teams are. Each league first lives `BEFORE` years with
 * drawn results (./coaching_drawn.ts), so its staffs are what the coaches made of them; then `YEARS` seasons are played,
 * every snap, 32 teams. `SEED=500 ON=1 npm run tune -- test/realism/coaching_played.tune.ts`: a line a season.
 */
import { it } from 'vitest';
import { generateFranchise } from '../../src/franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig } from '../../src/league';
import { DEFAULT_COACHING_CONFIG } from '../../src/league/mind/coaching';
import { DEFAULT_MENTOR_CONFIG } from '../../src/league/mind/mentor';
import { drawnYear, sd, spreads } from './coaching_drawn';

const num = (k: string, d: number): number => Number(process.env[k] ?? d), SEED = num('SEED', 500), ON = process.env['ON'] === '1';
const cfg: LeagueSimConfig = { ...DEFAULT_LEAGUE_SIM_CONFIG, mentor: { ...DEFAULT_MENTOR_CONFIG, enabled: true }, coaching: { ...DEFAULT_COACHING_CONFIG, enabled: ON } };

it('seasons played after the coaches have had their say', () => {
  let w = newWorld(generateFranchise(SEED), { adaptive: true });
  for (let y = 0; y < num('BEFORE', 25); y++) w = drawnYear(w, cfg, SEED);
  for (let y = 0; y < num('YEARS', 1); y++) {
    let j = startYear(w, cfg);
    const t0 = performance.now(), at = spreads(Object.values(w.adapt!.staffs).map((s) => s.style)), former = Object.values(w.coaching?.staff ?? {}).reduce((a, s) => a + Object.keys(s).length, 0);
    while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
    const rs = Object.values(j.season.records), g = rs.reduce((a, r) => a + r.w + r.l + r.t, 0), sum = (k: 'pf' | 'run' | 'pass'): number => rs.reduce((a, r) => a + r[k], 0);
    console.log(['PLAYED', `on=${ON ? 1 : 0}`, `seed=${SEED}`, `year=${y}`, `points=${(sum('pf') / g).toFixed(2)}`, `runs=${((100 * sum('run')) / (sum('run') + sum('pass'))).toFixed(2)}`,
      `wins_sd=${(100 * sd(rs.map((r) => (r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t)))).toFixed(2)}`, `margin_sd=${sd(rs.map((r) => (r.pf - r.pa) / Math.max(1, r.w + r.l + r.t))).toFixed(2)}`, `former=${former}`, `runs_apart=${at['spread of runs in 100 calls']!.toFixed(2)}`, `s=${((performance.now() - t0) / 1000).toFixed(0)}`].join(' '));
    if (y + 1 < num('YEARS', 1)) w = finishYear(j).world!;
  }
}, 1e8);
