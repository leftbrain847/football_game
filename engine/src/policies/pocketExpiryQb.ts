import type { QbPolicy } from './qbPolicy';

/** Placeholder until the heuristic QB (milestone 3): holds, then throws away when forced. */
export const pocketExpiryQb: QbPolicy = {
  evaluate: (_state, _config, ctx) => ({ decision: ctx.forced ? { type: 'throwaway' } : { type: 'hold' }, scores: {} }),
};
