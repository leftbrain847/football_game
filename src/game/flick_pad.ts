/**
 * The flick pad and where the controls sit (J, 2026-12-05: "the stick … should perhaps be moved to the right. Also, add
 * a clear d-pad type logo on the left for players to know where to flick … keep these both visible for all gameplay
 * modes").
 *
 * The steering stick sits bottom left and the pad (the d-pad) bottom right (J, 2026-12-21; they were the other way round),
 * portrait and sideways alike, so the carrier runs up the middle between them (`controlSpots`). The pad is a legend drawn
 * as a glass plus, one mark per flick the other thumb
 * makes anywhere off the stick, exactly as `classifyGesture` reads them (`THUMB_FLICKS`, two_thumbs.ts; J, 2026-12-05):
 * a chevron on each bar for ◀ ▶ juke, ▲ truck and ▼ protect; a smaller chevron in each corner between the bars for the
 * diagonals (↖ ↗ stiff-arm with that arm, ↙ ↘ spin that way); and further out on the upright bar an out-and-back mark
 * (a chevron with a small return tick) for ▲ and back (hurdle) and ▼ and back (slide). No words on it: the move that
 * just fired lights its mark (`padArmOf`, `padLit`), whichever way it came (a flick, the stick or a key), and its word
 * shows briefly over the pad. The pad is lit while you carry and dimmed otherwise.
 *
 * Pure: no DOM. Offsets are CSS px from the pad's centre, y down.
 */
import type { MoveKind } from '../../engine/src';
import { DEFAULT_CONTROLS_SIDE, THUMB_FLICKS, type ControlsSide, type FlickWay } from './two_thumbs';

export type PadArm = FlickWay;

export interface PadArmSpec {
  arm: PadArm;
  /** The word shown over the pad when its move fires. */
  label: string;
  /** What it asks for, and its screen side (−1 left, +1 right) if it has one. */
  move: MoveKind;
  dir?: -1 | 1;
  /** How it's drawn: a chevron on a bar, a smaller one in a corner between the bars, or a chevron with a return tick (out and back). */
  glyph: 'flick' | 'diagonal' | 'back';
  /** The chevron points from → to; it sits at `to`. */
  from: [number, number];
  to: [number, number];
}

export interface FlickPadConfig {
  /** The pad's rings (px): the plain flicks' chevrons sit inside `innerR`, the out-and-back marks between it and `outerR` (the pad's edge). */
  innerR: number;
  outerR: number;
  /** An arm stays lit this long after its move fires, ms. */
  litMs: number;
  /**
   * The fired arm, for the corner of your eye (J, 2026-12-06: "the direction you went for hit … more obviously"): its
   * chevron drawn `litScale` times as big with a `litGlowPx` glow, and a streak from the pad's middle out along the arm
   * `streakPx` past the pad's edge, `streakWidthPx` wide at the root, fading over `litMs` (`padLitAt`).
   */
  litScale: number;
  litGlowPx: number;
  streakPx: number;
  streakWidthPx: number;
  /** How bright the pad is when it can't be used (0..1). */
  dimAlpha: number;
  /** Chevron half-size (px), a corner (diagonal) chevron's share of it, and the out-and-back mark's return tick (its share, and its gap behind the chevron, px). */
  chevronPx: number;
  diagonalScale: number;
  backTickScale: number;
  backGapPx: number;
  /** Label type, for the word a fired move shows. */
  font: string;
  /**
   * The glass cross (J, 2026-12-05: "transparent rectangles that cross … texture to add shading and glare like
   * glass"): two bars `barHalfW` px half-wide reaching `outerR`, corners `cornerPx`, turned `tiltDeg` (0 a plus, 45 an X;
   * the marks turn with it). Body: a top-to-bottom tint (`glassTop` → `glassBottom`), a fine grain (`grainAlpha`),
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
    /** A mark on a bar, and one in a corner (off the glass, so a touch softer). */
    short: string;
    diagonal: string;
    lit: string;
    glow: string;
    /** The fired arm's streak: the design tokens' accent (--c-accent). */
    streak: string;
    text: string;
    shadow: string;
  };
}

export const DEFAULT_FLICK_PAD: FlickPadConfig = {
  innerR: 32,
  outerR: 54,
  litMs: 450,
  litScale: 1.7,
  litGlowPx: 18,
  streakPx: 22,
  streakWidthPx: 7,
  dimAlpha: 0.35,
  chevronPx: 6,
  diagonalScale: 0.8,
  backTickScale: 0.6,
  backGapPx: 5,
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
    diagonal: 'rgba(255,255,255,0.75)',
    lit: '#ffffff',
    glow: 'rgba(245,198,68,0.9)',
    streak: '#f5c644',
    text: 'rgba(255,255,255,0.9)',
    shadow: 'rgba(0,0,0,0.55)',
  },
};

/** A glass tint: top to bottom, and its lit rim. */
export interface GlassTint {
  top: string;
  bottom: string;
  rim: string;
}

/**
 * The steering stick (bottom right), drawn as the flick pad's twin: its base a disc of the same glass (the pad's tint,
 * grain, rim, shade and glare: `DEFAULT_FLICK_PAD`), the knob a lighter glass disc (`knob`; brighter held, brightest in
 * the sprint zone). The two-speed stick's inner ring is a quiet hairline (`inner`, `innerWidth` px): clearly there, never
 * louder than the glass.
 */
export interface StickLookConfig {
  knobR: number;
  dimAlpha: number;
  label: string;
  knob: GlassTint;
  knobHeld: GlassTint;
  knobSprint: GlassTint;
  /** In the pocket (src/game/pocket_stick.ts: the stick moves the QB, not a runner): the held knob takes a faint gold, and the label says so. */
  knobPocket: GlassTint;
  pocketLabel: string;
  /** The two-speed stick (src/game/pace.ts): the inner ring, and the base's rim once the thumb is past it. */
  inner: string;
  innerWidth: number;
  sprintRing: string;
  /**
   * Where the stick is pushed, on its rim (J, 2026-12-06: "Both thumbs … peripheral awareness that the direction you
   * went for hit"): an arc of `color` (the tokens' accent, --c-accent) centred on the steer's way, `arcRad` either side,
   * `widthPx` wide with a `glowPx` glow, and a chevron `tickPx` out past the rim pointing that way. It shows once the
   * knob is past `deadShare` of the radius and grows to full by the rim (`stickCue`).
   */
  cue: { deadShare: number; arcRad: number; widthPx: number; glowPx: number; tickPx: number; color: string; glow: string };
}

export const DEFAULT_STICK_LOOK: StickLookConfig = {
  knobR: 16,
  dimAlpha: 0.4,
  label: 'Steer',
  knob: { top: 'rgba(255,255,255,0.5)', bottom: 'rgba(255,255,255,0.22)', rim: 'rgba(255,255,255,0.75)' },
  knobHeld: { top: 'rgba(255,255,255,0.72)', bottom: 'rgba(255,255,255,0.38)', rim: 'rgba(255,255,255,0.9)' },
  knobSprint: { top: 'rgba(255,255,255,0.92)', bottom: 'rgba(255,255,255,0.6)', rim: 'rgba(255,255,255,1)' },
  knobPocket: { top: 'rgba(255,236,190,0.78)', bottom: 'rgba(232,196,110,0.42)', rim: 'rgba(255,226,150,0.95)' },
  pocketLabel: 'Move QB',
  inner: 'rgba(255,255,255,0.42)',
  innerWidth: 0.75,
  sprintRing: 'rgba(255,255,255,0.85)',
  cue: { deadShare: 0.18, arcRad: 0.5, widthPx: 4, glowPx: 12, tickPx: 7, color: '#f5c644', glow: 'rgba(245,198,68,0.85)' },
};

/**
 * The stick's cue: which way the knob is pushed (`angle`, radians on screen, 0 = right, y down) and how far (`strength`
 * 0..1: 0 at `cue.deadShare` of the radius, 1 at the rim). Null with no thumb or inside the dead share.
 */
export function stickCue(knob: { x: number; y: number } | null, radiusPx: number, look: StickLookConfig = DEFAULT_STICK_LOOK): { angle: number; strength: number } | null {
  if (!knob || radiusPx <= 0) return null;
  const share = Math.hypot(knob.x, knob.y) / radiusPx, dead = look.cue.deadShare;
  if (share <= dead) return null;
  return { angle: Math.atan2(knob.y, knob.x), strength: Math.min(1, (share - dead) / Math.max(1e-6, 1 - dead)) };
}

/** The stick while you hold the ball on a pass (it moves the QB in the pocket): the knob in its faint gold, labelled so. */
export const POCKET_STICK_LOOK: StickLookConfig = { ...DEFAULT_STICK_LOOK, knob: DEFAULT_STICK_LOOK.knobPocket, knobHeld: DEFAULT_STICK_LOOK.knobPocket, label: DEFAULT_STICK_LOOK.pocketLabel };

/** Where each mark sits for the default rings: plain flicks near the middle of their bar, diagonals in the corners between the bars, out and back near the end of the upright bar. */
const SPOTS: Record<FlickWay, Pick<PadArmSpec, 'from' | 'to' | 'glyph'>> = {
  left: { from: [-12, 0], to: [-24, 0], glyph: 'flick' },
  right: { from: [12, 0], to: [24, 0], glyph: 'flick' },
  up: { from: [0, -12], to: [0, -24], glyph: 'flick' },
  down: { from: [0, 12], to: [0, 24], glyph: 'flick' },
  upLeft: { from: [-22, -22], to: [-30, -30], glyph: 'diagonal' },
  upRight: { from: [22, -22], to: [30, -30], glyph: 'diagonal' },
  downLeft: { from: [-22, 22], to: [-30, 30], glyph: 'diagonal' },
  downRight: { from: [22, 22], to: [30, 30], glyph: 'diagonal' },
  upBack: { from: [0, -36], to: [0, -46], glyph: 'back' },
  downBack: { from: [0, 36], to: [0, 46], glyph: 'back' },
};

/** The pad's marks: every flick `THUMB_FLICKS` draws, with its word (shown over the pad when it fires). */
export const PAD_ARMS: readonly PadArmSpec[] = THUMB_FLICKS.map((f): PadArmSpec => ({ arm: f.way, label: f.label, move: f.move, ...(f.dir ? { dir: f.dir } : {}), ...SPOTS[f.way] }));

/** The mark a move lit (a sided move by the screen side it went: −1 left, +1 right; none given, the right). Moves with no mark (burst) light none. */
export function padArmOf(move: MoveKind, screenDir?: -1 | 1): PadArm | null {
  const left = screenDir === -1;
  switch (move) {
    case 'juke':
      return left ? 'left' : 'right';
    case 'truck':
      return 'up';
    case 'stiffArm':
      return left ? 'upLeft' : 'upRight';
    case 'spin':
      return left ? 'downLeft' : 'downRight';
    case 'hurdle':
      return 'upBack';
    case 'protect':
      return 'down';
    case 'slide':
      return 'downBack';
    default:
      return null;
  }
}

/** The arm lit now and how far through its light (`t` 0 just fired .. 1 out): the streak fades by it. */
export function padLitAt(last: { arm: PadArm; at: number } | null, now: number, c: FlickPadConfig = DEFAULT_FLICK_PAD): { arm: PadArm; t: number } | null {
  const arm = padLit(last, now, c);
  return arm && last ? { arm, t: (now - last.at) / Math.max(1, c.litMs) } : null;
}

/** The arm lit now: the last move's, for `litMs` after it fired. */
export function padLit(last: { arm: PadArm; at: number } | null, now: number, c: FlickPadConfig = DEFAULT_FLICK_PAD): PadArm | null {
  return last && now - last.at >= 0 && now - last.at < c.litMs ? last.arm : null;
}

export interface ControlsLayout {
  /** How far the steering stick's centre and the pad's sit from their own side edge and from the bottom, px. */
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

/**
 * Where the stick and the pad sit on a screen `w` × `h` (CSS px): stick bottom left, pad bottom right, either way up
 * (`side` 'stickLeft', the default: J, 2026-12-21); 'stickRight' mirrors both across the screen.
 */
export function controlSpots(w: number, h: number, c: ControlsLayout = DEFAULT_CONTROLS_LAYOUT, side: ControlsSide = DEFAULT_CONTROLS_SIDE): { stick: { x: number; y: number }; pad: { x: number; y: number } } {
  const l = w > h ? c.landscape : c;
  // Each distance is from the control's own side edge, so mirroring keeps it.
  const left = side === 'stickLeft';
  return {
    stick: { x: left ? l.stickFromSidePx : w - l.stickFromSidePx, y: h - l.stickFromBottomPx },
    pad: { x: left ? w - l.padFromSidePx : l.padFromSidePx, y: h - l.padFromBottomPx },
  };
}
