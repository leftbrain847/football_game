/**
 * Next gameplay, lane MQ: the defense's answer to a quarterback who can run (`config.next.mq.answer`), decided once a
 * pass from his speed (what any coach can see) and a seeded side draw. A spy: an underneath zone man leaves his zone
 * and mirrors the passer, and comes for him once he sees him leave; the grass he left is the throw that beats it.
 * With nobody in an underneath zone (straight man) there is no spy. A defense a person calls plays only what he called. Pure; the play's own rolls are untouched.
 */
import { techniquesOf } from '../../config/defense';
import type { ResolvedConfig } from '../../config/game';
import { nextFloat } from '../../math/rng';
import type { Vec } from '../../math/vec';
import { reactionDelayOf } from '../defenseRoles';
import { diskParams } from '../diskParams';
import { observedAt } from '../observe';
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
  // (A run blitz sells out: its linebackers have no one to spare.)
  const sold = techniquesOf(config, config.defense.coverage).runBlitz;
  const spy = !state.human && !sold && draw(state.rng) < answerChance(qb, config) ? spyOf(state) : null;
  return { ...state, mqAnswer: { spyId: spy?.id ?? null } };
}

/** What the spy sees of the passer now, on his own reaction delay. */
function seenBy(spy: Stone, qb: Stone, state: PlayState, config: ResolvedConfig): { pos: Vec; vel: Vec } | undefined {
  return observedAt(state, reactionDelayOf(spy, config)).offense.find((o) => o.id === qb.id);
}

/** The passer has left the pocket, or is coming up through it from where he lined up. */
function leaving(state: PlayState, qb: Stone, at: Vec, config: ResolvedConfig): boolean {
  const S = config.next.mq.answer.spy;
  return Math.abs(at.x - state.spotX) > S.wideYds || (at.y > state.losY - S.nearLineYds && at.y > qb.home.y + S.stepUpYds);
}

/** Hook for step: once he sees the passer leave, the spy is a rusher (he can be blocked, and he can make the sack). */
export function spyRushTick(state: PlayState, config: ResolvedConfig): PlayState {
  const id = state.mqAnswer?.spyId, qb = holder(state), line = state.line;
  if (!id || !qb || state.yac || state.phase !== 'live' || line?.mode !== 'pass' || line.rushers.includes(id)) return state;
  const spy = diskOf(state.disks, id), seen = spy && seenBy(spy, qb, state, config);
  return seen && leaving(state, qb, seen.pos, config) ? { ...state, line: { ...line, rushers: [...line.rushers, id] } } : state;
}

/** Hook for moveDisks: the spy mirrors the passer while he holds the ball. Fooled first by a play fake, like any linebacker; a rusher once he goes. */
export function spyCommand(state: PlayState, config: ResolvedConfig): { id: string; cmd: SteerCommand } | null {
  const id = state.mqAnswer?.spyId, qb = holder(state);
  if (!id || !qb || state.yac || state.phase !== 'live' || state.line?.rushers.includes(id)) return null;
  if (state.call.type === 'pass' && state.call.fake && state.timeMs - (state.snapTimeMs ?? state.timeMs) < config.plays.biteMs) return null;
  const spy = diskOf(state.disks, id), seen = spy && seenBy(spy, qb, state, config);
  if (!spy || !seen) return null;
  const S = config.next.mq.answer.spy;
  return { id, cmd: { type: 'seek', point: { x: seen.pos.x + seen.vel.x * S.leadS, y: state.losY + S.depthYds }, speed: diskParams(config, spy).maxSpeed * config.defense.speedMultiplier, arrive: true } };
}
