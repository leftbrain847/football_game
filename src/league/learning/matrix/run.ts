/**
 * One summer's matrix: a first look at every play, the pooled estimate from it, and what stood out tried again on fresh
 * snaps (./find.ts). The work is a list of snaps known ahead (`snapsOf`), so a host may share it out over threads and
 * hand the results back. Pure and seeded.
 */
import type { GameConfig } from '../../../../engine/src';
import type { PlayProgram } from '../../adapt/program';
import { DEFAULT_MATRIX_CONFIG, type MatrixConfig } from './config';
import { allCalls, callAt, callShares, type CallUse } from './calls';
import { callsOf, explain, gapOf, holds, isReal, nextFlag, patternId, searchOf, sides, type Gap, type Pattern } from './find';
import { fitPool, worthIn, type Pool } from './pool';
import { callFacts, cellsOf, matrixCallId, playFacts, type Look, type MatrixCall } from './table';

/** A snap to play: its stage and number set the downs and the luck. */
export interface Snap { play: PlayProgram; call: MatrixCall; stage: string; i: number }
/** Plays snaps in order; what each was worth. */
export type PlaySnaps = (snaps: readonly Snap[]) => number[];

/** Something that beats what defenses do, tried again on fresh snaps. */
export interface Finding {
  pattern: Pattern;
  plays: string[];
  flagged: Gap;
  confirmed: Gap;
  /** Held up on fresh snaps. */
  real: boolean;
  /** The call that holds it best and what it takes off it, on fresh snaps of its own. Null: none tried did. */
  answer: { call: MatrixCall; gap: Gap } | null;
}

export interface MatrixResult {
  pool: Pool;
  findings: Finding[];
  /** Patterns weighed to find those: what luck had to work with. */
  weighed: number;
  snaps: number;
  /** Snaps each play got in the first look. */
  looks: number;
}

export interface MatrixInput { plays: readonly PlayProgram[]; base: GameConfig; seed: number; use?: CallUse; /** Most extra rushers a staff sends (`CallerConfig.maxBlitzers`). */ maxBlitzers: number }

/** Snaps each play gets in the first look, inside the budget. */
export const looksEach = (plays: number, cfg: Pick<MatrixConfig, 'looks' | 'maxSnaps'>): number => (plays ? Math.min(cfg.looks, Math.floor(cfg.maxSnaps / plays)) : 0);

/** The first look's snaps. */
export function firstLook(x: MatrixInput, cfg: MatrixConfig): Snap[] {
  const calls = allCalls(x.base, x.maxBlitzers), n = looksEach(x.plays.length, cfg);
  return x.plays.flatMap((play) => {
    const shares = callShares(play, calls, x.base, x.use ?? {}, cfg.evenCalls);
    return Array.from({ length: n }, (_, i): Snap => ({ play, call: callAt(play.id, i, calls, shares, x.seed), stage: 'look', i }));
  });
}

/** `n` snaps of these plays in turn against these calls: with the same `stage`, `calls` and `n`, any plays meet the same calls, downs and luck. */
function turns(plays: readonly PlayProgram[], calls: readonly MatrixCall[], shares: readonly number[], n: number, stage: string, seed: number, from = 0): Snap[] {
  return plays.length && calls.length ? Array.from({ length: Math.max(0, n - from) }, (_, k) => k + from).map((i): Snap => ({ play: plays[i % plays.length]!, call: callAt(stage, i, calls, shares, seed), stage, i })) : [];
}

/**
 * Results with each snap number's own luck taken out: every play's snap `i` has the same down, spot, men and luck, so what
 * they share says nothing about any of them. A play's average moves by nothing, a snap's swing shrinks a little.
 */
function evened(snaps: readonly Snap[], worth: readonly number[]): number[] {
  const by = new Map<number, [number, number]>(), mean = worth.reduce((a, b) => a + b, 0) / Math.max(1, worth.length);
  snaps.forEach((s, k) => { const x = by.get(s.i) ?? [0, 0]; x[0]++; x[1] += worth[k]!; by.set(s.i, x); });
  return worth.map((v, k) => { const [n, sum] = by.get(snaps[k]!.i)!; return v - sum / n + mean; });
}

export function runMatrix(x: MatrixInput, play: PlaySnaps, cfg: MatrixConfig = DEFAULT_MATRIX_CONFIG): MatrixResult {
  const snaps = firstLook(x, cfg), worth = evened(snaps, play(snaps)), looks: Look[] = snaps.map((s, i) => ({ play: s.play, call: s.call, epa: worth[i]! }));
  const pool = fitPool(cellsOf(looks), cfg), F = cfg.find, search = searchOf(looks, F), every = allCalls(x.base, x.maxBlitzers), findings: Finding[] = [];
  let played = snaps.length;
  // Fresh snaps, less what the patterns already found real are worth: a pattern has to add something to them.
  const run = (s: Snap[]): number[] => {
    played += s.length;
    const before = findings.filter((f) => f.real);
    return play(s).map((v, i) => { const p = playFacts(s[i]!.play), c = callFacts(s[i]!.call); return before.reduce((a, f) => (holds(f.pattern, p, c) ? a - f.confirmed.gap : a), v); });
  };
  while (findings.length < F.most) {
    const f = nextFlag(search, findings.map((g) => ({ id: patternId(g.pattern), real: g.real })), F);
    if (!f) break;
    const k = findings.length, { mine, others } = sides(f.pattern, x.plays), calls = callsOf(f.pattern, every);
    // The calls the pattern's own plays meet, for both sides.
    const total = calls.map(() => 0);
    for (const p of mine) callShares(p, calls, x.base, x.use ?? {}, cfg.evenCalls).forEach((v, i) => { total[i]! += v / mine.length; });
    const stage = `confirm ${k}`, rest = others.length ? others : x.plays, a: number[] = [], b: number[] = [];
    const fresh = (from: number, to: number): Gap => { a.push(...run(turns(mine, calls, total, to, stage, x.seed, from))); b.push(...run(turns(rest, calls, total, to, stage, x.seed, from))); return gapOf(a, b); };
    let confirmed = fresh(0, F.confirm);
    if (F.confirmMost > F.confirm && confirmed.gap >= F.goOnErrors * confirmed.error) confirmed = fresh(F.confirm, F.confirmMost);
    const real = confirmed.tries >= Math.max(F.confirm, F.confirmMost) && isReal(confirmed, F);
    let answer: Finding['answer'] = null;
    if (real && F.answers > 0) {
      // The calls the estimate likes best against these plays, each on fresh snaps beside the calls they meet now.
      const best = every.map((call) => ({ call, v: mine.reduce((s, p) => s + worthIn(pool, p, call), 0) })).sort((p, q) => p.v - q.v || (matrixCallId(p.call) < matrixCallId(q.call) ? -1 : 1)).slice(0, F.answers);
      const now = play(turns(mine, calls, total, F.answerSnaps, `answer ${k}`, x.seed));
      played += now.length;
      for (const { call } of best) {
        const then = play(turns(mine, [call], [1], F.answerSnaps, `answer ${k}`, x.seed)), gap = gapOf(now, then);
        played += then.length;
        if (isReal(gap, F) && (!answer || gap.gap > answer.gap.gap)) answer = { call, gap };
      }
    }
    if (real) explain(search, patternId(f.pattern), confirmed.gap);
    findings.push({ pattern: f.pattern, plays: f.plays, flagged: { gap: f.gap, error: f.error, tries: f.tries }, confirmed, real, answer });
  }
  return { pool, findings, weighed: search.sets.length, snaps: played, looks: looksEach(x.plays.length, cfg) };
}
