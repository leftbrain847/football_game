/** Measures for the gauntlet draft (not a test file): strong vs weak drafted fives on season stages. */
import { DEFAULT_GAUNTLET, GAUNTLET_SPECS, dailyGauntlet, type Gauntlet, type GauntletConfig } from '../../src/league/gauntlet';
import { draftBoard, fitValue, fiveOf, options, otherFives } from '../../src/league/gauntlet/draft';
import { seasonStageGame, simSeasonStage } from '../../src/league/gauntlet/season';
import { attemptSeed } from '../../src/league/gauntlet';

/** Draft by a rule: 'best' takes the top fit value each turn, 'worst' the bottom. */
export function draftBy(g: Gauntlet, rule: 'best' | 'worst', cfg: GauntletConfig = DEFAULT_GAUNTLET): { mine: string[]; five: string[]; others: string[][] } {
  const mine: string[] = [];
  for (;;) {
    const b = draftBoard(g, mine, cfg);
    if (!b.next) return { mine, five: fiveOf(g.pool, mine), others: otherFives(g, b) };
    const opts = options(g.pool, b.picks, b.next.seat, b.next.round, cfg).sort((x, y) => fitValue(g, y) - fitValue(g, x));
    mine.push((rule === 'best' ? opts[0] : opts[opts.length - 1])!.id);
  }
}

export function measureSeason(dates: string[], stages: number[], tries: number, cfg: GauntletConfig = DEFAULT_GAUNTLET, plan?: string): Record<string, { made: number; n: number; ms: number; wins: number }> {
  const out: Record<string, { made: number; n: number; ms: number; wins: number }> = {};
  for (const date of dates) {
    const g = dailyGauntlet(date, GAUNTLET_SPECS.season, cfg);
    for (const rule of (process.env.R ?? 'best,worst').split(',') as ('best' | 'worst')[]) {
      const d = draftBy(g, rule, cfg);
      for (const si of stages) for (let n = 1; n <= tries; n++) {
        const t0 = performance.now();
        const r = simSeasonStage(seasonStageGame(g, g.stages[si]!, d.five, [], attemptSeed(g, si, n), { others: d.others, ...(plan ? { plan } : {}) }, cfg));
        const o = (out[rule] ??= { made: 0, n: 0, ms: 0, wins: 0 });
        o.n++; o.made += r.standing.made ? 1 : 0; o.ms += performance.now() - t0; o.wins += r.standing.w;
      }
    }
  }
  return out;
}
