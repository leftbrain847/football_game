/**
 * The film of who played where (pure): every scrimmage snap of an adaptive league's games adds, for each man on the
 * field, the snap's EPA (his side's: the offense's, or the negated for the defense) to his line at the depth chart
 * slot he filled; to his team's side line; and to each rotating slot's line with its starter on or resting.
 * Kept on the game's tape (`Tape.usage`), summed through the season like the rest of the film.
 */
import { CHART_SLOTS, CHART_SLOT_IDS, type ChartSlot } from '../../franchise/chart/config';
import type { LineupPlayer, TeamLineup } from '../../franchise/bridge';
import type { PlayerId, TeamId } from '../../franchise/types';
import type { RotationConfig } from '../config';

/** Snaps and summed EPA (hundredths). */
export type UseLine = [number, number];
/** Snaps and EPA with the slot's starter on, then with him resting. */
export type RotLine = [number, number, number, number];

export interface UsageTape {
  /** `<team>|<player>|<slot>` → his snaps there and his side's EPA on them. */
  p: Record<string, UseLine>;
  /** `<team>|o` or `<team>|d` → every snap of the team on that side. */
  side: Record<string, UseLine>;
  /** `<team>|<slot>` → the rotating slot's snaps with its starter on and resting. */
  rot: Record<string, RotLine>;
  /** `<team>|<player>|<slot>` → the snaps he had the ball or was thrown to, and their EPA (his own production). */
  t: Record<string, UseLine>;
}

export const emptyUsage = (): UsageTape => ({ p: {}, side: {}, rot: {}, t: {} });

export const useKey = (team: TeamId, id: PlayerId, slot: ChartSlot | string): string => `${team}|${id}|${slot}`;
export function useKeyOf(k: string): { team: TeamId; id: PlayerId; slot: string } {
  const [team = '', id = '', slot = ''] = k.split('|');
  return { team, id, slot };
}

function addLine<T extends number[]>(into: Record<string, T>, k: string, l: Readonly<T>): void {
  const o = into[k];
  if (!o) { into[k] = [...l] as T; return; }
  for (let i = 0; i < l.length; i++) o[i] = (o[i] ?? 0) + (l[i] ?? 0);
}

export function mergeUsage(a: UsageTape | undefined, b: UsageTape | undefined): UsageTape | undefined {
  if (!a && !b) return undefined;
  const out = emptyUsage();
  for (const u of [a, b]) {
    if (!u) continue;
    for (const [k, l] of Object.entries(u.p)) addLine(out.p, k, l);
    for (const [k, l] of Object.entries(u.side)) addLine(out.side, k, l);
    for (const [k, l] of Object.entries(u.rot)) addLine(out.rot, k, l);
    for (const [k, l] of Object.entries(u.t ?? {})) addLine(out.t, k, l);
  }
  return out;
}

/** One side of a snap as the match built it: the lineup before and after this snap's rests, and who rested for whom. */
export interface SideUse { team: TeamId; side: 'offense' | 'defense'; pre: TeamLineup; lineup: TeamLineup; subs: ReadonlyMap<PlayerId, LineupPlayer>; rotation: RotationConfig }

/** Each player's slot in a lineup on one side: the slot he heads (first in chart order), else the first that lists him. */
const slotMemo = new WeakMap<TeamLineup, Map<PlayerId, ChartSlot>>();
export function slotsOfLineup(l: TeamLineup, side: 'offense' | 'defense'): Map<PlayerId, ChartSlot> {
  let m = slotMemo.get(l);
  if (m) return m;
  m = new Map();
  const mine = CHART_SLOT_IDS.filter((s) => CHART_SLOTS[s].side === side && !CHART_SLOTS[s].weights);
  for (const s of mine) { const h = l.slots[s]?.[0]; if (h && !m.has(h.id)) m.set(h.id, s); }
  for (const s of mine) for (const p of l.slots[s] ?? []) if (!m.has(p.id)) m.set(p.id, s);
  slotMemo.set(l, m);
  return m;
}

/** The first slot of a side for a position (a fill-in no slot lists). */
const fallbackSlot = (side: 'offense' | 'defense', pos: string): ChartSlot | undefined =>
  CHART_SLOT_IDS.find((s) => CHART_SLOTS[s].side === side && CHART_SLOTS[s].position === pos && !CHART_SLOTS[s].weights);

/**
 * Add one scrimmage snap: `onField` spot → player (spots `o…` offense, `d…` defense), `epa` the offense's (hundredths),
 * `touch` the spot that first had the ball (or was thrown to), if anyone.
 */
export function recordSnap(u: UsageTape, sides: readonly SideUse[], onField: Readonly<Record<string, LineupPlayer>>, epa: number, touch?: string | null): void {
  for (const s of sides) {
    const v = s.side === 'offense' ? epa : -epa || 0, pre = s.side === 'offense' ? 'o' : 'd';
    addLine(u.side, `${s.team}|${pre}`, [1, v]);
    const slots = slotsOfLineup(s.lineup, s.side);
    for (const [spot, p] of Object.entries(onField)) {
      if (spot[0] !== pre) continue;
      const slot = slots.get(p.id) ?? fallbackSlot(s.side, p.position);
      if (!slot) continue;
      addLine(u.p, useKey(s.team, p.id, slot), [1, v]);
      if (spot === touch) addLine(u.t, useKey(s.team, p.id, slot), [1, v]);
    }
    for (const slot of Object.keys(s.rotation) as ChartSlot[]) {
      if (CHART_SLOTS[slot].side !== s.side) continue;
      const head = s.pre.slots[slot]?.[0];
      if (!head) continue;
      addLine(u.rot, `${s.team}|${slot}`, s.subs.has(head.id) ? [0, 0, 1, v] : [1, v, 0, 0]);
    }
  }
}
