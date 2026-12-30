/** Tests read each other's modules faster (tools/test_shards/fast_modules.ts) and nothing else about a module changes. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vec from '../../engine/src/math/vec';
import * as engine from '../../engine/src';
import { fastTestModules } from '../../tools/test_shards/fast_modules';

/** What vitest calls a file's exports inside it. */
declare const __vite_ssr_exports__: unknown;

const runsIn = (testing: boolean, command: 'serve' | 'build'): boolean => (fastTestModules(testing).apply as (c: object, e: object) => boolean)({}, { command, mode: 'test' });

describe('modules in tests', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('only tests get it: no build and no dev server', () => {
    expect(runsIn(true, 'serve')).toBe(true);
    expect([runsIn(true, 'build'), runsIn(false, 'serve'), runsIn(false, 'build')]).toEqual([false, false, false]);
  });

  it('only the repo\'s own .ts files get it, their own lines first and as they were', () => {
    const run = (id: string) => (fastTestModules(true).transform as (c: string, id: string) => { code: string } | null)('export const a = 1;', id);
    expect(run('/repo/src/a.ts')!.code.startsWith('export const a = 1;\n')).toBe(true);
    expect([run('/repo/node_modules/x/a.ts'), run('/repo/src/a.css'), run('/repo/src/a.bin?inline')]).toEqual([null, null, null]);
  });

  it('the name it uses is still vitest\'s own: renamed there, the tests would go slow again and nothing would say so', () => {
    const { code } = (fastTestModules(true).transform as (c: string, id: string) => { code: string })('', '/repo/src/a.ts');
    expect(code).toContain('__vite_ssr_exports__');
    expect(typeof __vite_ssr_exports__).toBe('object');
  });

  it('a module\'s names are its own, and one replaced by a test is seen through it', () => {
    expect(Object.keys(vec)).toContain('distance');
    expect('not_an_export' in vec).toBe(false);
    expect('not_an_export' in engine).toBe(false);
    const real = vec.distance({ x: 0, y: 0 }, { x: 3, y: 4 });
    expect(real).toBe(5);
    vi.spyOn(vec, 'distance').mockReturnValue(7);
    expect(vec.distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(7);
  });
});
