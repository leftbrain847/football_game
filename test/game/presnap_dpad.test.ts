/**
 * The d-pad before the snap (J, 2026-12-21; docs/decisions/pad_play_map.md): a tap in its middle hikes, a swipe or a
 * press on an arm calls that way's play (left and right flip), and a swipe from, to or across the middle never hikes.
 * The pure gesture, then the game screen run headless (./tap_screen_harness.ts).
 */
import { describe, expect, it } from 'vitest';
import { hooks, key, lineUp, places, press, rec, start, stop, wait } from './tap_screen_harness';
import { DEFAULT_CONTROL_PLACES, NO_PLACES, resolvePlaces } from '../../src/game';
import { DEFAULT_PRESNAP_CAMERA, holdDialCentre } from '../../src/game/presnap_camera';
import { DEFAULT_PAD_SWIPE as C, padGesture, padWay, padWordSpot, PAD_WAYS } from '../../src/game/pad_swipe';
import { padPick, playFacts, type PadDirection, type PadFormation, type PadPlay } from '../../src/game/pad_plays';
import { strongSideOf, type PlayState, type PlayerInput } from '../../engine/src';

const O = { x: 300, y: 600 };
const at = (dx: number, dy: number) => ({ x: O.x + dx, y: O.y + dy });
/** Each way as a unit step on the screen (y down). */
const UNIT = Object.fromEntries(PAD_WAYS.map((w, i) => [w, { x: Math.cos((i * Math.PI) / 4), y: Math.sin((i * Math.PI) / 4) }])) as Record<PadDirection, { x: number; y: number }>;
const along = (w: PadDirection, px: number, from = O) => ({ x: from.x + UNIT[w].x * px, y: from.y + UNIT[w].y * px });
const gesture = (a: { x: number; y: number }, b: { x: number; y: number }, moved = Math.hypot(b.x - a.x, b.y - a.y), ms = 100) => padGesture(a, b, moved, ms, O, 600);

describe('the gesture', () => {
  it('eight ways, each an eighth of the turn', () => {
    for (const w of PAD_WAYS) expect(padWay(UNIT[w].x, UNIT[w].y)).toBe(w);
    expect(padWay(10, -1)).toBe('right');
    expect(padWay(1, -10)).toBe('up');
  });

  it('only a tap that starts and ends in the middle hikes', () => {
    expect(gesture(O, O)).toEqual({ kind: 'hike' });
    expect(gesture(at(C.hikePx - 1, 0), at(C.hikePx - 1, 0))).toEqual({ kind: 'hike' });
    expect(gesture(at(C.hikePx + 1, 0), at(C.hikePx + 1, 0))).toBeNull();
    // Held: that is moving the control.
    expect(gesture(O, O, 0, 600)).toBeNull();
  });

  it('a swipe from the middle, to the middle or across it is a way, never a hike', () => {
    for (const w of PAD_WAYS) {
      expect(gesture(O, along(w, 40))).toEqual({ kind: 'way', way: w });
      expect(gesture(along(w, -40), O)).toEqual({ kind: 'way', way: w });
      expect(gesture(along(w, -30), along(w, 30))).toEqual({ kind: 'way', way: w });
      expect(gesture(along(w, -13), along(w, 13))).toEqual({ kind: 'way', way: w });
    }
  });

  it('a short swipe, or out and back, does nothing', () => {
    expect(gesture(O, at(C.swipeMinPx - 1, 0))).toBeNull();
    expect(gesture(O, at(0, -(C.tapMovePx + 1)))).toBeNull();
    expect(gesture(O, O, 40)).toBeNull();
  });

  it('a slow swipe is still its way; a press on an arm is that way', () => {
    expect(gesture(O, at(0, -50), 50, 3000)).toEqual({ kind: 'way', way: 'up' });
    for (const w of PAD_WAYS) expect(gesture(along(w, 42), along(w, 42))).toEqual({ kind: 'way', way: w });
  });
});

interface Offer { offer: (PadFormation & { plays: PadPlay[] }) | null; playId: string; flip: boolean }
type Hooks = { play: () => PlayState; padOffer: () => Offer; camYaw: () => number; presnapCam: () => { holdS: number; turned: boolean }; stage: () => { kind: string } };
const game = () => hooks as unknown as Hooks;
const pad = () => places().moves;
const sent = () => rec.sent as PlayerInput[];
const snaps = () => sent().filter((i) => i.type === 'snap');
/** A swipe on the d-pad, `from` and `to` relative to its middle. */
async function swipe(from: { x: number; y: number }, to: { x: number; y: number }, ms = 50): Promise<void> {
  const p = pad();
  const f = press({ x: p.x + from.x, y: p.y + from.y });
  await wait(ms);
  f.move(p.x + to.x, p.y + to.y);
  f.up();
  await wait(150);
}
const flick = (w: PadDirection) => swipe({ x: 0, y: 0 }, { x: UNIT[w].x * 40, y: UNIT[w].y * 40 });
/** What is lined up now, by what it does: the offense's side and, for a pass, whether a man runs deep. */
function lined() {
  const { offer, playId, flip } = game().padOffer();
  const s = game().play();
  const play = offer!.plays.find((p) => p.id === playId)!;
  return { playId, flip, type: s.call.type, side: s.call.type === 'run' ? s.call.dir : strongSideOf(s), routes: playFacts(play, offer!, flip).routes };
}
/** What the d-pad should call for `w` from what is selected now. */
function expected(w: PadDirection) {
  const { offer, playId, flip } = game().padOffer();
  return padPick(w, offer!, offer!.plays, { playId, flip })!;
}

const SIZES = [[390, 844], [844, 390], [360, 640]] as const;
const PICKS = PAD_WAYS.filter((w) => w !== 'left' && w !== 'right');

for (const [w, h] of SIZES) {
  describe(`in the game (${w} x ${h})`, () => {
    it('each way calls its play; no swipe hikes; the middle then hikes', async () => {
      await lineUp(w, h, 'pass');
      rec.sent.length = 0;
      for (const way of [...PICKS, 'upLeft', 'up'] as const) {
        const want = expected(way);
        await flick(way);
        const got = lined();
        expect([way, got.playId, got.flip]).toEqual([way, want.playId, want.flip]);
        // Runs on the left diagonals, passes on the right and up and down.
        expect([way, got.type]).toEqual([way, way === 'upLeft' || way === 'downLeft' ? 'run' : 'pass']);
        if (way === 'up') expect(got.routes.deep).toBeGreaterThan(0);
        expect(game().play().phase).toBe('presnap');
      }
      expect(snaps()).toEqual([]);
      press(pad()).up();
      await wait(100);
      expect(snaps()).toEqual([{ type: 'snap' }]);
    });

    it('left and right flip the call to that side, and leave it when it already goes there', async () => {
      for (const play of ['pass', 'run'] as const) {
        await lineUp(w, h, play);
        rec.sent.length = 0;
        const id = game().padOffer().playId;
        for (const [way, side] of [['left', -1], ['right', 1], ['right', 1], ['left', -1]] as const) {
          await flick(way);
          const got = lined();
          expect([play, way, got.playId, got.side]).toEqual([play, way, id, side]);
        }
        // A new call keeps your side.
        const flipped = game().padOffer().flip;
        await flick('up');
        expect(game().padOffer().flip).toBe(flipped);
        expect(snaps()).toEqual([]);
        stop();
      }
    });

    it('from, to and across the middle, short, wandering and slow: never a hike', async () => {
      await lineUp(w, h, 'pass');
      rec.sent.length = 0;
      const none = async (from: { x: number; y: number }, to: { x: number; y: number }, ms = 50) => {
        await swipe(from, to, ms);
        expect([from, to, snaps()]).toEqual([from, to, []]);
        expect(game().play().phase).toBe('presnap');
      };
      await none({ x: 0, y: 0 }, { x: 0, y: -50 });
      await none({ x: 0, y: 50 }, { x: 0, y: 0 });
      await none({ x: -45, y: 0 }, { x: 45, y: 0 });
      await none({ x: -12, y: 0 }, { x: 12, y: 0 });
      await none({ x: 0, y: 0 }, { x: 0, y: -18 });
      await none({ x: 0, y: 0 }, { x: 0, y: -50 }, 900);
      // Out and back to where it began.
      const p = pad();
      const f = press(p);
      f.move(p.x + 40, p.y);
      f.move(p.x, p.y);
      f.up();
      await wait(100);
      expect(snaps()).toEqual([]);
    });
  });
}

describe('around it', () => {
  it('a turned camera and its seconds stay through a call; the screen ways still mean the same side', async () => {
    Object.assign(window, { localStorage });
    for (const dir of [1, -1]) {
      await lineUp(390, 844, 'pass');
      const s = places().run;
      const f = press(s);
      f.move(s.x + dir * 60, s.y);
      await wait(900);
      f.up();
      await wait(100);
      const yaw = game().camYaw();
      expect(Math.abs(yaw)).toBeGreaterThan(30);
      for (const [way, side] of [['left', -1], ['right', 1]] as const) {
        await flick(way);
        expect(lined().side).toBe(side);
      }
      await flick('upLeft');
      expect(game().camYaw()).toBeCloseTo(yaw, 6);
      expect(game().presnapCam().turned).toBe(true);
      stop();
    }
  });

  it('a played snap after d-pad calls hands the engine the call, then the snap', async () => {
    await lineUp(390, 844, 'pass');
    rec.sent.length = 0;
    await flick('downLeft');
    const id = game().padOffer().playId;
    press(pad()).up();
    await wait(200);
    expect(sent().map((i) => i.type)).toEqual(['callPlay', 'snap']);
    expect(sent()[0]).toEqual({ type: 'callPlay', playId: id });
    expect(game().play().phase).toBe('live');
  });

  it('a receiver: a tap still opens his routes, and a call puts him down', async () => {
    await lineUp(390, 844, 'pass');
    key('s');
    await wait(50);
    await flick('up');
    expect(game().play().phase).toBe('presnap');
    expect(game().padOffer().offer).not.toBeNull();
  });
});

/** Lesson, rep and drill: one set play, which no swipe may change. */
describe('where there is nothing to pick', () => {
  const set: [string, () => Promise<Record<string, unknown>>][] = [
    ['Play rep', async () => ({ rep: { play: 'fourVerticals', name: 'Rep', side: 'offense', calls: [], players: () => [] } })],
    ['Oklahoma Run', async () => ({ drill: { onEnd: () => {} } })],
    ['Learn to play', async () => {
      const { DEFAULT_TUTORIAL } = await import('../../src/game');
      return { seed: DEFAULT_TUTORIAL.setup.seed, tutorial: { config: DEFAULT_TUTORIAL, players: () => [], onFinish: () => {}, onDone: () => {} } };
    }],
  ];
  for (const [name, opts] of set) {
    it(`${name}: no way calls a play or changes the one set up`, async () => {
      Object.assign(window, { localStorage });
      rec.sent.length = 0;
      await start(await opts());
      // The drill snaps itself; the others wait at the line.
      const before = game().play().call;
      rec.sent.length = 0;
      for (const way of PAD_WAYS) await flick(way);
      expect(sent().filter((i) => i.type === 'callPlay')).toEqual([]);
      expect(game().play().call).toEqual(before);
      expect(game().padOffer().offer).toBeNull();
      expect(snaps()).toEqual([]);
      // Where you snap it yourself, the middle still hikes.
      if (name === 'Oklahoma Run') return;
      expect([game().play().phase, game().stage().kind]).toEqual(['presnap', 'presnap']);
      press(pad()).up();
      await wait(100);
      expect(snaps()).toEqual([{ type: 'snap' }]);
    });
  }
});

describe('the d-pad is where the thumb finds it', () => {
  it('its footprint is what the gesture reads', () => {
    expect(DEFAULT_CONTROL_PLACES.radiusPx.moves).toBeGreaterThan(C.pressMinPx);
    expect(C.hikePx).toBeLessThan(C.pressMinPx);
  });
});

/** The words round the d-pad: all on the screen, apart, off HIKE and off the other controls. */
describe('the words round the d-pad', () => {
  // Wider than the 10px bold the screen draws them in (it measures its own).
  const width = (text: string) => text.length * 7;
  const P = { ...DEFAULT_CONTROL_PLACES, off: ['throw'] as const };
  const sizes = [...SIZES, [320, 568], [667, 375], [360, 375], [307, 320]] as const;

  it.each(sizes)('%i x %i, both sides', (w, h) => {
    for (const side of ['stickLeft', 'stickRight'] as const) {
      const at = resolvePlaces(NO_PLACES, w, h, null, side, P, 'pass');
      const boxes = PAD_WAYS.map((way, i) => {
        const wide = width(C.labels[way]), p = padWordSpot(i, at.moves, { w, h }, wide);
        return { way, x0: p.x - wide / 2, x1: p.x + wide / 2, y0: p.y - C.labelTallPx / 2, y1: p.y + C.labelTallPx / 2 };
      });
      const near = (b: (typeof boxes)[number], c: { x: number; y: number }) => Math.hypot(c.x - Math.max(b.x0, Math.min(b.x1, c.x)), c.y - Math.max(b.y0, Math.min(b.y1, c.y)));
      const hold = holdDialCentre(at.run, P.radiusPx.run, P.safe[w > h ? 'landscape' : 'portrait'].top);
      for (const b of boxes) {
        const label = `${side} ${b.way}`;
        expect(b.x0, label).toBeGreaterThanOrEqual(C.labelEdgePx - 1e-6);
        expect(b.x1, label).toBeLessThanOrEqual(w - C.labelEdgePx + 1e-6);
        expect(b.y0, label).toBeGreaterThanOrEqual(0);
        expect(b.y1, label).toBeLessThanOrEqual(h);
        expect(near(b, at.moves), label).toBeGreaterThan(C.hikePx);
        expect(near(b, at.camera), label).toBeGreaterThanOrEqual(P.radiusPx.camera);
        expect(near(b, at.run), label).toBeGreaterThanOrEqual(P.radiusPx.run);
        expect(near(b, hold), label).toBeGreaterThanOrEqual(DEFAULT_PRESNAP_CAMERA.dialR);
        for (const o of boxes) if (o !== b) expect(b.x0 < o.x1 && o.x0 < b.x1 && b.y0 < o.y1 && o.y0 < b.y1, `${label} ${o.way}`).toBe(false);
      }
    }
  });
});

describe('no audible chips at the line', () => {
  it('the digits still audible; the controls row holds no plays', async () => {
    Object.assign(window, { localStorage });
    await lineUp(390, 844, 'pass');
    // A played snap, so there is a recent call to audible back to.
    press(pad()).up();
    await wait(200);
    for (let i = 0; i < 80 && game().stage().kind !== 'result'; i++) await wait(500);
    key(' ');
    await wait(4000);
    key('r');
    key('1');
    await wait(3000);
    expect(game().stage().kind).toBe('presnap');
    const classes = (n: { className?: string; children?: unknown[] }): string[] => [String(n.className ?? ''), ...((n.children ?? []) as typeof n[]).flatMap(classes)];
    expect((rec.controls as { className?: string }[]).flatMap(classes).join(' ')).not.toMatch(/audible|hurry-pick/);
    const before = game().padOffer().playId;
    key('1');
    await wait(200);
    expect(game().padOffer().playId).not.toBe(before);
  });
});

describe('the Carrier row over the bottom of the field (upright)', () => {
  // Its height at 390 x 844 and 360 x 640 (measured in the browser).
  it.each([[390, 844, 141], [360, 640, 141]] as const)('%i x %i: the d-pad, its words and the stick sit above it, and HIKE still taps', async (w, h, cover) => {
    Object.assign(window, { localStorage });
    await lineUp(w, h, 'run');
    rec.cover = cover;
    const { flick: at } = hooks as unknown as { flick: () => { places: Record<'moves' | 'run', { x: number; y: number }> } };
    const p = at().places, R = DEFAULT_CONTROL_PLACES.radiusPx;
    expect(p.moves.y + C.labelPx + C.labelTallPx / 2).toBeLessThanOrEqual(h - cover);
    expect(p.run.y + R.run).toBeLessThanOrEqual(h - cover);
    rec.sent.length = 0;
    press(p.moves).up();
    await wait(100);
    expect(snaps()).toEqual([{ type: 'snap' }]);
  });
});
