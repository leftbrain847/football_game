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
import { OKLAHOMA } from '../drills/oklahoma';
import { PASSER } from '../drills/passer';
import { castOf, openPass, passOrders, seePass } from '../drills/passer_mind';
import { PASS_BLOCK } from '../drills/pass_block';
import { RUN_BLOCK } from '../drills/run_block';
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
    else if (i.type === 'defAction') act = { do: 'tackle' };
  }
  return [{ type: 'mind', id, ...(go ? { go } : {}), ...(act ? { act } : {}) }];
}
const DIVE = 1 << TACKLER_OPTIONS.findIndex((o) => o.dive), MOVES = BACK_OPTIONS.reduce((m, o, i) => (o.move ? m | (1 << i) : m), 0);

/** Carrier v tackler with any of 22 men: orders instead of thumbs, and a dive only when this man could make it. */
const tackle: Drill = {
  ...OKLAHOMA,
  open(s, scene, side, men) {
    const can = openActs(s, men[side], scene.config);
    if (side === 'tackler') return (OKLAHOMA.open(s, scene, side, men) & ~DIVE) | (can.includes('tackle') ? DIVE : 0);
    const mask = OKLAHOMA.open(s, scene, side, men);
    return can.includes('move') ? mask : mask & ~MOVES;
  },
  inputs: (s, scene, side, option, men) => asOrders(men[side], OKLAHOMA.inputs(s, scene, side, option, men)),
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
const jobOf = <K extends CoreJob['kind']>(p: Play, id: string, kind: K): Extract<CoreJob, { kind: K }> | null => { const j = p.jobs[id]; return j?.kind === kind ? (j as Extract<CoreJob, { kind: K }>) : null; };

/** The receiver's spot and time, as the coverage drill has them. The man covering him isn't told (the drill's own rule). */
function routeSit(p: Play, men: Men): Situation {
  const j = jobOf(p, men.back, 'route'), r = diskOf(p.s.disks, men.back)!, side: 1 | -1 = r.home.x >= p.s.spotX ? 1 : -1;
  const at = j ? j.spot : { x: r.home.x, y: p.s.losY + 8 };
  const sit: CoverageSit = { ...p.sit, spot: { across: (r.home.x - at.x) * side, up: at.y - p.s.losY, ms: j?.byMs ?? 2500 }, side, splitYds: Math.round(Math.abs(r.home.x - p.s.spotX)), cushionYds: 6 };
  return sit;
}

/** Every matchup that can be played by a learned man; `null` until its drill is in. */
export const IN_PLAY: Readonly<Record<MatchupId, InPlay | null>> = {
  run_block: as(RUN_BLOCK, { sit: (p, men) => { const j = jobOf(p, men.back, 'open_gap'); return { ...p.sit, ask: (j?.gapX ?? p.s.spotX) - p.s.spotX }; } }),
  pass_block: as(PASS_BLOCK, { sit: (p, men) => { const j = jobOf(p, men.back, 'protect'); return { ...p.sit, ask: (j?.untilMs ?? 3000) / 1000 }; } }),
  coverage: as(COVERAGE, { sit: routeSit, due: (p, men) => jobOf(p, men.back, 'route')?.byMs ?? null }),
  passer: as(PASSER && passer(PASSER), { sit: (p) => ({ ...p.sit, ask: p.config.sim.pocketTimerMs / 1000, target: canCatch(p.s)[0]! }), views: (p, sit) => canCatch(p.s).map((target) => ({ ...sit, target })) }),
  at_ball: as(AT_THE_BALL, { sit: (p) => p.sit }),
  tackle: as(tackle, { sit: (p) => p.sit }),
};
