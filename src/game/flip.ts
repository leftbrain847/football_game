/**
 * Flip play: your call run to the other side, left for right (engine `formation.mirror`: every spot, route, boot and
 * run reflected; the slots stay with the men). A flip is one more engine layer on the snap you play, so it goes where
 * the screen's other layers go: `SnapOverride.layers` on the league's run (logged in the row's `dim_layer`, so the
 * row replays flipped), the snap's `extra` layers on the screen's own loop. The defense lines up to it as to any
 * formation; your staff's film and the defense's familiarity count it as the same play (the program is unchanged).
 * Pure: no DOM.
 */
import type { DeepPartial, LayeredConfig, ResolvedConfig } from '../../engine/src';

/** The layer a flipped snap carries. */
export const FLIP_PLAY: DeepPartial<LayeredConfig> = { formation: { mirror: true } };

/** The flip layer when flipped, else none (an unflipped snap carries nothing new, so its row is as before). */
export const flipLayers = (flip: boolean): DeepPartial<LayeredConfig>[] => (flip ? [FLIP_PLAY] : []);

/**
 * The flip as the screen enters a stage: a flip is for one snap, so every stage entered drops it (a new snap of
 * yours, theirs, a watched one, a kick, a change of sides), except going back to the same snap's picker with Change
 * play (`recalled`), where your flip holds and the cards are still drawn flipped.
 */
export const flipOnEnter = (flip: boolean, recalled: boolean): boolean => flip && recalled;

const flippedOf = new WeakMap<ResolvedConfig, ResolvedConfig>();

/**
 * A resolved config flipped, for drawing a call before it is made (the picker's cards): the same object each time
 * for the same config, so the engine's per-config formation cache holds. The snap itself is lined up with the layer.
 */
export function flippedConfig(c: ResolvedConfig): ResolvedConfig {
  if (c.formation.mirror) return c;
  let f = flippedOf.get(c);
  if (!f) flippedOf.set(c, (f = { ...c, formation: { ...c.formation, mirror: true } }));
  return f;
}
