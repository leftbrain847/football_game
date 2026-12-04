/**
 * Reading season indexes for questions the rollups can't answer: a few seasons at a time, yielding to the page
 * between reads so it never freezes, cached per source. Questions go through the warehouse's `answer` (rollups when a
 * cube holds the question, else a scan of the typed arrays; ~1 ms per 10k snaps).
 */
import { answer, cubeFor, type Query, type QueryResult, type SeasonIndex } from '../../league/warehouse';
import type { InsightSource } from '../../league/insight';

export const DATA_UI = {
  /** Seasons read between yields to the page. */
  chunk: 4,
};

const cache = new WeakMap<InsightSource, Map<number, Promise<SeasonIndex | null>>>();
const yieldToPage = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** The indexes of these seasons (those the source has), read a chunk at a time. `progress` gets 0–1. */
export async function indexesFor(src: InsightSource, seasons: readonly number[], progress?: (share: number) => void): Promise<SeasonIndex[]> {
  let m = cache.get(src);
  if (!m) { m = new Map(); cache.set(src, m); }
  const out: SeasonIndex[] = [];
  for (let i = 0; i < seasons.length; i += DATA_UI.chunk) {
    const part = seasons.slice(i, i + DATA_UI.chunk).map((s) => { let p = m!.get(s); if (!p) { p = src.index(s); m!.set(s, p); } return p; });
    for (const x of await Promise.all(part)) if (x) out.push(x);
    progress?.(Math.min(1, (i + DATA_UI.chunk) / Math.max(1, seasons.length)));
    if (i + DATA_UI.chunk < seasons.length) await yieldToPage();
  }
  return out;
}

export interface Answered { result: QueryResult; ms: number; seasons: number }

/** Answer a question: from the rollups when they hold it, else from the indexes of its seasons. */
export async function ask(src: InsightSource, q: Query, progress?: (share: number) => void): Promise<Answered> {
  const rollups = src.rollups(), dict = src.dictionary();
  const seasons = rollups.map((r) => r.season).filter((s) => !q.seasons || (s >= q.seasons.from && s <= q.seasons.to));
  const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);
  const t0 = now();
  if (cubeFor(q)) return { result: answer(q, { rollups, dict }), ms: now() - t0, seasons: seasons.length };
  const indexes = await indexesFor(src, seasons, progress);
  const t1 = now();
  const result = answer(q, { indexes });
  return { result, ms: now() - t1, seasons: indexes.length };
}
