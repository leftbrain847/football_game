/**
 * The book: each season's columns bound into a chapter, with an opening and a closing written once the season is over
 * (J, 2026-12-29: "stories followed over years"). Every line here stands on the league's own history (records,
 * playoff scores, leaders) or on what the writer printed; where neither has anything to say, nothing is said. A
 * chapter never looks ahead, so it reads the same however many follow it. Pure and deterministic.
 */
import type { StatKey } from '../../franchise/career/stats';
import type { PlayerId, TeamId } from '../../franchise/types';
import { roundLabel } from '../almanac';
import type { SeasonSummary } from '../history';
import type { Answer, Question, Turn } from './threads';
import type { Chapter, Column, Fact, Item, Take, Thread, When } from './types';

export interface BookConfig {
  /** Most lines an opening and a closing hold, in a full chapter and in a short one. */
  opening: number;
  closing: number;
  shortOpening: number;
  shortClosing: number;
  /** A short chapter (a season simmed with others in one go) keeps this many columns: the ones that mattered most. */
  shortColumns: number;
  /** Finished stories a closing tells, and questions answered in ones that go on. */
  storiesClosed: number;
  storiesAnswered: number;
  /** A man is called the most written about only when he is in at least this many columns. */
  namedColumns: number;
  /** A change in wins from the year before is worth a line from this many on. */
  winsChange: number;
  /** "The best record in the book" needs this many chapters before it. */
  bestAfter: number;
  /** This many seasons in a row with the playoffs, or without them, is worth a line. */
  runYears: number;
  /** A league leader is mentioned down to this place. */
  leaderPlace: number;
}

export const DEFAULT_BOOK_CONFIG: BookConfig = {
  opening: 2, closing: 7, shortOpening: 1, shortClosing: 3, shortColumns: 3, storiesClosed: 2, storiesAnswered: 2, namedColumns: 3, winsChange: 3, bestAfter: 2, runYears: 3, leaderPlace: 3,
};

/** What the book reads of a finished season. */
export type BookSeason = Pick<SeasonSummary, 'year' | 'champion' | 'records' | 'playoffs' | 'leaders'>;

export interface BookSource {
  team: TeamId;
  /** Your team's full name, for the cover. */
  title: string;
  /** What the lines call every team, by id (`shortNames`). */
  teams: Readonly<Record<TeamId, string>>;
  /** The league's finished seasons, oldest first. A year with columns and no season here is still being played. */
  seasons: readonly BookSeason[];
  /** Every column printed, any order. */
  columns: readonly Column[];
  /** The facts the columns stand on: a short chapter keeps the weightiest columns by them. */
  facts: Readonly<Record<string, Fact>>;
  /** The stories (threads.ts `Story`); with their turns, a chapter tells the questions its year answered. */
  threads: readonly (Thread & { turns?: readonly Turn[] })[];
  takes: readonly Take[];
  /** Names of the men in the columns, by id. A man without one is left out, never called by his id. */
  names: Readonly<Record<PlayerId, string>>;
  /** Years simmed in one go: their chapters are short. */
  short: ReadonlySet<number>;
  /** The year your time with the team began: earlier league seasons are not in the book. Absent: the first there is. */
  from?: number;
}

export interface Book { team: string; chapters: Chapter[]; /** The season facts the openings and closings stand on, beside the writer's own. */ facts: Record<string, Fact>; /** Each column's date line by `dateKey`: "Week 5", "The final", "After the season". */ dates: Record<string, string> }

/** A column's place in `Book.dates`. */
export const dateKey = (w: When): string => `${w.year}.${w.week}`;

// --- what the league's history says of one season ------------------------------------------------------------------

/** After every playoff round. */
const SEASON_END = 200;
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const word = (n: number): string => NUMBERS[n] ?? String(n);
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const nth = (n: number): string => ORDINALS[n] ?? `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const plural = (n: number, one: string): string => `${word(n)} ${one}${n === 1 ? '' : 's'}`;

/** The stats a closing may name a man for, most telling first. */
const LEADER_WORDS: readonly [StatKey, string][] = [
  ['py', 'passing yard'], ['ry', 'rushing yard'], ['cy', 'receiving yard'], ['sk', 'sack'], ['ik', 'interception'],
  ['pt', 'touchdown pass'], ['rt', 'rushing touchdown'], ['ct', 'touchdown catch'], ['rc', 'catch'], ['tk', 'tackle'],
];
const STAT_WORDS: ReadonlyMap<string, string> = new Map(LEADER_WORDS);
const counted = (n: number, one: string): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : `${one}${/(s|ch)$/.test(one) ? 'es' : 's'}`}`;

const roundName = (r: number, rounds: number): string => {
  const l = roundLabel(r, rounds);
  return l === 'Final' ? 'the final' : l === 'Semifinals' ? 'the semifinals' : l === 'Quarterfinals' ? 'the quarterfinals' : `round ${word(r)} of the playoffs`;
};

/** A finished season's facts for one team: its record, how it ended, and its men near the top of the league. */
export function seasonFacts(s: BookSeason, team: TeamId, teams: BookSource['teams'], cfg: BookConfig = DEFAULT_BOOK_CONFIG): Fact[] {
  const r = s.records[team];
  if (!r) return [];
  const when: When = { year: s.year, week: SEASON_END };
  const fact = (id: string, kind: string, data: Fact['data'], players: PlayerId[] = []): Fact => ({ id: `book:${s.year}:${id}`, when, kind, team, players, data, weight: 1 });
  const out = [fact('record', 'season_record', { w: r[0], l: r[1], t: r[2], pf: r[3], pa: r[4] })];
  const mine = s.playoffs.filter((g) => g.h === team || g.a === team).sort((a, b) => a.r - b.r), last = mine[mine.length - 1];
  if (s.champion && last) {
    const home = last.h === team, rounds = Math.max(...s.playoffs.map((g) => g.r));
    out.push(fact('finish', 'season_finish', {
      how: s.champion === team ? 'title' : 'lost', round: roundName(last.r, rounds), other: teams[home ? last.a : last.h] ?? '',
      us: last.s[home ? 0 : 1], them: last.s[home ? 1 : 0], ot: last.ot,
    }));
  } else if (s.champion) out.push(fact('finish', 'season_finish', { how: 'missed' }));
  for (const [key, stat] of LEADER_WORDS) {
    const all = s.leaders[key] ?? [], least = all[all.length - 1]?.value;
    for (const l of all) {
      const place = 1 + all.filter((x) => x.value > l.value).length;
      // Level with the last man listed: someone unlisted may be level too, so only "among the top N" is known of him.
      if (l.team !== team || place > cfg.leaderPlace || (place === 1 && l.value === least)) continue;
      out.push(fact(`leader:${key}:${l.id}`, 'season_leader', { name: l.name, stat, value: l.value, place, tied: all.some((x) => x !== l && x.value === l.value), of: l.value === least ? all.length : 0 }, [l.id]));
    }
  }
  return out;
}

// --- the lines ------------------------------------------------------------------------------------------------------

/** Ways to say one thing. `turn` moves one on with each chapter, so neighbours never share a sentence; the endings step past their
 * openings every fourth chapter, so the same two are not always met together. */
const say = (turn: number, ways: readonly string[]): string => ways[turn % ways.length]!;
const recordOf = (f: Fact): string => `${f.data['w']}–${f.data['l']}${f.data['t'] ? `–${f.data['t']}` : ''}`;
const share = (f: Fact): number => { const w = Number(f.data['w']), l = Number(f.data['l']), t = Number(f.data['t']); return (w + t / 2) / Math.max(1, w + l + t); };
/** "a 27–20", "an 11–6", "an 8–9". */
const a = (x: string): string => (/^(8|11|18|8\d)(\D|$)/.test(x) ? `an ${x}` : `a ${x}`);
const games = (f: Fact): number => Number(f.data['w']) + Number(f.data['l']) + Number(f.data['t']);
const list = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const all = (c: Column): Item[] => [c.headline, ...c.items];
const before = (a: When, b: When): number => a.year - b.year || a.week - b.week;

interface Season { year: number; record: Fact; finish: Fact | null; leaders: Fact[] }

const how = (s: Season): string => String(s.finish?.data['how'] ?? '');
/** The unbroken run of chapters up to and including the last one, year on year, for which `is` holds. */
function run(chapters: readonly Season[], is: (s: Season) => boolean): Season[] {
  const out: Season[] = [];
  for (let i = chapters.length - 1; i >= 0 && is(chapters[i]!) && (!out.length || out[0]!.year === chapters[i]!.year + 1); i--) out.unshift(chapters[i]!);
  return out;
}

/** Where the team stood when the season began: what the chapters before add up to, else how the last one closed. */
function setOut(turn: number, team: string, earlier: readonly Season[], cfg: BookConfig): Item {
  const p = earlier[earlier.length - 1]!, out = run(earlier, (x) => how(x) === 'missed'), before = earlier[earlier.length - out.length - 1];
  if (out.length >= cfg.runYears) {
    const facts = [...(before ? [before] : []), ...out].map((x) => x.finish!.id), n = out.length;
    return { text: before && before.year === out[0]!.year - 1
      ? say(turn, [`${team} had not played a playoff game since ${before.year}.`, `The last playoff game had been in ${before.year}.`])
      : say(turn, [`${team} had not played a playoff game in this book, ${word(n)} seasons of it.`, `${cap(word(n))} chapters in, there had been no playoff game.`]), facts, players: [] };
  }
  const r = recordOf(p.record), d = p.finish?.data, facts = [p.record.id, ...(p.finish ? [p.finish.id] : [])];
  const line = (text: string): Item => ({ text, facts, players: [] });
  if (!d) return line(`${team} had gone ${r} the year before.`);
  if (d['how'] === 'missed') return line(say(turn, [
    `${team} had gone ${r} the year before and missed the playoffs.`,
    `The last chapter closed at ${r}, outside the playoffs.`,
    `${cap(a(r))} record the year before had not been enough for the playoffs.`,
    `${team} came into this one off ${a(r)} season with no playoff game in it.`,
  ]));
  const won = d['how'] === 'title', score = won ? `${d['us']}–${d['them']}` : `${d['them']}–${d['us']}`;
  if (won) return line(say(turn, [
    `${team} began this season as champions.`,
    `The last chapter closed with the title, ${score} over ${d['other']}.`,
    `This is the season after a title. ${team} had gone ${r} and beaten ${d['other']} in the final.`,
  ]));
  return line(say(turn, [
    `${team} had gone ${r} the year before and lost to ${d['other']} in ${d['round']}, ${score}.`,
    `The last chapter closed in ${d['round']}, ${a(score)} loss to ${d['other']}.`,
    `The year before had got as far as ${d['round']}, where ${d['other']} won ${score}.`,
    `${team} came into this one off ${r} and a playoff loss to ${d['other']}.`,
  ]));
}

/** The man the chapter is most about, when one stands clear of the rest. */
function mostNamed(turn: number, src: BookSource, year: number, columns: readonly Column[], cfg: BookConfig): Item | null {
  const n = new Map<PlayerId, number>();
  for (const c of columns) for (const id of new Set(all(c).flatMap((i) => i.players))) n.set(id, (n.get(id) ?? 0) + 1);
  const [a, b] = [...n.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)), name = a && src.names[a[0]];
  if (!a || !name || a[1] < cfg.namedColumns || a[1] === b?.[1]) return null;
  const first = Math.min(...src.columns.filter((c) => all(c).some((i) => i.players.includes(a[0]))).map((c) => c.when.year));
  const text = say(turn, [
    `${name} is in ${word(a[1])} of this chapter's ${word(columns.length)} columns, more than anyone else.`,
    `Nobody is written about more in this chapter than ${name}: ${word(a[1])} columns of ${word(columns.length)}.`,
    `The name that keeps coming back is ${name}, in ${word(a[1])} columns of ${word(columns.length)}.`,
  ]);
  return { text: first < year ? `${text} He was first named here in ${first}.` : text, facts: [...new Set(columns.flatMap(all).filter((i) => i.players.includes(a[0])).flatMap((i) => i.facts))], players: [a[0]] };
}

/** How the season ended. */
function ending(turn: number, team: string, s: Season): Item {
  const r = recordOf(s.record), d = s.finish?.data, facts = [s.record.id, ...(s.finish ? [s.finish.id] : [])];
  const line = (text: string): Item => ({ text, facts, players: [] });
  if (!d) return line(`${team} finished ${r}.`);
  if (d['how'] === 'missed') return line(say(turn, [
    `${team} finished ${r} and missed the playoffs.`,
    `It ended at ${r}, with no playoff game.`,
    `${r}, and the season stopped there.`,
    `The record was ${r}. The playoffs went on without ${team}.`,
  ]));
  const won = d['how'] === 'title', score = won ? `${d['us']}–${d['them']}` : `${d['them']}–${d['us']}`, ot = d['ot'] ? ' in overtime' : '';
  if (won) return line(say(turn, [
    `${team} finished ${r} and won the title, ${score} over ${d['other']}${ot}.`,
    `It ended with the title: ${r}, then ${score} over ${d['other']} in the final${ot ? ', in overtime' : ''}.`,
    `${team} went ${r} and won the last game of the year, ${score} over ${d['other']}${ot}.`,
  ]));
  return line(say(turn, [
    `${team} finished ${r} and went out in ${d['round']}, losing ${score} to ${d['other']}${ot}.`,
    `It ended in ${d['round']}: ${d['other']} won ${score}${ot}, after ${a(r)} season.`,
    `${r}, then ${a(score)} loss to ${d['other']}${ot} in ${d['round']}.`,
    `The season was ${r}, and ${d['other']} finished it in ${d['round']}, ${score}${ot}.`,
  ]));
}

/** What that record or that ending meant beside the chapters before: the one thing most worth saying, or nothing. */
function measured(s: Season, earlier: readonly Season[], halves: Fact | undefined, cfg: BookConfig): Item | null {
  const line = (text: string, facts: string[]): Item => ({ text, facts, players: [] }), prev = earlier[earlier.length - 1];
  if (s.finish?.data['how'] === 'title') {
    const titles = earlier.filter((x) => x.finish?.data['how'] === 'title'), n = titles.length + 1;
    const last = titles[titles.length - 1], gap = last ? s.year - last.year : 0;
    return line(!last ? 'It is the first title in this book.' : `It is the ${nth(n)} title in this book${gap > 1 ? `, and the first since ${last.year}` : ''}.`, [s, ...titles].map((x) => x.finish!.id));
  }
  const without = run(earlier, (x) => how(x) === 'missed'), within = run(earlier, (x) => how(x) === 'lost' || how(x) === 'title');
  if (how(s) === 'lost' && without.length >= cfg.runYears) return line(`It was a first playoff game after ${word(without.length)} seasons without one.`, [s, ...without].map((x) => x.finish!.id));
  if (earlier.length >= cfg.bestAfter) {
    const facts = [s, ...earlier].map((x) => x.record.id), now = share(s.record);
    if (earlier.every((x) => share(x.record) < now)) return line('It is the best record in the book so far.', facts);
    if (earlier.every((x) => share(x.record) > now)) return line('It is the worst record in the book so far.', facts);
  }
  if (how(s) === 'lost' && within.length + 1 >= cfg.runYears) return line(`That is ${word(within.length + 1)} seasons in a row with a playoff game.`, [s, ...within].map((x) => x.finish!.id));
  if (how(s) === 'missed' && within.length >= cfg.runYears) return line(`It is the first season without a playoff game after ${word(within.length)} with one.`, [s, ...within].map((x) => x.finish!.id));
  if (halves) {
    const part = (i: 1 | 2): string => { const [x, y, t] = ['w', 'l', 't'].map((k) => Number(halves.data[`${k}${i}`] ?? 0)); return `${x}–${y}${t ? `–${t}` : ''}`; };
    return line(`They began ${part(1)} and went ${part(2)} from there.`, [halves.id]);
  }
  const { w, l, pf, pa } = s.record.data as { w: number; l: number; pf: number; pa: number };
  if (w < l && pf > pa) return line(`They scored more than they gave up, ${pf} to ${pa}, and still lost more than they won.`, [s.record.id]);
  if (w > l && pf < pa) return line(`They gave up more than they scored, ${pa} to ${pf}, and still won more than they lost.`, [s.record.id]);
  if (prev && prev.year === s.year - 1 && games(prev.record) === games(s.record)) {
    const by = w - Number(prev.record.data['w']);
    if (Math.abs(by) >= cfg.winsChange) return line(`That is ${word(Math.abs(by))} ${by > 0 ? 'more' : 'fewer'} wins than the year before.`, [s.record.id, prev.record.id]);
  }
  return null;
}

/** Columns a man is in. */
const columnsOf = (id: PlayerId, columns: readonly Column[]): number => columns.filter((c) => all(c).some((i) => i.players.includes(id))).length;

/** The year of the man the columns named most, beside his year before, from the writer's own facts (`player_season`). */
function manOfTheYear(facts: readonly Fact[], columns: readonly Column[], cfg: BookConfig): Item | null {
  const rank = (f: Fact): number => Number(f.data['rank'] ?? Infinity), seasons = facts.filter((f) => f.kind === 'player_season' && f.data['name'] && STAT_WORDS.has(String(f.data['st'])) && Number(f.data['n']) > 0);
  const f = seasons.map((x) => ({ x, n: columnsOf(x.players[0]!, columns) })).filter(({ x, n }) => (n > 0 && x.data['rank'] !== undefined) || rank(x) <= cfg.leaderPlace)
    .sort((a, b) => b.n - a.n || rank(a.x) - rank(b.x) || b.x.weight - a.x.weight || (a.x.id < b.x.id ? -1 : 1))[0]?.x;
  if (!f) return null;
  const one = STAT_WORDS.get(String(f.data['st']))!, place = rank(f), prev = f.data['prev'];
  const had = `${f.data['name']} had ${counted(Number(f.data['n']), one)}${place === 1 ? ', and nobody in the league had more' : Number.isFinite(place) ? `, ${nth(place)} in the league` : ''}.`;
  return { text: typeof prev === 'number' && prev > 0 ? `${had} The year before he had ${prev.toLocaleString('en-US')}.` : had, facts: [f.id], players: [f.players[0]!] };
}

/** One man of theirs among the league's best: the one the columns named most, then the highest placed. */
function leaderLine(s: Season, columns: readonly Column[]): Item | null {
  const named = (f: Fact): number => columnsOf(f.players[0]!, columns);
  const f = [...s.leaders].sort((a, b) => named(b) - named(a) || Number(a.data['place']) - Number(b.data['place']))[0];
  if (!f) return null;
  const { name, stat, place, tied, of } = f.data as { name: string; stat: string; place: number; tied: boolean; of: number }, got = counted(Number(f.data['value']), stat);
  const text = place === 1 ? `${name} ${tied ? 'tied for the league lead' : 'led the league'} with ${got}.` : `${name} had ${got}, ${of ? `among the top ${word(of)}` : `${tied ? 'tied for ' : ''}${ORDINALS[place]}`} in the league.`;
  return { text, facts: [f.id], players: [...f.players] };
}

/** How a man's story ended, in words (the endings are threads.ts's `Ending`; one not listed says nothing). */
const ENDED: Readonly<Record<string, string>> = { retired: 'he retired', let_go: 'the team let him go', walked: 'his contract ran out and he left', traded: 'he was traded' };
const drafted = (f: Fact | undefined): string => (f?.kind === 'drafted' && typeof f.data['round'] === 'number' ? ` He came in round ${word(f.data['round'])} of the ${f.when.year} draft.` : '');

/** What a question's answer says of a man (threads.ts `ANSWERS`); an answer that settles nothing (`never`, `overtaken`) isn't told. */
const ANSWERED: Partial<Record<`${Question}:${Answer}`, (name: string) => string>> = {
  'can_he_keep_it:kept_it': (n) => `${n} kept his job.`,
  'can_he_keep_it:lost_it': (n) => `${n} did not keep his job.`,
  'will_it_ever_come:it_came': (n) => `${n} became a starter.`,
  'was_it_right:right': (n) => `Keeping ${n} was right. He went on starting.`,
  'was_it_right:wrong': (n) => `Keeping ${n} did not work out. He was not a regular starter after it.`,
  'is_he_the_same:same': (n) => `${n} came back from his injury and kept his job.`,
  'is_he_the_same:not_quite': (n) => `${n} came back from his injury and kept his job, further down the league than before it.`,
  'is_he_the_same:lost_it': (n) => `${n} came back from his injury and lost his job.`,
  'will_he_be_back:came_back': (n) => `${n} came back from his injury.`,
};

/** Stories a reader has met that ended this season, and new ones that didn't. */
function stories(src: BookSource, year: number, cfg: BookConfig): { closed: Item[]; answered: Item[]; opened: Item | null } {
  const met = new Set(src.columns.filter((c) => c.when.year <= year).flatMap(all).flatMap((i) => (i.thread ? [i.thread] : [])));
  const known = src.threads.filter((t) => t.player && src.names[t.player] && met.has(t.id)), name = (t: Thread): string => src.names[t.player!]!;
  // A man can have more than one story; "his story closes" is only true of him when none of them goes on.
  const goesOn = new Set(known.filter((t) => t.opened.year <= year && (!t.closed || t.closed.when.year > year)).map((t) => t.player));
  const seen = new Set<PlayerId>(), closed: Item[] = [];
  for (const t of [...known].sort((a, b) => before(a.opened, b.opened) || (a.id < b.id ? -1 : 1))) {
    if (t.closed?.when.year !== year || goesOn.has(t.player) || seen.has(t.player!)) continue;
    seen.add(t.player!);
    const n = year - t.opened.year;
    const how = ENDED[t.closed.how], from = drafted(src.facts[t.beats[0] ?? '']);
    closed.push({ text: `${n ? `The story of ${name(t)} closes here, ${plural(n, 'year')} after it opened` : `The story of ${name(t)} opens and closes in this chapter`}${how ? `: ${how}` : ''}.${from}`, facts: [...t.beats], thread: t.id, players: [t.player!] });
  }
  const opened = known.filter((t, i) => t.opened.year === year && goesOn.has(t.player) && known.findIndex((x) => x.player === t.player) === i && !known.some((x) => x.player === t.player && x.opened.year < year));
  const open: Item | null = opened.length ? { text: opened.length === 1 ? `The story of ${name(opened[0]!)} opens here, and is not finished.` : `${cap(word(opened.length))} stories open here and are not finished: ${list(opened.map(name))}.`, facts: opened.map((t) => t.beats[0]!).filter(Boolean), players: opened.map((t) => t.player!) } : null;
  const answered = known.filter((t) => !seen.has(t.player!)).flatMap((t) => (t.turns ?? []).flatMap((u): Item[] => {
    const words = u.answer?.when.year === year ? ANSWERED[`${u.asks}:${u.answer.how}`] : undefined;
    return words ? [{ text: words(name(t)), facts: [...u.answer!.by], thread: t.id, players: [t.player!] }] : [];
  }));
  return { closed: closed.slice(0, cfg.storiesClosed), answered: answered.slice(0, cfg.storiesAnswered), opened: open };
}

/** The writer's own record for the year, with one line quoted as it was printed: a wrong one if there was one. */
function reckoning(src: BookSource, year: number, label: (w: When) => string): Item | null {
  const printed = (t: Take): Item | undefined => src.columns.filter((c) => before(c.when, t.made) === 0).flatMap(all).find((i) => i.take === t.id);
  const done = src.takes.filter((t) => t.settled?.when.year === year && printed(t)), wrong = done.filter((t) => !t.settled!.right), right = done.length - wrong.length;
  const t = wrong[0] ?? done[0];
  if (!t) return null;
  const quote = `“${printed(t)!.text}”`, from = `${t.made.year === year ? '' : `${t.made.year}, `}${label(t.made)}`;
  const tally = done.length === 1 ? 'One opinion printed here was settled this year.' : `${cap(word(done.length))} opinions printed here were settled this year: ${word(right)} right, ${word(wrong.length)} wrong.`;
  return { text: `${tally} From ${from}: ${quote} That was ${wrong.length ? 'wrong' : 'right'}.`, facts: [...new Set([...t.because, ...t.settled!.by])], take: t.id, players: t.about ? [t.about] : [] };
}

/** What a sentence calls each team: its city, or its full name where two share one (or it has none). */
export function shortNames(teams: readonly { id: TeamId; city: string; nickname: string }[]): Record<TeamId, string> {
  return Object.fromEntries(teams.map((t) => [t.id, t.city && teams.filter((x) => x.city === t.city).length === 1 ? t.city : `${t.city} ${t.nickname}`.trim()]));
}

// --- the chapter and the book ---------------------------------------------------------------------------------------

/** A chapter's name: the title when there was one, else the record in words ("Eleven and six"). */
function titleOf(s: Season | null, prev: Season | undefined): string {
  if (!s) return 'This season';
  if (s.finish?.data['how'] === 'title') return prev?.year === s.year - 1 && prev.finish?.data['how'] === 'title' ? 'Champions again' : 'Champions';
  const { w, l, t } = s.record.data as { w: number; l: number; t: number };
  if (!t && !l) return 'Unbeaten';
  if (!t && !w) return 'Winless';
  return cap(list([w, l, ...(t ? [t] : [])].map((n) => (n ? word(n) : 'none'))));
}

/** What a week is called: "before the season", "week 5", "the final", and "after the season" for a playoff week the team had no game in (the year is looked back on in the final's week, whoever plays it). */
export function weekName(w: When, seasons: readonly BookSeason[], team: TeamId): string {
  if (w.week <= 0) return 'before the season';
  if (w.week <= 100) return `week ${w.week}`;
  const games = seasons.find((s) => s.year === w.year)?.playoffs, round = w.week - 100;
  // Still being played: how many rounds there will be isn't in the history yet.
  if (!games?.length) return `round ${word(round)} of the playoffs`;
  return games.some((g) => g.r === round && (g.h === team || g.a === team)) ? roundName(round, Math.max(...games.map((g) => g.r))) : 'after the season';
}

/** The columns a short chapter keeps, in order: the ones standing on the weightiest facts. */
function weightiest(columns: readonly Column[], facts: BookSource['facts'], n: number): Column[] {
  const weight = (c: Column): number => Math.max(0, ...all(c).flatMap((i) => i.facts).map((id) => facts[id]?.weight ?? 0));
  const keep = new Set([...columns].sort((a, b) => weight(b) - weight(a) || before(a.when, b.when)).slice(0, n));
  return columns.filter((c) => keep.has(c));
}

/** The book so far: a chapter a season, oldest first. */
export function writeBook(src: BookSource, cfg: BookConfig = DEFAULT_BOOK_CONFIG): Book {
  const team = src.teams[src.team] ?? '', facts: Record<string, Fact> = {}, done = new Map<number, Season>();
  for (const s of [...src.seasons].sort((a, b) => a.year - b.year)) {
    if (src.from !== undefined && s.year < src.from) continue;
    const fs = seasonFacts(s, src.team, src.teams, cfg), record = fs.find((f) => f.kind === 'season_record');
    if (!record) continue;
    for (const f of fs) facts[f.id] = f;
    done.set(s.year, { year: s.year, record, finish: fs.find((f) => f.kind === 'season_finish') ?? null, leaders: fs.filter((f) => f.kind === 'season_leader') });
  }
  const ofYear = new Map<number, Fact[]>();
  for (const f of Object.values(src.facts)) if (f.team === src.team) ofYear.set(f.when.year, [...(ofYear.get(f.when.year) ?? []), f]);
  const years = [...new Set([...done.keys(), ...src.columns.map((c) => c.when.year)])].sort((a, b) => a - b), earlier: Season[] = [];
  const chapters = years.map((year, turn): Chapter => {
    const s = done.get(year) ?? null, prev = earlier[earlier.length - 1], short = src.short.has(year);
    const columns = src.columns.filter((c) => c.when.year === year).sort((a, b) => before(a.when, b.when));
    const start = prev?.year === year - 1 ? setOut(turn, team, earlier, cfg) : turn === 0 ? { text: `The book opens in ${year}.`, facts: [], players: [] } : null;
    const opening = [start, s && !short ? mostNamed(turn, src, year, columns, cfg) : null];
    const told = stories(src, year, cfg), mine = ofYear.get(year) ?? [];
    const closing = s ? [ending(turn + Math.floor(turn / 4), team, s), measured(s, earlier, mine.find((f) => f.kind === 'split'), cfg), ...told.closed, ...told.answered, manOfTheYear(mine, columns, cfg) ?? leaderLine(s, columns), reckoning(src, year, (w) => weekName(w, src.seasons, src.team)), told.opened] : [];
    const chapter: Chapter = {
      year, title: titleOf(s, prev),
      opening: opening.filter((x): x is Item => !!x).slice(0, short ? cfg.shortOpening : cfg.opening),
      columns: short ? weightiest(columns, src.facts, cfg.shortColumns) : columns,
      closing: closing.filter((x): x is Item => !!x).slice(0, short ? cfg.shortClosing : cfg.closing),
    };
    if (s) earlier.push(s);
    return chapter;
  });
  // The champion is crowned before the year joins the history: a column on the season as a whole is after it.
  const over = (c: Column): boolean => c.when.week > 100 && !src.seasons.some((s) => s.year === c.when.year) && all(c).some((i) => i.facts.some((id) => src.facts[id]?.kind === 'season'));
  const dates = Object.fromEntries(chapters.flatMap((c) => c.columns).map((c) => [dateKey(c.when), cap(over(c) ? 'after the season' : weekName(c.when, src.seasons, src.team))]));
  return { team: src.title, chapters, facts, dates };
}
