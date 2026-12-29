/** The deal of test files to CI's runners (tools/test_shards/): no file is left out and none runs twice. */
import { describe, expect, it } from 'vitest';
import type { TestSpecification } from 'vitest/node';
import app from '../../app.config.json';
import { deal, longestFirst, secondsOf } from '../../tools/test_shards/deal';
import measured from '../../tools/test_shards/seconds.json';
import EvenRunners from '../../tools/test_shards/sequencer';
import viteConfig from '../../vite.config';

const COUNT = app.ci.testShards.count;
const files = [...Object.keys(measured.seconds), ...Array.from({ length: 400 }, (_, i) => `test/new_${i}.test.ts`)];

describe('test files dealt to runners', () => {
  it('is the deal the checks run with', () => {
    expect(viteConfig.test!.sequence!.sequencer).toBe(EvenRunners);
  });

  it('every file is on exactly one runner, measured or not, for any number of runners', () => {
    for (const n of [1, 2, 5, COUNT, files.length + 3]) {
      const runners = deal(files, n, measured.seconds);
      expect(runners).toHaveLength(n);
      expect(runners.flat().sort()).toEqual([...files].sort());
    }
  });

  it('every runner works out the same deal, whatever order it found the files in', () => {
    expect(deal([...files].reverse(), COUNT, measured.seconds)).toEqual(deal(files, COUNT, measured.seconds));
  });

  it('is even: no runner has more than the least loaded one by over its last file', () => {
    const total = (r: string[]): number => r.reduce((a, f) => a + secondsOf(f, measured.seconds), 0);
    const runners = deal(files, COUNT, measured.seconds), least = Math.min(...runners.map(total));
    for (const r of runners) expect(total(r) - secondsOf(r.at(-1)!, measured.seconds)).toBeLessThanOrEqual(least);
  });

  it('through vitest\'s own hook: the runners\' shares together are all the files, each longest first', async () => {
    const specs = files.map((f) => ({ moduleId: `/repo/${f}` }) as TestSpecification), all: string[] = [];
    for (let index = 1; index <= COUNT; index++) {
      const s = new EvenRunners({ config: { root: '/repo', shard: { index, count: COUNT } } } as never);
      const mine = (await s.sort(await s.shard(specs))).map((x) => x.moduleId.slice('/repo/'.length));
      expect(mine).toEqual(longestFirst(mine, measured.seconds));
      all.push(...mine);
    }
    expect(all.sort()).toEqual([...files].sort());
  });

  it('two files of one name stop the run rather than lose one', async () => {
    const s = new EvenRunners({ config: { root: '/repo', shard: { index: 1, count: 2 } } } as never);
    await expect(s.shard([{ moduleId: '/repo/a.test.ts' }, { moduleId: '/repo/a.test.ts' }] as TestSpecification[])).rejects.toThrow('share a name');
  });
});
