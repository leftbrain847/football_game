/**
 * Reels (J, 2026-12-11, #241 item 6: "Reels = ordered lists of play rows, no cap; save any play to any existing reel
 * or a new one; self-contained rows + indexed path"). Pure: the model, its edits, and its file format. The bytes go
 * in the plays store as `reel` chunks (src/client/plays/reels.ts), never evicted.
 *
 * - A reel is a name and its entries in order. No cap on entries or reels; the same snap may be in a reel twice.
 * - An entry is self-contained: the snap's row with every dimension row it uses (`pickPlays`, as the `keep` chunk
 *   packs a kept play), so it replays bit for bit (`replayPlay`) after its season's rows are cleared. It also keeps
 *   where it came from (`from`: the world and `PlayKey`), the indexed path back into the league.
 * - Reels belong to the league, not one file of it: keyed by the lineage's first world (`reelWorld`), so a rewound
 *   file sees the reels of the file it came from.
 * - Names and captions are text, cleaned here (no control characters, one line, capped); screens put them in as text.
 * - A reels file (`.reels.json`) is read with `readReelsExport`: nothing in it is trusted. Imported reels get new ids
 *   after the device's own and never replace one.
 */
import { isKickRow, packWarehouse, unpackWarehouse, type PackedWarehouse, type Warehouse } from '../playlog';
import { lineageWorlds, type PlaysLineage } from './chunks';
import { pickPlays } from './digest';
import { replayExact, type PlayKey } from './recall';
import { wellKeyed } from './season_log';
import { clampTeam, type TeamSpec } from '../../teams';

export const REEL_CONFIG = {
  /** A name's longest, in characters (cut there). */
  maxName: 60,
  /** An entry's caption's longest, in characters. */
  maxLabel: 160,
  /** What a reel with an empty name is called: this and its id. */
  untitled: 'Reel',
};

/** Where an entry's snap lives in the league: the world that holds its season, and the snap's season and row. */
export interface ReelFrom extends PlayKey { world: string }

export interface ReelEntry {
  from: ReelFrom;
  /** The snap's caption when it was saved ("2031 · week 4 · Hawks v Owls · 3rd & 4"), as text. */
  label: string;
  /** The snap alone: one row and the dimension rows it uses (row 0). */
  play: PackedWarehouse;
  /** The two teams' looks when it was saved (Watch in 3D when its league isn't open). Optional: older entries have none. */
  looks?: ReelLooks;
}

export interface ReelLooks { home: TeamSpec; away: TeamSpec }

/** A team's look as an entry keeps it: every value clamped (`clampTeam`), no roster, no extras. Null: not a team. */
function readLook(v: unknown): TeamSpec | null {
  if (!isObj(v) || v['kind'] !== 'team') return null;
  try {
    const t = clampTeam(v);
    delete (t as unknown as Record<string, unknown>)['extra'];
    return { ...t, roster: [] } as TeamSpec;
  } catch { return null; }
}

/** Both looks, or nothing (a half or a bad one is left off; the entry still reads). */
export function readLooks(v: unknown): ReelLooks | null {
  if (!isObj(v)) return null;
  const home = readLook(v['home']), away = readLook(v['away']);
  return home && away ? { home, away } : null;
}

export interface Reel {
  kind: 'reel';
  v: 1;
  /** Its key in the store (in place of a season): 1, 2, … in the order reels were made. */
  id: number;
  name: string;
  entries: ReelEntry[];
}

/** The world a league's reels are stored under: the lineage's first (its own when it was never rewound). */
export const reelWorld = (l: PlaysLineage): string => lineageWorlds(l).at(-1)!.world;

// --- text -------------------------------------------------------------------------------------------------------

/** One line of plain text: control characters and runs of spaces become one space, trimmed, cut at `max`. */
export function cleanText(s: string, max: number): string {
  // Control characters (C0, DEL, C1) and the line and paragraph separators.
  const one = s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  return [...one].slice(0, max).join('').trim();
}

/** A reel's name as stored: cleaned, or "Reel <id>" when nothing is left. */
export const reelName = (name: string, id: number): string => cleanText(name, REEL_CONFIG.maxName) || `${REEL_CONFIG.untitled} ${id}`;

// --- the model ----------------------------------------------------------------------------------------------------

/** The next reel id after these. */
export const nextReelId = (ids: Iterable<number>): number => Math.max(0, ...ids) + 1;

export function createReel(ids: Iterable<number>, name: string): Reel {
  const id = nextReelId(ids);
  return { kind: 'reel', v: 1, id, name: reelName(name, id), entries: [] };
}

export const renameReel = (r: Reel, name: string): Reel => ({ ...r, name: reelName(name, r.id) });

/** The entry added at `at` (default: the end). */
export function addEntry(r: Reel, e: ReelEntry, at = r.entries.length): Reel {
  const i = Math.max(0, Math.min(r.entries.length, Math.trunc(at)));
  return { ...r, entries: [...r.entries.slice(0, i), e, ...r.entries.slice(i)] };
}

/** The entry at `i` taken out (out of range: the reel as it was). */
export const removeEntry = (r: Reel, i: number): Reel => (i >= 0 && i < r.entries.length ? { ...r, entries: r.entries.filter((_, k) => k !== i) } : r);

/** The entry at `from` moved to `to` (clamped; out of range: the reel as it was). */
export function moveEntry(r: Reel, from: number, to: number): Reel {
  if (from < 0 || from >= r.entries.length) return r;
  const t = Math.max(0, Math.min(r.entries.length - 1, Math.trunc(to)));
  if (t === from) return r;
  const es = [...r.entries], [e] = es.splice(from, 1);
  es.splice(t, 0, e!);
  return { ...r, entries: es };
}

/** The shelf without reel `id`. */
export const deleteReel = (reels: readonly Reel[], id: number): Reel[] => reels.filter((r) => r.id !== id);

/** Row `row` of `wh` as an entry. Throws on a kick (no snap to replay) or a row that isn't there. */
export function entryOf(wh: Warehouse, row: number, from: ReelFrom, label: string, looks?: ReelLooks): ReelEntry {
  const r = wh.plays[row];
  if (!r) throw new Error(`no play ${row} in this log`);
  if (isKickRow(r)) throw new Error('a kick has no snap to replay');
  const l = looks ? readLooks(looks) : null;
  return { from: { world: from.world, season: from.season, row: from.row }, label: cleanText(label, REEL_CONFIG.maxLabel), play: packWarehouse(pickPlays(wh, [row])), ...(l ? { looks: l } : {}) };
}

/** An entry's snap: a log of one row (replay row 0: `replayPlay(entryPlay(e), 0)`). */
export const entryPlay = (e: ReelEntry): Warehouse => unpackWarehouse(e.play);

/**
 * Whether an entry's replay is the snap it recorded: the final state's check and every logged move match (`replayExact`).
 * False when they differ or the row won't replay here (another engine version): screens say so, as the snap page does.
 */
export function entryExact(e: ReelEntry): boolean {
  try { return replayExact(entryPlay(e), 0, { allowOtherEngine: true }).exact; } catch { return false; }
}

// --- the file -----------------------------------------------------------------------------------------------------

export interface ReelsExport { kind: 'football-game-reels'; v: 1; reels: Reel[] }

export const REELS_FORMAT = { kind: 'football-game-reels', v: 1, extension: '.reels.json', mime: 'application/json' } as const;

export const reelsExport = (reels: readonly Reel[]): ReelsExport => ({ kind: REELS_FORMAT.kind, v: REELS_FORMAT.v, reels: reels.map((r) => ({ ...r })) });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/**
 * A packed one-snap log from a file, or null. Counts are checked before anything is unpacked (a table is allocated by
 * its count), the plays table must hold exactly one scrimmage snap whose keys all point at rows that exist.
 */
function readPlay(v: unknown): PackedWarehouse | null {
  if (!isObj(v) || !isObj(v['rows']) || !isObj(v['dims']) || typeof v['plays'] !== 'string' || typeof v['inputs'] !== 'string') return null;
  const n = v['rows'], moves = v['moves'];
  if (n['plays'] !== 1 || !count(n['inputs']) || n['inputs'] > v['inputs'].length) return null;
  if (n['moves'] !== undefined && (!count(n['moves']) || typeof moves !== 'string' || n['moves'] > moves.length)) return null;
  try {
    const wh = unpackWarehouse(v as unknown as PackedWarehouse), r = wh.plays[0]!;
    if (wh.plays.length !== 1 || !r.every(Number.isFinite) || !wellKeyed(wh, r) || isKickRow(r)) return null;
    if (!wh.inputs.every((x) => x[0] === 0) || !wh.moves.every((x) => x[0] === 0)) return null;
  } catch { return null; }
  return v as unknown as PackedWarehouse;
}

function readEntry(v: unknown): ReelEntry | null {
  if (!isObj(v) || !isObj(v['from']) || typeof v['label'] !== 'string') return null;
  const f = v['from'];
  if (typeof f['world'] !== 'string' || !/^[\w.-]{1,64}$/.test(f['world']) || !count(f['season']) || !count(f['row'])) return null;
  const play = readPlay(v['play']);
  if (!play) return null;
  const looks = readLooks(v['looks']);
  return { from: { world: f['world'], season: f['season'], row: f['row'] }, label: cleanText(v['label'], REEL_CONFIG.maxLabel), play, ...(looks ? { looks } : {}) };
}

/**
 * A reels file's parsed JSON: its reels, every field checked and every text cleaned, or why it isn't one. One bad
 * entry refuses the file (nothing half-read). Ids are the file's; `importReels` gives them new ones.
 */
export function readReelsExport(v: unknown): { ok: true; reels: Reel[] } | { ok: false; error: string } {
  if (!isObj(v) || v['kind'] !== REELS_FORMAT.kind) return { ok: false, error: 'Not a reels file.' };
  if (v['v'] !== REELS_FORMAT.v) return { ok: false, error: `Reels file version ${String(v['v'])} isn't one this game reads.` };
  if (!Array.isArray(v['reels'])) return { ok: false, error: 'The file has no reels.' };
  const out: Reel[] = [];
  for (const [k, r] of v['reels'].entries()) {
    if (!isObj(r) || typeof r['name'] !== 'string' || !Array.isArray(r['entries'])) return { ok: false, error: `Reel ${k + 1} in the file is damaged.` };
    const entries: ReelEntry[] = [];
    for (const e of r['entries']) {
      const x = readEntry(e);
      if (!x) return { ok: false, error: `A snap in reel ${k + 1} is damaged.` };
      entries.push(x);
    }
    out.push({ kind: 'reel', v: 1, id: k + 1, name: reelName(r['name'], k + 1), entries });
  }
  return { ok: true, reels: out };
}

/** Reels from a file, given ids after the shelf's own (names kept as the file has them). */
export function importReels(shelf: Iterable<number>, incoming: readonly Reel[]): Reel[] {
  let id = nextReelId(shelf) - 1;
  return incoming.map((r) => ({ ...r, id: ++id }));
}

/** A stored `reel` chunk read back (checked as a file's reel is: the store is the device's, but a bad chunk mustn't break the list). */
export function readStoredReel(v: unknown, id: number): Reel | null {
  if (!isObj(v) || v['kind'] !== 'reel' || v['v'] !== 1) return null;
  const r = readReelsExport({ kind: REELS_FORMAT.kind, v: REELS_FORMAT.v, reels: [v] });
  return r.ok ? { ...r.reels[0]!, id } : null;
}
