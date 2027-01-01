/**
 * "Go back in time": one screen to start a new file from any point in a league's past (J, 2026-12-04: "I don't see how
 * to rewind a franchise to date x"). A timeline of seasons, newest first, each with its champion and your record so
 * you know where you are; pick one, pick a week, name the new file, Start. Seasons with no starting point stay on the
 * timeline, greyed, with why. Progress and Stop while it runs; when it's saved: open the new file or stay. The rows,
 * weeks and name are pure (src/league/store/timeline.ts); the work is ./rewind.ts. DOM only, text as text.
 */
import { leagueOf, usableCheckpoint } from '../../league';
import type { FranchiseState } from '../../franchise';
import { anyRewindable, defaultFileName, pickRow, REWIND_WORDS, rewindTimeline, weekChoices, weeksDiffer, type TimelineRow } from '../../league/store/timeline';
import { teamName } from '../../teams';
import { button, skeleton } from '../ds/components';
import { appBar, emptyState, hero, page, toast } from '../kit';
import { el, render } from '../ui';
import { openSaves } from '../franchise/store';
import { rewindChoices, startNewFile, type RewindProgress } from './rewind';
import { playsStore } from './store';
import { followedLines } from '../tips/followed';
import { tipBox } from '../tips/wait';
import './rewind.css';

export interface RewindScreenOptions {
  /** The file as it is now. */
  state: () => FranchiseState;
  /** The season to open on (a season page's "Rewind to here"); absent: the newest one it can go back to. */
  season?: number | null;
  onBack: () => void;
  backLabel: string;
  /** A sim is running (starting waits for it). */
  busy?: () => boolean;
  /** Open the new file (its slot); absent: only "Stay here". */
  openFile?: (slot: string) => void;
}

/** A new file being started (one at a time, kept across leaving the screen). */
let job: { ctl: AbortController; label: string; text: string; share: number; listeners: Set<() => void> } | null = null;

const stageWords = (p: RewindProgress, week: number): string => (p.stage === 'seasons'
  ? 'Simming on from the nearest starting point'
  : p.stage === 'weeks' ? `Playing ${p.season} to week ${week}` : 'Saving the new file');

export function openRewind(o: RewindScreenOptions): void {
  const s0 = o.state();
  const team = s0.league.teams.find((t) => t.id === s0.userTeamId);
  const tname = team ? teamName(team) : s0.league.name;
  const body = el('div', { className: 'rw-body' }, [skeleton(5, 'Reading the league\'s past')]);
  render(page(appBar({ kicker: tname, title: 'Go back in time', back: { label: o.backLabel, onClick: o.onBack } }), [
    hero('Go back in time', REWIND_WORDS.stays),
    body,
  ], 'lg rw'));
  window.scrollTo(0, 0);

  void (async () => {
    const st = o.state();
    const choices = await playsStore().then((store) => rewindChoices(store, st)).catch(() => null);
    const l = leagueOf(st);
    const now = l ? usableCheckpoint(st) : null;
    const rows = rewindTimeline({
      history: l?.history ?? [], current: st.clock.year, playedWeeks: now?.week ?? 0, changedNow: !!now && now.from === undefined, user: st.userTeamId,
      teamName: (id) => { const t = st.league.teams.find((x) => x.id === id); return t ? teamName(t) : id; }, choices,
    });
    if (body.isConnected) body.replaceChildren(...view(rows));
  })();

  function view(rows: TimelineRow[]): Node[] {
    let at = pickRow(rows, o.season ?? null);
    let week = 0, edited = false;
    const none = !anyRewindable(rows);

    // 2. the point in the season, 3. the name
    const weekSel = el('select', { className: 'rw-select' }) as HTMLSelectElement;
    weekSel.setAttribute('aria-label', 'When in the season');
    const name = el('input', { className: 'rw-input' }) as HTMLInputElement;
    name.type = 'text'; name.maxLength = 40;
    name.setAttribute('aria-label', 'Name of the new file');
    name.addEventListener('input', () => { edited = name.value.trim() !== ''; });
    const pointHead = el('h3', { text: '' });
    const differ = el('p', { className: 'ui-note' });
    differ.setAttribute('aria-live', 'polite');
    const sayDiffer = (): void => { const t = weeksDiffer(at, week); differ.textContent = t ?? ''; differ.hidden = !t; };
    const fillName = (): void => { if (!edited && at) name.value = defaultFileName(tname, at.season, week); };
    const fillWeeks = (): void => {
      week = 0;
      weekSel.replaceChildren(...(at ? weekChoices(at) : []).map((w) => { const op = el('option', { text: w.label }) as HTMLOptionElement; op.value = String(w.week); return op; }));
      weekSel.disabled = !at?.rewindable;
      pointHead.textContent = at ? `2. When in ${at.season}` : '2. When';
      fillName();
      sayDiffer();
    };
    weekSel.addEventListener('change', () => { week = Number(weekSel.value); fillName(); sayDiffer(); });

    // 1. the timeline
    const rowEls = rows.map((r) => {
      const b = el('button', { className: `ui-row rw-season${r.rewindable ? '' : ' off'}`, onClick: () => { if (!r.rewindable) return; at = r; mark(); fillWeeks(); syncStart(); } }, [
        el('span', { className: 'rw-year', text: String(r.season) }),
        el('span', { className: 'ui-row-main' }, [
          el('span', { className: 'ui-row-title', text: r.line }),
          ...(r.why ? [el('span', { className: 'ui-row-sub rw-why', text: r.why })] : []),
        ]),
        el('span', { className: 'rw-pick', text: '' }),
      ]);
      b.setAttribute('aria-disabled', String(!r.rewindable));
      return { r, b };
    });
    const mark = (): void => {
      for (const { r, b } of rowEls) {
        const on = at?.season === r.season && r.rewindable;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
        b.lastElementChild!.textContent = on ? '✓' : '';
      }
    };

    // Start, progress, Stop, and what to do when it's saved
    const status = el('p', { className: 'ui-note rw-status', text: '' });
    status.setAttribute('aria-live', 'polite');
    const bar = el('progress', { className: 'lg-progress rw-progress' });
    bar.max = 1; bar.hidden = true;
    bar.setAttribute('aria-label', 'Progress');
    const start = button('Start the new file', () => go(), 'primary', 'rw-start');
    const stop = button('Stop', () => job?.ctl.abort(), 'secondary', 'rw-stop');
    stop.hidden = true;
    const done = el('div', { className: 'rw-done' });
    done.hidden = true;
    const syncStart = (): void => { start.disabled = !at?.rewindable || !!job; };
    const tips = el('div', { className: 'rw-tips' });
    const showJob = (): void => {
      const on = !!job;
      if (!on) tips.replaceChildren();
      else if (!tips.firstElementChild) tips.appendChild(tipBox(() => followedLines(o.state())));
      stop.hidden = !on; bar.hidden = !on; syncStart();
      if (job) { status.textContent = job.text; bar.value = job.share; }
    };
    if (job) job.listeners.add(showJob);

    const go = (): void => {
      if (!at?.rewindable || job) return;
      if (o.busy?.()) return void toast('Wait for the sim to finish.', 'bad');
      const season = at.season, w = week, label = name.value.trim() || defaultFileName(tname, season, w);
      const ctl = new AbortController();
      const mine = { ctl, label, text: w ? `Playing ${season} to week ${w}…` : `Starting from ${season}…`, share: 0, listeners: new Set([showJob]) };
      job = mine;
      done.hidden = true;
      const tell = (): void => { for (const f of mine.listeners) f(); };
      tell();
      void (async () => {
        const r = await startNewFile(await playsStore(), await openSaves(), o.state(), {
          season, week: w, name: label, savedAt: new Date().toISOString(), signal: ctl.signal,
          onProgress: (p) => { mine.share = p.share; mine.text = `${stageWords(p, w)}… ${Math.round(p.share * 100)}%`; tell(); },
        });
        job = null;
        tell();
        status.textContent = '';
        if (!done.isConnected) return void toast(`"${label}" saved in its own slot. This file is unchanged.`);
        done.replaceChildren(
          el('p', { className: 'rw-done-title', text: `"${label}" is saved in its own slot.` }),
          el('p', { className: 'ui-note', text: 'This file is unchanged.' }),
          el('div', { className: 'rw-done-btns' }, [
            ...(o.openFile ? [button('Open the new file', () => o.openFile!(r.slot), 'primary')] : []),
            button('Stay here', () => { done.hidden = true; }, 'secondary'),
          ]),
        );
        done.hidden = false;
        done.scrollIntoView?.({ block: 'nearest' });
      })().catch((e: Error) => {
        job = null;
        tell();
        status.textContent = ctl.signal.aborted ? 'Stopped: nothing was saved.' : e.message;
      });
    };

    mark();
    fillWeeks();
    showJob();
    return [
      ...(none ? [emptyState('⟲', 'Nothing to go back to yet', REWIND_WORDS.none)] : []),
      el('section', { className: 'lg-sec lg-bare' }, [el('h2', { text: '1. Pick a season' }), el('div', { className: 'ui-list rw-timeline' }, rowEls.map((x) => x.b))]),
      ...(none ? [] : [
        el('section', { className: 'lg-sec ui-card' }, [pointHead, weekSel, differ]),
        el('section', { className: 'lg-sec ui-card' }, [el('h3', { text: '3. Name the new file' }), name]),
        el('section', { className: 'lg-sec rw-go' }, [el('div', { className: 'rw-go-btns' }, [start, stop]), bar, status, tips, done]),
      ]),
    ];
  }
}
