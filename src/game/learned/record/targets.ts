/**
 * What each eligible man would be worth if thrown to now: the plain estimate, and the throw really played out. The two
 * (and what a passer's mind thinks) are kept apart (`Target`).
 */
import { holder, isActiveDefender, nearestThreat, seedRng, step, throwOptions, type PlayState, type ResolvedConfig } from '../../../../engine/src';
import type { Situation } from '../situation';
import { RECORD, type RecordConfig } from './config';
import { gainEpa, lostEpa, outcomeOf } from './epa';
import type { Measured, Target } from './types';

/** What `step` takes: a person's inputs, and the minds' orders. */
export type Sent = Parameters<typeof step>[1][number];
/** Who drives the other men while a throw is played out; absent, the config's own AI. Fresh for every throw. */
export type Drive = () => (s: PlayState) => readonly Sent[];

/** Can the passer still let it go? */
export const canThrow = (s: PlayState): boolean => s.phase === 'live' && s.call.type === 'pass' && !s.yac && !s.qb.windup && holder(s) !== null;

/** The formula's plain EPA for each eligible man now: no risk taken off, no bonus for being open. Empty once he can't throw. */
export function targetsAt(s: PlayState, config: ResolvedConfig, sit: Situation, learned?: Readonly<Record<string, number>>): Target[] {
  if (!canThrow(s)) return [];
  const defenders = s.disks.filter(isActiveDefender);
  return throwOptions(s, config).map((o) => {
    const air = o.target.y - s.losY, run = config.qb.yacPerOpenYd * Math.max(0, Math.min(o.openness, config.qb.opennessCap));
    const near = nearestThreat(o.target, o.flightMs / 1000, defenders, config, s.losY), pMiss = Math.max(0, 1 - o.pCatch - o.pIntercept);
    return {
      id: o.receiverId, at: { ...o.target }, flightMs: o.flightMs, sepYds: near.marginYds, nearestId: near.defender?.id ?? null, pCatch: o.pCatch, pMiss, pPick: o.pIntercept,
      estimate: o.pCatch * gainEpa(sit, air + run) + pMiss * gainEpa(sit, 0) + o.pIntercept * lostEpa(sit, air),
      ...(learned && learned[o.receiverId] !== undefined ? { learned: learned[o.receiverId] } : {}),
    };
  });
}

export interface MeasureOptions {
  /** Throws to each man. */
  throws?: number;
  /** Only these men. */
  ids?: readonly string[];
  seed?: number;
  drive?: Drive;
  /** How the throw is sent, when the passer himself is driven from outside. */
  send?: (receiverId: string) => readonly Sent[];
}

/** One throw to one man from this exact moment, played to the whistle. */
export function playThrow(s: PlayState, config: ResolvedConfig, receiverId: string, seed: number, o: MeasureOptions = {}, c: RecordConfig = RECORD): PlayState {
  const drive = o.drive?.();
  let x: PlayState = { ...s, rng: seedRng(seed >>> 0) };
  x = step(x, [...(drive?.(x) ?? []), ...(o.send?.(receiverId) ?? [{ type: 'throw' as const, receiverId }])], config);
  for (let i = 0; i < c.maxTicks && x.phase !== 'resolved'; i++) x = step(x, [...(drive?.(x) ?? [])], config);
  return x;
}

/**
 * Stop the play here, throw to each man in turn and play each one out, several times over. What happens next is not
 * known to anyone on the field, so this is for practice and for the record only: **never hand it to a passer's mind as
 * something he sees.** The same rolls are used for every man, so the men compare fairly.
 */
export function measureTargets(s: PlayState, config: ResolvedConfig, sit: Situation, o: MeasureOptions = {}, c: RecordConfig = RECORD): Record<string, Measured> {
  const out: Record<string, Measured> = {};
  if (!canThrow(s)) return out;
  const ids = o.ids ?? targetsAt(s, config, sit).map((t) => t.id), n = o.throws ?? c.throws;
  for (const id of ids) {
    let sum = 0, sq = 0, caught = 0, picked = 0, done = 0;
    for (let i = 0; i < n; i++) {
      const end = playThrow(s, config, id, Math.imul((o.seed ?? s.rng) + 1 + i, 0x9e3779b1), o, c);
      if (!end.result) continue;
      const r = outcomeOf(end, sit);
      done++; sum += r.epa; sq += r.epa * r.epa;
      if (end.result.kind === 'receiverWins' || r.how === 'fumbled it away') caught++;
      if (r.how === 'picked off') picked++;
    }
    if (!done) continue;
    const epa = sum / done;
    out[id] = { epa, err: done > 1 ? Math.sqrt(Math.max(0, sq / done - epa * epa) / (done - 1)) : 0, n: done, caught, picked };
  }
  return out;
}
