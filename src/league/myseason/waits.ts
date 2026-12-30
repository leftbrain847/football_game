/**
 * What the summer waits for (pure): the season over, the file's "Who decides" settings (../decide) say which steps the
 * person answers. They come one at a time, each worked out from the answers before it: whose deals end, the draft room,
 * then the steps after the draft (`summerAsk`). His answers are kept in the file with the year in progress (./summer.ts)
 * and the offseason runs with them; nothing left to ask, it runs to its end.
 */
import type { FranchiseState, PlayerId } from '../../franchise/types';
import type { SummerCalls } from '../cap';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { decidesOf, SUMMER_AREAS, summerWaits } from '../decide/settings';
import { SUMMER_STEPS, type Area, type SummerAsk, type SummerMove, type SummerStep, type Who } from '../decide/types';
import { resumeYear } from '../runner';
import { checkOf, checkpointIn, gameCheckOf, yearWorld } from '../store/rewind';
import { summerAsk, type DealsRoom } from '../world';
import { seasonDraftOf, seasonOver } from './draft';
import { dealsRoomOf, summerOf, withSummer } from './summer';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** His roster as it is: what his word on whose deals end was given on. */
const rosterMark = (state: FranchiseState, team: string): number => { const r = state.rosters[team]; return checkOf(r ? [r.active, r.practice, r.reserve] : null); };
/** Everything his word on the steps after the draft was given on: the league as it stands, his word on the deals, the draft. */
const summerMark = (state: FranchiseState, s: SummerCalls): number => checkOf([gameCheckOf(yearWorld(state)), s.deals, s.rest ?? null, s.autoDraft ?? null, seasonDraftOf(state, s.year)?.picks ?? null]);
const sameWho = (a: SummerCalls['who'], b: Record<Area, Who>): boolean => !!a && SUMMER_AREAS.every((x) => a[x] === b[x]);

/** Only the moves a file can hold; anything else in it is no answer. */
function movesIn(v: unknown): SummerMove[] {
  const id = (x: unknown): boolean => typeof x === 'string', opt = (x: unknown, type: string): boolean => x === undefined || typeof x === type;
  const side = (x: unknown): boolean => Array.isArray(x) && x.every((a) => typeof a === 'object' && a !== null && (a as { kind?: unknown }).kind === 'player' && id((a as { playerId?: unknown }).playerId));
  return (Array.isArray(v) ? v : []).filter((m): m is SummerMove => {
    if (typeof m !== 'object' || m === null) return false;
    const x = m as Record<string, unknown>, t = x['sides'] as Record<string, unknown> | undefined;
    if (x['kind'] === 'cut') return id(x['player']) && (x['to'] === undefined || x['to'] === 'practice');
    if (x['kind'] === 'sign') return id(x['player']) && (x['list'] === 'active' || x['list'] === 'practice') && opt(x['cut'], 'string') && opt(x['turn'], 'number');
    return x['kind'] === 'trade' && typeof t === 'object' && t !== null && id(t['teamId']) && id(t['otherTeamId']) && side(t['gives']) && side(t['gets']) && opt(x['turn'], 'string');
  });
}

/**
 * His word on the summer after season `year` so far, under the settings as they stand now. An answer is good only for
 * what it was given on: a roster changed since asks about the deals again; anything changed since (a trade, a setting,
 * a deal, a pick) asks the steps after the draft again.
 */
export function wordOf(state: FranchiseState, year = state.clock.year): SummerCalls {
  const d = decidesOf(state), had = summerOf(state, year);
  if (!had) return { year, deals: {}, team: d.team, who: d.who };
  const { said, on, done, dealt, rest, ...kept } = had, fresh = dealt !== undefined && dealt === rosterMark(state, d.team);
  // "The rest go" was said of the men on that list: one who joined since is asked about, or left to his staff.
  const base: SummerCalls = { ...kept, team: d.team, who: d.who, ...(fresh ? { dealt } : {}), ...(rest && (fresh || dealt === undefined) ? { rest } : {}) };
  // A draft left to his staff is his to make once he says so.
  if (d.who.draft !== 'staff') delete base.autoDraft;
  if (!isObj(said) && !done) return base;
  if (!sameWho(had.who, d.who) || on === undefined || on !== summerMark(state, base)) return base;
  return { ...base, on, said: Object.fromEntries(SUMMER_STEPS.flatMap((k) => { const w = isObj(said) ? said[k] : undefined; return isObj(w) ? [[k, { moves: movesIn(w['moves']) }]] : []; })), ...(done ? { done } : {}) };
}

/** Does this summer wait for him, and is every answer in? With nothing his to say: is the draft room's last pick in, as ever. */
export function summerReady(state: FranchiseState, year = state.clock.year): { waits: boolean; done: boolean } {
  const waits = summerWaits(decidesOf(state));
  return { waits, done: waits ? summerOf(state, year)?.done === true && wordOf(state, year).done === true : seasonDraftOf(state, year)?.done === true };
}

/** What the offseason is given: his word, his staff answering whatever he hasn't; null: he said nothing. */
export function summerForRun(state: FranchiseState, year = state.clock.year): SummerCalls | null {
  if (!summerOf(state, year)) return null;
  const word = wordOf(state, year);
  // Everything is his staff's now: only his word on the deals is left of it.
  if (!summerWaits(decidesOf(state))) { const { who: _w, said: _s, on: _o, ...rest } = word; return rest; }
  return { ...word, ...(word.done ? {} : { staffRest: true as const }) };
}

/** What waits for him next. */
export type SummerNext = { step: 'deals'; room: DealsRoom } | { step: 'draft' } | { step: 'ask'; ask: SummerAsk };

/** The next question of the summer (null: none left). Throws when the season isn't over. Takes a second or two in a full league. */
export function summerNext(state: FranchiseState, cfg: LeagueSimConfig = DEFAULT_LEAGUE_SIM_CONFIG): SummerNext | null {
  const cp = checkpointIn(state), year = seasonOver(state);
  if (!cp || year === null) throw new Error('the season isn’t over yet');
  const word = wordOf(state, year), who = word.who!;
  if (who.resign !== 'staff' && word.dealt === undefined) {
    const room = dealsRoomOf(state, cfg);
    if (room.rows.length) return { step: 'deals', room };
  }
  const picks = seasonDraftOf(state, year);
  if (!picks?.done && !word.autoDraft) return { step: 'draft' };
  const j = resumeYear(yearWorld(state), cfg, cp.season), ask = summerAsk(j.start, j.season, j.ruled, word, picks?.picks, j.cfg);
  return ask && { step: 'ask', ask };
}

/** What he says now. Unless `x` is about a step after the draft, those are asked (again) once it is in. */
function saying(state: FranchiseState, x: Partial<SummerCalls>): FranchiseState {
  const { said, on: _on, done: _done, ...word } = wordOf(state), next: SummerCalls = { ...word, ...x }, steps = x.said ?? (x.done ? said : undefined);
  return withSummer(state, steps || x.done ? { ...next, said: steps ?? {}, on: summerMark(state, next) } : next);
}

/** Whose deals he renews: those men, at what they ask; everyone else on the list goes. A man his staff wanted who leaves whatever is offered was asked all the same, so he won't sign back this summer. */
export const withDeals = (state: FranchiseState, room: Pick<DealsRoom, 'rows'>, keep: ReadonlySet<PlayerId>): FranchiseState =>
  saying(state, { deals: Object.fromEntries(room.rows.map((r) => [r.player, keep.has(r.player) || (r.ends === 'left' && r.staff === 'wants') ? 'keep' as const : 'go' as const])), rest: 'go', dealt: rosterMark(state, decidesOf(state).team) });
/** His staff drafts for him this summer. */
export const withAutoDraft = (state: FranchiseState): FranchiseState => saying(state, { autoDraft: true });
/** His word on a step after the draft; the ones after it are worked out from it, so they are asked again. */
export const withStep = (state: FranchiseState, step: SummerStep, moves: SummerMove[]): FranchiseState => {
  const said = wordOf(state).said ?? {}, before = SUMMER_STEPS.slice(0, SUMMER_STEPS.indexOf(step));
  return saying(state, { said: { ...Object.fromEntries(before.flatMap((k) => (said[k] ? [[k, said[k]]] : []))), [step]: { moves } } });
};
/** Nothing left to ask: the next run plays the offseason. */
export const withSummerDone = (state: FranchiseState): FranchiseState => saying(state, { done: true });
