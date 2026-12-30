/** Which tests a pull request runs (tools/test_shards/affected.ts): never fewer than the change can reach. */
import { describe, expect, it } from 'vitest';
import { affected, type Change, type Repo } from '../../tools/test_shards/affected';

const FILES: Record<string, string> = {
  'src/a.ts': "import { b } from './b';",
  'src/b.ts': "export { c } from './deep';",
  'src/deep/index.ts': 'export const c = 1;',
  'src/look.css': '',
  'src/worker.ts': '',
  'src/pool.ts': "new Worker(new URL('./worker.ts', import.meta.url));",
  'src/lazy.ts': "export const f = () => import('./a');",
  'src/shape.ts': "import type { T } from './deep';",
  'docs/x.md': '',
  'test/shape.test.ts': "import '../src/shape';",
  'test/a.test.ts': "import { b } from '../src/a';",
  'test/pool.test.ts': "import '../src/pool';",
  'test/lazy.test.ts': "import '../src/lazy';",
  'test/css.test.ts': "readFileSync('src/look.css', 'utf8');",
  'test/walks.test.ts': "readdirSync('src');",
  'test/built.test.ts': 'readFileSync(`src/${name}.ts`);',
  'test/helper.ts': "readdirSync('src');",
  'test/helped.test.ts': "import './helper';",
  'test/cast.test.ts': "(import.meta as unknown as { glob: Glob }).glob('../src/**/*.ts');",
  'scripts/walk.mjs': "readdirSync(root);",
  'test/script.test.ts': "import '../scripts/walk.mjs';",
  'live/Some Page.html': '',
  'test/page.test.ts': "readFileSync('live/Some Page.html', 'utf8');",
  'test/alone.test.ts': 'const x = 1;',
};
const repo: Repo = { read: (f) => FILES[f]!, isFile: (f) => f in FILES };
const tests = Object.keys(FILES).filter((f) => f.endsWith('.test.ts'));
const ALWAYS = ['test/walks.test.ts', 'test/built.test.ts', 'test/helped.test.ts', 'test/cast.test.ts', 'test/script.test.ts'];
const run = (...changes: Change[]) => { const r = affected(repo, tests, changes); return 'all' in r ? 'all' : r.files.sort(); };
const m = (file: string): Change => ({ status: 'M', file });
const plus = (...f: string[]) => [...ALWAYS, ...f].sort();

describe('the tests a pull request runs', () => {
  it('follows imports as deep as they go: folders, re-exports and lazy ones', () => {
    expect(run(m('src/deep/index.ts'))).toEqual(plus('test/a.test.ts', 'test/lazy.test.ts'));
  });
  it('leaves out imports of types alone, which never run', () => {
    expect(run(m('src/deep/index.ts'))).not.toContain('test/shape.test.ts');
    expect(run(m('src/shape.ts'))).toEqual(plus('test/shape.test.ts'));
  });
  it('follows workers and files read by path', () => {
    expect(run(m('src/worker.ts'))).toEqual(plus('test/pool.test.ts'));
    expect(run(m('live/Some Page.html'))).toEqual(plus('test/page.test.ts'));
    expect(run(m('src/look.css'))).toEqual(plus('test/css.test.ts'));
  });
  it('a changed or new test runs', () => {
    expect(run({ status: 'A', file: 'test/alone.test.ts' })).toEqual(plus('test/alone.test.ts'));
  });
  it('tests that read whatever they find always run, even for notes', () => {
    expect(run(m('docs/x.md'))).toEqual([...ALWAYS].sort());
  });
  it('everything runs when a file is removed, or the tools, settings, vendored code or this deal change', () => {
    expect(run({ status: 'D', file: 'src/b.ts' })).toBe('all');
    for (const f of ['package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'app.config.json', '.github/workflows/app.yml',
      'platform/host/x.ts', 'vendor/3d_engine/x.js', 'tools/test_shards/deal.ts', 'tools/gz_inline.mjs', 'licences/notices.mjs', 'test/setup/no_outside_network.ts', 'src/x.d.ts']) expect(run(m('docs/x.md'), m(f)), f).toBe('all');
  });
});
