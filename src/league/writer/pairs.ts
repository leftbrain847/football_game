/**
 * What a fact means beside the ones that came before it (docs/decisions/the_writer_read.md: "a sentence worth printing
 * puts two facts together"): the score he did it in, what he is paid, how the team went without him, when they last
 * met. Counted from the team's own facts, and each value remembers the facts it was counted from, so a printed line
 * points at all of them. A value that can't be known for sure is left out, and no phrase that needs it is used. Pure.
 */
import type { PlayerId } from '../../franchise/types';
import type { Fact, When } from './types';

export interface Pairs { raw: Record<string, string | number | boolean>; from: Record<string, readonly string[]> }

/** Tuning. */
export interface PairConfig {
  /** A season has two halves worth telling when each is this many games or more and their win shares are this far apart; `since`: games in the second while it is still going on. */
  split: { games: number; since: number; apart: number };
  /** The most (or fewest) points of a season is only news after this many games. */
  highAfter: number;
}
export const DEFAULT_PAIR_CONFIG: PairConfig = { split: { games: 3, since: 4, apart: 0.5 }, highAfter: 5 };

const PLAYOFFS = 100;
const before = (a: When, b: When): boolean => a.year < b.year || (a.year === b.year && a.week < b.week);
const n = (f: Fact, k: string): number => { const v = f.data[k]; return typeof v === 'number' ? v : NaN; };
const record = (gs: readonly Fact[]): string => {
  const w = gs.filter((g) => g.data['won'] === true).length, t = gs.filter((g) => g.data['tie'] === true).length;
  return `${w}–${gs.length - w - t}${t ? `–${t}` : ''}`;
};
const share = (gs: readonly Fact[]): number => gs.reduce((a, g) => a + (g.data['won'] === true ? 1 : g.data['tie'] === true ? 0.5 : 0), 0) / Math.max(1, gs.length);
/** What goes in a name for a stat at a season's end: he started half its games or more. */
const started = (f: Fact): boolean => n(f, 'starts') * 2 >= n(f, 'of');

/** `past`: the team's facts up to and including this week's, any order. */
export function pairsOf(f: Fact, past: readonly Fact[], cfg: PairConfig = DEFAULT_PAIR_CONFIG): Pairs {
  const raw: Pairs['raw'] = {}, from: Record<string, readonly string[]> = {};
  const put = (vals: Record<string, string | number | boolean | undefined>, facts: readonly Fact[]): void => {
    for (const [k, v] of Object.entries(vals)) if (v !== undefined && !(typeof v === 'number' && Number.isNaN(v))) { raw[k] = v; from[k] = facts.map((x) => x.id); }
  };
  const { year, week } = f.when, id: PlayerId | undefined = f.players[0];
  const games = past.filter((x) => x.kind === 'game' && x.when.year === year && x.when.week < PLAYOFFS && !before(f.when, x.when)).sort((a, b) => a.when.week - b.when.week);
  const latest = games[games.length - 1], now = past.find((x) => x.kind === 'game' && x.when.year === year && x.when.week === week);
  /** Every game of the season so far is here, so "the most this year" can be said. */
  const whole = latest !== undefined && games.length === n(latest, 'w') + n(latest, 'l') + n(latest, 't');

  if (!id) {
    if (f.kind === 'game') {
      const met = past.filter((x) => x.kind === 'game' && before(x.when, f.when) && x.data['vs'] === f.data['vs']).sort((a, b) => (before(a.when, b.when) ? 1 : -1))[0];
      if (met && met.data['tie'] !== true) put({ metYear: met.when.year, metWeek: met.when.week < PLAYOFFS ? met.when.week : undefined, metSame: met.when.year === year, metHi: Math.max(n(met, 'us'), n(met, 'them')), metLo: Math.min(n(met, 'us'), n(met, 'them')), metWon: met.data['won'] === true }, [met]);
      const earlier = games.filter((g) => g !== f);
      if (whole && week < PLAYOFFS && earlier.length >= cfg.highAfter) {
        const top = (k: string): number => Math.max(...earlier.map((g) => n(g, k)));
        if (n(f, 'us') > top('us')) put({ highUs: top('us') }, earlier);
        if (n(f, 'them') > top('them')) put({ highThem: top('them') }, earlier);
      }
    }
    if (whole && ['game', 'playoffs', 'season'].includes(f.kind)) {
      let best = 0;
      for (let i = cfg.split.games; i <= games.length - (f.kind === 'game' ? cfg.split.since : cfg.split.games); i++) {
        const a = games.slice(0, i), b = games.slice(i), apart = Math.abs(share(a) - share(b));
        if (apart >= cfg.split.apart && apart > best) { best = apart; put({ splitA: record(a), splitB: record(b), splitUp: share(b) > share(a) }, games); }
      }
    }
    return { raw, from };
  }

  const his = past.filter((x) => x.players[0] === id && (before(x.when, f.when) || (x !== f && x.when.year === year && x.when.week === week))).sort((a, b) => (before(a.when, b.when) ? -1 : before(b.when, a.when) ? 1 : 0));
  const earlier = his.filter((x) => before(x.when, f.when));
  if (now && week > 0) put({ gHi: Math.max(n(now, 'us'), n(now, 'them')), gLo: Math.min(n(now, 'us'), n(now, 'them')), gWon: now.data['won'] === true, gTie: now.data['tie'] === true, home: now.data['home'] === true }, [now]);
  // This year's deal.
  const deal = his.find((x) => (x.kind === 'kept' || x.kind === 'signed') && x.when.year === year && x !== f);
  if (deal) put({ dealKept: deal.kind === 'kept', dealApy: n(deal, 'apy'), dealYears: n(deal, 'years') }, [deal]);
  // Last year, as it was counted at its end.
  const was = earlier.filter((x) => x.kind === 'player_season' && x.when.year === year - 1)[0];
  if (was) put({ lyN: n(was, 'n'), lySt: was.data['st'] as string | undefined, lyRank: n(was, 'rank'), lyStarts: n(was, 'starts'), lyOf: n(was, 'of') }, [was]);
  if (f.kind === 'big_game') {
    const such = [...earlier.filter((x) => x.kind === 'big_game' && x.when.year === year && x.when.week < PLAYOFFS && x.data['st'] === f.data['st']), f];
    if (whole && week < PLAYOFFS && such.length >= 2) {
      const wins = such.map((x) => games.find((g) => g.when.week === x.when.week)).filter((g): g is Fact => !!g);
      put({ times: such.length, least: Math.min(...such.map((x) => n(x, 'n'))), timesWon: wins.filter((g) => g.data['won'] === true).length }, [...such, ...wins]);
    }
    const first = earlier.find((x) => x.kind === 'first_start' && x.when.year === year);
    if (first) put({ firstWeek: first.when.week, sinceFirst: week - first.when.week }, [first]);
  }
  if (f.kind === 'injury') {
    const old = earlier.filter((x) => x.kind === 'injury');
    if (old.length) put({ hurtBefore: old.length, hurtLast: old[old.length - 1]!.when.year, hurtSame: old[old.length - 1]!.when.year === year }, old);
  }
  if (f.kind === 'return') {
    const hurt = earlier.filter((x) => x.kind === 'injury' && x.when.year === year).sort((a, b) => b.when.week - a.when.week)[0];
    const out = hurt ? games.filter((g) => g.when.week > hurt.when.week) : [];
    if (hurt && whole && out.length === n(f, 'missed') && out.length) put({ without: record(out), withoutWon: out.filter((g) => g.data['won'] === true).length, withoutLost: out.filter((g) => g.data['won'] === false && g.data['tie'] !== true).length }, [hurt, ...out]);
  }
  if (f.kind === 'retired' || f.kind === 'left') {
    const years = earlier.filter((x) => x.kind === 'player_season' && started(x));
    if (years.length) put({ startedYears: years.length }, years);
    const best = years.filter((x) => !Number.isNaN(n(x, 'rank'))).sort((a, b) => n(a, 'rank') - n(b, 'rank') || a.when.year - b.when.year)[0];
    if (best) put({ bestYear: best.when.year, bestRank: n(best, 'rank'), bestN: n(best, 'n'), bestSt: best.data['st'] as string | undefined }, [best]);
  }
  return { raw, from };
}
