import { describe, expect, it } from 'vitest';
import { contestOdds, resolveContest, type Contestant } from '../src';
import { config, play } from './helpers';

const cfg = config();
const c = (id: string, side: 'offense' | 'defense', dist: number, attr = 0.5, closing = 0): Contestant => ({
  id,
  side,
  dist,
  closingSpeed: closing,
  contestAttribute: attr,
  catchRadiusYds: 1.5,
});

describe('contest resolution', () => {
  it('scores closer, faster-closing, better-handed disks higher', () => {
    const { scores } = contestOdds([c('a', 'offense', 0.2), c('b', 'offense', 1.2), c('d', 'defense', 0.2, 0.5, 5), c('e', 'defense', 0.2, 0.9)], cfg);
    expect(scores[0]).toBeGreaterThan(scores[1]!);
    expect(scores[2]).toBeGreaterThan(scores[0]!);
    expect(scores[3]).toBeGreaterThan(scores[0]!);
  });

  it('probabilities form a softmax that sharpens as temperature drops', () => {
    const odds = (t: number) => contestOdds([c('a', 'offense', 0.1, 0.8), c('d', 'defense', 1, 0.4)], config({ resolution: { temperature: t } }));
    expect(odds(0.5).probabilities.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(odds(0.1).probabilities[0]).toBeGreaterThan(odds(1).probabilities[0]!);
  });

  it('near-equal scores on opposite sides are tipped', () => {
    expect(contestOdds([c('a', 'offense', 0.5), c('d', 'defense', 0.5)], cfg).tipped).toBe(true);
    expect(contestOdds([c('a', 'offense', 0.5), c('b', 'offense', 0.5)], cfg).tipped).toBe(false);
  });

  it('nearest: whoever is closest to the ball catches it, whatever his hands', () => {
    const c = config();
    const s = play(c);
    const o1 = s.disks.find((d) => d.id === 'o1')!;
    const spot = { x: o1.pos.x, y: o1.pos.y };
    const placed = { ...s, disks: s.disks.map((d) => (d.side === 'defense' ? { ...d, pos: { x: spot.x + 2, y: spot.y } } : d)) };
    expect(resolveContest(placed, { x: spot.x + 0.5, y: spot.y }, c, 'o0')).toMatchObject({ kind: 'receiverWins', winnerId: 'o1' });
    expect(resolveContest(placed, { x: spot.x + 1.6, y: spot.y }, c, 'o0')).toMatchObject({ kind: 'defenderWins' });
  });

  it('contest rule: no disk in radius is incomplete; a lone receiver catches; the draw uses the seeded RNG', () => {
    const cfg = config({ resolution: { winner: 'contest' } });
    const s = play(cfg);
    const far = { x: 1, y: 1 };
    expect(resolveContest(s, far, cfg, 'o0')).toEqual({ kind: 'noContest', winnerId: null, odds: null, rng: s.rng });
    const o1 = s.disks.find((d) => d.id === 'o1')!;
    const r = resolveContest(s, o1.pos, cfg, 'o0');
    expect(r).toMatchObject({ kind: 'receiverWins', winnerId: 'o1', odds: 1 });
    expect(r.rng).not.toBe(s.rng);
    expect(resolveContest(s, o1.pos, cfg, 'o0')).toEqual(r);
  });
});
