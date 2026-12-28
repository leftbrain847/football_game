/**
 * The harness that measures the carrier's expected-points table (move_ev_measure.ts). `LONG=1` only (minutes a run):
 * it checks the method, not the numbers: fitted with no shrinking, every cell's row gives back the cell's measured
 * value at the average; the three outcomes are shares; a carrier who had not recovered is one the chooser never
 * moved. `REPORT=1` prints the table to write into `moves.ai.ev.value` and how the shipped table did on these games.
 * `GAMES` sets the size (default 8; the shipped table used 120).
 */
import { describe, expect, it } from 'vitest';
import { AI_MOVE_KINDS, DEFAULT_GAME_CONFIG, EV_CELLS } from '../../engine/src';
import { calibration, fitAlone, fitTable, forkDecisions } from './move_ev_measure';

const LONG = !!process.env.LONG;
const REPORT = !!process.env.REPORT;
const GAMES = Number(process.env.GAMES ?? 8);

describe.skipIf(!LONG)('measuring what a carrier\'s move is worth, by forking league games', () => {
  it('every cell\'s row gives back its measured value, and the chooser never planned a move he could not send', () => {
    const E = DEFAULT_GAME_CONFIG.moves.ai.ev;
    const rows = forkDecisions(GAMES);
    expect(rows.length).toBeGreaterThan(0);
    const alone = fitAlone(rows);
    for (const k of AI_MOVE_KINDS) {
      expect(alone.kinds[k].cells.length).toBe(EV_CELLS);
      for (const v of [alone.kinds[k], ...alone.kinds[k].cells]) {
        if (!v.n) continue;
        const beat = v.beats / v.n;
        expect(v.sent).toBeGreaterThanOrEqual(beat - 1e-12);
        expect(v.sent).toBeLessThanOrEqual(1);
        expect(beat * v.gain - (v.sent - beat) * v.held).toBeCloseTo(v.net, 9);
      }
      // The cells are the kind's decisions, each once.
      expect(alone.kinds[k].cells.reduce((a, c) => a + c.n, 0)).toBe(alone.kinds[k].n);
    }
    for (const r of rows) if (!r.ready) expect(r.pick).toBe(0);
    if (REPORT) {
      const fit = fitTable(rows);
      const f2 = (x: number): string => x.toFixed(2), f3 = (x: number): string => x.toFixed(3);
      console.log(`${GAMES} games, ${fit.decisions} decisions, ${fit.ready} recovered; brokeAnyway ${f2(fit.brokeAnyway)}, brokeHeld ${f2(fit.brokeHeld)}; picks ${JSON.stringify(rows.reduce<Record<number, number>>((o, r) => ((o[r.pick] = (o[r.pick] ?? 0) + 1), o), {}))}`);
      for (const k of AI_MOVE_KINDS) {
        const v = fit.kinds[k];
        console.log(`${k}: whole value ${f3(v.net)} ± ${f3(v.se)} (sent ${f2(v.sent)}, hit ${f2(v.hit)}, gain ${f2(v.gain)}, held ${f2(v.held)}); not recovered ${f3(v.netBusy)} ± ${f3(v.seBusy)}`);
        v.cells.forEach((c, i) => console.log(`  ${i}: { sent: ${f2(c.sent)}, hit: ${f2(c.hit)}, gain: ${f2(c.gain)}, held: ${f2(c.held)} },  // n ${c.n}, beats ${c.beats}, whole ${f3(c.net)} ± ${f3(c.se)}`));
      }
      const c = calibration(rows, E.value);
      console.log(`the shipped table on these games: predicted ${f3(c.predicted)} a decision, measured ${f3(c.measured)} ± ${f3(c.se)}; no move on ${f2(c.none)} of decisions; picks ${JSON.stringify(c.picks)}`);
    }
  }, 3_600_000);
});
