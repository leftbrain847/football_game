/**
 * The person's depth chart when he sets it himself (`Decides.who.depth` not Staff; pure). In season his staff changes
 * nothing on it (../usage/inseason.ts): on Ask me what it would do waits for him (`LeagueSeason.asked`). In the summer
 * every other team's chart is built again; his stands, with the men who left taken out and the new ones behind.
 */
import { depthDataOf, DEFAULT_CHART_CONFIG, PACKAGE_IDS, PACKAGES, setSlot, teamChart, writeChart, type ChartSlot, type PackageChart, type PackageId, type TeamChart } from '../../franchise/chart';
import { DEFAULT_GEN } from '../../franchise/genconfig';
import type { DepthSlot } from '../../franchise/depth';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import type { DepthChange } from '../usage/inseason';
import { decidesIn } from './settings';

/** Whose chart its staff leaves alone, and whether it says what it would do; undefined: every staff runs its own. */
export function hisChart(state: FranchiseState): { team: TeamId; ask: boolean } | undefined {
  const d = decidesIn(state);
  return d && d.who.depth !== 'staff' ? { team: d.team, ask: d.who.depth === 'ask' } : undefined;
}

/**
 * `after` (its charts built again for the new rosters) with `team`'s chart as it stood in `before`: every man still
 * there keeps his place, the next man up takes a starter's who left (never one who starts elsewhere in the package),
 * and men who are new follow in the order the built chart has them. His locks and snap shares stay.
 */
export function keepChart(before: FranchiseState, after: FranchiseState, team: TeamId): FranchiseState {
  const old = teamChart(before, team), built = teamChart(after, team), active = new Set(after.rosters[team]?.active ?? []);
  const packages = {} as Record<PackageId, PackageChart>;
  for (const pkg of PACKAGE_IDS) {
    const was = old.packages[pkg], now = built.packages[pkg], pc: PackageChart = {}, starts = new Set<PlayerId>(), open: ChartSlot[] = [];
    for (const s of PACKAGES[pkg].slots) { const a = was[s]?.[0]; if (a && active.has(a)) starts.add(a); else open.push(s); }
    for (const s of PACKAGES[pkg].slots) {
      const here = (was[s] ?? []).filter((id) => active.has(id)), list = [...here, ...(now[s] ?? []).filter((id) => active.has(id) && !here.includes(id))];
      if (open.includes(s)) {
        const i = list.findIndex((id) => !starts.has(id));
        if (i > 0) list.unshift(...list.splice(i, 1));
        if (list[0]) starts.add(list[0]);
      }
      pc[s] = list.slice(0, Math.max(here.length, DEFAULT_GEN.depthPerSlot));
    }
    packages[pkg] = pc;
  }
  const chart: TeamChart = { packages, locks: old.locks, shares: old.shares };
  return writeChart(after, team, chart);
}

/** His staff's idea for the week, made on his chart: every package that has the slot. Start from the chart in force (../store/charts.ts). */
export function withDepthIdea(state: FranchiseState, team: TeamId, c: Pick<DepthChange, 'id' | 'slot' | 'lists'>): FranchiseState {
  const active = new Set(state.rosters[team]?.active ?? []);
  let s = state;
  for (const pkg of PACKAGE_IDS) for (const [slot, ids] of Object.entries(c.lists) as [DepthSlot, PlayerId[]][]) {
    if (!(PACKAGES[pkg].slots as readonly ChartSlot[]).includes(slot)) continue;
    // Only his place moves: whatever else the person has done to the list since stands.
    const list = teamChart(s, team, DEFAULT_CHART_CONFIG).packages[pkg][slot] ?? [];
    const next = slot === c.slot ? [c.id, ...list.filter((id) => id !== c.id)] : ids.includes(c.id) ? list : list.filter((id) => id !== c.id);
    if (next.length && next.every((id) => active.has(id)) && next.some((id, i) => id !== list[i])) s = setSlot(s, team, pkg, slot, next);
  }
  return s;
}

/** Is the idea still one: he is on the team, and doesn't start there already. */
export function ideaStands(state: FranchiseState, team: TeamId, c: Pick<DepthChange, 'id' | 'slot'>): boolean {
  const starter = depthDataOf(state).teams[team] ? PACKAGE_IDS.map((p) => teamChart(state, team).packages[p][c.slot]?.[0]).find((x) => x) : state.depthCharts[team]?.slots[c.slot]?.[0];
  return !!state.rosters[team]?.active.includes(c.id) && starter !== c.id;
}
