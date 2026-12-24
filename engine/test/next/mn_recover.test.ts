import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, distance, resolveConfig, runPlay, step, type CoverageType, type DeepPartial, type GameConfig, type PlaySetup, type PlayState } from '../../src';
import { recoverFactor, ridesHisMan } from '../../src/sim/next/mn_recover';

const SETUP: PlaySetup = { seed: 1, down: 1, distance: 10, yardsToGoal: 60 };
const OTHERS = { press: { enabled: false }, breaks: { enabled: false }, adjust: { enabled: false }, rubs: { enabled: false } };
const cfg = (on: boolean, coverage: CoverageType = 'man', extra: DeepPartial<GameConfig> = {}) =>
  resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, extra, { defense: { coverage }, next: { mn: { enabled: true, ...OTHERS, recover: { enabled: on } } } } as DeepPartial<GameConfig>));
const call = (playId: string) => [{ tick: 0, input: { type: 'callPlay' as const, playId } }, { tick: 0, input: { type: 'snap' as const } }];
/** The slants, the passer holding it, until `ms` after the snap. */
function held(c: ReturnType<typeof cfg>, ms: number, ratings: PlaySetup['ratings'] = {}): PlayState {
  let s = step(createPlay(c, { ...SETUP, ratings }), [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], c);
  while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < ms) s = step(s, [], c);
  return s;
}
const player: DeepPartial<GameConfig> = { qb: { policy: 'player' } };
const gap = (s: PlayState, r: string): number => {
  const d = Object.entries(s.defense.assignments!).find(([, a]) => a.type === 'man' && a.targetId === r)![0];
  return distance(s.disks.find((x) => x.id === d)!.pos, s.disks.find((x) => x.id === r)!.pos);
};

describe('recovery in man', () => {
  it('off, plays are the ones without it; zone calls never change', () => {
    for (const [coverage, on] of [['man', false], ['cover1', false], ['cover3', true], ['zone', true]] as const) for (const playId of ['slants', 'smash', 'power']) for (let seed = 1; seed <= 5; seed++) {
      const plain = resolveConfig(deepMerge(DEFAULT_GAME_CONFIG, { defense: { coverage } } as DeepPartial<GameConfig>));
      const a = runPlay({ config: plain, setup: { ...SETUP, seed }, inputs: call(playId) }), b = runPlay({ config: cfg(on, coverage), setup: { ...SETUP, seed }, inputs: call(playId) });
      expect(b.log.ticks).toEqual(a.log.ticks);
    }
  });
  it('closes on a man who runs on, not on a throw in rhythm', () => {
    const early = (on: boolean) => gap(held(cfg(on, 'man', player), 1300), 'o4'), late = (on: boolean) => gap(held(cfg(on, 'man', player), 3000), 'o4');
    expect(early(true)).toBe(early(false));
    expect(late(true)).toBeLessThan(late(false) - 0.1);
  });
  it('is quicker for a faster man, never past the cap, and only for the man in chase', () => {
    const c = cfg(true, 'man', player);
    const s = held(c, 1800);
    const id = Object.entries(s.defense.assignments!).find(([, a]) => a.type === 'man' && a.targetId === 'o4')![0], d = s.disks.find((x) => x.id === id)!;
    const R = c.next.mn.recover;
    expect(recoverFactor(s, d, c)).toBeCloseTo(R.factor, 9);
    expect(recoverFactor(s, { ...d, ratings: { speed: 80 } }, c)).toBeGreaterThan(R.factor);
    expect(recoverFactor(s, { ...d, ratings: { speed: 100 } }, c)).toBeLessThanOrEqual(R.max);
    expect(recoverFactor(s, { ...d, vel: { x: -d.vel.x, y: -d.vel.y } }, c)).toBe(1);
    for (const o of s.disks.filter((x) => x.side === 'offense')) expect(recoverFactor(s, o, c)).toBe(1);
  });
  it('plays through his man on a deep ball instead of slowing to wait where it lands', () => {
    // The slot's slant thrown late, his man on his hip: the gap when the ball gets there.
    const atCatch = (rideYds: number, seed: number): number | null => {
      const c = resolveConfig(cfg(true, 'man', player), { next: { mn: { recover: { rideYds } } } } as DeepPartial<GameConfig>);
      let s = step(createPlay(c, { ...SETUP, seed }), [{ type: 'callPlay', playId: 'slants' }, { type: 'snap' }], c);
      while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < 2500) s = step(s, [], c);
      s = step(s, [{ type: 'throw', receiverId: 'o4' }], c);
      let last = s;
      while (s.phase === 'live' && s.ball.status === 'inFlight') { last = s; s = step(s, [], c); }
      return last.ball.status === 'inFlight' ? gap(last, 'o4') : null;
    };
    // On average: on some snaps he is close either way.
    const mean = (rideYds: number) => { const g = Array.from({ length: 20 }, (_, i) => atCatch(rideYds, i + 1)).filter((x): x is number => x !== null); return g.reduce((sum, x) => sum + x, 0) / g.length; };
    expect(mean(3)).toBeLessThan(mean(0) - 0.15);
  });
  it('never gives up a ball he can play: three throws on time that an earlier version gave away gain no more than 2 yards over without it', () => {
    const c = (on: boolean) => cfg(on, 'man', player);
    const mean = (on: boolean, playId: string, id: string, ms: number) => {
      let yards = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const k = c(on);
        let s = step(createPlay(k, { ...SETUP, seed: 1000 + seed }), [{ type: 'callPlay', playId }, { type: 'snap' }], k);
        while (s.phase === 'live' && s.timeMs - s.snapTimeMs! < ms) s = step(s, [], k);
        s = step(s, [{ type: 'throw', receiverId: id }], k);
        while (s.phase !== 'resolved') s = step(s, [], k);
        yards += s.result!.yards;
      }
      return yards / 30;
    };
    for (const [playId, id] of [['fourVerticals', 'o3'], ['drive', 'o3'], ['paBoot', 'o1']] as const) expect(mean(true, playId, id, 1400)).toBeLessThan(mean(false, playId, id, 1400) + 2);
  });
  it('rides only his own running man, and only on a ball thrown at him', () => {
    const c = cfg(true, 'man', player), s = step(held(c, 1800), [{ type: 'throw', receiverId: 'o4' }], c);
    const mine = Object.entries(s.defense.assignments!).find(([, a]) => a.type === 'man' && a.targetId === 'o4')!, d = s.disks.find((x) => x.id === mine[0])!;
    expect(ridesHisMan(d, mine[1], s.ball, s, c)).toBe(true);
    expect(ridesHisMan(d, { type: 'man', targetId: 'o1' }, s.ball, s, c)).toBe(false);
    expect(ridesHisMan(d, { type: 'zone', landmark: d.pos }, s.ball, s, c)).toBe(false);
    // Level with him, or nearer the ball, he goes and plays it; a person's man is the person's.
    const o4 = s.disks.find((x) => x.id === 'o4')!;
    const front = { ...d, pos: { x: o4.pos.x + o4.vel.x * 0.1, y: o4.pos.y + o4.vel.y * 0.1 } };
    expect(ridesHisMan(front, mine[1], s.ball, s, c)).toBe(false);
    expect(recoverFactor(s, front, c)).toBe(1);
    const mineNow = { ...s, human: { id: d.id, steer: { x: 0, y: 1 }, jump: null, moveReadyMs: 0 } };
    expect(ridesHisMan(d, mine[1], s.ball, mineNow, c)).toBe(false);
    expect(recoverFactor(mineNow, d, c)).toBe(1);
    const stopped = { ...s, disks: s.disks.map((x) => (x.id === 'o4' ? { ...x, vel: { x: 0, y: 0 } } : x)) };
    expect(ridesHisMan(d, mine[1], s.ball, stopped, c)).toBe(false);
  });
  it('replays bit for bit', () => {
    const go = () => runPlay({ config: cfg(true, 'cover1'), setup: SETUP, inputs: call('smash') });
    expect(go()).toEqual(go());
  });
});
