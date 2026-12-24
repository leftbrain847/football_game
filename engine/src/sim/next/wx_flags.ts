/**
 * Penalty flags (lane WX, `next.wx.flags`): the officials. `flagTick` looks at one finished tick (the state before and
 * after it) and throws at most one flag a play, from positions, contact and time only: no roll is spent and nothing
 * else in the play changes. It never reads `flags.answer`, so a snap plays the same whatever the answer later is. What a
 * flag costs is in `wx_flag_rules.ts`.
 */
import type { ResolvedConfig } from '../../config/game';
import type { FlagFoul, FlagSide, NextFlagsConfig } from '../../config/next/wx_flags';
import type { Vec } from '../../math/vec';
import * as det from '../../math/det';
import { contactYds } from '../collide';
import { diskParams } from '../diskParams';
import { jumpQuality } from '../human';
import { diskOf, type PlayState, type SimEvent, type Stone } from '../state';

/** A flag, as the event says it. */
export type FlagEvent = Extract<SimEvent, { type: 'flag' }>;

/** What the officials remember during a play (`PlayState.flags`; absent until there is something to remember). */
export interface FlagMemory {
  /** The flag thrown: the play's only one. */
  thrown?: FlagEvent;
  /** Rushers held after beating their man, by id: since when (ms). */
  beaten?: Record<string, number>;
}

/** The flags config while flags are on, else null (a config saved before this existed has no `next`). */
export function flagsOf(config: Pick<ResolvedConfig, 'next'>): NextFlagsConfig | null {
  const X = config.next?.wx;
  return X?.enabled && X.flags?.on ? X.flags : null;
}

interface Dir { x: number; y: number; len: number }
const dir = (a: Vec, b: Vec): Dir => {
  const x = b.x - a.x, y = b.y - a.y, len = det.hypot(x, y);
  return len === 0 ? { x: 0, y: 0, len } : { x: x / len, y: y / len, len };
};
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;

/** One tick's officiating: the state with a flag thrown on it, or as it was. */
export function flagTick(before: PlayState, s: PlayState, config: ResolvedConfig): PlayState {
  const F = flagsOf(config);
  if (!F || s.flags?.thrown) return s;
  if (before.phase === 'presnap') return s.phase === 'presnap' ? s : thrown(s, atSnap(before, s, F, config));
  if (s.phase !== 'live') return s;
  const beaten = beatenBlocks(s, F);
  const foul = held(s, beaten, F) ?? grabbed(before, s, F) ?? inTheBack(before, s, F) ?? interfered(before, s, F, config);
  if (foul) return thrown(s, foul);
  // Nothing remembered and nothing to remember: the same object.
  if (!beaten && !s.flags) return s;
  const { flags: _, ...rest } = s;
  return beaten ? { ...rest, flags: { beaten } } : rest;
}

type Foul = { foul: FlagFoul; side: FlagSide; playerId: string; againstId?: string; spot: Vec };

function thrown(s: PlayState, f: Foul | null): PlayState {
  if (!f) return s;
  const flag: FlagEvent = { type: 'flag', foul: f.foul, side: f.side, playerId: f.playerId, ...(f.againstId !== undefined ? { againstId: f.againstId } : {}), spot: { x: f.spot.x, y: f.spot.y }, timeMs: s.timeMs };
  return { ...s, events: [...s.events, flag], flags: { thrown: flag } };
}

/** At the snap: a false start first (the ball is dead), then a defender over the line, then a man moving up in motion. */
function atSnap(before: PlayState, s: PlayState, F: NextFlagsConfig, config: ResolvedConfig): Foul | null {
  const perS = 1000 / config.sim.tickMs;
  let motion: Foul | null = null;
  for (const d of s.disks) {
    const was = d.side === 'offense' ? diskOf(before.disks, d.id) : undefined;
    if (!was || (d.pos.y - was.pos.y) * perS < F.motion.forwardYdsPerS) continue;
    if (was.motionId === null) return { foul: 'falseStart', side: 'offense', playerId: d.id, spot: d.pos };
    motion ??= { foul: 'illegalMotion', side: 'offense', playerId: d.id, spot: d.pos };
  }
  const over = s.disks.find((d) => d.side === 'defense' && d.pos.y < s.losY - F.offside.overYds);
  return over ? { foul: 'offside', side: 'defense', playerId: over.id, spot: over.pos } : motion;
}

/** Whoever holds the ball, if anyone. */
const ballMan = (s: PlayState): Stone | undefined => (s.ball.status === 'held' ? diskOf(s.disks, s.ball.carrierId) : undefined);

/** The engaged rushers who are past their blocker toward the ball this tick, and since when; undefined when none. */
function beatenBlocks(s: PlayState, F: NextFlagsConfig): Record<string, number> | undefined {
  const ball = ballMan(s);
  if (!ball || !s.line?.engagements.length) return undefined;
  let out: Record<string, number> | undefined;
  for (const e of s.line.engagements) {
    const r = diskOf(s.disks, e.rusherId), b = diskOf(s.disks, e.blockerIds[0] ?? '');
    if (!r || !b) continue;
    const to = dir(r.pos, ball.pos);
    if (to.len > F.holding.ballYds || dot(dir(b.pos, r.pos), to) < F.holding.beatenCos) continue;
    (out ??= {})[r.id] = s.flags?.beaten?.[r.id] ?? s.timeMs;
  }
  return out;
}

/** Holding: he was beaten and is still hanging on after the grace time. */
function held(s: PlayState, beaten: Record<string, number> | undefined, F: NextFlagsConfig): Foul | null {
  if (!beaten) return null;
  for (const e of s.line!.engagements) {
    const since = beaten[e.rusherId];
    if (since === undefined || s.timeMs - since < F.holding.graceMs) continue;
    return { foul: 'holding', side: 'offense', playerId: e.blockerIds[0]!, againstId: e.rusherId, spot: diskOf(s.disks, e.blockerIds[0]!)!.pos };
  }
  return null;
}

/** Holding: a new block (or a second man joining one) on a rusher already past the blocker, near the ball. */
function grabbed(before: PlayState, s: PlayState, F: NextFlagsConfig): Foul | null {
  const ball = ballMan(before);
  if (!ball || !s.line) return null;
  for (const e of s.line.engagements) {
    const was = before.line?.engagements.find((x) => x.rusherId === e.rusherId);
    if (was === e || was?.blockerIds.length === e.blockerIds.length) continue;
    const r = diskOf(before.disks, e.rusherId);
    if (!r) continue;
    const to = dir(r.pos, ball.pos);
    const H = F.holding, shed = s.line.freeUntil[r.id] !== undefined;
    const cos = Math.min(to.len <= H.grabBallYds ? H.grabCos : 2, shed && to.len <= H.shedBallYds ? H.shedCos : 2);
    if (cos > 1) continue;
    for (const id of e.blockerIds) {
      if (was?.blockerIds.includes(id)) continue;
      const b = diskOf(before.disks, id);
      if (b && dot(dir(b.pos, r.pos), to) >= cos) return { foul: 'holding', side: 'offense', playerId: id, againstId: r.id, spot: b.pos };
    }
  }
  return null;
}

/** A block in the back: a downfield block that starts from behind a man chasing the ball. */
function inTheBack(before: PlayState, s: PlayState, F: NextFlagsConfig): Foul | null {
  const B = F.blockInBack, ball = ballMan(s);
  if (!ball) return null;
  for (let i = before.events.length; i < s.events.length; i++) {
    const e = s.events[i]!;
    if (e.type !== 'block') continue;
    const b = diskOf(before.disks, e.blockerId), d = diskOf(before.disks, e.defenderId);
    if (!b || !d) continue;
    const speed = det.hypot(d.vel.x, d.vel.y);
    if (speed < B.minYdsPerS || dir(d.pos, ball.pos).len > B.ballYds) continue;
    if (dot(dir(b.pos, d.pos), d.vel) / speed >= B.cos) return { foul: 'blockInBack', side: 'offense', playerId: b.id, againstId: d.id, spot: d.pos };
  }
  return null;
}

/**
 * Pass interference: a defender comes into the man the ball is thrown to, well before it gets there, playing him and
 * not the ball (or going through him to get to it), when he could have got to it. Past the line only.
 */
function interfered(before: PlayState, s: PlayState, F: NextFlagsConfig, config: ResolvedConfig): Foul | null {
  const I = F.interference, ball = s.ball;
  if (ball.status !== 'inFlight' || ball.lateral || ball.to.y <= s.losY) return null;
  const left = ball.arriveMs - s.timeMs;
  const r = diskOf(s.disks, ball.targetId), r0 = diskOf(before.disks, ball.targetId);
  if (left < I.earlyMs || !r || !r0 || r.pos.y <= s.losY) return null;
  const p = diskParams(config, r), way = dir(r.pos, ball.to);
  // Out of his reach: not a catchable ball.
  if (way.len - p.catchRadiusYds > (p.maxSpeed * left) / 1000) return null;
  for (const d of s.disks) {
    if (d.side !== 'defense') continue;
    const push = dir(d.pos, r.pos);
    if (push.len > contactYds(d, r, config) + I.touchYds) continue;
    const d0 = diskOf(before.disks, d.id);
    if (!d0) continue;
    const at = dir(d0.pos, r0.pos);
    const closing = dot({ x: d0.vel.x - r0.vel.x, y: d0.vel.y - r0.vel.y }, at);
    const person = s.human?.id === d.id;
    const jump = person && s.human?.jump?.launchMs === ball.launchMs ? s.human.jump : null;
    const tooSoon = !!jump && jumpQuality(ball.arriveMs - jump.atMs, config) === null;
    if (closing < (tooSoon ? I.person.earlyJumpCloseYdsPerS : person ? I.person.closeYdsPerS : I.closeYdsPerS)) continue;
    const speed = det.hypot(d0.vel.x, d0.vel.y);
    const playsBall = speed > 0 && dot(d0.vel, dir(d0.pos, ball.to)) / speed >= I.ballCos;
    if (!tooSoon && playsBall && dot(push, way) <= I.throughCos) continue;
    return { foul: 'passInterference', side: 'defense', playerId: d.id, againstId: r.id, spot: r.pos };
  }
  return null;
}
