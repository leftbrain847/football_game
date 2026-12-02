/**
 * Depth chart rules: which package a situation calls for, formation legality, chart validation, unit ratings
 * (and their change before a move is committed), and rotation with the fatigue hook. Pure.
 */
import type { Situation } from '../../../engine/src';
import type { Issue } from '../roster';
import { DEFAULT_FIT_CONFIG, type FitConfig } from '../fit';
import { POSITION_SPECS, type Position, type Side } from '../positions';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { fitTable, slotFit, teamChart, type TeamChart } from './chart';
import {
  CHART_SLOTS, DEFAULT_CHART_CONFIG, isRoleSlot, PACKAGE_IDS, PACKAGES, UNIT_IDS, type ChartConfig, type ChartSlot, type PackageId, type PackageSpec, type UnitId,
} from './config';

// --- situations ------------------------------------------------------------------------------------------------------

export interface PackageSituation extends Situation {
  /** Seconds left in the half, when the game keeps a clock. */
  secondsLeft?: number;
}

/** The package a side sends out. Defense follows the engine's package call, with goal line D in place of base. */
export function packageFor(side: Exclude<Side, 'special'>, sit: PackageSituation, enginePackageId: string | null = null, cfg: ChartConfig = DEFAULT_CHART_CONFIG): PackageId {
  const s = cfg.situations, goal = sit.yardsToGoal <= s.goalLineYds;
  if (side === 'offense') {
    if (goal) return 'off_goal';
    if (sit.distance <= s.shortYardageDistance && s.shortYardageDowns.includes(sit.down)) return 'off_short';
    if (sit.secondsLeft !== undefined && sit.secondsLeft <= s.twoMinuteSeconds) return 'off_2min';
    return 'off_base';
  }
  const byEngine = PACKAGE_IDS.find((p) => PACKAGES[p].side === 'defense' && PACKAGES[p].engine === enginePackageId && p !== 'def_goal');
  if (goal && (byEngine ?? 'def_base') === 'def_base') return 'def_goal';
  return byEngine ?? 'def_base';
}

// --- legality --------------------------------------------------------------------------------------------------------

const LINEMEN: readonly ChartSlot[] = ['LT', 'LG', 'C', 'RG', 'RT'];

/** Is a package a legal formation? (11 on the field, offense: one QB, five linemen, seven on the line.) */
export function packageIssues(id: PackageId, spec: PackageSpec = PACKAGES[id], cfg: ChartConfig = DEFAULT_CHART_CONFIG): Issue[] {
  const out: Issue[] = [], at = `packages.${id}`, n = spec.slots.length;
  if (new Set(spec.slots).size !== n) out.push({ level: 'error', path: at, message: `${spec.label} lists a slot twice.` });
  for (const s of spec.slots) if (CHART_SLOTS[s].side !== spec.side) out.push({ level: 'error', path: at, message: `${spec.label}: ${s} is a ${CHART_SLOTS[s].side} slot.` });
  if (spec.side === 'special') return out;
  if (n !== cfg.onField) out.push({ level: 'error', path: at, message: `${spec.label} puts ${n} on the field, not ${cfg.onField}.` });
  if (spec.side === 'offense') {
    if (spec.slots.filter((s) => s === 'QB').length !== 1) out.push({ level: 'error', path: at, message: `${spec.label} needs one quarterback.` });
    const ol = spec.slots.filter((s) => LINEMEN.includes(s)).length, line = spec.slots.filter((s) => CHART_SLOTS[s].onLine).length;
    if (ol !== cfg.linemen) out.push({ level: 'error', path: at, message: `${spec.label} has ${ol} linemen, not ${cfg.linemen}.` });
    if (line < cfg.minOnLine) out.push({ level: 'error', path: at, message: `${spec.label} has ${line} on the line; at least ${cfg.minOnLine}.` });
  }
  return out;
}

/** Problems with one team's chart: errors break the rules, warnings are choices worth a second look. */
export function chartIssues(state: FranchiseState, teamId: TeamId, cfg: ChartConfig = DEFAULT_CHART_CONFIG, fitCfg: FitConfig = DEFAULT_FIT_CONFIG): Issue[] {
  const roster = state.rosters[teamId];
  if (!roster) return [{ level: 'error', path: `depth.${teamId}`, message: `No roster for ${teamId}.` }];
  const chart = teamChart(state, teamId, cfg), out: Issue[] = [];
  const healthy = (id: PlayerId): boolean => { const p = state.players[id]; return !!p && (!p.injury || p.injury.weeksOut <= 0); };
  const name = (id: PlayerId): string => { const p = state.players[id]; return p ? `${p.firstName} ${p.lastName}` : id; };
  const sides: Record<Side, number> = { offense: 0, defense: 0, special: 0 };
  for (const id of roster.active) if (healthy(id)) sides[POSITION_SPECS[state.players[id]!.position].side]++;
  for (const pkg of PACKAGE_IDS) {
    const spec = PACKAGES[pkg], pc = chart.packages[pkg], at = `depth.${teamId}.${pkg}`;
    out.push(...packageIssues(pkg, spec, cfg));
    if (spec.side !== 'special' && sides[spec.side] < spec.slots.length) {
      out.push({ level: 'error', path: at, message: `${sides[spec.side]} healthy ${spec.side} players for ${spec.slots.length} spots in ${spec.label}.` });
    }
    const starters = new Map<PlayerId, ChartSlot>();
    for (const s of spec.slots) {
      const ids = pc[s] ?? [], where = `${at}.${s}`;
      for (const id of ids) if (!roster.active.includes(id)) out.push({ level: 'error', path: where, message: `${name(id)} is at ${s} but not on the active roster.` });
      if (new Set(ids).size !== ids.length) out.push({ level: 'error', path: where, message: `A player is listed twice at ${s}.` });
      const st = ids.find(healthy);
      if (!st) { out.push({ level: 'error', path: where, message: `Nobody healthy at ${CHART_SLOTS[s].label} in ${spec.label}.` }); continue; }
      if (st !== ids[0]) out.push({ level: 'warning', path: where, message: `${name(ids[0]!)} is hurt; ${name(st)} starts at ${s}.` });
      if (starters.has(st) && spec.side !== 'special') out.push({ level: 'error', path: where, message: `${name(st)} starts at both ${starters.get(st)} and ${s} in ${spec.label}.` });
      starters.set(st, s);
      if (!isRoleSlot(s) && state.players[st] && roster.active.includes(st)) {
        const f = slotFit(state, st, s, fitCfg);
        if (f.familiarity < cfg.warnFamiliarity) out.push({ level: 'warning', path: where, message: `${name(st)} (${state.players[st]!.position}) is new at ${s}: ${f.why}.` });
      }
    }
  }
  return out;
}

// --- unit ratings ----------------------------------------------------------------------------------------------------

/** The healthy starter of a slot in a package, or null. */
export function starterOf(state: FranchiseState, chart: TeamChart, pkg: PackageId, slot: ChartSlot): PlayerId | null {
  for (const id of chart.packages[pkg][slot] ?? []) {
    const p = state.players[id];
    if (p && (!p.injury || p.injury.weeksOut <= 0)) return id;
  }
  return null;
}

export type UnitRatings = Record<UnitId, number> & { offense: number; defense: number; team: number };

/** Unit ratings: the weighted mean of the starters' fit at each unit's slots; offense, defense and team from those. */
export function unitRatings(state: FranchiseState, teamId: TeamId, cfg: ChartConfig = DEFAULT_CHART_CONFIG, fitCfg: FitConfig = DEFAULT_FIT_CONFIG): UnitRatings {
  const chart = teamChart(state, teamId, cfg), fit = fitTable(state, fitCfg), out = {} as UnitRatings;
  for (const u of UNIT_IDS) {
    const spec = cfg.units[u];
    let s = 0, w = 0;
    for (const [slot, wk] of Object.entries(spec.slots) as [ChartSlot, number][]) {
      const pkg = (PACKAGES[spec.package].slots as readonly ChartSlot[]).includes(slot) ? spec.package : PACKAGE_IDS.find((p) => (PACKAGES[p].slots as readonly ChartSlot[]).includes(slot));
      const id = pkg ? starterOf(state, chart, pkg, slot) : null;
      s += (id ? fit(id, slot) : cfg.emptyFit) * wk;
      w += wk;
    }
    out[u] = w > 0 ? Math.round(s / w) : 0;
  }
  out.offense = Math.round((out.passing + out.rushing + out.protection) / 3);
  out.defense = Math.round((out.passRush + out.runDefense + out.coverage) / 3);
  out.team = Math.round((out.offense * 2 + out.defense * 2 + out.special) / 5);
  return out;
}

/** A package's rating: the mean fit of its healthy starters (empty slots count `emptyFit`). */
export function packageRating(state: FranchiseState, teamId: TeamId, pkg: PackageId, cfg: ChartConfig = DEFAULT_CHART_CONFIG, fitCfg: FitConfig = DEFAULT_FIT_CONFIG): number {
  const chart = teamChart(state, teamId, cfg), fit = fitTable(state, fitCfg), slots = PACKAGES[pkg].slots;
  const sum = slots.reduce((s, slot) => { const id = starterOf(state, chart, pkg, slot); return s + (id ? fit(id, slot) : cfg.emptyFit); }, 0);
  return Math.round(sum / slots.length);
}

/** What a move would change: every unit and package rating, after − before (zero entries left out). */
export function ratingDeltas(before: FranchiseState, after: FranchiseState, teamId: TeamId, cfg: ChartConfig = DEFAULT_CHART_CONFIG): Partial<Record<UnitId | 'offense' | 'defense' | 'team' | PackageId, number>> {
  const a = unitRatings(before, teamId, cfg), b = unitRatings(after, teamId, cfg), out: Partial<Record<string, number>> = {};
  for (const k of Object.keys(a) as (keyof UnitRatings)[]) if (b[k] !== a[k]) out[k] = b[k] - a[k];
  for (const p of PACKAGE_IDS) { const d = packageRating(after, teamId, p, cfg) - packageRating(before, teamId, p, cfg); if (d) out[p] = d; }
  return out;
}

// --- rotation and fatigue ----------------------------------------------------------------------------------------------

/** A slot's snap shares over its listed players (healthy ones; shares renormalised to sum to 1). */
export function snapShares(state: FranchiseState, chart: TeamChart, pkg: PackageId, slot: ChartSlot, cfg: ChartConfig = DEFAULT_CHART_CONFIG): { id: PlayerId; share: number }[] {
  const ids = (chart.packages[pkg][slot] ?? []).filter((id) => { const p = state.players[id]; return !!p && (!p.injury || p.injury.weeksOut <= 0); });
  const raw = chart.shares[pkg]?.[slot] ?? cfg.rotation.shares[slot] ?? [1];
  const list = ids.map((id, i) => ({ id, share: raw[i] ?? 0 }));
  const total = list.reduce((s, x) => s + x.share, 0);
  if (total <= 0) return ids.length ? [{ id: ids[0]!, share: 1 }, ...ids.slice(1).map((id) => ({ id, share: 0 }))] : [];
  return list.map((x) => ({ id: x.id, share: x.share / total }));
}

/** Fatigue per player, 0 (fresh) to 1. */
export type Fatigue = Record<PlayerId, number>;

/**
 * Who takes this snap at a slot: the player furthest behind his share (`share · (snaps + 1) − played`), skipping
 * anyone tired past `subAt` (unless everyone is). Ties go down the list. Deterministic.
 */
export function pickForSnap(shares: readonly { id: PlayerId; share: number }[], played: Readonly<Record<PlayerId, number>>, fatigue: Readonly<Fatigue> = {}, cfg: ChartConfig = DEFAULT_CHART_CONFIG): PlayerId | null {
  const live = shares.filter((s) => s.share > 0);
  if (!live.length) return shares[0]?.id ?? null;
  const fresh = live.filter((s) => (fatigue[s.id] ?? 0) < cfg.rotation.subAt), pool = fresh.length ? fresh : live;
  const total = live.reduce((n, s) => n + (played[s.id] ?? 0), 0) + 1;
  let best = pool[0]!, bestNeed = -Infinity;
  for (const s of pool) {
    const need = s.share * total - (played[s.id] ?? 0);
    if (need > bestNeed + 1e-9) { best = s; bestNeed = need; }
  }
  return best.id;
}

/** After a snap: players on the field tire (by position), everyone else recovers. A new object. */
export function tickFatigue(fatigue: Readonly<Fatigue>, onField: readonly { id: PlayerId; position: Position }[], bench: readonly PlayerId[], cfg: ChartConfig = DEFAULT_CHART_CONFIG): Fatigue {
  const r = cfg.rotation, out: Fatigue = { ...fatigue };
  for (const p of onField) out[p.id] = Math.min(1, (out[p.id] ?? 0) + (r.perSnapByPosition[p.position] ?? r.perSnap));
  for (const id of bench) out[id] = Math.max(0, (out[id] ?? 0) - r.recoverPerSnap);
  return out;
}
