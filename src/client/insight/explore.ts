/**
 * Explore: ask any question of every snap. Filters (seasons, offense, defense, concept, call, down, distance, field
 * zone, ball-carrier body, run or pass), a group-by and a measure; the answer as a table with its chart beside it,
 * each row opening its page. Questions one rollup cube holds are answered from the rollups at once; the rest scan the
 * season indexes, read a few seasons at a time (`data.ts`).
 */
import { MEASURES, type Filter, type Measure, type Query, type QueryColumn } from '../../league/warehouse';
import { chip } from '../kit';
import { chartBox } from '../viz/box';
import { barList, lineChart } from '../viz/charts';
import { keepState, sameState } from '../nav/keep';
import { el } from '../ui';
import { ask } from './data';
import { head, legend, section, table, type Nav, type Route } from './shell';
import { BODY_BANDS } from './trends';
import { COLUMN_WORDS, DIST_WORDS, DOWN_WORDS, MEASURE_WORDS, ZONE_WORDS, valueWords } from './words';

export const EXPLORE_UI = {
  /** Rows shown in the table (the chart shows the first `chartRows`). */
  rows: 40,
  chartRows: 12,
  /** Groups drawn as lines when split by season. */
  lines: 4,
  /** Groups with fewer snaps are left out of rates (too few to say). */
  minSnaps: 30,
  groupBy: ['family', 'call', 'off', 'def', 'season', 'down', 'dist', 'zone', 'type', 'body'] as QueryColumn[],
  measures: ['epaPerPlay', 'share', 'snaps', 'successRate', 'yardsPerPlay'] as Measure[],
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
}

const fresh = (): ExploreState => ({ from: null, to: null, type: null, down: null, dist: null, zone: null, off: null, def: null, family: null, call: null, body: null, group: 'family', bySeason: false, measure: 'epaPerPlay' });
/** Kept while the section lives, so coming back from a drill-down finds the same question. */
const states = new WeakMap<object, ExploreState>();

/** The question the state asks (pure: tested through the warehouse's `answer`). */
export function queryOf(s: ExploreState): Query {
  const f: Filter[] = [];
  const eq = (col: QueryColumn, v: number | null): void => { if (v !== null) f.push({ col, in: [v] }); };
  eq('type', s.type); eq('down', s.down); eq('dist', s.dist); eq('zone', s.zone); eq('off', s.off); eq('def', s.def); eq('family', s.family); eq('call', s.call);
  if (s.body !== null) {
    const lo = BODY_BANDS[s.body]!, hi = BODY_BANDS[s.body + 1];
    f.push({ col: 'body', min: Math.floor(lo / 10) + 1, ...(hi !== undefined ? { max: Math.floor(hi / 10) } : {}) });
  }
  const groupBy: QueryColumn[] = s.bySeason && s.group !== 'season' ? [s.group, 'season'] : [s.group];
  return {
    ...(s.from !== null || s.to !== null ? { seasons: { from: s.from ?? -Infinity, to: s.to ?? Infinity } } : {}),
    filters: f, groupBy, measures: s.measure === 'snaps' ? ['snaps'] : ['snaps', s.measure],
  };
}

export function explore(nav: Nav): HTMLElement {
  const src = nav.src, rs = src.rollups(), dict = src.dictionary(), v = src.vocabulary;
  let s = states.get(nav);
  if (!s) { s = fresh(); states.set(nav, s); }
  const st = s;
  const seasons = rs.map((r) => r.season);
  const out = el('div', { className: 'ins-ex-out' });
  const redraw = (): void => nav.swap({ k: 'explore' });

  const select = (label: string, value: number | string | null, options: { v: number | string | null; label: string }[], set: (x: string) => void): HTMLElement => {
    const sel = el('select', { className: 'ins-select' }, options.map((o) => { const op = el('option', { text: o.label }); op.value = o.v === null ? '' : String(o.v); op.selected = o.v === value; return op; }));
    sel.setAttribute('aria-label', label);
    sel.addEventListener('change', () => { set(sel.value); redraw(); });
    return el('label', { className: 'ins-field' }, [el('span', { text: label }), sel]);
  };
  const num = (x: string): number | null => (x === '' ? null : Number(x));
  const chips = (label: string, value: number | null, words: readonly string[], set: (x: number | null) => void, skip0 = false): HTMLElement =>
    el('div', { className: 'ins-field' }, [el('span', { text: label }), el('div', { className: 'ins-chips' }, [
      chip('Any', value === null, () => { set(null); redraw(); }),
      ...words.map((w, i) => (skip0 && i === 0 ? null : chip(w, value === i, () => { set(i); redraw(); }))).filter((x): x is HTMLButtonElement => !!x),
    ])]);
  const byName = (list: string[], words: (k: string) => string) => list.map((k, i) => ({ v: i, label: words(k) })).filter((x) => x.label && x.label !== '–').sort((a, b) => a.label.localeCompare(b.label));
  const teams = byName(dict.teams, (k) => v.team(k).name);
  const any = { v: null, label: 'Any' };

  const filters = el('div', { className: 'ins-ex-filters' }, [
    el('div', { className: 'ins-ex-row' }, [
      select('From', st.from, [{ v: null, label: String(seasons[0] ?? '–') }, ...seasons.slice(1).map((y) => ({ v: y, label: String(y) }))], (x) => { st.from = num(x); }),
      select('To', st.to, [{ v: null, label: String(seasons[seasons.length - 1] ?? '–') }, ...seasons.slice(0, -1).map((y) => ({ v: y, label: String(y) }))], (x) => { st.to = num(x); }),
      select('Offense', st.off, [any, ...teams], (x) => { st.off = num(x); }),
      select('Defense (team)', st.def, [any, ...teams], (x) => { st.def = num(x); }),
      select('Concept', st.family, [any, ...byName(dict.families, v.family)], (x) => { st.family = num(x); }),
      select('Defensive call', st.call, [any, ...byName(dict.calls, v.call)], (x) => { st.call = num(x); }),
    ]),
    chips('Run or pass', st.type === null ? null : st.type - 1, ['Run', 'Pass'], (x) => { st.type = x === null ? null : x + 1; }),
    chips('Down', st.down, DOWN_WORDS, (x) => { st.down = x; }, true),
    chips('Distance', st.dist, DIST_WORDS, (x) => { st.dist = x; }),
    chips('Field zone', st.zone, ZONE_WORDS, (x) => { st.zone = x; }),
    chips('Ball carrier', st.body, BODY_BANDS.map((b, i) => (i === 0 ? `Under ${BODY_BANDS[1]}` : i === BODY_BANDS.length - 1 ? `${b}+ lb` : `${b}–${BODY_BANDS[i + 1]! - 1}`)), (x) => { st.body = x; }),
  ]);
  const shape = el('div', { className: 'ins-ex-row ins-ex-shape' }, [
    select('Group by', st.group, EXPLORE_UI.groupBy.map((c) => ({ v: c, label: COLUMN_WORDS[c] ?? c })), (x) => { st.group = x as QueryColumn; }),
    select('Measure', st.measure, EXPLORE_UI.measures.filter((m) => (MEASURES as readonly string[]).includes(m)).map((m) => ({ v: m, label: MEASURE_WORDS[m].label })), (x) => { st.measure = x as Measure; }),
    el('div', { className: 'ins-field' }, [el('span', { text: 'Over seasons' }), el('div', { className: 'ins-chips' }, [chip(st.bySeason ? 'On' : 'Off', st.bySeason, () => { st.bySeason = !st.bySeason; redraw(); })])]),
    el('button', { className: 'ghost ins-reset', text: 'Reset', onClick: () => { states.set(nav, fresh()); redraw(); } }),
  ]);

  void run(nav, st, out);
  // The question comes back with the page (back from a player's franchise page, which remounts the section).
  return keepState(el('div', { className: 'ins-page ins-explore' }, [
    head(`${src.label} · ${seasons.length} seasons`, 'Explore', 'Any question of every snap: filter, group, measure. Tap a row to open it.'),
    section('Question', [filters, shape]),
    out,
  ]), 'ins-explore', {
    get: () => ({ ...st }),
    set: (x) => {
      if (!x || typeof x !== 'object' || sameState(x, st)) return true;
      states.set(nav, { ...fresh(), ...(x as Partial<ExploreState>) });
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
  const dict = src.dictionary(), r = a.result, m = MEASURE_WORDS[st.measure], mi = r.measures.indexOf(st.measure);
  status.textContent = `${r.via === 'scan' ? `Scanned ${r.scanned.toLocaleString('en-US')} snaps in ${a.seasons} seasons${a.via === 'worker' ? ' (in the background)' : ''}` : `Answered from the season summaries (${a.seasons} seasons)`}: ${r.matched.toLocaleString('en-US')} matched, ${a.ms < 1 ? '<1' : Math.round(a.ms)} ms.`;
  if (!r.rows.length) { out.appendChild(el('p', { className: 'ins-note', text: 'Nothing matched. Loosen a filter.' })); return; }
  const g = st.group, words = (k: number): string => valueWords(g, k, dict, v);
  if (r.groupBy.length === 2) {
    // Split by season: the groups with the most snaps as lines, the full rows in the table.
    const tot = new Map<number, number>();
    for (const row of r.rows) tot.set(row.key[0]!, (tot.get(row.key[0]!) ?? 0) + row.values[0]!);
    const top = [...tot.entries()].sort((x, y) => y[1] - x[1]).slice(0, EXPLORE_UI.lines).map(([k]) => k);
    const ss = [...new Set(r.rows.map((x) => x.key[1]!))].sort((x, y) => x - y);
    const series = top.map((k, i) => ({ label: words(k), slot: i + 1, values: ss.map((y) => { const row = r.rows.find((x) => x.key[0] === k && x.key[1] === y); return row && row.values[0]! >= EXPLORE_UI.minSnaps ? row.values[mi]! : null; }) }));
    out.appendChild(el('div', { className: 'ins-ex-result' }, [
      el('div', { className: 'ins-ex-chart' }, [chartBox((w) => lineChart({ seasons: ss, series, fmt: m.fmt, label: `${m.label} by season`, zero: !!m.signed }, w, 260), { onPick: (i) => nav.go({ k: 'season', season: ss[i]! }), caption: `${m.label}, the ${top.length} largest groups (seasons with ${EXPLORE_UI.minSnaps} snaps or more).` }), legend(series.map((x, i) => ({ label: x.label, slot: x.slot, go: () => { const rt = rowRoute(g, top[i]!, dict); if (rt) nav.go(rt); } })))]),
      table([{ label: COLUMN_WORDS[g] ?? g }, { label: 'Snaps', num: true }], top.map((k) => ({ cells: [words(k), tot.get(k)!.toLocaleString('en-US')], go: (() => { const rt = rowRoute(g, k, dict); return rt ? () => nav.go(rt) : undefined; })() }))),
    ]));
    return;
  }
  const sorted = g === 'season' || g === 'down' || g === 'dist' || g === 'zone' || g === 'body' ? r.rows : [...r.rows].sort((x, y) => (st.measure === 'epaPerPlay' || st.measure === 'successRate' || st.measure === 'yardsPerPlay' ? y.values[mi]! - x.values[mi]! : y.values[0]! - x.values[0]!));
  const shown = sorted.filter((x) => st.measure === 'snaps' || st.measure === 'share' || x.values[0]! >= EXPLORE_UI.minSnaps).slice(0, EXPLORE_UI.rows);
  const chart = g === 'season'
    ? chartBox((w) => lineChart({ seasons: shown.map((x) => x.key[0]!), series: [{ label: m.label, slot: 1, values: shown.map((x) => x.values[mi]!) }], fmt: m.fmt, label: `${m.label} by season`, zero: !!m.signed }, w, 260), { onPick: (i) => nav.go({ k: 'season', season: shown[i]!.key[0]! }) })
    : chartBox((w) => barList(shown.slice(0, EXPLORE_UI.chartRows).map((x) => ({ key: String(x.key[0]), label: words(x.key[0]!), value: x.values[mi]!, note: `${x.values[0]!.toLocaleString('en-US')} snaps` })), w, { fmt: m.fmt, label: m.label, signed: !!m.signed }), { onMark: (i) => { const rt = rowRoute(g, shown[i]!.key[0]!, dict); if (rt) nav.go(rt); } });
  out.appendChild(el('div', { className: 'ins-ex-result' }, [
    el('div', { className: 'ins-ex-chart' }, [chart]),
    table([{ label: COLUMN_WORDS[g] ?? g }, { label: 'Snaps', num: true }, ...(st.measure === 'snaps' ? [] : [{ label: m.label, num: true }])],
      shown.map((x) => ({ cells: [words(x.key[0]!), x.values[0]!.toLocaleString('en-US'), ...(st.measure === 'snaps' ? [] : [m.fmt(x.values[mi]!)])], go: (() => { const rt = rowRoute(g, x.key[0]!, dict); return rt ? () => nav.go(rt) : undefined; })() })),
      st.measure !== 'snaps' && st.measure !== 'share' ? `Groups with ${EXPLORE_UI.minSnaps} snaps or more.` : undefined),
  ]));
}
