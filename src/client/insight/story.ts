/**
 * The front page, "What became of football": the league's eras (offense and defense) on one timeline with the
 * commissioner's rule changes marked, the start against now, the headline facts (each with its evidence), the
 * concepts' share over every season, the decades, and the league's shape in small multiples. Rollups only, so it
 * paints at once for any number of seasons. Every number comes from src/league/insight.
 */
import { countOf } from '../../franchise/words';
import { decadesOf, erasOf, headlineFacts, leagueLines, PEOPLE_CONFIG, ruleChangeWords, ruleChanges, rulePage, shareStream, subEra, thenAndNow, type Era, type RuleChange } from '../../league/insight';
import { movesStory } from './moves';
import { erasPeopleSection } from './people';
import { settledSection } from './settled';
import { surpriseBox } from './surprise';
import { whatIfLink } from './whatif';
import { chartBox } from '../viz/box';
import { eraRibbon, lineChart, sparkline, streamChart, type Marker } from '../viz/charts';
import { el } from '../ui';
import { factRow, grid, head, kpi, legend, link, section, swatch, type Nav } from './shell';
import { delta, epa, lb, one, pct, span, unitWords } from './words';

/** The rule changes as chart markers ("2051: downs per series 3"). */
export const ruleMarkers = (rc: readonly RuleChange[]): Marker[] => rc.map((c) => ({ x: c.season, label: `${c.season}: ${ruleChangeWords(c)}` }));

/** One line under the title, from the two ends only (no adjectives the numbers don't carry). */
function lede(rows: NonNullable<ReturnType<typeof thenAndNow>>['rows'], seasons: number, first: number, last: number): string {
  const by = new Map(rows.map((r) => [r.id, r]));
  const bits: string[] = [];
  const pts = by.get('points');
  if (pts?.then !== null && pts?.now !== null && pts) bits.push(`points a game went from ${one(pts.then)} to ${one(pts.now)}`);
  const run = by.get('runShare');
  if (run?.then !== null && run?.now !== null && run) bits.push(`runs from ${pct(run.then)} to ${pct(run.now)} of calls`);
  const car = by.get('carrier');
  if (car?.then !== null && car?.now !== null && car) bits.push(`the median ball carrier from ${lb(car.then)} to ${lb(car.now)}`);
  if (!bits.length) return `${countOf(seasons, 'season')}, ${first === last ? first : `${first}–${last}`}.`;
  const last2 = bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : bits[0]!;
  return `Over ${countOf(seasons, 'season')}, ${last2}.`;
}

export function story(nav: Nav): HTMLElement {
  const src = nav.src, rs = src.rollups(), lines = src.seasonLines(), v = src.vocabulary;
  const seasons = rs.map((r) => r.season);
  if (rs.length < 2) {
    return el('div', { className: 'ins-page' }, [head(src.label, 'What became of football', 'Sim two seasons or more and this page tells what changed: the plays that took over, the defenses that answered, the bodies that won, and what each rule change did.'), whatIfLink(nav)].filter((x): x is HTMLElement => !!x));
  }
  const first = seasons[0]!, last = seasons[seasons.length - 1]!;
  const rc = ruleChanges(lines), marks = ruleMarkers(rc);
  const offEras = erasOf(rs, lines, undefined, nav.famSlots, v, 'family'), defEras = erasOf(rs, lines, undefined, nav.callSlots, v, 'call');
  const ends = thenAndNow(rs, lines, undefined, v);
  const facts = headlineFacts(rs).filter((f) => f.influence !== 'rules');
  const ll = leagueLines(rs, lines);
  const stream = shareStream(rs, 'family', nav.famSlots, v);

  /** The leaders of an era ribbon, once each, as a legend (narrow segments carry no label). */
  const eraLegend = (eras: Era[], cube: 'family' | 'call'): HTMLElement | null => {
    const seen = new Map<string, Era>();
    for (const e of eras) if (e.family && !seen.has(e.family)) seen.set(e.family, e);
    return seen.size > 1 ? legend([...seen.values()].map((e) => ({ label: e.label, slot: e.slot || ('o' as const), go: () => nav.go(cube === 'family' ? { k: 'family', key: e.family! } : { k: 'call', key: e.family! }) }))) : null;
  };
  const ribbon = (eras: Era[], cube: 'family' | 'call', title: string): HTMLElement => chartBox(
    (w) => eraRibbon(eras.map((e) => ({ from: e.from, to: e.to, slot: e.slot, label: e.label, sub: `${span(e.from, e.to)}${e.share !== null ? ` · ${pct(e.share)}` : ''}` })), seasons, w, title, marks),
    { onMark: (i) => { const e = eras[i]; if (e) nav.go({ k: 'era', cube, from: e.from, to: e.to }); }, className: 'ins-ribbon' },
  );

  const endsCard = ends ? section(`${span(ends.then.from, ends.then.to)} against ${span(ends.now.from, ends.now.to)}`, [
    grid(ends.rows.map((r) => {
      if (r.unit === 'text') return kpi(r.label, r.nowText ?? '–', { sub: r.thenText === r.nowText ? 'the same at the start' : `was ${r.thenText ?? '–'}` });
      const series = r.id === 'runShare' ? ll.runShare : r.id === 'points' ? ll.points : r.id === 'epa' ? ll.epa : r.id === 'carrier' ? ll.carrierLb : ll.families;
      const d = delta(r.then, r.now, r.unit);
      return kpi(r.label, unitWords(r.now, r.unit), {
        change: d ? `${d} since ${ends.then.from}` : null,
        tone: 'plain',
        chart: chartBox((w) => sparkline(series, Math.min(w, 220), 34, 1, `${r.label} by season`), { className: 'ins-spark' }),
      });
    }), 'ins-kpis'),
  ], { note: `Each end averages its ${ends.then.to - ends.then.from + 1} seasons.` }) : null;

  const decades = decadesOf(rs, lines, undefined, 3, v);
  const decadeCards = section('By decade', [
    el('div', { className: 'ins-decades' }, decades.map((d) => el('button', { className: 'ins-decade', onClick: () => nav.go({ k: 'decade', from: d.from }) }, [
      el('span', { className: 'ins-decade-years', text: span(d.from, d.to) }),
      el('b', { className: 'ins-decade-lead', text: d.families[0]?.label ?? '–' }),
      el('span', { className: 'ins-decade-line', text: `Runs ${pct(d.runShare)} · ${epa(d.epa)} a play · ${one(d.points)} pts a game` }),
      el('span', { className: 'ins-decade-line', text: d.champions[0] ? `Most titles: ${v.team(d.champions[0].team).name} (${d.champions[0].titles})` : 'No champion yet' }),
      ...(d.rules.length ? [el('span', { className: 'ins-decade-rule', text: `${d.rules.length} ${d.rules.every((c) => c.changes.length) ? 'rule ' : ''}change${d.rules.length > 1 ? 's' : ''}` })] : []),
    ]))),
  ], { note: 'Summed from each season on the fly.' });

  const smalls = section('The league\'s shape', [
    grid([
      small('Runs called', ll.seasons, ll.runShare, (x) => pct(x), marks, 1, () => nav.go({ k: 'trends', view: 'mix' })),
      small('Points a game', ll.seasons, ll.points, one, marks, 2, () => nav.go({ k: 'trends', view: 'scoring' })),
      small('Points added a play', ll.seasons, ll.epa, epa, marks, 3, () => nav.go({ k: 'trends', view: 'scoring' })),
      small('Ball carrier (median)', ll.seasons, ll.carrierLb, lb, marks, 4, () => nav.go({ k: 'trends', view: 'bodies' })),
    ], 'ins-smalls'),
  ], { note: 'Dots on the top edge are rule changes. Tap a chart for its trend.' });

  return el('div', { className: 'ins-page ins-story' }, [
    head(`${src.label} · ${first}–${last}`, 'What became of football', ends ? lede(ends.rows, rs.length, first, last) : undefined),
    surpriseBox(nav),
    whatIfLink(nav),
    section('Eras', [
      el('p', { className: 'ins-eyebrow', text: 'Offense: the concept run most' }), ribbon(offEras, 'family', 'Offensive eras'),
      eraLegend(offEras, 'family'),
      el('p', { className: 'ins-eyebrow', text: 'Defense: the call made most' }), ribbon(defEras, 'call', 'Defensive eras'),
      eraLegend(defEras, 'call'),
      rc.length ? el('div', { className: 'ins-rules' }, rc.map((c) => link(`${c.season} · ${ruleChangeWords(c, false)}`, () => nav.go({ k: 'rule', season: c.season }), 'ins-rule-chip'))) : null,
    ].filter((x): x is HTMLElement => !!x), { note: 'An era is three seasons or more with one leader. Tap one to open it; the gold ticks are rule changes.' }),
    settledSection(nav),
    insideEras(nav, offEras),
    rulesAnswered(nav, rc),
    endsCard,
    erasPeopleSection(nav),
    movesStory(nav),
    facts.length ? section('What changed', facts.map((f) => factRow(nav, f)), { note: 'Counted from every snap; each links to its evidence.' }) : null,
    section('Concepts, every season', [
      chartBox((w) => streamChart({ ...stream, markers: marks, label: 'Share of snaps by concept' }, w, w < 500 ? 220 : 280), { onPick: (i) => nav.go({ k: 'season', season: seasons[i]! }) }),
      legend([...stream.series.map((s) => ({ label: s.label, slot: s.slot, go: () => nav.go({ k: 'family', key: s.key }) })), { label: 'Other', slot: 'o' as const }]),
    ], { note: 'Share of scrimmage snaps. Tap a season to open it, a name for its story.', action: link('All trends ›', () => nav.go({ k: 'trends', view: 'concepts' })) }),
    decadeCards,
    smalls,
  ].filter((x): x is HTMLElement => !!x));
}

/** A small line chart that opens its trend. */
function small(title: string, seasons: number[], values: (number | null)[], fmt: (v: number) => string, marks: Marker[], slot: number, go: () => void): HTMLElement {
  const lastV = [...values].reverse().find((x) => x !== null) ?? null;
  return el('div', { className: 'ins-small' }, [
    el('div', { className: 'ins-small-head' }, [el('span', { text: title }), el('b', { text: lastV === null ? '–' : fmt(lastV) })]),
    chartBox((w) => lineChart({ seasons, series: [{ label: title, slot, values }], fmt, label: title, markers: marks }, w, 130), { onPick: () => go() }),
  ]);
}

/** Inside each long reign: the leader's share over it, the #2 concept's rise and fall, and the sharp shifts. */
function insideEras(nav: Nav, eras: readonly Era[]): HTMLElement | null {
  const rs = nav.src.rollups(), v = nav.src.vocabulary;
  const subs = eras.map((e) => ({ e, s: subEra(rs, e) })).filter((x): x is { e: Era; s: NonNullable<ReturnType<typeof subEra>> } => !!x.s);
  if (!subs.length) return null;
  const sign = (a: number, b: number): string => `${b >= a ? '+' : '−'}${Math.abs((b - a) * 100).toFixed(0)} pts`;
  return section('Inside the long eras', subs.map(({ e, s }) => {
    const ch = s.challenger;
    const lines: (HTMLElement | null)[] = [
      el('p', { text: leaderWords(e.label, s) }),
      chartBox((w) => lineChart({ seasons: s.trend.map((x) => x.season), series: [{ label: e.label, slot: e.slot || 1, values: s.trend.map((x) => x.leader) }, ...(ch ? [{ label: v.family(ch.key), slot: nav.famSlots.get(ch.key) || 2, values: s.trend.map((x) => x.challenger) }] : [])], fmt: (x) => pct(x), label: `${e.label} and its challenger, share of snaps`, min: 0 }, w, 130), { onPick: (i) => nav.go({ k: 'season', season: s.trend[i]!.season }) }),
      ch ? el('p', {}, [
        document.createTextNode('The challenger: '),
        link(v.family(ch.key), () => nav.go({ k: 'family', key: ch.key }), 'ins-inline'),
        document.createTextNode(`, second in ${ch.seasonsSecond} of its ${s.to - s.from + 1} seasons. It rose in ${ch.rise}, peaked at ${pct(ch.peak.share)} in ${ch.peak.season}${ch.fall !== null ? ` and fell back by ${ch.fall}` : ' and was still up at the end'}.`),
      ]) : null,
      s.movers.length ? el('p', {}, [document.createTextNode(`From its first ${Math.max(1, Math.floor((s.to - s.from + 1) / 3))} seasons to its last: `), ...s.movers.flatMap((m, i) => [...(i ? [document.createTextNode(', ')] : []), link(v.family(m.key), () => nav.go({ k: 'family', key: m.key }), 'ins-inline'), document.createTextNode(` ${pct(m.from, 1)} → ${pct(m.to, 1)}`)]), document.createTextNode('.')]) : null,
      s.shifts.length ? el('div', { className: 'ins-chiprow' }, s.shifts.slice(0, 6).map((x) => link(`${x.season}: ${sign(x.from, x.to)}`, () => nav.go({ k: 'season', season: x.season }), 'ins-pill'))) : null,
    ];
    return el('article', { className: 'ins-sub-era' }, [
      el('button', { className: 'ins-era-people-head', onClick: () => nav.go({ k: 'era', cube: 'family', from: e.from, to: e.to }) }, [swatch(e.slot || 'o'), el('b', { text: e.label }), el('span', { text: span(e.from, e.to) })]),
      ...lines.filter((x): x is HTMLElement => !!x),
    ]);
  }), { note: `Reigns of ${PEOPLE_CONFIG.subEraMin} seasons or more. The challenger ran second most often; shift chips are seasons the leader's share moved ${Math.round(PEOPLE_CONFIG.shiftShare * 100)} points or more from the year before.` });
}

/** Each rule change and how the league answered: the concept and the defensive call that moved most across it. */
function rulesAnswered(nav: Nav, rc: readonly RuleChange[]): HTMLElement | null {
  if (!rc.length) return null;
  const src = nav.src, rs = src.rollups(), lines = src.seasonLines();
  const pts = (m: { before: number; after: number }): string => `${m.after >= m.before ? '+' : '−'}${Math.abs((m.after - m.before) * 100).toFixed(1)} pts`;
  return section('Rules and answers', rc.map((c) => {
    const p = rulePage(rs, lines, c.season, undefined, src.vocabulary);
    const fam = p?.movers[0], call = p?.callMovers[0], pg = p?.rows.find((x) => x.id === 'points');
    return el('button', { className: 'ins-answer', onClick: () => nav.go({ k: 'rule', season: c.season }) }, [
      el('span', { className: 'ins-answer-season', text: String(c.season) }),
      el('span', { className: 'ins-answer-body' }, [
        el('b', { text: ruleChangeWords(c) }),
        ...(fam ? [el('span', { text: `Offenses: ${fam.label} ${pts(fam)}` })] : []),
        ...(call ? [el('span', { text: `Defenses: ${call.label} ${pts(call)}` })] : []),
        ...(pg && pg.before !== null && pg.after !== null ? [el('span', { text: `Points a game ${one(pg.before)} → ${one(pg.after)}` })] : []),
      ]),
      el('span', { className: 'ins-chev', text: '›' }),
    ]);
  }), { note: 'The five seasons each side of each change: the concept and the call whose share moved most.' });
}

/** The leader's share over a reign in words; its low is named only when it isn't the first or last season. */
function leaderWords(label: string, s: NonNullable<ReturnType<typeof subEra>>): string {
  const low = s.leader.low.season !== s.from && s.leader.low.season !== s.to ? `, fell to ${pct(s.leader.low.share)} in ${s.leader.low.season}` : '';
  const peak = s.leader.peak.season !== s.from && s.leader.peak.season !== s.to ? `, peaked at ${pct(s.leader.peak.share)} in ${s.leader.peak.season}` : '';
  return `${label} held ${pct(s.leader.start)} of snaps in ${s.from}${peak}${low} and ${s.leader.end >= s.leader.start ? 'ended at' : 'was down to'} ${pct(s.leader.end)} in ${s.to}.`;
}
