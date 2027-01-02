/**
 * Pass blocker v rusher (docs/decisions/learned_matchups.md): one blocker, one rusher, and a passer behind them who takes
 * his drop and never throws. This file is who they are, where they stand and how long the blocker has to hold. Each man's
 * goal: keep him off the passer that long; reach the passer.
 */
import {
  applyPresnapInputs, createPlay, nextFloat, resolveConfig, DEFAULT_GAME_CONFIG,
  type Body, type DeepPartial, type GameConfig, type LayeredConfig, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type Stone,
} from '../../../../engine/src';
import type { Range } from '../matchup';
import { engineLayers } from '../mode';
import type { Situation } from '../situation';

export type HoldSide = 'blocker' | 'rusher';
export interface HoldMan { ratings: Partial<Ratings>; body: Body }
/** One rep's draw: the two men and where they stand, yards across from the ball (the blocker's spot on the line, the rusher to one side of him or over him). */
export interface HoldRep { blocker: HoldMan; rusher: HoldMan; blockerX: number; rusherX: number }
/** What both men know: how long he has to hold, and the down it is. */
export interface HoldGoal { holdS: number; sit: Situation }

export const HOLD = {
  playId: 'learned_pass_block',
  blockerRatings: ['speed', 'acceleration', 'agility', 'strength', 'passBlock', 'awareness'] as readonly (keyof Ratings)[],
  rusherRatings: ['speed', 'acceleration', 'agility', 'strength', 'passRush', 'tackling'] as readonly (keyof Ratings)[],
  rating: { lo: 15, hi: 95 } as Range,
  blockerBody: { heightIn: { lo: 72, hi: 81 }, weightLb: { lo: 250, hi: 370 } },
  rusherBody: { heightIn: { lo: 70, hi: 81 }, weightLb: { lo: 215, hi: 370 } },
  /** Where a lineman stands, yards from the ball: guard and tackle of the core look. */
  spots: [1.6, 3.2] as readonly number[],
  /** The rusher lines up this far inside (less than 0) to outside of him. */
  shade: { lo: -0.7, hi: 1.4 } as Range,
};

/** The times you can set, seconds: a quick throw to a slow one. */
export const HOLD_GOALS = [1.5, 2, 2.5, 3, 4] as const;
export const holdGoal = (holdS: number): HoldGoal => ({ holdS, sit: { down: 1, distance: 10, yardsToGoal: 60 } });

const drawer = (seed: number): (() => number) => { let rng = seed >>> 0; const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; }; u(); return u; };

/** Any time from 1.5 to 4 s (to the tenth), on any down, distance and spot. */
export function drawHoldGoal(seed: number, sit: Situation): HoldGoal {
  const u = drawer(seed ^ 0x6a09e667), lo = HOLD_GOALS[0], hi = HOLD_GOALS[HOLD_GOALS.length - 1]!;
  return { holdS: Math.round(10 * (lo + u() * (hi - lo))) / 10, sit };
}

/** Two men and a line-up, each thing drawn on its own. */
export function drawHold(seed: number): HoldRep {
  const u = drawer(seed ^ 0x3c6ef372), at = (r: Range): number => r.lo + u() * (r.hi - r.lo), whole = (r: Range): number => Math.round(at(r));
  const man = (keys: readonly (keyof Ratings)[], b: { heightIn: Range; weightLb: Range }): HoldMan => {
    const ratings: Partial<Ratings> = {};
    for (const k of keys) ratings[k] = whole(HOLD.rating);
    return { ratings, body: { heightIn: whole(b.heightIn), weightLb: whole(b.weightLb) } };
  };
  const blocker = man(HOLD.blockerRatings, HOLD.blockerBody), rusher = man(HOLD.rusherRatings, HOLD.rusherBody);
  const side = u() < 0.5 ? -1 : 1, spot = HOLD.spots[Math.min(HOLD.spots.length - 1, Math.floor(u() * HOLD.spots.length))]!;
  return { blocker, rusher, blockerX: side * spot, rusherX: side * (spot + at(HOLD.shade)) };
}

/** The layer that makes the rep: a passer, one lineman, one rusher. The snap is the play's own; it ends when the time is up. */
function layerOf(holdS: number, base: GameConfig = DEFAULT_GAME_CONFIG): DeepPartial<LayeredConfig> {
  return {
    plays: { entries: [...base.plays.entries.filter((p) => p.id !== HOLD.playId), { id: HOLD.playId, label: 'Pass block', type: 'pass', routes: {}, qbSlideId: 'drop', fake: null }] },
    formation: { offenseCount: 2, defenseCount: 1, lineCount: 1, receiverRoles: ['RB'], defensePackageId: 'one_rusher', defensePackages: [{ id: 'one_rusher', label: 'Rusher', counts: { DL: 1, LB: 0, CB: 0, S: 0 } }] },
    // Nobody throws: the passer stands at the end of his drop.
    qb: { policy: 'player' },
    defense: { policy: 'stand' },
    sim: { maxPlayDurationMs: Math.round(holdS * 20) * 50 },
  };
}
const made = new Map<number, ResolvedConfig>();
/** The engine as games play it, one config for each time. */
export function holdConfig(holdS: number): ResolvedConfig {
  let c = made.get(holdS);
  if (!c) made.set(holdS, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), layerOf(holdS))));
  return c;
}

export function holdIds(s: Pick<PlayState, 'disks'>): { blocker: string; rusher: string; passer: string } {
  const find = (ok: (d: Stone) => boolean): string => s.disks.find(ok)!.id;
  return { blocker: find((d) => d.role === 'OL'), rusher: find((d) => d.side === 'defense'), passer: find((d) => d.role === 'QB') };
}

/** Lined up with the play called, ready to snap, both men already theirs (`mind`): nobody in the engine decides for them. */
export function lineUpHold(config: ResolvedConfig, seed: number, r: HoldRep, { sit }: HoldGoal): PlayState {
  const at: PlaySetup = { down: sit.down, distance: sit.distance, yardsToGoal: Math.min(sit.yardsToGoal, 90), seed: seed >>> 0 };
  const who = holdIds(createPlay(config, at));
  const s = applyPresnapInputs(createPlay(config, { ...at, ratings: { [who.blocker]: r.blocker.ratings, [who.rusher]: r.rusher.ratings }, bodies: { [who.blocker]: r.blocker.body, [who.rusher]: r.rusher.body } }), [{ type: 'callPlay', playId: HOLD.playId }], config).state;
  const put = (d: Stone): Stone => {
    const x = d.id === who.blocker ? r.blockerX : d.id === who.rusher ? r.rusherX : null;
    if (x === null) return d;
    const pos = { x: s.spotX + x, y: d.pos.y };
    return { ...d, pos, home: pos };
  };
  return { ...s, disks: s.disks.map(put) };
}
