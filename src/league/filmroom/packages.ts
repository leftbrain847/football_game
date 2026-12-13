/**
 * Packages (#241 Q10, docs/decisions/look_package_scheme.md): a package is a group of lineups that look alike, even
 * when players are a yard off. Each has a name, a birth (the first snap it was seen), the team that invented it (the
 * first to run it) and the teams that took it up after, in order ("who copied it"). One side's eleven make a look; a
 * look is the Q8 alignment quantised to a grid and mirror-normalised (left and right are one look), so the same snap
 * always lands in the same package, whatever else was played. Derived from the play rows, never stored in the log: no
 * schema, pack or fingerprint moves. Pure and deterministic (no clock, no random). Not the engine's defensive
 * "package" (`formation.defensePackageId`, Nickel/Dime), which is a different thing (the decision file renames it later).
 */
import { COL, isKickRow, type Warehouse } from '../playlog';
import { isTryRow, lineupsOf, type Aligned } from './alignment';

/** Package settings; every number and word is here. */
export interface PackageConfig {
  /** The grid a man's spot is rounded to (yards): a look's men are the same if they land in the same cells. */
  grid: { across: number; off: number };
  /** A package is established in a season once it has this many snaps that season (`isEstablished`; J's "about 20"). */
  minSnaps: number;
  names: {
    /** Offense: a WR or TE at least this far across from the ball is "wide" (yards). */
    wideAcrossYds: number;
    /** Offense shapes by wide men to the strong side x the weak side ("3x1"); `fallback` otherwise. */
    shapes: Record<string, string>;
    shapeFallback: string;
    /** Backs by count; `backsMore` past the list (`{n}` = the count). */
    backs: readonly string[];
    backsMore: string;
    /** Tight ends (a WR/TE that is not wide, counted as TE by role) by count; empty for none. `{n}` = the count. */
    tight: string;
    /** Defense: men at least this close to the line (yards beyond it) are the front; at least this deep are deep. */
    frontOffYds: number;
    deepOffYds: number;
    /** Defense shells by deep men; `shellMore` past the list. */
    shells: readonly string[];
    shellMore: string;
    /** A word picked by the id's hash, so looks with the same features read differently. */
    variants: readonly string[];
  };
}

export const DEFAULT_PACKAGE_CONFIG: PackageConfig = {
  grid: { across: 2, off: 2 },
  minSnaps: 20,
  names: {
    wideAcrossYds: 8,
    shapes: { '4x1': 'Quads', '3x1': 'Trips', '3x2': 'Bunch', '2x2': 'Doubles', '2x1': 'Twins', '1x1': 'Pair', '2x0': 'Duo', '1x0': 'Solo', '0x0': 'Tight' },
    shapeFallback: 'Spread {s}x{w}',
    backs: ['Empty', 'Single Back', 'Two Backs'],
    backsMore: '{n} Backs',
    tight: '{n} TE',
    frontOffYds: 2,
    deepOffYds: 8,
    shells: ['Zero', 'One-high', 'Two-high'],
    shellMore: 'Deep {n}',
    variants: ['Ace', 'Bear', 'Cobra', 'Delta', 'Eagle', 'Fox', 'Gale', 'Hawk', 'Iron', 'Jet', 'Kite', 'Lynx', 'Moon', 'Nova', 'Orca', 'Pike'],
  },
};

/** A man's spot in grid cells (`across` right of the ball, `off` off the line, as `Aligned`). */
export interface LookMan { role: string; across: number; off: number }

/** One side's lineup as a package sees it. `id` and `key` are the same for a lineup and its mirror. */
export interface Look { id: string; side: 'off' | 'def'; key: string; men: LookMan[] }

/** Round to a cell on the magnitude, so a spot and its mirror image land in mirror cells (never -0). */
const cell = (v: number, size: number): number => (v < 0 ? -Math.round(-v / size) : Math.round(v / size)) + 0;

const menKey = (men: readonly LookMan[]): string => men.map((m) => `${m.role}@${m.across},${m.off}`).join(';');
const byCell = (a: LookMan, b: LookMan): number => (a.role < b.role ? -1 : a.role > b.role ? 1 : a.across - b.across || a.off - b.off);

/** A 53-bit string hash (cyrb53): the package id from its key. Deterministic, no collisions to speak of at league size. */
function hash53(s: string): number {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** The package id a key has: its side and the hash. */
export const packageIdOf = (side: 'off' | 'def', key: string): string => `${side}-${hash53(key).toString(36)}`;

/** One side's look in a lineup: the men of `side`, quantised, in the orientation whose key sorts first. Null: that side has no men. */
export function lookOf(lineup: readonly Aligned[], side: 'off' | 'def', cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG): Look | null {
  const men = lineup.filter((p) => p.side === side).map((p) => ({ role: p.role, across: cell(p.across, cfg.grid.across), off: cell(p.off, cfg.grid.off) }));
  if (!men.length) return null;
  const a = [...men].sort(byCell), b = men.map((m) => ({ ...m, across: -m.across + 0 })).sort(byCell);
  const ka = menKey(a), kb = menKey(b);
  const [pick, k] = kb < ka ? [b, kb] : [a, ka];
  const key = `${side}|${k}`;
  return { id: packageIdOf(side, key), side, key, men: pick };
}

const fill = (tpl: string, v: Record<string, number>): string => tpl.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

/** A look's name from its features and the config's words: deterministic, and the same for a look and its mirror. */
export function nameOf(look: Look, cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG): string {
  const n = cfg.names, g = cfg.grid;
  const variant = n.variants.length ? ` ${n.variants[hash53(look.key) % n.variants.length]}` : '';
  if (look.side === 'off') {
    let left = 0, right = 0, backs = 0, tight = 0;
    for (const m of look.men) {
      if (m.role === 'RB') backs++;
      else if (m.role === 'WR' || m.role === 'TE') {
        if (Math.abs(m.across * g.across) >= n.wideAcrossYds) { if (m.across < 0) left++; else right++; } else if (m.role === 'TE') tight++;
      }
    }
    const s = Math.max(left, right), w = Math.min(left, right);
    const shape = n.shapes[`${s}x${w}`] ?? fill(n.shapeFallback, { s, w });
    const back = backs < n.backs.length ? n.backs[backs]! : fill(n.backsMore, { n: backs });
    return `${shape} ${back}${tight ? ` ${fill(n.tight, { n: tight })}` : ''}${variant}`;
  }
  // Defense: `off` is negative beyond the ball, so a man's depth is -off cells.
  let front = 0, deep = 0, mid = 0;
  for (const m of look.men) {
    const d = -m.off * g.off;
    if (d <= n.frontOffYds) front++; else if (d >= n.deepOffYds) deep++; else mid++;
  }
  const shell = deep < n.shells.length ? n.shells[deep]! : fill(n.shellMore, { n: deep });
  return `${front}-${mid}-${deep} ${shell}${variant}`;
}

/** When a look was seen: ordered by season, week (-1 unknown sorts first), the game's place in the season's log, then its play number. */
export interface PackageDate { season: number; week: number; game: number; n: number }
const before = (a: PackageDate, b: PackageDate): boolean => a.season !== b.season ? a.season < b.season : a.week !== b.week ? a.week < b.week : a.game !== b.game ? a.game < b.game : a.n < b.n;

/** A team that ran a package: when it first did, and how many snaps it has run since. */
export interface PackageUse { team: string; first: PackageDate; snaps: number }

export interface PackageRecord {
  id: string;
  side: 'off' | 'def';
  key: string;
  name: string;
  /** The first snap it was seen. */
  birth: PackageDate;
  /** The team that ran it first. */
  inventor: string;
  /** Every team that ran it, in order of first use: `users[0]` is the inventor, the rest are the copiers. */
  users: PackageUse[];
  snaps: number;
  /** Snaps by season. */
  bySeason: Record<number, number>;
}

/** The book: every package seen in the seasons added. Plain data (JSON-safe), so a later session can store or pool it. */
export interface PackageBook { v: 1; seasons: number[]; records: Record<string, PackageRecord> }
export const newPackageBook = (): PackageBook => ({ v: 1, seasons: [], records: {} });

/** The teams that ran a package after its inventor, in the order they took it up. */
export const copiersOf = (r: PackageRecord): PackageUse[] => r.users.slice(1);
/** The package had at least `cfg.minSnaps` snaps in `season`. */
export const isEstablished = (r: PackageRecord, season: number, cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG): boolean => (r.bySeason[season] ?? 0) >= cfg.minSnaps;
/** Every package, oldest birth first (ties by id): the order to read a book in. */
export const listPackages = (b: PackageBook): PackageRecord[] =>
  Object.values(b.records).sort((x, y) => (before(x.birth, y.birth) ? -1 : before(y.birth, x.birth) ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0));

/** One snap's look as it entered a package: who ran it, and when. */
export interface Sighting { look: Look; team: string; at: PackageDate }

/**
 * Fold a season's sightings into the book. The result does not depend on the order of the sightings or of the seasons
 * (each use keeps its earliest date). A season can be added once: its rows are what it is.
 */
export function addSightings(book: PackageBook, season: number, sightings: Iterable<Sighting>, cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG): void {
  if (book.seasons.includes(season)) throw new Error(`season ${season} is already in the package book`);
  book.seasons.push(season);
  book.seasons.sort((a, b) => a - b);
  for (const { look, team, at } of sightings) {
    let r = book.records[look.id];
    if (!r) r = book.records[look.id] = { id: look.id, side: look.side, key: look.key, name: nameOf(look, cfg), birth: at, inventor: team, users: [], snaps: 0, bySeason: {} };
    else if (r.key !== look.key) throw new Error(`package id ${look.id} is two different looks`);
    r.snaps++;
    r.bySeason[season] = (r.bySeason[season] ?? 0) + 1;
    let u = r.users.find((x) => x.team === team);
    if (!u) {
      u = { team, first: at, snaps: 0 };
      // Keep users in order of first use, whatever order they came in.
      let i = r.users.length;
      while (i > 0 && before(at, r.users[i - 1]!.first)) i--;
      r.users.splice(i, 0, u);
    } else if (before(at, u.first)) {
      u.first = at;
      r.users.sort((x, y) => (before(x.first, y.first) ? -1 : before(y.first, x.first) ? 1 : 0));
    }
    u.snaps++;
    if (before(at, r.birth)) r.birth = at;
    r.inventor = r.users[0]!.team;
  }
}

interface RowLooks { plays: unknown; n: number; cfg: PackageConfig; off: (Look | null)[]; def: (Look | null)[] }
const looks = new WeakMap<Warehouse, RowLooks>();

/** Each row's offense and defense look (null: a kick, or a snap that doesn't replay). Cached per season's rows and config. */
export function rowLooks(wh: Warehouse, cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG): { off: readonly (Look | null)[]; def: readonly (Look | null)[] } {
  const hit = looks.get(wh);
  if (hit && hit.plays === wh.plays && hit.n === wh.plays.length && hit.cfg === cfg) return hit;
  // Equal lineups are one object (`lineupsOf`), so each distinct formation is looked at once.
  const by = new Map<Aligned[], [Look | null, Look | null]>(), off: (Look | null)[] = [], def: (Look | null)[] = [];
  for (const l of lineupsOf(wh)) {
    if (!l) { off.push(null); def.push(null); continue; }
    let p = by.get(l);
    if (!p) by.set(l, (p = [lookOf(l, 'off', cfg), lookOf(l, 'def', cfg)]));
    off.push(p[0]); def.push(p[1]);
  }
  const out: RowLooks = { plays: wh.plays, n: wh.plays.length, cfg, off, def };
  looks.set(wh, out);
  return out;
}

/** A season's sightings: both sides' look of every snap, with the team that lined up in it and when. */
export function sightingsOf(wh: Warehouse, cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG): Sighting[] {
  const { off, def } = rowLooks(wh, cfg), out: Sighting[] = [];
  wh.plays.forEach((r, i) => {
    if (isKickRow(r)) return;
    const g = r[COL.game]!, gm = wh.games[g]!, home = r[COL.offense] === 0;
    const at: PackageDate = { season: gm.season ?? 0, week: gm.week ?? -1, game: g, n: r[COL.n]! };
    const [o, d] = home ? [gm.home, gm.away] : [gm.away, gm.home];
    if (off[i]) out.push({ look: off[i]!, team: o, at });
    if (def[i]) out.push({ look: def[i]!, team: d, at });
  });
  return out;
}

/** Add a season's rows to the book: `season` is the one the rows belong to (a game's own `season` is used for dates when it has one). */
export function addSeason(book: PackageBook, season: number, wh: Warehouse, cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG): void {
  addSightings(book, season, sightingsOf(wh, cfg).map((s) => ({ ...s, at: { ...s.at, season } })), cfg);
}

/** A listing's mask (1 = this package was on the field for the snap, on either side), as `areaMask` (two-point tries count unless `includeTries` is false). An id nobody ran matches nothing. */
export function packageMask(wh: Warehouse, id: string, cfg: PackageConfig = DEFAULT_PACKAGE_CONFIG, includeTries = true): Uint8Array {
  const { off, def } = rowLooks(wh, cfg), out = new Uint8Array(wh.plays.length);
  for (let i = 0; i < out.length; i++) if ((off[i]?.id === id || def[i]?.id === id) && (includeTries || !isTryRow(wh.plays[i]!))) out[i] = 1;
  return out;
}
