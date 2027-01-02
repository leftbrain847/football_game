/**
 * Pass blocker v rusher (docs/decisions/learned_matchups.md): one blocker, one rusher, and a passer behind them who takes
 * his drop and never throws. This file is who they are, where they stand and how long the blocker has to hold. Each man's
 * goal: keep him off the passer that long; reach the passer.
 */
import {
  createPlay, nextFloat, resolveConfig, DEFAULT_GAME_CONFIG,
  type DeepPartial, type GameConfig, type LayeredConfig, type PlaySetup, type PlayState, type Ratings, type ResolvedConfig,
} from '../../../../engine/src';
import type { Man, Men, RepSpec } from '../drill';
import { engineLayers } from '../layers';
import type { Range } from '../matchup';
import { drawSituation, type Situation } from '../situation';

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
  shades: [-0.7, 0, 0.7, 1.4] as readonly number[],
};

/** The times you can set, seconds, the longest first: that is where two empty minds learn soonest (trying at random, a rusher gets there in 16 of 100 reps at 4 s and in 1 at 2 s, and a man who never gets there has nothing to learn from). Under 2 s even an unblocked one seldom does. Each is third and ten at the offense's own 40. */
export const HOLD_GOALS = [4, 3.5, 3, 2.5, 2] as const;
export const holdGoal = (seconds: number): Situation => ({ down: 3, distance: 10, yardsToGoal: 60, ask: seconds });
/** How long he has to hold. In a play with no time set, as long as most throws take. */
export const holdS = (sit: Situation): number => sit.ask ?? 2.5;

const drawer = (seed: number): (() => number) => { let rng = seed >>> 0; const u = (): number => { const r = nextFloat(rng); rng = r.state; return r.value; }; u(); return u; };
const within = (u: () => number, r: Range): number => r.lo + u() * (r.hi - r.lo);

/** One of the line-ups: right or left of the ball, guard or tackle, the rusher inside him to outside him. */
export interface HoldSit extends Situation { look?: number }
export const HOLD_LOOKS = 2 * HOLD.spots.length * HOLD.shades.length;
/** Where the two of them stand, yards across from the ball. */
export function spotsOf(look: number): { blockerX: number; rusherX: number } {
  const side = look % 2 ? -1 : 1, k = look >> 1, x = HOLD.spots[k % HOLD.spots.length]!;
  return { blockerX: side * x, rusherX: side * (x + HOLD.shades[Math.floor(k / HOLD.spots.length)]!) };
}

/** Two men, where they stand and what the rep is for, each thing drawn on its own: any time from 2 to 4 s (to the quarter), any down, distance and spot. */
export function drawHold(seed: number, sit: Situation | null): RepSpec {
  const u = drawer(seed ^ 0x3c6ef372), whole = (r: Range): number => Math.round(within(u, r));
  const man = (keys: readonly (keyof Ratings)[], b: { heightIn: Range; weightLb: Range }): Man => {
    const ratings: Partial<Ratings> = {};
    for (const k of keys) ratings[k] = whole(HOLD.rating);
    return { ratings, body: { heightIn: whole(b.heightIn), weightLb: whole(b.weightLb) } };
  };
  const pair = { back: man(HOLD.blockerRatings, HOLD.blockerBody), tackler: man(HOLD.rusherRatings, HOLD.rusherBody) };
  const look = Math.min(HOLD_LOOKS - 1, Math.floor(u() * HOLD_LOOKS)), any = Math.round(4 * within(u, { lo: 2, hi: 4 })) / 4;
  return { pair, sit: { ...(sit ?? { ...drawSituation(seed), ask: any }), look } as HoldSit };
}
/** The layer that makes the rep: a passer, one lineman, one rusher. The snap is the play's own; it ends when the time is up. */
function layerOf(seconds: number, look: number, base: GameConfig = DEFAULT_GAME_CONFIG): DeepPartial<LayeredConfig> {
  const at = spotsOf(look);
  return {
    plays: { entries: [...base.plays.entries.filter((p) => p.id !== HOLD.playId), { id: HOLD.playId, label: 'Pass block', type: 'pass', routes: {}, qbSlideId: 'drop', fake: null }] },
    formation: { offenseCount: 2, defenseCount: 1, lineCount: 1, lineSpots: [{ x: at.blockerX, y: 0 }], defenseSpots: [{ x: at.rusherX, y: 0 }], receiverRoles: ['RB'], defensePackageId: 'one_rusher', defensePackages: [{ id: 'one_rusher', label: 'Rusher', counts: { DL: 1, LB: 0, CB: 0, S: 0 } }] },
    // Nobody throws: the passer stands at the end of his drop.
    qb: { policy: 'player' },
    defense: { policy: 'stand' },
    sim: { maxPlayDurationMs: Math.round(seconds * 20) * 50 },
  };
}
const made = new Map<string, ResolvedConfig>();
/** The engine as games play it, one config for each time and line-up. */
export function holdConfig(sit: HoldSit): ResolvedConfig {
  const t = holdS(sit), look = sit.look ?? 0, key = `${t}|${look}`;
  let c = made.get(key);
  if (!c) made.set(key, (c = resolveConfig(DEFAULT_GAME_CONFIG, ...engineLayers(), layerOf(t, look))));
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
