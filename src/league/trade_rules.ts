/**
 * What the person's trades are weighed by (pure): the league's calendar as the season really stands, and each team's
 * style as it really calls plays. The franchise's own clock waits in preseason until the year is over (the season lives
 * in its checkpoint), so read off it the trade deadline never came.
 */
import type { FranchiseState } from '../franchise/types';
import { DEFAULT_TRADE_CONFIG, tradeWindow, type TradeConfig, type TradeModels } from '../franchise/trade';
import { calledSchemes, withCalledSchemes } from './called_scheme';
import { DEFAULT_LEAGUE_SIM_CONFIG } from './config';
import { leagueOf, worldOf } from './saved';
import { regularSeasonOver, type LeagueSeason } from './season';
import { checkpointIn } from './store/rewind';
import { leagueTradeModels } from './world';

const seasonIn = (state: FranchiseState): LeagueSeason | null => {
  const cp = checkpointIn(state);
  return cp && cp.year === state.clock.year ? cp.season : null;
};

/** The franchise with its clock where its season is: `week` is the next one to play. No season under way: as it is. */
export function atSeasonClock(state: FranchiseState): FranchiseState {
  const s = seasonIn(state);
  if (!s) return state;
  const over = regularSeasonOver(s), phase = s.champion !== null ? 'offseason' : over ? 'postseason' : 'regular_season';
  return { ...state, clock: { ...state.clock, phase, week: phase === 'regular_season' ? s.week + 1 : 0 } };
}

export interface TradeDeadline {
  open: boolean;
  /** The line the trade sheet shows. */
  text: string;
}

/** Whether the person may trade now, and the deadline in words. A season too short to reach the deadline week trades until its playoffs. */
export function tradeDeadline(state: FranchiseState, cfg: TradeConfig = DEFAULT_TRADE_CONFIG): TradeDeadline {
  const s = seasonIn(state), at = atSeasonClock(state), win = tradeWindow(at, cfg);
  if (!win.open) return { open: false, text: win.reason };
  const weeks = s?.schedule.weeks ?? DEFAULT_LEAGUE_SIM_CONFIG.calendar.regularSeasonWeeks, last = Math.min(cfg.window.deadlineWeek, weeks);
  if (at.clock.phase === 'offseason') return { open: true, text: 'Trades are open until next season’s deadline.' };
  const when = `Trade deadline: the end of week ${last}.`;
  if (at.clock.phase !== 'regular_season') return { open: true, text: when };
  const left = last - at.clock.week;
  return { open: true, text: `${when} ${left > 0 ? `This is week ${at.clock.week}.` : 'That is this week.'}` };
}

/** The models the other team weighs the person's offer by: its film's points for each man, and its style as it calls it. */
export function sheetTradeModels(state: FranchiseState): TradeModels {
  return withCalledSchemes(leagueTradeModels(worldOf(state)), calledSchemes(seasonIn(state)?.records ?? null, leagueOf(state)?.history.at(-1) ?? null));
}
