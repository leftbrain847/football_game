/**
 * "Who made it that way": the People tab (each season's best by position, the staffs that invented and spread the
 * league's plays, the defensive schemes over time), a player's page (his career arc, his face when the host draws
 * faces), a play's page (its whole lineage: parent → children → the teams that copied each, designer plays marked)
 * and a team's staff (its style, inventions, first copies, every season's playbook). Every number comes from
 * src/league/insight/people.ts (pure, tested).
 */
import {
  bookSizes, careerOf, eraPeople, erasOf, innovators, lineageTree, positionBoard, POSITION_GROUPS, schemeHistory, seasonBook, staffProfile,
  staffProfiles, STAT_WORDS, storiesOf, type LineageNode, type PlayStory, type PlayerSeasonRow, type PositionGroup,
} from '../../league/insight';
import type { SeasonRollup } from '../../league/warehouse';
import { chartBox } from '../viz/box';
import { lineChart, streamChart } from '../viz/charts';
import { el } from '../ui';
import { playerMovesSection } from './moves';
import { grid, head, kpi, legend, link, section, swatch, table, later, type Nav, type Route } from './shell';
import { int, pct, possessive, span, weekCell } from './words';

const page = (cls: string, kids: (Node | null)[]): HTMLElement => el('div', { className: `ins-page ${cls}` }, kids.filter((k): k is Node => !!k));
const missing = (what: string): HTMLElement => page('ins-missing', [head('Not here', what)]);

// --- data ---------------------------------------------------------------------------------------------------------

/** The play stories (lore + copy graph) for a source, built once. */
const storyCache = new WeakMap<object, Map<string, PlayStory>>();
export function storiesFor(nav: Nav): Map<string, PlayStory> {
  let s = storyCache.get(nav.src);
  if (!s) { s = storiesOf(nav.src.rollups(), nav.src.almanac?.() ?? null); storyCache.set(nav.src, s); }
  return s;
}

/** Every season's player rows (the seasons the source has), read once and kept. */
const rowCache = new WeakMap<object, Map<number, Promise<PlayerSeasonRow[] | null>>>();
export async function playerRowsFor(nav: Nav, seasons: readonly number[]): Promise<{ season: number; rows: PlayerSeasonRow[] }[]> {
  const src = nav.src;
  if (!src.playerSeasons) return [];
  let m = rowCache.get(src);
  if (!m) { m = new Map(); rowCache.set(src, m); }
  const out: { season: number; rows: PlayerSeasonRow[] }[] = [];
  for (const s of seasons) {
    let p = m.get(s);
    if (!p) { p = src.playerSeasons(s); m.set(s, p); }
    const rows = await p;
    if (rows) out.push({ season: s, rows });
  }
  return out;
}

const teamName = (nav: Nav, t: string): string => nav.src.vocabulary.team(t).name;
const teamLink = (nav: Nav, t: string): HTMLElement => link(teamName(nav, t), () => nav.go({ k: 'team', team: t }), 'ins-inline');
/**
 * Where a play's name leads: the host's play page (diagram, film, history) when it has one, else its family tree
 * here; null when neither knows the play.
 */
export function playGo(nav: Nav, id: string): (() => void) | null {
  const host = nav.ctx.openPlay?.(id);
  if (host) return host;
  return storiesFor(nav).has(id) ? () => nav.go({ k: 'play', id }) : null;
}
/** A play's name: a link to its page (`playGo`), or plain text when nothing opens it. */
export function playNameLink(nav: Nav, id: string, name: string, cls = 'ins-inline'): HTMLElement {
  const go = playGo(nav, id);
  return go ? link(name, go, cls) : el('span', { text: name });
}
const playLink = (nav: Nav, p: PlayStory): HTMLElement => playNameLink(nav, p.id, p.name);
const playerLink = (nav: Nav, id: string, name: string): HTMLElement => link(name, () => nav.go({ k: 'player', id }), 'ins-inline');
/** "Copied by 7 teams", "Never copied". */
const copiesWords = (n: number): string => (n ? `copied by ${n} team${n > 1 ? 's' : ''}` : 'never copied');
const lifeWords = (p: PlayStory): string => `${p.born}${p.died !== null ? `–${p.died}` : ', still run'}`;

/** A statistic's value in a table cell. */
const statCell = (v: number): string => int(v);
/** Stat columns on a season board. */
const BOARD_COLUMNS = 3;

// --- People tab --------------------------------------------------------------------------------------------------

export function peopleTab(nav: Nav, at?: { season?: number; group?: string }): HTMLElement {
  const src = nav.src, rs = src.rollups(), seasons = rs.map((r) => r.season);
  const season = at?.season !== undefined && seasons.includes(at.season) ? at.season : seasons[seasons.length - 1];
  const group = POSITION_GROUPS.find((g) => g.id === at?.group) ?? POSITION_GROUPS[0]!;
  const profiles = staffProfiles(src.almanac?.() ?? null, storiesFor(nav), src.vocabulary);
  const top = innovators(profiles);
  const schemes = schemeHistory(src.almanac?.()?.history ?? []);

  const boards = season === undefined || !src.playerSeasons ? null : (() => {
    const i = seasons.indexOf(season);
    const step = (d: number): HTMLElement => { const t = seasons[i + d]; return t === undefined ? el('span') : link(d < 0 ? `‹ ${t}` : `${t} ›`, () => nav.swap({ k: 'people', season: t, group: group.id }), 'ins-step'); };
    const chips = el('div', { className: 'ins-chiprow ins-groups' }, POSITION_GROUPS.map((g) => {
      const b = link(g.label, () => nav.swap({ k: 'people', season, group: g.id }), `ins-pill${g.id === group.id ? ' on' : ''}`);
      b.setAttribute('aria-pressed', String(g.id === group.id));
      return b;
    }));
    return section(`The ${season} season's best`, [
      el('div', { className: 'ins-steps flat' }, [step(-1), step(1)]),
      chips,
      later(async () => {
        const rows = (await playerRowsFor(nav, [season]))[0]?.rows;
        if (!rows) return null;
        return boardTable(nav, positionBoard(rows, group).rows, group, season);
      }, 'Reading the player lines…', 'No player lines for this season on this device (seasons simmed before player lines were kept).'),
    ], { note: 'Regular season. Tap a player for his career.' });
  })();

  const staffs = top.length ? section('The innovators', [
    table([{ label: 'Staff' }, { label: 'Plays drawn up', num: true }, { label: 'Copied by', num: true }, { label: 'First to copy', num: true }],
      top.map((p) => ({ cells: [p.name, String(p.invented.length), `${p.copiesEarned} team${p.copiesEarned === 1 ? '' : 's'}`, String(p.firstCopies.length)], go: () => nav.go({ k: 'team', team: p.team }) }))),
  ], { note: 'Staffs whose plays the most other teams took up (each team\'s first snap of a play counts once), the plays they drew up, and how often they were first to copy someone else\'s. Tap one for its staff.' }) : null;

  const schemeKeys = [...new Set(schemes.flatMap((s) => Object.keys(s.counts)))].sort();
  const schemeBox = schemes.length > 1 && schemeKeys.length ? (() => {
    const totals = schemes.map((s) => Object.values(s.counts).reduce((a, b) => a + b, 0) || 1);
    const order = schemeKeys.map((k) => ({ k, n: schemes.reduce((a, s) => a + (s.counts[k] ?? 0), 0) })).sort((a, b) => b.n - a.n || (a.k < b.k ? -1 : 1));
    const series = order.slice(0, 7).map((o, i) => ({ key: o.k, label: schemeWords(o.k), slot: i + 1, values: schemes.map((s, j) => (s.counts[o.k] ?? 0) / totals[j]!) }));
    const other = schemes.map((s, j) => order.slice(7).reduce((a, o) => a + (s.counts[o.k] ?? 0), 0) / totals[j]!);
    return section('Defensive schemes', [
      chartBox((w) => streamChart({ seasons: schemes.map((s) => s.season), series, other, label: 'Staffs by the scheme they lean to' }, w, 200)),
      legend([...series.map((s) => ({ label: s.label, slot: s.slot })), ...(order.length > 7 ? [{ label: 'Other', slot: 'o' as const }] : [])]),
    ], { note: 'Share of staffs leaning to each scheme after each offseason: what their defenses call before the film says otherwise.' });
  })() : null;

  return el('div', { className: 'ins-page ins-people' }, [
    head(`${src.label}`, 'Who made it that way', 'The players who put up the numbers, the staffs who drew up and spread the plays, and the schemes that answered them. Counted from every season\'s record.'),
    ...[boards, staffs, schemeBox].filter((x): x is HTMLElement => !!x),
  ]);
}

/** Scheme keys in words ("cover3" → "Cover 3", "runBlitz" → "Run blitz"). */
export const schemeWords = (k: string): string => k.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])/g, (_, c: string) => ` ${c.toLowerCase()}`);

function boardTable(nav: Nav, rows: ReturnType<typeof positionBoard>['rows'], group: PositionGroup, season: number): HTMLElement {
  if (!rows.length) return el('p', { className: 'ins-note', text: `Nobody at ${group.label.toLowerCase()} put up a number in ${season}.` });
  // Three numbers at most, so a phone shows the whole row (the player's page has the rest).
  const cols = group.columns.slice(0, BOARD_COLUMNS);
  return table([{ label: '#' }, { label: 'Player' }, { label: 'Team' }, ...cols.map((c) => ({ label: STAT_WORDS[c].short, num: true }))],
    rows.map((r, i) => ({
      cells: [String(i + 1), faceName(nav, r.player_id, r.name, group.positions.length > 1 ? r.position : null), nav.src.vocabulary.team(r.team).abbr, ...r.values.slice(0, cols.length).map(statCell)],
      go: () => nav.go({ k: 'player', id: r.player_id }),
    })), `${group.label}, ${season}: ranked by ${STAT_WORDS[group.columns[0]!].long.toLowerCase()}`);
}

/** A name with the player's small face, when the host draws faces. */
function faceName(nav: Nav, id: string, name: string, pos: string | null): HTMLElement {
  const f = nav.ctx.face?.(id, 'row') ?? null;
  return el('span', { className: 'ins-who' }, [...(f ? [f] : []), el('span', { text: name }), ...(pos ? [el('span', { className: 'ins-pos', text: pos })] : [])]);
}

// --- a player -----------------------------------------------------------------------------------------------------

export function playerPage(nav: Nav, r: Extract<Route, { k: 'player' }>): HTMLElement {
  const src = nav.src, seasons = src.rollups().map((x) => x.season);
  return page('ins-player', [
    later(async () => {
      const rows = await playerRowsFor(nav, seasons);
      const c = careerOf(rows, r.id, src.seasonLines());
      if (!c) return null;
      const g = c.group, v = src.vocabulary, face = nav.ctx.face?.(r.id, 'card') ?? null;
      const cols = g?.columns ?? [];
      const titles = c.seasons.filter((s) => s.champion).map((s) => s.season);
      const lede = [
        `${c.seasons.length} season${c.seasons.length > 1 ? 's' : ''} (${span(c.seasons[0]!.season, c.seasons[c.seasons.length - 1]!.season)}) with ${c.teams.map((t) => v.team(t).name).join(', then ')}.`,
        c.led.length && g ? `Led the league in ${STAT_WORDS[cols[0]!].long.toLowerCase()} ${c.led.length === 1 ? `in ${c.led[0]}` : `${c.led.length} times (${c.led.join(', ')})`}.` : null,
        titles.length ? `Champion in ${titles.join(', ')}.` : null,
      ].filter(Boolean).join(' ');
      const arc = g && c.seasons.length > 1 ? section('Career arc', [
        chartBox((w) => lineChart({ seasons: c.seasons.map((s) => s.season), series: [{ label: STAT_WORDS[cols[0]!].long, slot: 1, values: c.seasons.map((s) => s.values[0]!) }], fmt: int, label: `${c.name}: ${STAT_WORDS[cols[0]!].long.toLowerCase()} by season`, min: 0, markers: titles.map((y) => ({ x: y, label: `${y}: champions`, kind: 'pick' as const })) }, w, 180), { onPick: (i) => nav.go({ k: 'season', season: c.seasons[i]!.season }) }),
        chartBox((w) => lineChart({ seasons: c.seasons.map((s) => s.season), series: [{ label: 'League rank', slot: 2, values: c.seasons.map((s) => (s.rank === null ? null : -s.rank)) }], fmt: (x) => `#${Math.round(-x)}`, label: `${c.name}: league rank by season`, max: -1 }, w, 130), { caption: `His place in the league each season at ${g.label.toLowerCase()} (top is #1).` }),
      ], { note: 'Gold dots are titles. Tap a season to open it.' }) : null;
      return el('div', {}, [
        el('div', { className: `ins-player-head${face ? ' has-face' : ''}` }, [
          ...(face ? [el('div', { className: 'ins-face' }, [face])] : []),
          head(`${c.label}${c.seasons[c.seasons.length - 1]!.age !== null ? ` · ${c.seasons[c.seasons.length - 1]!.age} in ${c.seasons[c.seasons.length - 1]!.season}` : ''}`, c.name, lede),
        ]),
        g ? grid(cols.map((k, i) => kpi(STAT_WORDS[k].long, int(c.totals[i]!), { sub: i === 0 && c.best ? `career · best ${int(c.best.values[0]!)} in ${c.best.season}` : 'career' })), 'ins-kpis') : null,
        arc,
        // The team sits under the year and games and rank show only where there's room, so a phone needs no sideways scroll.
        section('Season by season', [table([{ label: 'Season' }, { label: 'G', num: true, wide: true }, ...cols.map((k) => ({ label: STAT_WORDS[k].short, num: true })), { label: 'Rank', num: true, wide: true }],
          [...c.seasons].reverse().map((s) => ({ cells: [el('span', { className: 'ins-yr' }, [el('span', { text: `${s.season}${s.champion ? ' ★' : ''}` }), el('span', { className: 'ins-pos', text: v.team(s.team).abbr })]), String(s.games), ...s.values.map(statCell), s.rank === null ? '–' : `#${s.rank}`], go: () => nav.go({ k: 'season', season: s.season }) })))], { note: 'Regular season. ★ his team won the title. The rank is on the chart above.' }),
        playerMovesSection(nav, rows, r.id),
        nav.ctx.openPlayer?.(r.id) ? el('p', { className: 'ins-foot' }, [link('His page in the franchise ›', () => nav.ctx.openPlayer!(r.id)?.())]) : null,
      ].filter((x): x is HTMLElement => !!x));
    }, 'Reading his seasons…', 'No player lines for him on this device.'),
  ]);
}

// --- a play's lineage ---------------------------------------------------------------------------------------------

export function playPage(nav: Nav, r: Extract<Route, { k: 'play' }>): HTMLElement {
  const stories = storiesFor(nav), p = stories.get(r.id), v = nav.src.vocabulary;
  if (!p) return missing('That play isn\'t in the league\'s lore.');
  const tree = lineageTree(stories, r.id)!;
  const rs = nav.src.rollups();
  const running = rs.map((x) => (x.programTeams[p.key] ? x.programTeams[p.key]!.length : 0));
  const parent = p.parent ? stories.get(p.parent) : undefined;
  const lede = [
    p.user ? 'Drawn up in the play designer.' : p.by ? `Drawn up by ${possessive(teamName(nav, p.by))} staff in ${p.born}.` : 'In the standard book from the start.',
    p.died !== null ? `Dropped from the last book in ${p.died}.` : null,
  ].filter(Boolean).join(' ');
  const film = nav.ctx.openPlay?.(r.id) ?? null;
  return page('ins-play', [
    head(`Play · ${v.family(p.family)}`, p.name, lede),
    parent ? el('p', { className: 'ins-note' }, [document.createTextNode('It grew from '), link(parent.name, () => nav.go({ k: 'play', id: parent.id }), 'ins-inline'), document.createTextNode('.')]) : null,
    film ? el('p', { className: 'ins-foot' }, [link('The play: its diagram and a snap of it on film ›', film)]) : null,
    grid([
      kpi('Snaps, all time', int(p.snaps)), kpi('Most books at once', String(p.peakTeams)), kpi('Teams that copied it', String(p.copies.length)),
      kpi('Lineage', `${tree.size} play${tree.size > 1 ? 's' : ''}`, { sub: `${tree.copies} copies across them` }),
    ], 'ins-kpis'),
    rs.length > 1 && running.some((x) => x > 0) ? section('Teams running it', [
      chartBox((w) => lineChart({ seasons: rs.map((x) => x.season), series: [{ label: 'Teams', slot: 1, values: running }], fmt: (x) => String(Math.round(x)), label: `${p.name}: teams running it each season`, min: 0 }, w, 140), { onPick: (i) => nav.go({ k: 'season', season: rs[i]!.season }) }),
    ], { note: 'Teams that ran it at least once each season.' }) : null,
    section('Its family tree', [treeView(nav, tree.root, new Set(tree.path), r.id)], { note: 'From its oldest known ancestor down, open along this play’s line: each play, the staff that drew it up, and how many teams copied it. Tap ▸ to open another branch. ✎ marks plays drawn up in the designer.' }),
    p.copies.length ? section('Who copied it', [table([{ label: 'Team' }, { label: 'Season', num: true }, { label: 'Week', num: true }],
      [...(p.first ? [{ cells: [`${teamName(nav, p.first.team)} (first)`, String(p.first.season), weekCell(p.first.week)], go: () => nav.go({ k: 'team', team: p.first!.team }) }] : []),
        ...p.copies.map((c) => ({ cells: [teamName(nav, c.team), String(c.season), weekCell(c.week)], go: () => nav.go({ k: 'team', team: c.team }) }))])], { note: 'Each team\'s first snap of it, in order.' }) : null,
    el('p', { className: 'ins-foot' }, [link(`The story of ${v.family(p.family)} ›`, () => nav.go({ k: 'family', key: p.family }))]),
  ]);
}

/** Plays under a node, all generations. */
const descendants = (n: LineageNode): number => n.children.reduce((a, c) => a + 1 + descendants(c), 0);

/**
 * The tree, open along the play's own line (its ancestors, it, everything grown from it); other branches show their
 * first play with a count of what grew from it, opened on a tap.
 */
function treeView(nav: Nav, n: LineageNode, path: ReadonlySet<string>, me: string, open = path.has(n.play.id)): HTMLElement {
  const p = n.play, on = p.id === me;
  const row = el('div', { className: `ins-node${on ? ' on' : ''}${path.has(p.id) ? ' path' : ''}${p.died !== null ? ' gone' : ''}` }, [
    on ? el('b', { className: 'ins-node-name', text: `${p.user ? '✎ ' : ''}${p.name}` }) : link(`${p.user ? '✎ ' : ''}${p.name}`, () => nav.go({ k: 'play', id: p.id }), 'ins-node-name'),
    el('span', { className: 'ins-node-sub', text: `${p.by ? nav.src.vocabulary.team(p.by).abbr : 'Standard'} · ${lifeWords(p)} · ${copiesWords(p.copies.length)}` }),
  ]);
  const box = el('div', { className: 'ins-tree' }, [row]);
  if (!n.children.length) return box;
  // Inside the play's own subtree everything is open; on its ancestors only the branch toward it is.
  const inside = on || (open && !path.has(p.id));
  const kids = el('div', { className: 'ins-tree-kids' }, n.children.map((c) => (inside || path.has(c.play.id) ? treeView(nav, c, path, me, true) : closed(nav, c, path, me))));
  box.appendChild(kids);
  return box;
}

function closed(nav: Nav, n: LineageNode, path: ReadonlySet<string>, me: string): HTMLElement {
  const more = descendants(n);
  const box = treeView(nav, { ...n, children: [] }, path, me, false);
  if (more) {
    const b = link(`▸ ${more} more grew from it`, () => box.replaceWith(treeView(nav, n, path, me, true)), 'ins-node-more');
    box.appendChild(b);
  }
  return box;
}

// --- a team's staff -----------------------------------------------------------------------------------------------

/** The staff section of a team's page: style, inventions, first copies, who it copied, every season's book. */
export function staffSection(nav: Nav, team: string, season?: number): HTMLElement | null {
  const src = nav.src, almanac = src.almanac?.() ?? null, stories = storiesFor(nav);
  const p = staffProfile(almanac, stories, team, src.vocabulary);
  const rs = src.rollups();
  const books = bookSizes(rs, team);
  if (!p.style && !p.invented.length && !books.some((b) => b.plays)) return null;
  const st = p.style;
  const styleKpis = st ? grid([
    kpi('Curiosity', pct(st.curiosity), { sub: 'ideas tried each offseason' }),
    kpi('Copycat', pct(st.copycat), { sub: 'readiness to copy' }),
    // Trust runs 0.5 (calls spread evenly) to 2 (only the best), not a share: shown as the multiplier it is.
    kpi('Trust in film', `×${st.trust.toFixed(2)}`, { sub: 'leans on what works (×0.5 to ×2)' }),
    kpi('Run lean', `${st.runLean >= 0 ? '+' : '−'}${Math.abs(st.runLean * 100).toFixed(0)} pts`, { sub: 'on the run share' }),
    ...(st.scheme ? [kpi('Scheme', schemeWords(st.scheme), { sub: st.schemeMix.slice(0, 3).map((m) => `${schemeWords(m.call)} ×${m.weight.toFixed(1)}`).join(' · ') || undefined })] : []),
  ], 'ins-kpis') : null;
  const at = season !== undefined && rs.some((r) => r.season === season) ? season : rs[rs.length - 1]?.season;
  const i = rs.findIndex((r) => r.season === at);
  const book = i >= 0 ? seasonBook(rs[i]!, team, stories, src.vocabulary) : [];
  const step = (d: number): HTMLElement => { const t = rs[i + d]?.season; return t === undefined ? el('span') : link(d < 0 ? `‹ ${t}` : `${t} ›`, () => nav.swap({ k: 'team', team, season: t }), 'ins-step'); };
  const origin = (b: (typeof book)[number]): string => (b.origin === 'own' ? 'its own' : b.origin === 'user' ? '✎ designer' : b.origin === 'copied' && b.from ? `from ${src.vocabulary.team(b.from).abbr}` : '–');
  return el('div', {}, [
    section('The staff', [
      ...(styleKpis ? [styleKpis] : []),
      el('p', { className: 'ins-note', text: `${p.invented.length} play${p.invented.length === 1 ? '' : 's'} drawn up, ${copiesWords(p.copiesEarned)}; first to copy ${p.firstCopies.length} of other staffs' plays.${p.copiedFrom.length ? ` Took most from ${p.copiedFrom.slice(0, 3).map((x) => `${src.vocabulary.team(x.team).name} (${x.plays})`).join(', ')}.` : ''}` }),
    ], { note: st ? 'Its style as it stands now (styles drift each offseason with what the film shows).' : undefined }),
    p.invented.length ? section('Plays it drew up', [table([{ label: 'Play' }, { label: 'Concept' }, { label: 'Life' }, { label: 'Copied by', num: true }],
      [...p.invented].sort((a, b) => b.copies.length - a.copies.length || a.born - b.born).slice(0, 12).map((x) => ({ cells: [`${x.user ? '✎ ' : ''}${x.name}`, src.vocabulary.family(x.family), lifeWords(x), String(x.copies.length)], go: playGo(nav, x.id) ?? undefined })))],
    { note: p.invented.length > 12 ? `The 12 most copied of ${p.invented.length}.` : undefined }) : null,
    p.firstCopies.length ? section('First to copy', [el('div', { className: 'ins-chiprow' }, p.firstCopies.slice(0, 12).map((x) => link(`${x.play.name} (${x.play.by ? src.vocabulary.team(x.play.by).abbr : '–'}, ${x.season})`, playGo(nav, x.play.id) ?? (() => nav.go({ k: 'play', id: x.play.id })), 'ins-pill')))]) : null,
    books.length > 1 ? section(`Playbook, ${at ?? ''}`, [
      el('div', { className: 'ins-steps flat' }, [step(-1), step(1)]),
      chartBox((w) => lineChart({ seasons: books.map((b) => b.season), series: [{ label: 'Plays beyond the standard book', slot: 1, values: books.map((b) => b.plays) }], fmt: (x) => String(Math.round(x)), label: 'Plays beyond the standard book each season', min: 0, ring: at }, w, 120), { onPick: (k) => nav.swap({ k: 'team', team, season: books[k]!.season }) }),
      book.length ? table([{ label: 'Play' }, { label: 'Concept' }, { label: 'Came from' }], book.map((b) => ({ cells: [b.name, b.family ? src.vocabulary.family(b.family) : '–', origin(b)], go: (b.key.startsWith('p:') ? playGo(nav, b.key.slice(2)) : null) ?? undefined })))
        : el('p', { className: 'ins-note', text: 'Only the standard book that season.' }),
    ], { note: 'The plays it ran that season beyond the standard book (those are run by every team). Tap a season on the chart, or step.' }) : null,
  ].filter((x): x is HTMLElement => !!x));
}

// --- an era's people (Story) --------------------------------------------------------------------------------------

/** For each offensive reign: who drew up and spread its plays, the best offenses and the stars. */
export function erasPeopleSection(nav: Nav): HTMLElement | null {
  const src = nav.src, rs = src.rollups(), stories = storiesFor(nav), v = src.vocabulary;
  const eras = erasOf(rs, src.seasonLines(), undefined, nav.famSlots, v, 'family').filter((e) => e.kind === 'reign');
  if (!eras.length) return null;
  const card = (e: (typeof eras)[number], players: { season: number; rows: PlayerSeasonRow[] }[]): HTMLElement => {
    const p = eraPeople(e, rs, stories, players);
    const line = (label: string, kids: Node[]): HTMLElement | null => (kids.length ? el('div', { className: 'ins-who-line' }, [el('span', { className: 'ins-who-k', text: label }), el('span', { className: 'ins-who-v' }, kids)]) : null);
    const join = (nodes: HTMLElement[]): Node[] => nodes.flatMap((n, i) => (i ? [document.createTextNode(', '), n] : [n]));
    return el('article', { className: 'ins-era-people' }, [
      el('button', { className: 'ins-era-people-head', onClick: () => nav.go({ k: 'era', cube: 'family', from: e.from, to: e.to }) }, [swatch(e.slot || 'o'), el('b', { text: e.label }), el('span', { text: span(e.from, e.to) })]),
      ...[
        line('Drew up', join(p.pioneers.map((x) => el('span', {}, [playLink(nav, x.play), document.createTextNode(` (${v.team(x.team).abbr}, ${x.play.born})`)])))),
        line('Spread', join(p.spreaders.map((x) => el('span', {}, [teamLink(nav, x.team), document.createTextNode(`: ${copiesWords(x.copies)}`)])))),
        line('Copied first', join(p.firstCopiers.map((x) => el('span', {}, [teamLink(nav, x.team), document.createTextNode(` (${x.plays})`)])))),
        line('Best offense', join(p.offenses.map((x) => el('span', {}, [teamLink(nav, x.team), document.createTextNode(` ${x.epa >= 0 ? '+' : '−'}${Math.abs(x.epa).toFixed(2)}`)])))),
        line('Stars', join(p.players.map((x) => el('span', {}, [playerLink(nav, x.player_id, x.name), document.createTextNode(` (${x.group.id}, ${int(x.value)} ${STAT_WORDS[x.group.columns[0]!].short.toLowerCase()})`)])))),
      ].filter((x): x is HTMLElement => !!x),
      ...(p.pioneers.length || p.offenses.length ? [] : [el('p', { className: 'ins-note', text: 'A standard-book concept: no staff drew it up.' })]),
    ]);
  };
  const box = el('div', { className: 'ins-era-peoples' }, eras.map((e) => card(e, [])));
  if (src.playerSeasons) {
    void playerRowsFor(nav, rs.map((r) => r.season)).then((rows) => { if (rows.length) box.replaceChildren(...eras.map((e) => card(e, rows))); });
  }
  return section('Who made each era', [box], { note: 'Drew up: the staffs\' plays in the era\'s concept that ran most. Spread: whose plays in it the most teams copied. Best offense: points added a play over the era. Stars: the most yards at QB, RB and WR across it.' });
}

/** The rollups a source has, for a season range (the People tab and staffs use them). */
export const rollupsIn = (rs: readonly SeasonRollup[], from: number, to: number): SeasonRollup[] => rs.filter((r) => r.season >= from && r.season <= to);
