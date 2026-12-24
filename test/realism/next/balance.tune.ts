import { it } from 'vitest';
import { DEFAULT_PLAYS } from '../../../engine/src';
import { batchGame, formatRates, ratesOf } from '../harness';
import { deepMergeAll, measureCell, row, sum, type CellSpec } from './measure';
import { ORDINARY, type Person } from './person';

// A feature set's box score: full AI-v-AI games, then an ordinary scripted person on both sides of the ball.
// `FEATURES=";tk;bc;all" GAMES=40 SNAPS=100 npm run tune -- test/realism/next/balance` (sets split by `;`, '' = none).
const SETS = (process.env['FEATURES'] ?? '').split(';').map((s: string) => s.trim());
const SNAPS = Number(process.env['SNAPS'] ?? 100), GAMES = Number(process.env['GAMES'] ?? 40), SEED = Number(process.env['SEED'] ?? 11);
const level = (process.env['LEVEL'] ?? 'pro') as NonNullable<CellSpec['level']>;
const extra = JSON.parse(process.env['OVER'] ?? '{}');
const plays = (type: 'run' | 'pass'): string[] => DEFAULT_PLAYS.entries.filter((p) => p.type === type).map((p) => p.id);

it('balance: each feature set, AI v AI and a scripted person', { timeout: 7_200_000 }, () => {
  const out: string[] = [];
  const cells = (type: 'run' | 'pass', features: string, who: { person: Person } | { defend: 'chase' | 'switcher' | null }) =>
    sum(plays(type).map((playId, k) => measureCell({ playId, features, extra, level, ...who }, SNAPS, SEED + k * 1000)));
  for (const set of SETS) {
    const name = set || 'none';
    if (GAMES > 0) out.push(formatRates(`AI v AI, features: ${name}`, ratesOf(Array.from({ length: GAMES }, (_, i) => batchGame(1, i, deepMergeAll(set, extra))))));
    if (SNAPS > 0) {
      out.push(row(`${name}: you run`, cells('run', set, { person: ORDINARY })));
      out.push(row(`${name}: you pass`, cells('pass', set, { person: ORDINARY })));
      for (const d of [null, 'chase', 'switcher'] as const) for (const t of ['run', 'pass'] as const) out.push(row(`${name}: they ${t}, you ${d ?? 'hands off'}`, cells(t, set, { defend: d })));
    }
  }
  console.log(out.join('\n'));
});
