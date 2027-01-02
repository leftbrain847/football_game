<<<<<<< HEAD
/**
 * Lane R1: run blocker v defender (docs/decisions/learned_matchups.md). One blocker, one defender, and a back who carries
 * the ball at a gap the blocker knows and the defender doesn't. The back isn't learning: he runs at the gap and then
 * straight up and makes no moves, so what he gains is what the block gave him. What each man can do and see is
 * `run_block_mind.ts`. `back` is the blocker here and `tackler` the defender, as in every drill.
 */
import { EXTRA_RUN_PLAYS, nextFloat, resolveConfig, type DeepPartial, type GameConfig, type LayeredConfig, type PlayState, type Ratings, type ResolvedConfig } from '../../../../engine/src';
import type { Drill, Man, Men, Pair, Sent, Side } from '../drill';
import { engineLayers } from '../layers';
import { laneBase, type Range } from '../matchup';
import { GOALS, LANE_YDS, beyondOf, drawSituation, epaOf, goalSituation, madeIt, situationWords, type Situation } from '../situation';
import { BLOCKER_OPTIONS, BLOCK_BODIES, BLOCK_RATINGS, BLOCK_SEEN, DEFENDER_OPTIONS, blockInputs, blockRead, blockSteer, openBlock, seeBlock, type BlockOption } from './run_block_mind';

export const RUN_BLOCK_SETUP = {
  playId: 'learned_run_block',
  runId: 'directPower',
  rating: { lo: 15, hi: 95 } as Range,
  /** The gap: this far to either side of the blocker (half a line split is the nearest; the far ones are an outside run). */
  gap: { lo: 0.8, hi: 6 } as Range,
  /** The looks a rep is drawn from, every mix of them: the defender over the blocker or shaded to either side, on the line (half the reps) or off it; the back behind the ball or to a side of it. */
  shadesYds: [-1.6, -0.8, 0, 0.8, 1.6],
  depthsYds: [0, 0, 2, 4],
  backXs: [-2, 0, 2],
  backDepthYds: 5,
  /** The passer the engine needs stands out of the way and does nothing. */
  qbSpot: { x: 7, y: 5 },
  /** A rep runs this long at most, and this long without gaining ground, ms. */
  maxRepMs: 7000,
  stallMs: 1800,
};
const C = RUN_BLOCK_SETUP;

/** A look: where the defender and the back start, yards across from the ball, and whose feet each man has (a lineman's or an end's; a lineman's or a linebacker's). */
export interface BlockLook { blockerRole: 'OL' | 'TE'; defenderRole: 'DL' | 'LB'; defenderX: number; depth: number; backX: number }
export const LOOKS: readonly BlockLook[] = (['OL', 'TE'] as const).flatMap((blockerRole) => (['DL', 'LB'] as const).flatMap((defenderRole) => C.shadesYds.flatMap((defenderX) => C.depthsYds.flatMap((depth) => C.backXs.map((backX) => ({ blockerRole, defenderRole, defenderX, depth, backX }))))));
/** The gap is `ask` (yards across from the ball; only the blocker looks at it); the look is an index into `LOOKS`. */
export interface BlockSituation extends Situation { look?: number }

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
/** The gap and the look for a seed, each on its own. */
export function drawSpots(seed: number): { ask: number; look: number } {
  const u = stream(seed ^ 0x5be0cd19);
  const look = Math.floor(u() * LOOKS.length), side = u() < 0.5 ? -1 : 1, far = u();
  // Near gaps more often than far ones, as they are called.
  return { look, ask: side * (C.gap.lo + far * far * (C.gap.hi - C.gap.lo)) };
}

const layer = (base: GameConfig, l: BlockLook): DeepPartial<LayeredConfig> => ({
  run: { plays: [...base.run.plays.filter((p) => p.id !== C.runId), ...EXTRA_RUN_PLAYS.filter((p) => p.id === C.runId)] },
  plays: { entries: [...base.plays.entries.filter((p) => p.id !== C.playId), { id: C.playId, label: 'Run block', type: 'run', runId: C.runId, side: 'strong' }] },
  formation: {
    offenseCount: 3, defenseCount: 1, ...(l.blockerRole === 'OL' ? { lineCount: 1, receiverRoles: ['RB'] } : { lineCount: 0, receiverRoles: ['RB', 'TE'], receiverSpots: [null, { x: 0, y: 0 }] }),
    defensePackageId: C.playId, defensePackages: [{ id: C.playId, label: 'One man', counts: { DL: l.defenderRole === 'DL' ? 1 : 0, LB: l.defenderRole === 'LB' ? 1 : 0, CB: 0, S: 0 } }],
    defenseSpots: [{ x: l.defenderX, y: l.depth }], qbSpot: C.qbSpot, backSpots: [{ x: l.backX, y: C.backDepthYds }],
  },
  qb: { policy: 'player' },
  defense: { policy: 'stand' },
  yac: { maxMs: C.maxRepMs, stallMs: C.stallMs, carrier: { control: 'player' } },
  sim: { maxPlayDurationMs: C.maxRepMs },
  next: { bc: { reach: { sticks: false } } },
});
const made = new Map<number, ResolvedConfig>();
function configOf(sit: BlockSituation): ResolvedConfig {
  const k = sit.look ?? 0;
  let c = made.get(k);
  if (!c) { const base = laneBase(); made.set(k, (c = resolveConfig(base, ...engineLayers(), layer(base, LOOKS[k] ?? LOOKS[0]!)))); }
  return c;
}

const IDS = { blocker: 'o2', defender: 'd0' };
const menOf = (): Men => ({ back: IDS.blocker, tackler: IDS.defender });

/** The back: at the gap, then straight up through it. No reads and no moves. */
export function backRuns(s: PlayState, gapX: number): Sent[] {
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
    sit: (s) => `${situationWords(s).split(' · ')[0]} · gap ${(s.ask ?? 0) < 0 ? 'left' : 'right'}`,
  },
  options: { back: B, tackler: D },
  rows: {
    back: [row(B, 'Stand', 'stand'), row(B, 'At him', 'at_him', 'lead'), row(B, 'Gap side', 'gap_side'), row(B, 'Far side', 'far_side'), row(B, 'Go upfield', 'climb'), row(B, 'Drive back', 'drive'), row(B, 'Drive away', 'drive_away'), row(B, 'Drive across', 'drive_across'), row(B, 'Let go', 'let_go')],
    tackler: [row(D, 'Stand', 'stand'), row(D, 'To the ball', 'ball', 'cut_off', 'slide_ball'), row(D, 'Go round', 'round_ball', 'round_far'), row(D, 'Back off', 'give'), row(D, 'Dive', 'dive'), row(D, 'Work it', 'push_in', 'work_ball', 'work_far'), row(D, 'Shed', 'shed_ball', 'shed_far')],
  },
  goals: GOALS,
  goal: goalSituation,
  draw: (seed, sit) => ({ pair: drawBlockers(seed), sit: { ...(sit ?? drawSituation(seed)), ...drawSpots(seed) } }),
  config: configOf,
  setup: (_config, seed, { pair, sit }) => ({
    down: sit.down, distance: sit.distance, yardsToGoal: Math.min(sit.yardsToGoal, LANE_YDS), seed: seed >>> 0,
    ratings: { [IDS.blocker]: pair.back.ratings, [IDS.defender]: pair.tackler.ratings }, bodies: { [IDS.blocker]: pair.back.body, [IDS.defender]: pair.tackler.body },
  }),
  men: menOf,
  seen: BLOCK_SEEN,
  strength: false,
  see: seeBlock,
  open: openBlock,
  inputs: blockInputs,
  live: (s) => s.phase === 'live' && !!s.yac,
  snap: (_s, men) => [{ type: 'mind', id: men.back }, { type: 'mind', id: men.tackler }],
  extra: (s, scene) => backRuns(s, scene.sit.ask ?? 0),
  read: blockRead,
  pressed: (yours) => yours.some((i) => i.type === 'defAction'),
  mine: blockSteer,
  // Two posts either side of the gap, for whoever knows it: not the defender.
  marks: (s, { sit }, seat) => (seat === 'tackler' ? [] : [-1, 1].map((m) => [-0.5, 2].map((y) => ({ x: s.spotX + (sit.ask ?? 0) + m * 0.7, y: s.losY + y })))),
  job(s, sit, side) {
    const g = backGain(s), ok = madeIt(sit, g.yards) && !g.lost;
    return side === 'back' ? (ok ? 1 : 0) : s.result && !ok ? 1 : 0;
  },
  epa(s, sit) { const g = backGain(s); return epaOf(sit, g.yards, g.lost); },
  tell(s, sit) {
    const { yards, lost } = backGain(s), ok = madeIt(sit, yards) && !lost, beyond = beyondOf(sit, yards), n = Math.round(yards);
    return { made: ok, yards, headline: lost ? 'Fumble!' : ok ? 'The back made it' : 'Stopped short', detail: `${n} yard${Math.abs(n) === 1 ? '' : 's'}${beyond >= 1 ? ` · ${Math.round(beyond)} beyond` : ''}` };
  },
  trained: () => import('../trained/learned_run_block.json'),
};
=======
/** Lane R1: run blocker v defender. Set this to the drill and it is in the lab's list. */
import type { Drill } from '../drill';

export const RUN_BLOCK: Drill | null = null;
>>>>>>> origin/main
