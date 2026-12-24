/**
 * In the grasp (`config.next.tk.sack`, off with `config.next.tk.enabled`; lane TK). A sack that lands no longer always
 * ends the play at once: the rusher has the passer round the waist, he is dragged to a crawl, and for a moment he can
 * still get the ball away, at the risk of having his arm hit. A second man ends it; a strong passer may shrug a small
 * man off. When he goes down the ball can come out, likelier the harder he is hit and from behind him.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { speedShare } from '../body';
import { sizeOf } from '../collide';
import { endPlay } from '../endPlay';
import { ratingDelta } from '../ratings';
import { diskOf, type PlayState, type Stone } from '../state';
import { gripEdge } from './tk_grip';
import { hitPower, jarFactor } from './tk_hit';

/** The plain sack (`sack` in sim/trenches.ts), handed in so the two files don't import each other. */
type Sack = (state: PlayState, qb: Stone, rusher: Stone, config: ResolvedConfig) => PlayState;

/** The passer in a rusher's arms (`PlayState.grasp`). */
export interface GraspState {
  rusherId: string;
  qbId: string;
  sinceMs: number;
  /** The share of his top speed he was grabbed at. */
  from: number;
  /** He goes down (or shakes him off) at this time. */
  downAtMs: number;
  /** Rolled when he was grabbed: alone, the rusher loses him. */
  loose: boolean;
  /** Where the rusher hangs on, from the passer's center, yards. */
  at: { x: number; y: number };
  /** How hard he was hit (`hitPower`), for the strip. */
  power: number;
}

const letGo = (state: PlayState): PlayState => {
  if (!state.grasp) return state;
  const { grasp: _off, ...rest } = state;
  void _off;
  return rest;
};

/** Hook for moveDisks: a held passer's top speed, eased from the speed he was grabbed at down to the hold's over the wrap's `biteMs`. */
export function graspSpeed(state: PlayState, id: string, config: ResolvedConfig): number {
  const g = state.grasp;
  if (g?.qbId !== id) return 1;
  const { slow } = config.next.tk.sack, bite = config.next.tk.grip.biteMs;
  const u = bite > 0 ? Math.min(1, (state.timeMs - g.sinceMs) / bite) : 1;
  return Math.max(slow, g.from + (slow - g.from) * u);
}

/** Is this man hanging on the passer? */
export const isGrasping = (state: PlayState, id: string): boolean => state.grasp?.rusherId === id;

/** The chance the ball comes out as he goes down. */
export function stripChance(qb: Stone, rusher: Stone, power: number, config: ResolvedConfig): number {
  const f = config.yac.fumbles, S = config.next.tk.sack, r = config.ratings;
  if (!f.enabled) return 0;
  const base = Math.max(0, f.chancePerTackle - f.perBallSecurity * ratingDelta(qb, 'ballSecurity', r) + f.perTacklerStrength * ratingDelta(rusher, 'strength', r));
  // He looks downfield: a man from behind him is the one he doesn't see.
  return Math.min(S.maxStrip, base * S.stripFactor * jarFactor(power, config) * (rusher.pos.y < qb.pos.y ? S.blindFactor : 1));
}

/** Down he goes: the sack, and maybe the ball with it. In his own end zone it stays a safety. */
export function sackNow(state: PlayState, qb: Stone, rusher: Stone, power: number, config: ResolvedConfig, sack: Sack, stripTimes = 1): PlayState {
  const s0 = letGo(state);
  const roll = nextFloat(s0.rng);
  const s: PlayState = { ...s0, rng: roll.state };
  if (qb.pos.y <= config.sport.field.endZoneYds || roll.value >= stripTimes * stripChance(qb, rusher, power, config)) return sack(s, qb, rusher, config);
  const rec = nextFloat(s.rng);
  const lost = rec.value >= config.yac.fumbles.offenseRecoveryChance;
  const yards = qb.pos.y - s.losY;
  const out: PlayState = { ...s, rng: rec.state, events: [...s.events, { type: 'fumble', carrierId: qb.id, recoveredById: lost ? rusher.id : qb.id, timeMs: s.timeMs, ...(power > 0 ? { hit: power } : {}) }] };
  if (!lost) return sack(out, qb, rusher, config);
  const withSack: PlayState = { ...out, events: [...out.events, { type: 'sack', rusherId: rusher.id, qbId: qb.id, timeMs: s.timeMs, yards }] };
  return endPlay(withSack, 'fumbleLost', 'sack', config, { yards, targetId: qb.id, winnerId: rusher.id, tacklerId: rusher.id, ballPos: qb.pos });
}

/** A rusher has got to the passer: held, or down. A second man, or a hard hit, ends it on the spot. */
export function graspOrSack(state: PlayState, qb: Stone, rusher: Stone, config: ResolvedConfig, sack: Sack): PlayState {
  const S = config.next.tk.sack, now = state.timeMs;
  const power = hitPower(rusher, qb, config);
  const g = state.grasp;
  if (g) {
    const first = diskOf(state.disks, g.rusherId) ?? rusher;
    return sackNow(state, qb, first, Math.max(g.power, power), config, sack);
  }
  if (power >= S.hitPower) return sackNow(state, qb, rusher, power, config, sack);
  const edge = gripEdge(qb, rusher, config);
  const a = nextFloat(state.rng);
  const holdMs = Math.min(S.maxMs, S.holdMs + S.perEdgeMs * edge + S.spreadMs * (2 * a.value - 1));
  if (holdMs < S.minMs) return sackNow({ ...state, rng: a.state }, qb, rusher, power, config, sack);
  const b = nextFloat(a.state);
  const until = now + S.maxMs + config.sim.tickMs, line = state.line;
  return {
    ...state,
    rng: b.state,
    // A throw he was winding up is off: shaken free, he looks again.
    qb: { ...state.qb, windup: null },
    grasp: {
      rusherId: rusher.id, qbId: qb.id, sinceMs: now, from: speedShare(qb, config), downAtMs: now + holdMs,
      loose: b.value < Math.max(0, Math.min(S.maxEscape, S.escape + S.perEdgeEscape * edge)),
      at: { x: rusher.pos.x - qb.pos.x, y: rusher.pos.y - qb.pos.y }, power,
    },
    // Off any block, and nobody blocks him off the passer now.
    line: line && { ...line, engagements: line.engagements.filter((e) => e.rusherId !== rusher.id), freeUntil: { ...line.freeUntil, [rusher.id]: until } },
    events: [...state.events, { type: 'wrap', tacklerId: rusher.id, carrierId: qb.id, holders: 1, timeMs: now }],
  };
}

/**
 * He got rid of it with a man on him (`before` → `after`: a throw, or a ball thrown away): his arm may be hit instead, and
 * that is the sack, with the ball likelier out. Anything else he did (nothing thrown) stands and costs nothing.
 */
export function graspThrow(before: PlayState, after: PlayState, config: ResolvedConfig, sack: Sack): PlayState {
  const g = before.grasp, qb = g && diskOf(before.disks, g.qbId), rusher = g && diskOf(before.disks, g.rusherId);
  if (!g || !qb || !rusher || (after.phase === 'live' && after.ball.status === 'held')) return after;
  const roll = nextFloat(after.rng);
  if (roll.value < config.next.tk.sack.armHit) return sackNow({ ...before, rng: roll.state }, qb, rusher, g.power, config, sack, config.next.tk.sack.armStrip);
  return letGo({ ...after, rng: roll.state });
}

/** One tick in the grasp: the rusher rides along; then the passer goes down or shakes him off. */
export function graspTick(state: PlayState, config: ResolvedConfig, sack: Sack): PlayState {
  const g = state.grasp;
  if (!g || state.phase !== 'live') return state;
  const qb = diskOf(state.disks, g.qbId), rusher = diskOf(state.disks, g.rusherId);
  // The ball is away: nothing to hold.
  if (!qb || !rusher || state.yac || state.ball.status !== 'held' || state.ball.carrierId !== g.qbId) return letGo(state);
  if (rusher.stunUntilMs !== null && rusher.stunUntilMs > state.timeMs) return letGo(state);
  const len = det.hypot(g.at.x, g.at.y), need = sizeOf(config, qb) + sizeOf(config, rusher);
  const to = len > need ? Math.max(need, len - (config.next.tk.grip.closeYps * config.sim.tickMs) / 1000) : len;
  const at = len > 0 ? { x: (g.at.x / len) * to, y: (g.at.y / len) * to } : g.at;
  const disks = state.disks.map((d): Stone => (d.id === rusher.id ? { ...d, pos: { x: qb.pos.x + at.x, y: qb.pos.y + at.y }, vel: { x: qb.vel.x, y: qb.vel.y } } : d));
  const s: PlayState = { ...state, disks, grasp: { ...g, at } };
  // Dragged to the line, he is down there: he can't walk out of it a runner.
  if (state.timeMs < g.downAtMs && qb.pos.y < state.losY) return s;
  const spot = qb.pos.y > state.losY ? { ...qb, pos: { x: qb.pos.x, y: state.losY } } : qb;
  if (!g.loose || qb.pos.y >= state.losY) return sackNow(s, spot, diskOf(disks, rusher.id)!, g.power, config, sack);
  const free = state.timeMs + config.line.sack.missStunMs;
  return {
    ...letGo(s),
    disks: disks.map((d) => (d.id === rusher.id ? { ...d, stunUntilMs: free } : d)),
    events: [...s.events, { type: 'shakeOff', qbId: qb.id, defenderId: rusher.id, timeMs: state.timeMs }],
  };
}
