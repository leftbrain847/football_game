/**
 * Reordering the depth chart by hand (the screen's drag handle, arrow keys and "Move to…"): pure moves on one
 * package's slot lists that return a new state.
 *
 * Pins (../pins.ts) are respected: a pinned player who isn't the one being moved keeps his place in his slot's list,
 * and the others flow around him. The pinned player himself can be moved by hand exactly as before: within his slot
 * his pin follows him to the new place, and taken out of his slot his pin goes (writeChart).
 *
 * A move that changes nothing returns the same state (by reference), so a screen can skip the commit.
 */
import { pinsOf } from '../pins';
import type { FranchiseState, PlayerId, TeamId } from '../types';
import { setSlot, teamChart, writeChart } from './chart';
import { DEFAULT_CHART_CONFIG, PACKAGES, type ChartConfig, type ChartSlot, type PackageId } from './config';

/**
 * A list with `fixed` players held at their indices and everyone else in `rest` order around them; `insert` puts one
 * more player at (or, if a fixed player holds that index, nearest to) `at`. Fixed players not in the list are ignored.
 */
export function arrange(rest: readonly PlayerId[], fixed: ReadonlyMap<PlayerId, number>, insert?: { id: PlayerId; at: number }): PlayerId[] {
  const list = insert ? rest.filter((x) => x !== insert.id) : [...rest];
  const n = list.length + (insert ? 1 : 0);
  const held = new Map<number, PlayerId>();
  const pinned = list.filter((x) => fixed.has(x) && x !== insert?.id).sort((a, b) => fixed.get(a)! - fixed.get(b)! || (a < b ? -1 : 1));
  for (const id of pinned) {
    let i = Math.max(0, Math.min(fixed.get(id)!, n - 1));
    while (held.has(i) && i < n - 1) i++;
    while (held.has(i)) i--;
    held.set(i, id);
  }
  const open = Array.from({ length: n }, (_, i) => i).filter((i) => !held.has(i));
  const free = list.filter((x) => !pinned.includes(x));
  if (insert) {
    // The open index nearest `at` (ties: the lower one), and his place among the free players there.
    const want = Math.max(0, Math.min(insert.at, n - 1));
    let best = open[0]!;
    for (const i of open) if (Math.abs(i - want) < Math.abs(best - want)) best = i;
    free.splice(open.indexOf(best), 0, insert.id);
  }
  const out: PlayerId[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) out.push(held.get(i) ?? free[k++]!);
  return out;
}

/** The players pinned to `slot` (other than `except`), by their place in it. */
function pinnedIn(state: FranchiseState, teamId: TeamId, slot: ChartSlot, except?: PlayerId): Map<PlayerId, number> {
  return new Map(pinsOf(state, teamId).filter((p) => p.slot === slot && p.id !== except).map((p) => [p.id, p.index]));
}

const same = (a: readonly PlayerId[], b: readonly PlayerId[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
const inPackage = (pkg: PackageId, slot: ChartSlot): boolean => (PACKAGES[pkg].slots as readonly ChartSlot[]).includes(slot);

/** Move `id` to place `to` (0 = starter) in his slot's list. Other pinned players keep their places. */
export function reorderSlot(state: FranchiseState, teamId: TeamId, pkg: PackageId, slot: ChartSlot, id: PlayerId, to: number, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  const list = teamChart(state, teamId, cfg).packages[pkg][slot] ?? [];
  if (!list.includes(id)) return state;
  const next = arrange(list, pinnedIn(state, teamId, slot, id), { id, at: to });
  return same(next, list) ? state : setSlot(state, teamId, pkg, slot, next, cfg);
}

/**
 * Move `id` out of `from`'s list into `to`'s at place `index` (0 = starter) in one package; if he's already listed
 * at `to` he just moves within it. The players he leaves behind close up around any pinned there; pinned players at
 * `to` keep their places.
 */
export function moveBetween(state: FranchiseState, teamId: TeamId, pkg: PackageId, from: ChartSlot, to: ChartSlot, id: PlayerId, index: number, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  if (from === to) return reorderSlot(state, teamId, pkg, from, id, index, cfg);
  if (!inPackage(pkg, from) || !inPackage(pkg, to)) throw new Error(`${from} or ${to} isn't in ${pkg}`);
  if (!state.rosters[teamId]?.active.includes(id)) return state;
  const chart = teamChart(state, teamId, cfg), pc = chart.packages[pkg];
  const src = pc[from] ?? [], dst = pc[to] ?? [];
  if (!src.includes(id)) return state;
  const left = arrange(src.filter((x) => x !== id), pinnedIn(state, teamId, from));
  const into = arrange(dst, pinnedIn(state, teamId, to, id), { id, at: index });
  return writeChart(state, teamId, { ...chart, packages: { ...chart.packages, [pkg]: { ...pc, [from]: left, [to]: into } } });
}

/** A place in a slot's list in words: 0 → "Starter", then "2nd", "3rd", "4th" … "11th", "21st" (the screen's row labels). */
export function depthPlace(i: number): string {
  if (i <= 0) return 'Starter';
  const n = i + 1, teen = n % 100 >= 11 && n % 100 <= 13, last = n % 10;
  return `${n}${teen ? 'th' : last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th'}`;
}

/**
 * Where a dragged row lands, as the place to hand `reorderSlot` / `moveBetween`. `at` is the gap he's held over in
 * the target list as drawn (0 = above the first row, the list's length = after the last) with his own row still
 * counted; within his own slot the rows below his old place move up one when he leaves it, so a gap below him is
 * one less.
 */
export function dropPlace(from: ChartSlot, fromIndex: number, to: ChartSlot, at: number): number {
  const i = Math.max(0, at);
  return to === from && i > fromIndex ? i - 1 : i;
}

/** The new state for a drop (or "Move to…"): a reorder in his own slot, else a move into `to` at `at` (see `dropPlace`). */
export function dropMove(state: FranchiseState, teamId: TeamId, pkg: PackageId, from: ChartSlot, fromIndex: number, to: ChartSlot, at: number, id: PlayerId, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  const place = dropPlace(from, fromIndex, to, at);
  return to === from ? reorderSlot(state, teamId, pkg, from, id, place, cfg) : moveBetween(state, teamId, pkg, from, to, id, place, cfg);
}

/**
 * A slot's saved list from a game's order (the pause menu's Save to team depth chart): the chart's men, those the
 * game lists put in the game's order in the places they held, the rest (hurt, so not in the game's lineup) left where
 * they were. Men the game lists that the chart doesn't are left out (the chart's list is the chart's).
 */
export function mergeOrder(chart: readonly PlayerId[], game: readonly PlayerId[]): PlayerId[] {
  const inChart = new Set(chart), order = game.filter((id) => inChart.has(id)), inGame = new Set(order);
  let k = 0;
  return chart.map((id) => (inGame.has(id) ? order[k++]! : id));
}

/**
 * A game's depth chart saved as the team's (J, 2026-12-12: the pause menu's "Save to team depth chart", confirmed
 * twice; docs/decisions/in_game_depth_chart.md): each slot order the game changed is written into its package (`pkg`
 * null: every package with the slot) by `mergeOrder`. Written as a hand move (`setSlot`): a pinned man the game moved
 * keeps his new place. Role moments (`noteRoleChanges`) are the caller's, as after an edit session.
 */
export function withSlotOrders(state: FranchiseState, teamId: TeamId, orders: readonly { pkg: PackageId | null; slot: ChartSlot; ids: readonly PlayerId[] }[], cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  let out = state;
  for (const o of orders) {
    const pkgs = o.pkg ? [o.pkg] : (Object.keys(PACKAGES) as PackageId[]).filter((p) => inPackage(p, o.slot));
    for (const pkg of pkgs) {
      if (!inPackage(pkg, o.slot)) continue;
      const list = teamChart(out, teamId, cfg).packages[pkg][o.slot] ?? [], next = mergeOrder(list, o.ids);
      if (!same(next, list)) out = setSlot(out, teamId, pkg, o.slot, next, cfg);
    }
  }
  return out;
}
