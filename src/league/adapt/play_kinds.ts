/**
 * The kinds of play a defense is drawn to answer: a program sorted by what it is (its run's hole, its engine concept,
 * its fake, how deep it throws), never by its name or id. One list, so what a defense says it is for
 * (`BaseDefense.answers`, ./defense_base.ts) and what it is practiced against speak of the same plays. Pure.
 */
import { conceptTypeOf } from './concept';
import { RUN_LIBRARY, conceptEntry, type PlayProgram } from './program';

export const PLAY_KINDS = ['runInside', 'runOutside', 'option', 'quick', 'dropback', 'deep', 'playAction', 'screen'] as const;
export type PlayKind = (typeof PLAY_KINDS)[number];

/** A run whose hole is at least this far from the ball (yards) goes outside: past the tackle, who stands 3.2 yards out. */
export const OUTSIDE_HOLE_YDS = 4;

/** What kind of play a program is. */
export function playKindOf(p: PlayProgram): PlayKind {
  const e = conceptEntry(p), type = e ? conceptTypeOf(e) : null;
  if (type === 'option') return 'option';
  if (type === 'wide') return 'runOutside';
  if (type === 'screen') return 'screen';
  if (p.kind === 'run') {
    const hole = p.run?.design?.hole ?? RUN_LIBRARY.find((r) => r.id === p.run?.runId)?.hole;
    return hole && Math.abs(hole.x) >= OUTSIDE_HOLE_YDS ? 'runOutside' : 'runInside';
  }
  if (type === 'shot' || p.pass?.fakeRunId) return 'playAction';
  return p.pass?.depth === 'short' ? 'quick' : p.pass?.depth === 'deep' ? 'deep' : 'dropback';
}
