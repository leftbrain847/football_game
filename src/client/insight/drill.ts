/**
 * The drill-down pages, one template each: an era, a decade, a season, a concept family, a defensive call, a team, a
 * rule change (before and after), one snap (its film, replayed from its logged row) and a comparison of two spans.
 * Rollups paint each page at once; what needs the per-play index (who ran a concept, its counters, a team's identity
 * by season) fills in when the index is read. Every number comes from src/league/insight.
 */
import { countOf } from '../../franchise/words';
import { speedEdits, speedsAfter } from '../../league/adapt/speed_words';
import { isLearning, learnedAfter, learnedFirst, learningEdits } from '../../league/learning/words';
import {
  compare, decadesOf, erasOf, familyDetail, familyPage, ruleChangeWords, ruleChanges, rulePage, seasonInsight, shareStream,
  situationWords, snapFacts, snapFilm, teamDetail, teamPage, ruleEdits, type Era, type RuleChange,
} from '../../league/insight';
import { copyGraph, epaPerPlay, findId, gradeSeason, whatChanged, type SeasonRollup } from '../../league/warehouse';
import type { Warehouse } from '../../league/playlog';
import { filmPlayer, playViews } from '../league/playview';
import { chartBox } from '../viz/box';
import { barList, lineChart, streamChart } from '../viz/charts';
import { tipBox } from '../tips/wait';
import { el } from '../ui';
import { indexesFor, ask } from './data';
import { familyFilm, teamFilm } from './film_links';
import '../league/league.css';
import type { DeepPartial, GameConfig } from '../../../engine/src';
import { leadersSection, movesSpanSection, teamMovesSection } from './moves';
import { playGo, playNameLink, staffSection } from './people';
import { factRow, grid, head, kpi, legend, link, section, table, later, type Nav, type Route } from './shell';
import { ruleMarkers } from './story';
import { delta, epa, int, lb, one, pct, span, unitWords } from './words';
import { watch3dButton } from '../game/watch3d';
import { entryOf } from '../../league/store/reels';
import { COL } from '../../league/playlog';
import { PLAYOFF_WEEK } from '../../league/season';
import { weekWords } from '../../league/playweek';
import { saveToReel } from './reels';

const r3 = (x: number): number => Math.round(x * 1000) / 1000;
const within = (rs: readonly SeasonRollup[], from: number, to: number): SeasonRollup[] => rs.filter((r) => r.season >= from && r.season <= to);
/** A week in a sentence: "week 4", "playoffs, round 1". */
const lowerWeek = (week: number): string => weekWords(week).toLowerCase();
const page = (cls: string, kids: (Node | null)[]): HTMLElement => el('div', { className: `ins-page ${cls}` }, kids.filter((k): k is Node => !!k));
const missing = (what: string): HTMLElement => page('ins-missing', [head('Not here', what)]);

/** A span's stream of concepts (or calls), with its colour slots and taps. */
function spanStream(nav: Nav, rs: readonly SeasonRollup[], cube: 'family' | 'call', title: string, focus?: string): HTMLElement {
  const st = shareStream(rs, cube, cube === 'family' ? nav.famSlots : nav.callSlots, nav.src.vocabulary);
  const seasons = rs.map((r) => r.season);
  return section(title, [
    chartBox((w) => streamChart({ ...st, label: title, ...(focus ? { focus } : {}), markers: ruleMarkers(ruleChanges(nav.src.seasonLines())).filter((m) => m.x >= seasons[0]! && m.x <= seasons[seasons.length - 1]!) }, w, w < 500 ? 200 : 240), { onPick: (i) => nav.go({ k: 'season', season: seasons[i]! }) }),
    legend([...st.series.filter((s) => s.values.some((x) => x > 0)).map((s) => ({ label: s.label, slot: s.slot, go: () => nav.go(cube === 'family' ? { k: 'family', key: s.key } : { k: 'call', key: s.key }) })), { label: 'Other', slot: 'o' as const }]),
  ]);
}

/** Champions as tappable team names. */
const champs = (nav: Nav, cs: { team: string; titles: number }[]): HTMLElement =>
  el('div', { className: 'ins-chiprow' }, cs.slice(0, 6).map((c) => link(`${nav.src.vocabulary.team(c.team).name}${c.titles > 1 ? ` ×${c.titles}` : ''}`, () => nav.go({ k: 'team', team: c.team }), 'ins-pill')));

// --- era and decade -------------------------------------------------------------------------------------------

export function eraPage(nav: Nav, r: Extract<Route, { k: 'era' }>): HTMLElement {
  const src = nav.src, rs = src.rollups(), lines = src.seasonLines(), v = src.vocabulary;
  const eras = erasOf(rs, lines, undefined, r.cube === 'family' ? nav.famSlots : nav.callSlots, v, r.cube);
  const i = eras.findIndex((e) => e.from === r.from && e.to === r.to), e: Era | undefined = eras[i];
  if (!e) return missing('That era isn\'t in this league any more.');
  const sub = within(rs, e.from, e.to), prev = eras[i - 1];
  const facts = whatChanged(rs, { from: e.from, to: e.to });
  const what = r.cube === 'family' ? 'concept' : 'defense';
  return page('ins-era', [
    head(`${r.cube === 'family' ? 'Offensive' : 'Defensive'} era · ${span(e.from, e.to)}`, e.kind === 'reign' ? e.label : 'Open years',
      e.kind === 'reign' ? `The most-used ${what} for ${e.to - e.from + 1} seasons in a row, on ${pct(e.share)} of snaps on average.` : `No ${what} led three seasons running: ${e.leaders.slice(0, 3).map(r.cube === 'family' ? v.family : v.call).join(', ')}${e.leaders.length > 3 ? '…' : ''} took turns.`),
    grid([
      kpi('Runs called', pct(e.runShare)), kpi('Points added a play', epa(e.epa)), kpi('Points a game', one(e.points)), kpi('Ball carrier (median)', lb(e.carrierLb)),
    ], 'ins-kpis'),
    e.family && r.cube === 'family' ? el('p', { className: 'ins-foot' }, [link(`The story of ${e.label} ›`, () => nav.go({ k: 'family', key: e.family! }))]) : null,
    e.family && r.cube === 'call' ? el('p', { className: 'ins-foot' }, [link(`${e.label}: every season ›`, () => nav.go({ k: 'call', key: e.family! }))]) : null,
    spanStream(nav, sub, r.cube, r.cube === 'family' ? 'Concepts in the era' : 'Calls in the era', e.family ?? undefined),
    e.champions.length ? section('Champions', [champs(nav, e.champions)]) : null,
    e.rules.length ? section(changesTitle(e.rules), e.rules.map((c) => ruleLine(nav, c))) : null,
    facts.filter((f) => f.influence !== 'rules').length ? section('What changed', facts.filter((f) => f.influence !== 'rules').slice(0, 10).map((f) => factRow(nav, f))) : null,
    prev ? el('p', { className: 'ins-foot' }, [link(`Compare with ${span(prev.from, prev.to)} ›`, () => nav.go({ k: 'compare', a: [prev.from, prev.to], b: [e.from, e.to] }))]) : null,
  ]);
}

export function decadePage(nav: Nav, r: Extract<Route, { k: 'decade' }>): HTMLElement {
  const src = nav.src, rs = src.rollups(), lines = src.seasonLines(), v = src.vocabulary;
  const ds = decadesOf(rs, lines, undefined, 8, v), k = ds.findIndex((d) => d.from === r.from), d = ds[k];
  if (!d) return missing('No seasons in that decade.');
  const prev = ds[k - 1];
  return page('ins-decade-page', [
    head(`Decade · ${d.seasons} seasons with plays`, span(d.from, d.to), d.families[0] ? `${d.families[0].label} was the most-run concept, on ${pct(d.families[0].share)} of ${int(d.snaps)} snaps.` : undefined),
    grid([
      kpi('Runs called', pct(d.runShare), { change: prev ? delta(prev.runShare, d.runShare, 'share') : null }),
      kpi('Points added a play', epa(d.epa), { change: prev ? delta(prev.epa, d.epa, 'epa') : null }),
      kpi('Points a game', one(d.points), { change: prev ? delta(prev.points, d.points, 'points') : null }),
      kpi('Ball carrier (median)', lb(d.carrierLb), { change: prev ? delta(prev.carrierLb, d.carrierLb, 'lb') : null }),
    ], 'ins-kpis'),
    prev ? el('p', { className: 'ins-note', text: `Changes against ${span(prev.from, prev.to)}.` }) : null,
    spanStream(nav, within(rs, d.from, d.to), 'family', 'Concepts'),
    section('Top concepts and calls', [grid([
      chartBox((w) => barList(d.families.map((f) => ({ key: f.key, label: f.label, value: f.share, slot: nav.famSlots.get(f.key) ?? 0, note: `${epa(f.epa)} a play` })), w, { fmt: (x) => pct(x, 1), label: 'Top concepts by share' }), { onMark: (i) => nav.go({ k: 'family', key: d.families[i]!.key }), caption: 'Concepts, share of snaps' }),
      chartBox((w) => barList(d.calls.map((f) => ({ key: f.key, label: f.label, value: f.share, slot: nav.callSlots.get(f.key) ?? 0, note: `${epa(f.epa)} a play allowed` })), w, { fmt: (x) => pct(x, 1), label: 'Top calls by share' }), { onMark: (i) => nav.go({ k: 'call', key: d.calls[i]!.key }), caption: 'Defensive calls, share of snaps' }),
    ], 'ins-two')]),
    movesSpanSection(nav, d.from, d.to),
    d.champions.length ? section('Champions', [champs(nav, d.champions)]) : null,
    d.rules.length ? section(changesTitle(d.rules), d.rules.map((c) => ruleLine(nav, c))) : null,
    d.facts.filter((f) => f.influence !== 'rules').length ? section('What changed', d.facts.filter((f) => f.influence !== 'rules').slice(0, 10).map((f) => factRow(nav, f))) : null,
    prev ? el('p', { className: 'ins-foot' }, [link(`Compare with ${span(prev.from, prev.to)} ›`, () => nav.go({ k: 'compare', a: [prev.from, prev.to], b: [d.from, d.to] }))]) : null,
  ]);
}

const ruleLine = (nav: Nav, c: RuleChange): HTMLElement =>
  el('button', { className: 'ins-rule-line', onClick: () => nav.go({ k: 'rule', season: c.season }) }, [
    el('b', { text: String(c.season) }),
    el('span', { text: ruleChangeWords(c) }),
    el('span', { className: 'ins-chev', text: '›' }),
  ]);

// --- season ---------------------------------------------------------------------------------------------------

export function seasonPage(nav: Nav, r: Extract<Route, { k: 'season' }>): HTMLElement {
  const src = nav.src, rs = src.rollups(), v = src.vocabulary;
  const s = seasonInsight(rs, r.season, nav.famSlots, 8, v), line = src.seasonLines().find((l) => l.season === r.season);
  if (!s) return missing(`No plays logged for ${r.season}.`);
  const seasons = rs.map((x) => x.season), i = seasons.indexOf(r.season);
  const step = (d: number): HTMLElement | null => { const t = seasons[i + d]; return t === undefined ? null : link(d < 0 ? `‹ ${t}` : `${t} ›`, () => nav.swap({ k: 'season', season: t }), 'ins-step'); };
  const standings = line ? Object.entries(line.records).sort((a, b) => b[1].w - a[1].w || a[1].l - b[1].l || (b[1].pf - b[1].pa) - (a[1].pf - a[1].pa)) : [];
  const rec = s.records;
  return page('ins-season', [
    el('div', { className: 'ins-steps' }, [step(-1) ?? el('span'), step(1) ?? el('span')]),
    head(`Season${line?.rules && Object.keys(line.rules).length ? ' · house rules' : ''}`, String(r.season), line?.champion ? `${v.team(line.champion).name} won it${line.runnerUp ? `, over ${v.team(line.runnerUp).name}` : ''}.` : undefined),
    // Going back: a new file from this season (the host's Go back in time screen, on this season).
    nav.ctx.rewindTo ? el('p', { className: 'ins-foot' }, [link('⟲ Rewind to here', () => nav.ctx.rewindTo!(r.season), 'ins-rewind')]) : null,
    grid([
      kpi('Runs called', pct(s.runShare)), kpi('Points added a play', epa(s.epa)), kpi('Points a game', one(line?.pointsPerGame ?? null)), kpi('Ball carrier (median)', lb(s.carrierLb)),
    ], 'ins-kpis'),
    section('Concepts', [chartBox((w) => barList(s.families.map((f) => ({ key: f.key, label: f.label, value: f.share, slot: f.slot, note: `${epa(f.epa)} a play` })), w, { fmt: (x) => pct(x, 1), label: 'Concepts by share' }), { onMark: (k) => nav.go({ k: 'family', key: s.families[k]!.key }) })], { note: 'Share of the season\'s snaps. Tap one for its story.' }),
    section('Defenses', [chartBox((w) => barList(s.calls.map((f) => ({ key: f.key, label: f.label, value: f.share, slot: nav.callSlots.get(f.key) ?? 0, note: `${epa(f.epa)} a play allowed` })), w, { fmt: (x) => pct(x, 1), label: 'Calls by share' }), { onMark: (k) => nav.go({ k: 'call', key: s.calls[k]!.key }) })]),
    // Moves this season, and its leaders, once the season counted any.
    ...((m) => (m ? [m, leadersSection(nav, r.season)] : []))(movesSpanSection(nav, r.season, r.season)),
    seasonRules(nav, r.season),
    s.facts.some((f) => f.influence !== 'rules') ? section('What changed this season', s.facts.filter((f) => f.influence !== 'rules').map((f) => factRow(nav, f))) : null,
    rec.longest || rec.biggestEpa || s.firsts.length ? section('Records and firsts', [
      ...(rec.longest ? [snapLine(nav, rec.longest.season, rec.longest.row, `Longest play: ${rec.longest.yards} yards`, v.team(rec.longest.team).name)] : []),
      ...(rec.biggestEpa ? [snapLine(nav, rec.biggestEpa.season, rec.biggestEpa.row, `Biggest play: ${epa(rec.biggestEpa.epa / 100)} points added`, v.team(rec.biggestEpa.team).name)] : []),
      ...s.firsts.map((f) => snapLine(nav, f.at.season, f.at.row, `First ${f.label}`, `${v.team(f.at.team).name}, ${lowerWeek(f.at.week)}`)),
    ]) : null,
    standings.length ? section('Standings', [table(
      [{ label: 'Team' }, { label: 'W-L', num: true }, { label: 'PF', num: true }, { label: 'PA', num: true }],
      standings.map(([t, x]) => ({ cells: [`${v.team(t).name}${line?.champion === t ? ' ★' : ''}`, `${x.w}-${x.l}${x.t ? `-${x.t}` : ''}`, String(x.pf), String(x.pa)], go: () => nav.go({ k: 'team', team: t }) })),
    )]) : null,
  ]);
}

/** The heading over a stretch's changes: rules, or how fast a side adapts and what the league learns from too. */
const changesTitle = (rules: Parameters<typeof ruleChangeWords>[0][]): string => { const labels = rules.flatMap((c) => c.edits.map((e) => e.label)); return labels.some(isLearning) ? 'Rule and learning changes' : labels.some((l) => / adapt$/.test(l)) ? 'Rule and speed changes' : 'Rule changes'; };

/** A season's rules in the rulebook's words: the change that took effect that season, and the house rules in force. */
function seasonRules(nav: Nav, season: number): HTMLElement | null {
  const lines = nav.src.seasonLines(), line = lines.find((l) => l.season === season);
  const change = ruleChanges(lines).find((c) => c.season === season);
  const [offense, defense] = speedsAfter(line?.speeds);
  const inForce = line ? [...ruleEdits({}, line.rules as DeepPartial<GameConfig>), ...speedEdits([[1, offense, defense]]), ...learningEdits([[1, ...learnedAfter(line.learning)]], learnedFirst(lines.reduce((a, l) => (l.season < a.season ? l : a)).learning))] : [];
  if (!change && !inForce.length) return null;
  return section('Rules', [
    ...(change ? [el('button', { className: 'ins-snapline', onClick: () => nav.go({ k: 'rule', season }) }, [el('b', { text: `Changed this season: ${ruleChangeWords(change)}` }), el('span', { text: 'Before and after' }), el('span', { className: 'ins-chev', text: '›' })])] : []),
    ...(inForce.length ? [el('div', { className: 'ins-chiprow' }, inForce.map((e) => el('span', { className: 'ins-pill static', text: `${e.label}: ${e.after}` })))] : []),
  ], { note: inForce.length ? 'What is bent (the standard game\'s other rules stand).' : undefined });
}

/** A snap worth seeing: what it was, and its film when the rows are kept. */
function snapLine(nav: Nav, season: number, row: number, title: string, sub: string): HTMLElement {
  const can = !!nav.src.rows;
  const kids = [el('b', { text: title }), el('span', { text: sub }), ...(can ? [el('span', { className: 'ins-chev', text: 'Film ›' })] : [])];
  return can ? el('button', { className: 'ins-snapline', onClick: () => nav.go({ k: 'snap', season, row }) }, kids) : el('div', { className: 'ins-snapline' }, kids);
}

// --- concept family -------------------------------------------------------------------------------------------

export function familyPageView(nav: Nav, r: Extract<Route, { k: 'family' }>): HTMLElement {
  const src = nav.src, rs = src.rollups(), v = src.vocabulary;
  const p = familyPage(rs, r.key, v);
  if (!p.snaps) return missing(`${v.family(r.key)} was never run.`);
  const slot = nav.famSlots.get(r.key) ?? 1, seasons = p.seasons, life = p.life;
  const born = life ? life.first : null;
  const lead = p.led.length ? `Led the league in ${p.led.length} season${p.led.length > 1 ? 's' : ''} (${span(p.led[0]!, p.led[p.led.length - 1]!)}).` : null;
  const kind = p.kind === 'run' ? 'Run concept' : p.kind === 'pass' ? 'Pass concept' : 'Concept';
  const graph = copyGraph(rs);
  const famId = findId(src.dictionary(), 'families', r.key);
  return page('ins-family', [
    head(`${kind} · ${int(p.snaps)} snaps`, p.label, [
      born ? `First run by ${v.team(born.team).name} in ${born.season}, ${lowerWeek(born.week)}.` : null,
      life ? `Peaked at ${pct(life.peak.share, 1)} of snaps in ${life.peak.season}${life.declined ? `, faded by ${life.declined}` : ''}; last run in ${life.last}.` : null,
      lead,
    ].filter(Boolean).join(' ')),
    grid([
      kpi('Points added a play', epa(p.epaAll), { sub: `league ${epa(p.leagueEpa)}` }),
      kpi('Peak share', life ? pct(life.peak.share, 1) : '–', { sub: life ? String(life.peak.season) : undefined }),
      kpi('Seasons run', String(p.share.filter((x) => x > 0).length)),
      ...(born && src.rows ? [kpi('The first snap', String(born.season), { sub: 'Film ›', onClick: () => nav.go({ k: 'snap', season: born.season, row: born.row }) })] : []),
    ], 'ins-kpis'),
    section('Life', [
      chartBox((w) => lineChart({ seasons, series: [{ label: 'Share of snaps', slot, values: p.share }], fmt: (x) => pct(x, 1), label: `${p.label}: share of snaps`, min: 0, markers: ruleMarkers(ruleChanges(src.seasonLines())) }, w, 180), { onPick: (i) => nav.go({ k: 'season', season: seasons[i]! }) }),
      chartBox((w) => lineChart({ seasons, series: [{ label: 'Points added a play', slot: 3, values: p.epa }], fmt: epa, label: `${p.label}: points added a play`, zero: true }, w, 150), { onPick: (i) => nav.go({ k: 'season', season: seasons[i]! }), caption: 'Points added a play when it was run' }),
    ], { note: 'Share of all snaps each season. Tap a season to open it.' }),
    later(async () => {
      const idx = await indexesFor(src, seasons);
      const d = familyDetail(idx, src.dictionary(), r.key, undefined, v);
      if (!d) return null;
      const lore = src.almanac?.()?.adapt?.lore ?? {};
      const top = d.programs.slice(0, 6);
      const spreads = top.map((x) => graph.find((g) => g.program === x.program)).filter((g): g is NonNullable<typeof g> => !!g);
      const lead = top[0] ? lore[top[0].program.replace(/^p:/, '')] : undefined;
      return el('div', {}, [
        section('Who ran it', [
          new Set(d.teams.map((x) => x.teams)).size > 1
            ? chartBox((w) => lineChart({ seasons: d.teams.map((x) => x.season), series: [{ label: 'Teams running it', slot, values: d.teams.map((x) => x.teams) }], fmt: (x) => String(Math.round(x)), label: 'Teams running it each season', min: 0 }, w, 150), { caption: 'Teams that ran it each season: how it spread.' })
            : el('p', { className: 'ins-note', text: `All ${d.teams[0]?.teams ?? 0} teams ran it in every season it was run.` }),
          table([{ label: 'Team' }, { label: 'Snaps', num: true }, { label: 'Pts / play', num: true }], d.byTeam.slice(0, 10).map((x) => ({ cells: [v.team(x.team).name, int(x.snaps), epa(x.epa)], go: () => nav.go({ k: 'team', team: x.team }) }))),
        ]),
        spreads.length ? section('Its plays, and who copied them', spreads.map((g) => el('div', { className: 'ins-spread' }, [
          g.program.startsWith('p:') ? el('b', {}, [playNameLink(nav, g.program.slice(2), v.program(g.program))]) : el('b', { text: v.program(g.program) }),
          el('span', { text: `${v.team(g.first.team).name} first, ${g.first.season}${g.adopters.length ? `; then ${g.adopters.slice(0, 5).map((a) => `${v.team(a.team).abbr} ${a.season}`).join(', ')}${g.adopters.length > 5 ? ` and ${g.adopters.length - 5} more` : ''}` : '; nobody copied it'}.` }),
        ])), { note: 'A play is a team\'s own program; copies keep its name.' }) : null,
        lead ? section('Its leading play', [
          el('p', { className: 'ins-note' }, [playNameLink(nav, lead.program.id, lead.program.name)]),
          el('div', { className: 'ins-still' }, [playViews(lead.program).still]),
          lead.parent ? el('p', { className: 'ins-note' }, [document.createTextNode('Grew from '), playNameLink(nav, lead.parent, v.program(`p:${lead.parent}`)), document.createTextNode('.')]) : null,
          lead.user ? el('p', { className: 'ins-note', text: 'Your design.' }) : null,
        ]) : null,
        d.counters.length ? section('Against each defense', [chartBox((w) => barList([...d.counters, ...d.weakest.filter((x) => !d.counters.some((c) => c.call === x.call))].map((c) => ({ key: c.call, label: c.label, value: c.epa, note: `${int(c.snaps)} snaps` })), w, { fmt: epa, label: 'Points added a play against each call', signed: true }), { onMark: (i) => { const all = [...d.counters, ...d.weakest.filter((x) => !d.counters.some((c) => c.call === x.call))]; nav.go({ k: 'call', key: all[i]!.call }); }, caption: 'Points added a play against each defensive call with enough snaps: the calls that held it best first, then the worst. Below zero, the defense came out ahead.' })]) : null,
      ].filter((x): x is HTMLElement => !!x));
    }, 'Reading every snap of it…'),
    p.facts.length ? section('What happened to it', p.facts.slice(0, 8).map((f) => factRow(nav, f))) : null,
    famId < 0 ? null : el('p', { className: 'ins-foot' }, [link('Break it down ›', () => nav.go({ k: 'explore' }))]),
    ((): HTMLElement | null => { const f = familyFilm(r.key, v); return f ? el('p', { className: 'ins-foot' }, [link('Its snaps in the Film Room ›', () => nav.go({ k: 'film', filter: f }))]) : null; })(),
  ]);
}

// --- defensive call -------------------------------------------------------------------------------------------

export function callPage(nav: Nav, r: Extract<Route, { k: 'call' }>): HTMLElement {
  const src = nav.src, rs = src.rollups(), v = src.vocabulary, seasons = rs.map((x) => x.season);
  const share = rs.map((x) => (x.total[0] ? r3((x.cubes.call[r.key]?.[0] ?? 0) / x.total[0]) : 0));
  const allowed = rs.map((x) => (x.cubes.call[r.key]?.[0] ? r3(epaPerPlay(x.cubes.call[r.key])) : null));
  const snaps = rs.reduce((a, x) => a + (x.cubes.call[r.key]?.[0] ?? 0), 0), epaSum = rs.reduce((a, x) => a + (x.cubes.call[r.key]?.[1] ?? 0), 0);
  if (!snaps) return missing(`${v.call(r.key)} was never called.`);
  const peak = share.reduce((b, x, i) => (x > share[b]! ? i : b), 0);
  const callId = findId(src.dictionary(), 'calls', r.key);
  return page('ins-call', [
    head(`Defensive call · ${int(snaps)} snaps`, v.call(r.key), `Called most in ${seasons[peak]} (${pct(share[peak]!, 1)} of snaps). Offenses added ${epa(epaSum / 100 / snaps)} a play against it over every season.`),
    section('Life', [
      chartBox((w) => lineChart({ seasons, series: [{ label: 'Share of snaps', slot: nav.callSlots.get(r.key) ?? 1, values: share }], fmt: (x) => pct(x, 1), label: 'Share of snaps', min: 0, markers: ruleMarkers(ruleChanges(src.seasonLines())) }, w, 170), { onPick: (i) => nav.go({ k: 'season', season: seasons[i]! }) }),
      chartBox((w) => lineChart({ seasons, series: [{ label: 'Points added a play against it', slot: 3, values: allowed }], fmt: epa, label: 'Points added a play against it', zero: true }, w, 150), { onPick: (i) => nav.go({ k: 'season', season: seasons[i]! }), caption: 'Points added a play by the offenses it faced (lower held them).' }),
    ]),
    callId < 0 ? null : later(async () => {
      const a = await ask(src, { filters: [{ col: 'call', in: [callId] }], groupBy: ['family'], measures: ['snaps', 'epaPerPlay'] });
      const rows = a.result.rows.filter((x) => x.values[0]! >= 25).sort((x, y) => x.values[1]! - y.values[1]!);
      if (!rows.length) return null;
      const dict = src.dictionary(), pick = [...rows.slice(0, 5), ...rows.slice(-5).filter((x) => !rows.slice(0, 5).includes(x))];
      return section('Against each concept', [chartBox((w) => barList(pick.map((x) => ({ key: String(x.key[0]), label: v.family(dict.families[x.key[0]!] ?? ''), value: x.values[1]!, note: `${int(x.values[0]!)} snaps` })), w, { fmt: epa, label: 'Points added a play by concept against this call', signed: true }), { onMark: (i) => nav.go({ k: 'family', key: dict.families[pick[i]!.key[0]!]! }), caption: 'The concepts it held best and worst (25 snaps or more).' })]);
    }, 'Reading every snap of it…'),
  ]);
}

// --- team -----------------------------------------------------------------------------------------------------

export function teamPageView(nav: Nav, r: Extract<Route, { k: 'team' }>): HTMLElement {
  const src = nav.src, rs = src.rollups(), lines = src.seasonLines(), v = src.vocabulary;
  const t = teamPage(rs, lines, r.team, v);
  if (!t.seasons.length) return missing('That team has no seasons here.');
  const ss = t.seasons, all = t.allTime;
  return page('ins-team', [
    head(`Team · ${countOf(ss.length, 'season')}`, t.name, `${all.w}–${all.l}${all.t ? `–${all.t}` : ''} all time${t.titles.length ? `; champions in ${t.titles.join(', ')}` : '; no titles yet'}.`),
    section('Offense and defense', [
      chartBox((w) => lineChart({ seasons: ss.map((x) => x.season), series: [{ label: 'Offense', slot: 1, values: ss.map((x) => x.offEpa) }, { label: 'Defense allowed', slot: 2, values: ss.map((x) => x.defEpa) }], fmt: epa, label: 'Points added a play, offense and defense', zero: true, markers: t.titles.map((y) => ({ x: y, label: `${y}: champions`, kind: 'pick' as const })) }, w, 200), { onPick: (i) => nav.go({ k: 'season', season: ss[i]!.season }) }),
      legend([{ label: 'Offense: points added a play', slot: 1 }, { label: 'Defense: points allowed a play', slot: 2 }]),
    ], { note: 'Gold dots are titles. Tap a season to open it.' }),
    later(async () => {
      const d = teamDetail(await indexesFor(src, ss.map((x) => x.season)), src.dictionary(), r.team, v);
      if (!d || !d.identity.length) return null;
      return section('Identity', [table([{ label: 'Season' }, { label: 'Concept run most' }, { label: 'Share', num: true }, { label: 'Runs', num: true }],
        [...d.identity].reverse().map((x) => ({ cells: [String(x.season), x.label, pct(x.share), pct(x.runShare)], go: () => nav.go({ k: 'family', key: x.family }) })))]);
    }, 'Reading its plays…'),
    teamMovesSection(nav, r.team),
    staffSection(nav, r.team, r.season),
    section('Season by season', [table([{ label: 'Season' }, { label: 'Record', num: true }, { label: 'PF', num: true }, { label: 'PA', num: true }, { label: 'Off', num: true }, { label: 'Def', num: true }],
      [...ss].reverse().map((x) => ({ cells: [`${x.season}${x.champion ? ' ★' : ''}`, x.record ?? '–', x.pf === null ? '–' : String(x.pf), x.pa === null ? '–' : String(x.pa), epa(x.offEpa), epa(x.defEpa)], go: () => nav.go({ k: 'season', season: x.season }) })))]),
    el('p', { className: 'ins-foot' }, [link(r.season !== undefined ? `Its ${r.season} snaps in the Film Room ›` : 'Its snaps in the Film Room ›', () => nav.go({ k: 'film', filter: teamFilm(r.team, r.season) }))]),
  ]);
}

// --- rule change ----------------------------------------------------------------------------------------------

export function rulePageView(nav: Nav, r: Extract<Route, { k: 'rule' }>): HTMLElement {
  const src = nav.src, rs = src.rollups(), lines = src.seasonLines(), v = src.vocabulary;
  const p = rulePage(rs, lines, r.season, undefined, v);
  if (!p) return missing(`The rules didn't change in ${r.season}.`);
  const ll = rs.map((x) => x.season);
  return page('ins-rule', [
    head(`${p.change.changes.length ? 'Rule change' : 'Adaptation speed'} · ${r.season}`, ruleChangeWords(p.change), `What the league did in the ${p.before.to - p.before.from + 1} seasons before (${span(p.before.from, p.before.to)}) and the ${p.after.to - p.after.from + 1} after (${span(p.after.from, p.after.to)}).`),
    section('Before and after', [table([{ label: '' }, { label: span(p.before.from, p.before.to), num: true }, { label: span(p.after.from, p.after.to), num: true }, { label: 'Change', num: true }],
      p.rows.map((x) => ({ cells: [x.label, unitWords(x.before, x.unit), unitWords(x.after, x.unit), delta(x.before, x.after, x.unit) ?? '–'] })))], { note: 'Averages of the seasons each side, as many as there are up to five.' }),
    p.movers.length ? section('Concepts that moved', [chartBox((w) => barList(p.movers.map((m) => ({ key: m.key, label: m.label, value: m.after - m.before, slot: nav.famSlots.get(m.key) ?? 0, note: `${pct(m.before, 1)} → ${pct(m.after, 1)}` })), w, { fmt: (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}`, label: 'Change in share, points', signed: true }), { onMark: (i) => nav.go({ k: 'family', key: p.movers[i]!.key }), caption: 'Change in share of snaps, in points, after against before.' })]) : null,
    p.callMovers.length ? section('How the defenses answered', [chartBox((w) => barList(p.callMovers.map((m) => ({ key: m.key, label: m.label, value: m.after - m.before, slot: nav.callSlots.get(m.key) ?? 0, note: `${pct(m.before, 1)} → ${pct(m.after, 1)}` })), w, { fmt: (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}`, label: 'Change in share of calls, points', signed: true }), { onMark: (i) => nav.go({ k: 'call', key: p.callMovers[i]!.key }), caption: 'Change in share of defensive calls, in points, after against before.' })]) : null,
    spanStream(nav, within(rs, p.before.from, p.after.to), 'family', 'Concepts around the change'),
    spanStream(nav, within(rs, p.before.from, p.after.to), 'call', 'Calls around the change'),
    section('Points a game', [chartBox((w) => lineChart({ seasons: lines.map((x) => x.season).filter((y) => y >= p.before.from && y <= p.after.to), series: [{ label: 'Points a game', slot: 2, values: lines.filter((x) => x.season >= p.before.from && x.season <= p.after.to).map((x) => x.pointsPerGame) }], fmt: one, label: 'Points a game', markers: [{ x: r.season, label: `${r.season}: the change` }] }, w, 160), { onPick: (i) => { const y = ll.filter((s) => s >= p.before.from && s <= p.after.to)[i]; if (y !== undefined) nav.go({ k: 'season', season: y }); } })]),
    el('p', { className: 'ins-foot' }, [link('Compare the two spans in full ›', () => nav.go({ k: 'compare', a: [p.before.from, p.before.to], b: [p.after.from, p.after.to] }))]),
  ]);
}

// --- one snap -------------------------------------------------------------------------------------------------

export function snapPage(nav: Nav, r: Extract<Route, { k: 'snap' }>): HTMLElement {
  const src = nav.src;
  const note = el('p', { className: 'ins-note', text: 'Replaying the snap…' });
  const box = el('div', { className: 'ins-later' }, [note]);
  void (async (): Promise<Node | null> => {
    // The play exactly as it played out: kept, else the season's rows, else re-simmed from its snapshot (with progress).
    let wh: Warehouse | null = null, row = r.row, grade: { score: number; reasons: string[] } | null = null, exact = true, remade = false;
    if (src.recall) {
      const rc = await src.recall({ season: r.season, row: r.row }, (p) => {
        if (p.stage !== 'regenerate') return;
        if (!note.nextSibling) box.appendChild(tipBox(nav.ctx.follow));
        note.textContent = `Making the season again to find this snap: week ${p.week ?? '?'} of ${p.weeks ?? '?'} (${Math.round(p.share * 100)}%)…`;
      });
      ({ wh, row, exact } = rc);
      grade = rc.grade;
      remade = rc.from === 'regenerated';
    } else wh = src.rows ? await src.rows(r.season) : null;
    if (!wh) return null;
    // A snap the store didn't keep is graded against its season, when the season's rows are here.
    if (!grade && !remade) {
      const all = src.rows ? await src.rows(r.season) : null;
      const g = all ? gradeSeason(all)[r.row] : undefined;
      if (g) grade = { score: g.score, reasons: g.reasons.map((x) => x.words) };
    }
    const f = snapFacts(wh, row, src.vocabulary);
    if (!f) return null;
    // The play's name opens its page (or its family tree here).
    const playOpen = f.playId ? playGo(nav, f.playId) : null;
    const shown = wh;
    const film = (() => { try { return el('div', {}, [filmPlayer(snapFilm(shown, row)), watch3dButton(shown, row, nav.ctx.look, `${f.offense} against ${f.defense} · ${f.situation}`)]); } catch (e) { return el('p', { className: 'ins-note', text: `The film couldn't be rebuilt: ${e instanceof Error ? e.message : String(e)}` }); } })();
    // The snap into a reel: its own row (so it plays after the season's rows go) and where it is in this league.
    const wk = f.week === null || f.week < 0 ? '' : f.week >= PLAYOFF_WEEK ? ` · playoffs ${f.week - PLAYOFF_WEEK}` : ` · week ${f.week}`;
    const caption = `${r.season}${wk} · ${f.offense} v ${f.defense} · ${f.situation}`;
    const save = saveToReel(nav, () => {
      const g = shown.games[shown.plays[row]![COL.game]!]!, home = nav.ctx.look?.team(g.home), away = nav.ctx.look?.team(g.away);
      return entryOf(shown, row, { world: src.id, season: r.season, row: r.row }, caption, home && away ? { home, away } : undefined);
    });
    return el('div', {}, [
      el('div', { className: 'ins-film' }, [film]),
      el('div', { className: 'ins-reel-bar' }, [save]),
      ...(exact ? [] : [el('p', { className: 'ins-note', text: 'This replay doesn\'t match the record of the snap (another engine version?).' })]),
      grid([
        kpi('Situation', f.situation, { sub: `Q${f.quarter}${f.week !== null ? ` · ${lowerWeek(f.week)}` : ''}` }),
        kpi('Offense', f.offense), kpi('Defense', f.defense),
        kpi('Play', f.program, { sub: f.family, ...(playOpen ? { onClick: playOpen } : {}) }), kpi('Call', f.call),
        kpi('Result', f.outcome, { sub: `${one(f.yards)} yards · ${epa(f.epa)} points added` }),
        ...(grade ? [kpi('Grade', `${grade.score} / 100`, { sub: grade.reasons.length ? grade.reasons.join(' · ') : 'An ordinary snap' })] : []),
      ], 'ins-kpis ins-words'),
    ]);
  })().then((n) => box.replaceChildren(n ?? el('p', { className: 'ins-note', text: 'This season\'s plays aren\'t kept on this device any more (only its counts are).' })),
    (e: unknown) => box.replaceChildren(el('p', { className: 'ins-note', text: `Couldn't replay it: ${e instanceof Error ? e.message : String(e)}` })));
  return page('ins-snap', [
    head(`Snap · ${r.season}`, 'The play, again', 'Replayed from its logged row: the same snap, tick for tick, every move as it went.'),
    box,
  ]);
}

// --- compare --------------------------------------------------------------------------------------------------

export function comparePage(nav: Nav, r: Extract<Route, { k: 'compare' }>): HTMLElement {
  const src = nav.src, seasons = src.rollups().map((x) => x.season);
  const c = compare({ source: src, from: r.a[0], to: r.a[1] }, { source: src, from: r.b[0], to: r.b[1] });
  const pickers = el('div', { className: 'ins-compare-pick' }, [spanPicker('A', r.a, seasons, (a) => nav.swap({ ...r, a })), spanPicker('B', r.b, seasons, (b) => nav.swap({ ...r, b }))]);
  if (!c) return page('ins-compare', [head('Compare', 'Two spans side by side'), pickers, el('p', { className: 'ins-note', text: 'One side has no seasons with plays.' })]);
  const tops = (s: typeof c.a, cube: 'family' | 'call'): HTMLElement => chartBox((w) => barList((cube === 'family' ? s.top : s.calls).map((x) => ({ key: x.key, label: x.label, value: x.share, slot: (cube === 'family' ? nav.famSlots : nav.callSlots).get(x.key) ?? 0, note: `${epa(x.epa)} a play` })), w, { fmt: (x) => pct(x, 1), label: `${s.seasons}: top ${cube === 'family' ? 'concepts' : 'calls'}` }), { caption: `${s.seasons}` });
  return page('ins-compare', [
    head('Compare', `${c.a.seasons} against ${c.b.seasons}`),
    pickers,
    section('The numbers', [table([{ label: '' }, { label: c.a.seasons, num: true }, { label: c.b.seasons, num: true }, { label: 'Change', num: true }],
      c.rows.map((x) => ({ cells: [x.label, unitWords(x.a, x.unit), unitWords(x.b, x.unit), delta(x.a, x.b, x.unit) ?? '–'] })))]),
    section('Top concepts', [grid([tops(c.a, 'family'), tops(c.b, 'family')], 'ins-two')]),
    section('Top calls', [grid([tops(c.a, 'call'), tops(c.b, 'call')], 'ins-two')]),
    section('Down and distance', [table([{ label: '' }, { label: 'A share', num: true }, { label: 'B share', num: true }, { label: 'Pts / play A → B', num: true }],
      c.situations.map((x) => ({ cells: [situationWords(x.key), pct(x.aShare, 1), pct(x.bShare, 1), `${epa(x.aEpa)} → ${epa(x.bEpa)}`] })))], { note: `Share of snaps in each situation and what offenses added there. A is ${c.a.seasons}, B ${c.b.seasons}; field zones pooled.` }),
  ]);
}

function spanPicker(name: string, v: [number, number], seasons: readonly number[], on: (x: [number, number]) => void): HTMLElement {
  const sel = (val: number, set: (x: number) => void, label: string): HTMLSelectElement => {
    const s = el('select', { className: 'ins-select' }, seasons.map((y) => { const o = el('option', { text: String(y) }); o.value = String(y); o.selected = y === val; return o; }));
    s.setAttribute('aria-label', label);
    s.addEventListener('change', () => set(Number(s.value)));
    return s;
  };
  return el('div', { className: 'ins-span-pick' }, [
    el('b', { text: name }),
    sel(v[0], (x) => on([x, Math.max(x, v[1])]), `${name} from`),
    el('span', { text: 'to' }),
    sel(v[1], (x) => on([Math.min(x, v[0]), x]), `${name} to`),
  ]);
}
