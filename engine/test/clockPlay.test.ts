import { describe, expect, it } from 'vitest';
import { afterPlay, applyPlay, beforeSnap, clockEventOfPlay, clockPlaySnap, DEFAULT_GAME_CONFIG, playSetupOf, resolveConfig, runPlay, startClock, startSeries, type ClockPlayKind, type DeepPartial, type GameClock, type GameConfig, type SeriesState } from '../src';

const base = (o: DeepPartial<GameConfig> = {}) => resolveConfig(DEFAULT_GAME_CONFIG, o as never);
const cfg = base();
/** One kneel or spike from this spot: the play, and what it did to the chains and the clock. */
function take(kind: ClockPlayKind, drive: Partial<SeriesState['drive']> = {}, clock: Partial<GameClock> = {}, seed = 7, score: [number, number] = [0, 0]) {
  const s0 = startSeries(cfg), series: SeriesState = { ...s0, score, drive: { ...s0.drive, ...drive } };
  const ck: GameClock = { ...startClock(series, cfg), quarter: 4, secondsLeft: 100, running: true, twoMinuteWarned: true, ...clock };
  const c = resolveConfig(DEFAULT_GAME_CONFIG, clockPlaySnap(kind, cfg).layer);
  const events: { type: string }[] = [];
  const { state, log } = runPlay({ config: c, setup: playSetupOf(series, seed), inputs: [{ tick: 0, input: { type: 'callPlay', playId: 'power' } }, { tick: 1, input: { type: 'snap' } }] });
  for (const t of log.ticks) events.push(...t.events);
  const after = applyPlay(series, state, c), event = clockEventOfPlay(series, after, state, c);
  return { series, ck, state, events: events.map((e) => e.type), after, event, clock: afterPlay(series, after, ck, event, c), config: c };
}

describe('the kneel', () => {
  it('is the passer\'s run for a loss of a yard, a down used, the clock left running', () => {
    const k = take('kneel', { down: 1, distance: 10, yardsToGoal: 60 });
    expect(k.state.call.type).toBe('run');
    expect(k.state.result).toMatchObject({ kind: 'run', reason: 'kneel', tacklerId: null, points: 0 });
    expect(k.state.result!.yards).toBeCloseTo(-1, 9);
    expect(k.events).toEqual(['snap', 'kneel', 'ball_down']);
    expect(k.after.drive).toMatchObject({ offense: 0, down: 2 });
    expect(k.after.drive.yardsToGoal).toBeCloseTo(61, 9);
    expect(k.after.drive.distance).toBeCloseTo(11, 9);
    expect(k.event).toEqual({ playSeconds: cfg.clockPlays.seconds.kneel, stop: null });
    expect(k.clock).toMatchObject({ secondsLeft: 98, running: true });
  });

  it('three of them and the play clock run out two minutes nobody can stop', () => {
    let k = take('kneel', { yardsToGoal: 50 }, { secondsLeft: 119 }, 7, [7, 0]), kneels = 1;
    for (;;) {
      const g = beforeSnap(k.after, k.clock, k.clock.playClock - 1, k.config);
      if (g.clock.phase === 'final') { expect(g.clock.winner).toBe(0); break; }
      expect(g.series.drive.offense).toBe(0);
      k = take('kneel', g.series.drive, g.clock, 7, [7, 0]);
      kneels++;
    }
    expect(kneels).toBe(3);
  });

  it('on the last down it gives the ball away, and in his own end zone it is a safety', () => {
    expect(take('kneel', { down: 4, yardsToGoal: 40 }).after).toMatchObject({ drive: { offense: 1 }, last: { outcome: 'turnoverOnDowns' } });
    const own = take('kneel', { yardsToGoal: 99.5 });
    expect(own.after.last?.outcome).toBe('safety');
    expect(own.after.score).toEqual([0, 2]);
    expect(own.event.stop).toBe('score');
  });
});

describe('the spike', () => {
  it('is an incomplete pass that stops the clock where the ball was, a down used', () => {
    const k = take('spike', { down: 1, distance: 10, yardsToGoal: 30 }, { secondsLeft: 12 });
    expect(k.state.call.type).toBe('pass');
    expect(k.state.result).toMatchObject({ kind: 'noContest', outcome: 'incomplete', reason: 'spike', yards: 0 });
    expect(k.events).toEqual(['snap', 'spike', 'incomplete', 'ball_down']);
    expect(k.after.drive).toMatchObject({ offense: 0, down: 2, distance: 10, yardsToGoal: 30 });
    expect(k.event).toEqual({ playSeconds: cfg.clockPlays.seconds.spike, stop: 'incomplete' });
    expect(k.clock).toMatchObject({ secondsLeft: 11, running: false });
  });

  it('on the last down it gives the ball away', () => {
    expect(take('spike', { down: 4, yardsToGoal: 30 }).after).toMatchObject({ drive: { offense: 1 }, last: { outcome: 'turnoverOnDowns' } });
  });
});

it('nobody moves, no roll is spent and every seed gives the same snap', () => {
  for (const kind of ['kneel', 'spike'] as const) {
    const a = take(kind, {}, {}, 1).state, b = take(kind, {}, {}, 99).state;
    expect(a.disks).toEqual(b.disks);
    expect(a.disks.map((d) => d.pos)).toEqual(a.disks.map((d) => d.home));
    expect(a.result).toEqual(b.result);
    const qb = a.disks.find((d) => d.role === 'QB')!;
    expect(qb.pos.y - a.losY).toBeCloseTo(-cfg.clockPlays.depthYds, 9);
  }
});

it('with every other feature on it is still the same snap', async () => {
  const { NEXT_ALL_ON } = await import('../src');
  const c = resolveConfig(DEFAULT_GAME_CONFIG, NEXT_ALL_ON as never, clockPlaySnap('kneel', cfg).layer);
  const { state } = runPlay({ config: c, setup: { seed: 3, down: 1, distance: 10, yardsToGoal: 50 }, inputs: [{ tick: 1, input: { type: 'snap' } }] });
  expect(state.result).toMatchObject({ reason: 'kneel' });
  expect(state.result!.yards).toBeCloseTo(-1, 9);
});
