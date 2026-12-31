/**
 * A staff's new plays, practiced honestly (lane NP): in place of the whole of classic's inventing for one staff's
 * summer. It may write to `lore`, `names` and `report`, and gives back the staff and its book. Null: classic's way.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import type { FranchiseState, TeamId } from '../../franchise/types';
import type { AdaptConfig, OffseasonReport, PlayLore, PracticeMemo, PracticePrep } from '../adapt/learn';
import type { EpModel } from '../adapt/epa';
import type { BookEntry, TeamStaff } from '../adapt/staff';
import type { GameSimConfig } from '../config';
import type { Tape } from '../match';
import type { LearningNow } from './state';

export interface InventInput {
  state: FranchiseState; team: TeamId; year: number; seed: number;
  /** The staff with this season's film studied, and its book with this summer's copies in. */
  staff: TeamStaff; book: BookEntry[];
  tape: Tape; ep: EpModel; rules: DeepPartial<GameConfig>; game: GameSimConfig; cfg: AdaptConfig;
  /** The game the plays are for (the league's rules merged in). */
  base: GameConfig;
  /** Ideas this staff tries (its curiosity, the league's speed, a changed rulebook). 0: none. */
  ideas: number;
  /** The rulebook changed since the staffs last studied. */
  changed: boolean;
  /** What a play is worth on this staff's film. */
  score: (pid: string) => number;
  /** The team's practice field, built once. */
  prep: () => PracticePrep;
  /** Practice already worked out by other threads (`practiceAhead`), and where to leave what is worked out here. */
  memo?: PracticeMemo;
  lore: Record<string, PlayLore>; names: Set<string>; report: OffseasonReport;
}

export function inventNew(_now: LearningNow, _in: InventInput): { staff: TeamStaff; book: BookEntry[] } | null {
  return null;
}
