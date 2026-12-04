/**
 * Play of the week: the scrimmage snap of a week that added the most expected points, from the play log (full rows)
 * or, once a season's rows have been evicted, from its season index (same rows, same order: the same pick). Ties go
 * to the earlier row, so the pick never depends on anything but the record. Kicks and tries don't count. Pure.
 */
import { COL, PLAY_KINDS, type Warehouse } from './playlog';
import { PLAYOFF_WEEK } from './season';
import type { Dictionary, SeasonIndex } from './warehouse/season_index';

export const PLAY_OF_WEEK = {
  /** The row kind that counts (`PLAY_KINDS`): scrimmage snaps only. */
  kind: PLAY_KINDS.indexOf('scrimmage'),
};

export interface WeekPlay {
  season: number;
  week: number;
  /** The row in the season's log (or the week's part, for a year in progress). */
  row: number;
  /** Expected points added, hundredths. */
  epa: number;
  yards: number;
  offense: string;
  defense: string;
  /** The ball carrier's player id (null: none, or only the index was left). */
  carrier: string | null;
}

/** The weeks a log has games in, ascending. */
export const weeksOf = (wh: Warehouse): number[] => [...new Set(wh.games.map((g) => g.week).filter((w): w is number => typeof w === 'number'))].sort((a, b) => a - b);

/** The carrier's player id on a row (offense slots 0–10, defense 11–21: a return). */
export function carrierOf(wh: Warehouse, row: number): string | null {
  const r = wh.plays[row];
  if (!r) return null;
  const c = r[COL.carrier]!;
  if (c < 0) return null;
  const unit = wh.units[r[c < 11 ? COL.unitO : COL.unitD]!];
  const k = unit?.[c < 11 ? c : c - 11] ?? -1;
  return k >= 0 ? wh.players[k]?.id ?? null : null;
}

/** The week's play from full rows (`week`: default the log's latest). Null: no scrimmage snap that week. */
export function playOfWeek(wh: Warehouse, week?: number): WeekPlay | null {
  const w = week ?? weeksOf(wh).pop();
  if (w === undefined) return null;
  let best = -1;
  for (let i = 0; i < wh.plays.length; i++) {
    const r = wh.plays[i]!;
    if (r[COL.kind] !== PLAY_OF_WEEK.kind || wh.games[r[COL.game]!]?.week !== w) continue;
    if (best < 0 || r[COL.epa]! > wh.plays[best]![COL.epa]!) best = i;
  }
  if (best < 0) return null;
  const r = wh.plays[best]!, g = wh.games[r[COL.game]!]!, home = r[COL.offense] === 0;
  return { season: g.season ?? 0, week: w, row: best, epa: r[COL.epa]!, yards: r[COL.yards]! / 100, offense: home ? g.home : g.away, defense: home ? g.away : g.home, carrier: carrierOf(wh, best) };
}

/** The same pick from a season's index (rows evicted): no carrier, yards whole. */
export function playOfWeekIndexed(idx: SeasonIndex, dict: Dictionary, week?: number): WeekPlay | null {
  const c = idx.cols;
  let last = 0;
  for (let i = 0; i < idx.rows; i++) if (c.week[i]! > last) last = c.week[i]!;
  // The index keeps week + 1 (0: not known).
  const w1 = week === undefined ? last : week + 1;
  if (!w1) return null;
  let best = -1;
  for (let i = 0; i < idx.rows; i++) {
    // Down 0: a try or a kick (left out, as `playOfWeek` leaves out every kind but a scrimmage snap).
    if (c.week[i] !== w1 || c.down[i] === 0) continue;
    if (best < 0 || c.epa[i]! > c.epa[best]!) best = i;
  }
  if (best < 0) return null;
  return { season: idx.season, week: w1 - 1, row: best, epa: c.epa[best]!, yards: c.yards[best]!, offense: dict.teams[c.off[best]!] ?? '', defense: dict.teams[c.def[best]!] ?? '', carrier: null };
}

/** "Week 7", "Playoffs, round 2". */
export const weekWords = (week: number): string => (week >= PLAYOFF_WEEK ? `Playoffs, round ${week - PLAYOFF_WEEK}` : `Week ${week}`);
