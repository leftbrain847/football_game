/**
 * Save files: a franchise wrapped with what a save list shows (name, team, season) and a checksum, as JSON text.
 * The same text is what export gives and import takes (copy and paste works where downloads are blocked).
 *
 *   { kind: 'franchise-save', format: 1, meta: { name, savedAt, teamId, teamName, year, phase, week, players,
 *     version, checksum }, data: FranchiseState }
 *
 * Reading is corruption-safe: bad JSON, a wrong checksum (a cut-off or edited file), a save from a newer game, or a
 * franchise that fails `validateFranchise` is refused with a reason, never half-loaded. Old versions are migrated.
 * A bare FranchiseState (no envelope) is accepted too, for hand-made files.
 */
import { teamName } from '../teams';
import type { Phase } from './config';
import { FRANCHISE_VERSION, migrateFranchise, validateFranchise } from './state';
import type { FranchiseState } from './types';

export const SAVE_FORMAT = 1;

export interface SaveConfig {
  /** Save slots offered. */
  maxSlots: number;
  /** Longest text import reads, in characters (a 32-team franchise is about 1.5 MB). */
  maxImportChars: number;
  /** Longest save name. */
  maxNameChars: number;
}

export const DEFAULT_SAVE_CONFIG: SaveConfig = { maxSlots: 8, maxImportChars: 16 * 1024 * 1024, maxNameChars: 40 };

export interface SaveMeta {
  name: string;
  /** When it was saved, as the caller's clock gives it (ISO 8601). Logic never reads it. */
  savedAt: string;
  teamId: string | null;
  teamName: string;
  year: number;
  phase: Phase;
  week: number;
  players: number;
  /** FranchiseState version the data is in. */
  version: number;
  /** FNV-1a of the data's JSON, hex: catches a cut-off or altered save. */
  checksum: string;
}

export interface SaveEnvelope {
  kind: 'franchise-save';
  format: number;
  meta: SaveMeta;
  data: FranchiseState;
}

export type ReadResult = { ok: true; state: FranchiseState; meta: SaveMeta; notes: string[] } | { ok: false; error: string };

/** FNV-1a (32-bit) of a string, as 8 hex digits. */
export function checksumOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The list entry for a franchise. */
export function metaOf(state: FranchiseState, name: string, savedAt: string, dataJson: string = JSON.stringify(state), cfg: SaveConfig = DEFAULT_SAVE_CONFIG): SaveMeta {
  const team = state.league.teams.find((t) => t.id === state.userTeamId);
  return {
    name: (name.trim() || (team ? teamName(team) : 'Franchise')).slice(0, cfg.maxNameChars),
    savedAt, teamId: state.userTeamId, teamName: team ? teamName(team) : '', year: state.clock.year, phase: state.clock.phase,
    week: state.clock.week, players: Object.keys(state.players).length, version: state.version, checksum: checksumOf(dataJson),
  };
}

/** A franchise as save text. */
export function writeSave(state: FranchiseState, name: string, savedAt: string, cfg: SaveConfig = DEFAULT_SAVE_CONFIG): string {
  const data = JSON.stringify(state);
  const meta = metaOf(state, name, savedAt, data, cfg);
  // The data is spliced in as the exact text the checksum was taken over.
  return `{"kind":"franchise-save","format":${SAVE_FORMAT},"meta":${JSON.stringify(meta)},"data":${data}}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Read save text (a save, an export, or a bare franchise). Never throws. */
export function readSave(text: string, cfg: SaveConfig = DEFAULT_SAVE_CONFIG): ReadResult {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'There is nothing to read.' };
  if (text.length > cfg.maxImportChars) return { ok: false, error: `That is too big for a save (${Math.round(text.length / 1048576)} MB).` };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "That isn't a complete save: the text is cut off or isn't JSON." }; }
  const notes: string[] = [];
  let data: unknown, name = '', savedAt = '';
  if (isObj(raw) && raw['kind'] === 'franchise-save') {
    if (typeof raw['format'] !== 'number' || raw['format'] > SAVE_FORMAT) return { ok: false, error: 'This save is from a newer version of the game.' };
    const meta = raw['meta'];
    data = raw['data'];
    if (!isObj(meta) || !isObj(data)) return { ok: false, error: 'This save is missing its franchise.' };
    if (meta['checksum'] !== checksumOf(JSON.stringify(data))) return { ok: false, error: "This save doesn't match its checksum: it was cut off or changed." };
    name = typeof meta['name'] === 'string' ? meta['name'] : '';
    savedAt = typeof meta['savedAt'] === 'string' ? meta['savedAt'] : '';
  } else if (isObj(raw) && raw['kind'] === 'franchise') {
    data = raw;
    notes.push('Read a franchise without a save wrapper.');
  } else return { ok: false, error: "That isn't a franchise save." };
  let migrated: unknown;
  try { migrated = migrateFranchise(data); } catch (e) { return { ok: false, error: (e as Error).message }; }
  if (isObj(data) && data['version'] !== FRANCHISE_VERSION) notes.push(`Updated from version ${String(data['version'] ?? 0)}.`);
  const v = validateFranchise(migrated);
  if (!v.ok) {
    const first = v.errors.slice(0, 3).map((e) => `${e.path}: ${e.message}`).join('; ');
    return { ok: false, error: `This save has ${v.errors.length} problem${v.errors.length === 1 ? '' : 's'} (${first}).` };
  }
  const state = migrated as FranchiseState;
  return { ok: true, state, meta: metaOf(state, name, savedAt, JSON.stringify(state), cfg), notes };
}
