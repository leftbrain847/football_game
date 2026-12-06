/**
 * One team's season as its schedule: every regular-season week (the game or the bye, home or away, the result once
 * played) and its playoff games, from the league season as it stands (`LeagueSeason`, a checkpoint's bracket). Pure.
 */
import { teamPlaces, weekGames } from '../../franchise/season';
import type { FranchiseState, TeamId } from '../../franchise/types';
import type { Bracket } from '../store/rewind';
import { PLAYOFF_WEEK, type GameJob, type LeagueSeason, type PlayoffGame, type TeamRecord } from '../season';
import { gameKey } from './played';

export type Outcome = 'W' | 'L' | 'T';

export interface ScheduleRow {
  /** Regular-season week, or 100 + the playoff round. */
  week: number;
  kind: 'game' | 'bye' | 'playoff';
  /** The other team (null on a bye). */
  opponent: TeamId | null;
  home: boolean;
  /** Played: our points, theirs, and how it came out. */
  result: { us: number; them: number; outcome: Outcome; ot: boolean } | null;
  /** The game's key (`gameKey`), null on a bye. */
  key: string | null;
  /** The next game or bye to come (the first not yet played). */
  next: boolean;
}

const outcome = (us: number, them: number): Outcome => (us > them ? 'W' : us < them ? 'L' : 'T');

function playoffRow(g: Pick<PlayoffGame, 'round' | 'home' | 'away'> & Partial<PlayoffGame>, team: TeamId, year: number): ScheduleRow {
  const home = g.home === team, us = g.score ? g.score[home ? 0 : 1] : 0, them = g.score ? g.score[home ? 1 : 0] : 0;
  const week = PLAYOFF_WEEK + g.round;
  return {
    week, kind: 'playoff', opponent: home ? g.away : g.home, home,
    result: g.score ? { us, them, outcome: g.winner ? (g.winner === team ? 'W' : 'L') : outcome(us, them), ot: !!g.ot } : null,
    key: gameKey({ season: year, week, home: g.home, away: g.away }), next: false,
  };
}

/**
 * The team's schedule as the season stands. `bracket`: the playoffs part-way (a checkpoint's), whose next game is
 * listed when it's the team's.
 */
export function teamSchedule(s: LeagueSeason, team: TeamId, bracket?: Bracket | null): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  const played = new Map(s.games.map((g) => [g.id, g] as const));
  for (let w = 1; w <= s.schedule.weeks; w++) {
    const g = weekGames(s.schedule, w).find((x) => x.home === team || x.away === team);
    if (!g) { rows.push({ week: w, kind: 'bye', opponent: null, home: false, result: null, key: null, next: false }); continue; }
    const home = g.home === team, line = played.get(g.id);
    const us = line ? line.score[home ? 0 : 1] : 0, them = line ? line.score[home ? 1 : 0] : 0;
    rows.push({ week: w, kind: 'game', opponent: home ? g.away : g.home, home, result: line ? { us, them, outcome: outcome(us, them), ot: line.ot } : null, key: gameKey({ season: s.year, week: w, home: g.home, away: g.away }), next: false });
  }
  const games = s.champion !== null ? s.playoffs : bracket?.games ?? [];
  for (const g of games) if (g.home === team || g.away === team) rows.push(playoffRow(g, team, s.year));
  const due = s.champion === null ? bracket?.next : null;
  if (due && (due.home === team || due.away === team)) rows.push(playoffRow({ round: (due.week ?? PLAYOFF_WEEK) - PLAYOFF_WEEK, home: due.home, away: due.away }, team, s.year));
  // The next: the first week not yet played (a bye counts until the week after it is under way).
  const i = s.week < s.schedule.weeks ? s.week : rows.findIndex((r) => r.kind === 'playoff' && !r.result);
  if (i >= 0 && rows[i]) rows[i]!.next = true;
  return rows;
}

/** A team's record as "9–8" or "9–7–1". */
export const recordWords = (r: Pick<TeamRecord, 'w' | 'l' | 't'> | undefined): string => (r ? `${r.w}–${r.l}${r.t ? `–${r.t}` : ''}` : '0–0');

/** The team's place in its division (1 = first), by the season's tiebreakers order of record. */
export function divisionPlace(state: Pick<FranchiseState, 'league'>, s: LeagueSeason, team: TeamId, rank: (ids: readonly TeamId[]) => TeamId[]): { place: number; of: number } {
  const p = teamPlaces(state.league).find((x) => x.id === team);
  if (!p) return { place: 0, of: 0 };
  const ids = teamPlaces(state.league).filter((x) => x.division === p.division).map((x) => x.id);
  return { place: rank(ids).indexOf(team) + 1, of: ids.length };
}

/** The game the team plays next, as a job (null on a bye week or with nothing due for it). */
export function myDueJob(due: readonly GameJob[], team: TeamId): GameJob | null {
  return due.find((j) => j.home === team || j.away === team) ?? null;
}
