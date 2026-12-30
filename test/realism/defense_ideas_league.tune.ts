import { it } from 'vitest';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, finishYear, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type Tape } from '../../src/league';
import { DEFAULT_DEFENSE_IDEAS } from '../../src/league/adapt/defense_ideas';
import { SMALL, smallFranchise } from '../league/fixtures';

/**
 * A league whose staffs draw up defenses, beside the same league whose staffs don't (docs/decisions/defenses_learn.md):
 * 8 teams, every game feature as shipped, `QUARTER`-second quarters, `YEARS` seasons from `SEED`. A line a season: box-score rates a game,
 * what was kept, how often it was played, and its points a snap beside the call as it is on the same plays.
 * `ON=1 YEARS=4 SEED=11 npm run tune -- test/realism/defense_ideas_league`
 */
const env = process.env;
it('a league that draws up defenses', { timeout: 7_200_000 }, () => {
  const on = env.ON === '1', cfg: LeagueSimConfig = { ...SMALL, game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine: { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, clock: { quarterSeconds: Number(env.QUARTER ?? 900) } }, defenseIdeas: { ...DEFAULT_DEFENSE_IDEAS, enabled: on } } };
  let w = newWorld(smallFranchise(Number(env.SEED ?? 11)), { adaptive: true });
  for (let y = 0; y < Number(env.YEARS ?? 4); y++) {
    let j = startYear(w, cfg), tape: Tape | null = null;
    const t = { games: 0, pts: 0, pa: 0, pc: 0, pi: 0, py: 0, ry: 0, sk: 0 }, t0 = performance.now();
    while (pendingJobs(j).length) {
      const r = pendingJobs(j).map((x) => playJob(j.context, x));
      for (const g of r) { t.games++; t.pts += g.score[0] + g.score[1]; for (const l of Object.values(g.box.lines)) { t.pa += l.pa ?? 0; t.pc += l.pc ?? 0; t.pi += l.pi ?? 0; t.py += l.py ?? 0; t.ry += l.ry ?? 0; t.sk += l.sk ?? 0; } }
      j = withResults(j, r);
    }
    tape = j.season.tape;
    const t1 = performance.now(), held = Object.values(coachingOf(w)!.staffs).flatMap((s) => s.defenseBook ?? []);
    w = finishYear(j).world!;
    const d = Object.entries(tape.decisions ?? {}).filter(([k]) => k.startsWith('design@')), sum = (own: boolean) => d.filter(([k]) => k.endsWith('|own') === own).reduce((a, [, l]) => [a[0]! + l[0], a[1]! + l[5] / 100], [0, 0]);
    const [n, e] = sum(false), [m, f] = sum(true), g = t.games, all = Object.values(tape.plays).reduce((a, l) => a + l[0], 0), last = w.history.at(-1)!.adapt as { defenses?: { tried: number; kept: number } } | undefined;
    console.log(`${on ? 'on ' : 'off'} seed ${env.SEED ?? 11} year ${y + 1}: ${g} games, points ${(t.pts / g).toFixed(1)}, complete ${((100 * t.pc) / t.pa).toFixed(1)}%, picked ${((100 * t.pi) / t.pa).toFixed(2)}%, sacks ${(t.sk / g).toFixed(1)}, pass yards ${(t.py / g).toFixed(0)}, run yards ${(t.ry / g).toFixed(0)} | held ${held.length}, played on ${n} of ${all} snaps: ${(e! / Math.max(1, n!)).toFixed(3)} a snap, beside ${(f! / Math.max(1, m!)).toFixed(3)} on ${m} as called | tried ${last?.defenses?.tried ?? 0}, kept ${last?.defenses?.kept ?? 0} | games ${((t1 - t0) / 1000).toFixed(0)} s, offseason ${((performance.now() - t1) / 1000).toFixed(0)} s`);
  }
});
