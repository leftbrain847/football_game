import { it } from 'vitest';
import { DEFAULT_PLAYS } from '../../../engine/src';
import { NEXT_FEATURES } from '../../../src/game/next';
import { measureCell, paired, row, sum, type Tally } from './measure';
import { ORDINARY } from './person';

// What each feature adds to all of them: every ready feature on, then each left out in turn, on the same snaps.
// `SIDE=their|your KIND=pass|run SNAPS=60 npm run tune -- test/realism/next/without` (`IDS=ol,cv` to pick, `ONLY=1` adds each one alone).
it('without: all the features, less one at a time', { timeout: 7_200_000 }, () => {
  const env = process.env, snaps = Number(env['SNAPS'] ?? 60), kind = env['KIND'] ?? 'pass', yours = env['SIDE'] === 'your';
  const ready = NEXT_FEATURES.filter((f) => f.ready).map((f) => f.id), ids = env['IDS']?.split(',') ?? ready;
  // Leaving out a feature that isn't on would read as "adds nothing".
  for (const id of ids) if (!ready.includes(id)) throw new Error(`${id} is not ready: ${ready.join(' ')}`);
  const plays = DEFAULT_PLAYS.entries.filter((p) => p.type === kind).map((p) => p.id);
  const run = (features: string): Tally => sum(plays.map((playId, k) => measureCell({ playId, features, ...(yours ? { person: ORDINARY } : { defend: null }) }, snaps, 11 + k * 1000)));
  const all = run(ready.join(',')), none = run('');
  const vs = (a: Tally, b: Tally): string => { const p = paired(a, b); return `${p.diff >= 0 ? '+' : ''}${p.diff.toFixed(3)} ±${p.se.toFixed(3)}`; };
  const out = [`${yours ? 'you' : 'they'} ${kind}, ready: ${ready.join(' ')}`, row('none', none), `${row('all', all)}  vs none ${vs(none, all)}`];
  for (const id of ids) {
    const t = run(ready.filter((x) => x !== id).join(','));
    out.push(`${row(`all but ${id}`, t)}  so ${id} adds ${vs(t, all)}`);
    if (env['ONLY']) { const o = run(id); out.push(`${row(`only ${id}`, o)}  vs none ${vs(none, o)}`); }
  }
  console.log(out.join('\n'));
});
