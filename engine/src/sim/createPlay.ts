import { lineUpClockPlay } from './clockPlay';
import type { ResolvedConfig } from '../config/game';
import { COVERAGE_TYPES, techniquesOf } from '../config/defense';
import { nextFloat, seedRng } from '../math/rng';
import { ballX, losYFromYardsToGoal, spotBetweenHashes } from './field';
import type { Ratings } from '../config/ratings';
import type { Body } from '../config/body';
import type { Tendencies } from '../config/learning';
import { generateFormation, type FormationSpot } from './formation';
import { snapshot } from './observe';
import type { PlayState, Situation, Stone } from './state';
import { startDrill } from './drill';
import { startReturn } from './next/ki_return';
import { assignCoverage } from '../policies/coverageDefense';
import { lineUpMan, pressOn } from './next/mn_press';
import { markStars } from './next/st_stars';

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
  /**
   * Each player's own record of his AI decisions by player id (config/learning.ts: per decision and option, tries and
   * summed EPA): what has worked for him leans what he picks. Missing: the model alone.
   */
  tendencies?: Record<string, Tendencies>;
}

/** A player at rest on its spot, with nothing selected. */
function makeStone(spot: FormationSpot, setup: PlaySetup): Stone {
  const s = plainStone(spot, setup);
  // A designed line's flags (rare): only then does a stone carry them, so every other play keeps its one shape.
  if (spot.eligible) s.eligible = true;
  if (spot.split) s.split = true;
  return s;
}

function plainStone(spot: Pick<Stone, 'id' | 'side' | 'role' | 'pos'>, setup: PlaySetup): Stone {
  const ratings = setup.ratings?.[spot.id] ?? {};
  const body = setup.bodies?.[spot.id];
  const routeTree = setup.routeTrees?.[spot.id] ?? null;
  const facing = spot.side === 'offense' ? Math.PI / 2 : -Math.PI / 2;
  // Two plain literals (with and without a body), fields in the same order: one fixed shape each, no spread.
  return body
    ? { id: spot.id, side: spot.side, role: spot.role, ratings, body, routeTree, pos: { x: spot.pos.x, y: spot.pos.y }, vel: { x: 0, y: 0 }, facing, home: { x: spot.pos.x, y: spot.pos.y }, routeId: null, motionId: null, path: null, crossedLos: false, block: null, stunUntilMs: null, shedUntilMs: null }
    : { id: spot.id, side: spot.side, role: spot.role, ratings, routeTree, pos: { x: spot.pos.x, y: spot.pos.y }, vel: { x: 0, y: 0 }, facing, home: { x: spot.pos.x, y: spot.pos.y }, routeId: null, motionId: null, path: null, crossedLos: false, block: null, stunUntilMs: null, shedUntilMs: null };
}

/**
 * The formation for this config and spot, worked out once (a resolved config is never mutated, and a league snap
 * creates its play twice: once to put the personnel on the spots, once to run it). Spots are only read (`makeStone` copies them).
 */
function formationOf(config: ResolvedConfig, losY: number, spotX: number): readonly FormationSpot[] {
  let byConfig = formations.get(config);
  if (!byConfig) formations.set(config, (byConfig = new Map()));
  const key = `${losY}|${spotX}`;
  let spots = byConfig.get(key);
  if (!spots) byConfig.set(key, (spots = generateFormation(config, losY, spotX)));
  return spots;
}
const formations = new WeakMap<ResolvedConfig, Map<string, readonly FormationSpot[]>>();

/**
 * Where the 22 stand at tick 0 for this config and setup, and the ball's spot, without building a play (the same spots
 * `createPlay` copies onto its disks; a reader of formations, such as the Film Room's alignment search, needs no more). Pure.
 */
export function presnapSpots(config: ResolvedConfig, setup: PlaySetup): { losY: number; spotX: number; spots: readonly FormationSpot[] } {
  const losY = losYFromYardsToGoal(config.sport, setup.yardsToGoal);
  const spotX = spotBetweenHashes(config.sport, setup.spotX ?? ballX(config.sport));
  return { losY, spotX, spots: formationOf(config, losY, spotX) };
}

/**
 * Where `createPlay` has everyone standing at tick 0 (the men at their spots, the pressers up on theirs), without the
 * rest of the play: for a reader of alignments, such as a staff asking how each call it knows would line up. Pure.
 */
export function linedUp(config: ResolvedConfig, setup: PlaySetup): Pick<PlayState, 'losY' | 'spotX'> & { disks: readonly Pick<Stone, 'id' | 'side' | 'role' | 'pos'>[] } {
  // Something else moves the men, or draws: the play itself.
  if (config.drill.enabled || (config.next.ki.enabled && config.next.ki.returns?.play) || config.defense.disguise.rate > 0) return createPlay(config, setup);
  if (pressOn(config)) {
    // Only a man with a receiver of his own presses: this shell gives some (`assignCoverage`), or the coach did.
    const { shell } = techniquesOf(config, config.defense.coverage);
    if (shell === 'man' || shell === 'cover1' || shell === 'hybrid' || Object.keys(config.defense.duties).length > 0) {
      const s = plainPlay(config, setup);
      return lineUpMan(s, config, assignCoverage(s, snapshot(s), config, config.defense.coverage));
    }
  }
  const { losY, spotX, spots } = presnapSpots(config, setup);
  return { losY, spotX, disks: spots };
}

/** A fresh pre-snap state with players at their formation spots, at rest. */
export function createPlay(config: ResolvedConfig, setup: PlaySetup): PlayState {
  // The kneel and the spike (`sim/clockPlay.ts`): the men lined up, the call on it, and nothing to disguise.
  if (config.clockPlays.call) { const s = lineUpClockPlay(plainPlay(config, setup), config); return { ...s, observed: [snapshot(s)] }; }
  const state = markStars(plainPlay(config, setup), config);
  const t = setup.tendencies && Object.keys(setup.tendencies).length ? setup.tendencies : null;
  const lined = disguise({ ...state, observed: [snapshot(state)], ...(t ? { tendencies: t } : {}), ...(config.formation.mirror ? { mirror: true as const } : {}) }, config);
  // Next gameplay (`next.mn.press`): man defenders who press line up on the line.
  const up = pressOn(config) ? lineUpMan(lined, config, assignCoverage(lined, snapshot(lined), config, lined.defense.look ?? config.defense.coverage)) : lined;
  return startReturn(startDrill(up, config), config);
}

/** The men on their formation spots and nothing decided yet. */
function plainPlay(config: ResolvedConfig, setup: PlaySetup): PlayState {
  const losY = losYFromYardsToGoal(config.sport, setup.yardsToGoal);
  const spotX = spotBetweenHashes(config.sport, setup.spotX ?? ballX(config.sport));
  const disks = formationOf(config, losY, spotX).map((spot) => makeStone(spot, setup));
  const qb = disks.find((d) => d.role === 'QB');
  if (!qb) throw new Error('Formation has no QB');
  return {
    tick: 0,
    timeMs: 0,
    phase: 'presnap',
    rng: seedRng(setup.seed),
    losY,
    spotX,
    situation: { down: setup.down, distance: setup.distance, yardsToGoal: setup.yardsToGoal, ...(setup.tryPoints !== undefined && config.next.du.enabled && config.next.du.ai.enabled ? { tryPoints: setup.tryPoints } : {}) },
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
