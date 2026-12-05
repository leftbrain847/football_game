/**
 * The flick pad and where the controls sit (J, 2026-12-05: "the stick … should perhaps be moved to the right. Also, add
 * a clear d-pad type logo on the left for players to know where to flick … keep these both visible for all gameplay
 * modes … The small up-flick vs big up-flick needs to be visibly different").
 *
 * The steering stick sits bottom right and the pad bottom left, portrait and sideways alike, so the carrier runs up the
 * middle between them (`controlSpots`). The pad is a legend drawn as a d-pad, one arm per flick the left thumb makes
 * anywhere off the stick, exactly as `classifyGesture` reads them (`THUMB_FLICKS`, two_thumbs.ts): ◀ ▶ juke, a short
 * ▲ the power move (truck if he's head-on, else stiff-arm), a long ▲ hurdle, a short ▼ protect, a long ▼ slide, a circle
 * spin, press and hold burst. Short and long are different arms: the short ones end inside the pad's inner ring, white;
 * the long ones run on past it to the outer ring, gold, two chevrons (`PAD_ARMS[].long`; a test holds `long` to
 * `classifyGesture`'s `longFlickPx`). The pad is lit while you carry and dimmed otherwise; the arm of the move that just
 * fired lights up (`padArmOf`, `padLit`), whichever way it came (a flick, the stick or a key).
 *
 * Pure: no DOM. Offsets are CSS px from the pad's centre, y down.
 */
import type { MoveKind } from '../../engine/src';
import { THUMB_FLICKS, type FlickWay } from './two_thumbs';

export type PadArm = FlickWay | 'hold';

export interface PadArmSpec {
  arm: PadArm;
  /** The word on the pad. */
  label: string;
  /** What it asks for ('power': truck if he's head-on, else stiff-arm). */
  move: MoveKind | 'power';
  /** A long flick (past `longFlickPx`): drawn past the inner ring, gold, two chevrons. */
  long: boolean;
  /** The arrow, from → to, and the label's spot and anchor. The circle (spin) and the hold have no line. */
  from: [number, number];
  to: [number, number];
  labelAt: [number, number];
  anchor: 'start' | 'middle' | 'end';
}

export interface FlickPadConfig {
  /** The pad's rings (px): short flicks end inside `innerR` (not drawn), long ones reach `outerR` (the pad's edge). */
  innerR: number;
  outerR: number;
  /** An arm stays lit this long after its move fires, ms. */
  litMs: number;
  /** How bright the pad is when it can't be used (0..1). */
  dimAlpha: number;
  /** Chevron half-size and the gap between a long flick's two chevrons (px). */
  chevronPx: number;
  chevronGapPx: number;
  /** Label type, for the word a fired move shows. */
  font: string;
  /**
   * The glass cross (J, 2026-12-05: "transparent rectangles that cross … texture to add shading and glare like
   * glass"): two bars `barHalfW` px half-wide reaching `outerR`, corners `cornerPx`, turned `tiltDeg` (0 a plus, 45 an X;
   * the chevrons turn with it). Body: a top-to-bottom tint (`glassTop` → `glassBottom`), a fine grain (`grainAlpha`),
   * a lit rim (`rim`) and a shaded lower edge (`edgeShade`), and a soft diagonal glare band (`glare`).
   */
  barHalfW: number;
  cornerPx: number;
  tiltDeg: number;
  grainAlpha: number;
  colors: {
    glassTop: string;
    glassBottom: string;
    rim: string;
    edgeShade: string;
    glare: string;
    short: string;
    long: string;
    lit: string;
    glow: string;
    text: string;
    shadow: string;
  };
}

export const DEFAULT_FLICK_PAD: FlickPadConfig = {
  innerR: 32,
  outerR: 54,
  litMs: 450,
  dimAlpha: 0.35,
  chevronPx: 6,
  chevronGapPx: 6,
  font: '600 11px Inter, system-ui, sans-serif',
  barHalfW: 17,
  cornerPx: 9,
  tiltDeg: 0,
  grainAlpha: 0.12,
  colors: {
    glassTop: 'rgba(255,255,255,0.2)',
    glassBottom: 'rgba(255,255,255,0.05)',
    rim: 'rgba(255,255,255,0.55)',
    edgeShade: 'rgba(0,0,0,0.12)',
    glare: 'rgba(255,255,255,0.38)',
    short: 'rgba(255,255,255,0.9)',
    long: 'rgba(245,198,68,0.95)',
    lit: '#ffffff',
    glow: 'rgba(245,198,68,0.9)',
    text: 'rgba(255,255,255,0.9)',
    shadow: 'rgba(0,0,0,0.55)',
  },
};

/** The look shared by the steering stick (bottom right), so the two controls read as one set. */
export interface StickLookConfig {
  ring: string;
  fill: string;
  knob: string;
  knobHeld: string;
  knobR: number;
  dimAlpha: number;
  label: string;
}

export const DEFAULT_STICK_LOOK: StickLookConfig = {
  ring: 'rgba(255,255,255,0.18)',
  fill: 'rgba(8,11,16,0.55)',
  knob: 'rgba(255,255,255,0.55)',
  knobHeld: 'rgba(255,255,255,0.9)',
  knobR: 16,
  dimAlpha: 0.4,
  label: 'Steer',
};

const words: Record<FlickWay, string> = { left: 'Juke', right: 'Juke', up: 'Truck · stiff', longUp: 'Hurdle', down: 'Protect', longDown: 'Slide', circle: 'Spin' };

/**
 * The pad's arms: every flick `THUMB_FLICKS` draws, plus the hold (burst). Geometry for the default rings: `to` is
 * where the arm's chevron sits (pointing from `from`), short ones near the middle, long ones at the edge with a
 * second chevron behind; labels sit beside their chevrons, the long ones' just outside the ring.
 */
export const PAD_ARMS: readonly PadArmSpec[] = [
  ...THUMB_FLICKS.map((f): PadArmSpec => {
    const long = f.way === 'longUp' || f.way === 'longDown';
    const g: Record<FlickWay, Pick<PadArmSpec, 'from' | 'to' | 'labelAt' | 'anchor'>> = {
      left: { from: [-12, 0], to: [-24, 0], labelAt: [-37, 0], anchor: 'middle' },
      right: { from: [12, 0], to: [24, 0], labelAt: [37, 0], anchor: 'middle' },
      up: { from: [0, -12], to: [0, -24], labelAt: [0, -27], anchor: 'middle' },
      longUp: { from: [0, -36], to: [0, -54], labelAt: [0, -65], anchor: 'middle' },
      down: { from: [0, 12], to: [0, 24], labelAt: [0, 27], anchor: 'middle' },
      longDown: { from: [0, 36], to: [0, 54], labelAt: [0, 65], anchor: 'middle' },
      circle: { from: [0, 0], to: [0, 0], labelAt: [46, -54], anchor: 'start' },
    };
    return { arm: f.way, label: words[f.way], move: f.move, long, ...g[f.way] };
  }),
  { arm: 'hold', label: 'Hold · burst', move: 'burst', long: false, from: [0, 0], to: [0, 0], labelAt: [46, 54], anchor: 'start' },
];

/** The arm a move lit (a juke by the screen side it went: −1 left, +1 right). */
export function padArmOf(move: MoveKind, screenDir?: -1 | 1): PadArm | null {
  switch (move) {
    case 'juke':
      return screenDir === -1 ? 'left' : 'right';
    case 'truck':
    case 'stiffArm':
      return 'up';
    case 'hurdle':
      return 'longUp';
    case 'protect':
      return 'down';
    case 'slide':
      return 'longDown';
    case 'spin':
      return 'circle';
    case 'burst':
      return 'hold';
    default:
      return null;
  }
}

/** The arm lit now: the last move's, for `litMs` after it fired. */
export function padLit(last: { arm: PadArm; at: number } | null, now: number, c: FlickPadConfig = DEFAULT_FLICK_PAD): PadArm | null {
  return last && now - last.at >= 0 && now - last.at < c.litMs ? last.arm : null;
}

export interface ControlsLayout {
  /** The steering stick's centre, bottom right, and the pad's, bottom left (px from the screen's top left). */
  stickFromSidePx: number;
  stickFromBottomPx: number;
  padFromSidePx: number;
  padFromBottomPx: number;
  /** Sideways (a phone held landscape): both a little further in, out of the thumbs' curve. */
  landscape: { stickFromSidePx: number; stickFromBottomPx: number; padFromSidePx: number; padFromBottomPx: number };
}

export const DEFAULT_CONTROLS_LAYOUT: ControlsLayout = {
  stickFromSidePx: 82,
  stickFromBottomPx: 104,
  padFromSidePx: 80,
  padFromBottomPx: 104,
  landscape: { stickFromSidePx: 112, stickFromBottomPx: 104, padFromSidePx: 104, padFromBottomPx: 96 },
};

/** Where the stick and the pad sit on a screen `w` × `h` (CSS px): stick bottom right, pad bottom left, either way up. */
export function controlSpots(w: number, h: number, c: ControlsLayout = DEFAULT_CONTROLS_LAYOUT): { stick: { x: number; y: number }; pad: { x: number; y: number } } {
  const l = w > h ? c.landscape : c;
  return { stick: { x: w - l.stickFromSidePx, y: h - l.stickFromBottomPx }, pad: { x: l.padFromSidePx, y: h - l.padFromBottomPx } };
}
