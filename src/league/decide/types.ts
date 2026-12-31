/**
 * Who decides for the person's team (J, 2026-12-30; docs/decisions/who_decides.md): himself, his staff once he says
 * yes, or his staff alone, a choice for each kind of decision. Plain data: the settings live in the file
 * (`extra.decides`, ./settings.ts); what he said this summer lives with the year in progress and goes into the
 * offseason with the draft room's picks (../myseason/summer.ts). Only the person's team ever reads any of it.
 */
import type { Contract, FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import type { TradeSides } from '../../franchise/trade';

/** `me`: nothing happens without him. `ask`: his staff suggests, he says yes, no or something else. `staff`: they do it. */
export type Who = 'me' | 'ask' | 'staff';

/** What there is to decide: deals that end, free agents, cuts, trades, the draft, the depth chart. */
export const AREAS = ['resign', 'sign', 'cut', 'trade', 'draft', 'depth'] as const;
export type Area = (typeof AREAS)[number];

/** Seasons simmed in one go: stop each summer for his answers, or let his staff answer for him in that run. */
export type Simming = 'stop' | 'staff';

export interface Decides { team: TeamId; who: Record<Area, Who>; simming: Simming; /** Depth chart ideas he said no to this season (`<year>|<spot>|<player>`). */ no?: string[] }

/** The summer's steps after the draft: down to the roster limit, free agents, trades, under the cap. */
export const SUMMER_STEPS = ['roster', 'sign', 'trade', 'cap'] as const;
export type SummerStep = (typeof SUMMER_STEPS)[number];

/**
 * A move of the person's team in the summer. `turn`: his staff's own idea, at the turn they had it (free agency's round, the trade
 * search's attempt), so saying yes to everything is the summer his staff would have had, to the last bit. Without it:
 * his own, made at his team's next free turn.
 */
export type SummerMove =
  | { kind: 'cut'; player: PlayerId; to?: 'practice' }
  | { kind: 'sign'; player: PlayerId; list: 'active' | 'practice'; cut?: PlayerId; turn?: number; /** His staff was short at the position: he signs for the minimum. */ minimum?: true }
  | { kind: 'trade'; sides: TradeSides; turn?: string };

/** What he said at a step: the moves to make (none: he said no to all of it). */
export interface SummerWord { moves: SummerMove[] }

export type Said = Partial<Record<SummerStep, SummerWord>>;

/** The person's word on a summer after the draft, as the offseason reads it (part of `SummerCalls`). */
export interface SummerHand {
  team: TeamId;
  /** Who decides what, as the settings stood when the summer began. Absent: his staff. */
  who?: Record<Area, Who>;
  /** What he said at each step after the draft. */
  said?: Said;
  /** His word on whose deals end is in, for the roster it was given on (`rosterMark`); it may have changed nothing. */
  dealt?: number;
  /** What `said` was said about (`gameCheckOf`): the file changed since, those steps are asked again. */
  on?: number;
  /** He left this summer's draft to his staff: the summer goes on past it. */
  autoDraft?: true;
  /** Every question answered: the run plays the offseason. */
  done?: true;
  /** A run that didn't wait for him: the steps he hasn't answered are his staff's. */
  staffRest?: true;
}

/**
 * A step waiting for his word: what his staff would do (`ideas`; none when he said Me), and the league as it stands
 * then (`state`: his roster still over the limit, the free agents still free).
 */
export interface SummerAsk { step: SummerStep; year: number; team: TeamId; ideas: SummerMove[]; state: FranchiseState; market?: SummerMarket; /** A new franchise's first draft: a cut leaves nothing on the cap. */ first?: true }

/** Free agents as his team sees them: what each would sign for, and those who left it this summer (they won't sign back). */
export interface SummerMarket { deal: (id: PlayerId, minimum?: boolean) => Contract | null; left: ReadonlySet<PlayerId>; /** Men who won't sign with his team, for a promise it broke to them (mind/word.ts). */ refuses?: ReadonlySet<PlayerId> }
