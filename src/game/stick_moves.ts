/**
 * Ball-carrier moves from the joystick thumb (J, 2026-12-04: "Everything should work from the joystick"). The dial
 * steers with a smooth push; a move is a sharp gesture on the same stick:
 *
 * - **Flick sideways** (snap out past `rimR` and spring back within `returnMs`): juke that way.
 * - **Flick forward**: the power move (truck a man square in front, else stiff-arm: `powerMove`). It waits until
 *   `doubleMs` after the flick reached the rim in case a second flick follows…
 * - **…two forward flicks**: hurdle (fires as the second one reaches the rim).
 * - **Flick back**: protect the ball. **Snap straight back and hold** (`slideHoldMs`): slide.
 * - **Spin the stick** (at least `spinTurnRad` round the centre within `spinMs`, kept out past `spinMinR`): spin.
 * - **Push out past the ring and hold still** (`burstR`, `holdMs`): burst. It fires once per push and never blocks a
 *   later move (burst gives way in the engine, `moves.giveWay`).
 *
 * Steering never fires a move: a cut, however fast, that stays where it went is steering, and so is any slow push,
 * arc or correction (tested with steering paths in `test/game/stick_moves.test.ts`).
 *
 * Pure and clock-free: a reducer over the thumb's samples, in stick units (the thumb's offset from the dial's centre
 * divided by the dial's radius; screen y down, not clamped to the rim). The host calls `stickStep` with each sample,
 * with `null` when the thumb lifts, and `stickTick` each frame for the moves that come from holding still.
 */
import type { MoveKind } from '../../engine/src';

export interface StickConfig {
  /** A snap reaches at least this far out (stick radii)… */
  rimR: number;
  /** …having moved at least this far (stick radii)… */
  snapMinR: number;
  /** …within this long, ms. */
  snapMs: number;
  /** A snap springs back when the thumb comes back within this of where it started (stick radii)… */
  returnR: number;
  /** …within this long of the snap starting, ms. Lifting the thumb counts as springing back. */
  returnMs: number;
  /** Sideways when the sideways part is at least this many times the up-down part; up or down when that part is larger; between, it's steering. */
  sidewaysRatio: number;
  /** A second forward flick reaching the rim within this long of the first is a hurdle; none, and the first is the power move (once it has sprung back), ms. */
  doubleMs: number;
  /** A slide: snapped back within this angle of straight back (radians) and held there this long, ms. */
  slideConeRad: number;
  slideHoldMs: number;
  /** …from a thumb no further back than this (stick units, y down): pulling further round to the back is steering. */
  slideFromY: number;
  /** A spin: the thumb goes this far round the centre (radians)… */
  spinTurnRad: number;
  /** …within this long, ms… */
  spinMs: number;
  /** …all of it at least this far out (stick radii). */
  spinMinR: number;
  /** A burst: the thumb held at least this far out (past the drawn ring)… */
  burstR: number;
  /** …within this of one spot (stick radii)… */
  holdJitterR: number;
  /** …this long, ms. */
  holdMs: number;
}

export const DEFAULT_STICK: StickConfig = {
  rimR: 0.8,
  snapMinR: 0.7,
  snapMs: 100,
  returnR: 0.45,
  returnMs: 250,
  sidewaysRatio: 1.2,
  doubleMs: 120,
  slideConeRad: 0.5,
  slideHoldMs: 300,
  slideFromY: 0.3,
  spinTurnRad: 3.5,
  spinMs: 650,
  spinMinR: 0.5,
  burstR: 1.5,
  holdJitterR: 0.2,
  holdMs: 320,
};

/** A thumb sample in stick units (offset from the centre / radius, screen y down) at `at` ms. */
export interface StickSample { x: number; y: number; at: number }
/** What a stick gesture asks for: the same pick the off-stick flicks and keys send (`moveInput`). */
export interface StickMove { move: MoveKind | 'power'; dir?: -1 | 1 }

type Way = 'side' | 'up' | 'down';
/** A snap out: where it started and its farthest point from there (its way is read from that point, from the centre). */
interface Snap { from: StickSample; peak: StickSample; startAt: number; rimAt: number }

export interface StickState {
  /** The thumb's recent samples (since the last move fired), newest last. */
  samples: StickSample[];
  /** A snap out that hasn't sprung back or settled yet. */
  snap: Snap | null;
  /** A forward flick (sprung back) reached the rim at this time: the power move, unless a second one comes within `doubleMs`. */
  power: number | null;
  /** Snapped straight back at this time and still there: a slide at `slideHoldMs`. */
  slide: number | null;
  /** Where the thumb has held still since when, and whether that hold has fired its burst. */
  still: { x: number; y: number; at: number; fired: boolean } | null;
  /** The thumb is off the stick. */
  up: boolean;
  /** A burst fired and the thumb hasn't come back inside the rim since: no other burst from this push. */
  bursted: boolean;
}

export const newStick = (): StickState => ({ samples: [], snap: null, power: null, slide: null, still: null, up: true, bursted: false });

const len = (p: { x: number; y: number }): number => Math.hypot(p.x, p.y);
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

function wayOf(p: { x: number; y: number }, c: StickConfig): Way | null {
  const ax = Math.abs(p.x), ay = Math.abs(p.y);
  if (ax >= c.sidewaysRatio * ay) return 'side';
  if (ay <= ax) return null;
  return p.y < 0 ? 'up' : 'down';
}

/** How far the thumb has gone round the centre (signed radians) over its newest run of samples out past `spinMinR` within `spinMs`. */
export function stickSweep(samples: readonly StickSample[], now: number, c: StickConfig = DEFAULT_STICK): number {
  let turn = 0;
  for (let i = samples.length - 1; i > 0; i--) {
    const b = samples[i]!, a = samples[i - 1]!;
    if (now - a.at > c.spinMs || len(a) < c.spinMinR || len(b) < c.spinMinR) break;
    let d = Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    turn += d;
  }
  return turn;
}

/** A move fired: start over from this sample (so nothing from before it can fire again). */
function fired(s: StickState, at: StickSample | null, move: StickMove, keepPower = false): { state: StickState; moves: StickMove[] } {
  return {
    state: { samples: at ? [at] : [], snap: null, power: keepPower ? s.power : null, slide: null, still: at ? { x: at.x, y: at.y, at: at.at, fired: true } : null, up: !at, bursted: s.bursted },
    moves: [move],
  };
}

/** The flick a snap that sprang back makes (a forward one waits for a possible second: `power`). */
function flick(s: StickState, snap: Snap, sample: StickSample | null, c: StickConfig): { state: StickState; moves: StickMove[] } {
  const way = wayOf(snap.peak, c);
  if (!way) return { state: { ...s, snap: null, slide: null }, moves: [] };
  if (way === 'side') return fired(s, sample, { move: 'juke', dir: snap.peak.x < 0 ? -1 : 1 });
  if (way === 'down') return fired(s, sample, { move: 'protect' });
  return { state: { ...s, snap: null, slide: null, power: snap.rimAt }, moves: [] };
}

/** Time passing with no new sample: the moves that come from waiting (power after its double window, slide, burst). */
export function stickTick(s: StickState, now: number, c: StickConfig = DEFAULT_STICK): { state: StickState; moves: StickMove[] } {
  if (s.power !== null && now - s.power > c.doubleMs) return { state: { ...s, power: null }, moves: [{ move: 'power' }] };
  if (s.up) return { state: s, moves: [] };
  const last = s.samples[s.samples.length - 1] ?? null;
  if (s.slide !== null && now - s.slide >= c.slideHoldMs) return fired(s, last, { move: 'slide' });
  // (A snap that didn't spring back in time is dropped by the next sample, by its own time: a slow frame that hands
  // over the way back late must not lose the flick.)
  const st = s.still;
  if (st && !st.fired && !s.bursted && len(st) >= c.burstR && now - st.at >= c.holdMs) return { state: { ...s, still: { ...st, fired: true }, bursted: true }, moves: [{ move: 'burst' }] };
  return { state: s, moves: [] };
}

/**
 * A new thumb sample, or `null` with the time it lifted (the stick springs back to the centre). Everything is timed by
 * the samples' own times (the touch's event times), never by when they were handled: a page that hands over a
 * frame's touches late (a slow frame) still sees a quick flick as quick. `now` is only the lift's time.
 */
export function stickStep(s0: StickState, sample: StickSample | null, now: number, c: StickConfig = DEFAULT_STICK): { state: StickState; moves: StickMove[] } {
  if (sample) now = sample.at;
  // Whatever waiting has already earned, first (a power move whose double window closed, a slide, a burst).
  const t = stickTick(s0, now, c);
  const out: StickMove[] = [...t.moves];
  let s = t.state;
  const done = (r: { state: StickState; moves: StickMove[] }) => ({ state: r.state, moves: [...out, ...r.moves] });

  if (!sample) {
    // Lifting the thumb springs the stick back to the centre: a snap from there, still out, is a flick.
    const snap = s.snap;
    const base: StickState = { ...s, samples: [], snap: null, slide: null, still: null, up: true, bursted: false };
    if (snap && now - snap.startAt <= c.returnMs && len(snap.from) <= c.returnR) return done(flick(base, snap, null, c));
    return done({ state: base, moves: [] });
  }

  // Keep the window, plus the newest sample from before it: a thumb that holds still sends no samples, so where it
  // was a moment ago is the last one it sent.
  const keep = Math.max(c.spinMs, c.returnMs, c.snapMs) + 100;
  const older = s.samples.filter((p) => sample.at - p.at > keep);
  const samples = [...older.slice(-1), ...s.samples.filter((p) => sample.at - p.at <= keep), sample];
  let before: StickSample | null = null;
  for (const p of samples) if (p !== sample && sample.at - p.at > c.snapMs) before = p;
  const r = len(sample);
  const moved = !s.still || dist(sample, s.still) > c.holdJitterR;
  s = { ...s, samples, up: false, bursted: s.bursted && r >= c.rimR, still: moved ? { x: sample.x, y: sample.y, at: sample.at, fired: false } : s.still };

  // Spin: round the centre far enough, fast enough.
  if (Math.abs(stickSweep(samples, sample.at, c)) >= c.spinTurnRad) return done(fired(s, sample, { move: 'spin' }));

  // A slide holds only while the thumb stays out and straight back.
  const back = r >= c.rimR && Math.abs(Math.atan2(sample.x, sample.y)) <= c.slideConeRad;
  if (s.slide !== null && !back) s = { ...s, slide: null };

  // A snap that didn't spring back in time was steering: drop it, and this sample may start a new one.
  if (s.snap && sample.at - s.snap.startAt > c.returnMs) s = { ...s, snap: null };
  if (s.snap) {
    const snap = dist(sample, s.snap.from) > dist(s.snap.peak, s.snap.from) ? { ...s.snap, peak: sample } : s.snap;
    // Snapped straight back (from anywhere but already back): a slide once it has held there long enough.
    const slide = s.slide ?? (back && snap.from.y <= c.slideFromY ? sample.at : null);
    s = { ...s, snap, slide };
    if (dist(sample, snap.from) <= c.returnR && sample.at - snap.startAt <= c.returnMs) return done(flick(s, snap, sample, c));
    return done({ state: s, moves: [] });
  }

  // A new snap: out to the rim, far from where the thumb was a moment ago.
  if (r < c.rimR) return done({ state: s, moves: [] });
  let from: StickSample | null = null;
  const held = before ? [{ ...before, at: sample.at - c.snapMs }] : [];
  for (const p of [...held, ...samples]) if (sample.at - p.at <= c.snapMs && p !== sample && dist(p, sample) >= c.snapMinR && (!from || dist(p, sample) > dist(from, sample))) from = p;
  if (!from) return done({ state: s, moves: [] });
  // The second forward flick: hurdle, at once.
  if (s.power !== null && wayOf(sample, c) === 'up') return done(fired(s, sample, { move: 'hurdle' }));
  const slide = back && from.y <= c.slideFromY ? sample.at : null;
  return done({ state: { ...s, snap: { from, peak: sample, startAt: from.at, rimAt: sample.at }, slide }, moves: [] });
}
