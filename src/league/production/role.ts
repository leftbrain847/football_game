/**
 * Role played (pure): the position a player actually played, from where he was used, not where he is listed. A
 * defensive end charted (or pinned) at running back carries the ball as a running back, so his production is a
 * running back's: his game log, snap counts, position group and grade all follow the role.
 *
 * The source: the play log counts his snaps on each side (who was on the field, `dim_unit`), and the depth chart
 * slot he's in on that side names the position (`CHART_SLOTS[slot].position`; his best-ranked slot on that side).
 * The log's slots (o0…d10) are engine spots whose role changes with each formation, so the chart is the record of
 * which position he filled; a player on a side with no chart slot there (a bench fill-in) is named by what he did
 * (`RoleConfig.touch`), else his listed position, else the side's default. Shared by the Roster Grader's adapter
 * (src/league/nfldata) and the player lines (src/league/warehouse/lines.ts), so every view of production agrees.
 */
import { CHART_SLOTS, CHART_SLOT_IDS, isRoleSlot } from '../../franchise/chart/config';
import { POSITION_SPECS, type Position } from '../../franchise/positions';
import type { PlayerId } from '../../franchise/types';
import { DEFAULT_ROLE_CONFIG, type RoleConfig } from './config';

export type Side = 'offense' | 'defense';

/**
 * Where the chart uses a player: the position of his best-ranked slot on each side (absent = not charted there), and
 * `main`, the side of his best-ranked slot of all (his place on a roster).
 */
export type ChartRole = Partial<Record<Side, Position>> & { main?: Side };

/** Each player's chart role from depth charts (slot → ids in order; any teams'), best rank first, ties by slot order. */
export function chartRoles(charts: Iterable<Partial<Record<string, readonly PlayerId[]>>>): Map<PlayerId, ChartRole> {
  const best = new Map<PlayerId, Partial<Record<Side, number>>>(), out = new Map<PlayerId, ChartRole>();
  for (const chart of charts) {
    CHART_SLOT_IDS.forEach((slot, order) => {
      const spec = CHART_SLOTS[slot];
      if (spec.side === 'special' || isRoleSlot(slot)) return;
      const side: Side = spec.side;
      (chart[slot] ?? []).forEach((id, rank) => {
        const score = rank * CHART_SLOT_IDS.length + order, b = best.get(id) ?? {};
        const cur = b[side];
        if (cur !== undefined && cur <= score) return;
        b[side] = score;
        best.set(id, b);
        const other = b[side === 'offense' ? 'defense' : 'offense'];
        out.set(id, { ...out.get(id), [side]: spec.position, ...(other === undefined || score < other ? { main: side } : {}) });
      });
    });
  }
  return out;
}

/** What a player did on offense in a game (pass attempts, carries, targets or catches). */
export interface Touches { pass: number; carry: number; catch: number }

/** The position he played on a side: his chart slot there, else what he did, else his listed position on that side, else the default. */
export function sideRole(side: Side, listed: Position | undefined, chart: ChartRole | undefined, touches?: Touches, cfg: RoleConfig = DEFAULT_ROLE_CONFIG): Position {
  const c = chart?.[side];
  if (c) return c;
  if (side === 'offense' && touches) {
    if (touches.pass > 0) return cfg.touch.passer;
    if (touches.carry > 0) return cfg.touch.carrier;
    if (touches.catch > 0) return cfg.touch.receiver;
  }
  return listed && POSITION_SPECS[listed]?.side === side ? listed : cfg.side[side];
}

/** A player's game: the role on each side he played (null: none there), and his main role (the side with more snaps). */
export interface GameRole { offense: Position | null; defense: Position | null; off: number; def: number; main: Position | null; mainSide: Side | null }

export function gameRole(listed: Position | undefined, chart: ChartRole | undefined, snaps: { off: number; def: number }, touches?: Touches, cfg: RoleConfig = DEFAULT_ROLE_CONFIG): GameRole {
  const touched = !!touches && touches.pass + touches.carry + touches.catch > 0;
  const offense = snaps.off > 0 || touched ? sideRole('offense', listed, chart, touches, cfg) : null;
  const defense = snaps.def > 0 ? sideRole('defense', listed, chart, undefined, cfg) : null;
  const listedSide = listed ? POSITION_SPECS[listed]?.side : undefined;
  let mainSide: Side | null = offense && !defense ? 'offense' : defense && !offense ? 'defense' : null;
  if (offense && defense) mainSide = snaps.off > snaps.def ? 'offense' : snaps.def > snaps.off ? 'defense' : cfg.tieToListed && listedSide === 'defense' ? 'defense' : 'offense';
  return { offense, defense, off: snaps.off, def: snaps.def, main: mainSide === 'offense' ? offense : mainSide === 'defense' ? defense : null, mainSide };
}

/** The most-played role over a span: snaps by role summed; ties to his listed position, then by name. Null: no snaps. */
export function mostPlayed(games: Iterable<{ role: string | null | undefined; snaps: number }>, listed?: string): string | null {
  const n = new Map<string, number>();
  for (const g of games) if (g.role) n.set(g.role, (n.get(g.role) ?? 0) + g.snaps);
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] === listed ? -1 : b[0] === listed ? 1 : a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;
}

/** His place on a roster: the chart's position on his best-ranked side, else his listed position. */
export const rosterRole = (listed: Position, chart: ChartRole | undefined): Position => (chart?.main ? chart[chart.main] : undefined) ?? listed;

/** "RB (DE)": the role played with his listed position alongside when they differ; else just the one. */
export const roleLabel = (role: string | null | undefined, listed: string | null | undefined): string =>
  role && listed && role !== listed ? `${role} (${listed})` : role || listed || '';
