import type { QbPolicy } from './qbPolicy';

/** The person is the QB: never decides on its own (throws arrive as `throw` inputs). The pocket timer still applies. */
export const playerQb: QbPolicy = {
  evaluate: () => ({ decision: { type: 'hold' }, scores: {} }),
};
