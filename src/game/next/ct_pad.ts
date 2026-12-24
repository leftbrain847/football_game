/**
 * The d-pad while your pass is in the air (feature `ct`): up goes up for the ball, down secures it, a side catches it on
 * the run. Say nothing and the receiver picks for himself (engine `autoCatchCall`); the words show what he'll do. Pure.
 */
import type { CatchCall, CatchPlan, SimEvent } from '../../../engine/src';
import type { PadDirection } from '../pad_plays';

export interface CatchPadConfig {
  words: Record<CatchCall, string>;
  /** In front of the word in force: your call, or his own pick. */
  marks: Record<CatchPlan['by'], string>;
  /** Words that pop at the catch. */
  pops: { toeIn: string; toeOut: string; jarred: string; tip: string; high: string };
  /** Keys, lower case: none that means something else the moment he has it (pitches, moves). */
  keys: Record<string, CatchCall>;
}

export const DEFAULT_CATCH_PAD: CatchPadConfig = {
  words: { high: 'Go up', secure: 'Secure', run: 'Run' },
  marks: { person: '✓ ', auto: '• ' },
  pops: { toeIn: 'Toe tap!', toeOut: 'Out of bounds', jarred: 'Jarred loose!', tip: 'Tipped!', high: 'Went up and got it!' },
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

/** The word for this tick's catch, if any, good or bad for the side with the ball (`mine`: yours; else turned round). */
export function catchCallout(events: readonly SimEvent[], mine: boolean, c: CatchPadConfig = DEFAULT_CATCH_PAD): { text: string; tone: 'good' | 'bad' } | null {
  const say = (text: string, good: boolean): { text: string; tone: 'good' | 'bad' } => ({ text, tone: good === mine ? 'good' : 'bad' });
  const caught = events.find((e) => e.type === 'catch');
  if (events.some((e) => e.type === 'tip')) return say(c.pops.tip, false);
  if (events.some((e) => e.type === 'jarred')) return say(c.pops.jarred, false);
  const toe = events.find((e) => e.type === 'toeTap');
  // A defender's own toe tap (an interception, or one he couldn't keep in) has its banner.
  if (toe?.type === 'toeTap' && toe.made && caught) return say(c.pops.toeIn, true);
  if (toe?.type === 'toeTap' && !toe.made) return say(c.pops.toeOut, false);
  const how = events.find((e) => e.type === 'catchCall');
  return caught && how?.type === 'catchCall' && how.call === 'high' && how.contested ? say(c.pops.high, true) : null;
}
