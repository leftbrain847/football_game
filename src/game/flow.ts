/**
 * The screen's flow: pick your team → pick the opponent → call a play → line up (change a route if you like) → snap →
 * the play → its result → the next call. When the AI has the ball you call the defense (Sim drive sims the rest of
 * it), read their formation, and play the snap. After the last possession, the final. A reducer over plain data: events that don't
 * fit the stage are ignored.
 */
import type { Team } from '../../engine/src';

export type Stage =
  | { kind: 'pickTeam' }
  | { kind: 'pickOpponent' }
  /** Your ball: the play picker is up. */
  | { kind: 'call' }
  /** Your play is lined up: hike when ready (or pull to throw, which hikes). */
  | { kind: 'presnap' }
  | { kind: 'live' }
  | { kind: 'result' }
  /** The AI has the ball: your defensive call, then its play lining up, running, and its result. */
  | { kind: 'theirs'; step: 'call' | 'presnap' | 'live' | 'result' }
  | { kind: 'final' };

export type StageKind = Stage['kind'];

export type FlowEvent =
  | { type: 'teamChosen' }
  | { type: 'opponentChosen'; next: Next }
  | { type: 'called' }
  /** Back out of a called play before the snap (the picker comes back). */
  | { type: 'recall' }
  | { type: 'snapped' }
  | { type: 'whistle' }
  /** After a result: on to whatever the game says comes next. */
  | { type: 'continue'; next: Next }
  /** Their drive simmed to its end, or a kick (theirs, or the extra point) with no snap. */
  | { type: 'skipped'; next: Next }
  | { type: 'restart' };

/** What comes after a play, from the game: your ball, theirs, or the end. */
export type Next = 'yours' | 'theirs' | 'over';

/** An XFL try pending belongs to the team that scored (the series already shows the kickoff to come). */
export const nextOf = (g: { over: boolean; series: { drive: { offense: Team } }; try?: { team: Team } | null }): Next => (g.over ? 'over' : (g.try ? g.try.team : g.series.drive.offense) === 0 ? 'yours' : 'theirs');

const enter = (next: Next): Stage => (next === 'over' ? { kind: 'final' } : next === 'yours' ? { kind: 'call' } : { kind: 'theirs', step: 'call' });

export const START: Stage = { kind: 'pickTeam' };

export function advance(stage: Stage, e: FlowEvent): Stage {
  if (e.type === 'restart') return START;
  switch (stage.kind) {
    case 'pickTeam':
      return e.type === 'teamChosen' ? { kind: 'pickOpponent' } : stage;
    case 'pickOpponent':
      return e.type === 'opponentChosen' ? enter(e.next) : stage;
    case 'call':
      // A try kicked (the extra point) moves on with no snap, as their kick does.
      if (e.type === 'skipped') return enter(e.next);
      return e.type === 'called' ? { kind: 'presnap' } : stage;
    case 'presnap':
      if (e.type === 'snapped') return { kind: 'live' };
      return e.type === 'recall' ? { kind: 'call' } : stage;
    case 'live':
      return e.type === 'whistle' ? { kind: 'result' } : stage;
    case 'result':
      return e.type === 'continue' ? enter(e.next) : stage;
    case 'theirs':
      if (e.type === 'skipped') return enter(e.next);
      if (stage.step === 'call' && e.type === 'called') return { kind: 'theirs', step: 'presnap' };
      if (stage.step === 'presnap' && e.type === 'recall') return { kind: 'theirs', step: 'call' };
      if (stage.step === 'presnap' && e.type === 'snapped') return { kind: 'theirs', step: 'live' };
      if (stage.step === 'live' && e.type === 'whistle') return { kind: 'theirs', step: 'result' };
      if (stage.step === 'result' && e.type === 'continue') return enter(e.next);
      return stage;
    case 'final':
      return stage;
  }
}

/** Is a play on the field (lined up, running, or just whistled) at this stage? */
export const onField = (s: Stage): boolean => s.kind === 'presnap' || s.kind === 'live' || s.kind === 'result' || (s.kind === 'theirs' && s.step !== 'call');
/** Does the person control the offense right now? */
export const youHaveIt = (s: Stage): boolean => s.kind === 'call' || s.kind === 'presnap' || s.kind === 'live' || s.kind === 'result';

/**
 * Has the play's ending been seen (J, 2026-12-07)? `sinceMs` real ms since the whistle, `speed` the game speed,
 * `clipLeftS` the whistle's tackle or pile clip still to play (animation s). Not before `endSeenMs` of game time, nor
 * while that clip plays (for at most `endSettleMaxMs` of game time).
 */
export function endingSeen(s: { sinceMs: number; speed: number; clipLeftS: number }, flow: { endSeenMs: number; endSettleMaxMs: number }): boolean {
  const k = 1 / Math.max(0.05, s.speed);
  if (s.sinceMs < flow.endSeenMs * k) return false;
  return s.clipLeftS <= 0 || s.sinceMs >= flow.endSettleMaxMs * k;
}

/**
 * After a whistle: may the game go on to what's next? `tapped` (a tap or key) once the ending is seen (`endingSeen`);
 * by itself once `holdMs` (real ms) have passed too.
 */
export function mayGoOn(s: { sinceMs: number; speed: number; clipLeftS: number; tapped: boolean; holdMs: number }, flow: { endSeenMs: number; endSettleMaxMs: number }): boolean {
  if (!endingSeen(s, flow)) return false;
  return s.tapped || s.sinceMs >= s.holdMs;
}

/**
 * The beat before a picker comes back after a whistle (J, 2026-12-06): on a down past first, `downBeatMs` of the new
 * line-up with nothing over it, then the picker eases in over `pickerEaseMs`. A first down (a new set of downs, a
 * score's kickoff, a turnover), a pending try or anything not straight after a whistle: none, as before.
 */
export function callBeat(next: { down: number; tryPending: boolean; afterWhistle: boolean }, flow: { downBeatMs: number; pickerEaseMs: number }): { beatMs: number; easeMs: number } {
  if (!next.afterWhistle || next.tryPending || next.down <= 1) return { beatMs: 0, easeMs: 0 };
  return { beatMs: Math.max(0, flow.downBeatMs), easeMs: Math.max(0, flow.pickerEaseMs) };
}
