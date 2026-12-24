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
  { id: 'mo', title: 'Movement', note: 'Men plant, stop and lean with weight, face the ball, throw from the platform they are on and tap their toes in bounds.' },
];

/** Is a drawing feature in force? */
export const drawHas = (s: NextSettings, id: string): boolean => s.on && !s.off.includes(id) && NEXT_DRAWING.some((d) => d.id === id);
