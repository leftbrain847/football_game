import type { MoveKind } from '../../../engine/src';
import type { NextFeature } from './types';

/** The move a tap sends for it (any would do: the engine reads only that you pressed). It lights the d-pad's up arm. */
export const BL_GO: MoveKind = 'truck';

/** Over the d-pad while your fumble is loose. */
export const BL_WORDS = { goForIt: 'Get it!' };

/** Live ball (lane BL): what turning it on hands the engine. */
export const NEXT_BL: NextFeature = {
  id: 'bl',
  title: 'Live ball',
  note: 'A fumble bounces and rolls until somebody dives, scoops or falls on it.',
  ready: true,
  layer: { next: { bl: { enabled: true } } },
};
