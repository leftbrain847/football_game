/**
 * The d-pad on defense, with "Your defender" on (lane DU): a swipe on it (or a flick anywhere off the stick) is the move
 * for the moment: a rush move while your man is blocked, up for the pick or down to knock a ball away, a hit on the man
 * with it, hands up as he throws. A press on an arm with a word on it is that word's move; a tap in the middle is the
 * one-button play the big button made before.
 *
 * Pure: no DOM, no clock. Screen px are CSS px, y down.
 */
import { duBallMoves, duRushCue, type DefenderAction, type PlayerInput, type PlayState, type ResolvedConfig, type Vec } from '../../../engine/src';
import { RUSH_MOVES, type DefMove } from '../../../engine/src/config/next/du';
import { DEFAULT_CAMERA_DIAL, screenToField } from '../camera_dial';
import { keyLabel, type HelpRow, type HelpSection } from '../help';
import { PAD_ARMS, type PadArm, type PadArmSpec } from '../flick_pad';
import { DEFAULT_PAD_SWIPE, PAD_WAYS, padWay, type PadSwipeConfig } from '../pad_swipe';

/** Moves by the way that asks for them. */
export type DuChoices = Partial<Record<PadArm, { move: DefMove; label: string }>>;

export interface DuPadConfig {
  /** A finger this far from where it landed has swiped: the move goes at once, before it lifts. Off the d-pad it takes a little more. */
  swipePx: number;
  flickPx: number;
  /** What each way does while he is blocked (nothing: no word, no move). */
  rush: DuChoices;
  /** What each way does the rest of the time, when that move is on. */
  ball: DuChoices;
  /** Held on a keyboard: strafe. The stick's inner ring does it on a phone, sending this share of a full steer. */
  strafeKey: string;
  strafeShare: number;
  /** The same moves on a keyboard, by way. */
  keys: Record<string, PadArm>;
  /** The word in the d-pad's middle when a tap there does something. */
  tap: Record<DefenderAction | 'sack' | 'getOff', string>;
  /** Their snap comes this much sooner or later than usual, ms, so it has to be watched for. */
  snapVaryMs: number;
  /** A press on the pad (or Space) this soon before the snap was a guess: no get-off on it, and `words.guessed`. */
  guessMs: number;
  /** The words for a move, by how it went: won, won cleanly, stopped, stopped because it came too soon or too late for his hands. */
  words: { won: Record<string, string>; clean: string; stopped: string; early: string; late: string; getOff: { min: number; text: string }[]; guessed: string; cleanAt: number; mistimedUnder: number; bigHit: string; hit: string; whiff: string; bat: string; strip: string };
  /** Said the first few times you are blocked with the ball still back there. */
  hint: { touch: string; keys: string; times: number };
  /** Words big enough to pop over the play. */
  pops: readonly string[];
  popMs: number;
}

export const DEFAULT_DU_PAD: DuPadConfig = {
  swipePx: 22,
  flickPx: 34,
  rush: {
    left: { move: 'swim', label: 'Swim' },
    right: { move: 'swim', label: 'Swim' },
    upLeft: { move: 'rip', label: 'Rip' },
    upRight: { move: 'rip', label: 'Rip' },
    up: { move: 'bull', label: 'Bull' },
    downLeft: { move: 'spin', label: 'Spin' },
    downRight: { move: 'spin', label: 'Spin' },
  },
  ball: {
    up: { move: 'hit', label: 'Hit' },
    upLeft: { move: 'hit', label: '' },
    upRight: { move: 'hit', label: '' },
    down: { move: 'hands', label: 'Hands up' },
  },
  strafeKey: 'v',
  strafeShare: 0.5,
  keys: { h: 'down', a: 'left', d: 'right', e: 'upLeft', r: 'upRight', w: 'up', z: 'downLeft', x: 'downRight' },
  tap: { playBall: 'Swat', tackle: 'Dive', sack: 'Sack', rushMove: 'Rip', getOff: 'Go!' },
  snapVaryMs: 900,
  guessMs: 400,
  words: {
    won: { swim: 'Swam past him!', rip: 'Ripped through!', bull: 'Driving him back!', spin: 'Spun him!' },
    clean: 'Clean win!',
    stopped: 'He had it',
    early: 'Too soon',
    late: 'Too late',
    getOff: [{ min: 0.75, text: 'Great jump!' }, { min: 0.3, text: 'Off the ball' }, { min: 0, text: 'Slow off the ball' }],
    guessed: 'Watch the ball, don’t guess',
    cleanAt: 0.75,
    mistimedUnder: 0.25,
    bigHit: 'BIG HIT!',
    hit: 'Got him',
    whiff: 'Whiffed',
    bat: 'Batted down!',
    strip: 'STRIP SACK!',
  },
  hint: {
    touch: 'Swipe the pad as the ring closes · lean him with the stick, then go the other way',
    keys: 'A D swim · E R rip · W bull · Z X spin, as the ring closes · H hands up',
    times: 2,
  },
  pops: ['STRIP SACK!', 'BIG HIT!', 'Batted down!', 'Clean win!'],
  popMs: 900,
};

const PLAIN = PAD_ARMS.filter((a) => a.glyph !== 'back');

/** A ball in the air: up goes for it, down knocks it away. */
export const DU_AIR: DuChoices = {
  up: { move: 'pick', label: 'Pick' }, upLeft: { move: 'pick', label: '' }, upRight: { move: 'pick', label: '' },
  down: { move: 'swat', label: 'Swat' }, downLeft: { move: 'swat', label: '' }, downRight: { move: 'swat', label: '' },
};

/** What each way does right now: only what the engine would do if you asked. */
export function duChoices(state: PlayState, config: ResolvedConfig, c: DuPadConfig = DEFAULT_DU_PAD): DuChoices {
  const can = duBallMoves(state, config);
  const cue = duRushCue(state, config);
  const from: DuChoices = can.includes('pick') ? DU_AIR : cue ? { ...c.ball, ...c.rush } : c.ball;
  return Object.fromEntries(Object.entries(from).filter(([, x]) => ((RUSH_MOVES as readonly DefMove[]).includes(x.move) ? cue !== null : can.includes(x.move as (typeof can)[number]))));
}

/** The d-pad's marks for these choices: only the ways that do something, with their words. */
export const duArms = (m: DuChoices): PadArmSpec[] => PLAIN.flatMap((a) => (m[a.arm] ? [{ ...a, label: m[a.arm]!.label }] : []));

/** The words round the d-pad, in `PAD_WAYS` order. */
export const duWords = (m: DuChoices): string[] => PAD_WAYS.map((w) => m[w]?.label ?? '');

/** The way a finger has swiped, once it has gone far enough (`onPad`: it landed on the d-pad). */
export function duSwipe(start: Vec, at: Vec, onPad: boolean, c: DuPadConfig = DEFAULT_DU_PAD): PadArm | null {
  const dx = at.x - start.x, dy = at.y - start.y;
  return Math.hypot(dx, dy) >= (onPad ? c.swipePx : c.flickPx) ? padWay(dx, dy) : null;
}

/**
 * The way a tap on the d-pad asks for: the arm it lands on, when that arm does something (what a swipe that way does, so
 * pressing "Pick" goes for the pick). Null in the middle, or on an arm with nothing on it: the one-button play.
 */
export function duPress(at: Vec, centre: Vec, m: DuChoices, c: PadSwipeConfig = DEFAULT_PAD_SWIPE): PadArm | null {
  const dx = at.x - centre.x, dy = at.y - centre.y;
  if (Math.hypot(dx, dy) < c.pressMinPx) return null;
  const way = padWay(dx, dy);
  return m[way] ? way : null;
}

/** Whether a finger just off the d-pad is on one of the words round it: that press is the word's too. */
export function duOnWord(at: Vec, centre: Vec, m: DuChoices, c: PadSwipeConfig = DEFAULT_PAD_SWIPE): boolean {
  const way = duPress(at, centre, m, c);
  return !!way && !!m[way]!.label && Math.hypot(at.x - centre.x, at.y - centre.y) <= c.labelPx + c.labelTallPx;
}

const SCREEN_X: Partial<Record<PadArm, -1 | 1>> = { left: -1, upLeft: -1, downLeft: -1, right: 1, upRight: 1, downRight: 1 };

/** The move a way asks for: its screen side as the field's, whatever way the camera looks (`yawDeg`). */
export function duInput(way: PadArm, m: DuChoices, yawDeg: number): PlayerInput | null {
  const pick = m[way];
  if (!pick) return null;
  const side = SCREEN_X[way];
  if (!side || !(RUSH_MOVES as readonly string[]).includes(pick.move)) return { type: 'defMove', move: pick.move };
  const x = screenToField({ x: side, y: 0 }, yawDeg, DEFAULT_CAMERA_DIAL).x;
  return { type: 'defMove', move: pick.move, dir: x < 0 ? -1 : 1 };
}

/** What your last move did, in a word or two; `null` when this tick held none of yours. */
export function duCallout(events: PlayState['events'], youId: string | null, c: DuPadConfig = DEFAULT_DU_PAD): string | null {
  if (events.some((e) => e.type === 'sack' && e.rusherId === youId) && events.some((e) => e.type === 'fumble')) return c.words.strip;
  for (const e of events) {
    if (e.type === 'bat' && e.defenderId === youId) return c.words.bat;
    if (e.type === 'dive' && e.defenderId === youId && e.how) return !e.made ? c.words.whiff : e.how === 'bigHit' ? c.words.bigHit : c.words.hit;
    if (e.type === 'getOff' && e.defenderId === youId) return c.words.getOff.find((w) => e.quality >= w.min)?.text ?? null;
    if (e.type !== 'rushMove' || e.defenderId !== youId || !e.move) continue;
    const q = e.quality ?? 0;
    if (e.made) return e.move !== 'bull' && q >= c.words.cleanAt ? c.words.clean : (c.words.won[e.move] ?? c.words.clean);
    return q < c.words.mistimedUnder ? (e.early ? c.words.early : c.words.late) : c.words.stopped;
  }
  return null;
}

/**
 * The Controls sheet with "Your defender" on: how the d-pad (or the keys) plays defense, in place of the big button's row.
 * Keys come from `keys` and `strafeKey`, so the sheet can't drift from what they do.
 */
export function duHelp(sections: readonly HelpSection[], touch: boolean, c: DuPadConfig = DEFAULT_DU_PAD): HelpSection[] {
  const key = (...ways: PadArm[]) => Object.entries(c.keys).filter(([, w]) => ways.includes(w)).map(([k]) => keyLabel(k)).join(' / ');
  const on = (pad: string, ...ways: PadArm[]) => (touch ? `D-pad ${pad}` : key(...ways));
  const rows: HelpRow[] = [
    { action: 'Off the ball', how: `${touch ? 'Tap the d-pad' : 'Space'} as the ball is snapped, never before` },
    { action: 'Swim, rip, spin', how: touch ? 'Blocked: swipe the d-pad ◀ ▶, ↖ ↗ or ↙ ↘ as the ring closes' : `Blocked, as the ring closes: ${key('left', 'right')}, ${key('upLeft', 'upRight')}, ${key('downLeft', 'downRight')}` },
    { action: 'Bull rush', how: on('▲', 'up') },
    { action: 'Set him up', how: 'Steer him one way, then go the other: arrows mark the open side' },
    { action: 'Pick it, or knock it down', how: `Ball in the air: ${on('▲', 'up')} or ${on('▼', 'down')}` },
    { action: 'Big hit', how: `${on('▲', 'up')} near the man with the ball, as the ring closes. Miss and you are on the ground` },
    { action: 'Hands up', how: `${on('▼', 'down')} near the passer as he throws` },
    { action: 'Strafe', how: touch ? 'Keep the stick inside its inner ring' : `Hold ${keyLabel(c.strafeKey)}` },
  ];
  return sections.flatMap((s) => (s.title !== 'On defense' ? [s] : [
    { ...s, rows: s.rows.map((r) => (r.action === 'Make a play' && touch ? { ...r, how: 'Tap the d-pad: it says what a tap does' } : r)) },
    { title: 'On defense, move by move', rows },
  ]));
}
