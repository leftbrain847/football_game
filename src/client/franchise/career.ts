/**
 * A followed player's page: his face, who he is, how far he has come at a new position, his career in numbers and
 * his memory (the moments the sim wrote, in words). Pure drawing over src/franchise/career; text goes in as text.
 */
import {
  addLines, ageOf, careerOf, careerTotals, inLeagueCareers, fullName, MOVE_LINE_CONFIG, movesOf, moveWords, gapsLine, homePosition, memoryOf, moveOutlook, outlookLine, playerCareer, POSITION_SPECS, POSITIONS, repsOf, roleOf, teamOfPlayer,
  unpackLine, type FranchiseState, type PlayerId, type StatLine,
} from '../../franchise';
import { habitOf, habitWords } from '../../league/mind/habits';
import { DEFAULT_KICK_STATS } from '../../league/config';
import { storyOf } from '../../league/mind/story';
import { moveProgress, progressWords } from '../../league/moved_snaps';
import { hurtLine } from '../../league/myseason/hurt';
import { leagueOf } from '../../league/saved';
import { checkpointIn } from '../../league/store/rewind';
import { graderSection } from '../nfldata/grade';
import { teachingSection } from '../explore/teaching';
import { facePortrait } from '../faces';
import { dataTable } from '../ds/components';
import { appBar, page, teamBandEl } from '../kit';
import { el } from '../ui';
import { bandWords, kicksNote, kickWords } from './kicking';

/** Page settings. */
export const CAREER_UI = {
  /** Most recent games listed in the game log (8). */
  gameLog: 8,
  /** His rookie face stands beside today's from this many seasons and this age: before it the two look alike. */
  thenAndNow: { seasons: 6, age: 32 },
};

const n = (l: StatLine, k: keyof StatLine): number => l[k] ?? 0;
/** "1 sack", "3 sacks". */
const count = (v: number, one: string): string => `${v} ${one}${v === 1 ? '' : 's'}`;

/** His stats in words, only what he did: "12 car, 131 yds, 1 TD rushing · 3 broken tackles". */
export function statWords(l: StatLine): string[] {
  const out: string[] = [];
  if (n(l, 'pa')) out.push(`${n(l, 'pc')}/${n(l, 'pa')}, ${n(l, 'py')} yds, ${n(l, 'pt')} TD, ${n(l, 'pi')} INT passing`);
  if (n(l, 'ra')) out.push(`${n(l, 'ra')} car, ${n(l, 'ry')} yds, ${n(l, 'rt')} TD rushing`);
  if (n(l, 'rc')) out.push(`${n(l, 'rc')} rec, ${n(l, 'cy')} yds, ${n(l, 'ct')} TD receiving`);
  const d = [n(l, 'tk') && count(n(l, 'tk'), 'tackle'), n(l, 'sk') && count(n(l, 'sk'), 'sack'), n(l, 'ik') && `${n(l, 'ik')} INT`].filter(Boolean);
  if (d.length) out.push(d.join(', '));
  const c = [n(l, 'bt') && count(n(l, 'bt'), 'broken tackle'), n(l, 'mv') && `${count(n(l, 'mv'), 'move')} that beat a man`].filter(Boolean);
  if (c.length) out.push(c.join(', '));
  out.push(...moveWords(l), ...kickWords(l));
  return out;
}

/** `statWords` for a season or a career: his field goals by distance too. */
export const careerWords = (l: StatLine): string[] => [...statWords(l), ...bandWords(l)];

const pct = (v: number | null): string => (v === null ? '–' : `${Math.round(v * 1000) / 10}%`);

/** His moves by kind (tries, tackles broken, win %), and on defense the moves that beat him and the ones he stopped; null: none. */
export function movesSection(l: StatLine): HTMLElement[] | null {
  const m = movesOf(l);
  if (!m.tries && !m.beaten && !m.stopped) return null;
  const out: HTMLElement[] = [];
  if (m.tries) {
    out.push(el('p', { text: `${count(m.won, 'tackle')} broken by a move in ${m.tries} ${m.tries === 1 ? 'try' : 'tries'}${m.rate === null ? '' : ` (${pct(m.rate)})`}.` }));
    out.push(dataTable({
      keep: 'moves',
      columns: [{ label: 'Move' }, { label: 'Tries', numeric: true }, { label: 'Broken', numeric: true, help: 'Tackles broken by this move' }, { label: 'Win %', numeric: true, format: (v) => (v === null || v === undefined ? '–' : `${v}%`) }],
      rows: m.kinds.filter((k) => k.tries).map((k) => [k.label, k.tries, k.won, k.rate === null ? null : Math.round(k.rate * 1000) / 10]),
      sort: { col: 2, dir: 'desc' },
    }));
  }
  if (m.beaten || m.stopped) out.push(el('p', { className: 'muted', text: `On defense: beaten by ${m.beaten} move${m.beaten === 1 ? '' : 's'}, stopped ${m.stopped} (${pct(m.stopRate)}).` }));
  return out;
}

const feet = (inches: number): string => `${Math.floor(inches / 12)}'${inches % 12}"`;

/** His ages in his first season and now, once enough years show in his face to set the two side by side; else null. */
export function thenAndNow(state: FranchiseState, id: PlayerId): { rookie: number; now: number } | null {
  const p = state.players[id]!, at = CAREER_UI.thenAndNow, now = ageOf(p, state.clock.year);
  return p.experience < at.seasons || now < at.age ? null : { rookie: now - p.experience, now };
}

/** His portrait; once the years show, his rookie one beside it. */
function faces(state: FranchiseState, id: PlayerId): HTMLElement[] {
  const now = facePortrait(id, 'card'), ages = thenAndNow(state, id);
  if (!ages) return [now];
  const said = (pic: HTMLElement, text: string): HTMLElement => el('figure', {}, [pic, el('figcaption', { text })]);
  return [el('div', { className: 'cr-faces' }, [said(facePortrait(id, 'card', { rookie: true }), `Rookie, ${ages.rookie}`), said(now, `Now, ${ages.now}`)])];
}

export interface CareerPageOptions {
  back: () => void;
  backLabel: string;
  following: boolean;
  onFollow: () => void;
}

/** The page for one player (any player in the league). */
export function careerPage(state: FranchiseState, id: PlayerId, o: CareerPageOptions): HTMLElement {
  const p = state.players[id]!, role = roleOf(state, id), c = playerCareer(state, id), totals = careerTotals(c);
  // On a roster is on a team, with or without a place on its depth chart (`roleOf` is null for a man with none).
  const teamId = teamOfPlayer(state, id), team = teamId ? state.league.teams.find((t) => t.id === teamId) : undefined;
  const games = careerOf(state).games;
  const section = (title: string, ...kids: Node[]): HTMLElement => el('section', { className: 'cr-sec ui-card' }, [el('h3', { text: title }), ...kids]);

  const bio = [
    `${POSITION_SPECS[p.position].label}${role && role.pos !== p.position ? `, playing ${role.pos}` : ''}`,
    `${team ? team.city : 'Free agent'} · #${p.jersey}`,
    `Age ${ageOf(p, state.clock.year)} · ${feet(p.heightIn)}, ${p.weightLb} lb · ${p.origin}`,
  ];
  const move = role && role.pos !== homePosition(p) ? moveOutlook(p, role.pos, repsOf(state, id)) : null;
  const snaps = POSITIONS.filter((x) => c.sn[x]).map((x) => `${x} ${c.sn[x]}`).join(' · ');
  const log = [...c.l].reverse().slice(0, CAREER_UI.gameLog).map((g) => {
    const e = games[g[0]!], side = g[1] ?? 0;
    const vs = e ? state.league.teams.find((t) => t.id === (side === 0 ? e.a : e.h)) : undefined;
    const score = e ? `${e.s[side]}–${e.s[1 - side]}` : '';
    const words = statWords(unpackLine(g.slice(2)));
    return el('li', {}, [el('b', { text: `${e?.y ?? ''} vs ${vs?.abbreviation ?? '?'} ${score}` }), el('span', { text: words.length ? words.join(' · ') : 'Played' })]);
  });
  const memory = memoryOf(state, id).reverse();
  // His simmed seasons (src/league): the league keeps every player's totals.
  const league = leagueOf(state)?.careers[id] ?? null;
  // This season's games so far (its finished regular-season weeks): they join `league` only when the season is over.
  const cp = checkpointIn(state), now = cp && cp.year === state.clock.year && (league?.last ?? 0) < cp.year ? cp.season.players[id] ?? null : null;
  const spot = role?.pos ?? p.position, noKicks = (spot === 'K' || spot === 'P') && !DEFAULT_KICK_STATS.enabled ? 'Kicks and punts in league games aren’t counted yet.' : null;

  const kicksLine = kicksNote(state, spot, state.clock.year - p.experience, addLines(league?.line ?? {}, totals.line)), note = kicksLine ? [el('p', { className: 'muted', text: kicksLine })] : [];

  const story = storyOf(state, id), habit = habitOf(state, id), lean = habit && habitWords(habit, p.position);

  const follow = el('button', { className: `cr-follow${o.following ? ' on' : ' ghost'}`, text: o.following ? '★ Following' : '☆ Follow', onClick: o.onFollow });
  follow.setAttribute('aria-pressed', String(o.following));
  return page(appBar({ kicker: 'Player', title: fullName(p), back: { label: o.backLabel, onClick: o.back }, actions: [follow] }), [
    el('div', { className: 'cr-head' }, [
      ...(team ? [teamBandEl(team, `cr-${id}`)] : []),
      ...faces(state, id),
      el('div', { className: 'cr-id' }, [
        el('span', { className: 'ui-kicker', text: bio[0]! }),
        el('h1', { text: fullName(p) }),
        ...bio.slice(1).map((t) => el('p', { text: t })),
        ...(story ? [el('p', { text: story })] : []),
        ...((out) => (out ? [el('p', { className: 'cr-hurt', text: out })] : []))(hurtLine(state, id)),
      ]),
    ]),
    // His production as the Roster Grader grades it (the role he played), when a season's plays are on this device.
    ...(league ? [graderSection(state, id)] : []),
    ...(move ? [section(`At ${move.position}`, el('p', { text: outlookLine(move) }), ...((m) => (m ? [el('p', { text: `${progressWords(m)}.` })] : []))(moveProgress(state, id, move.position)), ...(move.repsLeft > 0 && move.gaps.length ? [el('p', { className: 'muted', text: gapsLine(move) })] : []))] : []),
    // Games played from the hub (a player with only simmed seasons shows those instead).
    ...(now ? [section('This season',
      el('p', { text: `${cp!.year} regular season: ${count(now.gp, 'game')}` }),
      ...[...careerWords(now.line), ...(noKicks ? [noKicks] : [])].map((t) => el('p', { className: 'muted', text: t })), ...(league ? [] : note))] : []),
    ...(totals.games || (!league && !now) ? [section(now || league ? 'Games you played or watched' : 'Career',
      el('p', { text: totals.games ? `${totals.games} game${totals.games === 1 ? '' : 's'}${snaps ? ` · snaps ${snaps}` : ''}` : noKicks ?? 'No games yet. Play or sim one from Team.' }),
      ...careerWords(totals.line).map((t) => el('p', { className: 'muted', text: t })), ...(league || now ? [] : note))] : []),
    ...(league ? [section('League seasons',
      el('p', { text: `${league.seasons} season${league.seasons === 1 ? '' : 's'} (${league.first === league.last ? league.first : `${league.first}–${league.last}`}) · ${league.gp} game${league.gp === 1 ? '' : 's'}` }),
      ...careerWords(league.line).map((t) => el('p', { className: 'muted', text: t })), ...note)] : []),
    ...((ms) => (ms ? [section('Moves', el('p', { className: 'muted', text: `Career: games you played and finished seasons. A win % needs ${MOVE_LINE_CONFIG.minTries} tries.` }), ...ms)] : []))(movesSection(addLines(league ? careerTotals(c, inLeagueCareers(state, leagueOf(state)?.history.at(-1)?.year)).line : totals.line, league?.line ?? {}))),
    ...(lean ? [section('Habit', el('p', { text: `${lean.head} ${lean.count}` }), ...(lean.came ? [el('p', { className: 'muted', text: lean.came })] : []))] : []),
    ...((t) => (t ? [t] : []))(teachingSection(state, id, 'cr-sec ui-card')),
    section('Memory', memory.length
      ? el('ol', { className: 'cr-memory' }, memory.map((m) => el('li', {}, [el('span', { className: 'cr-year', text: String(m.year) }), el('span', { text: m.text })])))
      : el('p', { className: 'muted', text: 'No story yet. It builds as he plays.' })),
    ...(log.length ? [section('Games', el('ul', { className: 'cr-games' }, log))] : []),
  ], 'cr');
}
