/**
 * NFL Data in the game: the vendored package's views (vendor/nfl_data, never edited here) filled with this league's
 * own record, never real people or stats. A season's play log comes out of the plays store (what the League sim
 * keeps), src/league/nfldata/remote.ts turns it and the league into the package's model in a worker (or on the main
 * thread where there are none, as in the one-page demo), and the package draws it, themed with the game's tokens.
 */
import { mountNflData, type ModelOutput } from '../../../vendor/nfl_data/index.ts';
import '../../../vendor/nfl_data/styles.css';
import './nfldata.css';
import type { FranchiseState } from '../../franchise';
import { mergeWarehouses, packWarehouse, type PackedWarehouse } from '../../league/playlog';
import type { LeagueSeason } from '../../league/season';
import { carryYear, usableCheckpoint } from '../../league/store/rewind';
import { worldKey } from '../../league/store/chunks';
import { simLabels } from '../../league/nfldata/adapter';
import { runNflDataJob, type NflDataJob, type NflDataReply } from '../../league/nfldata/remote';
import { appBar, emptyState, page } from '../kit';
import { el, render } from '../ui';
import { playsStore, type PlaysStore } from '../plays/store';
import { playsSink } from '../plays/seasons';
import { makeNflDataWorker } from './nfldata_worker_url';
import { rememberModel } from './grade';

export interface NflDataContext {
  /** The franchise as it is now (its league world is the source). */
  state: () => FranchiseState;
  /** The plays store (tests: a memory one). */
  store?: () => Promise<PlaysStore>;
  /** Build on the main thread even where workers exist (tests). */
  noWorker?: boolean;
}

/** Seasons whose full play log is still on this device, newest first. */
export async function seasonsWithRows(store: PlaysStore, f: FranchiseState): Promise<number[]> {
  const world = worldKey(f);
  return (await store.list(world)).filter((m) => m.kind === 'rows').map((m) => m.season).sort((a, b) => b - a);
}

/**
 * The year in progress, if it has weeks played and no finished rows yet: its season (schedule, week, injuries) and
 * the weeks played so far as one play log. Null between seasons, or when its weeks aren't on this device.
 */
export async function seasonInProgress(store: PlaysStore, f: FranchiseState): Promise<{ season: number; live: LeagueSeason; rows: PackedWarehouse } | null> {
  // carryYear: a trade or chart edit while paused re-stamps the checkpoint, as the sim does when it resumes.
  const cp = usableCheckpoint(carryYear(f));
  if (!cp) return null;
  const parts = (await playsSink(store, worldKey(f)).parts(cp.year)).filter((p) => p.week <= cp.week);
  // Every week played must be there (the sim's own resume test), or the records would come out short.
  if (new Set(parts.map((p) => p.week)).size < cp.week) return null;
  return { season: cp.year, live: cp.season, rows: packWarehouse(mergeWarehouses(parts.map((p) => p.log))) };
}

/** Run the job in a worker if there is one, else here; a worker that fails hands the job to the main thread. */
export function buildNflData(job: NflDataJob, noWorker = false): Promise<NflDataReply> {
  const make = noWorker ? null : makeNflDataWorker;
  if (!make) return Promise.resolve(runNflDataJob(job));
  return new Promise((resolve) => {
    let w: ReturnType<typeof make> | null = null;
    const fallback = (): void => { w?.terminate(); resolve(runNflDataJob(job)); };
    try { w = make(); } catch { fallback(); return; }
    w.onmessage = (e: MessageEvent) => { w?.terminate(); resolve(e.data as NflDataReply); };
    w.onerror = fallback;
    w.postMessage(job);
  });
}

/**
 * Mount NFL Data into `root`: pick a season (the newest kept), build its model, draw the views. Returns a teardown.
 */
export function mountNflDataArea(root: HTMLElement, ctx: NflDataContext): () => void {
  let teardown: (() => void) | null = null, gone = false;
  const bar = el('div', { className: 'nd-seasons' });
  const body = el('div', { className: 'nd-body' });
  root.replaceChildren(bar, body);
  const status = (title: string, text?: string): void => { teardown?.(); teardown = null; body.replaceChildren(emptyState('▦', title, text)); };

  let current: Awaited<ReturnType<typeof seasonInProgress>> = null;
  const show = async (store: PlaysStore, season: number, seasons: number[]): Promise<void> => {
    bar.replaceChildren(...(seasons.length > 1 ? seasons.map((s) => {
      const b = el('button', { className: `nd-season${s === season ? ' on' : ''}`, text: String(s) });
      b.type = 'button';
      b.setAttribute('aria-pressed', String(s === season));
      b.addEventListener('click', () => { if (s !== season) void show(store, s, seasons); });
      return b;
    }) : []));
    status(`Building ${season}…`, 'Reading every snap of the season.');
    const live = current?.season === season ? current : null;
    const rows = live ? live.rows : await store.get<PackedWarehouse>({ world: worldKey(ctx.state()), kind: 'rows', season });
    if (gone) return;
    if (!rows) { status('That season’s plays are gone', 'The device’s plays budget made room for newer seasons. Make it again from the League section’s Data tab.'); return; }
    const r = await buildNflData({ franchise: ctx.state(), season, rows, ...(live ? { live: live.live } : {}) }, ctx.noWorker);
    if (gone) return;
    if (!r.ok) { status('The Roster Grader could not read this season', r.error); return; }
    if (!live) rememberModel(ctx.state(), season, r.out);
    draw(r.out, season);
  };

  const draw = (out: ModelOutput, _season: number): void => {
    teardown?.();
    const host = el('div', { className: 'nd-host' });
    host.setAttribute('data-theme', 'dark');
    body.replaceChildren(host);
    teardown = mountNflData(host, out, { source: simLabels(ctx.state().league.name), title: 'Roster Grader' });
  };

  void (async () => {
    try {
      const store = await (ctx.store ?? playsStore)();
      const kept = await seasonsWithRows(store, ctx.state());
      current = await seasonInProgress(store, ctx.state());
      if (current && kept.includes(current.season)) current = null;
      const seasons = current ? [current.season, ...kept] : kept;
      if (gone) return;
      if (!seasons.length) { status('No seasons yet', 'Sim a season in the League section. Every snap it plays fills the Roster Grader: rankings, value, contracts, moves and the week’s matchups.'); return; }
      await show(store, seasons[0]!, seasons);
    } catch (e) {
      if (!gone) status('The Roster Grader could not open', (e as Error).message);
    }
  })();

  return () => { gone = true; teardown?.(); root.replaceChildren(); };
}

/** The Roster Grader as a page under the hub. */
export function openNflData(o: NflDataContext & { backLabel: string; onBack: () => void }): void {
  let stop: (() => void) | null = null;
  const area = el('section', { className: 'nd-area' });
  render(page(appBar({ kicker: o.state().league.name, title: 'Roster Grader', back: { label: o.backLabel, onClick: () => { stop?.(); o.onBack(); } } }), [area], 'nd'));
  stop = mountNflDataArea(area, o);
  window.scrollTo(0, 0);
}
