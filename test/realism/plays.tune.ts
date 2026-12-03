import { it } from 'vitest';
import { DEFAULT_PLAYS } from '../../engine/src';
import { COUNTER_CALLS, LEAGUE_CONCEPTS, addTally, conceptLayer, emptyTally, ratesOfTally, runConcept, type CallKind, type PlayTally } from './plays';

// The pass concepts against the coordinator's calls and every counter-call: `SNAPS=300 npm run tune -- test/realism/plays`.
// `PLAYS=herons,toledo,mesh` to pick, `COUNTERS=0` to skip the counter-calls, `OVER='{...}'` to try a config.
it('plays: concepts against default and counter calls', { timeout: 7_200_000 }, () => {
  const snaps = Number(process.env.SNAPS ?? 200);
  const overrides = JSON.parse(process.env.OVER ?? '{}');
  const counters = process.env.COUNTERS !== '0';
  const concepts = [
    ...LEAGUE_CONCEPTS.map((c) => ({ id: c.id, layer: conceptLayer(c) })),
    ...DEFAULT_PLAYS.entries.filter((p) => p.type === 'pass').map((p) => ({ id: p.id, layer: {} })),
  ];
  const pick = process.env.PLAYS?.split(',');
  const f = (x: number, d = 1): string => x.toFixed(d).padStart(6);
  const row = (label: string, t: PlayTally): string => {
    const r = ratesOfTally(t);
    return `${label.padEnd(16)} ${String(r.n).padStart(5)} ${f(r.ypp, 2)} ${f(r.cmp)} ${f(r.sack)} ${f(r.away)} ${f(r.int)} ${f(r.epa, 3)}`;
  };
  const lines = [`${'play / call'.padEnd(16)}     n  y/pl   cmp%  sack%  away%   int%    EPA`];
  let all = emptyTally();
  for (const c of concepts) {
    if (pick && !pick.includes(c.id)) continue;
    const d = runConcept(c.id, c.layer, 'default', snaps, 1, overrides);
    all = addTally(all, d);
    lines.push(row(c.id, d));
    if (!counters) continue;
    let best: { call: CallKind; t: PlayTally } | null = null;
    for (const call of COUNTER_CALLS) {
      const t = runConcept(c.id, c.layer, call, snaps, 2, overrides);
      lines.push(row(`  ${call}`, t));
      if (!best || t.epa < best.t.epa) best = { call, t };
    }
    if (best) lines.push(row(`  best: ${best.call}`, best.t));
  }
  lines.push(row('all (default)', all));
  console.log(lines.join('\n'));
});
