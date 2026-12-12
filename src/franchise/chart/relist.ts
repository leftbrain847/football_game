/**
 * "Move to…" on the player card (J, 2026-12-11; docs/decisions/move_to_position.md): change the position a player is
 * listed at, and nothing else he doesn't have to. Pure.
 *
 * - His listed `position` changes; where he learned the game stays as `trainedAt` (cleared when he goes back to it),
 *   so the fit model and the sim play him exactly as before: the new position is learned with reps there.
 * - The depth chart is left as it is, except: wherever he starts at a position slot of another position, he drops
 *   to 3rd (J, 2026-12-11): the first man behind him who starts nowhere else in that package takes over, the next one
 *   moves up to 2nd. The slot keeps a starter, no one starts twice, and he's free to be started at his new position.
 *   If nobody can take over, he keeps starting.
 * - Backup places, special-teams roles (holder, snapper, returners) and slots of his new position are untouched.
 * - At his new position he's a candidate like any other there (the Add sheet's "TEs only" tab reads the listing);
 *   he isn't put on the chart there. A pin on him follows him to 3rd (writeChart). An auto-fill or the offseason's
 *   depth rebuild may put him back by fit later, unless he's pinned.
 */
import { teamOfPlayer } from '../faces';
import { homePosition } from '../fit';
import type { Position } from '../positions';
import type { FranchiseState, Player, PlayerId, TeamId } from '../types';
import { teamChart, writeChart, type PackageChart, type TeamChart } from './chart';
import { CHART_SLOTS, DEFAULT_CHART_CONFIG, isRoleSlot, PACKAGE_IDS, PACKAGES, type ChartConfig, type ChartSlot, type PackageId } from './config';

/** The player listed at `pos`: `trainedAt` keeps where he learned the game (none when that's `pos`). */
export function relisted(p: Player, pos: Position): Player {
  const home = homePosition(p), out: Player = { ...p, position: pos };
  if (home === pos) delete out.trainedAt; else out.trainedAt = home;
  return out;
}

/** One start he gives up: at `slot` in `pkg`, `up` starts instead. */
export interface StartDrop { pkg: PackageId; slot: ChartSlot; up: PlayerId }

/**
 * The drops and the packages after them, worked slot by slot on each package as it changes: a man moved up to start
 * at one slot isn't moved up at another (he'd start twice), the next one behind is.
 */
function plan(state: FranchiseState, id: PlayerId, pos: Position | null, cfg: ChartConfig): { teamId: TeamId; drops: StartDrop[]; packages: TeamChart['packages'] } | null {
  const teamId = teamOfPlayer(state, id);
  if (!teamId || !state.rosters[teamId]!.active.includes(id)) return null;
  const chart = teamChart(state, teamId, cfg), drops: StartDrop[] = [], packages = { ...chart.packages };
  for (const pkg of PACKAGE_IDS) {
    const pc: PackageChart = { ...chart.packages[pkg] };
    for (const slot of PACKAGES[pkg].slots) {
      const list = pc[slot] ?? [];
      if (list[0] !== id || isRoleSlot(slot) || CHART_SLOTS[slot].position === pos) continue;
      const starting = new Set(PACKAGES[pkg].slots.filter((s) => s !== slot).map((s) => pc[s]?.[0]).filter((x): x is PlayerId => !!x));
      const up = list.slice(1).find((x) => !starting.has(x));
      if (!up) continue;
      // The man who takes over starts, the rest close up behind him, and he goes in 3rd (or last, on a short list).
      const rest = list.filter((x) => x !== id && x !== up);
      pc[slot] = [up, ...rest.slice(0, 1), id, ...rest.slice(1)];
      drops.push({ pkg, slot, up });
    }
    packages[pkg] = pc;
  }
  return { teamId, drops, packages };
}

/**
 * What listing him at `pos` does to the chart: every package slot where he'd drop from starter to 3rd, with the man
 * who takes over (see the file comment). `pos` null: every position slot he starts at (what the card says before a pick).
 */
export function startDrops(state: FranchiseState, id: PlayerId, pos: Position | null, cfg: ChartConfig = DEFAULT_CHART_CONFIG): StartDrop[] {
  return plan(state, id, pos, cfg)?.drops ?? [];
}

/** List a player at another position (see the file comment). The same state when he's already listed there. */
export function changePosition(state: FranchiseState, id: PlayerId, pos: Position, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  const p = state.players[id];
  if (!p) throw new Error(`no player ${id}`);
  if (p.position === pos) return state;
  const next: FranchiseState = { ...state, players: { ...state.players, [id]: relisted(p, pos) } };
  const pl = plan(state, id, pos, cfg);
  if (!pl || !pl.drops.length) return next;
  return writeChart(next, pl.teamId, { ...teamChart(state, pl.teamId, cfg), packages: pl.packages });
}

/**
 * The listings changed from `before` to `after` (two states of one world, e.g. the offseason's draft room as you left
 * it and as it is now), done again on `onto` with `changePosition`, for every player `onto` has. A player listed back
 * where he was is listed back on `onto` too; one already listed there is left as he is.
 */
export function carryRelists(before: FranchiseState, after: FranchiseState, onto: FranchiseState, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  let out = onto;
  for (const [id, p] of Object.entries(after.players)) {
    const was = before.players[id];
    if (!was || was.position === p.position || !out.players[id]) continue;
    out = changePosition(out, id, p.position, cfg);
  }
  return out;
}
