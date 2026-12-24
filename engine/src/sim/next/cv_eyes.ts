import type { ResolvedConfig } from '../../config/game';
import * as det from '../../math/det';
import { clamp, type Vec } from '../../math/vec';
import { reactionDelayOf } from '../defenseRoles';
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
  lean: ReadonlyMap<string, Vec>;
  /** Defenders ready to jump a stare, and what they expect: the receiver, or the side a person's passer points to. */
  jump: Record<string, string | -1 | 1>;
  looks: Look[];
}

/** Where the passer is looking now (`undefined` = he hasn't got the ball, so the last look stands). */
export function lookOf(state: PlayState, config: ResolvedConfig): Look['at'] | undefined {
  const qb = holder(state);
  if (!qb || state.yac || state.call.type !== 'pass') return undefined;
  if (state.qb.windup) return state.qb.windup.away ? null : state.qb.windup.targetId;
  if (config.qb.policy === 'player') {
    const x = state.qb.move?.x ?? 0;
    return Math.abs(x) < config.next.cv.eyes.shoulderShare ? null : x < 0 ? -1 : 1;
  }
  return state.qb.progression[state.qb.read] ?? null;
}

/** The looks so far with this tick's added; anything nobody can still be reacting to is dropped. */
export function noteLook(state: PlayState, config: ResolvedConfig): Look[] {
  const looks = state.defense.cv?.looks ?? [];
  const at = lookOf(state, config);
  const last = looks[looks.length - 1];
  if (at === undefined || (last && last.at === at)) return looks;
  const keep = config.next.cv.eyes.looksKept;
  return [...looks, { sinceMs: state.timeMs, at }].slice(-keep);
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

/** How each zone defender plays the passer's eyes this tick. */
export function planEyes(state: PlayState, seen: Observation, assignments: Record<string, Assignment>, config: ResolvedConfig): EyesPlan {
  const E = config.next.cv.eyes;
  const looks = noteLook(state, config);
  const lean = new Map<string, Vec>();
  const jump: EyesPlan['jump'] = {};
  let near = E.jumpReachYds, first: { id: string; at: string } | null = null;
  const qb = holder(state);
  if (!qb) return { lean, jump: state.defense.cv?.jump ?? {}, looks };
  for (const d of state.disks) {
    const a = assignments[d.id];
    if (!a || a.type !== 'zone' || !isActiveDefender(d)) continue;
    const look = seenLook(d, looks, state, config);
    if (!look || look.at === null) continue;
    const share = clamp((look.heldMs - E.noticeMs) / Math.max(1, E.stareMs - E.noticeMs), 0, 1);
    const most = (a.deep ? E.deepLeanYds : E.leanYds) * share;
    if (typeof look.at === 'number') {
      if (most > 0) lean.set(d.id, { x: look.at * most, y: 0 });
      if (!a.deep && look.heldMs >= E.stareMs) jump[d.id] = look.at;
      continue;
    }
    const target = seen.offense.find((o) => o.id === look.at);
    if (!target) continue;
    // Deep: across, toward the man he looks at. Underneath: into the line of the throw, never downhill to it.
    const line = onLine(d.pos, qb.pos, target.pos);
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
 * How late a zone defender breaks on this throw: his reaction time by awareness, quicker when he was jumping that
 * receiver, slower when the look he was following pointed him the other way.
 */
export function breakMs(d: Stone, base: number, from: Vec, to: Vec, targetId: string, state: PlayState, config: ResolvedConfig): number {
  const E = config.next.cv.eyes, cv = state.defense.cv;
  const ms = base / ratingFactor(d, 'awareness', E.breakAwareness, config.ratings);
  const ready = cv?.jump[d.id];
  if (ready !== undefined) return ms * ((typeof ready === 'string' ? ready === targetId : (to.x - from.x) * ready > 0) ? E.jumpFactor : E.fooledFactor);
  const lean = cv?.lean[d.id] ?? 0;
  const wrong = Math.abs(lean) >= E.fooledYds && (to.x - d.pos.x) * lean < 0;
  return wrong ? ms * E.fooledFactor : ms;
}

/** The longest anyone can take to see a throw with this on (`longestReactMs` keeps that much of what they saw). */
export const slowestBreakMs = (config: ResolvedConfig): number => {
  const b = config.defense.ballBreak, E = config.next.cv.eyes;
  const least = Math.max(1e-6, 1 - E.breakAwareness * Math.max(1, config.ratings.underdrive ?? 1));
  return Math.ceil((Math.max(b.underneathReactMs, b.deepReactMs) * Math.max(1, E.fooledFactor)) / Math.max(least, config.ratings.minFactor ?? 0.05));
};

/** Is this zone deep, for the break? */
export const breakBase = (a: ZoneAssignment, config: ResolvedConfig): { reactMs: number; rangeYds: number } => {
  const b = config.defense.ballBreak;
  if (a.technique === 'trap') return config.defense.trap;
  return a.deep ? { reactMs: b.deepReactMs, rangeYds: b.deepRangeYds } : { reactMs: b.underneathReactMs, rangeYds: b.underneathRangeYds };
};

export const eyesOn = (config: ResolvedConfig): boolean => config.next.cv.enabled && config.next.cv.eyes.enabled;
