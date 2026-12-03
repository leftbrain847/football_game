import { describe, expect, it } from 'vitest';
import { filterRows } from '../../src/franchise/explore';
import { binFilter, boxFilters, CHARTS, hitTest, histogram, niceScale, scatterModel, teamUnits } from '../../src/client/explore/charts/model';
import { bigLeague } from '../franchise/explore/fixture';

const { table: t, state } = bigLeague();
const all = filterRows(t, []);

describe('scatter', () => {
  it('nice axes cover the data with round steps', () => {
    expect(niceScale(16, 99)).toEqual({ min: 0, max: 100, ticks: [0, 20, 40, 60, 80, 100] });
    expect(niceScale(5, 5).ticks.length).toBeGreaterThan(1);
    expect(niceScale(NaN, 3)).toEqual({ min: 0, max: 1, ticks: [0, 1] });
  });

  it('puts every player with both values inside the plot, coloured by side or by team', () => {
    const m = scatterModel(t, all, 'weight', 'speed', 360, 300, 'side', null);
    expect(m.points.length).toBe(t.n);
    for (const p of m.points) {
      expect(p.x).toBeGreaterThanOrEqual(m.plot.x0); expect(p.x).toBeLessThanOrEqual(m.plot.x1);
      expect(p.y).toBeGreaterThanOrEqual(m.plot.y0); expect(p.y).toBeLessThanOrEqual(m.plot.y1);
      expect([0, 1, 2]).toContain(p.group);
    }
    const team = t.text.get('team')![0]!;
    const mt = scatterModel(t, all, 'weight', 'speed', 360, 300, 'team', team);
    expect(mt.points.filter((p) => p.group === 0).every((p) => t.text.get('team')![p.row] === team)).toBe(true);
    expect(mt.points[mt.points.length - 1]!.group).toBe(0);
  });

  it('a tap finds the nearest dot; empty space finds none', () => {
    const m = scatterModel(t, all.slice(0, 50), 'weight', 'speed', 360, 300, 'side', null);
    const p = m.points[10]!;
    expect(hitTest(m, p.x + 1, p.y)).not.toBeNull();
    expect(hitTest(m, -500, -500)).toBeNull();
  });

  it('a dragged box becomes two range filters that keep the dots inside it', () => {
    const m = scatterModel(t, all, 'weight', 'speed', 360, 300, 'side', null);
    const a = { x: m.plot.x1 - 60, y: m.plot.y0 + 10 }, b = { x: m.plot.x1, y: m.plot.y0 + 80 };
    const f = boxFilters(m, 'weight', 'speed', a, b);
    expect(f.map((x) => x.col)).toEqual(['weight', 'speed']);
    const whole = boxFilters(m, 'weight', 'speed', a, b, { x: true, y: true });
    for (const x of whole) if (x.kind === 'range') { expect(Number.isInteger(x.min)).toBe(true); expect(Number.isInteger(x.max)).toBe(true); }
    const inBox = m.points.filter((p) => p.x >= a.x + 1 && p.x <= b.x - 1 && p.y >= a.y + 1 && p.y <= b.y - 1).map((p) => p.row).sort((x, y) => x - y);
    const got = new Set(filterRows(t, f));
    for (const r of inBox) expect(got.has(r)).toBe(true);
  });
});

describe('histogram', () => {
  it('counts the league, the shown rows and your players into whole-number bins', () => {
    const shown = filterRows(t, [{ kind: 'set', col: 'pos', values: ['RB'] }]);
    const h = histogram(t, 'speed', shown);
    expect(h.league.reduce((s, v) => s + v, 0)).toBe(t.n);
    expect(h.shown.reduce((s, v) => s + v, 0)).toBe(shown.length);
    expect(h.edges.every(Number.isInteger)).toBe(true);
    expect(h.league.length).toBeLessThanOrEqual(CHARTS.bins + 1);
    const f = binFilter(h, 'speed', 0, true);
    expect(filterRows(t, [f]).length).toBe(h.league[0]);
  });
});

describe('team units', () => {
  it('rates every team\'s units from its starters, free agents left out', () => {
    const u = teamUnits(t);
    expect(u.length).toBe(state.league.teams.length);
    for (const r of u) for (const unit of CHARTS.units) expect(r.units[unit.id]).toBeGreaterThan(0);
    expect(u.some((r) => r.team === 'FA')).toBe(false);
  });
});
