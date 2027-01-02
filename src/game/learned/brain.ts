/**
 * How each man in a learned rep decides (docs/decisions/learned_matchups.md). Ten times a second he looks at where the
 * two of them are, prices every option he has (`net.ts`: EPA from here to the whistle, learned in reps) and takes the
 * best. Nothing here says when to juke. His choice goes to the engine as the same inputs a person's thumbs send, so the
 * physics, the odds and the controls are one for everyone, and a person's reps can teach him.
 */
import { canMove, defenderAction, nextFloat, ratingDelta, threatOf, type MoveKind, type PlayerInput, type PlayState, type ResolvedConfig, type Stone } from '../../../engine/src';
import { SHARE, inputsOf, seeAll, type Men, type Scene, type Side } from './drill';
import { MATCHUP, idsOf } from './matchup';
import { beyondOf, epaOf, LANE_YDS } from './situation';
import { forward, scratchOf, type Net, type Scratch } from './net';

export type { Side } from './drill';

/** Engine ticks between two looks (50 ms each). */
export const LOOK_TICKS = 2;

/** One thing a man can do. Angles and sides are as if the tackler stood to the back's right; they are mirrored when he doesn't. */
export interface BackOption { id: string; /** Stays where he is. */ stand?: boolean; words: string; /** Degrees off straight upfield (+ toward the tackler's side). */ runDeg?: number; move?: MoveKind; /** +1 toward the tackler's side, −1 away. */ dir?: -1 | 1 }
/** Everything his body can do, standing still first: with nothing worth more than anything else, that is what he does. */
export const BACK_OPTIONS: readonly BackOption[] = [
  { id: 'stand', words: 'stood there', stand: true },
  { id: 'wide_away', words: 'bounced it wide, away from him', runDeg: -72 },
  { id: 'bend_away', words: 'bent it away from him', runDeg: -36 },
  { id: 'straight', words: 'ran straight', runDeg: 0 },
  { id: 'bend_at', words: 'ran at him', runDeg: 36 },
  { id: 'wide_at', words: 'cut across his face', runDeg: 72 },
  { id: 'juke_away', words: 'juked away from him', move: 'juke', dir: -1 },
  { id: 'juke_at', words: 'juked across him', move: 'juke', dir: 1 },
  { id: 'spin_away', words: 'spun away from him', move: 'spin', dir: -1 },
  { id: 'spin_at', words: 'spun across him', move: 'spin', dir: 1 },
  { id: 'stiff_arm', words: 'stiff-armed', move: 'stiffArm', dir: 1 },
  { id: 'truck', words: 'trucked', move: 'truck' },
  { id: 'hurdle', words: 'hurdled', move: 'hurdle' },
];

export interface TacklerOption { id: string; words: string; /** Where he runs: at the back, `leadS` seconds ahead of him, `shadeYds` to a side (+ the back's right as mirrored). */ leadS?: number; shadeYds?: number; /** Backs up in front of him. */ give?: boolean; /** Stays where he is. */ stand?: boolean; dive?: boolean }
export const TACKLER_OPTIONS: readonly TacklerOption[] = [
  { id: 'stand', words: 'stood there', stand: true },
  { id: 'attack', words: 'attacked', leadS: 0, shadeYds: 0 },
  { id: 'lead', words: 'cut him off', leadS: 0.45, shadeYds: 0 },
  { id: 'shade_left', words: 'took away his left', leadS: 0.2, shadeYds: -2 },
  { id: 'shade_right', words: 'took away his right', leadS: 0.2, shadeYds: 2 },
  { id: 'give', words: 'gave ground and waited', give: true },
  { id: 'dive', words: 'dived', leadS: 0, shadeYds: 0, dive: true },
];

/** The tackler's dive, as an option. */
export const DIVE = TACKLER_OPTIONS.findIndex((o) => o.dive);
export const optionsOf = (side: Side): number => (side === 'back' ? BACK_OPTIONS.length : TACKLER_OPTIONS.length);
export const wordsOf = (side: Side, option: number): string => (side === 'back' ? BACK_OPTIONS : TACKLER_OPTIONS)[option]?.words ?? '';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const manOf = (s: PlayState, side: Side, men: Men): Stone => { const id = men[side]; return s.disks.find((d) => d.id === id)!; };

/** +1 when the tackler is on the back's right (or dead ahead), −1 when he is on his left: everything is seen mirrored by it. */
export const mirrorOf = (s: PlayState, men: Men = idsOf(s)): 1 | -1 => (manOf(s, 'tackler', men).pos.x >= manOf(s, 'back', men).pos.x ? 1 : -1);

const mid = (r: { lo: number; hi: number }): number => (r.lo + r.hi) / 2;
const half = (r: { lo: number; hi: number }): number => (r.hi - r.lo) / 2;

/** What both men see, as numbers near −1 to 1: where they are, how they move, room, the move under way, and both men's ratings and bodies. */
export const SEEN = 27 + MATCHUP.backRatings.length + MATCHUP.tacklerRatings.length + 4;
export function see(s: PlayState, { config, sit }: Pick<Scene, 'config' | 'sit'>, out: Float32Array, at = 0, men: Men = idsOf(s)): void {
  const b = manOf(s, 'back', men), t = manOf(s, 'tackler', men), m = mirrorOf(s, men), W = MATCHUP.lane.widthYds;
  const dx = (t.pos.x - b.pos.x) * m, dy = t.pos.y - b.pos.y;
  const th = threatOf(s, config), mv = s.moves?.carrierId === b.id ? s.moves : undefined;
  const now = s.timeMs, stun = t.stunUntilMs !== null ? Math.max(0, t.stunUntilMs - now) : 0;
  let k = at;
  const put = (v: number): void => { out[k++] = clamp(v, -2, 2); };
  put(dx / 5);
  put(dy / 8);
  put(Math.sqrt(dx * dx + dy * dy) / 8);
  put((b.vel.x * m) / 8);
  put(b.vel.y / 8);
  put((t.vel.x * m) / 8);
  put(t.vel.y / 8);
  put((m > 0 ? W - b.pos.x : b.pos.x) / 8 - 1);
  put((m > 0 ? b.pos.x : W - b.pos.x) / 8 - 1);
  const gained = b.pos.y - s.losY;
  put((Math.min(sit.yardsToGoal, LANE_YDS) - gained) / 15 - 0.5);
  // The job: how far the line is, which down, how far to score, and what going down right here would be worth.
  put((sit.distance - gained) / 4);
  put((sit.distance - gained) / 12);
  put(beyondOf(sit, gained) > 0 || gained >= sit.distance ? 1 : -1);
  for (let d = 1; d <= 4; d++) put(sit.down === d ? 1 : 0);
  put(sit.yardsToGoal / 50 - 1);
  put(epaOf(sit, gained) / 2);
  put(th && Number.isFinite(th.contactMs) ? 1 - Math.min(1500, th.contactMs) / 750 : -1);
  put(th ? th.headOn : -1);
  put(mv?.active ? 1 : 0);
  put(mv ? Math.max(0, mv.cooldownUntilMs - now) / 600 : 0);
  put(mv ? mv.stamina * 2 - 1 : 1);
  put(stun / 500);
  put(s.yac?.grip ? 1 : 0);
  put((s.yac ? now - s.yac.catchMs : 0) / 4000);
  for (const r of MATCHUP.backRatings) put(ratingDelta(b, r, config.ratings));
  for (const r of MATCHUP.tacklerRatings) put(ratingDelta(t, r, config.ratings));
  const B = MATCHUP.backBody, T = MATCHUP.tacklerBody;
  put(((b.body?.heightIn ?? mid(B.heightIn)) - mid(B.heightIn)) / half(B.heightIn));
  put(((b.body?.weightLb ?? mid(B.weightLb)) - mid(B.weightLb)) / half(B.weightLb));
  put(((t.body?.heightIn ?? mid(T.heightIn)) - mid(T.heightIn)) / half(T.heightIn));
  put(((t.body?.weightLb ?? mid(T.weightLb)) - mid(T.weightLb)) / half(T.weightLb));
}

/** The options open to him now, one bit each: a move only when the engine would start it and a man is there to beat; a dive only in range. */
export function openOptions(s: PlayState, config: ResolvedConfig, side: Side): number {
  if (side === 'tackler') return 0b0111111 | (defenderAction(s, config) === 'tackle' ? 1 << DIVE : 0);
  let mask = 0b111111;
  const th = threatOf(s, config);
  if (th && th.contactMs < 1500) BACK_OPTIONS.forEach((o, i) => { if (o.move && canMove(s, config, o.move)) mask |= 1 << i; });
  return mask;
}

const DEG = Math.PI / 180;

/** The option as inputs. `held`: the run he was on, which a move keeps. */
export function inputsFor(s: PlayState, side: Side, option: number, men: Men = idsOf(s)): PlayerInput[] {
  const m = mirrorOf(s, men);
  if (side === 'back') {
    const o = BACK_OPTIONS[option]!;
    if (o.move) return [{ type: 'move', move: o.move, ...(o.dir ? { dir: (o.dir * m) as -1 | 1 } : {}) }];
    if (o.stand) return [{ type: 'pace', share: 0 }];
    return [{ type: 'pace', share: 1 }, { type: 'steer', x: Math.sin(o.runDeg! * DEG) * m, y: Math.cos(o.runDeg! * DEG) }];
  }
  const o = TACKLER_OPTIONS[option]!;
  if (o.stand) return [{ type: 'defSteer', x: 0, y: 0 }];
  const to = aimOf(s, o, m, men), steer: PlayerInput = { type: 'defSteer', x: to.x, y: to.y };
  return o.dive ? [steer, { type: 'defAction' }] : [steer];
}

/** The way a tackler's option sends him (length 1). */
function aimOf(s: PlayState, o: TacklerOption, m: 1 | -1, men: Men): { x: number; y: number } {
  const b = manOf(s, 'back', men), t = manOf(s, 'tackler', men);
  let x: number, y: number;
  if (o.give) { x = (b.pos.x - t.pos.x) * 0.5; y = 1.5; }
  else {
    x = b.pos.x + b.vel.x * (o.leadS ?? 0) + (o.shadeYds ?? 0) * m - t.pos.x;
    y = b.pos.y + b.vel.y * (o.leadS ?? 0) - t.pos.y;
  }
  const len = Math.sqrt(x * x + y * y);
  return len > 1e-6 ? { x: x / len, y: y / len } : { x: 0, y: -1 };
}

/** The option a person's inputs come closest to: what he did, in the brain's own terms, so his reps can teach. */
export function readPerson(s: PlayState, side: Side, inputs: readonly PlayerInput[], men: Men = idsOf(s)): number {
  const m = mirrorOf(s, men);
  if (side === 'back') {
    const mv = inputs.find((i) => i.type === 'move');
    if (mv?.type === 'move') {
      const ix = BACK_OPTIONS.findIndex((o) => o.move === mv.move && (o.move === 'stiffArm' || !o.dir || !mv.dir || o.dir === mv.dir * m));
      if (ix >= 0) return ix;
    }
    const pace = [...inputs].reverse().find((i) => i.type === 'pace');
    if ((pace?.type === 'pace' ? pace.share : s.pace ?? 1) === 0) return 0;
    const st = [...inputs].reverse().find((i) => i.type === 'steer');
    const c = st?.type === 'steer' ? st : s.control;
    return nearest(BACK_OPTIONS.map((o) => (o.runDeg === undefined ? null : { x: Math.sin(o.runDeg * DEG) * m, y: Math.cos(o.runDeg * DEG) })), c.x === 0 && c.y === 0 ? { x: 0, y: 1 } : c);
  }
  if (inputs.some((i) => i.type === 'defAction')) return DIVE;
  const st = [...inputs].reverse().find((i) => i.type === 'defSteer');
  const c = st?.type === 'defSteer' ? st : s.human?.steer ?? { x: 0, y: 0 };
  if (c.x === 0 && c.y === 0) return 0;
  return nearest(TACKLER_OPTIONS.map((o) => (o.stand || o.dive ? null : aimOf(s, o, m, men))), c);
}

function nearest(ways: readonly ({ x: number; y: number } | null)[], to: { x: number; y: number }): number {
  let best = 0, top = -Infinity;
  ways.forEach((w, i) => { const v = w ? w.x * to.x + w.y * to.y : -Infinity; if (v > top) { top = v; best = i; } });
  return best;
}

export interface ChoiceConfig {
  /** How even two options must be (EPA) before he mixes them: 0 always takes the best. Keeps him from being read. */
  mix: number;
  /** What changing his mind must be worth, EPA: keeps his feet from twitching between near-equal runs. */
  stick: number;
}
export const CHOICE: ChoiceConfig = { mix: 0.03, stick: 0.015 };
/**
 * A job pays 0 to 1 where EPA runs from about -5 to 5, so a man who sees his share (`Drill.strength`) tells his options
 * apart this many times finer when his job alone pays him (1 in 100, not 3), and in between for a share. With one
 * fineness for both, the men held to their jobs played them worst (found by lane R5, 2027-01-02).
 */
export const JOB_FINER = 3;

export interface Look { option: number; /** What each option is worth to him from here, in what his assignment pays (a chance, or EPA); NaN = not open. */ worth: number[] }

const spaces = new Map<string, Scratch>();
const space = (n: Net): Scratch => { const k = `${n.hidden}/${n.outputs}`; let s = spaces.get(k); if (!s) spaces.set(k, (s = scratchOf(n))); return s; };
let seenNow = new Float32Array(SEEN + 1);

/** One look: every open option priced, one taken. `roll` in [0, 1) settles a near tie; `last` is what he was doing. */
export function decide(net: Net, s: PlayState, scene: Scene, side: Side, roll: number, last: number | null, c: ChoiceConfig = CHOICE, men: Men = scene.drill.men(s)): Look {
  const size = inputsOf(scene.drill);
  if (seenNow.length < size) seenNow = new Float32Array(size);
  seeAll(s, scene, side, men, seenNow);
  const q = forward(net, seenNow, 0, space(net)), mask = scene.drill.open(s, scene, side, men), n = net.outputs;
  // No assignment and nothing for EPA: whatever he has learned, nothing here is worth anything to him.
  const off = scene.drill.strength && scene.asks?.[side] === 'none';
  const fine = scene.drill.strength ? 1 + (JOB_FINER - 1) * SHARE[scene.asks?.[side] ?? 'line'] : 1, mix = c.mix / fine, stick = c.stick / fine;
  const worth: number[] = [];
  let top = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = mask & (1 << i) ? (off ? 0 : q[i]!) : NaN;
    worth.push(v);
    const w = v + (i === last ? stick : 0);
    if (w > top) top = w;
  }
  // Nothing is worth more than anything else: he has no reason to move.
  const live = worth.filter((v) => !Number.isNaN(v));
  if (live.every((v) => v === live[0])) return { option: 0, worth };
  // Odds fall with what an option gives up (a plain curve, no exp: the same on every device).
  let sum = 0;
  const odds = worth.map((v, i) => { if (Number.isNaN(v)) return 0; const gap = (top - v - (i === last ? stick : 0)) / Math.max(1e-6, mix), p = gap > 4 ? 0 : 1 / (1 + gap * gap * gap * gap); sum += p; return p; });
  let r = roll * sum;
  let option = worth.findIndex((v) => !Number.isNaN(v));
  for (let i = 0; i < n; i++) { if (odds[i]! <= 0) continue; option = i; r -= odds[i]!; if (r < 0) break; }
  return { option, worth };
}

/** The roll for a look, from the rep's seed, the tick and the man: the same rep replays the same. */
export const rollFor = (seed: number, tick: number, side: Side): number => nextFloat((Math.imul(seed ^ 0x51ed27, 0x9e3779b1) + Math.imul(tick + 1, 0x85ebca6b) + (side === 'back' ? 0 : 0x1b873593)) >>> 0).value;
