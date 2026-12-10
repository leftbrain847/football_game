/**
 * NFL Data's heavy work as one plain-data job (pure): a franchise and one season's packed play log in, the package's
 * model output out. The client runs it in a worker (src/client/nfldata/nfldata.worker.ts) or, where there are none,
 * on the main thread; the result is the same.
 */
import type { FranchiseState } from '../../franchise/types';
import { unpackWarehouse, type PackedWarehouse } from '../playlog';
import { worldOf } from '../saved';
import type { LeagueSeason } from '../season';
import { buildModel, type BuildOptions, type ModelOutput } from '../../../vendor/nfl_data/index.ts';

import { contractOf } from './adapter';

type SourceStatus = BuildOptions['sources'][number];

/** `live`: the season in progress (its schedule, week, injuries); its rows are the weeks played so far. */
export interface NflDataJob { franchise: FranchiseState; season: number; rows: PackedWarehouse; live?: LeagueSeason }
export type NflDataReply = { ok: true; out: ModelOutput; season: number } | { ok: false; error: string };

export function runNflDataJob(job: NflDataJob): NflDataReply {
  try {
    const world = worldOf(job.franchise), wh = unpackWarehouse(job.rows);
    const { inputs, week, models } = contractOf({ world, season: job.season, wh, ...(job.live ? { live: job.live } : {}) });
    const played = inputs.games.filter((g) => g.homeScore !== null).length;
    const asOf = inputs.games.reduce((m, g) => (g.homeScore !== null && g.gameday > m ? g.gameday : m), inputs.games[0]?.gameday ?? `${job.season}-01-01`);
    const st = (id: string, label: string, coverage: string, state: SourceStatus['state'] = 'fresh', note = ''): SourceStatus => ({ id, label, asOf, coverage, state, note });
    const sources: SourceStatus[] = [
      st('schedule', 'Schedule and results', `${played} of ${inputs.games.length} games`, played ? 'fresh' : 'missing', played ? '' : 'This season was logged before results were kept with the play log: sim a new season.'),
      st('plays', 'Play log', `${wh.plays.length} plays`),
      st('tracking', 'Tracking (pressure, separation, contact)', `fitted on ${models.throws} throws and ${models.carries} carries`),
      st('rosters', 'Rosters, contracts and the cap', `week ${week}`),
    ];
    return { ok: true, out: buildModel(inputs, { sources, dataAsOf: asOf }), season: job.season };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
