/**
 * One expected-points source per league (J, 2026-12-26: "epa drives player and coach behavior FULL STOP";
 * docs/decisions/one_expected_points.md). The league's fitted model (./epa.ts `EpModel`: every snap's next score, in
 * the points its own rules put on the scoreboard) is the source; `epAt` is its one reader. This file gives the two
 * things a game needs from it under the league's rules: the reader's config (`leagueEpaConfig`: what a touchdown and a
 * safety are worth here, and the prior scaled to them) and the game's one table (`epTable`: the film fitted to the
 * engine table's shape, handed to the engine as `qb.epa`, so the passer weighs the league's numbers on the snap, and
 * read by every league-side reader of that game through `tableReader`).
 * Pure. On by default since 2026-12-27 (`DEFAULT_ONE_EP.enabled`, docs/decisions/switch_on_3.md; a season snapshot
 * always writes it, store/season_log.ts `configOfSnapshot`). Off: a game is exactly as before.
 */
import { deepMerge, expectedPoints, type DeepPartial, type EpaTable, type GameConfig, type ResolvedConfig } from '../../../engine/src';
import { DEFAULT_EPA_CONFIG, type EpaConfig, type EpModel } from './epa';
import { deriveSeed } from '../../franchise/seeds';
import { PLAY_LOG } from '../playlog';

export interface OneEpConfig {
  /** On: every decider in a league game reads the league's expected points (see the file comment). */
  enabled: boolean;
  /**
   * The quick seeded sim a league with too little film under its rules starts from (../ep_bootstrap.ts): `games`
   * league games under those rules, their snaps added to the film as samples. Run while the film holds fewer than
   * `untilSnaps` samples: a new league and the season after a rule change (no film under the rules at all). A season
   * of film is always more: 8 teams playing 6 games with 1-minute quarters film about 900 snaps, a 32-team league's
   * 272 full-length games about 36,000 (134 a game), so a league with a season under its rules never bootstraps again.
   * Smaller leagues (4 teams playing 3 short games film about 175 snaps) can stay under the bar for years: they keep
   * the start they learned while the rules stand (../world.ts `epCarried`), so it is played once for them too.
   */
  bootstrap: { games: number; untilSnaps: number };
  /**
   * The fit (`epTable`): `priorSnaps` snaps of the prior per situation (far fewer than `EpaConfig.priorSnaps`: a few
   * numbers are fitted, not a mean per situation), the yards to goal inside which the field's slope may differ
   * (one of the table's own field points), and `ordered`: fit under the orderings the game guarantees (see `epTable`;
   * false is the plain least-squares fit, kept for measuring what the constraint does).
   */
  fit: { priorSnaps: number; hingeYds: number; ordered: boolean };
  /** Put the passer's point cut-offs on the handed table's scale (`passerCutoffs`). Off: the engine's numbers as they are. */
  cutoffs: boolean;
}

export const DEFAULT_ONE_EP: OneEpConfig = { enabled: true, bootstrap: { games: 24, untilSnaps: 500 }, fit: { priorSnaps: 8, hingeYds: 35, ordered: true }, cutoffs: true };

/** The samples a fitted model holds. */
export const epSamples = (model: EpModel): number => Object.values(model).reduce((n, v) => n + v[0], 0);

/**
 * The reader's config under these rules, by exact reasoning from the scoring values: a touchdown is worth what the
 * sport pays for it plus the try (`base.touchdown − base.counted.touchdown`), a safety what the sport pays, and the
 * prior table (the game config's own `qb.epa`, drawn for the standard touchdown) is scaled by the touchdown's worth.
 * Standard scoring on the engine's table: `base` itself.
 */
export function leagueEpaConfig(config: ResolvedConfig, base: EpaConfig = DEFAULT_EPA_CONFIG): EpaConfig {
  const sc = config.sport.scoring;
  const td = sc[config.sport.outcomeMapping.receiverWinsInGoal] ?? base.counted.touchdown, safety = config.sport.series.safetyPoints;
  // The prior's shape is the table the game's own config carries (`qb.epa`: the engine's, or one a rulebook or preset set).
  const prior = config.qb.epa;
  if (td === base.counted.touchdown && safety === base.counted.safety && prior === base.table) return base;
  const touchdown = td + (base.touchdown - base.counted.touchdown), k = touchdown / base.touchdown;
  const table: EpaTable = k === 1 ? prior : { ...prior, values: prior.values.map((d) => d.map((row) => row.map((v) => v * k))) };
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
 * The fit keeps the orderings the game guarantees (`fit.ordered`, see the code): with enough film they hold by
 * themselves and nothing is constrained. Sampled at the prior's field points (and one more every `fieldStepYds` on a field longer than they reach), with a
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
  // The orderings the game guarantees, as constraints on the fit (not a clamp on its output): a later down is never
  // worth more at the same spot and distance, more yards to go never more, and a yard nearer the goal never less.
  // Least squares under them, by pooling: fit; where two neighbouring steps come out in the wrong order (thin film,
  // or fourth-down film that is only the snaps teams chose to go for), give the two one shared number and fit again;
  // a field slope with the wrong sign is fitted as flat. `col[i]` is the number feature `i` shares (-1: none, zero).
  const col = Array.from({ length: n }, (_, i) => i);
  const fitted = (): number[] => {
    const ids = [...new Set(col.filter((c) => c >= 0))], m = ids.length;
    const ar: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0)), br = new Array<number>(m).fill(0);
    for (let i = 0; i < n; i++) { const ci = ids.indexOf(col[i]!); if (ci < 0) continue; br[ci]! += b[i]!; for (let k = 0; k < n; k++) { const ck = ids.indexOf(col[k]!); if (ck >= 0) ar[ci]![ck]! += a[i]![k]!; } }
    const r = solve(ar, br);
    return col.map((c) => (c < 0 ? 0 : r[ids.indexOf(c)]!));
  };
  /** The first step of `from..to` that is above the one before it (the first is measured against zero): pool the two. */
  const pool = (v: readonly number[], from: number, to: number): boolean => {
    for (let i = from; i <= to; i++) { const before = i === from ? 0 : v[i - 1]!; if (v[i]! > before + 1e-12) { col[i] = i === from ? -1 : col[i - 1]!; return true; } }
    return false;
  };
  let beta = solve(a, b);
  for (let guard = 0; one.fit.ordered && guard < 2 * n; guard++) {
    let changed = pool(beta, 3, 1 + downs) || pool(beta, 2 + downs, n - 1);
    // The field: worth falls with yards to goal outside the hinge (slope `beta[1]` ≤ 0) and inside it (`beta[1] − beta[2]` ≤ 0).
    if (!changed && col[1]! >= 0 && beta[1]! > 1e-12) { col[1] = -1; changed = true; }
    if (!changed && col[2] === 2 && beta[1]! - beta[2]! > 1e-12) { col[2] = col[1]!; changed = true; }
    if (!changed) break;
    beta = fitted();
  }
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
 * says (`tableScale`). The same table: every factor is exactly 1, the cut-offs as they are. A worth that is not above
 * zero on either table (a degenerate table: flat, or one down) has no ratio, and its cut-offs are left as they are.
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

const stable = (v: unknown): string => {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
};

/**
 * The identity of the game a film's expected points are about: the league's engine overrides with its rulebook merged
 * in (rules, physics, clock, presets; key order does not matter) and the engine's own version (the engine's defaults
 * are part of the game), hashed short. Film under another key is film of another game.
 *
 * The engine's version is the first half of `PLAY_LOG.engineVersion` (the fingerprint of the engine's own plays, tick
 * by tick), never the second: that half is the fingerprint of the league's games, and those games' film carries this
 * key (`Tape.epBy`), so a key that read it would be part of the very hash it is made from, and no stamp could be
 * pinned (found when the switch went on by default, docs/decisions/switch_on_3.md). So a re-pin that moves the
 * league's games alone keeps the film; one that moves the engine's plays starts it again.
 */
/**
 * The engine layer a game on `table` is played with over its ruled config (`ruled`, resolved): the table and, with
 * `cutoffs`, the passer's cut-offs scaled to it. Null when the table is the config's own (no film under standard
 * scoring): nothing to lay or log. The one place it is made: a league game (`startGame`) and the screen's stand-in
 * config for one (`jobBase`, src/client/franchise/league_run.ts).
 */
export const tableLayer = (table: EpaTable, ruled: ResolvedConfig, one: OneEpConfig): DeepPartial<GameConfig> | null =>
  (table !== ruled.qb.epa ? deepMerge(one.cutoffs ? passerCutoffs(table, ruled.qb.epa, ruled) : {}, { qb: { epa: table } }) : null);

/**
 * Engine settings that say only how a game is ended, not what a spot is worth: left out of the key, so a league's film
 * stays its own when a season played before one of them is played again with it stated (`configOfSnapshot`).
 */
const NOT_THE_FILM: readonly (readonly string[])[] = [['clock', 'overtime', 'tryDecides'], ['clock', 'noKickAfterTime'], ['specialTeams', 'fourthDown', 'overtimeLastBall']];

/** `v` without the setting at `path`, and without an object that held nothing else. */
function without(v: unknown, path: readonly string[]): unknown {
  const [k, ...rest] = path;
  if (k === undefined || v === null || typeof v !== 'object' || Array.isArray(v) || !(k in v)) return v;
  const { [k]: held, ...others } = v as Record<string, unknown>, left = rest.length ? without(held, rest) : undefined;
  if (left === held) return v;
  return left === undefined ? (Object.keys(others).length ? others : undefined) : { ...others, [k]: left };
}

export function epRulesKey(engine: unknown, engineVersion: string = PLAY_LOG.engineVersion): string {
  const s = `${engineVersion.split('-')[0]}|${stable(NOT_THE_FILM.reduce((e: unknown, p) => without(e, p) ?? {}, engine))}`;
  return `${deriveSeed(1, 'one-ep', s).toString(36)}${deriveSeed(2, 'one-ep', s).toString(36)}`;
}

/** The reader's config whose every read is `table` (the game's one table): pass it with an empty model. */
export const tableReader = (ecfg: EpaConfig, table: EpaTable): EpaConfig => ({ ...ecfg, table });
