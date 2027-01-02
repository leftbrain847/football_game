/**
 * What a rep at the ball is worth (docs/decisions/learned_matchups.md, lane R5). The assignment is a goal: the receiver
 * catches it, the defender keeps him from it. EPA is the rep's own: nothing gained on an incompletion, the ball going
 * over where it was picked, and a catch worth wherever he was brought down.
 */
import type { PlayState } from '../../../../engine/src';
import { epaOf, type Situation } from '../situation';
import { catchIds, manOf, type CatchSide } from './matchup';

export interface CatchEnd { /** Who has it: null while it is up, and when nobody came down with it. */ by: CatchSide | null; over: boolean; yards: number; /** The defense has the ball (a pick, or a fumble lost). */ lost: boolean }

/** How it stands: still up, caught, or over. */
export function catchEnd(s: PlayState): CatchEnd {
  const r = manOf(s, catchIds(s).receiver), res = s.result;
  if (!res) return { by: s.yac ? 'receiver' : null, over: false, yards: s.yac ? r.pos.y - s.losY : 0, lost: false };
  const caught = res.reason !== 'arrival' || res.kind === 'receiverWins';
  if (!caught) return res.kind === 'defenderWins' ? { by: 'defender', over: true, yards: (s.ball.status === 'dead' ? s.ball.pos.y : s.losY) - s.losY, lost: true } : { by: null, over: true, yards: 0, lost: false };
  return { by: 'receiver', over: true, yards: res.reason === 'touchdown' ? Math.max(res.yards, Math.round(r.pos.y - s.losY)) : res.yards, lost: res.kind === 'fumbleLost' || s.events.some((e) => e.type === 'fumble' && e.recoveredById !== e.carrierId) };
}

/** The assignment, done (1) or not: caught it, or it came down and he didn't. */
export function catchGoal(s: PlayState, side: CatchSide): number {
  const e = catchEnd(s);
  return side === 'receiver' ? (e.by === 'receiver' ? 1 : 0) : e.over && e.by !== 'receiver' ? 1 : 0;
}

/** EPA to his side so far: nothing while the ball is up. */
export function catchEpa(s: PlayState, sit: Situation, side: CatchSide): number {
  const e = catchEnd(s);
  return e.by === null && !e.over ? 0 : epaOf(sit, e.yards, e.lost) * (side === 'receiver' ? 1 : -1);
}
