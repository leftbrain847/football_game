/**
 * What a thin matchup starts from (lane ND). Classic pulls a call's film against a play toward the call's average
 * against every play, so a play seen three times is defended like the average play. Here it is pulled toward:
 *
 *   what the play makes, whatever is called at it
 *   + what the call does to plays (every play; then this kind of play; then this kind from the same backs, ends and receivers)
 *
 * What a call does is measured over each play's own average, so a call that happened to meet the good plays isn't
 * blamed for them, and a good play doesn't make the calls tried on it look worse than the ones nobody has tried. Each
 * step is pulled toward the one before it, and a play's own film is left out of what it borrows from its kind.
 *
 * Only the defense's own film is read, so a staff borrows nothing it hasn't seen. Pure; a game keeps the sums
 * (`BorrowMemo`, in its `CounterMemo`), since the film under them doesn't change while it is played.
 */
import { shrink, type Belief } from '../adapt/choose';
import type { LearningNow } from './state';

/** Snaps at which each step counts as much as the one it is pulled toward. */
export interface BorrowConfig {
  /** What the play makes, toward what every play makes. */
  playSnaps: number;
  /** What the call does to every play, toward nothing. */
  callSnaps: number;
  /** To its kind, toward that. */
  kindSnaps: number;
  /** To its kind from the same men, toward that. */
  menSnaps: number;
}
/** Set on two aged leagues and scored on two others (docs/decisions/what_defenses_see.md). */
export const DEFAULT_BORROW: BorrowConfig = { playSnaps: 20, callSnaps: 60, kindSnaps: 120, menSnaps: 120 };

/** A defense's film, added up the ways a matchup borrows from it. */
export interface BorrowMemo {
  /** Every snap's average, and what each play makes. */
  all: number; plays: Map<string, number>;
  /** What each call allowed over the plays' own averages: `<call>`, `<call>|<kind>`, `<call>|<kind>|<men>`. */
  over: Map<string, Belief>;
}

export function borrowMemo(now: Pick<LearningNow, 'plays'>, defense: Readonly<Record<string, Belief>>, cfg: BorrowConfig = DEFAULT_BORROW): BorrowMemo {
  const rows: [call: string, pid: string, film: Readonly<Belief>][] = [], sums = new Map<string, Belief>(), all: Belief = [0, 0], over = new Map<string, Belief>();
  const put = (m: Map<string, Belief>, k: string, n: number, epa: number): void => { const c = m.get(k); if (c) { c[0] += n; c[1] += epa; } else m.set(k, [n, epa]); };
  for (const [k, v] of Object.entries(defense)) {
    const bar = k.indexOf('|');
    if (bar < 0) continue;
    const pid = k.slice(bar + 1);
    rows.push([k.slice(0, bar), pid, v]);
    put(sums, pid, v[0], v[1]); all[0] += v[0]; all[1] += v[1];
  }
  const level = all[0] > 0 ? all[1] / all[0] : 0, plays = new Map([...sums].map(([p, b]) => [p, shrink(b, level, cfg.playSnaps)]));
  for (const [call, pid, v] of rows) {
    const epa = v[1] - v[0] * plays.get(pid)!, f = now.plays[pid];
    put(over, call, v[0], epa);
    if (f) { put(over, `${call}|${f.kind}`, v[0], epa); put(over, `${call}|${f.kind}|${f.group}`, v[0], epa); }
  }
  return { all: level, plays, over };
}

/** What the play makes plus what the call does to every play: a matchup before anything about the two together. `does`: what the call is taken to do before any film of it (./matchup.ts). */
export const usualOf = (memo: BorrowMemo, call: string, pid: string, cfg: BorrowConfig = DEFAULT_BORROW, does = 0): number => (memo.plays.get(pid) ?? memo.all) + shrink(memo.over.get(call), does, cfg.callSnaps);

/** EPA a snap `call` is taken to allow `pid` before its own film is added. Called for every call and play once a game: keep it cheap. */
export function borrowed(now: Pick<LearningNow, 'plays'>, defense: Readonly<Record<string, Belief>>, call: string, pid: string, memo: BorrowMemo, cfg: BorrowConfig = DEFAULT_BORROW, does = 0): number {
  const level = memo.plays.get(pid) ?? memo.all, f = now.plays[pid], usual = usualOf(memo, call, pid, cfg, does);
  if (!f) return usual;
  const film = defense[`${call}|${pid}`], n = film?.[0] ?? 0, epa = film ? film[1] - n * level : 0, kind = `${call}|${f.kind}`;
  const others = (k: string): Belief => { const b = memo.over.get(k); return b ? [Math.max(0, b[0] - n), b[1] - epa] : [0, 0]; };
  return level + shrink(others(`${kind}|${f.group}`), shrink(others(kind), usual - level, cfg.kindSnaps), cfg.menSnaps);
}
