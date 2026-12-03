import { describe, expect, it } from 'vitest';
import { POSITIONS } from '../../src/franchise';
import { buildTable, PRESETS, runView, sourceFromFranchise, type View } from '../../src/franchise/explore';
import { bestIn, compareRows } from '../../src/client/explore/compare';
import { addFormula, clearFilter, describeFilter, filterOn, formulaId, pickedPositions, removeFormula, setFilter, setSearch, toggleColumn, togglePosition, toggleTeam } from '../../src/client/explore/edit';
import { nextSort, visibleRange, widthClass } from '../../src/client/explore/layout';
import { radarAxes, radarPoint, radarSvg } from '../../src/client/explore/radar';
import { walk } from '../../src/client/teams/svg';
import { bigLeague } from '../franchise/explore/fixture';

const v0: View = PRESETS[0]!.view;

describe('view edits', () => {
  it('position chips add and remove positions; none picked = no filter', () => {
    let v = togglePosition(v0, 'RB');
    v = togglePosition(v, 'TE');
    expect(pickedPositions(v)).toEqual(['RB', 'TE']);
    v = togglePosition(togglePosition(v, 'RB'), 'TE');
    expect(v.filters).toEqual([]);
  });

  it('team chip toggles one team; search sets and clears a name filter', () => {
    const v = toggleTeam(v0, 'FA');
    expect(filterOn(v, 'team', 'set')?.values).toEqual(['FA']);
    expect(toggleTeam(v, 'FA').filters).toEqual([]);
    expect(toggleTeam(v, 'BOS').filters).toEqual([{ kind: 'set', col: 'team', values: ['BOS'] }]);
    expect(filterOn(setSearch(v0, 'Nash'), 'name', 'text')?.q).toBe('Nash');
    expect(setSearch(setSearch(v0, 'Nash'), '  ').filters).toEqual([]);
  });

  it('one filter per column and kind; clear removes it', () => {
    let v = setFilter(v0, { kind: 'range', col: 'speed', min: 80 });
    v = setFilter(v, { kind: 'range', col: 'speed', min: 90 });
    expect(v.filters).toEqual([{ kind: 'range', col: 'speed', min: 90 }]);
    expect(clearFilter(v, 'speed').filters).toEqual([]);
  });

  it('columns toggle (never the name); formulas add, sort, and remove cleanly', () => {
    expect(toggleColumn(v0, 'name')).toBe(v0);
    expect(toggleColumn(toggleColumn(v0, 'hands'), 'hands').columns).toEqual(v0.columns);
    let v = addFormula(v0, { id: 'truck', label: 'Truck', expr: 'strength + weight' });
    expect(v.columns).toContain('truck');
    expect(v.sort).toEqual({ by: 'col', col: 'truck', dir: 'desc' });
    v = setFilter(v, { kind: 'range', col: 'truck', min: 1 });
    v = removeFormula(v, 'truck');
    expect(v.formulas).toEqual([]);
    expect(v.columns).not.toContain('truck');
    expect(v.filters).toEqual([]);
    expect(v.sort).toBeNull();
  });

  it('formula ids are safe names and never collide', () => {
    expect(formulaId('Truck score!', new Set())).toBe('truck_score');
    expect(formulaId('9 lives', new Set())).toBe('lives');
    expect(formulaId('', new Set())).toBe('formula');
    expect(formulaId('speed', new Set(['speed', 'speed2']))).toBe('speed3');
  });

  it('describes filters in a few words', () => {
    const l = (c: string): string => c.toUpperCase();
    expect(describeFilter({ kind: 'range', col: 'wt', min: 270 }, l)).toBe('WT ≥ 270');
    expect(describeFilter({ kind: 'range', col: 'spd', min: 85, max: 99, scale: 'pct' }, l)).toBe('SPD 85–99 pct');
    expect(describeFilter({ kind: 'set', col: 'pos', values: ['WR', 'CB'], not: true }, l)).toBe('POS not WR, CB');
  });
});

describe('layout', () => {
  it('draws only the visible rows plus overscan, clamped to the list', () => {
    expect(visibleRange(0, 360, 2000, 36, 10)).toEqual({ first: 0, end: 20 });
    expect(visibleRange(36 * 100, 360, 2000, 36, 10)).toEqual({ first: 90, end: 120 });
    expect(visibleRange(36 * 1995, 360, 2000, 36, 10)).toEqual({ first: 1985, end: 2000 });
    expect(visibleRange(500, 360, 0)).toEqual({ first: 0, end: 0 });
  });

  it('header taps sort high-first for numbers, A-first for text, and flip on a second tap', () => {
    const { table } = bigLeague();
    const spd = table.col.get('speed')!, name = table.col.get('name')!;
    expect(nextSort(null, spd)).toEqual({ col: 'speed', dir: 'desc' });
    expect(nextSort({ col: 'speed', dir: 'desc' }, spd)).toEqual({ col: 'speed', dir: 'asc' });
    expect(nextSort({ col: 'speed', dir: 'desc' }, name)).toEqual({ col: 'name', dir: 'asc' });
    expect(widthClass(name)).toBe('w-name');
    expect(widthClass(spd)).toBe('w-num');
  });
});

describe('player card radar', () => {
  it('has the athletic core and the position\'s key ratings, eight axes, no style attributes', () => {
    for (const p of POSITIONS) {
      const axes = radarAxes(p);
      expect(axes.length).toBe(8);
      expect(new Set(axes).size).toBe(8);
      expect(axes.slice(0, 4)).toEqual(['speed', 'acceleration', 'agility', 'strength']);
    }
    expect(radarAxes('QB')).toContain('throwAccuracy');
    const svg = radarSvg('RB', () => 70);
    expect(walk(svg).some((n) => Object.keys(n.attrs).some((k) => /^(style|on)/i.test(k)))).toBe(false);
    expect(radarPoint(0, 8, 100, 240)[1]).toBeLessThan(120);
    expect(radarPoint(0, 8, 0, 240)).toEqual([120, 120]);
  });
});

describe('compare', () => {
  it('marks the best value per row, nothing on ties or text', () => {
    const { state } = bigLeague();
    const t = buildTable(sourceFromFranchise(state));
    const all = runView(t, { ...v0, sort: { by: 'col', col: 'speed', dir: 'desc' } }).rows;
    const rows = [all[0]!, all[all.length - 1]!];
    expect(bestIn(t, 'speed', rows)).toEqual([0]);
    expect(bestIn(t, 'pos', rows)).toEqual([]);
    expect(bestIn(t, 'speed', [rows[0]!, rows[0]!])).toEqual([]);
    expect(compareRows(t, rows)).toContain(`fit${t.text.get('pos')![rows[0]!]}`);
  });
});
