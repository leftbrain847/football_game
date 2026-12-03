import { it } from 'vitest';
import { DEFAULT_PLAYS } from '../../engine/src';
import { COUNTER_CALLS, LEAGUE_CONCEPTS, conceptLayer, ratesOfTally, runConcept, type CallKind } from './plays';

// The play × call matrix: every base-book play (runs and passes) and the adaptive league's concepts against every
// defensive call, EPA a snap. `SNAPS=200 npm run tune -- test/realism/matrix` (`PLAYS=a,b`, `CALLS=a,b`, `OVER='{...}'`,
// `OUT=1` to print the rows as JSON on a `ROWS` line, `SHARD=i/n` to split the plays across processes).
it('matrix: every play against every call', { timeout: 7_200_000 }, () => {
  const snaps = Number(process.env.SNAPS ?? 120);
  const overrides = JSON.parse(process.env.OVER ?? '{}');
  const plays = [
    ...DEFAULT_PLAYS.entries.map((p) => ({ id: p.id, layer: {} })),
    ...LEAGUE_CONCEPTS.map((c) => ({ id: c.id, layer: conceptLayer(c) })),
  ].filter((p) => !process.env.PLAYS || process.env.PLAYS.split(',').includes(p.id));
  const [shard, of] = (process.env.SHARD ?? '0/1').split('/').map(Number) as [number, number];
  const calls: CallKind[] = process.env.CALLS ? (process.env.CALLS.split(',') as CallKind[]) : COUNTER_CALLS;
  const rows: { play: string; call: string; epa: number; ypp: number; cmp: number; sack: number }[] = [];
  plays.forEach((p, i) => {
    if (i % of !== shard) return;
    for (const call of calls) {
      const r = ratesOfTally(runConcept(p.id, p.layer, call, snaps, 2, overrides));
      rows.push({ play: p.id, call, epa: r.epa, ypp: r.ypp, cmp: r.cmp, sack: r.sack });
    }
  });
  if (process.env.OUT) console.log(`ROWS ${JSON.stringify(rows)}`);
  const ids = [...new Set(rows.map((r) => r.play))];
  const lines = [`${'play'.padEnd(14)}${calls.map((c) => c.padStart(9)).join('')}`];
  for (const id of ids) lines.push(`${id.padEnd(14)}${calls.map((c) => (rows.find((r) => r.play === id && r.call === c)?.epa ?? NaN).toFixed(2).padStart(9)).join('')}`);
  console.log(lines.join('\n'));
});
