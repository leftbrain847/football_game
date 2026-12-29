/**
 * Where every player lined up before the snap, measured from the ball (#241 Q8, docs/decisions/film_room.md), and the
 * Film Room's search by area. Nothing is stored: a snap's lineup is a pure function of what the play log holds (the
 * row's config and setup give `createPlay` all 22 start positions), so the log's schema, pack and fingerprints don't
 * move. "Lined up" is the formation at tick 0, before any motion. Pure.
 */
import { createPlay, presnapSpots } from '../../../engine/src';
import { COL, isKickRow, returnIdOf, PLAY_KINDS, type Warehouse } from '../playlog';
import { snapOf } from '../replay';

/** One player's spot: `across` yards right of the ball (negative = left), `off` yards off the line (offense: positive = behind it; defense: negative = beyond it, on the offense's side). */
export interface Aligned { slot: string; role: string; side: 'off' | 'def'; across: number; off: number }

/** A named area of the field relative to the ball: players of `side` (and `roles`, if given) inside the ranges (inclusive; a missing end is open). `min` men must be in it. */
export interface AlignArea {
  id: string;
  label: string;
  side: 'off' | 'def';
  roles?: readonly string[];
  /** Yards across from the ball: left is negative. */
  across?: { min?: number; max?: number };
  /** Yards off the line, as `Aligned.off`. */
  off?: { min?: number; max?: number };
  min: number;
  /** Test the area on either side of the ball: it holds if `min` men fit the `across` range as given or as mirrored (`across` negated), whichever side. */
  eitherSide?: boolean;
}

export interface AlignmentConfig { areas: readonly AlignArea[] }

export const DEFAULT_ALIGNMENT_CONFIG: AlignmentConfig = {
  areas: [
    { id: 'wr_wide_left', label: 'A receiver wide left', side: 'off', roles: ['WR'], across: { max: -10 }, min: 1 },
    { id: 'wr_wide_right', label: 'A receiver wide right', side: 'off', roles: ['WR'], across: { min: 10 }, min: 1 },
    { id: 'back_deep', label: 'A back deeper than 5 yards', side: 'off', roles: ['RB'], off: { min: 5 }, min: 1 },
    { id: 'back_beside_qb', label: 'A back beside the passer', side: 'off', roles: ['RB'], across: { min: -2, max: 2 }, off: { min: 3 }, min: 1 },
    { id: 'te_split_out', label: 'A tight end split out wide, either side', side: 'off', roles: ['TE'], across: { min: -30, max: -6 }, eitherSide: true, min: 1 },
    { id: 'trips', label: 'Three receivers to one side, either side', side: 'off', roles: ['WR', 'TE', 'RB'], across: { min: 3 }, eitherSide: true, min: 3 },
    { id: 'box_loaded', label: 'Eight in the box', side: 'def', across: { min: -5, max: 5 }, off: { max: -0.5 }, min: 8 },
    { id: 'safety_deep', label: 'Two safeties deep', side: 'def', roles: ['S'], off: { max: -9 }, min: 2 },
  ],
};

/** Every player of snap `row` (one of the 22) as lined up, or null for a kick, a kick run back (no formation: it starts live), or a snap that doesn't replay (other engine). */
export function alignmentOf(wh: Warehouse, row: number): Aligned[] | null {
  const r = wh.plays[row];
  if (!r || isKickRow(r) || returnIdOf(wh, r) !== null) return null;
  try { const { config, setup } = snapOf(wh, row); return lineupOf(presnapSpots(config, setup)); } catch { return null; }
}

/** The tick-0 lineup as `alignmentOf` reads it, from the formation alone (equal to `createPlay`'s disks, with no play built). */
function lineupOf(f: ReturnType<typeof presnapSpots>): Aligned[] {
  return f.spots.map((d) => ({
    slot: d.id, role: d.role, side: d.side === 'offense' ? 'off' : 'def' as 'off' | 'def',
    across: Math.round((d.pos.x - f.spotX) * 100) / 100, off: Math.round((f.losY - d.pos.y) * 100) / 100,
  }));
}

/** The same lineup through the full `createPlay`, for the test that the two are one. */
export function alignmentViaPlay(wh: Warehouse, row: number): Aligned[] | null {
  const r = wh.plays[row];
  if (!r || isKickRow(r) || returnIdOf(wh, r) !== null) return null;
  let s;
  try { const { config, setup } = snapOf(wh, row); s = createPlay(config, setup); } catch { return null; }
  return s.disks.map((d) => ({
    slot: d.id, role: d.role, side: d.side === 'offense' ? 'off' : 'def' as 'off' | 'def',
    across: Math.round((d.pos.x - s.spotX) * 100) / 100, off: Math.round((s.losY - d.pos.y) * 100) / 100,
  }));
}

const within = (v: number, r?: { min?: number; max?: number }): boolean => !r || ((r.min === undefined || v >= r.min) && (r.max === undefined || v <= r.max));

/** Whether a lineup has `area.min` men in the area. */
export function inArea(lineup: readonly Aligned[], area: AlignArea): boolean {
  if (area.min <= 0) return true;
  const count = (sign: 1 | -1): boolean => {
    let n = 0;
    for (const p of lineup) if (p.side === area.side && (!area.roles || area.roles.includes(p.role)) && within(p.across * sign, area.across) && within(p.off, area.off) && ++n >= area.min) return true;
    return false;
  };
  return count(1) || (!!area.eitherSide && count(-1));
}

const masks = new WeakMap<Warehouse, { plays: unknown; n: number; by: Map<string, Uint8Array>; lineups?: (Aligned[] | null)[] }>();

function cacheOf(wh: Warehouse) {
  let c = masks.get(wh);
  if (!c || c.plays !== wh.plays || c.n !== wh.plays.length) masks.set(wh, (c = { plays: wh.plays, n: wh.plays.length, by: new Map() }));
  return c;
}

/**
 * Every row's lineup (null: a kick, or a snap that doesn't replay), worked out once per season's rows and shared by
 * everything that reads lineups (areas, packages): one array per distinct formation, so equal lineups are the same
 * object. Dropped when the rows change (a new plays array or length).
 */
export function lineupsOf(wh: Warehouse): readonly (Aligned[] | null)[] {
  const c = cacheOf(wh);
  if (!c.lineups) {
    const seen = new Map<string, Aligned[]>();
    c.lineups = wh.plays.map((_, i) => { const l = alignmentOf(wh, i); if (!l) return null; const k = JSON.stringify(l); return seen.get(k) ?? (seen.set(k, l), l); });
  }
  return c.lineups;
}

const TWO_POINT = PLAY_KINDS.indexOf('twoPoint');
/** A two-point try's row (not a kick): Film Room search lists tries as snaps unless a query leaves them out (`FilmQuery.tries: false`). */
export const isTryRow = (r: readonly number[]): boolean => r[COL.kind] === TWO_POINT;

/**
 * A listing's mask (1 = this snap's lineup has the area), as `playerMask`. Kicks and snaps that don't replay read 0.
 * Two-point tries count as snaps (`includeTries`, default true; false reads them 0), the rule `findSnaps` lists by (`FilmQuery.tries`, default true), so the mask and
 * a search over the same rows agree. Cached per warehouse (a season's rows), area and tries flag, and dropped when the
 * rows change (a new plays array or length).
 */
export function areaMask(wh: Warehouse, area: AlignArea, includeTries = true): Uint8Array {
  const c = cacheOf(wh);
  const key = JSON.stringify(area) + (includeTries ? '' : '-tries');
  let out = c.by.get(key);
  if (!out) {
    out = new Uint8Array(wh.plays.length);
    lineupsOf(wh).forEach((l, i) => { if (l && inArea(l, area) && (includeTries || !isTryRow(wh.plays[i]!))) out![i] = 1; });
    c.by.set(key, out);
  }
  return out;
}
