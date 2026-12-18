/**
 * The run guide (A9): on your run, a few dots at the play's designed hole, so a player can see where the back is meant
 * to go before the snap. It fades with the running game level on the same table as the pass discs (`guideOpacity`,
 * `src/game/difficulty.ts`): full at Rookie, gone at Hall of Fame, so at Hall of Fame there are no dots at all.
 *
 * Pure: the hole comes from the engine's run play (`RunPlayDef.hole`, yards from the spot along the call's direction and
 * from the line of scrimmage). Nothing here reads the engine or changes it. Only the game screen uses it, on your run.
 */
import type { Vec } from '../../engine/src';

/** The dots' layout, in yards. Documented defaults; change here, not in the screen. */
export interface RunGuideConfig {
  /** How many dots mark the hole. */
  dots: number;
  /** Yards between dots, going downfield from the hole. */
  spacingYds: number;
}

export const DEFAULT_RUN_GUIDE: RunGuideConfig = { dots: 3, spacingYds: 1.5 };

/** One dot on the turf: where, and how visible (the run guide's opacity at the chosen level, 0-1). */
export interface RunHoleDot {
  at: Vec;
  opacity: number;
}

/** What a run play needs to place its hole: the spot and line of the snap, the call's direction, and the play's hole. */
export interface RunHoleInput {
  losY: number;
  spotX: number;
  dir: 1 | -1;
  hole: { x: number; y: number };
}

/**
 * The hole dots for a run play at a guide opacity (`guideOpacity('run', level)`, passed in: this file does not import the
 * difficulty module, which only the game screen may reach). Each dot sits at the hole's x (the gap's x:
 * `spotX + hole.x · dir`), stacked downfield from the hole. No dots at opacity 0 (Hall of Fame).
 */
export function runHoleDots(input: RunHoleInput, opacity: number, guide: RunGuideConfig = DEFAULT_RUN_GUIDE): RunHoleDot[] {
  if (!(opacity > 0)) return [];
  const x = input.spotX + input.hole.x * input.dir;
  const y0 = input.losY + input.hole.y;
  const out: RunHoleDot[] = [];
  for (let i = 0; i < guide.dots; i++) out.push({ at: { x, y: y0 + i * guide.spacingYds }, opacity });
  return out;
}
