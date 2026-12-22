/**
 * The game screen's HUD at the snap (J, 2026-12-06: "full display aside from clock should go full or near transparent
 * on snap"; "words on move performance flash too briefly to be seen"; 2026-12-11: the score bug, now TV size, and the
 * corner buttons fade to ~35% from the snap to the whistle; the buttons still take no taps then, as on 2026-12-06;
 * later on 2026-12-11: "Maybe pause and only pause remains visible post snap": from the snap to the whistle every corner
 * button is hidden except ❚❚, which stays and takes taps, so a phone can pause mid-play). Pure: which parts of the HUD fade while the ball
 * is live (J, 2026-12-22: the camera toggle stays up and tappable too, "during all forms of all game play"), how far and how fast, how the controls you're using stay usable, and the timing of the words that pop over
 * the play. The DOM side is src/client/game/hud.ts (`Hud.snapFade`, `Hud.pop`) and game.css (`.game.snap-live`), whose
 * numbers a test holds to these.
 */

/** Every part of the game screen's HUD. */
export type HudPart =
  | 'clock' // the score bug's clock (period, time; the snap or drive count in a drive-count game)
  | 'scorebug' // the score bug's teams, scores and timeout pips
  | 'situation' // the score bug's down, distance and the ball's spot
  | 'buttons' // the corner buttons but ❚❚ and the camera toggle: ? in Learn to play (src/game/hud_buttons.ts)
  | 'camera' // the camera toggle (top right)
  | 'pause' // the ❚❚ pause button (top left)
  | 'facecam' // the carrier's face shot
  | 'banner' // the result banner (it comes up after the whistle)
  | 'note' // the coach's note (after the whistle)
  | 'milestone' // the milestone caption (after the whistle)
  | 'helpCallout' // the tutorial's "All controls are here"
  | 'radar' // the all-22 radar (tap a receiver to throw)
  | 'stick' // the steering stick
  | 'pad' // the flick pad
  | 'slingRing' // the QB's slingshot ring
  | 'pointers' // edge pointers to receivers off the screen
  | 'hint' // the hint line (instructions, a defender's callouts)
  | 'pop'; // the word over the play ("TRUCK!", "Juked him!")

/**
 * What a part does at the snap. `keep`: as it is (the words that tell you what just happened, pointers that are part of
 * the read). `fade`: down to `fadeAlpha` and no taps until the whistle. `dim`: down to `dimAlpha` (still readable)
 * and no taps until the whistle: the score bug. `hide`: gone (opacity 0, not shown) and no taps until the whistle: the
 * corner buttons. `stay`: a corner button left up, at `stayAlpha` (or its own `partAlphas`), and it takes taps (❚❚, J 2026-12-11; the camera toggle, J 2026-12-22).
 * `control`: something you play with: down to `controlIdleAlpha` while you aren't touching it, full while you are (the
 * knob held, the lit arm, a pull), and it always takes touches.
 */
export type FadeRole = 'keep' | 'fade' | 'dim' | 'hide' | 'stay' | 'control';

export interface HudPopConfig {
  /** Time to come in (scale from `inScale` to 1, fade in). */
  inMs: number;
  /** Time a word stays up at full, unless the caller gives its own. */
  holdMs: number;
  /** Time to fade out (drifting up `driftPx`). */
  outMs: number;
  /** Scale the word comes in from. */
  inScale: number;
  /** How far it drifts up as it fades, px. */
  driftPx: number;
}

export interface HudFadeConfig {
  /** Off: the HUD stays as it is through the snap. */
  enabled: boolean;
  /** Opacity of a faded part while the ball is live (0 = gone). */
  fadeAlpha: number;
  /** Opacity of a dimmed part (the score bug) while the ball is live: see-through, still there. */
  dimAlpha: number;
  /** Opacity of a part that stays up and takes taps while the ball is live (❚❚): as see-through as the score bug. */
  stayAlpha: number;
  /** Opacity of a control you aren't touching while the ball is live. */
  controlIdleAlpha: number;
  /** Fade out at the snap, ms. */
  outMs: number;
  /** Back at the whistle, ms. */
  backMs: number;
  /** A `stay` part's own opacity, where it isn't `stayAlpha`: the camera toggle's word has to be read at a glance. */
  partAlphas: Partial<Record<HudPart, number>>;
  roles: Record<HudPart, FadeRole>;
  pop: HudPopConfig;
}

export const DEFAULT_HUD_FADE: HudFadeConfig = {
  enabled: true,
  fadeAlpha: 0.08,
  dimAlpha: 0.35,
  stayAlpha: 0.35,
  controlIdleAlpha: 0.35,
  outMs: 180,
  backMs: 300,
  partAlphas: { camera: 0.6 },
  roles: {
    clock: 'dim',
    scorebug: 'dim',
    situation: 'dim',
    buttons: 'hide',
    camera: 'stay',
    pause: 'stay',
    facecam: 'fade',
    banner: 'fade',
    note: 'fade',
    milestone: 'fade',
    helpCallout: 'fade',
    radar: 'control',
    stick: 'control',
    pad: 'control',
    slingRing: 'control',
    pointers: 'keep',
    hint: 'keep',
    pop: 'keep',
  },
  pop: { inMs: 140, holdMs: 1400, outMs: 450, inScale: 1.6, driftPx: 10 },
};

/** The HUD is faded while the ball is live (snap to whistle). */
export function snapFaded(phase: string, cfg: HudFadeConfig = DEFAULT_HUD_FADE): boolean {
  return cfg.enabled && phase === 'live';
}

/**
 * A part's opacity multiplier now: 1 unless the HUD is faded; then by its role (`held`: you're touching that control
 * or it's showing feedback, such as the lit arm of a flick).
 */
export function partAlpha(part: HudPart, faded: boolean, held: boolean, cfg: HudFadeConfig = DEFAULT_HUD_FADE): number {
  if (!faded) return 1;
  const role = cfg.roles[part];
  if (role === 'keep') return 1;
  if (role === 'fade') return cfg.fadeAlpha;
  if (role === 'dim') return cfg.dimAlpha;
  if (role === 'hide') return 0;
  if (role === 'stay') return cfg.partAlphas[part] ?? cfg.stayAlpha;
  return held ? 1 : cfg.controlIdleAlpha;
}

/** A part takes taps now: always unless the HUD is faded; then a `fade`, `dim` or `hide` part takes none. */
export function takesTaps(part: HudPart, faded: boolean, cfg: HudFadeConfig = DEFAULT_HUD_FADE): boolean {
  if (!faded) return true;
  const role = cfg.roles[part];
  return role !== 'fade' && role !== 'dim' && role !== 'hide';
}

/** The parts with a role. */
export function partsWith(role: FadeRole, cfg: HudFadeConfig = DEFAULT_HUD_FADE): HudPart[] {
  return (Object.keys(cfg.roles) as HudPart[]).filter((p) => cfg.roles[p] === role);
}

export interface PopFrame {
  offset: number;
  opacity: number;
  /** Scale and rise (px, up is negative). */
  scale: number;
  y: number;
}

export interface PopPlan {
  frames: PopFrame[];
  totalMs: number;
}

/**
 * The pop word's keyframes for a hold of `holdMs` (default the config's): in, a small settle, held at full, out.
 * `reduced` (prefers-reduced-motion): no scale or drift, just on, held and a quick fade.
 */
export function popPlan(holdMs: number | null = null, reduced = false, c: HudPopConfig = DEFAULT_HUD_FADE.pop): PopPlan {
  const hold = Math.max(0, holdMs ?? c.holdMs);
  const inMs = reduced ? 0 : c.inMs;
  const settle = reduced ? 0 : Math.min(c.inMs * 0.6, hold);
  const totalMs = inMs + hold + c.outMs;
  const at = (ms: number) => (totalMs > 0 ? ms / totalMs : 1);
  const frames: PopFrame[] = reduced
    ? [
        { offset: 0, opacity: 1, scale: 1, y: 0 },
        { offset: at(hold), opacity: 1, scale: 1, y: 0 },
        { offset: 1, opacity: 0, scale: 1, y: 0 },
      ]
    : [
        { offset: 0, opacity: 0, scale: c.inScale, y: 0 },
        { offset: at(inMs), opacity: 1, scale: 0.96, y: 0 },
        { offset: at(inMs + settle), opacity: 1, scale: 1, y: 0 },
        { offset: at(inMs + hold), opacity: 1, scale: 1, y: 0 },
        { offset: 1, opacity: 0, scale: 1, y: -c.driftPx },
      ];
  return { frames, totalMs };
}

/** The share of a pop's time that the word is at full opacity. */
export function popFullMs(plan: PopPlan): number {
  const full = plan.frames.filter((f) => f.opacity === 1);
  if (full.length === 0) return 0;
  return (full[full.length - 1]!.offset - full[0]!.offset) * plan.totalMs;
}
