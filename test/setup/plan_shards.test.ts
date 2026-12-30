/** How many of CI's runners a run starts (tools/test_shards/plan.mjs): enough for its tests, never more than the most, never none. */
import { describe, expect, it } from 'vitest';
import app from '../../app.config.json';
import { deal, runnersFor, SECONDS_A_RUNNER } from '../../tools/test_shards/deal';
import measured from '../../tools/test_shards/seconds.json';

const MOST = app.ci.testShards.count, files = Object.keys(measured.seconds);

describe('runners started for a run', () => {
  it('one for a few quick tests, or none at all; all of them for the whole suite', () => {
    expect(runnersFor([], MOST, measured.seconds)).toBe(1);
    expect(runnersFor(['test/a.test.ts', 'test/b.test.ts'], MOST, measured.seconds)).toBe(1);
    expect(runnersFor(files, MOST, measured.seconds)).toBe(MOST);
  });

  it('one more for every so many test seconds, up to the most', () => {
    const each = { a: SECONDS_A_RUNNER, b: 1, c: SECONDS_A_RUNNER * 99 };
    expect([['a'], ['a', 'b'], ['a', 'b', 'c']].map((f) => runnersFor(f, MOST, each))).toEqual([1, 2, MOST]);
  });

  it('whatever it says, the runners it starts run every file once between them', () => {
    for (let n = 0; n <= files.length; n += 7) {
      const some = files.slice(files.length - n);
      expect(deal(some, runnersFor(some, MOST, measured.seconds), measured.seconds).flat().sort()).toEqual([...some].sort());
    }
  });
});
