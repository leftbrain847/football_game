/**
 * RedZone's controls, kept as they are (J: better than Retro Bowl's), ported from RedZone
 * `games/disk-football/client/src/game/{touchControls,controls}.ts` and `games/disk-football/src/aim.ts`:
 *
 * - **Throw (phone):** pull back anywhere like a slingshot; a light shadow shows where the ball lands and snaps onto a
 *   receiver's catch dot when it comes near (a ring marks it). Settle and let go for a touch ball, let go mid-flick for a
 *   bullet; back to where you started cancels; behind the QB throws it away. Pull before the snap: it snaps and throws.
 * - **Catch dots:** per receiver, where a ball thrown now would meet him; they glow when that spot is open.
 * - **Carry:** the dial at the bottom centre steers the ball carrier like an analog stick, after the catch and (new
 *   here) after the handoff on runs. Taps on PITCH, the d-pad's middle, lateral (`pitch_pad.ts`): one to the nearest teammate not ahead of you, two the next.
 * - **Scramble (new here):** while the QB holds the ball on a pass the dial shows; grab it (or press an arrow key) and
 *   he tucks it and runs, steered by the dial from then on.
 * - **Pre-snap:** tap a receiver to change his route.
 * - **Keyboard (PC):** A S D F G are the receivers left to right (Shift + letter picks one pre-snap, 1-9 its route),
 *   tap a letter for a touch ball, hold for a bullet; X throws it away; arrows steer; a letter while carrying
 *   laterals; Space hikes; Enter next play; Esc backs out.
 *
 * Pure: no DOM, no clock. Screen px are CSS px with y down; field yards are the offense's frame.
 */
import { computeWindows, distance, isReceiver, noThrow, type PlayState, type ResolvedConfig, type ThrowStyle, type Vec } from '../../engine/src';

/** A receiver's catch dot: where a ball thrown now would meet him, and how open that spot is (0 closed - 1 open). */
export interface CatchDot {
  receiverId: string;
  at: Vec;
  open: number;
}

/** How a pull becomes a throw distance: fine control short, reach long. */
export interface PullCurve {
  /** A pull of this fraction of the full pull or less throws nothing (0-1). */
  dead: number;
  /** Throw distance at a full pull, in yards. */
  maxYds: number;
  /** Distance grows as fraction^exponent (1 = linear; higher = finer short, faster deep). */
  exponent: number;
}

/** How strongly a release is pulled onto a nearby catch dot. */
export interface SnapRule {
  /** A release this close to a dot throws to that receiver, in yards… */
  radiusYds: number;
  /** …plus this much per yard of throw, since long pulls are coarse. */
  perYd: number;
}

/** Phone controls: pull back to throw to a spot, the dial to steer, taps to lateral. All sizes in CSS px / ms. */
export interface TouchConfig {
  sling: {
    /** A pull this long (from wherever the thumb landed) is a full-length throw, in px. */
    fullPullPx: number;
    curve: PullCurve;
    /** Let go while still moving at least this fast (px/ms) for a bullet; settle first for a touch ball. */
    bulletPxPerMs: number;
    /** Release speed is measured over the last this many ms. */
    releaseWindowMs: number;
  };
  snap: SnapRule;
  /** A tap is shorter than this… */
  tapMaxMs: number;
  /** …and moves less than this. */
  tapMaxMovePx: number;
  /** Taps this close together count as one double/triple tap. */
  multiTapMs: number;
  /** Before the snap, a tap this close to a receiver (on screen) picks him to change his route, in px. */
  pickRadiusPx: number;
  dial: {
    /** A touch that starts within this distance of the dial's centre steers (any other touch aims or taps). */
    grabRadiusPx: number;
    /** Thumb this far from the centre is full lean; the knob is drawn out to it. */
    radiusPx: number;
    /** Inside this, the carrier runs straight upfield. */
    deadZonePx: number;
  };
}

/** How the catch dots read: a margin (yards a defender is from beating the receiver there) from closed to open. */
export interface DotStyle {
  closedMarginYds: number;
  openMarginYds: number;
}

/** Every key binding in one place (`KeyboardEvent.key`, lower-case). */
export interface ControlsConfig {
  /** Receivers left to right on the field. */
  receivers: string[];
  /** Before the snap, picking a receiver needs Shift held with its letter, so a stray tap never changes the call. */
  pickNeedsShift: boolean;
  throwAway: string[];
  /** Hike before the snap; next play after the whistle. */
  hike: string[];
  next: string[];
  back: string[];
  steer: Record<string, Vec>;
  /** Holding a receiver key at least this long throws a bullet; a tap throws touch, in ms. */
  bulletHoldMs: number;
  touch: TouchConfig;
  dots: DotStyle;
}

export const DEFAULT_CONTROLS: ControlsConfig = {
  receivers: ['a', 's', 'd', 'f', 'g'],
  pickNeedsShift: true,
  throwAway: ['x', 'backspace'],
  hike: [' '],
  next: ['enter'],
  back: ['escape'],
  steer: { arrowup: { x: 0, y: 1 }, arrowdown: { x: 0, y: -1 }, arrowleft: { x: -1, y: 0 }, arrowright: { x: 1, y: 0 } },
  bulletHoldMs: 180,
  touch: {
    // A third of the pull reaches ~9 yards, two thirds ~29, a full pull 60: precise short, room to go deep.
    sling: { fullPullPx: 230, curve: { dead: 0.07, maxYds: 60, exponent: 1.7 }, bulletPxPerMs: 0.6, releaseWindowMs: 90 },
    snap: { radiusYds: 3.5, perYd: 0.08 },
    tapMaxMs: 220,
    tapMaxMovePx: 14,
    multiTapMs: 260,
    pickRadiusPx: 34,
    dial: { grabRadiusPx: 90, radiusPx: 44, deadZonePx: 6 },
  },
  dots: { closedMarginYds: 0, openMarginYds: 4 },
};

/** Yards of throw for a pull of `fraction` of the full pull (clamped to 0-1); 0 inside the dead zone. */
export function pullYards(fraction: number, c: PullCurve): number {
  const f = Math.min(1, Math.max(0, fraction));
  if (f <= c.dead) return 0;
  return c.maxYds * Math.pow((f - c.dead) / (1 - c.dead), c.exponent);
}

/** Margin (yards) → how open, 0-1, between the closed and open margins. */
export function openness(marginYds: number, closedYds: number, openYds: number): number {
  if (openYds <= closedYds) return marginYds >= openYds ? 1 : 0;
  return Math.min(1, Math.max(0, (marginYds - closedYds) / (openYds - closedYds)));
}

/** The dot a release at `spot` snaps to, if any: the nearest within the snap radius (which grows with the throw). */
export function snapToDot(spot: Vec, from: Vec, dots: readonly CatchDot[], rule: SnapRule): CatchDot | null {
  const reach = rule.radiusYds + rule.perYd * Math.hypot(spot.x - from.x, spot.y - from.y);
  let best: CatchDot | null = null;
  let bestD = reach;
  for (const d of dots) {
    const dist = Math.hypot(d.at.x - spot.x, d.at.y - spot.y);
    if (dist <= bestD) {
      best = d;
      bestD = dist;
    }
  }
  return best;
}

/** Dots part way between two ticks (matched by receiver), so they glide instead of stepping. */
export function blendDots(prev: readonly CatchDot[], curr: readonly CatchDot[], t: number): CatchDot[] {
  return curr.map((c) => {
    const p = prev.find((d) => d.receiverId === c.receiverId);
    if (!p) return c;
    return { receiverId: c.receiverId, at: { x: p.at.x + (c.at.x - p.at.x) * t, y: p.at.y + (c.at.y - p.at.y) * t }, open: p.open + (c.open - p.open) * t };
  });
}

/** The catch dots for this tick: only while the QB holds the ball on a pass, live. */
export function catchDots(state: PlayState, config: ResolvedConfig, style: DotStyle): CatchDot[] {
  if (state.phase !== 'live' || state.call.type !== 'pass' || state.ball.status !== 'held') return [];
  const qb = state.disks.find((d) => d.role === 'QB');
  if (!qb || state.ball.carrierId !== qb.id) return [];
  // New plays: a read option has nobody to throw to; an RPO and a screen only the men on routes.
  if (noThrow(state)) return [];
  const out = state.option || state.screen ? new Set(state.disks.filter((d) => (d.routeId !== null && d.path !== null) || d.id === state.screen?.targetId).map((d) => d.id)) : null;
  return computeWindows(state, config, 0).filter((w) => !out || out.has(w.receiverId)).map((w) => ({ receiverId: w.receiverId, at: w.throwNow.target, open: openness(w.throwNow.marginYds, style.closedMarginYds, style.openMarginYds) }));
}

/** Where a pull lands the ball: opposite the pull (screen px, y down), its length turned into yards from the QB; `null` in the dead zone. */
export function slingSpot(qb: Vec, pullPx: Vec, t: TouchConfig): Vec | null {
  const len = Math.hypot(pullPx.x, pullPx.y);
  const yds = pullYards(len / t.sling.fullPullPx, t.sling.curve);
  if (yds <= 0) return null;
  return { x: qb.x - (pullPx.x / len) * yds, y: qb.y + (pullPx.y / len) * yds };
}

export type Sample = { x: number; y: number; at: number };

/** Let go mid-motion for a bullet (aimed where the finger was as the flick began), settled for a touch ball. */
export function slingRelease(samples: readonly Sample[], now: number, t: TouchConfig): { style: ThrowStyle; aimFrom: Sample | undefined } {
  const recent = samples.filter((p) => now - p.at <= t.sling.releaseWindowMs);
  const first = recent[0];
  const last = recent[recent.length - 1];
  if (!first || !last || last === first) return { style: 'touch', aimFrom: last };
  const speed = Math.hypot(last.x - first.x, last.y - first.y) / Math.max(1, last.at - first.at);
  return speed >= t.sling.bulletPxPerMs ? { style: 'bullet', aimFrom: first } : { style: 'touch', aimFrom: last };
}

/** The dial as an analog stick: heading = the thumb's direction from the centre (screen y down → field y up). */
export function dialSteer(thumb: Vec, centre: Vec, t: TouchConfig): { heading: Vec; knob: Vec } {
  const dx = thumb.x - centre.x;
  const dy = thumb.y - centre.y;
  const len = Math.hypot(dx, dy);
  const reach = Math.min(len, t.dial.radiusPx);
  const knob = len === 0 ? { x: 0, y: 0 } : { x: (dx / len) * reach, y: (dy / len) * reach };
  return { heading: len <= t.dial.deadZonePx ? { x: 0, y: 1 } : { x: dx / len, y: -dy / len }, knob };
}

/** Teammates who can take a lateral now (not ahead of the carrier), nearest first: a tap goes to the 1st, a double tap the 2nd… */
export function lateralOrder(state: PlayState, config: ResolvedConfig): string[] {
  const carrier = state.yac && state.disks.find((d) => d.id === state.yac?.carrierId);
  if (!carrier) return [];
  return state.disks
    .filter((d) => isReceiver(d) && d.id !== carrier.id && d.pos.y <= carrier.pos.y + config.yac.lateral.forwardToleranceYds)
    .sort((a, b) => distance(a.pos, carrier.pos) - distance(b.pos, carrier.pos))
    .map((d) => d.id);
}

/** A release at `spot`: to the receiver whose dot it snaps to, else the spot itself; behind the QB throws it away. */
export function throwFor(spot: Vec, qb: Vec, style: ThrowStyle, dots: readonly CatchDot[], rule: SnapRule):
  | { type: 'throw'; receiverId: string; style: ThrowStyle }
  | { type: 'throwAt'; x: number; y: number; style: ThrowStyle }
  | { type: 'throwAway' } {
  if (spot.y < qb.y) return { type: 'throwAway' };
  const dot = snapToDot(spot, qb, dots, rule);
  return dot ? { type: 'throw', receiverId: dot.receiverId, style } : { type: 'throwAt', x: spot.x, y: spot.y, style };
}

/** Each receiver's key for one play: the receiver letters dealt left to right as the play lines up. */
export type ReceiverKeys = Record<string, string>;

export function dealReceiverKeys(state: Pick<PlayState, 'disks'>, c: ControlsConfig): ReceiverKeys {
  const ids = state.disks.filter(isReceiver).sort((a, b) => a.pos.x - b.pos.x).map((d) => d.id);
  return Object.fromEntries(c.receivers.flatMap((key, i) => (ids[i] ? [[key, ids[i]]] : [])));
}

/** Each receiver's colour for this play: the tints in key order. */
export function receiverTints(keys: ReceiverKeys, c: ControlsConfig, tints: readonly string[]): Record<string, string> {
  return Object.fromEntries(c.receivers.flatMap((key, i) => (keys[key] && tints[i] ? [[keys[key], tints[i]]] : [])));
}

/** What the player can do right now. */
export type Moment = 'presnap' | 'throw' | 'handoff' | 'carry' | 'watch' | 'over';

export function momentOf(state: PlayState): Moment {
  if (state.phase === 'presnap') return 'presnap';
  if (state.phase === 'resolved') return 'over';
  if (state.yac) return 'carry';
  const qb = state.disks.find((d) => d.role === 'QB');
  if (state.ball.status === 'held' && state.ball.carrierId === qb?.id) return state.call.type === 'run' ? 'handoff' : 'throw';
  return 'watch';
}

/** What a key press means at a moment (before the game checks it can do it). */
export type KeyAction =
  | { kind: 'pick'; receiverId: string }
  | { kind: 'route'; index: number }
  | { kind: 'hike' }
  | { kind: 'aim'; receiverId: string }
  | { kind: 'throwAway' }
  /** An arrow key while the QB holds the ball on a pass: he tucks it and runs. */
  | { kind: 'scramble' }
  | { kind: 'lateral'; receiverId: string }
  | { kind: 'steer' }
  | { kind: 'next' }
  | { kind: 'back' }
  | null;

/** Map a key press (lower-case key, Shift, a digit 1-9 by position or null) to an action for this moment. */
export function keyAction(key: string, shift: boolean, digit: number | null, moment: Moment, keys: ReceiverKeys, c: ControlsConfig, carrierId: string | null = null): KeyAction {
  if (c.steer[key]) return moment === 'carry' ? { kind: 'steer' } : moment === 'throw' ? { kind: 'scramble' } : null;
  const receiver = keys[key];
  if (moment === 'presnap') {
    if (receiver && (shift || !c.pickNeedsShift)) return { kind: 'pick', receiverId: receiver };
    if (digit !== null) return { kind: 'route', index: digit - 1 };
    if (c.hike.includes(key) || c.next.includes(key)) return { kind: 'hike' };
    if (c.back.includes(key)) return { kind: 'back' };
    return null;
  }
  if (moment === 'over') return c.next.includes(key) || c.hike.includes(key) ? { kind: 'next' } : null;
  if (moment === 'throw') {
    if (receiver) return { kind: 'aim', receiverId: receiver };
    if (c.throwAway.includes(key)) return { kind: 'throwAway' };
    return null;
  }
  if (moment === 'carry' && receiver && receiver !== carrierId) return { kind: 'lateral', receiverId: receiver };
  return null;
}

/** The steering vector from held arrow keys (x across, y downfield); 0,0 = straight upfield. */
export function steerFromKeys(held: Iterable<string>, c: ControlsConfig): Vec {
  let x = 0;
  let y = 0;
  for (const k of held) {
    x += c.steer[k]?.x ?? 0;
    y += c.steer[k]?.y ?? 0;
  }
  return { x, y };
}

/** A number key 1-9 by position (so Shift or a keyboard layout doesn't change it); `null` otherwise. */
export const digitOfCode = (code: string): number | null => {
  const m = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  return m ? Number(m[1]) : null;
};

/** The receiver nearest a tap on screen, within the pick radius (receivers' screen positions given). */
export function pickAt(tap: Vec, onScreen: readonly { id: string; at: Vec }[], radiusPx: number): string | null {
  let best: string | null = null;
  let bestD = radiusPx;
  for (const r of onScreen) {
    const d = Math.hypot(r.at.x - tap.x, r.at.y - tap.y);
    if (d <= bestD) {
      best = r.id;
      bestD = d;
    }
  }
  return best;
}
