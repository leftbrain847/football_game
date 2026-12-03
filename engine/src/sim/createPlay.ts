import type { ResolvedConfig } from '../config/game';
import { COVERAGE_TYPES } from '../config/defense';
import { nextFloat, seedRng } from '../math/rng';
import { ballX, losYFromYardsToGoal, spotBetweenHashes } from './field';
import type { Ratings } from '../config/ratings';
import type { Body } from '../config/body';
import { generateFormation } from './formation';
import { snapshot } from './observe';
import type { PlayState, Situation, Stone } from './state';

export interface PlaySetup extends Situation {
  seed: number;
  /** Where the ball is spotted across the field, in yards from the left sideline (clamped between the hashes; default the middle). */
  spotX?: number;
  /** Ratings per player id (`o0`, `d3`…); players not listed are neutral. */
  ratings?: Record<string, Partial<Ratings>>;
  /** Bodies per player id (height, weight); missing = the role's neutral body. */
  bodies?: Record<string, Body>;
  /** Route trees per player id (players not listed can run every route). */
  routeTrees?: Record<string, string[]>;
}

/** A player at rest on its spot, with nothing selected. */
function makeStone(spot: Pick<Stone, 'id' | 'side' | 'role' | 'pos'>, setup: PlaySetup): Stone {
  return {
    id: spot.id,
    side: spot.side,
    role: spot.role,
    ratings: setup.ratings?.[spot.id] ?? {},
    ...(setup.bodies?.[spot.id] ? { body: setup.bodies[spot.id] } : {}),
    routeTree: setup.routeTrees?.[spot.id] ?? null,
    pos: { ...spot.pos },
    vel: { x: 0, y: 0 },
    facing: spot.side === 'offense' ? Math.PI / 2 : -Math.PI / 2,
    home: { ...spot.pos },
    routeId: null,
    motionId: null,
    path: null,
    crossedLos: false,
    block: null,
    stunUntilMs: null,
    shedUntilMs: null,
  };
}

/** A fresh pre-snap state with players at their formation spots, at rest. */
export function createPlay(config: ResolvedConfig, setup: PlaySetup): PlayState {
  const losY = losYFromYardsToGoal(config.sport, setup.yardsToGoal);
  const spotX = spotBetweenHashes(config.sport, setup.spotX ?? ballX(config.sport));
  const disks = generateFormation(config, losY, spotX).map((spot) => makeStone(spot, setup));
  const qb = disks.find((d) => d.role === 'QB');
  if (!qb) throw new Error('Formation has no QB');
  const state: PlayState = {
    tick: 0,
    timeMs: 0,
    phase: 'presnap',
    rng: seedRng(setup.seed),
    losY,
    spotX,
    situation: { down: setup.down, distance: setup.distance, yardsToGoal: setup.yardsToGoal },
    snapTimeMs: null,
    disks,
    ball: { status: 'held', carrierId: qb.id },
    qb: { slideId: null, lastDecisionMs: null, scores: {}, decision: null, windup: null, progression: [], read: 0, readSinceMs: null, pressuredSinceMs: null },
    result: null,
    observed: [],
    defense: { assignments: null, look: null },
    events: [],
    control: { x: 0, y: 0 },
    yac: null,
    line: null,
    human: null,
    call: { type: 'pass' },
    playId: null,
  };
  return disguise({ ...state, observed: [snapshot(state)] }, config);
}

/** Maybe show a different coverage pre-snap (seeded); only draws when disguises are on. */
function disguise(state: PlayState, config: ResolvedConfig): PlayState {
  const rate = config.defense.disguise.rate;
  if (rate <= 0) return state;
  const roll = nextFloat(state.rng);
  if (roll.value >= rate) return { ...state, rng: roll.state };
  const others = COVERAGE_TYPES.filter((c) => c !== config.defense.coverage);
  const pick = nextFloat(roll.state);
  const look = others[Math.floor(pick.value * others.length)] ?? null;
  return { ...state, rng: pick.state, defense: { ...state.defense, look } };
}
