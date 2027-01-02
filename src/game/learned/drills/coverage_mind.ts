/**
 * Receiver v coverage: what each man can do and see (docs/decisions/learned_matchups.md). Every option is a place to run
 * at and how fast; none is worth anything until he has learned. The receiver sees his spot and the clock. The cover man
 * sees the receiver, the field and, once it is thrown, the ball: never the spot or the time. On some reps his job is an area, and he sees where it is. Everything here takes the
 * two men's ids and a `Route`, so a full play can call it too.
 */
import { diskParams, ratingDelta, type PlayState, type ResolvedConfig, type StepInput, type Stone, type Vec } from '../../../../engine/src';
import * as det from '../../../../engine/src/math/det';
import type { DrillOption, Men, Side } from '../drill';
import { epaOf, type Situation } from '../situation';
import { COVERAGE_REP, manOf, type CoverageConfig, type Route } from './coverage_rep';

/** Where a man goes until his next look: a point on the field, a share of his top speed (0 = stops), and whether he settles on it. */
interface Going { x: number; y: number; pace: number; settle: boolean }

/** `deg`: off his straight line to the spot, + toward the cover man's side of that line. */
export interface ReceiverOption extends DrillOption { deg?: number; pace: number }
export const RECEIVER_OPTIONS: readonly ReceiverOption[] = [
  { id: 'stand', words: 'stood there', pace: 0 },
  { id: 'spot', words: 'ran for his spot', deg: 0, pace: 1 },
  { id: 'ease', words: 'eased toward his spot', deg: 0, pace: 0.5 },
  { id: 'bend_away', words: 'bent it away from his man', deg: -35, pace: 1 },
  { id: 'bend_at', words: 'leaned into his man', deg: 35, pace: 1 },
  { id: 'wide_away', words: 'broke away from his man', deg: -80, pace: 1 },
  { id: 'wide_at', words: 'crossed his man’s face', deg: 80, pace: 1 },
  { id: 'back', words: 'turned back', deg: 180, pace: 1 },
];
/** `lead`: seconds ahead of the receiver; `up`, `in`: yards past him, and toward the ball. */
export interface CoverOption extends DrillOption { lead?: number; up?: number; in?: number; bail?: boolean; ball?: boolean; area?: boolean; stand?: boolean }
export const COVER_OPTIONS: readonly CoverOption[] = [
  { id: 'stand', words: 'stood there', stand: true },
  { id: 'attack', words: 'ran at his man', lead: 0, up: 0, in: 0 },
  { id: 'ahead', words: 'ran to where his man was going', lead: 0.5, up: 0, in: 0 },
  { id: 'top', words: 'stayed deep of his man', lead: 0.3, up: 2.5, in: 0 },
  { id: 'under', words: 'played under his man', lead: 0.3, up: -2, in: 0.5 },
  { id: 'inside', words: 'took away the inside', lead: 0.3, up: 0.5, in: 1.8 },
  { id: 'outside', words: 'took away the outside', lead: 0.3, up: 0.5, in: -1.8 },
  { id: 'bail', words: 'backed up', bail: true },
  { id: 'ball', words: 'went to the ball', ball: true },
  { id: 'area', words: 'went to the middle of his area', area: true },
];

const clamp = (v: number): number => (v < -2 ? -2 : v > 2 ? 2 : v);
const DEG = Math.PI / 180;
const FAR = 6;

/** Unit vector to the receiver's spot (upfield when he is on it), and which side of that line the cover man is on. */
function aim(s: PlayState, R: Route, men: Men): { ux: number; uy: number; dist: number; m: 1 | -1 } {
  const r = manOf(s, men.back), d = manOf(s, men.tackler), at = R.at, dx = at.x - r.pos.x, dy = at.y - r.pos.y, dist = Math.sqrt(dx * dx + dy * dy);
  const ux = dist > 0.3 ? dx / dist : 0, uy = dist > 0.3 ? dy / dist : 1;
  return { ux, uy, dist, m: (d.pos.x - r.pos.x) * uy - (d.pos.y - r.pos.y) * ux >= 0 ? 1 : -1 };
}

const AREA = 1 << COVER_OPTIONS.findIndex((o) => o.area), BALL = 1 << COVER_OPTIONS.findIndex((o) => o.ball);
/** The options open to him, one bit each: the ball has to be in the air before he can go to it, and he needs an area to go to that. */
export const coverageOpen = (s: PlayState, R: Route, side: Side): number => (side === 'back' ? (1 << RECEIVER_OPTIONS.length) - 1 : ((1 << COVER_OPTIONS.length) - 1) & ~(s.ball.status === 'inFlight' ? 0 : BALL) & ~(R.area ? 0 : AREA));

/** What an option sends him to do. */
function goingFor(s: PlayState, R: Route, side: Side, option: number, men: Men): Going {
  const r = manOf(s, men.back), d = manOf(s, men.tackler);
  if (side === 'back') {
    const o = RECEIVER_OPTIONS[option]!;
    if (o.deg === undefined) return { ...r.pos, pace: 0, settle: true };
    const a = aim(s, R, men);
    if (o.deg === 0) return { ...R.at, pace: o.pace, settle: true };
    // Turned off the line by `deg`, toward his man's side when +.
    const c = det.cos(o.deg * DEG), n = det.sin(o.deg * DEG) * a.m;
    return { x: r.pos.x + FAR * (a.ux * c + a.uy * n), y: r.pos.y + FAR * (a.uy * c - a.ux * n), pace: o.pace, settle: false };
  }
  const o = COVER_OPTIONS[option]!;
  if (o.stand) return { ...d.pos, pace: 0, settle: true };
  if (o.ball && s.ball.status === 'inFlight') return { ...s.ball.to, pace: 1, settle: true };
  if (o.area && R.area) return { ...R.area, pace: 1, settle: true };
  if (o.bail) return { x: d.pos.x, y: d.pos.y + FAR, pace: 1, settle: false };
  return { x: r.pos.x + r.vel.x * (o.lead ?? 0) - R.side * (o.in ?? 0), y: r.pos.y + r.vel.y * (o.lead ?? 0) + (o.up ?? 0), pace: 1, settle: true };
}

/** The engine's order for it: a direction whose length is the share of his top speed. Settling, he slows in time to stop there. */
export function goOf(man: Stone, to: Going, config: ResolvedConfig): Vec {
  const dx = to.x - man.pos.x, dy = to.y - man.pos.y, dist = Math.sqrt(dx * dx + dy * dy);
  if (to.pace <= 0 || dist < 0.15) return { x: 0, y: 0 };
  const p = diskParams(config, man), pace = to.settle ? Math.min(to.pace, Math.sqrt(2 * p.accel * dist) / p.maxSpeed) : to.pace;
  return { x: (dx / dist) * pace, y: (dy / dist) * pace };
}

/** His choice as the engine's order. */
export function coverageOrder(s: PlayState, config: ResolvedConfig, R: Route, side: Side, option: number, men: Men): StepInput[] {
  const me = manOf(s, men[side]);
  return [{ type: 'mind', id: me.id, go: goOf(me, goingFor(s, R, side, option, men), config) }];
}
/** The option that comes closest to running this way (`go`: a direction, its length the pace). */
export function nearestOption(s: PlayState, config: ResolvedConfig, R: Route, side: Side, go: Vec, men: Men): number {
  if (go.x * go.x + go.y * go.y < 0.04) return 0;
  const me = manOf(s, men[side]), open = coverageOpen(s, R, side), n = (side === 'back' ? RECEIVER_OPTIONS : COVER_OPTIONS).length;
  let best = 0, top = -Infinity;
  for (let i = 1; i < n; i++) {
    if (!(open & (1 << i))) continue;
    const w = goOf(me, goingFor(s, R, side, i, men), config), v = -((w.x - go.x) ** 2 + (w.y - go.y) ** 2);
    if (v > top) { top = v; best = i; }
  }
  return best;
}

const bodyOf = (d: Stone, b: CoverageConfig['receiverBody']): [number, number] => {
  const mid = (r: { lo: number; hi: number }): number => (r.lo + r.hi) / 2, half = (r: { lo: number; hi: number }): number => (r.hi - r.lo) / 2;
  return [((d.body?.heightIn ?? mid(b.heightIn)) - mid(b.heightIn)) / half(b.heightIn), ((d.body?.weightLb ?? mid(b.weightLb)) - mid(b.weightLb)) / half(b.weightLb)];
};
const MEN = COVERAGE_REP.receiverRatings.length + COVERAGE_REP.coverRatings.length + 4;
export const COVERAGE_SEEN = 31 + MEN;

/** What a man sees, as numbers near −1 to 1 (the coach adds his assignment's share). Both men fill the same number of places. */
export function coverageSee(s: PlayState, config: ResolvedConfig, sit: Situation, R: Route, side: Side, men: Men, out: Float32Array, from = 0): void {
  const r = manOf(s, men.back), d = manOf(s, men.tackler), W = config.sport.field.widthYds, since = s.timeMs - (s.snapTimeMs ?? s.timeMs), fly = s.ball.status === 'inFlight' ? s.ball : null;
  let k = from;
  const put = (v: number): void => { out[k++] = clamp(v); };
  put(since / 2000 - 1);
  put(fly ? 1 : 0);
  for (let n = 1; n <= 4; n++) put(sit.down === n ? 1 : 0);
  put((sit.distance - (r.pos.y - s.losY)) / 10);
  put(sit.yardsToGoal / 50 - 1);
  if (side === 'back') {
    // Turned so the spot is straight ahead and his man is on his right.
    const a = aim(s, R, men), left = (R.dueMs - s.timeMs) / 1000, at = R.at;
    const along = (x: number, y: number): number => x * a.ux + y * a.uy, across = (x: number, y: number): number => (x * a.uy - y * a.ux) * a.m;
    const dx = d.pos.x - r.pos.x, dy = d.pos.y - r.pos.y, gap = Math.sqrt(dx * dx + dy * dy);
    put(a.dist / 10 - 1);
    put(a.dist / 2);
    put(left / 1.5 - 1);
    put(left * 2);
    put(a.dist / Math.max(0.1, left) / 8 - 1);
    put(along(r.vel.x, r.vel.y) / 8);
    put(across(r.vel.x, r.vel.y) / 8);
    put(along(dx, dy) / 6);
    put(across(dx, dy) / 6);
    put(gap / 3 - 1);
    put(along(d.vel.x, d.vel.y) / 8);
    put(across(d.vel.x, d.vel.y) / 8);
    put(Math.sqrt((d.pos.x - at.x) ** 2 + (d.pos.y - at.y) ** 2) / 5 - 1);
    put(a.uy);
    put(-a.ux * R.side);
    put((R.side > 0 ? W - r.pos.x : r.pos.x) / 10 - 1);
    put((r.pos.y - s.losY) / 10 - 1);
    put(epaOf(sit, at.y - s.losY) / 2);
    put(epaOf(sit, 0) / 2);
    for (let n = 0; n < 4; n++) put(0);
  } else {
    // Seen with the ball always to the same hand: + is toward it.
    const inn = -R.side, dx = (r.pos.x - d.pos.x) * inn, dy = r.pos.y - d.pos.y;
    put(dx / 5);
    put(dy / 6);
    put(Math.sqrt(dx * dx + dy * dy) / 3 - 1);
    put((r.vel.x * inn) / 8);
    put(r.vel.y / 8);
    put((d.vel.x * inn) / 8);
    put(d.vel.y / 8);
    put(((r.pos.x - r.home.x) * inn) / 8);
    put((r.pos.y - s.losY) / 10 - 1);
    put((R.side > 0 ? W - r.pos.x : r.pos.x) / 10 - 1);
    put(fly ? (fly.to.x - d.pos.x) * inn / 5 : 0);
    put(fly ? (fly.to.y - d.pos.y) / 5 : 0);
    put(fly ? (fly.to.x - r.pos.x) * inn / 5 : 0);
    put(fly ? (fly.to.y - r.pos.y) / 5 : 0);
    put(fly ? (fly.arriveMs - s.timeMs) / 700 : 0);
    put(fly ? Math.sqrt((fly.to.x - d.pos.x) ** 2 + (fly.to.y - d.pos.y) ** 2) / 3 - 1 : 0);
    put(fly ? epaOf(sit, fly.to.y - s.losY) / 2 : 0);
    put(epaOf(sit, r.pos.y - s.losY) / 2);
    put(epaOf(sit, 0) / 2);
    // His area, if guarding one is his job: where its middle is from him, and how far his man is from it.
    put(R.area ? 1 : -1);
    put(R.area ? ((R.area.x - d.pos.x) * inn) / 8 : 0);
    put(R.area ? (R.area.y - d.pos.y) / 8 : 0);
    put(R.area ? Math.sqrt((r.pos.x - R.area.x) ** 2 + (r.pos.y - R.area.y) ** 2) / COVERAGE_REP.guard.radiusYds - 1 : 0);
  }
  for (const x of COVERAGE_REP.receiverRatings) put(ratingDelta(r, x, config.ratings));
  for (const x of COVERAGE_REP.coverRatings) put(ratingDelta(d, x, config.ratings));
  for (const v of [...bodyOf(r, COVERAGE_REP.receiverBody), ...bodyOf(d, COVERAGE_REP.coverBody)]) put(v);
}
