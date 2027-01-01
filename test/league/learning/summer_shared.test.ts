/** A summer shared out over threads in small pieces (`shareSummer`, `summerBench`) ends in the same league as one worked straight through. */
import { describe, expect, it } from 'vitest';
import { finishYear, handleSim, newSimWorker, newWorld, pendingJobs, playJob, shareSummer, startYear, withResults, type SimRequest, type YearJob } from '../../../src/league';
import { matrixBench } from '../../../src/league/learning/matrix';
import type { SummerPiece, SummerTask } from '../../../src/league/world';
import { applySandbox } from '../../../src/league/sandbox';
import { smallFranchise } from '../fixtures';
import { TINY } from '../stepper_fixtures';

const season = (learning: object): YearJob => {
  let j = startYear(applySandbox(newWorld(smallFranchise(11), { adaptive: true }), { learning }), TINY);
  while (pendingJobs(j).length) j = withResults(j, pendingJobs(j).map((x) => playJob(j.context, x)));
  return j;
};
/** `n` workers as a browser has them, every message cloned; each task goes to the next one. */
const shared = async (j: YearJob, n: number) => {
  const st = Array.from({ length: n }, newSimWorker), tasks: string[] = [], about = { start: j.start, season: j.season, ruled: j.ruled, cfg: j.cfg };
  const send = (i: number, m: SimRequest) => { const r = handleSim(st[i]!, structuredClone(m)); st[i] = r.state; if (r.reply?.type === 'error') throw new Error(r.reply.message); return r.reply; };
  for (let i = 0; i < n; i++) send(i, { type: 'summer', key: 7, ...about });
  let id = 0;
  const practice = await shareSummer(j, n, async (task: SummerTask): Promise<SummerPiece> => { tasks.push(Object.keys(task)[0]!); const r = send(id % n, { type: 'summerTask', id: id++, key: 7, task })!; if (r.type !== 'summerTask') throw new Error(r.type); return structuredClone(r.piece); });
  // The last step plays nothing itself: every snap it asks for was played by a piece.
  const end = send(0, { type: 'offseason', id: id++, ...about, practice, shared: 7 })!;
  if (end.type !== 'offseason') throw new Error(end.type);
  return { world: end.world, tasks, practice, left: st[0]!.summer };
};

describe('a summer shared out', () => {
  it('is the same league on the new system, whatever the threads', { timeout: 300_000 }, async () => {
    const j = season({ system: 'new', matrix: { enabled: true } }), plain = JSON.stringify(finishYear(j).world);
    for (const n of [2, 3]) {
      const s = await shared(j, n);
      expect(JSON.stringify(s.world)).toBe(plain);
      expect(s.tasks.filter((t) => t === 'look').length).toBe(n);
      expect(s.tasks.filter((t) => t === 'teams').length).toBe(8);
      expect(s.left).toBeUndefined();
    }
  });

  it('and on classic, which has no plays to try', { timeout: 300_000 }, async () => {
    const j = season({}), s = await shared(j, 2);
    expect(JSON.stringify(s.world)).toBe(JSON.stringify(finishYear(j).world));
    expect(new Set(s.tasks)).toEqual(new Set(['teams']));
  });

  it('the matrix asks for its next snaps until it has them all, and for none it has', { timeout: 120_000 }, () => {
    const j = season({ system: 'new', matrix: { enabled: true } }), b = matrixBench(j.start.adaptNew!, { world: j.start, tape: j.season.tape, year: j.season.year + 1, game: j.ruled.game, config: { ...j.context.coaching!.learning!.config } });
    const ahead = new Map<string, number>(b.look().map((s, i) => [s.name, (s.play.length + i) % 3 - 1]));
    let rounds = 0;
    for (let w = b.next(ahead); w.length; w = b.next(ahead)) {
      expect(w.every((s) => !ahead.has(s.name))).toBe(true);
      w.forEach((s, i) => ahead.set(s.name, (i % 5) - 2));
      expect(++rounds).toBeLessThan(40);
    }
    expect(b.next(ahead)).toEqual([]);
  });

  it('a worker asked about a summer it was not given says so', () => {
    const r = handleSim(newSimWorker(), { type: 'summerTask', id: 1, key: 3, task: { look: [0, 1] } }).reply;
    expect(r).toMatchObject({ type: 'error', id: 1 });
  });
});
