/**
 * Your coach learns (J, 2026-12-06: "your own team's coach should learn from your snaps"): the snaps you play in
 * franchise games (the game screen's play log, src/game/live_log.ts) become film for your team's staff, the same
 * film a simmed game gives it (each play's EPA a snap overall and by situation, and each defensive call's EPA allowed
 * against each play and by situation). It's kept in the franchise (`extra.liveFilm`, by team and year: no save bump)
 * and read by `coachingOf` (world.ts), so in sims your staff calls more of what worked when you played, and less of
 * what didn't. A year's film counts `LIVE_FILM.keep` less each season after it, and only the newest `maxYears` stay.
 * Without any (a league whose user never played a game), the league is exactly as before. Pure.
 */
import { isNormal, ratesOf } from './adapt/speed';
import type { GameConfig } from '../../engine/src';
import type { FranchiseState, TeamId } from '../franchise/types';
import type { Belief, TeamStaff } from './adapt/staff';
import { situationOf } from './adapt/epa';
import { baseBook } from './adapt/program';
import { callOfKey, COL, PLAY_KINDS, type Warehouse } from './playlog';

export interface LiveFilmConfig {
  /** The franchise's `extra` key. */
  key: string;
  /** A year's film counts this much less each season after the year it was played (1 = never fades). */
  keep: number;
  /** Only this many of the newest years are kept. */
  maxYears: number;
  /** Your snaps count this much against a simmed league snap (1: the same). */
  weight: number;
}

export const LIVE_FILM: LiveFilmConfig = { key: 'liveFilm', keep: 0.6, maxYears: 5, weight: 1 };

/** One year's film of one team's live snaps: `[snaps, EPA summed]` by the staff's own keys. */
export interface LiveFilm {
  games: number;
  /** As `TeamStaff.beliefs`: `<program>` and `<program>@<situation>`. */
  plays: Record<string, Belief>;
  /** As `TeamStaff.defense`: `<coverage>+<rushers>|<program>` and `<coverage>+<rushers>@<situation>`. */
  defense: Record<string, Belief>;
  /** Years it has not aged, offense's and defense's, in a league that learned at another speed than Normal (`agedLiveFilm`). Absent: none. */
  held?: [number, number];
  /** The part of it that is on the season's tape as well (a season game: `PlayedGame.film`), so the staff that studies the tape doesn't count it twice. Absent: none (exhibitions, older saves). */
  taped?: { plays: Record<string, Belief>; defense: Record<string, Belief> };
}

/** Team → year → film. */
export type LiveFilms = Record<TeamId, Record<string, LiveFilm>>;

const BASE_IDS: ReadonlySet<string> = new Set(baseBook().map((p) => p.id));

/** The staff's program id for a logged play: an engine play is its standard-book program (`base.<id>`), a program itself. */
export function filmProgramId(wh: Warehouse, programKey: number): string | null {
  const p = wh.programs[programKey];
  if (!p) return null;
  if (p.kind === 'program') return p.program.id;
  const id = `base.${p.id}`;
  return BASE_IDS.has(id) ? id : p.id;
}

const addB = (m: Record<string, Belief>, k: string, epa: number): void => { const b = m[k] ?? [0, 0]; m[k] = [b[0] + 1, b[1] + epa]; };

/**
 * A live game's film for `team` (0: you) from its play log: its scrimmage snaps on offense into `plays`, its snaps on
 * defense into `defense`, by the EPA the log measured (`fact_play.epa`, hundredths). Tries, kicks and rows without a
 * measured EPA are left out.
 */
export function liveFilmOf(wh: Warehouse, team: 0 | 1, base: GameConfig): LiveFilm {
  const film: LiveFilm = { games: 1, plays: {}, defense: {} };
  const scrimmage = PLAY_KINDS.indexOf('scrimmage');
  for (const r of wh.plays) {
    if (r[COL.kind] !== scrimmage) continue;
    const pid = filmProgramId(wh, r[COL.program]!);
    if (!pid) continue;
    const epa = (r[COL.epa] ?? 0) / 100, sk = situationOf({ down: r[COL.down]!, distance: r[COL.distance]! }, base);
    if (r[COL.offense] === team) {
      addB(film.plays, pid, epa);
      addB(film.plays, `${pid}@${sk}`, epa);
    } else {
      const ck = wh.calls[r[COL.call]!];
      if (ck === undefined) continue;
      const c = callOfKey(ck), key = `${c.coverage}+${c.blitzers}`;
      addB(film.defense, `${key}|${pid}`, epa);
      addB(film.defense, `${key}@${sk}`, epa);
    }
  }
  return film;
}

export const liveFilmsOf = (state: FranchiseState, cfg: LiveFilmConfig = LIVE_FILM): LiveFilms | null => {
  const v = state.extra?.[cfg.key];
  return v && typeof v === 'object' ? (v as LiveFilms) : null;
};

const merge = (a: Record<string, Belief>, b: Readonly<Record<string, Belief>>, w = 1): Record<string, Belief> => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) { const o = out[k] ?? [0, 0]; out[k] = [o[0] + v[0] * w, o[1] + v[1] * w]; }
  return out;
};

/** The franchise with a game's film added to `team`'s year (the newest `maxYears` years kept), each side's counted at the speed the league learns at now (./adapt/speed.ts). `onTape`: a season game, whose film the season's tape has too. */
export function addLiveFilm(state: FranchiseState, team: TeamId, film: LiveFilm, cfg: LiveFilmConfig = LIVE_FILM, onTape = false): FranchiseState {
  const all: LiveFilms = { ...(liveFilmsOf(state, cfg) ?? {}) };
  const year = String(state.clock.year), mine = { ...(all[team] ?? {}) }, was = mine[year];
  const r = ratesOf(state);
  if (!isNormal(r)) film = { ...film, plays: r.offense ? merge({}, film.plays, r.offense) : {}, defense: r.defense ? merge({}, film.defense, r.defense) : {} };
  const { plays, defense } = film, had = was?.taped, taped = onTape ? { plays: merge(had?.plays ?? {}, plays), defense: merge(had?.defense ?? {}, defense) } : had;
  mine[year] = { ...(was ? { ...was, games: was.games + film.games, plays: merge(was.plays, plays), defense: merge(was.defense, defense) } : film), ...(taped ? { taped } : {}) };
  const years = Object.keys(mine).map(Number).sort((x, y) => y - x);
  // A year that hasn't aged on a side (`held`) isn't old yet.
  years.forEach((y, i) => { if (i - Math.max(0, ...(mine[String(y)]!.held ?? [])) >= cfg.maxYears) delete mine[String(y)]; });
  all[team] = mine;
  return { ...state, extra: { ...state.extra, [cfg.key]: all } };
}

/**
 * The films a year on, in a league set to anything but Normal (./adapt/speed.ts): a year ages a side's film by its rate
 * (at 0 it doesn't fade, at 2 it fades two years' worth), kept as the years it has not aged (`LiveFilm.held`).
 */
export function agedLiveFilm(state: FranchiseState, cfg: LiveFilmConfig = LIVE_FILM): FranchiseState {
  const r = ratesOf(state), all = liveFilmsOf(state, cfg);
  if (isNormal(r) || !all) return state;
  const older = (f: LiveFilm): LiveFilm => ({ ...f, held: [(f.held?.[0] ?? 0) + 1 - r.offense, (f.held?.[1] ?? 0) + 1 - r.defense] });
  return { ...state, extra: { ...state.extra, [cfg.key]: Object.fromEntries(Object.entries(all).map(([t, years]) => [t, Object.fromEntries(Object.entries(years).map(([y, f]) => [y, older(f)]))])) } };
}

/** A staff with its team's live film added, each year's faded by how long ago it was played (`year`: the season now). */
export function withLiveFilm(staff: TeamStaff, films: Readonly<Record<string, LiveFilm>> | undefined, year: number, cfg: LiveFilmConfig = LIVE_FILM): TeamStaff {
  if (!films || !Object.keys(films).length) return staff;
  let beliefs = staff.beliefs, defense = staff.defense, callFilm = staff.callFilm;
  for (const [y, f] of Object.entries(films)) {
    const at = (held = 0): number => cfg.weight * Math.pow(cfg.keep, Math.max(0, year - Number(y) - held)), w = at(f.held?.[0]), wd = at(f.held?.[1]);
    beliefs = merge(beliefs, f.plays, w);
    defense = merge(defense, f.defense, wd);
    if (callFilm) callFilm = merge(callFilm, f.defense, w);
  }
  return { ...staff, beliefs, defense, ...(callFilm ? { callFilm } : {}) };
}

/** Films without what the season's tape has too (`LiveFilm.taped`): what a staff that studies the tape has still to add. */
export const untaped = (films: Readonly<Record<string, LiveFilm>> | undefined): Readonly<Record<string, LiveFilm>> | undefined =>
  films && Object.fromEntries(Object.entries(films).map(([y, f]) => [y, f.taped ? { ...f, plays: merge(f.plays, f.taped.plays, -1), defense: merge(f.defense, f.taped.defense, -1) } : f]));

/** Every staff with its team's live film the league's tape doesn't have (`coachingOf`): the same object when no team has any. */
export function staffsWithLiveFilm(staffs: Record<TeamId, TeamStaff>, films: LiveFilms | null, year: number, cfg: LiveFilmConfig = LIVE_FILM): Record<TeamId, TeamStaff> {
  if (!films || !Object.keys(films).length) return staffs;
  const out: Record<TeamId, TeamStaff> = { ...staffs };
  for (const [t, f] of Object.entries(films)) if (out[t]) out[t] = withLiveFilm(out[t]!, untaped(f), year, cfg);
  return out;
}
