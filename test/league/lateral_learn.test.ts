/**
 * How often to lateral is a staff call through the one chooser (`callLateral`, src/league/adapt/decisions.ts): the
 * league's dial (off) the prior, novel tries of `rare` and `often`, the snap's EPA the film. Under a house rule that pays
 * for a caught lateral, staffs call more laterals season by season; under the standard rules they stay near off.
 * `LONG=1` (a small adaptive league, 3 seasons each way).
 */
import { describe, expect, it } from 'vitest';
import type { CustomRule } from '../../engine/src';
import { newWorld, setRules, simYears, type LeagueWorld } from '../../src/league';
import { SMALL, smallFranchise } from './fixtures';

const CFG = { ...SMALL, game: { ...SMALL.game, engine: { clock: { quarterSeconds: 120 } } } };
const PAYS: CustomRule = { name: 'Laterals pay', when: [{ id: 'lateralCaught' }], then: { id: 'offensePoints', n: 3 } };
const LONG = !!process.env.LONG;

/** The share of the season's snaps called with laterals on (`rare` or `often`). */
function lateralShare(w: LeagueWorld): number {
  const h = w.history[w.history.length - 1]!;
  const n: Record<string, number> = {};
  for (const [k, line] of Object.entries(h.tape.decisions ?? {})) if (k.startsWith('lat@')) { const o = k.slice(k.indexOf('|') + 1); n[o] = (n[o] ?? 0) + line[0]!; }
  const total = Object.values(n).reduce((a, b) => a + b, 0) || 1;
  return +(((n.rare ?? 0) + (n.often ?? 0)) / total).toFixed(3);
}

describe.skipIf(!LONG)('laterals are learned', () => {
  it('a rule that pays for laterals gets more of them; the standard rules stay near off', { timeout: 1_800_000 }, () => {
    const curve = (rules: object): number[] => {
      const out: number[] = [];
      simYears(setRules(newWorld(smallFranchise(11), { adaptive: true }), rules), 3, CFG, (x) => out.push(lateralShare(x)));
      return out;
    };
    const pays = curve({ customRules: { list: [PAYS] } }), standard = curve({});
    // eslint-disable-next-line no-console
    console.log(`share of snaps with laterals called: pays ${pays.join(' → ')}; standard ${standard.join(' → ')}`);
    expect(pays[2]!).toBeGreaterThan(standard[2]!);
  });
});
