/** Roster's words and tunables: the sections, the sides, the scopes and the short headers for the grader's stats. */
import type { Position } from '../../franchise';
import type { PositionGroup, StatKey } from '../../../vendor/nfl_data/model/config.ts';

export type Section = 'players' | 'teams' | 'week' | 'office' | 'pays' | 'all_time';
export type StatsSide = 'stats' | 'ratings';
export type Scope = 'mine' | 'league' | 'free_agents' | 'draft';
export type AllTime = 'hall' | 'leaders' | 'seasons';

export const SECTIONS: readonly { id: Section; label: string }[] = [
  { id: 'players', label: 'Players' }, { id: 'teams', label: 'Teams' }, { id: 'week', label: 'This week' },
  { id: 'office', label: 'Front office' }, { id: 'pays', label: 'What pays' }, { id: 'all_time', label: 'All time' },
];
export const SIDES: readonly { id: StatsSide; label: string }[] = [{ id: 'stats', label: 'Stats' }, { id: 'ratings', label: 'Ratings' }];
export const SCOPES: readonly { id: Scope; label: string }[] = [
  { id: 'mine', label: 'My team' }, { id: 'league', label: 'Whole league' }, { id: 'free_agents', label: 'Free agents' }, { id: 'draft', label: 'Draft class' },
];
export const ALL_TIME: readonly { id: AllTime; label: string }[] = [
  { id: 'hall', label: 'Hall of fame' }, { id: 'leaders', label: 'Career leaders' }, { id: 'seasons', label: 'Seasons and staffs' },
];

export const ROSTER_WORDS = {
  title: 'Roster',
  noGames: 'No games yet. Stats fill in after week 1.',
  gone: 'That season’s plays are gone',
  goneWhy: 'The device’s plays budget made room for newer seasons.',
  building: 'Reading every snap of the season.',
  failed: 'Roster could not read this season',
  noWeek: 'No games this week',
  seePlayers: 'See its players',
};

/** The franchise positions the grader ranks (linemen are graded by team; kickers not at all: they have `KICK_COLUMNS`). */
export const GROUP_OF: Partial<Record<Position, PositionGroup>> = {
  QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', DE: 'EDGE', DT: 'IDL', LB: 'LB', CB: 'CB', S: 'S',
};

/** The kicking columns: anyone who kicks has them, and picking kickers or punters shows theirs (`KICK_VIEW`, the first is the opening sort). */
export const KICK_COLUMNS = {
  fg: { label: 'Field goals made', short: 'FG', decimals: 0 }, fga: { label: 'Field goals tried', short: 'FGA', decimals: 0 },
  fg_pct: { label: 'Field goal percentage', short: 'FG%', decimals: 1 }, fg_long: { label: 'Longest field goal', short: 'FGLg', decimals: 0 },
  xp: { label: 'Extra points made', short: 'XP', decimals: 0 }, xpa: { label: 'Extra points tried', short: 'XPA', decimals: 0 },
  punts: { label: 'Punts', short: 'Punt', decimals: 0 }, punt_avg: { label: 'Yards a punt', short: 'PuAv', decimals: 1 }, punt_long: { label: 'Longest punt', short: 'PuLg', decimals: 0 },
} as const;
export type KickColumn = keyof typeof KICK_COLUMNS;
export const KICK_VIEW: Partial<Record<Position, readonly KickColumn[]>> = { K: ['fg', 'fga', 'fg_pct', 'fg_long', 'xp', 'xpa'], P: ['punts', 'punt_avg', 'punt_long'] };

/** With no position picked: the game-log columns (by title) and production stats shown. */
export const OVERVIEW = {
  log: ['Passing yards', 'Passing touchdowns', 'Rushing yards', 'Receptions', 'Receiving yards', 'Tackles, solo and assisted', 'Sacks', 'Interceptions'],
  stats: ['epaPerDropback', 'rushEpaPerCarry', 'epaPerTarget', 'sacksPer100', 'yardsPerTargetAllowed'] as StatKey[],
};

/** Game-log headers that would read alike once every position shares a table (by title). */
export const LOG_SHORT: Record<string, string> = { 'Passing yards': 'PaYd', 'Passing touchdowns': 'PaTD', 'Interceptions thrown': 'IntT' };

/** Headers short enough for a phone column (the full name is the column's title). */
export const STAT_SHORT: Record<StatKey, string> = {
  epaPerDropback: 'EPA/DB', successRate: 'Succ%', cpoe: 'CPOE', sackRate: 'Sk%', pressureToSack: 'P2S%', rushEpaPerCarry: 'EPA/C',
  rushSuccessRate: 'RSucc', ryoePerCarry: 'RYOE', yacPerCarry: 'YCo/C', brokenTacklesPerCarry: 'BT/C', epaPerTarget: 'EPA/T',
  targetShare: 'Tgt%', separation: 'Sep', yacOverExpected: 'YACOE', dropRate: 'Drop%', pressuresPer100: 'Pr100', sacksPer100: 'Sk100',
  tflPer100: 'TFL100', bigPlaysPer100: 'Big100', tacklesPer100: 'Tk100', missedTackleRate: 'Miss%', yardsPerTargetAllowed: 'Y/Tgt',
  ratingAllowed: 'Rtg', completionAllowed: 'Cmp%A', ballsPlayedPerTarget: 'Ball/T',
};

export const ROSTER_UI = { hallPage: 40, leadersShown: 5, leaderStats: 13, skeletonLines: 6 };
