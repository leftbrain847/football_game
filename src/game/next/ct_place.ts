/**
 * Where the ball met the man who caught it, for the catch clip (feature `ct`): from the engine's own record of the catch
 * (`catchCall`: the spot and the height), where a tick's view already has the ball tucked in his arms. Pure.
 */
import type { RenderView, SimEvent } from '../../../engine/src';
import type { CatchAt } from '../motion_pick';

/** `scale`: how tall he is drawn against the standard man, so a high ball for a short man is high. Null: no record this tick. */
export function catchMet(events: readonly SimEvent[], p: Pick<RenderView['players'][number], 'pos' | 'facing'>, scale: number): CatchAt | null {
  const met = events.find((e) => e.type === 'catchCall');
  if (met?.type !== 'catchCall') return null;
  const dx = met.at.x - p.pos.x, dy = met.at.y - p.pos.y;
  return { height: met.heightYds / Math.max(1e-6, scale), behind: -(Math.cos(p.facing) * dx + Math.sin(p.facing) * dy) };
}
