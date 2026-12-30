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
export type Part = 'drafted' | 'joined' | 'kept' | 'start' | 'season' | 'hurt' | 'back' | 'benched' | 'mark' | 'left' | 'retired' | 'title';

/** The shapes a story takes. */
export type Shape = 'late_pick' | 'long_wait' | 'high_pick' | 'one_that_stayed' | 'comeback' | 'the_constant' | 'last_years' | 'came_home' | 'the_line';

/** The questions a story leaves a reader with, and what each can turn out to be. */
export const ANSWERS = {
  can_he_keep_it: ['kept_it', 'lost_it'],
  will_it_ever_come: ['it_came'],
  was_it_right: ['right', 'wrong'],
  will_he_be_back: ['came_back'],
  is_he_the_same: ['same', 'not_quite', 'lost_it'],
  how_long: [],
  how_long_together: [],
  what_next: [],
} as const;
export type Question = keyof typeof ANSWERS;
/** `never`: he was gone before it was settled. `overtaken`: something bigger happened first. */
export type Answer = (typeof ANSWERS)[Question][number] | 'never' | 'overtaken';
/** How a thread closes. `broken_up`: a group with too few of its men left. */
export type Ending = 'retired' | 'let_go' | 'walked' | 'traded' | 'left' | 'broken_up';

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
  /** News of it the column had no room for yet. */
  owed: Mention | null;
}

/** Why a story is spoken of this week, most pressing first. */
export const WHYS = ['closed', 'opened', 'answered', 'turned', 'beat', 'back'] as const;
export type Why = (typeof WHYS)[number];
/** Speak of this story now. `facts`: the new ones to stand on; the rest are its beats. */
export interface Mention { story: string; why: Why; facts: string[]; since: When }

interface SeasonNote { year: number; fact: string; share: number; games: number; rank: number | null; age: number | null; hurt: boolean }

/** What is noted of a man on the team whether or not he ever becomes a story. */
export interface Man {
  id: PlayerId;
  /** How he came; null: he was here before the writer was. */
  came: { fact: string; year: number; round: number | null; undrafted: boolean; joined: boolean } | null;
  pos: string | null;
  /** Fact ids worth telling, oldest first. */
  notes: string[];
  seasons: SeasonNote[];
  /** His last new deal with the team. */
  deal: { fact: string; year: number; years: number; age: number | null } | null;
  /** His last long injury, until it is settled. */
  hurt: { fact: string; when: When; before: SeasonNote | null } | null;
}

export interface StoryBook {
  v: 1;
  /** The last moment folded in. */
  at: When | null;
  men: Record<PlayerId, Man>;
  stories: Story[];
  /** What to speak of at `at`: usually nothing. */
  table: Mention[];
}

export interface StoryConfig {
  /** Fact kind → what it means here. A fact of any other kind is not part of a man's story. */
  reads: Readonly<Record<string, Part>>;
  /** Share of the team's games started that makes a season a starter's, and the share below which he didn't play. */
  starter: number;
  bench: number;
  /** A pick from this round on is a late one. */
  lateRound: number;
  /** Seasons without the job that make a wait a long one. */
  waitSeasons: number;
  /** Seasons a first-round pick is given before anyone asks. */
  highPickSeasons: number;
  /** A new deal is a question from this age, by position (`default` for the rest). */
  keptAge: Readonly<Record<string, number>>;
  /** Seasons of a deal that settle whether it was right (sooner when the deal is shorter). */
  dealSeasons: number;
  /** Weeks out that make an injury a long one. */
  longInjury: number;
  /** Places in the league a man may drop after an injury and still be called the same. */
  sameWithin: number;
  /** Starting seasons in a row that make a man a constant. */
  constantSeasons: number;
  /** His last years: this old, by position, and this many seasons here. */
  lastAge: Readonly<Record<string, number>>;
  lastSeasons: number;
  /** Groups followed as one: this many of the same men starting together this many seasons in a row. */
  groups: readonly { kind: 'the_line'; positions: readonly string[]; men: number; seasons: number }[];
  /** How strong a story is, 0 to about 1: `base` by shape, plus what is earned below. It opens at `bar` or over. */
  bar: number;
  base: Readonly<Record<Shape, number>>;
  perRound: number;
  perWait: number;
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
  /** A fact this heavy (`Fact.weight`) is news whenever it comes. */
  news: number;
  /** Weeks a story that found no room still counts as news. */
  owedWeeks: number;
}

export const DEFAULT_STORY_CONFIG: StoryConfig = {
  reads: {
    drafted: 'drafted', signed: 'joined', traded_for: 'joined', kept: 'kept', first_start: 'start', year: 'season', player_season: 'season',
    injury: 'hurt', return: 'back', lost_job: 'benched', milestone: 'mark', big_game: 'mark', left: 'left', retired: 'retired', champions: 'title',
  },
  starter: 0.6,
  bench: 0.25,
  lateRound: 5,
  waitSeasons: 2,
  highPickSeasons: 3,
  keptAge: { default: 30, RB: 28, QB: 33, K: 38, P: 38 },
  dealSeasons: 2,
  longInjury: 8,
  sameWithin: 8,
  constantSeasons: 6,
  lastAge: { default: 33, RB: 30, QB: 36, K: 40, P: 40 },
  lastSeasons: 5,
  groups: [{ kind: 'the_line', positions: ['OT', 'OG', 'C'], men: 3, seasons: 3 }],
  bar: 0.5,
  base: { late_pick: 0.4, long_wait: 0.35, high_pick: 0.35, one_that_stayed: 0.4, comeback: 0.4, the_constant: 0.4, last_years: 0.4, came_home: 0.5, the_line: 0.55 },
  perRound: 0.05,
  perWait: 0.07,
  byRank: [[1, 0.35], [5, 0.25], [12, 0.15], [24, 0.05]],
  byPosition: { QB: 0.15, RB: 0.05, WR: 0.05, K: -0.2, P: -0.25 },
  maxOpen: 6,
  newPerYear: 2,
  perColumn: 2,
  quiet: 4,
  bringBack: 10,
  news: 0.6,
  owedWeeks: 3,
};

export const emptyStoryBook = (): StoryBook => ({ v: 1, at: null, men: {}, stories: [], table: [] });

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
  const seen = new Map<PlayerId, Seen>(), weights = new Map(facts.map((f) => [f.id, f.weight]));
  for (const f of facts) {
    const part = Object.hasOwn(cfg.reads, f.kind) ? cfg.reads[f.kind]! : null;
    if (!part) continue;
    // A title belongs to everyone it names; any other fact to the man it is about, named first.
    for (const id of part === 'title' ? f.players : f.players.slice(0, 1)) {
      const s = seen.get(id) ?? {};
      (s[part] ??= []).push(f);
      seen.set(id, s);
    }
  }
  const news = new Map<string, Mention>();
  const say = (s: Story, why: Why, ids: readonly string[]): void => {
    const had = news.get(s.id);
    const w = had && WHYS.indexOf(had.why) < WHYS.indexOf(why) ? had.why : why;
    news.set(s.id, { story: s.id, why: w, facts: [...new Set([...(had?.facts ?? []), ...ids])], since: { ...when } });
  };

  const touched = [...seen.keys()].sort();
  for (const id of touched) {
    const x = seen.get(id)!;
    const m = (b.men[id] ??= { id, came: null, pos: null, notes: [], seasons: [], deal: null, hurt: null });
    const s = b.stories.find((t) => t.player === id && isOpen(t));
    const added = note(m, x, when, cfg);
    if (s) advance(s, m, x, added, when, cfg, say, weights);
  }
  groups(b, seen, when, cfg, say);
  openNew(b, touched, seen, when, cfg, say);
  for (const id of touched) if (seen.get(id)!.left || seen.get(id)!.retired) delete b.men[id];
  b.table = table(b, news, when, cfg);
}

/** Write a man's facts down; returns the ids worth telling, in the order they are told. */
function note(m: Man, x: Seen, when: When, cfg: StoryConfig): string[] {
  const added: string[] = [], add = (f: Fact): void => { added.push(f.id); };
  for (const [part, joined] of [['drafted', false], ['joined', true]] as const) for (const f of x[part] ?? []) {
    m.came = { fact: f.id, year: when.year, round: joined ? null : num(f, 'round'), undrafted: is(f, 'undrafted'), joined };
    add(f);
  }
  for (const f of x.kept ?? []) { m.deal = { fact: f.id, year: when.year, years: num(f, 'years') ?? 1, age: num(f, 'age') }; add(f); }
  for (const f of [...(x.start ?? []), ...(x.benched ?? []), ...(x.mark ?? []), ...(x.title ?? [])]) add(f);
  for (const f of x.back ?? []) add(f);
  for (const f of x.hurt ?? []) if (is(f, 'season', 'seasonEnding') || (num(f, 'weeks') ?? 0) >= cfg.longInjury) {
    m.hurt = { fact: f.id, when: { ...when }, before: last(m.seasons) ?? null };
    add(f);
  }
  for (const f of x.season ?? []) {
    const pos = f.data['pos'], games = num(f, 'games') ?? 0, of = num(f, 'team_games') ?? 0, starts = num(f, 'starts') ?? 0;
    if (typeof pos === 'string') m.pos = pos;
    m.seasons.push({ year: when.year, fact: f.id, share: of > 0 ? starts / of : 0, games, rank: num(f, 'rank'), age: num(f, 'age'), hurt: m.hurt?.when.year === when.year });
    add(f);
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

/** The story the facts make of a man right now, or null: they make none. */
function shapeOf(m: Man, x: Seen, when: When, cfg: StoryConfig): { kind: Shape; asks: Question } | null {
  const s = last(m.seasons), now = x.season !== undefined && s?.year === when.year, age = s?.age ?? null, seasons = m.seasons.length;
  // A long injury to a man who had the job. He is a story once he is back; a man already followed is followed out of it too (`advance`).
  if (m.hurt && x.back && started(m.hurt.before ?? undefined, cfg)) return { kind: 'comeback', asks: 'is_he_the_same' };
  if (x.kept && m.deal && started(s, cfg) && (m.deal.age ?? 0) >= byPos(cfg.keptAge, m.pos)) return { kind: 'one_that_stayed', asks: 'was_it_right' };
  if (!now) return null;
  if (started(s, cfg)) {
    if (seasons >= cfg.lastSeasons && age !== null && age >= byPos(cfg.lastAge, m.pos)) return { kind: 'last_years', asks: 'how_long' };
    const first = run(m, cfg) === 1 && m.seasons.filter((n) => started(n, cfg)).length === 1;
    if (first && m.came && (m.came.undrafted || (m.came.round ?? 0) >= cfg.lateRound)) return { kind: 'late_pick', asks: 'can_he_keep_it' };
    if (first && m.came && waited(m, cfg) >= cfg.waitSeasons) return { kind: 'long_wait', asks: 'can_he_keep_it' };
    if (run(m, cfg) >= cfg.constantSeasons) return { kind: 'the_constant', asks: 'how_long' };
  } else if (m.came?.round === 1 && seasons >= cfg.highPickSeasons && waited(m, cfg) === seasons) return { kind: 'high_pick', asks: 'will_it_ever_come' };
  return null;
}

function strength(m: Man, kind: Shape, cfg: StoryConfig): number {
  const rank = Math.min(Infinity, ...m.seasons.slice(-2).map((s) => s.rank ?? Infinity));
  const late = kind === 'late_pick' ? (m.came?.undrafted ? 3 : (m.came?.round ?? cfg.lateRound) - cfg.lateRound) * cfg.perRound : 0;
  const wait = kind === 'late_pick' || kind === 'long_wait' ? waited(m, cfg) * cfg.perWait : 0;
  return cfg.base[kind] + late + wait + (cfg.byRank.find(([r]) => rank <= r)?.[1] ?? 0) + (m.pos ? cfg.byPosition[m.pos] ?? 0 : 0);
}

/** What the facts say to the question he is under, or null: nothing yet. */
function answerOf(t: Turn, m: Man, x: Seen, when: When, cfg: StoryConfig): { how: Answer; by: string[] } | null {
  const s = last(m.seasons), now = x.season !== undefined && s?.year === when.year && when.year > t.when.year;
  const since = m.seasons.filter((n) => n.year > t.when.year || (n.year === t.when.year && t.when.week === 0));
  switch (t.asks) {
    case 'will_he_be_back': {
      if (x.back?.length) return { how: 'came_back', by: x.back.map((f) => f.id) };
      return now && s!.games > 0 ? { how: 'came_back', by: [s!.fact] } : null;
    }
    case 'can_he_keep_it':
      if (!now) return null;
      return started(s, cfg) ? { how: 'kept_it', by: [s!.fact] } : s!.share < cfg.bench && !s!.hurt ? { how: 'lost_it', by: [s!.fact] } : null;
    case 'will_it_ever_come': return now && started(s, cfg) ? { how: 'it_came', by: [s!.fact] } : null;
    case 'was_it_right': {
      if (!x.season || since.length < Math.min(cfg.dealSeasons, m.deal?.years ?? cfg.dealSeasons)) return null;
      return { how: since.filter((n) => started(n, cfg)).length * 2 >= since.length ? 'right' : 'wrong', by: since.map((n) => n.fact) };
    }
    case 'is_he_the_same': {
      // The first full season after the injury, which may be the one he came back in.
      if (!x.season || !s || when.year <= (m.hurt?.when.year ?? t.when.year)) return null;
      const before = m.hurt?.before ?? null, by = [...(before ? [before.fact] : []), s.fact];
      if (!started(s, cfg)) return s.hurt ? null : { how: 'lost_it', by };
      return { how: before?.rank != null && (s.rank ?? Infinity) > before.rank + cfg.sameWithin ? 'not_quite' : 'same', by };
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
function advance(s: Story, m: Man, x: Seen, added: readonly string[], when: When, cfg: StoryConfig, say: Say, weights: ReadonlyMap<string, number>): void {
  s.beats.push(...added);
  const t = turnOf(s);
  const gone = x.retired ?? x.left;
  if (gone) {
    const how = x.retired ? 'retired' : ({ released: 'let_go', expired: 'walked', traded: 'traded' } as Record<string, Ending>)[String(gone[0]!.data['how'])] ?? 'left';
    if (!t.answer && ANSWERS[t.asks].length) t.answer = { when: { ...when }, how: 'never', by: gone.map((f) => f.id) };
    s.closed = { when: { ...when }, how };
    return say(s, 'closed', gone.map((f) => f.id));
  }
  if (!t.answer) {
    const a = answerOf(t, m, x, when, cfg);
    if (a) {
      t.answer = { when: { ...when }, ...a };
      say(s, 'answered', a.by);
      // Back is only half of it: the season after says the rest.
      if (t.asks === 'will_he_be_back') return turn(s, when, 'comeback', 'is_he_the_same');
      if (t.asks === 'is_he_the_same') m.hurt = null;
    }
  }
  const hurt = m.hurt && m.hurt.when.year === when.year && m.hurt.when.week === when.week && x.hurt;
  if (hurt && t.asks !== 'will_he_be_back') {
    if (t.asks === 'what_next' && !t.answer) s.turns.pop();
    else if (!t.answer) t.answer = { when: { ...when }, how: 'overtaken', by: [m.hurt!.fact] };
    turn(s, when, 'comeback', 'will_he_be_back');
    return say(s, 'turned', [m.hurt!.fact]);
  }
  if (turnOf(s).answer || turnOf(s).asks === 'what_next') {
    const next = shapeOf(m, x, when, cfg);
    if (next && !s.turns.some((u) => u.kind === next.kind && (next.kind !== 'one_that_stayed' && next.kind !== 'comeback'))) {
      if (!turnOf(s).answer) s.turns.pop();
      turn(s, when, next.kind, next.asks);
      say(s, 'turned', added);
    } else if (turnOf(s).answer) turn(s, when, s.kind, 'what_next');
  } else if (turnOf(s).asks === 'how_long' && x.kept) say(s, 'beat', added);
  if (added.length) {
    const big = added.some((id) => (weights.get(id) ?? 0) >= cfg.news);
    if (big || !s.said || weekOf(when) - weekOf(s.said) >= cfg.quiet) say(s, 'beat', added);
  }
}

/** Open the strongest new stories there is room for. The rest wait: a story opened later still starts at the beginning. */
function openNew(b: StoryBook, touched: readonly PlayerId[], seen: ReadonlyMap<PlayerId, Seen>, when: When, cfg: StoryConfig, say: Say): void {
  const room = (): boolean => b.stories.filter((s) => live(b, s, cfg)).length < cfg.maxOpen && b.stories.filter((s) => s.opened.year === when.year).length < cfg.newPerYear;
  const found: { m: Man; kind: Shape; asks: Question; n: number }[] = [];
  for (const id of touched) {
    const m = b.men[id]!, x = seen.get(id)!;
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
    const shape = shapeOf(m, x, when, cfg);
    if (shape) found.push({ m, ...shape, n: strength(m, shape.kind, cfg) });
  }
  found.sort((p, q) => q.n - p.n || (p.m.id < q.m.id ? -1 : 1));
  for (const { m, kind, asks, n } of found) {
    if (n < cfg.bar || !room()) break;
    const s: Story = { id: `story.${m.id}`, kind, player: m.id, men: [m.id], opened: { ...when }, beats: [...m.notes], asks, closed: null, turns: [], said: null, owed: null };
    turn(s, when, kind, asks);
    b.stories.push(s);
    say(s, 'opened', m.notes.slice(-1));
  }
}

/** Open, and still going somewhere: a man who has sat for a season doesn't keep a new story out. */
function live(b: StoryBook, s: Story, cfg: StoryConfig): boolean {
  if (!isOpen(s)) return false;
  const m = s.player ? b.men[s.player] : undefined, n = last(m?.seasons ?? []);
  return !m || !n || m.hurt !== null || n.share >= cfg.bench;
}

/** Men who have started side by side for years: opened, carried a line a season, and closed when too few are left. */
function groups(b: StoryBook, seen: ReadonlyMap<PlayerId, Seen>, when: When, cfg: StoryConfig, say: Say): void {
  for (const g of cfg.groups) {
    const s = b.stories.find((t) => t.kind === g.kind && isOpen(t));
    if (s) {
      const gone = s.men.filter((id) => seen.get(id)?.left || seen.get(id)?.retired);
      const facts = gone.flatMap((id) => [...(seen.get(id)!.left ?? []), ...(seen.get(id)!.retired ?? [])]).map((f) => f.id);
      const year = s.men.flatMap((id) => (seen.get(id)?.season ?? []).map((f) => f.id));
      s.beats.push(...facts, ...year);
      s.men = s.men.filter((id) => !gone.includes(id));
      if (s.men.length < g.men) { s.closed = { when: { ...when }, how: 'broken_up' }; say(s, 'closed', facts); }
      else if (facts.length) say(s, 'beat', facts);
      continue;
    }
    const men = Object.values(b.men).filter((m) => m.pos !== null && g.positions.includes(m.pos) && seen.get(m.id)?.season && run(m, cfg) >= g.seasons).sort((p, q) => (p.id < q.id ? -1 : 1));
    if (men.length < g.men || cfg.base[g.kind] < cfg.bar || b.stories.some((t) => t.kind === g.kind && t.opened.year === when.year)) continue;
    const n: Story = { id: `story.${g.kind}.${when.year}`, kind: g.kind, player: null, men: men.map((m) => m.id), opened: { ...when }, asks: 'how_long_together', closed: null, turns: [], said: null, owed: null, beats: men.flatMap((m) => m.seasons.slice(-g.seasons)).sort((p, q) => p.year - q.year).map((x) => x.fact) };
    turn(n, when, g.kind, 'how_long_together');
    b.stories.push(n);
    say(n, 'opened', men.map((m) => last(m.seasons)!.fact));
  }
}

/** What to speak of now: this moment's news and what is owed, most pressing first, only as much as a column holds. */
function table(b: StoryBook, news: ReadonlyMap<string, Mention>, when: When, cfg: StoryConfig): Mention[] {
  const due: Mention[] = [];
  for (const s of b.stories) {
    const n = news.get(s.id), o = s.owed;
    if (o && weekOf(when) - weekOf(o.since) > cfg.owedWeeks) s.owed = null;
    if (n && s.owed) due.push({ ...n, why: WHYS[Math.min(WHYS.indexOf(n.why), WHYS.indexOf(s.owed.why))]!, facts: [...new Set([...s.owed.facts, ...n.facts])], since: s.owed.since });
    else if (n ?? s.owed) due.push((n ?? s.owed)!);
  }
  const at = new Map(b.stories.map((s, i) => [s.id, i]));
  due.sort((p, q) => WHYS.indexOf(p.why) - WHYS.indexOf(q.why) || cmp(p.since, q.since) || at.get(p.story)! - at.get(q.story)!);
  for (const m of due) {
    const s = b.stories[at.get(m.story)!]!;
    if (due.indexOf(m) < cfg.perColumn) { s.said = { ...when }; s.owed = null; }
    else s.owed = m.why === 'beat' ? null : m;
  }
  const out = due.slice(0, cfg.perColumn);
  // A quiet week of the season, and a question nobody has touched for a long time: ask it again.
  if (!out.length && when.week > 0) {
    const idle = b.stories.filter((s) => live(b, s, cfg) && ANSWERS[s.asks].length > 0 && weekOf(when) - weekOf(s.said ?? s.opened) >= cfg.bringBack);
    idle.sort((p, q) => weekOf(p.said ?? p.opened) - weekOf(q.said ?? q.opened) || at.get(p.id)! - at.get(q.id)!);
    const s = idle[0];
    if (s) { s.said = { ...when }; out.push({ story: s.id, why: 'back', facts: [], since: { ...when } }); }
  }
  return out;
}
