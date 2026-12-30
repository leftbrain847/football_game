/**
 * The week's column: which facts, stories and opinions make it, in what order, and in which words (words.ts). Pure:
 * the same facts and the same press memory give the same column.
 *
 * It says little on purpose: a headline and two or three items, about twenty seconds of reading. Whatever leads is what
 * a reader of this team would care about most (`Fact.weight`). What happened to one man is one item, however many facts
 * it is, and so is the game with all that hangs on it. A phrase used lately is not used again (`Press.used`); when
 * every way of saying a thing is worn, the thing goes unsaid.
 */
import { deriveSeed } from '../../franchise/seeds';
import type { PlayerId } from '../../franchise/types';
import type { Column, Fact, Item, When } from './types';
import { pairsOf } from './pairs';
import { nameOf, PHRASES, slotsOf, type Phrase, type Place, type Raw } from './words';

/** Tuning. */
export interface ColumnConfig {
  /** The most items under a headline. */
  items: number;
  /** The most words in the whole column; an item that would pass it is left out (the first always stays). About 230 are read a minute. */
  words: number;
  /** A phrase can't come back until this many columns have passed. */
  gap: number;
  /** A subject lighter than this isn't worth a line of its own, unless there is nothing else. */
  floor: number;
  /** Taken off a plain game's weight, so what a man did in it leads. */
  score: number;
  /** Added to a man's weight in a week his story is to be spoken of. */
  story: number;
  /** A man named in the last column counts for this much less, so the column gets round the team. */
  again: number;
  /** The same point about the same man (how he came, what he is paid) is made again only after this many columns, about a season. */
  told: number;
}

export const DEFAULT_COLUMN_CONFIG: ColumnConfig = { items: 3, words: 75, gap: 12, floor: 0.25, score: 0.25, story: 0.25, again: 0.1, told: 20 };

/** What the writer remembers of what was printed: when each phrase was last used, when each point was last made about each man (`id:point`), and who the last column named. */
export interface Press { n: number; used: Record<string, number>; told: Record<string, number>; named: PlayerId[] }
export const emptyPress = (): Press => ({ n: 0, used: {}, told: {}, named: [] });

/** A week to write about. */
export interface Week {
  when: When;
  /** Our team's city. */
  city: string;
  /** This week's facts, any order. */
  facts: readonly Fact[];
  /** The team's facts so far, any order: what the week is held up against. This season's and each man's own matter most. */
  past?: readonly Fact[];
  /** The franchise's seed. */
  seed: number;
}

const wordsIn = (s: string): number => s.split(/\s+/).filter(Boolean).length;
/** The small repairs a filled-in phrase needs: "a 8–2" and the capital that starts a sentence ("St. Louis" starts none). */
const tidy = (s: string): string => s.replace(/\b([Aa]) (?=(?:8|11|18)(?!\d)|8\d|[aeiou])/g, '$1n ').replace(/(^|(?<!\bSt)[.?] )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
interface Said { text: string; facts: string[]; alone: boolean }
/** Phrases that give the week's score away. */
const SCORES = /\{(?:result|hi|gHi|us)\}/;
/** The values a phrase stands on: its slots, and what its condition looks at. */
function readsOf(p: Phrase, raw: Raw): string[] {
  const seen = [...p.text.matchAll(HOLE)].flatMap((m) => { const k = m[1]!.split('#')[0]!; return PARTS[k] ?? [k]; });
  p.when?.(new Proxy(raw, { get: (o, k: string) => { seen.push(k); return o[k]; } }));
  return seen;
}
/** Slots made of others. */
const PARTS: Readonly<Record<string, readonly string[]>> = { result: ['gHi'], at: ['home'], lyUnits: ['lyN'], bestUnits: ['bestN'], timesNth: ['times'] };
/** `{slot}`, or `{slot#noun}`. */
const HOLE = /\{([^}]+)\}/g;

/** Everything about one man this week, or about the team; the first fact leads. */
interface Subject { weight: number; who: PlayerId | null; facts: Fact[] }

/** The team's facts that can only follow the game, never lead an item when there was one. */
const RIDES = new Set(['streak', 'first_place', 'rematch', 'playoffs']);

function subjectsOf(w: Week, press: Press, cfg: ColumnConfig): Subject[] {
  const by = new Map<string, Subject>();
  for (const f of [...w.facts].sort((a, b) => b.weight - a.weight || (a.id < b.id ? -1 : 1))) {
    const who = f.players[0] ?? null, key = who ?? '', s = by.get(key);
    if (who && !nameOf(f)) continue;
    if (s) s.facts.push(f);
    else by.set(key, { weight: f.weight - (who && press.named.includes(who) ? cfg.again : 0), who, facts: [f] });
  }
  // The page over the column has the score: a man leads when one did anything, unless the season hung on the game.
  const team = by.get('');
  if (team && team.facts.every((f) => f.kind === 'game' && f.data['round'] === undefined)) team.weight -= cfg.score;
  return [...by.values()].sort((a, b) => b.weight - a.weight || ((a.who ?? '') < (b.who ?? '') ? -1 : 1));
}

/** The week's column, or null when there is nothing to print: a week of the offseason or the playoffs the team had no part in. */
export function writeColumn(w: Week, press: Press, cfg: ColumnConfig = DEFAULT_COLUMN_CONFIG): { column: Column | null; press: Press } {
  const now = press.n + 1, used = { ...press.used }, told = { ...press.told }, all = [...new Map([...(w.past ?? []), ...w.facts].map((f) => [f.id, f])).values()];
  /** The score is in the column already. */
  let said = false;

  /** One phrase for a fact, the least lately used that fits; null when none does or all that do are worn. */
  const say = (f: Fact | null, on: string, at: Place, full: boolean): Said | null => {
    const pairs = f ? pairsOf(f, all) : { raw: {}, from: {} }, slots = slotsOf(f, w.city, full, { ...pairs.raw, said });
    const point = (p: Phrase): string | null => (p.point ? `${f?.players[0] ?? 'team'}:${p.point}` : null);
    const fresh = (p: Phrase): boolean => { const k = point(p); return k === null || told[k] === undefined || now - told[k]! > cfg.told; };
    const fits = PHRASES.filter((p) => p.on === on && p.at === at && (used[p.id] === undefined || now - used[p.id]! > cfg.gap)
      && fresh(p) && (!p.when || p.when(slots.raw)) && [...p.text.matchAll(HOLE)].every((m) => slots.text(m[1]!) !== null));
    if (!fits.length) return null;
    // Two facts together say more than one, so a phrase that joins goes first; then the least lately used.
    const joined = (p: Phrase): string[] => { const seen = new Set<string>(); for (const k of readsOf(p, slots.raw)) for (const id of pairs.from[k] ?? []) seen.add(id); return [...seen]; };
    const rich = (p: Phrase): number => (joined(p).length || p.join ? 1 : 0);
    const order = (p: Phrase): number => deriveSeed(w.seed, 'writer', w.when.year, w.when.week, p.id);
    const p = fits.sort((a, b) => rich(b) - rich(a) || (used[a.id] ?? 0) - (used[b.id] ?? 0) || order(a) - order(b))[0]!;
    used[p.id] = now;
    const k = point(p);
    if (k) told[k] = now;
    if (SCORES.test(p.text)) said = true;
    return { text: tidy(p.text.replace(HOLE, (_, k: string) => slots.text(k)!)), facts: [...(f ? [f.id] : []), ...joined(p).filter((id) => id !== f?.id)], alone: p.alone === true };
  };

  /** A subject told: its first fact in full, then one more thing about him or the game, then (when due) how he came. */
  const tell = (s: Subject): Item | null => {
    const parts: string[] = [], facts: string[] = [];
    let lead: Fact | undefined, alone = false;
    for (const f of s.facts) {
      if (lead && f.kind === lead.kind) continue;
      if (!lead && RIDES.has(f.kind) && s.facts.some((x) => x.kind === 'game')) continue;
      const text = say(f, f.kind, lead ? 'also' : 'item', !lead);
      if (text === null) continue;
      parts.push(text.text);
      facts.push(...text.facts);
      if (lead || text.alone) { lead ??= f; alone = text.alone; break; }
      lead = f;
    }
    // What was heavier than the game but rides on it still gets its turn.
    if (lead && !alone && parts.length === 1) for (const f of s.facts) {
      if (f === lead || f.kind === lead.kind || !RIDES.has(f.kind)) continue;
      const text = say(f, f.kind, 'also', false);
      if (text !== null) { parts.push(text.text); facts.push(...text.facts); break; }
    }
    if (!lead) return null;
    if (s.who && !alone && parts.length === 1 && !FRESH.has(lead.kind)) {
      const text = say(lead, String(lead.data['how']), 'past', false);
      if (text !== null) { parts.push(text.text); facts.push(...text.facts); }
    }
    return { text: parts.join(' '), facts: [...new Set(facts)], players: s.who ? [s.who] : [] };
  };
  const headlineOf = (s: Subject, item: Item): Item | null => {
    for (const f of s.facts) {
      if (!item.facts.includes(f.id)) continue;
      const text = say(f, f.kind, 'headline', false);
      if (text !== null) return { text: text.text, facts: text.facts, players: item.players };
    }
    return null;
  };

  let headline: Item | null = null, size = 0;
  const items: Item[] = [], named: PlayerId[] = [];
  for (const s of subjectsOf(w, press, cfg)) {
    if (items.length >= cfg.items || (items.length && s.weight < cfg.floor)) break;
    const before = { ...used }, points = { ...told }, had: boolean = said, item: Item | null = tell(s), more = item ? wordsIn(item.text) : 0;
    if (!item || (items.length && size + more > cfg.words)) { restore(used, before); restore(told, points); said = had; continue; }
    headline ??= headlineOf(s, item);
    if (headline && !items.length) size += wordsIn(headline.text);
    size += more;
    items.push(item);
    if (s.who) named.push(s.who);
  }
  if (!headline && !(w.when.week > 0 && w.when.week < 100)) return { column: null, press };
  headline ??= { text: say(null, 'quiet', 'headline', false)?.text ?? 'No news', facts: [], players: [] };
  return { column: { when: w.when, headline, items }, press: { n: now, used, told, named } };
}

/** Facts that already say how he came. */
const FRESH = new Set(['drafted', 'signed', 'traded_for', 'tenure', 'left']);

function restore(to: Record<string, number>, was: Record<string, number>): void {
  for (const k of Object.keys(to)) if (!(k in was)) delete to[k]; else to[k] = was[k]!;
}
