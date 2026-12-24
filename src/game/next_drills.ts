/**
 * Drills for the Next gameplay controls (src/game/next/): each is a tutorial lesson (src/game/tutorial.ts) on the same
 * screen, one idea and a few seconds long, tried again at once after a miss. A drill shows only while its feature is
 * in force, so with Next gameplay off there are none. Pure.
 */
import type { SimEvent } from '../../engine/src';
import { nextHas, type NextSettings } from './next';
import { DEFAULT_TUTORIAL, type DrillId, type LessonConfig, type TutorialConfig } from './tutorial';

export interface NextDrill {
  /** The Next feature it teaches (src/game/next/<id>.ts). */
  feature: string;
  lesson: LessonConfig & { id: DrillId };
}

export const DRILL_COPY = { title: 'New moves', one: 'One quick drill', many: '{n} quick drills' };

/** Your carrier kept his feet: a stumble he recovered from. */
export const keptHisFeet = (events: readonly SimEvent[]): boolean => events.some((e) => e.type === 'stumble' && e.phase === 'recover');

export const NEXT_DRILLS: readonly NextDrill[] = [
  {
    feature: 'bc',
    lesson: {
      id: 'stumble',
      title: 'Keep your feet',
      step: 'Save a stumble',
      hint: { touch: 'Run at him. He will clip you: push the stick the way the arrow points', keys: 'Run at him. He will clip you: hold the arrow keys the way the arrow points' },
      retry: 'Again. Push the way the arrow points, and hold it',
      carryHint: null,
      playId: 'insideZone',
      setup: { yardsToGoal: 25 },
      layer: {
        // You, the back and one man in your lane, waiting until you are close.
        formation: { offenseCount: 2, receiverRoles: ['RB'], defenseCount: 1, defenseBands: [{ depthYds: 9, weight: 1 }] },
        defense: { speedMultiplier: 0.9, pursuitRangeYds: 8 },
        yac: { maxMs: 12000 },
        // Every tackle only clips him, and it throws him so far across that running straight on won't save him: the arrow will.
        next: { bc: { enabled: true, stumble: { glance: 100, glanceFromReach: 0, leanAcross: 4, graceMs: 4000 } } },
      },
      onlyDot: null,
      passYds: null,
      jukePasses: false,
      throwDrill: false,
      passWhen: keptHisFeet,
      ghost: false,
      thumbs: false,
      frameYds: null,
    },
  },
];

/** The drills for the features in force, as a tutorial of their own (null: none to play). */
export function drillsFor(s: NextSettings, drills: readonly NextDrill[] = NEXT_DRILLS, base: TutorialConfig = DEFAULT_TUTORIAL): TutorialConfig | null {
  const lessons = drills.filter((d) => nextHas(s, d.feature)).map((d) => d.lesson);
  if (lessons.length === 0) return null;
  return {
    ...base,
    storageKey: 'fg.next_drills.done',
    lessons,
    words: { ...base.words, heading: DRILL_COPY.title, ready: 'Drills done', readyLine: 'Now try it in a game.', play: 'Done', skipAll: 'Leave the drills' },
  };
}

/** The menu tile's line. */
export const drillsTile = (t: Pick<TutorialConfig, 'lessons'>): string => (t.lessons.length === 1 ? DRILL_COPY.one : DRILL_COPY.many.replace('{n}', String(t.lessons.length)));

