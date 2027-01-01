/**
 * What if he had thrown it to somebody else? A pass is played up to the moment the quarterback makes up his mind, then
 * on from there with the ball going to each man in turn, several times each with new luck. It branches at his decision
 * and not when the ball leaves his hand: by then he would wind up a second time, 250 ms late (docs/away/learning_plan.md).
 * Every man is aimed at the same way, the one he chose included, so what is compared is the choice. Pure and seeded.
 */
import { createPlay, step, type PlayState, type PlayerInput, type SimEvent } from '../../../../engine/src';
import { playCapMs } from '../../../../engine/src/sim/timeUp';
import { holder } from '../../../../engine/src/sim/state';
import { aimAt } from '../../../../engine/src/sim/throwBall';
import { deriveSeed } from '../../../franchise/seeds';
import { worthOf, type Rep } from '../../adapt/practice_rep';
import type { EpModel, EpaConfig } from '../../adapt/epa';

export interface Decision {
  /** The snap as his arm starts to come forward, and the events up to then. */
  state: PlayState;
  events: SimEvent[];
  targetId: string;
}

type Snap = Pick<Rep, 'drive' | 'config' | 'setup' | 'inputs'>;

/** Plays on from `state` to the whistle. */
function playOn(rep: Snap, from: PlayState, events: SimEvent[], stop: (s: PlayState) => boolean = () => false): PlayState {
  const by = new Map<number, PlayerInput[]>(), house = rep.config.customRules.list.length > 0;
  for (const x of rep.inputs) by.set(x.tick, [...(by.get(x.tick) ?? []), x.input]);
  const limit = Math.max(0, ...rep.inputs.map((x) => x.tick)) + Math.ceil(playCapMs(rep.config) / rep.config.sim.tickMs) + 1;
  let s = from;
  while (s.phase !== 'resolved' && s.tick < limit) {
    s = step(s, by.get(s.tick) ?? [], rep.config);
    // House rules read the whole snap's events; nobody else needs them kept.
    if (house) events.push(...s.events);
    if (stop(s)) break;
  }
  return s;
}

/** The snap at his decision to throw, or null when he never makes one (a run, a sack, thrown away, the ball knocked out as his arm comes up). */
export function decisionOf(rep: Snap): Decision | null {
  const events: SimEvent[] = [], throwing = (s: PlayState): boolean => !!s.qb.windup && !s.qb.windup.away && holder(s) !== null;
  const state = playOn(rep, createPlay(rep.config, rep.setup), events, throwing);
  return throwing(state) ? { state, events, targetId: state.qb.windup!.targetId } : null;
}

/** Everybody he could have thrown to: the men out on a route. */
export const targetsOf = (d: Decision): string[] => d.state.disks.filter((x) => x.side === 'offense' && x.path && x.id !== holder(d.state)?.id).map((x) => x.id).sort();

/** The snap from his decision with the ball going to `targetId`, try `k` of the luck; what it was worth. Null: no such man. */
export function throwTo(rep: Snap, d: Decision, targetId: string, seed: number, k: number, ep: EpModel, epa?: EpaConfig): number | null {
  const { state } = d, { config } = rep, qb = holder(state), to = state.disks.find((x) => x.id === targetId), w = state.qb.windup;
  if (!qb || !to || !w) return null;
  const style = w.style ?? config.qb.defaultThrowStyle, tick = config.sim.tickMs;
  // Aimed at the moment he decided, not at the end of that tick: a tick later the ball arrives late.
  const decidedMs = w.releaseAtMs - Math.ceil(config.qb.releaseMs / tick) * tick, aim = aimAt(qb, to, { ...state, timeMs: decidedMs }, config, style);
  const windup = { ...w, targetId, aim: aim.target, arriveMs: decidedMs + aim.ticks * tick };
  const events = [...d.events];
  const end = playOn(rep, { ...state, rng: deriveSeed(seed, 'what if', k) >>> 0, qb: { ...state.qb, windup } }, events);
  return worthOf(rep, end, events, ep, epa);
}

/** One man at one decision: what throwing to him came to. */
export interface WhatIf { targetId: string; chosen: boolean; tries: number; sum: number; sq: number }

/** Every man tried `tries` times on the same luck, from try `from`. */
export function whatIf(rep: Snap, d: Decision, seed: number, tries: number, ep: EpModel, from = 0, epa?: EpaConfig): WhatIf[] {
  return targetsOf(d).map((targetId) => {
    const out: WhatIf = { targetId, chosen: targetId === d.targetId, tries: 0, sum: 0, sq: 0 };
    for (let k = from; k < from + tries; k++) { const v = throwTo(rep, d, targetId, seed, k, ep, epa); if (v !== null) { out.tries++; out.sum += v; out.sq += v * v; } }
    return out;
  });
}
