/**
 * The writer's words: every phrase that can be printed, and the slots facts fill in them. Nothing here decides what is
 * worth saying (column.ts does); this only says it.
 *
 * The voice: dry, warm, exact. Past tense or no verb. No exclamation marks, no quotes from people, no feelings, crowds
 * or causes, because the league doesn't count those. A phrase says only what its slots carry; a word that claims more
 * ("close", "only", "again") stands behind a `when` that checks it. test/league/writer/words.test.ts reads finished
 * columns back and works every claim out again from the facts.
 *
 * Slots: `{vs}` is filled as it is; `{n#yard}` is a count and its noun ("three yards", "1 yard" never: "one yard").
 * Counts to ten are words, scores and records are figures. `{o.…}` is the first fact of the man's story: how he came.
 */
import { ordinalWords } from '../../franchise/career/milestones';
import { injuryWords, STAT_UNITS, withCommas } from '../../franchise/career/memory';
import type { StatKey } from '../../franchise/career/stats';
import type { PlayerId, TeamId } from '../../franchise/types';
import type { Names } from './column';
import type { Fact, Take, Thread, When } from './types';

/** What a `when` may look at: the fact's own data, and the values worked out from it. */
export type Raw = Readonly<Record<string, string | number | boolean | undefined>>;

export interface Phrase {
  id: string;
  /** The kind of fact, story or opinion it is for. */
  on: string;
  at: 'headline' | 'item';
  text: string;
  /** What must be true for its words to be true. Missing slots already rule a phrase out. */
  when?: (r: Raw) => boolean;
}

export interface SlotSource {
  when: When;
  team: TeamId;
  fact: Fact | null;
  thread: Thread | null;
  take: Take | null;
  /** The first fact of the story. */
  first: Fact | null;
  /** What settled an opinion. */
  by: Fact[];
  /** An opinion as it was printed. */
  printed: { when: When; text: string } | null;
  names: Names;
}

export interface Slots { raw: Raw; text(key: string): string | null }

const SMALL = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** Counts to ten in words, then figures. */
export const count = (n: number): string => (Number.isInteger(n) && n >= 0 && n <= 10 ? SMALL[n]! : withCommas(n));
const PLURALS: Readonly<Record<string, string>> = { loss: 'losses', catch: 'catches', pass: 'passes', carry: 'carries', man: 'men' };
export const counted = (n: number, noun: string): string => `${count(n)} ${n === 1 ? noun : PLURALS[noun] ?? `${noun}s`}`;

/** Positions as a beat writer says them. */
const POS: Readonly<Record<string, string>> = {
  QB: 'quarterback', RB: 'running back', WR: 'receiver', TE: 'tight end', OT: 'tackle', OG: 'guard', C: 'center',
  DE: 'defensive end', DT: 'defensive tackle', LB: 'linebacker', CB: 'corner', S: 'safety', K: 'kicker', P: 'punter',
};
/** What a man did in a stat, as a verb phrase. */
const DID: Partial<Record<StatKey, (n: number) => string>> = {
  py: (n) => `threw for ${withCommas(n)} yards`, ry: (n) => `ran for ${withCommas(n)} yards`, cy: (n) => `caught passes for ${withCommas(n)} yards`,
  pt: (n) => `threw ${counted(n, 'touchdown pass').replace('passs', 'passes')}`, rt: (n) => `ran for ${counted(n, 'touchdown')}`, ct: (n) => `caught ${counted(n, 'touchdown')}`,
  tk: (n) => `made ${counted(n, 'tackle')}`, sk: (n) => `had ${counted(n, 'sack')}`, ik: (n) => `had ${counted(n, 'interception')}`, rc: (n) => `caught ${counted(n, 'pass')}`,
};

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Everything a phrase about this subject may use. `naming`: how a man is called here. */
export function slotsOf(s: SlotSource, naming: 'last' | ((id: PlayerId) => 'full' | 'last')): Slots {
  const raw: Record<string, string | number | boolean | undefined> = { ...(s.fact?.data ?? {}), kind: s.fact?.kind };
  const { us, them, w, l, t } = raw;
  if (num(us) && num(them)) Object.assign(raw, { hi: Math.max(us, them), lo: Math.min(us, them), margin: Math.abs(us - them) });
  if (num(w) && num(l)) raw['rec'] = `${w}–${l}${num(t) && t > 0 ? `–${t}` : ''}`;
  if (num(raw['pick'])) raw['before'] = raw['pick'] - 1;
  if (s.first) {
    for (const [k, v] of Object.entries(s.first.data)) raw[`o.${k}`] = v;
    raw['o.kind'] = s.first.kind;
    raw['o.year'] = s.first.when.year;
    raw['since'] = s.when.year - s.first.when.year;
    if (num(raw['o.pick'])) raw['o.before'] = raw['o.pick'] - 1;
  }
  const id = s.take?.about ?? s.fact?.players[0];
  const who = id === undefined || id === null ? null : s.names.player(id);
  raw['known'] = !!who;

  const text = (key: string): string | null => {
    const [k, noun] = key.split('#') as [string, string | undefined];
    const v = raw[k];
    if (noun !== undefined) return num(v) ? counted(v, noun) : null;
    switch (k) {
      case 'team': return s.names.team(s.team);
      case 'vs': case 'from': case 'to': case 'o.from': return typeof v === 'string' && v ? s.names.team(v) : null;
      case 'last': return who ? who.last : null;
      case 'name': return who ? (naming === 'last' || naming(id!) === 'last' ? who.last : `${who.first} ${who.last}`) : null;
      case 'pos': case 'slot': return typeof v === 'string' ? POS[v.replace(/\d+$/, '')] ?? null : null;
      case 'did': return typeof raw['st'] === 'string' && num(raw['n']) ? DID[raw['st'] as StatKey]?.(raw['n']) ?? null : null;
      case 'units': return STAT_UNITS[raw['st'] as StatKey]?.[raw['n'] === 1 ? 0 : 1] ?? null;
      case 'what': return typeof v === 'string' ? injuryWords(v) : null;
      case 'round': case 'o.round': return num(v) ? ordinalWords(v) : null;
      case 'pick': case 'o.pick': return num(v) ? withCommas(v) : null;
      case 'us': case 'them': case 'hi': case 'lo': case 'year': case 'o.year': case 'n': return num(v) ? (k.endsWith('year') ? String(v) : withCommas(v)) : null;
      case 'quote': return s.printed?.text ?? null;
      default: return num(v) ? count(v) : typeof v === 'string' ? v : null;
    }
  };
  return { raw, text };
}

// --- the phrases ----------------------------------------------------------------------------------------------------

/** A group of phrases for one kind that share a condition. New ones go on the end: a phrase's id is its place. */
const say = (on: string, at: Phrase['at'], group: string, texts: readonly string[], when?: Phrase['when']): Phrase[] =>
  texts.map((text, i) => ({ id: `${on}/${at}/${group}/${i}`, on, at, text, ...(when ? { when } : {}) }));

const g = (r: Raw, k: string): number => (typeof r[k] === 'number' ? r[k] : NaN);
const won = (r: Raw): boolean => r['won'] === true && !r['tie'];
const lost = (r: Raw): boolean => r['won'] === false && !r['tie'];
const all = (...fs: NonNullable<Phrase['when']>[]) => (r: Raw): boolean => fs.every((f) => f(r));
/** One score or less, and the two sizes a margin gets a word for. */
const close = (r: Raw): boolean => g(r, 'margin') <= 3;
const wide = (r: Raw): boolean => g(r, 'margin') >= 21;
const season = (r: Raw): boolean => r['round'] === undefined;
const playoff = (r: Raw): boolean => r['round'] !== undefined;
const several = (k: string, n = 2) => (r: Raw): boolean => g(r, k) >= n;

const GAME: Phrase[] = [
  // Any win.
  ...say('game', 'headline', 'win', [
    '{team} {us}, {vs} {them}', '{hi}–{lo} over {vs}', '{vs} beaten, {hi}–{lo}', '{rec}, by way of {vs}', 'Past {vs}, to {rec}', 'A win over {vs}, and {rec}',
  ], all(won, season)),
  ...say('game', 'headline', 'win_away', ['{vs} visited and beaten', 'Back from {vs} with a win', 'A good trip to {vs}'], all(won, season, (r) => r['home'] === false)),
  ...say('game', 'headline', 'win_close', ['{margin#point} was plenty', 'By {margin#point}, over {vs}', '{vs}, by {margin#point}'], all(won, season, close)),
  ...say('game', 'headline', 'win_wide', ['{margin#point} better than {vs}', '{us} points, and {vs} well beaten', '{vs} by {margin}'], all(won, season, wide)),
  ...say('game', 'headline', 'win_stingy', ['{vs} held to {them}', '{them} points were all {vs} got'], all(won, season, (r) => g(r, 'them') > 1 && g(r, 'them') <= 10)),
  ...say('game', 'headline', 'win_nil', ['{vs} did not score', '{us} to nothing'], all(won, season, (r) => r['them'] === 0)),
  ...say('game', 'headline', 'win_ot', ['It took overtime to beat {vs}', '{vs}, in overtime'], all(won, season, (r) => r['ot'] === true)),
  ...say('game', 'headline', 'win_first', ['The first win, over {vs}'], all(won, season, (r) => r['w'] === 1)),
  // Any loss.
  ...say('game', 'headline', 'loss', [
    '{vs} {them}, {team} {us}', 'Lost to {vs}, {hi}–{lo}', '{hi}–{lo}, the wrong way', '{rec}, after {vs}', '{vs} had the better of it', 'Beaten by {vs}',
  ], all(lost, season)),
  ...say('game', 'headline', 'loss_away', ['Nothing to bring home from {vs}', 'The trip to {vs} did not pay'], all(lost, season, (r) => r['home'] === false)),
  ...say('game', 'headline', 'loss_close', ['{margin#point} short', 'Short by {margin#point} against {vs}', 'Lost, by {margin#point}'], all(lost, season, close)),
  ...say('game', 'headline', 'loss_wide', ['{margin#point} behind {vs}', '{vs} by {margin}', 'Well beaten by {vs}'], all(lost, season, wide)),
  ...say('game', 'headline', 'loss_scored', ['{us} points were not enough'], all(lost, season, (r) => g(r, 'us') >= 27)),
  ...say('game', 'headline', 'loss_dry', ['{us} points against {vs}'], all(lost, season, (r) => g(r, 'us') > 1 && g(r, 'us') <= 10)),
  ...say('game', 'headline', 'loss_nil', ['No points against {vs}'], all(lost, season, (r) => r['us'] === 0)),
  ...say('game', 'headline', 'loss_ot', ['Lost in overtime to {vs}'], all(lost, season, (r) => r['ot'] === true)),
  ...say('game', 'headline', 'tie', ['{us} each', 'Level with {vs}, and left there'], (r) => r['tie'] === true),

  ...say('game', 'item', 'win', [
    '{team} beat {vs} {hi}–{lo}. The record is {rec}.',
    'It finished {hi}–{lo} over {vs}, which makes it {rec}.',
    '{us} points were enough for {vs}, who scored {them}. {rec}.',
    'The score was {hi}–{lo} over {vs}. {team} is {rec}.',
    'Against {vs} it was {hi}–{lo}, and the record went to {rec}.',
    '{hi}–{lo} over {vs}. Call it {rec}.',
    'A {margin}-point win over {vs}, {hi}–{lo}, for {rec}.',
    '{team} put up {us} on {vs} and gave back {them}. That is {rec}.',
  ], all(won, season)),
  ...say('game', 'item', 'loss', [
    '{vs} won it {hi}–{lo}. The record is {rec}.',
    'It finished {hi}–{lo} to {vs}, which makes it {rec}.',
    '{team} lost to {vs} {hi}–{lo} and is {rec}.',
    'Against {vs} it was {us} points for and {them} against. {rec} now.',
    'The score was {hi}–{lo}, and {vs} had the {hi}. That is {rec}.',
    '{vs} scored {them}, {team} {us}. The record went to {rec}.',
    'A {margin}-point loss to {vs}, {hi}–{lo}, for {rec}.',
  ], all(lost, season)),
];

/** Late in the draft: the man had to wait to hear his name. */
const late = (r: Raw): boolean => g(r, 'round') >= 5;
const scoring = (r: Raw): boolean => ['pt', 'rt', 'ct'].includes(String(r['st']));

const PEOPLE: Phrase[] = [
  // Arrivals.
  ...say('drafted', 'headline', 'any', ['{last}, with pick {pick}', 'The {round} round brought {last}', '{last} is the {round}-round pick']),
  ...say('drafted', 'item', 'any', [
    '{team} took {name}, a {pos}, in the {round} round. He was pick {pick}.',
    '{name} came in the {round} round, pick {pick}. He is a {pos}.',
    'Pick {pick} was {name}, {pos}. That is the {round} round.',
  ]),
  ...say('drafted', 'item', 'late', [
    '{before} players went before {name}, a {pos}. {team} took him in the {round} round.',
    '{name}, {pos}, lasted until pick {pick}. Most of the league had passed on him several times by then.',
  ], late),
  ...say('signed', 'headline', 'any', ['{last} signs', '{team} adds {last}', '{last} is new here']),
  ...say('signed', 'item', 'years', [
    '{name}, a {pos}, signed for {years#year}.',
    '{team} gave {name} {years#year}. He is a {pos}.',
    'New at {pos}: {name}, for {years#year}.',
  ]),
  ...say('signed', 'item', 'age', ['{name} signed at {age}, for {years#year}. He is a {pos}.', 'At {age}, {name} has a new team and a deal for {years#year}.']),
  ...say('kept', 'headline', 'any', ['{last} stays', '{last} is not going anywhere', '{team} keeps {last}', 'More of {last}']),
  ...say('kept', 'item', 'years', [
    '{name} signed again, for {years#year}.',
    '{team} kept {name}. The new deal runs {years#year}.',
    '{name} had the chance to leave and has {years#year} here instead.',
  ]),
  ...say('kept', 'item', 'seasons', [
    '{name} has been here {seasons#season}. He signed for {years} more.',
    'After {seasons#season} here, {name} took {years} more.',
  ], (r) => g(r, 'seasons') >= 2 && g(r, 'years') >= 2),

  // The work.
  ...say('first_start', 'headline', 'any', ['{last} starts', '{last} gets a turn', 'A first start for {last}', '{last}, from the first snap']),
  ...say('first_start', 'item', 'any', [
    '{name} started at {slot}. He had not done that before.',
    'The {slot} was {name}, who made the first start of his career.',
    '{name} made his first start, at {slot}.',
  ]),
  ...say('big_game', 'headline', 'any', ['{last} {did}', 'Mostly {last}', 'A day for {last}']),
  ...say('big_game', 'headline', 'best', ['The best of {last} so far', '{last} had not done that before'], (r) => r['best'] === true),
  ...say('big_game', 'item', 'any', [
    '{name} {did} against {vs}.',
    'Against {vs}, {name} {did}.',
  ]),
  ...say('big_game', 'item', 'best', [
    '{name} {did} against {vs}. He has never had more.',
    '{name} {did} against {vs}, the most of his career.',
    'No game of his had gone like this one: {name} {did} against {vs}.',
  ], (r) => r['best'] === true),
  ...say('milestone', 'headline', 'any', ['{n} for {last}', '{last} reaches {n}', '{n} {units}, one man']),
  ...say('milestone', 'item', 'any', [
    '{name} passed {n} {units} for his career.',
    '{name} has {n} career {units} now, and a few over.',
    'Career {units} for {name}: {n} and counting.',
  ], (r) => !scoring(r)),
  ...say('milestone', 'item', 'scores', ['{name} reached {n} career {units}.', 'That is {n} career {units} for {name}.'], scoring),
  ...say('lost_job', 'headline', 'any', ['{last} sits', 'A new man where {last} was']),
  ...say('lost_job', 'item', 'any', ['{name} lost his place at {slot}.', '{name} began the week as the {slot} and ended it as the backup.']),

  // Hurt and back.
  ...say('injury', 'headline', 'any', ['{last} is hurt', '{last} out {weeks#week}', '{weeks#week} without {last}']),
  ...say('injury', 'headline', 'season', ['{last} is done for the year', 'No more {last} this season'], (r) => r['season'] === true),
  ...say('injury', 'item', 'any', ['{name} is out {weeks#week}.', '{name} got hurt and will miss {weeks#week}.', 'They will be without {name} for {weeks#week}.'], (r) => r['season'] !== true),
  ...say('injury', 'item', 'season', ['{name} got hurt, and his season is over.', 'The season ended early for {name}. The injury is a {what}.'], (r) => r['season'] === true),
  ...say('return', 'headline', 'any', ['{last} is back', '{last} again, after {missed#game}']),
  ...say('return', 'item', 'any', ['{name} played again after missing {missed#game}.', '{missed#game} went by without {name}. He is back.', '{name} returned. He had missed {missed#game}.']),

  // Endings.
  ...say('retired', 'headline', 'any', ['{last} retires', '{last} is finished', 'The last of {last}']),
  ...say('retired', 'item', 'any', ['{name} retired at {age}.', '{name} is {age} and has stopped playing.']),
  ...say('retired', 'item', 'seasons', ['{name} retired after {seasons#season}.', 'That was it for {name}: {seasons#season}, and done at {age}.'], several('seasons')),
  ...say('left', 'headline', 'any', ['{last} is gone', 'No {last} next year']),
  ...say('left', 'item', 'released', ['{team} released {name}.', '{name} was let go.'], (r) => r['how'] === 'released'),
  ...say('left', 'item', 'expired', ['The contract ran out on {name}, and he left.', '{name} left when his deal was up.'], (r) => r['how'] === 'expired'),
  ...say('left', 'item', 'traded', ['{team} traded {name}.', '{name} went in a trade.'], (r) => r['how'] === 'traded'),
];

/** How a man came, said years later: the sentence after the news. `since` is in seasons. */
export const BACKGROUND: readonly Phrase[] = [
  ...say('drafted', 'item', 'back', ['He was a {o.round}-round pick in {o.year}.', '{team} took him in the {o.round} round in {o.year}.', 'He came in the {o.round} round, {since#year} ago.', 'That was pick {o.pick} of {o.year}.'], several('since', 1)),
  ...say('drafted', 'item', 'back_late', ['In {o.year}, {o.before} players were picked before him.', 'He was still there at pick {o.pick} in {o.year}.'], (r) => g(r, 'o.round') >= 5 && g(r, 'since') >= 1),
  ...say('signed', 'item', 'back', ['He signed here in {o.year}.', 'He has been here since {o.year}.', 'He came {since#year} ago, as a free agent.'], several('since', 1)),
];

export const PHRASES: readonly Phrase[] = [...GAME, ...PEOPLE];
export const THREAD_PHRASES: readonly Phrase[] = [];
export const TAKE_PHRASES: readonly Phrase[] = [];
/** A week with nothing in it. */
export const QUIET: readonly Phrase[] = say('quiet', 'headline', 'any', ['A quiet week', 'Nothing to add this week', 'No news, which is news', 'Nothing much', 'A week off from the news']);
