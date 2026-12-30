/**
 * A run steered for the edge from the 2 (docs/decisions/money_goal_line.md): the corner whose job is to turn it in meets
 * it short of the goal line once `next.rf.edge.cornerNearGoal` is on. Off, he waits past the line and man coverage gives
 * the score up nearly every time.
 */
import { describe, expect, it } from 'vitest';
import { applyPlay, createPlay, step, type DeepPartial, type LayeredConfig } from '../../../engine/src';
import { nextPlay, type GameState } from '../../../src/game';
import { NEXT_RF } from '../../../src/game/next/rf';
import { base, situation } from '../difficulty_harness';
import { featureLayers } from '../../realism/next/measure';
import { offenseScript, READER, type Person } from '../../realism/next/person';

const EDGE: Person = { id: 'edge', pass: READER, carry: { kind: 'edge', insideYds: 4 } }, READY = featureLayers('ready');
/** How many of `n` fourth-and-goal tosses from `ytg` score, steered for the nearer sideline and then up it, against man. */
function scores(cornerNearGoal: boolean, ytg: number, n: number): number {
  const on: DeepPartial<LayeredConfig> = { next: { rf: { edge: { cornerNearGoal } } } };
  let td = 0;
  for (let i = 0; i < n; i++) {
    const g0 = situation(i, 9101, 0), g: GameState = { ...g0, series: { ...g0.series, drive: { ...g0.series.drive, down: 4, distance: ytg, yardsToGoal: ytg } } };
    const np = nextPlay(g, base, null, null, [...READY, on], false, { defense: { packageId: 'base43', coverage: 'man', blitzers: 0 } }), script = offenseScript(EDGE);
    let s = step(step(createPlay(np.config, np.setup), [{ type: 'callPlay', playId: 'toss' }], np.config), [{ type: 'snap' }], np.config);
    while (s.phase === 'live') s = step(s, script(s, np.config), np.config);
    if (applyPlay(g.series, s, np.config).last?.outcome === 'touchdown') td++;
  }
  return td;
}

describe('the corner at the goal line', () => {
  it('is on wherever the corner reads the run sooner (that alone opens the goal line)', () => {
    const rf = NEXT_RF.layer.next!.rf!;
    expect(rf.alley!.corners).toBe(true);
    expect(rf.edge!.cornerNearGoal).toBe(true);
  });

  it('turns in a toss to the edge from the 2; off, it scores most of the time', () => {
    const off = scores(false, 2, 40), on = scores(true, 2, 40);
    expect(off).toBeGreaterThan(20);
    expect(on).toBeLessThan(off / 2);
  }, 60_000);
});
