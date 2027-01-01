/**
 * What a league keeps of the games its teams tried it out in (./trial.ts plays them), and how its staffs read them: the
 * games are film like any other, each snap by whose it was (./film.ts `teamTape`), and what the change did to each kind of
 * play is put right in what they remember from before it. Nothing here is about who was carrying the ball or how big he
 * was: what a change did to bodies is practiced on its own (../trait_practice.ts). Pure.
 */
import type { AdaptRates } from '../adapt/speed';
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
  // No steadier than snaps are in general: a few that came out alike say little.
  const mean = m[1] / m[0], d = mean - all[1] / all[0], spread = ([n, sum, sq]: Moved): number => Math.max(0, sq / n - (sum / n) ** 2), se2 = Math.max(spread(m), spread(all)) / (m[0] - 1);
  return d * d > se2 ? d * (1 - se2 / (d * d)) : 0;
}

/**
 * A staff's memory of its plays from before a change, each put at what its kind is worth since (EPA; the snaps stay).
 * Itself when nothing moved. Next to all plays, not outright: points are counted afresh in the game as it is now, and in
 * each game the average snap is worth about nothing. Each side at the rate it learns (../adapt/speed.ts): one that
 * doesn't keeps what it has.
 */
export function putRight(staff: TeamStaff, now: LearningNow, rates: AdaptRates): TeamStaff {
  const moved = now.oldRules && now.trial?.moved;
  if (!moved) return staff;
  const kinds = Object.fromEntries(Object.keys(moved).map((k) => [k, believed(moved[k], moved['all'])]));
  if (!Object.values(kinds).some((v) => v)) return staff;
  /** `<play>` or `<play>@<situation>`, in a call's film after its `<call>|`; one about a call alone stays. */
  const plays = (m: TeamStaff['beliefs'], calls: boolean, rate: number): TeamStaff['beliefs'] => Object.fromEntries(Object.entries(m).map(([k, [n, e]]) => {
    const bar = k.indexOf('|'), key = !calls ? k : bar < 0 ? '' : k.slice(bar + 1), at = key.indexOf('@'), kind = now.plays[at < 0 ? key : key.slice(0, at)]?.kind;
    return [k, [n, e + n * Math.min(1, rate) * ((kind && kinds[kind]) || 0)]];
  }));
  // One film of the calls serves both sides until they learn at different speeds: then the offense reads its own.
  const { offense, defense } = rates, callFilm = staff.callFilm ?? (offense !== defense ? staff.defense : undefined);
  return { ...staff, beliefs: plays(staff.beliefs, false, offense), defense: plays(staff.defense, true, defense), ...(callFilm ? { callFilm: plays(callFilm, true, offense) } : {}) };
}

/** A snap of a trial on film, in league snaps. */
export const TRIAL_WEIGHT = DEFAULT_TRIAL.weight;
