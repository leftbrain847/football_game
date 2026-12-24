/**
 * Next gameplay, lane ST: star players (`config.next.st`). Each style changes one rule, and each has a counter. A
 * player's style is worked out once, from his ratings and body, when the play is set up (`Stone.star`), so nothing here
 * runs with the feature off. No dice anywhere: whether a rule applies is read off the field.
 */
import type { ResolvedConfig } from '../../config/game';
import { STAR_STYLES, type StarNeed, type StarStyle } from '../../config/next/st';
import type { RatingKey } from '../../config/ratings';
import * as det from '../../math/det';
import type { Vec } from '../../math/vec';
import { speedShare, weightOf } from '../body';
import { ratingOf } from '../ratings';
import { stumbleOf } from './bc_stumble';
import type { Contestant } from '../contest';
import { compareIds, type PlayState, type Stone } from '../state';

/** His score for a style, or `null` in a role that doesn't play it. */
export function starScore(p: Pick<Stone, 'role' | 'ratings' | 'body'>, need: StarNeed, config: Pick<ResolvedConfig, 'ratings' | 'body'>): number | null {
  if (!need.roles.includes(p.role)) return null;
  let s = need.perLb * (weightOf(p, config) - config.body.neutral[p.role].weightLb);
  for (const [k, w] of Object.entries(need.ratings) as [RatingKey, number][]) s += w * ratingOf(p, k, config.ratings);
  return s;
}

/** The stars on the field: at most `maxPerSide` a side, one of each style, the furthest over their mark first. */
export function pickStars(disks: readonly Stone[], config: ResolvedConfig): Record<string, StarStyle> {
  const C = config.next.st;
  const out: Record<string, StarStyle> = {};
  for (const side of ['offense', 'defense'] as const) {
    const found: { id: string; style: StarStyle; over: number }[] = [];
    for (const d of disks) {
      if (d.side !== side) continue;
      for (const style of STAR_STYLES) {
        const score = starScore(d, C.styles[style], config);
        if (score !== null && score >= C.styles[style].from) found.push({ id: d.id, style, over: score - C.styles[style].from });
      }
    }
    found.sort((a, b) => b.over - a.over || compareIds(a.id, b.id) || STAR_STYLES.indexOf(a.style) - STAR_STYLES.indexOf(b.style));
    const used = new Set<StarStyle>();
    for (const f of found) {
      if (used.size >= C.maxPerSide) break;
      if (out[f.id] || used.has(f.style)) continue;
      out[f.id] = f.style;
      used.add(f.style);
    }
  }
  return out;
}

/** A new play with its stars marked. The state as it was with the feature off, or with no star on the field. */
export function markStars(state: PlayState, config: ResolvedConfig): PlayState {
  if (!config.next.st.enabled) return state;
  const stars = pickStars(state.disks, config);
  return Object.keys(stars).length ? { ...state, disks: state.disks.map((d) => (stars[d.id] ? { ...d, star: stars[d.id] } : d)) } : state;
}

/** Free defenders within `yds` of him, not counting `butId`: up, awake and in nobody's block. */
function helpNear(state: Pick<PlayState, 'line' | 'timeMs'>, disks: readonly Stone[], c: Stone, butId: string, yds: number): boolean {
  return disks.some((d) => d.side === 'defense' && d.id !== butId && !d.dormant && !(d.block && d.block.untilMs > state.timeMs)
    && !(d.stunUntilMs !== null && d.stunUntilMs > state.timeMs) && !state.line?.engagements.some((e) => e.rusherId === d.id)
    && det.hypot(d.pos.x - c.pos.x, d.pos.y - c.pos.y) <= yds);
}

/** Does a power back run through this tackle, which would have held? Once a play, never while stumbling (lane BC). `low`: the man dove at his legs. */
export function runsThrough(state: PlayState, disks: readonly Stone[], carrier: Stone, tackler: Stone, low: boolean, config: ResolvedConfig): boolean {
  if (carrier.star !== 'power' || state.starRan || low || stumbleOf(state, carrier.id) || tackler.star === 'hammer') return false;
  const P = config.next.st.power;
  return speedShare(carrier, config) >= P.speedShare && !helpNear(state, disks, carrier, tackler.id, P.helpYds);
}

/** How much a burner's top speed (`topYps`: as he runs now, a carrier's or a slower pace included) is lifted. Read only off the man himself, so where he will be stays exact. */
export function burnerGear(d: Stone, topYps: number, config: ResolvedConfig): number {
  if (d.star !== 'burner' || topYps <= 0) return 1;
  const B = config.next.st.burner, v = det.hypot(d.vel.x, d.vel.y);
  return v >= B.speedShare * topYps && d.vel.y >= B.upfieldCos * v ? B.gear : 1;
}

/** The wait for the carrier's next move after one that beat `beatenId`: shorter for a shifty man, never less than the move itself. */
export function shiftyCooldown(state: PlayState, carrier: Stone, beatenId: string | null, move: { cooldownMs: number; durationMs: number }, config: ResolvedConfig): number {
  if (carrier.star !== 'shifty' || beatenId === null) return move.cooldownMs;
  const S = config.next.st.shifty;
  return helpNear(state, state.disks, carrier, beatenId, S.helpYds) ? move.cooldownMs : Math.min(move.cooldownMs, Math.max(move.durationMs, move.cooldownMs * S.cooldownFactor));
}

/** The men at the ball, with a possession receiver's edge added, unless a defender is under him. */
export function possessionEdge(men: Contestant[], state: Pick<PlayState, 'disks'>, from: Vec, target: Vec, config: ResolvedConfig): Contestant[] {
  const len = det.hypot(target.x - from.x, target.y - from.y);
  const starred = men.find((m) => m.side === 'offense' && state.disks.find((d) => d.id === m.id)?.star === 'possession');
  if (!starred || len === 0) return men;
  // How far along the throw a man stands: the smaller, the nearer the passer.
  const along = (id: string): number => {
    const p = state.disks.find((d) => d.id === id)!.pos;
    return ((p.x - from.x) * (target.x - from.x) + (p.y - from.y) * (target.y - from.y)) / len;
  };
  const P = config.next.st.possession, his = along(starred.id), them = men.filter((m) => m.side === 'defense');
  if (them.length === 0 || them.some((m) => along(m.id) <= his - P.underYds)) return men;
  return men.map((m) => (m === starred ? { ...m, bonus: (m.bonus ?? 0) + P.bonus } : m));
}

/** Is this man a ball hawk with time to read the ball in the air? */
function hawking(state: Pick<PlayState, 'disks' | 'ball'>, id: string, config: ResolvedConfig): boolean {
  const b = state.ball;
  return b.status === 'inFlight' && !b.lateral && b.arriveMs - b.launchMs >= config.next.st.ballHawk.airMs && state.disks.find((d) => d.id === id)?.star === 'ballHawk';
}

/** The men at the ball with what their styles add: a possession receiver's edge, a ball hawk's read of a long throw. */
export function starContest(men: Contestant[], state: Pick<PlayState, 'disks' | 'ball'>, from: Vec, target: Vec, config: ResolvedConfig): Contestant[] {
  // A lateral is a toss, not a jump ball: nobody's style changes it.
  if (state.ball.status === 'inFlight' && state.ball.lateral) return men;
  return possessionEdge(men, state, from, target, config).map((m) => (hawking(state, m.id, config) ? { ...m, bonus: (m.bonus ?? 0) + config.next.st.ballHawk.bonus } : m));
}

/** A ball hawk's chance to hold on to a ball he won, else `chance` as it was. */
export function hawkChance(state: Pick<PlayState, 'disks' | 'ball'>, winnerId: string, chance: number, config: ResolvedConfig): number {
  return hawking(state, winnerId, config) ? Math.max(chance, config.next.st.ballHawk.interceptChance) : chance;
}

/** Did a hammer meet him square and at speed? Then he falls no further forward. */
export function hammered(tackler: Stone, carrier: Stone, config: ResolvedConfig): boolean {
  if (tackler.star !== 'hammer') return false;
  const H = config.next.st.hammer;
  const ox = tackler.pos.x - carrier.pos.x, oy = tackler.pos.y - carrier.pos.y;
  const gap = det.hypot(ox, oy), cv = det.hypot(carrier.vel.x, carrier.vel.y);
  // His own speed into the carrier: backing away from him is no hit.
  const into = gap === 0 ? det.hypot(tackler.vel.x, tackler.vel.y) : -(tackler.vel.x * ox + tackler.vel.y * oy) / gap;
  if (into < H.speedYps) return false;
  return gap === 0 || cv < config.sim.restSpeedEpsilon || (carrier.vel.x * ox + carrier.vel.y * oy) / (cv * gap) >= H.squareCos;
}

/** A hammer who misses is out of it longer. */
export const missStun = (d: Stone, config: ResolvedConfig): number => (d.star === 'hammer' ? config.next.st.hammer.missStunFactor : 1);

/** A closer's power in a run block: he is thinking pass, so he gives ground. */
export const closerPower = (r: Stone, mode: 'pass' | 'run', config: ResolvedConfig): number => (r.star === 'closer' && mode === 'run' ? config.next.st.closer.runPower : 0);

/** How much likelier a closer is to get off a pass block now: only one on one, and only after a beat. */
export function closerShed(r: Stone, blockers: number, mode: 'pass' | 'run', playS: number, config: ResolvedConfig): number {
  const C = config.next.st.closer;
  return r.star === 'closer' && mode === 'pass' && blockers === 1 && playS >= C.afterS ? C.shedFactor : 1;
}

/** How much wider the passer misses with a closer off his block and bearing down on him. */
export function closerHurry(state: Pick<PlayState, 'disks' | 'line' | 'timeMs'>, qb: Stone, config: ResolvedConfig): number {
  const C = config.next.st.closer;
  const on = state.disks.some((d) => d.star === 'closer' && !(d.stunUntilMs !== null && d.stunUntilMs > state.timeMs)
    && !state.line?.engagements.some((e) => e.rusherId === d.id) && det.hypot(d.pos.x - qb.pos.x, d.pos.y - qb.pos.y) <= C.hurryYds);
  return on ? C.hurryError : 1;
}

/** How much faster he comes off it. */
export const closerBurst = (r: Stone, config: ResolvedConfig): number => (r.star === 'closer' ? config.next.st.closer.burst : 1);
