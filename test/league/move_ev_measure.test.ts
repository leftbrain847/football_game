/**
 * The harness that measures the carrier's expected-points table (move_ev_measure.ts). `LONG=1` only (minutes a run):
 * it checks the method, not the numbers: the fitted table gives back each kind's measured value at the average, the
 * three outcomes are shares, and a carrier who had not recovered is one the chooser never moved. `REPORT=1` prints the
 * table to write into `moves.ai.ev.value` and how the shipped table did on these games. `GAMES` sets the size
 * (default 8; the shipped table used 40 or more).
 */
import { describe, expect, it } from 'vitest';
import { AI_MOVE_KINDS, DEFAULT_GAME_CONFIG } from '../../engine/src';
import { calibration, fitTable, forkDecisions } from './move_ev_measure';

const LONG = !!process.env.LONG;
const REPORT = !!process.env.REPORT;
const GAMES = Number(process.env.GAMES ?? 8);

describe.skipIf(!LONG)('measuring what a carrier\'s move is worth, by forking league games', () => {
  it('the fitted table gives back each kind\'s measured value, and the chooser never planned a move he could not send', () => {
    const E = DEFAULT_GAME_CONFIG.moves.ai.ev;
    const rows = forkDecisions(GAMES);
    const fit = fitTable(rows, E.openYds);
    expect(rows.length).toBeGreaterThan(0);
    const ready = rows.filter((r) => r.ready);
    for (const k of AI_MOVE_KINDS) {
      const v = fit.kinds[k];
      expect(v.sent).toBeGreaterThanOrEqual(v.beat);
      expect(v.sent).toBeLessThanOrEqual(1);
      const open = ready.filter((r) => r.kinds[k].out === 'beat' && r.room >= E.openYds).length / ready.length;
      expect((v.beat - open) * v.gain + open * v.gainOpen - (v.sent - v.beat) * v.held).toBeCloseTo(v.net, 9);
    }
    for (const r of rows) if (!r.ready) expect(r.pick).toBe(0);
    if (REPORT) {
      const f2 = (x: number): string => x.toFixed(2), f3 = (x: number): string => x.toFixed(3);
      console.log(`${GAMES} games, ${fit.decisions} decisions, ${fit.ready} recovered; brokeAnyway ${f2(fit.brokeAnyway)}, brokeHeld ${f2(fit.brokeHeld)}; picks ${JSON.stringify(rows.reduce<Record<number, number>>((o, r) => ((o[r.pick] = (o[r.pick] ?? 0) + 1), o), {}))}`);
      for (const k of AI_MOVE_KINDS) {
        const v = fit.kinds[k];
        console.log(`${k}: { sent: ${f2(v.sent)}, hit: ${f2(v.hit)}, gain: ${f2(v.gain)}, gainOpen: ${f2(v.gainOpen)}, held: ${f2(v.held)} }  whole value ${f3(v.net)} ± ${f3(v.se)}, beats ${f3(v.beat)}; not recovered ${f3(v.netBusy)} ± ${f3(v.seBusy)}`);
      }
      const c = calibration(rows, E.value, E.openYds);
      console.log(`the shipped table on these games: predicted ${f3(c.predicted)} a decision, measured ${f3(c.measured)} ± ${f3(c.se)}; no move on ${f2(c.none)} of decisions`);
    }
  }, 3_600_000);
});
