/**
 * Instructions you can read at a glance (J, 2026-12-31: the two-thumbs card works "because the game is paused, it teaches
 * one idea, and the picture shows where your thumbs go. Every new skill gets a card like it. During a play: four words at
 * most, beside the player or control they are about. After a miss: the same picture with the right answer lit up").
 *
 * One entry a lesson: its card (a line, and a picture of the phone: who is where, and each touch in order) and its words
 * in play (`cue`: up to `CUE_WORDS` words and what they stand beside). For a thumb and tap to throw, the controls in use;
 * keys keep the lessons' own lines. The running lesson's picture is the two-thumbs one (two_thumbs.ts). Pure: the
 * picture is drawn by src/client/game/glance.ts, the words placed by screen.ts.
 */
import { duBallCue, duRushCue, type PlayState, type ResolvedConfig, type Vec } from '../../engine/src';
import type { LessonConfig, LessonId } from './tutorial';
import type { ControlsSide } from './two_thumbs';

/** At most this many words in play. */
export const CUE_WORDS = 4;
/** The kick lesson's words, beside the gold on its meter: before you swing, and as the bar climbs. */
export const KICK_CUE = { hold: 'Hold to swing', go: 'Let go in gold' };
/** How far the words stand off what they are about, px: a control, a catch dot, a man; `steerPx` is the word over the stick. */
export const CUE_GAP = { control: 10, dot: 26, man: 40, steerPx: 24 } as const;
/** The picture's size (its own units): the field above, the two controls below. */
export const GLANCE_VIEW = { w: 300, h: 300, controlsY: 236, stickX: 72, padX: 228 } as const;

export type GlanceWay = 'up' | 'down' | 'left' | 'right';
/** One touch: a spot on the field, the middle of the d-pad (HIKE), a way on the d-pad, or a push of the stick. `key`: the one that decides it (lit after a miss). */
export type GlanceTouch =
  | { on: 'field'; at: [number, number]; flick?: GlanceWay; key?: true }
  | { on: 'hike'; key?: true }
  | { on: 'pad'; ways: readonly GlanceWay[]; /** The two ways that spin (down and to a side). */ spin?: true; key?: true }
  | { on: 'stick'; way: GlanceWay | 'ease'; key?: true }
  | { on: 'kick'; key?: true };

/** Who is on the picture's field (y down, the defense's end on top). `run` is where he goes, `then` where he breaks to. */
export interface GlanceMan { at: [number, number]; is: 'you' | 'mate' | 'foe'; run?: [number, number]; then?: [number, number] }

export interface GlanceCard {
  line: string;
  men: readonly GlanceMan[];
  /** The goal line, at this height; or the posts. */
  goalY?: number;
  posts?: true;
  /** A catch dot (always also the touch that taps it). A closing ring round a man. */
  ring?: [number, number];
  /** The arrow that shows which way he is falling. */
  lean?: { at: [number, number]; way: GlanceWay };
  /** In the order you make them. */
  touches: readonly GlanceTouch[];
}

/** What the words in play stand beside: the d-pad, the stick, a man by id, his catch dot, or the man closing on you. */
export type CueAt = { pad: true } | { stick: true } | { man: string } | { dot: string } | { nearest: true };
export interface PlayCue { text: string; at: CueAt }
/** What a cue may read: the play, its settings, and this lesson. */
export interface CueIn { play: PlayState; config: ResolvedConfig; lesson: Pick<LessonConfig, 'onlyDot' | 'defend'> }

export interface Glance {
  /** Null: the running lesson, whose picture is the two-thumbs card. */
  card: GlanceCard | null;
  /** The words now, or null for none. */
  cue: (i: CueIn) => PlayCue | null;
}

const PAD: CueAt = { pad: true }, STICK: CueAt = { stick: true }, NEAREST: CueAt = { nearest: true };
const HIKE: PlayCue = { text: 'Tap HIKE', at: PAD };
const QB = 'o0', MAN = 'o1';
const say = (text: string, at: CueAt): PlayCue => ({ text, at });
const holding = (s: PlayState): boolean => s.phase === 'live' && !s.yac && s.ball.status === 'held';
const carrier = (s: PlayState) => (s.phase === 'live' && s.yac ? s.disks.find((d) => d.id === s.yac!.carrierId) ?? null : null);
const depth = (s: PlayState): number => s.losY - (s.disks.find((d) => d.id === QB)?.pos.y ?? s.losY);
/** A pass lesson's words: HIKE, then `then` while he holds the ball. */
const pass = (then: (i: CueIn) => PlayCue | null) => (i: CueIn): PlayCue | null => (i.play.phase === 'presnap' ? HIKE : holding(i.play) ? then(i) : null);
/** The nearest tackler still in front of the carrier and not beaten, and how far off he is, yards (none: null). */
export function closest(s: PlayState, c: { pos: Vec }): { id: string; yds: number } | null {
  let best: { id: string; yds: number } | null = null;
  for (const d of s.disks) {
    if (d.side !== 'defense' || d.pos.y <= c.pos.y || (d.stunUntilMs !== null && d.stunUntilMs > s.timeMs)) continue;
    const yds = Math.hypot(d.pos.x - c.pos.x, d.pos.y - c.pos.y);
    if (!best || yds < best.yds) best = { id: d.id, yds };
  }
  return best;
}
const near = (s: PlayState, c: { pos: Vec }): number => closest(s, c)?.yds ?? Infinity;
/** A man is in the picture from about here: words beside one far downfield would stand over nothing. */
const IN_VIEW_YDS = 14;
/** Close enough to be told what comes next: about a second away at the lessons' half speed. */
const WARN_YDS = 6;
const onMan = (text: string) => (s: PlayState, c: { pos: Vec }): PlayCue | null => (near(s, c) <= IN_VIEW_YDS ? say(text, NEAREST) : null);
/** On defense: wait for the ring, then swipe (`GO_MS` before the best moment, a thumb's time to answer at the lessons' half speed). */
const GO_MS = 220;
const onRing = (go: string, best: (i: CueIn) => number | null) => (i: CueIn): PlayCue | null => {
  const ms = i.play.phase === 'live' ? best(i) : null;
  return ms === null ? null : ms > GO_MS ? say('Wait for the ring', PAD) : say(go, PAD);
};
const ballBest = (i: CueIn): number | null => duBallCue(i.play, i.config)?.bestInMs ?? null;

const DOT_Y = 92, YOU: GlanceMan = { at: [150, 168], is: 'you' };
const RUNNER: GlanceMan = { at: [150, 160], is: 'you', run: [150, 128] };

export const GLANCES: Readonly<Record<LessonId, Glance>> = {
  throw: {
    card: { line: 'Tap HIKE. Then tap the glowing dot.', men: [YOU, { at: [86, 146], is: 'mate', run: [86, DOT_Y + 14] }], touches: [{ on: 'hike' }, { on: 'field', at: [86, DOT_Y], key: true }] },
    cue: pass(() => say('Tap the dot', { dot: MAN })),
  },
  in: {
    card: { line: 'He runs across. Tap his dot.', men: [YOU, { at: [72, 146], is: 'mate', run: [72, DOT_Y], then: [156, DOT_Y] }], touches: [{ on: 'hike' }, { on: 'field', at: [176, DOT_Y], key: true }] },
    cue: pass(() => say('Tap his dot', { dot: MAN })),
  },
  read: {
    card: { line: 'One man is covered. Throw to the other.', men: [YOU, { at: [70, 146], is: 'mate', run: [70, DOT_Y + 14] }, { at: [70, 74], is: 'foe' }, { at: [230, 146], is: 'mate', run: [230, DOT_Y + 14] }], touches: [{ on: 'hike' }, { on: 'field', at: [230, DOT_Y], key: true }] },
    cue: pass(() => say('Find the open man', { man: QB })),
  },
  run: {
    card: null,
    cue: ({ play }) => { const c = carrier(play); return c && onMan('Flick as he closes')(play, c); },
  },
  stumble: {
    card: { line: 'He will clip you. Push the way the arrow points.', men: [RUNNER, { at: [150, 84], is: 'foe' }], lean: { at: [150, 128], way: 'right' }, touches: [{ on: 'stick', way: 'right', key: true }] },
    cue: ({ play }) => {
      const c = carrier(play);
      if (!c) return null;
      if (play.stumble) return play.stumble.graceUntilMs === undefined ? say('Follow the arrow', STICK) : null;
      // Before he is clipped, where to look: the arrow is up for a moment only.
      return near(play, c) <= WARN_YDS ? say('Watch for the arrow', STICK) : onMan('Run at him')(play, c);
    },
  },
  pocket: {
    card: { line: 'Step up. Let them run by. Then throw.', men: [{ at: [150, 168], is: 'you', run: [150, 136] }, { at: [92, 128], is: 'foe', run: [96, 176] }, { at: [208, 128], is: 'foe', run: [204, 176] }, { at: [70, 110], is: 'mate', run: [70, 52], then: [130, 52] }], touches: [{ on: 'hike' }, { on: 'stick', way: 'up', key: true }, { on: 'field', at: [150, 52] }] },
    cue: pass(({ play }) => (play.snapTimeMs !== null && play.timeMs - play.snapTimeMs < 700 ? null : play.timeMs >= 2600 ? say('Now throw', { dot: MAN }) : depth(play) > 4 ? say('Step up', STICK) : say('Wait', { man: QB }))),
  },
  pumpFake: {
    card: { line: 'Fake with ↑. He bites. Throw over him.', men: [YOU, { at: [80, 146], is: 'mate', run: [80, 48] }, { at: [120, 72], is: 'foe', run: [104, 112] }], touches: [{ on: 'hike' }, { on: 'pad', ways: ['up'], key: true }, { on: 'field', at: [80, 34] }] },
    cue: pass(({ play }) => (play.qb.pump ? say('Throw it now', { dot: MAN }) : say('Press ↑ to fake', PAD))),
  },
  lookOff: {
    card: { line: 'He goes where you drift. Drift right, throw left.', men: [{ at: [150, 168], is: 'you', run: [186, 168] }, { at: [70, 146], is: 'mate', run: [70, 56] }, { at: [230, 146], is: 'mate', run: [230, 56] }, { at: [130, 62], is: 'foe', run: [190, 62] }], touches: [{ on: 'hike' }, { on: 'stick', way: 'right', key: true }, { on: 'field', at: [70, 42] }] },
    cue: pass(({ play }) => {
      const qb = play.disks.find((d) => d.id === QB);
      return qb && qb.pos.x - play.spotX >= 0.5 ? say('Now throw left', { dot: MAN }) : say('Push right', STICK);
    }),
  },
  chain: {
    card: { line: 'Juke the first man. Spin off the second.', men: [RUNNER, { at: [142, 92], is: 'foe' }, { at: [166, 56], is: 'foe' }], touches: [{ on: 'pad', ways: ['left', 'right'] }, { on: 'pad', ways: [], spin: true, key: true }] },
    cue: ({ play }) => {
      const c = carrier(play), used = play.moves?.active?.kind;
      if (!c || used === 'spin') return null;
      return used ? say('Now spin', PAD) : onMan('Juke as he closes')(play, c);
    },
  },
  freeze: {
    card: { line: 'Close to him, ease the stick. Then push again.', men: [RUNNER, { at: [150, 84], is: 'foe' }], touches: [{ on: 'stick', way: 'ease', key: true }, { on: 'stick', way: 'up' }] },
    cue: ({ play }) => {
      const c = carrier(play);
      // Done once he has frozen.
      if (!c || play.bc?.freeze) return null;
      if (near(play, c) > 7) return onMan('Run at him')(play, c);
      return play.pace !== undefined ? say('Now push out', STICK) : say('Ease off now', STICK);
    },
  },
  highBall: {
    card: { line: 'Throw it up. Press ↑ while it flies.', men: [YOU, { at: [86, 146], is: 'mate', run: [86, 52] }, { at: [104, 60], is: 'foe' }], touches: [{ on: 'hike' }, { on: 'field', at: [86, 38] }, { on: 'pad', ways: ['up'], key: true }] },
    cue: (i) => (i.play.phase === 'live' && i.play.ball.status === 'inFlight' ? say('Press ↑ now', PAD) : pass(() => say('Tap his dot', { dot: MAN }))(i)),
  },
  breakFree: {
    card: { line: 'The moment he grabs you, truck or spin.', men: [{ at: [150, 124], is: 'you' }, { at: [150, 98], is: 'foe' }], touches: [{ on: 'stick', way: 'up' }, { on: 'pad', ways: ['up'], spin: true, key: true }] },
    cue: ({ play }) => { const c = carrier(play); return !c ? null : play.yac?.grip ? say('Truck or spin!', PAD) : onMan('Run into him')(play, c); },
  },
  reach: {
    card: { line: 'One step short of the line, press ↑.', men: [{ at: [150, 160], is: 'you', run: [150, 96] }], goalY: 74, touches: [{ on: 'stick', way: 'up' }, { on: 'pad', ways: ['up'], key: true }] },
    cue: ({ play, config }) => {
      const c = carrier(play);
      if (!c || play.reach) return null;
      const left = config.sport.field.endZoneYds + config.sport.field.lengthYds - c.pos.y;
      return left <= config.next.bc.reach.rangeYds ? say('Press ↑ now', PAD) : left <= WARN_YDS ? say('Get ready to dive', PAD) : say('Run for the line', { man: c.id });
    },
  },
  hotRoute: {
    card: { line: 'Flick him upfield. Then HIKE and throw.', men: [YOU, { at: [86, 146], is: 'mate', run: [86, 50] }], touches: [{ on: 'field', at: [86, 146], flick: 'up', key: true }, { on: 'hike' }, { on: 'field', at: [86, 36] }] },
    cue: ({ play }) => {
      const him = play.disks.find((d) => d.id === MAN);
      return play.phase === 'presnap' ? (him?.routeId === 'hitch' || !him?.routeId ? say('Flick him upfield', { man: MAN }) : HIKE) : holding(play) ? say('Tap his dot', { dot: MAN }) : null;
    },
  },
  mike: {
    card: { line: 'Tap the man who walked up. Then HIKE and throw.', men: [YOU, { at: [120, 104], is: 'foe' }, { at: [180, 104], is: 'foe' }, { at: [156, 80], is: 'foe' }, { at: [206, 40], is: 'foe' }, { at: [60, 146], is: 'mate', run: [60, 66] }], touches: [{ on: 'field', at: [156, 80], key: true }, { on: 'hike' }, { on: 'field', at: [60, 52] }] },
    cue: ({ play }) => (play.phase === 'presnap' ? (play.atLine?.mike === 'd2' ? HIKE : say('Tap the blitzer', { man: 'd2' })) : holding(play) ? say('Tap the dot', { dot: MAN }) : null),
  },
  rush: {
    card: { line: 'As the ring closes, swipe sideways.', men: [{ at: [150, 84], is: 'you' }, { at: [150, 112], is: 'foe' }, { at: [150, 160], is: 'foe' }], ring: [150, 112], touches: [{ on: 'pad', ways: ['left', 'right'], key: true }] },
    cue: onRing('Swipe sideways now', (i) => { const c = duRushCue(i.play, i.config); return c?.ready ? c.bestInMs : null; }),
  },
  hit: {
    card: { line: 'Leave the stick. Swipe ↑ as the ring closes.', men: [{ at: [150, 74], is: 'you' }, { at: [150, 158], is: 'foe', run: [150, 112] }], ring: [150, 158], touches: [{ on: 'pad', ways: ['up'], key: true }] },
    cue: onRing('Swipe ↑ now', ballBest),
  },
  pick: {
    card: { line: 'Leave the stick. Swipe ↑ as the ring closes.', men: [{ at: [168, 78], is: 'you' }, { at: [132, 78], is: 'foe' }, { at: [150, 164], is: 'foe' }], ring: [150, 58], touches: [{ on: 'pad', ways: ['up'], key: true }] },
    cue: onRing('Swipe ↑ now', ballBest),
  },
  kick: {
    card: { line: 'Hold. Slide to aim. Let go in the gold.', men: [{ at: [150, 168], is: 'you' }], posts: true, touches: [{ on: 'kick', key: true }] },
    cue: () => null,
  },
};

/** Words that name a side of the picture, for the mirrored controls: the picture's field is never mirrored, so only the controls move. */
export const controlX = (which: 'stick' | 'pad', side: ControlsSide): number => ((which === 'stick') === (side === 'stickLeft') ? GLANCE_VIEW.stickX : GLANCE_VIEW.padX);

/**
 * Where the words go: centred over the spot they are about, `gap` above it, or under it with no room above; kept whole
 * inside the screen between `top` and `bottom`. `tail`: how far along the box the pointer sits, so it stays on the spot.
 */
export function placeCue(at: Vec, box: { w: number; h: number }, screen: { w: number; h: number; top: number; bottom: number }, gap: number, edge = 8): { x: number; y: number; tail: number; under: boolean } {
  const x = Math.max(edge, Math.min(screen.w - edge - box.w, at.x - box.w / 2));
  const over = at.y - gap - box.h, under = over < screen.top;
  const y = Math.max(screen.top, Math.min(screen.bottom - box.h, under ? at.y + gap : over));
  return { x, y, tail: Math.max(14, Math.min(box.w - 14, at.x - x)), under };
}
