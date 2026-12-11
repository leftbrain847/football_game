/**
 * Settings → This device: reload for the latest version, and move a league between browsers on one phone (Safari and
 * the Home Screen app keep separate storage). A league goes out as one file (the slot's save text exactly as stored,
 * `extra.*` and all: designs, sandbox, rules, the plays lineage) through a blob download link, and comes back in through
 * a file input. The file is read with the save's own checks (`readSave`) before anything is written; a bad file
 * changes nothing. A file never replaces a league on this device without the player saying so in the page's sheet.
 *
 * Only the franchise save moves. The plays store (every season's play log, possibly hundreds of MB) stays where it
 * is: seasons can be made again from their snapshots, and one season moves on its own as a `.plays.json` from the
 * League's Data tab (src/client/plays/seasons.ts). Decision: docs/decisions/moving_a_league.md.
 */
import { DEFAULT_SAVE_CONFIG, readSave, type ReadResult, type SaveConfig, type SaveMeta } from '../franchise';
import { exportSlot, freeSlot, listSlots, saveFranchise, type SaveBackend, type SlotEntry } from './franchise/store';

export const SAVE_MOVE = {
  /** The file's ending: a league file is save text, so JSON. */
  ext: '.league.json',
  mime: 'application/json',
  /** Longest name part of a file name. */
  maxSlugChars: 32,
  /** UTF-8 takes at most this many bytes a character: a file bigger than the save limit times this is never read. */
  maxBytesPerChar: 4,
  copy: {
    heading: 'This device',
    sub: 'Safari and the Home Screen app keep separate leagues. Move one with a file.',
    reload: 'Reload for the latest version',
    reloadButton: 'Reload',
    move: 'Move a league',
    moveHelp: 'Save a league to a file here, then open that file in the other one (Safari or the Home Screen app). Rosters, history, rules, designs and the sandbox go with it. The play-by-play of past seasons stays: make it again from the League’s Data tab, or move one season there as a plays file.',
    exportButton: 'Save to a file',
    importButton: 'Open a league file',
    none: 'No leagues on this device yet.',
    nothingChanged: 'Nothing was changed.',
    full: 'Every save slot on this device is full. Delete a league under Franchise first. Nothing was changed.',
  },
} as const;

/**
 * "Founders 2031 regular season" → "founders-2031-regular-season.league.json": letters (any script) and digits only,
 * dashes between, never empty.
 */
export function leagueFileName(meta: Pick<SaveMeta, 'name' | 'year' | 'phase'>, cfg = SAVE_MOVE): string {
  const slug = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
  const name = Array.from(slug(meta.name)).slice(0, cfg.maxSlugChars).join('').replace(/-+$/g, '') || 'league';
  return `${name}-${meta.year}-${slug(String(meta.phase)) || 'season'}${cfg.ext}`;
}

/**
 * A write that failed: it may have stopped after the swap (store.ts `saveFranchise` writes several keys), so it never
 * claims nothing changed. Refusals before any write say "Nothing was changed." instead.
 */
export const writeFailed = (e: unknown): string =>
  `The import stopped partway (${e instanceof Error ? e.message : String(e)}). The league may be partly in: check the list of leagues on this device and under Franchise.`;

/** A file too big to be a save, by its size in bytes (refused before it's read into memory). */
export const fileTooBig = (bytes: number, save: SaveConfig = DEFAULT_SAVE_CONFIG, cfg = SAVE_MOVE): boolean => bytes > save.maxImportChars * cfg.maxBytesPerChar;

/** A league file read with the save's own checks; a refusal says why in plain words and that nothing changed. */
export function readLeagueFile(text: string, save: SaveConfig = DEFAULT_SAVE_CONFIG, cfg = SAVE_MOVE): ReadResult {
  const r = readSave(text, save);
  return r.ok ? r : { ok: false, error: `That file can’t be opened as a league. ${r.error} ${cfg.copy.nothingChanged}` };
}

/**
 * Where a read file would go. `new`: a free slot, nothing on the device is touched. `ask`: a league of the same name
 * and team is here already: replace it (only on the player's yes) or, if a slot is free, keep both. `full`: no free
 * slot and nothing to replace: refused.
 */
export type ImportPlan = { kind: 'new' } | { kind: 'ask'; match: SlotEntry; keepBoth: boolean } | { kind: 'full' };

export function planImport(list: readonly SlotEntry[], meta: Pick<SaveMeta, 'name' | 'teamId'>, save: SaveConfig = DEFAULT_SAVE_CONFIG): ImportPlan {
  const match = list.find((e) => e.meta.name === meta.name && e.meta.teamId === meta.teamId);
  const free = freeSlot([...list], save) !== null;
  if (match) return { kind: 'ask', match, keepBoth: free };
  return free ? { kind: 'new' } : { kind: 'full' };
}

/**
 * Write a read league to this device: into `replace` (the player said yes) or a new slot. The store's safe write is
 * used (written beside, read back, then swapped; the replaced save kept as the slot's backup). The file's own name
 * and save time are kept, so the slot holds the same save text the file did (`now` only for a file without a time).
 */
export async function importLeague(b: SaveBackend, r: Extract<ReadResult, { ok: true }>, replace: string | null, now: string, save: SaveConfig = DEFAULT_SAVE_CONFIG): Promise<string> {
  return saveFranchise(b, replace, r.state, r.meta.name, r.meta.savedAt || now, save);
}

/** The slot's save text and the file name it goes out under (null: the slot is empty). */
export async function leagueFile(b: SaveBackend, e: SlotEntry): Promise<{ name: string; text: string } | null> {
  const text = await exportSlot(b, e.slot);
  return text === null ? null : { name: leagueFileName(e.meta), text };
}

export { listSlots };
