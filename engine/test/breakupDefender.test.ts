import { describe, expect, it } from 'vitest';
import { endPlay, type PlayState, type SimEvent } from '../src';
import { config, play } from './helpers';

const cfg = config();
const SPOT = { x: 26.5, y: 40 };
const FAR = { x: SPOT.x + 30, y: SPOT.y };

/** The play with every defender 30 yards off the catch spot, except `near`, who stands on it. */
function defendersAt(near: string | null): PlayState {
  const s = play(cfg);
  const disks = s.disks.map((d, i) => {
    if (d.side !== 'defense') return d;
    return { ...d, pos: d.id === near ? { ...SPOT } : { x: FAR.x, y: FAR.y + i } };
  });
  return { ...s, disks };
}

/** As `defendersAt`, but `id` stands at `pos` instead of on the spot. */
function defenderAt(id: string, pos: { x: number; y: number }): PlayState {
  const s = play(cfg);
  const disks = s.disks.map((d, i) => {
    if (d.side !== 'defense') return d;
    return { ...d, pos: d.id === id ? { ...pos } : { x: FAR.x, y: FAR.y + i } };
  });
  return { ...s, disks };
}

const incompleteOf = (events: SimEvent[]) => events.find((e) => e.type === 'incomplete');

describe('incomplete.defenderId: who broke the pass up', () => {
  it('a defender at the catch point gets his id', () => {
    const defender = play(cfg).disks.find((d) => d.side === 'defense')!;
    const out = endPlay(defendersAt(defender.id), 'noContest', 'arrival', cfg, { targetId: 'o1', ballPos: SPOT });
    expect(incompleteOf(out.events)).toMatchObject({ type: 'incomplete', targetId: 'o1', defenderId: defender.id });
  });

  it('nobody within the reach of the catch point: no defenderId', () => {
    const out = endPlay(defendersAt(null), 'noContest', 'arrival', cfg, { targetId: 'o1', ballPos: SPOT });
    const ev = incompleteOf(out.events);
    expect(ev).toMatchObject({ type: 'incomplete', targetId: 'o1' });
    expect(ev && 'defenderId' in ev ? ev.defenderId : undefined).toBeUndefined();
  });

  it('a throwaway never arrives, so no defenderId even with a defender on the spot', () => {
    const defender = play(cfg).disks.find((d) => d.side === 'defense')!;
    const out = endPlay(defendersAt(defender.id), 'noContest', 'throwaway', cfg, { targetId: 'o1', ballPos: SPOT });
    const ev = incompleteOf(out.events);
    expect(ev && 'defenderId' in ev ? ev.defenderId : undefined).toBeUndefined();
  });
});

describe('breakupReachYds: the reach boundary', () => {
  const R = cfg.resolution.breakupReachYds;

  it('a defender exactly at breakupReachYds is picked', () => {
    const defender = play(cfg).disks.find((d) => d.side === 'defense')!;
    const out = endPlay(defenderAt(defender.id, { x: SPOT.x + R, y: SPOT.y }), 'noContest', 'arrival', cfg, { targetId: 'o1', ballPos: SPOT });
    expect(incompleteOf(out.events)).toMatchObject({ type: 'incomplete', defenderId: defender.id });
  });

  it('a defender just beyond breakupReachYds is not picked', () => {
    const defender = play(cfg).disks.find((d) => d.side === 'defense')!;
    const out = endPlay(defenderAt(defender.id, { x: SPOT.x + R + 0.01, y: SPOT.y }), 'noContest', 'arrival', cfg, { targetId: 'o1', ballPos: SPOT });
    const ev = incompleteOf(out.events);
    expect(ev && 'defenderId' in ev ? ev.defenderId : undefined).toBeUndefined();
  });
});
