/**
 * "Try it" at a size, on the page (the counting is `src/league/sandbox/tryrun.ts`): the run played a slice at a time
 * so the page keeps answering (1,000 snaps is several seconds of football), then what changed over the run as
 * charts by window (the insight charts, `viz/charts.ts`): the calls that moved most, points a snap, how often the
 * rule fired, and the coverages when they moved. `tryItView` also draws the quick check, with its film. DOM only; text
 * goes in as text.
 */
import type { TryItResult } from '../../league/sandbox/tryit';
import type { TryLine, TryRun, TryRunResult } from '../../league/sandbox/tryrun';
import { fmtInt } from '../ds/data';
import { filmPlayer } from '../league/playview';
import { el } from '../ui';
import { chartBox } from '../viz/box';
import { lineChart } from '../viz/charts';

export const TRY_RUN_VIEW = {
  /** The run plays for about this long, then lets the page draw and take taps (ms). */
  sliceMs: 24,
  /** Chart heights (px): the mixes, and the smaller ones. */
  chartH: 190,
  smallH: 140,
};

/**
 * Play `run` to its end in slices, calling `progress` after each. Resolves with the result, or null when `alive`
 * turned false (the card went away, the rule changed): the run is then dropped where it stood.
 */
export function playTryRun(run: TryRun, progress: (snaps: number) => void, alive: () => boolean): Promise<TryRunResult | null> {
  return new Promise((resolve, reject) => {
    const slice = (): void => {
      if (!alive()) { resolve(null); return; }
      try {
        const until = performance.now() + TRY_RUN_VIEW.sliceMs;
        do run.advance(1); while (!run.done() && performance.now() < until);
      } catch (e) { reject(e instanceof Error ? e : new Error(String(e))); return; }
      progress(run.snaps());
      if (run.done()) resolve(run.result()); else setTimeout(slice, 0);
    };
    setTimeout(slice, 0);
  });
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const pts = (v: number): string => String(Math.round(v * 100) / 100);

function legend(lines: readonly { label: string }[]): HTMLElement {
  return el('ul', { className: 'vz-legend' }, lines.map((l, i) => {
    const sw = el('span', { className: `vz-swatch line s${i + 1}` });
    sw.setAttribute('aria-hidden', 'true');
    return el('li', {}, [sw, el('span', { text: l.label })]);
  }));
}

/** One chart: a title, up to four lines over the run's windows (x: the last snap of each window), a legend. */
function chart(title: string, res: TryRunResult, lines: readonly TryLine[], fmt: (v: number) => string, o: { h?: number; zero?: boolean; min?: number; caption?: string } = {}): HTMLElement {
  const xs = res.windows.filter((w) => w.snaps > 0).map((w) => w.to);
  const series = lines.map((l, i) => ({ label: l.label, slot: i + 1, values: l.values }));
  return el('div', { className: 'sb-try-chart vz-box' }, [
    el('h4', { className: 'sb-try-chart-title', text: title }),
    chartBox((w) => lineChart({ seasons: xs, series, fmt, label: `${title}, by snaps played`, ...(o.min !== undefined ? { min: o.min } : {}), ...(o.zero ? { zero: true } : {}) }, w, o.h ?? TRY_RUN_VIEW.chartH), o.caption ? { caption: o.caption } : {}),
    ...(lines.length > 1 ? [legend(lines)] : []),
  ]);
}

/** A sized run's result: the counts, the takeaway, then how things changed over the run. */
export function tryRunView(res: TryRunResult): Node[] {
  const share = Math.round((100 * res.fired) / Math.max(1, res.snaps));
  const kids: Node[] = [
    el('b', { className: 'sb-try-head', text: res.fired ? `Fired on ${fmtInt(res.fired)} of ${fmtInt(res.snaps)} snaps (${share}%)` : `Didn’t fire in ${fmtInt(res.snaps)} snaps` }),
    el('p', { className: 'sb-try-take', text: res.takeaway.charAt(0).toUpperCase() + res.takeaway.slice(1) }),
    el('p', { className: 'sb-note', text: `${fmtInt(res.snaps)} snaps of ${fmtInt(res.games)} short games between two teams of average players. ${res.adaptive ? 'Both coaching staffs started with no film and every play, and studied this run’s film after each game.' : 'The standard play callers, no learning.'}` }),
  ];
  for (const w of res.raised) kids.push(el('p', { className: 'sb-try-raised', text: w }));
  if (res.labels.length < 2) return kids;
  const per = res.windows[0]!.to - res.windows[0]!.from;
  const each = `Each point is ${fmtInt(per)} snaps, marked by the last snap it counts.`;
  kids.push(chart('Calls that moved most', res, res.mix, pct, { min: 0, caption: `Share of the offense’s calls. ${each}` }));
  kids.push(chart('Points a snap', res, [
    { id: 'points', label: 'Scored', values: res.points },
    { id: 'rule', label: 'Paid by the rule', values: res.rulePointsPerSnap },
    { id: 'epa', label: 'Expected points added', values: res.epa },
  ], pts, { zero: true, h: TRY_RUN_VIEW.smallH, caption: 'Both teams’ points, a snap. Paid by the rule: what it put on the scoreboard.' }));
  kids.push(chart('How often the rule fired', res, [{ id: 'fired', label: 'Snaps it fired on', values: res.firedShare }], pct, { min: 0, h: TRY_RUN_VIEW.smallH }));
  if (res.coverageShifted) kids.push(chart('Coverages that moved most', res, res.coverage, pct, { min: 0, caption: 'Share of the defense’s calls.' }));
  else kids.push(el('p', { className: 'sb-note', text: 'The defense’s coverages didn’t move by more than chance would.' }));
  if (res.examples.length) kids.push(el('p', { className: 'sb-note', text: 'The first snaps it fired on:' }), el('ul', { className: 'sb-try-list' }, res.examples.map((t) => el('li', { text: t }))));
  return kids;
}

/** Either kind of result: the quick check (how often it fired, and the first snap it fired on as a film) or a sized run. */
export function tryItView(res: TryItResult | TryRunResult): Node[] {
  if ('windows' in res) return tryRunView(res);
  const kids: Node[] = [el('b', { className: 'sb-try-head', text: res.fired ? `Fired on ${res.fired} of ${res.snaps} snaps (${pct(res.fired / Math.max(1, res.snaps))})` : `Didn’t fire in ${res.snaps} snaps` })];
  for (const w of res.raised) kids.push(el('p', { className: 'sb-try-raised', text: w }));
  if (!res.fired) kids.push(el('p', { text: 'Its conditions may be too rare together, or need a situation the tryout doesn’t reach. It stays in the rules either way.' }));
  if (res.examples.length) kids.push(el('ul', { className: 'sb-try-list' }, res.examples.map((t) => el('li', { text: t }))));
  if (res.film) {
    const film = filmPlayer(res.film), cap = film.querySelector('.lg-film-cap');
    if (cap) cap.textContent = `The first snap it fired on: ${res.filmWords ?? ''}`;
    kids.push(el('div', { className: 'sb-try-film' }, [film]));
  }
  return kids;
}
