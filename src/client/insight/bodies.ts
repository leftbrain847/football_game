/**
 * Trends, Bodies: what a starter at each position looks like, season by season (height, weight, speed, strength), with
 * the rule changes marked, and every position's first seasons against its last. The numbers are the league's own
 * record (src/league/insight/bodies.ts). DOM only.
 */
import { POSITION_SPECS, type Position } from '../../franchise/positions';
import { bodyEnds, bodyHistory, bodyPositions, ruleChanges, ruleChangeWords, type BodyMeasure } from '../../league/insight';
import { chip } from '../kit';
import { chartBox } from '../viz/box';
import { lineChart, type Marker } from '../viz/charts';
import { el } from '../ui';
import { link, section, table, type Nav } from './shell';
import { lb, one } from './words';

/** 74.6 → 6′2½″: feet and inches to the half inch, so a slow change over the seasons shows. */
export function feet(inches: number): string {
  const half = Math.round(inches * 2) / 2, ft = Math.floor(half / 12), rest = half - ft * 12;
  return `${ft}′${Math.floor(rest)}${rest % 1 ? '½' : ''}″`;
}

const signed = (v: number, unit: string): string => (Math.abs(v) < 0.05 ? 'same' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}${unit}`);

export const BODIES_UI = {
  /** The position opened first: the one the league's bodies change shows up in most (the ball carrier's). */
  first: 'RB' as Position,
  /** Each chart's height (px). */
  chart: 132,
  /** `span`: the least a chart's scale covers, so a quarter inch from one season to the next doesn't draw as a cliff. */
  measures: [
    { id: 'heightIn', label: 'Height', fmt: feet, unit: ' in', span: 3 },
    { id: 'weightLb', label: 'Weight', fmt: (v: number) => lb(Math.round(v)), unit: ' lb', span: 20 },
    { id: 'speed', label: 'Speed', fmt: one, unit: '', span: 12 },
    { id: 'strength', label: 'Strength', fmt: one, unit: '', span: 12 },
  ] as const satisfies readonly { id: BodyMeasure; label: string; fmt: (v: number) => string; unit: string; span: number }[],
  /** The body's colour in the insight charts (the median ball carrier's too). */
  slot: 4,
  words: {
    title: 'What a starter looks like',
    note: 'The first man at every spot on every team, kick returners included, averaged each season. Speed and strength are ratings.',
    rules: 'Rule changes',
    all: 'Every position',
  },
};

/** A chart's ends: the values', opened out evenly to `span` when they cover less. */
export function scaleOf(values: readonly number[], span: number): { min?: number; max?: number } {
  if (!values.length) return {};
  const lo = Math.min(...values), hi = Math.max(...values), more = Math.max(0, span - (hi - lo)) / 2;
  return { min: Math.floor((lo - more) * 2) / 2, max: Math.ceil((hi + more) * 2) / 2 };
}

/** The Bodies view's starter sections; none for a league whose history has no starters. */
export function starterBodies(nav: Nav, pos: Position | undefined, marks: Marker[], pickSeason: (season: number) => void): HTMLElement[] {
  const history = nav.src.almanac?.()?.history ?? [], positions = bodyPositions(history), W = BODIES_UI.words;
  if (!positions.length) return [];
  const at = pos && positions.includes(pos) ? pos : positions.includes(BODIES_UI.first) ? BODIES_UI.first : positions[0]!;
  const open = (p: Position): void => nav.swap({ k: 'trends', view: 'bodies', pos: p });
  const b = bodyHistory(history, at), rc = ruleChanges(nav.src.seasonLines());
  const picker = el('div', { className: 'ins-chips ins-body-pos' }, positions.map((p) => { const c = chip(p, p === at, () => open(p)); c.setAttribute('aria-label', POSITION_SPECS[p].label); return c; }));
  const charts = BODIES_UI.measures.map((m) => {
    const values = b.by[m.id], seen = values.filter((v): v is number => v !== null), last = values[values.length - 1] ?? null;
    return el('div', { className: 'ins-small' }, [
      el('div', { className: 'ins-small-head' }, [el('span', { text: m.label }), el('b', { text: last === null ? '–' : m.fmt(last) })]),
      chartBox((w) => lineChart({ seasons: b.seasons, series: [{ label: m.label, slot: BODIES_UI.slot, values }], fmt: m.fmt, label: `${m.label} of starting ${POSITION_SPECS[at].label.toLowerCase()}s by season`, markers: marks, ...scaleOf(seen, m.span) }, w, BODIES_UI.chart), { onPick: (i) => { const s = b.seasons[i]; if (s !== undefined) pickSeason(s); } }),
    ]);
  });
  const ends = bodyEnds(history), span = ends[0]?.span ?? 0;
  const out = [section(W.title, [picker, ...charts,
    rc.length ? el('div', { className: 'ins-rules' }, rc.map((c) => link(`${c.season} · ${ruleChangeWords(c, false)}`, () => nav.go({ k: 'rule', season: c.season }), 'ins-rule-chip'))) : null,
  ], { note: `${W.note}${rc.length ? ' Dashed lines are rule changes.' : ''}` })];
  if (ends.length) {
    const years = b.seasons, first = span > 1 ? `${years[0]}–${years[span - 1]}` : `${years[0]}`, last = span > 1 ? `${years[years.length - span]}–${years[years.length - 1]}` : `${years[years.length - 1]}`;
    out.push(section(W.all, [table(
      [{ label: '' }, ...BODIES_UI.measures.map((m) => ({ label: m.label, num: true }))],
      ends.map((e) => ({
        cells: [e.pos, ...BODIES_UI.measures.map((m) => {
          const now = e.now[m.id], then = e.then[m.id];
          return now === null ? '–' : el('span', { className: 'ins-body-cell' }, [el('span', { text: m.id === 'weightLb' ? String(Math.round(now)) : m.fmt(now) }), ...(then === null ? [] : [el('small', { text: signed(now - then, m.unit.trim() ? m.unit : '') })])]);
        })],
        // The charts are up the page: go to them.
        go: () => { open(e.pos); document.querySelector('.ins-body-pos')?.scrollIntoView({ block: 'center' }); },
      })),
    )], { note: `Starters in ${last}, and the change since ${first}. Tap a position for its seasons.` }));
  }
  return out;
}
