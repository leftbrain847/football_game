/**
 * The package's data in the game: every setting the adapter (adapter.ts) and the fitted models (models.ts) read. The league is
 * the game's own (fictional teams, simulated players); nothing here names a real league, team or person.
 */
import type { Position } from '../../franchise/positions';
import { DEFAULT_ROLE_CONFIG, type RoleConfig } from '../production/config';

export interface NflDataConfig {
  /** The franchise position as the package's roster `depth` (its DEPTH_TO_GROUP and line keys). */
  depthOf: Record<Position, string>;
  /** Positions on offense (snaps count as offensive snaps). */
  offense: readonly Position[];
  /**
   * Positions are the role played, not the listed one (src/league/production): a game log's kind and position, snap
   * counts and personnel by the chart's position on the side he played; a roster's and the moves' position by today's
   * chart slot; the draft by the listed position. What fills in where the chart doesn't name him.
   */
  roles: RoleConfig;
  /** Game log kind by position played (GAME_LOG.columns keys); others have no game log. */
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
  /** The game log: each of the package's GAME_LOG columns (by its title) as the sum of these box score keys. */
  gameLog: Record<'QB' | 'SKILL' | 'DEF', Record<string, string[]>>;
  /** When the league drafts, for the package's calendar: month-day (MM-DD) and how many days it runs. */
  draft: { monthDay: string; days: number };
}

export const NFL_DATA_CONFIG: NflDataConfig = {
  depthOf: { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', OT: 'T', OG: 'G', C: 'C', DE: 'DE', DT: 'DT', LB: 'LB', CB: 'CB', S: 'S', K: 'K', P: 'P' },
  offense: ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'C'],
  roles: DEFAULT_ROLE_CONFIG,
  logKind: { QB: 'QB', RB: 'SKILL', WR: 'SKILL', TE: 'SKILL', DE: 'DEF', DT: 'DEF', LB: 'DEF', CB: 'DEF', S: 'DEF' },
  calendar: { month: 9, day: 10 },
  garbage: { low: 0.05, high: 0.95 },
  reserveWeeks: 4,
  depthGroups: { offense: '3WR 1TE', defense: 'Base 4-3 D' },
  labels: { league: 'league', ruleOwner: 'a league' },
  gameLog: {
    QB: {
      'Completions': ['completions'], 'Pass attempts': ['attempts'], 'Passing yards': ['passing_yards'], 'Passing touchdowns': ['passing_tds'],
      'Interceptions thrown': ['passing_interceptions'], 'Sacks taken': ['sacks_suffered'], 'Carries': ['carries'], 'Rushing yards': ['rushing_yards'],
      'Rushing touchdowns': ['rushing_tds'], 'Expected points added, passing plus rushing': ['passing_epa', 'rushing_epa'], 'Fantasy points (PPR scoring)': ['fantasy_points_ppr'],
    },
    SKILL: {
      'Carries': ['carries'], 'Rushing yards': ['rushing_yards'], 'Rushing touchdowns': ['rushing_tds'], 'Targets': ['targets'], 'Receptions': ['receptions'],
      'Receiving yards': ['receiving_yards'], 'Receiving touchdowns': ['receiving_tds'], 'Expected points added, rushing plus receiving': ['rushing_epa', 'receiving_epa'],
      'Fantasy points (PPR scoring)': ['fantasy_points_ppr'],
    },
    DEF: {
      'Tackles, solo and assisted': ['def_tackles_solo', 'def_tackles_with_assist', 'def_tackle_assists'], 'Tackles for loss': ['def_tackles_for_loss'], 'Sacks': ['def_sacks'],
      'Quarterback hits': ['def_qb_hits'], 'Interceptions': ['def_interceptions'], 'Passes defended': ['def_pass_defended'], 'Forced fumbles': ['def_fumbles_forced'],
    },
  },
  draft: { monthDay: '04-24', days: 3 },
};
