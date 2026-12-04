/**
 * Pinned players: a player the user locks to his spot on the depth chart (a slot and his place in its list, 0 =
 * starter). Every rebuild keeps him there: the offseason's and the draft's (`autoDepthChart`), auto-fill
 * (`autoFillChart`) and the charts derived after a rebuild, so a TE moved to RB stays at RB. Nothing else changes:
 * his rotation share is the slot's as usual, and a hurt pinned player sits out his games (the match takes the hurt
 * out) and plays again from the same spot once healed. Releasing, trading or retiring him drops the pin.
 *
 * Stored in `FranchiseState.extra.depth.pins` by team (additive: a save without it has none; rebuilds that reset
 * `depth.teams` keep it). Pure: no DOM.
 */
import type { ChartSlot } from './chart/config';
import type { FranchiseState, PlayerId, TeamId } from './types';

export interface Pin {
  id: PlayerId;
  slot: ChartSlot;
  /** His place in the slot's list (0 = starter). */
  index: number;
}

export type PinTable = Record<TeamId, Pin[]>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isPin = (v: unknown): v is Pin => isObj(v) && typeof v['id'] === 'string' && typeof v['slot'] === 'string' && Number.isInteger(v['index']) && (v['index'] as number) >= 0;

/** Every team's pins as stored (empty when there are none or they aren't the right shape). */
export function pinTable(state: FranchiseState): PinTable {
  const d = state.extra?.['depth'], p = isObj(d) ? d['pins'] : undefined;
  if (!isObj(p)) return {};
  const out: PinTable = {};
  for (const [t, list] of Object.entries(p)) if (Array.isArray(list)) out[t] = list.filter(isPin);
  return out;
}

/** A team's pins whose player is still on its active roster. */
export function pinsOf(state: FranchiseState, teamId: TeamId): Pin[] {
  const active = state.rosters[teamId]?.active ?? [];
  return (pinTable(state)[teamId] ?? []).filter((p) => active.includes(p.id) && !!state.players[p.id]);
}

export const pinOf = (state: FranchiseState, teamId: TeamId, id: PlayerId): Pin | undefined => pinsOf(state, teamId).find((p) => p.id === id);

/** Store a team's pins (an empty list removes the team). */
export function withPins(state: FranchiseState, teamId: TeamId, pins: readonly Pin[]): FranchiseState {
  const d = state.extra?.['depth'], depth = isObj(d) ? d : { teams: {}, reps: {} };
  const table = { ...pinTable(state) };
  if (pins.length) table[teamId] = pins.map((p) => ({ id: p.id, slot: p.slot, index: p.index }));
  else delete table[teamId];
  return { ...state, extra: { ...state.extra, depth: { ...depth, pins: table } } };
}

/** Pin a player at a slot and place (one pin per player: a new one replaces his old). */
export function pinPlayer(state: FranchiseState, teamId: TeamId, id: PlayerId, slot: ChartSlot, index: number): FranchiseState {
  if (!state.rosters[teamId]?.active.includes(id)) throw new Error(`${id} is not on ${teamId}'s active roster`);
  return withPins(state, teamId, [...(pinTable(state)[teamId] ?? []).filter((p) => p.id !== id), { id, slot, index: Math.max(0, Math.floor(index)) }]);
}

export function unpinPlayer(state: FranchiseState, teamId: TeamId, id: PlayerId): FranchiseState {
  const cur = pinTable(state)[teamId] ?? [];
  return cur.some((p) => p.id === id) ? withPins(state, teamId, cur.filter((p) => p.id !== id)) : state;
}

/** Drop the pins of these players on every team (released, traded, retired). */
export function dropPins(state: FranchiseState, ids: ReadonlySet<PlayerId>): FranchiseState {
  const table = pinTable(state);
  if (!Object.values(table).some((l) => l.some((p) => ids.has(p.id)))) return state;
  let s = state;
  for (const [t, l] of Object.entries(table)) if (l.some((p) => ids.has(p.id))) s = withPins(s, t, l.filter((p) => !ids.has(p.id)));
  return s;
}

/** A slot's list with the player at his pinned place (clamped to the list, and to `max` places when given). */
export function placePinned(list: readonly PlayerId[], id: PlayerId, index: number, max?: number): PlayerId[] {
  const rest = list.filter((x) => x !== id), at = Math.max(0, Math.min(index, rest.length, max === undefined ? Infinity : max - 1));
  const out = [...rest.slice(0, at), id, ...rest.slice(at)];
  return max === undefined ? out : out.slice(0, max);
}
