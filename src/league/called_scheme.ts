/**
 * The style a team trades by, read off what it calls: how much more, or less, it runs than the league does. The trade
 * model's own answer was a draw from the league's seed that had nothing to do with the team
 * (docs/decisions/trade_truths.md). Pure.
 *
 * Counted from this season's calls once a team has enough of them, else last season's run share (`SeasonSummary.records`).
 * A game the person played on the field adds no calls for either side. With neither, nobody has a style.
 */
import type { FranchiseState, TeamId } from '../franchise/types';
import type { TradeModels } from '../franchise/trade';
import type { SeasonSummary } from './history';
import type { LeagueSeason } from './season';

export interface CalledSchemeConfig {
  /** Calls (runs and passes) a team needs this season before they say what it is; below it, last season's do. */
  minCalls: number;
  /** Points of run share over (or under) the league's that make a running (or passing) team. */
  gapPct: number;
}
export const DEFAULT_CALLED_SCHEME: CalledSchemeConfig = { minCalls: 180, gapPct: 4 };

/** What a team calls: its style (a key of `TradeConfig.schemes`), its run share and the league's (percent), and which season says so. */
export interface CalledScheme { scheme: 'power' | 'spread' | 'balanced'; run: number; league: number; season: 'this' | 'last' }

type Records = Pick<LeagueSeason, 'records'>['records'];

export function calledSchemes(season: Records | null, last: Pick<SeasonSummary, 'records'> | null, cfg: CalledSchemeConfig = DEFAULT_CALLED_SCHEME): Record<TeamId, CalledScheme> {
  const out: Record<TeamId, CalledScheme> = {};
  const put = (t: TeamId, run: number, league: number, which: CalledScheme['season']): void => {
    out[t] = { scheme: run - league >= cfg.gapPct ? 'power' : league - run >= cfg.gapPct ? 'spread' : 'balanced', run, league, season: which };
  };
  // A team whose every game the person played has no calls on record: 0% says nothing.
  const then = Object.entries(last?.records ?? {}).filter(([, r]) => r[5] > 0);
  if (then.length) {
    const league = then.reduce((a, [, r]) => a + r[5], 0) / then.length;
    for (const [t, r] of then) put(t, r[5], league, 'last');
  }
  const now = Object.entries(season ?? {}), calls = now.reduce((a, [, r]) => a + r.run + r.pass, 0);
  if (calls > 0) {
    const league = (100 * now.reduce((a, [, r]) => a + r.run, 0)) / calls;
    for (const [t, r] of now) if (r.run + r.pass >= cfg.minCalls) put(t, (100 * r.run) / (r.run + r.pass), league, 'this');
  }
  return out;
}

const an = (w: string): string => (/^[aeiou]/i.test(w) ? 'an' : 'a');

/** Why it moves his price, with the numbers it was counted from. */
export function schemeWords(c: CalledScheme, position: string, up: boolean): string {
  const runs = c.scheme === 'power', share = Math.round(runs ? c.run : 100 - c.run), league = Math.round(runs ? c.league : 100 - c.league);
  return `They ${runs ? 'ran' : 'threw'} on ${share}% of their plays ${c.season === 'this' ? 'this season' : 'last season'} (the league: ${league}%), so ${an(position)} ${position} is worth ${up ? 'more' : 'less'} to them.`;
}

/** The trade models with each team's style as it calls it. */
export function withCalledSchemes(models: TradeModels, called: Readonly<Record<TeamId, CalledScheme>>): TradeModels {
  return { ...models, fit: {
    ...models.fit,
    schemeOf: (_state, team) => called[team]?.scheme ?? 'balanced',
    schemeWords: (_state, team, position, up) => { const c = called[team]; return c ? schemeWords(c, position, up) : null; },
  } };
}
