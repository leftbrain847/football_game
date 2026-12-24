import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, defenseLayer, resolveConfig, step, type PlayState } from '../src';

const cfgOf = (pickup: boolean) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { next: { ol: { enabled: true, pickup: { enabled: pickup } } } }), defenseLayer({ packageId: 'nickel', coverage: 'zone', blitzers: 0 }));
const PLAYS = ['curlFlat', 'fourVerticals', 'smash', 'drive'];

/** The person steers `id` straight at the passer from the snap (until `untilMs`, then lets go); `awareness` for every blocker. */
function blitz(cfg: ReturnType<typeof cfgOf>, seed: number, id: string | null, untilMs = 1e9, awareness?: number): { s: PlayState; blockedBy: string[]; seenMs: number | null } {
  let s = createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 });
  if (awareness !== undefined) s = { ...s, disks: s.disks.map((d) => (d.side === 'offense' ? { ...d, ratings: { ...d.ratings, awareness } } : d)) };
  s = step(s, [{ type: 'callPlay', playId: PLAYS[seed % PLAYS.length]! }, ...(id ? [{ type: 'controlDefender' as const, defenderId: id }] : []), { type: 'snap' }], cfg);
  const blockedBy: string[] = [];
  let seenMs: number | null = null;
  while (s.phase === 'live') {
    const me = s.disks.find((d) => d.id === id), qb = s.disks.find((d) => d.id === 'o0')!;
    const steer = me && s.ball.status === 'held' ? (s.timeMs < untilMs ? { x: qb.pos.x - me.pos.x, y: qb.pos.y - me.pos.y } : { x: 0, y: 0 }) : null;
    s = step(s, steer ? [{ type: 'defSteer', ...steer }] : [], cfg);
    for (const e of s.events) if (e.type === 'engage' && e.rusherId === id) blockedBy.push(e.blockerId);
    if (seenMs === null && id && s.line?.coming?.[id]?.by) seenMs = s.timeMs;
  }
  return { s, blockedBy, seenMs };
}
const homeRate = (on: boolean, id: string): number => {
  const cfg = cfgOf(on);
  let n = 0;
  for (let seed = 1; seed <= 100; seed++) if (blitz(cfg, seed, id).s.events.some((e) => e.type === 'sack' && e.rusherId === id)) n++;
  return n / 100;
};

describe('blitz pickup (next.ol.pickup)', () => {
  it('a linebacker steered straight at the passer is picked up, where he used to run in free', () => {
    const cfg = cfgOf(true);
    let blocked = 0;
    for (let seed = 1; seed <= 40; seed++) if (blitz(cfg, seed, 'd5').blockedBy.length) blocked++;
    expect(blocked).toBeGreaterThan(32);
    expect(homeRate(true, 'd5')).toBeLessThan(homeRate(false, 'd5') / 2);
  });

  it('nobody has two men, and the man who leaves a double team leaves one behind', () => {
    const cfg = cfgOf(true);
    for (let seed = 1; seed <= 25; seed++) {
      let s = step(createPlay(cfg, { seed, down: 1, distance: 10, yardsToGoal: 60 }), [{ type: 'callPlay', playId: 'fourVerticals' }, { type: 'controlDefender', defenderId: 'd4' }, { type: 'snap' }], cfg);
      while (s.phase === 'live' && s.ball.status === 'held') {
        const me = s.disks.find((d) => d.id === 'd4')!, qb = s.disks.find((d) => d.id === 'o0')!;
        s = step(s, [{ type: 'defSteer', x: qb.pos.x - me.pos.x, y: qb.pos.y - me.pos.y }], cfg);
        const blockers = s.line?.engagements.flatMap((e) => e.blockerIds) ?? [];
        expect(new Set(blockers).size).toBe(blockers.length);
        expect(s.line?.engagements.every((e) => e.blockerIds.length > 0) ?? true).toBe(true);
      }
    }
  });

  it('a man who pulls out is let go, and nobody is called coming on a plain snap', () => {
    const cfg = cfgOf(true);
    for (let seed = 1; seed <= 12; seed++) {
      expect(blitz(cfg, seed, 'd5', 300).blockedBy).toEqual([]);
      expect(blitz(cfg, seed, null).s.line?.coming).toBeUndefined();
    }
  });

  it('a sharper line sees him sooner', () => {
    const cfg = cfgOf(true);
    const seen = (awareness: number) => blitz(cfg, 3, 'd4', 1e9, awareness).seenMs;
    expect(seen(100)!).toBeLessThan(seen(0)!);
  });
});
