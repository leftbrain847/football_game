/**
 * Input to response through the game screen run headless (./tap_screen_harness.ts): ms and frames from a finger to the
 * engine, to the first tick that differs from a no-input run, and to the first drawn frame that does. Headless: a frame
 * every 16 ms of a fake clock, the drawn pose is what the field is handed to blend (no pixels, no browser event queue,
 * no display). `MEASURE=1` sweeps more presses and prints the table.
 */
import { describe, expect, it, vi } from 'vitest';
import { camera, hooks, key, lineUp, places, press, rec, start, stop, wait } from './tap_screen_harness';
import { LiveLog } from '../../src/game';
import { COL, replayPlay, stateCheck } from '../../src/league';
import { renderView, type PlayerInput, type PlayState, type RenderView } from '../../engine/src';
import { GAME_SPEED } from '../../src/client/game_speed';
import { NEXT_STORE } from '../../src/client/game/next/panel';
import { DEFAULT_INPUT_RESPONSE, viewBetween, type InputResponseConfig } from '../../src/game/input_response';

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const MEASURE = !!env['MEASURE'];
// Off is the plain clock, said outright: `withNext` would bring ticks forward here too, now that Next gameplay is on in
// every game (the default since 2026-12-25). Both runs play the same game, every feature on; only the clock differs.
const OFF: InputResponseConfig = { ...DEFAULT_INPUT_RESPONSE, early: false, withNext: false };
const ON: InputResponseConfig = { ...DEFAULT_INPUT_RESPONSE, early: true };
/** Presses this many ms apart in phase: the tick is 50 and a frame 16, so these walk both. */
const OFFSETS = Array.from({ length: MEASURE ? 29 : 7 }, (_, i) => i * (MEASURE ? 7 : 29));
const WINDOW_MS = 900;
const TOTAL_MS = 200 + WINDOW_MS;

interface Scenario {
  name: string;
  /** The input type that is the press. */
  type: PlayerInput['type'];
  /** A thumb on a stick: never brought forward. */
  stick?: true;
  setup: (opts: Record<string, unknown>) => Promise<void>;
  /** The player's own man. */
  own: () => string;
  /** The finger: down at once, then this; resolves with the ms after the press that it lifted. */
  act: () => Promise<number>;
}

const at = (c: { x: number; y: number }, dx = 0, dy = 0) => ({ x: c.x + dx, y: c.y + dy });
const qbId = () => hooks.play().disks.find((d) => d.role === 'QB')!.id;
const carrying = async (opts: Record<string, unknown>) => {
  await lineUp(390, 844, 'run', opts);
  key(' ');
  for (let i = 0; i < 200 && !hooks.play().yac; i++) await wait(16);
  await wait(96);
  expect(hooks.play().yac).toBeTruthy();
};

const SCENARIOS: Scenario[] = [
  {
    name: 'hike (HIKE tap)', type: 'snap', own: qbId,
    setup: (o) => lineUp(390, 844, 'pass', o),
    act: async () => {
      const f = press(places().moves);
      await wait(64);
      f.up();
      return 64;
    },
  },
  {
    name: 'run stick steer', type: 'steer', stick: true, own: () => hooks.play().yac!.carrierId,
    setup: carrying,
    act: async () => {
      const f = press(at(places().run, 40));
      await wait(400);
      f.up();
      return 400;
    },
  },
  {
    name: 'juke (flick on the pad)', type: 'move', own: () => hooks.play().yac!.carrierId,
    setup: carrying,
    act: async () => {
      const c = places().moves, f = press(at(c, -30));
      await wait(16);
      f.move(c.x, c.y);
      await wait(16);
      f.move(c.x + 40, c.y);
      f.up();
      return 32;
    },
  },
  {
    name: 'tap to throw (touch)', type: 'throwAt', own: qbId,
    setup: async (o) => {
      await lineUp(390, 844, 'pass', o);
      key(' ');
      await wait(704);
    },
    act: async () => {
      const f = press({ x: 195, y: 250 });
      await wait(80);
      f.up();
      return 80;
    },
  },
  {
    name: 'defender steer', type: 'defSteer', stick: true, own: () => hooks.play().human!.id,
    setup: async (o) => {
      await start({ ...o, rep: { play: 'slants', name: 'Slants', side: 'defense', calls: [] } });
      // Your call, then their snap.
      key('1');
      for (let i = 0; i < 900 && hooks.play().phase !== 'live'; i++) await wait(16);
      await wait(208);
      expect(hooks.play().phase).toBe('live');
    },
    act: async () => {
      const f = press(at(places().run, 40));
      await wait(400);
      f.up();
      return 400;
    },
  },
];

interface Pose { x: number; y: number; facing: number; action: string }
interface Frame { at: number; cam: number[]; timeMs: number; tickTimeMs: number; pose: Pose; moving: boolean; all: RenderView['players'] }
interface Run {
  id: string;
  pressAt: number;
  liftMs: number;
  frames: Frame[];
  steps: { at: number; inputs: PlayerInput[]; view: RenderView }[];
}

const poseOf = (v: RenderView, id: string): Pose => {
  const p = v.players.find((q) => q.id === id)!;
  return { x: p.pos.x, y: p.pos.y, facing: p.facing, action: p.action };
};

async function run(s: Scenario, response: InputResponseConfig, offset: number | null): Promise<Run> {
  const { DEFAULT_GAME_SCREEN } = await import('../../src/client/game/screen');
  stop();
  await s.setup({ config: { ...DEFAULT_GAME_SCREEN, realPlayers: false, response } });
  const id = s.own();
  const frames: Frame[] = [];
 rec.onDraw = (prev, curr, alpha, overlay) => {
    const v = viewBetween(prev as RenderView, curr as RenderView, alpha);
    // (The camera as last posed: the field is drawn before this frame moves it.)
    const eye = camera();
    frames.push({ at: performance.now(), cam: [...eye.position.toArray(), ...eye.quaternion.toArray(), eye.fov], timeMs: v.timeMs, tickTimeMs: (curr as RenderView).timeMs, pose: { ...poseOf(v, id), action: poseOf(curr as RenderView, id).action }, all: v.players, moving: (overlay as { move?: { carrierId: string; t: number } | null }).move?.carrierId === id && (overlay as { move: { t: number } }).move.t > 0 });
  };
  rec.timed.length = 0;
  const t0 = performance.now();
  let pressAt = t0, liftMs = 0;
  if (offset === null) await wait(TOTAL_MS);
  else {
    await wait(offset);
    pressAt = performance.now();
    liftMs = await s.act();
    await wait(TOTAL_MS - offset - liftMs);
  }
  rec.onDraw = null;
  // The game's own steps. The picture also asks the engine what is coming (`comingThrow`: a throw to turn the passer to)
  // and throws the answer away: those steps run ahead of the game, so a tick's own step is the last one taken for it,
  // and no tick past the last one drawn was the game's.
  const drawnTo = Math.max(...frames.map((f) => f.tickTimeMs));
  const byTime = new Map<number, (typeof rec.timed)[number]>();
  for (const x of rec.timed) byTime.set((x.out as PlayState).timeMs, x);
  const own = [...byTime.entries()].filter(([t]) => t <= drawnTo).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  const steps = own.map((x) => ({ at: x.at, inputs: x.inputs as PlayerInput[], view: renderView(x.out as PlayState, rec.config as Parameters<typeof renderView>[1]) }));
  return { id, pressAt: pressAt - t0, liftMs, frames: frames.map((f) => ({ ...f, at: f.at - t0 })), steps: steps.map((x) => ({ ...x, at: x.at - t0 })) };
}

const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Apart enough to be a change, not rounding: 1 cm or 1 degree. */
const differs = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.y - b.y) > 0.011 || turn(a.facing, b.facing) > 0.017;
/** ... or he is doing something else (another animation). */
const changed = (a: Pose, b: Pose) => differs(a, b) || a.action !== b.action;

/** The no-input run's pose at a sim time: between its ticks, as a plain clock draws it (null before its first tick). */
function controlAt(c: Run, timeMs: number): Pose | null {
  const list = c.steps.map((x) => x.view);
  if (timeMs < list[0]!.timeMs - 1e-6) return null;
  let i = list.findIndex((v) => v.timeMs >= timeMs - 1e-6);
  if (i < 0) i = list.length - 1;
  const b = list[i]!, a = list[Math.max(0, i - 1)]!;
  const t = b.timeMs === a.timeMs ? 1 : (timeMs - a.timeMs) / (b.timeMs - a.timeMs);
  return poseOf(viewBetween(a, b, Math.max(0, Math.min(1, t))), c.id);
}

interface Times { enter: number; state: number; drawn: number; anim: number; enterF: number; stateF: number; drawnF: number; animF: number; lift: number }
/** ms and frames from the press to the three moments, and the lift. */
function times(s: Scenario, r: Run, c: Run): Times {
  const after = (t: number) => t >= r.pressAt;
  const enter = r.steps.find((x) => after(x.at) && x.inputs.some((i) => i.type === s.type))?.at ?? NaN;
  const byTick = new Map(c.steps.map((x) => [x.view.tick, x.view]));
  const state = r.steps.find((x) => after(x.at) && byTick.has(x.view.tick) && changed(poseOf(x.view, r.id), poseOf(byTick.get(x.view.tick)!, r.id)))?.at ?? NaN;
  const moved = (f: Frame) => { const was = controlAt(c, f.timeMs); return !!was && differs(f.pose, was); };
  const drawn = r.frames.find((f) => after(f.at) && moved(f))?.at ?? NaN;
  // His animation: the frame draws the newest tick's action, and a move's clip.
  const acts = new Map(c.steps.map((x) => [x.view.timeMs, poseOf(x.view, r.id).action]));
  const anim = r.frames.find((f) => after(f.at) && (moved(f) || f.moving || (acts.has(f.tickTimeMs) && f.pose.action !== acts.get(f.tickTimeMs))))?.at ?? NaN;
  const frames = (t: number) => r.frames.filter((f) => f.at > r.pressAt && f.at <= t).length;
  return { enter: enter - r.pressAt, state: state - r.pressAt, drawn: drawn - r.pressAt, anim: anim - r.pressAt, animF: frames(anim), enterF: frames(enter), stateF: frames(state), drawnF: frames(drawn), lift: r.liftMs };
}

const stats = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return { min: v[0]!, med: v[Math.floor(v.length / 2)]!, max: v[v.length - 1]! };
};

/** The fastest any player moves on screen, yd per ms of the wall, frame to frame. */
const topSpeed = (r: Run) => Math.max(...r.frames.slice(1).map((f, i) => {
  const was = new Map(r.frames[i]!.all.map((p) => [p.id, p.pos]));
  return Math.max(0, ...f.all.map((p) => Math.hypot(p.pos.x - was.get(p.id)!.x, p.pos.y - was.get(p.id)!.y))) / (f.at - r.frames[i]!.at);
}));

describe.each(SCENARIOS)('input to response: $name', (s) => {
  it('off: today\'s ticks. On: a press sooner and a stick as before, the same plays, the same camera, nothing faster on screen', { timeout: 600_000 }, async () => {
    const out: Record<string, Times[]> = {};
    const controls = { off: await run(s, OFF, null), on: await run(s, ON, null) };
    // With nothing pressed the two are the same screen.
    expect(controls.on.frames).toEqual(controls.off.frames);
    for (const offset of OFFSETS) {
      const off = await run(s, OFF, offset), on = await run(s, ON, offset);
      // The engine is handed the same inputs at the same ticks, and gives the same plays back.
      const taken = (r: Run) => r.steps.filter((x) => x.inputs.length).map((x) => [x.view.tick, x.inputs]);
      expect(taken(on)).toEqual(taken(off));
      const n = Math.min(on.steps.length, off.steps.length);
      expect(Math.abs(on.steps.length - off.steps.length)).toBeLessThanOrEqual(1);
      expect(on.steps.slice(0, n).map((x) => x.view)).toEqual(off.steps.slice(0, n).map((x) => x.view));
      // Off: a tick only when its time comes (no two nearer than the clock and the 16 ms frame allow).
      const gaps = (r: Run) => r.steps.slice(1).map((x, i) => x.at - r.steps[i]!.at);
      expect(Math.min(...gaps(off))).toBeGreaterThanOrEqual(48);
      // On: the newest drawn moment is the plain clock's again within a tick.
      expect(Math.abs(on.frames.at(-1)!.timeMs - off.frames.at(-1)!.timeMs)).toBeLessThanOrEqual(50);
      // No man covers more ground in a frame than he does at today's fastest.
      expect(topSpeed(on)).toBeLessThanOrEqual(topSpeed(off) * 1.02 + 1e-6);
      // The camera is the plain clock's, frame for frame.
      expect(on.frames.map((f) => f.cam)).toEqual(off.frames.map((f) => f.cam));
      (out['off'] ??= []).push(times(s, off, controls.off));
      (out['on'] ??= []).push(times(s, on, controls.off));
    }
    if (MEASURE) {
      for (const mode of ['off', 'on']) {
        const list = out[mode]!;
        const row = (k: keyof Times, f: keyof Times) => {
          const ms = stats(list.map((t) => t[k])), fr = stats(list.map((t) => t[f])), lift = stats(list.map((t) => t[k] - t.lift));
          return `press ${ms.min.toFixed(0)}/${ms.med.toFixed(0)}/${ms.max.toFixed(0)} ms (${fr.min}/${fr.med}/${fr.max} fr), lift ${lift.min.toFixed(0)}/${lift.med.toFixed(0)}/${lift.max.toFixed(0)}`;
        };
        console.log(`${s.name} [${mode}] n=${list.length} lift at ${list[0]!.lift}ms\n  step:  ${row('enter', 'enterF')}\n  state: ${row('state', 'stateF')}\n  drawn: ${row('drawn', 'drawnF')}\n  drawn or animation: ${row('anim', 'animF')}`);
      }
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    if (s.stick) return void expect(out['on']).toEqual(out['off']);
    // (His first drawn step can be the second tick's: only the first is brought forward, so that one is never later.)
    // A passer no longer spins round on his throw (`shownFacing`: he keeps facing downfield), so in this window he may not
    // move at all: then what answers the press is his animation, checked next.
    const moved = (m: 'on' | 'off') => out[m]!.map((t) => t.drawn);
    // Wherever today's ticks drew him moving, the early tick does too.
    moved('off').forEach((t, i) => { if (Number.isFinite(t)) expect(Number.isFinite(moved('on')[i]), `drawn, run ${i}`).toBe(true); });
    if ([...moved('on'), ...moved('off')].every(Number.isFinite)) expect(mean(moved('on'))).toBeLessThanOrEqual(mean(moved('off')));
    for (const k of ['enter', 'anim'] as const) {
      expect(stats(out['on']!.map((t) => t[k])).med, k).toBeLessThanOrEqual(stats(out['off']!.map((t) => t[k])).med);
      expect(mean(out['on']!.map((t) => t[k])), k).toBeLessThan(mean(out['off']!.map((t) => t[k])));
    }
  });
});

/**
 * A thumb that lands on a stick's centre and then drags out to the right. `jump`: the push is one sample. `curve`: the
 * first sample out of the dead zone points 60 degrees off and comes round in four more, 8 ms apart, growing as it goes.
 */
const DRAGS = {
  jump: [[0, 40]],
  curve: [[60, 12], [45, 22], [30, 30], [15, 36], [0, 40]],
} as const;
const STICKS = [
  { name: 'run stick', type: 'steer', setup: carrying },
  {
    name: 'pocket stick', type: 'qbMove',
    setup: async (o: Record<string, unknown>) => {
      await lineUp(390, 844, 'pass', o);
      key(' ');
      await wait(704);
    },
  },
  { name: 'defender stick', type: 'defSteer', setup: SCENARIOS.find((x) => x.type === 'defSteer')!.setup },
] as const;
const DELAYS = [8, 16, 24, 40, 80] as const;
const PHASES = Array.from({ length: MEASURE ? 16 : 3 }, (_, i) => i * (MEASURE ? 13 : 67));

describe.each(STICKS)('touch the centre, then drag: $name', (stick) => {
  it('on is never behind off: the same inputs reach the engine on the same ticks', { timeout: 600_000 }, async () => {
    const trial = async (response: InputResponseConfig, drag: keyof typeof DRAGS, delay: number, phase: number) => {
      const { DEFAULT_GAME_SCREEN } = await import('../../src/client/game/screen');
      stop();
      await stick.setup({ config: { ...DEFAULT_GAME_SCREEN, realPlayers: false, response } });
      rec.timed.length = 0;
      await wait(phase);
      const c = places().run, f = press(c);
      await wait(delay);
      const pushedAt = performance.now();
      for (const [i, [off, r]] of DRAGS[drag].entries()) {
        if (i) await wait(8);
        const a = (off * Math.PI) / 180;
        f.move(c.x + r * Math.cos(a), c.y - r * Math.sin(a));
      }
      await wait(250);
      const sent = rec.timed.flatMap((s) => (s.inputs as PlayerInput[]).flatMap((x) => (x.type === stick.type ? [{ at: s.at - pushedAt, tick: (s.out as PlayState).tick - 1, x: x.x, y: x.y }] : [])));
      // The push: out to the side (a run stick's resting thumb sends straight ahead). The end: the last thing sent.
      const out = sent.find((x) => Math.abs(x.x) > 0.01)!, end = sent.at(-1)!;
      return { first: out.at, last: end.at, sent: sent.map((x) => [x.tick, x.x, x.y]) };
    };
    const rows: string[] = [];
    const bad: string[] = [];
    for (const drag of Object.keys(DRAGS) as (keyof typeof DRAGS)[]) {
      for (const delay of DELAYS) {
        const got = { off: [] as { first: number; last: number }[], on: [] as { first: number; last: number }[] };
        let differ = 0;
        for (const phase of PHASES) {
          const off = await trial(OFF, drag, delay, phase), on = await trial(ON, drag, delay, phase);
          if (JSON.stringify(off.sent) !== JSON.stringify(on.sent)) differ++;
          got.off.push(off);
          got.on.push(on);
        }
        for (const k of ['first', 'last'] as const) {
          const a = stats(got.off.map((t) => t[k])), b = stats(got.on.map((t) => t[k]));
          rows.push(`${drag} +${delay} ms, ${k === 'first' ? 'first push' : 'final way'}: off ${a.med.toFixed(0)}/${a.max.toFixed(0)}, on ${b.med.toFixed(0)}/${b.max.toFixed(0)}`);
          if (b.med > a.med || b.max > a.max) bad.push(rows.at(-1)!);
        }
        if (differ) bad.push(`${drag} +${delay} ms: other inputs or ticks in ${differ} of ${PHASES.length}`);
      }
    }
    if (MEASURE) console.log(`${stick.name} (med/max ms from the first sample out of the dead zone)\n  ${rows.join('\n  ')}`);
    expect(bad).toEqual([]);
  });
});

describe.each([1, 0.25])('press after press, game speed %s', (speed) => {
  it('three seconds of snap, pushes and presses: the same sim time within a tick, nothing faster on screen', { timeout: 120_000 }, async () => {
    const play = async (response: InputResponseConfig) => {
      const { DEFAULT_GAME_SCREEN } = await import('../../src/client/game/screen');
      stop();
      localStorage.setItem(GAME_SPEED.key, String(speed));
      Object.assign(window, { localStorage });
      await lineUp(390, 844, 'pass', { config: { ...DEFAULT_GAME_SCREEN, realPlayers: false, response } });
      const frames: Frame[] = [];
      rec.onDraw = (prev, curr, alpha) => {
        const v = viewBetween(prev as RenderView, curr as RenderView, alpha);
        frames.push({ at: performance.now(), cam: [], timeMs: v.timeMs, tickTimeMs: (curr as RenderView).timeMs, pose: { x: 0, y: 0, facing: 0, action: '' }, moving: false, all: v.players });
      };
      rec.timed.length = 0;
      key(' ');
      const c = places().run;
      for (let i = 0; i < 20; i++) {
        const f = press(at(c, i % 2 ? 40 : -40));
        await wait(70 + (i % 5));
        f.up();
        const m = places().moves, g = press(at(m, -30));
        await wait(16);
        g.move(m.x, m.y);
        g.move(m.x + 40, m.y);
        g.up();
        await wait(54);
      }
      await wait(300);
      rec.onDraw = null;
      return { frames, steps: rec.timed.length, id: '', pressAt: 0, liftMs: 0 };
    };
    const off = await play(OFF), on = await play(ON);
    expect(Math.abs(on.steps - off.steps)).toBeLessThanOrEqual(1);
    expect(Math.abs(on.frames.at(-1)!.timeMs - off.frames.at(-1)!.timeMs)).toBeLessThanOrEqual(50);
    // The picture's own clock never runs backwards.
    expect(on.frames.every((f, i) => i === 0 || f.timeMs >= on.frames[i - 1]!.timeMs - 1e-6)).toBe(true);
    expect(topSpeed({ ...on, steps: [] })).toBeLessThanOrEqual(topSpeed({ ...off, steps: [] }) * 1.02 + 1e-6);
  });
});

describe('a snap played with it on', () => {
  it('replays bit for bit from its logged row', { timeout: 120_000 }, async () => {
    const rows: { wh: LiveLog['wh']; k: number; state: string }[] = [];
    const snap = LiveLog.prototype.snap;
    const spy = vi.spyOn(LiveLog.prototype, 'snap').mockImplementation(function (this: LiveLog, ...a: Parameters<typeof snap>) {
      const k = snap.apply(this, a);
      rows.push({ wh: this.wh, k, state: JSON.stringify(a[3]) });
      return k;
    });
    const { DEFAULT_GAME_SCREEN } = await import('../../src/client/game/screen');
    let early = 0;
    for (const kind of ['pass', 'run'] as const) {
      for (const phase of [0, 23]) {
        stop();
        await lineUp(390, 844, kind, { config: { ...DEFAULT_GAME_SCREEN, realPlayers: false, response: ON } });
        rec.timed.length = 0;
        await wait(phase);
        key(' ');
        const before = rows.length;
        // Thumbs on both sticks until the whistle: pushes, flicks and (a pass) a throw.
        for (let i = 0; i < 120 && rows.length === before; i++) {
          const c = places().run, f = press(at(c, i % 2 ? 40 : -40, -20));
          await wait(27 + (i % 9));
          f.move(c.x + 5, c.y - 40);
          await wait(20);
          f.up();
          const m = places().moves, g = press(at(m, -30));
          await wait(8);
          g.move(m.x, m.y);
          await wait(8);
          g.move(m.x + 40, m.y);
          g.up();
          if (i === 6 && kind === 'pass') {
            const t = press({ x: 195, y: 250 });
            await wait(60);
            t.up();
          }
          await wait(23);
        }
        expect(rows.length).toBeGreaterThan(before);
        const at_ = rec.timed.map((s) => s.at);
        early += at_.slice(1).filter((x, i) => x - at_[i]! < 48).length;
      }
    }
    spy.mockRestore();
    // It did run ticks early, and every logged row plays back to the state the screen ended on.
    expect(early).toBeGreaterThan(0);
    for (const { wh, k, state } of rows) {
      const r = replayPlay(wh, k);
      expect(stateCheck(r.state)).toBe(wh.plays[k]![COL.check]);
      expect(JSON.stringify(r.state)).toBe(state);
    }
  });
});

describe('the switch on the screen', () => {
  // Next gameplay is on in every game (the default since 2026-12-25), and early ticks come with its master switch.
  it.each([
    ['on by default (nothing stored)', null, true],
    ['on with Next gameplay stored on', JSON.stringify({ on: true, off: [] }), true],
    ['off with Next gameplay switched off', JSON.stringify({ on: false, off: [] }), false],
  ] as const)('%s', { timeout: 60_000 }, async (_name, stored, early) => {
    localStorage.removeItem(NEXT_STORE.key);
    if (stored) localStorage.setItem(NEXT_STORE.key, stored);
    Object.assign(window, { localStorage });
    const { DEFAULT_GAME_SCREEN } = await import('../../src/client/game/screen');
    stop();
    let soonest = Infinity;
    // Presses at several phases of the 50 ms tick: some must land where waiting would show.
    for (const phase of [0, 16, 32, 48]) {
      await lineUp(390, 844, 'pass', { config: { ...DEFAULT_GAME_SCREEN, realPlayers: false } });
      rec.timed.length = 0;
      await wait(200 + phase);
      key(' ');
      await wait(300);
      const at = rec.timed.map((s) => s.at);
      soonest = Math.min(soonest, ...at.slice(1).map((t, i) => t - at[i]!));
      expect(hooks.play().phase).toBe('live');
      stop();
    }
    localStorage.removeItem(NEXT_STORE.key);
    // A plain clock never runs two ticks nearer than a tick less the frame it is read on.
    if (early) expect(soonest).toBeLessThan(48);
    else expect(soonest).toBeGreaterThanOrEqual(48);
  });
});
