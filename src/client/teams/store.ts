/**
 * Saved teams on this device (localStorage) and JSON import and export. The storage is handed in, so tests use a
 * stand-in. A saved list is checked on the way in: anything that isn't a team is dropped, old formats are migrated
 * and every value is forced into range.
 */
import { clampTeam, migrateTeam, teamName, validateTeam, type TeamSpec } from '../../teams';

export const STORE = { key: 'fg.teams.v1', maxSaved: 64, maxImportBytes: 512 * 1024 };

export interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

export function loadTeams(store: KeyValue | null): TeamSpec[] {
  if (!store) return [];
  try {
    const raw: unknown = JSON.parse(store.getItem(STORE.key) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x) => x && typeof x === 'object' && (x as { kind?: unknown }).kind === 'team').map((x) => clampTeam(x)).slice(0, STORE.maxSaved) : [];
  } catch { return []; }
}

/** Save (or replace, by id) a team; the newest first. Returns the new list. Throws if storage is full or blocked. */
export function saveTeam(store: KeyValue | null, team: TeamSpec): TeamSpec[] {
  const list = [clampTeam(team), ...loadTeams(store).filter((t) => t.id !== team.id)].slice(0, STORE.maxSaved);
  if (!store) throw new Error('This browser has no storage for saved teams.');
  store.setItem(STORE.key, JSON.stringify(list));
  return list;
}

export function deleteTeam(store: KeyValue | null, id: string): TeamSpec[] {
  const list = loadTeams(store).filter((t) => t.id !== id);
  store?.setItem(STORE.key, JSON.stringify(list));
  return list;
}

/** A team as a pretty JSON file. */
export const exportTeam = (team: TeamSpec): string => `${JSON.stringify(clampTeam(team), null, 2)}\n`;
export const fileName = (team: TeamSpec): string => `${team.id || 'team'}.json`;

export type ImportResult = { ok: true; team: TeamSpec; notes: string[] } | { ok: false; error: string };

/**
 * Read a team from JSON text. Fixable problems (out-of-range values, unknown settings, an older format) become notes
 * and are fixed; text that isn't a team is an error.
 */
export function importTeam(text: string): ImportResult {
  if (text.length > STORE.maxImportBytes) return { ok: false, error: `That file is too big for a team (${Math.round(text.length / 1024)} KB).` };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "That isn't JSON. A team file starts with { and has \"kind\": \"team\"." }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || (raw as { kind?: unknown }).kind !== 'team') return { ok: false, error: 'That JSON isn\'t a team (it needs "kind": "team").' };
  let migrated: unknown;
  try { migrated = migrateTeam(raw); } catch (e) { return { ok: false, error: String((e as Error).message) }; }
  const notes = validateTeam(migrated).errors.map((e) => `${e.message} (fixed)`);
  const team = clampTeam(migrated);
  if (!team.city.trim() || !team.nickname.trim()) notes.push(`Imported as ${teamName(team) || 'an unnamed team'}.`);
  return { ok: true, team, notes };
}
