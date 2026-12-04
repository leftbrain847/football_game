/**
 * One field, everywhere: `sport.field` (a sandbox's width, length and end zone) is the field the engine plays on. A
 * carrier who runs for the sideline is ruled out at the field's own sideline, wider or narrower than standard.
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, punt, resolveConfig, startSeries, step, type PlayState } from '../src';

const withWidth = (widthYds: number) => resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { sport: { field: { widthYds } }, yac: { carrier: { control: 'player' } } }));

/** A run, handed off; then the carrier is steered flat for the right sideline with nobody near him. */
function runOut(widthYds: number): PlayState {
  const cfg = withWidth(widthYds);
  let s = step(createPlay(cfg, { seed: 5, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'setRun', runId: 'insideZone', dir: 1 }, { type: 'snap' }], cfg);
  for (let i = 0; i < 80 && !s.yac; i++) s = step(s, [], cfg);
  // Clear the field round him so only the sideline can end it.
  s = { ...s, line: null, disks: s.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: d.pos.x, y: d.pos.y + 60 }, vel: { x: 0, y: 0 }, path: null, block: null } : d)) };
  for (let i = 0; i < 400 && s.phase !== 'resolved'; i++) s = step(s, i === 0 ? [{ type: 'steer', x: 1, y: 0 }] : [], cfg);
  return s;
}

describe('field dimensions are one source of truth (sport.field)', () => {
  for (const width of [40, 53.33, 70]) {
    it(`a carrier running out is ruled out at the sideline of a ${width}-yard-wide field`, () => {
      const s = runOut(width);
      expect(s.result?.reason).toBe('outOfBounds');
      const x = s.disks.find((d) => d.id === s.yac?.carrierId)!.pos.x;
      expect(Math.abs(x - width)).toBeLessThan(1.5);
    });
  }

  it('the throw target is clamped to the same sideline', () => {
    for (const width of [40, 70]) {
      const cfg = withWidth(width);
      let s = step(createPlay(cfg, { seed: 5, down: 1, distance: 10, yardsToGoal: 70 }), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'snap' }], cfg);
      for (let i = 0; i < 14; i++) s = step(s, [], cfg);
      const wr = s.disks.find((d) => d.role === 'WR')!;
      s = step(s, [{ type: 'throwAt', x: width + 30, y: wr.pos.y + 10 }], cfg);
      expect(s.ball.status).toBe('inFlight');
      if (s.ball.status === 'inFlight') expect(s.ball.to.x).toBeLessThanOrEqual(width);
      if (s.ball.status === 'inFlight') expect(s.ball.to.x).toBeGreaterThan(width - 3);
    }
  });

  it('a punt lands on the same field: the receiving team\'s start moves with the field\'s length', () => {
    const at = (lengthYds: number) => {
      const cfg = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { sport: { field: { lengthYds } } }));
      const s = startSeries(cfg);
      return punt({ ...s, drive: { ...s.drive, yardsToGoal: 55 } }, cfg, 11).series.drive.yardsToGoal;
    };
    expect(at(100) - at(70)).toBeCloseTo(30, 6);
  });
});
