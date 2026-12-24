/**
 * The d-pad while your pass is in the air (feature `ct`): up goes up for the ball, down secures it, a side catches it on
 * the run. Say nothing and the receiver picks for himself (engine `autoCatchCall`); the words show what he'll do. Pure.
 */
import type { CatchCall, CatchPlan } from '../../../engine/src';
import type { PadDirection } from '../pad_plays';

export interface CatchPadConfig {
  words: Record<CatchCall, string>;
  /** In front of the word in force: your call, or his own pick. */
  marks: Record<CatchPlan['by'], string>;
  /** Keys, lower case: none that means something else the moment he has it (pitches, moves). */
  keys: Record<string, CatchCall>;
}

export const DEFAULT_CATCH_PAD: CatchPadConfig = {
  words: { high: 'Go up', secure: 'Secure', run: 'Run' },
  marks: { person: '✓ ', auto: '• ' },
  keys: { i: 'high', k: 'secure', j: 'run', l: 'run' },
};

/** What a way on the d-pad asks for: up and its diagonals, down and its diagonals, else on the run. */
export const catchWay = (way: PadDirection): CatchCall => (way.startsWith('up') ? 'high' : way.startsWith('down') ? 'secure' : 'run');

/** The words round the d-pad, in the order of `ways`: one each for up, down and the sides, the one in force marked. */
export function catchPadWords(ways: readonly PadDirection[], plan: Pick<CatchPlan, 'call' | 'by'>, c: CatchPadConfig = DEFAULT_CATCH_PAD): string[] {
  return ways.map((way) => {
    if (way !== 'up' && way !== 'down' && way !== 'left' && way !== 'right') return '';
    const call = catchWay(way);
    return (call === plan.call ? c.marks[plan.by] : '') + c.words[call];
  });
}
