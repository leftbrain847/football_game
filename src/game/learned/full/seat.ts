/**
 * The join for the drill lanes (R1 to R5, RT for Oklahoma): how a mind trained in a two-man drill plays one man of a full
 * 22-man play (docs/decisions/learned_matchups.md, "A full play to test").
 *
 * What to do: export two of these from your drill (one a side) and add them to `seats.ts`. The one rule that differs from
 * a drill: **never look up "the blocker" or "the receiver" in the state. Take the ids you are given** (`w.me`, `w.him`),
 * since there are 22 men on the field. Write `see`/`open`/`orders` on ids and let your drill pass its own two: then the
 * drill and the full play share one function, and what he learned means the same thing in both.
 */
import type { PlayState, ResolvedConfig, StepInput } from '../../../../engine/src';
import type { AssignmentFact, MatchupId, Seat } from '../record';
import type { Situation } from '../situation';

/** What a man may know at a look in a full play. */
export interface Where {
  s: PlayState;
  config: ResolvedConfig;
  sit: Situation;
  me: string;
  /** The man he is matched with now (`matchesAt`); null only for a passer nobody is near. */
  him: string | null;
  /** Others in it with him. */
  also: readonly string[];
  /** Who has the ball or is about to (the passer, the back on a run, the receiver a pass is for). */
  ball: string | null;
  /** What the play asks of him: the gap, the route's spot and time, the man. Null: nothing that fits this matchup. */
  job: AssignmentFact | null;
  /** The share of his pay that is his job, 0 (EPA only) to 1. He sees it. */
  share: number;
}

export interface FullSeat {
  matchup: MatchupId;
  seat: Seat;
  /** In the stage file (`stages.ts`): the matchup's id there and this side's name. */
  file: { matchup: string; side: string };
  /** How many numbers he sees, and his options in order (ids as in the stage file, and the few words the screen shows). */
  inputs: number;
  options: readonly { id: string; label: string }[];
  /** Write what he sees at `out[at…]`. Only what he could see at this moment. */
  see(w: Where, out: Float32Array, at: number): void;
  /** One bit an option: what would do something now. Standing (option 0) always is. */
  open(w: Where): number;
  /** The option as the engine's orders. `first`: this is the look he chose it at (a shed or a throw is sent once, then). Called every tick. */
  orders(w: Where, option: number, first: boolean): StepInput[];
}
