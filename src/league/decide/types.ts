/**
 * Who decides for the person's team (J, 2026-12-30; docs/decisions/who_decides.md): himself, his staff once he says
 * yes, or his staff alone, a choice for each kind of decision. Plain data: the settings live in the file
 * (`extra.decides`, ./settings.ts); what he said this summer lives with the year in progress and goes into the
 * offseason with the draft room's picks (../myseason/summer.ts). Only the person's team ever reads any of it.
 */
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import type { TradeSides } from '../../franchise/trade';

/** `me`: nothing happens without him. `ask`: his staff suggests, he says yes, no or something else. `staff`: they do it. */
export type Who = 'me' | 'ask' | 'staff';

/** What there is to decide: deals that end, free agents, cuts, trades, the draft, the depth chart. */
export const AREAS = ['resign', 'sign', 'cut', 'trade', 'draft', 'depth'] as const;
export type Area = (typeof AREAS)[number];

/** Seasons simmed in one go: stop each summer for his answers, or let his staff answer for him in that run. */
export type Simming = 'stop' | 'staff';

export interface Decides { team: TeamId; who: Record<Area, Who>; simming: Simming }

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
  | { kind: 'sign'; player: PlayerId; list: 'active' | 'practice'; cut?: PlayerId; turn?: number }
  | { kind: 'trade'; sides: TradeSides; turn?: string };

/** What he said at a step: the moves to make (none: he said no to all of it). */
export interface SummerWord { moves: SummerMove[] }

export type Said = Partial<Record<SummerStep, SummerWord>>;

/** What he said about a man whose deal ends. */
export type DealCall = 'keep' | 'go';

/** The person's word on a summer after the draft, as the offseason reads it (part of `SummerCalls`). */
export interface SummerHand {
  team: TeamId;
  /** Who decides what, as the settings stood when the summer began. Absent: his staff. */
  who?: Record<Area, Who>;
  /** What he said at each step after the draft. */
  said?: Said;
}

/** The person's word on the summer after season `year`, kept with the year in progress (../myseason/summer.ts). */
export interface SummerCalls extends SummerHand {
  year: number;
  /** What he said about each man whose deal ends. */
  deals: Record<PlayerId, DealCall>;
  /** Men he said nothing about: his staff decides (absent), or they go. */
  rest?: 'go';
  /** Every question answered: the run plays the offseason. */
  done?: true;
}

/**
 * A step waiting for his word: what his staff would do (`ideas`; none when he said Me), and the league as it stands
 * then (`state`: his roster still over the limit, the free agents still free).
 */
export interface SummerAsk { step: SummerStep; year: number; team: TeamId; ideas: SummerMove[]; state: FranchiseState }
