/**
 * Who made the league what it became, as plain data: the season's players by position and each player's career (from
 * the player-season rows), the staffs (what each invented, who copied first, their style settings, every season's
 * playbook beyond the standard book), a play's whole lineage (parent → children → the teams that copied each), and
 * for each era the teams, staffs and players most responsible. Counted from the copy graph (`copyGraph`), the playbook
 * lore, the rollups' EPA and the player lines; nothing is guessed. Pure.
 */
import { familyOf } from '../adapt/family';
import type { PlayLore } from '../adapt/learn';
import type { AlmanacSource } from '../almanac';
import { copyGraph, epaPerPlay, shareIn, type CopyEdge, type ProgramSpread, type SeasonRollup } from '../warehouse';
import { simVocabulary, type PlayerSeasonRow, type SeasonLine, type Vocabulary } from './source';
import type { Era } from './model';
import { roleLabel } from '../production/role';

const SIM = simVocabulary(null);
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

export const PEOPLE_CONFIG = {
  /** Players on a season's board for a position. */
  boardTop: 10,
  /** Teams and players named as an era's people. */
  eraTop: 3,
  /** An offensive snap share a team needs in an era to rank as one of its best offenses (of the league's snaps). */
  eraMinShare: 0.02,
  /** A reign this many seasons or longer is looked into for sub-eras. */
  subEraMin: 6,
  /** A challenger's rise and fall: the seasons its share stood at or above this fraction of its peak. */
  subEraRatio: 0.5,
  /** The leader's share moving this much (of all snaps) from one season to the next is a shift worth naming. */
  shiftShare: 0.06,
  /** Inside a reign, another concept's share moving this much (first third to last) is named. */
  moverShare: 0.02,
};
export type PeopleConfig = typeof PEOPLE_CONFIG;

// --- players ----------------------------------------------------------------------------------------------------------

export type StatId = 'passing_yards' | 'passing_tds' | 'interceptions' | 'completions' | 'attempts' | 'carries' | 'rushing_yards' | 'rushing_tds'
  | 'receptions' | 'receiving_yards' | 'receiving_tds' | 'def_tackles' | 'def_sacks' | 'def_interceptions' | 'broken_tackles' | 'fg_made' | 'fg_att' | 'punts' | 'punt_yards' | 'fantasy_points_ppr';

/** Short column words for each stat. */
export const STAT_WORDS: Record<StatId, { short: string; long: string }> = {
  passing_yards: { short: 'Pass yds', long: 'Passing yards' }, passing_tds: { short: 'Pass TD', long: 'Passing touchdowns' },
  interceptions: { short: 'INT', long: 'Interceptions thrown' }, completions: { short: 'Cmp', long: 'Completions' }, attempts: { short: 'Att', long: 'Pass attempts' },
  carries: { short: 'Car', long: 'Carries' }, rushing_yards: { short: 'Rush yds', long: 'Rushing yards' }, rushing_tds: { short: 'Rush TD', long: 'Rushing touchdowns' },
  receptions: { short: 'Rec', long: 'Receptions' }, receiving_yards: { short: 'Rec yds', long: 'Receiving yards' }, receiving_tds: { short: 'Rec TD', long: 'Receiving touchdowns' },
  def_tackles: { short: 'Tkl', long: 'Tackles' }, def_sacks: { short: 'Sacks', long: 'Sacks' }, def_interceptions: { short: 'INT', long: 'Interceptions' },
  broken_tackles: { short: 'Broken', long: 'Broken tackles' }, fg_made: { short: 'FG', long: 'Field goals made' }, fg_att: { short: 'FGA', long: 'Field goals tried' },
  punts: { short: 'Punts', long: 'Punts' }, punt_yards: { short: 'Punt yds', long: 'Punting yards' },
  fantasy_points_ppr: { short: 'Fantasy', long: 'Fantasy points (PPR)' },
};

/** A board: the positions it covers, the stat it ranks by and the columns it shows (the rank stat first). `anyone`: whoever did it is on it, whatever his position (a quarterback who kicks). */
export interface PositionGroup { id: string; label: string; positions: readonly string[]; anyone?: true; columns: readonly StatId[] }
export const POSITION_GROUPS: readonly PositionGroup[] = [
  { id: 'QB', label: 'Quarterbacks', positions: ['QB'], columns: ['passing_yards', 'passing_tds', 'interceptions', 'rushing_yards'] },
  { id: 'RB', label: 'Running backs', positions: ['RB'], columns: ['rushing_yards', 'rushing_tds', 'carries', 'broken_tackles'] },
  { id: 'WR', label: 'Receivers', positions: ['WR'], columns: ['receiving_yards', 'receptions', 'receiving_tds'] },
  { id: 'TE', label: 'Tight ends', positions: ['TE'], columns: ['receiving_yards', 'receptions', 'receiving_tds'] },
  { id: 'DL', label: 'Pass rush', positions: ['DE', 'DT'], columns: ['def_sacks', 'def_tackles'] },
  { id: 'LB', label: 'Linebackers', positions: ['LB'], columns: ['def_tackles', 'def_sacks', 'def_interceptions'] },
  { id: 'DB', label: 'Secondary', positions: ['CB', 'S'], columns: ['def_interceptions', 'def_tackles'] },
  { id: 'K', label: 'Kickers', positions: ['K'], anyone: true, columns: ['fg_made', 'fg_att'] },
  { id: 'P', label: 'Punters', positions: ['P'], anyone: true, columns: ['punt_yards', 'punts'] },
];

export const statOf = (r: PlayerSeasonRow, k: StatId): number => { const v = (r as unknown as Record<string, unknown>)[k]; return typeof v === 'number' && Number.isFinite(v) ? v : 0; };
/** Is a man at this position on the board? */
const covers = (g: PositionGroup, position: string): boolean => !!g.anyone || g.positions.includes(position);
export const groupOf = (position: string): PositionGroup | null => POSITION_GROUPS.find((g) => g.positions.includes(position)) ?? null;

export interface BoardLine { player_id: string; name: string; position: string; team: string; games: number; age: number | null; values: number[] }
export interface PositionBoard { group: PositionGroup; rows: BoardLine[] }

/** A season's best at one position group, by its first column (ties by id). */
export function positionBoard(rows: readonly PlayerSeasonRow[], group: PositionGroup, top: number = PEOPLE_CONFIG.boardTop): PositionBoard {
  const by = group.columns[0]!;
  return {
    group,
    rows: rows.filter((r) => covers(group, r.position) && statOf(r, by) > 0)
      .sort((a, b) => statOf(b, by) - statOf(a, by) || (a.player_id < b.player_id ? -1 : 1)).slice(0, top)
      .map((r) => ({ player_id: r.player_id, name: r.player_name, position: r.position, team: r.recent_team, games: r.games, age: r.age ?? null, values: group.columns.map((c) => statOf(r, c)) })),
  };
}

export interface CareerLine {
  season: number;
  team: string;
  position: string;
  games: number;
  age: number | null;
  /** The group's columns that season. */
  values: number[];
  /** His place on that season's board for his group (1 = led the league), or null when off the board's stat. */
  rank: number | null;
  /** His team won the title that season. */
  champion: boolean;
}
export interface Career {
  player_id: string;
  name: string;
  /** The role he played in his last season, and "RB (DE)" with his listed position alongside when they differ. */
  position: string;
  label: string;
  group: PositionGroup | null;
  seasons: CareerLine[];
  /** The group's columns summed over the career. */
  totals: number[];
  /** Seasons he led the league in the group's rank stat. */
  led: number[];
  /** His best season by the rank stat, or null. */
  best: CareerLine | null;
  teams: string[];
}

/** A player's career from the seasons' rows (any seasons the host has; each season's whole rows, for his rank). */
export function careerOf(seasons: readonly { season: number; rows: readonly PlayerSeasonRow[] }[], id: string, lines: readonly SeasonLine[] = []): Career | null {
  const mine = [...seasons].sort((a, b) => a.season - b.season).flatMap((s) => {
    const r = s.rows.find((x) => x.player_id === id);
    return r ? [{ s, r }] : [];
  });
  if (!mine.length) return null;
  const last = mine[mine.length - 1]!.r, group = groupOf(last.position), cols = group?.columns ?? [];
  const champ = new Map(lines.map((l) => [l.season, l.champion]));
  const out: CareerLine[] = mine.map(({ s, r }) => {
    const by = cols[0], v = by ? statOf(r, by) : 0;
    const rank = by && v > 0 && group ? 1 + s.rows.filter((x) => covers(group, x.position) && (statOf(x, by) > v || (statOf(x, by) === v && x.player_id < id))).length : null;
    return { season: s.season, team: r.recent_team, position: r.position, games: r.games, age: r.age ?? null, values: cols.map((c) => statOf(r, c)), rank, champion: champ.get(s.season) === r.recent_team };
  });
  const totals = cols.map((_, i) => out.reduce((x, l) => x + l.values[i]!, 0));
  const best = out.reduce<CareerLine | null>((b, l) => (l.values[0] !== undefined && l.values[0] > 0 && (!b || l.values[0] > b.values[0]!) ? l : b), null);
  const teams: string[] = [];
  for (const l of out) if (teams[teams.length - 1] !== l.team) teams.push(l.team);
  return { player_id: id, name: last.player_name, position: last.position, label: roleLabel(last.position, last.listed_position), group, seasons: out, totals, led: out.filter((l) => l.rank === 1).map((l) => l.season), best, teams };
}

// --- plays and staffs ----------------------------------------------------------------------------------------------

/** A staff's play (or a standard one) as the lore and the copy graph tell it. */
export interface PlayStory {
  id: string;
  /** Its key in the rollups and indexes (`p:<id>`). */
  key: string;
  name: string;
  /** The team whose staff drew it up (null: the standard book). */
  by: string | null;
  /** Drawn up by the user. */
  user: boolean;
  parent: string | null;
  born: number;
  died: number | null;
  family: string;
  peakTeams: number;
  snaps: number;
  /** Teams that ran it after the first, in order (the copy graph; the standard book's plays have none). */
  copies: CopyEdge[];
  first: CopyEdge | null;
}

/** Every play in the lore with its copies. */
export function playStories(lore: Readonly<Record<string, PlayLore>>, spreads: readonly ProgramSpread[] = []): Map<string, PlayStory> {
  const sp = new Map(spreads.map((s) => [s.program, s]));
  const out = new Map<string, PlayStory>();
  for (const id of Object.keys(lore).sort()) {
    const l = lore[id]!, key = `p:${id}`, s = sp.get(key);
    out.set(id, {
      id, key, name: l.program.name || id, by: l.by, user: !!l.user, parent: l.parent ?? null, born: l.born, died: l.died,
      family: familyOf(l.program), peakTeams: l.peakTeams, snaps: l.snaps, copies: s?.adopters ?? [], first: s?.first ?? null,
    });
  }
  return out;
}

export interface LineageNode { play: PlayStory; depth: number; children: LineageNode[] }
export interface Lineage {
  /** The tree from the play's oldest known ancestor down. */
  root: LineageNode;
  /** The ancestors of the play asked about, oldest first (its own id last). */
  path: string[];
  /** Plays in the tree, and how many teams copied any of them. */
  size: number;
  copies: number;
}

/** A play's whole family tree: up its parents to the first, then every descendant, each with its copies. */
export function lineageTree(stories: ReadonlyMap<string, PlayStory>, id: string): Lineage | null {
  const me = stories.get(id);
  if (!me) return null;
  const path = [id];
  for (let cur = me, guard = 0; cur.parent && stories.has(cur.parent) && guard < 1000; guard++) { cur = stories.get(cur.parent)!; path.unshift(cur.id); }
  const kids = new Map<string, PlayStory[]>();
  for (const p of stories.values()) if (p.parent && stories.has(p.parent)) (kids.get(p.parent) ?? kids.set(p.parent, []).get(p.parent)!).push(p);
  for (const list of kids.values()) list.sort((a, b) => a.born - b.born || (a.id < b.id ? -1 : 1));
  let size = 0, copies = 0;
  const seen = new Set<string>();
  const grow = (p: PlayStory, depth: number): LineageNode => {
    seen.add(p.id); size++; copies += p.copies.length;
    return { play: p, depth, children: (kids.get(p.id) ?? []).filter((c) => !seen.has(c.id)).map((c) => grow(c, depth + 1)) };
  };
  return { root: grow(stories.get(path[0]!)!, 0), path, size, copies };
}

export interface StaffStyle { curiosity: number; copycat: number; trust: number; runLean: number; scheme: string | null; schemeMix: { call: string; weight: number }[] }
export interface StaffProfile {
  team: string;
  name: string;
  style: StaffStyle | null;
  /** Plays its staff drew up, oldest first. */
  invented: PlayStory[];
  /** Teams that took up any of its plays (each copy once). */
  copiesEarned: number;
  /** Other staffs' plays it was the first to copy. */
  firstCopies: { play: PlayStory; season: number }[];
  /** Other staffs' plays it took up, by the staff it took them from (most first). */
  copiedFrom: { team: string; plays: number }[];
}

/** The staffs' plays and copies for every team in one pass (`staffProfile` reads one). */
export function staffProfiles(almanac: Pick<AlmanacSource, 'adapt' | 'franchise'> | null, stories: ReadonlyMap<string, PlayStory>, vocab: Vocabulary = SIM): StaffProfile[] {
  const teams = new Set<string>(almanac?.franchise.league.teams.map((t) => t.id) ?? []);
  for (const p of stories.values()) { if (p.by) teams.add(p.by); for (const c of p.copies) teams.add(c.team); }
  return [...teams].sort().map((t) => staffProfile(almanac, stories, t, vocab));
}

export function staffProfile(almanac: Pick<AlmanacSource, 'adapt' | 'franchise'> | null, stories: ReadonlyMap<string, PlayStory>, team: string, vocab: Vocabulary = SIM): StaffProfile {
  const st = almanac?.adapt?.staffs[team]?.style;
  const style: StaffStyle | null = st ? {
    curiosity: r3(st.curiosity), copycat: r3(st.copycat), trust: r3(st.trust), runLean: r3(st.runLean), scheme: st.scheme ?? null,
    schemeMix: Object.entries(st.schemeMix ?? {}).map(([call, w]) => ({ call, weight: r3(w ?? 0) })).sort((a, b) => b.weight - a.weight || (a.call < b.call ? -1 : 1)),
  } : null;
  const all = [...stories.values()];
  const invented = all.filter((p) => p.by === team).sort((a, b) => a.born - b.born || (a.id < b.id ? -1 : 1));
  const firstCopies = all.filter((p) => p.by !== team && p.copies[0]?.team === team).map((p) => ({ play: p, season: p.copies[0]!.season })).sort((a, b) => a.season - b.season || (a.play.id < b.play.id ? -1 : 1));
  const from = new Map<string, number>();
  for (const p of all) if (p.by && p.by !== team && p.copies.some((c) => c.team === team)) from.set(p.by, (from.get(p.by) ?? 0) + 1);
  return {
    team, name: vocab.team(team).name, style, invented, copiesEarned: invented.reduce((x, p) => x + p.copies.length, 0), firstCopies,
    copiedFrom: [...from.entries()].map(([t, n]) => ({ team: t, plays: n })).sort((a, b) => b.plays - a.plays || (a.team < b.team ? -1 : 1)),
  };
}

export interface BookLine { key: string; name: string; origin: 'own' | 'copied' | 'user' | 'other'; from: string | null; born: number | null; family: string | null }

/**
 * The plays a team ran in a season beyond the standard book (the rollup's `programTeams`; the standard book's plays
 * aren't tracked there), each with where it came from: its own staff, the user, or the staff it was copied from.
 */
export function seasonBook(r: SeasonRollup, team: string, stories: ReadonlyMap<string, PlayStory>, vocab: Vocabulary = SIM): BookLine[] {
  return Object.entries(r.programTeams).filter(([, list]) => list.some((x) => x[0] === team)).map(([key]) => {
    const p = key.startsWith('p:') ? stories.get(key.slice(2)) : undefined;
    const origin: BookLine['origin'] = !p ? 'other' : p.user ? 'user' : p.by === team ? 'own' : p.by ? 'copied' : 'other';
    return { key, name: p?.name ?? vocab.program(key), origin, from: p && p.by !== team ? p.by : null, born: p?.born ?? null, family: p?.family ?? null };
  }).sort((a, b) => (a.born ?? 0) - (b.born ?? 0) || (a.key < b.key ? -1 : 1));
}

/** Every season's book size for a team (the plays beyond the standard book it ran). */
export const bookSizes = (rollups: readonly SeasonRollup[], team: string): { season: number; plays: number }[] =>
  [...rollups].sort((a, b) => a.season - b.season).map((r) => ({ season: r.season, plays: Object.values(r.programTeams).filter((l) => l.some((x) => x[0] === team)).length }));

/** The league's defensive schemes each season: how many staffs leaned to each named scheme. */
export function schemeHistory(history: AlmanacSource['history']): { season: number; counts: Record<string, number> }[] {
  return [...history].sort((a, b) => a.year - b.year).flatMap((h) => (h.adapt?.schemes ? [{ season: h.year, counts: { ...h.adapt.schemes } }] : []));
}

// --- an era's people -----------------------------------------------------------------------------------------------

export interface EraPeople {
  from: number;
  to: number;
  family: string | null;
  /** Staffs whose plays in the era's family carried it: their inventions in it born by the era's end, by snaps. */
  pioneers: { team: string; play: PlayStory }[];
  /** Staffs whose plays in the family the most teams copied (by the era's end). */
  spreaders: { team: string; copies: number; plays: number }[];
  /** The first teams to copy a play in the family. */
  firstCopiers: { team: string; plays: number }[];
  /** The era's best offenses: points added a play (EPA) over its seasons, with enough snaps. */
  offenses: { team: string; epa: number; snaps: number }[];
  /** The era's stars by position: the group's rank stat summed over its seasons (only when player rows were given). */
  players: { group: PositionGroup; player_id: string; name: string; team: string; value: number; seasons: number }[];
}

export function eraPeople(era: Pick<Era, 'from' | 'to' | 'family'>, rollups: readonly SeasonRollup[], stories: ReadonlyMap<string, PlayStory>,
  playerRows: readonly { season: number; rows: readonly PlayerSeasonRow[] }[] = [], cfg: PeopleConfig = PEOPLE_CONFIG): EraPeople {
  const inFam = [...stories.values()].filter((p) => era.family !== null && p.family === era.family && p.by && p.born <= era.to);
  const pioneers = [...inFam].sort((a, b) => b.snaps - a.snaps || a.born - b.born || (a.id < b.id ? -1 : 1)).slice(0, cfg.eraTop).map((p) => ({ team: p.by!, play: p }));
  const spread = new Map<string, { copies: number; plays: number }>(), firsts = new Map<string, number>();
  for (const p of inFam) {
    const n = p.copies.filter((c) => c.season <= era.to).length;
    const s = spread.get(p.by!) ?? { copies: 0, plays: 0 };
    s.copies += n; s.plays++; spread.set(p.by!, s);
    const f = p.copies[0];
    if (f && f.season <= era.to) firsts.set(f.team, (firsts.get(f.team) ?? 0) + 1);
  }
  const sub = rollups.filter((r) => r.season >= era.from && r.season <= era.to);
  const all = sub.reduce((x, r) => x + r.total[0], 0), off = new Map<string, [number, number]>();
  for (const r of sub) for (const [t, l] of Object.entries(r.cubes.off)) { const o = off.get(t) ?? [0, 0]; o[0] += l[0]; o[1] += l[1]; off.set(t, o); }
  const offenses = [...off.entries()].filter(([, l]) => all && l[0] / all >= cfg.eraMinShare)
    .map(([team, l]) => ({ team, epa: r3(epaPerPlay([l[0], l[1], 0, 0])), snaps: l[0] })).sort((a, b) => b.epa - a.epa || (a.team < b.team ? -1 : 1)).slice(0, cfg.eraTop);
  const players: EraPeople['players'] = [];
  const rows = playerRows.filter((s) => s.season >= era.from && s.season <= era.to);
  if (rows.length) {
    for (const g of POSITION_GROUPS.filter((x) => ['QB', 'RB', 'WR'].includes(x.id))) {
      const sum = new Map<string, { name: string; team: string; value: number; seasons: number }>();
      for (const s of rows) for (const r of s.rows) {
        if (!g.positions.includes(r.position)) continue;
        const v = statOf(r, g.columns[0]!);
        if (!v) continue;
        const e = sum.get(r.player_id) ?? { name: r.player_name, team: r.recent_team, value: 0, seasons: 0 };
        e.value += v; e.seasons++; e.team = r.recent_team; e.name = r.player_name;
        sum.set(r.player_id, e);
      }
      const best = [...sum.entries()].sort((a, b) => b[1].value - a[1].value || (a[0] < b[0] ? -1 : 1))[0];
      if (best) players.push({ group: g, player_id: best[0], ...best[1] });
    }
  }
  return {
    from: era.from, to: era.to, family: era.family, pioneers,
    spreaders: [...spread.entries()].map(([team, s]) => ({ team, ...s })).filter((s) => s.copies > 0).sort((a, b) => b.copies - a.copies || (a.team < b.team ? -1 : 1)).slice(0, cfg.eraTop),
    firstCopiers: [...firsts.entries()].map(([team, plays]) => ({ team, plays })).sort((a, b) => b.plays - a.plays || (a.team < b.team ? -1 : 1)).slice(0, cfg.eraTop),
    offenses, players,
  };
}

/** The staffs most responsible across the whole record: plays invented, teams that copied them, first copies. */
export function innovators(profiles: readonly StaffProfile[], top: number = PEOPLE_CONFIG.eraTop * 2): StaffProfile[] {
  return [...profiles].filter((p) => p.invented.length || p.firstCopies.length)
    .sort((a, b) => b.copiesEarned - a.copiesEarned || b.invented.length - a.invented.length || b.firstCopies.length - a.firstCopies.length || (a.team < b.team ? -1 : 1)).slice(0, top);
}

// --- sub-eras ------------------------------------------------------------------------------------------------------

export interface SubEra {
  from: number;
  to: number;
  family: string;
  /** The leader's share: first season, its peak, its low, last season. */
  leader: { start: number; peak: { season: number; share: number }; low: { season: number; share: number }; end: number };
  /** The concept that ran second most seasons of the reign: when it rose, peaked and fell back (null: still up at the end). */
  challenger: { key: string; seasonsSecond: number; rise: number; peak: { season: number; share: number }; fall: number | null } | null;
  /** Seasons the leader's share moved by `shiftShare` or more from the season before. */
  shifts: { season: number; from: number; to: number }[];
  /** Each season's share of the leader and the challenger (for the chart). */
  trend: { season: number; leader: number; challenger: number | null }[];
  /** The other concepts whose share moved most from the reign's first third to its last (up first, then down). */
  movers: { key: string; from: number; to: number }[];
}

/** Inside a long reign: the leader's share over it, the #2 concept's rise and fall, and the sharp shifts. */
export function subEra(rollups: readonly SeasonRollup[], era: Pick<Era, 'from' | 'to' | 'family' | 'kind'>, cfg: PeopleConfig = PEOPLE_CONFIG): SubEra | null {
  if (era.kind !== 'reign' || !era.family || era.to - era.from + 1 < cfg.subEraMin) return null;
  const sub = [...rollups].filter((r) => r.season >= era.from && r.season <= era.to).sort((a, b) => a.season - b.season);
  if (!sub.length) return null;
  const fam = era.family, sh = sub.map((r) => ({ season: r.season, share: r3(shareIn(r, 'family', fam)) }));
  const peak = sh.reduce((a, b) => (b.share > a.share ? b : a)), low = sh.reduce((a, b) => (b.share < a.share ? b : a));
  const second = new Map<string, number>();
  for (const r of sub) {
    const k = Object.entries(r.cubes.family).filter(([f]) => f !== fam).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
    if (k) second.set(k, (second.get(k) ?? 0) + 1);
  }
  const ch = [...second.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  let challenger: SubEra['challenger'] = null;
  if (ch) {
    const cs = sub.map((r) => ({ season: r.season, share: r3(shareIn(r, 'family', ch[0])) }));
    const cp = cs.reduce((a, b) => (b.share > a.share ? b : a)), bar = cp.share * cfg.subEraRatio;
    const rise = cs.find((x) => x.share >= bar)!.season;
    const fall = cs.find((x) => x.season > cp.season && x.share < bar)?.season ?? null;
    challenger = { key: ch[0], seasonsSecond: ch[1], rise, peak: cp, fall };
  }
  const shifts = sh.slice(1).flatMap((x, i) => (Math.abs(x.share - sh[i]!.share) >= cfg.shiftShare ? [{ season: x.season, from: sh[i]!.share, to: x.share }] : []));
  const third = Math.max(1, Math.floor(sub.length / 3)), pool = (rs: SeasonRollup[]): Map<string, number> => {
    const m = new Map<string, number>(), n = rs.reduce((x, r) => x + r.total[0], 0) || 1;
    for (const r of rs) for (const [k, l] of Object.entries(r.cubes.family)) if (k !== fam) m.set(k, (m.get(k) ?? 0) + l[0] / n);
    return m;
  };
  const a = pool(sub.slice(0, third)), b = pool(sub.slice(-third));
  const moved = [...new Set([...a.keys(), ...b.keys()])].map((k) => ({ key: k, from: r3(a.get(k) ?? 0), to: r3(b.get(k) ?? 0) })).filter((m) => Math.abs(m.to - m.from) >= cfg.moverShare);
  const movers = [...moved.filter((m) => m.to > m.from).sort((x, y) => y.to - y.from - (x.to - x.from) || (x.key < y.key ? -1 : 1)).slice(0, cfg.eraTop),
    ...moved.filter((m) => m.to < m.from).sort((x, y) => x.to - x.from - (y.to - y.from) || (x.key < y.key ? -1 : 1)).slice(0, cfg.eraTop)];
  const trend = sub.map((r, i) => ({ season: r.season, leader: sh[i]!.share, challenger: ch ? r3(shareIn(r, 'family', ch[0])) : null }));
  return { from: era.from, to: era.to, family: fam, leader: { start: sh[0]!.share, peak, low, end: sh[sh.length - 1]!.share }, challenger, shifts, trend, movers };
}

/** The copy graph and the lore together, from what a source has (no lore: an empty map). */
export const storiesOf = (rollups: readonly SeasonRollup[], almanac: Pick<AlmanacSource, 'adapt'> | null): Map<string, PlayStory> =>
  playStories(almanac?.adapt?.lore ?? {}, copyGraph(rollups));
