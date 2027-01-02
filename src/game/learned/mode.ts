/** Learned Oklahoma by its old names: its scene and its reps. Any drill: `sceneFor` and `Drill.draw` (`drill.ts`). */
import { sceneFor, type RepSpec, type Scene } from './drill';
import { OKLAHOMA } from './drills/oklahoma';
import type { Situation } from './situation';

export type { RepSpec, Scene } from './drill';
export { engineLayers } from './layers';

export const sceneOf = (sit: Situation): Scene => sceneFor(OKLAHOMA, sit);
/** A rep for a seed: two men and a situation, all drawn (or the situation given). */
export const drawRep = (seed: number, sit: Situation | null = null): RepSpec => OKLAHOMA.draw(seed, sit);
