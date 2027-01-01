/**
 * The Controls sheet (the "?" in the game's top bar): every control, grouped by moment, for touch or for a keyboard.
 * Keys come from the bindings themselves (`ControlsConfig`, `MoveControlsConfig`, `DefenseControlsConfig`), so the
 * sheet can't drift from what the keys do. Touch never mentions a key: on a phone the sheet is touch only.
 *
 * Pure: no DOM.
 */
import { PLACEMENT_HELP } from './next/placement_drag';
import type { MoveKind } from '../../engine/src';
import { DEFAULT_CONTROLS, type ControlsConfig } from './controls';
import { DEFAULT_DEFENSE_CONTROLS, type DefenseControlsConfig } from './defense_controls';
import { DEFAULT_MOVE_CONTROLS, type MoveControlsConfig } from './moves';
import { DEFAULT_PRESNAP_CAMERA } from './presnap_camera';
import { DEFAULT_TWO_THUMBS, sideWords, type ControlsSide } from './two_thumbs';
import { POCKET_HELP } from './pocket_stick';
import { TAP_AWAY_HELP } from './tap_throw';
import { DEFAULT_THROW_CONTROL, type ThrowControl } from './flick_throw';
import { DEFAULT_PRESNAP } from './presnap';
import { DEFAULT_PAUSE_MENU } from './pause_menu';
import { DEFAULT_AFTER_WHISTLE as aw } from './after_whistle';
import { DEFAULT_YOUR_CLOCK, type YourClockConfig } from './your_clock';

export type HelpMode = 'touch' | 'keys';
export interface HelpRow { action: string; how: string }
/** `figure`: a drawing the sheet shows under the section's title ('twoThumbs': src/game/two_thumbs.ts). */
export interface HelpSection { title: string; rows: HelpRow[]; figure?: 'twoThumbs' }

const NAMED: Record<string, string> = {
  ' ': 'Space', shift: 'Shift', enter: 'Enter', escape: 'Esc', tab: 'Tab', backspace: 'Backspace',
  arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→',
};

/** A `KeyboardEvent.key` (lower-case) as printed on the key: "Space", "Esc", "↑", "Q". */
export const keyLabel = (k: string): string => NAMED[k] ?? (k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1));
const keys = (ks: readonly string[], sep = ' / '): string => ks.map(keyLabel).join(sep);

/**
 * The carrier's moves, in the order the sheet lists them, with their names and how each is done by touch: a flick
 * anywhere off the stick, read as the finger lifts (moves.ts `classifyGesture`; J, 2026-12-05). He always runs at
 * full speed (`SPEED`, listed after the moves).
 */
const MOVES: { move: MoveKind; action: string; touch: string }[] = [
  { move: 'juke', action: 'Juke', touch: 'Flick ← or →' },
  { move: 'truck', action: 'Truck', touch: 'Flick ↑' },
  { move: 'stiffArm', action: 'Stiff-arm', touch: 'Flick ↖ or ↗ (that arm)' },
  { move: 'spin', action: 'Spin', touch: 'Flick ↙ or ↘ (that way)' },
  { move: 'hurdle', action: 'Hurdle', touch: 'Flick ↑ and back down' },
  { move: 'protect', action: 'Protect the ball', touch: 'Flick ↓' },
  { move: 'slide', action: 'Slide', touch: 'Flick ↓ and back up' },
];
/** Not a move: how fast he runs (the two-speed stick, when it's on in Settings: src/game/pace.ts). */
const SPEED = { action: 'Speed', how: 'He always runs full speed' };
const TWO_SPEED = { action: 'Two-speed stick', how: 'Thumb inside the inner ring: he jogs to let blocks set up; past it: he sprints' };

/** The camera under your fingers (./camera_hands.ts), and the views you save. */
const CAMERA_HELP = { action: 'Move the camera', how: 'On open field: swipe left or right to turn it, up or down to raise or lower it, pull two fingers to zoom, slide two fingers to move the field up or down' };
const CAMERA_SAVE_HELP = { action: 'Save a camera', how: 'Before the snap, hold 1, 2 or 3 beside the camera button to save what you see; tap it to go back to it' };

/** The Controls sheet for touch or for a keyboard (and mouse). */
export function controlsHelp(mode: HelpMode, c: ControlsConfig = DEFAULT_CONTROLS, mv: MoveControlsConfig = DEFAULT_MOVE_CONTROLS, d: DefenseControlsConfig = DEFAULT_DEFENSE_CONTROLS, pace: { twoSpeed?: boolean; clocked?: boolean; side?: ControlsSide; throwControl?: ThrowControl; /** Ball placement is on (Next gameplay's Passing). */ placement?: boolean } = {}, yc: YourClockConfig = DEFAULT_YOUR_CLOCK): HelpSection[] {
  const touch = mode === 'touch';
  const receivers = keys(c.receivers, ' ');
  const steer = keys(Object.keys(c.steer), ' ');
  const moveKeys = (m: MoveKind): string => keys(Object.entries(mv.keys).filter(([, v]) => v.move === m).map(([k]) => k));
  const control = pace.throwControl ?? DEFAULT_THROW_CONTROL;
  const flick = control === 'flick';
  return [
    {
      title: 'Before the snap',
      rows: touch
        ? [
            { action: 'Call a play', how: 'Tap a card' },
            { action: 'Audible', how: 'Swipe the d-pad: ↑ deep, ↗ intermediate, ↘ short to intermediate, ↓ short, ↙ inside run, ↖ outside run, ← → flip. Every card: ❚❚ › Change play' },
            { action: 'Change a route', how: 'Tap a receiver, then a route' },
            { action: 'Snap', how: 'Tap HIKE in the middle of the d-pad' },
            { action: 'Turn the camera', how: sideWords(`Run stick (bottom left), left and right. It holds ${DEFAULT_PRESNAP_CAMERA.holdS} seconds after the snap, then centers; scroll the number that pops up to change that for one snap`, pace.side) },
          ]
        : [
            { action: 'Call a play', how: `1–9 · ${keyLabel('tab')}: Run / Pass` },
            { action: 'Change a route', how: `Shift + ${receivers}, then 1–9` },
            { action: 'Audible', how: `1–${DEFAULT_PRESNAP.audibles} with no receiver picked` },
            { action: 'Snap', how: keys(c.hike) },
            { action: 'Change the play', how: keys(c.back) },
          ],
    },
    {
      title: 'Passing',
      rows: touch
        ? control === 'tap' ? [
            { action: 'Throw', how: 'Tap the field, or tap a receiver\'s glowing dot to throw to it; the ball goes where you tap' },
            { action: 'Bullet', how: 'Hold your finger down: it throws a bullet after a moment, without waiting for you to let go' },
            ...(pace.placement ? [PLACEMENT_HELP] : []),
            TAP_AWAY_HELP,
            { action: 'Move', how: sideWords('Run stick (bottom left): moves the QB in the pocket; push past its rim and hold to tuck and run', pace.side) },
            CAMERA_HELP,
            CAMERA_SAVE_HELP,
            { action: 'Move the controls', how: 'Settings › Controls layout, or press and hold one before the snap' },
          ] : flick ? [
            { action: 'Move or throw', how: sideWords('Right thumb: flick from the throw stick (bottom right) to throw; left thumb on the run stick (bottom left) moves the QB', pace.side) },
            CAMERA_HELP,
            CAMERA_SAVE_HELP,
            { action: 'Throw', how: 'Start on the throw stick, flick toward the spot: where you lift is the aim' },
            { action: 'Power', how: 'Faster flick, harder throw; too slow for the distance and it falls short' },
            { action: 'Throw it away', how: 'Flick back behind the QB' },
            { action: 'Move the controls', how: 'Settings › Controls layout, or press and hold one before the snap' },
            { action: 'Tuck and run', how: POCKET_HELP.tuck },
            { action: 'Tap or slingshot instead', how: 'Settings › Throw control' },
          ] : [
            { action: 'Throw', how: 'Pull back anywhere, let go on a dot' },
            { action: 'Move or throw', how: sideWords(POCKET_HELP.how, pace.side) },
            { action: 'Tuck and run', how: POCKET_HELP.tuck },
            { action: 'Touch pass', how: 'Hold still, then let go' },
            { action: 'Bullet', how: 'Let go mid-flick' },
            { action: 'Throw it away', how: 'Pull back behind the QB' },
          ]
        : [
            { action: 'Throw', how: `${receivers} (receivers, left to right), or ${control === 'tap' ? 'click the field or a dot' : 'pull back with the mouse'}` },
            { action: 'Touch pass', how: 'Tap the key' },
            { action: 'Bullet', how: 'Hold the key' },
            { action: 'Throw it away', how: `${keys(c.throwAway)}${control === 'tap' ? ', or a quick click behind your quarterback' : ''}` },
          ],
    },
    {
      title: 'With the ball',
      // On touch, the two-thumb way drawn (one thumb steers, the other flicks), then the same moves from the stick alone.
      ...(touch ? { figure: 'twoThumbs' as const } : {}),
      rows: [
        { action: 'Steer', how: touch ? 'The dial' : steer },
        ...(touch ? [{ action: DEFAULT_TWO_THUMBS.helpAction, how: DEFAULT_TWO_THUMBS.helpHow }] : []),
        ...(touch ? MOVES.map((m) => ({ action: m.action, how: m.touch })) : MOVES.filter((m) => moveKeys(m.move)).map((m) => ({ action: m.action, how: moveKeys(m.move) }))),
        touch && pace.twoSpeed ? TWO_SPEED : SPEED,
        { action: 'Pitch it', how: touch ? 'Tap PITCH, in the middle of the d-pad (twice for the next man). It is there when a teammate can take it' : `${receivers} (that receiver), or click PITCH in the d-pad` },
      ],
    },
    {
      title: 'On defense',
      rows: [
        { action: 'Pick your man', how: touch ? 'Tap a defender' : `Click a defender, or ${keys(d.cycle)}` },
        { action: 'Steer', how: touch ? 'The dial' : steer },
        { action: 'Make a play', how: touch ? 'The big button' : keys(d.action) },
        { action: 'Switch man', how: touch ? 'Tap the field' : keys(d.switchKeys) },
      ],
    },
    {
      title: 'Between plays',
      rows: [
        { action: 'Next play', how: touch ? 'Tap anywhere' : keys(c.next) },
        { action: 'Menu', how: `${touch ? '❚❚' : keys(DEFAULT_PAUSE_MENU.keys.slice(0, 1))}: leave, sound, settings, Watch, Sim, Take over` },
        // A clocked game (franchise, quick play): your own timeout and hurry-up, from the play pickers.
        ...(pace.clocked
          ? [
              { action: yc.words.timeout, how: `${touch ? `❚❚, then ${yc.words.timeout}, on the play call` : keys(yc.keys.timeout)}: the clock stops` },
              { action: yc.words.hurryOn, how: `${touch ? `❚❚, then ${yc.words.hurryOn}, on your play call` : keys(yc.keys.hurry)}: no huddle, the next snap comes fast, your last calls one tap away; ends when the clock stops` },
              { action: `${yc.words.hurryOn}, after the whistle`, how: `${touch ? 'D-pad up' : keys(aw.keys.hurry)}, ${aw.presses} times: your last play lines up at once` },
              { action: `${aw.labels.spike}, after the whistle`, how: `${touch ? 'D-pad down' : keys(aw.keys.spike)}, ${aw.presses} times: stops the clock, costs a down (not on the last one)` },
            ]
          : []),
      ],
    },
  ];
}
