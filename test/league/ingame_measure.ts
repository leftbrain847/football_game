/**
 * Reading the game in front of you, measured (docs/decisions/in_game_reads.md; `LONG=1 npx vitest run
 * test/league/ingame.test.ts`): league games with the defense's read and the offense's on and off, and two staffs built
 * to have a habit (an offense with one play in its book, a defense whose scheme is one coverage), in a league one
 * season in: a read is valued by a staff's own film, and a league with no film has none.
 */
import { NEXT_ALL_ON, type CoverageType, type DeepPartial, type GameConfig } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, newSeason, newWorld, playGame, simYears, startGame, startJob, staffsOf, weekJobs, type GameContext, type GameJob, type GameResult, type GameSimConfig, type LeagueWorld } from '../../src/league';
import type { GameStaff, TapeLine } from '../../src/league/match';
import { callOfKey, COL, isKickRow, PLAY_KINDS } from '../../src/league/playlog';
import { DEFAULT_INGAME_CONFIG, type ReadCounts } from '../../src/league/adapt/ingame';
import { DEFAULT_LATE_CONFIG } from '../../src/league/adapt/late';
import { DEFAULT_LINE_CHECK_CONFIG } from '../../src/league/adapt/line';
import { callKey, type TeamStaff } from '../../src/league/adapt/staff';
import { shrink } from '../../src/league/adapt/choose';
import { SMALL, smallFranchise } from './fixtures';

/** A league game's config with every Next feature on but the two reads as given (`ad`: the defense reads; `ao`: the offense), at a quarter length. */
export const readsGame = (ad: boolean, ao: boolean, quarterSeconds = 900, league = true): GameSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG.game,
  // The league's own switch is on here; `ad` and `ao` are each feature's.
  ingame: { ...DEFAULT_INGAME_CONFIG, enabled: league },
  // The check at the line and the end of a half (on by default since 2026-12-27) ride on `ao` too: stated off, so an
  // arm with `ao` on differs from one with it off by the read alone.
  lineCheck: { ...DEFAULT_LINE_CHECK_CONFIG, enabled: false }, late: { ...DEFAULT_LATE_CONFIG, enabled: false },
  // Kicks run back stated off as well (on by default since 2026-12-29): these arms are about the calls alone.
  kicking: { enabled: false },
  engine: { clock: { quarterSeconds }, next: { ...NEXT_ALL_ON.next, ad: { enabled: ad }, ao: { enabled: ao } } } as DeepPartial<GameConfig>,
});

let fresh: LeagueWorld | null = null, seasoned: LeagueWorld | null = null;
/** An adaptive league before a snap: no film, so only the game in front of a staff can move it. */
export const freshWorld = (): LeagueWorld => (fresh ??= newWorld(smallFranchise(11), { adaptive: true }));
/** The same league one season in (its staffs have a season's film), simmed with the small fixture. */
export const seasonedWorld = (): LeagueWorld => (seasoned ??= simYears(freshWorld(), 1, SMALL));

/** A team's offense in a game: snaps, yards, turnovers, EPA (points), from the game's own tape. */
export interface Unit { snaps: number; yards: number; turnovers: number; epa: number }
export function offenseOf(r: GameResult, team: string): Unit {
  const out: Unit = { snaps: 0, yards: 0, turnovers: 0, epa: 0 };
  for (const l of Object.values(r.tape.teams[team] ?? {}) as TapeLine[]) { out.snaps += l[0]; out.yards += l[1]; out.turnovers += l[4]; out.epa += l[5] / 100; }
  return out;
}
export const addUnit = (a: Unit, b: Unit): Unit => ({ snaps: a.snaps + b.snaps, yards: a.yards + b.yards, turnovers: a.turnovers + b.turnovers, epa: a.epa + b.epa });
export const noUnit = (): Unit => ({ snaps: 0, yards: 0, turnovers: 0, epa: 0 });

/** A game played to the end, with what the reads did in it. */
export function played(run: ReturnType<typeof startGame>): { result: GameResult; reads: readonly [ReadCounts, ReadCounts] | null } {
  while (!run.step().done);
  return { result: run.finish(), reads: run.view().reads };
}

/** Full league games (the first week of a season, `rounds` times over with other seeds), standard or adaptive one season in. */
export function leagueJobs(adaptive: boolean, rounds: number): { ctx: Omit<GameContext, 'game'>; jobs: GameJob[] } {
  const w = adaptive ? seasonedWorld() : null, f = w ? w.franchise : smallFranchise(11), s = newSeason(f, SMALL);
  const week = weekJobs(f, s), jobs: GameJob[] = [];
  for (let r = 0; r < rounds; r++) for (const j of week) jobs.push({ ...j, seed: (j.seed + r * 7919) >>> 0 });
  const c = w ? coachingOf(w)! : undefined;
  return { ctx: { franchise: f, ...(c ? { coaching: c, film: s.tape } : {}), ...(w?.tendencies ? { tendencies: w.tendencies } : {}) }, jobs };
}

export interface GamesReport {
  games: number; points: number; yards: number; turnovers: number; snaps: number; epa: number;
  /** The widest margin's side: home points less away points a game (a one-sided shift would show here and in points). */
  margin: number;
  /** Offense calls made with film of the game to read, and those the read changed; the same for the defense. */
  offense: [number, number]; defense: [number, number];
}
/** Per-game averages of both teams together over `jobs`, with the reads' counts summed. */
export function gamesReport(ctx: Omit<GameContext, 'game'>, jobs: readonly GameJob[], game: GameSimConfig): GamesReport {
  const out: GamesReport = { games: jobs.length, points: 0, yards: 0, turnovers: 0, snaps: 0, epa: 0, margin: 0, offense: [0, 0], defense: [0, 0] };
  for (const j of jobs) {
    const { result: r, reads } = played(startJob({ ...ctx, game }, j));
    const u = addUnit(offenseOf(r, j.home), offenseOf(r, j.away));
    out.points += r.score[0] + r.score[1]; out.margin += r.score[0] - r.score[1]; out.yards += u.yards; out.turnovers += u.turnovers; out.snaps += u.snaps; out.epa += u.epa;
    for (const t of reads ?? []) { t.offense.forEach((x, i) => (out.offense[i]! += x)); t.defense.forEach((x, i) => (out.defense[i]! += x)); }
  }
  for (const k of ['points', 'yards', 'turnovers', 'snaps', 'epa', 'margin'] as const) out[k] = +(out[k] / jobs.length).toFixed(2);
  return out;
}

/** The first two teams of a league one season in, as a game has them: each staff with the other's season mix. */
const pair = (w: LeagueWorld): { home: string; away: string; staffs: readonly [GameStaff, GameStaff] } => {
  const t = w.franchise.league.teams.map((x) => x.id), c = coachingOf(w)!;
  return { home: t[0]!, away: t[1]!, staffs: staffsOf(c, t[0]!, t[1]!)! };
};

/** A habit game's count: the home offense's totals, the reads' counts, and what the film said of the calls made (`film`). */
export interface Habit extends Unit { changed: number; calls: number; film: number; shown?: number }

/**
 * The home offense's totals over `seeds` games in which its book is the one play `playId` (the away team is as it was,
 * and its season film of the home offense says it calls its whole book). `film`: what the away staff's own film says
 * the calls it made allow against that play, EPA a snap averaged over the snaps (lower: it called what holds the play).
 */
export function onePlayOffense(playId: string, seeds: readonly number[], game: GameSimConfig): Habit {
  const w = seasonedWorld(), { home, away, staffs } = pair(w), c = coachingOf(w)!;
  const entry = staffs[0].staff.book.find((e) => e.program.id === playId);
  if (!entry) throw new Error(`no ${playId} in the book`);
  let u = noUnit(), changed = 0, calls = 0, film = 0, all = 0;
  const allows = (call: string): number => shrink(staffs[1].staff.defense[`${call}|${playId}`], 0, 20);
  for (const seed of seeds) {
    const { result, reads } = played(startGame(w.franchise, home, away, seed, { config: game, log: true, staffs: [{ ...staffs[0], staff: { ...staffs[0].staff, book: [entry] } }, staffs[1]], ep: c.ep }));
    u = addUnit(u, offenseOf(result, home));
    if (reads) { calls += reads[1].defense[0]; changed += reads[1].defense[1]; }
    for (const r of result.log!.plays) {
      if (isKickRow(r) || PLAY_KINDS[r[COL.kind]!] !== 'scrimmage' || r[COL.offense] !== 0) continue;
      const dc = callOfKey(result.log!.calls[r[COL.call]!] ?? '');
      all++; film += allows(`${dc.coverage}+${dc.blitzers}`);
    }
  }
  return { ...u, changed, calls, film: all ? film / all : 0 };
}

/**
 * The home offense's totals over `seeds` games against an away defense whose scheme is `coverage` and little else.
 * `shown`: the share of its snaps that met `coverage`; `film`: what the home staff's own film says the plays it called
 * make against `coverage` with no blitz, EPA a snap averaged over the snaps (higher: it called what beats the coverage).
 */
export function oneCoverageDefense(coverage: CoverageType, seeds: readonly number[], game: GameSimConfig): Habit {
  const w = seasonedWorld(), { home, away, staffs } = pair(w), c = coachingOf(w)!;
  const stubborn: TeamStaff = { ...staffs[1].staff, style: { ...staffs[1].staff.style, schemeMix: { [coverage]: 100_000 } } };
  let u = noUnit(), changed = 0, calls = 0, shown = 0, all = 0, film = 0;
  const makes = (pid: string): number => shrink(staffs[0].staff.defense[`${callKey({ coverage, blitzers: 0 })}|${pid}`], 0, 20);
  for (const seed of seeds) {
    const { result, reads } = played(startGame(w.franchise, home, away, seed, { config: game, log: true, staffs: [staffs[0], { ...staffs[1], staff: stubborn }], ep: c.ep }));
    u = addUnit(u, offenseOf(result, home));
    if (reads) { calls += reads[0].offense[0]; changed += reads[0].offense[1]; }
    // How single-minded it really was: the share of the home offense's snaps that met `coverage`, from the game's log.
    for (const r of result.log!.plays) {
      if (isKickRow(r) || PLAY_KINDS[r[COL.kind]!] !== 'scrimmage' || r[COL.offense] !== 0) continue;
      all++; if (callOfKey(result.log!.calls[r[COL.call]!] ?? '').coverage === coverage) shown++;
      const pr = result.log!.programs[r[COL.program]!]!;
      film += makes(pr.kind === 'program' ? pr.program.id : pr.id);
    }
  }
  return { ...u, changed, calls, shown: all ? shown / all : 0, film: all ? film / all : 0 };
}

export { playGame };
