/**
 * Where completions go with engine-run defenders playing the ball (docs/decisions/defender_completions.md):
 * `LONG=1 npx vitest run test/league/du_catch_measure.test.ts` (`GAMES`, `SEED`, `DRAWS` change the batch, `ON=1`
 * plays the film with the switch on). Without `LONG`, one short game: the forks are what they say they are.
 */
import { describe, expect, it, vi } from 'vitest';
import { measure, SWITCH_ON, VARIANTS, type Throw } from './du_catch_measure';

vi.setConfig({ testTimeout: 3_600_000 });
const mean = <T,>(xs: readonly T[], f: (x: T) => number): number => xs.reduce((n, x) => n + f(x), 0) / Math.max(1, xs.length);
const pct = (x: number): string => (100 * x).toFixed(1);

it('every thrown ball is forked three ways and each way ends as a share of the same draws', () => {
  const { throws, choices } = measure(1, 1000, 2, { clock: { quarterSeconds: 120 } });
  expect(throws.length).toBeGreaterThan(0);
  for (const t of throws) for (const v of VARIANTS) expect(t.ends[v].catch + t.ends[v].int).toBeLessThanOrEqual(1);
  // Nobody ever goes up unless a man chose: a throw no defender comes near ends the same way off and on.
  for (const t of throws.filter((x) => x.nearYds > 8)) expect(t.ends.on).toEqual(t.ends.off);
  for (const c of choices) expect(c.paid.every(Number.isFinite)).toBe(true);
});

describe.runIf(process.env.LONG)('measured', () => {
  it('prints catches and picks by how near a defender was, and what each way of playing the ball paid', () => {
    const { throws, choices } = measure(Number(process.env.GAMES ?? 32), Number(process.env.SEED ?? 1000), Number(process.env.DRAWS ?? 12), process.env.ON ? SWITCH_ON : {});
    const lost = mean(throws, (t) => t.ends.off.catch - t.ends.on.catch) * throws.length;
    const row = (name: string, ts: readonly Throw[]): string => {
      const saw = ts.filter((t) => t.saw);
      return `${name}: ${ts.length} throws; caught ${VARIANTS.map((v) => `${v} ${pct(mean(ts, (t) => t.ends[v].catch))}`).join(', ')}; picked off ${pct(mean(ts, (t) => t.ends.off.int))}, on ${pct(mean(ts, (t) => t.ends.on.int))}; the passer saw off ${pct(mean(saw, (t) => t.saw!.off.pCatch))}, on ${pct(mean(saw, (t) => t.saw!.on.pCatch))}; ${pct((mean(ts, (t) => t.ends.off.catch - t.ends.on.catch) * ts.length) / lost)}% of what is lost`;
    };
    const edges = [0, 1, 2, 3, 4, Infinity];
    console.log([row('all', throws), ...edges.slice(1).map((hi, i) => row(`nearest defender ${edges[i]} to ${hi} yd`, throws.filter((t) => t.nearYds >= edges[i]! && t.nearYds < hi))), row('hurried', throws.filter((t) => t.pressured)), row('not hurried', throws.filter((t) => !t.pressured))].join('\n'));
    const f2 = (x: number): string => x.toFixed(2);
    for (const [i, how] of ['play', 'pick', 'swat'].entries()) {
      const cs = choices.filter((c) => c.how === i);
      const over = (k: 'thought' | 'paid', j: number): string => f2(mean(cs, (c) => c[k][j]! - c[k][0]!));
      console.log(`chose ${how}: ${cs.length}; a pick over standing: thought ${over('thought', 1)}, paid ${over('paid', 1)}; a swat over standing: thought ${over('thought', 2)}, paid ${over('paid', 2)}`);
    }
  });
});
