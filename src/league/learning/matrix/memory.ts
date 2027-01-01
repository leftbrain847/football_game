/**
 * What the matrix leaves for a season's staffs, and how they read it (../matrix.ts works it out). Every defensive call of
 * every game asks here, by way of ../matchup.ts, so this file loads nothing: the staff's own file is on that path.
 */
import type { TeamStaff } from '../../adapt/staff';
import type { LearningNow, PlayFacts } from '../state';
import type { Finding } from './run';

/** What the tries keep for a season's staffs: plain data (it is saved, and sent to workers with every game). No `table`: nothing tried yet. */
export interface MatrixMemory { v: 1; table?: MatrixTable }

export interface MatrixTable {
  /** The rulebook it was tried under (`AdaptState.rulesKey`'s form): under another game it says nothing (`matrixNow`). */
  rules: string;
  year: number;
  /**
   * EPA a snap each call (`callKey`) allows each play, less what it allows the league's plays as often as they are run:
   * rows by play, in `calls`' order. Over the call's own average, so it sits on any film's scale.
   */
  calls: string[];
  plays: Record<string, number[]>;
  /** What each call allows the league's plays, as often as they are run, over what the calls staffs make allow. */
  levels?: number[];
  /** How often staffs make each call: shares, in `calls`' order. */
  used?: number[];
  /** Each play's share of the league's snaps: what `levels` and the rows are averaged by. */
  ran?: Record<string, number>;
  /** The same for a play drawn up since, by its kind and the men it sends out (`sortOf`): what its sort of play is worth. */
  sorts?: Record<string, number[]>;
  /** What each play gains over the league's, against the calls as often as staffs make them. Absent: offenses don't go by the tries. */
  gains?: Record<string, number>;
  findings: Finding[];
  /** What the tries were made under: snaps this summer, the pairs of teams, how well plays were run and known. */
  made: { snaps: number; weighed: number; lineups: string; mastery: number; familiarity: number };
}

/** Does a staff know this play: it runs it, has film of it, or it is in the book everybody starts with? */
export const mayRead = (now: Pick<LearningNow, 'config'>, staff: Pick<TeamStaff, 'book' | 'beliefs'>, pid: string): boolean =>
  now.config.everything || pid.startsWith('base.') || (staff.beliefs[pid]?.[0] ?? 0) > 0 || staff.book.some((e) => e.program.id === pid);

/** A play's sort: its kind and its backs, tight ends and receivers. */
export const sortOf = (f: PlayFacts): string => `${f.kind}|${f.group}`;

/** What the plays a staff knows move each call by, kept while its film, its book and the table stand (a game, a summer's study). */
const lists = new WeakMap<object, { m: MatrixTable; book: TeamStaff['book']; by: number[]; usual: number }>();

/**
 * How each call does against the plays this staff knows, over how it does against all the league's: a staff averages over
 * what it has met, so a play it has never seen tells it nothing, not even about a call. `usual`: the same for its calls
 * together, which its own average (`pooled`) already has in it.
 */
function metOnly(now: LearningNow, m: MatrixTable, staff: Pick<TeamStaff, 'book' | 'beliefs'>): { by: readonly number[]; usual: number } | null {
  if (!m.ran || now.config.everything) return null;
  const was = lists.get(staff.beliefs);
  if (was && was.m === m && was.book === staff.book) return was;
  const met = Object.entries(m.ran).filter(([pid, share]) => share > 0 && m.plays[pid] && mayRead(now, staff, pid)), all = met.reduce((a, [, share]) => a + share, 0);
  const by = m.calls.map((_, k) => (all > 0 ? met.reduce((a, [pid, share]) => a + share * m.plays[pid]![k]!, 0) / all : 0)), out = { m, book: staff.book, by, usual: by.reduce((a, v, k) => a + v * (m.used?.[k] ?? 0), 0) };
  lists.set(staff.beliefs, out);
  return out;
}

/** A play's row, or its sort's. Undefined: this staff has nothing to go by. */
function rowOf(now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>, pid: string): readonly number[] | undefined {
  const m = now.matrix?.table, facts = now.plays[pid];
  return m && mayRead(now, staff, pid) ? m.plays[pid] ?? (facts && m.sorts?.[sortOf(facts)]) : undefined;
}

/** What a call allows a play. `mean`: what the call allows on this staff's film. Null: nothing to go by. */
export function matrixValue(now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>, call: string, pid: string, mean: number): number | null {
  if ((globalThis as never as { BLIND?: Set<string> }).BLIND?.has((staff as TeamStaff).teamId)) return null;
  const m = now.matrix?.table, k = m ? m.calls.indexOf(call) : -1, v = rowOf(now, staff, pid)?.[k];
  return v === undefined ? null : mean + v - (metOnly(now, m!, staff)?.by[k] ?? 0);
}

/** How much better or worse a call does against a play than it does against others, the play's own worth left out. Null: nothing to go by. */
export function matrixEdge(now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>, call: string, pid: string): number | null {
  const m = now.matrix?.table, k = m ? m.calls.indexOf(call) : -1, row = rowOf(now, staff, pid), v = row?.[k];
  if (v === undefined) return null;
  const met = metOnly(now, m!, staff), own = m!.used ? row!.reduce((a, x, i) => a + x * m!.used![i]!, 0) : 0;
  return v - own - (met ? met.by[k]! - met.usual : 0);
}

/** What a call allows before this staff's own film of it: `pooled`, what every call allows on its film. Null: nothing to go by. */
export function matrixLevel(now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>, call: string, pooled: number): number | null {
  if ((globalThis as never as { BLIND?: Set<string> }).BLIND?.has((staff as TeamStaff).teamId)) return null;
  const m = now.matrix?.table, k = m ? m.calls.indexOf(call) : -1, v = m?.levels?.[k];
  if (v === undefined) return null;
  const met = metOnly(now, m!, staff);
  return pooled + v + (met ? met.by[k]! - met.usual : 0);
}

/** What a play is worth to the staff that runs it, before its own film: `mean`, what its book averages. Null: nothing to go by. */
export function matrixGain(now: LearningNow, pid: string, mean: number): number | null {
  const v = now.matrix?.table?.gains?.[pid];
  return v === undefined ? null : mean + v;
}

/** What held up on fresh snaps about plays this staff knows: at least one of them, or there is nothing it could do with it. */
export const findingsFor = (now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>): Finding[] =>
  (now.config.matrix.enabled ? now.matrix?.table?.findings ?? [] : []).filter((f) => f.real && f.plays.some((pid) => mayRead(now, staff, pid)));
