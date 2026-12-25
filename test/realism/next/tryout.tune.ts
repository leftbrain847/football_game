import { it } from 'vitest';
import type { MoveKind } from '../../../engine/src';
import { measureCell, paired, row } from './measure';
import { ORDINARY, type DefendHabit, type Person } from './person';

// One habit against several configs, snap by snap: `TRY='{"wider":{"defense":{"ballBreak":{"underneathRangeYds":16}}}}'`
// `PLAY=slants SLOT=H MS=2500 SNAPS=200 FEATURES=cv npm run tune -- test/realism/next/tryout`. `PLAY=insideZone CARRY=juke MASH=1` runs it, mashing the juke; `DEFEND=human` plays their ball; `CALL=man BLITZ=2` fixes the defense.
it('tryout: a habit against configs', { timeout: 7_200_000 }, () => {
  const env = process.env, snaps = Number(env['SNAPS'] ?? 200), seed = Number(env['SEED'] ?? 5101), features = env['FEATURES'] ?? '';
  const person: Person = env['SLOT'] ? { id: 'rote', pass: { kind: 'rote', slot: env['SLOT'] as 'H', atMs: Number(env['MS'] ?? 2500) }, carry: { kind: 'thumb' } } : env['CARRY'] ? { ...ORDINARY, carry: { kind: 'move', move: env['CARRY'] as MoveKind, timed: !env['MASH'] } } : ORDINARY;
  const tries = Object.entries({ '': {}, ...JSON.parse(env['TRY'] ?? '{}') }) as [string, object][];
  const out: string[] = [];
  for (const playId of (env['PLAY'] ?? 'slants').split(',')) {
    const spec = { playId, ...(env['DEFEND'] ? { defend: env['DEFEND'] as DefendHabit } : { person }), features, ...(env['CALL'] ? { coverage: env['CALL'] as 'zone', blitzers: Number(env['BLITZ'] ?? 0) } : {}) };
    const base = measureCell(spec, snaps, seed, 10_000);
    for (const [name, extra] of tries) {
      const t = name ? measureCell({ ...spec, extra }, snaps, seed, 10_000) : base, p = paired(base, t);
      out.push(`${row(`${playId} ${name || 'as it is'}`, t)}${name ? `  change ${p.diff.toFixed(3)} ±${p.se.toFixed(3)}` : ''}`);
    }
  }
  console.log(out.join('\n'));
});
