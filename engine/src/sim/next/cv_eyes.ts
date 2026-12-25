import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { clamp, type Vec } from '../../math/vec';
import { depthScale, longestReactMs, reactionDelayOf } from '../defenseRoles';
import { ratingFactor } from '../ratings';
import { holder, isActiveDefender, type Assignment, type Observation, type PlayState, type Stone } from '../state';

/**
 * Eyes and breaks (`next.cv.eyes`): zone defenders read where the passer's eyes and shoulders point. They lean that way
 * the longer he looks, the nearest one jumps a stare, and a look the other way pulls them off the throw. Everyone sees
 * a look on his own clock (awareness), and breaks on the throw on it too.
 *
 * The engine's passer looks at the receiver he is reading, then at his throw. A person's passer points his shoulders
 * the way he moves in the pocket: drift left and the zones slide left.
 */
type ZoneAssignment = Extract<Assignment, { type: 'zone' }>;

/** Where the passer looked, since when. */
export interface Look {
  sinceMs: number;
  /** The receiver he looks at, or the way his shoulders point (−1 left, 1 right), or `null`: straight down the field. */
  at: string | -1 | 1 | null;
}

/** What the zones do about it this tick. */
export interface EyesPlan {
  /** Defender id → how far off his spot he leans. */
  lean: Map<string, Vec>;
  /** Defenders ready to jump a stare, and what they expect: the receiver, or the side a person's passer points to. */
  jump: Record<string, string | -1 | 1>;
  looks: Look[];
}

/** Where the passer is looking now (`undefined` = he hasn't got the ball, so the last look stands). `was`: the look before. */
export function lookOf(state: PlayState, config: ResolvedConfig, was: Look['at'] = null): Look['at'] | undefined {
  const qb = holder(state);
  if (!qb || state.yac || state.call.type !== 'pass') return undefined;
  if (state.qb.windup) return state.qb.windup.away ? null : state.qb.windup.targetId;
  if (config.qb.policy === 'player') {
    const E = config.next.cv.eyes;
    const x = state.qb.move?.x ?? 0, side = x < 0 ? -1 : 1;
    // Once turned, his shoulders stay turned until he eases off further (a thumb near the edge doesn't flicker).
    return Math.abs(x) < (was === side ? E.shoulderShare / 2 : E.shoulderShare) ? null : side;
  }
  return state.qb.progression[state.qb.read] ?? null;
}

/**
 * The looks so far with this tick's added. A flicker (shorter than `flickerMs`, then back to the look before it) never
 * happened. Dropped: looks ended before anybody's reaction time.
 */
export function noteLook(state: PlayState, config: ResolvedConfig): Look[] {
  const looks = state.defense.cv?.looks ?? [];
  const last = looks[looks.length - 1], before = looks[looks.length - 2];
  const at = lookOf(state, config, last?.at);
  if (at === undefined || (last && last.at === at)) return looks;
  if (last && before && before.at === at && state.timeMs - last.sinceMs < config.next.cv.eyes.flickerMs) return looks.slice(0, -1);
  // (Twice the longest: ratings off the usual scale can be slower still.)
  const cut = state.timeMs - 2 * longestReactMs(config);
  const first = looks.findIndex((_, i) => (looks[i + 1]?.sinceMs ?? state.timeMs) > cut);
  return [...(first < 0 ? [] : looks.slice(first)), { sinceMs: state.timeMs, at }];
}

/** The look a defender sees: the last one that began at least his reaction time ago, and how long he has seen it. */
export function seenLook(d: Stone, looks: readonly Look[], state: PlayState, config: ResolvedConfig): { at: Look['at']; heldMs: number } | null {
  const cut = state.timeMs - reactionDelayOf(d, config);
  for (let i = looks.length - 1; i >= 0; i--) if (looks[i]!.sinceMs <= cut) return { at: looks[i]!.at, heldMs: cut - looks[i]!.sinceMs };
  return null;
}

/** The nearest spot to `p` on the line of the throw from `from` to `to`. */
function onLine(p: Vec, from: Vec, to: Vec): Vec {
  const dx = to.x - from.x, dy = to.y - from.y, len = dx * dx + dy * dy;
  const t = len > 0 ? clamp(((p.x - from.x) * dx + (p.y - from.y) * dy) / len, 0, 1) : 0;
  return { x: from.x + dx * t, y: from.y + dy * t };
}

/** How each zone defender plays the passer's eyes this tick; `from`: where they see him. */
export function planEyes(state: PlayState, seen: Observation, assignments: Record<string, Assignment>, config: ResolvedConfig, steered?: (id: string) => boolean, from: Vec | undefined = holder(state)?.pos): EyesPlan {
  const E = config.next.cv.eyes;
  const looks = noteLook(state, config);
  const lean = new Map<string, Vec>();
  const jump: EyesPlan['jump'] = {};
  let near = E.jumpReachYds, first: { id: string; at: string } | null = null;
  const qb = holder(state);
  // Thrown: each man keeps leaning as he was until he sees it (`sawThrow`): the throw itself is no tell.
  if (!qb || !from) return { lean: new Map(Object.entries(state.defense.cv?.lean ?? {})), jump: state.defense.cv?.jump ?? {}, looks };
  // Near the goal the zones are packed in, and a lean shrinks with them (`defense.compress`).
  const packed = depthScale(state.losY, config);
  for (const d of state.disks) {
    const a = assignments[d.id];
    if (!a || a.type !== 'zone' || !isActiveDefender(d) || steered?.(d.id)) continue;
    const look = seenLook(d, looks, state, config);
    if (!look || look.at === null) continue;
    // A glance at a receiver moves nobody at once; shoulders do.
    const notice = typeof look.at === 'number' ? 0 : E.noticeMs;
    const share = clamp((look.heldMs - notice) / Math.max(1, E.stareMs - notice), 0, 1);
    const most = (a.deep ? E.deepLeanYds : E.leanYds) * share * packed;
    if (typeof look.at === 'number') {
      // The far side comes over; the men already on that side stay home and wait for the throw.
      if (most > 0 && (d.pos.x - from.x) * look.at < E.homeYds) lean.set(d.id, { x: look.at * most, y: 0 });
      if (!a.deep && look.heldMs >= E.stareMs) jump[d.id] = look.at;
      continue;
    }
    const target = seen.offense.find((o) => o.id === look.at);
    if (!target) continue;
    // Deep: across, toward the man he looks at. Underneath: into the line of the throw, never downhill to it.
    const line = onLine(d.pos, from, target.pos);
    const to = a.deep ? { x: target.pos.x, y: d.pos.y } : { x: line.x, y: Math.max(d.pos.y, line.y) };
    const off = { x: to.x - d.pos.x, y: to.y - d.pos.y };
    const far = det.hypot(off.x, off.y);
    if (far > 0 && most > 0 && far <= E.leanReachYds) {
      const s = Math.min(1, most / far);
      lean.set(d.id, { x: off.x * s, y: off.y * s });
    }
    if (!a.deep && look.heldMs >= E.stareMs && far < near) {
      near = far;
      first = { id: d.id, at: look.at };
    }
  }
  // At a receiver only the nearest man goes; the rest stay home.
  if (first) jump[first.id] = first.at;
  return { lean, jump, looks };
}

/**
 * How a zone defender's time to see this throw changes, by what he was doing about the passer's eyes when it went:
 * quicker when he was jumping it, slower when he leaned the other way. Settled once, at the throw.
 */
export function lateFactor(d: Stone, lean: number, ready: string | -1 | 1 | undefined, from: Vec, to: Vec, targetId: string, config: ResolvedConfig): number {
  const E = config.next.cv.eyes;
  if (ready !== undefined) return (typeof ready === 'string' ? ready === targetId : (to.x - from.x) * ready > 0) ? E.jumpFactor : E.fooledFactor;
  return Math.abs(lean) >= E.fooledYds && (to.x - d.pos.x) * lean < 0 ? E.fooledFactor : 1;
}

/** Has he seen the throw? On his own clock (awareness, and `lateFactor`), from when the ball leaves the passer's hand. */
export function sawThrow(d: Stone, a: ZoneAssignment, state: PlayState, config: ResolvedConfig): boolean {
  const b = state.ball;
  if (b.status !== 'inFlight') return false;
  const ms = breakBase(a, config).reactMs / ratingFactor(d, 'awareness', config.next.cv.eyes.breakAwareness, config.ratings);
  const cv = state.defense.cv, factor = cv?.late && cv.late.launchMs === b.launchMs ? (cv.late.by[d.id] ?? 1) : 1;
  // Jumping it, he goes on the arm coming forward, a little before the ball is out.
  const lead = factor === config.next.cv.eyes.jumpFactor ? config.next.cv.eyes.jumpLeadMs : 0;
  return state.timeMs - b.launchMs >= ms * factor - lead;
}

/** How late and how far a zone defender breaks on a throw, before awareness. */
export const breakBase = (a: ZoneAssignment, config: ResolvedConfig): { reactMs: number; rangeYds: number } => {
  const b = config.defense.ballBreak;
  if (a.technique === 'trap') return config.defense.trap;
  return a.deep ? { reactMs: b.deepReactMs, rangeYds: b.deepRangeYds } : { reactMs: b.underneathReactMs, rangeYds: b.underneathRangeYds };
};

export const eyesOn = (config: ResolvedConfig): boolean => config.next.cv.enabled && config.next.cv.eyes.enabled;
