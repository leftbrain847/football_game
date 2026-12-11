/**
 * What the store keeps of a finished season, built in one pass from its play log (pure; a sim worker runs it,
 * src/league/remote.ts, or the main thread when there are none): the rows packed (evictable), and what is kept forever:
 * the narrow season index, the season rollup, the flagged plays with everything needed to replay them, and the player
 * season lines. The league's running state (its dictionary of names and what earlier seasons already had, for the
 * "first time ever" flags) goes in and comes back grown.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { COL, LogWriter, mergeWarehouses, packWarehouse, type PackedWarehouse, type Warehouse } from '../playlog';
import { packLines, playerSeasonsOf, type PlayerInfo, type PlayerWeek } from '../warehouse/lines';
import { emptyDictionary, buildSeasonIndex, packSeasonIndex, withGrades, type Dictionary, type SeasonIndex } from '../warehouse/season_index';
import { rollupOf, seasonFlags, type Flag, type SeasonRollup } from '../warehouse/rollup';
import { careerOf } from '../../franchise/career/record';
import type { LeagueWorld } from '../world';
import { DEFAULT_GRADE_CONFIG, gradeSeason, type GradeConfig, type GradePeople } from '../warehouse/grade';
import { DEFAULT_KEEP_CONFIG, keepPicks, keptGrade, type KeepConfig, type KeptGrade, type LeagueBest } from '../warehouse/keep';

/** The league's warehouse state across seasons (the store's `dict` chunk). */
export interface LeagueDigestState {
  kind: 'league-digest';
  v: 1;
  dict: Dictionary;
  /** Families and programs some earlier season already had. */
  seen: { families: string[]; programs: string[] };
  /** Seasons digested, in order. */
  seasons: number[];
  /**
   * The league's records over the seasons digested (the rollups' longest play and biggest play, in the season index's
   * units: whole yards, hundredths of points). Absent in states written before it: then no league record is claimed until
   * it is rebuilt from the rollups (`digestStateOf`).
   */
  best?: LeagueBest;
}

export const newDigestState = (): LeagueDigestState => ({ kind: 'league-digest', v: 1, dict: emptyDictionary(), seen: { families: [], programs: [] }, seasons: [], best: { longest: -128, biggestEpa: -32768, seasons: 0 } }); // below anything the index's Int8 yards and Int16 EPA hold

/** The best with one more season's records. */
function withRecords(best: LeagueBest | undefined, r: SeasonRollup): LeagueBest | undefined {
  if (!best) return undefined;
  return {
    longest: Math.max(best.longest, r.records.longest?.yards ?? best.longest),
    biggestEpa: Math.max(best.biggestEpa, r.records.biggestEpa?.epa ?? best.biggestEpa),
    seasons: best.seasons + 1,
  };
}

/**
 * Kept plays (the `keep` chunk): their rows and replay inputs, and where they were in the season. `flags` lists every
 * flag of the season (firsts, records, starred) as pointers; only starred ones force a play to be kept.
 */
export interface KeptPlays {
  kind: 'kept-plays';
  season: number;
  /** Row i of `plays` was row `rows[i]` of the season. */
  rows: number[];
  flags: Flag[];
  plays: PackedWarehouse;
  /**
   * The play grade of every kept row (warehouse/grade.ts), in `rows` order, with the lists that kept it and why
   * (warehouse/keep.ts; chunks from before the curated lists have none). Absent in chunks written before grades.
   */
  grades?: KeptGrade[];
}

export interface SeasonDigest {
  season: number;
  rows: PackedWarehouse;
  index: Uint8Array;
  rollup: SeasonRollup;
  keep: KeptPlays;
  /** Player rows per game (`player_week`, the `weeks` chunk: evictable, made again by a re-sim). */
  weeks: Uint8Array;
  /** Player rows per season (`player_season`, the `lines` chunk: kept forever). */
  lines: Uint8Array;
  state: LeagueDigestState;
  /** Plays in the season (rows). */
  plays: number;
}

/**
 * The state after these seasons, from their rollups alone (kept forever): a new file started from an earlier point
 * gets the state as it was then. The dictionary's ids may differ from the original's; only names matter.
 */
export function digestStateOf(rollups: readonly SeasonRollup[]): LeagueDigestState {
  const st = newDigestState(), fam = new Set<string>(), prog = new Set<string>();
  let best = st.best;
  for (const r of [...rollups].sort((a, b) => a.season - b.season)) {
    for (const f of Object.keys(r.familyFirst)) fam.add(f);
    for (const p of Object.keys(r.programTeams)) prog.add(p);
    st.seasons.push(r.season);
    best = withRecords(best, r);
  }
  return { ...st, seen: { families: [...fam], programs: [...prog] }, ...(best ? { best } : {}) };
}

/**
 * A new file's state (rewind): what the parent had seen before `from`, with the parent's whole dictionary (names are
 * only ever added, so every index the parent packed before `from` reads with it, and the new file grows it from there).
 */
export function branchDigestState(parent: LeagueDigestState | null, parentRollups: readonly SeasonRollup[], from: number): LeagueDigestState {
  return { ...digestStateOf(parentRollups.filter((r) => r.season < from)), dict: structuredClone(parent?.dict ?? emptyDictionary()) };
}

/** Only these rows of a warehouse, with only the dimension rows they use (game rows kept whole: they're few). */
export function pickPlays(wh: Warehouse, rows: readonly number[]): Warehouse {
  const w = new LogWriter();
  const games = new Map<number, number>(), players = new Map<number, number>();
  const game = (g: number): number => { let k = games.get(g); if (k === undefined) { k = w.game(wh.games[g]!); games.set(g, k); } return k; };
  const player = (p: number): number => { if (p < 0) return -1; let k = players.get(p); if (k === undefined) { k = w.player(wh.players[p]!); players.set(p, k); } return k; };
  const at = new Map<number, number>();
  for (const i of rows) {
    const r = wh.plays[i];
    if (!r) continue;
    const o = [...r];
    o[COL.game] = game(r[COL.game]!);
    const key = (c: keyof typeof COL, f: (k: number) => number): void => { if (r[COL[c]]! >= 0) o[COL[c]] = f(r[COL[c]]!); };
    key('program', (k) => w.program(wh.programs[k]!));
    key('family', (k) => w.family(wh.families[k]!));
    key('call', (k) => w.call(wh.calls[k]!));
    key('layer', (k) => w.layer(wh.layers[k]!));
    key('ctx', (k) => w.context(wh.contexts[k]!));
    key('unitO', (k) => w.unit(wh.units[k]!.map(player)));
    key('unitD', (k) => w.unit(wh.units[k]!.map(player)));
    key('kicker', player);
    at.set(i, w.wh.plays.push(o) - 1);
  }
  for (const r of wh.inputs) {
    const k = at.get(r[0]!);
    if (k === undefined) continue;
    const o = [...r];
    o[0] = k;
    for (const c of [5, 6]) if (r[c]! >= 0) o[c] = w.string(wh.strings[r[c]!]!);
    w.wh.inputs.push(o);
  }
  for (const r of wh.moves ?? []) {
    const k = at.get(r[0]!);
    if (k !== undefined) w.wh.moves.push([k, ...r.slice(1)]);
  }
  return w.wh;
}

/**
 * A season's digest from its games' logs in season order (`yearLog`'s parts, or the merged log), the rules it was
 * played under and its box scores. `state` is not changed; the grown one is in the result.
 */
export function digestSeason(log: Warehouse | readonly Warehouse[], state: LeagueDigestState, o: { season: number; rules: DeepPartial<GameConfig>; weeks: readonly PlayerWeek[]; info?: Record<string, PlayerInfo>; starred?: Flag[]; people?: GradePeople; grade?: GradeConfig; keepCfg?: KeepConfig }): SeasonDigest {
  const wh = Array.isArray(log) ? mergeWarehouses(log as readonly Warehouse[]) : (log as Warehouse);
  const dict: Dictionary = { teams: [...state.dict.teams], families: [...state.dict.families], programs: [...state.dict.programs], calls: [...state.dict.calls] };
  const idx = buildSeasonIndex(wh, dict, { season: o.season });
  const rollup = rollupOf(idx, dict, { rules: o.rules });
  const seen = { families: new Set(state.seen.families), programs: new Set(state.seen.programs) };
  const flags = [...seasonFlags(rollup, seen), ...(o.starred ?? []).filter((f) => f.season === o.season)];
  // The grade picks the season's best snaps to keep too; the names in its words come from the season's players.
  const names: Record<string, string> = { ...Object.fromEntries(Object.entries(o.info ?? {}).map(([id, p]) => [id, p.name])), ...(o.people?.names ?? {}) };
  const grades = gradeSeason(wh, { flags, people: { ...o.people, names }, cfg: o.grade ?? DEFAULT_GRADE_CONFIG });
  // Every snap's grade goes in the index (kept forever), for finding any snap after its rows are gone.
  withGrades(idx, grades);
  // Curated (warehouse/keep.ts): starred, the season's top by importance and insanity, your players' and team's best, filled by grade.
  const picks = keepPicks(wh, grades, { flags, people: { ...o.people, names }, best: state.best ?? null, cfg: o.keepCfg ?? DEFAULT_KEEP_CONFIG });
  const rows = picks.map((p) => p.row);
  const keep: KeptPlays = { kind: 'kept-plays', season: o.season, rows, flags, plays: packWarehouse(pickPlays(wh, rows)), grades: picks.map((p) => keptGrade(grades[p.row]!, p)) };
  return {
    season: o.season, rows: packWarehouse(wh), index: packSeasonIndex(idx, dict), rollup, keep, plays: wh.plays.length,
    weeks: packLines('weeks', o.weeks), lines: packLines('seasons', playerSeasonsOf(o.weeks, o.info)),
    state: { kind: 'league-digest', v: 1, dict, seen: { families: [...seen.families], programs: [...seen.programs] }, seasons: [...state.seasons.filter((s) => s !== o.season), o.season], ...(state.best ? { best: withRecords(state.best, rollup)! } : {}) },
  };
}

/**
 * A season index from before grades (format 1–2) graded from its rows, which must still be stored: the season's flags
 * come from its kept plays (`keep`), and the kept rows take the grades stored with them (worked out at digest time, with
 * the people who mattered then). The rest are graded without people: who you follow now is not who you followed then.
 * Changes `idx` and returns it. `cfg` is the config the digest graded with (`digestSeason`'s `o.grade`): no caller sets
 * one today (src/league/remote.ts), so both use `DEFAULT_GRADE_CONFIG`; a caller that does must pass the same here.
 */
export function gradeIndex(idx: SeasonIndex, wh: Warehouse, keep: KeptPlays | null, cfg: GradeConfig = DEFAULT_GRADE_CONFIG): SeasonIndex {
  const grades = gradeSeason(wh, { flags: keep?.flags ?? [], cfg });
  keep?.grades?.forEach((g) => { const x = grades[g.row]; if (x) x.score = g.score; });
  return withGrades(idx, grades);
}

/** Who matters to the player, for the play grade: the players he follows, the hall of fame, his team. */
export function gradePeopleOf(w: Pick<LeagueWorld, 'franchise' | 'hall'>, team: string | null): GradePeople {
  return { follow: [...careerOf(w.franchise).follow], hall: w.hall.map((h) => h.id), team };
}
