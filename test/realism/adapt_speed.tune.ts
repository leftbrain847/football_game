import { it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, type GameConfig } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, finishYear, newWorld, pendingJobs, playJob, startYear, withResults, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_DEFENSE_EVO } from '../../src/league/adapt/defense_evo_config';
import { DEFAULT_DEFENSE_IDEAS } from '../../src/league/adapt/defense_ideas';
import type { AdaptState } from '../../src/league/adapt/learn';
import { trimSpeed } from '../../src/league/adapt/speed';
import { withSandbox } from '../../src/league/sandbox';
import { usageModelOf } from '../../src/league/world';
import { SMALL, smallFranchise } from '../league/fixtures';
import { defenseMoved, offenseMoved, teamsKnow } from '../league/speed_measure';

/**
 * How far each side of a league has moved from how it opened, at a speed (docs/decisions/adaptation_speed.md): 8 teams,
 * every game feature as shipped, `QUARTER`-second quarters, `YEARS` seasons from `SEED`. A line a season.
 * `O=off D=normal YEARS=6 SEED=11 npm run tune -- test/realism/adapt_speed` (`IDEAS=1`: defenses drawn up too; `EVO=1`: whole defenses that evolve)
 */
const env = process.env, engine = { ...DEFAULT_LEAGUE_SIM_CONFIG.game.engine, clock: { quarterSeconds: Number(env.QUARTER ?? 900) } };
const cfg: LeagueSimConfig = { ...SMALL, game: { ...DEFAULT_LEAGUE_SIM_CONFIG.game, engine, defenseIdeas: { ...DEFAULT_DEFENSE_IDEAS, enabled: env.IDEAS === '1' }, defenseEvo: { ...DEFAULT_DEFENSE_EVO, enabled: env.EVO === '1' } } };
const base = deepMerge(DEFAULT_GAME_CONFIG, engine as GameConfig);
const pct = (v: number): string => `${(100 * v).toFixed(1)}%`, OFF = ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'C'] as const, DEF = ['DE', 'DT', 'LB', 'CB', 'S'] as const;

/** The share of the defenses teams hold that none of them started with. */
const booksMoved = (a: AdaptState): number => { const held = Object.values(a.staffs).flatMap((s) => s.defenseBook ?? []); return held.length ? held.filter((e) => !e.design.id.startsWith('def.base.')).length / held.length : 0; };

it('how far each side moved', { timeout: 7_200_000 }, () => {
  const speed = { offense: env.O ?? 'normal', defense: env.D ?? 'normal' };
  let w: LeagueWorld = newWorld(withSandbox(smallFranchise(Number(env.SEED ?? 11)), { speed: trimSpeed(speed) }), { adaptive: true });
  const opened = w.adapt!, sum = { tried: 0, invented: 0, copied: 0, dropped: 0 }, evo = { tried: 0, kept: 0, copied: 0, dropped: 0 };
  for (let y = 0; y < Number(env.YEARS ?? 6); y++) {
    let j = startYear(w, cfg), points = 0, games = 0;
    const t0 = performance.now();
    while (pendingJobs(j).length) { const r = pendingJobs(j).map((x) => playJob(j.context, x)); for (const g of r) { games++; points += g.score[0] + g.score[1]; } j = withResults(j, r); }
    const recs = Object.values(j.season.records), runs = recs.reduce((a, r) => a + r.run, 0), all = recs.reduce((a, r) => a + r.run + r.pass, 0), t1 = performance.now();
    w = finishYear(j).world!;
    const last = w.history.at(-1)!.adapt!, model = usageModelOf(w), lw = model.leagueWeights(), first = usageModelOf({ ...w, usage: undefined }).leagueWeights();
    sum.tried += last.tried; sum.invented += last.invented; sum.copied += last.copied; sum.dropped += last.dropped;
    for (const k of ['tried', 'kept', 'copied', 'dropped'] as const) evo[k] += (last as { defenses?: Partial<typeof evo> }).defenses?.[k] ?? 0;
    const wants = (ps: readonly (keyof typeof lw)[]): string => pct(ps.reduce((a, p) => a + Math.abs(lw[p] / first[p] - 1), 0) / ps.length);
    const o = offenseMoved(opened, w.adapt!, base), d = defenseMoved(opened, w.adapt!, base);
    console.log(`O=${speed.offense} D=${speed.defense} seed ${env.SEED ?? 11} year ${y + 1} | offense: tried ${sum.tried}, kept ${sum.invented}, copied ${sum.copied}, dropped ${sum.dropped}, calls moved ${pct(o.calls)}, fourth down ${pct(o.fourth)}, side ${pct(o.side)}, wants ${wants(OFF)} | defense: schemes moved ${d.scheme.toFixed(3)}, calls moved ${pct(d.calls)}, package ${pct(d.pack)}, drew up ${evo.tried}, kept ${evo.kept}, copied ${evo.copied}, dropped ${evo.dropped}, books moved ${pct(booksMoved(w.adapt!))}, designs held ${Object.values(w.adapt!.staffs).reduce((a, s) => a + (s.defenseBook?.length ?? 0), 0)}, knows new plays ${teamsKnow(w.adapt!).toFixed(2)}, wants ${wants(DEF)} | points ${(points / games).toFixed(1)}, runs ${pct(runs / all)}, plays in use ${last.books.distinct}, alike ${last.books.overlap.toFixed(2)} | games ${((t1 - t0) / 1000).toFixed(0)} s, offseason ${((performance.now() - t1) / 1000).toFixed(1)} s`);
  }
});
