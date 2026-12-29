/**
 * No block in the back on a kick return (`next.ki.returns.block.noneInTheBack`, on since 2026-12-29): a blocker takes a man
 * only from the runner's side of him, the run game's own rule (`next.ru.stalk.minLeverage`).
 */
import { describe, expect, it } from 'vitest';
import { createPlay, DEFAULT_GAME_CONFIG, resolveConfig, returnKick, returnSetup, startSeries, step, type PlayState, type ReturnSpec } from '../../src';
import { leverageOn } from '../../src/sim/next/ru_second_level';

const BASE = { next: { ki: { enabled: true } } } as const;
const rules = (noneInTheBack: boolean) => ({ next: { ki: { returns: { block: { noneInTheBack } } } } });
const on = resolveConfig(DEFAULT_GAME_CONFIG, BASE);
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const specOf = (kind: 'punt' | 'kickoff', seed: number): ReturnSpec =>
  kind === 'punt' ? { kind, catchYardsToGoal: 55 + (seed % 7) * 6, catchX: 12 + (seed % 11) * 2.8, grossYds: 37 + (seed % 19), seed: seed * 7919 } : returnKick(startSeries(on), on, seed * 7919).spec;

/** Every block of a return: how far its blocker was on the runner's side of the man. */
function blocksOf(spec: ReturnSpec, rule: boolean): { state: PlayState; blocks: { leverage: number }[] } {
  const r = returnSetup(spec, on)!, config = resolveConfig(DEFAULT_GAME_CONFIG, BASE, r.layer, rules(rule));
  const blocks: { leverage: number }[] = [];
  let s = createPlay(config, r.setup);
  while (s.phase === 'live') {
    const seen = s.events.length;
    s = step(s, [], config);
    const at = (id: string) => s.disks.find((d) => d.id === id)!;
    const runner = at(s.yac!.carrierId);
    for (const e of s.events.slice(seen)) if (e.type === 'block') blocks.push({ leverage: leverageOn(at(e.blockerId), at(e.defenderId), runner) });
  }
  return { state: s, blocks };
}

describe.each(['punt', 'kickoff'] as const)('blocks on a %s return', (kind) => {
  const free = SEEDS.map((seed) => blocksOf(specOf(kind, seed), false)), ruled = SEEDS.map((seed) => blocksOf(specOf(kind, seed), true));
  const all = (xs: typeof free) => xs.flatMap((x) => x.blocks), inBack = (xs: typeof free) => all(xs).filter((b) => b.leverage < 0);

  it('without the rule men are blocked in the back; with it nobody is, and there is still blocking', () => {
    expect(inBack(free).length).toBeGreaterThan(5);
    expect(inBack(ruled)).toEqual([]);
    expect(all(ruled).length).toBeGreaterThan(SEEDS.length);
  });

  it('is deterministic', () => {
    for (const seed of SEEDS.slice(0, 5)) expect(blocksOf(specOf(kind, seed), true)).toEqual(ruled[seed - 1]!);
  });
});
