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
 *   he isn't put on the chart there.
 */
import { teamOfPlayer } from '../faces';
import { homePosition } from '../fit';
import type { Position } from '../positions';
import type { FranchiseState, Player, PlayerId } from '../types';
import { teamChart, writeChart, type PackageChart } from './chart';
import { CHART_SLOTS, DEFAULT_CHART_CONFIG, isRoleSlot, PACKAGE_IDS, PACKAGES, type ChartConfig, type ChartSlot, type PackageId } from './config';

/** The player listed at `pos`: `trainedAt` keeps where he learned the game (none when that's `pos`). */
export function relisted(p: Player, pos: Position): Player {
  const home = homePosition(p), out: Player = { ...p, position: pos };
  if (home === pos) delete out.trainedAt; else out.trainedAt = home;
  return out;
}

/** One start he gives up: at `slot` (in `pkg`, the first package that has it with him starting), `up` starts instead. */
export interface StartDrop { pkg: PackageId; slot: ChartSlot; up: PlayerId }

/**
 * What listing him at `pos` does to the chart: every package slot where he'd drop from starter to 3rd, with the man
 * who takes over (see the file comment). `pos` null: every position slot he starts at (what the card says before a pick).
 */
export function startDrops(state: FranchiseState, id: PlayerId, pos: Position | null, cfg: ChartConfig = DEFAULT_CHART_CONFIG): StartDrop[] {
  const teamId = teamOfPlayer(state, id);
  if (!teamId || !state.rosters[teamId]!.active.includes(id)) return [];
  const chart = teamChart(state, teamId, cfg), out: StartDrop[] = [];
  for (const pkg of PACKAGE_IDS) {
    const pc = chart.packages[pkg];
    for (const slot of PACKAGES[pkg].slots) {
      const list = pc[slot] ?? [];
      if (list[0] !== id || isRoleSlot(slot) || CHART_SLOTS[slot].position === pos) continue;
      const startsElsewhere = new Set(PACKAGES[pkg].slots.filter((s) => s !== slot).map((s) => pc[s]?.[0]).filter((x): x is PlayerId => !!x));
      const up = list.slice(1).find((x) => !startsElsewhere.has(x));
      if (up) out.push({ pkg, slot, up });
    }
  }
  return out;
}

/** List a player at another position (see the file comment). The same state when he's already listed there. */
export function changePosition(state: FranchiseState, id: PlayerId, pos: Position, cfg: ChartConfig = DEFAULT_CHART_CONFIG): FranchiseState {
  const p = state.players[id];
  if (!p) throw new Error(`no player ${id}`);
  if (p.position === pos) return state;
  const next: FranchiseState = { ...state, players: { ...state.players, [id]: relisted(p, pos) } };
  const drops = startDrops(state, id, pos, cfg);
  if (!drops.length) return next;
  const teamId = teamOfPlayer(state, id)!, chart = teamChart(state, teamId, cfg), packages = { ...chart.packages };
  for (const d of drops) {
    // The man who takes over starts, the rest close up behind him, and he goes in 3rd (or last, on a short list).
    const rest = (packages[d.pkg][d.slot] ?? []).filter((x) => x !== id && x !== d.up);
    const pc: PackageChart = { ...packages[d.pkg], [d.slot]: [d.up, ...rest.slice(0, 1), id, ...rest.slice(1)] };
    packages[d.pkg] = pc;
  }
  return writeChart(next, teamId, { ...chart, packages });
}
