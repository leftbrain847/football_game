/**
 * What the depth chart screen shows, computed purely: ranked candidates for a slot, the rating change a move would
 * make, and a side-by-side comparison of two players at a slot.
 */
import type { FitConfig } from '../fit';
import { DEFAULT_FIT_CONFIG } from '../fit';
import type { Position } from '../positions';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { placePlayer, slotFit, teamChart } from './chart';
import { CHART_SLOTS, DEFAULT_CHART_CONFIG, PACKAGES, type ChartConfig, type ChartSlot, type PackageId, type UnitId } from './config';
import { ratingDeltas } from './rules';

export interface CandidateRow {
  id: PlayerId;
  name: string;
  jersey: number;
  position: Position;
  /** Overall at this slot. */
  fit: number;
  /** His own position is the slot's. */
  natural: boolean;
  familiarity: number;
  why: string;
  /** The slot he starts at in this package, if any. */
  startsAt: ChartSlot | null;
  /** His place in this slot's list (0 = starter), or −1. */
  depth: number;
  injured: boolean;
}

/** `best`: everyone by fit; `position`: only players of the slot's position. */
export type CandidateFilter = 'best' | 'position';

/** The team's active players ranked for a slot (fit, then id). */
export function candidatesFor(state: FranchiseState, teamId: TeamId, pkg: PackageId, slot: ChartSlot, filter: CandidateFilter = 'best', fitCfg: FitConfig = DEFAULT_FIT_CONFIG): CandidateRow[] {
  const roster = state.rosters[teamId];
  if (!roster) return [];
  const pc = teamChart(state, teamId).packages[pkg], pos = CHART_SLOTS[slot].position, list = pc[slot] ?? [];
  const starts = new Map<PlayerId, ChartSlot>();
  for (const s of PACKAGES[pkg].slots) { const id = pc[s]?.[0]; if (id && !starts.has(id)) starts.set(id, s); }
  return roster.active
    .filter((id) => filter === 'best' || state.players[id]!.position === pos)
    .map((id) => {
      const p = state.players[id]!, f = slotFit(state, id, slot, fitCfg);
      return {
        id, name: `${p.firstName} ${p.lastName}`, jersey: p.jersey, position: p.position, fit: f.overall, natural: f.natural,
        familiarity: f.familiarity, why: f.why, startsAt: starts.get(id) ?? null, depth: list.indexOf(id), injured: !!p.injury && p.injury.weeksOut > 0,
      };
    })
    .sort((a, b) => b.fit - a.fit || (a.id < b.id ? -1 : 1));
}

export interface MovePreview {
  /** The state if the move is made (commit it as is). */
  after: FranchiseState;
  /** Change of the package's rating. */
  pkg: number;
  /** The unit that moves most, if any. */
  unit: { id: UnitId; delta: number } | null;
  /** Every change (units, sides, team, packages). */
  all: ReturnType<typeof ratingDeltas>;
}

const UNIT_KEYS = new Set<string>(['passing', 'rushing', 'protection', 'passRush', 'runDefense', 'coverage', 'special']);

/** What starting `id` at `slot` would do, before it's done. */
export function previewMove(state: FranchiseState, teamId: TeamId, pkg: PackageId, slot: ChartSlot, id: PlayerId, index = 0, cfg: ChartConfig = DEFAULT_CHART_CONFIG): MovePreview {
  const after = placePlayer(state, teamId, pkg, slot, id, index, cfg), all = ratingDeltas(state, after, teamId, cfg);
  let unit: MovePreview['unit'] = null;
  for (const [k, v] of Object.entries(all) as [string, number][]) if (UNIT_KEYS.has(k) && (!unit || Math.abs(v) > Math.abs(unit.delta))) unit = { id: k as UnitId, delta: v };
  return { after, pkg: all[pkg] ?? 0, unit, all };
}

/** `higher`: the bigger number is better (shown as the winner); measurables are just facts. */
export interface CompareRow { label: string; a: number; b: number; higher: boolean }

/** Two players at one slot, side by side: overall, then each part of it, then the measurables. */
export function compareAt(state: FranchiseState, slot: ChartSlot, a: PlayerId, b: PlayerId, fitCfg: FitConfig = DEFAULT_FIT_CONFIG): { a: string; b: string; rows: CompareRow[] } {
  const fa = slotFit(state, a, slot, fitCfg), fb = slotFit(state, b, slot, fitCfg), pa = state.players[a]!, pb = state.players[b]!;
  const rows: CompareRow[] = [{ label: 'Overall here', a: fa.overall, b: fb.overall, higher: true }];
  fa.components.forEach((c, i) => rows.push({ label: c.label, a: c.value, b: fb.components[i]!.value, higher: true }));
  rows.push({ label: 'familiar %', a: Math.round(fa.familiarity * 100), b: Math.round(fb.familiarity * 100), higher: true });
  rows.push({ label: 'height (in)', a: pa.heightIn, b: pb.heightIn, higher: false }, { label: 'weight (lb)', a: pa.weightLb, b: pb.weightLb, higher: false });
  return { a: fa.why, b: fb.why, rows };
}
