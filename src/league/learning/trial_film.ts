/**
 * What a league keeps of the games its teams tried it out in (./trial.ts plays them), and how its staffs read them: the
 * games are film like any other, each snap by whose it was (./film.ts `teamTape`), and what the change did to each kind of
 * play is put right in what they remember from before it. Nothing here is about who was carrying the ball or how big he
 * was: what a change did to bodies is practiced on its own (../trait_practice.ts). Pure.
 */
import type { TeamStaff } from '../adapt/staff';
import { DEFAULT_TRIAL } from './trial_config';
import type { OwnTape } from './film';
import type { LearningNow } from './state';

/** Snaps played again as the game was before the change, and what the change was worth to the offense in them: how many, their sum and the sum of their squares (EPA). */
export type Moved = [n: number, sum: number, sq: number];

export interface TrialMemory {
  v: 1;
  /** The rulebook it was played under (`AdaptState.rulesKey`'s form), and the season it was for. */
  rules: string;
  year: number;
  /** Each position's average man then, [pounds, inches]. */
  bodies: Record<string, [number, number]>;
  /** Games played: 0 when the league had film enough of itself and only its men were noted. */
  games: number;
  /** What the change did to each kind of play, and (`all`) to every snap; absent: nothing had changed. */
  moved?: Record<string, Moved>;
  /** The games' film, until the summer after has studied it. */
  film?: OwnTape;
}

/** A trial as its season's staffs carry it. */
export type TrialNow = Required<Pick<TrialMemory, 'film'>> & Pick<TrialMemory, 'moved'>;

/** The trial this season's staffs have to study: this year's, until the summer has. */
export const trialNow = (t: TrialMemory | undefined, year: number | undefined): TrialNow | undefined =>
  t?.film && t.year === year ? { film: t.film, ...(t.moved ? { moved: t.moved } : {}) } : undefined;

/** A trial once its games are in the staffs' own film. */
export const trialStudied = ({ film: _f, ...t }: TrialMemory): TrialMemory => t;

/** What a change did to a kind of play next to all of them, as far as the snaps behind it can be believed: nothing until it stands clear of its own error, nearly all of it far past that. */
export function believed(m: Moved | undefined, all: Moved | undefined): number {
  if (!m || m[0] < 2 || !all?.[0]) return 0;
  const mean = m[1] / m[0], d = mean - all[1] / all[0], se2 = Math.max(0, m[2] / m[0] - mean * mean) / (m[0] - 1);
  return d === 0 ? 0 : d * Math.max(0, 1 - se2 / (d * d));
}

/**
 * A staff's memory of its plays from before a change, each put at what its kind is worth since (EPA; the snaps stay).
 * Itself when nothing moved. Next to all plays, not outright: points are counted afresh in the game as it is now, and in
 * each game the average snap is worth about nothing.
 */
export function putRight(staff: TeamStaff, now: LearningNow): TeamStaff {
  const moved = now.oldRules && now.trial?.moved;
  if (!moved) return staff;
  const kinds = Object.fromEntries(Object.keys(moved).map((k) => [k, believed(moved[k], moved['all'])]));
  if (!Object.values(kinds).some((v) => v)) return staff;
  /** `<play>` or `<play>@<situation>`, in a call's film after its `<call>|`; one about a call alone stays. */
  const plays = (m: TeamStaff['beliefs'], calls: boolean): TeamStaff['beliefs'] => Object.fromEntries(Object.entries(m).map(([k, [n, e]]) => {
    const bar = k.indexOf('|'), key = !calls ? k : bar < 0 ? '' : k.slice(bar + 1), at = key.indexOf('@'), kind = now.plays[at < 0 ? key : key.slice(0, at)]?.kind;
    return [k, [n, e + n * ((kind && kinds[kind]) || 0)]];
  }));
  return { ...staff, beliefs: plays(staff.beliefs, false), defense: plays(staff.defense, true), ...(staff.callFilm ? { callFilm: plays(staff.callFilm, true) } : {}) };
}

/** A snap of a trial on film, in league snaps. */
export const TRIAL_WEIGHT = DEFAULT_TRIAL.weight;
