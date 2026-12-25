import { expect, it } from 'vitest';
import { createPlay, step, type DeepPartial, type LayeredConfig, type PlayState } from '../../../engine/src';
import { nextPlay } from '../../../src/game';
import { difficultyLayer } from '../../../src/game/difficulty';
import { NEXT_FEATURES } from '../../../src/game/next';
import { DEFAULT_RUN_REALISM_SETTINGS, runRealismLayer } from '../../../src/game/run_realism';
import { base, situation } from '../difficulty_harness';

/** A thumb that sees the whole field and steers to open grass (lane PL found the sweep breaking with one like it). */
function openGrass(s: PlayState): { x: number; y: number } {
  const c = s.disks.find((d) => d.id === s.yac!.carrierId)!;
  let best = Number.NEGATIVE_INFINITY, pick = { x: 0, y: 1 };
  for (let deg = -75; deg <= 75; deg += 7.5) {
    const h = { x: Math.sin((deg * Math.PI) / 180), y: Math.cos((deg * Math.PI) / 180) };
    let score = 3 * h.y;
    for (const t of [0.3, 0.6, 0.9, 1.3]) {
      const x = c.pos.x + h.x * 8 * t, y = c.pos.y + h.y * 8 * t;
      if (x < 1 || x > 52.3) score -= 4;
      for (const d of s.disks) {
        if (d.id === c.id) continue;
        const busy = d.side === 'offense' || d.block !== null || !!s.line?.engagements.some((e) => e.rusherId === d.id);
        const gap = Math.hypot(d.pos.x + d.vel.x * Math.min(t, 0.3) - x, d.pos.y + d.vel.y * Math.min(t, 0.3) - y), need = busy ? 1.2 : 1.2 + 3.5 * t;
        if (gap < need) score -= ((need - gap) * (busy ? 1 : 1.5)) / (0.5 + t);
      }
    }
    if (score > best) (best = score), (pick = h);
  }
  return pick;
}

/** Yards of sweeps to both sides, first and 10, every ready feature on. */
function sweeps(over: DeepPartial<LayeredConfig>, n: number): number[] {
  const layers = [difficultyLayer(base, { run: 'pro', pass: 'pro' }, 'run', 'offense'), runRealismLayer(DEFAULT_RUN_REALISM_SETTINGS), ...NEXT_FEATURES.filter((f) => f.ready).map((f) => f.layer), over];
  return Array.from({ length: n }, (_, i) => {
    const g0 = situation(0, 30000 + (i >> 1), 0), g = { ...g0, series: { ...g0.series, drive: { ...g0.series.drive, down: 1, distance: 10, yardsToGoal: 65 } } };
    const { config, setup } = nextPlay(g, base, null, null, layers);
    let s = step(step(createPlay(config, setup), [{ type: 'setRun', runId: 'sweep', dir: i % 2 ? 1 : -1 }], config), [{ type: 'snap' }], config);
    for (let k = 0; k < 1000 && s.phase === 'live'; k++) s = step(s, s.yac ? [{ type: 'steer', ...openGrass(s) }] : [], config);
    return s.result!.yards;
  });
}

it('with the alley filled, a person who finds open grass gets less from the sweep, and it is still a good run', { timeout: 120_000 }, () => {
  const mean = (y: number[]): number => y.reduce((a, b) => a + b, 0) / y.length;
  const without = mean(sweeps({ next: { rf: { alley: { enabled: false } } } }, 400)), filled = mean(sweeps({}, 400));
  expect(filled).toBeLessThan(without - 0.4);
  expect(filled).toBeGreaterThan(4);
});
