import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, hopShare, resolveConfig, step, threatOf, timingShare, type PlayState, type Stone } from '../../engine/src';
import { bodyPose, classifyGesture, cuesFor, DEFAULT_MOVE_CONTROLS, DEFAULT_SOUND, jukeSide, moveCue, moveFlair, moveInput, moveShown, pathTurn, type Sample } from '../../src/game';

const G = DEFAULT_MOVE_CONTROLS.gestures;
const classify = (s: Sample[]) => classifyGesture(s, 220, 14, G);
const line = (dx: number, dy: number, ms: number, n = 6): Sample[] => Array.from({ length: n + 1 }, (_, i) => ({ x: 200 + (dx * i) / n, y: 400 + (dy * i) / n, at: (ms * i) / n }));
const circle = (ms: number, turns = 1, r = 40): Sample[] =>
  Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * turns * 2 * Math.PI;
    return { x: 200 + r * Math.cos(a), y: 400 + r * Math.sin(a), at: (ms * i) / 24 };
  });

const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } }));
/** A run, handed off to the back, with one tackler set `gap` yards straight ahead of him at `dx` across. */
function carry(gap: number, dx = 0): PlayState {
  let s = step(createPlay(cfg, { seed: 3, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 } }
      : d.id === 'd8'
        ? { ...d, pos: { x: at.x + dx, y: at.y + gap }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return { ...s, disks, line: null };
}

describe('carrier move gestures', () => {
  it('a tap is still a tap (the lateral)', () => {
    expect(classify(line(3, 2, 120))).toEqual({ kind: 'tap' });
  });

  it('the map (J, 2026-12-05): ← → juke, ↑ truck, ↖ ↗ stiff-arm, ↓ protect, ↙ ↘ spin, ↑ and back hurdle, ↓ and back slide', () => {
    expect(classify(line(-80, 10, 150))).toEqual({ kind: 'move', move: 'juke', dir: -1 });
    expect(classify(line(80, -5, 150))).toEqual({ kind: 'move', move: 'juke', dir: 1 });
    expect(classify(line(5, -70, 150))).toEqual({ kind: 'move', move: 'truck' });
    expect(classify(line(-50, -50, 150))).toEqual({ kind: 'move', move: 'stiffArm', dir: -1 });
    expect(classify(line(50, -50, 150))).toEqual({ kind: 'move', move: 'stiffArm', dir: 1 });
    expect(classify(line(0, 70, 150))).toEqual({ kind: 'move', move: 'protect' });
    expect(classify(line(-50, 50, 150))).toEqual({ kind: 'move', move: 'spin', dir: -1 });
    expect(classify(line(50, 50, 150))).toEqual({ kind: 'move', move: 'spin', dir: 1 });
    expect(classify([...line(0, -70, 150), ...line(0, 70, 150).map((p) => ({ ...p, y: p.y - 70, at: p.at + 160 }))])).toEqual({ kind: 'move', move: 'hurdle' });
    expect(classify([...line(0, 70, 150), ...line(0, -70, 150).map((p) => ({ ...p, y: p.y + 70, at: p.at + 160 }))])).toEqual({ kind: 'move', move: 'slide' });
  });

  it('length is no longer a move: a long flick up is a truck and a long one down protects', () => {
    expect(classify(line(5, -170, 200))).toEqual({ kind: 'move', move: 'truck' });
    expect(classify(line(0, 170, 200))).toEqual({ kind: 'move', move: 'protect' });
  });

  it('out and back needs the finger to come back: most of the way is a hurdle, a little is still a truck', () => {
    const out = line(0, -80, 150);
    const back = (share: number) => [...out, ...line(0, 80 * share, 120).map((p) => ({ ...p, y: p.y - 80, at: p.at + 160 }))];
    expect(classify(back(0.9))).toEqual({ kind: 'move', move: 'hurdle' });
    expect(classify(back(0.2))).toEqual({ kind: 'move', move: 'truck' });
    // A sideways flick out and back is still the juke (only ↑ and ↓ have an out-and-back move).
    expect(classify([...line(80, 0, 150), ...line(-80, 0, 120).map((p) => ({ ...p, x: p.x + 80, at: p.at + 160 }))])).toEqual({ kind: 'move', move: 'juke', dir: 1 });
  });

  it('a slow drag is nothing (the dial steers; a drag elsewhere does no move)', () => {
    expect(classify(line(80, 0, 900))).toBeNull();
  });

  it('a quick circle either way = spin; a half circle is not', () => {
    expect(pathTurn(circle(500))).toBeGreaterThan(5);
    expect(classify(circle(500))).toEqual({ kind: 'move', move: 'spin', dir: 1 });
    expect(classify(circle(500).map((p) => ({ ...p, x: 400 - p.x })))).toEqual({ kind: 'move', move: 'spin', dir: -1 });
    expect(classify(circle(300, 0.5))?.kind === 'move' && classify(circle(300, 0.5))).not.toMatchObject({ move: 'spin' });
  });

  it('every key is a move and none clashes with the receivers, throw-away, steering or next', () => {
    for (const k of Object.keys(DEFAULT_MOVE_CONTROLS.keys)) expect(['a', 's', 'd', 'f', 'g', 'x', 'backspace', 'enter', 'escape', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']).not.toContain(k);
    const moves = new Set(Object.values(DEFAULT_MOVE_CONTROLS.keys).map((k) => k.move));
    // No burst: he always runs at full speed.
    expect([...moves].sort()).toEqual(['hurdle', 'juke', 'protect', 'slide', 'spin', 'stiffArm', 'truck']);
  });
});

describe('carrier moves on the screen', () => {
  it('a juke right on screen is his right running upfield, his left running back', () => {
    expect(jukeSide(1, { x: 0, y: 1 })).toBe(1);
    expect(jukeSide(-1, { x: 0, y: 1 })).toBe(-1);
    expect(jukeSide(1, { x: 0, y: -1 })).toBe(-1);
  });

  it('flick up always trucks; a stiff-arm and a spin keep the screen side as his side', () => {
    expect(moveInput(carry(3), cfg, { move: 'truck' })).toEqual({ type: 'move', move: 'truck' });
    expect(moveInput(carry(1, 3), cfg, { move: 'truck' })).toEqual({ type: 'move', move: 'truck' });
    // Running upfield: screen right is his right.
    expect(moveInput(carry(3), cfg, { move: 'stiffArm', dir: 1 })).toEqual({ type: 'move', move: 'stiffArm', dir: 1 });
    expect(moveInput(carry(3), cfg, { move: 'stiffArm', dir: -1 })).toEqual({ type: 'move', move: 'stiffArm', dir: -1 });
    expect(moveInput(carry(3), cfg, { move: 'spin', dir: -1 })).toEqual({ type: 'move', move: 'spin', dir: -1 });
    expect(moveInput(carry(3), cfg, { move: 'stiffArm' })).toEqual({ type: 'move', move: 'stiffArm' });
    // The engine keeps the side on the move (for the renderer) and the odds are the same either arm.
    const l = step(carry(3), [{ type: 'move', move: 'stiffArm', dir: -1 }], cfg);
    const r = step(carry(3), [{ type: 'move', move: 'stiffArm', dir: 1 }], cfg);
    expect(l.moves?.active?.dir).toBe(-1);
    expect(r.moves?.active?.dir).toBe(1);
    expect({ ...l.events.find((e) => e.type === 'move'), dir: 0 }).toEqual({ ...r.events.find((e) => e.type === 'move'), dir: 0 });
  });

  it('no move without a carrier', () => {
    expect(moveInput(createPlay(cfg, { seed: 1, down: 1, distance: 10, yardsToGoal: 70 }), cfg, { move: 'spin' })).toBeNull();
  });

  it('the cue lights the tackler a move would land on, brighter as the timing gets right', () => {
    const near = moveCue(carry(4), cfg);
    expect(near?.defenderId).toBe('d8');
    expect(near?.share).toBe(1);
    expect(moveCue(carry(8), cfg)).toBeNull();
  });

  it('with the contact physics on, the cue knows a juke needs its hop: a man nearly on him is on time for a spin and late for a juke', () => {
    const on = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } }, moves: { contact: { enabled: true } } }));
    const off = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } }, moves: { contact: { enabled: false } } }));
    const J = on.moves.moves.juke, close = carry(3), ms = threatOf(close, on)!.contactMs;
    // Inside the juke's own window, before a whole hop fits.
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThan(J.hopFromMs + J.hopMs);
    const now = moveCue(close, on)!, was = moveCue(close, off)!;
    expect(now.moves.juke).toBeCloseTo(timingShare(ms, J.window!) * hopShare(J, ms), 12);
    expect(now.moves.juke!).toBeLessThan(was.moves.juke!);
    expect(now.moves.spin).toBe(was.moves.spin);
    expect(now.share).toBe(Math.max(...Object.values(now.moves)));
    // Time for the whole hop: as good as ever.
    const far = carry(5);
    expect(threatOf(far, on)!.contactMs).toBeGreaterThan(J.hopFromMs + J.hopMs);
    expect(moveCue(far, on)!.moves.juke).toBe(moveCue(far, off)!.moves.juke);
  });

  it('the figure leans into a juke, spins round on a spin, leaves the turf on a hurdle, punches out a stiff-arm', () => {
    expect(moveFlair({ kind: 'juke', dir: 1, t: 0.5 }).roll).toBeGreaterThan(0.2);
    expect(moveFlair({ kind: 'juke', dir: -1, t: 0.5 }).roll).toBeLessThan(-0.2);
    expect(Math.abs(moveFlair({ kind: 'spin', dir: 0, t: 1 }).twirl)).toBeCloseTo(2 * Math.PI);
    expect(moveFlair({ kind: 'hurdle', dir: 0, t: 0.5 }).lift).toBeGreaterThan(0.4);
    expect(moveFlair(null)).toEqual({ roll: 0, twirl: 0, lift: 0 });
    const base = { action: 'carry' as const, role: 'RB' as const, speedMps: 7, phase: 1, carrying: true };
    expect(bodyPose({ ...base, move: { kind: 'stiffArm', dir: 0, t: 0.5 } }).shL).toBeLessThan(bodyPose(base).shL - 0.5);
  });

  it('moveShown tracks the move from its start to its end', () => {
    const s = step(carry(4), [{ type: 'move', move: 'spin' }], cfg);
    const a = s.moves!.active!;
    expect(moveShown(s, a.startMs + (a.untilMs - a.startMs) / 2)).toMatchObject({ kind: 'spin', t: 0.5 });
    expect(moveShown(s, a.untilMs + 10)).toBeNull();
  });

  it('a move that beats his man sounds like a broken tackle', () => {
    const e = { type: 'move' as const, carrierId: 'o5', move: 'juke' as const, dir: 1 as const, defenderId: 'd8', timing: 1, timeMs: 0 };
    expect(cuesFor([{ ...e, outcome: 'beat' }], { bigPlayYds: 15, speed: 1, yours: true })).toEqual([{ kind: 'tone', spec: DEFAULT_SOUND.brokenTackle, gain: 1, delayMs: 0 }]);
    expect(cuesFor([{ ...e, outcome: 'held' }], { bigPlayYds: 15, speed: 1, yours: true })).toEqual([]);
  });
});
