import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, deepMerge, fromJsonl, resolveConfig, runPlay, toJsonl, type CoverageType, type DeepPartial, type GameConfig, type ScheduledInput } from '../../src';

/** Lane MN's parts all at once, as the game screen turns them on. */
const cfg = (coverage: CoverageType, on = true, cv = false) => resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { defense: { coverage }, next: { mn: { enabled: on }, cv: { enabled: cv } } } as DeepPartial<GameConfig>));
const COVERAGES = ['man', 'cover1', 'hybrid', 'zone', 'cover3', 'quarters'] as const;
const snap = (playId: string, more: ScheduledInput[] = []): ScheduledInput[] => [{ tick: 0, input: { type: 'callPlay', playId } }, { tick: 0, input: { type: 'snap' } }, ...more];
/** A person rolling out to his right from half a second after the snap. */
const roll: ScheduledInput[] = [{ tick: 10, input: { type: 'qbMove', x: 1, y: 0 } }];

describe('press, breaks and adjusting receivers together', () => {
  it('replays a logged snap bit for bit, rollouts too', () => {
    for (const coverage of COVERAGES) for (const [playId, more] of [['mesh', []], ['smash', []], ['drive', roll]] as const) for (let seed = 1; seed <= 3; seed++) {
      const { log } = runPlay({ config: cfg(coverage), setup: { seed, down: 1, distance: 10, yardsToGoal: 60 }, inputs: snap(playId, [...more]) });
      const read = fromJsonl(toJsonl(log));
      const again = runPlay({ config: read.header.config, setup: read.header.setup, inputs: read.ticks.flatMap((t) => t.inputs.map((input) => ({ tick: t.tick - 1, input }))) });
      expect(JSON.parse(JSON.stringify(again.log.ticks))).toEqual(JSON.parse(JSON.stringify(read.ticks)));
    }
  });
  it('keeps everyone on the field and every number finite, near the goal and the sideline', () => {
    for (const coverage of COVERAGES) for (const yardsToGoal of [3, 12, 95]) for (const spotX of [20, 33]) for (let seed = 1; seed <= 3; seed++) {
      const c = cfg(coverage);
      const { log, state } = runPlay({ config: c, setup: { seed, down: 3, distance: 3, yardsToGoal, spotX }, inputs: snap('smash', roll) });
      expect(state.phase).toBe('resolved');
      for (const t of log.ticks) for (const d of t.disks) {
        expect(Number.isFinite(d.x + d.y + d.vx + d.vy)).toBe(true);
        expect(d.x).toBeGreaterThan(0);
        expect(d.x).toBeLessThan(c.sport.field.widthYds);
      }
    }
  });
  it('leaves nobody standing in a hold once it is over', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const { state } = runPlay({ config: cfg('man'), setup: { seed, down: 1, distance: 2, yardsToGoal: 60 }, inputs: snap('slants', roll) });
      for (const d of state.disks) expect(d.path?.holdUntilMs === undefined || d.path.holdUntilMs >= state.timeMs).toBe(true);
    }
  });
  it('works with matching zones (`next.cv`) on a rollout: replays, and every number stays finite', () => {
    for (const coverage of ['zone', 'cover3', 'quarters', 'trap'] as const) for (const playId of ['drive', 'smash']) for (let seed = 1; seed <= 3; seed++) {
      const { log, state } = runPlay({ config: cfg(coverage, true, true), setup: { seed, down: 1, distance: 10, yardsToGoal: 60 }, inputs: snap(playId, roll) });
      expect(state.phase).toBe('resolved');
      for (const t of log.ticks) for (const d of t.disks) expect(Number.isFinite(d.x + d.y + d.vx + d.vy)).toBe(true);
      const read = fromJsonl(toJsonl(log));
      const again = runPlay({ config: read.header.config, setup: read.header.setup, inputs: read.ticks.flatMap((t) => t.inputs.map((input) => ({ tick: t.tick - 1, input }))) });
      expect(JSON.parse(JSON.stringify(again.log.ticks))).toEqual(JSON.parse(JSON.stringify(read.ticks)));
    }
  });
});
