/**
 * Which way a player is drawn facing. The engine turns a disk to its velocity, so a passer who drops back faces his own
 * end line. Presentation only: the sim never reads this.
 */
import type { PlayerView, RenderView } from '../../engine/src';

/** Radians: π/2 = downfield (the offense's attacking direction, the engine's frame). */
export const DOWNFIELD = Math.PI / 2;

/**
 * The facing a player is drawn with. The QB who holds the ball on a pass keeps his face downfield, from the snap
 * through his drop until the throw leaves his hand (the engine would turn him to his backpedal). Everyone else
 * keeps the engine's facing.
 */
export function shownFacing(p: PlayerView, view: Pick<RenderView, 'playType' | 'ball'>): number {
  const passer = p.role === 'QB' && p.side === 'offense' && view.playType === 'pass' && view.ball.status === 'held' && view.ball.carrierId === p.id;
  return passer ? DOWNFIELD : p.facing;
}
