/**
 * What happened to one team, as facts (./types.ts `Fact`): read off what the league keeps, never made up. Three calls,
 * each pure and the same whenever it is made again on the same input:
 *
 * - `weekFacts`: a regular-season week, from the season before it and after it (a man's game is the difference).
 * - `playoffFacts`: one playoff game; `seasonFacts`: the year looked back on, once a champion is crowned.
 * - `offseasonFacts`: who was kept, signed, drafted, let go, who retired and who starts now, from the world before and after.
 *
 * `past` is the facts already kept for the team. It answers what the league forgets (how a man came, whether he had
 * started before): when it can't be known, the fact leaves it out or isn't made. The kinds and their data are in
 * docs/decisions/writer_facts.md. A player's facts name him first in `players` and carry `name`, `pos` and how he came.
 */
import { addLines, LONGEST_KEYS, type GameBox, type StatKey, type StatLine } from '../../franchise/career/stats';
import { DEFAULT_MILESTONE_CONFIG } from '../../franchise/career/config';
import { careerFollowSet, markCrossed } from '../../franchise/career/record';
import { apyOf, contractYears, lastYearOf, overallPick, teamIds } from '../../franchise/contracts';
import type { DepthSlot } from '../../franchise/depth';
import { ageOf, fullName, overall } from '../../franchise/player';
import { teamPlaces } from '../../franchise/season';
import type { FranchiseState, Player, PlayerId, TeamId } from '../../franchise/types';
import { DEFAULT_LEAGUE_SIM_CONFIG, type LeagueSimConfig } from '../config';
import { isOut, type SeasonInjury } from '../injury';
import { PLAYOFF_WEEK, rankTeams, seedConferences, type LeagueSeason, type PlayerSeason, type PlayoffGame, type TeamRecord } from '../season';
import { chartInWeek, openingCharts, outOf, transactionsOf, type DepthSeason } from '../transactions';
import type { LeagueWorld } from '../world';
import { DEFAULT_FACTS_CONFIG, type FactsConfig } from './facts_config';
import type { Fact, When } from './types';

/** The parts of the league the facts are read from. `franchise` is as the games saw it (this year's rosters and charts). */
export type FactsWorld = Pick<LeagueWorld, 'franchise' | 'careers' | 'history' | 'ledger'>;
type Data = Record<string, string | number | boolean>;

/**
 * How a man came to the team, as far as it is known. `joined`: his first season here on record. `here`: nobody recorded
 * it; with `joined`, he was on the team in the first season the league played.
 */
export interface Root { how: 'drafted' | 'signed' | 'traded' | 'here'; joined?: number; round?: number; pick?: number }

const CAME: Readonly<Record<string, Root['how']>> = { drafted: 'drafted', signed: 'signed', traded_for: 'traded' };

/** The season he came into the league. */
const entryOf = (p: Player, year: number): number => year - p.experience;
/** The first season the league itself played: a man from before it has a past nobody recorded. */
const firstYearOf = (w: FactsWorld): number => w.history[0]?.year ?? w.franchise.clock.year;
/** Is his whole career in the league's record? */
const careerKnown = (w: FactsWorld, p: Player): boolean => entryOf(p, w.franchise.clock.year) >= firstYearOf(w);

/** How he came: the facts already kept, else the league's newest moves, else his career, when he has only ever played here. */
export function rootOf(w: FactsWorld, team: TeamId, p: Player, past: readonly Fact[] = []): Root {
  const drafted = (joined?: number): Root => ({ how: 'drafted', ...(joined !== undefined ? { joined } : {}), ...(p.draft ? { round: p.draft.round, pick: overallPick(p.draft, w.franchise.league.teams.length) } : {}) });
  for (let i = past.length - 1; i >= 0; i--) {
    const f = past[i]!, how = CAME[f.kind];
    if (f.team !== team || f.players[0] !== p.id) continue;
    if (how) return how === 'drafted' ? drafted(f.when.year) : { how, joined: f.when.year };
    // He went; whatever brought him back is newer than any of these facts.
    if (f.kind === 'left') break;
    if (f.data['how'] === 'here' && typeof f.data['joined'] === 'number') return { how: 'here', joined: f.data['joined'] };
  }
  for (const { year } of [...(w.ledger?.tx ?? [])].reverse()) {
    const his = transactionsOf(w.ledger!, year).filter((x) => x.player === p.id), m = his.filter((x) => x.team === team && (x.kind === 'draft' || x.kind === 'sign' || x.kind === 'trade')).pop();
    // His deal ran out or he was let go, and he signed back before the summer was over: he never left, and how he first came is older.
    if (m?.kind === 'sign' && m.week === 0 && his.find((x) => x.week === 0 && x.from === team && (x.kind === 'expire' || x.kind === 'release'))) continue;
    if (m) return m.kind === 'draft' ? drafted(year) : { how: m.kind === 'trade' ? 'traded' : 'signed', joined: year };
  }
  const c = w.careers[p.id], year = w.franchise.clock.year, first = firstYearOf(w);
  if (!(c?.teams ?? []).every((t) => t === team)) return { how: 'here' };
  if (p.draft?.teamId === team && careerKnown(w, p)) return drafted(entryOf(p, year));
  return { how: 'here', ...((c ? c.first : year) === first ? { joined: first } : {}) };
}

/** Everything about the team this year that more than one finder asks. */
interface Desk {
  w: FactsWorld; team: TeamId; year: number; cfg: FactsConfig; past: readonly Fact[];
  followed: ReadonlySet<PlayerId>;
  /** Men the writer has a story open on (`watch`). */
  watch: ReadonlySet<PlayerId>;
  roots: Map<PlayerId, Root>;
  /** Regular-season games the team had played before the ones being read. */
  gamesBefore: number;
  city: (t: TeamId) => string;
}

function deskOf(w: FactsWorld, team: TeamId, past: readonly Fact[], cfg: FactsConfig, watch: readonly PlayerId[] = [], gamesBefore = 0): Desk {
  const names = new Map(w.franchise.league.teams.map((t) => [t.id, t.city] as const));
  return { w, team, year: w.franchise.clock.year, cfg, past, followed: careerFollowSet(w.franchise), watch: new Set(watch), roots: new Map(), gamesBefore, city: (t) => names.get(t) ?? t };
}

/** Was the team's whole season `y` watched, week by week: its games are all in the facts. */
function watched(d: Desk, y: number): boolean {
  const end = d.past.find((f) => f.kind === 'season' && f.when.year === y && f.team === d.team);
  if (!end) return false;
  const n = Number(end.data['w']) + Number(end.data['l']) + Number(end.data['t']);
  return d.past.filter((f) => f.kind === 'game' && f.team === d.team && f.when.year === y && f.when.week < PLAYOFF_WEEK).length === n;
}

function root(d: Desk, p: Player): Root {
  let r = d.roots.get(p.id);
  if (!r) { r = rootOf(d.w, d.team, p, d.past); d.roots.set(p.id, r); }
  return r;
}

/** How much a reader of this team cares about him, 0 to 1. */
function interestOf(d: Desk, p: Player, starts: boolean): number {
  const c = d.cfg.interest, r = root(d, p), deal = p.contract?.startYear;
  const seasons = r.joined === undefined ? 0 : d.year - r.joined;
  const fresh = deal !== undefined && d.year - deal <= c.fresh && d.year >= deal;
  // A deal that began after he came is one he signed to stay.
  const stayed = fresh && r.joined !== undefined && deal > r.joined, came = fresh && !stayed && (r.how === 'signed' || r.how === 'traded');
  const late = starts && (p.draft ? p.draft.round >= c.lateRound : true) && r.how !== 'here';
  const early = r.how === 'drafted' && seasons <= c.fresh ? c.pick[(r.round ?? 99) - 1] ?? 0 : 0;
  return Math.min(1, c.floor + (starts ? c.starter : 0) + (stayed ? c.kept : 0) + (came ? c.signed : 0) + c.tenure * Math.min(c.tenureMax, seasons) + (late ? c.late : 0) + early + (d.followed.has(p.id) ? c.followed : d.watch.has(p.id) ? c.watched : 0) + (c.position[p.position] ?? 0));
}

const round2 = (x: number): number => Math.round(Math.max(0, Math.min(1, x)) * 100) / 100;

const idOf = (d: Desk, when: When, kind: string, tail: string): string => `${d.team}.${when.year}.${when.week}.${kind}${tail ? `.${tail}` : ''}`;

function teamFact(d: Desk, when: When, kind: string, data: Data, extra = 0, tail = ''): Fact {
  return { id: idOf(d, when, kind, tail), when, kind, team: d.team, players: [], data, weight: round2((d.cfg.base[kind] ?? 0) + extra) };
}

/** A fact about one man: who he is and how he came go with it, so a line can say so years later. */
function playerFact(d: Desk, when: When, kind: string, p: Player, starts: boolean, data: Data, o: { with?: PlayerId[]; tail?: string; share?: number } = {}): Fact {
  const r = root(d, p), { leastShare } = d.cfg;
  const who: Data = {
    name: fullName(p), pos: p.position, age: ageOf(p, when.year), how: r.how,
    ...(r.joined !== undefined ? { joined: r.joined, seasons: Math.max(0, when.year - r.joined) } : {}),
    ...(r.how === 'drafted' && r.round !== undefined ? { round: r.round, pick: r.pick ?? 0 } : {}),
  };
  return {
    id: idOf(d, when, kind, [p.id, ...(o.tail ? [o.tail] : [])].join('.')), when, kind, team: d.team, players: [p.id, ...(o.with ?? [])],
    data: { ...who, ...data }, weight: round2((o.share ?? 1) * (typeof data['slot'] === 'string' && (d.cfg.minor as readonly string[]).includes(data['slot']) ? d.cfg.ordinary : 1) * (d.cfg.base[kind] ?? 0) * (leastShare + (1 - leastShare) * interestOf(d, p, starts))),
  };
}

/** Oldest first; within a week the weightiest first, then by id, so the order never depends on how they were found. */
export const inOrder = (facts: readonly Fact[]): Fact[] =>
  [...facts].sort((a, b) => a.when.year - b.when.year || a.when.week - b.when.week || b.weight - a.weight || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

// --- who starts -------------------------------------------------------------------------------------------------------

/** This season's charts, in the ledger's own shape. */
const depthOf = (w: FactsWorld, s: LeagueSeason): DepthSeason =>
  ({ year: s.year, charts: openingCharts(w.franchise), out: s.out ?? [], ...(s.depth?.length ? { changes: s.depth.map((c) => ({ week: c.week, team: c.team, lists: c.lists })) } : {}) });

/** Who is first on the chart at each starting slot in week `wk`, the men out that week left off; a man at two slots counts once. */
function startersIn(d: Desk, depth: DepthSeason, wk: number): Map<PlayerId, DepthSlot> {
  const chart = chartInWeek(depth, d.team, wk), out = new Map<PlayerId, DepthSlot>();
  for (const slot of d.cfg.starts) { const id = chart[slot]?.[0]; if (id && !out.has(id)) out.set(id, slot); }
  return out;
}

/** Did he play in week `wk`: his games went up over it. */
const played = (id: PlayerId, before: LeagueSeason, after: LeagueSeason): boolean => (after.players[id]?.gp ?? 0) > (before.players[id]?.gp ?? 0);

/**
 * Had he ever started before this season, as far as anyone can know? True or false when every season of his career is
 * covered (the ledger's charts, or the facts of a year he spent here); null when some of it isn't.
 */
function startedBefore(d: Desk, p: Player): boolean | null {
  if (d.past.some((f) => f.kind === 'first_start' && f.players[0] === p.id)) return true;
  if (!careerKnown(d.w, p)) return null;
  const joined = root(d, p).joined;
  for (let y = entryOf(p, d.year); y < d.year; y++) {
    const s = d.w.ledger?.depth.find((x) => x.year === y);
    if (s) {
      for (const t of Object.keys(s.charts)) {
        const lists = [s.charts[t]!, ...(s.changes ?? []).filter((c) => c.team === t).map((c) => c.lists)];
        if (lists.some((l) => d.cfg.starts.some((slot) => l[slot]?.[0] === p.id))) return true;
        // Never first on the chart, but first of the healthy men some week.
        if (Object.values(s.charts[t]!).some((ids) => ids.includes(p.id)) && s.out.some((_, i) => { const c = chartInWeek(s, t, i + 1); return d.cfg.starts.some((slot) => c[slot]?.[0] === p.id); })) return true;
      }
    } else if (!(joined !== undefined && joined <= y && watched(d, y))) return null;
  }
  return false;
}

// --- a week -----------------------------------------------------------------------------------------------------------

export interface WeekInput {
  world: FactsWorld;
  team: TeamId;
  /** The season as it stood before the week's games and after them (`YearJob.season` each side of `applyWeek`). */
  before: LeagueSeason;
  after: LeagueSeason;
  /** The team's facts so far. */
  past?: readonly Fact[];
  /** Men the writer has a story or an opinion open on: told of when they go, and followed after. */
  watch?: readonly PlayerId[];
  /** The franchise the week before was played with, when the person has changed the roster since: who came and went is told. */
  was?: FranchiseState;
  /** The season `usage.games` weeks before `after`, for who is getting the ball more or less than he was; without it, nobody says. */
  earlier?: Pick<LeagueSeason, 'week' | 'players'>;
  /** The league's settings, for who makes the playoffs. */
  league?: LeagueSimConfig;
}

const lineOf = (p: PlayerSeason | undefined): StatLine => p?.line ?? {};

/** One man's game: what his season's line gained over the week (a season's longest kick says nothing about one game, so it is left out). */
export function gameLine(id: PlayerId, before: LeagueSeason, after: LeagueSeason): StatLine {
  const a = lineOf(after.players[id]), b = lineOf(before.players[id]), out: StatLine = {};
  for (const k of Object.keys(a) as StatKey[]) { if (LONGEST_KEYS.has(k)) continue; const v = (a[k] ?? 0) - (b[k] ?? 0); if (v) out[k] = v; }
  return out;
}

const recordData = (r: TeamRecord | undefined): Data => ({ w: r?.w ?? 0, l: r?.l ?? 0, t: r?.t ?? 0 });

/** Place `team` among those of its division, 1 the best. */
function placeOf(d: Desk, s: LeagueSeason): number {
  const div = d.w.franchise.league.conferences.flatMap((c) => c.divisions).find((x) => x.teams.includes(d.team));
  return div ? rankTeams(d.w.franchise, s, div.teams).indexOf(d.team) + 1 : 0;
}

/** Results in order, W, L or T, through the season's last played week. */
const resultsOf = (s: LeagueSeason, team: TeamId): ('W' | 'L' | 'T')[] =>
  s.games.filter((g) => g.home === team || g.away === team).map((g) => { const me = g.score[g.home === team ? 0 : 1], them = g.score[g.home === team ? 1 : 0]; return me > them ? 'W' : me < them ? 'L' : 'T'; });

function runOf(rs: readonly string[]): { r: string; n: number } {
  const r = rs[rs.length - 1] ?? '';
  let n = 0;
  for (let i = rs.length - 1; i >= 0 && rs[i] === r; i--) n++;
  return { r, n };
}

/** What he usually does in a game: this season's games before this one, with last season's while there are few; null when he has too few to say. */
function usualOf(d: Desk, id: PlayerId, k: StatKey, season: Pick<LeagueSeason, 'players'>): number | null {
  const now = season.players[id], last = d.past.find((x) => x.kind === 'player_season' && x.when.year === d.year - 1 && x.players[0] === id), least = d.cfg.news.games;
  let gp = now?.gp ?? 0, sum = now?.line[k] ?? 0;
  if (gp < least && last && d.cfg.statsOf[d.w.franchise.players[id]!.position].includes(k)) { gp += Number(last.data['games'] ?? 0); sum += Number(last.data[k] ?? 0); }
  return gp >= least ? sum / gp : null;
}

/** Every number a day is told by, for a man who had one worth telling. */
const DAY: readonly StatKey[] = ['pa', 'pc', 'py', 'pt', 'pi', 'ra', 'ry', 'rt', 'rc', 'cy', 'ct', 'tk', 'sk', 'ik'];

/**
 * What men on the team did in a game that stood out, one fact a man: the number furthest over its bar leads (`st`, `n`),
 * the rest of his day goes with it. It weighs by how it stands against the league's other games that week (`league`: everyone's
 * lines in the same round) and against his own usual game (`usual`), so a star's ordinary Sunday isn't news.
 * `alone`: a playoff game, whose own two teams are no measure of the league, so only his usual game is.
 */
function gameDeeds(d: Desk, when: When, vs: TeamId, mine: readonly PlayerId[], line: (id: PlayerId) => StatLine, league: readonly PlayerId[], starters: ReadonlyMap<PlayerId, unknown>, season: Pick<LeagueSeason, 'players'>, alone = false): Fact[] {
  const out: Fact[] = [], { bigGame, poorGame, ordinary } = d.cfg, at = { vs, vsName: d.city(vs) };
  const bars = Object.entries(bigGame) as [StatKey, { min: number; great: number }][];
  for (const id of mine) {
    const p = d.w.franchise.players[id], l = line(id);
    if (!p) continue;
    let top: { k: StatKey; min: number; over: number } | null = null;
    for (const [k, { min }] of bars) { const over = (l[k] ?? 0) / min; if (over >= 1 && (!top || over > top.over)) top = { k, min, over }; }
    if (!top) continue;
    const { k, min } = top, n = l[k]!, rest = league.filter((x) => x !== id).map((x) => line(x)[k] ?? 0);
    // Every day over a bar is a fact with all its numbers, so the ones before it can be counted, and for a man watched since his first season the best is known.
    const had = d.past.filter((f) => f.kind === 'big_game' && f.players[0] === id && Number(f.data[k] ?? 0) >= min);
    const next = Math.max(0, ...rest), rank = 1 + rest.filter((x) => x > n).length, usual = usualOf(d, id, k, season);
    // Against the league: 1 when nobody was near him, half when he only just led it, less down the list. Against himself: 0 at his usual, 1 at `rare` times it.
    const { rare, ranks } = d.cfg.news, league1 = alone ? 0 : rank === 1 ? Math.min(1, 0.5 + (n / Math.max(1, next) - 1)) : ranks.find((x) => rank <= x.to)?.share ?? 0;
    const own = usual === null ? d.cfg.news.unknown : usual <= 0 ? 1 : Math.max(0, Math.min(1, (n / usual - 1) / (rare - 1)));
    const f = playerFact(d, when, 'big_game', p, starters.has(id), {
      ...at, st: k, n, bar: min, ...(alone ? {} : { rank, next }), had: had.length, ...(usual !== null ? { usual: Math.round(usual * 10) / 10 } : {}), ...(watchedAll(d, p) ? { best: had.every((g) => Number(g.data[k]) < n) } : {}),
      ...Object.fromEntries(DAY.filter((x) => l[x]).map((x) => [x, l[x]!])),
    }, { share: ordinary + (1 - ordinary) * Math.max(league1, own) });
    // A day few men ever have is news whoever he is.
    out.push({ ...f, weight: round2(f.weight + (1 - f.weight) * Math.max(0, league1 + own - 1 + (alone ? 0.5 : 0))) });
  }
  for (const [k, min] of Object.entries(poorGame) as [StatKey, number][]) for (const id of mine) {
    const n = line(id)[k] ?? 0, p = d.w.franchise.players[id];
    if (p && n >= min) out.push(playerFact(d, when, 'poor_game', p, starters.has(id), { ...at, st: k, n }, { tail: k }));
  }
  return out;
}

/** Has the writer seen every game of his career: here since his first season, and each year of it in the facts? */
function watchedAll(d: Desk, p: Player): boolean {
  const from = entryOf(p, d.year);
  if (!careerKnown(d.w, p) || root(d, p).joined !== from) return false;
  for (let y = from; y < d.year; y++) if (!watched(d, y)) return false;
  // This year from its first game: a writer who came along in October can't know September.
  return d.past.filter((f) => f.kind === 'game' && f.when.year === d.year && f.when.week < PLAYOFF_WEEK).length === d.gamesBefore;
}

export function weekFacts(i: WeekInput, cfg: FactsConfig = DEFAULT_FACTS_CONFIG): Fact[] {
  const { before, after, team } = i, d = deskOf(i.world, team, i.past ?? [], cfg, i.watch, resultsOf(before, team).length), f = i.world.franchise, wk = after.week, when: When = { year: after.year, week: wk };
  const out: Fact[] = [], mine = teamIds(f, team), depth = depthOf(i.world, after), starters = startersIn(d, depth, wk);
  const g = after.games.find((x) => x.week === wk && (x.home === team || x.away === team));

  // The game, the run it is part of, the division.
  const rs = resultsOf(after, team), now = runOf(rs), was = runOf(resultsOf(before, team));
  if (g) {
    const home = g.home === team, vs = home ? g.away : g.home, us = g.score[home ? 0 : 1], them = g.score[home ? 1 : 0], by = Math.abs(us - them);
    const places = teamPlaces(f.league), div = (t: TeamId): number | undefined => places.find((p) => p.id === t)?.division, rec = before.records[vs];
    out.push(teamFact(d, when, 'game', { vs, vsName: d.city(vs), us, them, won: us > them, tie: us === them, home, ot: g.ot, ...recordData(after.records[team]), vw: rec?.w ?? 0, vl: rec?.l ?? 0, vt: rec?.t ?? 0, division: div(vs) === div(team) }, (by <= cfg.close || by >= cfg.rout ? cfg.gameExtra : 0)));
    if (now.n >= cfg.streakFrom && now.r !== 'T') out.push(teamFact(d, when, 'streak', { won: now.r === 'W', n: now.n, over: false }, 0.05 * (now.n - cfg.streakFrom)));
    if (was.n >= cfg.streakFrom && was.r !== 'T' && now.r !== was.r) out.push(teamFact(d, when, 'streak', { won: was.r === 'W', n: was.n, over: true }, 0.05 * (was.n - cfg.streakFrom)));
    const last = i.world.history.find((h) => h.year === after.year - 1)?.playoffs.find((x) => (x.h === team && x.a === vs) || (x.a === team && x.h === vs));
    if (last) { const h = last.h === team; out.push(teamFact(d, when, 'rematch', { vs, vsName: d.city(vs), year: after.year - 1, round: last.r, us: last.s[h ? 0 : 1], them: last.s[h ? 1 : 0] })); }
  }
  if (wk >= cfg.placeFrom) {
    const place = placeOf(d, after), prev = placeOf(d, before);
    if (place && prev && place !== prev && (place === 1 || prev === 1)) out.push(teamFact(d, when, 'first_place', { place, was: prev, took: place === 1 }));
  }
  // The regular season is over: in, or out.
  if (wk >= after.schedule.weeks) {
    const seed = seedConferences(f, after, i.league ?? DEFAULT_LEAGUE_SIM_CONFIG).map((x) => x.indexOf(team) + 1).find((x) => x > 0) ?? 0;
    out.push(teamFact(d, when, 'playoffs', { made: seed > 0, ...(seed ? { seed } : {}), place: placeOf(d, after), ...recordData(after.records[team]), ...waitData(d, after.year) }));
  }

  if (i.was) out.push(...midseasonMoves(d, i.was, when, starters));

  // Who played, and what stood out.
  if (g) {
    const vs = g.home === team ? g.away : g.home, lines = new Map<PlayerId, StatLine>();
    const line = (id: PlayerId): StatLine => { let l = lines.get(id); if (!l) { l = played(id, before, after) ? gameLine(id, before, after) : {}; lines.set(id, l); } return l; };
    out.push(...gameDeeds(d, when, vs, mine, line, Object.keys(after.players), starters, before));
    const before1 = new Map<PlayerId, number>();
    for (let w = 1; w < wk; w++) for (const id of startersIn(d, depth, w).keys()) before1.set(id, (before1.get(id) ?? 0) + 1);
    const whole = chartInWeek({ ...depth, out: [] }, team, wk), usual = startersIn(d, { ...depth, out: [] }, wk);
    for (const [id, slot] of starters) {
      const p = f.players[id];
      if (!p || kicks(p) || !played(id, before, after)) continue;
      const earlier = before1.get(id) ?? 0;
      if (!earlier && startedBefore(d, p) === false) {
        const c = i.world.careers[id], gp = (c?.gp ?? 0) + (before.players[id]?.gp ?? 0);
        out.push(playerFact(d, when, 'first_start', p, true, { slot, years: p.experience, games: gp, vs, vsName: d.city(vs) }));
      }
      // In for a man who is hurt: the one the healthy chart has there.
      const healthy = whole[slot]?.[0], hurt = healthy ? f.players[healthy] : undefined;
      const lastWeek = wk > 1 ? startersIn(d, depth, wk - 1).get(id) : undefined;
      if (hurt && healthy !== id && lastWeek !== slot && !usual.has(id)) out.push(playerFact(d, when, 'stand_in', p, true, { slot, for: fullName(hurt), vs, vsName: d.city(vs) }, { with: [hurt.id] }));
    }
    // Career marks and first touchdowns, for men whose whole career the league has.
    for (const id of mine) {
      const p = f.players[id], l = line(id);
      if (!p || !Object.keys(l).length || !careerKnown(i.world, p)) continue;
      const t0 = addLines(i.world.careers[id]?.line ?? {}, lineOf(before.players[id])), t1 = addLines(t0, l);
      const tds = (x: StatLine): number => (x.rt ?? 0) + (x.ct ?? 0);
      if (!tds(t0) && tds(t1)) out.push(playerFact(d, when, 'first_touchdown', p, starters.has(id), { st: (l.rt ?? 0) ? 'rt' : 'ct', vs, vsName: d.city(vs), games: (i.world.careers[id]?.gp ?? 0) + (after.players[id]?.gp ?? 0) }));
      for (const [k, step] of Object.entries(DEFAULT_MILESTONE_CONFIG.marks) as [StatKey, number][]) {
        const n = markCrossed(step, t0[k] ?? 0, t1[k] ?? 0);
        if (n) out.push(playerFact(d, when, 'milestone', p, starters.has(id), { st: k, n, vs, vsName: d.city(vs) }, { tail: k, share: cfg.markRounds.includes(n / step) || (n / step) % 5 === 0 ? 1 : cfg.ordinary }));
      }
    }
    // A man against a team he used to play for.
    for (const id of starters.keys()) {
      const p = f.players[id];
      if (p && !kicks(p) && played(id, before, after) && (i.world.careers[id]?.teams ?? []).includes(vs) && !d.past.some((x) => x.kind === 'old_team' && x.players[0] === id && x.data['vs'] === vs)) out.push(playerFact(d, when, 'old_team', p, true, { vs, vsName: d.city(vs), us: g.score[g.home === team ? 0 : 1], them: g.score[g.home === team ? 1 : 0] }));
    }
  }

  // Jobs that changed hands (from the next game on), men hurt and men back. Staffs try a starter at a second spot, too:
  // only a man who wasn't starting wins a job, only one who no longer starts anywhere loses his.
  const changes = (after.depth ?? []).slice(before.depth?.length ?? 0).filter((c) => c.team === team && (cfg.starts as readonly string[]).includes(c.slot));
  if (changes.length) {
    const full = { ...depth, out: [] }, had = startersIn(d, full, wk), has = startersIn(d, full, wk + 1), told = new Set<PlayerId>();
    for (const c of changes) {
      const p = f.players[c.id], lost = c.benched ? f.players[c.benched] : undefined, common = { slot: c.slot, trial: !!c.trial }, other = { ...(lost ? { with: [lost.id] } : {}), tail: c.slot };
      if (p && has.has(p.id) && !told.has(p.id)) {
        told.add(p.id);
        if (c.kind === 'move') out.push(playerFact(d, when, 'moved', p, true, { ...common, ...(lost ? { from: fullName(lost) } : {}), started: had.has(p.id) }, other));
        else if (!had.has(p.id)) {
          // A job can be won back: he was the starter earlier this season, not only in for a man who was hurt.
          const weeks = Array.from({ length: wk }, (_, n) => n + 1).filter((n) => n !== byeOf(after, team, n));
          const again = weeks.some((n) => startersIn(d, full, n).has(p.id)), startsBefore = Math.min(weeks.filter((n) => startersIn(d, depth, n).has(p.id)).length, after.players[p.id]?.gp ?? 0);
          out.push(playerFact(d, when, 'won_job', p, true, { ...common, ...(lost ? { from: fullName(lost) } : {}), again, ...(kicks(p) ? {} : { startsBefore }) }, other));
        }
      }
      if (lost && had.has(lost.id) && !has.has(lost.id) && !told.has(lost.id)) { told.add(lost.id); out.push(playerFact(d, when, 'lost_job', lost, true, { ...common, ...(p ? { to: fullName(p) } : {}) }, { ...(p ? { with: [p.id] } : {}), tail: c.slot })); }
    }
  }
  out.push(...hurtFacts(d, after.injuries.filter((x) => x.wk === wk && x.y === after.year), when, starters));
  const outNow = new Set(outOf(after.injuries)), outWas = new Set(outOf(before.injuries)), playing = wk < after.schedule.weeks;
  for (const id of mine) {
    const p = f.players[id], inj = [...after.injuries].reverse().find((x) => x.id === id);
    if (!p || !inj || !playing || !outWas.has(id) || outNow.has(id)) continue;
    const next = startersIn(d, { ...depth, out: [...depth.out.slice(0, wk), [...outNow]] }, wk + 1).has(id), missed = inj.missed - (inj.prior ?? 0);
    if (next || missed >= cfg.injuryWeeks) out.push(playerFact(d, when, 'return', p, next, { what: inj.kind, missed, ...(next ? { starts: true } : {}) }, { share: missed >= cfg.injuryWeeks ? 1 : cfg.ordinary }));
  }

  out.push(...soFarFacts(d, i, when, starters, mine));

  // The men kept or signed that spring, looked at again.
  if (cfg.checkIns.some((x) => Math.round(x * after.schedule.weeks) === wk)) for (const id of mine) {
    const p = f.players[id], r = p && root(d, p);
    if (!p || kicks(p) || !r || !p.contract || p.contract.startYear !== after.year || r.joined === undefined || (r.joined === after.year && r.how !== 'signed' && r.how !== 'traded')) continue;
    let n = 0;
    for (let w = 1; w <= wk; w++) if (startersIn(d, depth, w).has(id) && w !== byeOf(after, team, w)) n++;
    const gp = after.players[id]?.gp ?? 0;
    if (gp) out.push(playerFact(d, when, 'check_in', p, starters.has(id), { stayed: r.joined !== after.year, apy: apyOf(p.contract), years: contractYears(p.contract), games: gp, starts: Math.min(n, gp), ...statData(cfg, p, lineOf(after.players[id])), ...recordData(after.records[team]) }));
  }
  return inOrder(out);
}

/** What a season has come to so far: a man past all of his last one, a man who stopped (or started) getting the ball, a team in two halves. */
function soFarFacts(d: Desk, i: WeekInput, when: When, starters: ReadonlyMap<PlayerId, unknown>, mine: readonly PlayerId[]): Fact[] {
  const { before, after, earlier } = i, { usage: u, split: sp, passedBy } = d.cfg, out: Fact[] = [], f = d.w.franchise;
  for (const id of mine) {
    const p = f.players[id], now = after.players[id], then = before.players[id];
    if (!p || !now || !played(id, before, after)) continue;
    const st = d.cfg.statsOf[p.position][0], last = st && d.past.find((x) => x.kind === 'player_season' && x.when.year === when.year - 1 && x.players[0] === id);
    if (st && last && Number(last.data['starts']) * 2 > Number(last.data['of']) && when.week <= passedBy * after.schedule.weeks) {
      const all = Number(last.data['n']), n = now.line[st] ?? 0;
      if (all >= (d.cfg.passedLeast[st] ?? Infinity) && n > all && (then?.line[st] ?? 0) <= all) out.push(playerFact(d, when, 'passed_last', p, starters.has(id), { st, n, last: all, games: now.gp, lastGames: Number(last.data['games']) }));
    }
    const k = u.stat[p.position], old = earlier?.players[id];
    if (!k || !old || !starters.has(id) || now.gp - old.gp < u.least || old.gp < u.least) continue;
    const y = u.yards[k]!, was = (old.line[k] ?? 0) / old.gp, is = ((now.line[k] ?? 0) - (old.line[k] ?? 0)) / (now.gp - old.gp), more = is > was;
    if (Math.max(was, is) < u.floor[k]! || Math.min(was, is) * u.times > Math.max(was, is)) continue;
    if (d.past.some((x) => x.kind === 'usage' && x.players[0] === id && x.when.year === when.year && x.data['more'] === more)) continue;
    out.push(playerFact(d, when, 'usage', p, true, { st: k, more, games: now.gp - old.gp, n: (now.line[k] ?? 0) - (old.line[k] ?? 0), before: old.gp, nBefore: old.line[k] ?? 0, yards: (now.line[y] ?? 0) - (old.line[y] ?? 0), yardsBefore: old.line[y] ?? 0, yst: y }));
  }
  // At the end of the regular season: the point that cuts it into the two most different halves, if they are.
  if (when.week >= after.schedule.weeks) {
    const rs = resultsOf(after, d.team), tally = (xs: readonly string[]): [number, number, number] => [xs.filter((x) => x === 'W').length, xs.filter((x) => x === 'L').length, xs.filter((x) => x === 'T').length];
    const share = (x: readonly number[]): number => (x[0]! + x[2]! / 2) / Math.max(1, x[0]! + x[1]! + x[2]!);
    let best: { by: number; a: [number, number, number]; b: [number, number, number] } | null = null;
    for (let n = sp.least; n <= rs.length - sp.least; n++) { const a = tally(rs.slice(0, n)), b = tally(rs.slice(n)), by = Math.abs(share(a) - share(b)); if (by >= sp.gap && (!best || by > best.by)) best = { by, a, b }; }
    if (best) out.push(teamFact(d, when, 'split', { w1: best.a[0], l1: best.a[1], t1: best.a[2], w2: best.b[0], l2: best.b[1], t2: best.b[2], better: share(best.b) > share(best.a) }));
  }
  return out;
}

/** Moves the person made between two weeks: in, by a trade or off the street; out, only a man who mattered. */
function midseasonMoves(d: Desk, was: FranchiseState, when: When, starters: ReadonlyMap<PlayerId, unknown>): Fact[] {
  const out: Fact[] = [], f = d.w.franchise, a = new Set(teamIds(was, d.team)), b = new Set(teamIds(f, d.team));
  const teamOf = (s: FranchiseState, id: PlayerId): TeamId | undefined => Object.keys(s.rosters).find((t) => teamIds(s, t).includes(id));
  for (const id of b) {
    const p = f.players[id];
    if (!p || a.has(id)) continue;
    const from = teamOf(was, id), how: Root = { how: from ? 'traded' : 'signed', joined: when.year };
    d.roots.set(id, how);
    out.push(playerFact(d, when, from ? 'traded_for' : 'signed', p, starters.has(id), { starts: starters.has(id), ...(from ? { from, fromName: d.city(from) } : {}), ...(p.contract ? { apy: apyOf(p.contract), years: contractYears(p.contract) } : {}) }));
  }
  for (const id of a) {
    const p = f.players[id] ?? was.players[id];
    if (!p || b.has(id) || !(d.watch.has(id) || d.followed.has(id) || d.cfg.starts.some((x) => was.depthCharts[d.team]?.slots[x]?.[0] === id))) continue;
    const to = teamOf(f, id);
    out.push(playerFact(d, when, 'left', p, true, { way: to ? 'traded' : 'released', ...(to ? { to, toName: d.city(to) } : {}) }));
  }
  return out;
}

/** The week itself when the team has it off, else 0. */
const byeOf = (s: LeagueSeason, team: TeamId, w: number): number => (s.schedule.byes[team]?.includes(w) ? w : 0);

/** A kicker's or punter's games are left out: a league from before kicks were counted has only some of them, and he would never be told what he wasn't before. */
const kicks = (p: Player): boolean => p.position === 'K' || p.position === 'P';

/** The stats his position is told by, only the ones he has. */
function statData(cfg: FactsConfig, p: Player, l: StatLine): Data {
  const out: Data = {};
  for (const k of cfg.statsOf[p.position]) if (l[k]) out[k] = l[k]!;
  return out;
}

function hurtFacts(d: Desk, list: readonly SeasonInjury[], when: When, starters: ReadonlyMap<PlayerId, unknown>): Fact[] {
  const out: Fact[] = [];
  for (const x of list) {
    const p = d.w.franchise.players[x.id], starts = starters.has(x.id);
    if (!p || x.team !== d.team || x.carried || !isOut({ left: x.weeks }) || (!starts && x.weeks < d.cfg.injuryWeeks)) continue;
    out.push(playerFact(d, when, 'injury', p, starts, { what: x.kind, seasonEnding: x.tier === 'season', ...(x.tier === 'season' ? {} : { weeks: x.weeks }), vs: x.vs, vsName: d.city(x.vs) }));
  }
  return out;
}

// --- the playoffs and the year -------------------------------------------------------------------------------------------

export interface PlayoffInput {
  world: FactsWorld;
  team: TeamId;
  season: LeagueSeason;
  game: PlayoffGame;
  /** The game's box score (`GameResult.box`): the season doesn't keep one. */
  box: GameBox;
  past?: readonly Fact[];
  watch?: readonly PlayerId[];
}

/** One playoff game of the team's; nothing for a game it wasn't in. */
export function playoffFacts(i: PlayoffInput, cfg: FactsConfig = DEFAULT_FACTS_CONFIG): Fact[] {
  const { game: g, team, season: s } = i;
  if (g.home !== team && g.away !== team) return [];
  const d = deskOf(i.world, team, i.past ?? [], cfg, i.watch, resultsOf(s, team).length), when: When = { year: s.year, week: PLAYOFF_WEEK + g.round }, home = g.home === team, vs = home ? g.away : g.home;
  const us = g.score[home ? 0 : 1], them = g.score[home ? 1 : 0], final = g.round === s.rounds, starters = startersIn(d, depthOf(i.world, s), s.schedule.weeks);
  const out = [teamFact(d, when, 'game', { vs, vsName: d.city(vs), us, them, won: g.winner === team, tie: false, home, ot: g.ot, ...recordData(s.records[team]), vw: s.records[vs]?.w ?? 0, vl: s.records[vs]?.l ?? 0, vt: s.records[vs]?.t ?? 0, division: false, round: g.round, rounds: s.rounds, final }, 0.3)];
  if (final && g.winner === team) out.push({ ...teamFact(d, when, 'champion', { vs, vsName: d.city(vs), us, them, titles: 1 + i.world.history.filter((h) => h.champion === team).length }), players: [...starters.keys()] });
  const lines = i.box.lines;
  out.push(...gameDeeds(d, when, vs, teamIds(i.world.franchise, team), (id) => lines[id] ?? {}, Object.keys(lines), starters, s, true));
  out.push(...hurtFacts(d, s.injuries.filter((x) => x.y === s.year && x.wk === s.schedule.weeks + g.round), when, starters));
  return inOrder(out);
}

export interface SeasonInput {
  world: FactsWorld;
  team: TeamId;
  /** The finished season (its champion crowned). */
  season: LeagueSeason;
  past?: readonly Fact[];
  watch?: readonly PlayerId[];
}

/** Where `n` of a stat puts a man in the league this season, 1 the most. */
const rankIn = (s: LeagueSeason, st: StatKey, n: number): number => 1 + Object.values(s.players).filter((x) => (x.line[st] ?? 0) > n).length;

/** How long it had been before this season, from the league's own history: the last year in the playoffs and the last title, and how many seasons the league has played. */
function waitData(d: Desk, year: number): Data {
  const had = d.w.history.filter((h) => h.year < year), reached = had.filter((h) => h.playoffs.some((g) => g.h === d.team || g.a === d.team)).pop(), won = had.filter((h) => h.champion === d.team).pop();
  return { before: had.length, ...(reached ? { lastPlayoffs: reached.year } : {}), ...(won ? { lastTitle: won.year } : {}) };
}

/** The year looked back on: how the team did, and each man's season. Dated to the final, the league's last game. */
export function seasonFacts(i: SeasonInput, cfg: FactsConfig = DEFAULT_FACTS_CONFIG): Fact[] {
  const { season: s, team } = i, d = deskOf(i.world, team, i.past ?? [], cfg, i.watch), when: When = { year: s.year, week: PLAYOFF_WEEK + s.rounds }, r = s.records[team];
  if (!r) return [];
  const out: Fact[] = [], f = i.world.franchise, seed = (s.seeds ?? []).map((x) => x.indexOf(team) + 1).find((x) => x > 0) ?? 0;
  const lost = s.playoffs.find((g) => (g.home === team || g.away === team) && g.winner !== team), prev = i.world.history.find((h) => h.year === s.year - 1)?.records[team];
  const wins = i.world.history.map((h) => h.records[team]?.[0]).filter((x): x is number => x !== undefined);
  out.push(teamFact(d, when, 'season', {
    ...recordData(r), pf: r.pf, pa: r.pa, place: placeOf(d, s), playoffs: seed > 0, champion: s.champion === team, ...waitData(d, s.year),
    ...(seed ? { seed } : {}), ...(lost ? { lostRound: lost.round, rounds: s.rounds } : {}), ...(prev ? { pw: prev[0], pl: prev[1], pt: prev[2] } : {}),
    // Against every season the league has played: how many, and whether none was better or worse.
    ...(wins.length ? { best: wins.every((x) => x < r.w), worst: wins.every((x) => x > r.w) } : {}),
  }));
  const depth = depthOf(i.world, s), starts = new Map<PlayerId, number>(), weeks = s.schedule.weeks;
  for (let w = 1; w <= weeks; w++) if (!byeOf(s, team, w)) for (const id of startersIn(d, depth, w).keys()) starts.set(id, (starts.get(id) ?? 0) + 1);
  const games = r.w + r.l + r.t;
  for (const id of teamIds(f, team)) {
    const p = f.players[id], ps = s.players[id], n = starts.get(id) ?? 0;
    // Every man on the roster gets his line, played or not: a story over years needs the years he waited too.
    if (!p || (ps && ps.team !== team)) continue;
    const line = lineOf(ps), gp = ps?.gp ?? 0, main = cfg.statsOf[p.position][0], v = main ? line[main] ?? 0 : 0;
    const rank = main && v ? rankIn(s, main, v) : 0;
    const last = [...d.past].reverse().find((x) => x.kind === 'player_season' && x.players[0] === id && x.when.year === s.year - 1);
    const c = i.world.careers[id], known = careerKnown(i.world, p);
    out.push(playerFact(d, when, 'player_season', p, n * 2 > games, {
      ...(kicks(p) ? { starts: n } : { games: gp, starts: Math.min(n, gp) }), of: games, ...(main ? { st: main, n: v } : {}), ...(rank && rank <= cfg.seasonRank ? { rank } : {}),
      ...(main && last && typeof last.data['n'] === 'number' ? { prev: last.data['n'] } : {}), ...statData(cfg, p, line),
      ...(known && !kicks(p) ? { careerGames: (c?.gp ?? 0) + gp } : {}), deal: p.contract ? p.contract.startYear : 0,
    }, { share: !n || (!gp && !kicks(p)) ? cfg.practice : main ? 1 : cfg.ordinary }));
  }
  // The men who left last spring, and any the writer still has something open on: one line on the year they had elsewhere.
  const leftUs = d.past.filter((x) => x.kind === 'left' && x.when.year === s.year).map((x) => x.players[0]!), here = new Set(teamIds(f, team));
  for (const id of new Set([...leftUs, ...d.watch])) {
    if (here.has(id)) continue;
    const p = f.players[id], ps = s.players[id], known = [...d.past].reverse().find((x) => x.players[0] === id);
    if (!p && !known) continue;
    const who: Data = p ? { name: fullName(p), pos: p.position as string, age: ageOf(p, s.year) } : { name: String(known!.data['name']), pos: String(known!.data['pos']) };
    const on = p ? Object.keys(f.rosters).find((t) => teamIds(f, t).includes(id)) : undefined, line = lineOf(ps), main = p ? cfg.statsOf[p.position][0] : undefined;
    const n = main ? line[main] ?? 0 : 0, rank = main && n ? rankIn(s, main, n) : 0;
    out.push({ id: idOf(d, when, 'elsewhere', id), when, kind: 'elsewhere', team, players: [id], weight: round2((cfg.base['elsewhere'] ?? 0) + (rank && rank <= cfg.regretRank ? cfg.regret : 0)),
      data: { ...who, ...(on ? { with: on, withName: d.city(on) } : { none: true }), ...(p && kicks(p) ? {} : { games: ps?.gp ?? 0 }), ...(main ? { st: main, n } : {}), ...(rank && rank <= cfg.seasonRank ? { rank } : {}), ...(p ? statData(cfg, p, line) : {}) } });
  }
  return inOrder(out);
}

// --- the offseason -------------------------------------------------------------------------------------------------------

export interface OffseasonInput {
  /** The world the season was played from, and the one its offseason left (`afterSeason`). */
  before: FactsWorld;
  season: LeagueSeason;
  after: FactsWorld;
  team: TeamId;
  past?: readonly Fact[];
  watch?: readonly PlayerId[];
}

/** Between seasons: dated week 0 of the year to come. */
export function offseasonFacts(i: OffseasonInput, cfg: FactsConfig = DEFAULT_FACTS_CONFIG): Fact[] {
  const { team, after, before, season: s } = i, year = after.franchise.clock.year, when: When = { year, week: 0 }, past = i.past ?? [];
  const d = deskOf(after, team, past, cfg, i.watch), was = deskOf(before, team, past, cfg, i.watch), cared = (id: PlayerId): boolean => was.followed.has(id) || was.watch.has(id), out: Fact[] = [];
  const moves = after.ledger ? transactionsOf(after.ledger, year).filter((m) => m.week === 0) : [];
  const rosterWas = teamIds(before.franchise, team), rosterNow = new Set(teamIds(after.franchise, team));
  const open = startersIn(d, { year, charts: openingCharts(after.franchise), out: [] }, 1);
  const lastDepth = depthOf(before, s), starts = new Map<PlayerId, number>();
  for (let w = 1; w <= s.schedule.weeks; w++) if (!byeOf(s, team, w)) for (const id of startersIn(was, lastDepth, w).keys()) starts.set(id, (starts.get(id) ?? 0) + 1);
  const r = s.records[team], games = r ? r.w + r.l + r.t : 0, started = (id: PlayerId): boolean => (starts.get(id) ?? 0) * 2 > games;
  // His job was his at the end, hurt or not: a starter back from an injury hasn't won anything.
  const ended = startersIn(was, { ...lastDepth, out: [] }, s.schedule.weeks + 1);

  // Who is here now, by his last move onto the team this spring.
  for (const id of rosterNow) {
    const p = after.franchise.players[id];
    if (!p) continue;
    const m = moves.filter((x) => x.player === id && x.team === team).pop(), first = open.has(id);
    // A backup is less of a story than a starter, a practice squad man hardly one; both are kept, so how he came is known if he becomes one.
    const share = first || started(id) ? 1 : after.franchise.rosters[team]!.active.includes(id) ? cfg.backup : cfg.practice, deal: Data = m?.apy ? { apy: m.apy, years: m.years ?? 1 } : {};
    if (m?.kind === 'draft') {
      out.push(playerFact(d, when, 'drafted', p, first, { origin: p.origin, starts: first, active: share !== cfg.practice }));
    } else if (m?.kind === 'resign') out.push(playerFact(d, when, 'kept', p, first || started(id), { ...deal, starts: first, started: starts.get(id) ?? 0, of: games }, { share }));
    else if (m?.kind === 'sign' && !rosterWas.includes(id)) {
      const from = before.careers[id]?.teams.slice(-1)[0] ?? s.players[id]?.team, lastTeam = s.players[id]?.team ?? from;
      out.push(playerFact(d, when, 'signed', p, first, { ...deal, starts: first, rookie: p.experience === 0, undrafted: !p.draft, ...(lastTeam && lastTeam !== team ? { from: lastTeam, fromName: d.city(lastTeam) } : lastTeam === team ? { back: true } : {}) }, { share }));
    } else if (m?.kind === 'trade' && m.from && !rosterWas.includes(id)) out.push(playerFact(d, when, 'traded_for', p, first, { from: m.from, fromName: d.city(m.from), starts: first }, { share }));
    // Still here: a job won over the summer, a mark of years, the last year of a deal, a leap or a slide.
    if (rosterWas.includes(id)) {
      const old = before.franchise.players[id], rt = root(d, p), slot = open.get(id);
      if (slot && !started(id) && !ended.has(id)) {
        const lastMan = [...startersIn(was, lastDepth, s.schedule.weeks)].find(([, x]) => x === slot)?.[0], q = lastMan && lastMan !== id ? before.franchise.players[lastMan] : undefined;
        out.push(playerFact(d, when, 'won_job', p, true, { slot, summer: true, ...(q ? { from: fullName(q), gone: !rosterNow.has(q.id) } : {}) }, { ...(q ? { with: [q.id] } : {}), tail: slot }));
      }
      if (!slot && started(id)) {
        const at = [...startersIn(was, lastDepth, s.schedule.weeks)].find(([x]) => x === id)?.[1], q = at ? after.franchise.players[[...open].find(([, x]) => x === at)?.[0] ?? ''] : undefined;
        out.push(playerFact(d, when, 'lost_job', p, true, { summer: true, ...(at ? { slot: at } : {}), ...(q ? { to: fullName(q) } : {}) }, { ...(q ? { with: [q.id] } : {}) }));
      }
      if (rt.joined !== undefined && cfg.tenureMarks.includes(year - rt.joined) && (slot || started(id))) out.push(playerFact(d, when, 'tenure', p, !!slot, { starts: !!slot }));
      if (p.contract && lastYearOf(p.contract) === year && slot) out.push(playerFact(d, when, 'contract_year', p, true, { apy: apyOf(p.contract) }));
      const a = old ? Math.round(overall(old)) : 0, b = Math.round(overall(p));
      if (old && old.position === p.position && Math.abs(b - a) >= cfg.growth && (slot || started(id))) out.push(playerFact(d, when, 'growth', p, !!slot, { was: a, now: b, up: b > a }));
    }
  }
  // Who isn't.
  for (const id of rosterWas) {
    if (rosterNow.has(id)) continue;
    const p = before.franchise.players[id];
    if (!p) continue;
    const career = addLines(before.careers[id]?.line ?? {}, lineOf(s.players[id])), gone = after.franchise.players[id];
    const total = { ...(kicks(p) ? {} : { games: (before.careers[id]?.gp ?? 0) + (s.players[id]?.gp ?? 0) }), all: careerKnown(before, p), ...statData(cfg, p, career) };
    const m = moves.filter((x) => x.player === id && x.from === team).pop();
    // Dated to the season he won't play: the seasons he gave the team are the ones up to it.
    const here = root(was, p).joined;
    if (!gone) { if (starts.get(id) || cared(id) || (here ?? year) <= s.year - 2) out.push(playerFact(was, when, 'retired', p, started(id), { ...total, started: starts.get(id) ?? 0, ...(here !== undefined ? { titles: before.history.filter((h) => h.champion === team && here <= h.year).length + (s.champion === team ? 1 : 0) } : {}) }, { share: started(id) || (here !== undefined && year - here >= cfg.longHere) ? 1 : cfg.backup })); continue; }
    if (!started(id) && !cared(id)) continue;
    const to = [...Object.values(after.franchise.rosters)].find((x) => x.active.includes(id) || x.practice.includes(id) || x.reserve.includes(id))?.teamId;
    out.push(playerFact(was, when, 'left', p, true, { way: m?.kind === 'trade' ? 'traded' : m?.kind === 'expire' ? 'expired' : 'released', ...(to ? { to, toName: d.city(to) } : {}), ...total }));
  }
  return inOrder(out);
}

/** A played year, as the facts read it: the world it began with, the season before kickoff and after each week, the playoff games, the world its offseason left. */
export interface PlayedYearFacts {
  start: FactsWorld;
  /** The season as it stood at kickoff, after each week, and (last) finished. */
  weeks: readonly LeagueSeason[];
  /** The box of every playoff game the team was in. */
  playoffs: readonly { round: number; home: TeamId; away: TeamId; box: GameBox }[];
  end: FactsWorld;
  /** The settings it was played with, when they aren't the league's usual ones. */
  league?: LeagueSimConfig;
}

const earlierIn = (weeks: readonly LeagueSeason[], i: number, back: number): Pick<WeekInput, 'earlier'> => { const e = weeks[i - back]; return e && e.week > 0 ? { earlier: e } : {}; };

/** A whole year's facts for one team, in the order they happened: each call above, handed what came before. */
export function yearFacts(y: PlayedYearFacts, team: TeamId, past: readonly Fact[] = [], cfg: FactsConfig = DEFAULT_FACTS_CONFIG, watch: readonly PlayerId[] = []): Fact[] {
  const season = y.weeks[y.weeks.length - 1]!, out: Fact[] = [], all = (): Fact[] => [...past, ...out];
  for (let i = 1; i < y.weeks.length; i++) if (y.weeks[i]!.week > y.weeks[i - 1]!.week) out.push(...weekFacts({ world: y.start, team, before: y.weeks[i - 1]!, after: y.weeks[i]!, past: all(), watch, ...(earlierIn(y.weeks, i, cfg.usage.games)), ...(y.league ? { league: y.league } : {}) }, cfg));
  for (const game of season.playoffs) {
    const g = y.playoffs.find((x) => x.round === game.round && x.home === game.home && x.away === game.away);
    if (g) out.push(...playoffFacts({ world: y.start, team, season, game, box: g.box, past: all(), watch }, cfg));
  }
  out.push(...seasonFacts({ world: y.start, team, season, past: all(), watch }, cfg));
  out.push(...offseasonFacts({ before: y.start, season, after: y.end, team, past: all(), watch }, cfg));
  return inOrder(out);
}
