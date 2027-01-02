/**
 * Every learned drill. Each lane fills in its own file (now `null`), so nobody edits this one: how is in
 * docs/decisions/learned_drills.md. A `null` is left out of the lab's list.
 */
import { withStrength, type Drill } from '../drill';
import { OKLAHOMA, OKLAHOMA_GAP } from './oklahoma';
import { RUN_BLOCK } from './run_block';
import { PASS_BLOCK } from './pass_block';
import { COVERAGE } from './coverage';
import { PASSER } from './passer';
import { AT_THE_BALL } from './at_the_ball';

/** In the lab every man sees how strongly he is held to his job. */
export const DRILLS: readonly Drill[] = [OKLAHOMA_GAP, RUN_BLOCK, PASS_BLOCK, COVERAGE, PASSER, AT_THE_BALL].filter((d): d is Drill => d !== null).map(withStrength);
/** A drill by id: the lab's, or (outside it) Learned Oklahoma as it is in the game. */
export const drillOf = (id: string, lab: boolean): Drill => (lab ? DRILLS.find((d) => d.id === id) : undefined) ?? OKLAHOMA;
