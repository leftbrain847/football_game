/**
 * Hands up at the line (`config.next.ol.hands`): what a stalled rusher does when he can't get there. `handsTick` raises and
 * lowers them (side draws only), `handsBat` rolls when a throw leaves past them. Off, none of it runs. Pure.
 */
import type { ResolvedConfig } from '../../config/game';
import type { Vec } from '../../math/vec';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { endPlay } from '../endPlay';
import { inchesOver } from '../height';
import { sideDraw } from '../learning';
import { ratingDelta } from '../ratings';
import { driven, diskOf, type PlayState, type Stone } from '../state';

export const handsOn = (config: ResolvedConfig): boolean => config.next.ol.enabled && config.next.ol.rush.enabled && config.next.ol.hands.enabled;

/** His hands are up now (or on their way). */
export const handsAreUp = (state: Pick<PlayState, 'line' | 'timeMs'>, id: string): boolean => (state.line?.hands?.[id]?.upUntilMs ?? 0) > state.timeMs;

/** One tick: `stalled` are the blocked rushers whose moves have run out. Their hands go up when the wait is over. */
export function handsTick(state: PlayState, passer: Stone, stalled: readonly string[], config: ResolvedConfig): PlayState {
  const line = state.line;
  if (!line || !handsOn(config) || (!stalled.length && !line.hands)) return state;
  const H = config.next.ol.hands;
  const now = state.timeMs;
  let hands = line.hands;
  let events = state.events;
  // Off his block, he is rushing again.
  for (const id of Object.keys(hands ?? {})) if (!stalled.includes(id)) { const { [id]: _, ...rest } = hands!; hands = rest; }
  for (const id of stalled) {
    const r = diskOf(state.disks, id);
    // Still waiting for his first time when the arm goes back: he doesn't wait any longer.
    const was = hands?.[id], early = !!state.qb.windup && was !== undefined && was.upUntilMs === was.fromMs;
    if (!r || (!early && now < (was?.againMs ?? 0)) || r.pos.y - passer.pos.y < H.frontYds || det.hypot(r.pos.x - passer.pos.x, r.pos.y - passer.pos.y) > H.reachYds) continue;
    // His first time comes at a moment of his own, so two men don't go up together at the same time every snap (if he sees the arm go back, he goes at once).
    if (!hands?.[id] && !state.qb.windup) {
      hands = { ...hands, [id]: { fromMs: now, upUntilMs: now, againMs: now + (H.upMs + H.downMs) * sideDraw(state.rng, `${id}|first`, 'rush') } };
      continue;
    }
    const upUntilMs = now + H.upMs;
    hands = { ...hands, [id]: { fromMs: now + H.riseMs, upUntilMs, againMs: upUntilMs + H.downMs + H.jitterMs * sideDraw(state.rng, `${id}|hands`, 'rush') } };
    events = [...events, { type: 'handsUp', defenderId: id, timeMs: now, untilMs: upUntilMs }];
  }
  if (hands === line.hands) return state;
  const { hands: _, ...rest } = line;
  return { ...state, events, line: hands && Object.keys(hands).length ? { ...rest, hands } : rest };
}

/** Chance that this man bats a throw from `qb` to `to`; 0 outside his lane. `speedShare`: the ball's speed against the passer's ordinary one. */
export function batChance(d: Stone, qb: Stone, to: Vec, speedShare: number, config: ResolvedConfig): number {
  const B = config.next.ol.hands.bat;
  const dx = to.x - qb.pos.x, dy = to.y - qb.pos.y, len = det.hypot(dx, dy);
  const ox = d.pos.x - qb.pos.x, oy = d.pos.y - qb.pos.y, gap = det.hypot(ox, oy);
  if (len === 0 || gap === 0 || gap >= len || len >= B.overYds) return 0;
  const edge = det.cos((B.laneDeg * Math.PI) / 180);
  const on = ((ox * dx + oy * dy) / (gap * len) - edge) / (1 - edge);
  if (on <= 0) return 0;
  const reach = Math.max(0, Math.min(B.maxChance, B.chance + B.perInch * inchesOver(d, config) + B.perAwareness * ratingDelta(d, 'awareness', config.ratings)));
  return reach * on * (1 - len / B.overYds) * det.pow(Math.max(0, Math.min(1, speedShare)), B.loftPower);
}

/** A throw just let go: batted down by raised hands in its lane (the play is over), or on its way. A roll is spent only for a man in the lane. */
export function handsBat(thrown: PlayState, qb: Stone, to: Vec, targetId: string, speedShare: number, config: ResolvedConfig): PlayState {
  if (!thrown.line?.hands || !handsOn(config)) return thrown;
  let rng = thrown.rng;
  for (const id of thrown.line.rushers) {
    // Still in his block, and his hands have got there.
    if (driven(thrown, id) || !handsAreUp(thrown, id) || thrown.line.hands[id]!.fromMs > thrown.timeMs || !thrown.line.engagements.some((e) => e.rusherId === id)) continue;
    const d = diskOf(thrown.disks, id);
    const chance = d ? batChance(d, qb, to, speedShare, config) : 0;
    if (!d || !(chance > 0)) continue;
    const roll = nextFloat(rng);
    rng = roll.state;
    if (roll.value < chance) return endPlay({ ...thrown, rng, events: [...thrown.events, { type: 'bat', defenderId: id, timeMs: thrown.timeMs }] }, 'tipped', 'arrival', config, { targetId, ballPos: { ...d.pos } });
  }
  return rng === thrown.rng ? thrown : { ...thrown, rng };
}
