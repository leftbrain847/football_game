/**
 * The app's one league sim job (job.ts) wired to the browser: the plays store as its sink, the page's visibility
 * (hidden pages are paused by the browser; back from one, the run carries on or starts again from the last saved
 * week, and says so once), a timer that watches for a stalled run, the screen wake lock (opt-in, ../wake_lock.ts),
 * the shell's chip ("Simming 2031 · wk 7 ▸", opens the League section) and a toast when a run ends or is picked up.
 */
import { toast } from '../kit';
import { setShellChip } from '../shell/shell';
import { holdWake, wakeWanted, type WakeHold } from '../wake_lock';
import { playsSink } from '../plays/seasons';
import { playsStore } from '../plays/store';
import { chipWords, newSimJob, SIM_JOB, type SimJob } from './job';
import { simSeasons } from './sim';
import { noteSimmed } from './what_changed';
import { leagueOf } from '../../league/saved';

const storage = (): Storage | null => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };

let job: SimJob | null = null;
let wake: WakeHold | null = null;

/** Keep the screen on for the run in progress (the user just said yes). */
export function holdWakeForSim(): void {
  if (!job?.busy() || wake) return;
  wake = holdWake();
}

/** The app's league sim (made on first use). */
export function leagueSim(): SimJob {
  if (job) return job;
  const j = newSimJob({
    now: () => performance.now(),
    sim: simSeasons,
    // Every season's plays go to the play log on this device (the Data tab); a store that won't open loses only the log.
    options: async (world) => { try { return { sink: playsSink(await playsStore(), world) }; } catch { return {}; } },
    storage: storage(),
  });
  job = j;
  let timer: ReturnType<typeof setInterval> | null = null;
  const chip = (): void => {
    const v = j.view();
    setShellChip(v.running ? { text: chipWords(v.progress), label: `${chipWords(v.progress)}. Open the league.`, onOpen: () => j.open() } : null);
  };
  j.on((e) => {
    if (e.type === 'start') {
      timer ??= setInterval(() => j.tick(), SIM_JOB.tickMs);
      if (wakeWanted()) { wake?.release(); wake = holdWake(); }
    }
    if (e.type === 'resumed') toast(e.words, 'plain', 4000);
    // Each simmed season joins the What changed card (the hub shows it until dismissed; the League panel at the run's end).
    if (e.type === 'season') {
      const world = j.view().world, last = leagueOf(e.state)?.history.at(-1);
      if (world && last) noteSimmed(world, last.year);
    }
    if (e.type === 'done') {
      if (timer) clearInterval(timer);
      timer = null;
      wake?.release(); wake = null;
      toast(`${j.view().note}${e.seasons && !e.error ? ' What changed is on your hub.' : ''}`, e.error ? 'bad' : 'plain', 4000);
    }
    chip();
  });
  if (typeof document !== 'undefined') {
    const vis = (): void => { if (document.visibilityState === 'hidden') j.hidden(); else j.shown(); };
    document.addEventListener('visibilitychange', vis);
    // iOS: pagehide/pageshow come with the app switcher and the back-forward cache; Chrome: freeze/resume.
    window.addEventListener('pagehide', () => j.hidden());
    window.addEventListener('pageshow', () => { if (document.visibilityState !== 'hidden') j.shown(); });
    document.addEventListener('freeze', () => j.hidden());
    document.addEventListener('resume', () => { if (document.visibilityState !== 'hidden') j.shown(); });
  }
  return j;
}
