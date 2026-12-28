/**
 * The one-on-one drill behind the moves' calibration (move_drill_measure.ts, engine `moves.contact.baseShift`). The
 * method, not the numbers: a try is the same try every time, it is scored once, and the man the drill reads off the
 * league is the league's. `LONG=1 REPORT=1` prints the drill's table for the shipped config (minutes).
 */
import { describe, expect, it } from 'vitest';
import { AI_MOVE_KINDS } from '../../engine/src';
import { DRILL, drill, drillConfig, leagueMen, missRate, TACKLER_MIX, tryOne } from './move_drill_measure';

const LONG = !!process.env.LONG;
const REPORT = !!process.env.REPORT;
const ON = { moves: { contact: { enabled: true } } };

describe('the one-on-one drill', () => {
  const men = leagueMen();

  it('reads the league\'s average back and average tacklers, and its mix of tacklers is whole', () => {
    expect(men.backs.length).toBeGreaterThan(30);
    expect(men.back.role).toBe('RB');
    for (const [role] of TACKLER_MIX) expect(men.tacklers[role]!.role).toBe(role);
    expect(TACKLER_MIX.reduce((a, [, share]) => a + share, 0)).toBeCloseTo(1, 12);
    const lbs = men.backs.map((b) => b.weightLb);
    expect(men.back.weightLb).toBeGreaterThan(Math.min(...lbs));
    expect(men.back.weightLb).toBeLessThan(Math.max(...lbs));
  });

  it('a try is the same try every time, scored once: a miss or a getaway needs the two to have met or not', () => {
    const cfg = drillConfig(ON);
    let met = 0, sent = 0;
    for (let trial = 1; trial <= 24; trial++) {
      for (const kind of [null, 'juke', 'truck'] as const) {
        const a = tryOne(cfg, men.back, men.tacklers.LB!, kind, trial);
        expect(tryOne(cfg, men.back, men.tacklers.LB!, kind, trial)).toEqual(a);
        if (a.miss) expect(a.met).toBe(true);
        if (!a.met) expect(a.away).toBe(true);
        if (kind === null) expect(a.out).toBeNull();
        if (a.out === 'beat') expect(a.miss).toBe(true);
        if (a.met) met++;
        if (a.out) sent++;
      }
    }
    expect(met).toBeGreaterThan(0);
    expect(sent).toBeGreaterThan(0);
    // The tally counts only the tries where the two met.
    const t = drill(cfg, men.back, men.tacklers.LB!, 'juke', 24);
    expect(t.n).toBeLessThanOrEqual(24);
    expect(t.miss).toBeLessThanOrEqual(t.n);
    expect(DRILL.angleDeg).toBeLessThan(90);
  });
});

describe.skipIf(!LONG || !REPORT)('the drill\'s table for the shipped config', () => {
  it('prints it', () => {
    const men = leagueMen();
    const N = Number(process.env.TRIES ?? 400);
    const f = (x: number): string => x.toFixed(3);
    for (const [name, layer] of [['off', {}], ['moves.contact on', ON]] as const) {
      const cfg = drillConfig(layer);
      console.log(`${name}: first try missed / got away, the average back on the league's mix of average tacklers, ${N} tries a position`);
      for (const k of [null, ...AI_MOVE_KINDS]) {
        const m = missRate(cfg, men.back, men.tacklers, k, N);
        console.log(`  ${String(k ?? 'no move').padEnd(9)} ${f(m.miss)} / ${f(m.away)} (sent ${f(m.sent)}, beat ${f(m.beat)})`);
      }
    }
  }, 3_600_000);
});
