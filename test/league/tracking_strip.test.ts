import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, resolveConfig, type PlayState, type SimEvent, type Stone } from '../../engine/src';
import { TCOL, Tracker } from '../../src/league/nfldata/tracking';

describe('forced fumbles in the tracking row', () => {
  const cfg = resolveConfig(DEFAULT_GAME_CONFIG);
  const s0 = createPlay(cfg, { seed: 1, down: 1, distance: 10, yardsToGoal: 60 });
  const qb = s0.disks.find((d) => d.role === 'QB')!, [near, sacker] = s0.disks.filter((d) => d.side === 'defense');
  const at = (d: Stone): Stone => (d.id === near!.id ? { ...d, pos: { x: qb.pos.x + 0.3, y: qb.pos.y } } : d.id === sacker!.id ? { ...d, pos: { x: qb.pos.x, y: qb.pos.y + 1 } } : d);
  const forced = (events: SimEvent[]): string => {
    const t = new Tracker(), s: PlayState = { ...s0, phase: 'resolved', disks: s0.disks.map(at), events };
    t.see(s);
    return s0.disks[t.row({ incomplete: false, interceptedBy: null })[TCOL.ffBy]!]?.id ?? 'none';
  };
  const fumble: SimEvent = { type: 'fumble', carrierId: qb.id, recoveredById: sacker!.id, timeMs: 1 };
  it('on a sack, the man who made it; otherwise the nearest man, as before', () => {
    expect(forced([fumble, { type: 'sack', rusherId: sacker!.id, qbId: qb.id, timeMs: 1, yards: -6 }])).toBe(sacker!.id);
    expect(forced([fumble])).toBe(near!.id);
  });
});
