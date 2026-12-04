/**
 * The depth chart: per team, per personnel package, per slot, players in order (starter first). Pure moves that
 * return a new state, auto-fill by fit, and the per-slot fit every screen and the bridge read.
 *
 * Stored in `FranchiseState.extra.depth` (additive, no version bump): packages, locked slots, snap-share overrides
 * and snaps played per position (familiarity). A team with nothing stored gets a chart derived from its fr-model
 * depth chart, with any slot that has no list there auto-filled. Every write mirrors the packages back onto
 * `state.depthCharts` (MIRROR_ORDER), so code that reads the fr-model chart keeps working.
 *
 * Any player on the active roster can take any slot: playing out of position is a choice, priced by the fit model.
 */
import { DEPTH_SLOTS, emptySlots, isDepthSlot, type DepthSlot } from '../depth';
import { DEFAULT_FIT_CONFIG, fitAt, type Fit, type FitConfig, type PositionReps } from '../fit';
import { POSITIONS, type Position } from '../positions';
import type { RatingMapConfig } from '../ratings';
import { pinsOf, placePinned, withPins, type Pin } from '../pins';
import type { FranchiseState, Player, PlayerId, TeamId } from '../types';
import { CHART_SLOTS, DEFAULT_CHART_CONFIG, MIRROR_ORDER, PACKAGE_IDS, PACKAGES, type ChartConfig, type ChartSlot, type PackageId } from './config';

export type PackageChart = Partial<Record<ChartSlot, PlayerId[]>>;

export interface TeamChart {
  packages: Record<PackageId, PackageChart>;
  /** Slots auto-fill leaves alone. */
  locks: Partial<Record<PackageId, ChartSlot[]>>;
  /** Snap shares set by hand (else `rotation.shares`). */
  shares: Partial<Record<PackageId, Partial<Record<ChartSlot, number[]>>>>;
}

export interface DepthData {
  teams: Record<TeamId, TeamChart>;
  /** Snaps each player has played per position (fit familiarity). */
  reps: Record<PlayerId, PositionReps>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The stored depth data (empty when there is none or it isn't the right shape). */
export function depthDataOf(state: FranchiseState): DepthData {
  const d = state.extra?.['depth'];
  if (isObj(d) && isObj(d['teams']) && isObj(d['reps'])) return d as unknown as DepthData;
  return { teams: {}, reps: {} };
}

const withDepth = (state: FranchiseState, d: DepthData): FranchiseState => ({ ...state, extra: { ...state.extra, depth: d } });

export const repsOf = (state: FranchiseState, id: PlayerId): PositionReps => depthDataOf(state).reps[id] ?? {};

const healthy = (p: Player | undefined): p is Player => !!p && (!p.injury || p.injury.weeksOut <= 0);

/** Fit config for a slot: its position's, with the slot's own weights if it has them (cached). */
const slotConfigs = new WeakMap<FitConfig, Map<ChartSlot, FitConfig>>();
function slotConfig(slot: ChartSlot, cfg: FitConfig): FitConfig {
  const spec = CHART_SLOTS[slot];
  if (!spec.weights) return cfg;
  let m = slotConfigs.get(cfg);
  if (!m) slotConfigs.set(cfg, (m = new Map()));
  let c = m.get(slot);
  if (!c) m.set(slot, (c = { ...cfg, weights: { ...cfg.weights, [spec.position]: spec.weights } }));
  return c;
}

/** A player's fit at a slot (the slot's position, his snaps there, the slot's own weights). */
export function slotFit(state: FranchiseState, id: PlayerId, slot: ChartSlot, fitCfg: FitConfig = DEFAULT_FIT_CONFIG, map?: RatingMapConfig): Fit {
  const p = state.players[id];
  if (!p) throw new Error(`no player ${id}`);
  return fitAt(p, CHART_SLOTS[slot].position, { reps: repsOf(state, id), config: slotConfig(slot, fitCfg), map });
}

/** Overall-at-slot lookups for one state, memoised (auto-fill and unit ratings ask the same thing many times). */
export function fitTable(state: FranchiseState, fitCfg: FitConfig = DEFAULT_FIT_CONFIG): (id: PlayerId, slot: ChartSlot) => number {
  const memo = new Map<string, number>();
  return (id, slot) => {
    const k = `${id}|${slot}`;
    let v = memo.get(k);
    if (v === undefined) memo.set(k, (v = slotFit(state, id, slot, fitCfg).overall));
    return v;
  };
}

function emptyTeamChart(): TeamChart {
  const packages = {} as Record<PackageId, PackageChart>;
  for (const id of PACKAGE_IDS) packages[id] = {};
  return { packages, locks: {}, shares: {} };
}

/** Derived charts, per (immutable) state and team. */
const derived = new WeakMap<FranchiseState, Map<string, TeamChart>>();

/** A team's chart: stored, or derived from its fr-model depth chart (slots it lacks are auto-filled). */
export function teamChart(state: FranchiseState, teamId: TeamId, cfg: ChartConfig = DEFAULT_CHART_CONFIG): TeamChart {
  const stored = depthDataOf(state).teams[teamId];
  if (stored) return stored;
  let m = derived.get(state);
  if (!m) derived.set(state, (m = new Map()));
  const hit = cfg === DEFAULT_CHART_CONFIG ? m.get(teamId) : undefined;
  if (hit) return hit;
  const chart = deriveChart(state, teamId, cfg);
  if (cfg === DEFAULT_CHART_CONFIG) m.set(teamId, chart);
  return chart;
}

function deriveChart(state: FranchiseState, teamId: TeamId, cfg: ChartConfig): TeamChart {
  const base = state.depthCharts[teamId], chart = emptyTeamChart();
  for (const pkg of PACKAGE_IDS) for (const s of PACKAGES[pkg].slots) if (isDepthSlot(s) && base?.slots[s]?.length) chart.packages[pkg][s] = [...base.slots[s]];
  return autoFillChart(state, teamId, chart, PACKAGE_IDS, { onlyEmpty: true }, cfg);
}

/** Store a team's chart and mirror it onto the fr-model depth chart. */
export function writeChart(state: FranchiseState, teamId: TeamId, chart: TeamChart): FranchiseState {
  const d = depthDataOf(state), slots = emptySlots();
  for (const s of DEPTH_SLOTS) {
    const pkg = MIRROR_ORDER.find((p) => (PACKAGES[p].slots as readonly ChartSlot[]).includes(s));
    slots[s] = pkg ? [...(chart.packages[pkg][s] ?? [])] : [];
  }
  let next = withDepth(state, { ...d, teams: { ...d.teams, [teamId]: chart } });
  // A pinned player moved by hand in his slot keeps the new place; taken out of it, his pin goes.
  const pins = pinsOf(state, teamId);
  if (pins.length) {
    const kept: Pin[] = [];
    for (const p of pins) {
      const pkg = pinPackage(p.slot), at = pkg ? (chart.packages[pkg][p.slot] ?? []).indexOf(p.id) : -1;
      if (at >= 0) kept.push({ ...p, index: at });
    }
    next = withPins(next, teamId, kept);
  }
  return { ...next, depthCharts: { ...next.depthCharts, [teamId]: { teamId, slots } } };
}

const setPkg = (chart: TeamChart, pkg: PackageId, pc: PackageChart): TeamChart => ({ ...chart, packages: { ...chart.packages, [pkg]: pc } });

function checkPlayers(state: FranchiseState, teamId: TeamId, ids: readonly PlayerId[]): void {
  const r = state.rosters[teamId];
  if (!r) throw new Error(`no team ${teamId}`);
  for (const id of ids) if (!r.active.includes(id)) throw new Error(`${id} is not on ${teamId}'s active roster`);
  if (new Set(ids).size !== ids.length) throw new Error('a player is listed twice in one slot');
}

const inPackage = (pkg: PackageId, slot: ChartSlot): boolean => (PACKAGES[pkg].slots as readonly ChartSlot[]).includes(slot);

/** Set one slot's list in one package. Any active player can take any slot. */
export function setSlot(state: FranchiseState, teamId: TeamId, pkg: PackageId, slot: ChartSlot, ids: readonly PlayerId[], cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  if (!inPackage(pkg, slot)) throw new Error(`${slot} isn't in ${pkg}`);
  checkPlayers(state, teamId, ids);
  const chart = teamChart(state, teamId, cfg);
  return writeChart(state, teamId, setPkg(chart, pkg, { ...chart.packages[pkg], [slot]: [...ids] }));
}

/**
 * Put a player at a place in a slot's list (0 = starter). If he starts elsewhere in the package, the two swap:
 * whoever he displaces takes his old starting spot, so a package never loses a starter to a move.
 */
export function placePlayer(state: FranchiseState, teamId: TeamId, pkg: PackageId, slot: ChartSlot, id: PlayerId, index = 0, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  if (!inPackage(pkg, slot)) throw new Error(`${slot} isn't in ${pkg}`);
  checkPlayers(state, teamId, [id]);
  const chart = teamChart(state, teamId, cfg), pc: PackageChart = { ...chart.packages[pkg] };
  const list = (pc[slot] ?? []).filter((x) => x !== id), at = Math.max(0, Math.min(index, list.length));
  const displaced = at === 0 ? list[0] : undefined;
  list.splice(at, 0, id);
  pc[slot] = list;
  if (at === 0) {
    const from = PACKAGES[pkg].slots.find((s) => s !== slot && pc[s]?.[0] === id);
    if (from) {
      const rest = pc[from]!.slice(1).filter((x) => x !== displaced);
      pc[from] = displaced ? [displaced, ...rest] : rest;
      if (displaced) pc[slot] = [id, ...list.slice(1).filter((x) => x !== displaced)];
    }
  }
  return writeChart(state, teamId, setPkg(chart, pkg, pc));
}

/** Swap the starters of two slots in a package. */
export function swapStarters(state: FranchiseState, teamId: TeamId, pkg: PackageId, a: ChartSlot, b: ChartSlot, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  const pc = teamChart(state, teamId, cfg).packages[pkg], sa = pc[a]?.[0], sb = pc[b]?.[0];
  if (!sa && !sb) return state;
  const la = (pc[a] ?? []).slice(1).filter((x) => x !== sb), lb = (pc[b] ?? []).slice(1).filter((x) => x !== sa);
  const chart = teamChart(state, teamId, cfg);
  return writeChart(state, teamId, setPkg(chart, pkg, { ...pc, [a]: sb ? [sb, ...la] : la, [b]: sa ? [sa, ...lb] : lb }));
}

/** Take a player out of a slot. */
export function removeFromSlot(state: FranchiseState, teamId: TeamId, pkg: PackageId, slot: ChartSlot, id: PlayerId, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  const pc = teamChart(state, teamId, cfg).packages[pkg];
  return setSlot(state, teamId, pkg, slot, (pc[slot] ?? []).filter((x) => x !== id), cfg);
}

export const isLocked = (chart: TeamChart, pkg: PackageId, slot: ChartSlot): boolean => (chart.locks[pkg] ?? []).includes(slot);

/** Lock or unlock a slot (auto-fill leaves locked slots alone). */
export function toggleLock(state: FranchiseState, teamId: TeamId, pkg: PackageId, slot: ChartSlot, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  const chart = teamChart(state, teamId, cfg), cur = chart.locks[pkg] ?? [];
  const locks = cur.includes(slot) ? cur.filter((s) => s !== slot) : [...cur, slot];
  return writeChart(state, teamId, { ...chart, locks: { ...chart.locks, [pkg]: locks } });
}

/** Set a slot's snap shares by hand (starter first; `null` = back to the default). */
export function setShares(state: FranchiseState, teamId: TeamId, pkg: PackageId, slot: ChartSlot, shares: number[] | null, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  const chart = teamChart(state, teamId, cfg), cur = { ...chart.shares[pkg] };
  if (shares) cur[slot] = shares.map((s) => Math.max(0, s)); else delete cur[slot];
  return writeChart(state, teamId, { ...chart, shares: { ...chart.shares, [pkg]: cur } });
}

export interface AutoFillOptions {
  /** Fill only slots with nobody listed. */
  onlyEmpty?: boolean;
  fit?: FitConfig;
}

/**
 * Best by fit: per package, slots in their listed priority take the best healthy active player not already
 * starting in that package; backups are the next best (non-starters first). Players who start on the other side of
 * the ball go last (no two-way players unless nobody else is left; a move made by hand stays the user's call).
 * Locked slots are kept and their starters reserved. Deterministic: ties go to the lower player id.
 */
export function autoFillChart(state: FranchiseState, teamId: TeamId, chart: TeamChart, pkgs: readonly PackageId[], o: AutoFillOptions = {}, cfg: ChartConfig = DEFAULT_CHART_CONFIG): TeamChart {
  const roster = state.rosters[teamId];
  if (!roster) throw new Error(`no team ${teamId}`);
  const fit = fitTable(state, o.fit), pool = roster.active.filter((id) => healthy(state.players[id])).sort();
  let out = chart;
  for (const pkg of pkgs) {
    const spec = PACKAGES[pkg], pc: PackageChart = { ...out.packages[pkg] };
    const keep = (s: ChartSlot): boolean => isLocked(out, pkg, s) || (!!o.onlyEmpty && (pc[s]?.length ?? 0) > 0);
    const starting = new Set<PlayerId>();
    for (const s of spec.slots) if (keep(s) && pc[s]?.[0]) starting.add(pc[s]![0]!);
    const twoWay = startersOn(out, spec.side === 'offense' ? 'defense' : spec.side === 'defense' ? 'offense' : null);
    const ranked = (s: ChartSlot): PlayerId[] => [...pool].sort((a, b) => Number(twoWay.has(a)) - Number(twoWay.has(b)) || fit(b, s) - fit(a, s) || (a < b ? -1 : 1));
    const fills: [ChartSlot, PlayerId[]][] = [];
    for (const s of spec.slots) {
      if (keep(s)) continue;
      const r = ranked(s), starter = r.find((id) => !starting.has(id));
      if (!starter) { pc[s] = []; continue; }
      starting.add(starter);
      fills.push([s, r]);
      pc[s] = [starter];
    }
    for (const [s, r] of fills) {
      const starter = pc[s]![0]!, rest = r.filter((id) => id !== starter);
      const backups = [...rest.filter((id) => !starting.has(id)), ...rest.filter((id) => starting.has(id))].slice(0, cfg.depthPerSlot - 1);
      pc[s] = [starter, ...backups];
    }
    out = setPkg(out, pkg, pc);
  }
  return applyPins(state, teamId, out, cfg);
}

/** The package a pin is read from: the first that mirrors onto the fr-model chart, else the first with the slot. */
function pinPackage(slot: ChartSlot): PackageId | undefined {
  return MIRROR_ORDER.find((p) => inPackage(p, slot)) ?? PACKAGE_IDS.find((p) => inPackage(p, slot));
}

/** Put pinned players (../pins.ts) at their places in every package that has their slot. */
export function applyPins(state: FranchiseState, teamId: TeamId, chart: TeamChart, cfg: ChartConfig = DEFAULT_CHART_CONFIG): TeamChart {
  const pins = pinsOf(state, teamId);
  if (!pins.length) return chart;
  let out = chart;
  for (const pkg of PACKAGE_IDS) {
    const mine = pins.filter((p) => inPackage(pkg, p.slot));
    if (!mine.length) continue;
    const pc: PackageChart = { ...out.packages[pkg] };
    for (const p of mine) {
      // A pinned starter doesn't also start somewhere else in the package: the next man there starts.
      if (p.index === 0) for (const s of PACKAGES[pkg].slots) if (s !== p.slot && pc[s]?.[0] === p.id) pc[s] = pc[s]!.slice(1);
      pc[p.slot] = placePinned(pc[p.slot] ?? [], p.id, p.index, cfg.depthPerSlot);
    }
    out = setPkg(out, pkg, pc);
  }
  return out;
}

/** Everyone starting in a package of one side (none for `null`). */
function startersOn(chart: TeamChart, side: 'offense' | 'defense' | null): Set<PlayerId> {
  const out = new Set<PlayerId>();
  if (side) for (const p of PACKAGE_IDS) if (PACKAGES[p].side === side) for (const s of PACKAGES[p].slots) { const id = chart.packages[p][s]?.[0]; if (id) out.add(id); }
  return out;
}

/** Auto-fill packages of a team (all by default), keeping locked slots. */
export function autoFill(state: FranchiseState, teamId: TeamId, pkgs: readonly PackageId[] = PACKAGE_IDS, o: AutoFillOptions = {}, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  return writeChart(state, teamId, autoFillChart(state, teamId, teamChart(state, teamId, cfg), pkgs, o, cfg));
}

/** Development hook: add snaps at positions (from a game's snap counts). Familiarity grows from these. */
export function recordSnaps(state: FranchiseState, snaps: readonly { id: PlayerId; position: Position; snaps: number }[]): FranchiseState {
  const d = depthDataOf(state), reps = { ...d.reps };
  for (const s of snaps) {
    if (!POSITIONS.includes(s.position) || !(s.snaps > 0)) continue;
    const cur = reps[s.id] ?? {};
    reps[s.id] = { ...cur, [s.position]: (cur[s.position] ?? 0) + s.snaps };
  }
  return withDepth(state, { ...d, reps });
}

/** Whether a slot is one of the fr-model's (some code still reads `state.depthCharts`). */
export const isMirrored = (slot: ChartSlot): slot is DepthSlot => isDepthSlot(slot);
