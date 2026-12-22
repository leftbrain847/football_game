/**
 * The device's own plays and defenses (the Design library), kept in localStorage so they need no league. A franchise
 * only ever takes a copy (copy.ts). Everything read is checked: anything that isn't a design is dropped, ids are never
 * reused and the lists are capped. The storage is handed in, so tests use a stand-in. No DOM.
 */
import { PATH_ENDS } from '../../../engine/src';
import { DEFENSE_DESIGN_LIMITS, readDefenseDesign, type DefenseDesign } from '../../league/adapt/defense_design';
import { DESIGN_LIMITS, MOTION_IDS, QB_ACTIONS, type DesignLineman, type DesignMan, type DesignRoute, type PlayDesign, type Pt } from '../../league/adapt/design';
import { ROUTE_LIBRARY, RUN_LIBRARY } from '../../league/adapt/program';
import type { KeyValue } from '../teams/store';

export const DESIGN_LIBRARY = {
  key: 'football-game.designs.v1',
  version: 1,
  maxPlays: 60,
  maxDefenses: 30,
  /** A stored blob longer than this (characters) isn't ours. */
  maxBytes: 1024 * 1024,
  /** No spot or point is further than this from the ball (yards): past it, the value isn't a place on a field. */
  maxYds: 100,
  maxId: 40,
};

export interface Library {
  /** The next numbers (`user.<nextPlay>`, `def.<nextDefense>`): ids are never reused. */
  nextPlay: number;
  nextDefense: number;
  plays: PlayDesign[];
  defenses: DefenseDesign[];
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const inRange = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= DESIGN_LIBRARY.maxYds;
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const has = <T>(list: readonly T[], v: unknown): v is T => (list as readonly unknown[]).includes(v);

const emptyLibrary = (): Library => ({ nextPlay: 1, nextDefense: 1, plays: [], defenses: [] });

// --- A play, strictly ------------------------------------------------------------------------------------------------
// Each reader returns a fresh object holding only known fields, or `undefined` when the value isn't one.

const readPt = (v: unknown): Pt | undefined => (isObj(v) && inRange(v['x']) && inRange(v['y']) ? { x: v['x'], y: v['y'] } : undefined);

function readPts(v: unknown): Pt[] | undefined {
  if (!Array.isArray(v) || v.length > DESIGN_LIMITS.maxPoints) return undefined;
  const out = v.map(readPt);
  return out.every((p) => p !== undefined) ? (out as Pt[]) : undefined;
}

function readRoute(v: unknown): DesignRoute | null | undefined {
  if (v === null) return null;
  if (!isObj(v)) return undefined;
  if (v['kind'] === 'library') {
    const id = v['id'];
    return typeof id === 'string' && ROUTE_LIBRARY.some((r) => r.id === id) ? { kind: 'library', id } : undefined;
  }
  if (v['kind'] !== 'drawn') return undefined;
  const points = readPts(v['points']), end = v['end'];
  return points && has(PATH_ENDS, end) ? { kind: 'drawn', points, end } : undefined;
}

/** The number and report a man or lineman may carry. */
function readJersey(o: Obj): { number?: number; reported?: boolean } | undefined {
  const n = o['number'], rep = o['reported'];
  if (n !== undefined && !int(n, 0, 99)) return undefined;
  if (rep !== undefined && typeof rep !== 'boolean') return undefined;
  return { ...(n !== undefined ? { number: n as number } : {}), ...(rep !== undefined ? { reported: rep as boolean } : {}) };
}

function readMan(v: unknown): DesignMan | undefined {
  if (!isObj(v)) return undefined;
  const role = v['role'], at = readPt(v['at']), route = readRoute(v['route']), jersey = readJersey(v), motion = v['motion'];
  if (!has(['WR', 'TE', 'RB'] as const, role) || !at || route === undefined || !jersey) return undefined;
  if (motion !== undefined && !(typeof motion === 'string' && MOTION_IDS.includes(motion))) return undefined;
  return { role, at, route, ...jersey, ...(motion !== undefined ? { motion: motion as string } : {}) };
}

function readLineman(v: unknown): DesignLineman | undefined {
  if (!isObj(v)) return undefined;
  const at = readPt(v['at']), route = readRoute(v['route']), jersey = readJersey(v);
  return at && route !== undefined && jersey ? { at, route, ...jersey } : undefined;
}

/** A play design from parsed JSON (storage, a shared file): a clean copy, or null when any part isn't one. Never throws. */
export function readPlayDesign(raw: unknown): PlayDesign | null {
  if (!isObj(raw)) return null;
  const id = raw['id'], name = raw['name'], kind = raw['kind'];
  if (typeof id !== 'string' || id.length > DESIGN_LIBRARY.maxId || !/^user\.[1-9]\d{0,8}$/.test(id)) return null;
  if (typeof name !== 'string' || (kind !== 'pass' && kind !== 'run')) return null;
  if (!Array.isArray(raw['men']) || raw['men'].length !== 5) return null;
  const men = raw['men'].map(readMan);
  if (!men.every((m) => m !== undefined)) return null;
  const qb = readPt(raw['qb']), qbNumber = raw['qbNumber'], unbalanced = raw['unbalanced'];
  if (!qb || (qbNumber !== undefined && !int(qbNumber, 0, 99)) || !has([-1, 0, 1] as const, unbalanced)) return null;
  let line: DesignLineman[] | undefined;
  if (raw['line'] !== undefined) {
    if (!Array.isArray(raw['line']) || raw['line'].length !== 5) return null;
    const ls = raw['line'].map(readLineman);
    if (!ls.every((l) => l !== undefined)) return null;
    line = ls as DesignLineman[];
  }
  const pass = raw['pass'], run = raw['run'];
  if (!isObj(pass) || !isObj(run)) return null;
  const action = pass['action'], fake = pass['fake'], reads = pass['reads'];
  if (!has(QB_ACTIONS, action)) return null;
  if (fake !== null && !(typeof fake === 'string' && RUN_LIBRARY.some((r) => r.id === fake))) return null;
  if (!Array.isArray(reads) || reads.length > 5 || !reads.every((i) => int(i, 0, 4)) || new Set(reads).size !== reads.length) return null;
  const scheme = run['scheme'], dir = run['dir'], carrier = run['carrier'];
  if (typeof scheme !== 'string' || !RUN_LIBRARY.some((r) => r.id === scheme) || !has([-1, 1] as const, dir) || !int(carrier, 0, 4)) return null;
  const path = run['path'] === null ? null : readPts(run['path']);
  if (path === undefined) return null;
  return {
    id, name: name.slice(0, DESIGN_LIMITS.maxName), kind, men: men as DesignMan[], qb,
    ...(qbNumber !== undefined ? { qbNumber: qbNumber as number } : {}), unbalanced,
    ...(line ? { line } : {}),
    pass: { action, fake: fake as string | null, reads: [...(reads as number[])] },
    run: { scheme, dir, carrier: carrier as number, path },
  };
}

/** A defense design as the library keeps it: the league's codec, then ids, sizes and places held to the library's limits. */
export function readLibraryDefense(raw: unknown): DefenseDesign | null {
  let d: DefenseDesign | null;
  try { d = readDefenseDesign(raw).design; } catch { return null; }
  if (!d || d.id.length > DESIGN_LIBRARY.maxId || !/^def\.[1-9]\d{0,8}$/.test(d.id) || d.men.length !== DEFENSE_DESIGN_LIMITS.seats) return null;
  const short = (s: string | undefined): boolean => s === undefined || s.length <= DESIGN_LIBRARY.maxId;
  if (!short(d.packageId) || d.rev > 1e9) return null;
  for (const m of d.men) {
    if (m.at && (!inRange(m.at.x) || !inRange(m.at.y))) return null;
    const duty = m.duty;
    if (duty && !short(duty.kind === 'cover' ? duty.area : duty.kind === 'pressure' ? undefined : duty.targetId)) return null;
  }
  const areas = Object.entries(d.areas ?? {});
  if (areas.length > DEFENSE_DESIGN_LIMITS.maxAreas || areas.some(([k, a]) => !short(k) || !inRange(a.x) || !inRange(a.y))) return null;
  return { ...d, name: d.name.slice(0, DEFENSE_DESIGN_LIMITS.maxName) };
}

// --- The store -------------------------------------------------------------------------------------------------------

const numberOf = (id: string): number => Number(id.slice(id.indexOf('.') + 1));

/** Checked entries, the first of each id, capped. */
function readAll<T extends { id: string }>(raw: unknown, read: (v: unknown) => T | null, max: number): T[] {
  const seen = new Set<string>(), out: T[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    if (out.length >= max) break;
    const d = read(v);
    if (d && !seen.has(d.id)) { seen.add(d.id); out.push(d); }
  }
  return out;
}

const nextOf = (stored: unknown, used: readonly { id: string }[]): number =>
  Math.max(int(stored, 1, 1e9) ? stored : 1, ...used.map((d) => numberOf(d.id) + 1));

function blob(store: KeyValue | null): Obj | null {
  try {
    const raw = store?.getItem(DESIGN_LIBRARY.key);
    if (!raw || raw.length > DESIGN_LIBRARY.maxBytes) return null;
    const v: unknown = JSON.parse(raw);
    return isObj(v) ? v : null;
  } catch { return null; }
}

export function loadLibrary(store: KeyValue | null): Library {
  const v = blob(store);
  if (!v || v['v'] !== DESIGN_LIBRARY.version) return emptyLibrary();
  const plays = readAll(v['plays'], readPlayDesign, DESIGN_LIBRARY.maxPlays);
  const defenses = readAll(v['defenses'], readLibraryDefense, DESIGN_LIBRARY.maxDefenses);
  return { nextPlay: nextOf(v['nextPlay'], plays), nextDefense: nextOf(v['nextDefense'], defenses), plays, defenses };
}

/** Write the library. False when it couldn't be kept: no storage, storage full, or a newer build's library is there. */
export function storeLibrary(store: KeyValue | null, lib: Library): boolean {
  if (!store) return false;
  const v = blob(store)?.['v'];
  if (typeof v === 'number' && v > DESIGN_LIBRARY.version) return false;
  try {
    store.setItem(DESIGN_LIBRARY.key, JSON.stringify({ v: DESIGN_LIBRARY.version, ...lib }));
    return true;
  } catch { return false; }
}

/** Replace by id, or add at the end; null when the list is full. */
function put<T extends { id: string }>(list: readonly T[], d: T, max: number): T[] | null {
  const at = list.findIndex((x) => x.id === d.id);
  if (at >= 0) return list.map((x, i) => (i === at ? d : x));
  return list.length >= max ? null : [...list, d];
}

/** Save (add or replace by id) a play. False when it wasn't kept (full, blocked, or not a play). */
export function saveLibraryPlay(store: KeyValue | null, d: PlayDesign): boolean {
  const lib = loadLibrary(store), clean = readPlayDesign(d);
  const plays = clean && put(lib.plays, clean, DESIGN_LIBRARY.maxPlays);
  return !!plays && storeLibrary(store, { ...lib, plays, nextPlay: nextOf(lib.nextPlay, plays) });
}

export function saveLibraryDefense(store: KeyValue | null, d: DefenseDesign): boolean {
  const lib = loadLibrary(store), clean = readLibraryDefense(d);
  const defenses = clean && put(lib.defenses, clean, DESIGN_LIBRARY.maxDefenses);
  return !!defenses && storeLibrary(store, { ...lib, defenses, nextDefense: nextOf(lib.nextDefense, defenses) });
}

export function deleteLibraryPlay(store: KeyValue | null, id: string): void {
  const lib = loadLibrary(store);
  storeLibrary(store, { ...lib, plays: lib.plays.filter((p) => p.id !== id) });
}

export function deleteLibraryDefense(store: KeyValue | null, id: string): void {
  const lib = loadLibrary(store);
  storeLibrary(store, { ...lib, defenses: lib.defenses.filter((p) => p.id !== id) });
}

/** The id the next new play takes (it is used up once that play is saved). */
export const nextPlayId = (lib: Library): string => `user.${lib.nextPlay}`;
export const nextDefenseId = (lib: Library): string => `def.${lib.nextDefense}`;
