/**
 * Stamina in the engine (`next.wx.stamina`): off, or nobody over the threshold, is the play as it was; on, a tired man
 * is slower and weaker in a block; a fresh one is untouched; the snap's layer replays it bit for bit.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME_CONFIG, createPlay, resolveConfig, step, type DeepPartial, type LayeredConfig, type PlayerInput, type PlayState, type ResolvedConfig } from '../src';
import { DEFAULT_NEXT } from '../src/config/next';
import { diskParams } from '../src/sim/diskParams';
import { engagementDiff } from '../src/sim/trenches';
import { SETUP } from './helpers';

const SPENT = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [[`o${i}`, 1], [`d${i}`, 1]]).flat()) as Record<string, number>;
const layer = (tired: Record<string, number>, enabled = true, on = true): DeepPartial<LayeredConfig> => ({ next: { wx: { enabled, stamina: { on, tired } } } });
const PLAYS = ['insideZone', 'sweep', 'draw', 'slants', 'fourVerticals', 'mesh'];
const SEEDS = [1, 2, 3, 4];

/** One snap to its whistle: the call, the snap, and (on a pass) a throw. */
function play(cfg: ResolvedConfig, playId: string, seed: number): PlayState {
  let s = createPlay(cfg, { ...SETUP, seed, yardsToGoal: 70 });
  s = step(s, [{ type: 'callPlay', playId }], cfg);
  s = step(s, [{ type: 'snap' }], cfg);
  for (let i = 0; s.phase !== 'resolved' && i < 2000; i++) s = step(s, [] as PlayerInput[], cfg);
  return s;
}
const all = (cfg: ResolvedConfig): PlayState[] => PLAYS.flatMap((p) => SEEDS.map((seed) => play(cfg, p, seed)));

describe('stamina in the engine', () => {
  const plain = resolveConfig(DEFAULT_GAME_CONFIG);

  it('is off by default, with nobody tired', () => {
    expect(DEFAULT_NEXT.wx.enabled).toBe(false);
    expect(DEFAULT_NEXT.wx.stamina.tired).toEqual({});
  });

  it('slot off, its own switch off, or nobody over the threshold: every play as before', () => {
    const before = all(plain);
    expect(all(resolveConfig(DEFAULT_GAME_CONFIG, layer(SPENT, false)))).toEqual(before);
    expect(all(resolveConfig(DEFAULT_GAME_CONFIG, layer(SPENT, true, false)))).toEqual(before);
    const fresh = Object.fromEntries(Object.keys(SPENT).map((id) => [id, DEFAULT_NEXT.wx.stamina.effects.from]));
    expect(all(resolveConfig(DEFAULT_GAME_CONFIG, layer(fresh)))).toEqual(before);
  });

  it('a spent man loses speed, acceleration and turn; a man at the threshold and his fresh teammate keep theirs', () => {
    const cfg = resolveConfig(DEFAULT_GAME_CONFIG, layer({ o1: 1, o2: 0.25, o3: 0.625 }));
    const s = createPlay(cfg, SETUP);
    const at = (id: string, c: ResolvedConfig) => diskParams(c, s.disks.find((d) => d.id === id)!);
    const E = DEFAULT_NEXT.wx.stamina.effects;
    expect(at('o1', cfg).maxSpeed).toBeCloseTo(at('o1', plain).maxSpeed * (1 - E.speed), 10);
    expect(at('o1', cfg).accel).toBeCloseTo(at('o1', plain).accel * (1 - E.accel), 10);
    expect(at('o1', cfg).turnRate).toBeCloseTo(at('o1', plain).turnRate * (1 - E.turn), 10);
    // Halfway from the threshold to spent: half the loss.
    expect(at('o3', cfg).maxSpeed).toBeCloseTo(at('o3', plain).maxSpeed * (1 - E.speed / 2), 10);
    for (const id of ['o2', 'o4', 'd1']) expect(at(id, cfg)).toEqual(at(id, plain));
  });

  it('a tired blocker holds less and a tired rusher rushes less', () => {
    const s = createPlay(plain, SETUP);
    const man = (id: string) => s.disks.find((d) => d.id === id)!;
    const even = engagementDiff(man('d0'), [man('o6')], plain);
    const E = DEFAULT_NEXT.wx.stamina.effects;
    expect(engagementDiff(man('d0'), [man('o6')], resolveConfig(DEFAULT_GAME_CONFIG, layer({ o6: 1 })))).toBeCloseTo(even + E.block, 10);
    expect(engagementDiff(man('d0'), [man('o6')], resolveConfig(DEFAULT_GAME_CONFIG, layer({ d0: 1 })))).toBeCloseTo(even - E.block, 10);
    expect(engagementDiff(man('d0'), [man('o6')], resolveConfig(DEFAULT_GAME_CONFIG, layer({})))).toBe(even);
  });

  it('spent men play it differently, and the same layer (also through JSON) plays the same way again', () => {
    const tired = layer(SPENT);
    const a = all(resolveConfig(DEFAULT_GAME_CONFIG, tired));
    expect(a).not.toEqual(all(plain));
    expect(all(resolveConfig(DEFAULT_GAME_CONFIG, tired))).toEqual(a);
    expect(all(resolveConfig(DEFAULT_GAME_CONFIG, JSON.parse(JSON.stringify(tired)) as DeepPartial<LayeredConfig>))).toEqual(a);
  });
});
