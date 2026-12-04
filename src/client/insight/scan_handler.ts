/**
 * The Explore scan worker's work, as a plain handler (no DOM, no worker globals: scan.worker.ts only wires it to
 * messages, and tests call it directly). The page sends each season's index once (`put`), then questions (`ask`);
 * the worker keeps the indexes per source and answers with the warehouse's own `query`, off the main thread.
 */
import { query, type Query, type QueryResult, type SeasonIndex } from '../../league/warehouse';

export type ScanRequest =
  | { type: 'put'; source: string; index: SeasonIndex }
  | { type: 'ask'; id: number; source: string; seasons: number[]; q: Query }
  | { type: 'drop'; source: string };

export type ScanReply =
  | { type: 'answer'; id: number; result: QueryResult; ms: number; seasons: number }
  | { type: 'error'; id: number; error: string };

export interface ScanState { sources: Map<string, Map<number, SeasonIndex>> }
export const newScanState = (): ScanState => ({ sources: new Map() });

export function handleScan(state: ScanState, m: ScanRequest, now: () => number = () => 0): ScanReply | null {
  switch (m.type) {
    case 'put': {
      let s = state.sources.get(m.source);
      if (!s) { s = new Map(); state.sources.set(m.source, s); }
      s.set(m.index.season, m.index);
      return null;
    }
    case 'drop': state.sources.delete(m.source); return null;
    case 'ask': {
      const s = state.sources.get(m.source);
      const idx = m.seasons.map((x) => s?.get(x)).filter((x): x is SeasonIndex => !!x);
      try {
        const t0 = now();
        const result = query(idx, m.q);
        return { type: 'answer', id: m.id, result, ms: now() - t0, seasons: idx.length };
      } catch (e) {
        return { type: 'error', id: m.id, error: e instanceof Error ? e.message : String(e) };
      }
    }
  }
}
