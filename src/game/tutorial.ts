/**
 * The first-run tutorial ("Your first snap"): four short plays on the real game screen, an easy ramp: the throw (the
 * slingshot onto a catch dot, to a hitch with nobody covering, after a few demo throws), a throw to a man on the move (a
 * 5-yard in, still uncovered), the read (two hitches, one defender sitting on one: throw to the other) and the carry (steer with the dial, juke). Each lesson
 * is a small-sided engine setup plus a pass rule; the screen plays it with the normal controls. Pure: the rules, the
 * setups and the done flag live here, the DOM and the clock in src/client/game.
 */
import {
  DEFAULT_GAME_CONFIG,
  deepMerge,
  resolveConfig,
  type DeepPartial,
  type GameConfig,
  type LayeredConfig,
  type PassPlayDef,
  type PlayDef,
  type PlayerInput,
  type PlaySetup,
  type PlayState,
  type ResolvedConfig,
  type SimEvent,
  type TouchConfig,
} from '../../engine/src';
import { YOU_PLAY } from './session';
import { DEFAULT_THROW_DEMO, type ThrowDemoConfig } from './throw_demo';
import type { ThrowControl } from './flick_throw';
import { DEFAULT_TWO_THUMBS, type TwoThumbsConfig } from './two_thumbs';

export type LessonId = 'throw' | 'in' | 'read' | 'run' | DrillId;
/** The Next gameplay drills (src/game/next_drills.ts). */
export type DrillId = 'stumble' | 'pocket' | 'chain' | 'freeze' | 'highBall' | 'breakFree' | 'reach' | 'hotRoute' | 'mike' | 'pumpFake' | 'lookOff' | 'rush' | 'hit' | 'pick' | 'kick';

export interface LessonConfig {
  id: LessonId;
  /** Shown over the field while the lesson is on. */
  title: string;
  /** Its line in the welcome card's list (src/client/tutorial.ts). */
  step: string;
  /** The one line of instruction (touch, and keyboard on a PC). */
  hint: { touch: string; keys: string };
  /** Its own words while it waits for HIKE (first try and retries): absent, the shared ones (`lessonHikeWords`). */
  hike?: string;
  /** Shown again after a miss. */
  retry: string;
  /** With the flick (the default throw control, src/game/flick_throw.ts): its own words; absent, `hint` and `retry` serve both. */
  flick?: { hint: { touch: string; keys: string }; retry: string };
  /** With tap to throw (the default, src/game/tap_throw.ts): its own words; absent, the flick's or `hint` and `retry` serve. */
  tap?: { hint: { touch: string; keys: string }; retry: string };
  /** Shown once the ball is caught (the run lesson's carry), or null to keep the hint. */
  carryHint: { touch: string; keys: string } | null;
  /** The play called and snapped at once (the field is live as soon as the lesson starts). */
  playId: string;
  /** Engine overrides on top of the small-sided base: head count, coverage, how long the carry lasts. */
  layer: DeepPartial<GameConfig>;
  /** Only this receiver's catch dot shows (null: every receiver's, lit by how open he is). */
  onlyDot: string | null;
  /** Passing yards from the line that also pass a carry lesson (with a juke); null = a catch is enough. */
  passYds: number | null;
  /** Overrides on the shared setup for this lesson (e.g. a longer field for the carry). */
  setup?: Partial<PlaySetup>;
  /** A move that beats the defender on the carry (juke, spin, stiff-arm, …) passes the lesson. */
  jukePasses: boolean;
  /** A throwing drill: only a completed forward pass passes it (a QB who tucks it and runs gets `words.qbRun`). */
  throwDrill: boolean;
  /**
   * A read (a throwing drill): the throw must go to a receiver no defender has in man coverage (the one he leaves). A
   * catch by the covered man is `covered`, not a pass: the engine's lead throw often beats one trailing defender, and the
   * drill teaches the read, not the odds. Absent = any completed pass.
   */
  leaveCovered?: boolean;
  /**
   * A drill on a Next control (src/game/next_drills.ts): passed when this says so of the play's events. `thrownFromYds`:
   * how far behind the line the passer let the ball go (null: no throw).
   */
  passWhen?: (events: readonly SimEvent[], thrownFromYds: number | null, play: Partial<Pick<PlayState, 'disks' | 'spotX' | 'atLine' | 'human'>>) => boolean;
  /** Before HIKE his route can be changed with a flick (`next.ps`); no lesson but this one allows a call at the line. */
  hotRoute?: true;
  /** Before HIKE the linebackers can be tapped to name the Mike (`next.ps`). */
  mike?: true;
  /** The d-pad fakes a throw while he holds the ball (`next.qb`); in no other lesson. */
  pump?: true;
  /** On defense: the defender you play. Their passer holds the ball (nobody throws it for him), and they snap it themselves. */
  defend?: string;
  /** On defense: their passer lets this one go, this long after the snap, at this speed (yd/s; soft, so there is time to go up for it). */
  theirThrow?: { atMs: number; receiverId: string; speedYdsPerS: number };
  /** No snap: a field goal from the lesson's spot, kicked on the meter (`drillKick`, src/game/next_drills.ts); good passes. */
  kick?: true;
  /** The demo throws before the first try (src/game/throw_demo.ts, once a run of the tutorial), then the ghost thumb until the first attempt. */
  ghost: boolean;
  /** Before this lesson's first snap (touch only): the two-thumbs card (src/game/two_thumbs.ts), tapped away to snap. */
  thumbs: boolean;
  /** The camera keeps every player up to this many yards past the line (null: every player on the field). */
  frameYds: number | null;
}


export interface TutorialConfig {
  /** localStorage key for "seen it" (any value means done). */
  storageKey: string;
  /** The small-sided base every lesson builds on (QB and receivers, no line, no rush). */
  base: DeepPartial<GameConfig>;
  setup: PlaySetup;
  lessons: LessonConfig[];
  /** The verdict stays up this long before the next play, ms. */
  verdictMs: number;
  /** The demo throws and the ghost thumb (a `ghost` lesson). */
  demo: ThrowDemoConfig;
  /** The game speed the tutorial always opens at, whatever is saved (J, 2026-12-05: "Have the tutorial always load at
   *  .5 speed regardless of saved settings"); the gear sheet changes it for that run only, never the saved one. */
  speed: number;
  /** The two-thumbs card's words (the run lesson's `thumbs`; the Controls sheet draws the same). */
  thumbs: TwoThumbsConfig;
  /** The (?) button pulses with this callout at the start, until it's tapped or the first lesson is passed. */
  helpCallout: string;
  /** How long the coaching note stays up after a lesson's whistle, ms (src/game/coach.ts). */
  noteMs: number;
  words: { hike: string; hikeFlick: string; hikeTap: string; hikePlace: string; qbRunDetailTap: string; qbRunDetailFlick: string; heading: string; pass: string; miss: string; ready: string; readyLine: string; skipTitle: string; skipDrill: string; skipAll: string; skipStay: string; play: string; again: string; learn: string; qbRun: string; qbRunDetail: string; covered: string; intro: string; tile: string };
}

/** RedZone's small-sided game (engine/test/helpers.ts SMALL_SIDED), with a QB who waits for you, and the receivers split
 *  closer in (19 yards from the sidelines, not 14) so a portrait phone frames the lesson with the players readable. */
const SMALL_SIDED: DeepPartial<GameConfig> = {
  formation: { offenseCount: 2, defenseCount: 1, lineCount: 0, defensePackageId: null, sidelineMarginYds: 19, defenseCountRange: { min: 0, max: 11 } },
  qbSlides: { defaultSlideId: 'hold' },
  defense: { man: { maxCushionYds: 1.5 }, speedMultiplier: 0.95, coverage: 'man' },
  yac: { maxMs: 700, tackle: { fallForwardYds: 0, marginYds: 0 }, carrier: { speedFactor: 0.95 } },
  sim: { pocketTimerMs: 8000 },
  resolution: { winner: 'nearest', groundScore: null, interceptChance: 1 },
  qb: { releaseMs: 0, reads: { enabled: false } },
};

/** A lesson's own pass play, the QB holding: a route for the receiver on the left (`X`: a one-receiver lesson's man), or a route per slot. */
function lessonPassPlay(id: string, label: string, route: string | PassPlayDef['routes']): PassPlayDef {
  const routes: PassPlayDef['routes'] = typeof route === 'string' ? { X: route } : route;
  return { id, label, type: 'pass', depth: 'short', routes, qbSlideId: null, fake: null, reads: Object.keys(routes) as PassPlayDef['reads'] };
}

/** The engine's book with a lesson's play added (the lesson calls it; nothing else changes). */
const withPlays = (...extra: PassPlayDef[]): PlayDef[] => [...DEFAULT_GAME_CONFIG.plays.entries, ...extra];

/**
 * A move that always beats the man closing on him, if it is made in time: in the last half second before he gets there
 * (the drill teaches the timing, not the odds). Sooner is wasted, and he is on you before the next.
 */
export const SURE_MOVE = { minChance: 1, maxChance: 1, window: { fromMs: 0, toMs: 500, slackMs: 1 } };
/**
 * Lessons and drills on moves (`moves.touch`): a truck or a stiff-arm lands when the two men touch, and a spin goes round
 * him. About 3.5 feet centre to centre is two men chest to chest; 1.35 yards to the side is clear of his shoulders. Games
 * don't have this: there a won truck lands about 5 feet away.
 */
export const DRILL_TOUCH: TouchConfig = { gapYds: 0.5, shoveMs: 200, roundYds: 1.35, roundMaxYds: 2, roundMinMs: 150, roundMaxMs: 450 };
/** The run lesson's moves under Ball carrier (`next.bc.chain`): no odds lost to a repeat or a chained move. */
const SURE_CHAIN = { chance: 1, repeatFactor: 1, repeatFloor: 1 };

export const DEFAULT_TUTORIAL: TutorialConfig = {
  storageKey: 'fg.tutorial.done',
  base: SMALL_SIDED,
  setup: { seed: 7, down: 1, distance: 10, yardsToGoal: 60 },
  lessons: [
    {
      // 1. No coverage: you and one receiver on the library's hitch (about 5 yards past the line, back to 4, and he stops). Just the throw.
      id: 'throw',
      title: 'Throw',
      step: 'Make a throw',
      hint: { touch: 'Thumb on the QB. Pull back away from the glowing dot. Let go', keys: 'Press on the QB, pull back away from the glowing dot and let go (or press A)' },
      retry: 'Not quite. Start on the QB, pull back away from the dot, let go',
      flick: {
        hint: { touch: 'Thumb on the throw stick, where HIKE was. Flick toward the glowing dot and lift on it. Faster flick, harder throw', keys: 'Press on the throw stick, flick toward the glowing dot and let go on it (or press A)' },
        retry: 'Not quite. Start on the throw stick, flick at the dot, lift on it. Too slow falls short',
      },
      tap: {
        hint: { touch: 'Tap the glowing dot. Hold for a bullet', keys: 'Click the glowing dot (or press A)' },
        retry: 'Not quite. Tap right on the glowing dot',
      },
      carryHint: null,
      playId: 'tutorialHitch',
      layer: { formation: { offenseCount: 2, defenseCount: 0 }, plays: { entries: withPlays(lessonPassPlay('tutorialHitch', 'Hitch', 'hitch')) } },
      onlyDot: 'o1',
      passYds: null,
      jukePasses: false,
      throwDrill: true,
      ghost: true,
      thumbs: false,
      frameYds: null,
    },
    {
      // 2. Still no coverage: he lines up on the left and runs a 5-yard in, across to the right. A throw to a man on the move.
      id: 'in',
      title: 'On the move',
      step: 'Hit a man on the move',
      hint: { touch: "He's running across. Let go on his dot", keys: "He's running across. Let go on his dot (or press A)" },
      retry: 'Again. Let go on his dot as he crosses',
      flick: {
        hint: { touch: "He's running across. Flick from the throw stick and lift on his dot", keys: "He's running across. Flick from the throw stick and let go on his dot (or press A)" },
        retry: 'Again. Flick a little faster and lift on his dot as he crosses',
      },
      tap: {
        hint: { touch: "He's running across. Tap his dot", keys: "He's running across. Click his dot (or press A)" },
        retry: 'Again. Tap his dot as he crosses',
      },
      carryHint: null,
      playId: 'tutorialIn',
      // The library's in as it is: 6 yards from where he stands, a yard off the ball, so he breaks 5 yards past the line.
      layer: { formation: { offenseCount: 2, defenseCount: 0 }, plays: { entries: withPlays(lessonPassPlay('tutorialIn', 'In', 'in')) } },
      onlyDot: 'o1',
      passYds: null,
      jukePasses: false,
      throwDrill: true,
      ghost: false,
      thumbs: false,
      frameYds: null,
    },
    {
      // 3. The read: two receivers on quick hitches, one each side (both settle about 5 yards past the line, inside the
      // numbers); one corner lined up 3 yards off the left man and sitting on him (man, head up, no cushion, no read
      // delay: lesson-local settings, the engine's defaults are unchanged). The right man is alone. Throw to him.
      id: 'read',
      title: 'Read',
      step: 'Read the defense',
      hint: { touch: 'One defender. He sits on one man. Throw to the other', keys: 'One defender. He sits on one man. Throw to the other (A or S)' },
      retry: 'He was covered. Throw to the man with nobody near him',
      carryHint: null,
      playId: 'tutorialHitches',
      layer: {
        formation: { offenseCount: 3, defenseAlignment: { cbDepthYds: 3 }, defensePackageId: 'tutorialCorner', defensePackages: [...DEFAULT_GAME_CONFIG.formation.defensePackages, { id: 'tutorialCorner', label: 'One corner', counts: { DL: 0, LB: 0, CB: 1, S: 0 } }] },
        defense: { reactionDelayMs: 0, man: { cushionYds: 0, maxCushionYds: 0, leverageYds: 0 } },
        plays: { entries: withPlays(lessonPassPlay('tutorialHitches', 'Hitches', { X: 'hitch', Z: 'hitch' })) },
      },
      onlyDot: null,
      passYds: null,
      jukePasses: false,
      throwDrill: true,
      leaveCovered: true,
      ghost: false,
      thumbs: false,
      frameYds: null,
    },
    {
      id: 'run',
      title: 'Oklahoma drill',
      step: 'Run through four tacklers',
      hint: { touch: 'Beat four men. One thumb steers, the other flicks: ← → juke, ↑ truck, ↖ ↗ stiff-arm, ↙ ↘ spin', keys: 'Beat four men. Q or E to juke, T to truck, W to stiff-arm, R to spin' },
      retry: 'Again. Make your move as he closes',
      carryHint: null,
      playId: 'insideZone',
      setup: { yardsToGoal: 80 },
      layer: {
        // You, the back and a defender every 20 yards. Each waits in your lane until you're close; any move made in time beats him.
        formation: { offenseCount: 2, receiverRoles: ['RB'], defenseCount: 4, defenseBands: [15, 35, 55, 75].map((depthYds) => ({ depthYds, weight: 1 })) },
        defense: { speedMultiplier: 0.9, pursuitRangeYds: 8 },
        yac: { maxMs: 30000 },
        // (At contact a juke pressed with no time for its hop fails: here every press in time works, so the lesson keeps the plain moves.)
        moves: { contact: { enabled: false }, touch: DRILL_TOUCH, stamina: { regenPerS: 10 }, moves: { juke: SURE_MOVE, spin: SURE_MOVE, truck: SURE_MOVE, stiffArm: SURE_MOVE, hurdle: SURE_MOVE } },
        // With Ball carrier on (lessons follow your switch) a sure move stays sure: the same one again, or one flowed
        // into, wins as often as the first, and a truck or stiff-arm that won doesn't trip him. `drillOwn` puts this over the feature's layer.
        next: { bc: { chain: SURE_CHAIN, stumble: { afterMove: { truck: 0, stiffArm: 0 } } } },
      },
      onlyDot: null,
      passYds: 80,
      jukePasses: false,
      throwDrill: false,
      ghost: false,
      thumbs: true,
      // The four tacklers stand 15 to 75 yards out: the first in frame with you; the rest come into it as you run.
      frameYds: 20,
    },
  ],
  verdictMs: 1100,
  demo: DEFAULT_THROW_DEMO,
  speed: 0.5,
  thumbs: DEFAULT_TWO_THUMBS,
  helpCallout: 'All controls are here',
  noteMs: 2600,
  words: {
    hike: 'Tap HIKE, in the middle of the d-pad, to snap',
    hikeFlick: 'Tap HIKE. Then flick from the throw stick, where HIKE was: lift = aim, speed = power. Slingshot: Settings',
    hikeTap: 'Tap HIKE on the d-pad. Then tap the glowing dot to throw there. Hold for a bullet',
    hikePlace: 'Tap HIKE on the d-pad. You can move the controls in Settings',
    qbRunDetailTap: 'Tap the dot to throw',
    qbRunDetailFlick: 'Flick from the throw stick and lift on the dot',
    heading: 'Your first snap',
    pass: 'Nice!',
    miss: 'Try again',
    ready: "You're ready",
    readyLine: 'Call the play. Read the field. Make the throw.',
    skipTitle: 'Skip',
    skipDrill: 'Skip this drill',
    skipAll: 'Skip the tutorial',
    skipStay: 'Keep going',
    // Where the button goes (src/client/tutorial.ts `onDone`).
    play: 'Main menu',
    again: 'Again',
    learn: 'Learn to play',
    qbRun: 'That was a run — this drill is a throw',
    qbRunDetail: 'Pull back and let go on the dot',
    covered: 'Covered',
    intro: 'Four quick plays and you’re ready for a game.',
    tile: 'Four quick plays',
  },
};

/** A lesson's hint and retry line for the throw control in use (the flick's own words where it has them). */
export function lessonWords(lesson: LessonConfig, control: ThrowControl): { hint: { touch: string; keys: string }; retry: string } {
  const own = control === 'tap' ? lesson.tap : control === 'flick' ? lesson.flick : undefined;
  return own ?? { hint: lesson.hint, retry: lesson.retry };
}

/** With the flick, a throwing lesson waits for you to tap HIKE (the real snap), so the lesson teaches it; else it snaps at once. */
export const lessonWaitsForHike = (lesson: Pick<LessonConfig, 'throwDrill'>, control: ThrowControl): boolean => control !== 'sling' && lesson.throwDrill;

/** The hint while a lesson waits for HIKE: lesson 1 teaches the flick, lesson 2 says the controls move; a retry or a later lesson, just HIKE. */
export function lessonHikeWords(lessonIx: number, missed: boolean, w: Pick<TutorialConfig['words'], 'hike' | 'hikeFlick' | 'hikeTap' | 'hikePlace'>, control: ThrowControl = 'flick'): string {
  if (missed) return w.hike;
  return lessonIx === 0 ? (control === 'tap' ? w.hikeTap : w.hikeFlick) : lessonIx === 1 ? w.hikePlace : w.hike;
}

/** A lesson's engine settings before you take the controls: the base the game screen's difficulty layer scales. */
export function lessonBase(t: TutorialConfig, i: number): GameConfig {
  const lesson = t.lessons[i];
  if (!lesson) throw new Error(`no lesson ${i}`);
  return deepMerge(DEFAULT_GAME_CONFIG, t.base, lesson.layer);
}

/** A Next drill's own feature numbers, over the feature layers too: some switch on with every number of theirs. */
export const drillOwn = (lesson: Pick<LessonConfig, 'layer'>): DeepPartial<LayeredConfig>[] => (lesson.layer.next ? [{ next: lesson.layer.next }] : []);

/** A lesson's engine config (you throw and you carry) and its setup. `extra`: layers on top (the game screen's difficulty layer). */
export function lessonPlay(t: TutorialConfig, i: number, extra: readonly DeepPartial<LayeredConfig>[] = []): { config: ResolvedConfig; setup: PlaySetup; lesson: LessonConfig } {
  const lesson = t.lessons[i];
  if (!lesson) throw new Error(`no lesson ${i}`);
  // On defense the man with the ball is theirs, and runs by himself.
  const yours = lesson.defend ? { qb: YOU_PLAY.qb! } : YOU_PLAY;
  return { config: resolveConfig(lessonBase(t, i), yours, ...extra, ...drillOwn(lesson)), setup: { ...t.setup, ...lesson.setup }, lesson };
}

/** Their pass in a lesson on defense, on the tick it goes (`LessonConfig.theirThrow`); null on every other. */
export function theirLessonThrow(lesson: Pick<LessonConfig, 'theirThrow'> | null, s: Pick<PlayState, 'phase' | 'ball' | 'yac' | 'timeMs' | 'snapTimeMs'>): PlayerInput | null {
  const T = lesson?.theirThrow;
  if (!T || s.phase !== 'live' || s.yac || s.ball.status !== 'held' || s.snapTimeMs === null || s.timeMs - s.snapTimeMs < T.atMs) return null;
  return { type: 'throw', receiverId: T.receiverId, speedYdsPerS: T.speedYdsPerS };
}

/** A completed forward pass, by the engine's events: a throw (no scramble before it), then that receiver's catch. */
export function completedPass(events: readonly SimEvent[]): boolean {
  const t = events.findIndex((e) => e.type === 'throw');
  if (t < 0) return false;
  const thrown = events[t] as Extract<SimEvent, { type: 'throw' }>;
  if (events.slice(0, t).some((e) => e.type === 'scramble')) return false;
  return events.slice(t + 1).some((e) => e.type === 'catch' && e.receiverId === thrown.receiverId);
}

/** How a lesson's play went: passed, missed, or (a throwing drill) the QB ran it instead of throwing. */
export type LessonVerdict = 'pass' | 'miss' | 'qbRun' | 'covered';

/** The receiver a throw went to (the play's first throw), or null. */
export function thrownTo(events: readonly SimEvent[]): string | null {
  const t = events.find((e) => e.type === 'throw') as Extract<SimEvent, { type: 'throw' }> | undefined;
  return t ? t.receiverId : null;
}

/** The receivers a defender has in man coverage (the assignments frozen at the snap). */
export function manCovered(play: Partial<Pick<PlayState, 'defense'>>): Set<string> {
  return new Set(Object.values(play.defense?.assignments ?? {}).flatMap((a) => (a.type === 'man' ? [a.targetId] : [])));
}

/**
 * The verdict on a finished lesson play. `events`: every event of the play (not just the last tick's). A throwing drill
 * passes only on a completed forward pass (a read, `leaveCovered`: to a man nobody covers; `play.defense` holds the
 * coverage); the carry needs a juke or `passYds`.
 */
export function lessonVerdict(lesson: LessonConfig, play: Pick<PlayState, 'result'> & Partial<Pick<PlayState, 'defense' | 'disks' | 'spotX' | 'atLine' | 'human'>>, events: readonly SimEvent[], juked: boolean, thrownFromYds: number | null = null): LessonVerdict {
  const ranIt = lesson.throwDrill && events.some((e) => e.type === 'scramble') && !events.some((e) => e.type === 'throw');
  // Only the kick itself passes a kick lesson (the screen says so).
  if (lesson.kick) return 'miss';
  if (lesson.passWhen) return lesson.passWhen(events, thrownFromYds, play) ? 'pass' : ranIt ? 'qbRun' : 'miss';
  const r = play.result;
  if (lesson.throwDrill) {
    if (completedPass(events)) return lesson.leaveCovered && manCovered(play).has(thrownTo(events) ?? '') ? 'covered' : 'pass';
    return ranIt ? 'qbRun' : 'miss';
  }
  if (!r || (r.outcome !== 'catch' && r.outcome !== 'touchdown' && r.outcome !== 'run')) return 'miss';
  if (lesson.passYds === null && !lesson.jukePasses) return 'pass';
  return (lesson.jukePasses && juked) || (lesson.passYds !== null && r.yards >= lesson.passYds) ? 'pass' : 'miss';
}

/** Did this finished play pass the lesson? (`lessonVerdict` is 'pass'; `play.events` must hold every event of the play.) */
export function lessonPassed(lesson: LessonConfig, play: Pick<PlayState, 'result' | 'events'> & Partial<Pick<PlayState, 'defense'>>, juked: boolean): boolean {
  return lessonVerdict(lesson, play, play.events, juked) === 'pass';
}

/** The players a lesson's camera keeps (the offense's frame, yards): everyone within its `frameYds` past the line. */
export function lessonKeep(lesson: Pick<LessonConfig, 'frameYds'>, view: { losY: number; players: readonly { pos: { x: number; y: number } }[] }): { x: number; y: number }[] {
  return view.players.filter((p) => lesson.frameYds === null || p.pos.y <= view.losY + lesson.frameYds).map((p) => p.pos);
}

/** Where the tutorial goes after a play: the same lesson again, the next, or the end card. */
/** Skip (J: "Skip drill / Skip all"): the next lesson (or the end card after the last), or out of the tutorial. */
export type SkipChoice = 'drill' | 'all';
export function afterSkip(t: TutorialConfig, i: number, choice: SkipChoice): { go: 'lesson'; i: number } | { go: 'ready' } | { go: 'menu' } {
  if (choice === 'all') return { go: 'menu' };
  const nx = nextLesson(t, i, true);
  return nx === 'done' ? { go: 'ready' } : { go: 'lesson', i: nx };
}

export function nextLesson(t: TutorialConfig, i: number, passed: boolean): number | 'done' {
  if (!passed) return i;
  return i + 1 >= t.lessons.length ? 'done' : i + 1;
}

export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** Has this browser finished (or skipped) the tutorial? No storage (blocked): treat it as done, so the menu still opens. */
export function tutorialDone(store: KeyValueStore | null, t: Pick<TutorialConfig, 'storageKey'> = DEFAULT_TUTORIAL): boolean {
  if (!store) return true;
  try {
    return store.getItem(t.storageKey) !== null;
  } catch {
    return true;
  }
}

export function markTutorialDone(store: KeyValueStore | null, t: Pick<TutorialConfig, 'storageKey'> = DEFAULT_TUTORIAL): void {
  try {
    store?.setItem(t.storageKey, '1');
  } catch {
    // Storage full or blocked: the tutorial shows again next time, which is harmless.
  }
}

/** The first screen on opening the app: the tutorial the first time, the title screen after. */
export const firstScreen = (store: KeyValueStore | null, t: Pick<TutorialConfig, 'storageKey'> = DEFAULT_TUTORIAL): 'tutorial' | 'menu' => (tutorialDone(store, t) ? 'menu' : 'tutorial');
