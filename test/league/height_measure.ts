/**
 * Helpers for the height tests: a sandbox shape that makes receivers any height, a season's line of who was drafted
 * and who starts (by height), and one real season of a tiny league whose staffs start with given height film.
 */
import { newWorld, simYear, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { manRowLength, newUsageState, type ManRow, type UsageState } from '../../src/league/usage/learn';
import { SMALL, smallFranchise } from './fixtures';

/** Receivers of any height: the middle half 66 to 90 inches, the limits the sandbox's own. */
export const ANY_HEIGHT = { WR: { heightIn: { median: 78, p25: 66, p75: 90, min: 54, max: 96 } } };

export interface HeightLine {
  year: number;
  /** Receivers in the year's draft class: how many were drafted, their mean height, and the mean of those taken in rounds 1-3. */
  drafted: number; draftedIn: number; earlyIn: number;
  /** The class's own mean height (every receiver in it, drafted or not): what the draft chose from. */
  classIn: number;
  /** Mean height of the league's starters at X, Z and H after the offseason. */
  startersIn: number;
  /** Every rostered receiver's mean height. */
  rosterIn: number;
}

const mean = (xs: number[]): number => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : NaN);

export function heightLine(w: LeagueWorld, before: LeagueWorld): HeightLine {
  const f = w.franchise, year = f.clock.year - 1;
  const cls = Object.values(f.players).filter((p) => p.position === 'WR' && !before.franchise.players[p.id]);
  const picked = cls.filter((p) => p.draft?.year === year && p.draft.round > 0);
  const starters = f.league.teams.flatMap((t) => (['X', 'Z', 'H'] as const).map((s) => f.depthCharts[t.id]?.slots[s][0])).filter((id): id is string => !!id).map((id) => f.players[id]!.heightIn);
  const roster = Object.values(f.rosters).flatMap((r) => r.active).map((id) => f.players[id]!).filter((p) => p.position === 'WR').map((p) => p.heightIn);
  return { year, drafted: picked.length, draftedIn: mean(picked.map((p) => p.heightIn)), earlyIn: mean(picked.filter((p) => p.draft!.round <= 3).map((p) => p.heightIn)), classIn: mean(cls.map((p) => p.heightIn)), startersIn: mean(starters), rosterIn: mean(roster) };
}

/** A tiny league (8 teams, 3 games each, 1-minute quarters): one adaptive season and its offseason in seconds. */
export const TINY: LeagueSimConfig = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };

/**
 * Film that says receivers of `cutIn` inches and over win and shorter ones lose: `players` men and `snaps` a bin at
 * ±`epa` a snap, every man the same (no spread: a verdict as clear as film gets). Given as the staffs keep it: one row
 * a man (men since gone, 200 lb, every rating 60), and the bins those rows make, so it lasts through the folds.
 */
export function tallWinsFilm(cutIn: number, snaps = 20_000, epa = 0.6, players = 60): UsageState {
  const s: UsageState = { ...newUsageState(), seasons: 3, heights: {}, men: {} }, bin = DEFAULT_USAGE_CONFIG.heights.binIn, w = snaps / players;
  for (let h = 40; h <= 120; h += bin) {
    const e = w * (h >= cutIn ? epa : -epa) * 100;
    s.heights![`WR:${h}`] = [snaps, players, h >= cutIn ? epa : -epa, h >= cutIn ? 1e6 : -1e6, players - 1];
    for (let i = 0; i < players; i++) { const r: ManRow = new Array<number>(manRowLength(DEFAULT_USAGE_CONFIG)).fill(w * 60); r[0] = w; r[1] = e; r[2] = w * h; r[3] = w * 200; s.men![`film-${h}-${i}`] = { WR: r }; }
  }
  return s;
}

/**
 * The edge the given film claims (EPA a snap): worth about 8 overall points a height, inside the cap. The season then
 * played shows no such edge, and the regression reads what the bins leave, so it takes part of the claim back; a claim
 * far past the cap would be taken back whole (the two caps are the same), which is the chain working, not the staffs acting.
 */
export const GIVEN_EPA = 0.15;

export interface GivenFilmYear extends HeightLine {
  /** Mean overall pick of the drafted receivers at or over the cut, and of those under it (NaN with none). */
  tallPick: number; shortPick: number;
}

/**
 * One real season and offseason of the tiny league (ordinary players) whose staffs start with film that says receivers
 * of `cutIn` inches and over win: what they then do about it, heights on or off. The film is given; everything after it
 * is the league's own (in-season charts, the fold, the draft, free agency, the new depth charts).
 */
export function givenFilmYear(on: boolean, cutIn = 74, cfg: LeagueSimConfig = TINY, seed = 11, epa = GIVEN_EPA): GivenFilmYear {
  const was = DEFAULT_USAGE_CONFIG.heights.enabled;
  DEFAULT_USAGE_CONFIG.heights.enabled = on;
  try {
    const before: LeagueWorld = { ...newWorld(smallFranchise(seed), { adaptive: true }), usage: tallWinsFilm(cutIn, undefined, epa) };
    const w = simYear(before, cfg), line = heightLine(w, before);
    const picked = Object.values(w.franchise.players).filter((p) => p.position === 'WR' && !before.franchise.players[p.id] && p.draft?.year === line.year && p.draft.round > 0);
    return { ...line, tallPick: mean(picked.filter((p) => p.heightIn >= cutIn).map((p) => p.draft!.pick)), shortPick: mean(picked.filter((p) => p.heightIn < cutIn).map((p) => p.draft!.pick)) };
  } finally {
    DEFAULT_USAGE_CONFIG.heights.enabled = was;
  }
}
