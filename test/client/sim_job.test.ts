import { describe, expect, it } from 'vitest';
import type { FranchiseState } from '../../src/franchise';
import { openPool } from '../../src/client/league/pool';
import { simSeasons, type SimProgress } from '../../src/client/league/sim';
import {
  chipWords, doneWords, historyOf, newSimJob, offersWake, PAUSED_WORDS, pausedWhileHidden, pendingLeft, PICKED_UP_WORDS, readPending, runProgress,
  SIM_JOB, watchStep, type JobEvent, type SimHost, type WatchState,
} from '../../src/client/league/job';
import { mine, standIn, TINY } from './sim_fixtures';

const progress = (o: Partial<SimProgress> = {}): SimProgress => ({ season: 1, seasons: 1, year: 2031, stage: 'season', week: 7, weeks: 18, share: 0.4, secondsLeft: null, ...o });
const watch = (o: Partial<WatchState> = {}): WatchState => ({ running: true, visible: true, hiddenAt: null, hiddenStepAt: null, checkFrom: null, lastProgressAt: 0, ...o });

describe('league sim job: the clock rules', () => {
  it('hidden long enough with no progress was a pause; progress while hidden (a desktop tab) was not', () => {
    expect(pausedWhileHidden(watch({ hiddenAt: 0 }), SIM_JOB.minHiddenMs)).toBe(true);
    expect(pausedWhileHidden(watch({ hiddenAt: 0 }), SIM_JOB.minHiddenMs - 1)).toBe(false);
    expect(pausedWhileHidden(watch({ hiddenAt: 0, hiddenStepAt: 1_000 }), 60_000)).toBe(false);
    // A frozen page wakes to its workers' queued answers all at once: that burst isn't running in the background.
    expect(pausedWhileHidden(watch({ hiddenAt: 0, hiddenStepAt: 60_000 - SIM_JOB.burstMs }), 60_000)).toBe(true);
    expect(pausedWhileHidden(watch({ hiddenAt: 0, running: false }), 60_000)).toBe(false);
  });

  it('back from a pause: carried on by itself says resumed; nothing within the check starts again from the last saved week', () => {
    const w = watch({ checkFrom: 10_000, lastProgressAt: 5_000 });
    expect(watchStep(w, 10_000 + SIM_JOB.resumeCheckMs - 1)).toEqual({ act: 'wait' });
    expect(watchStep(w, 10_000 + SIM_JOB.resumeCheckMs)).toEqual({ act: 'restart', why: 'background' });
    expect(watchStep({ ...w, lastProgressAt: 10_500 }, 11_000)).toEqual({ act: 'resumed', why: 'background' });
  });

  it('a stall only counts while the page shows and the run is on', () => {
    expect(watchStep(watch({ lastProgressAt: 0 }), SIM_JOB.stallMs)).toEqual({ act: 'restart', why: 'stall' });
    expect(watchStep(watch({ lastProgressAt: 0 }), SIM_JOB.stallMs - 1)).toEqual({ act: 'wait' });
    expect(watchStep(watch({ lastProgressAt: 0, visible: false }), 10 * SIM_JOB.stallMs)).toEqual({ act: 'wait' });
    expect(watchStep(watch({ lastProgressAt: 0, running: false }), 10 * SIM_JOB.stallMs)).toEqual({ act: 'wait' });
  });

  it('a leg reports as the whole run: season 2 of 5 after 1 done, share of the run', () => {
    const p = runProgress(progress({ season: 1, seasons: 4, share: 0.25 }), 1, 5);
    expect(p.season).toBe(2);
    expect(p.seasons).toBe(5);
    expect(p.share).toBeCloseTo(0.4, 10);
  });

  it('chip and end words', () => {
    expect(chipWords(progress())).toBe('Simming 2031 · wk 7');
    expect(chipWords(progress({ stage: 'playoffs' }))).toBe('Simming 2031 · playoffs');
    expect(chipWords(null)).toBe('Simming the league');
    expect(doneWords({ seasons: 5, stopped: false })).toBe('Done: 5 seasons played.');
    expect(doneWords({ seasons: 1, stopped: true })).toMatch(/^Stopped\. 1 season kept\./);
    expect(doneWords({ seasons: 0, stopped: true, error: 'x' })).toBe('The sim stopped: x');
    expect(offersWake(1)).toBe(false);
    expect(offersWake(SIM_JOB.wakeOfferSeasons)).toBe(true);
  });

  it('an unfinished run as written down: checked on read, and how many seasons it still has', () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    expect(readPending(s)).toBeNull();
    m.set(SIM_JOB.pendingKey, '{"world":"league-1","until":"3"}');
    expect(readPending(s)).toBeNull();
    m.set(SIM_JOB.pendingKey, 'not json');
    expect(readPending(s)).toBeNull();
    m.set(SIM_JOB.pendingKey, '{"world":"league-1","until":3}');
    const p = readPending(s);
    expect(p).toEqual({ world: 'league-1', until: 3 });
    const f = mine();
    expect(pendingLeft(p, 'league-1', f)).toBe(3 - historyOf(f));
    expect(pendingLeft(p, 'league-2', f)).toBe(0);
  });
});

/** A job over a tiny league in stand-in workers; the host keeps the franchise and every save. */
function rig(start: FranchiseState, clock = { t: 0 }) {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  const job = newSimJob({
    now: () => clock.t,
    sim: simSeasons,
    options: async () => ({ config: TINY, workers: 2, pool: (n: number) => openPool(n, standIn([])) }),
    storage,
  });
  let state = start;
  const saves: FranchiseState[] = [], events: JobEvent[] = [];
  const host: SimHost = { world: 'league-test', state: () => state, save: async (next) => { state = next; saves.push(next); } };
  job.on((e) => events.push(e));
  return { job, host, saves, events, mem, storage, clock, state: () => state };
}

describe('league sim job: picked up again, the same league', () => {
  // The reference: one season on the main thread, start to finish.
  let reference: string | null = null;
  const ref = async (): Promise<string> => {
    if (reference) return reference;
    let out: FranchiseState | null = null;
    await simSeasons(mine(), 1, () => {}, async (f) => { out = f; }, { config: TINY, workers: 0 }).done;
    reference = JSON.stringify(out);
    return reference;
  };

  it('back from the background mid-season: a new leg from the last saved week, the same season bit for bit, said once', async () => {
    const r = rig(mine());
    let restarted = false;
    r.job.on((e) => {
      // After the first saved week: the page hid with no progress, then showed; nothing came within the check.
      if (!restarted && e.type === 'progress' && r.saves.length === 1) {
        restarted = true;
        r.job.hidden(); r.clock.t += SIM_JOB.minHiddenMs; r.job.shown();
        r.clock.t += SIM_JOB.resumeCheckMs; r.job.tick();
      }
    });
    expect(r.job.start(r.host, 1)).toBe(true);
    expect(r.job.busy('league-test')).toBe(true);
    expect(readPending(r.storage)).toEqual({ world: 'league-test', until: historyOf(mine()) + 1 });
    await r.job.settled();
    expect(restarted).toBe(true);
    const said = r.events.filter((e) => e.type === 'resumed');
    expect(said).toEqual([{ type: 'resumed', why: 'background', words: PAUSED_WORDS }]);
    expect(r.events.at(-1)).toEqual({ type: 'done', seasons: 1, stopped: false });
    expect(JSON.stringify(r.state())).toBe(await ref());
    expect(r.mem.size).toBe(0);
    expect(r.job.busy()).toBe(false);
  }, 300_000);

  it('a page that was closed mid-season: its franchise opens, the run is picked up from the saved week, the same season', async () => {
    const a = rig(mine());
    let at: FranchiseState | null = null, pending: string | null = null;
    a.job.on((e) => {
      if (!at && e.type === 'progress' && a.saves.length === 1) { at = a.state(); pending = a.mem.get(SIM_JOB.pendingKey) ?? null; a.job.stop(); }
    });
    a.job.start(a.host, 1);
    await a.job.settled();
    expect(at).not.toBeNull();
    // The page died here: what it had written down is what the next one finds.
    const b = rig(at!);
    b.mem.set(SIM_JOB.pendingKey, pending!);
    expect(b.job.resumePending({ ...b.host, world: 'elsewhere' })).toBe(false);
    expect(b.job.resumePending(b.host)).toBe(true);
    await b.job.settled();
    expect(b.events.find((e) => e.type === 'resumed')).toEqual({ type: 'resumed', why: 'reopened', words: PICKED_UP_WORDS });
    expect(JSON.stringify(b.state())).toBe(await ref());
  }, 300_000);

  it('stop: the run ends stopped, nothing more is saved, and nothing is written down to pick up', async () => {
    const r = rig(mine());
    r.job.start(r.host, 2);
    expect(r.job.start(r.host, 1)).toBe(false);
    r.job.stop();
    await r.job.settled();
    expect(r.events.at(-1)).toMatchObject({ type: 'done', stopped: true, seasons: 0 });
    expect(r.saves).toEqual([]);
    expect(r.mem.size).toBe(0);
  }, 60_000);
});
