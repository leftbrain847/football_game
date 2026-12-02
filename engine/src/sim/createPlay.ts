import type { ResolvedConfig } from '../config/game';
import { COVERAGE_TYPES } from '../config/defense';
import { nextFloat, seedRng } from '../math/rng';
import { losYFromYardsToGoal } from './field';
import { generateFormation } from './formation';
import { snapshot } from './observe';
import type { PlayState, Situation, Stone } from './state';

export interface PlaySetup extends Situation {
  seed: number;
}

/** A player at rest on its spot, with no traits and nothing selected. */
function makeStone(spot: Pick<Stone, 'id' | 'side' | 'role' | 'pos'>): Stone {
  return {
    id: spot.id,
    side: spot.side,
    role: spot.role,
    traits: {},
    pos: { ...spot.pos },
    vel: { x: 0, y: 0 },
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

/** A fresh pre-snap state with disks at their formation spots, at rest. */
export function createPlay(config: ResolvedConfig, setup: PlaySetup): PlayState {
  const losY = losYFromYardsToGoal(config.sport, setup.yardsToGoal);
  const disks = generateFormation(config, losY).map(makeStone);
  const qb = disks.find((d) => d.role === 'QB');
  if (!qb) throw new Error('Formation has no QB');
  const state: PlayState = {
    tick: 0,
    timeMs: 0,
    phase: 'presnap',
    rng: seedRng(setup.seed),
    losY,
    situation: { down: setup.down, distance: setup.distance, yardsToGoal: setup.yardsToGoal },
    snapTimeMs: null,
    disks,
    ball: { status: 'held', carrierId: qb.id },
    qb: { slideId: null, lastDecisionMs: null, scores: {}, decision: null },
    result: null,
    observed: [],
    defense: { assignments: null, look: null },
    events: [],
    control: { x: 0, y: 0 },
    yac: null,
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
