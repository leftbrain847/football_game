/**
 * What the passer and the rusher see and can do (docs/decisions/learned_matchups.md). Same rules as every learned man: a
 * mind starts empty, he sees only what he could see at that moment, and nothing here says when to throw. `see` takes any
 * passer, any man he might throw to and any rusher by id, so the same mind works in a full play: he looks at each man he
 * could throw to, one at a time (`lookAround`).
 */
import { aimAt, armTopSpeed, diskParams, openActs, ratingDelta, type PlayState, type Ratings, type ResolvedConfig, type StepInput, type Stone } from '../../../../engine/src';
import { forward, scratchOf, type Net, type Scratch } from '../net';
import type { Situation } from '../situation';
import { PRESSURE, type PressureConfig } from './lineup';

export type PressureSide = 'passer' | 'rusher';
export const PRESSURE_SIDES: readonly PressureSide[] = ['passer', 'rusher'];

/** What a look is at: who is who, the job, and the clock. In a full play the nearest free (or blocked) rusher and the nearest man to the receiver go in. */
export interface View {
  config: ResolvedConfig; sit: Situation;
  passer: string; target: string; rusher: string | null; cover: string | null;
  /** The rusher is in a block. */
  held: boolean;
  /** The play clock on the passer, ms after the snap; `null`: none he knows of. */
  clockMs: number | null;
  /** How much of his pay is his assignment (0 to 1, the rest EPA); `null`: nobody asked him anything. */
  share: number | null;
}

export interface PasserOption { id: string; words: string; /** Which way he moves: + toward the rusher's side, and upfield. */ go?: { x: number; y: number }; /** How hard he throws: a share of his arm's top. */ throw?: { speed: number; style: 'touch' | 'bullet' }; away?: boolean }
export const PASSER_OPTIONS: readonly PasserOption[] = [
  { id: 'hold', words: 'held it', go: { x: 0, y: 0 } },
  { id: 'slide_away', words: 'slid away from the rush', go: { x: -1, y: 0 } },
  { id: 'slide_at', words: 'slid toward the rush', go: { x: 1, y: 0 } },
  { id: 'step_up', words: 'stepped up', go: { x: -0.35, y: 0.94 } },
  { id: 'back_up', words: 'backed up', go: { x: -0.35, y: -0.94 } },
  { id: 'lob', words: 'lobbed it', throw: { speed: 0.55, style: 'touch' } },
  { id: 'touch', words: 'threw it with touch', throw: { speed: 0.75, style: 'touch' } },
  { id: 'hard', words: 'fired it', throw: { speed: 1, style: 'bullet' } },
  { id: 'away', words: 'threw it away', away: true },
];
export interface RusherOption { id: string; words: string; /** Runs at the passer, `leadS` ahead of him, `shadeYds` to a side (+ the side he came from). */ leadS?: number; shadeYds?: number; dive?: boolean }
export const RUSHER_OPTIONS: readonly RusherOption[] = [
  { id: 'stand', words: 'stood there' },
  { id: 'attack', words: 'went straight at him', leadS: 0, shadeYds: 0 },
  { id: 'lead', words: 'cut him off', leadS: 0.4, shadeYds: 0 },
  { id: 'near_side', words: 'kept to his own side', leadS: 0.15, shadeYds: 1.8 },
  { id: 'far_side', words: 'came round the far side', leadS: 0.15, shadeYds: -1.8 },
  { id: 'dive', words: 'dived', leadS: 0, shadeYds: 0, dive: true },
];
export const pressureOptions = (side: PressureSide): number => (side === 'passer' ? PASSER_OPTIONS.length : RUSHER_OPTIONS.length);
export const pressureWords = (side: PressureSide, o: number): string => (side === 'passer' ? PASSER_OPTIONS : RUSHER_OPTIONS)[o]?.words ?? '';
/** The first option that ends his say in it: from here on he has thrown. */
export const FIRST_THROW = PASSER_OPTIONS.findIndex((o) => o.throw);
const DIVE = RUSHER_OPTIONS.findIndex((o) => o.dive);

/** How the mind panel groups them. */
export const PRESSURE_ROWS: Record<PressureSide, readonly { label: string; of: readonly number[] }[]> = {
  passer: [{ label: 'Hold it', of: [0] }, { label: 'Slide', of: [1, 2] }, { label: 'Step up', of: [3] }, { label: 'Back up', of: [4] }, { label: 'Lob', of: [5] }, { label: 'Touch', of: [6] }, { label: 'Fire it', of: [7] }, { label: 'Throw it away', of: [8] }],
  rusher: [{ label: 'Stand', of: [0] }, { label: 'Attack', of: [1] }, { label: 'Cut him off', of: [2] }, { label: 'Own side', of: [3] }, { label: 'Far side', of: [4] }, { label: 'Dive', of: [5] }],
};

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const man = (s: PlayState, id: string | null): Stone | undefined => (id === null ? undefined : s.disks.find((d) => d.id === id));
const gap = (a: { x: number; y: number }, b: { x: number; y: number }): number => { const x = a.x - b.x, y = a.y - b.y; return Math.sqrt(x * x + y * y); };

/** +1 when the rusher is to the passer's right (with no rusher, the receiver), −1 when he is to his left: both men see everything mirrored by it. */
export const mirrorFor = (s: PlayState, v: View): 1 | -1 => {
  const q = man(s, v.passer)!, o = man(s, v.rusher) ?? man(s, v.target)!;
  return o.pos.x >= q.pos.x ? 1 : -1;
};

const P = PRESSURE;
/** Each man's place in the list of ratings seen; the rusher is never shown the receiver's or the cover man's. */
const RATED: readonly [keyof Pick<View, 'passer' | 'rusher' | 'target' | 'cover'>, readonly (keyof Ratings)[]][] = [['passer', P.passerRatings], ['rusher', P.rusherRatings], ['target', P.receiverRatings], ['cover', P.coverRatings]];
export const PRESSURE_SEEN = 52 + RATED.reduce((n, [, r]) => n + r.length, 0);

/** What he sees, as numbers near −1 to 1. The rusher has his back to the throw: nothing about the receiver, the man on him or the clock. */
export function seePressure(s: PlayState, v: View, side: PressureSide, out: Float32Array, at = 0): void {
  const q = man(s, v.passer)!, t = man(s, v.target)!, r = man(s, v.rusher), c = man(s, v.cover), m = mirrorFor(s, v), C = v.config, W = C.sport.field.widthYds;
  let k = at;
  const put = (x: number): void => { out[k++] = clamp(x, -2, 2); };
  const passing = side === 'passer';
  const since = s.timeMs - (s.snapTimeMs ?? s.timeMs);
  // The rush: where he is, how he is moving, how long until he is there.
  if (r) {
    const dx = (r.pos.x - q.pos.x) * m, dy = r.pos.y - q.pos.y, d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
    const top = diskParams(C, r).maxSpeed, closing = ((q.pos.x - r.pos.x) * (r.vel.x - q.vel.x) + (q.pos.y - r.pos.y) * (r.vel.y - q.vel.y)) / d;
    put(1); put(dx / 4); put(dy / 5); put(d / 4 - 1); put(closing / 6); put((r.vel.x * m) / 6); put(r.vel.y / 6);
    put(Math.max(0, d - 1.8) / top * 2 - 1); put(v.held ? 1 : -1); put(r.stunUntilMs !== null ? Math.max(0, r.stunUntilMs - s.timeMs) / 500 : 0);
  } else for (let i = 0; i < 10; i++) put(i === 0 ? -1 : 0);
  put((q.vel.x * m) / 5); put(q.vel.y / 5); put((s.losY - q.pos.y) / 4 - 1); put(((q.pos.x - s.spotX) * m) / 5);
  put(since / 2000 - 1);
  const left = v.clockMs === null ? null : v.clockMs - since;
  put(passing && left !== null ? 1 : 0); put(passing && left !== null ? left / 1500 - 1 : 0); put(passing && left !== null ? 1 - Math.min(1, left / 500) : 0);
  if (passing) {
    // The man he is looking at: where he is, where he is going, how much of his route is left.
    const line = s.losY + v.sit.distance, path = t.path, w = path ? path.waypoints[path.index] : undefined;
    put(((t.pos.x - q.pos.x) * m) / 15); put((t.pos.y - q.pos.y) / 12 - 1); put((t.vel.x * m) / 8); put(t.vel.y / 8);
    put((t.pos.y - line) / 6); put(t.pos.y >= line ? 1 : -1);
    put(path ? (w ? 1 : -1) : 0); put(path && w ? gap(t.pos, w) / 6 - 1 : -1);
    put(path && w ? (path.index < path.waypoints.length - 1 ? 1 : -1) : 0);
    const next = path?.waypoints[path.index + 1];
    put(w && next ? clamp(((next.x - w.x) * m) / 10, -1, 1) : 0); put(w && next ? clamp((next.y - w.y) / 10, -1, 1) : 0);
    // Where he would meet a ball thrown now with touch, and one fired: how long it takes, how deep, and who is nearer to it.
    const arm = armTopSpeed(q, C);
    for (const o of [PASSER_OPTIONS[6]!, PASSER_OPTIONS[7]!]) {
      const a = aimAt(q, t, s, C, o.throw!.style, undefined, arm * o.throw!.speed), air = (a.ticks * C.sim.tickMs) / 1000, mine = gap(t.pos, a.target);
      put(air - 1); put((a.target.y - line) / 5); put(a.target.y >= line ? 1 : -1); put(mine / 8 - 1);
      const his = c ? gap(c.pos, a.target) : 12;
      put(his / 6 - 1); put((his - (c ? diskParams(C, c).maxSpeed * air : 0)) / 5);
      put(gap(q.pos, a.target) / 20 - 1);
      put(Math.min(a.target.x, W - a.target.x) / 5 - 1);
    }
    // The man on him.
    if (c) { const sep = gap(c.pos, t.pos); put(sep / 3 - 1); put(((c.pos.x - t.pos.x) * m) / 4); put((c.pos.y - t.pos.y) / 4); put((c.vel.x * t.vel.x + c.vel.y * t.vel.y) / 80); put((c.vel.y - t.vel.y) / 6); }
    else { put(2); put(0); put(0); put(0); put(0); }
  } else for (let i = 0; i < 32; i++) put(0);
  // The job.
  for (let d = 2; d <= 4; d++) put(v.sit.down === d ? 1 : 0);
  put(v.sit.distance / 10 - 1); put(v.sit.yardsToGoal / 50 - 1);
  // What he is asked, and how strongly.
  put(v.share === null ? -1 : v.share);
  for (const [who, keys] of RATED) { const d = passing || who === 'passer' || who === 'rusher' ? man(s, v[who]) : undefined; for (const key of keys) put(d ? ratingDelta(d, key, C.ratings) : 0); }
  const wide = (x: number | undefined, b: { lo: number; hi: number }): number => (x === undefined ? 0 : ((x - (b.lo + b.hi) / 2) * 2) / (b.hi - b.lo));
  put(wide(q.body?.heightIn, P.passerBody.heightIn)); put(wide(q.body?.weightLb, P.passerBody.weightLb));
  put(wide(r?.body?.heightIn, P.rusherBody.heightIn)); put(wide(r?.body?.weightLb, P.rusherBody.weightLb));
  if (k - at !== PRESSURE_SEEN) throw new Error(`The passer's sight has ${k - at} numbers, not ${PRESSURE_SEEN}`);
}

/** The options open to him now, one bit each. Nothing once the ball is gone. */
export function pressureOpen(s: PlayState, v: View, side: PressureSide): number {
  if (s.phase !== 'live' || s.ball.status !== 'held' || s.ball.carrierId !== v.passer) return 0;
  if (side === 'rusher') return v.held || !v.rusher ? 1 : 0b011111 | (openActs(s, v.rusher, v.config).includes('tackle') ? 1 << DIVE : 0);
  // He stays behind the line: across it he is a runner, which is another matchup.
  return man(s, v.passer)!.pos.y > s.losY - 1.5 ? 0b111110111 : 0b111111111;
}

/** The option as orders for his man. */
export function pressureOrders(s: PlayState, v: View, side: PressureSide, option: number): StepInput[] {
  const q = man(s, v.passer)!, m = mirrorFor(s, v);
  if (side === 'passer') {
    const o = PASSER_OPTIONS[option]!;
    if (o.away) return [{ type: 'mind', id: q.id, act: { do: 'throwAway' } }];
    if (o.throw) return [{ type: 'mind', id: q.id, act: { do: 'throw', to: v.target, style: o.throw.style, speedYdsPerS: armTopSpeed(q, v.config) * o.throw.speed } }];
    return [{ type: 'mind', id: q.id, go: { x: o.go!.x * m, y: o.go!.y } }];
  }
  const r = man(s, v.rusher);
  if (!r) return [];
  const o = RUSHER_OPTIONS[option]!;
  if (o.leadS === undefined) return [{ type: 'mind', id: r.id, go: { x: 0, y: 0 } }];
  const d = gap(q.pos, r.pos), shade = (o.shadeYds ?? 0) * m * Math.min(1, d / 3);
  const x = q.pos.x + q.vel.x * o.leadS + shade - r.pos.x, y = q.pos.y + q.vel.y * o.leadS - r.pos.y, l = Math.sqrt(x * x + y * y);
  const go = l > 1e-6 ? { x: x / l, y: y / l } : { x: 0, y: -1 };
  return [{ type: 'mind', id: r.id, go, ...(o.dive ? { act: { do: 'tackle' as const } } : {}) }];
}

const spaces = new Map<string, Scratch>();
const space = (n: Net): Scratch => { const k = `${n.hidden}/${n.outputs}`; let s = spaces.get(k); if (!s) spaces.set(k, (s = scratchOf(n))); return s; };
const seen = new Float32Array(PRESSURE_SEEN);
/** What each option is worth to him from here (NaN: not open). */
export function pressureWorth(net: Net, s: PlayState, v: View, side: PressureSide): number[] {
  seePressure(s, v, side, seen);
  const q = forward(net, seen, 0, space(net)), open = pressureOpen(s, v, side);
  return Array.from({ length: pressureOptions(side) }, (_, i) => (open & (1 << i) ? q[i]! : NaN));
}

/**
 * The passer with more than one man to throw to (a full play, 7 on 7): he prices every option looking at each man in turn
 * and takes the best of them all. Keeping the ball is worth what it is worth with the best man still to come. The same
 * answer as the drill when there is one man.
 */
export function lookAround(net: Net, s: PlayState, views: readonly View[]): { option: number; target: string; worth: number[][] } {
  const worth = views.map((v) => pressureWorth(net, s, v, 'passer'));
  let option = 0, at = 0, top = -Infinity;
  worth.forEach((w, i) => w.forEach((x, o) => { if (x > top) { top = x; option = o; at = i; } }));
  return { option, target: views[at]!.target, worth };
}
export const pressureView = (r: { sit: Situation; heldMs: number | null; clockMs: number | null }, config: ResolvedConfig, ids: { passer: string; target: string; rusher: string; cover: string }, s: PlayState, share: number | null, _c: PressureConfig = P): View => ({
  config, sit: r.sit, passer: ids.passer, target: ids.target, rusher: r.heldMs === null ? null : ids.rusher, cover: ids.cover,
  held: r.heldMs !== null && s.timeMs - (s.snapTimeMs ?? s.timeMs) < r.heldMs, clockMs: r.clockMs, share,
});
