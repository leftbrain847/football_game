/**
 * A drill's mind in a whole play (docs/decisions/learned_matchups.md). The mind, its options and its eyes are the
 * drill's own. Only three things change when there are more men about: what the rep is for comes from the play's own
 * assignments, every man takes a mind's orders, and the EPA is the whole play's. One entry a matchup.
 */
import { diskOf, isReceiver, openActs, type PlayState, type ResolvedConfig, type StepInput } from '../../../../engine/src';
import { BACK_OPTIONS, TACKLER_OPTIONS } from '../brain';
import type { CoreJob } from '../core_plays';
import { withStrength, type Drill, type Men, type Sent, type Side } from '../drill';
import { AT_THE_BALL } from '../drills/at_the_ball';
import { COVERAGE } from '../drills/coverage';
import type { CoverageSit } from '../drills/coverage_rep';
import { gapSeen, OKLAHOMA, OKLAHOMA_GAP } from '../drills/oklahoma';
import { PASSER } from '../drills/passer';
import { castOf, openPass, passOrders, seePass } from '../drills/passer_mind';
import { PASS_BLOCK } from '../drills/pass_block';
import { RUN_BLOCK } from '../drills/run_block';
import { MATCHUP } from '../matchup';
import type { MatchupId } from '../record';
import type { Situation } from '../situation';

/** The play as a man's drill needs it: the state, the situation, and everyone's assignment by id (read once, lined up). */
export interface Play { s: PlayState; config: ResolvedConfig; sit: Situation; jobs: Readonly<Record<string, CoreJob>> }

export interface InPlay {
  drill: Drill;
  /** The drill's situation for these two in this play. */
  sit(p: Play, men: Men, side: Side): Situation;
  /** When his job is judged, ms after the snap, if that is before the whistle (a route: when he should be open). */
  due?(p: Play, men: Men): number | null;
  /** A man with more than one thing to look at (a passer: each man he could throw to) prices his options once for each; he takes the best of them all. */
  views?(p: Play, sit: Situation): Situation[];
}

/** An Oklahoma man's inputs (a person's stick and buttons) as orders for a man by his id. */
function asOrders(id: string, sent: readonly Sent[]): StepInput[] {
  let go: { x: number; y: number } | undefined, act: Extract<StepInput, { type: 'mind' }>['act'];
  for (const i of sent) {
    if (i.type === 'pace' && i.share === 0) go = { x: 0, y: 0 };
    else if (i.type === 'steer' || i.type === 'defSteer') go = { x: i.x, y: i.y };
    else if (i.type === 'move') act = { do: 'move', move: i.move, ...(i.dir ? { dir: i.dir } : {}) };
    else if (i.type === 'defAction') act = { do: 'dive' };
  }
  return [{ type: 'mind', id, ...(go ? { go } : {}), ...(act ? { act } : {}) }];
}
const DIVE = 1 << TACKLER_OPTIONS.findIndex((o) => o.dive), MOVES = BACK_OPTIONS.reduce((m, o, i) => (o.move ? m | (1 << i) : m), 0);

/** How far to move the field across so a spot sits in a lane `laneYds` wide: in its middle, or as near a sideline as he really is. */
export const laneShift = (x: number, fieldYds: number, laneYds: number): number => (x < laneYds / 2 ? 0 : fieldYds - x < laneYds / 2 ? laneYds - fieldYds : laneYds / 2 - x);
/** Oklahoma is played in a narrow lane with one tackler: in a play the lane goes with the carrier, and the tackler he is matched with is the one he reads. */
function inLane(s: PlayState, config: ResolvedConfig, men: Men): PlayState {
  const dx = laneShift(diskOf(s.disks, men.back)!.pos.x, config.sport.field.widthYds, MATCHUP.lane.widthYds);
  return { ...s, disks: s.disks.filter((d) => d.id === men.back || d.id === men.tackler).map((d) => ({ ...d, pos: { x: d.pos.x + dx, y: d.pos.y } })) };
}
/** Carrier v tackler with any of 22 men: orders instead of thumbs, and a dive only when this man could make it. */
const tackle: Drill = {
  ...OKLAHOMA_GAP,
  // (The gap is read off the field as it is, not the moved lane.)
  see(s, scene, side, men, out, at) { OKLAHOMA.see(inLane(s, scene.config, men), scene, side, men, out, at); out[at + OKLAHOMA.seen] = side === 'back' ? gapSeen(s, scene.sit, men) : 0; },
  open(s, scene, side, men) {
    const can = openActs(s, men[side], scene.config), mask = OKLAHOMA.open(inLane(s, scene.config, men), scene, side, men);
    if (side === 'tackler') return (mask & ~DIVE) | (can.includes('dive') ? DIVE : 0);
    return can.includes('move') ? mask : mask & ~MOVES;
  },
  inputs: (s, scene, side, option, men) => asOrders(men[side], OKLAHOMA.inputs(inLane(s, scene.config, men), scene, side, option, men)),
};

/** The passer at 7 on 7 and up: the drill's eyes and orders on the man he is looking at, and on whoever is rushing (at 7 on 7 nobody). */
type Looking = Situation & { target: string };
const castFor = (s: PlayState, sit: Situation, men: Men) => castOf(s, men.back, (sit as Looking).target, men.tackler || null);
const passer = (d: Drill): Drill => ({
  ...d,
  see: (s, { config, sit }, side, men, out, at) => seePass(s, config, sit, side, castFor(s, sit, men), out, at),
  open: (s, { config, sit }, side, men) => openPass(s, config, side, castFor(s, sit, men)),
  inputs: (s, { config, sit }, side, option, men) => passOrders(s, config, side, option, castFor(s, sit, men)),
});
const canCatch = (s: PlayState): string[] => s.disks.filter((d) => d.side === 'offense' && isReceiver(d)).map((d) => d.id);

const as = (drill: Drill | null, rest: Omit<InPlay, 'drill'>): InPlay | null => (drill ? { drill: withStrength(drill), ...rest } : null);
const jobOf = (p: Play, id: string, kind: CoreJob['kind']): CoreJob | null => { const j = p.jobs[id]; return j?.kind === kind ? j : null; };

/** The receiver's spot and time, as the coverage drill has them, and the area his cover man guards if the call gives him one. The man covering him isn't told the spot (the drill's own rule). */
function routeSit(p: Play, men: Men): Situation {
  const j = jobOf(p, men.back, 'route'), r = diskOf(p.s.disks, men.back)!, side: 1 | -1 = r.home.x >= p.s.spotX ? 1 : -1;
  const zone = jobOf(p, men.tackler, 'zone')?.spot;
  const at = j?.spot ?? { x: r.home.x, y: p.s.losY + 8 };
  const sit: CoverageSit = { ...p.sit, spot: { across: (r.home.x - at.x) * side, up: at.y - p.s.losY, ms: j?.byMs ?? 2500 }, side, splitYds: Math.round(Math.abs(r.home.x - p.s.spotX)), cushionYds: 6, shadeYds: 0, backYds: 0, drawn: true, ...(zone ? { guard: { across: (r.home.x - zone.x) * side, up: zone.y - p.s.losY } } : {}) };
  return sit;
}

/** Every matchup that can be played by a learned man; `null` until its drill is in. */
export const IN_PLAY: Readonly<Record<MatchupId, InPlay | null>> = {
  run_block: as(RUN_BLOCK, { sit: (p, men) => { const j = jobOf(p, men.back, 'run_block'); return { ...p.sit, ask: (j?.spot?.x ?? p.s.spotX) - p.s.spotX }; } }),
  pass_block: as(PASS_BLOCK, { sit: (p, men) => { const j = jobOf(p, men.back, 'pass_block'); return { ...p.sit, ask: (j?.byMs ?? 3000) / 1000 }; } }),
  coverage: as(COVERAGE, { sit: routeSit, due: (p, men) => jobOf(p, men.back, 'route')?.byMs ?? null }),
  passer: as(PASSER && passer(PASSER), { sit: (p) => ({ ...p.sit, ask: p.config.sim.pocketTimerMs / 1000, target: canCatch(p.s)[0]! }), views: (p, sit) => canCatch(p.s).map((target) => ({ ...sit, target })) }),
  at_ball: as(AT_THE_BALL, { sit: (p) => p.sit }),
  // The gap his play gives him; with the ball for any other reason (a catch), straight ahead of where he got it.
  tackle: as(tackle, { sit: (p, men) => ({ ...p.sit, ask: (jobOf(p, men.back, 'carry')?.spot?.x ?? diskOf(p.s.disks, men.back)!.pos.x) - p.s.spotX }) }),
};
