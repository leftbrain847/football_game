/**
 * Next gameplay, lane BC: moves that flow into each other and a change of pace (`config.next.bc.chain`, `.pace`).
 *
 * - **Chain.** While a contact move is still cooling down a different one may follow it, once the first has done its
 *   work (`fromShare` of its length, a juke's hop landed, a shove delivered). It keeps more of his speed than a fresh
 *   one, costs more stamina and wins as often (`chance`). Pressed a touch early it waits (`next`) and goes on the first tick it can.
 * - **Repeats.** The same move again in one carry works as well as the first (J, 2026-12-29). A league can set a drop-off
 *   (`repeatFactor`, `repeatFloor`, `repeatSlow`).
 * - **Hesitation.** Ease to a jog (the `pace` input, the two-speed stick's inner ring) and push out again: a tackler in
 *   front who is standing flat-footed may freeze, and he bursts past. One who is running at him isn't fooled.
 *
 * Seeded by side draws, nothing written to the state until he first does one of these, nothing read with it off.
 */
import type { ResolvedConfig } from '../../config/game';
import type { MoveKind, MoveSpec } from '../../config/moves';
import * as det from '../../math/det';
import { diskParams } from '../diskParams';
import { activeMove, headingOf, startMove } from '../moves';
import { ratingDelta } from '../ratings';
import { diskOf, type CarrierMoves, type PlayState, type Stone } from '../state';
import { engagementOf, lineActive } from '../trenches';
import { mix, stumbleOf } from './bc_stumble';

/** What a carry has done so far (`PlayState.bc`; a new carrier starts fresh). */
export interface CarryRhythm {
  carrierId: string;
  /** How often he has used each move this carry. */
  uses: Partial<Record<MoveKind, number>>;
  /** Moves chained onto the last fresh one. */
  links: number;
  /** The moves of this chain so far: none of them again before the cooldown. */
  run?: MoveKind[];
  /** A move pressed a touch early, waiting for the one before it. */
  next?: { kind: MoveKind; dir?: -1 | 1; atMs: number };
  /** Jogging by his own choice since. */
  slowSinceMs?: number;
  /** No new hesitation before this. */
  readyMs?: number;
  /** The tackler a hesitation froze. */
  freeze?: { defenderId: string; untilMs: number };
}

const rhythmOf = (state: PlayState, carrierId: string): CarryRhythm => (state.bc && state.bc.carrierId === carrierId ? state.bc : { carrierId, uses: {}, links: 0 });

/** The move a new one could flow out of: a contact move still cooling down that he wasn't wrapped up on, with links left. */
function linkFrom(state: PlayState, m: CarrierMoves | undefined, config: ResolvedConfig): NonNullable<CarrierMoves['active']> | null {
  const N = config.next.bc;
  if (!N.enabled || !m?.active || m.carrierId !== state.yac?.carrierId || state.timeMs >= m.cooldownUntilMs) return null;
  const a = m.active;
  if (!config.moves.moves[a.kind].window || a.outcome === 'held' || rhythmOf(state, m.carrierId).links >= N.chain.maxLinks) return null;
  return a;
}

/** When the next move can start, ms (its own hop, shove and way round aside, `linkDone`). */
const linkMs = (a: NonNullable<CarrierMoves['active']>, config: ResolvedConfig): number => a.startMs + config.next.bc.chain.fromShare * config.moves.moves[a.kind].durationMs;
const linkDone = (state: PlayState, a: NonNullable<CarrierMoves['active']>, config: ResolvedConfig): boolean => state.timeMs >= linkMs(a, config) && !a.hop && !a.shove && !a.push && !a.round;

/** Hook for `canMove`: a different contact move may be pressed now (it waits up to `bufferMs` for the first to finish). */
export function canChain(state: PlayState, m: CarrierMoves, kind: MoveKind | undefined, config: ResolvedConfig): boolean {
  const a = linkFrom(state, m, config);
  if (!a || (kind !== undefined && (kind === a.kind || !!state.bc?.run?.includes(kind) || !config.moves.moves[kind].window))) return false;
  return state.timeMs >= linkMs(a, config) - config.next.bc.chain.bufferMs;
}

/** Hook for `startMove`, first thing: a move pressed before the one under way is done waits its turn; `null`: go on. */
export function holdMove(state: PlayState, kind: MoveKind, dir: -1 | 1 | undefined, config: ResolvedConfig): PlayState | null {
  const a = linkFrom(state, state.moves, config);
  if (!a || !config.moves.moves[kind].window || linkDone(state, a, config)) return null;
  return { ...state, bc: { ...rhythmOf(state, state.moves!.carrierId), next: { kind, ...(dir ? { dir } : {}), atMs: state.timeMs } } };
}

/** Whether a contact move started now would be chained onto the last. */
const chaining = (state: PlayState, config: ResolvedConfig): boolean => linkFrom(state, state.moves, config) !== null;

/** How much of a move's surprise is left for him this carry: 1, or with a drop-off set less each time he goes back to it. */
function freshShare(state: PlayState, carrierId: string, kind: MoveKind, config: ResolvedConfig): number {
  const C = config.next.bc.chain;
  let share = 1;
  for (let i = 0; i < (rhythmOf(state, carrierId).uses[kind] ?? 0); i++) share *= C.repeatFactor;
  return Math.max(C.repeatFloor, share);
}

/** Hook for `startMove`: the move's numbers: dearer when chained, slower when repeated (the same object otherwise). */
export function chainSpec(state: PlayState, kind: MoveKind, config: ResolvedConfig): MoveSpec {
  const spec = config.moves.moves[kind], N = config.next.bc, id = state.yac?.carrierId;
  if (!N.enabled || !id || !spec.window) return spec;
  // Seen before, it takes more out of him: the tackler doesn't move, so he has to.
  const share = freshShare(state, id, kind, config), stale = 1 - N.chain.repeatSlow * (1 - share);
  if (!chaining(state, config)) return share === 1 ? spec : { ...spec, speedKeep: spec.speedKeep * stale };
  // It flows: he is already moving that way, so it takes less out of his run.
  return { ...spec, cost: spec.cost * N.chain.costFactor, speedKeep: (1 - (1 - spec.speedKeep) * N.chain.slowShare) * stale };
}

/** Hook for `startMove`: his odds' multiplier for a move he has used this carry or chained on: 1 unless a drop-off is set. */
export function chainOdds(state: PlayState, carrierId: string, kind: MoveKind, config: ResolvedConfig): number {
  const N = config.next.bc;
  return N.enabled ? freshShare(state, carrierId, kind, config) * (chaining(state, config) ? N.chain.chance : 1) : 1;
}

/** Hook for `startMove`, last: `after` with the contact move from `before` noted (its use, its place in the chain). */
export function noteMove(before: PlayState, after: PlayState, kind: MoveKind, config: ResolvedConfig): PlayState {
  const id = after.moves?.carrierId;
  if (!config.next.bc.enabled || !id || !config.moves.moves[kind].window) return after;
  const { next: _went, ...r } = rhythmOf(before, id);
  void _went;
  const links = chaining(before, config) ? r.links + 1 : 0;
  const events = links > 0 ? after.events.map((e, i) => (i >= before.events.length && e.type === 'move' ? { ...e, chain: links } : e)) : after.events;
  return { ...after, events, bc: { ...r, uses: { ...r.uses, [kind]: (r.uses[kind] ?? 0) + 1 }, links, run: links > 0 ? [...(r.run ?? []), kind] : [kind] } };
}

/** Hook for moveDisks: a frozen tackler barely moves (1 for anyone else). */
export function paceSpeed(state: PlayState, id: string, config: ResolvedConfig): number {
  const f = state.bc?.freeze;
  return f?.defenderId === id && f.untilMs > state.timeMs ? config.next.bc.pace.freezeSpeed : 1;
}

/** The man a change of pace works on: the nearest free tackler in front of him and in range. */
function facing(state: PlayState, c: Stone, config: ResolvedConfig): Stone | null {
  const P = config.next.bc.pace, h = headingOf(c), line = lineActive(state) ? state.line : null;
  let best: Stone | null = null, near = P.rangeYds;
  for (const d of state.disks) {
    if (d.side !== 'defense' || d.dormant || d.block || engagementOf(line, d.id) || (d.stunUntilMs !== null && d.stunUntilMs > state.timeMs)) continue;
    const dx = d.pos.x - c.pos.x, dy = d.pos.y - c.pos.y, dist = det.hypot(dx, dy);
    if (dist > near || dist < 1e-9 || (dx * h.x + dy * h.y) / dist < P.minHeadOn) continue;
    best = d;
    near = dist;
  }
  return best;
}

/** The chance a hesitation freezes this man: none at `fullYps` or more, all of it standing still. */
export function freezeChance(carrier: Stone, d: Stone, config: ResolvedConfig): number {
  const P = config.next.bc.pace;
  let p = P.chance;
  for (const [k, w] of Object.entries(P.carrier) as [keyof typeof P.carrier, number][]) p += w * ratingDelta(carrier, k, config.ratings);
  for (const [k, w] of Object.entries(P.tackler) as [keyof typeof P.tackler, number][]) p -= w * ratingDelta(d, k, config.ratings);
  const flat = 1 - Math.min(1, det.hypot(d.vel.x, d.vel.y) / P.fullYps);
  return Math.max(0, Math.min(P.maxChance, p)) * flat;
}

/** End of a tick with the feature on: a waiting move goes; a jog that ends is a hesitation. */
export function rhythmTick(state: PlayState, config: ResolvedConfig): PlayState {
  const N = config.next.bc, P = N.pace;
  const id = state.yac?.carrierId;
  const c = id && state.phase === 'live' ? diskOf(state.disks, id) : undefined;
  if (!N.enabled || !id || !c) return state;
  let s = state;
  const now = s.timeMs, next = s.bc?.carrierId === id ? s.bc.next : undefined;
  if (next) {
    const a = linkFrom(s, s.moves, config);
    const { next: _gone, ...rest } = s.bc!;
    void _gone;
    // The way is clear (or the cooldown ran out while it waited): go. Knocked off balance, or it waited too long: forget it.
    if (stumbleOf(s, id) || now - next.atMs > N.chain.bufferMs + config.sim.tickMs) s = { ...s, bc: rest };
    else if (!a || linkDone(s, a, config)) s = startMove({ ...s, bc: rest }, next.kind, next.dir, config);
  }
  const jog = s.pace !== undefined && s.pace <= P.slowShare;
  const r = rhythmOf(s, id);
  // A move or a dive runs at its own speed: it ends a jog, which is neither let go nor seen until it is over.
  if (activeMove(s) || s.reach) {
    if (r.slowSinceMs === undefined) return s;
    const { slowSinceMs: _over, ...rest } = r;
    void _over;
    return { ...s, bc: rest };
  }
  if (jog) return r.slowSinceMs === undefined ? { ...s, bc: { ...r, slowSinceMs: now } } : s;
  if (r.slowSinceMs === undefined) return s;
  const { slowSinceMs, ...rest } = r;
  const held = now - slowSinceMs;
  if (held < P.minMs || held > P.maxMs || now < (r.readyMs ?? 0) || stumbleOf(s, id)) return { ...s, bc: rest };
  const d = facing(s, c, config);
  if (!d) return { ...s, bc: rest };
  const froze = mix(s, d.id, 11) < freezeChance(c, d, config);
  const h = headingOf(c), v = Math.max(det.hypot(c.vel.x, c.vel.y), P.burstTo * diskParams(config, c).maxSpeed);
  const changed = froze ? s.disks.map((x) => (x.id === d.id ? { ...x, vel: { x: x.vel.x * P.freezeSpeed, y: x.vel.y * P.freezeSpeed } } : x.id === id ? { ...x, vel: { x: h.x * v, y: h.y * v } } : x)) : s.disks;
  return {
    ...s,
    disks: changed,
    bc: { ...rest, readyMs: now + P.againMs, ...(froze ? { freeze: { defenderId: d.id, untilMs: now + P.freezeMs } } : {}) },
    events: [...s.events, { type: 'hesitate', carrierId: id, defenderId: d.id, froze, timeMs: now }],
  };
}
