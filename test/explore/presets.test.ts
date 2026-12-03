/** Your own presets (saved views): save and load in the franchise save and on the device, rename, reorder, re-apply. */
import { describe, expect, it } from 'vitest';
import { generateFranchise, readSave, writeSave, type FranchiseState } from '../../src/franchise';
import {
  buildTable, describeView, moveView, PRESETS, renameView, runView, savedViewsOf, setSavedViews, sourceFromFranchise, storeSavedView, type View,
} from '../../src/franchise/explore';
import { activeFilters, clearAllFilters, setFilter, setSearch } from '../../src/client/explore/edit';
import { deleteView, loadViews, putViews, storeView } from '../../src/client/explore/store';
import type { KeyValue } from '../../src/client/teams/store';

const AT = '2026-12-02T12:00:00.000Z';
const F = generateFranchise(41, { year: 2026 });
const base: FranchiseState = { ...F, userTeamId: F.league.teams[0]!.id };
const roundTrip = (s: FranchiseState): FranchiseState => { const r = readSave(writeSave(s, 'presets', AT)); if (!r.ok) throw new Error(r.error); return r.state; };

/** A preset using every part of a view: columns, range (value and percentile), set (in and not), sort, formula, scope. */
const mine: View = {
  ...PRESETS[0]!.view, name: 'Big fast backs', scope: 'position',
  columns: ['pos', 'team', 'weight', 'speed', 'strength', 'truck'],
  filters: [
    { kind: 'range', col: 'weight', min: 215, max: 280 }, { kind: 'range', col: 'speed', min: 40, scale: 'pct' },
    { kind: 'set', col: 'pos', values: ['RB', 'TE', 'FB'] }, { kind: 'set', col: 'team', values: ['FA'], not: true },
  ],
  formulas: [{ id: 'truck', label: 'Truck', expr: 'strength * weight / 250 + speed' }],
  sort: { by: 'col', col: 'truck', dir: 'desc' },
};
const other = (name: string): View => ({ ...PRESETS[1]!.view, name });

function memory(): KeyValue & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); } };
}

describe('your presets', () => {
  it('round-trip through the franchise save, in order, after a rename and a reorder', () => {
    let s = storeSavedView(storeSavedView(storeSavedView(base, other('A')), other('B')), mine);
    expect(savedViewsOf(roundTrip(s)).map((v) => v.name)).toEqual(['Big fast backs', 'B', 'A']);
    const r = renameView(savedViewsOf(s), 'B', '  Bees ');
    if (!r.ok) throw new Error(r.error);
    s = setSavedViews(s, moveView(r.list, 'A', -2));
    const back = savedViewsOf(roundTrip(s));
    expect(back.map((v) => v.name)).toEqual(['A', 'Big fast backs', 'Bees']);
    expect(back[1]).toEqual(mine);
  });

  it('round-trip on the device, and storage trouble never breaks loading', () => {
    const kv = memory();
    storeView(kv, other('A'));
    storeView(kv, mine);
    expect(loadViews(kv)).toEqual([mine, other('A')]);
    expect(putViews(kv, moveView(loadViews(kv), mine.name, 1)).map((v) => v.name)).toEqual(['A', 'Big fast backs']);
    expect(deleteView(kv, 'A')).toEqual([mine]);
    expect(loadViews(kv)).toEqual([mine]);
    const broken: KeyValue = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(loadViews(broken)).toEqual([]);
    expect(loadViews(null)).toEqual([]);
    expect(() => storeView(broken, mine)).toThrow();
    expect(() => putViews(null, [mine])).toThrow();
  });

  it('a saved preset re-applies exactly: same columns, same rows in the same order', () => {
    const table = buildTable(sourceFromFranchise(base));
    const before = runView(table, mine);
    expect(before.rows.length).toBeGreaterThan(0);
    expect(before.problems).toEqual([]);
    const loaded = savedViewsOf(roundTrip(storeSavedView(base, mine)))[0]!;
    const after = runView(buildTable(sourceFromFranchise(base)), loaded);
    expect(after.columns.map((c) => c.id)).toEqual(before.columns.map((c) => c.id));
    expect(Array.from(after.rows)).toEqual(Array.from(before.rows));
    const kv = memory();
    storeView(kv, mine);
    expect(Array.from(runView(table, loadViews(kv)[0]!).rows)).toEqual(Array.from(before.rows));
  });

  it('rename refuses blanks and duplicates; move clamps to the list', () => {
    const list = [other('A'), other('B')];
    expect(renameView(list, 'A', '   ').ok).toBe(false);
    expect(renameView(list, 'A', 'B').ok).toBe(false);
    expect(renameView(list, 'A', 'x'.repeat(41)).ok).toBe(false);
    expect(renameView(list, 'A', 'A').ok).toBe(true);
    expect(moveView(list, 'A', -1).map((v) => v.name)).toEqual(['A', 'B']);
    expect(moveView(list, 'A', 5).map((v) => v.name)).toEqual(['B', 'A']);
    expect(moveView(list, 'Z', 1)).toEqual(list);
  });
});

describe('the Filter button', () => {
  it('counts every filter but the name search; Clear all keeps the search', () => {
    const v = setSearch(setFilter(setFilter(PRESETS[0]!.view, { kind: 'range', col: 'speed', min: 80 }), { kind: 'set', col: 'pos', values: ['RB'] }), 'Nash');
    expect(activeFilters(v).length).toBe(2);
    expect(clearAllFilters(v).filters).toEqual([{ kind: 'text', col: 'name', q: 'Nash' }]);
    expect(describeView(mine)).toBe('4 filters, sorted by truck, 6 columns');
  });
});
