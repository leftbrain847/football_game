/**
 * Drills for the Next gameplay controls (src/game/next/): each is a tutorial lesson (src/game/tutorial.ts) on the same
 * screen, one idea and a few seconds long, tried again at once after a miss. A drill shows only while its feature is
 * in force, so with Next gameplay off there are none. Pure.
 */
import { DEFAULT_GAME_CONFIG, type DeepPartial, type GameConfig, type KickPress, type LayeredConfig, type PlayState, type SimEvent } from '../../engine/src';
import { nextHas, type NextSettings } from './next';
import { kickDown, newGame, type KickTaken } from './session';
import { completedPass, DEFAULT_TUTORIAL, DRILL_TOUCH, drillOwn, lessonBase, SURE_MOVE, type DrillId, type LessonConfig, type TutorialConfig } from './tutorial';

/** The drills in groups: a tap on one plays it and then the rest of its group. */
export const DRILL_GROUPS = [
  { id: 'pass', title: 'Passing' },
  { id: 'line', title: 'At the line' },
  { id: 'run', title: 'With the ball' },
  { id: 'defense', title: 'On defense' },
  { id: 'kick', title: 'Kicking' },
] as const;
export type DrillGroup = (typeof DRILL_GROUPS)[number]['id'];

export interface NextDrill {
  group: DrillGroup;
  /** The Next feature it teaches (src/game/next/<id>.ts). */
  feature: string;
  /** It can only be done with the two-speed stick on (Settings, Running pace; on by default): no drill without it. */
  twoSpeedStick?: true;
  lesson: LessonConfig & { id: DrillId };
}

export const DRILL_COPY = { title: 'New moves', one: 'One quick drill', many: '{n} quick drills', pick: 'Pick one. The rest of its group comes after.' };

/** Your carrier kept his feet: a stumble he recovered from. */
export const keptHisFeet = (events: readonly SimEvent[]): boolean => events.some((e) => e.type === 'stumble' && e.phase === 'recover');

/** The pocket drill: the throw comes after the rush had time to get home (a passer who only stood there is sacked by now), from this close behind the line (he drops to about 5). */
export const STEP_UP = { heldMs: 2600, withinYds: 4.3 };

/** A completed pass he stepped up to buy: late, and from a stepped-up spot (drifting back is not it). */
export const steppedUp = (events: readonly SimEvent[], thrownFromYds: number | null): boolean =>
  completedPass(events) && thrownFromYds !== null && thrownFromYds <= STEP_UP.withinYds && events.some((e) => e.type === 'throw' && e.timeMs >= STEP_UP.heldMs);

/** A second move flowed out of the first, and won. */
export const chainedTwo = (events: readonly SimEvent[]): boolean => events.some((e) => e.type === 'move' && e.outcome === 'beat' && (e.chain ?? 0) > 0);
/** A hesitation froze a tackler. */
export const frozeHim = (events: readonly SimEvent[]): boolean => events.some((e) => e.type === 'hesitate' && e.froze);
/** You called for the ball at its highest, and he came down with it. */
export const wentUpForIt = (events: readonly SimEvent[]): boolean => {
  const said = events.filter((e) => e.type === 'catchCall' && e.by === 'person').at(-1);
  return said?.type === 'catchCall' && said.call === 'high' && events.some((e) => e.type === 'catch' && e.receiverId === said.receiverId);
};

/** A man had hold of him, and a move got him out. */
export const brokeFree = (events: readonly SimEvent[]): boolean => {
  const held = events.findIndex((e) => e.type === 'wrap');
  return held >= 0 && events.slice(held + 1).some((e) => e.type === 'move' && e.outcome === 'beat');
};
/** He dived for the goal line and nobody brought him down short of it. */
export const reachedIt = (events: readonly SimEvent[]): boolean => events.some((e) => e.type === 'reach' && e.line === 'goal') && !events.some((e) => e.type === 'tackle' || e.type === 'fumble');
/** No glancing hits: the hit in these drills is the one they are about. */
const NO_STUMBLE = { glance: 0, chance: 0, chanceBehind: 0, chanceDive: 0, minChance: 0, maxChance: 0 };

/** The route the play gives him in the hot-route drill. */
const CALLED = 'hitch';
/** He ran another route than the one called, and caught it. */
export const changedHisRoute = (events: readonly SimEvent[], _from: number | null, play: Partial<Pick<PlayState, 'disks'>>): boolean => {
  const him = play.disks?.find((d) => d.id === 'o1');
  return completedPass(events) && !!him?.routeId && him.routeId !== CALLED;
};

/** A rush move beat the man blocking you, first try: more than one is mashing, not timing. */
export const RUSH_TRIES = 1;
export const beatHisBlock = (events: readonly SimEvent[]): boolean => events.filter((e) => e.type === 'rushMove').slice(0, RUSH_TRIES).some((e) => e.type === 'rushMove' && e.made);

/** He faked a throw somebody bit on, then completed one. */
export const fakedHimOut = (events: readonly SimEvent[]): boolean => {
  const fake = events.findIndex((e) => e.type === 'pumpFake' && e.bit.length > 0);
  return fake >= 0 && completedPass(events.slice(fake));
};

/** The look-off drill: he has drifted at least this far from the ball's spot, yards, before he throws back the other way. */
export const LOOK_OFF = { driftYds: 0.5 };
/** He drifted one way and completed a pass on the other side. (He stands where he threw from until the whistle.) */
export const lookedThemOff = (events: readonly SimEvent[], _from: number | null, play: Partial<Pick<PlayState, 'disks' | 'spotX'>>): boolean => {
  const qb = play.disks?.find((d) => d.id === 'o0'), thrown = events.find((e) => e.type === 'throw');
  if (!qb || play.spotX === undefined || thrown?.type !== 'throw') return false;
  const drift = qb.pos.x - play.spotX;
  return Math.abs(drift) >= LOOK_OFF.driftYds && (thrown.target.x - play.spotX) * drift < 0 && completedPass(events);
};

/** The linebacker who comes in the Mike drill. */
const COMING = 'd2';
/** You named the man who came, and the pass got away. */
export const namedTheMike = (events: readonly SimEvent[], _from: number | null, play: Partial<Pick<PlayState, 'atLine'>>): boolean => play.atLine?.mike === COMING && completedPass(events);

/** Your hit landed, and was timed well enough to be a big one. */
export const bigHit = (events: readonly SimEvent[]): boolean => events.some((e) => e.type === 'dive' && e.made && e.how === 'bigHit');
/** You went up for the pick and came down with it. */
export const pickedIt = (events: readonly SimEvent[]): boolean => {
  const up = events.find((e) => e.type === 'jump' && e.how === 'pick');
  return up?.type === 'jump' && events.some((e) => e.type === 'interception' && e.defenderId === up.defenderId);
};

/** A rush move that turns on its timing alone: near the best moment it wins, else he has you. */
const TIMED = { base: 0, perPower: 0, perRating: 0, timing: 3, counter: 0, vsAnchor: 0 };


/** The second move of two, sent "at once": the first has slowed him, so the next man may still be most of a second away. */
const SURE_NEXT = { ...SURE_MOVE, window: { ...SURE_MOVE.window, toMs: 900 } };

export const NEXT_DRILLS: readonly NextDrill[] = [
  {
    group: 'run',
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
        // (At contact a man dead ahead has all of him and never clips: this lesson is staged on the plain tackle.)
        moves: { contact: { enabled: false } },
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
    group: 'pass',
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
        // The same rush every try: no stunts or changing moves here.
        // And the same step whether or not Running quarterback is on: its quicker feet would carry a long push over the line.
        next: { mq: { escape: { personUpShare: DEFAULT_GAME_CONFIG.qb.pocket.speedShare } }, ol: { enabled: true, rush: { enabled: false }, pocket: { edgeShedFactor: 1, inside: { shedFactor: 0 }, reach: { insideFactor: 0, pastFactor: 0 }, depth: { pastShedFactor: 0, deepFromYds: 4.4, deepShedPerYd: 12, maxShedFactor: 20 } } } },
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
  {
    group: 'pass',
    feature: 'qb',
    lesson: {
      id: 'pumpFake',
      title: 'Pump fake',
      step: 'Fake a throw',
      hike: 'The deep man is waiting on this throw. Tap HIKE, then press ↑ on the d-pad to fake it to him',
      hint: { touch: 'Press ↑ on the d-pad to fake. He bites: now throw it over him, on the dot', keys: 'Click ↑ on the d-pad to fake. He bites: now throw it over him (A)' },
      retry: 'Again. Fake (↑ on the d-pad), then a quick tap on the dot as soon as he steps up',
      carryHint: null,
      playId: 'drillFake',
      // On this snap the drill is fair on every difficulty: done right it works, done wrong it doesn't.
      setup: { seed: 2 },
      layer: {
        // One man going deep and one deep defender sitting on it. Thrown as it is, he has it; after a fake he is far too short.
        formation: { offenseCount: 2, defenseCount: 1, defenseBands: [{ depthYds: 12, weight: 1 }] },
        // A quick one, so that on every difficulty a throw he saw coming is his.
        defense: { coverage: 'zone', speedMultiplier: 1.15 },
        plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: 'drillFake', label: 'Go', type: 'pass', depth: 'deep', routes: { X: 'go' }, qbSlideId: null, fake: null, reads: ['X'] }] },
        next: { qb: { enabled: true, pump: { chance: 1, repeat: 1, awareness: 0, biteMs: 2500 } } },
      },
      onlyDot: 'o1', passYds: null, jukePasses: false, throwDrill: true,
      pump: true,
      passWhen: fakedHimOut,
      ghost: false, thumbs: false, frameYds: 20,
    },
  },
  {
    group: 'pass',
    feature: 'cv',
    lesson: {
      id: 'lookOff',
      title: 'Look him off',
      step: 'Move a defender with your eyes',
      hike: 'The deep man goes where your quarterback drifts. Tap HIKE, push the stick right at once, then throw left',
      hint: { touch: 'Push the stick right now. As soon as he goes that way, throw left, on the dot', keys: 'Drag the stick right with the mouse now. As soon as he goes that way, throw left (A)' },
      retry: 'Again. Push right as the ball is snapped, and throw left as soon as he moves',
      carryHint: null,
      playId: 'drillLook',
      // On this snap the drill is fair on every difficulty: done right it works, done wrong it doesn't.
      setup: { seed: 1 },
      layer: {
        // Two men going deep and one deep defender, nearer the one on the left. Stand still and from Legend up that throw is his; below, a soft one can still get there, and the drill asks for it again.
        formation: { offenseCount: 3, receiverRoles: ['WR', 'WR'], defenseCount: 1, defenseSpots: [{ x: -4, y: 13 }] },
        defense: { coverage: 'zone' },
        plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: 'drillLook', label: 'Two deep', type: 'pass', depth: 'deep', routes: { X: 'go', Z: 'go' }, qbSlideId: null, fake: null, reads: ['X', 'Z'] }] },
        // He goes a long way with the shoulders, so there is time to see it and throw. He reads nothing else: the passer leaving the pocket doesn't change his job.
        next: { cv: { enabled: true, eyes: { deepLeanYds: 24 }, plaster: { enabled: false } } },
      },
      onlyDot: 'o1', passYds: null, jukePasses: false, throwDrill: true,
      passWhen: lookedThemOff,
      ghost: false, thumbs: false, frameYds: 20,
    },
  },
  {
    group: 'run',
    feature: 'bc',
    lesson: {
      id: 'chain',
      title: 'Two in a row',
      step: 'Chain two moves',
      hint: { touch: 'As he closes, flick a juke (← or →). Then at once a spin (↙ or ↘)', keys: 'As he closes, juke (Q or E). Then at once a spin (R)' },
      retry: 'Again. Juke a little sooner, then a different move straight after',
      carryHint: null,
      playId: 'insideZone',
      setup: { yardsToGoal: 35 },
      layer: {
        // You, the back and two men, one close behind the other: the first move beats the first, the second the next.
        formation: { offenseCount: 2, receiverRoles: ['RB'], defenseCount: 2, defenseBands: [{ depthYds: 10, weight: 1 }, { depthYds: 13, weight: 1 }] },
        defense: { speedMultiplier: 0.9, pursuitRangeYds: 8 },
        yac: { maxMs: 12000 },
        moves: { touch: DRILL_TOUCH, moves: { juke: SURE_MOVE, spin: SURE_NEXT, truck: SURE_NEXT, stiffArm: SURE_NEXT, hurdle: SURE_NEXT } },
        next: { bc: { enabled: true, chain: { chance: 1 }, stumble: NO_STUMBLE } },
      },
      onlyDot: null, passYds: null, jukePasses: false, throwDrill: false,
      passWhen: chainedTwo,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'run',
    feature: 'bc',
    twoSpeedStick: true,
    lesson: {
      id: 'freeze',
      title: 'Freeze him',
      step: 'Freeze a tackler',
      hint: { touch: 'As you near him, ease the stick halfway for a moment, then push it all the way out', keys: 'Drag the stick with the mouse: as you near him, ease it halfway for a moment, then all the way out' },
      retry: 'Again. Ease the stick for a moment, close to him, then push out',
      carryHint: null,
      playId: 'insideZone',
      setup: { yardsToGoal: 30 },
      layer: {
        formation: { offenseCount: 2, receiverRoles: ['RB'], defenseCount: 1, defenseBands: [{ depthYds: 10, weight: 1 }] },
        defense: { speedMultiplier: 0.9, pursuitRangeYds: 5 },
        yac: { maxMs: 12000 },
        // Time it anywhere near him and he bites.
        next: { bc: { enabled: true, pace: { chance: 1, fullYps: 1000, maxChance: 1, maxMs: 1500, carrier: { agility: 0, elusiveness: 0 }, tackler: { awareness: 0 } } } },
      },
      onlyDot: null, passYds: null, jukePasses: false, throwDrill: false,
      passWhen: frozeHim,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'pass',
    feature: 'ct',
    lesson: {
      id: 'highBall',
      title: 'Go up for it',
      step: 'Win a jump ball',
      hike: 'He is covered. Let him run, throw it up, then ↑ on the d-pad (W). Tap HIKE',
      hint: { touch: 'Throw to him. While the ball is in the air, ↑ on the d-pad: he goes up for it', keys: 'Throw to him (A). While the ball is in the air, W: he goes up for it' },
      retry: 'Again. Throw, then ↑ on the d-pad before the ball gets there',
      carryHint: null,
      playId: 'drillFade',
      layer: {
        formation: { offenseCount: 2, defenseCount: 1 },
        plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: 'drillFade', label: 'Go', type: 'pass', depth: 'deep', routes: { X: 'go' }, qbSlideId: null, fake: null, reads: ['X'] }] },
        // Going up for it wins it; anything else and he doesn't come down with it.
        // The lessons' own rule (the nearest man has it) gives way to the real contest here, with no lucky tips, nothing jarred loose and his feet always down.
        resolution: DEFAULT_GAME_CONFIG.resolution,
        next: { ct: { enabled: true, calls: { high: { contested: 50, open: 50, ground: -50, reachScale: 4 }, secure: { contested: -50, open: -50, ground: 50, reachScale: 0.05 }, run: { contested: -50, open: -50, ground: 50, reachScale: 0.05 } }, auto: { highFromYds: 1000 }, tip: { chance: 0 }, feet: { minChance: 1, maxChance: 1, outYds: 3 }, hit: { chance: 0, perYps: 0, perHands: 0, perStrength: 0 } } },
      },
      onlyDot: 'o1', passYds: null, jukePasses: false, throwDrill: true,
      passWhen: wentUpForIt,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'run',
    feature: 'tk',
    lesson: {
      id: 'breakFree',
      title: 'Fight free',
      step: 'Break out of a tackle',
      hint: { touch: 'Run into him. The moment he has you, truck (↑) or spin (↙ or ↘) out of it', keys: 'Run into him. The moment he has you, truck (T) or spin (R) out of it' },
      retry: 'Again. Wait until he has hold of you, then truck or spin at once',
      carryHint: null,
      playId: 'insideZone',
      setup: { yardsToGoal: 30 },
      layer: {
        formation: { offenseCount: 2, receiverRoles: ['RB'], defenseCount: 1, defenseBands: [{ depthYds: 9, weight: 1 }] },
        defense: { speedMultiplier: 0.9, pursuitRangeYds: 8 },
        yac: { maxMs: 12000 },
        moves: { touch: DRILL_TOUCH, moves: { spin: SURE_MOVE, truck: SURE_MOVE, stiffArm: SURE_MOVE } },
        // He always wraps, and holds long enough to answer; a move then always works, waiting it out never does.
        next: {
          tk: { enabled: true, grip: { holdMs: 1100, spreadMs: 0, perEdgeMs: 0, maxMs: 1100, escape: 0, perEdgeEscape: 0, maxEscape: 0, moveFactor: 1 } },
          bc: { stumble: NO_STUMBLE },
        },
      },
      onlyDot: null, passYds: null, jukePasses: false, throwDrill: false,
      passWhen: brokeFree,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'run',
    feature: 'bc',
    lesson: {
      id: 'reach',
      title: 'Reach for it',
      step: 'Dive for the goal line',
      hint: { touch: 'Run for the goal line. Just short of it, ↑ on the d-pad: he dives and reaches', keys: 'Run for the goal line. Just short of it, T: he dives and reaches' },
      retry: 'Again. Wait until you are a step or two from the line, then ↑',
      carryHint: null,
      playId: 'insideZone',
      setup: { yardsToGoal: 8 },
      layer: {
        formation: { offenseCount: 2, receiverRoles: ['RB'], defenseCount: 0 },
        yac: { maxMs: 12000 },
        next: { bc: { enabled: true } },
      },
      onlyDot: null, passYds: null, jukePasses: false, throwDrill: false,
      passWhen: reachedIt,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'line',
    feature: 'ps',
    lesson: {
      id: 'hotRoute',
      title: 'Hot route',
      step: 'Change a route at the line',
      hike: 'Before the snap: flick your receiver up the field to send him deep. Then tap HIKE and hit him',
      hint: { touch: 'Now throw to him: tap his dot', keys: 'Now throw to him (A)' },
      retry: 'Again. Before HIKE, put your thumb on him and flick, then throw to him',
      carryHint: null,
      playId: 'drillHot',
      layer: {
        // You and one man, called on a short hitch, nobody covering.
        formation: { offenseCount: 2, defenseCount: 0 },
        plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: 'drillHot', label: 'Hitch', type: 'pass', depth: 'short', routes: { X: CALLED }, qbSlideId: null, fake: null, reads: ['X'] }] },
        next: { ps: { enabled: true } },
      },
      onlyDot: 'o1', passYds: null, jukePasses: false, throwDrill: true,
      hotRoute: true,
      passWhen: changedHisRoute,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'line',
    feature: 'ps',
    lesson: {
      id: 'mike',
      title: 'Name the Mike',
      step: 'Call out the blitzer',
      hike: 'One linebacker has walked up: he is coming. Tap him, so your line knows. Then tap HIKE',
      hint: { touch: 'Now throw, on the dot', keys: 'Now throw, on the dot (A)' },
      retry: 'Again. Before HIKE, tap the linebacker right behind their line. Then throw',
      carryHint: null,
      playId: 'drillMike',
      layer: {
        // Three linemen, two rushers and two linebackers: one up at the line who comes, one back who stays.
        formation: {
          offenseCount: 5, lineCount: 3, defenseCount: 4, defensePackageId: 'drillMike',
          defensePackages: [...DEFAULT_GAME_CONFIG.formation.defensePackages, { id: 'drillMike', label: 'Two and two', counts: { DL: 2, LB: 2, CB: 0, S: 0 } }],
          defenseSpots: [{ x: -2.5, y: 0 }, { x: 2.5, y: 0 }, { x: 0.8, y: 2 }, { x: 4, y: 7 }],
        },
        defense: { coverage: 'zone', duties: { [COMING]: { kind: 'pressure' }, d3: { kind: 'watch' } } },
        plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: 'drillMike', label: 'Dig', type: 'pass', depth: 'medium', routes: { X: 'dig' }, qbSlideId: null, fake: null, reads: ['X'] }] },
        // Named right, everybody is held; the wrong man named, somebody gets home.
        next: { ps: { enabled: true, protect: { mikeShedFactor: 0, countShedFactor: 0, missShedFactor: 20 } }, ol: { rush: { enabled: false } } },
      },
      onlyDot: 'o1', passYds: null, jukePasses: false, throwDrill: true,
      mike: true,
      passWhen: namedTheMike,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'defense',
    feature: 'du',
    lesson: {
      id: 'rush',
      title: 'Beat your block',
      step: 'Rush the passer',
      hint: { touch: 'You rush the passer. Swipe the d-pad sideways (swim) as the ring closes', keys: 'You rush the passer. Press A or D (swim) as the ring closes' },
      retry: 'Again. One try a play: wait for the ring to close, then swipe',
      carryHint: null,
      playId: 'drillRush',
      layer: {
        // You against one blocker, and a passer who holds it.
        formation: {
          offenseCount: 3, lineCount: 1, defenseCount: 1, defensePackageId: 'drillOne',
          defensePackages: [...DEFAULT_GAME_CONFIG.formation.defensePackages, { id: 'drillOne', label: 'One rusher', counts: { DL: 1, LB: 0, CB: 0, S: 0 } }],
        },
        plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: 'drillRush', label: 'Hitch', type: 'pass', depth: 'short', routes: { X: 'hitch' }, qbSlideId: null, fake: null, reads: ['X'] }] },
        sim: { pocketTimerMs: 4000 },
        next: { du: { enabled: true, rush: { moves: { swim: TIMED, rip: TIMED, spin: TIMED }, minChance: 0, maxChance: 1, repeat: 0, double: 0 }, getOff: { edge: 0 } } },
      },
      onlyDot: null, passYds: null, jukePasses: false, throwDrill: false,
      defend: 'd0',
      passWhen: beatHisBlock,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'defense',
    feature: 'du',
    lesson: {
      id: 'hit',
      title: 'Big hit',
      step: 'Time a hit',
      hint: { touch: 'He is coming at you. Leave the stick, and swipe ↑ on the d-pad as the ring closes', keys: 'He is coming at you. Don’t steer: W as the ring closes' },
      retry: 'Again. Too soon and you land on the ground: wait for the ring to close',
      carryHint: null,
      playId: 'insideZone',
      setup: { seed: 1, yardsToGoal: 40 },
      layer: {
        // You and a back running straight at you.
        formation: { offenseCount: 2, receiverRoles: ['RB'], defenseCount: 1, defenseBands: [{ depthYds: 11, weight: 1 }] },
        defense: { speedMultiplier: 0.8 },
        yac: { maxMs: 12000 },
        // The ring starts sooner, and its timing alone decides: near the moment it is a big hit, far from it you miss.
        next: { du: { enabled: true, hit: { rangeYds: 16, lungeMs: 450, windowMs: 240, worst: 0, best: 50, bigAt: 0.02 } }, bc: { stumble: NO_STUMBLE } },
      },
      onlyDot: null, passYds: null, jukePasses: false, throwDrill: false,
      defend: 'd0',
      passWhen: bigHit,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
  {
    group: 'defense',
    feature: 'du',
    lesson: {
      id: 'pick',
      title: 'Pick it off',
      step: 'Go up for the pick',
      hint: { touch: 'He throws at your man. Leave the stick, and swipe ↑ on the d-pad as the ring closes', keys: 'He throws at your man. Don’t steer: W as the ring closes' },
      retry: 'Again. Let the ball come: go up as the ring closes, not before',
      carryHint: null,
      playId: 'drillPick',
      layer: {
        // You on one receiver, and a soft throw at him.
        formation: { offenseCount: 2, defenseCount: 1 },
        plays: { entries: [...DEFAULT_GAME_CONFIG.plays.entries, { id: 'drillPick', label: 'Post', type: 'pass', depth: 'medium', routes: { X: 'post' }, qbSlideId: null, fake: null, reads: ['X'] }] },
        defender: { playBall: { rangeYds: 8, perHands: 0 } },
        // Up in time it is yours; up too soon, or not at all, it is his.
        resolution: { ...DEFAULT_GAME_CONFIG.resolution, interceptChance: 1 },
        next: { du: { enabled: true, jump: { pick: { bonus: 50, reachScale: 3, interceptChance: 1, earlyPenalty: 50 } } }, ct: { tip: { chance: 0 } } },
      },
      onlyDot: null, passYds: null, jukePasses: false, throwDrill: false,
      defend: 'd0',
      theirThrow: { atMs: 1000, receiverId: 'o1', speedYdsPerS: 14 },
      passWhen: pickedIt,
      ghost: false, thumbs: false, frameYds: 20,
    },
  },
  {
    group: 'kick',
    feature: 'ki',
    lesson: {
      id: 'kick',
      title: 'Field goal',
      step: 'Kick a field goal',
      hint: { touch: 'Hold to swing, slide to aim, let go in the gold', keys: 'Hold Space, aim with \u2190 \u2192, let go in the gold' },
      retry: 'Again. Let go when the bar is in the gold and the line is between the posts',
      carryHint: null,
      playId: 'insideZone',
      setup: { yardsToGoal: 20 },
      layer: {
        // Both elevens, for the line and the rush. Nobody blocks it, and the strike decides: good from a clean one, short or wide from a poor one.
        formation: DEFAULT_GAME_CONFIG.formation,
        specialTeams: { fieldGoal: { blockChance: 0 } },
        next: { ki: { enabled: true, meter: { evenPower: 0.13, evenAimYds: 2.4, driftShare: 0, place: { gain: 60, edgeGain: 60, minShift: -60 } } } },
      },
      onlyDot: null, passYds: null, jukePasses: false, throwDrill: false,
      kick: true,
      ghost: false, thumbs: false, frameYds: null,
    },
  },
];

/** A kick lesson's try, from its own spot, struck with this press (null: not struck by hand). `layers`: the features in force. */
export function drillKick(t: TutorialConfig, i: number, press: KickPress | null, layers: readonly DeepPartial<LayeredConfig>[] = []): KickTaken {
  const base: GameConfig = lessonBase(t, i), setup = { ...t.setup, ...t.lessons[i]!.setup };
  const g = newGame(setup.seed, base), drive = { ...g.series.drive, offense: 0 as const, down: 4, distance: setup.distance, yardsToGoal: setup.yardsToGoal };
  return kickDown({ ...g, series: { ...g.series, drive } }, base, { drivesPerTeam: 1 }, 'fieldGoal', null, undefined, [...layers, ...drillOwn(t.lessons[i]!), ...(press ? [{ next: { ki: { press } } }] : [])]);
}

/** The drills for the features in force, by group (`DRILL_GROUPS`), each group a tutorial of its own; groups with none are left out. */
export const drillGroups = (s: NextSettings, twoSpeedStick = false): { title: string; tutorial: TutorialConfig }[] =>
  DRILL_GROUPS.flatMap((g) => { const t = drillsFor(s, twoSpeedStick, NEXT_DRILLS.filter((d) => d.group === g.id)); return t ? [{ title: g.title, tutorial: t }] : []; });

/** The drills for the features in force, as a tutorial of their own (null: none to play). */
export function drillsFor(s: NextSettings, twoSpeedStick = false, drills: readonly NextDrill[] = NEXT_DRILLS, base: TutorialConfig = DEFAULT_TUTORIAL): TutorialConfig | null {
  const lessons = drills.filter((d) => nextHas(s, d.feature) && (twoSpeedStick || !d.twoSpeedStick)).map((d) => d.lesson);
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

