/**
 * Pass blocker v rusher (docs/decisions/learned_matchups.md): one blocker, one rusher, and a passer behind them who takes
 * his drop and never throws. This file is who they are, where they stand and how long the blocker has to hold. Each man's
 * goal: keep him off the passer that long; reach the passer.
 */
import {
  applyPresnapInputs, createPlay, nextFloat, resolveConfig, DEFAULT_GAME_CONFIG,
  type DeepPartial, type GameConfig, type LayeredConfig, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig, type Stone,
} from '../../../../engine/src';
import type { Man, Men, RepSpec } from '../drill';
import { engineLayers } from '../layers';
import type { Range } from '../matchup';
import { drawSituation, type Situation } from '../situation';

/** Where they stand, yards across from the ball: the blocker's spot on the line, the rusher to one side of him or over him. */
export interface HoldSpots { blockerX: number; rusherX: number }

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

/** The times you can set, seconds: a quick throw to a slow one. Each is third and ten at the offense's own 40. */
export const HOLD_GOALS = [1.5, 2, 2.5, 3, 4] as const;
export const holdGoal = (seconds: number): Situation => ({ down: 3, distance: 10, yardsToGoal: 60, ask: seconds });
/** How long he has to hold. In a play with no time set, as long as most throws take. */
export const holdS = (sit: Situation): number => sit.ask ?? 2.5;

const drawer = (seed: number): (() => number) => { let rng = seed >>> 0; const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; }; u(); return u; };
const within = (u: () => number, r: Range): number => r.lo + u() * (r.hi - r.lo);

/** Two men and what the rep is for, each thing drawn on its own: any time from 1.5 to 4 s (to the tenth), any down, distance and spot. */
export function drawHold(seed: number, sit: Situation | null): RepSpec {
  const u = drawer(seed ^ 0x3c6ef372), whole = (r: Range): number => Math.round(within(u, r));
  const man = (keys: readonly (keyof Ratings)[], b: { heightIn: Range; weightLb: Range }): Man => {
    const ratings: Partial<Ratings> = {};
    for (const k of keys) ratings[k] = whole(HOLD.rating);
    return { ratings, body: { heightIn: whole(b.heightIn), weightLb: whole(b.weightLb) } };
  };
  const pair = { back: man(HOLD.blockerRatings, HOLD.blockerBody), tackler: man(HOLD.rusherRatings, HOLD.rusherBody) };
  return { pair, sit: sit ?? { ...drawSituation(seed), ask: Math.round(10 * within(u, { lo: HOLD_GOALS[0], hi: HOLD_GOALS[HOLD_GOALS.length - 1]! })) / 10 } };
}
/** Where they line up for a seed: guard or tackle, left or right, the rusher shaded inside to outside. */
export function spotsFor(seed: number): HoldSpots {
  const u = drawer(seed ^ 0x510e527f), side = u() < 0.5 ? -1 : 1, spot = HOLD.spots[Math.min(HOLD.spots.length - 1, Math.floor(u() * HOLD.spots.length))]!;
  return { blockerX: side * spot, rusherX: side * (spot + within(u, HOLD.shade)) };
}

/** The layer that makes the rep: a passer, one lineman, one rusher. The snap is the play's own; it ends when the time is up. */
function layerOf(seconds: number, base: GameConfig = DEFAULT_GAME_CONFIG): DeepPartial<LayeredConfig> {
  return {
    plays: { entries: [...base.plays.entries.filter((p) => p.id !== HOLD.playId), { id: HOLD.playId, label: 'Pass block', type: 'pass', routes: {}, qbSlideId: 'drop', fake: null }] },
    formation: { offenseCount: 2, defenseCount: 1, lineCount: 1, receiverRoles: ['RB'], defensePackageId: 'one_rusher', defensePackages: [{ id: 'one_rusher', label: 'Rusher', counts: { DL: 1, LB: 0, CB: 0, S: 0 } }] },
    // Nobody throws: the passer stands at the end of his drop.
    qb: { policy: 'player' },
    defense: { policy: 'stand' },
    sim: { maxPlayDurationMs: Math.round(seconds * 20) * 50 },
  };
}
const made = new Map<number, ResolvedConfig>();
/** The engine as games play it, one config for each time. */
export function holdConfig(sit: Situation): ResolvedConfig {
  const t = holdS(sit);
  let c = made.get(t);
  if (!c) made.set(t, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), layerOf(t))));
  return c;
}

/** The drill's two men: its one lineman and its one defender. */
export function holdMen(s: Pick<PlayState, 'disks'>): Men {
  const b = s.disks.find((d) => d.role === 'OL'), r = s.disks.find((d) => d.side === 'defense');
  if (!b || !r) throw new Error('A pass block rep needs a blocker and a rusher');
  return { back: b.id, tackler: r.id };
}
let who: Men | null = null;
export function holdSetup(config: ResolvedConfig, seed: number, { pair, sit }: RepSpec): PlaySetup {
  const at: PlaySetup = { down: sit.down, distance: sit.distance, yardsToGoal: Math.min(sit.yardsToGoal, 90), seed: seed >>> 0 };
  who ??= holdMen(createPlay(config, at));
  return { ...at, ratings: { [who.back]: pair.back.ratings, [who.tackler]: pair.tackler.ratings }, bodies: { [who.back]: pair.back.body, [who.tackler]: pair.tackler.body } };
}
/** Lined up with the play called, ready to snap. */
export function lineUpHold(config: ResolvedConfig, setup: PlaySetup): PlayState {
  const s = applyPresnapInputs(createPlay(config, setup), [{ type: 'callPlay', playId: HOLD.playId }], config).state, men = holdMen(s), at = spotsFor(setup.seed);
  const put = (d: Stone): Stone => {
    const x = d.id === men.back ? at.blockerX : d.id === men.tackler ? at.rusherX : null;
    if (x === null) return d;
    const pos = { x: s.spotX + x, y: d.pos.y };
    return { ...d, pos, home: pos };
  };
  return { ...s, disks: s.disks.map(put) };
}
