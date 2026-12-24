/**
 * Next gameplay, lane MQ: the defense's answer to a quarterback who can run (`config.next.mq.answer`), decided once a
 * pass from his speed (what any coach can see) and a seeded side draw. A spy: an underneath zone man leaves his zone
 * and mirrors the passer, and comes for him once he sees him leave; the grass he left is the throw that beats it.
 * With nobody in an underneath zone (straight man) there is no spy. A defense a person calls plays only what he called. Pure; the play's own rolls are untouched.
 */
import type { ResolvedConfig } from '../../config/game';
import { nextFloat } from '../../math/rng';
import type { Vec } from '../../math/vec';
import { reactionDelayOf } from '../defenseRoles';
import { diskParams } from '../diskParams';
import { observedAt } from '../observe';
import { pursuitPoint } from '../pursuit';
import { ratingDelta } from '../ratings';
import { compareIds, diskOf, holder, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';

/** The answer on this pass (`PlayState.mqAnswer`; absent until it is decided). */
export interface MqAnswer {
  /** The spy; null = the defense plays its call. */
  spyId: string | null;
}

/** A seeded draw (0..1) that leaves the play's own rolls alone. */
const draw = (rng: number): number => nextFloat(nextFloat((rng ^ 0x51ed270b) >>> 0).state ^ 0x9e3779b9).value;

/** The chance the defense gives a man to this passer: more for a faster one. */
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
  const spy = !state.human && draw(state.rng) < answerChance(qb, config) ? spyOf(state) : null;
  return { ...state, mqAnswer: { spyId: spy?.id ?? null } };
}

/** The spy's man has left the pocket or is coming up through it, as far as he has seen. */
const leaving = (state: PlayState, at: Vec, config: ResolvedConfig): boolean =>
  Math.abs(at.x - state.spotX) > config.next.mq.answer.spy.wideYds || at.y > state.losY - config.next.mq.answer.spy.nearLineYds;

/** Hook for moveDisks: where the spy goes while the passer holds the ball. He sees him on his own reaction delay. */
export function spyCommand(state: PlayState, config: ResolvedConfig): { id: string; cmd: SteerCommand } | null {
  const id = state.mqAnswer?.spyId ?? null, qb = holder(state);
  if (!id || !qb || state.yac || state.phase !== 'live') return null;
  const spy = diskOf(state.disks, id);
  const seen = spy && observedAt(state, reactionDelayOf(spy, config)).offense.find((o) => o.id === qb.id);
  if (!spy || !seen) return null;
  const S = config.next.mq.answer.spy, speed = diskParams(config, spy).maxSpeed * config.defense.speedMultiplier;
  if (leaving(state, seen.pos, config)) return { id, cmd: { type: 'seek', point: pursuitPoint(spy.pos, seen.pos, seen.vel, speed, config), speed, arrive: false } };
  return { id, cmd: { type: 'seek', point: { x: seen.pos.x + seen.vel.x * S.leadS, y: state.losY + S.depthYds }, speed, arrive: true } };
}
