/**
 * The pattern finder: what stands out in the first look, tried again on fresh snaps. A pattern is a few plain facts about
 * a play (two backs, a pass), with at most one about the call it meets. It is flagged on one set of snaps and scored on
 * another, beside other plays against the same calls on the same downs and luck, so a lucky first look doesn't count
 * twice. Nothing here knows what a good play looks like: it is told only the facts and the results. Pure.
 */
import type { PlayProgram } from '../../adapt/program';
import type { FindConfig } from './config';
import { callFacts, playFacts, type Cell, type MatrixCall } from './table';

/** Facts that must all hold: the play's, and the call's (none: any call). */
export interface Pattern { play: string[]; call: string[] }
export const patternId = (p: Pattern): string => [...p.play, ...p.call].join(' & ');

/** A set of snaps against another: how far apart (EPA a snap), and how sure. */
export interface Gap { gap: number; error: number; tries: number }

export interface Flag extends Gap { pattern: Pattern; plays: string[] }

interface Sum { n: number; s: number; q: number }
const zero = (): Sum => ({ n: 0, s: 0, q: 0 });
const add = (a: Sum, v: number): void => { a.n++; a.s += v; a.q += v * v; };
const spread = (a: Sum): number => (a.n > 1 ? Math.max(0, a.q - (a.s * a.s) / a.n) / (a.n - 1) / a.n : 1);

/** How far apart two sets are, played snap for snap on the same downs, calls and luck: judged on each pair's difference. */
export function gapOf(mine: readonly number[], others: readonly number[]): Gap {
  const d = zero(), n = Math.min(mine.length, others.length);
  for (let i = 0; i < n; i++) add(d, mine[i]! - others[i]!);
  return n ? { gap: d.s / n, error: Math.sqrt(spread(d)), tries: n } : { gap: 0, error: 1, tries: 0 };
}

/** Does a play with these facts, against a call with those, belong to the pattern? */
export const holds = (p: Pattern, play: readonly string[], call: readonly string[]): boolean => p.play.every((f) => play.includes(f)) && p.call.every((f) => call.includes(f));

/** The snaps so far, and which of them each pattern is about: worked out once, searched again after each finding. */
export interface Search { rows: Sum[]; sets: { pattern: Pattern; id: string; at: number[]; tries: number; plays: string[]; calls: string }[]; byCall: Map<string, number[]> }

/** Every fact and pair of facts about a play, alone and with each fact about the call, that has the snaps to be judged. */
export function searchOf(cells: readonly Cell[], cfg: Pick<FindConfig, 'minTries' | 'minPlays'>): Search {
  const rows = cells.map((c): Sum => ({ n: c.tries, s: c.sum, q: c.sq })), triesOf = (at: readonly number[]): number => at.reduce((a, i) => a + rows[i]!.n, 0);
  const factsOf = new Map<string, string[][]>(), sets = new Map<string, { pattern: Pattern; at: number[]; plays: Set<string>; calls: string }>(), byCall = new Map<string, number[]>();
  cells.forEach((l, i) => {
    let sides = factsOf.get(l.play.id);
    if (!sides) { const f = playFacts(l.play); factsOf.set(l.play.id, (sides = f.flatMap((a, x) => [[a], ...f.slice(x + 1).map((b) => [a, b])]))); }
    for (const call of [[], ...callFacts(l.call).map((c) => [c])]) {
      const calls = call.join(), all = byCall.get(calls);
      if (all) all.push(i); else byCall.set(calls, [i]);
      for (const play of sides) {
        const k = `${play.join('&')}|${calls}`;
        let s = sets.get(k);
        if (!s) sets.set(k, (s = { pattern: { play, call }, at: [], plays: new Set(), calls }));
        s.at.push(i); s.plays.add(l.play.id);
      }
    }
  });
  // As many snaps of other plays against the same calls, or there's nothing to stand out from.
  const all = new Map([...byCall].map(([k, at]) => [k, triesOf(at)]));
  const kept = [...sets.values()].map((s) => ({ ...s, tries: triesOf(s.at) })).filter((s) => s.tries >= cfg.minTries && s.plays.size >= cfg.minPlays && all.get(s.calls)! - s.tries >= cfg.minTries);
  return { rows, sets: kept.map((s) => ({ ...s, id: patternId(s.pattern), plays: [...s.plays].sort() })), byCall };
}

/**
 * The clearest pattern in the first look that hasn't been tried yet. `done`: the ones that have. One that turned out real
 * has its worth taken off its snaps (`explain`), so what is left to find is what it doesn't explain; one that
 * is mostly the snaps of a bigger one that did not is passed over.
 */
export function nextFlag(s: Search, done: readonly { id: string; real: boolean }[], cfg: FindConfig): Flag | null {
  const tried = new Set(done.map((d) => d.id)), failed = s.sets.filter((x) => done.some((d) => !d.real && d.id === x.id)).map((x) => ({ at: new Set(x.at), tries: x.tries }));
  const pool = (at: readonly number[]): Sum => at.reduce((a, i) => { const r = s.rows[i]!; a.n += r.n; a.s += r.s; a.q += r.q; return a; }, zero()), totals = new Map([...s.byCall].map(([k, at]) => [k, pool(at)]));
  const found: { flag: Flag; at: number[]; id: string; size: number }[] = [];
  for (const x of s.sets) {
    if (tried.has(x.id)) continue;
    const mine = pool(x.at), all = totals.get(x.calls)!;
    const rest: Sum = { n: all.n - mine.n, s: all.s - mine.s, q: all.q - mine.q }, gap = mine.s / mine.n - rest.s / rest.n, error = Math.sqrt(spread(mine) + spread(rest));
    if (gap >= cfg.flagGap && gap >= (x.pattern.call.length ? cfg.callErrors : cfg.flagErrors) * error) found.push({ flag: { pattern: x.pattern, gap, error, tries: mine.n, plays: x.plays }, at: x.at, id: x.id, size: x.pattern.play.length + x.pattern.call.length });
  }
  // What a play is worth against everything first, then against one sort of call.
  found.sort((a, b) => Number(a.flag.pattern.call.length > 0) - Number(b.flag.pattern.call.length > 0) || b.flag.gap / b.flag.error - a.flag.gap / a.flag.error || a.size - b.size || (a.id < b.id ? -1 : 1));
  return found.find((f) => !failed.some((x) => f.flag.tries <= x.tries && f.at.reduce((a, i) => a + (x.at.has(i) ? s.rows[i]!.n : 0), 0) > cfg.overlap * f.flag.tries))?.flag ?? null;
}

/** Takes a real pattern's worth off its own snaps. */
export function explain(s: Search, id: string, gap: number): void {
  for (const i of s.sets.find((x) => x.id === id)?.at ?? []) { const r = s.rows[i]!; r.q += r.n * gap * gap - 2 * gap * r.s; r.s -= r.n * gap; }
}

/** Is the pattern real? Asked of the fresh snaps alone. */
export const isReal = (g: Gap, cfg: Pick<FindConfig, 'confirmGap' | 'confirmErrors'>): boolean => g.gap >= cfg.confirmGap && g.gap >= cfg.confirmErrors * g.error;

/** The plays a pattern is about, and the rest. */
export function sides(p: Pattern, plays: readonly PlayProgram[]): { mine: PlayProgram[]; others: PlayProgram[] } {
  const mine: PlayProgram[] = [], others: PlayProgram[] = [];
  for (const x of plays) (p.play.every((f) => playFacts(x).includes(f)) ? mine : others).push(x);
  return { mine, others };
}
export const callsOf = (p: Pattern, calls: readonly MatrixCall[]): MatrixCall[] => calls.filter((c) => p.call.every((f) => callFacts(c).includes(f)));
