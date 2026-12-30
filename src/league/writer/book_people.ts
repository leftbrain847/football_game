/**
 * What a chapter of the book (book.ts) says of the men in it, looking back: who was kept or signed that summer and what
 * came of it, what became of the men being followed, and the year of the man most written about. Each line puts two of
 * the writer's own facts (facts.ts) side by side; without both there is no line. Nothing here reads past its year.
 */
import type { StatKey } from '../../franchise/career/stats';
import type { Position } from '../../franchise/positions';
import type { PlayerId } from '../../franchise/types';
import type { Turn } from './threads';
import type { Column, Fact, Item, Thread } from './types';

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
export const word = (n: number): string => NUMBERS[n] ?? String(n);
export const nth = (n: number): string => ORDINALS[n] ?? `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
/** Ways to say one thing. `turn` moves one on with each chapter, so neighbours never share a sentence. */
export const say = (turn: number, ways: readonly string[]): string => ways[turn % ways.length]!;
export const itemsOf = (c: Column): Item[] => [c.headline, ...c.items];

/** The stats a line may name a man for, most telling first. */
export const LEADER_WORDS: readonly [StatKey, string][] = [
  ['py', 'passing yard'], ['ry', 'rushing yard'], ['cy', 'receiving yard'], ['sk', 'sack'], ['ik', 'interception'],
  ['pt', 'touchdown pass'], ['rt', 'rushing touchdown'], ['ct', 'touchdown catch'], ['rc', 'catch'], ['tk', 'tackle'],
];
const STAT_WORDS: ReadonlyMap<string, string> = new Map(LEADER_WORDS);
export const counted = (n: number, one: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : `${one}${/(s|ch)$/.test(one) ? 'es' : 's'}`}`;

/** Columns a man is in. */
export const columnsOf = (id: PlayerId, columns: readonly Column[]): number => columns.filter((c) => itemsOf(c).some((i) => i.players.includes(id))).length;

/** A yearly wage, from thousands: "$4.7 million", "$850,000". */
const money = (thousands: number): string => (Math.round(thousands / 100) >= 10 ? `$${(Math.round(thousands / 100) / 10).toFixed(1).replace(/\.0$/, '')} million` : `$${(thousands * 1000).toLocaleString('en-US')}`);
const n = (f: Fact | undefined, k: string): number => Number(f?.data[k] ?? 0);

/** A man's own facts up to a year, oldest first: his seasons, his deals, and how he came. */
interface File { name: string; seasons: Fact[]; deals: Fact[]; any: Fact }
/** Every man's file as it stood at the end of `year`. */
export function filesOf(facts: Iterable<Fact>, year: number): Map<PlayerId, File> {
  const out = new Map<PlayerId, File>();
  for (const f of [...facts].filter((x) => x.when.year <= year && x.players[0] && typeof x.data['name'] === 'string').sort((a, b) => a.when.year - b.when.year || a.when.week - b.when.week || (a.id < b.id ? -1 : 1))) {
    const x = out.get(f.players[0]!) ?? { name: String(f.data['name']), seasons: [], deals: [], any: f };
    if (f.kind === 'player_season') x.seasons.push(f);
    if (f.kind === 'kept' || f.kind === 'signed') x.deals.push(f);
    out.set(f.players[0]!, x);
  }
  return out;
}

/** "a seventh-round pick in 2028", or '' when how he came isn't known. */
function cameAs(x: File): string {
  const d = x.any.data, year = d['joined'];
  if (d['how'] !== 'drafted' || typeof d['round'] !== 'number' || typeof year !== 'number') return '';
  return `${/^(8|11|18)/.test(String(d['round'])) || d['round'] === 8 ? 'an' : 'a'} ${nth(d['round'])}-round pick in ${year}`;
}
const POSITIONS: Readonly<Partial<Record<Position, string>>> = {
  QB: 'a quarterback', RB: 'a running back', WR: 'a receiver', TE: 'a tight end', OT: 'a tackle', OG: 'a guard', C: 'a center', DE: 'a defensive end', DT: 'a defensive tackle', LB: 'a linebacker', CB: 'a corner', S: 'a safety', K: 'a kicker', P: 'a punter',
};
/** "Omar Cawthorn, a guard," as the fact has him. */
const withPosition = (name: string, f: Fact): string => { const p = POSITIONS[f.data['pos'] as Position]; return p ? `${name}, ${p},` : name; };
const called = (x: File): string => { const c = cameAs(x); return c ? `${x.name}, ${c},` : x.name; };
const deal = (f: Fact): string => `for ${word(n(f, 'years'))} year${n(f, 'years') === 1 ? '' : 's'} at ${money(n(f, 'apy'))}${n(f, 'years') === 1 ? '' : ' a year'}`;
const starts = (f: Fact): string => (n(f, 'starts') === 0 ? 'did not start a game' : n(f, 'starts') === n(f, 'of') ? `started all ${n(f, 'of')} games` : `started ${n(f, 'starts')} of ${n(f, 'of')} games`);

/** The summer's deal that mattered most, and the season it bought. Not about anyone in `not`. */
export function summer(turn: number, year: number, files: ReadonlyMap<PlayerId, File>, not: ReadonlySet<PlayerId>): Item | null {
  const made = [...files.entries()].flatMap(([id, x]) => {
    const d = x.deals.filter((f) => f.when.year === year && f.when.week === 0 && n(f, 'years') > 0 && n(f, 'apy') > 0).pop(), s = x.seasons.find((f) => f.when.year === year);
    return d && s && s.data['starts'] !== undefined && !not.has(id) ? [{ id, x, d, s }] : [];
  }).sort((a, b) => b.d.weight - a.d.weight || n(b.d, 'apy') - n(a.d, 'apy') || (a.id < b.id ? -1 : 1))[0];
  if (!made) return null;
  const { id, x, d, s } = made, kept = d.kind === 'kept', who = withPosition(x.name, d);
  const text = kept
    ? say(turn, [`In the summer they kept ${who} ${deal(d)}. He ${starts(s)}.`, `${who} could have left that summer. He signed again, ${deal(d)}, and ${starts(s)}.`, `That summer ${who} was kept ${deal(d)}. He ${starts(s)}.`])
    : say(turn, [`In the summer they signed ${who} ${deal(d)}. He ${starts(s)}.`, `${who} came that summer, ${deal(d)}. He ${starts(s)}.`, `That summer ${who} signed ${deal(d)}. He ${starts(s)}.`]);
  return { text, facts: [d.id, s.id], players: [id] };
}

/** The man the chapter is most about, when one stands clear of the rest and there is something to say of who he is. */
export function mostNamed(turn: number, year: number, columns: readonly Column[], every: readonly Column[], names: Readonly<Record<PlayerId, string>>, files: ReadonlyMap<PlayerId, File>, least: number): Item | null {
  const ids = [...new Set(columns.flatMap(itemsOf).flatMap((i) => i.players))].map((id) => ({ id, n: columnsOf(id, columns) })).sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1));
  const [a, b] = ids, name = a && names[a.id];
  if (!a || !name || a.n < least || a.n === b?.n) return null;
  const x = files.get(a.id), came = x ? cameAs(x) : '', first = Math.min(...every.filter((c) => itemsOf(c).some((i) => i.players.includes(a.id))).map((c) => c.when.year));
  const more = came ? `, ${came}` : first < year ? `, in this book since ${first}` : '';
  if (!more) return null;
  const text = say(turn, [`This is ${name.replace(/s$/, 's’').replace(/([^’])$/, '$1’s')} chapter more than anyone’s${came ? `. He was ${came}` : `. He has been in this book since ${first}`}.`, `The name that keeps coming back is ${name}${more}.`, `Nobody is in more of this chapter than ${name}${more}.`]);
  return { text, facts: [...new Set([...(x && came ? [x.any.id] : []), ...columns.flatMap(itemsOf).filter((i) => i.players.includes(a.id)).flatMap((i) => i.facts)])], players: [a.id] };
}

/** How a man went (threads.ts `Ending`); one not listed says only that he is gone. */
const WENT: Readonly<Record<string, (name: string) => string>> = {
  retired: (x) => `${x} retired`, let_go: (x) => `The team let ${x} go`, walked: (x) => `${x} left when his contract ran out`, traded: (x) => `${x} was traded`,
};

/** Whether every season of his in the book is still on file (old facts nothing points at are let go): only then can his games be added up. */
function whole(x: File, opens: number): boolean {
  const years = x.seasons.map((f) => f.when.year), from = Math.max(opens, n(x.any, 'joined'));
  return years.length > 0 && years[0] === from && years[years.length - 1]! - from === years.length - 1;
}

/** A man who is gone: how he came, what he played here, and his best year. */
function gone(t: Thread, id: PlayerId, x: File, opens: number): Item {
  const played = x.seasons.filter((f) => n(f, 'starts') > 0), total = played.reduce((a, f) => a + n(f, 'starts'), 0), d = x.any.data, came = cameAs(x), known = whole(x, opens), text = [`${(WENT[t.closed!.how] ?? ((y: string) => `${y} is gone`))(withPosition(x.name, x.seasons[x.seasons.length - 1] ?? x.any))}.`];
  // Starts are counted from the book's first season; of a man who was here before it, only those are known.
  if (came) text.push(`He was ${came}${!known ? '' : total ? ` and started ${total} game${total === 1 ? '' : 's'} here` : ' and never started a game here'}.`);
  else if (known && total) text.push(d['how'] === 'signed' && d['joined'] ? `He signed in ${d['joined']} and started ${total} game${total === 1 ? '' : 's'} here.` : `He started ${total} game${total === 1 ? '' : 's'} in these pages.`);
  const best = x.seasons.filter((f) => STAT_WORDS.has(String(f.data['st'])) && Number(f.data['rank'] ?? Infinity) <= 10).sort((a, b) => n(a, 'rank') - n(b, 'rank') || n(b, 'n') - n(a, 'n'))[0];
  if (best) text.push(`His best year was ${best.when.year}: ${counted(n(best, 'n'), STAT_WORDS.get(String(best.data['st']))!)}, ${n(best, 'rank') === 1 ? 'and nobody in the league had more' : `${nth(n(best, 'rank'))} in the league`}.`);
  return { text: text.join(' '), facts: [...new Set([...(came || d['how'] === 'signed' ? [x.any.id] : []), ...(known ? played.map((f) => f.id) : []), ...(best ? [best.id] : []), ...t.beats.slice(-1)])], thread: t.id, players: [id] };
}

/** A question the year answered, told as the two counts that answered it. */
function answered(t: Thread, u: Turn, opens: number, year: number, id: PlayerId, x: File): Item | null {
  const now = x.seasons.find((f) => f.when.year === year), last = x.seasons.find((f) => f.when.year === year - 1), line = (text: string, facts: (Fact | undefined)[]): Item => ({ text, facts: facts.flatMap((f) => (f ? [f.id] : [])), thread: t.id, players: [id] });
  if (!now || u.answer?.how === 'overtaken' || u.answer?.how === 'never') return null;
  const total = (f: Fact | undefined): string => { const one = STAT_WORDS.get(String(f?.data['st'])); return one && f!.data['n'] !== undefined ? counted(n(f, 'n'), one) : ''; };
  switch (u.asks as string) {
    // Worth a line when he lost the job, or when nobody saw him coming.
    case 'can_he_keep_it': case 'will_he_get_it_back': return last && (cameAs(x) || n(now, 'starts') * 2 <= n(last, 'starts')) ? line(`${called(x)} ${n(now, 'starts') === n(now, 'of') && n(last, 'starts') === n(last, 'of') ? 'started every game for a second year' : `${starts(now)}, after ${n(last, 'starts') || 'none'} the year before`}.`, [x.any, now, last]) : null;
    case 'will_it_ever_come': return cameAs(x) && whole(x, opens) ? line(`${called(x)} ${starts(now)}. Before this year he had started ${x.seasons.filter((f) => f.when.year < year).reduce((a, f) => a + n(f, 'starts'), 0) || 'none'}.`, [x.any, ...x.seasons]) : null;
    case 'can_he_do_it_again': return last && total(now) && total(last) && now.data['st'] === last.data['st'] ? line(`${x.name} had ${total(last)} in ${year - 1}, and ${n(now, 'n').toLocaleString('en-US')} this year.`, [last, now]) : null;
    case 'is_he_the_same': return line(`${x.name} ${starts(now)} in his first full season after the injury.`, [now]);
    case 'was_it_right': {
      const d = [...x.deals].reverse().find((f) => f.when.year < year || n(f, 'years') === 1), end = d ? d.when.year + n(d, 'years') - 1 : 0, its = d ? x.seasons.filter((f) => f.when.year >= d.when.year && f.when.year <= end) : [];
      const s = its.reduce((a, f) => a + n(f, 'starts'), 0), of = its.reduce((a, f) => a + n(f, 'of'), 0);
      if (!d || its.length !== Math.min(end, year) - d.when.year + 1 || !n(d, 'apy')) return null;
      const came = `${x.name} ${d.kind === 'kept' ? 'was kept' : 'signed'} in ${d.when.year} ${deal(d)}.`;
      // What he did for the money, beside what earned it.
      const was = x.seasons.find((f) => f.when.year === d.when.year - 1), paid = total(was) && total(now) && was!.data['st'] === now.data['st'] ? ` He had ${total(was)} the year before it, and ${n(now, 'n').toLocaleString('en-US')} this year.` : '';
      return line(`${came} ${end <= year ? (s === of ? `He started all ${of} games of it.` : s ? `He started ${s} of its ${of} games.` : 'He did not start a game of it.') : s === of ? `He has started all ${of} games since.` : s ? `He has started ${s} of ${of} games since.` : 'He has not started a game since.'}${paid}`, [d, ...its, ...(paid ? [was] : [])]);
    }
    default: return null;
  }
}

/** What became this year of the men a reader has met in print: those who went first, then the questions answered. `opens`: the book's first season. */
export function followed(threads: readonly (Thread & { turns?: readonly Turn[] })[], printed: readonly Column[], opens: number, year: number, files: ReadonlyMap<PlayerId, File>, most: { gone: number; answered: number }): Item[] {
  const met = new Set(printed.flatMap(itemsOf).flatMap((i) => (i.thread ? [i.thread] : []))), told = new Set<PlayerId>();
  const known = threads.filter((t) => t.player && met.has(t.id) && files.has(t.player)).sort((a, b) => a.opened.year - b.opened.year || a.opened.week - b.opened.week || (a.id < b.id ? -1 : 1));
  const take = (xs: (Item | null)[], cap: number): Item[] => xs.filter((i): i is Item => { const id = i?.players[0]; if (!id || told.has(id)) return false; told.add(id); return true; }).slice(0, cap);
  // A man can have more than one story: he is gone only when none of them goes on.
  const goesOn = new Set(known.filter((t) => t.opened.year <= year && (!t.closed || t.closed.when.year > year)).map((t) => t.player));
  const left = take(known.filter((t) => t.closed?.when.year === year && !goesOn.has(t.player)).map((t) => gone(t, t.player!, files.get(t.player!)!, opens)), most.gone);
  return [...left, ...take(known.flatMap((t) => (t.turns ?? []).filter((u) => u.answer?.when.year === year).map((u) => answered(t, u, opens, year, t.player!, files.get(t.player!)!))), most.answered)];
}

/** The year of the man the columns named most, beside his year before. Not about anyone in `not`. */
export function manOfTheYear(turn: number, year: number, files: ReadonlyMap<PlayerId, File>, columns: readonly Column[], place: number, not: ReadonlySet<PlayerId>): Item | null {
  const rank = (f: Fact): number => Number(f.data['rank'] ?? Infinity);
  const f = [...files.entries()].flatMap(([id, x]) => { const s = x.seasons.find((y) => y.when.year === year); return s && !not.has(id) && STAT_WORDS.has(String(s.data['st'])) && n(s, 'n') > 0 ? [{ s, named: columnsOf(id, columns) }] : []; })
    .filter(({ s, named }) => (named > 0 && Number.isFinite(rank(s))) || rank(s) <= place).sort((a, b) => b.named - a.named || rank(a.s) - rank(b.s) || b.s.weight - a.s.weight || (a.s.id < b.s.id ? -1 : 1))[0]?.s;
  if (!f) return null;
  const name = String(f.data['name']), one = STAT_WORDS.get(String(f.data['st']))!, got = counted(n(f, 'n'), one), prev = n(f, 'prev');
  const at = rank(f) === 1 ? 'and nobody in the league had more' : Number.isFinite(rank(f)) ? `${nth(rank(f))} in the league` : '';
  const text = prev > 0
    ? say(turn, [`${name} had ${got}, ${at}. The year before he had ${prev.toLocaleString('en-US')}.`, `${name} went from ${counted(prev, one)} to ${n(f, 'n').toLocaleString('en-US')}, ${at}.`, `After ${prev.toLocaleString('en-US')} the year before, ${name} had ${got}, ${at}.`])
    : `${name} had ${got}, ${at}.`;
  return { text, facts: [f.id], players: [f.players[0]!] };
}
