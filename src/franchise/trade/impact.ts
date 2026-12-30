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

/** Everyone who starts in some group on the other side of the ball. */
function otherSide(state: FranchiseState, team: TeamId, pkg: PackageId): Set<PlayerId> {
  const out = new Set<PlayerId>(), side = PACKAGES[pkg].side === 'offense' ? 'defense' : 'offense';
  for (const p of PACKAGE_IDS) if (PACKAGES[p].side === side) for (const slot of PACKAGES[p].slots) { const id = starter(state, team, p, slot); if (id) out.add(id); }
  return out;
}

/**
 * The next man for an open spot: one of its own position who isn't starting, best fit first; then anyone who isn't;
 * a man who starts on the other side of the ball only when nobody else is left (as auto-fill does).
 */
function nextMan(state: FranchiseState, team: TeamId, pkg: PackageId, slot: ChartSlot): PlayerId | null {
  const busy = otherSide(state, team, pkg), free = candidatesFor(state, team, pkg, slot).filter((c) => !c.startsAt && !c.injured);
  return (free.find((c) => c.natural && !busy.has(c.id)) ?? free.find((c) => !busy.has(c.id)) ?? free[0])?.id ?? null;
}

const startNext = (state: FranchiseState, team: TeamId, pkg: PackageId, slot: ChartSlot): FranchiseState | null => {
  const id = nextMan(state, team, pkg, slot);
  return id ? setSlot(state, team, pkg, slot, [id, ...(teamChart(state, team).packages[pkg][slot] ?? []).filter((x) => x !== id)]) : null;
};

/**
 * The lineup after a man left with nobody asked to do two jobs. In a group, a man at two spots keeps whichever leaves
 * the group better and the next man takes the other. Across the ball, a spot that changed hands since `before` never
 * goes to a man who starts on the other side while someone else can take it; a two-way player who was one already
 * stays one. Nobody doubled: handed back as it is.
 */
export function fillHoles(state: FranchiseState, team: TeamId, before: FranchiseState = state): FranchiseState {
  let s = state;
  for (const pkg of PACKAGE_IDS) {
    if (PACKAGES[pkg].side === 'special') continue; // a returner or a holder starts elsewhere too
    for (let guard = 0; guard < PACKAGES[pkg].slots.length; guard++) {
      const both = twice(s, team, pkg);
      if (!both) break;
      const tries = both.flatMap((open) => startNext(s, team, pkg, open) ?? []);
      if (!tries.length) break;
      s = tries.reduce((a, b) => (groupFit(b, team, pkg) > groupFit(a, team, pkg) ? b : a));
    }
  }
  for (const pkg of PACKAGE_IDS) {
    if (PACKAGES[pkg].side === 'special') continue;
    for (const slot of PACKAGES[pkg].slots) {
      const id = starter(s, team, pkg, slot);
      if (!id || id === starter(before, team, pkg, slot) || !otherSide(s, team, pkg).has(id)) continue;
      const next = nextMan(s, team, pkg, slot);
      if (next && !otherSide(s, team, pkg).has(next)) s = startNext(s, team, pkg, slot)!;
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
