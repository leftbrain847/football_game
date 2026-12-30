/**
 * The writer's page, the part with no screen in it (the contract: src/league/writer/types.ts): which words of an item
 * are a player's name, and one man's story so far as it was printed, year by year. Nothing is worded here: every
 * sentence is one the writer already put in a column.
 */
import type { PlayerId } from '../../franchise';
import { weekWords } from '../../league/playweek';
import type { Column, Item, Thread, When } from '../../league/writer/types';

/** Story settings. */
export const STORY_CONFIG = {
  /** Lines of one year shown at once; the rest of that year is a tap away. The ones his thread stands on go first. */
  perYear: 4,
};

/** What the page needs to know of the writer. Whoever keeps the columns hands this over; null: nothing written yet. */
export interface WriterDesk {
  /** The writer's name, as it is signed. */
  writer: string;
  /** Everything in print for this team, oldest first. The last is the one on the Team page. */
  columns: readonly Column[];
  threads: readonly Thread[];
  /** A man's name as the columns write it (he may have left the league); null: not known. */
  nameOf: (id: PlayerId) => PersonName | null;
}
export interface PersonName { firstName: string; lastName: string }

/** A stretch of an item's words; `player` when it is his name. */
export interface TextPart { text: string; player?: PlayerId }

const LETTER = /[\p{L}\p{N}]/u;
/** `find` in `text` as whole words, from `from` on; −1: not there. */
function wordAt(text: string, find: string, from = 0): number {
  if (!find) return -1;
  for (let i = text.indexOf(find, from); i >= 0; i = text.indexOf(find, i + 1)) {
    if (!(i > 0 && LETTER.test(text[i - 1]!)) && !LETTER.test(text[i + find.length] ?? ' ')) return i;
  }
  return -1;
}

/**
 * The words of an item with each man's name marked, once: his full name where it stands, else his last name. A last
 * name two of the item's men share marks neither, since it can't say which is meant.
 */
export function nameParts(text: string, players: readonly PlayerId[], nameOf: WriterDesk['nameOf']): TextPart[] {
  const men = [...new Set(players)].flatMap((id) => { const n = nameOf(id); return n ? [{ id, ...n }] : []; });
  const spots: { at: number; end: number; id: PlayerId }[] = [];
  const free = (at: number, end: number): boolean => spots.every((s) => end <= s.at || at >= s.end);
  const mark = (id: PlayerId, words: string): boolean => {
    for (let at = wordAt(text, words); at >= 0; at = wordAt(text, words, at + 1)) {
      if (free(at, at + words.length)) { spots.push({ at, end: at + words.length, id }); return true; }
    }
    return false;
  };
  // Full names first, so a last name never takes a piece of another man's full name.
  const full = (m: PersonName): string => `${m.firstName} ${m.lastName}`.trim();
  const left = men.filter((m) => men.some((x) => x.id !== m.id && full(x) === full(m)) || !mark(m.id, full(m)));
  for (const m of left) if (!men.some((x) => x.id !== m.id && x.lastName === m.lastName)) mark(m.id, m.lastName);
  spots.sort((a, b) => a.at - b.at);
  const out: TextPart[] = [];
  let at = 0;
  for (const s of spots) {
    if (s.at > at) out.push({ text: text.slice(at, s.at) });
    out.push({ text: text.slice(s.at, s.end), player: s.id });
    at = s.end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** "Offseason", "Week 6", "Playoffs, round 2". */
export const whenWords = (w: When): string => (w.week === 0 ? 'Offseason' : weekWords(w.week));

export interface StoryLine { when: When; item: Item }
/** A year of his story: `lines` in the order they were printed, `more` the ones left out of them. Years with none are not listed. */
export interface StoryYear { year: number; lines: StoryLine[]; more: StoryLine[] }

/** What was printed about him, year by year, oldest first. A headline counts only where no item of its column has him. */
export function storyOf(desk: Pick<WriterDesk, 'columns' | 'threads'>, id: PlayerId, config = STORY_CONFIG): StoryYear[] {
  const threads = desk.threads.filter((t) => t.player === id);
  const own = new Set(threads.map((t) => t.id)), beats = new Set(threads.flatMap((t) => t.beats));
  const his = (i: Item): boolean => i.players.includes(id) || (i.thread !== undefined && own.has(i.thread));
  const onThread = (i: Item): boolean => (i.thread !== undefined && own.has(i.thread)) || i.facts.some((f) => beats.has(f));
  const years = new Map<number, StoryLine[]>();
  for (const c of desk.columns) {
    const items = c.items.filter(his), found = items.length ? items : [c.headline].filter(his);
    if (found.length) years.set(c.when.year, [...(years.get(c.when.year) ?? []), ...found.map((item) => ({ when: c.when, item }))]);
  }
  return [...years].sort(([a], [b]) => a - b).map(([year, all]) => {
    const first = [...all.filter((l) => onThread(l.item)), ...all.filter((l) => !onThread(l.item))].slice(0, config.perYear);
    const keep = new Set(first);
    return { year, lines: all.filter((l) => keep.has(l)), more: all.filter((l) => !keep.has(l)) };
  });
}
