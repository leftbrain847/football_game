/**
 * A finished snap, looked back at: any moment of it, who each man was up against then, and what each eligible man was
 * worth if thrown to. It keeps the play states it is shown (they are never changed, so that costs nothing). No DOM.
 */
import type { PlayState, ResolvedConfig } from '../../../../engine/src';
import type { Situation } from '../situation';
import { RECORD, type RecordConfig } from './config';
import { matchesAt } from './match';
import { Measuring } from './measure';
import { canThrow, targetsAt, type MeasureOptions } from './targets';
import type { Matches, MatchupId, Target, Why } from './types';

export const MATCHUP_WORDS: Record<MatchupId, readonly [first: string, second: string]> = {
  run_block: ['run blocking', 'fighting a run block'],
  pass_block: ['pass blocking', 'fighting a pass block'],
  coverage: ['getting open from', 'covering'],
  passer: ['watching the rush of', 'rushing'],
  at_ball: ['going up for the ball with', 'going for the ball with'],
  tackle: ['running at', 'tackling'],
};
export const WHY_WORDS: Record<Why, string> = {
  engaged: 'locked up', assigned: 'his man on the call', help: 'helping', in_way: 'in his way', nearest: 'the nearest', free: 'nobody between them',
  man: 'his man in man coverage', zone_has: 'in his zone', zone_near: 'nearest his zone', spy: 'watching him', clock: 'no rush: only the clock', rally: 'closing on the throw',
  handing_off: 'handing it off', handed_off: 'handed it off: his job is done', threw: 'threw it: his job is done', ball_gone: 'the ball is gone: none of the six matchups', nobody: 'nobody to match with', loose: 'the ball is loose', over: 'the play is over',
};

export class SnapFilm {
  readonly states: PlayState[] = [];
  private matched: Matches[] = [];
  private measured = new Map<number, Measuring>();
  constructor(readonly config: ResolvedConfig, readonly sit: Situation, private measure: MeasureOptions = {}, private c: RecordConfig = RECORD) {}

  /** The state after each engine step, from the snap on. The same state twice is taken once. */
  see(s: PlayState): void {
    if (s.phase === 'presnap' || s === this.states[this.states.length - 1]) return;
    this.matched.push(matchesAt(s, this.config, this.matched[this.matched.length - 1], this.c));
    this.states.push(s);
  }
  /** Where to open it: the last moment the passer could still throw, else the middle of the play. */
  get opening(): number {
    for (let i = this.states.length - 1; i >= 0; i--) if (canThrow(this.states[i]!)) return i;
    return Math.floor(this.states.length / 2);
  }
  matches(i: number): Matches { return this.matched[i]!; }
  targets(i: number): Target[] {
    const got = this.measured.get(i)?.done ?? {};
    return targetsAt(this.states[i]!, this.config, this.sit).map((t) => (got[t.id] ? { ...t, measured: got[t.id]! } : t));
  }
  /** The throws from that moment, to be played out a few at a time. */
  measuring(i: number): Measuring {
    let m = this.measured.get(i);
    if (!m) this.measured.set(i, (m = new Measuring(this.states[i]!, this.config, this.sit, targetsAt(this.states[i]!, this.config, this.sit).map((t) => t.id), this.measure, this.c)));
    return m;
  }
}
