/**
 * How a staff acts on what it knows when it picks a call: its defense's, and with `offense` on its offense's plays (lane NX, docs/decisions/matchup_matrix.md "How hard a defense
 * acts on it"). Classic leans toward the call its film likes, but gently, and lets a few dozen snaps in one down and
 * distance outvote everything else it knows about a call. Here it leans harder, and a situation has to show itself over
 * many more snaps. What it knows is unchanged. Called for every defensive call: keep it cheap. Pure.
 */
import type { AdaptiveConfig, Chooser } from '../adapt/choose';
import type { TeamStaff } from '../adapt/staff';

export interface WeighConfig {
  /** Times classic's pull toward the better call (`AdaptiveConfig.perEpa`). */
  pull: number;
  /** Most the film takes off a call (`AdaptiveConfig.maxShift`; classic 6): with a harder pull, room for a bad call to be dropped. */
  maxShift: number;
  /** Snaps of a call in one situation before they count as much as all its other film (classic 20, `sitPriorSnaps`). */
  sitSnaps: number;
  /** Offenses weigh their plays this way too. Off until J says: it wins them games, and gives back about half of what it takes off scoring. */
  offense: boolean;
}

/**
 * `sitSnaps`: old film of a call in a situation against the next season's (16 seasons of two leagues): at 20 snaps it told
 * less than leaving the situation out, at 150 to 400 a little more. `pull`: against the plays one aged league ran most,
 * each tried 120 times against every call, staffs allowed least at 3 (of 1, 2, 3, 6 and 12).
 */
export const DEFAULT_WEIGH: WeighConfig = { pull: 3, maxShift: 12, sitSnaps: 200, offense: false };

export interface Weighing { who: Chooser; a: AdaptiveConfig; sitSnaps: number }

/** The chooser for a staff's calls (`side`: which of its calls): classic's own unless the league learns by the new system with this part on. */
export function weighing(staff: Pick<TeamStaff, 'learning'>, who: Chooser, a: AdaptiveConfig, side: 'offense' | 'defense' = 'defense', cfg: WeighConfig = DEFAULT_WEIGH): Weighing {
  if (!staff.learning?.config.weigh.enabled || (side === 'offense' && !cfg.offense)) return { who, a, sitSnaps: a.sitPriorSnaps };
  return { who: { ...who, trust: who.trust * cfg.pull }, a: { ...a, maxShift: cfg.maxShift }, sitSnaps: cfg.sitSnaps };
}
