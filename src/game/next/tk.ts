import type { NextFeature } from './types';

/** Tackling (lane TK): what turning it on hands the engine. */
export const NEXT_TK: NextFeature = {
  id: 'tk',
  title: 'Tackling',
  note: 'A man who wraps you up gets dragged until help comes. Truck, stiff-arm or spin to fight out of it.',
  ready: true,
  layer: { next: { tk: { enabled: true } } },
};
