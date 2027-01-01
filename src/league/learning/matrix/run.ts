/**
 * One summer's matrix: a look at every play, on top of what earlier summers saw; the pooled estimate from all of it; and
 * what stands out tried again on fresh snaps (./find.ts), as far as the summer's snaps go. Whoever plays the snaps hands
 * their worth back in order (`PlaySnaps`), so a host may share them out over threads. Pure and seeded.
 */
import type { PlayProgram } from '../../adapt/program';
import { callKey } from '../../adapt/staff';
import { DEFAULT_MATRIX_CONFIG, type MatrixConfig } from './config';
import { allCalls, callAt, callShares, type CallUse } from './calls';
import { callsOf, explain, gapOf, holds, isReal, nextFlag, patternId, searchOf, sides, type Gap, type Pattern } from './find';
import { fitPool, worthIn, type Pool } from './pool';
import { callFacts, cellsOf, playFacts, type Cell, type Look, type MatrixCall } from './table';

/** A snap to play: its stage and number set the downs and the luck. */
export interface Snap { play: PlayProgram; call: MatrixCall; stage: string; i: number }
/** Plays snaps in order; what each was worth. */
export type PlaySnaps = (snaps: readonly Snap[]) => number[];

/** Something that beats what defenses do, tried again on fresh snaps. */
export interface Finding {
  pattern: Pattern;
  /** The plays it was found on, that summer: one drawn up since is only known by the pattern (`sides`). */
  plays: string[];
  flagged: Gap;
  confirmed: Gap;
  /** Held up on fresh snaps. */
  real: boolean;
  /** The call that holds it best and what it takes off it, on fresh snaps of its own. Null: none tried did. Absent: not looked for yet. */
  answer?: { call: string; gap: Gap } | null;
  /** The year it was tried. */
  year: number;
}

export interface MatrixInput {
  plays: readonly PlayProgram[];
  /** The coming season; the snaps are its own. */
  year: number;
  seed: number;
  use?: CallUse;
  /** Snaps of each play in the season just played. Absent: all alike. */
  ran?: (pid: string) => number;
  /** Most extra rushers a staff sends (`CallerConfig.maxBlitzers`). */
  maxBlitzers: number;
  /** What earlier summers saw and found, under these same rules. */
  before?: { cells: readonly Cell[]; findings: readonly Finding[] };
}

export interface MatrixResult {
  pool: Pool;
  /** Every matchup's snaps so far. */
  cells: Cell[];
  /** What stands: found real in earlier summers and not yet due again, then this summer's, real or not. */
  findings: Finding[];
  /** Patterns weighed to find those: what luck had to work with. */
  weighed: number;
  snaps: number;
}

/**
 * The first look's snaps. A new play brings `looks` to it, one seen before `again`, all cut alike when they don't fit their
 * share of the summer; then `byUse` of them go to the plays defenses face most, which is where a right answer is worth most.
 */
export function firstLook(x: MatrixInput, cfg: MatrixConfig): Snap[] {
  const calls = allCalls(x.maxBlitzers), shares = callShares(calls, x.use ?? {}, cfg.evenCalls), seen = new Set(x.before?.cells.map((c) => c.play.id));
  const want = x.plays.map((p) => (seen.has(p.id) ? cfg.again : cfg.looks)), total = want.reduce((a, b) => a + b, 0), size = Math.min(total, cfg.maxSnaps * cfg.lookShare);
  const ran = x.plays.map((p) => x.ran?.(p.id) ?? 0), all = ran.reduce((a, b) => a + b, 0), by = all > 0 ? cfg.byUse : 0;
  const each = want.map((w, k) => Math.floor(size * (((1 - by) * w) / total + (all > 0 ? (by * ran[k]!) / all : 0)) + 1e-9));
  return x.plays.flatMap((play, k) => Array.from({ length: each[k]! }, (_, i): Snap => ({ play, call: callAt(`${play.id}.${x.year}`, i, calls, shares, x.seed), stage: `look ${x.year}`, i })));
}

/** Snaps `from` to `to` of these plays in turn against these calls: with the same `stage` and `calls`, any plays meet the same calls, downs and luck. */
function turns(plays: readonly PlayProgram[], calls: readonly MatrixCall[], shares: readonly number[], from: number, to: number, stage: string, seed: number): Snap[] {
  return Array.from({ length: Math.max(0, to - from) }, (_, k) => k + from).map((i): Snap => ({ play: plays[i % plays.length]!, call: callAt(stage, i, calls, shares, seed), stage, i }));
}

export function runMatrix(x: MatrixInput, play: PlaySnaps, cfg: MatrixConfig = DEFAULT_MATRIX_CONFIG): MatrixResult {
  const F = cfg.find, every = allCalls(x.maxBlitzers), known = new Map(x.plays.map((p) => [p.id, p])), looks: Look[] = [];
  const roll = (snaps: Snap[]): number[] => { const v = play(snaps); snaps.forEach((s, i) => looks.push({ play: s.play, call: s.call, epa: v[i]! })); return v; };
  roll(firstLook(x, cfg));
  // Earlier summers' snaps of the plays still run, counting for a little less each year.
  const old = (x.before?.cells ?? []).filter((c) => known.has(c.play.id)).map((c): Cell => ({ ...c, tries: c.tries * cfg.keep, sum: c.sum * cfg.keep, sq: c.sq * cfg.keep }));
  const first = cellsOf(looks, old), search = searchOf(first, F), guess = fitPool(first, cfg);
  const findings = (x.before?.findings ?? []).filter((f) => f.real && x.year - f.year < cfg.stands);
  for (const f of findings) explain(search, patternId(f.pattern), f.confirmed.gap);
  // Fresh snaps, less what the patterns already found real are worth: a pattern has to add something to them.
  const fresh = (snaps: Snap[]): number[] => {
    const before = findings.filter((f) => f.real);
    return roll(snaps).map((v, i) => { const p = playFacts(snaps[i]!.play), c = callFacts(snaps[i]!.call); return before.reduce((a, f) => (holds(f.pattern, p, c) ? a - f.confirmed.gap : a), v); });
  };
  /** What holds a real pattern: the calls the estimate likes best against it, each on fresh snaps beside the calls it meets now. Left for a later summer when this one hasn't the snaps. */
  const answered = (f: Finding): Finding => {
    const { mine } = sides(f.pattern, x.plays), n = F.answerSnaps;
    if (!f.real || f.answer !== undefined || F.answers <= 0 || !mine.length || cfg.maxSnaps - looks.length < (1 + F.answers) * n) return f;
    const calls = callsOf(f.pattern, every), worth = (c: MatrixCall): number => mine.reduce((s, p) => s + worthIn(guess, p, c), 0);
    const best = every.map((call) => ({ call, v: worth(call) })).sort((p, q) => p.v - q.v || (callKey(p.call) < callKey(q.call) ? -1 : 1)).slice(0, F.answers);
    const trial = (c: readonly MatrixCall[], s: readonly number[]): number[] => roll(turns(mine, c, s, 0, n, `answer ${x.year} ${patternId(f.pattern)}`, x.seed)), now = trial(calls, callShares(calls, x.use ?? {}, cfg.evenCalls));
    let answer: Finding['answer'] = null;
    for (const { call } of best) {
      const gap = gapOf(now, trial([call], [1]));
      if (isReal(gap, F) && (!answer || gap.gap > answer.gap.gap)) answer = { call: callKey(call), gap };
    }
    return { ...f, answer };
  };
  findings.forEach((f, k) => { findings[k] = answered(f); });
  const most = Math.max(F.confirm, F.confirmMost), started = findings.length;
  // A pattern is only taken up when the summer has the snaps to see it through.
  while (findings.length - started < F.most && cfg.maxSnaps - looks.length >= 2 * most) {
    const f = nextFlag(search, findings.map((g) => ({ id: patternId(g.pattern), real: g.real })), F);
    if (!f) break;
    const { mine, others } = sides(f.pattern, x.plays), rest = others.length ? others : x.plays, calls = callsOf(f.pattern, every), shares = callShares(calls, x.use ?? {}, cfg.evenCalls);
    const stage = `confirm ${x.year} ${findings.length}`, a: number[] = [], b: number[] = [];
    const on = (from: number, to: number): Gap => { a.push(...fresh(turns(mine, calls, shares, from, to, stage, x.seed))); b.push(...fresh(turns(rest, calls, shares, from, to, stage, x.seed))); return gapOf(a, b); };
    let confirmed = on(0, F.confirm);
    if (most > F.confirm && confirmed.gap >= F.goOnErrors * confirmed.error) confirmed = on(F.confirm, most);
    const real = confirmed.tries >= most && isReal(confirmed, F);
    if (real) explain(search, patternId(f.pattern), confirmed.gap);
    findings.push(answered({ pattern: f.pattern, plays: f.plays, flagged: { gap: f.gap, error: f.error, tries: f.tries }, confirmed, real, year: x.year }));
  }
  // The estimate has every snap played, the fresh ones too.
  const cells = cellsOf(looks, old);
  return { pool: fitPool(cells, cfg), cells, findings, weighed: search.sets.length, snaps: looks.length };
}
