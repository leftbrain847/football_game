/**
 * Pitch, in the middle of the d-pad (J's "What changed today", 2026-12-31): the only place a tap laterals, there only
 * while a teammate can take it. One tap is the nearest man, two the next (`lateralOrder`). Pure.
 */
import { lateral, noPitch, noWidePitch, type PlayState, type ResolvedConfig, type Vec } from '../../engine/src';
import { lateralOrder } from './controls';
import { DEFAULT_FLICK_THROW } from './flick_throw';

export interface PitchPadConfig {
  /** A man further off than this (yd) can't take it: as far as the computer's carriers toss it (`yac.lateral.aiMaxYds`). */
  maxYds: number;
  /** The middle ignores taps for this long after the snap, ms: a double tap on HIKE, which sat there, never pitches. */
  quietMs: number;
  /** The middle's size, px: HIKE's. */
  radiusPx: number;
  label: string;
}

export const DEFAULT_PITCH_PAD: PitchPadConfig = { maxYds: 12, quietMs: 700, radiusPx: DEFAULT_FLICK_THROW.hike.padR, label: 'PITCH' };

/**
 * Who can take a pitch now, nearest first: near enough, and the engine would let it go to him this tick (a runner has it,
 * laterals are on, the man is level or behind, no quarterback sliding or still showing an option). What it would refuse
 * is never offered.
 */
export function pitchMen(s: PlayState, config: ResolvedConfig, c: PitchPadConfig = DEFAULT_PITCH_PAD): string[] {
  if (s.phase !== 'live' || s.ball.status !== 'held' || noPitch(s, config) || noWidePitch(s, config)) return [];
  const has = s.disks.find((d) => d.id === s.yac?.carrierId);
  if (!has) return [];
  return lateralOrder(s, config).filter((id) => {
    const d = s.disks.find((x) => x.id === id)!;
    return Math.hypot(d.pos.x - has.pos.x, d.pos.y - has.pos.y) <= c.maxYds && lateral(s, id, config) !== s;
  });
}

/** Whether the middle is Pitch at all yet, this long after the snap. */
export const pitchAwake = (now: number, snappedAt: number, c: PitchPadConfig = DEFAULT_PITCH_PAD): boolean => now - snappedAt >= c.quietMs;

/** Whether a tap that landed at `start` is a pitch: on the middle, once it is awake. */
export const onPitch = (start: Vec & { at: number }, centre: Vec, snappedAt: number, c: PitchPadConfig = DEFAULT_PITCH_PAD): boolean =>
  pitchAwake(start.at, snappedAt, c) && Math.hypot(start.x - centre.x, start.y - centre.y) <= c.radiusPx;

/** The man `taps` in a row ask for: the first, the second…, the last there is. */
export const pitchTo = (men: readonly string[], taps: number): string | null => men[Math.min(taps, men.length) - 1] ?? null;
