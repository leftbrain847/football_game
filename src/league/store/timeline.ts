/**
 * "Go back in time", as data (pure, tested): the seasons a file has lived through as a timeline (newest first, each
 * with the line that tells you where you are), which of them a new file can start from and why not, the weeks of a
 * season to pick from, and the new file's default name. The screen is src/client/plays/rewind_screen.ts; the work
 * (simming on from a snapshot, saving the new file) is src/client/plays/rewind.ts over ./rewind.ts.
 */
import type { TeamId } from '../../franchise/types';

/** Every word the rewind screen shows that isn't a number (one place to change them). */
export const REWIND_WORDS = {
  stays: 'Your file stays as it is. A new file starts at that date and plays on from there.',
  /** A season simmed before rewind existed (or on another device): no snapshot along the file's lineage. */
  noStart: 'Simmed before rewind existed: no starting point saved.',
  /** The play log couldn't be read at all. */
  noStore: 'The play log can\'t be read on this device, so there is no starting point to go back to.',
  none: 'Nothing to go back to yet. Sim a season: from then on every season saves a starting point.',
  start: 'Start of the season',
  after: (w: number): string => `After week ${w}`,
  beforePlayoffs: (w: number): string => `After week ${w} · before the playoffs`,
  now: 'This season, now',
  /** Under the week picked, in a season that changed part-way: those weeks are simmed again as the season began (./rewind.ts `newFileFrom`). */
  changed: (season: number): string => `${season} changed while it was being played: a game of yours, a trade, a depth chart or a setting. The new file plays these weeks again as the season began, without that, so they can come out differently.`,
};

/** A season of the file's history as the timeline shows it. */
export interface TimelineRow {
  season: number;
  /** Where you are: the champion and your record ("Champions: Harbor · You: 10–7"), or "This season, now". */
  line: string;
  /** The season being played now (not finished). */
  now: boolean;
  /** A new file can start in this season. */
  rewindable: boolean;
  /** Why not, in plain words (null when it can). */
  why: string | null;
  /** Regular-season weeks you can pick after (0: only its start). */
  weeks: number;
  /** Something its games read changed while it was played, so its weeks don't come out the same again. Absent: no, or not on record. */
  changed?: true;
}

/** A finished season as the timeline needs it (a `SeasonSummary` fits). */
export interface TimelineSeason { year: number; champion: TeamId | null; records: Readonly<Record<TeamId, readonly number[]>>; changedWhilePlayed?: boolean }

export interface TimelineInput {
  /** Finished seasons (any order). */
  history: readonly TimelineSeason[];
  /** The season the file is in now. */
  current: number;
  /** Weeks of the current season already played (its year in progress; 0: none). */
  playedWeeks: number;
  /** The season the file is in now has changed since it began. */
  changedNow?: boolean;
  user: TeamId | null;
  teamName: (id: TeamId) => string;
  /** The seasons a new file can start from, with their weeks (src/client/plays/rewind.ts `rewindChoices`); null: the store can't be read. */
  choices: readonly { season: number; weeks: number }[] | null;
}

const rec = (r: readonly number[]): string => `${r[0]}–${r[1]}${r[2] ? `–${r[2]}` : ''}`;

/** The timeline, newest first: the season now, then every finished one, rewindable or greyed with why. */
export function rewindTimeline(i: TimelineInput): TimelineRow[] {
  const can = new Map((i.choices ?? []).map((c) => [c.season, c.weeks]));
  const why = i.choices === null ? REWIND_WORDS.noStore : REWIND_WORDS.noStart;
  const row = (season: number, line: string, now: boolean, maxWeeks: number, changed: boolean | undefined): TimelineRow => {
    const w = can.get(season);
    return w === undefined ? { season, line, now, rewindable: false, why, weeks: 0 } : { season, line, now, rewindable: true, why: null, weeks: Math.max(0, Math.min(w, maxWeeks)), ...(changed ? { changed: true as const } : {}) };
  };
  const done = [...i.history].filter((h) => h.year < i.current).sort((a, b) => b.year - a.year).map((h) => {
    const mine = i.user ? h.records[i.user] : undefined;
    const parts = [h.champion ? `Champions: ${i.teamName(h.champion)}` : 'No champion', ...(mine ? [`You: ${rec(mine)}`] : [])];
    return row(h.year, parts.join(' · '), false, Infinity, h.changedWhilePlayed);
  });
  const nowLine = i.playedWeeks > 0 ? `${REWIND_WORDS.now} · ${i.playedWeeks} week${i.playedWeeks === 1 ? '' : 's'} played` : REWIND_WORDS.now;
  // The season now: only what has been played (its start, and its finished weeks).
  return [row(i.current, nowLine, true, Math.max(0, i.playedWeeks), i.changedNow), ...done];
}

/** True when some season on the timeline can be gone back to. */
export const anyRewindable = (rows: readonly TimelineRow[]): boolean => rows.some((r) => r.rewindable);

/** The row to open on: the asked season if it's on the timeline, else the newest rewindable one, else the first. */
export function pickRow(rows: readonly TimelineRow[], season?: number | null): TimelineRow | null {
  return rows.find((r) => r.season === season) ?? rows.find((r) => r.rewindable) ?? rows[0] ?? null;
}

/** The points in a season a new file can start at: its start, then after each week (the last one: before the playoffs). */
export function weekChoices(row: Pick<TimelineRow, 'weeks' | 'now'>, seasonWeeks = row.weeks): { week: number; label: string }[] {
  const out = [{ week: 0, label: REWIND_WORDS.start }];
  for (let w = 1; w <= row.weeks; w++) out.push({ week: w, label: !row.now && w === seasonWeeks ? REWIND_WORDS.beforePlayoffs(w) : REWIND_WORDS.after(w) });
  return out;
}

/** What to know before starting a file after `week` of this season; null: its weeks are played again as they were, or it starts where the season did. */
export const weeksDiffer = (row: Pick<TimelineRow, 'season' | 'changed'> | null, week: number): string | null => (row?.changed && week > 0 ? REWIND_WORDS.changed(row.season) : null);

/** The new file's name, prefilled: "Harbor Hawks from 2028 wk 4" (the season's start: "from 2028"), at most `max` characters. */
export function defaultFileName(team: string, season: number, week: number, max = 40): string {
  const tail = ` from ${season}${week > 0 ? ` wk ${week}` : ''}`;
  const room = Math.max(1, max - tail.length);
  const t = team.trim() || 'Franchise';
  return `${t.length > room ? t.slice(0, room).trimEnd() : t}${tail}`;
}
