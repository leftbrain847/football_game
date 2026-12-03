import { describe, expect, it } from 'vitest';
import { baselineRatings } from '../../../src/franchise';
import {
  buildTable, parseView, PRESETS, runView, saveView, serializeView, sourceFromFranchise, VIEW_VERSION, type View,
} from '../../../src/franchise/explore';
import { bigLeague, player, smallSource } from './fixture';

const base: View = { v: VIEW_VERSION, name: 'Mine', columns: ['pos', 'weight', 'truck'], filters: [], sort: { by: 'col', col: 'truck', dir: 'desc' }, formulas: [{ id: 'truck', label: 'Truck', expr: 'strength * weight / 100 + speed' }], scope: 'league' };

describe('views', () => {
  it('run: formula columns are added, sortable and shown; name always first', () => {
    const t = buildTable(smallSource([
      player('a', { weightLb: 200, ratings: { ...baselineRatings('RB'), strength: 50, speed: 90 } }),
      player('b', { weightLb: 300, ratings: { ...baselineRatings('RB'), strength: 100, speed: 60 } }),
    ]));
    const r = runView(t, base);
    expect(r.columns.map((c) => c.id)).toEqual(['name', 'pos', 'weight', 'truck']);
    expect(Array.from(r.rows, (i) => r.table.ids[i])).toEqual(['b', 'a']);
    expect(r.table.num.get('truck')![1]).toBe(360);
    expect(r.formulaErrors).toEqual({});
  });

  it('reports a broken formula and a filter on a missing column instead of failing', () => {
    const t = buildTable(smallSource([player('a')]));
    const r = runView(t, { ...base, formulas: [{ id: 'truck', label: 'T', expr: 'strength *' }, { id: 'pos', label: 'P', expr: '1' }], filters: [{ kind: 'range', col: 'salary', min: 1 }] });
    expect(r.formulaErrors['truck']?.message).toBeTruthy();
    expect(r.formulaErrors['pos']?.message).toContain("can't be a column name");
    expect(r.problems.length).toBe(2);
    expect(r.rows.length).toBe(1);
  });

  it('a later formula can use an earlier one', () => {
    const t = buildTable(smallSource([player('a', { weightLb: 200 })]));
    const r = runView(t, { ...base, formulas: [{ id: 'half', label: 'Half', expr: 'weight / 2' }, { id: 'quarter', label: 'Q', expr: 'half / 2' }], sort: null });
    expect(r.table.num.get('quarter')![0]).toBe(50);
  });

  it('round-trips through JSON and refuses malformed or newer views', () => {
    const back = parseView(serializeView(base));
    expect(back).toEqual({ ok: true, view: base });
    expect(parseView('{nope').ok).toBe(false);
    expect(parseView({ ...base, v: 2 }).ok).toBe(false);
    expect(parseView({ ...base, name: '' }).ok).toBe(false);
    expect(parseView({ ...base, filters: [{ kind: 'range', col: 'x', min: 'big' }] }).ok).toBe(false);
    expect(parseView({ ...base, filters: [{ kind: 'eval', col: 'x' }] }).ok).toBe(false);
    expect(parseView({ ...base, sort: { by: 'col', col: 'x', dir: 'sideways' } }).ok).toBe(false);
    expect(parseView({ ...base, formulas: [{ id: '1bad', label: 'x', expr: '1' }] }).ok).toBe(false);
    expect(parseView({ ...base, scope: 'galaxy' }).ok).toBe(false);
  });

  it('saving replaces by name, newest first, and keeps at most the configured number', () => {
    let list: View[] = [];
    for (let i = 0; i < 50; i++) list = saveView(list, { ...base, name: `v${i}` });
    expect(list.length).toBe(40);
    expect(list[0]!.name).toBe('v49');
    list = saveView(list, { ...base, name: 'v30', columns: ['age'] });
    expect(list[0]).toMatchObject({ name: 'v30', columns: ['age'] });
    expect(list.filter((v) => v.name === 'v30').length).toBe(1);
  });
});

describe('presets on a generated league', () => {
  const { table, state } = bigLeague();

  it('every preset is a valid view that runs cleanly and finds players', () => {
    for (const p of PRESETS) {
      expect(parseView(serializeView(p.view)).ok).toBe(true);
      const r = runView(table, p.view);
      expect(r.formulaErrors).toEqual({});
      expect(r.rows.length, p.id).toBeGreaterThan(0);
      expect(r.columns.length).toBeGreaterThan(3);
    }
  });

  it('biggest men who can run are all over 270 lb; hidden speedsters are never at speed positions', () => {
    const big = runView(table, PRESETS.find((p) => p.id === 'big_fast')!.view);
    for (const r of big.rows) expect(table.num.get('weight')![r]).toBeGreaterThanOrEqual(270);
    const fast = runView(table, PRESETS.find((p) => p.id === 'speedsters')!.view);
    for (const r of fast.rows) expect(['WR', 'CB', 'RB', 'S']).not.toContain(table.text.get('pos')![r]);
  });

  it('position switch candidates gain by moving once they learn it, biggest gain first', () => {
    const r = runView(table, PRESETS.find((p) => p.id === 'switch')!.view);
    const gain = Array.from(r.rows, (i) => table.num.get('learnGain')![i]!);
    expect(gain.every((g) => g >= 1)).toBe(true);
    expect([...gain].sort((a, b) => b - a)).toEqual(gain);
  });

  it('the source over a franchise puts every rostered player on his team and the rest in FA', () => {
    const src = sourceFromFranchise(state);
    expect(src.players.length).toBe(Object.keys(state.players).length);
    const r = state.rosters[state.league.teams[0]!.id]!;
    expect(src.teamOf(r.active[0]!)).toBe(r.teamId);
    expect(src.teamOf('p999999')).toBeNull();
  });
});
