/**
 * Running the rules lab from a screen (src/client/lab/run.ts): in workers, on the page, or both when a worker fails
 * part way, the lab comes out the same as `runLab`.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_LAB_CONFIG, LAB_GROUPS, labParts, runLab, runLabPart, type LabConfig } from '../../src/league/lab';
import { runLabHere, type LabReply, type LabRequest } from '../../src/client/lab/run';
import type { LabWorkerLike } from '../../src/client/lab/lab_worker_url';

const CFG: LabConfig = { ...DEFAULT_LAB_CONFIG, snaps: 12 };
const GROUPS = LAB_GROUPS.filter((g) => g.id === 'WR' || g.id === 'CB');
const RULES = { customRules: { list: [{ when: [{ id: 'forwardPass' }], then: { id: 'incomplete' } }] } } as const;

/** A stand-in worker: answers each message (cloned both ways, as between threads) after a tick; `failAfter` answers that many, then errors. */
function fakeWorker(failAfter = Infinity): () => LabWorkerLike {
  let answered = 0;
  return () => {
    const w: LabWorkerLike = {
      onmessage: null, onerror: null, terminate: () => undefined,
      postMessage: (m: unknown) => {
        const q = structuredClone(m) as LabRequest;
        setTimeout(() => {
          if (answered++ >= failAfter) { w.onerror?.(new Error('worker died')); return; }
          const reply: LabReply = { id: q.id, result: runLabPart(q.rules, q.part, q.cfg) };
          w.onmessage?.({ data: structuredClone(reply) } as MessageEvent);
        }, 0);
      },
    };
    return w;
  };
}

describe('the lab from a screen', () => {
  const parts = labParts(GROUPS);
  const want = runLab(RULES as never, CFG, { groups: GROUPS });

  it('in workers, on the page, or a worker failing part way: the same lab', async () => {
    const seen: number[] = [];
    expect(await runLabHere(RULES as never, (d) => seen.push(d), { make: fakeWorker(), cfg: CFG, parts, cores: 3 })).toEqual(want);
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(await runLabHere(RULES as never, undefined, { make: null, cfg: CFG, parts })).toEqual(want);
    expect(await runLabHere(RULES as never, undefined, { make: fakeWorker(2), cfg: CFG, parts, cores: 3 })).toEqual(want);
    expect(await runLabHere(RULES as never, undefined, { make: () => { throw new Error('no workers'); }, cfg: CFG, parts })).toEqual(want);
  });
});
