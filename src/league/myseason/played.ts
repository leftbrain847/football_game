/**
 * The games the person plays himself in a league season (J, 2026-12-06: "Play schedule + draft past creation
 * needed"). A played game is one league game whose result came from the game screen instead of the engine's sim:
 * it replaces that game's result and nothing else (every other game is the league's own, the same seeds). Kept in the
 * franchise (`extra.seasonPlayed`, never part of the world the year is simmed from) for the whole year, so a year
 * picked up again from its last saved week (or the start of the playoffs) plays them back exactly. Pure.
 */
import type { GameBox } from '../../franchise/career/stats';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import { emptyTape, mergeTape, type GameResult, type Tape } from '../match';
import type { GameInjury } from '../injury';
import { callsOnly } from '../learning/film';
import { pendingJobs, withResults, type YearJob } from '../runner';
import { PLAYOFF_WEEK, type GameJob } from '../season';
import { carryYear, PLAYED_KEY, usableCheckpoint } from '../store/rewind';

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
  /** Its film for the league's staffs (`filmOf`); absent: a save from before games you play were filmed, or a game on the screen's own loop. */
  film?: PlayedFilm;
}

/** What the league's staffs study of a game a person played: who ran what, what each call allowed, which side they ran to, and (on the new system) each team's own share of it. */
export type PlayedFilm = Pick<Tape, 'plays' | 'teams' | 'matchups' | 'sits' | 'defSits' | 'sides' | 'own'>;

/** That film off a finished run's own tape. The rest of it stays out: who is worth what and what points are worth are measured on the league's own games. */
export const filmOf = ({ plays, teams, matchups, sits, defSits, sides, own }: Tape): PlayedFilm => ({ plays, teams, matchups, sits, defSits, ...(sides ? { sides } : {}), ...(own ? { own: callsOnly(own) } : {}) });

/** A played game's film as the season's tape takes it, with who faced what (`Tape.live`). */
export function tapeOf(g: Pick<PlayedGame, 'film' | 'home' | 'away'>): Tape {
  if (!g.film) return emptyTape();
  const live: NonNullable<Tape['live']> = {};
  for (const [off, def] of [[g.home, g.away], [g.away, g.home]] as const) { const ran = g.film.teams[off]; if (ran) live[off] = { [def]: Object.fromEntries(Object.entries(ran).map(([pid, l]) => [pid, l[0]])) }; }
  return { ...emptyTape(), ...g.film, live };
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
 * A played game as the season takes a result, its film for the staffs with it (`tapeOf`). What stays out: learned
 * decision records, the rest of the tape, and each side's run/pass calls (zero). A
 * tie stands in the regular season; in the playoffs the higher seed (the home team) goes through.
 */
export function resultOf(g: PlayedGame): GameResult {
  const [h, a] = g.score;
  return {
    home: g.home, away: g.away, score: [h, a], winner: h > a ? g.home : a > h ? g.away : null, overtime: g.overtime ?? false, plays: g.plays,
    box: g.box, calls: [{ run: 0, pass: 0 }, { run: 0, pass: 0 }], tape: tapeOf(g), injuries: g.injuries ?? [], snaps: g.snaps,
  };
}

/**
 * The league's film as it stands now: the season so far, and the games you have played whose week isn't in yet (they go
 * on the season's tape with the rest of their week, a playoff game's at the season's end). Undefined with neither.
 */
export function filmNow(state: FranchiseState): Tape | undefined {
  const cp = usableCheckpoint(carryYear(state))?.season, year = cp?.year ?? state.clock.year;
  const waiting = Object.values(playedOf(state, year)).filter((g) => g.film && !(g.week > PLAYOFF_WEEK ? cp?.playoffs.some((p) => p.round === g.week - PLAYOFF_WEEK && p.home === g.home && p.away === g.away) : cp && cp.week >= g.week));
  return waiting.reduce<Tape | undefined>((t, g) => (t ? mergeTape(t, tapeOf(g)) : tapeOf(g)), cp?.tape);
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
