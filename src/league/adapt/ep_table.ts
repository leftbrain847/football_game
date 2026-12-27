/**
 * One expected-points source per league (J, 2026-12-26: "epa drives player and coach behavior FULL STOP";
 * docs/decisions/one_expected_points.md). The league's fitted model (./epa.ts `EpModel`: every snap's next score, in
 * the points its own rules put on the scoreboard) is the source; `epAt` is its one reader. This file gives the two
 * things a game needs from it under the league's rules: the reader's config (`leagueEpaConfig`: what a touchdown and a
 * safety are worth here, and the prior scaled to them) and the game's one table (`epTable`: the film fitted to the
 * engine table's shape, handed to the engine as `qb.epa`, so the passer weighs the league's numbers on the snap, and
 * read by every league-side reader of that game through `tableReader`).
 * Pure. Off by default (`DEFAULT_ONE_EP.enabled`): a game is then exactly as before.
 */
import { expectedPoints, type DeepPartial, type EpaTable, type GameConfig, type ResolvedConfig } from '../../../engine/src';
import { DEFAULT_EPA_CONFIG, type EpaConfig, type EpModel } from './epa';

export interface OneEpConfig {
  /** On: every decider in a league game reads the league's expected points (see the file comment). */
  enabled: boolean;
  /**
   * The quick seeded sim a league with too little film under its rules starts from (../ep_bootstrap.ts): `games`
   * league games under those rules, their snaps added to the film as samples. Run while the film holds fewer than
   * `untilSnaps` samples (a new league, the season after a rule change, a very small league).
   */
  bootstrap: { games: number; untilSnaps: number };
  /**
   * The fit (`epTable`): `priorSnaps` snaps of the prior per situation (far fewer than `EpaConfig.priorSnaps`: a few
   * numbers are fitted, not a mean per situation), and the yards to goal inside which the field's slope may differ
   * (one of the table's own field points).
   */
  fit: { priorSnaps: number; hingeYds: number };
  /** Put the passer's point cut-offs on the handed table's scale (`passerCutoffs`). Off: the engine's numbers as they are. */
  cutoffs: boolean;
}

export const DEFAULT_ONE_EP: OneEpConfig = { enabled: false, bootstrap: { games: 24, untilSnaps: 6000 }, fit: { priorSnaps: 8, hingeYds: 35 }, cutoffs: true };

/** The samples a fitted model holds. */
export const epSamples = (model: EpModel): number => Object.values(model).reduce((n, v) => n + v[0], 0);

/**
 * The reader's config under these rules, by exact reasoning from the scoring values: a touchdown is worth what the
 * sport pays for it plus the try (`base.touchdown − base.counted.touchdown`), a safety what the sport pays, and the
 * prior table (drawn for the standard touchdown) is scaled by the touchdown's worth. Standard scoring: `base` itself.
 */
export function leagueEpaConfig(config: ResolvedConfig, base: EpaConfig = DEFAULT_EPA_CONFIG): EpaConfig {
  const sc = config.sport.scoring;
  const td = sc[config.sport.outcomeMapping.receiverWinsInGoal] ?? base.counted.touchdown, safety = config.sport.series.safetyPoints;
  if (td === base.counted.touchdown && safety === base.counted.safety) return base;
  const touchdown = td + (base.touchdown - base.counted.touchdown), k = touchdown / base.touchdown;
  const table: EpaTable = k === 1 ? base.table : { ...base.table, values: base.table.values.map((d) => d.map((row) => row.map((v) => v * k))) };
  return { ...base, touchdown, safety, counted: { touchdown: td, safety }, table };
}

/** Solve `a·x = b` (a small, symmetric system: the fit's normal equations) by elimination with pivoting. Only + − × ÷, so it is the same everywhere. */
function solve(a: number[][], b: number[]): number[] {
  const n = b.length, m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    [m[c], m[p]] = [m[p]!, m[c]!];
    const d = m[c]![c]!;
    if (!d) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]! / d;
      if (f) for (let k = c; k <= n; k++) m[r]![k]! -= f * m[c]![k]!;
    }
  }
  return m.map((row, i) => (row[i] ? row[n]! / row[i]! : 0));
}

/**
 * The league's expected points as one table, for the engine (`qb.epa`) and for every league-side reader of the game
 * (`epAt({}, spot, { ...ecfg, table })` is this table): the league's samples fitted to the shape the engine's own
 * table has, by least squares. Expected points = a level, a slope per yard to the goal, a second slope inside
 * `hingeYds` (field-goal range and the goal line), a step per down after first and a step per distance bucket after
 * the shortest. Each fitted situation counts as its samples at its mean; every situation on the field also counts as
 * `priorSnaps` snaps of the prior (`ecfg.table`, already scaled to the league's scoring), so a little film barely moves
 * the prior's shape and film outweighs it as it grows; no film at all is the prior itself. A few numbers from thousands of snaps, where a mean per situation is
 * too noisy for a decider that reads differences between situations (measured: docs/decisions/one_expected_points.md).
 * Sampled at the prior's field points (and one more every `fieldStepYds` on a field longer than they reach), with a
 * row per down the sport has; `hingeYds` is one of those points, so the engine's straight lines between points are
 * the fit itself.
 */
export function epTable(model: EpModel, config: ResolvedConfig, ecfg: EpaConfig = DEFAULT_EPA_CONFIG, one: OneEpConfig = DEFAULT_ONE_EP): EpaTable {
  // No film at all: the prior itself (a league with no model plays on exactly the table it always has, scaled to its scoring).
  if (!Object.values(model).some((v) => v[0] > 0)) return ecfg.table;
  const edges = ecfg.distanceEdges, pts = [...ecfg.table.yardsToGoalPoints], step = ecfg.fieldStepYds, len = config.sport.field.lengthYds;
  for (let y = (pts[pts.length - 1] ?? 0) + step; y < len; y += step) pts.push(y);
  const downs = Math.max(ecfg.table.values.length, config.sport.series.downsPerSeries), dists = edges.length + 1;
  const distanceOf = (j: number): number => edges[j] ?? (edges[edges.length - 1] ?? 0) + 1;
  // Features: level, yards to goal, yards inside the hinge, one per later down, one per longer distance bucket.
  const n = 3 + (downs - 1) + (dists - 1);
  const row = (down: number, j: number, ytg: number): number[] => {
    const x = new Array<number>(n).fill(0);
    x[0] = 1; x[1] = ytg; x[2] = Math.max(0, one.fit.hingeYds - ytg);
    const d = Math.min(Math.max(down, 1), downs);
    if (d > 1) x[1 + d] = 1;
    if (j > 0) x[2 + (downs - 1) + j] = 1;
    return x;
  };
  const a: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0)), b = new Array<number>(n).fill(0);
  const add = (x: readonly number[], y: number, w: number): void => { for (let i = 0; i < n; i++) { if (!x[i]) continue; b[i]! += w * x[i]! * y; for (let k = 0; k < n; k++) a[i]![k]! += w * x[i]! * x[k]!; } };
  // The prior: every situation on the field, at its middle.
  const fields = Math.max(1, Math.ceil(len / step));
  for (let d = 1; d <= downs; d++) for (let j = 0; j < dists; j++) for (let f = 0; f < fields; f++) {
    const ytg = f * step + (step + 1) / 2;
    add(row(d, j, ytg), expectedPoints(ecfg.table, d, distanceOf(j), ytg), one.fit.priorSnaps);
  }
  // The film: each fitted situation (`epKey`: down | distance bucket | field bucket), in key order.
  for (const key of Object.keys(model).sort()) {
    const v = model[key]!, [d, j, f] = key.split('|').map(Number);
    if (!(v[0] > 0) || d === undefined || j === undefined || f === undefined || !Number.isFinite(d + j + f)) continue;
    add(row(d, Math.min(j, dists - 1), f * step + (step + 1) / 2), v[1] / v[0], v[0]);
  }
  const beta = solve(a, b);
  const at = (down: number, j: number, ytg: number): number => row(down, j, ytg).reduce((sum, x, i) => sum + x * beta[i]!, 0);
  const values: number[][][] = [];
  for (let d = 1; d <= downs; d++) {
    const byDistance: number[][] = [];
    for (let j = 0; j < dists; j++) byDistance.push(pts.map((ytg) => at(d, j, ytg)));
    values.push(byDistance);
  }
  return { distanceEdges: [...edges], yardsToGoalPoints: pts, values };
}

/** What a table says three things are worth, averaged over the field: the passer's cut-offs are about these. */
export interface TableScale {
  /** A lost down: first to the next down at the same spot, over every down but the last, distance bucket and field point. */
  lostDown: number;
  /** A yard: expected points gained per yard nearer the goal, first down, across the table's field. */
  yard: number;
  /** Losing the ball: first and long here plus the other side's first and long at the same spot. */
  turnover: number;
}

export function tableScale(t: EpaTable, config: ResolvedConfig): TableScale {
  const len = config.sport.field.lengthYds, pts = t.yardsToGoalPoints, downs = Math.min(t.values.length, config.sport.series.downsPerSeries);
  const far = (t.distanceEdges[t.distanceEdges.length - 1] ?? 0) + 1;
  let lost = 0, n = 0, turn = 0;
  for (const y of pts) {
    for (let d = 1; d < downs; d++) for (let j = 0; j <= t.distanceEdges.length; j++) { const dist = t.distanceEdges[j] ?? far; lost += expectedPoints(t, d, dist, y) - expectedPoints(t, d + 1, dist, y); n++; }
    turn += expectedPoints(t, 1, far, y) + expectedPoints(t, 1, far, Math.max(1, len - y));
  }
  const near = pts[0] ?? 0, last = pts[pts.length - 1] ?? near + 1;
  return { lostDown: n ? lost / n : 0, yard: (expectedPoints(t, 1, far, near) - expectedPoints(t, 1, far, last)) / Math.max(1, last - near), turnover: pts.length ? turn / pts.length : 0 };
}

/**
 * The passer's cut-offs on the scale of the table he is handed. They are numbers in points, tuned on the engine's own
 * table (`reference`), and each is about one thing that table gives a worth to: a throw is worth making against
 * holding it and losing the down (`throwThreshold`, `throwMargin`, `patience`, the progression's `minValue`), a deep
 * shot and an open yard are worth yards (`shotValue`, `opennessValue`), an interception is the ball lost
 * (`turnoverPenalty`). Each is multiplied by what the handed table says that thing is worth over what the reference
 * says (`tableScale`). The same table: every factor is exactly 1, the cut-offs as they are.
 */
export function passerCutoffs(table: EpaTable, reference: EpaTable, config: ResolvedConfig): DeepPartial<GameConfig> {
  const a = tableScale(table, config), b = tableScale(reference, config), q = config.qb, P = q.reads.progression;
  const k = (x: number, y: number): number => (y > 0 && x > 0 ? x / y : 1);
  const down = k(a.lostDown, b.lostDown), yard = k(a.yard, b.yard), turn = k(a.turnover, b.turnover);
  return { qb: {
    throwThreshold: q.throwThreshold * down, throwMargin: q.throwMargin * down, patience: q.patience * down,
    opennessValue: q.opennessValue * yard, turnoverPenalty: q.turnoverPenalty * turn,
    reads: { progression: { minValue: P.minValue * down, shotValue: P.shotValue * yard } },
  } };
}

/** The reader's config whose every read is `table` (the game's one table): pass it with an empty model. */
export const tableReader = (ecfg: EpaConfig, table: EpaTable): EpaConfig => ({ ...ecfg, table });
