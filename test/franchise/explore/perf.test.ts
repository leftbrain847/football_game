/**
 * Speed over a full generated league. Bounds are loose (CI machines vary and the suite runs in parallel); the logged
 * numbers are what the PR reports. A phone is roughly 3–5× slower than a desktop core.
 */
import { describe, expect, it } from 'vitest';
import { buildTable, fillAll, filterRows, PRESETS, runView, similarTo, sortRows, sourceFromFranchise } from '../../../src/franchise/explore';
import { bigLeague } from './fixture';

const time = (f: () => void, reps = 20): number => {
  const t0 = performance.now();
  for (let i = 0; i < reps; i++) f();
  return (performance.now() - t0) / reps;
};

describe('explorer speed', () => {
  const { state, table } = bigLeague();

  it('builds, filters, sorts and finds lookalikes across ~2,000 players fast', () => {
    const n = table.n;
    expect(n).toBeGreaterThan(1800);
    const build = time(() => buildTable(sourceFromFranchise(state)), 2);
    const fits = time(() => fillAll(buildTable(sourceFromFranchise(state))), 2) - build;
    fillAll(table);
    const filter = time(() => filterRows(table, [{ kind: 'set', col: 'pos', values: ['RB', 'WR'] }, { kind: 'range', col: 'speed', min: 85 }, { kind: 'range', col: 'weight', min: 200 }]));
    const sort = time(() => sortRows(table, filterRows(table, []), { by: 'col', col: 'speed', dir: 'desc' }));
    const blend = time(() => sortRows(table, filterRows(table, []), { by: 'blend', terms: [{ col: 'speed', weight: 1 }, { col: 'weight', weight: 1 }], dir: 'desc' }));
    const like = time(() => similarTo(table, 0));
    const preset = time(() => { for (const p of PRESETS) runView(table, { ...p.view, name: `${p.view.name}` }); });
    console.log(`explore perf, ${n} players: build ${build.toFixed(1)} ms, fit at every position ${fits.toFixed(0)} ms, filter ${filter.toFixed(2)} ms, sort ${sort.toFixed(2)} ms, blend ${blend.toFixed(2)} ms, similar ${like.toFixed(2)} ms, all presets ${preset.toFixed(2)} ms`);
    // Sanity bounds ~10× the measured numbers: catch an accidental O(n²), not a slow CI runner.
    expect(build).toBeLessThan(1000);
    expect(fits).toBeLessThan(5000);
    expect(filter).toBeLessThan(50);
    expect(sort).toBeLessThan(100);
    expect(like).toBeLessThan(200);
  }, 60_000);
});
