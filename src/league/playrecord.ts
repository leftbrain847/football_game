/**
 * A play's own record, for its page in the League section: which defensive calls it was snapped against (from the
 * season indexes: program × call on scrimmage snaps) and who its passes went to (from the play log's rows: the
 * `target` slot of each throw). Counted from the league's snaps, never invented; the screen says which seasons each
 * count covers. Pure: the host loads the indexes and rows (the plays store) and passes them in.
 */
import { callOfKey, COL, PLAY_KINDS, SLOTS, type Warehouse } from './playlog';
import { findId, programName, type Dictionary, type SeasonIndex } from './warehouse/season_index';

export const PLAY_RECORD = {
  /** Newest seasons whose indexes are read for the calls a play faced. */
  callSeasons: 20,
  /** Newest seasons whose full rows are read for who the throws went to (rows are bigger, and evicted first). */
  targetSeasons: 6,
  /** Calls offered beside the film (the most snapped first). */
  topCalls: 3,
};

/** A defensive call the play was snapped against: the play log's call key, its snaps, and its share of the play's snaps. */
export interface CallShare { call: string; snaps: number; share: number }
export interface CallsFaced { snaps: number; calls: CallShare[]; seasons: number[] }
export interface Targets { throws: number; by: Record<string, number>; seasons: number[] }

/** The warehouse's name for a program: `p:<id>` for a staff's program, `e:<id>` for an engine play. */
export const programKey = (play: { id: string } | string): string => (typeof play === 'string' ? `e:${play}` : `p:${play.id}`);

const SCRIMMAGE = PLAY_KINDS.indexOf('scrimmage');

/** The calls a program was snapped against in these seasons' indexes (scrimmage snaps), most snaps first; ties by key. */
export function callsFaced(indexes: readonly SeasonIndex[], dict: Dictionary, program: string): CallsFaced {
  const pid = findId(dict, 'programs', program), counts = new Map<number, number>(), seasons: number[] = [];
  let snaps = 0;
  if (pid >= 0) {
    for (const idx of indexes) {
      const c = idx.cols;
      let here = 0;
      for (let i = 0; i < idx.rows; i++) {
        if (c.program[i] !== pid || c.down[i] === 0) continue;
        counts.set(c.call[i]!, (counts.get(c.call[i]!) ?? 0) + 1);
        here++;
      }
      if (here) { snaps += here; seasons.push(idx.season); }
    }
  }
  const calls = [...counts].map(([k, n]) => ({ call: dict.calls[k] ?? '', snaps: n, share: snaps ? n / snaps : 0 }))
    .filter((c) => c.call && c.call !== 'kick')
    .sort((a, b) => b.snaps - a.snaps || (a.call < b.call ? -1 : a.call > b.call ? 1 : 0));
  return { snaps, calls, seasons: seasons.sort((a, b) => a - b) };
}

/**
 * Who a program's throws went to in these seasons' rows (scrimmage snaps with a target: the intended receiver, caught
 * or not), by engine id (the play log's offensive slot: `o3`). Sacks, throwaways and runs have no target.
 */
export function targetsOf(rows: readonly { season: number; wh: Warehouse }[], program: string): Targets {
  const by: Record<string, number> = {}, seasons: number[] = [];
  let throws = 0;
  for (const { season, wh } of rows) {
    const keys = new Set<number>();
    wh.programs.forEach((p, k) => { if (programName(p) === program) keys.add(k); });
    if (!keys.size) continue;
    let here = 0;
    for (const r of wh.plays) {
      if (r[COL.kind] !== SCRIMMAGE || !keys.has(r[COL.program]!)) continue;
      const t = r[COL.target] ?? -1;
      if (t < 0 || t >= 11) continue;
      const id = SLOTS[t]!;
      by[id] = (by[id] ?? 0) + 1;
      here++;
    }
    if (here) { throws += here; seasons.push(season); }
  }
  return { throws, by, seasons: seasons.sort((a, b) => a - b) };
}

/** Each read's share of the throws (null when there were none to count). */
export function readShares<T extends { id: string }>(reads: readonly T[], t: Targets | null): (T & { throws: number; share: number | null })[] {
  return reads.map((r) => {
    const n = t?.by[r.id] ?? 0;
    return { ...r, throws: n, share: t && t.throws ? n / t.throws : null };
  });
}

/** The call to film a play against: the one it faced most (null: no record, so the engine's coordinator calls it). */
export const filmCall = (f: CallsFaced | null, pick?: string): ReturnType<typeof callOfKey> | null => {
  const k = pick ?? f?.calls[0]?.call;
  return k ? callOfKey(k) : null;
};

/** "2031–2040", "2031", or "" (no seasons). */
export const seasonSpan = (s: readonly number[]): string => (!s.length ? '' : s.length === 1 || s[0] === s[s.length - 1] ? String(s[0]) : `${s[0]}–${s[s.length - 1]}`);

/**
 * The defenses Play rep offers on offense: the calls this play faced most (the top `n`, most snapped first), each as
 * the engine's call with its key and share. Empty with no record: the rep then faces the coordinator's call.
 */
export function repCalls(f: CallsFaced | null, n: number = PLAY_RECORD.topCalls): { key: string; share: number; call: ReturnType<typeof callOfKey> }[] {
  return (f?.calls ?? []).slice(0, n).map((c) => ({ key: c.call, share: c.share, call: callOfKey(c.call) }));
}
