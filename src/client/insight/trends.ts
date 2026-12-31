/**
 * Trends: one chart a view over every season, each tap a drill-down. Concepts and defenses as share streams (top N
 * + Other, colour fixed to the key), the run/pass mix and what each earned, the starters' and ball carriers' bodies, and scoring.
 * Rollups only.
 */
import type { Position } from '../../franchise/positions';
import { countOf } from '../../franchise/words';
import { leagueLines, ruleChanges, shareStream, type Stream } from '../../league/insight';
import { epaPerPlay, type SeasonRollup } from '../../league/warehouse';
import { chip } from '../kit';
import { chartBox } from '../viz/box';
import { lineChart, streamChart } from '../viz/charts';
import { el } from '../ui';
import { starterBodies } from './bodies';
import { movesTrend } from './moves';
import { ruleMarkers } from './story';
import { legend, link, section, table, type Nav, type TrendView } from './shell';
import { epa, lb, one, pct } from './words';

const VIEWS: { id: TrendView; label: string }[] = [
  { id: 'concepts', label: 'Concepts' },
  { id: 'defenses', label: 'Defenses' },
  { id: 'mix', label: 'Run / pass' },
  { id: 'bodies', label: 'Bodies' },
  { id: 'moves', label: 'Moves' },
  { id: 'scoring', label: 'Scoring' },
];

/** Ball-carrier weight bands (lb, lower edges) for the bodies stream. */
export const BODY_BANDS = [0, 200, 220, 240] as const;
const bandLabel = (i: number): string => (i === 0 ? `Under ${BODY_BANDS[1]} lb` : i === BODY_BANDS.length - 1 ? `${BODY_BANDS[i]}+ lb` : `${BODY_BANDS[i]}–${BODY_BANDS[i + 1]! - 1} lb`);

/** Carries by weight band, as shares of the carries with a known carrier. */
export function bodyStream(rs: readonly SeasonRollup[]): Stream {
  const series = BODY_BANDS.map((_, i) => ({ key: String(i), label: bandLabel(i), slot: i + 1, values: [] as number[] }));
  for (const r of rs) {
    const n = new Array<number>(BODY_BANDS.length).fill(0);
    for (const [k, l] of Object.entries(r.cubes.body)) {
      if (k === 'none') continue;
      const w = Number(k);
      let b = 0;
      for (let i = 0; i < BODY_BANDS.length; i++) if (w >= BODY_BANDS[i]!) b = i;
      n[b] = (n[b] ?? 0) + l[0];
    }
    const all = n.reduce((a, b) => a + b, 0);
    series.forEach((s, i) => s.values.push(all ? Math.round((n[i]! / all) * 1000) / 1000 : 0));
  }
  return { seasons: rs.map((r) => r.season), series, other: rs.map(() => 0) };
}

export function trends(nav: Nav, view: TrendView = 'concepts', pos?: Position): HTMLElement {
  const src = nav.src, rs = src.rollups(), lines = src.seasonLines(), v = src.vocabulary;
  const seasons = rs.map((r) => r.season), marks = ruleMarkers(ruleChanges(lines));
  const pickSeason = (i: number): void => { const s = seasons[i]; if (s !== undefined) nav.go({ k: 'season', season: s }); };
  const tabs = el('div', { className: 'ins-chips' }, VIEWS.map((x) => chip(x.label, x.id === view, () => nav.swap({ k: 'trends', view: x.id }))));
  tabs.setAttribute('role', 'tablist');
  const body: HTMLElement[] = [];
  const last = rs[rs.length - 1];

  if (!rs.length) body.push(el('p', { className: 'ins-note', text: 'No seasons with plays yet.' }));
  else if (view === 'concepts' || view === 'defenses') {
    const cube = view === 'concepts' ? 'family' : 'call', slots = cube === 'family' ? nav.famSlots : nav.callSlots;
    const st = shareStream(rs, cube, slots, v);
    const open = (key: string): void => nav.go(cube === 'family' ? { k: 'family', key } : { k: 'call', key });
    body.push(section(view === 'concepts' ? 'Share of snaps by concept' : 'Share of snaps by defensive call', [
      chartBox((w) => streamChart({ ...st, markers: marks, label: `Share of snaps by ${cube === 'family' ? 'concept' : 'call'}` }, w, w < 500 ? 240 : 320), { onPick: pickSeason }),
      legend([...st.series.map((s) => ({ label: s.label, slot: s.slot, go: () => open(s.key) })), { label: 'Other', slot: 'o' as const }]),
    ], { note: `The ${st.series.length} most-used over every season, the rest as Other. Tap a season to open it.` }));
    // Every key with its peak and where it is now.
    const all = new Map<string, { snaps: number; epa: number; peak: number; peakAt: number; now: number }>();
    for (const r of rs) for (const [k, l] of Object.entries(r.cubes[cube])) {
      const x = all.get(k) ?? { snaps: 0, epa: 0, peak: 0, peakAt: r.season, now: 0 };
      const share = r.total[0] ? l[0] / r.total[0] : 0;
      x.snaps += l[0]; x.epa += l[1];
      if (share > x.peak) { x.peak = share; x.peakAt = r.season; }
      if (r === last) x.now = share;
      all.set(k, x);
    }
    const rows = [...all.entries()].sort((a, b) => b[1].snaps - a[1].snaps).slice(0, 24);
    body.push(section(view === 'concepts' ? 'Every concept' : 'Every call', [table(
      [{ label: view === 'concepts' ? 'Concept' : 'Call' }, { label: 'Peak', num: true }, { label: `${last?.season ?? ''}`, num: true }, { label: 'Pts / play', num: true }],
      rows.map(([k, x]) => ({ cells: [view === 'concepts' ? v.family(k) : v.call(k), `${pct(x.peak)} · ${x.peakAt}`, pct(x.now), epa(x.snaps ? x.epa / 100 / x.snaps : null)], go: () => open(k) })),
    )], { note: view === 'concepts' ? 'Points added a play by the offense running it, all seasons.' : 'Points added a play by the offenses it faced, all seasons (lower held them better).' }));
  } else if (view === 'mix') {
    const ll = leagueLines(rs, lines);
    const byType = (t: 'run' | 'pass'): (number | null)[] => rs.map((r) => (r.cubes.type[t]?.[0] ? Math.round(epaPerPlay(r.cubes.type[t]) * 1000) / 1000 : null));
    body.push(section('Runs called', [chartBox((w) => lineChart({ seasons: ll.seasons, series: [{ label: 'Runs called', slot: 1, values: ll.runShare }], fmt: (x) => pct(x), label: 'Run share of calls', markers: marks }, w, 200), { onPick: (i) => { const s = ll.seasons[i]; if (s !== undefined && seasons.includes(s)) nav.go({ k: 'season', season: s }); } })], { note: 'Runs over runs + passes, scrimmage snaps.' }));
    body.push(section('What each earned', [chartBox((w) => lineChart({ seasons, series: [{ label: 'Runs', slot: 1, values: byType('run') }, { label: 'Passes', slot: 2, values: byType('pass') }], fmt: epa, label: 'Points added a play, runs and passes', zero: true, markers: marks }, w, 220), { onPick: pickSeason }),
      legend([{ label: 'Runs', slot: 1 }, { label: 'Passes', slot: 2 }])], { note: 'Points added a play, by the kind of play called.' }));
  } else if (view === 'bodies') {
    const ll = leagueLines(rs, lines), st = bodyStream(rs);
    body.push(...starterBodies(nav, pos, marks, (s) => { if (seasons.includes(s)) nav.go({ k: 'season', season: s }); }));
    body.push(section('The median ball carrier', [chartBox((w) => lineChart({ seasons: ll.seasons, series: [{ label: 'Median carrier', slot: 4, values: ll.carrierLb }], fmt: lb, label: 'Median ball-carrier weight', markers: marks }, w, 200), { onPick: pickSeason })], { note: 'The first man to carry the ball on each snap (runs and catches).' }));
    body.push(section('Carries by body', [chartBox((w) => streamChart({ ...st, markers: marks, label: 'Share of carries by weight' }, w, w < 500 ? 220 : 280), { onPick: pickSeason }),
      legend(st.series.map((s) => ({ label: s.label, slot: s.slot })))], { note: 'Share of carries with a known carrier, by his weight.' }));
  } else if (view === 'moves') {
    body.push(...movesTrend(nav, marks, pickSeason));
  } else {
    const ll = leagueLines(rs, lines);
    body.push(section('Points a game', [chartBox((w) => lineChart({ seasons: ll.seasons, series: [{ label: 'Points a game', slot: 2, values: ll.points }], fmt: one, label: 'Points per team per game', markers: marks }, w, 200), { onPick: (i) => { const s = ll.seasons[i]; if (s !== undefined && seasons.includes(s)) nav.go({ k: 'season', season: s }); } })], { note: 'Per team per game, every season played.' }));
    body.push(section('Per play', [chartBox((w) => lineChart({ seasons: ll.seasons, series: [{ label: 'Points added a play', slot: 3, values: ll.epa }], fmt: epa, label: 'Points added a play', zero: true, markers: marks }, w, 180), { onPick: pickSeason }),
      chartBox((w) => lineChart({ seasons: ll.seasons, series: [{ label: 'Success rate', slot: 1, values: ll.success }], fmt: (x) => pct(x), label: 'Success rate', markers: marks }, w, 160), { onPick: pickSeason }),
      chartBox((w) => lineChart({ seasons: ll.seasons, series: [{ label: 'Yards a play', slot: 4, values: ll.yards }], fmt: one, label: 'Yards a play', markers: marks }, w, 160), { onPick: pickSeason }),
    ], { note: 'Points added, success rate and yards, every scrimmage snap.' }));
  }
  return el('div', { className: 'ins-page ins-trends' }, [
    el('header', { className: 'ins-head' }, [el('span', { className: 'ins-kicker', text: `${src.label} · ${countOf(seasons.length, 'season')}` }), el('h1', { className: 'ins-title', text: 'Trends' })]),
    tabs,
    ...body,
    el('p', { className: 'ins-foot' }, [link('Ask your own question ›', () => nav.go({ k: 'explore' }))]),
  ]);
}
