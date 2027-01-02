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
 * An option is somewhere to go and, for some, one thing to do. The places are around where the ball comes down: `along`
 * yards further on its own line (less than 0: nearer the passer). After a catch it is carrier v tackler, another matchup.
 */
export interface CatchOption {
  id: string; words: string; label: string;
  stand?: boolean;
  along?: number;
  /** Gets there as the ball does instead of as fast as he can. */
  timed?: boolean;
  /** Goes at the other man. */
  man?: boolean;
  act?: MindAct;
}
const call = (c: CatchCall): MindAct => ({ do: 'catch', call: c });
export const RECEIVER_OPTIONS: readonly CatchOption[] = [
  { id: 'stand', label: 'Stand', words: 'stood there', stand: true },
  { id: 'ball', label: 'Run to it', words: 'ran to the ball', along: 0 },
  { id: 'timed', label: 'Arrive with it', words: 'got there with the ball', along: 0, timed: true },
  { id: 'under', label: 'Come back', words: 'came back for it', along: -1.2 },
  { id: 'over', label: 'Get past it', words: 'got past it', along: 1.2 },
  { id: 'man', label: 'Into his man', words: 'went into his man', man: true },
  { id: 'high', label: 'Go up for it', words: 'went up for it', along: 0, act: call('high') },
  { id: 'secure', label: 'Two hands', words: 'took it with two hands', along: 0, act: call('secure') },
  { id: 'run', label: 'On the run', words: 'caught it on the run', along: 0, act: call('run') },
];
export const DEFENDER_OPTIONS: readonly CatchOption[] = [
  { id: 'stand', label: 'Stand', words: 'stood there', stand: true },
  { id: 'ball', label: 'Run to it', words: 'ran to the ball', along: 0 },
  { id: 'timed', label: 'Arrive with it', words: 'got there with the ball', along: 0, timed: true },
  { id: 'under', label: 'Cut in front', words: 'cut in front of it', along: -1.2 },
  { id: 'over', label: 'Stay behind', words: 'stayed behind it', along: 1.2 },
  { id: 'man', label: 'Play the man', words: 'played the man', man: true },
  { id: 'pick', label: 'Pick it off', words: 'went for the pick', along: 0, act: { do: 'pick' } },
  { id: 'swat', label: 'Swat it', words: 'knocked at it', along: 0, act: { do: 'swat' } },
];
export const catchOptions = (side: Side): readonly CatchOption[] => (side === 'back' ? RECEIVER_OPTIONS : DEFENDER_OPTIONS);

/** The options open to him now, one bit each: an act only when the engine would do it. */
export function catchOpen(s: PlayState, config: ResolvedConfig, side: Side, men: Men): number {
  const acts = openActs(s, men[side], config);
  return catchOptions(side).reduce((m, o, i) => (!o.act || acts.includes(o.act.do) ? m | (1 << i) : m), 0);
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
  return [{ type: 'mind', id, go, ...(o.act ? { act: o.act } : {}) }];
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const mid = (r: { lo: number; hi: number }): number => (r.lo + r.hi) / 2;
const half = (r: { lo: number; hi: number }): number => (r.hi - r.lo) / 2;

/** How many numbers each man sees. */
export const CATCH_SEEN = 43 + CATCH.receiverRatings.length + CATCH.defenderRatings.length + 4;

/**
 * What both men see, near −1 to 1: where the ball comes down and when, where each of them is from there and how he moves
 * (along the ball's line and across it), whether each can make it, the sideline, the down and the line, and both men's
 * ratings and bodies.
 */
export function catchSee(s: PlayState, config: ResolvedConfig, sit: Situation, men: Men, out: Float32Array, at = 0): void {
  const r = manOf(s, men.back), d = manOf(s, men.tackler), b = s.ball, f = frameOf(s, men), now = s.timeMs, W = config.sport.field.widthYds;
  let k = at;
  const put = (v: number): void => { out[k++] = clamp(v, -2, 2); };
  const along = (x: number, y: number): number => x * f.on.x + y * f.on.y, across = (x: number, y: number): number => (x * f.on.y - y * f.on.x) * f.side;
  const left = b.status === 'inFlight' ? Math.max(0, b.arriveMs - now) / 1000 : 0;
  put(b.status === 'inFlight' && b.tip ? 1 : 0);
  put(left - 1);
  put(clamp(left / 0.3, 0, 2) - 1);
  put(clamp(1 - Math.abs(left - 0.25) / 0.25, -1, 1));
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
    put((top * left - far) / 5);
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
    if (side === 'back') return i.type === 'catchCall' ? [{ type: 'mind', id, act: { do: 'catch', call: i.call } }] : [];
    if (i.type === 'defAction') return [{ type: 'mind', id, act: { do: 'swat' } }];
    return i.type === 'defMove' && (i.move === 'pick' || i.move === 'swat') ? [{ type: 'mind', id, act: { do: i.move } }] : [];
  });
}

/** The option a person's thumbs come closest to: the button he pressed, or the way he is steering. */
export function catchRead(s: PlayState, config: ResolvedConfig, side: Side, yours: readonly PlayerInput[], men: Men): number {
  const O = catchOptions(side), last = <T extends PlayerInput['type']>(t: T): Extract<PlayerInput, { type: T }> | undefined => [...yours].reverse().find((i): i is Extract<PlayerInput, { type: T }> => i.type === t);
  const called = last('catchCall'), pressed = yours.some((i) => i.type === 'defAction'), moved = last('defMove');
  const act = side === 'back' ? (called ? O.findIndex((o) => o.act?.do === 'catch' && o.act.call === called.call) : -1) : O.findIndex((o) => (pressed && o.act?.do === 'swat') || (!!moved && o.act?.do === moved.move));
  if (act >= 0) return act;
  const st = last(side === 'back' ? 'steer' : 'defSteer') ?? s.minds?.[men[side]]?.go ?? { x: 0, y: 0 };
  if (st.x === 0 && st.y === 0) return 0;
  // Standing, and the options with a button of their own, are never read off the stick.
  let best = 0, top = -Infinity;
  O.forEach((o, i) => {
    if (o.stand || o.act || o.timed) return;
    const go = catchInputs(s, config, side, i, men)[0], v = go?.type === 'mind' && go.go ? go.go.x * st.x + go.go.y * st.y : -Infinity;
    if (v > top) { top = v; best = i; }
  });
  return best;
}
