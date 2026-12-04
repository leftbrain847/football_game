/**
 * The stick's own moves (src/game/stick_moves.ts): one synthetic thumb per move, and steering paths (gentle arcs,
 * full-rim cuts held, sweeps round the rim, corrections, reversing field) that must fire nothing.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_STICK, newStick, stickStep, stickTick, type StickMove, type StickSample } from '../../src/game';

type P = [number, number];
/** A thumb path: way points (stick units, y down) reached at their times (ms), sampled every `dt` ms by straight lines. */
function path(points: [number, P][], dt = 8): StickSample[] {
  const out: StickSample[] = [];
  for (let i = 0; i < points.length; i++) {
    const [t1, p1] = points[i]!;
    if (i === 0) { out.push({ x: p1[0], y: p1[1], at: t1 }); continue; }
    const [t0, p0] = points[i - 1]!;
    for (let t = t0 + dt; t < t1 + 1e-9; t += dt) {
      const k = Math.min(1, (t - t0) / Math.max(1, t1 - t0));
      out.push({ x: p0[0] + (p1[0] - p0[0]) * k, y: p0[1] + (p1[1] - p0[1]) * k, at: t });
    }
    if (out[out.length - 1]!.at < t1) out.push({ x: p1[0], y: p1[1], at: t1 });
  }
  return out;
}
/** An arc round the centre at radius r, from angle a0 to a1 (radians, screen: 0 = right, −π/2 = up). */
function arc(t0: number, t1: number, r: number, a0: number, a1: number, dt = 8): StickSample[] {
  const out: StickSample[] = [];
  for (let t = t0; t <= t1; t += dt) {
    const a = a0 + ((a1 - a0) * (t - t0)) / (t1 - t0);
    out.push({ x: r * Math.cos(a), y: r * Math.sin(a), at: t });
  }
  return out;
}
/** Run a thumb (then lift it at `liftAt`, if given) and tick every 16 ms until `endAt`: every move it fires, with times. */
function run(samples: StickSample[], liftAt?: number, endAt?: number): { move: StickMove; at: number }[] {
  let s = newStick();
  const got: { move: StickMove; at: number }[] = [];
  const last = samples[samples.length - 1]!.at;
  const end = endAt ?? Math.max(last, liftAt ?? 0) + 600;
  let i = 0;
  let lifted = false;
  for (let now = samples[0]!.at; now <= end; now += 4) {
    while (i < samples.length && samples[i]!.at <= now) {
      const r = stickStep(s, samples[i]!, samples[i]!.at);
      s = r.state;
      for (const m of r.moves) got.push({ move: m, at: samples[i]!.at });
      i++;
    }
    if (liftAt !== undefined && !lifted && now >= liftAt) {
      const r = stickStep(s, null, now);
      s = r.state;
      lifted = true;
      for (const m of r.moves) got.push({ move: m, at: now });
    }
    const r = stickTick(s, now);
    s = r.state;
    for (const m of r.moves) got.push({ move: m, at: now });
  }
  return got;
}
const moves = (g: { move: StickMove }[]) => g.map((x) => x.move);
const UP: P = [0, -1], C: P = [0, 0];

describe('moves from the stick', () => {
  it('flick sideways and spring back: a juke that way', () => {
    expect(moves(run(path([[0, C], [60, [1, 0]], [140, C]])))).toEqual([{ move: 'juke', dir: 1 }]);
    expect(moves(run(path([[0, C], [60, [-1.1, 0.1]], [140, C]])))).toEqual([{ move: 'juke', dir: -1 }]);
    // While steering upfield at the rim: snap to the side and back to the top.
    expect(moves(run(path([[0, UP], [300, UP], [370, [-1, -0.1]], [450, UP], [800, UP]])))).toEqual([{ move: 'juke', dir: -1 }]);
  });

  it('flick forward: the power move (after the double window), and two flicks: a hurdle', () => {
    const one = run(path([[0, C], [60, UP], [130, C], [400, C]]));
    expect(moves(one)).toEqual([{ move: 'power' }]);
    expect(one[0]!.at - 130).toBeLessThanOrEqual(DEFAULT_STICK.doubleMs + 20);
    expect(moves(run(path([[0, C], [60, UP], [120, C], [180, UP], [240, C], [600, C]])))).toEqual([{ move: 'hurdle' }]);
    // Flick and let go: the stick springs back, still the power move.
    expect(moves(run(path([[0, C], [60, UP]]), 90))).toEqual([{ move: 'power' }]);
  });

  it('flick back: protect; snap straight back and hold: slide', () => {
    expect(moves(run(path([[0, C], [60, [0, 1]], [140, C], [500, C]])))).toEqual([{ move: 'protect' }]);
    expect(moves(run(path([[0, C], [70, [0, 1]], [500, [0.05, 1.05]]])))).toEqual([{ move: 'slide' }]);
    expect(moves(run(path([[0, C], [60, [0, 1]]]), 100))).toEqual([{ move: 'protect' }]);
  });

  it('spin the stick: a spin (half a circle and more, either way)', () => {
    expect(moves(run([...path([[0, C], [100, UP]]), ...arc(108, 450, 1, -Math.PI / 2, -Math.PI / 2 + 1.25 * Math.PI)]))).toEqual([{ move: 'spin' }]);
    expect(moves(run([...path([[0, C], [100, UP]]), ...arc(108, 500, 1, -Math.PI / 2, -Math.PI / 2 - 2 * Math.PI)]))).toEqual([{ move: 'spin' }]);
  });

  it('push out past the ring and hold: a burst, once, and a move after it still fires', () => {
    const g = run(path([[0, C], [200, [0, -1.7]], [900, [0.05, -1.7]], [960, [1.6, -0.2]], [1040, [0.05, -1.7]], [1400, [0.05, -1.7]]]));
    expect(moves(g)).toEqual([{ move: 'burst' }, { move: 'juke', dir: 1 }]);
  });
});

describe('steering never fires a move', () => {
  const paths: Record<string, StickSample[]> = {
    'a slow push upfield, then a gentle arc right': [...path([[0, C], [500, UP]]), ...arc(508, 1300, 1, -Math.PI / 2, -Math.PI / 4)],
    'a full-rim cut right, held': path([[0, UP], [200, UP], [260, [1, 0]], [1200, [1, 0]]]),
    'a full-rim cut left from the centre, held': path([[0, C], [50, [-1.2, 0]], [1200, [-1.2, 0]]]),
    'a fast cut straight across, held': path([[0, [-1, 0]], [300, [-1, 0]], [400, [1, 0]], [1200, [1, 0]]]),
    'the first push upfield, fast, held': path([[0, C], [60, UP], [1500, UP]]),
    'a sweep round the rim from left to right over the top': arc(0, 320, 1, -Math.PI, 0),
    'small corrections at the rim': Array.from({ length: 120 }, (_, i) => ({ x: 0.25 * Math.sin(i / 3), y: -1 + 0.1 * Math.cos(i / 4), at: i * 10 })),
    'reversing field slowly, held back': [...arc(0, 700, 1, -Math.PI / 2, Math.PI / 2), ...path([[708, [0, 1]], [1800, [0, 1]]])],
    'a diagonal cut, held': path([[0, C], [60, [0.8, -0.8]], [1200, [0.8, -0.8]]]),
    'resting at the rim and a little past it': path([[0, [0, -1.3]], [2000, [0.1, -1.25]]]),
    'cut right, hold, cut back upfield': path([[0, UP], [80, [1, 0]], [500, [1, 0]], [580, UP], [1200, UP]]),
  };
  for (const [name, p] of Object.entries(paths))
    it(name, () => {
      expect(run(p)).toEqual([]);
      expect(run(p, p[p.length - 1]!.at + 40)).toEqual([]);
    });
});

describe('a thumb that holds still sends no samples', () => {
  // Found in the real app: a browser sends no move while the thumb rests, so the flick after a rest had no sample
  // "a moment ago" to be a snap from, and no move fired.
  const sparse = (pts: [number, P][]): StickSample[] => pts.map(([at, [x, y]]) => ({ x, y, at }));
  it('rest, then flick forward: the power move', () => {
    expect(moves(run(sparse([[0, C], [620, [0, -0.5]], [640, [0, -1.05]], [670, [0, -0.5]], [700, C]])))).toEqual([{ move: 'power' }]);
  });
  it('steer hard right and hold, then flick forward and back: the power move', () => {
    expect(moves(run(sparse([[0, UP], [80, [1, 0]], [540, [0.1, -1]], [600, [1, 0]]])))).toEqual([{ move: 'power' }]);
  });
  it('a thumb landing outside the ring and resting (a burst), then flicking sideways and back: a juke', () => {
    expect(moves(run(sparse([[0, [0, -1.6]], [900, [1.4, -0.3]], [960, [0, -1.6]]])))).toEqual([{ move: 'burst' }, { move: 'juke', dir: 1 }]);
  });
  it('a cut after a rest that stays is still steering', () => {
    expect(run(sparse([[0, C], [700, [0.5, 0]], [720, [1, 0]], [1500, [1, 0.05]]]))).toEqual([]);
  });
});

describe('timed by the touches, not by when the page handles them', () => {
  // Found in the real app on a slow (SwiftShader) page: touches arrived 1-2 s apart, with frames between, and a
  // quick flick was timed by when each was handled, so it never came back "in time" and no move fired.
  it('a flick handed over late (a slow frame), with frames ticking in between, is still the move', () => {
    const cases: [[number, P][], StickMove][] = [
      [[[0, C], [20, [0, -0.5]], [40, [0, -1.05]], [70, [0, -0.5]], [100, C]], { move: 'power' }],
      [[[0, C], [30, [-1, 0]], [90, C]], { move: 'juke', dir: -1 }],
    ];
    for (const [pts, want] of cases) {
      let s = newStick();
      const got: StickMove[] = [];
      const base = 10_000;
      pts.forEach(([t, [x, y]], i) => {
        const late = base + i * 1200;
        let r = stickTick(s, late);
        s = r.state;
        got.push(...r.moves);
        r = stickStep(s, { x, y, at: base + t }, late);
        s = r.state;
        got.push(...r.moves);
      });
      let r = stickStep(s, null, base + 110);
      s = r.state;
      got.push(...r.moves);
      r = stickTick(s, base + 99_999);
      got.push(...r.moves);
      expect(got).toEqual([want]);
    }
  });
});
