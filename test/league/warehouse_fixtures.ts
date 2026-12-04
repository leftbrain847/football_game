/** Synthetic season indexes for the warehouse's scale and scenario tests (seeded; no engine). */
import { emptyColumns, idOf, type Dictionary, type SeasonIndex } from '../../src/league/warehouse';

export const rng = (seed: number): (() => number) => {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
};

export interface SynthShape {
  rows: number;
  teams: number;
  /** Family name → weight this season (share ∝ weight). */
  families: Record<string, number>;
  /** Family name → added EPA per play (points). */
  bonus?: Record<string, number>;
  /** Call name → weight. */
  calls: Record<string, number>;
  /** Median carrier weight bin (lb). */
  carrierLb: number;
  /** The share of runs among the families named `run:*` is implied by weights. */
  gamesPerWeek?: number;
}

function pick(r: () => number, w: readonly [string, number][], total: number): string {
  let x = r() * total;
  for (const [k, v] of w) { x -= v; if (x < 0) return k; }
  return w[w.length - 1]![0];
}

/** One season's index with the given shape: weeks and games in order, teams, families, calls, bodies, outcomes. */
export function synthSeason(season: number, dict: Dictionary, shape: SynthShape, seed = season): SeasonIndex {
  const r = rng(seed * 7919 + 17), n = shape.rows, c = emptyColumns(n);
  const fam = Object.entries(shape.families), famT = fam.reduce((x, [, v]) => x + v, 0);
  const call = Object.entries(shape.calls), callT = call.reduce((x, [, v]) => x + v, 0);
  const teams = Array.from({ length: shape.teams }, (_, i) => idOf(dict, 'teams', `T${i}`));
  const famIds = new Map(fam.map(([k]) => [k, idOf(dict, 'families', k)]));
  const callIds = new Map(call.map(([k]) => [k, idOf(dict, 'calls', k)]));
  const perWeek = shape.gamesPerWeek ?? shape.teams / 2, games = Math.max(1, Math.round(n / 127));
  for (let i = 0; i < n; i++) {
    const g = Math.floor((i * games) / n), wk = Math.floor(g / perWeek);
    const off = teams[(g * 2 + (i % 2)) % teams.length]!, def = teams[(g * 2 + 1 - (i % 2)) % teams.length]!;
    const f = pick(r, fam, famT), cl = pick(r, call, callT);
    c.week[i] = Math.min(255, wk + 1);
    c.game[i] = g;
    c.off[i] = off; c.def[i] = def;
    c.family[i] = famIds.get(f)!;
    c.program[i] = idOf(dict, 'programs', `p:${f}#${off % 4}`);
    c.call[i] = callIds.get(cl)!;
    c.down[i] = r() < 0.01 ? 0 : 1 + Math.floor(r() * 4);
    c.dist[i] = Math.floor(r() * 4);
    c.zone[i] = Math.floor(r() * 5);
    c.outcome[i] = r() < 0.2 ? 1 : 0;
    c.yards[i] = Math.floor(r() * 30) - 5;
    c.epa[i] = Math.round((r() - 0.5) * 300 + (shape.bonus?.[f] ?? 0) * 100);
    const run = f.startsWith('run:');
    c.body[i] = Math.floor((shape.carrierLb + (run ? 0 : -20) + Math.floor(r() * 3 - 1) * 10) / 10) + 1;
    c.success[i] = r() < 0.45 ? 1 : 0;
    c.type[i] = run ? 1 : 2;
  }
  return { season, rows: n, cols: c };
}

/** A standard mix: 40 families (12 runs), 30 calls. */
export const baseShape = (rows: number): SynthShape => ({
  rows, teams: 32,
  families: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i < 12 ? `run:r${i}` : `pass:p${i}`, 1 + (i % 5)])),
  calls: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`c${i}|cover${i % 6}|${i % 3}`, 1 + (i % 4)])),
  carrierLb: 220,
});
