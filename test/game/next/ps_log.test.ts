import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, defenseLayer, lineCall, jobId, resolveConfig, step, type PlayState, type PlayerInput } from '../../../engine/src';
import { LogWriter, inputOf } from '../../../src/league/playlog';

/** Calls at the line (`next.ps`) through the play log's input rows. */
const CALLS: PlayerInput[] = [lineCall('slide', -1), lineCall('mike', 0, 'd4'), lineCall('mike', 0, null), lineCall('mike', 0, 'd5'), lineCall('keepIn', 1, 'o5'), lineCall('shift', 1), lineCall('corners', -1), lineCall('showBlitz', 1), lineCall('showBlitz', 0), lineCall('hardCount', 0, '1'), lineCall('job', 0, jobId('d4', 'deep')), lineCall('job', 0, jobId('d8', 'blitz'))];

describe('line calls in the play log', () => {
  it('come back as they went in', () => {
    const w = new LogWriter();
    CALLS.forEach((c, i) => w.input(0, i, c));
    expect(w.wh.inputs.map((r) => inputOf(w.wh, r))).toEqual(CALLS.map((input, tick) => ({ tick, input })));
  });
  it('a snap with calls plays the same from its rows', () => {
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG, defenseLayer({ packageId: 'nickel', coverage: 'cover1', blitzers: 1 }), { next: { ps: { enabled: true } } });
    const given = [{ type: 'callPlay' as const, playId: 'drive' }, ...CALLS, { type: 'snap' as const }].map((input, i) => ({ tick: i * 3, input: input as PlayerInput }));
    const run = (list: { tick: number; input: PlayerInput }[]): PlayState => {
      let s = createPlay(cfg, { seed: 11, down: 3, distance: 7, yardsToGoal: 55 });
      for (let t = 0; s.phase !== 'resolved'; t++) s = step(s, list.filter((x) => x.tick === t).map((x) => x.input), cfg);
      return s;
    };
    const w = new LogWriter();
    for (const x of given) w.input(0, x.tick, x.input);
    expect(JSON.stringify(run(w.wh.inputs.map((r) => inputOf(w.wh, r))))).toBe(JSON.stringify(run(given)));
  });
});
