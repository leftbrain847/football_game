import { it } from 'vitest';
import { DEFAULT_PLAYS } from '../../../engine/src';
import { batchGame, formatRates, ratesOf } from '../harness';
import { deepMergeAll, measureCell, paired, row, sum, type CellSpec, type Tally } from './measure';
import { ORDINARY, type DefendHabit, type Person } from './person';

// A feature set's box score: full AI-v-AI games, then an ordinary scripted person on both sides of the ball.
// `FEATURES=";tk;bc;all" GAMES=40 SNAPS=100 npm run tune -- test/realism/next/balance` (sets split by `;`, '' = none).
const SETS = (process.env['FEATURES'] ?? '').split(';').map((s: string) => s.trim());
const SNAPS = Number(process.env['SNAPS'] ?? 100), GAMES = Number(process.env['GAMES'] ?? 40), SEED = Number(process.env['SEED'] ?? 11);
const level = (process.env['LEVEL'] ?? 'pro') as NonNullable<CellSpec['level']>;
const extra = JSON.parse(process.env['OVER'] ?? '{}');
// `RUSH=1` adds the rush-move mashers, `CATCH=1` the passers who always say the same catch.
const DEFENDS: (DefendHabit | null)[] = [null, 'stick', 'human', 'chase', 'switcher', ...(process.env['RUSH'] ? (['button', 'swim', 'rip', 'bull', 'spin'] as const) : [])];
const CATCHES = process.env['CATCH'] ? (['high', 'secure', 'run'] as const) : [];
const plays = (type: 'run' | 'pass'): string[] => DEFAULT_PLAYS.entries.filter((p) => p.type === type).map((p) => p.id);

it('balance: each feature set, AI v AI and a scripted person', { timeout: 7_200_000 }, () => {
  const out: string[] = [];
  const cells = (type: 'run' | 'pass', features: string, who: { person: Person } | { defend: DefendHabit | null }) =>
    sum(plays(type).map((playId, k) => measureCell({ playId, features, extra, level, ...who }, SNAPS, SEED + k * 1000)));
  // Each row after `none` (when it is one of the sets) also says what the features did on those same snaps.
  const base = new Map<string, Tally>();
  const report = (set: string, label: string, t: Tally): void => {
    if (!set) base.set(label, t);
    const b = base.get(label), p = set && b ? paired(b, t) : null;
    out.push(`${row(`${set || 'none'}: ${label}`, t)}${p ? `  vs none ${p.diff >= 0 ? '+' : ''}${p.diff.toFixed(3)} ±${p.se.toFixed(3)}` : ''}`);
  };
  for (const set of SETS) {
    if (GAMES > 0) out.push(formatRates(`AI v AI, features: ${set || 'none'}`, ratesOf(Array.from({ length: GAMES }, (_, i) => batchGame(1, i, deepMergeAll(set, extra))))));
    if (SNAPS === 0) continue;
    report(set, 'you run', cells('run', set, { person: ORDINARY }));
    report(set, 'you pass', cells('pass', set, { person: ORDINARY }));
    for (const call of CATCHES) report(set, `you pass, always ${call}`, cells('pass', set, { person: { ...ORDINARY, catchCall: call } }));
    for (const d of DEFENDS) for (const t of ['run', 'pass'] as const) report(set, `they ${t}, you ${d ?? 'hands off'}`, cells(t, set, { defend: d }));
  }
  console.log(out.join('\n'));
});
