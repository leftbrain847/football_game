/**
 * Playing a defender, in the spirit of RedZone's controls: few inputs, the skill in timing and reads.
 *
 * - **Before the snap:** tap a defender to play him (Tab / Shift+Tab on a keyboard); the default is the linebacker
 *   nearest the ball.
 * - **After the snap:** the dial (bottom centre, the same as the carrier's) steers him; let go and the AI plays his
 *   assignment. One big action button (bottom right; Space) does what the moment calls for: play the ball in the air,
 *   dive at the carrier (sack the passer), or a swim move while blocked. A tap anywhere else on the field (Q) switches
 *   to the defender nearest the ball.
 *
 * Pure: no DOM, no clock. Screen px are CSS px with y down; field yards are the offense's frame (the camera sits behind
 * the offense, so screen up is their downfield, toward your goal line).
 */
import type { DefenderAction, PlayState, Stone, Vec } from '../../engine/src';
import type { TouchConfig } from './controls';

export interface DefenseControlsConfig {
  /** The action button, the switch, and cycling the pick before the snap (`KeyboardEvent.key`, lower-case). */
  action: string[];
  switchKeys: string[];
  cycle: string[];
  /** The action button's label for each action, and when there's nothing to do. */
  labels: Record<DefenderAction | 'sack' | 'none', string>;
  /** What a jump's timing reads as (quality ≥ each threshold, best first), and the words for a dive or move. */
  callouts: { jump: { min: number; text: string }[]; diveMissed: string; moveMade: string; moveStuffed: string };
  /** A callout stays up this long, in ms. */
  calloutMs: number;
}

export const DEFAULT_DEFENSE_CONTROLS: DefenseControlsConfig = {
  action: [' '],
  switchKeys: ['q', 'shift'],
  cycle: ['tab'],
  labels: { playBall: 'Play ball', tackle: 'Dive', sack: 'Sack', rushMove: 'Swim', none: '' },
  callouts: {
    jump: [
      { min: 0.75, text: 'Great jump!' },
      { min: 0.35, text: 'Got a hand up' },
      { min: 0, text: 'Mistimed' },
    ],
    diveMissed: 'Missed him',
    moveMade: 'Beat him!',
    moveStuffed: 'Stoned',
  },
  calloutMs: 1100,
};

/** The dial for a defender: the thumb's heading (screen y down → field y up); inside the dead zone he's let go (0,0: the AI plays him). */
export function defenseDial(thumb: Vec, centre: Vec, t: TouchConfig): { heading: Vec; knob: Vec } {
  const dx = thumb.x - centre.x;
  const dy = thumb.y - centre.y;
  const len = Math.hypot(dx, dy);
  const reach = Math.min(len, t.dial.radiusPx);
  const knob = len === 0 ? { x: 0, y: 0 } : { x: (dx / len) * reach, y: (dy / len) * reach };
  return { heading: len <= t.dial.deadZonePx ? { x: 0, y: 0 } : { x: dx / len, y: -dy / len }, knob };
}

/** The action button's label right now (a dive at a passer still holding it reads as a sack). */
export function actionLabel(action: DefenderAction | null, state: Pick<PlayState, 'ball' | 'yac'>, c: DefenseControlsConfig): string {
  if (!action) return c.labels.none;
  if (action === 'tackle' && !state.yac && state.ball.status === 'held') return c.labels.sack;
  return c.labels[action];
}

/** The next defender to the right (`dir` 1) or left (-1) of `id`, by where they stand, wrapping round. */
export function cycleDefender(disks: readonly Pick<Stone, 'id' | 'side' | 'pos'>[], id: string | null, dir: 1 | -1): string | null {
  const ds = disks.filter((d) => d.side === 'defense').sort((a, b) => a.pos.x - b.pos.x || a.pos.y - b.pos.y);
  if (ds.length === 0) return null;
  const i = ds.findIndex((d) => d.id === id);
  if (i < 0) return ds[0]!.id;
  return ds[(i + dir + ds.length) % ds.length]!.id;
}

/** What the person's last press did, in a word or two (or `null` for nothing worth saying). */
export function calloutFor(events: PlayState['events'], youId: string | null, c: DefenseControlsConfig): string | null {
  for (const e of events) {
    if (e.type === 'jump' && e.defenderId === youId) return c.callouts.jump.find((j) => e.quality >= j.min)?.text ?? null;
    if (e.type === 'dive' && e.defenderId === youId && !e.made) return c.callouts.diveMissed;
    if (e.type === 'rushMove' && e.defenderId === youId) return e.made ? c.callouts.moveMade : c.callouts.moveStuffed;
  }
  return null;
}

/** Whether the play's result was the person's doing: his tackle, sack or interception. */
export function yourStop(result: PlayState['result'], youId: string | null): 'tackle' | 'sack' | 'interception' | null {
  if (!result || !youId) return null;
  if (result.outcome === 'interception' && result.winnerId === youId) return 'interception';
  if (result.tacklerId === youId) return result.reason === 'sack' ? 'sack' : 'tackle';
  return null;
}
