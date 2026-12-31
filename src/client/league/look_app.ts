/**
 * The app's one Look ahead (./look.ts) wired to the browser: the copies' own database, the league sim's workers, the
 * page's visibility, the real league's sim (the look waits for it), the shell's chip and a toast when it is done.
 */
import { toast } from '../kit';
import { setShellChip } from '../shell/shell';
import { playsSink } from '../plays/seasons';
import { openPlaysStore, playsStore, type PlaysStore } from '../plays/store';
import { whistle } from '../game/live_play';
import { STORE_CONFIG } from '../../league/store/chunks';
import { holdWake, wakeWanted, type WakeHold } from '../wake_lock';
import { SIM_JOB } from './job';
import { leagueSim } from './job_app';
import { LOOK_JOB, leftOver, newLookJob, readLook, type LookJob, type LookRecord } from './look';
import { openPool, poolSize } from './pool';
import { simSeasons } from './sim';
import { makeSimWorker } from './sim_worker_url';

const storage = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

/** The look written down on this device, if any, without starting anything. */
export const lookOnFile = (): LookRecord | null => readLook(storage());

/** There is a look, or copies of one, for an opening franchise to see to. */
export const lookWaits = (): boolean => !!lookOnFile() || leftOver(storage());

/** A look needs workers: on the page's own thread it would freeze the game you are playing. */
export const lookWorks = (): boolean => makeSimWorker !== null;
/** One worker fewer than the league's own sim takes: you are using the app meanwhile. */
export const lookWorkers = (cores: number | undefined): number => Math.max(1, poolSize(cores) - 1);

let copies: Promise<PlaysStore> | null = null, job: LookJob | null = null, wake: WakeHold | null = null;
let openPage: () => void = () => {};
/** What a tap on the chip opens (the franchise that is open sets it: its League rules). */
export const onLookChip = (open: () => void): void => { openPage = open; };

export const LOOK_CHIP = { going: (done: number): string => `Looking ahead · ${done}%`, ready: 'Look ahead is ready' };

export function lookAhead(): LookJob {
  if (job) return job;
  let free: (() => void) | null = null;
  const sim = leagueSim();
  const j = newLookJob({
    now: () => performance.now(), sim: simSeasons, workers: lookWorkers(typeof navigator === 'undefined' ? undefined : navigator.hardwareConcurrency),
    pool: openPool, storage: storage(), quiet: whistle,
    store: () => (copies ??= openPlaysStore({ config: { ...STORE_CONFIG, db: LOOK_JOB.db }, storage: null })),
    parts: async (world, year) => playsSink(await playsStore(), world).parts(year),
    // One tab at a time plays it (where the browser has locks).
    claim: () => new Promise((ok) => {
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      if (!locks) { ok(true); return; }
      locks.request(LOOK_JOB.db, { ifAvailable: true }, (l) => { ok(!!l); return l ? new Promise<void>((done) => { free = done; }) : undefined; }).catch(() => ok(true));
    }),
    release: () => { free?.(); free = null; },
  });
  job = j;
  let timer: ReturnType<typeof setInterval> | null = null;
  const chip = (): void => {
    // The real league's sim has the chip while it runs.
    if (sim.busy()) return;
    const v = j.view(), r = v.record;
    const text = v.live ? LOOK_CHIP.going(Math.floor(v.share * 100)) : r?.state === 'done' && !r.seen ? LOOK_CHIP.ready : null;
    setShellChip(text ? { text, label: `${text}. Open it.`, onOpen: () => openPage() } : null);
  };
  const live = (): void => {
    const on = j.view().live;
    if (on) { timer ??= setInterval(() => j.tick(), SIM_JOB.tickMs); if (wakeWanted()) wake ??= holdWake(); } else { if (timer) clearInterval(timer); timer = null; wake?.release(); wake = null; }
    chip();
  };
  j.hold(sim.busy());
  sim.on((e) => { if (e.type === 'start') j.hold(true); if (e.type === 'done') { j.hold(false); chip(); } });
  j.on((e) => { live(); if (e.type === 'done') toast('Look ahead is done. It changed nothing in your league.', 'plain', 4000); if (e.type === 'elsewhere') toast('Another tab is looking ahead: do it there.', 'plain', 4000); if (e.type === 'gone') toast(`Look ahead: ${e.note}`, 'plain', 6000); });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') j.hidden(); else j.shown(); });
    window.addEventListener('pagehide', () => j.hidden());
    window.addEventListener('pageshow', () => { if (document.visibilityState !== 'hidden') j.shown(); });
  }
  // A look finished before this visit, not opened yet.
  chip();
  return j;
}

/** The screen was just asked to stay on. */
export const lookWake = (): void => { if (job?.view().live) wake ??= holdWake(); };
