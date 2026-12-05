/**
 * Your team in the draft room: the roster by position with this draft's picks, and where it is short. Two kinds of
 * short: too few bodies (the marks the AI boards price need by, `DraftConfig.need`: under the roster minimum, under
 * the plan's target) and starters weaker than most of the league's (their mean overall ranked against every team's
 * at the position, starters per position as the trade model counts them). Pure.
 */
import { DEFAULT_ROSTER_CONFIG, type RosterConfig } from '../config';
import { POSITIONS, type Position } from '../positions';
import { overall } from '../player';
import { DEFAULT_TRADE_CONFIG } from '../trade/config';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { DEFAULT_DRAFT_CONFIG, type DraftConfig } from './config';

export type NeedLevel = 'need' | 'thin' | 'weak' | 'set' | 'deep';

export const NEED_WORDS: Record<NeedLevel, string> = { need: 'Need', thin: 'Thin', weak: 'Weak', set: 'Set', deep: 'Deep' };

/** Needs settings. */
export const NEEDS_CONFIG = {
  /** `deep`: this many over the target. */
  deepOver: 2,
  /** `weak`: starters ranked in the bottom this share of the league at the position. */
  weakShare: 0.25,
  /** Starters per position (the trade model's count). */
  starters: DEFAULT_TRADE_CONFIG.player.starters as Record<Position, number>,
};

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
  /** The roster's starters' mean overall (picks not counted: rookies are known only as ranges), NaN with nobody there. */
  starters: number;
  /** Its rank among the league's teams at the position (1 = best), and how many teams. */
  rank: number;
  teams: number;
  level: NeedLevel;
}

/** The level for a count and a starters' rank. */
export function needLevel(count: number, min: number, target: number, rank = 1, teams = 1, cfg: Pick<typeof NEEDS_CONFIG, 'deepOver' | 'weakShare'> = NEEDS_CONFIG): NeedLevel {
  if (count < min) return 'need';
  if (count < target) return 'thin';
  if (teams > 1 && rank > teams * (1 - cfg.weakShare)) return 'weak';
  return count >= target + cfg.deepOver ? 'deep' : 'set';
}

/** Mean overall of a team's best `n` active players at a position (NaN with nobody there). */
function startersOf(state: FranchiseState, ids: readonly PlayerId[], pos: Position, n: number): number {
  const o = ids.map((id) => state.players[id]).filter((p) => p?.position === pos).map((p) => overall(p!)).sort((a, b) => b - a).slice(0, Math.max(1, n));
  return o.length ? o.reduce((a, b) => a + b, 0) / o.length : NaN;
}

/** Each position of `teamId`'s active roster with `picks` (this draft's, in order) added. */
export function teamNeeds(state: FranchiseState, teamId: TeamId, picks: readonly PlayerId[] = [], cfg: DraftConfig = DEFAULT_DRAFT_CONFIG, roster: RosterConfig = DEFAULT_ROSTER_CONFIG, ncfg: typeof NEEDS_CONFIG = NEEDS_CONFIG): PositionNeed[] {
  const active = state.rosters[teamId]?.active ?? [];
  const taken = new Set(picks);
  const others = Object.values(state.rosters).filter((r) => r.teamId !== teamId);
  return POSITIONS.map((position) => {
    const mine = active.filter((id) => !taken.has(id) && state.players[id]?.position === position)
      .sort((a, b) => overall(state.players[b]!) - overall(state.players[a]!) || (a < b ? -1 : 1));
    const drafted = picks.filter((id) => state.players[id]?.position === position);
    const count = mine.length + drafted.length, min = roster.positionMins[position] ?? 0, target = cfg.need.targets[position];
    const n = ncfg.starters[position] ?? 1, starters = startersOf(state, mine, position, n);
    const theirs = others.map((r) => startersOf(state, r.active, position, n));
    const rank = Number.isNaN(starters) ? theirs.length + 1 : 1 + theirs.filter((v) => !Number.isNaN(v) && v > starters).length;
    const teams = theirs.length + 1;
    return { position, roster: mine, picks: drafted, count, min, target, starters, rank, teams, level: needLevel(count, min, target, rank, teams, ncfg) };
  });
}

/** One line for the top of the sheet: "Need: QB, CB · Thin: S · Weak: OT". "" when nothing is short. */
export function needsLine(needs: readonly PositionNeed[]): string {
  const of = (l: NeedLevel): string[] => needs.filter((n) => n.level === l).map((n) => n.position);
  const parts: [string, string[]][] = (['need', 'thin', 'weak'] as const).map((l) => [NEED_WORDS[l], of(l)]);
  return parts.filter(([, l]) => l.length).map(([w, l]) => `${w}: ${l.join(', ')}`).join(' · ');
}

/** "3rd of 32". */
export function rankText(rank: number, teams: number): string {
  const s = rank % 100 >= 11 && rank % 100 <= 13 ? 'th' : rank % 10 === 1 ? 'st' : rank % 10 === 2 ? 'nd' : rank % 10 === 3 ? 'rd' : 'th';
  return `${rank}${s} of ${teams}`;
}
