/**
 * NFL Data in the game: every setting the adapter (adapter.ts) and the fitted models (models.ts) read. The league is
 * the game's own (fictional teams, simulated players); nothing here names a real league, team or person.
 */
import type { Position } from '../../franchise/positions';

export interface NflDataConfig {
  /** The franchise position as the package's roster `depth` (its DEPTH_TO_GROUP and line keys). */
  depthOf: Record<Position, string>;
  /** Positions on offense (snaps count as offensive snaps). */
  offense: readonly Position[];
  /** Game log kind by position (GAME_LOG.columns keys); others have no game log. */
  logKind: Partial<Record<Position, 'QB' | 'SKILL' | 'DEF'>>;
  /** The sim has weeks, not dates: week 1's games are on this day (month 1–12, day), each later week 7 days on. */
  calendar: { month: number; day: number };
  /** A play is in garbage time when the offense's win probability before it is outside [low, high]: left out of team grades. */
  garbage: { low: number; high: number };
  /** An injury this many weeks or longer puts him on reserve in the roster history (the Moves tab). */
  reserveWeeks: number;
  /** Depth chart groups (the package's DEPTH.groups) and each depth slot's place: [group, chart position]. */
  depthGroups: { offense: string; defense: string };
  /** Who the game's league is to the views (SourceLabels). */
  labels: { league: string; ruleOwner: string };
}

export const NFL_DATA_CONFIG: NflDataConfig = {
  depthOf: { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', OT: 'T', OG: 'G', C: 'C', DE: 'DE', DT: 'DT', LB: 'LB', CB: 'CB', S: 'S', K: 'K', P: 'P' },
  offense: ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'C'],
  logKind: { QB: 'QB', RB: 'SKILL', WR: 'SKILL', TE: 'SKILL', DE: 'DEF', DT: 'DEF', LB: 'DEF', CB: 'DEF', S: 'DEF' },
  calendar: { month: 9, day: 10 },
  garbage: { low: 0.05, high: 0.95 },
  reserveWeeks: 4,
  depthGroups: { offense: '3WR 1TE', defense: 'Base 4-3 D' },
  labels: { league: 'league', ruleOwner: 'a league' },
};
