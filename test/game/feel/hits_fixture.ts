import { createPlay, DEFAULT_GAME_CONFIG, deepMerge, step, type PlayState } from '../../../engine/src';
import { newGame, nextPlay } from '../../../src/game';

/** Every state of one seeded snap the AI plays out, in order. */
export function snapStates(seed: number, playId: string): PlayState[] {
  const base = deepMerge(DEFAULT_GAME_CONFIG, {}), n = nextPlay(newGame(seed, base), base);
  const cfg = { ...n.config, qb: { ...n.config.qb, policy: 'heuristic' }, yac: { ...n.config.yac, carrier: { ...n.config.yac.carrier, control: 'auto' } } } as typeof n.config;
  const out = [step(createPlay(cfg, n.setup), [{ type: 'callPlay', playId }], cfg)];
  out.push(step(out[0]!, [{ type: 'snap' }], cfg));
  for (let i = 0; i < 900 && out.at(-1)!.phase !== 'resolved'; i++) out.push(step(out.at(-1)!, [], cfg));
  return out;
}
