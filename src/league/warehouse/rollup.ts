/**
 * Season rollups: a few kilobytes per season, kept forever, so 600 seasons of "what was run, by whom, how well" read
 * without opening a single play. Built from a season's index (scrimmage snaps only; tries are left out, as the
 * league's tape does). Each cube is a line per key: [snaps, EPA (hundredths, summed), yards, successes]; share is
 * snaps over the season's total. Across seasons: family lifecycles, the copy graph (who ran a program first and when
 * each team took it up), and the flags the storage keeps forever (`keep`). Facts counted from the snaps; pure.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { decodeJson, encodeJson } from './bits';
import { DEFAULT_INDEX_CONFIG, DEFAULT_ROLLUP_CONFIG, type IndexConfig, type RollupConfig } from './config';
import { MOVE_KINDS } from '../../../engine/src/config/moves';
import { AFTER_NONE, binLb, PLAY_TYPES, type Dictionary, type SeasonIndex } from './season_index';

/** [snaps, EPA in hundredths (summed), yards (summed), successes] */
export type Line = [number, number, number, number];
export const emptyLine = (): Line => [0, 0, 0, 0];
export const epaPerPlay = (l: Readonly<Line> | undefined): number => (l && l[0] ? l[1] / 100 / l[0] : 0);
export const successRate = (l: Readonly<Line> | undefined): number => (l && l[0] ? l[3] / l[0] : 0);
export const yardsPerPlay = (l: Readonly<Line> | undefined): number => (l && l[0] ? l[2] / l[0] : 0);

/** Where a snap is: the season, the game's week (-1 unknown), its game key, the offense, and its row in the season. */
export interface Pointer { season: number; week: number; game: number; team: string; row: number }

/** The cubes: a line per value of one dimension (or the situation: `down|distance bucket|zone`). */
export const CUBES = ['family', 'call', 'off', 'def', 'body', 'situation', 'type'] as const;
export type Cube = (typeof CUBES)[number];

export interface SeasonRollup {
  v: 1;
  season: number;
  total: Line;
  cubes: Record<Cube, Record<string, Line>>;
  /** Each family's first snap of the season. */
  familyFirst: Record<string, Pointer>;
  /** Copy graph, raw: per program, each team's first snap of it this season ([team, week, game, row]), in row order. */
  programTeams: Record<string, [string, number, number, number][]>;
  /** The season's records. */
  records: { longest: (Pointer & { yards: number }) | null; biggestEpa: (Pointer & { epa: number }) | null };
  /** The rules the season was played under (`LeagueWorld` history). */
  rules: DeepPartial<GameConfig>;
  /**
   * Carrier moves aimed at a man on scrimmage snaps, by `move|offense|defense|body` (`moveCubeKey`): [attempts, the plays'
   * EPA (hundredths, once per attempt), yards after (whole yards from the move to the end of his carry, summed),
   * wins (tackles broken by the move)]. Absent on rollups from before moves were indexed.
   */
  moves?: Record<string, Line>;
  /** Games played (scrimmage snaps seen), and by team: per-game rates. Absent on older rollups. */
  games?: number;
  teamGames?: Record<string, number>;
}

/** The move cube's key, and back. */
export const moveCubeKey = (move: string, off: string, def: string, body: string): string => `${move}|${off}|${def}|${body}`;
export function moveKeyParts(k: string): { move: string; off: string; def: string; body: string } {
  const [move = '', off = '', def = '', body = 'none'] = k.split('|');
  return { move, off, def, body };
}

const add = (into: Record<string, Line>, k: string, snaps: number, epa: number, yards: number, ok: number): void => {
  const l = (into[k] ??= emptyLine());
  l[0] += snaps; l[1] += epa; l[2] += yards; l[3] += ok;
};

/** The body cube's key for an index body value: the bin's weight, or `none`. */
export const bodyKey = (v: number, cfg: IndexConfig = DEFAULT_INDEX_CONFIG): string => { const lb = binLb(v, cfg); return lb === null ? 'none' : String(lb); };

/** A season's rollup from its index. */
export function rollupOf(idx: SeasonIndex, dict: Dictionary, o: { rules?: DeepPartial<GameConfig>; cfg?: RollupConfig; index?: IndexConfig } = {}): SeasonRollup {
  const cfg = o.cfg ?? DEFAULT_ROLLUP_CONFIG, icfg = o.index ?? DEFAULT_INDEX_CONFIG;
  const c = idx.cols, total = emptyLine();
  const cubes = Object.fromEntries(CUBES.map((k) => [k, {}])) as Record<Cube, Record<string, Line>>;
  const familyFirst: Record<string, Pointer> = {}, programTeams: Record<string, [string, number, number, number][]> = {};
  const seenTeam = new Set<string>();
  let longest: SeasonRollup['records']['longest'] = null, biggest: SeasonRollup['records']['biggestEpa'] = null;
  const ptr = (i: number): Pointer => ({ season: idx.season, week: c.week[i]! - 1, game: c.game[i]!, team: dict.teams[c.off[i]!]!, row: i });
  for (let i = 0; i < idx.rows; i++) {
    if (c.down[i] === 0) continue;
    const e = c.epa[i]!, y = c.yards[i]!, ok = c.success[i]!;
    total[0]++; total[1] += e; total[2] += y; total[3] += ok;
    const fam = dict.families[c.family[i]!]!, team = dict.teams[c.off[i]!]!;
    add(cubes.family, fam, 1, e, y, ok);
    add(cubes.call, dict.calls[c.call[i]!]!, 1, e, y, ok);
    add(cubes.off, team, 1, e, y, ok);
    add(cubes.def, dict.teams[c.def[i]!]!, 1, e, y, ok);
    add(cubes.body, bodyKey(c.body[i]!, icfg), 1, e, y, ok);
    add(cubes.situation, `${c.down[i]}|${c.dist[i]}|${c.zone[i]}`, 1, e, y, ok);
    add(cubes.type, PLAY_TYPES[c.type[i]!] ?? 'other', 1, e, y, ok);
    if (!familyFirst[fam]) familyFirst[fam] = ptr(i);
    const prog = dict.programs[c.program[i]!]!;
    if (!cfg.copySkip.some((p) => prog.startsWith(p)) && !seenTeam.has(`${prog}\n${team}`)) {
      seenTeam.add(`${prog}\n${team}`);
      (programTeams[prog] ??= []).push([team, c.week[i]! - 1, c.game[i]!, i]);
    }
    if (!longest || y > longest.yards) longest = { ...ptr(i), yards: y };
    if (!biggest || e > biggest.epa) biggest = { ...ptr(i), epa: e };
  }
  // Games, and each team's.
  const gameTeams = new Map<number, [string, string]>();
  for (let i = 0; i < idx.rows; i++) if (c.down[i] !== 0 && !gameTeams.has(c.game[i]!)) gameTeams.set(c.game[i]!, [dict.teams[c.off[i]!]!, dict.teams[c.def[i]!]!]);
  const teamGames: Record<string, number> = {};
  for (const [a, b] of gameTeams.values()) { teamGames[a] = (teamGames[a] ?? 0) + 1; teamGames[b] = (teamGames[b] ?? 0) + 1; }
  const out: SeasonRollup = { v: 1, season: idx.season, total, cubes, familyFirst, programTeams, records: { longest, biggestEpa: biggest }, rules: o.rules ?? {}, games: gameTeams.size, teamGames };
  if (idx.moves) {
    const m: Record<string, Line> = {}, mc = idx.moves.cols;
    for (let j = 0; j < idx.moves.rows; j++) {
      const i = mc.row[j]!;
      if (c.down[i] === 0) continue;
      const after = mc.after[j]!;
      add(m, moveCubeKey(MOVE_KINDS[mc.move[j]!] ?? '?', dict.teams[c.off[i]!]!, dict.teams[c.def[i]!]!, bodyKey(mc.body[j]!, icfg)), 1, c.epa[i]!, after === AFTER_NONE ? 0 : after, mc.won[j]!);
    }
    out.moves = m;
  }
  return out;
}

/** A key's share of the season's snaps. */
export const shareIn = (r: SeasonRollup, cube: Cube, key: string): number => (r.total[0] ? (r.cubes[cube][key]?.[0] ?? 0) / r.total[0] : 0);

/** A rollup as bytes (the storage's `rollup` chunk) and back. */
export const packRollup = (r: SeasonRollup): Uint8Array => encodeJson(r);
export function unpackRollup(b: Uint8Array): SeasonRollup {
  const r = decodeJson<SeasonRollup>(b);
  if (r.v !== 1) throw new Error(`warehouse: rollup format ${String(r.v)} unknown`);
  return r;
}

const bySeason = (rs: readonly SeasonRollup[]): SeasonRollup[] => [...rs].sort((a, b) => a.season - b.season);

export interface FamilyLifecycle {
  family: string;
  /** Its first snap ever. */
  first: Pointer;
  /** The season of its highest share, and that share. */
  peak: { season: number; share: number };
  /** The first season after the peak whose share fell to `declineRatio` of it (or it wasn't run), or null. */
  declined: number | null;
  /** The last season it was run. */
  last: number;
  /** Its share each season, from `first.season` on. */
  shares: { season: number; share: number }[];
}

/** Every family's life across the rollups. */
export function familyLifecycles(rollups: readonly SeasonRollup[], cfg: RollupConfig = DEFAULT_ROLLUP_CONFIG): FamilyLifecycle[] {
  const rs = bySeason(rollups), out = new Map<string, FamilyLifecycle>();
  for (const r of rs) {
    for (const fam of Object.keys(r.cubes.family).sort()) {
      if (!out.has(fam)) out.set(fam, { family: fam, first: r.familyFirst[fam]!, peak: { season: r.season, share: -1 }, declined: null, last: r.season, shares: [] });
    }
    for (const lc of out.values()) {
      const share = shareIn(r, 'family', lc.family);
      lc.shares.push({ season: r.season, share });
      if (share > 0) lc.last = r.season;
      if (share > lc.peak.share) { lc.peak = { season: r.season, share }; lc.declined = null; }
      else if (lc.declined === null && share <= lc.peak.share * cfg.declineRatio) lc.declined = r.season;
    }
  }
  return [...out.values()].sort((a, b) => a.first.season - b.first.season || a.first.row - b.first.row || (a.family < b.family ? -1 : 1));
}

export interface CopyEdge { team: string; season: number; week: number; game: number; row: number }
export interface ProgramSpread {
  program: string;
  /** The first team to run it, and when. */
  first: CopyEdge;
  /** Every other team's first snap of it, in order. */
  adopters: CopyEdge[];
}

/** The copy graph: who ran each program first and when each other team took it up. */
export function copyGraph(rollups: readonly SeasonRollup[]): ProgramSpread[] {
  const out = new Map<string, { first: CopyEdge; adopters: CopyEdge[]; teams: Set<string> }>();
  for (const r of bySeason(rollups)) {
    for (const [prog, list] of Object.entries(r.programTeams)) {
      for (const [team, week, game, row] of list) {
        const e: CopyEdge = { team, season: r.season, week, game, row };
        const s = out.get(prog);
        if (!s) out.set(prog, { first: e, adopters: [], teams: new Set([team]) });
        else if (!s.teams.has(team)) { s.teams.add(team); s.adopters.push(e); }
      }
    }
  }
  return [...out.entries()].map(([program, s]) => ({ program, first: s.first, adopters: s.adopters })).sort((a, b) => a.first.season - b.first.season || a.first.row - b.first.row);
}

/** A snap the storage keeps forever (its full row and replay inputs), and why. */
export interface Flag {
  kind: 'firstFamily' | 'firstProgram' | 'longestPlay' | 'biggestEpa' | 'starred';
  season: number;
  row: number;
  subject?: string;
  value?: number;
  note?: string;
}

/** What earlier seasons already had: families and programs seen. */
export interface Seen { families: Set<string>; programs: Set<string> }
export const emptySeen = (): Seen => ({ families: new Set(), programs: new Set() });

/** A season's flags given what came before (`seen` is updated): firsts ever, and the season's records. */
export function seasonFlags(r: SeasonRollup, seen: Seen): Flag[] {
  const out: Flag[] = [];
  for (const [fam, p] of Object.entries(r.familyFirst)) if (!seen.families.has(fam)) { seen.families.add(fam); out.push({ kind: 'firstFamily', season: r.season, row: p.row, subject: fam }); }
  for (const [prog, list] of Object.entries(r.programTeams)) if (!seen.programs.has(prog) && list[0]) { seen.programs.add(prog); out.push({ kind: 'firstProgram', season: r.season, row: list[0][3], subject: prog }); }
  if (r.records.longest) out.push({ kind: 'longestPlay', season: r.season, row: r.records.longest.row, value: r.records.longest.yards });
  if (r.records.biggestEpa) out.push({ kind: 'biggestEpa', season: r.season, row: r.records.biggestEpa.row, value: r.records.biggestEpa.epa });
  return out.sort((a, b) => a.row - b.row || (a.kind < b.kind ? -1 : 1));
}

/** Every season's flags in order. */
export function flagsOf(rollups: readonly SeasonRollup[]): Flag[] {
  const seen = emptySeen();
  return bySeason(rollups).flatMap((r) => seasonFlags(r, seen));
}

/** The user stars a snap: kept forever with its note (once per snap). */
export function star(flags: readonly Flag[], at: { season: number; row: number; note?: string }): Flag[] {
  if (flags.some((f) => f.kind === 'starred' && f.season === at.season && f.row === at.row)) return [...flags];
  return [...flags, { kind: 'starred', season: at.season, row: at.row, ...(at.note !== undefined ? { note: at.note } : {}) }];
}
export const unstar = (flags: readonly Flag[], at: { season: number; row: number }): Flag[] => flags.filter((f) => !(f.kind === 'starred' && f.season === at.season && f.row === at.row));

/** The snaps to keep, as (season, row) pairs without repeats. */
export function keepRows(flags: readonly Flag[]): { season: number; row: number }[] {
  const seen = new Set<string>(), out: { season: number; row: number }[] = [];
  for (const f of flags) { const k = `${f.season}:${f.row}`; if (!seen.has(k)) { seen.add(k); out.push({ season: f.season, row: f.row }); } }
  return out.sort((a, b) => a.season - b.season || a.row - b.row);
}
