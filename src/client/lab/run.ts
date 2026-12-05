/**
 * Running the rules lab from a screen: its parts (src/league/lab `labParts`) dealt to a few lab workers (lab.worker.ts)
 * in parallel, or, with no workers (the sprint demo) or when one fails, played on the page a part at a time with a
 * pause between parts so the page paints. Same result either way: a part is pure. The standard rules' lab never
 * changes, so it is worked out once per page and kept.
 */
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { DEFAULT_LAB_CONFIG, foldLab, labParts, runLabPart, rulesKey, type LabConfig, type LabPart, type LabPartResult, type LabResult } from '../../league/lab';
import { makeLabWorker, type LabWorkerLike } from './lab_worker_url';

export const LAB_RUN = {
  /** Workers: one per core but one, between these. */
  minWorkers: 1,
  maxWorkers: 4,
  fallbackCores: 2,
};

export type LabProgress = (done: number, of: number) => void;

/** What a lab worker is sent and answers (lab.worker.ts). */
export interface LabRequest { id: number; rules: DeepPartial<GameConfig>; part: LabPart; cfg: LabConfig }
export interface LabReply { id: number; result?: LabPartResult; error?: string }

export interface LabRunOptions {
  /** How to make a worker (null: none, play on the page). */
  make?: (() => LabWorkerLike) | null;
  cfg?: LabConfig;
  /** Only these parts (the base must be among them). */
  parts?: readonly LabPart[];
  /** Cores to plan for (default: the browser's count). */
  cores?: number;
}

const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** Play the parts on the page, one at a time (the page paints between them). */
async function onPage(rules: DeepPartial<GameConfig>, parts: readonly LabPart[], cfg: LabConfig, done: LabPartResult[], tick: () => void): Promise<void> {
  for (const p of parts) {
    await pause();
    done.push(runLabPart(rules, p, cfg));
    tick();
  }
}

/** Play the parts in workers; resolves with the parts a failed worker left undone (to be played on the page). */
function inWorkers(rules: DeepPartial<GameConfig>, parts: readonly LabPart[], cfg: LabConfig, make: () => LabWorkerLike, cores: number | undefined, done: LabPartResult[], tick: () => void): Promise<LabPart[]> {
  const size = Math.max(LAB_RUN.minWorkers, Math.min(LAB_RUN.maxWorkers, (cores || LAB_RUN.fallbackCores) - 1, parts.length));
  let workers: LabWorkerLike[];
  try { workers = Array.from({ length: size }, () => make()); } catch { return Promise.resolve([...parts]); }
  const queue = parts.map((part, id) => ({ id, part })), finished = new Set<number>();
  return new Promise((resolve) => {
    let idle = 0, ended = false;
    const end = (): void => {
      if (ended) return;
      ended = true;
      for (const w of workers) w.terminate();
      resolve(parts.filter((_, id) => !finished.has(id)));
    };
    const next = (w: LabWorkerLike): void => {
      const job = queue.shift();
      if (!job) { if (++idle === workers.length) end(); return; }
      w.onmessage = (e: MessageEvent<LabReply>) => {
        if (ended) return;
        if (!e.data.result) { end(); return; }
        done.push(e.data.result);
        finished.add(e.data.id);
        tick();
        next(w);
      };
      w.onerror = () => end();
      const m: LabRequest = { id: job.id, rules, part: job.part, cfg };
      w.postMessage(m);
    };
    for (const w of workers) next(w);
  });
}

/** The lab under `rules`, in workers where there are any (what's left of a failed worker's share on the page). */
export async function runLabHere(rules: DeepPartial<GameConfig>, onProgress?: LabProgress, o: LabRunOptions = {}): Promise<LabResult> {
  const cfg = o.cfg ?? DEFAULT_LAB_CONFIG, parts = o.parts ?? labParts(), make = o.make === undefined ? makeLabWorker : o.make;
  const done: LabPartResult[] = [];
  const tick = (): void => onProgress?.(done.length, parts.length);
  const cores = o.cores ?? (typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined);
  const left = make ? await inWorkers(rules, parts, cfg, make, cores, done, tick) : parts;
  await onPage(rules, left, cfg, done, tick);
  return foldLab(done);
}

let standard: Promise<LabResult> | null = null;
/** The standard rules' lab (once per page). */
export function standardLabHere(onProgress?: LabProgress): Promise<LabResult> {
  standard ??= runLabHere({}, onProgress).catch((e: unknown) => { standard = null; throw e; });
  return standard;
}

/**
 * The lab under `rules` and under the standard rules (`known`: the standard one already on file), progress over
 * both. Rules at the standard: one lab, both sides the same.
 */
export async function labPair(rules: DeepPartial<GameConfig>, known: LabResult | null, onProgress?: LabProgress): Promise<{ here: LabResult; standard: LabResult }> {
  const bent = rulesKey(rules) !== rulesKey({});
  const n = labParts().length, legs = (known ? 0 : 1) + (bent ? 1 : 0);
  let leg = 0;
  const prog = (d: number): void => onProgress?.(leg * n + d, Math.max(1, legs) * n);
  const std = known ?? (await standardLabHere(prog));
  if (!known) leg++;
  const here = bent ? await runLabHere(rules, prog) : std;
  return { here, standard: std };
}
