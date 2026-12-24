import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, deepMerge, distance, resolveConfig, runPlay, step, type CoverageType, type DeepPartial, type GameConfig, type PlaySetup, type PlayState } from '../../src';
import { recoverFactor } from '../../src/sim/next/mn_recover';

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
  it('replays bit for bit', () => {
    const go = () => runPlay({ config: cfg(true, 'cover1'), setup: SETUP, inputs: call('smash') });
    expect(go()).toEqual(go());
  });
});
