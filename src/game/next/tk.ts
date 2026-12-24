import type { NextFeature } from './types';

/** Tackling (lane TK): what turning it on hands the engine. */
export const NEXT_TK: NextFeature = {
  id: 'tk',
  title: 'Tackling',
  note: 'A man who wraps you up gets dragged until help comes: truck, stiff-arm or spin to fight out. Big hits stop you cold, jar the ball or whiff. Grabbed in the pocket, you have a moment to throw it.',
  ready: true,
  layer: { next: { tk: { enabled: true } } },
};
