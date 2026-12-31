/**
 * The grader's model for Roster: which seasons this device can read, and one model per season, built in the worker and
 * kept while the rosters and the weeks played are the same.
 */
import type { ModelOutput } from '../../../vendor/nfl_data/index.ts';
import type { FranchiseState } from '../../franchise';
import { COL, unpackWarehouse, type PackedWarehouse } from '../../league/playlog';
import { isRegularWeek } from '../../league/nfldata/plays';
import { logStatsOf, STAT_COLUMNS, unpackLines } from '../../league/warehouse/lines';
import { worldKey } from '../../league/store/chunks';
import { rememberModel } from '../nfldata/grade';
import { buildNflData, seasonInProgress, seasonsWithRows } from '../nfldata';
import type { PlaysStore } from '../plays/store';
import type { KickRow } from './columns';
import { ROSTER_WORDS } from './config';

export interface Seasons { list: number[]; current: Awaited<ReturnType<typeof seasonInProgress>> }

/** The season in progress first, then the kept ones, newest first. */
export async function rosterSeasons(store: PlaysStore, f: FranchiseState): Promise<Seasons> {
  const kept = await seasonsWithRows(store, f);
  let current = await seasonInProgress(store, f);
  if (current && kept.includes(current.season)) current = null;
  return { list: current ? [current.season, ...kept] : kept, current };
}

export type Model = { ok: true; out: ModelOutput; kicks: ReadonlyMap<string, KickRow> } | { ok: false; error: string };

const KICKED = ['fg_att', 'pat_att', 'punts'] as const;
/** Everyone who kicked in the regular season, whatever his position: a finished season's kept lines, else counted from the play log as the lines are. */
export async function kicksOf(store: PlaysStore, f: FranchiseState, season: number, rows: PackedWarehouse, live: boolean): Promise<Map<string, KickRow>> {
  const out = new Map<string, KickRow>(), kept = live ? null : await store.get<Uint8Array>({ world: worldKey(f), kind: 'lines', season });
  const lines = kept ? unpackLines(kept) : null;
  if (lines?.kind === 'seasons') {
    for (const r of lines.rows) if (r.season_type === 'REG' && KICKED.some((k) => r[k])) out.set(r.player_id, r);
    return out;
  }
  const wh = unpackWarehouse(rows), blank = Object.fromEntries(STAT_COLUMNS.map((c) => [c, 0])) as unknown as KickRow;
  wh.games.forEach((g, i) => {
    if (!isRegularWeek(g.week ?? 0)) return;
    for (const [id, s] of Object.entries(logStatsOf({ ...wh, plays: wh.plays.filter((p) => p[COL.game] === i) }, g).stats)) {
      if (!KICKED.some((k) => s[k])) continue;
      const m = out.get(id) ?? { ...blank, games: 0 }, sum = (k: Exclude<keyof KickRow, 'games' | 'fg_long' | 'punt_long'>): number => m[k] + (s[k] ?? 0);
      out.set(id, {
        games: m.games + 1, fg_att: sum('fg_att'), fg_made: sum('fg_made'), pat_att: sum('pat_att'), pat_made: sum('pat_made'), punts: sum('punts'), punt_yards: sum('punt_yards'),
        fg_long: Math.max(m.fg_long, s.fg_long ?? 0), punt_long: Math.max(m.punt_long, s.punt_long ?? 0),
      });
    }
  });
  return out;
}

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
      return r.ok ? { ok: true, out: r.out, kicks: await kicksOf(store, f, season, rows, !!live) } : { ok: false, error: r.error };
    })().catch((e: unknown): Model => ({ ok: false, error: e instanceof Error ? e.message : String(e) }));
    m.set(key, p);
    const map = m;
    void p.then((x) => { if (!x.ok) map.delete(key); });
  }
  return p;
}
