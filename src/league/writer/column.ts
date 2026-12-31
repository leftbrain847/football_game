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
import { ordinalWords } from '../../franchise/career/milestones';
import type { StatKey } from '../../franchise/career/stats';
import type { PlayerId } from '../../franchise/types';
import { DOUBTS } from './takes';
import type { Mention, Story } from './threads';
import type { Column, Fact, Item, Take, When } from './types';
import { DEFAULT_PAIR_CONFIG, pairsOf, type Pairs } from './pairs';
import { lastOf, nameOf, PHRASES, record, slotsOf, type Phrase, type Place, type Raw } from './words';
import { YEARS } from './words_years';

const BANK: readonly Phrase[] = [...PHRASES, ...YEARS];

/** Tuning. */
export interface ColumnConfig {
  /** The most items under a headline. */
  items: number;
  /** The most words in the whole column; an item that would pass it is left out (the first always stays). About 230 are read a minute. */
  words: number;
  /** The longest headline, in words. */
  headline: number;
  /** A phrase can't come back until this many columns have passed. */
  gap: number;
  /** A story printed this often is one a reader followed: when its man is simply gone, that is told. */
  followed: number;
  /** Under the first item, one fact by itself is a box score: it needs this much weight to run (docs/decisions/the_writer_read.md). */
  single: number;
  /** A subject lighter than this isn't worth a line of its own, unless there is nothing else. */
  floor: number;
  /** Taken off a plain game's weight, so what a man did in it leads. */
  score: number;
  /** Added to a man's weight in a week his story is to be spoken of: `turn` when it takes one, `beat` when it goes on or is asked again. */
  story: { turn: number; beat: number };
  /** In season, a second subject runs only when it weighs this share of the first: two lines about one thing beat three about three. */
  near: number;
  /** The weight of an opinion the week it is made, and the week it is settled: owning up comes near the top. `summer`: a new one comes no later than this in the summer's column. */
  take: { made: number; settled: number; summer: number };
  /** What a fact's kind takes off or leaves of its weight: housekeeping never leads a week in which something happened. */
  worth: Readonly<Record<string, number>>;
  /** What a playoff game weighs: the season hangs on it, so it comes before what any man did in it. */
  playoff: number;
  final: number;
  /** A title leads whatever else the day held. */
  title: number;
  /** The year's verdicts (in the playoffs or not, and the look back at its end): before any man, behind only the final itself. */
  season: number;
  /** Added to the season of a man who led the league. */
  led: number;
  /** What a new quarterback weighs: behind only a title and a farewell. */
  quarterback: number;
  /** After `days` of the kind in a season, one that isn't his best nor in the league's top `rank` that week `keeps` this share of its weight. */
  usual: { days: number; rank: number; keeps: number };
  /** The summer has more to tell than a week. `kept`: the most men who only signed again; the draft and who left need room too. */
  summer: { items: number; words: number; kept: number };
  /** A followed man who goes leads the column after this many seasons here; before that he is one of the summer's moves. */
  farewell: number;
  /** What a first-round pick's weight is raised by: who the team chose is the summer's news. */
  firstRound: number;
  /** A man named in the last column counts for this much less, so the column gets round the team. */
  again: number;
  /** The same point about the same man (how he came, what he is paid) is made again only after this many columns, about two seasons. */
  told: number;
}

export const DEFAULT_COLUMN_CONFIG: ColumnConfig = { items: 3, words: 75, headline: 9, gap: 12, floor: 0.36, single: 0.6, followed: 2, score: 0.25, story: { turn: 0.45, beat: 0.25 }, near: 0.8, take: { made: 0.45, settled: 0.75, summer: 3 }, worth: { lost_job: 0.6, contract_year: 0.6, moved: 0.8, won_job: 0.85, stand_in: 0.8 },
  playoff: 0.95, final: 1.5, title: 1.6, season: 1.3, led: 0.3, quarterback: 0.98, usual: { days: 2, rank: 3, keeps: 0.5 }, summer: { items: 4, words: 110, kept: 2 }, farewell: 3, firstRound: 1.5,
  again: 0.1, told: 40 };

/** What the writer remembers of what was printed: when each phrase was last used, when each point was last made about each man (`id:point`), and who the last column named. */
export interface Press { n: number; used: Record<string, number>; told: Record<string, number>; named: PlayerId[]; /** The opinion as it ran, by take id, until it is settled: owning up quotes the paper. */ said: Record<string, { when: When; line: string }>; /** How often each story has been in print: only a man the reader followed is asked after. */ stories: Record<string, number> }
export const emptyPress = (): Press => ({ n: 0, used: {}, told: {}, named: [], said: {}, stories: {} });

/** A week to write about. */
export interface Week {
  when: When;
  /** Our team's city. */
  city: string;
  /** This week's facts, any order. */
  facts: readonly Fact[];
  /** The team's facts so far, any order: what the week is held up against. This season's and each man's own matter most. */
  past?: readonly Fact[];
  /** The stories followed, and which of them to speak of now (threads.ts `followStories`). */
  book?: { stories: readonly Story[]; table: readonly Mention[] };
  /** The writer's opinions, open and settled (takes.ts `takesThrough`). */
  takes?: readonly Take[];
  /** The franchise's seed. */
  seed: number;
}

/**
 * A phrase filled in from a fact, or null when it doesn't fit: a slot has nothing in it, or its words would not be true.
 * `extra` is laid over the fact's own data and what `pairs` found.
 */
export function fill(p: Phrase, f: Fact | null, city: string, full: boolean, pairs: Pairs, extra: Raw = {}): Said | null {
  const slots = slotsOf(f, city, full, { ...pairs.raw, ...extra });
  if ((p.when && !p.when(slots.raw)) || [...p.text.matchAll(HOLE)].some((m) => slots.text(m[1]!) === null)) return null;
  const joined = [...new Set(readsOf(p, slots.raw).flatMap((k) => pairs.from[k] ?? []))].filter((id) => id !== f?.id);
  return { text: tidy(p.text.replace(HOLE, (_, k: string) => slots.text(k)!)), facts: [...(f ? [f.id] : []), ...joined], pairs: p.join === true || readsOf(p, slots.raw).some((k) => pairs.from[k] && !SCORE_ONLY.has(k)) ? 2 : joined.length ? 1 : 0, alone: p.alone === true };
}

const wordsIn = (s: string): number => s.split(/\s+/).filter(Boolean).length;
/** The small repairs a filled-in phrase needs: "a 8–2" and the capital that starts a sentence ("St. Louis" starts none). */
const tidy = (s: string): string => s.replace(/\b([Aa]) (?=(?:8|11|18)(?!\d)|8\d|[aeiou])/g, '$1n ').replace(/(^|(?<!\bSt)[.?] )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
/** Words, the facts under them, how much they put together (2: two things worth knowing, 1: only the score beside it, 0: one fact), and whether nothing may follow them. */
interface Said { text: string; facts: string[]; pairs: 0 | 1 | 2; alone: boolean }
/** Values that only place a day in its game: not a second fact worth a line. */
const SCORE_ONLY = new Set(['gHi', 'gLo', 'gWon', 'gTie', 'home']);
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
interface Subject { weight: number; who: PlayerId | null; facts: Fact[]; story?: Story; mention?: Mention; take?: Take }

const same = (a: When, b: When): boolean => a.year === b.year && a.week === b.week;

/** The team's facts that can only follow the game, never lead an item when there was one. */
const RIDES = new Set(['streak', 'first_place', 'rematch']);

function subjectsOf(w: Week, press: Press, cfg: ColumnConfig): Subject[] {
  const by = new Map<string, Subject>();
  // His day against his own year: once a man has a few, only his best of the year or one of the league's best that week is news.
  const ordinary = (f: Fact): boolean => {
    if (f.kind !== 'big_game' || Number(f.data['rank']) <= cfg.usual.rank) return false;
    const his = (w.past ?? []).filter((x) => x.kind === 'big_game' && x.players[0] === f.players[0] && x.when.year === f.when.year && x.when.week < f.when.week && x.data['st'] === f.data['st']);
    return his.length >= cfg.usual.days && his.some((x) => Number(x.data['n']) >= Number(f.data['n']));
  };
  const worth = (f: Fact): number => (f.kind === 'champion' ? cfg.title : f.kind === 'season' || f.kind === 'playoffs' ? cfg.season : f.kind === 'game' && f.data['round'] !== undefined ? (f.data['final'] === true ? cfg.final : cfg.playoff) : newPasser(f) ? cfg.quarterback : (f.kind === 'player_season' && f.data['rank'] === 1 ? cfg.led : 0) + f.weight * (cfg.worth[f.kind] ?? 1) * (f.kind === 'drafted' && f.data['round'] === 1 ? cfg.firstRound : 1) * (ordinary(f) ? cfg.usual.keeps : 1));
  const newPasser = (f: Fact): boolean => (f.kind === 'won_job' && f.data['slot'] === 'QB') || ((f.kind === 'signed' || f.kind === 'traded_for') && f.data['pos'] === 'QB' && f.data['starts'] === true);
  // Once the season is over a short absence keeps nobody out of anything.
  const over = w.facts.some((f) => f.kind === 'season' || f.kind === 'champion' || (f.kind === 'playoffs' && f.data['made'] === false) || (f.kind === 'game' && f.data['round'] !== undefined && f.data['won'] === false));
  const moot = (f: Fact): boolean => over && (f.kind === 'return' || (f.kind === 'injury' && f.data['seasonEnding'] !== true));
  for (const [f, weight] of w.facts.filter((f) => !moot(f)).map((f) => [f, worth(f)] as const).sort((a, b) => b[1] - a[1] || (a[0].id < b[0].id ? -1 : 1))) {
    // A team's fact may list men (a title, its starters); a man's always carries his name.
    const who = nameOf(f.data) ? f.players[0] ?? null : null, key = who ?? (f.kind === 'season' ? 'season' : ''), s = by.get(key);
    if (s) s.facts.push(f);
    else by.set(key, { weight: weight - (who && press.named.includes(who) ? cfg.again : 0), who, facts: [f] });
  }
  // The page over the column has the score: a man leads when one did anything, unless the season hung on the game.
  const team = by.get('');
  if (team && team.facts.every((f) => f.kind === 'game' && f.data['round'] === undefined)) team.weight -= cfg.score;
  for (const m of w.book?.table ?? []) {
    const story = w.book!.stories.find((x) => x.id === m.story), s = story?.player ? by.get(story.player) : undefined;
    if (!story) continue;
    const extra = m.why === 'back' || m.why === 'beat' ? cfg.story.beat : cfg.story.turn;
    // Nobody recorded him going: the story ends all the same, and in print.
    if (m.why === 'closed' && story.player && story.closed?.how === ('faded' as string)) {
      if ((press.stories[story.id] ?? 0) < cfg.followed) continue; by.set(story.player, { weight: 1, who: story.player, facts: [], story, mention: m }); continue; }
    if (s) Object.assign(s, { story, mention: m, weight: s.weight + (m.why === 'closed' ? (Number(s.facts[0]?.data['seasons'] ?? cfg.farewell) >= cfg.farewell ? 1 : 0) : extra) });
    // A group's end is told with the man who left it; a question asked again stands alone.
    else if (!story.player && m.why === 'closed') { const f = w.facts.find((x) => m.facts.includes(x.id) && (x.kind === 'left' || x.kind === 'retired')), t = f && by.get(f.players[0] ?? ''); if (t && !t.story) Object.assign(t, { story, mention: m, weight: t.weight + extra }); }
    else if (m.why === 'back' || (!story.player && m.why === 'opened')) by.set(`story:${story.id}`, { weight: extra + cfg.floor, who: story.player, facts: [], story, mention: m });
  }
  for (const t of w.takes ?? []) {
    const settled = t.settled !== null && same(t.settled.when, w.when) && press.said[t.id] !== undefined;
    if (!settled && (t.settled !== null || !same(t.made, w.when))) continue;
    const his = t.about ? by.get(t.about) : undefined;
    // One item a man: owning up comes before his story, and his story before a new opinion.
    if (his?.story && !settled) continue;
    if (t.about) by.delete(t.about);
    by.set(`take:${t.id}`, { weight: settled ? cfg.take.settled : Math.max(cfg.take.made, his?.weight ?? 0), who: t.about, facts: [], take: t });
  }
  const out = [...by.values()].sort((a, b) => b.weight - a.weight || ((a.who ?? '') < (b.who ?? '') ? -1 : 1));
  // What he put in print is answered in print: an opinion just settled comes right behind the lead, however full the week.
  const [lead, ...rest] = out, owed = rest.filter((s) => s.take?.settled);
  const order = lead && owed.length ? [lead, ...owed, ...rest.filter((s) => !owed.includes(s))] : out;
  // The summer is when he looks years ahead: a new opinion has a place among its moves, though no news stands behind it.
  const i = order.findIndex((s) => s.take && !s.take.settled);
  if (w.when.week === 0 && i >= cfg.take.summer) order.splice(cfg.take.summer - 1, 0, ...order.splice(i, 1));
  return order;
}

/** The week's column, or null when there is nothing to print: a week of the offseason or the playoffs the team had no part in. */
export function writeColumn(w: Week, press: Press, cfg: ColumnConfig = DEFAULT_COLUMN_CONFIG): { column: Column | null; press: Press } {
  const now = press.n + 1, used = { ...press.used }, told = { ...press.told }, all = [...new Map([...(w.past ?? []), ...w.facts].map((f) => [f.id, f])).values()];
  const byId = new Map(all.map((f) => [f.id, f]));
  /** The score is in the column already. */
  let said = false;
  const items: Item[] = [], named: PlayerId[] = [];

  /** Men on these pages who share a last name, by their full names. */
  const shared = new Set<string>(), lasts = new Map<string, Set<string>>();
  for (const f of all) { const who = f.when.year >= w.when.year - 1 && f.players[0] ? nameOf(f.data) : null; if (who) lasts.set(who.last, (lasts.get(who.last) ?? new Set()).add(who.full)); }
  for (const names of lasts.values()) if (names.size > 1) for (const x of names) shared.add(x);

  /** One phrase for a fact, the least lately used that fits; null when none does or all that do are worn. */
  const say = (f: Fact | null, on: string, at: Place, full: boolean, extra: Raw = {}): Said | null => {
    const pairs: Pairs = f ? pairsOf(f, all) : { raw: {}, from: {} }, given = { said, first: !items.length, shared: !!f && shared.has(String(f.data['name']).trim()), ...extra };
    const point = (p: Phrase): string | null => (p.point ? `${f?.players[0] ?? 'team'}:${p.point}` : null);
    const fits = BANK.flatMap((p) => {
      const k = point(p);
      if (p.on !== on || p.at !== at || (used[p.id] !== undefined && now - used[p.id]! <= (p.rest ?? cfg.gap)) || (k && told[k] !== undefined && now - told[k]! <= cfg.told)) return [];
      const text = fill(p, f, w.city, full, pairs, given);
      return text && !(at === 'headline' && wordsIn(text.text) > cfg.headline) ? [{ p, text }] : [];
    });
    if (!fits.length) return null;
    // Two facts together say more than one, so a phrase that joins goes first; then the least lately used.
    const order = (p: Phrase): number => deriveSeed(w.seed, 'writer', w.when.year, w.when.week, p.id);
    const { p, text } = fits.sort((a, b) => b.text.pairs - a.text.pairs || (used[a.p.id] ?? 0) - (used[b.p.id] ?? 0) || order(a.p) - order(b.p))[0]!;
    used[p.id] = now;
    const k = point(p);
    if (k) told[k] = now;
    if (SCORES.test(p.text)) said = true;
    return text;
  };

  const factOf = (ids: readonly string[]): Fact | null => { for (let i = ids.length - 1; i >= 0; i--) { const f = byId.get(ids[i]!); if (f) return f; } return null; };
  /** The lines opinions ran as; those of opinions no longer held are let go. */
  const printed = Object.fromEntries(Object.entries(press.said).filter(([id]) => w.takes?.some((t) => t.id === id)));

  /** Was the writer here for every game of these seasons? */
  const sawSince = (from: number, to: number): boolean => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i).every((y) => {
    const end = all.find((f) => f.kind === 'season' && f.when.year === y);
    return end !== undefined && all.filter((f) => f.kind === 'game' && f.when.year === y && f.when.week < 100).length === Number(end.data['w']) + Number(end.data['l']) + Number(end.data['t']);
  });
  /** What a story's sentence may say besides his news. */
  const storyRaw = (s: Story, m: Mention): Raw => {
    const turn = m.why === 'answered' ? [...s.turns].reverse().find((t) => t.answer && same(t.answer.when, m.since)) : s.turns[s.turns.length - 1];
    const his = all.filter((f) => f.kind === 'player_season' && f.players[0] === s.player).sort((a, b) => b.when.year - a.when.year);
    let rows = 0;
    for (const f of his) { if (Number(f.data['starts']) * 2 < Number(f.data['of']) || (rows && f.when.year !== his[rows - 1]!.when.year - 1)) break; rows++; }
    // The seasons a line of men had played side by side when somebody noticed.
    const together = s.player ? [] : [...new Set(s.beats.map((id) => byId.get(id)).filter((f): f is Fact => f?.kind === 'player_season' && f.when.year <= s.opened.year).map((f) => f.when.year))];
    // The deal the question hangs on, and the days since that speak to it: counted only when no season since is missing.
    const asked = turn?.when.year ?? w.when.year, deal = all.filter((f) => (f.kind === 'kept' || f.kind === 'signed') && f.players[0] === s.player && f.when.year === asked)[0];
    const st = MAIN[String(his[0]?.data['pos'] ?? deal?.data['pos'])], mark = st && DEFAULT_PAIR_CONFIG.marks[st];
    const seen = Array.from({ length: w.when.year - asked }, (_, i) => asked + i).every((y) => all.some((f) => f.kind === 'season' && f.when.year === y));
    const days = all.filter((f) => f.kind === 'big_game' && f.players[0] === s.player && f.when.year >= asked && Number(f.data['st'] === st ? f.data['n'] : f.data[st ?? '']) >= (mark ?? Infinity));
    const terms = deal && { askYear: asked + Math.min(2, Number(deal.data['years'])) - 1, askedApy: Number(deal.data['apy']), ...(mark && seen ? { mark, markSt: st, days: days.length } : {}) };
    // Light facts are let go after three years, a job lost among them: only a recent job can be said to be still his.
    const since = his.filter((f) => f.when.year >= asked), counted_ = since.filter((f) => f.data['st'] === his[0]?.data['st'] && Number(f.data['n']) > 0);
    const bought = m.why === 'answered' && since.length === w.when.year - asked + 1 ? { bought: counted_.reduce((a, f) => a + Number(f.data['n']), 0), boughtSt: his[0]?.data['st'], boughtYears: since.length, startsSince: since.reduce((a, f) => a + Number(f.data['starts']), 0) } : {};
    const lost = w.when.year - asked > 2 || all.some((f) => f.kind === 'lost_job' && f.players[0] === s.player && f.when.year >= asked);
    const best = Math.max(0, ...his.slice(1).map((f) => Number(f.data['st'] === his[0]?.data['st'] ? f.data['n'] : f.data[String(his[0]?.data['st'])]) || 0));
    return { ...terms, ...bought, bestBefore: his[0]?.when.year === w.when.year && best > 0 && typeof his[0].data['joined'] === 'number' && his.length === w.when.year - his[0].data['joined'] + 1 && sawSince(his[0].data['joined'], w.when.year) ? best : undefined, ...(lost && s.asks === 'can_he_keep_it' && m.why === 'back' ? {} : { asked: turn?.when.year }), nowYear: w.when.year, rows, lineSince: together.length ? Math.min(...together) : undefined, together: together.length };
  };
  const dealsOf = (s: Story, year: number): string[] => all.filter((f) => (f.kind === 'kept' || f.kind === 'signed') && f.players[0] === s.player && f.when.year === year).map((f) => f.id);
  const storyLine = (s: Story, m: Mention, lead: Fact): Said | null => {
    const turn = m.why === 'answered' ? [...s.turns].reverse().find((t) => t.answer && same(t.answer.when, m.since)) : s.turns[s.turns.length - 1];
    const on = m.why === 'answered' && turn?.answer ? `story.answered.${turn.asks}.${turn.answer.how}` : m.why === 'closed' ? (s.player ? `story.never.${turn?.asks}` : 'story.closed.the_line') : `story.${m.why}.${s.kind}`;
    if (m.why === 'closed' && s.player && turn?.answer?.how !== 'never') return null;
    const seasons = lead.data['seasons'], text = say(lead, on, 'also', false, { ...storyRaw(s, m), ...(typeof seasons === 'number' ? { seasonNth: ordinalWords(seasons + 1) } : {}) });
    return text && { ...text, facts: [...text.facts, ...m.facts.filter((id) => byId.has(id)), ...(byId.has(s.beats[0] ?? '') ? [s.beats[0]!] : []), ...(s.kind === 'broke_out' as string ? all.filter((f) => f.kind === 'player_season' && f.players[0] === s.player).map((f) => f.id) : []), ...(turn?.asks === 'was_it_right' ? [...dealsOf(s, turn.when.year), ...all.filter((f) => f.kind === 'player_season' && f.players[0] === s.player && f.when.year >= turn.when.year).map((f) => f.id)] : [])] };
  };
  /** What a man did here, when his story ends: his seasons added up, and his best day. */
  const summing = (id: PlayerId, lead: Fact): Said[] => {
    const his = all.filter((f) => f.players[0] === id && f.data['name'] !== undefined && f.when.week > 0), years = his.filter((f) => f.kind === 'player_season' && Number(f.data['n']) > 0).sort((a, b) => a.when.year - b.when.year);
    const st = years.at(-1)?.data['st'], over = (f: Fact): number => Number(f.data['n']) / (DEFAULT_PAIR_CONFIG.marks[f.data['st'] as StatKey] ?? Infinity);
    const day = his.filter((f) => f.kind === 'big_game').sort((a, b) => over(b) - over(a) || (a.id < b.id ? -1 : 1))[0], out: Said[] = [];
    // Every year he was here, the ones he sat or played another position included. With one missing (he was here before the writer was), nothing is summed up and no day is called his best.
    const rows = his.filter((f) => f.kind === 'player_season'), since = lead.data['joined'], end = Math.max(...rows.map((f) => f.when.year));
    // Only in the summer: a man who goes in the middle of a season has games in it that no year's line has counted yet.
    const whole = w.when.week === 0 && end === w.when.year - 1 && typeof since === 'number' && sawSince(since, end) && rows.length === end - since + 1 && rows.length === new Set(rows.map((f) => f.when.year)).size;
    const sum = whole && st !== undefined ? say(lead, 'story.sum', 'also', false, { sumSeasons: rows.length, sumN: rows.reduce((a, f) => a + Number(f.data['st'] === st ? f.data['n'] : f.data[String(st)] ?? 0), 0), sumSt: st }) : null;
    if (sum) out.push({ ...sum, facts: rows.map((f) => f.id) });
    const best = whole && day && over(day) > 1 ? say(lead, 'story.day', 'also', false, { dayN: day.data['n'], daySt: day.data['st'], dayYear: day.when.year, dayVs: day.data['vsName'] }) : null;
    if (best) out.push({ ...best, facts: [day!.id] });
    const titles = say(lead, 'story.titles', 'also', false);
    if (titles) out.push(titles);
    return out;
  };
  /** A story with no news: a question left open a long time, or men found to have lined up together for years. */
  const askAgain = (s: Story, m: Mention): Item | null => {
    const lead = factOf(s.beats), names = s.men.map((id) => all.find((f) => f.players[0] === id)?.data['name']).filter((x): x is string => typeof x === 'string');
    if (!lead || (!s.player && names.length !== s.men.length)) return null;
    const last = all.filter((f) => f.kind === 'player_season' && f.players[0] === s.player && Number(f.data['starts']) > 0).sort((a, b) => b.when.year - a.when.year)[0];
    const text = say(lead, m.why === 'closed' ? 'story.faded' : m.why === 'back' ? `story.back.${s.asks}` : `story.opened.${s.kind}`, 'item', true, { ...storyRaw(s, m), lastStart: last?.when.year, ...(typeof lead.data['joined'] === 'number' ? { since: w.when.year - lead.data['joined'] } : {}), men: `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` });
    const sums = text && m.why === 'closed' && s.player ? summing(s.player, lead) : [];
    return text && { text: [text, ...sums].map((x) => x.text).join(' '), facts: [...new Set([...text.facts, ...sums.flatMap((x) => x.facts), ...m.facts, ...s.beats.slice(0, 1), ...(m.why === 'closed' && last ? [last.id] : []), ...(m.why === 'back' && s.asks === 'was_it_right' ? all.filter((f) => f.players[0] === s.player && ((f.kind === 'kept' || f.kind === 'signed') || f.kind === 'big_game')).map((f) => f.id) : [])])], thread: s.id, players: [...s.men] };
  };

  /** An opinion as it goes in the paper. Its last sentence is kept, to be quoted when it is settled. */
  const opinion = (t: Take): Item | null => {
    const points = Number(t.test['points']), text = say(factOf(t.because), `take.made.${t.kind}`, 'item', true, { ...t.test, ...(points < 0 ? { behind: -points } : {}) });
    if (!text) return null;
    printed[t.id] = { when: { ...w.when }, line: text.text.split(/(?<=(?<!\bSt)\.) /).pop()! };
    return { text: text.text, facts: [...new Set([...text.facts, ...t.because])], take: t.id, players: t.about ? [t.about] : [] };
  };
  const ownUp = (t: Take): Item | null => {
    const ran = press.said[t.id]!, by = factOf(t.settled!.by), first = factOf(t.because), test = t.test;
    if (!by) return null;
    const since = (k: string): number => Number(by.data[k] ?? 0) - Number(test[k] ?? 0), left = test['left'] !== undefined;
    const came = say(by, 'take.came', 'also', false, {
      settledBy: by.kind, jobWeek: by.when.week, ranked: by.kind === 'player_season' && test['top'] !== undefined, top: test['top'], name: first?.data['name'], take: t.kind, ...(t.kind === 'next_step' && by.kind === 'player_season' && by.data['st'] === test['st'] ? { passed: true } : {}),
      ...(t.about ? {} : left ? { rest: record(since('w'), since('l'), since('t')) } : t.kind === 'will_slip' || t.kind === 'will_climb' ? { rec0: record(test['w'], test['l'], test['t']) } : {}),
    });
    const when = ran.when.year === w.when.year ? (ran.when.week ? `in week ${ran.when.week}` : 'before the season') : ran.when.year === w.when.year - 1 && ran.when.week >= 100 ? 'after last season' : `in ${ran.when.year}`;
    const text = say(first, t.settled!.right ? 'take.right' : 'take.wrong', 'item', false, { ran: when, ranLow: when, quote: ran.line, came: came?.text ?? '' });
    if (!text) return null;
    delete printed[t.id];
    return { text: text.text, facts: [...new Set([...t.settled!.by, ...t.because])], take: t.id, players: t.about ? [t.about] : [] };
  };

  /** Him, and any other man the item names (the one he replaced, the one he plays for), so a page can find them. */
  const withOthers = (who: PlayerId, text: string, facts: readonly string[]): PlayerId[] => {
    const out = [who];
    for (const f of facts.map((id) => byId.get(id)!)) for (const k of ['from', 'to', 'for']) { const name = f.data[k], id = f.players[1]; if (id && !out.includes(id) && typeof name === 'string' && text.includes(name)) out.push(id); }
    return out;
  };

  /** Would "He" be read as him? Not when another man was the last one named ("Jonas Wickham had been. He was pick 5"). */
  const heIsHim = (f: Fact, text: string, facts: readonly string[]): boolean => {
    const at = (name: unknown): number => (typeof name === 'string' && name.includes(' ') ? text.lastIndexOf(lastOf(name)) : -1), own = at(f.data['name']);
    return !facts.some((id) => ['from', 'to', 'for'].some((k) => { const other = byId.get(id)!.data[k]; return other !== f.data['name'] && at(other) > own; }));
  };

  /** A subject told: its first fact in full, then one more thing about him or the game, then (when due) how he came. */
  const tell = (s: Subject): Item | null => {
    if (s.take) return s.take.settled ? ownUp(s.take) : opinion(s.take);
    if (s.story && !s.facts.length) return askAgain(s.story, s.mention!);
    const parts: string[] = [], facts: string[] = [];
    // The story says how he came; the news before it needn't.
    if (s.story && s.who) told[`${s.who}:came`] = now;
    let lead: Fact | undefined, alone = false, two = false;
    const rides = (f: Fact): boolean => RIDES.has(f.kind) && s.facts.some((x) => x.kind === 'game');
    // Two men and one job: told once, by whoever came first.
    const open = s.facts.filter((f) => !((f.kind === 'won_job' || f.kind === 'lost_job') && f.players.slice(1).some((id) => named.includes(id))));
    for (const f of open) {
      const text = rides(f) ? null : say(f, f.kind, 'item', true);
      if (!text) continue;
      lead = f;
      // After a year summed up, "make it six straight" would count the years.
      alone = text.alone || f.kind === 'playoffs' || f.kind === 'season';
      two = text.pairs === 2;
      parts.push(text.text);
      facts.push(...text.facts);
      break;
    }
    // Then what else there is, the heaviest first: the playoffs before a run of wins.
    if (lead && !alone && !s.story) for (const f of open) {
      if (parts.length >= (items.length ? 2 : 3)) break;
      if (f === lead || f.kind === lead.kind || (s.who && !heIsHim(lead, parts.join(' '), facts))) continue;
      // The last time they met was that playoff game: it has just been told.
      if (f.kind === 'rematch' && facts.some((id) => { const g = byId.get(id); return g?.kind === 'game' && g.when.year === f.data['year'] && g.when.week >= 100; })) continue;
      const text = say(f, f.kind, 'also', false);
      if (!text) continue;
      two = true;
      parts.push(text.text);
      facts.push(...text.facts);
    }
    if (!lead) return null;
    if (s.story) {
      const more = heIsHim(lead, parts.join(' '), facts) ? storyLine(s.story, s.mention!, lead) : null;
      if (more) { parts.push(more.text); facts.push(...more.facts); }
      if (s.who && s.mention!.why === 'closed') for (const x of heIsHim(lead, parts.join(' '), facts) ? summing(s.who, lead) : []) { parts.push(x.text); facts.push(...x.facts); }
      return { text: parts.join(' '), facts: [...new Set(facts)], ...(more || s.mention!.why === 'closed' ? { thread: s.story.id } : {}), players: s.who ? [s.who] : [] };
    }
    if (items.length && !two && s.weight < cfg.single) return null;
    if (s.who && !alone && parts.length === 1 && !FRESH.has(lead.kind) && heIsHim(lead, parts[0]!, facts)) {
      const text = say(lead, String(lead.data['how']), 'past', false);
      if (text !== null) { parts.push(text.text); facts.push(...text.facts); }
    }
    return { text: parts.join(' '), facts: [...new Set(facts)], players: s.who ? withOthers(s.who, parts.join(' '), facts) : [] };
  };
  const headlineOf = (s: Subject, item: Item): Item | null => {
    const with_ = (text: Said | null): Item | null => (text ? { text: text.text, facts: item.facts, ...(item.thread ? { thread: item.thread } : {}), ...(item.take ? { take: item.take } : {}), players: item.players } : null);
    if (s.take) {
      const t = s.take, on = t.settled ? (t.settled.right ? 'take.right' : 'take.wrong') : t.about ? (DOUBTS.has(t.kind) ? 'take.doubt' : 'take.hope') : 'take.team';
      return with_(say(factOf(t.because), on, 'headline', false, { ...t.test, nowYear: w.when.year, rec: record(t.test['w'], t.test['l'], t.test['t']) }));
    }
    if (s.story && !s.facts.length) return with_(say(factOf(s.story.beats), s.mention!.why === 'closed' ? 'story.faded' : s.mention!.why === 'back' ? `story.back.${s.story.asks}` : `story.opened.${s.story.kind}`, 'headline', false));
    for (const f of [...s.facts].sort((a, b) => b.weight - a.weight)) {
      if (!item.facts.includes(f.id)) continue;
      const text = say(f, f.kind, 'headline', false, { under: item.text });
      if (text !== null) return { text: text.text, facts: text.facts, players: item.players };
    }
    return null;
  };

  const lines: { headline: Item | null; item: Item }[] = [];
  let size = 0, ended = false;
  // Two or more opinions answered at once (a season's end) get the longer column: an answer left out is one he never gives.
  const owed = (w.takes ?? []).filter((t) => t.settled && same(t.settled.when, w.when) && press.said[t.id]).length;
  const most = w.when.week === 0 ? cfg.summer : owed > 1 ? { ...cfg, words: cfg.summer.words } : cfg;
  // The summer and the look back at a year have many people in them; a week has one subject.
  let top_ = 0, kept = 0;
  const busy = w.when.week > 0 && !w.facts.some((f) => f.kind === 'season' || f.kind === 'playoffs');
  for (const s of subjectsOf(w, press, cfg)) {
    // A story's end has the column to itself.
    if ((items.length >= most.items && !s.take?.settled) || (items.length && (s.weight < cfg.floor || ended || (busy && !s.take && s.weight < cfg.near * top_)))) break;
    const again = w.when.week === 0 && !s.story && !s.take && s.facts[0]?.kind === 'kept';
    if (again && kept >= cfg.summer.kept) continue;
    const before = { ...used }, points = { ...told }, had: boolean = said, item: Item | null = tell(s), more = item ? wordsIn(item.text) : 0;
    if (!item || (items.length && size + more > most.words)) { restore(used, before); restore(told, points); said = had; if (s.take) { delete printed[s.take.id]; if (press.said[s.take.id]) printed[s.take.id] = press.said[s.take.id]!; } continue; }
    // The first item that has a headline goes under it.
    const headline = lines.some((l) => l.headline) ? null : headlineOf(s, item);
    if (!items.length) top_ = s.weight;
    if (again) kept++;
    size += more + (headline ? wordsIn(headline.text) : 0);
    items.push(item);
    lines.push({ headline, item });
    if (s.who) named.push(s.who);
    ended ||= w.when.week > 0 && s.mention?.why === 'closed' && !!s.who;
  }
  const top = lines.findIndex((l) => l.headline), press2 = { n: now, used, told, named, said: printed, stories: { ...press.stories } };
  for (const { item } of lines) if (item.thread) press2.stories[item.thread] = (press2.stories[item.thread] ?? 0) + 1;
  if (top > 0) items.unshift(...items.splice(top, 1));
  if (top >= 0) return { column: { when: w.when, headline: lines[top]!.headline!, items }, press: press2 };
  if (!w.facts.length && !(w.when.week > 0 && w.when.week < 100)) return { column: null, press };
  // Every headline is worn: the plainest one there is, about what the first item is about. The score, when that is the game; else his name.
  const game = w.facts.find((f) => f.kind === 'game');
  if (!items.length && game) { const line = say(game, 'score', 'item', false); if (line) items.push({ text: line.text, facts: line.facts, players: [] }); }
  const man = factOf(items[0]?.facts.slice(0, 1) ?? []), his = man && nameOf(man.data) ? say(man, 'name', 'headline', false) : null, text = his ?? (game ? say(game, 'score', 'headline', false) : items.length ? null : say(null, 'quiet', 'headline', false));
  return { column: { when: w.when, headline: { text: text?.text ?? w.city, facts: text?.facts ?? [], players: his ? items[0]!.players : [] }, items }, press: press2 };
}

/** The number each position is known by. */
const MAIN: Readonly<Record<string, StatKey>> = { QB: 'py', RB: 'ry', WR: 'cy', TE: 'cy', DE: 'sk', DT: 'sk', LB: 'tk' };
/** Facts that already say how he came. */
const FRESH = new Set(['drafted', 'signed', 'traded_for', 'tenure', 'left']);

function restore(to: Record<string, number>, was: Record<string, number>): void {
  for (const k of Object.keys(to)) if (!(k in was)) delete to[k]; else to[k] = was[k]!;
}
