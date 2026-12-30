/**
 * The writer's page, the part with no screen in it (the contract: src/league/writer/types.ts): which words of an item
 * are a player's name, and one man's story so far as it was printed, year by year. Nothing is worded here: every
 * line is one the writer already put in a column. Only the questions his story asked, and how the seasons answered them
 * (`Story.turns`, src/league/writer/threads.ts), get a few set words here.
 */
import type { PlayerId } from '../../franchise';
import { weekWords } from '../../league/playweek';
import type { Answer, Question, Turn } from '../../league/writer/threads';
import type { Column, Item, Thread, When } from '../../league/writer/types';

/** Story settings. */
export const STORY_CONFIG = {
  /** Lines of one year shown at once; the rest of that year is a tap away. The ones his thread stands on go first. */
  perYear: 4,
};

/** What the page needs to know of the writer. Whoever keeps the columns hands this over; null: nothing written yet. */
export interface WriterPage {
  /** The writer's name, as it is signed. */
  writer: string;
  /** Everything in print for this team, oldest first. The last is the one on the Team page. */
  columns: readonly Column[];
  /** The stories followed; `turns` are the questions each has asked, when they are kept. */
  threads: readonly DeskThread[];
  /** A man's name as the columns write it (he may have left the league); null: not known. */
  nameOf: (id: PlayerId) => PersonName | null;
}
export type DeskThread = Thread & { turns?: readonly Turn[] };
export interface PersonName { first: string; last: string }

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
export function nameParts(text: string, players: readonly PlayerId[], nameOf: WriterPage['nameOf']): TextPart[] {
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
  const full = (m: PersonName): string => `${m.first} ${m.last}`.trim();
  const left = men.filter((m) => men.some((x) => x.id !== m.id && full(x) === full(m)) || !mark(m.id, full(m)));
  for (const m of left) if (!men.some((x) => x.id !== m.id && x.last === m.last)) mark(m.id, m.last);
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
/** A question his story asked and what came of it. */
export interface StoryTurn { asks: string; answer: string }
/** A year of his story: `lines` in the order they were printed, `more` the ones left out of them, `turns` what the year settled. Years with nothing are not listed. */
export interface StoryYear { year: number; lines: StoryLine[]; more: StoryLine[]; turns: StoryTurn[] }
export interface ManStory {
  years: StoryYear[];
  /** The question he is still under, or null. */
  open: string | null;
  /** How it ended ("He retired in 2036."), or null: it goes on. */
  ended: string | null;
}

/** The questions in words; null: one nobody settles, so it isn't put to a reader. */
const ASKS: Readonly<Record<Question, string | null>> = {
  can_he_keep_it: 'Can he keep the job?', will_it_ever_come: 'Will he ever be a starter?', was_it_right: 'Was it right to keep him?', will_he_be_back: 'Will he be back?',
  is_he_the_same: 'Is he the same after the injury?', how_long: null, how_long_together: null, what_next: null,
};
/** `overtaken` has no words: something bigger came first, and the next question says what. */
const ANSWER_WORDS: Readonly<Record<Answer, string | null>> = {
  kept_it: 'He kept it.', lost_it: 'He lost the job.', it_came: 'He became one.', right: 'It was.', wrong: 'It wasn’t.', came_back: 'He came back.', same: 'He was.', not_quite: 'Not quite.',
  never: 'He was gone before anyone knew.', overtaken: null,
};
const ENDED: Readonly<Record<string, string>> = { retired: 'He retired', let_go: 'The team let him go', walked: 'His contract ran out and he left', traded: 'He was traded', left: 'He left the team' };

/** A signing is asked about as one (`big_signing`, a shape lane WT is adding: compared as text until it is in the type). */
const asksOf = (t: Turn): string | null => (t.asks === 'was_it_right' && (t.kind as string) === 'big_signing' ? 'Was it right to sign him?' : ASKS[t.asks]);

/** What was printed about him, year by year, oldest first. A headline counts only where no item of its column has him. */
export function storyOf(desk: Pick<WriterPage, 'columns' | 'threads'>, id: PlayerId, config = STORY_CONFIG): ManStory {
  const threads = desk.threads.filter((t) => t.player === id);
  const own = new Set(threads.map((t) => t.id)), beats = new Set(threads.flatMap((t) => t.beats));
  const his = (i: Item): boolean => i.players.includes(id) || (i.thread !== undefined && own.has(i.thread));
  const onThread = (i: Item): boolean => (i.thread !== undefined && own.has(i.thread)) || i.facts.some((f) => beats.has(f));
  const years = new Map<number, { all: StoryLine[]; turns: StoryTurn[] }>();
  const at = (year: number): { all: StoryLine[]; turns: StoryTurn[] } => { const y = years.get(year) ?? { all: [], turns: [] }; years.set(year, y); return y; };
  for (const c of desk.columns) {
    const items = c.items.filter(his), found = items.length ? items : [c.headline].filter(his);
    if (found.length) at(c.when.year).all.push(...found.map((item) => ({ when: c.when, item })));
  }
  for (const t of threads.flatMap((x) => x.turns ?? [])) {
    const asks = asksOf(t), answer = t.answer && ANSWER_WORDS[t.answer.how];
    if (t.answer && asks && answer) at(t.answer.when.year).turns.push({ asks, answer });
  }
  const last = threads.at(-1), turn = last?.turns?.at(-1), end = last?.closed ? ENDED[last.closed.how] : undefined;
  return {
    years: [...years].sort(([a], [b]) => a - b).map(([year, { all, turns }]) => {
      const keep = new Set([...all.filter((l) => onThread(l.item)), ...all.filter((l) => !onThread(l.item))].slice(0, config.perYear));
      return { year, lines: all.filter((l) => keep.has(l)), more: all.filter((l) => !keep.has(l)), turns };
    }),
    open: last && !last.closed && turn && !turn.answer ? asksOf(turn) : null,
    ended: end ? `${end} in ${last!.closed!.when.year}.` : null,
  };
}
