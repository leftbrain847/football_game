/**
 * A loose ball (`next.bl`, docs/decisions/next_gameplay.md): a fumble comes out, hops and rolls as an oval ball does, and
 * the men near it dive, scoop or fall on it. Pure and seeded. Whether a tackle jars it loose is still `yac.fumbles`; the
 * play still ends when somebody has it and is still spotted where the tackle was (`tackled`). Each hop or wobble of a
 * roll is one straight flight of `ball` (`inFlight`), so everything that follows a ball in the air follows it.
 */
import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { nextFloat } from '../../math/rng';
import { distance, type Vec } from '../../math/vec';
import { sizeOf } from '../collide';
import { diskParams } from '../diskParams';
import { endPlay } from '../endPlay';
import { fieldLength } from '../field';
import { ratingDelta } from '../ratings';
import { compareIds, type LooseBall, type LooseRecovery, type PlayState, type Stone } from '../state';
import type { SteerCommand } from '../steering';
import { weatherDid } from './wx_weather';

const RAD = Math.PI / 180;

/** Seeded floats off the play's own stream; `rng` is where it stands. */
function rolls(start: number): { next: () => number; between: (lo: number, hi: number) => number; readonly rng: number } {
  let rng = start;
  const next = (): number => {
    const d = nextFloat(rng);
    rng = d.state;
    return d.value;
  };
  return { next, between: (lo, hi) => lo + (hi - lo) * next(), get rng() { return rng; } };
}

const turned = (v: Vec, rad: number): Vec => {
  const c = det.cos(rad), s = det.sin(rad);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
};

/** The ball now: straight along its leg. */
function looseAt(state: PlayState): Vec {
  const b = state.ball;
  if (b.status !== 'inFlight') return b.status === 'dead' ? b.pos : { x: state.spotX, y: state.losY };
  const t = Math.min(1, Math.max(0, (state.timeMs - b.launchMs) / (b.arriveMs - b.launchMs)));
  return { x: b.from.x + (b.to.x - b.from.x) * t, y: b.from.y + (b.to.y - b.from.y) * t };
}

/** How high the loose ball is now, yards (0 on the ground). */
export function looseHeight(state: PlayState, config: ResolvedConfig): number {
  const l = state.loose, b = state.ball;
  if (!l || l.recovery || b.status !== 'inFlight' || l.rolling) return 0;
  const t = Math.max(0, (state.timeMs - b.launchMs) / 1000);
  return Math.max(0, l.fromYds + l.upYps * t - (config.next.bl.bounce.gravityYdsPerS2 * t * t) / 2);
}

/** Send it on its next leg from `at`: a hop until it lands, or one wobble of a roll. */
function send(state: PlayState, loose: LooseBall, at: Vec, vel: Vec, fromYds: number, upYps: number, rolling: boolean, config: ResolvedConfig): PlayState {
  const B = config.next.bl.bounce, R = config.next.bl.roll, tick = config.sim.tickMs;
  const airMs = rolling ? R.legMs : (1000 * (upYps + Math.sqrt(upYps * upYps + 2 * B.gravityYdsPerS2 * fromYds))) / B.gravityYdsPerS2;
  const ms = Math.max(1, Math.round(airMs / tick)) * tick;
  const s = ms / 1000;
  return {
    ...state,
    loose: { ...loose, vel, fromYds, upYps, rolling },
    ball: { status: 'inFlight', from: at, to: { x: at.x + vel.x * s, y: at.y + vel.y * s }, targetId: loose.carrierId, style: config.qb.defaultThrowStyle, lateral: null, launchMs: state.timeMs, arriveMs: state.timeMs + ms },
  };
}

/** The leg is over: up again (never true), or rolling to a stop. */
function bounce(state: PlayState, loose: LooseBall, at: Vec, config: ResolvedConfig): PlayState {
  const B = config.next.bl.bounce, R = config.next.bl.roll;
  const r = rolls(state.rng);
  const speed = det.hypot(loose.vel.x, loose.vel.y);
  if (!loose.rolling) {
    const impact = Math.sqrt(loose.upYps * loose.upYps + 2 * B.gravityYdsPerS2 * loose.fromYds);
    const up = impact * B.restitution * r.between(B.minLively, B.maxLively);
    const kick = (r.next() - r.next()) * B.kickDeg * RAD;
    const vel = turned({ x: loose.vel.x * B.keep, y: loose.vel.y * B.keep }, kick);
    return send({ ...state, rng: r.rng }, loose, at, vel, 0, up < B.minUpYps ? 0 : up, up < B.minUpYps, config);
  }
  const left = Math.max(0, speed - (R.decelYps2 * R.legMs) / 1000);
  const k = speed > 0 ? left / speed : 0;
  const vel = turned({ x: loose.vel.x * k, y: loose.vel.y * k }, (r.next() * 2 - 1) * R.wobbleDeg * RAD);
  return send({ ...state, rng: r.rng }, loose, at, vel, 0, 0, true, config);
}

/** 1 at an even split, 0 where one side always gets it (`yac.fumbles.offenseRecoveryChance` at 0 or 1). */
const evenness = (p: number): number => Math.max(0, Math.min(1, 4 * p * (1 - p)));

/**
 * The hit jars it loose. `spotY`: where the tackle spots the ball, which stands whoever recovers. The carry is over
 * (`yac` null, kept in `loose.carry`), and the play goes on until somebody has it.
 */
export function startLoose(state: PlayState, carrier: Stone, tackler: Stone, spotY: number, config: ResolvedConfig): PlayState {
  const C = config.next.bl, P = C.pop;
  const r = rolls(state.rng);
  const p = config.yac.fumbles.offenseRecoveryChance;
  const leans = r.next() < p + config.next.bl.recover.leanAdd * evenness(p) ? 'offense' : 'defense';
  const way = r.next() * 2 * Math.PI, squirt = P.squirtYps * r.next();
  const vel = {
    x: carrier.vel.x * P.carrierShare + tackler.vel.x * P.tacklerShare + det.cos(way) * squirt,
    y: carrier.vel.y * P.carrierShare + tackler.vel.y * P.tacklerShare + det.sin(way) * squirt,
  };
  const up = r.between(P.minUpYps, P.maxUpYps);
  const at = { ...carrier.pos };
  const loose: LooseBall = { carrierId: carrier.id, tacklerId: tackler.id, spot: { x: carrier.pos.x, y: spotY }, carry: state.yac, leans, sinceMs: state.timeMs, vel, fromYds: P.heightYds, upYps: up, rolling: false, tries: {}, recovery: null };
  const s: PlayState = { ...state, rng: r.rng, yac: null, events: [...state.events, { type: 'looseBall', carrierId: carrier.id, tacklerId: tackler.id, at, timeMs: state.timeMs }] };
  return send(s, loose, at, vel, P.heightYds, up, false, config);
}

/** Down with the hit that jarred it loose: out of it (they are drawn on the ground together until the whistle). */
export const looseDown = (l: LooseBall, id: string): boolean => id === l.carrierId || id === l.tacklerId;

/** Has he seen that it's out? */
const sawIt = (l: LooseBall, d: Stone, now: number, config: ResolvedConfig): boolean => {
  const H = config.next.bl.chase;
  return now - l.sinceMs >= H.reactMs - H.perAwarenessMs * ratingDelta(d, 'awareness', config.ratings);
};

/** Everyone's orders while the ball is loose, by player id (nobody's when it isn't): the nearest go for it, the rest close in, the two in the hit are down. */
export function looseCommands(state: PlayState, config: ResolvedConfig): Record<string, SteerCommand> {
  const out: Record<string, SteerCommand> = {};
  const l = state.loose, b = state.ball;
  if (!l || b.status !== 'inFlight') return out;
  const C = config.next.bl.chase, now = state.timeMs, to = b.to;
  const near = [...state.disks].map((d) => ({ d, dist: distance(d.pos, to) })).sort((p, q) => p.dist - q.dist || compareIds(p.d.id, q.d.id));
  const going = { offense: 0, defense: 0 };
  for (const { d, dist } of near) {
    if (d.dormant) continue;
    if (looseDown(l, d.id)) { out[d.id] = { type: 'stop' }; continue; }
    if (!sawIt(l, d, now, config)) continue;
    const speed = diskParams(config, d).maxSpeed;
    if (going[d.side]++ < C.perSide) out[d.id] = { type: 'seek', point: to, speed, arrive: true };
    else out[d.id] = dist > C.ringYds ? { type: 'seek', point: to, speed, arrive: false } : { type: 'stop' };
  }
  return out;
}

/** Somebody has it (or it's out of bounds: still the offense's): the whistle, at the tackle's spot. */
function recovered(state: PlayState, l: LooseBall, by: Stone | null, how: LooseRecovery['how'], at: Vec, config: ResolvedConfig): PlayState {
  const lost = by?.side === 'defense';
  const now = state.timeMs, yards = l.spot.y - state.losY, targetId = l.carry?.targetId ?? l.carrierId;
  const recoveredById = by?.id ?? l.carrierId;
  const s: PlayState = {
    ...state,
    loose: { ...l, recovery: { playerId: by?.id ?? null, how, at: { ...at } } },
    events: [...state.events, { type: 'fumble', carrierId: l.carrierId, recoveredById, timeMs: now, live: true }],
  };
  if (lost) return endPlay(s, 'fumbleLost', 'tackle', config, { yards, targetId, winnerId: recoveredById, tacklerId: l.tacklerId, ballPos: l.spot, ...(s.wx?.grip ? { weather: weatherDid(config, 'grip') } : {}) });
  const run = l.carry?.kind === 'run';
  return endPlay({ ...s, events: [...s.events, { type: 'tackle', tacklerId: l.tacklerId, carrierId: l.carrierId, timeMs: now, yards }] }, run ? 'run' : 'receiverWins', 'tackle', config, {
    yards, yacYards: run ? 0 : yards - (l.carry?.catchYards ?? yards), targetId, winnerId: l.carrierId, tacklerId: l.tacklerId, odds: l.carry?.odds ?? null, ballPos: l.spot,
  });
}

/** The person on offense goes for it (any `move` input while it's loose): his nearest man, for `recover.pressMs`. */
export function pressLoose(state: PlayState, config: ResolvedConfig): PlayState {
  const l = state.loose;
  if (!l || !pressCounts(state, l.pressMs, config)) return state;
  return { ...state, loose: { ...l, pressMs: state.timeMs } };
}

/** Whether a press for the loose ball counts now, either side's (`lastMs`: his last one): somebody could win it, and he isn't still up from the last. */
export function pressCounts(state: PlayState, lastMs: number | undefined, config: ResolvedConfig): boolean {
  const l = state.loose, R = config.next.bl.recover;
  if (!l || l.recovery || state.phase !== 'live' || state.timeMs - l.sinceMs < R.afterMs) return false;
  return lastMs === undefined || lastMs < l.sinceMs || state.timeMs - lastMs >= R.againMs;
}

/** The play's time is up with the ball loose (`sim/timeUp.ts`): the nearest man of the side it leans to falls on it, as at `maxMs`; with nobody up, it is dead where it is. */
export function looseTimeUp(state: PlayState, config: ResolvedConfig): PlayState {
  const l = state.loose!, at = looseAt(state);
  const men = state.disks.filter((d) => !d.dormant && !looseDown(l, d.id))
    .map((d) => ({ d, gap: distance(d.pos, at) - sizeOf(config, d) }))
    .sort((p, q) => p.gap - q.gap || compareIds(p.d.id, q.d.id));
  return recovered(state, l, (men.find((m) => m.d.side === l.leans) ?? men[0])?.d ?? null, 'fall', at, config);
}

/** One tick of a loose ball: out of bounds, tries for it (nearest first), the next hop, or the whistle at `maxMs`. */
export function looseTick(state: PlayState, config: ResolvedConfig): PlayState {
  const l = state.loose, b = state.ball;
  if (!l || state.phase !== 'live' || b.status !== 'inFlight') return state;
  const C = config.next.bl, R = C.recover, now = state.timeMs;
  const at = looseAt(state);
  if (at.x <= 0 || at.x >= config.sport.field.widthYds || at.y <= 0 || at.y >= fieldLength(config.sport)) return recovered(state, l, null, 'outOfBounds', at, config);
  const men = state.disks
    .filter((d) => !d.dormant && !looseDown(l, d.id))
    .map((d) => ({ d, gap: distance(d.pos, at) - sizeOf(config, d) }))
    .sort((p, q) => p.gap - q.gap || compareIds(p.d.id, q.d.id));
  // The man a press on offense sends: his nearest.
  const sent = l.pressMs !== undefined && now - l.pressMs <= R.pressMs ? men.find((m) => m.d.side === 'offense')?.d.id : undefined;
  const last = men.find((m) => m.d.side === l.leans) ?? men[0];
  if (now - l.sinceMs >= C.maxMs && last) return recovered(state, l, last.d, 'fall', at, config);

  const r = rolls(state.rng), even = evenness(config.yac.fumbles.offenseRecoveryChance);
  let tries = l.tries;
  if (now - l.sinceMs >= R.afterMs && looseHeight(state, config) <= R.heightYds) {
    const ballYps = det.hypot(l.vel.x, l.vel.y);
    for (const { d, gap } of men) {
      if (gap > R.reachYds + R.diveYds + R.pressedYds) break;
      const pressed = d.id === sent || (state.human?.id === d.id && !!state.human.jump && state.human.jump.atMs >= Math.max(l.sinceMs, now - R.pressMs));
      if (gap > R.reachYds + R.diveYds + (pressed ? R.pressedYds : 0)) continue;
      if ((tries[d.id] ?? 0) > now || (d.stunUntilMs !== null && d.stunUntilMs > now) || !sawIt(l, d, now, config)) continue;
      const foes = men.filter((m) => m.d.side !== d.side);
      const foeYds = foes[0]?.gap ?? Number.POSITIVE_INFINITY;
      const how = gap > R.reachYds ? 'dive' : foeYds > R.scoopClearYds ? 'scoop' : 'fall';
      // He leaves his feet only to beat somebody to it (the person's man when he presses).
      if (how === 'dive' && !pressed && foeYds > R.reachYds + R.diveYds) continue;
      const crowd = foes.filter((m) => m.gap <= R.crowdYds).length;
      const raw = R[how] + R.perHands * ratingDelta(d, 'hands', config.ratings) - R.perBallYps * ballYps - R.perOpponent * crowd + (pressed ? R.pressed : 0);
      const chance = Math.min(R.maxChance, Math.max(R.minChance, raw)) * (d.side === l.leans ? 1 : pressed ? R.pressedAgainst[d.side] : R.against * even);
      tries = { ...tries, [d.id]: now + R.everyMs };
      if (r.next() < chance) return recovered({ ...state, rng: r.rng }, { ...l, tries }, d, how, at, config);
      if (r.next() < R.muff) {
        // Off his hands: it squirts away again.
        const way = r.next() * 2 * Math.PI, v = R.muffYps * r.next();
        const vel = { x: l.vel.x * C.bounce.keep + det.cos(way) * v, y: l.vel.y * C.bounce.keep + det.sin(way) * v };
        const up = r.between(0, C.pop.minUpYps);
        return send({ ...state, rng: r.rng }, { ...l, tries }, at, vel, looseHeight(state, config), up, false, config);
      }
    }
  }
  const s: PlayState = { ...state, rng: r.rng, loose: { ...l, tries } };
  return now >= b.arriveMs ? bounce(s, s.loose!, { ...b.to }, config) : s;
}
