/**
 * What the matrix believes about a matchup it has seen a few times, or never: similar plays and calls are pooled. The
 * estimate is a sum of parts (what kind of play it is, who is on the field, the play itself, the coverage, the rushers,
 * and how those meet: `FACTORS`), each shrunk toward nothing by its own doubt, so a matchup nobody has tried reads as
 * the plays and calls most like it do. Fitted a part at a time against what the others leave. Pure; no randomness.
 */
import type { PlayProgram } from '../../adapt/program';
import { FACTORS, type Factor, type MatrixConfig } from './config';
import { levelOf, type Cell, type MatrixCall } from './table';

export interface Pool {
  /** Every snap's average. */
  mean: number;
  tries: number;
  /** Each part's worth over the average, EPA a snap. */
  parts: Record<Factor, Record<string, number>>;
}

export function fitPool(cells: readonly Cell[], cfg: Pick<MatrixConfig, 'doubt' | 'sweeps'>): Pool {
  const tries = cells.reduce((a, c) => a + c.tries, 0), mean = tries ? cells.reduce((a, c) => a + c.sum, 0) / tries : 0;
  const parts = Object.fromEntries(FACTORS.map((f) => [f, {}])) as Pool['parts'];
  // What the parts so far leave of each cell's sum.
  const left = cells.map((c) => c.sum - c.tries * mean);
  const groups = FACTORS.map((f) => {
    const by = new Map<string, { at: number[]; tries: number }>();
    cells.forEach((c, i) => {
      const k = levelOf(f, c.play, c.call), g = by.get(k);
      if (g) { g.at.push(i); g.tries += c.tries; } else by.set(k, { at: [i], tries: c.tries });
    });
    return { f, by };
  });
  for (let s = 0; s < cfg.sweeps; s++) {
    for (const { f, by } of groups) {
      const part = parts[f], doubt = cfg.doubt[f];
      for (const [k, g] of by) {
        const was = part[k] ?? 0;
        const now = (g.at.reduce((a, i) => a + left[i]!, 0) + was * g.tries) / (g.tries + doubt);
        if (now === was) continue;
        for (const i of g.at) left[i]! -= (now - was) * cells[i]!.tries;
        part[k] = now;
      }
    }
  }
  return { mean, tries, parts };
}

/** What is known of a play nobody has tried, from what sort of play it is alone: every part but its own. */
export const SORT_FACTORS: readonly Factor[] = ['kind', 'personnel', 'coverage', 'rushers', 'kind_coverage', 'kind_rushers', 'men_coverage', 'men_rushers'];

/** What a snap of this play against this call is worth, as far as the matrix knows. A part never seen adds nothing. `of`: the parts to go by. */
export function worthIn(pool: Pool, play: PlayProgram, call: MatrixCall, of: readonly Factor[] = FACTORS): number {
  let v = pool.mean;
  for (const f of of) v += pool.parts[f][levelOf(f, play, call)] ?? 0;
  return v;
}
