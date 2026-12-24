import { describe, expect, it } from 'vitest';
import { diskParams, distance, goalLineY, runPlay, tackleReach, type BallState, type DeepPartial, type GameConfig, type PlayState, type ScheduledInput, type SteerCommand, type Stone, type Vec } from '../../src';
import { overTheTop } from '../../src/sim/next/pu_air';
import { SETUP, fullConfig, play } from '../helpers';

// A pass in the air (config.next.pu.air): the men who will be late play the catch, not the ball.
const on = fullConfig({ next: { pu: { enabled: true } } });
const A = on.next.pu.air;

/** A deep ball coming down at `to` in `leftMs`, its receiver under it at 9 yd/s, and defenders at `men`, all sent to the ball. */
function air(men: Vec[], o: { depth?: number; leftMs?: number; lateral?: boolean; x?: number; vel?: Vec; short?: number } = {}): { state: PlayState; commands: Record<string, SteerCommand>; to: Vec } {
  const s = play(on, { ...SETUP, yardsToGoal: 70 });
  const wr = s.disks.find((d) => d.side === 'offense' && d.role === 'WR')!, defs = s.disks.filter((d) => d.side === 'defense');
  const leftMs = o.leftMs ?? 1000, to = { x: o.x ?? 20, y: s.losY + (o.depth ?? 30) }, timeMs = 3000, vel = o.vel ?? { x: 0, y: 9 };
  const receiver: Stone = { ...wr, pos: { x: to.x - (vel.x * leftMs) / 1000, y: to.y - (vel.y * leftMs) / 1000 - (o.short ?? 0) }, vel };
  const disks = [receiver, ...men.map((pos, i): Stone => ({ ...defs[i]!, id: `d${i}`, role: 'S', pos, vel: { x: 0, y: 0 }, ratings: {} }))];
  const ball: BallState = { status: 'inFlight', from: { x: 26, y: s.losY - 7 }, to, targetId: receiver.id, style: 'touch', lateral: o.lateral ? { kind: 'catch', lane: null, catchMs: 0, catchYards: 0, targetId: receiver.id, odds: null, fromId: 'o0' } : null, launchMs: 1500, arriveMs: timeMs + leftMs } as BallState;
  const commands = Object.fromEntries(men.map((_, i) => [`d${i}`, { type: 'seek' as const, point: to, speed: 8, arrive: true, plant: true }]));
  // Every defender has seen him run this way for a while.
  const observed = Array.from({ length: 12 }, (_, i) => ({ timeMs: timeMs - (11 - i) * on.sim.tickMs, offense: [{ id: receiver.id, pos: receiver.pos, vel }], ball }));
  return { state: { ...s, phase: 'live', timeMs, snapTimeMs: 0, disks, ball, observed }, commands, to };
}
const near = (to: Vec, dx: number, dy: number): Vec => ({ x: to.x + dx, y: to.y + dy });
const TO = air([]).to;
const pointOf = (c: SteerCommand | undefined): Vec => { if (c?.type !== 'seek') throw new Error('no seek'); return c.point; };

describe('late men play the catch', () => {
  it('a man who can be there in time keeps playing the ball', () => {
    const { state, commands } = air([near(TO, 3, 0)]);
    expect(overTheTop(state, commands, on)).toEqual({});
  });
  it('a late one runs past the spot, to where the receiver will be, and doesn\'t stop there', () => {
    const { state, commands, to } = air([near(TO, 16, 2)]);
    const cmd = overTheTop(state, commands, on)['d0'];
    expect(pointOf(cmd).y).toBeGreaterThan(to.y + 3);
    expect(cmd).toMatchObject({ arrive: false, plant: true, speed: 8 });
  });
  it('to the very spot where he meets a receiver slanting away at a ball carrier\'s speed, his arms included', () => {
    const vel = { x: -5, y: 7 }, k = on.yac.carrier.speedFactor;
    const { state, commands, to } = air([near(TO, 16, 2)], { vel });
    const flat = fullConfig({ next: { pu: { enabled: true, air: { overYds: 0 } } } });
    const p = pointOf(overTheTop(state, commands, flat)['d0']), d = state.disks[1]!;
    // On his line from the catch...
    const after = (p.y - to.y) / (vel.y * k);
    expect(after).toBeGreaterThan(0.2);
    expect(p.x).toBeCloseTo(to.x + vel.x * k * after, 6);
    // ...at the moment the defender can lay hands on him.
    const speed = diskParams(on, d).maxSpeed * on.defense.speedMultiplier;
    expect(distance(d.pos, p)).toBeCloseTo(speed * (1 + after) + tackleReach(on, state.disks[0]!, d), 4);
  });
  it('late starts where he can no longer contest it', () => {
    const d = air([TO]).state.disks[1]!, reach = diskParams(on, d).maxSpeed * on.defense.speedMultiplier + A.contestYds;
    for (const [off, is] of [[-0.1, false], [0.1, true]] as const) {
      const { state, commands } = air([near(TO, reach + off, 0)]);
      expect('d0' in overTheTop(state, commands, on)).toBe(is);
    }
  });
  it('a man who can\'t catch him either still never aims short of the catch', () => {
    const { state, commands, to } = air([near(TO, 9.5, -9)]);
    expect(pointOf(overTheTop(state, commands, on)['d0']).y).toBeGreaterThanOrEqual(to.y);
  });
  it('nor underneath a receiver coming back for it', () => {
    const { state, commands, to } = air([near(TO, 1, 12)], { vel: { x: 2, y: -5 }, leftMs: 600 });
    expect(pointOf(overTheTop(state, commands, on)['d0']).y).toBeGreaterThanOrEqual(to.y);
  });
  it('from the receiver\'s run as he last saw it, not as it is this moment', () => {
    const { state, commands } = air([near(TO, 16, 2)], { vel: { x: 0, y: 9 } });
    const turned: PlayState = { ...state, disks: state.disks.map((d) => (d.side === 'offense' ? { ...d, vel: { x: 3, y: 8 } } : d)) };
    expect(overTheTop(turned, commands, on)).toEqual(overTheTop(state, commands, on));
    // Once he has seen it, the angle moves.
    const seen: PlayState = { ...turned, observed: turned.observed.map((o) => ({ ...o, offense: o.offense.map((p) => ({ ...p, vel: { x: 3, y: 8 } })) })) };
    expect(pointOf(overTheTop(seen, commands, on)['d0']).x).toBeGreaterThan(pointOf(overTheTop(state, commands, on)['d0']).x + 0.5);
  });
  it('a ball into the end zone, or one he has to break back for, is played by everyone', () => {
    const end = air([near({ x: 20, y: TO.y + 45 }, 16, 2)], { depth: 75 });
    expect(overTheTop(end.state, end.commands, on)).toEqual({});
    const back = air([near(TO, 16, 2)], { short: -(A.breakYds + 1) });
    expect(overTheTop(back.state, back.commands, on)).toEqual({});
  });
  it('kept between the sidelines, and short of nothing past the goal line', () => {
    const wide = air([near({ x: 4, y: TO.y }, 20, 0)], { x: 4, vel: { x: -7, y: 5 } });
    expect(pointOf(overTheTop(wide.state, wide.commands, on)['d0']).x).toBe(1);
    const deep = air([near({ x: 20, y: TO.y + 36 }, 16, 2)], { depth: 66 });
    expect(pointOf(overTheTop(deep.state, deep.commands, on)['d0']).y).toBe(goalLineY(on.sport));
  });
  it('the first late man keeps goalside of the meeting; the next aims at it', () => {
    const { state, commands } = air([near(TO, 16, 2)]);
    const flat = fullConfig({ next: { pu: { enabled: true, air: { overYds: 0 } } } });
    expect(pointOf(overTheTop(state, commands, on)['d0']).y - pointOf(overTheTop(state, commands, flat)['d0']).y).toBeCloseTo(A.overYds, 6);
    const two = air([near(TO, 16, 2), near(TO, -19, 2)]);
    expect(pointOf(overTheTop(two.state, two.commands, on)['d1'])).toEqual(pointOf(overTheTop(two.state, two.commands, flat)['d1']));
    // First to get there, not first by name.
    const swap = air([near(TO, -19, 2), near(TO, 16, 2)]);
    expect(pointOf(overTheTop(swap.state, swap.commands, on)['d0'])).toEqual(pointOf(overTheTop(swap.state, swap.commands, flat)['d0']));
  });
  it('only men the policy sent to the ball, never a short throw, a lateral or a ball that has landed', () => {
    const { state, commands, to } = air([near(TO, 16, 2)]);
    expect(overTheTop(state, { d0: { type: 'seek', point: near(to, 1, 0), speed: 8, arrive: true } }, on)).toEqual({});
    expect(overTheTop(state, {}, on)).toEqual({});
    const short = air([near({ x: TO.x, y: TO.y - 30 + A.minDepthYds - 1 }, 16, 2)], { depth: A.minDepthYds - 1 });
    expect(overTheTop(short.state, short.commands, on)).toEqual({});
    const lat = air([near(TO, 16, 2)], { lateral: true });
    expect(overTheTop(lat.state, lat.commands, on)).toEqual({});
    expect(overTheTop({ ...state, ball: { status: 'dead', pos: to } }, commands, on)).toEqual({});
  });
  it('off: with the feature or its own switch off', () => {
    const { state, commands } = air([near(TO, 16, 2)]);
    expect(overTheTop(state, commands, fullConfig())).toEqual({});
    expect(overTheTop(state, commands, fullConfig({ next: { pu: { enabled: true, air: { enabled: false } } } }))).toEqual({});
  });
});

describe('played', () => {
  const inputs: ScheduledInput[] = [{ tick: 0, input: { type: 'callPlay', playId: 'fourVerticals' } }, { tick: 1, input: { type: 'snap' } }];
  const run = (over: DeepPartial<GameConfig>, seed: number): string => JSON.stringify(runPlay({ config: fullConfig(over), setup: { ...SETUP, seed, yardsToGoal: 80 }, inputs }).state);
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
  it('off plays as before whatever its numbers say; on replays bit for bit and changes deep passes', () => {
    for (const s of SEEDS) expect(run({ next: { pu: { air: { minDepthYds: 0, contestYds: -9, breakYds: 99, overYds: 20 } } } }, s)).toBe(run({}, s));
    const yes = { next: { pu: { enabled: true } } }, no = { next: { pu: { enabled: true, air: { enabled: false } } } };
    for (const s of SEEDS) expect(run(yes, s)).toBe(run(yes, s));
    expect(SEEDS.some((s) => run(yes, s) !== run(no, s))).toBe(true);
  });
});
