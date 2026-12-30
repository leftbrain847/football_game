/** When a shape set now shows up in the league: the draft whose class is the first to take it, position by position. Pure. */
import { draftOf } from '../../franchise/draft';
import { POSITIONS, type Position } from '../../franchise';
import type { FranchiseState } from '../../franchise/types';
import { menInShape, reshapeBook } from './memory';
import { trimShape, type PlayerShape } from './players';

export interface ShapeArrivals {
  /** The draft that brings the next class in these shapes, named as the draft room names it. */
  draft: number;
  /** That draft is the one about to start (League setup before a rookie draft). */
  now: boolean;
  /** The league is about to draft whole rosters: its pool is the men already in the league. */
  fullDraft: boolean;
  /** The season is over and its draft has picks made: its class takes the shapes, the men picked included. */
  picking: boolean;
  /** `here` is worked out from the men, not from a record (`ReshapeBook.guessed`). */
  guessed: boolean;
  /** Each shaped position, and how many of its men are in this very shape already. */
  positions: { position: Position; here: number }[];
}

/** Picks made in the draft room that opens when a season ends (`myseason/draft.ts` keeps them in the franchise). */
const picked = (state: FranchiseState): boolean => { const x = state.extra?.['seasonDraft'] as { year?: number; picks?: unknown[] } | null | undefined; return x?.year === state.clock.year && !!x.picks?.length; };

/** `setup`: League setup, before the first draft (its class takes the shapes too); elsewhere a draft under way has its class. */
export function shapeArrivals(state: FranchiseState, shape: PlayerShape, setup = false): ShapeArrivals {
  const t = trimShape(shape), d = draftOf(state), now = setup && d?.kind === 'rookie', here = menInShape(state, t);
  return { draft: now ? d.year : d ? d.seasonYear : state.clock.year, now, fullDraft: setup && d?.kind === 'full', picking: !d && picked(state), guessed: !!reshapeBook(state).guessed, positions: POSITIONS.filter((p) => t[p]).map((position) => ({ position, here: here[position] ?? 0 })) };
}
