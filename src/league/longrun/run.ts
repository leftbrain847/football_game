/**
 * A long league run, one season at a time, as plain data: the world, the season count and which programs its
 * records have written already. `runSeason` plays a season exactly as `simYear` does (every game on this thread,
 * no workers) and returns its record (record.ts). A run is checkpointed as JSON after every season; a run resumed
 * from a checkpoint plays the same seasons, record for record, as one never stopped (test/league/longrun.test.ts).
 * Pure: the file I/O lives in sims/league.ts.
 */
import { deepMerge, type DeepPartial, type GameConfig } from '../../../engine/src';
import { generateFranchise } from '../../franchise';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { playSeason } from '../season';
import { afterSeason, coachingOf, newWorld, weekStep, withSeasonStart, type LeagueWorld } from '../world';
import { adaptInUse } from '../learning/state';
import { baseBook, type PlayProgram } from '../adapt/program';
import { seasonRecord, type RunMode, type SeasonRecord } from './record';

/** League sizes a run can use: `full` (the real 32-team league) or `small` (8 teams, short games: smoke tests). */
export type RunPreset = 'full' | 'small';

export interface PresetDef { league?: { conferences: number; divisionsPerConference: number; teamsPerDivision: number }; sim: LeagueSimConfig }

const D = DEFAULT_LEAGUE_SIM_CONFIG;
export const RUN_PRESETS: Record<RunPreset, PresetDef> = {
  full: { sim: D },
  small: {
    league: { conferences: 1, divisionsPerConference: 2, teamsPerDivision: 4 },
    sim: {
      ...D,
      game: { ...D.game, engine: { ...D.game.engine, clock: { quarterSeconds: 60 } } },
      calendar: { ...D.calendar, regularSeasonWeeks: 7 },
      schedule: { ...D.schedule, gamesPerSeason: 6, byeWindow: { first: 2, last: 6 } },
      playoffs: { ...D.playoffs, perConference: 4, byes: 0 },
    },
  },
};

export const LONG_RUN_VERSION = 1;

export interface LongRun {
  kind: 'long-run';
  v: number;
  league: string;
  mode: RunMode;
  seed: number;
  preset: RunPreset;
  /** Seasons played so far. */
  season: number;
  world: LeagueWorld;
  /** Program ids already written into this run's records (sorted). */
  seen: string[];
}

export function startRun(seed: number, mode: RunMode, preset: RunPreset = 'full'): LongRun {
  const p = RUN_PRESETS[preset];
  const franchise = generateFranchise(seed, p.league ? { league: p.league } : {});
  return { kind: 'long-run', v: LONG_RUN_VERSION, league: `${mode}-${seed}`, mode, seed, preset, season: 0, world: newWorld(franchise, { adaptive: mode === 'adaptive' }), seen: [] };
}

/** Every program a season's film can name: the staffs' books and the lore (adaptive), else the base book by its engine id. */
export function programsOf(w: LeagueWorld): Record<string, PlayProgram> {
  const out: Record<string, PlayProgram> = {};
  if (!w.adapt) { for (const p of baseBook()) out[p.id.replace(/^base\./, '')] = p; return out; }
  for (const l of Object.values(adaptInUse(w)!.lore)) out[l.program.id] = l.program;
  for (const st of Object.values(adaptInUse(w)!.staffs)) for (const e of st.book) out[e.program.id] = e.program;
  return out;
}

/** Play one season (as `simYear`, single-threaded) and its offseason; returns the run after it and the season's record. */
export function runSeason(run: LongRun): { run: LongRun; record: SeasonRecord } {
  const cfg = RUN_PRESETS[run.preset].sim, w = withSeasonStart(run.world, cfg);
  const ruled: LeagueSimConfig = { ...cfg, game: { ...cfg.game, engine: deepMerge(cfg.game.engine as GameConfig, w.rules) as DeepPartial<GameConfig> } };
  const programs = programsOf(w);
  const season = playSeason(w.franchise, ruled, undefined, coachingOf(w, ruled.game), undefined, weekStep(w, cfg));
  const world = afterSeason(w, season, ruled, cfg);
  const books = world.history[world.history.length - 1]?.adapt?.books;
  const record = seasonRecord({
    league: run.league, mode: run.mode, seed: run.seed, season: run.season + 1, year: season.year, champion: season.champion,
    tape: season.tape, programs, seen: new Set(run.seen), ...(books ? { books } : {}),
  });
  const seen = [...new Set([...run.seen, ...Object.keys(record.programs)])].sort();
  return { run: { ...run, season: run.season + 1, world, seen }, record };
}

/** A checkpoint as text, and back (refuses anything that isn't a run this version wrote). */
export const saveRun = (run: LongRun): string => JSON.stringify(run);
export function loadRun(text: string): LongRun {
  const r = JSON.parse(text) as LongRun;
  if (r?.kind !== 'long-run' || r.v !== LONG_RUN_VERSION) throw new Error('not a long-run checkpoint of this version');
  return r;
}
