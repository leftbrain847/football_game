/**
 * Drills for the Next gameplay controls (src/game/next/): each is a tutorial lesson (src/game/tutorial.ts) on the same
 * screen, one idea and a few seconds long, tried again at once after a miss. A drill shows only while its feature is
 * in force, so with Next gameplay off there are none. Pure.
 */
import { DEFAULT_GAME_CONFIG, type SimEvent } from '../../engine/src';
import { nextHas, type NextSettings } from './next';
import { completedPass, DEFAULT_TUTORIAL, type DrillId, type LessonConfig, type TutorialConfig } from './tutorial';

export interface NextDrill {
  /** The Next feature it teaches (src/game/next/<id>.ts). */
  feature: string;
  lesson: LessonConfig & { id: DrillId };
}

export const DRILL_COPY = { title: 'New moves', one: 'One quick drill', many: '{n} quick drills' };

/** Your carrier kept his feet: a stumble he recovered from. */
export const keptHisFeet = (events: readonly SimEvent[]): boolean => events.some((e) => e.type === 'stumble' && e.phase === 'recover');

/** The pocket drill: the throw comes after the rush had time to get home (a passer who only stood there is sacked by now), from this close behind the line (he drops to about 5). */
export const STEP_UP = { heldMs: 2600, withinYds: 4.3 };

/** A completed pass he stepped up to buy: late, and from a stepped-up spot (drifting back is not it). */
export const steppedUp = (events: readonly SimEvent[], thrownFromYds: number | null): boolean =>
  completedPass(events) && thrownFromYds !== null && thrownFromYds <= STEP_UP.withinYds && events.some((e) => e.type === 'throw' && e.timeMs >= STEP_UP.heldMs);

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
  {
    feature: 'ol',
    lesson: {
      id: 'pocket',
      title: 'Step up',
      step: 'Step up in the pocket',
      hike: 'The rush will come round you. Step up a little with the stick, let it run by, then throw. Tap HIKE',
      hint: { touch: 'Push the stick up a little, then let go. Wait for the rush to run by, then throw', keys: 'Drag the stick up a little with the mouse, then let go. Wait for the rush to run by, then throw (A)' },
      retry: 'Again. Step up a bit further, wait for the rush to run by, then throw',
      carryHint: null,
      playId: 'drillPocket',
      // This snap's edge gets off his block in time to sack a passer who stands still, on every difficulty.
      setup: { seed: 6 },
      layer: {
        // The five in front of you against four rushers, and one man open on a dig.
        formation: {
          offenseCount: 7, lineCount: 5, defenseCount: 4, defensePackageId: 'drillFour',
          defensePackages: [...DEFAULT_GAME_CONFIG.formation.defensePackages, { id: 'drillFour', label: 'Four rushers', counts: { DL: 4, LB: 0, CB: 0, S: 0 } }],
        },
        plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: 'drillPocket', label: 'Dig', type: 'pass', depth: 'medium', routes: { X: 'dig' }, qbSlideId: null, fake: null, reads: ['X'] }] },
        // Only the edges can get home, and an edge you have stepped up past is out of it.
        next: { ol: { enabled: true, pocket: { edgeShedFactor: 1, inside: { shedFactor: 0 }, reach: { insideFactor: 0, pastFactor: 0 }, depth: { pastShedFactor: 0, deepFromYds: 4.4, deepShedPerYd: 12, maxShedFactor: 20 } } } },
      },
      onlyDot: 'o1',
      passYds: null,
      jukePasses: false,
      throwDrill: true,
      passWhen: steppedUp,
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

