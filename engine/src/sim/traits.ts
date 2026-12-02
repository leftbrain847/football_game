import { NEUTRAL_TRAITS, type ResolvedTraits, type Traits } from '../config/traits';

/** A player's traits with every missing field at its neutral default. The only place traits are read. */
export function traitsOf(stone: { traits?: Traits }): ResolvedTraits {
  const t = stone.traits ?? {};
  return {
    arm: t.arm ?? NEUTRAL_TRAITS.arm,
    touch: t.touch ?? NEUTRAL_TRAITS.touch,
    release: t.release ?? NEUTRAL_TRAITS.release,
    cutting: t.cutting ?? NEUTRAL_TRAITS.cutting,
    speed: t.speed ?? NEUTRAL_TRAITS.speed,
    hands: t.hands ?? NEUTRAL_TRAITS.hands,
    routeTree: t.routeTree ?? NEUTRAL_TRAITS.routeTree,
  };
}

/** Whether a player's route tree allows `routeId`. */
export const canRun = (stone: { traits?: Traits }, routeId: string): boolean => {
  const tree = traitsOf(stone).routeTree;
  return tree === null || tree.includes(routeId);
};
