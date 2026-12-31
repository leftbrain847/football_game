/**
 * The person's hand in one step of the summer (../offseason.ts, ../cap.ts). A step is run once to see what his staff
 * would do (`said` null: what they want is written down in `ideas` and done, so each idea follows from the ones
 * before it), then again with what he said (`said`: those moves and no others, but for what he leaves to his staff).
 * Only his team's turns read it; every other team's turn is as it always was. Pure, but for `ideas`.
 */
import type { FranchiseState, TeamId } from '../../franchise/types';
import type { Area, SummerMarket, SummerMove, Who } from './types';

export interface Hand {
  team: TeamId;
  who: Readonly<Record<Area, Who>>;
  said: readonly SummerMove[] | null;
  ideas: SummerMove[];
  /** The draft's cuts: sees his roster with the class on it, before anyone is cut. */
  uncut?: (s: FranchiseState) => void;
  /** Free agency: the prices his team would sign at. */
  market?: (m: SummerMarket) => void;
}

/** Who decides a move that is of all these kinds at once (a signing that cuts a man is both): the strictest of them. */
export function whoFor(h: Hand, ...areas: Area[]): Who {
  const w = areas.map((a) => h.who[a]);
  return w.includes('me') ? 'me' : w.includes('ask') ? 'ask' : 'staff';
}

/**
 * His staff wants to make this move: may they? While looking (`said` null) an idea he is to be asked about is written
 * down and made; with his word in, only what he leaves to them (what he said yes to is made from `said`).
 */
export function mayStaff(h: Hand, move: SummerMove, ...areas: Area[]): boolean {
  const who = whoFor(h, ...areas);
  if (who === 'staff') return true;
  if (who === 'me' || h.said) return false;
  h.ideas.push(move);
  return true;
}
