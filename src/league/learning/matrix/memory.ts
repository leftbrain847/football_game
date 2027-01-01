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
  /** The same for a play drawn up since, by its kind and the men it sends out (`sortOf`): what its sort of play is worth. */
  sorts: Record<string, number[]>;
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

/** `mean`: what the call allows on this staff's film. */
export function matrixValue(now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>, call: string, pid: string, mean: number): number | null {
  const m = now.matrix?.table, facts = now.plays[pid], v = (m?.plays[pid] ?? (facts && m?.sorts[sortOf(facts)]))?.[m!.calls.indexOf(call)];
  return v === undefined || !mayRead(now, staff, pid) ? null : mean + v;
}

/** What a call allows before this staff's own film of it: `pooled`, what every call allows on its film. Null: nothing to go by. */
export function matrixLevel(now: LearningNow, call: string, pooled: number): number | null {
  const m = now.matrix?.table, v = m?.levels?.[m.calls.indexOf(call)];
  return v === undefined ? null : pooled + v;
}

/** What a play is worth to the staff that runs it, before its own film: `mean`, what its book averages. Null: nothing to go by. */
export function matrixGain(now: LearningNow, pid: string, mean: number): number | null {
  const v = now.matrix?.table?.gains?.[pid];
  return v === undefined ? null : mean + v;
}

/** What held up on fresh snaps about plays this staff knows: at least one of them, or there is nothing it could do with it. */
export const findingsFor = (now: LearningNow, staff: Pick<TeamStaff, 'book' | 'beliefs'>): Finding[] =>
  (now.config.matrix.enabled ? now.matrix?.table?.findings ?? [] : []).filter((f) => f.real && f.plays.some((pid) => mayRead(now, staff, pid)));
