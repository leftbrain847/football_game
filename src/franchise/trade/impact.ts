/**
 * What a trade does to a team (pure): who would play where, how its unit ratings move, and what it does to the cap.
 * Worked out by making the trade on a copy and reading it with the functions the depth chart and the cap already use,
 * so the screen can only say what happens. A trade puts a man on the roster, not in the lineup (./execute.ts fills
 * only empty spots): `startHim` is the depth chart move that does.
 */
import { candidatesFor, CHART_SLOTS, isLocked, isRoleSlot, PACKAGE_IDS, PACKAGES, placePlayer, setSlot, slotFit, starterOf, teamChart, unitRatings, type ChartSlot, type PackageId, type UnitRatings } from '../chart';
import { capHit, capSpace, DEFAULT_CONTRACT_CONFIG, type ContractConfig } from '../contracts';
import { pinsOf } from '../pins';
import type { FranchiseState, PlayerId, TeamId } from '../types';

/** A starting spot changing hands: `to` in, `from` out (null: nobody), with each man's fit there. */
export interface SpotChange { slot: ChartSlot; from: PlayerId | null; to: PlayerId | null; fromFit: number | null; toFit: number | null }

/** The packages a team's first-choice eleven (and kicker, punter) are read from. */
const FIRST: readonly PackageId[] = ['off_base', 'def_base', 'st_fg', 'st_punt'];

const starter = (state: FranchiseState, team: TeamId, pkg: PackageId, slot: ChartSlot): PlayerId | null => starterOf(state, teamChart(state, team), pkg, slot);
const fitOf = (state: FranchiseState, id: PlayerId | null, slot: ChartSlot): number | null => (id && state.players[id] ? slotFit(state, id, slot).overall : null);

/**
 * Where he helps most: the spot of his own position where he beats the starter by most (or trails him by least).
 * Spots held by a pinned man or locked are left alone; null when there is none. `gain`: his fit less the starter's.
 */
export function bestSpotFor(state: FranchiseState, team: TeamId, id: PlayerId): (SpotChange & { gain: number }) | null {
  const p = state.players[id], pinned = new Set(pinsOf(state, team).filter((x) => x.index === 0).map((x) => x.slot));
  if (!p) return null;
  const chart = teamChart(state, team);
  let best: (SpotChange & { gain: number }) | null = null;
  for (const pkg of FIRST) for (const slot of PACKAGES[pkg].slots) {
    if (CHART_SLOTS[slot].position !== p.position || isRoleSlot(slot) || pinned.has(slot) || isLocked(chart, pkg, slot)) continue;
    const from = starter(state, team, pkg, slot);
    if (from === id) return { slot, from, to: id, fromFit: fitOf(state, id, slot), toFit: fitOf(state, id, slot), gain: 0 };
    const toFit = fitOf(state, id, slot)!, fromFit = fitOf(state, from, slot), gain = toFit - (fromFit ?? 0);
    if (!best || gain > best.gain) best = { slot, from, to: id, fromFit, toFit, gain };
  }
  return best;
}

/** He starts at `slot` in every group that has it (locked spots stay as they are); the man he passes is next in line. */
export function startHim(state: FranchiseState, team: TeamId, id: PlayerId, slot: ChartSlot): FranchiseState {
  let s = state;
  for (const pkg of PACKAGE_IDS) {
    if (!(PACKAGES[pkg].slots as readonly ChartSlot[]).includes(slot) || isLocked(teamChart(s, team), pkg, slot)) continue;
    if (teamChart(s, team).packages[pkg][slot]?.[0] !== id) s = placePlayer(s, team, pkg, slot, id, 0);
  }
  return s;
}

/** A group where one man starts at two spots: losing a starter moves up the next name, who may already start elsewhere. */
function twice(state: FranchiseState, team: TeamId, pkg: PackageId): [ChartSlot, ChartSlot] | null {
  const at = new Map<PlayerId, ChartSlot>();
  for (const slot of PACKAGES[pkg].slots) {
    const id = starter(state, team, pkg, slot);
    if (!id) continue;
    const had = at.get(id);
    if (had) return [had, slot];
    at.set(id, slot);
  }
  return null;
}

/**
 * The lineup with nobody starting at two spots in a group: he keeps whichever spot leaves the group better, and the
 * best man who isn't starting takes the other. A chart with no such man is handed back as it is.
 */
export function fillHoles(state: FranchiseState, team: TeamId): FranchiseState {
  let s = state;
  for (const pkg of PACKAGE_IDS) {
    if (PACKAGES[pkg].side === 'special') continue; // a returner or a holder starts elsewhere too
    for (let guard = 0; guard < PACKAGES[pkg].slots.length; guard++) {
      const both = twice(s, team, pkg);
      if (!both) break;
      const tries = both.flatMap((open) => {
        const next = candidatesFor(s, team, pkg, open).find((c) => !c.startsAt && !c.injured);
        return next ? [setSlot(s, team, pkg, open, [next.id, ...(teamChart(s, team).packages[pkg][open] ?? []).filter((id) => id !== next.id)])] : [];
      });
      if (!tries.length) break;
      s = tries.reduce((a, b) => (groupFit(b, team, pkg) > groupFit(a, team, pkg) ? b : a));
    }
  }
  return s;
}

/** A group's starters' fit, added up. */
const groupFit = (state: FranchiseState, team: TeamId, pkg: PackageId): number => PACKAGES[pkg].slots.reduce((a, slot) => a + (fitOf(state, starter(state, team, pkg, slot), slot) ?? 0), 0);

export interface TradeImpact {
  /** First-choice spots that change hands (kicking, holding and returning roles left out). */
  spots: SpotChange[];
  /** Every unit's rating before and after. */
  before: UnitRatings;
  after: UnitRatings;
  /** This season's cap, in thousands: each man coming in, and the room before and after (below 0: over the cap). */
  cap: { hits: Record<PlayerId, number>; before: number; after: number };
}

/** What moved for `team` between two states of its franchise (a trade carried out, a lineup changed after it). */
export function teamImpact(before: FranchiseState, after: FranchiseState, team: TeamId, cfg: ContractConfig = DEFAULT_CONTRACT_CONFIG): TradeImpact {
  const spots: SpotChange[] = [], year = before.clock.year, hits: Record<PlayerId, number> = {};
  for (const pkg of FIRST) for (const slot of PACKAGES[pkg].slots) {
    if (isRoleSlot(slot)) continue;
    const from = starter(before, team, pkg, slot), to = starter(after, team, pkg, slot);
    if (from !== to) spots.push({ slot, from, to, fromFit: fitOf(before, from, slot), toFit: fitOf(after, to, slot) });
  }
  const had = new Set(before.rosters[team]?.active ?? []);
  for (const id of after.rosters[team]?.active ?? []) if (!had.has(id)) hits[id] = capHit(after.players[id]!.contract, year);
  return { spots, before: unitRatings(before, team), after: unitRatings(after, team), cap: { hits, before: capSpace(before, team, year, cfg), after: capSpace(after, team, year, cfg) } };
}
