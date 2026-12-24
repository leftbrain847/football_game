/**
 * Next gameplay's drawing features: they change only how a play looks, so they hand the engine nothing and have no slot in
 * `NEXT_FEATURES`. The same master switch and off list turn them on (docs/decisions/next_gameplay.md).
 */
import type { NextSettings } from './index';

export interface NextDrawing {
  id: string;
  title: string;
  note: string;
}

export const NEXT_DRAWING: readonly NextDrawing[] = [
  { id: 'mo', title: 'Movement', note: 'Defenders backpedal and shuffle facing the ball, and runners lean into their cuts.' },
];

/** Is a drawing feature in force? */
export const drawHas = (s: NextSettings, id: string): boolean => s.on && !s.off.includes(id) && NEXT_DRAWING.some((d) => d.id === id);
