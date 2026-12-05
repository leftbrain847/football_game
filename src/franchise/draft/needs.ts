/**
 * Your team in the draft room: the roster by position with this draft's picks, and where it is short. The same
 * marks the AI boards price need by (`DraftConfig.need`): under the roster minimum, under the plan's target, set,
 * or deep. Pure.
 */
import { DEFAULT_ROSTER_CONFIG, type RosterConfig } from '../config';
import { POSITIONS, type Position } from '../positions';
import { overall } from '../player';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { DEFAULT_DRAFT_CONFIG, type DraftConfig } from './config';

export type NeedLevel = 'need' | 'thin' | 'set' | 'deep';

export const NEED_WORDS: Record<NeedLevel, string> = { need: 'Need', thin: 'Thin', set: 'Set', deep: 'Deep' };

export interface PositionNeed {
  position: Position;
  /** Active roster at the position, best first. */
  roster: PlayerId[];
  /** Taken in this draft, in pick order. */
  picks: PlayerId[];
  /** Roster plus picks. */
  count: number;
  min: number;
  target: number;
  level: NeedLevel;
}

/** `deep`: this many over the target. */
export const DEEP_OVER = 2;

/** The level for a count. */
export function needLevel(count: number, min: number, target: number): NeedLevel {
  return count < min ? 'need' : count < target ? 'thin' : count >= target + DEEP_OVER ? 'deep' : 'set';
}

/** Each position of `teamId`'s active roster with `picks` (this draft's, in order) added. */
export function teamNeeds(state: FranchiseState, teamId: TeamId, picks: readonly PlayerId[] = [], cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, roster: RosterConfig = DEFAULT_ROSTER_CONFIG): PositionNeed[] {
  const active = state.rosters[teamId]?.active ?? [];
  const taken = new Set(picks);
  return POSITIONS.map((position) => {
    const mine = active.filter((id) => !taken.has(id) && state.players[id]?.position === position)
      .sort((a, b) => overall(state.players[b]!) - overall(state.players[a]!) || (a < b ? -1 : 1));
    const drafted = picks.filter((id) => state.players[id]?.position === position);
    const count = mine.length + drafted.length, min = roster.positionMins[position] ?? 0, target = cfg.need.targets[position];
    return { position, roster: mine, picks: drafted, count, min, target, level: needLevel(count, min, target) };
  });
}

/** One line for the top of the sheet: "Need: QB, CB · Thin: S". "" when nothing is short. */
export function needsLine(needs: readonly PositionNeed[]): string {
  const of = (l: NeedLevel): string[] => needs.filter((n) => n.level === l).map((n) => n.position);
  const parts: [string, string[]][] = [[NEED_WORDS.need, of('need')], [NEED_WORDS.thin, of('thin')]];
  return parts.filter(([, l]) => l.length).map(([w, l]) => `${w}: ${l.join(', ')}`).join(' · ');
}
