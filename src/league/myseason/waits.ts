/**
 * What the summer waits for (pure): the season over, the file's "Who decides" settings (../decide) say which steps the
 * person answers. They come one at a time, each worked out from the answers before it: whose deals end, the draft room,
 * then the steps after the draft (`summerAsk`). His answers are kept in the file with the year in progress (./summer.ts)
 * and the offseason runs with them; nothing left to ask, it runs to its end.
 */
import type { FranchiseState, PlayerId } from '../../franchise/types';
import type { SummerCalls } from '../cap';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { decidesOf, summerWaits } from '../decide/settings';
import type { SummerAsk, SummerMove, SummerStep } from '../decide/types';
import { resumeYear } from '../runner';
import { checkpointIn, yearWorld } from '../store/rewind';
import { summerAsk, type DealsRoom } from '../world';
import { seasonDraftOf, seasonOver } from './draft';
import { dealsRoomOf, dealsSettled, summerOf, withSummer } from './summer';

/** His word on the summer after season `year` so far, under the settings as they stand now. */
export function wordOf(state: FranchiseState, year = state.clock.year): SummerCalls {
  const d = decidesOf(state);
  return { ...(summerOf(state, year) ?? { year, deals: {} }), team: d.team, who: d.who };
}

/** Does this summer wait for him, and is every answer in? With nothing his to say: is the draft room's last pick in, as ever. */
export function summerReady(state: FranchiseState, year = state.clock.year): { waits: boolean; done: boolean } {
  const waits = summerWaits(decidesOf(state));
  return { waits, done: waits ? summerOf(state, year)?.done === true : seasonDraftOf(state, year)?.done === true };
}

/** What the offseason is given: his word, his staff answering whatever he hasn't; null: he said nothing. */
export function summerForRun(state: FranchiseState, year = state.clock.year): SummerCalls | null {
  const said = summerOf(state, year);
  if (!said || !summerWaits(decidesOf(state))) return said;
  return { ...wordOf(state, year), ...(said.done ? {} : { staffRest: true as const }) };
}

/** What waits for him next. */
export type SummerNext = { step: 'deals'; room: DealsRoom } | { step: 'draft' } | { step: 'ask'; ask: SummerAsk };

/** The next question of the summer (null: none left). Throws when the season isn't over. Takes a second or two in a full league. */
export function summerNext(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): SummerNext | null {
  const cp = checkpointIn(state), year = seasonOver(state);
  if (!cp || year === null) throw new Error('the season isn’t over yet');
  const word = wordOf(state, year), who = word.who!;
  if (who.resign !== 'staff' && !word.dealt && !dealsSettled(state)) {
    const room = dealsRoomOf(state, cfg);
    if (room.rows.length) return { step: 'deals', room };
  }
  const picks = seasonDraftOf(state, year);
  if (!picks?.done && !word.autoDraft) return { step: 'draft' };
  const j = resumeYear(yearWorld(state), cfg, cp.season), ask = summerAsk(j.start, j.season, j.ruled, word, picks?.picks, j.cfg);
  return ask && { step: 'ask', ask };
}

const saying = (state: FranchiseState, x: Partial<SummerCalls>): FranchiseState => withSummer(state, { ...wordOf(state), ...x });

/** Whose deals he renews: those men, at what they ask; everyone else on the list goes. A man his staff wanted who leaves whatever is offered was asked all the same, so he won't sign back this summer. */
export const withDeals = (state: FranchiseState, room: Pick<DealsRoom, 'rows'>, keep: ReadonlySet<PlayerId>): FranchiseState =>
  saying(state, { deals: Object.fromEntries(room.rows.map((r) => [r.player, keep.has(r.player) || (r.ends === 'left' && r.staff === 'wants') ? 'keep' as const : 'go' as const])), rest: 'go', dealt: true });
/** His staff drafts for him this summer. */
export const withAutoDraft = (state: FranchiseState): FranchiseState => saying(state, { autoDraft: true });
/** His word on a step after the draft. */
export const withStep = (state: FranchiseState, step: SummerStep, moves: SummerMove[]): FranchiseState =>
  saying(state, { said: { ...wordOf(state).said, [step]: { moves } } });
/** Nothing left to ask: the next run plays the offseason. */
export const withSummerDone = (state: FranchiseState): FranchiseState => saying(state, { done: true });
/** The settings changed with a summer under way: a finished word is asked about again (the answers given stand). */
export function reopened(state: FranchiseState): FranchiseState {
  const s = summerOf(state, state.clock.year);
  if (!s?.done) return state;
  const { done: _d, ...rest } = s;
  return withSummer(state, rest);
}
