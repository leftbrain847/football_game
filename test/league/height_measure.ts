/**
 * The height report: a small adaptive league whose receivers are made any height (a sandbox player shape, 54 to 96
 * inches, so many are past the engine's ordinary band and its size laws apply), simmed `years` seasons with the staffs'
 * height learning on or off (`UsageConfig.heights.enabled`). Each season: the mean height of the receivers drafted, of
 * those drafted in rounds 1-3 and of the starters at X, Z and H, and what the film says each height is worth. Used by
 * `LONG=1 test/league/height_value.test.ts`.
 */
import { applySandbox } from '../../src/league/sandbox';
import { newWorld, simYear, type LeagueSimConfig, type LeagueWorld } from '../../src/league';
import { DEFAULT_USAGE_CONFIG } from '../../src/league/usage/config';
import { newUsageState, type UsageState } from '../../src/league/usage/learn';
import { usageModel } from '../../src/league/usage/model';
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
export interface HeightReport { lines: HeightLine[]; filmBins: number; points: [number, number, number][]; world: LeagueWorld }

const mean = (xs: number[]): number => (xs.length ? +(xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2) : NaN);

export function heightLine(w: LeagueWorld, before: LeagueWorld): HeightLine {
  const f = w.franchise, year = f.clock.year - 1;
  const cls = Object.values(f.players).filter((p) => p.position === 'WR' && !before.franchise.players[p.id]);
  const picked = cls.filter((p) => p.draft?.year === year && p.draft.round > 0);
  const starters = f.league.teams.flatMap((t) => (['X', 'Z', 'H'] as const).map((s) => f.depthCharts[t.id]?.slots[s][0])).filter((id): id is string => !!id).map((id) => f.players[id]!.heightIn);
  const roster = Object.values(f.rosters).flatMap((r) => r.active).map((id) => f.players[id]!).filter((p) => p.position === 'WR').map((p) => p.heightIn);
  return { year, drafted: picked.length, draftedIn: mean(picked.map((p) => p.heightIn)), earlyIn: mean(picked.filter((p) => p.draft!.round <= 3).map((p) => p.heightIn)), classIn: mean(cls.map((p) => p.heightIn)), startersIn: mean(starters), rosterIn: mean(roster) };
}

/**
 * The league simmed with height learning `on` or off. The switch is the default config's (the league's offseason reads
 * `DEFAULT_USAGE_CONFIG`), set for the run and put back after it.
 */
export function heightReport(on: boolean, years: number, cfg: LeagueSimConfig = { ...SMALL, game: { ...SMALL.game, engine: { ...(SMALL.game.engine as object), clock: { quarterSeconds: 120 } } } }, seed = 11): HeightReport {
  const was = DEFAULT_USAGE_CONFIG.heights.enabled;
  DEFAULT_USAGE_CONFIG.heights.enabled = on;
  try {
    let w = applySandbox(newWorld(smallFranchise(seed), { adaptive: true }), { players: ANY_HEIGHT }, { reshapeNow: true });
    const lines: HeightLine[] = [];
    for (let i = 0; i < years; i++) { const before = w; w = simYear(w, cfg); lines.push(heightLine(w, before)); }
    const m = usageModel(w.usage), bin = DEFAULT_USAGE_CONFIG.heights.binIn, points: [number, number, number][] = [];
    for (let h = 54; h <= 96; h += bin) points.push([h, Math.round(m.heightSnaps('WR', h)), m.heightPoints(w.franchise.league.teams[0]!.id, 'WR', h)]);
    return { lines, filmBins: Object.keys(w.usage?.heights ?? {}).length, points, world: w };
  } finally {
    DEFAULT_USAGE_CONFIG.heights.enabled = was;
  }
}

/** A tiny league (8 teams, 3 games each, 1-minute quarters): one adaptive season and its offseason in seconds. */
export const TINY: LeagueSimConfig = { ...SMALL, calendar: { ...SMALL.calendar, regularSeasonWeeks: 4 }, schedule: { ...SMALL.schedule, gamesPerSeason: 3, byeWindow: { first: 2, last: 3 } }, playoffs: { ...SMALL.playoffs, perConference: 2 } };

/** Film that says receivers of `cutIn` inches and over win and shorter ones lose: `snaps` a bin at ±`epa` a snap. */
export function tallWinsFilm(cutIn: number, snaps = 20_000, epa = 0.6): UsageState {
  const s: UsageState = { ...newUsageState(), seasons: 3, heights: {} }, bin = DEFAULT_USAGE_CONFIG.heights.binIn;
  for (let h = 40; h <= 120; h += bin) s.heights![`WR:${h}`] = [snaps, snaps * (h >= cutIn ? epa : -epa) * 100];
  return s;
}

export interface GivenFilmYear extends HeightLine {
  /** Mean overall pick of the drafted receivers at or over the cut, and of those under it (NaN with none). */
  tallPick: number; shortPick: number;
}

/**
 * One real season and offseason of the tiny league (ordinary players) whose staffs start with film that says receivers
 * of `cutIn` inches and over win: what they then do about it, heights on or off. The film is given; everything after it
 * is the league's own (in-season charts, the fold, the draft, free agency, the new depth charts).
 */
export function givenFilmYear(on: boolean, cutIn = 74, cfg: LeagueSimConfig = TINY, seed = 11): GivenFilmYear {
  const was = DEFAULT_USAGE_CONFIG.heights.enabled;
  DEFAULT_USAGE_CONFIG.heights.enabled = on;
  try {
    const before: LeagueWorld = { ...newWorld(smallFranchise(seed), { adaptive: true }), usage: tallWinsFilm(cutIn) };
    const w = simYear(before, cfg), line = heightLine(w, before);
    const picked = Object.values(w.franchise.players).filter((p) => p.position === 'WR' && !before.franchise.players[p.id] && p.draft?.year === line.year && p.draft.round > 0);
    return { ...line, tallPick: mean(picked.filter((p) => p.heightIn >= cutIn).map((p) => p.draft!.pick)), shortPick: mean(picked.filter((p) => p.heightIn < cutIn).map((p) => p.draft!.pick)) };
  } finally {
    DEFAULT_USAGE_CONFIG.heights.enabled = was;
  }
}

export function printHeights(name: string, r: HeightReport): string {
  const out = [`== ${name}`];
  for (const l of r.lines) out.push(`${l.year}: WR class ${l.classIn} in, drafted ${l.drafted} at ${l.draftedIn} in (rounds 1-3 ${l.earlyIn}), starters X/Z/H ${l.startersIn}, rostered ${l.rosterIn}`);
  out.push(`  WR height film (height: snaps, points): ${r.points.filter((p) => p[1] > 0).map(([h, n, v]) => `${h}: ${n}, ${v}`).join(' | ') || 'none'}`);
  return out.join('\n');
}
