/**
 * How far luck alone moves a league's yearly numbers (docs/decisions/look_ahead.md): the very same league, no change
 * at all, played on under other seeds. What differs is luck, so Look ahead calls a difference clear only past it
 * (`LOOK_LUCK`, src/league/look_ahead.ts). One line of JSON a season: `node dist/sims/look_luck.js --seasons 3 --lucks 1,2`.
 */
import { simSeasons, type SimSink } from '../src/client/league/sim';
import { leagueOf, newDigestState, type LeagueDigestState } from '../src/league';
import { parseArgs } from './args';
import { newLeague } from './time_season';

const { opts } = parseArgs(process.argv.slice(2)), seasons = Number(opts['seasons'] ?? '3'), start = newLeague(Number(opts['seed'] ?? '2027'));
for (const luck of (opts['lucks'] ?? '1').split(',').map(Number)) {
  let state: LeagueDigestState = newDigestState(), plays: Record<string, number> = {};
  const sink: SimSink = {
    state: async () => state, lastSnapshot: async () => null, snapshot: async () => {}, week: async () => {}, parts: async () => [],
    season: async (d) => { state = d.state; plays = Object.fromEntries(Object.entries(d.rollup.cubes.family).map(([k, l]) => [k, l[0] / d.rollup.total[0]])); },
  };
  const r = await simSeasons({ ...start, seed: (start.seed + luck * 7919) >>> 0 }, seasons, () => {}, async (s) => {
    const h = leagueOf(s)!.history.at(-1)!;
    console.log(JSON.stringify({ luck, year: h.year, averages: h.averages, bodies: Object.fromEntries(Object.entries(h.archetypes).map(([p, a]) => [p, [a!.weightLb, a!.heightIn]])), plays }));
  }, { workers: 0, sink }).done;
  if (r.error) throw new Error(r.error);
}
