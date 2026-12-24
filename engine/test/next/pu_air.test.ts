import { describe, expect, it } from 'vitest';
import { runPlay, type BallState, type DeepPartial, type GameConfig, type PlayState, type ScheduledInput, type SteerCommand, type Stone, type Vec } from '../../src';
import { overTheTop } from '../../src/sim/next/pu_air';
import { SETUP, fullConfig, play } from '../helpers';

// A pass in the air (config.next.pu.air): the men who will be late play the catch, not the ball.
const on = fullConfig({ next: { pu: { enabled: true } } });
const A = on.next.pu.air;

/** A deep ball coming down at `to` in `leftMs`, its receiver under it at 9 yd/s, and defenders at `men`, all sent to the ball. */
function air(men: Vec[], o: { depth?: number; leftMs?: number; lateral?: boolean } = {}): { state: PlayState; commands: Record<string, SteerCommand>; to: Vec } {
  const s = play(on, { ...SETUP, yardsToGoal: 70 });
  const wr = s.disks.find((d) => d.side === 'offense' && d.role === 'WR')!, defs = s.disks.filter((d) => d.side === 'defense');
  const leftMs = o.leftMs ?? 1000, to = { x: 20, y: s.losY + (o.depth ?? 30) }, timeMs = 3000;
  const receiver: Stone = { ...wr, pos: { x: 20, y: to.y - (9 * leftMs) / 1000 }, vel: { x: 0, y: 9 } };
  const disks = [receiver, ...men.map((pos, i): Stone => ({ ...defs[i]!, id: `d${i}`, role: 'S', pos, vel: { x: 0, y: 0 }, ratings: {} }))];
  const ball: BallState = { status: 'inFlight', from: { x: 26, y: s.losY - 7 }, to, targetId: receiver.id, style: 'touch', lateral: o.lateral ? { kind: 'catch', lane: null, catchMs: 0, catchYards: 0, targetId: receiver.id, odds: null, fromId: 'o0' } : null, launchMs: 1500, arriveMs: timeMs + leftMs } as BallState;
  const commands = Object.fromEntries(men.map((_, i) => [`d${i}`, { type: 'seek' as const, point: to, speed: 8, arrive: true, plant: true }]));
  return { state: { ...s, phase: 'live', timeMs, snapTimeMs: 0, disks, ball }, commands, to };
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
  it('the first late man keeps goalside of the meeting; the next aims at it', () => {
    const { state, commands } = air([near(TO, 16, 2)]);
    const flat = fullConfig({ next: { pu: { enabled: true, air: { overYds: 0 } } } });
    expect(pointOf(overTheTop(state, commands, on)['d0']).y - pointOf(overTheTop(state, commands, flat)['d0']).y).toBeCloseTo(A.overYds, 6);
    const two = air([near(TO, 16, 2), near(TO, -19, 2)]);
    expect(pointOf(overTheTop(two.state, two.commands, on)['d1'])).toEqual(pointOf(overTheTop(two.state, two.commands, flat)['d1']));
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
    for (const s of SEEDS) expect(run({ next: { pu: { air: { minDepthYds: 0, lateS: -9, overYds: 20 } } } }, s)).toBe(run({}, s));
    const yes = { next: { pu: { enabled: true } } }, no = { next: { pu: { enabled: true, air: { enabled: false } } } };
    for (const s of SEEDS) expect(run(yes, s)).toBe(run(yes, s));
    expect(SEEDS.some((s) => run(yes, s) !== run(no, s))).toBe(true);
  });
});
