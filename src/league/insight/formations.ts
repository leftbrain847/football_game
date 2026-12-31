/**
 * Formations and their history: every play is called from one, so a formation's first snap, the teams that took it up
 * after and how much of the league's football it was are counted from the plays the league keeps (each season's film
 * and each team's first snap of a play), for as long as it has run. A formation is a line-up's shape as the Film
 * Room names it (filmroom/packages.ts) without the small shifts it tells apart: receivers wide to each side, backs and
 * tight ends. Offense only: a defense lines up to what it sees, so its shapes have no inventor worth naming. Pure.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { presnapSpots } from '../../../engine/src';
import { baseBook, type PlayProgram } from '../adapt/program';
import type { SeasonSummary } from '../history';
import { DEFAULT_PACKAGE_CONFIG, lookOf, nameOf } from '../filmroom';
import { leagueBase, playConfig, PLAY_VIEW } from '../playview';
import type { SeasonRollup } from '../warehouse';

/** A man's spot, yards across from the ball and behind the line. */
export interface Spot { role: string; across: number; off: number }
/** A team's first snap of it: `week` -1 when the log doesn't say. */
export interface FormationUse { team: string; season: number; week: number }
export interface FormationSeason { season: number; snaps: number; /** Of the league's snaps, 0 to 1. */ share: number; /** Teams that ran it (null: in the standard book, which isn't counted by team). */ teams: number | null }
export interface FormationPlay { id: string; name: string; snaps: number }

export interface Formation {
  /** Its name, which is also its key. */
  name: string;
  /** A play in the book every team started with lines up in it: nobody came up with it. */
  standard: boolean;
  /** The teams that ran it, in the order they first did: the first is who it came from. Empty when `standard`. */
  users: FormationUse[];
  seasons: FormationSeason[];
  snaps: number;
  /** Points added a snap, all time. */
  epa: number;
  /** Its plays, the most run first. */
  plays: FormationPlay[];
  /** The line-up, from its most-run play. */
  spots: Spot[];
}

/** The teams it came from: the first to run it, and any that first ran it the same week (nobody can say who was first of those). */
export const firstsOf = (f: Pick<Formation, 'users'>): FormationUse[] => f.users.filter((u, i) => i === 0 || (u.week >= 0 && u.season === f.users[0]!.season && u.week === f.users[0]!.week));

export interface FormationInput {
  history: readonly Pick<SeasonSummary, 'year' | 'tape'>[];
  rollups: readonly Pick<SeasonRollup, 'season' | 'programTeams'>[];
  /** Every play by id the caller can name (the league's lore, and any it forgot, from the seasons' logs). */
  programs: Readonly<Record<string, PlayProgram>>;
  rules?: DeepPartial<GameConfig>;
}
export interface Formations {
  /** The most-run first. */
  rows: Formation[];
  /** Plays run that nobody can name any more: not counted. */
  unknown: number;
  /** Seasons whose first snaps by team aren't there to read, so an earlier team may be missing. */
  unread: number[];
}

const NO_VARIANTS = { ...DEFAULT_PACKAGE_CONFIG, names: { ...DEFAULT_PACKAGE_CONFIG.names, variants: [] } };
/** A rollup's program key as a program id (null: the engine's own play, in the standard book). */
const idOf = (key: string): string | null => (key.startsWith('p:') ? key.slice(2) : null);

/** The standard book by both names the film uses: `base.<id>`, and the bare engine id of a league where nobody invents. */
const STANDARD = (): Record<string, PlayProgram> => Object.fromEntries(baseBook().flatMap((p) => [[p.id, p], [p.id.replace(/^base\./, ''), p]]));

/** Where a play's offense lines up, and the shape's name. Null: it can't be lined up under these rules. */
export function formationOfPlay(p: PlayProgram, base: GameConfig): { name: string; spots: Spot[] } | null {
  try {
    const { config } = playConfig(p, base), f = presnapSpots(config, { ...PLAY_VIEW.situation, seed: PLAY_VIEW.seeds[0]! });
    const spots = f.spots.filter((d) => d.side === 'offense').map((d) => ({ slot: d.id, role: d.role, side: 'off' as const, across: Math.round((d.pos.x - f.spotX) * 100) / 100, off: Math.round((f.losY - d.pos.y) * 100) / 100 }));
    const look = lookOf(spots, 'off');
    return look && { name: nameOf(look, NO_VARIANTS), spots: spots.map(({ role, across, off }) => ({ role, across, off })) };
  } catch { return null; }
}

/** The plays run in these seasons that `programs` and the standard book can't name, with the seasons they were run in. */
export function unnamedPlays(o: Pick<FormationInput, 'history' | 'rollups' | 'programs'>): Map<string, number[]> {
  const std = STANDARD(), out = new Map<string, number[]>();
  const see = (id: string, season: number): void => { if (std[id] || o.programs[id]) return; const at = out.get(id); if (!at) out.set(id, [season]); else if (!at.includes(season)) at.push(season); };
  for (const h of o.history) for (const id of Object.keys(h.tape.plays)) see(id, h.year);
  for (const r of o.rollups) for (const key of Object.keys(r.programTeams)) { const id = idOf(key); if (id !== null) see(id, r.season); }
  return out;
}

export function formationsOf(o: FormationInput): Formations {
  const base = leagueBase(o.rules ?? {}), std = STANDARD(), of = new Map<string, { name: string; spots: Spot[] } | null>();
  const at = (id: string): { name: string; spots: Spot[] } | null => {
    if (!of.has(id)) { const p = o.programs[id] ?? std[id]; of.set(id, p ? formationOfPlay(p, base) : null); }
    return of.get(id)!;
  };
  interface Acc { standard: boolean; users: FormationUse[]; seen: Set<string>; bySeason: Map<number, { snaps: number; teams: Set<string> }>; snaps: number; epa: number; plays: Map<string, number> }
  const acc = new Map<string, Acc>();
  const get = (name: string): Acc => { let a = acc.get(name); if (!a) acc.set(name, (a = { standard: false, users: [], seen: new Set(), bySeason: new Map(), snaps: 0, epa: 0, plays: new Map() })); return a; };
  const year = (a: Acc, s: number): { snaps: number; teams: Set<string> } => { let y = a.bySeason.get(s); if (!y) a.bySeason.set(s, (y = { snaps: 0, teams: new Set() })); return y; };
  for (const id of new Set(Object.values(std).map((p) => p.id))) { const f = at(id); if (f) get(f.name).standard = true; }

  const totals = new Map<number, number>(), history = [...o.history].sort((a, b) => a.year - b.year);
  for (const h of history) for (const [id, l] of Object.entries(h.tape.plays)) {
    totals.set(h.year, (totals.get(h.year) ?? 0) + l[0]);
    const f = at(id);
    if (!f || !l[0]) continue;
    const a = get(f.name);
    year(a, h.year).snaps += l[0];
    a.snaps += l[0]; a.epa += l[5];
    a.plays.set(id, (a.plays.get(id) ?? 0) + l[0]);
  }
  // Who ran it, in order: each season's first snaps, in the order they were played.
  for (const r of [...o.rollups].sort((a, b) => a.season - b.season)) {
    const firsts = Object.entries(r.programTeams).flatMap(([key, list]) => { const id = idOf(key), f = id === null ? null : at(id); return f ? list.map(([team, week, , row]) => ({ name: f.name, team, week, row })) : []; }).sort((a, b) => a.row - b.row);
    for (const x of firsts) {
      const a = get(x.name);
      year(a, r.season).teams.add(x.team);
      if (!a.seen.has(x.team)) { a.seen.add(x.team); a.users.push({ team: x.team, season: r.season, week: x.week }); }
    }
  }
  const nameOfPlay = (id: string): string => (o.programs[id] ?? std[id])?.name ?? id;
  const rows = [...acc.entries()].filter(([, a]) => a.snaps > 0).map(([name, a]): Formation => {
    const plays = [...a.plays.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).map(([id, snaps]) => ({ id, name: nameOfPlay(id), snaps }));
    // A season without a line had no snap of it: a zero, so the chart falls to the floor instead of skipping the year.
    const seasons = history.map((h): FormationSeason => { const y = a.bySeason.get(h.year), all = totals.get(h.year) ?? 0; return { season: h.year, snaps: y?.snaps ?? 0, share: all ? (y?.snaps ?? 0) / all : 0, teams: a.standard ? null : y?.teams.size ?? 0 }; });
    return { name, standard: a.standard, users: a.standard ? [] : a.users, seasons, snaps: a.snaps, epa: a.epa / 100 / a.snaps, plays, spots: at(plays[0]!.id)!.spots };
  }).sort((x, y) => y.snaps - x.snaps || (x.name < y.name ? -1 : 1));
  const read = new Set(o.rollups.map((r) => r.season));
  return { rows, unknown: unnamedPlays(o).size, unread: history.map((h) => h.year).filter((y) => !read.has(y)) };
}
