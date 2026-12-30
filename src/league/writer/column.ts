/**
 * The week's column: which facts, stories and opinions make it, in what order, and in which words (words.ts). Pure:
 * the same facts and the same press memory give the same column.
 *
 * It says little on purpose: a headline and two or three items, about twenty seconds of reading. Whatever leads is what
 * a reader of this team would care about most (`Fact.weight`), told with the years behind it. A phrase used lately is
 * not used again (`Press.used`); when every way of saying a thing is worn, the thing goes unsaid.
 */
import { deriveSeed } from '../../franchise/seeds';
import type { PlayerId, TeamId } from '../../franchise/types';
import type { Column, Fact, Item, Take, Thread, When } from './types';
import { BACKGROUND, PHRASES, QUIET, slotsOf, TAKE_PHRASES, THREAD_PHRASES, type Phrase, type SlotSource } from './words';

/** Tuning. */
export interface ColumnConfig {
  /** The most items under a headline. */
  items: number;
  /** The most words in the whole column; an item that would pass it is left out (the first item always stays). About 230 are read a minute. */
  words: number;
  /** A phrase can't come back until this many columns have passed. */
  gap: number;
  /** A fact lighter than this isn't worth a line of its own. */
  floor: number;
  /** Added to a fact's weight when it is the newest beat of a story still open: the long stories are the point. */
  story: number;
  /** An opinion made or settled this week, as a weight among the facts. */
  take: { made: number; settled: number };
  /** A man named in the last column counts for this much less, so the column gets round the team. */
  again: number;
}

export const DEFAULT_COLUMN_CONFIG: ColumnConfig = {
  items: 3, words: 85, gap: 12, floor: 0.2, story: 0.15, take: { made: 0.45, settled: 0.65 }, again: 0.1,
};

/** How people and teams are called in print. */
export interface Names {
  /** Null: nobody by that id is known, and nothing is written about him. */
  player(id: PlayerId): { first: string; last: string } | null;
  /** The city. */
  team(id: TeamId): string;
}

/**
 * What the writer remembers of what was printed: when each phrase was last used, who the last column named, and the
 * line each open opinion was printed as, so owning up quotes the paper and not a paraphrase.
 */
export interface Press { n: number; used: Record<string, number>; named: PlayerId[]; said: Record<string, { when: When; text: string }> }
export const emptyPress = (): Press => ({ n: 0, used: {}, named: [], said: {} });

/** A week to write about. */
export interface Week {
  when: When;
  team: TeamId;
  /** This week's facts, any order. */
  facts: readonly Fact[];
  /** Any earlier fact a story or an opinion points at. */
  fact(id: string): Fact | undefined;
  threads: readonly Thread[];
  takes: readonly Take[];
  names: Names;
  /** The franchise's seed. */
  seed: number;
}

const sameWeek = (a: When, b: When): boolean => a.year === b.year && a.week === b.week;
const wordsIn = (s: string): number => s.split(/\s+/).filter(Boolean).length;
/** Sentence starts get their capital here, so a phrase may open with any slot. "St. Louis" is not a new sentence. */
const capitals = (s: string): string => s.replace(/(^|(?<!\bSt)[.?:] )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());

/** Something that could be printed: a fact, with the story it belongs to, or an opinion. */
interface Subject { weight: number; key: string; fact: Fact | null; thread: Thread | null; take: Take | null }

export function writeColumn(w: Week, press: Press, cfg: ColumnConfig = DEFAULT_COLUMN_CONFIG): { column: Column; press: Press } {
  const next: Press = { n: press.n + 1, used: { ...press.used }, named: [], said: { ...press.said } };
  const threadOf = (f: Fact): Thread | null => w.threads.find((t) => t.beats.includes(f.id)) ?? null;
  const subjects: Subject[] = [];
  for (const f of w.facts) {
    const thread = threadOf(f), told = f.players[0] !== undefined && press.named.includes(f.players[0]);
    subjects.push({ weight: f.weight + (thread ? cfg.story : 0) - (told ? cfg.again : 0), key: f.id, fact: f, thread, take: null });
  }
  for (const t of w.takes) {
    const made = sameWeek(t.made, w.when), settled = t.settled !== null && sameWeek(t.settled.when, w.when);
    // An opinion never printed can't be owned up to: there is nothing to quote.
    if (settled ? press.said[t.id] : made) subjects.push({ weight: settled ? cfg.take.settled : cfg.take.made, key: t.id, fact: null, thread: null, take: t });
  }
  subjects.sort((a, b) => b.weight - a.weight || (a.key < b.key ? -1 : 1));

  /** Men named in full so far: the first time a man is named he gets both names, after that the last. */
  const full = new Set<PlayerId>();
  const source = (s: Subject): SlotSource => ({
    when: w.when, team: w.team, fact: s.fact ?? w.fact(s.take?.because[0] ?? '') ?? null, thread: s.thread, take: s.take,
    first: s.thread ? w.fact(s.thread.beats[0]!) ?? null : null, by: (s.take?.settled?.by ?? []).map((id) => w.fact(id)).filter((f): f is Fact => !!f),
    printed: s.take ? press.said[s.take.id] ?? null : null, names: w.names,
  });

  /** The words for a subject from one list of phrases, or null when none fits or every one that does is worn. */
  const say = (list: readonly Phrase[], src: SlotSource, headline: boolean): string | null => {
    const slots = slotsOf(src, headline ? 'last' : (id) => (full.has(id) ? 'last' : 'full'));
    const fits = list.filter((p) => (!p.when || p.when(slots.raw)) && holes(p.text).every((k) => slots.text(k) !== null)
      && (next.used[p.id] === undefined || next.n - next.used[p.id]! > cfg.gap));
    if (!fits.length) return null;
    // The least lately used; among equals the seed and the subject decide.
    const last = (p: Phrase): number => next.used[p.id] ?? 0;
    const draw = (p: Phrase): number => deriveSeed(w.seed, 'writer', w.when.year, w.when.week, p.id);
    const p = [...fits].sort((a, b) => last(a) - last(b) || draw(a) - draw(b))[0]!;
    next.used[p.id] = next.n;
    return capitals(p.text.replace(HOLE, (_, k: string) => slots.text(k)!));
  };

  const item = (s: Subject, text: string, extra: readonly Fact[] = []): Item => {
    const src = source(s), facts = [...new Set([...(src.fact ? [src.fact.id] : []), ...extra.map((f) => f.id), ...src.by.map((f) => f.id)])];
    const players = [...new Set([...(src.fact?.players.slice(0, 1) ?? []), ...(s.take?.about ? [s.take.about] : [])])];
    return { text, facts, ...(s.thread ? { thread: s.thread.id } : {}), ...(s.take ? { take: s.take.id } : {}), players };
  };
  const headlines = (s: Subject): readonly Phrase[] => (s.take ? TAKE_PHRASES : [...(s.thread ? THREAD_PHRASES : []), ...PHRASES]).filter((p) => p.at === 'headline' && onIt(p, s));
  const lines = (s: Subject): readonly Phrase[] => (s.take ? TAKE_PHRASES : PHRASES).filter((p) => p.at === 'item' && onIt(p, s));

  /** A subject told in full: what happened, then (for a story) the years behind it. */
  const tell = (s: Subject): Item | null => {
    const src = source(s), main = say(lines(s), src, false);
    if (main === null) return null;
    const extra: Fact[] = [], parts = [main];
    for (const id of src.fact?.players.slice(0, 1) ?? []) full.add(id);
    if (s.take?.about) full.add(s.take.about);
    if (s.thread && src.first && s.fact && src.first.id !== s.fact.id) {
      const told = say(THREAD_PHRASES.filter((p) => p.at === 'item' && onIt(p, s)), src, false) ?? say(BACKGROUND.filter((p) => p.on === src.first!.kind), src, false);
      if (told) { parts.push(told); extra.push(src.first); }
    }
    return item(s, parts.join(' '), extra);
  };

  let headline: Item | null = null;
  const items: Item[] = [], told = new Set<PlayerId>();
  let count = 0;
  for (const s of subjects) {
    if (items.length >= cfg.items) break;
    if (s.fact && s.fact.weight < cfg.floor && items.length) continue;
    const who = s.take ? s.take.about : s.fact?.players[0];
    if (who && (told.has(who) || !w.names.player(who))) continue;
    const top = headline === null ? say(headlines(s), source(s), true) : null;
    const it = tell(s);
    if (!it) continue;
    const size = wordsIn(it.text) + (top ? wordsIn(top) : 0);
    if (items.length && count + size > cfg.words) continue;
    if (top) headline = item(s, top);
    items.push(it);
    count += size;
    if (who) told.add(who);
    if (s.take && !s.take.settled) next.said[s.take.id] = { when: w.when, text: it.text };
    if (s.take?.settled) delete next.said[s.take.id];
  }
  if (!headline) {
    const s: Subject = { weight: 0, key: '', fact: null, thread: null, take: null };
    headline = { text: say(QUIET, source(s), true) ?? 'Nothing to add this week', facts: [], players: [] };
  }
  next.named = [...told];
  return { column: { when: w.when, headline, items }, press: next };
}

/** `{slot}`, or `{slot#noun}` for a count with its noun ("three games"). */
export const HOLE = /\{([^}]+)\}/g;
const holes = (text: string): string[] => [...text.matchAll(HOLE)].map((m) => m[1]!);
const onIt = (p: Phrase, s: Subject): boolean => p.on === (s.take ? s.take.kind : p.at === 'headline' && s.thread && THREAD_PHRASES.includes(p) ? s.thread.kind : THREAD_PHRASES.includes(p) ? s.thread?.kind : s.fact?.kind);
