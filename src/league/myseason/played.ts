/**
 * The games the person plays himself in a league season (J, 2026-12-06: "Play schedule + draft past creation
 * needed"). A played game is one league game whose result came from the game screen instead of the engine's sim:
 * it replaces that game's result and nothing else (every other game is the league's own, the same seeds). Kept in the
 * franchise (`extra.seasonPlayed`, never part of the world the year is simmed from) for the whole year, so a year
 * picked up again from its last saved week (or the start of the playoffs) plays them back exactly. Pure.
 */
import type { GameBox } from '../../franchise/career/stats';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import { emptyTape, type GameResult } from '../match';
import type { GameInjury } from '../injury';
import { pendingJobs, withResults, type YearJob } from '../runner';
import type { GameJob } from '../season';
import { PLAYED_KEY } from '../store/rewind';

/** One game the person played: which game, the final score (home, away) and his box score. */
export interface PlayedGame {
  /** `gameKey` of its job. */
  key: string;
  year: number;
  week: number;
  home: TeamId;
  away: TeamId;
  score: [number, number];
  box: GameBox;
  /** Snaps each player was on the field for (as the depth chart had them: the box's games played). */
  snaps: Record<PlayerId, number>;
  /** Scrimmage plays in the game (0 when unknown). */
  plays: number;
  /** Who was hurt in it (./injuries.ts, the sim's own rule on the snaps played); absent: none. */
  injuries?: GameInjury[];
  /** Whether it went to overtime (as the sim's result says); absent (a save from before this field): no. */
  overtime?: boolean;
}

/** What the franchise keeps: the year, and its played games by key. */
export interface PlayedYear { year: number; games: Record<string, PlayedGame> }

/** A game's key: its season, week (a playoff game's is 100 + its round) and teams. The same game, the same key. */
export const gameKey = (job: Pick<GameJob, 'season' | 'week' | 'home' | 'away'>): string => `${job.season ?? 0}:${job.week ?? 0}:${job.away}@${job.home}`;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The games the person played in `year` (none for another year: a new year starts with none). */
export function playedOf(state: FranchiseState, year: number): Record<string, PlayedGame> {
  const v = state.extra?.[PLAYED_KEY];
  return isObj(v) && v['year'] === year && isObj(v['games']) ? (v['games'] as Record<string, PlayedGame>) : {};
}

/** The franchise with this game played (a game of another year starts the list over). */
export function withPlayed(state: FranchiseState, g: PlayedGame): FranchiseState {
  const games = { ...playedOf(state, g.year), [g.key]: g };
  return { ...state, extra: { ...state.extra, [PLAYED_KEY]: { year: g.year, games } satisfies PlayedYear } };
}

/**
 * A played game as the season takes a result. What the game screen doesn't give is left out: no tape (the staffs'
 * film has no snaps from it), no learned decision records, and each side's run/pass calls as zero. A
 * tie stands in the regular season; in the playoffs the higher seed (the home team) goes through.
 */
export function resultOf(g: PlayedGame): GameResult {
  const [h, a] = g.score;
  return {
    home: g.home, away: g.away, score: [h, a], winner: h > a ? g.home : a > h ? g.away : null, overtime: g.overtime ?? false, plays: g.plays,
    box: g.box, calls: [{ run: 0, pass: 0 }, { run: 0, pass: 0 }], tape: emptyTape(), injuries: g.injuries ?? [], snaps: g.snaps,
  };
}

/** The played game for a job, if the person played it. */
export const playedFor = (played: Readonly<Record<string, PlayedGame>>, job: GameJob): PlayedGame | null => played[gameKey(job)] ?? null;

/**
 * Hand back every played game that is due: the regular season's whole week only (results of a week go in together,
 * with the simmed ones: see `weekResults`), the playoffs' one game at a time. Returns the year as far as played games
 * take it.
 */
export function feedPlayed(j: YearJob, played: Readonly<Record<string, PlayedGame>>): YearJob {
  let cur = j;
  for (;;) {
    const due = pendingJobs(cur);
    if (!due.length) return cur;
    if (cur.stage === 'playoffs') {
      const g = playedFor(played, due[0]!);
      if (!g) return cur;
      cur = withResults(cur, [resultOf(g)]);
      continue;
    }
    // Regular season: only when every game left in the week was played by the person (never, in a real league).
    if (!due.every((job) => playedFor(played, job))) return cur;
    cur = withResults(cur, due.map((job) => resultOf(playedFor(played, job)!)));
  }
}

/** The week's results in job order: the played games' from the person, the rest from `simmed` (in the order of `toSim`). */
export function weekResults(jobs: readonly GameJob[], played: Readonly<Record<string, PlayedGame>>, simmed: readonly GameResult[]): GameResult[] {
  let i = 0;
  return jobs.map((job) => { const g = playedFor(played, job); return g ? resultOf(g) : simmed[i++]!; });
}
