/**
 * Which 3d_engine motion action each player plays (kits/football/motions.js `FOOTBALL_ACTIONS`), from the engine's view
 * of him (his action, speed, the ball) and this tick's events. Pure and presentation-only: the sim never reads it.
 *
 * Events start one-shots that hold for their clip's length (a juke, a handoff, a wrap, a fall, a celebration); a
 * carrier's move is retimed so the clip lasts as long as the move does in the sim. Between one-shots, the player's
 * state picks a loop (a stance, the run blend, a pass set, a block, lying down).
 */
import type { DiskRole, MoveKind, PlayerAction, SimEvent } from '../../engine/src';

export interface MotionPickConfig {
  /** Seconds each one-shot clip lasts at rate 1 (from the kit's motions.json; tests use their own). */
  clipSec: Record<string, number>;
  /** How long each carrier move lasts in the sim, ms (engine `config.moves.moves[kind].durationMs`). */
  moveMs: Partial<Record<MoveKind, number>>;
  /** A retimed move plays between these rates (too fast reads as a glitch, too slow as a float). */
  rate: [number, number];
  /** A catch made at more than this ground speed is caught over the shoulder, on the run (m/s). */
  catchOnRunMps: number;
  /** Moving backward (velocity against facing) faster than this is a backpedal (m/s). */
  backpedalMps: number;
}

export const DEFAULT_MOTION_PICK: MotionPickConfig = {
  clipSec: {},
  moveMs: {},
  rate: [0.8, 2.6],
  catchOnRunMps: 4,
  backpedalMps: 1.2,
};

/** The kit's action for each carrier move (burst stays a loop: it changes the stride, not a one-shot). */
export const MOVE_ACTION: Partial<Record<MoveKind, string>> = {
  juke: 'juke', spin: 'spin', truck: 'truck', hurdle: 'hurdle', stiffArm: 'stiff_arm', protect: 'protect', slide: 'slide',
};

/** The one-shot clip each cue action plays (for its length); actions not here hold for `fallbackSec`. */
const CLIP_OF: Record<string, string> = {
  stiff_arm: 'stiff_arm', protect: 'protect', handoff_take: 'handoff_take', catch_over: 'catch_over', tackle_wrap: 'wrap',
  rush_swim: 'rush_swim', rush_rip: 'rush_rip', block_engage: 'engage', tackle_dive: 'dive',
};
const fallbackSec = 0.8;

export interface MotionInput {
  id: string;
  role: DiskRole;
  side: 'offense' | 'defense';
  action: PlayerAction;
  playType: 'run' | 'pass';
  /** Sim time of the view, ms. */
  timeMs: number;
  /** View tick: events are read once per tick. */
  tick: number;
  speedMps: number;
  /** Moving against the way he faces (a backpedal, a QB's drop). */
  backward: boolean;
  carrying: boolean;
  /** This tick's events. */
  events: readonly SimEvent[];
}

export interface MotionPick {
  action: string;
  speed: number;
  rate: number;
}

/** A player's picker state: the one-shot holding, and the last tick whose events were read. */
export interface PickState {
  cue: { action: string; untilMs: number; rate: number } | null;
  tick: number;
}

export const newPickState = (): PickState => ({ cue: null, tick: -1 });

const clamp = (x: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, x));

/** The one-shot this player's events start, if any (the last that applies wins). */
export function cueOf(i: MotionInput, c: MotionPickConfig): { action: string; rate: number } | null {
  let cue: { action: string; rate: number } | null = null;
  const set = (action: string, rate = 1) => { cue = { action, rate }; };
  for (const e of i.events) {
    switch (e.type) {
      case 'handoff': if (e.fromId === i.id) set('handoff'); else if (e.toId === i.id) set('handoff_take'); break;
      case 'catch': if (e.receiverId === i.id) set(i.speedMps > c.catchOnRunMps ? 'catch_over' : 'catch'); break;
      case 'interception': if (e.defenderId === i.id) set(i.speedMps > c.catchOnRunMps ? 'catch_over' : 'catch'); break;
      case 'jump': if (e.defenderId === i.id) set('catch_high'); break;
      case 'engage': if (e.blockerId === i.id) set('block_engage'); break;
      case 'shed': if (e.rusherId === i.id) set('rush_rip'); break;
      case 'rushMove': if (e.defenderId === i.id) set(e.made ? 'rush_swim' : 'rush_rip'); break;
      case 'tackle': if (e.tacklerId === i.id) set('tackle_wrap'); else if (e.carrierId === i.id) set('fall'); break;
      case 'sack': if (e.rusherId === i.id) set('tackle_wrap'); else if (e.qbId === i.id) set('fall'); break;
      case 'dive': if (e.defenderId === i.id) set('tackle_dive'); break;
      case 'brokenTackle': if (e.defenderId === i.id) set('fall'); break;
      case 'touchdown': if (e.scorerId === i.id) set('celebrate'); break;
      case 'move': {
        if (e.carrierId !== i.id) break;
        const a = MOVE_ACTION[e.move];
        if (!a) break;
        const clip = c.clipSec[CLIP_OF[a] ?? a] ?? fallbackSec, ms = c.moveMs[e.move];
        // Retimed to the sim: the clip lasts as long as the move does.
        set(a, ms ? clamp(clip / (ms / 1000), c.rate) : 1);
        break;
      }
      default: break;
    }
  }
  return cue;
}

/** The loop for his state when no one-shot holds. */
export function loopOf(i: MotionInput, c: MotionPickConfig): MotionPick {
  const speed = i.speedMps, at = (action: string) => ({ action, speed, rate: 1 });
  switch (i.action) {
    case 'stance':
      return at(i.role === 'QB' ? 'stance_qb_gun' : i.role === 'OL' || i.role === 'DL' ? 'stance3' : 'stance2');
    case 'down':
      return at('down');
    case 'tackle':
    case 'idle':
      return at('idle');
    case 'throw':
      return at('throw');
    case 'catch':
      return at(speed > c.catchOnRunMps ? 'catch_over' : 'catch');
    case 'engaged':
      return at(i.side === 'defense' ? 'bull_rush' : i.playType === 'run' ? 'block_drive' : 'block');
    case 'block':
      return at(i.playType === 'pass' ? 'pass_set' : 'block_drive');
    case 'carry':
      // A QB holding it in the pocket drops back with it at his chest; anyone else runs with it tucked.
      if (i.role === 'QB' && i.playType === 'pass' && (i.backward || speed < 1)) return at('qb_drop');
      return at('carry');
    case 'run':
    default:
      return at(i.backward && speed > c.backpedalMps ? 'backpedal' : 'run');
  }
}

/** One frame: read new events (once per tick), keep a holding one-shot, else the loop. */
export function pickMotion(st: PickState, i: MotionInput, c: MotionPickConfig = DEFAULT_MOTION_PICK): { state: PickState; pick: MotionPick } {
  let cue = st.cue;
  if (i.tick !== st.tick) {
    const n = cueOf(i, c);
    if (n) cue = { action: n.action, rate: n.rate, untilMs: i.timeMs + ((c.clipSec[CLIP_OF[n.action] ?? n.action] ?? fallbackSec) / n.rate) * 1000 };
  }
  // A one-shot holds until its clip is done; a new play (presnap) clears it.
  if (cue && (i.timeMs >= cue.untilMs || i.action === 'stance')) cue = null;
  const pick = cue ? { action: cue.action, speed: i.speedMps, rate: cue.rate } : loopOf(i, c);
  return { state: { cue, tick: i.tick }, pick };
}
