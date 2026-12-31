/**
 * The Players tab's sample men: a draft class in the given shapes that no draft of this league ever has. It is drawn
 * from a seed of its own, so its names and ratings say nothing about the classes to come (it used to be the real
 * class of a later draft, and looking was scouting it for free). Pure and seeded: the same league, the same samples.
 */
import { deriveSeed } from '../../franchise/seeds';
import type { FranchiseState } from '../../franchise/types';
import { addScoutingClass } from '../offseason';
import type { SandboxSettings } from './index';

export const sampleClass = (state: FranchiseState, sandbox: SandboxSettings): ReturnType<typeof addScoutingClass> =>
  addScoutingClass({ ...state, seed: deriveSeed(state.seed, 'sample-class'), extra: { ...state.extra, sandbox } }, state.clock.year);
