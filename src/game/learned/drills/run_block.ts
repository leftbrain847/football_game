/**
 * Lane R1: run blocker v defender (docs/decisions/learned_matchups.md). One blocker, one defender, and a back who carries
 * the ball at a gap the blocker knows and the defender doesn't. The back isn't learning: he runs at the gap and then
 * straight up and makes no moves, so what he gains is what the block gave him. What each man can do and see is
 * `run_block_mind.ts`. `back` is the blocker here and `tackler` the defender, as in every drill.
 */
import { EXTRA_RUN_PLAYS, applyPresnapInputs, createPlay, nextFloat, resolveConfig, type DeepPartial, type GameConfig, type LayeredConfig, type PlayState, type Ratings, type ResolvedConfig, type StepInput, type Stone } from '../../../../engine/src';
import type { Drill, Man, Men, Pair, Side } from '../drill';
import { engineLayers } from '../layers';
import { laneBase, type Range } from '../matchup';
import { GOALS, LANE_YDS, beyondOf, drawSituation, epaOf, goalSituation, madeIt, situationWords } from '../situation';
import { BLOCKER_OPTIONS, BLOCK_BODIES, BLOCK_RATINGS, BLOCK_SEEN, DEFENDER_OPTIONS, blockInputs, blockRead, blockSteer, openBlock, seeBlock, type BlockOption } from './run_block_mind';

export const RUN_BLOCK_SETUP = {
  playId: 'learned_run_block',
  runId: 'directPower',
  rating: { lo: 15, hi: 95 } as Range,
  /** The gap: this far to either side of the blocker (half a line split is the nearest). */
  gap: { lo: 0.8, hi: 3.5 } as Range,
  /** The defender: over the blocker or shaded, up to this far to either side; half of them on the line, the rest up to this deep. */
  shadeYds: 1.6,
  depthYds: 5,
  /** The back starts this far behind the line, and up to this far to either side of the ball. */
  backDepthYds: 5,
  backOffYds: 2.5,
  /** The passer the engine needs stands out of the way and does nothing. */
  qbSpot: { x: 7, y: 5 },
  /** A rep runs this long at most, and this long without gaining ground, ms. */
  maxRepMs: 7000,
  stallMs: 1800,
};
const C = RUN_BLOCK_SETUP;

/** Where everyone is this rep, yards across from the ball, and whose feet each man has: a lineman's or an end's, a lineman's or a linebacker's. */
export interface BlockSpots { blockerRole: 'OL' | 'TE'; defenderRole: 'DL' | 'LB'; defenderX: number; defenderDepth: number; gapX: number; backX: number }

const stream = (seed: number): (() => number) => { let r = seed >>> 0; const u = (): number => { const x = nextFloat(r); r = x.state; return x.value; }; u(); return u; };

/** Two men for a seed: every rating and both body measures drawn on their own. */
export function drawBlockers(seed: number): Pair {
  const u = stream(seed ^ 0x1f83d9ab), whole = (r: Range): number => Math.round(r.lo + u() * (r.hi - r.lo));
  const man = (side: Side): Man => {
    const ratings: Partial<Ratings> = {};
    for (const k of BLOCK_RATINGS[side]) ratings[k] = whole(C.rating);
    return { ratings, body: { heightIn: whole(BLOCK_BODIES[side].heightIn), weightLb: whole(BLOCK_BODIES[side].weightLb) } };
  };
  return { back: man('back'), tackler: man('tackler') };
}
/** Where they stand for a seed, each thing drawn on its own. */
export function drawSpots(seed: number): BlockSpots {
  const u = stream(seed ^ 0x5be0cd19);
  const blockerRole = u() < 0.5 ? 'OL' as const : 'TE' as const, defenderRole = u() < 0.5 ? 'DL' as const : 'LB' as const;
  const defenderX = (2 * u() - 1) * C.shadeYds, off = u(), defenderDepth = off < 0.5 ? 0 : (2 * off - 1) * C.depthYds;
  const gapX = (u() < 0.5 ? -1 : 1) * (C.gap.lo + u() * (C.gap.hi - C.gap.lo)), backX = (2 * u() - 1) * C.backOffYds;
  return { blockerRole, defenderRole, defenderX, defenderDepth, gapX, backX };
}

const layer = (base: GameConfig): DeepPartial<LayeredConfig> => ({
  run: { plays: [...base.run.plays.filter((p) => p.id !== C.runId), ...EXTRA_RUN_PLAYS.filter((p) => p.id === C.runId)] },
  plays: { entries: [...base.plays.entries.filter((p) => p.id !== C.playId), { id: C.playId, label: 'Run block', type: 'run', runId: C.runId, side: 'strong' }] },
  formation: {
    offenseCount: 3, defenseCount: 1, lineCount: 1, receiverRoles: ['RB'],
    defensePackageId: C.playId, defensePackages: [{ id: C.playId, label: 'One man', counts: { DL: 1, LB: 0, CB: 0, S: 0 } }],
    qbSpot: C.qbSpot, backSpots: [{ x: 0, y: C.backDepthYds }],
  },
  qb: { policy: 'player' },
  defense: { policy: 'stand' },
  yac: { maxMs: C.maxRepMs, stallMs: C.stallMs, carrier: { control: 'player' } },
  sim: { maxPlayDurationMs: C.maxRepMs },
  next: { bc: { reach: { sticks: false } } },
});
let made: ResolvedConfig | null = null;
const configOf = (): ResolvedConfig => { if (!made) { const base = laneBase(); made = resolveConfig(base, ...engineLayers(), layer(base)); } return made; };

const IDS = { blocker: 'o2', defender: 'd0' };
const menOf = (): Men => ({ back: IDS.blocker, tackler: IDS.defender });

/** Lined up with the play called: the seed says where (`drawSpots`). */
function lineUp(config: ResolvedConfig, setup: Parameters<typeof createPlay>[1]): PlayState {
  const at = drawSpots(setup.seed), s = applyPresnapInputs(createPlay(config, setup), [{ type: 'callPlay', playId: C.playId }], config).state;
  const put = (d: Stone): Stone => {
    if (d.id === IDS.blocker) return stand({ ...d, role: at.blockerRole }, s.spotX, d.pos.y);
    if (d.id === IDS.defender) return stand({ ...d, role: at.defenderRole }, s.spotX + at.defenderX, Math.max(d.pos.y, s.losY + at.defenderDepth));
    return d.role === 'RB' ? stand(d, s.spotX + at.backX, d.pos.y) : d;
  };
  return { ...s, disks: s.disks.map(put) };
}
const stand = (d: Stone, x: number, y: number): Stone => ({ ...d, pos: { x, y }, home: { x, y } });

/** The back: at the gap, then straight up through it. No reads and no moves. */
export function backRuns(s: PlayState, gapX: number): StepInput[] {
  const b = s.disks.find((d) => d.role === 'RB')!, short = s.losY - b.pos.y, dx = s.spotX + gapX - b.pos.x;
  const x = short > 0.5 ? dx : dx * 0.6, y = short > 0.5 ? short + 0.5 : 2, len = Math.sqrt(x * x + y * y);
  return [{ type: 'pace', share: 1 }, { type: 'steer', x: x / len, y: y / len }];
}

/** Yards the back has past the line (the whistle's spot once it is over), and whether the offense lost the ball. */
export function backGain(s: PlayState): { yards: number; lost: boolean } {
  const b = s.disks.find((d) => d.role === 'RB')!;
  if (!s.result) return { yards: b.pos.y - s.losY, lost: false };
  return { yards: s.result.reason === 'touchdown' ? Math.max(s.result.yards, Math.round(b.pos.y - s.losY)) : s.result.yards, lost: s.events.some((e) => e.type === 'fumble' && e.recoveredById !== e.carrierId) };
}

const row = (all: readonly BlockOption[], label: string, ...ids: string[]): { label: string; of: number[] } => ({ label, of: ids.map((id) => all.findIndex((o) => o.id === id)) });
const B = BLOCKER_OPTIONS, D = DEFENDER_OPTIONS;

export const RUN_BLOCK: Drill | null = {
  id: 'learned_run_block',
  playId: C.playId,
  words: {
    title: 'Learned run block',
    tile: 'Run blocker v defender',
    man: { back: 'Blocker', tackler: 'Defender' },
    job: { back: 'Open the gap', tackler: 'Get to the ball' },
    chance: { back: 'Chance the back makes it if he…', tackler: 'Chance he gets him in time if he…' },
    seat: { back: 'Block', tackler: 'Defend' },
    hint: { back: 'Steer into him · steer to drive him', tackler: 'Steer · the button sheds, then dives' },
    goal: 'Yards the back needs',
    tally: (m, of) => `back made it ${m} of ${of}`,
    curve: 'Back made it',
    who: { back: 'blocker', tackler: 'defender' },
    sit: (s) => `${situationWords(s)} · gap to the ${(s.ask ?? 0) < 0 ? 'left' : 'right'}`,
  },
  options: { back: B, tackler: D },
  rows: {
    back: [row(B, 'Stand', 'stand'), row(B, 'Go at him', 'at_him', 'lead'), row(B, 'Gap side of him', 'gap_side'), row(B, 'Far side of him', 'far_side'), row(B, 'Run past him', 'climb'), row(B, 'Drive him back', 'drive'), row(B, 'Drive him off the gap', 'drive_away'), row(B, 'Drive him across it', 'drive_across'), row(B, 'Let him go', 'let_go')],
    tackler: [row(D, 'Stand', 'stand'), row(D, 'Go for the ball', 'ball', 'cut_off', 'slide_ball'), row(D, 'Round the blocker', 'round_ball', 'round_far'), row(D, 'Back off', 'give'), row(D, 'Dive', 'dive'), row(D, 'Work the block', 'push_in', 'work_ball', 'work_far'), row(D, 'Throw him off', 'shed_ball', 'shed_far')],
  },
  goals: GOALS,
  goal: goalSituation,
  // The gap is part of what the rep is for: it rides in the situation, and only the blocker looks at it.
  draw: (seed, sit) => ({ pair: drawBlockers(seed), sit: { ...(sit ?? drawSituation(seed)), ask: drawSpots(seed).gapX } }),
  config: configOf,
  setup: (_config, seed, { pair, sit }) => ({
    down: sit.down, distance: sit.distance, yardsToGoal: Math.min(sit.yardsToGoal, LANE_YDS), seed: seed >>> 0,
    ratings: { [IDS.blocker]: pair.back.ratings, [IDS.defender]: pair.tackler.ratings }, bodies: { [IDS.blocker]: pair.back.body, [IDS.defender]: pair.tackler.body },
  }),
  lineUp,
  men: menOf,
  seen: BLOCK_SEEN,
  strength: false,
  see: seeBlock,
  open: openBlock,
  inputs: blockInputs,
  live: (s) => s.phase === 'live' && !!s.yac,
  start: (_s, men) => [{ type: 'mind', id: men.back }, { type: 'mind', id: men.tackler }],
  extra: (s, scene) => backRuns(s, scene.sit.ask ?? 0),
  read: blockRead,
  pressed: (yours) => yours.some((i) => i.type === 'defAction'),
  mine: blockSteer,
  job(s, sit, side) {
    const g = backGain(s), ok = madeIt(sit, g.yards) && !g.lost;
    return side === 'back' ? (ok ? 1 : 0) : s.result && !ok ? 1 : 0;
  },
  epa(s, sit) { const g = backGain(s); return epaOf(sit, g.yards, g.lost); },
  tell(s, sit) {
    const { yards, lost } = backGain(s), ok = madeIt(sit, yards) && !lost, beyond = beyondOf(sit, yards), n = Math.round(yards);
    return { made: ok, yards, headline: lost ? 'Fumble!' : ok ? 'The back made it' : 'Stopped short', detail: `${n} yard${Math.abs(n) === 1 ? '' : 's'}${beyond >= 1 ? ` · ${Math.round(beyond)} beyond` : ''}` };
  },
};
