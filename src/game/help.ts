/**
 * The Controls sheet (the "?" in the game's top bar): every control, grouped by moment, for touch or for a keyboard.
 * Keys come from the bindings themselves (`ControlsConfig`, `MoveControlsConfig`, `DefenseControlsConfig`), so the
 * sheet can't drift from what the keys do. Touch never mentions a key: on a phone the sheet is touch only.
 *
 * Pure: no DOM.
 */
import type { MoveKind } from '../../engine/src';
import { DEFAULT_CONTROLS, type ControlsConfig } from './controls';
import { DEFAULT_DEFENSE_CONTROLS, type DefenseControlsConfig } from './defense_controls';
import { DEFAULT_MOVE_CONTROLS, type MoveControlsConfig } from './moves';

export type HelpMode = 'touch' | 'keys';
export interface HelpRow { action: string; how: string }
export interface HelpSection { title: string; rows: HelpRow[] }

const NAMED: Record<string, string> = {
  ' ': 'Space', shift: 'Shift', enter: 'Enter', escape: 'Esc', tab: 'Tab', backspace: 'Backspace',
  arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→',
};

/** A `KeyboardEvent.key` (lower-case) as printed on the key: "Space", "Esc", "↑", "Q". */
export const keyLabel = (k: string): string => NAMED[k] ?? (k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1));
const keys = (ks: readonly string[], sep = ' / '): string => ks.map(keyLabel).join(sep);

/** The carrier's moves, in the order the sheet lists them, with their names and how each is done by touch. */
const MOVES: { move: MoveKind; action: string; touch: string }[] = [
  { move: 'juke', action: 'Juke', touch: 'Flick ◀ or ▶' },
  { move: 'spin', action: 'Spin', touch: 'Draw a quick circle' },
  { move: 'stiffArm', action: 'Stiff-arm', touch: 'Flick ▲' },
  { move: 'truck', action: 'Truck', touch: 'Flick ▲ when he’s head-on' },
  { move: 'hurdle', action: 'Hurdle', touch: 'Long swipe ▲' },
  { move: 'burst', action: 'Burst', touch: 'Press and hold' },
  { move: 'protect', action: 'Protect the ball', touch: 'Flick ▼' },
  { move: 'slide', action: 'Slide', touch: 'Long swipe ▼' },
];

/** The Controls sheet for touch or for a keyboard (and mouse). */
export function controlsHelp(mode: HelpMode, c: ControlsConfig = DEFAULT_CONTROLS, mv: MoveControlsConfig = DEFAULT_MOVE_CONTROLS, d: DefenseControlsConfig = DEFAULT_DEFENSE_CONTROLS): HelpSection[] {
  const touch = mode === 'touch';
  const receivers = keys(c.receivers, ' ');
  const steer = keys(Object.keys(c.steer), ' ');
  const moveKeys = (m: MoveKind): string => keys(Object.entries(mv.keys).filter(([, v]) => v.move === m).map(([k]) => k));
  return [
    {
      title: 'Before the snap',
      rows: touch
        ? [
            { action: 'Call a play', how: 'Tap a card' },
            { action: 'Change a route', how: 'Tap a receiver, then a route' },
            { action: 'Snap', how: 'Tap Hike' },
          ]
        : [
            { action: 'Call a play', how: `1–9 · ${keyLabel('tab')}: Run / Pass` },
            { action: 'Change a route', how: `Shift + ${receivers}, then 1–9` },
            { action: 'Snap', how: keys(c.hike) },
            { action: 'Change the play', how: keys(c.back) },
          ],
    },
    {
      title: 'Passing',
      rows: touch
        ? [
            { action: 'Throw', how: 'Pull back anywhere, let go on a dot' },
            { action: 'Touch pass', how: 'Hold still, then let go' },
            { action: 'Bullet', how: 'Let go mid-flick' },
            { action: 'Throw it away', how: 'Pull back behind the QB' },
          ]
        : [
            { action: 'Throw', how: `${receivers} (receivers, left to right), or pull back with the mouse` },
            { action: 'Touch pass', how: 'Tap the key' },
            { action: 'Bullet', how: 'Hold the key' },
            { action: 'Throw it away', how: keys(c.throwAway) },
          ],
    },
    {
      title: 'With the ball',
      rows: [
        { action: 'Steer', how: touch ? 'The dial' : steer },
        ...MOVES.filter((m) => touch || moveKeys(m.move)).map((m) => ({ action: m.action, how: touch ? m.touch : moveKeys(m.move) })),
        { action: 'Pitch it', how: touch ? 'Tap (twice for the next man)' : `${receivers} (that receiver)` },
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
      rows: [{ action: 'Next play', how: touch ? 'Tap anywhere' : keys(c.next) }],
    },
  ];
}
