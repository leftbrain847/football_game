/**
 * The writer at his desk: what happens to his book as a league year is played. The same three moments whoever plays
 * the games (simmed here or in workers, watched, or played by the person), since every host folds a week in with
 * `weekStep` and ends a year with `afterSeason` (../world.ts):
 *
 * - `deskWeek` after each regular-season week, with the season before it and after it;
 * - `deskGame` after each playoff game: only its box score is kept, for the year's end or a page that asks now;
 * - `deskYear` after the offseason: the playoffs, the year looked back on, the summer; the year goes into the book.
 *
 * What is written is up to the parts (`WriterParts`: facts, stories, opinions, words), handed in so each can be built
 * and tested alone. Nothing here changes a game, a player or a choice, and with the switch off none of it runs. Pure.
 */
import type { GameBox } from '../../franchise/career/stats';
import type { Moment } from '../../franchise/career/record';
import type { FranchiseState, TeamId } from '../../franchise/types';
import type { LeagueSeason, PlayoffGame } from '../season';
import type { LeagueWorld } from '../world';
import { addToYear, bookOf, DEFAULT_MEMORY_CONFIG, emptyYear, factsOf, openYear, putYear, trimBook, withBook, type LastSeen, type WriterBook, type WriterDesk, type WriterMind, type WriterYear } from './store';
import type { Column, Fact } from './types';

/** What every moment comes with: the league, the team, everything kept so far, and the parts' own memory. */
export interface Setting { world: LeagueWorld; team: TeamId; past: readonly Fact[]; mind: WriterMind }
/** The team's men's season totals after an earlier week. */
export type Mark = NonNullable<WriterDesk['marks']>[number];
/** What the parts made of it. `mind` absent: as it was. */
export interface Written { facts: readonly Fact[]; mind?: WriterMind; column?: Column | null }

/** The parts of the writer, joined. */
export interface WriterParts {
  /** A regular-season week. `was`: the franchise the week before was played with, when the person has changed the roster since. `marks`: earlier weeks' totals, newest last. */
  week(x: Setting & { before: LeagueSeason; after: LeagueSeason; marks: readonly Mark[]; was?: FranchiseState }): Written;
  /** One playoff game of the team's. */
  playoff(x: Setting & { season: LeagueSeason; game: PlayoffGame; box: GameBox }): Written;
  /** The year looked back on, once a champion is crowned. */
  season(x: Setting & { season: LeagueSeason }): Written;
  /** The offseason that followed: `world` is the league after it, `before` the one the season was played in. Its facts are the coming year's. */
  offseason(x: Setting & { before: LeagueWorld; season: LeagueSeason }): Written;
  /** Facts the parts' memory still points at: kept however old. */
  needs(mind: WriterMind): ReadonlySet<string>;
}

const NOTHING: Written = { facts: [] };
/** No part in place: the desk keeps its years, empty. */
export const NO_PARTS: WriterParts = { week: () => NOTHING, playoff: () => NOTHING, season: () => NOTHING, offseason: () => NOTHING, needs: () => new Set() };

const all = (r: FranchiseState['rosters'][string] | undefined): string[] => (r ? [...r.active, ...r.practice, ...r.reserve] : []);

/** The team as it is, for the next week to be held against. */
function seenNow(f: FranchiseState, team: TeamId): LastSeen {
  return { men: all(f.rosters[team]), slots: f.depthCharts[team]?.slots ?? {} };
}

/**
 * The franchise as the writer last saw it, when the person has changed who is on the team since; else undefined.
 * Only what a trade needs is put back: the team's own men and chart, and each man who came on the team he came from
 * (the trade is on his own record; a man with none came off the street).
 */
export function franchiseWas(f: FranchiseState, team: TeamId, seen: LastSeen | undefined): FranchiseState | undefined {
  if (!seen) return undefined;
  const now = all(f.rosters[team]), had = new Set(seen.men), has = new Set(now), came = now.filter((id) => !had.has(id));
  if (!came.length && seen.men.every((id) => has.has(id))) return undefined;
  const rosters = Object.fromEntries(Object.entries(f.rosters).map(([t, r]) => {
    const mine = (id: string): boolean => t === team || !had.has(id);
    return [t, { ...r, active: r.active.filter(mine), practice: r.practice.filter(mine), reserve: r.reserve.filter(mine) }];
  }));
  rosters[team] = { teamId: team, active: [...seen.men], practice: [], reserve: [] };
  for (const id of came) {
    const from = tradedFrom(f, id, team), r = from !== null ? rosters[from] : undefined;
    if (r) rosters[from!] = { ...r, active: [...r.active, id] };
  }
  const chart = f.depthCharts[team];
  return { ...f, rosters, ...(chart ? { depthCharts: { ...f.depthCharts, [team]: { ...chart, slots: { ...chart.slots, ...seen.slots } } } } : {}) };
}

/** The team he was last traded to `team` from this year, by his own record. */
function tradedFrom(f: FranchiseState, id: string, team: TeamId): TeamId | null {
  const c = f.extra?.['career'] as { players?: Record<string, { m?: Moment[] }> } | undefined;
  const m = [...(c?.players?.[id]?.m ?? [])].reverse().find((x) => x.k === 'traded' && x.y === f.clock.year);
  return m?.k === 'traded' && m.to === team ? m.from : null;
}

const settingOf = (world: LeagueWorld, book: WriterBook, d: WriterDesk): Setting => ({ world, team: d.team, past: factsOf(book, d), mind: d.mind });

/** What was written, put on the desk. */
const put = (d: WriterDesk, w: Written): WriterDesk => ({ ...d, year: addToYear(d.year, w.facts, w.column ?? null), mind: w.mind ?? d.mind });

/** The desk as the season has it, or as the book leaves it for a season he has not written about yet. Null: no writer. */
function deskOf(world: LeagueWorld, book: WriterBook | null, s: LeagueSeason): WriterDesk | null {
  if (!book) return null;
  return s.writer?.team === book.team ? s.writer : { team: book.team, year: openYear(book, s.year), mind: book.mind, seen: book.seen ?? seenNow(world.franchise, book.team) };
}

/**
 * The league never stops for the writer: he only reports, so when he can't (a damaged book, a fault in him) his page
 * goes without and the season goes on exactly as it would with him off. The fault is said in the console, not hidden.
 */
export function orWithout<T>(without: T, work: () => T): T {
  try { return work(); } catch (e) { console.warn('The writer could not write; the league goes on without his page', e); return without; }
}

/**
 * The world after a year he could not write up: his book as it was, but for who he last saw on the team, a year old
 * by now. Without it he looks again at the next week's roster, and doesn't call men new who came over the summer.
 */
export function lostYear(after: LeagueWorld): LeagueWorld {
  const book = bookOf(after.franchise);
  if (!book?.seen) return after;
  const { seen: _old, ...rest } = book;
  return { ...after, franchise: withBook(after.franchise, rest) };
}

/** The season with its last week written up (`after`, the week's games in); unchanged when no writer covers a team. */
export function deskWeek(world: LeagueWorld, before: LeagueSeason, after: LeagueSeason, parts: WriterParts): LeagueSeason {
  const book = bookOf(world.franchise), d = deskOf(world, book, before);
  if (!book || !d) return after;
  const was = franchiseWas(world.franchise, d.team, d.seen);
  const seen = seenNow(world.franchise, d.team), marks = d.marks ?? [];
  const next = put(d, parts.week({ ...settingOf(world, book, d), before, after, marks, ...(was ? { was } : {}) }));
  const mark: Mark = { week: after.week, players: Object.fromEntries(seen.men.flatMap((id) => { const p = after.players[id]; return p ? [[id, p]] : []; })) };
  return { ...after, writer: { ...next, seen, marks: [...marks, mark].slice(-DEFAULT_MEMORY_CONFIG.marks) } };
}

/** The season with a playoff game's box score kept, when it was the team's. */
export function deskGame(s: LeagueSeason, g: PlayoffGame, box: GameBox): LeagueSeason {
  const d = s.writer;
  return d && (g.home === d.team || g.away === d.team) ? { ...s, writer: { ...d, boxes: [...(d.boxes ?? []), { round: g.round, box }] } } : s;
}

/** The desk with the team's playoff games so far written up (`season.playoffs` against the boxes kept). */
export function deskPlayoffs(world: LeagueWorld, book: WriterBook, d: WriterDesk, season: LeagueSeason, parts: WriterParts): WriterDesk {
  let cur = d;
  for (const { round, box } of d.boxes ?? []) {
    const game = season.playoffs.find((g) => g.round === round && (g.home === d.team || g.away === d.team));
    if (game) cur = put(cur, parts.playoff({ ...settingOf(world, book, cur), season, game, box }));
  }
  return cur;
}

/** The desk with the whole year on it: the playoffs, then the year looked back on, once a champion is crowned. */
export function deskSeason(world: LeagueWorld, book: WriterBook, d: WriterDesk, season: LeagueSeason, parts: WriterParts): WriterDesk {
  const end = deskPlayoffs(world, book, d, season, parts);
  return season.champion === null ? end : put(end, parts.season({ ...settingOf(world, book, end), season }));
}

/** The world after a year (`after`, its offseason done) with the year in the writer's book and the next one open. */
export function deskYear(before: LeagueWorld, season: LeagueSeason, after: LeagueWorld, parts: WriterParts): LeagueWorld {
  const book = bookOf(after.franchise), d0 = deskOf(before, bookOf(before.franchise), season);
  if (!book || !d0 || book.team !== d0.team) return after;
  const d = deskSeason(before, book, d0, season, parts), closed = putYear(book, d.year), summer = parts.offseason({ world: after, before, season, team: d.team, past: factsOf(closed), mind: d.mind });
  const mind = summer.mind ?? d.mind, open: WriterYear = addToYear(emptyYear(after.franchise.clock.year, d.team), summer.facts, summer.column ?? null);
  const seen = seenNow(after.franchise, d.team);
  const next = trimBook({ ...putYear(closed, open), mind, seen }, after.franchise.clock.year, parts.needs(mind), new Set(seen.men));
  return { ...after, franchise: withBook(after.franchise, next) };
}
