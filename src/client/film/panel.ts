/**
 * The search's one filter panel: every filter either view has, the ones the current view can't apply greyed with a
 * short reason. Also the Count | Watch switch and the state both views share. DOM only.
 */
import { resultValues, type ResultKind } from '../../league/warehouse';
import { MOVE_KINDS } from '../../../engine/src/config/moves';
import { moveLabel } from '../../league/insight';
import { chip } from '../kit';
import { el } from '../ui';
import type { Nav } from '../insight/shell';
import { areaChoices, toggled } from '../insight/film_looks';
import { BODY_BANDS } from '../insight/trends';
import { DIST_WORDS, DOWN_WORDS, ZONE_WORDS } from '../insight/words';
import { freshSearch, notApplied, SEARCH_WORDS, unsupported, type FilterKey, type SearchMode, type SearchState } from './search';
import './film.css';

/** The moves the Move filter offers (`MOVE_KINDS` names). */
export const PANEL_MOVES = ['juke', 'spin', 'stiffArm', 'truck', 'hurdle'];
const RESULTS: Record<ResultKind, string> = { td: 'Touchdown', turnover: 'Turnover', sack: 'Sack', explosive: 'Explosive' };

/** Kept while the section lives: both views, and coming back from a snap, find the same search. */
const states = new WeakMap<object, SearchState>();
export function searchOf(nav: Nav): SearchState {
  let s = states.get(nav);
  if (!s) { s = freshSearch(); states.set(nav, s); }
  return s;
}
export const setSearch = (nav: Nav, s: SearchState): void => { states.set(nav, s); };

/** Count | Watch: the other view of the same filters. */
export function modeSwitch(nav: Nav, mode: SearchMode): HTMLElement {
  const b = (m: SearchMode, text: string): HTMLElement => chip(text, mode === m, () => { if (mode !== m) nav.swap({ k: m === 'count' ? 'explore' : 'film' }); });
  return el('div', { className: 'film-mode' }, [b('count', SEARCH_WORDS.count), b('watch', SEARCH_WORDS.watch)]);
}

export interface PanelOptions {
  nav: Nav;
  mode: SearchMode;
  redraw: () => void;
  /** The package picker (Watch builds it; Count shows the filter greyed). */
  packages?: () => HTMLElement;
}

export function searchPanel(o: PanelOptions): HTMLElement {
  const { nav, mode, redraw } = o, src = nav.src, dict = src.dictionary(), v = src.vocabulary, seasons = src.seasons();
  const st = searchOf(nav);
  const byName = (list: readonly string[], words: (k: string) => string): { v: string; label: string }[] =>
    list.map((k) => ({ v: k, label: words(k) })).filter((x) => x.label && x.label !== '–').sort((a, b) => a.label.localeCompare(b.label));
  const why = (k: FilterKey): string | null => unsupported(k, mode, st);
  const cls = (off: string | null): string => (off ? 'ins-field film-off' : 'ins-field');
  const reason = (off: string | null): HTMLElement[] => (off ? [el('span', { className: 'film-why', text: off })] : []);

  const select = (label: string, value: string | number | null, options: { v: string | number | null; label: string }[], set: (x: string) => void, off: string | null = null): HTMLElement => {
    const sel = el('select', { className: 'ins-select' }, options.map((x) => { const op = el('option', { text: x.label }); op.value = x.v === null ? '' : String(x.v); op.selected = x.v === value; return op; }));
    sel.setAttribute('aria-label', label);
    sel.disabled = !!off;
    sel.addEventListener('change', () => { set(sel.value); redraw(); });
    return el('label', { className: cls(off) }, [el('span', { text: label }), sel, ...reason(off)]);
  };
  const chips = <T>(label: string, value: T | null, opts: { v: T; label: string }[], set: (x: T | null) => void, off: string | null = null, any = true): HTMLElement => {
    const all = [
      ...(any ? [chip('Any', value === null, () => { set(null); redraw(); })] : []),
      ...opts.map((x) => chip(x.label, value === x.v, () => { set(x.v); redraw(); })),
    ];
    for (const b of all) b.disabled = !!off;
    return el('div', { className: cls(off) }, [el('span', { text: label }), el('div', { className: 'ins-chips' }, all), ...reason(off)]);
  };
  const num = (x: string): number | null => (x === '' ? null : Number(x));
  const str = (x: string): string | null => (x === '' ? null : x);
  const words = (list: readonly string[], from = 0): { v: number; label: string }[] => list.map((w, i) => ({ v: i, label: w })).slice(from);
  const any = { v: null, label: 'Any' };
  const teams = byName(dict.teams, (k) => v.team(k).name);
  const families = byName(dict.families.filter((k) => { const kind = v.familyKind(k); return mode === 'count' || kind === 'run' || kind === 'pass'; }), v.family);
  // An end not picked: Count reads to the league's first or last season, Watch decides from the other end.
  const open = (y: number | undefined): string => (mode === 'watch' ? 'Auto' : String(y ?? '–'));

  // "Either side" is Watch's alone: greyed in Count, which needs offense or defense.
  const sideChips = (): HTMLElement => {
    const b = (val: SearchState['side'], label: string): HTMLButtonElement => chip(label, st.side === val, () => { st.side = val; redraw(); });
    const either = b('either', 'Either side');
    either.disabled = mode === 'count';
    const off = why('team');
    return el('div', { className: 'ins-field' }, [el('span', { text: 'Team on' }), el('div', { className: 'ins-chips' }, [either, b('off', 'Offense'), b('def', 'Defense')]), ...reason(st.team !== null ? off : null)]);
  };

  /** A filter this view can't apply goes in the fold at the end, so what works is what you see. */
  const folded: HTMLElement[] = [];
  const place = (k: FilterKey, node: HTMLElement): HTMLElement | null => { if (!why(k)) return node; folded.push(node); return null; };
  const left = notApplied(st, mode);
  const resultOff = why('result'), areaOff = why('area'), pkgOff = why('pkg'), vsOff = why('vs');
  return el('div', { className: 'ins-ex-filters' }, [
    el('div', { className: 'ins-ex-row' }, [
      select('From', st.from, [{ v: null, label: open(seasons[0]) }, ...seasons.map((y) => ({ v: y, label: String(y) }))], (x) => { st.from = num(x); }),
      select('To', st.to, [{ v: null, label: open(seasons[seasons.length - 1]) }, ...seasons.map((y) => ({ v: y, label: String(y) }))], (x) => { st.to = num(x); }),
      // Picking a team while counting means its offense until another side is picked.
      select('Team', st.team, [any, ...teams], (x) => { st.team = str(x); if (mode === 'count' && st.team !== null && st.side === 'either') st.side = 'off'; }),
      ...(st.team !== null && st.side !== 'either' ? [select('Against', st.vs, [any, ...teams], (x) => { st.vs = str(x); }, vsOff)] : []),
      select('Concept', st.family, [any, ...families], (x) => { st.family = str(x); }),
      select('Defensive call', st.call, [any, ...byName(dict.calls, v.call)], (x) => { st.call = str(x); }, why('call')),
    ]),
    ...(st.team !== null ? [sideChips()] : []),
    chips('Down', st.down, words(DOWN_WORDS, 1), (x) => { st.down = x; }),
    chips('Distance', st.dist, words(DIST_WORDS), (x) => { st.dist = x; }),
    chips('Result', st.result, (Object.keys(RESULTS) as ResultKind[]).map((k) => ({ v: k, label: RESULTS[k] })), (x) => { st.result = x; }, resultOff),
    place('type', chips('Run or pass', st.type, [{ v: 1, label: 'Run' }, { v: 2, label: 'Pass' }], (x) => { st.type = x; }, why('type'))),
    place('zone', chips('Field zone', st.zone, words(ZONE_WORDS), (x) => { st.zone = x; }, why('zone'))),
    place('move', chips('Carrier\'s move', st.move, PANEL_MOVES.map((m) => ({ v: MOVE_KINDS.indexOf(m as (typeof MOVE_KINDS)[number]) + 1, label: moveLabel(m) })), (x) => { st.move = x; }, why('move'))),
    place('body', chips('Ball carrier', st.body, BODY_BANDS.map((b, i) => ({ v: i, label: i === 0 ? `Under ${BODY_BANDS[1]}` : i === BODY_BANDS.length - 1 ? `${b}+ lb` : `${b}–${BODY_BANDS[i + 1]! - 1}` })), (x) => { st.body = x; }, why('body'))),
    place('area', chips('Where they lined up', st.area, areaChoices(), (x) => { st.area = x === null ? null : toggled(st.area, x); }, areaOff)),
    place('pkg', !pkgOff && o.packages ? o.packages() : el('div', { className: cls(pkgOff) }, [el('span', { text: 'Package' }), ...reason(pkgOff)])),
    folded.length ? el('details', { className: 'film-fold' }, [el('summary', { text: SEARCH_WORDS.otherView(mode, folded.length) }), ...folded]) : null,
    ...(left.length ? [el('p', { className: 'ins-note film-left', text: SEARCH_WORDS.notApplied(left) })] : []),
  ].filter((x): x is HTMLElement => x !== null));
}

/** A result filter's values in the warehouse's `result` column. */
export const resultIn = (k: ResultKind): number[] => resultValues([k]);
