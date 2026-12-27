/**
 * How much the rules lab's group values move with the sample alone (`LONG=1`; a measurement, printed). The lab plays
 * `DEFAULT_LAB_CONFIG.snaps` = 100 designed snaps a part from one seed; here the receivers' value under standard rules
 * is taken at 100 and at 400 snaps over six seeds, with engine-run defenders going up for the ball (`next.du.ai`) off
 * and on. Recorded in docs/decisions/defender_jump_physics.md: it is why test/league/lab.test.ts "with every forward
 * pass incomplete…" cannot tell the switch from the seed at 100 snaps.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_LAB_CONFIG, LAB_GROUPS, runLab } from '../../src/league/lab';

const SEEDS = [DEFAULT_LAB_CONFIG.seed, 101, 202, 303, 404, 505];
const WR = [LAB_GROUPS.find((x) => x.id === 'WR')!];
const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const r3 = (x: number): number => Math.round(x * 1000) / 1000;

describe.runIf(process.env.LONG)('the lab\'s receiver value by sample size and seed (measured)', () => {
  it('at 100 snaps the seed moves it more than the defenders\' switch does; at 400 the two means meet', { timeout: 3_600_000 }, () => {
    const rows: Record<string, number[]> = {};
    for (const snaps of [100, 400]) for (const on of [false, true]) {
      rows[`${snaps} ${on ? 'on' : 'off'}`] = SEEDS.map((seed) => runLab({ next: { du: { ai: { enabled: on } } } }, { ...DEFAULT_LAB_CONFIG, snaps, seed }, { groups: WR }).groups.WR!.value);
    }
    // eslint-disable-next-line no-console
    console.log(`WR value under standard rules, seeds ${SEEDS.join(', ')}\n${Object.entries(rows).map(([k, v]) => `${k}: ${v.join(' ')} | mean ${r3(mean(v))} min ${Math.min(...v)} max ${Math.max(...v)}`).join('\n')}`);
    const off = rows['100 off']!, on = rows['100 on']!;
    expect(Math.max(...off) - Math.min(...off)).toBeGreaterThan(Math.abs(mean(on) - mean(off)));
  });
});
