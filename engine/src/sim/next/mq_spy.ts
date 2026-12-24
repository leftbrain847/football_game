/**
 * Next gameplay, lane MQ: the defense's answer to a quarterback who can run (`config.next.mq.answer`), decided once a
 * pass from his speed (what any coach can see) and a seeded side draw. A spy: an underneath zone man leaves his zone
 * and mirrors the passer, and comes for him once he sees him leave; the grass he left is the throw that beats it.
 * Contain: the edges rush to the passer's outside shoulder and hold there; he gets more time, and the way out is up
 * the middle. A defense a person calls plays only what he called. Pure; the play's own rolls are untouched.
 */
import type { ResolvedConfig } from '../../config/game';
import { nextFloat } from '../../math/rng';
import { distance, type Vec } from '../../math/vec';
import { reactionDelayOf } from '../defenseRoles';
import { diskParams } from '../diskParams';
import { observedAt } from '../observe';
import { pursuitPoint } from '../pursuit';
import { ratingDelta } from '../ratings';
import { compareIds, diskOf, holder, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';

/** The answer on this pass (`PlayState.mqAnswer`; absent until it is decided). */
export interface MqAnswer {
  kind: 'none' | 'spy' | 'contain';
  /** The spy. */
  spyId: string | null;
}

/** Two seeded draws (0..1) that leave the play's own rolls alone. */
function draws(rng: number): [number, number] {
  const a = nextFloat(nextFloat((rng ^ 0x51ed270b) >>> 0).state ^ 0x9e3779b9);
  return [a.value, nextFloat(a.state).value];
}

/** The chance the defense gives a man, or its edges, to this passer: more for a faster one. */
export function answerChance(qb: Stone, config: ResolvedConfig): number {
  const A = config.next.mq.answer;
  return Math.max(0, Math.min(A.maxChance, A.chance + A.perSpeed * ratingDelta(qb, 'speed', config.ratings)));
}

/** Who can spy: the free linebacker in an underneath zone nearest the ball, or null. */
function spyOf(state: PlayState): Stone | null {
  const jobs = state.defense.assignments;
  if (!jobs) return null;
  let best: Stone | null = null;
  for (const d of state.disks) {
    const a = jobs[d.id];
    if (d.side !== 'defense' || d.role !== 'LB' || d.dormant || a?.type !== 'zone' || a.deep) continue;
    const gap = Math.abs(d.pos.x - state.spotX), was = best ? Math.abs(best.pos.x - state.spotX) : Number.POSITIVE_INFINITY;
    if (gap < was || (gap === was && best && compareIds(d.id, best.id) < 0)) best = d;
  }
  return best;
}

/** Hook for step: the answer, decided once the coverage is set. */
export function answerTick(state: PlayState, config: ResolvedConfig): PlayState {
  const A = config.next.mq.answer;
  if (!A.enabled || state.mqAnswer || state.phase !== 'live' || state.call.type !== 'pass' || state.yac || !state.defense.assignments) return state;
  const qb = holder(state);
  if (!qb) return state;
  const [go, which] = draws(state.rng);
  if (state.human || go >= answerChance(qb, config)) return { ...state, mqAnswer: { kind: 'none', spyId: null } };
  const spy = which < A.spyShare ? spyOf(state) : null;
  return { ...state, mqAnswer: spy ? { kind: 'spy', spyId: spy.id } : { kind: 'contain', spyId: null } };
}

/** The spy's man has left the pocket or is coming up through it, as far as he has seen. */
const leaving = (state: PlayState, at: Vec, config: ResolvedConfig): boolean =>
  Math.abs(at.x - state.spotX) > config.next.mq.answer.spy.wideYds || at.y > state.losY - config.next.mq.answer.spy.nearLineYds;

/** Hook for moveDisks: where the spy goes while the passer holds the ball. He sees him on his own reaction delay. */
export function spyCommand(state: PlayState, config: ResolvedConfig): { id: string; cmd: SteerCommand } | null {
  const id = state.mqAnswer?.kind === 'spy' ? state.mqAnswer.spyId : null, qb = holder(state);
  if (!id || !qb || state.yac || state.phase !== 'live') return null;
  const spy = diskOf(state.disks, id);
  const seen = spy && observedAt(state, reactionDelayOf(spy, config)).offense.find((o) => o.id === qb.id);
  if (!spy || !seen) return null;
  const S = config.next.mq.answer.spy, speed = diskParams(config, spy).maxSpeed * config.defense.speedMultiplier;
  if (leaving(state, seen.pos, config)) return { id, cmd: { type: 'seek', point: pursuitPoint(spy.pos, seen.pos, seen.vel, speed, config), speed, arrive: false } };
  return { id, cmd: { type: 'seek', point: { x: seen.pos.x + seen.vel.x * S.leadS, y: state.losY + S.depthYds }, speed, arrive: true } };
}

/** The side of the ball this man rushes from if he is the widest rusher there (−1 left, +1 right), else 0. */
function edgeSide(state: PlayState, r: Stone): -1 | 0 | 1 {
  const rushers = state.line?.rushers ?? [], off = r.home.x - state.spotX, side = off < 0 ? -1 : 1;
  const wider = state.disks.some((d) => d.id !== r.id && rushers.includes(d.id) && (d.home.x - state.spotX) * side > Math.abs(off));
  return wider ? 0 : side;
}

/** Hook for the rush: a free edge in contain aims outside the passer, and closes once he is near enough to have him. */
export function containPoint(r: Stone, passer: Stone, state: PlayState, config: ResolvedConfig): Vec | null {
  if (state.mqAnswer?.kind !== 'contain' || state.yac || state.line?.mode !== 'pass') return null;
  const C = config.next.mq.answer.contain, side = edgeSide(state, r);
  if (side === 0 || distance(r.pos, passer.pos) <= C.closeYds) return null;
  return { x: passer.pos.x + side * C.outYds, y: passer.pos.y };
}

/** Hook for the blocks: an edge in contain rushes under control, so he gets off his block less while the passer is in the pocket. */
export function containShedFactor(state: PlayState, rusherId: string, passer: Stone, config: ResolvedConfig): number {
  if (state.mqAnswer?.kind !== 'contain' || state.yac || state.line?.mode !== 'pass') return 1;
  const r = diskOf(state.disks, rusherId), side = r ? edgeSide(state, r) : 0;
  if (side === 0) return 1;
  const C = config.next.mq.answer.contain;
  return (passer.pos.x - state.spotX) * side > config.defense.contain.pocketYds ? C.outShedFactor : C.shedFactor;
}
