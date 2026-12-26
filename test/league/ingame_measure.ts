/**
 * Reading the game in front of you, measured (docs/decisions/in_game_reads.md; `LONG=1 npx vitest run
 * test/league/ingame.test.ts`): league games with Smarter defense and Smarter offense on and off, and two staffs built
 * to have a habit (an offense with one play in its book, a defense whose scheme is one coverage).
 */
import { NEXT_ALL_ON, type CoverageType, type DeepPartial, type GameConfig } from '../../engine/src';
import { DEFAULT_LEAGUE_SIM_CONFIG, coachingOf, newSeason, newWorld, playGame, simYears, startGame, startJob, weekJobs, type GameContext, type GameJob, type GameResult, type GameSimConfig, type LeagueWorld } from '../../src/league';
import type { GameStaff, TapeLine } from '../../src/league/match';
import { callOfKey, COL, isKickRow, PLAY_KINDS } from '../../src/league/playlog';
import { DEFAULT_INGAME_CONFIG, type ReadCounts } from '../../src/league/adapt/ingame';
import type { TeamStaff } from '../../src/league/adapt/staff';
import { SMALL, smallFranchise } from './fixtures';

/** A league game's config with every Next feature on but the two reads as given (the ablation), at a quarter length. */
export const readsGame = (ad: boolean, ao: boolean, quarterSeconds = 900, league = true): GameSimConfig => ({
  ...DEFAULT_LEAGUE_SIM_CONFIG.game,
  // The league's own switch is on here; `ad` and `ao` are each feature's.
  ingame: { ...DEFAULT_INGAME_CONFIG, enabled: league },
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
  /** Offense calls with a read on, and those it changed; the same for the defense; snaps keyed, with a man sent, disguised. */
  offense: [number, number]; defense: [number, number, number, number, number];
}
/** Per-game averages of both teams together over `jobs`, with the reads' counts summed. */
export function gamesReport(ctx: Omit<GameContext, 'game'>, jobs: readonly GameJob[], game: GameSimConfig): GamesReport {
  const out: GamesReport = { games: jobs.length, points: 0, yards: 0, turnovers: 0, snaps: 0, epa: 0, offense: [0, 0], defense: [0, 0, 0, 0, 0] };
  for (const j of jobs) {
    const { result: r, reads } = played(startJob({ ...ctx, game }, j));
    const u = addUnit(offenseOf(r, j.home), offenseOf(r, j.away));
    out.points += r.score[0] + r.score[1]; out.yards += u.yards; out.turnovers += u.turnovers; out.snaps += u.snaps; out.epa += u.epa;
    for (const t of reads ?? []) { t.offense.forEach((x, i) => (out.offense[i]! += x)); t.defense.forEach((x, i) => (out.defense[i]! += x)); }
  }
  for (const k of ['points', 'yards', 'turnovers', 'snaps', 'epa'] as const) out[k] = +(out[k] / jobs.length).toFixed(2);
  return out;
}

const pair = (w: LeagueWorld): { home: string; away: string; staffs: [TeamStaff, TeamStaff] } => {
  const t = w.franchise.league.teams.map((x) => x.id), c = coachingOf(w)!;
  return { home: t[0]!, away: t[1]!, staffs: [c.staffs[t[0]!]!, c.staffs[t[1]!]!] };
};
const gs = (staff: TeamStaff): GameStaff => ({ staff, opponentMix: {} });

/** The home offense's totals over `seeds` games in which its book is the one play `playId` (the away team is as it was). */
export function onePlayOffense(playId: string, seeds: readonly number[], game: GameSimConfig): Unit & { changed: number; calls: number } {
  const w = freshWorld(), { home, away, staffs } = pair(w);
  const entry = staffs[0].book.find((e) => e.program.id === playId);
  if (!entry) throw new Error(`no ${playId} in the book`);
  let u = noUnit(), changed = 0, calls = 0;
  for (const seed of seeds) {
    const { result, reads } = played(startGame(w.franchise, home, away, seed, { config: game, staffs: [gs({ ...staffs[0], book: [entry] }), gs(staffs[1])] }));
    u = addUnit(u, offenseOf(result, home));
    if (reads) { calls += reads[1].defense[0]; changed += reads[1].defense[1]; }
  }
  return { ...u, changed, calls };
}

/** The home offense's totals over `seeds` games against an away defense whose scheme is `coverage` and little else. */
export function oneCoverageDefense(coverage: CoverageType, seeds: readonly number[], game: GameSimConfig): Unit & { changed: number; calls: number; shown: number } {
  const w = freshWorld(), { home, away, staffs } = pair(w);
  const stubborn: TeamStaff = { ...staffs[1], style: { ...staffs[1].style, schemeMix: { [coverage]: 100_000 } } };
  let u = noUnit(), changed = 0, calls = 0, shown = 0, all = 0;
  for (const seed of seeds) {
    const { result, reads } = played(startGame(w.franchise, home, away, seed, { config: game, log: true, staffs: [gs(staffs[0]), gs(stubborn)] }));
    u = addUnit(u, offenseOf(result, home));
    if (reads) { calls += reads[0].offense[0]; changed += reads[0].offense[1]; }
    // How single-minded it really was: the share of the home offense's snaps that met `coverage`, from the game's log.
    for (const r of result.log!.plays) {
      if (isKickRow(r) || PLAY_KINDS[r[COL.kind]!] !== 'scrimmage' || r[COL.offense] !== 0) continue;
      all++; if (callOfKey(result.log!.calls[r[COL.call]!] ?? '').coverage === coverage) shown++;
    }
  }
  return { ...u, changed, calls, shown: all ? shown / all : 0 };
}

export { playGame };
