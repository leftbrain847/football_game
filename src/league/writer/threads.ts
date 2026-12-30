/**
 * Stories followed over years (docs/decisions/the_writers_stories.md). One thread a man, for as long as he is on the
 * team: how he came, the years nobody noticed, and then each question his career puts to a reader (can he keep the
 * job, was it right to keep him, will he be the same after the injury) with the answer the seasons gave.
 *
 * `followStories` folds facts in, a moment at a time. Until the facts make a story a man is only noted (`Man`); when
 * they do, his thread opens with what was noted, so its first beat is how he came, years back. Few are opened, and
 * they stay open. Every week it also says which of them to speak of, and most weeks that is none.
 *
 * Pure: it reads facts and nothing else, never the league, and nothing here changes a game, a player or a choice.
 */
import type { PlayerId } from '../../franchise/types';
import type { Fact, Thread, When } from './types';

/** What a fact means to a story, whatever name it goes by. */
export type Part =
  /** How he came, and a new deal to stay. */
  | 'drafted' | 'joined' | 'kept'
  /** His first start; a job won or lost since (told once a season each). */
  | 'start' | 'job' | 'benched'
  /** His season, looked back on. */
  | 'season'
  | 'hurt' | 'back'
  /** Always worth keeping (a career mark), or only on a day that mattered (`StoryConfig.news`). */
  | 'mark' | 'day'
  /** Worth keeping only for a man already followed: how the year is going, the last year of his deal, a leap or a slide. */
  | 'look'
  | 'left' | 'retired'
  /** How a man did the year after he left. */
  | 'elsewhere'
  /** The team's: a title, whether it made the playoffs, and the year being over. */
  | 'title' | 'playoffs' | 'over';

/** The shapes a story takes. */
export type Shape = 'late_pick' | 'long_wait' | 'high_pick' | 'one_that_stayed' | 'big_signing' | 'comeback' | 'the_star' | 'the_constant' | 'last_years' | 'lost_the_job' | 'broke_out' | 'came_home' | 'the_line' | 'drought' | 'reign';

/** The questions a story leaves a reader with, and what each can turn out to be. */
export const ANSWERS = {
  can_he_keep_it: ['kept_it', 'lost_it'],
  will_it_ever_come: ['it_came'],
  will_he_get_it_back: ['got_it_back'],
  was_it_right: ['right', 'not_really', 'wrong'],
  will_he_be_back: ['came_back'],
  is_he_the_same: ['same', 'not_quite', 'lost_it'],
  can_he_do_it_again: ['did_it_again', 'one_year'],
  when_will_it_end: ['it_ended'],
  how_long: [],
  how_long_together: [],
  what_next: [],
} as const;
export type Question = keyof typeof ANSWERS;
/** `never`: he was gone before it was settled. `overtaken`: something bigger happened first. */
export type Answer = (typeof ANSWERS)[Question][number] | 'never' | 'overtaken';
/** How a thread closes. `faded`: he was no longer on the team, and nobody recorded him leaving. `ended`: a run of the team's that is over. `broken_up`: a group with too few of its men left. */
export type Ending = 'retired' | 'let_go' | 'walked' | 'traded' | 'left' | 'faded' | 'broken_up' | 'ended';

export interface Turn { when: When; kind: Shape; asks: Question; answer: { when: When; how: Answer; by: string[] } | null }

/** A thread with its turns, oldest first; `kind` and `asks` are the last turn's. */
export interface Story extends Thread {
  kind: Shape;
  asks: Question;
  /** Who it is about: one man, or the men of a group. */
  men: PlayerId[];
  turns: Turn[];
  /** When it was last given to the column. */
  said: When | null;
  /** How he did the year after he left has been told. */
  after?: boolean;
  /** Asked again since the last news of it: it isn't asked a second time until something happens. */
  asked: boolean;
  /** News of it the column had no room for yet. */
  owed: Mention | null;
}

/** Why a story is spoken of this week, most pressing first. */
export const WHYS = ['closed', 'opened', 'answered', 'turned', 'beat', 'back'] as const;
export type Why = (typeof WHYS)[number];
/**
 * Speak of this story now. `facts`: the new ones to stand on; the rest are its beats. What was answered: the turns whose `answer.when` is `since`.
 */
export interface Mention { story: string; why: Why; facts: string[]; since: When }

/** A season of his here. `share`: the share of the team's games he started, or, in a year he was hurt, of the games he could play. `won`: the title he started for. `played`: the share of its games he played in. `per`: his main number a game. */
interface SeasonNote { year: number; fact: string; share: number; played: number; games: number; rank: number | null; per: number | null; hurt: boolean; won: string | null }

/** What is noted of a man on the team whether or not he ever becomes a story. */
export interface Man {
  id: PlayerId;
  /** How he came; `here`: he was on the team when the league began, and nobody knows what came before. */
  came: { year: number; how: 'drafted' | 'undrafted' | 'joined' | 'here'; round: number | null } | null;
  pos: string | null;
  born: number | null;
  /** Fact ids worth telling, oldest first. */
  notes: string[];
  seasons: SeasonNote[];
  /** His last new deal with the team. */
  deal: { year: number; years: number; apy: number; per: number | null } | null;
  /** His last long injury, until it is settled. */
  hurt: { fact: string; when: When; before: SeasonNote | null } | null;
  /** The last season he missed time hurt. */
  out: number;
  /** The seasons a job won, a job lost and a career mark were last told: once a season each. */
  told: { job: number; benched: number; mark: number };
  /** By stat: his best day and his last career mark told. Only a better day, or twice the mark, is told again. */
  best: Record<string, number>;
  marks: Record<string, number>;
}

export interface StoryBook {
  v: 1;
  /** The last moment folded in. */
  at: When | null;
  men: Record<PlayerId, Man>;
  stories: Story[];
  /** The team's run of years in or out of the playoffs, by its facts. */
  team: { made: boolean | null; facts: string[] };
  /** What to speak of at `at`: usually nothing. */
  table: Mention[];
}

export interface StoryConfig {
  /** Fact kind → what it means here. A fact of any other kind is not part of a man's story. */
  reads: Readonly<Record<string, Part>>;
  /** Share of the team's games started that makes a season a starter's, and the share below which he didn't play. */
  starter: number;
  bench: number;
  /** Games enough to judge a year he was hurt by the ones he played. */
  fairGames: number;
  /** A pick from this round on is a late one. */
  lateRound: number;
  /** Seasons without the job that make a wait a long one. */
  waitSeasons: number;
  /** Seasons a first-round pick is given before anyone asks. */
  highPickSeasons: number;
  /** A new deal is a question from this age, by position (`default` for the rest). */
  keptAge: Readonly<Record<string, number>>;
  /** Thousands a season that make a deal a question at any age. */
  bigDeal: number;
  /** Where the league's starters at a position can be ranked: the place a paid man must reach in half his seasons for the deal to be right (the better half of 32). */
  paidRank: Readonly<Record<string, number>>;
  /** Seasons of a deal that settle whether it was right (sooner when the deal is shorter). */
  dealSeasons: number;
  /** Weeks out that make an injury a long one. */
  longInjury: number;
  /** What a man must still do a game, as a share of before the injury to be called the same, or of before the deal for it to be right. */
  sameShare: number;
  /** The numbers that measure a man's work well enough for that. Sacks and interceptions come and go by luck. */
  measures: readonly string[];
  /** A breakout: this many times the best he had done a game, among this many of the league's best at it, in at least this season of his. */
  breakout: { times: number; rank: number; season: number };
  /** Years in a row that make a story of the team itself: out of the playoffs, and in them. */
  drought: number;
  reign: number;
  /** One of the league's best at what he does: this rank or better in `times` of his last `of` seasons. */
  star: { rank: number; times: number; of: number };
  /** Starting seasons in a row that make a man a constant. */
  constantSeasons: number;
  /** His last years: this old, by position, and this many seasons here. */
  lastAge: Readonly<Record<string, number>>;
  lastSeasons: number;
  /** Groups followed as one: this many of the same men starting together this many seasons in a row, and not within `apart` years of the last one opened. */
  groups: readonly { kind: 'the_line'; positions: readonly string[]; men: number; seasons: number; apart: number }[];
  /** How strong a story is, 0 to about 1: `base` by shape, plus what is earned below. It opens at `bar` or over. */
  bar: number;
  base: Readonly<Record<Shape, number>>;
  perRound: number;
  perWait: number;
  /** Added to a breakout by an early pick or a man on real money. */
  hoped: number;
  /** Added for a season among the league's best at what he does: `[rank or better, points]`, best first. */
  byRank: readonly (readonly [number, number])[];
  byPosition: Readonly<Record<string, number>>;
  /** Stories live at once, and opened in a year. */
  maxOpen: number;
  newPerYear: number;
  /** Stories spoken of in one column. */
  perColumn: number;
  /** Weeks of quiet before a small beat is worth a line, and before an old story is brought back. */
  quiet: number;
  bringBack: number;
  /** A game this heavy (`Fact.weight`) goes into a story, and a fact this heavy is spoken of whenever it comes. */
  day: number;
  news: number;
  /** Weeks a story that found no room still counts as news. */
  owedWeeks: number;
}

export const DEFAULT_STORY_CONFIG: StoryConfig = {
  reads: {
    drafted: 'drafted', signed: 'joined', traded_for: 'joined', kept: 'kept', first_start: 'start', won_job: 'job', lost_job: 'benched',
    player_season: 'season', injury: 'hurt', return: 'back', milestone: 'mark', tenure: 'mark', first_touchdown: 'mark', big_game: 'day', old_team: 'day',
    check_in: 'look', contract_year: 'look', growth: 'look', left: 'left', retired: 'retired', champion: 'title', season: 'over', playoffs: 'playoffs', elsewhere: 'elsewhere',
    usage: 'look', passed_last: 'look', moved: 'look',
  },
  starter: 0.6,
  bench: 0.25,
  fairGames: 4,
  lateRound: 5,
  waitSeasons: 2,
  highPickSeasons: 3,
  keptAge: { default: 30, RB: 28, QB: 33, K: 38, P: 38 },
  bigDeal: 20000,
  paidRank: { QB: 16 },
  dealSeasons: 2,
  longInjury: 8,
  sameShare: 0.75,
  measures: ['py', 'ry', 'cy'],
  breakout: { times: 1.6, rank: 24, season: 3 },
  drought: 3,
  reign: 4,
  star: { rank: 12, times: 3, of: 4 },
  constantSeasons: 6,
  lastAge: { default: 33, RB: 30, QB: 36, K: 40, P: 40 },
  lastSeasons: 5,
  groups: [{ kind: 'the_line', positions: ['OT', 'OG', 'C'], men: 3, seasons: 5, apart: 6 }],
  bar: 0.6,
  base: { late_pick: 0.45, long_wait: 0.35, high_pick: 0.6, one_that_stayed: 0.45, big_signing: 0.6, comeback: 0.5, the_star: 0.75, the_constant: 0.45, last_years: 0.4, lost_the_job: 0, broke_out: 0.5, came_home: 0.6, the_line: 0.6, drought: 0.6, reign: 0.6 },
  perRound: 0.08,
  perWait: 0.07,
  hoped: 0.1,
  byRank: [[1, 0.35], [3, 0.25], [10, 0.15]],
  byPosition: { QB: 0.15, RB: 0.05, WR: 0.05, K: -0.2, P: -0.25 },
  maxOpen: 6,
  newPerYear: 2,
  perColumn: 2,
  quiet: 4,
  bringBack: 10,
  day: 0.4,
  news: 0.6,
  owedWeeks: 3,
};

export const emptyStoryBook = (): StoryBook => ({ v: 1, at: null, men: {}, stories: [], team: { made: null, facts: [] }, table: [] });

const cmp = (a: When, b: When): number => a.year - b.year || a.week - b.week;
/** Weeks between two moments as a reader feels them: a year is a year however long its season was; the playoffs run on. */
const YEAR_WEEKS = 52, PLAYOFFS = 100, LAST_WEEK = 18;
const weekOf = (w: When): number => w.year * YEAR_WEEKS + (w.week > PLAYOFFS ? LAST_WEEK + w.week - PLAYOFFS : w.week);
const num = (f: Fact, ...keys: string[]): number | null => {
  for (const k of keys) { const v = f.data[k]; if (typeof v === 'number' && Number.isFinite(v)) return v; }
  return null;
};
const is = (f: Fact, ...keys: string[]): boolean => keys.some((k) => f.data[k] === true);
const byPos = (t: Readonly<Record<string, number>>, pos: string | null): number => (pos !== null ? t[pos] : undefined) ?? t['default'] ?? 0;
const last = <T>(xs: readonly T[]): T | undefined => xs[xs.length - 1];

export const isOpen = (s: Story): boolean => s.closed === null;
const turnOf = (s: Story): Turn => s.turns[s.turns.length - 1]!;

/**
 * Fold facts in, in any order: they are sorted, and each moment is settled before the next, so a decade at once and a
 * week at a time give the same book. Facts at or before `book.at` are skipped (they are in already). `upTo`: the
 * moment it now is, when that is later than the last fact (a week with nothing in it).
 */
export function followStories(book: StoryBook, facts: readonly Fact[], upTo: When | null = null, cfg: StoryConfig = DEFAULT_STORY_CONFIG): StoryBook {
  const fresh = facts.filter((f) => !book.at || cmp(f.when, book.at) > 0).sort((a, b) => cmp(a.when, b.when) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const b = JSON.parse(JSON.stringify(book)) as StoryBook;
  for (let i = 0; i < fresh.length;) {
    const when = fresh[i]!.when;
    let j = i;
    while (j < fresh.length && cmp(fresh[j]!.when, when) === 0) j++;
    moment(b, when, fresh.slice(i, j), cfg);
    i = j;
  }
  // Nothing happened: nothing to speak of, and nothing else moves (so byes don't tell a week at a time from a decade at once).
  if (upTo && (!b.at || cmp(upTo, b.at) > 0)) { b.at = { ...upTo }; b.table = []; }
  return b;
}

/** Every fact the book still needs by id: the beats of its stories and the notes on the men who may yet become one. */
export function factsNeeded(b: StoryBook): Set<string> {
  const out = new Set<string>();
  for (const s of b.stories) for (const id of [...s.beats, ...s.turns.flatMap((t) => t.answer?.by ?? [])]) out.add(id);
  for (const m of Object.values(b.men)) for (const id of m.notes) out.add(id);
  for (const id of b.team.facts) out.add(id);
  for (const t of b.table) for (const id of t.facts) out.add(id);
  return out;
}

/** The stories a reader would remember, the longest lived and most eventful first. */
export function leadStories(b: StoryBook, n = 3): Story[] {
  const size = (s: Story): number => s.turns.length * 2 + s.turns.filter((t) => t.answer && t.answer.how !== 'overtaken').length + s.beats.length;
  return [...b.stories].sort((x, y) => size(y) - size(x) || cmp(x.opened, y.opened) || (x.id < y.id ? -1 : 1)).slice(0, n);
}

/** What happened to one man at one moment, by the part it plays. */
type Seen = Partial<Record<Part, Fact[]>>;

function moment(b: StoryBook, when: When, facts: readonly Fact[], cfg: StoryConfig): void {
  b.at = { ...when };
  const seen = new Map<PlayerId, Seen>(), weights = new Map(facts.map((f) => [f.id, f.weight])), titles: Fact[] = [];
  const news = new Map<string, Mention>();
  const say = (s: Story, why: Why, ids: readonly string[]): void => {
    const had = news.get(s.id);
    const w = had && WHYS.indexOf(had.why) < WHYS.indexOf(why) ? had.why : why;
    news.set(s.id, { story: s.id, why: w, facts: [...new Set([...(had?.facts ?? []), ...ids])], since: { ...when } });
  };
  let over = false, playoffs: Fact | null = null;
  const about = new Map<PlayerId, string[]>();
  for (const f of facts) {
    const part = Object.hasOwn(cfg.reads, f.kind) ? cfg.reads[f.kind]! : null;
    if (f.players[0]) about.set(f.players[0], [...(about.get(f.players[0]) ?? []), f.id]);
    if (part === 'over') over = true;
    else if (part === 'playoffs') playoffs = f;
    else if (part === 'title') titles.push(f);
    else if (part === 'elsewhere') epilogue(b, f, say);
    else if (part && f.players[0]) {
      const s = seen.get(f.players[0]) ?? {};
      (s[part] ??= []).push(f);
      seen.set(f.players[0], s);
    }
  }
  for (const id of seen.keys()) b.men[id] ??= { id, came: null, pos: null, born: null, notes: [], seasons: [], deal: null, hurt: null, out: 0, told: { job: 0, benched: 0, mark: 0 }, best: {}, marks: {} };
  // The year is over: a man with no season to look back on spent it without a start, and that is part of his story too.
  const touched = (over ? Object.keys(b.men) : [...seen.keys()]).sort();
  for (const id of touched) {
    const x = seen.get(id) ?? {}, m = b.men[id]!, s = b.stories.find((t) => t.player === id && isOpen(t));
    const added = note(m, x, when, over, titles, s !== undefined, cfg);
    if (s) advance(s, m, x, added, when, over, cfg, say, weights);
  }
  groups(b, seen, when, over, cfg, say);
  if (playoffs) teamRun(b, playoffs, when, cfg, say);
  openNew(b, touched, seen, when, over, cfg, say);
  for (const id of touched) {
    const x = seen.get(id);
    // Every man on the roster has a season line, played or not: without one he is gone.
    if (x?.left || x?.retired || (over && !x?.season) || b.stories.some((s) => s.player === id && !isOpen(s))) delete b.men[id];
  }
  b.table = table(b, news, about, when, cfg);
}

/** Write a man's facts down; returns the ids worth telling, in the order they are told. */
function note(m: Man, x: Seen, when: When, over: boolean, titles: readonly Fact[], followed: boolean, cfg: StoryConfig): string[] {
  const added: string[] = [], add = (f: Fact): void => { added.push(f.id); };
  for (const f of Object.values(x).flat()) {
    const pos = f.data['pos'], age = num(f, 'age'), joined = num(f, 'joined'), how = f.data['how'];
    if (typeof pos === 'string') m.pos = pos;
    if (age !== null) m.born = when.year - age;
    if (!m.came && joined !== null) m.came = { year: joined, how: how === 'drafted' ? 'drafted' : how === 'here' ? 'here' : 'joined', round: num(f, 'round') };
  }
  for (const f of x.drafted ?? []) { m.came = { year: when.year, how: 'drafted', round: num(f, 'round') }; add(f); }
  for (const f of x.joined ?? []) { m.came = { year: when.year, how: is(f, 'undrafted', 'rookie') ? 'undrafted' : 'joined', round: null }; add(f); }
  for (const f of [...(x.joined ?? []), ...(x.kept ?? [])]) m.deal = { year: when.year, years: num(f, 'years') ?? 1, apy: num(f, 'apy') ?? 0, per: last(m.seasons)?.per ?? null };
  for (const f of [...(x.kept ?? []), ...(x.start ?? [])]) add(f);
  for (const f of x.mark ?? []) {
    const st = String(f.data['st'] ?? f.kind), n = num(f, 'n') ?? 0;
    if ((st in m.marks && n < 2 * m.marks[st]!) || m.told.mark === when.year) continue;
    m.marks[st] = n;
    m.told.mark = when.year;
    add(f);
  }
  for (const f of x.day ?? []) {
    const st = String(f.data['st'] ?? f.kind), n = num(f, 'n') ?? 0;
    if (f.weight < (followed ? cfg.day : cfg.news) || n <= (m.best[st] ?? -Infinity)) continue;
    m.best[st] = n;
    add(f);
  }
  for (const f of [...(followed ? x.look ?? [] : []), ...(x.back ?? [])]) add(f);
  for (const part of ['job', 'benched'] as const) {
    const f = x[part]?.[0];
    if (f && !x.start && m.told[part] !== when.year) { m.told[part] = when.year; add(f); }
  }
  if (x.hurt || x.back) m.out = when.year;
  for (const f of x.hurt ?? []) if (is(f, 'seasonEnding') || (num(f, 'weeks') ?? 0) >= cfg.longInjury) {
    m.hurt = { fact: f.id, when: { ...when }, before: [...m.seasons].reverse().find((n) => !n.hurt) ?? null };
    add(f);
  }
  if (over) {
    const f = x.season?.[0], hurt = m.hurt?.when.year === when.year;
    if (f) {
      const games = num(f, 'games') ?? 0, of = num(f, 'of') ?? 0, starts = num(f, 'starts') ?? 0, n = num(f, 'n');
      m.seasons.push({ year: when.year, fact: f.id, share: m.out === when.year && games >= cfg.fairGames ? starts / games : of > 0 ? starts / of : 0, played: of > 0 ? games / of : 0, games, rank: num(f, 'rank'), per: n !== null && games > 0 && cfg.measures.includes(String(f.data['st'])) ? n / games : null, hurt, won: starts > 0 ? titles[0]?.id ?? null : null });
      add(f);
      if (m.seasons[m.seasons.length - 1]!.share > 0) for (const t of titles) add(t);
    }
  }
  for (const f of [...(x.left ?? []), ...(x.retired ?? [])]) add(f);
  m.notes.push(...added);
  return added;
}

const started = (n: SeasonNote | undefined, cfg: StoryConfig): boolean => n !== undefined && n.share >= cfg.starter;
/** Starting seasons in a row, up to his last. */
function run(m: Man, cfg: StoryConfig): number {
  let n = 0;
  for (let i = m.seasons.length - 1; i >= 0 && started(m.seasons[i], cfg); i--) n++;
  return n;
}
/** Seasons here before the first in which he had the job. */
const waited = (m: Man, cfg: StoryConfig): number => { const i = m.seasons.findIndex((s) => started(s, cfg)); return i < 0 ? m.seasons.length : i; };
const ageIn = (m: Man, year: number): number => (m.born === null ? 0 : year - m.born);

/** His best year by far, after years that weren't, and good enough that the league noticed. */
function brokeOut(m: Man, cfg: StoryConfig): boolean {
  const s = last(m.seasons), c = cfg.breakout, before = m.seasons.slice(0, -1).filter((n) => n.games > 0 && !n.hurt).map((n) => n.per ?? 0);
  return !!s?.per && m.seasons.length >= c.season && before.length > 0 && (s.rank ?? Infinity) <= c.rank && s.per >= c.times * Math.max(...before);
}

/** The story the facts make of a man right now, or null: they make none. */
function shapeOf(m: Man, x: Seen, when: When, over: boolean, followed: boolean, cfg: StoryConfig): { kind: Shape; asks: Question } | null {
  const s = last(m.seasons), n = m.seasons.length, here = m.came ? when.year - m.came.year + 1 : n;
  // A deal worth asking about: big money, or a starter kept past the age most are let go.
  if (x.kept && m.deal && started(s, cfg) && (m.deal.apy >= cfg.bigDeal || ageIn(m, when.year) >= byPos(cfg.keptAge, m.pos))) return { kind: 'one_that_stayed', asks: 'was_it_right' };
  if (x.joined && m.deal && m.deal.apy >= cfg.bigDeal) return { kind: 'big_signing', asks: 'was_it_right' };
  if (!over) return null;
  // Losing the job is part of a story, never the start of one.
  if (followed && s && s.share < cfg.bench && !s.hurt && started(m.seasons[n - 2], cfg)) return { kind: 'lost_the_job', asks: 'will_he_get_it_back' };
  if (started(s, cfg)) {
    const before = m.seasons[n - 2], first = m.seasons.filter((q) => started(q, cfg)).length === 1;
    // Back from a lost year: a story once he has the job again.
    if (m.hurt && m.hurt.when.year < when.year && before?.hurt && before.played < cfg.starter && (started(m.hurt.before ?? undefined, cfg) || started(before, cfg))) return { kind: 'comeback', asks: 'is_he_the_same' };
    if (here >= cfg.lastSeasons && ageIn(m, when.year) >= byPos(cfg.lastAge, m.pos)) return { kind: 'last_years', asks: 'how_long' };
    // Only a man seen since he came, or since the league began: anyone else may have had the job before.
    if (first && m.came && m.seasons[0]!.year === m.came.year) {
      if (m.came.how === 'undrafted' || (m.came.how === 'drafted' && (m.came.round ?? 0) >= cfg.lateRound)) return { kind: 'late_pick', asks: 'can_he_keep_it' };
      if (waited(m, cfg) >= cfg.waitSeasons) return { kind: 'long_wait', asks: 'can_he_keep_it' };
    }
    if (brokeOut(m, cfg)) return { kind: 'broke_out', asks: 'can_he_do_it_again' };
    if (m.seasons.slice(-cfg.star.of).filter((n) => started(n, cfg) && (n.rank ?? Infinity) <= cfg.star.rank).length >= cfg.star.times) return { kind: 'the_star', asks: 'how_long' };
    if (run(m, cfg) >= cfg.constantSeasons) return { kind: 'the_constant', asks: 'how_long' };
  } else if (m.came?.how === 'drafted' && m.came.round === 1 && n >= cfg.highPickSeasons && waited(m, cfg) === n && m.seasons[0]!.year === m.came.year) return { kind: 'high_pick', asks: 'will_it_ever_come' };
  return null;
}

function strength(m: Man, kind: Shape, cfg: StoryConfig): number {
  const rank = Math.min(Infinity, ...m.seasons.slice(-2).map((s) => s.rank ?? Infinity));
  const late = kind === 'late_pick' ? (m.came?.how === 'undrafted' ? 7 - cfg.lateRound : (m.came?.round ?? cfg.lateRound) - cfg.lateRound) * cfg.perRound : 0;
  const wait = kind === 'late_pick' || kind === 'long_wait' ? waited(m, cfg) * cfg.perWait : 0;
  // Late, for a man a lot was hoped of or paid.
  const hoped = kind === 'broke_out' && ((m.came?.how === 'drafted' && (m.came.round ?? 9) <= 2) || (m.deal?.apy ?? 0) >= cfg.bigDeal / 2) ? cfg.hoped : 0;
  return cfg.base[kind] + late + wait + hoped + (cfg.byRank.find(([r]) => rank <= r)?.[1] ?? 0) + (m.pos ? cfg.byPosition[m.pos] ?? 0 : 0);
}

const ids = (notes: readonly (SeasonNote | null | undefined)[]): string[] => notes.flatMap((n) => (n ? [n.fact] : []));

/** Was the deal right, once `need` seasons of it are in: he had the job for at least half of them, and did in it most of what he did before. `not_really`: he had the job and did much less with it, or, for a quarterback, sat in the worse half of the league. */
function dealt(t: Turn, m: Man, need: number, cfg: StoryConfig): { how: Answer; by: string[] } | null {
  // A title is what the money was for: it settles the question the day it is won.
  const s = last(m.seasons);
  if (s?.won && s.year >= t.when.year && started(s, cfg)) return { how: 'right', by: [s.won, s.fact] };
  const since = m.seasons.filter((n) => n.year >= t.when.year), good = since.filter((n) => started(n, cfg));
  if (!since.length || since.length < need) return null;
  const per = good.reduce((a, n) => a + (n.per ?? 0), 0) / Math.max(1, good.length);
  const place = m.pos !== null ? cfg.paidRank[m.pos] : undefined, short = place !== undefined && good.filter((n) => (n.rank ?? Infinity) <= place).length * 2 < good.length;
  return { how: good.length * 2 < since.length ? 'wrong' : short || (m.deal?.per && per < m.deal.per * cfg.sameShare) ? 'not_really' : 'right', by: ids(since) };
}

/** What the facts say to the question he is under, or null: nothing yet. `over`: his season is in. */
function answerOf(t: Turn, m: Man, x: Seen, when: When, over: boolean, cfg: StoryConfig): { how: Answer; by: string[] } | null {
  const s = last(m.seasons);
  if (t.asks === 'will_he_be_back') {
    if (x.back?.length) return { how: 'came_back', by: x.back.map((f) => f.id) };
    const day = x.start?.[0] ?? x.day?.[0] ?? x.mark?.[0];
    if (day && when.week > 0 && when.year > t.when.year) return { how: 'came_back', by: [day.id] };
    return over && s && when.year > t.when.year && s.games > 0 ? { how: 'came_back', by: ids([s]) } : null;
  }
  if (!over || !s) return null;
  switch (t.asks) {
    case 'can_he_keep_it':
      if (when.year <= t.when.year) return null;
      return started(s, cfg) ? { how: 'kept_it', by: ids([s]) } : s.share < cfg.bench && !s.hurt ? { how: 'lost_it', by: ids([s]) } : null;
    case 'will_it_ever_come': return started(s, cfg) ? { how: 'it_came', by: ids([s]) } : null;
    case 'will_he_get_it_back': return started(s, cfg) ? { how: 'got_it_back', by: ids([s]) } : null;
    case 'can_he_do_it_again': {
      const then = m.seasons.find((n) => n.year === t.when.year);
      if (when.year <= t.when.year || s.hurt) return null;
      return { how: started(s, cfg) && (s.per ?? 0) >= (then?.per ?? 0) * cfg.sameShare ? 'did_it_again' : 'one_year', by: ids([then, s]) };
    }
    case 'was_it_right': return dealt(t, m, Math.min(cfg.dealSeasons, m.deal?.years ?? cfg.dealSeasons), cfg);
    case 'is_he_the_same': {
      // The first full season after the injury, which may be the one he came back in.
      if (when.year <= (m.hurt?.when.year ?? t.when.year)) return null;
      const before = m.hurt?.before ?? null, by = ids([before, s]);
      if (!started(s, cfg)) return s.hurt ? null : { how: 'lost_it', by };
      return { how: before?.per && (s.per ?? 0) < before.per * cfg.sameShare ? 'not_quite' : 'same', by };
    }
    default: return null;
  }
}

type Say = (s: Story, why: Why, ids: readonly string[]) => void;

function turn(s: Story, when: When, kind: Shape, asks: Question): void {
  s.turns.push({ when: { ...when }, kind, asks, answer: null });
  s.kind = kind;
  s.asks = asks;
}

/** Take a story on by what happened to its man. */
function advance(s: Story, m: Man, x: Seen, added: readonly string[], when: When, over: boolean, cfg: StoryConfig, say: Say, weights: ReadonlyMap<string, number>): void {
  s.beats.push(...added);
  settle(s, m, x, when, over && x.season !== undefined, cfg, say);
  const gone = x.retired ?? x.left, off = over && !x.season;
  if (gone || off) {
    const t = turnOf(s), by = (gone ?? []).map((f) => f.id);
    // He left before the deal had run its time: it is judged on what there was of it.
    if (!t.answer && ANSWERS[t.asks].length) t.answer = { when: { ...when }, ...((t.asks === 'was_it_right' ? dealt(t, m, 1, cfg) : null) ?? { how: 'never', by }) };
    s.closed = { when: { ...when }, how: gone ? (x.retired ? 'retired' : WAYS[String(gone[0]!.data['way'])] ?? 'left') : 'faded' };
    // Whatever is known of the end goes into print, if only the last season he is known to have had.
    return say(s, 'closed', by.length ? by : ids([last(m.seasons)]));
  }
  if (turnOf(s).asks === 'is_he_the_same' && turnOf(s).answer) m.hurt = null;
  const next = (kind: Shape, asks: Question): void => {
    const t = turnOf(s);
    if (t.asks === 'what_next' && !t.answer) s.turns.pop();
    else if (!t.answer) t.answer = { when: { ...when }, how: 'overtaken', by: [...added] };
    turn(s, when, kind, asks);
    say(s, 'turned', added);
  };
  if (m.hurt && added.includes(m.hurt.fact)) next('comeback', 'will_he_be_back');
  else if (turnOf(s).answer || turnOf(s).asks === 'what_next') {
    const shape = shapeOf(m, x, when, over, true, cfg);
    // The same turn twice is no turn, unless it is another deal or another fall.
    if (shape && (shape.kind === 'one_that_stayed' || shape.kind === 'lost_the_job' || !s.turns.some((u) => u.kind === shape.kind))) next(shape.kind, shape.asks);
    else if (turnOf(s).answer) turn(s, when, s.kind, 'what_next');
  }
  const big = added.some((id) => (weights.get(id) ?? 0) >= cfg.news);
  if (added.length && (big || !s.said || weekOf(when) - weekOf(s.said) >= cfg.quiet)) say(s, 'beat', added);
}

/** Answer what can be answered. One season can answer more than one question: he came back, and he was the same. */
function settle(s: Story, m: Man, x: Seen, when: When, over: boolean, cfg: StoryConfig, say: Say): void {
  for (let t = turnOf(s); !t.answer; t = turnOf(s)) {
    const a = answerOf(t, m, x, when, over, cfg);
    if (!a) return;
    t.answer = { when: { ...when }, ...a };
    say(s, 'answered', a.by);
    if (t.asks === 'will_he_be_back') turn(s, when, 'comeback', 'is_he_the_same');
  }
}

const WAYS: Readonly<Record<string, Ending>> = { released: 'let_go', expired: 'walked', traded: 'traded' };

/** Open the strongest new stories there is room for. The rest wait: a story opened later still starts at the beginning. */
function openNew(b: StoryBook, touched: readonly PlayerId[], seen: ReadonlyMap<PlayerId, Seen>, when: When, over: boolean, cfg: StoryConfig, say: Say): void {
  const room = (): boolean => b.stories.filter((s) => s.player && live(b, s, cfg)).length < cfg.maxOpen && b.stories.filter((s) => s.player && s.opened.year === when.year).length < cfg.newPerYear;
  const found: { m: Man; kind: Shape; asks: Question; n: number }[] = [];
  for (const id of touched) {
    const m = b.men[id]!, x = seen.get(id) ?? {};
    if (x.left || x.retired || b.stories.some((s) => s.player === id && isOpen(s))) continue;
    const old = b.stories.find((s) => s.player === id);
    if (old) {
      // He was a story here before, and he is back: the same story goes on.
      if (!x.joined) continue;
      old.closed = null;
      old.beats.push(...m.notes);
      turn(old, when, 'came_home', 'what_next');
      say(old, 'opened', m.notes);
      continue;
    }
    const shape = shapeOf(m, x, when, over && x.season !== undefined, false, cfg);
    if (shape) found.push({ m, ...shape, n: strength(m, shape.kind, cfg) });
  }
  found.sort((p, q) => q.n - p.n || (p.m.id < q.m.id ? -1 : 1));
  for (const { m, kind, asks, n } of found) {
    if (n < cfg.bar || !room()) break;
    const s: Story = { id: `story.${m.id}`, kind, player: m.id, men: [m.id], opened: { ...when }, beats: [...m.notes], asks, closed: null, turns: [], said: null, asked: false, owed: null };
    turn(s, when, kind, asks);
    b.stories.push(s);
    say(s, 'opened', m.notes.slice(-1));
    // A man back from a lost year has already shown whether he is the same.
    if (kind === 'comeback') { settle(s, m, seen.get(m.id) ?? {}, when, over, cfg, say); m.hurt = null; turn(s, when, kind, 'what_next'); }
  }
}

/** Open, and still going somewhere: a man who has sat for a season doesn't keep a new story out. */
function live(b: StoryBook, s: Story, cfg: StoryConfig): boolean {
  if (!isOpen(s)) return false;
  const m = s.player ? b.men[s.player] : undefined, n = last(m?.seasons ?? []);
  return !m || !n || m.hurt !== null || n.share >= cfg.bench;
}

/** The year after he left, once: how it went for a man whose story was told here. */
function epilogue(b: StoryBook, f: Fact, say: Say): void {
  const s = b.stories.find((t) => t.player === f.players[0] && !isOpen(t));
  if (!s || s.after) return;
  s.after = true;
  s.beats.push(f.id);
  say(s, 'beat', [f.id]);
}

/** The team's own story: years without the playoffs until the year they are back, or years in them until one without. */
function teamRun(b: StoryBook, f: Fact, when: When, cfg: StoryConfig, say: Say): void {
  const made = is(f, 'made');
  if (b.team.made !== made) {
    const s = b.stories.find((t) => isOpen(t) && t.kind === (made ? 'drought' : 'reign'));
    if (s) {
      s.beats.push(f.id);
      turnOf(s).answer = { when: { ...when }, how: 'it_ended', by: [f.id] };
      s.closed = { when: { ...when }, how: 'ended' };
      say(s, 'closed', [f.id]);
    }
    b.team = { made, facts: [] };
  }
  b.team.facts.push(f.id);
  const kind = made ? 'reign' : 'drought', open = b.stories.find((t) => isOpen(t) && t.kind === kind);
  if (open) { open.beats.push(f.id); return say(open, 'beat', [f.id]); }
  if (b.team.facts.length < cfg[kind]) return;
  const s: Story = { id: `story.${kind}.${when.year}`, kind, player: null, men: [], opened: { ...when }, asks: 'when_will_it_end', closed: null, turns: [], said: null, asked: false, owed: null, beats: [...b.team.facts] };
  turn(s, when, kind, 'when_will_it_end');
  b.stories.push(s);
  say(s, 'opened', [f.id]);
}

/** Men who have started side by side for years: opened, carried a line a season, and closed when too few are left. */
function groups(b: StoryBook, seen: ReadonlyMap<PlayerId, Seen>, when: When, over: boolean, cfg: StoryConfig, say: Say): void {
  for (const g of cfg.groups) {
    const s = b.stories.find((t) => t.kind === g.kind && isOpen(t));
    if (s) {
      const gone = s.men.filter((id) => seen.get(id)?.left || seen.get(id)?.retired || (over && !seen.get(id)?.season));
      const facts = gone.flatMap((id) => [...(seen.get(id)?.left ?? []), ...(seen.get(id)?.retired ?? [])]).map((f) => f.id);
      const year = s.men.flatMap((id) => (seen.get(id)?.season ?? []).map((f) => f.id));
      s.beats.push(...facts, ...year);
      const left = s.men.filter((id) => !gone.includes(id));
      if (left.length >= g.men) s.men = left;
      else { s.closed = { when: { ...when }, how: 'broken_up' }; say(s, 'closed', facts); }
      if (!s.closed && facts.length) say(s, 'beat', facts);
      continue;
    }
    if (!over) continue;
    const men = Object.values(b.men).filter((m) => m.pos !== null && g.positions.includes(m.pos) && run(m, cfg) >= g.seasons).sort((p, q) => (p.id < q.id ? -1 : 1));
    if (men.length < g.men || cfg.base[g.kind] < cfg.bar || b.stories.some((t) => t.kind === g.kind && when.year - t.opened.year < g.apart)) continue;
    const n: Story = { id: `story.${g.kind}.${when.year}`, kind: g.kind, player: null, men: men.map((m) => m.id), opened: { ...when }, asks: 'how_long_together', closed: null, turns: [], said: null, asked: false, owed: null, beats: men.flatMap((m) => m.seasons.slice(-g.seasons)).sort((p, q) => p.year - q.year).map((x) => x.fact) };
    turn(n, when, g.kind, 'how_long_together');
    b.stories.push(n);
    say(n, 'opened', ids(men.map((m) => last(m.seasons))));
  }
}

/** What to speak of now: this moment's news and what is owed, most pressing first, only as much as a column holds. */
function table(b: StoryBook, news: ReadonlyMap<string, Mention>, about: ReadonlyMap<PlayerId, string[]>, when: When, cfg: StoryConfig): Mention[] {
  const due: Mention[] = [];
  for (const s of b.stories) {
    const n = news.get(s.id), o = s.owed;
    if (o && o.why !== 'closed' && weekOf(when) - weekOf(o.since) > cfg.owedWeeks) s.owed = null;
    if (n && s.owed) due.push({ ...n, why: WHYS[Math.min(WHYS.indexOf(n.why), WHYS.indexOf(s.owed.why))]!, facts: [...new Set([...s.owed.facts, ...n.facts])], since: s.owed.since });
    else if (n ?? s.owed) due.push((n ?? s.owed)!);
  }
  const at = new Map(b.stories.map((s, i) => [s.id, i]));
  due.sort((p, q) => WHYS.indexOf(p.why) - WHYS.indexOf(q.why) || cmp(p.since, q.since) || at.get(p.story)! - at.get(q.story)!);
  for (const m of due) {
    const s = b.stories[at.get(m.story)!]!;
    if (due.indexOf(m) < cfg.perColumn) { s.said = { ...when }; s.asked = false; s.owed = null; }
    else s.owed = m.why === 'beat' ? null : m;
  }
  const out = due.slice(0, cfg.perColumn);
  // A quiet week of the season, a question nobody has touched for a long time, and something of his to ask it with.
  if (!out.length && when.week > 0) {
    const idle = b.stories.filter((s) => live(b, s, cfg) && s.player && about.has(s.player) && !s.asked && ANSWERS[s.asks].length > 0 && weekOf(when) - weekOf(s.said ?? s.opened) >= cfg.bringBack);
    idle.sort((p, q) => weekOf(p.said ?? p.opened) - weekOf(q.said ?? q.opened) || at.get(p.id)! - at.get(q.id)!);
    const s = idle[0];
    if (s) { s.said = { ...when }; s.asked = true; out.push({ story: s.id, why: 'back', facts: [...about.get(s.player!)!], since: { ...when } }); }
  }
  return out;
}
