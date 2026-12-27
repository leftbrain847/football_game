/**
 * Every carrier move, on the game screen's real input path: the pointer samples the HUD gets for a gesture →
 * `classifyGesture` (with `motionOf` after a resting finger) → `moveInput` → the engine `step` → its `move` event →
 * the carrier's one-shot clip (`cueOf`) and the paired contact (`contactsOf`) → the word (`moveCallout`). For truck,
 * stiff-arm, juke and spin, with the gesture sent when the screen's cue lights (plus 0–2 ticks of a person's lag).
 * Rates over 90 seeded snaps (a neutral back and safety), origin/main → now: truck beat 18% → 57%, stiff-arm 36% → 43%,
 * juke 56% → 56% (but 82% of the beaten men turned and made the tackle → under 10%), spin 43% → 43%; every move
 * reached the engine and found its man on every snap.
 */
// The whole file states its config (docs/decisions/switch_on_3.md): the engine before carriers chose by expected points and the move and tackle physics that came with it; its configs are built as the file loads. A person's move odds and what a beaten man does were measured on that engine.
import '../../engine/test/ev_off';
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, renderView, resolveConfig, step, type PlayState, type Stone } from '../../engine/src';
import {
  classifyGesture, contactsOf, cueOf, DEFAULT_MOTION_PICK, DEFAULT_MOVE_CONTROLS, motionOf, moveCallout, moveCue, moveInput, newStick, stickStep, stickTick,
  type Sample, type StickSample,
} from '../../src/game';

const G = DEFAULT_MOVE_CONTROLS.gestures;
const TAP_MS = 220, TAP_PX = 14;
const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { yac: { carrier: { control: 'player' } } }));

const line = (dx: number, dy: number): Sample[] => Array.from({ length: 7 }, (_, i) => ({ x: 200 + (i * dx) / 6, y: 500 + (i * dy) / 6, at: i * 23 }));
const circle: Sample[] = Array.from({ length: 19 }, (_, i) => {
  const a = (i / 18) * 2 * Math.PI * 0.85;
  return { x: 200 + 40 * Math.cos(a), y: 500 + 40 * Math.sin(a), at: i * 30 };
});
/** The finger rests first (a resting thumb does nothing), then makes the gesture. */
const rested = (g: Sample[]): Sample[] => [{ x: g[0]!.x, y: g[0]!.y, at: 0 }, { x: g[0]!.x + 1, y: g[0]!.y, at: 380 }, ...g.map((q) => ({ ...q, at: q.at + 400 }))];

/** The flick map (J, 2026-12-05): ↑ truck, ↗ stiff-arm (the man comes from the right), ← juke, ↙ spin; the circle still spins. */
const GESTURES = {
  truck: line(0, -60),
  stiffArm: line(42, -42),
  juke: line(-70, 0),
  spin: line(-42, 42),
  circle,
} as const;
const MOVE_OF: Record<keyof typeof GESTURES, string> = { truck: 'truck', stiffArm: 'stiffArm', juke: 'juke', spin: 'spin', circle: 'spin' };
type Move = keyof typeof GESTURES;

/** A handed-off run at speed, one tackler closing; `offsetX` puts him off to the side (a stiff-arm, not a truck). */
function oneOnOne(seed: number, offsetX: number): PlayState {
  let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  const c = s.disks.find((d) => d.id === s.yac?.carrierId)!;
  const at = { x: 26, y: c.pos.y };
  const disks = s.disks.map((d): Stone =>
    d.id === c.id
      ? { ...d, pos: at, vel: { x: 0, y: 7 } }
      : d.id === 'd8'
        ? { ...d, role: 'S', pos: { x: at.x + offsetX, y: at.y + (offsetX ? 4 : 8) }, vel: { x: 0, y: -5 }, block: null, stunUntilMs: null }
        : { ...d, pos: { x: d.side === 'defense' ? 2 : 50, y: at.y - 15 }, vel: { x: 0, y: 0 }, path: null, block: null },
  );
  return step({ ...s, disks, line: null }, [{ type: 'steer', x: 0, y: 1 }], cfg);
}

interface Run { state: PlayState; at: number; sent: boolean }

function play(move: Move, seed: number, lag: number, rest = false, offsetX = move === 'stiffArm' ? 3 : 0): Run {
  let s = oneOnOne(seed, offsetX);
  let lit: number | null = null;
  let sent = false;
  for (let k = 0; k < 120 && s.phase !== 'resolved'; k++) {
    const cue = moveCue(s, cfg);
    if (lit === null && cue && cue.share >= DEFAULT_MOVE_CONTROLS.cue.minShare) lit = k;
    const inputs = [];
    if (lit !== null && k >= lit + lag && !sent) {
      const raw = rest ? rested(GESTURES[move]) : GESTURES[move];
      const g = classifyGesture(rest ? motionOf(raw, TAP_PX) : raw, TAP_MS, TAP_PX, G);
      if (g?.kind === 'move') {
        const input = moveInput(s, cfg, g);
        if (input) { inputs.push(input); sent = true; }
      }
    }
    s = step(s, inputs, cfg);
    const at = s.events.findIndex((e) => e.type === 'move');
    if (at >= 0) return { state: s, at, sent };
  }
  return { state: s, at: -1, sent };
}

/** ↗ stiff-arm is his right arm (the clip as it is), ← juke breaks left (the captured juke), ↙ spins him left (the captured spin), the clockwise circle right (its mirror). */
const CLIP: Record<Move, string> = { truck: 'truck', stiffArm: 'stiff_arm', juke: 'juke', spin: 'spin', circle: 'spin_l' };

describe('carrier moves, from the gesture to the screen', () => {
  for (const move of ['truck', 'stiffArm', 'juke', 'spin'] as const) {
    it(`${move}: the gesture reaches the engine, the carrier plays its clip, and the word shows`, () => {
      for (const rest of [false, true]) {
        const { state, at, sent } = play(move, 7, 0, rest);
        expect(sent).toBe(true);
        const e = state.events[at]!;
        expect(e).toMatchObject({ type: 'move', move });
        if (e.type !== 'move') throw new Error('no move');
        const v = renderView(state, cfg);
        const carrier = v.players.find((p) => p.id === e.carrierId)!;
        const cue = cueOf({ id: carrier.id, role: carrier.role, side: 'offense', action: 'carry', playType: 'run', timeMs: state.timeMs, tick: 1, speedMps: 6, backward: false, carrying: true, events: [e] }, DEFAULT_MOTION_PICK);
        expect(cue?.action).toBe(CLIP[move]);
        const words = DEFAULT_MOVE_CONTROLS.callouts[move]!;
        const said = moveCallout(state.events, e.carrierId);
        if (e.outcome === 'beat') expect(said).toEqual({ text: words.beat, tone: 'good' });
        else if (e.outcome === 'held') expect(said).toEqual({ text: words.held, tone: 'bad' });
        if (e.outcome === 'beat' && move === 'truck') {
          const pair = contactsOf({ timeMs: e.timeMs, players: v.players, events: [e], ball: { carrierId: e.carrierId } }, {}).contacts;
          expect(pair[0]).toMatchObject({ kind: 'truck', aId: e.defenderId, bId: e.carrierId });
        }
      }
    });
  }

  it('each sided flick plays its own side, the gesture to the clip: ↗/↖ stiff-arm right/left arm, →/← juke, ↘/↙ spin', () => {
    // The other way of each (the man coming from the left for the stiff-arm).
    const other: [Sample[], string, number, string][] = [
      [line(42, -42), 'stiffArm', 3, 'stiff_arm'], [line(-42, -42), 'stiffArm', -3, 'stiff_arm_l'],
      [line(70, 0), 'juke', 0, 'juke_r'], [line(-70, 0), 'juke', 0, 'juke'],
      [line(42, 42), 'spin', 0, 'spin_l'], [line(-42, 42), 'spin', 0, 'spin'],
    ];
    for (const [g, move, offsetX, clip] of other) {
      let s = oneOnOne(7, offsetX);
      let e: PlayState['events'][number] | undefined;
      for (let k = 0; k < 120 && s.phase !== 'resolved' && !e; k++) {
        const cue = moveCue(s, cfg);
        const gesture = classifyGesture(g, TAP_MS, TAP_PX, G);
        const input = cue && cue.share >= DEFAULT_MOVE_CONTROLS.cue.minShare && gesture?.kind === 'move' ? moveInput(s, cfg, gesture) : null;
        s = step(s, input ? [input] : [], cfg);
        e = s.events.find((x) => x.type === 'move');
      }
      expect(e, clip).toMatchObject({ type: 'move', move });
      if (e?.type !== 'move') throw new Error('no move');
      const cue = cueOf({ id: e.carrierId, role: 'RB', side: 'offense', action: 'carry', playType: 'run', timeMs: s.timeMs, tick: 1, speedMps: 6, backward: false, carrying: true, events: [e] }, DEFAULT_MOTION_PICK);
      expect(cue?.action, `${move} dir ${e.dir}`).toBe(clip);
    }
  });

  it('the old circle still spins, all the way to the engine', () => {
    const { state, at, sent } = play('circle', 7, 0);
    expect(sent).toBe(true);
    expect(state.events[at]).toMatchObject({ type: 'move', move: MOVE_OF.circle });
  });

  it('each move lands on its man nearly every time the gesture follows the cue, and beats him often enough', { timeout: 60_000 }, () => {
    const n = 90;
    const rows: Record<string, { sent: number; onMan: number; beat: number }> = {};
    for (const move of ['truck', 'stiffArm', 'juke', 'spin'] as const) {
      const r = { sent: 0, onMan: 0, beat: 0 };
      for (let seed = 1; seed <= n; seed++) {
        const { state, at, sent } = play(move, seed, seed % 3);
        if (sent) r.sent++;
        const e = at >= 0 ? state.events[at] : undefined;
        if (e?.type === 'move' && e.move === move && e.defenderId) r.onMan++;
        if (e?.type === 'move' && e.move === move && e.outcome === 'beat') r.beat++;
      }
      rows[move] = { sent: r.sent / n, onMan: r.onMan / n, beat: r.beat / n };
    }
    for (const r of Object.values(rows)) {
      expect(r.sent).toBeGreaterThan(0.95);
      expect(r.onMan).toBeGreaterThan(0.9);
      expect(r.beat).toBeGreaterThan(0.2);
    }
  });

  it('a juke that beats its man leaves him beaten: he does not turn round and make the tackle', () => {
    let beat = 0, caughtBySame = 0;
    for (let seed = 1; seed <= 90; seed++) {
      let { state: s, at } = play('juke', seed, seed % 3);
      const e = s.events[at];
      if (e?.type !== 'move' || e.outcome !== 'beat') continue;
      beat++;
      let tackler: string | null = null;
      for (let k = 0; k < 400 && s.phase !== 'resolved' && !tackler; k++) {
        s = step(s, [], cfg);
        for (const x of s.events) if (x.type === 'tackle') tackler = x.tacklerId;
      }
      if (tackler === e.defenderId) caughtBySame++;
    }
    expect(beat).toBeGreaterThan(30);
    expect(caughtBySame / beat).toBeLessThan(0.1);
  });

  it('a stiff-arm on a man coming from wider still reaches him (it whiffed with the old 0.25 s window)', () => {
    let onMan = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const { state, at } = play('stiffArm', seed, seed % 3, false, 5);
      const e = state.events[at];
      if (e?.type === 'move' && e.move === 'stiffArm' && e.defenderId) onMan++;
    }
    expect(onMan / 30).toBeGreaterThan(0.9);
  });
});

/** The same moves from the steering stick (src/game/stick_moves.ts): a thumb's samples in stick units, sim ms. */
type P = [number, number];
const seg = (pts: [number, P][], dt = 8): StickSample[] => {
  const out: StickSample[] = [{ x: pts[0]![1][0], y: pts[0]![1][1], at: pts[0]![0] }];
  for (let i = 1; i < pts.length; i++) {
    const [t0, a] = pts[i - 1]!, [t1, b] = pts[i]!;
    for (let t = t0 + dt; t <= t1; t += dt) out.push({ x: a[0] + ((b[0] - a[0]) * (t - t0)) / (t1 - t0), y: a[1] + ((b[1] - a[1]) * (t - t0)) / (t1 - t0), at: t });
  }
  return out;
};
const UP: P = [0, -1], O: P = [0, 0];
/** Steering upfield (the thumb at the top of the stick), then the move. */
const STICK: Record<string, StickSample[]> = {
  juke: seg([[0, UP], [100, UP], [160, [-1, -0.1]], [230, UP], [700, UP]]),
  truck: seg([[0, O], [50, UP], [110, O], [700, O]]),
  spin: [...Array.from({ length: 34 }, (_, i) => ({ x: Math.cos(-Math.PI / 2 + (i / 33) * 1.3 * Math.PI), y: Math.sin(-Math.PI / 2 + (i / 33) * 1.3 * Math.PI), at: i * 8 })), ...seg([[272, UP], [700, UP]])],
  hurdle: seg([[0, O], [50, UP], [100, O], [150, UP], [200, O], [700, O]]),
  protect: seg([[0, O], [50, [0, 1]], [110, O], [700, O]]),
  slide: seg([[0, O], [50, [0, 1]], [900, [0, 1.05]]]),
};

/** Play a move from the stick: the thumb starts its gesture when the cue lights (plus `lag` ticks); its picks go through `moveInput`. */
function playStick(gesture: keyof typeof STICK, seed: number, lag: number, offsetX = 0): { state: PlayState; at: number } {
  let s = oneOnOne(seed, offsetX);
  let lit: number | null = null;
  let stick = newStick();
  let t0: number | null = null;
  const path = STICK[gesture]!;
  let i = 0;
  for (let k = 0; k < 160 && s.phase !== 'resolved'; k++) {
    const cue = moveCue(s, cfg);
    if (lit === null && (gesture === 'protect' || gesture === 'slide' || (cue && cue.share >= DEFAULT_MOVE_CONTROLS.cue.minShare))) lit = k;
    const inputs = [];
    if (lit !== null && k >= lit + lag) {
      t0 ??= s.timeMs;
      const now = s.timeMs - t0;
      const picks = [];
      while (i < path.length && path[i]!.at <= now) {
        const r = stickStep(stick, path[i]!, path[i]!.at);
        stick = r.state;
        picks.push(...r.moves);
        i++;
      }
      const r = stickTick(stick, now);
      stick = r.state;
      picks.push(...r.moves);
      for (const p of picks) {
        const input = moveInput(s, cfg, p);
        if (input) inputs.push(input);
      }
    }
    s = step(s, inputs, cfg);
    const at = s.events.findIndex((e) => e.type === 'move');
    if (at >= 0) return { state: s, at };
  }
  return { state: s, at: -1 };
}

describe('carrier moves from the steering stick, to the engine', () => {
  const cases: [keyof typeof STICK, string, number][] = [
    ['truck', 'truck', 0], ['juke', 'juke', 0], ['spin', 'spin', 0], ['hurdle', 'hurdle', 0], ['protect', 'protect', 0], ['slide', 'slide', 0],
  ];
  for (const [gesture, move, offsetX] of cases)
    it(`${gesture === move ? move : `${gesture} → ${move}`}: the stick gesture reaches the engine as its move`, () => {
      const { state, at } = playStick(gesture, 7, 0, offsetX);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(state.events[at]).toMatchObject({ type: 'move', move });
    });

  // The forward flick waits `stick.doubleMs` from the rim for a second flick (a hurdle), then trucks. Measured over
  // 60 seeds (before the stick's stiff-arm went to the pad's diagonals): truck 60/60 on him (36 beat), juke 60/60 (33).
  it('the stick lands its moves on their man nearly every time, and beats him often enough', { timeout: 60_000 }, () => {
    const n = 60;
    for (const [gesture, move, offsetX] of cases.slice(0, 3)) {
      const ok = [move];
      let onMan = 0, beat = 0;
      for (let seed = 1; seed <= n; seed++) {
        const { state, at } = playStick(gesture, seed, seed % 3, offsetX);
        const e = at >= 0 ? state.events[at] : undefined;
        if (e?.type === 'move' && ok.includes(e.move) && e.defenderId) onMan++;
        if (e?.type === 'move' && ok.includes(e.move) && e.outcome === 'beat') beat++;
      }
      expect(onMan / n, move).toBeGreaterThan(0.9);
      expect(beat / n, move).toBeGreaterThan(0.2);
    }
  });

  it('steering alone never moves: a carry steered hard left, right and back upfield makes no move', () => {
    let s = oneOnOne(3, 0);
    let stick = newStick();
    const path = seg([[0, UP], [300, UP], [360, [1, 0]], [900, [1, 0]], [960, [-1, 0]], [1500, [-1, 0]], [1600, UP], [2500, UP]]);
    let i = 0;
    for (let k = 0; k < 50 && s.phase !== 'resolved'; k++) {
      const now = k * cfg.sim.tickMs;
      while (i < path.length && path[i]!.at <= now) {
        const r = stickStep(stick, path[i]!, path[i]!.at);
        stick = r.state;
        expect(r.moves).toEqual([]);
        i++;
      }
      const r = stickTick(stick, now);
      stick = r.state;
      expect(r.moves).toEqual([]);
      s = step(s, [], cfg);
      expect(s.events.some((e) => e.type === 'move')).toBe(false);
    }
  });
});
