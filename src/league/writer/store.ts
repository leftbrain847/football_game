/**
 * What the writer remembers, in the franchise save (`extra.writer`): each year's facts and what was printed, packed
 * (./pack.ts), and the working memory of the parts that follow stories, hold opinions and choose words. Only what can't
 * be worked out again: the league forgets a man's games within the week, who started and how a man came after three
 * seasons, and most people once they retire, so a fact is kept from the week it happens.
 *
 * The year in progress lives on the season (`LeagueSeason.writer`, `WriterDesk`), so a checkpoint, a resumed year and a
 * re-played one carry it without anyone's help. When the year ends it goes into the book (./desk.ts).
 *
 * Nothing here is read by a game, the sim or the offseason, and a save without it is simply a writer who starts today.
 */
import type { DepthSlot } from '../../franchise/depth';
import type { GameBox } from '../../franchise/career/stats';
import type { FranchiseState, PlayerId, TeamId } from '../../franchise/types';
import type { PlayerSeason } from '../season';
import { emptyFacts, packColumn, packFacts, trimFacts, unpackColumn, unpackFacts, type PackedColumn, type PackedFacts } from './pack';
import { DEFAULT_WRITER_CONFIG, type Column, type Fact, type WriterConfig } from './types';

/** Where a franchise keeps it. */
export const WRITER_KEY = 'writer';

export interface MemoryConfig {
  /** How many years old a year is when it is trimmed to what is still pointed at or weighs enough: first as the league's own ledger forgets it, then once most of its men have gone (3, 8). */
  trimAt: readonly number[];
  /** In a trimmed year a fact this heavy stays though nothing points at it (0.6). */
  keepWeight: number;
  /** In a trimmed year these stay whatever they weigh: later facts are worked out from them, and without them would say "never before" of something that was. */
  keepKinds: readonly string[];
  /** These stay as long as the man they are about is on the team. */
  keepWhileHere: readonly string[];
  /** These stay for good about a man who was ever named in print: the book adds his years up whenever it is opened. */
  keepInPrint: readonly string[];
  /** Weeks of the season's totals kept on the desk while it is played (4: as far back as a fact looks). */
  marks: number;
  /** The most a trimmed year may take in the save, in characters of JSON (the size test holds it) (30,000). */
  bytesPerYear: number;
}

export const DEFAULT_MEMORY_CONFIG: MemoryConfig = {
  trimAt: [3, 8],
  keepWeight: 0.6,
  keepKinds: ['game', 'season', 'playoffs', 'champion', 'drafted', 'first_start', 'old_team', 'retired'],
  keepWhileHere: ['signed', 'traded_for', 'kept', 'big_game', 'player_season'],
  keepInPrint: ['signed', 'traded_for', 'kept', 'player_season'],
  marks: 4,
  bytesPerYear: 30_000,
};

export interface WriterYear {
  facts: PackedFacts;
  columns: PackedColumn[];
  /** Simmed in one go with other years: the book gives it a shorter chapter. */
  short?: true;
}

/** The working memory of the writer's parts, by part (`stories`, `takes`, `press`): each its own plain JSON, read and written by nobody else. */
export type WriterMind = Readonly<Record<string, unknown>>;

/** The team as the writer last saw it, so a trade the person makes between two games is noticed. */
export interface LastSeen { men: PlayerId[]; slots: Partial<Record<DepthSlot, PlayerId[]>> }

export interface WriterBook {
  kind: 'writer';
  v: 1;
  /** The team he covers. */
  team: TeamId;
  /** Oldest first; the last is the year to come, open since the offseason before it. */
  years: WriterYear[];
  mind: WriterMind;
  seen?: LastSeen;
}

/** The year in progress on the writer's desk (`LeagueSeason.writer`). */
export interface WriterDesk {
  team: TeamId;
  year: WriterYear;
  mind: WriterMind;
  seen?: LastSeen;
  /** The team's men's season totals after each of the last few weeks, newest last: how a man is being used now is told against how he was. */
  marks?: { week: number; players: Record<PlayerId, PlayerSeason> }[];
  /** The team's playoff games so far, by round: the season keeps their scores only. */
  boxes?: { round: number; box: GameBox }[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Is the writer at work under this config? */
export const writerOn = (cfg: { writer?: WriterConfig }): boolean => (cfg.writer ?? DEFAULT_WRITER_CONFIG).enabled;

/** The franchise's book, or null: none yet, or one this version can't read (it is left alone, and nothing is added). */
export function bookOf(state: Pick<FranchiseState, 'extra'>): WriterBook | null {
  const b = state.extra?.[WRITER_KEY];
  return isObj(b) && b['kind'] === 'writer' && b['v'] === 1 && typeof b['team'] === 'string' && Array.isArray(b['years']) && isObj(b['mind']) ? (b as unknown as WriterBook) : null;
}

export const withBook = (state: FranchiseState, book: WriterBook): FranchiseState => ({ ...state, extra: { ...state.extra, [WRITER_KEY]: book } });

/**
 * The franchise with a writer covering the person's team, before its next year is simmed (the world a year is played in
 * doesn't know whose team is whose: the book does). The same franchise when the switch is off, when he has no team, or
 * when it is so already. A person who takes another team over gets a writer who starts fresh there; what was printed
 * about the old one stays.
 */
export function withWriter(state: FranchiseState, on = DEFAULT_WRITER_CONFIG.enabled): FranchiseState {
  const team = state.userTeamId, book = bookOf(state);
  if (!on || !team || book?.team === team || (!book && state.extra?.[WRITER_KEY] !== undefined)) return state;
  return withBook(state, { kind: 'writer', v: 1, team, years: (book?.years ?? []).filter((y) => y.facts.rows.length > 0), mind: {} });
}

export const emptyYear = (year: number, team: TeamId): WriterYear => ({ facts: emptyFacts(year, team), columns: [] });

/** The year open on the book for `year`, or a new one. */
export const openYear = (book: WriterBook, year: number): WriterYear => {
  const last = book.years[book.years.length - 1];
  return last && last.facts.year === year && last.facts.team === book.team ? last : emptyYear(year, book.team);
};

/** The year with these facts and this column added. */
export function addToYear(y: WriterYear, facts: readonly Fact[], column: Column | null = null): WriterYear {
  const f = packFacts(y.facts, facts);
  return { ...y, facts: f, columns: column ? [...y.columns, packColumn(column, f)] : y.columns };
}

/** The book with this year in place (its own, or as the newest). */
export const putYear = (book: WriterBook, y: WriterYear): WriterBook =>
  ({ ...book, years: [...book.years.filter((x) => x.facts.year !== y.facts.year || x.facts.team !== y.facts.team), y].sort((a, b) => a.facts.year - b.facts.year) });

/** The franchise with this year of its book marked as simmed in one go with others; the same franchise when there is no such year. */
export function withShortYear(state: FranchiseState, year: number): FranchiseState {
  const book = bookOf(state), y = book?.years.find((x) => x.facts.year === year && x.facts.team === book.team);
  return book && y && !y.short ? withBook(state, putYear(book, { ...y, short: true })) : state;
}

/** Every fact kept about the team he covers, oldest first. `desk`: the year in progress, in place of the book's open one. */
export function factsOf(book: WriterBook, desk?: WriterDesk): Fact[] {
  const years = desk ? putYear(book, desk.year).years : book.years;
  return years.filter((y) => y.facts.team === book.team).flatMap((y) => unpackFacts(y.facts));
}

/** Every column printed, oldest first, whichever team it was about. */
export const columnsOf = (book: WriterBook, desk?: WriterDesk): Column[] => (desk ? putYear(book, desk.year).years : book.years).flatMap(columnsOfYear);
export const columnsOfYear = (y: WriterYear): Column[] => y.columns.map((c) => unpackColumn(c, y.facts));

/**
 * The book with its older years trimmed: a fact stays when `needed` has it (a story's beat, what an opinion stands on),
 * when something printed points at it, when it weighs enough, or when later facts are worked out from its kind (for
 * some kinds only while the man is `here`, or because he was once named in print). Printed words are never touched. A year is trimmed only at the ages in
 * `trimAt`, so it stands still in between and a snapshot needn't store it again.
 */
export function trimBook(book: WriterBook, now: number, needed: ReadonlySet<string>, here: ReadonlySet<PlayerId>, cfg: MemoryConfig = DEFAULT_MEMORY_CONFIG): WriterBook {
  const old = (y: WriterYear): boolean => cfg.trimAt.includes(now - y.facts.year);
  if (!book.years.some(old)) return book;
  // A line may look back at any year, not only its own.
  const items = columnsOf(book).flatMap((c) => [c.headline, ...c.items]), cited = new Set(items.flatMap((i) => i.facts)), named = new Set(items.flatMap((i) => i.players));
  let any = false;
  const years = book.years.map((y) => {
    if (!old(y)) return y;
    const printed = columnsOfYear(y);
    const facts = trimFacts(y.facts, (f) => f.weight >= cfg.keepWeight || cfg.keepKinds.includes(f.kind) || (cfg.keepWhileHere.includes(f.kind) && here.has(f.players[0] ?? '')) || (cfg.keepInPrint.includes(f.kind) && named.has(f.players[0] ?? '')) || needed.has(f.id) || cited.has(f.id));
    if (facts === y.facts) return y;
    any = true;
    return { ...y, facts, columns: printed.map((c) => packColumn(c, facts)) };
  });
  return any ? { ...book, years } : book;
}
