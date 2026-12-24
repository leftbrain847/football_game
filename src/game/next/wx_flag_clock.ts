/**
 * The better answer to a flag with the game clock in mind (lane WX, `next.wx.flags`). The engine's own `auto` sees the
 * chains and the score only; at the end of the last quarter the team behind takes the answer that leaves a snap, and
 * the team ahead the one that ends it. At the end of the half the team with the ball wants the snap, the other doesn't. The screen puts the pick on the snap as a layer, so it replays. Pure.
 */
import { afterPlay, applyPlay, clockEventOfPlay, type PlayState, type ResolvedConfig, type SeriesState, type SimEvent } from '../../../engine/src';
import { flagOnPlay, flagsOf } from '../../../engine/src/sim/next/wx_flag_rules';
import { betweenSnaps, type GameState } from '../session';
import { answered, type FlagAnswer } from './wx_flags';

/** The better answer for the team that was fouled on a finished snap of `g`, or null: no flag, or a dead ball (nothing to answer). */
export function flagBest(g: GameState, play: PlayState, config: ResolvedConfig, events: readonly SimEvent[]): FlagAnswer | null {
  const F = flagsOf(config), f = F && flagOnPlay(play, events);
  if (!F || !f || !play.result || F.deadBall.includes(f.foul)) return null;
  const after = (a: FlagAnswer | 'auto'): SeriesState => applyPlay(g.series, play, answered(config, a), events);
  const usual: FlagAnswer = after('auto').last!.flag!.accepted ? 'accept' : 'decline', clock = g.clock;
  const offense = g.series.drive.offense, team = f.side === 'defense' ? offense : offense === 0 ? 1 : 0, them = team === 0 ? 1 : 0;
  const no = after('decline');
  // Its own points stand, whatever the clock says.
  const half = clock?.quarter === Math.ceil(config.clock.quarters / 2);
  if (!clock || (clock.quarter < config.clock.quarters && !half) || no.score[team] > g.series.score[team]) return usual;
  /** Whether the period dies before another snap. */
  const ends = (s: SeriesState): boolean => {
    const c = afterPlay(g.series, s, clock, clockEventOfPlay(g.series, s, play, config), config);
    const next = betweenSnaps({ ...g, series: s, clock: c, try: null }, config).clock!;
    return next.phase === 'final' || next.quarter !== clock.quarter;
  };
  const noEnds = ends(no), yes = after('accept');
  if (noEnds === ends(yes)) return usual;
  const last = noEnds ? no : yes, lead = last.score[team] - last.score[them];
  // Ahead, let it end. Tied, the team with the ball wants the snap and the other one doesn't.
  const wantsEnd = half ? team !== offense : lead > 0 || (lead === 0 && team !== offense);
  return wantsEnd === noEnds ? 'decline' : 'accept';
}
