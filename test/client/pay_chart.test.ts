import { describe, expect, it } from 'vitest';
import type { PayYear } from '../../src/league/adjusted/view';
import { payChart, WHAT_PAYS_WORDS } from '../../src/client/league/what_pays';
import { lineChart, type Chart } from '../../src/client/viz/charts';
import type { SvgNode } from '../../src/client/teams/svg';
import { fakePage } from './fake_dom';

const all = (n: SvgNode): SvgNode[] => [n, ...(n.children ?? []).flatMap((c) => (c ? all(c) : []))];
const of = (c: Chart, cls: string): SvgNode[] => all(c.node).filter((n) => String(n.attrs['class'] ?? '').split(' ').includes(cls));
const chart = (values: (number | null)[], error?: (number | null)[]): Chart => lineChart({ seasons: values.map((_, i) => 2030 + i), series: [{ label: 'Speed', slot: 1, values }], fmt: (v) => v.toFixed(2), label: 'x', ...(error ? { error } : {}) }, 360, 170);

describe('a line with its error', () => {
  it('is shaded round every run of seasons, room made for the band; a season alone has none', () => {
    const c = chart([1, 2, null, 4, null, 3, 3], [0.5, 0.5, null, 0.5, null, 9, 0.5]);
    expect(of(c, 'vz-err').map((n) => String(n.attrs['points']).split(' ').length)).toEqual([4, 4]);
    const ys = String(of(c, 'vz-err')[1]!.attrs['points']).split(' ').map((p) => Number(p.split(',')[1]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(170);
    expect(c.hover!.tip(0).rows[0]!.value).toBe('1.00 ±0.50');
    expect(c.hover!.tip(2).rows[0]!.value).toBe('–');
  });

  it('without an error the chart is what it was: no band, plain values', () => {
    const c = chart([1, 2, 3]);
    expect(of(c, 'vz-err')).toEqual([]);
    expect(c.hover!.tip(1).rows[0]!.value).toBe('2.00');
  });
});

describe('a skill’s worth by season', () => {
  const y = (year: number, fresh = false): PayYear => ({ year, points: 0.1, error: 0.05, clear: false, fresh });
  it('one season says so; more are a chart, and new rules are explained only when there were some', async () => {
    const page = fakePage();
    try {
      const text = (h: PayYear[]): string => (payChart(h, 'Speed', 'RB') as unknown as { textContent: string }).textContent;
      expect(text([y(2030)])).toContain(WHAT_PAYS_WORDS.once);
      expect(text([y(2030), y(2031)])).toContain(WHAT_PAYS_WORDS.chart);
      expect(text([y(2030), y(2031)])).not.toContain(WHAT_PAYS_WORDS.changed);
      expect(text([y(2030), y(2031, true)])).toContain(WHAT_PAYS_WORDS.changed);
      await new Promise((r) => setTimeout(r, 0));
    } finally { page.restore(); }
  });
});
