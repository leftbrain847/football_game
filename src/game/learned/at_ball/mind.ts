/**
 * What each man at the ball can do, and what he sees (docs/decisions/learned_matchups.md, lane R5). Ten times a second,
 * from the moment the ball is in the air. Nothing here says which is right: every option is something his body can do,
 * sent to the engine as the orders any mind sends (`engine/src/sim/minds.ts`), on the engine's own odds.
 */
import { diskParams, openActs, ratingDelta, type CatchCall, type MindAct, type PlayState, type ResolvedConfig, type PlayerInput } from '../../../../engine/src';
import { epaOf, LANE_YDS, type Situation } from '../situation';
import type { Men, Sent, Side } from '../drill';
import { CATCH, len, manOf } from './matchup';

type V = { x: number; y: number };

/**
 * An option is somewhere to go and, for some, one thing to do. While the ball is up the places are around where it comes
 * down: `along` yards further on the ball's own line (less than 0: nearer the passer). After a catch they are runs.
 */
export interface CatchOption {
  id: string; words: string; label: string;
  /** Open while the ball is up, after a catch, or both. */
  when: 'air' | 'carry' | 'any';
  stand?: boolean;
  along?: number;
  /** Gets there as the ball does instead of as fast as he can. */
  timed?: boolean;
  /** Goes at the other man. */
  man?: boolean;
  act?: MindAct;
  /** After the catch: degrees as (across, upfield), across + toward the other man (a runner); or how far ahead of the runner he aims, s (a tackler). */
  run?: V; leadS?: number;
}
const call = (c: CatchCall): MindAct => ({ do: 'catch', call: c });
export const RECEIVER_OPTIONS: readonly CatchOption[] = [
  { id: 'stand', label: 'Stand', words: 'stood there', when: 'any', stand: true },
  { id: 'ball', label: 'Run to it', words: 'ran to the ball', when: 'air', along: 0 },
  { id: 'timed', label: 'Arrive with it', words: 'got there with the ball', when: 'air', along: 0, timed: true },
  { id: 'under', label: 'Come back to it', words: 'came back for it', when: 'air', along: -1.2 },
  { id: 'over', label: 'Get past it', words: 'got past it', when: 'air', along: 1.2 },
  { id: 'man', label: 'Into his man', words: 'went into his man', when: 'air', man: true },
  { id: 'high', label: 'Go up for it', words: 'went up for it', when: 'air', along: 0, act: call('high') },
  { id: 'secure', label: 'Two hands', words: 'took it with two hands', when: 'air', along: 0, act: call('secure') },
  { id: 'run', label: 'Catch on the run', words: 'caught it on the run', when: 'air', along: 0, act: call('run') },
  { id: 'up', label: 'Run upfield', words: 'ran upfield', when: 'carry', run: { x: 0, y: 1 } },
  { id: 'away', label: 'Run away from him', words: 'ran away from him', when: 'carry', run: { x: -0.8, y: 0.6 } },
  { id: 'across', label: 'Cut across him', words: 'cut across him', when: 'carry', run: { x: 0.8, y: 0.6 } },
];
export const DEFENDER_OPTIONS: readonly CatchOption[] = [
  { id: 'stand', label: 'Stand', words: 'stood there', when: 'any', stand: true },
  { id: 'ball', label: 'Run to it', words: 'ran to the ball', when: 'air', along: 0 },
  { id: 'timed', label: 'Arrive with it', words: 'got there with the ball', when: 'air', along: 0, timed: true },
  { id: 'under', label: 'Cut in front', words: 'cut in front of it', when: 'air', along: -1.2 },
  { id: 'over', label: 'Stay behind it', words: 'stayed behind it', when: 'air', along: 1.2 },
  { id: 'man', label: 'Play the man', words: 'played the man', when: 'air', man: true },
  { id: 'pick', label: 'Go for the pick', words: 'went for the pick', when: 'air', along: 0, act: { do: 'pick' } },
  { id: 'swat', label: 'Knock it away', words: 'knocked at it', when: 'air', along: 0, act: { do: 'swat' } },
  { id: 'attack', label: 'Attack him', words: 'attacked', when: 'carry', leadS: 0 },
  { id: 'lead', label: 'Cut him off', words: 'cut him off', when: 'carry', leadS: 0.45 },
  { id: 'dive', label: 'Dive', words: 'dived', when: 'carry', leadS: 0, act: { do: 'tackle' } },
];
export const catchOptions = (side: Side): readonly CatchOption[] => (side === 'back' ? RECEIVER_OPTIONS : DEFENDER_OPTIONS);

const inAir = (s: PlayState): boolean => s.ball.status === 'inFlight';

/** The options open to him now, one bit each: the ball's while it is up, a run or a tackle after a catch, an act only when the engine would do it. Standing always is. */
export function catchOpen(s: PlayState, config: ResolvedConfig, side: Side, men: Men): number {
  const acts = openActs(s, men[side], config), up = inAir(s);
  let mask = 0;
  catchOptions(side).forEach((o, i) => { if ((o.when === 'any' || (o.when === 'air') === up) && (!o.act || acts.includes(o.act.do))) mask |= 1 << i; });
  return mask;
}

/** The ball's line: where it comes down, which way it is flying, and the side the other man is on (+1: to the right of that line from the receiver). Mirrored by it, left and right are one thing to learn. */
interface Frame { spot: V; on: V; side: 1 | -1 }
function frameOf(s: PlayState, men: Men): Frame {
  const r = manOf(s, men.back).pos, d = manOf(s, men.tackler).pos, b = s.ball;
  let spot: V = r, on: V = { x: 0, y: 1 };
  if (b.status === 'inFlight') {
    spot = b.to;
    const x = b.to.x - b.from.x, y = b.to.y - b.from.y, n = len(x, y);
    // A tip goes nowhere in particular: upfield will do.
    if (n > 1e-6 && !b.tip) on = { x: x / n, y: y / n };
  }
  return { spot, on, side: (d.x - r.x) * on.y - (d.y - r.y) * on.x >= 0 ? 1 : -1 };
}

/** An option as orders to the engine. */
export function catchInputs(s: PlayState, config: ResolvedConfig, side: Side, option: number, men: Men): Sent[] {
  const o = catchOptions(side)[option]!, id = men[side], me = manOf(s, id), other = manOf(s, men[side === 'back' ? 'tackler' : 'back']), f = frameOf(s, men);
  let go: V = { x: 0, y: 0 };
  const body = diskParams(config, me);
  // As fast as he can, and able to stop there (or straight through it).
  const toward = (p: V, stop: boolean): void => {
    const x = p.x - me.pos.x, y = p.y - me.pos.y, d = len(x, y);
    if (d < 0.05) return;
    const left = s.ball.status === 'inFlight' ? Math.max(0.05, (s.ball.arriveMs - s.timeMs) / 1000) : 0;
    const share = Math.min(1, o.timed ? d / left / body.maxSpeed : stop ? Math.sqrt(2 * body.accel * d) / body.maxSpeed : 1);
    go = { x: (x / d) * share, y: (y / d) * share };
  };
  if (o.along !== undefined) toward({ x: f.spot.x + f.on.x * o.along, y: f.spot.y + f.on.y * o.along }, true);
  else if (o.man) toward(other.pos, false);
  else if (o.run) go = { x: o.run.x * f.side, y: o.run.y };
  else if (o.leadS !== undefined) toward({ x: other.pos.x + other.vel.x * o.leadS, y: other.pos.y + other.vel.y * o.leadS }, false);
  return [{ type: 'mind', id, go, ...(o.act ? { act: o.act } : {}) }];
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const mid = (r: { lo: number; hi: number }): number => (r.lo + r.hi) / 2;
const half = (r: { lo: number; hi: number }): number => (r.hi - r.lo) / 2;

/** How many numbers each man sees. */
export const CATCH_SEEN = 44 + CATCH.receiverRatings.length + CATCH.defenderRatings.length + 4;

/**
 * What both men see, near −1 to 1: where the ball comes down and when, where each of them is from there and how he moves
 * (along the ball's line and across it), whether each can make it, the sideline, the down and the line, and both men's
 * ratings and bodies. After a catch the same numbers are read from the runner, upfield.
 */
export function catchSee(s: PlayState, config: ResolvedConfig, sit: Situation, men: Men, out: Float32Array, at = 0): void {
  const r = manOf(s, men.back), d = manOf(s, men.tackler), b = s.ball, f = frameOf(s, men), now = s.timeMs, W = config.sport.field.widthYds;
  let k = at;
  const put = (v: number): void => { out[k++] = clamp(v, -2, 2); };
  const along = (x: number, y: number): number => x * f.on.x + y * f.on.y, across = (x: number, y: number): number => (x * f.on.y - y * f.on.x) * f.side;
  const up = b.status === 'inFlight', left = b.status === 'inFlight' ? Math.max(0, b.arriveMs - now) / 1000 : 0;
  put(up ? 1 : -1);
  put(up && b.status === 'inFlight' && b.tip ? 1 : 0);
  put(left - 1);
  put(up ? clamp(left / 0.3, 0, 2) - 1 : -1);
  put(up ? clamp(1 - Math.abs(left - 0.25) / 0.25, -1, 1) : -1);
  const gaps: number[] = [];
  for (const m of [r, d]) {
    const x = m.pos.x - f.spot.x, y = m.pos.y - f.spot.y, far = len(x, y), top = diskParams(config, m).maxSpeed;
    gaps.push(far);
    put(along(x, y) / 4);
    put(across(x, y) / 4);
    put(far / 4 - 1);
    put(clamp(far / 1.5, 0, 2) - 1);
    put(along(m.vel.x, m.vel.y) / 8);
    put(across(m.vel.x, m.vel.y) / 8);
    // Yards to spare (or short) at his own top speed when it gets there.
    put(up ? (top * left - far) / 5 : 0);
  }
  put((gaps[0]! - gaps[1]!) / 3);
  const dx = d.pos.x - r.pos.x, dy = d.pos.y - r.pos.y, apart = len(dx, dy);
  put(along(dx, dy) / 3);
  put(across(dx, dy) / 3);
  put(apart / 3 - 1);
  put(clamp(apart, 0, 2) - 1);
  // The side-to-side room, and the spot on the field: what it would be worth down here.
  const gained = f.spot.y - s.losY;
  // (As far as 8 yards: on a full field the middle looks like the middle of the lane he learned in.)
  const room = (x: number): number => clamp(x, 0, 8) / 4 - 1;
  put(room(Math.min(f.spot.x, W - f.spot.x)));
  put(room(f.side * f.on.y >= 0 ? W - f.spot.x : f.spot.x));
  put((Math.min(sit.yardsToGoal, LANE_YDS) - gained) / 12 - 1);
  put((sit.distance - gained) / 4);
  put(gained >= sit.distance ? 1 : -1);
  for (let n = 1; n <= 4; n++) put(sit.down === n ? 1 : 0);
  put(sit.yardsToGoal / 50 - 1);
  put(epaOf(sit, gained) / 3);
  put(epaOf(sit, 0) / 3);
  put(epaOf(sit, gained, true) / 5);
  // What each has already said he will do with it, and who is on the ground.
  const mine = b.status === 'inFlight' && s.catchCall?.launchMs === b.launchMs ? s.catchCall.call : null;
  for (const c of ['high', 'secure', 'run'] as const) put(mine === c ? 1 : 0);
  const jumped = jumpOf(s, men.tackler);
  put(jumped ? (jumped.how === 'swat' ? 1 : -1) : 0);
  put(jumped ? 1 - Math.min(600, now - jumped.atMs) / 300 : -1);
  put(r.stunUntilMs !== null ? Math.max(0, r.stunUntilMs - now) / 500 : 0);
  put(d.stunUntilMs !== null ? Math.max(0, d.stunUntilMs - now) / 500 : 0);
  for (const x of CATCH.receiverRatings) put(ratingDelta(r, x, config.ratings));
  for (const x of CATCH.defenderRatings) put(ratingDelta(d, x, config.ratings));
  const R = CATCH.receiverBody, D = CATCH.defenderBody;
  put(((r.body?.heightIn ?? mid(R.heightIn)) - mid(R.heightIn)) / half(R.heightIn));
  put(((r.body?.weightLb ?? mid(R.weightLb)) - mid(R.weightLb)) / half(R.weightLb));
  put(((d.body?.heightIn ?? mid(D.heightIn)) - mid(D.heightIn)) / half(D.heightIn));
  put(((d.body?.weightLb ?? mid(D.weightLb)) - mid(D.weightLb)) / half(D.weightLb));
}

/** A defender's jump at the ball in the air, if he has made one. */
function jumpOf(s: PlayState, id: string): { atMs: number; how?: string } | null {
  const b = s.ball;
  if (b.status !== 'inFlight') return null;
  const e = s.minds?.[id]?.hand?.jump;
  return e && e.launchMs === b.launchMs ? e : null;
}

/** A person's thumbs as orders for his man: the stick is where he goes, a button what he does. */
export function catchMine(s: PlayState, side: Side, yours: readonly PlayerInput[], men: Men): Sent[] {
  const id = men[side];
  return yours.flatMap((i): Sent[] => {
    if (i.type === (side === 'back' ? 'steer' : 'defSteer')) return [{ type: 'mind', id, go: { x: i.x, y: i.y } }];
    if (side === 'back') return i.type === 'catchCall' ? [{ type: 'mind', id, act: { do: 'catch', call: i.call } }] : i.type === 'move' ? [i] : [];
    if (i.type === 'defAction') return [{ type: 'mind', id, act: { do: inAir(s) ? 'swat' : 'tackle' } }];
    return i.type === 'defMove' && (i.move === 'pick' || i.move === 'swat') ? [{ type: 'mind', id, act: { do: i.move } }] : [];
  });
}

/** The option a person's thumbs come closest to: the button he pressed, or the way he is steering. */
export function catchRead(s: PlayState, config: ResolvedConfig, side: Side, yours: readonly PlayerInput[], men: Men): number {
  const O = catchOptions(side), last = <T extends PlayerInput['type']>(t: T): Extract<PlayerInput, { type: T }> | undefined => [...yours].reverse().find((i): i is Extract<PlayerInput, { type: T }> => i.type === t);
  const called = last('catchCall'), pressed = yours.some((i) => i.type === 'defAction'), moved = last('defMove');
  const act = side === 'back' ? (called ? O.findIndex((o) => o.act?.do === 'catch' && o.act.call === called.call) : -1) : O.findIndex((o) => (pressed && o.act?.do === (inAir(s) ? 'swat' : 'tackle')) || (!!moved && o.act?.do === moved.move));
  if (act >= 0) return act;
  const st = last(side === 'back' ? 'steer' : 'defSteer') ?? s.minds?.[men[side]]?.go ?? { x: 0, y: 0 };
  if (st.x === 0 && st.y === 0) return 0;
  // Standing, and the options with a button of their own, are never read off the stick.
  let best = 0, top = -Infinity;
  O.forEach((o, i) => {
    if (o.stand || o.act || o.timed || (o.when === 'air') !== inAir(s)) return;
    const go = catchInputs(s, config, side, i, men)[0], v = go?.type === 'mind' && go.go ? go.go.x * st.x + go.go.y * st.y : -Infinity;
    if (v > top) { top = v; best = i; }
  });
  return best;
}
