import type { NextFeature } from './types';

/** Tackling (lane TK): what turning it on hands the engine. */
export const NEXT_TK: NextFeature = {
  id: 'tk',
  title: 'Tackling',
  note: 'Gang tackles, wraps, drags and big hits.',
  ready: false,
  layer: { next: { tk: { enabled: true } } },
};
