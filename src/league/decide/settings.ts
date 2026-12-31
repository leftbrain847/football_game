/** The "Who decides" settings in the file (`extra.decides`). Pure. No settings: his staff decides, as before them. */
import type { FranchiseState } from '../../franchise/types';
import { AREAS, type Area, type Decides, type Who } from './types';

/** Where the file keeps them. The world keeps the key through a season and an offseason; nothing but `depth` changes a game. */
export const DECIDES_KEY = 'decides';

/** What a new franchise starts on (J, 2026-12-30: "Agreed on default to ask me"). */
export const NEW_FRANCHISE_WHO: Readonly<Record<Area, Who>> = { resign: 'ask', sign: 'staff', cut: 'ask', trade: 'ask', draft: 'staff', depth: 'staff' };
/** A file from before the settings: everything as it was. */
export const STAFF_DECIDES: Readonly<Record<Area, Who>> = { resign: 'staff', sign: 'staff', cut: 'staff', trade: 'staff', draft: 'staff', depth: 'staff' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const whoOk = (v: unknown): v is Who => v === 'me' || v === 'ask' || v === 'staff';

/** The file's settings; null when it has none (or they are for no team of this league). Anything unreadable reads as Staff. */
export function decidesIn(state: Pick<FranchiseState, 'extra' | 'league'>): Decides | null {
  const d = state.extra?.[DECIDES_KEY];
  if (!isObj(d) || typeof d['team'] !== 'string' || !state.league.teams.some((t) => t.id === d['team'])) return null;
  const w = isObj(d['who']) ? d['who'] : {};
  return { team: d['team'], who: Object.fromEntries(AREAS.map((a) => [a, whoOk(w[a]) ? w[a] : 'staff'])) as Record<Area, Who>, simming: d['simming'] === 'staff' ? 'staff' : 'stop', ...(Array.isArray(d['no']) ? { no: d['no'].filter((x): x is string => typeof x === 'string') } : {}) };
}

/** The settings a screen shows for `state`'s team: the file's, or Staff for everything. */
export function decidesOf(state: FranchiseState): Decides {
  const d = decidesIn(state), team = state.userTeamId ?? state.league.teams[0]!.id;
  return d && d.team === team ? d : { team, who: { ...STAFF_DECIDES }, simming: 'stop' };
}

export const withDecides = (state: FranchiseState, d: Decides): FranchiseState => ({ ...state, extra: { ...state.extra, [DECIDES_KEY]: { team: d.team, who: { ...d.who }, simming: d.simming, ...(d.no?.length ? { no: d.no } : {}) } } });

/** A new franchise with its first settings (none without a team of the person's). */
export const withNewDecides = (state: FranchiseState): FranchiseState =>
  (state.userTeamId ? withDecides(state, { team: state.userTeamId, who: { ...NEW_FRANCHISE_WHO }, simming: 'stop' }) : state);

/** The areas a summer can wait on him for (his depth chart never holds a season up). */
export const SUMMER_AREAS: readonly Area[] = ['resign', 'sign', 'cut', 'trade', 'draft'];
/** Does any part of the summer wait for him? */
export const summerWaits = (d: Pick<Decides, 'who'>): boolean => SUMMER_AREAS.some((a) => d.who[a] !== 'staff');
