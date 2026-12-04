/**
 * The long-run league test's per-season record: what each play was run for (snaps, EPA summed) straight from the
 * season's film, plus every program the first time it shows up in a run, so families (adapt/family.ts) can be
 * re-derived later with other cut points without re-simulating. The family table and top five stored in a record
 * are the ones the default config gives, kept for reading at a glance; the report recomputes them from the raw part.
 * Pure.
 */
import type { Tape } from '../match';
import type { PlayProgram } from '../adapt/program';
import { DEFAULT_FAMILY_CONFIG, familyOf, type FamilyConfig } from '../adapt/family';

export type RunMode = 'adaptive' | 'control';

/** `[snaps, EPA summed in hundredths]`: the film's own units (match.ts `tapeEpa`), so sums stay exact integers. */
export type SnapsEpa = [number, number];

export interface SeasonRecord {
  v: 1;
  /** The run this season belongs to (`<mode>-<seed>`). */
  league: string;
  mode: RunMode;
  seed: number;
  /** 1 for the run's first season. */
  season: number;
  year: number;
  champion: string | null;
  /** Every offensive snap of the regular season, by program id. */
  plays: Record<string, SnapsEpa>;
  /** Programs seen for the first time in this run this season (the family inputs). */
  programs: Record<string, PlayProgram>;
  /** Derived with the default family config: per family, and the top five by share. */
  families: Record<string, SnapsEpa>;
  top: { family: string; share: number; epa: number }[];
  /** League offensive EPA per play. */
  leagueEpa: number;
  /** Adaptive leagues: how varied the books are after this season's offseason (world.ts `bookStats`). */
  books?: { distinct: number; meanBook: number; overlap: number; invented: number; base: number };
}

/** One season's family table: per family `[snaps, EPA hundredths]`, with the league totals. */
export interface SeasonFamilies {
  season: number;
  year: number;
  families: Record<string, SnapsEpa>;
  snaps: number;
  epa: number;
}

export const perPlay = (l: Readonly<SnapsEpa> | undefined): number => (l && l[0] ? l[1] / 100 / l[0] : 0);
const r3 = (v: number): number => Math.round(v * 1000) / 1000 || 0;

/** The plays of a season's film as `[snaps, EPA hundredths]`, sorted by id (records compare byte for byte). */
export function playsOf(tape: Pick<Tape, 'plays'>): Record<string, SnapsEpa> {
  const out: Record<string, SnapsEpa> = {};
  for (const id of Object.keys(tape.plays).sort()) { const l = tape.plays[id]!; out[id] = [l[0], l[5]]; }
  return out;
}

/** Fold plays into families, given every program by id. A play with no program counts as `unknown`. */
export function familiesOf(plays: Readonly<Record<string, SnapsEpa>>, programs: Readonly<Record<string, PlayProgram>>, cfg: FamilyConfig = DEFAULT_FAMILY_CONFIG): Record<string, SnapsEpa> {
  const out: Record<string, SnapsEpa> = {};
  for (const id of Object.keys(plays).sort()) {
    const p = programs[id], fam = p ? familyOf(p, cfg) : 'unknown', l = plays[id]!, o = out[fam] ?? [0, 0];
    out[fam] = [o[0] + l[0], o[1] + l[1]];
  }
  return Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]!]));
}

/** The top `n` families by share of snaps (ties by name). */
export function topOf(families: Readonly<Record<string, SnapsEpa>>, n: number): { family: string; share: number; epa: number }[] {
  const total = Object.values(families).reduce((x, l) => x + l[0], 0) || 1;
  return Object.entries(families).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1)).slice(0, n)
    .map(([family, l]) => ({ family, share: r3(l[0] / total), epa: r3(perPlay(l)) }));
}

export interface RecordInput {
  league: string; mode: RunMode; seed: number; season: number; year: number; champion: string | null;
  tape: Pick<Tape, 'plays'>;
  /** Every program that could have been called this season (books, lore; the base book for a control league). */
  programs: Readonly<Record<string, PlayProgram>>;
  /** Program ids already written by earlier records of this run. */
  seen: ReadonlySet<string>;
  books?: SeasonRecord['books'];
  topN?: number;
}

export function seasonRecord(o: RecordInput): SeasonRecord {
  const plays = playsOf(o.tape), programs: Record<string, PlayProgram> = {};
  for (const id of Object.keys(plays)) if (!o.seen.has(id) && o.programs[id]) programs[id] = o.programs[id]!;
  const families = familiesOf(plays, o.programs);
  const snaps = Object.values(plays).reduce((x, l) => x + l[0], 0), epa = Object.values(plays).reduce((x, l) => x + l[1], 0);
  return {
    v: 1, league: o.league, mode: o.mode, seed: o.seed, season: o.season, year: o.year, champion: o.champion,
    plays, programs, families, top: topOf(families, o.topN ?? 5), leagueEpa: r3(perPlay([snaps, epa])),
    ...(o.books ? { books: o.books } : {}),
  };
}

/** Re-derive every season's family table from a run's records (in season order), with any family config. */
export function deriveFamilies(records: readonly SeasonRecord[], cfg: FamilyConfig = DEFAULT_FAMILY_CONFIG): SeasonFamilies[] {
  const programs: Record<string, PlayProgram> = {};
  return [...records].sort((a, b) => a.season - b.season).map((r) => {
    Object.assign(programs, r.programs);
    const families = familiesOf(r.plays, programs, cfg);
    const vals = Object.values(r.plays);
    return { season: r.season, year: r.year, families, snaps: vals.reduce((x, l) => x + l[0], 0), epa: vals.reduce((x, l) => x + l[1], 0) };
  });
}
