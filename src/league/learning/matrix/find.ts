/**
 * The pattern finder: what stands out in the first look, tried again on fresh snaps. A pattern is a few plain facts about
 * a play (two backs, a pass), with at most one about the call it meets. It is flagged on one set of snaps and scored on
 * another, beside other plays against the same calls on the same downs and luck, so a lucky first look doesn't count
 * twice. Nothing here knows what a good play looks like: it is told only the facts and the results. Pure.
 */
import type { PlayProgram } from '../../adapt/program';
import type { FindConfig } from './config';
import { callFacts, playFacts, type Look, type MatrixCall } from './table';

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

/** How far apart two sets of results are. */
export function gapOf(mine: readonly number[], others: readonly number[]): Gap {
  const a = zero(), b = zero();
  for (const v of mine) add(a, v);
  for (const v of others) add(b, v);
  if (!a.n || !b.n) return { gap: 0, error: 1, tries: a.n };
  return { gap: a.s / a.n - b.s / b.n, error: Math.sqrt(spread(a) + spread(b)), tries: a.n };
}

export const holds = (p: Pattern, play: readonly string[], call: readonly string[]): boolean => p.play.every((f) => play.includes(f)) && p.call.every((f) => call.includes(f));

/** The patterns in the first look worth trying again, clearest first; and how many were weighed to find them. */
export function flagPatterns(looks: readonly Look[], cfg: FindConfig): { flags: Flag[]; weighed: number } {
  const factsOf = new Map<string, string[]>(), rows = looks.map((l) => {
    let f = factsOf.get(l.play.id);
    if (!f) factsOf.set(l.play.id, (f = playFacts(l.play)));
    return { facts: f, call: callFacts(l.call), v: l.epa, id: l.play.id };
  });
  // Every fact and pair of facts about a play, alone and with each fact about the call.
  const sets = new Map<string, { pattern: Pattern; at: number[]; plays: Set<string> }>(), byCall = new Map<string, Sum>();
  rows.forEach((r, i) => {
    const plays: string[][] = [];
    r.facts.forEach((a, x) => { plays.push([a]); for (const b of r.facts.slice(x + 1)) plays.push([a, b]); });
    for (const call of [[], ...r.call.map((c) => [c])]) {
      const ck = call.join(), all = byCall.get(ck) ?? zero();
      add(all, r.v); byCall.set(ck, all);
      for (const play of plays) {
        const k = `${play.join('&')}|${ck}`;
        let s = sets.get(k);
        if (!s) sets.set(k, (s = { pattern: { play, call }, at: [], plays: new Set() }));
        s.at.push(i); s.plays.add(r.id);
      }
    }
  });
  let weighed = 0;
  const found: (Flag & { at: number[] })[] = [];
  for (const { pattern, at, plays } of sets.values()) {
    const all = byCall.get(pattern.call.join())!;
    // As many snaps of other plays against the same calls, or there's nothing to stand out from.
    if (at.length < cfg.minTries || plays.size < cfg.minPlays || all.n - at.length < cfg.minTries) continue;
    weighed++;
    const mine = zero();
    for (const i of at) add(mine, rows[i]!.v);
    const rest: Sum = { n: all.n - mine.n, s: all.s - mine.s, q: all.q - mine.q };
    const gap = mine.s / mine.n - rest.s / rest.n, error = Math.sqrt(spread(mine) + spread(rest));
    if (gap >= cfg.flagGap && gap >= cfg.flagErrors * error) found.push({ pattern, gap, error, tries: mine.n, plays: [...plays].sort(), at });
  }
  const size = (f: Flag): number => f.pattern.play.length + f.pattern.call.length;
  found.sort((a, b) => b.gap / b.error - a.gap / a.error || size(a) - size(b) || (patternId(a.pattern) < patternId(b.pattern) ? -1 : 1));
  const kept: typeof found = [];
  for (const f of found) {
    if (kept.length >= cfg.most) break;
    const mine = new Set(f.at);
    if (kept.some((k) => k.at.filter((i) => mine.has(i)).length > cfg.overlap * Math.min(k.at.length, f.at.length))) continue;
    kept.push(f);
  }
  return { flags: kept.map(({ at: _, ...f }) => f), weighed };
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
