/**
 * Where every player lined up before the snap, measured from the ball (#241 Q8, docs/decisions/film_room.md), and the
 * Film Room's search by area. Nothing is stored: a snap's lineup is a pure function of what the play log holds (the
 * row's config and setup give `createPlay` all 22 start positions), so the log's schema, pack and fingerprints don't
 * move. "Lined up" is the formation at tick 0, before any motion. Pure.
 */
import { createPlay } from '../../../engine/src';
import { isKickRow, type Warehouse } from '../playlog';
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
}

export interface AlignmentConfig { areas: readonly AlignArea[] }

export const DEFAULT_ALIGNMENT_CONFIG: AlignmentConfig = {
  areas: [
    { id: 'wr_wide_left', label: 'A receiver wide left', side: 'off', roles: ['WR'], across: { max: -10 }, min: 1 },
    { id: 'wr_wide_right', label: 'A receiver wide right', side: 'off', roles: ['WR'], across: { min: 10 }, min: 1 },
    { id: 'back_deep', label: 'A back deeper than 5 yards', side: 'off', roles: ['RB'], off: { min: 5 }, min: 1 },
    { id: 'back_beside_qb', label: 'A back beside the passer', side: 'off', roles: ['RB'], across: { min: -2, max: 2 }, off: { min: 3 }, min: 1 },
    { id: 'te_split_out', label: 'A tight end split out', side: 'off', roles: ['TE'], across: { min: -30, max: -6 }, min: 1 },
    { id: 'trips', label: 'Three receivers to one side', side: 'off', roles: ['WR', 'TE', 'RB'], across: { min: 3 }, min: 3 },
    { id: 'box_loaded', label: 'Eight in the box', side: 'def', across: { min: -5, max: 5 }, off: { max: -0.5 }, min: 8 },
    { id: 'safety_deep', label: 'Two safeties deep', side: 'def', roles: ['S'], off: { max: -9 }, min: 2 },
  ],
};

/** Every player of snap `row` (one of the 22) as lined up, or null for a kick, or a snap that doesn't replay (other engine). */
export function alignmentOf(wh: Warehouse, row: number): Aligned[] | null {
  const r = wh.plays[row];
  if (!r || isKickRow(r)) return null;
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
  let n = 0;
  for (const p of lineup) if (p.side === area.side && (!area.roles || area.roles.includes(p.role)) && within(p.across, area.across) && within(p.off, area.off) && ++n >= area.min) return true;
  return area.min <= 0;
}

/** A listing's mask (1 = this snap's lineup has the area), as `playerMask`. Kicks and snaps that don't replay read 0. */
export function areaMask(wh: Warehouse, area: AlignArea): Uint8Array {
  const out = new Uint8Array(wh.plays.length);
  wh.plays.forEach((_, i) => { const l = alignmentOf(wh, i); if (l && inArea(l, area)) out[i] = 1; });
  return out;
}
