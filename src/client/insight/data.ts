/**
 * Reading season indexes for questions the rollups can't answer: a few seasons at a time, yielding to the page
 * between reads so it never freezes, cached per source. Questions go through the warehouse's `answer` (rollups when a
 * cube holds the question, else a scan of the typed arrays; ~1 ms per 10k snaps). Scans run in a worker module file
 * (scan.worker.ts) when the build has one; the indexes go to it once each; no worker, or it fails: on the page.
 */
import { answer, cubeFor, type Query, type QueryResult, type SeasonIndex } from '../../league/warehouse';
import type { InsightSource } from '../../league/insight';
import type { ScanReply } from './scan_handler';
import { makeScanWorker, type ScanWorkerLike } from './scan_worker_url';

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

/** An answer, how long the count took, over how many seasons, and where it ran (a cube, the worker, the page). */
export interface Answered { result: QueryResult; ms: number; seasons: number; via?: 'worker' | 'page' }

/** Answer a question: from the rollups when they hold it, else from the indexes of its seasons. */
export async function ask(src: InsightSource, q: Query, progress?: (share: number) => void): Promise<Answered> {
  const rollups = src.rollups(), dict = src.dictionary();
  const seasons = rollups.map((r) => r.season).filter((s) => !q.seasons || (s >= q.seasons.from && s <= q.seasons.to));
  const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);
  const t0 = now();
  if (cubeFor(q)) return { result: answer(q, { rollups, dict }), ms: now() - t0, seasons: seasons.length };
  const indexes = await indexesFor(src, seasons, progress);
  const w = scanWorker();
  if (w) {
    try { return { ...(await w.ask(src, indexes, q)), via: 'worker' }; } catch { broken = true; }
  }
  const t1 = now();
  const result = answer(q, { indexes });
  return { result, ms: now() - t1, seasons: indexes.length, via: 'page' };
}

// --- the scan worker --------------------------------------------------------------------------------------------

interface ScanClient { ask(src: InsightSource, indexes: readonly SeasonIndex[], q: Query): Promise<Answered> }
let client: ScanClient | null = null, broken = false;
const tokens = new WeakMap<InsightSource, string>();
let nextToken = 0;

/** The page's one scan worker (made on first need), or null when there is none or it failed. */
function scanWorker(): ScanClient | null {
  if (broken || !makeScanWorker) return null;
  if (client) return client;
  let w: ScanWorkerLike;
  try { w = makeScanWorker(); } catch { broken = true; return null; }
  const waiting = new Map<number, { ok: (a: Answered) => void; fail: (e: Error) => void }>();
  const sent = new WeakMap<InsightSource, Set<number>>();
  let id = 0;
  w.onmessage = (e: MessageEvent) => {
    const m = e.data as ScanReply, p = waiting.get(m.id);
    if (!p) return;
    waiting.delete(m.id);
    if (m.type === 'answer') p.ok({ result: m.result, ms: m.ms, seasons: m.seasons }); else p.fail(new Error(m.error));
  };
  w.onerror = () => { broken = true; for (const p of waiting.values()) p.fail(new Error('scan worker failed')); waiting.clear(); w.terminate(); client = null; };
  client = {
    ask(src, indexes, q) {
      let tok = tokens.get(src);
      if (!tok) { tok = `${src.id}#${nextToken++}`; tokens.set(src, tok); }
      let have = sent.get(src);
      if (!have) { have = new Set(); sent.set(src, have); }
      for (const idx of indexes) if (!have.has(idx.season)) { w.postMessage({ type: 'put', source: tok, index: idx }); have.add(idx.season); }
      const n = ++id;
      return new Promise<Answered>((ok, fail) => {
        waiting.set(n, { ok, fail });
        w.postMessage({ type: 'ask', id: n, source: tok, seasons: indexes.map((x) => x.season), q });
      });
    },
  };
  return client;
}
