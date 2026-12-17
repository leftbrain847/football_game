/** Column header filters: the pure filter the roster's header sheet and (later) the draft table both use. */
import { describe, expect, it } from 'vitest';
import { generateFranchise, type FranchiseState } from '../../src/franchise';
import { buildTable, headerFilter, headerFilterOn, PRESETS, runView, setHeaderFilter, sourceFromFranchise, type View } from '../../src/franchise/explore';

const F = generateFranchise(41, { year: 2026 });
const state: FranchiseState = { ...F, userTeamId: F.league.teams[0]!.id };
const table = buildTable(sourceFromFranchise(state));
const blank: View = { ...PRESETS[0]!.view, name: 'Roster', columns: [], filters: [], sort: null };

describe('headerFilter: text contains', () => {
  it('matches any case and keeps only rows whose text contains the query', () => {
    const upper = headerFilter(table, 'pos', { text: 'WR' });
    const lower = headerFilter(table, 'pos', { text: 'wr' });
    expect(upper).toEqual({ kind: 'text', col: 'pos', q: 'WR' });
    expect(lower).toEqual({ kind: 'text', col: 'pos', q: 'wr' });
    const rows = runView(table, { ...blank, filters: [upper!] }).rows;
    const pos = table.text.get('pos')!;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(table.n);
    for (const r of rows) expect(pos[r]!.toLowerCase()).toContain('wr');
    expect(Array.from(runView(table, { ...blank, filters: [lower!] }).rows)).toEqual(Array.from(rows));
  });

  it('a blank text box is no filter', () => {
    expect(headerFilter(table, 'pos', { text: '   ' })).toBeNull();
    expect(headerFilter(table, 'pos', {})).toBeNull();
  });
});

describe('headerFilter: number range', () => {
  it('keeps rows between min and max, inclusive, and matches a brute-force count', () => {
    const speed = table.num.get('speed')!;
    const f = headerFilter(table, 'speed', { min: 70, max: 85 });
    expect(f).toEqual({ kind: 'range', col: 'speed', min: 70, max: 85 });
    const rows = Array.from(runView(table, { ...blank, filters: [f!] }).rows);
    const expected: number[] = [];
    for (let r = 0; r < table.n; r++) if (speed[r]! >= 70 && speed[r]! <= 85) expected.push(r);
    expect(rows).toEqual(expected);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(table.n);
  });

  it('either end may be open', () => {
    expect(headerFilter(table, 'speed', { min: 80 })).toEqual({ kind: 'range', col: 'speed', min: 80 });
    expect(headerFilter(table, 'speed', { max: 60 })).toEqual({ kind: 'range', col: 'speed', max: 60 });
  });

  it('no bounds is no filter', () => {
    expect(headerFilter(table, 'speed', {})).toBeNull();
  });

  it('a text column takes no number range, and a number column takes no text', () => {
    expect(headerFilter(table, 'pos', { min: 1 })).toBeNull();
    expect(headerFilter(table, 'speed', { text: 'x' })).toBeNull();
  });
});

describe('setHeaderFilter: one filter per column, cleared by blank', () => {
  it('sets a filter on its column and leaves other columns alone', () => {
    const v = setHeaderFilter(blank, table, 'speed', { min: 70 });
    const other = setHeaderFilter(v, table, 'pos', { text: 'W' });
    expect(headerFilterOn(other, 'speed')).toEqual({ kind: 'range', col: 'speed', min: 70 });
    expect(headerFilterOn(other, 'pos')).toEqual({ kind: 'text', col: 'pos', q: 'W' });
  });

  it('replaces the column filter rather than stacking a second one', () => {
    const v = setHeaderFilter(setHeaderFilter(blank, table, 'speed', { min: 70 }), table, 'speed', { min: 90 });
    expect(v.filters.filter((f) => f.col === 'speed')).toEqual([{ kind: 'range', col: 'speed', min: 90 }]);
  });

  it('clearing removes the column filter and every row comes back', () => {
    const on = setHeaderFilter(blank, table, 'speed', { min: 90 });
    const off = setHeaderFilter(on, table, 'speed', {});
    expect(headerFilterOn(off, 'speed')).toBeUndefined();
    expect(off.filters).toEqual([]);
    expect(runView(table, off).rows.length).toBe(table.n);
  });

  it('clearing a text box with spaces only removes the text filter', () => {
    const on = setHeaderFilter(blank, table, 'pos', { text: 'QB' });
    const off = setHeaderFilter(on, table, 'pos', { text: '  ' });
    expect(off.filters).toEqual([]);
  });
});

describe('the draft table uses the same header filters (A7)', () => {
  // The draft builds its table over a player subset (the pool plus the user's roster), not the whole league.
  const subset = Object.values(state.players).slice(0, 80);
  const draftTable = buildTable({ ...sourceFromFranchise(state), players: subset });

  it('text contains and number range both narrow the subset and clear back to all of it', () => {
    const pos = setHeaderFilter(blank, draftTable, 'pos', { text: 'WR' });
    const wrs = runView(draftTable, pos).rows;
    expect(wrs.length).toBeLessThan(draftTable.n);
    for (const r of wrs) expect(draftTable.text.get('pos')![r]!.toLowerCase()).toContain('wr');

    const speed = setHeaderFilter(pos, draftTable, 'speed', { min: 70, max: 85 });
    expect(speed.filters).toHaveLength(2);
    expect(runView(draftTable, speed).rows.length).toBeLessThanOrEqual(wrs.length);

    const cleared = setHeaderFilter(setHeaderFilter(speed, draftTable, 'speed', {}), draftTable, 'pos', {});
    expect(cleared.filters).toEqual([]);
    expect(runView(draftTable, cleared).rows.length).toBe(draftTable.n);
  });
});
