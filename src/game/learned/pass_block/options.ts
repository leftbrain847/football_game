/**
 * What the blocker and the rusher can do, and what each sees (docs/decisions/learned_matchups.md, lane R2). Nothing here
 * says which is right: every option is something his body can do, sent to the engine as any mind's orders
 * (`engine/src/sim/minds.ts`) on the engine's own odds. Outside and inside are from the ball: a right side rep is a left
 * side rep seen in a mirror.
 */
import { openActs, ratingDelta, rushTiming, type MindAct, type PlayState, type ResolvedConfig, type StepInput, type Stone } from '../../../../engine/src';
import type { Men, Side } from '../drill';
import type { Situation } from '../situation';
import { HOLD, holdS } from './lineup';
import { THROW_EPA, throwEpa } from './pay';

type V = { x: number; y: number };

export interface HoldOption {
  id: string; label: string; words: string;
  /** Open while nobody has hold of him, in the block, or both. */
  when: 'free' | 'block' | 'any';
  stand?: boolean;
  /** Free: a way, in yards across (+ outside) and upfield (+ away from the passer). */
  way?: V;
  /** Free: at a man, or the point between the rusher and the passer. `out`: yards to the outside of it. */
  at?: 'man' | 'passer' | 'between'; out?: number;
  /**
   * In the block: how much he works straight into the other man, and how much round him (+ round the outside).
   * `front`: he slides to whichever side puts him on the line from the rusher to the passer.
   */
  push?: number; round?: number; front?: boolean;
  /** In the block: works at the passer, whoever is in the way. */
  home?: boolean;
  act?: 'shed' | 'dive' | 'sit'; move?: 'swim' | 'rip' | 'bull' | 'spin';
}
const STAND: HoldOption = { id: 'stand', label: 'Stand', words: 'stood there', when: 'any', stand: true };
export const BLOCKER_OPTIONS: readonly HoldOption[] = [
  STAND,
  { id: 'back', label: 'Drop back', words: 'dropped straight back', when: 'free', way: { x: 0, y: -1 } },
  { id: 'kick', label: 'Kick out', words: 'kicked out and back', when: 'free', way: { x: 0.7, y: -0.7 } },
  { id: 'inside', label: 'Step in', words: 'stepped inside', when: 'free', way: { x: -0.7, y: -0.7 } },
  { id: 'between', label: 'In his way', words: 'got between him and the passer', when: 'free', at: 'between' },
  { id: 'attack', label: 'Hit him', words: 'went and hit him', when: 'free', at: 'man' },
  { id: 'drive', label: 'Drive him', words: 'drove him back', when: 'block', push: 1, round: 0 },
  { id: 'front', label: 'Stay in front', words: 'stayed in front of him', when: 'block', push: 0.5, front: true },
  { id: 'slide_out', label: 'Slide out', words: 'slid outside', when: 'block', push: 0.5, round: 0.85 },
  { id: 'slide_in', label: 'Slide in', words: 'slid inside', when: 'block', push: 0.5, round: -0.85 },
  { id: 'sit', label: 'Sit down', words: 'sat down on him', when: 'block', push: 1, round: 0, act: 'sit' },
];
export const RUSHER_OPTIONS: readonly HoldOption[] = [
  STAND,
  { id: 'straight', label: 'Straight', words: 'went straight at the passer', when: 'free', at: 'passer' },
  { id: 'outside', label: 'Go outside', words: 'went round the outside', when: 'free', at: 'man', out: 1.8 },
  { id: 'inside', label: 'Go inside', words: 'went inside him', when: 'free', at: 'man', out: -1.8 },
  { id: 'through', label: 'Into him', words: 'ran into him', when: 'free', at: 'man' },
  { id: 'push', label: 'Push', words: 'pushed at the passer', when: 'block', home: true },
  { id: 'work_out', label: 'Work out', words: 'worked round the outside', when: 'block', push: 0.5, round: 0.85 },
  { id: 'work_in', label: 'Work in', words: 'worked round the inside', when: 'block', push: 0.5, round: -0.85 },
  { id: 'swim_out', label: 'Swim', words: 'swam outside', when: 'block', push: 0.5, round: 0.85, act: 'shed', move: 'swim' },
  { id: 'swim_in', label: 'Swim', words: 'swam inside', when: 'block', push: 0.5, round: -0.85, act: 'shed', move: 'swim' },
  { id: 'rip_out', label: 'Rip', words: 'ripped outside', when: 'block', push: 0.5, round: 0.85, act: 'shed', move: 'rip' },
  { id: 'rip_in', label: 'Rip', words: 'ripped inside', when: 'block', push: 0.5, round: -0.85, act: 'shed', move: 'rip' },
  { id: 'bull', label: 'Bull rush', words: 'bull rushed', when: 'block', home: true, act: 'shed', move: 'bull' },
  { id: 'spin_out', label: 'Spin', words: 'spun outside', when: 'block', push: 0.5, round: 0.85, act: 'shed', move: 'spin' },
  { id: 'spin_in', label: 'Spin', words: 'spun inside', when: 'block', push: 0.5, round: -0.85, act: 'shed', move: 'spin' },
  { id: 'dive', label: 'Dive', words: 'dived at the passer', when: 'free', at: 'passer', act: 'dive' },
];
export const holdOptions = (side: Side): readonly HoldOption[] => (side === 'back' ? BLOCKER_OPTIONS : RUSHER_OPTIONS);

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const dist = (a: V, b: V): number => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
const unit = (x: number, y: number): V => { const n = Math.sqrt(x * x + y * y); return n > 1e-6 ? { x: x / n, y: y / n } : { x: 0, y: -1 }; };
const mid = (r: { lo: number; hi: number }): number => (r.lo + r.hi) / 2;
const half = (r: { lo: number; hi: number }): number => (r.hi - r.lo) / 2;
const secondsIn = (s: PlayState): number => (s.snapTimeMs === null ? 0 : (s.timeMs - s.snapTimeMs) / 1000);

interface Seen { b: Stone; r: Stone; p: Stone; /** +1: outside is to the right. */ m: 1 | -1 }
function lookAt(s: PlayState, men: Men): Seen {
  const of = (ok: (d: Stone) => boolean): Stone => s.disks.find(ok)!, b = of((d) => d.id === men.back);
  return { b, r: of((d) => d.id === men.tackler), p: of((d) => d.role === 'QB'), m: b.home.x >= s.spotX ? 1 : -1 };
}
/** The block he is in, if he is in one. */
const blockOf = (s: PlayState, id: string) => s.line?.engagements.find((e) => e.rusherId === id || e.blockerIds.includes(id));

/** The options open to him now, one bit each: the free ones or the block's, and an act only when the engine would do it. Standing always is. */
export function holdOpen(s: PlayState, config: ResolvedConfig, side: Side, men: Men): number {
  const now = blockOf(s, men[side]) ? 'block' : 'free', acts = openActs(s, men[side], config);
  let mask = 0;
  holdOptions(side).forEach((o, i) => { if ((o.when === 'any' || o.when === now) && (!o.act || acts.includes(o.act))) mask |= 1 << i; });
  return mask;
}

/** An option as orders to the engine. Standing blocks nobody; a blocker doing anything else has his hands ready. */
export function holdInputs(s: PlayState, side: Side, option: number, men: Men): StepInput[] {
  const o = holdOptions(side)[option]!, { b, r, p, m } = lookAt(s, men), me = side === 'back' ? b : r, other = side === 'back' ? r : b;
  let go: V = { x: 0, y: 0 };
  if (o.way) go = { x: o.way.x * m, y: o.way.y };
  else if (o.home) go = unit(p.pos.x - r.pos.x, p.pos.y - r.pos.y);
  else if (o.push !== undefined) {
    // From him into the other man, and round him: round the outside is the same turn for both of them, and never jumps as it goes.
    const u = unit(r.pos.x - b.pos.x, r.pos.y - b.pos.y), out = { x: m * u.y, y: -m * u.x }, into = side === 'back' ? 1 : -1, t = unit(p.pos.x - r.pos.x, p.pos.y - r.pos.y);
    const round = o.front ? clamp(3 * (t.x * out.x + t.y * out.y), -0.85, 0.85) : o.round!;
    go = { x: u.x * into * o.push + out.x * round, y: u.y * into * o.push + out.y * round };
  }
  else if (o.at) {
    const mark = o.at === 'passer' ? p.pos : o.at === 'man' ? { x: other.pos.x + (o.out ?? 0) * m, y: other.pos.y } : spotBetween(r, p);
    const d = dist(mark, me.pos);
    // Eases in over the last half yard, so he stops in the way and doesn't run through it.
    const share = o.at === 'between' ? Math.min(1, d / 0.5) : 1;
    if (d > 0.05) go = { x: ((mark.x - me.pos.x) / d) * share, y: ((mark.y - me.pos.y) / d) * share };
  }
  const act: MindAct | undefined = !o.act ? undefined : o.act === 'shed' ? { do: 'shed', move: o.move!, ...(o.round ? { dir: (Math.sign(o.round) * m) as -1 | 1 } : {}) } : { do: o.act };
  return [{ type: 'mind', id: me.id, go, ...(side === 'back' ? { block: !o.stand } : {}), ...(act ? { act } : {}) }];
}
/** In the rusher's way: on his line to the passer, a step and a half in front of where he will be in a third of a second. */
function spotBetween(r: Stone, p: Stone): V {
  const at = { x: r.pos.x + r.vel.x * 0.33, y: r.pos.y + r.vel.y * 0.33 }, d = dist(at, p.pos), t = d > 1e-6 ? Math.min(d, 1.5) / d : 0;
  return { x: at.x + (p.pos.x - at.x) * t, y: at.y + (p.pos.y - at.y) * t };
}

/** How many numbers each man sees. */
export const HOLD_SEEN = 35 + HOLD.blockerRatings.length + HOLD.rusherRatings.length + 4;
const BEST = THROW_EPA[THROW_EPA.length - 1]![1];

/** What both men see, near −1 to 1: where the two of them are from the passer, how they move, the block, the clock, the down, and both men's ratings and bodies. Only the rusher knows when he is ready for another move. */
export function holdSee(s: PlayState, config: ResolvedConfig, sit: Situation, side: Side, men: Men, out: Float32Array, from = 0): void {
  const { b, r, p, m } = lookAt(s, men), t = secondsIn(s), now = s.timeMs, e = blockOf(s, r.id);
  let k = from;
  const put = (v: number): void => { out[k++] = clamp(v, -2, 2); };
  put(((b.pos.x - p.pos.x) * m) / 4); put((b.pos.y - p.pos.y) / 6);
  put(((r.pos.x - p.pos.x) * m) / 4); put((r.pos.y - p.pos.y) / 6);
  put(((r.pos.x - b.pos.x) * m) / 2); put((r.pos.y - b.pos.y) / 2);
  put(dist(r.pos, p.pos) / 5 - 1); put(dist(b.pos, p.pos) / 5 - 1); put(dist(r.pos, b.pos) / 2 - 1);
  // Is the blocker in his way: squarely in front (1) or behind him (−1), which side of him is open (+ the outside), and how fast he is closing.
  const u = unit(r.pos.x - b.pos.x, r.pos.y - b.pos.y), way = unit(p.pos.x - r.pos.x, p.pos.y - r.pos.y);
  put(-(u.x * way.x + u.y * way.y)); put((way.x * u.y - way.y * u.x) * m); put((r.vel.x * way.x + r.vel.y * way.y) / 5);
  put((b.vel.x * m) / 5); put(b.vel.y / 5); put((r.vel.x * m) / 5); put(r.vel.y / 5);
  put(e ? 1 : -1);
  put(e ? (now - e.sinceMs) / 1500 - 1 : -1);
  put(Math.min(1, Math.max(0, (s.line?.freeUntil[r.id] ?? 0) - now) / 800));
  put(r.stunUntilMs !== null ? Math.max(0, r.stunUntilMs - now) / 500 : 0);
  // How the blocker leans (+ outside), whether he has sat down on a bull, and how many moves he has seen.
  const hand = s.minds?.[r.id]?.hand, rush = e ? hand?.rush : undefined;
  put(rush ? rush.lean * m : 0);
  put(rush && rush.anchorUntilMs > now ? 1 : 0);
  put(Object.values(hand?.rush?.used ?? {}).reduce((a, n) => a + n, 0) / 2 - 1);
  // The rusher's own: how soon he can make another move, and how near now is to the best moment for one.
  put(side === 'tackler' && hand ? Math.max(0, hand.moveReadyMs - now) / 500 : 0);
  put(side === 'tackler' && rush ? rushTiming(rush, now, config) * 2 - 1 : -1);
  put((holdS(sit) - t) / 2 - 1);
  put(t / 2 - 1);
  put(Math.abs(b.home.x - s.spotX) / 1.6 - 1.5);
  for (let d = 1; d <= 4; d++) put(sit.down === d ? 1 : 0);
  put(sit.distance / 10 - 1);
  put(sit.yardsToGoal / 50 - 1);
  // What a throw right now would be worth.
  put(throwEpa(dist(r.pos, p.pos)) / BEST);
  for (const q of HOLD.blockerRatings) put(ratingDelta(b, q, config.ratings));
  for (const q of HOLD.rusherRatings) put(ratingDelta(r, q, config.ratings));
  const B = HOLD.blockerBody, R = HOLD.rusherBody;
  put(((b.body?.heightIn ?? mid(B.heightIn)) - mid(B.heightIn)) / half(B.heightIn));
  put(((b.body?.weightLb ?? mid(B.weightLb)) - mid(B.weightLb)) / half(B.weightLb));
  put(((r.body?.heightIn ?? mid(R.heightIn)) - mid(R.heightIn)) / half(R.heightIn));
  put(((r.body?.weightLb ?? mid(R.weightLb)) - mid(R.weightLb)) / half(R.weightLb));
  if (k - from !== HOLD_SEEN) throw new Error(`sees ${k - from}, not ${HOLD_SEEN}`);
}

/** A person's thumbs on this man as orders any mind could send: the stick is where he goes, a flick is a rush move, the button dives at the passer or rips free. A blocker's button sits him down. */
export function holdThumbs(s: PlayState, side: Side, yours: readonly StepInput[], men: Men): StepInput[] {
  const id = men[side], out: StepInput[] = [], hands = side === 'back' ? { block: true } : {};
  for (const i of yours) {
    if (i.type === 'steer' || i.type === 'defSteer') out.push({ type: 'mind', id, go: { x: i.x, y: i.y }, ...hands });
    else if (i.type === 'defMove' && side === 'tackler' && (i.move === 'swim' || i.move === 'rip' || i.move === 'bull' || i.move === 'spin')) out.push({ type: 'mind', id, act: { do: 'shed', move: i.move, ...(i.dir ? { dir: i.dir } : {}) } });
    else if (i.type === 'defAction') out.push({ type: 'mind', id, act: side === 'back' ? { do: 'sit' } : blockOf(s, id) ? { do: 'shed', move: 'rip' } : { do: 'dive' } });
    else if (i.type !== 'pace' && i.type !== 'move' && i.type !== 'controlDefender') out.push(i);
  }
  return out;
}

/** The option a person's thumbs come closest to: what he did in the mind's own terms, so his reps can teach. */
export function holdRead(s: PlayState, side: Side, yours: readonly StepInput[], men: Men): number {
  const O = holdOptions(side), { m } = lookAt(s, men), block = !!blockOf(s, men[side]), last = [...yours].reverse();
  const act = last.find((i) => (i.type === 'defMove' && side === 'tackler') || i.type === 'defAction');
  if (act) {
    const move = act.type === 'defMove' ? act.move : 'rip', dir = act.type === 'defMove' && act.dir ? act.dir * m : 1;
    const ix = side === 'back' ? (block ? O.findIndex((o) => o.act === 'sit') : -1) : block ? O.findIndex((o) => o.move === move && (!o.round || Math.sign(o.round) === dir)) : O.findIndex((o) => o.act === 'dive');
    if (ix >= 0) return ix;
  }
  const st = last.find((i) => i.type === 'steer' || i.type === 'defSteer'), c = st && (st.type === 'steer' || st.type === 'defSteer') ? st : s.minds?.[men[side]]?.go ?? { x: 0, y: 0 };
  if (c.x === 0 && c.y === 0) return 0;
  let best = 0, top = -Infinity;
  O.forEach((o, i) => {
    if (o.when !== (block ? 'block' : 'free') || o.act) return;
    const way = holdInputs(s, side, i, men)[0], go = way?.type === 'mind' ? way.go : undefined, v = go ? go.x * c.x + go.y * c.y : -Infinity;
    if (v > top) { top = v; best = i; }
  });
  return best;
}
