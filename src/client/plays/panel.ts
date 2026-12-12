/**
 * The League section's Data tab: how much of the device the play log uses, the budget, which seasons still have
 * every play on the device and which can be made again from their snapshot, and each season out to a file (the
 * plays file, or a CSV of every play) or back in. DOM only; numbers and decisions come from src/league/store/.
 */
import { bytesWords, seasonsOf, STORE_CONFIG, type SeasonStatus } from '../../league';
import type { FranchiseState } from '../../franchise';
import { lineageOf } from '../../league/store/chunks';
import { openSaves } from '../franchise/store';
import { toast } from '../kit';
import { el } from '../ui';
import { remakeSeason, rewindChoices, startNewFile, type RewindChoice } from './rewind';
import { downloadCsv, downloadSeason, exportSeason, importSeason } from './seasons';
import { askToPersist, type PlaysStore, type StoreUsage } from './store';

export interface DataTabOptions {
  /** The league's key in the store (`worldKey`). */
  world: string;
  /** The file as it is now (making a season again, starting a new file from it). */
  state: () => FranchiseState;
  /** A new file was saved in `slot` (the host may offer to open it). */
  onNewFile?: (slot: string) => void;
  store: () => Promise<PlaysStore>;
  /** A sim is running (a re-sim waits). */
  busy: () => boolean;
  redraw: () => void;
  /** The Go back in time screen (rewind_screen.ts); when given, this section links to it instead of its own form. */
  rewind?: () => void;
}

const MB = 1024 * 1024;
/** Seasons being made again (year → share done), kept across redraws. */
const remaking = new Map<number, number>();
/** A new file being started (one at a time). */
let starting = false;

/** Re-sim a season (from its snapshot, or chained from the nearest earlier one) and store its rows again. */
async function remake(store: PlaysStore, state: FranchiseState, season: number, onStep: () => void): Promise<void> {
  await remakeSeason(store, state, season, { onProgress: (share) => { remaking.set(season, Math.min(0.99, share)); onStep(); } });
}

/** "Start a new file from here": pick a season (and a week), name the file. */
function rewindSection(store: PlaysStore, o: DataTabOptions, choices: RewindChoice[]): HTMLElement {
  const head = el('h3', { text: 'Start a new file from here' }), box = el('section', { className: 'lg-sec ui-card' }, [head]);
  if (o.rewind) {
    box.replaceChildren(head,
      el('p', { className: 'ui-note', text: `${choices.length ? 'Pick any season on a timeline, then a week.' : 'Sim a season first: a new file can start from any season that has a snapshot.'} Your file stays as it is. A new file starts at that date and plays on from there.` }),
      el('button', { className: 'ghost lg-small-btn', text: '⟲ Go back in time', onClick: o.rewind }),
    );
    return box;
  }
  if (!choices.length) {
    box.replaceChildren(head, el('p', { className: 'ui-note', text: 'Sim a season first: a new file can start from any season that has a snapshot.' }));
    return box;
  }
  const season = el('select', { className: 'lg-file' }) as HTMLSelectElement;
  season.setAttribute('aria-label', 'Season');
  for (const c of choices) { const op = el('option', { text: String(c.season) }) as HTMLOptionElement; op.value = String(c.season); season.appendChild(op); }
  const week = el('select', { className: 'lg-file' }) as HTMLSelectElement;
  week.setAttribute('aria-label', 'Week');
  const weeks = (): void => {
    const c = choices.find((x) => String(x.season) === season.value) ?? choices[0]!;
    week.replaceChildren(...Array.from({ length: c.weeks + 1 }, (_, i) => { const op = el('option', { text: i ? `After week ${i}` : 'Season start' }) as HTMLOptionElement; op.value = String(i); return op; }));
  };
  season.addEventListener('change', weeks);
  weeks();
  const name = el('input', { className: 'lg-file' }) as HTMLInputElement;
  name.type = 'text'; name.maxLength = 40;
  name.setAttribute('aria-label', 'Name of the new file');
  name.placeholder = 'Name of the new file';
  const status = el('p', { className: 'ui-note', text: '' });
  const stop = el('button', { className: 'ghost lg-small-btn', text: 'Stop' });
  stop.hidden = true;
  const start = el('button', { className: 'ghost lg-small-btn', text: 'Start a new file' });
  const go = (): void => {
    if (o.busy() || starting || remaking.size) return void toast('Wait for the sim to finish.', 'bad');
    const s = Number(season.value), w = Number(week.value), label = name.value.trim() || `From ${s}${w ? ` week ${w}` : ''}`;
    starting = true;
    const ctl = new AbortController();
    stop.hidden = false; start.disabled = true;
    stop.onclick = () => ctl.abort();
    status.textContent = w ? `Playing ${s} to week ${w}…` : `Starting from ${s}…`;
    void (async () => {
      const r = await startNewFile(store, await openSaves(), o.state(), {
        season: s, week: w, name: label, savedAt: new Date().toISOString(), signal: ctl.signal,
        onProgress: (p) => { status.textContent = `${p.stage === 'seasons' ? 'Simming on from the nearest snapshot' : p.stage === 'weeks' ? `Playing ${s} to week ${w}` : 'Saving'}… ${Math.round(p.share * 100)}%`; },
      });
      status.textContent = '';
      toast(`"${label}" saved in its own slot. This file is unchanged.`);
      o.onNewFile?.(r.slot);
    })().catch((e: Error) => { status.textContent = ''; toast(ctl.signal.aborted ? 'Stopped: nothing was saved.' : e.message, ctl.signal.aborted ? 'plain' : 'bad'); })
      .finally(() => { starting = false; stop.hidden = true; start.disabled = false; });
  };
  start.addEventListener('click', go);
  box.replaceChildren(head,
    el('p', { className: 'ui-note', text: 'A copy of the league as it was then, saved in a new slot: history, careers, the hall, follows and designs as they stood. Any season works: one without a snapshot is simmed on from the nearest earlier one. This file stays as it is.' }),
    season, week, name, start, stop, status,
  );
  return box;
}

export function dataTab(o: DataTabOptions): HTMLElement {
  const root = el('div', { className: 'lg-data' }, [el('p', { className: 'ui-note', text: 'Reading the play log…' })]);
  void (async () => {
    const store = await o.store();
    const [use, chunks, choices] = await Promise.all([store.usage(), store.list(), rewindChoices(store, o.state()).catch(() => [])]);
    root.replaceChildren(...view(store, use, seasonsOf(chunks, o.world)), rewindSection(store, o, choices));
  })().catch((e: Error) => root.replaceChildren(el('p', { className: 'ui-error', text: `The play log can't be read here: ${e.message}` })));

  function view(store: PlaysStore, u: StoreUsage, seasons: SeasonStatus[]): Node[] {
    const full = seasons.filter((s) => s.rows).length, regen = seasons.filter((s) => !s.rows && s.snapshot).length;
    const meter = el('progress', { className: 'lg-progress' });
    meter.max = u.budget; meter.value = Math.min(u.used, u.budget);
    meter.setAttribute('aria-label', 'Play log storage used');
    const budgets = el('div', { className: 'lg-seg' }, STORE_CONFIG.budgetsMb.map((mb) => {
      const on = Math.round(u.setting / MB) === mb;
      const b = el('button', { className: `lg-choice${on ? ' on' : ''}`, text: mb >= 1000 ? `${mb / 1000} GB` : `${mb} MB`, onClick: () => { void store.setBudget(mb * MB).then((gone) => { if (gone.length) toast(`${gone.length} older season${gone.length === 1 ? '' : 's'} trimmed to snapshots.`); o.redraw(); }); } });
      b.setAttribute('aria-pressed', String(on));
      return b;
    }));
    budgets.setAttribute('role', 'group');
    budgets.setAttribute('aria-label', 'Storage budget');

    const file = el('input', { className: 'lg-file' });
    file.type = 'file'; file.accept = '.json,application/json';
    file.setAttribute('aria-label', 'Import a plays file');
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      if (!f) return;
      void f.text().then((t) => importSeason(store, t)).then((r) => { toast(r.ok ? `Season ${r.season} imported.` : r.error, r.ok ? 'plain' : 'bad'); o.redraw(); });
    });

    const rows = seasons.slice().reverse().map((s) => {
      const share = remaking.get(s.season);
      const what = share !== undefined ? `Playing it again… ${Math.round(share * 100)}%` : s.rows ? `Every play · ${bytesWords(s.bytes)}` : s.snapshot ? `Snapshot · ${bytesWords(s.bytes)} · plays can be made again` : bytesWords(s.bytes);
      const out = async (csv: boolean): Promise<void> => {
        const e = await exportSeason(store, o.world, s.season);
        if (!e) return void toast('Nothing stored for that season.', 'bad');
        if (csv ? !downloadCsv(e) : (downloadSeason(e), false)) toast('Make the plays again first: only the snapshot is on this device.', 'bad');
      };
      const again = (): void => {
        if (o.busy() || remaking.size) return void toast('Wait for the sim to finish.', 'bad');
        remaking.set(s.season, 0); o.redraw();
        void remake(store, o.state(), s.season, () => { if (root.isConnected) o.redraw(); })
          .then(() => toast(`Season ${s.season}: every play is back.`), (e: Error) => toast(e.message, 'bad'))
          .finally(() => { remaking.delete(s.season); o.redraw(); });
      };
      return el('div', { className: 'ui-row lg-data-row' }, [
        el('span', { className: 'cr-year', text: String(s.season) }),
        el('span', { className: 'lg-data-what', text: what }),
        el('span', { className: 'lg-data-btns' }, [
          ...(!s.rows && share === undefined ? [el('button', { className: 'ghost lg-small-btn', text: 'Make again', onClick: again })] : []),
          el('button', { className: 'ghost lg-small-btn', text: 'File', onClick: () => void out(false) }),
          ...(s.rows ? [el('button', { className: 'ghost lg-small-btn', text: 'CSV', onClick: () => void out(true) })] : []),
        ]),
      ]);
    });

    return [
      el('section', { className: 'lg-sec ui-card' }, [
        el('h3', { text: 'Play log on this device' }),
        el('p', { className: 'lg-data-used', text: `${bytesWords(u.used)} of ${bytesWords(u.budget)}` }),
        meter,
        el('p', { className: 'ui-note', text: `${full} season${full === 1 ? '' : 's'} with every play, ${regen} as snapshots. When the budget fills, the oldest seasons' plays are dropped and their snapshots stay: any season played without a change part-way through can be played again exactly.` }),
        ...(u.backend === 'memory' ? [el('p', { className: 'ui-error', text: 'This browser won\'t keep the play log (private mode?): it lasts until the page closes. Export what you want to keep.' })] : []),
        ...(!u.gzip ? [el('p', { className: 'ui-note', text: 'This browser can\'t compress, so seasons take about 3× the room.' })] : []),
        ...(u.quota ? [el('p', { className: 'ui-note', text: `The browser allows this site about ${bytesWords(u.quota)}; the log uses at most half of it.` })] : []),
      ]),
      el('section', { className: 'lg-sec ui-card' }, [
        el('h3', { text: 'Budget' }),
        budgets,
        u.persisted ? el('p', { className: 'ui-note', text: 'The browser keeps this site\'s data when space runs low.' })
          : el('button', { className: 'ghost lg-small-btn', text: 'Ask the browser to keep it', onClick: () => { void askToPersist().then((ok) => { toast(ok ? 'The browser will keep it.' : 'The browser said no (installing the app usually helps).', ok ? 'plain' : 'bad'); o.redraw(); }); } }),
      ]),
      el('section', { className: 'lg-sec lg-bare' }, [
        el('h2', { text: 'Seasons' }),
        rows.length ? el('div', { className: 'ui-list' }, rows) : el('p', { className: 'ui-note', text: 'Sim a season and its plays are kept here.' }),
      ]),
      el('section', { className: 'lg-sec ui-card' }, [
        el('h3', { text: 'Import' }),
        el('p', { className: 'ui-note', text: 'A plays file exported from this game: its season goes back into the log.' }),
        file,
      ]),
    ];
  }
  return root;
}
