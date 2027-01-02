/**
 * What a rep at the ball is worth (docs/decisions/learned_matchups.md, lane R5). The assignment is a goal: the receiver
 * catches it, the defender keeps him from it. EPA is the rep's own: nothing gained on an incompletion, the ball going
 * over where it was picked, and a catch worth wherever he was brought down.
 */
import type { PlayState } from '../../../../engine/src';
import { epaOf, type Situation } from '../situation';
import type { Men, Side } from '../drill';
import { manOf } from './matchup';

export interface CatchEnd { /** Who has it: null while it is up, and when nobody came down with it. */ by: Side | null; over: boolean; yards: number; /** The defense has the ball (a pick, or a fumble lost). */ lost: boolean }

/** How it stands: still up, caught, or over. */
export function catchEnd(s: PlayState, men: Men): CatchEnd {
  const r = manOf(s, men.back), res = s.result;
  // This receiver, not another one the ball found (a full play has five).
  const has = s.yac ? s.yac.carrierId === men.back : res?.winnerId === men.back;
  if (!res) return { by: has ? 'back' : null, over: false, yards: has ? r.pos.y - s.losY : 0, lost: false };
  const caught = has && (res.reason !== 'arrival' || res.kind === 'receiverWins');
  if (!caught) return res.kind === 'defenderWins' ? { by: 'tackler', over: true, yards: (s.ball.status === 'dead' ? s.ball.pos.y : s.losY) - s.losY, lost: true } : { by: null, over: true, yards: 0, lost: false };
  return { by: 'back', over: true, yards: res.reason === 'touchdown' ? Math.max(res.yards, Math.round(r.pos.y - s.losY)) : res.yards, lost: res.kind === 'fumbleLost' || s.events.some((e) => e.type === 'fumble' && e.recoveredById !== e.carrierId) };
}

/** The assignment, done (1) or not: caught it, or it came down and he didn't. */
export function catchJob(s: PlayState, side: Side, men: Men): number {
  const e = catchEnd(s, men);
  return side === 'back' ? (e.by === 'back' ? 1 : 0) : e.over && e.by !== 'back' ? 1 : 0;
}

/** The offense's EPA so far: nothing while the ball is up. */
export function catchEpa(s: PlayState, sit: Situation, men: Men): number {
  const e = catchEnd(s, men);
  return e.by === null && !e.over ? 0 : epaOf(sit, e.yards, e.lost);
}
