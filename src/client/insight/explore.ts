/**
 * Explore: ask any question of every snap. Filters (seasons, offense, defense, concept, call, down, distance, field
 * zone, ball-carrier body, run or pass, the carrier's move), a group-by and a measure; the answer as a table with its
 * chart beside it. Count snaps, or every ball-carrier move (tries, tackles broken, win rate, yards after),
 * each row opening its page. Questions one rollup cube holds are answered from the rollups at once; the rest scan the
 * season indexes, read a few seasons at a time (`data.ts`).
 */
import { countOf } from '../../franchise/words';
import { MEASURES, type Filter, type Measure, type Query, type QueryColumn, type ResultKind } from '../../league/warehouse';
import { modeSwitch, PANEL_MOVES, resultIn, searchOf, searchPanel, setSearch } from '../film/panel';
import { freshSearch, toExplore, type SearchState } from '../film/search';
import { chip } from '../kit';
import { chartBox } from '../viz/box';
import { barList, lineChart } from '../viz/charts';
import { keepState, sameState } from '../nav/keep';
import { el } from '../ui';
import { ask } from './data';
import { exploreFilm, exploreRowFilm, type FilmFilter } from './film_links';
import { head, legend, link, section, table, type Nav, type Route } from './shell';
import { BODY_BANDS } from './trends';
import { COLUMN_WORDS, MOVE_MEASURE_WORDS, MEASURE_WORDS, valueWords } from './words';

/** A measure's words: counting moves, snaps are tries and successes tackles broken. */
const measureWords = (moves: boolean): typeof MEASURE_WORDS => (moves ? { ...MEASURE_WORDS, ...MOVE_MEASURE_WORDS } : MEASURE_WORDS);

export const EXPLORE_UI = {
  /** Rows shown in the table (the chart shows the first `chartRows`). */
  rows: 40,
  chartRows: 12,
  /** Groups drawn as lines when split by season. */
  lines: 4,
  /** Groups with fewer snaps are left out of rates (too few to say). */
  minSnaps: 30,
  groupBy: ['family', 'call', 'off', 'def', 'season', 'down', 'dist', 'zone', 'type', 'body', 'move'] as QueryColumn[],
  /** Counting moves: whether the move beat the man is a group too. */
  moveGroupBy: ['won'] as QueryColumn[],
  measures: ['epaPerPlay', 'share', 'snaps', 'successRate', 'yardsPerPlay'] as Measure[],
  /** Counting moves: broken tackles first. */
  moveMeasures: ['successes', 'successRate', 'snaps', 'share', 'yardsPerPlay', 'epaPerPlay'] as Measure[],
  /** The moves the Move filter offers (`MOVE_KINDS` names). */
  moves: PANEL_MOVES,
};

export interface ExploreState {
  from: number | null;
  to: number | null;
  type: number | null;
  down: number | null;
  dist: number | null;
  zone: number | null;
  off: number | null;
  def: number | null;
  family: number | null;
  call: number | null;
  body: number | null;
  group: QueryColumn;
  bySeason: boolean;
  measure: Measure;
  /** The carrier's move (`MOVE_KINDS` index + 1): counting snaps, the play's first move; counting moves, the move. */
  move?: number | null;
  /** A snap's result (touchdown, turnover, sack, explosive). */
  result?: ResultKind | null;
  /** What a row is: a snap (default) or a ball-carrier move aimed at a man. */
  count?: 'plays' | 'moves';
}

/** The question the state asks (pure: tested through the warehouse's `answer`). */
export function queryOf(s: ExploreState): Query {
  const f: Filter[] = [];
  const eq = (col: QueryColumn, v: number | null): void => { if (v !== null) f.push({ col, in: [v] }); };
  eq('type', s.type); eq('down', s.down); eq('dist', s.dist); eq('zone', s.zone); eq('off', s.off); eq('def', s.def); eq('family', s.family); eq('call', s.call); eq('move', s.move ?? null);
  if (s.body !== null) {
    const lo = BODY_BANDS[s.body]!, hi = BODY_BANDS[s.body + 1];
    f.push({ col: 'body', min: Math.floor(lo / 10) + 1, ...(hi !== undefined ? { max: Math.floor(hi / 10) } : {}) });
  }
  if (s.result) f.push({ col: 'result', in: resultIn(s.result) });
  const groupBy: QueryColumn[] = s.bySeason && s.group !== 'season' ? [s.group, 'season'] : [s.group];
  return {
    ...(s.from !== null || s.to !== null ? { seasons: { from: s.from ?? -Infinity, to: s.to ?? Infinity } } : {}),
    filters: f, groupBy, measures: s.measure === 'snaps' ? ['snaps'] : ['snaps', s.measure],
    ...(s.count === 'moves' ? { table: 'moves' as const } : {}),
  };
}

export function explore(nav: Nav): HTMLElement {
  const src = nav.src, rs = src.rollups(), dict = src.dictionary(), v = src.vocabulary;
  const shared = searchOf(nav);
  const st = toExplore(shared, dict);
  const seasons = rs.map((r) => r.season);
  const out = el('div', { className: 'ins-ex-out' });
  const redraw = (): void => nav.swap({ k: 'explore' });

  const select = (label: string, value: string, options: { v: string; label: string }[], set: (x: string) => void): HTMLElement => {
    const sel = el('select', { className: 'ins-select' }, options.map((o) => { const op = el('option', { text: o.label }); op.value = o.v; op.selected = o.v === value; return op; }));
    sel.setAttribute('aria-label', label);
    sel.addEventListener('change', () => { set(sel.value); redraw(); });
    return el('label', { className: 'ins-field' }, [el('span', { text: label }), sel]);
  };
  const filters = searchPanel({ nav, mode: 'count', redraw });
  const moves = st.count === 'moves', mw = measureWords(moves);
  const shape = el('div', { className: 'ins-ex-row ins-ex-shape' }, [
    el('div', { className: 'ins-field' }, [el('span', { text: 'Counting' }), el('div', { className: 'ins-chips' }, [
      chip('Snaps', !moves, () => { shared.count = 'plays'; if (shared.group === 'won') shared.group = 'move'; if (!EXPLORE_UI.measures.includes(shared.measure)) shared.measure = 'epaPerPlay'; redraw(); }),
      chip('Carrier moves', moves, () => { shared.count = 'moves'; shared.measure = 'successes'; if (shared.group === 'family') shared.group = 'move'; redraw(); }),
    ])]),
    select('Group by', st.group, [...EXPLORE_UI.groupBy, ...(moves ? EXPLORE_UI.moveGroupBy : [])].map((c) => ({ v: c, label: moves && c === 'move' ? 'Move' : COLUMN_WORDS[c] ?? c })), (x) => { shared.group = x as QueryColumn; }),
    select('Measure', st.measure, (moves ? EXPLORE_UI.moveMeasures : EXPLORE_UI.measures).filter((m) => (MEASURES as readonly string[]).includes(m)).map((m) => ({ v: m, label: mw[m].label })), (x) => { shared.measure = x as Measure; }),
    el('div', { className: 'ins-field' }, [el('span', { text: 'Over seasons' }), el('div', { className: 'ins-chips' }, [chip(st.bySeason ? 'On' : 'Off', st.bySeason, () => { shared.bySeason = !shared.bySeason; redraw(); })])]),
    el('button', { className: 'ghost ins-reset', text: 'Reset', onClick: () => { setSearch(nav, freshSearch()); redraw(); } }),
  ]);

  void run(nav, st, out);
  // The question comes back with the page (back from a player's franchise page, which remounts the section).
  return keepState(el('div', { className: 'ins-page ins-explore' }, [
    head(`${src.label} · ${countOf(seasons.length, 'season')}`, 'Count snaps', 'Any question of every snap: filter, group, measure. Tap a row to open it.'),
    modeSwitch(nav, 'count'),
    section('Question', [filters, shape]),
    out,
  ]), 'ins-explore', {
    get: () => ({ ...shared }),
    set: (x) => {
      if (!x || typeof x !== 'object' || sameState(x, shared)) return true;
      setSearch(nav, { ...freshSearch(), ...(x as Partial<SearchState>) });
      redraw();
      return true;
    },
  });
}

/** Where a row leads. */
function rowRoute(col: QueryColumn, key: number, dict: ReturnType<Nav['src']['dictionary']>): Route | null {
  switch (col) {
    case 'family': return dict.families[key] ? { k: 'family', key: dict.families[key]! } : null;
    case 'call': return dict.calls[key] ? { k: 'call', key: dict.calls[key]! } : null;
    case 'off': case 'def': return dict.teams[key] ? { k: 'team', team: dict.teams[key]! } : null;
    case 'season': return { k: 'season', season: key };
    default: return null;
  }
}

async function run(nav: Nav, st: ExploreState, out: HTMLElement): Promise<void> {
  const src = nav.src, v = src.vocabulary, q = queryOf(st);
  const status = el('p', { className: 'ins-ex-status', text: 'Working…' });
  status.setAttribute('aria-live', 'polite');
  out.replaceChildren(status);
  const a = await ask(src, q, (share) => { status.textContent = `Reading seasons… ${Math.round(share * 100)}%`; });
  const moves = st.count === 'moves', unit = moves ? 'moves' : 'snaps', Unit = moves ? 'Tries' : 'Snaps';
  const dict = src.dictionary(), r = a.result, m = measureWords(moves)[st.measure], mi = r.measures.indexOf(st.measure);
  status.textContent = `${r.via === 'scan' ? `Scanned ${r.scanned.toLocaleString('en-US')} ${unit} in ${a.seasons} seasons${a.via === 'worker' ? ' (in the background)' : ''}` : `Answered from the season summaries (${a.seasons} seasons)`}: ${r.matched.toLocaleString('en-US')} matched, ${a.ms < 1 ? '<1' : Math.round(a.ms)} ms.`;
  // The question's snaps in the Film Room (counting snaps: the Film Room lists snaps, not moves).
  const film = exploreFilm(st, dict, v, src.seasons()), toFilm = (f: FilmFilter): void => nav.go({ k: 'film', filter: f });
  if (!moves) out.appendChild(el('p', { className: 'ins-foot ins-film-from' }, [
    link('Watch these snaps in the Film Room ›', () => toFilm(film.filter)),
    ...(film.left.length ? [el('span', { className: 'ins-note', text: ` Without ${film.left.join(', ')}: the Film Room has no such filter.` })] : []),
  ]));
  if (!r.rows.length) { out.appendChild(el('p', { className: 'ins-note', text: moves ? 'No moves matched (seasons simmed before moves were counted have none). Loosen a filter.' : 'Nothing matched. Loosen a filter.' })); return; }
  const g = st.group, words = (k: number): string => valueWords(g, k, dict, v);
  if (r.groupBy.length === 2) {
    // Split by season: the groups with the most snaps as lines, the full rows in the table.
    const tot = new Map<number, number>();
    for (const row of r.rows) tot.set(row.key[0]!, (tot.get(row.key[0]!) ?? 0) + row.values[0]!);
    const top = [...tot.entries()].sort((x, y) => y[1] - x[1]).slice(0, EXPLORE_UI.lines).map(([k]) => k);
    const ss = [...new Set(r.rows.map((x) => x.key[1]!))].sort((x, y) => x - y);
    const series = top.map((k, i) => ({ label: words(k), slot: i + 1, values: ss.map((y) => { const row = r.rows.find((x) => x.key[0] === k && x.key[1] === y); return row && row.values[0]! >= EXPLORE_UI.minSnaps ? row.values[mi]! : null; }) }));
    out.appendChild(el('div', { className: 'ins-ex-result' }, [
      el('div', { className: 'ins-ex-chart' }, [chartBox((w) => lineChart({ seasons: ss, series, fmt: m.fmt, label: `${m.label} by season`, zero: !!m.signed }, w, 260), { onPick: (i) => nav.go({ k: 'season', season: ss[i]! }), caption: `${m.label}, the ${top.length} largest groups (seasons with ${EXPLORE_UI.minSnaps} ${unit} or more).` }), legend(series.map((x, i) => ({ label: x.label, slot: x.slot, go: () => { const rt = rowRoute(g, top[i]!, dict); if (rt) nav.go(rt); } })))]),
      table([{ label: COLUMN_WORDS[g] ?? g }, { label: Unit, num: true }], top.map((k) => ({ cells: [words(k), tot.get(k)!.toLocaleString('en-US')], go: (() => { const rt = rowRoute(g, k, dict); return rt ? () => nav.go(rt) : undefined; })() }))),
    ]));
    return;
  }
  const sorted = g === 'season' || g === 'down' || g === 'dist' || g === 'zone' || g === 'body' ? r.rows : [...r.rows].sort((x, y) => (st.measure === 'snaps' || st.measure === 'share' ? y.values[0]! - x.values[0]! : y.values[mi]! - x.values[mi]!));
  const shown = sorted.filter((x) => st.measure === 'snaps' || st.measure === 'share' || st.measure === 'successes' || x.values[0]! >= EXPLORE_UI.minSnaps).slice(0, EXPLORE_UI.rows);
  const chart = g === 'season'
    ? chartBox((w) => lineChart({ seasons: shown.map((x) => x.key[0]!), series: [{ label: m.label, slot: 1, values: shown.map((x) => x.values[mi]!) }], fmt: m.fmt, label: `${m.label} by season`, zero: !!m.signed }, w, 260), { onPick: (i) => nav.go({ k: 'season', season: shown[i]!.key[0]! }) })
    : chartBox((w) => barList(shown.slice(0, EXPLORE_UI.chartRows).map((x) => ({ key: String(x.key[0]), label: words(x.key[0]!), value: x.values[mi]!, note: `${x.values[0]!.toLocaleString('en-US')} ${unit}` })), w, { fmt: m.fmt, label: m.label, signed: !!m.signed }), { onMark: (i) => { const rt = rowRoute(g, shown[i]!.key[0]!, dict); if (rt) nav.go(rt); } });
  // Each row's snaps in the Film Room, when its group is one the Film Room filters by (counting snaps, not moves).
  const rowFilm = (k: number): FilmFilter | null => (moves ? null : exploreRowFilm(film.filter, g, k, dict, v));
  const filmCol = shown.some((x) => rowFilm(x.key[0]!) !== null);
  const filmCell = (k: number): Node => {
    const f = rowFilm(k);
    if (!f) return document.createTextNode('');
    const b = link('Film ›', () => toFilm(f), 'ins-film-row');
    b.addEventListener('click', (e) => e.stopPropagation());
    return b;
  };
  out.appendChild(el('div', { className: 'ins-ex-result' }, [
    el('div', { className: 'ins-ex-chart' }, [chart]),
    table([{ label: moves && g === 'move' ? 'Move' : COLUMN_WORDS[g] ?? g }, { label: Unit, num: true }, ...(st.measure === 'snaps' ? [] : [{ label: m.label, num: true }]), ...(filmCol ? [{ label: 'Film', num: true }] : [])],
      shown.map((x) => ({ cells: [words(x.key[0]!), x.values[0]!.toLocaleString('en-US'), ...(st.measure === 'snaps' ? [] : [m.fmt(x.values[mi]!)]), ...(filmCol ? [filmCell(x.key[0]!)] : [])], go: (() => { const rt = rowRoute(g, x.key[0]!, dict); return rt ? () => nav.go(rt) : undefined; })() })),
      st.measure !== 'snaps' && st.measure !== 'share' && st.measure !== 'successes' ? `Groups with ${EXPLORE_UI.minSnaps} ${unit} or more.` : undefined),
  ]));
}
