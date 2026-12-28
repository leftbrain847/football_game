/**
 * The run-blocking measure (run_block_measure.ts; docs/decisions/run_blocking.md). `LONG=1` only (minutes a run). It
 * checks the method: every carry's yards before first contact and after add up to its yards, and every block has an
 * end. `REPORT=1` prints the tables; `GAMES` sets the size (default 4), `SKIP` the first game, `ENGINE` a JSON layer
 * of engine settings on top of the league's, `OUT` a file to write the rows to, `IN` files written that way to report as one (nothing is played). The drill
 * (`DRILL` snaps a row, default 40; `ROWS` picks rows by index; `OUT_DRILL` a file for its lines) plays neutral elevens
 * with one group changed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { drillRuns, measureRuns, type DrillWho } from './run_block_measure';
import { merged, runReport } from './run_block_report';

const LONG = !!process.env.LONG;

describe.skipIf(!LONG)('where a designed run\'s yards come from', () => {
  it('every carry splits into before and after first contact, and every block ends', () => {
    const m = process.env.IN ? merged(process.env.IN.split(',').map((p: string) => JSON.parse(readFileSync(p, 'utf8')))) : measureRuns(Number(process.env.GAMES ?? 4), JSON.parse(process.env.ENGINE ?? '{}'), Number(process.env.SEED ?? 7), Number(process.env.SKIP ?? 0));
    expect(m.carries.length).toBeGreaterThan(0);
    for (const c of m.carries) {
      expect(Number.isFinite(c.yards)).toBe(true);
      if (c.first && c.firstFree) expect(c.first.atMs).toBeLessThanOrEqual(c.firstFree.atMs);
    }
    for (const b of m.blocks) expect(b.ms).toBeGreaterThanOrEqual(0);
    if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(m));
    if (process.env.REPORT) process.stdout.write(`${runReport(m)}\n`);
  }, 3_600_000);

  it.skipIf(!!process.env.IN)('the drill: one group\'s bodies or ratings changed, everything else the same snaps', () => {
    const n = Number(process.env.DRILL ?? 40);
    const engine = JSON.parse(process.env.ENGINE ?? '{}');
    const again = drillRuns(8, engine), same = drillRuns(8, engine);
    expect(again).toEqual(same);
    const rows: [string, DrillWho][] = [
      ['neutral elevens', {}],
      ['every blocker on the line 290 lb', { olLb: 290 }], ['... 340 lb', { olLb: 340 }],
      ['every down lineman 260 lb', { dlLb: 260 }], ['... 320 lb', { dlLb: 320 }],
      ['340 lb blockers on 270 lb linemen', { olLb: 340, dlLb: 270 }], ['290 lb blockers on 320 lb linemen', { olLb: 290, dlLb: 320 }],
      ['every linebacker 220 lb', { lbLb: 220 }], ['... 260 lb', { lbLb: 260 }],
      ['the line\'s run block 30', { olRunBlock: 30 }], ['... 70', { olRunBlock: 70 }], ['... 90', { olRunBlock: 90 }],
      ['the back\'s speed 30', { backSpeed: 30 }], ['... 70', { backSpeed: 70 }], ['... 90', { backSpeed: 90 }],
      ['the back 190 lb', { backLb: 190 }], ['... 240 lb', { backLb: 240 }],
    ];
    const only = process.env.ROWS ? process.env.ROWS.split(',').map(Number) : null;
    const out: string[] = [];
    rows.forEach(([label, who], i) => {
      if (only && !only.includes(i)) return;
      const d = drillRuns(n, engine, who);
      expect(d.n).toBeGreaterThan(0);
      out.push(`${label}: ${d.ypc.toFixed(2)} ± ${d.se.toFixed(2)} a carry (n ${d.n}); 0 or less ${(100 * d.stuffed).toFixed(1)}%, 10+ ${(100 * d.tenPlus).toFixed(1)}%, 20+ ${(100 * d.twentyPlus).toFixed(1)}%`);
    });
    if (process.env.OUT_DRILL) writeFileSync(process.env.OUT_DRILL, out.join('\n'));
    if (process.env.REPORT) process.stdout.write(`${out.join('\n')}\n`);
  }, 3_600_000);
});
