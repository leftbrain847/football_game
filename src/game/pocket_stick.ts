/**
 * The stick in the pocket (J, 2026-12-06: "QB needs a circle/dial as well"): while you hold the ball on a pass, the
 * right thumb on the stick moves the QB (the engine's `qbMove`: step up, slide, drift, roll out) and he can still throw;
 * on the QB's ring (src/game/sling_ring.ts) the same thumb pulls the slingshot. Lift off one and touch the other to
 * switch. He tucks it and runs (the engine's `scramble`) when you push past the stick's rim and hold there
 * (`tuckR`, `tuckHoldMs`: well past where the knob stops, so a full push never tucks by itself), or when he crosses the
 * line (the engine does that). A quick flick past the rim and back is nothing: in the pocket the stick has no moves.
 *
 * Pure and clock-free: a reducer over the thumb's samples in stick units (offset / dial radius, screen y down, not
 * clamped), the same samples the carrier's stick reads (`stick_moves.ts`).
 */
import type { PlayerInput, Vec } from '../../engine/src';
import type { StickSample } from './stick_moves';

export interface PocketStickConfig {
  /** Inside this (stick radii) he sets his feet. */
  deadR: number;
  /** Push past this (stick radii, past the drawn rim)… */
  tuckR: number;
  /** …and hold it this long (ms): he tucks it and runs. */
  tuckHoldMs: number;
  /** The move is sent rounded to this step (stick share), so a trembling thumb doesn't send an input every frame. */
  step: number;
}

export const DEFAULT_POCKET_STICK: PocketStickConfig = { deadR: 0.15, tuckR: 1.6, tuckHoldMs: 350, step: 0.05 };

export interface PocketStickState {
  /** The last move sent (x across, y downfield), `null` before any. */
  sent: Vec | null;
  /** Since when the thumb has been past `tuckR`, ms (`null`: it isn't). */
  outSince: number | null;
  /** He has tucked it: the stick steers a runner now. */
  tucked: boolean;
}

export const POCKET_IDLE: PocketStickState = { sent: null, outSince: null, tucked: false };

/** The move for a thumb at `s` (stick units, screen y down): its way, field y up, its length past the dead zone as a share of the rest, ≤ 1, rounded to `step`. */
export function pocketMoveOf(s: { x: number; y: number }, c: PocketStickConfig = DEFAULT_POCKET_STICK): Vec {
  const r = Math.hypot(s.x, s.y);
  if (r <= c.deadR) return { x: 0, y: 0 };
  const share = Math.min(1, Math.round(Math.min(1, (r - c.deadR) / (1 - c.deadR)) / c.step) * c.step);
  const round = (v: number) => Math.round(v * 1000) / 1000 + 0;
  return { x: round((s.x / r) * share), y: round((-s.y / r) * share) };
}

/** A thumb sample (`null` = lifted): the inputs to send (a `qbMove` when it changed; `scramble` once on the tuck). */
export function pocketStep(st: PocketStickState, s: StickSample | null, c: PocketStickConfig = DEFAULT_POCKET_STICK): { state: PocketStickState; inputs: PlayerInput[] } {
  if (st.tucked) return { state: s ? st : POCKET_IDLE, inputs: [] };
  if (!s) {
    // Lifted: he sets his feet (and stays wherever he got to).
    const moving = st.sent !== null && (st.sent.x !== 0 || st.sent.y !== 0);
    return { state: { ...POCKET_IDLE, sent: moving ? { x: 0, y: 0 } : st.sent }, inputs: moving ? [{ type: 'qbMove', x: 0, y: 0 }] : [] };
  }
  const out = Math.hypot(s.x, s.y) >= c.tuckR;
  const outSince = out ? (st.outSince ?? s.at) : null;
  if (outSince !== null && s.at - outSince >= c.tuckHoldMs) return { state: { sent: st.sent, outSince: null, tucked: true }, inputs: [{ type: 'scramble' }] };
  const move = pocketMoveOf(s, c);
  const same = st.sent !== null && st.sent.x === move.x && st.sent.y === move.y;
  return { state: { sent: move, outSince, tucked: false }, inputs: same ? [] : [{ type: 'qbMove', x: move.x, y: move.y }] };
}

/** The Controls sheet's lines for it (J, 2026-12-06): which thumb does what while you hold the ball on a pass. */
export const POCKET_HELP = {
  how: 'Right thumb: on the stick it moves the QB, on his ring it pulls to throw. Lift and touch the other to switch; a throw on the move is less sharp',
  tuck: "Push past the stick's rim and hold, or cross the line",
} as const;

/** Each frame: a thumb held past the rim long enough tucks it even if it hasn't moved. */
export function pocketTick(st: PocketStickState, now: number, c: PocketStickConfig = DEFAULT_POCKET_STICK): { state: PocketStickState; inputs: PlayerInput[] } {
  if (st.tucked || st.outSince === null || now - st.outSince < c.tuckHoldMs) return { state: st, inputs: [] };
  return { state: { sent: st.sent, outSince: null, tucked: true }, inputs: [{ type: 'scramble' }] };
}
