/**
 * The grader's model for Roster: which seasons this device can read, and one model per season, built in the worker and
 * kept while the rosters and the weeks played are the same.
 */
import type { ModelOutput } from '../../../vendor/nfl_data/index.ts';
import type { FranchiseState } from '../../franchise';
import type { PackedWarehouse } from '../../league/playlog';
import { worldKey } from '../../league/store/chunks';
import { rememberModel } from '../nfldata/grade';
import { buildNflData, seasonInProgress, seasonsWithRows } from '../nfldata';
import type { PlaysStore } from '../plays/store';
import { ROSTER_WORDS } from './config';

export interface Seasons { list: number[]; current: Awaited<ReturnType<typeof seasonInProgress>> }

/** The season in progress first, then the kept ones, newest first. */
export async function rosterSeasons(store: PlaysStore, f: FranchiseState): Promise<Seasons> {
  const kept = await seasonsWithRows(store, f);
  let current = await seasonInProgress(store, f);
  if (current && kept.includes(current.season)) current = null;
  return { list: current ? [current.season, ...kept] : kept, current };
}

export type Model = { ok: true; out: ModelOutput } | { ok: false; error: string };

const built = new WeakMap<object, Map<string, Promise<Model>>>();

export function modelFor(store: PlaysStore, f: FranchiseState, seasons: Seasons, season: number, noWorker = false): Promise<Model> {
  const live = seasons.current?.season === season ? seasons.current : null;
  const key = `${worldKey(f)}|${season}|${live ? live.live.week : 'done'}`;
  let m = built.get(f.rosters);
  if (!m) built.set(f.rosters, (m = new Map()));
  let p = m.get(key);
  if (!p) {
    p = (async (): Promise<Model> => {
      const rows = live ? live.rows : await store.get<PackedWarehouse>({ world: worldKey(f), kind: 'rows', season });
      if (!rows) return { ok: false, error: `${ROSTER_WORDS.gone}. ${ROSTER_WORDS.goneWhy}` };
      const r = await buildNflData({ franchise: f, season, rows, ...(live ? { live: live.live } : {}) }, noWorker);
      if (r.ok && !live) rememberModel(f, season, r.out);
      return r.ok ? { ok: true, out: r.out } : { ok: false, error: r.error };
    })().catch((e: unknown): Model => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    m.set(key, p);
    const map = m;
    void p.then((x) => { if (!x.ok) map.delete(key); });
  }
  return p;
}
