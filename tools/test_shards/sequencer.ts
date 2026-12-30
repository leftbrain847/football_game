/**
 * Vitest's own deal splits the files by a hash of their names, so one runner can get several of the slowest. This one
 * deals them by the seconds they were measured at (seconds.json), and starts each runner's longest file first. A
 * pull request deals only the files it can affect (affected.ts); every file dealt is on exactly one runner
 * (test/setup/test_shards.test.ts).
 */
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import { toRun } from './affected';
import { deal, longestFirst } from './deal';
import measured from './seconds.json';

export default class EvenRunners extends BaseSequencer {
  /** The file as seconds.json names it: its path from the repo's root (vite's paths use / everywhere). */
  private name = (s: TestSpecification): string => { const root = `${this.ctx.config.root}/`; return s.moduleId.startsWith(root) ? s.moduleId.slice(root.length) : s.moduleId; };

  private pick(specs: readonly TestSpecification[], names: readonly string[]): TestSpecification[] {
    const by = new Map(specs.map((s) => [this.name(s), s]));
    // Two specs of one name (a second project) would lose one: stop rather than leave a file out.
    if (by.size !== specs.length) throw new Error('test_shards: two test files share a name');
    return names.map((n) => by.get(n)!);
  }

  override async shard(specs: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    const names = specs.map(this.name), run = this.ctx.config.root === process.cwd() ? toRun(names) : names;
    return this.pick(specs, deal(run, count, measured.seconds)[index - 1]!);
  }

  /** On a sharded run only; a run by hand keeps vitest's own order (failed first, from its cache). */
  override async sort(specs: TestSpecification[]): Promise<TestSpecification[]> {
    return this.ctx.config.shard ? this.pick(specs, longestFirst(specs.map(this.name), measured.seconds)) : super.sort(specs);
  }
}
