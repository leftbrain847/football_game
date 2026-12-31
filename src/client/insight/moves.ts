/**
 * Ball carriers' moves in the insight section: the Trends view (tackles broken by each move per team game over every
 * season, win rates, decades summed, all-time leaders), a season's section (each move that season and its leaders),
 * a team's section (its offense's moves against the league's) and a player's moves season by season. Every number
 * comes from src/league/insight/moves.ts (pure, tested); charts are src/client/viz's.
 */
import { countOf } from '../../franchise/words';
import { moveCareerLeaders, moveDecades, moveLabel, moveLeaders, movePeaks, moveSeries, moveSpan, MOVES_INSIGHT, playerMoves, type MoveBoard, type MoveScope } from '../../league/insight';
import { chartBox } from '../viz/box';
import { barList, lineChart } from '../viz/charts';
import { el } from '../ui';
import { playerRowsFor } from './people';
import { grid, kpi, legend, link, section, table, later, type Nav } from './shell';
import { int, pct, span } from './words';

/** Each move's colour slot (fixed, so a move keeps its colour on every chart). */
export const MOVE_SLOTS: Readonly<Record<string, number>> = { juke: 1, spin: 2, stiffArm: 3, truck: 4, hurdle: 5 };
const two = (v: number | null | undefined): string => (v === null || v === undefined ? '–' : v.toFixed(2));
const NO_MOVES = 'No moves counted yet: seasons simmed from now on count every juke, spin, stiff-arm, truck and hurdle.';

/** Trends ▸ Moves. */
export function movesTrend(nav: Nav, marks: Parameters<typeof lineChart>[0]['markers'], pickSeason: (i: number) => void): HTMLElement[] {
  const rs = nav.src.rollups(), s = moveSeries(rs);
  if (!s.total.some((v) => v !== null)) return [el('p', { className: 'ins-note', text: NO_MOVES })];
  const series = s.kinds.map((k) => ({ label: k.label, slot: MOVE_SLOTS[k.move] ?? 6, values: k.perGame }));
  const out: HTMLElement[] = [
    section('Tackles broken by each move, a team game', [
      chartBox((w) => lineChart({ seasons: s.seasons, series, fmt: two, label: 'Tackles broken by each move per team game', min: 0, ...(marks ? { markers: marks } : {}) }, w, w < 500 ? 220 : 280), { onPick: pickSeason }),
      legend(series.map((x) => ({ label: x.label, slot: x.slot }))),
    ], { note: 'A tackle broken by a move: the carrier\'s juke, spin, stiff-arm, truck or hurdle beat the man in front of him. Tap a season to open it.' }),
    section('How often each move wins', [
      chartBox((w) => lineChart({ seasons: s.seasons, series: s.kinds.map((k) => ({ label: k.label, slot: MOVE_SLOTS[k.move] ?? 6, values: k.rate.map((v, i) => (k.tries[i]! >= MOVES_INSIGHT.minTriesSeason ? v : null)) })), fmt: (x) => pct(x), label: 'Win rate by move', min: 0 }, w, 200), { onPick: pickSeason }),
    ], { note: `Tackles broken over tries, a season with ${MOVES_INSIGHT.minTriesSeason} tries or more.` }),
  ];
  const dec = moveDecades(rs);
  if (dec.length) out.push(section('Decade by decade', [table(
    [{ label: 'Seasons' }, { label: 'All', num: true }, ...MOVES_INSIGHT.kinds.map((m) => ({ label: moveLabel(m), num: true }))],
    dec.map((d) => ({ cells: [span(d.from, d.to), two(d.games ? d.won / d.games : null), ...d.kinds.map((k) => two(k.perGame))], go: () => nav.go({ k: 'decade', from: d.from }) })),
  )], { note: 'Tackles broken by each move a team game, each decade summed.' }));
  out.push(leadersSection(nav, undefined));
  return out;
}

/** Leaders: most tackles broken by each move and the best win rate (minimum tries), one season or all-time. */
export function leadersSection(nav: Nav, season: number | undefined): HTMLElement {
  const src = nav.src;
  return section(season === undefined ? 'All-time leaders' : `${season} leaders`, [
    later(async () => {
      const seasons = season === undefined ? src.rollups().map((r) => r.season) : [season];
      const rows = await playerRowsFor(nav, seasons);
      if (!rows.length) return null;
      const boards = moveLeaders(rows, season === undefined ? {} : { season });
      if (!boards.some((b) => b.most.length)) return el('p', { className: 'ins-note', text: NO_MOVES });
      return el('div', {}, boards.filter((b) => b.most.length).map((b) => boardBlock(nav, b, season === undefined)));
    }, 'Reading the player lines…', 'No player lines on this device for these seasons.'),
  ], { note: season === undefined ? `Every season's player lines summed. Best win %: ${MOVES_INSIGHT.minTriesCareer} tries or more.` : `Best win %: ${MOVES_INSIGHT.minTriesSeason} tries or more.` });
}

function boardBlock(nav: Nav, b: MoveBoard, allTime: boolean): HTMLElement {
  const name = (id: string, n: string): HTMLElement => link(n, () => nav.go({ k: 'player', id }), 'ins-inline');
  const team = (t: string): string => nav.src.vocabulary.team(t).abbr;
  return el('div', { className: 'ins-move-board' }, [
    el('h3', { className: 'ins-sub', text: b.label }),
    table([{ label: 'Most broken' }, { label: 'Team', wide: true }, { label: 'Broken', num: true }, { label: 'Tries', num: true }],
      b.most.map((x) => ({ cells: [name(x.player_id, x.name), team(x.team), int(x.won), int(x.tries)] }))),
    ...(b.best.length ? [table([{ label: 'Best win %' }, { label: 'Team', wide: true }, { label: 'Win %', num: true }, { label: 'Tries', num: true }],
      b.best.map((x) => ({ cells: [name(x.player_id, x.name), team(x.team), pct(x.rate, 1), int(x.tries)] })))] : [el('p', { className: 'ins-note', text: `Nobody has ${b.minTries} ${allTime ? 'career' : 'season'} tries yet.` })]),
  ]);
}

/** A season's (or a team's) moves: each move's tries, broken tackles a game and win rate, as bars. */
export function movesSpanSection(nav: Nav, from: number, to: number, scope: MoveScope = {}, title = 'Ball carriers\' moves'): HTMLElement | null {
  const s = moveSpan(nav.src.rollups(), from, to, scope);
  if (!s || !s.tries) return null;
  const lg = scope.team ? moveSpan(nav.src.rollups(), from, to) : null;
  const kinds = s.kinds.filter((k) => k.tries);
  return section(title, [
    grid([
      kpi('Tackles broken by a move', int(s.won), { sub: `${two(s.games ? s.won / s.games : null)} a game${lg ? ` · league ${two(lg.games ? lg.won / lg.games : null)}` : ''}` }),
      kpi('Win rate', pct(s.tries ? s.won / s.tries : null, 1), { sub: countOf(s.tries, 'try', 'tries') }),
    ], 'ins-kpis'),
    chartBox((w) => barList(kinds.map((k) => ({ key: k.move, label: k.label, value: k.perGame ?? 0, slot: MOVE_SLOTS[k.move] ?? 6, note: `${pct(k.rate)} of ${int(k.tries)}` })), w, { fmt: two, label: 'Tackles broken by each move a game' })),
    table([{ label: 'Move' }, { label: 'Tries', num: true }, { label: 'Broken', num: true }, { label: 'Win %', num: true }, { label: 'Yds after', num: true, wide: true }],
      kinds.map((k) => ({ cells: [k.label, int(k.tries), int(k.won), pct(k.rate, 1), k.afterPerTry === null ? '–' : k.afterPerTry.toFixed(1)] }))),
  ], { note: `Bars: tackles broken by the move a team game; each with its win rate and tries.${scope.team ? ' The league is every team that season.' : ''} Yards after: from the move to the end of the carry, per try.` });
}

/** A player's moves season by season (from his lines), or null when he never made one. */
export function playerMovesSection(nav: Nav, rows: readonly { season: number; rows: readonly import('../../league/insight').PlayerSeasonRow[] }[], id: string): HTMLElement | null {
  const ms = playerMoves(rows, id);
  if (!ms.length) return null;
  const tries = ms.reduce((a, s) => a + s.tries, 0), won = ms.reduce((a, s) => a + s.won, 0), beaten = ms.reduce((a, s) => a + s.beaten, 0), stopped = ms.reduce((a, s) => a + s.stopped, 0);
  const kinds = MOVES_INSIGHT.kinds.map((m) => ({ m, t: ms.reduce((a, s) => a + (s.kinds.find((k) => k.move === m)?.tries ?? 0), 0), w: ms.reduce((a, s) => a + (s.kinds.find((k) => k.move === m)?.won ?? 0), 0) })).filter((k) => k.t);
  return section('Moves', [
    ...(tries ? [
      grid([kpi('Tackles broken by a move', int(won), { sub: `career · ${countOf(tries, 'try', 'tries')}` }), kpi('Win rate', pct(won / tries, 1), { sub: 'career' })], 'ins-kpis'),
      table([{ label: 'Move' }, { label: 'Tries', num: true }, { label: 'Broken', num: true }, { label: 'Win %', num: true }], kinds.map((k) => ({ cells: [moveLabel(k.m), int(k.t), int(k.w), pct(k.w / k.t, 1)] })), 'Career'),
    ] : []),
    table([{ label: 'Season' }, ...(tries ? [{ label: 'Tries', num: true }, { label: 'Broken', num: true }, { label: 'Best move', wide: true }] : []), ...(beaten || stopped ? [{ label: 'Beaten', num: true }, { label: 'Stopped', num: true }] : [])],
      [...ms].reverse().map((s) => {
        const top = [...s.kinds].sort((a, b) => b.won - a.won || b.tries - a.tries)[0];
        return { cells: [String(s.season), ...(tries ? [int(s.tries), int(s.won), top && top.won ? `${moveLabel(top.move)} ${top.won}` : '–'] : []), ...(beaten || stopped ? [int(s.beaten), int(s.stopped)] : [])], go: () => nav.go({ k: 'season', season: s.season }) };
      }), 'Season by season'),
  ], { note: beaten || stopped ? 'Beaten: carriers\' moves that beat him. Stopped: moves he held up.' : 'A tackle broken by a move: his move beat the man in front of him.' });
}

/** A team's moves: tackles its carriers broke by a move a game against the league's, every season, and the totals. */
export function teamMovesSection(nav: Nav, team: string): HTMLElement | null {
  const rs = nav.src.rollups(), mine = moveSeries(rs, { team }), lg = moveSeries(rs), against = moveSeries(rs, { team, side: 'def' });
  if (!mine.total.some((v) => v !== null)) return null;
  const first = rs.find((r) => r.moves)?.season ?? rs[0]!.season, last = rs[rs.length - 1]!.season;
  const all = movesSpanSection(nav, first, last, { team }, 'Its ball carriers\' moves, every season');
  return section('Moves', [
    chartBox((w) => lineChart({ seasons: mine.seasons, series: [
      { label: 'Its carriers', slot: 1, values: mine.total }, { label: 'Against its defense', slot: 2, values: against.total }, { label: 'League', slot: 8, values: lg.total },
    ], fmt: two, label: 'Tackles broken by a move a game: its carriers, against its defense, the league', min: 0 }, w, 180), { onPick: (i) => nav.go({ k: 'season', season: mine.seasons[i]! }) }),
    legend([{ label: 'Its carriers', slot: 1 }, { label: 'Against its defense', slot: 2 }, { label: 'League', slot: 8 }]),
    ...(all ? [all] : []),
  ], { note: 'Tackles broken by a move a team game. Tap a season to open it.' });
}

/** Story: the season each move peaked (rollups) and each move's all-time leader (player lines), each linked to its page. */
export function movesStory(nav: Nav): HTMLElement | null {
  const rs = nav.src.rollups(), peaks = movePeaks(rs), s = moveSeries(rs);
  if (!peaks.length) return null;
  return section('Broken tackles, move by move', [
    chartBox((w) => lineChart({ seasons: s.seasons, series: [{ label: 'Any move', slot: 6, values: s.total }], fmt: two, label: 'Tackles broken by a move a team game', min: 0 }, w, 130), { onPick: () => nav.go({ k: 'trends', view: 'moves' }) }),
    ...peaks.map((f) => el('p', { className: 'ins-move-fact' }, [link(String(f.season), () => nav.go({ k: 'season', season: f.season! }), 'ins-inline'), document.createTextNode(` ${f.text}`)])),
    later(async () => {
      const rows = await playerRowsFor(nav, rs.map((r) => r.season));
      const leaders = moveCareerLeaders(rows);
      if (!leaders.length) return null;
      return el('div', {}, leaders.map((f) => el('p', { className: 'ins-move-fact' }, [link(f.player!.name, () => nav.go({ k: 'player', id: f.player!.id }), 'ins-inline'), document.createTextNode(` ${f.text.slice(f.player!.name.length)}`)])));
    }, 'Reading the player lines…', ''),
  ], { note: 'Counted from every carrier move the sim played: each move\'s best season a team game, and the career leader in each.', action: link('Moves over time ›', () => nav.go({ k: 'trends', view: 'moves' })) });
}
