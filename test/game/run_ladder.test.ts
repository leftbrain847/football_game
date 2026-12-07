// J (2026-12-06): "running is still really hard in game mode. Tackles may initiate from too far away? Honestly the whole
// game is hard and maybe just needs an easier level and everything current gets upped one name". Your run snaps on
// the game screen's path (YOU_PLAY plus the screen's difficulty layer), the carrier driven by a simple thumb.
import { describe, expect, it } from 'vitest';
import { DEFAULT_DIFFICULTY, type DifficultyId } from '../../src/game/difficulty';
import { base } from './difficulty_harness';
import { pct, runLadder } from './run_ladder_harness';
import { DEFAULT_RUN_REALISM_SETTINGS, runRealismLayer } from '../../src/game/run_realism';

const LEVELS: DifficultyId[] = DEFAULT_DIFFICULTY.levels.map((l) => l.id);
const N = 300, SEED = 7, SLOW = 180_000;

describe('the Running game ladder, a person carrying', () => {
  const runs = LEVELS.map((l) => runLadder({ run: l, pass: 'pro' }, N, SEED, true));
  if (process.env['LADDER_REPORT']) runs.forEach((r, i) => console.log(`${LEVELS[i]}: ${r.ypc.toFixed(2)} yd a carry, tackled from ${pct(r.tackles, 0.5).toFixed(2)} yd (p50)`));

  it('yards a carry fall level by level', () => {
    for (let i = 1; i < runs.length; i++) expect(runs[i]!.ypc).toBeLessThan(runs[i - 1]!.ypc);
  }, SLOW);

  it('the new Rookie is clearly easier than Pro (the old Rookie): at least 2 yards a carry more', () => {
    expect(runs[0]!.ypc - runs[1]!.ypc).toBeGreaterThan(2);
  }, SLOW);

  it('on Rookie tackles start closer: the arm cut shows in the distance at the tackle', () => {
    // Never further than both bodies plus the arm, plus a dive's extra reach for the few that dive (a tick's slack).
    const arm = base.body.collision.armYds + base.yac.tackleStyle.dive.reachYds;
    for (const [i, r] of runs.entries()) {
      const cut = DEFAULT_DIFFICULTY.reach.run[LEVELS[i]!];
      r.tackles.forEach((t, k) => expect(t).toBeLessThanOrEqual(r.contact[k]! + arm - cut + 0.05));
    }
    expect(pct(runs[0]!.tackles, 0.5)).toBeLessThan(pct(runs[2]!.tackles, 0.5) - 0.1);
  }, SLOW);
});

describe('tackle distance: a person\'s carrier is tackled from the same reach as an engine-run one', () => {
  // The angle rule (yac.tackleAngle, scope 'person') changes a person's carrier's reach on purpose; this holds the rest
  // of the path equal, so it runs with the rule off.
  it('center to center at the tackle, All-Pro, the angle rule off: the same within 0.1 yd at p50 and p90', () => {
    const person = runLadder({ run: 'allPro', pass: 'allPro' }, 200, 3, true, DEFAULT_DIFFICULTY, false);
    const engine = runLadder({ run: 'allPro', pass: 'allPro' }, 200, 3, false, DEFAULT_DIFFICULTY, false);
    expect(person.tackles.length).toBeGreaterThan(150);
    expect(engine.tackles.length).toBeGreaterThan(150);
    for (const p of [0.5, 0.9]) expect(Math.abs(pct(person.tackles, p) - pct(engine.tackles, p))).toBeLessThan(0.1);
  }, SLOW);
});

describe('the Running game ladder with run realism at 1× (the game screen\'s default sliders)', () => {
  // J (2026-12-06): runs gained far too much once tackles read the angle (#193: All-Pro 13.7 yd a carry); the five
  // realism knobs (src/game/run_realism.ts) at 1× bring it back with defense, not by weakening the angle rule.
  const runs = LEVELS.map((l) => runLadder({ run: l, pass: 'pro' }, N, SEED, true, DEFAULT_DIFFICULTY, true, [runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS)]));
  if (process.env['LADDER_REPORT']) runs.forEach((r, i) => console.log(`realism 1×, ${LEVELS[i]}: ${r.ypc.toFixed(2)} yd a carry`));

  it('yards a carry fall level by level, Rookie still 2+ over Pro', () => {
    for (let i = 1; i < runs.length; i++) expect(runs[i]!.ypc).toBeLessThan(runs[i - 1]!.ypc);
    expect(runs[0]!.ypc - runs[1]!.ypc).toBeGreaterThan(2);
  }, SLOW);

  it('All-Pro about 6–7 yards a carry (5–8)', () => {
    const allPro = runs[LEVELS.indexOf('allPro')]!.ypc;
    expect(allPro).toBeGreaterThan(5);
    expect(allPro).toBeLessThan(8);
  }, SLOW);
});
